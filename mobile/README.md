# Mobile — Expo app for employees

Expo SDK 58 · React Native 0.88 · Expo Router · TanStack Query · TypeScript

## Setup

```bash
cp .env.example .env      # EXPO_PUBLIC_API_URL → your running backend
npm install
npx expo start            # press i / a, or scan the QR code with Expo Go
```

`EXPO_PUBLIC_API_URL` has to be reachable from the device:

- iOS simulator: `http://localhost:3000`
- Android emulator: `http://10.0.2.2:3000`
- Physical phone: `http://<your-LAN-IP>:3000`

Sign in with `employee@timetracker.test` / `Employee123!`.

## Features

- **Auth:** login, registration, forgot password. Tokens are stored in the Keychain or Keystore through `expo-secure-store`. The session renews silently before it expires, and you're logged out automatically when the refresh token is rejected.
- **Clock:** a **shift ring** around the live timer. One full turn is the planned shift; worked time is orange, breaks are amber gaps, overtime is an outer ink lap, lateness is a red sliver, and a dot marks "now". Clock in with one tap, then **slide to clock out**. There's a "stamp" animation on clock-in, plus haptics. Below the ring is a **day timeline** of planned vs actual. A large clock-in/out button with a live timer, corrected for any difference between the phone's clock and the server's. Start and end breaks with a running break timer. Today's planned shift and actual time are shown side by side, with progress, lateness and overtime. The break rule is re-checked live on the device, with "due soon" and "required" banners.
- **Shifts:** upcoming shifts for the next 14 days, grouped by day, with this week's totals.
- **History:** entries grouped by day or week, showing hours, overtime, lateness, short-break flags and a status badge (pending, approved or corrected) plus the correction note. Pages load as you scroll.
- **Profile:** upload an avatar (Supabase Storage), switch between **English and العربية** (the whole app mirrors to RTL with IBM Plex Sans Arabic, and API errors are localised too), choose System, Light or Dark theme, sign out.
- **Branding:** a custom app icon, adaptive Android icons, and a light/dark splash screen that stays up until the session is restored.
- **Reminders (bonus):** local notifications 15 minutes before a shift starts and when a break becomes due. They work offline and in Expo Go.
- Every screen has a loading skeleton, an error state with retry, an empty state and pull-to-refresh.

## Structure

```
src/
├── app/                   Expo Router routes (thin): (auth)/…, (app)/ tabs
├── core/                  api client (timeout, single-flight refresh), session store, query client, formatting
├── features/              auth · clock · shifts · history · profile · notifications
│   └── clock/             api hooks (optimistic breaks), ShiftRing (SVG), DayTimeline, SlideToConfirm, live maths
├── i18n/                  en/ar strings, I18nProvider (RTL switch + reload)
├── ui/                    design-system components (Text, Button, Card, Input, Skeleton, Badge, …)
└── theme/                 tokens (colour, type, spacing) + ThemeProvider + makeStyles
```

## Performance notes

- Only `LiveTimer` re-renders every second. Everything else on the clock screen is memoised and updates at most every 15–30 s.
- Breaks toggle optimistically: the UI updates instantly and rolls back if the server rejects the change.
- Styles are created once per theme (`makeStyles` caches them per theme).
- Lists use `FlatList` / `SectionList` with infinite queries, and data refetches when the app returns to the foreground.

```bash
npm run typecheck
```
