-- AlterEnum
ALTER TYPE "UserRole" ADD VALUE 'PARTNER';

-- AlterTable
ALTER TABLE "users" ADD COLUMN "must_change_password" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "platform_payments" ADD COLUMN "is_refunded_or_cancelled" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "partner_program_settings" (
    "id" VARCHAR(16) NOT NULL DEFAULT 'DEFAULT',
    "commission_rate_bps" INTEGER NOT NULL DEFAULT 2000,
    "min_withdrawal_xof" INTEGER NOT NULL DEFAULT 10000,
    "commission_hold_days" INTEGER NOT NULL DEFAULT 0,
    "processing_delay_label" VARCHAR(80) NOT NULL DEFAULT '48 à 72 heures ouvrables',
    "is_registration_open" BOOLEAN NOT NULL DEFAULT true,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "partner_program_settings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "partners" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "partner_code" VARCHAR(32) NOT NULL,
    "full_name" VARCHAR(120) NOT NULL,
    "phone" VARCHAR(30) NOT NULL,
    "email" VARCHAR(160) NOT NULL,
    "city" VARCHAR(80) NOT NULL,
    "status" VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
    "status_reason" VARCHAR(400),
    "kyc_status" VARCHAR(20) NOT NULL DEFAULT 'NOT_SUBMITTED',
    "kyc_id_type" VARCHAR(24),
    "kyc_id_number" VARCHAR(60),
    "kyc_document_url" VARCHAR(500),
    "kyc_back_url" VARCHAR(500),
    "kyc_submitted_at" TIMESTAMPTZ(6),
    "kyc_reviewed_at" TIMESTAMPTZ(6),
    "kyc_reviewed_by_user_id" UUID,
    "kyc_rejection_reason" VARCHAR(400),
    "payout_method_code" VARCHAR(32),
    "payout_account_name" VARCHAR(120),
    "payout_account_number" VARCHAR(60),
    "fraud_flags_count" INTEGER NOT NULL DEFAULT 0,
    "last_fraud_note" VARCHAR(400),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "partners_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "partner_wallets" (
    "id" UUID NOT NULL,
    "partner_id" UUID NOT NULL,
    "pending_balance_xof" INTEGER NOT NULL DEFAULT 0,
    "available_balance_xof" INTEGER NOT NULL DEFAULT 0,
    "withdrawing_balance_xof" INTEGER NOT NULL DEFAULT 0,
    "paid_total_xof" INTEGER NOT NULL DEFAULT 0,
    "lifetime_earned_xof" INTEGER NOT NULL DEFAULT 0,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "partner_wallets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "partner_referrals" (
    "id" UUID NOT NULL,
    "partner_id" UUID NOT NULL,
    "merchant_id" UUID NOT NULL,
    "acquisition_method" VARCHAR(24) NOT NULL,
    "referral_code_used" VARCHAR(32) NOT NULL,
    "status" VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
    "prospect_city" VARCHAR(80),
    "prospect_district" VARCHAR(120),
    "planned_shops_count" INTEGER NOT NULL DEFAULT 1,
    "attribution_proof" JSONB NOT NULL,
    "attributed_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "locked_forever" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "partner_referrals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "partner_commissions" (
    "id" UUID NOT NULL,
    "reference" VARCHAR(48) NOT NULL,
    "partner_id" UUID NOT NULL,
    "referral_id" UUID NOT NULL,
    "merchant_id" UUID NOT NULL,
    "platform_payment_id" UUID NOT NULL,
    "gross_amount_xof" INTEGER NOT NULL,
    "rate_bps" INTEGER NOT NULL DEFAULT 2000,
    "commission_xof" INTEGER NOT NULL,
    "plan_code" VARCHAR(32),
    "billing_cycle" VARCHAR(24),
    "is_direct_sale_one_time" BOOLEAN NOT NULL DEFAULT false,
    "status" VARCHAR(20) NOT NULL DEFAULT 'AVAILABLE',
    "available_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "withdrawal_id" UUID,
    "paid_at" TIMESTAMPTZ(6),
    "cancelled_reason" VARCHAR(300),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "partner_commissions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "partner_withdrawals" (
    "id" UUID NOT NULL,
    "reference" VARCHAR(48) NOT NULL,
    "partner_id" UUID NOT NULL,
    "amount_xof" INTEGER NOT NULL,
    "payment_method_code" VARCHAR(32) NOT NULL,
    "account_name" VARCHAR(120) NOT NULL,
    "account_number" VARCHAR(60) NOT NULL,
    "status" VARCHAR(20) NOT NULL DEFAULT 'PENDING',
    "partner_note" VARCHAR(300),
    "admin_note" VARCHAR(400),
    "reviewed_by_user_id" UUID,
    "reviewed_at" TIMESTAMPTZ(6),
    "paid_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "partner_withdrawals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "partner_payments" (
    "id" UUID NOT NULL,
    "reference" VARCHAR(48) NOT NULL,
    "partner_id" UUID NOT NULL,
    "withdrawal_id" UUID NOT NULL,
    "amount_xof" INTEGER NOT NULL,
    "payment_method_code" VARCHAR(32) NOT NULL,
    "external_tx_ref" VARCHAR(120),
    "proof_note" VARCHAR(400),
    "paid_by_user_id" UUID NOT NULL,
    "paid_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "partner_payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "partner_disputes" (
    "id" UUID NOT NULL,
    "partner_id" UUID NOT NULL,
    "merchant_id" UUID,
    "merchant_phone_or_name" VARCHAR(160) NOT NULL,
    "reason" VARCHAR(600) NOT NULL,
    "evidence_note" VARCHAR(600),
    "status" VARCHAR(24) NOT NULL DEFAULT 'OPEN',
    "admin_resolution_note" VARCHAR(500),
    "resolved_by_user_id" UUID,
    "resolved_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "partner_disputes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "partner_audit_logs" (
    "id" UUID NOT NULL,
    "partner_id" UUID,
    "actor_user_id" UUID,
    "actor_role" VARCHAR(24),
    "action" VARCHAR(80) NOT NULL,
    "entity_type" VARCHAR(60) NOT NULL,
    "entity_id" VARCHAR(120),
    "before_data" JSONB,
    "after_data" JSONB,
    "reason" VARCHAR(500),
    "ip_address" VARCHAR(64),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "partner_audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "partners_user_id_key" ON "partners"("user_id");
CREATE UNIQUE INDEX "partners_partner_code_key" ON "partners"("partner_code");
CREATE UNIQUE INDEX "partners_phone_key" ON "partners"("phone");
CREATE UNIQUE INDEX "partners_email_key" ON "partners"("email");
CREATE INDEX "partners_status_idx" ON "partners"("status");
CREATE INDEX "partners_kyc_status_idx" ON "partners"("kyc_status");
CREATE INDEX "partners_created_at_idx" ON "partners"("created_at");

-- CreateIndex
CREATE UNIQUE INDEX "partner_wallets_partner_id_key" ON "partner_wallets"("partner_id");

-- CreateIndex
CREATE UNIQUE INDEX "partner_referrals_merchant_id_key" ON "partner_referrals"("merchant_id");
CREATE INDEX "partner_referrals_partner_id_attributed_at_idx" ON "partner_referrals"("partner_id", "attributed_at");
CREATE INDEX "partner_referrals_status_idx" ON "partner_referrals"("status");

-- CreateIndex
CREATE UNIQUE INDEX "partner_commissions_reference_key" ON "partner_commissions"("reference");
CREATE UNIQUE INDEX "partner_commissions_platform_payment_id_key" ON "partner_commissions"("platform_payment_id");
CREATE INDEX "partner_commissions_partner_id_status_idx" ON "partner_commissions"("partner_id", "status");
CREATE INDEX "partner_commissions_merchant_id_created_at_idx" ON "partner_commissions"("merchant_id", "created_at");
CREATE INDEX "partner_commissions_withdrawal_id_idx" ON "partner_commissions"("withdrawal_id");
CREATE INDEX "partner_commissions_status_available_at_idx" ON "partner_commissions"("status", "available_at");

-- CreateIndex
CREATE UNIQUE INDEX "partner_withdrawals_reference_key" ON "partner_withdrawals"("reference");
CREATE INDEX "partner_withdrawals_partner_id_status_idx" ON "partner_withdrawals"("partner_id", "status");
CREATE INDEX "partner_withdrawals_status_created_at_idx" ON "partner_withdrawals"("status", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "partner_payments_reference_key" ON "partner_payments"("reference");
CREATE UNIQUE INDEX "partner_payments_withdrawal_id_key" ON "partner_payments"("withdrawal_id");
CREATE INDEX "partner_payments_partner_id_paid_at_idx" ON "partner_payments"("partner_id", "paid_at");

-- CreateIndex
CREATE INDEX "partner_disputes_partner_id_created_at_idx" ON "partner_disputes"("partner_id", "created_at");
CREATE INDEX "partner_disputes_status_created_at_idx" ON "partner_disputes"("status", "created_at");

-- CreateIndex
CREATE INDEX "partner_audit_logs_partner_id_created_at_idx" ON "partner_audit_logs"("partner_id", "created_at");
CREATE INDEX "partner_audit_logs_action_created_at_idx" ON "partner_audit_logs"("action", "created_at");

-- AddForeignKey
ALTER TABLE "partners" ADD CONSTRAINT "partners_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "partner_wallets" ADD CONSTRAINT "partner_wallets_partner_id_fkey" FOREIGN KEY ("partner_id") REFERENCES "partners"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "partner_referrals" ADD CONSTRAINT "partner_referrals_partner_id_fkey" FOREIGN KEY ("partner_id") REFERENCES "partners"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "partner_referrals" ADD CONSTRAINT "partner_referrals_merchant_id_fkey" FOREIGN KEY ("merchant_id") REFERENCES "merchants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "partner_commissions" ADD CONSTRAINT "partner_commissions_partner_id_fkey" FOREIGN KEY ("partner_id") REFERENCES "partners"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "partner_commissions" ADD CONSTRAINT "partner_commissions_referral_id_fkey" FOREIGN KEY ("referral_id") REFERENCES "partner_referrals"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "partner_commissions" ADD CONSTRAINT "partner_commissions_merchant_id_fkey" FOREIGN KEY ("merchant_id") REFERENCES "merchants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "partner_commissions" ADD CONSTRAINT "partner_commissions_platform_payment_id_fkey" FOREIGN KEY ("platform_payment_id") REFERENCES "platform_payments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "partner_commissions" ADD CONSTRAINT "partner_commissions_withdrawal_id_fkey" FOREIGN KEY ("withdrawal_id") REFERENCES "partner_withdrawals"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "partner_withdrawals" ADD CONSTRAINT "partner_withdrawals_partner_id_fkey" FOREIGN KEY ("partner_id") REFERENCES "partners"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "partner_payments" ADD CONSTRAINT "partner_payments_partner_id_fkey" FOREIGN KEY ("partner_id") REFERENCES "partners"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "partner_payments" ADD CONSTRAINT "partner_payments_withdrawal_id_fkey" FOREIGN KEY ("withdrawal_id") REFERENCES "partner_withdrawals"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "partner_disputes" ADD CONSTRAINT "partner_disputes_partner_id_fkey" FOREIGN KEY ("partner_id") REFERENCES "partners"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "partner_disputes" ADD CONSTRAINT "partner_disputes_merchant_id_fkey" FOREIGN KEY ("merchant_id") REFERENCES "merchants"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "partner_audit_logs" ADD CONSTRAINT "partner_audit_logs_partner_id_fkey" FOREIGN KEY ("partner_id") REFERENCES "partners"("id") ON DELETE SET NULL ON UPDATE CASCADE;
