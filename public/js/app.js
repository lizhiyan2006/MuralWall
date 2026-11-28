import {
  CM_PER_INCH,
  DIAGONAL_PRESETS,
  MONITOR_COLORS,
  RATIO_PRESETS,
  autoLayoutMonitors,
  clamp,
  cmToInch,
  containScale,
  coverageOfBounds,
  coverPosition,
  coverScale,
  createMonitor,
  findSnap,
  fitTransform,
  formatDimensions,
  formatMegapixels,
  formatNumber,
  formatPixels,
  getBounds,
  monitorFromDetected,
  monitorRect,
  nextColor,
  overlapPairs,
  placeNewMonitor,
  screenGeometry,
  screenOutput,
  snapDiagonal,
  spanOutput,
  uid
} from './geometry.js';
import { drawMini, drawPreview, drawStage, hitScreen, stageSize } from './renderer.js';
import { buildExport } from './exporter.js';
import { downloadBlob } from './zip.js';
import { generateSampleWallpaper } from './sample.js';

const STORAGE_KEY = 'mural.project.v2';
const DB_NAME = 'mural-assets';
const DB_STORE = 'assets';
const DEMO = new URLSearchParams(location.search).has('demo');
const STATIC_MODE = document.querySelector('meta[name="mural-runtime"]')?.content === 'static';
const STATIC_MESSAGE = 'GitHub Pages 是纯静态托管，无法运行读取本机屏幕的本地服务。请手动添加屏幕，或在本机通过 npm start 使用自动读取。';

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

const icon = (name, cls = '') => `<svg class="icon ${cls}"><use href="#i-${name}"/></svg>`;
const escapeHTML = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;'
})[char]);

const dom = {
  saveState: null,
  detectBtn: null,
  importBtn: null,
  exportBtn: null,
  addScreenBtn: null,
  addScreenWide: null,
  screenList: null,
  screenCount: null,
  statCanvas: null,
  statOutput: null,
  statQuality: null,
  stage: null,
  canvas: null,
  stageBounds: null,
  contextBtn: null,
  previewBtn: null,
  emptyBanner: null,
  stageHint: null,
  zoomOutBtn: null,
  zoomLabel: null,
  zoomInBtn: null,
  fitBtn: null,
  dragTip: null,
  dropOverlay: null,
  panelBody: null,
  detectModal: null,
  detectBody: null,
  detectStatus: null,
  detectRefreshBtn: null,
  detectImportBtn: null,
  exportModal: null,
  qualityRange: null,
  qualityValue: null,
  qualityHint: null,
  filenamePrefix: null,
  exportMiniCanvas: null,
  summaryCanvas: null,
  summaryCount: null,
  summaryPixels: null,
  summaryQuality: null,
  summaryTitle: null,
  summaryNote: null,
  exportConfirmBtn: null,
  exportProgress: null,
  progressBar: null,
  progressText: null,
  exportStatus: null,
  previewOverlay: null,
  previewCanvas: null,
  previewMeta: null,
  previewQuality: null,
  previewBorderBtn: null,
  fileInput: null,
  toasts: null
};

const state = {
  monitors: [],
  selectedId: null,
  image: null,
  export: {
    quality: 100,
    format: 'png',
    scope: 'span',
    prefix: 'mural',
    background: '#080a10'
  },
  ui: {
    mode: 'layout',
    showContext: true,
    tab: 'screen'
  }
};

const view = {
  scale: 20,
  x: 0,
  y: 0,
  userAdjusted: false
};

const runtime = {
  drag: null,
  guides: [],
  spaceDown: false,
  pointer: null,
  hoverId: null,
  inspectorScreenId: null,
  detect: { loading: false, monitors: [], selected: new Set(), error: null },
  exporting: false,
  sampleBusy: false,
  saveTimer: null,
  canvasRaf: null,
  lastSaveState: 'saved',
  dbPromise: null
};

/* ------------------------------------------------------------------ */
/* Utilities                                                          */
/* ------------------------------------------------------------------ */

function toast(message, options = {}) {
  const { type = 'ok', title = '', duration = 3800, action = null } = options;
  const node = document.createElement('div');
  node.className = `toast ${type}`;
  const iconName = type === 'warn' ? 'alert' : type === 'error' ? 'alert' : 'check';
  node.innerHTML = `
    ${icon(iconName)}
    <div class="toast-body">
      ${title ? `<strong>${escapeHTML(title)}</strong>` : ''}
      <span>${escapeHTML(message)}</span>
      ${action ? `<button class="toast-action" type="button">${escapeHTML(action.label)}</button>` : ''}
    </div>
  `;
  if (action) {
    $('.toast-action', node).addEventListener('click', () => {
      action.onClick();
      dismiss();
    });
  }
  dom.toasts.appendChild(node);
  let timeout = null;
  const dismiss = () => {
    if (!node.isConnected) return;
    window.clearTimeout(timeout);
    node.classList.add('out');
    window.setTimeout(() => node.remove(), 200);
  };
  timeout = window.setTimeout(dismiss, duration);
  node.addEventListener('mouseenter', () => window.clearTimeout(timeout));
  node.addEventListener('mouseleave', () => { timeout = window.setTimeout(dismiss, 1600); });
  return dismiss;
}

function setSaveState(kind) {
  if (!dom.saveState) return;
  runtime.lastSaveState = kind;
  dom.saveState.classList.toggle('saving', kind === 'saving');
  dom.saveState.classList.toggle('error', kind === 'error');
  if (kind === 'saving') dom.saveState.innerHTML = '<i></i> 正在保存…';
  else if (kind === 'error') dom.saveState.innerHTML = '<i></i> 保存失败';
  else dom.saveState.innerHTML = '<i></i> 本地已保存';
}

function selectedMonitor() {
  return state.monitors.find((monitor) => monitor.id === state.selectedId) || null;
}

function enabledMonitors() {
  return state.monitors.filter((monitor) => monitor.enabled !== false);
}

function selectScreen(id, { switchTab = true } = {}) {
  if (!id || !state.monitors.some((monitor) => monitor.id === id)) return;
  state.selectedId = id;
  if (switchTab) state.ui.tab = 'screen';
  runtime.inspectorScreenId = null;
  renderTabs();
  renderScreenList();
  renderInspector({ force: true });
  scheduleCanvas();
  scheduleSave();
}

function nextScreenName() {
  let index = state.monitors.length + 1;
  const names = new Set(state.monitors.map((monitor) => monitor.name));
  while (names.has(`屏幕 ${index}`)) index += 1;
  return `屏幕 ${index}`;
}

function monitorShapeStyle(monitor, maxW = 30, maxH = 24) {
  const g = screenGeometry(monitor);
  const ratio = g.width / g.height;
  let width;
  let height;
  if (ratio >= 1) {
    width = maxW;
    height = maxW / ratio;
    if (height > maxH) {
      height = maxH;
      width = maxH * ratio;
    }
  } else {
    height = maxH;
    width = maxH * ratio;
    if (width > maxW) {
      width = maxW;
      height = maxW / ratio;
    }
  }
  return `width:${Math.max(5, width).toFixed(1)}px;height:${Math.max(4, height).toFixed(1)}px`;
}

function outputSummary() {
  const bounds = getBounds(enabledMonitors(), { enabledOnly: true });
  const span = state.image && bounds ? spanOutput(state, state.export.quality) : null;
  return { bounds, span };
}

function qualityLabel(quality) {
  if (quality >= 100) return '原图裁切';
  if (quality <= 75) return '轻量';
  return `${quality}%`;
}

/* ------------------------------------------------------------------ */
/* Persistence                                                        */
/* ------------------------------------------------------------------ */

function normalizeMonitor(raw, index) {
  const monitor = createMonitor({
    ...raw,
    color: raw?.color || MONITOR_COLORS[index % MONITOR_COLORS.length],
    id: raw?.id || uid('screen')
  });
  monitor.diagonal = clamp(Number(monitor.diagonal) || 27, 5, 120);
  monitor.ratioW = clamp(Number(monitor.ratioW) || 16, 0.1, 200);
  monitor.ratioH = clamp(Number(monitor.ratioH) || 9, 0.1, 200);
  monitor.x = Number(monitor.x) || 0;
  monitor.y = Number(monitor.y) || 0;
  monitor.name = String(monitor.name || `屏幕 ${index + 1}`).slice(0, 40);
  return monitor;
}

function loadProject() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.monitors)) return null;
    state.monitors = parsed.monitors.map(normalizeMonitor);
    state.selectedId = state.monitors.some((monitor) => monitor.id === parsed.selectedId)
      ? parsed.selectedId
      : state.monitors[0]?.id || null;
    state.export = {
      ...state.export,
      ...(parsed.export || {}),
      quality: clamp(Number(parsed.export?.quality) || 100, 75, 100),
      format: ['png', 'jpeg', 'webp'].includes(parsed.export?.format) ? parsed.export.format : 'png',
      scope: ['span', 'screens', 'both'].includes(parsed.export?.scope) ? parsed.export.scope : 'span',
      prefix: String(parsed.export?.prefix || 'mural').slice(0, 40),
      background: /^#[0-9a-f]{6}$/i.test(parsed.export?.background || '') ? parsed.export.background : '#080a10'
    };
    state.ui.mode = parsed.ui?.mode === 'compose' ? 'compose' : 'layout';
    state.ui.showContext = parsed.ui?.showContext !== false;
    state.ui.tab = parsed.ui?.tab === 'image' ? 'image' : 'screen';
    return {
      imageMeta: parsed.image && parsed.image.name ? parsed.image : null
    };
  } catch (error) {
    console.warn('Could not load project', error);
    return null;
  }
}

function openDb() {
  if (runtime.dbPromise) return runtime.dbPromise;
  runtime.dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(DB_STORE)) {
        request.result.createObjectStore(DB_STORE);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('IndexedDB unavailable'));
  });
  return runtime.dbPromise;
}

async function dbPutImage(record) {
  try {
    const db = await openDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(DB_STORE, 'readwrite');
      tx.objectStore(DB_STORE).put(record, 'source');
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
  } catch (error) {
    console.warn('Could not store source image', error);
  }
}

async function dbGetImage() {
  try {
    const db = await openDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(DB_STORE, 'readonly');
      const request = tx.objectStore(DB_STORE).get('source');
      request.onsuccess = () => resolve(request.result || null);
      request.onerror = () => reject(request.error);
    });
  } catch {
    return null;
  }
}

async function dbDeleteImage() {
  try {
    const db = await openDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(DB_STORE, 'readwrite');
      tx.objectStore(DB_STORE).delete('source');
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Best effort.
  }
}

function scheduleSave() {
  setSaveState('saving');
  window.clearTimeout(runtime.saveTimer);
  runtime.saveTimer = window.setTimeout(saveProjectNow, 260);
}

function saveProjectNow() {
  try {
    const payload = {
      version: 2,
      monitors: state.monitors,
      selectedId: state.selectedId,
      image: state.image
        ? {
            name: state.image.name,
            type: state.image.type,
            width: state.image.width,
            height: state.image.height,
            scale: state.image.scale,
            x: state.image.x,
            y: state.image.y
          }
        : null,
      export: state.export,
      ui: state.ui
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    setSaveState('saved');
  } catch (error) {
    console.warn('Could not save project', error);
    setSaveState('error');
  }
}

/* ------------------------------------------------------------------ */
/* Image handling                                                     */
/* ------------------------------------------------------------------ */

function decodeImage(url) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.decoding = 'async';
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('无法解码这张图片'));
    image.src = url;
    if (image.decode) {
      image.decode().then(() => resolve(image)).catch(() => {});
    }
  });
}

