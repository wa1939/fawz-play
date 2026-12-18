// Provider-independent suppression + send logging (tables created by the
// email_operational_tables migration; recipients are redacted by a DB trigger).
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';

export type SendStatus = 'pending' | 'sent' | 'suppressed' | 'failed' | 'rate_limited' | 'bounced' | 'complained' | 'dlq';

export interface SendLogEntry {
  messageId?: string | null;
  templateName: string;
  recipientEmail: string;
  status: SendStatus;
  errorMessage?: string | null;
  metadata?: Record<string, unknown> | null;
}

export async function isRecipientSuppressed(client: SupabaseClient, email: string): Promise<boolean> {
  const { data } = await client
    .from('suppressed_emails')
    .select('email')
    .eq('email', email.trim().toLowerCase())
    .maybeSingle();
  return !!data;
}

/** Best-effort: logging must never break sending. Recipients are redacted at rest by trigger. */
export async function recordSend(client: SupabaseClient | null, entry: SendLogEntry): Promise<void> {
  if (!client) return;
  const { error } = await client.from('email_send_log').insert({
    message_id: entry.messageId ?? null,
    template_name: entry.templateName,
    recipient_email: entry.recipientEmail,
    status: entry.status,
    error_message: entry.errorMessage ?? null,
    metadata: entry.metadata ?? null,
  });
  if (error) console.error('email_send_log write failed', { code: error.code });
}

export function makeLoggingClient(client: SupabaseClient | null): SupabaseClient | null {
  return client;
}
