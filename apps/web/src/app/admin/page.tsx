'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Banknote,
  Building2,
  ChevronRight,
  Crown,
  Database,
  MessageSquare,
  Plus,
  Share2,
  ShieldCheck,
  Store,
  User,
} from 'lucide-react';
import { formatXof } from '@shopcontrol/shared';
import { apiFetch, ApiError } from '@/lib/api-client';
import { useAuth } from '@/components/providers/AuthProvider';
import { AppShell } from '@/components/layout/AppShell';
import { HealthBarPill } from '@/components/ui/AnalyticsChart';
import { ErrorState, LoadingSkeleton } from '@/components/ui/StateViews';

interface AdminDashboardData {
  merchants: {
    total: number;
    ACTIVE: number;
    PAST_DUE: number;
    SUSPENDED: number;
    TERMINATED: number;
  };
  shops: {
    total: number;
    ACTIVE: number;
    SUSPENDED: number;
    dbReady: number;
    dbFailed: number;
  };
  security: {
    activeSessionsCount: number;
    activeSupportGrantsCount: number;
  };
  finances?: {
    grossCollectedXof: number;
    refundsProcessedXof: number;
    commissionsTotalXof: number;
    domainExpensesXof: number;
    serverExpensesXof: number;
    totalExpensesXof: number;
    netProfitXof: number;
    pendingRenewalsCount: number;
    pendingRefundsCount: number;
  };
}

