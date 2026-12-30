-- One row per accepted QuickPay payment for a laundry/shower use.
CREATE TABLE "service_card_payments" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "quickpayId" TEXT NOT NULL,
    "orderId" TEXT,
    "serviceKind" TEXT NOT NULL,
    "serviceId" INTEGER NOT NULL,
    "label" TEXT NOT NULL,
    "amount" REAL,
    "extension" BOOLEAN NOT NULL DEFAULT false,
    "undelivered" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "service_card_payments_quickpayId_key" ON "service_card_payments"("quickpayId");
CREATE INDEX "service_card_payments_createdAt_idx" ON "service_card_payments"("createdAt");
CREATE INDEX "service_card_payments_serviceKind_serviceId_idx" ON "service_card_payments"("serviceKind", "serviceId");
