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
  classifyModelPool,
  createAgyMonitor,
  createOfflineSnapshot,
  discoverFromDaemonFiles,
  extractGenericQuotaEntries,
  getLoopbackHttpsAgent,
  parseCombinedQuotaResponses,
  parseCommandLineArgs,
  parseNetstatListeningPorts,
  parseQuotaSummaryPayload,
  parseUserStatusPayload,
  postGetUserStatus,
} = require('../electron/agyMonitor.cjs');

// 1. parseCommandLineArgs tests
{
  const cmd1 =
    '"C:\\Users\\demo\\AppData\\Local\\Programs\\Antigravity\\resources\\app\\extensions\\antigravity\\bin\\language_server_windows_x64.exe" --enable_lsp --extension_server_port=51234 --csrf_token "tok_abc_123"';
  const res1 = parseCommandLineArgs(cmd1);
  assert.equal(res1.isAntigravity, true);
  assert.equal(res1.csrfToken, 'tok_abc_123');
  assert.deepEqual(res1.candidatePorts, [51234]);

  const cmd2 =
    'language_server.exe --csrf_token=plain_token_99 --https_server_port 60123 --http_server_port 60124';
  const res2 = parseCommandLineArgs(cmd2);
  assert.equal(res2.isAntigravity, false);
  assert.equal(res2.csrfToken, 'plain_token_99');
  assert.deepEqual(res2.candidatePorts, [60123, 60124]);

  const res3 = parseCommandLineArgs('');
  assert.equal(res3.csrfToken, null);
  assert.deepEqual(res3.candidatePorts, []);
}

// 2. discoverFromDaemonFiles tests using temporary synthetic files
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

// 3. parseNetstatListeningPorts tests
{
  const netstatSample = [
    'Active Connections',
    '  Proto  Local Address          Foreign Address        State           PID',
    '  TCP    127.0.0.1:51235        0.0.0.0:0              LISTENING       4242',
    '  TCP    127.0.0.1:51236        127.0.0.1:59001        ESTABLISHED     4242',
    '  TCP    [::1]:51237            [::]:0                 LISTENING       4242',
    '  TCP    127.0.0.1:9999         0.0.0.0:0              LISTENING       1111',
  ].join('\r\n');

  const map = parseNetstatListeningPorts(netstatSample, new Set([4242]));
  assert.deepEqual(map.get(4242), [51235, 51237]);
  assert.equal(map.has(1111), false);
}

// 4. parseQuotaSummaryPayload with Antigravity 2.x `{ response: { groups: [...] } }` wrapper, disabled bucket, and untouched 100%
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

  const snap = parseQuotaSummaryPayload(wrappedResponse, fetchedAt);
  assert.equal(snap.status, 'connected');
  assert.equal(snap.pools.length, 4);
  assert.deepEqual(
    snap.pools.map((p) => p.key),
    ['gemini-5h', 'gemini-weekly', '3p-5h', '3p-weekly']
  );
  assert.equal(snap.lowestRemainingPercent, 78);
  assert.equal(snap.primaryPoolKey, 'gemini-5h');
  assert.equal(snap.nextResetIso, '2026-11-28T08:06:00Z');
  // Untouched 100% buckets should clear nominal reset countdown
  assert.equal(snap.pools[2].resetTimeIso, null);
  assert.equal(snap.pools[3].resetTimeIso, null);

  // Disabled 5h bucket when weekly is 0%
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

