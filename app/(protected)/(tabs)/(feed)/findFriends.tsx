import { confirmEndFriendship } from "@/lib/crews/confirmEndFriendship";
import { invitationDestination } from "@/lib/utils/appLinks";
import { getPublicProfile } from "@/services/user-service";
import { usePendingAppLinkStore } from "@/stores/pending-app-link-store";
import FriendCard from "@/components/feed/findFriends/FriendCard";
import { ThemedText } from "@/components/themed-text";
import Input from "@/components/ui/Input";
import { Border, Colors, Typography } from "@/constants/theme";
import {
  cancelFriendRequest,
  removeFriend,
  respondToFriendRequest,
  searchUserByUsername,
  sendFriendRequest,
} from "@/services/social-service";
import { useUserStore } from "@/stores/user-store";
import { FontAwesome5, FontAwesome6, MaterialIcons } from "@expo/vector-icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useEffect, useState } from "react";
import { ActivityIndicator, Alert, StyleSheet, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

const FindFriends = () => {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { user } = useUserStore();
  const uid = user?.uid ?? "";
  const { inviteUid } = useLocalSearchParams<{ inviteUid?: string }>();
  const isInvitation = inviteUid !== undefined;
  const invitation = invitationDestination(inviteUid);
  const invitationQuery = useQuery({
    queryKey: ["friend-invitation", uid, inviteUid],
    enabled: !!uid && !!invitation,
    retry: false,
    queryFn: async () => {
      const profile = await getPublicProfile(invitation!.uid);
      if (!profile?.username) return null;
      const result = await searchUserByUsername(profile.username);
      // Never display another account if a username changed between these reads.
      return result?.uid === invitation!.uid ? result : null;
    },
  });

  useEffect(() => {
    const { pending, clear } = usePendingAppLinkStore.getState();
    if (pending?.destination.type === "friend-invitation" && pending.destination.uid === inviteUid && (!pending.ownerUid || pending.ownerUid === uid)) {
      clear(pending.receivedAt);
    }
  }, [inviteUid, uid]);

  const [searchQuery, setSearchQuery] = useState("");

  const {
    mutate: searchUserByUsernameFunc,
    isPending,
    data: searchData,
  } = useMutation({
    mutationFn: async (username: string) => {
      const result = await searchUserByUsername(username);
      return result;
    },
    mutationKey: ["search-user-by-username"],
  });

  const data = isInvitation ? (invitation ? invitationQuery.data : null) : searchData;
  const refreshResult = () => {
    if (isInvitation) void invitationQuery.refetch();
    else if (searchQuery) searchUserByUsernameFunc(searchQuery);
  };
  const showRequestError = () => Alert.alert("Unable to update friendship", "Please check your connection and try again.");

  const { mutate: cancelFriendRequestFunc, isPending: isPendingCancel } = useMutation({
    mutationFn: async (requestId: string) => {
      const result = await cancelFriendRequest(requestId);
      if (!result.success) {
        throw new Error(result.message ?? "Failed to cancel friend request.");
      }
      return result;
    },
    onError: showRequestError,
    onSuccess: () => {
      refreshResult();
      queryClient.invalidateQueries({ queryKey: ["sent-friend-requests", uid] });
    },
  });

  const { mutate: respondToFriendRequestFunc, isPending: isPendingResponse } = useMutation({
    mutationFn: async ({ requestId, action }: { requestId: string; action: "accepted" | "declined" }) => {
      const result = await respondToFriendRequest(requestId, action);
      if (!result.success) {
        throw new Error(result.message ?? "Failed to respond to friend request.");
      }
      return result;
    },
    onError: showRequestError,
    onSuccess: () => {
      refreshResult();
      queryClient.invalidateQueries({ queryKey: ["incoming-friend-requests", uid] });
      queryClient.invalidateQueries({ queryKey: ["user-friends", uid] });
    },
  });

  const { mutate: removeFriedFunc, isPending: isPendingRemove } = useMutation({
    mutationFn: async (friendUid: string) => {
      const result = await removeFriend(friendUid);
      if (!result.success) {
        throw new Error(result.message ?? "Failed to remove friend.");
      }
      return result;
    },
    onError: showRequestError,
    onSuccess: () => {
      refreshResult();
    },
  });

  const {
    mutate: sendFriendRequestFunc,
    isPending: isPendingSent,
  } = useMutation({
    mutationFn: async (id: string) => {
      const result = await sendFriendRequest(id);
      if (!result.success) {
        throw new Error(result.message ?? "Failed to send friend request.");
      }
    },
    onError: showRequestError,
    onSuccess: () => {
      refreshResult();
      queryClient.invalidateQueries({ queryKey: ["sent-friend-requests", uid] });
    },
  });

  const handleSearchForUserButtonPress = () => {
    if (!searchQuery.trim()) return;
    searchUserByUsernameFunc(searchQuery);
  };

  const isValidUsername = (username: string) => {
    const regex = new RegExp("^[a-zA-Z0-9_.]{3,20}$");
    return regex.test(username);
  };

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      {/* HEADER */}
      <View style={styles.header}>
        <TouchableOpacity style={styles.iconContainer} onPress={() => router.canGoBack() ? router.back() : router.replace("/(protected)/(tabs)/(feed)/feed")}>
          <FontAwesome6 name="arrow-left" size={14} color={Colors.gray} />
        </TouchableOpacity>
        <View style={{ justifyContent: "center", alignItems: "center", gap: 2 }}>
          <ThemedText style={styles.headerText}>{isInvitation ? "FRIEND INVITATION" : "FIND FRIENDS"}</ThemedText>
          <ThemedText style={styles.headerSubtitle}>BUILD YOUR TRAINING CIRCLE</ThemedText>
        </View>
      </View>

      <View style={{ paddingHorizontal: 24, paddingVertical: 16, gap: 24 }}>
        {/* SEARCH BAR */}
        {!isInvitation && <View style={styles.cardContainer}>
          <ThemedText style={styles.usernameSearchTitle}>USERNAME SEARCH</ThemedText>
          <View style={styles.usernameSearchInputAndButton}>
            <Input
              selectTextOnFocus
              clearable
              placeholder="Enter exact username"
              placeholderTextColor={Colors.icon}
              value={searchQuery}
              onChangeText={setSearchQuery}
              containerStyle={{
                backgroundColor: Colors.input,
                borderColor: Colors.inputBorder,
                flex: 1,
              }}
              preIcon={{
                familyIcon: MaterialIcons,
                name: "alternate-email",
              }}
              onSubmitEditing={handleSearchForUserButtonPress}
            />
            <TouchableOpacity
              style={[styles.usernameSearchButton, { opacity: !isValidUsername(searchQuery) ? 0.5 : 1 }]}
              onPress={handleSearchForUserButtonPress}
              disabled={!isValidUsername(searchQuery)}
            >
              <MaterialIcons name="search" size={24} color={Colors.background.primary} />
            </TouchableOpacity>
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 5, paddingTop: 12 }}>
            <FontAwesome5 name="info-circle" size={12} color={Colors.accent.secondary} />
            <ThemedText style={styles.usernameSearchInfoText}>Search requires exact username match. </ThemedText>
          </View>
        </View>}

        {/* SEARCH RESULTS */}
        <View style={styles.searchResults}>
          {isInvitation && invitationQuery.isError ? (
            <View>
              <ThemedText style={styles.searchEmptyStateText}>Unable to load this invitation. Check your connection and try again.</ThemedText>
              <TouchableOpacity onPress={() => void invitationQuery.refetch()} accessibilityRole="button">
                <ThemedText style={styles.searchEmptyStateText}>Try again</ThemedText>
              </TouchableOpacity>
            </View>
          ) : (isInvitation ? !!invitation && invitationQuery.isPending : isPending) ? (
            <ActivityIndicator />
          ) : (
            <>
              {data === undefined ? (
                <ThemedText style={styles.searchEmptyStateText}>Find people you train with.</ThemedText>
              ) : data === null && (searchQuery || isInvitation) ? (
                <ThemedText style={styles.searchEmptyStateText}>{isInvitation ? "This invitation is unavailable." : "User not found."}</ThemedText>
              ) : (
                data !== null && (
                  <FriendCard
                    data={data}
                    isPending={isPendingCancel || isPendingSent || isPendingResponse || isPendingRemove}
                    onAccept={(requestId) =>
                      respondToFriendRequestFunc({
                        requestId,
                        action: "accepted",
                      })
                    }
                    onDecline={(requestId) =>
                      respondToFriendRequestFunc({
                        requestId,
                        action: "declined",
                      })
                    }
                    onCancel={(requestId) => cancelFriendRequestFunc(requestId)}
                    onRemove={(uid) => confirmEndFriendship({
                      action: "unfriend",
                      otherUid: uid,
                      otherName: data.displayName ?? "",
                      onConfirm: () => removeFriedFunc(uid),
                    })}
                    onSend={(uid) => sendFriendRequestFunc(uid)}
                  />
                )
              )}
            </>
          )}
        </View>
      </View>
    </SafeAreaView>
  );
};

