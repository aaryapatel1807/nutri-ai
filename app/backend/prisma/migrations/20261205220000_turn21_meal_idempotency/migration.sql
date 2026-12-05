-- Turn 21: meal-creation idempotency keys (duplicate-logging bug).
-- Safe to apply on a DB already converged with `prisma db push` (the
-- production path): every statement is IF NOT EXISTS, so re-applying is a
-- no-op. Lands via the existing `prisma db push` in vercel-build on the
-- next deploy. Verify in Prisma Studio after deploy that the table exists.
CREATE TABLE IF NOT EXISTS "MealIdempotency" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "userId" TEXT NOT NULL,
  "key" TEXT NOT NULL,
  "mealId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "MealIdempotency_userId_key_key" UNIQUE ("userId", "key"),
  CONSTRAINT "MealIdempotency_mealId_key" UNIQUE ("mealId"),
  CONSTRAINT "MealIdempotency_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "MealIdempotency_mealId_fkey" FOREIGN KEY ("mealId") REFERENCES "Meal"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "MealIdempotency_mealId_idx" ON "MealIdempotency"("mealId");
