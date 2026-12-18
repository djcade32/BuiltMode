import { useQuery } from "@/hooks/useQuery";
import { getMyCrews } from "@/services/crew-service";
import { useUserStore } from "@/stores/user-store";

/** Query keys for crew data, so screens can refresh it after a change. */
export const crewQueryKeys = {
  myCrews: ["my-crews"] as const,
  invitations: ["crew-invitations"] as const,
  details: (crewId: string) => ["crew-details", crewId] as const,
  progress: (crewId: string) => ["crew-progress", crewId] as const,
  inviteOptions: ["crew-invite-options"] as const,
};

/** The crews the signed-in user belongs to, sorted by name. */
export function useMyCrews() {
  const uid = useUserStore((state) => state.user?.uid ?? "");
  return useQuery({
    queryKey: [...crewQueryKeys.myCrews, uid],
    queryFn: getMyCrews,
    params: { uid },
    enabled: !!uid,
  });
}
