import {
  clamp,
  getBounds,
  imageWorldRect,
  monitorRect,
  overlapPairs,
  screenGeometry
} from './geometry.js';

const FONT = '"Segoe UI Variable Text", "Segoe UI", "Microsoft YaHei UI", "PingFang SC", sans-serif';
const MONO = '"Cascadia Mono", "SFMono-Regular", Consolas, monospace';

function resizeCanvas(canvas, cssWidth, cssHeight, dpr) {
  const width = Math.max(1, Math.round(cssWidth * dpr));
  const height = Math.max(1, Math.round(cssHeight * dpr));
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
}

export function stageSize(canvas) {
  const rect = canvas.getBoundingClientRect();
  return {
    width: Math.max(1, rect.width),
    height: Math.max(1, rect.height),
    dpr: clamp(window.devicePixelRatio || 1, 1, 2.5)
  };
}

function roundRect(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function visibleWorld(view, width, height, pad = 20) {
  return {
    x: (-view.x - pad) / view.scale,
    y: (-view.y - pad) / view.scale,
    w: (width + pad * 2) / view.scale,
    h: (height + pad * 2) / view.scale
  };
}

function drawGrid(ctx, view, width, height) {
  const targetPx = 22;
  const rawStep = targetPx / view.scale;
  const steps = [0.25, 0.5, 1, 2, 5, 10, 20, 50, 100, 200];
  const step = steps.find((value) => value >= rawStep) || 500;
  const area = visibleWorld(view, width, height, 0);
  const startX = Math.floor(area.x / step) * step;
  const startY = Math.floor(area.y / step) * step;
  const endX = area.x + area.w;
  const endY = area.y + area.h;
  const countX = Math.ceil((endX - startX) / step) + 1;
  const countY = Math.ceil((endY - startY) / step) + 1;
  if (countX * countY > 9000) return;
  ctx.fillStyle = 'rgba(238, 244, 230, 0.075)';
  const radius = 0.78 / view.scale;
  for (let ix = 0; ix < countX; ix += 1) {
    for (let iy = 0; iy < countY; iy += 1) {
      ctx.beginPath();
      ctx.arc(startX + ix * step, startY + iy * step, radius, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawBoundingBox(ctx, bounds, options) {
  if (!bounds) return;
  const { scale } = options;
  const invalidCoverage = options.invalidCoverage;
  ctx.save();
  ctx.fillStyle = invalidCoverage ? 'rgba(255, 180, 92, 0.028)' : 'rgba(255, 255, 255, 0.012)';
  ctx.fillRect(bounds.x, bounds.y, bounds.w, bounds.h);
  ctx.strokeStyle = invalidCoverage ? 'rgba(255, 180, 92, 0.45)' : 'rgba(201, 245, 107, 0.18)';
  ctx.lineWidth = 1 / scale;
  ctx.setLineDash([5 / scale, 5 / scale]);
  ctx.strokeRect(bounds.x, bounds.y, bounds.w, bounds.h);
  ctx.setLineDash([]);

  const arm = 7 / scale;
  ctx.strokeStyle = invalidCoverage ? 'rgba(255, 180, 92, 0.8)' : 'rgba(201, 245, 107, 0.6)';
  ctx.lineWidth = 1.3 / scale;
  const corners = [
    [bounds.x, bounds.y, 1, 1],
    [bounds.x + bounds.w, bounds.y, -1, 1],
    [bounds.x, bounds.y + bounds.h, 1, -1],
    [bounds.x + bounds.w, bounds.y + bounds.h, -1, -1]
  ];
  for (const [x, y, dx, dy] of corners) {
    ctx.beginPath();
    ctx.moveTo(x + dx * arm, y);
    ctx.lineTo(x, y);
    ctx.lineTo(x, y + dy * arm);
    ctx.stroke();
  }
  ctx.restore();
}

function fillScreensBackground(ctx, screens, color) {
  if (!screens.length) return;
  const bounds = getBounds(screens, { enabledOnly: true });
  if (!bounds) return;
  ctx.save();
  ctx.beginPath();
  for (const screen of screens) {
    const r = monitorRect(screen);
    ctx.rect(r.x, r.y, r.w, r.h);
  }
  ctx.clip();
  ctx.fillStyle = color || '#080a10';
  ctx.fillRect(bounds.x, bounds.y, bounds.w, bounds.h);
  ctx.restore();
}

function drawImageInScreens(ctx, state, screens, alpha = 1) {
  const img = state.image?.el;
  if (!img || !state.image?.scale || !screens.length) return;
  const image = state.image;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.beginPath();
  for (const screen of screens) {
    const r = monitorRect(screen);
    ctx.rect(r.x, r.y, r.w, r.h);
  }
  ctx.clip();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, image.x, image.y, image.width / image.scale, image.height / image.scale);
  ctx.restore();
}

function drawImageContext(ctx, state, alpha = 0.12) {
  const img = state.image?.el;
  if (!img || !state.image?.scale) return;
  const image = state.image;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'medium';
  ctx.drawImage(img, image.x, image.y, image.width / image.scale, image.height / image.scale);
  ctx.restore();
}

function drawScreenPlaceholder(ctx, screen, color, scale) {
  const r = monitorRect(screen);
  const gradient = ctx.createLinearGradient(r.x, r.y, r.x, r.y + r.h);
  gradient.addColorStop(0, 'rgba(30, 36, 43, 0.9)');
  gradient.addColorStop(1, 'rgba(13, 16, 20, 0.94)');
  ctx.save();
  ctx.beginPath();
  ctx.rect(r.x, r.y, r.w, r.h);
  ctx.clip();
  ctx.fillStyle = gradient;
  ctx.fillRect(r.x, r.y, r.w, r.h);

  ctx.globalAlpha = 0.13;
  ctx.strokeStyle = color;
  ctx.lineWidth = 1 / scale;
  const step = 0.6;
  for (let x = r.x - r.h; x < r.x + r.w + r.h; x += step) {
    ctx.beginPath();
    ctx.moveTo(x, r.y);
    ctx.lineTo(x - r.h, r.y + r.h);
    ctx.stroke();
  }
  ctx.restore();
}

function drawOverlapHatch(ctx, pairs, scale) {
  if (!pairs.length) return;
  ctx.save();
  for (const pair of pairs) {
    const { x, y, w, h } = pair.rect;
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();
    ctx.fillStyle = 'rgba(255, 180, 92, 0.09)';
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = 'rgba(255, 180, 92, 0.3)';
    ctx.lineWidth = 1 / scale;
    const step = 0.34;
    for (let i = x - h; i < x + w + h; i += step) {
      ctx.beginPath();
      ctx.moveTo(i, y);
      ctx.lineTo(i - h, y + h);
      ctx.stroke();
    }
    ctx.restore();
    ctx.strokeStyle = 'rgba(255, 180, 92, 0.75)';
    ctx.lineWidth = 1.2 / scale;
    ctx.strokeRect(x + 0.5 / scale, y + 0.5 / scale, Math.max(0, w - 1 / scale), Math.max(0, h - 1 / scale));
  }
  ctx.restore();
}

function drawScreenBorder(ctx, screen, scale, selected, color, hidden) {
  const r = monitorRect(screen);
  ctx.save();
  if (hidden) {
    ctx.globalAlpha = 0.4;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.26)';
    ctx.lineWidth = 1 / scale;
    ctx.setLineDash([4 / scale, 4 / scale]);
    ctx.strokeRect(r.x, r.y, r.w, r.h);
    ctx.restore();
    return;
  }

  if (selected) {
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.55)';
    ctx.lineWidth = 4 / scale;
    ctx.strokeRect(r.x, r.y, r.w, r.h);
    ctx.strokeStyle = color;
    ctx.lineWidth = 2 / scale;
    ctx.strokeRect(r.x, r.y, r.w, r.h);

    const arm = 10 / scale;
    const gap = 3 / scale;
    ctx.lineWidth = 1.6 / scale;
    ctx.lineCap = 'round';
    const corners = [
      [r.x, r.y, 1, 1],
      [r.x + r.w, r.y, -1, 1],
      [r.x, r.y + r.h, 1, -1],
      [r.x + r.w, r.y + r.h, -1, -1]
    ];
    for (const [x, y, dx, dy] of corners) {
      ctx.beginPath();
      ctx.moveTo(x + dx * (gap + arm), y + dy * gap);
      ctx.lineTo(x + dx * gap, y + dy * gap);
      ctx.lineTo(x + dx * gap, y + dy * (gap + arm));
      ctx.stroke();
    }
  } else {
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.24)';
    ctx.lineWidth = 1.1 / scale;
    ctx.strokeRect(r.x, r.y, r.w, r.h);
  }
  ctx.restore();
}

function drawLabel(ctx, screen, index, view, selected, color, hidden) {
  const r = monitorRect(screen);
  const x = r.x * view.scale + view.x;
  const y = r.y * view.scale + view.y;
  const w = r.w * view.scale;
  const h = r.h * view.scale;
  if (hidden) return;
  if (w < 66 || h < 34) return;

  const pad = 7;
  const maxText = Math.min(w - 54, 210);
  if (maxText < 46) return;

  ctx.save();
  ctx.setTransform(view.dpr || 1, 0, 0, view.dpr || 1, 0, 0);
  ctx.font = `600 10px ${FONT}`;
  const rawName = screen.name || `屏幕 ${index + 1}`;
  let name = rawName;
  if (ctx.measureText(name).width > maxText) {
    while (name.length > 2 && ctx.measureText(`${name}…`).width > maxText) name = name.slice(0, -1);
    name = `${name}…`;
  }
  const textW = ctx.measureText(name).width;
  const pillW = pad * 2 + 7 + 6 + textW;
  const pillH = 23;
  const px = x + 8;
  const py = y + 8;
  const fill = selected ? 'rgba(12, 17, 9, 0.9)' : 'rgba(8, 10, 12, 0.72)';
  const border = selected ? color : 'rgba(255, 255, 255, 0.13)';

  ctx.shadowColor = 'rgba(0,0,0,0.35)';
  ctx.shadowBlur = 8;
  roundRect(ctx, px, py, pillW, pillH, 6);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.lineWidth = selected ? 1.2 : 1;
  ctx.strokeStyle = border;
  ctx.stroke();

  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(px + pad + 2.5, py + pillH / 2, 2.6, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = selected ? '#eef7dc' : 'rgba(236, 240, 231, 0.82)';
  ctx.font = `600 10px ${FONT}`;
  ctx.textBaseline = 'middle';
  ctx.fillText(name, px + pad + 10, py + pillH / 2 + 0.5);

  if (w > 210 && h > 120) {
    const g = screenGeometry(screen);
    const detail = `${Math.round(screen.diagonal * 10) / 10}″ · ${screen.ratioW}:${screen.ratioH}${screen.orientation === 'portrait' ? ' 竖' : ''} · ${Math.round(g.widthCm)}×${Math.round(g.heightCm)} cm`;
    ctx.font = `500 9px ${MONO}`;
    const detailW = ctx.measureText(detail).width;
    if (detailW + 16 < w) {
      roundRect(ctx, px, py + pillH + 4, detailW + 12, 18, 5);
      ctx.fillStyle = 'rgba(8, 10, 12, 0.58)';
      ctx.fill();
      ctx.fillStyle = 'rgba(192, 199, 187, 0.72)';
      ctx.textBaseline = 'middle';
      ctx.fillText(detail, px + 6, py + pillH + 13.5);
    }
  }
  ctx.restore();
}

function drawGuides(ctx, guides, view, width, height) {
  if (!guides || !guides.length) return;
  ctx.save();
  ctx.strokeStyle = 'rgba(201, 245, 107, 0.55)';
  ctx.lineWidth = 1 / view.scale;
  ctx.setLineDash([4 / view.scale, 4 / view.scale]);
  const area = visibleWorld(view, width, height, 20);
  for (const guide of guides) {
    if (guide.axis === 'x') {
      ctx.beginPath();
      ctx.moveTo(guide.value, area.y);
      ctx.lineTo(guide.value, area.y + area.h);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.moveTo(area.x, guide.value);
      ctx.lineTo(area.x + area.w, guide.value);
      ctx.stroke();
    }
  }
  ctx.restore();
}

function drawCanvasLabel(ctx, bounds, view, invalidCoverage) {
  if (!bounds) return;
  const x = bounds.x * view.scale + view.x;
  const y = bounds.y * view.scale + view.y;
  ctx.save();
  ctx.setTransform(view.dpr || 1, 0, 0, view.dpr || 1, 0, 0);
  ctx.font = `500 9px ${MONO}`;
  const text = `${(bounds.w * 2.54).toFixed(1)} × ${(bounds.h * 2.54).toFixed(1)} cm`;
  const width = ctx.measureText(text).width + 14;
  if (width > 90) {
    roundRect(ctx, x, y - 21, width, 17, 4);
    ctx.fillStyle = invalidCoverage ? 'rgba(32, 22, 11, 0.88)' : 'rgba(10, 13, 10, 0.88)';
    ctx.fill();
    ctx.strokeStyle = invalidCoverage ? 'rgba(255,180,92,0.3)' : 'rgba(201,245,107,0.2)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = invalidCoverage ? 'rgba(255, 196, 124, 0.9)' : 'rgba(201, 245, 107, 0.72)';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x + 7, y - 12.5);
  }
  ctx.restore();
}

function drawEmptyCanvas(ctx, width, height) {
  // Intentionally quiet: the HTML empty-state banner does the talking.
  ctx.save();
  ctx.strokeStyle = 'rgba(201, 245, 107, 0.1)';
  ctx.setLineDash([5, 6]);
  ctx.strokeRect(width / 2 - 110, height / 2 - 55, 220, 110);
  ctx.restore();
}

export function drawStage(canvas, state, view, ui = {}) {
  const { width, height, dpr } = stageSize(canvas);
  resizeCanvas(canvas, width, height, dpr);
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);

  const stageView = { ...view, dpr };
  const screens = state.monitors;
  const enabled = screens.filter((m) => m.enabled !== false);
  const bounds = getBounds(enabled, { enabledOnly: true });
  const overlaps = overlapPairs(enabled);
  const { invalidCoverage = false, showContext = true, hideLabels = false, selectedId = null, guides = [] } = ui;

  ctx.save();
  ctx.translate(view.x, view.y);
  ctx.scale(view.scale, view.scale);
  if (!ui.noGrid) drawGrid(ctx, view, width, height);
  if (showContext && state.image) drawImageContext(ctx, state, 0.11);

  if (state.image) {
    fillScreensBackground(ctx, enabled, state.export.background);
    drawImageInScreens(ctx, state, enabled, 1);
  } else {
    for (const screen of screens) {
      drawScreenPlaceholder(ctx, screen, screen.color || '#c9f56b', view.scale);
    }
  }

  if (bounds) drawBoundingBox(ctx, bounds, { scale: view.scale, invalidCoverage });
  drawOverlapHatch(ctx, overlaps, view.scale);

  for (let i = 0; i < screens.length; i += 1) {
    const screen = screens[i];
    const selected = screen.id === selectedId;
    drawScreenBorder(ctx, screen, view.scale, selected, screen.color || '#c9f56b', screen.enabled === false);
  }

  drawGuides(ctx, guides, view, width, height);
  ctx.restore();

  if (!state.image && !screens.length) drawEmptyCanvas(ctx, width, height);

  if (!hideLabels) {
    for (let i = 0; i < screens.length; i += 1) {
      drawLabel(ctx, screens[i], i, { ...stageView, dpr }, screens[i].id === selectedId, screens[i].color || '#c9f56b', screens[i].enabled === false);
    }
    if (bounds && ui.showCanvasLabel !== false) drawCanvasLabel(ctx, bounds, { ...stageView, dpr }, invalidCoverage);
  }
}

export function drawPreview(canvas, state, options = {}) {
  const { width, height, dpr } = stageSize(canvas);
  resizeCanvas(canvas, width, height, dpr);
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = '#050607';
  ctx.fillRect(0, 0, width, height);

  const enabled = state.monitors.filter((m) => m.enabled !== false);
  const bounds = getBounds(enabled, { enabledOnly: true });
  if (!bounds) return;

  const marginX = Math.max(46, width * 0.06);
  const marginY = Math.max(44, height * 0.08);
  const scale = Math.min(
    (width - marginX * 2) / bounds.w,
    (height - marginY * 2) / bounds.h
  );
  const view = {
    scale: Math.max(0.1, scale),
    x: width / 2 - (bounds.x + bounds.w / 2) * scale,
    y: height / 2 - (bounds.y + bounds.h / 2) * scale,
    dpr
  };

  ctx.save();
  ctx.translate(view.x, view.y);
  ctx.scale(view.scale, view.scale);

  // Wallpaper context outside the screens is intentionally not shown here:
  // this is the "what the monitor actually sees" preview.
  if (state.image) {
    fillScreensBackground(ctx, enabled, state.export.background);
    drawImageInScreens(ctx, state, enabled, 1);
  } else {
    for (const screen of enabled) drawScreenPlaceholder(ctx, screen, screen.color || '#c9f56b', view.scale);
  }

  if (options.showBorders) {
    for (const screen of enabled) {
      const r = monitorRect(screen);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
      ctx.lineWidth = 1 / view.scale;
      ctx.strokeRect(r.x, r.y, r.w, r.h);
    }
  }
  ctx.restore();

  // Soft edge glow around the physical arrangement.
  const bx = bounds.x * view.scale + view.x;
  const by = bounds.y * view.scale + view.y;
  const bw = bounds.w * view.scale;
  const bh = bounds.h * view.scale;
  ctx.save();
  ctx.strokeStyle = 'rgba(201, 245, 107, 0.08)';
  ctx.lineWidth = 1;
  ctx.strokeRect(bx - 0.5, by - 0.5, bw + 1, bh + 1);
  ctx.restore();
}

export function drawMini(canvas, state) {
  const rect = canvas.getBoundingClientRect();
  const width = Math.max(180, rect.width || 280);
  const height = Math.max(110, rect.height || 158);
  const dpr = clamp(window.devicePixelRatio || 1, 1, 2);
  resizeCanvas(canvas, width, height, dpr);
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = '#07080a';
  ctx.fillRect(0, 0, width, height);

  const enabled = state.monitors.filter((m) => m.enabled !== false);
  const bounds = getBounds(enabled, { enabledOnly: true });
  if (!bounds) return;
  const scale = Math.min((width - 24) / bounds.w, (height - 24) / bounds.h);
  const view = {
    scale,
    x: width / 2 - (bounds.x + bounds.w / 2) * scale,
    y: height / 2 - (bounds.y + bounds.h / 2) * scale
  };

  ctx.save();
  ctx.translate(view.x, view.y);
  ctx.scale(view.scale, view.scale);
  if (state.image) {
    drawImageContext(ctx, state, 0.16);
    fillScreensBackground(ctx, enabled, state.export.background);
    drawImageInScreens(ctx, state, enabled, 1);
  }
  for (const screen of enabled) {
    const r = monitorRect(screen);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.lineWidth = 1 / scale;
    ctx.strokeRect(r.x, r.y, r.w, r.h);
  }
  ctx.restore();
}

export function screenAtPoint(state, world, view) {
  const screens = state.monitors;
  for (let i = screens.length - 1; i >= 0; i -= 1) {
    const screen = screens[i];
    const r = monitorRect(screen);
    if (world.x >= r.x && world.x <= r.x + r.w && world.y >= r.y && world.y <= r.y + r.h) {
      return screen;
    }
  }
  return null;
}

export function hitScreen(state, screenX, screenY, view) {
  const world = { x: (screenX - view.x) / view.scale, y: (screenY - view.y) / view.scale };
  return screenAtPoint(state, world, view);
}
