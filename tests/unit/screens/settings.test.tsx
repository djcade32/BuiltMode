import Settings from "@/app/(protected)/(tabs)/(profile)/settings";
import { cancelDeloadWeek, checkForUserProfile, startDeloadWeek, updateBirthday, updateMetrics } from "@/services/user-service";
import { useUserStore } from "@/stores/user-store";
import { deleteBuiltModeAccount } from "@/services/delete-account-service";
import { signOutUser } from "@/services/auth-service";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import React from "react";
import { Alert, Linking, Platform } from "react-native";
import { useAppVersionStore } from "@/stores/app-version-store";
jest.mock("expo-application", () => ({ nativeApplicationVersion: "0.1.1" }));

const mockPush = jest.fn();
jest.mock("expo-router", () => ({ useRouter: () => ({ push: mockPush, back: jest.fn() }) }));

jest.mock("@/services/user-service", () => ({
  cancelDeloadWeek: jest.fn(), startDeloadWeek: jest.fn(),
  checkForUserProfile: jest.fn(), changeWeeklyTarget: jest.fn(), updateBirthday: jest.fn(), updateMetrics: jest.fn(),
}));
jest.mock("@/stores/auth-store", () => ({
  useAuthStore: Object.assign(() => ({ signout: jest.fn(), user: null }), { getState: () => ({ reset: jest.fn() }) }),
}));
jest.mock("@/services/delete-account-service", () => ({ deleteBuiltModeAccount: jest.fn() }));
jest.mock("@/services/auth-service", () => ({ signOutUser: jest.fn() }));
jest.mock("@/stores/workout-store", () => ({ useWorkoutStore: { getState: () => ({ clearWorkout: jest.fn() }) } }));
jest.mock("@/stores/onboarding-store", () => ({ useOnboardingStore: { getState: () => ({ resetState: jest.fn() }) } }));
jest.mock("@/hooks/user/useUpdateProfileAvatar", () => ({
  useUpdateProfileAvatar: () => ({ mutateAsync: jest.fn(), isPending: false }),
}));
jest.mock("@/components/settings/AppleHealthSetting", () => {
  const { Text } = require("react-native");
  return ({ uid }: { uid: string }) => <Text>{`Apple Health: ${uid}`}</Text>;
});
jest.mock("@/components/settings/MilestoneSharingSetting", () => {
  const { Text } = require("react-native");
  return ({ uid }: { uid: string }) => <Text>{`Automatically Share Milestones: ${uid}`}</Text>;
});
jest.mock("@/components/settings/NotificationSettingsRow", () => {
  const { Text } = require("react-native");
  return ({ uid }: { uid: string }) => <Text>{`Notifications: ${uid}`}</Text>;
});
jest.mock("@/components/settings/ChangeEmailModal", () => () => null);
jest.mock("@/components/settings/ChangePasswordModal", () => () => null);
jest.mock("@/components/settings/ChangeWeeklyTargetModal", () => () => null);
const testMetrics = { gender: "FEMALE", height: 65, weight: 140, bodyFatPercentage: 22, system: "IMPERIAL" };
jest.mock("@/components/settings/ChangeMetricsModal", () => {
  const { Button } = require("react-native");
  return ({ visible, onSave }: any) => visible
    ? <Button title="Save Test Metrics" onPress={() => onSave(testMetrics)} /> : null;
});
jest.mock("@/components/settings/ChangeBirthdayModal", () => {
  const { Button } = require("react-native");
  return ({ onSave }: any) => (
    <>
      <Button title="Save Test Birthday" onPress={() => onSave("1995-06-14")} />
      <Button title="Remove Test Birthday" onPress={() => onSave(null)} />
    </>
  );
});
jest.mock("@/components/settings/DeleteAccountModal", () => {
  const React = require("react");
  const { Button } = require("react-native");
  return ({ visible, onDeleteAccount }: any) => visible
    ? <Button title="Confirm Test Deletion" onPress={onDeleteAccount} /> : null;
});
jest.mock("@/components/ui/Avatar", () => () => null);
jest.mock("@/components/themed-text", () => ({ ThemedText: require("react-native").Text }));
jest.mock("@expo/vector-icons", () => ({
  Entypo: "Icon", Feather: "Icon", FontAwesome: "Icon", FontAwesome5: "Icon",
  FontAwesome6: "Icon", MaterialIcons: "Icon",
}));
jest.mock("react-native-safe-area-context", () => ({ SafeAreaView: require("react-native").View }));
jest.mock("expo-image-picker", () => ({}));

