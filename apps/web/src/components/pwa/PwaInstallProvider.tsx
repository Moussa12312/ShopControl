'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  PlusSquare,
  Share,
  Smartphone,
  Sparkles,
  X,
} from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

type DevicePlatform = 'android' | 'ios' | 'desktop';

interface PwaInstallContextValue {
  platform: DevicePlatform;
  isStandalone: boolean;
  isInAppBrowser: boolean;
  canPromptChrome: boolean;
  apkUrl: string;
  promptChromeInstall: () => Promise<boolean>;
  openIosGuide: () => void;
  closeIosGuide: () => void;
}

const APK_DOWNLOAD_URL = '/downloads/ShopControl.apk';

const PwaInstallContext = createContext<PwaInstallContextValue>({
  platform: 'desktop',
  isStandalone: false,
  isInAppBrowser: false,
  canPromptChrome: false,
  apkUrl: APK_DOWNLOAD_URL,
  promptChromeInstall: async () => false,
  openIosGuide: () => undefined,
  closeIosGuide: () => undefined,
});

export function usePwaInstall() {
  return useContext(PwaInstallContext);
}

export function PwaInstallProvider({ children }: { children: React.ReactNode }) {
  const [platform, setPlatform] = useState<DevicePlatform>('desktop');
  const [isStandalone, setIsStandalone] = useState(false);
  const [isInAppBrowser, setIsInAppBrowser] = useState(false);
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [iosModalOpen, setIosModalOpen] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const ua = window.navigator.userAgent || '';
    const isIos =
      /iPad|iPhone|iPod/.test(ua) ||
      (window.navigator.platform === 'MacIntel' && window.navigator.maxTouchPoints > 1);
    const isAndroid = /Android/i.test(ua);
    setPlatform(isIos ? 'ios' : isAndroid ? 'android' : 'desktop');

    setIsInAppBrowser(
      /FBAN|FBAV|Instagram|WhatsApp|Snapchat|BytedanceWebview|Line\/|MicroMessenger/i.test(ua),
    );

    const checkStandalone = () => {
      const standalone =
        window.matchMedia('(display-mode: standalone)').matches ||
        (window.navigator as unknown as { standalone?: boolean }).standalone === true ||
        document.referrer.startsWith('android-app://') ||
        /ShopControlApp\//i.test(ua);
      setIsStandalone(standalone);
    };
    checkStandalone();

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const onAppInstalled = () => {
      setDeferredPrompt(null);
      setIsStandalone(true);
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onAppInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onAppInstalled);
    };
  }, []);

  const promptChromeInstall = useCallback(async () => {
    if (!deferredPrompt) return false;
    try {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === 'accepted') {
        setDeferredPrompt(null);
        return true;
      }
      return false;
    } catch {
      return false;
    }
  }, [deferredPrompt]);

  const openIosGuide = useCallback(() => {
    setCopiedUrl(false);
    setIosModalOpen(true);
  }, []);

  const closeIosGuide = useCallback(() => {
    setIosModalOpen(false);
  }, []);

  const handleNativeShare = async () => {
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: 'ShopControl',
          text: 'Ajouter ShopControl sur l’écran d’accueil',
          url: window.location.origin,
        });
      } catch {
        // Utilisateur a fermé le menu Partager
      }
    }
  };

  const handleCopyUrl = async () => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      try {
        await navigator.clipboard.writeText(window.location.href);
        setCopiedUrl(true);
        setTimeout(() => setCopiedUrl(false), 2500);
      } catch {
        // Ignorer
      }
    }
  };

  return (
    <PwaInstallContext.Provider
      value={{
        platform,
        isStandalone,
        isInAppBrowser,
        canPromptChrome: Boolean(deferredPrompt),
        apkUrl: APK_DOWNLOAD_URL,
        promptChromeInstall,
        openIosGuide,
        closeIosGuide,
      }}
    >
      {children}

      {iosModalOpen ? (
        <div
          className="fixed inset-0 z-[120] flex items-end justify-center bg-slate-950/70 p-3 backdrop-blur-xs sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="ios-install-title"
          onClick={closeIosGuide}
        >
          <div
            className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-5 shadow-2xl sm:p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-forest-900 text-limeglow-400">
                  <Smartphone className="h-5 w-5" />
                </span>
                <div>
                  <h2 id="ios-install-title" className="text-base font-extrabold text-slate-900">
                    Ajouter ShopControl sur iPhone
                  </h2>
                  <p className="text-xs text-slate-500">
                    Accès direct sur l’écran d’accueil + notifications
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={closeIosGuide}
                aria-label="Fermer"
                className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {isInAppBrowser ? (
              <div className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-950">
                <p className="font-bold">Navigateur intégré détecté (WhatsApp / Facebook)</p>
                <p className="mt-1 leading-relaxed text-amber-900">
                  Sur iPhone, Apple autorise l’ajout à l’écran d’accueil uniquement depuis{' '}
                  <strong>Safari</strong>. Ouvrez ce lien dans Safari :
                </p>
                <button
                  type="button"
                  onClick={() => void handleCopyUrl()}
                  className="mt-2.5 inline-flex items-center gap-1.5 rounded-xl bg-amber-900 px-3 py-1.5 text-[11px] font-bold text-white"
                >
                  {copiedUrl ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedUrl ? 'Lien copié ! Ouvrez Safari' : 'Copier le lien pour Safari'}
                </button>
              </div>
            ) : null}

            <ol className="mt-4 space-y-2.5 text-xs text-slate-700">
              <li className="flex items-start gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-3">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-forest-900 text-[11px] font-extrabold text-limeglow-400">
                  1
                </span>
                <div>
                  <p className="font-bold text-slate-900">
                    Touchez le bouton Partager{' '}
                    <Share className="inline h-3.5 w-3.5 text-brand-700" aria-hidden="true" />
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    Dans la barre du bas de Safari (ou en haut sur iPad).
                  </p>
                </div>
              </li>
              <li className="flex items-start gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-3">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-forest-900 text-[11px] font-extrabold text-limeglow-400">
                  2
                </span>
                <div>
                  <p className="font-bold text-slate-900">
                    Choisissez « Sur l’écran d’accueil »{' '}
                    <PlusSquare className="inline h-3.5 w-3.5 text-brand-700" aria-hidden="true" />
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    Faites défiler les options vers le bas puis touchez <strong>Ajouter</strong>.
                  </p>
                </div>
              </li>
            </ol>

            <div className="mt-5 flex flex-col gap-2 sm:flex-row">
              {typeof navigator !== 'undefined' && typeof navigator.share === 'function' ? (
                <button
                  type="button"
                  onClick={() => void handleNativeShare()}
                  className="flex flex-1 items-center justify-center gap-2 rounded-full bg-forest-900 px-4 py-2.5 text-xs font-bold text-white hover:bg-forest-800"
                >
                  <Share className="h-3.5 w-3.5 text-limeglow-400" />
                  <span>Ouvrir Partager maintenant</span>
                </button>
              ) : null}
              <button
                type="button"
                onClick={closeIosGuide}
                className="flex-1 rounded-full border border-slate-200 px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
              >
                Compris
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </PwaInstallContext.Provider>
  );
}

/**
 * Boutons directs d'installation multi-plateforme :
 * - Android : Téléchargement direct de l'APK signée ShopControl.apk (+ Raccourci Chrome si disponible)
 * - iPhone / iPad : Bouton direct "Ajouter à l'écran d'accueil"
 */
export function InstallAppActions({
  variant = 'hero',
}: {
  variant?: 'hero' | 'compact' | 'sidebar';
}) {
  const { platform, isStandalone, canPromptChrome, apkUrl, promptChromeInstall, openIosGuide } =
    usePwaInstall();

  if (isStandalone) return null;

  if (variant === 'sidebar') {
    return (
      <div className="space-y-1.5 rounded-2xl border border-white/10 bg-white/5 p-3">
        <p className="text-[10px] font-bold uppercase tracking-wider text-limeglow-400">
          Application Mobile
        </p>
        {platform === 'ios' ? (
          <button
            type="button"
            onClick={openIosGuide}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-limeglow-400 px-3 py-2 text-xs font-extrabold text-forest-950 transition hover:bg-limeglow-300"
          >
            <PlusSquare className="h-3.5 w-3.5 shrink-0" />
            <span>Ajouter sur iPhone</span>
          </button>
        ) : (
          <div className="space-y-1.5">
            <a
              href={apkUrl}
              download="ShopControl.apk"
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-limeglow-400 px-3 py-2 text-xs font-extrabold text-forest-950 transition hover:bg-limeglow-300"
            >
              <Download className="h-3.5 w-3.5 shrink-0" />
              <span>Télécharger APK Android</span>
            </a>
            {canPromptChrome ? (
              <button
                type="button"
                onClick={() => void promptChromeInstall()}
                className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/10 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-white/15"
              >
                <Sparkles className="h-3 w-3 text-limeglow-400" />
                <span>Installer raccourci Chrome</span>
              </button>
            ) : null}
          </div>
        )}
      </div>
    );
  }

  if (variant === 'compact') {
    return (
      <div className="flex flex-wrap items-center justify-center gap-2">
        <a
          href={apkUrl}
          download="ShopControl.apk"
          className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-[11px] font-bold text-emerald-900 transition hover:bg-emerald-100"
        >
          <Download className="h-3.5 w-3.5 text-emerald-700" />
          <span>APK Android</span>
        </a>
        <button
          type="button"
          onClick={openIosGuide}
          className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-bold text-slate-800 transition hover:bg-slate-50"
        >
          <PlusSquare className="h-3.5 w-3.5 text-forest-800" />
          <span>Ajouter sur iPhone</span>
        </button>
        {canPromptChrome ? (
          <button
            type="button"
            onClick={() => void promptChromeInstall()}
            className="inline-flex items-center gap-1.5 rounded-full bg-forest-900 px-3 py-1.5 text-[11px] font-bold text-white transition hover:bg-forest-800"
          >
            <Smartphone className="h-3.5 w-3.5 text-limeglow-400" />
            <span>Installer sur Chrome</span>
          </button>
        ) : null}
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-2 pt-1">
      <a
        href={apkUrl}
        download="ShopControl.apk"
        className="inline-flex items-center gap-2 rounded-full border border-limeglow-400/50 bg-limeglow-400/15 px-4 py-2 text-xs font-bold text-limeglow-300 transition hover:bg-limeglow-400/25"
      >
        <Download className="h-3.5 w-3.5 shrink-0" />
        <span>Télécharger l’APK Android</span>
      </a>
      <button
        type="button"
        onClick={openIosGuide}
        className="inline-flex items-center gap-2 rounded-full border border-white/25 bg-white/10 px-4 py-2 text-xs font-bold text-white transition hover:bg-white/20"
      >
        <PlusSquare className="h-3.5 w-3.5 shrink-0 text-limeglow-400" />
        <span>Ajouter à l’écran (iPhone)</span>
      </button>
      {canPromptChrome ? (
        <button
          type="button"
          onClick={() => void promptChromeInstall()}
          className="inline-flex items-center gap-2 rounded-full border border-emerald-300/40 bg-emerald-500/20 px-4 py-2 text-xs font-bold text-emerald-100 transition hover:bg-emerald-500/30"
        >
          <Sparkles className="h-3.5 w-3.5 shrink-0 text-limeglow-400" />
          <span>Installer raccourci Chrome</span>
        </button>
      ) : null}
    </div>
  );
}