async function applyImage(blob, name, type, meta = null) {
  const url = URL.createObjectURL(blob);
  let image;
  try {
    image = await decodeImage(url);
  } catch (error) {
    URL.revokeObjectURL(url);
    throw error;
  }

  if (state.image?.url) URL.revokeObjectURL(state.image.url);
  const bounds = getBounds(enabledMonitors(), { enabledOnly: true });
  const next = {
    el: image,
    url,
    blob,
    name: String(name || 'wallpaper').slice(0, 120),
    type: type || blob.type || 'image/png',
    width: image.naturalWidth || image.width,
    height: image.naturalHeight || image.height,
    scale: 1,
    x: 0,
    y: 0
  };

  if (meta && Number(meta.scale) > 0) {
    next.scale = Number(meta.scale);
    next.x = Number(meta.x) || 0;
    next.y = Number(meta.y) || 0;
  } else if (bounds) {
    const scale = coverScale(next, bounds);
    const position = coverPosition(next, bounds, scale);
    next.scale = position.scale;
    next.x = position.x;
    next.y = position.y;
  } else {
    next.scale = 96;
    next.x = 0;
    next.y = 0;
  }

  state.image = next;
  await dbPutImage({ id: 'source', blob, name: next.name, type: next.type, savedAt: Date.now() });
  renderAll({ forceInspector: state.ui.tab === 'image' });
  scheduleSave();
}

async function importFile(file) {
  if (!file) return;
  if (!file.type.startsWith('image/')) {
    toast('请选择 PNG、JPEG、WebP 或 AVIF 图片。', { type: 'warn' });
    return;
  }
  if (file.size > 120 * 1024 * 1024) {
    toast('图片超过 120 MB，浏览器可能无法流畅处理。', { type: 'warn', duration: 5000 });
  }
  if (!state.monitors.length) {
    addScreen({ quiet: true });
  }
  try {
    await applyImage(file, file.name, file.type);
    toast(`已导入 ${file.name}`, { title: '壁纸就位' });
  } catch (error) {
    toast(error.message || '图片导入失败', { type: 'error' });
  }
}

async function loadSample() {
  if (runtime.sampleBusy) return;
  runtime.sampleBusy = true;
  const buttons = $$('#demoBtn');
  buttons.forEach((button) => { button.disabled = true; });
  const dismiss = toast('正在生成一张 3200 × 1800 的示例壁纸…', { type: 'ok', title: '生成示例', duration: 12000 });
  try {
    if (!state.monitors.length) {
      addScreen({ quiet: true });
      await new Promise((resolve) => requestAnimationFrame(resolve));
    }
    const blob = await generateSampleWallpaper();
    await applyImage(blob, '暮色沙丘.jpg', 'image/jpeg');
    dismiss();
    toast('已载入示例壁纸，可以直接拖动屏幕或重新构图。', { title: '示例就绪' });
  } catch (error) {
    dismiss();
    toast(error.message || '示例生成失败', { type: 'error' });
  } finally {
    runtime.sampleBusy = false;
    buttons.forEach((button) => { button.disabled = false; });
  }
}

async function removeImage() {
  if (!state.image) return;
  if (state.image.url) URL.revokeObjectURL(state.image.url);
  state.image = null;
  state.ui.mode = 'layout';
  await dbDeleteImage();
  renderAll({ forceInspector: true });
  updateModeUI();
  scheduleSave();
  toast('壁纸已移除。', { type: 'warn' });
}

/* ------------------------------------------------------------------ */
/* Display detection                                                  */
/* ------------------------------------------------------------------ */

async function fetchDisplays() {
  if (STATIC_MODE) throw new Error(STATIC_MESSAGE);
  const apiUrl = new URL('./api/displays', document.baseURI);
  apiUrl.searchParams.set('refresh', '1');
  const response = await fetch(apiUrl, { cache: 'no-store' });
  let data;
  try {
    data = await response.json();
  } catch {
    throw new Error('本机显示服务返回了无法解析的数据。');
  }
  if (!response.ok || !data.ok) {
    throw new Error(data?.error || '无法读取本机屏幕。');
  }
  return data;
}

function renderDetectBody() {
  const { loading, error, monitors, selected } = runtime.detect;
  dom.detectImportBtn.disabled = loading || !!error || selected.size === 0;
  dom.detectImportBtn.textContent = selected.size ? `导入所选屏幕 (${selected.size})` : '导入所选屏幕';

  if (loading) {
    dom.detectStatus.textContent = '正在读取 EDID 与当前分辨率…';
    dom.detectBody.innerHTML = `
      <div class="detect-loading"><span class="spinner"></span> 正在读取本机显示器参数…</div>
    `;
    return;
  }

  if (error) {
    dom.detectStatus.textContent = STATIC_MODE ? '静态托管模式 · 手动添加' : '读取失败';
    dom.detectBody.innerHTML = `
      <div class="detect-empty">
        ${icon('alert')}
        <div>${escapeHTML(error)}</div>
        <div style="color:var(--muted-2);margin-top:6px">你仍然可以使用尺寸、比例、摆位、预览与导出等全部静态功能。</div>
        <button class="btn btn-primary btn-sm" type="button" data-detect-add style="margin-top:12px">手动添加屏幕</button>
      </div>
    `;
    return;
  }

  if (!monitors.length) {
    dom.detectStatus.textContent = '没有检测到已启用的显示器。';
    dom.detectBody.innerHTML = `
      <div class="detect-empty">${icon('monitor')}<div>没有找到当前连接的屏幕。<br>你可以手动添加屏幕并设置尺寸。</div></div>
    `;
    return;
  }

  dom.detectStatus.textContent = `找到 ${monitors.length} 台已连接屏幕 · 仅读取参数，不读取排列位置`;
  dom.detectBody.innerHTML = `
    <div class="detect-list">
      ${monitors.map((monitor) => {
        const checked = selected.has(monitor.id);
        const existing = state.monitors.find((item) => item.detectedId === monitor.id);
        const ratio = monitor.ratio || { w: 16, h: 9 };
        const shape = monitorShapeStyle({
          diagonal: monitor.diagonalInches || 27,
          ratioW: ratio.w,
          ratioH: ratio.h,
          orientation: monitor.orientation
        });
        return `
          <button class="detect-item ${checked ? 'is-checked' : ''}" type="button" data-detect-id="${escapeHTML(monitor.id)}">
            <span class="detect-check">${icon('check')}</span>
            <span class="screen-shape-wrap"><span class="screen-shape" style="${shape};--card-color:#c9f56b"></span></span>
            <span class="detect-copy">
              <strong>${escapeHTML(monitor.name || '未命名显示器')}
                ${monitor.primary ? '<span class="primary-tag">主屏</span>' : ''}
                ${existing ? '<span class="primary-tag" style="color:#77a9ff;border-color:rgba(119,169,255,.25);background:rgba(119,169,255,.08)">已添加</span>' : ''}
              </strong>
              <span>${monitor.width} × ${monitor.height} · ${monitor.refresh || '—'} Hz · ${monitor.manufacturer || '—'} ${monitor.model || ''}</span>
            </span>
            <span class="detect-size">
              <strong>${monitor.diagonalInches ? `≈${formatNumber(monitor.diagonalInches, 1)}″` : '—'}</strong>
              <span>${ratio.w}:${ratio.h}${monitor.orientation === 'portrait' ? ' 竖屏' : ''}</span>
            </span>
          </button>
        `;
      }).join('')}
    </div>
  `;
  $$('[data-detect-id]', dom.detectBody).forEach((item) => {
    item.addEventListener('click', () => {
      const id = item.dataset.detectId;
      if (selected.has(id)) selected.delete(id);
      else selected.add(id);
      item.classList.toggle('is-checked', selected.has(id));
      dom.detectImportBtn.disabled = selected.size === 0;
      dom.detectImportBtn.textContent = selected.size ? `导入所选屏幕 (${selected.size})` : '导入所选屏幕';
    });
  });
}

async function refreshDetect() {
  if (STATIC_MODE) {
    runtime.detect.loading = false;
    runtime.detect.error = STATIC_MESSAGE;
    runtime.detect.monitors = [];
    runtime.detect.selected = new Set();
    renderDetectBody();
    return;
  }
  dom.detectRefreshBtn.disabled = false;
  runtime.detect.loading = true;
  runtime.detect.error = null;
  renderDetectBody();
  try {
    const data = await fetchDisplays();
    runtime.detect.monitors = data.monitors || [];
    runtime.detect.selected = new Set(runtime.detect.monitors.map((monitor) => monitor.id));
    runtime.detect.error = null;
  } catch (error) {
    runtime.detect.error = error.message || '无法读取屏幕。';
    runtime.detect.monitors = [];
    runtime.detect.selected = new Set();
  } finally {
    runtime.detect.loading = false;
    renderDetectBody();
    if (!runtime.detect.error && !runtime.detect.monitors.length) {
      dom.detectStatus.textContent = '没有检测到屏幕 · 可手动添加';
    }
  }
}

function openDetectModal() {
  if (STATIC_MODE) {
    runtime.detect = { loading: false, monitors: [], selected: new Set(), error: STATIC_MESSAGE };
    renderDetectBody();
    dom.detectRefreshBtn.disabled = true;
    if (!dom.detectModal.open) dom.detectModal.showModal();
    return;
  }
  runtime.detect = { loading: true, monitors: [], selected: new Set(), error: null };
  dom.detectRefreshBtn.disabled = false;
  renderDetectBody();
  if (!dom.detectModal.open) dom.detectModal.showModal();
  refreshDetect();
}

function importDetected() {
  const ids = runtime.detect.selected;
  if (!ids.size) return;
  const chosen = runtime.detect.monitors.filter((monitor) => ids.has(monitor.id));
  const wasEmpty = state.monitors.length === 0;
  let added = 0;
  let updated = 0;
  let firstNewId = null;

  for (const detected of chosen) {
    const existing = state.monitors.find((monitor) => monitor.detectedId === detected.id);
    if (existing) {
      const diagonal = detected.diagonalInches ? snapDiagonal(detected.diagonalInches) : existing.diagonal;
      const ratio = detected.ratio || { w: existing.ratioW, h: existing.ratioH };
      existing.diagonal = diagonal;
      existing.ratioW = ratio.w;
      existing.ratioH = ratio.h;
      existing.orientation = detected.orientation === 'portrait' ? 'portrait' : 'landscape';
      existing.nativeWidth = detected.width || existing.nativeWidth;
      existing.nativeHeight = detected.height || existing.nativeHeight;
      existing.refresh = detected.refresh || existing.refresh;
      existing.detectedDiagonal = detected.diagonalInches || existing.detectedDiagonal;
      existing.physicalWidthCm = detected.physicalWidthCm || existing.physicalWidthCm;
      existing.physicalHeightCm = detected.physicalHeightCm || existing.physicalHeightCm;
      existing.primary = !!detected.primary;
      existing.source = 'detected';
      updated += 1;
    } else {
      const created = monitorFromDetected(detected, state.monitors.length);
      const placed = wasEmpty ? created : placeNewMonitor(state.monitors, created);
      state.monitors.push(placed);
      added += 1;
      firstNewId = firstNewId || placed.id;
    }
  }

  if (wasEmpty && state.monitors.length) {
    state.monitors = autoLayoutMonitors(state.monitors);
    state.selectedId = state.monitors[0].id;
  } else if (firstNewId) {
    state.selectedId = firstNewId;
  }

  dom.detectModal.close();
  state.ui.tab = 'screen';
  renderAll({ forceInspector: true });
  requestAnimationFrame(() => fitView());
  scheduleSave();

  const parts = [];
  if (added) parts.push(`新增 ${added} 台`);
  if (updated) parts.push(`更新 ${updated} 台`);
  const boundsAfter = getBounds(enabledMonitors(), { enabledOnly: true });
  const uncovered = state.image && boundsAfter && coverageOfBounds(state.image, boundsAfter) < 0.999;
  toast(
    `${parts.join('，') || '已导入'}屏幕参数。位置未读取，请在画布上自由摆放。${uncovered ? ' 当前壁纸未覆盖新增区域，可到「壁纸构图」铺满画布。' : ''}`,
    {
      title: '屏幕已就绪',
      type: uncovered ? 'warn' : 'ok',
      duration: 5500
    }
  );
}

/* ------------------------------------------------------------------ */
/* Canvas rendering                                                   */
/* ------------------------------------------------------------------ */

