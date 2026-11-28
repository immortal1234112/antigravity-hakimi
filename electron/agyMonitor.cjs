const fs = require('node:fs');
const http = require('node:http');
const https = require('node:https');
const os = require('node:os');
const path = require('node:path');

const RETRIEVE_QUOTA_SUMMARY_PATH =
  '/exa.language_server_pb.LanguageServerService/RetrieveUserQuotaSummary';
const GET_USER_STATUS_PATH = '/exa.language_server_pb.LanguageServerService/GetUserStatus';

const DEFAULT_POLL_INTERVAL_SEC = 45;
const MIN_POLL_INTERVAL_SEC = 30;
const MAX_POLL_INTERVAL_SEC = 120;
const RPC_TIMEOUT_MS = 3500;
const SUMMARY_TIMEOUT_MS = 8000;

// Scoped strictly to loopback Connect-RPC requests; never disable global TLS verification.
const loopbackHttpsAgent = new https.Agent({
  rejectUnauthorized: false,
  keepAlive: false,
});

function getLoopbackHttpsAgent() {
  return loopbackHttpsAgent;
}

function clampPollIntervalSec(sec) {
  if (typeof sec !== 'number' || !Number.isFinite(sec)) return DEFAULT_POLL_INTERVAL_SEC;
  return Math.max(MIN_POLL_INTERVAL_SEC, Math.min(MAX_POLL_INTERVAL_SEC, Math.round(sec)));
}

function isValidPort(port) {
  return Number.isInteger(port) && port >= 1 && port <= 65535;
}

function isPidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return Boolean(err && err.code === 'EPERM');
  }
}

function isNonRetryableSummaryError(err) {
  return Boolean(
    err &&
      (err.statusCode === 401 ||
        err.statusCode === 403 ||
        err.statusCode === 404 ||
        err.statusCode === 405 ||
        err.statusCode === 501)
  );
}

function isConnectionRefusedError(err) {
  return Boolean(
    err &&
      (err.code === 'ECONNREFUSED' || err.code === 'ENOTFOUND' || err.code === 'EHOSTUNREACH')
  );
}

function createOfflineSnapshot(message = 'AGY 未运行 / 待机中', diagnostic = '') {
  return {
    status: 'offline',
    statusMessage: message,
    fetchedAt: Date.now(),
    planName: '',
    lowestRemainingPercent: null,
    primaryPoolKey: null,
    primaryPoolName: null,
    nextResetIso: null,
    pools: [],
    models: [],
    source: '',
    diagnostic: diagnostic || '',
  };
}

