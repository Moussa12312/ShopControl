import { z } from 'zod';
import { DEFAULT_CURRENCY, DEFAULT_TIMEZONE } from './enums';
import { resolveSubscriptionPaymentInput } from './orange-money';
import {
  PARTNER_ACCOUNT_STATUSES,
  PARTNER_DISPUTE_STATUSES,
  PARTNER_KYC_ID_TYPES,
  PARTNER_PAYOUT_METHODS,
} from './partner.enums';
import {
  SUBSCRIPTION_BILLING_CYCLES,
  SUBSCRIPTION_PAYMENT_METHODS,
  SUBSCRIPTION_PLANS,
} from './platform.enums';
import { SHOP_TYPES } from './shop-profiles';

const partnerStrongPasswordSchema = z
  .string()
  .min(8, 'Le mot de passe doit contenir au moins 8 caractères.')
  .max(128, 'Le mot de passe est trop long.')
  .regex(/[A-Z]/, 'Le mot de passe doit contenir au moins une majuscule.')
  .regex(/[a-z]/, 'Le mot de passe doit contenir au moins une minuscule.')
  .regex(/[0-9]/, 'Le mot de passe doit contenir au moins un chiffre.');

export const registerPartnerSchema = z.object({
  fullName: z.string().trim().min(2, 'Le nom complet est requis.').max(120),
  phone: z.string().trim().min(6, 'Numéro de téléphone invalide.').max(30),
  city: z.string().trim().min(2, 'La ville de résidence est requise.').max(80),
  email: z.string().trim().email('Adresse e-mail invalide.').toLowerCase(),
  password: partnerStrongPasswordSchema,
  websiteHp: z.string().trim().max(100).optional(),
  deviceName: z.string().trim().max(100).optional(),
});
export type RegisterPartnerInput = z.infer<typeof registerPartnerSchema>;

export const submitPartnerKycSchema = z.object({
  idType: z.enum(PARTNER_KYC_ID_TYPES).nullable().optional(),
  idNumber: z.string().trim().max(60).nullable().optional().or(z.literal('')),
  idDocumentUrl: z.string().trim().max(500).nullable().optional().or(z.literal('')),
  idBackUrl: z.string().trim().max(500).nullable().optional().or(z.literal('')),
  payoutMethodCode: z.enum(PARTNER_PAYOUT_METHODS),
  payoutAccountName: z
    .string()
    .trim()
    .min(2, 'Le nom du bénéficiaire doit correspondre à votre identité.')
    .max(120),
  payoutAccountNumber: z.string().trim().min(6, 'Numéro ou RIB de réception requis.').max(60),
});
export type SubmitPartnerKycInput = z.infer<typeof submitPartnerKycSchema>;

export const partnerEnrollMerchantSchema = z.object({
  // Informations du commerçant (e-mail facultatif selon règle terrain)
  ownerFullName: z.string().trim().min(2, 'Nom complet du propriétaire requis.').max(120),
  ownerPhone: z.string().trim().min(6, 'Numéro de téléphone du commerçant requis.').max(30),
  ownerEmail: z
    .string()
    .trim()
    .email('Adresse e-mail invalide.')
    .toLowerCase()
    .optional()
    .or(z.literal('')),
  // Informations boutique
  shopName: z.string().trim().min(2, 'Nom de la boutique requis.').max(120),
  shopType: z.enum(SHOP_TYPES).default('GROCERY'),
  enabledShopTypes: z.array(z.enum(SHOP_TYPES)).min(1).optional(),
  city: z.string().trim().min(2, 'Ville requise.').max(80),
  district: z.string().trim().min(2, 'Quartier / secteur requis.').max(120),
  plannedShopsCount: z.coerce.number().int().min(1).max(50).default(1),
  currency: z.string().trim().min(3).max(5).default(DEFAULT_CURRENCY),
  defaultTimezone: z.string().trim().min(3).max(60).default(DEFAULT_TIMEZONE),
  // Formule & Paiement immédiat de l'abonnement (référence ou SMS du commerçant)
  planCode: z.enum(SUBSCRIPTION_PLANS).default('STARTER'),
  billingCycle: z.enum(SUBSCRIPTION_BILLING_CYCLES).default('MONTHLY'),
  subscriptionPaymentMethod: z.enum(SUBSCRIPTION_PAYMENT_METHODS).default('ORANGE_MONEY'),
  subscriptionPaymentReference: z.string().trim().max(120).optional().default(''),
  subscriptionPaymentSms: z.string().trim().max(800).optional(),
  isExternalPayment: z.boolean().default(false),
  confirmedByPartner: z
    .boolean()
    .refine((v) => v === true, 'Confirmez l’exactitude des informations saisies avec le commerçant.'),
}).superRefine((data, ctx) => {
  const resolved = resolveSubscriptionPaymentInput({
    methodCode: data.subscriptionPaymentMethod,
    reference: data.subscriptionPaymentReference,
    rawSms: data.subscriptionPaymentSms,
    isExternalPayment: data.isExternalPayment,
  });
  if (!resolved.valid) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: [
        resolved.field === 'sms' ? 'subscriptionPaymentSms' : 'subscriptionPaymentReference',
      ],
      message: resolved.error,
    });
  }
});
export type PartnerEnrollMerchantInput = z.infer<typeof partnerEnrollMerchantSchema>;

