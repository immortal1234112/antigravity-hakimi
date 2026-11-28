import { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  AgyHealthLevel,
  AgyPoolQuota,
  AgyUsageSnapshot,
  SupervisorConfig,
} from '../types/supervisor';

export type DemoAgyMode = 'offline' | 'healthy' | 'warning' | 'critical';

export interface ResetDurationDisplay {
  short: string;
  clock: string;
  friendly: string;
  secondsLeft: number | null;
}

export function createOfflineAgySnapshot(message = 'AGY 未运行 / 待机中'): AgyUsageSnapshot {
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
  };
}

export function formatResetDuration(
  resetTimeIso: string | null | undefined,
  nowMs = Date.now()
): ResetDurationDisplay {
  if (!resetTimeIso) {
    return { short: '待定', clock: '--:--:--', friendly: '', secondsLeft: null };
  }
  const targetMs = Date.parse(resetTimeIso);
  if (Number.isNaN(targetMs)) {
    return { short: '待定', clock: '--:--:--', friendly: '', secondsLeft: null };
  }

  const secondsLeft = Math.max(0, Math.floor((targetMs - nowMs) / 1000));
  if (secondsLeft === 0) {
    return { short: '即将重置', clock: '00:00:00', friendly: '即将刷新', secondsLeft: 0 };
  }

  const days = Math.floor(secondsLeft / 86400);
  const hours = Math.floor((secondsLeft % 86400) / 3600);
  const totalHours = Math.floor(secondsLeft / 3600);
  const minutes = Math.floor((secondsLeft % 3600) / 60);
  const secs = secondsLeft % 60;

  let short: string;
  let friendly: string;
  if (days > 0) {
    short = `${days}d${hours}h`;
    friendly = `${days}天${hours}小时后刷新`;
  } else if (hours > 0) {
    short = `${hours}h${String(minutes).padStart(2, '0')}m`;
    friendly = `${hours}小时${minutes}分后刷新`;
  } else if (minutes > 0) {
    short = `${minutes}m`;
    friendly = `${minutes}分钟后刷新`;
  } else {
    short = '<1m';
    friendly = '不到1分钟后刷新';
  }

  const clock = [totalHours, minutes, secs].map((v) => String(v).padStart(2, '0')).join(':');
  return { short, clock, friendly, secondsLeft };
}

export function computeAgyHealth(
  snapshot: AgyUsageSnapshot,
  warningThreshold: number,
  criticalThreshold: number
): AgyHealthLevel {
  if (snapshot.status !== 'connected' || snapshot.lowestRemainingPercent === null) {
    return 'offline';
  }
  const pct = snapshot.lowestRemainingPercent;
  if (pct === 0 || pct < criticalThreshold) {
    return 'critical';
  }
  if (pct <= warningThreshold) {
    return 'warning';
  }
  return 'healthy';
}

export function getAgyHealthColor(health: AgyHealthLevel): string {
  switch (health) {
    case 'healthy':
      return '#34d399';
    case 'warning':
      return '#fbbf24';
    case 'critical':
      return '#fb7185';
    default:
      return '#94a3b8';
  }
}

export function getPoolBarColor(
  percent: number,
  warningThreshold: number,
  criticalThreshold: number,
  fallbackColor: string
): string {
  if (percent === 0 || percent < criticalThreshold) return '#fb7185';
  if (percent <= warningThreshold) return '#fbbf24';
  return fallbackColor;
}

