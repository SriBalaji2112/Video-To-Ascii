/**
 * @fileoverview Character animation evaluation engine (30 CapCut-style presets + spatial regions).
 */
(() => {
  'use strict';

  const AM = window.AsciiMagic;
  const { cellHash, scheduleRender } = AM.core;
  const { ANIM_DEFS, MATRIX_GLYPHS, GLITCH_GLYPHS, MORPH_GLYPHS } = AM.config;

  const zoomMeta = { ox: 320, oy: 180, maxZoom: 7.5 };

  /** Evaluate easing curve for normalized animation progress `u`. */
  function applyEasing(u, kind) {
    if (u <= 0) return 0;
    if (u >= 1) return 1;
    switch (kind) {
      case 'linear': return u;
      case 'easeInOut': return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
      case 'elastic': {
        const c1 = 1.70158, c3 = c1 + 1;
        return 1 + c3 * Math.pow(u - 1, 3) + c1 * Math.pow(u - 1, 2);
      }
      case 'bounce': {
        const n1 = 7.5625, d1 = 2.75;
        if (u < 1 / d1) return n1 * u * u;
        if (u < 2 / d1) { const k = u - 1.5 / d1; return n1 * k * k + 0.75; }
        if (u < 2.5 / d1) { const k = u - 2.25 / d1; return n1 * k * k + 0.9375; }
        const k = u - 2.625 / d1;
        return n1 * k * k + 0.984375;
      }
      default: return 1 - Math.pow(1 - u, 3);
    }
  }

  /** Normalized [x0, y0, x1, y1] bounding box for an animation segment's target region. */
  function getRegionBounds(seg) {
    switch (seg.regionMode) {
      case 'center': return [0.20, 0.20, 0.80, 0.80];
      case 'top':    return [0.00, 0.00, 1.00, 0.50];
      case 'bottom': return [0.00, 0.50, 1.00, 1.00];
      case 'left':   return [0.00, 0.00, 0.50, 1.00];
      case 'right':  return [0.50, 0.00, 1.00, 1.00];
      case 'custom': {
        const x0 = Math.max(0, Math.min(0.95, seg.rx / 100));
        const y0 = Math.max(0, Math.min(0.95, seg.ry / 100));
        const x1 = Math.min(1, x0 + Math.max(0.05, seg.rw / 100));
        const y1 = Math.min(1, y0 + Math.max(0.05, seg.rh / 100));
        return [x0, y0, x1, y1];
      }
      default: return [0, 0, 1, 1];
    }
  }

  /** Mutate `outState` for one character cell at time `t` under animation segment `seg`. */
  function applyCellAnimation(seg, t, x, y, cols, rows, w, h, ch, cxBase, cyBase, outState) {
    const nx = (x + 0.5) / cols;
    const ny = (y + 0.5) / rows;
    const [bx0, by0, bx1, by1] = getRegionBounds(seg);
    let inside = nx >= bx0 && nx <= bx1 && ny >= by0 && ny <= by1;
    if (seg.invertRegion) inside = !inside;
    if (!inside) return;

    const dur = Math.max(0.1, seg.duration);
    if (t < seg.start) {
      if (seg.hideOutside && (seg.mode === 'in' || seg.mode === 'inout')) outState.visible = false;
      return;
    }
    if (t > seg.start + dur) {
      if (seg.hideOutside && (seg.mode === 'out' || seg.mode === 'inout')) outState.visible = false;
      return;
    }

    const u = Math.max(0, Math.min(1, (t - seg.start) / dur));
    let raw = u;
    if (seg.mode === 'out') raw = 1 - u;
    else if (seg.mode === 'inout') {
      if (u < 0.35) raw = u / 0.35;
      else if (u > 0.65) raw = (1 - u) / 0.35;
      else raw = 1;
    } else if (seg.mode === 'loop') {
      const cyc = (u * Math.max(0.3, seg.speed)) % 1;
      raw = cyc < 0.5 ? cyc * 2 : (1 - cyc) * 2;
    }

    const rnx = Math.max(0, Math.min(1, (nx - bx0) / Math.max(0.02, bx1 - bx0)));
    const rny = Math.max(0, Math.min(1, (ny - by0) / Math.max(0.02, by1 - by0)));
    const h1 = cellHash(x, y, 17);
    const h2 = cellHash(x, y, 93);

    let rank = 0;
    if (seg.order === 'bottom-up') rank = (1 - rny) * 0.85 + h1 * 0.15;
    else if (seg.order === 'top-down') rank = rny * 0.85 + rnx * 0.15;
    else if (seg.order === 'left-right') rank = rnx * 0.85 + rny * 0.15;
    else if (seg.order === 'center-out') rank = Math.min(1, Math.hypot(rnx - 0.5, rny - 0.5) * 1.42);
    else rank = h1;

    const stag = Math.max(0, Math.min(0.9, seg.stagger / 100));
    const span = Math.max(0.1, 1 - stag);
    const cellU = Math.max(0, Math.min(1, (raw - rank * stag) / span));
    const e = applyEasing(cellU, seg.easing);
    const amp = seg.intensity / 100;
    const invE = 1 - e;

    switch (seg.type) {
      case 'fall':
        outState.dy -= invE * h * 0.78 * amp;
        outState.dx += Math.sin(h2 * 6.283) * invE * 14 * amp;
        outState.alpha *= Math.min(1, cellU * 2.4);
        break;
      case 'rise':
        outState.dy += invE * h * 0.68 * amp;
        outState.scale *= 0.8 + 0.2 * e;
        outState.alpha *= Math.min(1, cellU * 2.2);
        break;
      case 'typewriter':
        if (cellU <= 0.01) { outState.visible = false; return; }
        if (cellU < 0.25) {
          outState.char = '█';
          outState.r = 120; outState.g = 245; outState.b = 255;
        }
        break;
      case 'matrix': {
        outState.dy -= invE * ch * 14 * amp;
        outState.alpha *= Math.min(1, cellU * 2.6);
        if (cellU < 0.88) {
          const tick = Math.floor(t * 14 * seg.speed);
          const mi = Math.floor(cellHash(x, y, tick) * MATRIX_GLYPHS.length);
          outState.char = MATRIX_GLYPHS[mi];
          if (cellU < 0.45) { outState.r = 210; outState.g = 255; outState.b = 225; }
          else { outState.r = 30; outState.g = 245; outState.b = 110; }
        }
        break;
      }
      case 'bounce':
        outState.scale *= Math.max(0.05, 0.05 + 0.95 * e * (1 + (amp - 1) * 0.35 * (1 - cellU)));
        outState.alpha *= Math.min(1, cellU * 3);
        break;
      case 'scatter': {
        const ang = h1 * 6.28318;
        const dist = (0.3 + h2 * 0.7) * Math.max(w, h) * 0.52 * amp;
        outState.dx += Math.cos(ang) * dist * invE;
        outState.dy += Math.sin(ang) * dist * invE;
        outState.scale *= 0.5 + 0.5 * e;
        outState.alpha *= Math.min(1, cellU * 2.4);
        break;
      }
      case 'slide': {
        const dir = (y % 2 === 0 || seg.order !== 'random') ? 1 : -1;
        outState.dx += dir * invE * w * 0.85 * amp;
        outState.alpha *= Math.min(1, cellU * 2.5);
        break;
      }
      case 'glitch': {
        const activeGlitch = seg.mode === 'loop' ? (Math.sin(t * 8 * seg.speed + rny * 5) > 0.15 ? 0.65 : 0.1) : invE;
        if (activeGlitch > 0.08) {
          const tick = Math.floor(t * 20 * seg.speed);
          const rowJitter = (cellHash(0, y, tick) - 0.5) * 28 * activeGlitch * amp;
          outState.dx += rowJitter;
          if (cellHash(x, y, tick) < activeGlitch * 0.85) {
            outState.char = GLITCH_GLYPHS[Math.floor(cellHash(x + 3, y, tick) * GLITCH_GLYPHS.length)];
            if (x % 2 === 0) { outState.r = 34; outState.g = 211; outState.b = 238; }
            else { outState.r = 255; outState.g = 77; outState.b = 148; }
          }
        }
        break;
      }
      case 'wave': {
        const env = seg.mode === 'loop' ? 1 : Math.sin(Math.min(1, Math.max(0, cellU)) * Math.PI);
        const ph = t * 5.2 * seg.speed + rnx * 6.5 + rny * 4.2;
        outState.dx += Math.cos(ph) * ch * 0.9 * amp * env;
        outState.dy += Math.sin(ph) * ch * 1.35 * amp * env;
        break;
      }
      case 'pulse': {
        const env = seg.mode === 'loop' ? 1 : Math.sin(Math.min(1, Math.max(0, cellU)) * Math.PI);
        const ph = t * 5.5 * seg.speed - Math.hypot(rnx - 0.5, rny - 0.5) * 7.5;
        const pVal = (0.5 + 0.5 * Math.sin(ph)) * env;
        outState.scale *= 1 + pVal * 0.52 * amp;
        const boost = 1 + pVal * 0.55 * amp;
        outState.r = Math.min(255, outState.r * boost);
        outState.g = Math.min(255, outState.g * boost);
        outState.b = Math.min(255, outState.b * boost);
        break;
      }
      case 'spiral': {
        const baseAng = Math.atan2(rny - 0.5, rnx - 0.5);
        const ang = baseAng + invE * 4.5 * amp;
        const rad = invE * Math.max(w, h) * 0.45 * amp;
        outState.dx += Math.cos(ang) * rad;
        outState.dy += Math.sin(ang) * rad;
        outState.scale *= 0.35 + 0.65 * e;
        outState.alpha *= Math.min(1, cellU * 2.5);
        break;
      }
      case 'curtain': {
        const side = rnx < 0.5 ? -1 : 1;
        outState.dx += side * invE * w * 0.55 * amp;
        outState.alpha *= Math.min(1, cellU * 2.6);
        break;
      }
      case 'zoom': {
        outState.dx -= (rnx - 0.5) * w * 0.48 * invE * amp;
        outState.dy -= (rny - 0.5) * h * 0.48 * invE * amp;
        outState.scale *= 0.25 + 0.75 * e;
        outState.alpha *= Math.min(1, cellU * 2.4);
        break;
      }
      case 'shutter': {
        const dir = y % 2 === 0 ? -1 : 1;
        outState.dx += dir * invE * w * 0.45 * amp;
        outState.alpha *= Math.min(1, cellU * 2.8);
        break;
      }
      case 'shake': {
        const env = seg.mode === 'loop' ? 1 : Math.sin(Math.min(1, Math.max(0, cellU)) * Math.PI);
        const sp = t * 38 * seg.speed;
        outState.dx += Math.sin(sp + y * 1.3) * 10 * amp * env;
        outState.dy += Math.cos(sp * 0.87 + x * 1.1) * 7 * amp * env;
        break;
      }
      case 'swirl': {
        const rwPx = Math.max(10, (bx1 - bx0) * w);
        const rhPx = Math.max(10, (by1 - by0) * h);
        const ox = (rnx - 0.5) * rwPx;
        const oy = (rny - 0.5) * rhPx;
        const theta = (seg.mode === 'loop' ? Math.sin(t * 2.6 * seg.speed) : invE) * 2.1 * amp;
        const cs = Math.cos(theta), sn = Math.sin(theta);
        outState.dx += (ox * cs - oy * sn) - ox;
        outState.dy += (ox * sn + oy * cs) - oy;
        break;
      }
      case 'snow': {
        outState.dy -= invE * h * 0.65 * amp;
        outState.dx += Math.sin(invE * 8 + h1 * 6.283) * 26 * amp;
        const twinkle = cellU < 0.85 ? (0.45 + 0.55 * Math.abs(Math.sin(t * 5 + h2 * 6.283))) : 1;
        outState.alpha *= Math.min(1, cellU * 2.4) * twinkle;
        break;
      }
      case 'rgbSplit': {
        const env = seg.mode === 'loop' ? 1 : Math.sin(Math.min(1, Math.max(0, cellU)) * Math.PI);
        const ph = t * 10 * seg.speed + rny * 8;
        outState.dx += Math.sin(ph) * 9 * amp * env;
        const band = ((y + Math.floor(t * 14 * seg.speed)) % 3);
        if (env > 0.15) {
          if (band === 0) { outState.r = Math.min(255, outState.r + 90 * env); outState.b = outState.b * 0.6; }
          else if (band === 1) { outState.g = Math.min(255, outState.g + 85 * env); }
          else { outState.b = Math.min(255, outState.b + 100 * env); outState.r = outState.r * 0.6; }
        }
        break;
      }
      case 'fire': {
        outState.dy += invE * h * 0.55 * amp;
        outState.dx += Math.sin(invE * 9 + h1 * 6.283) * 16 * amp;
        outState.alpha *= Math.min(1, cellU * 2.5);
        if (cellU < 0.78) {
          const heat = 1 - cellU / 0.78;
          outState.r = outState.r + (255 - outState.r) * heat;
          outState.g = outState.g + (155 - outState.g) * heat;
          outState.b = outState.b * (1 - heat * 0.85);
        }
        break;
      }
      case 'morph': {
        outState.scale *= 0.4 + 0.6 * e;
        outState.alpha *= Math.min(1, cellU * 2.8);
        if (cellU < 0.82) {
          const tick = Math.floor(t * 16 * seg.speed);
          outState.char = MORPH_GLYPHS[Math.floor(cellHash(x, y, tick) * MORPH_GLYPHS.length)];
        }
        break;
      }
      case 'textZoom':
      case 'textZoomIn': {
        const isOut = seg.type === 'textZoom';
        let zp = 0;
        if (isOut) {
          zp = raw <= 0.22 ? 0 : applyEasing((raw - 0.22) / 0.78, seg.easing);
        } else {
          zp = raw <= 0.78 ? applyEasing(raw / 0.78, seg.easing) : 1;
          zp = 1 - zp;
        }
        const maxZ = Math.max(2.0, zoomMeta.maxZoom * amp);
        const camZoom = 1 + (maxZ - 1) * (1 - zp);
        const zFrac = Math.min(1, Math.max(0, (camZoom - 1) / Math.max(0.1, maxZ - 1)));
        const targetCx = ((bx0 + bx1) * 0.5) * w;
        const targetCy = ((by0 + by1) * 0.5) * h;
        const screenX = targetCx * zFrac + zoomMeta.ox * (1 - zFrac) + (cxBase - zoomMeta.ox) * camZoom;
        const screenY = targetCy * zFrac + zoomMeta.oy * (1 - zFrac) + (cyBase - zoomMeta.oy) * camZoom;
        outState.dx += screenX - cxBase;
        outState.dy += screenY - cyBase;
        outState.scale *= camZoom;
        break;
      }
      case 'vortexOut': {
        const baseA = Math.atan2(rny - 0.5, rnx - 0.5) + invE * 3.8 * amp;
        const dist = invE * Math.max(w, h) * 0.6 * amp;
        outState.dx += Math.cos(baseA) * dist;
        outState.dy += Math.sin(baseA) * dist;
        outState.scale *= 1 + invE * 0.9;
        outState.alpha *= Math.min(1, cellU * 2.3);
        break;
      }
      case 'radar': {
        const ang = (Math.atan2(rny - 0.5, rnx - 0.5) + Math.PI) / (Math.PI * 2);
        const sweep = raw;
        const diff = sweep - ang;
        if (diff < 0) { outState.visible = false; return; }
        if (diff < 0.09) {
          outState.r = 90; outState.g = 248; outState.b = 255;
          outState.scale *= 1.15;
        }
        break;
      }
      case 'iris': {
        const dist = Math.hypot(rnx - 0.5, rny - 0.5) * 1.42;
        const radius = e * 1.08;
        if (dist > radius) { outState.visible = false; return; }
        if (dist > radius - 0.08 && e < 0.97) {
          outState.r = 165; outState.g = 243; outState.b = 252;
        }
        break;
      }
      case 'checker': {
        const blk = ((x >> 2) + (y >> 2)) & 1;
        const blkU = Math.max(0, Math.min(1, (raw - blk * 0.35) / 0.65));
        const be = applyEasing(blkU, seg.easing);
        outState.scale *= Math.max(0.05, be);
        outState.alpha *= Math.min(1, blkU * 2.8);
        break;
      }
      case 'scanDrop': {
        if (cellU <= 0.02) { outState.visible = false; return; }
        if (cellU < 0.14) {
          outState.r = 255; outState.g = 255; outState.b = 255;
          outState.char = '═';
        }
        break;
      }
      case 'heartbeat': {
        const cyc = (u * Math.max(0.4, seg.speed) * 1.2) % 1;
        const b1 = Math.exp(-Math.pow((cyc - 0.15) / 0.07, 2));
        const b2 = Math.exp(-Math.pow((cyc - 0.34) / 0.08, 2)) * 0.72;
        const beat = (b1 + b2) * (seg.mode === 'loop' ? 1 : Math.sin(u * Math.PI));
        outState.scale *= 1 + beat * 0.45 * amp;
        const boost = 1 + beat * 0.45 * amp;
        outState.r = Math.min(255, outState.r * boost);
        outState.g = Math.min(255, outState.g * boost);
        outState.b = Math.min(255, outState.b * boost);
        break;
      }
      case 'rainBounce': {
        outState.dy -= invE * h * (0.45 + h2 * 0.5) * amp;
        outState.alpha *= Math.min(1, cellU * 3);
        break;
      }
      case 'neonFlicker': {
        if (cellU < 0.75) {
          const tick = Math.floor(t * 28 * seg.speed);
          const on = cellHash(x >> 1, y >> 1, tick) > (0.65 - cellU * 0.55);
          if (!on) { outState.alpha *= 0.12; }
          else {
            outState.r = Math.min(255, outState.r * 1.35 + 40);
            outState.g = Math.min(255, outState.g * 1.35 + 40);
            outState.b = Math.min(255, outState.b * 1.35 + 50);
          }
        }
        break;
      }
    }
  }

  /** Return the currently selected timeline animation segment or null. */
  function getSelectedAnim() {
    const { state } = AM;
    return state.animations.find(a => a.id === state.selectedAnimId) || null;
  }

  /** Create and select a new animation segment of `type` at `atTime` (or playhead). */
  function createAnimSegment(type = 'fall', atTime = null) {
    const { state, runtime, timeline, ui } = AM;
    const def = ANIM_DEFS[type] || ANIM_DEFS.fall;
    const startBase = atTime !== null ? atTime : state.currentTime;
    const start = Math.max(0, Math.min(Math.max(0, state.duration - 0.5), +startBase.toFixed(1)));
    const duration = Math.max(0.4, Math.min(3.0, +(state.duration - start).toFixed(1)));
    const seg = {
      id: runtime.animIdSeq++,
      type,
      start,
      duration,
      mode: def.mode,
      easing: def.easing,
      order: def.order,
      stagger: def.stagger,
      intensity: def.intensity,
      speed: def.speed,
      hideOutside: false,
      regionMode: 'full',
      rx: 15, ry: 15, rw: 70, rh: 70,
      invertRegion: false
    };
    state.animations.push(seg);
    state.selectedAnimId = seg.id;
    runtime.lastSelectedKind = 'anim';
    if (timeline.renderAnimUI) timeline.renderAnimUI();
    if (ui.seekTo) ui.seekTo(seg.start);
    scheduleRender();
    return seg;
  }

  /** Clamp all animation segments inside the current timeline duration. */
  function clampAnimationsToDuration() {
    const { state, timeline } = AM;
    state.animations.forEach(seg => {
      seg.start = Math.max(0, Math.min(Math.max(0, state.duration - 0.2), seg.start));
      seg.duration = Math.max(0.2, Math.min(state.duration - seg.start, seg.duration));
    });
    if (timeline.renderAnimUI) timeline.renderAnimUI();
  }

  Object.assign(AM.engine, {
    zoomMeta,
    applyEasing,
    getRegionBounds,
    applyCellAnimation,
    getSelectedAnim,
    createAnimSegment,
    clampAnimationsToDuration
  });
})();
