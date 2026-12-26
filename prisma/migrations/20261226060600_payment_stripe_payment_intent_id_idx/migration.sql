-- charge.refunded webhook lookup.
CREATE INDEX CONCURRENTLY "Payment_stripePaymentIntentId_idx" ON "Payment"("stripePaymentIntentId");
