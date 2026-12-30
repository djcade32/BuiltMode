import YearRecapScreen from "@/app/(protected)/yearRecap";
import YearRecapCard from "@/components/home/YearRecapCard";
import { shareImage } from "@/lib/utils/shareImage";
import { isRecapSeason } from "@/lib/utils/yearRecap";
import { getYearRecap } from "@/services/year-recap-service";
import type { YearRecap } from "@builtmode/shared/schemas/yearRecap";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, waitFor } from "@testing-library/react-native";
import React from "react";

const mockBack = jest.fn();
const mockPush = jest.fn();
jest.mock("expo-router", () => ({
  useRouter: () => ({ back: mockBack, push: mockPush, canGoBack: () => true, replace: jest.fn() }),
}));
jest.mock("@expo/vector-icons", () => ({
  Feather: "Feather", FontAwesome: "FontAwesome", FontAwesome5: "FontAwesome5", FontAwesome6: "FontAwesome6",
  Ionicons: "Ionicons", MaterialIcons: "MaterialIcons",
}));
jest.mock("@/services/year-recap-service", () => ({ getYearRecap: jest.fn() }));
jest.mock("@/lib/utils/shareImage", () => ({
  isInstagramInstalled: jest.fn(async () => false), shareImage: jest.fn(async () => undefined), shareToInstagramStory: jest.fn(),
}));
jest.mock("@/lib/utils/yearRecap", () => ({ ...jest.requireActual("@/lib/utils/yearRecap"), isRecapSeason: jest.fn() }));
jest.mock("@/stores/user-store", () => ({
  useUserStore: (select: (state: object) => unknown) =>
    select({ user: { uid: "user-1", username: "jordan", homeTimezone: "America/New_York" } }),
}));
// The real card waits for its logo to load before it can be shared.
jest.mock("@/components/recap/RecapShareCard", () => {
  const React = require("react");
  const { View } = require("react-native");
  const Card = React.forwardRef(({ onReady }: any, ref: any) => {
    React.useEffect(() => onReady?.(), []); // eslint-disable-line react-hooks/exhaustive-deps
    return <View ref={ref} />;
  });
  Card.displayName = "RecapShareCard";
  return { __esModule: true, default: Card };
});

const recap: YearRecap = {
  year: 2026, startDateKey: "2026-10-05",
  weeks: ["2026-10-05", "2026-10-12", "2026-10-19", "2026-10-26", "2026-11-02", "2026-11-09", "2026-11-16", "2026-11-23", "2026-11-30"]
    .map((weekId, index) => ({ weekId, result: index === 3 ? "missed" : index === 6 ? "deload" : "met" })),
  weeklyTargetDays: 3, activeDateKeys: ["2026-10-05", "2026-10-06", "2026-12-01"], workouts: 4,
  topWeekday: { weekday: 2, days: 2 }, strongestMonth: { month: 10, days: 2 },
  bestStreak: { weeks: 4, startWeekId: "2026-11-02", endWeekId: "2026-11-30" }, endingStreak: 4,
  slips: 1, comebacks: [{ missedWeeks: 1, backWeekId: "2026-11-02" }],
  trainingSeconds: 7200, sets: 40, exercises: 5, topExercise: { name: "Squat", sessions: 3 },
  longestWorkout: { seconds: 3600, dateKey: "2026-10-05" }, recordCount: 2,
  biggestGain: { name: "Squat", type: "maxWeight", units: "kg", points: [{ dateKey: "2026-10-05", score: 100 }, { dateKey: "2026-12-01", score: 110 }] },
};

const renderWithQuery = (element: React.ReactElement) => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } })}>
    {element}
  </QueryClientProvider>,
);

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(getYearRecap).mockResolvedValue({ status: "ready", recap });
});

test("steps through the whole story and back", async () => {
  const view = renderWithQuery(<YearRecapScreen />);
  fireEvent.press(await view.findByText("Start"));
  view.getByText("7 hit");
  view.getByText("1 missed");
  view.getByText("1 deload");
  fireEvent.press(view.getByText("Next"));
  view.getByText("2 Tuesdays");
  fireEvent.press(view.getByText("Next"));
  view.getByText("November 2 to December 6.");
  fireEvent.press(view.getByText("Next"));
  view.getByText("YOU SLIPPED\nONCE.");
  fireEvent.press(view.getByText("Next"));
  view.getByText("SQUAT");
  fireEvent.press(view.getByText("Next"));
  view.getByText("Squat, up 10 kg");
  fireEvent.press(view.getByText("Next"));
  view.getByText("BUILT\n3 DAYS\nIN 2026.");
  expect(view.queryByText("Next")).toBeNull();
  fireEvent.press(view.getByText("DONE"));
  expect(mockBack).toHaveBeenCalledTimes(1);
});

test("a newer user gets one screen, and can share it", async () => {
  jest.mocked(getYearRecap).mockResolvedValue({ status: "ready", recap: { ...recap, weeks: recap.weeks.slice(0, 5) } });
  const view = renderWithQuery(<YearRecapScreen />);
  await view.findByText("YOUR FIRST\n5 WEEKS");
  view.getByText("4 of 5 weeks on target");
  expect(view.queryByText("Start")).toBeNull();

  fireEvent.press(view.getByText("SHARE MY START"));
  fireEvent.press(await view.findByText("SHARE IMAGE"));
  await waitFor(() => expect(shareImage).toHaveBeenCalledWith(
    expect.objectContaining({ message: "3 days built in 2026 with BuiltMode 💪" })));
});

test("offers another try when the recap can't load", async () => {
  jest.mocked(getYearRecap).mockRejectedValueOnce(new Error("offline"));
  const view = renderWithQuery(<YearRecapScreen />);
  fireEvent.press(await view.findByText("TRY AGAIN"));
  await view.findByText("Start");
});

test("says so when the recap isn't ready", async () => {
  jest.mocked(getYearRecap).mockResolvedValue({ status: "not_ready" });
  const view = renderWithQuery(<YearRecapScreen />);
  await view.findByText(/isn’t ready yet/);
});

describe("Home card", () => {
  test("opens the recap in January", async () => {
    jest.mocked(isRecapSeason).mockReturnValue(true);
    const view = renderWithQuery(<YearRecapCard />);
    fireEvent.press(await view.findByText(/is ready/));
    expect(mockPush).toHaveBeenCalledWith("/(protected)/yearRecap");
  });

  test("doesn't ask for the recap at other times", () => {
    jest.mocked(isRecapSeason).mockReturnValue(false);
    const view = renderWithQuery(<YearRecapCard />);
    expect(view.toJSON()).toBeNull();
    expect(getYearRecap).not.toHaveBeenCalled();
  });
});
