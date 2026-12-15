import {
  formatMissingFriendsCaption,
  getBlockingUids,
  getFirstName,
  getMissingFriendships,
} from "@/lib/crews/inviteEligibility";

// Dante and Marcus are friends with everyone; James is only friends with Dante.
const notFriendsWith = {
  dante: [],
  marcus: ["james"],
  james: ["marcus", "chris"],
  chris: ["james"],
};

describe("getMissingFriendships", () => {
  it("returns the required people the candidate isn't friends with, in order", () => {
    expect(getMissingFriendships("james", ["chris", "dante", "marcus"], notFriendsWith)).toEqual(["chris", "marcus"]);
  });

  it("returns nothing for someone friends with everyone, or with no entry", () => {
    expect(getMissingFriendships("dante", ["marcus", "james"], notFriendsWith)).toEqual([]);
    expect(getMissingFriendships("unknown", ["marcus"], notFriendsWith)).toEqual([]);
  });
});

describe("getBlockingUids", () => {
  it("checks current members first, then friends already ticked", () => {
    expect(getBlockingUids("james", ["chris"], ["marcus"], notFriendsWith)).toEqual(["chris", "marcus"]);
  });

  it("never lets a ticked friend block themselves", () => {
    expect(getBlockingUids("james", [], ["james", "dante"], notFriendsWith)).toEqual([]);
  });

  it("frees a friend again once the friend blocking them is unticked", () => {
    expect(getBlockingUids("james", [], ["marcus"], notFriendsWith)).toEqual(["marcus"]);
    expect(getBlockingUids("james", [], [], notFriendsWith)).toEqual([]);
  });
});

describe("formatMissingFriendsCaption", () => {
  it("names one person by first name", () => {
    expect(formatMissingFriendsCaption(["Marcus Williams"])).toBe("Not friends with Marcus");
  });

  it("names the first person and counts the rest, so it stays one line", () => {
    expect(formatMissingFriendsCaption(["Dante Jones", "Marcus Williams", "Chris Johnson"])).toBe("Not friends with Dante +2");
  });

  it("is empty when nobody is missing", () => {
    expect(formatMissingFriendsCaption([])).toBe("");
  });
});

describe("getFirstName", () => {
  it("handles extra spaces and single names", () => {
    expect(getFirstName("  Dante   Jones ")).toBe("Dante");
    expect(getFirstName("Cher")).toBe("Cher");
  });
});
