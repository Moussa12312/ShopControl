'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  CheckCircle2,
  Copy,
  KeyRound,
  MessageCircle,
  PlusCircle,
  ShieldCheck,
  Store,
  UserCheck,
} from 'lucide-react';
import {
  calculatePartnerCommissionXof,
  formatXof,
  resolveSubscriptionPaymentInput,
  ShopType,
  SUBSCRIPTION_BILLING_CYCLE_LABELS,
  SUBSCRIPTION_BILLING_CYCLES,
  SUBSCRIPTION_PAYMENT_METHOD_LABELS,
  SUBSCRIPTION_PAYMENT_METHODS,
  SUBSCRIPTION_PLAN_LABELS,
  SUBSCRIPTION_PLANS,
  SubscriptionBillingCycle,
  SubscriptionPaymentMethod,
  SubscriptionPlan,
} from '@shopcontrol/shared';
import { apiFetch, ApiError } from '@/lib/api-client';
import { AppShell } from '@/components/layout/AppShell';
import { PartnerPageHeader } from '@/components/partner/PartnerPageHeader';
import { ShopTypesMultiSelect } from '@/components/shops/ShopTypesMultiSelect';

const PLAN_PRICING_MATRIX: Record<
  SubscriptionPlan,
  Record<SubscriptionBillingCycle, number>
> = {
  STARTER: { MONTHLY: 15_000, YEARLY: 150_000, DIRECT_SALE: 350_000 },
  PRO: { MONTHLY: 25_000, YEARLY: 250_000, DIRECT_SALE: 600_000 },
  ENTERPRISE: { MONTHLY: 50_000, YEARLY: 500_000, DIRECT_SALE: 1_200_000 },
};

interface EnrollResult {
  referralId: string;
  merchantId: string;
  shopId: string;
  shopName: string;
  shopSlug: string;
  ownerFullName: string;
  ownerPhone: string;
  loginEmail: string;
  temporaryNumericPassword: string;
  mustChangePassword: boolean;
  planCode: SubscriptionPlan;
  planLabel: string;
  billingCycle: SubscriptionBillingCycle;
  billingCycleLabel: string;
  estimatedAmountXof: number;
  potentialCommissionXof: number;
  autoActivated?: boolean;
  merchantStatus?: 'ACTIVE' | 'SUSPENDED';
  paymentReference?: string;
}

