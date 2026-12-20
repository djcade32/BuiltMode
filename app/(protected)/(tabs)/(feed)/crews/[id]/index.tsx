import ChooseCrewMemberSheet from "@/components/crews/ChooseCrewMemberSheet";
import CrewAccountabilityCard from "@/components/crews/CrewAccountabilityCard";
import CrewDetailsTabs, { CrewDetailsTab } from "@/components/crews/CrewDetailsTabs";
import CrewFeedList from "@/components/crews/CrewFeedList";
import { getCrewInitials } from "@/components/crews/CrewListRow";
import CrewLeaderboardLink from "@/components/crews/CrewLeaderboardLink";
import CrewLinkRow from "@/components/crews/CrewLinkRow";
import CrewMemberRow from "@/components/crews/CrewMemberRow";
import CrewPledgesCard from "@/components/crews/CrewPledgesCard";
import CrewRecapCard from "@/components/crews/CrewRecapCard";
import CrewScreenHeader, { crewHeaderStyles } from "@/components/crews/CrewScreenHeader";
import CrewWorkoutCard from "@/components/crews/CrewWorkoutCard";
import ReportPostModal from "@/components/feed/ReportPostModal";
import { ThemedText } from "@/components/themed-text";
import Avatar from "@/components/ui/Avatar";
import DropdownMenu, { DropdownMenuOption } from "@/components/ui/DropdownMenu";
import { Colors, Typography } from "@/constants/theme";
import { crewQueryKeys } from "@/hooks/crews/useMyCrews";
import { useStartCrewWorkout } from "@/hooks/crews/useStartCrewWorkout";
import { useQuery } from "@/hooks/useQuery";
import dayjs from "@/lib/dayjs";
import {
  cancelCrewInvite,
  deleteCrew,
  getCrewDetails,
  getCrewErrorMessage,
  leaveCrew,
  nudgeCrewMember,
  removeCrewMember,
  transferCrewOwnership,
} from "@/services/crew-service";
import { useUserStore } from "@/stores/user-store";
import type { CrewDetails, CrewMemberDetails } from "@builtmode/shared";
import { FontAwesome6, MaterialIcons } from "@expo/vector-icons";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Alert, RefreshControl, ScrollView, StyleSheet, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

type MemberSheet = "transfer" | "leave" | null;

