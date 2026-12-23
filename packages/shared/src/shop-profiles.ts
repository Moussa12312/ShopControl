import { z } from 'zod';

export const SHOP_TYPES = [
  'STREET_SHOP',
  'GROCERY',
  'FASHION',
  'COSMETICS',
  'HARDWARE',
  'ELECTRONICS',
  'AUTOMOTIVE',
  'TOYS',
  'STATIONERY',
  'HOME_DECOR',
  'PHARMACY',
  'AGRICULTURE',
  'GENERAL',
] as const;
export type ShopType = (typeof SHOP_TYPES)[number];

export const STOREFRONT_LAYOUTS = ['GALLERY', 'QUICK_LIST', 'TECH_SPEC'] as const;
export type StorefrontLayout = (typeof STOREFRONT_LAYOUTS)[number];

export const SHOP_TYPE_LABELS: Record<ShopType, string> = {
  STREET_SHOP: 'Boutique de rue (Détail & Retrait en boutique)',
  GROCERY: 'Alimentation générale & Supérette (Retrait & Livraison)',
  FASHION: 'Mode, Vêtements, Chaussures & Accessoires',
  COSMETICS: 'Cosmétique, Beauté, Hygiène & Parfumerie',
  HARDWARE: 'Quincaillerie, Matériaux BTP & Outillage',
  ELECTRONICS: 'Électronique, Téléphonie, Info & Électroménager',
  AUTOMOTIVE: 'Véhicules, Motos, Pièces Auto & Lubrifiants',
  TOYS: 'Jouets, Jeux, Puériculture & Cadeaux',
  STATIONERY: 'Librairie, Papeterie & Fournitures scolaires',
  HOME_DECOR: 'Maison, Ameublement, Vaisselle & Décoration',
  PHARMACY: 'Parapharmacie, Santé & Dépôt médical',
  AGRICULTURE: 'Agriculture, Élevage & Intrants',
  GENERAL: 'Commerce général / Multi-rayons',
};

export const SHOP_TYPE_SHORT_LABELS: Record<ShopType, string> = {
  STREET_SHOP: 'Boutique de rue (Retrait)',
  GROCERY: 'Alimentation & Supérette',
  FASHION: 'Mode & Vêtements',
  COSMETICS: 'Cosmétique & Hygiène',
  HARDWARE: 'Quincaillerie & BTP',
  ELECTRONICS: 'Électronique & Téléphonie',
  AUTOMOTIVE: 'Auto, Moto & Pièces',
  TOYS: 'Jouets & Cadeaux',
  STATIONERY: 'Librairie & Papeterie',
  HOME_DECOR: 'Maison & Déco',
  PHARMACY: 'Parapharmacie & Santé',
  AGRICULTURE: 'Agriculture & Élevage',
  GENERAL: 'Multi-rayons',
};

export const SHOP_TYPE_DESCRIPTIONS: Record<ShopType, string> = {
  STREET_SHOP:
    'Vente au comptoir & vitrine QR en retrait sur place uniquement : sucre/riz au kg & au montant (ex: 100 F, 250 F), huile au litre, boîtes/sachets.',
  GROCERY:
    'Alimentation & supérette avec retrait en boutique ET livraison à domicile (quartiers & tarifs) : produits frais, DLC, packs/cartons & codes-barres.',
  FASHION:
    'Habits (tailles XS-3XL), chaussures (pointures 36-46), tissus/bazin au mètre, montres, lunettes, casquettes & sacs.',
  COSMETICS:
    'Pommades, laits, crèmes & shampoings (ml/g + DLC), parfums, maquillage/mèches (teintes & longueurs), brosses à dents & savons (pièce / douzaine).',
  HARDWARE:
    'Matériaux (ciment/fer/carreaux en sac/tonne/barre/m²), câbles & tuyaux à la coupe au mètre, visserie/clous au kg ou boîte, outillage & machines.',
  ELECTRONICS:
    'Téléphones, tablettes & ordinateurs (Marque, Modèle/Go, IMEI obligatoire & Garantie), TV/électroménager/solaire & accessoires tech.',
  AUTOMOTIVE:
    'Voitures, motos & tricycles (Marque, Modèle/Année, N° Châssis VIN & Garantie), pièces détachées, pneus, batteries & huiles moteur.',
  TOYS:
    'Jouets enfants, peluches, jeux éducatifs, puériculture/layettes, consoles & articles de fête (pièce, coffret, douzaine/carton, âge conseillé).',
  STATIONERY:
    'Cahiers, stylos, livres scolaires, rames de papier, cartables & fournitures de bureau (pièce, boîte, douzaine & carton).',
  HOME_DECOR:
    'Meubles, matelas, vaisselle/marmites, rideaux au mètre, tapis & décoration (multi-photos, dimensions, couleurs & garantie).',
  PHARMACY:
    'Parapharmacie, compléments, premiers secours, matériel médical & herboristerie avec suivi des lots et dates de péremption (DLC FEFO).',
  AGRICULTURE:
    'Engrais (sac 50 kg / kg), semences, aliments bétail/volaille, produits phytosanitaires (DLC), arrosage & outillage agricole.',
  GENERAL:
    'Débloque toutes les familles de catégories pour les boutiques multi-activités.',
};

export const STOREFRONT_LAYOUT_LABELS: Record<StorefrontLayout, string> = {
  GALLERY: 'Galerie Lookbook (cartes visuelles)',
  QUICK_LIST: 'Épicerie Express (liste rapide - / +)',
  TECH_SPEC: 'Catalogue Technique (marque & garantie)',
};

// ============================================================================
// MODES DE VENTE PAR CATÉGORIE (Pilote 100 % la boîte « Nouveau produit »)
// ============================================================================

export const CATEGORY_SELLING_MODES = [
  'WEIGHT_BULK',
  'VOLUME_BULK',
  'PIECE_CARTON_DLC',
  'PIECE_CARTON',
  'COSMETIC_CARE',
  'COSMETIC_SHADE',
  'APPAREL_SIZE_COLOR',
  'FOOTWEAR_SHOE_COLOR',
  'FABRIC_METER_COLOR',
  'FASHION_ACCESSORY',
  'HARDWARE_MATERIAL',
  'HARDWARE_CUT_METER',
  'TECH_SERIAL_WARRANTY',
  'VEHICLE_VIN_WARRANTY',
  'AUTO_PART',
  'TOYS_GIFT',
  'STATIONERY_SUPPLY',
  'HOME_FURNITURE',
  'PHARMA_HEALTH_DLC',
  'AGRI_INPUT_BULK',
  'STANDARD_PIECE',
] as const;

export type CategorySellingMode = (typeof CATEGORY_SELLING_MODES)[number];

export interface CategorySellingModeSpec {
  code: CategorySellingMode;
  label: string;
  shortLabel: string;
  description: string;
  shopTypes: ShopType[];
  defaultUnit: string;
  suggestedUnits: string[];
  defaultBulkUnitLabel: string | null;
  // Champs affichés dans la boîte « Nouveau produit » (Zéro mélange)
  multiPhotos: boolean;
  sizeMode: 'NONE' | 'CLOTHING' | 'SHOES' | 'CUSTOM';
  showColors: boolean;
  showBrand: boolean;
  showModel: boolean;
  modelLabel?: string;
  modelPlaceholder?: string;
  showVolumeDimension: boolean;
  volumeLabelTitle?: string;
  volumePlaceholder?: string;
  showBulkPackaging: boolean;
  showAmountFractionalSale: boolean;
  defaultAllowFractionalSale: boolean;
  showExpiryDlc: boolean;
  showWarranty: boolean;
  showSerialNumber: boolean;
  serialRequiredByDefault: boolean;
  serialLabel?: string;
  showPosFavoriteToggle: boolean;
}

