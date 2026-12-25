'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  Banknote,
  CheckCircle2,
  CreditCard,
  Globe,
  Plus,
  RefreshCw,
  RotateCcw,
  Server,
  Trash2,
  TrendingUp,
  Users,
} from 'lucide-react';
import { formatDateTimeInTimezone, formatXof } from '@shopcontrol/shared';
import { apiFetch, ApiError } from '@/lib/api-client';
import { AppShell } from '@/components/layout/AppShell';
import { EmptyState, ErrorState, LoadingSkeleton } from '@/components/ui/StateViews';

interface ExpenseRow {
  id: string;
  category: 'DOMAIN' | 'SERVER';
  label: string;
  amountXof: number;
  billingPeriod: string | null;
  notes: string | null;
  incurredAt: string;
}

interface RefundRow {
  merchantId: string;
  merchant: { id: string; name: string; email: string; phone: string };
  planCode: string;
  billingCycle: string;
  refundStatus: string;
  refundAmountXof: number;
  refundAccountPhone: string | null;
  refundReference: string | null;
  cancellationReason: string | null;
  cancelledAt: string | null;
  refundedAt: string | null;
}

interface PaymentRow {
  id: string;
  merchantId: string;
  merchantName: string;
  amountXof: number;
  paymentMethodCode: string;
  periodLabel: string;
  reference: string | null;
  isRefundedOrCancelled: boolean;
  paidAt: string;
}

interface PlatformFinancesData {
  summary: {
    grossCollectedXof: number;
    refundsProcessedXof: number;
    pendingRefundsXof: number;
    netCollectedXof: number;
    commissionsTotalXof: number;
    commissionsPaidXof: number;
    commissionsDueXof: number;
    domainExpensesXof: number;
    serverExpensesXof: number;
    totalExpensesXof: number;
    netProfitXof: number;
    netProfitAfterPendingRefundsXof: number;
  };
  domainExpenses: ExpenseRow[];
  serverExpenses: ExpenseRow[];
  refundRequests: RefundRow[];
  recentPayments: PaymentRow[];
}

