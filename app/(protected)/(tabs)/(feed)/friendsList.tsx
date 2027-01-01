import CrewsTab from "@/components/crews/CrewsTab";
import FriendRequestsSheet from "@/components/feed/friendsList/FriendRequestsSheet";
import FriendsListCard from "@/components/feed/friendsList/FriendsListCard";
import IncomingRequestsButton from "@/components/feed/friendsList/IncomingRequestsButton";
import SentRequestsButton from "@/components/feed/friendsList/SentRequestsButton";
import { ThemedText } from "@/components/themed-text";
import Input from "@/components/ui/Input";
import { Border, Colors, Typography } from "@/constants/theme";
import { useCrewInvitations } from "@/hooks/crews/useCrewInvitations";
import { useQuery } from "@/hooks/useQuery";
import { confirmEndFriendship } from "@/lib/crews/confirmEndFriendship";
import { useFirstVisitTour } from "@/hooks/tours/useFirstVisitTour";
import { crewsIntroSteps, friendsIntroSteps, SOCIAL_TOUR_TARGETS } from "@/lib/tours/socialTours";
import { hasSeenTour, TOUR_IDS } from "@/lib/tours/tourConfig";
import {
  cancelFriendRequest,
  getIncomingFriendRequests,
  getSentFriendRequests,
  getUserFriends,
  removeFriend,
  respondToFriendRequest,
} from "@/services/social-service";
import { useUserStore } from "@/stores/user-store";
import { FontAwesome5, FontAwesome6, MaterialIcons } from "@expo/vector-icons";
import { useMutation } from "@tanstack/react-query";
import { TourTarget } from "@wrack/react-native-tour-guide";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

type RequestTab = "incoming" | "sent";
type ScreenTab = "friends" | "crews";

const FriendsEmptyState = ({ onFindFriends }: { onFindFriends: () => void }) => {
  return (
    <View style={styles.emptyCircleCard}>
      <View style={styles.emptyCircleIconWrap}>
        <View style={styles.emptyCircleDashedRing}>
          <FontAwesome5 name="user-friends" size={34} color={Colors.gray} />
        </View>
      </View>

      <ThemedText style={styles.emptyCircleTitle}>Your circle is empty</ThemedText>

      <ThemedText style={styles.emptyCircleBody}>
        Add friends to see their activity, stay accountable, and compete together.
      </ThemedText>

      <TouchableOpacity activeOpacity={0.85} style={styles.emptyFindFriendsButton} onPress={onFindFriends}>
        <FontAwesome6 name="user-plus" size={14} color={Colors.accent.primary} />
        <ThemedText style={styles.emptyFindFriendsText}>FIND FRIENDS</ThemedText>
      </TouchableOpacity>
    </View>
  );
};

const SearchEmptyState = () => {
  return (
    <View style={styles.searchEmptyStateContainer}>
      <ThemedText style={styles.searchEmptyStateTitle}>No match found</ThemedText>
      <ThemedText style={styles.searchEmptyStateText}>Try another part of your friend’s name or username.</ThemedText>
    </View>
  );
};

