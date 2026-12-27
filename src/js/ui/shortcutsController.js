/**
 * @fileoverview Global keyboard shortcuts (Space, Delete, Ctrl+Z/Ctrl+Y, I/O/B/K) and button focus protection.
 */
(() => {
  'use strict';

  const AM = window.AsciiMagic;
  const { $, fmtTime, showToast, scheduleRender } = AM.core;

  /** Return true when `el` is an active text/number input rather than a slider or button. */
  function isTextEditingTarget(el) {
    if (!el || el === document.body || el === document.documentElement) return false;
    if (el.isContentEditable) return true;
    const tag = el.tagName;
    if (tag === 'TEXTAREA') return true;
    if (tag === 'INPUT') {
      const t = (el.type || 'text').toLowerCase();
      return t === 'text' || t === 'number' || t === 'search' || t === 'email' || t === 'url' || t === 'password';
    }
    return false;
  }

  /** Attach capture-phase blur guards and global editing keyboard shortcuts. */
  function bindShortcuts() {
    const { state, history, timeline, ui, exporter } = AM;

    document.addEventListener('pointerup', e => {
      const ctrl = e.target && e.target.closest && e.target.closest('button, input[type="range"], input[type="checkbox"], input[type="radio"], input[type="color"], .radio-chip');
      if (ctrl) {
        setTimeout(() => {
          if (document.activeElement && !isTextEditingTarget(document.activeElement)) {
            document.activeElement.blur();
          }
        }, 0);
      }
    }, true);

    document.addEventListener('click', e => {
      const ctrl = e.target && e.target.closest && e.target.closest('button, input[type="checkbox"], input[type="radio"], input[type="range"], input[type="color"], .radio-chip');
      if (ctrl && e.detail > 0 && document.activeElement && !isTextEditingTarget(document.activeElement)) {
        document.activeElement.blur();
      }
    }, true);

    document.addEventListener('change', e => {
      const el = e.target;
      if (el && (el.tagName === 'SELECT' || (el.tagName === 'INPUT' && (el.type === 'radio' || el.type === 'checkbox')))) {
        el.blur();
      }
    }, true);

    $('btnShortcuts').onclick = () => { $('shortcutsModal').hidden = false; };
    $('btnCloseShortcuts').onclick = () => { $('shortcutsModal').hidden = true; };

    window.addEventListener('keydown', e => {
      if (e.key === 'Escape') {
        $('exportModal').hidden = true;
        $('snapshotModal').hidden = true;
        $('shortcutsModal').hidden = true;
        if (AM.cloud && $('cloudModal') && !$('cloudModal').hidden) AM.cloud.closeCloudModal();
        return;
      }

      const modalOpen = !$('exportModal').hidden || !$('snapshotModal').hidden || !$('shortcutsModal').hidden || ($('cloudModal') && !$('cloudModal').hidden);
      if (modalOpen) return;

      const mod = e.ctrlKey || e.metaKey;
      const lower = (e.key || '').toLowerCase();

      if (mod && !e.altKey && lower === 'z' && !e.shiftKey) {
        e.preventDefault();
        e.stopPropagation();
        history.undo();
        return;
      }
      if (mod && !e.altKey && (lower === 'y' || (lower === 'z' && e.shiftKey))) {
        e.preventDefault();
        e.stopPropagation();
        history.redo();
        return;
      }

      const active = document.activeElement;
      if (isTextEditingTarget(e.target) || isTextEditingTarget(active)) return;

      if (e.code === 'Space') {
        e.preventDefault();
        e.stopPropagation();
        if (!e.repeat) {
          if (active && typeof active.blur === 'function' && active !== document.body) active.blur();
          ui.setPaused(!state.paused);
        }
        return;
      }

      if ((e.key === 'Delete' || e.key === 'Backspace') && !mod && !e.altKey) {
        e.preventDefault();
        e.stopPropagation();
        timeline.deleteSelectedItem();
        return;
      }

      if (mod || e.altKey) return;

      if (lower === 'i') {
        history.flushPendingHistory();
        ui.setTrimIn(state.currentTime);
        history.commitHistory('Set Trim In');
        showToast(`Trim In: ${fmtTime(state.trimIn)}`);
      } else if (lower === 'o') {
        history.flushPendingHistory();
        ui.setTrimOut(state.currentTime);
        history.commitHistory('Set Trim Out');
        showToast(`Trim Out: ${fmtTime(state.trimOut)}`);
      } else if (lower === 'b') {
        timeline.splitClipAtPlayhead();
      } else if (lower === 'k') {
        timeline.toggleKeyframeAtPlayhead();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        ui.setPaused(true);
        ui.seekTo(state.currentTime - (e.shiftKey ? 1 : 1 / state.targetFps));
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        ui.setPaused(true);
        ui.seekTo(state.currentTime + (e.shiftKey ? 1 : 1 / state.targetFps));
      } else if (e.key === 'Home') {
        e.preventDefault();
        ui.seekTo(state.trimIn);
      } else if (e.key === 'End') {
        e.preventDefault();
        ui.seekTo(state.trimOut);
      } else if (lower === 'c') {
        ui.setViewMode(state.viewMode === 'split' ? 'ascii' : 'split');
      } else if (lower === 'm') {
        history.flushPendingHistory();
        state.colorMode = state.colorMode === 'rgb' ? 'mono' : 'rgb';
        ui.syncInspectorControls();
        timeline.syncTimelineUI();
        scheduleRender();
        history.commitHistory('Color mode toggle');
      } else if (lower === 's') {
        exporter.captureSnapshot();
      }
    }, true);

    window.addEventListener('keyup', e => {
      if (e.code !== 'Space') return;
      const modalOpen = !$('exportModal').hidden || !$('snapshotModal').hidden || !$('shortcutsModal').hidden || ($('cloudModal') && !$('cloudModal').hidden);
      if (modalOpen) return;
      const active = document.activeElement;
      if (isTextEditingTarget(e.target) || isTextEditingTarget(active)) return;
      e.preventDefault();
      e.stopPropagation();
    }, true);
  }

  Object.assign(AM.ui, {
    isTextEditingTarget,
    bindShortcuts
  });
})();