export default function AdminDashboardPage() {
  const { user } = useAuth();
  const [data, setData] = useState<AdminDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<AdminDashboardData>('/admin/dashboard');
      setData(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Impossible de charger le tableau de bord.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const dbHealth: 'OK' | 'CRITICAL' = (data?.shops.dbFailed ?? 0) > 0 ? 'CRITICAL' : 'OK';

  const heroSection = (
    <div className="space-y-4 sm:space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-4">
        <div className="min-w-0">
          <h1 className="text-xl font-bold tracking-tight text-white sm:text-[26px]">
            Bonjour {user?.fullName.split(' ')[0] || 'Admin'} !
          </h1>
          <p className="mt-0.5 text-xs text-emerald-200/70">
            Supervision plateforme ShopControl · Pilotage global & bases boutiques dédiées
          </p>
        </div>
        <Link
          href="/admin/merchants"
          className="inline-flex w-full items-center justify-center gap-1.5 rounded-full bg-white px-4 py-2 text-xs font-bold text-forest-900 shadow-sm hover:bg-emerald-50 sm:w-auto"
        >
          <span>Nouveau marchand</span>
          <Plus className="h-4 w-4 stroke-[2.5]" />
        </Link>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:gap-3.5 xl:grid-cols-4">
        <Link
          href="/admin/merchants"
          className="min-w-0 rounded-2xl border border-white/10 bg-forest-800/85 p-4 hover:border-emerald-400/40 transition"
        >
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/10 text-emerald-200">
              <Building2 className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-medium text-[#98b3ae]">Marchands</p>
              <p className="mt-0.5 text-xl font-bold text-white">{data?.merchants.total ?? 0}</p>
            </div>
          </div>
          <p className="mt-3 text-[11px] text-[#7c9994]">
            <span className="font-semibold text-emerald-400">
              {data?.merchants.ACTIVE ?? 0} actifs
            </span>{' '}
            · {data?.merchants.SUSPENDED ?? 0} suspendus
          </p>
        </Link>

        <Link
          href="/admin/shops"
          className="min-w-0 rounded-2xl border border-white/10 bg-forest-800/85 p-4 hover:border-emerald-400/40 transition"
        >
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/10 text-emerald-200">
              <Store className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-medium text-[#98b3ae]">Boutiques</p>
              <p className="mt-0.5 text-xl font-bold text-white">{data?.shops.total ?? 0}</p>
            </div>
          </div>
          <p className="mt-3 text-[11px] text-[#7c9994]">
            {data?.shops.ACTIVE ?? 0} actives · {data?.shops.SUSPENDED ?? 0} suspendues
          </p>
        </Link>

        <Link
          href="/admin/shops"
          className="min-w-0 rounded-2xl border border-white/10 bg-forest-800/85 p-4 hover:border-emerald-400/40 transition"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/10 text-emerald-200">
                <Database className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <p className="text-xs font-medium text-[#98b3ae]">Bases BDD</p>
                <p className="mt-0.5 text-xl font-bold text-white">{data?.shops.dbReady ?? 0}</p>
              </div>
            </div>
            <HealthBarPill level={dbHealth} label={dbHealth === 'OK' ? 'Sain' : 'Erreur'} />
          </div>
          <p className="mt-3 text-[11px] text-[#7c9994]">
            {data?.shops.dbFailed ?? 0} erreur(s) migration
          </p>
        </Link>

        <Link
          href="/admin/finances"
          className="lime-glow-card flex min-w-0 flex-col justify-between rounded-2xl border border-limeglow-400/25 p-4 hover:border-limeglow-400/60 transition"
        >
          <div>
            <p className="text-xs font-medium text-emerald-100/80">Bénéfice net plateforme</p>
            <p className="mt-0.5 text-lg font-extrabold text-limeglow-300 tabular">
              {formatXof(data?.finances?.netProfitXof ?? 0)}
            </p>
            <p className="text-[11px] text-emerald-50/90">
              Encaissé : {formatXof(data?.finances?.grossCollectedXof ?? 0)}
            </p>
          </div>
          <p className="mt-2 text-[11px] font-bold text-limeglow-300">
            Voir finances &amp; dépenses →
          </p>
        </Link>
      </div>
    </div>
  );

  const adminModules = [
    {
      href: '/admin/merchants',
      title: 'Marchands',
      subtitle: 'Comptes propriétaires, statuts et assistance',
      icon: Building2,
      gradient: 'from-forest-900 to-emerald-800',
      badge: data ? `${data.merchants.total}` : undefined,
    },
    {
      href: '/admin/shops',
      title: 'Boutiques & BDD',
      subtitle: 'Bases PostgreSQL dédiées et multi-rayons',
      icon: Database,
      gradient: 'from-[#1a73f8] to-[#0f52d6]',
      badge: data ? `${data.shops.total}` : undefined,
    },
    {
      href: '/admin/partners',
      title: 'Partenaires',
      subtitle: 'Réseau commercial, commissions 20 % et retraits',
      icon: Share2,
      gradient: 'from-[#16a34a] to-[#0d7c36]',
      badge: undefined,
    },
    {
      href: '/admin/finances',
      title: 'Mes Finances & Dépenses',
      subtitle: 'Gains nets, commissions, remboursements, domaine & serveur',
      icon: Banknote,
      gradient: 'from-[#065f46] to-[#047857]',
      badge:
        data?.finances && (data.finances.pendingRefundsCount > 0 || data.finances.pendingRenewalsCount > 0)
          ? `${data.finances.pendingRefundsCount + data.finances.pendingRenewalsCount}`
          : undefined,
    },
    {
      href: '/admin/platform',
      title: 'Abonnements & SaaS',
      subtitle: 'Formules, paiements, tickets et annonces',
      icon: Crown,
      gradient: 'from-[#7c5dfa] to-[#5633d6]',
      badge: data?.finances?.pendingRenewalsCount ? `${data.finances.pendingRenewalsCount}` : undefined,
    },
    {
      href: '/messaging',
      title: 'Messagerie',
      subtitle: 'Échanges directs avec les propriétaires',
      icon: MessageSquare,
      gradient: 'from-[#0fb5c9] to-[#0888a6]',
      badge: undefined,
    },
    {
      href: '/admin/security',
      title: 'Sécurité & Audit',
      subtitle: 'Journal immuable SHA-256 et mandats support',
      icon: ShieldCheck,
      gradient: 'from-[#ff9f1a] to-[#e66c00]',
      badge: undefined,
    },
    {
      href: '/admin/profile',
      title: 'Mon profil & 2FA',
      subtitle: 'Mot de passe, 2FA et sessions actives',
      icon: User,
      gradient: 'from-slate-800 to-slate-950',
      badge: undefined,
    },
  ];

  return (
    <AppShell allowedRoles={['SUPER_ADMIN']} hero={heroSection}>
      {loading ? (
        <LoadingSkeleton rows={4} />
      ) : error ? (
        <ErrorState message={error} onRetry={load} />
      ) : (
        <div className="space-y-5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-900">Modules Super Admin</h2>
              <p className="text-xs text-slate-500">
                Accédez directement à chaque espace sans mélanger le tableau de bord et l’audit.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 sm:gap-4">
            {adminModules.map((mod) => {
              const Icon = mod.icon;
              return (
                <Link
                  key={mod.href}
                  href={mod.href}
                  className={`group rounded-2xl bg-gradient-to-br ${mod.gradient} p-4 text-white shadow-sm hover:shadow-lg hover:-translate-y-0.5 transition-all flex flex-col justify-between min-h-[126px]`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/15 shrink-0">
                      <Icon className="h-5 w-5 text-white" aria-hidden="true" />
                    </span>
                    {mod.badge ? (
                      <span className="rounded-full bg-white/20 px-2 py-0.5 text-[11px] font-bold">
                        {mod.badge}
                      </span>
                    ) : null}
                  </div>
                  <div className="mt-3 flex items-end justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-bold leading-snug truncate">{mod.title}</p>
                      <p className="mt-0.5 hidden sm:block text-[11px] text-white/80 line-clamp-2">
                        {mod.subtitle}
                      </p>
                    </div>
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white text-slate-800 group-hover:scale-110 transition-transform">
                      <ChevronRight className="h-4 w-4" aria-hidden="true" />
                    </span>
                  </div>
                </Link>
              );
            })}
          </div>
        </div>
      )}
    </AppShell>
  );
}
