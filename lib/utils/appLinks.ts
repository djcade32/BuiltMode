export type AppLinkDestination =
  | { type: "friend-invitation"; uid: string }
  | { type: "shared-workout"; sessionId: string };

const LINK_ORIGIN = "https://links.getbuiltmode.com";

const isValidId = (id: unknown): id is string => typeof id === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(id);

export function invitationDestination(uid: unknown): AppLinkDestination & { type: "friend-invitation" } | null {
  return isValidId(uid) ? { type: "friend-invitation", uid } : null;
}

export function sharedWorkoutDestination(sessionId: unknown): AppLinkDestination & { type: "shared-workout" } | null {
  return isValidId(sessionId) ? { type: "shared-workout", sessionId } : null;
}

/** Saved links are read back from storage, so check them again before using them. */
export function isValidDestination(destination: AppLinkDestination): boolean {
  switch (destination.type) {
    case "friend-invitation":
      return isValidId(destination.uid);
    case "shared-workout":
      return isValidId(destination.sessionId);
    default:
      return false;
  }
}

export function buildInvitationUrl(uid: unknown): string | null {
  const destination = invitationDestination(uid);
  return destination ? `${LINK_ORIGIN}/invite/${destination.uid}` : null;
}

export function buildSharedWorkoutUrl(sessionId: unknown): string | null {
  const destination = sharedWorkoutDestination(sessionId);
  return destination ? `${LINK_ORIGIN}/workout/${destination.sessionId}` : null;
}

export function parseAppLink(link: string): AppLinkDestination | null {
  try {
    const url = new URL(link);
    if (url.username || url.password || url.port || url.search || url.hash) return null;
    const path = url.protocol === "https:" && url.hostname === "links.getbuiltmode.com"
      ? url.pathname
      : url.protocol === "builtmode:" ? (url.hostname ? `/${url.hostname}${url.pathname}` : url.pathname) : "";
    const match = /^\/(invite|workout)\/([^/]+)\/?$/.exec(path);
    if (!match) return null;
    const id = decodeURIComponent(match[2]);
    return match[1] === "invite" ? invitationDestination(id) : sharedWorkoutDestination(id);
  } catch {
    return null;
  }
}
