# Mentorship+ launch bug sweep

This ZIP holds only the files changed since `mentorship-plus-design-and-verify-fix.zip` (the version that includes the Expo Go crash fix), at their exact paths. Copy them over your project. No packages were added, `package.json` and `package-lock.json` are unchanged in both the app and the API, and there is no database migration.

## How the sweep was done

**Server**
- Ran the type check and the linter.
- Read every controller and service, looking for:
  - security and data-scope holes;
  - error handling;
  - email links;
  - validation.

**App**
- Ran the type check.
- Checked React hook rules with a temporary tool kept outside the project.
- Used a TypeScript scan for two patterns that crash on phones but not on the web: text outside a `<Text>`, and numbers rendered with `&&`. None were found.
- Walked through every screen in a web build with realistic data, for each of these roles:
  - member;
  - mentor;
  - LGA admin;
  - Super Admin;
  - signed out.
- Did that walk-through twice, recording errors, warnings and screenshots each time:
  - light mode on a 390-pixel-wide phone;
  - dark mode on a 360-pixel-wide phone.

## Bugs found and fixed

### Server (API)

| # | Bug | Effect | Fix |
|---|---|---|---|
| 1 | **Cross-LGA leak in the shared appointments list** (`GET /appointments`) | Any administrator calling it got every appointment in every LGA, with member names. | Administrators now get only their own LGA's appointments (every LGA for the Super Admin), the same rule as Admin > Mentoring. |
| 2 | **Cross-LGA leak in the shared discussions list** (`GET /discussions`) | Same as #1, for discussions. Opening a single discussion was already limited. | Same rule as #1. |
| 3 | **Password-reset emails linked straight to the app** (`guidanceplus://…`) | Gmail and many other email apps don't make those links tappable, so the button did nothing. | The email now links to a page on the API (`…/api/v1/reset-password/TOKEN`). People can set the new password right on that page, or open the app's reset screen. |
| 4 | **Mentor invitation emails had the same app-link problem** | Same as #3. | They now link to the existing https invitation page, the one WhatsApp invitations already use, which opens the app. |
| 5 | **Sign-up failed if the email provider was down** | The account was created, but the person saw a server error. Trying again said "an account with this email already exists", and they couldn't sign in. | The account is kept, and the message tells them to tap "Resend verification email". |
| 6 | **No time limit on the email provider** | A slow provider could hold sign-up, resend and password-reset requests open indefinitely. | The provider is now given 15 seconds. |
| 7 | **Verifying an email re-activated suspended accounts** | Verifying set the account to Active whatever its status, so a suspended or deactivated account came back to life. | Only an account waiting for verification becomes active. |
| 8 | **Minors could register** | The Terms say the platform is for people aged 18 or older, and the sign-up box asks people to confirm it. But sign-up accepted any date of birth (even a future one), and profile edits allowed age 13. | Sign-up and profile edits now both require 18+, checked on the server and in the app's date pickers. |
| 9 | **A member's reply didn't resume a discussion** | After a mentor set a discussion to "Waiting for member", the member's reply left it waiting. | A member's reply now moves it back to In progress. |
| 10 | **Database conflicts showed as "Something went wrong"** | For example, two sign-ups with the same email at the same moment, or editing something that was just deleted. | These now return a clear 409 or 404 message. |
| 11 | **Activity entries had no size limit** | One check-in, goal or assessment could hold up to 100 KB. | Entries are now limited to 20,000 characters. |
| 12 | **Lint errors** (unused imports) | None for users. | Removed. The server linter is now clean. |

### App

| # | Bug | Effect | Fix |
|---|---|---|---|
| 13 | **Tab labels wrapped and looked broken** (from the design update) | On narrow phones, "Resources (2)", "Scholarships (1)" and "12 months" wrapped onto two left-aligned lines. | Labels shrink slightly to fit and, if they still need two lines, wrap centred. "12 months" now reads "1 year". |
| 14 | **The show-password eye sat outside its field** | On narrow screens the eye button spilled outside the box (seen on sign-in and choose-new-password). | The text box can now shrink, so the button stays inside. |
| 15 | **Unused microphone permission** | The app asked Android and iOS for microphone access it never uses (plus camera access from the image picker). That looks alarming to people and can be flagged by the Play Store. | Removed and blocked in `app.json`. Only photo access, for profile pictures and post images, remains. **This needs a new APK build;** an over-the-air update can't change permissions. |
| 16 | **Technical error text in front of people** | With no connection, people saw the full server address and an error type. In Expo Go, being offline also opened a red error screen. | Now reads "Couldn't reach Mentorship+. Check your internet connection and try again." The detail is logged as a warning, not an error. |
| 17 | **Photo uploads gave up after 30 seconds** | A 5 MB photo on a slow mobile connection could fail, and the timeout message was never shown. | Uploads now get 90 seconds and a clear message if they still run out of time. |
| 18 | **Back did nothing with no history** | On a screen opened from a link, with nothing to go back to, the Back button did nothing. | It goes to the start screen instead. |
| 19 | **Placeholders cut off mid-word** | The Explore search and personal-goal placeholders were cut off on narrow phones. | Shortened ("Search by title or keyword", "e.g. Read for 20 minutes"). |

## Deploying

1. **API:** commit the `api/` files and push, and Render redeploys. There is no migration and no new setting.
2. **App:** every app fix except #15 reaches the installed APK with an over-the-air update:
   ```
   eas update --channel preview --environment preview --message "Launch bug sweep"
   ```
3. **New APK:** the permission fix (#15) needs a new build:
   ```
   eas build -p android --profile preview
   ```
   Do this before launch.

## What was tested, and what wasn't

**Run here, all passing:**
- API:
  - type check;
  - linter (source);
  - all 206 tests. 15 of them are new, for the fixes above: the reset page, LGA scoping, sign-up with email down, the date-of-birth rule, conflict errors, the discussion status, email links, the email time limit and the entry size.
- App:
  - type check;
  - all 66 tests.
- Android and iOS bundles build.
- The `app.json` change was checked with `expo config`. It shows no microphone or camera permission on either platform.
- The new password-reset page was rendered in light and dark mode.
- The full screen walk-through in light and dark mode showed no errors or warnings in any role.

**Not tested:**
- Anything on a real phone.
- The new reset page and invitation links against the live server and real emails.

After deploying, please try "Forgot password?" with a Gmail address.
