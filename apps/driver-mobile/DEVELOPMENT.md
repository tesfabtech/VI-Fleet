# VI-Fleet Driver Mobile

Native Android and iOS application built with Expo, React Native, Expo Router, and TypeScript.

## 1. Install Dependencies

From the repository root:

```powershell
cd apps/driver-mobile
npm ci
```

## 2. Configure the API URL

Create your local environment file:

```powershell
Copy-Item .env.example .env
```

Set `EXPO_PUBLIC_API_BASE_URL` in `.env`.

For an Android phone connected to the same Wi-Fi as your development computer, use your computer's LAN IP address:

```env
EXPO_PUBLIC_API_BASE_URL=http://192.168.8.30:3000
```

For a simulator or local development environment, use the appropriate backend address.

Never commit `.env` or put secrets in `EXPO_PUBLIC_` variables.

## 3. Start the VI-Fleet Backend

From the repository root:

```bash
npm run dev -- --hostname 0.0.0.0
```

Keep the backend running while developing the mobile app.

## 4. Run the Mobile Application

### 4.1 Get an Android Development Build

VI-Fleet uses a custom Expo Development Build, not Expo Go.

A Development Build is an installable Android application containing the native dependencies and development tools required by VI-Fleet. You install it on your phone once, then use it during normal development.

**If you already have a compatible Development Build installed, skip this step.**

To create a new Development Build, you need an Expo account and access to the VI-Fleet EAS project.

#### Create an Expo account

1. Visit [https://expo.dev/signup](https://expo.dev/signup).
2. Create an account using your own email address.
3. Verify your email and sign in.
4. Install or use the EAS CLI from the mobile app directory.

```bash
npx eas-cli login
```

Sign in using your own Expo account credentials.

#### Get access to the VI-Fleet EAS project

The VI-Fleet EAS project is owned by the project owner.

- Expo account: `tesfa94`
- EAS project: `vi-fleet-driver`
- Project URL: https://expo.dev/accounts/tesfa94/projects/vi-fleet-driver

Your Expo account must be granted access to this EAS project by its owner before you can create cloud builds.

Ask the project owner to invite your Expo account and grant the permissions required to use EAS Build. Do not use another developer's password or share personal account credentials.

Once access is granted, authenticate with your own account:

```bash
npx eas-cli login
```

#### Create the Android Development Build

From `apps/driver-mobile`:

```bash
npx eas-cli build --platform android --profile development
```

When the build finishes, open the installation link provided by EAS on your Android phone and install the application.

You normally only need a new Development Build when native dependencies or native app configuration change. Ordinary JavaScript and TypeScript changes do not require rebuilding it.

### 4.2 Start the Expo Development Server

After installing the Development Build, open a terminal in `apps/driver-mobile` and run:

```bash
npx expo start --dev-client
```

Open the installed VI-Fleet Development Build on your Android phone and connect it to the running development server.

Your phone and development computer should be on the same network.

## 5. Understanding the Two Types of Credentials

There are two completely separate accounts involved in development.

### Expo account credentials

These are the email and password you use for your Expo account.

**Used for:**
- Signing in to Expo and EAS CLI.
- Accessing the VI-Fleet EAS project, once the owner grants permission.
- Creating and managing cloud Development Builds.
- Accessing EAS build information and project services according to your permissions.

**When are they needed?**

You need an Expo account when you want to create or manage cloud builds. You do not need an Expo account just to run an already-installed Development Build against the local Expo development server.

### VI-Fleet application credentials

These are the username/email and password for your VI-Fleet user account.

**Used for:**
- Signing in to the actual VI-Fleet mobile application.
- Accessing your driver dashboard and assigned trips.
- Using the mobile app's authenticated features.

Use a VI-Fleet account that has the required driver access.

**When are they needed?**

You need VI-Fleet credentials when you sign in to the mobile application. Expo credentials cannot be used to sign in to VI-Fleet.

### Quick comparison

| Task | Credentials required |
|---|---|
| Install dependencies | Neither |
| Start the VI-Fleet backend | Your normal development environment |
| Start Expo with `npx expo start --dev-client` | Neither |
| Install an already-created Development Build | EAS installation link |
| Create an EAS cloud build | Your own Expo account with project access |
| Sign in to the mobile application | VI-Fleet driver account |

## 6. Useful Commands

Run these from `apps/driver-mobile` unless stated otherwise.

| Purpose | Command |
|---|---|
| Install dependencies | `npm ci` |
| Start development server | `npx expo start --dev-client` |
| Clear Expo cache | `npx expo start --dev-client --clear` |
| Type-check mobile app | `npm run typecheck` |
| Check Expo dependencies | `npx expo-doctor` |
| Create Android Development Build | `npx eas-cli build --platform android --profile development` |
| Create Android Preview Build | `npx eas-cli build --platform android --profile preview` |

## 7. Development Rules

- Keep mobile dependencies and the mobile lockfile inside `apps/driver-mobile`.
- Never commit `.env`.
- Never put private secrets in `EXPO_PUBLIC_` variables.
- Follow the normal VI-Fleet feature branch and pull request workflow.
- Rebuild the Development Build only when native dependencies or native configuration change.
- Reuse existing VI-Fleet backend APIs and services. Do not duplicate business logic in the mobile app.