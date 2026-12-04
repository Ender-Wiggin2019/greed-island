const PRIVATE_ART_CACHE = 'private, max-age=3600, must-revalidate';
const PRIVATE_DOCUMENT_CACHE = 'private, max-age=60, must-revalidate';
const PRIVATE_OTHER_CACHE = 'private, max-age=300, must-revalidate';

export function staticCacheControl(pathname, contentType = '') {
  const normalizedPath = String(pathname ?? '').toLowerCase();
  const normalizedType = String(contentType ?? '').toLowerCase();
  if (normalizedType.startsWith('text/html') || normalizedType.startsWith('text/css') || /\.(?:html?|css)$/u.test(normalizedPath)) {
    return PRIVATE_DOCUMENT_CACHE;
  }
  if (normalizedPath.startsWith('/art/')) return PRIVATE_ART_CACHE;
  return PRIVATE_OTHER_CACHE;
}

export function entityTagMatches(value, etag) {
  if (!value || !etag) return false;
  return value.split(',').some((candidate) => {
    const normalized = candidate.trim();
    if (normalized === '*') return true;
    return normalized.replace(/^W\//u, '') === etag.replace(/^W\//u, '');
  });
}

export function staticNotModified(request, { etag = undefined, lastModifiedMs = undefined } = {}) {
  const ifNoneMatch = request.headers.get('If-None-Match');
  if (ifNoneMatch) return entityTagMatches(ifNoneMatch, etag);
  const ifModifiedSince = request.headers.get('If-Modified-Since');
  if (!ifModifiedSince || !Number.isFinite(lastModifiedMs)) return false;
  const since = Date.parse(ifModifiedSince);
  return Number.isFinite(since) && Math.floor(lastModifiedMs / 1000) <= Math.floor(since / 1000);
}
