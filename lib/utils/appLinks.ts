export type AppLinkDestination = { type: "friend-invitation"; uid: string };

export function invitationDestination(uid: unknown): AppLinkDestination | null {
  return typeof uid === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(uid)
    ? { type: "friend-invitation", uid }
    : null;
}

export function buildInvitationUrl(uid: unknown): string | null {
  const destination = invitationDestination(uid);
  return destination ? `https://links.getbuiltmode.com/invite/${destination.uid}` : null;
}

export function parseAppLink(link: string): AppLinkDestination | null {
  try {
    const url = new URL(link);
    if (url.username || url.password || url.port || url.search || url.hash) return null;
    const path = url.protocol === "https:" && url.hostname === "links.getbuiltmode.com"
      ? url.pathname
      : url.protocol === "builtmode:" ? (url.hostname ? `/${url.hostname}${url.pathname}` : url.pathname) : "";
    const match = /^\/invite\/([^/]+)\/?$/.exec(path);
    return match ? invitationDestination(decodeURIComponent(match[1])) : null;
  } catch {
    return null;
  }
}