export function buildDemoSnapshot(mode: DemoAgyMode): AgyUsageSnapshot {
  const now = Date.now();
  if (mode === 'offline') {
    return createOfflineAgySnapshot('AGY 未运行 / 待机中');
  }

  const pools: AgyPoolQuota[] =
    mode === 'healthy'
      ? [
          {
            key: 'gemini-5h',
            name: 'Gemini · 五小时限额',
            color: '#34d399',
            remainingPercent: 78,
            resetTimeIso: new Date(now + (4 * 3600 + 6 * 60) * 1000).toISOString(),
            modelLabels: ['Gemini Pro', 'Gemini Flash'],
          },
          {
            key: 'gemini-weekly',
            name: 'Gemini · 每周限额',
            color: '#7da0ff',
            remainingPercent: 83,
            resetTimeIso: new Date(now + (6 * 86400 + 6 * 3600) * 1000).toISOString(),
            modelLabels: ['Gemini Pro', 'Gemini Flash'],
          },
          {
            key: '3p-5h',
            name: 'Claude & GPT · 五小时限额',
            color: '#c084fc',
            remainingPercent: 100,
            resetTimeIso: null,
            modelLabels: ['Claude Opus / Sonnet', 'GPT-OSS'],
          },
          {
            key: '3p-weekly',
            name: 'Claude & GPT · 每周限额',
            color: '#a78bfa',
            remainingPercent: 100,
            resetTimeIso: null,
            modelLabels: ['Claude Opus / Sonnet', 'GPT-OSS'],
          },
        ]
      : mode === 'warning'
      ? [
          {
            key: 'gemini-5h',
            name: 'Gemini · 五小时限额',
            color: '#34d399',
            remainingPercent: 22,
            resetTimeIso: new Date(now + (1 * 3600 + 48 * 60) * 1000).toISOString(),
            modelLabels: ['Gemini Pro', 'Gemini Flash'],
          },
          {
            key: 'gemini-weekly',
            name: 'Gemini · 每周限额',
            color: '#7da0ff',
            remainingPercent: 64,
            resetTimeIso: new Date(now + (4 * 86400 + 12 * 3600) * 1000).toISOString(),
            modelLabels: ['Gemini Pro', 'Gemini Flash'],
          },
          {
            key: '3p-5h',
            name: 'Claude & GPT · 五小时限额',
            color: '#c084fc',
            remainingPercent: 35,
            resetTimeIso: new Date(now + (2 * 3600 + 12 * 60) * 1000).toISOString(),
            modelLabels: ['Claude Opus / Sonnet', 'GPT-OSS'],
          },
          {
            key: '3p-weekly',
            name: 'Claude & GPT · 每周限额',
            color: '#a78bfa',
            remainingPercent: 80,
            resetTimeIso: new Date(now + (5 * 86400 + 3 * 3600) * 1000).toISOString(),
            modelLabels: ['Claude Opus / Sonnet', 'GPT-OSS'],
          },
        ]
      : [
          {
            key: 'gemini-5h',
            name: 'Gemini · 五小时限额',
            color: '#34d399',
            remainingPercent: 0,
            resetTimeIso: new Date(now + (1 * 3600 + 28 * 60) * 1000).toISOString(),
            modelLabels: ['Gemini Pro', 'Gemini Flash'],
          },
          {
            key: 'gemini-weekly',
            name: 'Gemini · 每周限额',
            color: '#7da0ff',
            remainingPercent: 18,
            resetTimeIso: new Date(now + (2 * 86400 + 8 * 3600) * 1000).toISOString(),
            modelLabels: ['Gemini Pro', 'Gemini Flash'],
          },
          {
            key: '3p-5h',
            name: 'Claude & GPT · 五小时限额',
            color: '#c084fc',
            remainingPercent: 6,
            resetTimeIso: new Date(now + (2 * 3600 + 5 * 60) * 1000).toISOString(),
            modelLabels: ['Claude Opus / Sonnet', 'GPT-OSS'],
          },
          {
            key: '3p-weekly',
            name: 'Claude & GPT · 每周限额',
            color: '#a78bfa',
            remainingPercent: 40,
            resetTimeIso: new Date(now + (4 * 86400 + 1 * 3600) * 1000).toISOString(),
            modelLabels: ['Claude Opus / Sonnet', 'GPT-OSS'],
          },
        ];

  const primaryPool = pools[0];
  return {
    status: 'connected',
    statusMessage: '网页预览模拟数据',
    fetchedAt: now,
    planName: 'Antigravity Pro (Demo)',
    lowestRemainingPercent: primaryPool.remainingPercent,
    primaryPoolKey: primaryPool.key,
    primaryPoolName: primaryPool.name,
    nextResetIso: primaryPool.resetTimeIso,
    pools,
    models: [],
  };
}

