# Mentorship+ update: topic deletion, mentor follow-up, sign-up blank screen, dialog buttons

Copy the files in this ZIP over your project. The paths match the project exactly. No packages were added or changed.

## What changed

### 1. Blank screen after the register button
I couldn't reproduce this on a real Android phone here. These changes remove the two most likely causes:
- **The keyboard closes first.** "Continue to registration", "Continue to profile" and "Complete registration" now close the keyboard and wait for it to go before the next screen opens. Before, the transition could start while the keyboard was still closing. On Android that can stop the transition part-way and leave a blank screen.
- **No transition into "Check your inbox".** The screen that replaces the sign-up form now appears without a fade. This is the same fix that cured the blank screen after the verification link.

Files: `app/auth.tsx`, `app/register-lga.tsx`, `app/register-biodata.tsx`, `app/_layout.tsx`, `src/components/UI.tsx` (`closeKeyboard()`).

### 2. Dialog buttons stay on one line
- Two buttons sit side by side only when both labels are short (10 characters or fewer). Longer labels are stacked full width.
- A label never wraps. If space is tight it shrinks slightly instead.
- The account delete button now says **Delete**, because the title already says "Delete this account?".

Files: `src/components/AlertHost.tsx`, `app/(admin)/index.tsx`.

### 3. Delete mentoring topics (Super Admin and LGA admins)
Every topic card has a **Delete** button with a trash icon.
- **Super Admin** deletes a topic for every LGA. The topic disappears from the app everywhere, and the name can be used again for a new topic. This can't be undone.
- **LGA admin** deletes a topic for their own LGA only, because topics are shared and other LGAs keep it. Deleted topics are listed under "Deleted for Ikorodu LGA, Lagos" with a **Restore** button.
- **Either way:**
  - Members can no longer choose the topic.
  - The mentors concerned lose it from their topics.
  - Discussions and sessions already under way carry on, and past ones keep the topic's name.
  - Discussions still waiting for a mentor on that topic are closed, and the members get a notification telling them to start a new discussion.
- Every delete and restore is recorded in the audit trail: `TOPIC_DELETED`, `TOPIC_REMOVED_FROM_LGA` and `TOPIC_RESTORED_TO_LGA`.
- **Also fixed:**
  - The card said "1 discussions"; it now says "1 discussion".
  - An LGA admin's topic counts now cover their own LGA only.

### 4. Mentor follow-up (accountability)
This is a new section at the top of **Admin → Mentoring**, plus an overview tile, **"Waiting for a mentor's reply"**.

It is built from when messages were sent and opened, and from the audit trail. What people wrote is never shown.

**Discussions view.** For each discussion it shows the member, the mentor and the status:
- **No reply yet**: the mentor hasn't written since getting it, with how long ago and whether they have opened it.
- **Member waiting**: the member wrote after the mentor's last reply, with how long they have waited.
- **Mentor replied**: the mentor wrote last, so the member is the one to answer.
- **Closed by the mentor, the member or an admin.**

Over 24 hours of waiting shows in red, and also counts in the Mentoring tab badge and in "Needs your attention".

**Appointments view.**
- Requests the mentor hasn't confirmed, with how long they have waited.
- Requests that lapsed because the time passed without the mentor confirming.
- New times proposed by the mentor.
- No-shows marked by the mentor.
- Who cancelled or completed each one, with the full history, for example "Mentor proposed a new time → Member confirmed → Mentor marked a no-show".

**Mentors view.** For each mentor:
- active discussions and members waiting, including the longest wait;
- average time to first reply;
- requests to confirm, lapsed requests, new times proposed and no-shows marked;
- discussions they closed.

**Appointment oversight** cards also gained a line saying who confirmed, cancelled or marked each appointment.

**Mentors can't cancel appointments.** The server has always refused it. Their only options are confirming, proposing a new time, or marking completed or no-show. The panel shows all of these, plus requests the mentor simply ignored. Mentors can close discussions, and those show as "Closed by the mentor".

LGA admins see their own LGA only. The Super Admin sees every LGA.

## Files

**API** (`api/`)
- `prisma/schema.prisma`: `CounsellingTopic.deletedAt` and the new `TopicAreaRemoval` table.
- `prisma/migrations/20261230150000_topic_deletion/migration.sql` (new). It only adds a column and a table, and is safe to run twice.
- `prisma/seed.ts`: re-seeding never brings back a deleted starter topic.
- `src/common/topics.ts` (new): which topics still exist for an LGA.
- `src/admin/mentor-activity.ts` (new): the mentor follow-up data.
- `src/admin/admin.service.ts`, `src/admin/admin.controller.ts`:
  - `DELETE /admin/topics/:id`
  - `POST /admin/topics/:id/restore`
  - `GET /admin/mentor-activity`
  - topic list flags
- `src/discussions/discussions.service.ts`, `src/discussions/discussions.controller.ts`, `src/appointments/appointments.service.ts`: members only see and use topics that exist for their LGA.
- `test/topics-follow-up.spec.ts` (new, 15 tests).

**App**
- `app/(admin)/index.tsx`, `app/_layout.tsx`, `app/auth.tsx`, `app/register-lga.tsx`, `app/register-biodata.tsx`
- `src/components/AlertHost.tsx`, `src/components/UI.tsx`, `src/components/MentorFollowUpPanel.tsx` (new)
- `src/lib/api.ts`, `src/lib/followUp.ts` (new), `src/lib/followUp.test.ts` (new)

## Deploy

1. Push `api/` so Render rebuilds the API.
2. Run the database migration:
   ```
   npm --prefix api run prisma:migrate:deploy
   ```
   This applies `20261230150000_topic_deletion`, and also `20261230090000_lga_council_areas` if you haven't run that yet.
3. Send the app update. There are no native changes this time, so an update is enough:
   ```
   eas update --channel preview --environment preview
   ```
   Close and reopen the app twice to pick it up. If testers are still on an APK from before the launch-fixes update, build a new one instead:
   ```
   eas build -p android --profile preview
   ```

Deploy the API before the app update. The new admin sections need the new endpoints. Until the API is updated, the Mentor follow-up section shows a retry message, and the rest of the dashboard works as before.

## Checks run
- **API:** TypeScript OK, ESLint clean, Jest 29 suites / 230 tests pass (15 new).
- **App:** TypeScript OK, unit tests 78 pass (7 new), no text outside `<Text>`, hooks lint 0 errors.
- **Builds:** Android and iOS bundle exports succeed.
- **Migration:** run on a test Postgres after all earlier migrations, twice. The duplicate-row and foreign-key rules work.
- **Browser, with test data:**
  - admin overview tile, follow-up discussions, appointments and mentors, light and dark;
  - LGA admin delete and restore;
  - Super Admin topic cards;
  - both delete dialogs;
  - the full sign-up flow through to "Check your inbox".
  - No errors.

**Not tested:** a real Android or iPhone (including the blank-screen fix), the live database migration, and deleting a real topic.
