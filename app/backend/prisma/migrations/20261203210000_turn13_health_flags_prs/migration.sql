-- Turn 13 (P0): coach safety health flags + server-side personal records.
-- Safe to apply on a DB already converged with `prisma db push` (the
-- production path): every statement is IF NOT EXISTS, so re-applying is a
-- no-op. NOT yet applied to the live Neon DB locally — no DATABASE_URL on
-- this VM — it lands via the existing `prisma db push` in vercel-build on
-- the next deploy. Verify in Prisma Studio after deploy that the three
-- columns and the table exist before relying on the gated-targets path.
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "isPregnant" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "hasDiabetes" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "hasEatingDisorder" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS "PersonalRecord" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "userId" TEXT NOT NULL,
  "exercise" TEXT NOT NULL,
  "weight" DOUBLE PRECISION NOT NULL,
  "reps" INTEGER NOT NULL,
  "oneRM" DOUBLE PRECISION NOT NULL,
  "date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PersonalRecord_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "PersonalRecord_userId_exercise_key" UNIQUE ("userId", "exercise")
);
CREATE INDEX IF NOT EXISTS "PersonalRecord_userId_idx" ON "PersonalRecord"("userId");
