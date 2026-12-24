import { Injectable, Logger } from '@nestjs/common';
import * as webPush from 'web-push';
import { NotificationPriority, NotificationType } from '@shopcontrol/shared';
import { getEnv } from '../../common/config/env.config';
import { decryptAes256Gcm, encryptAes256Gcm } from '../../common/crypto/security.util';
import { ControlPrismaService } from '../../common/database/control-prisma.service';

export interface WebPushPayload {
  title: string;
  body: string;
  type: NotificationType | string;
  priority: NotificationPriority | string;
  url?: string | null;
  shopId?: string | null;
  tag?: string;
}

interface VapidDetails {
  publicKey: string;
  privateKey: string;
  subject: string;
}

function resolveValidVapidSubject(rawSubject?: string | null): string {
  const clean = (rawSubject || '').trim();
  if (clean && !clean.endsWith('.local') && !clean.includes('.local')) {
    return clean;
  }
  const corsFirst = getEnv().CORS_ORIGINS.split(',')[0]?.trim();
  if (corsFirst && corsFirst.startsWith('https://')) {
    return corsFirst;
  }
  return 'mailto:support@unisphere-ai.com';
}

@Injectable()
export class WebPushService {
  private readonly logger = new Logger(WebPushService.name);
  private cachedVapid: VapidDetails | null = null;
  private vapidInitPromise: Promise<VapidDetails> | null = null;

  constructor(private readonly controlPrisma: ControlPrismaService) {}

  private async ensureVapidDetails(): Promise<VapidDetails> {
    if (this.cachedVapid) {
      return this.cachedVapid;
    }

    const env = getEnv();
    const validSubject = resolveValidVapidSubject(env.VAPID_SUBJECT);
    if (env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY) {
      this.cachedVapid = {
        publicKey: env.VAPID_PUBLIC_KEY,
        privateKey: env.VAPID_PRIVATE_KEY,
        subject: validSubject,
      };
      return this.cachedVapid;
    }

    if (this.vapidInitPromise) {
      return this.vapidInitPromise;
    }

    this.vapidInitPromise = (async () => {
      try {
        const existing = await this.controlPrisma.pushVapidConfig.findUnique({
          where: { id: 'DEFAULT' },
        });
        if (existing) {
          try {
            const privateKey = decryptAes256Gcm(existing.privateKeyEncrypted, env.TOTP_ENCRYPTION_KEY);
            let resolvedSubject = resolveValidVapidSubject(existing.subject || validSubject);
            if (existing.subject !== resolvedSubject) {
              await this.controlPrisma.pushVapidConfig
                .update({
                  where: { id: 'DEFAULT' },
                  data: { subject: resolvedSubject },
                })
                .catch(() => undefined);
            }
            const resolved: VapidDetails = {
              publicKey: existing.publicKey,
              privateKey,
              subject: resolvedSubject,
            };
            this.cachedVapid = resolved;
            return resolved;
          } catch (decryptErr) {
            this.logger.warn(
              `Clé VAPID persistée illisible, régénération automatique (${decryptErr instanceof Error ? decryptErr.message : 'decrypt error'})`,
            );
          }
        }

        const generated = webPush.generateVAPIDKeys();
        const subject = validSubject;
        const privateKeyEncrypted = encryptAes256Gcm(generated.privateKey, env.TOTP_ENCRYPTION_KEY);

        await this.controlPrisma.pushVapidConfig.upsert({
          where: { id: 'DEFAULT' },
          create: {
            id: 'DEFAULT',
            publicKey: generated.publicKey,
            privateKeyEncrypted,
            subject,
          },
          update: {
            publicKey: generated.publicKey,
            privateKeyEncrypted,
            subject,
          },
        });

        const resolved: VapidDetails = {
          publicKey: generated.publicKey,
          privateKey: generated.privateKey,
          subject,
        };
        this.cachedVapid = resolved;
        this.logger.log(`Paire de clés Web Push VAPID générée et persistée (${subject}).`);
        return resolved;
      } finally {
        this.vapidInitPromise = null;
      }
    })();

    return this.vapidInitPromise;
  }

  async getPublicKey(): Promise<string> {
    const details = await this.ensureVapidDetails();
    return details.publicKey;
  }

  async getStatusForUser(userId: string, endpoint?: string) {
    const [activeSubs, matched] = await Promise.all([
      this.controlPrisma.pushSubscription.findMany({
        where: { userId, isActive: true },
        orderBy: { updatedAt: 'desc' },
        select: { id: true, lastError: true, deviceLabel: true, updatedAt: true },
      }),
      endpoint
        ? this.controlPrisma.pushSubscription.findFirst({
            where: { userId, endpoint: endpoint.trim(), isActive: true },
            select: { id: true, deviceLabel: true, lastError: true, updatedAt: true },
          })
        : Promise.resolve(null),
    ]);

    return {
      activeCount: activeSubs.length,
      currentDeviceRegistered: Boolean(matched),
      deviceLabel: matched?.deviceLabel ?? null,
      lastError: matched?.lastError ?? activeSubs.find((s) => s.lastError)?.lastError ?? null,
    };
  }

