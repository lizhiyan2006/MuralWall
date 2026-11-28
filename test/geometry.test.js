import test from 'node:test';
import assert from 'node:assert/strict';
import {
  autoLayoutMonitors,
  createMonitor,
  coverPosition,
  coverScale,
  getBounds,
  monitorRect,
  monitorFromDetected,
  overlapPairs,
  screenGeometry,
  snapDiagonal,
  spanOutput
} from '../public/js/geometry.js';

const close = (actual, expected, epsilon = 0.01) => {
  assert.ok(Math.abs(actual - expected) < epsilon, `${actual} != ${expected}`);
};

test('27 inch 16:9 computes the expected physical rectangle', () => {
  const monitor = createMonitor({ diagonal: 27, ratioW: 16, ratioH: 9 });
  const size = screenGeometry(monitor);
  close(size.width, 23.532, 0.01);
  close(size.height, 13.237, 0.01);
  close(size.widthCm, 59.77, 0.05);
  close(size.heightCm, 33.62, 0.05);
});

test('portrait orientation swaps the calculated sides without changing the diagonal', () => {
  const landscape = createMonitor({ diagonal: 27, ratioW: 16, ratioH: 9 });
  const portrait = createMonitor({ diagonal: 27, ratioW: 16, ratioH: 9, orientation: 'portrait' });
  const a = screenGeometry(landscape);
  const b = screenGeometry(portrait);
  close(b.width, a.height);
  close(b.height, a.width);
  close(Math.hypot(b.width, b.height), 27);
});

test('custom ratio is used to calculate virtual dimensions', () => {
  const monitor = createMonitor({ diagonal: 32, ratioW: 21, ratioH: 9 });
  const size = screenGeometry(monitor);
  close(Math.hypot(size.width, size.height), 32);
  close(size.width / size.height, 21 / 9, 0.0001);
});

test('detected diagonal snaps to a friendly retail size', () => {
  assert.equal(snapDiagonal(31.55), 32);
  assert.equal(snapDiagonal(27.15), 27);
  assert.equal(snapDiagonal(24.4), 24.5);
  assert.equal(snapDiagonal(23.8), 24);
});

test('auto layout preserves size and adds a gap', () => {
  const a = createMonitor({ id: 'a', name: 'A', diagonal: 27, ratioW: 16, ratioH: 9 });
  const b = createMonitor({ id: 'b', name: 'B', diagonal: 32, ratioW: 16, ratioH: 9, orientation: 'portrait' });
  const laid = autoLayoutMonitors([a, b], { gap: 2 });
  assert.equal(laid.length, 2);
  assert.equal(laid[0].x, 0);
  close(laid[1].x, screenGeometry(laid[0]).width + 2);
});

test('bounds and overlap detection use the actual calculated rectangles', () => {
  const a = createMonitor({ id: 'a', x: 0, y: 0, diagonal: 27, ratioW: 16, ratioH: 9 });
  const b = createMonitor({ id: 'b', x: 10, y: 0, diagonal: 27, ratioW: 16, ratioH: 9 });
  const bounds = getBounds([a, b]);
  close(bounds.w, 33.532, 0.02);
  assert.equal(overlapPairs([a, b]).length, 1);
});

test('cover crop maps source pixels to output resolution at 100 percent', () => {
  const monitor = createMonitor({ x: 0, y: 0, diagonal: 27, ratioW: 16, ratioH: 9 });
  const bounds = getBounds([monitor]);
  const image = { width: 3840, height: 2160, scale: 1, x: 0, y: 0 };
  const scale = coverScale(image, bounds);
  const position = coverPosition(image, bounds, scale);
  image.scale = position.scale;
  image.x = position.x;
  image.y = position.y;
  const state = { monitors: [monitor], image };
  const output = spanOutput(state, 100);
  assert.equal(output.width, 3840);
  assert.ok(output.height <= 2160);
  const half = spanOutput(state, 75);
  assert.equal(half.width, 2880);
  assert.equal(half.height, Math.round(output.height * 0.75));
});

test('detected monitor carries only parameters into the model', () => {
  const monitor = monitorFromDetected({
    id: 'dis-1',
    name: 'Studio Display',
    width: 3840,
    height: 2160,
    refresh: 60,
    diagonalInches: 31.55,
    ratio: { w: 16, h: 9 },
    orientation: 'landscape',
    primary: true
  }, 0);
  assert.equal(monitor.diagonal, 32);
  assert.equal(monitor.nativeWidth, 3840);
  assert.equal(monitor.primary, true);
  assert.equal(monitor.x, 0);
  assert.equal(monitorRect(monitor).x, 0);
});