function scheduleCanvas() {
  if (runtime.canvasRaf) return;
  runtime.canvasRaf = requestAnimationFrame(() => {
    runtime.canvasRaf = null;
    renderCanvas();
  });
}

function renderCanvas() {
  const bounds = getBounds(enabledMonitors(), { enabledOnly: true });
  const coverage = state.image && bounds ? coverageOfBounds(state.image, bounds) : 0;
  drawStage(dom.canvas, state, view, {
    selectedId: state.selectedId,
    showContext: state.ui.showContext,
    guides: runtime.guides,
    invalidCoverage: !!state.image && coverage < 0.999
  });
  updateStats();
  updateZoomLabel();
}

function fitView() {
  const { width, height } = stageSize(dom.canvas);
  const bounds = getBounds(enabledMonitors(), { enabledOnly: true });
  const margin = width < 800 ? 48 : 76;
  const next = fitTransform(bounds, width, height, margin);
  view.scale = next.scale;
  view.x = next.x;
  view.y = next.y;
  view.userAdjusted = false;
  scheduleCanvas();
  updateZoomLabel();
}

function zoomViewAt(factor, anchor) {
  const oldScale = view.scale;
  const nextScale = clamp(oldScale * factor, 0.35, 340);
  if (nextScale === oldScale) return;
  view.x = anchor.x - ((anchor.x - view.x) * nextScale) / oldScale;
  view.y = anchor.y - ((anchor.y - view.y) * nextScale) / oldScale;
  view.scale = nextScale;
  view.userAdjusted = true;
  scheduleCanvas();
}

function zoomImageAt(factor, world) {
  if (!state.image) return;
  const oldScale = state.image.scale;
  const nextScale = clamp(oldScale * factor, 0.5, 5000);
  if (nextScale === oldScale) return;
  state.image.x = world.x - ((world.x - state.image.x) * oldScale) / nextScale;
  state.image.y = world.y - ((world.y - state.image.y) * oldScale) / nextScale;
  state.image.scale = nextScale;
  scheduleCanvas();
  updateImageReadout();
  scheduleSave();
}

function updateZoomLabel() {
  if (!dom.zoomLabel) return;
  const { width, height } = stageSize(dom.canvas);
  const bounds = getBounds(enabledMonitors(), { enabledOnly: true });
  const fit = fitTransform(bounds, width, height, width < 800 ? 48 : 76);
  const percent = Math.round((view.scale / fit.scale) * 100);
  dom.zoomLabel.textContent = `${percent}%`;
}

function updateStageChrome() {
  const { bounds, span } = outputSummary();
  const enabled = enabledMonitors();
  dom.screenCount.textContent = String(state.monitors.length);
  if (dom.stageBounds) {
    dom.stageBounds.innerHTML = bounds
      ? `${icon('grid')}<span>画布 ${formatDimensions(bounds.w * CM_PER_INCH, bounds.h * CM_PER_INCH)} cm</span>`
      : `${icon('grid')}<span>画布 —</span>`;
  }
  if (dom.statCanvas) {
    dom.statCanvas.textContent = bounds
      ? `${formatDimensions(bounds.w * CM_PER_INCH, bounds.h * CM_PER_INCH)} cm`
      : '—';
  }
  if (dom.statOutput) {
    dom.statOutput.textContent = span ? formatPixels(span.width, span.height) : (state.image ? '—' : '导入壁纸后计算');
  }
  if (dom.statQuality) {
    dom.statQuality.textContent = `${state.export.quality}% · ${state.export.format.toUpperCase()}`;
  }
  if (dom.exportBtn) {
    const disabled = !state.image || !enabled.length;
    dom.exportBtn.disabled = disabled;
    dom.exportBtn.title = disabled
      ? '先导入壁纸并至少启用一块屏幕'
      : '导出壁纸 (Ctrl+E)';
  }
  if (dom.contextBtn) {
    dom.contextBtn.classList.toggle('is-active', state.ui.showContext);
  }
  if (dom.stageHint) {
    dom.stageHint.innerHTML = state.ui.mode === 'compose'
      ? `${icon('keyboard')}<span>拖动壁纸构图 · 滚轮缩放画布 · Alt+滚轮缩放壁纸</span>`
      : `${icon('keyboard')}<span>拖动屏幕摆位 · 滚轮缩放画布 · 空格拖动画布</span>`;
  }
  renderEmptyBanner();
  updateZoomLabel();
}

function updateStats() {
  updateStageChrome();
  if (dom.statCanvas && state.image) {
    // updateStageChrome already handles the main values.
  }
}

function updateModeUI() {
  $$('.mode-btn').forEach((button) => {
    button.classList.toggle('is-active', button.dataset.mode === state.ui.mode);
  });
  updateStageChrome();
}

function renderEmptyBanner() {
  if (!dom.emptyBanner) return;
  const bannerMode = state.image && state.monitors.length ? 'hidden' : (!state.monitors.length ? 'add' : 'image');
  if (dom.emptyBanner.dataset.bannerMode === bannerMode) return;
  dom.emptyBanner.dataset.bannerMode = bannerMode;
  if (bannerMode === 'hidden') {
    dom.emptyBanner.hidden = true;
    return;
  }
  dom.emptyBanner.hidden = false;
  if (bannerMode === 'add') {
    dom.emptyBanner.innerHTML = `
      <div class="empty-icon">${icon('monitor')}</div>
      <div><strong>先添加一块屏幕</strong><span>设置尺寸和比例，再开始摆放</span></div>
      <button class="btn btn-primary btn-sm" type="button" data-empty-action="add">添加屏幕</button>
    `;
  } else {
    dom.emptyBanner.innerHTML = `
      <div class="empty-icon">${icon('image')}</div>
      <div><strong>先放一张壁纸</strong><span>拖入图片，或选择本机文件开始构图</span></div>
      <button class="btn btn-primary btn-sm" type="button" data-empty-action="upload">选择图片</button>
      <button class="text-btn" type="button" data-empty-action="demo">试用示例壁纸</button>
    `;
  }
}



/* ------------------------------------------------------------------ */
/* Screen list                                                        */
/* ------------------------------------------------------------------ */

function renderScreenList() {
  if (!dom.screenList) return;
  if (!state.monitors.length) {
    dom.screenList.innerHTML = `
      <div class="empty-panel" style="padding-top:26px">
        <div class="empty-icon">${icon('monitor')}</div>
        <strong>还没有屏幕</strong>
        <p>添加第一块屏幕，设置它的对角线尺寸和长宽比。</p>
      </div>
    `;
    return;
  }
  dom.screenList.innerHTML = state.monitors.map((monitor, index) => {
    const g = screenGeometry(monitor);
    const shape = monitorShapeStyle(monitor);
    const selected = monitor.id === state.selectedId;
    const off = monitor.enabled === false;
    const resolution = monitor.nativeWidth && monitor.nativeHeight
      ? `${monitor.nativeWidth}×${monitor.nativeHeight}`
      : `${formatDimensions(g.widthCm, g.heightCm)} cm`;
    return `
      <div class="screen-card ${selected ? 'is-selected' : ''} ${off ? 'is-off' : ''}"
           data-screen-id="${escapeHTML(monitor.id)}" role="listitem" style="--card-color:${monitor.color}">
        <button class="screen-card-main" type="button" data-action="select" aria-label="选择 ${escapeHTML(monitor.name)}">
          <span class="screen-shape-wrap"><span class="screen-shape" style="${shape}"></span></span>
          <span class="screen-copy">
            <span class="screen-name">${monitor.primary ? '<i class="primary-dot"></i>' : ''}${escapeHTML(monitor.name)}</span>
            <span class="screen-meta">${formatNumber(monitor.diagonal, 1)}″ · ${monitor.ratioW}:${monitor.ratioH} · <b>${resolution}</b></span>
          </span>
        </button>
        <button class="screen-vis" type="button" data-action="toggle" title="${off ? '显示这块屏幕' : '在导出中隐藏这块屏幕'}" aria-label="${off ? '显示' : '隐藏'} ${escapeHTML(monitor.name)}">
          ${icon(off ? 'eye-off' : 'eye')}
        </button>
      </div>
    `;
  }).join('');
}

/* ------------------------------------------------------------------ */
/* Inspector                                                          */
/* ------------------------------------------------------------------ */

function renderTabs() {
  $$('.panel-tab').forEach((button) => {
    const active = button.dataset.tab === state.ui.tab;
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-selected', String(active));
  });
}

function renderInspector({ force = false } = {}) {
  if (!dom.panelBody) return;
  if (state.ui.tab === 'image') {
    renderImagePanel();
    return;
  }
  const monitor = selectedMonitor();
  if (!monitor) {
    runtime.inspectorScreenId = null;
    dom.panelBody.innerHTML = `
      <div class="empty-panel">
        <div class="empty-icon">${icon('monitor')}</div>
        <strong>选择一块屏幕</strong>
        <p>点击画布上的屏幕，或从左侧列表选择，开始设置尺寸与摆放位置。</p>
        <button class="btn btn-ghost btn-sm" type="button" data-inspector-action="add">添加屏幕</button>
      </div>
    `;
    bindInspectorActions();
    return;
  }

  if (!force && runtime.inspectorScreenId === monitor.id) {
    syncInspectorValues();
    return;
  }

  runtime.inspectorScreenId = monitor.id;
  const g = screenGeometry(monitor);
  const index = state.monitors.findIndex((item) => item.id === monitor.id);
  const native = monitor.nativeWidth && monitor.nativeHeight;
  const ratioPreset = RATIO_PRESETS.some((preset) => preset.w === monitor.ratioW && preset.h === monitor.ratioH);
  dom.panelBody.innerHTML = `
    <div class="inspector-head" style="--card-color:${monitor.color}">
      <span class="eyebrow">SCREEN ${String(index + 1).padStart(2, '0')} / ${String(state.monitors.length).padStart(2, '0')}</span>
      <div class="inspector-title-row">
        <span class="screen-swatch"></span>
        <input id="screenNameInput" type="text" value="${escapeHTML(monitor.name)}" maxlength="40" aria-label="屏幕名称" />
        <button class="icon-btn danger" type="button" data-inspector-action="delete" title="删除屏幕" aria-label="删除屏幕">${icon('trash')}</button>
      </div>
      <div class="inspector-sub">
        <span id="metaDiagonal">${formatNumber(monitor.diagonal, 1)} 英寸</span>
        <span>·</span>
        <span id="metaRatio">${monitor.ratioW}:${monitor.ratioH} ${monitor.orientation === 'portrait' ? '竖屏' : '横屏'}</span>
        ${monitor.source === 'detected' ? `<span class="detected-badge" title="从本机 EDID 读取${monitor.detectedDiagonal ? `，精确值约 ${formatNumber(monitor.detectedDiagonal, 2)}″` : ''}">${icon('radar')}本机读取</span>` : ''}
      </div>
    </div>

    <section class="field-group">
      <label class="field-label" for="diagInput">对角线尺寸 <span>英寸 / inch</span></label>
      <div class="chip-row">
        ${DIAGONAL_PRESETS.slice(0, 8).map((value) => `
          <button class="chip ${Math.abs(monitor.diagonal - value) < 0.01 ? 'is-active' : ''}" type="button" data-diag="${value}">${formatNumber(value, 1)}″</button>
        `).join('')}
      </div>
      <div class="input-unit">
        <input id="diagInput" type="number" min="5" max="120" step="0.1" value="${formatNumber(monitor.diagonal, 1)}" />
        <span>″</span>
      </div>
      <div class="input-label-micro"><span id="diagCalcLabel">按 ${monitor.orientation === 'portrait' ? `${monitor.ratioH}:${monitor.ratioW}` : `${monitor.ratioW}:${monitor.ratioH}`} 计算：</span><b id="diagPreview">${formatDimensions(g.widthCm, g.heightCm)} cm</b></div>
    </section>

    <section class="field-group">
      <label class="field-label">长宽比 <span>屏幕面板比例</span></label>
      <div class="chip-row ratios">
        ${RATIO_PRESETS.map((preset) => `
          <button class="chip ${monitor.ratioW === preset.w && monitor.ratioH === preset.h ? 'is-active' : ''}" type="button" data-ratio-w="${preset.w}" data-ratio-h="${preset.h}">${preset.label}</button>
        `).join('')}
        <button class="chip ${ratioPreset ? '' : 'is-active'}" type="button" data-ratio-custom="1">自定义</button>
      </div>
      <div class="ratio-inputs">
        <div class="input-unit">
          <input id="ratioWInput" class="sub-input" type="number" min="0.1" max="200" step="0.1" value="${formatNumber(monitor.ratioW, 2)}" aria-label="比例宽度" />
        </div>
        <span class="colon">:</span>
        <div class="input-unit">
          <input id="ratioHInput" class="sub-input" type="number" min="0.1" max="200" step="0.1" value="${formatNumber(monitor.ratioH, 2)}" aria-label="比例高度" />
        </div>
      </div>
    </section>

    <section class="field-group">
      <label class="field-label">屏幕方向 <span>旋转面板</span></label>
      <div class="segmented">
        <button type="button" data-orientation="landscape" class="${monitor.orientation !== 'portrait' ? 'is-active' : ''}">横向</button>
        <button type="button" data-orientation="portrait" class="${monitor.orientation === 'portrait' ? 'is-active' : ''}">纵向</button>
      </div>
    </section>

    <section class="field-group">
      <label class="field-label">画布位置 <span>左上角坐标</span></label>
      <div class="two-col">
        <div class="input-unit">
          <input id="posXInput" type="number" step="0.5" value="${formatNumber(monitor.x * CM_PER_INCH, 1)}" aria-label="X 坐标厘米" />
          <span>X cm</span>
        </div>
        <div class="input-unit">
          <input id="posYInput" type="number" step="0.5" value="${formatNumber(monitor.y * CM_PER_INCH, 1)}" aria-label="Y 坐标厘米" />
          <span>Y cm</span>
        </div>
      </div>
      <p class="field-hint">在画布中拖动屏幕可直接摆位，靠近其他屏幕边缘会自动吸附。</p>
    </section>

    <div class="warn-card" id="overlapWarn" hidden style="margin-top:13px">
      ${icon('alert')}
      <p id="overlapWarnText"></p>
    </div>

    <div class="computed-card">
      <span>按比例计算的实际虚拟尺寸</span>
      <strong>${formatDimensions(g.widthCm, g.heightCm)} cm</strong>
      <small>${formatDimensions(g.width, g.height, 2)} in · 长宽比 ${monitor.orientation === 'portrait' ? `${monitor.ratioH}:${monitor.ratioW}` : `${monitor.ratioW}:${monitor.ratioH}`}</small>
      <div class="native-line">
        <span>${native ? '原生分辨率' : '参考像素密度'}</span>
        <b id="nativeLineValue">${native ? `${monitor.nativeWidth} × ${monitor.nativeHeight}${monitor.refresh ? ` · ${monitor.refresh}Hz` : ''}` : '未读取'}</b>
      </div>
    </div>

    <div class="inspector-actions">
      <button class="btn btn-ghost" type="button" data-inspector-action="duplicate">${icon('copy')}复制屏幕</button>
      <button class="btn btn-ghost" type="button" data-inspector-action="delete">${icon('trash')}删除</button>
    </div>
  `;
  bindInspectorEvents(monitor);
  syncInspectorValues();
}