function parseAddressPort(addr) {
  if (typeof addr !== 'string' || !addr.trim()) return null;
  let cleaned = addr.trim().replace(/^https?:\/\//i, '');
  const slashIdx = cleaned.indexOf('/');
  if (slashIdx >= 0) cleaned = cleaned.slice(0, slashIdx);

  const match = cleaned.match(/^(127\.0\.0\.1|localhost|\[::1\]|::1):(\d{1,5})$/i);
  if (!match) return null;

  const rawHost = match[1].toLowerCase();
  const host = rawHost === 'localhost' ? '127.0.0.1' : rawHost.replace(/^\[|\]$/g, '');
  const port = Number(match[2]);
  if (!isValidPort(port)) return null;
  return { host, port };
}

function getDefaultDaemonDirs() {
  const candidates = [
    process.env.ANTIGRAVITY_APP_DATA_DIR
      ? path.join(process.env.ANTIGRAVITY_APP_DATA_DIR, 'daemon')
      : null,
    path.join(os.homedir(), '.gemini', 'antigravity', 'daemon'),
    path.join(os.homedir(), '.gemini', 'antigravity-cli', 'daemon'),
    process.env.LOCALAPPDATA
      ? path.join(process.env.LOCALAPPDATA, 'Antigravity', 'daemon')
      : null,
  ];
  const seen = new Set();
  const dirs = [];
  for (const dir of candidates) {
    if (!dir) continue;
    const resolved = path.resolve(dir);
    if (!seen.has(resolved)) {
      seen.add(resolved);
      dirs.push(resolved);
    }
  }
  return dirs;
}

function scanDaemonDirs(dirs = getDefaultDaemonDirs()) {
  const records = [];
  let fileCount = 0;

  for (const dir of dirs) {
    if (!dir) continue;
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      continue;
    }

    for (const entry of entries) {
      if (!entry.isFile() || !/\.json$/i.test(entry.name)) continue;
      fileCount += 1;
      const fullPath = path.join(dir, entry.name);
      let stat;
      let parsed;
      try {
        stat = fs.statSync(fullPath);
        parsed = JSON.parse(fs.readFileSync(fullPath, 'utf8'));
      } catch {
        continue;
      }

      if (!parsed || typeof parsed !== 'object') continue;
      const csrfRaw = parsed.csrfToken || parsed.csrf_token || parsed.token || '';
      const csrfToken = typeof csrfRaw === 'string' ? csrfRaw.trim() : '';
      if (!csrfToken) continue;

      const pid = typeof parsed.pid === 'number' ? parsed.pid : Number(parsed.pid) || 0;
      const alive = isPidAlive(pid);
      const isHubFile = /^hub_/i.test(entry.name);

      const httpPort = Number(parsed.httpPort ?? parsed.http_port);
      const httpsPort = Number(parsed.httpsPort ?? parsed.https_port);
      const genericPort = Number(parsed.port ?? parsed.lsPort ?? parsed.ls_port);
      const addrParsed = parseAddressPort(parsed.address || parsed.url || '');
      const filePortMatch = entry.name.match(/^hub_(\d+)\.json$/i);
      const filePort = filePortMatch ? Number(filePortMatch[1]) : NaN;

      const targets = [];
      const seenTargets = new Set();
      const pushTarget = (protocol, port, host = '127.0.0.1') => {
        if (!isValidPort(port)) return;
        const key = `${protocol}:${host}:${port}`;
        if (!seenTargets.has(key)) {
          seenTargets.add(key);
          targets.push({ protocol, host, port });
        }
      };

      if (isValidPort(httpPort)) pushTarget('http', httpPort);
      if (isValidPort(httpsPort)) pushTarget('https', httpsPort);
      if (addrParsed) {
        const preferred = /^https:/i.test(String(parsed.address || parsed.url || ''))
          ? ['https', 'http']
          : ['http', 'https'];
        preferred.forEach((proto) => pushTarget(proto, addrParsed.port, addrParsed.host));
      }
      if (isValidPort(genericPort)) {
        pushTarget('http', genericPort);
        pushTarget('https', genericPort);
      }
      if (isValidPort(filePort)) {
        pushTarget('http', filePort);
        pushTarget('https', filePort);
      }

      if (targets.length === 0) continue;

      records.push({
        sourceLabel: `daemon:${entry.name}`,
        pid: pid || null,
        alive,
        isHubFile,
        mtimeMs: stat.mtimeMs || 0,
        csrfToken,
        targets,
      });
    }
  }

  records.sort((a, b) => {
    if (a.alive !== b.alive) return Number(b.alive) - Number(a.alive);
    if (a.isHubFile !== b.isHubFile) return Number(b.isHubFile) - Number(a.isHubFile);
    return b.mtimeMs - a.mtimeMs;
  });

  return { candidates: records, fileCount };
}

function discoverFromDaemonFiles(dirs) {
  return scanDaemonDirs(dirs).candidates;
}

function getActiveAgyPids(dirs) {
  const { candidates } = scanDaemonDirs(dirs);
  const pids = new Set();
  for (const c of candidates) {
    if (c.alive && Number.isInteger(c.pid) && c.pid > 0) {
      pids.add(c.pid);
    }
  }
  return Array.from(pids).sort((a, b) => a - b);
}

function discoverFromEnv() {
  const rawAddr = process.env.ANTIGRAVITY_LS_ADDRESS;
  const rawCsrf = process.env.ANTIGRAVITY_CSRF_TOKEN;
  if (!rawAddr || !rawCsrf) return [];

  const parsed = parseAddressPort(rawAddr);
  const csrfToken = String(rawCsrf).trim();
  if (!parsed || !csrfToken) return [];

  const targets = /^https:/i.test(String(rawAddr).trim())
    ? [
        { protocol: 'https', host: parsed.host, port: parsed.port },
        { protocol: 'http', host: parsed.host, port: parsed.port },
      ]
    : [
        { protocol: 'http', host: parsed.host, port: parsed.port },
        { protocol: 'https', host: parsed.host, port: parsed.port },
      ];

  return [
    {
      sourceLabel: 'env:ANTIGRAVITY_LS_ADDRESS',
      pid: null,
      alive: true,
      csrfToken,
      targets,
    },
  ];
}

