export type Cue = { start: number; end: number; text: string };

function toSeconds(stamp: string): number {
  const parts = stamp.trim().replace(',', '.').split(':').map(Number);
  return parts.reduce((total, part) => total * 60 + part, 0);
}

function clean(text: string): string {
  return text
    .replace(/\{[^}]*\}/g, '')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .trim();
}

function parseAss(source: string): Cue[] {
  const cues: Cue[] = [];
  let format = ['layer', 'start', 'end', 'style', 'name', 'marginl', 'marginr', 'marginv', 'effect', 'text'];
  let inEvents = false;
  for (const line of source.split('\n')) {
    if (line.startsWith('[')) inEvents = line.trim().toLowerCase() === '[events]';
    if (!inEvents) continue;
    if (line.startsWith('Format:')) {
      format = line.slice(7).split(',').map((f) => f.trim().toLowerCase());
    } else if (line.startsWith('Dialogue:')) {
      const fields = line.slice(9).split(',');
      const textAt = format.indexOf('text');
      const text = clean(fields.slice(textAt).join(',').replace(/\\[Nn]/g, '\n').replace(/\\h/g, ' '));
      const start = toSeconds(fields[format.indexOf('start')] ?? '');
      const end = toSeconds(fields[format.indexOf('end')] ?? '');
      if (text && end > start) cues.push({ start, end, text });
    }
  }
  return cues;
}

/** Parses SRT, WebVTT and SSA/ASS (text only, styling is dropped). */
export function parseSubtitles(raw: string): Cue[] {
  const source = raw.replace(/^﻿/, '').replace(/\r\n?/g, '\n');
  let cues: Cue[] = [];
  if (/^\[Events\]/im.test(source)) {
    cues = parseAss(source);
  } else {
    for (const block of source.split(/\n{2,}/)) {
      const lines = block.split('\n');
      const at = lines.findIndex((l) => l.includes('-->'));
      if (at < 0) continue;
      const [from, to] = lines[at].split('-->');
      const start = toSeconds(from);
      const end = toSeconds(to.trim().split(/\s+/)[0]);
      const text = clean(lines.slice(at + 1).join('\n'));
      if (text && end > start) cues.push({ start, end, text });
    }
  }
  return cues.sort((a, b) => a.start - b.start);
}

export function activeText(cues: Cue[], time: number): string {
  const texts: string[] = [];
  for (const cue of cues) {
    if (cue.start > time) break;
    if (time < cue.end) texts.push(cue.text);
  }
  return texts.join('\n');
}
