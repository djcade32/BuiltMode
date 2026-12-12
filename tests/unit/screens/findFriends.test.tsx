import FindFriends from "@/app/(protected)/(tabs)/(feed)/findFriends";
import { getPublicProfile } from "@/services/user-service";
import { respondToFriendRequest, searchUserByUsername, sendFriendRequest } from "@/services/social-service";
import { usePendingAppLinkStore } from "@/stores/pending-app-link-store";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";

let mockParams: any;
const mockRouter = { back: jest.fn(), replace: jest.fn(), canGoBack: () => false };
jest.mock("expo-router", () => ({ useRouter: () => mockRouter, useLocalSearchParams: () => mockParams }));
jest.mock("@/stores/user-store", () => ({ useUserStore: () => ({ user: { uid: "recipient" } }) }));
jest.mock("@/services/user-service", () => ({ getPublicProfile: jest.fn() }));
jest.mock("@/services/social-service", () => ({
  searchUserByUsername: jest.fn(), sendFriendRequest: jest.fn(), cancelFriendRequest: jest.fn(),
  removeFriend: jest.fn(), respondToFriendRequest: jest.fn(),
}));
jest.mock("@/components/feed/findFriends/FriendCard", () => {
  const { Text, View } = require("react-native");
  return ({ data, onSend, onAccept, onDecline }: any) => <View>
    <Text>{data.displayName}</Text><Text>{data.relationshipStatus}</Text>
    {data.relationshipStatus === "none" && <Text onPress={() => onSend(data.uid)}>Send Request</Text>}
    {data.relationshipStatus === "request_received" && <>
      <Text onPress={() => onAccept("sender_recipient")}>Accept</Text>
      <Text onPress={() => onDecline("sender_recipient")}>Decline</Text>
    </>}
  </View>;
});

const sender = { uid: "sender", username: "newname", usernameLower: "newname", displayName: "Sender", avatarUrl: "", relationshipStatus: "none" as const };
let queryClient: QueryClient;
const show = () => render(<QueryClientProvider client={queryClient}><FindFriends /></QueryClientProvider>);
beforeEach(() => {
  jest.clearAllMocks();
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false, gcTime: Infinity } } });
  mockParams = { inviteUid: "sender" };
  jest.mocked(getPublicProfile).mockResolvedValue({ ...sender, avatarVersion: 0 });
  jest.mocked(searchUserByUsername).mockResolvedValue(sender);
  jest.mocked(sendFriendRequest).mockResolvedValue({ success: true });
  usePendingAppLinkStore.setState({ pending: null });
});

test("resolves the sender's current username and waits for an explicit request", async () => {
  usePendingAppLinkStore.getState().receive({ type: "friend-invitation", uid: "sender" }, "recipient");
  show();
  await waitFor(() => expect(screen.getByText("Sender")).toBeTruthy());
  expect(getPublicProfile).toHaveBeenCalledWith("sender");
  expect(searchUserByUsername).toHaveBeenCalledWith("newname");
  expect(sendFriendRequest).not.toHaveBeenCalled();
  expect(usePendingAppLinkStore.getState().pending).toBeNull();
  jest.mocked(searchUserByUsername).mockResolvedValue({ ...sender, relationshipStatus: "request_sent" });
  fireEvent.press(screen.getByText("Send Request"));
  await waitFor(() => expect(screen.getByText("request_sent")).toBeTruthy());
  expect(sendFriendRequest).toHaveBeenCalledWith("sender");
});
test.each(["friends", "request_sent", "request_received", "self"] as const)("shows %s without sending a new request", async (relationshipStatus) => {
  jest.mocked(searchUserByUsername).mockResolvedValue({ ...sender, relationshipStatus });
  show();
  await waitFor(() => expect(screen.getByText(relationshipStatus)).toBeTruthy());
  expect(sendFriendRequest).not.toHaveBeenCalled();
});
test.each([["Accept", "accepted", "friends"], ["Decline", "declined", "none"]] as const)(
  "%s answers the sender's request and refreshes the friends list", async (button, action, nextStatus) => {
    jest.mocked(respondToFriendRequest).mockResolvedValue({ success: true });
    jest.mocked(searchUserByUsername).mockResolvedValue({ ...sender, relationshipStatus: "request_received" });
    const invalidate = jest.spyOn(queryClient, "invalidateQueries");
    show();
    await waitFor(() => expect(screen.getByText(button)).toBeTruthy());
    jest.mocked(searchUserByUsername).mockResolvedValue({ ...sender, relationshipStatus: nextStatus });
    fireEvent.press(screen.getByText(button));
    await waitFor(() => expect(screen.getByText(nextStatus)).toBeTruthy());
    expect(respondToFriendRequest).toHaveBeenCalledWith("sender_recipient", action);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["user-friends", "recipient"] });
  },
);
test("a deleted profile is unavailable", async () => {
  jest.mocked(getPublicProfile).mockResolvedValue(null);
  show();
  await waitFor(() => expect(screen.getByText("This invitation is unavailable.")).toBeTruthy());
  expect(searchUserByUsername).not.toHaveBeenCalled();
});
test("blocked or unavailable search results do not display a profile", async () => {
  jest.mocked(searchUserByUsername).mockResolvedValue(null);
  show();
  await waitFor(() => expect(screen.getByText("This invitation is unavailable.")).toBeTruthy());
});
test("does not substitute another account if a username changes during resolution", async () => {
  jest.mocked(searchUserByUsername).mockResolvedValue({ ...sender, uid: "different-person" });
  show();
  await waitFor(() => expect(screen.getByText("This invitation is unavailable.")).toBeTruthy());
  expect(screen.queryByText("Send Request")).toBeNull();
});
test("offers retry after a network failure", async () => {
  jest.mocked(getPublicProfile).mockRejectedValueOnce(new Error("offline"));
  show();
  await waitFor(() => expect(screen.getByText("Try again")).toBeTruthy());
  fireEvent.press(screen.getByText("Try again"));
  await waitFor(() => expect(screen.getByText("Sender")).toBeTruthy());
});
test("rejects malformed invitation parameters without requesting a profile", async () => {
  mockParams = { inviteUid: "../sender" };
  show();
  expect(screen.getByText("This invitation is unavailable.")).toBeTruthy();
  expect(getPublicProfile).not.toHaveBeenCalled();
});
test("keeps ordinary username search available without an invitation", () => {
  mockParams = {};
  show();
  expect(screen.getByPlaceholderText("Enter exact username")).toBeTruthy();
  expect(getPublicProfile).not.toHaveBeenCalled();
});