export const CATEGORY_SELLING_MODE_SPECS: Record<CategorySellingMode, CategorySellingModeSpec> = {
  WEIGHT_BULK: {
    code: 'WEIGHT_BULK',
    label: 'Vente au Poids (kg / g) + Sac (Gros) + Vente au montant (ex: 250 F)',
    shortLabel: 'Au Poids (kg) · Sac · Montant',
    description: 'Sucre, riz, farine, mil, sel, haricot, arachide… Vendu au kg, en sac ou au montant libre.',
    shopTypes: ['STREET_SHOP', 'GROCERY', 'GENERAL'],
    defaultUnit: 'kg',
    suggestedUnits: ['kg', 'g', 'sachet', 'pot'],
    defaultBulkUnitLabel: 'sac',
    multiPhotos: false,
    sizeMode: 'NONE',
    showColors: false,
    showBrand: false,
    showModel: false,
    showVolumeDimension: false,
    showBulkPackaging: true,
    showAmountFractionalSale: true,
    defaultAllowFractionalSale: true,
    showExpiryDlc: false,
    showWarranty: false,
    showSerialNumber: false,
    serialRequiredByDefault: false,
    showPosFavoriteToggle: true,
  },
  VOLUME_BULK: {
    code: 'VOLUME_BULK',
    label: 'Vente au Litre (L / bouteille) + Bidon (Gros) + Vente au montant',
    shortLabel: 'Au Litre (L) · Bidon · Montant',
    description: 'Huile alimentaire, lait liquide, miel, vinaigre… Vendu au litre, en bidon ou au montant libre.',
    shopTypes: ['STREET_SHOP', 'GROCERY', 'GENERAL'],
    defaultUnit: 'L',
    suggestedUnits: ['L', 'bouteille', 'sachet', 'cl'],
    defaultBulkUnitLabel: 'bidon',
    multiPhotos: false,
    sizeMode: 'NONE',
    showColors: false,
    showBrand: false,
    showModel: false,
    showVolumeDimension: false,
    showBulkPackaging: true,
    showAmountFractionalSale: true,
    defaultAllowFractionalSale: true,
    showExpiryDlc: true,
    showWarranty: false,
    showSerialNumber: false,
    serialRequiredByDefault: false,
    showPosFavoriteToggle: true,
  },
  PIECE_CARTON_DLC: {
    code: 'PIECE_CARTON_DLC',
    label: 'À la Boîte / Sachet / Bouteille + Carton/Pack (Gros) + Péremption (DLC)',
    shortLabel: 'Boîte/Bouteille · Carton · DLC',
    description: 'Lait en boîte, sardines, pâtes, tomate, cubes, biscuits, eau, jus, sodas, yaourts, œufs.',
    shopTypes: ['STREET_SHOP', 'GROCERY', 'GENERAL'],
    defaultUnit: 'boîte',
    suggestedUnits: ['boîte', 'sachet', 'bouteille', 'paquet', 'pot', 'pièce', 'alvéole'],
    defaultBulkUnitLabel: 'carton',
    multiPhotos: false,
    sizeMode: 'NONE',
    showColors: false,
    showBrand: false,
    showModel: false,
    showVolumeDimension: false,
    showBulkPackaging: true,
    showAmountFractionalSale: false,
    defaultAllowFractionalSale: false,
    showExpiryDlc: true,
    showWarranty: false,
    showSerialNumber: false,
    serialRequiredByDefault: false,
    showPosFavoriteToggle: true,
  },
  PIECE_CARTON: {
    code: 'PIECE_CARTON',
    label: 'À la Pièce / Paquet + Douzaine / Carton (Gros)',
    shortLabel: 'Pièce / Paquet · Douzaine / Carton',
    description: 'Brosses à dents, savons, lessive OMO, javel, piles, visserie, articles de fête, fournitures.',
    shopTypes: ['STREET_SHOP', 'GROCERY', 'COSMETICS', 'HARDWARE', 'TOYS', 'STATIONERY', 'HOME_DECOR', 'GENERAL'],
    defaultUnit: 'pièce',
    suggestedUnits: ['pièce', 'paquet', 'sachet', 'boîte', 'kg'],
    defaultBulkUnitLabel: 'douzaine',
    multiPhotos: false,
    sizeMode: 'NONE',
    showColors: false,
    showBrand: true,
    showModel: false,
    showVolumeDimension: false,
    showBulkPackaging: true,
    showAmountFractionalSale: false,
    defaultAllowFractionalSale: false,
    showExpiryDlc: false,
    showWarranty: false,
    showSerialNumber: false,
    serialRequiredByDefault: false,
    showPosFavoriteToggle: true,
  },
  COSMETIC_CARE: {
    code: 'COSMETIC_CARE',
    label: 'Flacon / Pot / Tube avec Marque, Contenance (ml / g), DLC & Douzaine',
    shortLabel: 'Flacon/Pot · ml/g · DLC · Douzaine',
    description: 'Pommades, laits corporels, crèmes visage, huiles, shampoings, parfums, déodorants.',
    shopTypes: ['COSMETICS', 'GENERAL'],
    defaultUnit: 'flacon',
    suggestedUnits: ['flacon', 'pot', 'tube', 'boîte', 'pièce'],
    defaultBulkUnitLabel: 'douzaine',
    multiPhotos: true,
    sizeMode: 'NONE',
    showColors: false,
    showBrand: true,
    showModel: false,
    showVolumeDimension: true,
    volumeLabelTitle: 'Contenance / Format (ml, g, cl)',
    volumePlaceholder: 'Ex. 250 ml, 500 g, 100 ml…',
    showBulkPackaging: true,
    showAmountFractionalSale: false,
    defaultAllowFractionalSale: false,
    showExpiryDlc: true,
    showWarranty: false,
    showSerialNumber: false,
    serialRequiredByDefault: false,
    showPosFavoriteToggle: false,
  },
  COSMETIC_SHADE: {
    code: 'COSMETIC_SHADE',
    label: 'Maquillage, Mèches & Perruques (Marque, Teintes/Couleurs & Longueur)',
    shortLabel: 'Pièce · Teintes/Couleurs · Longueur',
    description: 'Rouge à lèvres, fond de teint, vernis, mèches, perruques, tissages.',
    shopTypes: ['COSMETICS', 'FASHION', 'GENERAL'],
    defaultUnit: 'pièce',
    suggestedUnits: ['pièce', 'paquet', 'boîte'],
    defaultBulkUnitLabel: 'douzaine',
    multiPhotos: true,
    sizeMode: 'CUSTOM',
    showColors: true,
    showBrand: true,
    showModel: false,
    showVolumeDimension: false,
    showBulkPackaging: true,
    showAmountFractionalSale: false,
    defaultAllowFractionalSale: false,
    showExpiryDlc: false,
    showWarranty: false,
    showSerialNumber: false,
    serialRequiredByDefault: false,
    showPosFavoriteToggle: false,
  },
  APPAREL_SIZE_COLOR: {
    code: 'APPAREL_SIZE_COLOR',
    label: 'Vêtements & Habits (Pièce, Tailles XS à 3XL, Couleurs & Galerie photos)',
    shortLabel: 'Pièce · Tailles XS-3XL · Couleurs',
    description: 'Chemises, pantalons, robes, boubous, costumes, t-shirts, vestes, habits enfants.',
    shopTypes: ['FASHION', 'GENERAL'],
    defaultUnit: 'pièce',
    suggestedUnits: ['pièce', 'ensemble'],
    defaultBulkUnitLabel: null,
    multiPhotos: true,
    sizeMode: 'CLOTHING',
    showColors: true,
    showBrand: true,
    showModel: false,
    showVolumeDimension: false,
    showBulkPackaging: false,
    showAmountFractionalSale: false,
    defaultAllowFractionalSale: false,
    showExpiryDlc: false,
    showWarranty: false,
    showSerialNumber: false,
    serialRequiredByDefault: false,
    showPosFavoriteToggle: false,
  },
  FOOTWEAR_SHOE_COLOR: {
    code: 'FOOTWEAR_SHOE_COLOR',
    label: 'Chaussures (Paire, Pointures 36 à 46, Couleurs & Galerie photos)',
    shortLabel: 'Paire · Pointures 36-46 · Couleurs',
    description: 'Baskets, souliers, sandales, talons, mocassins, babouches, bottes.',
    shopTypes: ['FASHION', 'GENERAL'],
    defaultUnit: 'paire',
    suggestedUnits: ['paire'],
    defaultBulkUnitLabel: null,
    multiPhotos: true,
    sizeMode: 'SHOES',
    showColors: true,
    showBrand: true,
    showModel: false,
    showVolumeDimension: false,
    showBulkPackaging: false,
    showAmountFractionalSale: false,
    defaultAllowFractionalSale: false,
    showExpiryDlc: false,
    showWarranty: false,
    showSerialNumber: false,
    serialRequiredByDefault: false,
    showPosFavoriteToggle: false,
  },
  FABRIC_METER_COLOR: {
    code: 'FABRIC_METER_COLOR',
    label: 'Tissus, Bazin & Pagnes (Au Mètre ou Complet + Couleurs)',
    shortLabel: 'Mètre / Complet · Couleurs',
    description: 'Bazin riche, wax, pagnes, rideaux & tissus d’ameublement au mètre ou en coupon.',
    shopTypes: ['FASHION', 'HOME_DECOR', 'GENERAL'],
    defaultUnit: 'mètre',
    suggestedUnits: ['mètre', 'complet', 'yard'],
    defaultBulkUnitLabel: 'rouleau',
    multiPhotos: true,
    sizeMode: 'NONE',
    showColors: true,
    showBrand: true,
    showModel: false,
    showVolumeDimension: true,
    volumeLabelTitle: 'Coupe / Longueur du complet',
    volumePlaceholder: 'Ex. 3 yards, 5 mètres, 10 mètres…',
    showBulkPackaging: false,
    showAmountFractionalSale: false,
    defaultAllowFractionalSale: false,
    showExpiryDlc: false,
    showWarranty: false,
    showSerialNumber: false,
    serialRequiredByDefault: false,
    showPosFavoriteToggle: false,
  },
  FASHION_ACCESSORY: {
    code: 'FASHION_ACCESSORY',
    label: 'Accessoires Mode (Pièce, Marque & Couleurs — sans tailles)',
    shortLabel: 'Pièce · Marque · Couleurs',
    description: 'Montres, lunettes, casquettes, chapeaux, sacs à main, cartables, ceintures, bijoux, portefeuilles.',
    shopTypes: ['FASHION', 'ELECTRONICS', 'STATIONERY', 'TOYS', 'GENERAL'],
    defaultUnit: 'pièce',
    suggestedUnits: ['pièce', 'paire', 'coffret'],
    defaultBulkUnitLabel: null,
    multiPhotos: true,
    sizeMode: 'NONE',
    showColors: true,
    showBrand: true,
    showModel: true,
    modelLabel: 'Modèle / Collection',
    modelPlaceholder: 'Ex. Chronograph, Aviator…',
    showVolumeDimension: false,
    showBulkPackaging: false,
    showAmountFractionalSale: false,
    defaultAllowFractionalSale: false,
    showExpiryDlc: false,
    showWarranty: false,
    showSerialNumber: false,
    serialRequiredByDefault: false,
    showPosFavoriteToggle: false,
  },
  HARDWARE_MATERIAL: {
    code: 'HARDWARE_MATERIAL',
    label: 'Matériaux BTP (Sac / Barre / Pot / m² + Tonne / Botte / Carton + Calibre)',
    shortLabel: 'Sac/Barre/m² · Tonne/Botte · Calibre',
    description: 'Ciment, fer à béton, tôles, carreaux, peinture, plâtre, briques, matériel d’irrigation.',
    shopTypes: ['HARDWARE', 'AGRICULTURE', 'GENERAL'],
    defaultUnit: 'sac',
    suggestedUnits: ['sac', 'barre', 'pot', 'm²', 'feuille', 'pièce'],
    defaultBulkUnitLabel: 'tonne',
    multiPhotos: false,
    sizeMode: 'NONE',
    showColors: false,
    showBrand: true,
    showModel: false,
    showVolumeDimension: true,
    volumeLabelTitle: 'Dimension / Calibre / Poids',
    volumePlaceholder: 'Ex. Fer Ø12, Sac 50 kg, Seau 25 L, 60×60 cm…',
    showBulkPackaging: true,
    showAmountFractionalSale: false,
    defaultAllowFractionalSale: false,
    showExpiryDlc: false,
    showWarranty: false,
    showSerialNumber: false,
    serialRequiredByDefault: false,
    showPosFavoriteToggle: true,
  },
  HARDWARE_CUT_METER: {
    code: 'HARDWARE_CUT_METER',
    label: 'Câbles, Tuyaux & Grillages (Au Mètre / Coupe + Rouleau / Barre)',
    shortLabel: 'Au Mètre · Rouleau/Barre · Coupe',
    description: 'Câbles électriques, tuyaux PVC/PPR, cordes, grillages vendus au mètre ou en rouleau.',
    shopTypes: ['HARDWARE', 'GENERAL'],
    defaultUnit: 'mètre',
    suggestedUnits: ['mètre', 'barre', 'rouleau'],
    defaultBulkUnitLabel: 'rouleau',
    multiPhotos: false,
    sizeMode: 'NONE',
    showColors: false,
    showBrand: true,
    showModel: false,
    showVolumeDimension: true,
    volumeLabelTitle: 'Section / Diamètre',
    volumePlaceholder: 'Ex. 2×2.5 mm², PVC Ø110…',
    showBulkPackaging: true,
    showAmountFractionalSale: true,
    defaultAllowFractionalSale: true,
    showExpiryDlc: false,
    showWarranty: false,
    showSerialNumber: false,
    serialRequiredByDefault: false,
    showPosFavoriteToggle: false,
  },
  TECH_SERIAL_WARRANTY: {
    code: 'TECH_SERIAL_WARRANTY',
    label: 'Appareils Tech, Électroménager & Machines (Marque, Modèle, Garantie & IMEI/Série)',
    shortLabel: 'Pièce · Marque/Modèle · Garantie & IMEI',
    description: 'Téléphones, ordinateurs, tablettes, consoles, TV, frigos, clims, panneaux solaires, perceuses.',
    shopTypes: ['ELECTRONICS', 'HARDWARE', 'TOYS', 'GENERAL'],
    defaultUnit: 'pièce',
    suggestedUnits: ['pièce', 'kit'],
    defaultBulkUnitLabel: null,
    multiPhotos: true,
    sizeMode: 'NONE',
    showColors: true,
    showBrand: true,
    showModel: true,
    modelLabel: 'Modèle / Capacité / Puissance',
    modelPlaceholder: 'Ex. Galaxy A55 256Go, Core i7 16Go, 55 pouces, 200W…',
    showVolumeDimension: false,
    showBulkPackaging: false,
    showAmountFractionalSale: false,
    defaultAllowFractionalSale: false,
    showExpiryDlc: false,
    showWarranty: true,
    showSerialNumber: true,
    serialRequiredByDefault: true,
    serialLabel: 'Exiger la saisie du N° de série / IMEI lors de la vente POS',
    showPosFavoriteToggle: false,
  },
  VEHICLE_VIN_WARRANTY: {
    code: 'VEHICLE_VIN_WARRANTY',
    label: 'Véhicules, Motos & Engins (Marque, Modèle/Année, Couleur, N° Châssis VIN & Garantie)',
    shortLabel: 'Unité · Marque/Année · N° Châssis VIN',
    description: 'Voitures, 4×4, motos, tricycles (Kata-kata), groupes électrogènes, tracteurs.',
    shopTypes: ['AUTOMOTIVE', 'GENERAL'],
    defaultUnit: 'unité',
    suggestedUnits: ['unité'],
    defaultBulkUnitLabel: null,
    multiPhotos: true,
    sizeMode: 'NONE',
    showColors: true,
    showBrand: true,
    showModel: true,
    modelLabel: 'Modèle / Année / Motorisation',
    modelPlaceholder: 'Ex. Corolla 2022 Essence, Djakarta 125cc…',
    showVolumeDimension: true,
    volumeLabelTitle: 'État / Kilométrage / Cylindrée',
    volumePlaceholder: 'Ex. Neuf 0 km, Occasion 45 000 km…',
    showBulkPackaging: false,
    showAmountFractionalSale: false,
    defaultAllowFractionalSale: false,
    showExpiryDlc: false,
    showWarranty: true,
    showSerialNumber: true,
    serialRequiredByDefault: true,
    serialLabel: 'Exiger la saisie du N° de Châssis (VIN) / N° Moteur à la vente',
    showPosFavoriteToggle: false,
  },
  AUTO_PART: {
    code: 'AUTO_PART',
    label: 'Pièces Auto/Moto, Pneus, Batteries & Lubrifiants (Compatibilité, Format & Garantie)',
    shortLabel: 'Pièce/Bidon · Compatibilité · Garantie',
    description: 'Pneus, batteries, filtres, freins, bougies, huiles moteur (1L, 4L, 5L, carton).',
    shopTypes: ['AUTOMOTIVE', 'GENERAL'],
    defaultUnit: 'pièce',
    suggestedUnits: ['pièce', 'paire', 'bidon', 'L'],
    defaultBulkUnitLabel: 'carton',
    multiPhotos: true,
    sizeMode: 'NONE',
    showColors: false,
    showBrand: true,
    showModel: true,
    modelLabel: 'Véhicule(s) compatible(s) / Référence constructeur',
    modelPlaceholder: 'Ex. Toyota Hilux / Prado, 205/55 R16, 12V 70Ah…',
    showVolumeDimension: true,
    volumeLabelTitle: 'Viscosité / Dimensions / Contenance',
    volumePlaceholder: 'Ex. 5W30 - Bidon 4L, 195/65 R15…',
    showBulkPackaging: true,
    showAmountFractionalSale: false,
    defaultAllowFractionalSale: false,
    showExpiryDlc: false,
    showWarranty: true,
    showSerialNumber: false,
    serialRequiredByDefault: false,
    showPosFavoriteToggle: false,
  },
  TOYS_GIFT: {
    code: 'TOYS_GIFT',
    label: 'Jouets, Peluches, Puériculture & Cadeaux (Couleurs, Âge conseillé & Carton/Douzaine)',
    shortLabel: 'Pièce / Coffret · Âge · Carton',
    description: 'Jouets enfants, peluches, jeux éducatifs, layettes, biberons, articles de fête.',
    shopTypes: ['TOYS', 'GENERAL'],
    defaultUnit: 'pièce',
    suggestedUnits: ['pièce', 'boîte', 'coffret', 'paquet'],
    defaultBulkUnitLabel: 'carton',
    multiPhotos: true,
    sizeMode: 'NONE',
    showColors: true,
    showBrand: true,
    showModel: false,
    showVolumeDimension: true,
    volumeLabelTitle: 'Âge conseillé / Dimensions',
    volumePlaceholder: 'Ex. 3+ ans · 30 cm, 0-12 mois…',
    showBulkPackaging: true,
    showAmountFractionalSale: false,
    defaultAllowFractionalSale: false,
    showExpiryDlc: false,
    showWarranty: false,
    showSerialNumber: false,
    serialRequiredByDefault: false,
    showPosFavoriteToggle: true,
  },
  STATIONERY_SUPPLY: {
    code: 'STATIONERY_SUPPLY',
    label: 'Librairie, Papeterie & Fournitures (Unité / Paquet + Boîte / Carton + Niveau)',
    shortLabel: 'Pièce / Paquet · Carton · Niveau',
    description: 'Cahiers, livres scolaires, stylos, crayons, rames de papier, fournitures de bureau.',
    shopTypes: ['STATIONERY', 'GENERAL'],
    defaultUnit: 'pièce',
    suggestedUnits: ['pièce', 'cahier', 'livre', 'boîte', 'paquet', 'rame'],
    defaultBulkUnitLabel: 'carton',
    multiPhotos: false,
    sizeMode: 'NONE',
    showColors: true,
    showBrand: true,
    showModel: true,
    modelLabel: 'Niveau / Format / Référence',
    modelPlaceholder: 'Ex. 200 pages A4, Terminale S, Bleu 0.7mm…',
    showVolumeDimension: false,
    showBulkPackaging: true,
    showAmountFractionalSale: false,
    defaultAllowFractionalSale: false,
    showExpiryDlc: false,
    showWarranty: false,
    showSerialNumber: false,
    serialRequiredByDefault: false,
    showPosFavoriteToggle: true,
  },
  HOME_FURNITURE: {
    code: 'HOME_FURNITURE',
    label: 'Maison, Meubles, Matelas, Vaisselle & Déco (Dimensions, Couleurs, Garantie & Carton)',
    shortLabel: 'Pièce / Ensemble · Dimensions · Garantie',
    description: 'Meubles, salons, lits, matelas, marmites, assiettes, verres, luminaires & décoration.',
    shopTypes: ['HOME_DECOR', 'GENERAL'],
    defaultUnit: 'pièce',
    suggestedUnits: ['pièce', 'ensemble', 'paire', 'boîte', 'rouleau'],
    defaultBulkUnitLabel: 'carton',
    multiPhotos: true,
    sizeMode: 'NONE',
    showColors: true,
    showBrand: true,
    showModel: true,
    modelLabel: 'Matière / Gamme',
    modelPlaceholder: 'Ex. Bois massif, Inox, Velours, 2 places…',
    showVolumeDimension: true,
    volumeLabelTitle: 'Dimensions / Capacité',
    volumePlaceholder: 'Ex. 190×140 cm, 6 places, 5 Litres…',
    showBulkPackaging: true,
    showAmountFractionalSale: false,
    defaultAllowFractionalSale: false,
    showExpiryDlc: false,
    showWarranty: true,
    showSerialNumber: false,
    serialRequiredByDefault: false,
    showPosFavoriteToggle: false,
  },
  PHARMA_HEALTH_DLC: {
    code: 'PHARMA_HEALTH_DLC',
    label: 'Parapharmacie & Santé (Boîte / Plaquette / Flacon + Dosage + Péremption DLC FEFO)',
    shortLabel: 'Boîte/Plaquette · Dosage · DLC FEFO',
    description: 'Parapharmacie, vitamines, sirops, pansements, matériel médical & herboristerie.',
    shopTypes: ['PHARMACY', 'GENERAL'],
    defaultUnit: 'boîte',
    suggestedUnits: ['boîte', 'plaquette', 'flacon', 'tube', 'sachet', 'pièce'],
    defaultBulkUnitLabel: 'carton',
    multiPhotos: false,
    sizeMode: 'NONE',
    showColors: false,
    showBrand: true,
    showModel: true,
    modelLabel: 'Forme / Usage / Principe actif',
    modelPlaceholder: 'Ex. Comprimés, Sirop, Crème dermique, Thermomètre…',
    showVolumeDimension: true,
    volumeLabelTitle: 'Dosage / Contenance',
    volumePlaceholder: 'Ex. 500 mg, 100 ml, boîte de 20…',
    showBulkPackaging: true,
    showAmountFractionalSale: false,
    defaultAllowFractionalSale: false,
    showExpiryDlc: true,
    showWarranty: false,
    showSerialNumber: false,
    serialRequiredByDefault: false,
    showPosFavoriteToggle: true,
  },
  AGRI_INPUT_BULK: {
    code: 'AGRI_INPUT_BULK',
    label: 'Agriculture & Élevage (Sac / kg / Litre + Vente au montant + Péremption DLC)',
    shortLabel: 'Sac / kg / L · Montant · DLC',
    description: 'Engrais, semences, aliments bétail/volaille, produits phytosanitaires & vétérinaires.',
    shopTypes: ['AGRICULTURE', 'GENERAL'],
    defaultUnit: 'sac',
    suggestedUnits: ['sac', 'kg', 'L', 'bidon', 'sachet', 'pièce'],
    defaultBulkUnitLabel: 'tonne',
    multiPhotos: false,
    sizeMode: 'NONE',
    showColors: false,
    showBrand: true,
    showModel: false,
    showVolumeDimension: true,
    volumeLabelTitle: 'Format / Poids / Composition',
    volumePlaceholder: 'Ex. Sac 50 kg, NPK 15-15-15, Bidon 1L…',
    showBulkPackaging: true,
    showAmountFractionalSale: true,
    defaultAllowFractionalSale: true,
    showExpiryDlc: true,
    showWarranty: false,
    showSerialNumber: false,
    serialRequiredByDefault: false,
    showPosFavoriteToggle: true,
  },
  STANDARD_PIECE: {
    code: 'STANDARD_PIECE',
    label: 'Article standard à la pièce (Photo, Nom, Description, Prix & Stock)',
    shortLabel: 'Standard à la pièce',
    description: 'Articles courants vendus simplement à l’unité ou par pièce.',
    shopTypes: [
      'STREET_SHOP',
      'FASHION',
      'GROCERY',
      'COSMETICS',
      'HARDWARE',
      'ELECTRONICS',
      'AUTOMOTIVE',
      'TOYS',
      'STATIONERY',
      'HOME_DECOR',
      'PHARMACY',
      'AGRICULTURE',
      'GENERAL',
    ],
    defaultUnit: 'pièce',
    suggestedUnits: ['pièce', 'unité', 'paquet', 'boîte'],
    defaultBulkUnitLabel: null,
    multiPhotos: false,
    sizeMode: 'NONE',
    showColors: false,
    showBrand: true,
    showModel: false,
    showVolumeDimension: false,
    showBulkPackaging: false,
    showAmountFractionalSale: false,
    defaultAllowFractionalSale: false,
    showExpiryDlc: false,
    showWarranty: false,
    showSerialNumber: false,
    serialRequiredByDefault: false,
    showPosFavoriteToggle: false,
  },
};