function extractPlanName(raw) {
  if (!raw || typeof raw !== 'object') return '';
  const userStatus = raw.userStatus || raw;
  const name =
    userStatus?.userTier?.name ||
    userStatus?.planStatus?.planInfo?.planName ||
    userStatus?.planStatus?.planInfo?.teamsTier ||
    '';
  return typeof name === 'string' ? name.trim() : '';
}

function extractRemainingFraction(obj) {
  if (!obj || typeof obj !== 'object') return null;

  if (typeof obj.remainingFraction === 'number' && Number.isFinite(obj.remainingFraction)) {
    return Math.max(0, Math.min(1, obj.remainingFraction));
  }
  if (typeof obj.remainingRatio === 'number' && Number.isFinite(obj.remainingRatio)) {
    return Math.max(0, Math.min(1, obj.remainingRatio));
  }
  const remPct =
    typeof obj.remainingPercentage === 'number'
      ? obj.remainingPercentage
      : typeof obj.remainingPercent === 'number'
      ? obj.remainingPercent
      : null;
  if (remPct !== null && Number.isFinite(remPct)) {
    return Math.max(0, Math.min(1, remPct / 100));
  }
  if (typeof obj.usedFraction === 'number' && Number.isFinite(obj.usedFraction)) {
    return Math.max(0, Math.min(1, 1 - obj.usedFraction));
  }
  const usedPct =
    typeof obj.usedPercentage === 'number'
      ? obj.usedPercentage
      : typeof obj.usedPercent === 'number'
      ? obj.usedPercent
      : null;
  if (usedPct !== null && Number.isFinite(usedPct)) {
    return Math.max(0, Math.min(1, 1 - usedPct / 100));
  }
  return null;
}

function extractResetIso(obj) {
  if (!obj || typeof obj !== 'object') return null;
  const raw = obj.resetTime || obj.resetAt || obj.nextResetTime || obj.refreshTime;
  return typeof raw === 'string' && raw.trim() ? raw.trim() : null;
}

function pickEarlierIso(a, b) {
  if (!a) return b || null;
  if (!b) return a;
  const ta = Date.parse(a);
  const tb = Date.parse(b);
  if (Number.isNaN(ta)) return b;
  if (Number.isNaN(tb)) return a;
  return ta <= tb ? a : b;
}

function resolveQuotaBucketMeta(groupLabel, groupId, bucket, fallbackRank = 20) {
  const bucketId = String(bucket?.bucketId || '').trim().toLowerCase();
  const winText = String(bucket?.window || bucket?.displayName || '').trim().toLowerCase();
  const groupText = `${groupLabel} ${groupId}`.toLowerCase();

  const isGemini = bucketId.startsWith('gemini') || /gemini/.test(groupText);
  const is3p = bucketId.startsWith('3p') || /claude|gpt|3p|third/.test(groupText);
  const is5h = bucketId.endsWith('-5h') || /\b5h\b|five[\s_-]*hour|session/.test(winText);
  const isWeekly = bucketId.endsWith('-weekly') || /week|7d|7[\s_-]*day/.test(winText);

  if (isGemini && is5h) {
    return {
      key: 'gemini-5h',
      name: 'Gemini · 五小时限额',
      color: '#34d399',
      rank: 0,
      windowMs: 5 * 3600 * 1000,
      defaultModels: ['Gemini Pro', 'Gemini Flash'],
    };
  }
  if (isGemini && isWeekly) {
    return {
      key: 'gemini-weekly',
      name: 'Gemini · 每周限额',
      color: '#7da0ff',
      rank: 1,
      windowMs: 7 * 86400 * 1000,
      defaultModels: ['Gemini Pro', 'Gemini Flash'],
    };
  }
  if (is3p && is5h) {
    return {
      key: '3p-5h',
      name: 'Claude & GPT · 五小时限额',
      color: '#c084fc',
      rank: 2,
      windowMs: 5 * 3600 * 1000,
      defaultModels: ['Claude Opus / Sonnet', 'GPT-OSS'],
    };
  }
  if (is3p && isWeekly) {
    return {
      key: '3p-weekly',
      name: 'Claude & GPT · 每周限额',
      color: '#a78bfa',
      rank: 3,
      windowMs: 7 * 86400 * 1000,
      defaultModels: ['Claude Opus / Sonnet', 'GPT-OSS'],
    };
  }

  const label = String(bucket?.displayName || groupLabel || bucketId || 'Model Pool').trim();
  const key =
    String(bucketId || label)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'other';

  return {
    key,
    name: label,
    color: isGemini ? '#7da0ff' : is3p ? '#c084fc' : '#a78bfa',
    rank: fallbackRank,
    windowMs: null,
    defaultModels: [label],
  };
}

