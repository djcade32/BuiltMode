import { z } from "zod";

// `throughMs` is the newest notification the user could see, so one that arrives
// while the request is running is left alone.
const throughMsSchema = z.number().int().nonnegative().max(Date.UTC(9999, 0));

export const markNotificationsSeenRequestSchema = z.object({ throughMs: throughMsSchema }).strict();

export const clearNotificationsRequestSchema = z.union([
  z.object({ notificationId: z.string().min(1).max(200).regex(/^[A-Za-z0-9_-]+$/) }).strict(),
  z.object({ throughMs: throughMsSchema }).strict(),
]);

export type MarkNotificationsSeenRequest = z.infer<typeof markNotificationsSeenRequestSchema>;
export type ClearNotificationsRequest = z.infer<typeof clearNotificationsRequestSchema>;
