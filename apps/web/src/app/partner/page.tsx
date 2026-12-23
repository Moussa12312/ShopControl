'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  Award,
  Check,
  ChevronRight,
  Copy,
  Link2,
  PlusCircle,
  ShieldAlert,
  ShieldCheck,
  Store,
  Wallet,
} from 'lucide-react';
import {
  formatDateTimeInTimezone,
  formatXof,
  PARTNER_ACCOUNT_STATUS_LABELS,
  PARTNER_COMMISSION_STATUS_LABELS,
  PartnerAccountStatus,
  PartnerCommissionStatus,
  PartnerKycStatus,
  SUBSCRIPTION_BILLING_CYCLE_LABELS,
  SUBSCRIPTION_PLAN_LABELS,
  SubscriptionBillingCycle,
  SubscriptionPlan,
} from '@shopcontrol/shared';
import { apiFetch, ApiError } from '@/lib/api-client';
import { AppShell } from '@/components/layout/AppShell';
import { EmptyState, ErrorState, LoadingSkeleton } from '@/components/ui/StateViews';

interface PartnerDashboardData {
  partner: {
    id: string;
    partnerCode: string;
    fullName: string;
    phone: string;
    email: string;
    city: string;
    status: PartnerAccountStatus;
    statusReason: string | null;
    kycStatus: PartnerKycStatus;
    kycRejectionReason: string | null;
    createdAt: string;
  };
  wallet: {
    pendingBalanceXof: number;
    availableBalanceXof: number;
    withdrawingBalanceXof: number;
    paidTotalXof: number;
    lifetimeEarnedXof: number;
  };
  stats: {
    referralsCount: number;
    activeClientsCount: number;
    pendingWithdrawalsCount: number;
  };
  program: {
    commissionRateBps: number;
    commissionPercent: number;
    minWithdrawalXof: number;
    commissionHoldDays: number;
    processingDelayLabel: string;
  };
  recentCommissions: Array<{
    id: string;
    reference: string;
    merchantName: string;
    grossAmountXof: number;
    commissionXof: number;
    status: PartnerCommissionStatus;
    planCode: SubscriptionPlan | string;
    billingCycle: SubscriptionBillingCycle | string;
    createdAt: string;
  }>;
}

const COMMISSION_BADGE_STYLE: Record<string, string> = {
  PENDING: 'bg-amber-50 text-amber-800 ring-amber-600/20',
  AVAILABLE: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20',
  WITHDRAWING: 'bg-sky-50 text-sky-700 ring-sky-600/20',
  PAID: 'bg-slate-100 text-slate-800 ring-slate-500/20',
  CANCELLED: 'bg-rose-50 text-rose-700 ring-rose-600/20',
};

