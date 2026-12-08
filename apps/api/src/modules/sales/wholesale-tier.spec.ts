import {
  computePerProductCartMilli,
  getWholesaleConfigForShopType,
  isProductWholesaleQtyEligible,
  resolveWholesaleTierForCartMode,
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

  it('applique le mode En gros unique uniquement aux produits éligibles (ex: 10 Costume Pro + 3 Casquette)', () => {
    const costumeId = '55555555-5555-4555-8555-555555555555';
    const capId = '66666666-6666-4666-8666-666666666666';

    const perProduct = computePerProductCartMilli([
      { productId: costumeId, quantity: 10 },
      { productId: capId, quantity: 3 },
    ]);

    // 1) Bouton unique En gros DÉSACTIVÉ : les deux restent en RETAIL
    expect(
      resolveWholesaleTierForCartMode({
        wholesaleModeEnabled: false,
        totalProductQtyMilli: perProduct[costumeId] ?? 0,
        wholesalePriceXof: 35000,
        wholesaleMinQty: 5,
      }),
    ).toBe('RETAIL');
    expect(
      resolveWholesaleTierForCartMode({
        wholesaleModeEnabled: false,
        totalProductQtyMilli: perProduct[capId] ?? 0,
        wholesalePriceXof: 3000,
        wholesaleMinQty: 5,
      }),
    ).toBe('RETAIL');

    // 2) Bouton unique En gros ACTIVÉ :
    //    - 10 Costume Pro (>= 5) passe en WHOLESALE_UNIT
    //    - 3 Casquette (< 5) reste en RETAIL sans bloquer ni cumuler (10 + 3)
    expect(
      resolveWholesaleTierForCartMode({
        wholesaleModeEnabled: true,
        totalProductQtyMilli: perProduct[costumeId] ?? 0,
        wholesalePriceXof: 35000,
        wholesaleMinQty: 5,
      }),
    ).toBe('WHOLESALE_UNIT');
    expect(
      resolveWholesaleTierForCartMode({
        wholesaleModeEnabled: true,
        totalProductQtyMilli: perProduct[capId] ?? 0,
        wholesalePriceXof: 3000,
        wholesaleMinQty: 5,
      }),
    ).toBe('RETAIL');
    // Sans tarif gros sur Casquette, reste également en RETAIL
    expect(
      resolveWholesaleTierForCartMode({
        wholesaleModeEnabled: true,
        totalProductQtyMilli: perProduct[capId] ?? 0,
        wholesalePriceXof: null,
        wholesaleMinQty: null,
      }),
    ).toBe('RETAIL');

    // 3) Si Casquette atteint son propre seuil (ex: seuil 3 ou quantité augmentée à 5) -> WHOLESALE_UNIT
    expect(
      resolveWholesaleTierForCartMode({
        wholesaleModeEnabled: true,
        totalProductQtyMilli: perProduct[capId] ?? 0,
        wholesalePriceXof: 3000,
        wholesaleMinQty: 3,
      }),
    ).toBe('WHOLESALE_UNIT');

    // 4) Un lot/carton physique reste toujours en BULK_PACK
    expect(
      resolveWholesaleTierForCartMode({
        wholesaleModeEnabled: true,
        currentPriceTier: 'BULK_PACK',
        soldInBulk: true,
        totalProductQtyMilli: 12000,
        wholesalePriceXof: 3000,
        wholesaleMinQty: 5,
      }),
    ).toBe('BULK_PACK');
  });
});
