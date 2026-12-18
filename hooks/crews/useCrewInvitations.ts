import { crewQueryKeys } from "@/hooks/crews/useMyCrews";
import { useQuery } from "@/hooks/useQuery";
import { getCrewInvitations } from "@/services/crew-service";
import { useUserStore } from "@/stores/user-store";

/** The signed-in user's open crew invitations, newest first. Expired ones are left out. */
export function useCrewInvitations() {
  const uid = useUserStore((state) => state.user?.uid ?? "");
  return useQuery({
    queryKey: [...crewQueryKeys.invitations, uid],
    queryFn: getCrewInvitations,
    params: { uid },
    enabled: !!uid,
  });
}
