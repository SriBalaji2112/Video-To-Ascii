/**
 * @fileoverview PNG Snapshot capture modal and plain-text ASCII frame clipboard exporter.
 */
(() => {
  'use strict';

  const AM = window.AsciiMagic;
  const { $, showToast } = AM.core;

  /** Fallback clipboard copy path via temporary hidden textarea. */
  function fallbackCopy(txt) {
    const ta = document.createElement('textarea');
    ta.value = txt;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
    showToast('ASCII frame text copied');
  }

  /** Render current frame and copy its plain ASCII text representation to the clipboard. */
  function copyCurrentAsciiText() {
    const { engine } = AM;
    engine.renderFrame();
    const txt = engine.extractAsciiTextNow();
    if (!txt) return;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(txt)
        .then(() => showToast('Current ASCII frame copied to clipboard'))
        .catch(() => fallbackCopy(txt));
    } else {
      fallbackCopy(txt);
    }
  }

  /** Export the current rendered canvas frame as a PNG inside the Snapshot preview modal. */
  function captureSnapshot() {
    const { dom, engine } = AM;
    engine.renderFrame();
    const url = dom.out.toDataURL('image/png');
    $('snapshotImg').src = url;
    $('snapshotDownload').href = url;
    $('snapshotModal').hidden = false;
  }

  /** Bind snapshot & copy-text UI buttons. */
  function bindSnapshotControls() {
    $('btnCopyText').onclick = copyCurrentAsciiText;
    $('btnCopySnapMeta').onclick = copyCurrentAsciiText;
    $('btnSnapshot').onclick = captureSnapshot;
    $('btnCloseSnapshot').onclick = () => { $('snapshotModal').hidden = true; };
  }

  Object.assign(AM.exporter, {
    copyCurrentAsciiText,
    fallbackCopy,
    captureSnapshot,
    bindSnapshotControls
  });
})();