function bindInspectorActions() {
  $$('[data-inspector-action]', dom.panelBody).forEach((button) => {
    button.addEventListener('click', () => {
      const action = button.dataset.inspectorAction;
      if (action === 'add') addScreen();
      if (action === 'delete') deleteScreen(state.selectedId);
      if (action === 'duplicate') duplicateScreen(state.selectedId);
    });
  });
}

function bindInspectorEvents(monitor) {
  const nameInput = $('#screenNameInput', dom.panelBody);
  nameInput?.addEventListener('input', () => {
    monitor.name = nameInput.value.slice(0, 40) || '未命名屏幕';
    renderScreenList();
    scheduleCanvas();
    scheduleSave();
  });

  $$('[data-diag]', dom.panelBody).forEach((button) => {
    button.addEventListener('click', () => {
      monitor.diagonal = Number(button.dataset.diag);
      syncInspectorValues();
      renderScreenList();
      scheduleCanvas();
      scheduleSave();
    });
  });

  const diagInput = $('#diagInput', dom.panelBody);
  diagInput?.addEventListener('input', () => {
    const value = Number(diagInput.value);
    if (Number.isFinite(value) && value >= 5 && value <= 120) {
      monitor.diagonal = value;
      syncInspectorValues({ skip: diagInput });
      renderScreenList();
      scheduleCanvas();
      scheduleSave();
    }
  });
  diagInput?.addEventListener('change', () => {
    const value = clamp(Number(diagInput.value) || monitor.diagonal, 5, 120);
    monitor.diagonal = value;
    diagInput.value = formatNumber(value, 1);
    syncInspectorValues();
    renderScreenList();
    scheduleCanvas();
    scheduleSave();
  });

  $$('[data-ratio-w]', dom.panelBody).forEach((button) => {
    button.addEventListener('click', () => {
      monitor.ratioW = Number(button.dataset.ratioW);
      monitor.ratioH = Number(button.dataset.ratioH);
      syncInspectorValues();
      renderScreenList();
      scheduleCanvas();
      scheduleSave();
    });
  });
  $('[data-ratio-custom]', dom.panelBody)?.addEventListener('click', () => {
    $('#ratioWInput', dom.panelBody)?.focus();
  });

  const ratioWInput = $('#ratioWInput', dom.panelBody);
  const ratioHInput = $('#ratioHInput', dom.panelBody);
  let ratioW = monitor.ratioW;
  let ratioH = monitor.ratioH;
  const applyRatioInputs = () => {
    const w = clamp(Number(ratioWInput.value) || ratioW, 0.1, 200);
    const h = clamp(Number(ratioHInput.value) || ratioH, 0.1, 200);
    if (w === monitor.ratioW && h === monitor.ratioH) return;
    ratioW = w;
    ratioH = h;
    monitor.ratioW = w;
    monitor.ratioH = h;
    syncInspectorValues({ skip: ratioWInput, skipSecond: ratioHInput });
    renderScreenList();
    scheduleCanvas();
    scheduleSave();
  };
  [ratioWInput, ratioHInput].forEach((input) => {
    input?.addEventListener('input', applyRatioInputs);
    input?.addEventListener('change', () => {
      applyRatioInputs();
      if (ratioWInput) ratioWInput.value = formatNumber(monitor.ratioW, 2);
      if (ratioHInput) ratioHInput.value = formatNumber(monitor.ratioH, 2);
    });
  });

  $$('[data-orientation]', dom.panelBody).forEach((button) => {
    button.addEventListener('click', () => {
      monitor.orientation = button.dataset.orientation;
      syncInspectorValues();
      renderScreenList();
      scheduleCanvas();
      scheduleSave();
    });
  });

  const posX = $('#posXInput', dom.panelBody);
  const posY = $('#posYInput', dom.panelBody);
  const applyPosition = () => {
    if (posX && Number.isFinite(Number(posX.value))) monitor.x = cmToInch(Number(posX.value));
    if (posY && Number.isFinite(Number(posY.value))) monitor.y = cmToInch(Number(posY.value));
    syncInspectorValues();
    scheduleCanvas();
    scheduleSave();
  };
  posX?.addEventListener('change', applyPosition);
  posY?.addEventListener('change', applyPosition);
  posX?.addEventListener('keydown', (event) => { if (event.key === 'Enter') { applyPosition(); posX.blur(); } });
  posY?.addEventListener('keydown', (event) => { if (event.key === 'Enter') { applyPosition(); posY.blur(); } });

  bindInspectorActions();
}

function syncInspectorValues({ skip = null, skipSecond = null } = {}) {
  const monitor = selectedMonitor();
  if (!monitor || state.ui.tab !== 'screen') return;
  const g = screenGeometry(monitor);

  const nameInput = $('#screenNameInput', dom.panelBody);
  if (nameInput && document.activeElement !== nameInput && nameInput.value !== monitor.name) {
    nameInput.value = monitor.name;
  }

  const diagInput = $('#diagInput', dom.panelBody);
  if (diagInput && document.activeElement !== diagInput && diagInput !== skip) {
    diagInput.value = formatNumber(monitor.diagonal, 1);
  }

  const metaDiagonal = $('#metaDiagonal', dom.panelBody);
  if (metaDiagonal) metaDiagonal.textContent = `${formatNumber(monitor.diagonal, 1)} 英寸`;
  const metaRatio = $('#metaRatio', dom.panelBody);
  if (metaRatio) metaRatio.textContent = `${monitor.ratioW}:${monitor.ratioH} ${monitor.orientation === 'portrait' ? '竖屏' : '横屏'}`;

  const diagPreview = $('#diagPreview', dom.panelBody);
  if (diagPreview) diagPreview.textContent = `${formatDimensions(g.widthCm, g.heightCm)} cm`;
  const diagCalcLabel = $('#diagCalcLabel', dom.panelBody);
  if (diagCalcLabel) {
    diagCalcLabel.textContent = `按 ${monitor.orientation === 'portrait' ? `${monitor.ratioH}:${monitor.ratioW}` : `${monitor.ratioW}:${monitor.ratioH}`} 计算：`;
  }

  $$('[data-diag]', dom.panelBody).forEach((button) => {
    button.classList.toggle('is-active', Math.abs(Number(button.dataset.diag) - monitor.diagonal) < 0.01);
  });

  $$('[data-ratio-w]', dom.panelBody).forEach((button) => {
    button.classList.toggle('is-active',
      Number(button.dataset.ratioW) === monitor.ratioW && Number(button.dataset.ratioH) === monitor.ratioH
    );
  });
  const ratioPreset = RATIO_PRESETS.some((preset) => preset.w === monitor.ratioW && preset.h === monitor.ratioH);
  const customChip = $('[data-ratio-custom]', dom.panelBody);
  if (customChip) customChip.classList.toggle('is-active', !ratioPreset);

  const ratioWInput = $('#ratioWInput', dom.panelBody);
  if (ratioWInput && document.activeElement !== ratioWInput && ratioWInput !== skip) ratioWInput.value = formatNumber(monitor.ratioW, 2);
  const ratioHInput = $('#ratioHInput', dom.panelBody);
  if (ratioHInput && document.activeElement !== ratioHInput && ratioHInput !== skipSecond) ratioHInput.value = formatNumber(monitor.ratioH, 2);

  $$('[data-orientation]', dom.panelBody).forEach((button) => {
    button.classList.toggle('is-active', button.dataset.orientation === monitor.orientation);
  });

  const posX = $('#posXInput', dom.panelBody);
  if (posX && document.activeElement !== posX) posX.value = formatNumber(monitor.x * CM_PER_INCH, 1);
  const posY = $('#posYInput', dom.panelBody);
  if (posY && document.activeElement !== posY) posY.value = formatNumber(monitor.y * CM_PER_INCH, 1);

  const computed = $('.computed-card', dom.panelBody);
  if (computed) {
    const strong = $('strong', computed);
    if (strong) strong.textContent = `${formatDimensions(g.widthCm, g.heightCm)} cm`;
    const small = $('small', computed);
    if (small) {
      small.textContent = `${formatDimensions(g.width, g.height, 2)} in · 长宽比 ${monitor.orientation === 'portrait' ? `${monitor.ratioH}:${monitor.ratioW}` : `${monitor.ratioW}:${monitor.ratioH}`}`;
    }
    const native = $('#nativeLineValue', dom.panelBody);
    if (native) {
      native.textContent = monitor.nativeWidth && monitor.nativeHeight
        ? `${monitor.nativeWidth} × ${monitor.nativeHeight}${monitor.refresh ? ` · ${monitor.refresh}Hz` : ''}`
        : '未读取';
    }
  }

  const warn = $('#overlapWarn', dom.panelBody);
  const warnText = $('#overlapWarnText', dom.panelBody);
  if (warn && warnText) {
    const overlaps = overlapPairs(enabledMonitors()).filter((pair) => pair.a.id === monitor.id || pair.b.id === monitor.id);
    if (overlaps.length) {
      warn.hidden = false;
      const names = overlaps.map((pair) => pair.a.id === monitor.id ? pair.b.name : pair.a.name);
      warnText.textContent = `这块屏幕与「${names.join('、')}」重叠。重叠区域在导出时会出现重复内容。`;
    } else {
      warn.hidden = true;
    }
  }
}

