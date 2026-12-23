import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Global,
  Injectable,
  Logger,
  Module,
  Optional,
  Param,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { Request } from 'express';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  NotificationPriority,
  NotificationType,
  pushSubscribeSchema,
  pushUnsubscribeSchema,
} from '@shopcontrol/shared';
import { ControlPrismaService } from '../../common/database/control-prisma.service';
import { AllowSuspendedWrite, CurrentUser } from '../../common/auth/auth.decorators';
import { AuthenticatedUser } from '../../common/auth/request-context.types';
import { ZodValidationPipe } from '../../common/validation/zod-validation.pipe';
import { WebPushService } from './web-push.service';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface CreateNotificationInput {
  merchantId?: string | null;
  shopId?: string | null;
  recipientUserId: string;
  type: NotificationType;
  priority?: NotificationPriority;
  title: string;
  message: string;
  targetPath?: string | null;
}

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    private readonly controlPrisma: ControlPrismaService,
    @Optional() private readonly webPushService?: WebPushService,
  ) {}

  async create(input: CreateNotificationInput): Promise<void> {
    const created = await this.controlPrisma.notification.create({
      data: {
        merchantId: input.merchantId ?? null,
        shopId: input.shopId ?? null,
        recipientUserId: input.recipientUserId,
        type: input.type,
        priority: input.priority ?? 'INFO',
        title: input.title.slice(0, 180),
        message: input.message.slice(0, 1000),
        targetPath: input.targetPath ?? null,
      },
    });

    if (this.webPushService) {
      void this.webPushService
        .sendToUser(input.recipientUserId, {
          title: created.title,
          body: created.message,
          type: created.type,
          priority: created.priority,
          url: created.targetPath ?? '/messaging',
          shopId: created.shopId,
          tag:
            created.type === 'MESSAGING' && created.targetPath
              ? `sc-msg-${created.targetPath}`
              : `sc-${created.id}`,
        })
        .catch((err) => {
          this.logger.warn(
            `Échec non bloquant Web Push utilisateur ${input.recipientUserId}: ${err instanceof Error ? err.message : 'unknown'}`,
          );
        });
    }
  }

  async notifyMerchantOwners(
    merchantId: string,
    payload: Omit<CreateNotificationInput, 'recipientUserId' | 'merchantId'>,
  ): Promise<void> {
    const owners = await this.controlPrisma.user.findMany({
      where: { merchantId, role: 'OWNER', isActive: true },
      select: { id: true },
    });

    await Promise.all(
      owners.map((owner) =>
        this.create({
          ...payload,
          merchantId,
          recipientUserId: owner.id,
        }),
      ),
    );
  }

  private async resolveShopFilter(
    user: AuthenticatedUser,
    rawShopId?: string,
  ): Promise<{ shopId?: string | { in: string[] } }> {
    const cleanShopId = rawShopId?.trim();
    if (cleanShopId && cleanShopId !== 'ALL') {
      if (!UUID_REGEX.test(cleanShopId)) {
        throw new BadRequestException({ code: 'INVALID_SHOP_ID', message: 'Identifiant de boutique invalide.' });
      }
      if (user.role === 'OWNER') {
        const shop = await this.controlPrisma.shop.findFirst({
          where: { id: cleanShopId, merchantId: user.merchantId ?? '' },
          select: { id: true },
        });
        if (!shop) {
          throw new ForbiddenException({ code: 'SHOP_ACCESS_DENIED', message: 'Accès refusé à cette boutique.' });
        }
      } else if (user.role === 'AGENT') {
        const access = await this.controlPrisma.userShopAccess.findFirst({
          where: { userId: user.userId, shopId: cleanShopId, isActive: true },
          select: { shopId: true },
        });
        if (!access) {
          throw new ForbiddenException({ code: 'SHOP_ACCESS_DENIED', message: 'Accès refusé à cette boutique.' });
        }
      }
      return { shopId: cleanShopId };
    }

    // Un agent sans filtre explicite ne voit que les notifications des boutiques auxquelles il a un accès actif
    if (user.role === 'AGENT') {
      const accesses = await this.controlPrisma.userShopAccess.findMany({
        where: { userId: user.userId, isActive: true },
        select: { shopId: true },
      });
      return { shopId: { in: accesses.map((a) => a.shopId) } };
    }

    return {};
  }

  async listForUser(user: AuthenticatedUser, page = 1, limit = 20, rawShopId?: string) {
    const safePage = Math.max(1, page);
    const safeLimit = Math.min(50, Math.max(1, limit));
    const shopFilter = await this.resolveShopFilter(user, rawShopId);
    const where = { recipientUserId: user.userId, ...shopFilter };

    const [items, total, unreadCount] = await Promise.all([
      this.controlPrisma.notification.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (safePage - 1) * safeLimit,
        take: safeLimit,
        include: { shop: { select: { name: true } } },
      }),
      this.controlPrisma.notification.count({ where }),
      this.controlPrisma.notification.count({
        where: { ...where, isRead: false },
      }),
    ]);

    return {
      items: items.map((n) => ({
        id: n.id,
        type: n.type,
        priority: n.priority,
        title: n.title,
        message: n.message,
        shopId: n.shopId,
        shopName: n.shop?.name ?? null,
        targetPath: n.targetPath,
        isRead: n.isRead,
        readAt: n.readAt?.toISOString() ?? null,
        createdAt: n.createdAt.toISOString(),
      })),
      total,
      unreadCount,
      page: safePage,
      limit: safeLimit,
    };
  }

  async markRead(userId: string, id: string) {
    await this.controlPrisma.notification.updateMany({
      where: { id, recipientUserId: userId, isRead: false },
      data: { isRead: true, readAt: new Date() },
    });
    return { ok: true };
  }

  async markAllRead(user: AuthenticatedUser, rawShopId?: string) {
    const shopFilter = await this.resolveShopFilter(user, rawShopId);
    await this.controlPrisma.notification.updateMany({
      where: { recipientUserId: user.userId, isRead: false, ...shopFilter },
      data: { isRead: true, readAt: new Date() },
    });
    return { ok: true };
  }
}

