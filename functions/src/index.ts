import { handleDeleteCustomExercise, handleSaveCustomExercise } from "./functions/customExercise.js";
import { handleUpdateExerciseRecords } from "./functions/exerciseRecords.js";
import { handleGetYearRecap } from "./functions/yearRecap.js";
/**
 * Import function triggers from their respective submodules:
 *
 * import {onCall} from "firebase-functions/v2/https";
 * import {onDocumentWritten} from "firebase-functions/v2/firestore";
 *
 * See a full list of supported triggers at https://firebase.google.com/docs/functions
 */

import { saveAsTemplateRequestSchema, setTemplateDaysRequestSchema } from "@builtmode/shared/schemas/template";
import {
  createUserProfileRequestSchema,
  updateHomeTimezoneRequestSchema,
  updateMetricsRequestSchema,
  weeklyTargetDaysSchema,
} from "@builtmode/shared/schemas/user";
import { completeWorkoutRequestSchema, getSharedWorkoutRequestSchema } from "@builtmode/shared/schemas/workout";
import { SaveAsTemplateRequest, SetTemplateDaysRequest } from "@builtmode/shared/types/template";
import { CreateUserProfileRequest, Metrics } from "@builtmode/shared/types/user";
import { CompleteWorkoutRequest } from "@builtmode/shared/types/workout";
import { setGlobalOptions } from "firebase-functions/v2";
import { CallableRequest, HttpsError, onCall } from "firebase-functions/v2/https";
import {
  handleCancelFriendRequest,
  handleRemoveFriend,
  handleRespectFeedPost,
  handleRespondToFriendRequest,
  handleSearchUserByUsername,
  handleSendFriendRequest,
} from "./functions/social.js";
import { handleDeleteTemplate, handleSaveAsTemplate, handleSetTemplateDays } from "./functions/template.js";
import {
  handleCancelDeloadWeek,
  handleChangingUserAvatarUrl,
  handleChangingWeeklyTarget,
  handleCreateUserProfile,
  handleFetchingUserHomeTimezone,
  handleStartDeloadWeek,
  handleUpdateBirthday,
  handleUpdateCrewRecap,
  handleUpdateMetrics,
  handleUpdateWeeklyPlanReminder,
  handleUpdateWeeklyTargetReminder,
} from "./functions/user.js";
import { handleUpdateHomeTimezone } from "./functions/homeTimezone.js";
import {
  handleCompleteWorkout,
  handleGetSharedWorkout,
  handlePublishCompletedWorkoutToFeed,
} from "./functions/workout.js";
import { assertAccountActive } from "./services/accountDeletionGuard.js";
import { WeeklyTargetDays } from "./types/user.js";
import { assertValidTimezone } from "./utils/time.js";
import { handleGetNextOfficialStartWeekId, handleGetWeekId } from "./utils/weekId.js";

// Start writing functions
// https://firebase.google.com/docs/functions/typescript

// For cost control, you can set the maximum number of containers that can be
// running at the same time. This helps mitigate the impact of unexpected
// traffic spikes by instead downgrading performance. This limit is a
// per-function limit. You can override the limit for each function using the
// `maxInstances` option in the function's options, e.g.
// `onRequest({ maxInstances: 5 }, (req, res) => { ... })`.
// NOTE: setGlobalOptions does not apply to functions using the v1 API. V1
// functions should each use functions.runWith({ maxInstances: 10 }) instead.
// In the v1 API, each function can only serve one request per container, so
// this will be the maximum concurrent request count.
setGlobalOptions({ maxInstances: 10 });

export const createUserProfile = onCall(async (request: CallableRequest<CreateUserProfileRequest>) => {
  if (!request.auth?.uid) {
    throw new HttpsError("unauthenticated", "User must be signed in.");
  }
  await assertAccountActive(request.auth.uid);

  const parsed = createUserProfileRequestSchema.safeParse(request.data);

  if (!parsed.success) {
    throw new HttpsError("invalid-argument", "Invalid profile payload.");
  }

  assertValidTimezone(parsed.data.homeTimezone);

  return await handleCreateUserProfile(request.auth.uid, parsed.data);
});

