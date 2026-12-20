import type { CrewMemberDetails } from "@builtmode/shared";

export type RankedCrewMember = { member: CrewMemberDetails; rank: number; modeScore: number };

export type CrewLeaderboard = {
  ranked: RankedCrewMember[];
  /** Members still in their practice week, who don't have a score yet. */
  unranked: CrewMemberDetails[];
};

const byName = (a: CrewMemberDetails, b: CrewMemberDetails) => a.displayName.localeCompare(b.displayName);

/** Ranks members by Mode Score, highest first. Equal scores share a rank (1, 2, 2, 4) and are listed by name. */
export function getCrewLeaderboard(members: CrewMemberDetails[]): CrewLeaderboard {
  const scored = members.flatMap((member) => (member.modeScore == null ? [] : [{ member, modeScore: member.modeScore }]));
  scored.sort((a, b) => b.modeScore - a.modeScore || byName(a.member, b.member));

  return {
    // A member's rank is one more than the number of members with a higher score.
    ranked: scored.map((entry) => ({
      ...entry,
      rank: scored.filter((other) => other.modeScore > entry.modeScore).length + 1,
    })),
    unranked: members.filter((member) => member.modeScore == null).sort(byName),
  };
}

/** 1 → "1st", 2 → "2nd", 11 → "11th". Crews have at most 20 members. */
export function formatRank(rank: number): string {
  if (rank === 1) return "1st";
  if (rank === 2) return "2nd";
  if (rank === 3) return "3rd";
  return `${rank}th`;
}
