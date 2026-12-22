import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { applicationDefault, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import {
  computeFounderMetrics,
  FounderMetrics,
  getLastFinishedWeekId,
  getSignupWeekId,
  loadFounderMetricsInput,
  Rate,
  saveFounderMetrics,
  toDashboardRow,
} from "../services/founderMetrics.js";
import { addWeeks } from "../utils/time.js";

/**
 * Saves a founder report for every finished week since the first user signed up,
 * then prints a summary. Safe to run again: each week's report is replaced.
 *
 * FIREBASE_PROJECT_ID=<project> npm run report:founder
 *
 * Add `-- --dashboard` to also write every week to founder-dashboard.json for the founder dashboard.
 */

const projectId = process.env.FIREBASE_PROJECT_ID;

if (!projectId) {
  throw new Error("FIREBASE_PROJECT_ID must be provided.");
}

initializeApp({ credential: applicationDefault(), projectId });

const db = getFirestore();
const auth = getAuth();

const formatRate = (rate: Rate) => (rate.percent === null ? "-" : `${rate.percent}% (${rate.count}/${rate.total})`);

const toSummaryRow = (metrics: FounderMetrics) => ({
  week: metrics.weekId,
  users: metrics.growth.totalUsers,
  new: metrics.growth.newUsers,
  "met target": formatRate(metrics.adherence.metTarget),
  "3+ wk streak": formatRate(metrics.streaks.onThreePlusWeekStreak),
  active: formatRate(metrics.engagement.activeUsers),
  workouts: metrics.engagement.workouts,
  "wk4 retention": formatRate(metrics.retention.week4),
  "gave respect": formatRate(metrics.social.usersGivingRespect),
});

const runFounderReport = async () => {
  const input = await loadFounderMetricsInput(db, auth);
  const now = new Date();
  if (input.users.length === 0) {
    console.log("No users found.");
    return;
  }

  const firstWeekId = input.users.map(getSignupWeekId).sort()[0];
  const lastWeekId = getLastFinishedWeekId(now);

  const reports: FounderMetrics[] = [];
  for (let weekId = firstWeekId; weekId <= lastWeekId; weekId = addWeeks(weekId, 1)) {
    // Only the newest week gets recent app activity: Firebase keeps just each account's latest.
    const metrics = computeFounderMetrics(input, weekId, weekId === lastWeekId ? now : undefined);
    await saveFounderMetrics(db, metrics);
    reports.push(metrics);
  }

  console.table(reports.map(toSummaryRow));

  if (process.argv.includes("--dashboard")) {
    const path = resolve("founder-dashboard.json");
    const dashboard = {
      rows: reports.map(toDashboardRow),
      // Shown beside the numbers on the dashboard, so readers can see when and how they were made.
      meta: [
        { label: "Generated", value: now.toISOString() },
        { label: "Made by", value: "functions/src/scripts/founder-report.ts (npm run report:founder -- --dashboard)" },
        { label: "Project", value: projectId },
      ],
    };
    writeFileSync(path, JSON.stringify(dashboard, null, 2));
    console.log(`Wrote the founder dashboard file to ${path}`);
  }

  const latest = reports[reports.length - 1];
  if (!latest) return;
  console.log(`\nWeek of ${latest.weekId}`);
  console.log("Completed first workout:", formatRate(latest.activation.completedFirstWorkout));
  console.log("Median hours to first workout:", latest.activation.medianHoursToFirstWorkout ?? "-");
  console.log("First official week, 3+ days:", formatRate(latest.firstOfficialWeek.logged3PlusDays));
  console.log("Have a friend:", formatRate(latest.social.usersWithFriend));

  const { accountability, crews, nudges, pledges, habits, onboarding, recentActivity, referrals } = latest;
  console.log("\nOnboarding:");
  console.log("  Started signup this week:", onboarding.startedSignup, "| Finished onboarding:", formatRate(onboarding.finishedOnboarding));
  console.log("  Never finished onboarding (all time):", onboarding.neverFinishedTotal);
  console.log("  Came from an invite link (undercounted):", formatRate(referrals.invitedUsers), "| New this week:", formatRate(referrals.newUsersInvited));
  if (recentActivity) {
    console.log("\nLast 7 days:");
    console.log("  Opened the app:", formatRate(recentActivity.openedApp));
    console.log("  Opened the app but didn't work out:", recentActivity.openedWithoutWorkout);
  }
  console.log("\nMet weekly target, by group:");
  console.log("  With a friend:", formatRate(accountability.withFriend), "| Without:", formatRate(accountability.withoutFriend));
  console.log("  In a Crew:", formatRate(accountability.inCrew), "| Not in a Crew:", formatRate(accountability.notInCrew));
  console.log("  With a Pledge:", formatRate(accountability.withPledge), "| Without:", formatRate(accountability.withoutPledge));
  console.log("  Invited:", formatRate(accountability.invited), "| Not invited:", formatRate(accountability.notInvited));
  console.log("\nCrews:");
  console.log("  Users in a Crew:", formatRate(crews.usersInCrew));
  console.log("  Crews:", crews.crews, "| Active (2+ members worked out):", crews.activeCrews);
  console.log("  Crew Workouts finished:", crews.crewWorkoutsFinished);
  console.log("  Nudges sent:", nudges.sent, "| Followed by a workout within 48h:", formatRate(nudges.followedByWorkoutWithin48Hours));
  console.log("  Users with an active Pledge:", pledges.usersWithActivePledge, "| Pledge weeks kept:", formatRate(pledges.weeksKept));
  console.log("\nHabits:");
  console.log("  Returning after 2+ empty weeks:", habits.returningUsers);
  console.log("  Lowered their weekly target:", habits.loweredWeeklyTarget);
  console.log("\nInterview groups (last 4 official weeks):");
  console.log("  Highly active:", latest.interviewGroups.highlyActive.join(", ") || "-");
  console.log("  Inconsistent:", latest.interviewGroups.inconsistent.join(", ") || "-");
  console.log("  Inactive:", latest.interviewGroups.inactive.join(", ") || "-");
  console.log(`\nSaved ${reports.length} weekly reports to founderMetrics.`);
};

runFounderReport().catch((error) => {
  console.error("Founder report failed:", error);
  process.exitCode = 1;
});
