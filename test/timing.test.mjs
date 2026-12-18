import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MAX_BYTES, MAX_TIME, readTime, stamp, offset, parseTrack, decodeTrack, calibrate, retime, serialize, previewText, fileName } from '../src/timing.mjs';

const demoText = readFileSync(new URL('../examples/Last-Light.srt', import.meta.url), 'utf8');
const radioText = readFileSync(new URL('../examples/Signal.vtt', import.meta.url), 'utf8');
const demo = parseTrack(demoText);
const radio = parseTrack(radioText);
const pin = (source, target) => ({ source, target });
const zero = pin(0,0);
const tiny = '1\n00:00:01,000 --> 00:00:02,000\nHi!';
const decoded = s => decodeTrack(new TextEncoder().encode(s).buffer);
const changed = (track, amount) => serialize(track, retime(track, pin(0, amount)));

test('a viewer can enter seconds, short times or full times', () => {
  for (const s of ['9.075', '0:09.075', '00:00:09,075', ' 9,075 ']) assert.equal(readTime(s), 9075);
  assert.equal(readTime('3.2'),3200);
  assert.equal(readTime('1:15'),75000);
  assert.equal(readTime('101:00:00.01'),363600010);
  assert.equal(stamp(62003,true),'01:02.003');
  assert.equal(stamp(3600000,true),'01:00:00.000');
  assert.equal(stamp(3,false,','),'00:00:00,003');
  assert.equal(offset(-7),'−0.007 s');
  assert.equal(offset(0),'0.000 s');
  assert.equal(offset(1350),'+1.350 s');
});
test('millisecond text round-trips across the full supported range', () => {
  for (const ms of [0,1,59_999,60_000,3_599_999,3_600_000,MAX_TIME-1,MAX_TIME]) {
    for (const short of [true,false]) assert.equal(readTime(stamp(ms,short)),ms);
  }
});
test('invalid times cannot sneak into the output', () => {
  for (const s of ['', 'NaN','1:60','1:2','1:67:01','60:01','-1','1.0235','10000:00:00','36000000','1::05','1.2.3']) {
    assert.throws(() => readTime(s));
  }
  for (const t of [-1,NaN,Infinity,.01,MAX_TIME+1]) assert.throws(() => stamp(t));
});
test('original examples are valid, and identity output is byte-for-byte equal', () => {
  assert.equal(demo.format,'srt');
  assert.equal(radio.format,'vtt');
  assert.equal(demo.cues.length,9);
  assert.equal(radio.cues.length,2);
  assert.equal(changed(demo,0),demoText);
  assert.equal(changed(radio,0),radioText);
});
test('the two demo anchors align all nine flashes and scale the end times', () => {
  const solution = retime(demo, pin(1000,2000), pin(25000,28000));
  assert.equal(solution.rate,13/12);
  assert.deepEqual(solution.cues.map(c=>c.start),Array.from({length:9},(_,i)=>2000 + 3250*i));
  assert.equal(solution.cues[0].end,3950);
  assert.equal(solution.cues[4].end,17329);
  assert.equal(solution.cues[8].end,30665);
  const saved = parseTrack(serialize(demo,solution));
  assert.deepEqual(saved.cues.map(c=>c.body),demo.cues.map(c=>c.body));
  assert.deepEqual(saved.cues.map(c=>[c.start,c.end]),solution.cues.map(c=>[c.start,c.end]));
});
test('constant shift is independent of cue count and reference position', () => {
  const solution = retime(radio,pin(4250,5250));
  assert.equal(solution.rate,1);
  assert.equal(solution.cues[0].start,2000);
  assert.equal(solution.cues[1].end,7000);
  assert.equal(serialize(radio,solution),radioText.replace('01.000','02.000').replace('02.500','03.500').replace('04.250','05.250').replace('06.000','07.000'));
});
test('anchors reverse safely and extrapolate before and after the selected cues', () => {
  const { map } = calibrate(pin(5000,6000),pin(9000,9000));
  assert.deepEqual([1000,5000,9000,11000].map(map),[3000,6000,9000,10500]);
  for (const bad of [pin(5000,9000),pin(4000,8000),pin(6000,5000),pin(7000,3000)]) {
    assert.throws(()=>calibrate(pin(5000,5000),bad));
  }
  assert.throws(()=>calibrate(pin(2.5,1000)));
  assert.throws(()=>calibrate(pin(-5,1000)));
});
test('long recordings round exactly including negative midpoints', () => {
  const high = calibrate(pin(12_000_000_000, 10_000_000_000), pin(32_000_000_000,20_000_000_000));
  assert.equal(high.map(1),4000000001);
  assert.equal(high.map(32_000_000_001),20000000001);
  assert.equal(high.map(11_999_999_999),10000000000);
  const maximum = calibrate(zero,pin(MAX_TIME,MAX_TIME));
  assert.equal(maximum.map(MAX_TIME),MAX_TIME);
  assert.throws(()=>retime(demo, pin(0, MAX_TIME)),/exceed/);
});
test('sub-millisecond compression and empty outputs fail clearly', () => {
  assert.throws(()=>retime(demo,zero,pin(30000,1)),/too short/);
  assert.throws(()=>retime(demo,pin(30000,0)),/before zero/);
});
test('reference-point calibration agrees with exact integer arithmetic for 8,000 cases', () => {
  let seed = 1;
  const num = n => (seed = (Math.imul(seed, 48271) + 12345) >>> 0) % n;
  for (let k = 0; k < 8000; k++) {
    const a = num(1e9), b = num(1e9), t = num(2e9);
    const dx = num(1e9)+1, dy = num(1e9)+1;
    const { map } = calibrate(pin(a,b),pin(a+dx,b+dy));
    const numerator = BigInt(t-a) * BigInt(dy);
    const denominator = BigInt(dx);
    let q = numerator / denominator;
    const rem = (numerator % denominator) * 2n;
    if (rem >= denominator) q++;
    if (rem < -denominator) q--;
    assert.equal(map(a),b);
    assert.equal(map(a+dx),b+dy);
    assert.equal(map(t), b + Number(q));
  }
});
test('negative offset requires explicit trim consent even for partial cues', () => {
  const solution = retime(demo,pin(4250,0));
  assert.equal(solution.removed,1);
  assert.equal(solution.cropped,1);
  assert.throws(()=>serialize(demo,solution),/Confirm/);
  const saved = parseTrack(serialize(demo,solution,true));
  assert.equal(saved.cues.length,8);
  assert.equal(saved.cues[0].start,0);
  assert.equal(saved.cues[0].end,1400);
  assert.equal(saved.cues[0].body,'Loud and clear.');
  assert.equal(saved.lines[0],'2');
  assert.equal(serialize(demo,retime(demo,zero)),demoText);
});
test('a cue ending exactly at zero is omitted, not duplicated', () => {
  const solution = retime(radio,pin(2500,0));
  assert.equal(solution.removed,1);
  assert.equal(solution.cropped,0);
  const output = serialize(radio,solution,true);
  assert.match(output,/NOTE A one-second shift/);
  assert.doesNotMatch(output,/radio-1/);
  assert.match(output,/radio-2/);
  assert.equal(parseTrack(output).cues.length,1);
});
test('SRT preserves identifiers, spaces, markup, UTF-8 BOM, CRLF and cue metadata', () => {
  const s = '\uFEFFchapter-1\r\n 00:00:01,000   -->\t00:00:02,090 X1:10 X2:45\r\n<i>Привет</i>\r\n世界 ✨\r\n';
  assert.equal(changed(decoded(s),0),s);
  assert.equal(changed(decoded(s),2),s.replace('01,000','01,002').replace('02,090','02,092'));
});
test('SRT can have no index, mixed punctuation, old Mac newlines and no trailing line', () => {
  const s = '00:00:00.010 --> 00:00:00,950\rYes.';
  assert.equal(changed(parseTrack(s),50),'00:00:00.060 --> 00:00:01,000\rYes.');
});
test('WebVTT preserves NOTE, STYLE, REGION, identifiers, cue settings and voice tags', () => {
  const vtt = 'WEBVTT Demo\n\nSTYLE\n::cue { color:red }\n\nREGION\nid:top\n\nNOTE first shot\n\nC1\n59:59.999 --> 01:00:01.100 line:10% region:top\n<v A>Test</v>\n';
  const out = changed(parseTrack(vtt),1);
  assert.equal(out,vtt.replace('59:59.999','01:00:00.000').replace('01:00:01.100','01:00:01.101'));
  assert.equal(parseTrack(out).cues[0].start,3600000);
});
test('multiple inline WebVTT timestamps move along with the cue', () => {
  const v = 'WEBVTT\n\n00:01.000 --> 00:05.000\nA<00:02.000>B<00:02.500>C\n<00:00:03.000>D\n';
  const track = parseTrack(v);
  const output = serialize(track,retime(track,zero,pin(1000,2000)));
  assert.match(output,/A<00:04.000>B<00:05.000>C\n<00:00:06.000>D/);
  assert.equal(parseTrack(output).cues[0].tags.length,3);
  assert.throws(()=>parseTrack(v.replace('02.500','02.000')),/Inline/);
});

