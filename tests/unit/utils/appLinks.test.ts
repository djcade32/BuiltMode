import { buildInvitationUrl, buildSharedWorkoutUrl, invitationDestination, parseAppLink } from "@/lib/utils/appLinks";

test("builds an invitation that resolves to the same stable user ID", () => {
  const url = buildInvitationUrl("user-123");
  expect(url).toBe("https://links.getbuiltmode.com/invite/user-123");
  expect(parseAppLink(url!)).toEqual({ type: "friend-invitation", uid: "user-123" });
});

test("builds a workout link that resolves to the same session", () => {
  const url = buildSharedWorkoutUrl("abc-123-workout");
  expect(url).toBe("https://links.getbuiltmode.com/workout/abc-123-workout");
  expect(parseAppLink(url!)).toEqual({ type: "shared-workout", sessionId: "abc-123-workout" });
  expect(parseAppLink("builtmode://workout/abc-123-workout")).toEqual({ type: "shared-workout", sessionId: "abc-123-workout" });
});
test.each([undefined, "", "../session", "a".repeat(129)])("rejects invalid session IDs", (id) => {
  expect(buildSharedWorkoutUrl(id)).toBeNull();
});

test.each(["https://links.getbuiltmode.com/invite/user-123", "builtmode://invite/user-123", "builtmode:///invite/user-123"])("recognizes %s", (link) => {
  expect(parseAppLink(link)).toEqual({ type: "friend-invitation", uid: "user-123" });
});
test.each([
  "https://evil.com/invite/alice", "http://links.getbuiltmode.com/invite/alice",
  "https://links.getbuiltmode.com.evil.com/invite/alice", "builtmode://settings/alice",
  "builtmode://invite/alice?redirect=deleteAccount", "builtmode://invite/alice/bob",
  "builtmode://invite/%2F", "builtmode://invite/%", "not a link",
  "https://alice@links.getbuiltmode.com/invite/bob",
])("rejects unsupported link %s", (link) => expect(parseAppLink(link)).toBeNull());
test.each([undefined, ["alice", "bob"], "", "../alice", "a".repeat(129)])("rejects invalid identifiers", (uid) => {
  expect(invitationDestination(uid)).toBeNull();
  expect(buildInvitationUrl(uid)).toBeNull();
});
