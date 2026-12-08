import {
  computeMissingLineUnitCostXof,
  sanitizeProductCostForActor,
} from './catalog.module';

describe('Sécurité coût d’achat & synchronisation rétroactive des ventes', () => {
  it('empêche tout agent sans finance:read_margins de définir ou modifier un coût d’achat', () => {
    expect(sanitizeProductCostForActor(false, 2500)).toBeUndefined();
    expect(sanitizeProductCostForActor(false, 0)).toBeUndefined();
    expect(sanitizeProductCostForActor(false, null)).toBeUndefined();

    expect(sanitizeProductCostForActor(true, 2500)).toBe(2500);
    expect(sanitizeProductCostForActor(true, null)).toBeNull();
  });

  it('calcule le coût rétroactif exact pour les ventes unitaires, en gros/carton et au poids/montant', () => {
    // Vente unitaire classique (1 unité)
    expect(
      computeMissingLineUnitCostXof(1200, {
        bulkMultiplier: 1,
        fractionalQtyMilli: null,
      }),
    ).toBe(1200);

    // Vente en gros par carton (×24 unités)
    expect(
      computeMissingLineUnitCostXof(1200, {
        bulkMultiplier: 24,
        fractionalQtyMilli: null,
      }),
    ).toBe(28800);

    // Vente au poids : 0.25 kg (250 milli) à 800 F/kg de coût
    expect(
      computeMissingLineUnitCostXof(800, {
        bulkMultiplier: 1,
        fractionalQtyMilli: 250,
      }),
    ).toBe(200);

    // Vente au montant : 125 g (125 milli) à 1 000 F/kg de coût
    expect(
      computeMissingLineUnitCostXof(1000, {
        bulkMultiplier: 1,
        fractionalQtyMilli: 125,
      }),
    ).toBe(125);
  });
});
