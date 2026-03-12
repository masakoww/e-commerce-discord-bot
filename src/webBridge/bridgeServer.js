// bot/src/webBridge/bridgeServer.js
// Lightweight HTTP server (localhost:3001 ONLY).
// Receives authenticated POST requests from the Next.js dashboard.
// The ONLY action currently exposed is "rebuild all panels".
//
// Security model:
//   - Binds to 127.0.0.1 only — unreachable from the internet
//   - HMAC-SHA256 signature on every request (shared secret in .env)
//   - Timestamp check rejects replays older than 30 seconds
//   - Rate-limit: 1 rebuild per 10 seconds per endpoint

const http = require('http');
const crypto = require('crypto');

const BRIDGE_SECRET = process.env.BRIDGE_SECRET;
const PORT = parseInt(process.env.BRIDGE_PORT || '3001', 10);
const REPLAY_WINDOW_MS = 30_000;   // reject requests older than 30s
const REBUILD_COOLDOWN_MS = 10_000; // min 10s between rebuilds

let lastRebuildAt = 0;
let discordClient = null; // set by start()
let storeId = null;       // set by start()

// ── HMAC verification ────────────────────────────────────────────
// Web sends: X-Signature: sha256=<hmac-hex>
// Web sends: X-Timestamp:  <unix-ms>
// Payload: JSON body string

function verifySignature(rawBody, signature, timestamp) {
  if (!BRIDGE_SECRET) {
    console.error('[Bridge] BRIDGE_SECRET not set — rejecting all requests');
    return false;
  }

  // Replay protection
  const age = Date.now() - parseInt(timestamp, 10);
  if (isNaN(age) || age > REPLAY_WINDOW_MS || age < -5000) {
    console.warn(`[Bridge] Rejected: timestamp too old/skewed (${age}ms)`);
    return false;
  }

  // HMAC check: sign = HMAC-SHA256(secret, timestamp + '.' + body)
  const expected = 'sha256=' + crypto
    .createHmac('sha256', BRIDGE_SECRET)
    .update(timestamp + '.' + rawBody)
    .digest('hex');

  try {
    return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(signature));
  } catch {
    return false;
  }
}

// ── Request handler ──────────────────────────────────────────────
function handleRequest(req, res) {
  if (req.method !== 'POST' && req.method !== 'GET') {
    res.writeHead(405); res.end('Method Not Allowed');
    return;
  }

  let rawBody = '';
  req.on('data', chunk => { rawBody += chunk; });
  req.on('end', async () => {
    const signature = req.headers['x-signature'] || '';
    const timestamp  = req.headers['x-timestamp']  || '';

    if (!verifySignature(rawBody, signature, timestamp)) {
      res.writeHead(401, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: 'Unauthorized' }));
      return;
    }

    let body;
    try { body = JSON.parse(rawBody); } catch {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: 'Invalid JSON' }));
      return;
    }

    if (req.url === '/rebuild') {
      await handleRebuild(res, body);
    } else if (req.url === '/channels' && req.method === 'GET') {
      await handleChannels(res);
    } else {
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: 'Unknown endpoint' }));
    }
  });
}

// ── Channels handler ─────────────────────────────────────────────
async function handleChannels(res) {
  try {
    const channels = [];
    if (discordClient && discordClient.guilds.cache.size > 0) {
      const guild = discordClient.guilds.cache.first();
      guild.channels.cache.forEach(c => {
        if (c.type === 0 || c.type === 5) { // Text and News channels
          channels.push({ id: c.id, name: c.name });
        }
      });
    }
    
    // Sort channels alphabetically
    channels.sort((a, b) => a.name.localeCompare(b.name));

    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true, channels }));
  } catch (err) {
    console.error('[Bridge] Channels error:', err.message);
    res.writeHead(500, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: false, error: err.message }));
  }
}

// ── Rebuild handler ──────────────────────────────────────────────
async function handleRebuild(res, body) {
  const now = Date.now();
  if (now - lastRebuildAt < REBUILD_COOLDOWN_MS) {
    const wait = Math.ceil((REBUILD_COOLDOWN_MS - (now - lastRebuildAt)) / 1000);
    res.writeHead(429, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: false, error: `Rate limited — try again in ${wait}s` }));
    return;
  }

  lastRebuildAt = now;
  const requestedBy = body.requestedBy || 'unknown';
  console.log(`[Bridge] Rebuild triggered by: ${requestedBy}`);

  try {
    const { rebuildAllPanels } = require('../core/sync.service');
    const { ok, fail } = await rebuildAllPanels(discordClient, storeId);

    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true, rebuilt: ok, failed: fail }));
  } catch (err) {
    console.error('[Bridge] Rebuild error:', err.message);
    res.writeHead(500, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: false, error: err.message }));
  }
}

// ── Public API ───────────────────────────────────────────────────
function start(client, resolvedStoreId) {
  discordClient = client;
  storeId = resolvedStoreId;

  if (!BRIDGE_SECRET) {
    console.warn('[Bridge] BRIDGE_SECRET not set — bridge server disabled');
    return;
  }

  const server = http.createServer(handleRequest);
  server.listen(PORT, '127.0.0.1', () => {
    console.log(`[Bridge] Listening on 127.0.0.1:${PORT} (internal only)`);
  });

  server.on('error', err => {
    console.error('[Bridge] Server error:', err.message);
  });

  return server;
}

module.exports = { start };
