/**
 * @fileoverview Pointer drag state machine for timeline scrubbing, trim handles, keyframe diamonds, and animation segments.
 */
(() => {
  'use strict';

  const AM = window.AsciiMagic;
  const { $, scheduleRender } = AM.core;

  let dragMode = null; // 'scrub' | 'trimL' | 'trimR' | 'animMove' | 'animL' | 'animR' | 'kfDrag'
  let dragAnimId = null;
  let dragKfRef = null;
  let dragOffsetSec = 0;
  let dragEndSec = 0;

  /** Map a viewport X coordinate inside #timelineTracks to a timeline timestamp in seconds. */
  function timeFromClientX(clientX) {
    const rect = $('timelineTracks').getBoundingClientRect();
    const pad = 8;
    const usable = Math.max(10, rect.width - pad * 2);
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left - pad) / usable));
    return ratio * AM.state.duration;
  }

  /** Begin a timeline item drag session initiated from a handle, diamond, or segment element. */
  function beginTimelineDrag({ mode, animId = null, kfRef = null, offsetSec = 0, endSec = 0 }) {
    dragMode = mode;
    dragAnimId = animId;
    dragKfRef = kfRef;
    dragOffsetSec = offsetSec;
    dragEndSec = endSec;
  }

  /** Bind timeline scrubbing, trim-handle dragging, and shared pointermove/pointerup listeners. */
  function bindTimelineDrag() {
    $('trimHandleL').addEventListener('pointerdown', e => {
      dragMode = 'trimL';
      $('trimHandleL').setPointerCapture(e.pointerId);
      e.stopPropagation();
    });

    $('trimHandleR').addEventListener('pointerdown', e => {
      dragMode = 'trimR';
      $('trimHandleR').setPointerCapture(e.pointerId);
      e.stopPropagation();
    });

    $('timelineTracks').addEventListener('pointerdown', e => {
      if (e.target.closest('.trim-handle') || e.target.closest('.anim-seg') || e.target.closest('.kf-diamond')) return;
      dragMode = 'scrub';
      $('timelineTracks').setPointerCapture(e.pointerId);
      AM.ui.seekTo(timeFromClientX(e.clientX));
    });

    window.addEventListener('pointermove', e => {
      if (!dragMode) return;
      const { state, engine, timeline, ui } = AM;
      const t = timeFromClientX(e.clientX);
      if (dragMode === 'scrub') {
        ui.seekTo(t);
      } else if (dragMode === 'trimL') {
        ui.setTrimIn(t);
        ui.seekTo(state.trimIn);
      } else if (dragMode === 'trimR') {
        ui.setTrimOut(t);
        ui.seekTo(state.trimOut);
      } else if (dragMode === 'kfDrag' && dragKfRef) {
        const { clip, kf } = dragKfRef;
        const tlStart = engine.getClipTlStart(clip.id);
        const dur = engine.getClipDur(clip);
        kf.t = Math.max(0, Math.min(dur, +(t - tlStart).toFixed(3)));
        clip.keyframes.sort((a, b) => a.t - b.t);
        timeline.updateKfDiamondPositions();
        ui.seekTo(tlStart + kf.t);
        scheduleRender();
      } else if (dragMode === 'animMove' || dragMode === 'animL' || dragMode === 'animR') {
        const seg = state.animations.find(s => s.id === dragAnimId);
        if (!seg) return;
        if (dragMode === 'animMove') {
          seg.start = Math.max(0, Math.min(Math.max(0, state.duration - seg.duration), t - dragOffsetSec));
        } else if (dragMode === 'animL') {
          const newStart = Math.max(0, Math.min(dragEndSec - 0.2, t));
          seg.duration = dragEndSec - newStart;
          seg.start = newStart;
        } else if (dragMode === 'animR') {
          seg.duration = Math.max(0.2, Math.min(state.duration - seg.start, t - seg.start));
        }
        timeline.syncAnimInspector(true);
        timeline.updateAnimTrackPositions();
        scheduleRender();
      }
    });

    window.addEventListener('pointerup', () => {
      if (dragMode === 'trimL' || dragMode === 'trimR') AM.history.commitHistory('Trim range');
      else if (dragMode === 'kfDrag') AM.history.commitHistory('Move keyframe');
      else if (dragMode === 'animMove' || dragMode === 'animL' || dragMode === 'animR') AM.history.commitHistory('Animation timing');
      dragMode = null;
      dragAnimId = null;
      dragKfRef = null;
    });
  }

  Object.assign(AM.timeline, {
    timeFromClientX,
    beginTimelineDrag,
    bindTimelineDrag
  });
})();
