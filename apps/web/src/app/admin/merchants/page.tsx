'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Calendar,
  CreditCard,
  ExternalLink,
  Eye,
  Plus,
  Search,
  Share2,
  ShieldAlert,
  Store,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import {
  formatDateTimeInTimezone,
  formatXof,
  parseOrangeMoneyReference,
  SHOP_TYPE_SHORT_LABELS,
  ShopType,
  SUBSCRIPTION_BILLING_CYCLE_LABELS,
  SUBSCRIPTION_PLAN_LABELS,
  SUBSCRIPTION_REFUND_STATUS_LABELS,
  SubscriptionBillingCycle,
  SubscriptionPlan,
  SubscriptionRefundStatus,
  TenantStatus,
  TENANT_STATUSES,
  TENANT_STATUS_LABELS,
} from '@shopcontrol/shared';
import { apiFetch, ApiError } from '@/lib/api-client';
import { useAuth } from '@/components/providers/AuthProvider';
import { AppShell } from '@/components/layout/AppShell';
import { ShopTypesMultiSelect } from '@/components/shops/ShopTypesMultiSelect';
import {
  ConfirmModal,
  EmptyState,
  ErrorState,
  LoadingSkeleton,
  StatusBadge,
} from '@/components/ui/StateViews';

interface MerchantRow {
  id: string;
  name: string;
  legalName?: string | null;
  phone: string;
  email: string;
  status: TenantStatus;
  statusReason: string | null;
  currency: string;
  defaultTimezone?: string;
  shopsCount: number;
  usersCount: number;
  paymentsCount?: number;
  totalPaidXof?: number;
  lastPaymentAt?: string | null;
  shops?: Array<{
    id: string;
    name: string;
    slug: string;
    shopType: string;
    status: string;
    dbStatus: string;
    createdAt: string;
  }>;
  subscription?: {
    planCode: string;
    billingCycle: string;
    priceXof: number;
    maxShops: number;
    maxAgentsPerShop: number;
    currentPeriodEnd: string;
    trialEndsAt: string | null;
    guaranteeEndsAt: string | null;
    refundStatus: string;
    cancelledAt: string | null;
  } | null;
  partnerReferral?: {
    partnerId: string;
    partnerCode: string;
    partnerName: string;
    acquisitionMethod: string;
    attributedAt: string;
  } | null;
  owner: {
    id: string;
    fullName: string;
    email: string;
    phone?: string | null;
    isActive?: boolean;
    mustChangePassword?: boolean;
    totpEnabled?: boolean;
    lastLoginAt?: string | null;
    createdAt?: string;
  } | null;
  createdAt: string;
  updatedAt?: string;
}

interface MerchantDetail extends MerchantRow {
  gracePeriodEndsAt: string | null;
  users: Array<{
    id: string;
    fullName: string;
    email: string;
    phone: string | null;
    role: string;
    isActive: boolean;
    mustChangePassword: boolean;
    totpEnabled: boolean;
    lastLoginAt: string | null;
    createdAt: string;
  }>;
  platformPayments: Array<{
    id: string;
    amountXof: number;
    paymentMethodCode: string;
    reference: string | null;
    periodLabel: string;
    isRefundedOrCancelled: boolean;
    paidAt: string;
  }>;
  renewalRequests: Array<{
    id: string;
    planCode: string;
    billingCycle: string;
    amountXof: number;
    paymentMethodCode: string;
    reference: string;
    status: string;
    reviewNote: string | null;
    createdAt: string;
  }>;
  recentAudit: Array<{
    id: string;
    action: string;
    entityType: string;
    actorName: string | null;
    reason: string | null;
    ipAddress: string | null;
    createdAt: string;
  }>;
}