  async subscribe(
    userId: string,
    input: {
      endpoint: string;
      keys: { p256dh: string; auth: string };
      deviceLabel?: string;
    },
    userAgent?: string | null,
  ) {
    const cleanEndpoint = input.endpoint.trim();
    const record = await this.controlPrisma.pushSubscription.upsert({
      where: { userId_endpoint: { userId, endpoint: cleanEndpoint } },
      create: {
        userId,
        endpoint: cleanEndpoint,
        p256dh: input.keys.p256dh.trim(),
        auth: input.keys.auth.trim(),
        deviceLabel: input.deviceLabel?.trim() || null,
        userAgent: userAgent ? userAgent.slice(0, 500) : null,
        isActive: true,
        lastError: null,
      },
      update: {
        userId,
        p256dh: input.keys.p256dh.trim(),
        auth: input.keys.auth.trim(),
        deviceLabel: input.deviceLabel?.trim() || undefined,
        userAgent: userAgent ? userAgent.slice(0, 500) : undefined,
        isActive: true,
        lastError: null,
      },
    });

    const activeCount = await this.controlPrisma.pushSubscription.count({
      where: { userId, isActive: true },
    });

    return { ok: true, id: record.id, activeCount };
  }

  async unsubscribe(userId: string, endpoint: string) {
    const cleanEndpoint = endpoint.trim();
    await this.controlPrisma.pushSubscription.deleteMany({
      where: { userId, endpoint: cleanEndpoint },
    });
    const activeCount = await this.controlPrisma.pushSubscription.count({
      where: { userId, isActive: true },
    });
    return { ok: true, activeCount };
  }

  async sendToUser(
    userId: string,
    payload: WebPushPayload,
  ): Promise<{ sent: number; removed: number; failed: number; errors: string[] }> {
    const subscriptions = await this.controlPrisma.pushSubscription.findMany({
      where: { userId, isActive: true },
    });
    if (subscriptions.length === 0) {
      return { sent: 0, removed: 0, failed: 0, errors: [] };
    }

    const vapid = await this.ensureVapidDetails();
    const targetUrl =
      payload.url && payload.url.startsWith('/') ? payload.url : '/';

    const notificationJson = JSON.stringify({
      title: payload.title.slice(0, 120),
      body: payload.body.slice(0, 320),
      type: payload.type,
      priority: payload.priority,
      url: targetUrl,
      shopId: payload.shopId ?? null,
      tag: payload.tag || `sc-${payload.type.toLowerCase()}-${Date.now()}`,
      createdAt: new Date().toISOString(),
    });

    // Toutes les notifications (messages, commandes, partenaires, abonnements, tickets, alertes)
    // doivent être délivrées immédiatement en haute priorité hors application, sans distinction.
    const urgency: 'high' = 'high';

    let sent = 0;
    let removed = 0;
    let failed = 0;
    const errors: string[] = [];

    await Promise.all(
      subscriptions.map(async (sub) => {
        try {
          await webPush.sendNotification(
            {
              endpoint: sub.endpoint,
              keys: {
                p256dh: sub.p256dh,
                auth: sub.auth,
              },
            },
            notificationJson,
            {
              vapidDetails: {
                subject: vapid.subject,
                publicKey: vapid.publicKey,
                privateKey: vapid.privateKey,
              },
              TTL: 86_400,
              urgency,
            },
          );
          sent += 1;
          await this.controlPrisma.pushSubscription
            .update({
              where: { id: sub.id },
              data: { lastUsedAt: new Date(), lastError: null },
            })
            .catch(() => undefined);
        } catch (err: unknown) {
          const statusCode =
            typeof err === 'object' && err !== null && 'statusCode' in err
              ? Number((err as { statusCode?: number }).statusCode)
              : 0;
          const bodyMsg =
            typeof err === 'object' && err !== null && 'body' in err
              ? String((err as { body?: unknown }).body || '')
              : '';
          const errMsg = [statusCode ? `HTTP ${statusCode}` : '', err instanceof Error ? err.message : String(err), bodyMsg]
            .filter(Boolean)
            .join(' · ')
            .slice(0, 300);

          this.logger.warn(
            `Échec Web Push (${sub.deviceLabel || 'Appareil'} · user=${userId}): ${errMsg}`,
          );

          if (statusCode === 404 || statusCode === 410) {
            removed += 1;
            errors.push(`Abonnement expiré supprimé (${statusCode})`);
            await this.controlPrisma.pushSubscription
              .delete({ where: { id: sub.id } })
              .catch(() => undefined);
          } else {
            failed += 1;
            errors.push(errMsg);
            await this.controlPrisma.pushSubscription
              .update({
                where: { id: sub.id },
                data: { lastError: errMsg },
              })
              .catch(() => undefined);
          }
        }
      }),
    );

    return { sent, removed, failed, errors };
  }
}