function pickBottleneckPool(pools) {
  if (!Array.isArray(pools) || pools.length === 0) return null;
  const tieOrder = {
    'gemini-5h': 0,
    '3p-5h': 1,
    'gemini-weekly': 2,
    '3p-weekly': 3,
  };
  let best = pools[0];
  for (let i = 1; i < pools.length; i += 1) {
    const cand = pools[i];
    if (cand.remainingPercent < best.remainingPercent) {
      best = cand;
    } else if (cand.remainingPercent === best.remainingPercent) {
      const cb = Object.prototype.hasOwnProperty.call(tieOrder, best.key) ? tieOrder[best.key] : 50;
      const cc = Object.prototype.hasOwnProperty.call(tieOrder, cand.key) ? tieOrder[cand.key] : 50;
      if (cc < cb) best = cand;
    }
  }
  return best;
}

function parseQuotaSummaryPayload(raw, fetchedAtMs = Date.now(), options = {}) {
  const unwrapped =
    raw && typeof raw === 'object'
      ? raw.response && typeof raw.response === 'object'
        ? raw.response
        : raw.data && typeof raw.data === 'object'
        ? raw.data
        : raw
      : {};
  const root = unwrapped?.quotaSummary || unwrapped?.userQuotaSummary || unwrapped || {};
  const planName =
    options.planName ||
    root?.planName ||
    root?.userTier?.name ||
    root?.planStatus?.planInfo?.planName ||
    unwrapped?.planName ||
    raw?.planName ||
    '';

  const rawGroups = root?.groups || root?.quotaGroups || root?.modelGroups || [];
  const groups = Array.isArray(rawGroups) ? rawGroups : [];
  const pools = [];
  const models = [];
  let nextFallbackRank = 10;

  const pushBucket = (groupLabel, groupId, groupModels, bucket) => {
    if (!bucket || typeof bucket !== 'object') return;
    const isDisabled = bucket.disabled === true;
    let resetTimeIso = extractResetIso(bucket);
    let remainingFraction;

    if (
      typeof bucket.remainingFraction === 'number' &&
      Number.isFinite(bucket.remainingFraction)
    ) {
      remainingFraction = Math.max(0, Math.min(1, bucket.remainingFraction));
    } else if (isDisabled) {
      remainingFraction = 0;
    } else {
      remainingFraction = extractRemainingFraction(bucket);
      if (remainingFraction === null) {
        if (resetTimeIso && (bucket.description || bucket.exhausted === true)) {
          remainingFraction = 0;
        } else {
          return;
        }
      }
    }

    if (isDisabled) {
      remainingFraction = 0;
    }

    const remainingPercent = Math.round(remainingFraction * 100);
    const meta = resolveQuotaBucketMeta(groupLabel, groupId, bucket, nextFallbackRank++);

    // Untouched 100% buckets often carry a nominal window-end timestamp (now + 5h / now + 7d)
    if (!isDisabled && remainingPercent === 100 && !bucket.description && resetTimeIso) {
      const resetMs = Date.parse(resetTimeIso);
      if (
        meta.windowMs &&
        !Number.isNaN(resetMs) &&
        Math.abs(resetMs - (fetchedAtMs + meta.windowMs)) <= 120_000
      ) {
        resetTimeIso = null;
      }
    }

    const modelLabels = Array.isArray(groupModels)
      ? groupModels
          .map((m) => (typeof m === 'string' ? m : m?.label || m?.name || m?.modelId || ''))
          .filter(Boolean)
      : [];

    pools.push({
      key: meta.key,
      name: meta.name,
      color: meta.color,
      remainingPercent,
      resetTimeIso,
      modelLabels: modelLabels.length > 0 ? modelLabels : meta.defaultModels,
      disabled: isDisabled,
      _rank: meta.rank,
    });

    models.push({
      label: meta.name,
      modelId: String(bucket.bucketId || groupId || meta.key),
      poolKey: meta.key,
      poolName: meta.name,
      remainingFraction,
      remainingPercent,
      resetTimeIso,
    });
  };

  for (const group of groups) {
    if (!group || typeof group !== 'object') continue;
    const groupLabel = String(
      group.displayName || group.name || group.groupId || 'Model Pool'
    ).trim();
    const groupId = String(group.groupId || groupLabel).trim();
    const groupModels = Array.isArray(group.models) ? group.models : [];
    const rawBuckets = Array.isArray(group.buckets) ? group.buckets : [];

    if (rawBuckets.length > 0) {
      for (const bucket of rawBuckets) {
        pushBucket(groupLabel, groupId, groupModels, bucket);
      }
    } else {
      pushBucket(groupLabel, groupId, groupModels, group);
    }
  }

  if (pools.length === 0) {
    const topBuckets = root?.buckets || root?.modelQuotas || root?.quotas || [];
    if (Array.isArray(topBuckets)) {
      for (const item of topBuckets) {
        if (!item || typeof item !== 'object') continue;
        const label = String(
          item.displayName || item.name || item.model || item.bucketId || 'Model Pool'
        ).trim();
        pushBucket(label, String(item.bucketId || label), item.models, item);
      }
    }
  }

  const sortedPools = [...pools]
    .sort((a, b) => a._rank - b._rank || a.name.localeCompare(b.name))
    .map(({ _rank, ...rest }) => rest);

  const primaryPool = pickBottleneckPool(sortedPools);
  let earliestResetIso = null;
  for (const p of sortedPools) {
    if (p.resetTimeIso) {
      earliestResetIso = pickEarlierIso(earliestResetIso, p.resetTimeIso);
    }
  }

  const source = options.source || '';
  const diagnostic =
    sortedPools.length === 0
      ? `RetrieveUserQuotaSummary 返回结构 keys: [${Object.keys(root || {}).slice(0, 6).join(',')}]`
      : '';

  return {
    status: 'connected',
    statusMessage: sortedPools.length > 0 ? '实时同步中' : '已连接（暂未返回配额桶）',
    fetchedAt: fetchedAtMs,
    planName: String(planName || ''),
    lowestRemainingPercent: primaryPool ? primaryPool.remainingPercent : null,
    primaryPoolKey: primaryPool?.key ?? null,
    primaryPoolName: primaryPool?.name ?? null,
    nextResetIso: primaryPool?.resetTimeIso ?? earliestResetIso ?? null,
    pools: sortedPools,
    models,
    source,
    diagnostic,
  };
}

