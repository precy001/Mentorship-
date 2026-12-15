-- Sign-up now asks people to accept the Terms & Conditions and User Policy Pack (and acknowledge its Privacy Notice).
-- The accepted version and the time are kept on the account. Accounts created before this have neither (NULL).
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "policyVersion" VARCHAR(20);
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "policyAcceptedAt" TIMESTAMP(3);
