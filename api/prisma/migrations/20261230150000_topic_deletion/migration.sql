-- Mentoring topics can be deleted (December 2026 review).
-- The Super Admin deletes a topic for everyone: it is marked deleted rather than removed, so past discussions and
-- appointments keep their topic. An LGA admin deletes a shared topic for their own LGA only (TopicAreaRemoval).

ALTER TABLE "CounsellingTopic" ADD COLUMN IF NOT EXISTS "deletedAt" TIMESTAMP(3);

CREATE TABLE IF NOT EXISTS "TopicAreaRemoval" (
    "id" TEXT NOT NULL,
    "topicId" TEXT NOT NULL,
    "state" VARCHAR(100) NOT NULL,
    "lga" VARCHAR(120) NOT NULL,
    "removedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TopicAreaRemoval_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "TopicAreaRemoval_topicId_state_lga_key" ON "TopicAreaRemoval"("topicId", "state", "lga");
CREATE INDEX IF NOT EXISTS "TopicAreaRemoval_state_lga_idx" ON "TopicAreaRemoval"("state", "lga");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'TopicAreaRemoval_topicId_fkey') THEN
    ALTER TABLE "TopicAreaRemoval" ADD CONSTRAINT "TopicAreaRemoval_topicId_fkey" FOREIGN KEY ("topicId") REFERENCES "CounsellingTopic"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