/* ------------------------------------------------------------------ */
/* Image panel                                                        */
/* ------------------------------------------------------------------ */

function renderImagePanel() {
  runtime.inspectorScreenId = null;
  if (!state.image) {
    dom.panelBody.innerHTML = `
      <div class="empty-panel">
        <div class="empty-icon">${icon('image')}</div>
        <strong>还没有壁纸</strong>
        <p>导入一张大图。它会作为所有屏幕共同的画面，你可以自由缩放与移动。</p>
        <button class="btn btn-primary btn-sm" type="button" data-image-action="upload">${icon('upload')}导入壁纸</button>
        <button class="text-btn" type="button" data-image-action="demo">使用示例壁纸</button>
      </div>
    `;
    bindImageActions();
    return;
  }

  const bounds = getBounds(enabledMonitors(), { enabledOnly: true });
  const coverage = bounds ? coverageOfBounds(state.image, bounds) : 0;
  const cs = bounds ? coverScale(state.image, bounds) : state.image.scale;
  const zoomPercent = clamp(Math.round((state.image.scale / cs) * 100), 25, 500);
  const zoomFill = `${((zoomPercent - 25) / 475) * 100}%`;
  const sourceRatio = state.image.width / state.image.height;
  dom.panelBody.innerHTML = `
    <div class="image-card">
      <img class="image-thumb" src="${state.image.url}" alt="当前壁纸缩略图" />
      <div class="image-copy">
        <strong title="${escapeHTML(state.image.name)}">${escapeHTML(state.image.name)}</strong>
        <span>${state.image.width} × ${state.image.height} px ${sourceRatio > 2 ? '· 宽幅' : ''}</span>
        <button class="text-btn" type="button" data-image-action="upload">替换图片</button>
      </div>
    </div>

    <section class="field-group">
      <label class="field-label">构图方式 <span>所有屏幕共享同一张图</span></label>
      <div class="action-grid">
        <button class="action-tile" type="button" data-image-action="cover">${icon('fit')}铺满画布</button>
        <button class="action-tile" type="button" data-image-action="contain">${icon('image')}完整适应</button>
        <button class="action-tile" type="button" data-image-action="center">${icon('grid')}居中</button>
      </div>
    </section>

    <section class="field-group">
      <label class="field-label" for="imageZoomRange">缩放 <span>相对铺满比例</span></label>
      <input id="imageZoomRange" class="range" type="range" min="25" max="500" step="1" value="${zoomPercent}" style="--fill:${zoomFill}" />
      <div class="zoom-readout">
        <span>画面缩放</span>
        <b id="imageZoomValue">${zoomPercent}%</b>
      </div>
      <div class="zoom-readout" style="margin-top:3px">
        <span>源像素密度</span>
        <b id="imagePpiValue">${Math.round(state.image.scale)} ppi</b>
      </div>
      <p class="field-hint">在画布上切换到「构图」模式可直接拖动画面；滚轮缩放画布，Alt+滚轮缩放壁纸。</p>
    </section>

    <section class="field-group">
      <label class="field-label">画面覆盖 <span>空白区域会填充背景色</span></label>
      <div class="info-grid">
        <div class="info-row"><span>覆盖画布</span><b id="coverageValue">${Math.round(coverage * 100)}%</b></div>
        <div class="coverage-bar"><span id="coverageBar" style="width:${Math.max(2, Math.min(100, coverage * 100))}%"></span></div>
        <div class="info-row" style="margin-top:4px"><span>画布尺寸</span><b>${bounds ? `${formatDimensions(bounds.w * 2.54, bounds.h * 2.54)} cm` : '—'}</b></div>
      </div>
      <div class="warn-card" id="coverageWarn" style="margin-top:10px" ${coverage < 0.999 ? '' : 'hidden'}>${icon('alert')}<p>图片没有覆盖整个画布，屏幕边缘可能出现背景色。点击「铺满画布」可自动补足。</p></div>
    </section>

    <section class="field-group">
      <label class="field-label">画布背景色 <span>用于图片未覆盖的区域</span></label>
      <div class="color-row">
        <label class="color-swatch" title="选择背景色"><input id="backgroundInput" type="color" value="${state.export.background}" /></label>
        <input id="backgroundHex" class="color-hex" type="text" value="${state.export.background.toUpperCase()}" maxlength="7" spellcheck="false" />
      </div>
    </section>

    <section class="field-group" style="padding-bottom:0">
      <div class="inspector-actions" style="margin-top:0">
        <button class="btn btn-ghost" type="button" data-image-action="remove">${icon('trash')}移除壁纸</button>
        <button class="btn btn-ghost" type="button" data-image-action="preview">${icon('eye')}效果预览</button>
      </div>
    </section>
  `;
  bindImageActions();
}

function bindImageActions() {
  $$('[data-image-action]', dom.panelBody).forEach((button) => {
    button.addEventListener('click', () => {
      const action = button.dataset.imageAction;
      if (action === 'upload') dom.fileInput.click();
      if (action === 'demo') loadSample();
      if (action === 'remove') removeImage();
      if (action === 'preview') openPreview();
      if (action === 'cover' || action === 'contain' || action === 'center') fitImage(action);
    });
  });

  const zoomRange = $('#imageZoomRange', dom.panelBody);
  zoomRange?.addEventListener('input', () => {
    const bounds = getBounds(enabledMonitors(), { enabledOnly: true });
    if (!bounds || !state.image) return;
    const cs = coverScale(state.image, bounds);
    const nextScale = clamp(cs * (Number(zoomRange.value) / 100), 0.5, 5000);
    const anchor = { x: bounds.x + bounds.w / 2, y: bounds.y + bounds.h / 2 };
    const old = state.image.scale;
    state.image.x = anchor.x - ((anchor.x - state.image.x) * old) / nextScale;
    state.image.y = anchor.y - ((anchor.y - state.image.y) * old) / nextScale;
    state.image.scale = nextScale;
    const value = $('#imageZoomValue', dom.panelBody);
    if (value) value.textContent = `${zoomRange.value}%`;
    zoomRange.style.setProperty('--fill', `${((Number(zoomRange.value) - 25) / 475) * 100}%`);
    updateImageReadout();
    scheduleCanvas();
    scheduleSave();
  });

  const bg = $('#backgroundInput', dom.panelBody);
  const hex = $('#backgroundHex', dom.panelBody);
  bg?.addEventListener('input', () => {
    state.export.background = bg.value.toLowerCase();
    if (hex) hex.value = bg.value.toUpperCase();
    scheduleCanvas();
    scheduleSave();
  });
  hex?.addEventListener('change', () => {
    const value = hex.value.trim();
    if (/^#[0-9a-f]{6}$/i.test(value) || /^#[0-9a-f]{3}$/i.test(value)) {
      const full = value.length === 4
        ? `#${value[1]}${value[1]}${value[2]}${value[2]}${value[3]}${value[3]}`
        : value;
      state.export.background = full.toLowerCase();
      if (bg) bg.value = full.toLowerCase();
      hex.value = full.toUpperCase();
      scheduleCanvas();
      scheduleSave();
    } else {
      hex.value = state.export.background.toUpperCase();
      toast('请输入有效的十六进制颜色，例如 #080A10。', { type: 'warn' });
    }
  });
}

function updateImageReadout() {
  if (state.ui.tab !== 'image' || !state.image) return;
  const bounds = getBounds(enabledMonitors(), { enabledOnly: true });
  if (!bounds) return;
  const cs = coverScale(state.image, bounds);
  const zoomRange = $('#imageZoomRange', dom.panelBody);
  const value = $('#imageZoomValue', dom.panelBody);
  const percent = clamp(Math.round((state.image.scale / cs) * 100), 25, 500);
  if (zoomRange && document.activeElement !== zoomRange) zoomRange.value = percent;
  if (zoomRange) zoomRange.style.setProperty('--fill', `${((percent - 25) / 475) * 100}%`);
  if (value) value.textContent = `${percent}%`;
  const ppi = $('#imagePpiValue', dom.panelBody);
  if (ppi) ppi.textContent = `${Math.round(state.image.scale)} ppi`;
  const coverage = coverageOfBounds(state.image, bounds);
  const coverageValue = $('#coverageValue', dom.panelBody);
  const coverageBar = $('#coverageBar', dom.panelBody);
  const coverageWarn = $('#coverageWarn', dom.panelBody);
  if (coverageValue) coverageValue.textContent = `${Math.round(coverage * 100)}%`;
  if (coverageBar) coverageBar.style.width = `${Math.max(2, Math.min(100, coverage * 100))}%`;
  if (coverageWarn) coverageWarn.hidden = coverage >= 0.999;
}

function fitImage(mode) {
  if (!state.image) return;
  const bounds = getBounds(enabledMonitors(), { enabledOnly: true });
  if (!bounds) return;
  if (mode === 'cover') {
    const scale = coverScale(state.image, bounds);
    const position = coverPosition(state.image, bounds, scale);
    state.image.scale = position.scale;
    state.image.x = position.x;
    state.image.y = position.y;
  } else if (mode === 'contain') {
    const scale = containScale(state.image, bounds);
    const position = coverPosition(state.image, bounds, scale);
    state.image.scale = position.scale;
    state.image.x = position.x;
    state.image.y = position.y;
  } else if (mode === 'center') {
    state.image.x = bounds.x + (bounds.w - state.image.width / state.image.scale) / 2;
    state.image.y = bounds.y + (bounds.h - state.image.height / state.image.scale) / 2;
  }
  renderInspector({ force: true });
  scheduleCanvas();
  scheduleSave();
}

/* ------------------------------------------------------------------ */
/* Screens                                                            */
/* ------------------------------------------------------------------ */

function addScreen({ quiet = false } = {}) {
  const monitor = createMonitor({
    name: nextScreenName(),
    diagonal: 27,
    ratioW: 16,
    ratioH: 9,
    orientation: 'landscape',
    color: nextColor(state.monitors),
    source: 'manual'
  });
  const placed = placeNewMonitor(state.monitors, monitor);
  state.monitors.push(placed);
  state.selectedId = placed.id;
  state.ui.tab = 'screen';
  state.ui.mode = 'layout';
  runtime.inspectorScreenId = null;
  renderAll({ forceInspector: true });
  ensureMonitorVisible(placed);
  scheduleSave();
  if (!quiet) {
    const boundsAfter = getBounds(enabledMonitors(), { enabledOnly: true });
    const uncovered = state.image && boundsAfter && coverageOfBounds(state.image, boundsAfter) < 0.999;
    toast(
      uncovered
        ? `已添加 ${formatNumber(placed.diagonal, 1)}″ 屏幕，但当前壁纸还未覆盖这块区域。可到「壁纸构图」点“铺满画布”。`
        : `已添加 ${formatNumber(placed.diagonal, 1)}″ 屏幕，可在右侧调整尺寸与比例。`,
      { title: '新屏幕', type: uncovered ? 'warn' : 'ok', duration: uncovered ? 6000 : 3800 }
    );
  }
}

