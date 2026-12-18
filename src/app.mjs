import { MAX_TIME, MAX_BYTES, readTime, stamp, offset, parseTrack, decodeTrack, retime, serialize, previewText, fileName } from './timing.mjs';
import { createLighthouse } from './lighthouse.mjs';
import { drawMap } from './map.mjs';

// The build prepends the example as DEMO; there are no runtime fetches.
const $ = id => document.getElementById(id);
const text = (id, content) => { $(id).textContent = content; };
const pressed = (id, state) => $(id).setAttribute('aria-pressed', String(state));
const on = (id, fun) => { $(id).onclick = fun; };
const fmt = t => stamp(t, true);
const clamp = (n, low, high) => Math.min(Math.max(low, n), high);
const make = (tag, content, cls) => {
  const el = document.createElement(tag);
  if (content != null) el.textContent = content;
  if (cls) el.className = cls;
  return el;
};
const count = (n, noun) => n.toLocaleString('en-US') + ' ' + noun + (n === 1 ? '' : 's');
const PAGE = 12;
const landscape = createLighthouse($('landscape'));
const media = $('player');
const pins = ['A','B'];
let track, filename, sorted, lines, lower, originalIndex, syncedIndex, maxOriginal;
let demo = true, compareOriginal = false, drift = true, changed = false;
let index, result, valid = true, timingError = '', savedState, heldDrift;
let position = 0, duration = 1, running = false, lastTick = 0, frameId = 0, lastPaint = -1;
let mediaURL = '', mediaLength = 0, mediaName = '', audio = false;
let page = 0, matches, pickPage = 0, choices, choosing, toastTimer;
let active = [], showing = [], editId = 0;

function notify(message) {
  clearTimeout(toastTimer);
  text('toast', message);
  $('toast').hidden = false;
  toastTimer = setTimeout(() => { $('toast').hidden = true; }, 3500);
}
function message(content) {
  $('message').hidden = !content;
  if (!content) return;
  const btn = make('button', 'Dismiss', 'secondary');
  btn.onclick = () => message('');
  $('message').replaceChildren(make('span', content), btn);
}
function confirmAction(title, body, label) {
  halt();
  text('confirmTitle', title);
  text('confirmBody', body);
  text('accept', label);
  const box = $('confirm');
  box.returnValue = '';
  box.showModal();
  return new Promise(resolve => {
    box.onclose = () => resolve(box.returnValue === 'yes');
  });
}
on('accept', () => $('confirm').close('yes'));
on('cancel', () => $('confirm').close('no'));
on('guide', () => { halt(); $('help').showModal(); });
for (const btn of document.querySelectorAll('.dismiss')) btn.onclick = () => btn.closest('dialog').close();