export default FindFriends;

const styles = StyleSheet.create({
  container: {
    backgroundColor: Colors.background.primary,
    flex: 1,
  },
  header: {
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 24,
    borderBottomWidth: 1,
    borderBottomColor: "#15181c49",
    height: 65,
  },
  headerText: {
    fontSize: 16,
    lineHeight: 24,
    letterSpacing: 0.4,
    fontFamily: Typography.family.primary.semibold,
  },
  headerSubtitle: {
    fontSize: 10,
    lineHeight: 15,
    letterSpacing: 0.5,
    color: Colors.icon,
  },
  iconContainer: {
    position: "absolute",
    left: 24,
    backgroundColor: Colors.background.secondary,
    width: 40,
    height: 40,
    borderRadius: Border.radius.md,
    justifyContent: "center",
    alignItems: "center",
    borderColor: Colors.cardBorder,
    borderWidth: 1,
  },

  cardContainer: {
    backgroundColor: Colors.background.secondary,
    borderColor: Colors.cardBorder,
    borderWidth: 1,
    borderRadius: 12,
    padding: 20,
    // shadowColor: "#000",
    // shadowOffset: { width: 0, height: 4 },
    // shadowOpacity: 0.65,
    // shadowRadius: 6,
    // elevation: 6,
  },
  usernameSearchTitle: {
    fontFamily: Typography.family.primary.semibold,
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 0.6,
    color: Colors.gray,
  },
  usernameSearchInputAndButton: {
    paddingVertical: 16,
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 12,
    borderBottomWidth: 1,
    borderBottomColor: Colors.input,
  },
  usernameSearchButton: {
    backgroundColor: Colors.accent.primary,
    width: 48,
    height: 48,
    borderRadius: Border.radius.md,
    justifyContent: "center",
    alignItems: "center",
  },
  usernameSearchInfoText: {
    fontSize: 12,
    color: Colors.icon,
  },

  searchResults: {
    height: 150,
    justifyContent: "center",
    alignItems: "center",
  },
  searchEmptyStateText: {
    fontSize: 12,
    color: Colors.icon,
  },
});
