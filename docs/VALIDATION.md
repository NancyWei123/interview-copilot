# Validation status

Validated on 2026-08-10 with Node.js 24 on Linux:

- `npm install` completed with a lockfile;
- Prettier formatting check passed;
- ESLint passed for client, gateway, and desktop host;
- strict TypeScript checks passed for all three workspaces;
- 19 automated tests passed;
- client, gateway, Electron main process, and preload production builds completed;
- Capacitor synchronized the latest web bundle into Android and iOS projects;
- local gateway `/health` and `/api/discovery` smoke checks passed;
- production dependency audit reported zero known vulnerabilities at the selected severity gate;
- repository secret-pattern scan found no embedded provider keys.

Platform-specific release builds still require their native host toolchains:

- Android: Android Studio/JDK and the Gradle wrapper distribution;
- iOS: macOS, Xcode, CocoaPods, and Apple signing configuration;
- Windows installer: Windows and the signing certificate used by the publisher.

Before a real release, test Windows loopback audio, camera permissions, local-network prompts, and at least one text and multi-image request against each API account/model actually configured by the user.
