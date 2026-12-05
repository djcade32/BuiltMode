import { useKeepAwake } from "expo-keep-awake";

export default function ActiveWorkoutKeepAwake() {
  useKeepAwake("builtmode-active-workout", { suppressDeactivateWarnings: true });
  return null;
}
