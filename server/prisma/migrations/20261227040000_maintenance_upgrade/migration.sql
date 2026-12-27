-- Maintenance: common areas, PG beds, due dates, work done, cost, planned work.
ALTER TABLE "MaintenanceRequest" ALTER COLUMN "roomId" DROP NOT NULL;
ALTER TABLE "MaintenanceRequest"
  ADD COLUMN IF NOT EXISTS "area" TEXT,
  ADD COLUMN IF NOT EXISTS "bedNo" INTEGER,
  ADD COLUMN IF NOT EXISTS "blocksRoom" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "dueAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "startedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "resolution" TEXT,
  ADD COLUMN IF NOT EXISTS "cost" DOUBLE PRECISION NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "vendor" TEXT,
  ADD COLUMN IF NOT EXISTS "expenseId" TEXT,
  ADD COLUMN IF NOT EXISTS "scheduleId" TEXT;
ALTER TABLE "MaintenanceNote" ADD COLUMN IF NOT EXISTS "kind" TEXT NOT NULL DEFAULT 'note';
ALTER TABLE "MaintenanceSchedule"
  ADD COLUMN IF NOT EXISTS "notes" TEXT,
  ADD COLUMN IF NOT EXISTS "active" BOOLEAN NOT NULL DEFAULT true;

-- Rooms already out of service keep their open tickets as the reason.
UPDATE "MaintenanceRequest" m SET "blocksRoom" = true
  FROM "Room" r
 WHERE r.id = m."roomId" AND r.status = 'maintenance' AND m.status <> 'Resolved';

-- Fix-by time for tickets still open, from their priority.
UPDATE "MaintenanceRequest" SET "dueAt" = "createdAt" + CASE priority
    WHEN 'Urgent' THEN INTERVAL '4 hours' WHEN 'High' THEN INTERVAL '1 day'
    WHEN 'Low' THEN INTERVAL '7 days' ELSE INTERVAL '3 days' END
 WHERE "dueAt" IS NULL AND status <> 'Resolved';
