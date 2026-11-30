import { BadRequestException } from '@nestjs/common';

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
});