export interface SuggestedCategoryTemplate {
  name: string;
  sellingMode: CategorySellingMode;
  description: string;
}

export const SHOP_TYPE_CATEGORY_TEMPLATES: Record<ShopType, SuggestedCategoryTemplate[]> = {
  STREET_SHOP: [
    {
      name: 'Céréales, Sucre & Vrac au Poids',
      sellingMode: 'WEIGHT_BULK',
      description: 'Sucre, riz, farine, mil, sel, haricot (au kg, sac ou montant libre ex: 100 F, 250 F)',
    },
    {
      name: 'Huiles & Liquides au Litre',
      sellingMode: 'VOLUME_BULK',
      description: 'Huile, lait liquide, miel, vinaigre (au litre, bouteille, bidon ou montant)',
    },
    {
      name: 'Lait, Conserves & Épicerie',
      sellingMode: 'PIECE_CARTON_DLC',
      description: 'Lait en boîte/sachet, sardines, pâtes, tomate, cubes Maggi, thé, biscuits',
    },
    {
      name: 'Boissons, Eau & Produits frais',
      sellingMode: 'PIECE_CARTON_DLC',
      description: 'Eau, jus, sodas, yaourts, œufs, beurre (unité, pack, casier ou alvéole)',
    },
    {
      name: 'Hygiène & Entretien maison',
      sellingMode: 'PIECE_CARTON',
      description: 'Brosse à dents, savon, OMO, eau de Javel, piles, papier toilette (pièce / douzaine)',
    },
  ],
  GROCERY: [
    {
      name: 'Céréales, Sucre & Vrac au Poids',
      sellingMode: 'WEIGHT_BULK',
      description: 'Sucre, riz, farine, mil, sel, haricot (au kg, sac ou montant libre ex: 250 F)',
    },
    {
      name: 'Huiles & Liquides au Litre',
      sellingMode: 'VOLUME_BULK',
      description: 'Huile, lait liquide, miel, vinaigre (au litre, bouteille, bidon ou montant)',
    },
    {
      name: 'Lait, Conserves & Épicerie',
      sellingMode: 'PIECE_CARTON_DLC',
      description: 'Lait en boîte/sachet, sardines, pâtes, tomate, cubes Maggi, thé, biscuits',
    },
    {
      name: 'Boissons, Eau & Produits frais',
      sellingMode: 'PIECE_CARTON_DLC',
      description: 'Eau, jus, sodas, yaourts, œufs, beurre (unité, pack, casier ou alvéole)',
    },
    {
      name: 'Hygiène & Entretien maison',
      sellingMode: 'PIECE_CARTON',
      description: 'Brosse à dents, savon, OMO, eau de Javel, piles, papier toilette (pièce / douzaine)',
    },
  ],
  COSMETICS: [
    {
      name: 'Pommades, Laits, Crèmes & Shampoings',
      sellingMode: 'COSMETIC_CARE',
      description: 'Soins corps, visage et cheveux (pot/flacon/tube, contenance ml/g, DLC & douzaine)',
    },
    {
      name: 'Parfums & Déodorants',
      sellingMode: 'COSMETIC_CARE',
      description: 'Parfums, eaux de toilette, déodorants, encens (flacon ml & douzaine)',
    },
    {
      name: 'Maquillage, Mèches & Perruques',
      sellingMode: 'COSMETIC_SHADE',
      description: 'Rouge à lèvres, vernis, fond de teint, mèches & perruques (teintes & longueurs)',
    },
    {
      name: 'Hygiène & Accessoires Beauté',
      sellingMode: 'PIECE_CARTON',
      description: 'Brosses à dents, dentifrice, savons de toilette, couches, cotons (pièce / douzaine)',
    },
  ],
  FASHION: [
    {
      name: 'Vêtements & Habits',
      sellingMode: 'APPAREL_SIZE_COLOR',
      description: 'Chemises, pantalons, robes, boubous, costumes, t-shirts (Tailles XS-3XL & Couleurs)',
    },
    {
      name: 'Chaussures & Sandales',
      sellingMode: 'FOOTWEAR_SHOE_COLOR',
      description: 'Baskets, souliers, sandales, talons, babouches (Pointures 36-46 & Couleurs)',
    },
    {
      name: 'Tissus, Bazin & Pagnes',
      sellingMode: 'FABRIC_METER_COLOR',
      description: 'Bazin riche, wax, tissus au mètre ou en coupon complet + Couleurs',
    },
    {
      name: 'Montres, Lunettes, Casquettes & Sacs',
      sellingMode: 'FASHION_ACCESSORY',
      description: 'Accessoires de mode, sacs, montres, lunettes, casquettes, bijoux (Pièce, Marque & Couleurs)',
    },
  ],
  HARDWARE: [
    {
      name: 'Ciment, Fer, Tôles & Carreaux (Matériaux)',
      sellingMode: 'HARDWARE_MATERIAL',
      description: 'Matériaux de construction vendus par sac/tonne, barre/botte, pot ou m²/carton',
    },
    {
      name: 'Câbles électriques, Tuyaux & Découpe au mètre',
      sellingMode: 'HARDWARE_CUT_METER',
      description: 'Câbles, tuyaux PVC/PPR, grillages vendus au mètre (coupe) ou en rouleau/barre',
    },
    {
      name: 'Visserie, Clous, Serrures & Petites pièces',
      sellingMode: 'PIECE_CARTON',
      description: 'Clous, vis, boulons, cadenas, ampoules, robinets (à la pièce, au kg ou en boîte)',
    },
    {
      name: 'Outillage & Machines',
      sellingMode: 'TECH_SERIAL_WARRANTY',
      description: 'Perceuses, meuleuses, postes à souder, groupes, pompes (Marque, Modèle & Garantie)',
    },
  ],
  ELECTRONICS: [
    {
      name: 'Téléphones, Tablettes & Ordinateurs',
      sellingMode: 'TECH_SERIAL_WARRANTY',
      description: 'Smartphones, PC portables, tablettes (Marque, Modèle/Go, Couleur, IMEI & Garantie)',
    },
    {
      name: 'TV, Électroménager & Solaire',
      sellingMode: 'TECH_SERIAL_WARRANTY',
      description: 'Téléviseurs, frigos, climatiseurs, panneaux solaires, batteries (N° série & Garantie)',
    },
    {
      name: 'Accessoires Téléphonie & Informatique',
      sellingMode: 'FASHION_ACCESSORY',
      description: 'Écouteurs, chargeurs, câbles, coques, clés USB, souris (Pièce, Marque & Couleur)',
    },
  ],
  AUTOMOTIVE: [
    {
      name: 'Voitures, Motos & Tricycles',
      sellingMode: 'VEHICLE_VIN_WARRANTY',
      description: 'Véhicules neufs ou occasion, motos, tricycles (Marque, Modèle/Année, N° Châssis VIN & Garantie)',
    },
    {
      name: 'Pièces détachées, Pneus & Batteries',
      sellingMode: 'AUTO_PART',
      description: 'Pneus, batteries, freins, filtres, amortisseurs (Marque, Compatibilité & Garantie)',
    },
    {
      name: 'Huiles moteur & Lubrifiants',
      sellingMode: 'AUTO_PART',
      description: 'Huiles moteur 1L/4L/5L, liquide de frein, graisse (au bidon, litre ou carton)',
    },
  ],
  TOYS: [
    {
      name: 'Jouets, Peluches & Jeux éducatifs',
      sellingMode: 'TOYS_GIFT',
      description: 'Jouets enfants, peluches, puzzles, poupées, voitures miniatures (Couleurs, Âge & Carton)',
    },
    {
      name: 'Puériculture, Layettes & Bébé',
      sellingMode: 'TOYS_GIFT',
      description: 'Biberons, poussettes, berceaux, accessoires bébé & coffrets naissance',
    },
    {
      name: 'Jeux vidéo, Consoles & Électronique enfants',
      sellingMode: 'TECH_SERIAL_WARRANTY',
      description: 'Consoles, tablettes enfants, drones, jeux vidéo (Marque, Modèle & Garantie)',
    },
    {
      name: 'Articles de fête, Cartables & Cadeaux',
      sellingMode: 'PIECE_CARTON',
      description: 'Ballons, décorations anniversaire, coffrets cadeaux (pièce / douzaine / carton)',
    },
  ],
  STATIONERY: [
    {
      name: 'Cahiers, Copies & Rames de papier',
      sellingMode: 'STATIONERY_SUPPLY',
      description: 'Cahiers 100/200 pages, feuilles doubles, rames A4 (à la pièce, paquet ou carton)',
    },
    {
      name: 'Stylos, Crayons & Matériel de bureau',
      sellingMode: 'STATIONERY_SUPPLY',
      description: 'Stylos, marqueurs, règles, classeurs, agrafeuses (pièce, boîte ou douzaine)',
    },
    {
      name: 'Livres, Manuels scolaires & Romans',
      sellingMode: 'STATIONERY_SUPPLY',
      description: 'Manuels scolaires primaire/lycée, dictionnaires, livres parascolaires',
    },
    {
      name: 'Cartables, Sacs & Trousses',
      sellingMode: 'FASHION_ACCESSORY',
      description: 'Sacs à dos scolaires, trousses, cartables (Marque & Couleurs)',
    },
  ],
  HOME_DECOR: [
    {
      name: 'Meubles, Salons, Lits & Matelas',
      sellingMode: 'HOME_FURNITURE',
      description: 'Canapés, lits, matelas orthopédiques, tables, armoires (Dimensions, Couleurs & Garantie)',
    },
    {
      name: 'Vaisselle, Marmites & Cuisine',
      sellingMode: 'HOME_FURNITURE',
      description: 'Marmites, assiettes, verres, thermos, plats & ustensiles (pièce, ensemble ou carton)',
    },
    {
      name: 'Rideaux, Tissus d’ameublement & Tapis',
      sellingMode: 'FABRIC_METER_COLOR',
      description: 'Rideaux au mètre ou en panneau complet, draps, tapis de salon (Couleurs & Longueur)',
    },
    {
      name: 'Décoration, Éclairage & Rangement',
      sellingMode: 'HOME_FURNITURE',
      description: 'Lustres, lampes, horloges, miroirs, paniers & objets déco',
    },
  ],
  PHARMACY: [
    {
      name: 'Parapharmacie & Soins quotidiens',
      sellingMode: 'PHARMA_HEALTH_DLC',
      description: 'Soins dermatologiques, antiseptiques, hygiène médicale (Boîte/Flacon, Dosage & DLC)',
    },
    {
      name: 'Compléments, Vitamines & Nutrition',
      sellingMode: 'PHARMA_HEALTH_DLC',
      description: 'Vitamines, fortifiants, laits infantiles spéciaux, infusions (Lots FEFO & DLC)',
    },
    {
      name: 'Premiers secours, Pansements & Matériel médical',
      sellingMode: 'PHARMA_HEALTH_DLC',
      description: 'Tensiomètres, thermomètres, bandes, seringues, gants, trousses de secours',
    },
    {
      name: 'Herboristerie & Produits naturels',
      sellingMode: 'PHARMA_HEALTH_DLC',
      description: 'Tisanes, baumes, huiles essentielles & remèdes naturels datés',
    },
  ],
  AGRICULTURE: [
    {
      name: 'Engrais & Amendements (Sac / kg)',
      sellingMode: 'AGRI_INPUT_BULK',
      description: 'Urée, NPK, engrais organiques (sac 50 kg, tonne, kg ou vente au montant)',
    },
    {
      name: 'Semences, Graines & Plants',
      sellingMode: 'AGRI_INPUT_BULK',
      description: 'Semences maïs, riz, maraîchage (sachet, kg, sac & date limite)',
    },
    {
      name: 'Aliments bétail, Volaille & Vétérinaire',
      sellingMode: 'AGRI_INPUT_BULK',
      description: 'Provende poulets/poissons, tourteaux, vitamines & produits vétérinaires (DLC)',
    },
    {
      name: 'Produits phytosanitaires & Traitement',
      sellingMode: 'AGRI_INPUT_BULK',
      description: 'Herbicides, insecticides, fongicides (bidon, litre, carton & DLC)',
    },
    {
      name: 'Matériel agricole & Irrigation',
      sellingMode: 'HARDWARE_MATERIAL',
      description: 'Pulvérisateurs, tuyaux goutte-à-goutte, motopompes, bâches & petit outillage',
    },
  ],
  GENERAL: [
    {
      name: 'Vêtements & Mode',
      sellingMode: 'APPAREL_SIZE_COLOR',
      description: 'Habits avec tailles XS-3XL et couleurs',
    },
    {
      name: 'Chaussures',
      sellingMode: 'FOOTWEAR_SHOE_COLOR',
      description: 'Chaussures avec pointures 36-46 et couleurs',
    },
    {
      name: 'Alimentation au Poids (Sucre, Riz…)',
      sellingMode: 'WEIGHT_BULK',
      description: 'Vente au kg, en sac ou au montant (ex: 250 F)',
    },
    {
      name: 'Épicerie & Boissons (Unité & Carton)',
      sellingMode: 'PIECE_CARTON_DLC',
      description: 'Vente à la boîte/bouteille ou au carton avec DLC',
    },
    {
      name: 'Cosmétique, Pommades & Parfums',
      sellingMode: 'COSMETIC_CARE',
      description: 'Flacons/pots avec marque, ml/g et DLC',
    },
    {
      name: 'Jouets, Jeux & Cadeaux',
      sellingMode: 'TOYS_GIFT',
      description: 'Jouets enfants, peluches, puériculture & articles de fête (pièce, carton & âge)',
    },
    {
      name: 'Librairie & Fournitures scolaires',
      sellingMode: 'STATIONERY_SUPPLY',
      description: 'Cahiers, stylos, livres & papeterie (pièce, boîte & carton)',
    },
    {
      name: 'Maison, Meubles & Vaisselle',
      sellingMode: 'HOME_FURNITURE',
      description: 'Meubles, matelas, vaisselle & déco (dimensions, couleurs & carton)',
    },
    {
      name: 'Parapharmacie & Santé (DLC)',
      sellingMode: 'PHARMA_HEALTH_DLC',
      description: 'Boîtes, flacons & premiers secours avec dosage et suivi DLC',
    },
    {
      name: 'Agriculture & Intrants (Sac / kg)',
      sellingMode: 'AGRI_INPUT_BULK',
      description: 'Engrais, semences & aliments bétail (sac, kg, montant & DLC)',
    },
    {
      name: 'Téléphones, Électronique & Machines',
      sellingMode: 'TECH_SERIAL_WARRANTY',
      description: 'Appareils avec marque, modèle, garantie et N° de série / IMEI',
    },
    {
      name: 'Véhicules & Motos',
      sellingMode: 'VEHICLE_VIN_WARRANTY',
      description: 'Voitures et motos avec marque, modèle/année, couleur et N° Châssis',
    },
  ],
};

