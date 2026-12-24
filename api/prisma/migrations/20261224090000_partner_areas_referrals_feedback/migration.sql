-- 1. Partner areas: Mentorship+ is open for sign-up only in LGAs that have partnered with Dabyles. For now that is
--    Ikorodu LGA (all its LCDAs). Every other LGA/LCDA is switched off, not deleted, so the Super Admin can switch it
--    back on when a partnership starts. Existing members keep their accounts whatever their area.
UPDATE "ServiceArea"
SET "isActive" = (lower("state") = 'lagos' AND lower("lga") = 'ikorodu'), "updatedAt" = CURRENT_TIMESTAMP
WHERE "isActive" IS DISTINCT FROM (lower("state") = 'lagos' AND lower("lga") = 'ikorodu');

-- 2. Refer a friend: each person's own code (made the first time they open Refer a friend), and who invited whom.
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "referralCode" VARCHAR(12);
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "referredById" TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS "User_referralCode_key" ON "User"("referralCode");
CREATE INDEX IF NOT EXISTS "User_referredById_idx" ON "User"("referredById");
DO $$ BEGIN
  ALTER TABLE "User" ADD CONSTRAINT "User_referredById_fkey" FOREIGN KEY ("referredById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- 3. Mentors' feedback on the mentees they attended (one per completed appointment or discussion), for Reports.
CREATE TABLE IF NOT EXISTS "MenteeFeedback" (
    "id" TEXT NOT NULL,
    "counsellorId" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "appointmentId" TEXT,
    "discussionId" TEXT,
    "engagement" INTEGER NOT NULL,
    "progress" VARCHAR(30) NOT NULL,
    "notes" VARCHAR(2000) NOT NULL,
    "followUp" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "MenteeFeedback_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "MenteeFeedback_appointmentId_key" ON "MenteeFeedback"("appointmentId");
CREATE UNIQUE INDEX IF NOT EXISTS "MenteeFeedback_discussionId_key" ON "MenteeFeedback"("discussionId");
CREATE INDEX IF NOT EXISTS "MenteeFeedback_counsellorId_createdAt_idx" ON "MenteeFeedback"("counsellorId", "createdAt");
CREATE INDEX IF NOT EXISTS "MenteeFeedback_memberId_createdAt_idx" ON "MenteeFeedback"("memberId", "createdAt");
CREATE INDEX IF NOT EXISTS "MenteeFeedback_followUp_createdAt_idx" ON "MenteeFeedback"("followUp", "createdAt");
DO $$ BEGIN
  ALTER TABLE "MenteeFeedback" ADD CONSTRAINT "MenteeFeedback_counsellorId_fkey" FOREIGN KEY ("counsellorId") REFERENCES "CounsellorProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "MenteeFeedback" ADD CONSTRAINT "MenteeFeedback_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "MenteeFeedback" ADD CONSTRAINT "MenteeFeedback_appointmentId_fkey" FOREIGN KEY ("appointmentId") REFERENCES "Appointment"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "MenteeFeedback" ADD CONSTRAINT "MenteeFeedback_discussionId_fkey" FOREIGN KEY ("discussionId") REFERENCES "Discussion"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
