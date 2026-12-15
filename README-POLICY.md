# Policy pack in the app, and "I accept" at sign-up (15 December)

This ZIP holds only the files that changed since `mentorship-plus-fixes-and-new-logo.zip`, at their exact paths
inside `mentorship-plus`. No new package was added, and nothing else in the app changed.

## What it does
- **Policy & Guidelines screen:** shows the whole "Terms & Conditions and User Policy Pack" (all 9 schedules), word
  for word, as part of the app. It is not a PDF.
  - The screen lists the schedules.
  - Tapping one opens it in full, with a **Next** link to the following schedule.
  - It opens from:
    - Profile (members);
    - the workspace (mentors);
    - Admin → Platform;
    - sign-up, where it works before signing in.
- **Sign-up:** before **Complete registration**, two unticked boxes. Their wording comes word for word from
  Schedule IX of the policy:
  1. "I confirm that I am at least 18 years old, the information I have supplied is accurate, and I have read and
     agree to the Platform Terms and Conditions and applicable User Codes and Policies."
  2. "I acknowledge that I have been provided with the Platform Privacy Notice explaining how Igbogbo/Baiyeku LCDA
     processes my personal data…"
  - The underlined words open that part of the policy. Coming back keeps everything already typed.
  - Registration cannot be completed until both boxes are ticked.
  - Schedule IX asks for separate, unticked boxes, which is why there are two.
- **Acceptance record:** Schedule IX asks for one, so the server keeps it:
  - the accepted version and time are stored on the account;
  - a `POLICY_ACCEPTED` entry goes in the audit log, with the version, the role and the statements.

## Install and ship
1. Back up or commit, then extract the ZIP **into the project root** and choose **Replace**.
2. Check that the new files landed (PowerShell, from the project folder):
   ```
   Test-Path "src\lib\policyDocument.ts"
   Test-Path "api\prisma\migrations\20261215090000_policy_acceptance\migration.sql"
   ```
   Both print `True`.
3. **API:** push so Render rebuilds. Apply the new migration (automatic if your build runs
   `prisma migrate deploy`):
   ```
   npm --prefix api run prisma:migrate:deploy
   ```
   It adds two empty columns to the account table and is safe to run twice.
4. **App:** `eas update --channel preview`. No new APK is needed.

## Filling in the blanks
The original document has blanks like [OFFICIAL EMAIL] and [PHONE]. They are all in one place:
`POLICY_DETAILS` at the top of `src/lib/policyDocument.ts`.
- **Filling one in:** type the value between the quotes and run `eas update`.
- **Leaving one empty:** it is left out of its sentence, so nothing in brackets ever shows in the app.

| Blank in the document | Shown now |
| --- | --- |
| [NAME OF LOCAL GOVERNMENT COUNCIL], [COUNCIL] | Igbogbo/Baiyeku LCDA (named in the document itself) |
| [OFFICIAL EMAIL] | info@dabyles.com.ng |
| [IN-APP FUNCTION/EMAIL], [IN-APP REPORT FUNCTION], [IN-APP COMPLAINT FUNCTION], [REPORTING CHANNEL] | info@dabyles.com.ng (the app has no in-app report, complaint or account-closure button) |
| [OFFICE ADDRESS] | 27, Obafemi Awolowo Way, Igbogbo (from the document) |
| [PHONE] | left out until you add it (`phone`) |
| [PRIVACY EMAIL/ADDRESS] | info@dabyles.com.ng until you add one (`privacyEmail`) |
| [SAFEGUARDING EMAIL] | info@dabyles.com.ng until you add one (`safeguardingEmail`) |
| [COMPLAINTS EMAIL/ADDRESS] | info@dabyles.com.ng until you add one (`complaintsEmail`) |
| [DPO] (Data Protection Officer) | left out until you add a name (`dataProtectionOfficer`) |
| [STATE] | Lagos State, because the LCDA is in Lagos; confirm or clear it (`state`) |
| [DATE] (effective date) | left out until you add it, so it shows "Version 1.0" only (`effectiveDate`) |
| [EMAIL/SMS/PUSH] (optional marketing consent, "only if used") | section hidden; the app sends no marketing (`marketingChannels`) |
| [SPECIFIC OPTIONAL PURPOSE] ("only if applicable") | section hidden (`optionalPurpose`) |

The page header and footer of the PDF are not shown, because they are page furniture, not policy text:
- the header is "[NAME OF LOCAL GOVERNMENT COUNCIL] | DIGITAL MENTORSHIP PLATFORM";
- the footer is "Draft for legal and operational review…".

**If the wording changes later:** edit it in the same file and raise `POLICY_VERSION`, for example to "1.1". New
sign-ups then record the new version.

## Worth knowing
- **Accounts that already exist:** they never ticked the boxes, so their acceptance is empty. The app can ask them
  once at their next sign-in if you want.
- **The server and the boxes:** the server records acceptance when the app sends it. It still accepts sign-ups
  from an app that hasn't received the update yet, so nobody is locked out mid-rollout.
- **Age:** the first box confirms the person is 18 or older. The date-of-birth field doesn't check this yet.
- **Mentors:** Schedule IX also has a mentor declaration, which is not shown when a mentor accepts an invitation.
  It can be added there.

## How this was checked
- **Type checks:** clean for the app and the API.
- **App tests:** 52 pass, including 6 new ones on the policy text. They cover:
  - every schedule and section is present;
  - no [blank] or unfilled detail shows;
  - added details appear in the right sentences;
  - the sign-up statements match Schedule IX.
- **API tests:** 128 pass, including 2 new ones. Acceptance is recorded when sent, and registration still works
  without it.
- **Word-for-word check:** the in-app text was compared with the PDF word by word, giving 4,527 words each with no
  differences.
- **Migration:** all migrations ran on a test database, the new one twice.
- **Web version, against a simulated server:**
  - The Policy & Guidelines list, schedules and **Next** link work.
  - Sign-up with the boxes unticked showed "Accept the Terms to continue" and sent nothing.
  - The Privacy Notice link opened that schedule, and going back kept the form filled in.
  - With both boxes ticked, the sign-up went through and sent `acceptedPolicyVersion: "1.0"`.
- **Builds:** the Android and iPhone bundles build.
- **Not checked here:** a real phone.

`policy-preview.png` shows the screens.
