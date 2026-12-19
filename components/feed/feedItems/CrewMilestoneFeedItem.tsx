import MilestonePostCard from "@/components/milestones/MilestonePostCard";
import { useMyCrews } from "@/hooks/crews/useMyCrews";
import { useRespectFeedPost } from "@/hooks/social/useRespectFeedPost";
import { useQuery } from "@/hooks/useQuery";
import { formatFirestoreTimestamp } from "@/lib/utils/date";
import { getFeedItemRespectInfo } from "@/services/social-service";
import { useUserStore } from "@/stores/user-store";
import type { FeedItem } from "@builtmode/shared";
import { useRouter } from "expo-router";

/** A milestone the whole crew earned. Only its members see it, and any of them can give respect. */
export default function CrewMilestoneFeedItem({ feedItem }: { feedItem: FeedItem }) {
  const uid = useUserStore((state) => state.user?.uid ?? "");
  const router = useRouter();
  const { feedItemId, actorUid: crewId, milestone, crewMilestoneType } = feedItem;
  const { data: crews } = useMyCrews();
  const { toggleRespect, isPending } = useRespectFeedPost(feedItemId, uid);
  const { data: respect } = useQuery({
    queryKey: ["feed-items-respected-info", feedItemId],
    queryFn: getFeedItemRespectInfo,
    params: { uid, feedItemId },
    enabled: !!uid,
  });
  if (!milestone || !crewMilestoneType) return null;

  return (
    <MilestonePostCard
      isCrew
      uid={crewId}
      // The crew may have been renamed since it earned this.
      displayName={crews?.find((crew) => crew.crewId === crewId)?.name ?? feedItem.actorDisplayName}
      avatarUrl={null}
      timeLabel={formatFirestoreTimestamp(feedItem.createdAt)}
      threshold={milestone.threshold}
      milestoneType={crewMilestoneType}
      respectCount={respect?.respectCount}
      isRespected={respect?.isRespected}
      respectDisabled={isPending || !respect}
      respectLabel={respect?.isRespected ? "Remove respect" : "Give respect"}
      // Unlike push, this does nothing when the crew is already open on its Feed tab.
      onProfilePress={() => router.navigate(`/(protected)/(tabs)/(feed)/crews/${crewId}`)}
      onRespectPress={() => void toggleRespect()}
    />
  );
}
