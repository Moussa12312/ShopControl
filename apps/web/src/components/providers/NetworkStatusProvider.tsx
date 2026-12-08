'use client';

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Sparkles, X } from 'lucide-react';
import { API_BASE_URL } from '@/lib/api-client';

interface NetworkStatusContextValue {
  isOnline: boolean;
  apiReachable: boolean;
  lastCheckedAt: string | null;
  updateAvailable: boolean;
  relaunchApp: () => Promise<void>;
}

const NetworkStatusContext = createContext<NetworkStatusContextValue>({
  isOnline: true,
  apiReachable: true,
  lastCheckedAt: null,
  updateAvailable: false,
  relaunchApp: async () => undefined,
});

export function NetworkStatusProvider({ children }: { children: React.ReactNode }) {
  const [isOnline, setIsOnline] = useState(true);
  const [apiReachable, setApiReachable] = useState(true);
  const [lastCheckedAt, setLastCheckedAt] = useState<string | null>(null);
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [reloading, setReloading] = useState(false);

  const initialBootTimeRef = useRef<number | null>(null);
  const waitingWorkerRef = useRef<ServiceWorker | null>(null);

  const relaunchApp = useCallback(async () => {
    if (typeof window === 'undefined' || reloading) return;
    setReloading(true);
    try {
      if (waitingWorkerRef.current) {
        waitingWorkerRef.current.postMessage({ type: 'SKIP_WAITING' });
      }
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(
          keys
            .filter((k) => k.startsWith('shopcontrol-shell-'))
            .map((k) => caches.delete(k)),
        );
      }
    } catch {
      // Ignore cache cleanup errors and reload anyway
    }
    window.location.reload();
  }, [reloading]);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    // Enregistrement du Service Worker PWA (Option B) + détection immédiate de nouvelle version en attente
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker
        .register('/sw.js', { updateViaCache: 'none' })
        .then((reg) => {
          if (reg.waiting) {
            waitingWorkerRef.current = reg.waiting;
            setUpdateAvailable(true);
          }
          reg.addEventListener('updatefound', () => {
            const installing = reg.installing;
            if (!installing) return;
            installing.addEventListener('statechange', () => {
              if (installing.state === 'installed' && navigator.serviceWorker.controller) {
                waitingWorkerRef.current = installing;
                setUpdateAvailable(true);
              }
            });
          });
          void reg.update();
        })
        .catch(() => undefined);
    }

    const updateOnline = () => setIsOnline(navigator.onLine);
    updateOnline();

    const probeApi = async () => {
      if (!navigator.onLine) {
        setApiReachable(false);
        return;
      }
      try {
        const res = await fetch(`${API_BASE_URL}/health`, {
          cache: 'no-store',
          credentials: 'omit',
        });
        setApiReachable(res.ok);
        if (res.ok) {
          setLastCheckedAt(new Date().toISOString());
          const data = (await res.json().catch(() => null)) as
            | { serverBootTime?: number }
            | null;
          if (data && typeof data.serverBootTime === 'number') {
            if (initialBootTimeRef.current === null) {
              initialBootTimeRef.current = data.serverBootTime;
            } else if (data.serverBootTime > initialBootTimeRef.current) {
              setUpdateAvailable(true);
            }
          }
        }
      } catch {
        setApiReachable(false);
      }
    };

    window.addEventListener('online', updateOnline);
    window.addEventListener('offline', updateOnline);
    void probeApi();
    const timer = window.setInterval(probeApi, 30_000);

    return () => {
      window.removeEventListener('online', updateOnline);
      window.removeEventListener('offline', updateOnline);
      window.clearInterval(timer);
    };
  }, []);

  return (
    <NetworkStatusContext.Provider
      value={{ isOnline, apiReachable, lastCheckedAt, updateAvailable, relaunchApp }}
    >
      {children}

      {/* Bannière globale non-intrusive sur tous les écrans (POS, Back-Office, Vitrine) */}
      {updateAvailable ? (
        <aside
          role="status"
          aria-live="polite"
          className="no-print fixed bottom-16 right-3 z-[9990] flex max-w-sm items-center gap-3 rounded-2xl border border-limeglow-400/40 bg-forest-900/95 p-3.5 text-white shadow-2xl backdrop-blur-md sm:bottom-6 sm:right-6 sm:max-w-md"
        >
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-limeglow-400/20 text-limeglow-300 ring-1 ring-limeglow-400/30">
            <Sparkles className="h-5 w-5 animate-pulse text-limeglow-400" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-bold text-white">Mise à jour prête !</p>
            <p className="text-[11px] text-emerald-100/80">
              Votre travail en cours reste intact. Relancez quand vous avez terminé.
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              disabled={reloading}
              onClick={() => void relaunchApp()}
              className="rounded-xl bg-limeglow-400 px-3 py-1.5 text-xs font-bold text-forest-950 shadow-lime transition hover:bg-limeglow-300 active:scale-95 disabled:opacity-60"
            >
              {reloading ? 'Relance…' : 'Relancer'}
            </button>
            <button
              type="button"
              onClick={() => setUpdateAvailable(false)}
              aria-label="Fermer la notification de mise à jour"
              className="rounded-lg p-1 text-emerald-200/60 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </aside>
      ) : null}
    </NetworkStatusContext.Provider>
  );
}

export function useNetworkStatus() {
  return useContext(NetworkStatusContext);
}
