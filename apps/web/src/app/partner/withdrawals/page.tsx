'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Banknote,
  CheckCircle2,
  Clock,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import {
  checkPartnerWithdrawalEligibility,
  formatDateTimeInTimezone,
  formatXof,
  PARTNER_KYC_ID_TYPE_LABELS,
  PARTNER_KYC_ID_TYPES,
  PARTNER_KYC_STATUS_LABELS,
  PARTNER_PAYOUT_METHOD_LABELS,
  PARTNER_PAYOUT_METHODS,
  PARTNER_WITHDRAWAL_STATUS_LABELS,
  PartnerAccountStatus,
  PartnerKycIdType,
  PartnerKycStatus,
  PartnerPayoutMethod,
  PartnerWithdrawalStatus,
} from '@shopcontrol/shared';
import { apiFetch, ApiError } from '@/lib/api-client';
import { useAuth } from '@/components/providers/AuthProvider';
import { AppShell } from '@/components/layout/AppShell';
import { PartnerPageHeader } from '@/components/partner/PartnerPageHeader';
import { ImageUploader } from '@/components/ui/ImageUploader';
import { ThemeColorPicker } from '@/components/ui/ThemeColorPicker';
import { EmptyState, ErrorState, LoadingSkeleton } from '@/components/ui/StateViews';

interface WithdrawalsOverviewPayload {
  partner: {
    id: string;
    fullName: string;
    status: PartnerAccountStatus;
    kycStatus: PartnerKycStatus;
    kycIdType: PartnerKycIdType | null;
    kycIdNumber: string | null;
    kycDocumentUrl: string | null;
    kycBackUrl: string | null;
    kycRejectionReason: string | null;
    payoutMethodCode: PartnerPayoutMethod | null;
    payoutAccountName: string | null;
    payoutAccountNumber: string | null;
  };
  wallet: {
    pendingBalanceXof: number;
    availableBalanceXof: number;
    withdrawingBalanceXof: number;
    paidTotalXof: number;
  };
  program: {
    minWithdrawalXof: number;
    processingDelayLabel: string;
  };
  withdrawals: Array<{
    id: string;
    reference: string;
    amountXof: number;
    paymentMethodCode: PartnerPayoutMethod;
    accountName: string;
    accountNumber: string;
    status: PartnerWithdrawalStatus;
    adminNote: string | null;
    createdAt: string;
    paidAt: string | null;
    payment: { reference: string; externalTxRef: string | null; paidAt: string } | null;
  }>;
  payments: Array<{
    id: string;
    reference: string;
    amountXof: number;
    paymentMethodCode: PartnerPayoutMethod;
    externalTxRef: string | null;
    paidAt: string;
  }>;
}

const WITHDRAWAL_BADGE: Record<PartnerWithdrawalStatus, string> = {
  PENDING: 'bg-amber-50 text-amber-800 ring-amber-600/20',
  APPROVED: 'bg-sky-50 text-sky-700 ring-sky-600/20',
  PAID: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20',
  REJECTED: 'bg-rose-50 text-rose-700 ring-rose-600/20',
};

