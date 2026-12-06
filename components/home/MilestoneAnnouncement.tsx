import MilestoneBanner from "@/components/milestones/MilestoneBanner";
import ShareMilestoneSheet from "@/components/milestones/ShareMilestoneSheet";
import { useMilestones } from "@/hooks/user/useMilestones";
import { Milestone } from "@/packages/shared/src/schemas/milestone";
import { useUserStore } from "@/stores/user-store";
import { useState } from "react";
import { Alert } from "react-native";

export default function MilestoneAnnouncement() {
  const { user } = useUserStore();
  return user ? (
    <Announcement key={user.uid} uid={user.uid} displayName={user.displayName} username={user.username} avatarUrl={user.avatarUrl ?? null} />
  ) : null;
}
function Announcement({ uid, displayName, username, avatarUrl }: {
  uid: string; displayName: string; username: string; avatarUrl: string | null;
}) {
  const { milestone, isPending, act } = useMilestones(uid);
  const [preview, setPreview] = useState<Milestone | null>(null);
  const [shared, setShared] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const activeMilestone = preview ?? milestone;
  if (!activeMilestone) return null;
  const run = async (action: "share" | "dismiss") => {
    try {
      setError(null);
      if (await act(activeMilestone.id, action)) {
        if (action === "share") setShared(true);
        else setPreview(null);
      }
    } catch {
      if (useUserStore.getState().user?.uid !== uid) return;
      if (action === "share") setError("Unable to share. Please try again.");
      else Alert.alert("Unable to dismiss", "Please try again.");
    }
  };
  return (
    <>
      {milestone && (
        <MilestoneBanner milestone={milestone} isPending={isPending}
          onDismiss={() => void run("dismiss")}
          onShare={() => { setError(null); setShared(false); setPreview(milestone); }} />
      )}
      {preview && (
        <ShareMilestoneSheet
          uid={uid}
          avatarUrl={avatarUrl}
          milestone={preview}
          displayName={displayName}
          username={username}
          isPending={isPending}
          shared={shared}
          error={error}
          onClose={() => setPreview(null)}
          onShare={() => void run("share")}
        />
      )}
    </>
  );
}
