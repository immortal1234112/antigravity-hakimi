import { useCallback, useEffect, useState } from 'react';
import type { AgyLifecycleState } from '../types/supervisor';

const INITIAL_WEB_STATE: AgyLifecycleState = {
  enabled: false,
  watcherRunning: false,
  watcherPid: null,
  startupRegistered: false,
  platformSupported: false,
};

export function useAgyLifecycle() {
  const isDesktop = Boolean(window.desktopPet?.isDesktop);
  const [state, setState] = useState<AgyLifecycleState>(INITIAL_WEB_STATE);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>('');

  useEffect(() => {
    if (!isDesktop || !window.desktopPet?.getAgyLifecycleState) return;
    let mounted = true;
    window.desktopPet
      .getAgyLifecycleState()
      .then((next) => {
        if (mounted && next) setState(next);
      })
      .catch(() => {
        // ignore initial read error
      });

    const unsub = window.desktopPet.onSync((event, payload) => {
      if (event === 'agy-lifecycle-update' && payload) {
        setState(payload as AgyLifecycleState);
      }
    });

    return () => {
      mounted = false;
      unsub?.();
    };
  }, [isDesktop]);

  const toggleEnabled = useCallback(
    async (nextEnabled: boolean) => {
      setError('');
      if (!isDesktop || !window.desktopPet?.setAgyLifecycleEnabled) {
        setState((prev) => ({ ...prev, enabled: nextEnabled }));
        return;
      }
      setBusy(true);
      try {
        const next = await window.desktopPet.setAgyLifecycleEnabled(nextEnabled);
        if (next) setState(next);
      } catch {
        setError('切换联动状态失败，请检查权限或使用根目录脚本设置');
      } finally {
        setBusy(false);
      }
    },
    [isDesktop]
  );

  return {
    isDesktop,
    state,
    busy,
    error,
    toggleEnabled,
  };
}