export default function CrewDetailsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const crewId = id ?? "";
  const router = useRouter();
  const queryClient = useQueryClient();
  const uid = useUserStore((state) => state.user?.uid ?? "");
  const startCrewWorkout = useStartCrewWorkout(crewId);
  const [memberSheet, setMemberSheet] = useState<MemberSheet>(null);
  const [isReportOpen, setIsReportOpen] = useState(false);
  const [tab, setTab] = useState<CrewDetailsTab>("overview");
  // Only a pull shows the spinner. Tying it to background refetches leaves a gap on iOS.
  const [isPullRefreshing, setIsPullRefreshing] = useState(false);

  const pullToRefresh = async () => {
    setIsPullRefreshing(true);
    await refetch();
    setIsPullRefreshing(false);
  };

  const { data: details, isLoading, error, refetch } = useQuery({
    queryKey: crewQueryKeys.details(crewId),
    queryFn: getCrewDetails,
    params: { crewId },
    enabled: !!crewId && !!uid,
  });

  const isOwner = details?.ownerUid === uid;
  const otherMembers = details?.members.filter((member) => member.uid !== uid) ?? [];

  const refreshAfterChange = () => {
    queryClient.invalidateQueries({ queryKey: crewQueryKeys.details(crewId) });
    queryClient.invalidateQueries({ queryKey: crewQueryKeys.myCrews });
  };
  /** After leaving or deleting, the crew is gone for this user, so go back to the list. */
  const leaveScreen = () => {
    queryClient.invalidateQueries({ queryKey: crewQueryKeys.myCrews });
    queryClient.removeQueries({ queryKey: crewQueryKeys.details(crewId) });
    router.back();
  };
  const showError = (title: string) => (failure: unknown) => Alert.alert(title, getCrewErrorMessage(failure));

  const leave = useMutation({
    mutationFn: (newOwnerUid?: string) => leaveCrew({ crewId, newOwnerUid }),
    onSuccess: () => {
      setMemberSheet(null);
      leaveScreen();
    },
    onError: showError("Couldn't leave crew"),
  });
  const transfer = useMutation({
    mutationFn: (newOwnerUid: string) => transferCrewOwnership({ crewId, newOwnerUid }),
    onSuccess: () => {
      setMemberSheet(null);
      refreshAfterChange();
    },
    onError: showError("Couldn't transfer ownership"),
  });
  const remove = useMutation({
    mutationFn: (memberUid: string) => removeCrewMember({ crewId, memberUid }),
    onSuccess: refreshAfterChange,
    onError: showError("Couldn't remove member"),
  });
  const nudge = useMutation({
    mutationFn: (memberUid: string) => nudgeCrewMember({ crewId, memberUid }),
    // Refresh either way: a failed nudge usually means the member's week changed.
    onSettled: () => queryClient.invalidateQueries({ queryKey: crewQueryKeys.details(crewId) }),
    onError: showError("Couldn't send nudge"),
  });
  const cancelInvite = useMutation({
    mutationFn: (inviteeUid: string) => cancelCrewInvite({ crewId, inviteeUid }),
    onSuccess: refreshAfterChange,
    onError: showError("Couldn't cancel invitation"),
  });
  const removeCrew = useMutation({
    mutationFn: () => deleteCrew(crewId),
    onSuccess: leaveScreen,
    onError: showError("Couldn't delete crew"),
  });

  const confirmLeave = () => {
    if (!details) return;
    if (isOwner && otherMembers.length > 0) {
      setMemberSheet("leave");
      return;
    }
    const isLastMember = details.memberCount <= 1;
    Alert.alert(
      "Leave crew?",
      isLastMember
        ? `You're the only member, so leaving deletes ${details.name}.`
        : `You'll stop seeing ${details.name} and its members' progress here.`,
      [
        { text: "Cancel", style: "cancel" },
        { text: isLastMember ? "Leave and Delete" : "Leave", style: "destructive", onPress: () => leave.mutate(undefined) },
      ],
    );
  };

  const confirmDelete = () => {
    if (!details) return;
    Alert.alert("Delete crew?", `${details.name} will be deleted for everyone. Members will get a notice.`, [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: () => removeCrew.mutate() },
    ]);
  };

  const confirmRemove = (member: CrewMemberDetails) => {
    Alert.alert("Remove from crew?", `${member.displayName} will be removed from ${details?.name ?? "this crew"}.`, [
      { text: "Cancel", style: "cancel" },
      { text: "Remove", style: "destructive", onPress: () => remove.mutate(member.uid) },
    ]);
  };

  const openProfile = (memberUid: string) =>
    router.push(memberUid === uid ? "/(profile)/profile" : `/(friendProfile)/${memberUid}`);

  const menuOptions: DropdownMenuOption[] = isOwner
    ? [
        { text: "Edit crew", onSelect: () => router.push(`/(protected)/(tabs)/(feed)/crews/${crewId}/edit`) },
        ...(otherMembers.length > 0 ? [{ text: "Transfer ownership", onSelect: () => setMemberSheet("transfer") }] : []),
        { text: "Leave crew", onSelect: confirmLeave },
        { text: "Delete crew", onSelect: confirmDelete, menuOptionCustomStyles: { optionText: { color: Colors.error } } },
      ]
    : [
        { text: "Leave crew", onSelect: confirmLeave },
        { text: "Report crew", onSelect: () => setIsReportOpen(true), menuOptionCustomStyles: { optionText: { color: Colors.error } } },
      ];

  const headerMenu = details ? (
    <DropdownMenu
      options={menuOptions}
      menuTriggerStyle={crewHeaderStyles.iconContainer}
      menuOptionsCustomStyles={{ optionsContainer: { width: 190 } }}
      renderTriggerItem={
        <View accessible accessibilityRole="button" accessibilityLabel="Crew options">
          <FontAwesome6 name="ellipsis" size={18} color={Colors.gray} />
        </View>
      }
    />
  ) : null;

  const renderOverview = (details: CrewDetails) => {
    const pendingNames = details.pendingInvites;
    return (
      <>
        <CrewAccountabilityCard details={details} viewerUid={uid} />
        <CrewWorkoutCard
          details={details}
          viewerUid={uid}
          onOpen={() => router.push(`/(protected)/(tabs)/(feed)/crews/${crewId}/workout`)}
          onPick={() => router.push(`/(protected)/(tabs)/(feed)/crews/${crewId}/pick-workout`)}
          onStart={() => details.crewWorkout && startCrewWorkout(details.crewWorkout)}
        />
        <CrewPledgesCard
          details={details}
          viewerUid={uid}
          onOpen={() => router.push(`/(protected)/(tabs)/(feed)/crews/${crewId}/pledges`)}
        />
        {details.lastWeekRecap && <CrewRecapCard recap={details.lastWeekRecap} />}

        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <ThemedText style={styles.sectionTitle}>MEMBERS</ThemedText>
            {isOwner && (
              <TouchableOpacity
                onPress={() => router.push(`/(protected)/(tabs)/(feed)/crews/${crewId}/invite`)}
                accessibilityRole="button"
                accessibilityLabel="Invite friends"
                hitSlop={8}
              >
                <ThemedText style={styles.inviteLink}>+ INVITE</ThemedText>
              </TouchableOpacity>
            )}
          </View>
          <View style={styles.card}>
            {details.members.map((member) => (
              <CrewMemberRow
                key={member.uid}
                member={member}
                onPress={() => openProfile(member.uid)}
                onRemove={isOwner && member.uid !== uid ? () => confirmRemove(member) : undefined}
                onNudge={() => nudge.mutate(member.uid)}
                isNudging={nudge.isPending && nudge.variables === member.uid}
              />
            ))}
          </View>
        </View>

        <View style={styles.section}>
          {/* A leaderboard of one isn't useful. */}
          {otherMembers.length > 0 && (
            <CrewLeaderboardLink
              members={details.members}
              viewerUid={uid}
              onPress={() => router.push(`/(protected)/(tabs)/(feed)/crews/${crewId}/leaderboard`)}
            />
          )}
          <CrewLinkRow
            icon="chart-simple"
            title="Progress"
            subtitle="Your crew's consistency over time"
            onPress={() => router.push(`/(protected)/(tabs)/(feed)/crews/${crewId}/progress`)}
          />
          <CrewLinkRow
            icon="medal"
            title="Milestones"
            subtitle={details.milestones.earned.length > 0
              ? `${details.milestones.earned.length} earned`
              : "Earned together, week by week"}
            onPress={() => router.push(`/(protected)/(tabs)/(feed)/crews/${crewId}/milestones`)}
          />
        </View>

        {details.pendingInviteCount > 0 && (
          pendingNames ? (
            <View style={styles.section}>
              <ThemedText style={styles.sectionTitle}>INVITED · ONLY YOU SEE NAMES</ThemedText>
              <View style={styles.card}>
                {pendingNames.map((pending) => (
                  <View key={pending.uid} style={styles.pendingRow}>
                    <Avatar uid={pending.uid} avatarUrl={pending.avatarUrl} displayName={pending.displayName} size={36} />
                    <View style={styles.pendingInfo}>
                      <ThemedText style={styles.pendingName} numberOfLines={1}>{pending.displayName}</ThemedText>
                      <ThemedText style={styles.pendingMeta}>Invited {dayjs(pending.invitedAtMs).fromNow()}</ThemedText>
                    </View>
                    <TouchableOpacity
                      onPress={() => cancelInvite.mutate(pending.uid)}
                      disabled={cancelInvite.isPending}
                      accessibilityRole="button"
                      accessibilityLabel={`Cancel invitation for ${pending.displayName}`}
                      hitSlop={8}
                    >
                      {cancelInvite.isPending && cancelInvite.variables === pending.uid
                        ? <ActivityIndicator size="small" color={Colors.text.secondary} />
                        : <ThemedText style={styles.cancelText}>Cancel</ThemedText>}
                    </TouchableOpacity>
                  </View>
                ))}
              </View>
            </View>
          ) : (
            <View style={styles.pendingCount}>
              <MaterialIcons name="mail-outline" size={16} color={Colors.icon} />
              <ThemedText style={styles.pendingMeta}>
                {details.pendingInviteCount} {details.pendingInviteCount === 1 ? "invitation" : "invitations"} waiting for a reply
              </ThemedText>
            </View>
          )
        )}

        <ThemedText style={styles.footnote}>Each member&apos;s week follows their own home time zone.</ThemedText>
      </>
    );
  };

  return (
    <SafeAreaView style={styles.screen} edges={["top"]}>
      <CrewScreenHeader title="CREW DETAILS" right={headerMenu} />
      {isLoading ? (
        <ActivityIndicator accessibilityLabel="Loading crew" color={Colors.icon} style={styles.state} />
      ) : error || !details ? (
        <ScrollView
          contentContainerStyle={styles.stateBox}
          refreshControl={<RefreshControl refreshing={isPullRefreshing} onRefresh={pullToRefresh} tintColor={Colors.icon} />}
        >
          <ThemedText style={styles.stateText}>{getCrewErrorMessage(error, "This crew is no longer available.")}</ThemedText>
        </ScrollView>
      ) : (
        <>
          {/* The header and tabs stay put; only the tab's content scrolls. */}
          <View style={styles.top}>
            <View style={styles.hero}>
              <View style={styles.initials}>
                <ThemedText style={styles.initialsText}>{getCrewInitials(details.name)}</ThemedText>
              </View>
              <View style={styles.heroText}>
                <ThemedText style={styles.crewName} numberOfLines={2}>{details.name}</ThemedText>
                <ThemedText style={styles.crewMeta}>
                  PRIVATE CREW · {details.memberCount} {details.memberCount === 1 ? "MEMBER" : "MEMBERS"}
                </ThemedText>
                {details.description ? <ThemedText style={styles.description}>{details.description}</ThemedText> : null}
              </View>
            </View>
            <CrewDetailsTabs selected={tab} onSelect={setTab} />
          </View>

          {tab === "overview" ? (
            <ScrollView
              contentContainerStyle={styles.content}
              showsVerticalScrollIndicator={false}
              refreshControl={<RefreshControl refreshing={isPullRefreshing} onRefresh={pullToRefresh} tintColor={Colors.icon} />}
            >
              {renderOverview(details)}
            </ScrollView>
          ) : (
            <CrewFeedList
              uid={uid}
              crewId={details.crewId}
              crewName={details.name}
              memberUids={details.members.map((member) => member.uid)}
            />
          )}
        </>
      )}

      {memberSheet && details && (
        <ChooseCrewMemberSheet
          title={memberSheet === "transfer" ? "Transfer ownership" : "Choose the new owner"}
          description={memberSheet === "transfer"
            ? "The new owner can invite and remove members, and edit or delete the crew. You'll stay in the crew as a member."
            : `You own ${details.name}. Pick who takes over before you leave.`}
          confirmLabel={memberSheet === "transfer" ? "TRANSFER OWNERSHIP" : "LEAVE CREW"}
          members={otherMembers}
          isSaving={transfer.isPending || leave.isPending}
          onConfirm={(memberUid) => (memberSheet === "transfer" ? transfer.mutate(memberUid) : leave.mutate(memberUid))}
          onClose={() => setMemberSheet(null)}
        />
      )}

      {details && (
        <ReportPostModal
          visible={isReportOpen}
          crewId={details.crewId}
          crewName={details.name}
          onClose={() => setIsReportOpen(false)}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background.primary },
  top: { paddingHorizontal: 24, paddingTop: 8, paddingBottom: 12, gap: 16 },
  content: { paddingHorizontal: 24, paddingTop: 12, gap: 24, paddingBottom: 48 },
  state: { paddingVertical: 48 },
  stateBox: { paddingVertical: 48, alignItems: "center" },
  stateText: { fontSize: 14, color: Colors.text.secondary, textAlign: "center" },
  hero: { flexDirection: "row", alignItems: "center", gap: 16 },
  heroText: { flex: 1, gap: 4 },
  initials: {
    width: 64,
    height: 64,
    borderRadius: 16,
    backgroundColor: "rgba(211, 174, 75, 0.14)",
    justifyContent: "center",
    alignItems: "center",
  },
  initialsText: { color: Colors.accent.primary, fontSize: 22, fontFamily: Typography.family.primary.bold },
  crewName: { fontSize: 22, fontFamily: Typography.family.primary.bold },
  crewMeta: { fontSize: 11, letterSpacing: 0.6, color: Colors.icon, fontFamily: Typography.family.primary.semibold },
  description: { fontSize: 13, color: Colors.text.secondary },
  section: { gap: 12 },
  sectionHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  sectionTitle: { fontFamily: Typography.family.primary.bold, fontSize: 14, letterSpacing: 0.35, color: Colors.icon },
  inviteLink: { fontSize: 12, letterSpacing: 0.6, color: Colors.accent.primary, fontFamily: Typography.family.primary.bold },
  card: {
    backgroundColor: Colors.background.secondary,
    borderColor: Colors.cardBorder,
    borderWidth: 1,
    borderRadius: 12,
    overflow: "hidden",
  },
  pendingRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomColor: Colors.cardBorder,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  pendingInfo: { flex: 1, gap: 2 },
  pendingName: { fontSize: 14, fontFamily: Typography.family.primary.semibold },
  pendingMeta: { fontSize: 12, color: Colors.icon },
  cancelText: { fontSize: 13, color: Colors.text.secondary },
  pendingCount: { flexDirection: "row", alignItems: "center", gap: 8 },
  footnote: { fontSize: 11, color: Colors.icon, textAlign: "center" },
});