function duplicateScreen(id) {
  const source = state.monitors.find((monitor) => monitor.id === id);
  if (!source) return;
  const copy = {
    ...source,
    id: uid('screen'),
    name: `${source.name} 副本`.slice(0, 40),
    color: nextColor(state.monitors),
    detectedId: null,
    source: 'manual'
  };
  const placed = placeNewMonitor(state.monitors, copy);
  state.monitors.push(placed);
  state.selectedId = placed.id;
  state.ui.mode = 'layout';
  runtime.inspectorScreenId = null;
  renderAll({ forceInspector: true });
  ensureMonitorVisible(placed);
  scheduleSave();
  const boundsAfter = getBounds(enabledMonitors(), { enabledOnly: true });
  const uncovered = state.image && boundsAfter && coverageOfBounds(state.image, boundsAfter) < 0.999;
  toast(uncovered ? '已复制屏幕，但现有壁纸没有覆盖新位置，可到「壁纸构图」铺满画布。' : '已复制屏幕。', {
    title: uncovered ? '注意覆盖范围' : '复制完成',
    type: uncovered ? 'warn' : 'ok'
  });
}

function deleteScreen(id) {
  const index = state.monitors.findIndex((monitor) => monitor.id === id);
  if (index < 0) return;
  const [removed] = state.monitors.splice(index, 1);
  const previousSelected = state.selectedId;
  if (state.selectedId === id) {
    state.selectedId = state.monitors[Math.min(index, state.monitors.length - 1)]?.id || null;
  }
  runtime.inspectorScreenId = null;
  renderAll({ forceInspector: true });
  scheduleSave();
  const dismiss = toast(`已移除「${removed.name}」。`, {
    type: 'warn',
    title: '屏幕已移除',
    duration: 6000,
    action: {
      label: '撤销',
      onClick: () => {
        state.monitors.splice(index, 0, removed);
        state.selectedId = previousSelected && state.monitors.some((monitor) => monitor.id === previousSelected)
          ? previousSelected
          : removed.id;
        runtime.inspectorScreenId = null;
        renderAll({ forceInspector: true });
        scheduleSave();
        dismiss();
      }
    }
  });
}

function toggleScreen(id) {
  const monitor = state.monitors.find((item) => item.id === id);
  if (!monitor) return;
  monitor.enabled = monitor.enabled === false;
  renderAll({ forceInspector: true });
  scheduleSave();
  toast(monitor.enabled === false ? `「${monitor.name}」已从画布隐藏。` : `「${monitor.name}」已启用。`, { type: 'warn' });
}

function ensureMonitorVisible(monitor) {
  const { width, height } = stageSize(dom.canvas);
  const r = monitorRect(monitor);
  const left = r.x * view.scale + view.x;
  const top = r.y * view.scale + view.y;
  const right = (r.x + r.w) * view.scale + view.x;
  const bottom = (r.y + r.h) * view.scale + view.y;
  const margin = 52;
  if (left < margin || top < margin || right > width - margin || bottom > height - margin) {
    fitView();
  }
}

function nudgeSelected(dxCm, dyCm) {
  const monitor = selectedMonitor();
  if (!monitor) return;
  monitor.x += cmToInch(dxCm);
  monitor.y += cmToInch(dyCm);
  syncInspectorValues();
  scheduleCanvas();
  scheduleSave();
}

function addScreenAndFocus() {
  addScreen();
  window.setTimeout(() => $('#diagInput')?.focus(), 60);
}

/* ------------------------------------------------------------------ */
/* Export modal                                                       */
/* ------------------------------------------------------------------ */

function openExportModal() {
  if (!state.image) {
    toast('请先导入一张壁纸，再导出。', { type: 'warn' });
    return;
  }
  if (!enabledMonitors().length) {
    toast('至少需要一块启用的屏幕才能导出。', { type: 'warn' });
    return;
  }
  syncExportUI();
  if (!dom.exportModal.open) dom.exportModal.showModal();
  requestAnimationFrame(() => updateExportSummary());
}

function syncExportUI() {
  const { quality, format, scope, prefix } = state.export;
  const extension = format === 'jpeg' ? 'jpg' : format;
  dom.qualityRange.value = String(quality);
  dom.qualityRange.style.setProperty('--fill', `${((quality - 75) / 25) * 100}%`);
  dom.qualityValue.textContent = `${quality}%`;
  dom.filenamePrefix.value = prefix;
  const ext = $('.text-input-wrap span', dom.exportModal);
  if (ext) ext.textContent = `.${extension}`;
  $$('[data-format]', dom.exportModal).forEach((button) => {
    const active = button.dataset.format === format;
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-checked', String(active));
  });
  $$('[data-scope]', dom.exportModal).forEach((button) => {
    const active = button.dataset.scope === scope;
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-checked', String(active));
  });
  resetExportProgress();
  updateExportQualityHint();
  updateExportSummary();
}

function updateExportQualityHint() {
  const quality = state.export.quality;
  const format = state.export.format;
  const formatNote = format === 'png'
    ? 'PNG 为无损格式，百分比只控制线性分辨率。'
    : `${format.toUpperCase()} 会同时调整分辨率与压缩质量。`;
  if (quality >= 100) {
    dom.qualityHint.textContent = `100% 保持 1 源像素 = 1 输出像素，按原图裁切，不做放大。${formatNote}`;
  } else if (quality <= 75) {
    dom.qualityHint.textContent = `75% 输出为 75% 线性分辨率，文件更轻。${formatNote}`;
  } else {
    dom.qualityHint.textContent = `${quality}% 输出为 ${quality}% 线性分辨率，画质与体积平衡。${formatNote}`;
  }
}

function updateExportSummary() {
  if (!dom.exportModal) return;
  const quality = state.export.quality;
  const format = state.export.format;
  const scope = state.export.scope;
  const bounds = getBounds(enabledMonitors(), { enabledOnly: true });
  const span = bounds && state.image ? spanOutput(state, quality) : null;
  const screens = enabledMonitors().map((monitor) => ({
    monitor,
    output: state.image ? screenOutput(state, monitor, quality) : null
  }));
  dom.summaryQuality.textContent = `${quality}%`;
  dom.summaryQuality.style.color = quality >= 100 ? 'var(--accent)' : 'var(--amber)';

  let guard = null;
  if (span) {
    guard = guard || (scope !== 'screens' ? outputGuardSafe(span.width, span.height) : null);
  }
  for (const screen of screens) {
    if (!screen.output) continue;
    if (scope !== 'span') guard = guard || outputGuardSafe(screen.output.width, screen.output.height);
  }

  let title = '整张全景';
  let canvasText = span ? formatPixels(span.width, span.height) : '—';
  let countText = '1 张';
  if (scope === 'screens') {
    title = '每屏独立';
    canvasText = screens[0]?.output ? formatPixels(screens[0].output.width, screens[0].output.height) : '—';
    countText = `${screens.length} 张`;
    if (screens.length > 1) canvasText += ' 起';
  } else if (scope === 'both') {
    title = '全景 + 分屏';
    countText = `${screens.length + 1} 个文件`;
    canvasText = span ? formatPixels(span.width, span.height) : '—';
  }
  dom.summaryTitle.textContent = title;
  dom.summaryCanvas.textContent = canvasText;
  dom.summaryCount.textContent = countText;
  const screensMp = screens.reduce((sum, item) => sum + (item.output ? item.output.width * item.output.height : 0), 0) / 1_000_000;
  if (scope === 'screens') {
    dom.summaryPixels.textContent = screensMp ? `${screensMp.toFixed(1)} MP` : '—';
  } else if (scope === 'both') {
    dom.summaryPixels.textContent = span
      ? `${formatMegapixels(span.width, span.height)} + ${screensMp.toFixed(1)} MP`
      : '—';
  } else {
    dom.summaryPixels.textContent = span ? formatMegapixels(span.width, span.height) : '—';
  }
  dom.summaryNote.textContent = guard
    ? guard
    : state.image && bounds && coverageOfBounds(state.image, bounds) < 0.999
      ? '壁纸未覆盖整个画布，空白区域会使用背景色填充。分屏图按当前画布像素密度裁切，系统会等比缩放。'
      : '屏幕之外的画布区域会按实际排列保留，Windows「跨越」模式会按屏幕截取对应部分。分屏图按当前画布像素密度裁切，不强制拉伸。';
  dom.summaryNote.style.color = guard ? 'var(--amber)' : '';
  dom.exportConfirmBtn.disabled = !!guard || runtime.exporting;
  dom.exportConfirmBtn.textContent = guard ? '输出尺寸过大' : '导出壁纸';
  if (guard) {
    dom.exportStatus.textContent = guard;
    dom.exportStatus.style.color = 'var(--amber)';
  } else if (!runtime.exporting) {
    dom.exportStatus.textContent = '导出过程完全在本机完成，图片不会上传。';
    dom.exportStatus.style.color = '';
  }
  requestAnimationFrame(() => drawMini(dom.exportMiniCanvas, state));
}

function outputGuardSafe(width, height) {
  if (!Number.isFinite(width) || !Number.isFinite(height)) return '输出尺寸无效。';
  if (width > 16384 || height > 16384) {
    return `输出边长 ${width}×${height}px 超出浏览器上限（16384px），请降低质量。`;
  }
  if (width * height > 150_000_000) {
    return `输出约 ${((width * height) / 1_000_000).toFixed(0)} MP，超出安全范围，请降低质量。`;
  }
  return null;
}

function resetExportProgress() {
  runtime.exporting = false;
  dom.exportProgress.hidden = true;
  dom.progressBar.style.width = '0%';
  dom.progressText.textContent = '准备中…';
  dom.exportConfirmBtn.disabled = false;
  dom.exportConfirmBtn.innerHTML = `${icon('download')}导出壁纸`;
  dom.exportStatus.style.color = '';
}

async function runExport() {
  if (runtime.exporting) return;
  runtime.exporting = true;
  dom.exportConfirmBtn.disabled = true;
  dom.exportConfirmBtn.textContent = '正在导出…';
  dom.exportProgress.hidden = false;
  dom.exportStatus.textContent = '正在本机渲染，请不要关闭页面…';
  dom.exportStatus.style.color = '';
  const options = { ...state.export };
  try {
    const result = await buildExport(state, options, ({ percent, label }) => {
      dom.progressBar.style.width = `${percent}%`;
      dom.progressText.textContent = label;
    });
    await new Promise((resolve) => setTimeout(resolve, 180));
    downloadBlob(result.blob, result.filename);
    dom.progressBar.style.width = '100%';
    dom.progressText.textContent = '已下载';
    dom.exportStatus.textContent = `已导出 ${result.filename}`;
    toast(`已导出 ${result.filename}`, { title: '导出完成', duration: 5200 });
    window.setTimeout(() => {
      if (dom.exportModal.open) dom.exportModal.close();
      runtime.exporting = false;
    }, 650);
  } catch (error) {
    console.error('MURAL export failed', error);
    runtime.exporting = false;
    dom.exportConfirmBtn.disabled = false;
    dom.exportConfirmBtn.innerHTML = `${icon('download')}重新导出`;
    dom.exportProgress.hidden = true;
    dom.exportStatus.textContent = error.message || '导出失败。';
    dom.exportStatus.style.color = 'var(--danger)';
    window.__MURAL_LAST_EXPORT_ERROR = error.stack || String(error);
    toast(error.message || '导出失败。', { type: 'error', title: '无法导出' });
  }
}

/* ------------------------------------------------------------------ */
/* Preview                                                            */
/* ------------------------------------------------------------------ */

function openPreview() {
  if (!state.image) {
    toast('导入壁纸后才能预览最终效果。', { type: 'warn' });
    return;
  }
  if (!enabledMonitors().length) {
    toast('至少需要一块启用的屏幕。', { type: 'warn' });
    return;
  }
  dom.previewOverlay.hidden = false;
  document.body.style.overflow = 'hidden';
  const bounds = getBounds(enabledMonitors(), { enabledOnly: true });
  const span = spanOutput(state, state.export.quality);
  dom.previewMeta.textContent = `${enabledMonitors().length} 屏 · ${bounds ? `${formatDimensions(bounds.w * CM_PER_INCH, bounds.h * CM_PER_INCH)} cm` : ''}`;
  dom.previewQuality.textContent = span
    ? `当前质量 ${state.export.quality}% · ${formatPixels(span.width, span.height)} px`
    : '—';
  requestAnimationFrame(() => {
    drawPreview(dom.previewCanvas, state, { showBorders: dom.previewBorderBtn.classList.contains('is-active') });
    $('#previewCloseBtn')?.focus();
  });
}

