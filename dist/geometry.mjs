export const TAU = Math.PI * 2;
export const RATIO = 1.3;
export const clamp = (value, min = 0, max = 1) => Math.max(min, Math.min(max, value));
export const mix = (a, b, t) => a + (b - a) * t;
export const mod = (value, period) => ((value % period) + period) % period;
export const smooth = (t) => t * t * (3 - 2 * t);
export const ease = (t) => smooth(clamp(t));

function heartPoint(angle) {
  const x = Math.sin(angle) ** 3;
  const y = -(13 * Math.cos(angle) - 5 * Math.cos(2 * angle) -
    2 * Math.cos(3 * angle) - Math.cos(4 * angle));
  return { x, y: (y - 2.5) / 29, angle };
}

const heartPath = [{ ...heartPoint(0), distance: 0 }];
for (let i = 1; i <= 480; i++) {
  const point = heartPoint(i / 480 * TAU);
  const previous = heartPath[i - 1];
  const distance = Math.hypot(point.x - previous.x, (point.y - previous.y) * 1.36);
  heartPath.push({ ...point, distance: previous.distance + distance });
}

export function heartAt(phase) {
  const distance = mod(phase, 1) * heartPath.at(-1).distance;
  let low = 0;
  let high = heartPath.length - 1;
  while (high - low > 1) {
    const middle = Math.floor((low + high) / 2);
    if (heartPath[middle].distance < distance) low = middle;
    else high = middle;
  }
  const a = heartPath[low];
  const b = heartPath[high];
  const t = (distance - a.distance) / (b.distance - a.distance);
  return { x: mix(a.x, b.x, t), y: mix(a.y, b.y, t), angle: mix(a.angle, b.angle, t) };
}

export function pose(x, y, w, yaw = 0, tilt = 0, z = 0, opacity = 1) {
  return { x, y, w, yaw, tilt, z, opacity };
}

export function interpolate(from, to, amount) {
  return pose(mix(from.x, to.x, amount), mix(from.y, to.y, amount), mix(from.w, to.w, amount),
    mix(from.yaw, to.yaw, amount), mix(from.tilt, to.tilt, amount),
    mix(from.z, to.z, amount), mix(from.opacity, to.opacity, amount));
}

export function wallGrid(w, h, count) {
  const width = Math.min(w * (w > 650 ? .8 : .92), 1110);
  const height = h * .93;
  const gap = w > 650 ? 8 : 4;
  const preferred = clamp(Math.round(Math.sqrt(count * width / height * RATIO)), 1, count);
  let best = { score: -Infinity };
  for (let columns = 1; columns <= count; columns++) {
    const rows = Math.ceil(count / columns);
    const size = Math.min((width - gap * (columns - 1)) / columns,
      (height - gap * (rows - 1)) / rows / RATIO, 114);
    const score = size - Math.abs(columns - preferred) * .23;
    if (score > best.score) best = { columns, rows, size, gap, score };
  }
  return best;
}

export function trackMetrics(w, h) {
  const size = Math.max(14, Math.min(w < 600 ? 80 : 112, h * .30 / RATIO, w * .24));
  return { size, stride: size + (w < 600 ? 7 : 10) };
}

export function trackLanes(count) {
  const lanes = [[], [], []];
  for (let i = 0; i < count; i++) lanes[i % 3].push(i);
  lanes.forEach((lane, index) => { if (!lane.length) lane.push(index % count); });
  return lanes;
}

export function makeLayouts(w, h, count) {
  const grid = wallGrid(w, h, count);
  const track = trackMetrics(w, h);
  const compact = w < 660;
  const heartWidth = Math.min(w * (compact ? .505 : .30), h * 1.02, 435);
  const heartHeight = Math.min(h * .60, heartWidth * .79);
  const heartSize = Math.min(heartWidth * .202, heartHeight * .26, 91);
  const heartLean = -10 * Math.PI / 180;
  const leanX = Math.cos(heartLean);
  const leanY = Math.sin(heartLean);
  const ringWidth = Math.min(w * .83, h * 2.08, 830);
  const ringHeight = Math.min(h * .23, ringWidth * .28);
  const ringSize = Math.min(ringWidth * .129, h * .22 / RATIO, 98);
  const upperCount = Math.ceil(count / 2);

  return {
    wallSlots: grid.columns * grid.rows,
    heart(index, time) {
      const left = index < upperCount;
      const localIndex = left ? index : index - upperCount;
      const localCount = left ? upperCount : count - upperCount;
      const side = count === 1 ? 0 : left ? -1 : 1;
      const path = heartAt(localIndex / localCount + time * .045 + (left ? .05 : .29));
      const angle = path.angle;
      const z = Math.sin(angle - .49) * .67 + Math.cos(angle * 2 + time * .36 + side * .4) * .31;
      const depth = (z + 1) / 2;
      const spread = 1 + Math.sin(index * 2.39) * .047;
      const x = path.x * heartWidth * .5 * spread;
      const y = path.y * heartHeight * spread + z * heartHeight * .058;
      const centerX = w / 2 + side * heartWidth * .305;
      const centerY = h * (compact ? .56 : .575) + side * heartHeight * .012;
      return pose(centerX + x * leanX - y * leanY,
        centerY + x * leanY + y * leanX,
        heartSize * mix(.65, 1.27, depth) * (left ? .96 : 1),
        Math.sin(angle) * 34 - 7,
        -10 + Math.sin(angle + .65) * 11 + Math.sin(index * 1.65) * 6,
        depth * 110 + side * 4, mix(.41, .99, depth) * (left ? .93 : 1));
    },
    wall(index) {
      const { columns, rows, size, gap } = grid;
      const row = Math.floor(index / columns);
      const col = index % columns;
      return pose(w / 2 + (col - (columns - 1) / 2) * (size + gap),
        h / 2 + (row - (rows - 1) / 2) * (size * RATIO + gap),
        size, 0, Math.sin(index * 1.53) * .8, index / (columns * rows));
    },
    tracks(row, slot, slots, time, epoch) {
      const { size, stride } = track;
      const speed = [29, -36, 33][row] * (w < 600 ? .79 : 1);
      const span = slots * stride;
      const x = mod(slot * stride - (time - epoch) * speed, span) - stride;
      return pose(x, h * (.17 + row * .33), size, 0,
        Math.sin(slot * 1.32 + row) * 1.4, row);
    },
    rings(index, time, epoch, contraction) {
      const upper = index < upperCount;
      const circumference = upper ? upperCount : count - upperCount;
      const position = upper ? index : index - upperCount;
      const direction = upper ? 1 : -1;
      const angle = position / circumference * TAU + direction * (time - epoch) * .49 + (upper ? -.38 : .38);
      const y = Math.sin(angle);
      const scale = 1 - .14 * contraction;
      return pose(w / 2 + Math.cos(angle) * ringWidth * .5 * scale * (upper ? .94 : 1),
        h * (upper ? .36 : .64) + y * ringHeight * .68 * scale,
        ringSize * mix(.56, 1.19, (y + 1) * .5), Math.cos(angle) * 36, Math.cos(angle) * 10,
        (y + 1) * 70 + (upper ? 0 : 15), mix(.43, .99, (y + 1) * .5));
    },
  };
}

export function timerParts(now, reference, initialDays) {
  const seconds = Math.max(0, Math.floor((now - Date.parse(reference)) / 1000 + initialDays * 86400));
  return [Math.floor(seconds / 86400), Math.floor(seconds % 86400 / 3600),
    Math.floor(seconds % 3600 / 60), seconds % 60];
}
