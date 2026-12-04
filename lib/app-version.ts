import { lt, valid } from "semver";

export type VersionPlatform = "ios" | "android";
export type VersionPolicy = {
  latestVersion: string;
  minimumSupportedVersion: string;
  storeUrl: string;
  releaseNotes?: string;
};
export type UpdateStatus = "up_to_date" | "optional" | "required";

// Validate remote and persisted data alike. Never open an arbitrary remote URL.
export function parseVersionPolicy(value: unknown, platform: VersionPlatform): VersionPolicy | null {
  if (!value || typeof value !== "object") return null;
  const policy = value as Record<string, unknown>;
  const { latestVersion, minimumSupportedVersion, storeUrl, releaseNotes } = policy;
  if (typeof latestVersion !== "string" || !valid(latestVersion)
    || typeof minimumSupportedVersion !== "string" || !valid(minimumSupportedVersion)
    || lt(latestVersion, minimumSupportedVersion) || typeof storeUrl !== "string"
    || (releaseNotes !== undefined && typeof releaseNotes !== "string")) return null;
  try {
    const url = new URL(storeUrl);
    if (url.protocol !== "https:" || url.username || url.password || url.port) return null;
    if (platform === "ios") {
      if (url.hostname !== "apps.apple.com" || !/\/id6785689135\/?$/.test(url.pathname)) return null;
    } else if (url.hostname !== "play.google.com" || url.pathname !== "/store/apps/details"
      || url.searchParams.get("id") !== "com.djcade32.BuiltMode") return null;
  } catch { return null; }
  return { latestVersion, minimumSupportedVersion, storeUrl, ...(releaseNotes ? { releaseNotes } : {}) };
}

export function getUpdateStatus(installedVersion: string | null, policy: VersionPolicy | null): UpdateStatus {
  if (!installedVersion || !valid(installedVersion) || !policy) return "up_to_date";
  if (lt(installedVersion, policy.minimumSupportedVersion)) return "required";
  return lt(installedVersion, policy.latestVersion) ? "optional" : "up_to_date";
}

export const UPDATE_CHECK_INTERVAL = 60 * 60 * 1000;
export const UPDATE_DISMISS_INTERVAL = 24 * 60 * 60 * 1000;
