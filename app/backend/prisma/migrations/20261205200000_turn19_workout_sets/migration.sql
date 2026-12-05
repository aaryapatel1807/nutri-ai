-- Turn 19 (P0-4): per-set workout logging.
-- Safe to apply on a DB already converged with `prisma db push` (the
-- production path): every statement is IF NOT EXISTS, so re-applying is a
-- no-op. NOT yet applied to the live Neon DB locally — no DATABASE_URL on
-- this VM — it lands via the existing `prisma db push` in vercel-build on
-- the next deploy. Verify in Prisma Studio after deploy that the table
-- exists before relying on the per-set history path.
CREATE TABLE IF NOT EXISTS "WorkoutSet" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "workoutExerciseId" TEXT NOT NULL,
  "setNumber" INTEGER NOT NULL,
  "weight" DOUBLE PRECISION,
  "reps" INTEGER,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "WorkoutSet_workoutExerciseId_fkey" FOREIGN KEY ("workoutExerciseId") REFERENCES "WorkoutExercise"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "WorkoutSet_workoutExerciseId_setNumber_idx" ON "WorkoutSet"("workoutExerciseId", "setNumber");
