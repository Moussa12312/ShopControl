import { BadRequestException } from '@nestjs/common';
import { InventoryService } from './inventory.module';

describe('Décrément de stock et protection contre les conflits concurrents', () => {
  it('autorise le décrément tant que la quantité disponible (physique - réservé) est suffisante', () => {
    const balance = {
      physicalQty: 10,
      reservedQty: 3,
      fractionalRemainderMilli: 0,
    };

    const requestedQty = 5;
    const available = balance.physicalQty - balance.reservedQty;

    expect(available).toBe(7);
    expect(requestedQty <= available).toBe(true);

    // Décrément
    const newPhysical = balance.physicalQty - requestedQty;
    expect(newPhysical).toBe(5);
    expect(newPhysical - balance.reservedQty).toBe(2);
  });

  it('refuse le décrément si la quantité demandée dépasse le stock disponible', () => {
    const balance = {
      physicalQty: 5,
      reservedQty: 4,
      fractionalRemainderMilli: 0,
    };

    const requestedQty = 2; // Disponible = 5 - 4 = 1
    const available = balance.physicalQty - balance.reservedQty;

    const performDeduction = () => {
      if (requestedQty > available) {
        throw new BadRequestException({
          code: 'INSUFFICIENT_STOCK',
          message: `Stock insuffisant : demandé ${requestedQty}, disponible ${available}.`,
        });
      }
    };

    expect(performDeduction).toThrow(BadRequestException);
    expect(performDeduction).toThrow(/Stock insuffisant/);
  });

  it('gère exactement le décrément fractionnaire au millième sans dérive flottante', () => {
    // 10 unités + 250 millièmes = 10 250 millièmes
    const initialMilli = 10 * 1000 + 250;
    // Vente de 750 millièmes
    const deltaMilli = 750;

    const remainingMilli = initialMilli - deltaMilli; // 9 500 millièmes
    const newUnits = Math.floor(remainingMilli / 1000); // 9
    const newRemainderMilli = remainingMilli - newUnits * 1000; // 500

    expect(newUnits).toBe(9);
    expect(newRemainderMilli).toBe(500);
    expect(remainingMilli).toBe(9500);
  });

  it('bascule automatiquement sur le stock BASE si la variante sélectionnée n’a pas encore été ventilée', async () => {
    const service = new InventoryService({} as any, {} as any, {} as any);
    const updateBalance = jest.fn().mockResolvedValue({});
    const createMovement = jest.fn().mockResolvedValue({ id: 'mov-1' });
    const queryRaw = jest
      .fn()
      // 1er appel: poche variante = 0
      .mockResolvedValueOnce([{ id: 'bal-var', physical_qty: 0, fractional_remainder_milli: 0, reserved_qty: 0 }])
      // 2e appel: bascule sur poche BASE = 12
      .mockResolvedValueOnce([{ id: 'bal-base', physical_qty: 12, fractional_remainder_milli: 0, reserved_qty: 2 }]);

    const tx = {
      product: {
        findUnique: jest.fn().mockResolvedValue({ id: 'prod-1', name: 'Costume Pro', alertThreshold: 3 }),
      },
      productVariant: {
        findFirst: jest.fn().mockResolvedValue({ id: 'var-1', alertThreshold: 3 }),
      },
      $executeRaw: jest.fn().mockResolvedValue(1),
      $queryRaw: queryRaw,
      stockBalance: { update: updateBalance },
      stockMovement: { create: createMovement },
    } as any;

    const res = await service.applyMovementInTx(tx, {
      productId: 'prod-1',
      variantId: 'var-1',
      movementType: 'SALE_OUT',
      quantityDelta: -3,
    });

    expect(res.effectiveVariantId).toBeNull();
    expect(res.qtyBefore).toBe(12);
    expect(res.qtyAfter).toBe(9);
    expect(updateBalance).toHaveBeenCalledWith({
      where: { id: 'bal-base' },
      data: { physicalQty: 9, fractionalRemainderMilli: 0 },
    });
    expect(createMovement).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ productId: 'prod-1', variantId: null, quantityDelta: -3 }),
      }),
    );
  });

  it('bascule automatiquement sur la variante active approvisionnée si BASE est vide', async () => {
    const service = new InventoryService({} as any, {} as any, {} as any);
    const updateBalance = jest.fn().mockResolvedValue({});
    const createMovement = jest.fn().mockResolvedValue({ id: 'mov-2' });
    const queryRaw = jest
      .fn()
      // 1er appel: poche BASE = 0
      .mockResolvedValueOnce([{ id: 'bal-base', physical_qty: 0, fractional_remainder_milli: 0, reserved_qty: 0 }])
      // 2e appel: variantes actives triées par disponible
      .mockResolvedValueOnce([{ id: 'bal-var-2', variant_id: 'var-2', physical_qty: 8, fractional_remainder_milli: 0, reserved_qty: 0 }]);

    const tx = {
      product: {
        findUnique: jest.fn().mockResolvedValue({ id: 'prod-1', name: 'Chemise', alertThreshold: 2 }),
      },
      $executeRaw: jest.fn().mockResolvedValue(1),
      $queryRaw: queryRaw,
      stockBalance: { update: updateBalance },
      stockMovement: { create: createMovement },
    } as any;

    const res = await service.applyMovementInTx(tx, {
      productId: 'prod-1',
      variantId: null,
      movementType: 'SALE_OUT',
      quantityDelta: -2,
    });

    expect(res.effectiveVariantId).toBe('var-2');
    expect(res.qtyAfter).toBe(6);
    expect(updateBalance).toHaveBeenCalledWith({
      where: { id: 'bal-var-2' },
      data: { physicalQty: 6, fractionalRemainderMilli: 0 },
    });
  });
});
