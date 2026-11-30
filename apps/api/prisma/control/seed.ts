import * as crypto from 'crypto';
import * as argon2 from 'argon2';
import { PrismaClient } from '../../src/generated/prisma-control';
import '../../src/common/config/env.config';

async function main(): Promise<void> {
  const email = (
    process.argv[2] ||
    process.env.BOOTSTRAP_SUPER_ADMIN_EMAIL ||
    'chakirunisphereai@gmail.com'
  )
    .trim()
    .toLowerCase();
  const password =
    process.argv[3] ||
    process.env.BOOTSTRAP_SUPER_ADMIN_PASSWORD ||
    'MgBQ0&tm0X@NLcSb-Peat4v';
  const fullName =
    process.env.BOOTSTRAP_SUPER_ADMIN_NAME?.trim() || 'Super Admin ShopControl';

  if (!email || !password) {
    throw new Error(
      'Variables BOOTSTRAP_SUPER_ADMIN_EMAIL et BOOTSTRAP_SUPER_ADMIN_PASSWORD obligatoires pour le seed initial.',
    );
  }

  const prisma = new PrismaClient();
  await prisma.$connect();

  try {
    const passwordHash = await argon2.hash(password, { type: argon2.argon2id });

    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      await prisma.user.update({
        where: { id: existing.id },
        data: {
          role: 'SUPER_ADMIN',
          passwordHash,
          isActive: true,
          failedLoginCount: 0,
          lockedUntil: null,
        },
      });
      console.log(`[seed] Super Admin mis à jour avec succès : ${existing.email} (${existing.id})`);
      return;
    }

    const oldSuperAdmin = await prisma.user.findFirst({
      where: { role: 'SUPER_ADMIN' },
    });
    if (oldSuperAdmin) {
      await prisma.user.update({
        where: { id: oldSuperAdmin.id },
        data: {
          email,
          fullName,
          passwordHash,
          isActive: true,
          failedLoginCount: 0,
          lockedUntil: null,
        },
      });
      console.log(`[seed] Super Admin migré avec succès vers : ${email} (${oldSuperAdmin.id})`);
      return;
    }

    const created = await prisma.user.create({
      data: {
        role: 'SUPER_ADMIN',
        email,
        fullName,
        passwordHash,
        isActive: true,
        totpEnabled: false,
      },
    });

    const prevHash = 'GENESIS';
    const payload = JSON.stringify({
      action: 'BOOTSTRAP_SUPER_ADMIN',
      entityId: created.id,
      email: created.email,
    });
    const entryHash = crypto.createHash('sha256').update(`${prevHash}:${payload}`).digest('hex');

    await prisma.auditLog.create({
      data: {
        actorUserId: created.id,
        actorRole: 'SUPER_ADMIN',
        action: 'BOOTSTRAP_SUPER_ADMIN',
        entityType: 'User',
        entityId: created.id,
        afterData: { email: created.email, role: created.role },
        reason: 'Initialisation initiale de la plateforme ShopControl',
        prevHash,
        entryHash,
      },
    });

    console.log(`[seed] Super Admin prêt avec succès : ${email}`);

    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const IORedis = require('ioredis');
      const redisUrl = process.env.REDIS_URL || 'redis://shopcontrol_redis:6379';
      const redis = new IORedis(redisUrl, { lazyConnect: true, maxRetriesPerRequest: 1 });
      await redis.connect();
      await redis.del(`auth:lock:${email}`);
      await redis.quit();
      console.log(`[seed] Verrou de sécurité débloqué pour : ${email}`);
    } catch {
      // Ignoré si Redis hors-ligne
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error('[seed] Erreur :', err);
  process.exit(1);
});
