import http from 'k6/http';
import { check, sleep } from 'k6';
import { Counter, Rate, Trend } from 'k6/metrics';

// ==============================================================================
// ShopControl — Test de charge k6 (2 000 utilisateurs concurrents)
// Lancement : k6 run scripts/load-test.k6.js -e API_URL=http://localhost:4000 -e SHOP_ID=<id>
// ==============================================================================

const searchTrend = new Trend('search_duration_ms');
const saleTrend = new Trend('sale_duration_ms');
const stockTrend = new Trend('stock_duration_ms');
const errorRate = new Rate('errors');

export const options = {
  stages: [
    { duration: '30s', target: 500 },  // Montée à 500 VUs
    { duration: '1m', target: 2000 },  // Pic à 2 000 VUs
    { duration: '2m', target: 2000 },  // Maintien à 2 000 VUs
    { duration: '30s', target: 0 },    // Descente
  ],
  thresholds: {
    // 0 erreur admissible (seuil max 0.1% sous charge extrême)
    errors: ['rate<0.001'],
    // Recherche produit < 300 ms (p95) grâce aux index GIN pg_trgm
    search_duration_ms: ['p(95)<300'],
    // Création de vente atomique POS < 500 ms (p95)
    sale_duration_ms: ['p(95)<500'],
    // Consultation stock < 300 ms (p95)
    stock_duration_ms: ['p(95)<300'],
  },
};

const API_BASE = __ENV.API_URL || 'http://localhost:4000/api/v1';
const SHOP_ID = __ENV.SHOP_ID || 'shop-test-id';
const AUTH_TOKEN = __ENV.AUTH_TOKEN || '';

const searchTerms = ['Samsung', 'Apple', 'Nike', 'T-Shirt', 'Chaussures', 'Ultra', 'Pro', 'Serie', 'Sony', 'Café'];

export default function () {
  const headers = {
    'Content-Type': 'application/json',
    'X-Shop-Id': SHOP_ID,
  };
  if (AUTH_TOKEN) {
    headers['Authorization'] = `Bearer ${AUTH_TOKEN}`;
  }

  // 1. Scénario : Recherche produit plein texte (Index pg_trgm)
  const term = searchTerms[Math.floor(Math.random() * searchTerms.length)];
  const searchRes = http.get(`${API_BASE}/shops/${SHOP_ID}/products?search=${term}&limit=50`, {
    headers,
    tags: { name: 'search_products' },
  });

  searchTrend.add(searchRes.timings.duration);
  const searchOk = check(searchRes, {
    'Recherche status 200': (r) => r.status === 200,
    'Recherche rapide < 300ms': (r) => r.timings.duration < 300,
  });
  if (!searchOk) errorRate.add(1);

  sleep(0.5);

  // 2. Scénario : Consultation du stock et alertes
  const stockRes = http.get(`${API_BASE}/shops/${SHOP_ID}/stock/alerts`, {
    headers,
    tags: { name: 'stock_alerts' },
  });

  stockTrend.add(stockRes.timings.duration);
  const stockOk = check(stockRes, {
    'Stock alerts status 200': (r) => r.status === 200,
  });
  if (!stockOk) errorRate.add(1);

  sleep(0.5);

  // 3. Scénario : Vente POS comptoir (si authentifié)
  if (AUTH_TOKEN) {
    const salePayload = JSON.stringify({
      clientOperationId: `k6-${__VU}-${__ITER}-${Date.now()}`,
      taxMode: 'NONE',
      taxRate: 0,
      globalDiscountPercent: 0,
      globalDiscountAmountXof: 0,
      lines: [
        {
          productId: 'prod_test_id',
          quantity: 1,
          unitPriceXof: 5000,
          discountPercent: 0,
          discountAmountXof: 0,
        },
      ],
      payments: [
        {
          paymentMethodCode: 'CASH',
          amountXof: 5000,
        },
      ],
    });

    const saleRes = http.post(`${API_BASE}/shops/${SHOP_ID}/sales`, salePayload, {
      headers,
      tags: { name: 'create_sale' },
    });

    saleTrend.add(saleRes.timings.duration);
    const saleOk = check(saleRes, {
      'Vente status 201': (r) => r.status === 201,
      'Vente rapide < 500ms': (r) => r.timings.duration < 500,
    });
    if (!saleOk) errorRate.add(1);
  }

  sleep(1);
}
