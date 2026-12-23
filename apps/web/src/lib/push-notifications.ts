import { apiFetch } from '@/lib/api-client';

export type PushUiStatus =
  | 'unsupported'
  | 'ios_install_required'
  | 'denied'
  | 'prompt'
  | 'enabled';

const MANUAL_DISABLE_STORAGE_KEY = 'shopcontrol_push_manually_disabled';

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

function arrayBufferToBase64Url(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return window.btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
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

async function subscribeWithServerKey(reg: ServiceWorkerRegistration, publicKey: string) {
  let sub = await reg.pushManager.getSubscription();
  if (sub && sub.options?.applicationServerKey) {
    const currentKey = arrayBufferToBase64Url(sub.options.applicationServerKey);
    if (currentKey !== publicKey) {
      await sub.unsubscribe().catch(() => undefined);
      sub = null;
    }
  }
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

  return apiFetch<{ ok: boolean; activeCount: number }>(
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
}

export async function getCurrentPushUiState(): Promise<PushUiStatus> {
  if (typeof window === 'undefined') return 'unsupported';
  if (isIosDeviceNeedingInstall()) return 'ios_install_required';
  if (!isWebPushSupported()) return 'unsupported';
  if (Notification.permission === 'denied') return 'denied';

  if (
    Notification.permission === 'granted' &&
    window.localStorage.getItem(MANUAL_DISABLE_STORAGE_KEY) !== '1'
  ) {
    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (sub) return 'enabled';
    } catch {
      // ignore
    }
  }
  return 'prompt';
}

/**
 * Si la permission est déjà accordée et non coupée manuellement, garantit que
 * l'appareil possède un abonnement Push à jour avec la clé VAPID active du serveur.
 */
export async function syncOrEnsurePushSubscription(): Promise<PushUiStatus> {
  if (typeof window === 'undefined') return 'unsupported';
  if (isIosDeviceNeedingInstall()) return 'ios_install_required';
  if (!isWebPushSupported()) return 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  if (Notification.permission !== 'granted') return 'prompt';
  if (window.localStorage.getItem(MANUAL_DISABLE_STORAGE_KEY) === '1') {
    return 'prompt';
  }

  try {
    const [{ publicKey }, reg] = await Promise.all([
      apiFetch<{ publicKey: string }>('/notifications/push/vapid-public-key'),
      navigator.serviceWorker.ready,
    ]);
    await subscribeWithServerKey(reg, publicKey);
    return 'enabled';
  } catch {
    return 'prompt';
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

  if (typeof window !== 'undefined') {
    window.localStorage.removeItem(MANUAL_DISABLE_STORAGE_KEY);
  }

  const permission =
    Notification.permission === 'granted'
      ? 'granted'
      : await Notification.requestPermission();

  if (permission !== 'granted') {
    return { status: permission === 'denied' ? 'denied' : 'prompt' };
  }

  const [{ publicKey }, reg] = await Promise.all([
    apiFetch<{ publicKey: string }>('/notifications/push/vapid-public-key'),
    navigator.serviceWorker.ready,
  ]);
  const res = await subscribeWithServerKey(reg, publicKey);

  return { status: 'enabled', activeCount: res.activeCount };
}

export async function disableWebPushNotifications(): Promise<void> {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(MANUAL_DISABLE_STORAGE_KEY, '1');
  if (!isWebPushSupported()) return;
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
  errors?: string[];
}> {
  return apiFetch('/notifications/push/test', { method: 'POST' });
}
