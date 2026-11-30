import type { SaveAsTemplateRequest, SaveAsTemplateResponse } from "@/packages/shared/src/types/template";
import { useCallback, useEffect, useRef } from "react";
import { Alert } from "react-native";

type TemplateInput = Omit<SaveAsTemplateRequest, "id" | "overwriteTemplateId">;
type SaveTemplate = (template: TemplateInput, overwriteTemplateId?: string) => Promise<SaveAsTemplateResponse | undefined>;

export function useSaveWorkoutTemplate(saveTemplate: SaveTemplate, uid?: string) {
  const busy = useRef(false);
  const currentUid = useRef(uid);
  useEffect(() => { currentUid.current = uid; }, [uid]);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  return useCallback(async (template: TemplateInput) => {
    if (busy.current) return null;
    busy.current = true;
    const owner = currentUid.current;
    try {
      try {
        return await saveTemplate(template);
      } catch (error) {
        const conflict = error as { code?: string; details?: { templateId?: string } };
        if (conflict?.code !== "functions/already-exists" || typeof conflict.details?.templateId !== "string") {
          throw error;
        }
        if (!mounted.current || owner !== currentUid.current) return null;
        const confirmed = await new Promise<boolean>((resolve) => {
          Alert.alert(
            "Overwrite template?",
            `A ${template.workoutType ?? "other"} template named “${template.name.trim()}” already exists. Overwriting it will replace its exercises and notes.`,
            [
              { text: "Cancel", style: "cancel", onPress: () => resolve(false) },
              { text: "Overwrite", style: "destructive", onPress: () => resolve(true) },
            ],
            { cancelable: true, onDismiss: () => resolve(false) },
          );
        });
        if (!confirmed || !mounted.current || owner !== currentUid.current) return null;
        return await saveTemplate(template, conflict.details.templateId);
      }
    } finally {
      busy.current = false;
    }
  }, [saveTemplate]);
}
