// A common time axis lets the user read the offset of any caption.
// For very long tracks, draw a density band instead of stacking thousands of ribbons.
export function drawMap(canvas, duration, before, after, formatTime) {
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  if (!width || !height) return;
  const scale = Math.min(3, window.devicePixelRatio || 1);
  canvas.width = Math.ceil(width * scale);
  canvas.height = Math.ceil(height * scale);
  const ctx = canvas.getContext('2d');
  ctx.scale(scale, scale);
  const x = ms => Math.min(ms / duration * width, width);
  const tickCount = Math.max(2, Math.floor(width / (duration >= 3600000 ? 118 : 86)));
  const preferred = duration / tickCount;
  const multiple = 10 ** Math.floor(Math.log10(preferred / 1000));
  const interval = Math.max(1, Math.round(1000 * multiple * [1, 2, 3, 5, 6, 10].find(k => k * multiple * 1000 >= preferred - .0000001)));
  ctx.font = '11px "SFMono-Regular", Consolas, "Liberation Mono", monospace';
  for (let ms = 0; ms < duration; ms += interval) {
    const left = x(ms);
    if (left > width - 30) break;
    ctx.fillStyle = '#343843';
    ctx.fillRect(Math.floor(left), 21, 1, 81);
    ctx.fillStyle = '#aeb5c6';
    const label = formatTime(ms, true);
    ctx.textAlign = ms ? 'center' : 'left';
    ctx.fillText(interval < 1000 ? label : label.slice(0, -4), left, 12);
  }
  const top = 27, bottom = 77, h = 16;
  for (const y of [top, bottom]) {
    ctx.fillStyle = '#252832';
    ctx.fillRect(0, y, width, h);
  }
  const ribbon = ctx.createLinearGradient(0, top + h, 0, bottom);
  ribbon.addColorStop(0, '#ba9fff54');
  ribbon.addColorStop(1, '#93efc75e');
  const dense = before.length > width / 3;
  const stride = Math.max(1, Math.ceil(before.length / Math.max(1, width / 5)));
  ctx.fillStyle = ribbon;
  for (let i = 0; i < before.length; i += stride) {
    const a = before[i], b = after[i];
    if (!b || (a.start > duration && b.start > duration)) continue;
    const w1 = Math.max(1, x(a.end) - x(a.start));
    const w2 = Math.max(1, x(b.end) - x(b.start));
    const x1 = x(a.start), x2 = x(b.start);
    ctx.beginPath();
    ctx.moveTo(x1, top + h);
    ctx.bezierCurveTo(x1, top+h+16, x2, bottom-16, x2, bottom);
    ctx.lineTo(x2+w2, bottom);
    ctx.bezierCurveTo(x2+w2, bottom-16, x1+w1, top+h+16, x1+w1, top+h);
    ctx.closePath();
    ctx.fill();
  }
  function band(cues, y, color) {
    ctx.fillStyle = color;
    if (dense) {
      const density = new Float32Array(Math.ceil(width) + 1);
      for (const cue of cues) {
        if (!cue || cue.start >= duration) continue;
        const left = x(cue.start), right = x(cue.end);
        const a = Math.floor(left), b = Math.floor(right);
        if (a === b) density[a] += right - left;
        else {
          density[a] += a + 1 - left;
          density[b] += right - b;
          density.fill(1, a + 1, b);
        }
      }
      density.forEach((amount, i) => {
        if (!amount) return;
        const size = Math.min(1, amount) * (h-3) + 3;
        ctx.fillRect(i, y + (h - size) / 2, 1, size);
      });
    } else {
      for (const cue of cues) {
        if (!cue || cue.start >= duration) continue;
        const x1 = x(cue.start), w = Math.max(1, x(cue.end) - x1);
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(x1, y, w, h, 3);
        else ctx.rect(x1, y, w, h);
        ctx.fill();
      }
    }
  }
  band(before, top, '#b5a1f8');
  band(after, bottom, '#91dfbf');
}
