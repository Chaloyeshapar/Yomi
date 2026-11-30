# Yomi

<img src="assets/images/icon.png" alt="Yomi app icon" width="88">

**Yomi** is a video player for Android and iOS, built with Expo and React Native. Android is the primary target, with iOS supported from the same codebase.

Yomi combines an on-device video library and a gesture-driven player with playlists, watch history, WebDAV browsing, and Cloudflare R2 integration.

## Features

### Video library
- Browse videos by folder, folder tree, or the complete library.
- Choose list or grid view for every screen (Settings → List or grid view), sort naturally, and search the library.
- Resume playback and see new-video and watch-progress markers.
- Hide folders and select multiple videos to play, share, delete, or add to playlists.

### Video player
- Resume playback, autoplay, shuffle, and repeat.
- Playback speed from 0.25× to 4×.
- Select audio and subtitle tracks.
- Load external SRT, VTT, and ASS subtitle files, with timing delay and subtitle styling controls.
- Choose video scaling, rotate the display, lock player controls, and use picture-in-picture.
- Support background playback where the platform and device allow it.

### Gestures and controls
- Swipe to seek and adjust brightness or volume.
- Double-tap playback controls.
- Pinch to zoom and pan.
- Press and hold to temporarily increase playback speed to 2×; the speed is adjustable.
- Customize player button size, opacity, background darkness, and visibility.

### Playlists, network, and cloud
- Create playlists and keep watch history.
- Play a video from a URL.
- Browse and stream from WebDAV servers.
- Connect Cloudflare R2 buckets to list, stream, download, rename, and delete videos, with optional thumbnails (off by default). Each one downloads only the video's index and first frame, never more than a set limit (0.5 MB unless changed below), then stays cached. Videos that need more keep the film icon. For almost no data, upload a picture under 100 KB with the same name next to a video (`Film.mp4` and `Film.jpg`).
- Optionally ship a shared, read-only R2 storage that is unlocked with a password.
- **Downloads** lists unfinished and finished downloads. Open it from a tab in the bottom bar or from an icon at the top of Videos (**Settings → Appearance → Downloads button**). Pause and resume from where it stopped, or cancel, which deletes the partial file. One video downloads at a time; the rest wait.
- Keep downloads in internal storage or on an SD card (**Settings → Network & downloads**), and move existing ones between them. App settings, playlists, passwords and thumbnails stay in internal storage.
- Play downloaded videos offline, and optionally copy downloads to the device gallery.
- Open videos shared from other apps.

### Personalization and data
- Choose themes, including an optional liquid-glass appearance.
- Customize folder colours and optionally show a Playlists tab.
- Tune gestures and preferred languages.
- Back up and restore app data without a recovery key. The backup file holds your passwords as readable text, so keep it private.
- Store R2 credentials and WebDAV passwords in secure storage.

## Over-the-air updates

Yomi uses EAS Update to deliver JavaScript, assets, and dynamic app-config changes that are compatible with the installed native runtime. Native dependency, permission, plugin, or other native-runtime changes still require a new APK/AAB.

The first build you distribute should include `expo-updates` and this EAS configuration. Since no earlier Yomi builds have been distributed, there is no separate migration build to prepare: make the first public build OTA-ready from the start.

## Thumbnail settings

Thumbnail behavior is controlled by each user inside **Settings → Network & downloads**. No Expo/EAS thumbnail environment variables are needed. The settings are saved on that phone:

- **Maximum data per thumbnail:** 32 KB to 2048 KB.
- **Thumbnail width:** 64 to 480 pixels; height follows the video frame ratio.
- **JPEG image quality:** 10% to 90%.

Changing a thumbnail setting clears cached previews so they are regenerated using the new values. The **Show R2 video thumbnails** switch can disable thumbnail downloads entirely.

## Shared R2 storage (optional)

Yomi connects to the shared Cloudflare R2 bucket through the Fileshare bot running on Render. The app never stores or receives the bucket's Access Key ID or Secret Access Key.

### Render environment

Keep the existing server-side R2 settings on the Render bot service:

| Name | Meaning |
| --- | --- |
| `R2_ACCOUNT_ID` | Cloudflare Account ID |
| `R2_BUCKET_NAME` (or `R2_BUCKET`) | Shared bucket name |
| `R2_ACCESS_KEY_ID` | Server-side R2 access key |
| `R2_SECRET_ACCESS_KEY` | Server-side R2 secret key |
| `R2PASS` | Password users enter in Yomi; keep this only in Render |

Use an R2 API token scoped to this bucket with **Object Read** permission. The Fileshare service exposes `/api/shared-drive/unlock`, `/api/shared-drive/list`, and the authenticated byte-range stream at `/api/shared-drive/stream/{key}`.

### Expo environment

