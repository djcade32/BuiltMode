import { functions } from "@/lib/firebase";
import type { GetYearRecapRequest, GetYearRecapResponse } from "@builtmode/shared/schemas/yearRecap";
import { httpsCallable } from "firebase/functions";

/** The signed-in user's recap, once the year's last week has closed. */
export async function getYearRecap(year: number): Promise<GetYearRecapResponse> {
  const call = httpsCallable<GetYearRecapRequest, GetYearRecapResponse>(functions, "getYearRecap");
  return (await call({ year })).data;
}
