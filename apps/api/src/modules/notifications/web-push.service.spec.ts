import { WebPushService } from './web-push.service';

describe('WebPushService', () => {
  it('enregistre un abonnement push via upsert scopé à userId', async () => {
    const prisma = {
      pushSubscription: {
        upsert: jest.fn().mockResolvedValue({ id: 'sub-1' }),
        count: jest.fn().mockResolvedValue(2),
      },
    } as any;

    const service = new WebPushService(prisma);
    const res = await service.subscribe(
      'user-1',
      {
        endpoint: 'https://fcm.googleapis.com/fcm/send/abc',
        keys: { p256dh: 'key-p256dh-123456', auth: 'key-auth-1234' },
        deviceLabel: 'Téléphone Android',
      },
      'Mozilla/5.0 Android',
    );

    expect(res).toEqual({ ok: true, id: 'sub-1', activeCount: 2 });
    expect(prisma.pushSubscription.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          userId_endpoint: {
            userId: 'user-1',
            endpoint: 'https://fcm.googleapis.com/fcm/send/abc',
          },
        },
        create: expect.objectContaining({
          userId: 'user-1',
          deviceLabel: 'Téléphone Android',
          isActive: true,
        }),
        update: expect.objectContaining({
          userId: 'user-1',
          isActive: true,
        }),
      }),
    );
  });

  it('supprime uniquement l’abonnement appartenant à l’utilisateur lors de unsubscribe', async () => {
    const prisma = {
      pushSubscription: {
        deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
        count: jest.fn().mockResolvedValue(0),
      },
    } as any;

    const service = new WebPushService(prisma);
    const res = await service.unsubscribe('user-1', 'https://fcm.googleapis.com/fcm/send/abc');

    expect(res).toEqual({ ok: true, activeCount: 0 });
    expect(prisma.pushSubscription.deleteMany).toHaveBeenCalledWith({
      where: {
        userId: 'user-1',
        endpoint: 'https://fcm.googleapis.com/fcm/send/abc',
      },
    });
  });

  it('retourne { sent: 0, removed: 0, failed: 0 } quand aucun appareil n’est abonné', async () => {
    const prisma = {
      pushSubscription: {
        findMany: jest.fn().mockResolvedValue([]),
      },
    } as any;

    const service = new WebPushService(prisma);
    const res = await service.sendToUser('user-no-sub', {
      title: 'Nouveau message',
      body: 'Bonjour',
      type: 'MESSAGING',
      priority: 'URGENT',
      url: '/messaging',
    });

    expect(res).toEqual({ sent: 0, removed: 0, failed: 0, errors: [] });
  });
});
