import { SaveAsTemplateRequest, SaveAsTemplateResponse, SetTemplateDaysRequest } from "@builtmode/shared/types/template";
import { Timestamp } from "firebase-admin/firestore";
import { HttpsError } from "firebase-functions/https";
import { createTemplate, deleteTemplate, getTemplate } from "../firestore/template.js";
import { getUserByUid } from "../firestore/user.js";
import { db } from "../lib/firebaseAdmin.js";
import { Template } from "../types/template.js";

export async function handleSaveAsTemplate(
  uid: string,
  workout: SaveAsTemplateRequest,
): Promise<SaveAsTemplateResponse> {
  const { id, workoutType = "other", notes, exercises, overwriteTemplateId } = workout;
  const name = workout.name.trim();

  return await db.runTransaction(async (tx) => {
    const user = await getUserByUid(tx, uid);
    if (!user.exists) {
      throw new HttpsError("not-found", "User not found.");
    }

    const now = Timestamp.now();

    // Read by owner so legacy templates need no normalized-name backfill or new index.
    const templates = await tx.get(db.collection("templates").where("uid", "==", uid));
    const matches = templates.docs.filter((doc) => {
      const template = doc.data();
      return template.name?.trim().toLowerCase() === name.toLowerCase() &&
        (template.workoutType ?? "other") === workoutType;
    });
    const existing = overwriteTemplateId
      ? matches.find((doc) => doc.id === overwriteTemplateId)
      : matches[0];

    if (overwriteTemplateId && !existing) {
      throw new HttpsError("failed-precondition", "This template has changed or been deleted. Please save again.");
    }
    if (existing && !overwriteTemplateId) {
      throw new HttpsError("already-exists", "A template with this name and workout type already exists.", {
        templateId: existing.id,
      });
    }
    const templateId = existing?.id ?? id;
    if (!existing) {
      const destination = await tx.get(db.collection("templates").doc(templateId));
      if (destination.exists) {
        throw new HttpsError("failed-precondition", "This template ID is already in use. Please save again.");
      }
    }

    const weekdays: number[] | undefined = existing?.get("weekdays");
    const templateDoc: Template = {
      id: templateId,
      uid,
      exercises,
      workoutType: workoutType ?? "other",
      notes: notes ?? "",
      completedAt: now,
      createdAt: existing?.get("createdAt") ?? now,
      updatedAt: now,
      name,
      // Saving replaces the whole document, so carry over the days the user set.
      ...(weekdays && { weekdays }),
    };

    createTemplate(tx, templateDoc);
    // Serialize saves for one owner, including concurrent first saves of the same name.
    tx.update(user.ref, { updatedAt: now });

    return {
      id: templateId,
      exercises,
      name,
      notes: templateDoc.notes,
      workoutType: templateDoc.workoutType,
    } as SaveAsTemplateResponse;
  });
}

/** Sets the days Home offers a template on. Each day holds one template, so a day used by another one moves here. */
export async function handleSetTemplateDays(uid: string, { id, weekdays }: SetTemplateDaysRequest): Promise<void> {
  const newDays = [...new Set(weekdays)].sort();

  await db.runTransaction(async (tx) => {
    const templates = await tx.get(db.collection("templates").where("uid", "==", uid));
    const template = templates.docs.find((doc) => doc.id === id);
    if (!template) {
      throw new HttpsError("not-found", "Template not found.");
    }

    // updatedAt stays the same because the workout itself did not change.
    tx.update(template.ref, { weekdays: newDays });

    for (const other of templates.docs) {
      const otherDays: number[] = other.get("weekdays") ?? [];
      const remainingDays = otherDays.filter((day) => !newDays.includes(day));
      if (other.id !== id && remainingDays.length < otherDays.length) {
        tx.update(other.ref, { weekdays: remainingDays });
      }
    }
  });
}

export async function handleDeleteTemplate(uid: string, id: string): Promise<boolean> {
  try {
    return await db.runTransaction(async (tx) => {
      const template = await getTemplate(tx, id);
      if (template) {
        if (template.uid === uid) {
          await deleteTemplate(tx, id);
          return true;
        }
        console.error("Failed to delete template. Denied Access: ", id);
        return false;
      }
      console.error("Failed to delete template. Doesn't exist:", id);
      return false;
    });
  } catch (error) {
    console.error("Failed to delete template:", id, error);
    throw new HttpsError("internal", "Failed to delete template.");
  }
}
