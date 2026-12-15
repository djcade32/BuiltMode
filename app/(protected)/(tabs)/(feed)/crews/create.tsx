import CrewForm, { isValidCrewName } from "@/components/crews/CrewForm";
import CrewScreenHeader from "@/components/crews/CrewScreenHeader";
import FriendPickerList, { PickerFriend } from "@/components/crews/FriendPickerList";
import MissingFriendshipsSheet, { MissingFriend } from "@/components/crews/MissingFriendshipsSheet";
import { ThemedText } from "@/components/themed-text";
import ThemedButton from "@/components/ui/ThemedButton";
import { Colors, Typography } from "@/constants/theme";
import { crewQueryKeys } from "@/hooks/crews/useMyCrews";
import { useQuery } from "@/hooks/useQuery";
import { createCrew, getCrewErrorMessage, getCrewInviteOptions } from "@/services/crew-service";
import { getUserFriends } from "@/services/social-service";
import { useUserStore } from "@/stores/user-store";
import { CREW_MAX_MEMBERS } from "@builtmode/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { ActivityIndicator, Alert, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

/** Enough to load every friend in one go: the picker needs them all to check who can be invited. */
const ALL_FRIENDS_LIMIT = 500;
// The owner takes one of the crew's spots.
const MAX_INVITEES = CREW_MAX_MEMBERS - 1;

export default function CreateCrew() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const uid = useUserStore((state) => state.user?.uid ?? "");

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [selectedUids, setSelectedUids] = useState<string[]>([]);
  const [missing, setMissing] = useState<{ friendName: string; people: MissingFriend[] } | null>(null);

  const { data: friendsData, isLoading: isLoadingFriends, error: friendsError } = useQuery({
    queryKey: ["crew-picker-friends", uid],
    queryFn: getUserFriends,
    params: { uid, limitCount: ALL_FRIENDS_LIMIT },
    enabled: !!uid,
  });
  const { data: options, isLoading: isLoadingOptions, error: optionsError } = useQuery({
    queryKey: [...crewQueryKeys.inviteOptions, uid, "new"],
    queryFn: getCrewInviteOptions,
    params: {},
    enabled: !!uid,
  });

  const friends: PickerFriend[] = useMemo(
    () => (friendsData?.friends ?? []).map((friend) => ({
      uid: friend.uid,
      displayName: friend.displayName ?? friend.usernameLower,
      username: friend.usernameLower,
    })),
    [friendsData],
  );
  const nameByUid = useMemo(
    () => Object.fromEntries(friends.map((friend) => [friend.uid, friend.displayName])),
    [friends],
  );

  const { mutate: submit, isPending: isCreating } = useMutation({
    mutationFn: () => createCrew({ name, description, inviteeUids: selectedUids }),
    onSuccess: ({ crewId }) => {
      queryClient.invalidateQueries({ queryKey: crewQueryKeys.myCrews });
      router.replace(`/(protected)/(tabs)/(feed)/crews/${crewId}`);
    },
    onError: (error) => {
      // A friendship may have changed since the list loaded, so load it again.
      queryClient.invalidateQueries({ queryKey: crewQueryKeys.inviteOptions });
      Alert.alert("Couldn't create crew", getCrewErrorMessage(error));
    },
  });

  const toggleFriend = (friendUid: string) => {
    if (selectedUids.includes(friendUid)) {
      setSelectedUids(selectedUids.filter((selected) => selected !== friendUid));
    } else if (selectedUids.length >= MAX_INVITEES) {
      Alert.alert("Crew is full", `A crew can have up to ${CREW_MAX_MEMBERS} people, including you.`);
    } else {
      setSelectedUids([...selectedUids, friendUid]);
    }
  };

  const showMissing = (friend: PickerFriend, missingUids: string[]) => {
    setMissing({
      friendName: friend.displayName,
      people: missingUids.map((missingUid) => ({
        uid: missingUid,
        displayName: nameByUid[missingUid] ?? "A friend",
        isSelected: selectedUids.includes(missingUid),
      })),
    });
  };

  const isLoading = isLoadingFriends || isLoadingOptions;
  const canCreate = isValidCrewName(name) && selectedUids.length > 0 && !isCreating;

  const renderFriends = () => {
    if (isLoading) return <ActivityIndicator accessibilityLabel="Loading friends" color={Colors.icon} style={styles.state} />;
    if (friendsError || optionsError || !options) {
      return <ThemedText style={styles.stateText}>Couldn&apos;t load your friends. Go back and try again.</ThemedText>;
    }
    if (friends.length === 0) {
      return <ThemedText style={styles.stateText}>Add a friend first. Crews are made up of friends who all know each other.</ThemedText>;
    }
    return (
      <FriendPickerList
        friends={friends}
        memberUids={[]}
        selectedUids={selectedUids}
        onToggle={toggleFriend}
        notFriendsWith={options.notFriendsWith}
        unavailableUids={options.unavailableUids}
        nameByUid={nameByUid}
        onShowMissing={showMissing}
        disabled={isCreating}
      />
    );
  };

  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
    >
      <SafeAreaView style={styles.screen} edges={["top", "bottom"]}>
        <CrewScreenHeader title="CREATE CREW" subtitle="PRIVATE AND INVITATION ONLY" />

        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <CrewForm
            name={name}
            description={description}
            onChangeName={setName}
            onChangeDescription={setDescription}
            editable={!isCreating}
          />

          <View style={styles.inviteHeader}>
            <ThemedText style={styles.sectionTitle}>INVITE FRIENDS</ThemedText>
            <ThemedText style={styles.selectedCount}>{selectedUids.length} SELECTED</ThemedText>
          </View>
          {renderFriends()}
        </ScrollView>

        <View style={styles.footer}>
          <ThemedText style={styles.footerNote}>Private and invitation only. Friends must accept to join.</ThemedText>
          <ThemedButton title="CREATE CREW" disabled={!canCreate} isLoading={isCreating} onPress={() => submit()} />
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
  inviteHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 8 },
  sectionTitle: { fontFamily: Typography.family.primary.bold, fontSize: 14, letterSpacing: 0.35, color: Colors.icon },
  selectedCount: { fontSize: 11, letterSpacing: 0.5, color: Colors.accent.primary, fontFamily: Typography.family.secondary.medium },
  state: { paddingVertical: 24 },
  stateText: { fontSize: 13, lineHeight: 19, color: Colors.text.secondary, textAlign: "center", paddingVertical: 16 },
  footer: {
    gap: 10,
    paddingHorizontal: 24,
    paddingTop: 12,
    paddingBottom: 8,
    borderTopWidth: 1,
    borderTopColor: Colors.cardBorder,
  },
  footerNote: { fontSize: 11, color: Colors.icon, textAlign: "center" },
});
