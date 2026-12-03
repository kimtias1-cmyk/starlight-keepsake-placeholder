import config from './config.mjs';
import { clamp, ease, interpolate, makeLayouts, pose, RATIO, TAU, timerParts,
  trackLanes, trackMetrics } from './geometry.mjs';
import { paintFace, PhotoReveal, putCard } from './photos.mjs';
import { LetterDust, Starfield } from './particles.mjs';
import { Soundtrack } from './audio.mjs';
import { Terrain } from './terrain.mjs';

const $ = (selector) => document.querySelector(selector);
const root = $('#keepsake');
const stage = $('#stage');
const cards = $('#cards');
const letter = $('#letter');
const preview = $('#preview');
const shade = $('#preview-shade');
const hint = $('#hint');
const stars = new Starfield($('#sky'));
const dust = new LetterDust($('#dust'));
const reveal = new PhotoReveal(preview, $('#reveal'));
const terrain = new Terrain($('#terrain'));
const soundtrack = new Soundtrack($('#player'), $('#music'), config.audio,
  [$('#lyric-before'), $('#lyric-now'), $('#lyric-after')]);
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

const fallback = [{ src: '', color: 0, alt: '照片' }];
const collections = {
  a: config.photos.a.length ? config.photos.a : fallback,
  b: config.photos.b.length ? config.photos.b : fallback,
};
let batch = 'a';
const cardCount = Math.max(collections.a.length, collections.b.length);
const labels = {
  heart: '双爱心', wallA: '相册 A', wallB: '相册 B',
  tracks: '三行回忆', rings: '双层照片环', letter: '一封信',
};
const duration = {
  wallA: 1.32, wallB: 1.00, tracks: 1.43,
  rings: 1.60, letter: .94, dissolve: 2.68,
};
let scene = 'heart';
let transition = null;
let focus = null;
let ringsPulse = -10;
let time = 0;
let epoch = 0;
let layout;
let width = 0;
let height = 0;
let stageHeight = 0;
let stageTop = 0;
let centerY = 0;
let extras = [];
let wallCopies = [];
let lanes = [];
let letterSince = 0;
let complete = false;
let cycle = 0;
let terrainAt = 0;
let needsPaint = true;

function makeCard(index, copy = false, collection = 'a') {
  const node = document.createElement('button');
  node.type = 'button';
  node.className = 'photo';
  node.dataset.photo = String(index);
  const face = document.createElement('span');
  face.className = 'face';
  node.append(face);
  const card = { node, face, index, copy, rendered: null };
  assign(card, collection);
  return card;
}

function assign(card, key) {
  const photo = collections[key][card.index % collections[key].length];
  card.data = photo;
  card.batch = key;
  card.node.setAttribute('aria-label', photo.alt || `照片 ${card.index + 1}`);
  paintFace(card.face, photo, key, card.index);
}

const originals = Array.from({ length: cardCount }, (_, index) => makeCard(index));
cards.append(...originals.map((card) => card.node));
const stepElements = Object.keys(labels).map(() => document.createElement('i'));
$('#steps').append(...stepElements);

const letterLines = config.letter.paragraphs.map((line) => {
  const row = document.createElement('p');
  const reserve = document.createElement('span');
  reserve.className = 'letter-reserve';
  reserve.setAttribute('aria-hidden', 'true');
  reserve.textContent = line;
  const visible = document.createElement('span');
  row.append(reserve, visible);
  $('#letter-body').append(row);
  const characters = Array.from(line);
  return { row, visible, characters, count: -1 };
});
letter.querySelector('h2').textContent = config.letter.title;
$('#signature').textContent = config.letter.signature;
const typeTime = config.letter.characterDelayMs / 1000;
const paragraphPause = config.letter.paragraphPauseMs / 1000;

function installBackground() {
  const { video, poster } = config.background;
  if (poster) {
    const cover = document.createElement('img');
    cover.id = 'bg-poster';
    cover.alt = '';
    cover.src = new URL(poster, document.baseURI).href;
    cover.addEventListener('error', () => cover.remove(), { once: true });
    root.prepend(cover);
  }
  if (video) {
    const layer = document.createElement('video');
    layer.id = 'bg-video';
    layer.autoplay = layer.muted = layer.loop = layer.playsInline = true;
    layer.defaultMuted = true;
    layer.setAttribute('aria-hidden', 'true');
    if (poster) layer.poster = new URL(poster, document.baseURI).href;
    layer.src = new URL(video, document.baseURI).href;
    layer.addEventListener('error', () => layer.remove(), { once: true });
    root.prepend(layer);
  }
}
installBackground();

