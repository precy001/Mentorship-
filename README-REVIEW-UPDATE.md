# Mentorship+ update review (30 December)

This ZIP holds only the files changed since `mentorship-plus-launch-fixes.zip`, at their exact paths. Copy them over your project. No packages were added, and `package.json` and `package-lock.json` are unchanged in both the app and the API.

## What changed

### 1. NIN is optional

- **Sign-up:** the NIN field is marked "(optional)". If someone types one, it must be the full 11 digits.
- **Profile:** the NIN can be left empty, and clearing it removes the stored one.
- **Home:** the "Your NIN is now required" banner is gone.
- **Help:** the FAQ answer now says the NIN is optional.
- **Server:** accepts sign-ups and profile updates without a NIN.

### 2 and 3. Mentor profile and profile picture

Mentors have their own **Your profile** screen. Open it by tapping their photo at the top of the workspace, or from **Your profile** in the list near the bottom. It has:

- the same photo and personal-details cards as the member profile, using the same code (name, phone, date of birth, NIN, organisation or school);
- profile picture upload;
- their mentoring topics;
- appearance settings and log out.

Members they mentor see their photo.

### 4. Mentor's topics on the dashboard

The topics now appear at the top of the workspace, next to the availability pill, as soon as it opens. They also still appear in the "Your assigned topics" section lower down. Tapping the **Assigned topics** tile scrolls to that section, and tapping **Active discussions** scrolls to the inbox.

If a mentor sees "No topics yet", an admin needs to assign topics: **Accounts → the mentor → Manage assigned topics**.

### 5. One searchable LGA/LCDA list at sign-up

The separate LGA step and LCDA step are now **one list**, written the way Jumia's address book does it: **IKORODU (Ijede)**, **IKORODU (Local Government)**, **ALIMOSHO (Egbe-Idimu)** and so on.

- **Search** at the top matches any word ("ijede", "ikorodu", "victoria", "eti osa").
- **Open for sign-up** lists the areas in partner LGAs (Ikorodu: six areas). Tap one, confirm, and continue.
- **Coming soon** lists every other area. Tapping one explains that sign-up isn't open there yet.

**All 57 are listed.** Lagos has 20 LGAs and 37 LCDAs:
- The old list only had LCDAs, so someone living in the LGA's own council area (Ikorodu town, for example) had nothing to pick. Each LGA's own area is now an option, shown as "IKORODU (Local Government)".
- The old list also left out one real LCDA, **Eti-Osa East**, which has been added.
- New areas start switched on only in LGAs that are switched on (Ikorodu). The Super Admin's switches decide the rest, as before.

### 6. Tap a name or photo to view it; members and mentors see each other's photos

Tapping a photo or name opens a full-screen view of the photo and name, closed by tapping anywhere or with the ✕. Where it works:

- **Conversation screen:** shows the other person under the status: "Your mentor · Grace Okafor" for a member, "Member · Tolu Adebayo" for a mentor. Tap to view.
- **Member's Support list and appointments:** the mentor's photo and name.
- **Mentor's inbox and appointment requests:** each member's photo. Tapping the photo opens it; tapping the card still opens the conversation.
- **Your own profile:** tap your photo or name to see it full size. "Change profile picture" is in the full-screen view too.
- **Admin account cards:** show each account's photo, which can be tapped.

Photos are only shown to people who share a discussion or appointment, and to admins.

### 7. Overview tiles open their screens

Every tile on the admin **Platform overview** (and an LGA admin's **LGA overview**) is now a button with an arrow:

| Tile | Opens |
|---|---|
| Total accounts / Accounts in your LGA | Accounts |
| Active members | Accounts filtered to Members. For an LGA admin, Reports instead, because members are never listed for them. |
| Mentors / Administrators | Accounts filtered to Mentors / Admins |
| Active topics, Open discussions, Upcoming appointments, Ratings to review | Mentoring, scrolled to that list |
| Published resources / scholarships / grants | That section |

The member's profile tiles open their screens too:
- Saved resources, scholarships and grants open Saved items.
- Appointments opens My appointments.
- Mood check-ins opens Wellbeing.

### 8. Admins delete accounts in their LGA, with a record

A **trash icon** sits on each account card the admin is allowed to manage:

- **LGA admin:** the mentors of their own LGA.
- **Super Admin:** any account except a Super Admin's.
- **Nobody:** their own account.

The server checks these rules again, whatever the app sends. Before deleting, a warning explains exactly what happens:

- **Erased:** the person's name, email, phone, date of birth, NIN, school, photo, check-ins, goals and notifications. They are signed out everywhere and can't sign in again. Their email address is freed, so they could sign up again later.
- **Mentor's work:** active discussions go back for reassignment and upcoming sessions are cancelled. Members are told.
- **Member's work:** open discussions are closed and upcoming sessions cancelled. Their mentors are told.
- **Kept, under "Deleted account":** what other people need — the other side of conversations, past appointments and ratings — plus the LGA/LCDA, for anonymous counts.

**Recorded in the audit trail.** Every deletion is logged with who did it and whose account it was (name, email, role, LGA). Audit entries now show a readable line, for example "Grace Okafor (grace@example.com) · Mentor · Ikorodu LGA" or "Active → Suspended". Every other admin action was already being recorded; I checked each one.

Deleted accounts no longer appear in Accounts or in the account totals.

## Deploying

1. **Server.** Commit the `api/` files and push so Render redeploys. Then apply the database change:
   ```
   npm --prefix api run prisma:migrate:deploy
   ```
   The migration, `20261230090000_lga_council_areas`, only adds the 20 LGA council areas and Eti-Osa East LCDA:
   - It never changes or deletes anything.
   - It is safe to run more than once.
   - It was run twice on a test copy of the database built from all earlier migrations. Ikorodu's new area came in switched on and the others switched off.
2. **App.** No native changes, so an over-the-air update works:
   ```
   eas update --channel preview --environment preview --message "Update review: profiles, LGA list, delete accounts"
   ```
   Or build a new APK with `eas build -p android --profile preview`. That also picks up the microphone-permission fix from the last update.

Deploy the server first. The sign-up screen falls back to the old way of loading areas if the server hasn't been updated yet, but deleting accounts, photos in conversations and the 57-area list need the new server.

## What was tested, and what wasn't

**Run here, all passing:**
- API:
  - type check and linter;
  - all 215 tests. The new ones cover:
    - the 57 areas and the migration;
    - the sign-up list (open first, nothing retired, switched-off areas hidden);
    - optional NIN;
    - photo fields;
    - every deletion rule: own-LGA mentors only for an LGA admin, no Super Admins, not yourself, not twice;
    - what is erased and what is recorded.
- App:
  - type check;
  - all 71 tests, including new ones for the area labels and search, and the audit lines;
  - the scan for phone-only crashes and the hooks check.
- Android and iOS bundles build.
- Every new screen and action was clicked through in a web build, in light and dark mode:
  - the sign-up list (search, select, coming-soon message);
  - the photo viewer for members, mentors and your own profile;
  - the mentor profile and its topics;
  - the overview tiles, including the scroll to Upcoming appointments;
  - the trash icon and its warning, as an LGA admin and as the Super Admin;
  - the readable audit trail.
- Tapping a member's photo in the mentor inbox opens the photo, not the conversation.

**Not tested:**
- Anything on a real phone.
- The migration on your live database.
- Deleting a real account. Try it first on a test account.
