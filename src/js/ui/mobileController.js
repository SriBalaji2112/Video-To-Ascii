/**
 * @fileoverview CapCut-style mobile bottom navigation and bottom drawer sheet controller (<= 900px).
 */
(() => {
  'use strict';

  const AM = window.AsciiMagic;
  const { $ } = AM.core;
  const { INSPECTOR_TAB_TITLES } = AM.config;

  /** Switch the mobile bottom area between Timeline and one of the Inspector/Presets sheets. */
  function setMobileSection(section) {
    const { runtime, timeline, ui } = AM;
    runtime.activeMobileSection = section;
    const shell = $('appShell');
    shell.classList.remove('mobile-sheet-inspector', 'mobile-sheet-bin');
    if (section === 'presets') {
      shell.classList.add('mobile-sheet-bin');
    } else if (section !== 'timeline') {
      shell.classList.add('mobile-sheet-inspector');
      document.querySelectorAll('.tab-btn').forEach(b => b.classList.toggle('active', b.dataset.tab === section));
      document.querySelectorAll('.tab-pane').forEach(p => p.classList.toggle('active', p.dataset.tab === section));
      if ($('inspectorPanelTitle')) {
        $('inspectorPanelTitle').textContent = window.innerWidth <= 900 ? (INSPECTOR_TAB_TITLES[section] || 'Inspector') : 'Inspector';
      }
    }
    document.querySelectorAll('.mobile-nav-btn').forEach(b => {
      b.classList.toggle('active', b.dataset.mob === section);
    });
    requestAnimationFrame(() => {
      ui.layoutStage();
      if (section === 'timeline') {
        const cw = $('timelineTracks').clientWidth;
        if (cw > 0) runtime.usableTrackW = Math.max(10, cw - 16);
        timeline.renderRulerAndDemoStrips();
        timeline.redrawClipThumbStrip();
        timeline.syncTimelineUI();
      }
    });
  }

  /** Bind mobile bottom nav buttons, sheet Done buttons, and mobile Presets quick actions. */
  function bindMobileControls() {
    const { runtime, ui } = AM;

    document.querySelectorAll('.mobile-nav-btn').forEach(btn => {
      btn.onclick = () => {
        const target = btn.dataset.mob;
        setMobileSection(runtime.activeMobileSection === target && target !== 'timeline' ? 'timeline' : target);
      };
    });

    $('btnCloseMobileBin').onclick = () => setMobileSection('timeline');
    $('btnCloseMobileInspector').onclick = () => setMobileSection('timeline');
    if ($('btnMobCloud')) $('btnMobCloud').onclick = () => AM.cloud.openCloudModal();
    $('btnMobWebcam').onclick = ui.startWebcam;
    $('btnMobCopyTxt').onclick = () => $('btnCopyText').click();
    $('btnMobShortcuts').onclick = () => $('btnShortcuts').click();
    $('mobDemoSelect').onchange = e => {
      $('demoSelect').value = e.target.value;
      ui.switchToDemo(e.target.value);
    };
  }

  Object.assign(AM.ui, {
    setMobileSection,
    bindMobileControls
  });
})();
