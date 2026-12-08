-- Ajout des tarifs de gros par seuil de quantité sur les produits
ALTER TABLE "products"
  ADD COLUMN IF NOT EXISTS "wholesale_price_xof" INTEGER,
  ADD COLUMN IF NOT EXISTS "wholesale_min_qty" INTEGER;
