import CrewLinkRow from "@/components/crews/CrewLinkRow";
import { formatRank, getCrewLeaderboard } from "@/lib/crews/leaderboard";
import type { CrewMemberDetails } from "@builtmode/shared";

type Props = { members: CrewMemberDetails[]; viewerUid: string; onPress: () => void };

/** The row on Crew Details that shows the viewer's place and opens the leaderboard. */
export default function CrewLeaderboardLink({ members, viewerUid, onPress }: Props) {
  const { ranked } = getCrewLeaderboard(members);
  const viewer = ranked.find((entry) => entry.member.uid === viewerUid);
  const status = viewer ? `You're ${formatRank(viewer.rank)} of ${ranked.length}` : "You'll be ranked after your practice week";
  return <CrewLinkRow icon="trophy" title="Leaderboard" subtitle={status} onPress={onPress} />;
}
