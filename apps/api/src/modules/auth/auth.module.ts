import { Module } from '@nestjs/common';
import { PartnersModule } from '../partners/partners.module';
import { ShopsModule } from '../shops/shops.module';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';

@Module({
  imports: [ShopsModule, PartnersModule],
  controllers: [AuthController],
  providers: [AuthService],
  exports: [AuthService],
})
export class AuthModule {}
