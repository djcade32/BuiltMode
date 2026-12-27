import { InfinitePage } from "@/hooks/useInfiniteQuery";
import { db, functions } from "@/lib/firebase";
import { chunkArray } from "@/lib/utils/chunk";
import { firestoreTimestamp } from "@/packages/shared/src/types/firestore";
import { FeedItem, FriendRequest, SearchUserResult, ReportPostRequest, ReportPostResponse, BlockedUser, BlockUserRequest, BlockUserResponse } from "@builtmode/shared";
import {
  collection,
  doc,
  DocumentData,
  documentId,
  DocumentSnapshot,
  getDoc,
  getDocs,
  limit,
  orderBy,
  onSnapshot,
  query,
  QueryDocumentSnapshot,
  startAfter,
  where,
} from "firebase/firestore";
import { httpsCallable } from "firebase/functions";

type SocialResult = {
  success: boolean;
  message?: string;
};

export const sendFriendRequest = async (toUid: string): Promise<SocialResult> => {
  const sendFriendRequestFunction = httpsCallable<{ id: string }, boolean>(functions, "sendFriendRequest");

  if (!toUid.trim()) {
    return { success: false, message: "toUid is required." };
  }
  try {
    const response = await sendFriendRequestFunction({ id: toUid });
    return response.data
      ? { success: true }
      : { success: false, message: `Error sending friend request to ${toUid}.` };
  } catch (err) {
    return {
      success: false,
      message: err instanceof globalThis.Error ? err.message : `Error sending friend request to ${toUid}.`,
    };
  }
};

export const respondToFriendRequest = async (
  requestId: string,
  action: "accepted" | "declined",
): Promise<SocialResult> => {
  const respondToFriendRequestFunction = httpsCallable<
    { requestId: string; action: "accepted" | "declined" },
    boolean
  >(functions, "respondToFriendRequest");

  if (!requestId.trim()) {
    return { success: false, message: "requestId is required." };
  }

  try {
    const response = await respondToFriendRequestFunction({ requestId, action });
    return response.data
      ? { success: true }
      : { success: false, message: `Error responding to friend request: ${requestId}.` };
  } catch (err) {
    return {
      success: false,
      message: err instanceof globalThis.Error ? err.message : `Error responding to friend request: ${requestId}.`,
    };
  }
};

export const cancelFriendRequest = async (requestId: string): Promise<SocialResult> => {
  const cancelFriendRequestFunction = httpsCallable<{ requestId: string }, boolean>(
    functions,
    "cancelFriendRequest",
  );

  if (!requestId.trim()) {
    return { success: false, message: "requestId is required." };
  }

  try {
    const response = await cancelFriendRequestFunction({ requestId });
    return response.data
      ? { success: true }
      : { success: false, message: `Error canceling friend request: ${requestId}.` };
  } catch (err) {
    return {
      success: false,
      message: err instanceof globalThis.Error ? err.message : `Error canceling friend request: ${requestId}.`,
    };
  }
};

export const searchUserByUsername = async (username: string): Promise<SearchUserResult | null> => {
  const SearchUserByUsernameFunction = httpsCallable<{ username: string }, SearchUserResult | null>(
    functions,
    "searchUserByUsername",
  );

  if (!username.trim()) {
    console.error("username is required");
    return null;
  }

  try {
    const response = await SearchUserByUsernameFunction({ username });
    return response.data;
  } catch (err) {
    throw err instanceof globalThis.Error ? err : new Error(`Error searching for user by username: ${username}.`);
  }
};

export const removeFriend = async (friendUid: string): Promise<SocialResult> => {
  const removeFriendFunction = httpsCallable<{ friendUid: string }, boolean>(functions, "removeFriend");

  if (!friendUid.trim()) {
    return { success: false, message: "friendUid is required." };
  }

  try {
    const response = await removeFriendFunction({ friendUid });
    return response.data ? { success: true } : { success: false, message: `Error removing friend: ${friendUid}.` };
  } catch (err) {
    return {
      success: false,
      message: err instanceof globalThis.Error ? err.message : `Error removing friend: ${friendUid}.`,
    };
  }
};

export const getIncomingFriendRequests = async ({
  params,
}: {
  params: { uid: string };
}): Promise<FriendRequest[]> => {
  try {
    const requestsRef = collection(db, "friendRequests");

    const requestsQuery = query(
      requestsRef,
      where("toUid", "==", params.uid),
      where("status", "==", "pending"),
      orderBy("updatedAt", "desc"),
    );

    const snapshot = await getDocs(requestsQuery);

    const items: FriendRequest[] = snapshot.docs.map((doc) => ({
      ...(doc.data() as FriendRequest),
    }));

    return items;
  } catch (error) {
    console.error("Error fetching incoming friend request: ", error);
    return [];
  }
};

