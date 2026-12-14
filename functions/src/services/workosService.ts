import { HttpsError } from "firebase-functions/v2/https";
import { defineSecret } from "firebase-functions/params";
import { db } from "../lib/firebaseAdmin.js";

const WORKOS_API_URL = "https://api.workos.com";

export const workosApiKey = defineSecret("WORKOS_API_KEY");

/** Remembers who has a WorkOS user, so deleting any other account never contacts WorkOS. */
const connectionRef = (uid: string) => db.doc(`aiConnections/${uid}`);

function callWorkos(path: string, options: RequestInit = {}): Promise<Response> {
  return fetch(`${WORKOS_API_URL}${path}`, {
    ...options,
    headers: { "Authorization": `Bearer ${workosApiKey.value()}`, "Content-Type": "application/json" },
    signal: AbortSignal.timeout(10_000),
  });
}

/** Tells WorkOS who signed in. Returns the page where the user approves the AI assistant. */
export async function completeWorkosLogin(externalAuthId: string, user: { id: string; email: string }): Promise<string> {
  // Saved first, so account deletion still cleans up if this stops partway.
  await connectionRef(user.id).set({ uid: user.id });

  const response = await callWorkos("/authkit/oauth2/complete", {
    method: "POST",
    body: JSON.stringify({ external_auth_id: externalAuthId, user }),
  });
  if (response.status === 404) {
    throw new HttpsError("failed-precondition", "This link has expired. Start again from your AI assistant.");
  }
  if (!response.ok) throw new Error(`WorkOS could not complete the login: ${response.status}`);

  const { redirect_uri: redirectUri } = await response.json() as { redirect_uri: string };
  return redirectUri;
}

/** Deletes the user's WorkOS record, which also disconnects their AI assistants. Safe to repeat. */
export async function deleteWorkosUser(uid: string): Promise<void> {
  const connection = await connectionRef(uid).get();
  if (!connection.exists) return;

  const lookup = await callWorkos(`/user_management/users/external_id/${encodeURIComponent(uid)}`);
  if (lookup.ok) {
    const { id } = await lookup.json() as { id: string };
    const deletion = await callWorkos(`/user_management/users/${id}`, { method: "DELETE" });
    if (!deletion.ok && deletion.status !== 404) {
      throw new Error(`WorkOS could not delete the user: ${deletion.status}`);
    }
  } else if (lookup.status !== 404) {
    throw new Error(`WorkOS could not find the user: ${lookup.status}`);
  }

  await connectionRef(uid).delete();
}
