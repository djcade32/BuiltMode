import CrewMilestoneFeedItem from "@/components/feed/feedItems/CrewMilestoneFeedItem";
import CrewPledgeFeedItem from "@/components/feed/feedItems/CrewPledgeFeedItem";
import MilestoneFeedItem from "@/components/feed/feedItems/MilestoneFeedItem";
import WorkoutCompleteFeedItem from "@/components/feed/feedItems/WorkoutCompleteFeedItem";
import type { FeedItem } from "@builtmode/shared";

/** Shows a feed post with the card for its type. Unknown types show nothing. */
export default function FeedItemView({ item }: { item: FeedItem }) {
  switch (item.type) {
    case "workout_completed":
      return <WorkoutCompleteFeedItem feedItem={item} />;
    case "mode_score_milestone":
    case "activity_days_milestone":
    case "week_streak_milestone":
      return <MilestoneFeedItem feedItem={item} />;
    case "crew_milestone":
      return <CrewMilestoneFeedItem feedItem={item} />;
    case "crew_pledge":
      return <CrewPledgeFeedItem feedItem={item} />;
    default:
      return null;
  }
}
