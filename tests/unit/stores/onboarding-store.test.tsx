import { Platform } from "react-native";
import { uploadImageAsync } from "@/lib/firestorage";
import { createUserProfile } from "@/services/user-service";
import { useAuthStore } from "@/stores/auth-store";
import { useOnboardingStore } from "@/stores/onboarding-store";
import { usePendingAppLinkStore } from "@/stores/pending-app-link-store";

jest.mock("@/lib/firestorage", () => ({
  uploadImageAsync: jest.fn(),
}));

jest.mock("@/services/user-service", () => ({
  createUserProfile: jest.fn(),
}));

const mockedUploadImageAsync = uploadImageAsync as jest.MockedFunction<typeof uploadImageAsync>;
const mockedCreateUserProfile = createUserProfile as jest.MockedFunction<typeof createUserProfile>;

const initialOnboardingState = {
  username: undefined,
  goal: undefined,
  birthday: undefined,
  metrics: undefined,
  weeklyStandard: undefined,
  avatarUrl: undefined,
  homeTimezone: undefined,
  automaticallyShareMilestones: false,
  milestoneSharingUid: undefined,
  numOfScreens: 12,
  currentScreen: 1,
  isCreatingUser: false,
};

describe("onboarding store", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.replaceProperty(Platform, "OS", "ios");

    useOnboardingStore.setState(initialOnboardingState);
    usePendingAppLinkStore.setState({ pending: null });

    useAuthStore.setState({
      user: {
        uid: "user-123",
        name: "Norman Cade",
        email: "norman@example.com",
      },
      isAuthenticated: true,
      isHydrated: true,
      isSigningIn: false,
      error: null,
    });
  });

  afterEach(() => jest.restoreAllMocks());

  test("setters update store state", () => {
    const store = useOnboardingStore.getState();

    store.setUsername("norman");
    store.setGoal("Cut" as any);
    store.setMetrics(["Weight", "Body Fat %"] as any);
    store.setWeeklyStandard(4 as any);
    store.setAvatarUrl("file://avatar.jpg");
    store.setHomeTimezone("America/New_York");
    store.setAutomaticallyShareMilestones(true);

    const state = useOnboardingStore.getState();

    expect(state.username).toBe("norman");
    expect(state.goal).toBe("Cut");
    expect(state.metrics).toEqual(["Weight", "Body Fat %"]);
    expect(state.weeklyStandard).toBe(4);
    expect(state.avatarUrl).toBe("file://avatar.jpg");
    expect(state.homeTimezone).toBe("America/New_York");
    expect(state.automaticallyShareMilestones).toBe(true);
    expect(state.milestoneSharingUid).toBe("user-123");
  });

  test("nextScreen increments currentScreen", () => {
    useOnboardingStore.getState().nextScreen();
    expect(useOnboardingStore.getState().currentScreen).toBe(2);
  });

  test("hydration does not restore the old eight-step onboarding count", () => {
    const state = useOnboardingStore.getState();
    const hydrated = useOnboardingStore.persist.getOptions().merge!({ numOfScreens: 8, currentScreen: 1 }, state);
    expect(hydrated.numOfScreens).toBe(12);
    expect(hydrated.nextScreen).toBe(state.nextScreen);
  });

  test("nextScreen does not exceed numOfScreens", () => {
    useOnboardingStore.setState({
      ...useOnboardingStore.getState(),
      currentScreen: 12,
    });

    useOnboardingStore.getState().nextScreen();

    expect(useOnboardingStore.getState().currentScreen).toBe(12);
  });

  test("prevScreen decrements currentScreen", () => {
    useOnboardingStore.setState({
      ...useOnboardingStore.getState(),
      currentScreen: 3,
    });

    useOnboardingStore.getState().prevScreen();

    expect(useOnboardingStore.getState().currentScreen).toBe(2);
  });

  test("prevScreen does not go below 0 based on store guard", () => {
    useOnboardingStore.setState({
      ...useOnboardingStore.getState(),
      currentScreen: 0,
    });

    useOnboardingStore.getState().prevScreen();

    expect(useOnboardingStore.getState().currentScreen).toBe(0);
  });

  test("createUserProfile returns early if required fields are missing", async () => {
    const response = await useOnboardingStore.getState().createUserProfile();

    expect(response).toBeUndefined();
    expect(mockedUploadImageAsync).not.toHaveBeenCalled();
    expect(mockedCreateUserProfile).not.toHaveBeenCalled();
  });

  test("createUserProfile submits correct payload without avatar", async () => {
    mockedCreateUserProfile.mockResolvedValue({
      uid: "user-123",
      username: "norman",
      displayName: "Norman Cade",
      goal: "Cut",
      metrics: ["Weight"],
      avatarUrl: "",
      homeTimezone: "America/New_York",
      officialStartWeekId: "2026-W13",
      weeklyTargetDays: 4,
      isPracticeWeek: true,
    } as any);

    useOnboardingStore.setState({
      ...useOnboardingStore.getState(),
      username: "norman",
      goal: "Cut" as any,
      metrics: ["Weight"] as any,
      weeklyStandard: 4 as any,
      homeTimezone: "America/New_York",
      avatarUrl: undefined,
    });

    const response = await useOnboardingStore.getState().createUserProfile();

    expect(mockedUploadImageAsync).not.toHaveBeenCalled();
    expect(mockedCreateUserProfile).toHaveBeenCalledWith({
      automaticallyShareMilestones: false,
      avatarUrl: undefined,
      username: "norman",
      displayName: "Norman Cade",
      goal: "Cut",
      metrics: ["Weight"],
      weeklyTargetDays: 4,
      homeTimezone: "America/New_York",
    });
    expect(response).toBeDefined();
  });

  test("createUserProfile uploads avatar before submitting", async () => {
    mockedUploadImageAsync.mockResolvedValue("https://cdn.example.com/avatar.jpg");
    mockedCreateUserProfile.mockResolvedValue({
      uid: "user-123",
      username: "norman",
      displayName: "Norman Cade",
      goal: "Cut",
      metrics: ["Weight"],
      avatarUrl: "https://cdn.example.com/avatar.jpg",
      homeTimezone: "America/New_York",
      officialStartWeekId: "2026-W13",
      weeklyTargetDays: 4,
      isPracticeWeek: true,
    } as any);

    useOnboardingStore.setState({
      ...useOnboardingStore.getState(),
      username: "norman",
      goal: "Cut" as any,
      metrics: ["Weight"] as any,
      weeklyStandard: 4 as any,
      homeTimezone: "America/New_York",
      avatarUrl: "file://avatar.jpg",
    });

    await useOnboardingStore.getState().createUserProfile();

    expect(mockedUploadImageAsync).toHaveBeenCalledWith(
      "file://avatar.jpg",
      "user-avatars/user-123",
    );

    expect(mockedCreateUserProfile).toHaveBeenCalledWith({
      automaticallyShareMilestones: false,
      avatarUrl: "https://cdn.example.com/avatar.jpg",
      username: "norman",
      displayName: "Norman Cade",
      goal: "Cut",
      metrics: ["Weight"],
      weeklyTargetDays: 4,
      homeTimezone: "America/New_York",
    });
  });

  test("createUserProfile returns early if avatar exists but auth uid is missing", async () => {
    useAuthStore.setState({
      user: {
        uid: "",
        name: "Norman Cade",
        email: "norman@example.com",
      },
      isAuthenticated: true,
      isHydrated: true,
      isSigningIn: false,
      error: null,
    });

    useOnboardingStore.setState({
      ...useOnboardingStore.getState(),
      username: "norman",
      goal: "Cut" as any,
      metrics: ["Weight"] as any,
      weeklyStandard: 4 as any,
      homeTimezone: "America/New_York",
      avatarUrl: "file://avatar.jpg",
    });

    const response = await useOnboardingStore.getState().createUserProfile();

    expect(response).toBeUndefined();
    expect(mockedUploadImageAsync).not.toHaveBeenCalled();
    expect(mockedCreateUserProfile).not.toHaveBeenCalled();
  });

  test("createUserProfile resets store after success", async () => {
    mockedCreateUserProfile.mockResolvedValue({
      uid: "user-123",
      username: "norman",
      displayName: "Norman Cade",
      goal: "Cut",
      metrics: ["Weight"],
      avatarUrl: "",
      homeTimezone: "America/New_York",
      officialStartWeekId: "2026-W13",
      weeklyTargetDays: 4,
      isPracticeWeek: true,
    } as any);

    useOnboardingStore.setState({
      ...useOnboardingStore.getState(),
      username: "norman",
      goal: "Cut" as any,
      metrics: ["Weight"] as any,
      weeklyStandard: 4 as any,
      homeTimezone: "America/New_York",
      avatarUrl: undefined,
      currentScreen: 6,
    });

    await useOnboardingStore.getState().createUserProfile();

    const state = useOnboardingStore.getState();

    expect(state.username).toBeUndefined();
    expect(state.goal).toBeUndefined();
    expect(state.metrics).toBeUndefined();
    expect(state.weeklyStandard).toBeUndefined();
    expect(state.avatarUrl).toBeUndefined();
    expect(state.homeTimezone).toBeUndefined();
    expect(state.currentScreen).toBe(1);
  });

  test("resetState restores initial values", () => {
    useOnboardingStore.setState({
      ...useOnboardingStore.getState(),
      username: "norman",
      goal: "Cut" as any,
      metrics: ["Weight"] as any,
      weeklyStandard: 4 as any,
      avatarUrl: "file://avatar.jpg",
      homeTimezone: "America/New_York",
      currentScreen: 4,
    });

    useOnboardingStore.getState().resetState();

    expect(useOnboardingStore.getState()).toMatchObject(initialOnboardingState);
  });

  test("submits an explicit opt-in and clears it after creating the profile", async () => {
    useOnboardingStore.setState({ username: "norman", goal: "BUILD MUSCLE", weeklyStandard: 4, homeTimezone: "America/New_York" });
    useOnboardingStore.getState().setAutomaticallyShareMilestones(true);
    mockedCreateUserProfile.mockResolvedValue({ uid: "user-123" } as any);
    await useOnboardingStore.getState().createUserProfile();
    expect(mockedCreateUserProfile).toHaveBeenCalledWith(expect.objectContaining({ automaticallyShareMilestones: true }));
    expect(useOnboardingStore.getState().automaticallyShareMilestones).toBe(false);
    expect(useOnboardingStore.getState().milestoneSharingUid).toBeUndefined();
  });

  test("a staged opt-in cannot carry over to another account", async () => {
    useOnboardingStore.setState({ username: "norman", goal: "BUILD MUSCLE", weeklyStandard: 4, homeTimezone: "America/New_York" });
    useOnboardingStore.getState().setAutomaticallyShareMilestones(true);
    useAuthStore.setState({ user: { uid: "other", name: "Other", email: "other@example.com" } });
    mockedCreateUserProfile.mockResolvedValue({ uid: "other" } as any);
    await useOnboardingStore.getState().createUserProfile();
    expect(mockedCreateUserProfile).toHaveBeenCalledWith(expect.objectContaining({ automaticallyShareMilestones: false }));
  });

  test("profile failure preserves the choice for retry but reset clears it", async () => {
    useOnboardingStore.setState({ username: "norman", goal: "BUILD MUSCLE", weeklyStandard: 4, homeTimezone: "America/New_York" });
    useOnboardingStore.getState().setAutomaticallyShareMilestones(true);
    mockedCreateUserProfile.mockRejectedValueOnce(new Error("offline"));
    await expect(useOnboardingStore.getState().createUserProfile()).rejects.toThrow("offline");
    expect(useOnboardingStore.getState().automaticallyShareMilestones).toBe(true);
    useOnboardingStore.getState().resetState();
    expect(useOnboardingStore.getState().automaticallyShareMilestones).toBe(false);
  });

  test.each([["a chosen", "1995-06-14"], ["no", undefined]])("submits %s birthday and clears it afterward", async (_, birthday) => {
    useOnboardingStore.setState({ username: "norman", goal: "BUILD MUSCLE", weeklyStandard: 4, homeTimezone: "America/New_York" });
    useOnboardingStore.getState().setBirthday(birthday);
    mockedCreateUserProfile.mockResolvedValue({ uid: "user-123" } as any);
    await useOnboardingStore.getState().createUserProfile();
    const request = mockedCreateUserProfile.mock.calls[0][0];
    expect(request.birthday).toBe(birthday);
    expect("birthday" in request).toBe(birthday !== undefined);
    expect(useOnboardingStore.getState().birthday).toBeUndefined();
  });

  test.each([
    ["an invite received before sign-in", null, "inviter-1"],
    ["an invite claimed by this account", "user-123", "inviter-1"],
    ["an invite claimed by another account", "someone-else", undefined],
  ])("sends invitedByUid for %s", async (_label, ownerUid, expected) => {
    usePendingAppLinkStore.setState({
      pending: { destination: { type: "friend-invitation", uid: "inviter-1" }, ownerUid, receivedAt: 1 },
    });
    useOnboardingStore.setState({ username: "norman", goal: "BUILD MUSCLE", weeklyStandard: 4, homeTimezone: "America/New_York" });
    mockedCreateUserProfile.mockResolvedValue({ uid: "user-123" } as any);

    await useOnboardingStore.getState().createUserProfile();

    expect(mockedCreateUserProfile.mock.calls[0][0].invitedByUid).toBe(expected);
    // Find Friends still needs the link after onboarding.
    expect(usePendingAppLinkStore.getState().pending).not.toBeNull();
  });

  test("does not send invitedByUid for a shared workout link", async () => {
    usePendingAppLinkStore.setState({
      pending: { destination: { type: "shared-workout", sessionId: "session-1" }, ownerUid: null, receivedAt: 1 },
    });
    useOnboardingStore.setState({ username: "norman", goal: "BUILD MUSCLE", weeklyStandard: 4, homeTimezone: "America/New_York" });
    mockedCreateUserProfile.mockResolvedValue({ uid: "user-123" } as any);

    await useOnboardingStore.getState().createUserProfile();

    expect("invitedByUid" in mockedCreateUserProfile.mock.calls[0][0]).toBe(false);
  });

  test("createUserProfile rethrows service errors", async () => {
    mockedCreateUserProfile.mockRejectedValue(new Error("Profile creation failed"));

    useOnboardingStore.setState({
      ...useOnboardingStore.getState(),
      username: "norman",
      goal: "Cut" as any,
      metrics: ["Weight"] as any,
      weeklyStandard: 4 as any,
      homeTimezone: "America/New_York",
    });

    await expect(useOnboardingStore.getState().createUserProfile()).rejects.toThrow(
      "Profile creation failed",
    );
  });
});


test.each([["ios", 12], ["android", 12], ["web", 11]] as const)("%s uses %s steps after reset and hydration", (platform, expected) => {
  jest.replaceProperty(Platform, "OS", platform);
  useOnboardingStore.getState().resetState();
  expect(useOnboardingStore.getState().numOfScreens).toBe(expected);
  const state = useOnboardingStore.getState();
  const hydrated = useOnboardingStore.persist.getOptions().merge!({ numOfScreens: 8 }, state);
  expect(hydrated.numOfScreens).toBe(expected);
  jest.restoreAllMocks();
});
