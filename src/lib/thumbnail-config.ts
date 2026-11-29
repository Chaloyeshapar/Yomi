/** Thumbnail settings published with the app config (see scripts/thumbnail-config.js). */
import Constants from 'expo-constants';

type Published = { maxKB?: number; width?: number; quality?: number };

const published = (Constants.expoConfig?.extra?.thumbnails ?? {}) as Published;
const width = published.width ?? 160;

export const thumbnailConfig = {
  /** The most one thumbnail may download. */
  maxKB: published.maxKB ?? 500,
  width,
  height: Math.round(width * 0.625),
  /** JPEG quality from 0 to 1. */
  quality: (published.quality ?? 30) / 100,
};
