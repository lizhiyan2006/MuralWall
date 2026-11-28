export const CM_PER_INCH = 2.54;
export const MIN_QUALITY = 75;
export const MAX_QUALITY = 100;
export const MAX_EXPORT_DIM = 16384;
export const MAX_EXPORT_PIXELS = 150_000_000;

export const MONITOR_COLORS = ['#c9f56b', '#77a9ff', '#ff9d64', '#e68bff', '#5eead4', '#ffd166', '#ff7d9c', '#a3e635'];

export const DIAGONAL_PRESETS = [24, 24.5, 27, 32, 34, 21.5, 16, 17.3, 13.3, 15.6, 38, 42, 40, 43, 49, 28, 14];

export const RATIO_PRESETS = [
  { w: 16, h: 9, label: '16:9' },
  { w: 16, h: 10, label: '16:10' },
  { w: 21, h: 9, label: '21:9' },
  { w: 32, h: 9, label: '32:9' },
  { w: 4, h: 3, label: '4:3' },
  { w: 3, h: 2, label: '3:2' }
];

export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export function cmToInch(cm) {
  return Number(cm) / CM_PER_INCH;
}

export function inchToCm(inch) {
  return Number(inch) * CM_PER_INCH;
}

export function screenGeometry(monitor) {
  const diagonal = Number(monitor.diagonal) || 27;
  const ratioW = Number(monitor.ratioW) || 16;
  const ratioH = Number(monitor.ratioH) || 9;
  const portrait = monitor.orientation === 'portrait';
  const ratio = portrait ? ratioH / ratioW : ratioW / ratioH;
  const width = (diagonal * ratio) / Math.sqrt(ratio * ratio + 1);
  const height = diagonal / Math.sqrt(ratio * ratio + 1);
  return {
    ratio,
    width,
    height,
    widthCm: inchToCm(width),
    heightCm: inchToCm(height),
    diagonal
  };
}

export function monitorRect(monitor) {
  const g = screenGeometry(monitor);
  return { x: Number(monitor.x) || 0, y: Number(monitor.y) || 0, w: g.width, h: g.height };
}

export function getBounds(monitors, { enabledOnly = false } = {}) {
  const rects = monitors
    .filter((m) => !enabledOnly || m.enabled !== false)
    .map(monitorRect);
  if (!rects.length) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const r of rects) {
    minX = Math.min(minX, r.x);
    minY = Math.min(minY, r.y);
    maxX = Math.max(maxX, r.x + r.w);
    maxY = Math.max(maxY, r.y + r.h);
  }
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
}

export function rectsOverlap(a, b, epsilon = 0.005) {
  return (
    a.x + a.w > b.x + epsilon &&
    b.x + b.w > a.x + epsilon &&
    a.y + a.h > b.y + epsilon &&
    b.y + b.h > a.y + epsilon
  );
}

export function intersectionRect(a, b) {
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  const right = Math.min(a.x + a.w, b.x + b.w);
  const bottom = Math.min(a.y + a.h, b.y + b.h);
  if (right <= x || bottom <= y) return null;
  return { x, y, w: right - x, h: bottom - y };
}

export function overlapPairs(monitors) {
  const enabled = monitors.filter((m) => m.enabled !== false);
  const pairs = [];
  for (let i = 0; i < enabled.length; i += 1) {
    for (let j = i + 1; j < enabled.length; j += 1) {
      const a = monitorRect(enabled[i]);
      const b = monitorRect(enabled[j]);
      const hit = intersectionRect(a, b);
      if (hit) pairs.push({ a: enabled[i], b: enabled[j], rect: hit });
    }
  }
  return pairs;
}

export function snapDiagonal(value) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric) || numeric <= 0) return 27;
  let best = DIAGONAL_PRESETS[0];
  let bestDiff = Infinity;
  for (const preset of DIAGONAL_PRESETS) {
    const diff = Math.abs(preset - numeric);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = preset;
    }
  }
  if (bestDiff <= 1.1) return best;
  return Math.round(numeric * 10) / 10;
}

export function reduceRatio(w, h) {
  let a = Math.max(1, Math.round(Math.abs(w)));
  let b = Math.max(1, Math.round(Math.abs(h)));
  const gcd = (x, y) => (y === 0 ? x : gcd(y, x % y));
  const d = gcd(a, b);
  return { w: a / d, h: b / d };
}

export function niceRatio(width, height) {
  if (!width || !height) return { w: 16, h: 9 };
  const long = Math.max(width, height);
  const short = Math.min(width, height);
  const value = long / short;
  let best = null;
  let diff = Infinity;
  for (const preset of RATIO_PRESETS) {
    const d = Math.abs(preset.w / preset.h - value);
    if (d < diff) {
      diff = d;
      best = preset;
    }
  }
  if (best && diff <= 0.01) return { w: best.w, h: best.h };
  return reduceRatio(long, short);
}