const clockCells = [...document.querySelectorAll('#elapsed b')];
function readClock() {
  const { reference, initialDays } = config.timer;
  const fields = timerParts(Date.now(), reference, initialDays);
  fields.forEach((value, index) => {
    clockCells[index].textContent = index ? String(value).padStart(2, '0') : value;
  });
  $('#elapsed').dateTime = `P${fields[0]}DT${fields[1]}H${fields[2]}M${fields[3]}S`;
}
readClock();
setInterval(readClock, 1000);
document.addEventListener('visibilitychange', readClock);
window.addEventListener('pageshow', readClock);

function setChapter() {
  root.dataset.scene = scene;
  $('#chapter-name').textContent = labels[scene] || labels.heart;
  const chapter = Object.keys(labels).indexOf(scene);
  stepElements.forEach((step, index) => step.classList.toggle('active', index === Math.max(0, chapter)));
  setHint();
}

function setHint() {
  hint.textContent = focus?.kind === 'heart' && focus.mode !== 'closing' ? '点击空白处，收回照片' :
    scene === 'letter' && !complete ? '信正在写' :
      scene === 'letter' ? '点击空白处，回到爱心' : '点击空白处，继续';
}

function syncLayout() {
  const bounds = stage.getBoundingClientRect();
  stageTop = bounds.top;
  width = Math.max(1, bounds.width);
  height = Math.max(1, root.clientHeight);
  stageHeight = Math.max(1, bounds.height);
  centerY = clamp(height / 2 - stageTop, stageHeight * .41, stageHeight * .59);
  letter.style.top = `${centerY}px`;
  const compact = width < 650;
  const active = scene === 'heart' || scene === 'wallA' || scene === 'dissolve' ? 'a' : 'b';
  layout = makeLayouts(width, stageHeight, collections[active].length);
  if (scene === 'wallA' || scene === 'wallB') prepareWall();
  stars.resize(width, height, compact);
  dust.resize(width, height, compact);
  terrain.resize(compact);
  if (scene === 'tracks' && !transition) prepareTracks();
  needsPaint = true;
}
const observer = new ResizeObserver(syncLayout);
observer.observe(stage);
observer.observe(root);

function prepareWall() {
  while (cardCount + wallCopies.length < layout.wallSlots) {
    const card = makeCard(cardCount + wallCopies.length, true, batch);
    wallCopies.push(card);
    cards.append(card.node);
  }
}

function prepareTracks() {
  const old = new Map(extras.map((item) => [`${item.row}:${item.slot}`, item]));
  const { stride } = trackMetrics(width, stageHeight);
  const visibleSlots = Math.ceil(width / stride) + 3;
  extras = [];
  lanes = trackLanes(collections.b.length).map((entries, row) => {
    const count = Math.ceil(visibleSlots / entries.length) * entries.length;
    return Array.from({ length: Math.max(entries.length, count) }, (_, slot) => {
      const index = entries[slot % entries.length];
      let card = originals[index];
      if (slot >= entries.length || index % 3 !== row) {
        const key = `${row}:${slot}`;
        card = old.get(key) || makeCard(index, true);
        old.delete(key);
        card.row = row;
        card.slot = slot;
        extras.push(card);
        if (!card.node.isConnected) cards.append(card.node);
      }
      if (card.batch !== 'b') assign(card, 'b');
      card.trackRow = row;
      card.trackSlot = slot;
      card.trackCount = Math.max(entries.length, count);
      return card;
    });
  });
  for (const card of old.values()) card.node.remove();
}

function target(card) {
  const hasTrack = card.trackCount && (card.copy || card.index < collections.b.length);
  const ringWave = Math.sin(clamp((time - ringsPulse) / .78) * Math.PI);
  switch (scene) {
    case 'heart':
    case 'dissolve':
      return card.index < collections.a.length ? layout.heart(card.index, time) : hiddenPose(card);
    case 'wallA':
    case 'wallB':
      return card.index < layout.wallSlots ? layout.wall(card.index) : hiddenPose(card);
    case 'tracks':
      return hasTrack ?
        layout.tracks(card.trackRow, card.trackSlot, card.trackCount, transition ? epoch : time, epoch) :
        hiddenPose(card);
    case 'rings':
      return !card.copy && card.index < collections.b.length ?
        layout.rings(card.index, time, epoch, ringWave) : hiddenPose(card);
    case 'letter':
      if (!card.copy && card.index < collections.b.length) {
        const back = layout.rings(card.index, time, transition?.priorEpoch ?? epoch, ringWave);
        return { ...back, w: back.w * .76, y: back.y * .86 + stageHeight * .07, opacity: 0 };
      }
      return hiddenPose(card);
    default:
      return hiddenPose(card);
  }
}

