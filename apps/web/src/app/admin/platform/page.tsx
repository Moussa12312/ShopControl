'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  CreditCard,
  Crown,
  LifeBuoy,
  Megaphone,
  Plus,
  Save,
  Send,
  Sliders,
} from 'lucide-react';
import {
  formatDateTimeInTimezone,
  formatXof,
  parseOrangeMoneyReference,
  ParsedOrangeMoneyReference,
  PLATFORM_MODULE_LABELS,
  PLATFORM_MODULES,
  PlatformModuleKey,
  SUBSCRIPTION_BILLING_CYCLE_LABELS,
  SUBSCRIPTION_BILLING_CYCLE_SUFFIX,
  SUBSCRIPTION_BILLING_CYCLES,
  SUBSCRIPTION_PAYMENT_METHOD_LABELS,
  SUBSCRIPTION_PAYMENT_METHODS,
  SUBSCRIPTION_PLAN_LABELS,
  SUBSCRIPTION_PLANS,
  SubscriptionBillingCycle,
  SubscriptionPlan,
  SUPPORT_TICKET_STATUS_LABELS,
  SUPPORT_TICKET_STATUSES,
  SupportTicketStatus,
} from '@shopcontrol/shared';

const PLATFORM_PAYMENT_OPTIONS = SUBSCRIPTION_PAYMENT_METHODS.map((code) => ({
  code,
  label: SUBSCRIPTION_PAYMENT_METHOD_LABELS[code],
}));
import { apiFetch, ApiError } from '@/lib/api-client';
import { AppShell } from '@/components/layout/AppShell';
import { EmptyState, ErrorState, LoadingSkeleton, StatusBadge } from '@/components/ui/StateViews';

interface PlatformPlanConfigRow {
  code: string;
  name: string;
  tagline: string;
  badge: string | null;
  monthlyPriceXof: number;
  yearlyPriceXof: number;
  directSalePriceXof: number;
  allowMonthly: boolean;
  allowYearly: boolean;
  allowDirectSale: boolean;
  trialDays: number;
  maxShops: number;
  maxAgentsPerShop: number;
  features: string[];
  isActive: boolean;
  sortOrder: number;
}

interface SubscriptionRow {
  merchantId: string;
  merchantName: string;
  status: string;
  shopsCount: number;
  paymentsCount: number;
  subscription: {
    id: string;
    planCode: SubscriptionPlan;
    billingCycle?: SubscriptionBillingCycle;
    priceXof?: number;
    monthlyPriceXof: number;
    maxShops: number;
    maxAgentsPerShop: number;
    enabledModules: PlatformModuleKey[];
    trialEndsAt?: string | null;
    currentPeriodEnd: string;
  };
}

interface PlatformPaymentRow {
  id: string;
  merchantId: string;
  merchantName: string;
  amountXof: number;
  paymentMethodCode: string;
  periodLabel: string;
  reference: string | null;
  paidAt: string;
}

interface SupportTicketRow {
  id: string;
  ticketNumber: string;
  merchantName: string;
  subject: string;
  priority: string;
  status: SupportTicketStatus;
  createdAt: string;
  messages: Array<{ id: string; senderRole: string; senderName: string; body: string; createdAt: string }>;
}

interface AnnouncementRow {
  id: string;
  title: string;
  body: string;
  priority: string;
  targetRole: string;
  isActive: boolean;
  createdAt: string;
}

interface RenewalReq {
  id: string;
  planCode: string;
  billingCycle: string;
  amountXof: number;
  paymentMethodCode: string;
  reference: string;
  paymentProofText?: string | null;
  isExternalPayment?: boolean;
  smsAmountXof?: number | null;
  orangeMoneyInfo?: ParsedOrangeMoneyReference | null;
  status: 'PENDING' | 'AUTO_APPROVED' | 'APPROVED' | 'REJECTED';
  reviewNote: string | null;
  createdAt: string;
  merchant: { id: string; name: string; email: string; phone: string };
}

interface MerchantOpt {
  id: string;
  name: string;
}

