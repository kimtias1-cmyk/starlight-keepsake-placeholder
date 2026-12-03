import { clamp, ease, mix } from './geometry.mjs';

// Both renderers project the same height map from an elevated camera.
const stops = [
  [0, [1, .86, .70]],
  [.27, [1, .66, .57]],
  [.46, [1, .59, .80]],
  [.60, [.85, .43, .98]],
  [.81, [.47, .28, .91]],
  [1.03, [.26, .20, .59]],
  [1.27, [.14, .15, .34]],
];
const yaw = Math.PI / 7;
const pitch = Math.PI * .185;
const sinYaw = Math.sin(yaw);
const cosYaw = Math.cos(yaw);
const sinPitch = Math.sin(pitch);
const cosPitch = Math.cos(pitch);
const faces = [
  [[-.45, 0, -.45], [.45, 0, -.45], [.45, 0, .45], [-.45, 0, .45]],
  [[-.45, -1, .45], [.45, -1, .45], [.45, 0, .45], [-.45, 0, .45]],
  [[.45, -1, -.45], [.45, -1, .45], [.45, 0, .45], [.45, 0, -.45]],
];
const triangles = [0, 1, 2, 0, 2, 3];
const lightLevels = [1, .64, .49];
const visibleSides = [2, 1, 0];

function colorAt(radius) {
  const next = Math.max(1, stops.findIndex(([stop]) => stop >= radius));
  const [a, from] = stops[next - 1];
  const [b, to] = stops[next];
  return from.map((value, index) => mix(value, to[index], clamp((radius - a) / (b - a))));
}

function ridge(radius, crest, width) {
  return Math.exp(-(((radius - crest) / width) ** 2));
}

function createGrid(compact, spread) {
  // Extend the terrain in the camera's horizontal plane without stretching each column.
  const spacing = spread ** .40;
  const dx = 2.5 / (compact ? 34 : 59) * spacing;
  const dz = 2.5 / (compact ? 30 : 53) * spacing;
  const cols = Math.ceil(1.30 * Math.hypot(spread * cosYaw, sinYaw) / dx);
  const rows = Math.ceil(1.30 * Math.hypot(spread * sinYaw, cosYaw) / dz);
  const cells = [];
  for (let row = -rows; row < rows; row++) {
    for (let col = -cols; col < cols; col++) {
      const x = (col + .5) * dx;
      const z = (row + .5) * dz;
      const planeX = (x * cosYaw - z * sinYaw) / spread;
      const depth = x * sinYaw + z * cosYaw;
      const angle = Math.atan2(depth, planeX);
      const radius = Math.max(0, Math.hypot((planeX + .023) * .94, (depth - .04) * 1.06) +
        .031 * Math.sin(angle * 4 + planeX * 3) + .021 * Math.sin(angle * 7 + depth * 5));
      if (radius >= 1.27) continue;
      const seed = Math.sin((col + cols) * 127.1 + (row + rows) * 311.7) * 43758.5453;
      const grain = seed - Math.floor(seed);
      const shade = .85 + grain * .17 + ((col + row) % 2 ? .045 : 0);
      const color = colorAt(radius).map((value) => value * shade);
      const alpha = (1 - ease((radius - .57) / .70)) ** 1.65 *
        (1 - ease((Math.abs(planeX) - .98) / .21));
      const field = 1 - ease((radius - .24) / 1.01);
      const base = .015 + (1 - ease((radius - .13) / .59)) * .26 +
        ridge(radius, .59, .137) * .112 + ridge(radius, .88, .17) * .044 +
        (.045 * grain + .035 * Math.sin(x * 27 - z * 19) ** 2) * field;
      cells.push({
        x, z, dx, dz, c: color, alpha, base, field, grain, depth,
        phase: radius * 22 + Math.sin(angle * 4) * 1.1,
        bin: clamp(Math.floor(radius * 20 + (Math.sin(angle * 3 + radius * 5) + 1) * 6 +
          ((col + cols) * 7 + (row + rows) * 11) % 5), 1, 44),
        height: base,
      });
    }
  }
  return cells.sort((a, b) => a.depth - b.depth);
}

function compile(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    throw new Error(gl.getShaderInfoLog(shader));
  }
  return shader;
}

function makeWebGL(canvas) {
  const gl = canvas.getContext('webgl', { alpha: true, antialias: false, depth: true, premultipliedAlpha: true });
  if (!gl) return null;
  const program = gl.createProgram();
  gl.attachShader(program, compile(gl, gl.VERTEX_SHADER, `
    attribute vec3 aPosition;
    attribute vec4 aColor;
    varying vec4 vColor;
    void main() {
      gl_Position = vec4(aPosition, 1.0);
      vColor = aColor;
    }
  `));
  gl.attachShader(program, compile(gl, gl.FRAGMENT_SHADER, `
    precision mediump float;
    varying vec4 vColor;
    void main() {
      gl_FragColor = vec4(vColor.rgb * vColor.a, vColor.a);
    }
  `));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  for (const [key, size, start] of [['aPosition', 3, 0], ['aColor', 4, 12]]) {
    const location = gl.getAttribLocation(program, key);
    gl.enableVertexAttribArray(location);
    gl.vertexAttribPointer(location, size, gl.FLOAT, false, 28, start);
  }
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  gl.enable(gl.DEPTH_TEST);
  gl.depthFunc(gl.LEQUAL);
  return { gl };
}

function projectX(x, z, scale) {
  return (x * cosYaw - z * sinYaw) * scale;
}

function projectY(depth, elevation, scale, floorY) {
  return (elevation * cosPitch - depth * sinPitch) * scale + floorY;
}