// Find overlapping active captions without scanning the entire track every frame.
function lookup(cues) {
  let latest = 0;
  const order = sorted.map(i => cues[i]).filter(Boolean);
  const ends = order.map(c => latest = Math.max(latest, c.end));
  return t => {
    let lo = 0, hi = order.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (order[mid].start <= t) lo = mid + 1;
      else hi = mid;
    }
    const out = [];
    for (let i = lo - 1; i >= 0 && ends[i] > t; i--) {
      if (order[i].end > t) out.push(order[i].index);
      if (out.length === 8) break;
    }
    return out.reverse();
  };
}
function markRows() {
  for (const [i, el] of showing) el.setAttribute('aria-current', String(active.includes(i)));
}
function draw(force = false) {
  const at = Math.round(position);
  const pct = (position / duration * 100).toFixed(5) + '%';
  $('scrub').style.setProperty('--filled', pct);
  $('needle').style.left = pct;
  text('now', fmt(at));
  for (const id of ['scrub','mapScrub']) {
    $(id).value = at;
    $(id).setAttribute('aria-valuetext', fmt(at));
  }
  const next = (compareOriginal ? originalIndex : syncedIndex)(at);
  if (force || next.join(',') !== active.join(',')) {
    active = next;
    text('caption', active.map(i => lines[i]).join('\n'));
    markRows();
  }
  if (!$('landscape').hidden && (force || Math.abs(lastPaint - at) >= 32)) {
    landscape(at);
    lastPaint = at;
  }
}
function updateDuration() {
  duration = mediaLength || Math.min(MAX_TIME, Math.max(demo ? 32000 : 0, maxOriginal + 500, result.max + 500));
  for (const id of ['scrub','mapScrub']) $(id).max = duration;
  text('total', '/ ' + fmt(duration));
  position = Math.min(position, duration);
  redrawMap();
  draw(true);
}
function redrawMap() {
  if (track && result) drawMap($('chart'), duration, track.cues, result.cues, stamp);
}
new ResizeObserver(redrawMap).observe($('ribbon'));
function playState(state) {
  running = state;
  $('play').querySelector('use').setAttribute('href', state ? '#icon-pause' : '#icon-play');
  $('play').setAttribute('aria-label', state ? 'Pause' : 'Play');
  if (state) {
    lastTick = performance.now();
    cancelAnimationFrame(frameId);
    frameId = requestAnimationFrame(tick);
  } else cancelAnimationFrame(frameId);
}
function halt() {
  if (mediaURL) media.pause();
  playState(false);
}
function seek(ms) {
  position = Math.round(clamp(ms, 0, duration));
  lastTick = performance.now();
  if (mediaLength) media.currentTime = position / 1000;
  draw(true);
}
function tick(now) {
  if (!running) return;
  position = mediaLength ? media.currentTime * 1000 : position + Math.max(0, now - lastTick) * Number($('speed').value);
  lastTick = now;
  position = clamp(position, 0, duration);
  draw();
  if (position >= duration) halt();
  else frameId = requestAnimationFrame(tick);
}
async function toggle() {
  if (running) { halt(); return; }
  if (position >= duration) seek(0);
  if (mediaURL) {
    media.playbackRate = Number($('speed').value);
    try { await media.play(); }
    catch (error) {
      if (error.name !== 'AbortError') message('Cannot play this format. Try a browser-supported audio or video file.');
    }
  } else playState(true);
}
on('play', toggle);
$('speed').onchange = () => { if (mediaURL) media.playbackRate = Number($('speed').value); };
for (const id of ['scrub', 'mapScrub']) {
  $(id).oninput = () => seek(Number($(id).value));
  $(id).onkeydown = e => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    seek(position + (e.key === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? 1000 : 100));
  };
}
function compare(before) {
  compareOriginal = before;
  pressed('original', before);
  pressed('synced', !before);
  draw(true);
}
on('original', () => compare(true));
on('synced', () => compare(false));
document.addEventListener('keydown', e => {
  if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]')) return;
  if (e.target.closest('input,select,button,textarea,[contenteditable]')) return;
  if (e.code === 'Space') { e.preventDefault(); if (!e.repeat) toggle(); }
  if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
    e.preventDefault();
    seek(position + (e.key === 'ArrowRight' ? 1 : -1) * (e.shiftKey ? 1000 : 100));
  }
});

// Local media is decoded by the browser from a temporary object URL, not sent to a server.
function mediaView() {
  $('landscape').hidden = !demo || !!mediaURL;
  media.hidden = !mediaURL || audio;
  $('empty').hidden = mediaURL ? !audio : demo;
  text('emptyTitle', mediaURL ? mediaName : 'Silent preview');
  $('mediaBlank').hidden = !!mediaURL;
  text('mediaLabel', mediaURL ? mediaName : 'Add video');
  $('media').title = mediaURL ? 'Replace ' + mediaName : 'Open local video or audio';
  $('detach').hidden = !mediaURL;
}
function detach() {
  halt();
  const prev = mediaURL;
  mediaURL = '';
  mediaLength = 0;
  mediaName = '';
  audio = false;
  if (prev) {
    media.removeAttribute('src');
    media.load();
    URL.revokeObjectURL(prev);
  }
  mediaView();
  if (result) { updateDuration(); warnings(); }
}
function attach(file) {
  detach();
  mediaURL = URL.createObjectURL(file);
  mediaName = file.name;
  audio = file.type.startsWith('audio/');
  media.src = mediaURL;
  mediaView();
  message('');
}
media.onloadedmetadata = () => {
  if (!mediaURL || media.currentSrc !== mediaURL) return;
  const total = Math.round(media.duration * 1000);
  if (!Number.isFinite(total) || total < 1 || total > MAX_TIME) {
    detach();
    message('Cannot determine a finite duration for this recording. Try a different file.');
    return;
  }
  mediaLength = total;
  audio = !media.videoWidth;
  mediaView();
  position = 0;
  updateDuration();
  warnings();
};
media.onplay = () => { if (mediaURL) playState(true); };
media.onpause = () => {
  if (mediaURL && media.paused) {
    playState(false);
    if (mediaLength) { position = Math.min(duration, media.currentTime * 1000); draw(true); }
  }
};
media.onended = () => { if (mediaURL) { halt(); position = duration; draw(true); } };
media.onerror = () => {
  if (!mediaURL || !media.error) return;
  detach();
  message('Your browser could not decode this recording. Try another format or type times from a separate player.');
};
on('detach', detach);
on('media', () => $('mediaFile').click());
on('mediaBlank', () => $('mediaFile').click());
$('mediaFile').onchange = () => {
  const file = $('mediaFile').files[0];
  $('mediaFile').value = '';
  if (file) attach(file);
};

