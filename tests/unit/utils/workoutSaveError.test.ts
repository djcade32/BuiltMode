import { getSaveErrorMessage, getTemplateSaveErrorMessage, isRetryableSaveError } from "@/lib/utils/workoutSaveError";

const functionsError = (code: string, message: string) => Object.assign(new Error(message), { code: `functions/${code}` });

test.each(["internal", "unavailable", "deadline-exceeded", "unauthenticated"])("%s is retried", (code) => {
  expect(isRetryableSaveError(functionsError(code, code))).toBe(true);
});

test.each([
  functionsError("invalid-argument", "Invalid complete workout payload."),
  functionsError("failed-precondition", "This training week has already ended."),
  new Error("Please check these workout fields"),
  null,
])("an error that would fail again is not retried", (error) => {
  expect(isRetryableSaveError(error)).toBe(false);
});

test("shows messages written for users and hides technical ones", () => {
  expect(getSaveErrorMessage(functionsError("failed-precondition", "This training week has already ended.")))
    .toBe("This training week has already ended.");
  expect(getSaveErrorMessage(new Error("Please check these workout fields"))).toBe("Please check these workout fields");
  expect(getSaveErrorMessage(functionsError("invalid-argument", "Invalid complete workout payload.")))
    .toMatch(/^Something went wrong while saving/);
  expect(getSaveErrorMessage(null)).toMatch(/^Something went wrong while saving/);
});

test.each([
  [functionsError("internal", "internal"), "Please check your connection and try again."],
  [functionsError("unavailable", "unavailable"), "Please check your connection and try again."],
  [functionsError("unauthenticated", "User must be signed in."), "We couldn't confirm your sign-in. Check your connection, or sign out and back in."],
  [functionsError("failed-precondition", "This template has changed or been deleted. Please save again."), "This template has changed or been deleted. Please save again."],
  [functionsError("invalid-argument", "Invalid save as template payload."), "Something went wrong while saving your template. Please try again."],
  [new TypeError("undefined is not a function"), "Something went wrong while saving your template. Please try again."],
  [undefined, "Something went wrong while saving your template. Please try again."],
])("explains why a template wasn't saved (%s)", (error, message) => {
  expect(getTemplateSaveErrorMessage(error)).toBe(message);
});
