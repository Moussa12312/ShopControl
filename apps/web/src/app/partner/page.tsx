'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowRight,
  Award,
  CheckCircle2,
  Clock,
  Copy,
  Link2,
  PlusCircle,
  ShieldAlert,
  ShieldCheck,
  Store,
  Wallet,
} from 'lucide-react';
import {
  formatXof,
  PARTNER_ACCOUNT_STATUS_LABELS,
  PARTNER_COMMISSION_STATUS_LABELS,
  PARTNER_KYC_STATUS_LABELS,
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

  return (
    <AppShell allowedRoles={['PARTNER']} title="Espace Partenaire">
      {loading ? (
        <LoadingSkeleton rows={5} />
      ) : error ? (
        <ErrorState message={error} onRetry={load} />
      ) : !data ? null : (
        <div className="space-y-6">
          {/* En-tête partenaire */}
          <div className="rounded-3xl bg-gradient-to-br from-forest-950 via-forest-900 to-emerald-950 p-6 text-white shadow-lg">
            <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
              <div className="space-y-2">
                <div className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-limeglow-300 ring-1 ring-white/15">
                  <Award className="h-3.5 w-3.5" aria-hidden="true" />
                  Programme Partenaires · {data.program.commissionPercent} % à vie
                </div>
                <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
                  Bonjour, {data.partner.fullName}
                </h1>
                <p className="text-sm text-emerald-100/80">
                  {data.partner.city} · Statut :{' '}
                  <span className="font-semibold text-white">
                    {PARTNER_ACCOUNT_STATUS_LABELS[data.partner.status]}
                  </span>{' '}
                  · KYC :{' '}
                  <span className="font-semibold text-limeglow-300">
                    {PARTNER_KYC_STATUS_LABELS[data.partner.kycStatus]}
                  </span>
                </p>
              </div>

              <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                <div className="flex items-center justify-between gap-3 rounded-2xl bg-white/10 px-4 py-3 ring-1 ring-white/15">
                  <div>
                    <p className="text-[11px] uppercase tracking-wider text-emerald-200/80">
                      Identifiant partenaire
                    </p>
                    <p className="font-mono text-base font-bold tracking-wide text-limeglow-300">
                      {data.partner.partnerCode}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyCode}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-white/15 px-3 py-2 text-xs font-semibold text-white hover:bg-white/25 transition"
                    aria-label="Copier mon identifiant partenaire"
                  >
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    {copiedCode ? 'Copié' : 'Copier'}
                  </button>
                </div>

                <Link
                  href="/partner/enroll"
                  className="inline-flex items-center justify-center gap-2 rounded-2xl bg-limeglow-400 px-5 py-3.5 text-sm font-bold text-forest-950 shadow-sm hover:bg-limeglow-300 transition"
                >
                  <PlusCircle className="h-4 w-4" aria-hidden="true" />
                  Inscrire une boutique
                </Link>
              </div>
            </div>
          </div>

          {/* Alertes statut ou KYC */}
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

          {data.partner.kycStatus !== 'VERIFIED' && (
            <div className="flex flex-col justify-between gap-4 rounded-2xl border border-amber-200 bg-amber-50 p-4 sm:flex-row sm:items-center">
              <div className="flex items-start gap-3 text-amber-950">
                <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" aria-hidden="true" />
                <div className="text-sm">
                  <p className="font-semibold">
                    Identité (KYC) : {PARTNER_KYC_STATUS_LABELS[data.partner.kycStatus]}
                  </p>
                  <p className="mt-0.5 text-amber-800">
                    {data.partner.kycStatus === 'REJECTED'
                      ? `Motif de refus : ${data.partner.kycRejectionReason || 'Document illisible'}. Veuillez soumettre à nouveau votre pièce.`
                      : 'Vous pouvez déjà prospecter librement. La vérification de votre pièce d’identité sera obligatoire avant votre premier retrait.'}
                  </p>
                </div>
              </div>
              <Link
                href="/partner/withdrawals"
                className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-amber-600 px-4 py-2 text-xs font-bold text-white hover:bg-amber-700 transition"
              >
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                Vérifier mon identité
              </Link>
            </div>
          )}

          {/* KPIs Financiers (4 états + statistiques clients) */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <div className="rounded-2xl border border-emerald-200 bg-white p-5 shadow-xs">
              <div className="flex items-center justify-between text-xs font-semibold text-emerald-700">
                <span>Solde disponible</span>
                <Wallet className="h-4 w-4" aria-hidden="true" />
              </div>
              <p className="mt-2 text-2xl font-extrabold text-slate-900">
                {formatXof(data.wallet.availableBalanceXof)}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Retirable dès {formatXof(data.program.minWithdrawalXof)}
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="flex items-center justify-between text-xs font-semibold text-amber-700">
                <span>En attente / Retrait</span>
                <Clock className="h-4 w-4" aria-hidden="true" />
              </div>
              <p className="mt-2 text-2xl font-extrabold text-slate-900">
                {formatXof(data.wallet.pendingBalanceXof + data.wallet.withdrawingBalanceXof)}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Attente : {formatXof(data.wallet.pendingBalanceXof)} · Retrait :{' '}
                {formatXof(data.wallet.withdrawingBalanceXof)}
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-600">
                <span>Total déjà versé</span>
                <CheckCircle2 className="h-4 w-4 text-emerald-600" aria-hidden="true" />
              </div>
              <p className="mt-2 text-2xl font-extrabold text-slate-900">
                {formatXof(data.wallet.paidTotalXof)}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Cumul brut gagné : {formatXof(data.wallet.lifetimeEarnedXof)}
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-600">
                <span>Boutiques rattachées</span>
                <Store className="h-4 w-4 text-forest-700" aria-hidden="true" />
              </div>
              <p className="mt-2 text-2xl font-extrabold text-slate-900">
                {data.stats.referralsCount}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {data.stats.activeClientsCount} client(s) actif(s) ayant déjà payé
              </p>
            </div>
          </div>

          {/* 2 méthodes d'acquisition */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <Link
              href="/partner/link"
              className="group flex items-center justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-xs hover:border-emerald-400 hover:shadow-md transition"
            >
              <div className="space-y-1">
                <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-700">
                  <Link2 className="h-4 w-4" aria-hidden="true" />
                  Méthode 1 · En ligne
                </div>
                <h2 className="text-base font-bold text-slate-900">Partager mon lien & QR Code</h2>
                <p className="text-sm text-slate-600">
                  Le commerçant crée lui-même son compte avec votre lien ; l’attribution est automatique et à vie.
                </p>
              </div>
              <ArrowRight
                className="h-5 w-5 shrink-0 text-slate-400 group-hover:translate-x-1 group-hover:text-emerald-700 transition"
                aria-hidden="true"
              />
            </Link>

            <Link
              href="/partner/enroll"
              className="group flex items-center justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-xs hover:border-emerald-400 hover:shadow-md transition"
            >
              <div className="space-y-1">
                <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-forest-800">
                  <PlusCircle className="h-4 w-4" aria-hidden="true" />
                  Méthode 2 · Terrain
                </div>
                <h2 className="text-base font-bold text-slate-900">Inscrire une boutique directement</h2>
                <p className="text-sm text-slate-600">
                  Créez la fiche prospect avec code provisoire 0–9 ; vos 20 % sont crédités dès que le commerçant confirme et paie.
                </p>
              </div>
              <ArrowRight
                className="h-5 w-5 shrink-0 text-slate-400 group-hover:translate-x-1 group-hover:text-emerald-700 transition"
                aria-hidden="true"
              />
            </Link>
          </div>

          {/* Dernières commissions */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="mb-4 flex items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">Dernières commissions</h2>
                <p className="text-xs text-slate-500">
                  20 % calculés automatiquement sur chaque paiement client encaissé (abonnements & renouvellements).
                </p>
              </div>
              <Link
                href="/partner/commissions"
                className="text-xs font-bold text-emerald-700 hover:text-emerald-800"
              >
                Tout voir →
              </Link>
            </div>

            {data.recentCommissions.length === 0 ? (
              <EmptyState
                title="Aucune commission pour le moment"
                description="Dès qu’un commerçant rattaché à votre compte règle son abonnement, vos 20 % apparaîtront ici automatiquement."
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
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200 text-sm">
                  <thead>
                    <tr className="text-left text-xs font-semibold uppercase tracking-wider text-slate-500">
                      <th className="py-2.5 pr-4">Référence</th>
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
                        <td className="py-3 pr-4 font-mono text-xs text-slate-600">{c.reference}</td>
                        <td className="py-3 pr-4 font-medium text-slate-900">{c.merchantName}</td>
                        <td className="py-3 pr-4 text-xs text-slate-600">
                          {(SUBSCRIPTION_PLAN_LABELS as Record<string, string>)[c.planCode] || c.planCode} ·{' '}
                          {(SUBSCRIPTION_BILLING_CYCLE_LABELS as Record<string, string>)[c.billingCycle] ||
                            c.billingCycle}
                        </td>
                        <td className="py-3 pr-4 text-slate-700">{formatXof(c.grossAmountXof)}</td>
                        <td className="py-3 pr-4 font-bold text-emerald-700">
                          +{formatXof(c.commissionXof)}
                        </td>
                        <td className="py-3">
                          <span
                            className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ${
                              COMMISSION_BADGE_STYLE[c.status] || 'bg-slate-100 text-slate-700 ring-slate-300'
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
            )}
          </section>
        </div>
      )}
    </AppShell>
  );
}