const pending = {
  seconds: 2_000_000_000,
  nanoseconds: 0,
  toDate: () => new Date(2_000_000_000_000),
  toMillis: () => 2_000_000_000_000,
};
const profile = {
  uid: "u1", displayName: "User", homeTimezone: "America/New_York",
  officialStartWeekId: "2026-01-05", weeklyTargetDays: 5, isPracticeWeek: false,
  pendingDeloadWeekStartsAt: null,
} as unknown as NonNullable<ReturnType<typeof useUserStore.getState>["user"]>;

describe("Settings deload refresh", () => {
  let queryClient: QueryClient;
  beforeEach(() => {
    queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false, gcTime: 0 } } });
    jest.clearAllMocks();
    useAppVersionStore.setState({ policies: {}, dismissals: {}, promptVisible: false });
    useUserStore.getState().setUser(profile);
    jest.spyOn(Alert, "alert").mockImplementation(() => {});
    (startDeloadWeek as jest.Mock).mockResolvedValue({ success: true, msg: "Scheduled." });
    (cancelDeloadWeek as jest.Mock).mockResolvedValue({ success: true, msg: "Canceled." });
  });
  afterEach(() => {
    cleanup();
    queryClient.clear();
    jest.restoreAllMocks();
  });

  const renderSettings = () => render(
    <QueryClientProvider client={queryClient}>
      <Settings />
    </QueryClientProvider>,
  );

  test("shows the installed app version as informational text", () => {
    renderSettings();
    expect(screen.getByText("App Version 0.1.1")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /App Version/ })).toBeNull();
  });

  test("shows milestone sharing for the signed-in account", () => {
    renderSettings();
    expect(screen.getByText("Automatically Share Milestones: u1")).toBeTruthy();
  });

  const confirm = async (label: string) => {
    const buttons = (Alert.alert as jest.Mock).mock.calls.at(-1)[2];
    await act(async () => { await buttons.find((button: { text: string }) => button.text === label).onPress(); });
  };

  test.each(["ios", "android", "web"] as const)("health setting visibility on %s", (platform) => {
    jest.replaceProperty(Platform, "OS", platform);
    renderSettings();
    if (platform === "web") expect(screen.queryByText("Apple Health: u1")).toBeNull();
    else expect(screen.getByText("Apple Health: u1")).toBeTruthy();
  });

  const updatePolicy = {
    latestVersion: "0.1.2", minimumSupportedVersion: "0.1.1",
    storeUrl: "https://apps.apple.com/us/app/builtmode/id6785689135",
  };

  test.each(["ios", "android"] as const)("opens the update store on %s even after optional dismissal", async (platform) => {
    jest.replaceProperty(Platform, "OS", platform);
    const policy = { ...updatePolicy, storeUrl: platform === "ios" ? updatePolicy.storeUrl
      : "https://play.google.com/store/apps/details?id=com.djcade32.BuiltMode" };
    useAppVersionStore.getState().setPolicy(platform, policy);
    useAppVersionStore.getState().dismiss(platform, policy.latestVersion);
    const openURL = jest.spyOn(Linking, "openURL").mockResolvedValue(true);
    renderSettings();
    expect(screen.getByText("Version 0.1.2 • Tap to update BuiltMode")).toBeTruthy();
    fireEvent.press(screen.getByText("Update Available"));
    await waitFor(() => expect(openURL).toHaveBeenCalledWith(policy.storeUrl));
  });

  test("hides the update row for missing, invalid, current, and older policies", () => {
    renderSettings();
    expect(screen.queryByText("Update Available")).toBeNull();
    for (const policy of [
      { ...updatePolicy, storeUrl: "https://example.com" },
      { ...updatePolicy, latestVersion: "0.1.1" },
      { ...updatePolicy, latestVersion: "0.1.0", minimumSupportedVersion: "0.1.0" },
    ]) {
      act(() => useAppVersionStore.getState().setPolicy("ios", policy));
      expect(screen.queryByText("Update Available")).toBeNull();
    }
    act(() => useAppVersionStore.getState().setPolicy("ios", updatePolicy));
    expect(screen.getByText("Update Available")).toBeTruthy();
    act(() => useAppVersionStore.getState().setPolicy("ios", null));
    expect(screen.queryByText("Update Available")).toBeNull();
  });

  test("alerts when the store cannot open", async () => {
    useAppVersionStore.getState().setPolicy("ios", updatePolicy);
    jest.spyOn(Linking, "openURL").mockRejectedValue(new Error("Unavailable"));
    renderSettings();
    fireEvent.press(screen.getByText("Update Available"));
    await waitFor(() => expect(Alert.alert).toHaveBeenCalledWith(
      "Unable to open store", "Please try again to update BuiltMode.",
    ));
  });

  test("shows the notifications row for the signed-in profile, without the separate switches", () => {
    renderSettings();
    expect(screen.getByText("Notifications: u1")).toBeTruthy();
    expect(screen.queryByText("Weekly Planning Reminder")).toBeNull();
    expect(screen.queryByText("Weekly Target Reminder")).toBeNull();
    expect(screen.queryByText("Weekly Crew Recap")).toBeNull();
  });

  test("groups the settings with the weekly commitment first", () => {
    renderSettings();
    expect(screen.getAllByRole("header").map((header) => header.props.children)).toEqual([
      "YOUR WEEK", "ACCOUNT", "WORKOUTS", "NOTIFICATIONS", "PRIVACY & SHARING", "HELP & LEGAL",
    ]);
  });

  test("shows every row in order", () => {
    useAppVersionStore.getState().setPolicy("ios", updatePolicy);
    renderSettings();
    const rows = [
      "Update Available", "Weekly Target", "Deload Week", "Home Timezone",
      "Profile Picture", "Email Address", "Password", "Birthday", "Body Metrics",
      "Created Exercises", "Apple Health: u1", "Notifications: u1",
      "Automatically Share Milestones: u1", "Blocked Users",
      "Replay Tips", "Terms of Service", "Privacy Policy", "Sign Out", "Delete Account", "App Version 0.1.1",
    ];
    const shown = screen.getAllByText(/./).map((text) => text.props.children);
    expect(shown.filter((text) => rows.includes(text))).toEqual(rows);
  });

  test("opens blocked users from Settings", () => {
    renderSettings();
    fireEvent.press(screen.getByText("Blocked Users"));
    expect(mockPush).toHaveBeenLastCalledWith("/(protected)/(tabs)/(profile)/blockedUsers");
  });

  test("opens created exercises from Settings", () => {
    renderSettings();
    fireEvent.press(screen.getByText("Created Exercises"));
    expect(mockPush).toHaveBeenLastCalledWith("/(protected)/(tabs)/(profile)/createdExercises");
  });

  test("opens legal documents from Settings", () => {
    renderSettings();
    fireEvent.press(screen.getByText("Terms of Service"));
    expect(mockPush).toHaveBeenLastCalledWith("/terms-of-service");
    fireEvent.press(screen.getByText("Privacy Policy"));
    expect(mockPush).toHaveBeenLastCalledWith("/privacy-policy");
  });

  test("refreshes the store and pending row before showing scheduling success", async () => {
    (checkForUserProfile as jest.Mock).mockResolvedValue({ ...profile, pendingDeloadWeekStartsAt: pending });
    renderSettings();
    fireEvent.press(screen.getByText("Deload Week"));
    await confirm("Schedule Deload");
    await waitFor(() => expect(screen.getByText("Deload Week Scheduled")).toBeTruthy());
    expect(checkForUserProfile).toHaveBeenCalledWith("u1", "server");
    expect(Alert.alert).toHaveBeenLastCalledWith("Deload Scheduled", "Scheduled.");
  });

  test("returns the canceled row to the available state", async () => {
    useUserStore.getState().setUser({ ...profile, pendingDeloadWeekStartsAt: pending });
    (checkForUserProfile as jest.Mock).mockResolvedValue(profile);
    renderSettings();
    fireEvent.press(screen.getByText("Deload Week Scheduled"));
    await confirm("Cancel Deload");
    await waitFor(() => expect(screen.getByText("Deload Week")).toBeTruthy());
    expect(useUserStore.getState().user?.pendingDeloadWeekStartsAt).toBeNull();
    expect(Alert.alert).toHaveBeenLastCalledWith("Deload Canceled", "Canceled.");
  });

  test("reports a saved change separately from a refresh failure", async () => {
    jest.spyOn(console, "error").mockImplementation(() => {});
    (checkForUserProfile as jest.Mock).mockRejectedValue(new Error("Offline"));
    renderSettings();
    fireEvent.press(screen.getByText("Deload Week"));
    await confirm("Schedule Deload");
    expect(Alert.alert).toHaveBeenLastCalledWith("Deload Scheduled", expect.stringContaining("Your change was saved"));
  });

  test("keeps the action disabled and delays success until the refresh finishes", async () => {
    let finishRefresh!: (value: typeof profile) => void;
    (checkForUserProfile as jest.Mock).mockReturnValue(new Promise((resolve) => { finishRefresh = resolve; }));
    renderSettings();
    fireEvent.press(screen.getByText("Deload Week"));
    const buttons = (Alert.alert as jest.Mock).mock.calls.at(-1)[2];
    let completion!: Promise<void>;
    await act(async () => {
      completion = buttons.find((button: { text: string }) => button.text === "Schedule Deload").onPress();
    });
    await waitFor(() => {
      expect(screen.getByText("Deload Week")).toBeDisabled();
    });
    expect(Alert.alert).toHaveBeenCalledTimes(1);
    await act(async () => {
      finishRefresh({ ...profile, pendingDeloadWeekStartsAt: pending });
      await completion;
    });
    expect(Alert.alert).toHaveBeenLastCalledWith("Deload Scheduled", "Scheduled.");
  });

  test.each(["completed", "pending"])("deletion clears local user and cached queries (%s)", async (status) => {
    (deleteBuiltModeAccount as jest.Mock).mockResolvedValue({ success: true, status });
    (signOutUser as jest.Mock).mockResolvedValue(undefined);
    queryClient.setQueryData(["private-user-data"], { secret: "cached" });
    renderSettings();
    fireEvent.press(screen.getByText("Delete Account"));
    await confirm("Continue");
    await act(async () => { fireEvent.press(screen.getByText("Confirm Test Deletion")); });
    await waitFor(() => expect(useUserStore.getState().user).toBeNull());
    expect(queryClient.getQueryData(["private-user-data"])).toBeUndefined();
    expect(signOutUser).toHaveBeenCalledTimes(1);
    expect(Alert.alert).toHaveBeenLastCalledWith(status === "completed" ? "Account Deleted" : "Account Deletion Started", expect.any(String));
  });

  test("saves and removes a birthday and updates the row", async () => {
    (updateBirthday as jest.Mock).mockImplementation(async (birthday) => birthday);
    renderSettings();
    expect(screen.getByText("Add your birthday")).toBeTruthy();
    fireEvent.press(screen.getByText("Birthday"));

    await act(async () => { fireEvent.press(screen.getByText("Save Test Birthday")); });
    expect(await screen.findByText("June 14, 1995")).toBeTruthy();

    await act(async () => { fireEvent.press(screen.getByText("Remove Test Birthday")); });
    expect(await screen.findByText("Add your birthday")).toBeTruthy();
    expect(useUserStore.getState().user?.birthday).toBeUndefined();
  });

  test("saves body metrics and shows the new summary", async () => {
    (updateMetrics as jest.Mock).mockResolvedValue(testMetrics);
    renderSettings();
    expect(screen.getByText("Add your body metrics")).toBeTruthy();

    fireEvent.press(screen.getByText("Body Metrics"));
    await act(async () => { fireEvent.press(screen.getByText("Save Test Metrics")); });

    expect((updateMetrics as jest.Mock).mock.calls[0][0]).toEqual(testMetrics);
    expect(useUserStore.getState().user?.metrics).toEqual(testMetrics);
    expect(await screen.findByText(`Female · 5'5" · 140 lbs · 22%`)).toBeTruthy();
  });
});
