/**
 * @fileoverview MediaRecorder video exporter with frame-paced canvas capture and AAC-safe MP4 codec selection.
 */
(() => {
  'use strict';

  const AM = window.AsciiMagic;
  const { $, fmtTime, showToast } = AM.core;

  /** Populate #exportFormat with browser-supported MP4 (H.264 + AAC) and WebM options. */
  function populateExportFormats() {
    const sel = $('exportFormat');
    sel.innerHTML = '';
    if (typeof MediaRecorder === 'undefined') {
      const opt = document.createElement('option');
      opt.value = '';
      opt.textContent = 'MediaRecorder unsupported in this browser';
      sel.appendChild(opt);
      return;
    }
    const mp4Aac = [
      { mime: 'video/mp4;codecs=avc1,mp4a.40.2', label: 'MP4 (H.264 + AAC Audio)' },
      { mime: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', label: 'MP4 (H.264 Baseline + AAC)' }
    ];
    const hasMp4Aac = mp4Aac.some(c => MediaRecorder.isTypeSupported(c.mime));
    const candidates = [
      ...mp4Aac,
      ...(hasMp4Aac ? [] : [
        { mime: 'video/mp4;codecs=avc1', label: 'MP4 (H.264 Video Only)' },
        { mime: 'video/mp4', label: 'MP4 (Standard)' }
      ]),
      { mime: 'video/webm;codecs=vp9,opus', label: 'WebM (VP9 High Quality)' },
      { mime: 'video/webm;codecs=vp8,opus', label: 'WebM (VP8 Compatible)' },
      { mime: 'video/webm', label: 'WebM (Default)' }
    ];
    candidates.forEach(c => {
      if (MediaRecorder.isTypeSupported(c.mime)) {
        const opt = document.createElement('option');
        opt.value = c.mime;
        opt.textContent = c.label;
        sel.appendChild(opt);
      }
    });
  }

  /** Abort active export loop/recorder cleanly and restore monitor badges. */
  function cleanupExport() {
    const { state, runtime } = AM;
    cancelAnimationFrame(runtime.exportAnim);
    clearTimeout(runtime.exportAnim);
    if (runtime.activeRecorder && runtime.activeRecorder.state === 'recording') {
      try { runtime.activeRecorder.stop(); } catch {}
    }
    runtime.activeRecorder = null;
    $('liveBadge').hidden = state.sourceType !== 'webcam';
  }

  let lastExportBlob = null;
  let lastExportExt = 'webm';

  /** Bind Export modal open/close/cancel/start workflow buttons. */
  function bindExportControls() {
    const { state, runtime, dom, engine, timeline, ui } = AM;

    $('btnExportModal').onclick = () => {
      populateExportFormats();
      lastExportBlob = null;
      $('exportProgressWrap').hidden = true;
      $('exportDownloadLink').hidden = true;
      if ($('btnSaveExportCloud')) $('btnSaveExportCloud').hidden = true;
      $('btnStartExport').disabled = false;
      $('btnStartExport').textContent = state.sourceType === 'webcam' ? 'Record Live Stream' : 'Start Render';
      $('exportModal').hidden = false;
    };

    $('btnCloseExport').onclick = () => { runtime.exportCancelled = true; cleanupExport(); $('exportModal').hidden = true; };
    $('btnCancelExport').onclick = () => { runtime.exportCancelled = true; cleanupExport(); $('exportModal').hidden = true; };

    if ($('btnSaveExportCloud')) {
      $('btnSaveExportCloud').onclick = async () => {
        if (!lastExportBlob || !AM.cloud) return;
        const btn = $('btnSaveExportCloud');
        btn.disabled = true;
        btn.textContent = 'Uploading 0%...';
        try {
          if (!AM.cloud.isAvailable()) await AM.cloud.probeCloudHealth();
          const stem = (state.fileName || 'ascii-magic').replace(/\.[^.]+$/, '');
          await AM.cloud.uploadFileToCloud(lastExportBlob, {
            name: `${stem}-ascii.${lastExportExt}`,
            kind: 'export',
            onProgress: (loaded, total) => {
              const pct = total > 0 ? Math.min(100, Math.round((loaded / total) * 100)) : 0;
              btn.textContent = `Uploading ${pct}%...`;
            }
          });
          btn.textContent = 'Saved to Cloud ✓';
          showToast('Rendered ASCII video saved to Cloud Vault!');
        } catch (err) {
          btn.disabled = false;
          btn.textContent = 'Save Export to Cloud';
          showToast(err && err.message ? err.message : 'Cloud upload unavailable');
        }
      };
    }

    $('btnStartExport').onclick = async () => {
      if (runtime.activeRecorder && runtime.activeRecorder.state === 'recording') {
        runtime.activeRecorder.stop();
        return;
      }
      const mime = $('exportFormat').value;
      if (!mime) { showToast('Video export is unsupported in this browser.'); return; }

      const fps = parseInt($('exportFps').value, 10) || 30;
      const bitrate = parseInt($('exportBitrate').value, 10) || 4500000;
      const useTrim = $('exportRange').value === 'trim';
      const startT = useTrim ? state.trimIn : 0;
      const endT = useTrim ? state.trimOut : state.duration;
      const ext = mime.includes('mp4') ? 'mp4' : 'webm';
      lastExportExt = ext;
      lastExportBlob = null;

      if (runtime.exportUrl) { URL.revokeObjectURL(runtime.exportUrl); runtime.exportUrl = null; }
      $('exportDownloadLink').hidden = true;
      if ($('btnSaveExportCloud')) $('btnSaveExportCloud').hidden = true;
      $('exportProgressWrap').hidden = false;
      $('exportBarFill').style.width = '0%';
      runtime.exportCancelled = false;

      const stream = dom.out.captureStream(0);
      const exportVideoTrack = stream.getVideoTracks()[0] || null;
      const pushExportFrame = () => {
        if (exportVideoTrack && typeof exportVideoTrack.requestFrame === 'function') {
          exportVideoTrack.requestFrame();
        }
      };
      const frameIntervalMs = 1000 / Math.max(10, fps);
      let exportMime = mime;
      const wantAudio = $('exportAudio').checked && state.sourceType === 'video' && typeof dom.video.captureStream === 'function';
      if (wantAudio) {
        try {
          const vStream = dom.video.captureStream();
          vStream.getAudioTracks().forEach(tr => stream.addTrack(tr));
        } catch {}
      }

      if (exportMime.includes('mp4') && stream.getAudioTracks().length > 0 && !exportMime.includes('mp4a')) {
        const aacFallback = ['video/mp4;codecs=avc1,mp4a.40.2', 'video/mp4;codecs=avc1.42E01E,mp4a.40.2']
          .find(m => MediaRecorder.isTypeSupported(m));
        if (aacFallback) {
          exportMime = aacFallback;
        } else {
          stream.getAudioTracks().forEach(tr => { stream.removeTrack(tr); tr.stop(); });
          showToast('MP4 AAC unsupported here — exporting video track only');
        }
      }

      const chunks = [];
      const recorder = new MediaRecorder(stream, { mimeType: exportMime, videoBitsPerSecond: bitrate });
      runtime.activeRecorder = recorder;

      recorder.ondataavailable = e => { if (e.data && e.data.size > 0) chunks.push(e.data); };
      recorder.onstop = () => {
        cancelAnimationFrame(runtime.exportAnim);
        clearTimeout(runtime.exportAnim);
        stream.getTracks().forEach(tr => { try { tr.stop(); } catch {} });
        runtime.activeRecorder = null;
        $('liveBadge').hidden = state.sourceType !== 'webcam';
        $('btnStartExport').disabled = false;
        $('btnStartExport').textContent = state.sourceType === 'webcam' ? 'Record Live Stream' : 'Start Render';
        if (runtime.exportCancelled) {
          $('exportStatus').textContent = 'Export cancelled.';
          return;
        }
        const blob = new Blob(chunks, { type: recorder.mimeType || exportMime });
        lastExportBlob = blob;
        runtime.exportUrl = URL.createObjectURL(blob);
        const link = $('exportDownloadLink');
        link.href = runtime.exportUrl;
        link.download = `ascii-magic-export.${ext}`;
        link.hidden = false;
        if ($('btnSaveExportCloud')) {
          const saveBtn = $('btnSaveExportCloud');
          saveBtn.hidden = false;
          saveBtn.disabled = false;
          saveBtn.textContent = 'Save Export to Cloud';
        }
        $('exportBarFill').style.width = '100%';
        $('exportStatus').textContent = `Complete (${(blob.size / (1024 * 1024)).toFixed(2)} MB)`;
        link.click();
        showToast('Video export ready!');
      };

      if (state.sourceType === 'webcam') {
        $('liveBadge').hidden = false;
        $('liveBadgeText').textContent = 'REC';
        $('btnStartExport').textContent = 'Stop Recording';
        $('exportStatus').textContent = 'Recording live webcam ASCII...';
        recorder.start(1000);
        const camLoop = () => {
          if (runtime.exportCancelled || !runtime.activeRecorder) return;
          pushExportFrame();
          runtime.exportAnim = setTimeout(camLoop, frameIntervalMs);
        };
        camLoop();
        return;
      }

      runtime.thumbTaskId++;
      $('btnStartExport').disabled = true;
      $('liveBadge').hidden = false;
      $('liveBadgeText').textContent = 'RENDER';
      const prevPaused = state.paused;
      ui.setPaused(true);

      if (state.sourceType === 'video') {
        const isSimpleSingle = state.clips.length === 1 && state.clips[0].speed === 1 && state.clips[0].srcStart === 0;
        const startInfo = engine.getClipAtTime(startT);

        const seekVideoOnce = async t => {
          if (Math.abs(dom.video.currentTime - t) <= 0.02) return;
          await new Promise(res => {
            const onSeek = () => { dom.video.removeEventListener('seeked', onSeek); res(); };
            dom.video.addEventListener('seeked', onSeek);
            dom.video.currentTime = t;
            setTimeout(onSeek, 350);
          });
        };

        await seekVideoOnce(startInfo.srcT);
        state.currentTime = startT;
        runtime.activePlayClipId = startInfo.clip.id;
        dom.video.playbackRate = Math.max(0.1, Math.min(4, startInfo.clip.speed));
        await dom.video.play().catch(() => {});
        await new Promise(res => {
          if (typeof dom.video.requestVideoFrameCallback === 'function') {
            let done = false;
            dom.video.requestVideoFrameCallback(() => { if (!done) { done = true; res(); } });
            setTimeout(() => { if (!done) { done = true; res(); } }, 120);
          } else {
            setTimeout(res, 50);
          }
        });

        engine.renderFrame();
        recorder.start(1000);
        pushExportFrame();

        let lastExportWall = performance.now();
        let lastExportPush = lastExportWall;
        let simTl = startT;
        let lastClipId = startInfo.clip.id;

        const tickVideoExport = now => {
          if (runtime.exportCancelled || !runtime.activeRecorder) return;
          if (now - lastExportPush < frameIntervalMs * 0.85) {
            runtime.exportAnim = requestAnimationFrame(tickVideoExport);
            return;
          }
          const dt = (now - lastExportWall) / 1000;
          lastExportWall = now;
          lastExportPush = now;

          if (isSimpleSingle) {
            simTl = Math.max(simTl, dom.video.currentTime);
          } else {
            if (!dom.video.seeking) simTl += dt;
            const info = engine.getClipAtTime(simTl);
            runtime.activePlayClipId = info.clip.id;
            if (Math.abs(dom.video.playbackRate - info.clip.speed) > 0.02) dom.video.playbackRate = info.clip.speed;
            const clipChanged = info.clip.id !== lastClipId;
            lastClipId = info.clip.id;
            if (((clipChanged && Math.abs(dom.video.currentTime - info.srcT) > 0.12) || Math.abs(dom.video.currentTime - info.srcT) > 0.35) && !dom.video.seeking) {
              dom.video.currentTime = info.srcT;
            }
          }
          state.currentTime = simTl;
          timeline.syncPlayheadOnly();
          const pct = Math.max(0, Math.min(100, ((simTl - startT) / Math.max(0.1, endT - startT)) * 100));
          $('exportBarFill').style.width = `${pct.toFixed(1)}%`;
          $('exportStatus').textContent = `Rendering ${fmtTime(simTl - startT)} / ${fmtTime(endT - startT)}`;
          if (!dom.video.seeking) {
            engine.renderFrame();
            pushExportFrame();
          }
          if (simTl >= endT - 0.02 || (isSimpleSingle && dom.video.ended)) {
            dom.video.pause();
            dom.video.playbackRate = state.playbackRate;
            if (runtime.activeRecorder && runtime.activeRecorder.state === 'recording') recorder.stop();
            if (!prevPaused) ui.setPaused(false);
            return;
          }
          runtime.exportAnim = requestAnimationFrame(tickVideoExport);
        };
        runtime.exportAnim = requestAnimationFrame(tickVideoExport);
      } else {
        let simT = startT;
        state.currentTime = simT;
        if (state.sourceType === 'demo') engine.drawDemoScene(engine.getClipAtTime(simT).srcT);
        engine.renderFrame();
        recorder.start(1000);
        pushExportFrame();

        const stepSec = 1 / Math.max(10, fps);
        let nextDeadline = performance.now() + frameIntervalMs;

        const tickDemoExport = () => {
          if (runtime.exportCancelled || !runtime.activeRecorder) return;
          simT = Math.min(endT, simT + stepSec);
          state.currentTime = simT;
          timeline.syncPlayheadOnly();
          const pct = Math.max(0, Math.min(100, ((simT - startT) / Math.max(0.1, endT - startT)) * 100));
          $('exportBarFill').style.width = `${pct.toFixed(1)}%`;
          $('exportStatus').textContent = `Rendering ${fmtTime(simT - startT)} / ${fmtTime(endT - startT)}`;
          if (state.sourceType === 'demo') engine.drawDemoScene(engine.getClipAtTime(simT).srcT);
          engine.renderFrame();
          pushExportFrame();
          if (simT >= endT - 0.005) {
            setTimeout(() => {
              if (runtime.activeRecorder && runtime.activeRecorder.state === 'recording') recorder.stop();
              if (!prevPaused) ui.setPaused(false);
            }, Math.ceil(frameIntervalMs));
            return;
          }
          const waitMs = Math.max(0, nextDeadline - performance.now());
          nextDeadline += frameIntervalMs;
          runtime.exportAnim = setTimeout(tickDemoExport, waitMs);
        };
        runtime.exportAnim = setTimeout(tickDemoExport, frameIntervalMs);
      }
    };
  }

  Object.assign(AM.exporter, {
    populateExportFormats,
    cleanupExport,
    bindExportControls
  });
})();