Set just one variable in each EAS environment (`development`, `preview`, and `production`):

| Name | Value |
| --- | --- |
| `BASE_URL` | Root HTTPS URL of the Render bot service, e.g. `https://your-service.onrender.com` |

Do not set `R2PASS` or any Cloudflare R2 credentials in Expo. Publish an EAS Update after changing `BASE_URL`.

When a user opens Shared storage, Yomi sends the password to Render over HTTPS. Render returns a 12-hour session token held in app memory only. Listing, playback, thumbnail, and download requests send it in an Authorization header; Render verifies it for each request and byte-range read.

Changing `R2PASS` and restarting Render invalidates existing API tokens at the next request. An already-streaming response may finish its current transfer. Older APKs or updates that still contain the old encrypted implementation must be updated. If an old build was distributed, rotate the Cloudflare R2 API token too to invalidate any credentials extracted from it.

## App size

Android builds include only the ARM processor types (`armeabi-v7a` and `arm64-v8a`), which keeps the APK small. To run on an x86 emulator, add `x86_64` to `buildArchs` in `app.json` for that build.

## Requirements

- Node.js and npm.
- Android Studio and the Android SDK for local Android builds.
- Xcode on macOS for local iOS builds.
- An Expo account and EAS access for cloud builds.

Yomi uses native modules, including `expo-video`, media-library access, secure storage, and device controls. **Expo Go is not a supported runtime for this project.** Use a native build for development and testing.

## Getting started

Clone this repository and install dependencies:

```bash
git clone https://github.com/Chaloyeshapar/Yomi.git
cd Yomi
npm install
```

Run a native development build locally:

```bash
npm run android
```

On macOS with Xcode installed, run the iOS app with:

```bash
npm run ios
```

The `start` script is also available for starting the Expo bundler:

```bash
npm run start
```

## Cloud builds with EAS

The repository includes three Android build profiles in `eas.json`:

| Profile | Output | Use |
| --- | --- | --- |
| `preview` | APK | Internal testing and distribution |
| `production` | APK | Production APK |
| `store` | Android App Bundle (AAB) | Google Play submission |

Build an APK for internal testing:

```bash
npx eas-cli@latest build --platform android --profile preview
```

Build the production APK:

```bash
npx eas-cli@latest build --platform android --profile production
```

Build an Android App Bundle for Google Play:

```bash
npx eas-cli@latest build --platform android --profile store
```

The EAS configuration uses remote app-version management and automatically increments build numbers for these profiles.

### Expo project configuration

This repository has its own Expo configuration in `app.json`, including its Expo account owner and EAS project ID. Keep this repository's Expo/EAS identity separate from any other Yomi repository: use the `app.json` and `eas.json` from the checkout you are building, and do not copy another repository's project ID or build configuration into this one.

Native app identifiers and plugin settings are also defined in `app.json`. Review that file before changing application identity, native permissions, plugins, or build properties.

## Quality checks

Run the checks defined by this repository:

```bash
npm run typecheck
npm run lint
npm test
```

## Project structure

```text
.
├── assets/             # App icons, splash screen, and other assets
├── src/
│   ├── app/            # Expo Router routes and screens
│   ├── components/     # Shared UI components
│   ├── lib/            # Library, storage, subtitles, WebDAV, and R2 logic
│   ├── player/         # Player screen, controls, and gestures
│   └── theme.ts        # Theme definitions
├── modules/            # Local native module that finds the SD card
├── tests/              # Unit tests
├── app.json            # Expo app and native configuration
├── eas.json            # EAS build and submit profiles
├── package.json        # Dependencies and project scripts
└── tsconfig.json       # TypeScript configuration
```

## Known limitations

| Limitation | Details |
| --- | --- |
| Software video decoders | Yomi uses device decoders through `expo-video`; some formats or audio codecs (including AC-3, DTS, and TrueHD) may not play on a given device. |
| Background R2 downloads | Downloads run while Yomi is open or recently used. If Android closes the app, they wait, paused, in the Downloads tab. |
| SD card | Removable cards only. Uninstalling Yomi deletes its downloads there too. |
| Very large R2 renames | R2 files larger than approximately 5 GB cannot be renamed using the current single-request copy flow. |
| HLS and DASH in R2 buckets | These streaming formats are not supported for R2 playback because each segment would need its own signed URL. |
| SMB, FTP, and SFTP | These protocols are not implemented; WebDAV is supported. |
| Additional library features | A vault, recycle bin, local-file renaming, and Android TV interface are not implemented. |
| Local sidecar subtitles on Android | Android media access is limited to video files, so subtitles beside local videos must be selected from the player subtitle panel. |
| Styled external ASS subtitles | External ASS subtitles are displayed as plain text. |

## License

Yomi is distributed under the [GNU General Public License v3.0](LICENSE).
