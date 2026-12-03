import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import config from '../dist/config.mjs';
import { parseLrc, lyricIndex } from '../dist/audio.mjs';
import { heartAt, makeLayouts, RATIO, timerParts, trackLanes, trackMetrics, wallGrid } from '../dist/geometry.mjs';

const output = new URL('../dist/', import.meta.url);
for (const entry of readdirSync(output).filter((name) => name.endsWith('.mjs'))) {
  const file = fileURLToPath(new URL(entry, output));
  const result = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
}
const reference = Date.parse(config.timer.reference);
assert.deepEqual(timerParts(reference, config.timer.reference, 66), [66, 0, 0, 0]);
assert.deepEqual(timerParts(reference + 86584000, config.timer.reference, 66), [67, 0, 3, 4]);
assert.deepEqual(timerParts(reference - 1000, config.timer.reference, 66), [65, 23, 59, 59]);
assert.ok(heartAt(.12).x > 0 && heartAt(.88).x < 0);
const lyrics = parseLrc('[offset:250]\n[00:01.5][00:05]星光\n[00:10.12]下一页');
assert.deepEqual(lyrics.map(({ time }) => time), [1.75, 5.25, 10.37]);
assert.equal(lyricIndex(lyrics, 4), 0);
assert.equal(lyricIndex(lyrics, 11), 2);
assert.equal(lyricIndex(lyrics, 0), -1);

for (const [width, height] of [[320, 320], [390, 470], [1440, 560], [2000, 340]]) {
  for (const count of [1, 2, 7, 50, 73]) {
    const grid = wallGrid(width, height, count);
    assert.ok(grid.columns * grid.size + (grid.columns - 1) * grid.gap < width);
    assert.ok(grid.rows * grid.size * RATIO + (grid.rows - 1) * grid.gap < height);
    const lanes = trackLanes(count);
    assert.equal(lanes.length, 3);
    assert.ok(lanes.every((lane) => lane.length > 0));
    const { size, stride } = trackMetrics(width, height);
    const layout = makeLayouts(width, height, count);
    assert.equal(layout.wallSlots, grid.rows * grid.columns);
    assert.ok(layout.wallSlots >= count);
    for (let column = 0; column < grid.columns; column++) {
      assert.equal(layout.wall(column).x, layout.wall(layout.wallSlots - grid.columns + column).x);
    }
    const visible = Math.ceil(width / stride) + 3;
    for (const [row, lane] of lanes.entries()) {
      const slots = Math.ceil(visible / lane.length) * lane.length;
      for (const time of [0, .2, 1.5, 4.9, 31.2, 159.3]) {
        const poses = Array.from({ length: slots }, (_, slot) => layout.tracks(row, slot, slots, time, 0).x)
          .sort((a, b) => a - b);
        assert.ok(poses[0] <= 0 && poses.at(-1) >= width);
        assert.ok(poses.slice(1).every((x, i) => Math.abs(x - poses[i] - size - (stride - size)) < .0001));
      }
    }
  }
}
const ring = makeLayouts(1280, 545, 50);
assert.ok(ring.rings(0, 1, 0, 0).y > ring.rings(0, 0, 0, 0).y);
assert.ok(ring.rings(25, 1, 0, 0).y < ring.rings(25, 0, 0, 0).y);
console.log('计时、LRC、心形轨迹、墙面边界、滚动接缝、双环方向、源码语法检查通过。');
