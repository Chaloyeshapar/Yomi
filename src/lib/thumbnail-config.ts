/** Read thumbnail sizing and quality from the user's persisted Settings. */
import { prefsStore } from './store';
import { thumbnailConfigFromPreferences } from './thumbnail-config-values';

export function getThumbnailConfig() {
  const values = thumbnailConfigFromPreferences(prefsStore.get());
  return { ...values, height: Math.round(values.width * 0.625), quality: values.quality / 100 };
}
