const { execFile } = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const https = require('node:https');
const os = require('node:os');
const path = require('node:path');
const { promisify } = require('node:util');

const execFileAsync = promisify(execFile);

const RETRIEVE_QUOTA_SUMMARY_PATH =
  '/exa.language_server_pb.LanguageServerService/RetrieveUserQuotaSummary';
const GET_USER_STATUS_PATH = '/exa.language_server_pb.LanguageServerService/GetUserStatus';
const GET_COMMAND_MODEL_CONFIGS_PATH =
  '/exa.language_server_pb.LanguageServerService/GetCommandModelConfigs';

const DEFAULT_POLL_INTERVAL_SEC = 45;
const MIN_POLL_INTERVAL_SEC = 30;
const MAX_POLL_INTERVAL_SEC = 120;
const RPC_TIMEOUT_MS = 2800;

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

function parseAddressPort(addr) {
  if (typeof addr !== 'string' || !addr.trim()) return null;
  let cleaned = addr.trim();
  cleaned = cleaned.replace(/^https?:\/\//i, '');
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

function parseCommandLineArgs(commandLine) {
  if (typeof commandLine !== 'string' || !commandLine.trim()) {
    return { csrfToken: null, isAntigravity: false, candidatePorts: [] };
  }

  const csrfMatch = commandLine.match(/--csrf_token(?:=|\s+)"?([^"\s]+)"?/i);
  const csrfToken = csrfMatch && csrfMatch[1] ? csrfMatch[1].trim() : null;
  const isAntigravity = /antigravity/i.test(commandLine);

  const portRegex =
    /--(?:extension_server_port|https_server_port|http_server_port|https_port|http_port|server_port|lsp_port|listen_port|port)(?:=|\s+)(\d{2,5})\b/gi;
  const candidatePorts = [];
  const seen = new Set();
  let match;
  while ((match = portRegex.exec(commandLine)) !== null) {
    const port = Number(match[1]);
    if (isValidPort(port) && !seen.has(port)) {
      seen.add(port);
      candidatePorts.push(port);
    }
  }

  return { csrfToken, isAntigravity, candidatePorts };
}

function parseNetstatListeningPorts(stdout, pidSet) {
  const result = new Map();
  if (typeof stdout !== 'string' || !stdout) return result;

  const lines = stdout.split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || !/^TCP\s+/i.test(line)) continue;
    const parts = line.split(/\s+/);
    if (parts.length < 5) continue;

    const localAddr = parts[1];
    const state = parts[3];
    const pid = Number(parts[4]);

    if (!/^LISTENING$/i.test(state)) continue;
    if (!Number.isInteger(pid) || (pidSet && !pidSet.has(pid))) continue;

    const match = localAddr.match(/^(127\.0\.0\.1|\[::1\]|0\.0\.0\.0|\[::\]):(\d{1,5})$/);
    if (!match) continue;

    const port = Number(match[2]);
    if (!isValidPort(port)) continue;

    const list = result.get(pid) || [];
    if (!list.includes(port)) {
      list.push(port);
      result.set(pid, list);
    }
  }
  return result;
}

function classifyModelPool(label = '', modelId = '') {
  const combined = `${label} ${modelId}`.trim();
  if (/gemini.*flash/i.test(combined)) {
    return { key: 'gemini-flash', name: 'Gemini Flash', color: '#34d399', family: 'gemini' };
  }
  if (/gemini|orchestrator/i.test(combined)) {
    return { key: 'gemini-pro', name: 'Gemini Pro', color: '#7da0ff', family: 'gemini' };
  }
  if (/claude/i.test(combined)) {
    return { key: 'claude', name: 'Claude', color: '#c084fc', family: '3p' };
  }
  if (/\b(gpt|o1|o3|o4)\b|openai/i.test(combined)) {
    return { key: 'gpt', name: 'GPT', color: '#fbbf24', family: '3p' };
  }
  if (/\b3p\b|third[-_\s]?party/i.test(combined)) {
    return { key: '3p-models', name: 'Claude & GPT', color: '#c084fc', family: '3p' };
  }
  const fallbackName = (label || modelId || 'Other').trim();
  const slug =
    fallbackName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'other';
  return { key: slug, name: fallbackName, color: '#a78bfa', family: slug };
}