export const getWeekId = onCall((request) => {
  const { date, homeTimezone } = request.data;
  if (!date || typeof homeTimezone !== "string") {
    throw new HttpsError("invalid-argument", "Expected { date, homeTimezone }.");
  }
  return handleGetWeekId(date, homeTimezone);
});

export const getNextOfficialStartWeekId = onCall((request) => {
  const { date, homeTimezone } = request.data;
  if (!date || typeof homeTimezone !== "string") {
    throw new HttpsError("invalid-argument", "Expected { date, homeTimezone }.");
  }
  return handleGetNextOfficialStartWeekId(date, homeTimezone);
});

export const completeWorkout = onCall(async (request: CallableRequest<CompleteWorkoutRequest>) => {
  if (!request.auth?.uid) {
    throw new HttpsError("unauthenticated", "User must be signed in.");
  }
  await assertAccountActive(request.auth.uid);

  const parsed = completeWorkoutRequestSchema.safeParse(request.data);

  if (!parsed.success) {
    throw new HttpsError("invalid-argument", "Invalid complete workout payload.");
  }
  return await handleCompleteWorkout(request.auth.uid, parsed.data);
});

export const saveAsTemplate = onCall(async (request: CallableRequest<SaveAsTemplateRequest>) => {
  if (!request.auth?.uid) {
    throw new HttpsError("unauthenticated", "User must be signed in.");
  }
  await assertAccountActive(request.auth.uid);

  const parsed = saveAsTemplateRequestSchema.safeParse(request.data);

  if (!parsed.success) {
    throw new HttpsError("invalid-argument", "Invalid save as template payload.");
  }

  return await handleSaveAsTemplate(request.auth.uid, parsed.data);
});

export const setTemplateDays = onCall(async (request: CallableRequest<SetTemplateDaysRequest>) => {
  if (!request.auth?.uid) {
    throw new HttpsError("unauthenticated", "User must be signed in.");
  }
  await assertAccountActive(request.auth.uid);

  const parsed = setTemplateDaysRequestSchema.safeParse(request.data);

  if (!parsed.success) {
    throw new HttpsError("invalid-argument", "Invalid template days payload.");
  }

  await handleSetTemplateDays(request.auth.uid, parsed.data);
});

export const deleteTemplate = onCall(async (request: CallableRequest<{ id: string }>) => {
  if (!request.auth?.uid) {
    throw new HttpsError("unauthenticated", "User must be signed in.");
  }
  await assertAccountActive(request.auth.uid);

  const { id } = request.data;

  if (!id || typeof id !== "string") {
    throw new HttpsError("invalid-argument", "Invalid delete template payload.");
  }

  return await handleDeleteTemplate(request.auth.uid, id);
});

export const sendFriendRequest = onCall(async (request: CallableRequest<{ id: string }>) => {
  if (!request.auth?.uid) {
    throw new HttpsError("unauthenticated", "User must be signed in.");
  }
  await assertAccountActive(request.auth.uid);

  const { id } = request.data;

  if (!id || typeof id !== "string") {
    throw new HttpsError("invalid-argument", "Invalid sendFriendRequest payload.");
  }

  return await handleSendFriendRequest(request.auth.uid, id);
});

export const respondToFriendRequest = onCall(
  async (request: CallableRequest<{ requestId: string; action: "accepted" | "declined" }>) => {
    if (!request.auth?.uid) {
      throw new HttpsError("unauthenticated", "User must be signed in.");
    }
    await assertAccountActive(request.auth.uid);

    const { requestId, action } = request.data;

    if (!requestId || typeof requestId !== "string") {
      throw new HttpsError("invalid-argument", "Invalid respondToFriendRequest payload.");
    }
    if (!action && action !== "accepted" && action !== "declined") {
      throw new HttpsError("invalid-argument", "Invalid action for respondToFriendRequest.");
    }

    return await handleRespondToFriendRequest(request.auth.uid, requestId, action);
  },
);