function postLoopbackRpc({
  protocol = 'https',
  host = '127.0.0.1',
  port,
  rpcPath = RETRIEVE_QUOTA_SUMMARY_PATH,
  csrfToken,
  payload = {},
  timeoutMs = RPC_TIMEOUT_MS,
}) {
  return new Promise((resolve, reject) => {
    if (protocol !== 'https' && protocol !== 'http') {
      reject(new Error('Invalid loopback protocol'));
      return;
    }
    if (host !== '127.0.0.1' && host !== '::1') {
      reject(new Error('Invalid loopback host'));
      return;
    }
    if (!isValidPort(port)) {
      reject(new Error('Invalid loopback port'));
      return;
    }
    if (typeof csrfToken !== 'string' || !csrfToken.trim()) {
      reject(new Error('Missing CSRF token'));
      return;
    }

    const body = JSON.stringify(payload ?? {});
    const transport = protocol === 'https' ? https : http;
    const options = {
      hostname: host,
      port,
      path: rpcPath,
      method: 'POST',
      timeout: timeoutMs,
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(body),
        'Connect-Protocol-Version': '1',
        'X-Codeium-Csrf-Token': csrfToken,
        'x-antigravity-csrf-token': csrfToken,
      },
    };

    if (protocol === 'https') {
      options.agent = loopbackHttpsAgent;
    }

    const req = transport.request(options, (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => {
        const rawText = Buffer.concat(chunks).toString('utf8');
        if (!res.statusCode || res.statusCode < 200 || res.statusCode >= 300) {
          const err = new Error(`RPC HTTP ${res.statusCode || 'ERR'}`);
          err.statusCode = res.statusCode;
          reject(err);
          return;
        }
        try {
          const parsed = rawText ? JSON.parse(rawText) : {};
          resolve(parsed);
        } catch {
          reject(new Error('Invalid JSON response from loopback RPC'));
        }
      });
    });

    req.on('timeout', () => {
      const err = new Error('Loopback RPC timeout');
      err.code = 'ETIMEDOUT';
      req.destroy(err);
    });
    req.on('error', (err) => {
      reject(err);
    });

    req.write(body);
    req.end();
  });
}