export const SHOP_TYPE_SUGGESTED_CATEGORIES: Record<ShopType, string[]> = {
  STREET_SHOP: SHOP_TYPE_CATEGORY_TEMPLATES.STREET_SHOP.map((c) => c.name),
  FASHION: SHOP_TYPE_CATEGORY_TEMPLATES.FASHION.map((c) => c.name),
  GROCERY: SHOP_TYPE_CATEGORY_TEMPLATES.GROCERY.map((c) => c.name),
  COSMETICS: SHOP_TYPE_CATEGORY_TEMPLATES.COSMETICS.map((c) => c.name),
  HARDWARE: SHOP_TYPE_CATEGORY_TEMPLATES.HARDWARE.map((c) => c.name),
  ELECTRONICS: SHOP_TYPE_CATEGORY_TEMPLATES.ELECTRONICS.map((c) => c.name),
  AUTOMOTIVE: SHOP_TYPE_CATEGORY_TEMPLATES.AUTOMOTIVE.map((c) => c.name),
  TOYS: SHOP_TYPE_CATEGORY_TEMPLATES.TOYS.map((c) => c.name),
  STATIONERY: SHOP_TYPE_CATEGORY_TEMPLATES.STATIONERY.map((c) => c.name),
  HOME_DECOR: SHOP_TYPE_CATEGORY_TEMPLATES.HOME_DECOR.map((c) => c.name),
  PHARMACY: SHOP_TYPE_CATEGORY_TEMPLATES.PHARMACY.map((c) => c.name),
  AGRICULTURE: SHOP_TYPE_CATEGORY_TEMPLATES.AGRICULTURE.map((c) => c.name),
  GENERAL: SHOP_TYPE_CATEGORY_TEMPLATES.GENERAL.map((c) => c.name),
};