export const cancelFriendRequest = onCall(async (request: CallableRequest<{ requestId: string }>) => {
  if (!request.auth?.uid) {
    throw new HttpsError("unauthenticated", "User must be signed in.");
  }
  await assertAccountActive(request.auth.uid);

  const { requestId } = request.data;

  if (!requestId || typeof requestId !== "string") {
    throw new HttpsError("invalid-argument", "Invalid cancelFriendRequest payload.");
  }

  return await handleCancelFriendRequest(request.auth.uid, requestId);
});

export const searchUserByUsername = onCall(async (request: CallableRequest<{ username: string }>) => {
  if (!request.auth?.uid) {
    throw new HttpsError("unauthenticated", "User must be signed in.");
  }
  await assertAccountActive(request.auth.uid);

  const { username } = request.data;

  if (!username || typeof username !== "string") {
    throw new HttpsError("invalid-argument", "Invalid searchUserByUsername payload.");
  }

  return await handleSearchUserByUsername(request.auth.uid, username);
});

export const removeFriend = onCall(async (request: CallableRequest<{ friendUid: string }>) => {
  if (!request.auth?.uid) {
    throw new HttpsError("unauthenticated", "User must be signed in.");
  }
  await assertAccountActive(request.auth.uid);

  const { friendUid } = request.data;

  if (!friendUid || typeof friendUid !== "string") {
    throw new HttpsError("invalid-argument", "Invalid removeFriend payload.");
  }

  return await handleRemoveFriend(request.auth.uid, friendUid);
});

export const fetchUsersHomeTimezone = onCall(async (request: CallableRequest<{ uid: string }>) => {
  if (!request.auth?.uid) {
    throw new HttpsError("unauthenticated", "User must be signed in.");
  }
  await assertAccountActive(request.auth.uid);

  const data = request.data;
  if (!data || typeof data.uid !== "string" || !data.uid.trim()) {
    throw new HttpsError("invalid-argument", "Invalid fetchUsersHomeTimezone payload.");
  }
  const uid = data.uid.trim();

  return await handleFetchingUserHomeTimezone(uid);
});

export const publishCompletedWorkoutToFeed = onCall(
  async (request: CallableRequest<{ sessionId: string; photoUrl: string | null; caption: string | null }>) => {
    if (!request.auth?.uid) {
      throw new HttpsError("unauthenticated", "User must be signed in.");
    }
    await assertAccountActive(request.auth.uid);

    const data = request.data;
    if (
      !data ||
      typeof data.sessionId !== "string" ||
      (data.photoUrl !== null && typeof data.photoUrl !== "string") ||
      (data.caption !== null && typeof data.caption !== "string")
    ) {
      throw new HttpsError("invalid-argument", "Invalid publishCompletedWorkoutToFeed payload.");
    }

    return await handlePublishCompletedWorkoutToFeed(request.auth.uid, {
      sessionId: data.sessionId,
      photoUrl: data.photoUrl,
      caption: data.caption,
    });
  },
);

export const getSharedWorkout = onCall(async (request: CallableRequest<{ sessionId: string }>) => {
  if (!request.auth?.uid) {
    throw new HttpsError("unauthenticated", "User must be signed in.");
  }
  await assertAccountActive(request.auth.uid);

  const parsed = getSharedWorkoutRequestSchema.safeParse(request.data);
  if (!parsed.success) {
    throw new HttpsError("invalid-argument", "Invalid getSharedWorkout payload.");
  }

  return await handleGetSharedWorkout(request.auth.uid, parsed.data.sessionId);
});

