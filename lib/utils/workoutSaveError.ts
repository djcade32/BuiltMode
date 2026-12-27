/** Codes that mean the save never got a clear answer, so sending it again can work. */
const RETRYABLE_CODES = new Set([
  // Firebase uses "internal" when the request never got a proper response, such as with no signal.
  "functions/internal",
  "functions/unavailable",
  "functions/deadline-exceeded",
  "functions/aborted",
  "functions/cancelled",
  "functions/resource-exhausted",
  "functions/unknown",
  // A long workout can outlast the sign-in token, which can't refresh without a connection.
  "functions/unauthenticated",
]);

/** Codes whose message was written for the user by our Cloud Functions. */
const READABLE_CODES = new Set(["functions/failed-precondition", "functions/already-exists"]);

const FALLBACK_MESSAGE = "Something went wrong while saving. Your workout is still on this phone. Please try again.";

const getFunctionsCode = (error: unknown): string | null => {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === "string" && code.startsWith("functions/") ? code : null;
};

/** Whether the same workout should be sent again. Safe because the server counts each workout once. */
export function isRetryableSaveError(error: unknown): boolean {
  const code = getFunctionsCode(error);
  return code !== null && RETRYABLE_CODES.has(code);
}

/** What to tell the user when retrying the same workout won't help. Never a raw code like "internal". */
export function getSaveErrorMessage(error: unknown): string {
  const code = getFunctionsCode(error);
  if (code && !READABLE_CODES.has(code)) return FALLBACK_MESSAGE;
  return error instanceof Error && error.message ? error.message : FALLBACK_MESSAGE;
}

/** What to tell the user when a template wasn't saved. */
export function getTemplateSaveErrorMessage(error: unknown): string {
  const code = getFunctionsCode(error);
  if (code === "functions/unauthenticated") {
    return "We couldn't confirm your sign-in. Check your connection, or sign out and back in.";
  }
  if (isRetryableSaveError(error)) return "Please check your connection and try again.";
  if (code && READABLE_CODES.has(code) && error instanceof Error && error.message) return error.message;
  return "Something went wrong while saving your template. Please try again.";
}
