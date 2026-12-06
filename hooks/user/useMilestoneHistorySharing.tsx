import { useEffect, useRef, useState } from "react";
import { InfiniteData, useQueryClient } from "@tanstack/react-query";
import { Milestone } from "@/packages/shared/src/schemas/milestone";
import { MilestoneHistoryPage, updateMilestone } from "@/services/milestone-service";
import { useUserStore } from "@/stores/user-store";
import ShareMilestoneSheet from "@/components/milestones/ShareMilestoneSheet";

/** Used by account-keyed views so an account switch closes the previous preview. */
export function useMilestoneHistorySharing(uid: string) {
  const { user } = useUserStore();
  const client = useQueryClient();
  const mounted = useRef(true);
  const busy = useRef(false);
  const [preview, setPreview] = useState<Milestone | null>(null);
  const [pending, setPending] = useState(false);
  const [shared, setShared] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const isCurrent = () => mounted.current && useUserStore.getState().user?.uid === uid;
  const open = (milestone: Milestone) => {
    if (!isCurrent() || busy.current || milestone.sharedAt !== null) return;
    setPreview(milestone);
    setShared(false);
    setError(null);
  };
  const share = async () => {
    if (!preview || !isCurrent() || busy.current) return;
    busy.current = true;
    setPending(true);
    setError(null);
    try {
      const result = await updateMilestone(preview.id, "share");
      if (!isCurrent()) return;
      await Promise.all([
        client.cancelQueries({ queryKey: ["milestone-history", uid] }),
        client.cancelQueries({ queryKey: ["milestones", uid] }),
      ]);
      if (!isCurrent()) return;
      const patch = (item: Milestone): Milestone => item.id === preview.id ? {
        ...item, sharedAt: Date.now(), feedItemId: result.feedItemId, sharedVia: result.sharedVia ?? "manual",
      } : item;
      client.setQueriesData<InfiniteData<MilestoneHistoryPage>>({ queryKey: ["milestone-history", uid] }, (data) =>
        data ? { ...data, pages: data.pages.map((page) => ({ ...page, items: page.items.map(patch) })) } : data);
      client.setQueryData<Milestone[]>(["milestones", uid], (items) => items?.map(patch));
      setShared(true);
      void client.invalidateQueries({ queryKey: ["milestone-history", uid] });
      void client.invalidateQueries({ queryKey: ["milestones", uid] });
      void client.invalidateQueries({ queryKey: ["user-feed"] });
    } catch {
      if (isCurrent()) setError("Unable to share. Please try again.");
    } finally {
      busy.current = false;
      if (isCurrent()) setPending(false);
    }
  };
  const sheet = preview && user?.uid === uid ? (
    <ShareMilestoneSheet milestone={preview} uid={uid} displayName={user.displayName} username={user.username}
      avatarUrl={user.avatarUrl ?? null} isPending={pending} shared={shared} error={error}
      onClose={() => { if (!busy.current) setPreview(null); }} onShare={() => void share()} />
  ) : null;
  return { open, sheet, pending };
}
