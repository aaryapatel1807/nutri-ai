-- Turn 20 (P0-5): access-token denylist (logout invalidation) + Meal.source.
-- Safe to apply on a DB already converged with `prisma db push` (the
-- production path): every statement is IF NOT EXISTS, so re-applying is a
-- no-op. NOT yet applied to the live Neon DB locally — no DATABASE_URL on
-- this VM — it lands via the existing `prisma db push` in vercel-build on
-- the next deploy. Verify in Prisma Studio after deploy that the table and
-- column exist before relying on the logout-revocation path.
CREATE TABLE IF NOT EXISTS "RevokedToken" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "jtiHash" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "RevokedToken_jtiHash_key" UNIQUE ("jtiHash"),
  CONSTRAINT "RevokedToken_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "RevokedToken_userId_idx" ON "RevokedToken"("userId");
CREATE INDEX IF NOT EXISTS "RevokedToken_expiresAt_idx" ON "RevokedToken"("expiresAt");

ALTER TABLE "Meal" ADD COLUMN IF NOT EXISTS "source" TEXT;
