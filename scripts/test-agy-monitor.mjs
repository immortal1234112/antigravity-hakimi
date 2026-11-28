import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';

const require = createRequire(import.meta.url);
const {
  GET_USER_STATUS_PATH,
  RETRIEVE_QUOTA_SUMMARY_PATH,
  clampPollIntervalSec,
  createAgyMonitor,
  createOfflineSnapshot,
  discoverFromDaemonFiles,
  extractPlanName,
  getLoopbackHttpsAgent,
  parseQuotaSummaryPayload,
} = require('../electron/agyMonitor.cjs');

// 1. discoverFromDaemonFiles tests using temporary synthetic files
{
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agy-daemon-test-'));
  try {
    fs.writeFileSync(
      path.join(tempDir, 'hub_55001.json'),
      JSON.stringify({
        pid: 99999999,
        httpPort: 55001,
        httpsPort: 55002,
        csrfToken: 'dead_tok',
      })
    );
    fs.writeFileSync(
      path.join(tempDir, 'hub_55788.json'),
      JSON.stringify({
        pid: process.pid,
        httpPort: 55788,
        httpsPort: 55787,
        csrfToken: 'live_tok',
      })
    );

    const found = discoverFromDaemonFiles([tempDir]);
    assert.equal(found.length, 2);
    assert.equal(found[0].sourceLabel, 'daemon:hub_55788.json');
    assert.equal(found[0].alive, true);
    assert.equal(found[0].targets[0].protocol, 'http');
    assert.equal(found[0].targets[0].port, 55788);
    assert.equal(found[0].targets[1].protocol, 'https');
    assert.equal(found[0].targets[1].port, 55787);
    assert.equal(found[1].alive, false);
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
}

// 2. parseQuotaSummaryPayload ({ response: { groups } }, disabled bucket, untouched 100%)
{
  const fetchedAt = Date.parse('2026-11-28T04:00:00Z');
  const wrappedResponse = {
    response: {
      groups: [
        {
          displayName: 'Gemini Models',
          buckets: [
            {
              bucketId: 'gemini-weekly',
              window: 'weekly',
              remainingFraction: 0.83,
              resetTime: '2026-12-04T10:00:00Z',
            },
            {
              bucketId: 'gemini-5h',
              window: '5h',
              remainingFraction: 0.78,
              resetTime: '2026-11-28T08:06:00Z',
            },
          ],
        },
        {
          displayName: 'Claude and GPT models',
          buckets: [
            {
              bucketId: '3p-weekly',
              window: 'weekly',
              remainingFraction: 1,
              resetTime: '2026-12-05T04:00:00Z',
            },
            {
              bucketId: '3p-5h',
              window: '5h',
              remainingFraction: 1,
              resetTime: '2026-11-28T09:00:00Z',
            },
          ],
        },
      ],
    },
  };

  const snap = parseQuotaSummaryPayload(wrappedResponse, fetchedAt, {
    planName: 'Ultra',
    source: 'daemon:hub_58442.json · RetrieveUserQuotaSummary',
  });
  assert.equal(snap.status, 'connected');
  assert.equal(snap.planName, 'Ultra');
  assert.equal(snap.pools.length, 4);
  assert.deepEqual(
    snap.pools.map((p) => p.key),
    ['gemini-5h', 'gemini-weekly', '3p-5h', '3p-weekly']
  );
  assert.equal(snap.lowestRemainingPercent, 78);
  assert.equal(snap.primaryPoolKey, 'gemini-5h');
  assert.equal(snap.nextResetIso, '2026-11-28T08:06:00Z');
  assert.equal(snap.pools[2].resetTimeIso, null);
  assert.equal(snap.pools[3].resetTimeIso, null);

  const disabledSummary = {
    response: {
      groups: [
        {
          displayName: 'Claude and GPT models',
          buckets: [
            {
              bucketId: '3p-weekly',
              remainingFraction: 0,
              resetTime: '2026-12-01T00:00:00Z',
              description: 'Weekly exhausted',
            },
            {
              bucketId: '3p-5h',
              disabled: true,
              remainingFraction: 1,
              resetTime: '2026-11-28T09:00:00Z',
            },
          ],
        },
      ],
    },
  };
  const disabledSnap = parseQuotaSummaryPayload(disabledSummary, fetchedAt);
  const locked5h = disabledSnap.pools.find((p) => p.key === '3p-5h');
  assert.ok(locked5h);
  assert.equal(locked5h.disabled, true);
  assert.equal(locked5h.remainingPercent, 0);
}

// 3. extractPlanName, scoped TLS, offline snapshot & clamp
{
  assert.equal(
    extractPlanName({
      userStatus: {
        userTier: { name: 'Ultra' },
        planStatus: { planInfo: { planName: 'Pro' } },
      },
    }),
    'Ultra'
  );

  assert.equal(process.env.NODE_TLS_REJECT_UNAUTHORIZED, undefined);
  assert.equal(getLoopbackHttpsAgent().options.rejectUnauthorized, false);

  const offline = createOfflineSnapshot();
  assert.equal(offline.status, 'offline');
  assert.equal(offline.lowestRemainingPercent, null);
  assert.deepEqual(offline.pools, []);

  assert.equal(clampPollIntervalSec(10), 30);
  assert.equal(clampPollIntervalSec(45), 45);
  assert.equal(clampPollIntervalSec(999), 120);
}

// 4. createAgyMonitor against local mock HTTP server (normal, 504->{} recovery, 503 cache hold, ignores legacy GetUserStatus quotas)
{
  let mode = 'normal';
  let receivedHeaders = null;
  let lastSummaryBody = null;

  const server = http.createServer((req, res) => {
    receivedHeaders = req.headers;
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const bodyText = Buffer.concat(chunks).toString('utf8');
      const parsedBody = bodyText ? JSON.parse(bodyText) : {};

      if (req.url === RETRIEVE_QUOTA_SUMMARY_PATH) {
        lastSummaryBody = parsedBody;
        if (mode === 'forceRefresh504' && parsedBody.forceRefresh === true) {
          res.writeHead(504);
          res.end('Gateway Timeout');
          return;
        }
        if (mode === 'allSummary503') {
          res.writeHead(503);
          res.end('Service Unavailable');
          return;
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            response: {
              groups: [
                {
                  displayName: 'Gemini Models',
                  buckets: [
                    { bucketId: 'gemini-5h', remainingFraction: 0.78, resetTime: '2026-11-28T08:06:00Z' },
                    { bucketId: 'gemini-weekly', remainingFraction: 0.83, resetTime: '2026-12-04T10:00:00Z' },
                  ],
                },
                {
                  displayName: 'Claude and GPT models',
                  buckets: [
                    { bucketId: '3p-5h', remainingFraction: 1 },
                    { bucketId: '3p-weekly', remainingFraction: 1 },
                  ],
                },
              ],
            },
          })
        );
        return;
      }

      if (req.url === GET_USER_STATUS_PATH) {
        // Return stale Claude 20% in GetUserStatus — monitor must ONLY extract planName and NEVER read quotaInfo
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            userStatus: {
              planStatus: { planInfo: { planName: 'Pro' } },
              cascadeModelConfigData: {
                clientModelConfigs: [
                  {
                    label: 'Claude Opus 5.5',
                    modelOrAlias: { model: 'CLAUDE_OPUS' },
                    quotaInfo: { remainingFraction: 0.2, resetTime: '2026-12-01T00:00:00Z' },
                  },
                ],
              },
            },
          })
        );
        return;
      }

      res.writeHead(404);
      res.end('Not Found');
    });
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 0;

  try {
    const monitor = createAgyMonitor({
      discoverCandidates: async () => [
        {
          sourceLabel: 'daemon:hub_58442.json',
          csrfToken: 'secret_mock_token_never_leak',
          targets: [{ protocol: 'http', host: '127.0.0.1', port }],
        },
      ],
    });

    // Normal poll
    const snap1 = await monitor.refresh();
    assert.deepEqual(lastSummaryBody, { forceRefresh: true });
    assert.equal(receivedHeaders['connect-protocol-version'], '1');
    assert.equal(receivedHeaders['x-codeium-csrf-token'], 'secret_mock_token_never_leak');
    assert.equal(snap1.status, 'connected');
    assert.equal(snap1.planName, 'Pro');
    assert.equal(snap1.lowestRemainingPercent, 78);
    assert.equal(snap1.primaryPoolKey, 'gemini-5h');
    assert.equal(snap1.pools.length, 4);
    assert.equal(JSON.stringify(snap1).includes('secret_mock_token_never_leak'), false);

    // forceRefresh 504 -> retries {} and gets 78%
    mode = 'forceRefresh504';
    const snap2 = await monitor.refresh();
    assert.equal(snap2.lowestRemainingPercent, 78);

    // Subsequent transient 503 preserves last good 78% summary (never falls back to Claude 20%)
    mode = 'allSummary503';
    const snap3 = await monitor.refresh();
    assert.equal(snap3.lowestRemainingPercent, 78);
    assert.equal(snap3.pools.some((p) => p.key === 'claude'), false);

    // Cold start with 503 goes cleanly offline instead of reading legacy GetUserStatus
    const coldMonitor = createAgyMonitor({
      discoverCandidates: async () => [
        {
          sourceLabel: 'daemon:hub_58442.json',
          csrfToken: 'tok_cold',
          targets: [{ protocol: 'http', host: '127.0.0.1', port }],
        },
      ],
    });
    const snap4 = await coldMonitor.refresh();
    assert.equal(snap4.status, 'offline');
    assert.equal(snap4.pools.length, 0);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

console.log('All Antigravity 2.x-only agyMonitor unit tests passed!');
