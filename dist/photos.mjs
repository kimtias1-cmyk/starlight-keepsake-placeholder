import { clamp, mix, RATIO } from './geometry.mjs';

const colorsA = [
  ['#f2a1a6', '#c44e69', '#6e294e'],
  ['#ffbd96', '#da7753', '#85404b'],
  ['#fadb9f', '#c99b52', '#795340'],
  ['#b8d5a0', '#659b75', '#365a53'],
  ['#a0e1dd', '#4c9da8', '#32526e'],
  ['#a2bcf3', '#536dac', '#363965'],
  ['#d0b0e8', '#865b9c', '#533765'],
];
const colorsB = [
  ['#f9bfab', '#a53155', '#4c2143'],
  ['#ffd1a4', '#ba5c3e', '#613a51'],
  ['#fce5ae', '#af8745', '#654044'],
  ['#d1dea6', '#417f5e', '#2b554a'],
  ['#c3f1e9', '#388491', '#2e4d65'],
  ['#bed2ff', '#4056a4', '#342e64'],
  ['#e7c2f5', '#7443a1', '#4b2a60'],
];
const artCache = new Map();
const resolveSource = (src) => new URL(src, document.baseURI).href;

function colorSet(photo, batch) {
  const palette = batch === 'b' ? colorsB : colorsA;
  return palette[(Number(photo.color) || 0) % palette.length] ?? palette[0];
}

export function paintFace(face, photo, batch, index = 0) {
  const [light, mid, dark] = colorSet(photo, batch);
  const angle = (batch === 'b' ? 133 : 148) + (index % 5 - 2) * 12;
  face.style.setProperty('--swatch',
    `radial-gradient(ellipse at ${30 + index % 4 * 12}% 12%, ${light}e8 0%, transparent 68%), linear-gradient(${angle}deg, ${mid}, ${dark})`);
  face.replaceChildren();
  if (!photo.src) return;
  const img = document.createElement('img');
  img.alt = '';
  img.draggable = false;
  img.decoding = 'async';
  img.addEventListener('error', () => img.remove(), { once: true });
  img.src = resolveSource(photo.src);
  face.append(img);
}

export function putCard(node, model, ratio = RATIO) {
  const { x, y, w, yaw, tilt, z, opacity } = model;
  const scale = w / 100;
  node.style.transform = `translate3d(${x.toFixed(2)}px,${y.toFixed(2)}px,0) translate(-50%,-50%) perspective(520px) rotateY(${yaw.toFixed(2)}deg) rotateZ(${tilt.toFixed(2)}deg) scale(${scale.toFixed(4)},${(scale * ratio / RATIO).toFixed(4)})`;
  node.style.opacity = clamp(opacity).toFixed(3);
  node.style.zIndex = String(Math.max(0, Math.round(z * 100)));
}

function loadArt(photo) {
  if (!photo.src) return null;
  const path = resolveSource(photo.src);
  if (!artCache.has(path)) {
    const image = new Image();
    image.src = path;
    artCache.set(path, image);
  }
  return artCache.get(path);
}

function paintCanvas(context, width, height, image, photo, batch) {
  if (image?.naturalWidth) {
    const scale = Math.max(width / image.naturalWidth, height / image.naturalHeight);
    const w = scale * image.naturalWidth;
    const h = scale * image.naturalHeight;
    context.drawImage(image, (width - w) / 2, (height - h) / 2, w, h);
    return;
  }
  const [light, mid, dark] = colorSet(photo, batch);
  const base = context.createLinearGradient(0, 0, width * .8, height);
  base.addColorStop(0, light);
  base.addColorStop(.47, mid);
  base.addColorStop(1, dark);
  context.fillStyle = base;
  context.fillRect(0, 0, width, height);
  const gleam = context.createRadialGradient(width * .28, height * .15, 1, width * .28, height * .15, width);
  gleam.addColorStop(0, '#fff8e193');
  gleam.addColorStop(1, '#fff8e100');
  context.fillStyle = gleam;
  context.fillRect(0, 0, width, height);
}

export class PhotoReveal {
  constructor(node, canvas) {
    this.node = node;
    this.canvas = canvas;
    this.context = canvas.getContext('2d');
    this.mask = document.createElement('canvas');
    this.ink = this.mask.getContext('2d');
    this.trail = [];
    this.pointer = null;

    const aim = (event) => {
      const rect = node.getBoundingClientRect();
      this.pointer = {
        x: clamp((event.clientX - rect.left) / rect.width),
        y: clamp((event.clientY - rect.top) / rect.height),
      };
      if (event.pointerType !== 'mouse') this.touchUntil = performance.now() + 570;
    };
    node.addEventListener('pointermove', aim);
    node.addEventListener('pointerdown', (event) => {
      if (event.pointerType !== 'mouse') aim(event);
    });
    node.addEventListener('pointerleave', (event) => {
      if (event.pointerType === 'mouse') this.pointer = null;
    });
    node.addEventListener('pointercancel', () => { this.pointer = null; });
  }

  set(photo, batch, size) {
    this.photo = photo;
    this.batch = batch;
    this.image = loadArt(photo);
    const width = Math.round(clamp(size * 1.35, 180, 610));
    this.mask.width = this.canvas.width = width;
    this.mask.height = this.canvas.height = Math.round(width * RATIO);
    this.trail = [];
    this.pointer = null;
    this.touchUntil = 0;
  }

  draw(time) {
    if (!this.photo) return;
    const { width, height } = this.canvas;
    const last = this.trail.at(-1);
    if (this.touchUntil && performance.now() >= this.touchUntil) {
      this.pointer = null;
      this.touchUntil = 0;
    }
    if (this.pointer && (!last || time - last.time > .055)) {
      this.trail.push({ ...this.pointer, time });
    }
    if (!this.trail.length) return;
    this.trail = this.trail.filter((point) => time - point.time < 1.18);
    this.ink.clearRect(0, 0, width, height);
    this.context.clearRect(0, 0, width, height);
    if (!this.trail.length) return;

    for (const point of this.trail) {
      const age = (time - point.time) / 1.18;
      const x = point.x * width;
      const y = point.y * height;
      const radius = width * mix(.34, .15, age);
      const feather = this.ink.createRadialGradient(x, y, radius * .43, x, y, radius * 1.15);
      feather.addColorStop(0, `rgba(255,255,255,${(1 - age) ** 1.7 * .95})`);
      feather.addColorStop(1, 'transparent');
      this.ink.fillStyle = feather;
      this.ink.beginPath();
      for (let side = 0; side < 28; side++) {
        const angle = side / 28 * Math.PI * 2;
        const edge = radius * (1 + .15 * Math.sin(angle * 4 + point.time * 2) +
          .10 * Math.cos(angle * 7 - point.time * 1.6));
        this.ink.lineTo(x + Math.cos(angle) * edge, y + Math.sin(angle) * edge);
      }
      this.ink.closePath();
      this.ink.fill();
    }
    paintCanvas(this.context, width, height, this.image, this.photo, this.batch);
    this.context.globalCompositeOperation = 'destination-in';
    this.context.drawImage(this.mask, 0, 0);
    this.context.globalCompositeOperation = 'source-over';
  }
}
