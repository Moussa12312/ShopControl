// ============================================================================
// PROGRAMME PARTENAIRES SHOPCONTROL — ENUMS, CONSTANTES & CALCULS SERVEUR/SHARED
// ============================================================================

export const PARTNER_COMMISSION_RATE_BPS = 2000; // 20.00 %
export const PARTNER_MIN_WITHDRAWAL_XOF = 10_000;
export const PARTNER_DEFAULT_HOLD_DAYS = 0; // Option A : disponible dès validation paiement
export const PARTNER_DEFAULT_PROCESSING_DELAY = '48 à 72 heures ouvrables';

export const PARTNER_ACCOUNT_STATUSES = ['ACTIVE', 'LIMITED', 'SUSPENDED'] as const;
export type PartnerAccountStatus = (typeof PARTNER_ACCOUNT_STATUSES)[number];

export const PARTNER_ACCOUNT_STATUS_LABELS: Record<PartnerAccountStatus, string> = {
  ACTIVE: 'Actif',
  LIMITED: 'Limité (vérification)',
  SUSPENDED: 'Suspendu',
};

export const PARTNER_KYC_STATUSES = ['NOT_SUBMITTED', 'PENDING', 'VERIFIED', 'REJECTED'] as const;
export type PartnerKycStatus = (typeof PARTNER_KYC_STATUSES)[number];

export const PARTNER_KYC_STATUS_LABELS: Record<PartnerKycStatus, string> = {
  NOT_SUBMITTED: 'Non soumise',
  PENDING: 'En cours de vérification',
  VERIFIED: 'Identité vérifiée',
  REJECTED: 'Refusée',
};

export const PARTNER_KYC_ID_TYPES = ['CNI', 'PASSPORT', 'NINA', 'PERMIS'] as const;
export type PartnerKycIdType = (typeof PARTNER_KYC_ID_TYPES)[number];

export const PARTNER_KYC_ID_TYPE_LABELS: Record<PartnerKycIdType, string> = {
  CNI: 'Carte nationale d’identité',
  NINA: 'Carte NINA / Biométrique',
  PASSPORT: 'Passeport',
  PERMIS: 'Permis de conduire',
};

export const PARTNER_ACQUISITION_METHODS = ['LINK', 'PARTNER_FORM', 'ADMIN_MANUAL'] as const;
export type PartnerAcquisitionMethod = (typeof PARTNER_ACQUISITION_METHODS)[number];

export const PARTNER_ACQUISITION_METHOD_LABELS: Record<PartnerAcquisitionMethod, string> = {
  LINK: 'Lien personnel',
  PARTNER_FORM: 'Inscription terrain',
  ADMIN_MANUAL: 'Attribution admin',
};

export const PARTNER_ATTRIBUTION_STATUSES = ['ACTIVE', 'DISPUTED', 'REVOKED'] as const;
export type PartnerAttributionStatus = (typeof PARTNER_ATTRIBUTION_STATUSES)[number];

export const PARTNER_COMMISSION_STATUSES = [
  'PENDING',
  'AVAILABLE',
  'WITHDRAWING',
  'PAID',
  'CANCELLED',
] as const;
export type PartnerCommissionStatus = (typeof PARTNER_COMMISSION_STATUSES)[number];

export const PARTNER_COMMISSION_STATUS_LABELS: Record<PartnerCommissionStatus, string> = {
  PENDING: 'En attente',
  AVAILABLE: 'Disponible',
  WITHDRAWING: 'En cours de retrait',
  PAID: 'Payée',
  CANCELLED: 'Annulée',
};

export const PARTNER_WITHDRAWAL_STATUSES = ['PENDING', 'APPROVED', 'PAID', 'REJECTED'] as const;
export type PartnerWithdrawalStatus = (typeof PARTNER_WITHDRAWAL_STATUSES)[number];

export const PARTNER_WITHDRAWAL_STATUS_LABELS: Record<PartnerWithdrawalStatus, string> = {
  PENDING: 'En attente',
  APPROVED: 'Validée (paiement en cours)',
  PAID: 'Payée',
  REJECTED: 'Refusée',
};

export const PARTNER_PAYOUT_METHODS = [
  'ORANGE_MONEY',
  'WAVE',
  'MOOV_MONEY',
  'MTN_MOMO',
  'BANK_TRANSFER',
] as const;
export type PartnerPayoutMethod = (typeof PARTNER_PAYOUT_METHODS)[number];

export const PARTNER_PAYOUT_METHOD_LABELS: Record<PartnerPayoutMethod, string> = {
  ORANGE_MONEY: 'Orange Money',
  WAVE: 'Wave',
  MOOV_MONEY: 'Moov Money',
  MTN_MOMO: 'MTN MoMo',
  BANK_TRANSFER: 'Virement bancaire',
};

export const PARTNER_DISPUTE_STATUSES = [
  'OPEN',
  'UNDER_REVIEW',
  'RESOLVED_KEEP',
  'RESOLVED_REASSIGN',
  'REJECTED',
] as const;
export type PartnerDisputeStatus = (typeof PARTNER_DISPUTE_STATUSES)[number];

export const PARTNER_DISPUTE_STATUS_LABELS: Record<PartnerDisputeStatus, string> = {
  OPEN: 'Ouvert',
  UNDER_REVIEW: 'En examen',
  RESOLVED_KEEP: 'Attribution maintenue',
  RESOLVED_REASSIGN: 'Réattribué par admin',
  REJECTED: 'Rejeté',
};

/**
 * Calcule la commission partenaire entière en XOF (20 % par défaut = 2000 bps).
 * Strictement côté serveur/partagé, sans virgule flottante imprécise.
 */
export function calculatePartnerCommissionXof(
  paymentAmountXof: number,
  rateBps = PARTNER_COMMISSION_RATE_BPS,
): number {
  if (!Number.isFinite(paymentAmountXof) || paymentAmountXof <= 0) return 0;
  if (!Number.isFinite(rateBps) || rateBps <= 0) return 0;
  return Math.round((Math.round(paymentAmountXof) * Math.round(rateBps)) / 10_000);
}

/**
 * Vérifie si un partenaire peut soumettre une demande de retrait.
 */
export function checkPartnerWithdrawalEligibility(params: {
  partnerStatus: PartnerAccountStatus;
  kycStatus: PartnerKycStatus;
  availableBalanceXof: number;
  requestedAmountXof: number;
  minWithdrawalXof?: number;
}): { eligible: boolean; reason?: string } {
  const minXof = params.minWithdrawalXof ?? PARTNER_MIN_WITHDRAWAL_XOF;
  if (params.partnerStatus === 'SUSPENDED') {
    return { eligible: false, reason: 'Compte partenaire suspendu.' };
  }
  if (params.partnerStatus === 'LIMITED') {
    return { eligible: false, reason: 'Compte limité temporairement par l’administration.' };
  }
  if (params.kycStatus !== 'VERIFIED') {
    return {
      eligible: false,
      reason: 'La vérification de votre pièce d’identité (KYC) est obligatoire avant le premier retrait.',
    };
  }
  if (params.requestedAmountXof < minXof) {
    return {
      eligible: false,
      reason: `Le montant minimum de retrait est de ${minXof.toLocaleString('fr-FR')} FCFA.`,
    };
  }
  if (params.availableBalanceXof < minXof || params.requestedAmountXof > params.availableBalanceXof) {
    return {
      eligible: false,
      reason: 'Solde disponible insuffisant pour ce retrait.',
    };
  }
  return { eligible: true };
}
