/**
 * @fileoverview Shared application namespace and low-level DOM / formatting / math utilities.
 */
(() => {
  'use strict';

  const AM = window.AsciiMagic || (window.AsciiMagic = {
    core: {},
    config: {},
    state: {},
    runtime: {},
    history: {},
    engine: {},
    timeline: {},
    ui: {},
    exporter: {},
    dom: {}
  });

  /** Lookup an element by ID. */
  const $ = id => document.getElementById(id);

  /** Format seconds as MM:SS.CS. */
  function fmtTime(sec) {
    if (!Number.isFinite(sec) || sec < 0) sec = 0;
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    const cs = Math.floor((sec % 1) * 100);
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
  }

  /** Format a byte count into a compact human-readable size string. */
  function fmtBytes(bytes) {
    if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
    if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  }

  /** Parse a #rgb or #rrggbb hex string into [r, g, b]. */
  function hexToRgb(hex) {
    const clean = hex.replace('#', '');
    const num = parseInt(clean.length === 3 ? clean.replace(/(.)/g, '$1$1') : clean, 16) || 0;
    return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
  }

  let toastTimer = null;
  /** Show a temporary floating status pill at the bottom of the stage. */
  function showToast(msg) {
    const el = $('toastMsg');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
  }

  /** Deterministic 0..1 hash for cell coordinates (x, y) and seed salt. */
  function cellHash(x, y, salt) {
    let n = Math.imul(x + 374761393, 668265263) ^ Math.imul(y + 1274126177, 2246822519) ^ (salt | 0);
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
  }

  /** Mark the current frame dirty so the adaptive loop re-renders it cleanly. */
  function scheduleRender() {
    AM.runtime.dirtyFrame = true;
  }

  Object.assign(AM.core, {
    $,
    fmtTime,
    fmtBytes,
    hexToRgb,
    showToast,
    cellHash,
    scheduleRender
  });
})();