export default function PartnerEnrollShopPage() {
  const [form, setForm] = useState({
    ownerFullName: '',
    ownerPhone: '+223',
    ownerEmail: '',
    shopName: '',
    shopType: 'GROCERY' as ShopType,
    enabledShopTypes: ['GROCERY'] as ShopType[],
    city: '',
    district: '',
    plannedShopsCount: 1,
    planCode: 'STARTER' as SubscriptionPlan,
    billingCycle: 'MONTHLY' as SubscriptionBillingCycle,
    subscriptionPaymentMethod: 'ORANGE_MONEY' as SubscriptionPaymentMethod,
    subscriptionPaymentReference: '',
    subscriptionPaymentSms: '',
    isExternalPayment: false,
    confirmedByPartner: false,
  });

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<EnrollResult | null>(null);
  const [copiedCreds, setCopiedCreds] = useState(false);

  const estimatedPrice = useMemo(
    () => PLAN_PRICING_MATRIX[form.planCode][form.billingCycle],
    [form.planCode, form.billingCycle],
  );
  const estimatedCommission = useMemo(
    () => calculatePartnerCommissionXof(estimatedPrice),
    [estimatedPrice],
  );
  const hasPaymentInput =
    form.subscriptionPaymentReference.trim().length > 0 ||
    form.subscriptionPaymentSms.trim().length > 0;
  const refCheck = hasPaymentInput
    ? resolveSubscriptionPaymentInput({
        methodCode: form.subscriptionPaymentMethod,
        reference: form.subscriptionPaymentReference,
        rawSms: form.subscriptionPaymentSms,
        isExternalPayment: form.isExternalPayment,
      })
    : null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const check = resolveSubscriptionPaymentInput({
      methodCode: form.subscriptionPaymentMethod,
      reference: form.subscriptionPaymentReference,
      rawSms: form.subscriptionPaymentSms,
      isExternalPayment: form.isExternalPayment,
    });
    if (!check.valid) {
      setError(check.error);
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const res = await apiFetch<EnrollResult>('/partner/shops/enroll', {
        method: 'POST',
        body: {
          ...form,
          subscriptionPaymentReference: check.normalizedReference,
          subscriptionPaymentSms: form.subscriptionPaymentSms.trim() || undefined,
          plannedShopsCount: Number(form.plannedShopsCount) || 1,
        },
      });
      setResult(res);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Impossible d’enregistrer cette boutique pour le moment.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const resetForm = () => {
    setResult(null);
    setError(null);
    setCopiedCreds(false);
    setForm({
      ownerFullName: '',
      ownerPhone: '+223',
      ownerEmail: '',
      shopName: '',
      shopType: 'GROCERY',
      enabledShopTypes: ['GROCERY'],
      city: '',
      district: '',
      plannedShopsCount: 1,
      planCode: 'STARTER',
      billingCycle: 'MONTHLY',
      subscriptionPaymentMethod: 'ORANGE_MONEY',
      subscriptionPaymentReference: '',
      subscriptionPaymentSms: '',
      isExternalPayment: false,
      confirmedByPartner: false,
    });
  };

  const buildCredentialsMessage = (r: EnrollResult) => {
    const loginUrl = typeof window !== 'undefined' ? `${window.location.origin}/login` : '/login';
    return [
      `Bonjour ${r.ownerFullName}, votre boutique « ${r.shopName} » a été pré-inscrite sur ShopControl !`,
      `Connexion : ${loginUrl}`,
      `Identifiant : ${r.loginEmail}`,
      `Code provisoire (à changer obligatoirement à la 1re connexion) : ${r.temporaryNumericPassword}`,
      `Formule choisie : ${r.planLabel} (${r.billingCycleLabel} · ${formatXof(r.estimatedAmountXof)})`,
    ].join('\n');
  };

  const handleCopyCredentials = async () => {
    if (!result) return;
    try {
      await navigator.clipboard.writeText(buildCredentialsMessage(result));
      setCopiedCreds(true);
      setTimeout(() => setCopiedCreds(false), 2500);
    } catch {
      // ignore
    }
  };

  return (
    <AppShell allowedRoles={['PARTNER']} hideHero title="Inscrire une boutique">
      <div className="mx-auto max-w-3xl space-y-5">
        <PartnerPageHeader
          title="Inscrire une boutique"
          subtitle="Inscription directe sur le terrain avec code provisoire 0–9."
        />
        {result ? (
          <div className="rounded-3xl border border-emerald-200 bg-white p-6 shadow-sm space-y-6">
            <div className="flex items-start gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-700">
                <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
              </div>
              <div>
                <h1 className="text-xl font-bold text-slate-900">
                  Boutique « {result.shopName} » enregistrée !
                </h1>
                <p className="mt-1 text-sm text-slate-600">
                  {result.autoActivated
                    ? 'Paiement reconnu immédiatement : la boutique est déjà ACTIVE et votre commission est enregistrée en attente (7j) ! Transmettez les accès ci-dessous au commerçant.'
                    : 'Le dossier et le paiement sont enregistrés en attente de vérification par ShopControl. Transmettez les accès ci-dessous au commerçant.'}
                </p>
              </div>
            </div>

            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5 space-y-3">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-900">
                <KeyRound className="h-4 w-4 text-amber-700" aria-hidden="true" />
                Accès provisoires du commerçant (à remettre au client)
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="rounded-xl bg-white p-3 ring-1 ring-amber-200">
                  <p className="text-[11px] font-medium text-slate-500">Identifiant de connexion</p>
                  <p className="mt-0.5 font-mono text-sm font-bold text-slate-900 break-all">
                    {result.loginEmail}
                  </p>
                </div>
                <div className="rounded-xl bg-white p-3 ring-1 ring-amber-200">
                  <p className="text-[11px] font-medium text-slate-500">
                    Mot de passe provisoire (0–9 uniquement)
                  </p>
                  <p className="mt-0.5 font-mono text-lg font-extrabold tracking-widest text-forest-900">
                    {result.temporaryNumericPassword}
                  </p>
                </div>
              </div>
              <p className="text-xs text-amber-900">
                <strong>Sécurité :</strong> Le commerçant devra obligatoirement définir son propre mot
                de passe dès sa première connexion.{' '}
                {result.autoActivated
                  ? 'Le paiement a été pré-activé (réf. ' + (result.paymentReference || '') + ') et reste soumis au contrôle SMS Super Admin.'
                  : 'La boutique passera active et la commission sera créditée dès confirmation du dépôt par ShopControl.'}
              </p>
            </div>

            <div className="grid grid-cols-1 gap-3 rounded-2xl bg-slate-50 p-4 text-sm sm:grid-cols-3">
              <div>
                <p className="text-xs text-slate-500">Formule prévue</p>
                <p className="font-semibold text-slate-900">{result.planLabel}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Montant client</p>
                <p className="font-semibold text-slate-900">{formatXof(result.estimatedAmountXof)}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Commission attendue (20 %)</p>
                <p className="font-bold text-emerald-700">
                  +{formatXof(result.potentialCommissionXof)}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={handleCopyCredentials}
                className="inline-flex items-center gap-2 rounded-xl bg-forest-900 px-4 py-2.5 text-xs font-bold text-white hover:bg-forest-800 transition"
              >
                <Copy className="h-4 w-4 text-limeglow-400" aria-hidden="true" />
                {copiedCreds ? 'Accès copiés !' : 'Copier le message complet'}
              </button>
              <a
                href={`https://wa.me/${result.ownerPhone.replace(/\D+/g, '')}?text=${encodeURIComponent(
                  buildCredentialsMessage(result),
                )}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-emerald-700 transition"
              >
                <MessageCircle className="h-4 w-4" aria-hidden="true" />
                Envoyer par WhatsApp
              </a>
              <button
                type="button"
                onClick={resetForm}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <PlusCircle className="h-4 w-4" aria-hidden="true" />
                Inscrire une autre boutique
              </button>
              <Link
                href="/partner/shops"
                className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-semibold text-slate-600 hover:text-slate-900"
              >
                Voir mes boutiques →
              </Link>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-6">
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-5">
              <div>
                <h1 className="text-xl font-bold text-slate-900">
                  Nouvelle boutique — Inscription terrain
                </h1>
                <p className="mt-1 text-sm text-slate-600">
                  Créez la fiche du commerçant devant lui. Un mot de passe provisoire aléatoire
                  (chiffres 0–9) sera généré et il devra le modifier à sa première connexion.
                </p>
              </div>

              {error && (
                <div
                  role="alert"
                  className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
                >
                  {error}
                </div>
              )}

              {/* Section 1 : Commerçant */}
              <div className="space-y-3 pt-2">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-forest-800">
                  <UserCheck className="h-4 w-4" aria-hidden="true" />
                  1. Informations du commerçant
                </div>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <label htmlFor="ownerFullName" className="block text-xs font-semibold text-slate-700">
                      Nom complet du propriétaire *
                    </label>
                    <input
                      id="ownerFullName"
                      required
                      value={form.ownerFullName}
                      onChange={(e) => setForm({ ...form, ownerFullName: e.target.value })}
                      placeholder="Ex: Amadou Traoré"
                      className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-emerald-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="ownerPhone" className="block text-xs font-semibold text-slate-700">
                      Numéro de téléphone *
                    </label>
                    <input
                      id="ownerPhone"
                      required
                      type="tel"
                      value={form.ownerPhone}
                      onChange={(e) => setForm({ ...form, ownerPhone: e.target.value })}
                      placeholder="+223 70 00 00 00"
                      className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-emerald-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="ownerEmail" className="block text-xs font-semibold text-slate-700">
                      Adresse e-mail (facultative)
                    </label>
                    <input
                      id="ownerEmail"
                      type="email"
                      value={form.ownerEmail}
                      onChange={(e) => setForm({ ...form, ownerEmail: e.target.value })}
                      placeholder="boutique@exemple.com (sinon auto-généré)"
                      className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-emerald-600 focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              {/* Section 2 : Boutique */}
              <div className="space-y-3 border-t border-slate-100 pt-5">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-forest-800">
                  <Store className="h-4 w-4" aria-hidden="true" />
                  2. Informations de la boutique
                </div>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <label htmlFor="shopName" className="block text-xs font-semibold text-slate-700">
                      Nom de la boutique *
                    </label>
                    <input
                      id="shopName"
                      required
                      value={form.shopName}
                      onChange={(e) => setForm({ ...form, shopName: e.target.value })}
                      placeholder="Ex: Alimentation Le Progrès"
                      className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-emerald-600 focus:outline-none"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <span className="block text-xs font-semibold text-slate-700 mb-1">
                      Secteur(s) d’activité *
                    </span>
                    <ShopTypesMultiSelect
                      compact
                      selectedTypes={form.enabledShopTypes}
                      primaryType={form.shopType}
                      onChange={({ primaryType, enabledTypes }) =>
                        setForm({ ...form, shopType: primaryType, enabledShopTypes: enabledTypes })
                      }
                    />
                  </div>
                  <div>
                    <label htmlFor="city" className="block text-xs font-semibold text-slate-700">
                      Ville *
                    </label>
                    <input
                      id="city"
                      required
                      value={form.city}
                      onChange={(e) => setForm({ ...form, city: e.target.value })}
                      placeholder="Ex: Bamako"
                      className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-emerald-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="district" className="block text-xs font-semibold text-slate-700">
                      Quartier / Marché *
                    </label>
                    <input
                      id="district"
                      required
                      value={form.district}
                      onChange={(e) => setForm({ ...form, district: e.target.value })}
                      placeholder="Ex: Hamdallaye ACI 2000"
                      className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-emerald-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="plannedShopsCount"
                      className="block text-xs font-semibold text-slate-700"
                    >
                      Nombre de boutiques à gérer
                    </label>
                    <input
                      id="plannedShopsCount"
                      type="number"
                      min={1}
                      max={50}
                      value={form.plannedShopsCount}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          plannedShopsCount: Math.max(1, Number(e.target.value) || 1),
                        })
                      }
                      className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-emerald-600 focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              {/* Section 3 : Souscription & Simulation 20% */}
              <div className="space-y-3 border-t border-slate-100 pt-5">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-forest-800">
                  <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                  3. Formule choisie & Rémunération
                </div>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="planCode" className="block text-xs font-semibold text-slate-700">
                      Formule
                    </label>
                    <select
                      id="planCode"
                      value={form.planCode}
                      onChange={(e) =>
                        setForm({ ...form, planCode: e.target.value as SubscriptionPlan })
                      }
                      className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm focus:border-emerald-600 focus:outline-none"
                    >
                      {SUBSCRIPTION_PLANS.map((plan) => (
                        <option key={plan} value={plan}>
                          {SUBSCRIPTION_PLAN_LABELS[plan]}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label
                      htmlFor="billingCycle"
                      className="block text-xs font-semibold text-slate-700"
                    >
                      Type de paiement
                    </label>
                    <select
                      id="billingCycle"
                      value={form.billingCycle}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          billingCycle: e.target.value as SubscriptionBillingCycle,
                        })
                      }
                      className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm focus:border-emerald-600 focus:outline-none"
                    >
                      {SUBSCRIPTION_BILLING_CYCLES.map((cycle) => (
                        <option key={cycle} value={cycle}>
                          {cycle === 'DIRECT_SALE'
                            ? 'Achat définitif (licence unique)'
                            : SUBSCRIPTION_BILLING_CYCLE_LABELS[cycle]}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="flex flex-col justify-between gap-3 rounded-2xl bg-emerald-50/80 p-4 ring-1 ring-emerald-200 sm:flex-row sm:items-center">
                  <div>
                    <p className="text-xs text-emerald-900">
                      Montant à régler par le commerçant :{' '}
                      <strong className="text-sm">{formatXof(estimatedPrice)}</strong>
                    </p>
                    <p className="text-[11px] text-emerald-700">
                      Pour les achats définitifs, la commission est versée une seule fois sur le
                      paiement initial.
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="text-[11px] font-semibold uppercase text-emerald-700">
                      Votre commission (20 %)
                    </p>
                    <p className="text-lg font-extrabold text-emerald-800">
                      +{formatXof(estimatedCommission)}
                    </p>
                  </div>
                </div>

                {/* Paiement immédiat obligatoire */}
                <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
                  <p className="text-xs font-extrabold text-slate-800">
                    Paiement immédiat par le commerçant ({formatXof(estimatedPrice)}) *
                  </p>
                  <p className="text-[11px] text-slate-600">
                    Demandez au commerçant d’effectuer le dépôt maintenant sur le numéro ShopControl, puis saisissez sa référence ou collez son SMS de confirmation.
                  </p>

                  <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
                    {SUBSCRIPTION_PAYMENT_METHODS.map((m) => {
                      const active = form.subscriptionPaymentMethod === m;
                      return (
                        <button
                          key={m}
                          type="button"
                          onClick={() => setForm({ ...form, subscriptionPaymentMethod: m })}
                          className={`rounded-xl border px-3 py-2 text-center text-xs font-bold transition ${
                            active
                              ? 'border-forest-900 bg-forest-900 text-limeglow-400 shadow-xs'
                              : 'border-slate-200 bg-white text-slate-700 hover:border-emerald-400'
                          }`}
                        >
                          {SUBSCRIPTION_PAYMENT_METHOD_LABELS[m]}
                        </button>
                      );
                    })}
                  </div>

                  <div>
                    <label
                      htmlFor="partner-pay-ref"
                      className="block text-[11px] font-semibold text-slate-700"
                    >
                      {form.isExternalPayment
                        ? 'Référence du dépôt externe / kiosque (si disponible)'
                        : form.subscriptionPaymentMethod === 'ORANGE_MONEY'
                          ? 'Référence SMS Orange Money (ex. PP261205.0831.B20963)'
                          : 'Référence de transfert Wave (ex. TXWYXYG6UUKGCR3FB)'}
                    </label>
                    <input
                      id="partner-pay-ref"
                      maxLength={120}
                      value={form.subscriptionPaymentReference}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          subscriptionPaymentReference: e.target.value.toUpperCase(),
                        })
                      }
                      placeholder={
                        form.isExternalPayment
                          ? 'Ex. Réf reçu kiosque, Djamo, Sama…'
                          : form.subscriptionPaymentMethod === 'ORANGE_MONEY'
                            ? 'Ex. PP261205.0831.B20963'
                            : 'Ex. TXWYXYG6UUKGCR3FB'
                      }
                      className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 font-mono text-xs focus:border-emerald-600 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="partner-pay-sms"
                      className="block text-[11px] font-semibold text-slate-700"
                    >
                      Ou collez le SMS complet de la transaction
                    </label>
                    <textarea
                      id="partner-pay-sms"
                      rows={2}
                      maxLength={800}
                      value={form.subscriptionPaymentSms}
                      onChange={(e) =>
                        setForm({ ...form, subscriptionPaymentSms: e.target.value })
                      }
                      placeholder="Collez ici tout le SMS reçu par le commerçant (remplir l’un des deux champs suffit)."
                      className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs focus:border-emerald-600 focus:outline-none"
                    />
                  </div>

                  <label className="flex items-start gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-[11px] font-semibold text-slate-700">
                    <input
                      type="checkbox"
                      checked={form.isExternalPayment}
                      onChange={(e) =>
                        setForm({ ...form, isExternalPayment: e.target.checked })
                      }
                      className="mt-0.5 h-3.5 w-3.5 accent-forest-900"
                    />
                    <span>
                      Dépôt via kiosque / agent physique ou un autre opérateur externe (validation manuelle requise)
                    </span>
                  </label>

                  {refCheck ? (
                    refCheck.valid ? (
                      <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-800">
                        ✓ {refCheck.isExternalPayment
                          ? 'Justificatif externe enregistré — vérification manuelle après envoi.'
                          : `Référence ${SUBSCRIPTION_PAYMENT_METHOD_LABELS[form.subscriptionPaymentMethod]} reconnue (${refCheck.normalizedReference}).`}
                      </p>
                    ) : (
                      <p className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] font-semibold text-rose-700">
                        {refCheck.error}
                      </p>
                    )
                  ) : (
                    <p className="text-[10.5px] text-slate-500">
                      Remplissez soit la référence, soit le SMS complet reçu après le dépôt du commerçant.
                    </p>
                  )}
                </div>
              </div>

              {/* Validation terrain */}
              <label className="flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.confirmedByPartner}
                  onChange={(e) => setForm({ ...form, confirmedByPartner: e.target.checked })}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
                />
                <span>
                  Je confirme avoir vérifié l’identité, les coordonnées et le dépôt du commerçant. Je comprends qu’un faux paiement entraîne la suspension de la boutique et l’annulation de la commission.
                </span>
              </label>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={submitting || !form.confirmedByPartner || !refCheck || !refCheck.valid}
                  className="inline-flex w-full sm:w-auto items-center justify-center gap-2 rounded-xl bg-forest-900 px-6 py-3 text-sm font-bold text-white shadow-sm hover:bg-forest-800 disabled:opacity-50 transition"
                >
                  <PlusCircle className="h-4 w-4 text-limeglow-400" aria-hidden="true" />
                  {submitting ? 'Enregistrement...' : 'Enregistrer la boutique'}
                </button>
              </div>
            </div>
          </form>
        )}
      </div>
    </AppShell>
  );
}
