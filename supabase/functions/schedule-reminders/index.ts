import { createClient } from "https://esm.sh/@supabase/supabase-js@2.95.0";
import { corsHeaders } from "https://esm.sh/@supabase/supabase-js@2.95.0/cors";

// Only the trusted scheduler (pg_cron / internal invoker) may run this.
// Accept either a service-role JWT or a shared internal secret header.
function isAuthorizedInternal(req: Request): boolean {
  const internalSecret = Deno.env.get('INTERNAL_PUSH_SECRET') ?? '';
  const provided = req.headers.get('x-internal-secret') ?? '';
  if (internalSecret && provided && provided === internalSecret) return true;

  const auth = req.headers.get('Authorization') ?? '';
  if (!auth.toLowerCase().startsWith('bearer ')) return false;
  const token = auth.slice(7).trim();
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  if (serviceRoleKey && token === serviceRoleKey) return true;

  return false;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  if (!isAuthorizedInternal(req)) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), {
      status: 401,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  try {
    const admin = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    );

    const { data: maintenance, error: maintenanceError } = await admin
      .rpc('get_release_maintenance_state')
      .maybeSingle();
    if (maintenanceError) throw new Error('Maintenance state unavailable');
    if (maintenance?.active) {
      return new Response(JSON.stringify({ error: 'FAWZ_RELEASE_MAINTENANCE' }), {
        status: 503,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Operator preview only. Calendar alerts belong to the player's own device.
    const start = Math.floor(Date.now() / 60_000) * 60_000 + 15 * 60_000;
    const { count, error } = await admin.from('tournament_matches')
      .select('id', { count: 'exact', head: true })
      .eq('status', 'scheduled')
      .gte('scheduled_at', new Date(start).toISOString())
      .lt('scheduled_at', new Date(start + 60_000).toISOString());
    if (error) throw error;
    return Response.json({ ok: true, preview: true, scheduled: count ?? 0, notificationsSent: 0 }, { headers: corsHeaders });
  } catch {
    return Response.json({ error: 'Match preview unavailable' }, { status: 500, headers: corsHeaders });
  }
});
