/**
 * @fileoverview Glyph alpha-mask rasterizer, hi-res mipmap cache, gamma LUT, and Uint32Array blitter.
 */
(() => {
  'use strict';

  const AM = window.AsciiMagic;

  const IS_LE = (() => {
    const b = new ArrayBuffer(4);
    new Uint32Array(b)[0] = 0x0a0b0c0d;
    return new Uint8Array(b)[0] === 0x0d;
  })();

  /** Pack RGBA bytes into endian-correct 32-bit pixel value. */
  function packRgba(r, g, b, a) {
    return IS_LE
      ? (((a & 255) << 24) | ((b & 255) << 16) | ((g & 255) << 8) | (r & 255)) >>> 0
      : (((r & 255) << 24) | ((g & 255) << 16) | ((b & 255) << 8) | (a & 255)) >>> 0;
  }

  let glyphCacheKey = '';
  const glyphMasks = new Map();
  let hiCacheKey = '';
  const hiGlyphMasks = new Map();
  const glyphScratch = document.createElement('canvas');
  const gsCtx = glyphScratch.getContext('2d', { willReadFrequently: true });

  let gammaValCached = -1;
  const gammaLUT = new Uint8Array(256);

  /** Refresh the 8-bit gamma lookup table whenever `state.gamma` changes. */
  function updateGammaLUT() {
    const { state } = AM;
    if (gammaValCached === state.gamma) return;
    gammaValCached = state.gamma;
    const inv = 1 / Math.max(0.1, state.gamma);
    for (let i = 0; i < 256; i++) {
      gammaLUT[i] = Math.min(255, Math.max(0, Math.round(Math.pow(i / 255, inv) * 255)));
    }
  }

  /** Rasterize one glyph into a cropped alpha coverage mask and tight horizontal fit factor. */
  function buildGlyphEntry(char, fontSize, cw, ch) {
    const { state } = AM;
    const tw = cw + 4, th = ch + 4;
    if (glyphScratch.width !== tw || glyphScratch.height !== th) {
      glyphScratch.width = tw;
      glyphScratch.height = th;
    }
    gsCtx.clearRect(0, 0, tw, th);
    gsCtx.font = `${state.fontWeight} ${fontSize}px ${state.fontFamily}`;
    gsCtx.textAlign = 'center';
    gsCtx.textBaseline = 'middle';
    gsCtx.fillStyle = '#ffffff';
    gsCtx.fillText(char, tw * 0.5, th * 0.5 + fontSize * 0.04);
    const data = gsCtx.getImageData(0, 0, tw, th).data;
    const mask = new Uint8Array(tw * th);
    let minX = tw, minY = th, maxX = -1, maxY = -1;
    for (let py = 0; py < th; py++) {
      for (let px = 0; px < tw; px++) {
        const a = data[(py * tw + px) * 4 + 3];
        if (a > 0) {
          mask[py * tw + px] = a;
          if (px < minX) minX = px;
          if (px > maxX) maxX = px;
          if (py < minY) minY = py;
          if (py > maxY) maxY = py;
        }
      }
    }
    return maxX < minX
      ? { empty: true, customFit: 1 }
      : {
          empty: false,
          tw,
          th,
          minX,
          minY,
          maxX,
          maxY,
          bw: maxX - minX + 1,
          bh: maxY - minY + 1,
          customFit: cw > 2 ? Math.min(1, (cw - 0.8) / Math.max(1, maxX - minX + 1)) : 1,
          mask
        };
  }

  /** Retrieve or cache standard-size glyph coverage mask. */
  function getGlyphMask(char, fontSize, cw, ch) {
    const { state } = AM;
    const key = `${state.fontFamily}|${state.fontWeight}|${fontSize}|${cw}|${ch}`;
    if (key !== glyphCacheKey) {
      glyphCacheKey = key;
      glyphMasks.clear();
    }
    let entry = glyphMasks.get(char);
    if (!entry) {
      if (glyphMasks.size > 400) glyphMasks.clear();
      entry = buildGlyphEntry(char, fontSize, cw, ch);
      glyphMasks.set(char, entry);
    }
    return entry;
  }

  /** Retrieve or cache high-resolution glyph mipmap for zoom animations. */
  function getHiGlyphMask(char, mipPx) {
    const { state } = AM;
    const fontKey = `${state.fontFamily}|${state.fontWeight}`;
    if (fontKey !== hiCacheKey) {
      hiCacheKey = fontKey;
      hiGlyphMasks.clear();
    }
    const key = `${mipPx}|${char}`;
    let entry = hiGlyphMasks.get(key);
    if (!entry) {
      if (hiGlyphMasks.size > 500) hiGlyphMasks.clear();
      const hCw = Math.max(6, Math.round(mipPx * state.charAspect));
      const hCh = Math.max(8, Math.round(mipPx * state.lineHeight));
      entry = buildGlyphEntry(char, mipPx, hCw, hCh);
      hiGlyphMasks.set(key, entry);
    }
    return entry;
  }

  /** Composite a cached glyph alpha mask onto `buf32` at `(cx, cy)` with RGB color, opacity, and scale. */
  function blitGlyph(buf32, w, h, glyph, cx, cy, r, g, b, alphaMult, scale, opaqueBg) {
    if (glyph.empty || alphaMult <= 0.015) return;
    const ri = r < 0 ? 0 : r > 255 ? 255 : (r | 0);
    const gi = g < 0 ? 0 : g > 255 ? 255 : (g | 0);
    const bi = b < 0 ? 0 : b > 255 ? 255 : (b | 0);
    const aScale = Math.max(0, Math.min(1, alphaMult));
    const mask = glyph.mask;
    const tw = glyph.tw;
    const minX = glyph.minX, minY = glyph.minY, bw = glyph.bw, bh = glyph.bh;
    const halfTw = tw * 0.5, halfTh = glyph.th * 0.5;

    if (Math.abs(scale - 1) <= 0.02) {
      const dstX0 = Math.round(cx - halfTw) + minX;
      const dstY0 = Math.round(cy - halfTh) + minY;
      const xStart = dstX0 < 0 ? -dstX0 : 0;
      const yStart = dstY0 < 0 ? -dstY0 : 0;
      const xEnd = dstX0 + bw > w ? w - dstX0 : bw;
      const yEnd = dstY0 + bh > h ? h - dstY0 : bh;
      if (xStart >= xEnd || yStart >= yEnd) return;

      const opaquePack = packRgba(ri, gi, bi, 255);
      for (let sy = yStart; sy < yEnd; sy++) {
        const mRow = (minY + sy) * tw + minX;
        const dRow = (dstY0 + sy) * w + dstX0;
        for (let sx = xStart; sx < xEnd; sx++) {
          const ga = mask[mRow + sx];
          if (ga === 0) continue;
          const a = aScale >= 0.995 ? ga : ((ga * aScale + 0.5) | 0);
          if (a <= 2) continue;
          const di = dRow + sx;
          if (a >= 253) {
            buf32[di] = opaquePack;
          } else if (opaqueBg) {
            const dst = buf32[di];
            const inv = 255 - a;
            const dr = IS_LE ? (dst & 255) : ((dst >>> 24) & 255);
            const dg = IS_LE ? ((dst >>> 8) & 255) : ((dst >>> 16) & 255);
            const db = IS_LE ? ((dst >>> 16) & 255) : ((dst >>> 8) & 255);
            buf32[di] = packRgba((dr * inv + ri * a + 128) >> 8, (dg * inv + gi * a + 128) >> 8, (db * inv + bi * a + 128) >> 8, 255);
          } else {
            const dst = buf32[di];
            if (dst === 0) {
              buf32[di] = packRgba(ri, gi, bi, a);
            } else {
              const sa = a / 255;
              const da = ((IS_LE ? (dst >>> 24) : dst) & 255) / 255;
              const outA = sa + da * (1 - sa);
              const dr = IS_LE ? (dst & 255) : ((dst >>> 24) & 255);
              const dg = IS_LE ? ((dst >>> 8) & 255) : ((dst >>> 16) & 255);
              const db = IS_LE ? ((dst >>> 16) & 255) : ((dst >>> 8) & 255);
              const wDst = da * (1 - sa);
              buf32[di] = packRgba((ri * sa + dr * wDst) / outA, (gi * sa + dg * wDst) / outA, (bi * sa + db * wDst) / outA, outA * 255);
            }
          }
        }
      }
      return;
    }

    if (scale < 0.08) return;
    const sw = Math.max(1, Math.round(bw * scale));
    const sh = Math.max(1, Math.round(bh * scale));
    const dstX0 = Math.round(cx - (halfTw - minX) * scale);
    const dstY0 = Math.round(cy - (halfTh - minY) * scale);
    const xStart = dstX0 < 0 ? -dstX0 : 0;
    const yStart = dstY0 < 0 ? -dstY0 : 0;
    const xEnd = dstX0 + sw > w ? w - dstX0 : sw;
    const yEnd = dstY0 + sh > h ? h - dstY0 : sh;
    if (xStart >= xEnd || yStart >= yEnd) return;

    const invS = 1 / scale;
    const opaquePack = packRgba(ri, gi, bi, 255);
    for (let sy = yStart; sy < yEnd; sy++) {
      const my = minY + Math.min(bh - 1, (sy * invS) | 0);
      const mRow = my * tw + minX;
      const dRow = (dstY0 + sy) * w + dstX0;
      for (let sx = xStart; sx < xEnd; sx++) {
        const mx = Math.min(bw - 1, (sx * invS) | 0);
        const ga = mask[mRow + mx];
        if (ga === 0) continue;
        const a = aScale >= 0.995 ? ga : ((ga * aScale + 0.5) | 0);
        if (a <= 2) continue;
        const di = dRow + sx;
        if (a >= 253) {
          buf32[di] = opaquePack;
        } else if (opaqueBg) {
          const dst = buf32[di];
          const inv = 255 - a;
          const dr = IS_LE ? (dst & 255) : ((dst >>> 24) & 255);
          const dg = IS_LE ? ((dst >>> 8) & 255) : ((dst >>> 16) & 255);
          const db = IS_LE ? ((dst >>> 16) & 255) : ((dst >>> 8) & 255);
          buf32[di] = packRgba((dr * inv + ri * a + 128) >> 8, (dg * inv + gi * a + 128) >> 8, (db * inv + bi * a + 128) >> 8, 255);
        } else {
          const dst = buf32[di];
          if (dst === 0) {
            buf32[di] = packRgba(ri, gi, bi, a);
          } else {
            const sa = a / 255;
            const da = ((IS_LE ? (dst >>> 24) : dst) & 255) / 255;
            const outA = sa + da * (1 - sa);
            const dr = IS_LE ? (dst & 255) : ((dst >>> 24) & 255);
            const dg = IS_LE ? ((dst >>> 8) & 255) : ((dst >>> 16) & 255);
            const db = IS_LE ? ((dst >>> 16) & 255) : ((dst >>> 8) & 255);
            const wDst = da * (1 - sa);
            buf32[di] = packRgba((ri * sa + dr * wDst) / outA, (gi * sa + dg * wDst) / outA, (bi * sa + db * wDst) / outA, outA * 255);
          }
        }
      }
    }
  }

  Object.assign(AM.engine, {
    IS_LE,
    packRgba,
    gammaLUT,
    updateGammaLUT,
    buildGlyphEntry,
    getGlyphMask,
    getHiGlyphMask,
    blitGlyph
  });
})();
