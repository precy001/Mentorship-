-- People now read "mentor" (and "mentoring") wherever the app used to say "counsellor" (and "counselling").
-- New notifications already use the new words. This rewrites text stored before the change, so older
-- notifications (for example the "Welcome to Mentorship+" message every member has) and the starter articles
-- match. Only wording changes: role values, table names and notification type codes stay as they are.

-- Notifications are written by the system, so every occurrence is reworded. \m marks the start of a word, so
-- "Counsellors" becomes "Mentors".
UPDATE "UserNotification"
SET
  "title" = regexp_replace(regexp_replace(regexp_replace(regexp_replace("title",
    '\mCounsellor', 'Mentor', 'g'), '\mcounsellor', 'mentor', 'g'),
    '\mCounselling\M', 'Mentoring', 'g'), '\mcounselling\M', 'mentoring', 'g'),
  "body" = regexp_replace(regexp_replace(regexp_replace(regexp_replace("body",
    '\mCounsellor', 'Mentor', 'g'), '\mcounsellor', 'mentor', 'g'),
    '\mCounselling\M', 'Mentoring', 'g'), '\mcounselling\M', 'mentoring', 'g')
WHERE "title" ~* 'counsel' OR "body" ~* 'counsel';

-- Starter articles: only the three sentences the app published, so anything an administrator wrote stays as is.
UPDATE "Resource"
SET "description" = replace(replace(replace("description",
  'Ask a teacher, mentor or counsellor to read it', 'Ask a teacher or mentor to read it'),
  'a Mentorship+ counsellor.', 'a Mentorship+ mentor.'),
  'a private discussion with a counsellor in the Support tab', 'a private discussion with a mentor in the Support tab')
WHERE "seedKey" IS NOT NULL AND "description" LIKE '%counsellor%';
