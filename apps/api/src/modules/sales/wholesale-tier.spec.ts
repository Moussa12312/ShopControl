import {
  computePerProductCartMilli,
  getWholesaleConfigForShopType,
  isProductWholesaleQtyEligible,
} from '@shopcontrol/shared';

describe('Règles de prix en gros par produit et par type de boutique', () => {
  it('ne cumule JAMAIS les quantités de produits différents pour atteindre le seuil en gros', () => {
    const productA = '11111111-1111-4111-8111-111111111111';
    const productB = '22222222-2222-4222-8222-222222222222';

    const perProduct = computePerProductCartMilli([
      { productId: productA, quantity: 3 },
      { productId: productB, quantity: 3 },
    ]);

    // Total panier = 6 articles, mais chaque produit reste à 3 (< seuil 5)
    expect(perProduct[productA]).toBe(3000);
    expect(perProduct[productB]).toBe(3000);

    expect(
      isProductWholesaleQtyEligible({
        totalProductQtyMilli: perProduct[productA] ?? 0,
        wholesalePriceXof: 4000,
        wholesaleMinQty: 5,
      }),
    ).toBe(false);

    expect(
      isProductWholesaleQtyEligible({
        totalProductQtyMilli: perProduct[productB] ?? 0,
        wholesalePriceXof: 2500,
        wholesaleMinQty: 5,
      }),
    ).toBe(false);
  });

  it('active automatiquement l’éligibilité dès que LE MÊME produit atteint ou dépasse le seuil', () => {
    const productA = '11111111-1111-4111-8111-111111111111';

    // 2 variantes distinctes du MÊME produit A (3 + 2 = 5)
    const perProduct = computePerProductCartMilli([
      { productId: productA, quantity: 3 },
      { productId: productA, quantity: 2 },
    ]);

    expect(perProduct[productA]).toBe(5000);
    expect(
      isProductWholesaleQtyEligible({
        totalProductQtyMilli: perProduct[productA] ?? 0,
        wholesalePriceXof: 4000,
        wholesaleMinQty: 5,
      }),
    ).toBe(true);
  });

  it('gère les seuils sur produits au poids / litre (milli-unités)', () => {
    const sugarId = '33333333-3333-4333-8333-333333333333';
    const oilId = '44444444-4444-4444-8444-444444444444';

    const perProduct = computePerProductCartMilli([
      { productId: sugarId, quantity: 1, fractionalQtyMilli: 5000 }, // 5 kg
      { productId: oilId, quantity: 1, fractionalQtyMilli: 500 }, // 0.5 L
    ]);

    expect(
      isProductWholesaleQtyEligible({
        totalProductQtyMilli: perProduct[sugarId] ?? 0,
        wholesalePriceXof: 650,
        wholesaleMinQty: 5,
      }),
    ).toBe(true);

    expect(
      isProductWholesaleQtyEligible({
        totalProductQtyMilli: perProduct[oilId] ?? 0,
        wholesalePriceXof: 1100,
        wholesaleMinQty: 5,
      }),
    ).toBe(false);
  });

  it('personnalise le mode de gros selon le type de boutique', () => {
    const fashionCfg = getWholesaleConfigForShopType('FASHION');
    expect(fashionCfg.mode).toBe('QTY_ONLY');
    expect(fashionCfg.supportsQtyThreshold).toBe(true);
    expect(fashionCfg.supportsPack).toBe(false);
    expect(fashionCfg.defaultMinQty).toBe(3);

    const groceryCfg = getWholesaleConfigForShopType('GROCERY');
    expect(groceryCfg.mode).toBe('PACK_AND_QTY');
    expect(groceryCfg.supportsQtyThreshold).toBe(true);
    expect(groceryCfg.supportsPack).toBe(true);
    expect(groceryCfg.recommendedPackLabel).toBe('sac');
  });
});
