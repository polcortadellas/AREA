# AREA Android client

React Native 0.88 + TypeScript app for Android. The server address is chosen at runtime, in the app, so a single APK works against any AREA server.

| Concern      | Library                                                                                     |
| ------------ | ------------------------------------------------------------------------------------------- |
| Navigation   | React Navigation (native stack + bottom tabs)                                               |
| Translations | i18next + react-i18next (EN/ES), react-native-localize                                      |
| Storage      | AsyncStorage (server URL, language), Android Keystore (`react-native-keychain`) for the JWT |
| Tests        | Jest + React Native Testing Library                                                         |

## Getting started

Requirements: Node.js 22.11+, JDK 17, Android SDK (Android Studio) with an emulator or a device with USB debugging.

From the repo root, one command starts the backend, boots the `area` emulator, installs the debug app and runs Metro with hot reload (Ctrl+C stops Metro):

```bash
make android                 # other emulator: make android AVD=<name>; SDK elsewhere: ANDROID_HOME=<path>
```

By default `make android` starts the emulator with `-gpu auto` (lavapipe/swangle), capped software-renderer and CPU/RAM usage (`LP_NUM_THREADS=2`, `EMU_MEM=2560`, `EMU_CORES=2`, `nice -n 10`), and builds only the active device ABI (`--active-arch-only`) with `--max-workers=2` so the desktop stays responsive on Linux laptops. Override any of `EMU_GPU`, `EMU_MEM`, or `EMU_CORES` on the command line if needed (e.g. `make android EMU_GPU=host`).

Or step by step, from `mobile/` (needs `ANDROID_HOME` set and `adb` on the `PATH`):

```bash
npm ci
npm start          # Metro bundler
npm run android    # build a debug APK and install it on the running emulator/device
```

Metro runs on port 8082, not React Native's default 8081, because the web app uses 8081.

| Script                                  | What it does                                                |
| --------------------------------------- | ----------------------------------------------------------- |
| `npm start`                             | Metro bundler with fast refresh                             |
| `npm run android`                       | Debug build, installed on the connected emulator/device     |
| `npm test`                              | Run every test once                                         |
| `npm run lint` / `typecheck` / `format` | ESLint, `tsc`, Prettier (`make lint-mobile` runs all three) |

## Installing the APK from Docker Compose

`docker compose up --build` writes a release APK (arm64 for phones, x86_64 for emulators) to `./dist/AREA.apk`.

```bash
adb install -r dist/AREA.apk   # emulator or USB device
```

Or copy the file to the phone and open it (allow "Install unknown apps" for your file manager).

If the phone or emulator has a version from before 2 January 2027, uninstall it first. The signing key changed, and Android refuses an update signed with another key. You will have to enter the server address and log in again.

```bash
adb uninstall com.areamobile
```

## Server address

On first launch the app asks for the server address; it is saved on the device and can be changed later from **Server settings**. **Test connection** calls `GET /ping` on that address and expects `pong`.

