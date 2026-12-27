/**
 * @fileoverview Timeline DOM rendering: playhead, ruler ticks, waveform, clip thumbnails, V1 cuts & keyframe diamonds.
 */
(() => {
  'use strict';

  const AM = window.AsciiMagic;
  const { $, fmtTime } = AM.core;

  /** Fast zero-reflow update for timecode display and playhead transform during playback. */
  function syncPlayheadOnly() {
    const { state, runtime, timeline } = AM;
    const dur = Math.max(0.1, state.duration);
    const t = Math.max(0, Math.min(dur, state.currentTime));
    const curStr = fmtTime(t);
    if (curStr !== runtime.lastTcCur) {
      runtime.lastTcCur = curStr;
      $('tcCur').textContent = curStr;
    }
    const durStr = `/ ${fmtTime(dur)}`;
    if (durStr !== runtime.lastTcDur) {
      runtime.lastTcDur = durStr;
      $('tcDur').textContent = durStr;
    }
    const px = Math.round((t / dur) * runtime.usableTrackW * 10) / 10;
    if (px !== runtime.lastPlayheadX) {
      runtime.lastPlayheadX = px;
      $('playhead').style.transform = `translate3d(${px}px, 0, 0)`;
    }
    if (state.paused && !runtime.activeRecorder && timeline.syncEditControls) {
      timeline.syncEditControls(true);
    }
  }

  /** Synchronize trim overlays, FX summary bar, animation bars, keyframe diamonds, and edit inspector. */
  function syncTimelineUI() {
    const { state, runtime, timeline } = AM;
    syncPlayheadOnly();
    const dur = Math.max(0.1, state.duration);

    const inPct = (state.trimIn / dur) * 100;
    const outPct = (state.trimOut / dur) * 100;
    $('maskLeft').style.width = `${inPct}%`;
    $('maskRight').style.width = `${100 - outPct}%`;
    $('trimHandleL').style.left = `${inPct}%`;
    $('trimHandleR').style.left = `${outPct}%`;

    const fxLeft = 8 + (state.trimIn / dur) * runtime.usableTrackW;
    const fxWidth = Math.max(24, ((state.trimOut - state.trimIn) / dur) * runtime.usableTrackW);
    $('fxBlock').style.left = fxLeft + 'px';
    $('fxBlock').style.width = fxWidth + 'px';

    if (document.activeElement !== $('trimInInput')) $('trimInInput').value = state.trimIn.toFixed(1);
    if (document.activeElement !== $('trimOutInput')) $('trimOutInput').value = state.trimOut.toFixed(1);
    const selDur = Math.max(0, state.trimOut - state.trimIn);
    $('trimSummary').textContent = `Selection: ${fmtTime(state.trimIn)} – ${fmtTime(state.trimOut)} (${selDur.toFixed(2)}s)`;

    const rampName = state.ramp === 'custom' && state.customText ? `"${state.customText.slice(0, 12)}"` : state.ramp;
    $('fxSummary').textContent = `${rampName} • ${state.charSize}px • ${state.colorMode.toUpperCase()}${state.edgeBoost > 0 ? ' • Edge' : ''}${state.glowAmount > 0 ? ' • Glow' : ''}`;
    if (timeline.updateAnimTrackPositions) timeline.updateAnimTrackPositions();
    updateKfDiamondPositions();
    if (timeline.syncEditControls) timeline.syncEditControls(true);
  }

  /** Draw video, image, or procedural demo filmstrip frames onto #thumbStrip. */
  function redrawClipThumbStrip() {
    const { state, runtime, dom, engine } = AM;
    const strip = $('thumbStrip');
    const rect = strip.parentElement.getBoundingClientRect();
    strip.width = Math.max(200, Math.floor(rect.width));
    strip.height = Math.max(36, Math.floor(rect.height));
    const sc = strip.getContext('2d');
    sc.fillStyle = '#111827';
    sc.fillRect(0, 0, strip.width, strip.height);

    const dur = Math.max(0.1, state.duration);
    if (state.sourceType === 'demo') {
      const saved = state.currentTime;
      const count = 10;
      const tw = strip.width / count;
      for (let i = 0; i < count; i++) {
        const info = engine.getClipAtTime((i / count) * dur);
        engine.drawDemoScene(info.srcT);
        sc.drawImage(dom.demoCanvas, i * tw, 0, tw, strip.height);
      }
      const curInfo = engine.getClipAtTime(saved);
      engine.drawDemoScene(curInfo.srcT);
    } else if (state.sourceType === 'image' && dom.stillImg.complete && dom.stillImg.naturalWidth) {
      sc.drawImage(dom.stillImg, 0, 0, strip.width, strip.height);
    } else if (state.sourceType === 'video' && runtime.cachedVideoThumbs.length > 0) {
      const count = Math.max(6, Math.min(12, state.clips.length * 3));
      const tw = strip.width / count;
      const srcDur = Math.max(0.1, state.sourceDuration);
      for (let i = 0; i < count; i++) {
        const info = engine.getClipAtTime(((i + 0.5) / count) * dur);
        const frac = info.srcT / srcDur;
        let best = runtime.cachedVideoThumbs[0];
        let bestD = Infinity;
        for (const th of runtime.cachedVideoThumbs) {
          const d = Math.abs(th.frac - frac);
          if (d < bestD) { bestD = d; best = th; }
        }
        if (best) sc.drawImage(best.canvas, i * tw, 0, tw, strip.height);
      }
    }
  }

  /** Render timeline timecode ruler tick marks and the stylized A1 waveform bar canvas. */
  function renderRulerAndDemoStrips() {
    const { state } = AM;
    const ruler = $('timeRuler');
    ruler.innerHTML = '';
    const dur = Math.max(1, state.duration);
    const step = dur <= 10 ? 1 : dur <= 30 ? 2 : dur <= 90 ? 5 : dur <= 240 ? 15 : 30;
    for (let s = 0; s <= dur; s += step) {
      const tick = document.createElement('div');
      tick.className = 'ruler-tick';
      tick.style.left = `${(s / dur) * 100}%`;
      const m = Math.floor(s / 60), sec = Math.floor(s % 60);
      tick.textContent = `${m}:${String(sec).padStart(2, '0')}`;
      ruler.appendChild(tick);
    }

    const wc = $('waveCanvas');
    const rect = wc.parentElement.getBoundingClientRect();
    wc.width = Math.max(120, Math.floor(rect.width));
    wc.height = Math.max(24, Math.floor(rect.height));
    const wctx = wc.getContext('2d');
    wctx.clearRect(0, 0, wc.width, wc.height);
    const bars = Math.floor(wc.width / 4);
    wctx.fillStyle = state.sourceType === 'video' ? 'rgba(52, 211, 153, 0.5)' : 'rgba(52, 211, 153, 0.25)';
    for (let i = 0; i < bars; i++) {
      const amp = state.sourceType === 'video'
        ? 0.25 + 0.65 * Math.abs(Math.sin(i * 0.37) * Math.cos(i * 0.13))
        : 0.15 + 0.2 * Math.abs(Math.sin(i * 0.2));
      const bh = Math.max(2, amp * (wc.height - 6));
      wctx.fillRect(i * 4, (wc.height - bh) / 2, 2, bh);
    }
  }

  /** Refresh demo strip thumbnails on resize. */
  function renderDemoThumbStrip() {
    redrawClipThumbStrip();
  }

  /** Asynchronously extract 6 sample thumbnails from an imported local video without stalling playback. */
  async function extractVideoThumbnails(url, fileSize, onProgress = null) {
    const { state, runtime } = AM;
    const taskId = ++runtime.thumbTaskId;
    runtime.cachedVideoThumbs = [];
    const strip = $('thumbStrip');
    const rect = strip.parentElement.getBoundingClientRect();
    strip.width = Math.max(240, Math.floor(rect.width));
    strip.height = Math.max(36, Math.floor(rect.height));
    const sc = strip.getContext('2d');
    sc.fillStyle = '#111827';
    sc.fillRect(0, 0, strip.width, strip.height);

    await new Promise(r => setTimeout(r, 200));
    if (taskId !== runtime.thumbTaskId) return false;
    if (fileSize && fileSize > 120 * 1024 * 1024) {
      if (onProgress) onProgress(1, 1);
      return true;
    }

    const tv = document.createElement('video');
    tv.muted = true;
    tv.playsInline = true;
    tv.preload = 'metadata';
    tv.src = url;

    await new Promise((res, rej) => {
      tv.onloadeddata = res;
      tv.onerror = rej;
      setTimeout(res, 1500);
    }).catch(() => null);

    if (taskId !== runtime.thumbTaskId || !tv.duration) {
      tv.src = '';
      if (taskId === runtime.thumbTaskId && onProgress) onProgress(1, 1);
      return taskId === runtime.thumbTaskId;
    }
    const count = 6;
    const tw = strip.width / count;
    for (let i = 0; i < count; i++) {
      if (taskId !== runtime.thumbTaskId) break;
      const frac = i / count;
      const seekT = frac * tv.duration;
      await new Promise(res => {
        const done = () => { tv.removeEventListener('seeked', done); res(); };
        tv.addEventListener('seeked', done);
        tv.currentTime = seekT;
        setTimeout(done, 250);
      });
      if (taskId !== runtime.thumbTaskId) break;
      try {
        const tc = document.createElement('canvas');
        tc.width = 96;
        tc.height = 54;
        tc.getContext('2d').drawImage(tv, 0, 0, 96, 54);
        runtime.cachedVideoThumbs.push({ frac, canvas: tc });
        sc.drawImage(tc, i * tw, 0, tw, strip.height);
      } catch {}
      if (onProgress) onProgress(i + 1, count);
      await new Promise(r => setTimeout(r, 25));
    }
    tv.src = '';
    if (taskId === runtime.thumbTaskId && state.clips.length > 1) redrawClipThumbStrip();
    return taskId === runtime.thumbTaskId;
  }

  /** Rebuild V1 clip cut blocks and KF keyframe diamonds inside the timeline DOM. */
  function rebuildV1AndKfTrackDOM() {
    const { state, runtime, engine, timeline, ui } = AM;
    const v1 = $('v1Cuts');
    v1.innerHTML = '';
    $('clipTrackLabel').hidden = true;
    const dur = Math.max(0.1, state.duration);
    state.clips.forEach((c, idx) => {
      const d = engine.getClipDur(c);
      const cutEl = document.createElement('div');
      cutEl.className = 'v1-cut' + (c.id === state.selectedClipId ? ' active' : '');
      cutEl.style.width = `${(d / dur) * 100}%`;
      const tag = document.createElement('span');
      tag.className = 'v1-cut-tag';
      const baseName = idx === 0 ? `${state.fileName.slice(0, 16)} • ` : '';
      tag.textContent = `${baseName}#${idx + 1}${c.speed !== 1 ? ` ${c.speed.toFixed(1)}×` : ''}${c.keyframes.length ? ` ◆${c.keyframes.length}` : ''}`;
      cutEl.appendChild(tag);
      cutEl.addEventListener('click', e => {
        e.stopPropagation();
        state.selectedClipId = c.id;
        runtime.lastSelectedKind = 'clip';
        rebuildV1AndKfTrackDOM();
        timeline.syncEditControls();
      });
      v1.appendChild(cutEl);
    });

    const kfInner = $('kfLaneInner');
    kfInner.querySelectorAll('.kf-diamond').forEach(el => el.remove());
    let totalKfs = 0;
    state.clips.forEach(c => {
      c.keyframes.forEach(kf => {
        totalKfs++;
        const dEl = document.createElement('div');
        dEl.className = 'kf-diamond';
        dEl.dataset.clipId = String(c.id);
        dEl.dataset.kfId = String(kf.id);
        dEl.title = `Keyframe @ ${(engine.getClipTlStart(c.id) + kf.t).toFixed(2)}s (Click & press Delete to remove)`;
        dEl.addEventListener('pointerdown', e => {
          state.selectedClipId = c.id;
          state.selectedKfId = kf.id;
          runtime.lastSelectedKind = 'kf';
          timeline.beginTimelineDrag({ mode: 'kfDrag', kfRef: { clip: c, kf } });
          dEl.setPointerCapture(e.pointerId);
          ui.seekTo(engine.getClipTlStart(c.id) + kf.t);
          updateKfDiamondPositions();
          timeline.syncEditControls();
          e.stopPropagation();
        });
        kfInner.appendChild(dEl);
      });
    });
    $('kfEmptyHint').hidden = totalKfs > 0;
    updateKfDiamondPositions();
  }

  /** Reposition and highlight keyframe diamond markers along the KF lane. */
  function updateKfDiamondPositions() {
    const { state, engine } = AM;
    const dur = Math.max(0.1, state.duration);
    const curInfo = engine.getClipAtTime(state.currentTime);
    $('kfLaneInner').querySelectorAll('.kf-diamond').forEach(el => {
      const cid = Number(el.dataset.clipId);
      const kid = Number(el.dataset.kfId);
      const clip = state.clips.find(c => c.id === cid);
      const kf = clip && clip.keyframes.find(k => k.id === kid);
      if (!clip || !kf) return;
      const tlT = engine.getClipTlStart(cid) + kf.t;
      el.style.left = `${(tlT / dur) * 100}%`;
      const isAtPlayhead = curInfo.clip.id === cid && Math.abs(curInfo.localT - kf.t) <= 0.09;
      el.classList.toggle('active', kid === state.selectedKfId || isAtPlayhead);
    });
  }

  Object.assign(AM.timeline, {
    syncPlayheadOnly,
    syncTimelineUI,
    redrawClipThumbStrip,
    renderRulerAndDemoStrips,
    renderDemoThumbStrip,
    extractVideoThumbnails,
    rebuildV1AndKfTrackDOM,
    updateKfDiamondPositions
  });
})();
