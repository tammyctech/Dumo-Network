# PollEye Mobile

Standalone React Native application built with Expo. The app reuses the PollEye launcher icon from `frontend/public/logos/polleye-icon.png` and is designed to mirror the public mobile web experience.

## Run locally

```bash
cd apps/mobile
npm install
npx expo start
```

## Android APK

Install EAS CLI and sign in, then configure an Expo EAS project:

```bash
npm install --global eas-cli
eas build:configure
eas build --platform android --profile preview
```

The `preview` profile should be configured for an installable APK in `eas.json` before building. The app uses the deployed Dumo Network API by default; set `EXPO_PUBLIC_API_URL` to the API origin when running against another environment.

## Scope

This project is separate from the Vite website. Do not change agent or administrator login flows as part of the public mobile app.
