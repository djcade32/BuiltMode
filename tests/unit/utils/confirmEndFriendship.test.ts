import { buildEndFriendshipDialog, confirmEndFriendship } from "@/lib/crews/confirmEndFriendship";
import { getSharedCrews } from "@/services/crew-service";
import type { SharedCrew } from "@builtmode/shared";
import { Alert } from "react-native";

jest.mock("@/services/crew-service", () => ({ getSharedCrews: jest.fn() }));

const crew = (name: string, overrides: Partial<SharedCrew> = {}): SharedCrew => ({
  crewId: name.toLowerCase().replace(/\s+/g, "-"),
  name,
  isOwner: false,
  nextOwnerDisplayName: null,
  ...overrides,
});

describe("buildEndFriendshipDialog", () => {
  it("uses the usual message when no crews are shared", () => {
    const dialog = buildEndFriendshipDialog("unfriend", "Dante Jones", []);
    expect(dialog).toEqual({
      title: "Unfriend Dante?",
      message: "You'll lose access to each other's profile and progress.",
      confirmLabel: "Unfriend",
    });
  });

  it("names a single shared crew", () => {
    const { message } = buildEndFriendshipDialog("unfriend", "Dante Jones", [crew("The Iron Crew")]);
    expect(message).toContain("You're both in The Iron Crew. Unfriending removes you from it.");
  });

  it("lists several shared crews in one sentence", () => {
    const { message } = buildEndFriendshipDialog("block", "Dante Jones", [crew("Iron"), crew("Work Crew"), crew("College")]);
    expect(message).toContain("You're both in 3 crews: Iron, Work Crew and College. Blocking removes you from them.");
  });

  it("says who takes over each crew the user owns", () => {
    const { message } = buildEndFriendshipDialog("unfriend", "Dante Jones", [
      crew("Iron", { isOwner: true, nextOwnerDisplayName: "Marcus Williams" }),
      crew("Work Crew"),
    ]);
    expect(message).toContain("You own Iron, so Marcus Williams will become its owner.");
    expect(message).not.toContain("You own Work Crew");
  });

  it("keeps the block wording and button", () => {
    const dialog = buildEndFriendshipDialog("block", "Dante Jones", []);
    expect(dialog.title).toBe("Block this user?");
    expect(dialog.confirmLabel).toBe("Block User");
  });
});

describe("confirmEndFriendship", () => {
  beforeEach(() => jest.spyOn(Alert, "alert").mockImplementation(() => {}));
  afterEach(() => jest.restoreAllMocks());

  it("still asks with the usual message if shared crews can't be loaded", async () => {
    jest.spyOn(console, "warn").mockImplementation(() => {});
    jest.mocked(getSharedCrews).mockRejectedValue(new Error("offline"));
    const onConfirm = jest.fn();
    await confirmEndFriendship({ action: "unfriend", otherUid: "dante", otherName: "Dante Jones", onConfirm });

    const [title, message, buttons] = jest.mocked(Alert.alert).mock.calls[0];
    expect(title).toBe("Unfriend Dante?");
    expect(message).toBe("You'll lose access to each other's profile and progress.");
    buttons?.[1].onPress?.();
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it("does nothing until the user confirms", async () => {
    jest.mocked(getSharedCrews).mockResolvedValue([crew("Iron")]);
    const onConfirm = jest.fn();
    await confirmEndFriendship({ action: "block", otherUid: "dante", otherName: "Dante Jones", onConfirm });
    expect(onConfirm).not.toHaveBeenCalled();
    expect(jest.mocked(Alert.alert).mock.calls[0][1]).toContain("You're both in Iron.");
  });
});
