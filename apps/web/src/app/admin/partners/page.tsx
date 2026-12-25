'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  CreditCard,
  Eye,
  FileWarning,
  RefreshCw,
  Search,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Store,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import {
  formatDateTimeInTimezone,
  formatXof,
  PARTNER_ACCOUNT_STATUS_LABELS,
  PARTNER_ACCOUNT_STATUSES,
  PARTNER_ACQUISITION_METHOD_LABELS,
  PARTNER_COMMISSION_STATUS_LABELS,
  PARTNER_COMMISSION_STATUSES,
  PARTNER_DISPUTE_STATUS_LABELS,
  PARTNER_KYC_ID_TYPE_LABELS,
  PARTNER_KYC_STATUS_LABELS,
  PARTNER_KYC_STATUSES,
  PARTNER_PAYOUT_METHOD_LABELS,
  PARTNER_WITHDRAWAL_STATUS_LABELS,
  PARTNER_WITHDRAWAL_STATUSES,
  PartnerAccountStatus,
  PartnerAcquisitionMethod,
  PartnerCommissionStatus,
  PartnerDisputeStatus,
  PartnerKycIdType,
  PartnerKycStatus,
  PartnerPayoutMethod,
  PartnerWithdrawalStatus,
  SUBSCRIPTION_BILLING_CYCLE_LABELS,
  SUBSCRIPTION_PLAN_LABELS,
} from '@shopcontrol/shared';
import { apiFetch, ApiError } from '@/lib/api-client';
import { AppShell } from '@/components/layout/AppShell';
import { EmptyState, ErrorState, LoadingSkeleton, StatusBadge } from '@/components/ui/StateViews';

type AdminTab = 'partners' | 'referrals' | 'commissions' | 'withdrawals' | 'disputes' | 'settings';

interface OverviewResponse {
  settings: {
    commissionRateBps: number;
    minWithdrawalXof: number;
    commissionHoldDays: number;
    processingDelayLabel: string;
    isRegistrationOpen: boolean;
  };
  kpis: {
    partnersTotal: number;
    partnersActive: number;
    partnersSuspended: number;
    pendingKycCount: number;
    referralsTotal: number;
    commissionsPendingXof: number;
    commissionsAvailableXof: number;
    commissionsDueXof: number;
    pendingWithdrawalsCount: number;
    pendingWithdrawalsAmountXof: number;
    totalPaidXof: number;
    lifetimeEarnedXof: number;
    openDisputesCount: number;
  };
}

interface PartnerListItem {
  id: string;
  partnerCode: string;
  fullName: string;
  phone: string;
  email: string;
  city: string;
  status: PartnerAccountStatus;
  statusReason: string | null;
  kycStatus: PartnerKycStatus;
  fraudFlagsCount: number;
  createdAt: string;
  wallet: {
    pendingBalanceXof: number;
    availableBalanceXof: number;
    withdrawingBalanceXof: number;
    paidTotalXof: number;
    lifetimeEarnedXof: number;
  } | null;
  _count: { referrals: number; commissions: number; withdrawals: number };
}

interface PartnerDetail extends PartnerListItem {
  kycIdType: PartnerKycIdType | null;
  kycIdNumber: string | null;
  kycDocumentUrl: string | null;
  kycBackUrl: string | null;
  kycSubmittedAt: string | null;
  kycRejectionReason: string | null;
  payoutMethodCode: PartnerPayoutMethod | null;
  payoutAccountName: string | null;
  payoutAccountNumber: string | null;
  lastFraudNote: string | null;
  referrals: Array<{
    id: string;
    acquisitionMethod: PartnerAcquisitionMethod;
    attributedAt: string;
    merchant: {
      id: string;
      name: string;
      phone: string;
      status: string;
      subscription: { planCode: string; billingCycle: string; priceXof: number } | null;
      platformPayments: Array<{ amountXof: number }>;
    };
  }>;
  commissions: Array<{
    id: string;
    reference: string;
    grossAmountXof: number;
    commissionXof: number;
    status: PartnerCommissionStatus;
    createdAt: string;
    merchant: { name: string };
  }>;
  auditLogs: Array<{
    id: string;
    action: string;
    reason: string | null;
    createdAt: string;
  }>;
}

interface AdminReferralRow {
  id: string;
  acquisitionMethod: PartnerAcquisitionMethod;
  referralCodeUsed: string;
  status: string;
  attributedAt: string;
  totalPaidXof: number;
  totalCommissionXof: number;
  partner: { id: string; partnerCode: string; fullName: string; phone: string };
  merchant: {
    id: string;
    name: string;
    phone: string;
    status: string;
    subscription: { planCode: string; billingCycle: string } | null;
  };
}

interface AdminCommissionRow {
  id: string;
  reference: string;
  grossAmountXof: number;
  commissionXof: number;
  planCode: string;
  billingCycle: string;
  status: PartnerCommissionStatus;
  cancelledReason: string | null;
  createdAt: string;
  partner: { id: string; partnerCode: string; fullName: string };
  merchant: { id: string; name: string };
}

interface AdminWithdrawalRow {
  id: string;
  reference: string;
  amountXof: number;
  paymentMethodCode: PartnerPayoutMethod;
  accountName: string;
  accountNumber: string;
  status: PartnerWithdrawalStatus;
  partnerNote: string | null;
  adminNote: string | null;
  createdAt: string;
  partner: {
    id: string;
    partnerCode: string;
    fullName: string;
    phone: string;
    kycStatus: PartnerKycStatus;
  };
  payment: { reference: string; externalTxRef: string | null; paidAt: string } | null;
}

interface AdminDisputeRow {
  id: string;
  merchantId: string | null;
  merchantPhoneOrName: string;
  reason: string;
  evidenceNote: string | null;
  status: PartnerDisputeStatus;
  adminResolutionNote: string | null;
  createdAt: string;
  partner: { id: string; partnerCode: string; fullName: string; phone: string };
  merchant: { id: string; name: string; phone: string } | null;
}

interface MerchantOption {
  id: string;
  name: string;
  phone: string;
}

