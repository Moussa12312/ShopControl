import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculatePartnerCommissionXof,
  checkPartnerWithdrawalEligibility,
  PARTNER_COMMISSION_RATE_BPS,
  PARTNER_DEFAULT_HOLD_DAYS,
  PARTNER_MIN_WITHDRAWAL_XOF,
  partnerEnrollMerchantSchema,
  registerPartnerSchema,
  submitPartnerKycSchema,
} from './index';

test('calcul exact de 20 % sur toutes les offres officielles ShopControl', () => {
  assert.equal(PARTNER_COMMISSION_RATE_BPS, 2000);
  assert.equal(PARTNER_DEFAULT_HOLD_DAYS, 7);
  assert.equal(PARTNER_MIN_WITHDRAWAL_XOF, 10_000);

  const grid: Array<[number, number]> = [
    [15_000, 3_000],
    [150_000, 30_000],
    [350_000, 70_000],
    [25_000, 5_000],
    [250_000, 50_000],
    [600_000, 120_000],
    [50_000, 10_000],
    [500_000, 100_000],
    [1_200_000, 240_000],
  ];

  for (const [paymentXof, expectedCommissionXof] of grid) {
    assert.equal(calculatePartnerCommissionXof(paymentXof), expectedCommissionXof);
  }

  // Exemple multi-clients consolidé : 5×3000 + 3×5000 + 1×10000 = 40 000 FCFA
  const monthlyExample =
    5 * calculatePartnerCommissionXof(15_000) +
    3 * calculatePartnerCommissionXof(25_000) +
    1 * calculatePartnerCommissionXof(50_000);
  assert.equal(monthlyExample, 40_000);
  assert.equal(calculatePartnerCommissionXof(0), 0);
  assert.equal(calculatePartnerCommissionXof(-5000), 0);
});

test('conditions d’éligibilité au retrait partenaire (>= 10 000 FCFA, compte actif, pièce d’identité facultative)', () => {
  assert.equal(
    checkPartnerWithdrawalEligibility({
      partnerStatus: 'SUSPENDED',
      kycStatus: 'VERIFIED',
      availableBalanceXof: 50_000,
      requestedAmountXof: 20_000,
    }).eligible,
    false,
  );

  // Un partenaire actif sans pièce d'identité (NOT_SUBMITTED ou PENDING) peut retirer librement
  assert.equal(
    checkPartnerWithdrawalEligibility({
      partnerStatus: 'ACTIVE',
      kycStatus: 'NOT_SUBMITTED',
      availableBalanceXof: 50_000,
      requestedAmountXof: 20_000,
    }).eligible,
    true,
  );

  assert.equal(
    checkPartnerWithdrawalEligibility({
      partnerStatus: 'ACTIVE',
      kycStatus: 'PENDING',
      availableBalanceXof: 50_000,
      requestedAmountXof: 20_000,
    }).eligible,
    true,
  );

  assert.equal(
    checkPartnerWithdrawalEligibility({
      partnerStatus: 'ACTIVE',
      kycStatus: 'VERIFIED',
      availableBalanceXof: 25_000,
      requestedAmountXof: 9_500,
    }).eligible,
    false,
  );

  assert.equal(
    checkPartnerWithdrawalEligibility({
      partnerStatus: 'ACTIVE',
      kycStatus: 'VERIFIED',
      availableBalanceXof: 12_000,
      requestedAmountXof: 15_000,
    }).eligible,
    false,
  );

  assert.equal(
    checkPartnerWithdrawalEligibility({
      partnerStatus: 'ACTIVE',
      kycStatus: 'VERIFIED',
      availableBalanceXof: 40_000,
      requestedAmountXof: 10_000,
    }).eligible,
    true,
  );
});

test('schémas Zod inscription partenaire & fiche terrain (e-mail commerçant facultatif)', () => {
  const partnerValid = registerPartnerSchema.safeParse({
    fullName: 'Ibrahima Keita',
    phone: '+22370112233',
    city: 'Bamako',
    email: 'ibrahima@partenaire.ml',
    password: 'Password123',
  });
  assert.equal(partnerValid.success, true);

  const enrollWithoutPayment = partnerEnrollMerchantSchema.safeParse({
    ownerFullName: 'Fatoumata Diallo',
    ownerPhone: '+22376554433',
    ownerEmail: '',
    shopName: 'Boutique Espoir',
    shopType: 'GROCERY',
    city: 'Sikasso',
    district: 'Lafiabougou',
    plannedShopsCount: 1,
    planCode: 'STARTER',
    billingCycle: 'MONTHLY',
    confirmedByPartner: true,
  });
  assert.equal(enrollWithoutPayment.success, false);

  const enrollNoEmail = partnerEnrollMerchantSchema.safeParse({
    ownerFullName: 'Fatoumata Diallo',
    ownerPhone: '+22376554433',
    ownerEmail: '',
    shopName: 'Boutique Espoir',
    shopType: 'GROCERY',
    city: 'Sikasso',
    district: 'Lafiabougou',
    plannedShopsCount: 1,
    planCode: 'STARTER',
    billingCycle: 'MONTHLY',
    subscriptionPaymentMethod: 'ORANGE_MONEY',
    subscriptionPaymentReference: 'PP261226.0800.B20963',
    confirmedByPartner: true,
  });
  assert.equal(enrollNoEmail.success, true);

  const payoutWithoutIdPhoto = submitPartnerKycSchema.safeParse({
    idType: null,
    idNumber: null,
    idDocumentUrl: null,
    idBackUrl: null,
    payoutMethodCode: 'ORANGE_MONEY',
    payoutAccountName: 'Ibrahima Keita',
    payoutAccountNumber: '+22370112233',
  });
  assert.equal(payoutWithoutIdPhoto.success, true);

  const enrollNotConfirmed = partnerEnrollMerchantSchema.safeParse({
    ownerFullName: 'Fatoumata Diallo',
    ownerPhone: '+22376554433',
    shopName: 'Boutique Espoir',
    city: 'Sikasso',
    district: 'Lafiabougou',
    confirmedByPartner: false,
  });
  assert.equal(enrollNotConfirmed.success, false);
});
