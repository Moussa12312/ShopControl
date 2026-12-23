import { apiFetch } from '@/lib/api-client';

export type PushUiStatus =
  | 'unsupported'
  | 'ios_install_required'
  | 'denied'
  | 'prompt'
  | 'enabled';

function urlBase64ToUint8Array(base64String: string): ArrayBuffer {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray.buffer;
}

export function isIosDeviceNeedingInstall(): boolean {
  if (typeof window === 'undefined') return false;
  const ua = window.navigator.userAgent || '';
  const isIos =
    /iPad|iPhone|iPod/.test(ua) ||
    (window.navigator.platform === 'MacIntel' && window.navigator.maxTouchPoints > 1);
  if (!isIos) return false;
  const isStandalone =
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true;
  return !isStandalone;
}

export function isWebPushSupported(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window &&
    window.isSecureContext
  );
}

function detectDeviceLabel(): string {
  if (typeof window === 'undefined') return 'Appareil ShopControl';
  const ua = window.navigator.userAgent || '';
  if (/iPhone/i.test(ua)) return 'iPhone';
  if (/iPad/i.test(ua)) return 'iPad';
  if (/Android/i.test(ua)) return 'Téléphone Android';
  if (/Windows/i.test(ua)) return 'PC Windows';
  if (/Mac OS X/i.test(ua)) return 'Mac';
  return 'Navigateur';
}

export async function getCurrentPushUiState(): Promise<PushUiStatus> {
  if (typeof window === 'undefined') return 'unsupported';
  if (isIosDeviceNeedingInstall()) return 'ios_install_required';
  if (!isWebPushSupported()) return 'unsupported';
  if (Notification.permission === 'denied') return 'denied';

  try {
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    if (Notification.permission === 'granted' && sub) {
      return 'enabled';
    }
  } catch {
    // ignore
  }
  return 'prompt';
}

export async function syncExistingPushSubscriptionSilently(): Promise<boolean> {
  if (typeof window === 'undefined' || !isWebPushSupported()) return false;
  if (Notification.permission !== 'granted') return false;

  try {
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    if (!sub) return false;
    const json = sub.toJSON();
    if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) return false;
    await apiFetch('/notifications/push/subscribe', {
      method: 'POST',
      body: {
        endpoint: json.endpoint,
        keys: { p256dh: json.keys.p256dh, auth: json.keys.auth },
        deviceLabel: detectDeviceLabel(),
      },
    });
    return true;
  } catch {
    return false;
  }
}

export async function enableWebPushNotifications(): Promise<{
  status: PushUiStatus;
  activeCount?: number;
}> {
  if (isIosDeviceNeedingInstall()) {
    return { status: 'ios_install_required' };
  }
  if (!isWebPushSupported()) {
    return { status: 'unsupported' };
  }

  const permission =
    Notification.permission === 'granted'
      ? 'granted'
      : await Notification.requestPermission();

  if (permission !== 'granted') {
    return { status: permission === 'denied' ? 'denied' : 'prompt' };
  }

  const { publicKey } = await apiFetch<{ publicKey: string }>(
    '/notifications/push/vapid-public-key',
  );
  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(publicKey),
    });
  }

  const json = sub.toJSON();
  if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) {
    throw new Error('Abonnement Push navigateur incomplet.');
  }

  const res = await apiFetch<{ ok: boolean; activeCount: number }>(
    '/notifications/push/subscribe',
    {
      method: 'POST',
      body: {
        endpoint: json.endpoint,
        keys: {
          p256dh: json.keys.p256dh,
          auth: json.keys.auth,
        },
        deviceLabel: detectDeviceLabel(),
      },
    },
  );

  return { status: 'enabled', activeCount: res.activeCount };
}

export async function disableWebPushNotifications(): Promise<void> {
  if (typeof window === 'undefined' || !isWebPushSupported()) return;
  const reg = await navigator.serviceWorker.ready;
  const sub = await reg.pushManager.getSubscription();
  if (sub) {
    const endpoint = sub.endpoint;
    await sub.unsubscribe().catch(() => undefined);
    await apiFetch('/notifications/push/subscribe', {
      method: 'DELETE',
      body: { endpoint },
    }).catch(() => undefined);
  }
}

export async function sendTestWebPush(): Promise<{
  sent: number;
  failed: number;
  removed: number;
  activeCount: number;
}> {
  return apiFetch('/notifications/push/test', { method: 'POST' });
}