@ApiTags('Notifications')
@ApiBearerAuth()
@Controller('notifications')
export class NotificationsController {
  constructor(
    private readonly notificationsService: NotificationsService,
    private readonly webPushService: WebPushService,
  ) {}

  @Get('push/vapid-public-key')
  @AllowSuspendedWrite()
  @ApiOperation({ summary: 'Obtenir la clé publique VAPID pour activer les notifications Push téléphone/navigateur' })
  async getVapidPublicKey() {
    const publicKey = await this.webPushService.getPublicKey();
    return { publicKey };
  }

  @Get('push/status')
  @ApiOperation({ summary: 'Vérifier le nombre d’appareils abonnés aux notifications Push pour cet utilisateur' })
  getPushStatus(@CurrentUser() user: AuthenticatedUser, @Query('endpoint') endpoint?: string) {
    return this.webPushService.getStatusForUser(user.userId, endpoint);
  }

  @Post('push/subscribe')
  @AllowSuspendedWrite()
  @ApiOperation({ summary: 'Enregistrer un appareil (Web Push) pour recevoir les alertes app fermée' })
  subscribePush(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(pushSubscribeSchema))
    body: { endpoint: string; keys: { p256dh: string; auth: string }; deviceLabel?: string },
    @Req() req: Request,
  ) {
    return this.webPushService.subscribe(user.userId, body, req.header('user-agent') || null);
  }

  @Delete('push/subscribe')
  @AllowSuspendedWrite()
  @ApiOperation({ summary: 'Désactiver les notifications Push sur un appareil' })
  unsubscribePush(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(pushUnsubscribeSchema)) body: { endpoint: string },
  ) {
    return this.webPushService.unsubscribe(user.userId, body.endpoint);
  }

  @Post('push/test')
  @AllowSuspendedWrite()
  @ApiOperation({ summary: 'Envoyer une notification Push de test vers les appareils abonnés de l’utilisateur' })
  async testPush(@CurrentUser() user: AuthenticatedUser) {
    const res = await this.webPushService.sendToUser(user.userId, {
      title: 'Test ShopControl 🔔',
      body: 'Les alertes téléphone sont actives : vous recevrez messages, commandes et notifications même hors de l’app.',
      type: 'MESSAGING',
      priority: 'URGENT',
      url: '/messaging',
      tag: 'sc-push-test',
    });
    const status = await this.webPushService.getStatusForUser(user.userId);
    return { ...res, activeCount: status.activeCount };
  }

  @Get()
  @ApiOperation({ summary: 'Lister les notifications de l’utilisateur connecté (filtrable par boutique)' })
  list(
    @CurrentUser() user: AuthenticatedUser,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('shopId') shopId?: string,
  ) {
    return this.notificationsService.listForUser(
      user,
      page ? Number(page) : 1,
      limit ? Number(limit) : 20,
      shopId,
    );
  }

  @Patch(':id/read')
  @AllowSuspendedWrite()
  @ApiOperation({ summary: 'Marquer une notification comme lue' })
  markRead(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.notificationsService.markRead(user.userId, id);
  }

  @Patch('read-all')
  @AllowSuspendedWrite()
  @ApiOperation({ summary: 'Marquer toutes les notifications comme lues (filtrable par boutique)' })
  markAllRead(@CurrentUser() user: AuthenticatedUser, @Query('shopId') shopId?: string) {
    return this.notificationsService.markAllRead(user, shopId);
  }
}

@Global()
@Module({
  controllers: [NotificationsController],
  providers: [NotificationsService, WebPushService],
  exports: [NotificationsService, WebPushService],
})
export class NotificationsModule {}
