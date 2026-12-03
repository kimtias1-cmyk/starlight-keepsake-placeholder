import { TAU, ease, mix, clamp, heartAt } from './geometry.mjs';

const palette = [[246, 193, 210], [236, 203, 169], [183, 198, 247], [237, 221, 238]];
const rgba = (rgb, opacity) => `rgba(${rgb.join(',')},${clamp(opacity).toFixed(3)})`;
const signed = () => Math.random() * 2 - 1;

function resizeCanvas(canvas, context, w, h, compact) {
  const resolution = Math.min(devicePixelRatio || 1, compact ? 1.25 : 1.75);
  canvas.width = Math.round(w * resolution);
  canvas.height = Math.round(h * resolution);
  context.setTransform(resolution, 0, 0, resolution, 0, 0);
}

function heart(context, x, y, size, tilt) {
  context.save();
  context.translate(x, y);
  context.rotate(tilt);
  const s = size;
  context.beginPath();
  context.moveTo(0, .72 * s);
  context.bezierCurveTo(-.31 * s, .37 * s, -1.12 * s, -.15 * s, -.77 * s, -.62 * s);
  context.bezierCurveTo(-.55 * s, -.91 * s, -.13 * s, -.80 * s, 0, -.45 * s);
  context.bezierCurveTo(.13 * s, -.80 * s, .55 * s, -.91 * s, .77 * s, -.62 * s);
  context.bezierCurveTo(1.12 * s, -.15 * s, .31 * s, .37 * s, 0, .72 * s);
  context.fill();
  context.restore();
}

export class Starfield {
  constructor(canvas) {
    this.canvas = canvas;
    this.context = canvas.getContext('2d');
    this.items = Array.from({ length: 168 }, (_, index) => ({
      x: signed(), y: signed(), depth: Math.random(),
      speed: .017 + Math.random() * .039,
      size: index % 4 === 0 ? 3 + Math.random() * 4.8 : .4 + Math.random() * 1.95,
      heart: index % 4 === 0,
      opacity: .17 + Math.random() * .54,
      tilt: signed() * .55, color: palette[index % palette.length],
      dx: 0, dy: 0, tail: [],
    }));
    this.pointer = null;
    this.burst = null;
    this.route = [];
  }

  resize(w, h, compact) {
    this.w = w;
    this.h = h;
    this.count = compact ? 84 : this.items.length;
    resizeCanvas(this.canvas, this.context, w, h, compact);
  }

  aim(x, y) { this.pointer = { x, y }; }
  release() {
    this.pointer = null;
    this.lastPointer = null;
  }
  click(x, y, time) { this.burst = { x, y, time }; }

