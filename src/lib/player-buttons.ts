import type { IconName } from '../components/ui';

/** Buttons the user may hide. Back and play/pause always stay. */
export const playerButtons = [
  { id: 'playlist', label: 'Up next', icon: 'list' },
  { id: 'speed', label: 'Playback speed', icon: 'speedometer-outline' },
  { id: 'audio', label: 'Audio track', icon: 'musical-notes-outline' },
  { id: 'subtitles', label: 'Subtitles', icon: 'chatbox-ellipses-outline' },
  { id: 'previous', label: 'Previous video', icon: 'play-skip-back' },
  { id: 'next', label: 'Next video', icon: 'play-skip-forward' },
  { id: 'lock', label: 'Lock controls', icon: 'lock-open-outline' },
  { id: 'scale', label: 'Video scale', icon: 'resize' },
  { id: 'pip', label: 'Picture in picture', icon: 'albums-outline' },
  { id: 'background', label: 'Background playback', icon: 'headset-outline' },
  { id: 'repeat', label: 'Repeat', icon: 'repeat' },
  { id: 'shuffle', label: 'Shuffle', icon: 'shuffle' },
  { id: 'rotate', label: 'Rotate', icon: 'phone-landscape-outline' },
] as const satisfies readonly { id: string; label: string; icon: IconName }[];

export type PlayerButtonId = (typeof playerButtons)[number]['id'];
