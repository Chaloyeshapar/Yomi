/** List or grid view, chosen per screen. */
import { Image } from 'expo-image';
import type { ReactNode } from 'react';
import { Platform, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { gridColumns, layoutOf, setLayout, type LayoutArea } from '../lib/layout';
import { prefsStore } from '../lib/store';
import { radius, useColors } from '../theme';
import { Icon, IconButton, type IconName } from './ui';

/** 1 in list view, otherwise as many cards as the screen has room for. */
export function useColumns(area: LayoutArea) {
  const prefs = prefsStore.use();
  const { width } = useWindowDimensions();
  return gridColumns(layoutOf(prefs, area), width);
}

/** The header button that switches the current screen. */
export function LayoutButton({ area, size }: { area: LayoutArea; size?: number }) {
  const grid = layoutOf(prefsStore.use(), area) === 'grid';
  return (
    <IconButton
      size={size}
      icon={grid ? 'list-outline' : 'grid-outline'}
      label={grid ? 'Switch to list view' : 'Switch to grid view'}
      onPress={() => setLayout(area, grid ? 'list' : 'grid')}
    />
  );
}

/** A wrapping grid for the short lists that live inside a ScrollView. */
export function Cards({ children, flush }: { children: ReactNode; flush?: boolean }) {
  return <View style={[styles.cards, flush && { paddingHorizontal: 0 }]}>{children}</View>;
}

export function Card({ columns, icon, iconColor, uri, thumb, title, subtitle, actions, onPress, onLongPress }: {
  columns: number; title: string; subtitle?: string; icon?: IconName; iconColor?: string;
  /** A video on this phone, whose frame can be shown for free. */
  uri?: string;
  thumb?: ReactNode; actions?: ReactNode; onPress?: () => void; onLongPress?: () => void;
}) {
  const colors = useColors();
  return (
    <View style={[styles.card, { width: `${100 / columns}%` }]}>
      <Pressable accessibilityRole="button" accessibilityLabel={title} onPress={onPress} onLongPress={onLongPress}
        style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}>
        {thumb ?? (
          <View style={[styles.thumb, { backgroundColor: colors.fill }]}>
            <Icon name={icon ?? 'film'} size={36} color={iconColor ?? colors.muted} />
            {/* Glide on Android renders a frame straight from the video file. */}
            {Platform.OS === 'android' && uri && /^(file|content):/.test(uri) && (
              <Image source={uri} style={StyleSheet.absoluteFill} contentFit="cover" recyclingKey={uri} />
            )}
          </View>
        )}
        <Text numberOfLines={2} style={{ color: colors.text, fontSize: 14, fontWeight: '500', paddingTop: 6 }}>{title}</Text>
        {!!subtitle && <Text numberOfLines={1} style={{ color: colors.muted, fontSize: 12, marginTop: 2 }}>{subtitle}</Text>}
      </Pressable>
      {actions ? <View style={styles.actions}>{actions}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  cards: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 6 },
  card: { padding: 6 },
  thumb: { width: '100%', aspectRatio: 16 / 10, borderRadius: radius.sm, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  actions: { flexDirection: 'row', justifyContent: 'space-around', alignItems: 'center' },
});
