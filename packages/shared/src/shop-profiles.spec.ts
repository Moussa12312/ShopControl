import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CATEGORY_SELLING_MODE_SPECS,
  getAllowedSellingModesForShopTypes,
  getSuggestedCategoriesForShopTypes,
  getWholesaleConfigForShopType,
  normalizeBusinessProfile,
  normalizeCategorySellingMode,
  normalizeShopType,
  SHOP_TYPE_CATEGORY_TEMPLATES,
  SHOP_TYPE_DESCRIPTIONS,
  SHOP_TYPE_LABELS,
  SHOP_TYPE_PRESETS,
  SHOP_TYPE_SHORT_LABELS,
  SHOP_TYPES,
} from './index';

test('tous les secteurs SHOP_TYPES (dont les 5 nouveaux rayons) sont complets et valides', () => {
  for (const sector of ['TOYS', 'STATIONERY', 'HOME_DECOR', 'PHARMACY', 'AGRICULTURE'] as const) {
    assert.ok(SHOP_TYPES.includes(sector));
    assert.equal(normalizeShopType(sector), sector);
    assert.ok(SHOP_TYPE_LABELS[sector].length > 3);
    assert.ok(SHOP_TYPE_SHORT_LABELS[sector].length > 3);
    assert.ok(SHOP_TYPE_DESCRIPTIONS[sector].length > 10);
    assert.ok(SHOP_TYPE_PRESETS[sector]);
    assert.ok(SHOP_TYPE_CATEGORY_TEMPLATES[sector].length >= 4);
    assert.ok(getWholesaleConfigForShopType(sector).recommendedPackLabel.length > 0);
    assert.ok(getAllowedSellingModesForShopTypes(sector).length >= 2);
  }
});

test('les modes de vente et suggestions GENERAL couvrent Jouets, Papeterie, Maison, Parapharmacie et Agriculture', () => {
  assert.equal(normalizeCategorySellingMode(undefined, 'TOYS'), 'TOYS_GIFT');
  assert.equal(normalizeCategorySellingMode(undefined, 'STATIONERY'), 'STATIONERY_SUPPLY');
  assert.equal(normalizeCategorySellingMode(undefined, 'HOME_DECOR'), 'HOME_FURNITURE');
  assert.equal(normalizeCategorySellingMode(undefined, 'PHARMACY'), 'PHARMA_HEALTH_DLC');
  assert.equal(normalizeCategorySellingMode(undefined, 'AGRICULTURE'), 'AGRI_INPUT_BULK');

  assert.equal(normalizeCategorySellingMode(undefined, 'GENERAL', 'Jouets et Peluches'), 'TOYS_GIFT');
  assert.equal(normalizeCategorySellingMode(undefined, 'GENERAL', 'Cahiers et Papeterie'), 'STATIONERY_SUPPLY');
  assert.equal(normalizeCategorySellingMode(undefined, 'GENERAL', 'Meubles et Vaisselle'), 'HOME_FURNITURE');
  assert.equal(normalizeCategorySellingMode(undefined, 'GENERAL', 'Parapharmacie et Santé'), 'PHARMA_HEALTH_DLC');
  assert.equal(normalizeCategorySellingMode(undefined, 'GENERAL', 'Engrais et Semences'), 'AGRI_INPUT_BULK');

  assert.equal(CATEGORY_SELLING_MODE_SPECS.PHARMA_HEALTH_DLC.showExpiryDlc, true);
  assert.equal(CATEGORY_SELLING_MODE_SPECS.AGRI_INPUT_BULK.showAmountFractionalSale, true);
  assert.equal(CATEGORY_SELLING_MODE_SPECS.HOME_FURNITURE.showWarranty, true);

  const generalSuggested = getSuggestedCategoriesForShopTypes('GENERAL').map((c) => c.sellingMode);
  assert.ok(generalSuggested.includes('TOYS_GIFT'));
  assert.ok(generalSuggested.includes('STATIONERY_SUPPLY'));
  assert.ok(generalSuggested.includes('HOME_FURNITURE'));
  assert.ok(generalSuggested.includes('PHARMA_HEALTH_DLC'));
  assert.ok(generalSuggested.includes('AGRI_INPUT_BULK'));

  const pharmacyProfile = normalizeBusinessProfile('PHARMACY');
  assert.equal(pharmacyProfile.enableExpiryTracking, true);
  assert.equal(pharmacyProfile.allowDelivery, true);
});

test('la sélection multi-types fusionne capacités, gros, catégories et modes de vente', () => {
  const mixed = normalizeBusinessProfile('FASHION', {
    enabledShopTypes: ['FASHION', 'GROCERY'],
  });
  assert.deepEqual(mixed.enabledShopTypes, ['FASHION', 'GROCERY']);
  assert.equal(mixed.enableSizes, true);
  assert.equal(mixed.enableColors, true);
  assert.equal(mixed.enableBulkUnits, true);
  assert.equal(mixed.enableAmountSale, true);
  assert.equal(mixed.enableExpiryTracking, true);
  assert.equal(mixed.wholesaleRuleMode, 'PACK_AND_QTY');
  assert.equal(mixed.allowDelivery, true);

  const modes = getAllowedSellingModesForShopTypes(mixed.enabledShopTypes).map((m) => m.code);
  assert.ok(modes.includes('APPAREL_SIZE_COLOR'));
  assert.ok(modes.includes('WEIGHT_BULK'));
  assert.ok(modes.includes('PIECE_CARTON_DLC'));

  const categories = getSuggestedCategoriesForShopTypes(mixed.enabledShopTypes).map((c) => c.name);
  assert.ok(categories.includes('Vêtements & Habits'));
  assert.ok(categories.includes('Céréales, Sucre & Vrac au Poids'));
  assert.ok(categories.includes('Huiles & Liquides au Litre'));
});