export function imageWorldRect(image) {
  if (!image || !image.width || !image.height || !image.scale) return null;
  return {
    x: image.x,
    y: image.y,
    w: image.width / image.scale,
    h: image.height / image.scale
  };
}

export function coverageOfBounds(image, bounds) {
  const rect = imageWorldRect(image);
  if (!rect || !bounds) return 0;
  const hit = intersectionRect(rect, bounds);
  if (!hit) return 0;
  return clamp((hit.w * hit.h) / (bounds.w * bounds.h), 0, 1);
}

export function coverScale(image, bounds) {
  if (!image || !bounds || !bounds.w || !bounds.h) return 1;
  return Math.min(image.width / bounds.w, image.height / bounds.h);
}

export function containScale(image, bounds) {
  if (!image || !bounds || !bounds.w || !bounds.h) return 1;
  return Math.max(image.width / bounds.w, image.height / bounds.h);
}

export function coverPosition(image, bounds, scale) {
  return {
    scale,
    x: bounds.x + (bounds.w - image.width / scale) / 2,
    y: bounds.y + (bounds.h - image.height / scale) / 2
  };
}

export function outputDensity(state, quality = 100) {
  if (!state.image || !state.image.scale) return 0;
  return state.image.scale * (quality / 100);
}

export function spanOutput(state, quality = 100) {
  const bounds = getBounds(state.monitors, { enabledOnly: true });
  if (!bounds || !state.image) return null;
  const density = outputDensity(state, quality);
  return {
    width: Math.max(1, Math.round(bounds.w * density)),
    height: Math.max(1, Math.round(bounds.h * density)),
    density,
    bounds
  };
}

export function screenOutput(state, monitor, quality = 100) {
  if (!state.image) return null;
  const rect = monitorRect(monitor);
  const density = outputDensity(state, quality);
  return {
    width: Math.max(1, Math.round(rect.w * density)),
    height: Math.max(1, Math.round(rect.h * density)),
    density,
    rect
  };
}

export function formatNumber(value, digits = 1) {
  if (!Number.isFinite(Number(value))) return '—';
  const rounded = Math.round(Number(value) * 10 ** digits) / 10 ** digits;
  return String(rounded).replace(/\.0+$/, '').replace(/(\.\d*?)0+$/, '$1');
}

export function formatCmFromInch(value, digits = 1) {
  return `${formatNumber(inchToCm(value), digits)} cm`;
}

export function formatInch(value, digits = 2) {
  return `${formatNumber(value, digits)}″`;
}

export function formatDimensions(w, h, digits = 1) {
  return `${formatNumber(w, digits)} × ${formatNumber(h, digits)}`;
}

export function formatPixels(w, h) {
  return `${Math.round(w).toLocaleString('en-US')} × ${Math.round(h).toLocaleString('en-US')}`;
}

export function formatMegapixels(w, h) {
  const mp = (w * h) / 1_000_000;
  return `${mp >= 100 ? mp.toFixed(0) : mp.toFixed(1)} MP`;
}

export function outputGuard(width, height) {
  if (width > MAX_EXPORT_DIM || height > MAX_EXPORT_DIM) {
    return `输出边长 ${width}×${height}px 超出浏览器上限（${MAX_EXPORT_DIM}px），请降低质量或缩小画布。`;
  }
  if (width * height > MAX_EXPORT_PIXELS) {
    return `输出约 ${formatMegapixels(width, height)}，超出本机安全范围。请降低质量或缩小画布。`;
  }
  return null;
}

export function sanitizeFilename(value, fallback = 'mural') {
  const cleaned = String(value || '')
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^[-.]+|[-.]+$/g, '')
    .slice(0, 48);
  return cleaned || fallback;
}

export function fileNameForMonitor(monitor, index, extension) {
  const safe = sanitizeFilename(monitor.name || `display-${index + 1}`, `display-${index + 1}`);
  return `${String(index + 1).padStart(2, '0')}-${safe}.${extension}`;
}

