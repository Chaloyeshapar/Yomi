import { Image } from 'expo-image';
import { useIsFocused } from 'expo-router';
import { View } from 'react-native';

import type { R2ListedObject } from '../lib/r2-utils';
import { useR2Thumbnail } from '../lib/r2-thumbnails';
import { prefsStore } from '../lib/store';
import { radius, useColors } from '../theme';
import { Icon } from './ui';

export function R2Thumbnail({ storageId, object, saved }: { storageId: string; object: R2ListedObject; saved: boolean }) {
  const colors = useColors();
  const { r2Thumbnails } = prefsStore.use();
  const frame = useR2Thumbnail(storageId, object, r2Thumbnails, useIsFocused());

  return (
    <View style={{ width: 88, height: 52, borderRadius: radius.sm, overflow: 'hidden', backgroundColor: colors.fill, alignItems: 'center', justifyContent: 'center' }}>
      {frame ? (
        <Image source={frame} contentFit="cover" style={{ width: '100%', height: '100%' }} />
      ) : (
        <Icon name="film" size={22} color={colors.muted} />
      )}
      {saved && (
        <View style={{ position: 'absolute', right: 3, bottom: 3, padding: 2, borderRadius: radius.full, backgroundColor: colors.success }}>
          <Icon name="checkmark" size={11} color="#fff" />
        </View>
      )}
    </View>
  );
}
