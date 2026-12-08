import { collectReferencedUploadFilenames } from './uploads.module';

describe('Nettoyage médias multi-boutiques (collectReferencedUploadFilenames)', () => {
  it('protège les photos produits des boutiques dédiées en plus des logos et messages', () => {
    const referenced = collectReferencedUploadFilenames({
      shopLogos: ['/api/v1/uploads/logo_11111111-1111-4111-8111-111111111111.png', null],
      messageAttachments: ['/api/v1/uploads/message_22222222-2222-4222-8222-222222222222.jpg'],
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
    expect(referenced.has('product_33333333-3333-4333-8333-333333333333.webp')).toBe(true);
    expect(referenced.has('product_44444444-4444-4444-8444-444444444444.jpg')).toBe(true);
    expect(referenced.has('product_99999999-9999-4999-8999-999999999999.jpg')).toBe(false);
  });
});
