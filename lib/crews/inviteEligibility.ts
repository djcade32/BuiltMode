/**
 * Decides which friends can be picked for a crew. Everyone in a crew must be friends
 * with everyone else, so a friend can only be picked if they are friends with every
 * current member and with every friend already ticked.
 *
 * `notFriendsWith` comes from getCrewInviteOptions: for each of your friends, the
 * other friends of yours they are not friends with. Friendship goes both ways, so
 * checking one side is enough.
 */

export type NotFriendsWith = Record<string, string[]>;

/** The people in `requiredUids` that `candidateUid` isn't friends with, in the same order. */
export function getMissingFriendships(
  candidateUid: string,
  requiredUids: string[],
  notFriendsWith: NotFriendsWith,
): string[] {
  const missing = new Set(notFriendsWith[candidateUid] ?? []);
  return requiredUids.filter((uid) => uid !== candidateUid && missing.has(uid));
}

/**
 * Who a candidate still needs to befriend: current members first, then friends already
 * ticked. A ticked friend never blocks themselves.
 */
export function getBlockingUids(
  candidateUid: string,
  memberUids: string[],
  selectedUids: string[],
  notFriendsWith: NotFriendsWith,
): string[] {
  return getMissingFriendships(candidateUid, [...memberUids, ...selectedUids], notFriendsWith);
}

/** The first word of a display name, or the whole name if it has one word. */
export function getFirstName(displayName: string): string {
  return displayName.trim().split(/\s+/)[0] ?? "";
}

/**
 * The one-line caption under a dimmed friend: "Not friends with Marcus", or with more
 * than one, "Not friends with Dante +2". Tapping the row shows the full list.
 */
export function formatMissingFriendsCaption(missingNames: string[]): string {
  if (missingNames.length === 0) return "";
  const first = getFirstName(missingNames[0]);
  const others = missingNames.length - 1;
  return others > 0 ? `Not friends with ${first} +${others}` : `Not friends with ${first}`;
}