function createAgyMonitor(options = {}) {
  let pollIntervalSec = clampPollIntervalSec(options.pollIntervalSec);
  const onUpdate = typeof options.onUpdate === 'function' ? options.onUpdate : () => {};
  const customDiscover =
    typeof options.discoverCandidates === 'function' ? options.discoverCandidates : null;

  let snapshot = createOfflineSnapshot();
  let cachedEndpoint = null;
  let lastGoodSummarySnapshot = null;
  let timer = null;
  let inFlightPromise = null;
  let started = false;

  const emitSnapshot = (next) => {
    snapshot = next;
    try {
      onUpdate(snapshot);
    } catch {
      // ignore listener errors
    }
    return snapshot;
  };

  async function callRpcWithIpv6Fallback(endpoint, rpcPath, payload, timeoutMs = RPC_TIMEOUT_MS) {
    try {
      return await postLoopbackRpc({
        protocol: endpoint.protocol,
        host: endpoint.host || '127.0.0.1',
        port: endpoint.port,
        rpcPath,
        csrfToken: endpoint.csrfToken,
        payload,
        timeoutMs,
      });
    } catch (err) {
      if ((endpoint.host || '127.0.0.1') === '127.0.0.1' && err && err.code === 'ECONNREFUSED') {
        return postLoopbackRpc({
          protocol: endpoint.protocol,
          host: '::1',
          port: endpoint.port,
          rpcPath,
          csrfToken: endpoint.csrfToken,
          payload,
          timeoutMs,
        });
      }
      throw err;
    }
  }

  async function callQuotaSummary(endpoint, { forceRefresh = true } = {}) {
    if (!forceRefresh) {
      return callRpcWithIpv6Fallback(
        endpoint,
        RETRIEVE_QUOTA_SUMMARY_PATH,
        {},
        SUMMARY_TIMEOUT_MS
      );
    }
    try {
      return await callRpcWithIpv6Fallback(
        endpoint,
        RETRIEVE_QUOTA_SUMMARY_PATH,
        { forceRefresh: true },
        SUMMARY_TIMEOUT_MS
      );
    } catch (err) {
      if (!isNonRetryableSummaryError(err)) {
        return callRpcWithIpv6Fallback(
          endpoint,
          RETRIEVE_QUOTA_SUMMARY_PATH,
          {},
          RPC_TIMEOUT_MS
        );
      }
      throw err;
    }
  }

  async function fetchPlanNameIdentity(endpoint) {
    if (endpoint.cachedPlanName) return endpoint.cachedPlanName;
    try {
      const raw = await callRpcWithIpv6Fallback(
        endpoint,
        GET_USER_STATUS_PATH,
        { metadata: { ideName: 'antigravity', extensionName: 'antigravity', locale: 'en' } },
        RPC_TIMEOUT_MS
      );
      const name = extractPlanName(raw);
      if (name) endpoint.cachedPlanName = name;
      return name;
    } catch {
      return '';
    }
  }

  async function probeEndpoint(endpoint, { forceRefresh = true } = {}) {
    try {
      const [summaryRaw, planName] = await Promise.all([
        callQuotaSummary(endpoint, { forceRefresh }),
        fetchPlanNameIdentity(endpoint),
      ]);

      const parsed = parseQuotaSummaryPayload(summaryRaw, Date.now(), {
        planName,
        source: `${endpoint.sourceLabel} · RetrieveUserQuotaSummary`,
      });

      if (parsed.pools.length > 0) {
        lastGoodSummarySnapshot = parsed;
        return parsed;
      }

      if (lastGoodSummarySnapshot) {
        return {
          ...lastGoodSummarySnapshot,
          planName: parsed.planName || lastGoodSummarySnapshot.planName,
          fetchedAt: Date.now(),
          statusMessage: '沿用上次有效配额（本次刷新暂未返回）',
        };
      }

      return parsed;
    } catch (err) {
      if (lastGoodSummarySnapshot && !isConnectionRefusedError(err)) {
        return {
          ...lastGoodSummarySnapshot,
          fetchedAt: Date.now(),
          statusMessage: '沿用上次有效配额（本次刷新波动）',
        };
      }
      throw err;
    }
  }

  async function runPoll(pollOpts = {}) {
    const forceRefresh = pollOpts.forceRefresh !== false;

    if (cachedEndpoint) {
      try {
        const next = await probeEndpoint(cachedEndpoint, { forceRefresh });
        return emitSnapshot(next);
      } catch {
        cachedEndpoint = null;
      }
    }

    let candidates;
    let daemonFileCount = 0;

    if (customDiscover) {
      const customList = await customDiscover();
      candidates = Array.isArray(customList) ? customList : [];
      daemonFileCount = candidates.length;
    } else {
      const daemonScan = scanDaemonDirs();
      const envCandidates = discoverFromEnv();
      candidates = [...daemonScan.candidates, ...envCandidates];
      daemonFileCount = daemonScan.fileCount;
    }

    if (candidates.length === 0) {
      lastGoodSummarySnapshot = null;
      const diag = `已扫描 daemon(${daemonFileCount} 文件)，未发现运行中的 Antigravity 2.x 服务`;
      return emitSnapshot(createOfflineSnapshot('AGY 未运行 / 待机中', diag));
    }

    const triedKeys = new Set();
    let lastErrText = '';
    const foundSources = [];

    for (const candidate of candidates) {
      if (candidate.sourceLabel && !foundSources.includes(candidate.sourceLabel)) {
        foundSources.push(candidate.sourceLabel);
      }
      const targets = Array.isArray(candidate.targets) ? candidate.targets : [];
      for (const target of targets) {
        const dedupeKey = `${target.protocol}:${target.host || '127.0.0.1'}:${target.port}:${candidate.sourceLabel || ''}`;
        if (triedKeys.has(dedupeKey)) continue;
        triedKeys.add(dedupeKey);

        const endpoint = {
          protocol: target.protocol,
          host: target.host || '127.0.0.1',
          port: target.port,
          csrfToken: candidate.csrfToken,
          sourceLabel: candidate.sourceLabel || 'local',
          cachedPlanName: '',
        };

        try {
          const next = await probeEndpoint(endpoint, { forceRefresh });
          cachedEndpoint = endpoint;
          return emitSnapshot(next);
        } catch (err) {
          lastErrText = err && err.message ? err.message : '连接失败';
        }
      }
    }

    lastGoodSummarySnapshot = null;
    const srcSummary = foundSources.slice(0, 2).join(', ');
    const diag = `发现 ${srcSummary || '本地候选'}，但 RetrieveUserQuotaSummary 未通过 (${lastErrText || '端口无响应'})`;
    return emitSnapshot(createOfflineSnapshot('未检测到可用 AGY 本地端口', diag));
  }

  function refresh(opts) {
    if (inFlightPromise) return inFlightPromise;
    inFlightPromise = runPoll(opts).finally(() => {
      inFlightPromise = null;
    });
    return inFlightPromise;
  }

  function resetTimer() {
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
    if (!started) return;
    timer = setInterval(() => {
      void refresh();
    }, pollIntervalSec * 1000);
    if (typeof timer.unref === 'function') {
      timer.unref();
    }
  }

  return {
    start() {
      if (started) return;
      started = true;
      void refresh();
      resetTimer();
    },
    stop() {
      started = false;
      if (timer) {
        clearInterval(timer);
        timer = null;
      }
    },
    setPollIntervalSec(sec) {
      const next = clampPollIntervalSec(sec);
      if (next !== pollIntervalSec) {
        pollIntervalSec = next;
        resetTimer();
      }
    },
    getSnapshot() {
      return snapshot;
    },
    refresh,
  };
}

module.exports = {
  GET_USER_STATUS_PATH,
  RETRIEVE_QUOTA_SUMMARY_PATH,
  clampPollIntervalSec,
  createAgyMonitor,
  createOfflineSnapshot,
  discoverFromDaemonFiles,
  discoverFromEnv,
  extractPlanName,
  getActiveAgyPids,
  getLoopbackHttpsAgent,
  parseQuotaSummaryPayload,
  postLoopbackRpc,
};