export const WHOLESALE_RULE_MODES = ['PACK_AND_QTY', 'QTY_ONLY', 'PACK_ONLY'] as const;
export type WholesaleRuleMode = (typeof WHOLESALE_RULE_MODES)[number];

export const businessProfileSchema = z.object({
  enableSizes: z.boolean().default(false),
  enableColors: z.boolean().default(false),
  enableMultiPhotos: z.boolean().default(true),
  enableBulkUnits: z.boolean().default(false),
  enableAmountSale: z.boolean().default(false),
  enableExpiryTracking: z.boolean().default(false),
  enableSerialWarranty: z.boolean().default(false),
  enableBrandModel: z.boolean().default(false),
  enableFastPosFavorites: z.boolean().default(false),
  allowDelivery: z.boolean().default(true),
  wholesaleRuleMode: z.enum(WHOLESALE_RULE_MODES).default('PACK_AND_QTY'),
  defaultWholesaleMinQty: z.number().int().min(2).max(1000).default(5),
  storefrontLayout: z.enum(STOREFRONT_LAYOUTS).default('GALLERY'),
  defaultUnits: z.array(z.string().trim().min(1).max(24)).max(15).default(['unité']),
  enabledShopTypes: z.array(z.enum(SHOP_TYPES)).optional(),
});

