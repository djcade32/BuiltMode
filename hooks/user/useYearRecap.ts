import { RECAP_YEAR } from "@/lib/utils/yearRecap";
import { getYearRecap } from "@/services/year-recap-service";
import { useUserStore } from "@/stores/user-store";
import { useQuery } from "@tanstack/react-query";

/** The user's yearly recap. A finished recap is kept while the app is open, since the year is over. */
export function useYearRecap({ enabled = true } = {}) {
  const uid = useUserStore((state) => state.user?.uid);
  return useQuery({
    queryKey: ["year-recap", uid, RECAP_YEAR],
    queryFn: () => getYearRecap(RECAP_YEAR),
    enabled: enabled && !!uid,
    staleTime: ({ state }) => (state.data?.status === "ready" ? Infinity : 0),
  });
}
