import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateSaleTotals,
  calculateWeightedAverageCost,
} from './commerce.calc';

describe('@shopcontrol/shared — calculs financiers XOF & CMP (Critère #23)', () => {
  it('calcule correctement le Coût Moyen Pondéré (CMP) entier en XOF', () => {
    // 10 unités à 1000 XOF + 10 unités reçues à 1500 XOF => CMP = 1250 XOF
    assert.equal(calculateWeightedAverageCost(10, 1000, 10, 1500), 1250);
    // Stock précédent sans coût => prend le coût reçu
    assert.equal(calculateWeightedAverageCost(5, null, 10, 2000), 2000);
    // Stock précédent négatif (conflit hors-ligne) => prend le coût reçu
    assert.equal(calculateWeightedAverageCost(-2, 1000, 10, 1800), 1800);
  });

  it('garantit des montants entiers XOF, taxes HT/TTC et arrondi espèces tracé', () => {
    const ht = calculateSaleTotals({
      lines: [
        { quantity: 2, unitPriceXof: 1250, discountType: 'NONE', discountValue: 0 },
        { quantity: 1, unitPriceXof: 500, discountType: 'AMOUNT', discountValue: 50 },
      ],
      taxMode: 'HT',
      defaultTaxRateBps: 1800, // 18%
      cashRoundingStep: 25,
    });

    assert.equal(ht.grossSubtotalXof, 3000);
    assert.equal(ht.discountTotalXof, 50);
    assert.equal(ht.subtotalAfterDiscountXof, 2950);
    assert.equal(ht.taxTotalXof, 531); // 18% de 2950 = 531 exact
    // 2950 + 531 = 3481 -> arrondi au 25 XOF le plus proche = 3475 (écart -6 XOF tracé)
    assert.equal(ht.totalXof, 3475);
    assert.equal(ht.roundingXof, -6);
    assert.equal(ht.subtotalAfterDiscountXof + ht.taxTotalXof + ht.roundingXof, ht.totalXof);

    const ttc = calculateSaleTotals({
      lines: [{ quantity: 1, unitPriceXof: 11800 }],
      taxMode: 'TTC',
      defaultTaxRateBps: 1800,
    });
    assert.equal(ttc.totalXof, 11800);
    assert.equal(ttc.taxTotalXof, 1800);
  });

  it('calcule correctement la meilleure promotion active, le prix remisé et les économies', () => {
    const { calculateProductPromotion } = require('./commerce.calc');
    const now = new Date('2026-11-30T12:00:00Z');
    const promos = [
      {
        id: 'promo-1',
        name: 'Flash 10%',
        discountPercent: 10,
        appliesToAll: true,
        productIds: [],
        startsAt: '2026-11-29T00:00:00Z',
        endsAt: '2026-12-05T00:00:00Z',
        isActive: true,
      },
      {
        id: 'promo-2',
        name: 'Super Promo 30%',
        discountPercent: 30,
        appliesToAll: false,
        productIds: ['prod-special'],
        startsAt: '2026-11-29T00:00:00Z',
        endsAt: '2026-12-02T00:00:00Z',
        isActive: true,
      },
      {
        id: 'promo-expired',
        name: 'Expirée 50%',
        discountPercent: 50,
        appliesToAll: true,
        productIds: [],
        startsAt: '2026-11-01T00:00:00Z',
        endsAt: '2026-11-10T00:00:00Z',
        isActive: true,
      },
    ];

    // Produit standard -> bénéficie de la promo globale 10%
    const resStandard = calculateProductPromotion(10000, 'prod-normal', promos, now);
    assert.equal(resStandard.discountPercent, 10);
    assert.equal(resStandard.promoPriceXof, 9000);
    assert.equal(resStandard.savingsXof, 1000);
    assert.equal(resStandard.promoName, 'Flash 10%');

    // Produit spécial -> bénéficie de la meilleure promo (30% > 10%)
    const resSpecial = calculateProductPromotion(20000, 'prod-special', promos, now);
    assert.equal(resSpecial.discountPercent, 30);
    assert.equal(resSpecial.promoPriceXof, 14000);
    assert.equal(resSpecial.savingsXof, 6000);
    assert.equal(resSpecial.promoName, 'Super Promo 30%');
  });
});
