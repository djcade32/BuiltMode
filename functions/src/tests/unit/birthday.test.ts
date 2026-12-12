/// <reference types="jest" />
import { CreateUserProfileRequest, createUserProfileRequestSchema } from "@builtmode/shared/schemas/user";
import { FieldValue } from "firebase-admin/firestore";
import { handleCreateUserProfile, handleUpdateBirthday } from "../../functions/user.js";
import { db } from "../../lib/firebaseAdmin.js";

jest.mock("../../lib/firebaseAdmin.js", () => ({ db: { doc: jest.fn(), collection: jest.fn(), runTransaction: jest.fn() } }));

const request: CreateUserProfileRequest = {
  username: "norman", goal: "BUILD MUSCLE", displayName: "Norman", homeTimezone: "America/New_York", weeklyTargetDays: 4,
};
const accepts = (birthday: unknown) => createUserProfileRequestSchema.safeParse({ ...request, birthday }).success;

afterEach(() => jest.useRealTimers());

test("birthday is optional and must be a real date of someone 13 or older", () => {
  jest.useFakeTimers({ now: new Date("2026-12-12T17:00:00Z") });
  expect(accepts(undefined)).toBe(true);
  expect(accepts("1995-06-14")).toBe(true);
  expect(accepts("1995-02-30")).toBe(false);
  expect(accepts("2013-12-20")).toBe(false);
  expect(accepts("2030-01-01")).toBe(false);
  expect(accepts(null)).toBe(false);
});

test("accepts a 13th birthday that has started only in the earliest timezones", () => {
  // Already Dec 13 in Kiritimati (UTC+14).
  jest.useFakeTimers({ now: new Date("2026-12-12T10:30:00Z") });
  expect(accepts("2013-12-13")).toBe(true);
  expect(accepts("2013-12-14")).toBe(false);
});

test.each(["1995-06-14", undefined])("saves birthday %s only on the private user document", async (birthday) => {
  const saved: Record<string, any> = {};
  const save = (path: string, data: object) => { saved[path] = data; };
  (db.doc as jest.Mock).mockImplementation((path) => path);
  (db.collection as jest.Mock).mockImplementation((name) => ({ doc: (id: string) => `${name}/${id}` }));
  (db.runTransaction as jest.Mock).mockImplementation((callback) =>
    callback({ get: async () => ({ exists: false }), set: save, create: save }));

  await handleCreateUserProfile("u1", { ...request, ...(birthday && { birthday }) });
  expect(saved["users/u1"].username).toBe("norman");
  expect(saved["users/u1"].birthday).toBe(birthday);
  expect("birthday" in saved["users/u1"]).toBe(birthday !== undefined);
  const { "users/u1": _user, ...otherDocuments } = saved;
  expect(JSON.stringify(otherDocuments)).not.toContain("birthday");
});

describe("changing a birthday", () => {
  const update = jest.fn();
  const mockProfile = (profileExists: boolean) => {
    update.mockClear();
    (db.doc as jest.Mock).mockImplementation((path) => path);
    (db.collection as jest.Mock).mockImplementation((name) => ({ doc: (id: string) => `${name}/${id}` }));
    (db.runTransaction as jest.Mock).mockImplementation((callback) =>
      callback({ get: async (path: string) => ({ exists: profileExists && path === "users/u1" }), update }));
  };

  test("saves a new date", async () => {
    mockProfile(true);
    await expect(handleUpdateBirthday("u1", { birthday: "1995-06-14" })).resolves.toEqual({ birthday: "1995-06-14" });
    expect(update).toHaveBeenCalledWith("users/u1", expect.objectContaining({ birthday: "1995-06-14" }));
  });

  test("null removes the saved date", async () => {
    mockProfile(true);
    await expect(handleUpdateBirthday("u1", { birthday: null })).resolves.toEqual({ birthday: null });
    expect(update.mock.calls[0][1].birthday.isEqual(FieldValue.delete())).toBe(true);
  });

  test("refuses signed-out users, invalid or underage dates, and missing profiles", async () => {
    mockProfile(true);
    await expect(handleUpdateBirthday(undefined, { birthday: null })).rejects.toMatchObject({ code: "unauthenticated" });
    for (const input of [undefined, {}, { birthday: "1995-02-30" }, { birthday: new Date().toISOString().slice(0, 10) }]) {
      await expect(handleUpdateBirthday("u1", input)).rejects.toMatchObject({ code: "invalid-argument" });
    }
    mockProfile(false);
    await expect(handleUpdateBirthday("u1", { birthday: "1995-06-14" })).rejects.toMatchObject({ code: "not-found" });
    expect(update).not.toHaveBeenCalled();
  });
});
