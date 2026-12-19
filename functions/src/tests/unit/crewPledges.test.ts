/// <reference types="jest" />
import { makePledgeRequestSchema } from "@builtmode/shared/schemas/crew";
import { getPledgeSentence } from "@builtmode/shared";
import type { CrewPledgeDoc } from "@builtmode/shared/types/crew";
import type { Exercise } from "@builtmode/shared/types/workout";
import { Timestamp } from "firebase-admin/firestore";

jest.mock("../../lib/firebaseAdmin.js", () => ({ db: { collection: () => ({}) } }));
import { isPledgeMet, toCrewPledge } from "../../services/crewPledges.js";

const squat = { exerciseId: "back-squat", name: "Back Squat", metricType: "weight_reps" as const };
const run = { exerciseId: "running", name: "Running", metricType: "distance" as const };
const done = (exercise: Partial<Exercise>): Exercise =>
  ({ id: "1", name: "Running", exerciseId: "running", metricType: "distance", units: "mi", sets: [], ...exercise });

describe("isPledgeMet", () => {
  test("any one of the exercises counts when there is no minimum", () => {
    const pledge = { exercises: [squat, run], minimum: null };
    expect(isPledgeMet(pledge, [done({})])).toBe(true);
    expect(isPledgeMet(pledge, [done({ exerciseId: "plank" })])).toBe(false);
  });

  test("adds up the sets and converts units", () => {
    const mile = { exercises: [run], minimum: { amount: 1, unit: "mi" as const } };
    const laps = (count: number) => Array.from({ length: count }, (_, id) => ({ id: String(id), distanceMiles: 400 }));
    expect(isPledgeMet(mile, [done({ units: "m", sets: laps(3) })])).toBe(false);
    expect(isPledgeMet(mile, [done({ units: "m", sets: laps(3) }), done({ units: "m", sets: laps(2) })])).toBe(true);
    expect(isPledgeMet(mile, [done({ units: "m", sets: [{ id: "1", distanceMiles: 1609.34 }] })])).toBe(true);
    // Logged by time instead, so there's no distance to count.
    expect(isPledgeMet(mile, [done({ metricType: "duration", sets: [{ id: "1", durationSec: 3600 }] })])).toBe(false);
  });

  test("counts reps and minutes", () => {
    const reps = { exercises: [squat], minimum: { amount: 20, unit: "reps" as const } };
    const squats = done({ exerciseId: "back-squat", metricType: "weight_reps", sets: [{ id: "1", reps: 10 }, { id: "2", reps: 10 }] });
    expect(isPledgeMet(reps, [squats])).toBe(true);
    const plank = { exercises: [{ ...run, metricType: "duration" as const }], minimum: { amount: 2, unit: "min" as const } };
    expect(isPledgeMet(plank, [done({ metricType: "duration", sets: [{ id: "1", durationSec: 119 }] })])).toBe(false);
    expect(isPledgeMet(plank, [done({ metricType: "duration", sets: [{ id: "1", durationSec: 120 }] })])).toBe(true);
  });
});

describe("toCrewPledge", () => {
  const pledge: CrewPledgeDoc = {
    pledgeId: "p", crewId: "c", uid: "u", exercises: [squat], minimum: null, timesPerWeek: 2, weeks: 4,
    startWeekId: "2026-12-07",
    days: { "2026-12-07": ["2026-12-07", "2026-12-09"], "2026-12-14": ["2026-12-14"], "2026-12-21": ["2026-12-21"] },
    closedThroughWeekId: "2026-12-14", deloadWeekIds: [], createdAt: Timestamp.now(), finishedAt: null,
  };

  test("counts only closed weeks as kept or missed", () => {
    expect(toCrewPledge(pledge, "2026-12-21")).toMatchObject({ weekNumber: 3, daysThisWeek: 1, weeksKept: 1, weeksCounted: 2 });
  });

  test("a deload week doesn't count against the member, but still counts when kept", () => {
    expect(toCrewPledge({ ...pledge, deloadWeekIds: ["2026-12-14"] }, "2026-12-21")).toMatchObject({ weeksKept: 1, weeksCounted: 1 });
    expect(toCrewPledge({ ...pledge, deloadWeekIds: ["2026-12-07"] }, "2026-12-21")).toMatchObject({ weeksKept: 1, weeksCounted: 2 });
  });

  test("is week 0 before it starts, and stays on the last week after it ends", () => {
    expect(toCrewPledge(pledge, "2026-11-30")).toMatchObject({ weekNumber: 0, daysThisWeek: 0 });
    expect(toCrewPledge(pledge, "2027-02-01").weekNumber).toBe(4);
  });
});

test("writes the pledge as a sentence", () => {
  expect(getPledgeSentence({ exercises: [squat, { ...squat, name: "Front Squat" }], minimum: null, timesPerWeek: 2, weeks: 4 }))
    .toBe("Back Squat or Front Squat, 2 times a week, for 4 weeks");
  expect(getPledgeSentence({ exercises: [run], minimum: { amount: 1, unit: "mi" }, timesPerWeek: 1, weeks: 2 }))
    .toBe("Running, at least 1 mi, once a week, for 2 weeks");
});

test("a minimum must suit every exercise", () => {
  const request = { crewId: "c", exercises: [run], minimum: { amount: 1, unit: "mi" }, timesPerWeek: 1, weeks: 4 };
  const isValid = (change: object) => makePledgeRequestSchema.safeParse({ ...request, ...change }).success;
  expect(isValid({})).toBe(true);
  expect(isValid({ exercises: [run, squat] })).toBe(false);
  expect(isValid({ exercises: [run, squat], minimum: null })).toBe(true);
  expect(isValid({ minimum: { amount: 0, unit: "mi" } })).toBe(false);
  expect(isValid({ weeks: 3 })).toBe(false);
  expect(isValid({ exercises: [] })).toBe(false);
});
