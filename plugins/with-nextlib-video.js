/**
 * Adds NextLib's FFmpeg-backed Media3 renderers to Expo Video on Android.
 *
 * Keep NEXTLIB_VERSION aligned with the Media3 version pinned by expo-video.
 * This app currently uses expo-video 58.0.14 / Media3 1.9.1.
 */
const fs = require('fs');
const path = require('path');
const { withDangerousMod } = require('expo/config-plugins');

const MEDIA3_VERSION = '1.9.1';
const NEXTLIB_VERSION = '1.9.1-0.11.0';
const NEXTLIB_DEPENDENCY = `io.github.anilbeesetti:nextlib-media3ext:${NEXTLIB_VERSION}`;
const NEXTLIB_IMPORT = 'import io.github.anilbeesetti.nextlib.media3ext.ffdecoder.NextRenderersFactory';

function fail(message) {
  throw new Error(`[with-nextlib-video] ${message}`);
}

module.exports = function withNextLibVideo(config) {
  return withDangerousMod(config, [
    'android',
    async (mod) => {
      const moduleRoot = path.join(mod.modRequest.projectRoot, 'node_modules', 'expo-video', 'android');
      const gradlePath = path.join(moduleRoot, 'build.gradle');
      const playerPath = path.join(
        moduleRoot,
        'src',
        'main',
        'java',
        'expo',
        'modules',
        'video',
        'player',
        'VideoPlayer.kt'
      );

      if (!fs.existsSync(gradlePath) || !fs.existsSync(playerPath)) {
        fail('Could not find the expected expo-video Android sources. Check the installed Expo SDK and expo-video version.');
      }

      let gradle = fs.readFileSync(gradlePath, 'utf8');
      const media3Match = gradle.match(/def androidxMedia3Version = "([^"]+)"/);
      if (!media3Match || media3Match[1] !== MEDIA3_VERSION) {
        fail(`Expected expo-video Media3 ${MEDIA3_VERSION}, but found ${media3Match ? media3Match[1] : 'an unknown version'}. Update the pinned NextLib version before building.`);
      }

      if (!gradle.includes(NEXTLIB_DEPENDENCY)) {
        const anchor = "  implementation 'com.facebook.react:react-android'";
        if (!gradle.includes(anchor)) {
          fail('Could not find the dependency insertion point in expo-video/android/build.gradle.');
        }
        gradle = gradle.replace(
          anchor,
          `${anchor}\n  // FFmpeg software decoders for formats unsupported by the device's hardware codecs.\n  implementation "${NEXTLIB_DEPENDENCY}"`
        );
        fs.writeFileSync(gradlePath, gradle);
      }

      let playerSource = fs.readFileSync(playerPath, 'utf8');
      if (!playerSource.includes(NEXTLIB_IMPORT)) {
        const importAnchor = 'import androidx.media3.exoplayer.DefaultRenderersFactory';
        if (!playerSource.includes(importAnchor)) {
          fail('Could not find DefaultRenderersFactory import in expo-video VideoPlayer.kt.');
        }
        playerSource = playerSource.replace(importAnchor, `${importAnchor}\n${NEXTLIB_IMPORT}`);
      }

      if (!playerSource.includes('NextRenderersFactory(context)')) {
        const rendererAnchor = 'private var renderersFactory = DefaultRenderersFactory(context)';
        if (!playerSource.includes(rendererAnchor)) {
          fail('Could not find the default renderer factory in expo-video VideoPlayer.kt.');
        }
        playerSource = playerSource.replace(
          rendererAnchor,
          `private var renderersFactory = NextRenderersFactory(context)\n    .setExtensionRendererMode(DefaultRenderersFactory.EXTENSION_RENDERER_MODE_ON)`
        );
      }

      fs.writeFileSync(playerPath, playerSource);
      return mod;
    },
  ]);
};