const FriendsList = () => {
  const router = useRouter();
  // Crew notifications open this screen with ?tab=crews, and an invitation also passes its crewId.
  const { tab, crewId } = useLocalSearchParams<{ tab?: string; crewId?: string }>();
  const [screenTab, setScreenTab] = useState<ScreenTab>(tab === "crews" ? "crews" : "friends");
  const { data: crewInvitations } = useCrewInvitations();
  const crewInvitationCount = crewInvitations?.length ?? 0;
  const { user } = useUserStore();
  const uid = user?.uid ?? "";

  useFirstVisitTour(TOUR_IDS.friendsIntro, friendsIntroSteps);
  // One tour per visit: new users see Add Friends first and Crews the next time they open this
  // screen. People who saw the Friends tour before Crews existed get Crews right away.
  const [hadSeenFriendsTour] = useState(() => hasSeenTour(TOUR_IDS.friendsIntro));
  useFirstVisitTour(TOUR_IDS.crewsIntro, crewsIntroSteps, { enabled: hadSeenFriendsTour });

  const [requestsSheetVisible, setRequestsSheetVisible] = useState(false);
  const [requestsSheetTab, setRequestsSheetTab] = useState<RequestTab>("incoming");
  const [searchQuery, setSearchQuery] = useState("");
  const [submittedSearch, setSubmittedSearch] = useState("");
  const [isSearchFocused, setIsSearchFocused] = useState(false);
  const [totalFriends, setTotalFriends] = useState(0);
  const [removeFriendUid, setRemoveFriendUid] = useState<string | null>(null);

  const isSearching = submittedSearch.trim().length > 0;
  // Hides friend requests, which moves the search bar up and leaves more room for results.
  const isSearchOpen = isSearchFocused || searchQuery.trim().length > 0;

  const clearSearch = () => {
    setSubmittedSearch("");
    setSearchQuery("");
  };

  const navigateToFindFriends = () => {
    clearSearch();
    router.push("/(protected)/(tabs)/(feed)/findFriends");
  };

  const handleOpenRequestsSheet = (tab: RequestTab) => {
    setRequestsSheetTab(tab);
    setRequestsSheetVisible(true);
  };

  const {
    data: incomingRequests,
    isLoading: isLoadingIncomingRequests,
    refetch: refetchIncomingRequests,
  } = useQuery({
    queryKey: ["incoming-friend-requests", uid],
    queryFn: getIncomingFriendRequests,
    params: { uid },
    enabled: !!uid,
  });

  const {
    data: sentRequests,
    isLoading: isLoadingSentRequests,
    refetch: refetchSentRequests,
  } = useQuery({
    queryKey: ["sent-friend-requests", uid],
    queryFn: getSentFriendRequests,
    params: { uid },
    enabled: !!uid,
  });

  const {
    data: friends,
    isLoading: isLoadingFriends,
    error: friendsError,
    refetch: refetchFriends,
  } = useQuery({
    queryKey: ["user-friends", uid, submittedSearch],
    queryFn: getUserFriends,
    params: {
      uid,
      searchTerm: submittedSearch,
    },
    enabled: !!uid,
  });

  const { mutate: cancelFriendRequestFunc, isPending: isPendingCancel } = useMutation({
    mutationFn: async (requestId: string) => {
      const result = await cancelFriendRequest(requestId);
      if (!result.success) {
        throw new Error(result.message ?? "Failed to cancel friend request.");
      }
      return result;
    },
    onSuccess: () => {
      refetchSentRequests();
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
    onSuccess: () => {
      refetchIncomingRequests();
      refetchFriends();
    },
  });

  const { mutate: removeFriendFunc, isPending: isPendingRemoveFriend } = useMutation({
    mutationFn: async (friendUid: string) => {
      setRemoveFriendUid(friendUid);
      const result = await removeFriend(friendUid);
      if (!result.success) {
        setRemoveFriendUid(null);
        throw new Error(result.message ?? "Failed to remove friend.");
      }
      setRemoveFriendUid(null);
      return result;
    },
    onSuccess: () => {
      refetchFriends();
    },
  });

  useEffect(() => {
    if (submittedSearch === "") {
      setTotalFriends(friends?.total ?? 0);
    }
  }, [friends, submittedSearch]);

  const normalizedSearch = searchQuery.trim().toLowerCase().replace(/^@/, "");
  useEffect(() => {
    if (!normalizedSearch) return;
    const timer = setTimeout(() => setSubmittedSearch(normalizedSearch), 300);
    return () => clearTimeout(timer);
  }, [normalizedSearch]);

  const searchHeader = (
    <View style={styles.searchHeader}>
      <View style={styles.circleHeader}>
        <ThemedText style={styles.sectionTitle}>YOUR CIRCLE</ThemedText>

        <ThemedText style={styles.friendCount}>
          {totalFriends} {totalFriends === 1 ? "friend" : "friends"}
        </ThemedText>
      </View>

      <View style={styles.usernameSearchContainer}>
        <Input
          selectTextOnFocus
          clearable
          placeholder="Search by name or username"
          placeholderTextColor={Colors.icon}
          value={searchQuery}
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="done"
          onFocus={() => setIsSearchFocused(true)}
          onBlur={() => setIsSearchFocused(false)}
          onChangeText={(e) => {
            if (e.trim().replace(/^@/, "") === "" && submittedSearch !== "") {
              setSubmittedSearch("");
            }

            setSearchQuery(e);
          }}
          containerStyle={styles.searchInput}
          preIcon={{
            familyIcon: MaterialIcons,
            name: "search",
          }}
        />
      </View>
    </View>
  );

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: Colors.background.primary }}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
    >
      <SafeAreaView style={styles.container} edges={["top"]}>
        {/* HEADER */}
        <View style={styles.header}>
          <TouchableOpacity activeOpacity={0.8} style={styles.iconContainer} onPress={() => router.back()}>
            <FontAwesome6 name="arrow-left" size={14} color={Colors.gray} />
          </TouchableOpacity>

          <View style={styles.headerTitleContainer}>
            <ThemedText style={styles.headerText}>{screenTab === "crews" ? "CREWS" : "FRIENDS"}</ThemedText>
            <ThemedText style={styles.headerSubtitle}>
              {screenTab === "crews" ? "HOLD EACH OTHER TO IT" : "YOUR TRAINING CIRCLE"}
            </ThemedText>
          </View>

          <TourTarget id={SOCIAL_TOUR_TARGETS.addFriendsButton} style={styles.tourTarget}>
            <TouchableOpacity
              activeOpacity={0.8}
              style={styles.iconContainer}
              onPress={navigateToFindFriends}
              accessibilityRole="button"
              accessibilityLabel="Find friends"
            >
              <FontAwesome6 name="user-plus" size={14} color={Colors.gray} />
            </TouchableOpacity>
          </TourTarget>
        </View>

        {/* FRIENDS / CREWS SWITCH */}
        <View style={styles.tabSwitch} accessibilityRole="tablist">
          {(["friends", "crews"] as const).map((value) => {
            const isActive = screenTab === value;
            const button = (
              <TouchableOpacity
                key={value}
                activeOpacity={0.85}
                style={[styles.tabButton, isActive && styles.tabButtonActive]}
                onPress={() => {
                  setScreenTab(value);
                  // Leaving Friends removes the search bar, which may not report losing focus.
                  if (value === "crews") setIsSearchFocused(false);
                }}
                accessibilityRole="tab"
                accessibilityState={{ selected: isActive }}
                accessibilityLabel={value === "crews" && crewInvitationCount > 0
                  ? `Crews, ${crewInvitationCount} ${crewInvitationCount === 1 ? "invitation" : "invitations"}`
                  : value === "crews" ? "Crews" : "Friends"}
              >
                <ThemedText style={[styles.tabText, isActive && styles.tabTextActive]}>
                  {value === "crews" ? "Crews" : "Friends"}
                </ThemedText>
                {value === "crews" && crewInvitationCount > 0 && (
                  <View style={styles.tabBadge}>
                    <ThemedText style={styles.tabBadgeText}>{crewInvitationCount}</ThemedText>
                  </View>
                )}
              </TouchableOpacity>
            );
            // The Crews tour spotlights this half of the switch.
            return value === "crews" ? (
              <TourTarget key={value} id={SOCIAL_TOUR_TARGETS.crewsSwitch} style={styles.crewsTourTarget}>
                {button}
              </TourTarget>
            ) : button;
          })}
        </View>

        {screenTab === "crews" ? <CrewsTab invitationCrewId={crewId} /> : <View style={styles.content}>
          {/* REQUESTS */}
          {!isSearchOpen && <View style={styles.requestsSection}>
            <ThemedText style={styles.sectionTitle}>FRIEND REQUESTS</ThemedText>

            <IncomingRequestsButton
              onPress={() => handleOpenRequestsSheet("incoming")}
              count={incomingRequests?.length ?? 0}
            />

            <SentRequestsButton
              onPress={() => handleOpenRequestsSheet("sent")}
              count={sentRequests?.length ?? 0}
            />
          </View>}

          <View style={styles.circleSection}>
            {searchHeader}
            <FlatList
              keyboardShouldPersistTaps="handled"
              data={friendsError ? [] : friends?.friends ?? []}
              keyExtractor={(item) => item.uid}
              renderItem={({ item }) => (
                <FriendsListCard
                  uid={item.uid}
                  displayName={item.displayName}
                  username={item.usernameLower}
                  removeFriend={() => confirmEndFriendship({
                    action: "unfriend",
                    otherUid: item.uid,
                    otherName: item.displayName ?? "",
                    onConfirm: () => removeFriendFunc(item.uid),
                  })}
                  isPending={isPendingRemoveFriend && removeFriendUid === item.uid}
                />
              )}
              ListEmptyComponent={
                isLoadingFriends ? (
                  <View style={styles.centerState}>
                    <ActivityIndicator accessibilityLabel="Loading friends" color={Colors.icon} />
                  </View>
                ) : friendsError ? (
                  <View style={styles.centerState}>
                    <ThemedText style={styles.searchEmptyStateText}>Error loading friends.</ThemedText>
                  </View>
                ) : isSearching ? <SearchEmptyState /> : <FriendsEmptyState onFindFriends={navigateToFindFriends} />
              }
              contentContainerStyle={styles.friendsListContent}
              showsVerticalScrollIndicator={false}
            />
          </View>
        </View>}

        {requestsSheetVisible && (
          <FriendRequestsSheet
            initialTab={requestsSheetTab}
            incomingRequests={incomingRequests ?? []}
            sentRequests={sentRequests ?? []}
            isLoading={isLoadingIncomingRequests || isLoadingSentRequests}
            isPendingAction={isPendingResponse || isPendingCancel}
            onClose={() => setRequestsSheetVisible(false)}
            onAccept={(requestId) => {
              respondToFriendRequestFunc({
                requestId,
                action: "accepted",
              });
            }}
            onDecline={(requestId) => {
              respondToFriendRequestFunc({
                requestId,
                action: "declined",
              });
            }}
            onCancel={(requestId) => {
              cancelFriendRequestFunc(requestId);
            }}
          />
        )}
      </SafeAreaView>
    </KeyboardAvoidingView>
  );
};

