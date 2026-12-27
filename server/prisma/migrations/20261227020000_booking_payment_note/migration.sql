-- CreateTable
CREATE TABLE "BookingPaymentNote" (
    "id" TEXT NOT NULL,
    "bookingId" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'other',
    "amount" DOUBLE PRECISION,
    "note" TEXT NOT NULL,
    "createdById" TEXT,
    "createdByName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BookingPaymentNote_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "BookingPaymentNote_bookingId_idx" ON "BookingPaymentNote"("bookingId");

-- AddForeignKey
ALTER TABLE "BookingPaymentNote" ADD CONSTRAINT "BookingPaymentNote_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE CASCADE ON UPDATE CASCADE;
