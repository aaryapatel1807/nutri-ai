-- Turn 14 (P1): onboarding target + pace, meal-plan sync, email verification.
-- Safe to apply on a DB already converged with `prisma db push` (the
-- production path): every statement is IF NOT EXISTS, so re-applying is a
-- no-op. NOT yet applied to the live Neon DB locally — no DATABASE_URL on
-- this VM — it lands via the existing `prisma db push` in vercel-build on
-- the next deploy. Verify in Prisma Studio after deploy that the columns
-- and the table exist before relying on the verify-email / plan-sync paths.
--
-- Dropping the goal defaults is deliberate: the old @default(2000/150/250/65)
-- silently gave every new account a flat 2,000 kcal target before onboarding
-- ran. Existing rows keep their stored values; new rows get NULL until
-- onboarding computes real targets (Mifflin + floor + diet split).
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "targetWeightPace" DOUBLE PRECISION;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "activeMealPlanId" INTEGER;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "emailVerified" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "User" ALTER COLUMN "calorieGoal" DROP DEFAULT;
ALTER TABLE "User" ALTER COLUMN "proteinGoal" DROP DEFAULT;
ALTER TABLE "User" ALTER COLUMN "carbGoal" DROP DEFAULT;
ALTER TABLE "User" ALTER COLUMN "fatGoal" DROP DEFAULT;

CREATE TABLE IF NOT EXISTS "EmailVerificationToken" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "userId" TEXT NOT NULL,
  "tokenHash" TEXT NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "usedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "EmailVerificationToken_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "EmailVerificationToken_tokenHash_key" UNIQUE ("tokenHash")
);
CREATE INDEX IF NOT EXISTS "EmailVerificationToken_userId_idx" ON "EmailVerificationToken"("userId");
