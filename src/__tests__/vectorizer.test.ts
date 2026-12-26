import { describe, expect, it } from 'vitest';
import {
  applyPaletteOverridesToResult,
  vectorizeImageData,
} from '../engine/vectorizer';
import { BUILTIN_PRESETS } from '../engine/presets';
import { RawImageInput, VectorizeOptions } from '../types/vector';

function makeSyntheticMultiColorRaster(width = 64, height = 64): RawImageInput {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      // White background
      let r = 255;
      let g = 255;
      let b = 255;
      // Red square on left
      if (x >= 6 && x < 28 && y >= 10 && y < 54) {
        r = 220;
        g = 38;
        b = 38;
      }
      // Blue circle on right
      const dx = x - 44;
      const dy = y - 32;
      if (dx * dx + dy * dy <= 14 * 14) {
        r = 37;
        g = 99;
        b = 235;
      }
      // Single-pixel noise speckle
      if (x === 2 && y === 2) {
        r = 15;
        g = 23;
        b = 42;
      }
      data[idx] = r;
      data[idx + 1] = g;
      data[idx + 2] = b;
      data[idx + 3] = 255;
    }
  }
  return { width, height, data };
}

describe('Pure TS Offline Vectorization Engine', () => {
  it('vectorizes a multi-color bitmap into valid multi-path SVG with accurate metrics', () => {
    const raster = makeSyntheticMultiColorRaster();
    const opts: VectorizeOptions = {
      ...BUILTIN_PRESETS[0].options,
      colorCount: 4,
      filterSpeckle: 5,
      ignoreWhiteBackground: true,
    };

    const result = vectorizeImageData(raster, opts);

    expect(result.svg.startsWith('<svg')).toBe(true);
    expect(result.svg.endsWith('</svg>')).toBe(true);
    expect(result.svg).toContain('viewBox="0 0 64 64"');
    expect(result.svg).toContain('<path');
    expect(result.pathCount).toBeGreaterThanOrEqual(2);
    expect(result.nodeCount).toBeGreaterThan(6);
    expect(result.svgBytes).toBeGreaterThan(100);
    expect(result.palette.length).toBeGreaterThanOrEqual(2);
  });

  it('filters out small speckles when filterSpeckle threshold increases', () => {
    const raster = makeSyntheticMultiColorRaster();
    const withSpeckle = vectorizeImageData(raster, {
      ...BUILTIN_PRESETS[0].options,
      colorCount: 4,
      filterSpeckle: 1,
      ignoreWhiteBackground: true,
    });
    const withoutSpeckle = vectorizeImageData(raster, {
      ...BUILTIN_PRESETS[0].options,
      colorCount: 4,
      filterSpeckle: 10,
      ignoreWhiteBackground: true,
    });

    expect(withSpeckle.pathCount).toBeGreaterThan(withoutSpeckle.pathCount);
  });

  it('supports binary contour mode and polygon vs spline curve fitting', () => {
    const raster = makeSyntheticMultiColorRaster();
    const binarySpline = vectorizeImageData(raster, {
      colorMode: 'binary',
      curveMode: 'spline',
      colorCount: 2,
      binaryThreshold: 200,
      filterSpeckle: 5,
      cornerThreshold: 60,
      smoothness: 65,
      ignoreWhiteBackground: true,
    });
    const binaryPoly = vectorizeImageData(raster, {
      colorMode: 'binary',
      curveMode: 'polygon',
      colorCount: 2,
      binaryThreshold: 200,
      filterSpeckle: 5,
      cornerThreshold: 60,
      smoothness: 65,
      ignoreWhiteBackground: true,
    });

    expect(binarySpline.palette.length).toBe(1);
    expect(binarySpline.palette[0].hex).toBe('#0F172A');
    expect(binarySpline.svg).toContain('Q');
    expect(binaryPoly.svg).not.toContain('Q');
  });

  it('recolors SVG paths via palette overrides', () => {
    const raster = makeSyntheticMultiColorRaster();
    const base = vectorizeImageData(raster, BUILTIN_PRESETS[0].options);
    const firstHex = base.palette[0].hex;
    const recolored = applyPaletteOverridesToResult(base, {
      [firstHex]: '#16A34A',
    });

    expect(recolored.svg).toContain('fill="#16A34A"');
    expect(recolored.palette[0].displayHex).toBe('#16A34A');
  });
});
