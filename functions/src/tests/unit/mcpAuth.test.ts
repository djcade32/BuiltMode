/// <reference types="jest" />
import { createLocalJWKSet, exportJWK, generateKeyPair, JWTPayload, JWTVerifyGetKey, SignJWT } from "jose";
import { auth } from "../../lib/firebaseAdmin.js";
import { getUidFromToken } from "../../mcp/auth.js";

jest.mock("../../lib/firebaseAdmin.js", () => ({ auth: { getUser: jest.fn() } }));

const AUTHKIT_URL = "https://signin.example.test";
const MCP_URL = "https://connect.example.test/mcp";

type TokenOptions = { issuer?: string; audience?: string; expires?: string; claims?: JWTPayload };

describe("getUidFromToken", () => {
  let trustedKey: CryptoKey;
  let unknownKey: CryptoKey;
  let keys: JWTVerifyGetKey;

  const createToken = (options: TokenOptions = {}, key = trustedKey) =>
    new SignJWT({ sub: "alice", ...options.claims })
      .setProtectedHeader({ alg: "RS256", kid: "key-1" })
      .setIssuer(options.issuer ?? AUTHKIT_URL)
      .setAudience(options.audience ?? MCP_URL)
      .setExpirationTime(options.expires ?? "5m")
      .sign(key);
  const check = async (token: string) => getUidFromToken(`Bearer ${token}`, keys);

  beforeAll(async () => {
    process.env.AUTHKIT_URL = AUTHKIT_URL;
    process.env.MCP_URL = MCP_URL;
    const trusted = await generateKeyPair("RS256");
    trustedKey = trusted.privateKey;
    unknownKey = (await generateKeyPair("RS256")).privateKey;
    keys = createLocalJWKSet({ keys: [{ ...await exportJWK(trusted.publicKey), kid: "key-1", alg: "RS256" }] });
  });
  beforeEach(() => {
    (auth.getUser as jest.Mock).mockImplementation(async (uid: string) => ({ uid, disabled: false }));
  });

  it("returns the user of a valid token", async () => {
    await expect(check(await createToken())).resolves.toBe("alice");
  });

  it.each([
    ["expired", { expires: "-1m" }],
    ["from another sign-in server", { issuer: "https://other.example.test" }],
    ["meant for another app", { audience: "https://other.example.test/mcp" }],
    ["issued to an agent instead of a user", { claims: { sub_profile: "ai_agent" } }],
    ["missing its user", { claims: { sub: undefined } }],
  ])("rejects a token that is %s", async (_reason, options) => {
    await expect(check(await createToken(options))).resolves.toBeNull();
    expect(auth.getUser).not.toHaveBeenCalled();
  });

  it("rejects forged, unsigned and unreadable tokens", async () => {
    const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
    const unsigned = `${encode({ alg: "none" })}.${encode({ sub: "alice", iss: AUTHKIT_URL, aud: MCP_URL })}.`;

    await expect(check(await createToken({}, unknownKey))).resolves.toBeNull();
    await expect(check(unsigned)).resolves.toBeNull();
    await expect(check("not-a-token")).resolves.toBeNull();
    await expect(getUidFromToken(undefined, keys)).resolves.toBeNull();
    expect(auth.getUser).not.toHaveBeenCalled();
  });

  it("rejects disabled and deleted accounts", async () => {
    (auth.getUser as jest.Mock).mockResolvedValueOnce({ uid: "alice", disabled: true });
    await expect(check(await createToken())).resolves.toBeNull();
    (auth.getUser as jest.Mock).mockRejectedValueOnce({ code: "auth/user-not-found" });
    await expect(check(await createToken())).resolves.toBeNull();
  });

  it("reports an outage instead of asking the user to sign in again", async () => {
    const outage = new Error("Service unavailable");
    (auth.getUser as jest.Mock).mockRejectedValueOnce(outage);
    await expect(check(await createToken())).rejects.toBe(outage);
  });
});
