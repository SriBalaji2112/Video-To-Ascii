/**
 * @fileoverview Program Monitor stage sizing, view modes (ASCII / Split / Original), and Split wipe divider.
 */
(() => {
  'use strict';

  const AM = window.AsciiMagic;
  const { $ } = AM.core;

  /** Fit #stageFrame inside #stageViewport preserving aspect ratio or explicit zoom factor. */
  function layoutStage() {
    const { state, runtime } = AM;
    const vp = $('stageViewport');
    const frame = $('stageFrame');
    if (!vp || !frame) return;
    const pad = window.innerWidth <= 900 ? 12 : 24;
    const vw = Math.max(120, vp.clientWidth - pad);
    const vh = Math.max(100, vp.clientHeight - pad);
    const fitScale = Math.min(vw / runtime.stageW, vh / runtime.stageH);
    const factor = state.zoom === 'fit' ? fitScale : parseFloat(state.zoom);
    const dw = Math.max(80, Math.floor(runtime.stageW * factor));
    const dh = Math.max(60, Math.floor(runtime.stageH * factor));
    if (dw !== runtime.lastStageDw || dh !== runtime.lastStageDh) {
      runtime.lastStageDw = dw;
      runtime.lastStageDh = dh;
      frame.style.width = dw + 'px';
      frame.style.height = dh + 'px';
    }
  }

  /** Switch preview monitor between 'ascii', 'split', and 'orig' modes. */
  function setViewMode(mode) {
    const { state } = AM;
    state.viewMode = mode;
    $('btnViewAscii').classList.toggle('active', mode === 'ascii');
    $('btnViewSplit').classList.toggle('active', mode === 'split');
    $('btnViewOrig').classList.toggle('active', mode === 'orig');
    const isSplit = mode === 'split';
    $('compareCanvas').hidden = !isSplit;
    $('splitOverlay').hidden = !isSplit;
    updateSplitClip();
    AM.core.scheduleRender();
  }

  /** Position the Split wipe divider and clip #compareCanvas along `state.splitPct`. */
  function updateSplitClip() {
    const { state } = AM;
    $('compareCanvas').style.clipPath = `inset(0 ${100 - state.splitPct}% 0 0)`;
    $('splitDivider').style.left = `${state.splitPct}%`;
  }

  /** Attach monitor controls, stage/timeline ResizeObservers, and Split wipe drag handlers. */
  function bindMonitorControls() {
    const { state, runtime, timeline } = AM;

    new ResizeObserver(layoutStage).observe($('stageViewport'));
    new ResizeObserver(() => {
      const cw = $('timelineTracks').clientWidth;
      if (cw <= 0) return;
      runtime.usableTrackW = Math.max(10, cw - 16);
      timeline.renderRulerAndDemoStrips();
      timeline.redrawClipThumbStrip();
      timeline.syncTimelineUI();
    }).observe($('timelineTracks'));

    $('btnViewAscii').onclick = () => setViewMode('ascii');
    $('btnViewSplit').onclick = () => setViewMode('split');
    $('btnViewOrig').onclick = () => setViewMode('orig');
    $('zoomSelect').onchange = e => {
      state.zoom = e.target.value;
      layoutStage();
    };

    let draggingSplit = false;
    $('splitDivider').addEventListener('pointerdown', e => {
      draggingSplit = true;
      $('splitDivider').setPointerCapture(e.pointerId);
      e.preventDefault();
    });
    window.addEventListener('pointermove', e => {
      if (!draggingSplit) return;
      const rect = $('stageFrame').getBoundingClientRect();
      state.splitPct = Math.max(4, Math.min(96, ((e.clientX - rect.left) / rect.width) * 100));
      updateSplitClip();
    });
    window.addEventListener('pointerup', () => {
      draggingSplit = false;
    });
  }

  Object.assign(AM.ui, {
    layoutStage,
    setViewMode,
    updateSplitClip,
    bindMonitorControls
  });
})();
