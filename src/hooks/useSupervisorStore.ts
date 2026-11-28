import { useCallback, useEffect, useState } from 'react';
import type { CapsuleDisplayMode, SupervisorConfig } from '../types/supervisor';

const STORAGE_KEY = 'cyber_hajimi_config_v1';

export const DEFAULT_CONFIG: SupervisorConfig = {
  offWorkTime: '18:30',
  alarmEnabled: true,
  alarmStyle: 'random',
  quoteIntervalSec: 900,
  enabledQuoteCategories: ['guzhenren', 'claude', 'custom'],
  customQuotes: [
    '写完这个需求就去吃顿好的，绝对不委屈自己！',
    '只要我不看终端报错，Bug 就追不上我。',
  ],
  escapeStreak: 0,
  lastTriggeredDate: '',
  muted: false,
  petSize: 172,
  capsuleMode: 'both',
  agyWarningThreshold: 30,
  agyCriticalThreshold: 10,
  agyPollIntervalSec: 45,
  agyAutoAlertEnabled: true,
};

function clampPetSize(size: unknown): number {
  if (typeof size !== 'number' || !Number.isFinite(size)) return DEFAULT_CONFIG.petSize;
  return Math.max(110, Math.min(240, Math.round(size)));
}

function clampWarningThreshold(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return DEFAULT_CONFIG.agyWarningThreshold;
  }
  return Math.max(15, Math.min(60, Math.round(value)));
}

function clampCriticalThreshold(value: unknown, warningThreshold: number): number {
  const raw =
    typeof value !== 'number' || !Number.isFinite(value)
      ? DEFAULT_CONFIG.agyCriticalThreshold
      : Math.round(value);
  return Math.max(0, Math.min(Math.min(25, warningThreshold - 5), raw));
}

function clampPollIntervalSec(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return DEFAULT_CONFIG.agyPollIntervalSec;
  }
  return Math.max(30, Math.min(120, Math.round(value)));
}

function normalizeCapsuleMode(mode: unknown): CapsuleDisplayMode {
  if (mode === 'both' || mode === 'agy' || mode === 'offwork') return mode;
  return DEFAULT_CONFIG.capsuleMode;
}

function readStoredConfig(): SupervisorConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_CONFIG;
    const parsed = JSON.parse(raw) as Partial<SupervisorConfig>;
    const agyWarningThreshold = clampWarningThreshold(parsed.agyWarningThreshold);
    const agyCriticalThreshold = clampCriticalThreshold(
      parsed.agyCriticalThreshold,
      agyWarningThreshold
    );

    return {
      ...DEFAULT_CONFIG,
      ...parsed,
      petSize: clampPetSize(parsed.petSize),
      capsuleMode: normalizeCapsuleMode(parsed.capsuleMode),
      agyWarningThreshold,
      agyCriticalThreshold,
      agyPollIntervalSec: clampPollIntervalSec(parsed.agyPollIntervalSec),
      agyAutoAlertEnabled:
        typeof parsed.agyAutoAlertEnabled === 'boolean'
          ? parsed.agyAutoAlertEnabled
          : DEFAULT_CONFIG.agyAutoAlertEnabled,
      enabledQuoteCategories:
        Array.isArray(parsed.enabledQuoteCategories) && parsed.enabledQuoteCategories.length > 0
          ? parsed.enabledQuoteCategories
          : DEFAULT_CONFIG.enabledQuoteCategories,
      customQuotes: Array.isArray(parsed.customQuotes)
        ? parsed.customQuotes
        : DEFAULT_CONFIG.customQuotes,
    };
  } catch {
    return DEFAULT_CONFIG;
  }
}

export function useSupervisorStore() {
  const [config, setConfig] = useState<SupervisorConfig>(() => readStoredConfig());

  const updateConfig = useCallback(
    (updater: Partial<SupervisorConfig> | ((prev: SupervisorConfig) => SupervisorConfig)) => {
      setConfig((prev) => {
        const merged = typeof updater === 'function' ? updater(prev) : { ...prev, ...updater };
        const agyWarningThreshold = clampWarningThreshold(merged.agyWarningThreshold);
        const next: SupervisorConfig = {
          ...merged,
          petSize: clampPetSize(merged.petSize),
          capsuleMode: normalizeCapsuleMode(merged.capsuleMode),
          agyWarningThreshold,
          agyCriticalThreshold: clampCriticalThreshold(
            merged.agyCriticalThreshold,
            agyWarningThreshold
          ),
          agyPollIntervalSec: clampPollIntervalSec(merged.agyPollIntervalSec),
        };
        try {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
        } catch {
          // ignore storage quota errors
        }
        window.desktopPet?.broadcast('config-updated', next);
        return next;
      });
    },
    []
  );

  // Sync poll interval changes to Electron main process
  useEffect(() => {
    window.desktopPet?.setAgyPollInterval?.(config.agyPollIntervalSec);
  }, [config.agyPollIntervalSec]);

  // Sync across Web tabs / Electron BrowserWindows
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY) {
        setConfig(readStoredConfig());
      }
    };
    window.addEventListener('storage', onStorage);

    const unsubIpc = window.desktopPet?.onSync((event, payload) => {
      if (event === 'config-updated' && payload) {
        setConfig(payload as SupervisorConfig);
      }
    });

    return () => {
      window.removeEventListener('storage', onStorage);
      unsubIpc?.();
    };
  }, []);

  return { config, updateConfig };
}