export default function AdminFinancesPage() {
  const [data, setData] = useState<PlatformFinancesData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [domainForm, setDomainForm] = useState({ label: '', amountXof: '', billingPeriod: '' });
  const [serverForm, setServerForm] = useState({ label: '', amountXof: '', billingPeriod: '' });
  const [refundRefs, setRefundRefs] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<PlatformFinancesData>('/admin/finances');
      setData(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Impossible de charger les finances.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleAddExpense = async (category: 'DOMAIN' | 'SERVER', e: React.FormEvent) => {
    e.preventDefault();
    const form = category === 'DOMAIN' ? domainForm : serverForm;
    const amountXof = Math.round(Number(form.amountXof));
    if (!form.label.trim() || !Number.isFinite(amountXof) || amountXof < 1) {
      setError('Veuillez saisir un libellé et un montant positif en FCFA.');
      return;
    }
    setBusy(true);
    setError(null);
    setMsg(null);
    try {
      await apiFetch('/admin/finances/expenses', {
        method: 'POST',
        body: {
          category,
          label: form.label.trim(),
          amountXof,
          billingPeriod: form.billingPeriod.trim() || undefined,
        },
      });
      if (category === 'DOMAIN') {
        setDomainForm({ label: '', amountXof: '', billingPeriod: '' });
      } else {
        setServerForm({ label: '', amountXof: '', billingPeriod: '' });
      }
      setMsg(
        category === 'DOMAIN'
          ? 'Dépense Nom de domaine enregistrée et déduite du bénéfice net.'
          : 'Dépense Serveur enregistrée et déduite du bénéfice net.',
      );
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Impossible d’enregistrer cette dépense.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteExpense = async (id: string) => {
    setBusy(true);
    setError(null);
    setMsg(null);
    try {
      await apiFetch(`/admin/finances/expenses/${id}`, { method: 'DELETE' });
      setMsg('Dépense supprimée et calcul mis à jour.');
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Suppression impossible.');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmRefund = async (merchantId: string) => {
    const ref = (refundRefs[merchantId] || '').trim();
    if (ref.length < 3) {
      setError('Saisissez la référence Mobile Money ou virement du remboursement effectué.');
      return;
    }
    setBusy(true);
    setError(null);
    setMsg(null);
    try {
      await apiFetch(`/admin/refund-requests/${merchantId}/confirm`, {
        method: 'POST',
        body: { refundReference: ref },
      });
      setRefundRefs((prev) => ({ ...prev, [merchantId]: '' }));
      setMsg('Remboursement confirmé et déduit de vos finances.');
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Impossible de confirmer ce remboursement.');
    } finally {
      setBusy(false);
    }
  };

  const summary = data?.summary;
  const pendingRefunds = (data?.refundRequests || []).filter((r) => r.refundStatus === 'PENDING_REFUND');

  const heroSection = (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold tracking-tight text-white sm:text-2xl">
            Mes Finances &amp; Dépenses Plateforme
          </h1>
          <p className="text-xs text-emerald-200/75">
            Calcul temps réel : encaissements abonnements − remboursements − commissions − domaine &amp; serveur
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          disabled={loading || busy}
          className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-white/20 disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Actualiser</span>
        </button>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <div className="sc-dark-glass rounded-2xl p-3.5">
          <p className="flex items-center gap-1.5 text-[11px] text-[#98b3ae]">
            <CreditCard className="h-3.5 w-3.5 text-emerald-300" />
            Total encaissé
          </p>
          <p className="mt-1 text-base font-extrabold text-white tabular sm:text-lg">
            {formatXof(summary?.grossCollectedXof ?? 0)}
          </p>
          <p className="mt-0.5 text-[10px] text-[#8aa8a2]">
            Net encaissé : {formatXof(summary?.netCollectedXof ?? 0)}
          </p>
        </div>

        <div className="sc-dark-glass rounded-2xl p-3.5">
          <p className="flex items-center gap-1.5 text-[11px] text-[#98b3ae]">
            <Users className="h-3.5 w-3.5 text-amber-300" />
            Commissions (20 %)
          </p>
          <p className="mt-1 text-base font-extrabold text-amber-300 tabular sm:text-lg">
            − {formatXof(summary?.commissionsTotalXof ?? 0)}
          </p>
          <p className="mt-0.5 text-[10px] text-[#8aa8a2]">
            Payées : {formatXof(summary?.commissionsPaidXof ?? 0)} · Dues : {formatXof(summary?.commissionsDueXof ?? 0)}
          </p>
        </div>

        <div className="sc-dark-glass rounded-2xl p-3.5">
          <p className="flex items-center gap-1.5 text-[11px] text-[#98b3ae]">
            <RotateCcw className="h-3.5 w-3.5 text-rose-300" />
            Remboursements
          </p>
          <p className="mt-1 text-base font-extrabold text-rose-300 tabular sm:text-lg">
            − {formatXof(summary?.refundsProcessedXof ?? 0)}
          </p>
          <p className="mt-0.5 text-[10px] text-[#8aa8a2]">
            En attente : {formatXof(summary?.pendingRefundsXof ?? 0)}
          </p>
        </div>

        <div className="sc-dark-glass rounded-2xl p-3.5">
          <p className="flex items-center gap-1.5 text-[11px] text-[#98b3ae]">
            <Server className="h-3.5 w-3.5 text-sky-300" />
            Domaine &amp; Serveur
          </p>
          <p className="mt-1 text-base font-extrabold text-sky-200 tabular sm:text-lg">
            − {formatXof(summary?.totalExpensesXof ?? 0)}
          </p>
          <p className="mt-0.5 text-[10px] text-[#8aa8a2]">
            Dom : {formatXof(summary?.domainExpensesXof ?? 0)} · Srv : {formatXof(summary?.serverExpensesXof ?? 0)}
          </p>
        </div>

        <div className="lime-glow-card col-span-2 rounded-2xl border border-limeglow-400/35 p-3.5 lg:col-span-1">
          <p className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-100">
            <TrendingUp className="h-3.5 w-3.5 text-limeglow-300" />
            Ce que vous gagnez (Net)
          </p>
          <p className="mt-1 text-lg font-black text-limeglow-300 tabular sm:text-xl">
            {formatXof(summary?.netProfitXof ?? 0)}
          </p>
          {(summary?.pendingRefundsXof ?? 0) > 0 ? (
            <p className="mt-0.5 text-[10px] text-amber-200">
              Après remb. attente : {formatXof(summary?.netProfitAfterPendingRefundsXof ?? 0)}
            </p>
          ) : (
            <p className="mt-0.5 text-[10px] text-emerald-200/80">Calcul automatique en direct</p>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <AppShell allowedRoles={['SUPER_ADMIN']} hero={heroSection}>
      {loading && !data ? (
        <LoadingSkeleton rows={5} />
      ) : (
        <div className="space-y-6">
          {error ? <ErrorState message={error} onRetry={load} /> : null}
          {msg ? (
            <div className="flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 p-3.5 text-sm font-semibold text-emerald-900">
              <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" />
              <span>{msg}</span>
            </div>
          ) : null}

          {/* Remboursements à traiter (résiliations durant la semaine d'essai) */}
          {data && data.refundRequests.length > 0 ? (
            <section className="sc-card space-y-3 p-5" aria-label="Remboursements clients">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 text-base font-extrabold text-slate-900">
                  <RotateCcw className="h-4 w-4 text-rose-600" />
                  Remboursements (résiliations semaine d’essai)
                </h2>
                {pendingRefunds.length > 0 ? (
                  <span className="rounded-full bg-rose-100 px-3 py-0.5 text-xs font-bold text-rose-800">
                    {pendingRefunds.length} à rembourser
                  </span>
                ) : null}
              </div>

              <div className="divide-y divide-slate-100">
                {data.refundRequests.map((r) => (
                  <div key={r.merchantId} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                    <div className="min-w-0">
                      <p className="font-bold text-slate-900">
                        {r.merchant.name} · {formatXof(r.refundAmountXof)}
                      </p>
                      <p className="text-xs text-slate-600">
                        N° retour : <strong>{r.refundAccountPhone || r.merchant.phone}</strong> · {r.planCode} ({r.billingCycle})
                        {r.cancelledAt ? ` · Résilié le ${formatDateTimeInTimezone(r.cancelledAt)}` : ''}
                      </p>
                      {r.cancellationReason ? (
                        <p className="text-xs text-slate-500">Motif : {r.cancellationReason}</p>
                      ) : null}
                    </div>
                    {r.refundStatus === 'PENDING_REFUND' ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          value={refundRefs[r.merchantId] || ''}
                          onChange={(e) =>
                            setRefundRefs((prev) => ({ ...prev, [r.merchantId]: e.target.value }))
                          }
                          placeholder="Réf. virement retour..."
                          className="sc-input w-48 py-1.5 text-xs font-mono"
                        />
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleConfirmRefund(r.merchantId)}
                          className="rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-50"
                        >
                          Confirmer remboursement
                        </button>
                      </div>
                    ) : (
                      <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-800">
                        Remboursé {r.refundReference ? `(réf. ${r.refundReference})` : ''}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </section>
          ) : null}

          {/* Deux sections Dépenses : 1) Nom de domaine  2) Serveur */}
          <div className="grid gap-5 lg:grid-cols-2">
            {/* Section 1 : Nom de domaine */}
            <section className="sc-card flex flex-col justify-between space-y-4 p-5" aria-label="Dépenses Nom de domaine">
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="flex items-center gap-2 text-base font-extrabold text-slate-900">
                    <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-50 text-indigo-700">
                      <Globe className="h-4 w-4" />
                    </span>
                    Dépense 1 : Nom de domaine
                  </h2>
                  <span className="rounded-full bg-indigo-50 px-3 py-1 text-xs font-extrabold text-indigo-800 tabular">
                    {formatXof(summary?.domainExpensesXof ?? 0)}
                  </span>
                </div>

                <form onSubmit={(e) => void handleAddExpense('DOMAIN', e)} className="grid gap-2.5 sm:grid-cols-12">
                  <input
                    required
                    value={domainForm.label}
                    onChange={(e) => setDomainForm({ ...domainForm, label: e.target.value })}
                    placeholder="Ex. Renouvellement unisphere-ai.com"
                    className="sc-input text-xs sm:col-span-5"
                  />
                  <input
                    type="number"
                    min={1}
                    required
                    value={domainForm.amountXof}
                    onChange={(e) => setDomainForm({ ...domainForm, amountXof: e.target.value })}
                    placeholder="Montant FCFA"
                    className="sc-input text-xs tabular sm:col-span-3"
                  />
                  <input
                    value={domainForm.billingPeriod}
                    onChange={(e) => setDomainForm({ ...domainForm, billingPeriod: e.target.value })}
                    placeholder="Période (ex. 2026)"
                    className="sc-input text-xs sm:col-span-2"
                  />
                  <button
                    type="submit"
                    disabled={busy}
                    className="inline-flex items-center justify-center gap-1 rounded-xl bg-forest-900 px-3 py-2 text-xs font-bold text-white hover:bg-forest-800 disabled:opacity-50 sm:col-span-2"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Ajouter
                  </button>
                </form>

                {data && data.domainExpenses.length > 0 ? (
                  <div className="divide-y divide-slate-100 text-xs">
                    {data.domainExpenses.map((exp) => (
                      <div key={exp.id} className="flex items-center justify-between gap-2 py-2.5">
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-slate-900">
                            {exp.label}
                            {exp.billingPeriod ? (
                              <span className="ml-1.5 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                                {exp.billingPeriod}
                              </span>
                            ) : null}
                          </p>
                          <p className="text-[11px] text-slate-400">
                            {formatDateTimeInTimezone(exp.incurredAt)}
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <span className="font-bold text-slate-900 tabular">
                            {formatXof(exp.amountXof)}
                          </span>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleDeleteExpense(exp.id)}
                            aria-label="Supprimer dépense domaine"
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <EmptyState
                    title="Aucune dépense domaine saisie"
                    description="Ajoutez le coût de votre nom de domaine pour l’inclure dans votre calcul de bénéfice net."
                  />
                )}
              </div>
            </section>

            {/* Section 2 : Serveur */}
            <section className="sc-card flex flex-col justify-between space-y-4 p-5" aria-label="Dépenses Serveur">
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="flex items-center gap-2 text-base font-extrabold text-slate-900">
                    <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-sky-50 text-sky-700">
                      <Server className="h-4 w-4" />
                    </span>
                    Dépense 2 : Serveur
                  </h2>
                  <span className="rounded-full bg-sky-50 px-3 py-1 text-xs font-extrabold text-sky-800 tabular">
                    {formatXof(summary?.serverExpensesXof ?? 0)}
                  </span>
                </div>

                <form onSubmit={(e) => void handleAddExpense('SERVER', e)} className="grid gap-2.5 sm:grid-cols-12">
                  <input
                    required
                    value={serverForm.label}
                    onChange={(e) => setServerForm({ ...serverForm, label: e.target.value })}
                    placeholder="Ex. Contabo VPS / Hébergement"
                    className="sc-input text-xs sm:col-span-5"
                  />
                  <input
                    type="number"
                    min={1}
                    required
                    value={serverForm.amountXof}
                    onChange={(e) => setServerForm({ ...serverForm, amountXof: e.target.value })}
                    placeholder="Montant FCFA"
                    className="sc-input text-xs tabular sm:col-span-3"
                  />
                  <input
                    value={serverForm.billingPeriod}
                    onChange={(e) => setServerForm({ ...serverForm, billingPeriod: e.target.value })}
                    placeholder="Période (ex. Déc.)"
                    className="sc-input text-xs sm:col-span-2"
                  />
                  <button
                    type="submit"
                    disabled={busy}
                    className="inline-flex items-center justify-center gap-1 rounded-xl bg-forest-900 px-3 py-2 text-xs font-bold text-white hover:bg-forest-800 disabled:opacity-50 sm:col-span-2"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Ajouter
                  </button>
                </form>

                {data && data.serverExpenses.length > 0 ? (
                  <div className="divide-y divide-slate-100 text-xs">
                    {data.serverExpenses.map((exp) => (
                      <div key={exp.id} className="flex items-center justify-between gap-2 py-2.5">
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-slate-900">
                            {exp.label}
                            {exp.billingPeriod ? (
                              <span className="ml-1.5 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                                {exp.billingPeriod}
                              </span>
                            ) : null}
                          </p>
                          <p className="text-[11px] text-slate-400">
                            {formatDateTimeInTimezone(exp.incurredAt)}
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <span className="font-bold text-slate-900 tabular">
                            {formatXof(exp.amountXof)}
                          </span>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleDeleteExpense(exp.id)}
                            aria-label="Supprimer dépense serveur"
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <EmptyState
                    title="Aucune dépense serveur saisie"
                    description="Saisissez le montant de votre serveur (Contabo, électricité, fibre) pour calculer automatiquement votre gain net."
                  />
                )}
              </div>
            </section>
          </div>

          {/* Derniers paiements reçus */}
          <section className="sc-card p-5" aria-label="Derniers paiements d’abonnements">
            <h2 className="mb-3 flex items-center gap-2 text-base font-extrabold text-slate-900">
              <Banknote className="h-4 w-4 text-emerald-700" />
              Derniers paiements d’abonnements
            </h2>
            {data && data.recentPayments.length > 0 ? (
              <div className="divide-y divide-slate-100 text-xs">
                {data.recentPayments.map((p) => (
                  <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                    <div>
                      <p className="font-semibold text-slate-900">
                        {p.merchantName} · {p.periodLabel}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {p.paymentMethodCode} {p.reference ? `· réf. ${p.reference}` : ''} ·{' '}
                        {formatDateTimeInTimezone(p.paidAt)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      {p.isRefundedOrCancelled ? (
                        <span className="rounded-full bg-rose-100 px-2.5 py-0.5 text-[10px] font-bold text-rose-800">
                          Remboursé / Annulé
                        </span>
                      ) : (
                        <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10px] font-bold text-emerald-800">
                          Encaissé
                        </span>
                      )}
                      <span className="font-extrabold text-slate-900 tabular">
                        {formatXof(p.amountXof)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-500">Aucun paiement enregistré pour le moment.</p>
            )}
          </section>
        </div>
      )}
    </AppShell>
  );
}