export const changeUserAvatarUrl = onCall(async (request: CallableRequest<{ avatarUrl: string | null }>) => {
  if (!request.auth?.uid) {
    throw new HttpsError("unauthenticated", "User must be signed in.");
  }
  await assertAccountActive(request.auth.uid);
  const data = request.data;

  if (!data || (data.avatarUrl !== null && typeof data.avatarUrl !== "string")) {
    throw new HttpsError("invalid-argument", "Invalid changeUserAvatarUrl payload.");
  }

  return await handleChangingUserAvatarUrl(request.auth.uid, data.avatarUrl);
});

export const changeWeeklyTarget = onCall(async (request: CallableRequest<{ weeklyTarget: WeeklyTargetDays }>) => {
  if (!request.auth?.uid) {
    throw new HttpsError("unauthenticated", "User must be signed in.");
  }
  await assertAccountActive(request.auth.uid);

  const parsed = weeklyTargetDaysSchema.safeParse(request.data?.weeklyTarget);

  if (!parsed.success) {
    throw new HttpsError("invalid-argument", "Invalid changeWeeklyTarget payload.");
  }

  return await handleChangingWeeklyTarget(request.auth.uid, parsed.data);
});

export const updateMetrics = onCall(async (request: CallableRequest<{ metrics: Metrics }>) => {
  if (!request.auth?.uid) {
    throw new HttpsError("unauthenticated", "User must be signed in.");
  }
  await assertAccountActive(request.auth.uid);

  const parsed = updateMetricsRequestSchema.safeParse(request.data);

  if (!parsed.success) {
    throw new HttpsError("invalid-argument", "Invalid updateMetrics payload.");
  }

  return await handleUpdateMetrics(request.auth.uid, parsed.data.metrics);
});

export const updateBirthday = onCall((request: CallableRequest) =>
  handleUpdateBirthday(request.auth?.uid, request.data),
);

export const startDeloadWeek = onCall(async (request: CallableRequest<void>) => {
  if (!request.auth?.uid) {
    throw new HttpsError("unauthenticated", "User must be signed in.");
  }
  await assertAccountActive(request.auth.uid);

  return await handleStartDeloadWeek(request.auth.uid);
});

export const cancelDeloadWeek = onCall(async (request: CallableRequest<void>) => {
  if (!request.auth?.uid) {
    throw new HttpsError("unauthenticated", "User must be signed in.");
  }
  await assertAccountActive(request.auth.uid);

  return await handleCancelDeloadWeek(request.auth.uid);
});

export const respectFeedPost = onCall(async (request: CallableRequest<{ feedItemId: string }>) => {
  if (!request.auth?.uid) {
    throw new HttpsError("unauthenticated", "User must be signed in.");
  }
  await assertAccountActive(request.auth.uid);
  const data = request.data;

  if (!data || typeof data.feedItemId !== "string") {
    throw new HttpsError("invalid-argument", "Invalid respectFeedPost payload.");
  }
  console.log("calling handleRespectFeedPost");
  return await handleRespectFeedPost(request.auth.uid, data.feedItemId);
});

export { activateOfficialWeeks } from "./scheduled/activateOfficialWeek.js";
export { changeUsersWeeklyTargetDays } from "./scheduled/changeUsersWeeklyTargetDays.js";
export { ensureCurrentWeekAggregates } from "./scheduled/ensureCurrentWeekAggregates.js";
export { processDeloadWeeks } from "./scheduled/processDeloadWeeks.js";
export { finalizeExpiredWeeks } from "./scheduled/finalizeExpiredWeeks.js";
export { sendWeeklyPlanReminders } from "./scheduled/sendWeeklyPlanReminders.js";
export { sendWeeklyTargetReminders } from "./scheduled/sendWeeklyTargetReminders.js";
export { buildFounderMetrics } from "./scheduled/buildFounderMetrics.js";

export { deleteBuiltModeAccount, deleteUnfinishedSignup, retryAccountDeletions } from "./functions/deleteAccount.js";

