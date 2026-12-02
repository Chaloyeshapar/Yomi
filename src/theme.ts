import { useColorScheme } from 'react-native';

import { prefsStore } from './lib/store';

// Apple system palette.
const light = {
  dark: false,
  background: '#FFFFFF',
  surface: '#FFFFFF',
  fill: '#78788029',
  text: '#000000',
  muted: '#6C6C70',
  border: '#3C3C4333',
  primary: '#007AFF',
  onPrimary: '#FFFFFF',
  danger: '#FF3B30',
  success: '#34C759',
};
const dark = {
  dark: true,
  background: '#000000',
  surface: '#1C1C1E',
  fill: '#7878805C',
  text: '#FFFFFF',
  muted: '#98989F',
  border: '#54545899',
  primary: '#0A84FF',
  onPrimary: '#FFFFFF',
  danger: '#FF453A',
  success: '#30D158',
};
export type Colors = typeof light;

export const spacing = { xs: 4, sm: 8, md: 16, lg: 24, xl: 32 } as const;
export const radius = { sm: 8, md: 12, lg: 20, full: 999 } as const;

/** Apple system colours offered for folders. */
export const folderPalette: [string, string][] = [
  ['#0A84FF', 'Blue'], ['#30D158', 'Green'], ['#FFD60A', 'Yellow'], ['#FF9F0A', 'Orange'],
  ['#FF453A', 'Red'], ['#FF375F', 'Pink'], ['#BF5AF2', 'Purple'], ['#8E8E93', 'Grey'],
];

const softDark: Colors = { ...dark, background: '#101012' };

export function useColors(): Colors {
  const system = useColorScheme();
  const theme = prefsStore.useSelector((p) => p.theme);
  const amoled = prefsStore.useSelector((p) => p.amoled);
  const isDark = theme === 'system' ? system === 'dark' : theme === 'dark';
  if (!isDark) return light;
  // Dark is already true black; without high contrast it is softened slightly.
  return amoled ? dark : softDark;
}
