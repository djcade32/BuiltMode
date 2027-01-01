import InviteFriends from "@/app/(protected)/(onboarding)/inviteFriends";
import { trackEvent } from "@/lib/analytics";
import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { Alert, Share } from "react-native";

let mockUser: { uid: string } | null;
const mockRouter = { replace: jest.fn() };
jest.mock("expo-router", () => ({ useRouter: () => mockRouter }));
jest.mock("@/stores/user-store", () => ({ useUserStore: () => ({ user: mockUser }) }));
jest.mock("@/lib/analytics", () => ({ trackEvent: jest.fn() }));

const pressInvite = () => fireEvent.press(screen.getByRole("button", { name: "Invite a friend" }));

beforeEach(() => {
  jest.clearAllMocks();
  mockUser = { uid: "new-user-123" };
  jest.spyOn(Share, "share").mockResolvedValue({ action: Share.sharedAction });
  jest.spyOn(Alert, "alert").mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

test("shares the new user's invite link, then lets them continue", async () => {
  render(<InviteFriends />);
  pressInvite();

  expect(await screen.findByText("Continue")).toBeTruthy();
  expect(Share.share).toHaveBeenCalledWith(
    { message: expect.stringContaining("https://links.getbuiltmode.com/invite/new-user-123") },
    expect.objectContaining({ dialogTitle: "Invite a friend" }),
  );
  expect(trackEvent).toHaveBeenCalledWith("invite_shared", { source: "onboarding" });
  expect(mockRouter.replace).not.toHaveBeenCalled();

  fireEvent.press(screen.getByText("Continue"));
  expect(mockRouter.replace).toHaveBeenCalledWith("/(protected)/(tabs)");
});

test("goes to Home without sharing", () => {
  render(<InviteFriends />);
  fireEvent.press(screen.getByText("Not now"));
  expect(Share.share).not.toHaveBeenCalled();
  expect(mockRouter.replace).toHaveBeenCalledWith("/(protected)/(tabs)");
});

test("stays on the screen when sharing is cancelled", async () => {
  jest.mocked(Share.share).mockResolvedValue({ action: Share.dismissedAction });
  render(<InviteFriends />);
  pressInvite();
  await waitFor(() => expect(Share.share).toHaveBeenCalledTimes(1));
  await waitFor(() => expect(screen.getByRole("button", { name: "Invite a friend" })).toBeEnabled());
  expect(screen.getByText("Not now")).toBeTruthy();
  expect(trackEvent).not.toHaveBeenCalled();
});

test("shows an error and allows another try when sharing fails", async () => {
  jest.mocked(Share.share).mockRejectedValueOnce(new Error("unavailable"));
  render(<InviteFriends />);
  pressInvite();
  await waitFor(() => expect(Alert.alert).toHaveBeenCalledWith("Unable to share invite", expect.any(String)));
  await waitFor(() => expect(screen.getByRole("button", { name: "Invite a friend" })).toBeEnabled());
  expect(trackEvent).not.toHaveBeenCalled();
});

test("does not show the setup step counter", () => {
  render(<InviteFriends />);
  expect(screen.queryByText(/STEP/)).toBeNull();
});
