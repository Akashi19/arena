ALTER TABLE "registration_payments" ADD COLUMN "transfer_fee" DECIMAL(12,2) NOT NULL DEFAULT 0;
ALTER TABLE "organizer_payouts" ADD COLUMN "transfer_fee" DECIMAL(12,2) NOT NULL DEFAULT 0;

-- Pagos del cobro centralizado aún sin liquidar: comisión de transferencia del 3 %
UPDATE "registration_payments" SET "transfer_fee" = ROUND("amount" * 0.03, 2)
WHERE "collection_mode" = 'PLATFORM' AND "payout_id" IS NULL;
