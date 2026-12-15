# Fixes from Android testing, and the new logo (5 December)

This ZIP holds two things:
- the fixes from Android testing;
- the new Mentorship+ logo, from the two artworks you sent (blue, and black for dark mode).

It replaces `mentorship-plus-tester-fixes.zip`, so apply only this one. It holds only the files that changed since
the last update you applied, at their exact paths inside `mentorship-plus`. App files are at the top level and API
files are under `api/`. No feature was removed, and no new package was added.

## 1. Install
1. Commit or back up the project.
2. Extract the ZIP **into the project root** (`C:\Users\Anita Nwaobi\Documents\Projects\mentorship-plus`) and
   choose **Replace** for every file.
3. Check that the new files landed. In PowerShell, from the project folder:
   ```
   Test-Path "src\components\HomeCarousel.tsx"
   Test-Path "assets\brand\adaptive-background.png"
   Test-Path "assets\brand\icon-dark.png"
   Test-Path "api\prisma\migrations\20261205090000_mentor_wording\migration.sql"
   ```
   All four lines print `True`.
4. Start once with a clean cache: `npx expo start -c`

## 2. Send it to the testers
1. **API.** Push the code so Render rebuilds the API. Then apply the one new migration (if your Render build
   already runs `prisma migrate deploy`, it happens automatically):
   ```
   npm --prefix api run prisma:migrate:deploy
   ```
   The migration only changes wording in stored text. It is safe to run twice. The API update also puts the new
   logo on the web page that WhatsApp invitations open.
2. **App fixes, over the air.** This covers everything except the home-screen icon, including the new logo inside
   the app:
   ```
   eas update --channel preview --message "Keyboard, sound loop, Mentor wording, news carousel, fixes"
   ```
   Testers close the app fully and reopen it, possibly twice.
3. **New home-screen icon (new APK).** The icon on the phone's home screen is built into the APK, so the new logo
   only appears there after a new build:
   ```
   eas build -p android --profile preview
   ```

## 3. What changed

### 1. Message box hidden by the keyboard (Android)
- **Cause:** newer Android versions no longer shrink the app when the keyboard opens. The app now has to make room
  itself, and on Android it didn't.
- **Fix:** the message box now sits right on top of the keyboard, and the newest message stays in view above it.
- **Also fixed:** the same problem on every other screen with a text field (sign-in, sign-up, profile, starting a
  discussion, posting news, and the rest). The field you are typing in now stays visible.

### 2. Message tone looping, even when muted or after leaving the chat
- **Cause:** on Android, rewinding a sound that had just finished started it playing again. The app rewound after
  every sound, so the sound restarted, finished, rewound, and played again, forever. That loop ignored the mute
  button and kept going after the chat was closed.
- **Fix:**
  - A sound now plays once per message.
  - The speaker button stops any sound at once.
  - Leaving the conversation stops any sound.
  - A sound that starts without a message is switched off straight away, as a safety net.
- **Testing:** `src/lib/soundPlayer.test.ts` reproduces the old loop and checks the fix.

### 3. The logo: your new artwork everywhere
- **Home-screen icon (Android):**
  - Your blue artwork, including the green glow, made into an Android "adaptive" icon.
  - The logo sits inside the area every phone shows, so round, squircle and square icon shapes no longer cut it
    off.
  - With "Themed icons" turned on (Android 13+), the phone shows the logo in its theme colour.
- **Home-screen icon (iPhone):** the blue artwork. The black artwork is used when the iPhone is in dark mode.
- **Inside the app:** the welcome screen, sign-in, and the sign-up details screen.
- **Other places:** the web page that WhatsApp invitations open (it showed "M+" before), and the web tab icon.
- **What needs what:**
  - The home-screen icons need the new APK (step 2.3).
  - Everything else comes over the air and with the API.
- `new-logo-preview.png` shows each of them.

### 4. "Counselor" instead of "Mentor"
- **App:** "Counselling" now reads "Mentoring" everywhere people see it. Examples:
  - Admin → **Mentoring** tab
  - "Mentoring discussions" in Activities
  - "Request a mentoring session"
  - "Mentoring topic"