export default function AdminPartnersPage() {
  const [tab, setTab] = useState<AdminTab>('partners');
  const [overview, setOverview] = useState<OverviewResponse | null>(null);
  const [loadingOverview, setLoadingOverview] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Onglet Partenaires
  const [partners, setPartners] = useState<PartnerListItem[]>([]);
  const [partnerSearch, setPartnerSearch] = useState('');
  const [partnerStatusFilter, setPartnerStatusFilter] = useState('');
  const [partnerKycFilter, setPartnerKycFilter] = useState('');
  const [selectedPartner, setSelectedPartner] = useState<PartnerDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  // Onglet Attributions
  const [referrals, setReferrals] = useState<AdminReferralRow[]>([]);
  const [merchantsList, setMerchantsList] = useState<MerchantOption[]>([]);
  const [manualForm, setManualForm] = useState({
    merchantId: '',
    partnerCode: '',
    reason: '',
  });

  // Onglet Commissions
  const [commissions, setCommissions] = useState<AdminCommissionRow[]>([]);
  const [commissionFilter, setCommissionFilter] = useState('');

  // Onglet Retraits
  const [withdrawals, setWithdrawals] = useState<AdminWithdrawalRow[]>([]);
  const [withdrawalFilter, setWithdrawalFilter] = useState('');

  // Onglet Litiges
  const [disputes, setDisputes] = useState<AdminDisputeRow[]>([]);

  // Onglet Paramètres
  const [settingsForm, setSettingsForm] = useState({
    commissionRateBps: 2000,
    minWithdrawalXof: 10_000,
    commissionHoldDays: 0,
    processingDelayLabel: '48 à 72 heures ouvrables',
    isRegistrationOpen: true,
  });

  const [tabLoading, setTabLoading] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);

  const loadOverview = useCallback(async () => {
    setLoadingOverview(true);
    setError(null);
    try {
      const res = await apiFetch<OverviewResponse>('/admin/partners/overview');
      setOverview(res);
      setSettingsForm(res.settings);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Erreur lors du chargement du module partenaires.');
    } finally {
      setLoadingOverview(false);
    }
  }, []);

  const loadTabData = useCallback(async () => {
    setTabLoading(true);
    try {
      if (tab === 'partners') {
        const params = new URLSearchParams();
        if (partnerStatusFilter) params.set('status', partnerStatusFilter);
        if (partnerKycFilter) params.set('kycStatus', partnerKycFilter);
        if (partnerSearch.trim()) params.set('search', partnerSearch.trim());
        const qs = params.toString();
        const res = await apiFetch<PartnerListItem[]>(`/admin/partners${qs ? `?${qs}` : ''}`);
        setPartners(res);
      } else if (tab === 'referrals') {
        const [refs, merchsRes] = await Promise.all([
          apiFetch<AdminReferralRow[]>('/admin/partners/referrals/all'),
          merchantsList.length === 0
            ? apiFetch<MerchantOption[] | { items: MerchantOption[] }>('/admin/merchants?limit=100').catch(() => [])
            : Promise.resolve(merchantsList),
        ]);
        const merchs = Array.isArray(merchsRes) ? merchsRes : merchsRes?.items ?? [];
        setReferrals(refs);
        if (merchs.length > 0 && merchantsList.length === 0) {
          setMerchantsList(merchs);
        }
      } else if (tab === 'commissions') {
        const res = await apiFetch<AdminCommissionRow[]>(
          `/admin/partners/commissions/all${
            commissionFilter ? `?status=${encodeURIComponent(commissionFilter)}` : ''
          }`,
        );
        setCommissions(res);
      } else if (tab === 'withdrawals') {
        const res = await apiFetch<AdminWithdrawalRow[]>(
          `/admin/partners/withdrawals/all${
            withdrawalFilter ? `?status=${encodeURIComponent(withdrawalFilter)}` : ''
          }`,
        );
        setWithdrawals(res);
      } else if (tab === 'disputes') {
        const res = await apiFetch<AdminDisputeRow[]>('/admin/partners/disputes/all');
        setDisputes(res);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Impossible de charger les données de cet onglet.');
    } finally {
      setTabLoading(false);
    }
  }, [
    tab,
    partnerStatusFilter,
    partnerKycFilter,
    partnerSearch,
    commissionFilter,
    withdrawalFilter,
    merchantsList,
  ]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    void loadTabData();
  }, [loadTabData]);

  const openPartnerDetail = async (id: string) => {
    setDetailLoading(true);
    try {
      const detail = await apiFetch<PartnerDetail>(`/admin/partners/${id}`);
      setSelectedPartner(detail);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Impossible d’ouvrir la fiche partenaire.');
    } finally {
      setDetailLoading(false);
    }
  };

  const handleUpdatePartnerStatus = async (partnerId: string, status: PartnerAccountStatus) => {
    const reason = window.prompt(
      `Motif pour passer ce partenaire au statut « ${PARTNER_ACCOUNT_STATUS_LABELS[status]} » :`,
      status === 'ACTIVE' ? 'Compte réactivé après contrôle.' : '',
    );
    if (!reason || reason.trim().length < 4) return;
    setActionBusy(true);
    try {
      await apiFetch(`/admin/partners/${partnerId}/status`, {
        method: 'POST',
        body: { status, reason: reason.trim() },
      });
      setFeedback(`Statut partenaire mis à jour (${PARTNER_ACCOUNT_STATUS_LABELS[status]}).`);
      await Promise.all([loadOverview(), loadTabData(), openPartnerDetail(partnerId)]);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Échec de mise à jour du statut.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleReviewKyc = async (partnerId: string, decision: 'VERIFIED' | 'REJECTED') => {
    let reason: string | undefined;
    if (decision === 'REJECTED') {
      const r = window.prompt('Motif du refus de la pièce d’identité (obligatoire) :');
      if (!r || r.trim().length < 4) return;
      reason = r.trim();
    }
    setActionBusy(true);
    try {
      await apiFetch(`/admin/partners/${partnerId}/kyc/review`, {
        method: 'POST',
        body: { decision, reason },
      });
      setFeedback(
        decision === 'VERIFIED'
          ? 'Identité partenaire validée avec succès.'
          : 'Pièce d’identité refusée et partenaire notifié.',
      );
      await Promise.all([loadOverview(), loadTabData(), openPartnerDetail(partnerId)]);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Erreur lors de la validation KYC.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleManualAttribution = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionBusy(true);
    setFeedback(null);
    setError(null);
    try {
      await apiFetch('/admin/partners/referrals/manual', {
        method: 'POST',
        body: manualForm,
      });
      setFeedback('Attribution commerciale enregistrée avec trace dans le journal.');
      setManualForm({ merchantId: '', partnerCode: '', reason: '' });
      await Promise.all([loadOverview(), loadTabData()]);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Échec de l’attribution manuelle.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleCommissionStatus = async (
    id: string,
    status: 'PENDING' | 'AVAILABLE' | 'CANCELLED',
  ) => {
    const reason = window.prompt(
      `Motif administratif (${PARTNER_COMMISSION_STATUS_LABELS[status]}) :`,
      status === 'AVAILABLE'
        ? 'Validée par l’administration.'
        : status === 'CANCELLED'
          ? 'Paiement annulé / remboursé ou fraude avérée.'
          : 'Mise en vérification manuelle.',
    );
    if (!reason || reason.trim().length < 4) return;
    setActionBusy(true);
    try {
      await apiFetch(`/admin/partners/commissions/${id}/status`, {
        method: 'POST',
        body: { status, reason: reason.trim() },
      });
      setFeedback('Commission mise à jour.');
      await Promise.all([loadOverview(), loadTabData()]);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Erreur lors de la modification.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleReviewWithdrawal = async (
    id: string,
    action: 'APPROVE' | 'MARK_PAID' | 'REJECT',
  ) => {
    let externalTxRef: string | undefined;
    let adminNote: string | undefined;

    if (action === 'MARK_PAID') {
      const tx = window.prompt(
        'Référence transaction Mobile Money / Banque (facultatif mais recommandé) :',
        '',
      );
      if (tx === null) return;
      externalTxRef = tx.trim() || undefined;
    } else if (action === 'REJECT') {
      const r = window.prompt('Justification du refus (obligatoire, les fonds seront recrédités) :');
      if (!r || r.trim().length < 4) return;
      adminNote = r.trim();
    }

    setActionBusy(true);
    try {
      await apiFetch(`/admin/partners/withdrawals/${id}/review`, {
        method: 'POST',
        body: { action, externalTxRef, adminNote },
      });
      setFeedback('Demande de retrait traitée.');
      await Promise.all([loadOverview(), loadTabData()]);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Erreur lors du traitement du retrait.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleResolveDispute = async (
    dispute: AdminDisputeRow,
    status: 'RESOLVED_KEEP' | 'RESOLVED_REASSIGN' | 'REJECTED',
  ) => {
    let reassignPartnerCode: string | undefined;
    if (status === 'RESOLVED_REASSIGN') {
      const code = window.prompt('Code partenaire vers lequel réattribuer le client (SC-PRT-...) :');
      if (!code || code.trim().length < 4) return;
      reassignPartnerCode = code.trim().toUpperCase();
    }
    const resolutionNote = window.prompt('Note de décision administrative (obligatoire) :');
    if (!resolutionNote || resolutionNote.trim().length < 4) return;

    setActionBusy(true);
    try {
      await apiFetch(`/admin/partners/disputes/${dispute.id}/resolve`, {
        method: 'POST',
        body: {
          status,
          reassignPartnerCode,
          resolutionNote: resolutionNote.trim(),
        },
      });
      setFeedback('Litige résolu et notifié.');
      await Promise.all([loadOverview(), loadTabData()]);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Impossible de résoudre le litige.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionBusy(true);
    setFeedback(null);
    setError(null);
    try {
      await apiFetch('/admin/partners/program-settings', {
        method: 'POST',
        body: {
          commissionRateBps: Number(settingsForm.commissionRateBps),
          minWithdrawalXof: Number(settingsForm.minWithdrawalXof),
          commissionHoldDays: Number(settingsForm.commissionHoldDays),
          processingDelayLabel: settingsForm.processingDelayLabel,
          isRegistrationOpen: settingsForm.isRegistrationOpen,
        },
      });
      setFeedback('Paramètres du Programme Partenaires mis à jour.');
      await loadOverview();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Erreur lors de la sauvegarde.');
    } finally {
      setActionBusy(false);
    }
  };

  const tabs: Array<{ id: AdminTab; label: string; badge?: number; icon: React.ReactNode }> = [
    {
      id: 'partners',
      label: 'Partenaires & KYC',
      badge: overview?.kpis.pendingKycCount || undefined,
      icon: <Users className="h-4 w-4" aria-hidden="true" />,
    },
    {
      id: 'referrals',
      label: 'Clients & Attribution',
      icon: <Store className="h-4 w-4" aria-hidden="true" />,
    },
    {
      id: 'commissions',
      label: 'Commissions',
      icon: <Award className="h-4 w-4" aria-hidden="true" />,
    },
    {
      id: 'withdrawals',
      label: 'Retraits & Paiements',
      badge: overview?.kpis.pendingWithdrawalsCount || undefined,
      icon: <CreditCard className="h-4 w-4" aria-hidden="true" />,
    },
    {
      id: 'disputes',
      label: 'Fraudes & Litiges',
      badge: overview?.kpis.openDisputesCount || undefined,
      icon: <FileWarning className="h-4 w-4" aria-hidden="true" />,
    },
    {
      id: 'settings',
      label: 'Paramètres',
      icon: <Settings className="h-4 w-4" aria-hidden="true" />,
    },
  ];

  return (
    <AppShell allowedRoles={['SUPER_ADMIN']} title="Gestion des partenaires">
      <div className="space-y-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-xl font-bold text-slate-900">
              Gestion des partenaires ShopControl
            </h1>
            <p className="text-sm text-slate-600">
              Supervision du réseau commercial : partenaires, KYC, attributions, 20 % commissions,
              retraits et prévention des fraudes.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              void loadOverview();
              void loadTabData();
            }}
            className="inline-flex items-center gap-2 self-start rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Actualiser
          </button>
        </div>

        {feedback && (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
            <span className="inline-flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
              {feedback}
            </span>
            <button type="button" onClick={() => setFeedback(null)} className="text-xs font-semibold">
              Fermer
            </button>
          </div>
        )}

        {error && <ErrorState message={error} onRetry={loadOverview} />}

        {/* Vue globale KPIs */}
        {loadingOverview ? (
          <LoadingSkeleton rows={2} />
        ) : overview ? (
          <div className="grid grid-cols-2 gap-2.5 sm:gap-4 xl:grid-cols-4">
            <div className="min-w-0 rounded-2xl border border-slate-200 bg-white p-3.5 sm:p-5 shadow-xs">
              <div className="flex items-center justify-between gap-1 text-[11px] sm:text-xs font-semibold text-slate-600">
                <span className="truncate">Partenaires inscrits</span>
                <Users className="h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0 text-forest-700" aria-hidden="true" />
              </div>
              <p className="mt-1.5 sm:mt-2 truncate text-lg sm:text-2xl font-extrabold text-slate-900">
                {overview.kpis.partnersTotal}
              </p>
              <p className="mt-1 truncate text-[10px] sm:text-xs text-slate-500">
                {overview.kpis.partnersActive} actifs · {overview.kpis.pendingKycCount} KYC en
                attente
              </p>
            </div>

            <div className="min-w-0 rounded-2xl border border-slate-200 bg-white p-3.5 sm:p-5 shadow-xs">
              <div className="flex items-center justify-between gap-1 text-[11px] sm:text-xs font-semibold text-slate-600">
                <span className="truncate">Clients apportés</span>
                <Store className="h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0 text-emerald-600" aria-hidden="true" />
              </div>
              <p className="mt-1.5 sm:mt-2 truncate text-lg sm:text-2xl font-extrabold text-slate-900">
                {overview.kpis.referralsTotal}
              </p>
              <p className="mt-1 truncate text-[10px] sm:text-xs text-slate-500">
                {overview.kpis.openDisputesCount} litige(s) ouvert(s)
              </p>
            </div>

            <div className="min-w-0 rounded-2xl border border-slate-200 bg-white p-3.5 sm:p-5 shadow-xs">
              <div className="flex items-center justify-between gap-1 text-[11px] sm:text-xs font-semibold text-emerald-700">
                <span className="truncate">Commissions dues</span>
                <Wallet className="h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0" aria-hidden="true" />
              </div>
              <p className="mt-1.5 sm:mt-2 truncate text-lg sm:text-2xl font-extrabold text-slate-900">
                {formatXof(overview.kpis.commissionsDueXof)}
              </p>
              <p className="mt-1 truncate text-[10px] sm:text-xs text-slate-500">
                Attente : {formatXof(overview.kpis.commissionsPendingXof)} · Payé :{' '}
                {formatXof(overview.kpis.totalPaidXof)}
              </p>
            </div>

            <div className="min-w-0 rounded-2xl border border-amber-200 bg-white p-3.5 sm:p-5 shadow-xs">
              <div className="flex items-center justify-between gap-1 text-[11px] sm:text-xs font-semibold text-amber-700">
                <span className="truncate">Retraits en attente</span>
                <CreditCard className="h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0" aria-hidden="true" />
              </div>
              <p className="mt-1.5 sm:mt-2 truncate text-lg sm:text-2xl font-extrabold text-slate-900">
                {formatXof(overview.kpis.pendingWithdrawalsAmountXof)}
              </p>
              <p className="mt-1 truncate text-[10px] sm:text-xs text-slate-500">
                {overview.kpis.pendingWithdrawalsCount} demande(s) à traiter
              </p>
            </div>
          </div>
        ) : null}

        {/* Navigation par onglets (scroll horizontal fluide sur mobile) */}
        <div
          role="tablist"
          aria-label="Menus gestion des partenaires"
          className="flex gap-1.5 overflow-x-auto rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xs sm:flex-wrap sm:gap-2 sm:p-2"
        >
          {tabs.map((t) => {
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                role="tab"
                type="button"
                aria-selected={active}
                onClick={() => setTab(t.id)}
                className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-3 py-2 text-xs font-bold transition sm:gap-2 sm:px-3.5 ${
                  active
                    ? 'bg-forest-900 text-white shadow-xs'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                {t.icon}
                <span>{t.label}</span>
                {t.badge ? (
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-extrabold ${
                      active ? 'bg-limeglow-400 text-forest-950' : 'bg-amber-100 text-amber-900'
                    }`}
                  >
                    {t.badge}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>

        {/* Contenu des onglets */}
        {tab === 'partners' && (
          <div className="space-y-4">
            <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3">
              <div className="relative w-full sm:flex-1 sm:min-w-[220px]">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  value={partnerSearch}
                  onChange={(e) => setPartnerSearch(e.target.value)}
                  placeholder="Nom, code SC-PRT-..., téléphone, ville..."
                  className="w-full rounded-xl border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm focus:border-emerald-600 focus:outline-none"
                />
              </div>
              <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center">
                <select
                  aria-label="Filtrer par statut compte"
                  value={partnerStatusFilter}
                  onChange={(e) => setPartnerStatusFilter(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs font-semibold text-slate-700 sm:w-auto sm:px-3"
                >
                  <option value="">Tous statuts</option>
                  {PARTNER_ACCOUNT_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {PARTNER_ACCOUNT_STATUS_LABELS[s]}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Filtrer par statut KYC"
                  value={partnerKycFilter}
                  onChange={(e) => setPartnerKycFilter(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs font-semibold text-slate-700 sm:w-auto sm:px-3"
                >
                  <option value="">Tous KYC</option>
                  {PARTNER_KYC_STATUSES.map((k) => (
                    <option key={k} value={k}>
                      KYC : {PARTNER_KYC_STATUS_LABELS[k]}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {tabLoading ? (
              <LoadingSkeleton rows={4} />
            ) : partners.length === 0 ? (
              <EmptyState
                title="Aucun partenaire trouvé"
                description="Les jeunes commerciaux peuvent s’inscrire gratuitement depuis /partners/register."
              />
            ) : (
              <>
                {/* Cartes mobiles Partenaires (< md) */}
                <div className="space-y-3 md:hidden">
                  {partners.map((p) => (
                    <div
                      key={p.id}
                      className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate font-bold text-slate-900">{p.fullName}</p>
                          <p className="truncate text-xs text-slate-500">
                            {p.phone} · {p.city}
                          </p>
                          <p className="mt-0.5 font-mono text-[11px] font-bold text-forest-800">
                            {p.partnerCode}
                          </p>
                        </div>
                        <div className="flex shrink-0 flex-col items-end gap-1">
                          <span
                            className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                              p.status === 'ACTIVE'
                                ? 'bg-emerald-50 text-emerald-700'
                                : 'bg-rose-50 text-rose-700'
                            }`}
                          >
                            {PARTNER_ACCOUNT_STATUS_LABELS[p.status]}
                          </span>
                          <span
                            className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                              p.kycStatus === 'VERIFIED'
                                ? 'bg-emerald-50 text-emerald-700'
                                : p.kycStatus === 'PENDING'
                                  ? 'bg-amber-50 text-amber-800'
                                  : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            KYC : {PARTNER_KYC_STATUS_LABELS[p.kycStatus]}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2 border-t border-slate-100 pt-2 text-xs">
                        <div className="min-w-0 space-y-0.5">
                          <p className="text-slate-600">
                            <strong className="text-slate-900">{p._count.referrals}</strong> boutique(s)
                            {p.fraudFlagsCount > 0 ? (
                              <span className="ml-1.5 rounded-full bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-700">
                                {p.fraudFlagsCount} alerte(s)
                              </span>
                            ) : null}
                          </p>
                          <p className="font-bold text-emerald-700">
                            Dispo : {formatXof(p.wallet?.availableBalanceXof ?? 0)} · Payé :{' '}
                            {formatXof(p.wallet?.paidTotalXof ?? 0)}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => void openPartnerDetail(p.id)}
                          className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-forest-900 px-3 py-1.5 text-xs font-bold text-white"
                        >
                          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                          Inspecter
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Tableau desktop Partenaires (md+) */}
                <div className="hidden md:block overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
                  <div className="overflow-x-auto">
                    <table className="min-w-full divide-y divide-slate-200 text-sm">
                      <thead className="bg-slate-50">
                        <tr className="text-left text-xs font-semibold uppercase tracking-wider text-slate-500">
                          <th className="px-4 py-3">Partenaire</th>
                          <th className="px-4 py-3">Code & Ville</th>
                          <th className="px-4 py-3">Clients</th>
                          <th className="px-4 py-3">Disponible / Payé</th>
                          <th className="px-4 py-3">KYC / Statut</th>
                          <th className="px-4 py-3 text-right">Fiche</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {partners.map((p) => (
                          <tr key={p.id} className="hover:bg-slate-50/70">
                            <td className="px-4 py-3">
                              <p className="font-semibold text-slate-900">{p.fullName}</p>
                              <p className="text-xs text-slate-500">
                                {p.phone} · {p.email}
                              </p>
                            </td>
                            <td className="px-4 py-3">
                              <p className="font-mono text-xs font-bold text-forest-800">
                                {p.partnerCode}
                              </p>
                              <p className="text-xs text-slate-500">{p.city}</p>
                            </td>
                            <td className="px-4 py-3 text-xs font-semibold text-slate-700">
                              {p._count.referrals} boutique(s)
                              {p.fraudFlagsCount > 0 && (
                                <span className="ml-1.5 rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-700">
                                  {p.fraudFlagsCount} alerte(s)
                                </span>
                              )}
                            </td>
                            <td className="px-4 py-3 text-xs">
                              <p className="font-bold text-emerald-700">
                                Dispo : {formatXof(p.wallet?.availableBalanceXof ?? 0)}
                              </p>
                              <p className="text-slate-500">
                                Payé : {formatXof(p.wallet?.paidTotalXof ?? 0)}
                              </p>
                            </td>
                            <td className="px-4 py-3 space-y-1">
                              <div>
                                <span
                                  className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                                    p.kycStatus === 'VERIFIED'
                                      ? 'bg-emerald-50 text-emerald-700'
                                      : p.kycStatus === 'PENDING'
                                        ? 'bg-amber-50 text-amber-800'
                                        : 'bg-slate-100 text-slate-600'
                                  }`}
                                >
                                  KYC : {PARTNER_KYC_STATUS_LABELS[p.kycStatus]}
                                </span>
                              </div>
                              <div>
                                <span
                                  className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                                    p.status === 'ACTIVE'
                                      ? 'bg-emerald-50 text-emerald-700'
                                      : 'bg-rose-50 text-rose-700'
                                  }`}
                                >
                                  {PARTNER_ACCOUNT_STATUS_LABELS[p.status]}
                                </span>
                              </div>
                            </td>
                            <td className="px-4 py-3 text-right">
                              <button
                                type="button"
                                onClick={() => void openPartnerDetail(p.id)}
                                className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-forest-900 hover:text-white transition"
                              >
                                <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                                Inspecter
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </>
            )}
          </div>
        )}

        {tab === 'referrals' && (
          <div className="space-y-6">
            {/* Attribution / réattribution manuelle */}
            <form
              onSubmit={handleManualAttribution}
              className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4"
            >
              <h2 className="text-sm font-bold text-slate-900">
                Attribution ou réattribution manuelle (Admin)
              </h2>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Marchand *</label>
                  {merchantsList.length > 0 ? (
                    <select
                      required
                      value={manualForm.merchantId}
                      onChange={(e) => setManualForm({ ...manualForm, merchantId: e.target.value })}
                      className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                    >
                      <option value="">Sélectionner une boutique...</option>
                      {merchantsList.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name} ({m.phone})
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      required
                      value={manualForm.merchantId}
                      onChange={(e) => setManualForm({ ...manualForm, merchantId: e.target.value })}
                      placeholder="UUID du marchand"
                      className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                    />
                  )}
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Code partenaire (SC-PRT-...) *
                  </label>
                  <input
                    required
                    value={manualForm.partnerCode}
                    onChange={(e) => setManualForm({ ...manualForm, partnerCode: e.target.value })}
                    placeholder="SC-PRT-XXXXXX"
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-xs uppercase"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700">
                    Justification (traçabilité audit) *
                  </label>
                  <div className="mt-1 flex gap-2">
                    <input
                      required
                      minLength={4}
                      value={manualForm.reason}
                      onChange={(e) => setManualForm({ ...manualForm, reason: e.target.value })}
                      placeholder="Ex: Validation preuve prospection terrain..."
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                    />
                    <button
                      type="submit"
                      disabled={actionBusy}
                      className="shrink-0 rounded-xl bg-forest-900 px-4 py-2 text-xs font-bold text-white hover:bg-forest-800 disabled:opacity-50"
                    >
                      Attribuer
                    </button>
                  </div>
                </div>
              </div>
            </form>

            {tabLoading ? (
              <LoadingSkeleton rows={4} />
            ) : referrals.length === 0 ? (
              <EmptyState
                title="Aucune attribution enregistrée"
                description="Les inscriptions via lien ou formulaire terrain apparaîtront ici avec leur preuve horodatée."
              />
            ) : (
              <>
                <div className="space-y-3 md:hidden">
                  {referrals.map((r) => (
                    <div
                      key={r.id}
                      className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate font-bold text-slate-900">{r.merchant.name}</p>
                          <p className="text-xs text-slate-500">{r.merchant.phone}</p>
                        </div>
                        <StatusBadge status={r.merchant.status} />
                      </div>
                      <div className="border-t border-slate-100 pt-2 text-xs space-y-1">
                        <p className="text-slate-700">
                          Apporteur : <strong>{r.partner.fullName}</strong>{' '}
                          <span className="font-mono text-forest-800">({r.partner.partnerCode})</span>
                        </p>
                        <p className="text-slate-500">
                          {PARTNER_ACQUISITION_METHOD_LABELS[r.acquisitionMethod] || r.acquisitionMethod}{' '}
                          · {formatDateTimeInTimezone(r.attributedAt)}
                        </p>
                        <p className="font-semibold text-emerald-700">
                          Client : {formatXof(r.totalPaidXof)} · Comm. : {formatXof(r.totalCommissionXof)}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="hidden md:block overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
                  <div className="overflow-x-auto">
                    <table className="min-w-full divide-y divide-slate-200 text-sm">
                      <thead className="bg-slate-50">
                        <tr className="text-left text-xs font-semibold uppercase tracking-wider text-slate-500">
                          <th className="px-4 py-3">Client / Boutique</th>
                          <th className="px-4 py-3">Partenaire apporteur</th>
                          <th className="px-4 py-3">Méthode & Date</th>
                          <th className="px-4 py-3">Encaissé / Comm. 20 %</th>
                          <th className="px-4 py-3">Statut client</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {referrals.map((r) => (
                          <tr key={r.id}>
                            <td className="px-4 py-3">
                              <p className="font-semibold text-slate-900">{r.merchant.name}</p>
                              <p className="text-xs text-slate-500">{r.merchant.phone}</p>
                            </td>
                            <td className="px-4 py-3">
                              <p className="font-semibold text-slate-800">{r.partner.fullName}</p>
                              <p className="font-mono text-xs text-forest-800">
                                {r.partner.partnerCode}
                              </p>
                            </td>
                            <td className="px-4 py-3 text-xs text-slate-600">
                              <p className="font-medium">
                                {PARTNER_ACQUISITION_METHOD_LABELS[r.acquisitionMethod] ||
                                  r.acquisitionMethod}
                              </p>
                              <p>{formatDateTimeInTimezone(r.attributedAt)}</p>
                            </td>
                            <td className="px-4 py-3 text-xs">
                              <p className="text-slate-700">Client : {formatXof(r.totalPaidXof)}</p>
                              <p className="font-bold text-emerald-700">
                                Comm. : {formatXof(r.totalCommissionXof)}
                              </p>
                            </td>
                            <td className="px-4 py-3">
                              <StatusBadge status={r.merchant.status} />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </>
            )}
          </div>
        )}

        {tab === 'commissions' && (
          <div className="space-y-4">
            <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
              <p className="text-xs sm:text-sm text-slate-600">
                Contrôle des commissions générées côté serveur (20 %).
              </p>
              <select
                aria-label="Filtrer commissions"
                value={commissionFilter}
                onChange={(e) => setCommissionFilter(e.target.value)}
                className="w-full sm:w-auto rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700"
              >
                <option value="">Tous les statuts</option>
                {PARTNER_COMMISSION_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {PARTNER_COMMISSION_STATUS_LABELS[s]}
                  </option>
                ))}
              </select>
            </div>

            {tabLoading ? (
              <LoadingSkeleton rows={4} />
            ) : commissions.length === 0 ? (
              <EmptyState
                title="Aucune commission"
                description="Aucune commission ne correspond au filtre sélectionné."
              />
            ) : (
              <>
                <div className="space-y-3 md:hidden">
                  {commissions.map((c) => (
                    <div
                      key={c.id}
                      className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate font-bold text-slate-900">{c.merchant.name}</p>
                          <p className="truncate font-mono text-[11px] text-slate-500">
                            {c.reference} · {formatDateTimeInTimezone(c.createdAt)}
                          </p>
                        </div>
                        <span className="inline-flex shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-800">
                          {PARTNER_COMMISSION_STATUS_LABELS[c.status] || c.status}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2 border-t border-slate-100 pt-2 text-xs">
                        <div className="min-w-0 text-slate-600">
                          <p className="truncate font-semibold text-slate-800">
                            {c.partner.fullName} ({c.partner.partnerCode})
                          </p>
                          <p className="truncate text-[11px]">
                            Brut : {formatXof(c.grossAmountXof)}
                          </p>
                        </div>
                        <p className="shrink-0 text-sm font-extrabold text-emerald-700">
                          +{formatXof(c.commissionXof)}
                        </p>
                      </div>
                      {c.cancelledReason ? (
                        <p className="text-[11px] text-rose-700">{c.cancelledReason}</p>
                      ) : null}
                      {c.status !== 'PAID' ? (
                        <div className="flex flex-wrap justify-end gap-1.5 pt-1">
                          {c.status !== 'AVAILABLE' ? (
                            <button
                              type="button"
                              disabled={actionBusy}
                              onClick={() => void handleCommissionStatus(c.id, 'AVAILABLE')}
                              className="rounded-lg bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-700"
                            >
                              Valider
                            </button>
                          ) : null}
                          {c.status !== 'CANCELLED' ? (
                            <button
                              type="button"
                              disabled={actionBusy}
                              onClick={() => void handleCommissionStatus(c.id, 'CANCELLED')}
                              className="rounded-lg bg-rose-50 px-3 py-1.5 text-xs font-bold text-rose-700"
                            >
                              Annuler
                            </button>
                          ) : null}
                        </div>
                      ) : null}
                    </div>
                  ))}
                </div>
                <div className="hidden md:block overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
                  <div className="overflow-x-auto">
                    <table className="min-w-full divide-y divide-slate-200 text-sm">
                      <thead className="bg-slate-50">
                        <tr className="text-left text-xs font-semibold uppercase tracking-wider text-slate-500">
                          <th className="px-4 py-3">Réf. & Date</th>
                          <th className="px-4 py-3">Partenaire</th>
                          <th className="px-4 py-3">Client</th>
                          <th className="px-4 py-3">Brut / 20 %</th>
                          <th className="px-4 py-3">Statut</th>
                          <th className="px-4 py-3 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {commissions.map((c) => (
                          <tr key={c.id}>
                            <td className="px-4 py-3 text-xs">
                              <p className="font-mono font-bold text-slate-800">{c.reference}</p>
                              <p className="text-slate-500">{formatDateTimeInTimezone(c.createdAt)}</p>
                            </td>
                            <td className="px-4 py-3 text-xs">
                              <p className="font-semibold text-slate-900">{c.partner.fullName}</p>
                              <p className="font-mono text-forest-800">{c.partner.partnerCode}</p>
                            </td>
                            <td className="px-4 py-3 text-xs">
                              <p className="font-semibold text-slate-900">{c.merchant.name}</p>
                              <p className="text-slate-500">
                                {(SUBSCRIPTION_PLAN_LABELS as Record<string, string>)[c.planCode] ||
                                  c.planCode}{' '}
                                ·{' '}
                                {(SUBSCRIPTION_BILLING_CYCLE_LABELS as Record<string, string>)[
                                  c.billingCycle
                                ] || c.billingCycle}
                              </p>
                            </td>
                            <td className="px-4 py-3 text-xs">
                              <p className="text-slate-600">{formatXof(c.grossAmountXof)}</p>
                              <p className="font-bold text-emerald-700">
                                +{formatXof(c.commissionXof)}
                              </p>
                            </td>
                            <td className="px-4 py-3 text-xs">
                              <span className="inline-flex rounded-full bg-slate-100 px-2.5 py-0.5 font-semibold text-slate-800">
                                {PARTNER_COMMISSION_STATUS_LABELS[c.status] || c.status}
                              </span>
                              {c.cancelledReason && (
                                <p className="mt-1 text-[11px] text-rose-700">{c.cancelledReason}</p>
                              )}
                            </td>
                            <td className="px-4 py-3 text-right space-x-1.5">
                              {c.status !== 'PAID' && c.status !== 'AVAILABLE' && (
                                <button
                                  type="button"
                                  disabled={actionBusy}
                                  onClick={() => void handleCommissionStatus(c.id, 'AVAILABLE')}
                                  className="rounded-lg bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-700 hover:bg-emerald-100"
                                >
                                  Valider
                                </button>
                              )}
                              {c.status !== 'PAID' && c.status !== 'CANCELLED' && (
                                <button
                                  type="button"
                                  disabled={actionBusy}
                                  onClick={() => void handleCommissionStatus(c.id, 'CANCELLED')}
                                  className="rounded-lg bg-rose-50 px-2.5 py-1 text-xs font-bold text-rose-700 hover:bg-rose-100"
                                >
                                  Annuler
                                </button>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </>
            )}
          </div>
        )}

        {tab === 'withdrawals' && (
          <div className="space-y-4">
            <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
              <p className="text-xs sm:text-sm text-slate-600">
                Validation et versement des retraits partenaires.
              </p>
              <select
                aria-label="Filtrer retraits"
                value={withdrawalFilter}
                onChange={(e) => setWithdrawalFilter(e.target.value)}
                className="w-full sm:w-auto rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700"
              >
                <option value="">Tous les statuts</option>
                {PARTNER_WITHDRAWAL_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {PARTNER_WITHDRAWAL_STATUS_LABELS[s]}
                  </option>
                ))}
              </select>
            </div>

            {tabLoading ? (
              <LoadingSkeleton rows={4} />
            ) : withdrawals.length === 0 ? (
              <EmptyState
                title="Aucune demande de retrait"
                description="Les demandes soumises par les partenaires apparaîtront ici."
              />
            ) : (
              <>
                <div className="space-y-3 md:hidden">
                  {withdrawals.map((w) => (
                    <div
                      key={w.id}
                      className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate font-bold text-slate-900">{w.partner.fullName}</p>
                          <p className="truncate font-mono text-[11px] text-slate-500">
                            {w.reference} · {formatDateTimeInTimezone(w.createdAt)}
                          </p>
                        </div>
                        <span className="inline-flex shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-800">
                          {PARTNER_WITHDRAWAL_STATUS_LABELS[w.status] || w.status}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2 border-t border-slate-100 pt-2 text-xs">
                        <div className="min-w-0 text-slate-600">
                          <p className="font-semibold text-slate-800">
                            {PARTNER_PAYOUT_METHOD_LABELS[w.paymentMethodCode] || w.paymentMethodCode}
                          </p>
                          <p className="truncate text-[11px]">
                            {w.accountName} · {w.accountNumber}
                          </p>
                        </div>
                        <p className="shrink-0 text-sm font-extrabold text-slate-900">
                          {formatXof(w.amountXof)}
                        </p>
                      </div>
                      {w.payment?.externalTxRef ? (
                        <p className="font-mono text-[11px] text-emerald-700">
                          Tx: {w.payment.externalTxRef}
                        </p>
                      ) : null}
                      {(w.status === 'PENDING' || w.status === 'APPROVED') ? (
                        <div className="flex flex-wrap justify-end gap-1.5 pt-1">
                          {w.status === 'PENDING' ? (
                            <button
                              type="button"
                              disabled={actionBusy}
                              onClick={() => void handleReviewWithdrawal(w.id, 'APPROVE')}
                              className="rounded-lg bg-sky-50 px-3 py-1.5 text-xs font-bold text-sky-700"
                            >
                              Valider
                            </button>
                          ) : null}
                          <button
                            type="button"
                            disabled={actionBusy}
                            onClick={() => void handleReviewWithdrawal(w.id, 'MARK_PAID')}
                            className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white"
                          >
                            Marquer payé
                          </button>
                          <button
                            type="button"
                            disabled={actionBusy}
                            onClick={() => void handleReviewWithdrawal(w.id, 'REJECT')}
                            className="rounded-lg bg-rose-50 px-3 py-1.5 text-xs font-bold text-rose-700"
                          >
                            Refuser
                          </button>
                        </div>
                      ) : null}
                    </div>
                  ))}
                </div>
                <div className="hidden md:block overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
                  <div className="overflow-x-auto">
                    <table className="min-w-full divide-y divide-slate-200 text-sm">
                      <thead className="bg-slate-50">
                        <tr className="text-left text-xs font-semibold uppercase tracking-wider text-slate-500">
                          <th className="px-4 py-3">Réf. & Date</th>
                          <th className="px-4 py-3">Partenaire</th>
                          <th className="px-4 py-3">Bénéficiaire</th>
                          <th className="px-4 py-3">Montant</th>
                          <th className="px-4 py-3">Statut</th>
                          <th className="px-4 py-3 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {withdrawals.map((w) => (
                          <tr key={w.id}>
                            <td className="px-4 py-3 text-xs">
                              <p className="font-mono font-bold text-slate-800">{w.reference}</p>
                              <p className="text-slate-500">{formatDateTimeInTimezone(w.createdAt)}</p>
                            </td>
                            <td className="px-4 py-3 text-xs">
                              <p className="font-semibold text-slate-900">{w.partner.fullName}</p>
                              <p className="text-slate-500">
                                {w.partner.partnerCode} · KYC :{' '}
                                {PARTNER_KYC_STATUS_LABELS[w.partner.kycStatus]}
                              </p>
                            </td>
                            <td className="px-4 py-3 text-xs">
                              <p className="font-semibold text-slate-800">
                                {PARTNER_PAYOUT_METHOD_LABELS[w.paymentMethodCode] ||
                                  w.paymentMethodCode}
                              </p>
                              <p className="text-slate-600">
                                {w.accountName} · {w.accountNumber}
                              </p>
                            </td>
                            <td className="px-4 py-3 font-bold text-slate-900">
                              {formatXof(w.amountXof)}
                            </td>
                            <td className="px-4 py-3 text-xs">
                              <span className="inline-flex rounded-full bg-slate-100 px-2.5 py-0.5 font-semibold text-slate-800">
                                {PARTNER_WITHDRAWAL_STATUS_LABELS[w.status] || w.status}
                              </span>
                              {w.payment?.externalTxRef && (
                                <p className="mt-1 font-mono text-[11px] text-emerald-700">
                                  Tx: {w.payment.externalTxRef}
                                </p>
                              )}
                            </td>
                            <td className="px-4 py-3 text-right space-x-1.5 whitespace-nowrap">
                              {w.status === 'PENDING' && (
                                <button
                                  type="button"
                                  disabled={actionBusy}
                                  onClick={() => void handleReviewWithdrawal(w.id, 'APPROVE')}
                                  className="rounded-lg bg-sky-50 px-2.5 py-1 text-xs font-bold text-sky-700 hover:bg-sky-100"
                                >
                                  Valider
                                </button>
                              )}
                              {(w.status === 'PENDING' || w.status === 'APPROVED') && (
                                <>
                                  <button
                                    type="button"
                                    disabled={actionBusy}
                                    onClick={() => void handleReviewWithdrawal(w.id, 'MARK_PAID')}
                                    className="rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-bold text-white hover:bg-emerald-700"
                                  >
                                    Marquer payé
                                  </button>
                                  <button
                                    type="button"
                                    disabled={actionBusy}
                                    onClick={() => void handleReviewWithdrawal(w.id, 'REJECT')}
                                    className="rounded-lg bg-rose-50 px-2.5 py-1 text-xs font-bold text-rose-700 hover:bg-rose-100"
                                  >
                                    Refuser
                                  </button>
                                </>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </>
            )}
          </div>
        )}

        {tab === 'disputes' && (
          <div className="space-y-4">
            {tabLoading ? (
              <LoadingSkeleton rows={4} />
            ) : disputes.length === 0 ? (
              <EmptyState
                title="Aucun litige ou signalement"
                description="Les contestations d’attribution ou signalements de doublons apparaîtront ici."
              />
            ) : (
              <div className="space-y-3">
                {disputes.map((d) => (
                  <div
                    key={d.id}
                    className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-3"
                  >
                    <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-start">
                      <div>
                        <p className="text-sm font-bold text-slate-900">
                          {d.merchantPhoneOrName}{' '}
                          {d.merchant ? `(${d.merchant.name})` : ''}
                        </p>
                        <p className="text-xs text-slate-500">
                          Signalé par {d.partner.fullName} ({d.partner.partnerCode}) ·{' '}
                          {formatDateTimeInTimezone(d.createdAt)}
                        </p>
                      </div>
                      <span className="inline-flex rounded-full bg-amber-50 px-2.5 py-1 text-xs font-bold text-amber-900">
                        {PARTNER_DISPUTE_STATUS_LABELS[d.status] || d.status}
                      </span>
                    </div>
                    <p className="text-sm text-slate-700">{d.reason}</p>
                    {d.evidenceNote && (
                      <p className="text-xs text-slate-500">Preuve : {d.evidenceNote}</p>
                    )}
                    {d.adminResolutionNote && (
                      <p className="rounded-xl bg-slate-50 p-3 text-xs text-slate-700">
                        Décision : {d.adminResolutionNote}
                      </p>
                    )}
                    {(d.status === 'OPEN' || d.status === 'UNDER_REVIEW') && (
                      <div className="flex flex-wrap gap-2 pt-1">
                        <button
                          type="button"
                          disabled={actionBusy}
                          onClick={() => void handleResolveDispute(d, 'RESOLVED_KEEP')}
                          className="rounded-lg bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-700 hover:bg-emerald-100"
                        >
                          Maintenir attribution
                        </button>
                        {d.merchantId && (
                          <button
                            type="button"
                            disabled={actionBusy}
                            onClick={() => void handleResolveDispute(d, 'RESOLVED_REASSIGN')}
                            className="rounded-lg bg-sky-50 px-3 py-1.5 text-xs font-bold text-sky-700 hover:bg-sky-100"
                          >
                            Réattribuer à un autre partenaire
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={actionBusy}
                          onClick={() => void handleResolveDispute(d, 'REJECTED')}
                          className="rounded-lg bg-rose-50 px-3 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-100"
                        >
                          Rejeter
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === 'settings' && (
          <form
            onSubmit={handleSaveSettings}
            className="max-w-2xl rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-5"
          >
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Paramètres du Programme Partenaires
              </h2>
              <p className="text-xs text-slate-600">
                Option A active par défaut : délai de mise en disponibilité = 0 jour (crédité
                directement en « Disponible » dès paiement validé).
              </p>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Taux de commission (bps · 2000 = 20 %)
                </label>
                <input
                  type="number"
                  min={100}
                  max={5000}
                  required
                  value={settingsForm.commissionRateBps}
                  onChange={(e) =>
                    setSettingsForm({
                      ...settingsForm,
                      commissionRateBps: Number(e.target.value),
                    })
                  }
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Seuil minimum de retrait (FCFA)
                </label>
                <input
                  type="number"
                  min={1000}
                  max={1000000}
                  step={500}
                  required
                  value={settingsForm.minWithdrawalXof}
                  onChange={(e) =>
                    setSettingsForm({
                      ...settingsForm,
                      minWithdrawalXof: Number(e.target.value),
                    })
                  }
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Délai avant disponibilité (jours · 0 = Option A immédiate)
                </label>
                <input
                  type="number"
                  min={0}
                  max={60}
                  required
                  value={settingsForm.commissionHoldDays}
                  onChange={(e) =>
                    setSettingsForm({
                      ...settingsForm,
                      commissionHoldDays: Number(e.target.value),
                    })
                  }
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Délai affiché pour les retraits
                </label>
                <input
                  type="text"
                  required
                  value={settingsForm.processingDelayLabel}
                  onChange={(e) =>
                    setSettingsForm({
                      ...settingsForm,
                      processingDelayLabel: e.target.value,
                    })
                  }
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>

            <label className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs font-medium text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={settingsForm.isRegistrationOpen}
                onChange={(e) =>
                  setSettingsForm({ ...settingsForm, isRegistrationOpen: e.target.checked })
                }
                className="h-4 w-4 rounded border-slate-300 text-emerald-700"
              />
              Inscriptions automatiques de nouveaux partenaires ouvertes sur le site
            </label>

            <button
              type="submit"
              disabled={actionBusy}
              className="rounded-xl bg-forest-900 px-5 py-2.5 text-sm font-bold text-white hover:bg-forest-800 disabled:opacity-50"
            >
              Enregistrer les paramètres
            </button>
          </form>
        )}

        {/* Modale Fiche individuelle Partenaire */}
        {(selectedPartner || detailLoading) && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Fiche individuelle partenaire"
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-2.5 sm:p-4 overflow-y-auto"
          >
            <div className="w-full max-w-3xl max-h-[92vh] overflow-y-auto rounded-2xl sm:rounded-3xl bg-white p-4 sm:p-6 shadow-2xl space-y-4 sm:space-y-5">
              {detailLoading || !selectedPartner ? (
                <LoadingSkeleton rows={5} />
              ) : (
                <>
                  <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-4">
                    <div>
                      <p className="font-mono text-xs font-bold text-emerald-700">
                        {selectedPartner.partnerCode}
                      </p>
                      <h2 className="text-lg font-bold text-slate-900">
                        {selectedPartner.fullName}
                      </h2>
                      <p className="text-xs text-slate-500">
                        {selectedPartner.phone} · {selectedPartner.email} · {selectedPartner.city}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedPartner(null)}
                      aria-label="Fermer la fiche"
                      className="rounded-xl p-2 text-slate-500 hover:bg-slate-100"
                    >
                      <X className="h-5 w-5" />
                    </button>
                  </div>

                  {/* Alerte fraude */}
                  {selectedPartner.fraudFlagsCount > 0 && (
                    <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-900">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                      <div>
                        <p className="font-bold">
                          {selectedPartner.fraudFlagsCount} alerte(s) anti-fraude détectée(s)
                        </p>
                        {selectedPartner.lastFraudNote && <p>{selectedPartner.lastFraudNote}</p>}
                      </div>
                    </div>
                  )}

                  {/* Identité facultative & Coordonnées */}
                  <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-bold text-slate-900">
                          Identité (facultative) : {PARTNER_KYC_STATUS_LABELS[selectedPartner.kycStatus]}
                        </p>
                        {selectedPartner.kycIdType && (
                          <p className="text-xs text-slate-600">
                            {PARTNER_KYC_ID_TYPE_LABELS[selectedPartner.kycIdType]} · N°{' '}
                            {selectedPartner.kycIdNumber}
                          </p>
                        )}
                        {selectedPartner.payoutMethodCode && (
                          <p className="text-xs text-slate-600">
                            Compte :{' '}
                            {PARTNER_PAYOUT_METHOD_LABELS[selectedPartner.payoutMethodCode]} ·{' '}
                            {selectedPartner.payoutAccountName} ({selectedPartner.payoutAccountNumber})
                          </p>
                        )}
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {selectedPartner.kycStatus !== 'VERIFIED' && (
                          <button
                            type="button"
                            disabled={actionBusy}
                            onClick={() => void handleReviewKyc(selectedPartner.id, 'VERIFIED')}
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"
                          >
                            <ShieldCheck className="h-3.5 w-3.5" />
                            Valider KYC
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={actionBusy}
                          onClick={() => void handleReviewKyc(selectedPartner.id, 'REJECTED')}
                          className="rounded-lg bg-rose-50 px-3 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-100"
                        >
                          Refuser KYC
                        </button>
                      </div>
                    </div>

                    {(selectedPartner.kycDocumentUrl || selectedPartner.kycBackUrl) && (
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        {selectedPartner.kycDocumentUrl && (
                          <a
                            href={selectedPartner.kycDocumentUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="block overflow-hidden rounded-xl border border-slate-200 bg-white p-2 text-center text-xs font-semibold text-emerald-700 hover:underline"
                          >
                            <img
                              src={selectedPartner.kycDocumentUrl}
                              alt="Recto pièce d'identité"
                              className="mb-1.5 h-36 w-full rounded-lg object-cover"
                            />
                            Ouvrir recto
                          </a>
                        )}
                        {selectedPartner.kycBackUrl && (
                          <a
                            href={selectedPartner.kycBackUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="block overflow-hidden rounded-xl border border-slate-200 bg-white p-2 text-center text-xs font-semibold text-emerald-700 hover:underline"
                          >
                            <img
                              src={selectedPartner.kycBackUrl}
                              alt="Verso pièce d'identité"
                              className="mb-1.5 h-36 w-full rounded-lg object-cover"
                            />
                            Ouvrir verso
                          </a>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Actions statut compte */}
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 p-4">
                    <div className="text-xs">
                      <span className="font-bold text-slate-900">
                        Statut du compte : {PARTNER_ACCOUNT_STATUS_LABELS[selectedPartner.status]}
                      </span>
                      {selectedPartner.statusReason && (
                        <p className="text-slate-500">{selectedPartner.statusReason}</p>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {selectedPartner.status !== 'ACTIVE' && (
                        <button
                          type="button"
                          disabled={actionBusy}
                          onClick={() => void handleUpdatePartnerStatus(selectedPartner.id, 'ACTIVE')}
                          className="rounded-lg bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-700 hover:bg-emerald-100"
                        >
                          Réactiver
                        </button>
                      )}
                      {selectedPartner.status !== 'LIMITED' && (
                        <button
                          type="button"
                          disabled={actionBusy}
                          onClick={() => void handleUpdatePartnerStatus(selectedPartner.id, 'LIMITED')}
                          className="rounded-lg bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-800 hover:bg-amber-100"
                        >
                          Limiter
                        </button>
                      )}
                      {selectedPartner.status !== 'SUSPENDED' && (
                        <button
                          type="button"
                          disabled={actionBusy}
                          onClick={() => void handleUpdatePartnerStatus(selectedPartner.id, 'SUSPENDED')}
                          className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-rose-700"
                        >
                          <ShieldAlert className="h-3.5 w-3.5" />
                          Suspendre
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Clients & Logs récents */}
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div className="rounded-2xl border border-slate-200 p-4 space-y-2">
                      <h3 className="text-xs font-bold uppercase text-slate-600">
                        Clients rattachés ({selectedPartner.referrals.length})
                      </h3>
                      {selectedPartner.referrals.length === 0 ? (
                        <p className="text-xs text-slate-500">Aucun client rattaché.</p>
                      ) : (
                        <ul className="space-y-2 text-xs">
                          {selectedPartner.referrals.slice(0, 8).map((r) => (
                            <li
                              key={r.id}
                              className="flex items-center justify-between border-b border-slate-100 pb-1.5"
                            >
                              <span className="font-medium text-slate-800">{r.merchant.name}</span>
                              <span className="text-slate-500">
                                {formatXof(
                                  r.merchant.platformPayments.reduce((s, p) => s + p.amountXof, 0),
                                )}
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>

                    <div className="rounded-2xl border border-slate-200 p-4 space-y-2">
                      <h3 className="text-xs font-bold uppercase text-slate-600">
                        Journal d’audit ({selectedPartner.auditLogs.length})
                      </h3>
                      {selectedPartner.auditLogs.length === 0 ? (
                        <p className="text-xs text-slate-500">Aucune entrée.</p>
                      ) : (
                        <ul className="space-y-1.5 text-[11px] max-h-48 overflow-y-auto">
                          {selectedPartner.auditLogs.slice(0, 10).map((log) => (
                            <li key={log.id} className="border-b border-slate-100 pb-1">
                              <span className="font-mono font-bold text-slate-700">{log.action}</span>
                              {log.reason && (
                                <span className="text-slate-500"> — {log.reason}</span>
                              )}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
