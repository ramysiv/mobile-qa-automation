# Mobile & Game QA Automation

[![CI](https://github.com/ramysiv/mobile-qa-automation/actions/workflows/ci.yml/badge.svg)](https://github.com/ramysiv/mobile-qa-automation/actions/workflows/ci.yml)
![Node](https://img.shields.io/badge/node-%E2%89%A522.12-339933?logo=node.js&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)
![Appium](https://img.shields.io/badge/Appium-2-662D91)
![Maestro](https://img.shields.io/badge/Maestro-flows-6C47FF)

Two complementary mobile test-automation layers for **Android and iOS** in one small, reviewable repo:

| Layer                                                  | Best at                                                             | Lives in                           |
| ------------------------------------------------------ | ------------------------------------------------------------------- | ---------------------------------- |
| **[Maestro](https://maestro.mobile.dev)** (YAML)       | Fast, readable smoke & regression flows; whole team can read/write  | `maestro/`                         |
| **Appium 2 + WebdriverIO + TypeScript** (Page Objects) | Deep, programmable tests: device control, ADB, logs, network, hooks | `src/`, `tests/mobile/`, `config/` |

The app under test is SauceLabs' open-source **My Demo App (React Native)**: `com.saucelabs.mydemoapp.rn` on both platforms.

Built by **Ramy Bezerra**, Senior QA Automation / SDET & Game QA ([@ramysiv](https://github.com/ramysiv)).

> **CI is green without a device.** `npm test` runs an offline suite that validates every Maestro flow, the Appium
> capability builders and the ADB command builders, so each push is verified in under a second on a plain GitHub runner.

---

## Maestro vs Appium 2: when to use which

| Question                                         | Maestro                               | Appium 2 + WebdriverIO                           |
| ------------------------------------------------ | ------------------------------------- | ------------------------------------------------ |
| Authoring speed / readability                    | Excellent: declarative YAML           | Good: TypeScript + Page Objects                  |
| Flakiness handling                               | Built-in auto-waiting & retries       | Explicit waits you control                       |
| Needs programming skills                         | No                                    | Yes                                              |
| Device-level control (ADB, logcat, network, DB)  | Limited                               | Full: Appium commands + `adb` from the test code |
| Complex data setup, API calls, custom assertions | Awkward                               | Natural: it is just TypeScript                   |
| Reusable domain abstractions                     | Subflows                              | Page Objects, fixtures, utilities                |
| Ideal role                                       | **Smoke / PR gate, deep-link checks** | **Regression, debugging-heavy and edge cases**   |

**Rule of thumb used here:** Maestro is the fast, always-on gate (`smoke`); Appium covers what needs code and
device access (offline behaviour, logs, state resets, Firebase event verification).

---

## Repository layout

```text
mobile-qa-automation/
├── maestro/
│   ├── config.yaml                  # workspace config: flows/*, smoke + regression tags
│   ├── flows/
│   │   ├── login.yaml               # valid + locked-out login (smoke, regression)
│   │   ├── checkout-smoke.yaml      # login subflow -> add to cart -> badge -> checkout (smoke)
│   │   └── deep-link-navigation.yaml# mydemoapprn:// routes (regression)
│   └── subflows/
│       ├── login-standard.yaml      # reusable: clean state + standard user login
│       └── tap-test-id.yaml         # cross-platform tap on the app's test ids
├── config/
│   ├── wdio.shared.conf.ts          # runner, mocha, Appium service, specs
│   ├── wdio.android.conf.ts         # UiAutomator2 capabilities
│   └── wdio.ios.conf.ts             # XCUITest capabilities
├── src/
│   ├── screens/                     # Page Object Model
│   │   ├── BaseScreen.ts            #   interaction primitives, deep links, app reset
│   │   ├── LoginScreen.ts
│   │   └── CatalogScreen.ts
│   └── utils/
│       ├── adb-helpers.ts           # logcat filter, reset state, deep link, network, Firebase DebugView
│       ├── capabilities.ts          # pure Appium capability builders
│       ├── selectors.ts             # typed `~accessibility-id` selectors
│       └── maestro-validator.ts     # offline Maestro flow validator
├── tests/
│   ├── mobile/                      # device specs (Appium): login.spec.ts, catalog.spec.ts
│   └── unit/                        # offline suite run by `npm test` and CI
│       ├── maestro-flows.test.ts
│       ├── capabilities.test.ts
│       └── adb-helpers.test.ts
├── .github/workflows/ci.yml         # typecheck, lint, format check, test
└── apps/                            # put the .apk / .app here (not committed)
```

### Design notes

- **Cross-platform selectors.** The demo app exposes ids as `accessibilityLabel` on Android and `testID` on iOS.
  Appium's accessibility-id strategy (`~id`) resolves both, so Page Objects use one typed selector
  (`AccessibilityIdSelector = \`~${string}\``). In Maestro, the `tap-test-id`subflow picks`text`(Android) or`id` (iOS).
- **Platform differences stay in one place.** Android has a header menu button / cart button, iOS uses the tab bar.
  Page Objects and flows branch on the platform in exactly those spots.
- **Config split, not `if (platform)`.** Android and iOS capabilities live in separate typed builders and config files that share one base.
- **Testable without a device.** Capabilities and `adb` commands are pure functions returning data (argv arrays, never shell strings),
  so they are unit-tested and safe against injection.

---

## Quick start

```bash
git clone https://github.com/ramysiv/mobile-qa-automation.git
cd mobile-qa-automation
npm ci

npm run typecheck   # strict TypeScript
npm run lint        # ESLint (typescript-eslint) + Prettier compatible
npm test            # offline suite: Maestro flows, capabilities, ADB helpers
```

### 1. Get the app

Download the My Demo App (RN) binaries from <https://github.com/saucelabs/my-demo-app-rn/releases> into `apps/`
and copy `.env.example` to `.env` (or export the variables):

```bash
export ANDROID_APP=./apps/MyDemoApp.apk      # Android Emulator / device
export IOS_APP=./apps/MyDemoApp.app             # iOS Simulator build
```

### 2. Android Emulator

```bash
# Prerequisites: Android Studio + SDK, JDK 17+, ANDROID_HOME set
sdkmanager "system-images;android-34;google_apis;x86_64"
avdmanager create avd -n Pixel_7_API_34 -k "system-images;android-34;google_apis;x86_64" -d pixel_7
emulator -avd Pixel_7_API_34 &
adb wait-for-device && adb shell getprop sys.boot_completed   # 1 when ready
adb install apps/MyDemoApp.apk
```

### 3. iOS Simulator (macOS only)

```bash
# Prerequisites: Xcode + command line tools
xcrun simctl list devices available
xcrun simctl boot "iPhone 15"
xcrun simctl install booted apps/MyDemoApp.app
```

### 4. Run Maestro

```bash
curl -fsSL "https://get.maestro.mobile.dev" | bash        # install Maestro CLI
npm run maestro:smoke          # maestro test --include-tags=smoke maestro
npm run maestro:regression     # maestro test --include-tags=regression maestro
maestro test maestro/flows/login.yaml                      # a single flow
```

### 5. Run Appium 2 + WebdriverIO

```bash
npm run appium:drivers         # installs the uiautomator2 + xcuitest Appium drivers once
npm run test:android           # Appium server is started by the WDIO Appium service
npm run test:ios
```

---

## ADB debugging workflow

`src/utils/adb-helpers.ts` turns the commands used in day-to-day Android debugging into tested, reusable helpers.
Every helper has a builder (returns the `adb` argv) and an `AdbClient` method that executes it.

| Task                         | Command it builds                                                         | Helper                                |
| ---------------------------- | ------------------------------------------------------------------------- | ------------------------------------- |
| Filtered logcat              | `adb logcat -v threadtime ReactNativeJS:W AndroidRuntime:W *:S`           | `buildLogcatArgs`, `filterLogcat`     |
| Clear logs before a scenario | `adb logcat -c`                                                           | `AdbClient.clearLogs()`               |
| Reset app state              | `adb shell am force-stop <pkg>` -> `pm clear <pkg>` -> launch             | `AdbClient.resetAppState()`           |
| Fire a deep link             | `adb shell am start -W -a android.intent.action.VIEW -d <url> <pkg>`      | `AdbClient.openDeepLink(url)`         |
| Go offline / back online     | `adb shell cmd connectivity airplane-mode enable`, `svc wifi`, `svc data` | `AdbClient.setOffline(true)`          |
| Firebase Analytics DebugView | `adb shell setprop debug.firebase.analytics.app <pkg>`                    | `AdbClient.enableFirebaseDebugView()` |

A typical debugging session:

```bash
adb devices                                                        # find the serial
adb logcat -c                                                      # start from a clean buffer
adb shell am start -W -a android.intent.action.VIEW \
  -d "mydemoapprn://cart" com.saucelabs.mydemoapp.rn               # reproduce through a deep link
adb logcat -d -v threadtime ReactNativeJS:V AndroidRuntime:E *:S   # read only what matters
adb shell setprop debug.firebase.analytics.app com.saucelabs.mydemoapp.rn
adb logcat -s FA FA-SVC                                            # watch Firebase Analytics events live
```

The same flow from a test:

```ts
const adb = new AdbClient('com.saucelabs.mydemoapp.rn', { serial: 'emulator-5554' });
await adb.clearLogs();
await adb.enableFirebaseDebugView();
await adb.setOffline(true);
// ...exercise the app...
const events = await adb.readLogs({ tags: FIREBASE_ANALYTICS_TAGS, contains: 'login' });
```

---

## What the offline test suite verifies

`npm test` runs in well under a second and needs no emulator, so it is the CI gate:

- **Maestro flows:** two-document structure, `appId`, `name`, `tags` limited to those in `config.yaml`, only known Maestro
  commands, valid `runFlow` platforms, every `runFlow` target exists, every `${VAR}` a subflow needs is passed by its caller,
  no circular references. Includes negative tests proving the validator catches typos and missing files.
- **Required coverage:** `login.yaml` uses `launchApp`/`tapOn`/`inputText`/`assertVisible`; `checkout-smoke.yaml` reuses
  `login-standard.yaml` and verifies the cart badge and checkout screen; `deep-link-navigation.yaml` only opens the app scheme.
- **Appium capabilities:** Android (UiAutomator2) and iOS (XCUITest) builders, env mapping, `appium:` prefixing, and both WDIO configs.
- **ADB helpers:** logcat, app reset, deep link, network, Firebase DebugView builders, input validation and logcat parsing/filtering.

---

## Recommended GitHub repository settings

**Description**

> Mobile & Game QA automation: Maestro flows + Appium 2 / WebdriverIO / TypeScript with Page Objects, ADB debugging helpers and an offline-validated CI.

**Topics**

`mobile-testing` · `appium` · `maestro` · `webdriverio` · `typescript` · `qa-automation` · `android` · `ios` · `game-qa`

```bash
gh repo edit ramysiv/mobile-qa-automation \
  --description "Mobile & Game QA automation: Maestro flows + Appium 2 / WebdriverIO / TypeScript with Page Objects, ADB debugging helpers and an offline-validated CI." \
  --add-topic mobile-testing --add-topic appium --add-topic maestro --add-topic webdriverio \
  --add-topic typescript --add-topic qa-automation --add-topic android --add-topic ios --add-topic game-qa
```

---

## More from me

- [`qa-automation-portfolio`](https://github.com/ramysiv/qa-automation-portfolio): Playwright + TypeScript, API testing, k6, Docker and GitHub Actions.
- [`demoqa-automation-cypress`](https://github.com/ramysiv/demoqa-automation-cypress): Cypress E2E automation for DemoQA.

## License

[MIT](LICENSE)
