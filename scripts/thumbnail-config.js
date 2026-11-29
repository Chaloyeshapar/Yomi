/**
 * Thumbnail settings, read from Expo environment variables whenever the app config is
 * resolved, so an over-the-air update can change them.
 */
const SETTINGS = {
  // [variable, default, smallest, largest]
  maxKB: ['THUMBNAIL_MAX_KB', 500, 32, 2048],
  width: ['THUMBNAIL_WIDTH', 160, 64, 480],
  quality: ['THUMBNAIL_QUALITY', 30, 10, 90],
};

function thumbnailConfigFromEnv(env) {
  return Object.fromEntries(
    Object.entries(SETTINGS).map(([field, [name, fallback, min, max]]) => {
      const text = (env[name] ?? '').trim();
      if (!text) return [field, fallback];
      const value = Number(text);
      if (!Number.isInteger(value) || value < min || value > max) {
        console.warn(`${name} must be a whole number from ${min} to ${max}. Using ${fallback}.`);
        return [field, fallback];
      }
      return [field, value];
    }),
  );
}

module.exports = { thumbnailConfigFromEnv };
