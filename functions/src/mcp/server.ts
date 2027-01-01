import { createAiTemplateRequestSchema, editAiTemplateRequestSchema, searchExercisesRequestSchema } from "@builtmode/shared/schemas/aiTemplate";
import {
  getExerciseProgressRequestSchema,
  getWeeklyProgressRequestSchema,
  listTemplatesRequestSchema,
  listWorkoutsRequestSchema,
} from "@builtmode/shared/schemas/aiTraining";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { logger } from "firebase-functions";
import { HttpsError } from "firebase-functions/v2/https";
import { createAiTemplate, editAiTemplate, searchExercises } from "../functions/aiTemplate.js";
import { getExerciseProgress, getWeeklyProgress, listTemplates, listWorkouts } from "../functions/aiTraining.js";

/** Creates the tools an AI assistant can use on behalf of one signed-in user. */
export function createMcpServer(uid: string): McpServer {
  const server = new McpServer(
    { name: "builtmode", title: "BuiltMode", version: "1.2.0" },
    {
      instructions: "BuiltMode is a workout tracker. To save a workout, find each exercise with search_exercises, " +
        "then call create_workout_template once with the returned exerciseIds. " +
        "To change a saved template, read it with list_workout_templates, then call edit_workout_template. " +
        "Reading training and editing templates each work only if the user allowed it when they connected.",
    },
  );

  server.registerTool("search_exercises", {
    title: "Search exercises",
    description: "Finds BuiltMode exercises by name, including the user's own custom exercises. " +
      "Use it to get the exerciseId of every exercise before creating a template.",
    inputSchema: searchExercisesRequestSchema,
    annotations: { title: "Search exercises", readOnlyHint: true, destructiveHint: false, openWorldHint: false },
  }, (input) => runTool(async () => ({ exercises: await searchExercises(uid, input) })));

  server.registerTool("create_workout_template", {
    title: "Create workout template",
    description: "Saves a workout as a new template in the user's BuiltMode account. " +
      "It never changes existing templates. Calling it twice creates two templates.",
    inputSchema: createAiTemplateRequestSchema,
    annotations: { title: "Create workout template", readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  }, (input) => runTool(() => createAiTemplate(uid, input)));

  server.registerTool("list_workouts", {
    title: "List recent workouts",
    description: "Returns the user's completed workouts, newest first, with their exercises, sets and notes.",
    inputSchema: listWorkoutsRequestSchema,
    annotations: { title: "List recent workouts", readOnlyHint: true, destructiveHint: false, openWorldHint: false },
  }, (input) => runTool(() => listWorkouts(uid, input)));

  server.registerTool("get_exercise_progress", {
    title: "Get exercise progress",
    description: "Returns the user's personal records and most recent sessions for one exercise.",
    inputSchema: getExerciseProgressRequestSchema,
    annotations: { title: "Get exercise progress", readOnlyHint: true, destructiveHint: false, openWorldHint: false },
  }, (input) => runTool(() => getExerciseProgress(uid, input)));

  server.registerTool("get_weekly_progress", {
    title: "Get weekly progress",
    description: "Returns how many days the user trained against their weekly target, their streak in weeks and " +
      "their Mode Score, BuiltMode's consistency score. Weeks start on Monday at 4:00 AM. " +
      "Deload and practice weeks do not count against the user.",
    inputSchema: getWeeklyProgressRequestSchema,
    annotations: { title: "Get weekly progress", readOnlyHint: true, destructiveHint: false, openWorldHint: false },
  }, (input) => runTool(() => getWeeklyProgress(uid, input)));

  server.registerTool("list_workout_templates", {
    title: "List workout templates",
    description: "Returns the user's saved workout templates with their exercises, sets and the IDs needed to edit them.",
    inputSchema: listTemplatesRequestSchema,
    annotations: { title: "List workout templates", readOnlyHint: true, destructiveHint: false, openWorldHint: false },
  }, (input) => runTool(() => listTemplates(uid, input)));

  server.registerTool("edit_workout_template", {
    title: "Edit workout template",
    description: "Changes one saved template: its name, type, notes or exercises. Anything left out stays the same. " +
      "The previous version cannot be restored. It cannot delete a template.",
    inputSchema: editAiTemplateRequestSchema,
    annotations: { title: "Edit workout template", readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
  }, (input) => runTool(() => editAiTemplate(uid, input)));

  return server;
}

/** Returns the result, or an error message the AI assistant can act on. */
async function runTool(action: () => Promise<object>): Promise<CallToolResult> {
  try {
    return toToolResult(JSON.stringify(await action()));
  } catch (error) {
    if (error instanceof HttpsError) return { ...toToolResult(error.message), isError: true };
    logger.error("AI assistant tool failed", error);
    return { ...toToolResult("BuiltMode could not complete this request. Try again later."), isError: true };
  }
}

function toToolResult(text: string): CallToolResult {
  return { content: [{ type: "text", text }] };
}
