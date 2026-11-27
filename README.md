<img src="assets/images/icon.png" width="96" alt="Yomi icon">

# Yomi

A video player built with Expo (SDK 58), made by [WhyUmar](https://github.com/whyumar).
Android is the main target; iOS builds from the same code.

## Features

- **Design:** Apple-style interface with an optional liquid glass look; folder colours; optional Playlists tab
- **Player buttons:** choose size, opacity and which buttons show
- **Library:** folders, folder tree or all videos; list or grid; natural sorting; search; resume button; "new" and progress markers; hidden folders; multi-select to play, share, delete or add to a playlist
- **Player:** resume, autoplay, shuffle and repeat, 0.25–4× speed, audio and subtitle tracks, external SRT/VTT/ASS with delay and styling, scale modes, rotation, lock, picture-in-picture, background playback
- **Gestures:** swipe to seek, brightness and volume; double tap; pinch to zoom and pan; long press to speed up
- **Playlists and watch history**
- **Network:** play a URL and browse WebDAV servers
- **Cloudflare R2:** list, stream, download, rename and delete the videos in your buckets. Downloads show progress, can be cancelled, play offline, and can be copied to the device gallery (More → Settings → Network & downloads). Keys and WebDAV passwords are kept in secure storage
- **Open with:** play videos sent from other apps
- **Settings:** themes, gesture tuning, preferred languages, backup and restore

## Limitations

| Not included | Why |
| --- | --- |
| FFmpeg software decoders | `expo-video` uses the device's decoders, so some formats (often AC-3, DTS, TrueHD audio) may not play |
| Downloading while Yomi is closed | R2 downloads run only while the app is alive; an interrupted one starts again from the beginning |
| Renaming R2 files over about 5 GB | R2 cannot copy them in one request |
| HLS and DASH inside R2 buckets | Each segment would need its own signed link |
| SMB, FTP, SFTP | Needs native client code; WebDAV is supported |
| Vault, recycle bin, renaming local files, Android TV | Not implemented |
| Automatic loading of subtitle files next to local videos | Android's media permission only grants video files; open them from the subtitle panel |
| Styled ASS subtitles from external files | Shown as plain text |

## Run it

Yomi uses native modules, so it needs its own native build rather than Expo Go. The cloud APK covers 32-bit and 64-bit ARM phones.

```bash
npm install
npx expo run:android          # local build, needs Android Studio
# or build in the cloud
npx eas-cli@latest build --platform android --profile production   # release APK (use --profile store for a Play Store bundle)
```

## Check it

```bash
npm run typecheck
npm run lint
npm test
```

## Layout

- `src/app` – screens (Expo Router)
- `src/player` – player, controls and gestures
- `src/lib` – library scanning, storage, subtitles, WebDAV
- `src/components` – shared UI

## License

[GNU GPL v3.0](LICENSE).
