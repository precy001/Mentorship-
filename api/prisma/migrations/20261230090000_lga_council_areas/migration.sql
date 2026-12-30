-- The 20 LGAs' own council areas (the part of each LGA that isn't in one of its LCDAs, e.g. Ikorodu town), and
-- Eti-Osa East LCDA, which the original list left out. With the other 36 LCDAs they make Lagos's 57 LGAs/LCDAs,
-- which sign-up now shows in one searchable list.
--
-- Safe and repeatable: an area that already exists is left exactly as it is (ON CONFLICT DO NOTHING), and nothing
-- is deleted. A new area starts switched on only if its LGA is switched on (the Super Admin's PartnerLga switch),
-- so it follows the same partner rule as the LGA's LCDAs. Keep these rows in sync with
-- prisma/data/service-areas.ts (LGA_COUNCIL_AREAS, MISSING_LCDAS).
INSERT INTO "ServiceArea" ("id", "state", "lga", "lcda", "isActive", "createdAt", "updatedAt")
SELECT 'sa_' || substr(md5(v."state" || '|' || v."lga" || '|' || v."lcda"), 1, 24), v."state", v."lga", v."lcda",
       COALESCE((SELECT p."isActive" FROM "PartnerLga" p WHERE p."state" = v."state" AND p."lga" = v."lga"), false),
       CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM (VALUES
  ('Lagos', 'Agege', 'Agege Local Government'),
  ('Lagos', 'Ajeromi-Ifelodun', 'Ajeromi-Ifelodun Local Government'),
  ('Lagos', 'Alimosho', 'Alimosho Local Government'),
  ('Lagos', 'Amuwo-Odofin', 'Amuwo-Odofin Local Government'),
  ('Lagos', 'Apapa', 'Apapa Local Government'),
  ('Lagos', 'Badagry', 'Badagry Local Government'),
  ('Lagos', 'Epe', 'Epe Local Government'),
  ('Lagos', 'Eti-Osa', 'Eti-Osa Local Government'),
  ('Lagos', 'Ibeju-Lekki', 'Ibeju-Lekki Local Government'),
  ('Lagos', 'Ifako-Ijaiye', 'Ifako-Ijaiye Local Government'),
  ('Lagos', 'Ikeja', 'Ikeja Local Government'),
  ('Lagos', 'Ikorodu', 'Ikorodu Local Government'),
  ('Lagos', 'Kosofe', 'Kosofe Local Government'),
  ('Lagos', 'Lagos Island', 'Lagos Island Local Government'),
  ('Lagos', 'Lagos Mainland', 'Lagos Mainland Local Government'),
  ('Lagos', 'Mushin', 'Mushin Local Government'),
  ('Lagos', 'Ojo', 'Ojo Local Government'),
  ('Lagos', 'Oshodi-Isolo', 'Oshodi-Isolo Local Government'),
  ('Lagos', 'Shomolu', 'Shomolu Local Government'),
  ('Lagos', 'Surulere', 'Surulere Local Government'),
  ('Lagos', 'Eti-Osa', 'Eti-Osa East LCDA')
) AS v("state", "lga", "lcda")
ON CONFLICT ("state", "lga", "lcda") DO NOTHING;
