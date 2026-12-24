# Mentorship+ update: partner LGAs, Refer a friend, mentor feedback and Reports

This ZIP holds only the files that are new or changed since your last update (the policy pack). Unzip it over the
project folder and let it replace files. Nothing else in the app was removed or changed.

## What's new

### 1. Sign-up only in partner LGAs (Ikorodu for now)
- When the server update is deployed, every LGA/LCDA is switched off except the five Ikorodu LCDAs
  (Igbogbo-Baiyeku, Ijede, Ikorodu North, Ikorodu West, Imota). This happens once, at deploy time.
- Nothing is deleted. Members who already registered in other areas keep their accounts and details.
- On the sign-up screen, Ikorodu is selected for the person (it's the only open LGA), so they go straight to
  choosing their LCDA. A note explains that sign-up is open in areas that have partnered with Dabyles.
- A new database (fresh seed) also starts with only Ikorodu switched on.

### 2 and 3. Only the Super Admin (Dabyles) manages LGAs and LCDAs
- Super Admin: under **Platform**, can add an LCDA, add a new LGA, enable or disable, rename, delete an LCDA, and
  **Delete LGA** (new). Delete LGA appears once every LCDA in that LGA is disabled.
- Admin: sees the same list as read-only, with a note that only the Super Admin can change it.
- The server enforces this too: an Admin who calls these actions directly gets "forbidden".

### 4. (Not in your list)
Your list went from 3 to 5. If item 4 was meant to be something, send it and I'll add it.

### 5. Refer a friend
- Everyone gets a personal 8-character code (for example `K7PQ 4ZMB`) the first time they open **Refer a friend**.
- Where to find it: a card on the member Home screen, the member Profile, and the mentor workspace.
- **WhatsApp** opens WhatsApp with a ready message, and the person picks who to send it to. **Share** opens the
  phone's share sheet (SMS, email and other apps).
- The message has a link (`…/api/v1/r/CODE`). The link opens a small web page with the code, a
  "Get the Mentorship+ app" button (if you set `APP_DOWNLOAD_URL`, see below), and a button that opens sign-up in
  the app with the code already filled in.
- Sign-up has a new optional **Referral code** field. A wrong code is caught with a clear message; leaving it empty
  is fine.
- When a referred friend confirms their email, the person who invited them gets a notification.
- The Refer screen shows how many friends joined, and how many are still to confirm their email.

### 6. Mentor feedback on mentees, and Reports
- Mentor workspace: a new **Mentee feedback** section lists each completed appointment and completed discussion of
  theirs that has no feedback yet. For each one the mentor gives:
  - engagement, from 1 to 5 stars;
  - progress: Good progress, Some progress, or Needs support;
  - notes (required);
  - an optional **flag for follow-up** by an administrator.
- Mentees never see this feedback.
- Admin and Super Admin: a new **Reports** section (also linked from Overview) for 7 days, 30 days, 90 days or
  12 months:
  - totals: sessions completed, feedback given and still waiting, items flagged for follow-up, average engagement,
    member ratings, and friends referred;
  - mentor feedback, with a progress breakdown, a **Follow-up only** filter, and each note in full;
  - mentors: overall rating, plus sessions, feedback given and new ratings in the period;
  - what members wrote about their mentors (the existing ratings; approving or rejecting still happens under
    Mentoring);
  - Refer a friend totals and the top referrers;
  - **Share this summary**, which sends the totals as text. It never includes mentors' private notes.

## How to apply

Do the steps in this order, so the app never calls server features that aren't live yet.

1. **Unzip** this file into your project folder (`mentorship-plus`), replacing files.

2. **Server (Render).** Commit and push as usual so Render redeploys the API. Then apply the database change once:

   ```
   npm --prefix api run prisma:migrate:deploy
   ```

   - Run it with your production `DATABASE_URL`.
   - Better: add `npx prisma migrate deploy` to the Render build command, so future updates apply themselves.
   - The migration is `20261224090000_partner_areas_referrals_feedback`. It:
     - switches off all areas except Ikorodu;
     - adds the referral columns;
     - creates the mentor feedback table.

3. **Optional: download link.** In Render > Environment, add `APP_DOWNLOAD_URL`, set to your Play Store page or APK
   link (it must start with `https://`). Without it, the referral page still works but shows no download button.

4. **App.** There are no new packages and no native changes, so an over-the-air update is enough. You don't need a
   new APK:

   ```
   eas update --channel preview --message "Partner LGAs, Refer a friend, mentor feedback, Reports"
   ```

5. **To open another LGA later:** sign in as the Super Admin, open Platform, find the LGA, and tap **Enable all**
   (or enable single LCDAs). It appears in sign-up immediately.

## What was checked, and what wasn't

Checked here:
- **Type checks:** app and API both pass with no errors.
- **Automated tests:** all pass.
  - App: 58 tests (6 new).
  - API: 155 tests in 24 suites (27 new).
  - The new tests cover:
    - Ikorodu-only defaults;
    - Super-Admin-only area routes, and Delete LGA rules;
    - referral codes, sign-up with a code, and the link page;
    - mentor feedback (only the mentor's own completed sessions, and once per session);
    - Reports totals.
- **Server wiring:** the API started in a test harness with every module connected, and the new routes were
  registered.
- **Database migration:** run on a scratch PostgreSQL copy built from all earlier migrations, then run a second time
  to confirm a repeat is harmless. Afterwards:
  - only the five Ikorodu LCDAs were enabled;
  - referral codes were unique;
  - deleting a referrer left the friend's account intact.
- **Screens:** the web build of the app was run in a browser against a simulated server, and screenshots were taken
  (see `partners-referrals-feedback-preview.png`). Flows covered:
  - sign-up from a referral link;
  - the Refer screen;
  - sending mentor feedback, including the error messages;
  - Admin vs Super Admin on Platform;
  - Reports, with the period and filter changes.
- **Phone builds:** the Android and iOS bundles build without errors.

Not checked (I can't do these from here):
- the app on a real phone;
- your live Render server and database;
- WhatsApp actually opening;
- the referral notification arriving after a real email confirmation.

Please try those after deploying.

## Files

Server (`api/`):
- **Database:** `prisma/schema.prisma`; `prisma/migrations/20261224090000_partner_areas_referrals_feedback/`
  (new); `prisma/data/service-areas.ts`; `prisma/seed.ts`
- **Area management:**
  - `src/admin/admin.controller.ts` and `src/admin/admin.service.ts`
  - `src/service-areas/service-areas.dto.ts` and `src/service-areas/service-areas.service.ts`
- **Refer a friend:** `src/referrals/` (new); `src/auth/auth.module.ts`, `src/auth/auth.service.ts` and
  `src/auth/dto/register.dto.ts`; `src/notifications/notifications.service.ts`
- **Mentor feedback and Reports:** `src/mentee-feedback/` (new); `src/reports/` (new)
- **Wiring and settings:** `src/app.module.ts`; `src/config/env.validation.ts`; `.env.example`
- **Tests:**
  - new: `test/partner-areas-roles.spec.ts`, `test/referrals.spec.ts`, `test/mentee-feedback.spec.ts`,
    `test/reports.spec.ts`
  - updated: `test/auth-register-area.spec.ts`, `test/auth-register-policy.spec.ts`

App:
- **Sign-up:** `app/register-lga.tsx`; `app/register-biodata.tsx`
- **Refer a friend:**
  - `app/refer.tsx` (new), registered in `app/_layout.tsx`
  - entry points: `app/(student)/index.tsx`, `app/(student)/profile.tsx`, `app/(counsellor)/index.tsx`
  - helpers: `src/lib/referral.ts` and `src/lib/referral.test.ts` (new)
- **Mentor feedback:** `src/components/MenteeFeedbackPanel.tsx` (new), shown in `app/(counsellor)/index.tsx`
- **Admin:**
  - `app/(admin)/index.tsx` (area permissions and the Reports section)
  - `src/components/AdminReportsPanel.tsx` (new)
  - `src/lib/reports.ts` and `src/lib/reports.test.ts` (new)
- **Shared:** `src/lib/api.ts`
