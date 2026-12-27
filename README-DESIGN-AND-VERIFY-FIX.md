# Mentorship+ update: verification link fix and design pass

This ZIP holds only the files that changed since `mentorship-plus-lga-admins-dark-mode.zip`, at their exact paths. Copy them over your project and replace the existing files. No packages were added. `package.json` and `package-lock.json` are unchanged in both the app and the API.

## 1. The blank screen after tapping the verification link

**What happened:** after signing up, a person switched to their email app and tapped the link. Android handed the link to Mentorship+ while it was still waking from the background. The app opened the verify screen in the middle of that, and the screen could stay blank until the app was closed and reopened. Some email apps, Gmail included, also handle `guidanceplus://` links unreliably.

**The fix has three layers:**

1. **The email link no longer depends on the app.** New verification emails link to a page on the API, for example `https://mentorship-x1fa.onrender.com/api/v1/verify-email/<token>`. The page confirms the email on the server and shows "Your email is verified" (or "This link has expired" with what to do next). It has a button that opens the app on the sign-in screen. The page works in light and dark mode.
2. **No transition on screens that links open.** The sign-in, verify, reset-password and mentor-invitation screens open without the fade animation. An interrupted animation was the most likely cause of the blank screen.
3. **Links wait a little longer for the app to settle.** A link that arrives while the app is waking now waits 500 ms instead of 300 ms after the app is in the foreground.

Verification emails sent before this update still contain the old app link. Those now open the verify screen without a transition.

The "Check your inbox" screen now says: "Tap it: a page opens and confirms your email. Then come back here and sign in."

**Settings:** none needed. On Render, the API finds its own public address from `RENDER_EXTERNAL_URL`, which Render provides. `PUBLIC_API_URL` is optional. Set it only if you move the API to your own domain, for example `PUBLIC_API_URL=https://api.yourdomain.com/api/v1`. If neither is available, emails fall back to the app link as before. Password-reset emails are unchanged.

**Render free plan:** if the server is asleep, the verification page can take up to about a minute to open the first time. It does open; the person just has to wait.

## 2. Design pass

All six concepts are in, applied across the app in light and dark mode.

| Concept | What changed |
|---|---|
| **Visual hierarchy** | Each screen has one title at 32. Section titles are 20, with more space above them than between the items inside a section, so sections read as groups. Subtitles and secondary text are quieter (14, grey). Primary buttons are solid with a soft shadow. On the home screens, the greeting is the largest text. |
| **Eight-point grid** | Spacing tokens are now 4 / 8 / 12 / 16 / 24 / 32 / 48. Every padding, margin and gap in the screens was moved onto that scale (about 190 values). Buttons and text fields are 56 tall and touch targets at least 48. The bottom tab bar is 8 + 56 + the phone's bottom inset, so its labels always fit. |
| **Type scale** | Sizes are 40 (display) / 32 / 24 / 20 / 18 / 16 (body) / 14 / 12, plus 10 for the number in a badge. Each size has a matching line height on a 4-point baseline. Body text went from 15 to 16. About 135 font sizes were moved onto the scale. |
| **Full-bleed hero** | The member Home, the mentor workspace and the admin dashboard header now open with a band in the brand colour, edge to edge and up under the status bar. The status bar icons turn white on that band and switch back when you leave the screen. On Home and the mentor workspace, the first card rides up over the hero's lower edge. |
| **Layered glass** | Controls on the hero are translucent with a light edge: the notification and sign-out buttons, the avatar ring, the mentor's availability pill, the admin section tabs and the icon tile on hero cards. |
| **Ambient light** | Soft coloured glows sit behind the heroes, in the corner of the "A thought for today" style cards, and faintly at the top of every page. They are a little stronger in dark mode. All of it comes from one 8 KB image tinted in code. |

**Where glass was kept back, and why:**

- **The bottom tab bar stays solid.** The earlier see-through tab bar let page content show through on Android, and making it solid fixed that.
- **Ordinary cards stay solid.** Real frosted glass needs a blur package, which would mean a new dependency and a new APK. Translucent cards over text without blur are harder to read, especially on low-end phones.

**Screens changed:**

- Member Home: greeting in the hero, with glass notifications and avatar.
- Mentor workspace:
  - The greeting, the notifications and sign-out buttons and an availability pill are in the hero.
  - The old "Support within your assigned topics" card's message is now the hero's subtitle.
- Admin dashboard (LGA admin and Super Admin): the header is a brand band with glass section tabs.
- Every other screen: spacing, sizes and headings moved onto the new scales.

Nothing was removed.

**New files:**

- `src/components/Hero.tsx`: the hero, glass buttons, pills and tabs.
- `src/components/Ambient.tsx`: the glows.
- `assets/ambient/glow.png`.

**Changed shared files:**

- `src/lib/theme.ts`: tokens and colours.
- `src/components/UI.tsx`: Screen gets a `hero` slot and the page glow; the shared components use the scales.

## 3. Deploying

**API (needed for the verification fix):** commit the `api/` files and push, and Render redeploys. There is no database migration and no new setting to add.

**App:** no native packages were added, so an over-the-air update works:

```
eas update --channel preview --environment preview --message "Design pass and verification link fix"
```

This uses the `EXPO_PUBLIC_API_URL` you set in the expo.dev "preview" environment. After publishing, open the app, close it and open it again to load the update. You can also build a new APK with `eas build -p android --profile preview` if you prefer.

Deploy the API first. The app changes work without it, but new emails only link to the web page once the API is updated.

## 4. What was tested, and what wasn't

**Run here, all passing:**

- App: type check and 66 unit tests.
- API: type check and 191 tests, including 8 new tests for the verification page. Those cover:
  - a valid link, a link opened twice, and expired or unknown links;
  - the page's wording;
  - the email link address on Render, with `PUBLIC_API_URL`, and in local development;
  - password-reset links staying the same.
- Android and iOS bundles build.
- Screenshots in a web build of the app, in light and dark mode:
  - Member: Home, Explore, Activities, Profile, wellbeing, goals, appointments, Refer a friend, notifications.
  - Mentor workspace.
  - LGA admin and Super Admin dashboards.
  - Welcome, sign-in, sign-up, check-inbox, verify and reset-password screens.
  - The new verification web page.

**Not tested:**

- Anything on a real phone.
- The full email-link journey on Android, from the email app to the page and back into the app.
- The status bar turning white on the hero, because the web build has no status bar.

Please try a fresh sign-up on an Android phone after deploying.

## 5. Included fix: Expo Go crash ("trap result is configurable but target property is non-configurable")

This ZIP also includes the fix for a crash in Expo Go that came from the dark-mode update. In development, React Native freezes every style it is given, and that broke the live light/dark styles. `src/lib/theme.ts` now handles the freeze. The four places that passed such a style straight to a view now read it from a set of styles:

- `ContentCards.tsx`
- `AdminNewsPanel.tsx`
- `AdminReportsPanel.tsx`
- `app/policies.tsx`

`src/lib/theme.test.ts` adds 4 tests that run React Native's own freeze routine on these styles.

After copying the files, restart Expo with `npx expo start -c`.