export const getSentFriendRequests = async ({ params }: { params: { uid: string } }): Promise<FriendRequest[]> => {
  try {
    const requestsRef = collection(db, "friendRequests");

    const requestsQuery = query(
      requestsRef,
      where("fromUid", "==", params.uid),
      where("status", "==", "pending"),
      orderBy("updatedAt", "desc"),
    );

    const snapshot = await getDocs(requestsQuery);

    const items: FriendRequest[] = snapshot.docs.map((doc) => ({
      ...(doc.data() as FriendRequest),
    }));

    return items;
  } catch (error) {
    console.error("Error fetching sent friend request: ", error);
    return [];
  }
};

type FeedCursor = QueryDocumentSnapshot<DocumentData>;

export const getUserFeed = async ({
  pageParam,
  params,
  limit: pageSize,
}: {
  pageParam?: FeedCursor | null;
  /** `actorUids` limits the feed to those people's posts, such as a crew's members (30 at most). */
  params: { uid: string; actorUids?: string[] };
  limit: number;
}): Promise<InfinitePage<FeedItem, FeedCursor>> => {
  const feedRef = collection(db, `userFeeds/${params.uid}/items`);
  const authorFilter = params.actorUids ? [where("actorUid", "in", params.actorUids)] : [];

  const feedQuery = pageParam
    ? query(feedRef, ...authorFilter, orderBy("createdAt", "desc"), startAfter(pageParam), limit(pageSize))
    : query(feedRef, ...authorFilter, orderBy("createdAt", "desc"), limit(pageSize));

  const snapshot = await getDocs(feedQuery);

  const items: FeedItem[] = snapshot.docs.map((doc) => ({
    ...(doc.data() as FeedItem),
  }));

  const hasMore = snapshot.docs.length === pageSize;
  const nextCursor = hasMore ? snapshot.docs[snapshot.docs.length - 1] : null;

  return {
    items,
    nextCursor,
    hasMore,
  };
};

const FRIENDS_PAGE_SIZE = 20;

type GetUserFriendsParams = {
  uid: string;
  cursor?: DocumentSnapshot;
  /** Part of a friend's name or username. */
  searchTerm?: string;
  limitCount?: number;
};

type GetUserFriendsResponse = {
  friends: any[];
  nextCursor: DocumentSnapshot | null;
  total: number;
};

const normalizeSearchTerm = (searchTerm: string) => {
  return searchTerm.trim().toLowerCase().replace(/^@/, "");
};

export async function getUserFriends({
  params,
}: {
  params: GetUserFriendsParams;
}): Promise<GetUserFriendsResponse> {
  const { uid, cursor, searchTerm, limitCount = FRIENDS_PAGE_SIZE } = params;

  const normalizedSearchTerm = searchTerm ? normalizeSearchTerm(searchTerm) : "";

  if (normalizedSearchTerm) {
    return searchUserFriends(uid, normalizedSearchTerm);
  }

  const friendsRef = collection(db, `users/${uid}/friends`);

  const friendsQuery = cursor
    ? query(friendsRef, orderBy("createdAt", "desc"), startAfter(cursor), limit(limitCount))
    : query(friendsRef, orderBy("createdAt", "desc"), limit(limitCount));

  const friendsSnap = await getDocs(friendsQuery);

  const friendIds = friendsSnap.docs.map((doc) => doc.id);

  if (friendIds.length === 0) {
    return {
      friends: [],
      nextCursor: null,
      total: 0,
    };
  }

  const friends = await getLeaderboardEntriesForFriendIds(friendIds);

  const nextCursor = friendsSnap.docs[friendsSnap.docs.length - 1] ?? null;

  return {
    friends,
    nextCursor,
    total: friendIds.length,
  };
}

async function getLeaderboardEntriesForFriendIds(friendIds: string[]) {
  const chunks = chunkArray(friendIds, 10);

  const profileSnaps = await Promise.all(
    chunks.map((ids) => getDocs(query(collection(db, "leaderboardEntries"), where(documentId(), "in", ids)))),
  );

  const profileItems: (DocumentData & { uid: string })[] = profileSnaps.flatMap((snap) =>
    snap.docs.map((doc) => ({
      uid: doc.id,
      ...doc.data(),
    })),
  );

  const profileByUid = new Map(profileItems.map((profile) => [profile.uid, profile]));

  return friendIds.map((friendId) => profileByUid.get(friendId)).filter(Boolean);
}

/** Finds friends whose name or username contains the lowercase search term. */
async function searchUserFriends(uid: string, searchTerm: string): Promise<GetUserFriendsResponse> {
  // Search the whole circle, not just the first page already visible in the UI.
  const relationships = await getDocs(collection(db, `users/${uid}/friends`));
  const profiles = await getLeaderboardEntriesForFriendIds(relationships.docs.map((friend) => friend.id));
  const friends = profiles.filter((profile) =>
    [profile?.displayName, profile?.usernameLower].some(
      (name) => typeof name === "string" && name.toLowerCase().includes(searchTerm),
    ),
  );

  return { friends, nextCursor: null, total: friends.length };
}

