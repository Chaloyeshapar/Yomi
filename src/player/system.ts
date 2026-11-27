import * as Brightness from 'expo-brightness';
import { Platform } from 'react-native';

import { clamp } from '../lib/format';

type VolumeApi = typeof import('react-native-volume-manager');

// Not part of Expo Go, so the player still has to work without it.
let volumeApi: VolumeApi | null = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  volumeApi = require('react-native-volume-manager') as VolumeApi;
} catch {
  volumeApi = null;
}

export async function readVolume(): Promise<number | null> {
  try {
    return (await volumeApi?.getVolume())?.volume ?? null;
  } catch {
    return null;
  }
}

export function writeVolume(value: number): boolean {
  if (!volumeApi) return false;
  volumeApi.setVolume(clamp(value, 0, 1), { showUI: false }).catch(() => {});
  return true;
}

export function showSystemVolumeUI(enabled: boolean) {
  volumeApi?.showNativeVolumeUI({ enabled }).catch(() => {});
}

export const readBrightness = () => Brightness.getBrightnessAsync().catch(() => 0.5);

export function writeBrightness(value: number) {
  Brightness.setBrightnessAsync(clamp(value, 0, 1)).catch(() => {});
}

export function releaseBrightness(original: number | null) {
  if (Platform.OS === 'android') Brightness.restoreSystemBrightnessAsync().catch(() => {});
  else if (original !== null) writeBrightness(original);
}
