import { Injectable } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';

/**
 * ThrottlerGuard adaptatif pour ShopControl :
 * Permet à plusieurs terminaux ou caisses connectés derrière la même IP (ex: partage 4G ou NAT)
 * de ne pas se bloquer mutuellement :
 * - Limite par utilisateur ou terminal lorsqu'il est authentifié ou identifié.
 * - Limite par IP stricte pour les requêtes anonymes.
 */
@Injectable()
export class UserAwareThrottlerGuard extends ThrottlerGuard {
  protected async getTracker(req: Record<string, any>): Promise<string> {
    const user = req.user;
    if (user?.userId) {
      const terminalId = req.headers?.['x-terminal-id'] || req.headers?.['x-operator-id'];
      return terminalId ? `user:${user.userId}:terminal:${terminalId}` : `user:${user.userId}`;
    }

    if (req.headers?.['x-terminal-id']) {
      return `terminal:${req.headers['x-terminal-id']}`;
    }

    if (req.headers?.['x-operator-id']) {
      return `operator:${req.headers['x-operator-id']}`;
    }

    return req.ips?.length ? req.ips[0] : req.ip || '127.0.0.1';
  }
}
