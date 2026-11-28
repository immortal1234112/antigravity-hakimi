import { useCallback, useEffect, useRef, useState } from 'react';
import type { AlarmStyle, SupervisorConfig } from '../types/supervisor';

export interface CountdownState {
  formatted: string;
  shortFormatted: string;
  isOvertime: boolean;
  label: string;
}

function getTodayStr(now: Date): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatDuration(totalSec: number): string {
  const abs = Math.max(0, Math.floor(totalSec));
  const h = Math.floor(abs / 3600);
  const m = Math.floor((abs % 3600) / 60);
  const s = abs % 60;
  return [h, m, s].map((v) => String(v).padStart(2, '0')).join(':');
}

export function computeCountdown(offWorkTime: string, now = new Date()): CountdownState {
  const [hhStr, mmStr] = offWorkTime.split(':');
  const parsedH = Number(hhStr);
  const parsedM = Number(mmStr);
  const hh = Number.isInteger(parsedH) && parsedH >= 0 && parsedH <= 23 ? parsedH : 18;
  const mm = Number.isInteger(parsedM) && parsedM >= 0 && parsedM <= 59 ? parsedM : 30;

  const target = new Date(now);
  target.setHours(hh, mm, 0, 0);

  const diffSec = Math.floor((target.getTime() - now.getTime()) / 1000);
  if (diffSec > 0) {
    const formatted = formatDuration(diffSec);
    return {
      formatted,
      shortFormatted: formatted.slice(0, 5),
      isOvertime: false,
      label: `距下班 ${formatted}`,
    };
  }

  const overtimeSec = Math.abs(diffSec);
  const formatted = formatDuration(overtimeSec);
  return {
    formatted,
    shortFormatted: formatted.slice(0, 5),
    isOvertime: true,
    label: `已超时 ${formatted}`,
  };
}

export function resolveAlarmStyle(style: AlarmStyle): Exclude<AlarmStyle, 'random'> {
  if (style === 'random') {
    return Math.random() < 0.5 ? 'claude-ban' : 'no-overtime';
  }
  return style;
}

interface UseOvertimeAlarmOptions {
  config: SupervisorConfig;
  onTriggerAlarm: (style: Exclude<AlarmStyle, 'random'>) => void;
  onMarkTriggeredToday: (dateStr: string) => void;
}

export function useOvertimeAlarm({
  config,
  onTriggerAlarm,
  onMarkTriggeredToday,
}: UseOvertimeAlarmOptions) {
  const [countdown, setCountdown] = useState<CountdownState>(() =>
    computeCountdown(config.offWorkTime)
  );
  const snoozeUntilRef = useRef<number | null>(null);

  useEffect(() => {
    const tick = () => {
      const now = new Date();
      const state = computeCountdown(config.offWorkTime, now);
      setCountdown(state);

      if (!config.alarmEnabled) return;

      // Check active snooze timer first
      if (snoozeUntilRef.current && now.getTime() >= snoozeUntilRef.current) {
        snoozeUntilRef.current = null;
        onTriggerAlarm(resolveAlarmStyle(config.alarmStyle));
        return;
      }

      // Auto trigger once per day upon reaching offWorkTime
      const today = getTodayStr(now);
      if (state.isOvertime && config.lastTriggeredDate !== today) {
        onMarkTriggeredToday(today);
        onTriggerAlarm(resolveAlarmStyle(config.alarmStyle));
      }
    };

    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [
    config.alarmEnabled,
    config.alarmStyle,
    config.lastTriggeredDate,
    config.offWorkTime,
    onMarkTriggeredToday,
    onTriggerAlarm,
  ]);

  const scheduleSnooze = useCallback((minutes = 5) => {
    snoozeUntilRef.current = Date.now() + minutes * 60 * 1000;
  }, []);

  const clearSnooze = useCallback(() => {
    snoozeUntilRef.current = null;
  }, []);

  return { countdown, scheduleSnooze, clearSnooze };
}
