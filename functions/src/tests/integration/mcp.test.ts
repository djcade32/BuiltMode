/// <reference types="jest" />
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import express from "express";
import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { Server } from "node:http";
import { AddressInfo } from "node:net";
import { handleCompleteAiConnection, handleMcpRequest } from "../../functions/mcp.js";
import { auth, db } from "../../lib/firebaseAdmin.js";

const UID = "mcp-test-user";
const EMAIL = "mcp@example.test";

// Runs the real endpoint on a local server, which also stands in for WorkOS's signing keys.
let httpServer: Server;
let baseUrl: string;
let token: string;

const clearTestData = async () => {
  const templates = await db.collection("templates").where("uid", "==", UID).get();
  await Promise.all(templates.docs.map((doc) => doc.ref.delete()));
  await db.recursiveDelete(db.doc(`users/${UID}`));
  await db.doc(`aiConnections/${UID}`).delete();
  await db.doc(`accountDeletions/${UID}`).delete();
};

beforeAll(async () => {
  const { publicKey, privateKey } = await generateKeyPair("RS256");
  const jwk = { ...await exportJWK(publicKey), kid: "key-1", alg: "RS256" };

  const app = express();
  app.get("/oauth2/jwks", (_req, res) => void res.json({ keys: [jwk] }));
  app.use(express.json(), (req, res) => void handleMcpRequest(req as never, res));
  await new Promise<void>((resolve) => { httpServer = app.listen(0, "127.0.0.1", () => resolve()); });

  baseUrl = `http://127.0.0.1:${(httpServer.address() as AddressInfo).port}`;
  process.env.AUTHKIT_URL = baseUrl;
  process.env.MCP_URL = `${baseUrl}/mcp`;
  process.env.WORKOS_API_KEY = "test-key";
  token = await new SignJWT({ sub: UID })
    .setProtectedHeader({ alg: "RS256", kid: "key-1" })
    .setIssuer(baseUrl).setAudience(`${baseUrl}/mcp`).setExpirationTime("5m")
    .sign(privateKey);
});

beforeEach(async () => {
  await clearTestData();
  await db.doc(`users/${UID}`).set({ uid: UID });
  jest.spyOn(auth, "getUser").mockResolvedValue({ uid: UID, disabled: false } as never);
});
afterEach(() => jest.restoreAllMocks());
afterAll(async () => {
  await clearTestData();
  await new Promise((resolve) => httpServer.close(resolve));
});

describe("MCP endpoint", () => {
  const connect = async () => {
    const client = new Client({ name: "test", version: "1.0.0" });
    await client.connect(new StreamableHTTPClientTransport(new URL(`${baseUrl}/mcp`), {
      requestInit: { headers: { Authorization: `Bearer ${token}` } },
    }));
    return client;
  };
  const callTool = async (name: string, args: Record<string, unknown>) => {
    const client = await connect();
    const result = await client.callTool({ name, arguments: args }) as CallToolResult;
    await client.close();
    return { isError: result.isError, text: (result.content[0] as { text: string }).text };
  };

  it("tells signed-out AI assistants where to sign in", async () => {
    const response = await fetch(`${baseUrl}/mcp`, { method: "POST" });
    expect(response.status).toBe(401);

    const metadataUrl = response.headers.get("www-authenticate")!.match(/resource_metadata="(.+)"/)![1];
    const metadata = await (await fetch(metadataUrl)).json();
    expect(metadata).toMatchObject({ resource: `${baseUrl}/mcp`, authorization_servers: [baseUrl] });
  });

  it("describes every tool and whether they change data", async () => {
    const client = await connect();
    const { tools } = await client.listTools();
    await client.close();

    expect(tools.map(({ name, annotations }) => [name, annotations?.title, annotations?.readOnlyHint])).toEqual([
      ["search_exercises", "Search exercises", true],
      ["create_workout_template", "Create workout template", false],
      ["list_workouts", "List recent workouts", true],
      ["get_exercise_progress", "Get exercise progress", true],
      ["get_weekly_progress", "Get weekly progress", true],
      ["list_workout_templates", "List workout templates", true],
      ["edit_workout_template", "Edit workout template", false],
    ]);
    // Assistants use this to decide when to ask the user before overwriting something.
    expect(tools.filter(({ annotations }) => annotations?.destructiveHint).map(({ name }) => name))
      .toEqual(["edit_workout_template"]);
    expect(tools[1].inputSchema.required).toEqual(["name", "workoutType", "exercises"]);
  });

  it("finds an exercise and saves a template for the token's user", async () => {
    const search = await callTool("search_exercises", { query: "bench press" });
    const { exerciseId } = JSON.parse(search.text).exercises[0];

    const created = await callTool("create_workout_template", {
      name: "Push Day", workoutType: "strength", exercises: [{ exerciseId, sets: [{ reps: 8 }] }],
    });

    expect(created.isError).toBeFalsy();
    const templates = await db.collection("templates").where("uid", "==", UID).get();
    expect(templates.docs.map((doc) => doc.get("name"))).toEqual(["Push Day"]);
  });

  it("reads training only after the user allows it", async () => {
    const blocked = await callTool("list_workout_templates", {});
    expect(blocked.isError).toBe(true);
    expect(blocked.text).toContain("has not allowed");

    await db.doc(`aiConnections/${UID}`).set({ uid: UID, canReadTraining: true });
    const allowed = await callTool("list_workout_templates", {});
    expect(allowed.isError).toBeFalsy();
    expect(JSON.parse(allowed.text)).toEqual({ templates: [] });
  });

  it("edits a template using the IDs from the template list", async () => {
    await db.doc(`aiConnections/${UID}`).set({ uid: UID, canReadTraining: true, canEditTemplates: true });
    await callTool("create_workout_template", {
      name: "Push Day", workoutType: "strength", exercises: [{ exerciseId: "bench-press", sets: [{ reps: 8 }] }],
    });
    const { templates: [{ templateId, lastSavedAt, exercises }] } = JSON.parse((await callTool("list_workout_templates", {})).text);

    const edited = await callTool("edit_workout_template", {
      templateId, lastSavedAt,
      exercises: [{ templateExerciseId: exercises[0].templateExerciseId }, { exerciseId: "lat-pulldown", sets: [{ reps: 10 }] }],
    });

    expect(edited.isError).toBeFalsy();
    expect(JSON.parse(edited.text).template.exercises.map(({ name }: { name: string }) => name))
      .toEqual(["Bench Press", "Lat Pulldown"]);
  });

  it("returns mistakes as messages the AI assistant can correct", async () => {
    const result = await callTool("create_workout_template", {
      name: "Push Day", workoutType: "strength", exercises: [{ exerciseId: "made-up", sets: [{ reps: 8 }] }],
    });
    expect(result.isError).toBe(true);
    expect(result.text).toContain("Unknown exerciseId");
  });
});

