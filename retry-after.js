const { createHash } = require('node:crypto');
const { ApolloError } = require('apollo-server-core');

// A két jelzett végpont külön várakozik. A lapozás és a property nem új keret.
const deadlines = new Map();
function scope(method, path, apiKey) {
  if (!apiKey) return;
  const route = path.split('?')[0].replace(/^\/?(api\/v1\/)?|\/$/g, '');
  if (!(method === 'POST' && route === 'availability') &&
      !(method === 'GET' && route === 'booking_revisions/feed')) return;
  return createHash('sha256').update(apiKey).digest('hex') + ':' + route;
}

function recordRetryAfter(request, retryAfter) {
  if (!request?.url) return;
  const key = scope(request.method, new URL(request.url).pathname, request.headers.get('user-api-key'));
  if (!key) return;
  const now = Date.now();
  const value = retryAfter?.trim() || '';
  const until = /^\d+(\.\d+)?$/.test(value)
    ? now + Math.ceil(Number(value) * 1000)
    : Date.parse(value);
  // Hiányzó vagy hibás idő esetén a kliens első várakozása egy másodperc.
  const deadline = Number.isSafeInteger(until) ? until : now + 1000;
  if (deadline > now && deadline > (deadlines.get(key) || 0)) deadlines.set(key, deadline);
}

function checkRetryAfter(request) {
  const key = scope(request.method, request.path, request.headers.get('user-api-key'));
  if (!key) return;
  const now = Date.now();
  for (const [id, until] of deadlines) if (until <= now) deadlines.delete(id);
  const until = deadlines.get(key);
  if (until) {
    throw new ApolloError('429: Too Many Requests', 'CHANNEX_RATE_LIMIT', {
      response: { status: 429, retryAfter: String(Math.ceil((until - now) / 1000)) },
    });
  }
}

module.exports = { recordRetryAfter, checkRetryAfter };
