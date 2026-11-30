import { SaveAsTemplateRequest, SaveAsTemplateResponse } from "@builtmode/shared/types/template";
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
