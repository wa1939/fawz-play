import { supabase } from "@/integrations/supabase/client";
import { attendanceWorkspaceSchema, checkInResponseSchema, issueQrTokenResponseSchema } from "./contracts";

export async function issueQrToken() {
  const { data, error } = await supabase.functions.invoke("issue-qr-token", { body: {} });
  if (error) throw error;
  return issueQrTokenResponseSchema.parse(data);
}
export async function checkInMatch(matchId: string, token: string) {
  const { data, error } = await supabase.functions.invoke("match-check-in", { body: { schema_version: 1, match_id: matchId, token } });
  if (error) throw error;
  return checkInResponseSchema.parse(data);
}
export async function fetchAttendanceWorkspace(matchId: string) {
  const { data, error } = await supabase.rpc("get_match_attendance_workspace" as never, { p_match_id: matchId } as never);
  if (error) throw error;
  return attendanceWorkspaceSchema.parse(data);
}