// Text filtering and paging keep the DOM small on feature-length subtitles.
function search(query) {
  const term = query.toLowerCase().trim();
  return term ? sorted.filter(i => lower[i].includes(term)) : sorted;
}
function pageState(ids, number, prev, next, where) {
  const from = number * PAGE, to = Math.min(ids.length, from + PAGE);
  $(prev).disabled = from === 0;
  $(next).disabled = to >= ids.length;
  text(where, ids.length ? (from + 1) + '–' + to + ' of ' + ids.length.toLocaleString('en-US') : 'No matches');
  return ids.slice(from, to);
}
function renderRows() {
  const rows = $('rows');
  rows.replaceChildren();
  showing = [];
  if (!matches.length) rows.append(make('div', 'Try a different word.', 'noresults'));
  for (const i of pageState(matches, page, 'prev', 'next', 'range')) {
    const a = track.cues[i], b = result.cues[i];
    const row = make('button', null, 'row');
    for (const part of [i+1, lines[i], fmt(a.start), b ? fmt(b.start) : 'Omitted', b ? offset(b.start - a.start) : '—']) {
      row.append(make('span', part));
    }
    row.title = lines[i] + '\nOriginal: ' + fmt(a.start) + ' → ' + fmt(a.end) +
      (b ? '\nSynced: ' + fmt(b.start) + ' → ' + fmt(b.end) : '\nOmitted before zero');
    row.onclick = () => {
      const cue = compareOriginal || !b ? a : b;
      if (cue.start >= duration) { notify('This cue is outside your recording.'); return; }
      if (!b) compare(true);
      seek(cue.start);
    };
    showing.push([i, row]);
    rows.append(row);
  }
  markRows();
}
function refilter() {
  page = 0;
  matches = search($('searchText').value);
  renderRows();
}
$('searchText').oninput = refilter;
on('prev', () => { page--; renderRows(); });
on('next', () => { page++; renderRows(); });
on('reveal', () => {
  if (!active.length) { notify('No caption is visible at this time.'); return; }
  $('searchText').value = '';
  matches = sorted;
  page = Math.floor(sorted.indexOf(active[0]) / PAGE);
  renderRows();
  showing.find(([i]) => i === active[0])?.[1].focus();
});
function allowed(i) {
  if (!drift) return true;
  const t = track.cues[i].start;
  return choosing === 'A' ? t < source('B') : t > source('A');
}
function pick(p) {
  halt();
  choosing = p;
  $('filter').value = '';
  text('pickTitle', 'Choose point ' + p);
  text('pickInfo', !drift ? 'Choose a distinctive line. Times below are from the original file.' :
    p === 'A' ? 'Select a line earlier than B (' + fmt(source('B')) + ').' :
      'Select a line later than A (' + fmt(source('A')) + ').');
  choices = sorted.filter(allowed);
  pickPage = Math.floor(Math.max(0, choices.indexOf(index[p])) / PAGE);
  renderChoices();
  $('picker').showModal();
}
function renderChoices() {
  const box = $('choices');
  box.replaceChildren();
  if (!choices.length) box.append(make('div', 'No matching lines in this time range.', 'noresults'));
  for (const i of pageState(choices, pickPage, 'pickPrev', 'pickNext', 'pickCount')) {
    const row = make('button', null, 'choice');
    for (const part of [i + 1, lines[i], fmt(track.cues[i].start)]) row.append(make('span', part));
    row.title = lines[i];
    row.setAttribute('aria-pressed', String(index[choosing] === i));
    row.onclick = () => {
      $('picker').close();
      if (i === index[choosing]) return;
      index[choosing] = i;
      // A new reference starts on the current solution, not the previous cue's time.
      put(choosing, Math.max(0, result.map(source(choosing))));
      recalculate();
    };
    box.append(row);
  }
  box.scrollTop = 0;
}
$('filter').oninput = () => {
  choices = search($('filter').value).filter(allowed);
  pickPage = 0;
  renderChoices();
};
on('pickPrev', () => { pickPage--; renderChoices(); });
on('pickNext', () => { pickPage++; renderChoices(); });

