-- Réduction du délai de grâce impayé de 7 jours à 4 jours
ALTER TABLE "merchant_subscriptions"
  ALTER COLUMN "auto_suspend_grace_days" SET DEFAULT 4;

UPDATE "merchant_subscriptions"
  SET "auto_suspend_grace_days" = 4
  WHERE "auto_suspend_grace_days" = 7;

UPDATE "merchants" m
  SET "grace_period_ends_at" = s."current_period_end" + INTERVAL '4 days'
  FROM "merchant_subscriptions" s
  WHERE s."merchant_id" = m."id"
    AND m."status" = 'PAST_DUE'
    AND m."grace_period_ends_at" IS NOT NULL;
