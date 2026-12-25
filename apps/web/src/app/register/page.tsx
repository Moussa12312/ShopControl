'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  CreditCard,
  Eye,
  EyeOff,
  Gift,
  Layers,
  Sparkles,
  Store,
  UserCheck,
  Wallet,
} from 'lucide-react';
import {
  CATEGORY_SELLING_MODE_SPECS,
  formatXof,
  getSuggestedCategoriesForShopTypes,
  resolveSubscriptionPaymentInput,
  SHOP_TYPE_SHORT_LABELS,
  ShopType,
  SUBSCRIPTION_BILLING_CYCLE_LABELS,
  SUBSCRIPTION_BILLING_CYCLE_SUFFIX,
  SUBSCRIPTION_BILLING_CYCLES,
  SUBSCRIPTION_PAYMENT_METHOD_LABELS,
  SUBSCRIPTION_PAYMENT_METHODS,
  SubscriptionBillingCycle,
  SubscriptionPaymentMethod,
  SubscriptionPlan,
} from '@shopcontrol/shared';
import { apiFetch, ApiError } from '@/lib/api-client';
import { useAuth } from '@/components/providers/AuthProvider';
import { ImageUploader } from '@/components/ui/ImageUploader';
import { ShopTypesMultiSelect } from '@/components/shops/ShopTypesMultiSelect';
import { AuthCenteredLayout } from '@/components/layout/AuthCenteredLayout';

type ShopPaymentCode = 'CASH' | 'ORANGE_MONEY' | 'WAVE' | 'MOOV_MONEY' | 'CARD';

const SHOP_PAYMENT_OPTIONS: Array<{
  code: ShopPaymentCode;
  label: string;
  desc: string;
}> = [
  { code: 'CASH', label: 'Espèces (Cash)', desc: 'Encaissement direct en tiroir-caisse' },
  { code: 'ORANGE_MONEY', label: 'Orange Money', desc: 'Paiement mobile avec référence SMS' },
  { code: 'WAVE', label: 'Wave', desc: 'Transfert mobile instantané' },
  { code: 'MOOV_MONEY', label: 'Moov Money', desc: 'Paiement mobile Moov Africa' },
  { code: 'CARD', label: 'Carte bancaire / Virement', desc: 'TPE ou virement bancaire' },
];

interface PublicPlan {
  code: SubscriptionPlan;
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
}

function priceForCycle(plan: PublicPlan, cycle: SubscriptionBillingCycle): number {
  if (cycle === 'YEARLY') return plan.yearlyPriceXof;
  if (cycle === 'DIRECT_SALE') return plan.directSalePriceXof;
  return plan.monthlyPriceXof;
}