function hiddenPose(card) {
  const from = card.rendered;
  return from ? { ...from, opacity: 0 } : pose(width / 2, stageHeight / 2, 7, 0, 0, 0, 0);
}

function takeTrackPositions() {
  const distance = (card) => Math.abs((card.rendered?.x ?? -10000) - width / 2);
  for (const lane of lanes) {
    const slots = new Map();
    for (const card of lane) {
      const existing = slots.get(card.index);
      if (!existing || distance(card) < distance(existing)) slots.set(card.index, card);
    }
    for (const [index, card] of slots) {
      if (!card.copy || index % 3 !== card.row) continue;
      const original = originals[index];
      [original.rendered, card.rendered] = [card.rendered, original.rendered];
    }
  }
}

function change(next) {
  if (next === 'rings') takeTrackPositions();
  if (next === 'tracks') prepareTracks();
  const previous = scene;
  const priorEpoch = epoch;
  const from = new Map([...originals, ...wallCopies, ...extras].map((card) => [card, card.rendered]));
  scene = next;
  epoch = time;
  if (next === 'letter') {
    if (focus) closePreview();
    complete = false;
    letterSince = time + (reduceMotion ? .10 : .50);
    const illustration = config.letter.illustration;
    paintFace($('#letter-art'), { ...illustration, color: (Number(illustration.color || 0) + cycle) % 7 }, 'a', cycle);
    letter.hidden = false;
    for (const line of letterLines) {
      line.count = -1;
      line.visible.textContent = '';
    }
  }
  if (next === 'dissolve') {
    dust.begin(letter.getBoundingClientRect());
    batch = 'a';
    originals.forEach((card) => assign(card, batch));
  }
  const collection = next === 'wallA' || next === 'heart' || next === 'dissolve' ? 'a' : 'b';
  layout = makeLayouts(width, stageHeight, collections[collection].length);
  if (next === 'wallA' || next === 'wallB') prepareWall();
  transition = { previous, priorEpoch, start: time, from,
    duration: duration[next] * (reduceMotion ? .45 : 1), flipped: new Set() };
  stage.setAttribute('aria-busy', 'true');
  setChapter();
}

function frameCard(card, overall) {
  const to = target(card);
  const start = transition?.from.get(card);
  if (!transition) return to;
  if (scene === 'dissolve') {
    const emerging = ease((overall - .59) / .41);
    return { ...to, w: to.w * (.44 + .56 * emerging), opacity: to.opacity * emerging };
  }
  if (scene === 'wallB') {
    const lag = (card.index % 10) * .013;
    const local = clamp((overall - lag) / .88);
    if (local >= .5 && !transition.flipped.has(card)) {
      assign(card, 'b');
      transition.flipped.add(card);
    }
    const a = start || hiddenPose(card);
    const model = interpolate(a, to, ease(local));
    const front = local < .5 ? a : to;
    return { ...model, opacity: front.opacity, yaw: local < .5 ? ease(local * 2) * 90 :
      -90 * (1 - ease((local - .5) * 2)) };
  }
  if (scene === 'wallA' && start) {
    const pinch = .25;
    const gathered = { ...start, x: width / 2 + (start.x - width / 2) * .69,
      y: stageHeight / 2 + (start.y - stageHeight / 2) * .69, w: start.w * .86 };
    if (overall < pinch) return interpolate(start, gathered, ease(overall / pinch));
    const t = ease((overall - pinch) / (1 - pinch));
    return interpolate(gathered, to, t);
  }
  const origin = start ?? { ...to, opacity: 0, w: to.w * .78 };
  const t = ease(overall);
  const model = interpolate(origin, to, t);
  if (!reduceMotion && (scene === 'tracks' || scene === 'rings')) {
    const bend = Math.sin(t * Math.PI);
    const direction = card.index % 2 ? 1 : -1;
    model.y += bend * direction * Math.min(stageHeight * .22, Math.abs(to.x - origin.x) * .20);
    const margin = model.w * RATIO * .45;
    model.y = clamp(model.y, Math.min(origin.y, to.y, margin), Math.max(origin.y, to.y, stageHeight - margin));
    model.x += bend * Math.sin(card.index * 1.15) * Math.min(width * .09, 65);
    model.tilt += bend * direction * 12;
  }
  return model;
}

