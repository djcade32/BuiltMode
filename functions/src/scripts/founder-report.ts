import { applicationDefault, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import {
  computeFounderMetrics,
  FounderMetrics,
  getLastFinishedWeekId,
  getSignupWeekId,
  loadFounderMetricsInput,
  Rate,
  saveFounderMetrics,
} from "../services/founderMetrics.js";
import { addWeeks } from "../utils/time.js";

/**
 * Saves a founder report for every finished week since the first user signed up,
 * then prints a summary. Safe to run again: each week's report is replaced.
 *
 * FIREBASE_PROJECT_ID=<project> npm run report:founder
 */

const projectId = process.env.FIREBASE_PROJECT_ID;

if (!projectId) {
  throw new Error("FIREBASE_PROJECT_ID must be provided.");
}

initializeApp({ credential: applicationDefault(), projectId });

const db = getFirestore();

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
  const input = await loadFounderMetricsInput(db);
  if (input.users.length === 0) {
    console.log("No users found.");
    return;
  }

  const firstWeekId = input.users.map(getSignupWeekId).sort()[0];
  const lastWeekId = getLastFinishedWeekId(new Date());

  const reports: FounderMetrics[] = [];
  for (let weekId = firstWeekId; weekId <= lastWeekId; weekId = addWeeks(weekId, 1)) {
    const metrics = computeFounderMetrics(input, weekId);
    await saveFounderMetrics(db, metrics);
    reports.push(metrics);
  }

  console.table(reports.map(toSummaryRow));

  const latest = reports[reports.length - 1];
  if (!latest) return;
  console.log(`\nWeek of ${latest.weekId}`);
  console.log("Completed first workout:", formatRate(latest.activation.completedFirstWorkout));
  console.log("Median hours to first workout:", latest.activation.medianHoursToFirstWorkout ?? "-");
  console.log("First official week, 3+ days:", formatRate(latest.firstOfficialWeek.logged3PlusDays));
  console.log("Have a friend:", formatRate(latest.social.usersWithFriend));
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
