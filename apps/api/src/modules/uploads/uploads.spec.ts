import { ForbiddenException } from '@nestjs/common';
import { createDefaultAgentPermissions } from '@shopcontrol/shared';
import { collectReferencedUploadFilenames, UploadsController } from './uploads.module';
import { isPublicUploadFilename, normalizePrivateUploadUrl } from '../../common/storage/upload-path.util';
import { AuthenticatedUser } from '../../common/auth/request-context.types';

describe('Nettoyage & contrôle d’accès médias (Uploads)', () => {
  it('protège les photos produits des boutiques dédiées en plus des logos, messages et KYC', () => {
    const referenced = collectReferencedUploadFilenames({
      shopLogos: ['/api/v1/uploads/logo_11111111-1111-4111-8111-111111111111.png', null],
      messageAttachments: ['/api/v1/uploads/messages/message_22222222-2222-4222-8222-222222222222.jpg'],
      partnerKycUrls: ['/api/v1/uploads/kyc/kyc_55555555-5555-4555-8555-555555555555.png'],
      productImageUrlLists: [
        [
          '/api/v1/uploads/product_33333333-3333-4333-8333-333333333333.webp',
          '/api/v1/uploads/product_44444444-4444-4444-8444-444444444444.jpg',
        ],
        [],
      ],
    });

    expect(referenced.has('logo_11111111-1111-4111-8111-111111111111.png')).toBe(true);
    expect(referenced.has('message_22222222-2222-4222-8222-222222222222.jpg')).toBe(true);
    expect(referenced.has('kyc_55555555-5555-4555-8555-555555555555.png')).toBe(true);
    expect(referenced.has('product_33333333-3333-4333-8333-333333333333.webp')).toBe(true);
    expect(referenced.has('product_99999999-9999-4999-8999-999999999999.jpg')).toBe(false);
  });

  it('restreint l’accès public aux seuls préfixes product_ et logo_', () => {
    expect(isPublicUploadFilename('product_11111111-1111-4111-8111-111111111111.jpg')).toBe(true);
    expect(isPublicUploadFilename('logo_11111111-1111-4111-8111-111111111111.png')).toBe(true);
    expect(isPublicUploadFilename('kyc_11111111-1111-4111-8111-111111111111.jpg')).toBe(false);
    expect(isPublicUploadFilename('message_11111111-1111-4111-8111-111111111111.jpg')).toBe(false);

    expect(normalizePrivateUploadUrl('/api/v1/uploads/kyc_11111111-1111-4111-8111-111111111111.jpg')).toBe(
      '/api/v1/uploads/kyc/kyc_11111111-1111-4111-8111-111111111111.jpg',
    );
    expect(normalizePrivateUploadUrl('/api/v1/uploads/message_11111111-1111-4111-8111-111111111111.jpg')).toBe(
      '/api/v1/uploads/messages/message_11111111-1111-4111-8111-111111111111.jpg',
    );

    const ctrl = new UploadsController({} as any, {} as any, {} as any);
    expect(() => ctrl.getImage('kyc_11111111-1111-4111-8111-111111111111.jpg', {} as any)).toThrow(
      ForbiddenException,
    );
    expect(() => ctrl.getImage('message_11111111-1111-4111-8111-111111111111.jpg', {} as any)).toThrow(
      ForbiddenException,
    );
  });

  it('contrôle l’accès KYC et pièces jointes messages selon rôle, partenaire et participant', async () => {
    const kycFile = 'kyc_11111111-1111-4111-8111-111111111111.jpg';
    const msgFile = 'message_22222222-2222-4222-8222-222222222222.png';

    const controlPrisma = {
      partner: {
        findFirst: jest.fn(async ({ where }: any) =>
          where.userId === 'partner-owner' ? { id: 'p-1' } : null,
        ),
      },
      message: {
        findFirst: jest.fn(async () => ({
          id: 'm-1',
          conversation: { merchantId: 'merch-1', shopId: 'shop-1', type: 'CLIENT_SHOP' },
        })),
      },
    };
    const redis = { get: jest.fn(async () => null) };
    const ctrl = new UploadsController(controlPrisma as any, {} as any, redis as any);

    const partnerOwner: AuthenticatedUser = {
      userId: 'partner-owner',
      sessionId: 's1',
      email: 'p@test.ml',
      fullName: 'Partenaire',
      role: 'PARTNER',
      merchantId: null,
      merchantStatus: null,
      totpEnabled: false,
      shopAccesses: [],
    };
    const otherPartner: AuthenticatedUser = { ...partnerOwner, userId: 'partner-other' };
    const adminUser: AuthenticatedUser = { ...partnerOwner, userId: 'admin-1', role: 'SUPER_ADMIN' };

    await expect(ctrl.assertCanAccessKycFile(kycFile, partnerOwner)).resolves.toBeUndefined();
    await expect(ctrl.assertCanAccessKycFile(kycFile, adminUser)).resolves.toBeUndefined();
    await expect(ctrl.assertCanAccessKycFile(kycFile, otherPartner)).rejects.toThrow(ForbiddenException);

    const shopAgent: AuthenticatedUser = {
      userId: 'agent-1',
      sessionId: 's2',
      email: 'a@test.ml',
      fullName: 'Agent',
      role: 'AGENT',
      merchantId: 'merch-1',
      merchantStatus: 'ACTIVE',
      totpEnabled: false,
      shopAccesses: [
        {
          shopId: 'shop-1',
          shopName: 'Shop 1',
          slug: 'shop-1',
          status: 'ACTIVE',
          dbStatus: 'READY',
          permissions: createDefaultAgentPermissions(),
          maxDiscountPercent: 0,
          maxExpenseAmountXof: 0,
        },
      ],
    };
    const otherAgent: AuthenticatedUser = {
      ...shopAgent,
      userId: 'agent-2',
      shopAccesses: [{ ...shopAgent.shopAccesses[0], shopId: 'shop-2' }],
    };

    await expect(ctrl.assertCanAccessMessageFile(msgFile, shopAgent)).resolves.toBeUndefined();
    await expect(ctrl.assertCanAccessMessageFile(msgFile, otherAgent)).rejects.toThrow(ForbiddenException);
  });
});
