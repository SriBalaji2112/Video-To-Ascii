/**
 * @fileoverview Multi-cut clip model, timeline time mapping, and keyframe curve interpolation.
 */
(() => {
  'use strict';

  const AM = window.AsciiMagic;
  const { ORIG_PROP_MAP } = AM.config;

  /** Construct a V1 timeline clip segment with independent Video & ASCII transform layers. */
  function makeClip(srcStart, srcEnd, speed = 1, base = null) {
    const { runtime } = AM;
    return {
      id: runtime.clipIdSeq++,
      srcStart,
      srcEnd,
      speed,
      scale: base ? base.scale : 100,
      posX: base ? base.posX : 0,
      posY: base ? base.posY : 0,
      rotate: base ? base.rotate : 0,
      opacity: base ? base.opacity : 100,
      origScale: base ? (base.origScale ?? 100) : 100,
      origPosX: base ? (base.origPosX ?? 0) : 0,
      origPosY: base ? (base.origPosY ?? 0) : 0,
      origRotate: base ? (base.origRotate ?? 0) : 0,
      origOpacity: base ? (base.origOpacity ?? 100) : 100,
      baseTfs: base && base.baseTfs ? base.baseTfs.map(t => ({ ...t })) : [],
      keyframes: []
    };
  }

  /** Effective timeline playback duration of a cut taking its speed multiplier into account. */
  function getClipDur(c) {
    return Math.max(0.1, (c.srcEnd - c.srcStart) / Math.max(0.1, c.speed));
  }

  /** Reset timeline clips back to a single cut covering the full source duration. */
  function resetClips(srcDur) {
    const { state, runtime } = AM;
    state.sourceDuration = Math.max(0.5, srcDur);
    state.clips = [makeClip(0, state.sourceDuration, 1)];
    state.selectedClipId = state.clips[0].id;
    state.selectedKfId = null;
    runtime.activePlayClipId = state.clips[0].id;
    state.duration = state.sourceDuration;
    state.trimIn = 0;
    state.trimOut = state.duration;
    state.currentTime = 0;
  }

  /** Locate the clip cut and local/source timestamps corresponding to global timeline time `tlT`. */
  function getClipAtTime(tlT) {
    const { state } = AM;
    if (!state.clips.length) resetClips(state.sourceDuration || 12);
    let acc = 0;
    for (let i = 0; i < state.clips.length; i++) {
      const c = state.clips[i];
      const d = getClipDur(c);
      if (tlT <= acc + d || i === state.clips.length - 1) {
        const localT = Math.max(0, Math.min(d, tlT - acc));
        const srcT = Math.min(c.srcEnd, c.srcStart + localT * c.speed);
        return { clip: c, index: i, tlStart: acc, tlEnd: acc + d, localT, srcT };
      }
      acc += d;
    }
    const c = state.clips[0];
    return { clip: c, index: 0, tlStart: 0, tlEnd: getClipDur(c), localT: 0, srcT: c.srcStart };
  }

  /** Compute the starting timeline offset (seconds) of a clip by ID. */
  function getClipTlStart(clipId) {
    const { state } = AM;
    let acc = 0;
    for (let i = 0; i < state.clips.length; i++) {
      if (state.clips[i].id === clipId) return acc;
      acc += getClipDur(state.clips[i]);
    }
    return 0;
  }

  /** Recompute total timeline duration and clamp trim/playhead bounds after edits. */
  function recalcTimelineDuration() {
    const { state } = AM;
    let total = 0;
    for (let i = 0; i < state.clips.length; i++) total += getClipDur(state.clips[i]);
    state.duration = Math.max(0.2, total);
    state.trimIn = Math.max(0, Math.min(state.duration - 0.2, state.trimIn));
    state.trimOut = Math.max(state.trimIn + 0.2, Math.min(state.duration, state.trimOut));
    state.currentTime = Math.max(0, Math.min(state.duration, state.currentTime));
  }

  /** Evaluate keyframe easing curve for normalized segment progress `u`. */
  function applyKfCurve(u, kind) {
    if (u <= 0) return 0;
    if (u >= 1) return 1;
    switch (kind) {
      case 'hold': return 0;
      case 'linear': return u;
      case 'easeIn': return u * u * u;
      case 'easeOut': return 1 - Math.pow(1 - u, 3);
      default: return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
    }
  }

  /** Interpolate transform and grading properties at clip-local time `localT`. */
  function evalClipValues(clip, localT) {
    const { state } = AM;
    const base = {
      scale: clip ? clip.scale : 100,
      posX: clip ? clip.posX : 0,
      posY: clip ? clip.posY : 0,
      rotate: clip ? clip.rotate : 0,
      opacity: clip ? clip.opacity : 100,
      origScale: clip ? (clip.origScale ?? 100) : 100,
      origPosX: clip ? (clip.origPosX ?? 0) : 0,
      origPosY: clip ? (clip.origPosY ?? 0) : 0,
      origRotate: clip ? (clip.origRotate ?? 0) : 0,
      origOpacity: clip ? (clip.origOpacity ?? 100) : 100,
      charSize: state.charSize,
      brightness: state.brightness,
      contrast: state.contrast,
      highlights: state.highlights,
      saturation: state.saturation,
      glowAmount: state.glowAmount
    };
    if (!clip || !clip.keyframes || clip.keyframes.length === 0) return base;
    const kfs = clip.keyframes;
    if (kfs.length === 1 || localT <= kfs[0].t) return { ...base, ...kfs[0].props };
    const last = kfs[kfs.length - 1];
    if (localT >= last.t) return { ...base, ...last.props };

    for (let i = 0; i < kfs.length - 1; i++) {
      const k0 = kfs[i], k1 = kfs[i + 1];
      if (localT >= k0.t && localT <= k1.t) {
        const u = (localT - k0.t) / Math.max(0.0005, k1.t - k0.t);
        const e = applyKfCurve(u, k0.easing || 'easeInOut');
        const out = {};
        for (const key in base) {
          const v0 = k0.props[key] !== undefined ? k0.props[key] : base[key];
          const v1 = k1.props[key] !== undefined ? k1.props[key] : base[key];
          out[key] = key === 'charSize' ? Math.round(v0 + (v1 - v0) * e) : (v0 + (v1 - v0) * e);
        }
        return out;
      }
    }
    return base;
  }

  /** Find the nearest keyframe within `tol` seconds of `localT`. */
  function findKfAt(clip, localT, tol = 0.09) {
    if (!clip || !clip.keyframes.length) return null;
    let best = null, bestD = tol;
    for (const kf of clip.keyframes) {
      const d = Math.abs(kf.t - localT);
      if (d <= bestD) { bestD = d; best = kf; }
    }
    return best;
  }

  /** Return the currently selected clip cut (or first clip fallback). */
  function getSelectedClip() {
    const { state } = AM;
    return state.clips.find(c => c.id === state.selectedClipId) || state.clips[0];
  }

  /** Expand a logical transform property into Video, ASCII, or both property keys. */
  function getTargetProps(prop) {
    const { state } = AM;
    const oProp = ORIG_PROP_MAP[prop];
    if (!oProp) return [prop];
    const t = state.transformTarget || 'both';
    if (t === 'orig') return [oProp];
    if (t === 'ascii') return [prop];
    return [prop, oProp];
  }

  /** Read the active display value for a slider according to `state.transformTarget`. */
  function getActiveDisplayProp(vals, prop) {
    const { state } = AM;
    const oProp = ORIG_PROP_MAP[prop];
    if (oProp && state.transformTarget === 'orig') return vals[oProp] ?? vals[prop];
    return vals[prop];
  }

  Object.assign(AM.engine, {
    makeClip,
    getClipDur,
    resetClips,
    getClipAtTime,
    getClipTlStart,
    recalcTimelineDuration,
    applyKfCurve,
    evalClipValues,
    findKfAt,
    getSelectedClip,
    getTargetProps,
    getActiveDisplayProp
  });
})();