function faceLight(side, cell) {
  return lightLevels[side] * (side === 0 ? 1 + cell.energy * .14 : 1);
}

export class Terrain {
  constructor(container) {
    this.container = container;
    this.canvas = container.querySelector('canvas');
    this.smoothed = new Float32Array(48);
    this.useRenderer();
    this.canvas.addEventListener('webglcontextlost', (event) => {
      event.preventDefault();
      if (this.webgl) {
        this.useRenderer(true);
        this.resize(this.compact);
      }
    });
  }

  useRenderer(fallback = false) {
    try {
      this.webgl = fallback ? null : makeWebGL(this.canvas);
    } catch {
      this.webgl = null;
    }
    if (!this.webgl) {
      const canvas = document.createElement('canvas');
      this.canvas.replaceWith(canvas);
      this.canvas = canvas;
      this.context = canvas.getContext('2d');
    }
    this.container.dataset.renderer = this.webgl ? 'webgl' : 'canvas';
  }

  resize(compact) {
    const ratio = Math.min(devicePixelRatio || 1, compact ? 1.1 : 1.6);
    const { width, height } = this.canvas.getBoundingClientRect();
    const pixelsWide = Math.max(1, Math.round(width * ratio));
    const pixelsHigh = Math.max(1, Math.round(height * ratio));
    if (this.canvas.width !== pixelsWide) this.canvas.width = pixelsWide;
    if (this.canvas.height !== pixelsHigh) this.canvas.height = pixelsHigh;
    this.compact = compact;
    const radius = Math.min(width * .382, height * (compact ? .805 : .74));
    this.scaleX = radius * 2.29 / Math.max(1, width);
    this.scaleY = radius * (compact ? 2 : 2.12) / Math.max(1, height);
    this.floorY = compact ? -.08 : -.39;
    const reducedGrid = compact || !this.webgl;
    const spread = compact ? 1 : Math.max(1, .90 / Math.max(.01, this.scaleX));
    if (!this.cells || reducedGrid !== this.reducedGrid || Math.abs(spread - this.spread) > .025) {
      this.reducedGrid = reducedGrid;
      this.spread = spread;
      this.cells = createGrid(reducedGrid, spread);
      this.vertices = new Float32Array(this.cells.length * faces.length * triangles.length * 7);
    }
  }

  draw(time, bins) {
    if (!this.cells) return;
    for (let band = 0; band < this.smoothed.length; band++) {
      const position = Math.floor(2 * (Math.exp(band / 47 * 5.4) - 1));
      const energy = bins ? Math.max(bins[position] || 0, bins[position + 1] || 0) / 255 : 0;
      this.smoothed[band] = mix(this.smoothed[band], energy, .33);
    }
    const bass = this.smoothed[4] ** 1.6;
    for (const cell of this.cells) {
      const energy = this.smoothed[cell.bin] ** 1.55;
      const ripple = Math.sin(cell.phase - time * 3.1);
      const crest = cell.grain > .956 ? .28 : .082 * cell.grain;
      cell.energy = energy;
      cell.height = cell.base + cell.field * (ripple * (.011 + bass * .018) +
        energy * (.198 + crest) + bass * .065 + (cell.grain > .981 ? .063 : 0));
    }
    if (this.webgl) this.drawWebGL();
    else this.drawCanvas();
  }

  drawWebGL() {
    const { gl } = this.webgl;
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    let offset = 0;
    for (const cell of this.cells) {
      for (let side = 0; side < faces.length; side++) {
        const faceBrightness = faceLight(side, cell);
        for (const index of triangles) {
          const corner = faces[side][index];
          const x = cell.x + corner[0] * cell.dx;
          const z = cell.z + corner[2] * cell.dz;
          const top = corner[1] === 0;
          const elevation = top ? cell.height : 0;
          const depth = x * sinYaw + z * cosYaw;
          const light = faceBrightness * (top ? 1 : .49);
          this.vertices[offset++] = projectX(x, z, this.scaleX);
          this.vertices[offset++] = projectY(depth, elevation, this.scaleY, this.floorY);
          this.vertices[offset++] = -(depth * cosPitch + elevation * sinPitch) * .48;
          this.vertices[offset++] = cell.c[0] * light;
          this.vertices[offset++] = cell.c[1] * light;
          this.vertices[offset++] = cell.c[2] * light;
          this.vertices[offset++] = cell.alpha * (side === 0 ? .97 : top ? .86 : .59);
        }
      }
    }
    gl.bufferData(gl.ARRAY_BUFFER, this.vertices, gl.DYNAMIC_DRAW);
    gl.drawArrays(gl.TRIANGLES, 0, offset / 7);
  }

  drawCanvas() {
    const { context, canvas } = this;
    context.clearRect(0, 0, canvas.width, canvas.height);
    for (const cell of this.cells) {
      for (const side of visibleSides) {
        const light = faceLight(side, cell) * (side === 0 ? 1 : .80);
        const [r, g, b] = cell.c.map((channel) => Math.round(clamp(channel * light) * 255));
        context.fillStyle = `rgba(${r},${g},${b},${cell.alpha * (side === 0 ? .96 : .75)})`;
        context.beginPath();
        for (const corner of faces[side]) {
          const x = cell.x + corner[0] * cell.dx;
          const z = cell.z + corner[2] * cell.dz;
          const depth = x * sinYaw + z * cosYaw;
          const y = projectY(depth, corner[1] === 0 ? cell.height : 0, this.scaleY, this.floorY);
          context.lineTo((projectX(x, z, this.scaleX) + 1) * canvas.width / 2, (1 - y) * canvas.height / 2);
        }
        context.closePath();
        context.fill();
      }
    }
  }
}
