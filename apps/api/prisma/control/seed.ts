import * as crypto from 'crypto';
import * as argon2 from 'argon2';
import { PrismaClient } from '../../src/generated/prisma-control';
import '../../src/common/config/env.config';

async function main(): Promise<void> {
  let email = (
    process.argv[2] ||
    process.env.BOOTSTRAP_SUPER_ADMIN_EMAIL ||
    'chakirunisphereai@gmail.com'
  )
    .trim()
    .toLowerCase();

  // Si l'ancienne adresse par défaut est détectée, migrer d'office vers le compte souhaité
  if (email === 'admin@myshop.unisphere-ai.com' || email === 'admin@example.com' || !email) {
    email = 'chakirunisphereai@gmail.com';
  }

  let password =
    process.argv[3] ||
    process.env.BOOTSTRAP_SUPER_ADMIN_PASSWORD ||
    'MgBQ0&tm0X@NLcSb-Peat4v';

  if (email === 'chakirunisphereai@gmail.com' && (!process.argv[3] || password.includes('CHANGE_ME'))) {
    password = 'MgBQ0&tm0X@NLcSb-Peat4v';
  }

  const fullName =
    process.env.BOOTSTRAP_SUPER_ADMIN_NAME?.trim() || 'Super Admin ShopControl';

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
          totpEnabled: false,
          totpSecretEncrypted: null,
        },
      });
      console.log(`[seed] Super Admin mis à jour avec succès (2FA réinitialisé) : ${existing.email} (${existing.id})`);
    } else {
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
            totpEnabled: false,
            totpSecretEncrypted: null,
          },
        });
        console.log(`[seed] Super Admin migré avec succès (2FA réinitialisé) vers : ${email} (${oldSuperAdmin.id})`);
      } else {
        const created = await prisma.user.create({
          data: {
            role: 'SUPER_ADMIN',
            email,
            fullName,
            passwordHash,
            isActive: true,
            totpEnabled: false,
            totpSecretEncrypted: null,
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
        console.log(`[seed] Super Admin créé avec succès : ${created.email} (${created.id})`);
      }
    }

    console.log(`[seed] Super Admin prêt avec succès : ${email}`);

    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const IORedis = require('ioredis');
      const redisUrl = process.env.REDIS_URL || 'redis://shopcontrol_redis:6379';
      const redis = new IORedis(redisUrl, { lazyConnect: true, maxRetriesPerRequest: 1 });
      await redis.connect();
      await redis.del(`auth:lock:${email}`);
      await redis.del(`auth:lock:admin@myshop.unisphere-ai.com`);
      await redis.del(`auth:lock:chakirunisphereai@gmail.com`);
      await redis.quit();
      console.log(`[seed] Verrous de sécurité Redis débloqués avec succès.`);
    } catch {
      // Ignoré si Redis inaccessible
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error('[seed] Erreur :', err);
  process.exit(1);
});
