/**
 * @fileoverview Clip cut editing, keyframes, transform controls, Canvas Ratio radios & Re-ASCII baking.
 */
(() => {
  'use strict';

  const AM = window.AsciiMagic;
  const { $, fmtTime, showToast, scheduleRender } = AM.core;

  /** Sync the Edit inspector controls with the currently selected cut, playhead keyframe, ratio, and target layer. */
  function syncEditControls(skipActiveInput = false) {
    const { state, engine } = AM;
    if (!state.clips.length) return;
    const curInfo = engine.getClipAtTime(state.currentTime);
    const selClip = engine.getSelectedClip();
    const selIdx = state.clips.findIndex(c => c.id === selClip.id);
    const activeClip = curInfo.clip;
    const activeLocal = curInfo.localT;

    $('editClipBadge').textContent = `Cut #${selIdx + 1}/${state.clips.length} • ${engine.getClipDur(selClip).toFixed(1)}s`;
    $('btnDelClip').disabled = state.clips.length <= 1;
    $('clipSpeed').value = selClip.speed;
    $('valClipSpeed').textContent = `${selClip.speed.toFixed(2)}×`;

    const nearKf = engine.findKfAt(activeClip, activeLocal);
    $('kfCountBadge').textContent = `${activeClip.keyframes.length} KF${activeClip.keyframes.length === 1 ? '' : 's'}`;
    $('btnToggleKf').classList.toggle('btn-kf-active', Boolean(nearKf));
    $('btnTimelineKf').classList.toggle('btn-kf-active', Boolean(nearKf));
    $('btnToggleKf').textContent = nearKf ? '◆ Remove' : '◆ Add KF';
    $('btnPrevKf').disabled = activeClip.keyframes.length === 0;
    $('btnNextKf').disabled = activeClip.keyframes.length === 0;
    $('btnClearKfs').disabled = activeClip.keyframes.length === 0;
    $('kfEasing').value = nearKf ? nearKf.easing : state.kfEasing;
    $('autoKfCheck').checked = state.autoKeyframe;

    const tfTgt = state.transformTarget || 'both';
    document.querySelectorAll('#transformTargetGroup input[name="transformTarget"]').forEach(r => {
      const match = r.value === tfTgt;
      r.checked = match;
      if (r.parentElement) r.parentElement.classList.toggle('active', match);
    });

    const ar = state.aspectRatio || 'orig';
    const arLabel = ar === 'orig' ? 'Original' : ar;
    if ($('aspectRatioPill')) $('aspectRatioPill').textContent = arLabel;
    if ($('hudRatio')) $('hudRatio').textContent = arLabel;
    document.querySelectorAll('#aspectRatioGroup input[name="aspectRatio"]').forEach(r => {
      const match = r.value === ar;
      r.checked = match;
      if (r.parentElement) r.parentElement.classList.toggle('active', match);
    });

    const vals = engine.evalClipValues(activeClip, activeLocal);
    const sumEl = $('tfLayerSummary');
    if (sumEl) {
      sumEl.textContent = `Video ${Math.round(vals.origScale ?? 100)}% ${Math.round(vals.origRotate ?? 0)}° • ASCII ${Math.round(vals.scale)}% ${Math.round(vals.rotate)}°`;
    }
    const setSlider = (id, valId, v, fmt) => {
      if (!skipActiveInput || document.activeElement !== $(id)) $(id).value = Math.round(v);
      $(valId).textContent = fmt(v);
    };
    setSlider('editScale', 'valEditScale', engine.getActiveDisplayProp(vals, 'scale'), v => `${Math.round(v)}%`);
    setSlider('editPosX', 'valEditPosX', engine.getActiveDisplayProp(vals, 'posX'), v => `${Math.round(v)}%`);
    setSlider('editPosY', 'valEditPosY', engine.getActiveDisplayProp(vals, 'posY'), v => `${Math.round(v)}%`);
    setSlider('editRotate', 'valEditRotate', engine.getActiveDisplayProp(vals, 'rotate'), v => `${Math.round(v)}°`);
    setSlider('editOpacity', 'valEditOpacity', engine.getActiveDisplayProp(vals, 'opacity'), v => `${Math.round(v)}%`);
  }

  /** Write a keyframed or base property value onto the active clip/layer(s). */
  function upsertKeyframeProp(prop, val, silent = false) {
    const { state, runtime, engine, timeline } = AM;
    const info = engine.getClipAtTime(state.currentTime);
    const clip = info.clip;
    const localT = +info.localT.toFixed(3);
    const targets = engine.getTargetProps(prop);
    if (clip.keyframes.length > 0 && state.autoKeyframe) {
      let kf = engine.findKfAt(clip, localT);
      if (!kf) {
        const snap = engine.evalClipValues(clip, localT);
        kf = { id: runtime.kfIdSeq++, t: localT, easing: state.kfEasing, props: { ...snap } };
        clip.keyframes.push(kf);
        clip.keyframes.sort((a, b) => a.t - b.t);
        state.selectedKfId = kf.id;
        timeline.rebuildV1AndKfTrackDOM();
      }
      targets.forEach(p => { kf.props[p] = val; });
      if (!silent) showToast(`Updated keyframe ${prop}`);
    } else if (clip.keyframes.length === 1) {
      targets.forEach(p => {
        clip.keyframes[0].props[p] = val;
        if (p in clip) clip[p] = val;
      });
    } else {
      targets.forEach(p => { if (p in clip) clip[p] = val; });
    }
    syncEditControls(true);
    scheduleRender();
  }

  /** Remove keyframe `kfId` from clip `clipId`. */
  function deleteKeyframeById(clipId, kfId) {
    const { state, runtime, history, timeline } = AM;
    const clip = state.clips.find(c => c.id === clipId);
    if (!clip || !clip.keyframes.length) return false;
    const before = clip.keyframes.length;
    history.flushPendingHistory();
    clip.keyframes = clip.keyframes.filter(k => k.id !== kfId);
    if (clip.keyframes.length === before) return false;
    state.selectedClipId = clip.id;
    state.selectedKfId = clip.keyframes.length ? clip.keyframes[clip.keyframes.length - 1].id : null;
    runtime.lastSelectedKind = state.selectedKfId ? 'kf' : (state.selectedAnimId ? 'anim' : null);
    timeline.rebuildV1AndKfTrackDOM();
    syncEditControls();
    scheduleRender();
    history.commitHistory('Delete keyframe');
    showToast('Deleted keyframe ◆');
    return true;
  }

  /** Add or remove a keyframe at the current playhead timestamp. */
  function toggleKeyframeAtPlayhead() {
    const { state, runtime, engine, history, timeline } = AM;
    if (state.sourceType === 'webcam') { showToast('Keyframes require a clip or demo'); return; }
    history.flushPendingHistory();
    const info = engine.getClipAtTime(state.currentTime);
    const clip = info.clip;
    state.selectedClipId = clip.id;
    const near = engine.findKfAt(clip, info.localT);
    if (near) {
      clip.keyframes = clip.keyframes.filter(k => k.id !== near.id);
      state.selectedKfId = clip.keyframes.length ? clip.keyframes[0].id : null;
      runtime.lastSelectedKind = state.selectedKfId ? 'kf' : null;
      history.commitHistory('Remove keyframe');
      showToast('Removed keyframe ◆');
    } else {
      const snap = engine.evalClipValues(clip, info.localT);
      const kf = { id: runtime.kfIdSeq++, t: +info.localT.toFixed(3), easing: state.kfEasing, props: { ...snap } };
      clip.keyframes.push(kf);
      clip.keyframes.sort((a, b) => a.t - b.t);
      state.selectedKfId = kf.id;
      runtime.lastSelectedKind = 'kf';
      history.commitHistory('Add keyframe');
      showToast(`Added keyframe ◆ at ${fmtTime(state.currentTime)}`);
    }
    timeline.rebuildV1AndKfTrackDOM();
    syncEditControls();
    scheduleRender();
  }

  /** Jump playhead to previous (`dir < 0`) or next keyframe on the active cut. */
  function jumpKeyframe(dir) {
    const { state, runtime, engine, timeline, ui } = AM;
    const info = engine.getClipAtTime(state.currentTime);
    const kfs = info.clip.keyframes;
    if (!kfs.length) return;
    const tlStart = info.tlStart;
    const cur = info.localT;
    let target = null;
    if (dir < 0) {
      for (let i = kfs.length - 1; i >= 0; i--) {
        if (kfs[i].t < cur - 0.08) { target = kfs[i]; break; }
      }
      if (!target) target = kfs[kfs.length - 1];
    } else {
      for (let i = 0; i < kfs.length; i++) {
        if (kfs[i].t > cur + 0.08) { target = kfs[i]; break; }
      }
      if (!target) target = kfs[0];
    }
    state.selectedKfId = target.id;
    runtime.lastSelectedKind = 'kf';
    ui.seekTo(tlStart + target.t);
    timeline.updateKfDiamondPositions();
  }

  /** Split the active V1 clip cut at the playhead and partition keyframes cleanly. */
  function splitClipAtPlayhead() {
    const { state, runtime, engine, history, timeline } = AM;
    if (state.sourceType === 'webcam') return;
    history.flushPendingHistory();
    const info = engine.getClipAtTime(state.currentTime);
    const c = info.clip;
    const dur = engine.getClipDur(c);
    if (info.localT < 0.15 || dur - info.localT < 0.15) {
      showToast('Move playhead away from clip edges to split');
      return;
    }
    const splitSrc = Math.min(c.srcEnd - 0.05, Math.max(c.srcStart + 0.05, info.srcT));
    const leftKfs = [], rightKfs = [];
    c.keyframes.forEach(kf => {
      if (kf.t <= info.localT) leftKfs.push({ ...kf, props: { ...kf.props } });
      else rightKfs.push({ ...kf, id: runtime.kfIdSeq++, t: +(kf.t - info.localT).toFixed(3), props: { ...kf.props } });
    });
    const rightClip = engine.makeClip(splitSrc, c.srcEnd, c.speed, c);
    rightClip.keyframes = rightKfs;
    c.srcEnd = splitSrc;
    c.keyframes = leftKfs;
    state.clips.splice(info.index + 1, 0, rightClip);
    state.selectedClipId = rightClip.id;
    runtime.activePlayClipId = rightClip.id;
    runtime.lastSelectedKind = 'clip';
    engine.recalcTimelineDuration();
    timeline.rebuildV1AndKfTrackDOM();
    timeline.redrawClipThumbStrip();
    timeline.syncTimelineUI();
    scheduleRender();
    history.commitHistory('Split clip');
    showToast(`Split clip at ${fmtTime(state.currentTime)}`);
  }

  /** Duplicate the currently selected V1 cut right after itself. */
  function duplicateSelectedClip() {
    const { state, runtime, engine, history, timeline } = AM;
    if (state.sourceType === 'webcam') return;
    history.flushPendingHistory();
    const c = engine.getSelectedClip();
    const idx = state.clips.findIndex(x => x.id === c.id);
    const clone = engine.makeClip(c.srcStart, c.srcEnd, c.speed, c);
    clone.keyframes = c.keyframes.map(k => ({ ...k, id: runtime.kfIdSeq++, props: { ...k.props } }));
    state.clips.splice(idx + 1, 0, clone);
    state.selectedClipId = clone.id;
    runtime.lastSelectedKind = 'clip';
    engine.recalcTimelineDuration();
    engine.clampAnimationsToDuration();
    timeline.renderRulerAndDemoStrips();
    timeline.rebuildV1AndKfTrackDOM();
    timeline.redrawClipThumbStrip();
    timeline.syncTimelineUI();
    history.commitHistory('Duplicate cut');
    showToast('Duplicated cut');
  }

  /** Delete the selected V1 cut (requires at least 2 cuts). */
  function deleteSelectedClip() {
    const { state, runtime, engine, history, timeline, ui } = AM;
    if (state.clips.length <= 1) {
      showToast('Keep at least 1 clip (use Trim or Reset)');
      return false;
    }
    const idx = state.clips.findIndex(c => c.id === state.selectedClipId);
    if (idx < 0) return false;
    history.flushPendingHistory();
    state.clips.splice(idx, 1);
    const next = state.clips[Math.min(idx, state.clips.length - 1)];
    state.selectedClipId = next.id;
    runtime.activePlayClipId = next.id;
    state.selectedKfId = null;
    runtime.lastSelectedKind = state.clips.length > 1 ? 'clip' : null;
    engine.recalcTimelineDuration();
    engine.clampAnimationsToDuration();
    timeline.renderRulerAndDemoStrips();
    timeline.rebuildV1AndKfTrackDOM();
    timeline.redrawClipThumbStrip();
    ui.seekTo(Math.min(state.currentTime, state.duration - 0.05));
    timeline.syncTimelineUI();
    scheduleRender();
    history.commitHistory('Delete cut');
    showToast('Deleted selected cut');
    return true;
  }

  /** Set playback speed multiplier on the selected cut and scale its keyframe offsets. */
  function setSelectedClipSpeed(spd) {
    const { engine, timeline } = AM;
    const c = engine.getSelectedClip();
    const newSpd = Math.max(0.25, Math.min(3.0, spd));
    const ratio = c.speed / newSpd;
    c.keyframes.forEach(kf => { kf.t = +(kf.t * ratio).toFixed(3); });
    c.speed = newSpd;
    engine.recalcTimelineDuration();
    engine.clampAnimationsToDuration();
    timeline.renderRulerAndDemoStrips();
    timeline.rebuildV1AndKfTrackDOM();
    timeline.redrawClipThumbStrip();
    timeline.syncTimelineUI();
    scheduleRender();
  }

  /** Bake original video transform framing into `baseTfs` so crisp upright ASCII regenerates for edited framing/ratio. */
  function reAsciiFromEditedVideo() {
    const { state, engine, history, ui } = AM;
    if (state.sourceType === 'webcam') {
      engine.renderFrame();
      showToast('Re-ASCII refreshed live webcam');
      return;
    }
    history.flushPendingHistory();
    const curInfo = engine.getClipAtTime(state.currentTime);
    const c = curInfo.clip;
    const vals = engine.evalClipValues(c, curInfo.localT);
    const step = {
      scale: vals.origScale ?? 100,
      posX: vals.origPosX ?? 0,
      posY: vals.origPosY ?? 0,
      rotate: vals.origRotate ?? 0
    };
    if (!c.baseTfs) c.baseTfs = [];
    if (engine.hasNonIdentityStep(step)) {
      c.baseTfs.push(step);
    }

    c.scale = 100; c.posX = 0; c.posY = 0; c.rotate = 0;
    c.origScale = 100; c.origPosX = 0; c.origPosY = 0; c.origRotate = 0;
    if (c.keyframes && c.keyframes.length) {
      c.keyframes.forEach(kf => {
        kf.props.scale = 100; kf.props.posX = 0; kf.props.posY = 0; kf.props.rotate = 0;
        kf.props.origScale = 100; kf.props.origPosX = 0; kf.props.origPosY = 0; kf.props.origRotate = 0;
      });
    }

    if (state.viewMode === 'orig') ui.setViewMode('split');
    syncEditControls();
    scheduleRender();
    engine.renderFrame();
    history.commitHistory('Re-ASCII');
    showToast('Re-ASCII: Generated fresh crisp ASCII for edited video');
  }

  /** Step zoom scale by `deltaPct` percent on the active transform target. */
  function nudgeScale(deltaPct) {
    const { state, engine, history } = AM;
    history.flushPendingHistory();
    const info = engine.getClipAtTime(state.currentTime);
    const cur = engine.getActiveDisplayProp(engine.evalClipValues(info.clip, info.localT), 'scale');
    const next = Math.max(20, Math.min(300, Math.round(cur + deltaPct)));
    upsertKeyframeProp('scale', next, true);
    syncEditControls();
    scheduleRender();
    history.commitHistory(deltaPct > 0 ? 'Zoom In' : 'Zoom Out');
  }

  /** Step rotation angle by `deltaDeg` degrees on the active transform target. */
  function nudgeRotate(deltaDeg) {
    const { state, engine, history } = AM;
    history.flushPendingHistory();
    const info = engine.getClipAtTime(state.currentTime);
    const cur = engine.getActiveDisplayProp(engine.evalClipValues(info.clip, info.localT), 'rotate');
    let next = Math.round(cur + deltaDeg);
    while (next > 180) next -= 360;
    while (next < -180) next += 360;
    upsertKeyframeProp('rotate', next, true);
    syncEditControls();
    scheduleRender();
    history.commitHistory('Rotate');
  }

  /** Find the currently selected keyframe pair `{ clip, kf }` if present. */
  function findSelectedKeyframe() {
    const { state } = AM;
    if (!state.selectedKfId) return null;
    for (const c of state.clips) {
      const kf = c.keyframes.find(k => k.id === state.selectedKfId);
      if (kf) return { clip: c, kf };
    }
    return null;
  }

  /** Bind all Edit tab buttons, transform sliders, ratio radios, and Re-ASCII actions. */
  function bindClipControls() {
    const { state, runtime, engine, history, timeline, ui } = AM;

    $('btnSplitClip').onclick = splitClipAtPlayhead;
    $('btnTimelineSplit').onclick = splitClipAtPlayhead;
    $('btnDupClip').onclick = duplicateSelectedClip;
    $('btnDelClip').onclick = deleteSelectedClip;
    $('clipSpeed').oninput = e => { setSelectedClipSpeed(parseFloat(e.target.value)); history.scheduleHistoryCommit('Clip speed'); };
    $('clipSpeed').onchange = () => history.commitHistory('Clip speed');
    document.querySelectorAll('.speed-chip').forEach(ch => {
      ch.onclick = () => { history.flushPendingHistory(); setSelectedClipSpeed(parseFloat(ch.dataset.speed)); history.commitHistory('Clip speed'); };
    });

    $('btnToggleKf').onclick = toggleKeyframeAtPlayhead;
    $('btnTimelineKf').onclick = toggleKeyframeAtPlayhead;
    $('btnKfTrackAdd').onclick = toggleKeyframeAtPlayhead;
    $('btnPrevKf').onclick = () => jumpKeyframe(-1);
    $('btnNextKf').onclick = () => jumpKeyframe(1);
    $('btnClearKfs').onclick = () => {
      const info = engine.getClipAtTime(state.currentTime);
      if (!info.clip.keyframes.length) return;
      history.flushPendingHistory();
      info.clip.keyframes = [];
      state.selectedKfId = null;
      if (runtime.lastSelectedKind === 'kf') runtime.lastSelectedKind = null;
      timeline.rebuildV1AndKfTrackDOM();
      syncEditControls();
      scheduleRender();
      history.commitHistory('Clear keyframes');
      showToast('Cleared clip keyframes');
    };
    $('kfEasing').onchange = e => {
      history.flushPendingHistory();
      state.kfEasing = e.target.value;
      const info = engine.getClipAtTime(state.currentTime);
      const near = engine.findKfAt(info.clip, info.localT);
      if (near) near.easing = state.kfEasing;
      scheduleRender();
      history.commitHistory('Keyframe easing');
    };
    $('autoKfCheck').onchange = e => { state.autoKeyframe = e.target.checked; };

    function bindTransformSlider(id, prop, valId, suffix) {
      $(id).oninput = e => {
        const val = parseFloat(e.target.value);
        $(valId).textContent = `${Math.round(val)}${suffix}`;
        upsertKeyframeProp(prop, val, true);
        history.scheduleHistoryCommit(`Transform ${prop}`);
      };
      $(id).onchange = () => history.commitHistory(`Transform ${prop}`);
    }
    bindTransformSlider('editScale', 'scale', 'valEditScale', '%');
    bindTransformSlider('editPosX', 'posX', 'valEditPosX', '%');
    bindTransformSlider('editPosY', 'posY', 'valEditPosY', '%');
    bindTransformSlider('editRotate', 'rotate', 'valEditRotate', '°');
    bindTransformSlider('editOpacity', 'opacity', 'valEditOpacity', '%');

    $('btnResetTransform').onclick = () => {
      history.flushPendingHistory();
      const info = engine.getClipAtTime(state.currentTime);
      const c = info.clip;
      const near = engine.findKfAt(c, info.localT);
      const t = state.transformTarget || 'both';
      if (t === 'both' || t === 'ascii') {
        c.scale = 100; c.posX = 0; c.posY = 0; c.rotate = 0; c.opacity = 100;
        if (near) { near.props.scale = 100; near.props.posX = 0; near.props.posY = 0; near.props.rotate = 0; near.props.opacity = 100; }
      }
      if (t === 'both' || t === 'orig') {
        c.origScale = 100; c.origPosX = 0; c.origPosY = 0; c.origRotate = 0; c.origOpacity = 100;
        c.baseTfs = [];
        if (near) { near.props.origScale = 100; near.props.origPosX = 0; near.props.origPosY = 0; near.props.origRotate = 0; near.props.origOpacity = 100; }
      }
      syncEditControls();
      scheduleRender();
      history.commitHistory('Reset transform');
    };

    $('btnReAscii').onclick = reAsciiFromEditedVideo;
    $('btnMonitorReAscii').onclick = reAsciiFromEditedVideo;

    $('btnZoomOut').onclick = () => nudgeScale(-20);
    $('btnZoomIn').onclick = () => nudgeScale(20);
    $('btnZoom100').onclick = () => {
      history.flushPendingHistory();
      upsertKeyframeProp('scale', 100, true);
      syncEditControls();
      scheduleRender();
      history.commitHistory('Reset Zoom');
    };
    $('btnRotLeft').onclick = () => nudgeRotate(-90);
    $('btnRotRight').onclick = () => nudgeRotate(90);
    $('btnRot180').onclick = () => nudgeRotate(180);
    $('btnRotZero').onclick = () => {
      history.flushPendingHistory();
      upsertKeyframeProp('rotate', 0, true);
      syncEditControls();
      scheduleRender();
      history.commitHistory('Reset Rotation');
    };

    document.querySelectorAll('#transformTargetGroup input[name="transformTarget"]').forEach(radio => {
      radio.onchange = () => {
        history.flushPendingHistory();
        state.transformTarget = radio.value;
        if (state.transformTarget === 'orig' && state.viewMode === 'ascii') {
          ui.setViewMode('split');
          showToast('Video Only selected (Split compare enabled)');
        } else if (state.transformTarget === 'ascii' && state.viewMode === 'orig') {
          ui.setViewMode('split');
          showToast('ASCII Only selected (Split compare enabled)');
        } else {
          const labels = { both: 'Video + ASCII', orig: 'Video Only', ascii: 'ASCII Only' };
          showToast(`Transform target: ${labels[state.transformTarget] || state.transformTarget}`);
        }
        syncEditControls();
        scheduleRender();
        history.commitHistory('Transform target');
      };
    });

    document.querySelectorAll('#aspectRatioGroup input[name="aspectRatio"]').forEach(radio => {
      radio.onchange = () => {
        history.flushPendingHistory();
        state.aspectRatio = radio.value;
        syncEditControls();
        scheduleRender();
        history.commitHistory(`Ratio ${radio.value === 'orig' ? 'Original' : radio.value}`);
        showToast(`Canvas Ratio: ${radio.value === 'orig' ? 'Original' : radio.value}`);
      };
    });
  }

  Object.assign(AM.timeline, {
    syncEditControls,
    upsertKeyframeProp,
    deleteKeyframeById,
    toggleKeyframeAtPlayhead,
    jumpKeyframe,
    splitClipAtPlayhead,
    duplicateSelectedClip,
    deleteSelectedClip,
    setSelectedClipSpeed,
    reAsciiFromEditedVideo,
    nudgeScale,
    nudgeRotate,
    findSelectedKeyframe,
    bindClipControls
  });
})();