export const updateWeeklyPlanReminder = onCall((request) =>
  handleUpdateWeeklyPlanReminder(request.auth?.uid, request.data));

export const updateWeeklyTargetReminder = onCall((request) =>
  handleUpdateWeeklyTargetReminder(request.auth?.uid, request.data));

export const updateCrewRecap = onCall((request) =>
  handleUpdateCrewRecap(request.auth?.uid, request.data));

export const updateHomeTimezone = onCall(async (request) => {
  if (!request.auth?.uid) throw new HttpsError("unauthenticated", "User must be signed in.");
  const parsed = updateHomeTimezoneRequestSchema.safeParse(request.data);
  if (!parsed.success) throw new HttpsError("invalid-argument", "Invalid home timezone payload.");
  return handleUpdateHomeTimezone(request.auth.uid, parsed.data.homeTimezone);
});

export { changeUsersHomeTimezone } from "./scheduled/changeUsersHomeTimezone.js";

export { registerPushToken, unregisterPushToken } from "./functions/pushTokens.js";

export { clearNotifications, markNotificationsSeen } from "./functions/notifications.js";

export { reportCrew, reportFeedPost } from "./functions/reportPost.js";

export { blockUser, unblockUser, cleanUpBlockedUserFeed } from "./functions/blocking.js";

export {
  cancelCrewInvite,
  createCrew,
  deleteCrew,
  endPledge,
  getCrewDetails,
  getCrewInviteOptions,
  getCrewProgress,
  getSharedCrews,
  getWorkoutPledges,
  inviteToCrew,
  leaveCrew,
  makePledge,
  nudgeCrewMember,
  removeCrewMember,
  respondToCrewInvite,
  setCrewWorkout,
  transferCrewOwnership,
  updateCrew,
} from "./functions/crew.js";
export { expireCrewInvites } from "./scheduled/expireCrewInvites.js";
export { processCrewRecaps } from "./scheduled/processCrewRecaps.js";
export { closePledgeWeek } from "./triggers/closePledgeWeek.js";
export { recordPledgeDay } from "./triggers/recordPledgeDay.js";
export { recordCrewWorkout } from "./triggers/recordCrewWorkout.js";
export { buildCrewRecaps } from "./triggers/buildCrewRecaps.js";

export { acceptTerms } from "./functions/legal.js";


export const saveCustomExercise = onCall(async (request: CallableRequest<unknown>) => {
  if (!request.auth?.uid) throw new HttpsError("unauthenticated", "User must be signed in.");
  return handleSaveCustomExercise(request.auth.uid, request.data);
});


export const deleteCustomExercise = onCall(async (request: CallableRequest<unknown>) => {
  if (!request.auth?.uid) throw new HttpsError("unauthenticated", "User must be signed in.");
  return handleDeleteCustomExercise(request.auth.uid, request.data);
});

export const updateExerciseRecords = onCall(async (request: CallableRequest<unknown>) => {
  if (!request.auth?.uid) throw new HttpsError("unauthenticated", "User must be signed in.");
  return handleUpdateExerciseRecords(request.auth.uid, request.data);
});

export const getYearRecap = onCall(async (request: CallableRequest<unknown>) => {
  if (!request.auth?.uid) throw new HttpsError("unauthenticated", "User must be signed in.");
  return handleGetYearRecap(request.auth.uid, request.data);
});

export { shareMilestone, dismissMilestone, updateMilestoneSharing } from "./functions/milestone.js";
export { deliverMilestonePost } from "./triggers/deliverMilestonePost.js";
export { deliverCrewMilestonePost } from "./triggers/deliverCrewMilestonePost.js";
export { removeCrewPosts } from "./triggers/removeCrewPosts.js";

export { notifyMilestoneAchieved } from "./triggers/notifyMilestoneAchieved.js";

export { completeAiConnection, mcp } from "./functions/mcp.js";
