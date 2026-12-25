'use client';

import React from 'react';
import Link from 'next/link';
import { ArrowLeft, LogIn, Sparkles, Store } from 'lucide-react';
import { InstallAppActions } from '@/components/pwa/PwaInstallProvider';

export type AuthTabKey = 'login' | 'register' | 'partner';

interface AuthCenteredLayoutProps {
  activeTab: AuthTabKey;
  maxWidth?: 'sm' | 'lg';
  badge?: React.ReactNode;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}

const AUTH_TABS: Array<{
  key: AuthTabKey;
  href: string;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    key: 'login',
    href: '/login',
    label: 'Se connecter',
    shortLabel: 'Connexion',
    icon: LogIn,
  },
  {
    key: 'register',
    href: '/register',
    label: 'Créer un compte',
    shortLabel: 'Créer boutique',
    icon: Store,
  },
  {
    key: 'partner',
    href: '/partners/register',
    label: 'Devenir partenaire',
    shortLabel: 'Partenaire',
    icon: Sparkles,
  },
];

/**
 * Mise en page centrée unifiée pour les pages d'authentification et d'inscription
 * (/login, /register, /partners/register) sans panneau latéral.
 */
export function AuthCenteredLayout({
  activeTab,
  maxWidth = 'sm',
  badge,
  title,
  subtitle,
  children,
  footer,
}: AuthCenteredLayoutProps) {
  const containerWidth = maxWidth === 'lg' ? 'max-w-[680px]' : 'max-w-[448px]';

  return (
    <div className="relative min-h-screen w-full overflow-x-hidden bg-[#eef4f1] text-slate-900">
      {/* Bandeau atmosphérique Obsidian Emerald en arrière-plan */}
      <div
        aria-hidden="true"
        className="obsidian-hero pointer-events-none absolute inset-x-0 top-0 h-[270px] sm:h-[310px]"
      >
        <div className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-[#eef4f1] to-transparent" />
      </div>

      {/* Conteneur principal parfaitement centré */}
      <div
        className="relative z-10 mx-auto flex min-h-screen w-full flex-col items-center justify-center px-3.5 pb-8 sm:px-6 sm:py-10"
        style={{ paddingTop: 'max(1.25rem, env(safe-area-inset-top, 0px))' }}
      >
        <div className={`w-full ${containerWidth}`}>
          {/* En-tête de marque centré */}
          <div className="mb-5 flex flex-col items-center text-center sm:mb-6">
            <Link
              href="/"
              className="group inline-flex items-center gap-3 rounded-2xl px-2 py-1 transition hover:opacity-95"
            >
              <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-brand-400 via-brand-500 to-forest-800 text-sm font-black tracking-tight text-white shadow-md ring-1 ring-white/25 transition group-hover:scale-[1.03]">
                SC
              </span>
              <div className="text-left">
                <p className="text-lg font-extrabold leading-none tracking-tight text-white">
                  ShopControl
                </p>
                <p className="mt-1 text-[11px] font-medium text-emerald-200/80">
                  Gestion Commerciale & Vitrine QR
                </p>
              </div>
            </Link>

            {/* Sélecteur unifié entre Connexion / Créer un compte / Partenaire */}
            <nav
              aria-label="Navigation authentification"
              className="mt-4 inline-flex w-full max-w-md items-center justify-between gap-1 rounded-full border border-white/15 bg-forest-950/75 p-1 shadow-sm backdrop-blur-md sm:w-auto"
            >
              {AUTH_TABS.map((tab) => {
                const Icon = tab.icon;
                const isActive = activeTab === tab.key;
                return (
                  <Link
                    key={tab.key}
                    href={tab.href}
                    className={`flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-3 py-2 text-[11px] font-bold transition sm:flex-initial sm:px-4 sm:text-xs ${
                      isActive
                        ? 'bg-white text-forest-950 shadow-sm'
                        : 'text-emerald-100/85 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    <Icon
                      className={`h-3.5 w-3.5 shrink-0 ${
                        isActive ? 'text-brand-600' : 'text-limeglow-400/90'
                      }`}
                    />
                    <span className="sm:hidden">{tab.shortLabel}</span>
                    <span className="hidden sm:inline">{tab.label}</span>
                  </Link>
                );
              })}
            </nav>
          </div>

          {/* Carte centrale du formulaire */}
          <main className="w-full rounded-[24px] border border-slate-200/90 bg-white p-5 shadow-[0_24px_60px_-15px_rgba(5,20,19,0.16)] sm:rounded-[28px] sm:p-8">
            <div className="text-center">
              {badge ? <div className="mb-3 flex justify-center">{badge}</div> : null}
              <h1 className="text-xl font-extrabold tracking-tight text-slate-900 sm:text-2xl">
                {title}
              </h1>
              {subtitle ? (
                <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-slate-500 sm:text-[13px]">
                  {subtitle}
                </p>
              ) : null}
            </div>

            <div className="my-5 h-px bg-gradient-to-r from-transparent via-slate-200/90 to-transparent sm:my-6" />

            {children}
          </main>

          {/* Pied de page discret et cohérent */}
          <footer className="mt-5 space-y-3 text-center">
            {footer}
            <InstallAppActions variant="compact" />
            <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 text-[11px] text-slate-500">
              <Link
                href="/"
                className="inline-flex items-center gap-1 font-semibold text-slate-600 transition hover:text-forest-900"
              >
                <ArrowLeft className="h-3 w-3" />
                <span>Accueil ShopControl</span>
              </Link>
              <span aria-hidden="true" className="text-slate-300">
                •
              </span>
              <span>
                Propulsé par{' '}
                <sub className="bottom-[-0.14em] text-[10px] font-semibold tracking-wide text-slate-600">
                  Chakir’s Entreprise
                </sub>
              </span>
            </div>
          </footer>
        </div>
      </div>
    </div>
  );
}
