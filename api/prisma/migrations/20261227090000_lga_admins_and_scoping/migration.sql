-- LGA-based administration: each Admin manages one LGA, mentors and content belong to an LGA, and the Super Admin
-- has an on/off switch per LGA. Safe to run more than once.

-- 1. The LGA an Admin manages.
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "adminState" VARCHAR(100);
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "adminLga" VARCHAR(120);
CREATE INDEX IF NOT EXISTS "User_adminState_adminLga_idx" ON "User"("adminState", "adminLga");

-- 2. The LGA a mentor belongs to.
ALTER TABLE "CounsellorProfile" ADD COLUMN IF NOT EXISTS "state" VARCHAR(100);
ALTER TABLE "CounsellorProfile" ADD COLUMN IF NOT EXISTS "lga" VARCHAR(120);
CREATE INDEX IF NOT EXISTS "CounsellorProfile_state_lga_idx" ON "CounsellorProfile"("state", "lga");

-- 3. Content for one LGA (empty = every LGA, which is what all existing content stays).
ALTER TABLE "Resource" ADD COLUMN IF NOT EXISTS "state" VARCHAR(100);
ALTER TABLE "Resource" ADD COLUMN IF NOT EXISTS "lga" VARCHAR(120);
CREATE INDEX IF NOT EXISTS "Resource_state_lga_idx" ON "Resource"("state", "lga");
ALTER TABLE "Scholarship" ADD COLUMN IF NOT EXISTS "state" VARCHAR(100);
ALTER TABLE "Scholarship" ADD COLUMN IF NOT EXISTS "lga" VARCHAR(120);
CREATE INDEX IF NOT EXISTS "Scholarship_state_lga_idx" ON "Scholarship"("state", "lga");
ALTER TABLE "Grant" ADD COLUMN IF NOT EXISTS "state" VARCHAR(100);
ALTER TABLE "Grant" ADD COLUMN IF NOT EXISTS "lga" VARCHAR(120);
CREATE INDEX IF NOT EXISTS "Grant_state_lga_idx" ON "Grant"("state", "lga");
ALTER TABLE "NewsPost" ADD COLUMN IF NOT EXISTS "state" VARCHAR(100);
ALTER TABLE "NewsPost" ADD COLUMN IF NOT EXISTS "lga" VARCHAR(120);
CREATE INDEX IF NOT EXISTS "NewsPost_state_lga_idx" ON "NewsPost"("state", "lga");

-- 4. The LGA a mentor invitation is for.
ALTER TABLE "CounsellorInvitation" ADD COLUMN IF NOT EXISTS "state" VARCHAR(100);
ALTER TABLE "CounsellorInvitation" ADD COLUMN IF NOT EXISTS "lga" VARCHAR(120);

-- 5. The Super Admin's on/off switch per LGA. An LGA starts switched on if any of its LCDAs is enabled now
--    (after the 24 December update, that is Ikorodu only).
CREATE TABLE IF NOT EXISTS "PartnerLga" (
    "id" TEXT NOT NULL,
    "state" VARCHAR(100) NOT NULL,
    "lga" VARCHAR(120) NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "PartnerLga_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "PartnerLga_state_lga_key" ON "PartnerLga"("state", "lga");
INSERT INTO "PartnerLga" ("id", "state", "lga", "isActive", "updatedAt")
SELECT 'lga_' || md5("state" || '::' || "lga"), "state", "lga", bool_or("isActive"), CURRENT_TIMESTAMP
FROM "ServiceArea"
GROUP BY "state", "lga"
ON CONFLICT ("state", "lga") DO NOTHING;

-- 6. Mentors and open mentor invitations that already exist join Ikorodu, the only partner LGA so far.
--    The Super Admin can move any of them to another LGA. Admin accounts are not given an LGA here: they see
--    nothing until the Super Admin assigns them one.
UPDATE "CounsellorProfile" cp
SET "state" = ik."state", "lga" = ik."lga"
FROM (SELECT "state", "lga" FROM "ServiceArea" WHERE lower("state") = 'lagos' AND lower("lga") = 'ikorodu' LIMIT 1) ik
WHERE cp."lga" IS NULL;
UPDATE "CounsellorInvitation" ci
SET "state" = ik."state", "lga" = ik."lga"
FROM (SELECT "state", "lga" FROM "ServiceArea" WHERE lower("state") = 'lagos' AND lower("lga") = 'ikorodu' LIMIT 1) ik
WHERE ci."lga" IS NULL AND ci."acceptedAt" IS NULL;
