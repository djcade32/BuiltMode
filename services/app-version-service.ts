import { parseVersionPolicy, VersionPlatform, VersionPolicy } from "@/lib/app-version";
import { db } from "@/lib/firebase";
import { doc, getDocFromServer } from "firebase/firestore";

export async function fetchVersionPolicy(platform: VersionPlatform): Promise<VersionPolicy | null> {
  // A stalled request must not leave foreground checks stuck indefinitely.
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    const snapshot = await Promise.race([
      getDocFromServer(doc(db, "appConfig", "versionControl")),
      new Promise<never>((_, reject) => {
        timeout = setTimeout(() => reject(new Error("Version check timed out")), 8000);
      }),
    ]);
    if (!snapshot.exists()) {
      console.warn(
        "[App Version] Firestore document appConfig/versionControl is missing. Create it in Firebase Console to enable app version checks. No update restriction will be applied.",
      );
      return null;
    }
    const value = snapshot.data()[platform];
    if (value === undefined || value === null) return null;
    const policy = parseVersionPolicy(value, platform);
    if (!policy) throw new Error("Invalid app version policy");
    return policy;
  } finally {
    clearTimeout(timeout);
  }
}