export default FriendsList;

const styles = StyleSheet.create({
  // Border radius here shapes the tour spotlight to match the wrapped button.
  tourTarget: {
    borderRadius: Border.radius.md,
  },

  // Takes the button's half of the switch, so the button inside can fill it.
  crewsTourTarget: {
    flex: 1,
    borderRadius: Border.radius.md,
  },

  container: {
    backgroundColor: Colors.background.primary,
    flex: 1,
  },

  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingHorizontal: 24,
    borderBottomWidth: 1,
    borderBottomColor: "#15181c49",
    alignItems: "center",
    height: 65,
  },

  headerTitleContainer: {
    justifyContent: "center",
    alignItems: "center",
    gap: 2,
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
    width: 40,
    height: 40,
    backgroundColor: Colors.background.secondary,
    borderColor: Colors.cardBorder,
    borderWidth: 1,
    borderRadius: Border.radius.md,
    justifyContent: "center",
    alignItems: "center",
  },

  tabSwitch: {
    flexDirection: "row",
    marginHorizontal: 24,
    marginTop: 16,
    marginBottom: 8,
    padding: 4,
    gap: 4,
    borderRadius: Border.radius.md + 2,
    backgroundColor: Colors.background.secondary,
    borderColor: Colors.cardBorder,
    borderWidth: 1,
  },

  tabButton: {
    flex: 1,
    height: 36,
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: 6,
    borderRadius: Border.radius.md,
  },

  tabButtonActive: {
    backgroundColor: Colors.inputBorder,
  },

  tabText: {
    fontSize: 13,
    color: Colors.icon,
    fontFamily: Typography.family.primary.semibold,
  },

  tabTextActive: {
    color: Colors.text.primary,
  },

  tabBadge: {
    minWidth: 18,
    height: 18,
    paddingHorizontal: 5,
    borderRadius: 9,
    backgroundColor: Colors.accent.primary,
    justifyContent: "center",
    alignItems: "center",
  },

  tabBadgeText: {
    fontSize: 10,
    color: Colors.background.primary,
    fontFamily: Typography.family.primary.bold,
  },

  content: {
    paddingVertical: 16,
    gap: 24,
    flex: 1,
  },

  requestsSection: {
    paddingHorizontal: 24,
  },

  searchHeader: {
    paddingHorizontal: 24,
    backgroundColor: Colors.background.primary,
  },

  circleSection: {
    flex: 1,
  },

  centerState: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },

  sectionTitle: {
    fontFamily: Typography.family.primary.bold,
    fontSize: 14,
    letterSpacing: 0.35,
    marginBottom: 16,
    color: Colors.icon,
  },

  circleHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },

  friendCount: {
    fontFamily: Typography.family.primary.bold,
    fontSize: 12,
    letterSpacing: 0.35,
    marginBottom: 16,
    color: Colors.accent.primary,
  },

  usernameSearchContainer: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 12,
  },

  searchInput: {
    borderColor: Colors.inputBorder,
    flex: 1,
  },

  friendsListContent: {
    paddingTop: 16,
    paddingHorizontal: 24,
    gap: 16,
    paddingBottom: 32,
  },

  emptyCircleCard: {
    marginTop: 24,
    backgroundColor: Colors.background.secondary,
    borderColor: Colors.cardBorder,
    borderWidth: 1,
    borderRadius: Border.radius.md,
    paddingVertical: 32,
    paddingHorizontal: 20,
    alignItems: "center",
  },

  emptyCircleIconWrap: {
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 24,
  },

  emptyCircleDashedRing: {
    width: 104,
    height: 104,
    borderRadius: 52,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: "rgba(255, 255, 255, 0.18)",
    backgroundColor: "rgba(255, 255, 255, 0.012)",
    alignItems: "center",
    justifyContent: "center",
  },

  emptyCircleTitle: {
    color: "#FFFFFF",
    fontFamily: Typography.family.primary.bold,
    fontSize: 16,
    lineHeight: 22,
    textAlign: "center",
    marginBottom: 12,
  },

  emptyCircleBody: {
    color: Colors.gray,
    fontFamily: Typography.family.primary.medium,
    fontSize: 14,
    lineHeight: 24,
    textAlign: "center",
    maxWidth: 290,
    marginBottom: 26,
  },

  emptyFindFriendsButton: {
    height: 48,
    width: "100%",
    borderRadius: Border.radius.md,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.15)",
    backgroundColor: "rgba(255, 255, 255, 0.008)",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
  },

  emptyFindFriendsText: {
    fontFamily: Typography.family.primary.bold,
    fontSize: 13,
    letterSpacing: 1.7,
    color: Colors.accent.primary,
  },

  searchEmptyStateContainer: {
    marginTop: 28,
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },

  searchEmptyStateTitle: {
    color: "#FFFFFF",
    fontFamily: Typography.family.primary.semibold,
    fontSize: 14,
  },

  searchEmptyStateText: {
    fontSize: 12,
    color: Colors.icon,
    textAlign: "center",
  },
});