export default function PartnerWithdrawalsPage() {
  const { user, refreshMe } = useAuth();
  const [data, setData] = useState<WithdrawalsOverviewPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [themeColor, setThemeColor] = useState<string | null>(user?.themeColor ?? null);
  const [savingTheme, setSavingTheme] = useState(false);
  const [themeMsg, setThemeMsg] = useState<string | null>(null);
  const [themeErr, setThemeErr] = useState<string | null>(null);

  // Formulaire KYC
  const [kycForm, setKycForm] = useState({
    idType: 'CNI' as PartnerKycIdType,
    idNumber: '',
    idDocumentUrl: '' as string | null,
    idBackUrl: '' as string | null,
    payoutMethodCode: 'ORANGE_MONEY' as PartnerPayoutMethod,
    payoutAccountName: '',
    payoutAccountNumber: '',
  });
  const [kycSaving, setKycSaving] = useState(false);
  const [kycMessage, setKycMessage] = useState<string | null>(null);
  const [kycError, setKycError] = useState<string | null>(null);

  // Formulaire Retrait
  const [withdrawForm, setWithdrawForm] = useState({
    amountXof: '10000',
    paymentMethodCode: 'ORANGE_MONEY' as PartnerPayoutMethod,
    accountName: '',
    accountNumber: '',
    partnerNote: '',
  });
  const [withdrawSaving, setWithdrawSaving] = useState(false);
  const [withdrawMessage, setWithdrawMessage] = useState<string | null>(null);
  const [withdrawError, setWithdrawError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<WithdrawalsOverviewPayload>('/partner/withdrawals');
      setData(res);
      setKycForm((prev) => ({
        ...prev,
        idType: (res.partner.kycIdType || 'CNI') as PartnerKycIdType,
        idNumber: res.partner.kycIdNumber || '',
        idDocumentUrl: res.partner.kycDocumentUrl || null,
        idBackUrl: res.partner.kycBackUrl || null,
        payoutMethodCode: (res.partner.payoutMethodCode || 'ORANGE_MONEY') as PartnerPayoutMethod,
        payoutAccountName: res.partner.payoutAccountName || res.partner.fullName,
        payoutAccountNumber: res.partner.payoutAccountNumber || '',
      }));
      setWithdrawForm((prev) => ({
        ...prev,
        amountXof: String(
          Math.max(res.program.minWithdrawalXof, res.wallet.availableBalanceXof || res.program.minWithdrawalXof),
        ),
        paymentMethodCode: (res.partner.payoutMethodCode || 'ORANGE_MONEY') as PartnerPayoutMethod,
        accountName: res.partner.payoutAccountName || res.partner.fullName,
        accountNumber: res.partner.payoutAccountNumber || '',
      }));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Erreur lors du chargement des retraits.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    setThemeColor(user?.themeColor ?? null);
  }, [user?.themeColor]);

  const handleSavePartnerTheme = async () => {
    setSavingTheme(true);
    setThemeMsg(null);
    setThemeErr(null);
    try {
      await apiFetch('/auth/preferences', {
        method: 'PATCH',
        body: { themeColor },
      });
      await refreshMe();
      setThemeMsg('Couleur de votre espace partenaire enregistrée !');
    } catch (err) {
      setThemeErr(err instanceof ApiError ? err.message : 'Enregistrement impossible.');
    } finally {
      setSavingTheme(false);
    }
  };

  const handleSubmitKyc = async (e: React.FormEvent) => {
    e.preventDefault();
    setKycSaving(true);
    setKycError(null);
    setKycMessage(null);
    try {
      await apiFetch('/partner/kyc', {
        method: 'POST',
        body: {
          idType: kycForm.idNumber.trim() || kycForm.idDocumentUrl ? kycForm.idType : null,
          idNumber: kycForm.idNumber.trim() || null,
          idDocumentUrl: kycForm.idDocumentUrl || null,
          idBackUrl: kycForm.idBackUrl || null,
          payoutMethodCode: kycForm.payoutMethodCode,
          payoutAccountName: kycForm.payoutAccountName,
          payoutAccountNumber: kycForm.payoutAccountNumber,
        },
      });
      setKycMessage(
        kycForm.idDocumentUrl || kycForm.idNumber.trim()
          ? 'Vos coordonnées de paiement et votre pièce facultative ont été enregistrées.'
          : 'Vos coordonnées de paiement par défaut ont été enregistrées.',
      );
      await load();
    } catch (err) {
      setKycError(err instanceof ApiError ? err.message : 'Impossible d’enregistrer vos coordonnées.');
    } finally {
      setKycSaving(false);
    }
  };

  const handleRequestWithdrawal = async (e: React.FormEvent) => {
    e.preventDefault();
    setWithdrawSaving(true);
    setWithdrawError(null);
    setWithdrawMessage(null);
    try {
      await apiFetch('/partner/withdrawals', {
        method: 'POST',
        body: {
          amountXof: Number(withdrawForm.amountXof),
          paymentMethodCode: withdrawForm.paymentMethodCode,
          accountName: withdrawForm.accountName,
          accountNumber: withdrawForm.accountNumber,
          partnerNote: withdrawForm.partnerNote || undefined,
        },
      });
      setWithdrawMessage(
        `Demande de retrait envoyée ! Délai de traitement habituel : ${
          data?.program.processingDelayLabel || '48 à 72 heures ouvrables'
        }.`,
      );
      await load();
    } catch (err) {
      setWithdrawError(err instanceof ApiError ? err.message : 'Demande de retrait refusée.');
    } finally {
      setWithdrawSaving(false);
    }
  };

  const eligibility = data
    ? checkPartnerWithdrawalEligibility({
        partnerStatus: data.partner.status,
        kycStatus: data.partner.kycStatus,
        availableBalanceXof: data.wallet.availableBalanceXof,
        requestedAmountXof: Number(withdrawForm.amountXof) || 0,
        minWithdrawalXof: data.program.minWithdrawalXof,
      })
    : { eligible: false, reason: '' };

  return (
    <AppShell allowedRoles={['PARTNER']} hideHero title="Mes retraits">
      {loading ? (
        <LoadingSkeleton rows={5} />
      ) : error ? (
        <ErrorState message={error} onRetry={load} />
      ) : !data ? null : (
        <div className="space-y-5">
          <PartnerPageHeader
            title="Mes retraits & Compte"
            subtitle="Demandez un versement dès 10 000 FCFA disponibles (48 à 72h ouvrables)."
          />
          {/* Solde résumé */}
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3">
            <div className="min-w-0 rounded-2xl border border-emerald-200 bg-white p-3.5 sm:p-5 shadow-xs">
              <p className="flex items-center justify-between gap-1 text-[11px] sm:text-xs font-semibold text-emerald-700">
                <span className="truncate">Disponible au retrait</span>
                <Wallet className="h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0" aria-hidden="true" />
              </p>
              <p className="mt-1.5 sm:mt-2 truncate text-base sm:text-2xl font-extrabold text-slate-900">
                {formatXof(data.wallet.availableBalanceXof)}
              </p>
              <p className="mt-0.5 sm:mt-1 truncate text-[10px] sm:text-xs text-slate-500">
                Min. : {formatXof(data.program.minWithdrawalXof)}
              </p>
            </div>
            <div className="min-w-0 rounded-2xl border border-slate-200 bg-white p-3.5 sm:p-5 shadow-xs">
              <p className="flex items-center justify-between gap-1 text-[11px] sm:text-xs font-semibold text-sky-700">
                <span className="truncate">En cours de retrait</span>
                <Clock className="h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0" aria-hidden="true" />
              </p>
              <p className="mt-1.5 sm:mt-2 truncate text-base sm:text-2xl font-extrabold text-slate-900">
                {formatXof(data.wallet.withdrawingBalanceXof)}
              </p>
              <p className="mt-0.5 sm:mt-1 truncate text-[10px] sm:text-xs text-slate-500">
                {data.program.processingDelayLabel}
              </p>
            </div>
            <div className="col-span-2 sm:col-span-1 min-w-0 rounded-2xl border border-slate-200 bg-white p-3.5 sm:p-5 shadow-xs">
              <p className="flex items-center justify-between gap-1 text-[11px] sm:text-xs font-semibold text-slate-600">
                <span className="truncate">Déjà versé</span>
                <Banknote className="h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0 text-emerald-600" aria-hidden="true" />
              </p>
              <p className="mt-1.5 sm:mt-2 truncate text-base sm:text-2xl font-extrabold text-slate-900">
                {formatXof(data.wallet.paidTotalXof)}
              </p>
              <p className="mt-0.5 sm:mt-1 truncate text-[10px] sm:text-xs text-slate-500">
                {data.payments.length} versement(s)
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:gap-6 lg:grid-cols-2">
            {/* Formulaire Demande de retrait */}
            <form
              onSubmit={handleRequestWithdrawal}
              className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 shadow-xs space-y-4"
            >
              <div>
                <h2 className="text-base font-bold text-slate-900">Demander un retrait</h2>
                <p className="text-xs text-slate-600">
                  Le moyen de paiement doit être enregistré à votre nom ({data.partner.fullName}). Traitement sous{' '}
                  {data.program.processingDelayLabel}.
                </p>
              </div>

              {withdrawMessage && (
                <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-900">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
                  {withdrawMessage}
                </div>
              )}
              {withdrawError && (
                <div
                  role="alert"
                  className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800"
                >
                  {withdrawError}
                </div>
              )}

              {!eligibility.eligible && eligibility.reason && (
                <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
                  <span>{eligibility.reason}</span>
                </div>
              )}

              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <div>
                  <label htmlFor="withdrawAmount" className="block text-xs font-semibold text-slate-700">
                    Montant (FCFA) *
                  </label>
                  <input
                    id="withdrawAmount"
                    type="number"
                    min={data.program.minWithdrawalXof}
                    max={Math.max(data.program.minWithdrawalXof, data.wallet.availableBalanceXof)}
                    step={500}
                    required
                    value={withdrawForm.amountXof}
                    onChange={(e) => setWithdrawForm({ ...withdrawForm, amountXof: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="withdrawMethod" className="block text-xs font-semibold text-slate-700">
                    Moyen de versement *
                  </label>
                  <select
                    id="withdrawMethod"
                    value={withdrawForm.paymentMethodCode}
                    onChange={(e) =>
                      setWithdrawForm({
                        ...withdrawForm,
                        paymentMethodCode: e.target.value as PartnerPayoutMethod,
                      })
                    }
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
                  >
                    {PARTNER_PAYOUT_METHODS.map((m) => (
                      <option key={m} value={m}>
                        {PARTNER_PAYOUT_METHOD_LABELS[m]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="accountName" className="block text-xs font-semibold text-slate-700">
                    Nom complet du bénéficiaire *
                  </label>
                  <input
                    id="accountName"
                    required
                    value={withdrawForm.accountName}
                    onChange={(e) => setWithdrawForm({ ...withdrawForm, accountName: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="accountNumber" className="block text-xs font-semibold text-slate-700">
                    Numéro Mobile Money / RIB *
                  </label>
                  <input
                    id="accountNumber"
                    required
                    value={withdrawForm.accountNumber}
                    onChange={(e) => setWithdrawForm({ ...withdrawForm, accountNumber: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="partnerNote" className="block text-xs font-semibold text-slate-700">
                  Note (facultatif)
                </label>
                <input
                  id="partnerNote"
                  value={withdrawForm.partnerNote}
                  onChange={(e) => setWithdrawForm({ ...withdrawForm, partnerNote: e.target.value })}
                  placeholder="Précision pour le virement..."
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={withdrawSaving || !eligibility.eligible}
                className="w-full rounded-xl bg-forest-900 px-4 py-2.5 text-sm font-bold text-white hover:bg-forest-800 disabled:opacity-50 transition"
              >
                {withdrawSaving ? 'Envoi de la demande...' : 'Demander le versement'}
              </button>
            </form>

            {/* Coordonnées de paiement & pièce facultative */}
            <form
              onSubmit={handleSubmitKyc}
              className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 shadow-xs space-y-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    Compte de versement & Pièce d’identité (facultative)
                  </h2>
                  <p className="text-xs text-slate-600">
                    Enregistrez votre compte Mobile Money ou bancaire. La pièce d’identité est
                    entièrement facultative et n’est pas requise pour retirer.
                  </p>
                </div>
                {data.partner.kycStatus !== 'NOT_SUBMITTED' && (
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold ${
                      data.partner.kycStatus === 'VERIFIED'
                        ? 'bg-emerald-50 text-emerald-700'
                        : data.partner.kycStatus === 'REJECTED'
                          ? 'bg-rose-50 text-rose-700'
                          : 'bg-amber-50 text-amber-800'
                    }`}
                  >
                    <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    {PARTNER_KYC_STATUS_LABELS[data.partner.kycStatus]}
                  </span>
                )}
              </div>

              {data.partner.kycStatus === 'REJECTED' && data.partner.kycRejectionReason && (
                <div className="rounded-xl bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
                  Note admin sur la pièce : {data.partner.kycRejectionReason}
                </div>
              )}
              {kycMessage && (
                <div className="rounded-xl bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-900">
                  {kycMessage}
                </div>
              )}
              {kycError && (
                <div role="alert" className="rounded-xl bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
                  {kycError}
                </div>
              )}

              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
                <div>
                  <label htmlFor="payoutMethod" className="block text-xs font-semibold text-slate-700">
                    Compte principal *
                  </label>
                  <select
                    id="payoutMethod"
                    value={kycForm.payoutMethodCode}
                    onChange={(e) =>
                      setKycForm({
                        ...kycForm,
                        payoutMethodCode: e.target.value as PartnerPayoutMethod,
                      })
                    }
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
                  >
                    {PARTNER_PAYOUT_METHODS.map((m) => (
                      <option key={m} value={m}>
                        {PARTNER_PAYOUT_METHOD_LABELS[m]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="payoutName" className="block text-xs font-semibold text-slate-700">
                    Nom titulaire *
                  </label>
                  <input
                    id="payoutName"
                    required
                    value={kycForm.payoutAccountName}
                    onChange={(e) => setKycForm({ ...kycForm, payoutAccountName: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="payoutNum" className="block text-xs font-semibold text-slate-700">
                    Numéro / RIB *
                  </label>
                  <input
                    id="payoutNum"
                    required
                    value={kycForm.payoutAccountNumber}
                    onChange={(e) => setKycForm({ ...kycForm, payoutAccountNumber: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
                  />
                </div>
              </div>

              <div className="border-t border-slate-100 pt-3 space-y-3">
                <p className="text-xs font-semibold text-slate-500">
                  Informations d’identité (facultatif — laissez vide si vous n’avez pas de pièce)
                </p>
                <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                  <div>
                    <label htmlFor="idType" className="block text-xs font-semibold text-slate-700">
                      Type de pièce (facultatif)
                    </label>
                    <select
                      id="idType"
                      value={kycForm.idType}
                      onChange={(e) => setKycForm({ ...kycForm, idType: e.target.value as PartnerKycIdType })}
                      className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
                    >
                      {PARTNER_KYC_ID_TYPES.map((t) => (
                        <option key={t} value={t}>
                          {PARTNER_KYC_ID_TYPE_LABELS[t]}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="idNumber" className="block text-xs font-semibold text-slate-700">
                      Numéro de pièce (facultatif)
                    </label>
                    <input
                      id="idNumber"
                      value={kycForm.idNumber}
                      onChange={(e) => setKycForm({ ...kycForm, idNumber: e.target.value })}
                      placeholder="Facultatif"
                      className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <ImageUploader
                    purpose="kyc"
                    label="Photo recto (facultative)"
                    value={kycForm.idDocumentUrl}
                    onChange={(url) => setKycForm({ ...kycForm, idDocumentUrl: url })}
                  />
                  <ImageUploader
                    purpose="kyc"
                    label="Photo verso (facultative)"
                    value={kycForm.idBackUrl}
                    onChange={(url) => setKycForm({ ...kycForm, idBackUrl: url })}
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={kycSaving || data.partner.status === 'SUSPENDED'}
                className="w-full rounded-xl border border-forest-900 bg-white px-4 py-2.5 text-sm font-bold text-forest-900 hover:bg-emerald-50 disabled:opacity-50 transition"
              >
                {kycSaving ? 'Enregistrement...' : 'Enregistrer mes coordonnées'}
              </button>
            </form>
          </div>

          {/* Historique des demandes de retrait */}
          <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-xs space-y-4">
            <h2 className="text-base font-bold text-slate-900">Historique des retraits & paiements</h2>
            {data.withdrawals.length === 0 ? (
              <EmptyState
                title="Aucune demande de retrait"
                description={`Vous pourrez demander un virement dès que votre solde disponible atteint ${formatXof(
                  data.program.minWithdrawalXof,
                )} (aucune pièce d’identité requise).`}
              />
            ) : (
              <>
                {/* Cartes mobiles (< md) */}
                <div className="space-y-2.5 md:hidden">
                  {data.withdrawals.map((w) => (
                    <div
                      key={w.id}
                      className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-mono text-xs font-bold text-slate-800 truncate">
                            {w.reference}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {formatDateTimeInTimezone(w.createdAt)}
                          </p>
                        </div>
                        <span
                          className={`inline-flex shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ring-1 ${
                            WITHDRAWAL_BADGE[w.status]
                          }`}
                        >
                          {PARTNER_WITHDRAWAL_STATUS_LABELS[w.status] || w.status}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2 border-t border-slate-200/70 pt-2 text-xs">
                        <div className="min-w-0 text-slate-700">
                          <p className="font-semibold">
                            {PARTNER_PAYOUT_METHOD_LABELS[w.paymentMethodCode] || w.paymentMethodCode}
                          </p>
                          <p className="truncate text-[11px] text-slate-500">
                            {w.accountName} · {w.accountNumber}
                          </p>
                        </div>
                        <p className="shrink-0 text-sm font-extrabold text-slate-900">
                          {formatXof(w.amountXof)}
                        </p>
                      </div>
                      {w.payment ? (
                        <p className="text-[11px] font-medium text-emerald-700">
                          Payé ({w.payment.reference})
                          {w.payment.externalTxRef ? ` · Tx: ${w.payment.externalTxRef}` : ''}
                        </p>
                      ) : w.adminNote ? (
                        <p className="text-[11px] text-slate-600">Note : {w.adminNote}</p>
                      ) : null}
                    </div>
                  ))}
                </div>

                {/* Tableau desktop (md+) */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="min-w-full divide-y divide-slate-200 text-sm">
                    <thead className="bg-slate-50">
                      <tr className="text-left text-xs font-semibold uppercase tracking-wider text-slate-500">
                        <th className="px-4 py-3">Référence & Date</th>
                        <th className="px-4 py-3">Compte bénéficiaire</th>
                        <th className="px-4 py-3">Montant</th>
                        <th className="px-4 py-3">Statut</th>
                        <th className="px-4 py-3">Preuve / Note admin</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {data.withdrawals.map((w) => (
                        <tr key={w.id}>
                          <td className="px-4 py-3">
                            <p className="font-mono text-xs font-semibold text-slate-800">{w.reference}</p>
                            <p className="text-[11px] text-slate-500">
                              {formatDateTimeInTimezone(w.createdAt)}
                            </p>
                          </td>
                          <td className="px-4 py-3 text-xs text-slate-700">
                            <p className="font-semibold">
                              {PARTNER_PAYOUT_METHOD_LABELS[w.paymentMethodCode] || w.paymentMethodCode}
                            </p>
                            <p>
                              {w.accountName} · {w.accountNumber}
                            </p>
                          </td>
                          <td className="px-4 py-3 font-bold text-slate-900">
                            {formatXof(w.amountXof)}
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ${
                                WITHDRAWAL_BADGE[w.status]
                              }`}
                            >
                              {PARTNER_WITHDRAWAL_STATUS_LABELS[w.status] || w.status}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-xs text-slate-600">
                            {w.payment ? (
                              <span className="font-medium text-emerald-700">
                                Payé ({w.payment.reference})
                                {w.payment.externalTxRef ? ` · Tx: ${w.payment.externalTxRef}` : ''}
                              </span>
                            ) : (
                              w.adminNote || '—'
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </section>

          {/* Apparence de l'espace partenaire */}
          <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-xs space-y-4">
            <ThemeColorPicker
              value={themeColor}
              onChange={setThemeColor}
              disabled={savingTheme}
              helperText="Personnalise toutes les couleurs vertes de votre espace partenaire. Les fiches et tableaux restent identiques."
            />
            {themeMsg ? (
              <div className="rounded-xl bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-900">
                {themeMsg}
              </div>
            ) : null}
            {themeErr ? (
              <div role="alert" className="rounded-xl bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-800">
                {themeErr}
              </div>
            ) : null}
            <div className="flex justify-end">
              <button
                type="button"
                disabled={savingTheme}
                onClick={handleSavePartnerTheme}
                className="w-full sm:w-auto rounded-xl bg-forest-900 px-4 py-2.5 text-xs font-bold text-white hover:bg-forest-800 disabled:opacity-50"
              >
                {savingTheme ? 'Enregistrement…' : 'Enregistrer ma couleur'}
              </button>
            </div>
          </section>
        </div>
      )}
    </AppShell>
  );
}
