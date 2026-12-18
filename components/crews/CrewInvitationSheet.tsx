import { ThemedText } from "@/components/themed-text";
import AppBottomSheet, { AppBottomSheetRef } from "@/components/ui/AppBottomSheet";
import Avatar from "@/components/ui/Avatar";
import ThemedButton from "@/components/ui/ThemedButton";
import { Border, Colors, Typography } from "@/constants/theme";
import { crewQueryKeys } from "@/hooks/crews/useMyCrews";
import { useQuery } from "@/hooks/useQuery";
import { usePublicProfiles } from "@/hooks/user/usePublicProfile";
import {
  CrewInvitation,
  getCrewErrorMessage,
  getFriendUidsAmong,
  getMissingFriendshipUids,
  respondToCrewInvite,
} from "@/services/crew-service";
import {
  getIncomingFriendRequests,
  getSentFriendRequests,
  respondToFriendRequest,
  sendFriendRequest,
} from "@/services/social-service";
import { useUserStore } from "@/stores/user-store";
import { BottomSheetScrollView } from "@gorhom/bottom-sheet";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useRef, useState } from "react";
import { ActivityIndicator, Alert, StyleSheet, TouchableOpacity, View } from "react-native";
import { getCrewInitials } from "./CrewListRow";

type Props = {
  invitation: CrewInvitation;
  onClose: () => void;
};

/** How many members the ready-to-join state names before "and N more friends". */
const MEMBERS_SHOWN = 3;
const DAY_MS = 24 * 60 * 60 * 1000;

type MemberStatus = "friends" | "requested" | "incoming" | "none";

/** "Invitation expires in 12 days", rounding up so the last day still reads "1 day". */
function getDaysLeft(expiresAtMs: number): number {
  return Math.max(1, Math.ceil((expiresAtMs - Date.now()) / DAY_MS));
}

/**
 * An invitation to join a crew. If the user is friends with every member it offers Join
 * and Decline. Otherwise it lists each member with their friendship state, lets the user
 * send or accept friend requests, and keeps Join turned off until everyone is a friend.
 */
