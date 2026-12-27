/**
 * @fileoverview Application entry point: wires UI/timeline/export controllers and starts the render loop.
 */
(() => {
  'use strict';

  const AM = window.AsciiMagic;
  const { $ } = AM.core;

  /** Initialize controllers, attach resize listeners, and render initial demo state. */
  function boot() {
    const { state, engine, history, timeline, ui, exporter } = AM;

    ui.bindMonitorControls();
    ui.bindMediaControls();
    ui.bindInspectorControls();
    timeline.bindClipControls();
    timeline.bindAnimControls();
    timeline.bindTimelineDrag();
    ui.bindMobileControls();
    if (AM.cloud && AM.cloud.bindCloudControls) AM.cloud.bindCloudControls();
    exporter.bindSnapshotControls();
    exporter.bindExportControls();
    ui.bindShortcuts();

    window.addEventListener('resize', () => {
      if ($('inspectorPanelTitle') && window.innerWidth > 900) {
        $('inspectorPanelTitle').textContent = 'Inspector';
      }
      ui.layoutStage();
      timeline.renderRulerAndDemoStrips();
      if (state.sourceType === 'demo') timeline.renderDemoThumbStrip();
      timeline.syncTimelineUI();
    });

    engine.resetClips(12.0);
    ui.applyPreset('neon');
    timeline.rebuildV1AndKfTrackDOM();
    timeline.renderAnimUI();
    timeline.renderRulerAndDemoStrips();
    timeline.redrawClipThumbStrip();
    timeline.syncTimelineUI();
    ui.layoutStage();
    history.initHistory();
    requestAnimationFrame(ui.mainLoop);
  }

  boot();
})();
