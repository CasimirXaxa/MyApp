# Publishing KaryaFlow to the Play Store

KaryaFlow is an offline-bundled WebView app, so it ships to Play like any app.
You upload an **AAB** (Android App Bundle) signed with **your own** release key.

> ⚠️ The app controls personal automations and talks to your private n8n. Decide
> whether you actually want it *public*. For personal/family use you can just
> install the APK directly, or use Play's **Internal testing** track (invite-only)
> instead of a public release.

## 1. One-time: create your release key
```bash
cd android
keytool -genkeypair -v -keystore karyaflow-release.jks \
  -alias karyaflow -keyalg RSA -keysize 2048 -validity 10000
cp keystore.properties.example keystore.properties
# edit keystore.properties with the passwords you just set
```
Back up `karyaflow-release.jks` and its passwords somewhere safe. **If you lose
them you can never update the app again.** (Enrolling in *Play App Signing* lets
Google hold the final key and makes lost upload keys recoverable — recommended.)

## 2. Build the AAB
```bash
cd android
./gradlew bundleRelease
# → app/build/outputs/bundle/release/app-release.aab
```
(Needs a full Android SDK + internet for the Android Gradle Plugin. The minimal
SDK in a cloud sandbox can't do this — build on your own machine / Android Studio:
**Build → Generate Signed Bundle → Android App Bundle**.)

Bump `versionCode` in `app/build.gradle` (and the manifest) for **every** upload.

## 3. Play Console
1. Create a developer account (one-time US$25) at play.google.com/console.
2. **Create app** → name "KaryaFlow", app/free, declarations.
3. **Release → Testing → Internal testing** (safest first) → **Create release** →
   upload the `.aab` → add testers → roll out. Promote to Production later.
4. Fill required sections: **App content** (privacy policy URL, data safety —
   declare that data stays on-device / goes only to the user's own n8n; ads: none),
   **Content rating** questionnaire, **Target audience**, **Store listing**
   (short + full description, icon 512×512, feature graphic 1024×500, ≥2
   screenshots), **App access** (explain it needs a self-hosted n8n server, give
   test credentials or a note).

## Data-safety notes (true for KaryaFlow)
- No account, no analytics, no ads, no third-party SDKs.
- All settings/credentials are stored **on the device** (localStorage) and sent
  only to the server URL the user configures. A short privacy policy saying
  exactly this is enough.

## Alternative: no Play Store
- **Direct APK**: send `build/karyaflow-debug.apk` (or a release-signed APK) and
  install from unknown sources. Simplest for personal use.
- **TWA (Trusted Web Activity)** over HTTPS: if you host the PWA on an HTTPS
  domain you can wrap it with Bubblewrap for a Play listing without bundling —
  but it then needs the server online to open.