export default function AdminPlatformPage() {
  const [tab, setTab] = useState<'plans' | 'subs' | 'payments' | 'tickets' | 'announcements'>('plans');
  const [plans, setPlans] = useState<PlatformPlanConfigRow[]>([]);
  const [planDrafts, setPlanDrafts] = useState<
    Record<string, PlatformPlanConfigRow & { featuresText: string }>
  >({});
  const [subs, setSubs] = useState<SubscriptionRow[]>([]);
  const [payments, setPayments] = useState<PlatformPaymentRow[]>([]);
  const [tickets, setTickets] = useState<SupportTicketRow[]>([]);
  const [announcements, setAnnouncements] = useState<AnnouncementRow[]>([]);
  const [merchants, setMerchants] = useState<MerchantOpt[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Édition abonnement
  const [editingSub, setEditingSub] = useState<SubscriptionRow | null>(null);
  const [subForm, setSubForm] = useState({
    planCode: 'PRO' as SubscriptionPlan,
    billingCycle: 'MONTHLY' as SubscriptionBillingCycle,
    priceXof: 25000,
    monthlyPriceXof: 25000,
    maxShops: 5,
    maxAgentsPerShop: 10,
    enabledModules: [...PLATFORM_MODULES] as PlatformModuleKey[],
  });

  // Paiement plateforme
  const [payForm, setPayForm] = useState({
    merchantId: '',
    amountXof: 25000,
    paymentMethodCode: 'ORANGE_MONEY',
    periodLabel: 'Mois en cours',
    reference: '',
    reactivateIfPastDue: true,
  });

  // Demandes d'activation / renouvellement d'abonnement
  const [renewals, setRenewals] = useState<RenewalReq[]>([]);
  const [rejectModal, setRejectModal] = useState<{
    id: string;
    mode: 'reject' | 'flag-fraud';
    merchantName: string;
    reference: string;
    omSummary: string | null;
    note: string;
  } | null>(null);

  // Réponse ticket
  const [replyMap, setReplyMap] = useState<Record<string, string>>({});

  // Nouvelle annonce
  const [annForm, setAnnForm] = useState({
    title: '',
    body: '',
    priority: 'INFO',
    targetRole: 'ALL',
  });

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [pl, s, p, t, a, m, rq] = await Promise.all([
        apiFetch<PlatformPlanConfigRow[]>('/admin/plans'),
        apiFetch<SubscriptionRow[]>('/admin/subscriptions'),
        apiFetch<PlatformPaymentRow[]>('/admin/platform-payments'),
        apiFetch<SupportTicketRow[]>('/support/tickets'),
        apiFetch<AnnouncementRow[]>('/admin/announcements'),
        apiFetch<MerchantOpt[] | { items: MerchantOpt[] }>('/admin/merchants?limit=100'),
        apiFetch<RenewalReq[]>('/admin/renewal-requests'),
      ]);
      const merchantList = Array.isArray(m) ? m : m.items ?? [];
      setRenewals(Array.isArray(rq) ? rq : []);
      const planList = Array.isArray(pl) ? pl : [];
      setPlans(planList);
      const drafts: Record<string, PlatformPlanConfigRow & { featuresText: string }> = {};
      for (const item of planList) {
        drafts[item.code] = {
          ...item,
          featuresText: (item.features || []).join('\n'),
        };
      }
      setPlanDrafts(drafts);
      setSubs(Array.isArray(s) ? s : []);
      setPayments(Array.isArray(p) ? p : []);
      setTickets(Array.isArray(t) ? t : []);
      setAnnouncements(Array.isArray(a) ? a : []);
      setMerchants(merchantList);
      if (merchantList[0]) setPayForm((f) => (f.merchantId ? f : { ...f, merchantId: merchantList[0].id }));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Erreur de chargement plateforme.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSavePlanConfig = async (code: string) => {
    const draft = planDrafts[code];
    if (!draft) return;
    setBusy(true);
    setMsg(null);
    setError(null);
    try {
      const features = draft.featuresText
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean);
      await apiFetch(`/admin/plans/${code}`, {
        method: 'PUT',
        body: {
          name: draft.name,
          tagline: draft.tagline,
          badge: draft.badge?.trim() || null,
          monthlyPriceXof: Math.max(0, Math.round(Number(draft.monthlyPriceXof) || 0)),
          yearlyPriceXof: Math.max(0, Math.round(Number(draft.yearlyPriceXof) || 0)),
          directSalePriceXof: Math.max(0, Math.round(Number(draft.directSalePriceXof) || 0)),
          allowMonthly: Boolean(draft.allowMonthly),
          allowYearly: Boolean(draft.allowYearly),
          allowDirectSale: Boolean(draft.allowDirectSale),
          trialDays: Math.max(0, Math.min(90, Math.round(Number(draft.trialDays) || 0))),
          maxShops: Math.max(1, Math.round(Number(draft.maxShops) || 1)),
          maxAgentsPerShop: Math.max(1, Math.round(Number(draft.maxAgentsPerShop) || 1)),
          features,
          isActive: Boolean(draft.isActive),
        },
      });
      setMsg(`Tarif de la formule « ${draft.name} » enregistré et appliqué en direct.`);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Impossible d’enregistrer cette formule.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveSub = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSub) return;
    setBusy(true);
    setMsg(null);
    try {
      await apiFetch(`/admin/merchants/${editingSub.merchantId}/subscription`, {
        method: 'PUT',
        body: subForm,
      });
      setEditingSub(null);
      setMsg('Abonnement et modules marchand mis à jour.');
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Mise à jour impossible.');
    } finally {
      setBusy(false);
    }
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      await apiFetch('/admin/platform-payments', {
        method: 'POST',
        body: {
          ...payForm,
          amountXof: Math.round(Number(payForm.amountXof) || 0),
          reference: payForm.reference.trim() || undefined,
        },
      });
      setPayForm((f) => ({ ...f, reference: '' }));
      setMsg('Paiement plateforme enregistré.');
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Enregistrement impossible.');
    } finally {
      setBusy(false);
    }
  };

  const handleReviewRenewal = async (
    id: string,
    decision: 'approve' | 'reject' | 'confirm-auto' | 'flag-fraud',
    customNote?: string,
  ) => {
    const needsMotif = decision === 'reject' || decision === 'flag-fraud';
    const note = needsMotif ? (customNote ?? '').trim() : undefined;
    if (needsMotif && !note) return;
    setBusy(true);
    setMsg(null);
    setError(null);
    try {
      await apiFetch(`/admin/renewal-requests/${id}/${decision}`, { method: 'POST', body: { note } });
      setMsg(
        decision === 'approve'
          ? 'Abonnement activé et période prolongée.'
          : decision === 'confirm-auto'
            ? 'SMS confirmé : paiement validé définitivement.'
            : decision === 'flag-fraud'
              ? 'Paiement annulé et compte marchand suspendu avec motif.'
              : 'Demande refusée.',
      );
      setRejectModal(null);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Traitement impossible.');
    } finally {
      setBusy(false);
    }
  };

  const handleReplyTicket = async (ticketId: string) => {
    const body = (replyMap[ticketId] || '').trim();
    if (!body) return;
    await apiFetch(`/support/tickets/${ticketId}/reply`, { method: 'POST', body: { body } });
    setReplyMap((p) => ({ ...p, [ticketId]: '' }));
    await load();
  };

  const handleTicketStatus = async (ticketId: string, status: SupportTicketStatus) => {
    await apiFetch(`/support/tickets/${ticketId}/status`, { method: 'PATCH', body: { status } });
    await load();
  };

  const handleCreateAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await apiFetch('/admin/announcements', { method: 'POST', body: annForm });
      setAnnForm({ title: '', body: '', priority: 'INFO', targetRole: 'ALL' });
      setMsg('Annonce publiée auprès des utilisateurs.');
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Publication impossible.');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleAnnouncement = async (a: AnnouncementRow) => {
    await apiFetch(`/admin/announcements/${a.id}`, {
      method: 'PATCH',
      body: { isActive: !a.isActive },
    });
    await load();
  };

  const toggleModule = (mod: PlatformModuleKey) => {
    setSubForm((prev) => {
      const has = prev.enabledModules.includes(mod);
      if (has && prev.enabledModules.length === 1) return prev;
      return {
        ...prev,
        enabledModules: has
          ? prev.enabledModules.filter((m) => m !== mod)
          : [...prev.enabledModules, mod],
      };
    });
  };

  return (
    <AppShell
      allowedRoles={['SUPER_ADMIN']}
      title="Administration SaaS Plateforme"
      subtitle="Gestion des abonnements & modules, encaissements SaaS, tickets support marchands et annonces globales."
      headerActions={
        <div className="grid w-full grid-cols-2 gap-1 rounded-2xl border border-white/10 bg-forest-800/80 p-1 text-xs font-semibold sm:inline-flex sm:w-auto sm:flex-wrap sm:rounded-full sm:p-0.5">
          {(
            [
              { id: 'plans', label: 'Tarifs & Offres', icon: Sliders },
              { id: 'subs', label: 'Abonnements', icon: Crown },
              { id: 'payments', label: 'Paiements', icon: CreditCard },
              { id: 'tickets', label: `Support (${tickets.filter((t) => t.status === 'OPEN').length})`, icon: LifeBuoy },
              { id: 'announcements', label: 'Annonces', icon: Megaphone },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-1.5 transition sm:rounded-full sm:py-1 ${
                  tab === t.id ? 'bg-white font-bold text-forest-950' : 'text-[#8aa8a2] hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{t.label}</span>
              </button>
            );
          })}
        </div>
      }
    >
      <div className="space-y-5">

        {msg ? (
          <div className="flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 p-3.5 text-sm font-semibold text-emerald-900">
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            {msg}
          </div>
        ) : null}

        {error ? <ErrorState message={error} onRetry={load} /> : null}

        {loading ? (
          <LoadingSkeleton rows={5} />
        ) : tab === 'plans' ? (
          <div className="space-y-4">
            <div className="sc-card p-4 text-xs text-slate-600">
              Configurez ici vos offres publiques et tarifs affichés sur la page d’accueil (/) et la page d’inscription (/register) : facturation <strong>Par mois</strong>, <strong>Par année</strong>, ou <strong>Vente directe</strong> (licence unique).
            </div>

            <div className="grid gap-4 lg:grid-cols-3">
              {plans.map((pl) => {
                const draft = planDrafts[pl.code];
                if (!draft) return null;
                const updateDraft = (patch: Partial<PlatformPlanConfigRow & { featuresText: string }>) =>
                  setPlanDrafts((prev) => ({
                    ...prev,
                    [pl.code]: { ...prev[pl.code], ...patch },
                  }));
                return (
                  <div key={pl.code} className="sc-card flex flex-col justify-between space-y-3 p-4 sm:p-5">
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
                        <div>
                          <span className="rounded-md bg-forest-900 px-2 py-0.5 font-mono text-[10px] font-bold text-limeglow-400">
                            {pl.code}
                          </span>
                          <h2 className="mt-1 text-base font-extrabold text-slate-900">{draft.name}</h2>
                        </div>
                        <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                          <input
                            type="checkbox"
                            checked={draft.isActive}
                            onChange={(e) => updateDraft({ isActive: e.target.checked })}
                            className="h-4 w-4 accent-brand-700"
                          />
                          Visible
                        </label>
                      </div>

                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600">
                            Nom affiché
                          </label>
                          <input
                            value={draft.name}
                            onChange={(e) => updateDraft({ name: e.target.value })}
                            className="sc-input mt-0.5 py-1.5 text-xs font-bold"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600">
                            Badge (optionnel)
                          </label>
                          <input
                            value={draft.badge || ''}
                            onChange={(e) => updateDraft({ badge: e.target.value })}
                            placeholder="Ex. Recommandé"
                            className="sc-input mt-0.5 py-1.5 text-xs"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600">
                          Accroche
                        </label>
                        <input
                          value={draft.tagline}
                          onChange={(e) => updateDraft({ tagline: e.target.value })}
                          className="sc-input mt-0.5 py-1.5 text-xs"
                        />
                      </div>

                      {/* Tarification Par mois / Par année / Vente directe */}
                      <div className="space-y-2 rounded-2xl border border-slate-200 bg-porcelain-50 p-3">
                        <p className="text-[11px] font-extrabold uppercase tracking-wide text-slate-600">
                          Modes & Tarifs (XOF)
                        </p>

                        <div className="flex items-center justify-between gap-2">
                          <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                            <input
                              type="checkbox"
                              checked={draft.allowMonthly}
                              onChange={(e) => updateDraft({ allowMonthly: e.target.checked })}
                              className="h-4 w-4 accent-brand-700"
                            />
                            Par mois
                          </label>
                          <input
                            type="number"
                            min={0}
                            disabled={!draft.allowMonthly}
                            value={draft.monthlyPriceXof}
                            onChange={(e) =>
                              updateDraft({ monthlyPriceXof: Number(e.target.value) })
                            }
                            className="sc-input w-32 py-1 text-right text-xs font-bold tabular disabled:opacity-50"
                          />
                        </div>

                        <div className="flex items-center justify-between gap-2">
                          <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                            <input
                              type="checkbox"
                              checked={draft.allowYearly}
                              onChange={(e) => updateDraft({ allowYearly: e.target.checked })}
                              className="h-4 w-4 accent-brand-700"
                            />
                            Par année
                          </label>
                          <input
                            type="number"
                            min={0}
                            disabled={!draft.allowYearly}
                            value={draft.yearlyPriceXof}
                            onChange={(e) =>
                              updateDraft({ yearlyPriceXof: Number(e.target.value) })
                            }
                            className="sc-input w-32 py-1 text-right text-xs font-bold tabular disabled:opacity-50"
                          />
                        </div>

                        <div className="flex items-center justify-between gap-2">
                          <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                            <input
                              type="checkbox"
                              checked={draft.allowDirectSale}
                              onChange={(e) => updateDraft({ allowDirectSale: e.target.checked })}
                              className="h-4 w-4 accent-brand-700"
                            />
                            Vente directe
                          </label>
                          <input
                            type="number"
                            min={0}
                            disabled={!draft.allowDirectSale}
                            value={draft.directSalePriceXof}
                            onChange={(e) =>
                              updateDraft({ directSalePriceXof: Number(e.target.value) })
                            }
                            className="sc-input w-32 py-1 text-right text-xs font-bold tabular disabled:opacity-50"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-3 gap-2">
                        <div>
                          <label className="block text-[10px] font-semibold text-slate-600">
                            Essai (jours)
                          </label>
                          <input
                            type="number"
                            min={0}
                            max={90}
                            value={draft.trialDays}
                            onChange={(e) => updateDraft({ trialDays: Number(e.target.value) })}
                            className="sc-input mt-0.5 py-1 text-xs font-bold tabular"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-semibold text-slate-600">
                            Max boutiques
                          </label>
                          <input
                            type="number"
                            min={1}
                            value={draft.maxShops}
                            onChange={(e) => updateDraft({ maxShops: Number(e.target.value) })}
                            className="sc-input mt-0.5 py-1 text-xs font-bold tabular"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-semibold text-slate-600">
                            Agents / btq
                          </label>
                          <input
                            type="number"
                            min={1}
                            value={draft.maxAgentsPerShop}
                            onChange={(e) =>
                              updateDraft({ maxAgentsPerShop: Number(e.target.value) })
                            }
                            className="sc-input mt-0.5 py-1 text-xs font-bold tabular"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600">
                          Avantages (1 ligne = 1 point)
                        </label>
                        <textarea
                          rows={4}
                          value={draft.featuresText}
                          onChange={(e) => updateDraft({ featuresText: e.target.value })}
                          className="sc-input mt-0.5 py-1.5 text-xs"
                        />
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleSavePlanConfig(pl.code)}
                      className="sc-btn-primary w-full text-xs"
                    >
                      <Save className="h-3.5 w-3.5" />
                      Enregistrer ce tarif
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        ) : tab === 'subs' ? (
          <div className="grid gap-4 md:grid-cols-2">
            {subs.map((row) => {
              const sub = row.subscription;
              const cycle = sub.billingCycle || 'MONTHLY';
              const shownPrice = sub.priceXof ?? sub.monthlyPriceXof;
              const isTrialActive =
                Boolean(sub.trialEndsAt) && new Date(sub.trialEndsAt!).getTime() > Date.now();
              return (
                <div key={row.merchantId} className="sc-card flex flex-col justify-between p-5">
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h2 className="text-base font-extrabold text-slate-900">{row.merchantName}</h2>
                      <div className="flex items-center gap-1.5">
                        {isTrialActive ? (
                          <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10px] font-bold text-emerald-800">
                            Essai jusqu’au{' '}
                            {new Date(sub.trialEndsAt!).toLocaleDateString('fr-FR')}
                          </span>
                        ) : null}
                        <StatusBadge status={row.status} />
                      </div>
                    </div>
                    <p className="mt-1 text-xs font-bold text-brand-700">
                      {SUBSCRIPTION_PLAN_LABELS[sub.planCode]} ·{' '}
                      {SUBSCRIPTION_BILLING_CYCLE_LABELS[cycle]} · {formatXof(shownPrice)}{' '}
                      {SUBSCRIPTION_BILLING_CYCLE_SUFFIX[cycle]}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Boutiques : {row.shopsCount} / max {sub.maxShops} · {sub.maxAgentsPerShop}{' '}
                      agent(s)/boutique
                    </p>
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {(sub.enabledModules || []).map((m) => (
                        <span
                          key={m}
                          className="rounded-full bg-brand-50 px-2.5 py-0.5 text-[10px] font-bold text-brand-800"
                        >
                          {PLATFORM_MODULE_LABELS[m] || m}
                        </span>
                      ))}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingSub(row);
                      setSubForm({
                        planCode: sub.planCode,
                        billingCycle: cycle,
                        priceXof: shownPrice,
                        monthlyPriceXof: sub.monthlyPriceXof,
                        maxShops: sub.maxShops,
                        maxAgentsPerShop: sub.maxAgentsPerShop,
                        enabledModules: sub.enabledModules || [...PLATFORM_MODULES],
                      });
                    }}
                    className="sc-btn-ghost mt-4 w-full text-xs"
                  >
                    Configurer plan & modules
                  </button>
                </div>
              );
            })}
          </div>
        ) : tab === 'payments' ? (
          <div className="grid gap-5 lg:grid-cols-12">
            <section className="sc-card p-5 lg:col-span-12" aria-label="Demandes d’activation d’abonnement">
              <h2 className="text-base font-extrabold text-slate-900">
                Demandes d’activation / renouvellement (
                {renewals.filter((r) => r.status === 'PENDING' || r.status === 'AUTO_APPROVED').length} à vérifier)
              </h2>
              {renewals.length === 0 ? (
                <p className="mt-2 text-sm text-slate-500">Aucune demande.</p>
              ) : (
                <ul className="mt-3 divide-y divide-slate-100">
                  {renewals.slice(0, 20).map((r) => {
                    const omInfo =
                      r.orangeMoneyInfo ??
                      (r.paymentMethodCode === 'ORANGE_MONEY'
                        ? parseOrangeMoneyReference(r.reference)
                        : null);
                    const isAuto = r.status === 'AUTO_APPROVED';
                    return (
                    <li
                      key={r.id}
                      className={`flex flex-wrap items-start justify-between gap-3 py-3 text-sm ${
                        isAuto ? 'rounded-xl bg-amber-50/50 px-3' : ''
                      }`}
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-semibold text-slate-900">
                            {r.merchant.name} — {r.planCode} ({r.billingCycle}) · {r.amountXof.toLocaleString('fr-FR')} FCFA
                          </p>
                          {isAuto ? (
                            <span className="rounded-full bg-amber-200/80 px-2 py-0.5 text-[10px] font-extrabold text-amber-950">
                              ⚡ ACTIVÉ AUTO — SMS À VÉRIFIER
                            </span>
                          ) : null}
                          {r.isExternalPayment ? (
                            <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-[10px] font-extrabold text-indigo-900">
                              DÉPÔT KIOSQUE / EXTERNE
                            </span>
                          ) : null}
                        </div>
                        <p className="text-xs text-slate-500">
                          {r.paymentMethodCode} · réf. <span className="font-mono font-semibold text-slate-800">{r.reference}</span> ·{' '}
                          {r.merchant.phone} · soumis le {new Date(r.createdAt).toLocaleString('fr-FR')}
                        </p>
                        {r.smsAmountXof != null && r.smsAmountXof !== r.amountXof ? (
                          <p className="inline-flex items-center rounded-lg border border-rose-300 bg-rose-50 px-2.5 py-1 text-xs font-bold text-rose-800">
                            ⚠️ Montant lu dans le SMS ({r.smsAmountXof.toLocaleString('fr-FR')} FCFA) différent de l’offre ({r.amountXof.toLocaleString('fr-FR')} FCFA) !
                          </p>
                        ) : null}
                        {r.paymentProofText ? (
                          <p className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] text-slate-700 break-words">
                            <strong>SMS collé :</strong> {r.paymentProofText}
                          </p>
                        ) : null}
                        {omInfo ? (
                          <p
                            className={`inline-flex flex-wrap items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold ${
                              omInfo.ageDays >= 2
                                ? 'border-amber-300 bg-amber-50 text-amber-900'
                                : 'border-emerald-200 bg-emerald-50 text-emerald-900'
                            }`}
                          >
                            <span>
                              Alerte date SMS Orange Money : paiement daté du{' '}
                              <strong>{omInfo.formattedDateFr}</strong> à{' '}
                              <strong>{omInfo.timeStr}</strong>
                            </span>
                            {omInfo.ageDays > 0 ? (
                              <span className="rounded bg-white/80 px-1.5 py-0.5 text-[10px] font-bold">
                                il y a {omInfo.ageDays} j
                              </span>
                            ) : (
                              <span className="rounded bg-white/80 px-1.5 py-0.5 text-[10px] font-bold">
                                aujourd’hui
                              </span>
                            )}
                          </p>
                        ) : null}
                        {r.reviewNote ? <p className="text-xs text-slate-600">Note : {r.reviewNote}</p> : null}
                      </div>
                      {r.status === 'PENDING' ? (
                        <div className="flex gap-2">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleReviewRenewal(r.id, 'approve')}
                            className="sc-hero-btn-primary text-xs disabled:opacity-50"
                          >
                            Valider &amp; activer
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              setRejectModal({
                                id: r.id,
                                mode: 'reject',
                                merchantName: r.merchant.name,
                                reference: r.reference,
                                omSummary: omInfo
                                  ? `Paiement Orange Money daté du ${omInfo.formattedDateFr} à ${omInfo.timeStr}${omInfo.ageDays > 0 ? ` (il y a ${omInfo.ageDays} j)` : ''}`
                                  : null,
                                note: '',
                              })
                            }
                            className="sc-btn-ghost text-xs text-rose-700 hover:bg-rose-50 disabled:opacity-50"
                          >
                            Refuser
                          </button>
                        </div>
                      ) : isAuto ? (
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleReviewRenewal(r.id, 'confirm-auto')}
                            className="sc-hero-btn-primary text-xs disabled:opacity-50"
                          >
                            Confirmer SMS reçu
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              setRejectModal({
                                id: r.id,
                                mode: 'flag-fraud',
                                merchantName: r.merchant.name,
                                reference: r.reference,
                                omSummary: omInfo
                                  ? `Paiement Orange Money daté du ${omInfo.formattedDateFr} à ${omInfo.timeStr}`
                                  : null,
                                note: '',
                              })
                            }
                            className="rounded-xl border border-rose-300 bg-rose-50 px-3 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                          >
                            Faux paiement → Suspendre
                          </button>
                        </div>
                      ) : (
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                            r.status === 'APPROVED' ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-800'
                          }`}
                        >
                          {r.status === 'APPROVED' ? 'Validée' : 'Refusée'}
                        </span>
                      )}
                    </li>
                    );
                  })}
                </ul>
              )}
            </section>
            <form onSubmit={handleRecordPayment} className="sc-card space-y-3 p-5 lg:col-span-5">
              <h2 className="text-base font-extrabold text-slate-900">Enregistrer un paiement SaaS</h2>
              <select
                required
                value={payForm.merchantId}
                onChange={(e) => setPayForm({ ...payForm, merchantId: e.target.value })}
                className="sc-input"
              >
                {(Array.isArray(merchants) ? merchants : []).map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <input
                  type="number"
                  min={1}
                  required
                  value={payForm.amountXof}
                  onChange={(e) => setPayForm({ ...payForm, amountXof: Number(e.target.value) })}
                  placeholder="Montant XOF"
                  className="sc-input tabular"
                />
                <select
                  value={payForm.paymentMethodCode}
                  onChange={(e) => setPayForm({ ...payForm, paymentMethodCode: e.target.value })}
                  className="sc-input"
                >
                  {PLATFORM_PAYMENT_OPTIONS.map((opt) => (
                    <option key={opt.code} value={opt.code}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
              <input
                required
                value={payForm.periodLabel}
                onChange={(e) => setPayForm({ ...payForm, periodLabel: e.target.value })}
                placeholder="Période couverte (ex. Novembre 2026)"
                className="sc-input"
              />
              <input
                value={payForm.reference}
                onChange={(e) => setPayForm({ ...payForm, reference: e.target.value.toUpperCase() })}
                placeholder={
                  payForm.paymentMethodCode === 'ORANGE_MONEY'
                    ? 'Ex. PP261205.0831.B20963'
                    : 'Ex. TXWYXYG6UUKGCR3FB'
                }
                className="sc-input font-mono text-xs"
              />
              <label className="flex items-center gap-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={payForm.reactivateIfPastDue}
                  onChange={(e) =>
                    setPayForm({ ...payForm, reactivateIfPastDue: e.target.checked })
                  }
                  className="h-4 w-4 accent-brand-700"
                />
                Réactiver automatiquement si le marchand est en impayé
              </label>
              <button type="submit" disabled={busy} className="sc-btn-primary w-full text-xs">
                <Plus className="h-4 w-4" />
                Enregistrer le règlement
              </button>
            </form>

            <div className="sc-card p-5 lg:col-span-7">
              <h2 className="text-base font-extrabold text-slate-900">Journal des paiements plateforme</h2>
              {payments.length === 0 ? (
                <EmptyState title="Aucun paiement enregistré" description="Les règlements d’abonnement apparaîtront ici." />
              ) : (
                <div className="mt-3 space-y-2 text-xs">
                  {payments.map((p) => (
                    <div
                      key={p.id}
                      className="flex items-center justify-between rounded-2xl border border-slate-200 bg-porcelain-50 px-4 py-3"
                    >
                      <div>
                        <p className="font-bold text-slate-900">
                          {p.merchantName} · {p.periodLabel}
                        </p>
                        <p className="text-slate-500">
                          {p.paymentMethodCode}
                          {p.reference ? ` (${p.reference})` : ''} · {formatDateTimeInTimezone(p.paidAt)}
                        </p>
                      </div>
                      <span className="text-sm font-extrabold text-emerald-700 tabular">
                        {formatXof(p.amountXof)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : tab === 'tickets' ? (
          <div className="space-y-3">
            {tickets.length === 0 ? (
              <EmptyState title="Aucun ticket support" description="Les demandes des propriétaires apparaîtront ici." />
            ) : (
              tickets.map((t) => (
                <div key={t.id} className="sc-card space-y-3 p-5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-extrabold text-slate-900">
                        <span className="font-mono text-brand-700">{t.ticketNumber}</span> · {t.subject}
                      </p>
                      <p className="text-slate-500">
                        Marchand : <strong>{t.merchantName}</strong> · {formatDateTimeInTimezone(t.createdAt)}
                      </p>
                    </div>
                    <select
                      value={t.status}
                      onChange={(e) => handleTicketStatus(t.id, e.target.value as SupportTicketStatus)}
                      className="rounded-xl border border-slate-200 bg-porcelain-50 px-3 py-1.5 text-xs font-bold"
                    >
                      {SUPPORT_TICKET_STATUSES.map((st) => (
                        <option key={st} value={st}>
                          {SUPPORT_TICKET_STATUS_LABELS[st]}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    {t.messages.map((m) => (
                      <div
                        key={m.id}
                        className={`rounded-xl px-3.5 py-2.5 ${
                          m.senderRole === 'SUPER_ADMIN'
                            ? 'bg-forest-900 text-white'
                            : 'bg-porcelain-50 text-slate-800'
                        }`}
                      >
                        <p className="text-[10px] font-bold opacity-70">{m.senderName}</p>
                        <p className="mt-0.5">{m.body}</p>
                      </div>
                    ))}
                  </div>
                  <div className="flex gap-2">
                    <input
                      value={replyMap[t.id] || ''}
                      onChange={(e) => setReplyMap((p) => ({ ...p, [t.id]: e.target.value }))}
                      placeholder="Répondre au propriétaire…"
                      className="sc-input py-2 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => handleReplyTicket(t.id)}
                      className="sc-btn-primary px-4 py-2 text-xs"
                    >
                      <Send className="h-3.5 w-3.5" />
                      Répondre
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        ) : (
          <div className="grid gap-5 lg:grid-cols-12">
            <form onSubmit={handleCreateAnnouncement} className="sc-card space-y-3 p-5 lg:col-span-5">
              <h2 className="text-base font-extrabold text-slate-900">Publier une annonce globale</h2>
              <input
                required
                minLength={3}
                value={annForm.title}
                onChange={(e) => setAnnForm({ ...annForm, title: e.target.value })}
                placeholder="Titre court *"
                className="sc-input"
              />
              <textarea
                required
                minLength={5}
                rows={3}
                value={annForm.body}
                onChange={(e) => setAnnForm({ ...annForm, body: e.target.value })}
                placeholder="Message affiché dans le bandeau supérieur…"
                className="sc-input"
              />
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <select
                  value={annForm.priority}
                  onChange={(e) => setAnnForm({ ...annForm, priority: e.target.value })}
                  className="sc-input text-xs"
                >
                  <option value="INFO">Information</option>
                  <option value="WARNING">Avertissement</option>
                  <option value="URGENT">Urgent</option>
                </select>
                <select
                  value={annForm.targetRole}
                  onChange={(e) => setAnnForm({ ...annForm, targetRole: e.target.value })}
                  className="sc-input text-xs"
                >
                  <option value="ALL">Tous les utilisateurs</option>
                  <option value="OWNER">Propriétaires uniquement</option>
                  <option value="AGENT">Agents uniquement</option>
                </select>
              </div>
              <button type="submit" disabled={busy} className="sc-btn-primary w-full text-xs">
                <Megaphone className="h-4 w-4" />
                Publier l’annonce
              </button>
            </form>

            <div className="sc-card p-5 lg:col-span-7">
              <h2 className="text-base font-extrabold text-slate-900">Annonces publiées</h2>
              <div className="mt-3 space-y-2.5 text-xs">
                {announcements.map((a) => (
                  <div
                    key={a.id}
                    className="flex items-start justify-between gap-3 rounded-2xl border border-slate-200 bg-porcelain-50 p-3.5"
                  >
                    <div>
                      <p className="font-bold text-slate-900">{a.title}</p>
                      <p className="mt-0.5 text-slate-600">{a.body}</p>
                      <p className="mt-1 text-[10px] text-slate-400">
                        Cible : {a.targetRole} · {formatDateTimeInTimezone(a.createdAt)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleToggleAnnouncement(a)}
                      className={`shrink-0 rounded-full px-3 py-1 font-bold ${
                        a.isActive
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-slate-200 text-slate-600'
                      }`}
                    >
                      {a.isActive ? 'Active' : 'Inactive'}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Modale Edition Abonnement */}
        {editingSub ? (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-forest-950/65 p-4 backdrop-blur-xs">
            <form
              onSubmit={handleSaveSub}
              className="w-full max-w-lg space-y-4 rounded-3xl bg-white p-6 shadow-2xl"
            >
              <h3 className="text-lg font-extrabold text-slate-900">
                Abonnement — {editingSub.merchantName}
              </h3>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Offre</label>
                  <select
                    value={subForm.planCode}
                    onChange={(e) => {
                      const nextPlan = e.target.value as SubscriptionPlan;
                      const found = plans.find((p) => p.code === nextPlan);
                      const nextPrice = found
                        ? subForm.billingCycle === 'YEARLY'
                          ? found.yearlyPriceXof
                          : subForm.billingCycle === 'DIRECT_SALE'
                            ? found.directSalePriceXof
                            : found.monthlyPriceXof
                        : subForm.priceXof;
                      setSubForm({
                        ...subForm,
                        planCode: nextPlan,
                        priceXof: nextPrice,
                        monthlyPriceXof: found?.monthlyPriceXof ?? subForm.monthlyPriceXof,
                        maxShops: found?.maxShops ?? subForm.maxShops,
                        maxAgentsPerShop: found?.maxAgentsPerShop ?? subForm.maxAgentsPerShop,
                      });
                    }}
                    className="sc-input mt-1"
                  >
                    {SUBSCRIPTION_PLANS.map((p) => (
                      <option key={p} value={p}>
                        {SUBSCRIPTION_PLAN_LABELS[p]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Mode de tarification
                  </label>
                  <select
                    value={subForm.billingCycle}
                    onChange={(e) => {
                      const nextCycle = e.target.value as SubscriptionBillingCycle;
                      const found = plans.find((p) => p.code === subForm.planCode);
                      const nextPrice = found
                        ? nextCycle === 'YEARLY'
                          ? found.yearlyPriceXof
                          : nextCycle === 'DIRECT_SALE'
                            ? found.directSalePriceXof
                            : found.monthlyPriceXof
                        : subForm.priceXof;
                      setSubForm({
                        ...subForm,
                        billingCycle: nextCycle,
                        priceXof: nextPrice,
                      });
                    }}
                    className="sc-input mt-1"
                  >
                    {SUBSCRIPTION_BILLING_CYCLES.map((c) => (
                      <option key={c} value={c}>
                        {SUBSCRIPTION_BILLING_CYCLE_LABELS[c]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Tarif appliqué ({SUBSCRIPTION_BILLING_CYCLE_LABELS[subForm.billingCycle]}, XOF)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={subForm.priceXof}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setSubForm({
                        ...subForm,
                        priceXof: val,
                        monthlyPriceXof:
                          subForm.billingCycle === 'MONTHLY' ? val : subForm.monthlyPriceXof,
                      });
                    }}
                    className="sc-input mt-1 tabular"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Max boutiques</label>
                  <input
                    type="number"
                    min={1}
                    value={subForm.maxShops}
                    onChange={(e) => setSubForm({ ...subForm, maxShops: Number(e.target.value) })}
                    className="sc-input mt-1 tabular"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Max agents / boutique</label>
                  <input
                    type="number"
                    min={1}
                    value={subForm.maxAgentsPerShop}
                    onChange={(e) =>
                      setSubForm({ ...subForm, maxAgentsPerShop: Number(e.target.value) })
                    }
                    className="sc-input mt-1 tabular"
                  />
                </div>
              </div>

              <div>
                <p className="mb-2 text-xs font-semibold text-slate-700">Modules activés</p>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {PLATFORM_MODULES.map((m) => (
                    <label
                      key={m}
                      className="flex items-center gap-2 rounded-xl border border-slate-200 p-2 text-xs font-semibold"
                    >
                      <input
                        type="checkbox"
                        checked={subForm.enabledModules.includes(m)}
                        onChange={() => toggleModule(m)}
                        className="h-4 w-4 accent-brand-700"
                      />
                      {PLATFORM_MODULE_LABELS[m]}
                    </label>
                  ))}
                </div>
              </div>

              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <button type="button" onClick={() => setEditingSub(null)} className="sc-btn-ghost w-full sm:w-auto">
                  Annuler
                </button>
                <button type="submit" disabled={busy} className="sc-btn-primary w-full sm:w-auto">
                  Enregistrer
                </button>
              </div>
            </form>
          </div>
        ) : null}

        {rejectModal ? (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4" role="dialog" aria-modal="true">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleReviewRenewal(rejectModal.id, rejectModal.mode, rejectModal.note);
              }}
              className="w-full max-w-md space-y-4 rounded-2xl bg-white p-5 shadow-xl"
            >
              <div>
                <h2 className="text-base font-extrabold text-slate-900">
                  {rejectModal.mode === 'flag-fraud'
                    ? `Faux paiement : suspendre ${rejectModal.merchantName}`
                    : `Refuser la demande — ${rejectModal.merchantName}`}
                </h2>
                <p className="mt-0.5 text-xs text-slate-600">
                  Réf. : <span className="font-mono font-bold">{rejectModal.reference}</span>
                </p>
                {rejectModal.omSummary ? (
                  <p className="mt-1 rounded-lg bg-amber-50 px-2.5 py-1.5 text-xs font-semibold text-amber-900">
                    {rejectModal.omSummary}
                  </p>
                ) : null}
                {rejectModal.mode === 'flag-fraud' ? (
                  <p className="mt-1.5 rounded-lg bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-800">
                    Cette action suspend immédiatement le marchand et toutes ses boutiques, annule le paiement dans les finances et annule la commission partenaire.
                  </p>
                ) : null}
              </div>

              <div>
                <label htmlFor="reject-note" className="block text-xs font-bold text-slate-700">
                  {rejectModal.mode === 'flag-fraud'
                    ? 'Motif clair de suspension (visible par le commerçant) *'
                    : 'Motif du refus (visible par le commerçant) *'}
                </label>
                <textarea
                  id="reject-note"
                  required
                  minLength={3}
                  rows={3}
                  maxLength={300}
                  value={rejectModal.note}
                  onChange={(e) => setRejectModal({ ...rejectModal, note: e.target.value })}
                  placeholder="Ex. SMS Orange Money non reçu sur notre numéro, référence invalide."
                  className="sc-input mt-1 text-sm"
                />
              </div>

              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={() => setRejectModal(null)}
                  className="sc-btn-ghost w-full sm:w-auto"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={busy || rejectModal.note.trim().length < 3}
                  className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-50"
                >
                  {busy
                    ? 'Envoi…'
                    : rejectModal.mode === 'flag-fraud'
                      ? 'Annuler paiement & suspendre'
                      : 'Confirmer le refus'}
                </button>
              </div>
            </form>
          </div>
        ) : null}
      </div>
    </AppShell>
  );
}