export type BusinessProfileConfig = z.infer<typeof businessProfileSchema>;

export const SHOP_TYPE_PRESETS: Record<ShopType, BusinessProfileConfig> = {
  STREET_SHOP: {
    enableSizes: false,
    enableColors: false,
    enableMultiPhotos: false,
    enableBulkUnits: true,
    enableAmountSale: true,
    enableExpiryTracking: true,
    enableSerialWarranty: false,
    enableBrandModel: false,
    enableFastPosFavorites: true,
    allowDelivery: false,
    wholesaleRuleMode: 'PACK_AND_QTY',
    defaultWholesaleMinQty: 5,
    storefrontLayout: 'QUICK_LIST',
    defaultUnits: ['kg', 'g', 'L', 'boîte', 'sachet', 'bouteille', 'paquet', 'pièce', 'pot'],
    enabledShopTypes: ['STREET_SHOP'],
  },
  FASHION: {
    enableSizes: true,
    enableColors: true,
    enableMultiPhotos: true,
    enableBulkUnits: false,
    enableAmountSale: false,
    enableExpiryTracking: false,
    enableSerialWarranty: false,
    enableBrandModel: true,
    enableFastPosFavorites: false,
    allowDelivery: true,
    wholesaleRuleMode: 'QTY_ONLY',
    defaultWholesaleMinQty: 3,
    storefrontLayout: 'GALLERY',
    defaultUnits: ['pièce', 'paire', 'ensemble', 'mètre', 'complet'],
    enabledShopTypes: ['FASHION'],
  },
  GROCERY: {
    enableSizes: false,
    enableColors: false,
    enableMultiPhotos: false,
    enableBulkUnits: true,
    enableAmountSale: true,
    enableExpiryTracking: true,
    enableSerialWarranty: false,
    enableBrandModel: false,
    enableFastPosFavorites: true,
    allowDelivery: true,
    wholesaleRuleMode: 'PACK_AND_QTY',
    defaultWholesaleMinQty: 6,
    storefrontLayout: 'QUICK_LIST',
    defaultUnits: ['kg', 'g', 'L', 'boîte', 'sachet', 'bouteille', 'paquet', 'pièce', 'pot'],
    enabledShopTypes: ['GROCERY'],
  },
  COSMETICS: {
    enableSizes: true,
    enableColors: true,
    enableMultiPhotos: true,
    enableBulkUnits: true,
    enableAmountSale: false,
    enableExpiryTracking: true,
    enableSerialWarranty: false,
    enableBrandModel: true,
    enableFastPosFavorites: true,
    allowDelivery: true,
    wholesaleRuleMode: 'PACK_AND_QTY',
    defaultWholesaleMinQty: 3,
    storefrontLayout: 'GALLERY',
    defaultUnits: ['flacon', 'pot', 'tube', 'pièce', 'paquet', 'boîte'],
    enabledShopTypes: ['COSMETICS'],
  },
  HARDWARE: {
    enableSizes: false,
    enableColors: false,
    enableMultiPhotos: false,
    enableBulkUnits: true,
    enableAmountSale: true,
    enableExpiryTracking: false,
    enableSerialWarranty: true,
    enableBrandModel: true,
    enableFastPosFavorites: true,
    allowDelivery: true,
    wholesaleRuleMode: 'PACK_AND_QTY',
    defaultWholesaleMinQty: 5,
    storefrontLayout: 'QUICK_LIST',
    defaultUnits: ['pièce', 'sac', 'barre', 'mètre', 'm²', 'pot', 'kg', 'rouleau', 'boîte'],
    enabledShopTypes: ['HARDWARE'],
  },
  ELECTRONICS: {
    enableSizes: false,
    enableColors: true,
    enableMultiPhotos: true,
    enableBulkUnits: false,
    enableAmountSale: false,
    enableExpiryTracking: false,
    enableSerialWarranty: true,
    enableBrandModel: true,
    enableFastPosFavorites: false,
    allowDelivery: true,
    wholesaleRuleMode: 'QTY_ONLY',
    defaultWholesaleMinQty: 2,
    storefrontLayout: 'TECH_SPEC',
    defaultUnits: ['pièce', 'kit', 'pack', 'unité'],
    enabledShopTypes: ['ELECTRONICS'],
  },
  AUTOMOTIVE: {
    enableSizes: false,
    enableColors: true,
    enableMultiPhotos: true,
    enableBulkUnits: true,
    enableAmountSale: false,
    enableExpiryTracking: false,
    enableSerialWarranty: true,
    enableBrandModel: true,
    enableFastPosFavorites: false,
    allowDelivery: true,
    wholesaleRuleMode: 'PACK_AND_QTY',
    defaultWholesaleMinQty: 4,
    storefrontLayout: 'TECH_SPEC',
    defaultUnits: ['unité', 'pièce', 'paire', 'bidon', 'L'],
    enabledShopTypes: ['AUTOMOTIVE'],
  },
  TOYS: {
    enableSizes: false,
    enableColors: true,
    enableMultiPhotos: true,
    enableBulkUnits: true,
    enableAmountSale: false,
    enableExpiryTracking: false,
    enableSerialWarranty: true,
    enableBrandModel: true,
    enableFastPosFavorites: true,
    allowDelivery: true,
    wholesaleRuleMode: 'PACK_AND_QTY',
    defaultWholesaleMinQty: 4,
    storefrontLayout: 'GALLERY',
    defaultUnits: ['pièce', 'boîte', 'coffret', 'paquet', 'carton'],
    enabledShopTypes: ['TOYS'],
  },
  STATIONERY: {
    enableSizes: false,
    enableColors: true,
    enableMultiPhotos: true,
    enableBulkUnits: true,
    enableAmountSale: false,
    enableExpiryTracking: false,
    enableSerialWarranty: false,
    enableBrandModel: true,
    enableFastPosFavorites: true,
    allowDelivery: true,
    wholesaleRuleMode: 'PACK_AND_QTY',
    defaultWholesaleMinQty: 6,
    storefrontLayout: 'QUICK_LIST',
    defaultUnits: ['pièce', 'cahier', 'livre', 'boîte', 'paquet', 'rame'],
    enabledShopTypes: ['STATIONERY'],
  },
  HOME_DECOR: {
    enableSizes: false,
    enableColors: true,
    enableMultiPhotos: true,
    enableBulkUnits: true,
    enableAmountSale: false,
    enableExpiryTracking: false,
    enableSerialWarranty: true,
    enableBrandModel: true,
    enableFastPosFavorites: false,
    allowDelivery: true,
    wholesaleRuleMode: 'PACK_AND_QTY',
    defaultWholesaleMinQty: 3,
    storefrontLayout: 'GALLERY',
    defaultUnits: ['pièce', 'ensemble', 'mètre', 'paire', 'carton'],
    enabledShopTypes: ['HOME_DECOR'],
  },
  PHARMACY: {
    enableSizes: false,
    enableColors: false,
    enableMultiPhotos: true,
    enableBulkUnits: true,
    enableAmountSale: false,
    enableExpiryTracking: true,
    enableSerialWarranty: false,
    enableBrandModel: true,
    enableFastPosFavorites: true,
    allowDelivery: true,
    wholesaleRuleMode: 'PACK_AND_QTY',
    defaultWholesaleMinQty: 5,
    storefrontLayout: 'QUICK_LIST',
    defaultUnits: ['boîte', 'plaquette', 'flacon', 'tube', 'sachet', 'pièce'],
    enabledShopTypes: ['PHARMACY'],
  },
  AGRICULTURE: {
    enableSizes: false,
    enableColors: false,
    enableMultiPhotos: false,
    enableBulkUnits: true,
    enableAmountSale: true,
    enableExpiryTracking: true,
    enableSerialWarranty: true,
    enableBrandModel: true,
    enableFastPosFavorites: true,
    allowDelivery: true,
    wholesaleRuleMode: 'PACK_AND_QTY',
    defaultWholesaleMinQty: 5,
    storefrontLayout: 'QUICK_LIST',
    defaultUnits: ['sac', 'kg', 'L', 'bidon', 'sachet', 'pièce'],
    enabledShopTypes: ['AGRICULTURE'],
  },
  GENERAL: {
    enableSizes: true,
    enableColors: true,
    enableMultiPhotos: true,
    enableBulkUnits: true,
    enableAmountSale: true,
    enableExpiryTracking: true,
    enableSerialWarranty: true,
    enableBrandModel: true,
    enableFastPosFavorites: true,
    allowDelivery: true,
    wholesaleRuleMode: 'PACK_AND_QTY',
    defaultWholesaleMinQty: 5,
    storefrontLayout: 'GALLERY',
    defaultUnits: ['pièce', 'unité', 'boîte', 'paquet', 'kg', 'L', 'mètre'],
    enabledShopTypes: ['GENERAL'],
  },
};

