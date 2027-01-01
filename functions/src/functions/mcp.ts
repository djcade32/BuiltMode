import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { logger } from "firebase-functions";
import { CallableRequest, HttpsError, onCall, onRequest, Request } from "firebase-functions/v2/https";
import { z } from "zod";
import { db } from "../lib/firebaseAdmin.js";
import { authkitUrl, getUidFromToken, mcpUrl } from "../mcp/auth.js";
import { createMcpServer } from "../mcp/server.js";
import { assertAccountActive } from "../services/accountDeletionGuard.js";
import { completeWorkosLogin, workosApiKey } from "../services/workosService.js";
import { saveAiPermissions } from "./aiTraining.js";

type Response = Parameters<Parameters<typeof onRequest>[0]>[1];

const METADATA_PATH = "/.well-known/oauth-protected-resource";
const MAX_SIGN_IN_AGE_SECONDS = 5 * 60;

const completeAiConnectionRequestSchema = z.object({
  externalAuthId: z.string().min(1).max(200),
  // Missing from login pages loaded before these choices existed.
  canReadTraining: z.boolean().default(false),
  canEditTemplates: z.boolean().default(false),
});

/** The public endpoint AI assistants connect to. */
export async function handleMcpRequest(req: Request, res: Response): Promise<void> {
  if (req.path.startsWith(METADATA_PATH)) {
    // Tells AI assistants where users sign in.
    res.json({
      resource: mcpUrl.value(),
      authorization_servers: [authkitUrl.value()],
      bearer_methods_supported: ["header"],
    });
    return;
  }

  res.set("Cache-Control", "no-store");
  const uid = await getUidFromToken(req.get("authorization"));
  if (!uid) {
    const metadataUrl = new URL(`${METADATA_PATH}/mcp`, mcpUrl.value());
    res.set("WWW-Authenticate", `Bearer error="invalid_token", resource_metadata="${metadataUrl}"`);
    res.status(401).json({ error: "Sign in to BuiltMode to continue." });
    return;
  }

  // Each request stands alone, so there is no session to open with GET or close with DELETE.
  if (req.method !== "POST") {
    res.set("Allow", "POST").status(405).json({ error: "Use POST." });
    return;
  }

  const server = createMcpServer(uid);
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  res.on("close", () => void server.close());
  await server.connect(transport);
  await transport.handleRequest(req, res, req.body);
}

/** Connects the signed-in user to the AI assistant that opened the login page. */
export async function handleCompleteAiConnection({ auth, data }: Pick<CallableRequest, "auth" | "data">) {
  if (!auth) throw new HttpsError("unauthenticated", "Sign in to connect your AI assistant.");
  const parsed = completeAiConnectionRequestSchema.safeParse(data);
  if (!parsed.success) throw new HttpsError("invalid-argument", "Start again from your AI assistant.");

  // Connecting gives lasting access, so an old session is not enough.
  const signInAge = Date.now() / 1000 - Number(auth.token.auth_time);
  if (!(signInAge <= MAX_SIGN_IN_AGE_SECONDS)) {
    throw new HttpsError("failed-precondition", "Sign in again to connect your AI assistant.");
  }

  const { uid, token: { email } } = auth;
  await assertAccountActive(uid);
  const profile = await db.doc(`users/${uid}`).get();
  if (!profile.exists || !email) {
    throw new HttpsError("failed-precondition", "Finish setting up your account in the BuiltMode app first.");
  }

  try {
    const redirectUrl = await completeWorkosLogin(parsed.data.externalAuthId, { id: uid, email });
    await saveAiPermissions(uid, parsed.data);
    return { redirectUrl };
  } catch (error) {
    if (error instanceof HttpsError) throw error;
    logger.error("AI assistant connection failed", { uid, error });
    throw new HttpsError("internal", "Could not connect your AI assistant. Try again.");
  }
}

export const mcp = onRequest({ region: "us-central1", invoker: "public" }, handleMcpRequest);

export const completeAiConnection = onCall(
  { region: "us-central1", secrets: [workosApiKey] },
  handleCompleteAiConnection,
);
