import { PrismaClient as ControlPrismaClient } from '../apps/api/src/generated/prisma-control';
import { PrismaClient as ShopPrismaClient } from '../apps/api/src/generated/prisma-shop';

// ==============================================================================
// ShopControl — Script d'injection massif pour test de charge (100 000 produits)
// Usage : npx ts-node -r dotenv/config scripts/seed-load-test.ts [shopId] [count]
// ==============================================================================

const TARGET_COUNT = Number(process.argv[3]) || 100_000;
const BATCH_SIZE = 1_000;

async function run() {
  const controlPrisma = new ControlPrismaClient();

  const shopId = process.argv[2];
  let shop;
  if (shopId) {
    shop = await controlPrisma.shop.findUnique({ where: { id: shopId } });
  } else {
    shop = await controlPrisma.shop.findFirst({ where: { dbStatus: 'READY' } });
  }

  if (!shop) {
    console.error('[-] Aucune boutique active trouvée pour le test de charge.');
    process.exit(1);
  }

  console.log(`[+] Cible : Boutique '${shop.name}' (${shop.dbName})`);
  console.log(`[+] Objectif : Génération de ${TARGET_COUNT.toLocaleString()} produits par lots de ${BATCH_SIZE}...`);

  const dbUrl = process.env.DATABASE_URL?.replace(/\/[^/?]+(\?.*)?$/, `/${shop.dbName}$1`) ||
    `postgresql://shopcontrol:shopcontrol_dev_change_me@localhost:5433/${shop.dbName}?schema=public`;

  const shopPrisma = new ShopPrismaClient({
    datasources: { db: { url: dbUrl } },
  });

  // Récupérer ou créer une catégorie de test
  let category = await shopPrisma.category.findFirst();
  if (!category) {
    category = await shopPrisma.category.create({
      data: { name: 'Catégorie Test Charge' },
    });
  }

  const brands = ['Samsung', 'Apple', 'Nike', 'Zara', 'HP', 'Dell', 'Sony', 'Philips', 'Nestle', 'Unilever'];
  const prefixes = ['T-Shirt', 'Smartphone', 'Chaussures', 'Ordinateur', 'Savon', 'Café', 'Écouteurs', 'Sac', 'Robe', 'Montre'];

  const startTime = Date.now();
  let inserted = 0;

  for (let b = 0; b < TARGET_COUNT / BATCH_SIZE; b++) {
    const productsData = [];
    const balancesData = [];

    for (let i = 0; i < BATCH_SIZE; i++) {
      const idx = b * BATCH_SIZE + i + 1;
      const brand = brands[idx % brands.length];
      const prefix = prefixes[idx % prefixes.length];
      const prodId = `prod_bench_${idx}_${Date.now()}`;
      const sku = `SKU-LOAD-${String(idx).padStart(7, '0')}`;
      const barcode = `690${String(idx).padStart(9, '0')}1`;
      const name = `${prefix} ${brand} Pro Ultra Serie ${idx}`;

      productsData.push({
        id: prodId,
        categoryId: category.id,
        name,
        sku,
        barcode,
        brand,
        modelName: `Modèle ${idx}`,
        unit: 'PIECE',
        salePriceXof: 5000 + (idx % 50) * 500,
        costPriceXof: 3500 + (idx % 50) * 350,
        alertThreshold: 5,
        status: 'ACTIVE',
        isPinnedPos: idx <= 20,
      });

      balancesData.push({
        id: `bal_${prodId}`,
        productId: prodId,
        variantKey: 'BASE',
        physicalQty: 100 + (idx % 200),
        reservedQty: 0,
        fractionalRemainderMilli: 0,
      });
    }

    await shopPrisma.product.createMany({ data: productsData });
    await shopPrisma.stockBalance.createMany({ data: balancesData });

    inserted += BATCH_SIZE;
    const elapsedSec = ((Date.now() - startTime) / 1000).toFixed(1);
    const rate = Math.round(inserted / (Number(elapsedSec) || 1));
    console.log(`[+] ${inserted.toLocaleString()} / ${TARGET_COUNT.toLocaleString()} produits insérés (${rate} prod/s) - ${elapsedSec}s`);
  }

  console.log(`[✔] Test de charge : ${inserted.toLocaleString()} produits injectés avec succès en ${((Date.now() - startTime) / 1000).toFixed(1)}s !`);
  await shopPrisma.$disconnect();
  await controlPrisma.$disconnect();
}

run().catch((err) => {
  console.error('[-] Erreur lors du seed de test de charge:', err);
  process.exit(1);
});
