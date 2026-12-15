import { ThemedText } from "@/components/themed-text";
import ThemedButton from "@/components/ui/ThemedButton";
import { Border, Colors, Typography } from "@/constants/theme";
import { useCrewInvitations } from "@/hooks/crews/useCrewInvitations";
import { useMyCrews } from "@/hooks/crews/useMyCrews";
import { usePublicProfile } from "@/hooks/user/usePublicProfile";
import { CrewInvitation } from "@/services/crew-service";
import { useUserStore } from "@/stores/user-store";
import { CREW_MAX_PER_USER } from "@builtmode/shared";
import { FontAwesome6, MaterialIcons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet, TouchableOpacity, View } from "react-native";
import CrewInvitationSheet from "./CrewInvitationSheet";
import CrewListRow, { getCrewInitials } from "./CrewListRow";

/** One invitation in the list: the crew and who sent it. Tapping opens the full invitation. */
const InvitationRow = ({ invitation, onPress }: { invitation: CrewInvitation; onPress: () => void }) => {
  const { profile: inviter } = usePublicProfile(invitation.invite.inviterUid);
  return (
    <TouchableOpacity
      activeOpacity={0.85}
      style={styles.invitationRow}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`Invitation to ${invitation.crew.name}`}
    >
      <View style={styles.invitationIcon}>
        <ThemedText style={styles.invitationInitials}>{getCrewInitials(invitation.crew.name)}</ThemedText>
      </View>
      <View style={styles.invitationText}>
        <ThemedText style={styles.invitationTitle} numberOfLines={1}>{invitation.crew.name}</ThemedText>
        <ThemedText style={styles.invitationSubtitle} numberOfLines={1}>
          {inviter?.displayName ? `From ${inviter.displayName}` : "Crew invitation"}
        </ThemedText>
      </View>
      <View style={styles.newBadge}>
        <ThemedText style={styles.newBadgeText}>VIEW</ThemedText>
      </View>
    </TouchableOpacity>
  );
};

const CrewsEmptyState = ({ onCreate }: { onCreate: () => void }) => (
  <View style={styles.emptyCard}>
    <View style={styles.emptyIcon}>
      <FontAwesome6 name="people-group" size={30} color={Colors.gray} />
    </View>
    <ThemedText style={styles.emptyTitle}>No crews yet</ThemedText>
    <ThemedText style={styles.emptyBody}>
      Start a private crew with friends who all know each other, and keep each other consistent.
    </ThemedText>
    <ThemedButton title="CREATE CREW" onPress={onCreate} style={styles.emptyButton} />
  </View>
);

type Props = {
  /** Set when a crew invitation notification opened this screen: that invitation opens by itself. */
  invitationCrewId?: string;
};

