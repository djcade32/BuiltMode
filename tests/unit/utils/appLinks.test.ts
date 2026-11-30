import { invitationDestination, parseAppLink } from "@/lib/utils/appLinks";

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
});
