import MilestonePostCard from "@/components/milestones/MilestonePostCard";
import { useMyCrews } from "@/hooks/crews/useMyCrews";
import { useRespectFeedPost } from "@/hooks/social/useRespectFeedPost";
import { useQuery } from "@/hooks/useQuery";
import { formatFirestoreTimestamp } from "@/lib/utils/date";
import { getFeedItemRespectInfo } from "@/services/social-service";
import { useUserStore } from "@/stores/user-store";
import type { FeedItem } from "@builtmode/shared";
import { useRouter } from "expo-router";

/** A pledge a member kept. Like a crew milestone, only the crew sees it and any member can give respect. */
export default function CrewPledgeFeedItem({ feedItem }: { feedItem: FeedItem }) {
  const uid = useUserStore((state) => state.user?.uid ?? "");
  const router = useRouter();
  const { feedItemId, actorUid: crewId, pledge } = feedItem;
  const { data: crews } = useMyCrews();
  const { toggleRespect, isPending } = useRespectFeedPost(feedItemId, uid);
  const { data: respect } = useQuery({
    queryKey: ["feed-items-respected-info", feedItemId],
    queryFn: getFeedItemRespectInfo,
    params: { uid, feedItemId },
    enabled: !!uid,
  });
  if (!pledge) return null;

  return (
    <MilestonePostCard
      isCrew
      uid={crewId}
      displayName={crews?.find((crew) => crew.crewId === crewId)?.name ?? feedItem.actorDisplayName}
      avatarUrl={null}
      timeLabel={formatFirestoreTimestamp(feedItem.createdAt)}
      eyebrow="PLEDGE KEPT"
      threshold={pledge.weeksKept}
      details={{
        icon: "handshake",
        unit: pledge.weeksKept === 1 ? "WEEK KEPT" : "WEEKS KEPT",
        title: `${pledge.displayName} kept their pledge`,
        description: `${pledge.displayName} kept their pledge: ${pledge.sentence}.`,
      }}
      respectCount={respect?.respectCount}
      isRespected={respect?.isRespected}
      respectDisabled={isPending || !respect}
      respectLabel={respect?.isRespected ? "Remove respect" : "Give respect"}
      onProfilePress={() => router.navigate(`/(protected)/(tabs)/(feed)/crews/${crewId}`)}
      onRespectPress={() => void toggleRespect()}
    />
  );
}