function interactive(card) {
  const clickable = (scene === 'heart' || scene === 'rings') && !transition && card.rendered.opacity > .24;
  const visible = card.rendered.opacity > .004;
  if (clickable === card.clickable && visible === card.visible) return;
  card.clickable = clickable;
  card.visible = visible;
  card.node.style.visibility = visible ? 'visible' : 'hidden';
  card.node.style.pointerEvents = visible ? 'auto' : 'none';
  card.node.tabIndex = clickable ? 0 : -1;
  if (visible) card.node.removeAttribute('aria-hidden');
  else card.node.setAttribute('aria-hidden', 'true');
}

function tickLetter(progress) {
  if (scene === 'letter') {
    const opacity = ease(progress);
    letter.style.opacity = opacity;
    letter.style.transform = `translateY(${(1 - opacity) * 24}px) scale(${.88 + .12 * opacity})`;
    if (!complete && time >= letterSince) {
      let elapsed = time - letterSince;
      complete = true;
      for (const line of letterLines) {
        const count = elapsed < 0 ? 0 : Math.min(line.characters.length, 1 + Math.floor(elapsed / typeTime));
        if (count !== line.count) {
          line.visible.textContent = line.characters.slice(0, count).join('');
          line.count = count;
        }
        if (count < line.characters.length) complete = false;
        elapsed -= line.characters.length * typeTime + paragraphPause;
      }
      if (complete) setHint();
    }
  } else if (scene === 'dissolve') {
    const retreat = ease(progress / .29);
    letter.style.opacity = 1 - retreat;
    letter.style.transform = `scale(${1 - retreat * .055})`;
    if (retreat === 1) letter.hidden = true;
    dust.draw(progress, (phase) => {
      const targetIndex = Math.floor(phase * collections.a.length);
      const point = layout.heart(targetIndex, time);
      return { x: point.x, y: point.y + stageTop };
    });
  }
}

function finishTransition() {
  if (scene === 'wallB') {
    batch = 'b';
    for (const card of [...originals, ...wallCopies]) {
      if (card.batch !== batch) assign(card, batch);
    }
  }
  if (scene === 'rings') {
    for (const card of extras) card.node.remove();
    extras = [];
    lanes = [];
  }
  if (scene === 'tracks') {
    for (const card of wallCopies) card.node.remove();
    wallCopies = [];
    epoch = time;
    prepareTracks();
  }
  if (scene === 'dissolve') {
    scene = 'heart';
    epoch = time;
    letter.hidden = true;
    cycle++;
    setChapter();
  }
  transition = null;
  originals.forEach(interactive);
  stage.setAttribute('aria-busy', 'false');
}

function screenPose(card) {
  const model = card.rendered;
  return { ...model, y: model.y + stageTop, opacity: 1 };
}
function previewTarget(kind) {
  const size = kind === 'heart' ?
    Math.min(width * .65, height * .44 / RATIO, stageHeight * .94 / RATIO, 308) :
    Math.min(width * .52, stageHeight * .58 / RATIO, 225);
  return pose(width / 2, stageTop + centerY, size, 0, 0, 0, 1);
}

function showPreview(card) {
  if (focus || !card.rendered) return;
  const kind = scene;
  const collection = collections[card.batch];
  const next = collection[(card.index + 1) % collection.length];
  const alternate = {
    src: card.data.reveal || (collection.length > 1 ? next.src : ''),
    color: collection.length > 1 ? next.color : (Number(card.data.color) + 3) % 7,
  };
  paintFace(preview.querySelector('.face'), card.data, card.batch, card.index);
  reveal.set(alternate, card.batch, previewTarget(kind).w);
  focus = { card, kind, mode: 'opening', from: screenPose(card), rendered: screenPose(card), start: time };
  putCard(preview, focus.rendered);
  preview.style.zIndex = 8;
  preview.hidden = false;
  if (kind === 'rings') ringsPulse = time;
  setHint();
}

function closePreview() {
  if (!focus || focus.mode === 'closing') return;
  focus.mode = 'closing';
  focus.from = focus.rendered;
  focus.start = time;
  reveal.pointer = null;
  setHint();
}