| Where the app runs                        | Address to enter                                                                                 |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Android emulator, server on your computer | `http://10.0.2.2:8080` (the emulator's alias for the host)                                       |
| Phone on the same Wi-Fi                   | `http://<your computer's LAN IP>:8080`, e.g. `http://192.168.1.20:8080` (`ip addr` / `ipconfig`) |
| Deployed server                           | `https://area.example.com`                                                                       |

`http://` is assumed when no scheme is typed, so `192.168.1.20:8080` works too. The port is `API_PORT` from `.env` (8080 by default). If the phone cannot connect, check that the firewall on your computer allows incoming connections on that port.

Plain `http://` is allowed in release builds (`android/app/src/main/res/xml/network_security_config.xml`), because a self-hosted server on a LAN rarely has a certificate. Use `https://` for anything reachable from the internet.

## Create an account

**Create an account** on the login screen asks for an email and a password (8 to 128 characters, typed twice) and calls `POST /auth/register`. The next screen says that a confirmation link was sent. The link opens the web client (`PUBLIC_WEB_URL` in `.env`), so with a phone that address must be one the phone can reach; after confirming, log in from the app. With Docker Compose the email arrives in Mailpit, at `http://localhost:8025`.

The server gives the same answer when the email already has an account, so that nobody can find out who is registered. The app cannot say "email taken" either: it reminds the user to log in if they already have an account, and the server e-mails the owner of that address to say so.

## Sign in with Google

**Sign in with Google** opens Google in a Custom Tab. The app gets a nonce from the server, which accepts it only once, makes a PKCE verifier (S256) and a `state`, keeps them in memory for that one sign-in, and Google sends the user back to `com.areamobile:/oauth2redirect`. A redirect with another `state`, or one that arrives when no sign-in is waiting, is rejected and nothing is stored. Otherwise the app trades the code for an ID token, sends it to `POST /auth/google/mobile`, and stores the JWT it gets back in the Keystore, like a password login.

The server needs `GOOGLE_ANDROID_CLIENT_ID`. Create that client in Google Cloud Console (APIs & Services → Credentials → Create credentials → OAuth client ID):

1. Application type **Android**, package name `com.areamobile`.
2. SHA-1 fingerprint `DD:DE:2C:C0:22:FD:9A:C3:56:0F:E2:A1:3F:78:F9:1B:AC:08:FB:58`, from `android/app/debug.keystore`, which signs both debug and release builds (`keytool -list -v -keystore android/app/debug.keystore -storepass android`).
3. In the client's **Advanced settings**, enable **Custom URI scheme**; it is off by default for new Android clients.

The client ID is public, and an Android client has no secret.

To check that a forged redirect is refused, start a Google sign-in, then:

```bash
adb shell 'am start -a android.intent.action.VIEW -d "com.areamobile:/oauth2redirect?state=forged&code=x"'
```

The app shows "Google sign-in failed. Try again." and stays signed out.

## Accessibility and translations

- Shared components in `src/components/` set the accessibility role, label, state and hint, and have touch targets of at least 48dp. Colours (light and dark) meet WCAG AA; the contrast ratios are listed in `src/theme/theme.ts`.
- Errors and connection results are announced by TalkBack (live regions).
- Do not set `accessibilityLabel` on a text field: it hides the typed text from TalkBack. `TextField` links the visible label instead.
- Give loose text inside a card `accessible`, or TalkBack reads it before the card's buttons. Use `SelectableText` for text to copy.
- `./gradlew connectedReleaseAndroidTest` (from `android/`, with an emulator running) opens every screen in both themes and runs the checks of Accessibility Scanner. It uninstalls the app at the end.
- The audit, its fixes and its limits: [docs/ACCESSIBILITY.md](../docs/ACCESSIBILITY.md).
- The language follows the device (English or Spanish, English otherwise) until the user picks one in Settings; the choice is saved.
- Translations live in `src/i18n/locales/{en,es}/common.json`. English is the source of truth: `t('...')` keys are type-checked against it, and type-checking fails if Spanish is missing a key.
- Text written in a component is a lint error (`shared/eslint/no-literal-text.cjs`), and `src/spanish.test.tsx` fails if any English is left on a screen after a switch.
- Texts the server writes in English are translated in the app: `useAboutQuery()` for `/about.json` and `useServerMessage()` for run errors (see the Translations section of `web/README.md`).
- The language switcher also sets Android's language for the app (`AppLocaleModule.kt`), so TalkBack and system dialogs can follow it. This needs Android 13 or later; older versions keep the device language.

## Folder structure

```
index.js              registers the app; loads the crypto.getRandomValues polyfill and i18n first
src/
  App.tsx             providers (safe area, server config, auth) and navigator
  api/                HTTP client with Bearer auth and 401 session cleanup
  navigation/         stack navigator, bottom tabs and route param types
  features/<name>/    one folder per feature
    auth/             login and registration screens, auth context, auth API; google/ holds the PKCE flow
    server/           server address: parsing, persistence, connection check, settings screen
    home/             Workflows tab: connection row and workflow list
    workflows/        workflow list with search and filters
    history/          workflow detail (recent runs, steps) and run detail
    services/         Services tab: linked and available services
    settings/         Settings tab: account, log out, server and language
  components/         accessible building blocks: Button, TextField, StatusBadge, ServiceBadge, ToggleSwitch, Screen, ...
  i18n/               i18next setup and locales/{en,es}/common.json
  theme/              colour, spacing and size tokens
  specs/              TypeScript specs of our native modules (React Native Codegen); Kotlin side in android/...
  storage/            AsyncStorage helpers and Android Keystore token storage
```