- **Server messages:** errors, notifications and the starter articles now say mentor and mentoring.
- **Old notifications:** the migration rewrites them in the database. For example, every member's "Welcome to
  Mentorship+" message said "start a private discussion with a counsellor". This was most likely where the tester
  saw it.
- **Not renamed:** the internal names (the role value, screen paths, database tables) stay the same, so nothing
  breaks and nobody has to sign in again.
- **Topic names** are whatever administrators typed. If one says "counselling", edit it in Admin → Mentoring.

### 5. News & updates carousel on Home
- **Where:** the "A thought for today" card is now the first card of a swipeable row. It is followed by the 3
  latest News & updates posts.
- **How it works:**
  - Swipe, or tap the dots underneath.
  - Tap a news card to open the post.
  - **See all news** opens the full feed, and shows how many posts are new.
- **Mood check-in:** unchanged, still the first card.
- **News section further down Home:** still there. If it now feels repetitive, it can be taken out.
- `tester-fixes-preview.png` shows the carousel.

### 6. Other bugs found and fixed
- **Discussion error on a working discussion:** a discussion could show "Discussion unavailable" even though it had
  opened. This happened when the check for an existing rating failed. Now it opens normally.
- **Discussion "not started" when it was:** starting a discussion could say "Could not start discussion" when the
  discussion had actually been created (only the list refresh failed). Now it opens the new discussion straight
  away.
- **Duplicate appointments:** requesting an appointment could say "Appointment not requested" when it had been
  saved (only the list refresh failed). That led people to request the same appointment twice.
- **Sounds after leaving the chat:** a sent or received sound could play after leaving the conversation.
- **Text under the status bar:** on Android, content scrolled underneath the clock and battery icons. The strip
  behind them now stays solid.

## 4. What to test (Android phone)
1. **Message box and keyboard:** open a conversation and tap the message box.
   - The box sits on the keyboard.
   - The last message is visible above it.
   - Close the keyboard: the box returns to the bottom.
2. **Keyboard on other screens:** do the same on sign-in, Profile and Support → Start a discussion. The field you
   tap stays visible.
3. **Sound:**
   - Send three messages: you hear exactly three short sounds, and then silence.
   - Tap the speaker: no sounds.
   - Turn it back on, send, then leave the chat at once: nothing keeps playing.
4. **Wording:** look through Home, Support, Activities, Notifications and the Admin tabs. You should see "Mentor"
   and "Mentoring" everywhere. Old notifications change once the API and migration are deployed.
5. **Carousel:**
   - Swipe the top card on Home and tap a news card.
   - Tap **See all news**.
   - With no news posted, only the "thought for today" card shows.
6. **Logo:** the welcome and sign-in screens show the new logo.
   - With the new APK, the home-screen icon shows the whole logo with the green glow at the bottom.
   - With Themed icons on, it shows in the theme colour.

## How this was checked
**Checked here:**
- **Type check:** clean (`npx tsc --noEmit`).
- **App tests:** 46 pass, including the reproduced sound loop.
- **API tests:** all 126 pass.
- **Migration:** run on a test database containing old-wording notifications and articles, applied twice:
  - Old notifications and starter articles were reworded.
  - Text written by administrators was left alone.
- **Screens:** rendered against a simulated server, with no errors:
  - Home carousel, the conversation, every member tab, the mentor workspace and every Admin section.
- **Builds:** the Android and iPhone bundles build.
- **Icons:** the native Android and iPhone projects were generated from `app.json` in a scratch copy:
  - Android: the icon layers and the themed version were created.
  - iPhone: the dark-mode icon was created.

**Not checked here:** a real Android phone. That covers the keyboard and the sound in particular, so please run
section 4 on a test phone.

## Rollback
Restore your backup, or `git checkout` the listed files and delete the new ones:
- `src/components/HomeCarousel.tsx`
- `src/lib/format.test.ts`
- `assets/brand/adaptive-background.png`
- `assets/brand/icon-dark.png`
- `api/src/admin/brand-logo.ts`
- the `20261205090000_mentor_wording` migration folder

The migration only changed wording, so it can stay.
