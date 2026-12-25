-- Stockage optionnel du SMS complet collé et indicateur de dépôt kiosque / opérateur externe
ALTER TABLE "subscription_renewal_requests"
  ADD COLUMN IF NOT EXISTS "payment_proof_text" VARCHAR(800),
  ADD COLUMN IF NOT EXISTS "is_external_payment" BOOLEAN NOT NULL DEFAULT false;