export const respectFeedPost = async (params: {
  feedItemId: string;
}): Promise<{ success: boolean; message?: string }> => {
  const { feedItemId } = params;
  try {
    const respectFeedPostFunction = httpsCallable<{ feedItemId: string }, Promise<void> | unknown>(
      functions,
      "respectFeedPost",
    );

    await respectFeedPostFunction({ feedItemId });
    return {
      success: true,
    };
  } catch (error: any) {
    console.error("Failed to respect feed item");
    throw error;
  }
};

export const getFeedItemRespectInfo = async ({
  params,
}: {
  params: {
    uid: string;
    feedItemId: string;
  };
}): Promise<{
  isRespected: boolean;
  respectCount: number;
}> => {
  const feedItemRef = doc(db, "feedItems", params.feedItemId);
  const respectRef = doc(db, "feedItems", params.feedItemId, "respects", params.uid);

  try {
    const [feedItemSnapshot, respectSnapshot] = await Promise.all([getDoc(feedItemRef), getDoc(respectRef)]);

    const respectCount = feedItemSnapshot.data()?.respectCount;

    return {
      isRespected: respectSnapshot.exists(),
      respectCount: typeof respectCount === "number" ? respectCount : 0,
    };
  } catch (error) {
    console.error("Error fetching feed item respect information:", error);
    throw error;
  }
};

export const getFeedItemRespectUsers = async ({
  pageParam,
  params,
  limit: pageSize,
}: {
  pageParam?: FeedCursor | null;
  params: { feedItemId: string };
  limit: number;
}): Promise<InfinitePage<{ actorUid: string; createdAt: firestoreTimestamp }, FeedCursor>> => {
  const respectsRef = collection(db, `feedItems/${params.feedItemId}/respects`);

  const respectsQuery = pageParam
    ? query(respectsRef, orderBy("createdAt", "desc"), startAfter(pageParam), limit(pageSize))
    : query(respectsRef, orderBy("createdAt", "desc"), limit(pageSize));

  const snapshot = await getDocs(respectsQuery);

  const items: { actorUid: string; createdAt: firestoreTimestamp }[] = snapshot.docs.map((doc) => ({
    ...(doc.data() as { actorUid: string; createdAt: firestoreTimestamp }),
  }));

  const hasMore = snapshot.docs.length === pageSize;
  const nextCursor = hasMore ? snapshot.docs[snapshot.docs.length - 1] : null;

  return {
    items,
    nextCursor,
    hasMore,
  };
};

export async function reportFeedPost(input: ReportPostRequest): Promise<ReportPostResponse> {
  const report = httpsCallable<ReportPostRequest, ReportPostResponse>(functions, "reportFeedPost");
  return (await report(input)).data;
}

export function subscribeToBlockedUsers(uid: string, onChange: (users: BlockedUser[]) => void, onError: (error: Error) => void) {
  return onSnapshot(collection(db, `users/${uid}/blockedUsers`), { includeMetadataChanges: true }, (snapshot) => {
    // Do not expose cached feed content before checking the current block list.
    if (snapshot.metadata.fromCache) return;
    onChange(snapshot.docs.map((document) => ({
      uid: document.id,
      username: document.data().username ?? null,
      displayName: document.data().displayName ?? null,
    })));
  }, onError);
}

export async function blockUser(targetUid: string): Promise<BlockUserResponse> {
  return (await httpsCallable<BlockUserRequest, BlockUserResponse>(functions, "blockUser")({ targetUid })).data;
}

export async function unblockUser(targetUid: string): Promise<BlockUserResponse> {
  return (await httpsCallable<BlockUserRequest, BlockUserResponse>(functions, "unblockUser")({ targetUid })).data;
}

// Ten documents are enough to distinguish 1–9 from 9+ without loading every request.
export function subscribeToPendingFriendRequestCount(
  uid: string,
  onCount: (count: number) => void,
  onError: (error: Error) => void,
) {
  const pendingRequests = query(
    collection(db, "friendRequests"),
    where("toUid", "==", uid),
    where("status", "==", "pending"),
    limit(10),
  );
  return onSnapshot(pendingRequests, (snapshot) => onCount(snapshot.size), onError);
}

/** Cached friendship records must not grant access to another user's profile. */
export function subscribeToFriendshipStatus(
  uid: string,
  friendUid: string,
  onStatus: (status: "checking" | "friends" | "unavailable") => void,
  onError: () => void,
) {
  return onSnapshot(
    doc(db, "users", uid, "friends", friendUid),
    { includeMetadataChanges: true },
    (snapshot) => {
      if (!snapshot.exists()) {
        onStatus("unavailable");
      } else {
        onStatus(snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites ? "checking" : "friends");
      }
    },
    onError,
  );
}
