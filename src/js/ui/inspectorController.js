/**
 * @fileoverview Inspector tabs, presets, ASCII/Color/FX slider bindings, Reset FX, and Transport/Trim bar controls.
 */
(() => {
  'use strict';

  const AM = window.AsciiMagic;
  const { $, fmtTime, showToast, scheduleRender } = AM.core;
  const { PRESETS, KF_SHARED_PROPS } = AM.config;

  /** Push current `AM.state` values into all Inspector & preset DOM controls. */
  function syncInspectorControls() {
    const { state } = AM;
    $('rampSelect').value = state.ramp;
    $('customText').value = state.customText;
    $('charSize').value = state.charSize;
    $('valCharSize').textContent = `${state.charSize} px`;
    $('charAspect').value = state.charAspect;
    $('valCharAspect').textContent = state.charAspect.toFixed(2);
    $('lineHeight').value = state.lineHeight;
    $('valLineHeight').textContent = state.lineHeight.toFixed(2);
    $('threshold').value = state.threshold;
    $('valThreshold').textContent = `${state.threshold}%`;
    $('fontFamily').value = state.fontFamily;
    $('fontWeight').value = state.fontWeight;
    $('invertCheck').checked = state.invert;

    $('colorMode').value = state.colorMode;
    $('duotoneRow').hidden = state.colorMode !== 'duotone';
    $('customInkRow').hidden = state.colorMode !== 'custom';
    $('shadowColor').value = state.shadowColor;
    $('highlightColor').value = state.highlightColor;
    $('customInkColor').value = state.customInkColor;
    $('bgColor').value = state.bgColor;
    $('colorStrength').value = state.colorStrength;
    $('valColorStrength').textContent = `${state.colorStrength}%`;
    $('brightness').value = state.brightness;
    $('valBrightness').textContent = state.brightness;
    $('contrast').value = state.contrast;
    $('valContrast').textContent = state.contrast;
    $('highlights').value = state.highlights;
    $('valHighlights').textContent = String(state.highlights);
    $('saturation').value = state.saturation;
    $('valSaturation').textContent = `${state.saturation}%`;
    $('gamma').value = state.gamma;
    $('valGamma').textContent = state.gamma.toFixed(2);

    $('edgeBoost').value = state.edgeBoost;
    $('valEdgeBoost').textContent = `${state.edgeBoost}%`;
    $('glowAmount').value = state.glowAmount;
    $('valGlowAmount').textContent = `${state.glowAmount}%`;
    $('scanlines').value = state.scanlines;
    $('valScanlines').textContent = `${state.scanlines}%`;
    $('bgGhost').value = state.bgGhost;
    $('valBgGhost').textContent = `${state.bgGhost}%`;
    $('flipH').checked = state.flipH;
    $('flipV').checked = state.flipV;
    $('watermarkText').value = state.watermarkText;
    $('watermarkPos').value = state.watermarkPos;
    $('watermarkOpacity').value = state.watermarkOpacity;
    $('valWatermarkOpacity').textContent = `${state.watermarkOpacity}%`;
    $('hudFps').textContent = `${state.targetFps} fps`;
    document.querySelectorAll('.preset-btn').forEach(b => b.classList.toggle('active', b.dataset.preset === state.activePreset));
    const pDef = PRESETS[state.activePreset];
    $('activePresetPill').textContent = pDef ? pDef.label : 'Custom';
  }

  /** Apply one of the built-in Studio look presets (`neon`, `terminal`, `blocks`, etc.). */
  function applyPreset(key) {
    const { state, timeline } = AM;
    const p = PRESETS[key];
    if (!p) return;
    Object.assign(state, p);
    state.activePreset = key;
    document.querySelectorAll('.preset-btn').forEach(b => b.classList.toggle('active', b.dataset.preset === key));
    $('activePresetPill').textContent = p.label;
    syncInspectorControls();
    timeline.syncTimelineUI();
    scheduleRender();
  }

  /** Clamp and apply timeline trim start time `t`. */
  function setTrimIn(t) {
    const { state, timeline } = AM;
    state.trimIn = Math.max(0, Math.min(state.trimOut - 0.2, t));
    timeline.syncTimelineUI();
  }

  /** Clamp and apply timeline trim end time `t`. */
  function setTrimOut(t) {
    const { state, timeline } = AM;
    state.trimOut = Math.min(state.duration, Math.max(state.trimIn + 0.2, t));
    timeline.syncTimelineUI();
  }

  /** Toggle audio mute state on the underlying video element and transport/track indicators. */
  function toggleMute() {
    const { state, dom } = AM;
    state.muted = !state.muted;
    dom.video.muted = state.muted;
    $('btnMute').textContent = state.muted ? 'Muted' : 'Audio On';
    $('btnMute').classList.toggle('btn-cyan', !state.muted);
    $('btnA1Mute').classList.toggle('active', state.muted);
  }

  /** Bind header resets, panel layout toggles, inspector controls, and transport bar controls. */
  function bindInspectorControls() {
    const { state, runtime, dom, engine, history, timeline, ui } = AM;

    $('btnReset').onclick = () => {
      history.flushPendingHistory();
      state.flipH = false;
      state.flipV = false;
      state.watermarkText = '';
      state.animations = [];
      state.selectedAnimId = null;
      state.showRegionBox = false;
      state.transformTarget = 'both';
      state.aspectRatio = 'orig';
      runtime.lastSelectedKind = null;
      engine.resetClips(state.sourceDuration);
      applyPreset('neon');
      timeline.rebuildV1AndKfTrackDOM();
      timeline.renderAnimUI();
      timeline.redrawClipThumbStrip();
      timeline.syncTimelineUI();
      history.commitHistory('Reset FX');
      showToast('Effects, cuts & keyframes reset');
    };
    $('btnUndo').onclick = () => history.undo();
    $('btnRedo').onclick = () => history.redo();

    $('toggleBin').onclick = () => {
      const ws = $('workspace');
      ws.classList.toggle('hide-bin');
      $('toggleBin').classList.toggle('active', !ws.classList.contains('hide-bin'));
      ui.layoutStage();
    };
    $('toggleInspector').onclick = () => {
      const ws = $('workspace');
      ws.classList.toggle('hide-inspector');
      $('toggleInspector').classList.toggle('active', !ws.classList.contains('hide-inspector'));
      ui.layoutStage();
    };
    $('toggleTimeline').onclick = () => {
      const sh = $('appShell');
      sh.classList.toggle('timeline-collapsed');
      $('toggleTimeline').classList.toggle('active', !sh.classList.contains('timeline-collapsed'));
      ui.layoutStage();
    };

    document.querySelectorAll('.preset-btn').forEach(btn => {
      btn.onclick = () => {
        history.flushPendingHistory();
        applyPreset(btn.dataset.preset);
        history.commitHistory(`Preset: ${PRESETS[btn.dataset.preset]?.label || btn.dataset.preset}`);
      };
    });

    $('qualitySelect').onchange = e => {
      state.maxDim = +e.target.value;
      scheduleRender();
    };
    $('targetFps').oninput = e => {
      state.targetFps = +e.target.value;
      $('valTargetFps').textContent = `${state.targetFps} fps`;
      $('hudFps').textContent = `${state.targetFps} fps`;
    };

    document.querySelectorAll('.tab-btn').forEach(btn => {
      btn.onclick = () => {
        const tab = btn.dataset.tab;
        document.querySelectorAll('.tab-btn').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
        document.querySelectorAll('.tab-pane').forEach(p => p.classList.toggle('active', p.dataset.tab === tab));
        if (window.innerWidth <= 900 && ui.setMobileSection) ui.setMobileSection(tab);
      };
    });

    function bindRange(id, prop, valId, fmt) {
      $(id).oninput = e => {
        const val = parseFloat(e.target.value);
        state[prop] = val;
        if (valId) $(valId).textContent = fmt(val);
        if (KF_SHARED_PROPS.has(prop)) {
          const info = engine.getClipAtTime(state.currentTime);
          if (info.clip && info.clip.keyframes.length > 0 && state.autoKeyframe) {
            timeline.upsertKeyframeProp(prop, val, true);
          }
        }
        timeline.syncTimelineUI();
        scheduleRender();
        history.scheduleHistoryCommit(`Adjust ${prop}`);
      };
      $(id).onchange = () => history.commitHistory(`Adjust ${prop}`);
    }

    bindRange('charSize', 'charSize', 'valCharSize', v => `${v} px`);
    bindRange('charAspect', 'charAspect', 'valCharAspect', v => v.toFixed(2));
    bindRange('lineHeight', 'lineHeight', 'valLineHeight', v => v.toFixed(2));
    bindRange('threshold', 'threshold', 'valThreshold', v => `${v}%`);
    bindRange('colorStrength', 'colorStrength', 'valColorStrength', v => `${v}%`);
    bindRange('brightness', 'brightness', 'valBrightness', v => String(v));
    bindRange('contrast', 'contrast', 'valContrast', v => String(v));
    bindRange('highlights', 'highlights', 'valHighlights', v => String(v));
    bindRange('saturation', 'saturation', 'valSaturation', v => `${v}%`);
    bindRange('gamma', 'gamma', 'valGamma', v => v.toFixed(2));
    bindRange('edgeBoost', 'edgeBoost', 'valEdgeBoost', v => `${v}%`);
    bindRange('glowAmount', 'glowAmount', 'valGlowAmount', v => `${v}%`);
    bindRange('scanlines', 'scanlines', 'valScanlines', v => `${v}%`);
    bindRange('bgGhost', 'bgGhost', 'valBgGhost', v => `${v}%`);
    bindRange('watermarkOpacity', 'watermarkOpacity', 'valWatermarkOpacity', v => `${v}%`);

    $('rampSelect').onchange = e => {
      history.flushPendingHistory();
      state.ramp = e.target.value;
      timeline.syncTimelineUI();
      scheduleRender();
      history.commitHistory('Character ramp');
    };
    $('customText').oninput = e => {
      state.customText = e.target.value;
      state.ramp = state.customText.trim() ? 'custom' : 'standard';
      $('rampSelect').value = state.ramp;
      timeline.syncTimelineUI();
      scheduleRender();
      history.scheduleHistoryCommit('Custom text');
    };
    $('customText').onchange = () => history.commitHistory('Custom text');
    $('btnClearText').onclick = () => {
      history.flushPendingHistory();
      state.customText = '';
      state.ramp = 'standard';
      $('customText').value = '';
      $('rampSelect').value = 'standard';
      timeline.syncTimelineUI();
      scheduleRender();
      history.commitHistory('Clear text');
    };
    $('fontFamily').onchange = e => { history.flushPendingHistory(); state.fontFamily = e.target.value; scheduleRender(); history.commitHistory('Font family'); };
    $('fontWeight').onchange = e => { history.flushPendingHistory(); state.fontWeight = e.target.value; scheduleRender(); history.commitHistory('Font weight'); };
    $('invertCheck').onchange = e => { history.flushPendingHistory(); state.invert = e.target.checked; scheduleRender(); history.commitHistory('Invert brightness'); };

    $('colorMode').onchange = e => {
      history.flushPendingHistory();
      state.colorMode = e.target.value;
      $('duotoneRow').hidden = state.colorMode !== 'duotone';
      $('customInkRow').hidden = state.colorMode !== 'custom';
      timeline.syncTimelineUI();
      scheduleRender();
      history.commitHistory('Color palette');
    };
    $('shadowColor').oninput = e => { state.shadowColor = e.target.value; scheduleRender(); history.scheduleHistoryCommit('Shadow color'); };
    $('shadowColor').onchange = () => history.commitHistory('Shadow color');
    $('highlightColor').oninput = e => { state.highlightColor = e.target.value; scheduleRender(); history.scheduleHistoryCommit('Highlight color'); };
    $('highlightColor').onchange = () => history.commitHistory('Highlight color');
    $('customInkColor').oninput = e => { state.customInkColor = e.target.value; scheduleRender(); history.scheduleHistoryCommit('Ink color'); };
    $('customInkColor').onchange = () => history.commitHistory('Ink color');
    $('bgColor').oninput = e => { state.bgColor = e.target.value; scheduleRender(); history.scheduleHistoryCommit('Background color'); };
    $('bgColor').onchange = () => history.commitHistory('Background color');
    document.querySelectorAll('.swatch-dot').forEach(dot => {
      dot.onclick = () => {
        history.flushPendingHistory();
        state.bgColor = dot.dataset.bg;
        $('bgColor').value = state.bgColor;
        scheduleRender();
        history.commitHistory('Background color');
      };
    });

    $('flipH').onchange = e => { history.flushPendingHistory(); state.flipH = e.target.checked; scheduleRender(); history.commitHistory('Flip horizontal'); };
    $('flipV').onchange = e => { history.flushPendingHistory(); state.flipV = e.target.checked; scheduleRender(); history.commitHistory('Flip vertical'); };
    $('watermarkText').oninput = e => { state.watermarkText = e.target.value; scheduleRender(); history.scheduleHistoryCommit('Watermark text'); };
    $('watermarkText').onchange = () => history.commitHistory('Watermark text');
    $('watermarkPos').onchange = e => { history.flushPendingHistory(); state.watermarkPos = e.target.value; scheduleRender(); history.commitHistory('Watermark position'); };

    $('btnPlay').onclick = () => ui.setPaused(!state.paused);
    $('btnStepBack').onclick = () => { ui.setPaused(true); ui.seekTo(state.currentTime - 1 / state.targetFps); };
    $('btnStepFwd').onclick = () => { ui.setPaused(true); ui.seekTo(state.currentTime + 1 / state.targetFps); };
    $('btnLoop').onclick = () => {
      state.loop = !state.loop;
      $('btnLoop').classList.toggle('active', state.loop);
    };
    $('speedSelect').onchange = e => {
      state.playbackRate = parseFloat(e.target.value);
      dom.video.playbackRate = state.playbackRate;
    };
    $('btnMute').onclick = toggleMute;
    $('btnA1Mute').onclick = toggleMute;

    $('btnSetIn').onclick = () => { history.flushPendingHistory(); setTrimIn(state.currentTime); history.commitHistory('Set Trim In'); showToast(`Trim In: ${fmtTime(state.trimIn)}`); };
    $('btnSetOut').onclick = () => { history.flushPendingHistory(); setTrimOut(state.currentTime); history.commitHistory('Set Trim Out'); showToast(`Trim Out: ${fmtTime(state.trimOut)}`); };
    $('btnResetTrim').onclick = () => {
      history.flushPendingHistory();
      state.trimIn = 0;
      state.trimOut = state.duration;
      timeline.syncTimelineUI();
      history.commitHistory('Reset Trim');
      showToast('Trim range reset');
    };
    $('playTrimCheck').onchange = e => { state.playTrimOnly = e.target.checked; };
    $('trimInInput').oninput = e => {
      const v = parseFloat(e.target.value);
      if (Number.isFinite(v)) { setTrimIn(v); history.scheduleHistoryCommit('Trim In'); }
    };
    $('trimInInput').onchange = () => history.commitHistory('Trim In');
    $('trimOutInput').oninput = e => {
      const v = parseFloat(e.target.value);
      if (Number.isFinite(v)) { setTrimOut(v); history.scheduleHistoryCommit('Trim Out'); }
    };
    $('trimOutInput').onchange = () => history.commitHistory('Trim Out');
  }

  Object.assign(AM.ui, {
    syncInspectorControls,
    applyPreset,
    setTrimIn,
    setTrimOut,
    toggleMute,
    bindInspectorControls
  });
})();
