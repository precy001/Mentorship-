# Mentorship+ update: LGA-based admins and dark mode

This ZIP holds only the files that are new or changed since the last two updates (partner LGAs / Refer a friend /
Reports, and the sign-in wake fix). Apply those first if you haven't, then unzip this one over the project folder and
let it replace files.

## Super Admin (Dabyles)

- **All access.** Sees every LGA and state, every account, every admin and all content.
- **Assigns admins to LGAs.** Accounts → find the person → **Make admin** → choose the LGA (for example "Ikorodu
  (Lagos)"). For an existing admin, **Change LGA** moves them to another LGA.
- **Revokes or closes admin accounts.**
  - **Revoke admin access** turns the account back into a regular account and removes its LGA.
  - **Close account** deactivates it. Accounts are closed rather than erased, because the audit log and past actions
    still point to them.
- **Switches whole LGAs on and off.** Platform → **Switch LGA on / Switch LGA off**.
  - Switching an LGA off closes sign-up there without changing its LCDAs, so switching it back on restores them.
  - Switching on an LGA whose LCDAs are all disabled enables them all.
- **Manages LGAs.** Only the Super Admin adds a new LGA, renames one or deletes one.
  - Renaming moves everything that belongs to the LGA: its LCDAs, admins, mentors, content, invitations and members.
  - Deleting is refused while admins or mentors still belong to the LGA.
- **Reports across all LGAs and states.**
  - Reports → LGA: choose "Every LGA and state" or one LGA.
  - Once there is more than one state, "All of <state> State" appears too.
- **Content for everyone or one LGA.** News, resources, scholarships and grants have a **Who sees this** choice:
  members in every LGA, or one LGA.
- **Mentoring topics** stay shared by every LGA, so only the Super Admin creates them or switches them off.

## Admin (one LGA)

- **Sees only their own LGA.** The header reads "Ikorodu LGA admin". An admin never sees:
  - admins or anything from other LGAs;
  - the Super Admin's account;
  - the app's members.
- **No member list.** Members are counted on the overview, never listed. An admin sees a member's name only where
  their work needs it: discussions waiting for a mentor, appointments and ratings from their LGA, and their LGA's
  reports.
- **Mentors tab** (it replaces Accounts). It lists the LGA's mentors and fellow admins. For their own mentors, an
  admin can:
  - remove mentor access;
  - suspend or reactivate them;
  - set topics and availability.
- **Inviting mentors.** Mentors an admin invites (email or WhatsApp) join the admin's LGA.
- **LCDAs.** An admin can add, rename, enable, disable and remove LCDAs inside their LGA. They can't add, switch off
  or delete the LGA itself.
- **Content.** News, resources, scholarships and grants an admin posts are shown to members of their LGA only.
- **Reports, mentoring work and audit log** cover their LGA only.
- **No LGA assigned yet:** an admin sees a "Waiting for your LGA" screen with **Check again**, until the Super Admin
  assigns one.

## Mentors and members

- Each mentor belongs to an LGA.
- New discussions and appointments are matched with mentors from the member's own LGA.
- If no mentor in that LGA is free for a topic, the Super Admin can assign one from another LGA.
- Members see content for every LGA plus their own LGA's.
- **Existing mentors are placed in Ikorodu LGA** (the only partner LGA so far). The Super Admin can move any of them.
- **Existing admin accounts get no LGA.** They see the waiting screen until the Super Admin assigns one.
- There are **no sub-admins**: you asked to skip that.

## Dark mode

- The app follows the phone's light/dark setting by default.
- **Appearance** (Automatic / Light / Dark) appears in three places:
  - the member Profile;
  - the mentor workspace;
  - the admin Platform section.
- The choice is saved on the phone.

## How to apply

1. **Unzip** into the project folder.
2. **Server.** Push so Render redeploys, then apply the database change:
   ```
   npm --prefix api run prisma:migrate:deploy
   ```
   The migration is `20261227090000_lga_admins_and_scoping`. It adds:
   - the admin, mentor, content and invitation LGA fields;
   - the per-LGA switch (Ikorodu starts on, every other LGA off).

   It also places existing mentors in Ikorodu.
3. **Super Admin: assign LGAs.** Sign in as the Super Admin and give each admin their LGA (Accounts → filter
   **Admins** → **Assign LGA**).
4. **App.** Build a new APK:
   ```
   eas build -p android --profile preview
   ```
   For an over-the-air update instead, use `eas update --channel preview --environment preview --message "LGA admins and dark mode"`.
   That only works if `EXPO_PUBLIC_API_URL` is set in the project's preview environment on expo.dev.

   Update the app at the same time as the server. An older app can't send the LGA when the Super Admin makes someone
   an admin or invites a mentor.

## What was checked

- **Type checks:** the app and the API both pass.
- **Automated tests:**
  - App: 62 tests pass, including new ones for the appearance choice and the report summary.
  - API: 183 tests in 25 suites pass. The new tests cover:
    - admins without an LGA;
    - the accounts list never returning members, the Super Admin or other LGAs;
    - making, moving and revoking admins;
    - LCDA limits;
    - content and news by LGA;
    - mentor invitations;
    - mentor matching;
    - reports by LGA and by state;
    - other-LGA admins being refused discussions.
- **Server wiring:** the API started in a test harness with every module connected.
- **Database migration:** run twice on a scratch PostgreSQL copy built from all earlier migrations. Also checked on
  that copy:
  - the member LGA rename;
  - the "members in this LGA" filter.
- **Screens:** the web build was run in a browser against a simulated server, as each role: an unassigned admin, an
  LGA admin, the Super Admin, a member and a mentor. Light and dark mode, including following the phone, were both
  checked. Screenshots are in `lga-admins-dark-mode-preview.png`.
- **Phone builds:** the Android and iOS bundles build.

Not checked here: a real phone, your live Render server and database.
