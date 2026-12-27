/**
 * @fileoverview Cloudflare R2 / local dev cloud storage client & Cloud Video Vault modal controller.
 * Supports direct & >20MB multipart uploads with real XHR byte progress, inline watching, studio reload, download & delete.
 */
(() => {
  'use strict';

  const AM = window.AsciiMagic;
  AM.cloud = AM.cloud || {};

  const { $, fmtBytes, showToast } = AM.core;

  const MULTIPART_THRESHOLD = 20 * 1024 * 1024;
  const PART_SIZE = 10 * 1024 * 1024;
  const STORAGE_KEY_ACCESS = 'asciiMagicCloudKey';
  const STORAGE_KEY_AUTO = 'asciiMagicAutoCloud';

  const vaultState = {
    probed: false,
    available: false,
    provider: 'local',
    authRequiredForWrite: false,
    authRequiredForRead: false,
    filter: 'all',
    videos: [],
    watchingKey: null
  };

  /** Safe localStorage getter for static/file origins. */
  function readPref(key, fallback = '') {
    try {
      const v = localStorage.getItem(key);
      return v === null ? fallback : v;
    } catch {
      return fallback;
    }
  }

  /** Safe localStorage setter. */
  function writePref(key, value) {
    try {
      localStorage.setItem(key, value);
    } catch {}
  }

  /** Current optional STUDIO_ACCESS_KEY saved in browser storage. */
  function getAccessKey() {
    return readPref(STORAGE_KEY_ACCESS, '');
  }

  /** Persist optional STUDIO_ACCESS_KEY. */
  function setAccessKey(val) {
    writePref(STORAGE_KEY_ACCESS, String(val || '').trim());
  }

  /** Whether newly imported local files automatically sync to cloud when available. */
  function isAutoUploadEnabled() {
    return readPref(STORAGE_KEY_AUTO, '1') !== '0';
  }

  /** Persist auto-save toggle. */
  function setAutoUploadEnabled(enabled) {
    writePref(STORAGE_KEY_AUTO, enabled ? '1' : '0');
  }

  /** Build request headers including X-Studio-Key if configured. */
  function authHeaders(extra = {}) {
    const key = getAccessKey();
    return key ? { ...extra, 'X-Studio-Key': key } : { ...extra };
  }

  /** Append `?key=...` or `&key=...` when auth key is set (needed for native `<video>` & `<a>` downloads). */
  function withAccessKey(url) {
    const key = getAccessKey();
    if (!key || !vaultState.authRequiredForRead) return url;
    const sep = url.includes('?') ? '&' : '?';
    return `${url}${sep}key=${encodeURIComponent(key)}`;
  }

  /** Update header/modal status pills reflecting R2 / local dev / offline state. */
  function updateCloudBadges() {
    const hdr = $('cloudHeaderPill');
    const mod = $('cloudStatusBadge');
    let text = '100% Local';
    let isOnline = false;

    if (vaultState.available) {
      isOnline = true;
      text = vaultState.provider === 'cloudflare-r2' ? 'Cloudflare R2' : 'Cloud Ready';
    } else if (vaultState.probed && location.protocol !== 'file:') {
      text = 'R2 Unbound';
    }

    if (hdr) {
      hdr.textContent = text;
      hdr.classList.toggle('local', isOnline || location.protocol === 'file:');
    }
    if (mod) {
      mod.textContent = text;
      mod.classList.toggle('local', isOnline);
    }
    if ($('cloudAuthBar') && vaultState.authRequiredForWrite && !getAccessKey()) {
      $('cloudAuthBar').hidden = false;
    }
  }

  /** Probe `/api/health` to verify Cloudflare R2 binding or local simulation availability. */
  async function probeCloudHealth() {
    if (location.protocol === 'file:') {
      vaultState.probed = true;
      vaultState.available = false;
      vaultState.provider = 'file';
      updateCloudBadges();
      return false;
    }
    try {
      const res = await fetch('/api/health', { cache: 'no-store', headers: authHeaders() });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      vaultState.probed = true;
      vaultState.available = Boolean(data && data.ok && data.configured);
      vaultState.provider = data.provider || 'cloudflare-r2';
      vaultState.authRequiredForWrite = Boolean(data.authRequiredForWrite);
      vaultState.authRequiredForRead = Boolean(data.authRequiredForRead);
      updateCloudBadges();
      return vaultState.available;
    } catch {
      vaultState.probed = true;
      vaultState.available = false;
      vaultState.provider = 'local-only';
      updateCloudBadges();
      return false;
    }
  }

  /** Return true when Cloud R2 / local cloud endpoint is reachable. */
  function isAvailable() {
    return vaultState.available;
  }

  /** Send one XHR PUT binary upload with real byte-level progress events. */
  function xhrPutBinary(url, bodyBlob, headers, onProgress) {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('PUT', url);
      Object.entries(headers || {}).forEach(([k, v]) => {
        if (v !== undefined && v !== null) xhr.setRequestHeader(k, String(v));
      });
      xhr.upload.onprogress = e => {
        if (e.lengthComputable && onProgress) {
          onProgress(e.loaded, e.total);
        }
      };
      xhr.onload = () => {
        let payload = null;
        try { payload = JSON.parse(xhr.responseText); } catch {}
        if (xhr.status >= 200 && xhr.status < 300) {
          resolve(payload);
        } else {
          const err = new Error((payload && payload.error) || `Upload failed (${xhr.status})`);
          err.status = xhr.status;
          reject(err);
        }
      };
      xhr.onerror = () => reject(new Error('Network error during cloud upload'));
      xhr.onabort = () => reject(new Error('Cloud upload cancelled'));
      xhr.send(bodyBlob);
    });
  }

  /**
   * Upload a File or Blob to Cloud Vault (`/api/videos` or `/api/videos/multipart`).
   * Uses raw streaming PUT <= 20MB and 10MB R2 multipart chunks above 20MB.
   */
  async function uploadFileToCloud(fileOrBlob, opts = {}) {
    if (!vaultState.probed) await probeCloudHealth();
    if (!vaultState.available) {
      throw new Error('Cloud storage is not connected');
    }

    const name = opts.name || fileOrBlob.name || `ascii-magic-${Date.now()}.mp4`;
    const kind = opts.kind === 'export' ? 'export' : 'source';
    const contentType = fileOrBlob.type || 'video/mp4';
    const total = fileOrBlob.size || 0;
    const onProgress = opts.onProgress;

    if (total <= MULTIPART_THRESHOLD) {
      const res = await xhrPutBinary(
        '/api/videos',
        fileOrBlob,
        authHeaders({
          'Content-Type': contentType,
          'X-File-Name': encodeURIComponent(name),
          'X-File-Kind': kind
        }),
        (loaded, t) => {
          if (onProgress) onProgress(loaded, t || total);
        }
      );
      if (onProgress) onProgress(total, total);
      return res.video;
    }

    // Large video (> 20 MB): R2 Multipart Upload in 10 MB parts
    const createRes = await fetch('/api/videos/multipart?action=create', {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        originalName: encodeURIComponent(name),
        kind,
        contentType
      })
    });
    const createData = await createRes.json().catch(() => null);
    if (!createRes.ok || !createData || !createData.uploadId) {
      const err = new Error((createData && createData.error) || `Multipart init failed (${createRes.status})`);
      err.status = createRes.status;
      throw err;
    }

    const { key, uploadId } = createData;
    const parts = [];
    const totalParts = Math.ceil(total / PART_SIZE);

    try {
      for (let i = 0; i < totalParts; i++) {
        const start = i * PART_SIZE;
        const end = Math.min(total, start + PART_SIZE);
        const chunk = fileOrBlob.slice(start, end);
        const partNumber = i + 1;
        const partUrl = `/api/videos/multipart?action=part&key=${encodeURIComponent(key)}&uploadId=${encodeURIComponent(uploadId)}&partNumber=${partNumber}`;
        const partRes = await xhrPutBinary(
          partUrl,
          chunk,
          authHeaders({ 'Content-Type': 'application/octet-stream' }),
          loaded => {
            if (onProgress) onProgress(Math.min(total, start + loaded), total);
          }
        );
        parts.push({ partNumber: partRes.partNumber, etag: partRes.etag });
      }

      const compRes = await fetch('/api/videos/multipart?action=complete', {
        method: 'POST',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ key, uploadId, parts, originalName: name, kind, contentType })
      });
      const compData = await compRes.json().catch(() => null);
      if (!compRes.ok || !compData || !compData.video) {
        throw new Error((compData && compData.error) || 'Failed to finalize multipart upload');
      }
      if (onProgress) onProgress(total, total);
      return compData.video;
    } catch (err) {
      fetch(`/api/videos/multipart?key=${encodeURIComponent(key)}&uploadId=${encodeURIComponent(uploadId)}`, {
        method: 'DELETE',
        headers: authHeaders()
      }).catch(() => {});
      throw err;
    }
  }

  /** Format ISO timestamp compactly for video cards. */
  function fmtDateShort(iso) {
    try {
      const d = new Date(iso);
      return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) + ' ' +
        d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
    } catch {
      return '';
    }
  }

  /** Stop and hide the inline Cloud Vault preview video player. */
  function closeCloudPlayer() {
    const player = $('cloudVideoPlayer');
    if (player) {
      player.pause();
      player.removeAttribute('src');
      player.load();
    }
    vaultState.watchingKey = null;
    if ($('cloudPlayerWrap')) $('cloudPlayerWrap').hidden = true;
  }

  /** Play a cloud video item inside the inline modal `<video>` player. */
  function watchCloudVideo(item) {
    const wrap = $('cloudPlayerWrap');
    const player = $('cloudVideoPlayer');
    const dl = $('cloudPlayerDownload');
    if (!wrap || !player) return;

    vaultState.watchingKey = item.key;
    $('cloudPlayerTitle').textContent = item.originalName;
    if (dl) {
      dl.href = withAccessKey(item.downloadUrl);
      dl.download = item.originalName;
    }
    $('btnCloudPlayerEdit').onclick = () => openCloudVideoInEditor(item);
    player.src = withAccessKey(item.streamUrl);
    wrap.hidden = false;
    player.play().catch(() => {});
  }

  /** Close Cloud Vault and load a cloud video/image into the ASCII Magic editor timeline. */
  function openCloudVideoInEditor(item) {
    closeCloudPlayer();
    $('cloudModal').hidden = true;
    AM.ui.loadCloudMedia(item, withAccessKey(item.streamUrl));
  }

  /** Delete an object from R2 / local cloud storage and refresh the list. */
  async function deleteCloudVideo(item) {
    try {
      const res = await fetch(`/api/videos/${encodeURIComponent(item.key)}`, {
        method: 'DELETE',
        headers: authHeaders()
      });
      if (res.status === 401) {
        $('cloudAuthBar').hidden = false;
        showToast('Enter Studio Access Key to delete cloud files');
        return;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      if (vaultState.watchingKey === item.key) closeCloudPlayer();
      showToast(`Deleted from cloud: ${item.originalName}`);
      await refreshCloudList();
    } catch {
      showToast('Failed to delete cloud video');
    }
  }

  /** Render filtered cloud video cards safely without innerHTML user-string interpolation. */
  function renderCloudList() {
    const listEl = $('cloudVideoList');
    if (!listEl) return;
    listEl.innerHTML = '';

    if (!vaultState.available) {
      const empty = document.createElement('div');
      empty.className = 'cloud-empty';
      empty.textContent = location.protocol === 'file:'
        ? 'Opened via file:// (offline mode). Deploy to Cloudflare Pages with R2 or run "python server.py" to sync, watch, and download videos in the Cloud Vault.'
        : 'Cloud R2 storage is not connected yet. Bind R2 bucket "VIDEOS_BUCKET" in Cloudflare Pages Settings or run "python server.py" locally.';
      listEl.appendChild(empty);
      $('cloudSummary').textContent = 'Offline';
      return;
    }

    const filtered = vaultState.videos.filter(v =>
      vaultState.filter === 'all' ? true : v.kind === vaultState.filter
    );
    const totalBytes = filtered.reduce((acc, v) => acc + (v.size || 0), 0);
    $('cloudSummary').textContent = `${filtered.length} video${filtered.length === 1 ? '' : 's'} • ${fmtBytes(totalBytes)}`;

    if (!filtered.length) {
      const empty = document.createElement('div');
      empty.className = 'cloud-empty';
      empty.textContent = 'No videos in Cloud Vault yet. Import a video into the editor or click "+ Upload to Cloud" above.';
      listEl.appendChild(empty);
      return;
    }

    filtered.forEach(item => {
      const row = document.createElement('div');
      row.className = 'cloud-item';

      const info = document.createElement('div');
      info.className = 'cloud-item-info';

      const nameEl = document.createElement('div');
      nameEl.className = 'cloud-item-name';
      nameEl.textContent = item.originalName;

      const metaEl = document.createElement('div');
      metaEl.className = 'cloud-item-meta';

      const badge = document.createElement('span');
      badge.className = 'pill' + (item.kind === 'export' ? ' local' : '');
      badge.textContent = item.kind === 'export' ? 'ASCII Export' : 'Uploaded';

      const sizeSpan = document.createElement('span');
      sizeSpan.textContent = fmtBytes(item.size);

      const dateSpan = document.createElement('span');
      dateSpan.textContent = fmtDateShort(item.uploadedAt);

      metaEl.append(badge, sizeSpan, dateSpan);
      info.append(nameEl, metaEl);

      const actions = document.createElement('div');
      actions.className = 'cloud-item-actions';

      const btnWatch = document.createElement('button');
      btnWatch.className = 'btn btn-sm btn-cyan';
      btnWatch.textContent = '▶ Watch';
      btnWatch.onclick = () => watchCloudVideo(item);

      const btnEdit = document.createElement('button');
      btnEdit.className = 'btn btn-sm';
      btnEdit.textContent = 'Edit ASCII';
      btnEdit.onclick = () => openCloudVideoInEditor(item);

      const btnDl = document.createElement('a');
      btnDl.className = 'btn btn-sm';
      btnDl.href = withAccessKey(item.downloadUrl);
      btnDl.download = item.originalName;
      btnDl.textContent = '⬇ Download';
      btnDl.style.textDecoration = 'none';

      const btnDel = document.createElement('button');
      btnDel.className = 'btn btn-sm btn-ghost';
      btnDel.textContent = 'Del';
      btnDel.style.color = 'var(--danger)';
      btnDel.title = 'Delete from cloud';
      btnDel.onclick = () => deleteCloudVideo(item);

      actions.append(btnWatch, btnEdit, btnDl, btnDel);
      row.append(info, actions);
      listEl.appendChild(row);
    });
  }

  /** Fetch saved videos list from `/api/videos` and re-render the Vault list. */
  async function refreshCloudList() {
    if (!vaultState.probed) await probeCloudHealth();
    if (!vaultState.available) {
      renderCloudList();
      return;
    }
    try {
      const res = await fetch('/api/videos', { cache: 'no-store', headers: authHeaders() });
      if (res.status === 401) {
        $('cloudAuthBar').hidden = false;
        const empty = $('cloudVideoList');
        if (empty) {
          empty.innerHTML = '';
          const msg = document.createElement('div');
          msg.className = 'cloud-empty';
          msg.textContent = 'Access key required. Enter STUDIO_ACCESS_KEY above and click Save Key.';
          empty.appendChild(msg);
        }
        return;
      }
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || 'Failed to load list');
      vaultState.videos = data.videos || [];
      renderCloudList();
    } catch {
      showToast('Could not fetch cloud video list');
    }
  }

  /** Open the Cloud Video Vault modal and refresh saved videos. */
  async function openCloudModal() {
    $('cloudModal').hidden = false;
    await probeCloudHealth();
    await refreshCloudList();
  }

  /** Close the Cloud Video Vault modal and stop any active modal video playback. */
  function closeCloudModal() {
    closeCloudPlayer();
    $('cloudModal').hidden = true;
  }

  /** Bind Cloud Vault modal buttons, filters, auth key bar, direct upload & auto-save toggle. */
  function bindCloudControls() {
    const autoCheck = $('autoCloudUploadCheck');
    if (autoCheck) {
      autoCheck.checked = isAutoUploadEnabled();
      autoCheck.onchange = e => setAutoUploadEnabled(e.target.checked);
    }

    $('btnCloudVault').onclick = openCloudModal;
    $('btnBinOpenCloud').onclick = openCloudModal;
    $('btnCloseCloud').onclick = closeCloudModal;
    $('btnCloudRefresh').onclick = refreshCloudList;
    $('btnCloseCloudPlayer').onclick = closeCloudPlayer;
    $('btnCloudAuth').onclick = () => {
      $('cloudAuthBar').hidden = !$('cloudAuthBar').hidden;
      if (!$('cloudAuthBar').hidden) $('cloudAccessKeyInput').value = getAccessKey();
    };
    $('btnSaveCloudKey').onclick = async () => {
      setAccessKey($('cloudAccessKeyInput').value);
      $('cloudAuthBar').hidden = true;
      await probeCloudHealth();
      await refreshCloudList();
      showToast('Cloud access key updated');
    };

    document.querySelectorAll('.cloud-filter-btn').forEach(btn => {
      btn.onclick = () => {
        vaultState.filter = btn.dataset.filter || 'all';
        document.querySelectorAll('.cloud-filter-btn').forEach(b => b.classList.toggle('active', b === btn));
        renderCloudList();
      };
    });

    $('btnCloudUploadDirect').onclick = () => $('cloudFileInput').click();
    $('cloudFileInput').onchange = async e => {
      const files = Array.from(e.target.files || []);
      e.target.value = '';
      if (!files.length) return;
      if (!vaultState.available) {
        showToast('Cloud storage is not connected yet');
        return;
      }
      const wrap = $('cloudUploadWrap');
      wrap.hidden = false;
      try {
        for (let i = 0; i < files.length; i++) {
          const f = files[i];
          await uploadFileToCloud(f, {
            name: f.name,
            kind: 'source',
            onProgress: (loaded, total) => {
              const pct = total > 0 ? Math.min(100, Math.round((loaded / total) * 100)) : 0;
              $('cloudUploadText').textContent = `Uploading ${f.name} (${fmtBytes(loaded)} / ${fmtBytes(total)})`;
              $('cloudUploadPct').textContent = `${pct}%`;
              $('cloudUploadFill').style.width = `${pct}%`;
            }
          });
        }
        showToast(`Uploaded ${files.length} file${files.length === 1 ? '' : 's'} to Cloud`);
        await refreshCloudList();
      } catch (err) {
        if (err && err.status === 401) $('cloudAuthBar').hidden = false;
        showToast(err && err.message ? err.message : 'Cloud upload failed');
      } finally {
        wrap.hidden = true;
        $('cloudUploadFill').style.width = '0%';
      }
    };

    probeCloudHealth();
  }

  Object.assign(AM.cloud, {
    probeCloudHealth,
    isAvailable,
    isAutoUploadEnabled,
    uploadFileToCloud,
    refreshCloudList,
    openCloudModal,
    closeCloudModal,
    bindCloudControls
  });
})();
