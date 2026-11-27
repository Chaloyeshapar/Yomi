import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import type { Prefs } from '../lib/store';

export function SubtitleOverlay({ text, prefs, raised }: { text: string; prefs: Prefs; raised: boolean }) {
  const { height } = useWindowDimensions();
  if (!text) return null;
  return (
    <View pointerEvents="none" style={[styles.root, { bottom: (raised ? 120 : 28) + prefs.subtitleOffset * height }]}>
      <Text
        style={[
          styles.text,
          { fontSize: prefs.subtitleSize, lineHeight: prefs.subtitleSize * 1.35, fontWeight: prefs.subtitleBold ? '700' : '400' },
          prefs.subtitleBackground && styles.background,
        ]}>
        {text}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { position: 'absolute', left: 24, right: 24, alignItems: 'center' },
  text: { color: '#fff', textAlign: 'center', textShadowColor: '#000', textShadowRadius: 4, textShadowOffset: { width: 1, height: 1 } },
  background: { backgroundColor: '#000b', paddingHorizontal: 6 },
});
