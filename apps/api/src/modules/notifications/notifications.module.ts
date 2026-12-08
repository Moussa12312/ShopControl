import {
  BadRequestException,
  Controller,
  ForbiddenException,
  Get,
  Global,
  Injectable,
  Module,
  Param,
  Patch,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { NotificationPriority, NotificationType } from '@shopcontrol/shared';
import { ControlPrismaService } from '../../common/database/control-prisma.service';
import { AllowSuspendedWrite, CurrentUser } from '../../common/auth/auth.decorators';
import { AuthenticatedUser } from '../../common/auth/request-context.types';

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
  constructor(private readonly controlPrisma: ControlPrismaService) {}

  async create(input: CreateNotificationInput): Promise<void> {
    await this.controlPrisma.notification.create({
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
  constructor(private readonly notificationsService: NotificationsService) {}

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
  providers: [NotificationsService],
  exports: [NotificationsService],
})
export class NotificationsModule {}
