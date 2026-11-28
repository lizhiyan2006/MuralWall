import {
  clamp,
  getBounds,
  monitorRect,
  outputGuard,
  screenOutput,
  spanOutput,
  sanitizeFilename,
  fileNameForMonitor
} from './geometry.js';
import { createZip } from './zip.js';

const MIME_BY_FORMAT = {
  png: 'image/png',
  jpeg: 'image/jpeg',
  webp: 'image/webp'
};

const EXT_BY_FORMAT = {
  png: 'png',
  jpeg: 'jpg',
  webp: 'webp'
};

function createCanvas(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function fillBackground(ctx, width, height, color) {
  ctx.fillStyle = color || '#080a10';
  ctx.fillRect(0, 0, width, height);
}

function drawScaledImage(ctx, image, originX, originY, density, quality) {
  const scale = quality / 100;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(
    image.el,
    (image.x - originX) * density,
    (image.y - originY) * density,
    image.width * scale,
    image.height * scale
  );
}

function canvasToBlob(canvas, mime, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('图片编码失败，可能是输出尺寸过大。'));
      },
      mime,
      quality
    );
  });
}

async function renderSpan(state, { quality, format }) {
  const output = spanOutput(state, quality);
  if (!output) throw new Error('没有可导出的画布。');
  const guard = outputGuard(output.width, output.height);
  if (guard) throw new Error(guard);

  const canvas = createCanvas(output.width, output.height);
  const ctx = canvas.getContext('2d', { alpha: false });
  fillBackground(ctx, output.width, output.height, state.export.background);
  drawScaledImage(ctx, state.image, output.bounds.x, output.bounds.y, output.density, quality);
  const mime = MIME_BY_FORMAT[format];
  const blob = await canvasToBlob(canvas, mime, format === 'png' ? undefined : quality / 100);
  canvas.width = 1;
  canvas.height = 1;
  return { blob, output };
}

async function renderScreen(state, monitor, { quality, format }) {
  const output = screenOutput(state, monitor, quality);
  if (!output) throw new Error('没有可导出的画面。');
  const guard = outputGuard(output.width, output.height);
  if (guard) throw new Error(guard);

  const canvas = createCanvas(output.width, output.height);
  const ctx = canvas.getContext('2d', { alpha: false });
  fillBackground(ctx, output.width, output.height, state.export.background);
  drawScaledImage(ctx, state.image, output.rect.x, output.rect.y, output.density, quality);
  const mime = MIME_BY_FORMAT[format];
  const blob = await canvasToBlob(canvas, mime, format === 'png' ? undefined : quality / 100);
  canvas.width = 1;
  canvas.height = 1;
  return { blob, output };
}

function buildManifest(state, options, spanMeta, screenMeta) {
  const bounds = getBounds(state.monitors, { enabledOnly: true });
  const enabled = state.monitors.filter((m) => m.enabled !== false);
  return {
    app: 'MURAL 幕界',
    version: 1,
    exportedAt: new Date().toISOString(),
    qualityPercent: options.quality,
    format: options.format,
    scope: options.scope,
    sourceImage: {
      name: state.image.name,
      width: state.image.width,
      height: state.image.height,
      pixelsPerInchInCanvas: Math.round(state.image.scale * 100) / 100
    },
    canvas: bounds
      ? {
          widthCm: Math.round(bounds.w * 2.54 * 10) / 10,
          heightCm: Math.round(bounds.h * 2.54 * 10) / 10,
          widthInches: Math.round(bounds.w * 100) / 100,
          heightInches: Math.round(bounds.h * 100) / 100
        }
      : null,
    span: spanMeta
      ? {
          ...spanMeta,
          archivePath: options.scope === 'both' ? `span/${spanMeta.filename}` : spanMeta.filename
        }
      : null,
    displays: enabled.map((monitor, index) => {
      const rect = monitorRect(monitor);
      const meta = screenMeta[index];
      return {
        index: index + 1,
        name: monitor.name,
        diagonalInches: monitor.diagonal,
        ratio: `${monitor.ratioW}:${monitor.ratioH}`,
        orientation: monitor.orientation,
        nativeResolution: monitor.nativeWidth ? `${monitor.nativeWidth}x${monitor.nativeHeight}` : null,
        positionCm: bounds
          ? {
              x: Math.round((rect.x - bounds.x) * 2.54 * 10) / 10,
              y: Math.round((rect.y - bounds.y) * 2.54 * 10) / 10
            }
          : null,
        sizeCm: {
          w: Math.round(rect.w * 2.54 * 10) / 10,
          h: Math.round(rect.h * 2.54 * 10) / 10
        },
        output: meta
          ? {
              file: meta.filename,
              archivePath: options.scope === 'both' ? `screens/${meta.filename}` : meta.filename,
              width: meta.output.width,
              height: meta.output.height
            }
          : null
      };
    }),
    notes: [
      '屏幕摆放位置由用户在 MURAL 中设置，不是从操作系统读取的排列。',
      '整张全景适合 Windows 背景“跨越”模式；每屏一张适合分别设置各显示器壁纸。',
      '100% 质量为原图裁切比例（1 个源像素对应 1 个输出像素）。'
    ]
  };
}