export function uid(prefix = 'm') {
  const random = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${Date.now().toString(36)}-${random}`;
}

export function nextColor(monitors) {
  return MONITOR_COLORS[monitors.length % MONITOR_COLORS.length];
}

export function createMonitor(config = {}) {
  return {
    id: config.id || uid('screen'),
    name: config.name || '新屏幕',
    diagonal: Number(config.diagonal) || 27,
    ratioW: Number(config.ratioW) || 16,
    ratioH: Number(config.ratioH) || 9,
    orientation: config.orientation === 'portrait' ? 'portrait' : 'landscape',
    x: Number(config.x) || 0,
    y: Number(config.y) || 0,
    enabled: config.enabled !== false,
    color: config.color || '#c9f56b',
    primary: !!config.primary,
    detectedId: config.detectedId || null,
    detectedDiagonal: config.detectedDiagonal ?? null,
    nativeWidth: Number(config.nativeWidth) || null,
    nativeHeight: Number(config.nativeHeight) || null,
    refresh: Number(config.refresh) || null,
    source: config.source || 'manual',
    physicalWidthCm: config.physicalWidthCm || null,
    physicalHeightCm: config.physicalHeightCm || null
  };
}

export function monitorFromDetected(detected, index, x = 0, y = 0) {
  const diagonalRaw = Number(detected.diagonalInches) || null;
  const diagonal = diagonalRaw ? snapDiagonal(diagonalRaw) : 27;
  const ratio = detected.ratio || { w: 16, h: 9 };
  return createMonitor({
    name: detected.name || `显示器 ${index + 1}`,
    diagonal,
    ratioW: ratio.w,
    ratioH: ratio.h,
    orientation: detected.orientation === 'portrait' ? 'portrait' : 'landscape',
    x,
    y,
    color: MONITOR_COLORS[index % MONITOR_COLORS.length],
    primary: !!detected.primary,
    detectedId: detected.id || null,
    detectedDiagonal: diagonalRaw,
    nativeWidth: detected.width,
    nativeHeight: detected.height,
    refresh: detected.refresh,
    source: 'detected',
    physicalWidthCm: detected.physicalWidthCm,
    physicalHeightCm: detected.physicalHeightCm
  });
}

export function autoLayoutMonitors(monitors, { gap = 2.4, startX = 0 } = {}) {
  if (!monitors.length) return monitors;
  const sizes = monitors.map((m) => screenGeometry(m));
  const maxHeight = Math.max(...sizes.map((s) => s.height));
  let cursor = startX;
  return monitors.map((m, i) => {
    const size = sizes[i];
    const next = {
      ...m,
      x: cursor,
      y: (maxHeight - size.height) / 2
    };
    cursor += size.width + gap;
    return next;
  });
}

export function placeNewMonitor(monitors, monitor) {
  const bounds = getBounds(monitors, { enabledOnly: true });
  if (!bounds) {
    return { ...monitor, x: 0, y: 0 };
  }
  const g = screenGeometry(monitor);
  return {
    ...monitor,
    x: bounds.x + bounds.w + 2.4,
    y: bounds.y + (bounds.h - g.height) / 2
  };
}

export function findSnap(rect, others, threshold) {
  const targetsX = [];
  const targetsY = [];
  for (const other of others) {
    const r = monitorRect(other);
    targetsX.push(
      { value: r.x, kind: 'left' },
      { value: r.x + r.w / 2, kind: 'center' },
      { value: r.x + r.w, kind: 'right' }
    );
    targetsY.push(
      { value: r.y, kind: 'top' },
      { value: r.y + r.h / 2, kind: 'middle' },
      { value: r.y + r.h, kind: 'bottom' }
    );
  }
  const ownX = [
    { offset: 0, value: rect.x },
    { offset: rect.w / 2, value: rect.x + rect.w / 2 },
    { offset: rect.w, value: rect.x + rect.w }
  ];
  const ownY = [
    { offset: 0, value: rect.y },
    { offset: rect.h / 2, value: rect.y + rect.h / 2 },
    { offset: rect.h, value: rect.y + rect.h }
  ];

  let bestX = null;
  for (const own of ownX) {
    for (const target of targetsX) {
      const diff = target.value - own.value;
      if (Math.abs(diff) <= threshold && (!bestX || Math.abs(diff) < Math.abs(bestX.diff))) {
        bestX = { diff, world: target.value, offset: own.offset };
      }
    }
  }
  let bestY = null;
  for (const own of ownY) {
    for (const target of targetsY) {
      const diff = target.value - own.value;
      if (Math.abs(diff) <= threshold && (!bestY || Math.abs(diff) < Math.abs(bestY.diff))) {
        bestY = { diff, world: target.value, offset: own.offset };
      }
    }
  }
  return { dx: bestX ? bestX.diff : 0, dy: bestY ? bestY.diff : 0, x: bestX, y: bestY };
}

export function fitTransform(bounds, width, height, margin = 64) {
  if (!bounds) {
    return { scale: 18, x: width / 2, y: height / 2 };
  }
  const usableW = Math.max(80, width - margin * 2);
  const usableH = Math.max(80, height - margin * 2);
  const scale = clamp(Math.min(usableW / bounds.w, usableH / bounds.h), 0.4, 110);
  return {
    scale,
    x: width / 2 - (bounds.x + bounds.w / 2) * scale,
    y: height / 2 - (bounds.y + bounds.h / 2) * scale
  };
}

export function screenLocalPoint(view, screenX, screenY) {
  return {
    x: (screenX - view.x) / view.scale,
    y: (screenY - view.y) / view.scale
  };
}

export function formatPercent(value) {
  return `${Math.round(value)}%`;
}
