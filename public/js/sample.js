export async function generateSampleWallpaper() {
  const width = 3200;
  const height = 1800;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { alpha: false });

  const sky = ctx.createLinearGradient(0, 0, 0, height);
  sky.addColorStop(0, '#061019');
  sky.addColorStop(0.42, '#0d2430');
  sky.addColorStop(0.72, '#1b2f35');
  sky.addColorStop(1, '#090f13');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, width, height);

  const tealGlow = ctx.createRadialGradient(width * 0.18, height * 0.3, 0, width * 0.18, height * 0.3, width * 0.55);
  tealGlow.addColorStop(0, 'rgba(72, 206, 190, 0.22)');
  tealGlow.addColorStop(0.45, 'rgba(39, 121, 133, 0.09)');
  tealGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = tealGlow;
  ctx.fillRect(0, 0, width, height);

  const sunX = width * 0.69;
  const sunY = height * 0.4;
  const sunGlow = ctx.createRadialGradient(sunX, sunY, 0, sunX, sunY, height * 0.42);
  sunGlow.addColorStop(0, 'rgba(255, 196, 125, 0.48)');
  sunGlow.addColorStop(0.18, 'rgba(255, 137, 92, 0.2)');
  sunGlow.addColorStop(0.5, 'rgba(255, 105, 77, 0.055)');
  sunGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = sunGlow;
  ctx.fillRect(0, 0, width, height);
  ctx.beginPath();
  ctx.arc(sunX, sunY, height * 0.105, 0, Math.PI * 2);
  const sun = ctx.createLinearGradient(0, sunY - height * 0.1, 0, sunY + height * 0.1);
  sun.addColorStop(0, '#ffd29d');
  sun.addColorStop(0.55, '#ffad78');
  sun.addColorStop(1, '#ff7f62');
  ctx.fillStyle = sun;
  ctx.fill();

  // A small companion orb on the left side keeps the wide crop interesting.
  const moonX = width * 0.22;
  const moonY = height * 0.33;
  const moonGlow = ctx.createRadialGradient(moonX, moonY, 0, moonX, moonY, height * 0.18);
  moonGlow.addColorStop(0, 'rgba(176, 255, 227, 0.24)');
  moonGlow.addColorStop(0.4, 'rgba(94, 234, 212, 0.07)');
  moonGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = moonGlow;
  ctx.fillRect(0, 0, width, height);
  ctx.beginPath();
  ctx.arc(moonX, moonY, height * 0.038, 0, Math.PI * 2);
  const moon = ctx.createRadialGradient(
    moonX - height * 0.012,
    moonY - height * 0.014,
    height * 0.002,
    moonX,
    moonY,
    height * 0.04
  );
  moon.addColorStop(0, '#e5fff4');
  moon.addColorStop(0.55, '#9fe8d2');
  moon.addColorStop(1, '#4d9e94');
  ctx.fillStyle = moon;
  ctx.fill();

  // Long, translucent aurora bands.
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  ctx.filter = 'blur(26px)';
  const bands = [
    { color: 'rgba(92, 230, 200, 0.28)', y: 0.27, amp: 0.07, thick: 34 },
    { color: 'rgba(201, 245, 107, 0.18)', y: 0.36, amp: 0.055, thick: 24 },
    { color: 'rgba(255, 154, 103, 0.2)', y: 0.49, amp: 0.045, thick: 30 },
    { color: 'rgba(111, 160, 255, 0.12)', y: 0.2, amp: 0.04, thick: 20 }
  ];
  for (const band of bands) {
    ctx.beginPath();
    ctx.moveTo(-width * 0.1, height * band.y);
    ctx.bezierCurveTo(
      width * 0.22, height * (band.y - band.amp),
      width * 0.52, height * (band.y + band.amp),
      width * 0.78, height * (band.y - band.amp * 0.4)
    );
    ctx.bezierCurveTo(
      width * 0.9, height * (band.y - band.amp * 1.2),
      width * 1.02, height * (band.y + band.amp * 0.7),
      width * 1.1, height * (band.y + band.amp * 0.2)
    );
    ctx.strokeStyle = band.color;
    ctx.lineWidth = band.thick;
    ctx.lineCap = 'round';
    ctx.stroke();
  }
  ctx.restore();

  // Fine horizontal light filaments.
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  for (let i = 0; i < 26; i += 1) {
    const y = height * (0.16 + Math.random() * 0.45);
    const x = width * Math.random() * 0.9;
    const len = width * (0.06 + Math.random() * 0.28);
    const grad = ctx.createLinearGradient(x, y, x + len, y);
    grad.addColorStop(0, 'rgba(255,255,255,0)');
    grad.addColorStop(0.5, `rgba(205, 245, 220, ${0.02 + Math.random() * 0.08})`);
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.strokeStyle = grad;
    ctx.lineWidth = 0.8 + Math.random() * 1.4;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + len, y + (Math.random() - 0.5) * 4);
    ctx.stroke();
  }
  ctx.restore();

  // Dust.
  for (let i = 0; i < 1500; i += 1) {
    const x = Math.random() * width;
    const y = Math.random() * height * 0.72;
    const alpha = Math.random() * 0.32;
    const radius = Math.random() * 1.4 + 0.2;
    ctx.fillStyle = `rgba(225, 246, 230, ${alpha})`;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
  }

  // Layered dunes.
  const duneLayers = [
    { y: 0.68, amp: 0.06, color1: '#17393b', color2: '#0c1f23' },
    { y: 0.79, amp: 0.075, color1: '#102a2c', color2: '#081619' },
    { y: 0.9, amp: 0.06, color1: '#0a1a1c', color2: '#050b0d' }
  ];
  duneLayers.forEach((layer, index) => {
    const yBase = height * layer.y;
    const amp = height * layer.amp;
    const grad = ctx.createLinearGradient(0, yBase - amp, 0, height);
    grad.addColorStop(0, layer.color1);
    grad.addColorStop(1, layer.color2);
    ctx.beginPath();
    ctx.moveTo(0, height);
    ctx.lineTo(0, yBase + amp * 0.2);
    ctx.bezierCurveTo(
      width * 0.12, yBase - amp * 1.1,
      width * 0.25, yBase + amp * 0.8,
      width * 0.4, yBase - amp * 0.35
    );
    ctx.bezierCurveTo(
      width * 0.55, yBase - amp * 1.35,
      width * 0.66, yBase + amp * 0.9,
      width * 0.79, yBase - amp * 0.2
    );
    ctx.bezierCurveTo(
      width * 0.9, yBase - amp * 1.0,
      width * 1.02, yBase + amp * 0.5,
      width, yBase + amp * 0.1
    );
    ctx.lineTo(width, height);
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();

    // Rim light on the first dune.
    if (index === 0) {
      ctx.strokeStyle = 'rgba(255, 168, 116, 0.24)';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  });

  // A soft reflective seam near the bottom.
  const seam = ctx.createLinearGradient(0, height * 0.82, 0, height);
  seam.addColorStop(0, 'rgba(80, 152, 148, 0)');
  seam.addColorStop(0.5, 'rgba(80, 152, 148, 0.06)');
  seam.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = seam;
  ctx.fillRect(0, height * 0.82, width, height * 0.18);

  // Vignette.
  const vignette = ctx.createRadialGradient(width / 2, height / 2, height * 0.2, width / 2, height / 2, width * 0.72);
  vignette.addColorStop(0, 'rgba(0,0,0,0)');
  vignette.addColorStop(0.72, 'rgba(0,0,0,0.08)');
  vignette.addColorStop(1, 'rgba(0,0,0,0.48)');
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, width, height);

  // Grain rendered from a small noise tile to keep it fast.
  const noise = document.createElement('canvas');
  noise.width = 320;
  noise.height = 320;
  const nctx = noise.getContext('2d');
  const image = nctx.createImageData(noise.width, noise.height);
  for (let i = 0; i < image.data.length; i += 4) {
    const value = 90 + Math.random() * 130;
    image.data[i] = value;
    image.data[i + 1] = value;
    image.data[i + 2] = value;
    image.data[i + 3] = Math.random() * 24;
  }
  nctx.putImageData(image, 0, 0);
  ctx.save();
  ctx.globalAlpha = 0.16;
  ctx.globalCompositeOperation = 'overlay';
  const pattern = ctx.createPattern(noise, 'repeat');
  ctx.fillStyle = pattern;
  ctx.fillRect(0, 0, width, height);
  ctx.restore();

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        canvas.width = 1;
        canvas.height = 1;
        if (blob) resolve(blob);
        else reject(new Error('无法生成示例壁纸'));
      },
      'image/jpeg',
      0.93
    );
  });
}
