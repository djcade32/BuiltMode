import { logger } from "firebase-functions";
import { onSchedule } from "firebase-functions/v2/scheduler";
import { db } from "../lib/firebaseAdmin.js";
import {
  computeFounderMetrics,
  getLastFinishedWeekId,
  loadFounderMetricsInput,
  saveFounderMetrics,
} from "../services/founderMetrics.js";

/**
 * Saves the founder report for the week that just ended.
 * Runs Monday at noon Eastern: every US timezone has reset by then, and the hourly
 * finalizeExpiredWeeks job has closed out their weeks.
 */
export const buildFounderMetrics = onSchedule(
  { schedule: "0 12 * * 1", timeZone: "America/New_York", region: "us-central1", retryCount: 3, memory: "512MiB" },
  async () => {
    const weekId = getLastFinishedWeekId(new Date());
    const metrics = computeFounderMetrics(await loadFounderMetricsInput(db), weekId);
    await saveFounderMetrics(db, metrics);

    logger.info("buildFounderMetrics saved", {
      weekId,
      totalUsers: metrics.growth.totalUsers,
      adherencePercent: metrics.adherence.metTarget.percent,
    });
  },
);