test('clipping a WebVTT cue only drops expired inline timestamps', () => {
  const s = '\uFEFFWEBVTT\r\n\r\nNOTE Keep note\r\n\r\nintro\r\n00:01.000 --> 00:05.000 align:start\r\n' +
    '<v A>A<00:01.200>B\r\n<00:01.750>\r\n<00:02.000>C<00:03.001>D</v>\r\n';
  const track = decoded(s);
  const change = retime(track, pin(2000,0));
  assert.equal(change.cropped,1);
  assert.equal(change.removed,0);
  assert.equal(change.inlineTrimmed,3);
  assert.deepEqual(change.cues[0].tags,[null,null,null,1001]);
  assert.throws(()=>serialize(track, change),/Confirm/);
  const out = serialize(track,change,true);
  assert.equal(out, '\uFEFFWEBVTT\r\n\r\nNOTE Keep note\r\n\r\nintro\r\n00:00.000 --> 00:03.000 align:start\r\n<v A>AB\r\nC<00:01.001>D</v>\r\n');
  assert.deepEqual(parseTrack(out).cues.flatMap(c=>c.tags.map(t=>t.at)),[1001]);
  assert.equal(serialize(track,retime(track,zero)),s);
});

test('an expired marker-only cue is omitted rather than writing a blank cue', () => {
  const s = 'WEBVTT\n\n00:01.000 --> 00:05.000\n<00:01.250>\n\n00:06.000 --> 00:07.000\nHi!\n';
  const track = parseTrack(s);
  const change = retime(track,pin(2000,0));
  assert.equal(change.removed,1);
  assert.equal(change.cropped,0);
  assert.equal(change.inlineTrimmed,0);
  assert.throws(()=>serialize(track,change),/Confirm/);
  assert.equal(serialize(track,change,true), 'WEBVTT\n\n00:04.000 --> 00:05.000\nHi!\n');
  assert.equal(parseTrack(serialize(track,change,true)).cues.length,1);
});

