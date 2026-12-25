import { Injectable } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';

/**
 * ThrottlerGuard adaptatif pour ShopControl :
 * Permet à plusieurs terminaux ou caisses connectés derrière la même IP (ex: partage 4G ou NAT)
 * de ne pas se bloquer mutuellement uniquement après authentification :
 * - Limite par utilisateur (et terminal) lorsqu'il est authentifié (`req.user.userId`).
 * - Limite par IP stricte pour les requêtes anonymes / @Public() (ignore tout en-tête client forgé).
 */
@Injectable()
export class UserAwareThrottlerGuard extends ThrottlerGuard {
  protected async getTracker(req: Record<string, any>): Promise<string> {
    const user = req.user;
    if (user?.userId) {
      const terminalId = req.headers?.['x-terminal-id'] || req.headers?.['x-operator-id'];
      return terminalId ? `user:${user.userId}:terminal:${terminalId}` : `user:${user.userId}`;
    }

    return req.ips?.length ? req.ips[0] : req.ip || '127.0.0.1';
  }
}
