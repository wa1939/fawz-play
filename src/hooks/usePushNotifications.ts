import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';

export type PushStatus =
  | 'loading'
  | 'unsupported'
  | 'ios-needs-install'
  | 'denied'
  | 'enabled'
  | 'disabled';

export type PushAction = 'enable' | 'disable';
export type PushError = PushAction | 'detect';

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  const arr = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) arr[i] = raw.charCodeAt(i);
  return arr;
}

function arrayBufferToB64(buffer: ArrayBuffer | null): string {
  if (!buffer) return '';
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i += 1) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

function isIos(): boolean {
  const userAgent = navigator.userAgent || '';
  const modernIPad = navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
  return (/iPad|iPhone|iPod/.test(userAgent) || modernIPad)
    && !(window as Window & { MSStream?: unknown }).MSStream;
}

function isStandalone(): boolean {
  return (
    window.matchMedia?.('(display-mode: standalone)').matches
    || (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

function isInIframe(): boolean {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

function unavailableStatus(): Extract<PushStatus, 'unsupported' | 'ios-needs-install' | 'denied'> | null {
  if (isInIframe()) return 'unsupported';
  if (isIos() && !isStandalone()) return 'ios-needs-install';
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    return 'unsupported';
  }
  if (Notification.permission === 'denied') return 'denied';
  return null;
}

async function persistSubscription(subscription: PushSubscription): Promise<void> {
  const json = subscription.toJSON();
  const p256dh = json.keys?.p256dh ?? arrayBufferToB64(subscription.getKey('p256dh'));
  const authKey = json.keys?.auth ?? arrayBufferToB64(subscription.getKey('auth'));
  const { error } = await supabase.functions.invoke('save-push-subscription', {
    body: {
      endpoint: subscription.endpoint,
      p256dh,
      auth_key: authKey,
      user_agent: navigator.userAgent,
    },
  });
  if (error) throw error;
}

export function usePushNotifications() {
  const [status, setStatus] = useState<PushStatus>('loading');
  const [busy, setBusy] = useState(false);
  const [pendingAction, setPendingAction] = useState<PushAction | null>(null);
  const [error, setError] = useState<PushError | null>(null);

  const detect = useCallback(async () => {
    setError(null);
    setStatus('loading');
    const unavailable = unavailableStatus();
    if (unavailable) {
      setStatus(unavailable);
      return;
    }

    try {
      const registration = await navigator.serviceWorker.getRegistration();
      const subscription = await registration?.pushManager.getSubscription();
      if (!subscription) {
        setStatus('disabled');
        return;
      }

      // Reconcile on every mount so an existing browser subscription cannot be
      // shown as enabled while its server row is missing or stale.
      await persistSubscription(subscription);
      setStatus('enabled');
    } catch {
      setStatus('disabled');
      setError('detect');
    }
  }, []);

  useEffect(() => {
    void detect();
  }, [detect]);

  const enable = useCallback(async () => {
    const unavailable = unavailableStatus();
    if (unavailable) {
      setError(null);
      setStatus(unavailable);
      return false;
    }

    setBusy(true);
    setPendingAction('enable');
    setError(null);
    let createdSubscription: PushSubscription | null = null;
    let reusedSubscription = false;

    try {
      // Permission must be requested synchronously from the athlete's tap on
      // Chrome for Android, before service-worker or network awaits.
      const permission = Notification.permission === 'granted'
        ? 'granted'
        : await Notification.requestPermission();
      if (permission !== 'granted') {
        setStatus(permission === 'denied' ? 'denied' : 'disabled');
        return false;
      }

      let registration = await navigator.serviceWorker.getRegistration();
      if (!registration) registration = await navigator.serviceWorker.register('/sw.js');
      await navigator.serviceWorker.ready;

      const { data: keyData, error: keyError } = await supabase.functions.invoke('get-vapid-public-key');
      if (keyError || !keyData?.publicKey) throw new Error('VAPID key unavailable');

      let subscription = await registration.pushManager.getSubscription();
      if (!subscription) {
        const appServerKey = urlBase64ToUint8Array(keyData.publicKey);
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: appServerKey.buffer.slice(
            appServerKey.byteOffset,
            appServerKey.byteOffset + appServerKey.byteLength,
          ) as ArrayBuffer,
        });
        createdSubscription = subscription;
      } else {
        reusedSubscription = true;
      }

      await persistSubscription(subscription);

      setStatus('enabled');
      return true;
    } catch {
      if (createdSubscription) {
        try {
          const rolledBack = await createdSubscription.unsubscribe();
          setStatus(rolledBack ? 'disabled' : 'enabled');
        } catch {
          setStatus('enabled');
        }
      } else {
        setStatus(reusedSubscription ? 'enabled' : 'disabled');
      }
      setError('enable');
      return false;
    } finally {
      setBusy(false);
      setPendingAction(null);
    }
  }, []);

  const disable = useCallback(async () => {
    const unavailable = unavailableStatus();
    if (unavailable) {
      setError(null);
      setStatus(unavailable);
      return false;
    }

    setBusy(true);
    setPendingAction('disable');
    setError(null);
    try {
      const registration = await navigator.serviceWorker.getRegistration();
      const subscription = await registration?.pushManager.getSubscription();
      if (!subscription) {
        setStatus('disabled');
        return true;
      }

      const { error: deleteError } = await supabase.functions.invoke('save-push-subscription', {
        body: { endpoint: subscription.endpoint, unsubscribe: true },
      });
      if (deleteError) throw deleteError;

      const unsubscribed = await subscription.unsubscribe();
      if (!unsubscribed) throw new Error('Browser subscription remained active');
      setStatus('disabled');
      return true;
    } catch {
      setStatus('enabled');
      setError('disable');
      return false;
    } finally {
      setBusy(false);
      setPendingAction(null);
    }
  }, []);

  return {
    status,
    busy,
    pendingAction,
    error,
    enable,
    disable,
    refresh: detect,
    isIos: isIos(),
    isStandalone: isStandalone(),
  };
}
