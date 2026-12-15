import CrewScreenHeader from "@/components/crews/CrewScreenHeader";
import FriendPickerList, { PickerFriend } from "@/components/crews/FriendPickerList";
import MissingFriendshipsSheet, { MissingFriend } from "@/components/crews/MissingFriendshipsSheet";
import { ThemedText } from "@/components/themed-text";
import Progressbar from "@/components/ui/Progressbar";
import ThemedButton from "@/components/ui/ThemedButton";
import { Colors, Typography } from "@/constants/theme";
import { crewQueryKeys } from "@/hooks/crews/useMyCrews";
import { useQuery } from "@/hooks/useQuery";
import { getCrewDetails, getCrewErrorMessage, getCrewInviteOptions, inviteToCrew } from "@/services/crew-service";
import { getUserFriends } from "@/services/social-service";
import { useUserStore } from "@/stores/user-store";
import { CREW_MAX_MEMBERS } from "@builtmode/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { ActivityIndicator, Alert, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

/** Enough to load every friend in one go: the picker needs them all to check who can be invited. */
const ALL_FRIENDS_LIMIT = 500;

export default function InviteToCrew() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const crewId = id ?? "";
  const router = useRouter();
  const queryClient = useQueryClient();
  const uid = useUserStore((state) => state.user?.uid ?? "");

  const [selectedUids, setSelectedUids] = useState<string[]>([]);
  const [missing, setMissing] = useState<{ friendName: string; people: MissingFriend[] } | null>(null);

  const detailsQuery = useQuery({
    queryKey: crewQueryKeys.details(crewId),
    queryFn: getCrewDetails,
    params: { crewId },
    enabled: !!crewId && !!uid,
  });
  const friendsQuery = useQuery({
    queryKey: ["crew-picker-friends", uid],
    queryFn: getUserFriends,
    params: { uid, limitCount: ALL_FRIENDS_LIMIT },
    enabled: !!uid,
  });
  const optionsQuery = useQuery({
    queryKey: [...crewQueryKeys.inviteOptions, uid, crewId],
    queryFn: getCrewInviteOptions,
    params: { crewId },
    enabled: !!crewId && !!uid,
  });
  const details = detailsQuery.data;
  const options = optionsQuery.data;

  const memberUids = useMemo(() => details?.members.map((member) => member.uid) ?? [], [details]);

  // Members' names are needed too, for "Not friends with Dante" captions.
  const nameByUid = useMemo(() => {
    const names: Record<string, string> = {};
    (friendsQuery.data?.friends ?? []).forEach((friend) => { names[friend.uid] = friend.displayName ?? friend.usernameLower; });
    details?.members.forEach((member) => { names[member.uid] = member.displayName; });
    return names;
  }, [friendsQuery.data, details]);

  // Members and people already invited don't appear in the list at all.
  const friends: PickerFriend[] = useMemo(() => {
    const alreadyIn = new Set(options?.alreadyInCrewUids ?? []);
    return (friendsQuery.data?.friends ?? [])
      .filter((friend) => !alreadyIn.has(friend.uid))
      .map((friend) => ({ uid: friend.uid, displayName: friend.displayName ?? friend.usernameLower, username: friend.usernameLower }));
  }, [friendsQuery.data, options]);

  const spotsUsed = (details?.memberCount ?? 0) + (details?.pendingInviteCount ?? 0);
  const spotsLeft = CREW_MAX_MEMBERS - spotsUsed;

  const { mutate: send, isPending: isSending } = useMutation({
    mutationFn: () => inviteToCrew({ crewId, inviteeUids: selectedUids }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: crewQueryKeys.details(crewId) });
      queryClient.invalidateQueries({ queryKey: crewQueryKeys.inviteOptions });
      router.back();
    },
    onError: (error) => {
      queryClient.invalidateQueries({ queryKey: crewQueryKeys.inviteOptions });
      queryClient.invalidateQueries({ queryKey: crewQueryKeys.details(crewId) });
      Alert.alert("Couldn't send invitations", getCrewErrorMessage(error));
    },
  });

  const toggleFriend = (friendUid: string) => {
    if (selectedUids.includes(friendUid)) {
      setSelectedUids(selectedUids.filter((selected) => selected !== friendUid));
    } else if (selectedUids.length >= spotsLeft) {
      Alert.alert("Crew is full", `A crew can have up to ${CREW_MAX_MEMBERS} people, including invitations.`);
    } else {
      setSelectedUids([...selectedUids, friendUid]);
    }
  };

  const showMissing = (friend: PickerFriend, missingUids: string[]) => {
    setMissing({
      friendName: friend.displayName,
      people: missingUids.map((missingUid) => ({
        uid: missingUid,
        displayName: nameByUid[missingUid] ?? "A member",
        isSelected: selectedUids.includes(missingUid),
      })),
    });
  };

  const isLoading = detailsQuery.isLoading || friendsQuery.isLoading || optionsQuery.isLoading;
  const loadError = detailsQuery.error ?? optionsQuery.error ?? friendsQuery.error;
  const inviteLabel = selectedUids.length === 1 ? "SEND 1 INVITE" : `SEND ${selectedUids.length} INVITES`;

  const renderBody = () => {
    if (isLoading) return <ActivityIndicator accessibilityLabel="Loading friends" color={Colors.icon} style={styles.state} />;
    if (loadError || !details || !options) {
      return <ThemedText style={styles.stateText}>{getCrewErrorMessage(loadError, "Couldn't load this crew.")}</ThemedText>;
    }
    return (
      <>
        <View style={styles.spotsCard}>
          <View style={styles.spotsRow}>
            <ThemedText style={styles.spotsTitle}>{spotsUsed + selectedUids.length} of {CREW_MAX_MEMBERS} spots used</ThemedText>
            <ThemedText style={styles.spotsMeta}>
              {details.memberCount} {details.memberCount === 1 ? "member" : "members"} · {details.pendingInviteCount} invited
            </ThemedText>
          </View>
          <Progressbar percentage={Math.min(100, ((spotsUsed + selectedUids.length) / CREW_MAX_MEMBERS) * 100)} height={6} />
        </View>
        {friends.length === 0 ? (
          <ThemedText style={styles.stateText}>All of your friends are already in this crew or invited.</ThemedText>
        ) : (
          <FriendPickerList
            friends={friends}
            memberUids={memberUids}
            selectedUids={selectedUids}
            onToggle={toggleFriend}
            notFriendsWith={options.notFriendsWith}
            unavailableUids={options.unavailableUids}
            nameByUid={nameByUid}
            onShowMissing={showMissing}
            disabled={isSending}
          />
        )}
      </>
    );
  };

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === "ios" ? "padding" : "height"}>
      <SafeAreaView style={styles.screen} edges={["top", "bottom"]}>
        <CrewScreenHeader title="INVITE FRIENDS" subtitle={details?.name.toUpperCase()} />
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          {renderBody()}
        </ScrollView>
        <View style={styles.footer}>
          <ThemedButton
            title={selectedUids.length === 0 ? "SELECT FRIENDS TO INVITE" : inviteLabel}
            disabled={selectedUids.length === 0 || isSending}
            isLoading={isSending}
            onPress={() => send()}
          />
        </View>
      </SafeAreaView>

      {missing && (
        <MissingFriendshipsSheet friendName={missing.friendName} people={missing.people} onClose={() => setMissing(null)} />
      )}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background.primary },
  content: { padding: 24, gap: 20, paddingBottom: 32 },
  state: { paddingVertical: 48 },
  stateText: { fontSize: 13, lineHeight: 19, color: Colors.text.secondary, textAlign: "center", paddingVertical: 16 },
  spotsCard: {
    gap: 10,
    padding: 16,
    backgroundColor: Colors.background.secondary,
    borderColor: Colors.cardBorder,
    borderWidth: 1,
    borderRadius: 12,
  },
  spotsRow: { gap: 2 },
  spotsTitle: { fontSize: 14, fontFamily: Typography.family.primary.semibold },
  spotsMeta: { fontSize: 12, color: Colors.icon },
  footer: { paddingHorizontal: 24, paddingTop: 12, paddingBottom: 8, borderTopWidth: 1, borderTopColor: Colors.cardBorder },
});
