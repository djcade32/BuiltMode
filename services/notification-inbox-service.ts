import { InfinitePage } from "@/hooks/useInfiniteQuery";
import { db, functions } from "@/lib/firebase";
import type {
  ClearNotificationsRequest,
  MarkNotificationsSeenRequest,
} from "@/packages/shared/src/schemas/notification";
import {
  collection,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  QueryDocumentSnapshot,
  startAfter,
  Timestamp,
  where,
} from "firebase/firestore";
import { httpsCallable } from "firebase/functions";

export type InboxNotification = {
  id: string;
  type: string;
  title: string;
  body: string;
  /** Same fields as the push notification, so both open the same screen. */
  data: Record<string, string>;
  createdAt: Timestamp;
  isUnseen: boolean;
};

export async function getNotifications({ pageParam, params, limit: pageSize }: {
  pageParam?: QueryDocumentSnapshot | null;
  params: { uid: string };
  limit: number;
}): Promise<InfinitePage<InboxNotification, QueryDocumentSnapshot>> {
  // Load one extra document to find out whether there is another page.
  const snapshot = await getDocs(query(
    collection(db, `users/${params.uid}/notifications`),
    orderBy("createdAt", "desc"),
    ...(pageParam ? [startAfter(pageParam)] : []),
    limit(pageSize + 1),
  ));
  const documents = snapshot.docs.slice(0, pageSize);
  return {
    items: documents.map((document) => toInboxNotification(document, params.uid)),
    nextCursor: documents.at(-1) ?? null,
    hasMore: snapshot.docs.length > pageSize,
  };
}

function toInboxNotification(document: QueryDocumentSnapshot, uid: string): InboxNotification {
  const { type, title, body, data, createdAt, readAt } = document.data();
  return {
    id: document.id,
    type,
    title,
    body,
    // The server adds these two to the push itself but saves them outside `data`.
    data: { ...data, type, recipientUid: uid },
    createdAt,
    isUnseen: readAt === null,
  };
}

// Capped at 99 so the app icon badge matches the number the server puts in each push.
// The bell still shows 9+ above nine.
const MAX_UNSEEN_COUNT = 99;

export function subscribeToUnseenNotificationCount(
  uid: string,
  onCount: (count: number) => void,
  onError: (error: Error) => void,
) {
  const unseen = query(collection(db, `users/${uid}/notifications`), where("readAt", "==", null), limit(MAX_UNSEEN_COUNT));
  return onSnapshot(unseen, (snapshot) => onCount(snapshot.size), onError);
}

export async function markNotificationsSeen(request: MarkNotificationsSeenRequest): Promise<void> {
  await httpsCallable<MarkNotificationsSeenRequest>(functions, "markNotificationsSeen")(request);
}

export async function clearNotifications(request: ClearNotificationsRequest): Promise<void> {
  await httpsCallable<ClearNotificationsRequest>(functions, "clearNotifications")(request);
}
