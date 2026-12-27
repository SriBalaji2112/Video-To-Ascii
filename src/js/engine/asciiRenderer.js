/**
 * @fileoverview Core ASCII frame converter, color grading pipeline, transforms, and text extraction.
 */
(() => {
  'use strict';

  const AM = window.AsciiMagic;
  const { $, hexToRgb } = AM.core;
  const { RAMPS, ASPECT_RATIOS, MAX_GRID_CELLS } = AM.config;

  let outImgData = null, outBuf32 = null;
  let glyphImgData = null, glyphBuf32 = null;
  let tintImageData = null;
  let lumaBuffer = new Float32Array(0);
  let edgeBuffer = new Float32Array(0);

  /** Resolve active media source element and intrinsic pixel dimensions. */
  function getActiveSource() {
    const { state, dom } = AM;
    if (state.sourceType === 'video' || state.sourceType === 'webcam') {
      if (dom.video.readyState < 2 || !dom.video.videoWidth) return null;
      return { el: dom.video, sw: dom.video.videoWidth, sh: dom.video.videoHeight };
    }
    if (state.sourceType === 'image') {
      if (!dom.stillImg.complete || !dom.stillImg.naturalWidth) return null;
      return { el: dom.stillImg, sw: dom.stillImg.naturalWidth, sh: dom.stillImg.naturalHeight };
    }
    return { el: dom.demoCanvas, sw: dom.demoCanvas.width, sh: dom.demoCanvas.height };
  }

  /** Apply one translate/rotate/scale transform step around canvas center. */
  function applyCanvasStep(targetCtx, w, h, step) {
    if (!step) return;
    const sc = (step.scale ?? 100) / 100;
    const px = step.posX || 0;
    const py = step.posY || 0;
    const rot = step.rotate || 0;
    if (sc === 1 && px === 0 && py === 0 && rot === 0) return;
    targetCtx.translate(w * 0.5 + (px / 100) * w, h * 0.5 + (py / 100) * h);
    if (rot !== 0) targetCtx.rotate((rot * Math.PI) / 180);
    if (sc !== 1) targetCtx.scale(sc, sc);
    targetCtx.translate(-w * 0.5, -h * 0.5);
  }

  /** Check whether a transform object modifies scale, position, or rotation. */
  function hasNonIdentityStep(step) {
    if (!step) return false;
    return (step.scale ?? 100) !== 100 || (step.posX || 0) !== 0 || (step.posY || 0) !== 0 || (step.rotate || 0) !== 0;
  }

  /** Contain-fit and transform `srcEl` (including Re-ASCII `baseTfs`, flips, and layer transform `tf`). */
  function drawTransformedSource(targetCtx, srcEl, w, h, tf = null, srcW = 0, srcH = 0, fillBg = true, baseTfs = null) {
    const { state } = AM;
    const sw = srcW || srcEl.videoWidth || srcEl.naturalWidth || srcEl.width || w;
    const sh = srcH || srcEl.videoHeight || srcEl.naturalHeight || srcEl.height || h;
    const fit = Math.min(w / Math.max(1, sw), h / Math.max(1, sh));
    const drawW = sw * fit;
    const drawH = sh * fit;
    const hasBase = Boolean(baseTfs && baseTfs.length > 0);
    const needContainPad = Math.abs(drawW - w) > 0.5 || Math.abs(drawH - h) > 0.5;
    const needTransform = state.flipH || state.flipV || hasNonIdentityStep(tf) || hasBase || needContainPad;

    targetCtx.save();
    if (needTransform) {
      if (fillBg) {
        targetCtx.fillStyle = '#000';
        targetCtx.fillRect(0, 0, w, h);
      }
      if (state.flipH || state.flipV) {
        targetCtx.translate(w * 0.5, h * 0.5);
        targetCtx.scale(state.flipH ? -1 : 1, state.flipV ? -1 : 1);
        targetCtx.translate(-w * 0.5, -h * 0.5);
      }
      applyCanvasStep(targetCtx, w, h, tf);
      if (hasBase) {
        for (let i = baseTfs.length - 1; i >= 0; i--) {
          applyCanvasStep(targetCtx, w, h, baseTfs[i]);
        }
      }
      targetCtx.drawImage(srcEl, (w - drawW) * 0.5, (h - drawH) * 0.5, drawW, drawH);
    } else {
      targetCtx.drawImage(srcEl, 0, 0, w, h);
    }
    targetCtx.restore();
  }

  /** Map cell palette mode & graded RGB into final character ink color. */
  function computeCellRgb(p, tintPx, effLight, customCount, strength, shRgb, hiRgb, inkRgb, bgRgb) {
    const { state } = AM;
    const k = customCount
      ? Math.min(1.2, (0.28 + effLight * 0.84) * strength)
      : Math.min(1.2, (0.35 + effLight * 0.75) * strength);
    let tr, tg, tb;
    switch (state.colorMode) {
      case 'rgb': {
        const mult = state.invert ? Math.max(0.45, effLight * 1.1) : Math.min(1.15, strength * (customCount ? (0.32 + effLight * 0.82) : 1));
        tr = tintPx[p] * mult; tg = tintPx[p + 1] * mult; tb = tintPx[p + 2] * mult;
        break;
      }
      case 'mono': tr = tg = tb = 245 * k; break;
      case 'green': tr = 35 * k; tg = 255 * k; tb = 105 * k; break;
      case 'amber': tr = 255 * k; tg = 176 * k; tb = 16 * k; break;
      case 'cyan': tr = 45 * k; tg = 228 * k; tb = 255 * k; break;
      case 'duotone': {
        const tMix = Math.min(1, Math.max(0, effLight));
        tr = (shRgb[0] + (hiRgb[0] - shRgb[0]) * tMix) * Math.min(1.15, strength);
        tg = (shRgb[1] + (hiRgb[1] - shRgb[1]) * tMix) * Math.min(1.15, strength);
        tb = (shRgb[2] + (hiRgb[2] - shRgb[2]) * tMix) * Math.min(1.15, strength);
        break;
      }
      case 'custom':
        if (state.invert) {
          const fade = 1 - Math.min(1, effLight * 1.15);
          tr = inkRgb[0] + (bgRgb[0] - inkRgb[0]) * fade;
          tg = inkRgb[1] + (bgRgb[1] - inkRgb[1]) * fade;
          tb = inkRgb[2] + (bgRgb[2] - inkRgb[2]) * fade;
        } else {
          tr = inkRgb[0] * k; tg = inkRgb[1] * k; tb = inkRgb[2] * k;
        }
        break;
      default:
        tr = tintPx[p]; tg = tintPx[p + 1]; tb = tintPx[p + 2];
    }
    return [
      tr < 0 ? 0 : tr > 255 ? 255 : tr,
      tg < 0 ? 0 : tg > 255 ? 255 : tg,
      tb < 0 ? 0 : tb > 255 ? 255 : tb
    ];
  }

  /** Render the current video/demo/image/webcam frame into the Program Monitor canvases. */
  function renderFrame() {
    const src = getActiveSource();
    if (!src) return;

    const { state, runtime, dom, engine, ui } = AM;
    const {
      out, ctx, compareCanvas, cctx, smallCanvas, sctx,
      glyphCanvas, gctx, tintCanvas, tctx, bloomCanvas, bctx, scanPattern
    } = dom;
    const {
      getClipAtTime, evalClipValues, gammaLUT, updateGammaLUT,
      getGlyphMask, getHiGlyphMask, blitGlyph, applyCellAnimation, zoomMeta
    } = engine;

    const clipInfo = state.sourceType === 'webcam' ? null : getClipAtTime(state.currentTime);
    const baseTfs = clipInfo && clipInfo.clip && clipInfo.clip.baseTfs ? clipInfo.clip.baseTfs : null;
    const kVals = clipInfo ? evalClipValues(clipInfo.clip, clipInfo.localT) : {
      scale: 100, posX: 0, posY: 0, rotate: 0, opacity: 100,
      origScale: 100, origPosX: 0, origPosY: 0, origRotate: 0, origOpacity: 100,
      charSize: state.charSize, brightness: state.brightness, contrast: state.contrast,
      highlights: state.highlights, saturation: state.saturation, glowAmount: state.glowAmount
    };
    const origTf = {
      scale: kVals.origScale ?? 100,
      posX: kVals.origPosX ?? 0,
      posY: kVals.origPosY ?? 0,
      rotate: kVals.origRotate ?? 0,
      opacity: kVals.origOpacity ?? 100
    };
    const origAlpha = Math.max(0, Math.min(1, origTf.opacity / 100));
    const opAlpha = Math.max(0, Math.min(1, kVals.opacity / 100));

    let w = src.sw, h = src.sh;
    const targetAr = ASPECT_RATIOS[state.aspectRatio];
    if (targetAr) {
      const cap = state.maxDim > 0 ? state.maxDim : Math.max(src.sw, src.sh);
      if (targetAr >= 1) {
        w = Math.max(64, Math.round(cap / 2) * 2);
        h = Math.max(64, Math.round(cap / targetAr / 2) * 2);
      } else {
        h = Math.max(64, Math.round(cap / 2) * 2);
        w = Math.max(64, Math.round((cap * targetAr) / 2) * 2);
      }
    } else if (state.maxDim > 0 && Math.max(w, h) > state.maxDim) {
      const s = state.maxDim / Math.max(w, h);
      w = Math.max(64, Math.round(w * s));
      h = Math.max(64, Math.round(h * s));
    }

    if (out.width !== w || out.height !== h) {
      out.width = w;
      out.height = h;
      compareCanvas.width = w;
      compareCanvas.height = h;
      glyphCanvas.width = w;
      glyphCanvas.height = h;
      outImgData = ctx.createImageData(w, h);
      outBuf32 = new Uint32Array(outImgData.data.buffer);
      glyphImgData = gctx.createImageData(w, h);
      glyphBuf32 = new Uint32Array(glyphImgData.data.buffer);
      runtime.stageW = w;
      runtime.stageH = h;
      if (ui.layoutStage) ui.layoutStage();
      const resTxt = `${w}×${h}`;
      if (resTxt !== runtime.lastHudRes) {
        runtime.lastHudRes = resTxt;
        $('hudRes').textContent = resTxt;
      }
    }

    if (state.viewMode === 'orig') {
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, w, h);
      ctx.save();
      ctx.globalAlpha = origAlpha;
      drawTransformedSource(ctx, src.el, w, h, origTf, src.sw, src.sh, true, baseTfs);
      ctx.restore();
      return;
    }

    if (state.viewMode === 'split') {
      cctx.fillStyle = '#000';
      cctx.fillRect(0, 0, w, h);
      cctx.save();
      cctx.globalAlpha = origAlpha;
      drawTransformedSource(cctx, src.el, w, h, origTf, src.sw, src.sh, true, baseTfs);
      cctx.restore();
    }

    let fontSize = Math.max(4, Math.min(28, Math.round(kVals.charSize)));
    let cw = Math.max(2, Math.round(fontSize * state.charAspect));
    let ch = Math.max(3, Math.round(fontSize * state.lineHeight));
    let cols = Math.max(1, Math.ceil(w / cw));
    let rows = Math.max(1, Math.ceil(h / ch));
    if (cols * rows > MAX_GRID_CELLS) {
      const kScale = Math.sqrt((cols * rows) / MAX_GRID_CELLS);
      fontSize = Math.min(28, Math.ceil(fontSize * kScale));
      cw = Math.max(2, Math.round(fontSize * state.charAspect));
      ch = Math.max(3, Math.round(fontSize * state.lineHeight));
      cols = Math.max(1, Math.ceil(w / cw));
      rows = Math.max(1, Math.ceil(h / ch));
    }
    const total = cols * rows;
    const gridTxt = `${cols}×${rows}`;
    if (gridTxt !== runtime.lastHudGrid) {
      runtime.lastHudGrid = gridTxt;
      $('hudGrid').textContent = gridTxt;
    }

    if (smallCanvas.width !== cols || smallCanvas.height !== rows) {
      smallCanvas.width = cols;
      smallCanvas.height = rows;
      tintCanvas.width = cols;
      tintCanvas.height = rows;
      tintImageData = tctx.createImageData(cols, rows);
      lumaBuffer = new Float32Array(total);
      edgeBuffer = new Float32Array(total);
    }

    sctx.save();
    sctx.clearRect(0, 0, cols, rows);
    sctx.fillStyle = '#000';
    sctx.fillRect(0, 0, cols, rows);
    sctx.scale(1 / cw, 1 / ch);
    drawTransformedSource(sctx, src.el, w, h, null, src.sw, src.sh, false, baseTfs);
    sctx.restore();
    const px = sctx.getImageData(0, 0, cols, rows).data;

    updateGammaLUT();
    const bOff = kVals.brightness * 2.55;
    const cRaw = Math.max(-254, Math.min(254, kVals.contrast * 2.55));
    const cFactor = (259 * (cRaw + 255)) / (255 * (259 - cRaw));
    const hlAdj = (kVals.highlights ?? 0) / 100;
    const sat = kVals.saturation / 100;

    const customChars = state.ramp === 'custom'
      ? Array.from(state.customText.replace(/\s+/g, ''))
      : [];
    const rampStr = customChars.length ? '' : (RAMPS[state.ramp] || RAMPS.standard);
    const rampLen = customChars.length || rampStr.length;

    const tintPx = tintImageData.data;
    const shRgb = hexToRgb(state.shadowColor);
    const hiRgb = hexToRgb(state.highlightColor);
    const inkRgb = hexToRgb(state.customInkColor);
    const bgRgb = hexToRgb(state.bgColor);
    const strength = state.colorStrength / 100;

    for (let i = 0, p = 0; i < total; i++, p += 4) {
      let r = gammaLUT[px[p]];
      let g = gammaLUT[px[p + 1]];
      let b = gammaLUT[px[p + 2]];

      if (bOff !== 0) { r += bOff; g += bOff; b += bOff; }
      if (kVals.contrast !== 0) {
        r = cFactor * (r - 128) + 128;
        g = cFactor * (g - 128) + 128;
        b = cFactor * (b - 128) + 128;
      }
      if (hlAdj !== 0) {
        const lum0 = Math.max(0, Math.min(1, (0.299 * r + 0.587 * g + 0.114 * b) / 255));
        const tH = Math.max(0, (lum0 - 0.15) / 0.85);
        const wH = tH * tH * (3 - 2 * tH);
        if (wH > 0) {
          if (hlAdj > 0) {
            const hlMult = 1 + hlAdj * 0.72 * wH;
            const hlLift = hlAdj * 32 * wH;
            r = r * hlMult + hlLift;
            g = g * hlMult + hlLift;
            b = b * hlMult + hlLift;
          } else {
            const hlMult = Math.max(0.28, 1 + hlAdj * 0.65 * wH);
            r *= hlMult;
            g *= hlMult;
            b *= hlMult;
          }
        }
      }
      const luma = 0.299 * r + 0.587 * g + 0.114 * b;
      if (sat !== 1) {
        r = luma + (r - luma) * sat;
        g = luma + (g - luma) * sat;
        b = luma + (b - luma) * sat;
      }
      r = r < 0 ? 0 : r > 255 ? 255 : r;
      g = g < 0 ? 0 : g > 255 ? 255 : g;
      b = b < 0 ? 0 : b > 255 ? 255 : b;

      tintPx[p] = r; tintPx[p + 1] = g; tintPx[p + 2] = b; tintPx[p + 3] = 255;
      lumaBuffer[i] = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    }

    const edgeWeight = state.edgeBoost / 100;
    if (edgeWeight > 0 && cols > 2 && rows > 2) {
      for (let y = 1; y < rows - 1; y++) {
        const rowOff = y * cols;
        for (let x = 1; x < cols - 1; x++) {
          const i = rowOff + x;
          const tl = lumaBuffer[i - cols - 1], t = lumaBuffer[i - cols], tr = lumaBuffer[i - cols + 1];
          const l = lumaBuffer[i - 1], r = lumaBuffer[i + 1];
          const bl = lumaBuffer[i + cols - 1], b = lumaBuffer[i + cols], br = lumaBuffer[i + cols + 1];
          const gx = -tl + tr - 2 * l + 2 * r - bl + br;
          const gy = -tl - 2 * t - tr + bl + 2 * b + br;
          edgeBuffer[i] = Math.min(1, Math.hypot(gx, gy) * 0.75);
        }
      }
    }

    const cut = state.threshold / 100;
    const animT = state.sourceType === 'webcam' ? (performance.now() / 1000) % Math.max(1, state.duration) : state.currentTime;
    const hasAnim = state.animations.some(seg =>
      (animT >= seg.start && animT <= seg.start + seg.duration) ||
      (seg.hideOutside && (animT < seg.start || animT > seg.start + seg.duration))
    );
    const camSc = kVals.scale / 100;
    const camOffX = (kVals.posX / 100) * w;
    const camOffY = (kVals.posY / 100) * h;
    const camRot = kVals.rotate;
    const usePostTransform = camRot !== 0 || camSc < 0.96;

    const effGlow = kVals.glowAmount;
    const hasPostFx = state.bgGhost > 0 || (effGlow > 0 && !state.invert) || state.scanlines > 0 || Boolean(state.watermarkText.trim());
    const directMode = !hasPostFx && !usePostTransform;
    const targetBuf32 = directMode ? outBuf32 : glyphBuf32;

    if (directMode) {
      targetBuf32.fill(engine.packRgba(bgRgb[0], bgRgb[1], bgRgb[2], 255));
    } else {
      targetBuf32.fill(0);
    }

    const halfCw = cw * 0.5, halfCh = ch * 0.5;
    if (hasAnim) {
      if (customChars.length > 0) {
        const L = customChars.length;
        const midY = Math.floor(rows * 0.5);
        const midX = Math.floor(cols * 0.5);
        let bestX = Math.max(0, midX - Math.floor(L * 0.5));
        let bestY = midY;
        let bestScore = -1;
        const y0 = Math.max(0, midY - 6), y1 = Math.min(rows - 1, midY + 6);
        const x0 = Math.max(0, midX - L * 2), x1 = Math.min(cols - L, midX + L * 2);
        for (let ry = y0; ry <= y1; ry++) {
          for (let rx = x0; rx <= x1; rx++) {
            if ((ry * cols + rx) % L !== 0) continue;
            let sc = 0;
            for (let k = 0; k < L; k++) {
              const lm = lumaBuffer[ry * cols + rx + k];
              sc += state.invert ? (1 - lm) : lm;
            }
            if (sc > bestScore) { bestScore = sc; bestX = rx; bestY = ry; }
          }
        }
        zoomMeta.ox = (bestX + (L - 1) * 0.5) * cw + halfCw;
        zoomMeta.oy = bestY * ch + halfCh;
        zoomMeta.maxZoom = Math.max(3.5, Math.min(11.0, (w * 0.68) / Math.max(12, L * cw)));
      } else {
        zoomMeta.ox = w * 0.5;
        zoomMeta.oy = h * 0.5;
        zoomMeta.maxZoom = 7.5;
      }
    }

    const cellState = hasAnim ? { dx: 0, dy: 0, scale: 1, alpha: 1, char: ' ', r: 255, g: 255, b: 255, visible: true } : null;

    if (opAlpha > 0.015) {
      for (let y = 0; y < rows; y++) {
        const cyBase = y * ch + halfCh;
        for (let x = 0; x < cols; x++) {
          const idx = y * cols + x;
          const p = idx * 4;
          let light = lumaBuffer[idx];
          if (edgeWeight > 0) light = Math.min(1, light + edgeBuffer[idx] * edgeWeight * 0.85);
          const effLight = state.invert ? 1 - light : light;
          if (effLight < cut) continue;

          const char = customChars.length
            ? customChars[idx % customChars.length]
            : rampStr[Math.min(rampLen - 1, Math.round(effLight * (rampLen - 1)))];

          const [tr, tg, tb] = computeCellRgb(p, tintPx, effLight, customChars.length, strength, shRgb, hiRgb, inkRgb, bgRgb);
          const cxBase = x * cw + halfCw;

          if (hasAnim) {
            cellState.dx = 0; cellState.dy = 0; cellState.scale = 1; cellState.alpha = opAlpha;
            cellState.char = char; cellState.r = tr; cellState.g = tg; cellState.b = tb; cellState.visible = true;
            for (let a = 0; a < state.animations.length; a++) {
              applyCellAnimation(state.animations[a], animT, x, y, cols, rows, w, h, ch, cxBase, cyBase, cellState);
              if (!cellState.visible) break;
            }
            if (!cellState.visible || cellState.alpha <= 0.015 || cellState.char === ' ') continue;
            const lx = cxBase + cellState.dx;
            const ly = cyBase + cellState.dy;
            const finalCx = usePostTransform ? lx : (w * 0.5 + camOffX + (lx - w * 0.5) * camSc);
            const finalCy = usePostTransform ? ly : (h * 0.5 + camOffY + (ly - h * 0.5) * camSc);
            const rawScale = usePostTransform ? cellState.scale : (cellState.scale * camSc);
            let fScale = rawScale;
            let baseGlyph = null;
            if (customChars.length > 0 && rawScale <= 1.65) {
              baseGlyph = getGlyphMask(cellState.char, fontSize, cw, ch);
              fScale *= baseGlyph.customFit * (0.50 + 0.50 * effLight);
            }
            const padBound = Math.max(cw, ch) * fScale + 8;
            if (finalCx < -padBound || finalCx > w + padBound || finalCy < -padBound || finalCy > h + padBound) continue;

            if (fScale > 1.65) {
              const mipPx = Math.min(96, Math.max(24, Math.round((fontSize * fScale) / 12) * 12));
              const glyph = getHiGlyphMask(cellState.char, mipPx);
              const relScale = (fontSize * fScale) / mipPx;
              blitGlyph(targetBuf32, w, h, glyph, finalCx, finalCy, cellState.r, cellState.g, cellState.b, cellState.alpha, relScale, directMode);
            } else {
              const glyph = baseGlyph || getGlyphMask(cellState.char, fontSize, cw, ch);
              blitGlyph(targetBuf32, w, h, glyph, finalCx, finalCy, cellState.r, cellState.g, cellState.b, cellState.alpha, fScale, directMode);
            }
          } else if (char !== ' ') {
            const finalCx = usePostTransform ? cxBase : (w * 0.5 + camOffX + (cxBase - w * 0.5) * camSc);
            const finalCy = usePostTransform ? cyBase : (h * 0.5 + camOffY + (cyBase - h * 0.5) * camSc);
            const baseScale = usePostTransform ? 1 : camSc;
            let baseGlyph = null;
            let fScale = baseScale;
            if (customChars.length > 0 && baseScale <= 1.65) {
              baseGlyph = getGlyphMask(char, fontSize, cw, ch);
              fScale *= baseGlyph.customFit * (0.50 + 0.50 * effLight);
            }
            const padBound = Math.max(cw, ch) * fScale + 8;
            if (finalCx < -padBound || finalCx > w + padBound || finalCy < -padBound || finalCy > h + padBound) continue;

            if (fScale > 1.65) {
              const mipPx = Math.min(96, Math.max(24, Math.round((fontSize * fScale) / 12) * 12));
              const glyph = getHiGlyphMask(char, mipPx);
              const relScale = (fontSize * fScale) / mipPx;
              blitGlyph(targetBuf32, w, h, glyph, finalCx, finalCy, tr, tg, tb, opAlpha, relScale, directMode);
            } else {
              const glyph = baseGlyph || getGlyphMask(char, fontSize, cw, ch);
              blitGlyph(targetBuf32, w, h, glyph, finalCx, finalCy, tr, tg, tb, opAlpha, fScale, directMode);
            }
          }
        }
      }
    }

    if (directMode) {
      ctx.putImageData(outImgData, 0, 0);
      return;
    }

    gctx.putImageData(glyphImgData, 0, 0);
    ctx.fillStyle = state.bgColor;
    ctx.fillRect(0, 0, w, h);

    if (state.bgGhost > 0) {
      ctx.save();
      ctx.globalAlpha = (state.bgGhost / 100) * origAlpha;
      drawTransformedSource(ctx, src.el, w, h, origTf, src.sw, src.sh, false, baseTfs);
      ctx.restore();
    }

    if (effGlow > 0 && !state.invert) {
      const bw = Math.max(32, Math.round(w / 5));
      const bh = Math.max(24, Math.round(h / 5));
      if (bloomCanvas.width !== bw || bloomCanvas.height !== bh) {
        bloomCanvas.width = bw;
        bloomCanvas.height = bh;
      }
      bctx.clearRect(0, 0, bw, bh);
      bctx.imageSmoothingEnabled = true;
      bctx.drawImage(glyphCanvas, 0, 0, bw, bh);
      ctx.save();
      if (usePostTransform) {
        ctx.translate(w * 0.5 + camOffX, h * 0.5 + camOffY);
        if (camRot !== 0) ctx.rotate((camRot * Math.PI) / 180);
        ctx.scale(camSc, camSc);
      }
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = (effGlow / 100) * 0.85;
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(bloomCanvas, usePostTransform ? -w * 0.5 : 0, usePostTransform ? -h * 0.5 : 0, w, h);
      ctx.restore();
    }

    ctx.save();
    if (usePostTransform) {
      ctx.translate(w * 0.5 + camOffX, h * 0.5 + camOffY);
      if (camRot !== 0) ctx.rotate((camRot * Math.PI) / 180);
      ctx.scale(camSc, camSc);
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(glyphCanvas, -w * 0.5, -h * 0.5, w, h);
    } else {
      ctx.drawImage(glyphCanvas, 0, 0);
    }
    ctx.restore();

    if (state.scanlines > 0 && scanPattern) {
      ctx.save();
      ctx.globalAlpha = state.scanlines / 100;
      ctx.fillStyle = scanPattern;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }

    if (state.watermarkText.trim()) {
      ctx.save();
      const wmSize = Math.max(12, Math.round(h * 0.032));
      ctx.font = `600 ${wmSize}px ${state.fontFamily}`;
      ctx.globalAlpha = state.watermarkOpacity / 100;
      const padX = Math.round(w * 0.025);
      const padY = Math.round(h * 0.03);
      const text = state.watermarkText.trim();
      const isRight = state.watermarkPos === 'br' || state.watermarkPos === 'tr';
      const isBottom = state.watermarkPos === 'br' || state.watermarkPos === 'bl';
      ctx.textAlign = isRight ? 'right' : 'left';
      ctx.textBaseline = isBottom ? 'bottom' : 'top';
      const x = isRight ? w - padX : padX;
      const y = isBottom ? h - padY : padY;
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.fillText(text, x + 1, y + 1);
      ctx.fillStyle = state.invert ? '#18181b' : '#ffffff';
      ctx.fillText(text, x, y);
      ctx.restore();
    }
  }

  /** Extract the current ASCII frame as plain multi-line text for clipboard copy. */
  function extractAsciiTextNow() {
    const { state, dom } = AM;
    const { smallCanvas } = dom;
    if (!smallCanvas.width || !smallCanvas.height) return '';
    const cols = smallCanvas.width, rows = smallCanvas.height;
    const customChars = state.ramp === 'custom'
      ? Array.from(state.customText.replace(/\s+/g, ''))
      : [];
    const rampStr = customChars.length ? '' : (RAMPS[state.ramp] || RAMPS.standard);
    const rampLen = customChars.length || rampStr.length;
    const cut = state.threshold / 100;
    const edgeWeight = state.edgeBoost / 100;
    const lines = new Array(rows);
    for (let y = 0; y < rows; y++) {
      let s = '';
      for (let x = 0; x < cols; x++) {
        const idx = y * cols + x;
        let light = lumaBuffer[idx];
        if (edgeWeight > 0) light = Math.min(1, light + edgeBuffer[idx] * edgeWeight * 0.85);
        const effLight = state.invert ? 1 - light : light;
        if (effLight < cut) { s += ' '; continue; }
        s += customChars.length
          ? customChars[idx % customChars.length]
          : rampStr[Math.min(rampLen - 1, Math.round(effLight * (rampLen - 1)))];
      }
      lines[y] = s;
    }
    return lines.join('\n');
  }

  Object.assign(AM.engine, {
    getActiveSource,
    applyCanvasStep,
    hasNonIdentityStep,
    drawTransformedSource,
    computeCellRgb,
    renderFrame,
    extractAsciiTextNow
  });
})();