export default function RegisterMerchantPage() {
  const router = useRouter();
  const { refreshMe } = useAuth();

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [plans, setPlans] = useState<PublicPlan[]>([]);
  const [plansLoading, setPlansLoading] = useState(true);
  const [plansErr, setPlansErr] = useState<string | null>(null);
  const [referralCode, setReferralCode] = useState('');
  const [resolvedPartner, setResolvedPartner] = useState<{
    partnerCode: string;
    fullName: string;
    city: string;
  } | null>(null);

  const [form, setForm] = useState({
    // Étape 1 : Boutique, Type & Logo
    shopName: '',
    slogan: '',
    shopType: 'GROCERY' as ShopType,
    enabledShopTypes: ['GROCERY'] as ShopType[],
    logoUrl: null as string | null,
    shopPhone: '',
    shopAddress: '',
    currency: 'XOF',
    // Étape 2 : Modes de paiement & Formule
    shopPaymentMethodCodes: ['CASH', 'ORANGE_MONEY', 'WAVE'] as ShopPaymentCode[],
    planCode: 'PRO' as SubscriptionPlan,
    billingCycle: 'MONTHLY' as SubscriptionBillingCycle,
    startFreeTrial: true,
    subscriptionPaymentMethod: 'ORANGE_MONEY' as SubscriptionPaymentMethod,
    subscriptionPaymentReference: '',
    subscriptionPaymentSms: '',
    isExternalPayment: false,
    // Étape 3 : Compte Propriétaire
    ownerFullName: '',
    ownerEmail: '',
    ownerPassword: '',
    confirmPassword: '',
  });

  const loadPlans = useCallback(async () => {
    setPlansLoading(true);
    setPlansErr(null);
    try {
      const list = await apiFetch<PublicPlan[]>('/public/plans', { requiresOnline: false });
      setPlans(Array.isArray(list) ? list : []);
    } catch (err) {
      setPlansErr(
        err instanceof ApiError ? err.message : 'Impossible de charger les tarifs en direct.',
      );
    } finally {
      setPlansLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadPlans();
    if (typeof window !== 'undefined') {
      const sp = new URLSearchParams(window.location.search);
      const qPlan = sp.get('plan');
      const qBilling = sp.get('billing');
      const qTrial = sp.get('trial');
      const qRef = (sp.get('ref') || sp.get('partner') || '').trim().toUpperCase();
      const storedRef = (window.sessionStorage.getItem('sc_partner_ref') || '').trim().toUpperCase();
      const effectiveRef = qRef || storedRef;
      if (effectiveRef) {
        window.sessionStorage.setItem('sc_partner_ref', effectiveRef);
        setReferralCode(effectiveRef);
        apiFetch<{ valid: boolean; partnerCode?: string; fullName?: string; city?: string }>(
          `/public/partners/resolve/${encodeURIComponent(effectiveRef)}`,
          { requiresOnline: false },
        )
          .then((res) => {
            if (res.valid && res.partnerCode && res.fullName) {
              setResolvedPartner({
                partnerCode: res.partnerCode,
                fullName: res.fullName,
                city: res.city || '',
              });
            }
          })
          .catch(() => undefined);
      }
      setForm((prev) => ({
        ...prev,
        ...(qPlan === 'STARTER' || qPlan === 'PRO' || qPlan === 'ENTERPRISE'
          ? { planCode: qPlan }
          : {}),
        ...(qBilling === 'MONTHLY' || qBilling === 'YEARLY' || qBilling === 'DIRECT_SALE'
          ? { billingCycle: qBilling }
          : {}),
        ...(qTrial === '0' ? { startFreeTrial: false } : qTrial === '1' ? { startFreeTrial: true } : {}),
      }));
    }
  }, [loadPlans]);

  const suggestedCategories = getSuggestedCategoriesForShopTypes(form.enabledShopTypes);
  const selectedPlan = plans.find((p) => p.code === form.planCode) || plans[0] || null;

  const isCycleAllowedOnAnyPlan = (cycle: SubscriptionBillingCycle) =>
    plans.some((p) =>
      cycle === 'MONTHLY'
        ? p.allowMonthly
        : cycle === 'YEARLY'
          ? p.allowYearly
          : p.allowDirectSale,
    );

  const visibleCycles = SUBSCRIPTION_BILLING_CYCLES.filter((c) =>
    plans.length === 0 ? true : isCycleAllowedOnAnyPlan(c),
  );
  const activeCycle: SubscriptionBillingCycle = visibleCycles.includes(form.billingCycle)
    ? form.billingCycle
    : visibleCycles[0] || 'MONTHLY';
  const activePriceXof = selectedPlan ? priceForCycle(selectedPlan, activeCycle) : 0;
  const trialDays = selectedPlan?.trialDays ?? 7;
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

  const toggleShopPaymentMethod = (code: ShopPaymentCode) => {
    setForm((prev) => {
      const exists = prev.shopPaymentMethodCodes.includes(code);
      if (exists && prev.shopPaymentMethodCodes.length === 1) {
        return prev;
      }
      return {
        ...prev,
        shopPaymentMethodCodes: exists
          ? prev.shopPaymentMethodCodes.filter((c) => c !== code)
          : [...prev.shopPaymentMethodCodes, code],
      };
    });
  };

  const scrollToTop = () => {
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleNextStep1 = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (form.shopName.trim().length < 2) {
      setError('Veuillez saisir le nom commercial de votre boutique.');
      return;
    }
    if (form.shopPhone.trim().length < 6) {
      setError('Veuillez saisir le numéro de téléphone / WhatsApp de la boutique.');
      return;
    }
    setStep(2);
    scrollToTop();
  };

  const handleNextStep2 = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (form.shopPaymentMethodCodes.length === 0) {
      setError('Sélectionnez au moins un mode de paiement pour votre boutique.');
      return;
    }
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
    setStep(3);
    scrollToTop();
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (form.ownerFullName.trim().length < 2) {
      setError('Veuillez renseigner votre nom complet.');
      return;
    }
    if (form.ownerPassword !== form.confirmPassword) {
      setError('Les deux mots de passe ne correspondent pas.');
      return;
    }
    if (
      form.ownerPassword.length < 8 ||
      !/[A-Z]/.test(form.ownerPassword) ||
      !/[a-z]/.test(form.ownerPassword) ||
      !/[0-9]/.test(form.ownerPassword)
    ) {
      setError(
        'Le mot de passe doit contenir au moins 8 caractères, une majuscule, une minuscule et un chiffre.',
      );
      return;
    }

    setBusy(true);
    try {
      await apiFetch('/auth/register-merchant', {
        method: 'POST',
        body: {
          ownerFullName: form.ownerFullName.trim(),
          ownerEmail: form.ownerEmail.trim().toLowerCase(),
          ownerPhone: form.shopPhone.trim(),
          ownerPassword: form.ownerPassword,
          merchantName: form.shopName.trim(),
          shopName: form.shopName.trim(),
          shopType: form.shopType,
          enabledShopTypes:
            form.enabledShopTypes.length > 0 ? form.enabledShopTypes : [form.shopType],
          logoUrl: form.logoUrl,
          slogan: form.slogan.trim() || undefined,
          shopAddress: form.shopAddress.trim() || undefined,
          shopPhone: form.shopPhone.trim(),
          currency: form.currency,
          shopPaymentMethodCodes: form.shopPaymentMethodCodes,
          planCode: selectedPlan ? selectedPlan.code : form.planCode,
          billingCycle: activeCycle,
          startFreeTrial: false,
          subscriptionPaymentMethod: form.subscriptionPaymentMethod,
          subscriptionPaymentReference: refCheck?.valid
            ? refCheck.normalizedReference
            : form.subscriptionPaymentReference.trim(),
          subscriptionPaymentSms: form.subscriptionPaymentSms.trim() || undefined,
          isExternalPayment: form.isExternalPayment,
          referralCode: referralCode.trim() || undefined,
          deviceName: typeof navigator !== 'undefined' ? navigator.platform : 'Navigateur',
        },
        skipRefresh: true,
      });

      if (typeof window !== 'undefined') {
        window.sessionStorage.removeItem('sc_partner_ref');
      }
      await refreshMe();
      router.replace('/owner');
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Impossible de finaliser l’inscription. Vérifiez vos informations.',
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthCenteredLayout
      activeTab="register"
      maxWidth="lg"
      badge={
        <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200/80 bg-emerald-50 px-3 py-1 text-[11px] font-extrabold text-emerald-900">
          <Store className="h-3.5 w-3.5 text-brand-600" />
          <span>
            {trialDays > 0
              ? `Ouverture de boutique · ${trialDays} jours d’essai satisfait ou remboursé`
              : 'Ouverture de boutique'}
          </span>
        </span>
      }
      title="Créer votre compte boutiquier"
      subtitle="Configurez votre boutique, vos paiements et vos identifiants en 3 étapes simples."
    >
      {/* Barre de progression 3 étapes */}
      <div className="mb-5 grid grid-cols-3 gap-1.5 sm:mb-6 sm:gap-2">
        {(
          [
            {
              num: 1,
              shortTitle: '1. Boutique',
              fullTitle: '1. Boutique & Logo',
              icon: Store,
            },
            {
              num: 2,
              shortTitle: '2. Paiements',
              fullTitle: '2. Paiements & Formule',
              icon: Wallet,
            },
            {
              num: 3,
              shortTitle: '3. Compte',
              fullTitle: '3. Compte Propriétaire',
              icon: UserCheck,
            },
          ] as const
        ).map((s) => {
          const Icon = s.icon;
          const active = step === s.num;
          const done = step > s.num;
          return (
            <button
              key={s.num}
              type="button"
              onClick={() => {
                if (s.num < step) {
                  setStep(s.num);
                  scrollToTop();
                }
              }}
              className={`flex min-w-0 items-center justify-center gap-1 rounded-xl border px-2 py-2.5 text-[11px] font-extrabold transition sm:gap-1.5 sm:rounded-2xl sm:px-3 sm:text-xs ${
                active
                  ? 'border-forest-900 bg-forest-900 text-white shadow-xs'
                  : done
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-900 hover:bg-emerald-100/70'
                    : 'border-slate-200 bg-slate-50/70 text-slate-400'
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate sm:hidden">{s.shortTitle}</span>
              <span className="hidden truncate sm:inline">{s.fullTitle}</span>
            </button>
          );
        })}
      </div>

      {error ? (
        <div
          role="alert"
          className="mb-5 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-800"
        >
          {error}
        </div>
      ) : null}

      {/* ÉTAPE 1 : MA BOUTIQUE, MON TYPE DE COMMERCE & MON LOGO */}
      {step === 1 ? (
        <form onSubmit={handleNextStep1} className="space-y-4">
          <ImageUploader
            purpose="logo"
            aspect="wide"
            label="Logo de votre boutique (optionnel)"
            hint="Affiché sur votre vitrine QR et vos tickets de caisse."
            value={form.logoUrl}
            onChange={(url) => setForm((f) => ({ ...f, logoUrl: url }))}
          />

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Nom commercial de la boutique *
              </label>
              <input
                required
                value={form.shopName}
                onChange={(e) => setForm({ ...form, shopName: e.target.value })}
                placeholder="Ex. Boutique Kadi Cosmétiques"
                className="sc-input mt-1.5 bg-slate-50/60 py-2.5 focus:bg-white"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Téléphone / WhatsApp de la boutique *
              </label>
              <input
                required
                type="tel"
                value={form.shopPhone}
                onChange={(e) => setForm({ ...form, shopPhone: e.target.value })}
                placeholder="Ex. +223 70 00 00 00"
                className="sc-input mt-1.5 bg-slate-50/60 py-2.5 focus:bg-white"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Adresse / Quartier & Ville
              </label>
              <input
                value={form.shopAddress}
                onChange={(e) => setForm({ ...form, shopAddress: e.target.value })}
                placeholder="Ex. Hamdallaye ACI 2000, Bamako"
                className="sc-input mt-1.5 bg-slate-50/60 py-2.5 focus:bg-white"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Slogan de la boutique (optionnel)
              </label>
              <input
                value={form.slogan}
                onChange={(e) => setForm({ ...form, slogan: e.target.value })}
                placeholder="Ex. La qualité au meilleur prix"
                className="sc-input mt-1.5 bg-slate-50/60 py-2.5 focus:bg-white"
              />
            </div>
          </div>

          <div>
            <label className="flex items-center gap-1.5 text-xs font-extrabold text-slate-800">
              <Layers className="h-4 w-4 shrink-0 text-brand-700" />
              <span>Choisissez un ou plusieurs types pour votre boutique *</span>
            </label>
            <div className="mt-2">
              <ShopTypesMultiSelect
                selectedTypes={form.enabledShopTypes}
                primaryType={form.shopType}
                onChange={({ primaryType, enabledTypes }) =>
                  setForm({ ...form, shopType: primaryType, enabledShopTypes: enabledTypes })
                }
              />
            </div>
          </div>

          {/* Catégories pré-configurées directement dans le formulaire */}
          <div className="rounded-2xl border border-emerald-200/80 bg-emerald-50/50 p-3.5">
            <p className="flex items-center gap-1.5 text-[11px] font-extrabold text-forest-900">
              <Sparkles className="h-3.5 w-3.5 shrink-0 text-brand-700" />
              <span>
                Catégories pré-créées (
                {form.enabledShopTypes.map((t) => SHOP_TYPE_SHORT_LABELS[t]).join(' + ')}) :
              </span>
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {suggestedCategories.map((cat) => (
                <span
                  key={cat.name}
                  className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200/90 bg-white px-2.5 py-1 text-[10px] font-bold text-slate-800"
                >
                  <span>{cat.name}</span>
                  <span className="text-[9px] font-semibold text-brand-700">
                    {CATEGORY_SELLING_MODE_SPECS[cat.sellingMode].shortLabel}
                  </span>
                </span>
              ))}
            </div>
          </div>

          <div className="pt-2">
            <button
              type="submit"
              className="flex w-full items-center justify-center gap-2 rounded-full bg-forest-900 px-6 py-3.5 text-sm font-bold text-white shadow-sm transition hover:bg-forest-800 active:scale-[0.99]"
            >
              <span>Continuer vers les modes de paiement</span>
              <ArrowRight className="h-4 w-4 shrink-0" />
            </button>
          </div>
        </form>
      ) : null}

      {/* ÉTAPE 2 : MODES DE PAIEMENT & FORMULE D'ABONNEMENT */}
      {step === 2 ? (
        <form onSubmit={handleNextStep2} className="space-y-5">
          <div className="space-y-2">
            <label className="flex items-center gap-1.5 text-xs font-extrabold text-slate-800">
              <Wallet className="h-4 w-4 shrink-0 text-brand-700" />
              <span>Modes de paiement acceptés pour vos clients (Caisse & Vitrine) *</span>
            </label>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {SHOP_PAYMENT_OPTIONS.map((opt) => {
                const checked = form.shopPaymentMethodCodes.includes(opt.code);
                return (
                  <button
                    key={opt.code}
                    type="button"
                    onClick={() => toggleShopPaymentMethod(opt.code)}
                    className={`flex items-start gap-2.5 rounded-2xl border p-3 text-left transition ${
                      checked
                        ? 'border-forest-900 bg-forest-900 text-white shadow-xs'
                        : 'border-slate-200 bg-slate-50/60 text-slate-800 hover:border-brand-400 hover:bg-white'
                    }`}
                  >
                    <input
                      type="checkbox"
                      readOnly
                      checked={checked}
                      className="mt-0.5 h-4 w-4 shrink-0 rounded accent-limeglow-400"
                    />
                    <div className="min-w-0">
                      <p className="text-xs font-extrabold">{opt.label}</p>
                      <p
                        className={`text-[10px] ${
                          checked ? 'text-emerald-100/80' : 'text-slate-500'
                        }`}
                      >
                        {opt.desc}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="flex items-center gap-1.5 text-xs font-extrabold text-slate-800">
                <Sparkles className="h-4 w-4 shrink-0 text-brand-700" />
                <span>Choisissez votre formule & rythme *</span>
              </label>
              {visibleCycles.length > 0 ? (
                <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1 text-[11px] font-bold">
                  {visibleCycles.map((cycle) => (
                    <button
                      key={cycle}
                      type="button"
                      onClick={() => setForm({ ...form, billingCycle: cycle })}
                      className={`rounded-lg px-2.5 py-1 transition ${
                        activeCycle === cycle
                          ? 'bg-forest-900 text-limeglow-400 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {SUBSCRIPTION_BILLING_CYCLE_LABELS[cycle]}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>

            {plansLoading ? (
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-5 text-center text-xs text-slate-500">
                Chargement des offres et tarifs en direct…
              </div>
            ) : plansErr ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-800">
                <span>{plansErr}</span>
                <button
                  type="button"
                  onClick={() => void loadPlans()}
                  className="rounded-lg bg-white px-3 py-1 font-bold text-rose-800 shadow-2xs"
                >
                  Réessayer
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                {plans.map((p) => {
                  const active = (selectedPlan?.code || form.planCode) === p.code;
                  const cycleAvailableForPlan =
                    activeCycle === 'MONTHLY'
                      ? p.allowMonthly
                      : activeCycle === 'YEARLY'
                        ? p.allowYearly
                        : p.allowDirectSale;
                  const planPrice = priceForCycle(p, activeCycle);
                  return (
                    <button
                      key={p.code}
                      type="button"
                      disabled={!cycleAvailableForPlan}
                      onClick={() => setForm({ ...form, planCode: p.code })}
                      className={`relative flex flex-col justify-between rounded-2xl border p-3.5 text-left transition disabled:cursor-not-allowed disabled:opacity-45 ${
                        active
                          ? 'border-forest-900 bg-forest-900 text-white shadow-md'
                          : 'border-slate-200 bg-slate-50/60 text-slate-800 hover:border-brand-400 hover:bg-white'
                      }`}
                    >
                      <div className="flex flex-wrap items-center gap-1.5">
                        {p.badge ? (
                          <span className="inline-block w-fit rounded-full bg-limeglow-400 px-2 py-0.5 text-[9px] font-black uppercase text-forest-950">
                            {p.badge}
                          </span>
                        ) : null}
                        {p.trialDays > 0 ? (
                          <span
                            className={`inline-block rounded-full px-2 py-0.5 text-[9px] font-bold ${
                              active
                                ? 'bg-white/15 text-limeglow-300'
                                : 'bg-emerald-100 text-emerald-800'
                            }`}
                          >
                            Essai {p.trialDays}j inclus
                          </span>
                        ) : null}
                      </div>
                      <div>
                        <p className="mt-1.5 text-xs font-extrabold">{p.name}</p>
                        <p
                          className={`mt-1 text-base font-black tabular ${
                            active ? 'text-limeglow-400' : 'text-slate-900'
                          }`}
                        >
                          {formatXof(planPrice)}
                          <span className="text-[10px] font-normal opacity-80">
                            {' '}
                            {SUBSCRIPTION_BILLING_CYCLE_SUFFIX[activeCycle]}
                          </span>
                        </p>
                        <ul
                          className={`mt-2 space-y-1 text-[10px] ${
                            active ? 'text-emerald-100/90' : 'text-slate-600'
                          }`}
                        >
                          {p.features.map((f) => (
                            <li key={f}>• {f}</li>
                          ))}
                        </ul>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {trialDays > 0 ? (
              <div className="flex items-start gap-3 rounded-2xl border border-emerald-300 bg-emerald-50/80 p-3.5 text-xs">
                <Gift className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-1.5 font-extrabold text-emerald-950">
                    <span>Semaine d’essai incluse ({trialDays} jours)</span>
                    <span className="rounded-full bg-emerald-700 px-2 py-0.5 text-[10px] font-bold text-white">
                      Satisfait ou remboursé
                    </span>
                  </p>
                  <p className="mt-0.5 text-[11px] text-emerald-900/80">
                    Réglez votre formule ({formatXof(activePriceXof)} {SUBSCRIPTION_BILLING_CYCLE_SUFFIX[activeCycle]}) : si vous résiliez durant la 1re semaine ({trialDays} jours après validation), votre paiement vous est remboursé.
                  </p>
                </div>
              </div>
            ) : null}
          </div>

          <div className="space-y-2.5 rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 sm:p-4">
            <label className="flex items-center gap-1.5 text-xs font-extrabold text-slate-800">
              <CreditCard className="h-4 w-4 shrink-0 text-brand-700" />
              <span>
                {`Mode de règlement de l’abonnement (${formatXof(activePriceXof)} ${SUBSCRIPTION_BILLING_CYCLE_SUFFIX[activeCycle]}) *`}
              </span>
            </label>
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
                        : 'border-slate-200 bg-white text-slate-700 hover:border-brand-400'
                    }`}
                  >
                    {SUBSCRIPTION_PAYMENT_METHOD_LABELS[m]}
                  </button>
                );
              })}
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700">
                {form.isExternalPayment
                  ? 'Référence du dépôt externe / kiosque (si disponible)'
                  : form.subscriptionPaymentMethod === 'ORANGE_MONEY'
                    ? 'Référence SMS Orange Money (ex. PP261205.0831.B20963)'
                    : 'Référence de transfert Wave (ex. TXWYXYG6UUKGCR3FB)'}
              </label>
              <input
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
                className="sc-input mt-1 bg-white py-2 text-xs font-mono"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-700">
                Ou collez le SMS complet de la transaction
              </label>
              <textarea
                rows={2}
                maxLength={800}
                value={form.subscriptionPaymentSms}
                onChange={(e) => setForm({ ...form, subscriptionPaymentSms: e.target.value })}
                placeholder="Vous pouvez coller ici tout le message SMS de confirmation (l’un des deux champs suffit)."
                className="sc-input mt-1 bg-white py-2 text-xs"
              />
            </div>

            <label className="flex items-start gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-[11px] font-semibold text-slate-700">
              <input
                type="checkbox"
                checked={form.isExternalPayment}
                onChange={(e) => setForm({ ...form, isExternalPayment: e.target.checked })}
                className="mt-0.5 h-3.5 w-3.5 accent-forest-900"
              />
              <span>
                J’ai payé via un kiosque / agent physique ou un autre opérateur externe (validation manuelle requise)
              </span>
            </label>

            {refCheck ? (
              refCheck.valid ? (
                <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-800">
                  ✓ {refCheck.isExternalPayment
                    ? 'Justificatif externe enregistré — vérification manuelle après inscription.'
                    : `Référence ${SUBSCRIPTION_PAYMENT_METHOD_LABELS[form.subscriptionPaymentMethod]} reconnue (${refCheck.normalizedReference}).`}
                </p>
              ) : (
                <p className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] font-semibold text-rose-700">
                  {refCheck.error}
                </p>
              )
            ) : (
              <p className="text-[10.5px] text-slate-500">
                Remplissez soit la référence, soit le SMS complet reçu après votre transfert.
              </p>
            )}
          </div>

          <div className="flex flex-col-reverse gap-2.5 pt-2 sm:flex-row sm:items-center sm:justify-between">
            <button
              type="button"
              onClick={() => {
                setStep(1);
                scrollToTop();
              }}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-full border border-slate-200 bg-white px-5 py-3 text-xs font-bold text-slate-700 transition hover:bg-slate-50 sm:w-auto"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Retour</span>
            </button>
            <button
              type="submit"
              className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-forest-900 px-6 py-3.5 text-xs font-extrabold text-white shadow-sm transition hover:bg-forest-800 sm:w-auto sm:text-sm"
            >
              <span>Continuer vers mes identifiants</span>
              <ArrowRight className="h-4 w-4 shrink-0" />
            </button>
          </div>
        </form>
      ) : null}

      {/* ÉTAPE 3 : IDENTIFIANTS PROPRIÉTAIRE & VALIDATION */}
      {step === 3 ? (
        <form onSubmit={handleRegisterSubmit} className="space-y-4">
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Votre nom complet *
              </label>
              <input
                required
                value={form.ownerFullName}
                onChange={(e) => setForm({ ...form, ownerFullName: e.target.value })}
                placeholder="Ex. Moussa Coulibaly"
                className="sc-input mt-1.5 bg-slate-50/60 py-2.5 focus:bg-white"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Votre adresse e-mail de connexion *
              </label>
              <input
                type="email"
                required
                autoComplete="email"
                value={form.ownerEmail}
                onChange={(e) => setForm({ ...form, ownerEmail: e.target.value })}
                placeholder="Ex. moussa@maboutique.com"
                className="sc-input mt-1.5 bg-slate-50/60 py-2.5 focus:bg-white"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700">Mot de passe *</label>
              <div className="relative mt-1.5">
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={form.ownerPassword}
                  onChange={(e) => setForm({ ...form, ownerPassword: e.target.value })}
                  placeholder="Min. 8 caractères (Maj, min, chiffre)"
                  className="sc-input bg-slate-50/60 py-2.5 pr-10 focus:bg-white"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Confirmer le mot de passe *
              </label>
              <input
                type={showPassword ? 'text' : 'password'}
                required
                value={form.confirmPassword}
                onChange={(e) => setForm({ ...form, confirmPassword: e.target.value })}
                placeholder="Répétez le mot de passe"
                className="sc-input mt-1.5 bg-slate-50/60 py-2.5 focus:bg-white"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Code partenaire (optionnel)
            </label>
            <input
              value={referralCode}
              onChange={(e) => {
                const next = e.target.value.toUpperCase();
                setReferralCode(next);
                if (!next.trim()) setResolvedPartner(null);
              }}
              placeholder="Ex. SC-PRT-XXXXXX (si recommandé par un partenaire)"
              className="sc-input mt-1.5 bg-slate-50/60 py-2.5 font-mono uppercase focus:bg-white"
            />
            {resolvedPartner ? (
              <p className="mt-1 text-[11px] font-bold text-emerald-700">
                ✓ Accompagné par le partenaire {resolvedPartner.fullName}
                {resolvedPartner.city ? ` (${resolvedPartner.city})` : ''} · {resolvedPartner.partnerCode}
              </p>
            ) : null}
          </div>

          <div className="space-y-2 rounded-2xl border border-emerald-200 bg-emerald-50/60 p-3.5 text-xs sm:p-4">
            <p className="font-extrabold text-emerald-950">Récapitulatif de votre inscription :</p>
            <div className="grid grid-cols-1 gap-1.5 text-slate-700 sm:grid-cols-2">
              <p className="truncate">
                • Boutique : <strong>{form.shopName}</strong>
              </p>
              <p className="truncate">
                • Type(s) :{' '}
                <strong>
                  {form.enabledShopTypes.map((t) => SHOP_TYPE_SHORT_LABELS[t]).join(' + ')}
                </strong>
              </p>
              <p className="truncate">
                • Formule :{' '}
                <strong>
                  {selectedPlan ? selectedPlan.name : form.planCode} (
                  {formatXof(activePriceXof)} {SUBSCRIPTION_BILLING_CYCLE_SUFFIX[activeCycle]} · essai {trialDays}j inclus)
                </strong>
              </p>
              <p className="truncate">
                • Règlement :{' '}
                <strong>
                  {SUBSCRIPTION_PAYMENT_METHOD_LABELS[form.subscriptionPaymentMethod]}
                </strong>
              </p>
            </div>
          </div>

          <div className="flex flex-col-reverse gap-2.5 pt-2 sm:flex-row sm:items-center sm:justify-between">
            <button
              type="button"
              onClick={() => {
                setStep(2);
                scrollToTop();
              }}
              disabled={busy}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-full border border-slate-200 bg-white px-5 py-3 text-xs font-bold text-slate-700 transition hover:bg-slate-50 sm:w-auto"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Retour</span>
            </button>
            <button
              type="submit"
              disabled={busy}
              className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-forest-900 px-6 py-3.5 text-xs font-extrabold text-limeglow-400 shadow-md transition hover:bg-forest-800 disabled:opacity-60 sm:w-auto sm:text-sm"
            >
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>
                {busy
                  ? 'Création de votre boutique…'
                  : 'Créer mon compte et ouvrir ma boutique'}
              </span>
            </button>
          </div>
        </form>
      ) : null}

      <div className="mt-6 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-4 text-xs text-slate-500">
        <span>
          Déjà un compte ?{' '}
          <Link href="/login" className="font-bold text-forest-900 hover:underline">
            Se connecter
          </Link>
        </span>
        <Link href="/partners/register" className="font-bold text-brand-700 hover:underline">
          Devenir partenaire (20 % à vie) →
        </Link>
      </div>
    </AuthCenteredLayout>
  );
}
