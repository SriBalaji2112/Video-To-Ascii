/**
 * @fileoverview Undo / Redo snapshot history engine (Ctrl+Z / Ctrl+Y) with debounced slider commits.
 */
(() => {
  'use strict';

  const AM = window.AsciiMagic;
  const { $, showToast, scheduleRender } = AM.core;
  const { MAX_HISTORY, HISTORY_STATE_KEYS } = AM.config;

  let undoStack = [];
  let redoStack = [];
  let lastCommittedSnap = null;
  let histTimer = null;
  let pendingHistLabel = '';
  let isRestoringHistory = false;

  /** Capture a deep JSON snapshot of editable project state, cuts, keyframes, and animations. */
  function captureHistorySnapshot(label = '') {
    const { state, runtime } = AM;
    const data = {};
    for (let i = 0; i < HISTORY_STATE_KEYS.length; i++) {
      const k = HISTORY_STATE_KEYS[i];
      data[k] = state[k];
    }
    data.clips = state.clips.map(c => ({
      ...c,
      baseTfs: (c.baseTfs || []).map(t => ({ ...t })),
      keyframes: c.keyframes.map(k => ({ ...k, props: { ...k.props } }))
    }));
    data.animations = state.animations.map(a => ({ ...a }));
    data.lastSelectedKind = runtime.lastSelectedKind;
    return { label, data, json: JSON.stringify(data) };
  }

  /** Sync Undo/Redo button disabled states and dynamic tooltips. */
  function updateHistoryButtons() {
    const uBtn = $('btnUndo');
    const rBtn = $('btnRedo');
    if (uBtn) {
      uBtn.disabled = undoStack.length === 0;
      const top = undoStack[undoStack.length - 1];
      uBtn.title = top && top.nextLabel ? `Undo: ${top.nextLabel} (Ctrl+Z)` : 'Undo (Ctrl+Z)';
    }
    if (rBtn) {
      rBtn.disabled = redoStack.length === 0;
      const top = redoStack[redoStack.length - 1];
      rBtn.title = top && top.label ? `Redo: ${top.label} (Ctrl+Y)` : 'Redo (Ctrl+Y)';
    }
  }

  /** Reset history stacks around the current baseline state (used on boot or new media load). */
  function initHistory() {
    clearTimeout(histTimer);
    histTimer = null;
    pendingHistLabel = '';
    undoStack = [];
    redoStack = [];
    lastCommittedSnap = captureHistorySnapshot('Initial');
    updateHistoryButtons();
  }

  /** Commit current changes immediately as a named Undo entry. */
  function commitHistory(label = 'Edit') {
    if (isRestoringHistory) return;
    clearTimeout(histTimer);
    histTimer = null;
    pendingHistLabel = '';
    if (!lastCommittedSnap) {
      lastCommittedSnap = captureHistorySnapshot('Initial');
      updateHistoryButtons();
      return;
    }
    const nextSnap = captureHistorySnapshot(label);
    if (nextSnap.json === lastCommittedSnap.json) return;
    lastCommittedSnap.nextLabel = label;
    undoStack.push(lastCommittedSnap);
    if (undoStack.length > MAX_HISTORY) undoStack.shift();
    redoStack = [];
    lastCommittedSnap = nextSnap;
    updateHistoryButtons();
  }

  /** Debounce rapid slider / input edits into a single history step. */
  function scheduleHistoryCommit(label = 'Edit') {
    if (isRestoringHistory) return;
    pendingHistLabel = label;
    clearTimeout(histTimer);
    histTimer = setTimeout(() => commitHistory(pendingHistLabel || label), 450);
  }

  /** Flush any pending debounced commit before applying a discrete action. */
  function flushPendingHistory(fallbackLabel = 'Edit') {
    if (histTimer !== null) {
      const lbl = pendingHistLabel || fallbackLabel;
      clearTimeout(histTimer);
      histTimer = null;
      pendingHistLabel = '';
      commitHistory(lbl);
    }
  }

  /** Restore a captured snapshot onto state and refresh timeline/inspector UI. */
  function applyHistorySnapshot(snap) {
    if (!snap) return;
    const { state, runtime, dom, engine, timeline, ui } = AM;
    isRestoringHistory = true;
    try {
      const d = snap.data;
      for (let i = 0; i < HISTORY_STATE_KEYS.length; i++) {
        const k = HISTORY_STATE_KEYS[i];
        state[k] = d[k];
      }
      state.clips = d.clips.map(c => {
        if (c.id >= runtime.clipIdSeq) runtime.clipIdSeq = c.id + 1;
        return {
          ...c,
          baseTfs: (c.baseTfs || []).map(t => ({ ...t })),
          keyframes: c.keyframes.map(k => {
            if (k.id >= runtime.kfIdSeq) runtime.kfIdSeq = k.id + 1;
            return { ...k, props: { ...k.props } };
          })
        };
      });
      state.animations = d.animations.map(a => {
        if (a.id >= runtime.animIdSeq) runtime.animIdSeq = a.id + 1;
        return { ...a };
      });
      runtime.lastSelectedKind = d.lastSelectedKind || null;

      engine.recalcTimelineDuration();
      if (!state.clips.some(c => c.id === state.selectedClipId) && state.clips.length) {
        state.selectedClipId = state.clips[0].id;
      }
      if (!engine.getSelectedAnim()) state.showRegionBox = false;
      state.currentTime = Math.max(0, Math.min(Math.max(0, state.duration - 0.01), state.currentTime));

      const curInfo = engine.getClipAtTime(state.currentTime);
      runtime.activePlayClipId = curInfo.clip.id;
      if (state.sourceType === 'video' && dom.video.readyState >= 1) {
        dom.video.playbackRate = Math.max(0.1, Math.min(4, curInfo.clip.speed * state.playbackRate));
        if (Math.abs(dom.video.currentTime - curInfo.srcT) > 0.08) dom.video.currentTime = curInfo.srcT;
      } else if (state.sourceType === 'demo') {
        engine.drawDemoScene(curInfo.srcT);
      }

      timeline.renderRulerAndDemoStrips();
      timeline.rebuildV1AndKfTrackDOM();
      timeline.redrawClipThumbStrip();
      timeline.renderAnimUI();
      ui.syncInspectorControls();
      timeline.syncEditControls();
      timeline.syncTimelineUI();
      scheduleRender();
    } finally {
      isRestoringHistory = false;
    }
  }

  /** Step backward one history snapshot. */
  function undo() {
    flushPendingHistory('Edit');
    if (!undoStack.length) {
      showToast('Nothing to undo');
      return false;
    }
    const targetSnap = undoStack.pop();
    const redoLabel = targetSnap.nextLabel || lastCommittedSnap?.label || 'Edit';
    lastCommittedSnap.label = redoLabel;
    redoStack.push(lastCommittedSnap);
    lastCommittedSnap = captureHistorySnapshot();
    applyHistorySnapshot(targetSnap);
    lastCommittedSnap = targetSnap;
    updateHistoryButtons();
    showToast(`Undo: ${redoLabel}`);
    return true;
  }

  /** Step forward one history snapshot. */
  function redo() {
    flushPendingHistory('Edit');
    if (!redoStack.length) {
      showToast('Nothing to redo');
      return false;
    }
    const targetSnap = redoStack.pop();
    const redoLabel = targetSnap.label || 'Edit';
    lastCommittedSnap.nextLabel = redoLabel;
    undoStack.push(lastCommittedSnap);
    applyHistorySnapshot(targetSnap);
    lastCommittedSnap = targetSnap;
    updateHistoryButtons();
    showToast(`Redo: ${redoLabel}`);
    return true;
  }

  AM.history = {
    captureHistorySnapshot,
    updateHistoryButtons,
    initHistory,
    commitHistory,
    scheduleHistoryCommit,
    flushPendingHistory,
    applyHistorySnapshot,
    undo,
    redo
  };
})();
