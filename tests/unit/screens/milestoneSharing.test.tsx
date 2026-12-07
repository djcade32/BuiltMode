import MilestoneSharing from "@/app/(protected)/(onboarding)/milestoneSharing";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { Platform } from "react-native";

const mockReplace = jest.fn();
const mockNextScreen = jest.fn();
const mockSetPreference = jest.fn();
let mockUid: string | undefined = "alice";
jest.mock("expo-router", () => ({ useRouter: () => ({ replace: mockReplace }) }));
jest.mock("@/stores/auth-store", () => ({
  useAuthStore: Object.assign(() => ({ user: mockUid ? { uid: mockUid } : null }), {
    getState: () => ({ user: mockUid ? { uid: mockUid } : null }),
  }),
}));
jest.mock("@/stores/onboarding-store", () => ({ useOnboardingStore: () => ({
  nextScreen: mockNextScreen, setAutomaticallyShareMilestones: mockSetPreference,
}) }));
jest.mock("@/components/onboarding/OnboardingView", () => require("react-native").View);
jest.mock("@/components/themed-text", () => ({ ThemedText: require("react-native").Text }));
jest.mock("react-native-linear-gradient", () => require("react-native").View);
jest.mock("@expo/vector-icons", () => ({ Feather: "Feather" }));
beforeEach(() => { jest.clearAllMocks(); mockUid = "alice"; });
afterEach(() => jest.restoreAllMocks());

test("explains future, friends-only sharing without opting in on mount", () => {
  render(<MilestoneSharing />);
  expect(screen.getByText("EXAMPLE MILESTONE")).toBeTruthy();
  expect(screen.getByText("Visible to friends only")).toBeTruthy();
  expect(screen.getByText(/Sharing is off unless you enable it/)).toBeTruthy();
  expect(mockSetPreference).not.toHaveBeenCalled();
});
test.each(["ios", "android"] as const)("%s records explicit opt-in and continues exactly once", (platform) => {
  jest.replaceProperty(Platform, "OS", platform);
  render(<MilestoneSharing />);
  fireEvent.press(screen.getByLabelText("Enable automatic sharing"));
  fireEvent.press(screen.getByLabelText("Enable automatic sharing"));
  fireEvent.press(screen.getByText("Not now"));
  expect(mockSetPreference).toHaveBeenCalledTimes(1);
  expect(mockSetPreference).toHaveBeenCalledWith(true);
  expect(mockNextScreen).toHaveBeenCalledTimes(1);
  expect(mockReplace).toHaveBeenCalledWith("/(protected)/(onboarding)/modeScore");
});
test("Not now explicitly leaves sharing off and prevents a second choice", () => {
  render(<MilestoneSharing />);
  fireEvent.press(screen.getByText("Not now"));
  fireEvent.press(screen.getByLabelText("Enable automatic sharing"));
  expect(mockSetPreference).toHaveBeenCalledTimes(1);
  expect(mockSetPreference).toHaveBeenCalledWith(false);
  expect(mockNextScreen).toHaveBeenCalledTimes(1);
});
test("actions are disabled without an authenticated account", () => {
  mockUid = undefined;
  render(<MilestoneSharing />);
  expect(screen.getByLabelText("Enable automatic sharing")).toBeDisabled();
  fireEvent.press(screen.getByText("Not now"));
  expect(mockSetPreference).not.toHaveBeenCalled();
});
test("a stale account's screen cannot save a decision or advance onboarding", () => {
  render(<MilestoneSharing />);
  mockUid = "bob";
  fireEvent.press(screen.getByLabelText("Enable automatic sharing"));
  expect(mockSetPreference).not.toHaveBeenCalled();
  expect(mockNextScreen).not.toHaveBeenCalled();
});