function source(p) { return track.cues[index[p]].start; }
function target(p) { return readTime($('target'+p).value); }
function put(p, time) { $('target'+p).value = fmt(time); }
function hasTwoPoints() { return track.cues[sorted[0]].start < track.cues[sorted.at(-1)].start; }
function pointInfo() {
  for (const p of pins) {
    text('words'+p, lines[index[p]]);
    text('source'+p, 'Starts at ' + fmt(source(p)));
    $('choose'+p).title = 'Select caption ' + p + ': ' + lines[index[p]];
  }
  $('pointB').hidden = !drift;
  $('drift').disabled = !hasTwoPoints();
  $('drift').title = hasTwoPoints() ? 'Fit two lines' : 'Requires two distinct start times';
  $('shiftHint').hidden = drift;
  pressed('shift', !drift);
  pressed('drift', drift);
}
function trimReport() {
  const notes = [];
  if (result.removed) notes.push(count(result.removed,'cue') + ' omitted entirely');
  if (result.cropped) notes.push(count(result.cropped,'cue') + ' trimmed to 00:00');
  if (result.inlineTrimmed) notes.push(count(result.inlineTrimmed,'word marker') + ' removed; caption text kept');
  return notes.join('; ');
}
function warnings() {
  const notes = [];
  if (!valid) notes.push(timingError + ' Preview shows your last valid adjustment.');
  else {
    const trim = trimReport();
    if (trim) notes.push('Before zero: ' + trim + '.');
    if (mediaLength && result.max > mediaLength) notes.push('Some captions extend beyond the recording. Export keeps their full end times.');
    if (result.rate < .8 || result.rate > 1.2) notes.push('Large timing change. Check both points against your recording.');
  }
  text('alert', notes.join(' '));
  $('alert').hidden = !notes.length;
}
function fingerprint() {
  return [index.A, $('targetA').value, ...(drift ? [index.B, $('targetB').value] : [])].join('|');
}
function recalculate(initial = false) {
  pointInfo();
  timingError = '';
  const points = {};
  for (const p of pins) {
    const field = $('target'+p);
    field.removeAttribute('aria-invalid');
    if (p === 'B' && !drift) continue;
    try { points[p] = { source: source(p), target: target(p) }; }
    catch (e) {
      field.setAttribute('aria-invalid','true');
      timingError ||= 'Point ' + p + ': ' + e.message;
    }
  }
  if (!timingError) {
    try { result = retime(track, points.A, points.B); }
    catch (error) {
      timingError = error.message;
      $(drift ? 'targetB' : 'targetA').setAttribute('aria-invalid','true');
    }
  }
  valid = !timingError;
  changed = !initial && fingerprint() !== savedState;
  $('download').disabled = !valid;
  warnings();
  if (!valid) return;
  syncedIndex = lookup(result.cues);
  const delta = p => offset(points[p].target - points[p].source);
  text('delta', delta('A') + (drift ? ' → ' + delta('B') : ''));
  text('factor', 'Time scale ' + result.rate.toFixed(5) + '×');
  updateDuration();
  renderRows();
}
function changeMode(two) {
  if (two === drift) return;
  if (two && !hasTwoPoints()) return;
  if (!two && valid) heldDrift = { id: index.A, first: target('A'), second: target('B') };
  if (two) {
    if (source('A') >= source('B')) index.B = sorted.at(-1);
    if (source('A') >= source('B')) {
      index.B = index.A;
      index.A = sorted[0];
      put('A', Math.max(0, result.map(source('A'))));
    }
    // Comparing a flat shift and a drift fit must not discard the user's second point.
    const restore = valid && heldDrift?.id === index.A && heldDrift.first === target('A');
    put('B', restore ? heldDrift.second : clamp(result.map(source('B')), 0, MAX_TIME));
  }
  drift = two;
  recalculate();
}
on('shift', () => changeMode(false));
on('drift', () => changeMode(true));
on('reset', () => {
  heldDrift = undefined;
  for (const p of pins) put(p, source(p));
  recalculate();
  notify('Original timing restored.');
});
for (const p of pins) {
  on('choose'+p, () => pick(p));
  const field = $('target'+p);
  field.onfocus = () => field.select();
  field.oninput = () => recalculate();
  field.onblur = () => {
    try { put(p, target(p)); }
    catch { return; }
    changed = fingerprint() !== savedState;
  };
  const nudge = step => {
    let ms;
    try { ms = target(p); }
    catch { ms = result.map(source(p)); }
    put(p, clamp(ms + step, 0, MAX_TIME));
    recalculate();
  };
  field.onkeydown = e => {
    if (e.key === 'Enter') field.blur();
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      nudge((e.key === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? 1000 : 100));
    }
  };
  on('less'+p, () => nudge(-100));
  on('more'+p, () => nudge(100));
  on('pin'+p, () => {
    halt();
    put(p, Math.round(position));
    recalculate();
  });
}

