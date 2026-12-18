import { z } from "zod";

const uuid = z.string().uuid();
export const attendanceRecordSchema = z.object({
  id: uuid, match_id: uuid, team_id: uuid, user_id: uuid, scanned_at: z.string().datetime(), scanned_by: uuid,
}).strict();
export const issueQrTokenResponseSchema = z.object({ schema_version: z.literal(1), token: z.string().min(20).max(2048), expires_at: z.string().datetime() }).strict();
export const checkInResponseSchema = z.object({ schema_version: z.literal(1), outcome: z.enum(["checked_in", "already_checked_in"]), attendance: attendanceRecordSchema }).strict();
export const attendanceWorkspaceSchema = z.object({
  capabilities: z.object({ can_issue_token: z.boolean(), can_scan: z.boolean(), scan_scope: z.enum(["admin", "own_team"]).nullable(), can_view_identified_rows: z.boolean() }).strict(),
  total_count: z.number().int().nonnegative(), own_attendance: attendanceRecordSchema.nullable(), rows: z.array(attendanceRecordSchema),
}).strict();

export type IssueQrTokenResponse = z.infer<typeof issueQrTokenResponseSchema>;
export type MatchCheckInResponse = z.infer<typeof checkInResponseSchema>;
export type MatchAttendanceWorkspace = z.infer<typeof attendanceWorkspaceSchema>;