export function canShopDeliver(
  shopType: unknown,
  enabledShopTypes?: readonly unknown[] | null,
): boolean {
  const primary = normalizeShopType(shopType);
  const rawList = Array.isArray(enabledShopTypes)
    ? enabledShopTypes.filter((t): t is ShopType =>
      typeof t === 'string' && (SHOP_TYPES as readonly string[]).includes(t),
    )
    : [];
  const types = Array.from(new Set<ShopType>([primary, ...rawList]));
  // Si la boutique est uniquement une Boutique de rue (STREET_SHOP), la livraison est désactivée
  return types.some((t) => SHOP_TYPE_PRESETS[t].allowDelivery);
}

export function normalizeShopType(raw: unknown): ShopType {
  if (typeof raw === 'string' && (SHOP_TYPES as readonly string[]).includes(raw)) {
    return raw as ShopType;
  }
  return 'GENERAL';
}

export function normalizeCategorySellingMode(
  raw: unknown,
  fallbackShopType?: ShopType,
  categoryName?: string,
): CategorySellingMode {
  if (
    typeof raw === 'string' &&
    raw !== 'STANDARD_PIECE' &&
    (CATEGORY_SELLING_MODES as readonly string[]).includes(raw)
  ) {
    return raw as CategorySellingMode;
  }

  // Inférence intelligente par nom de catégorie si sellingMode non encore renseigné
  const lower = (categoryName || '').trim().toLowerCase();
  if (lower) {
    if (/(chaussure|basket|sandale|soulier|pointure|talon|babouche)/.test(lower)) {
      return 'FOOTWEAR_SHOE_COLOR';
    }
    if (/(vêtement|habit|chemise|pantalon|robe|boubou|t-shirt|veste|costume|haut)/.test(lower)) {
      return 'APPAREL_SIZE_COLOR';
    }
    if (/(tissu|bazin|pagne|wax)/.test(lower)) {
      return 'FABRIC_METER_COLOR';
    }
    if (/(montre|lunette|casquette|\bsacs?\b|ceinture|bijou|accessoire mode)/.test(lower)) {
      return 'FASHION_ACCESSORY';
    }
    if (/(sucre|\briz\b|céréale|farine|\bmil\b|maïs|\bsel\b|haricot|arachide|vrac|poids)/.test(lower)) {
      return 'WEIGHT_BULK';
    }
    if (/(huile|liquide)/.test(lower) && !/(moteur|auto)/.test(lower)) {
      return 'VOLUME_BULK';
    }
    if (/(lait|conserve|sardine|pâte|tomate|boisson|\beau\b|\bjus\b|soda|yaourt|biscuit|épicerie)/.test(lower)) {
      return 'PIECE_CARTON_DLC';
    }
    if (/(pommade|crème|shampoing|parfum|déodorant|soin|lotion)/.test(lower)) {
      return 'COSMETIC_CARE';
    }
    if (/(maquillage|mèche|perruque|rouge à lèvres|vernis)/.test(lower)) {
      return 'COSMETIC_SHADE';
    }
    if (/(brosse|dentifrice|savon|hygiène|\bomo\b|javel|visserie|clou)/.test(lower)) {
      return 'PIECE_CARTON';
    }
    if (/(ciment|\bfer\b|tôle|carreau|peinture|matériau|brique)/.test(lower)) {
      return 'HARDWARE_MATERIAL';
    }
    if (/(câble|tuyau|grillage|découpe|mètre)/.test(lower)) {
      return 'HARDWARE_CUT_METER';
    }
    if (/(voiture|moto|véhicule|tricycle|engin|automobile)/.test(lower)) {
      return 'VEHICLE_VIN_WARRANTY';
    }
    if (/(pneu|pièce auto|batterie auto|lubrifiant|huile moteur)/.test(lower)) {
      return 'AUTO_PART';
    }
    if (/(téléphone|smartphone|ordinateur|tablette|\btv\b|électroménager|frigo|clim|solaire|machine|outillage)/.test(lower)) {
      return 'TECH_SERIAL_WARRANTY';
    }
    if (/(jouet|peluche|poupée|puériculture|biberon|cadeau|fête)/.test(lower)) {
      return 'TOYS_GIFT';
    }
    if (/(cahier|stylo|crayon|livre|manuel|papeterie|librairie|rame|bureau)/.test(lower)) {
      return 'STATIONERY_SUPPLY';
    }
    if (/(meuble|salon|matelas|\blits?\b|armoire|vaisselle|marmite|assiette|déco|lustre)/.test(lower)) {
      return 'HOME_FURNITURE';
    }
    if (/(pharma|santé|vitamine|sirop|comprimé|pansement|médic|herboristerie)/.test(lower)) {
      return 'PHARMA_HEALTH_DLC';
    }
    if (/(engrais|semence|bétail|volaille|provende|phyto|agric|vétérinaire)/.test(lower)) {
      return 'AGRI_INPUT_BULK';
    }
  }

  if (raw === 'STANDARD_PIECE' && !fallbackShopType) {
    return 'STANDARD_PIECE';
  }

  switch (fallbackShopType) {
    case 'FASHION':
      return 'APPAREL_SIZE_COLOR';
    case 'STREET_SHOP':
    case 'GROCERY':
      return 'PIECE_CARTON_DLC';
    case 'COSMETICS':
      return 'COSMETIC_CARE';
    case 'HARDWARE':
      return 'HARDWARE_MATERIAL';
    case 'ELECTRONICS':
      return 'TECH_SERIAL_WARRANTY';
    case 'AUTOMOTIVE':
      return 'VEHICLE_VIN_WARRANTY';
    case 'TOYS':
      return 'TOYS_GIFT';
    case 'STATIONERY':
      return 'STATIONERY_SUPPLY';
    case 'HOME_DECOR':
      return 'HOME_FURNITURE';
    case 'PHARMACY':
      return 'PHARMA_HEALTH_DLC';
    case 'AGRICULTURE':
      return 'AGRI_INPUT_BULK';
    default:
      return 'STANDARD_PIECE';
  }
}

export function getAllowedSellingModesForShopTypes(
  shopTypesInput: ShopType | ShopType[] | undefined,
): CategorySellingModeSpec[] {
  const list: ShopType[] = Array.isArray(shopTypesInput)
    ? shopTypesInput
    : shopTypesInput
      ? [shopTypesInput]
      : ['GENERAL'];
  const effective: ShopType[] = list.length > 0 ? list : ['GENERAL'];

  if (effective.includes('GENERAL')) {
    return Object.values(CATEGORY_SELLING_MODE_SPECS);
  }

  const matched = Object.values(CATEGORY_SELLING_MODE_SPECS).filter(
    (spec) =>
      spec.code === 'STANDARD_PIECE' ||
      spec.shopTypes.some((t) => effective.includes(t)),
  );
  return matched.length > 0 ? matched : Object.values(CATEGORY_SELLING_MODE_SPECS);
}

export function getSuggestedCategoriesForShopTypes(
  shopTypesInput: ShopType | ShopType[] | undefined,
): SuggestedCategoryTemplate[] {
  const list: ShopType[] = Array.isArray(shopTypesInput)
    ? shopTypesInput
    : shopTypesInput
      ? [shopTypesInput]
      : ['GENERAL'];
  const effective: ShopType[] = list.length > 0 ? list : ['GENERAL'];
  const seen = new Set<string>();
  const result: SuggestedCategoryTemplate[] = [];

  for (const st of effective) {
    for (const tpl of SHOP_TYPE_CATEGORY_TEMPLATES[st] || []) {
      const key = tpl.name.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        result.push(tpl);
      }
    }
  }
  return result;
}

