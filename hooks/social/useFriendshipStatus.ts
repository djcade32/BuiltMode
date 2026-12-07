import { subscribeToFriendshipStatus } from "@/services/social-service";
import { useEffect, useState } from "react";

type Status = "checking" | "friends" | "unavailable" | "error";

export function useFriendshipStatus(uid: string, friendUid: string) {
  const [result, setResult] = useState<{ uid: string; friendUid: string; status: Status } | null>(null);

  useEffect(() => {
    if (!uid || !friendUid) return;
    let active = true;
    const update = (status: Status) => {
      if (active) setResult({ uid, friendUid, status });
    };
    const unsubscribe = subscribeToFriendshipStatus(uid, friendUid, update, () => update("error"));
    return () => {
      active = false;
      unsubscribe();
    };
  }, [uid, friendUid]);

  if (!uid || !friendUid) return "unavailable";
  return result?.uid === uid && result.friendUid === friendUid ? result.status : "checking";
}
