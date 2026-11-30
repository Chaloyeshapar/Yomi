/** Validate persisted per-device thumbnail preferences. */
export type ThumbnailPreferenceValues = { thumbnailMaxKB?: unknown; thumbnailWidth?: unknown; thumbnailQuality?: unknown };
const boundedInteger = (value: unknown, fallback: number, min: number, max: number) => {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.round(value)));
};
export function thumbnailConfigFromPreferences(prefs: ThumbnailPreferenceValues) {
  return {
    maxKB: boundedInteger(prefs.thumbnailMaxKB, 500, 32, 2048),
    width: boundedInteger(prefs.thumbnailWidth, 160, 64, 480),
    quality: boundedInteger(prefs.thumbnailQuality, 30, 10, 90),
  };
};
