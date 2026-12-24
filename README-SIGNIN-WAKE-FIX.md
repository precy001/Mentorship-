# Mentorship+ fix: "Fetch request has been canceled" when signing in

## Why it happened
The server runs on Render's free plan. Render puts a free server to sleep after 15 minutes without traffic, and
the next request takes about a minute to wake it. The app only waited 15 seconds, so it gave up while the server
was still starting and showed "Could not connect … Fetch request has been canceled". It wasn't your internet.

## What changed (app only, 2 files)
- `src/lib/api.ts`
  - The app now waits up to 75 seconds for the server, long enough for it to wake. A phone with no connection still
    fails straight away.
  - When the server really is too slow, the message now says so plainly instead of blaming your internet.
- `app/auth.tsx`: if signing in takes more than 8 seconds, a line under the button says the server is connecting
  and can take up to a minute.

This `src/lib/api.ts` already includes the partner LGAs / Refer a friend / Reports update. Apply that ZIP first
if you haven't, then this one.

## How to apply
1. Unzip over the project folder.
2. Run `eas update --channel preview --message "Wait for the server to wake on sign-in"`. No new APK is needed.

## Checked
- The app type-checks, and its 58 tests pass.
- The Android bundle builds.
- In the web build against a simulated server that took 25 seconds to answer (longer than the old 15-second
  limit):
  - the hint appeared after 8 seconds;
  - sign-in then completed and opened Home, with no error.
- Not tried on a real phone or against your live server.

## To stop the wait completely
The only way to avoid the minute-long wake-up is to keep the server awake:
- Upgrade the Render service to a paid instance, which doesn't sleep.
- Or use a free uptime monitor (for example UptimeRobot) to open your API's address every 10 minutes. A single free
  service awake all month uses about 744 of the 750 free hours Render gives each month.
