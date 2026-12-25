import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  checkOrangeMoneyRecentness,
  extractAmountXofFromSms,
  extractPaymentReferenceFromSms,
  parseOrangeMoneyReference,
  registerMerchantSchema,
  requestSubscriptionRenewalSchema,
  resolveSubscriptionPaymentInput,
  SUBSCRIPTION_PAYMENT_METHODS,
  validateOrangeMoneyReference,
  validateWaveReference,
} from './index';

describe('Validation référence Orange Money', () => {
  const refNow = new Date('2026-12-25T12:00:00.000Z');

  it('accepte tout préfixe à 2 lettres et décode correctement la date, l’heure et le suffixe', () => {
    for (const sample of ['SM261205.0831.B20963', 'pp261224.1945.a12345', 'MP261225.0005.Z99999']) {
      const res = validateOrangeMoneyReference(sample, refNow);
      assert.equal(res.valid, true, `Échec sur ${sample}`);
      if (res.valid) {
        assert.equal(res.normalized, sample.toUpperCase());
        assert.equal(res.randomSuffix.length, 6);
      }
    }

    const parsed = parseOrangeMoneyReference('SM261205.0831.B20963', refNow);
    assert.ok(parsed);
    assert.equal(parsed.prefix, 'SM');
    assert.equal(parsed.formattedDateFr, '05/12/2026');
    assert.equal(parsed.timeStr, '08:31');
    assert.equal(parsed.randomSuffix, 'B20963');
    assert.equal(parsed.ageDays, 20);
  });

  it('autorise une référence datée de plus de 10 jours afin de laisser la décision au Super Admin', () => {
    const oldRes = validateOrangeMoneyReference('PP261001.1015.C54321', refNow);
    assert.equal(oldRes.valid, true);
    if (oldRes.valid) {
      assert.equal(oldRes.formattedDateFr, '01/10/2026');
      assert.ok(oldRes.ageDays > 10);
    }
  });

  it('rejette les formats invalides, dates impossibles, heures fausses ou mauvais bloc final', () => {
    const invalids = [
      '123456',
      'OM-261205',
      'SM261205.0831',
      'SM261205.0831.B20963.EXTRA',
      '12261205.0831.B20963', // préfixe numérique
      'SM261305.0831.B20963', // mois 13
      'SM260230.0831.B20963', // 30 février
      'SM281205.0831.B20963', // date future
      'SM261205.2431.B20963', // heure 24
      'SM261205.0865.B20963', // minute 65
      'SM261205.0831.123456', // 3e bloc sans lettre initiale
      'SM261205.0831.AB1234', // 3e bloc 2 lettres + 4 chiffres
      'SM261205.0831.B2096',  // 3e bloc trop court
    ];

    for (const bad of invalids) {
      const res = validateOrangeMoneyReference(bad, refNow);
      assert.equal(res.valid, false, `Aurait dû être rejetée : ${bad}`);
      if (!res.valid) {
        assert.doesNotMatch(res.error, /AAMMJJ|HHMM|bloc|chiffres/i);
      }
    }
  });

  it('valide Wave (TX...) et restreint les moyens d’abonnement à ORANGE_MONEY et WAVE', () => {
    assert.deepEqual([...SUBSCRIPTION_PAYMENT_METHODS], ['ORANGE_MONEY', 'WAVE']);

    const waveValid = validateWaveReference('txwyxyg6uukgcr3fb');
    assert.equal(waveValid.valid, true);
    if (waveValid.valid) {
      assert.equal(waveValid.normalized, 'TXWYXYG6UUKGCR3FB');
    }

    assert.equal(validateWaveReference('W-987654321').valid, false);
    assert.equal(validateWaveReference('test123').valid, false);

    assert.throws(() =>
      requestSubscriptionRenewalSchema.parse({
        billingCycle: 'MONTHLY',
        paymentMethodCode: 'ORANGE_MONEY',
        reference: 'TEST-1234',
      }),
    );

    for (const removed of ['CASH', 'MOOV_MONEY', 'BANK_TRANSFER']) {
      assert.throws(() =>
        requestSubscriptionRenewalSchema.parse({
          billingCycle: 'MONTHLY',
          paymentMethodCode: removed,
          reference: 'TXWYXYG6UUKGCR3FB',
        }),
      );
    }

    const validRenewal = requestSubscriptionRenewalSchema.parse({
      billingCycle: 'MONTHLY',
      paymentMethodCode: 'ORANGE_MONEY',
      reference: 'PP261225.0910.B20963',
    });
    assert.equal(validRenewal.reference, 'PP261225.0910.B20963');

    const waveRenewal = requestSubscriptionRenewalSchema.parse({
      billingCycle: 'MONTHLY',
      paymentMethodCode: 'WAVE',
      reference: 'TXWYXYG6UUKGCR3FB',
    });
    assert.equal(waveRenewal.reference, 'TXWYXYG6UUKGCR3FB');

    assert.throws(() =>
      registerMerchantSchema.parse({
        ownerFullName: 'Moussa Test',
        ownerEmail: 'moussa@test.ml',
        ownerPhone: '70000001',
        ownerPassword: 'Password123',
        shopName: 'Boutique Test',
        subscriptionPaymentMethod: 'ORANGE_MONEY',
        subscriptionPaymentReference: 'FAUX-REF',
      }),
    );
  });

  it('détecte si la référence Orange Money est récente (<= 45 min) en tenant compte du fuseau horaire', () => {
    const nowUtc = new Date('2026-12-25T14:20:00.000Z');
    const recentBamako = parseOrangeMoneyReference('PP261225.1355.B20963', nowUtc);
    assert.ok(recentBamako);
    const checkRecent = checkOrangeMoneyRecentness(recentBamako, {
      now: nowUtc,
      timeZone: 'Africa/Bamako',
    });
    assert.equal(checkRecent.diffMinutes, 25);
    assert.equal(checkRecent.isRecent, true);

    const oldBamako = parseOrangeMoneyReference('PP261225.1300.B20963', nowUtc);
    assert.ok(oldBamako);
    const checkOld = checkOrangeMoneyRecentness(oldBamako, {
      now: nowUtc,
      timeZone: 'Africa/Bamako',
    });
    assert.equal(checkOld.diffMinutes, 80);
    assert.equal(checkOld.isRecent, false);

    // Pays UTC+1 (Cameroun) : 14:20 UTC = 15:20 heure locale
    const recentDouala = parseOrangeMoneyReference('PP261225.1510.C12345', nowUtc);
    assert.ok(recentDouala);
    const checkDouala = checkOrangeMoneyRecentness(recentDouala, {
      now: nowUtc,
      timeZone: 'Africa/Douala',
    });
    assert.equal(checkDouala.diffMinutes, 10);
    assert.equal(checkDouala.isRecent, true);
  });

  it('extrait automatiquement référence et montant d’un SMS complet, et gère les dépôts externes', () => {
    const refNow = new Date('2026-12-25T18:00:00.000Z');
    const omSms =
      'Transfert de 25 000 F reussi vers 70112233. Frais: 250 F. ID transaction : PP261225.1750.B20963. Nouveau solde: 85 000 F.';
    assert.equal(
      extractPaymentReferenceFromSms('ORANGE_MONEY', omSms, refNow),
      'PP261225.1750.B20963',
    );
    assert.equal(extractAmountXofFromSms(omSms), 25000);

    const waveSms =
      'Vous avez envoye 15 000 FCFA a Moussa. Frais: 150 FCFA. Transaction ID: TXWYXYG6UUKGCR3FB. Nouveau solde: 40 000 FCFA.';
    assert.equal(extractPaymentReferenceFromSms('WAVE', waveSms, refNow), 'TXWYXYG6UUKGCR3FB');
    assert.equal(extractAmountXofFromSms(waveSms), 15000);

    // Résolution via SMS complet uniquement
    const resolvedSmsOnly = resolveSubscriptionPaymentInput({
      methodCode: 'ORANGE_MONEY',
      rawSms: omSms,
      referenceNow: refNow,
    });
    assert.equal(resolvedSmsOnly.valid, true);
    if (resolvedSmsOnly.valid) {
      assert.equal(resolvedSmsOnly.normalizedReference, 'PP261225.1750.B20963');
      assert.equal(resolvedSmsOnly.smsAmountXof, 25000);
      assert.equal(resolvedSmsOnly.isExternalPayment, false);
    }

    // Dépôt via kiosque / opérateur externe : accepté sans bloquer sur PP.../TX...
    const ext = resolveSubscriptionPaymentInput({
      methodCode: 'ORANGE_MONEY',
      reference: 'DJAMO-994812',
      isExternalPayment: true,
      referenceNow: refNow,
    });
    assert.equal(ext.valid, true);
    if (ext.valid) {
      assert.equal(ext.normalizedReference, 'DJAMO-994812');
      assert.equal(ext.isExternalPayment, true);
    }

    // Schema accepte SMS complet seul sans champ reference
    const parsedRenewal = requestSubscriptionRenewalSchema.parse({
      billingCycle: 'MONTHLY',
      paymentMethodCode: 'ORANGE_MONEY',
      paymentProofText: omSms,
    });
    assert.equal(parsedRenewal.paymentProofText, omSms);
  });
});
