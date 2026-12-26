import { LoadedRasterImage } from '../types/vector';

export type SampleKind = 'geometric-logo' | 'badge-seal' | 'botanical-icon';

/**
 * Programmatically paints a crisp multi-color bitmap icon onto an offscreen canvas
 * (with fallback pure-pixel generator when running inside jsdom tests without 2D canvas).
 */
export function generateSampleBitmap(kind: SampleKind = 'geometric-logo'): LoadedRasterImage {
  const width = 256;
  const height = 256;

  const canvas = typeof document !== 'undefined' ? document.createElement('canvas') : null;
  let ctx: CanvasRenderingContext2D | null = null;
  if (canvas) {
    canvas.width = width;
    canvas.height = height;
    try {
      ctx = canvas.getContext('2d');
    } catch {
      ctx = null;
    }
  }

  if (ctx && canvas) {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, width, height);

    if (kind === 'geometric-logo') {
      // Rounded ink container
      drawRoundedRect(ctx, 28, 28, 200, 200, 44);
      ctx.fillStyle = '#0F172A';
      ctx.fill();

      // Coral geometric wing
      ctx.beginPath();
      ctx.moveTo(72, 168);
      ctx.lineTo(128, 64);
      ctx.lineTo(184, 168);
      ctx.lineTo(152, 168);
      ctx.lineTo(128, 120);
      ctx.lineTo(104, 168);
      ctx.closePath();
      ctx.fillStyle = '#F97316';
      ctx.fill();

      // Cobalt overlapping prism
      ctx.beginPath();
      ctx.arc(128, 154, 34, 0, Math.PI * 2);
      ctx.fillStyle = '#2563EB';
      ctx.fill();

      // Emerald inner accent dot
      ctx.beginPath();
      ctx.arc(128, 154, 14, 0, Math.PI * 2);
      ctx.fillStyle = '#16A34A';
      ctx.fill();

      // Crisp white crown diamond
      ctx.beginPath();
      ctx.moveTo(128, 46);
      ctx.lineTo(142, 60);
      ctx.lineTo(128, 74);
      ctx.lineTo(114, 60);
      ctx.closePath();
      ctx.fillStyle = '#FACC15';
      ctx.fill();
    } else if (kind === 'badge-seal') {
      // Outer ring
      ctx.beginPath();
      ctx.arc(128, 128, 96, 0, Math.PI * 2);
      ctx.fillStyle = '#0F172A';
      ctx.fill();

      ctx.beginPath();
      ctx.arc(128, 128, 76, 0, Math.PI * 2);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();

      // Inner star emblem
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const angle = (i * Math.PI) / 5 - Math.PI / 2;
        const r = i % 2 === 0 ? 54 : 24;
        const x = 128 + Math.cos(angle) * r;
        const y = 128 + Math.sin(angle) * r;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.fillStyle = '#DC2626';
      ctx.fill();

      ctx.beginPath();
      ctx.arc(128, 128, 14, 0, Math.PI * 2);
      ctx.fillStyle = '#0F172A';
      ctx.fill();
    } else {
      // Botanical layered leaf & sun icon
      ctx.beginPath();
      ctx.arc(164, 84, 34, 0, Math.PI * 2);
      ctx.fillStyle = '#F59E0B';
      ctx.fill();

      // Left leaf
      ctx.beginPath();
      ctx.moveTo(128, 210);
      ctx.quadraticCurveTo(44, 174, 68, 86);
      ctx.quadraticCurveTo(136, 108, 128, 210);
      ctx.closePath();
      ctx.fillStyle = '#16A34A';
      ctx.fill();

      // Right leaf
      ctx.beginPath();
      ctx.moveTo(128, 210);
      ctx.quadraticCurveTo(212, 184, 198, 118);
      ctx.quadraticCurveTo(134, 128, 128, 210);
      ctx.closePath();
      ctx.fillStyle = '#0D9488';
      ctx.fill();

      // Stem
      ctx.fillStyle = '#0F172A';
      ctx.fillRect(122, 136, 12, 86);
    }

    const imageData = ctx.getImageData(0, 0, width, height);
    const dataUrl = canvas.toDataURL('image/png');
    const approxBytes = Math.round((dataUrl.length * 3) / 4);
    const labelMap: Record<SampleKind, string> = {
      'geometric-logo': '示例-多色几何徽标.png',
      'badge-seal': '示例-星形印章图标.png',
      'botanical-icon': '示例-生态叶片图标.png',
    };

    return {
      name: labelMap[kind],
      dataUrl,
      width,
      height,
      sourceBytes: approxBytes,
      raster: {
        width,
        height,
        data: imageData.data,
      },
    };
  }

  // Fallback synthetic RGBA buffer for headless jsdom tests
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      let r = 255;
      let g = 255;
      let b = 255;

      if (x >= 32 && x <= 224 && y >= 32 && y <= 224) {
        r = 15;
        g = 23;
        b = 42;
      }
      const dx = x - 128;
      const dy = y - 148;
      if (dx * dx + dy * dy <= 40 * 40) {
        r = 37;
        g = 99;
        b = 235;
      }
      if (dx * dx + dy * dy <= 16 * 16) {
        r = 22;
        g = 163;
        b = 74;
      }
      if (y >= 64 && y <= 120 && Math.abs(x - 128) <= (y - 64) * 0.85) {
        r = 249;
        g = 115;
        b = 22;
      }

      data[idx] = r;
      data[idx + 1] = g;
      data[idx + 2] = b;
      data[idx + 3] = 255;
    }
  }

  return {
    name: '示例-多色几何徽标.png',
    dataUrl:
      'data:image/svg+xml;charset=utf-8,' +
      encodeURIComponent(
        '<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><rect width="256" height="256" fill="#FFFFFF"/><rect x="32" y="32" width="192" height="192" rx="32" fill="#0F172A"/></svg>'
      ),
    width,
    height,
    sourceBytes: 18420,
    raster: { width, height, data },
  };
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}
