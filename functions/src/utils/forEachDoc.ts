import { Query, QueryDocumentSnapshot } from "firebase-admin/firestore";

const PAGE_SIZE = 100;

/** Runs `handle` on every document the query matches, reading one page at a time. */
export async function forEachDoc(query: Query, handle: (doc: QueryDocumentSnapshot) => Promise<void>): Promise<void> {
  let lastDoc: QueryDocumentSnapshot | undefined;
  while (true) {
    const page = query.limit(PAGE_SIZE);
    const snapshot = await (lastDoc ? page.startAfter(lastDoc) : page).get();
    for (const doc of snapshot.docs) await handle(doc);
    if (snapshot.size < PAGE_SIZE) return;
    lastDoc = snapshot.docs[snapshot.docs.length - 1];
  }
}
