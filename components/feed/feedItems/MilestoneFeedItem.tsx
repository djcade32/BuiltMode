import { useMemo, useState } from "react";
import { useRouter } from "expo-router";
import { FeedItem } from "@builtmode/shared";
import MilestonePostCard from "@/components/milestones/MilestonePostCard";
import { useUserStore } from "@/stores/user-store";
import { usePublicProfile } from "@/hooks/user/usePublicProfile";
import { useRespectFeedPost } from "@/hooks/social/useRespectFeedPost";
import { useQuery } from "@/hooks/useQuery";
import { getFeedItemRespectInfo } from "@/services/social-service";
import { formatFirestoreTimestamp } from "@/lib/utils/date";
import FeedItemRespectUsersSheet from "../FeedItemRespectUsersSheet";

export default function MilestoneFeedItem({ feedItem }: { feedItem: FeedItem }) {
  const uid = useUserStore().user?.uid ?? "";
  const router = useRouter();
  const [showRespect, setShowRespect] = useState(false);
  const fallback = useMemo(() => ({ uid: feedItem.actorUid, displayName: feedItem.actorDisplayName,
    username: feedItem.actorUsername, avatarUrl: feedItem.actorAvatarUrl, avatarVersion: 0 }), [feedItem]);
  const { profile } = usePublicProfile(feedItem.actorUid, fallback);
  const { toggleRespect, isPending } = useRespectFeedPost(feedItem.feedItemId, uid);
  const { data } = useQuery({ queryKey: ["feed-items-respected-info", feedItem.feedItemId], queryFn: getFeedItemRespectInfo,
    params: { uid, feedItemId: feedItem.feedItemId }, enabled: !!uid });
  if (!feedItem.milestone) return null;
  const count = data?.respectCount ?? feedItem.respectCount ?? 0;
  const threshold = feedItem.milestone.threshold;
  const openProfile = () => router.push(uid === feedItem.actorUid ? "/(profile)/profile" : `/(friendProfile)/${feedItem.actorUid}`);
  return (
    <>
      <MilestonePostCard
        uid={feedItem.actorUid}
        displayName={profile?.displayName ?? feedItem.actorDisplayName}
        username={profile?.username ?? feedItem.actorUsername}
        avatarUrl={profile?.avatarUrl ?? feedItem.actorAvatarUrl}
        timeLabel={formatFirestoreTimestamp(feedItem.createdAt)}
        threshold={threshold}
        milestoneType={feedItem.type === "mode_score_milestone" ? "mode_score_milestone" : feedItem.type === "activity_days_milestone" ? "activity_days_milestone" : "week_streak_milestone"}
        respectCount={count}
        isRespected={data?.isRespected}
        respectDisabled={isPending || !data}
        respectLabel={uid === feedItem.actorUid ? "View respects" : data?.isRespected ? "Remove respect" : "Give respect"}
        onProfilePress={openProfile}
        onRespectPress={() => uid === feedItem.actorUid ? setShowRespect(true) : void toggleRespect()}
        onRespectCountPress={() => setShowRespect(true)}
      />
      {showRespect && (
        <FeedItemRespectUsersSheet
          visible
          feedItemId={feedItem.feedItemId}
          respectTotalCount={count}
          onClose={() => setShowRespect(false)}
        />
      )}
    </>
  );
}
