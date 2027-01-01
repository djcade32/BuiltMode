import { updateExerciseRecords } from "@/services/exercise-stats-service";
import { httpsCallable } from "firebase/functions";

jest.mock("@/lib/firebase", () => ({ db: {}, functions: {} }));
jest.mock("firebase/firestore", () => ({}));
jest.mock("firebase/functions", () => ({ httpsCallable: jest.fn() }));

beforeEach(() => jest.clearAllMocks());

test("sends a validated change to the updateExerciseRecords function", async () => {
  const update = jest.fn().mockResolvedValue({ data: { records: {} } });
  jest.mocked(httpsCallable).mockReturnValue(update as any);
  const params = { action: "startFresh" as const, exerciseId: "bench-press" };

  await expect(updateExerciseRecords({ params })).resolves.toEqual({ records: {} });
  expect(httpsCallable).toHaveBeenCalledWith({}, "updateExerciseRecords");
  expect(update).toHaveBeenCalledWith(params);
});

test("rejects an invalid change before calling the server", async () => {
  await expect(updateExerciseRecords({ params: { action: "startFresh", exerciseId: "../other" } })).rejects.toThrow();
  expect(httpsCallable).not.toHaveBeenCalled();
});
