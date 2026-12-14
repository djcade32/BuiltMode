import { createRemoteJWKSet, errors, jwtVerify, JWTVerifyGetKey } from "jose";
import { defineString } from "firebase-functions/params";
import { auth } from "../lib/firebaseAdmin.js";

/** The WorkOS sign-in server, such as https://example.authkit.app (no trailing slash). */
export const authkitUrl = defineString("AUTHKIT_URL");
/** The public address AI assistants connect to. Tokens are only valid for this address. */
export const mcpUrl = defineString("MCP_URL", { default: "https://connect.getbuiltmode.com/mcp" });

let workosKeys: JWTVerifyGetKey | undefined;

/** WorkOS's public signing keys. Kept between requests so they are not downloaded every time. */
function getWorkosKeys(): JWTVerifyGetKey {
  workosKeys ??= createRemoteJWKSet(new URL(`${authkitUrl.value()}/oauth2/jwks`));
  return workosKeys;
}

/** Returns the BuiltMode user ID for a valid access token, or null when the caller must sign in again. */
export async function getUidFromToken(
  authorization: string | undefined,
  keys: JWTVerifyGetKey = getWorkosKeys(),
): Promise<string | null> {
  const token = authorization?.match(/^Bearer (.+)$/i)?.[1];
  if (!token) return null;

  try {
    const { payload } = await jwtVerify(token, keys, {
      issuer: authkitUrl.value(),
      audience: mcpUrl.value(),
      algorithms: ["RS256"],
      requiredClaims: ["sub", "exp"],
    });
    // WorkOS signs agent tokens with the same keys, but they do not represent a user.
    if (!payload.sub || payload.sub_profile === "ai_agent") return null;

    // The token outlives changes to the account, so check that the account can still be used.
    const user = await auth.getUser(payload.sub);
    return user.disabled ? null : user.uid;
  } catch (error) {
    if (isRejectedToken(error)) return null;
    throw error;
  }
}

/** Separates bad tokens from outages, so an outage does not ask the user to reconnect. */
function isRejectedToken(error: unknown): boolean {
  if ((error as { code?: string }).code === "auth/user-not-found") return true;
  return error instanceof errors.JWTExpired ||
    error instanceof errors.JWTClaimValidationFailed ||
    error instanceof errors.JWTInvalid ||
    error instanceof errors.JWSInvalid ||
    error instanceof errors.JWSSignatureVerificationFailed ||
    error instanceof errors.JOSEAlgNotAllowed ||
    error instanceof errors.JOSENotSupported ||
    error instanceof errors.JWKSNoMatchingKey;
}