export default function CrewInvitationSheet({ invitation, onClose }: Props) {
  const sheetRef = useRef<AppBottomSheetRef>(null);
  const router = useRouter();
  const queryClient = useQueryClient();
  const uid = useUserStore((state) => state.user?.uid ?? "");
  const { invite, crew } = invitation;
  const [busyMemberUid, setBusyMemberUid] = useState<string | null>(null);

  const profileQueries = usePublicProfiles(crew.memberUids);
  const nameOf = (memberUid: string) =>
    profileQueries.find((query) => query.data?.uid === memberUid)?.data?.displayName ?? "A member";
  const usernameOf = (memberUid: string) =>
    profileQueries.find((query) => query.data?.uid === memberUid)?.data?.username ?? "";

  const { data: friendUids, isLoading: isLoadingFriends, refetch: refetchFriends } = useQuery({
    queryKey: ["crew-invitation-friends", uid, crew.crewId],
    queryFn: getFriendUidsAmong,
    params: { uid, otherUids: crew.memberUids },
    enabled: !!uid,
  });
  const { data: sentRequests, refetch: refetchSent } = useQuery({
    queryKey: ["sent-friend-requests", uid],
    queryFn: getSentFriendRequests,
    params: { uid },
    enabled: !!uid,
  });
  const { data: incomingRequests, refetch: refetchIncoming } = useQuery({
    queryKey: ["incoming-friend-requests", uid],
    queryFn: getIncomingFriendRequests,
    params: { uid },
    enabled: !!uid,
  });

  const statusOf = (memberUid: string): MemberStatus => {
    if (friendUids?.includes(memberUid)) return "friends";
    if (sentRequests?.some((request) => request.toUid === memberUid)) return "requested";
    if (incomingRequests?.some((request) => request.fromUid === memberUid)) return "incoming";
    return "none";
  };

  // The owner first, then everyone else alphabetically, like Crew Details.
  const members = [...crew.memberUids].sort((a, b) => {
    if (a === crew.ownerUid) return -1;
    if (b === crew.ownerUid) return 1;
    return nameOf(a).localeCompare(nameOf(b));
  });
  const missingUids = members.filter((memberUid) => statusOf(memberUid) !== "friends");
  const needsFriendships = !isLoadingFriends && missingUids.length > 0;
  const daysLeft = getDaysLeft(invite.expiresAt.toMillis());

  const refreshCrewLists = () => {
    queryClient.invalidateQueries({ queryKey: crewQueryKeys.invitations });
    queryClient.invalidateQueries({ queryKey: crewQueryKeys.myCrews });
  };

  const { mutate: respond, isPending: isResponding, variables: responding } = useMutation({
    mutationFn: (action: "accepted" | "declined") => respondToCrewInvite({ crewId: crew.crewId, accept: action === "accepted" }),
    onSuccess: (result) => {
      refreshCrewLists();
      sheetRef.current?.dismiss();
      if (result.status === "joined") router.push(`/(protected)/(tabs)/(feed)/crews/${crew.crewId}`);
    },
    onError: (error) => {
      // Someone joined or a friendship ended since this opened: show the latest state.
      if (getMissingFriendshipUids(error).length > 0) refetchFriends();
      else refreshCrewLists();
      Alert.alert("Couldn't respond", getCrewErrorMessage(error));
    },
  });

  const handleFriendAction = async (memberUid: string, status: MemberStatus) => {
    setBusyMemberUid(memberUid);
    try {
      if (status === "incoming") {
        const request = incomingRequests?.find((item) => item.fromUid === memberUid);
        const result = request ? await respondToFriendRequest(request.requestId, "accepted") : { success: false };
        if (!result.success) throw new Error("Couldn't accept the friend request. Please try again.");
        await Promise.all([refetchFriends(), refetchIncoming()]);
        queryClient.invalidateQueries({ queryKey: ["user-friends"] });
      } else {
        const result = await sendFriendRequest(memberUid);
        if (!result.success) throw new Error(result.message ?? "Couldn't send the friend request. Please try again.");
        await refetchSent();
      }
    } catch (error) {
      Alert.alert("Something went wrong", getCrewErrorMessage(error));
    } finally {
      setBusyMemberUid(null);
    }
  };

  const renderStatus = (memberUid: string) => {
    const status = statusOf(memberUid);
    if (status === "friends") return <ThemedText style={styles.friendsLabel}>Friends</ThemedText>;
    if (status === "requested") return <ThemedText style={styles.requestedLabel}>REQUESTED</ThemedText>;
    const label = status === "incoming" ? "ACCEPT" : "ADD FRIEND";
    return (
      <TouchableOpacity
        style={styles.friendButton}
        disabled={busyMemberUid !== null}
        onPress={() => handleFriendAction(memberUid, status)}
        accessibilityRole="button"
        accessibilityLabel={`${status === "incoming" ? "Accept friend request from" : "Add"} ${nameOf(memberUid)}`}
      >
        {busyMemberUid === memberUid
          ? <ActivityIndicator size="small" color={Colors.background.primary} />
          : <ThemedText style={styles.friendButtonText}>{label}</ThemedText>}
      </TouchableOpacity>
    );
  };

  const renderMember = (memberUid: string, showStatus: boolean) => (
    <View key={memberUid} style={styles.memberRow}>
      <Avatar uid={memberUid} displayName={nameOf(memberUid)} size={36} />
      <View style={styles.memberInfo}>
        <View style={styles.nameRow}>
          <ThemedText style={styles.memberName} numberOfLines={1}>{nameOf(memberUid)}</ThemedText>
          {memberUid === crew.ownerUid && <ThemedText style={styles.ownerTag}>OWNER</ThemedText>}
        </View>
        {usernameOf(memberUid) ? <ThemedText style={styles.username} numberOfLines={1}>@{usernameOf(memberUid)}</ThemedText> : null}
      </View>
      {showStatus && renderStatus(memberUid)}
    </View>
  );

  const hiddenCount = members.length - MEMBERS_SHOWN;

  return (
    <AppBottomSheet ref={sheetRef} onClose={onClose} dismissible={!isResponding}>
      <BottomSheetScrollView contentContainerStyle={styles.content}>
        <View style={styles.hero}>
          <View style={styles.initials}>
            <ThemedText style={styles.initialsText}>{getCrewInitials(crew.name)}</ThemedText>
          </View>
          <ThemedText style={styles.invitedBy}>{nameOf(invite.inviterUid)} invited you to join</ThemedText>
          <ThemedText style={styles.crewName}>{crew.name}</ThemedText>
          {crew.description ? <ThemedText style={styles.description}>{crew.description}</ThemedText> : null}
        </View>

        {needsFriendships && (
          <ThemedText style={styles.needsText}>
            To join, you need to be friends with every member. You&apos;re not friends with{" "}
            {missingUids.length === 1 ? "1 of them" : `${missingUids.length} of them`} yet.
          </ThemedText>
        )}

        <View style={styles.membersCard}>
          <ThemedText style={styles.sectionLabel}>
            {crew.memberCount} {crew.memberCount === 1 ? "MEMBER" : "MEMBERS"}
          </ThemedText>
          {isLoadingFriends ? (
            <ActivityIndicator color={Colors.icon} style={styles.loading} />
          ) : needsFriendships ? (
            // Members still to befriend come first, so the actions are at the top.
            [...missingUids, ...members.filter((memberUid) => !missingUids.includes(memberUid))]
              .map((memberUid) => renderMember(memberUid, true))
          ) : (
            <>
              {members.slice(0, MEMBERS_SHOWN).map((memberUid) => renderMember(memberUid, false))}
              {hiddenCount > 0 && (
                <ThemedText style={styles.moreText}>
                  and {hiddenCount} more {hiddenCount === 1 ? "friend" : "friends"}
                </ThemedText>
              )}
            </>
          )}
        </View>

        {!needsFriendships && (
          <ThemedText style={styles.privacyNote}>
            Members see your workouts, milestones and weekly progress, just like your friends already do.
          </ThemedText>
        )}

        <ThemedButton
          title="JOIN CREW"
          disabled={needsFriendships || isLoadingFriends || isResponding}
          isLoading={isResponding && responding === "accepted"}
          onPress={() => respond("accepted")}
        />
        <TouchableOpacity
          style={styles.decline}
          disabled={isResponding}
          onPress={() => respond("declined")}
          accessibilityRole="button"
        >
          {isResponding && responding === "declined"
            ? <ActivityIndicator color={Colors.text.secondary} />
            : <ThemedText style={styles.declineText}>DECLINE</ThemedText>}
        </TouchableOpacity>
        <ThemedText style={styles.expiry}>
          {needsFriendships
            ? `Your invitation stays open for ${daysLeft} more ${daysLeft === 1 ? "day" : "days"}.`
            : `Invitation expires in ${daysLeft} ${daysLeft === 1 ? "day" : "days"}`}
        </ThemedText>
      </BottomSheetScrollView>
    </AppBottomSheet>
  );
}