function closePreview() {
  dom.previewOverlay.hidden = true;
  document.body.style.overflow = 'hidden';
  dom.previewBtn?.focus({ preventScroll: true });
}

function togglePreviewBorders() {
  dom.previewBorderBtn.classList.toggle('is-active');
  drawPreview(dom.previewCanvas, state, { showBorders: dom.previewBorderBtn.classList.contains('is-active') });
}

/* ------------------------------------------------------------------ */
/* Interaction                                                        */
/* ------------------------------------------------------------------ */

function eventPoint(event) {
  const rect = dom.canvas.getBoundingClientRect();
  return { x: event.clientX - rect.left, y: event.clientY - rect.top };
}

function worldPoint(point) {
  return { x: (point.x - view.x) / view.scale, y: (point.y - view.y) / view.scale };
}

function setCursor() {
  if (!dom.canvas) return;
  if (runtime.drag?.type === 'pan') {
    dom.canvas.style.cursor = 'grabbing';
    return;
  }
  if (runtime.drag?.type === 'monitor' || runtime.drag?.type === 'image') {
    dom.canvas.style.cursor = 'grabbing';
    return;
  }
  if (runtime.spaceDown) {
    dom.canvas.style.cursor = 'grab';
    return;
  }
  if (state.ui.mode === 'compose') {
    dom.canvas.style.cursor = state.image ? 'grab' : 'default';
    return;
  }
  const hover = runtime.pointer ? hitScreen(state, runtime.pointer.x, runtime.pointer.y, view) : null;
  dom.canvas.style.cursor = hover ? 'move' : 'grab';
}

function beginDrag(event) {
  const point = eventPoint(event);
  const world = worldPoint(point);
  const middle = event.button === 1;
  if (middle || runtime.spaceDown) {
    runtime.drag = {
      type: 'pan',
      startScreen: point,
      originX: view.x,
      originY: view.y,
      moved: false
    };
    return;
  }
  if (event.button !== 0) return;

  if (state.ui.mode === 'layout') {
    const screen = hitScreen(state, point.x, point.y, view);
    if (screen) {
      if (state.selectedId !== screen.id) selectScreen(screen.id);
      runtime.drag = {
        type: 'monitor',
        id: screen.id,
        startScreen: point,
        startWorld: world,
        originX: screen.x,
        originY: screen.y,
        moved: false
      };
      dom.stage.classList.add('is-dragging');
      return;
    }
    runtime.drag = {
      type: 'pan',
      startScreen: point,
      originX: view.x,
      originY: view.y,
      moved: false,
      deselectOnClick: true
    };
    return;
  }

  if (state.ui.mode === 'compose' && state.image) {
    runtime.drag = {
      type: 'image',
      startScreen: point,
      startWorld: world,
      originX: state.image.x,
      originY: state.image.y,
      moved: false
    };
    dom.stage.classList.add('is-dragging');
  }
}

function moveDrag(event) {
  if (!runtime.drag) {
    runtime.pointer = eventPoint(event);
    setCursor();
    return;
  }
  const point = eventPoint(event);
  runtime.pointer = point;
  const drag = runtime.drag;
  const dxScreen = point.x - drag.startScreen.x;
  const dyScreen = point.y - drag.startScreen.y;
  if (Math.abs(dxScreen) + Math.abs(dyScreen) > 2) drag.moved = true;

  if (drag.type === 'pan') {
    view.x = drag.originX + dxScreen;
    view.y = drag.originY + dyScreen;
    view.userAdjusted = true;
    setCursor();
    scheduleCanvas();
    return;
  }

  const world = worldPoint(point);
  if (drag.type === 'image' && state.image) {
    state.image.x = drag.originX + (world.x - drag.startWorld.x);
    state.image.y = drag.originY + (world.y - drag.startWorld.y);
    setCursor();
    scheduleCanvas();
    return;
  }

  if (drag.type === 'monitor') {
    const screen = state.monitors.find((monitor) => monitor.id === drag.id);
    if (!screen) return;
    const g = screenGeometry(screen);
    let x = drag.originX + (world.x - drag.startWorld.x);
    let y = drag.originY + (world.y - drag.startWorld.y);
    const others = state.monitors.filter((monitor) => monitor.id !== screen.id);
    const threshold = clamp(9 / view.scale, 0.05, 0.4);
    const snap = findSnap({ x, y, w: g.width, h: g.height }, others, threshold);
    x += snap.dx;
    y += snap.dy;
    screen.x = Math.round(x * 1000) / 1000;
    screen.y = Math.round(y * 1000) / 1000;
    runtime.guides = [];
    if (snap.x) runtime.guides.push({ axis: 'x', value: snap.x.world });
    if (snap.y) runtime.guides.push({ axis: 'y', value: snap.y.world });

    const posX = $('#posXInput', dom.panelBody);
    const posY = $('#posYInput', dom.panelBody);
    if (posX && document.activeElement !== posX) posX.value = formatNumber(screen.x * CM_PER_INCH, 1);
    if (posY && document.activeElement !== posY) posY.value = formatNumber(screen.y * CM_PER_INCH, 1);
    if (dom.dragTip) {
      dom.dragTip.hidden = false;
      dom.dragTip.textContent = `X ${formatNumber(screen.x * CM_PER_INCH, 1)} · Y ${formatNumber(screen.y * CM_PER_INCH, 1)} cm`;
      dom.dragTip.style.left = `${point.x + 14}px`;
      dom.dragTip.style.top = `${point.y + 14}px`;
    }
    setCursor();
    scheduleCanvas();
  }
}

function endDrag(event) {
  if (!runtime.drag) return;
  const drag = runtime.drag;
  const wasMoved = drag.moved;
  if (drag.type === 'pan' && drag.deselectOnClick && !wasMoved && state.ui.mode === 'layout') {
    state.selectedId = null;
    runtime.inspectorScreenId = null;
    renderScreenList();
    renderInspector({ force: true });
    scheduleCanvas();
  }
  runtime.drag = null;
  runtime.guides = [];
  if (dom.dragTip) dom.dragTip.hidden = true;
  dom.stage.classList.remove('is-dragging');
  if (wasMoved) {
    syncInspectorValues();
    scheduleSave();
  }
  setCursor();
  try {
    dom.canvas.releasePointerCapture(event.pointerId);
  } catch {
    // The pointer may already be released.
  }
}

function handleWheel(event) {
  event.preventDefault();
  const point = eventPoint(event);
  const factor = clamp(Math.exp(-event.deltaY * 0.0015), 0.68, 1.46);
  if (event.altKey && state.image && state.ui.mode === 'compose') {
    zoomImageAt(factor, worldPoint(point));
  } else {
    zoomViewAt(factor, point);
  }
}

function handleDoubleClick(event) {
  const point = eventPoint(event);
  const screen = hitScreen(state, point.x, point.y, view);
  if (screen) {
    const r = monitorRect(screen);
    const { width, height } = stageSize(dom.canvas);
    const scale = clamp(Math.min((width - 100) / r.w, (height - 100) / r.h, 120), 1, 120);
    view.scale = scale;
    view.x = width / 2 - (r.x + r.w / 2) * scale;
    view.y = height / 2 - (r.y + r.h / 2) * scale;
    view.userAdjusted = true;
    scheduleCanvas();
  } else {
    fitView();
  }
}

function zoomByStep(factor) {
  const { width, height } = stageSize(dom.canvas);
  zoomViewAt(factor, { x: width / 2, y: height / 2 });
}

/* ------------------------------------------------------------------ */
/* Modal wiring                                                       */
/* ------------------------------------------------------------------ */

function closeDialogFromButton(button) {
  const id = button.dataset.close;
  if (id === 'exportModal' && runtime.exporting) return;
  const dialog = document.getElementById(id);
  if (dialog?.open) dialog.close();
}

function wireDialogs() {
  $$('[data-close]').forEach((button) => {
    button.addEventListener('click', () => closeDialogFromButton(button));
  });
  [dom.detectModal, dom.exportModal].forEach((dialog) => {
    if (!dialog) return;
    dialog.addEventListener('click', (event) => {
      if (event.target !== dialog) return;
      if (dialog === dom.exportModal && runtime.exporting) return;
      dialog.close();
    });
  });
  dom.detectRefreshBtn.addEventListener('click', refreshDetect);
  dom.detectImportBtn.addEventListener('click', importDetected);
  dom.detectBody.addEventListener('click', (event) => {
    if (!event.target.closest('[data-detect-add]')) return;
    if (dom.detectModal.open) dom.detectModal.close();
    addScreen();
  });

  $$('[data-format]', dom.exportModal).forEach((button) => {
    button.addEventListener('click', () => {
      state.export.format = button.dataset.format;
      syncExportUI();
      updateStageChrome();
      scheduleSave();
    });
  });
  $$('[data-scope]', dom.exportModal).forEach((button) => {
    button.addEventListener('click', () => {
      state.export.scope = button.dataset.scope;
      syncExportUI();
      scheduleSave();
    });
  });
  dom.qualityRange.addEventListener('input', () => {
    state.export.quality = clamp(Number(dom.qualityRange.value), 75, 100);
    dom.qualityRange.style.setProperty('--fill', `${((state.export.quality - 75) / 25) * 100}%`);
    dom.qualityValue.textContent = `${state.export.quality}%`;
    updateExportQualityHint();
    updateExportSummary();
    updateStageChrome();
    scheduleSave();
  });
  dom.filenamePrefix.addEventListener('input', () => {
    state.export.prefix = dom.filenamePrefix.value.slice(0, 40) || 'mural';
    scheduleSave();
  });
  dom.exportConfirmBtn.addEventListener('click', runExport);

  dom.previewBorderBtn.addEventListener('click', togglePreviewBorders);
  $('#previewCloseBtn').addEventListener('click', closePreview);
}

/* ------------------------------------------------------------------ */
/* Global rendering                                                   */
/* ------------------------------------------------------------------ */

function renderAll({ forceInspector = false } = {}) {
  renderTabs();
  renderScreenList();
  renderInspector({ force: forceInspector });
  updateModeUI();
  updateStageChrome();
  scheduleCanvas();
}

