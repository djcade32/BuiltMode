import { formatWorkoutShareMessage } from "@/lib/utils/formatWorkoutShareMessage";
import { Alert, findNodeHandle, Platform, Share, type View } from "react-native";

type Options = Parameters<typeof formatWorkoutShareMessage>[0] & {
  /** A photo on the phone to send with the text. iOS only. */
  photoUri?: string | null;
  /** The button to anchor the iPad popover on. */
  anchorView: View | null;
};

/** Opens the system share sheet with the workout written out as text. */
export async function shareWorkoutText({ photoUri, anchorView, ...workout }: Options): Promise<void> {
  const isIOS = Platform.OS === "ios";
  try {
    const anchor = isIOS ? findNodeHandle(anchorView) : null;
    await Share.share(
      { message: formatWorkoutShareMessage(workout), ...(isIOS && photoUri ? { url: photoUri } : {}) },
      { dialogTitle: "Share workout", ...(anchor ? { anchor } : {}) },
    );
  } catch {
    Alert.alert("Unable to share workout", "We couldn’t open sharing. Please try again.");
  }
}
