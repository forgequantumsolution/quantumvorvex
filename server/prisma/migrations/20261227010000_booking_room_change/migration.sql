-- CreateTable
CREATE TABLE "BookingRoomChange" (
    "id" TEXT NOT NULL,
    "bookingId" TEXT NOT NULL,
    "fromRoomId" TEXT NOT NULL,
    "fromRoomNumber" TEXT NOT NULL,
    "fromRoomType" TEXT,
    "fromBedNo" INTEGER,
    "fromRate" DOUBLE PRECISION NOT NULL,
    "toRoomId" TEXT NOT NULL,
    "toRoomNumber" TEXT NOT NULL,
    "toBedNo" INTEGER,
    "toRate" DOUBLE PRECISION NOT NULL,
    "units" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "charge" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "reason" TEXT,
    "changedBy" TEXT,
    "changedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BookingRoomChange_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "BookingRoomChange_bookingId_idx" ON "BookingRoomChange"("bookingId");

-- AddForeignKey
ALTER TABLE "BookingRoomChange" ADD CONSTRAINT "BookingRoomChange_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE CASCADE ON UPDATE CASCADE;