export default function AdminMerchantsPage() {
  const router = useRouter();
  const { setSupportGrantId, refreshMe } = useAuth();

  const [items, setItems] = useState<MerchantRow[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState({
    merchantName: '',
    phone: '+223',
    email: '',
    ownerFullName: '',
    ownerEmail: '',
    ownerPassword: '',
    initialShopName: '',
    initialShopType: 'GROCERY' as ShopType,
    initialShopTypes: ['GROCERY'] as ShopType[],
  });
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [createdCredentials, setCreatedCredentials] = useState<{
    merchantName: string;
    ownerEmail: string;
    temporaryNumericPassword: string;
  } | null>(null);

  const [statusModal, setStatusModal] = useState<{
    merchant: MerchantRow;
    nextStatus: TenantStatus;
    reason: string;
  } | null>(null);

  const [supportModal, setSupportModal] = useState<{
    merchant: MerchantRow;
    reason: string;
    durationMinutes: number;
  } | null>(null);

  const [detailMerchant, setDetailMerchant] = useState<MerchantDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const openMerchantDetail = async (merchantId: string) => {
    setDetailLoading(true);
    setDetailMerchant(null);
    try {
      const detail = await apiFetch<MerchantDetail>(`/admin/merchants/${merchantId}`);
      setDetailMerchant(detail);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Impossible de charger la fiche du marchand.');
    } finally {
      setDetailLoading(false);
    }
  };

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams();
      if (search.trim()) qs.set('search', search.trim());
      if (statusFilter) qs.set('status', statusFilter);
      const res = await apiFetch<{ items: MerchantRow[] }>(`/admin/merchants?${qs.toString()}`);
      setItems(res.items);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Erreur de chargement des marchands.');
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleCreateMerchant = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setBusy(true);
    try {
      const created = await apiFetch<{
        merchant: { name: string };
        owner: { email: string };
        temporaryNumericPassword?: string | null;
      }>('/admin/merchants', {
        method: 'POST',
        body: {
          ...form,
          ownerPassword: form.ownerPassword.trim() || undefined,
          initialShopName: form.initialShopName.trim() || undefined,
          initialShopType: form.initialShopName.trim() ? form.initialShopType : undefined,
          initialShopTypes: form.initialShopName.trim() ? form.initialShopTypes : undefined,
        },
      });
      if (created.temporaryNumericPassword) {
        setCreatedCredentials({
          merchantName: created.merchant.name,
          ownerEmail: created.owner.email,
          temporaryNumericPassword: created.temporaryNumericPassword,
        });
      }
      setShowCreate(false);
      setForm({
        merchantName: '',
        phone: '+223',
        email: '',
        ownerFullName: '',
        ownerEmail: '',
        ownerPassword: '',
        initialShopName: '',
        initialShopType: 'GROCERY',
        initialShopTypes: ['GROCERY'],
      });
      await load();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Création impossible.');
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateStatus = async () => {
    if (!statusModal) return;
    setBusy(true);
    try {
      await apiFetch(`/admin/merchants/${statusModal.merchant.id}/status`, {
        method: 'PATCH',
        body: { status: statusModal.nextStatus, reason: statusModal.reason },
      });
      setStatusModal(null);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Erreur de mise à jour du statut.');
    } finally {
      setBusy(false);
    }
  };

  const handleOpenSupport = async () => {
    if (!supportModal) return;
    setBusy(true);
    try {
      const grant = await apiFetch<{ id: string }>('/admin/support-access', {
        method: 'POST',
        body: {
          merchantId: supportModal.merchant.id,
          reason: supportModal.reason,
          durationMinutes: supportModal.durationMinutes,
          readOnly: true,
        },
      });
      setSupportGrantId(grant.id);
      await refreshMe();
      setSupportModal(null);
      router.push('/owner');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Impossible d’ouvrir le mandat support.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AppShell
      allowedRoles={['SUPER_ADMIN']}
      title="Marchands"
      subtitle="Créez des entreprises marchandes, gérez leur statut ou ouvrez un accès support borné."
      headerActions={
        <button type="button" onClick={() => setShowCreate(true)} className="sc-hero-btn-primary">
          <Plus className="h-3.5 w-3.5" />
          Nouveau marchand
        </button>
      }
    >
      <div className="space-y-5">
        {createdCredentials ? (
          <div className="rounded-2xl border border-emerald-300 bg-emerald-50 p-4 text-xs text-emerald-950">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="font-extrabold">
                  Boutique créée : {createdCredentials.merchantName} (changement MDP obligatoire à la 1re connexion)
                </p>
                <p className="mt-1">
                  Identifiant : <strong className="font-mono">{createdCredentials.ownerEmail}</strong> · Code provisoire (0–9) :{' '}
                  <strong className="rounded bg-white px-2 py-0.5 font-mono text-sm text-forest-900">
                    {createdCredentials.temporaryNumericPassword}
                  </strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCreatedCredentials(null)}
                className="rounded-lg bg-white px-2.5 py-1 font-bold text-slate-700 hover:bg-slate-100"
              >
                Fermer
              </button>
            </div>
          </div>
        ) : null}

        <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:gap-3">
          <div className="relative flex-1 sm:min-w-[220px]">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Rechercher par nom, e-mail ou téléphone…"
              className="w-full rounded-xl border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filtrer par statut"
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm sm:w-auto"
          >
            <option value="">Tous les statuts</option>
            {TENANT_STATUSES.map((s) => (
              <option key={s} value={s}>
                {TENANT_STATUS_LABELS[s]}
              </option>
            ))}
          </select>
        </div>

        {loading ? (
          <LoadingSkeleton rows={5} />
        ) : error ? (
          <ErrorState message={error} onRetry={load} />
        ) : items.length === 0 ? (
          <EmptyState
            title="Aucun marchand enregistré"
            description="Créez votre premier compte marchand avec son propriétaire et sa première boutique."
          />
        ) : (
          <>
            {/* Cartes mobile (< md) */}
            <div className="space-y-3 md:hidden">
              {items.map((m) => (
                <div
                  key={`m-${m.id}`}
                  className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate font-bold text-slate-900">{m.name}</p>
                      <p className="truncate text-xs text-slate-500">
                        {m.email} · {m.phone}
                      </p>
                      <p className="mt-0.5 text-[11px] text-slate-400">
                        Inscrit le {formatDateTimeInTimezone(m.createdAt)}
                      </p>
                    </div>
                    <StatusBadge status={m.status} />
                  </div>
                  <div className="mt-3 space-y-1.5 rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-600">
                    <div className="flex flex-wrap items-center justify-between gap-1">
                      <span className="truncate">
                        Proprio : <strong>{m.owner ? m.owner.fullName : '—'}</strong>
                      </span>
                      <span className="shrink-0 font-semibold text-slate-800">
                        {m.shopsCount} boutique(s) · {m.usersCount} compte(s)
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-1 text-[11px]">
                      <span>
                        Offre :{' '}
                        <strong>
                          {m.subscription ? m.subscription.planCode : 'PRO'}
                        </strong>
                        {m.subscription?.currentPeriodEnd
                          ? ` (échéance ${new Date(m.subscription.currentPeriodEnd).toLocaleDateString('fr-FR')})`
                          : ''}
                      </span>
                      <span className="font-bold text-emerald-700">
                        Payé : {formatXof(m.totalPaidXof ?? 0)}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500">
                      Dernière connexion :{' '}
                      {m.owner?.lastLoginAt
                        ? formatDateTimeInTimezone(m.owner.lastLoginAt)
                        : 'Jamais connecté'}
                    </p>
                    {m.partnerReferral ? (
                      <p className="text-[11px] font-semibold text-emerald-700">
                        Partenaire : {m.partnerReferral.partnerName} ({m.partnerReferral.partnerCode})
                      </p>
                    ) : null}
                  </div>
                  <div className="mt-3 grid grid-cols-3 gap-1.5">
                    <button
                      type="button"
                      onClick={() => void openMerchantDetail(m.id)}
                      className="inline-flex items-center justify-center gap-1 rounded-xl bg-forest-900 py-2 text-xs font-semibold text-white"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      Fiche
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setStatusModal({
                          merchant: m,
                          nextStatus: m.status === 'SUSPENDED' ? 'ACTIVE' : 'SUSPENDED',
                          reason: '',
                        })
                      }
                      className="rounded-xl border border-slate-300 py-2 text-xs font-semibold text-slate-700"
                    >
                      Statut
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setSupportModal({ merchant: m, reason: '', durationMinutes: 30 })
                      }
                      className="inline-flex items-center justify-center gap-1 rounded-xl bg-indigo-50 py-2 text-xs font-semibold text-indigo-700"
                    >
                      <UserCheck className="h-3.5 w-3.5" />
                      Support
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* Tableau desktop (>= md) */}
            <div className="hidden overflow-x-auto rounded-2xl border border-slate-200 bg-white md:block">
              <table className="min-w-full divide-y divide-slate-200 text-sm">
                <thead className="bg-slate-50 text-left text-xs font-semibold uppercase text-slate-600">
                  <tr>
                    <th className="px-4 py-3">Entreprise &amp; Inscription</th>
                    <th className="px-4 py-3">Propriétaire &amp; Activité</th>
                    <th className="px-4 py-3">Boutiques &amp; Abonnement</th>
                    <th className="px-4 py-3">Statut</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {items.map((m) => (
                    <tr key={m.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-900">{m.name}</p>
                        <p className="text-xs text-slate-500">
                          {m.email} · {m.phone}
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-400">
                          Inscrit le {formatDateTimeInTimezone(m.createdAt)}
                        </p>
                        {m.partnerReferral ? (
                          <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                            <Share2 className="h-3 w-3" />
                            {m.partnerReferral.partnerCode} · {m.partnerReferral.partnerName}
                          </span>
                        ) : null}
                      </td>
                      <td className="px-4 py-3">
                        {m.owner ? (
                          <>
                            <p className="font-medium text-slate-800">{m.owner.fullName}</p>
                            <p className="text-xs text-slate-500">{m.owner.email}</p>
                            <p className="mt-0.5 text-[11px] text-slate-400">
                              Dernière connexion :{' '}
                              {m.owner.lastLoginAt
                                ? formatDateTimeInTimezone(m.owner.lastLoginAt)
                                : 'Jamais'}
                            </p>
                          </>
                        ) : (
                          <span className="text-xs text-slate-400">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <p className="font-semibold text-slate-800">
                          {m.shopsCount} boutique(s) · {m.usersCount} utilisateur(s)
                        </p>
                        {m.shops && m.shops.length > 0 ? (
                          <p className="mt-0.5 text-[11px] text-slate-500 truncate max-w-[230px]">
                            {m.shops
                              .map(
                                (s) =>
                                  `${s.name} (${SHOP_TYPE_SHORT_LABELS[s.shopType as ShopType] || s.shopType})`,
                              )
                              .join(', ')}
                          </p>
                        ) : null}
                        <p className="mt-0.5 text-[11px] text-slate-600">
                          {m.subscription
                            ? `${SUBSCRIPTION_PLAN_LABELS[m.subscription.planCode as SubscriptionPlan] || m.subscription.planCode} · fin ${new Date(m.subscription.currentPeriodEnd).toLocaleDateString('fr-FR')}`
                            : 'Abonnement non initialisé'}
                        </p>
                        <p className="mt-0.5 text-[11px] font-bold text-emerald-700">
                          Total encaissé : {formatXof(m.totalPaidXof ?? 0)}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge status={m.status} />
                        {m.statusReason ? (
                          <p className="mt-1 max-w-[160px] truncate text-[10px] text-slate-500" title={m.statusReason}>
                            {m.statusReason}
                          </p>
                        ) : null}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex flex-wrap justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => void openMerchantDetail(m.id)}
                            className="inline-flex items-center gap-1 rounded-lg bg-forest-900 px-2.5 py-1 text-xs font-semibold text-white hover:bg-forest-800"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            Voir fiche
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setStatusModal({
                                merchant: m,
                                nextStatus: m.status === 'SUSPENDED' ? 'ACTIVE' : 'SUSPENDED',
                                reason: '',
                              })
                            }
                            className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                          >
                            Statut
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setSupportModal({ merchant: m, reason: '', durationMinutes: 30 })
                            }
                            className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                          >
                            <UserCheck className="h-3.5 w-3.5" />
                            Assistance (RO)
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}

        {/* Modale Fiche complète du marchand */}
        {detailLoading || detailMerchant ? (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-3 sm:p-5"
            onClick={() => {
              if (!detailLoading) setDetailMerchant(null);
            }}
          >
            <div
              className="max-h-[92vh] w-full max-w-4xl overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl sm:p-6"
              onClick={(e) => e.stopPropagation()}
            >
              {detailLoading || !detailMerchant ? (
                <LoadingSkeleton rows={6} />
              ) : (
                <div className="space-y-5">
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-4">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-lg font-extrabold text-slate-900 sm:text-xl">
                          {detailMerchant.name}
                        </h2>
                        <StatusBadge status={detailMerchant.status} />
                      </div>
                      <p className="mt-1 text-xs text-slate-500">
                        {detailMerchant.email} · {detailMerchant.phone} · {detailMerchant.currency} ({detailMerchant.defaultTimezone})
                      </p>
                      <p className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-slate-600">
                        <Calendar className="h-3.5 w-3.5 text-brand-700" />
                        Inscrit le {formatDateTimeInTimezone(detailMerchant.createdAt)}
                        {detailMerchant.updatedAt
                          ? ` · Maj le ${formatDateTimeInTimezone(detailMerchant.updatedAt)}`
                          : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setDetailMerchant(null)}
                      aria-label="Fermer la fiche"
                      className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                    >
                      <X className="h-5 w-5" />
                    </button>
                  </div>

                  {/* Résumé Abonnement, Paiements & Partenaire */}
                  <div className="grid gap-3 sm:grid-cols-3">
                    <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5 text-xs space-y-1">
                      <p className="flex items-center gap-1.5 font-bold text-slate-800">
                        <CreditCard className="h-3.5 w-3.5 text-brand-700" />
                        Abonnement
                      </p>
                      {detailMerchant.subscription ? (
                        <>
                          <p className="font-semibold text-slate-900">
                            {SUBSCRIPTION_PLAN_LABELS[detailMerchant.subscription.planCode as SubscriptionPlan] ||
                              detailMerchant.subscription.planCode}{' '}
                            ·{' '}
                            {SUBSCRIPTION_BILLING_CYCLE_LABELS[
                              detailMerchant.subscription.billingCycle as SubscriptionBillingCycle
                            ] || detailMerchant.subscription.billingCycle}
                          </p>
                          <p>
                            Échéance :{' '}
                            <strong>
                              {new Date(detailMerchant.subscription.currentPeriodEnd).toLocaleDateString('fr-FR')}
                            </strong>
                          </p>
                          {detailMerchant.subscription.guaranteeEndsAt ? (
                            <p className="text-emerald-700">
                              Semaine d’essai : jusqu’au{' '}
                              {new Date(detailMerchant.subscription.guaranteeEndsAt).toLocaleDateString('fr-FR')}
                            </p>
                          ) : null}
                          {detailMerchant.subscription.refundStatus !== 'NONE' ? (
                            <p className="font-bold text-rose-700">
                              Remboursement :{' '}
                              {SUBSCRIPTION_REFUND_STATUS_LABELS[
                                detailMerchant.subscription.refundStatus as SubscriptionRefundStatus
                              ] || detailMerchant.subscription.refundStatus}
                            </p>
                          ) : null}
                        </>
                      ) : (
                        <p className="text-slate-500">Non initialisé</p>
                      )}
                    </div>

                    <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5 text-xs space-y-1">
                      <p className="font-bold text-slate-800">Revenus générés</p>
                      <p className="text-base font-black text-emerald-700 tabular">
                        {formatXof(detailMerchant.totalPaidXof ?? 0)}
                      </p>
                      <p className="text-slate-600">
                        {detailMerchant.platformPayments.length} paiement(s) ·{' '}
                        {detailMerchant.renewalRequests.length} demande(s)
                      </p>
                      {detailMerchant.statusReason ? (
                        <p className="text-[11px] text-amber-800">Motif statut : {detailMerchant.statusReason}</p>
                      ) : null}
                    </div>

                    <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5 text-xs space-y-1">
                      <p className="flex items-center gap-1.5 font-bold text-slate-800">
                        <Share2 className="h-3.5 w-3.5 text-emerald-700" />
                        Partenaire apporteur
                      </p>
                      {detailMerchant.partnerReferral ? (
                        <>
                          <p className="font-semibold text-slate-900">
                            {detailMerchant.partnerReferral.partnerName} (
                            {detailMerchant.partnerReferral.partnerCode})
                          </p>
                          <p className="text-slate-600">
                            Méthode : {detailMerchant.partnerReferral.acquisitionMethod}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            Attribué le {formatDateTimeInTimezone(detailMerchant.partnerReferral.attributedAt)}
                          </p>
                        </>
                      ) : (
                        <p className="text-slate-500">Inscription directe (sans partenaire)</p>
                      )}
                    </div>
                  </div>

                  {/* Boutiques & Vitrines */}
                  <section className="space-y-2">
                    <h3 className="flex items-center gap-1.5 text-sm font-extrabold text-slate-900">
                      <Store className="h-4 w-4 text-brand-700" />
                      Boutiques ({detailMerchant.shops?.length ?? 0})
                    </h3>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {(detailMerchant.shops || []).map((s) => (
                        <div key={s.id} className="rounded-xl border border-slate-200 p-3 text-xs">
                          <div className="flex items-center justify-between gap-2">
                            <p className="font-bold text-slate-900">{s.name}</p>
                            <StatusBadge status={s.status} />
                          </div>
                          <p className="mt-0.5 text-slate-600">
                            {SHOP_TYPE_SHORT_LABELS[s.shopType as ShopType] || s.shopType} · BDD :{' '}
                            <strong>{s.dbStatus}</strong>
                          </p>
                          <p className="mt-0.5 text-[11px] text-slate-400">
                            Créée le {formatDateTimeInTimezone(s.createdAt)}
                          </p>
                          <a
                            href={`/s/${s.slug}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="mt-1.5 inline-flex items-center gap-1 font-semibold text-emerald-700 hover:underline"
                          >
                            <span>Vitrine /s/{s.slug}</span>
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        </div>
                      ))}
                    </div>
                  </section>

                  {/* Comptes Utilisateurs (Propriétaire & Agents) */}
                  <section className="space-y-2">
                    <h3 className="flex items-center gap-1.5 text-sm font-extrabold text-slate-900">
                      <Users className="h-4 w-4 text-brand-700" />
                      Comptes &amp; Connexions ({detailMerchant.users.length})
                    </h3>
                    <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 text-xs">
                      {detailMerchant.users.map((u) => (
                        <div key={u.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5">
                          <div>
                            <p className="font-bold text-slate-900">
                              {u.fullName}{' '}
                              <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-700">
                                {u.role}
                              </span>
                              {u.totpEnabled ? (
                                <span className="ml-1 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800">
                                  2FA
                                </span>
                              ) : null}
                            </p>
                            <p className="text-slate-500">
                              {u.email} {u.phone ? `· ${u.phone}` : ''}
                            </p>
                          </div>
                          <div className="text-right text-[11px] text-slate-500">
                            <p>Créé : {formatDateTimeInTimezone(u.createdAt)}</p>
                            <p>
                              Dernière connexion :{' '}
                              <strong className="text-slate-700">
                                {u.lastLoginAt ? formatDateTimeInTimezone(u.lastLoginAt) : 'Jamais'}
                              </strong>
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </section>

                  {/* Paiements & Audit */}
                  <div className="grid gap-4 sm:grid-cols-2">
                    <section className="space-y-2">
                      <h3 className="text-sm font-extrabold text-slate-900">
                        Paiements enregistrés ({detailMerchant.platformPayments.length})
                      </h3>
                      {detailMerchant.platformPayments.length === 0 ? (
                        <p className="rounded-xl border border-slate-200 p-3 text-xs text-slate-500">
                          Aucun paiement encaissé pour le moment.
                        </p>
                      ) : (
                        <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 text-xs">
                          {detailMerchant.platformPayments.map((p) => {
                            const omInfo =
                              p.paymentMethodCode === 'ORANGE_MONEY'
                                ? parseOrangeMoneyReference(p.reference)
                                : null;
                            return (
                            <div key={p.id} className="flex items-center justify-between gap-2 px-3 py-2">
                              <div>
                                <p className="font-semibold text-slate-800">{p.periodLabel}</p>
                                <p className="text-[11px] text-slate-500">
                                  {p.paymentMethodCode} {p.reference ? `· réf. ${p.reference}` : ''} ·{' '}
                                  {formatDateTimeInTimezone(p.paidAt)}
                                </p>
                                {omInfo ? (
                                  <p className="mt-0.5 text-[10.5px] font-semibold text-amber-800">
                                    SMS Orange Money daté du {omInfo.formattedDateFr} à {omInfo.timeStr}
                                  </p>
                                ) : null}
                              </div>
                              <span className="font-bold text-slate-900 tabular">
                                {formatXof(p.amountXof)}
                              </span>
                            </div>
                            );
                          })}
                        </div>
                      )}
                    </section>

                    <section className="space-y-2">
                      <h3 className="text-sm font-extrabold text-slate-900">
                        Dernières activités audit ({detailMerchant.recentAudit.length})
                      </h3>
                      {detailMerchant.recentAudit.length === 0 ? (
                        <p className="rounded-xl border border-slate-200 p-3 text-xs text-slate-500">
                          Aucune entrée récente.
                        </p>
                      ) : (
                        <div className="max-h-56 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200 text-xs">
                          {detailMerchant.recentAudit.map((a) => (
                            <div key={a.id} className="px-3 py-2">
                              <p className="font-semibold text-slate-800">{a.action}</p>
                              <p className="text-[11px] text-slate-500">
                                {a.actorName || 'Système'} · {formatDateTimeInTimezone(a.createdAt)}
                              </p>
                              {a.reason ? (
                                <p className="text-[11px] text-slate-600">{a.reason}</p>
                              ) : null}
                            </div>
                          ))}
                        </div>
                      )}
                    </section>
                  </div>
                </div>
              )}
            </div>
          </div>
        ) : null}

        {/* Modale création marchand */}
        {showCreate ? (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
            <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-6 shadow-xl">
              <h2 className="text-lg font-bold text-slate-900">Créer un marchand</h2>
              <p className="mt-1 text-xs text-slate-500">
                Si une 1re boutique est renseignée, sa base PostgreSQL dédiée sera provisionnée immédiatement.
              </p>

              {formError ? (
                <div className="mt-3 rounded-xl bg-red-50 p-3 text-xs text-red-700">{formError}</div>
              ) : null}

              <form onSubmit={handleCreateMerchant} className="mt-4 space-y-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-medium text-slate-700">Nom entreprise *</label>
                    <input
                      required
                      value={form.merchantName}
                      onChange={(e) => setForm({ ...form, merchantName: e.target.value })}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700">Téléphone *</label>
                    <input
                      required
                      value={form.phone}
                      onChange={(e) => setForm({ ...form, phone: e.target.value })}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">E-mail entreprise *</label>
                  <input
                    type="email"
                    required
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <hr className="my-2" />
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-medium text-slate-700">Nom propriétaire *</label>
                    <input
                      required
                      value={form.ownerFullName}
                      onChange={(e) => setForm({ ...form, ownerFullName: e.target.value })}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700">E-mail propriétaire *</label>
                    <input
                      type="email"
                      required
                      value={form.ownerEmail}
                      onChange={(e) => setForm({ ...form, ownerEmail: e.target.value })}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Mot de passe initial propriétaire (optionnel — laissez vide pour générer un code aléatoire 0–9)
                  </label>
                  <input
                    type="password"
                    value={form.ownerPassword}
                    onChange={(e) => setForm({ ...form, ownerPassword: e.target.value })}
                    placeholder="Vide = code aléatoire 0–9 obligatoire à changer au 1er login"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Nom de la 1re boutique (optionnel — crée automatiquement sa BDD dédiée)
                  </label>
                  <input
                    value={form.initialShopName}
                    onChange={(e) => setForm({ ...form, initialShopName: e.target.value })}
                    placeholder="ex. Boutique Bamako Centre"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-800 mb-1">
                    Rayon(s) de la boutique (définit ses catégories et son mode de vente) *
                  </label>
                  <ShopTypesMultiSelect
                    compact
                    selectedTypes={form.initialShopTypes}
                    primaryType={form.initialShopType}
                    onChange={({ primaryType, enabledTypes }) =>
                      setForm({
                        ...form,
                        initialShopType: primaryType,
                        initialShopTypes: enabledTypes,
                      })
                    }
                  />
                </div>
                <div className="flex flex-col-reverse gap-2 pt-3 sm:flex-row sm:justify-end">
                  <button
                    type="button"
                    onClick={() => setShowCreate(false)}
                    className="w-full rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-700 sm:w-auto"
                  >
                    Annuler
                  </button>
                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full rounded-lg bg-brand-700 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-800 disabled:opacity-50 sm:w-auto"
                  >
                    {busy ? 'Provisionnement…' : 'Créer le marchand'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        ) : null}

        {/* Modale changement de statut */}
        <ConfirmModal
          open={Boolean(statusModal)}
          title={`Statut de ${statusModal?.merchant.name || ''}`}
          description="Ce changement est journalisé et notifié au propriétaire. Aucune donnée n’est supprimée."
          confirmLabel="Appliquer le statut"
          danger={statusModal?.nextStatus === 'SUSPENDED' || statusModal?.nextStatus === 'TERMINATED'}
          busy={busy}
          onCancel={() => setStatusModal(null)}
          onConfirm={handleUpdateStatus}
        >
          {statusModal ? (
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700">Nouveau statut</label>
                <select
                  value={statusModal.nextStatus}
                  onChange={(e) =>
                    setStatusModal({ ...statusModal, nextStatus: e.target.value as TenantStatus })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  {TENANT_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {TENANT_STATUS_LABELS[s]}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Motif obligatoire *</label>
                <textarea
                  rows={2}
                  required
                  value={statusModal.reason}
                  onChange={(e) => setStatusModal({ ...statusModal, reason: e.target.value })}
                  placeholder="Expliquez la raison de ce changement…"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>
          ) : null}
        </ConfirmModal>

        {/* Modale accès support exceptionnel */}
        <ConfirmModal
          open={Boolean(supportModal)}
          title={`Accès d’assistance : ${supportModal?.merchant.name || ''}`}
          description="L’accès est limité à 2 heures maximum, en lecture seule, inscrit au journal d’audit et notifié immédiatement au propriétaire."
          confirmLabel="Ouvrir l’accès lecture seule"
          busy={busy}
          onCancel={() => setSupportModal(null)}
          onConfirm={handleOpenSupport}
        >
          {supportModal ? (
            <div className="space-y-3">
              <div className="flex items-center gap-2 rounded-lg bg-amber-50 p-2.5 text-xs text-amber-800">
                <ShieldAlert className="h-4 w-4 shrink-0" />
                Le propriétaire recevra une alerte immédiate avec votre nom et votre motif.
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Durée (15 à 120 minutes)
                </label>
                <input
                  type="number"
                  min={15}
                  max={120}
                  value={supportModal.durationMinutes}
                  onChange={(e) =>
                    setSupportModal({ ...supportModal, durationMinutes: Number(e.target.value) })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Motif détaillé (10+ caractères) *
                </label>
                <textarea
                  rows={2}
                  required
                  value={supportModal.reason}
                  onChange={(e) => setSupportModal({ ...supportModal, reason: e.target.value })}
                  placeholder="ex. Ticket #104 — Diagnostic de paramétrage demandé par le propriétaire"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>
          ) : null}
        </ConfirmModal>
      </div>
    </AppShell>
  );
}
