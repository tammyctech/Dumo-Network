# PollEye Mobile

Standalone Android/iOS app built with React Native and Expo. The app reuses the existing PollEye launcher icon from `frontend/public/logos/polleye-icon.png` and follows the public mobile web visual system. It is separate from the Vite website.

## Included

- Live public monitoring overview and party totals, refreshed every 60 seconds.
- Searchable results by local government.
- Four-stage public result submission: election and polling unit, result-sheet photo, voter figures, and party-by-party votes.
- Result validation before upload, including party totals matching valid votes.
- Private incident reporting with location, category, severity, description, and optional video evidence.
- Camera and photo/video library selection.
- Shared public API; no changes to agent or administrator login.

## Run locally

Use Node.js 20.19.4 or newer:

```bash
cd apps/mobile
npm install
npx expo start
```

## Build an installable Android APK

An Expo account is required for EAS cloud builds. Sign in and link this app to an Expo project once:

```bash
npm install --global eas-cli
eas login
cd apps/mobile
eas build:configure
```

Then build the APK:

```bash
eas build --platform android --profile preview
```

The `preview` profile is configured to produce an installable APK. EAS prints the APK download URL when the cloud build completes. The repository's `npm run build` and `npm run build:android` scripts run this same preview build.

Set `EXPO_PUBLIC_API_URL` if the app should use a different API origin. The default is `https://dumo-network.vercel.app`.

## Scope

This is the public PollEye app. Agent and administrator authentication and dashboards are outside its scope.
