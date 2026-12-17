# AMT Warehouse Android User App

This project builds a standalone Android APK for the existing AMT Warehouse **read-only** User App.

## What the APK contains

- A native Android application shell built with Capacitor.
- The current `user.html` and `user-app.js` copied from the repository root at build time.
- The Supabase JavaScript client bundled locally in the APK (no CDN download needed for the client library).
- Existing read-only warehouse, category, product, stock-balance, price, notes, and local snapshot behavior.
- No admin screens and no database write features.

The app still needs an internet connection to retrieve current Supabase data. Previously cached data may be shown when offline.

## Build

The GitHub Actions workflow **Build AMT Warehouse Android APK** builds a debug APK on pull requests, pushes to main, or manual dispatch. The generated APK is uploaded as a workflow artifact named `amt-warehouse-user-debug-apk`.

The debug APK is for direct testing and installation. A separately signed release APK/AAB and Google Play publishing are not included. A release signing key must remain under the owner's control and must not be committed to this repository.

## App identity

- Display name: AMT Warehouse
- Android application ID: `com.amtwarehouse.user`
- Minimum Android version: Android 7 (API 24), subject to the Capacitor Android support baseline.