test('positive word timing collisions still fail instead of silently deleting timing data', () => {
  const v = 'WEBVTT\n\n00:01.000 --> 00:05.000\nA<00:02.000>B<00:02.001>C';
  assert.throws(()=>retime(parseTrack(v),zero,pin(4000,1000)),/Inline timestamps/);
});
test('out-of-order SRT and overlapping captions retain original file order on export', () => {
  const s = tiny.replace('01,000','01,005') + '\n\n' + tiny;
  const out = parseTrack(changed(parseTrack(s),1));
  assert.equal(out.cues[0].start,1006);
  assert.equal(out.cues[1].start,1001);
});
test('unreadable, oversized and invalid UTF-8 files are rejected', () => {
  assert.throws(()=>decodeTrack(Uint8Array.from([0xff,0xfe]).buffer), /UTF-8/);
  assert.throws(()=>decodeTrack(new ArrayBuffer(MAX_BYTES+1)), /MiB/);
  assert.throws(()=>parseTrack(tiny + '\0'), /UTF-8/);
  assert.throws(()=>parseTrack(' \n'), /empty/);
  assert.throws(()=>parseTrack('WEBVTT\n\nNOTE no cues\n'), /No timed/);
});
test('malformed blocks never silently disappear from the saved track', () => {
  for (const s of [tiny.replace('01,000','02,000'),tiny.replace('01,000','61,000'),
    tiny.replace('-->', '->'),tiny.replace('Hi!', ''), tiny + '\n' + tiny, tiny + '\n\nBad',
    'WEBVTT\n00:01.000 --> 00:02.000\nA','WEBVTT\nX-TIMESTAMP-MAP=LOCAL:00:00:00.000\n\n' + tiny]) {
    assert.throws(()=>parseTrack(s),/Line/);
  }
});
test('caption limits are explicit at both boundaries', () => {
  const bulk = (tiny + '\n\n').repeat(50000);
  assert.equal(parseTrack(bulk).cues.length,50000);
  assert.throws(()=>parseTrack(bulk + tiny), /50,000/);
});
test('preview removes common markup without treating arbitrary HTML as trusted', () => {
  assert.equal(previewText('<c.red><i>A &amp; B</i></c><00:01.000>!'),'A & B!');
  assert.equal(previewText('<v Keeper>Test</v>'),'Test');
  assert.equal(previewText('A < B'),'A < B');
  assert.equal(previewText('<img src=x>'),'<img src=x>');
});
test('preview leaves incomplete tags readable even on long lines', () => {
  const incomplete = '<c' + '.a'.repeat(5000);
  assert.equal(previewText(incomplete),incomplete);
  assert.equal(previewText('<c.red.bold>News</c>'),'News');
  assert.equal(previewText('{\\an8}Visible'),'Visible');
});
test('export name is a different file and strips path and direction controls', () => {
  assert.equal(fileName('A.SRT','srt'),'A.synced.srt');
  assert.equal(fileName('A.2.en.vtt','vtt'),'A.2.en.synced.vtt');
  assert.doesNotMatch(fileName('X:/dir\\A\u202E.srt','srt'),/[\\:/\u202E]/);
});
