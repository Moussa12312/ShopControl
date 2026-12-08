import { Controller, Get, Header, Module } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '../../common/auth/auth.decorators';
import { ControlPrismaService } from '../../common/database/control-prisma.service';
import { RedisService } from '../../common/redis/redis.module';

const SERVER_BOOT_TIME = Date.now();

@ApiTags('Santé')
@Controller('health')
export class HealthController {
  constructor(
    private readonly controlPrisma: ControlPrismaService,
    private readonly redis: RedisService,
  ) {}

  @Get()
  @Public()
  @Header('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate')
  @ApiOperation({ summary: 'Vérifier la disponibilité de l’API, PostgreSQL et Redis' })
  async check() {
    let db = 'ok';
    let redis = 'ok';
    try {
      await this.controlPrisma.$queryRaw`SELECT 1`;
    } catch {
      db = 'error';
    }
    try {
      const pong = await this.redis.ping();
      redis = pong === 'PONG' ? 'ok' : pong === 'FALLBACK_MEMORY' ? 'memory-fallback' : 'error';
    } catch {
      redis = 'error';
    }

    return {
      status: db === 'ok' ? 'ok' : 'degraded',
      services: { db, redis },
      serverBootTime: SERVER_BOOT_TIME,
      timestamp: new Date().toISOString(),
    };
  }
}

@Module({
  controllers: [HealthController],
})
export class HealthModule {}