function install(data, name, isDemo) {
  halt();
  if (isDemo) detach();
  track = data;
  demo = isDemo;
  filename = name;
  heldDrift = undefined;
  sorted = track.cues.map(c => c.index).sort((a,b) => track.cues[a].start - track.cues[b].start);
  maxOriginal = track.cues.reduce((t,c) => Math.max(t, c.end), 0);
  lines = track.cues.map(c => previewText(c.body) || c.body);
  lower = lines.map(s => s.toLowerCase());
  originalIndex = lookup(track.cues);
  index = { A: sorted[0], B: sorted.at(-1) };
  drift = hasTwoPoints();
  put('A', demo ? 2000 : source('A'));
  put('B', demo ? 28000 : source('B'));
  savedState = fingerprint();
  text('name', name);
  $('name').title = name;
  $('demoBadge').hidden = !demo;
  text('fileCount', count(track.cues.length,'cue'));
  text('format', track.format.toUpperCase());
  $('download').title = 'Download ' + fileName(name, track.format);
  $('searchText').value = '';
  page = 0;
  matches = sorted;
  active = [];
  position = demo ? 15600 : mediaLength ? Math.round(media.currentTime * 1000) : source('A');
  mediaView();
  message('');
  recalculate(true);
  compare(false);
}
const canReplace = async () => !changed || confirmAction('Replace timing changes?',
  'Your current edits have not been exported. Continue to replace them, or cancel and save a copy first.', 'Replace');
async function openTrack(file, extraMedia) {
  const id = ++editId;
  try {
    if (file.size > MAX_BYTES) throw new Error('Choose a subtitle file under 5 MiB.');
    const data = decodeTrack(await file.arrayBuffer());
    if (id !== editId || !await canReplace() || id !== editId) return;
    install(data, file.name, false);
    if (extraMedia) attach(extraMedia);
  } catch (error) {
    if (id === editId) message(error.message || 'Cannot read this subtitle file.');
  }
}
on('demo', async () => {
  const id = ++editId;
  if (await canReplace() && id === editId) install(parseTrack(DEMO), 'Last-Light.srt', true);
});
on('load', () => $('subtitleFile').click());
$('subtitleFile').onchange = () => {
  const file = $('subtitleFile').files[0];
  $('subtitleFile').value = '';
  if (file) openTrack(file);
};
document.addEventListener('dragover', e => {
  e.preventDefault();
  if (!document.querySelector('dialog[open]') && e.dataTransfer.types.includes('Files')) $('drop').hidden = false;
});
document.addEventListener('dragleave', e => { if (!e.relatedTarget) $('drop').hidden = true; });
document.addEventListener('drop', e => {
  e.preventDefault();
  $('drop').hidden = true;
  if (document.querySelector('dialog[open]')) return;
  const files = Array.from(e.dataTransfer.files);
  const subs = files.filter(f => /\.(srt|vtt)$/i.test(f.name));
  const rec = files.filter(f => /^(audio|video)\//.test(f.type) || /\.(mkv|mp4|m4v|mp3|m4a|wav|ogg|webm|mov)$/i.test(f.name));
  if (!files.length || files.length !== subs.length + rec.length || subs.length > 1 || rec.length > 1) {
    message('Drop one SRT or WebVTT file and, optionally, one recording.');
  } else if (subs.length) openTrack(subs[0], rec[0]);
  else attach(rec[0]);
});

on('download', async () => {
  if (!valid) return;
  const trim = trimReport();
  if (trim && !await confirmAction('Trim at zero?', trim + '. The original file will not change.', 'Save copy')) return;
  const output = serialize(track, result, true);
  const link = document.createElement('a');
  const type = track.format === 'vtt' ? 'text/vtt;charset=utf-8' : 'application/x-subrip;charset=utf-8';
  const url = URL.createObjectURL(new Blob([output], { type }));
  link.href = url;
  link.download = fileName(filename, track.format);
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  savedState = fingerprint();
  changed = false;
  notify('Export requested: ' + link.download);
});
window.addEventListener('beforeunload', e => {
  if (changed) { e.preventDefault(); e.returnValue = ''; }
});
install(parseTrack(DEMO), 'Last-Light.srt', true);
