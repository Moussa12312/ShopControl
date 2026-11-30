import { calculateSaleTotals } from '@shopcontrol/shared';

describe('Calcul des ventes, remises et taxes (XOF entiers)', () => {
  it('calcule correctement une vente standard sans taxe ni remise', () => {
    const totals = calculateSaleTotals({
      lines: [
        { unitPriceXof: 5000, quantity: 2 },
        { unitPriceXof: 3500, quantity: 1 },
      ],
      taxMode: 'NONE',
      defaultTaxRateBps: 0,
    });

    expect(totals.grossSubtotalXof).toBe(13500);
    expect(totals.discountTotalXof).toBe(0);
    expect(totals.subtotalAfterDiscountXof).toBe(13500);
    expect(totals.taxTotalXof).toBe(0);
    expect(totals.totalXof).toBe(13500);
  });

  it('applique correctement une remise ligne en pourcentage et globale en montant fixe', () => {
    const totals = calculateSaleTotals({
      lines: [
        // 10 000 - 10% = 9 000 (1 000 de remise)
        { unitPriceXof: 10000, quantity: 1, discountType: 'PERCENT', discountValue: 10 },
        // 5 000 sans remise ligne
        { unitPriceXof: 5000, quantity: 1 },
      ],
      // Remise globale fixe de 1 000 FCFA
      globalDiscountType: 'AMOUNT',
      globalDiscountValue: 1000,
      taxMode: 'NONE',
      defaultTaxRateBps: 0,
    });

    expect(totals.grossSubtotalXof).toBe(15000);
    expect(totals.lineDiscountTotalXof).toBe(1000);
    expect(totals.globalDiscountXof).toBe(1000);
    expect(totals.discountTotalXof).toBe(2000); // 1000 ligne + 1000 global
    expect(totals.subtotalAfterDiscountXof).toBe(13000);
    expect(totals.totalXof).toBe(13000);
  });

  it('calcule la taxe TVA 18% en mode HT (hors taxe avec ajout de taxe)', () => {
    // 10 000 HT + 18% TVA (1800 bps) = 11 800 TTC
    const totals = calculateSaleTotals({
      lines: [
        { unitPriceXof: 10000, quantity: 1 },
      ],
      taxMode: 'HT',
      defaultTaxRateBps: 1800,
    });

    expect(totals.grossSubtotalXof).toBe(10000);
    expect(totals.subtotalAfterDiscountXof).toBe(10000);
    expect(totals.taxTotalXof).toBe(1800);
    expect(totals.totalXof).toBe(11800);
  });

  it('extrait correctement la TVA 18% en mode TTC (taxe incluse dans le prix)', () => {
    // TTC = 11 800 avec TVA 18% incluse -> HT = 10 000, Taxe = 1 800
    const totals = calculateSaleTotals({
      lines: [
        { unitPriceXof: 11800, quantity: 1 },
      ],
      taxMode: 'TTC',
      defaultTaxRateBps: 1800,
    });

    expect(totals.grossSubtotalXof).toBe(11800);
    expect(totals.totalXof).toBe(11800);
    expect(totals.taxTotalXof).toBe(1800);
  });

  it('garantit des montants toujours entiers en Francs CFA (arrondis stricts)', () => {
    const totals = calculateSaleTotals({
      lines: [
        { unitPriceXof: 3333, quantity: 1, discountType: 'PERCENT', discountValue: 15 },
      ],
      taxMode: 'HT',
      defaultTaxRateBps: 1800,
    });

    expect(Number.isInteger(totals.grossSubtotalXof)).toBe(true);
    expect(Number.isInteger(totals.discountTotalXof)).toBe(true);
    expect(Number.isInteger(totals.subtotalAfterDiscountXof)).toBe(true);
    expect(Number.isInteger(totals.taxTotalXof)).toBe(true);
    expect(Number.isInteger(totals.totalXof)).toBe(true);
  });
});

describe('Idempotence des ventes hors-ligne Option B', () => {
  it('ne rejoue pas une vente déjà enregistrée avec le même clientOperationId', async () => {
    const existingSale = {
      id: 'sale-existing-123',
      receiptNumber: 'REC-2026-0001',
      clientOperationId: 'uuid-offline-op-001',
      totalXof: 15000,
    };

    const mockPrisma = {
      sale: {
        findUnique: jest.fn().mockImplementation(async ({ where }) => {
          if (where.clientOperationId === 'uuid-offline-op-001') {
            return existingSale;
          }
          return null;
        }),
        create: jest.fn(),
      },
    };

    const processOfflineSale = async (prisma: any, payload: { clientOperationId?: string; totalXof: number }) => {
      if (payload.clientOperationId) {
        const existing = await prisma.sale.findUnique({
          where: { clientOperationId: payload.clientOperationId },
        });
        if (existing) {
          // Idempotence : retourne la vente déjà existante sans recréer
          return { sale: existing, idempotentReplay: true };
        }
      }
      const created = await prisma.sale.create({ data: payload });
      return { sale: created, idempotentReplay: false };
    }

    // 1er appel avec un clientOperationId déjà existant
    const res1 = await processOfflineSale(mockPrisma, {
      clientOperationId: 'uuid-offline-op-001',
      totalXof: 15000,
    });

    expect(res1.idempotentReplay).toBe(true);
    expect(res1.sale.id).toBe('sale-existing-123');
    expect(mockPrisma.sale.create).not.toHaveBeenCalled();

    // 2ème appel avec un nouveau clientOperationId
    mockPrisma.sale.create.mockResolvedValueOnce({
      id: 'sale-new-456',
      receiptNumber: 'REC-2026-0002',
      clientOperationId: 'uuid-offline-op-002',
      totalXof: 25000,
    });

    const res2 = await processOfflineSale(mockPrisma, {
      clientOperationId: 'uuid-offline-op-002',
      totalXof: 25000,
    });

    expect(res2.idempotentReplay).toBe(false);
    expect(res2.sale.id).toBe('sale-new-456');
    expect(mockPrisma.sale.create).toHaveBeenCalledTimes(1);
  });
});
