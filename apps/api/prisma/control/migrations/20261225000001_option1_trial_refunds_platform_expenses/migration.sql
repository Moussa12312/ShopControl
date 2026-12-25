-- Migration: Option 1 (7-day refundable trial guarantee, subscription cancellation/refunds, partner 7-day hold, platform expenses)

ALTER TABLE "platform_plan_configs"
  ALTER COLUMN "trial_days" SET DEFAULT 7;

UPDATE "platform_plan_configs"
SET "trial_days" = 7
WHERE "trial_days" = 14;

ALTER TABLE "partner_program_settings"
  ALTER COLUMN "commission_hold_days" SET DEFAULT 7;

UPDATE "partner_program_settings"
SET "commission_hold_days" = 7
WHERE "id" = 'DEFAULT' AND "commission_hold_days" = 0;

ALTER TABLE "merchant_subscriptions"
  ADD COLUMN IF NOT EXISTS "guarantee_ends_at" TIMESTAMPTZ(6),
  ADD COLUMN IF NOT EXISTS "cancelled_at" TIMESTAMPTZ(6),
  ADD COLUMN IF NOT EXISTS "cancellation_reason" VARCHAR(500),
  ADD COLUMN IF NOT EXISTS "refund_status" VARCHAR(24) NOT NULL DEFAULT 'NONE',
  ADD COLUMN IF NOT EXISTS "refund_amount_xof" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "refund_account_phone" VARCHAR(60),
  ADD COLUMN IF NOT EXISTS "refund_reference" VARCHAR(120),
  ADD COLUMN IF NOT EXISTS "refunded_at" TIMESTAMPTZ(6),
  ADD COLUMN IF NOT EXISTS "refunded_by_user_id" UUID;

CREATE TABLE IF NOT EXISTS "platform_expenses" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "category" VARCHAR(24) NOT NULL,
  "label" VARCHAR(160) NOT NULL,
  "amount_xof" INTEGER NOT NULL,
  "billing_period" VARCHAR(60),
  "notes" VARCHAR(300),
  "incurred_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "recorded_by_user_id" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "platform_expenses_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "platform_expenses_category_incurred_at_idx"
  ON "platform_expenses"("category", "incurred_at");