export const requestPartnerWithdrawalSchema = z.object({
  amountXof: z.coerce
    .number()
    .int('Le montant doit être un entier FCFA.')
    .min(10_000, 'Le montant minimum de retrait est de 10 000 FCFA.')
    .max(50_000_000),
  paymentMethodCode: z.enum(PARTNER_PAYOUT_METHODS),
  accountName: z.string().trim().min(2, 'Nom du compte bénéficiaire requis.').max(120),
  accountNumber: z.string().trim().min(6, 'Numéro de téléphone / compte requis.').max(60),
  partnerNote: z.string().trim().max(300).optional(),
});
export type RequestPartnerWithdrawalInput = z.infer<typeof requestPartnerWithdrawalSchema>;

export const createPartnerDisputeSchema = z.object({
  merchantId: z.string().uuid().nullable().optional(),
  merchantPhoneOrName: z.string().trim().min(3, 'Indiquez la boutique ou le numéro du commerçant.').max(160),
  reason: z.string().trim().min(10, 'Décrivez le motif (min. 10 caractères).').max(600),
  evidenceNote: z.string().trim().max(600).optional(),
});
export type CreatePartnerDisputeInput = z.infer<typeof createPartnerDisputeSchema>;

export const updatePartnerProgramSettingsSchema = z.object({
  commissionRateBps: z.coerce.number().int().min(100).max(5000),
  minWithdrawalXof: z.coerce.number().int().min(1000).max(1_000_000),
  commissionHoldDays: z.coerce.number().int().min(0).max(60),
  processingDelayLabel: z.string().trim().min(3).max(80),
  isRegistrationOpen: z.boolean(),
});

export const updatePartnerStatusSchema = z.object({
  status: z.enum(PARTNER_ACCOUNT_STATUSES),
  reason: z.string().trim().min(5, 'Motif requis (min. 5 caractères).').max(400),
});

export const reviewPartnerKycSchema = z.object({
  decision: z.enum(['VERIFIED', 'REJECTED']),
  reason: z.string().trim().max(400).optional(),
});

export const reviewPartnerWithdrawalSchema = z.object({
  action: z.enum(['APPROVE', 'MARK_PAID', 'REJECT']),
  externalTxRef: z.string().trim().max(120).optional(),
  adminNote: z.string().trim().max(400).optional(),
});

export const resolvePartnerDisputeSchema = z.object({
  status: z.enum(PARTNER_DISPUTE_STATUSES),
  reassignPartnerCode: z.string().trim().max(40).optional(),
  resolutionNote: z.string().trim().min(5, 'Note de décision requise.').max(500),
});

export const adminManualReferralSchema = z.object({
  merchantId: z.string().uuid('Marchand requis.'),
  partnerCode: z.string().trim().min(4, 'Code partenaire requis.').max(40),
  reason: z.string().trim().min(5, 'Justification requise.').max(400),
});

export const adminUpdateCommissionSchema = z.object({
  status: z.enum(['PENDING', 'AVAILABLE', 'CANCELLED']),
  reason: z.string().trim().min(4, 'Justification requise.').max(300),
});
