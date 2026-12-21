'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  CheckCircle2,
  Lock,
  PlusCircle,
  Search,
  Send,
  Store,
} from 'lucide-react';
import {
  formatDateTimeInTimezone,
  formatXof,
  PARTNER_ACQUISITION_METHOD_LABELS,
  PARTNER_DISPUTE_STATUS_LABELS,
  PartnerAcquisitionMethod,
  PartnerDisputeStatus,
  SUBSCRIPTION_BILLING_CYCLE_LABELS,
  SUBSCRIPTION_PLAN_LABELS,
} from '@shopcontrol/shared';
import { apiFetch, ApiError } from '@/lib/api-client';
import { AppShell } from '@/components/layout/AppShell';
import { EmptyState, ErrorState, LoadingSkeleton, StatusBadge } from '@/components/ui/StateViews';

interface PartnerReferralRow {
  id: string;
  merchantId: string;
  merchantName: string;
  merchantStatus: string;
  acquisitionMethod: PartnerAcquisitionMethod;
  status: string;
  prospectCity: string | null;
  prospectDistrict: string | null;
  plannedShopsCount: number | null;
  attributedAt: string;
  shopsCount: number;
  primaryShopName: string;
  subscription: {
    planCode: string;
    billingCycle: string;
    priceXof: number;
    trialEndsAt: string | null;
    currentPeriodEnd: string;
  } | null;
  totalClientPaidXof: number;
  paymentsCount: number;
  totalCommissionXof: number;
}

interface PartnerDisputeRow {
  id: string;
  merchantPhoneOrName: string;
  reason: string;
  status: PartnerDisputeStatus;
  adminResolutionNote: string | null;
  createdAt: string;
}

