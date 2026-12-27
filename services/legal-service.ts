import { auth, db, functions } from "@/lib/firebase";
import { storage } from "@/stores/mmkv-storage-wrapper";
import { AcceptTermsRequest, CURRENT_TERMS_VERSION, acceptTermsRequestSchema } from "@builtmode/shared/schemas/legal";
import { doc, getDocFromServer } from "firebase/firestore";
import { httpsCallable } from "firebase/functions";

/** The saved sign-in no longer works, so trying again can't help. */
export class InvalidSignInError extends Error {}

const REJECTED_SIGN_IN_CODES = ["permission-denied", "unauthenticated"];

const acceptedTermsKey = (uid: string) => `accepted-terms:${uid}`;
const rememberAcceptedTerms = (uid: string) => storage.set(acceptedTermsKey(uid), CURRENT_TERMS_VERSION);

async function requireCurrentUser(uid: string) {
  await auth.authStateReady();
  if (!uid || auth.currentUser?.uid !== uid) throw new InvalidSignInError("Sign in again to review the terms.");
}

/** Asks the server only until this phone has seen the account agree to the current terms, so the app opens offline. */
export async function hasAcceptedCurrentTerms(uid: string): Promise<boolean> {
  await requireCurrentUser(uid);
  if (storage.getString(acceptedTermsKey(uid)) === CURRENT_TERMS_VERSION) return true;

  const data = await getAcceptanceRecord(uid);
  const accepted = data?.termsVersion === CURRENT_TERMS_VERSION && typeof data?.acceptedAt?.toMillis === "function";
  if (accepted) rememberAcceptedTerms(uid);
  return accepted;
}

async function getAcceptanceRecord(uid: string) {
  try {
    const record = await getDocFromServer(doc(db, `users/${uid}/legalAcceptance/terms`));
    return record.data();
  } catch (error) {
    const code = (error as { code?: string } | null)?.code;
    if (code && REJECTED_SIGN_IN_CODES.includes(code)) {
      throw new InvalidSignInError("The server rejected this sign-in.");
    }
    throw error;
  }
}

export async function acceptCurrentTerms(uid: string, input: AcceptTermsRequest): Promise<void> {
  const payload = acceptTermsRequestSchema.parse(input);
  await requireCurrentUser(uid);
  const accept = httpsCallable<AcceptTermsRequest, { termsVersion: string }>(functions, "acceptTerms");
  const result = await accept(payload);
  if (result.data.termsVersion !== CURRENT_TERMS_VERSION) throw new Error("Please review the latest terms and try again.");
  rememberAcceptedTerms(uid);
}