describe("handleCompleteAiConnection", () => {
  const request = (signedInSecondsAgo = 0, choices = {}) => ({
    auth: { uid: UID, token: { email: EMAIL, auth_time: Date.now() / 1000 - signedInSecondsAgo } },
    data: { externalAuthId: "login-1", uid: "someone-else", ...choices },
  }) as never;
  const mockWorkos = (status: number, body: object) =>
    jest.spyOn(global, "fetch").mockResolvedValue(new Response(JSON.stringify(body), { status }));

  it("connects only the signed-in user", async () => {
    const workos = mockWorkos(200, { redirect_uri: "https://signin.example.test/continue" });

    await expect(handleCompleteAiConnection(request())).resolves.toEqual({
      redirectUrl: "https://signin.example.test/continue",
    });
    expect(JSON.parse(workos.mock.calls[0][1]!.body as string)).toEqual({
      external_auth_id: "login-1", user: { id: UID, email: EMAIL },
    });
  });

  it("saves the latest choices, which are off unless the user ticks them", async () => {
    jest.spyOn(global, "fetch").mockImplementation(async () =>
      new Response(JSON.stringify({ redirect_uri: "https://signin.example.test/continue" })));
    const getChoices = async () => (await db.doc(`aiConnections/${UID}`).get()).data();

    await handleCompleteAiConnection(request(0, { canReadTraining: true, canEditTemplates: true }));
    expect(await getChoices()).toEqual({ uid: UID, canReadTraining: true, canEditTemplates: true });
    await handleCompleteAiConnection(request());
    expect(await getChoices()).toEqual({ uid: UID, canReadTraining: false, canEditTemplates: false });
  });

  it("requires a recent sign-in, a finished profile and an active account", async () => {
    const workos = mockWorkos(200, {});

    await expect(handleCompleteAiConnection({ data: {} } as never)).rejects.toMatchObject({ code: "unauthenticated" });
    await expect(handleCompleteAiConnection(request(301))).rejects.toMatchObject({ code: "failed-precondition" });
    await db.doc(`accountDeletions/${UID}`).set({ status: "pending" });
    await expect(handleCompleteAiConnection(request())).rejects.toMatchObject({ code: "failed-precondition" });
    await db.doc(`accountDeletions/${UID}`).delete();
    await db.doc(`users/${UID}`).delete();
    await expect(handleCompleteAiConnection(request())).rejects.toMatchObject({ code: "failed-precondition" });
    expect(workos).not.toHaveBeenCalled();
  });

  it("explains an expired link and hides other WorkOS errors", async () => {
    mockWorkos(404, {});
    await expect(handleCompleteAiConnection(request())).rejects.toThrow("This link has expired");
    mockWorkos(500, { message: "private details" });
    await expect(handleCompleteAiConnection(request())).rejects.toThrow("Could not connect your AI assistant");
  });
});