export function useAgyUsage(config: SupervisorConfig) {
  const isDesktop = Boolean(window.desktopPet?.isDesktop);
  const [demoMode, setDemoModeState] = useState<DemoAgyMode>('healthy');
  const [snapshot, setSnapshot] = useState<AgyUsageSnapshot>(() =>
    isDesktop ? createOfflineAgySnapshot() : buildDemoSnapshot('healthy')
  );
  const [refreshing, setRefreshing] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!isDesktop || !window.desktopPet?.getAgyUsage) return;

    let mounted = true;
    window.desktopPet
      .getAgyUsage()
      .then((initial) => {
        if (mounted && initial) {
          setSnapshot(initial);
        }
      })
      .catch(() => {
        // Keep offline snapshot fallback
      });

    const unsub = window.desktopPet.onSync((event, payload) => {
      if (event === 'agy-usage-update' && payload) {
        setSnapshot(payload as AgyUsageSnapshot);
      }
    });

    return () => {
      mounted = false;
      unsub?.();
    };
  }, [isDesktop]);

  // Smooth 1-second timer only while connected with an active reset countdown
  const hasCountdown =
    snapshot.status === 'connected' &&
    (Boolean(snapshot.nextResetIso) || snapshot.pools.some((p) => Boolean(p.resetTimeIso)));

  useEffect(() => {
    if (!hasCountdown) return;
    setNowMs(Date.now());
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, [hasCountdown, snapshot.nextResetIso, snapshot.fetchedAt]);

  const setDemoMode = useCallback(
    (mode: DemoAgyMode) => {
      setDemoModeState(mode);
      if (!isDesktop) {
        setSnapshot(buildDemoSnapshot(mode));
        setNowMs(Date.now());
      }
    },
    [isDesktop]
  );

  const refresh = useCallback(async () => {
    if (isDesktop && window.desktopPet?.refreshAgyUsage) {
      setRefreshing(true);
      try {
        const next = await window.desktopPet.refreshAgyUsage();
        if (next) setSnapshot(next);
      } finally {
        setRefreshing(false);
      }
      return;
    }
    setRefreshing(true);
    setSnapshot(buildDemoSnapshot(demoMode));
    setNowMs(Date.now());
    window.setTimeout(() => setRefreshing(false), 260);
  }, [demoMode, isDesktop]);

  const health = useMemo(
    () =>
      computeAgyHealth(
        snapshot,
        config.agyWarningThreshold,
        config.agyCriticalThreshold
      ),
    [snapshot, config.agyWarningThreshold, config.agyCriticalThreshold]
  );

  const primaryPool = useMemo(() => {
    if (snapshot.pools.length === 0) return null;
    if (snapshot.primaryPoolKey) {
      const matched = snapshot.pools.find((p) => p.key === snapshot.primaryPoolKey);
      if (matched) return matched;
    }
    return snapshot.pools.reduce((min, cur) =>
      cur.remainingPercent < min.remainingPercent ? cur : min
    );
  }, [snapshot.pools, snapshot.primaryPoolKey]);
  const resetDisplay = useMemo(
    () => formatResetDuration(snapshot.nextResetIso, nowMs),
    [snapshot.nextResetIso, nowMs]
  );

  return {
    snapshot,
    health,
    primaryPool,
    resetDisplay,
    nowMs,
    refreshing,
    isDesktop,
    demoMode,
    setDemoMode,
    refresh,
  };
}
