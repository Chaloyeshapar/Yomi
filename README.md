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
- A **Downloads** tab lists unfinished and finished downloads. Pause and resume from where it stopped, or cancel, which deletes the partial file. One video downloads at a time; the rest wait.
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

### Rotate the shared R2 password with OTA

The shared R2 credentials are encrypted by `scripts/seal-r2.js` whenever Expo resolves `app.config.js`. That happens during both EAS Build and EAS Update. The encrypted value is placed in `Constants.expoConfig.extra.builtinR2`, which the app reads when the shared storage is unlocked.

To change only the shared password:

1. In the Expo project's **production** environment variables, change `R2PASS` to the new password. Keep `R2_ACCOUNT_ID`, `R2_BUCKET`, `R2_ACCESS_KEY_ID`, and `R2_SECRET_ACCESS_KEY` unchanged.
2. Keep all five variables at **Sensitive** visibility. Do not use **Secret** visibility: EAS Update must be able to resolve the local dynamic app config.
3. Publish the production update:

   ```bash
   npm run update:production -- --message "Rotate shared R2 password"
   ```

4. Open Yomi with internet access so it can download the update, then restart the app to apply it. An updated app accepts only the new `R2PASS`.

Use digits only: the app shows a number keypad.

**Changing the password does not cut off anyone who knew the old one.** Older APKs, and phones that have not updated, still open with it, and the keys behind it are unchanged. To shut someone out, create a new R2 token in Cloudflare, delete the old one, put the new keys in the EAS variables, then change `R2PASS` and publish.

The update does not contain the plaintext `R2PASS`. Expo uses it as the encryption password while generating a fresh encrypted payload for the same four R2 settings. No new APK/AAB is needed for a password-only change. The installed build must, however, have been built with `expo-updates` and the production channel configured.

For testing, change `R2PASS` in the EAS `preview` environment and publish with:

```bash
npm run update:preview -- --message "Test shared R2 password rotation"
```

### OTA compatibility

- `preview` builds receive the `preview` channel.
- `production` APKs and `store` AABs receive the `production` channel.
- Runtime compatibility follows `expo.version` through the `appVersion` policy. Bump the app version and make a new native build whenever native compatibility changes.
- Updates are downloaded in the background and normally take effect after the app is restarted. Never publish an update that requires native modules or native configuration absent from the target runtime.

## Thumbnail settings (optional)

These Expo environment variables set how R2 thumbnails are made. Use **Plain text** or **Sensitive** visibility.

| Name | Meaning | Default | Allowed |
| --- | --- | --- | --- |
| `THUMBNAIL_MAX_KB` | Most data one thumbnail may download | 500 | 32 to 2048 |
| `THUMBNAIL_WIDTH` | Saved picture width in pixels | 160 | 64 to 480 |
| `THUMBNAIL_QUALITY` | JPEG quality | 30 | 10 to 90 |

To change them without a new APK, edit the variables and run `npm run update:production -- --message "Change thumbnails"` (or `update:preview`). They apply after the app downloads the update and restarts. Pictures already saved keep their size until **Settings → Network & downloads → Clear saved thumbnails**. Changing the data limit retries videos that were over the old one.

## Shared R2 storage (optional)

A build can include one R2 storage that asks for a password every time it is opened, under **Network → Cloudflare R2 storage → Shared storage**. Users can always add their own storage as well.

Create these environment variables on [expo.dev](https://expo.dev) (project → Environment variables) for each environment you build (`development`, `preview`, `production`), with **Sensitive** visibility:

| Name | Value |
| --- | --- |
| `R2PASS` | The access password: digits, 16 or more |
| `R2_ACCOUNT_ID` | Cloudflare Account ID |
| `R2_BUCKET` | Bucket name |
| `R2_ACCESS_KEY_ID` | R2 access key ID |
| `R2_SECRET_ACCESS_KEY` | R2 secret access key |

Set these variables in each EAS environment used for a build or OTA update, with **Sensitive** visibility. The initial APK/AAB embeds the encrypted shared-storage configuration. After that build is OTA-enabled, changing only `R2PASS` in the matching EAS environment and publishing an update rotates the unlock password without rebuilding. For local development, put the same lines in `.env.local` (ignored by git). Do not prefix them with `EXPO_PUBLIC_`.

The credentials are encrypted with the configured password whenever Expo resolves the app config for a build or OTA update; neither plaintext password nor plaintext keys are written into git or the update manifest. Know the limits:

- Someone with the app file or a published update can try passwords offline, so a short number is easy to break.
- Anyone who knows the password can extract the keys. Use an R2 token limited to this bucket with **Object Read only** permission.
- The app blocks rename and delete for this storage, but anyone who extracts the keys can bypass the app. Only the token permission actually enforces it.
- The keys are not saved on the phone. History and playlist entries from it play only while it is open; downloads stay playable.

Never commit R2 keys to this repository.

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