  draw(time, dt) {
    const { context, w, h, pointer } = this;
    context.clearRect(0, 0, w, h);
    this.route = this.route.filter((point) => time - point.time < .67);
    if (pointer) {
      const last = this.lastPointer;
      if (!last) this.lastPointer = { ...pointer, time };
      else if (time - last.time > .027 && Math.hypot(pointer.x - last.x, pointer.y - last.y) > 11) {
        const heading = Math.atan2(pointer.y - last.y, pointer.x - last.x);
        const point = { ...pointer, time, heading };
        this.route.push(point);
        this.lastPointer = point;
      }
    }
    const delayed = [.05, .088, .126, .17, .21].map((delay) => {
      for (let i = this.route.length - 1; i >= 0; i--) {
        const point = this.route[i];
        if (time - point.time >= delay) return time - point.time < .34 ? point : pointer;
      }
      return this.route[0] || pointer;
    });
    const burstAge = this.burst ? time - this.burst.time : Infinity;
    const pull = burstAge < .23 ? ease(burstAge / .18) :
      (burstAge < .88 ? 1 - ease((burstAge - .23) / .65) : 0);
    const radius = w < 660 ? 123 : 205;
    const attraction = 1 - Math.exp(-dt * (pull ? 11 : pointer ? 5.8 : 3.6));

    for (let index = 0; index < this.count; index++) {
      const item = this.items[index];
      item.depth += item.speed * dt;
      if (item.depth >= 1) {
        item.depth -= 1;
        item.x = signed();
        item.y = signed();
        item.dx = item.dy = 0;
        item.tail.length = 0;
      }
      const perspective = mix(.53, 1.55, item.depth ** 1.55);
      const x = w * .5 + item.x * w * .53 * perspective + Math.sin(time * .40 + index) * 9;
      const y = h * .5 + item.y * h * .53 * perspective + Math.cos(time * .34 + index) * 7;
      const size = item.size * mix(.42, 1.47, item.depth);
      const fade = Math.min(1, item.depth * 8, (1 - item.depth) * 4.3);
      let dx = 0;
      let dy = 0;
      if (pointer && item.heart) {
        const target = delayed[index % delayed.length];
        const distance = Math.min(Math.hypot(pointer.x - x, pointer.y - y),
          Math.hypot(target.x - x, target.y - y) + 24);
        const strength = ease(1 - distance / radius) * .98;
        dx = (target.x - x + Math.cos(index * 1.9 + time * 1.5) * 9) * strength;
        dy = (target.y - y + Math.sin(index * 2.2 + time * 1.3) * 10) * strength;
      }
      if (pull && item.heart) {
        const distance = Math.hypot(this.burst.x - x, this.burst.y - y);
        const strength = (1 - ease((distance - radius * .45) / (radius * .63))) * pull;
        dx = mix(dx, this.burst.x - x, strength);
        dy = mix(dy, this.burst.y - y, strength);
      }
      item.dx = mix(item.dx, dx, attraction);
      item.dy = mix(item.dy, dy, attraction);
      const drawX = x + item.dx;
      const drawY = y + item.dy;
      const alpha = item.opacity * fade * (item.heart ? .69 : .85);
      if (item.heart) {
        const last = item.tail.at(-1);
        if (Math.hypot(item.dx, item.dy) > 3 && (!last ||
          (time - last.time > .036 && Math.hypot(drawX - last.x, drawY - last.y) > 2))) {
          item.tail.push({ x: drawX, y: drawY, time });
        }
        item.tail = item.tail.filter((point) => time - point.time < .48);
        for (const point of item.tail) {
          context.fillStyle = rgba(item.color, alpha * .34 * (1 - (time - point.time) / .48));
          heart(context, point.x, point.y, size * .68, item.tilt);
        }
        context.fillStyle = rgba(item.color, alpha);
        heart(context, drawX, drawY, size, item.tilt);
      } else {
        context.fillStyle = rgba(item.color, alpha);
        context.beginPath();
        context.arc(drawX, drawY, size, 0, TAU);
        context.fill();
        if (index % 19 === 0 && item.depth < .84) {
          context.fillStyle = rgba(item.color, alpha * .36);
          context.fillRect(drawX - size * 3, drawY - .35, size * 6, .7);
          context.fillRect(drawX - .35, drawY - size * 3, .7, size * 6);
        }
      }
    }

    for (const point of this.route) {
      const age = (time - point.time) / .67;
      const phase = point.time * 19;
      const side = Math.cos(phase);
      const drift = side * (8 + 17 * age);
      const x = point.x - Math.sin(point.heading) * drift;
      const y = point.y + Math.cos(point.heading) * drift - 11 * age;
      context.fillStyle = rgba(palette[Math.min(3, Math.floor((side + 1) * 1.99))],
        ease(age * 11) * (1 - age) ** 1.5 * .66);
      heart(context, x, y, (2.4 + Math.abs(side) * 2.7) * (1 - age * .37), side * .36);
    }

    if (burstAge < .79) {
      const phase = burstAge / .79;
      for (let index = 0; index < 11; index++) {
        const angle = index / 11 * TAU + Math.sin(index * 2.2) * .53;
        const distance = (1 - ease(phase / .24)) * (10 + index % 3 * 9) +
          ease((phase - .24) / .76) * (34 + index % 4 * 13);
        context.fillStyle = rgba(palette[index % palette.length], (1 - phase) * .79);
        heart(context, this.burst.x + Math.cos(angle) * distance,
          this.burst.y + Math.sin(angle) * distance, (2 + index % 4) * (1 - phase * .43), angle / 4);
      }
    }
  }
}

const dustColors = [[255, 241, 216], [255, 214, 166], [244, 160, 192], [255, 246, 239]];

export class LetterDust {
  constructor(canvas) {
    this.canvas = canvas;
    this.context = canvas.getContext('2d');
    this.items = [];
  }

  resize(w, h, compact) {
    this.w = w;
    this.h = h;
    this.compact = compact;
    resizeCanvas(this.canvas, this.context, w, h, compact);
  }

  begin(rect) {
    const { left, top, width, height } = rect;
    const count = this.compact ? 410 : 850;
    const round = Math.min(18, height / 5);
    this.items = Array.from({ length: count }, (_, index) => {
      let x = Math.random();
      let y = Math.random();
      if (index % 3 === 0) {
        const edge = Math.floor(Math.random() * 4);
        if (edge < 2) {
          x = mix(round / width, 1 - round / width, x);
          y = edge;
        } else {
          x = edge - 2;
          y = mix(round / height, 1 - round / height, y);
        }
      }
      const sourceX = left + x * width;
      const sourceY = top + y * height;
      const angle = Math.atan2((y - .5) * height, (x - .5) * width) + signed() * .64;
      const reach = (this.compact ? 77 : 133) * (.15 + Math.random() * .85);
      return {
        x: sourceX, y: sourceY, exitX: sourceX + Math.cos(angle) * reach,
        exitY: sourceY + Math.sin(angle) * reach, phase: Math.random(),
        offset: signed() * 20, curve: signed() * 55, size: .6 + Math.random() * 2,
        color: dustColors[index % dustColors.length],
      };
    });
  }

  draw(progress, target) {
    const { context } = this;
    context.clearRect(0, 0, this.w, this.h);
    const reveal = ease(progress / .17);
    for (const item of this.items) {
      const disperse = ease((progress - item.phase * .08) / .45);
      const converge = ease((progress - .39 - item.phase * .15) / .46);
      const destination = target(item.phase);
      const path = heartAt(item.phase * 2);
      const x = mix(mix(item.x, item.exitX, disperse), destination.x + item.offset * path.x, converge);
      const y = mix(mix(item.y, item.exitY, disperse), destination.y + item.offset * path.y, converge) +
        Math.sin(converge * Math.PI) * item.curve;
      const alpha = reveal * (1 - ease((progress - .76) / .24)) * (.50 + item.phase * .46);
      context.fillStyle = rgba(item.color, alpha);
      context.beginPath();
      context.arc(x, y, item.size * mix(1, .5, converge), 0, TAU);
      context.fill();
    }
    if (progress >= 1) this.items = [];
  }
}
