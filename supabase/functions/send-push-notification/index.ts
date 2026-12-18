import { createClient } from "https://esm.sh/@supabase/supabase-js@2.95.0";
import { corsHeaders } from "https://esm.sh/@supabase/supabase-js@2.95.0/cors";
import webpush from "https://esm.sh/web-push@3.6.7";
import { authorizePushRequest } from "../_shared/authorize-push.ts";
import { APP_NAME } from "../_shared/email/config.ts";

const VAPID_PUBLIC = Deno.env.get('VAPID_PUBLIC_KEY') ?? '';
const VAPID_PRIVATE = Deno.env.get('VAPID_PRIVATE_KEY') ?? '';
const VAPID_SUBJECT = Deno.env.get('VAPID_SUBJECT') ?? 'mailto:admin@example.com';
const INTERNAL_PUSH_SECRET = Deno.env.get('INTERNAL_PUSH_SECRET') ?? '';

if (VAPID_PUBLIC && VAPID_PRIVATE) {
  webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC, VAPID_PRIVATE);
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  try {
    const body = await req.json().catch(() => ({}));
    const admin = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    );
    const authorization = await authorizePushRequest({
      authorization: req.headers.get('Authorization'),
      internalAuthorization: req.headers.get('x-internal-push-secret'),
      internalSecret: INTERNAL_PUSH_SECRET,
      body,
    }, {
      verifyBearer: async (token) => {
        const { data, error } = await admin.auth.getUser(token);
        return error ? null : data.user?.id ?? null;
      },
      isAdmin: async (userId) => {
        const { data, error } = await admin
          .from('user_roles')
          .select('user_id')
          .eq('user_id', userId)
          .eq('role', 'admin')
          .maybeSingle();
        return !error && !!data;
      },
    });
    if (!authorization.ok) {
      return new Response(JSON.stringify({ error: authorization.error }), {
        status: authorization.status,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (!VAPID_PUBLIC || !VAPID_PRIVATE) {
      return new Response(JSON.stringify({ error: 'Push delivery is not configured' }), {
        status: 503, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const testSelf = authorization.mode === 'test_self';
    const notificationId = authorization.mode === 'notification'
      ? authorization.notificationId
      : undefined;
    const resolvedUserIds = testSelf ? [authorization.userId] : undefined;

    // Build payload
    let payload: Record<string, unknown>;
    if (notificationId) {
      const { data: notif, error } = await admin
        .from('notifications').select('*').eq('id', notificationId).single();
      if (error || !notif) {
        return new Response(JSON.stringify({ error: 'notification not found' }), {
          status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
      // Extract first http(s) URL from body to use as the click target
      const combinedBody = `${notif.body_ar ?? ''}\n${notif.body_en ?? ''}`;
      const urlMatch = combinedBody.match(/https?:\/\/[^\s<>"')]+/);
      const clickUrl = urlMatch ? urlMatch[0] : '/notifications';
      payload = {
        title: notif.title_ar || notif.title_en || APP_NAME,
        title_ar: notif.title_ar,
        title_en: notif.title_en,
        body: notif.body_ar || notif.body_en || '',
        body_ar: notif.body_ar,
        body_en: notif.body_en,
        url: clickUrl,
        tag: `notif-${notif.id}`,
        requireInteraction: notif.priority === 'high',
        dir: 'rtl',
        lang: 'ar',
        data: { notificationId: notif.id, type: notif.type, priority: notif.priority },
      };
    } else if (testSelf) {
      payload = {
        title: `✅ ${APP_NAME} — تجربة الإشعارات`,
        body: 'وصلك هذا التنبيه؟ ممتاز! نظام الإشعارات يعمل بشكل صحيح.\nTest notification — your device is receiving push alerts correctly.',
        url: '/notifications',
        tag: 'fawz-test',
        dir: 'rtl',
        lang: 'ar',
      };
    } else {
      return new Response(JSON.stringify({ error: 'Unsupported delivery mode' }), {
        status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Load subscriptions
    let q = admin.from('push_subscriptions').select('id, endpoint, p256dh, auth_key, user_id');
    if (resolvedUserIds && resolvedUserIds.length) q = q.in('user_id', resolvedUserIds);
    const { data: subs, error: subsErr } = await q;
    if (subsErr) throw subsErr;

    if (!subs?.length) {
      return new Response(JSON.stringify({ ok: true, sent: 0, removed: 0, total: 0 }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const json = JSON.stringify(payload);
    const priority = String((payload as any)?.data?.priority ?? (payload as any)?.priority ?? 'normal');
    const isUrgent = testSelf || priority === 'high' || String((payload as any)?.tag ?? '').includes('reminder');
    let sent = 0, removed = 0;
    const deadIds: string[] = [];

    await Promise.all(subs.map(async (s) => {
      try {
        await webpush.sendNotification({
          endpoint: s.endpoint,
          keys: { p256dh: s.p256dh, auth: s.auth_key },
        }, json, {
          TTL: isUrgent ? 60 * 15 : 60 * 60 * 24,
          urgency: isUrgent ? 'high' : 'normal',
        });
        sent++;
      } catch (err: any) {
        const code = err?.statusCode;
        if (code === 404 || code === 410) {
          deadIds.push(s.id);
        } else {
          console.error('[push] send error', code, err?.body || err?.message);
        }
      }
    }));

    if (deadIds.length) {
      await admin.from('push_subscriptions').delete().in('id', deadIds);
      removed = deadIds.length;
    }

    return new Response(JSON.stringify({ ok: true, sent, removed, total: subs.length }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (e) {
    console.error('[send-push] fatal', e);
    return new Response(JSON.stringify({ error: (e as Error).message }), {
      status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
