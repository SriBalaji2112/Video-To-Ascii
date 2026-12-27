/**
 * Shared helpers for Cloudflare Pages Functions backed by Cloudflare R2.
 */

const ALLOWED_MEDIA_PREFIXES = ['video/', 'image/', 'application/octet-stream'];

export function json(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...extraHeaders
    }
  });
}

export function errorJson(status, message) {
  return json({ ok: false, error: message }, status);
}

/** Normalize user-provided filename safely for R2 object keys & Content-Disposition headers. */
export function sanitizeFilename(name) {
  const base = String(name || 'video.mp4').split(/[\\/]/).pop() || 'video.mp4';
  return base.replace(/[^\w.\-() ]+/g, '_').replace(/\s+/g, '-').slice(0, 80) || 'video.mp4';
}

/** Decode base64 UTF-8 or raw filename header cleanly. */
export function decodeHeaderName(raw) {
  if (!raw) return 'video.mp4';
  try {
    return decodeURIComponent(raw).slice(0, 120);
  } catch {
    return String(raw).slice(0, 120);
  }
}

/** Build a sortable, collision-free single-segment R2 object key. */
export function makeVideoKey(originalName, kind = 'source') {
  const stamp = new Date().toISOString().replace(/[-:.TZ]/g, '').slice(0, 14);
  const rand = crypto.randomUUID().slice(0, 8);
  const safe = sanitizeFilename(originalName);
  const prefix = kind === 'export' ? 'exp' : 'src';
  return `${prefix}-${stamp}-${rand}-${safe}`;
}

/** Validate optional STUDIO_ACCESS_KEY protection on write/delete (or read when configured). */
export function authorizeRequest(request, env, isWrite = false) {
  const configuredKey = env && env.STUDIO_ACCESS_KEY ? String(env.STUDIO_ACCESS_KEY).trim() : '';
  if (!configuredKey) return null;

  const requireForAll = String(env.REQUIRE_KEY_FOR_ALL || '').toLowerCase() === 'true';
  if (!isWrite && !requireForAll) return null;

  const provided = request.headers.get('X-Studio-Key') || new URL(request.url).searchParams.get('key') || '';
  if (provided === configuredKey) return null;
  return errorJson(401, 'Studio access key required');
}

/** Validate uploaded media MIME type. */
export function sanitizeContentType(rawType) {
  const ct = String(rawType || 'video/mp4').split(';')[0].trim().toLowerCase();
  if (ALLOWED_MEDIA_PREFIXES.some(p => ct.startsWith(p))) return rawType || 'video/mp4';
  return null;
}

/** Map an R2 object record into the JSON metadata schema expected by the Cloud Vault UI. */
export function formatR2Object(obj) {
  const meta = obj.customMetadata || {};
  const httpMeta = obj.httpMetadata || {};
  const originalName = meta.originalName || obj.key.replace(/^(src|exp)-\d{14}-[a-f0-9]+-/, '');
  const encodedKey = encodeURIComponent(obj.key);
  return {
    key: obj.key,
    originalName,
    kind: meta.kind || (obj.key.startsWith('exp-') ? 'export' : 'source'),
    size: obj.size || 0,
    contentType: httpMeta.contentType || 'video/mp4',
    uploadedAt: meta.uploadedAt || (obj.uploaded ? new Date(obj.uploaded).toISOString() : new Date().toISOString()),
    streamUrl: `/api/videos/${encodedKey}`,
    downloadUrl: `/api/videos/${encodedKey}?download=1`
  };
}

/** Parse standard single HTTP byte Range headers cleanly for R2 partial reads. */
export function parseRangeHeader(rangeHeader) {
  if (!rangeHeader) return null;
  const m = /^bytes=(\d*)-(\d*)$/i.exec(rangeHeader.trim());
  if (!m) return null;
  const [, startStr, endStr] = m;
  if (!startStr && !endStr) return null;
  if (!startStr && endStr) {
    const suffix = Number.parseInt(endStr, 10);
    return Number.isFinite(suffix) && suffix > 0 ? { suffix } : null;
  }
  const offset = Number.parseInt(startStr, 10);
  if (!Number.isFinite(offset) || offset < 0) return null;
  if (!endStr) return { offset };
  const end = Number.parseInt(endStr, 10);
  if (!Number.isFinite(end) || end < offset) return null;
  return { offset, length: end - offset + 1 };
}
