// All public times are integer milliseconds. No Date, timezone, or frame-rate guesses.
export const MAX_TIME = 36_000_000_000 - 1;
export const MAX_BYTES = 5 * 1024 * 1024;

function timeError() {
  throw new Error('Use seconds or [hh:]mm:ss.mmm (up to 9,999 hours).');
}

export function readTime(text) {
  const m = /^(?:(?:(\d{1,4}):)?(\d{1,2}):)?(\d{1,8})(?:[.,](\d{1,3}))?$/.exec(text.trim());
  if (!m) timeError();
  const [, h = '0', min, sec, ms = ''] = m;
  if (min !== undefined && (+min > 59 || +sec > 59 || sec.length !== 2)) timeError();
  const t = ((+h * 60 + (+min || 0)) * 60 + +sec) * 1000 + +ms.padEnd(3, '0');
  if (t > MAX_TIME) timeError();
  return t;
}

export function stamp(ms, short = false, sep = '.') {
  if (!Number.isInteger(ms) || ms < 0 || ms > MAX_TIME) timeError();
  const two = n => String(Math.floor(n)).padStart(2, '0');
  const hours = Math.floor(ms / 3600000);
  return (hours || !short ? two(hours) + ':' : '') +
    two(ms / 60000 % 60) + ':' + two(ms / 1000 % 60) + sep + String(ms % 1000).padStart(3, '0');
}

export function offset(ms) {
  return (ms > 0 ? '+' : ms < 0 ? '−' : '') + (Math.abs(ms) / 1000).toFixed(3) + ' s';
}

const srtTime = String.raw`\d{1,4}:[0-5]\d:[0-5]\d[,.]\d{3}`;
const vttTime = String.raw`(?:\d{2,4}:)?[0-5]\d:[0-5]\d\.\d{3}`;
const vttTag = new RegExp('<(' + vttTime + ')>', 'g');

export function parseTrack(input) {
  if (typeof input !== 'string' || !input.trim()) throw new Error('The subtitle file is empty.');
  if (input.includes('\u0000')) throw new Error('Save subtitles as UTF-8 before importing.');
  if (new TextEncoder().encode(input).length > MAX_BYTES) throw new Error('Choose a subtitle file under 5 MiB.');
  const bom = input.startsWith('\uFEFF');
  const newline = input.match(/\r\n?|\n/)?.[0] || '\n';
  const lines = input.slice(Number(bom)).split(/\r\n?|\n/);
  const vtt = /^WEBVTT(?:$|[ \t])/.test(lines[0]);
  const time = vtt ? vttTime : srtTime;
  const pattern = new RegExp('^([ \\t]*)(' + time + ')([ \\t]+-->[ \\t]+)(' + time + ')([ \\t].*)?$');
  const cues = [];
  const bad = (i, what) => { throw new Error('Line ' + (i + 1) + ': ' + what); };
  if (vtt && lines[0].includes('-->')) bad(0, 'Invalid WebVTT header.');
  let i = 0;
  while (i < lines.length) {
    if (lines[i].trim() === '') { i++; continue; }
    const from = i;
    while (i < lines.length && lines[i].trim() !== '') i++;
    const to = i;
    const first = lines[from];
    if (vtt && from === 0) {
      for (let j = 1; j < to; j++) {
        if (/^\s*X-TIMESTAMP-MAP/i.test(lines[j])) bad(j, 'Segmented WebVTT is not supported.');
        if (lines[j].includes('-->')) bad(j, 'Add a blank line after the WebVTT header.');
      }
      continue;
    }
    if (vtt && /^NOTE(?:[ \t]|$)/.test(first)) continue;
    if (vtt && /^(STYLE|REGION)[ \t]*$/.test(first) && !lines[from + 1]?.includes('-->')) {
      if (cues.length || lines.slice(from, to).some(s => s.includes('-->'))) bad(from, 'Check the WebVTT metadata block.');
      continue;
    }
    const line = from + Number(!first.includes('-->'));
    const match = line < to && pattern.exec(lines[line]);
    if (!match) bad(Math.min(line, to - 1), 'Expected a timing line with start --> end. Use SRT or WebVTT.');
    const [, indent, l, arrow, r, suffix = ''] = match;
    const start = readTime(l), end = readTime(r);
    if (end <= start) bad(line, 'End must be later than start.');
    if (suffix.includes('-->')) bad(line, 'Unexpected extra timing arrow.');
    if (line + 1 >= to) bad(line, 'Missing subtitle text.');
    const body = lines.slice(line + 1, to);
    const tags = [];
    for (let j = line + 1, prev = start; j < to; j++) {
      if (pattern.test(lines[j]) || (vtt && lines[j].includes('-->'))) bad(j, 'Separate cues with one blank line.');
      if (vtt) for (const m of lines[j].matchAll(vttTag)) {
        const t = readTime(m[1]);
        if (t <= prev || t >= end) bad(j, 'Inline times must increase inside the cue.');
        prev = t;
        tags.push({ line: j, at: t, column: m.index, length: m[0].length, short: m[1].split(':').length === 2 });
      }
    }
    cues.push({ index: cues.length, start, end, line, from, to, indent, arrow, suffix, l, r,
      body: body.join('\n'), tags });
    if (cues.length > 50_000) throw new Error('Choose a file with at most 50,000 cues.');
  }
  if (!cues.length) throw new Error('No timed captions found. Use SRT or WebVTT.');
  return { bom, newline, lines, format: vtt ? 'vtt' : 'srt', cues };
}

