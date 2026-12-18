import { getFirstName } from "@/lib/crews/inviteEligibility";
import { getSharedCrews } from "@/services/crew-service";
import type { SharedCrew } from "@builtmode/shared";
import { Alert } from "react-native";

export type EndFriendshipAction = "unfriend" | "block";

type Dialog = { title: string; message: string; confirmLabel: string };

/** "A", "A and B", "A, B and C". */
function joinNames(names: string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/**
 * The text of the dialog shown before unfriending or blocking someone. Whoever ends a
 * friendship leaves every crew the two of them share, so the dialog names those crews
 * and, for crews the user owns, who becomes the new owner.
 */
export function buildEndFriendshipDialog(
  action: EndFriendshipAction,
  otherName: string,
  sharedCrews: SharedCrew[],
): Dialog {
  const firstName = getFirstName(otherName) || "this user";
  const base = action === "block"
    ? {
        title: "Block this user?",
        message: "Their posts will disappear from your feed. Your friendship and pending requests will be removed. You can unblock them in Settings.",
        confirmLabel: "Block User",
      }
    : {
        title: `Unfriend ${firstName}?`,
        message: "You'll lose access to each other's profile and progress.",
        confirmLabel: "Unfriend",
      };
  if (sharedCrews.length === 0) return base;

  const verb = action === "block" ? "Blocking" : "Unfriending";
  const crewNames = sharedCrews.map((crew) => crew.name);
  const crewSentence = sharedCrews.length === 1
    ? `You're both in ${crewNames[0]}. ${verb} removes you from it.`
    : `You're both in ${sharedCrews.length} crews: ${joinNames(crewNames)}. ${verb} removes you from them.`;
  const ownerSentences = sharedCrews
    .filter((crew) => crew.isOwner)
    .map((crew) => `You own ${crew.name}, so ${crew.nextOwnerDisplayName ?? "another member"} will become its owner.`);

  return { ...base, message: [base.message, crewSentence, ...ownerSentences].join("\n\n") };
}

/**
 * Asks before unfriending or blocking, warning about shared crews. If the crews can't be
 * loaded, it still asks with the usual message: a network problem shouldn't stop someone
 * from blocking a person.
 */
export async function confirmEndFriendship({
  action,
  otherUid,
  otherName,
  onConfirm,
}: {
  action: EndFriendshipAction;
  otherUid: string;
  otherName: string;
  onConfirm: () => void;
}): Promise<void> {
  let sharedCrews: SharedCrew[] = [];
  try {
    sharedCrews = await getSharedCrews(otherUid);
  } catch (error) {
    console.warn("Couldn't load shared crews:", error);
  }

  const dialog = buildEndFriendshipDialog(action, otherName, sharedCrews);
  Alert.alert(dialog.title, dialog.message, [
    { text: "Cancel", style: "cancel" },
    { text: dialog.confirmLabel, style: "destructive", onPress: onConfirm },
  ]);
}
