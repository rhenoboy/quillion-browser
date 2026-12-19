// Draws the background. It stops completely when nobody can see it, so it costs nothing while you play or browse.
const canvas = document.querySelector('#bg canvas'), holder = document.querySelector('#bg .media'), dim = document.querySelector('#bg .dim');
const ctx = canvas.getContext('2d');
let b = null, look = null, moving = false, frame = 0, last = 0, time = 0, parts = [], file = '', w = 0, height = 0, media = null;

export function setBackground(background, theLook) {
  b = background; look = theLook;
  dim.style.background = look.ink;
  dim.style.opacity = b.type === 'media' ? b.dim / 100 : 0;
  canvas.style.display = b.type === 'pattern' ? '' : 'none';
  const wanted = b.type === 'media' ? b.file : '';
  if (wanted !== file) {
    file = wanted;
    holder.replaceChildren();
    media = null;
    if (file) {
      const video = /\.(mp4|webm)$/.test(file);
      media = document.createElement(video ? 'video' : 'img');
      if (video) Object.assign(media, { muted: true, loop: true, playsInline: true });
      else media.alt = '';
      media.src = 'https://media.quillion.example/' + file;
      holder.append(media);
    }
  }
  if (media) {
    media.style.objectFit = b.fit;
    media.style.filter = b.blur ? `blur(${b.blur}px)` : '';
    media.style.transform = b.blur ? 'scale(1.06)' : '';
    if (media.tagName === 'VIDEO') media.playbackRate = b.speed;
  }
  parts = [];
  resize();
  apply();
}

export function setMoving(on) {
  if (on === moving) return;
  moving = on;
  apply();
}

function apply() {
  cancelAnimationFrame(frame);
  frame = 0;
  if (!b) return;
  if (media?.tagName === 'VIDEO') { if (moving) media.play().catch(() => {}); else media.pause(); }
  if (media?.tagName === 'IMG' && /\.gif$/.test(file)) freeze(!moving);
  if (b.type === 'pattern') { draw(0); if (moving) { last = performance.now(); frame = requestAnimationFrame(tick); } }
}

// A gif cannot be paused, so a still picture takes its place.
function freeze(on) {
  holder.querySelector('canvas')?.remove();
  media.style.visibility = '';
  if (!on || !media.naturalWidth) return;
  const still = document.createElement('canvas');
  still.width = media.naturalWidth; still.height = media.naturalHeight;
  still.getContext('2d').drawImage(media, 0, 0);
  still.style.cssText = media.style.cssText;
  holder.append(still);
  media.style.visibility = 'hidden';
}

function tick(now) {
  frame = requestAnimationFrame(tick);
  if (now - last < 32) return; // 30 pictures a second is smooth enough and saves half the work
  draw(Math.min(0.1, (now - last) / 1000));
  last = now;
}

function resize() {
  w = innerWidth; height = innerHeight;
  canvas.width = w; canvas.height = height;
}
addEventListener('resize', () => { resize(); if (b?.type === 'pattern') draw(0); });

const PATTERNS = {
  dots(amount) {
    const gap = 54 - amount * 34;
    for (let x = gap / 2; x < w; x += gap) for (let y = gap / 2; y < height; y += gap) {
      const wave = Math.sin(x * 0.006 + time * 0.7) + Math.sin(y * 0.009 - time * 0.5) + Math.sin((x + y) * 0.004 + time * 0.3);
      const level = Math.max(0, wave / 3);
      ctx.globalAlpha = 0.07 + level * 0.75;
      ctx.beginPath(); ctx.arc(x, y, 1 + level * 2, 0, 7); ctx.fill();
    }
  },
  waves(amount) {
    const lines = Math.round(6 + amount * 22);
    ctx.lineWidth = 1.2;
    for (let i = 0; i < lines; i++) {
      const base = height * (i + 0.5) / lines;
      ctx.globalAlpha = 0.15 + 0.5 * (i / lines);
      ctx.beginPath();
      for (let x = 0; x <= w + 12; x += 12)
        ctx.lineTo(x, base + Math.sin(x * 0.005 + i * 0.35 + time * 0.5) * 16 + Math.sin(x * 0.0022 - time * 0.3 + i * 0.12) * 26);
      ctx.stroke();
    }
  },
  tiles(amount) {
    const s = 120 - amount * 80;
    for (let x = 0, i = 0; x < w; x += s, i++) for (let y = 0, j = 0; y < height; y += s, j++) {
      const own = Math.abs(Math.sin(i * 12.9898 + j * 78.233) * 43758.5453) % 1;
      const level = Math.max(0, Math.sin(time * (0.25 + own * 0.5) + own * 40));
      ctx.globalAlpha = 0.03 + level * level * level * 0.5;
      ctx.fillRect(x + 1, y + 1, s - 2, s - 2);
    }
  },
  stars(amount, dt) {
    fill(40 + amount * 260, () => ({ x: Math.random() * w, y: Math.random() * height, z: 0.2 + Math.random() * 0.8, p: Math.random() * 7 }));
    for (const s of parts) {
      s.x -= s.z * 9 * dt; if (s.x < -2) { s.x = w + 2; s.y = Math.random() * height; }
      ctx.globalAlpha = s.z * (0.55 + 0.45 * Math.sin(time * 1.4 + s.p));
      ctx.beginPath(); ctx.arc(s.x, s.y, s.z * 1.5, 0, 7); ctx.fill();
    }
  },
  rain(amount, dt) {
    ctx.font = '13px "Cascadia Mono", Consolas, monospace';
    const gap = 46 - amount * 30;
    fill(w / gap, () => ({ y: Math.random() * height * 1.4, v: 40 + Math.random() * 90, s: Math.random() * 99 | 0 }));
    parts.forEach((p, i) => {
      p.y += p.v * dt; if (p.y > height + 240) { p.y = -20; p.s = Math.random() * 99 | 0; }
      for (let k = 0; k < 14; k++) {
        ctx.globalAlpha = (1 - k / 14) * (k ? 0.45 : 1);
        ctx.fillText('01{}<>/*+=;:#'[(p.s + k * 7 + Math.max(0, p.y / 60 | 0)) % 13], i * gap + 4, p.y - k * 16);
      }
    });
  },
  bubbles(amount, dt) {
    fill(8 + amount * 46, () => ({ x: Math.random() * w, y: Math.random() * height, r: 8 + Math.random() * 46, v: 5 + Math.random() * 16, p: Math.random() * 7 }));
    ctx.lineWidth = 1.5;
    for (const c of parts) {
      c.y -= c.v * dt; if (c.y < -c.r) { c.y = height + c.r; c.x = Math.random() * w; }
      ctx.globalAlpha = 0.12 + 0.5 * (1 - c.r / 54);
      ctx.beginPath(); ctx.arc(c.x + Math.sin(time * 0.6 + c.p) * 14, c.y, c.r, 0, 7); ctx.stroke();
    }
  },
};
function fill(count, make) {
  count = Math.ceil(count);
  if (parts.length !== count) parts = Array.from({ length: count }, make);
}

function draw(dt) {
  dt *= b.speed; time += dt;
  ctx.clearRect(0, 0, w, height);
  ctx.fillStyle = ctx.strokeStyle = look.accent;
  canvas.style.opacity = b.strength / 100;
  PATTERNS[b.pattern](b.density / 100, dt);
  ctx.globalAlpha = 1;
}