// 5. Authoritative RetrieveUserQuotaSummary ignores stale GetUserStatus pools (e.g. Claude 20%, Orchestrator)
{
  const authoritativeSummary = {
    response: {
      groups: [
        {
          displayName: 'Gemini Models',
          buckets: [
            {
              bucketId: 'gemini-5h',
              remainingFraction: 0.78,
              resetTime: '2026-11-28T08:06:00Z',
            },
            {
              bucketId: 'gemini-weekly',
              remainingFraction: 0.83,
              resetTime: '2026-12-04T10:00:00Z',
            },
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
  };

  const staleUserStatus = {
    userStatus: {
      userTier: { name: 'Ultra' },
      planStatus: { planInfo: { planName: 'Pro' } },
      cascadeModelConfigData: {
        clientModelConfigs: [
          {
            label: 'Claude Opus 5.5 (Low)',
            modelOrAlias: { model: 'CLAUDE_OPUS' },
            quotaInfo: { remainingFraction: 0.2, resetTime: '2026-12-01T00:00:00Z' },
          },
          {
            label: 'Orchestrator (Argon)',
            modelOrAlias: { model: 'ORCHESTRATOR_ARGON' },
            quotaInfo: { remainingFraction: 0.81, resetTime: '2026-11-28T08:07:00Z' },
          },
        ],
      },
    },
  };

  const combined = parseCombinedQuotaResponses(
    { quotaSummaryRaw: authoritativeSummary, userStatusRaw: staleUserStatus },
    Date.parse('2026-11-28T04:00:00Z'),
    { sourceLabel: 'daemon:hub_58442.json' }
  );

  assert.equal(combined.planName, 'Ultra');
  assert.equal(combined.pools.length, 4);
  assert.equal(combined.lowestRemainingPercent, 78);
  assert.equal(combined.primaryPoolKey, 'gemini-5h');
  assert.equal(combined.source, 'daemon:hub_58442.json · RetrieveUserQuotaSummary');
  assert.equal(combined.pools.some((p) => /Orchestrator/i.test(p.name)), false);
}

// 6. Fallback merging when RetrieveUserQuotaSummary returns ONLY 3P group
{
  const summary3pOnly = {
    response: {
      groups: [
        {
          displayName: 'Claude and GPT models',
          buckets: [
            {
              bucketId: '3p-5h',
              remainingFraction: 0.45,
              resetTime: '2026-11-28T06:30:00Z',
            },
          ],
        },
      ],
    },
  };

  const userStatusGemini = {
    userStatus: {
      planStatus: { planInfo: { planName: 'Pro' } },
      cascadeModelConfigData: {
        clientModelConfigs: [
          {
            label: 'Gemini 4 Neon (High)',
            modelOrAlias: { model: 'GEMINI_NEON' },
            quotaInfo: { remainingFraction: 0.76, resetTime: '2026-11-28T06:00:00Z' },
          },
          {
            label: 'Claude Opus 5.5',
            modelOrAlias: { model: 'CLAUDE' },
            quotaInfo: { remainingFraction: 0.2, resetTime: '2026-11-28T06:30:00Z' },
          },
        ],
      },
    },
  };

  const merged = parseCombinedQuotaResponses(
    { quotaSummaryRaw: summary3pOnly, userStatusRaw: userStatusGemini },
    Date.parse('2026-11-28T04:00:00Z'),
    { sourceLabel: 'daemon:hub_58442.json' }
  );

  assert.equal(merged.pools.length, 2);
  assert.equal(merged.lowestRemainingPercent, 45);
  assert.equal(merged.source, 'daemon:hub_58442.json · RetrieveUserQuotaSummary · GetUserStatus');
}

// 7. extractGenericQuotaEntries, scoped TLS, offline snapshot & clamp
{
  const weird = {
    payload: {
      tiers: [
        {
          name: 'Gemini Pro',
          quotaInfo: { remainingPercentage: 64, resetTime: '2026-11-28T10:00:00Z' },
        },
      ],
    },
  };
  const generic = extractGenericQuotaEntries(weird);
  assert.equal(generic.pools.length, 1);
  assert.equal(generic.pools[0].remainingPercent, 64);

  assert.equal(process.env.NODE_TLS_REJECT_UNAUTHORIZED, undefined);
  const agent = getLoopbackHttpsAgent();
  assert.equal(agent.options.rejectUnauthorized, false);

  const offline = createOfflineSnapshot();
  assert.equal(offline.status, 'offline');
  assert.equal(offline.lowestRemainingPercent, null);
  assert.deepEqual(offline.pools, []);

  assert.equal(clampPollIntervalSec(10), 30);
  assert.equal(clampPollIntervalSec(45), 45);
  assert.equal(clampPollIntervalSec(999), 120);
  assert.equal(classifyModelPool('Orchestrator (Argon)', 'ORCHESTRATOR').key, 'gemini-pro');
}

// 8. Full createAgyMonitor + postGetUserStatus against local mock HTTP server
{
  let receivedHeaders = null;
  let receivedSummaryBody = null;
  const server = http.createServer((req, res) => {
    receivedHeaders = req.headers;
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const bodyText = Buffer.concat(chunks).toString('utf8');
      if (req.url === RETRIEVE_QUOTA_SUMMARY_PATH) {
        receivedSummaryBody = JSON.parse(bodyText);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            response: {
              groups: [
                {
                  displayName: 'Gemini Models',
                  buckets: [
                    {
                      bucketId: 'gemini-weekly',
                      remainingFraction: 0.83,
                      resetTime: '2026-12-04T10:00:00Z',
                    },
                    {
                      bucketId: 'gemini-5h',
                      remainingFraction: 0.78,
                      resetTime: '2026-11-28T08:06:00Z',
                    },
                  ],
                },
                {
                  displayName: 'Claude and GPT models',
                  buckets: [
                    { bucketId: '3p-weekly', remainingFraction: 1 },
                    { bucketId: '3p-5h', remainingFraction: 1 },
                  ],
                },
              ],
            },
          })
        );
        return;
      }

      if (req.url === GET_USER_STATUS_PATH) {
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
    const raw = await postGetUserStatus({
      protocol: 'http',
      port,
      csrfToken: 'unit_test_csrf',
    });
    assert.equal(receivedHeaders['connect-protocol-version'], '1');
    assert.equal(receivedHeaders['x-codeium-csrf-token'], 'unit_test_csrf');
    assert.equal(parseUserStatusPayload(raw).lowestRemainingPercent, 20);

    const monitor = createAgyMonitor({
      discoverCandidates: async () => [
        {
          sourceLabel: 'daemon:hub_mock.json',
          csrfToken: 'secret_mock_token_never_leak',
          targets: [{ protocol: 'http', host: '127.0.0.1', port }],
        },
      ],
    });

    const snap = await monitor.refresh();
    assert.deepEqual(receivedSummaryBody, { forceRefresh: true });
    assert.equal(snap.status, 'connected');
    assert.equal(snap.planName, 'Pro');
    assert.equal(snap.lowestRemainingPercent, 78);
    assert.equal(snap.primaryPoolKey, 'gemini-5h');
    assert.equal(snap.pools.length, 4);
    assert.equal(snap.source, 'daemon:hub_mock.json · RetrieveUserQuotaSummary');
    assert.equal(JSON.stringify(snap).includes('secret_mock_token_never_leak'), false);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

console.log('All Antigravity 2.x agyMonitor unit tests passed!');
