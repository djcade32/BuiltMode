import Location from "@/app/(protected)/(onboarding)/location";
import { requestRunLocation } from "@/services/run-location-service";
import { act, fireEvent, render, screen } from "@testing-library/react-native";

const mockReplace = jest.fn();
const mockNextScreen = jest.fn();
jest.mock("expo-router", () => ({ useRouter: () => ({ replace: mockReplace }) }));
jest.mock("@/stores/onboarding-store", () => ({ useOnboardingStore: () => ({ nextScreen: mockNextScreen }) }));
jest.mock("@/services/run-location-service", () => ({ requestRunLocation: jest.fn() }));
jest.mock("@/components/onboarding/OnboardingView", () => require("react-native").View);
jest.mock("@/components/themed-text", () => ({ ThemedText: require("react-native").Text }));
jest.mock("react-native-linear-gradient", () => require("react-native").View);
jest.unmock("@/components/ui/ThemedButton");

beforeEach(() => jest.clearAllMocks());

test("skipping moves on once without asking for location", () => {
  render(<Location />);
  fireEvent.press(screen.getByText("Not now"));
  fireEvent.press(screen.getByText("Not now"));
  expect(requestRunLocation).not.toHaveBeenCalled();
  expect(mockNextScreen).toHaveBeenCalledTimes(1);
  expect(mockReplace).toHaveBeenCalledWith("/(protected)/(onboarding)/milestoneSharing");
});

test.each([true, false])("waits for the phone's prompt, then moves on when the answer is %s", async (isAllowed) => {
  let answer!: (isAllowed: boolean) => void;
  jest.mocked(requestRunLocation).mockReturnValue(new Promise((resolve) => { answer = resolve; }));
  render(<Location />);
  fireEvent.press(screen.getByText("CONTINUE"));
  fireEvent.press(screen.getByText("Not now"));
  expect(mockNextScreen).not.toHaveBeenCalled();
  await act(async () => answer(isAllowed));
  expect(requestRunLocation).toHaveBeenCalledTimes(1);
  expect(mockNextScreen).toHaveBeenCalledTimes(1);
});
