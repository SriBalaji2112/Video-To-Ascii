/**
 * @fileoverview Media import, drag-and-drop, webcam capture, demo switching, and adaptive playback loop.
 */
(() => {
  'use strict';

  const AM = window.AsciiMagic;
  const { $, fmtBytes, showToast, scheduleRender } = AM.core;

  let progressTrickleTimer = null;
  let progressHideTimer = null;

  /** Update video/image upload & decode progress across stage card and Media Bin card. */
  function setMediaProgress(pct, statusLabel, opts = {}) {
    const clamped = Math.max(0, Math.min(100, Math.round(pct)));
    const { fileName, fileSize, done = false } = opts;

    const card = $('uploadProgressCard');
    if (card) {
      card.hidden = false;
      card.classList.toggle('done', done);
      if (fileName !== undefined) $('uploadFileName').textContent = fileName;
      if (fileSize !== undefined) $('uploadFileSize').textContent = fmtBytes(fileSize);
      $('uploadBarFill').style.width = `${clamped}%`;
      $('uploadPct').textContent = `${clamped}%`;
      if (statusLabel) $('uploadStatusText').textContent = statusLabel;
    }

    const wrap = $('mediaProgressWrap');
    if (wrap) {
      wrap.hidden = false;
      $('mediaProgressFill').style.width = `${clamped}%`;
      $('mediaProgressPct').textContent = `${clamped}%`;
      if (statusLabel) $('mediaProgressText').textContent = statusLabel;
    }

    if (statusLabel) $('statusText').textContent = statusLabel;
  }

  /** Hide upload progress indicators and cancel any active progress timers. */
  function clearMediaProgress() {
    clearInterval(progressTrickleTimer);
    clearTimeout(progressHideTimer);
    progressTrickleTimer = null;
    progressHideTimer = null;
    if ($('uploadProgressCard')) {
      $('uploadProgressCard').hidden = true;
      $('uploadProgressCard').classList.remove('done');
    }
    if ($('mediaProgressWrap')) $('mediaProgressWrap').hidden = true;
  }

  /** Mark upload/decode progress complete at 100% and fade out cleanly if no newer upload replaced it. */
  function finishMediaProgress(taskId, label = 'Ready') {
    const { runtime } = AM;
    clearInterval(progressTrickleTimer);
    progressTrickleTimer = null;
    if (taskId !== runtime.uploadTaskId) return;
    setMediaProgress(100, label, { done: true });
    clearTimeout(progressHideTimer);
    progressHideTimer = setTimeout(() => {
      if (taskId !== runtime.uploadTaskId) return;
      if ($('uploadProgressCard')) {
        $('uploadProgressCard').hidden = true;
        $('uploadProgressCard').classList.remove('done');
      }
      if ($('mediaProgressWrap')) $('mediaProgressWrap').hidden = true;
    }, 900);
  }

  /** Adaptive frame-paced render loop supporting multi-cut V1 clips, webcam, demo, and images. */
  function mainLoop(now) {
    requestAnimationFrame(mainLoop);
    const { state, runtime, dom, engine, timeline } = AM;
    const { video } = dom;
    const dtMs = Math.min(100, now - runtime.lastDemoTick);
    runtime.lastDemoTick = now;

    if (runtime.activeRecorder && state.sourceType !== 'webcam') return;

    const minFrameMs = 1000 / Math.max(10, state.targetFps);
    const adaptiveGap = Math.max(minFrameMs, runtime.lastRenderMs + 12);

    if (state.sourceType === 'demo') {
      if (state.paused && !runtime.dirtyFrame) return;
      if (!runtime.dirtyFrame && now - runtime.lastRenderEnd < adaptiveGap) return;
      if (!state.paused) {
        state.currentTime += (dtMs / 1000) * state.playbackRate;
        const startT = state.playTrimOnly ? state.trimIn : 0;
        const endT = state.playTrimOnly ? state.trimOut : state.duration;
        if (state.currentTime >= endT) {
          if (state.loop) state.currentTime = startT;
          else { state.currentTime = endT; setPaused(true); }
        }
        timeline.syncPlayheadOnly();
      }
      const r0 = performance.now();
      const info = engine.getClipAtTime(state.currentTime);
      engine.drawDemoScene(info.srcT);
      engine.renderFrame();
      runtime.lastRenderEnd = performance.now();
      runtime.lastRenderMs = runtime.lastRenderEnd - r0;
      runtime.dirtyFrame = false;
    } else if (state.sourceType === 'video') {
      const playing = !video.paused;
      if (!playing && !runtime.dirtyFrame) return;
      if (!runtime.dirtyFrame && now - runtime.lastRenderEnd < adaptiveGap) return;
      if (playing) {
        const curClip = state.clips.find(c => c.id === runtime.activePlayClipId) || engine.getClipAtTime(state.currentTime).clip;
        runtime.activePlayClipId = curClip.id;
        const tlStart = engine.getClipTlStart(curClip.id);
        const clipDur = engine.getClipDur(curClip);
        const rate = Math.max(0.1, Math.min(4, curClip.speed * state.playbackRate));
        if (Math.abs(video.playbackRate - rate) > 0.02) video.playbackRate = rate;

        const localT = Math.max(0, (video.currentTime - curClip.srcStart) / curClip.speed);
        state.currentTime = Math.min(state.duration, tlStart + localT);

        const startT = state.playTrimOnly ? state.trimIn : 0;
        const endT = state.playTrimOnly ? state.trimOut : state.duration;

        if (state.currentTime >= endT - 0.025) {
          if (state.loop) seekTo(startT);
          else { setPaused(true); seekTo(endT); }
        } else if (video.currentTime >= curClip.srcEnd - 0.03) {
          const idx = state.clips.findIndex(c => c.id === curClip.id);
          if (idx >= 0 && idx + 1 < state.clips.length) {
            const nextC = state.clips[idx + 1];
            runtime.activePlayClipId = nextC.id;
            state.currentTime = tlStart + clipDur;
            video.currentTime = nextC.srcStart;
          } else if (state.loop) {
            seekTo(startT);
          } else {
            setPaused(true);
          }
        }
        timeline.syncPlayheadOnly();
      }
      const r0 = performance.now();
      engine.renderFrame();
      runtime.lastRenderEnd = performance.now();
      runtime.lastRenderMs = runtime.lastRenderEnd - r0;
      runtime.dirtyFrame = false;
    } else if (state.sourceType === 'webcam') {
      if (now - runtime.lastRenderEnd < adaptiveGap) return;
      const r0 = performance.now();
      engine.renderFrame();
      runtime.lastRenderEnd = performance.now();
      runtime.lastRenderMs = runtime.lastRenderEnd - r0;
      runtime.dirtyFrame = false;
    } else if (state.sourceType === 'image' && runtime.dirtyFrame) {
      const r0 = performance.now();
      engine.renderFrame();
      runtime.lastRenderEnd = performance.now();
      runtime.lastRenderMs = runtime.lastRenderEnd - r0;
      runtime.dirtyFrame = false;
    }
  }

  /** Pause or resume playback across active video/demo sources. */
  function setPaused(val) {
    const { state, runtime, dom, engine, timeline } = AM;
    const { video } = dom;
    state.paused = val;
    $('btnPlay').textContent = val ? 'Play' : 'Pause';
    if (state.sourceType === 'video') {
      if (val) video.pause();
      else {
        const info = engine.getClipAtTime(state.currentTime);
        runtime.activePlayClipId = info.clip.id;
        video.playbackRate = Math.max(0.1, Math.min(4, info.clip.speed * state.playbackRate));
        if (Math.abs(video.currentTime - info.srcT) > 0.08) video.currentTime = info.srcT;
        video.play().catch(() => {});
      }
    }
    timeline.syncEditControls(true);
    scheduleRender();
  }

  /** Seek timeline playhead to `sec` seconds and synchronize underlying video element. */
  function seekTo(sec) {
    const { state, runtime, dom, engine, timeline } = AM;
    if (state.sourceType === 'webcam') return;
    const dur = Math.max(0.1, state.duration);
    const clamped = Math.max(0, Math.min(dur, sec));
    state.currentTime = clamped;
    const info = engine.getClipAtTime(clamped);
    runtime.activePlayClipId = info.clip.id;
    state.selectedClipId = info.clip.id;
    timeline.syncPlayheadOnly();
    if (state.sourceType === 'video') {
      if (dom.video.seeking) {
        runtime.pendingVideoSeek = info.srcT;
      } else {
        runtime.pendingVideoSeek = null;
        dom.video.currentTime = info.srcT;
      }
    } else if (state.sourceType === 'demo') {
      scheduleRender();
    }
    timeline.syncEditControls(true);
  }

  /** Stop any active webcam capture tracks and hide the live indicator badge. */
  function stopWebcam() {
    const { runtime } = AM;
    if (runtime.webcamStream) {
      runtime.webcamStream.getTracks().forEach(t => t.stop());
      runtime.webcamStream = null;
    }
    $('liveBadge').hidden = true;
  }

  /** Load a local video or still image File object completely offline via Blob URL with staged progress tracking. */
  function loadMediaFile(file) {
    if (!file) return;
    const { state, runtime, dom, engine, history, timeline } = AM;
    const { video, stillImg } = dom;
    stopWebcam();
    clearMediaProgress();
    const taskId = ++runtime.uploadTaskId;
    runtime.thumbTaskId++;
    runtime.cachedVideoThumbs = [];
    if (runtime.objectUrl) {
      URL.revokeObjectURL(runtime.objectUrl);
      runtime.objectUrl = null;
    }
    runtime.objectUrl = URL.createObjectURL(file);

    const sizeLabel = fmtBytes(file.size);
    setMediaProgress(10, `Opening file (${sizeLabel})...`, {
      fileName: file.name,
      fileSize: file.size
    });

    if (file.type.startsWith('image/')) {
      video.pause();
      video.removeAttribute('src');
      state.sourceType = 'image';
      state.fileName = file.name;
      engine.resetClips(5.0);
      setMediaProgress(45, 'Decoding image...');
      stillImg.onload = () => {
        if (taskId !== runtime.uploadTaskId) return;
        $('mediaTitle').textContent = file.name;
        $('mediaMeta').textContent = `${stillImg.naturalWidth}×${stillImg.naturalHeight} • Still Image`;
        $('mediaBadge').textContent = 'Image';
        $('clipTrackLabel').textContent = file.name;
        timeline.rebuildV1AndKfTrackDOM();
        timeline.redrawClipThumbStrip();
        timeline.renderRulerAndDemoStrips();
        engine.clampAnimationsToDuration();
        timeline.syncTimelineUI();
        engine.renderFrame();
        runtime.lastSelectedKind = null;
        history.initHistory();
        finishMediaProgress(taskId, `Loaded ${file.name}`);
        showToast(`Loaded image: ${file.name}`);
      };
      stillImg.onerror = () => {
        if (taskId !== runtime.uploadTaskId) return;
        clearMediaProgress();
        showToast('Could not load image file.');
      };
      stillImg.src = runtime.objectUrl;
      return;
    }

    state.sourceType = 'video';
    state.fileName = file.name;
    let curPct = 12;
    progressTrickleTimer = setInterval(() => {
      if (taskId !== runtime.uploadTaskId) {
        clearInterval(progressTrickleTimer);
        return;
      }
      if (curPct < 36) {
        curPct = Math.min(36, curPct + 4);
        setMediaProgress(curPct, `Loading video stream (${sizeLabel})...`);
      }
    }, 120);

    video.src = runtime.objectUrl;
    video.playbackRate = state.playbackRate;
    video.muted = state.muted;
    $('mediaTitle').textContent = file.name;
    $('mediaMeta').textContent = `${sizeLabel} • Loading...`;
    $('mediaBadge').textContent = 'Local Video';
    $('clipTrackLabel').textContent = file.name;

    video.onloadedmetadata = () => {
      if (taskId !== runtime.uploadTaskId) return;
      clearInterval(progressTrickleTimer);
      progressTrickleTimer = null;
      curPct = Math.max(curPct, 45);
      setMediaProgress(curPct, 'Decoding video frames...');

      const dur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 10;
      engine.resetClips(dur);
      $('mediaMeta').textContent = `${video.videoWidth}×${video.videoHeight} • ${state.duration.toFixed(1)}s • ${sizeLabel}`;
      timeline.rebuildV1AndKfTrackDOM();
      engine.clampAnimationsToDuration();
      timeline.renderRulerAndDemoStrips();
      timeline.syncTimelineUI();
      runtime.lastSelectedKind = null;
      history.initHistory();

      let thumbStarted = false;
      const startThumbs = () => {
        if (thumbStarted || taskId !== runtime.uploadTaskId) return;
        thumbStarted = true;
        setMediaProgress(50, 'Building timeline strip (0/6)...');
        timeline.extractVideoThumbnails(runtime.objectUrl, file.size, (done, total) => {
          if (taskId !== runtime.uploadTaskId) return;
          const pct = 50 + Math.round((done / Math.max(1, total)) * 20);
          setMediaProgress(pct, `Building timeline strip (${done}/${total})...`);
        }).then(async ok => {
          if (!ok || taskId !== runtime.uploadTaskId) return;
          const cloud = AM.cloud;
          if (cloud) {
            await cloud.probeCloudHealth();
          }
          if (cloud && cloud.isAvailable() && cloud.isAutoUploadEnabled() && taskId === runtime.uploadTaskId) {
            try {
              setMediaProgress(72, `Uploading to Cloud (0 / ${sizeLabel})...`);
              await cloud.uploadFileToCloud(file, {
                name: file.name,
                kind: 'source',
                onProgress: (loaded, total) => {
                  if (taskId !== runtime.uploadTaskId) return;
                  const frac = total > 0 ? loaded / total : 0;
                  const pct = 72 + Math.round(frac * 27);
                  setMediaProgress(pct, `Saving to Cloud: ${fmtBytes(loaded)} / ${fmtBytes(total || file.size)}`);
                }
              });
              if (taskId !== runtime.uploadTaskId) return;
              $('mediaBadge').textContent = 'Cloud Synced';
              finishMediaProgress(taskId, `Saved to Cloud: ${file.name}`);
              showToast(`Saved "${file.name}" to Cloud Vault`);
            } catch (err) {
              if (taskId !== runtime.uploadTaskId) return;
              finishMediaProgress(taskId, `Local only (${file.name})`);
              showToast(err && err.status === 401 ? 'Cloud Key required to save uploads' : 'Cloud upload skipped (local mode active)');
            }
          } else {
            finishMediaProgress(taskId, `Playing ${file.name}`);
          }
        });
      };

      video.onloadeddata = () => {
        if (taskId !== runtime.uploadTaskId) return;
        curPct = Math.max(curPct, 58);
        setMediaProgress(curPct, 'First frame decoded...');
        startThumbs();
      };
      setTimeout(startThumbs, 250);
      setPaused(false);
    };
  }

  /** Stream and load a previously saved Cloud Vault video or image into the editor without re-uploading. */
  function loadCloudMedia(item, url) {
    if (!item || !url) return;
    const { state, runtime, dom, engine, history, timeline } = AM;
    const { video, stillImg } = dom;
    stopWebcam();
    clearMediaProgress();
    const taskId = ++runtime.uploadTaskId;
    runtime.thumbTaskId++;
    runtime.cachedVideoThumbs = [];
    if (runtime.objectUrl) {
      URL.revokeObjectURL(runtime.objectUrl);
      runtime.objectUrl = null;
    }

    const sizeLabel = fmtBytes(item.size || 0);
    setMediaProgress(15, `Streaming from Cloud (${sizeLabel})...`, {
      fileName: item.originalName,
      fileSize: item.size || 0
    });

    if ((item.contentType || '').startsWith('image/')) {
      video.pause();
      video.removeAttribute('src');
      state.sourceType = 'image';
      state.fileName = item.originalName;
      engine.resetClips(5.0);
      stillImg.onload = () => {
        if (taskId !== runtime.uploadTaskId) return;
        $('mediaTitle').textContent = item.originalName;
        $('mediaMeta').textContent = `${stillImg.naturalWidth}×${stillImg.naturalHeight} • Cloud Image`;
        $('mediaBadge').textContent = 'Cloud Image';
        $('clipTrackLabel').textContent = item.originalName;
        timeline.rebuildV1AndKfTrackDOM();
        timeline.redrawClipThumbStrip();
        timeline.renderRulerAndDemoStrips();
        engine.clampAnimationsToDuration();
        timeline.syncTimelineUI();
        engine.renderFrame();
        runtime.lastSelectedKind = null;
        history.initHistory();
        finishMediaProgress(taskId, `Loaded from Cloud: ${item.originalName}`);
        showToast(`Loaded from Cloud: ${item.originalName}`);
      };
      stillImg.src = url;
      return;
    }

    state.sourceType = 'video';
    state.fileName = item.originalName;
    video.src = url;
    video.playbackRate = state.playbackRate;
    video.muted = state.muted;
    $('mediaTitle').textContent = item.originalName;
    $('mediaMeta').textContent = `${sizeLabel} • Cloud Stream...`;
    $('mediaBadge').textContent = 'Cloud Video';
    $('clipTrackLabel').textContent = item.originalName;

    video.onloadedmetadata = () => {
      if (taskId !== runtime.uploadTaskId) return;
      const dur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 10;
      engine.resetClips(dur);
      $('mediaMeta').textContent = `${video.videoWidth}×${video.videoHeight} • ${state.duration.toFixed(1)}s • ${sizeLabel}`;
      timeline.rebuildV1AndKfTrackDOM();
      engine.clampAnimationsToDuration();
      timeline.renderRulerAndDemoStrips();
      timeline.syncTimelineUI();
      runtime.lastSelectedKind = null;
      history.initHistory();
      setMediaProgress(70, 'Building timeline strip...');
      timeline.extractVideoThumbnails(url, item.size || 0, (done, total) => {
        if (taskId !== runtime.uploadTaskId) return;
        const pct = 70 + Math.round((done / Math.max(1, total)) * 28);
        setMediaProgress(pct, `Building timeline strip (${done}/${total})...`);
      }).then(ok => {
        if (ok && taskId === runtime.uploadTaskId) {
          finishMediaProgress(taskId, `Playing Cloud: ${item.originalName}`);
        }
      });
      setPaused(false);
    };
  }

  /** Request live camera access via getUserMedia and switch input to live webcam stream. */
  async function startWebcam() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      showToast('Webcam API not available in this browser context.');
      return;
    }
    const { state, runtime, dom, history } = AM;
    try {
      stopWebcam();
      clearMediaProgress();
      runtime.uploadTaskId++;
      runtime.webcamStream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false
      });
      state.sourceType = 'webcam';
      dom.video.srcObject = runtime.webcamStream;
      await dom.video.play();
      $('mediaTitle').textContent = 'Live Camera Feed';
      $('mediaMeta').textContent = `${dom.video.videoWidth || 640}×${dom.video.videoHeight || 480} • LIVE`;
      $('mediaBadge').textContent = 'Live Cam';
      $('clipTrackLabel').textContent = 'Live Webcam Stream';
      $('liveBadge').hidden = false;
      $('liveBadgeText').textContent = 'LIVE CAM';
      $('statusText').textContent = 'Webcam active';
      runtime.lastSelectedKind = null;
      history.initHistory();
      showToast('Webcam feed connected');
    } catch {
      showToast('Webcam permission denied or unavailable.');
    }
  }

  /** Switch active media input back to one of the procedural demo scenes ('orbs' | 'plasma' | 'cube'). */
  function switchToDemo(scene) {
    const { state, runtime, dom, engine, history, timeline } = AM;
    stopWebcam();
    clearMediaProgress();
    runtime.uploadTaskId++;
    dom.video.pause();
    dom.video.srcObject = null;
    runtime.cachedVideoThumbs = [];
    state.sourceType = 'demo';
    state.demoScene = scene;
    const names = { orbs: 'Orbital Neon (Demo)', plasma: 'Cyber Plasma (Demo)', cube: '3D Wire Cube (Demo)' };
    state.fileName = names[scene] || 'Demo';
    engine.resetClips(12.0);
    $('mediaTitle').textContent = state.fileName;
    $('mediaMeta').textContent = '960×540 • 12.0s';
    $('mediaBadge').textContent = 'Sample Clip';
    $('clipTrackLabel').textContent = state.fileName;
    $('statusText').textContent = 'Playing sample';
    timeline.rebuildV1AndKfTrackDOM();
    engine.clampAnimationsToDuration();
    setPaused(false);
    timeline.renderRulerAndDemoStrips();
    timeline.redrawClipThumbStrip();
    timeline.syncTimelineUI();
    runtime.lastSelectedKind = null;
    history.initHistory();
  }

  /** Bind import button, drag-and-drop overlay, webcam button, demo dropdown, and video element events. */
  function bindMediaControls() {
    const { state, runtime, dom } = AM;

    dom.video.addEventListener('seeked', () => {
      if (state.sourceType === 'video') {
        if (runtime.pendingVideoSeek !== null) {
          const next = runtime.pendingVideoSeek;
          runtime.pendingVideoSeek = null;
          if (Math.abs(dom.video.currentTime - next) > 0.01) {
            dom.video.currentTime = next;
            return;
          }
        }
        scheduleRender();
      }
    });

    dom.video.addEventListener('error', () => {
      if (state.sourceType === 'video') {
        runtime.uploadTaskId++;
        clearMediaProgress();
        $('statusText').textContent = 'Codec unsupported';
        showToast('Could not decode video. Try MP4 (H.264) or WebM.');
      }
    });

    $('btnImport').onclick = () => $('fileInput').click();
    $('fileInput').onchange = e => {
      if (e.target.files[0]) loadMediaFile(e.target.files[0]);
      e.target.value = '';
    };
    $('btnWebcam').onclick = startWebcam;
    $('demoSelect').onchange = e => {
      if ($('mobDemoSelect')) $('mobDemoSelect').value = e.target.value;
      switchToDemo(e.target.value);
    };

    let dragDepth = 0;
    window.addEventListener('dragenter', e => {
      e.preventDefault();
      dragDepth++;
      $('dropOverlay').hidden = false;
    });
    window.addEventListener('dragleave', e => {
      e.preventDefault();
      dragDepth = Math.max(0, dragDepth - 1);
      if (dragDepth === 0) $('dropOverlay').hidden = true;
    });
    window.addEventListener('dragover', e => e.preventDefault());
    window.addEventListener('drop', e => {
      e.preventDefault();
      dragDepth = 0;
      $('dropOverlay').hidden = true;
      const f = e.dataTransfer && e.dataTransfer.files[0];
      if (f) loadMediaFile(f);
    });
  }

  Object.assign(AM.ui, {
    mainLoop,
    setPaused,
    seekTo,
    stopWebcam,
    setMediaProgress,
    clearMediaProgress,
    loadMediaFile,
    loadCloudMedia,
    startWebcam,
    switchToDemo,
    bindMediaControls
  });
})();