/** The Crews side of the Friends screen: invitations, your crews, and Create Crew. */
export default function CrewsTab({ invitationCrewId }: Props) {
  const router = useRouter();
  const uid = useUserStore((state) => state.user?.uid ?? "");
  const [openInvitation, setOpenInvitation] = useState<CrewInvitation | null>(null);
  // Only a pull shows the spinner. Tying it to background refetches leaves a gap on iOS.
  const [isPullRefreshing, setIsPullRefreshing] = useState(false);

  const { data: crews, isLoading: isLoadingCrews, error: crewsError, refetch: refetchCrews } = useMyCrews();
  const { data: invitations, refetch: refetchInvitations } = useCrewInvitations();

  // The notification's invitation shows once. If it has expired or been cancelled, it isn't
  // in the list, and the user just sees their crews.
  const [isNotificationHandled, setIsNotificationHandled] = useState(false);
  const notificationInvitation = invitationCrewId && !isNotificationHandled
    ? invitations?.find((invitation) => invitation.crew.crewId === invitationCrewId)
    : undefined;
  const shownInvitation = openInvitation ?? notificationInvitation ?? null;
  const closeInvitation = () => {
    setOpenInvitation(null);
    setIsNotificationHandled(true);
  };

  const crewList = crews ?? [];
  const isAtLimit = crewList.length >= CREW_MAX_PER_USER;
  const goToCreate = () => router.push("/(protected)/(tabs)/(feed)/crews/create");

  // Crew names aren't unique, so crews sharing a name also show who owns them.
  const nameCounts = new Map<string, number>();
  crewList.forEach((crew) => nameCounts.set(crew.name, (nameCounts.get(crew.name) ?? 0) + 1));

  const refresh = async () => {
    setIsPullRefreshing(true);
    await Promise.all([refetchCrews(), refetchInvitations()]);
    setIsPullRefreshing(false);
  };

  return (
    <>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={isPullRefreshing} onRefresh={refresh} tintColor={Colors.icon} />}
      >
        {(invitations?.length ?? 0) > 0 && (
          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <ThemedText style={styles.sectionTitle}>CREW INVITATIONS</ThemedText>
              <ThemedText style={styles.sectionCount}>{invitations?.length}</ThemedText>
            </View>
            <View style={styles.list}>
              {invitations?.map((invitation) => (
                <InvitationRow
                  key={invitation.invite.inviteId}
                  invitation={invitation}
                  onPress={() => setOpenInvitation(invitation)}
                />
              ))}
            </View>
          </View>
        )}

        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <ThemedText style={styles.sectionTitle}>YOUR CREWS</ThemedText>
            {crewList.length > 0 && (
              <ThemedText style={styles.sectionCount}>{crewList.length} OF {CREW_MAX_PER_USER}</ThemedText>
            )}
          </View>

          {isLoadingCrews ? (
            <ActivityIndicator accessibilityLabel="Loading crews" color={Colors.icon} style={styles.loading} />
          ) : crewsError ? (
            <ThemedText style={styles.errorText}>Couldn&apos;t load your crews. Pull down to try again.</ThemedText>
          ) : crewList.length === 0 ? (
            <CrewsEmptyState onCreate={goToCreate} />
          ) : (
            <>
              <View style={styles.list}>
                {crewList.map((crew) => (
                  <CrewListRow
                    key={crew.crewId}
                    crew={crew}
                    isOwner={crew.ownerUid === uid}
                    showOwnerName={(nameCounts.get(crew.name) ?? 0) > 1}
                    onPress={() => router.push(`/(protected)/(tabs)/(feed)/crews/${crew.crewId}`)}
                  />
                ))}
              </View>
              <TouchableOpacity
                activeOpacity={0.85}
                style={[styles.createButton, isAtLimit && styles.disabled]}
                onPress={goToCreate}
                disabled={isAtLimit}
                accessibilityRole="button"
                accessibilityState={{ disabled: isAtLimit }}
              >
                <MaterialIcons name="add" size={18} color={Colors.accent.primary} />
                <ThemedText style={styles.createText}>CREATE CREW</ThemedText>
              </TouchableOpacity>
              {isAtLimit && (
                <ThemedText style={styles.limitText}>
                  You&apos;re in {CREW_MAX_PER_USER} crews, the most allowed. Leave one to create another.
                </ThemedText>
              )}
            </>
          )}
        </View>
      </ScrollView>

      {shownInvitation && <CrewInvitationSheet invitation={shownInvitation} onClose={closeInvitation} />}
    </>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 24, paddingTop: 16, paddingBottom: 40, gap: 24 },
  section: { gap: 12 },
  sectionHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  sectionTitle: { fontFamily: Typography.family.primary.bold, fontSize: 14, letterSpacing: 0.35, color: Colors.icon },
  sectionCount: { fontSize: 11, letterSpacing: 0.5, color: Colors.icon, fontFamily: Typography.family.secondary.medium },
  list: { gap: 10 },
  loading: { paddingVertical: 24 },
  errorText: { fontSize: 13, color: Colors.text.secondary, textAlign: "center", paddingVertical: 24 },
  invitationRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 16,
    backgroundColor: Colors.background.secondary,
    borderColor: "#c6a34a55",
    borderWidth: 1,
    borderRadius: 12,
  },
  invitationIcon: {
    width: 40,
    height: 40,
    borderRadius: Border.radius.md,
    backgroundColor: "#c6a34a38",
    justifyContent: "center",
    alignItems: "center",
  },
  invitationInitials: { color: Colors.accent.primary, fontSize: 14, fontFamily: Typography.family.primary.bold },
  invitationText: { flex: 1, gap: 4 },
  invitationTitle: { fontSize: 14, fontFamily: Typography.family.primary.semibold },
  invitationSubtitle: { fontSize: 12, color: Colors.icon },
  newBadge: {
    paddingHorizontal: 10,
    height: 26,
    borderRadius: Border.radius.md,
    backgroundColor: Colors.accent.primary,
    justifyContent: "center",
  },
  newBadgeText: { fontSize: 11, letterSpacing: 0.6, color: Colors.background.primary, fontFamily: Typography.family.primary.bold },
  createButton: {
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: 6,
    height: 48,
    borderRadius: 12,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: Colors.accent.primary,
  },
  createText: { color: Colors.accent.primary, fontSize: 13, letterSpacing: 0.8, fontFamily: Typography.family.primary.bold },
  disabled: { opacity: 0.4 },
  limitText: { fontSize: 12, color: Colors.icon, textAlign: "center" },
  emptyCard: {
    alignItems: "center",
    gap: 10,
    padding: 24,
    backgroundColor: Colors.background.secondary,
    borderColor: Colors.cardBorder,
    borderWidth: 1,
    borderRadius: 12,
  },
  emptyIcon: {
    width: 72,
    height: 72,
    borderRadius: 36,
    borderWidth: 1.5,
    borderStyle: "dashed",
    borderColor: Colors.inputBorder,
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 4,
  },
  emptyTitle: { fontSize: 16, fontFamily: Typography.family.primary.bold },
  emptyBody: { fontSize: 13, lineHeight: 19, color: Colors.text.secondary, textAlign: "center" },
  emptyButton: { alignSelf: "stretch", marginTop: 6 },
});