export default function PartnerDashboardPage() {
  const [data, setData] = useState<PartnerDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<PartnerDashboardData>('/partner/dashboard');
      setData(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Impossible de charger votre espace partenaire.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleCopyCode = async () => {
    if (!data?.partner.partnerCode) return;
    try {
      await navigator.clipboard.writeText(data.partner.partnerCode);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const firstName = data?.partner.fullName.trim().split(/\s+/)[0] || 'Partenaire';
  const initials = (data?.partner.fullName || 'P')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join('');

  const quickActions = [
    {
      href: '/partner/enroll',
      title: 'Inscrire',
      subtitle: 'Nouvelle boutique terrain',
      icon: PlusCircle,
      gradient: 'from-brand-600 to-forest-800',
      badge: undefined as string | undefined,
    },
    {
      href: '/partner/link',
      title: 'Mon lien',
      subtitle: 'Lien & QR Code',
      icon: Link2,
      gradient: 'from-[#1a73f8] to-[#0f52d6]',
      badge: undefined as string | undefined,
    },
    {
      href: '/partner/shops',
      title: 'Boutiques',
      subtitle: 'Mes clients apportés',
      icon: Store,
      gradient: 'from-[#7c5dfa] to-[#5633d6]',
      badge: data ? `${data.stats.referralsCount}` : undefined,
    },
    {
      href: '/partner/withdrawals',
      title: 'Retraits',
      subtitle: 'Retirer mes gains',
      icon: Wallet,
      gradient: 'from-[#ff9f1a] to-[#e66c00]',
      badge:
        data && data.stats.pendingWithdrawalsCount > 0
          ? `${data.stats.pendingWithdrawalsCount}`
          : undefined,
    },
  ];

  return (
    <AppShell allowedRoles={['PARTNER']} hideHero title="Accueil Partenaire">
      {loading ? (
        <LoadingSkeleton rows={5} />
      ) : error ? (
        <ErrorState message={error} onRetry={load} />
      ) : !data ? null : (
        <div className="space-y-5">
          {/* Bannière d'accueil claire inspirée d'UniTransfer */}
          <section className="rounded-3xl bg-gradient-to-r from-brand-100 via-porcelain-50 to-brand-100/80 border border-emerald-200/80 p-4 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-xs">
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="h-12 w-12 sm:h-14 sm:w-14 rounded-2xl bg-gradient-to-br from-forest-950 to-emerald-700 text-white font-extrabold text-lg sm:text-xl flex items-center justify-center shadow-sm shrink-0">
                {initials}
              </div>
              <div className="min-w-0">
                <h1 className="text-xl sm:text-2xl font-extrabold text-forest-950 tracking-tight truncate">
                  Bonjour {firstName} !
                </h1>
                <p className="text-xs sm:text-sm text-slate-700 mt-0.5">
                  Que souhaitez-vous faire aujourd’hui ? ·{' '}
                  <span className="font-semibold text-emerald-800">
                    {data.program.commissionPercent} % à vie
                  </span>
                </p>
              </div>
            </div>

            <div className="flex items-center justify-between sm:justify-end gap-2.5 rounded-2xl bg-white border border-emerald-200 px-3.5 py-2 shadow-xs">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  Code partenaire
                </p>
                <p className="font-mono text-sm font-extrabold text-forest-950">
                  {data.partner.partnerCode}
                </p>
              </div>
              <button
                type="button"
                onClick={handleCopyCode}
                className="inline-flex items-center gap-1.5 rounded-xl bg-forest-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-forest-800 transition shrink-0"
                aria-label="Copier mon identifiant partenaire"
              >
                {copiedCode ? (
                  <Check className="h-3.5 w-3.5 text-limeglow-400" aria-hidden="true" />
                ) : (
                  <Copy className="h-3.5 w-3.5 text-limeglow-400" aria-hidden="true" />
                )}
                {copiedCode ? 'Copié' : 'Copier'}
              </button>
            </div>
          </section>

          {/* Alertes statut ou pièce facultative refusée uniquement si nécessaire */}
          {data.partner.status !== 'ACTIVE' && (
            <div
              role="alert"
              className="flex items-start gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-rose-900"
            >
              <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" aria-hidden="true" />
              <div className="text-sm">
                <p className="font-semibold">
                  Compte {PARTNER_ACCOUNT_STATUS_LABELS[data.partner.status]}
                </p>
                <p className="mt-0.5 text-rose-700">
                  {data.partner.statusReason ||
                    'Votre compte est actuellement restreint par l’administration ShopControl.'}
                </p>
              </div>
            </div>
          )}

          {data.partner.kycStatus === 'REJECTED' && (
            <div className="flex flex-col justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 sm:flex-row sm:items-center">
              <div className="flex items-start gap-3 text-amber-950">
                <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" aria-hidden="true" />
                <div className="text-xs sm:text-sm">
                  <p className="font-semibold">Pièce facultative refusée</p>
                  <p className="mt-0.5 text-amber-800">
                    Motif : {data.partner.kycRejectionReason || 'Document illisible'}. Cela ne bloque
                    pas vos retraits vers votre compte Mobile Money ou bancaire.
                  </p>
                </div>
              </div>
              <Link
                href="/partner/withdrawals"
                className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-amber-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-amber-700 transition"
              >
                Mes retraits
              </Link>
            </div>
          )}

          {/* Résumé KPI synthétique (2 par ligne mobile, 4 par ligne PC) */}
          <section aria-label="Résumé financier partenaire" className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-4">
            <Link
              href="/partner/withdrawals"
              className="min-w-0 rounded-2xl border border-emerald-200 bg-white p-3 sm:p-4 shadow-xs hover:border-emerald-400 transition"
            >
              <div className="truncate text-[11px] sm:text-xs font-semibold text-emerald-700">
                Disponible
              </div>
              <div className="mt-1 truncate text-base sm:text-2xl font-extrabold text-forest-950">
                {formatXof(data.wallet.availableBalanceXof)}
              </div>
              <div className="mt-0.5 truncate text-[10px] sm:text-xs text-slate-500">
                Min. retrait {formatXof(data.program.minWithdrawalXof)}
              </div>
            </Link>

            <Link
              href="/partner/commissions"
              className="min-w-0 rounded-2xl border border-slate-200 bg-white p-3 sm:p-4 shadow-xs hover:border-slate-300 transition"
            >
              <div className="truncate text-[11px] sm:text-xs font-semibold text-amber-700">
                En attente / Retrait
              </div>
              <div className="mt-1 truncate text-base sm:text-2xl font-extrabold text-slate-900">
                {formatXof(data.wallet.pendingBalanceXof + data.wallet.withdrawingBalanceXof)}
              </div>
              <div className="mt-0.5 truncate text-[10px] sm:text-xs text-slate-500">
                En cours de traitement
              </div>
            </Link>

            <Link
              href="/partner/withdrawals"
              className="min-w-0 rounded-2xl border border-slate-200 bg-white p-3 sm:p-4 shadow-xs hover:border-slate-300 transition"
            >
              <div className="truncate text-[11px] sm:text-xs font-semibold text-slate-600">
                Déjà versé
              </div>
              <div className="mt-1 truncate text-base sm:text-2xl font-extrabold text-emerald-700">
                {formatXof(data.wallet.paidTotalXof)}
              </div>
              <div className="mt-0.5 truncate text-[10px] sm:text-xs text-slate-500">
                Total gagné : {formatXof(data.wallet.lifetimeEarnedXof)}
              </div>
            </Link>

            <Link
              href="/partner/shops"
              className="min-w-0 rounded-2xl border border-slate-200 bg-white p-3 sm:p-4 shadow-xs hover:border-slate-300 transition"
            >
              <div className="truncate text-[11px] sm:text-xs font-semibold text-slate-600">
                Mes boutiques
              </div>
              <div className="mt-1 truncate text-base sm:text-2xl font-extrabold text-forest-950">
                {data.stats.referralsCount}
              </div>
              <div className="mt-0.5 truncate text-[10px] sm:text-xs text-slate-500">
                {data.stats.activeClientsCount} cliente(s) active(s)
              </div>
            </Link>
          </section>

          {/* 4 Petites cartes d'actions colorées — 4 PAR LIGNE sur téléphone et sur PC */}
          <section aria-label="Actions rapides partenaire">
            <div className="grid grid-cols-4 gap-1.5 sm:gap-4">
              {quickActions.map((card) => {
                const Icon = card.icon;
                return (
                  <Link
                    key={card.href}
                    href={card.href}
                    className={`group relative rounded-2xl bg-gradient-to-br ${card.gradient} text-white px-1.5 py-2.5 sm:p-4 shadow-sm hover:shadow-lg hover:-translate-y-0.5 transition-all flex flex-col items-center text-center sm:items-stretch sm:text-left justify-between min-h-[78px] sm:min-h-[132px] min-w-0`}
                  >
                    <div className="flex items-center justify-center sm:justify-between w-full">
                      <span className="h-8 w-8 sm:h-11 sm:w-11 rounded-xl bg-white/20 flex items-center justify-center shrink-0">
                        <Icon className="h-4 w-4 sm:h-6 sm:w-6 text-white" aria-hidden="true" />
                      </span>
                      {card.badge ? (
                        <span className="absolute top-1 right-1 sm:static px-1.5 py-0.5 sm:px-2.5 rounded-full bg-white/25 text-[9px] sm:text-xs font-extrabold leading-none">
                          {card.badge}
                        </span>
                      ) : null}
                    </div>

                    <div className="mt-1.5 sm:mt-3 flex items-end justify-center sm:justify-between gap-1.5 w-full min-w-0">
                      <div className="min-w-0 w-full">
                        <div className="text-[10.5px] sm:text-base font-bold leading-tight truncate">
                          {card.title}
                        </div>
                        <div className="hidden sm:block text-xs text-white/85 mt-0.5 truncate">
                          {card.subtitle}
                        </div>
                      </div>
                      <span className="hidden sm:flex h-7 w-7 rounded-full bg-white text-slate-800 items-center justify-center shrink-0 group-hover:scale-110 transition-transform">
                        <ChevronRight className="h-4 w-4" aria-hidden="true" />
                      </span>
                    </div>
                  </Link>
                );
              })}
            </div>
          </section>

          {/* Tout en bas : Historique des commissions & activités récentes */}
          <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
                  <Award className="h-4 w-4" aria-hidden="true" />
                </span>
                <div>
                  <h2 className="text-sm sm:text-base font-bold text-slate-900">
                    Historique des commissions
                  </h2>
                  <p className="text-[11px] sm:text-xs text-slate-500">
                    20 % crédités automatiquement sur chaque paiement client.
                  </p>
                </div>
              </div>
              <Link
                href="/partner/commissions"
                className="inline-flex items-center gap-1 rounded-xl bg-slate-100 px-3 py-1.5 text-xs font-bold text-forest-900 hover:bg-emerald-50 transition"
              >
                Tout voir & barème →
              </Link>
            </div>

            {data.recentCommissions.length === 0 ? (
              <EmptyState
                title="Aucune commission pour le moment"
                description="Dès qu’un commerçant rattaché règle son abonnement, vos 20 % s’affichent ici."
                action={
                  <Link
                    href="/partner/enroll"
                    className="inline-flex items-center gap-2 rounded-xl bg-forest-900 px-4 py-2 text-xs font-bold text-white hover:bg-forest-800"
                  >
                    Inscrire ma première boutique
                  </Link>
                }
              />
            ) : (
              <>
                {/* Liste compacte lisible sur téléphone */}
                <div className="space-y-2.5 md:hidden">
                  {data.recentCommissions.map((c) => (
                    <div
                      key={c.id}
                      className="rounded-xl border border-slate-100 bg-slate-50/70 p-3 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-slate-900 truncate">{c.merchantName}</p>
                        <p className="text-[11px] text-slate-500 truncate">
                          {(SUBSCRIPTION_PLAN_LABELS as Record<string, string>)[c.planCode] ||
                            c.planCode}{' '}
                          · {formatDateTimeInTimezone(c.createdAt)}
                        </p>
                      </div>
                      <div className="text-right shrink-0 space-y-1">
                        <p className="text-sm font-extrabold text-emerald-700">
                          +{formatXof(c.commissionXof)}
                        </p>
                        <span
                          className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold ring-1 ${
                            COMMISSION_BADGE_STYLE[c.status] ||
                            'bg-slate-100 text-slate-700 ring-slate-300'
                          }`}
                        >
                          {PARTNER_COMMISSION_STATUS_LABELS[c.status] || c.status}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Tableau complet sur ordinateur */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="min-w-full divide-y divide-slate-200 text-sm">
                    <thead>
                      <tr className="text-left text-xs font-semibold uppercase tracking-wider text-slate-500">
                        <th className="py-2.5 pr-4">Date & Réf.</th>
                        <th className="py-2.5 pr-4">Boutique</th>
                        <th className="py-2.5 pr-4">Offre</th>
                        <th className="py-2.5 pr-4">Paiement client</th>
                        <th className="py-2.5 pr-4">Votre 20 %</th>
                        <th className="py-2.5">Statut</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {data.recentCommissions.map((c) => (
                        <tr key={c.id} className="hover:bg-slate-50/70">
                          <td className="py-3 pr-4">
                            <p className="font-mono text-xs text-slate-700">{c.reference}</p>
                            <p className="text-[11px] text-slate-500">
                              {formatDateTimeInTimezone(c.createdAt)}
                            </p>
                          </td>
                          <td className="py-3 pr-4 font-semibold text-slate-900">{c.merchantName}</td>
                          <td className="py-3 pr-4 text-xs text-slate-600">
                            {(SUBSCRIPTION_PLAN_LABELS as Record<string, string>)[c.planCode] ||
                              c.planCode}{' '}
                            ·{' '}
                            {(SUBSCRIPTION_BILLING_CYCLE_LABELS as Record<string, string>)[
                              c.billingCycle
                            ] || c.billingCycle}
                          </td>
                          <td className="py-3 pr-4 text-slate-700">{formatXof(c.grossAmountXof)}</td>
                          <td className="py-3 pr-4 font-bold text-emerald-700">
                            +{formatXof(c.commissionXof)}
                          </td>
                          <td className="py-3">
                            <span
                              className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ${
                                COMMISSION_BADGE_STYLE[c.status] ||
                                'bg-slate-100 text-slate-700 ring-slate-300'
                              }`}
                            >
                              {PARTNER_COMMISSION_STATUS_LABELS[c.status] || c.status}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </section>

          {/* Bandeau de réassurance bas de page (façon UniTransfer) */}
          <div className="rounded-2xl bg-gradient-to-r from-brand-100 via-porcelain-50 to-brand-100/80 border border-emerald-200/70 px-4 py-3 flex items-center gap-3">
            <span className="h-9 w-9 rounded-xl bg-forest-900 text-limeglow-400 flex items-center justify-center shrink-0">
              <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="text-xs sm:text-sm font-bold text-forest-950">
                Attribution à vie & suivi en temps réel
              </p>
              <p className="text-[11px] sm:text-xs text-slate-600 leading-snug">
                Chaque client apporté vous reste rattaché définitivement, avec 20 % sur tous ses
                renouvellements.
              </p>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
