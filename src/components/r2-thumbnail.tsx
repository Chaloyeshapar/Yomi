import { Image } from 'expo-image';
import { useIsFocused } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import type { R2ListedObject } from '../lib/r2-utils';
import { useR2Thumbnail } from '../lib/r2-thumbnails';
import { prefsStore } from '../lib/store';
import { radius, useColors } from '../theme';
import { Icon } from './ui';

/** `grid` fills the width of its card; otherwise it is the small picture of a list row. */
export function R2Thumbnail({ storageId, object, saved, grid }: { storageId: string; object: R2ListedObject; saved: boolean; grid?: boolean }) {
  const colors = useColors();
  const r2Thumbnails = prefsStore.useSelector((p) => p.r2Thumbnails);
  const picture = useR2Thumbnail(storageId, object, r2Thumbnails, useIsFocused());

  return (
    <View style={[styles.frame, grid ? styles.grid : styles.list, { backgroundColor: colors.fill }]}>
      {picture ? (
        <Image source={picture} contentFit="cover" recyclingKey={picture} style={StyleSheet.absoluteFill} />
      ) : (
        <Icon name="film" size={grid ? 32 : 22} color={colors.muted} />
      )}
      {saved && (
        <View style={[styles.saved, { backgroundColor: colors.success }]}>
          <Icon name="checkmark" size={11} color="#fff" />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { borderRadius: radius.sm, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  list: { width: 88, height: 52 },
  grid: { width: '100%', aspectRatio: 16 / 10 },
  saved: { position: 'absolute', right: 3, bottom: 3, padding: 2, borderRadius: radius.full },
});