export function decodeTrack(buffer) {
  if (buffer.byteLength > MAX_BYTES) throw new Error('Choose a subtitle file under 5 MiB.');
  let raw;
  try { raw = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(buffer); }
  catch { throw new Error('Could not read UTF-8. Convert the subtitle file to UTF-8 first.'); }
  return parseTrack(raw);
}

export function calibrate(first, last) {
  for (const pin of [first, last].filter(Boolean)) {
    for (const t of [pin.source, pin.target]) if (!Number.isInteger(t) || t < 0 || t > MAX_TIME) timeError();
  }
  let numerator = 1, denominator = 1;
  if (last) {
    numerator = last.target - first.target;
    denominator = last.source - first.source;
    if (denominator <= 0) throw new Error('Choose a later subtitle for point B.');
    if (numerator <= 0) throw new Error('The video time for B must be later than A.');
  }
  const map = t => {
    const dx = t - first.source;
    // The common path is exact for ordinary film lengths. Fall back to integer math for huge products.
    const product = dx * numerator;
    if (Math.abs(product) < 2 ** 49) return first.target + Math.round(product / denominator);
    const n = BigInt(dx) * BigInt(numerator), d = BigInt(denominator);
    const half = dx < 0 ? (d - 1n) / 2n : d / 2n;
    return first.target + Number((n + (dx < 0 ? -half : half)) / d);
  };
  return { map, rate: numerator / denominator };
}

export function retime(track, first, last) {
  const { map, rate } = calibrate(first, last);
  let cropped = 0, removed = 0, inlineTrimmed = 0, max = 0;
  const cues = track.cues.map(c => {
    const rawStart = map(c.start), end = map(c.end);
    if (end > MAX_TIME) throw new Error('Adjusted captions exceed 9,999 hours. Check your times.');
    if (end <= 0) { removed++; return null; }
    const start = Math.max(rawStart, 0);
    if (end <= start) throw new Error('Cue ' + (c.index + 1) + ' is too short after rounding. Check point B.');
    let previous = start, expired = 0;
    const tags = c.tags.map(t => {
      const at = map(t.at);
      // A WebVTT timestamp must be strictly inside its cue. At the trimmed
      // start, its associated words are already due: drop only the marker.
      if (rawStart < 0 && at <= 0) {
        expired++;
        return null;
      }
      if (at <= previous || at >= end) throw new Error('Inline timestamps in cue ' + (c.index + 1) + ' would be invalid. Adjust your points.');
      previous = at;
      return at;
    });
    // A cue made solely of expired timing tags has no payload left to export.
    if (expired && expired === c.tags.length && !c.body.replace(vttTag, '').trim()) {
      removed++;
      return null;
    }
    if (rawStart < 0) cropped++;
    inlineTrimmed += expired;
    max = Math.max(max, end);
    return { start, end, index: c.index, tags };
  });
  if (removed === track.cues.length) throw new Error('All cues would fall before zero or lose their payload. Check your times.');
  return { rate, map, cues, cropped, removed, inlineTrimmed, max };
}

export function serialize(track, result, allowTrim = false) {
  if (!allowTrim && (result.removed || result.cropped || result.inlineTrimmed)) throw new Error('Confirm trimming at zero first.');
  const lines = track.lines.slice();
  const vtt = track.format === 'vtt';
  function formatted(t, original) {
    return stamp(t, vtt && original.split(':').length === 2, original.includes(',') ? ',' : '.');
  }
  for (const cue of track.cues) {
    const change = result.cues[cue.index];
    if (!change) {
      for (let j = cue.from; j < cue.to; j++) lines[j] = null;
      if (cue.to < lines.length && !lines[cue.to].trim()) lines[cue.to] = null;
      continue;
    }
    if (change.start !== cue.start || change.end !== cue.end) {
      lines[cue.line] = cue.indent + formatted(change.start, cue.l) + cue.arrow + formatted(change.end, cue.r) + cue.suffix;
    }
    let trimmedTagLines;
    for (let j = cue.tags.length - 1; j >= 0; j--) {
      const t = cue.tags[j];
      const s = lines[t.line];
      const at = change.tags[j];
      if (at === null) (trimmedTagLines ??= new Set()).add(t.line);
      lines[t.line] = s.slice(0, t.column) + (at === null ? '' : '<' + stamp(at, t.short) + '>') + s.slice(t.column + t.length);
    }
    // A new blank line within a WebVTT payload would terminate the cue.
    if (trimmedTagLines) for (const line of trimmedTagLines) {
      if (!lines[line].trim()) lines[line] = null;
    }
  }
  return (track.bom ? '\uFEFF' : '') + lines.filter(line => line !== null).join(track.newline);
}

// Preview is text-only. Never parse subtitle payloads as HTML.
export function previewText(body) {
  return body.replace(/<(?:\/?(?:b|i|u|v|lang|ruby|rt|c|font)(?:[ .][^<>]*)?|\d[\d:.]*)>/gi, '')
    .replace(/\{\\[^{}]*\}/g, '')
    .replace(/&(amp|lt|gt|quot|nbsp|#39);/g, (_, k) => ({amp:'&',lt:'<',gt:'>',quot:'"',nbsp:' ','#39':"'"})[k]);
}

export function fileName(source, format) {
  return (source.replace(/\.(srt|vtt)$/i, '').replace(/[\x00-\x1f<>:"/\\|?*\u202a-\u202e\u2066-\u2069]/g, '_').slice(0, 160) || 'captions') + '.synced.' + format;
}
