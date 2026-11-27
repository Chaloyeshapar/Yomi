import type { AudioTrack } from 'expo-video';

const LANGUAGE_NAMES: Record<string, string> = {
  ar: 'Arabic', bg: 'Bulgarian', bn: 'Bengali', cs: 'Czech', da: 'Danish',
  de: 'German', el: 'Greek', en: 'English', es: 'Spanish', et: 'Estonian',
  fa: 'Persian', fi: 'Finnish', fil: 'Filipino', fr: 'French', he: 'Hebrew',
  hi: 'Hindi', hr: 'Croatian', hu: 'Hungarian', id: 'Indonesian', it: 'Italian',
  ja: 'Japanese', ko: 'Korean', lt: 'Lithuanian', lv: 'Latvian', ms: 'Malay',
  nl: 'Dutch', no: 'Norwegian', pl: 'Polish', pt: 'Portuguese', ro: 'Romanian',
  ru: 'Russian', sk: 'Slovak', sl: 'Slovenian', sr: 'Serbian', sv: 'Swedish',
  ta: 'Tamil', te: 'Telugu', th: 'Thai', tr: 'Turkish', uk: 'Ukrainian',
  ur: 'Urdu', vi: 'Vietnamese', zh: 'Chinese',
};

const clean = (value?: string | null) => {
  const text = value?.trim();
  if (!text || /^(und|unknown|null|undefined|n\/a)$/i.test(text)) return '';
  return text;
};

export function audioTrackKey(track: AudioTrack, index: number): string {
  if (track.id) return `id:${track.id}`;
  return [track.language, track.name, track.label, index]
    .map((part) => String(part ?? '').trim().toLowerCase())
    .join('|');
}

export function audioTrackName(track: AudioTrack, index: number): string {
  const languageCode = clean(track.language)?.split(/[-_]/)[0].toLowerCase() ?? '';
  const language = LANGUAGE_NAMES[languageCode] ?? (languageCode ? languageCode.toUpperCase() : '');
  const sourceName = clean(track.name);
  const deviceLabel = clean(track.label);
  const generic = (value: string) => /^(audio|track|stream)(\s*#?\s*\d+)?$/i.test(value);

  // Prefer source metadata, but never expose native placeholder labels such as "und".
  if (sourceName && !generic(sourceName)) {
    if (language && sourceName.toLowerCase() !== language.toLowerCase()) return `${language} — ${sourceName}`;
    return sourceName;
  }
  if (language) return language;
  if (deviceLabel && !generic(deviceLabel)) return deviceLabel;
  return `Audio track ${index + 1}`;
}

export function selectedAudioTrackKey(tracks: AudioTrack[], current: AudioTrack | null): string {
  if (!current) return '';
  const index = tracks.findIndex((track) =>
    (current.id && track.id === current.id) ||
    track === current ||
    (track.language === current.language && track.name === current.name && track.label === current.label),
  );
  return index < 0 ? '' : audioTrackKey(tracks[index], index);
}