const POOL_PRIORITY = {
  'gemini-pro': 0,
  'gemini-models': 0,
  claude: 1,
  '3p-models': 1,
  gpt: 2,
  'gemini-flash': 3,
};

function pickEarlierIso(a, b) {
  if (!a) return b || null;
  if (!b) return a;
  const ta = Date.parse(a);
  const tb = Date.parse(b);
  if (Number.isNaN(ta)) return b;
  if (Number.isNaN(tb)) return a;
  return ta <= tb ? a : b;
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

function formatBucketWindowSuffix(bucket) {
  const raw = String(bucket?.window || bucket?.bucketId || bucket?.displayName || '').trim();
  if (!raw) return '';
  if (/5h|session|short/i.test(raw)) return '5h';
  if (/week|7d/i.test(raw)) return '周限';
  return raw;
}

function sortPools(pools) {
  return [...pools].sort((a, b) => {
    const ra = typeof a._rank === 'number' ? a._rank : null;
    const rb = typeof b._rank === 'number' ? b._rank : null;
    if (ra !== null && rb !== null && ra !== rb) {
      return ra - rb;
    }
    if (ra !== null && rb === null) return -1;
    if (ra === null && rb !== null) return 1;
    if (a.remainingPercent !== b.remainingPercent) {
      return a.remainingPercent - b.remainingPercent;
    }
    const pa = Object.prototype.hasOwnProperty.call(POOL_PRIORITY, a.key) ? POOL_PRIORITY[a.key] : 99;
    const pb = Object.prototype.hasOwnProperty.call(POOL_PRIORITY, b.key) ? POOL_PRIORITY[b.key] : 99;
    return pa - pb || a.name.localeCompare(b.name);
  });
}

function pickBottleneckPool(pools) {
  if (!Array.isArray(pools) || pools.length === 0) return null;
  // Tie-breaker order: lowest remainingPercent, then 5h before weekly, then Gemini before 3P
  const tieOrder = {
    'gemini-5h': 0,
    '3p-5h': 1,
    'gemini-weekly': 2,
    '3p-weekly': 3,
    'gemini-pro': 4,
    claude: 5,
    gpt: 6,
    'gemini-flash': 7,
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

function stripInternalPoolFields(pools) {
  return pools.map(({ _family, _rank, ...rest }) => rest);
}

function finalizeSnapshot({
  pools,
  models,
  planName,
  fetchedAtMs,
  source = '',
  diagnostic = '',
  stripInternal = true,
}) {
  const sortedPools = sortPools(pools);
  const primaryPool = pickBottleneckPool(sortedPools);
  let earliestResetIso = null;
  for (const p of sortedPools) {
    if (p.resetTimeIso) {
      earliestResetIso = pickEarlierIso(earliestResetIso, p.resetTimeIso);
    }
  }

  return {
    status: 'connected',
    statusMessage: sortedPools.length > 0 ? '实时同步中' : '已连接（暂未解析到配额项）',
    fetchedAt: fetchedAtMs,
    planName: String(planName || ''),
    lowestRemainingPercent: primaryPool ? primaryPool.remainingPercent : null,
    primaryPoolKey: primaryPool?.key ?? null,
    primaryPoolName: primaryPool?.name ?? null,
    nextResetIso: primaryPool?.resetTimeIso ?? earliestResetIso ?? null,
    pools: stripInternal ? stripInternalPoolFields(sortedPools) : sortedPools,
    models,
    source,
    diagnostic,
  };
}

function resolveQuotaBucketMeta(groupLabel, groupId, bucket, fallbackRank = 20) {
  const bucketId = String(bucket?.bucketId || '').trim().toLowerCase();
  const winText = String(bucket?.window || bucket?.displayName || '').trim().toLowerCase();
  const groupText = `${groupLabel} ${groupId}`.toLowerCase();

  const isGemini = bucketId.startsWith('gemini') || /gemini/.test(groupText);
  const is3p = bucketId.startsWith('3p') || /claude|gpt|3p|third/.test(groupText);
  const is5h =
    bucketId.endsWith('-5h') || /\b5h\b|five[\s_-]*hour|session/.test(winText);
  const isWeekly =
    bucketId.endsWith('-weekly') || /week|7d|7[\s_-]*day/.test(winText);

  if (isGemini && is5h) {
    return {
      key: 'gemini-5h',
      name: 'Gemini · 五小时限额',
      color: '#34d399',
      family: 'gemini',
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
      family: 'gemini',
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
      family: '3p',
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
      family: '3p',
      rank: 3,
      windowMs: 7 * 86400 * 1000,
      defaultModels: ['Claude Opus / Sonnet', 'GPT-OSS'],
    };
  }

  const poolMeta = classifyModelPool(groupLabel, `${groupId} ${bucketId}`);
  const suffix = formatBucketWindowSuffix(bucket);
  const displayName = suffix ? `${poolMeta.name} (${suffix})` : poolMeta.name;
  const key = suffix
    ? `${poolMeta.key}-${String(bucketId || suffix).replace(/[^a-z0-9]+/g, '-')}`
    : poolMeta.key;

  return {
    key,
    name: displayName,
    color: poolMeta.color,
    family: poolMeta.family,
    rank: fallbackRank,
    windowMs: null,
    defaultModels: [displayName],
  };
}

function parseQuotaSummaryPayload(raw, fetchedAtMs = Date.now(), options = {}) {
  // Antigravity 2.x local Language Server wraps RetrieveUserQuotaSummary in { response: { ... } }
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
          // Per Antigravity 2.x protocol, skip unmeasured buckets lacking remainingFraction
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

    const poolObj = {
      key: meta.key,
      name: meta.name,
      color: meta.color,
      remainingPercent,
      resetTimeIso,
      modelLabels: modelLabels.length > 0 ? modelLabels : meta.defaultModels,
      disabled: isDisabled,
      _family: meta.family,
      _rank: meta.rank,
    };
    pools.push(poolObj);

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

  return finalizeSnapshot({
    pools,
    models,
    planName,
    fetchedAtMs,
    stripInternal: !options.keepInternal,
  });
}

function parseUserStatusPayload(raw, fetchedAtMs = Date.now(), options = {}) {
  const userStatus = raw && typeof raw === 'object' ? raw.userStatus || raw : {};
  // Prefer userTier.name (actual subscription tier) over planInfo.planName
  const planName =
    userStatus?.userTier?.name ||
    userStatus?.planStatus?.planInfo?.planName ||
    userStatus?.planStatus?.planInfo?.teamsTier ||
    '';

  const rawConfigs =
    userStatus?.cascadeModelConfigData?.clientModelConfigs ||
    raw?.cascadeModelConfigData?.clientModelConfigs ||
    userStatus?.clientModelConfigs ||
    raw?.clientModelConfigs ||
    [];

  const configs = Array.isArray(rawConfigs) ? rawConfigs : [];
  const models = [];
  const poolMap = new Map();

  for (const item of configs) {
    if (!item || typeof item !== 'object') continue;
    const quotaInfo = item.quotaInfo;
    if (!quotaInfo || typeof quotaInfo !== 'object') continue;

    const resetTimeIso = extractResetIso(quotaInfo);
    let remainingFraction = extractRemainingFraction(quotaInfo);
    if (remainingFraction === null) {
      if (resetTimeIso) {
        remainingFraction = 0;
      } else {
        continue;
      }
    }

    const label = String(
      item.label || item.modelOrAlias?.model || item.modelOrAlias?.alias || 'Model'
    ).trim();
    const modelId = String(
      item.modelOrAlias?.model || item.modelOrAlias?.alias || label
    ).trim();
    const remainingPercent = Math.round(remainingFraction * 100);
    const pool = classifyModelPool(label, modelId);

    models.push({
      label,
      modelId,
      poolKey: pool.key,
      poolName: pool.name,
      remainingFraction,
      remainingPercent,
      resetTimeIso,
    });

    const existing = poolMap.get(pool.key);
    if (!existing) {
      poolMap.set(pool.key, {
        key: pool.key,
        name: pool.name,
        color: pool.color,
        remainingPercent,
        resetTimeIso,
        modelLabels: [label],
        _family: pool.family,
      });
    } else {
      existing.remainingPercent = Math.min(existing.remainingPercent, remainingPercent);
      existing.resetTimeIso = pickEarlierIso(existing.resetTimeIso, resetTimeIso);
      if (!existing.modelLabels.includes(label)) {
        existing.modelLabels.push(label);
      }
    }
  }

  return finalizeSnapshot({
    pools: Array.from(poolMap.values()),
    models,
    planName,
    fetchedAtMs,
    stripInternal: !options.keepInternal,
  });
}

function extractGenericQuotaEntries(raw, fetchedAtMs = Date.now()) {
  if (!raw || typeof raw !== 'object') return finalizeSnapshot({ pools: [], models: [], planName: '', fetchedAtMs });

  const poolMap = new Map();
  const models = [];
  const visited = new Set();

  function walk(node, keyHint, depth) {
    if (!node || typeof node !== 'object' || depth > 6 || visited.has(node)) return;
    visited.add(node);

    if (Array.isArray(node)) {
      for (const item of node) {
        walk(item, keyHint, depth + 1);
      }
      return;
    }

    const quotaCandidate = node.quotaInfo && typeof node.quotaInfo === 'object' ? node.quotaInfo : node;
    const resetTimeIso = extractResetIso(quotaCandidate);
    let remainingFraction = extractRemainingFraction(quotaCandidate);
    if (remainingFraction === null && resetTimeIso && node !== raw) {
      remainingFraction = 0;
    }

    if (remainingFraction !== null) {
      const label = String(
        node.displayName ||
          node.label ||
          node.name ||
          node.model ||
          node.bucketId ||
          node.groupId ||
          keyHint ||
          'Model Pool'
      ).trim();
      const modelId = String(
        node.modelId || node.bucketId || node.groupId || node.modelOrAlias?.model || label
      ).trim();
      const remainingPercent = Math.round(remainingFraction * 100);
      const pool = classifyModelPool(label, modelId);

      models.push({
        label,
        modelId,
        poolKey: pool.key,
        poolName: pool.name,
        remainingFraction,
        remainingPercent,
        resetTimeIso,
      });

      const existing = poolMap.get(pool.key);
      if (!existing) {
        poolMap.set(pool.key, {
          key: pool.key,
          name: pool.name,
          color: pool.color,
          remainingPercent,
          resetTimeIso,
          modelLabels: [label],
          _family: pool.family,
        });
      } else {
        existing.remainingPercent = Math.min(existing.remainingPercent, remainingPercent);
        existing.resetTimeIso = pickEarlierIso(existing.resetTimeIso, resetTimeIso);
        if (!existing.modelLabels.includes(label)) existing.modelLabels.push(label);
      }
      return;
    }

    for (const [k, v] of Object.entries(node)) {
      if (v && typeof v === 'object') {
        walk(v, k, depth + 1);
      }
    }
  }

  walk(raw, '', 0);
  return finalizeSnapshot({
    pools: Array.from(poolMap.values()),
    models,
    planName: '',
    fetchedAtMs,
  });
}

function parseCombinedQuotaResponses(
  { quotaSummaryRaw = null, userStatusRaw = null, commandConfigsRaw = null },
  fetchedAtMs = Date.now(),
  meta = {}
) {
  const summarySnap = quotaSummaryRaw
    ? parseQuotaSummaryPayload(quotaSummaryRaw, fetchedAtMs, { keepInternal: true })
    : null;
  const statusSnap = userStatusRaw
    ? parseUserStatusPayload(userStatusRaw, fetchedAtMs, { keepInternal: true })
    : null;
  const cmdSnap = commandConfigsRaw
    ? parseUserStatusPayload(commandConfigsRaw, fetchedAtMs, { keepInternal: true })
    : null;

  const planName =
    statusSnap?.planName || summarySnap?.planName || cmdSnap?.planName || '';
  const sourceParts = [];
  if (meta.sourceLabel) sourceParts.push(meta.sourceLabel);

  const mergedPools = [];
  const coveredFamilies = new Set();
  const hasSummary = Boolean(summarySnap && summarySnap.pools.length > 0);

  if (hasSummary) {
    sourceParts.push('RetrieveUserQuotaSummary');
    for (const p of summarySnap.pools) {
      mergedPools.push(p);
      coveredFamilies.add(p._family || p.key);
    }
  }

  const supplemental =
    statusSnap && statusSnap.pools.length > 0
      ? { snap: statusSnap, name: 'GetUserStatus' }
      : cmdSnap && cmdSnap.pools.length > 0
      ? { snap: cmdSnap, name: 'GetCommandModelConfigs' }
      : null;

  if (supplemental) {
    if (!hasSummary) {
      // Legacy IDE fallback: RetrieveUserQuotaSummary was unavailable or empty
      for (const p of supplemental.snap.pools) {
        mergedPools.push(p);
      }
      sourceParts.push(
        meta.summaryFailed ? `${supplemental.name} (回退)` : supplemental.name
      );
    } else if (coveredFamilies.has('3p') && !coveredFamilies.has('gemini')) {
      // Edge case: RetrieveUserQuotaSummary returned only 3p buckets due to UA/server gating
      let supplementedGemini = false;
      for (const p of supplemental.snap.pools) {
        if (p._family === 'gemini') {
          mergedPools.push(p);
          supplementedGemini = true;
        }
      }
      if (supplementedGemini) {
        sourceParts.push(supplemental.name);
      }
    }
  }

  if (mergedPools.length === 0) {
    const fallbackGeneric =
      (quotaSummaryRaw && extractGenericQuotaEntries(quotaSummaryRaw, fetchedAtMs)) ||
      (userStatusRaw && extractGenericQuotaEntries(userStatusRaw, fetchedAtMs)) ||
      (commandConfigsRaw && extractGenericQuotaEntries(commandConfigsRaw, fetchedAtMs));

    if (fallbackGeneric && fallbackGeneric.pools.length > 0) {
      mergedPools.push(...fallbackGeneric.pools);
      sourceParts.push('GenericParser');
    }
  }

  const models = hasSummary
    ? summarySnap.models
    : [...(statusSnap?.models || []), ...(cmdSnap?.models || [])];

  let diagnostic = '';
  if (mergedPools.length === 0) {
    const keyHints = [];
    if (quotaSummaryRaw && typeof quotaSummaryRaw === 'object') {
      keyHints.push(`Summary:[${Object.keys(quotaSummaryRaw).slice(0, 6).join(',')}]`);
    }
    if (userStatusRaw && typeof userStatusRaw === 'object') {
      keyHints.push(`Status:[${Object.keys(userStatusRaw).slice(0, 6).join(',')}]`);
    }
    diagnostic = keyHints.length > 0 ? `返回结构 keys: ${keyHints.join(' ')}` : '接口返回空结构';
  }

  return finalizeSnapshot({
    pools: mergedPools,
    models,
    planName,
    fetchedAtMs,
    source: sourceParts.join(' · '),
    diagnostic,
    stripInternal: true,
  });
}

function postLoopbackRpc({
  protocol = 'https',
  host = '127.0.0.1',
  port,
  rpcPath = GET_USER_STATUS_PATH,
  csrfToken,
  payload = { metadata: { ideName: 'antigravity', extensionName: 'antigravity', locale: 'en' } },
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

function postGetUserStatus({ protocol = 'https', host = '127.0.0.1', port, csrfToken, timeoutMs }) {
  return postLoopbackRpc({
    protocol,
    host,
    port,
    rpcPath: GET_USER_STATUS_PATH,
    csrfToken,
    payload: {
      metadata: {
        ideName: 'antigravity',
        extensionName: 'antigravity',
        locale: 'en',
      },
    },
    timeoutMs,
  });
}

async function discoverWindowsLanguageServers() {
  const psCommand =
    "@(Get-CimInstance Win32_Process | Where-Object { $_.Name -like 'language_server*' -or $_.Name -like 'agy*' -or $_.CommandLine -like '*csrf_token*' } | Select-Object ProcessId, Name, CommandLine) | ConvertTo-Json -Compress";
  const { stdout } = await execFileAsync(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-Command', psCommand],
    { timeout: 9000, windowsHide: true, maxBuffer: 2 * 1024 * 1024 }
  );

  const trimmed = (stdout || '').trim();
  if (!trimmed) return [];

  const parsed = JSON.parse(trimmed);
  const rows = Array.isArray(parsed) ? parsed : [parsed];
  const candidates = [];

  for (const row of rows) {
    if (!row || !Number.isInteger(row.ProcessId) || row.ProcessId <= 0) continue;
    const args = parseCommandLineArgs(row.CommandLine || '');
    if (!args.csrfToken) continue;
    candidates.push({
      pid: row.ProcessId,
      name: row.Name || 'process',
      csrfToken: args.csrfToken,
      isAntigravity: args.isAntigravity,
      candidatePorts: args.candidatePorts,
    });
  }

  candidates.sort((a, b) => Number(b.isAntigravity) - Number(a.isAntigravity));
  if (candidates.length === 0) return [];

  const pidSet = new Set(candidates.map((c) => c.pid));
  let portMap = new Map();

  try {
    const pidList = Array.from(pidSet).join(',');
    const netCmd = `@(Get-NetTCPConnection -State Listen -OwningProcess ${pidList} -ErrorAction SilentlyContinue | Where-Object { $_.LocalAddress -in @('127.0.0.1','::1','0.0.0.0','::') } | Select-Object OwningProcess, LocalPort) | ConvertTo-Json -Compress`;
    const { stdout: netOut } = await execFileAsync(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', netCmd],
      { timeout: 5000, windowsHide: true, maxBuffer: 512 * 1024 }
    );
    const netTrimmed = (netOut || '').trim();
    if (netTrimmed) {
      const netParsed = JSON.parse(netTrimmed);
      const netRows = Array.isArray(netParsed) ? netParsed : [netParsed];
      for (const nr of netRows) {
        if (!nr || typeof nr.OwningProcess !== 'number' || typeof nr.LocalPort !== 'number') continue;
        const list = portMap.get(nr.OwningProcess) || [];
        if (!list.includes(nr.LocalPort)) {
          list.push(nr.LocalPort);
          portMap.set(nr.OwningProcess, list);
        }
      }
    }
  } catch {
    // Fallback below
  }

  if (portMap.size === 0) {
    try {
      const { stdout: netstatOut } = await execFileAsync('netstat', ['-ano', '-p', 'tcp'], {
        timeout: 5000,
        windowsHide: true,
        maxBuffer: 2 * 1024 * 1024,
      });
      portMap = parseNetstatListeningPorts(netstatOut, pidSet);
    } catch {
      // Fall back to explicit CLI ports only
    }
  }

  return candidates.map((c) => {
    const listening = portMap.get(c.pid) || [];
    const seen = new Set();
    const targets = [];
    for (const p of [...listening, ...c.candidatePorts]) {
      if (!isValidPort(p) || seen.has(p)) continue;
      seen.add(p);
      targets.push({ protocol: 'https', host: '127.0.0.1', port: p });
      targets.push({ protocol: 'http', host: '127.0.0.1', port: p });
    }
    return {
      sourceLabel: `process:${c.name}`,
      pid: c.pid,
      alive: true,
      csrfToken: c.csrfToken,
      targets,
    };
  });
}

async function discoverPosixLanguageServers() {
  const { stdout } = await execFileAsync('ps', ['-eo', 'pid=,args='], {
    timeout: 4000,
    maxBuffer: 1024 * 1024,
  });

  const candidates = [];
  for (const rawLine of (stdout || '').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || !/(?:language_server|csrf_token)/i.test(line)) continue;
    const match = line.match(/^(\d+)\s+(.*)$/);
    if (!match) continue;
    const pid = Number(match[1]);
    const cmd = match[2];
    const args = parseCommandLineArgs(cmd);
    if (!args.csrfToken) continue;
    candidates.push({
      pid,
      csrfToken: args.csrfToken,
      isAntigravity: args.isAntigravity,
      candidatePorts: args.candidatePorts,
    });
  }

  candidates.sort((a, b) => Number(b.isAntigravity) - Number(a.isAntigravity));
  if (candidates.length === 0) return [];

  const portMap = new Map();
  try {
    const pidCsv = candidates.map((c) => c.pid).join(',');
    const { stdout: lsofOut } = await execFileAsync(
      'lsof',
      ['-nP', '-a', '-p', pidCsv, '-iTCP', '-sTCP:LISTEN', '-Fn', '-Fp'],
      { timeout: 4000, maxBuffer: 512 * 1024 }
    );
    let activePid = null;
    for (const line of (lsofOut || '').split(/\r?\n/)) {
      if (line.startsWith('p')) {
        activePid = Number(line.slice(1));
      } else if (line.startsWith('n') && activePid) {
        const portMatch = line.match(/:(\d{1,5})$/);
        if (portMatch) {
          const port = Number(portMatch[1]);
          const list = portMap.get(activePid) || [];
          if (!list.includes(port)) {
            list.push(port);
            portMap.set(activePid, list);
          }
        }
      }
    }
  } catch {
    // Fall back to explicit CLI ports
  }

  return candidates.map((c) => {
    const listening = portMap.get(c.pid) || [];
    const seen = new Set();
    const targets = [];
    for (const p of [...listening, ...c.candidatePorts]) {
      if (!isValidPort(p) || seen.has(p)) continue;
      seen.add(p);
      targets.push({ protocol: 'https', host: '127.0.0.1', port: p });
      targets.push({ protocol: 'http', host: '127.0.0.1', port: p });
    }
    return {
      sourceLabel: `process:pid-${c.pid}`,
      pid: c.pid,
      alive: true,
      csrfToken: c.csrfToken,
      targets,
    };
  });
}

async function discoverAllCandidates() {
  const daemonScan = scanDaemonDirs();
  const envCandidates = discoverFromEnv();
  let procCandidates = [];
  let procError = '';

  try {
    procCandidates =
      process.platform === 'win32'
        ? await discoverWindowsLanguageServers()
        : await discoverPosixLanguageServers();
  } catch (err) {
    procError = err && err.message ? String(err.message).slice(0, 60) : '进程扫描失败';
  }

  const all = [...daemonScan.candidates, ...envCandidates, ...procCandidates];
  return {
    candidates: all,
    daemonFileCount: daemonScan.fileCount,
    daemonMatchCount: daemonScan.candidates.length,
    procMatchCount: procCandidates.length,
    procError,
  };
}

function createAgyMonitor(options = {}) {
  let pollIntervalSec = clampPollIntervalSec(options.pollIntervalSec);
  const onUpdate = typeof options.onUpdate === 'function' ? options.onUpdate : () => {};
  const customDiscover =
    typeof options.discoverCandidates === 'function' ? options.discoverCandidates : null;

  let snapshot = createOfflineSnapshot();
  let cachedEndpoint = null;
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

  async function callRpcWithIpv6Fallback(endpoint, rpcPath, payload) {
    try {
      return await postLoopbackRpc({
        protocol: endpoint.protocol,
        host: endpoint.host || '127.0.0.1',
        port: endpoint.port,
        rpcPath,
        csrfToken: endpoint.csrfToken,
        payload,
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
        });
      }
      throw err;
    }
  }

  async function callQuotaSummary(endpoint) {
    try {
      return await callRpcWithIpv6Fallback(endpoint, RETRIEVE_QUOTA_SUMMARY_PATH, {
        forceRefresh: true,
      });
    } catch (err) {
      if (err && err.statusCode === 400) {
        return callRpcWithIpv6Fallback(endpoint, RETRIEVE_QUOTA_SUMMARY_PATH, {});
      }
      throw err;
    }
  }

  async function probeEndpoint(endpoint) {
    const metadataPayload = {
      metadata: { ideName: 'antigravity', extensionName: 'antigravity', locale: 'en' },
    };

    const [summaryRes, statusRes] = await Promise.allSettled([
      callQuotaSummary(endpoint),
      callRpcWithIpv6Fallback(endpoint, GET_USER_STATUS_PATH, metadataPayload),
    ]);

    const quotaSummaryRaw = summaryRes.status === 'fulfilled' ? summaryRes.value : null;
    const userStatusRaw = statusRes.status === 'fulfilled' ? statusRes.value : null;
    const summaryFailed = summaryRes.status === 'rejected';

    if (!quotaSummaryRaw && !userStatusRaw) {
      const cmdRaw = await callRpcWithIpv6Fallback(
        endpoint,
        GET_COMMAND_MODEL_CONFIGS_PATH,
        metadataPayload
      );
      return parseCombinedQuotaResponses(
        { commandConfigsRaw: cmdRaw },
        Date.now(),
        { sourceLabel: endpoint.sourceLabel, summaryFailed }
      );
    }

    let combined = parseCombinedQuotaResponses(
      { quotaSummaryRaw, userStatusRaw },
      Date.now(),
      { sourceLabel: endpoint.sourceLabel, summaryFailed }
    );

    if (combined.pools.length === 0) {
      try {
        const cmdRaw = await callRpcWithIpv6Fallback(
          endpoint,
          GET_COMMAND_MODEL_CONFIGS_PATH,
          metadataPayload
        );
        const withCmd = parseCombinedQuotaResponses(
          { quotaSummaryRaw, userStatusRaw, commandConfigsRaw: cmdRaw },
          Date.now(),
          { sourceLabel: endpoint.sourceLabel, summaryFailed }
        );
        if (withCmd.pools.length > 0) {
          combined = withCmd;
        }
      } catch {
        // Keep primary combined snapshot
      }
    }

    return combined;
  }

  async function runPoll() {
    if (cachedEndpoint) {
      try {
        const next = await probeEndpoint(cachedEndpoint);
        return emitSnapshot(next);
      } catch {
        cachedEndpoint = null;
      }
    }

    let discovery;
    if (customDiscover) {
      const customList = await customDiscover();
      const arr = Array.isArray(customList) ? customList : [];
      discovery = {
        candidates: arr,
        daemonFileCount: arr.length,
        daemonMatchCount: arr.length,
        procMatchCount: 0,
        procError: '',
      };
    } else {
      discovery = await discoverAllCandidates();
    }

    if (!discovery.candidates || discovery.candidates.length === 0) {
      const procPart = discovery.procError
        ? `进程扫描异常(${discovery.procError})`
        : `进程(${discovery.procMatchCount} 候选)`;
      const diag = `已扫描 daemon(${discovery.daemonFileCount} 文件) 与${procPart}，未发现运行中的 Antigravity 服务`;
      return emitSnapshot(createOfflineSnapshot('AGY 未运行 / 待机中', diag));
    }

    const triedKeys = new Set();
    let lastErrText = '';
    const foundSources = [];

    for (const candidate of discovery.candidates) {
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
        };

        try {
          const next = await probeEndpoint(endpoint);
          cachedEndpoint = endpoint;
          return emitSnapshot(next);
        } catch (err) {
          lastErrText = err && err.message ? err.message : '连接失败';
        }
      }
    }

    const srcSummary = foundSources.slice(0, 2).join(', ');
    const diag = `发现 ${srcSummary || '本地候选'}，但本地回环请求未通过 (${lastErrText || '端口无响应'})`;
    return emitSnapshot(createOfflineSnapshot('未检测到可用 AGY 本地端口', diag));
  }

  function refresh() {
    if (inFlightPromise) return inFlightPromise;
    inFlightPromise = runPoll().finally(() => {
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
  GET_COMMAND_MODEL_CONFIGS_PATH,
  GET_USER_STATUS_PATH,
  RETRIEVE_QUOTA_SUMMARY_PATH,
  clampPollIntervalSec,
  classifyModelPool,
  createAgyMonitor,
  createOfflineSnapshot,
  discoverFromDaemonFiles,
  discoverFromEnv,
  extractGenericQuotaEntries,
  getLoopbackHttpsAgent,
  parseCommandLineArgs,
  parseCombinedQuotaResponses,
  parseNetstatListeningPorts,
  parseQuotaSummaryPayload,
  parseUserStatusPayload,
  postGetUserStatus,
  postLoopbackRpc,
};