const styles = StyleSheet.create({
  content: { padding: 24, paddingBottom: 40, gap: 16 },
  hero: { alignItems: "center", gap: 6 },
  initials: {
    width: 56,
    height: 56,
    borderRadius: 14,
    backgroundColor: "rgba(211, 174, 75, 0.14)",
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 6,
  },
  initialsText: { color: Colors.accent.primary, fontSize: 20, fontFamily: Typography.family.primary.bold },
  invitedBy: { fontSize: 12, color: Colors.text.secondary },
  crewName: { fontSize: 22, textAlign: "center", fontFamily: Typography.family.primary.bold },
  description: { fontSize: 13, color: Colors.text.secondary, textAlign: "center" },
  needsText: { fontSize: 13, lineHeight: 19, color: Colors.accent.primary, textAlign: "center" },
  membersCard: {
    gap: 4,
    padding: 16,
    backgroundColor: Colors.background.primary,
    borderColor: Colors.cardBorder,
    borderWidth: 1,
    borderRadius: 12,
  },
  sectionLabel: { fontSize: 11, letterSpacing: 0.5, color: Colors.icon, marginBottom: 6, fontFamily: Typography.family.primary.bold },
  loading: { paddingVertical: 16 },
  memberRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 6 },
  memberInfo: { flex: 1, gap: 2 },
  nameRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  memberName: { flexShrink: 1, fontSize: 14, fontFamily: Typography.family.primary.semibold },
  username: { fontSize: 11, color: Colors.icon },
  ownerTag: { fontSize: 9, letterSpacing: 0.6, color: Colors.accent.primary, fontFamily: Typography.family.primary.bold },
  moreText: { fontSize: 12, color: Colors.icon, paddingTop: 4 },
  friendsLabel: { fontSize: 12, color: Colors.icon },
  requestedLabel: { fontSize: 11, letterSpacing: 0.6, color: Colors.text.secondary, fontFamily: Typography.family.primary.bold },
  friendButton: {
    minWidth: 92,
    height: 30,
    paddingHorizontal: 10,
    borderRadius: Border.radius.md,
    backgroundColor: Colors.accent.primary,
    justifyContent: "center",
    alignItems: "center",
  },
  friendButtonText: { fontSize: 11, letterSpacing: 0.6, color: Colors.background.primary, fontFamily: Typography.family.primary.bold },
  privacyNote: { fontSize: 12, lineHeight: 18, color: Colors.icon, textAlign: "center" },
  decline: { alignItems: "center", padding: 10 },
  declineText: { fontSize: 13, letterSpacing: 0.6, color: Colors.text.secondary, fontFamily: Typography.family.primary.bold },
  expiry: { fontSize: 11, color: Colors.icon, textAlign: "center" },
});