function buildReadme(state, options, spanMeta, screensMeta) {
  const lines = [];
  lines.push('幕界 MURAL · 多屏壁纸导出包');
  lines.push('='.repeat(38));
  lines.push('');
  lines.push(`导出时间：${new Date().toLocaleString('zh-CN')}`);
  lines.push(`质量：${options.quality}%${options.quality === 100 ? '（原图裁切）' : ''}`);
  lines.push(`格式：${options.format.toUpperCase()}`);
  if (options.scope === 'both') lines.push('目录：span/ 为整张全景，screens/ 为每屏独立图片。');
  lines.push('');
  if (spanMeta) {
    lines.push('【整张全景】');
    lines.push(`文件：${spanMeta.filename}`);
    lines.push(`尺寸：${spanMeta.width} × ${spanMeta.height} px`);
    lines.push('用法：Windows 设置 → 个性化 → 背景 → 选择图片 → 契合度选择“跨越”。');
    lines.push('说明：Windows 会按显示器在系统中的实际排列截取这张图。请让本应用中的屏幕摆放与系统排列方向一致。');
    lines.push('');
  }
  if (screensMeta.length) {
    lines.push('【每屏独立】');
    for (const item of screensMeta) {
      lines.push(`- ${item.filename}  ${item.output.width} × ${item.output.height} px`);
    }
    lines.push('用法：在系统显示设置中为每台显示器分别选择对应图片。');
    lines.push('');
  }
  lines.push('提示：屏幕之间的空白只会出现在壁纸画布上，真实桌面中这部分被显示器边框和墙面遮挡。');
  lines.push('由 MURAL 在本机生成，图片未上传。');
  return lines.join('\r\n');
}

export async function buildExport(state, options, onProgress = () => {}) {
  if (!state.image) throw new Error('请先导入一张壁纸。');
  const enabled = state.monitors.filter((m) => m.enabled !== false);
  if (!enabled.length) throw new Error('至少需要一块启用的屏幕。');

  const quality = clamp(Number(options.quality) || 100, 75, 100);
  const format = MIME_BY_FORMAT[options.format] ? options.format : 'png';
  const scope = ['span', 'screens', 'both'].includes(options.scope) ? options.scope : 'span';
  const extension = EXT_BY_FORMAT[format];
  const prefix = sanitizeFilename(options.prefix || 'mural');
  const settings = { quality, format, scope };
  const spanFilename = `${prefix}-span.${extension}`;

  onProgress({ percent: 5, label: '准备画布…' });
  await new Promise((resolve) => requestAnimationFrame(resolve));

  let span = null;
  let spanMeta = null;
  if (scope === 'span' || scope === 'both') {
    onProgress({ percent: 18, label: '渲染全景画布…' });
    span = await renderSpan(state, settings);
    span.filename = spanFilename;
    spanMeta = {
      filename: spanFilename,
      width: span.output.width,
      height: span.output.height
    };
    onProgress({ percent: 38, label: '全景编码完成' });
  }

  const screens = [];
  if (scope === 'screens' || scope === 'both') {
    for (let i = 0; i < enabled.length; i += 1) {
      onProgress({
        percent: 40 + Math.round((i / Math.max(1, enabled.length)) * 44),
        label: `裁切屏幕 ${i + 1} / ${enabled.length}…`
      });
      const monitor = enabled[i];
      const rendered = await renderScreen(state, monitor, settings);
      const filename = fileNameForMonitor(monitor, i, extension);
      screens.push({ ...rendered, monitor, filename });
    }
  }

  if (span) {
    spanMeta = {
      filename: spanFilename,
      width: span.output.width,
      height: span.output.height
    };
  }

  const manifest = buildManifest(state, settings, spanMeta, screens);
  const readme = buildReadme(state, settings, spanMeta, screens);
  const manifestText = JSON.stringify(manifest, null, 2);

  onProgress({ percent: 91, label: '打包文件…' });
  await new Promise((resolve) => requestAnimationFrame(resolve));

  if (scope === 'span') {
    onProgress({ percent: 100, label: '完成' });
    return {
      blob: span.blob,
      filename: spanFilename,
      count: 1,
      kind: 'span',
      quality,
      format,
      scope
    };
  }

  if (scope === 'screens' && screens.length === 1) {
    const only = screens[0];
    onProgress({ percent: 100, label: '完成' });
    return {
      blob: only.blob,
      filename: only.filename,
      count: 1,
      kind: 'screen',
      quality,
      format,
      scope
    };
  }

  const zipFiles = [];
  const directory = scope === 'both' ? 'span/' : 'screens/';
  if (scope === 'both' && span) {
    zipFiles.push({ name: `${directory}${spanFilename}`, data: new Uint8Array(await span.blob.arrayBuffer()) });
  }
  for (const screen of screens) {
    const folder = scope === 'both' ? 'screens/' : '';
    zipFiles.push({ name: `${folder}${screen.filename}`, data: new Uint8Array(await screen.blob.arrayBuffer()) });
  }
  zipFiles.push({ name: 'manifest.json', data: manifestText });
  zipFiles.push({ name: 'README.txt', data: readme });

  const zip = createZip(zipFiles);
  onProgress({ percent: 100, label: '完成' });
  return {
    blob: zip,
    filename: `${prefix}-wallpapers.zip`,
    count: (scope === 'both' ? 1 : 0) + screens.length,
    kind: 'zip',
    quality,
    format,
    scope
  };
}

export function exportSummaryText(count, kind, format) {
  if (kind === 'zip') return `${count} 个文件 · ZIP`;
  return `1 张 ${format.toUpperCase()} 图片`;
}
