import { auth } from "@/lib/firebase";
import { acceptCurrentTerms, hasAcceptedCurrentTerms, InvalidSignInError } from "@/services/legal-service";
import { storage } from "@/stores/mmkv-storage-wrapper";
import { CURRENT_TERMS_VERSION } from "@builtmode/shared/schemas/legal";
import { getDocFromServer } from "firebase/firestore";

const mockAccept = jest.fn();
jest.mock("@/lib/firebase", () => ({ auth: { authStateReady: jest.fn(), currentUser: null }, db: {}, functions: {} }));
jest.mock("firebase/firestore", () => ({ doc: jest.fn(), getDocFromServer: jest.fn() }));
jest.mock("firebase/functions", () => ({ httpsCallable: () => mockAccept }));
jest.mock("@/stores/mmkv-storage-wrapper", () => {
  const values = new Map<string, string>();
  return {
    storage: {
      getString: (key: string) => values.get(key),
      set: (key: string, value: string) => values.set(key, value),
      clearAll: () => values.clear(),
    },
  };
});

const getRecord = getDocFromServer as jest.Mock;
const signInAs = (uid: string | null) => Object.assign(auth, { currentUser: uid && { uid } });
const serverHas = (termsVersion?: string) =>
  getRecord.mockResolvedValue({ data: () => termsVersion && { termsVersion, acceptedAt: { toMillis: () => 0 } } });

beforeEach(() => {
  jest.clearAllMocks();
  storage.clearAll();
  signInAs("alice");
});

test("remembers an agreement, so the next start works offline", async () => {
  serverHas(CURRENT_TERMS_VERSION);
  expect(await hasAcceptedCurrentTerms("alice")).toBe(true);

  getRecord.mockRejectedValue(new Error("Offline"));
  expect(await hasAcceptedCurrentTerms("alice")).toBe(true);
  expect(getRecord).toHaveBeenCalledTimes(1);
});

test("remembers terms accepted on this phone", async () => {
  mockAccept.mockResolvedValue({ data: { termsVersion: CURRENT_TERMS_VERSION } });
  await acceptCurrentTerms("alice", { accepted: true, termsVersion: CURRENT_TERMS_VERSION });
  expect(await hasAcceptedCurrentTerms("alice")).toBe(true);
  expect(getRecord).not.toHaveBeenCalled();
});

test("never uses another account's agreement or older terms", async () => {
  storage.set("accepted-terms:alice", CURRENT_TERMS_VERSION);
  storage.set("accepted-terms:bob", "2020-01-01");
  signInAs("bob");
  serverHas("2020-01-01");
  expect(await hasAcceptedCurrentTerms("bob")).toBe(false);
  // A missing agreement isn't remembered either.
  expect(await hasAcceptedCurrentTerms("bob")).toBe(false);
  expect(getRecord).toHaveBeenCalledTimes(2);
});

test("a missing sign-in is invalid even after agreeing", async () => {
  storage.set("accepted-terms:alice", CURRENT_TERMS_VERSION);
  signInAs(null);
  await expect(hasAcceptedCurrentTerms("alice")).rejects.toBeInstanceOf(InvalidSignInError);
});

test("tells a rejected sign-in apart from a lost connection", async () => {
  getRecord.mockRejectedValue({ code: "permission-denied" });
  await expect(hasAcceptedCurrentTerms("alice")).rejects.toBeInstanceOf(InvalidSignInError);

  getRecord.mockRejectedValue({ code: "unavailable" });
  await expect(hasAcceptedCurrentTerms("alice")).rejects.not.toBeInstanceOf(InvalidSignInError);
});
