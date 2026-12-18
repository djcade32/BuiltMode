import { formatRank, getCrewLeaderboard } from "@/lib/crews/leaderboard";
import type { CrewMemberDetails } from "@builtmode/shared";

const member = (displayName: string, modeScore: number | null) =>
  ({ uid: displayName.toLowerCase(), displayName, modeScore }) as CrewMemberDetails;

test("ranks by Mode Score, with ties sharing a rank and listed by name", () => {
  const { ranked } = getCrewLeaderboard([member("Tasha", 41), member("Marcus", 63), member("Andre", 63), member("Norman", 78)]);
  expect(ranked.map((entry) => [entry.rank, entry.member.displayName])).toEqual([
    [1, "Norman"], [2, "Andre"], [2, "Marcus"], [4, "Tasha"],
  ]);
});

test("ranks a score of 0, but not members without a score", () => {
  const { ranked, unranked } = getCrewLeaderboard([member("Norman", 0), member("Zoe", null), member("Dante", null)]);
  expect(ranked.map((entry) => entry.member.displayName)).toEqual(["Norman"]);
  expect(unranked.map((entry) => entry.displayName)).toEqual(["Dante", "Zoe"]);
});

test("doesn't reorder the members it was given", () => {
  const members = [member("Norman", 10), member("Andre", 90)];
  getCrewLeaderboard(members);
  expect(members.map((entry) => entry.displayName)).toEqual(["Norman", "Andre"]);
});

test.each([[1, "1st"], [2, "2nd"], [3, "3rd"], [4, "4th"], [11, "11th"], [20, "20th"]])("formats rank %i as %s", (rank, text) => {
  expect(formatRank(rank)).toBe(text);
});