export function normalizeBusinessProfile(
  shopType: unknown,
  rawProfile?: unknown,
): BusinessProfileConfig {
  const safeType = normalizeShopType(shopType);
  const preset = SHOP_TYPE_PRESETS[safeType];
  const obj =
    rawProfile && typeof rawProfile === 'object'
      ? (rawProfile as Partial<BusinessProfileConfig>)
      : {};

  const rawEnabledTypes = Array.isArray(obj.enabledShopTypes)
    ? obj.enabledShopTypes.filter((t): t is ShopType =>
      typeof t === 'string' && (SHOP_TYPES as readonly string[]).includes(t),
    )
    : [];
  const enabledShopTypes: ShopType[] = Array.from(
    new Set<ShopType>([safeType, ...rawEnabledTypes]),
  );

  // Fusionne les capacités de tous les types activés sur la boutique
  const mergedFromTypes = enabledShopTypes.reduce(
    (acc, t) => {
      const p = SHOP_TYPE_PRESETS[t];
      return {
        enableSizes: acc.enableSizes || p.enableSizes,
        enableColors: acc.enableColors || p.enableColors,
        enableMultiPhotos: acc.enableMultiPhotos || p.enableMultiPhotos,
        enableBulkUnits: acc.enableBulkUnits || p.enableBulkUnits,
        enableAmountSale: acc.enableAmountSale || p.enableAmountSale,
        enableExpiryTracking: acc.enableExpiryTracking || p.enableExpiryTracking,
        enableSerialWarranty: acc.enableSerialWarranty || p.enableSerialWarranty,
        enableBrandModel: acc.enableBrandModel || p.enableBrandModel,
        enableFastPosFavorites: acc.enableFastPosFavorites || p.enableFastPosFavorites,
        allowDelivery: acc.allowDelivery || p.allowDelivery,
        defaultUnits: Array.from(new Set([...acc.defaultUnits, ...p.defaultUnits])),
      };
    },
    {
      enableSizes: preset.enableSizes,
      enableColors: preset.enableColors,
      enableMultiPhotos: preset.enableMultiPhotos,
      enableBulkUnits: preset.enableBulkUnits,
      enableAmountSale: preset.enableAmountSale,
      enableExpiryTracking: preset.enableExpiryTracking,
      enableSerialWarranty: preset.enableSerialWarranty,
      enableBrandModel: preset.enableBrandModel,
      enableFastPosFavorites: preset.enableFastPosFavorites,
      allowDelivery: preset.allowDelivery,
      defaultUnits: [...preset.defaultUnits],
    },
  );

  const allowDelivery = canShopDeliver(safeType, enabledShopTypes);

  // Fusionne le mode de gros sur l'ensemble des rayons sélectionnés
  const hasPackSupport = enabledShopTypes.some(
    (t) =>
      SHOP_TYPE_PRESETS[t].wholesaleRuleMode === 'PACK_ONLY' ||
      SHOP_TYPE_PRESETS[t].wholesaleRuleMode === 'PACK_AND_QTY',
  );
  const hasQtySupport = enabledShopTypes.some(
    (t) =>
      SHOP_TYPE_PRESETS[t].wholesaleRuleMode === 'QTY_ONLY' ||
      SHOP_TYPE_PRESETS[t].wholesaleRuleMode === 'PACK_AND_QTY',
  );
  const mergedWholesaleRuleMode: WholesaleRuleMode =
    hasPackSupport && hasQtySupport
      ? 'PACK_AND_QTY'
      : hasPackSupport
        ? 'PACK_ONLY'
        : hasQtySupport
          ? 'QTY_ONLY'
          : preset.wholesaleRuleMode;

  const wholesaleRuleMode: WholesaleRuleMode =
    typeof obj.wholesaleRuleMode === 'string' &&
      (WHOLESALE_RULE_MODES as readonly string[]).includes(obj.wholesaleRuleMode)
      ? (obj.wholesaleRuleMode as WholesaleRuleMode)
      : mergedWholesaleRuleMode;

  const defaultWholesaleMinQty =
    typeof obj.defaultWholesaleMinQty === 'number' && Number.isFinite(obj.defaultWholesaleMinQty)
      ? Math.max(2, Math.min(1000, Math.round(obj.defaultWholesaleMinQty)))
      : preset.defaultWholesaleMinQty;

  return {
    enableSizes:
      typeof obj.enableSizes === 'boolean' ? obj.enableSizes : mergedFromTypes.enableSizes,
    enableColors:
      typeof obj.enableColors === 'boolean' ? obj.enableColors : mergedFromTypes.enableColors,
    enableMultiPhotos:
      typeof obj.enableMultiPhotos === 'boolean'
        ? obj.enableMultiPhotos
        : mergedFromTypes.enableMultiPhotos,
    enableBulkUnits:
      typeof obj.enableBulkUnits === 'boolean'
        ? obj.enableBulkUnits
        : mergedFromTypes.enableBulkUnits,
    enableAmountSale:
      typeof obj.enableAmountSale === 'boolean'
        ? obj.enableAmountSale
        : mergedFromTypes.enableAmountSale,
    enableExpiryTracking:
      typeof obj.enableExpiryTracking === 'boolean'
        ? obj.enableExpiryTracking
        : mergedFromTypes.enableExpiryTracking,
    enableSerialWarranty:
      typeof obj.enableSerialWarranty === 'boolean'
        ? obj.enableSerialWarranty
        : mergedFromTypes.enableSerialWarranty,
    enableBrandModel:
      typeof obj.enableBrandModel === 'boolean'
        ? obj.enableBrandModel
        : mergedFromTypes.enableBrandModel,
    enableFastPosFavorites:
      typeof obj.enableFastPosFavorites === 'boolean'
        ? obj.enableFastPosFavorites
        : mergedFromTypes.enableFastPosFavorites,
    allowDelivery,
    wholesaleRuleMode,
    defaultWholesaleMinQty,
    storefrontLayout:
      typeof obj.storefrontLayout === 'string' &&
        (STOREFRONT_LAYOUTS as readonly string[]).includes(obj.storefrontLayout)
        ? (obj.storefrontLayout as StorefrontLayout)
        : preset.storefrontLayout,
    defaultUnits:
      Array.isArray(obj.defaultUnits) && obj.defaultUnits.length > 0
        ? obj.defaultUnits.filter((u): u is string => typeof u === 'string' && u.trim().length > 0)
        : mergedFromTypes.defaultUnits,
    enabledShopTypes,
  };
}

export interface ShopWholesaleConfig {
  mode: WholesaleRuleMode;
  supportsQtyThreshold: boolean;
  supportsPack: boolean;
  defaultMinQty: number;
  recommendedPackLabel: string;
  hintFr: string;
}

const SHOP_WHOLESALE_HINTS: Record<
  ShopType,
  { recommendedPackLabel: string; hintFr: string }
> = {
  STREET_SHOP: {
    recommendedPackLabel: 'carton',
    hintFr: 'Activez le gros par lot (carton/sac) et/ou dès un seuil de quantité sur ce même produit.',
  },
  FASHION: {
    recommendedPackLabel: 'lot',
    hintFr: 'En boutique mode, le prix de gros s’applique dès qu’un client prend suffisamment du même article.',
  },
  GROCERY: {
    recommendedPackLabel: 'sac',
    hintFr: 'Idéal pour vendre en sac/carton complet ou accorder un tarif gros dès X kg/unités identiques.',
  },
  COSMETICS: {
    recommendedPackLabel: 'douzaine',
    hintFr: 'Parfait pour la vente par douzaine/coffret ou à partir d’une quantité minimale du même produit.',
  },
  HARDWARE: {
    recommendedPackLabel: 'boîte',
    hintFr: 'Gère le tarif gros par boîte/lot complet ou dès un minimum d’unités identiques.',
  },
  ELECTRONICS: {
    recommendedPackLabel: 'pack',
    hintFr: 'Tarif revendeur / gros activé automatiquement dès la quantité minimale atteinte sur la référence.',
  },
  AUTOMOTIVE: {
    recommendedPackLabel: 'carton',
    hintFr: 'Tarif gros par carton de bidons/pièces ou dès un minimum du même article (ex : 4 bougies).',
  },
  TOYS: {
    recommendedPackLabel: 'carton',
    hintFr: 'Idéal pour vendre des jouets et articles de fête à la pièce, en douzaine ou en carton complet.',
  },
  STATIONERY: {
    recommendedPackLabel: 'carton',
    hintFr: 'Gérez facilement la vente au cahier/stylo à l’unité ou par paquet/carton pour les écoles.',
  },
  HOME_DECOR: {
    recommendedPackLabel: 'carton',
    hintFr: 'Proposez la vaisselle en carton/douzaine ou un tarif gros dès X pièces pour les meubles.',
  },
  PHARMACY: {
    recommendedPackLabel: 'carton',
    hintFr: 'Vente par boîte/plaquette au détail ou en carton complet avec seuil gros pour dépôts.',
  },
  AGRICULTURE: {
    recommendedPackLabel: 'tonne',
    hintFr: 'Tarif gros par tonne/lot de sacs ou dès une quantité minimale d’engrais/semences.',
  },
  GENERAL: {
    recommendedPackLabel: 'carton',
    hintFr: 'Combinez le gros par carton/lot complet et/ou par seuil de quantité sur un même produit.',
  },
};

export function getWholesaleConfigForShopType(
  shopType: unknown,
  rawProfile?: unknown,
): ShopWholesaleConfig {
  const safeType = normalizeShopType(shopType);
  const profile = normalizeBusinessProfile(safeType, rawProfile);
  const meta = SHOP_WHOLESALE_HINTS[safeType];
  return {
    mode: profile.wholesaleRuleMode,
    supportsQtyThreshold:
      profile.wholesaleRuleMode === 'QTY_ONLY' || profile.wholesaleRuleMode === 'PACK_AND_QTY',
    supportsPack:
      profile.wholesaleRuleMode === 'PACK_ONLY' || profile.wholesaleRuleMode === 'PACK_AND_QTY',
    defaultMinQty: profile.defaultWholesaleMinQty,
    recommendedPackLabel: meta.recommendedPackLabel,
    hintFr: meta.hintFr,
  };
}
