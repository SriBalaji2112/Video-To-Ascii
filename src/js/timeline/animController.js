/**
 * @fileoverview Animation segment track DOM, inspector synchronization, +More toggle, and stage region drag/resize.
 */
(() => {
  'use strict';

  const AM = window.AsciiMagic;
  const { $, showToast, scheduleRender } = AM.core;
  const { ANIM_DEFS, MORE_ANIM_SET, MORE_ANIM_SET_2 } = AM.config;

  /** Rebuild AN lane segment pills with pointer drag & trim handles. */
  function rebuildAnimTrackDOM() {
    const { state, runtime, timeline } = AM;
    const inner = $('anLaneInner');
    inner.querySelectorAll('.anim-seg').forEach(el => el.remove());
    $('anEmptyHint').hidden = state.animations.length > 0;

    state.animations.forEach(seg => {
      const el = document.createElement('div');
      el.className = 'anim-seg';
      el.dataset.segId = String(seg.id);
      const lbl = document.createElement('span');
      lbl.className = 'seg-label';
      const hL = document.createElement('div');
      hL.className = 'seg-handle l';
      const hR = document.createElement('div');
      hR.className = 'seg-handle r';
      el.append(lbl, hL, hR);

      el.addEventListener('pointerdown', e => {
        state.selectedAnimId = seg.id;
        runtime.lastSelectedKind = 'anim';
        syncAnimInspector();
        updateAnimTrackPositions();
        const clickT = timeline.timeFromClientX(e.clientX);
        if (e.target === hL) {
          timeline.beginTimelineDrag({ mode: 'animL', animId: seg.id, endSec: seg.start + seg.duration });
          hL.setPointerCapture(e.pointerId);
        } else if (e.target === hR) {
          timeline.beginTimelineDrag({ mode: 'animR', animId: seg.id });
          hR.setPointerCapture(e.pointerId);
        } else {
          timeline.beginTimelineDrag({ mode: 'animMove', animId: seg.id, offsetSec: clickT - seg.start });
          el.setPointerCapture(e.pointerId);
        }
        e.stopPropagation();
      });
      inner.appendChild(el);
    });
    updateAnimTrackPositions();
  }

  /** Reposition AN segment bars along the timeline without rebuilding DOM. */
  function updateAnimTrackPositions() {
    const { state } = AM;
    const dur = Math.max(0.1, state.duration);
    $('anLaneInner').querySelectorAll('.anim-seg').forEach(el => {
      const id = Number(el.dataset.segId);
      const seg = state.animations.find(s => s.id === id);
      if (!seg) return;
      el.classList.toggle('active', id === state.selectedAnimId);
      el.style.left = `${(seg.start / dur) * 100}%`;
      el.style.width = `${(seg.duration / dur) * 100}%`;
      const def = ANIM_DEFS[seg.type] || { label: seg.type };
      el.querySelector('.seg-label').textContent = `${def.label} • ${seg.mode.toUpperCase()}`;
    });
  }

  /** Update interactive spatial animation region overlay on top of the Program Monitor. */
  function syncRegionOverlay() {
    const { state, engine } = AM;
    const seg = engine.getSelectedAnim();
    const show = Boolean(seg && state.showRegionBox);
    $('regionOverlay').hidden = !show;
    $('btnToggleRegionOverlay').classList.toggle('btn-cyan', show);
    if (!show || !seg) return;
    const [bx0, by0, bx1, by1] = engine.getRegionBounds(seg);
    const box = $('regionBox');
    box.style.left = `${bx0 * 100}%`;
    box.style.top = `${by0 * 100}%`;
    box.style.width = `${(bx1 - bx0) * 100}%`;
    box.style.height = `${(by1 - by0) * 100}%`;
    $('regionTag').textContent = seg.invertRegion ? 'OUTSIDE ZONE' : 'ANIM ZONE';
  }

  /** Toggle visibility of the +More(10) and +Next 10 More preset grids. */
  function updateMoreAnimButtons() {
    const { runtime } = AM;
    $('moreAnimGrid').hidden = runtime.moreLevel < 1;
    $('moreAnimGrid2').hidden = runtime.moreLevel < 2;
    $('btnMoreAnims').hidden = runtime.moreLevel >= 2;
    $('btnMoreAnims').textContent = runtime.moreLevel === 0 ? '+ More (10)' : '+ Next 10 More';
    $('btnLessAnims').hidden = runtime.moreLevel === 0;
  }

  /** Synchronize the Anim inspector panel fields with the active animation segment. */
  function syncAnimInspector(skipActiveInputOverwrite = false) {
    const { state, runtime, engine, ui } = AM;
    const seg = engine.getSelectedAnim();
    const list = $('animSegList');
    list.innerHTML = '';
    if (!state.animations.length) {
      const empty = document.createElement('span');
      empty.style.cssText = 'font-size:11.5px;color:var(--fg-dim);';
      empty.textContent = 'Pick any animation below or click + Add';
      list.appendChild(empty);
    } else {
      state.animations.forEach((s, idx) => {
        const pill = document.createElement('button');
        pill.className = 'seg-pill' + (s.id === state.selectedAnimId ? ' active' : '');
        const def = ANIM_DEFS[s.type] || { label: s.type };
        pill.textContent = `#${idx + 1} ${def.label} (${s.start.toFixed(1)}s)`;
        pill.onclick = () => {
          state.selectedAnimId = s.id;
          runtime.lastSelectedKind = 'anim';
          syncAnimInspector();
          updateAnimTrackPositions();
          ui.seekTo(s.start);
        };
        list.appendChild(pill);
      });
    }

    document.querySelectorAll('.anim-card').forEach(btn => {
      btn.classList.toggle('active', Boolean(seg && btn.dataset.anim === seg.type));
    });

    $('btnDupAnim').disabled = !seg;
    $('btnDelAnim').disabled = !seg;
    $('animConfigBox').style.opacity = seg ? '1' : '0.45';
    $('animRegionBox').style.opacity = seg ? '1' : '0.45';

    if (!seg) {
      $('animActiveTag').textContent = 'None';
      updateMoreAnimButtons();
      syncRegionOverlay();
      return;
    }

    if (MORE_ANIM_SET_2.has(seg.type)) runtime.moreLevel = Math.max(runtime.moreLevel, 2);
    else if (MORE_ANIM_SET.has(seg.type)) runtime.moreLevel = Math.max(runtime.moreLevel, 1);
    updateMoreAnimButtons();

    const def = ANIM_DEFS[seg.type] || { label: seg.type };
    $('animActiveTag').textContent = def.label;
    if (!skipActiveInputOverwrite || document.activeElement !== $('animStart')) $('animStart').value = seg.start.toFixed(1);
    if (!skipActiveInputOverwrite || document.activeElement !== $('animDuration')) $('animDuration').value = seg.duration.toFixed(1);
    $('animMode').value = seg.mode;
    $('animEasing').value = seg.easing;
    $('animOrder').value = seg.order;
    $('animStagger').value = seg.stagger;
    $('valAnimStagger').textContent = `${seg.stagger}%`;
    $('animIntensity').value = seg.intensity;
    $('valAnimIntensity').textContent = `${seg.intensity}%`;
    $('animSpeed').value = seg.speed;
    $('valAnimSpeed').textContent = `${seg.speed.toFixed(1)}×`;
    $('animHideOutside').checked = seg.hideOutside;

    $('animRegionMode').value = seg.regionMode;
    $('customRegionSliders').hidden = seg.regionMode !== 'custom';
    $('animRx').value = Math.round(seg.rx);
    $('animRy').value = Math.round(seg.ry);
    $('animRw').value = Math.round(seg.rw);
    $('animRh').value = Math.round(seg.rh);
    $('animInvertRegion').checked = seg.invertRegion;
    syncRegionOverlay();
  }

  /** Re-render both the timeline AN track DOM and the Anim inspector panel. */
  function renderAnimUI() {
    rebuildAnimTrackDOM();
    syncAnimInspector();
  }

  /** Delete the currently selected animation segment. */
  function deleteSelectedAnim() {
    const { state, runtime, history } = AM;
    if (!state.selectedAnimId) return false;
    history.flushPendingHistory();
    state.animations = state.animations.filter(s => s.id !== state.selectedAnimId);
    state.selectedAnimId = state.animations.length ? state.animations[state.animations.length - 1].id : null;
    if (!state.selectedAnimId) state.showRegionBox = false;
    runtime.lastSelectedKind = state.selectedAnimId ? 'anim' : (state.selectedKfId ? 'kf' : null);
    renderAnimUI();
    scheduleRender();
    history.commitHistory('Delete animation');
    showToast('Deleted animation');
    return true;
  }

  /** Context-aware delete action for Delete button / Delete key (cut, keyframe, or animation). */
  function deleteSelectedItem() {
    const { state, runtime, engine, timeline } = AM;
    if (state.sourceType === 'webcam') return false;
    const anim = engine.getSelectedAnim();
    const kfPair = timeline.findSelectedKeyframe();
    const info = engine.getClipAtTime(state.currentTime);
    const nearKf = engine.findKfAt(info.clip, info.localT);

    if (runtime.lastSelectedKind === 'anim' && anim) return deleteSelectedAnim();
    if (runtime.lastSelectedKind === 'kf') {
      if (kfPair) return timeline.deleteKeyframeById(kfPair.clip.id, kfPair.kf.id);
      if (nearKf) return timeline.deleteKeyframeById(info.clip.id, nearKf.id);
    }
    if (runtime.lastSelectedKind === 'clip') return timeline.deleteSelectedClip();

    if (anim) return deleteSelectedAnim();
    if (kfPair) return timeline.deleteKeyframeById(kfPair.clip.id, kfPair.kf.id);
    if (nearKf) return timeline.deleteKeyframeById(info.clip.id, nearKf.id);
    if (state.clips.length > 1) return timeline.deleteSelectedClip();

    showToast('Select a cut (2+ clips), ◆ keyframe, or animation to delete');
    return false;
  }

  /** Bind Animation inspector actions, motion cards, timeline buttons, and stage region box drag/resize. */
  function bindAnimControls() {
    const { state, runtime, engine, history } = AM;

    $('btnAddAnim').onclick = () => {
      history.flushPendingHistory();
      const seg = engine.createAnimSegment('fall');
      history.commitHistory(`Add ${ANIM_DEFS[seg.type].label}`);
      showToast(`Added ${ANIM_DEFS[seg.type].label} at ${seg.start.toFixed(1)}s`);
    };
    $('btnTimelineAddAnim').onclick = () => {
      history.flushPendingHistory();
      const seg = engine.createAnimSegment('fall');
      document.querySelector('.tab-btn[data-tab="animate"]').click();
      history.commitHistory(`Add ${ANIM_DEFS[seg.type].label}`);
      showToast(`Added animation at ${seg.start.toFixed(1)}s`);
    };
    $('btnDupAnim').onclick = () => {
      const cur = engine.getSelectedAnim();
      if (!cur) return;
      history.flushPendingHistory();
      const clone = {
        ...cur,
        id: runtime.animIdSeq++,
        start: Math.min(Math.max(0, state.duration - cur.duration), +(cur.start + cur.duration).toFixed(1))
      };
      state.animations.push(clone);
      state.selectedAnimId = clone.id;
      runtime.lastSelectedKind = 'anim';
      renderAnimUI();
      scheduleRender();
      history.commitHistory('Duplicate animation');
    };
    $('btnDelAnim').onclick = deleteSelectedAnim;
    $('btnTimelineDelete').onclick = deleteSelectedItem;

    document.querySelectorAll('.anim-card').forEach(card => {
      card.onclick = () => {
        history.flushPendingHistory();
        const type = card.dataset.anim;
        const def = ANIM_DEFS[type];
        let seg = engine.getSelectedAnim();
        if (!seg) {
          seg = engine.createAnimSegment(type, state.currentTime < state.duration - 0.5 ? state.currentTime : 0);
        } else {
          seg.type = type;
          seg.mode = def.mode;
          seg.easing = def.easing;
          seg.order = def.order;
          seg.stagger = def.stagger;
          seg.intensity = def.intensity;
          seg.speed = def.speed;
          runtime.lastSelectedKind = 'anim';
          renderAnimUI();
          scheduleRender();
        }
        history.commitHistory(`Animation: ${def.label}`);
        showToast(`Animation: ${def.label}`);
      };
    });

    $('btnMoreAnims').onclick = () => {
      runtime.moreLevel = Math.min(2, runtime.moreLevel + 1);
      updateMoreAnimButtons();
    };
    $('btnLessAnims').onclick = () => {
      runtime.moreLevel = 0;
      updateMoreAnimButtons();
    };

    $('btnSnapAnimHere').onclick = () => {
      const seg = engine.getSelectedAnim();
      if (!seg) return;
      history.flushPendingHistory();
      seg.start = Math.max(0, Math.min(Math.max(0, state.duration - 0.2), +state.currentTime.toFixed(1)));
      seg.duration = Math.min(seg.duration, +(state.duration - seg.start).toFixed(1));
      runtime.lastSelectedKind = 'anim';
      syncAnimInspector();
      updateAnimTrackPositions();
      scheduleRender();
      history.commitHistory('Place animation');
      showToast(`Animation placed at ${seg.start.toFixed(1)}s`);
    };

    function bindAnimInput(id, fn) {
      $(id).oninput = e => {
        const seg = engine.getSelectedAnim();
        if (!seg) return;
        fn(seg, e.target);
        syncAnimInspector(true);
        updateAnimTrackPositions();
        scheduleRender();
        history.scheduleHistoryCommit('Animation setting');
      };
      $(id).onchange = e => {
        const seg = engine.getSelectedAnim();
        if (!seg) return;
        fn(seg, e.target);
        syncAnimInspector(true);
        updateAnimTrackPositions();
        scheduleRender();
        history.commitHistory('Animation setting');
      };
    }

    bindAnimInput('animStart', (s, el) => {
      const v = parseFloat(el.value);
      if (Number.isFinite(v)) {
        s.start = Math.max(0, Math.min(Math.max(0, state.duration - 0.2), v));
        s.duration = Math.min(s.duration, state.duration - s.start);
      }
    });
    bindAnimInput('animDuration', (s, el) => {
      const v = parseFloat(el.value);
      if (Number.isFinite(v)) s.duration = Math.max(0.2, Math.min(state.duration - s.start, v));
    });
    bindAnimInput('animMode', (s, el) => { s.mode = el.value; });
    bindAnimInput('animEasing', (s, el) => { s.easing = el.value; });
    bindAnimInput('animOrder', (s, el) => { s.order = el.value; });
    bindAnimInput('animStagger', (s, el) => { s.stagger = parseInt(el.value, 10); });
    bindAnimInput('animIntensity', (s, el) => { s.intensity = parseInt(el.value, 10); });
    bindAnimInput('animSpeed', (s, el) => { s.speed = parseFloat(el.value); });
    bindAnimInput('animHideOutside', (s, el) => { s.hideOutside = el.checked; });
    bindAnimInput('animRegionMode', (s, el) => {
      s.regionMode = el.value;
      state.showRegionBox = s.regionMode === 'custom';
    });
    bindAnimInput('animRx', (s, el) => { s.rx = Math.max(0, Math.min(95, parseFloat(el.value) || 0)); });
    bindAnimInput('animRy', (s, el) => { s.ry = Math.max(0, Math.min(95, parseFloat(el.value) || 0)); });
    bindAnimInput('animRw', (s, el) => { s.rw = Math.max(5, Math.min(100 - s.rx, parseFloat(el.value) || 20)); });
    bindAnimInput('animRh', (s, el) => { s.rh = Math.max(5, Math.min(100 - s.ry, parseFloat(el.value) || 20)); });
    bindAnimInput('animInvertRegion', (s, el) => { s.invertRegion = el.checked; });

    $('btnToggleRegionOverlay').onclick = () => {
      const seg = engine.getSelectedAnim();
      if (!seg) return;
      if (seg.regionMode !== 'custom') {
        const [x0, y0, x1, y1] = engine.getRegionBounds(seg);
        seg.rx = Math.round(x0 * 100);
        seg.ry = Math.round(y0 * 100);
        seg.rw = Math.round((x1 - x0) * 100);
        seg.rh = Math.round((y1 - y0) * 100);
        seg.regionMode = 'custom';
      }
      state.showRegionBox = !state.showRegionBox;
      syncAnimInspector();
      scheduleRender();
    };

    let regionDrag = null; // 'move' | 'resize'
    let regionStart = null;
    $('regionBox').addEventListener('pointerdown', e => {
      const seg = engine.getSelectedAnim();
      if (!seg) return;
      regionDrag = e.target === $('regionResize') ? 'resize' : 'move';
      const rect = $('stageFrame').getBoundingClientRect();
      regionStart = { mx: e.clientX, my: e.clientY, fw: rect.width, fh: rect.height, rx: seg.rx, ry: seg.ry, rw: seg.rw, rh: seg.rh };
      e.target.setPointerCapture(e.pointerId);
      e.stopPropagation();
    });
    window.addEventListener('pointermove', e => {
      if (!regionDrag || !regionStart) return;
      const seg = engine.getSelectedAnim();
      if (!seg) return;
      const dxPct = ((e.clientX - regionStart.mx) / regionStart.fw) * 100;
      const dyPct = ((e.clientY - regionStart.my) / regionStart.fh) * 100;
      if (regionDrag === 'move') {
        seg.rx = Math.max(0, Math.min(100 - seg.rw, regionStart.rx + dxPct));
        seg.ry = Math.max(0, Math.min(100 - seg.rh, regionStart.ry + dyPct));
      } else {
        seg.rw = Math.max(8, Math.min(100 - seg.rx, regionStart.rw + dxPct));
        seg.rh = Math.max(8, Math.min(100 - seg.ry, regionStart.rh + dyPct));
      }
      seg.regionMode = 'custom';
      syncAnimInspector(true);
      scheduleRender();
    });
    window.addEventListener('pointerup', () => {
      if (regionDrag) history.commitHistory('Animation zone');
      regionDrag = null;
      regionStart = null;
    });
  }

  Object.assign(AM.timeline, {
    rebuildAnimTrackDOM,
    updateAnimTrackPositions,
    syncRegionOverlay,
    updateMoreAnimButtons,
    syncAnimInspector,
    renderAnimUI,
    deleteSelectedAnim,
    deleteSelectedItem,
    bindAnimControls
  });
})();