function tickPreview() {
  if (!focus) return;
  const { kind, mode, card, from, start } = focus;
  const moveTime = (mode === 'closing' ? .55 : .58) * (reduceMotion ? .45 : 1);
  const progress = ease((time - start) / moveTime);
  const targetPose = mode === 'closing' ? screenPose(card) : previewTarget(kind);
  focus.rendered = mode === 'open' ? targetPose : interpolate(from, targetPose, progress);
  putCard(preview, focus.rendered);
  preview.style.zIndex = 8;
  shade.style.opacity = kind === 'heart' ? (mode === 'closing' ? 1 - progress : progress) * .86 : 0;
  if (mode === 'closing' && progress === 1) {
    focus = null;
    preview.hidden = true;
    shade.style.opacity = 0;
  }
  if (mode === 'opening' && progress === 1) focus.mode = 'open';
  if (focus?.kind === 'rings' && time - focus.start > 1.34) closePreview();
  if (focus) reveal.draw(time);
}

function advance(x, y) {
  stars.click(x, y, time);
  if (focus?.kind === 'heart') {
    closePreview();
    return;
  }
  if (transition) return;
  const sequence = { heart: 'wallA', wallA: 'wallB', wallB: 'tracks', tracks: 'rings', rings: 'letter', letter: 'dissolve' };
  if (scene !== 'letter' || complete) change(sequence[scene]);
}

function handleCard(node) {
  if (transition || (scene !== 'heart' && scene !== 'rings')) return;
  const card = originals[Number(node.dataset.photo)];
  if (card?.node === node) showPreview(card);
}

let gesture = null;
root.addEventListener('pointerdown', (event) => {
  if (!event.isPrimary || event.button !== 0) return;
  const photo = event.target.closest('.photo');
  gesture = { id: event.pointerId, x: event.clientX, y: event.clientY,
    photo, interface: Boolean(event.target.closest('[data-ui]')), moved: false };
  if (event.pointerType === 'mouse') stars.aim(event.clientX, event.clientY);
});
root.addEventListener('pointermove', (event) => {
  if (!event.isPrimary) return;
  const isActive = gesture?.id === event.pointerId;
  if (isActive && Math.hypot(event.clientX - gesture.x, event.clientY - gesture.y) > 10) gesture.moved = true;
  if (event.pointerType === 'mouse' || isActive) stars.aim(event.clientX, event.clientY);
});
root.addEventListener('pointerup', (event) => {
  if (event.pointerId !== gesture?.id) return;
  const current = gesture;
  gesture = null;
  if (event.pointerType !== 'mouse') stars.release();
  if (current.moved || Math.hypot(event.clientX - current.x, event.clientY - current.y) > 10 ||
    current.interface || event.target.closest('[data-ui]')) return;
  const photo = current.photo || event.target.closest('.photo');
  if (photo) handleCard(photo);
  else advance(event.clientX, event.clientY);
});
for (const type of ['pointercancel', 'pointerleave']) root.addEventListener(type, () => {
  stars.release();
  gesture = null;
});
root.addEventListener('click', (event) => {
  // Keyboard activation of a native photo button has no pointer gesture.
  const photo = event.target.closest('.photo');
  if (photo && event.detail === 0) handleCard(photo);
});
window.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && focus) closePreview();
  if (event.code === 'Space' && (event.target === document.body || event.target === root)) {
    event.preventDefault();
    advance(width * .84, height * .5);
  }
});

let previous = performance.now();
document.addEventListener('visibilitychange', () => { previous = performance.now(); });
function draw(stamp) {
  const dt = Math.min(.15, Math.max(0, (stamp - previous) / 1000));
  previous = stamp;
  time += dt * (reduceMotion ? .7 : 1);
  const progress = transition ? clamp((time - transition.start) / transition.duration) : 1;
  if (needsPaint || transition || scene === 'heart' || scene === 'tracks' || scene === 'rings') {
    for (const card of [...originals, ...wallCopies, ...extras]) {
      card.rendered = frameCard(card, progress);
      interactive(card);
      putCard(card.node, card.rendered);
    }
    needsPaint = false;
  }
  tickLetter(progress);
  tickPreview();
  if (transition && progress === 1) finishTransition();
  stars.draw(time, dt);
  if (stamp - terrainAt > (width < 650 ? 43 : 28)) {
    terrainAt = stamp;
    terrain.draw(time, soundtrack.read());
  }
  requestAnimationFrame(draw);
}

syncLayout();
setChapter();
draw(performance.now());