export default function PartnerShopsPage() {
  const [data, setData] = useState<{
    partnerCode: string;
    referrals: PartnerReferralRow[];
    disputes: PartnerDisputeRow[];
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');

  // Formulaire de contestation / signalement d'attribution
  const [showDisputeForm, setShowDisputeForm] = useState(false);
  const [disputeTarget, setDisputeTarget] = useState('');
  const [disputeReason, setDisputeReason] = useState('');
  const [disputeEvidence, setDisputeEvidence] = useState('');
  const [submittingDispute, setSubmittingDispute] = useState(false);
  const [disputeFeedback, setDisputeFeedback] = useState<string | null>(null);
  const [disputeErr, setDisputeErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{
        partnerCode: string;
        referrals: PartnerReferralRow[];
        disputes: PartnerDisputeRow[];
      }>('/partner/shops');
      setData(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Erreur lors du chargement des boutiques.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSubmitDispute = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittingDispute(true);
    setDisputeErr(null);
    setDisputeFeedback(null);
    try {
      await apiFetch('/partner/disputes', {
        method: 'POST',
        body: JSON.stringify({
          merchantPhoneOrName: disputeTarget,
          reason: disputeReason,
          evidenceNote: disputeEvidence || undefined,
        }),
      });
      setDisputeFeedback('Votre réclamation a bien été transmise à l’administration ShopControl.');
      setDisputeTarget('');
      setDisputeReason('');
      setDisputeEvidence('');
      setShowDisputeForm(false);
      await load();
    } catch (err) {
      setDisputeErr(err instanceof ApiError ? err.message : 'Impossible d’enregistrer le signalement.');
    } finally {
      setSubmittingDispute(false);
    }
  };

  const filtered = (data?.referrals ?? []).filter((r) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      r.merchantName.toLowerCase().includes(q) ||
      r.primaryShopName.toLowerCase().includes(q) ||
      (r.prospectCity || '').toLowerCase().includes(q)
    );
  });

  return (
    <AppShell allowedRoles={['PARTNER']} title="Mes boutiques">
      {loading ? (
        <LoadingSkeleton rows={5} />
      ) : error ? (
        <ErrorState message={error} onRetry={load} />
      ) : !data ? null : (
        <div className="space-y-6">
          {/* Header & Actions */}
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h1 className="text-xl font-bold text-slate-900">Mes boutiques apportées</h1>
              <p className="text-sm text-slate-600">
                Attribution définitive rattachée à votre code{' '}
                <span className="font-mono font-semibold text-forest-800">{data.partnerCode}</span>.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setShowDisputeForm((v) => !v)}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
              >
                <AlertCircle className="h-4 w-4 text-amber-600" aria-hidden="true" />
                Signaler un doublon / litige
              </button>
              <Link
                href="/partner/enroll"
                className="inline-flex items-center gap-2 rounded-xl bg-forest-900 px-4 py-2.5 text-xs font-bold text-white hover:bg-forest-800 transition"
              >
                <PlusCircle className="h-4 w-4 text-limeglow-400" aria-hidden="true" />
                Inscrire une boutique
              </Link>
            </div>
          </div>

          {disputeFeedback && (
            <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
              {disputeFeedback}
            </div>
          )}

          {showDisputeForm && (
            <form
              onSubmit={handleSubmitDispute}
              className="rounded-2xl border border-amber-200 bg-amber-50/50 p-5 space-y-4"
            >
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-slate-900">
                  Contester ou signaler une attribution client
                </h2>
                <button
                  type="button"
                  onClick={() => setShowDisputeForm(false)}
                  className="text-xs font-semibold text-slate-500 hover:text-slate-700"
                >
                  Fermer
                </button>
              </div>
              <p className="text-xs text-slate-600">
                En cas de doublon ou de client déjà prospecté, l’administrateur examine vos preuves et
                l’historique horodaté.
              </p>
              {disputeErr && (
                <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">
                  {disputeErr}
                </p>
              )}
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Nom de la boutique ou téléphone du commerçant *
                  </label>
                  <input
                    required
                    value={disputeTarget}
                    onChange={(e) => setDisputeTarget(e.target.value)}
                    placeholder="Ex: Alimentation Espoir · +223 70 00 00 00"
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Preuve / contexte (facultatif)
                  </label>
                  <input
                    value={disputeEvidence}
                    onChange={(e) => setDisputeEvidence(e.target.value)}
                    placeholder="Date de visite terrain, échange WhatsApp..."
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">Motif détaillé *</label>
                <textarea
                  required
                  minLength={10}
                  rows={3}
                  value={disputeReason}
                  onChange={(e) => setDisputeReason(e.target.value)}
                  placeholder="Expliquez clairement la situation (minimum 10 caractères)..."
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
                />
              </div>
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={submittingDispute}
                  className="inline-flex items-center gap-2 rounded-xl bg-forest-900 px-4 py-2 text-xs font-bold text-white hover:bg-forest-800 disabled:opacity-60"
                >
                  <Send className="h-3.5 w-3.5" aria-hidden="true" />
                  {submittingDispute ? 'Envoi...' : 'Envoyer à l’administration'}
                </button>
              </div>
            </form>
          )}

          {/* Recherche */}
          <div className="relative max-w-md">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Rechercher par boutique ou ville..."
              aria-label="Rechercher une boutique"
              className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pl-9 pr-3 text-sm focus:border-emerald-600 focus:outline-none"
            />
          </div>

          {filtered.length === 0 ? (
            <EmptyState
              title="Aucune boutique rattachée"
              description="Inscrivez un premier commerçant sur le terrain ou partagez votre lien de recommandation."
              action={
                <div className="flex gap-2">
                  <Link
                    href="/partner/link"
                    className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
                  >
                    Mon lien
                  </Link>
                  <Link
                    href="/partner/enroll"
                    className="rounded-xl bg-forest-900 px-4 py-2 text-xs font-bold text-white hover:bg-forest-800"
                  >
                    Inscrire une boutique
                  </Link>
                </div>
              }
            />
          ) : (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {filtered.map((item) => (
                <article
                  key={item.id}
                  className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
                        <Store className="h-5 w-5" aria-hidden="true" />
                      </div>
                      <div>
                        <h3 className="font-bold text-slate-900">{item.merchantName}</h3>
                        <p className="text-xs text-slate-500">
                          {item.shopsCount} boutique(s) ·{' '}
                          {PARTNER_ACQUISITION_METHOD_LABELS[item.acquisitionMethod] ||
                            item.acquisitionMethod}
                          {item.prospectCity ? ` · ${item.prospectCity}` : ''}
                        </p>
                      </div>
                    </div>
                    <StatusBadge status={item.merchantStatus} />
                  </div>

                  <div className="grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-3 text-xs sm:grid-cols-3">
                    <div>
                      <p className="text-slate-500">Formule</p>
                      <p className="font-semibold text-slate-800">
                        {item.subscription
                          ? `${
                              (SUBSCRIPTION_PLAN_LABELS as Record<string, string>)[
                                item.subscription.planCode
                              ] || item.subscription.planCode
                            }`
                          : 'Non définie'}
                      </p>
                      {item.subscription && (
                        <p className="text-[11px] text-slate-500">
                          {(SUBSCRIPTION_BILLING_CYCLE_LABELS as Record<string, string>)[
                            item.subscription.billingCycle
                          ] || item.subscription.billingCycle}
                        </p>
                      )}
                    </div>
                    <div>
                      <p className="text-slate-500">Encaissé client</p>
                      <p className="font-semibold text-slate-900">
                        {formatXof(item.totalClientPaidXof)}
                      </p>
                      <p className="text-[11px] text-slate-500">{item.paymentsCount} paiement(s)</p>
                    </div>
                    <div>
                      <p className="text-slate-500">Vos commissions</p>
                      <p className="font-bold text-emerald-700">
                        {formatXof(item.totalCommissionXof)}
                      </p>
                      <p className="text-[11px] text-slate-500">20 % à vie</p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span className="inline-flex items-center gap-1">
                      <Lock className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                      Attribuée le {formatDateTimeInTimezone(item.attributedAt)}
                    </span>
                    {item.paymentsCount === 0 && (
                      <span className="rounded-full bg-amber-50 px-2.5 py-0.5 font-medium text-amber-800">
                        En attente du 1er paiement client
                      </span>
                    )}
                  </div>
                </article>
              ))}
            </div>
          )}

          {/* Historique des litiges / signalements */}
          {data.disputes.length > 0 && (
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-3">
              <h2 className="text-sm font-bold text-slate-900">Mes signalements & litiges</h2>
              <div className="space-y-2.5">
                {data.disputes.map((d) => (
                  <div
                    key={d.id}
                    className="flex flex-col justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50/60 p-3 text-xs sm:flex-row sm:items-center"
                  >
                    <div>
                      <p className="font-semibold text-slate-900">{d.merchantPhoneOrName}</p>
                      <p className="text-slate-600">{d.reason}</p>
                      {d.adminResolutionNote && (
                        <p className="mt-1 text-emerald-800">
                          Décision admin : {d.adminResolutionNote}
                        </p>
                      )}
                    </div>
                    <span className="inline-flex shrink-0 rounded-full bg-white px-2.5 py-1 font-semibold text-slate-700 ring-1 ring-slate-200">
                      {PARTNER_DISPUTE_STATUS_LABELS[d.status] || d.status}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </AppShell>
  );
}