function bindStaticEvents() {
  dom.modeButtons = $$('.mode-btn');
  $$('.mode-btn').forEach((button) => {
    button.addEventListener('click', () => {
      const mode = button.dataset.mode;
      if (mode === 'compose' && !state.image) {
        toast('先导入一张壁纸，再切换到构图模式。', { type: 'warn' });
        return;
      }
      state.ui.mode = mode;
      updateModeUI();
      setCursor();
      scheduleSave();
    });
  });

  dom.detectBtn.addEventListener('click', openDetectModal);
  dom.importBtn.addEventListener('click', () => dom.fileInput.click());
  dom.exportBtn.addEventListener('click', openExportModal);
  dom.addScreenBtn.addEventListener('click', addScreenAndFocus);
  dom.addScreenWide.addEventListener('click', addScreenAndFocus);
  dom.contextBtn.addEventListener('click', () => {
    state.ui.showContext = !state.ui.showContext;
    dom.contextBtn.classList.toggle('is-active', state.ui.showContext);
    scheduleCanvas();
    scheduleSave();
  });
  dom.previewBtn.addEventListener('click', openPreview);

  $$('.panel-tab').forEach((button) => {
    button.addEventListener('click', () => {
      state.ui.tab = button.dataset.tab;
      runtime.inspectorScreenId = null;
      renderTabs();
      renderInspector({ force: true });
      scheduleSave();
    });
  });

  dom.screenList.addEventListener('click', (event) => {
    const card = event.target.closest('[data-screen-id]');
    if (!card) return;
    const id = card.dataset.screenId;
    const action = event.target.closest('[data-action]')?.dataset.action;
    if (action === 'toggle') {
      event.stopPropagation();
      toggleScreen(id);
    } else {
      selectScreen(id);
    }
  });

  dom.screenList.addEventListener('dblclick', (event) => {
    const card = event.target.closest('[data-screen-id]');
    if (!card) return;
    selectScreen(card.dataset.screenId);
    const monitor = state.monitors.find((item) => item.id === card.dataset.screenId);
    if (monitor) ensureMonitorVisible(monitor);
  });

  dom.emptyBanner.addEventListener('click', (event) => {
    const action = event.target.closest('[data-empty-action]')?.dataset.emptyAction;
    if (action === 'add') addScreen();
    if (action === 'upload') dom.fileInput.click();
    if (action === 'demo') loadSample();
  });

  dom.fileInput.addEventListener('change', () => {
    const file = dom.fileInput.files?.[0];
    dom.fileInput.value = '';
    if (file) importFile(file);
  });

  dom.zoomInBtn.addEventListener('click', () => zoomByStep(1.22));
  dom.zoomOutBtn.addEventListener('click', () => zoomByStep(1 / 1.22));
  dom.zoomLabel.addEventListener('click', fitView);
  dom.fitBtn.addEventListener('click', fitView);

  dom.canvas.addEventListener('pointerdown', (event) => {
    dom.canvas.setPointerCapture(event.pointerId);
    beginDrag(event);
  });
  dom.canvas.addEventListener('pointermove', moveDrag);
  dom.canvas.addEventListener('pointerup', endDrag);
  dom.canvas.addEventListener('pointercancel', endDrag);
  dom.canvas.addEventListener('pointerleave', () => {
    if (!runtime.drag) {
      runtime.pointer = null;
      setCursor();
    }
  });
  dom.canvas.addEventListener('wheel', handleWheel, { passive: false });
  dom.canvas.addEventListener('dblclick', handleDoubleClick);
  dom.canvas.addEventListener('contextmenu', (event) => event.preventDefault());

  dom.stage.addEventListener('dragover', (event) => {
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
  });
  dom.stage.addEventListener('dragenter', (event) => {
    event.preventDefault();
    dom.dropOverlay.hidden = false;
  });
  dom.stage.addEventListener('dragleave', (event) => {
    if (event.target === dom.stage && !dom.stage.contains(event.relatedTarget)) dom.dropOverlay.hidden = true;
  });
  dom.stage.addEventListener('drop', (event) => {
    event.preventDefault();
    dom.dropOverlay.hidden = true;
    const file = Array.from(event.dataTransfer?.files || []).find((item) => item.type.startsWith('image/'));
    if (file) importFile(file);
    else toast('没有找到可导入的图片。', { type: 'warn' });
  });

  window.addEventListener('paste', (event) => {
    const items = Array.from(event.clipboardData?.items || []);
    const imageItem = items.find((item) => item.type.startsWith('image/'));
    if (imageItem) {
      const file = imageItem.getAsFile();
      if (file) importFile(file);
    }
  });

  window.addEventListener('keydown', (event) => {
    const target = event.target;
    const typing = target instanceof HTMLElement && (
      target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable
    );
    if (event.key === 'Escape') {
      if (!dom.previewOverlay.hidden) {
        closePreview();
        event.preventDefault();
        return;
      }
    }
    if (typing) return;
    if (document.querySelector('dialog[open]')) return;
    if (!dom.previewOverlay.hidden) return;

    if (event.code === 'Space') {
      if (target instanceof HTMLElement && target.closest('button, a')) return;
      runtime.spaceDown = true;
      setCursor();
      event.preventDefault();
      return;
    }
    if (event.key === 'v' || event.key === 'V') {
      if (state.image || state.ui.mode === 'layout') {
        state.ui.mode = 'layout';
        updateModeUI();
        setCursor();
        scheduleSave();
      }
      return;
    }
    if (event.key === 'c' || event.key === 'C') {
      if (state.image) {
        state.ui.mode = 'compose';
        updateModeUI();
        setCursor();
        scheduleSave();
      } else {
        toast('先导入壁纸，再进入构图模式。', { type: 'warn' });
      }
      return;
    }
    if (event.key === 'Delete' || event.key === 'Backspace') {
      if (state.selectedId) {
        deleteScreen(state.selectedId);
        event.preventDefault();
      }
      return;
    }
    if (event.key.startsWith('Arrow')) {
      if (!selectedMonitor()) return;
      const step = event.shiftKey ? 2 : 0.5;
      if (event.key === 'ArrowLeft') nudgeSelected(-step, 0);
      if (event.key === 'ArrowRight') nudgeSelected(step, 0);
      if (event.key === 'ArrowUp') nudgeSelected(0, -step);
      if (event.key === 'ArrowDown') nudgeSelected(0, step);
      event.preventDefault();
      return;
    }
    if (event.key === '0') {
      fitView();
      return;
    }
    if (event.key === '+' || event.key === '=') {
      zoomByStep(1.22);
      return;
    }
    if (event.key === '-') {
      zoomByStep(1 / 1.22);
      return;
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'o') {
      dom.fileInput.click();
      event.preventDefault();
      return;
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'e') {
      openExportModal();
      event.preventDefault();
      return;
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'd') {
      if (state.selectedId) duplicateScreen(state.selectedId);
      event.preventDefault();
    }
  });

  window.addEventListener('keyup', (event) => {
    if (event.code === 'Space') {
      runtime.spaceDown = false;
      setCursor();
    }
  });

  window.addEventListener('blur', () => {
    runtime.spaceDown = false;
    runtime.drag = null;
    runtime.guides = [];
    if (dom.dragTip) dom.dragTip.hidden = true;
    dom.stage.classList.remove('is-dragging');
    setCursor();
    scheduleCanvas();
  });

  window.addEventListener('resize', () => {
    if (!view.userAdjusted) fitView();
    else scheduleCanvas();
    if (!dom.previewOverlay.hidden) {
      requestAnimationFrame(() => {
        drawPreview(dom.previewCanvas, state, { showBorders: dom.previewBorderBtn.classList.contains('is-active') });
      });
    }
    if (!dom.exportModal.open) return;
    requestAnimationFrame(() => drawMini(dom.exportMiniCanvas, state));
  });

  if ('ResizeObserver' in window) {
    const observer = new ResizeObserver(() => {
      if (!view.userAdjusted) fitView();
      else scheduleCanvas();
    });
    observer.observe(dom.stage);
  }

  dom.detectModal.addEventListener('close', () => {
    runtime.detect = { loading: false, monitors: [], selected: new Set(), error: null };
  });
  dom.exportModal.addEventListener('cancel', (event) => {
    if (runtime.exporting) event.preventDefault();
  });
  dom.exportModal.addEventListener('close', () => {
    if (!runtime.exporting) resetExportProgress();
  });
}

/* ------------------------------------------------------------------ */
/* Boot                                                               */
/* ------------------------------------------------------------------ */

function seedManualScreens() {
  const first = createMonitor({
    name: '主屏 27″',
    diagonal: 27,
    ratioW: 16,
    ratioH: 9,
    color: MONITOR_COLORS[0],
    source: 'manual'
  });
  const second = createMonitor({
    name: '副屏 24″',
    diagonal: 24,
    ratioW: 16,
    ratioH: 9,
    color: MONITOR_COLORS[1],
    source: 'manual'
  });
  state.monitors = autoLayoutMonitors([first, second], { gap: 2.4 });
  state.selectedId = state.monitors[0].id;
}

async function bootstrap() {
  Object.assign(dom, {
    saveState: $('#saveState'),
    detectBtn: $('#detectBtn'),
    importBtn: $('#importBtn'),
    exportBtn: $('#exportBtn'),
    addScreenBtn: $('#addScreenBtn'),
    addScreenWide: $('#addScreenWide'),
    screenList: $('#screenList'),
    screenCount: $('#screenCount'),
    statCanvas: $('#statCanvas'),
    statOutput: $('#statOutput'),
    statQuality: $('#statQuality'),
    stage: $('#stage'),
    canvas: $('#stageCanvas'),
    stageBounds: $('#stageBounds'),
    contextBtn: $('#contextBtn'),
    previewBtn: $('#previewBtn'),
    emptyBanner: $('#emptyBanner'),
    stageHint: $('#stageHint'),
    zoomOutBtn: $('#zoomOutBtn'),
    zoomLabel: $('#zoomLabel'),
    zoomInBtn: $('#zoomInBtn'),
    fitBtn: $('#fitBtn'),
    dragTip: $('#dragTip'),
    dropOverlay: $('#dropOverlay'),
    panelBody: $('#panelBody'),
    detectModal: $('#detectModal'),
    detectBody: $('#detectBody'),
    detectStatus: $('#detectStatus'),
    detectRefreshBtn: $('#detectRefreshBtn'),
    detectImportBtn: $('#detectImportBtn'),
    exportModal: $('#exportModal'),
    qualityRange: $('#qualityRange'),
    qualityValue: $('#qualityValue'),
    qualityHint: $('#qualityHint'),
    filenamePrefix: $('#filenamePrefix'),
    exportMiniCanvas: $('#exportMiniCanvas'),
    summaryCanvas: $('#summaryCanvas'),
    summaryCount: $('#summaryCount'),
    summaryPixels: $('#summaryPixels'),
    summaryQuality: $('#summaryQuality'),
    summaryTitle: $('#summaryTitle'),
    summaryNote: $('#summaryNote'),
    exportConfirmBtn: $('#exportConfirmBtn'),
    exportProgress: $('#exportProgress'),
    progressBar: $('#progressBar'),
    progressText: $('#progressText'),
    exportStatus: $('#exportStatus'),
    previewOverlay: $('#previewOverlay'),
    previewCanvas: $('#previewCanvas'),
    previewMeta: $('#previewMeta'),
    previewQuality: $('#previewQuality'),
    previewBorderBtn: $('#previewBorderBtn'),
    fileInput: $('#fileInput'),
    toasts: $('#toasts')
  });

  const saved = loadProject();

  if (STATIC_MODE) {
    dom.detectBtn.title = 'GitHub Pages 静态托管无法读取本机屏幕；请手动添加或在本机运行';
    dom.detectBtn.classList.add('is-static');
  }

  if (!saved) {
    if (STATIC_MODE) {
      seedManualScreens();
      window.setTimeout(() => {
        toast(STATIC_MESSAGE, {
          type: 'warn',
          title: '静态托管模式',
          duration: 7500
        });
      }, 400);
    } else {
      try {
        const data = await fetchDisplays();
        const monitors = (data.monitors || []).map((detected, index) => monitorFromDetected(detected, index));
        if (monitors.length) {
          state.monitors = autoLayoutMonitors(monitors);
          state.selectedId = state.monitors[0].id;
          window.setTimeout(() => {
            toast(`已读取 ${monitors.length} 台本机屏幕的尺寸参数。位置未读取，请自由摆放。`, {
              title: '本机屏幕已就绪',
              duration: 6000
            });
          }, 400);
        } else {
          seedManualScreens();
        }
      } catch (error) {
        seedManualScreens();
        window.setTimeout(() => {
          toast('未能读取本机屏幕，已放置两块示例屏幕。你可以在左侧手动添加。', {
            type: 'warn',
            title: '手动设置模式',
            duration: 5500
          });
        }, 400);
      }
    }
  }

  if (saved?.imageMeta) {
    const record = await dbGetImage();
    if (record?.blob) {
      try {
        await applyImage(record.blob, saved.imageMeta.name || record.name, record.type || record.blob.type, saved.imageMeta);
      } catch (error) {
        console.warn('Could not restore image', error);
        state.image = null;
      }
    }
  }

  if (!state.image) state.ui.mode = 'layout';
  bindStaticEvents();
  wireDialogs();
  renderAll({ forceInspector: true });
  requestAnimationFrame(() => {
    fitView();
    if (state.image) updateImageReadout();
  });

  if (DEMO) {
    if (!state.image) {
      window.setTimeout(() => loadSample(), 350);
    }
  }

  if (!saved) {
    scheduleSave();
  }
}

window.__MURAL = { state, view, runtime, buildExport, renderCanvas, fitView };

bootstrap().catch((error) => {
  console.error(error);
  if (dom.toasts) {
    toast(error.message || '应用初始化失败。', { type: 'error', title: '启动错误', duration: 9000 });
  }
});
