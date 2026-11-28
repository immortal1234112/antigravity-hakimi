import React, { useEffect, useState } from 'react';
import { makeQuotaLeaveReason } from '../data/quotes';
import { formatResetDuration } from '../hooks/useAgyUsage';
import { resolveAlarmStyle } from '../hooks/useOvertimeAlarm';
import { useSupervisorStore } from '../hooks/useSupervisorStore';
import type { AlarmModalMode, QuotaAlertPayload } from '../types/supervisor';
import { OvertimeBanModal } from './OvertimeBanModal';

interface DesktopAlarmWindowProps {
  initialStyle?: AlarmModalMode;
}

export const DesktopAlarmWindow: React.FC<DesktopAlarmWindowProps> = ({ initialStyle }) => {
  const { config, updateConfig } = useSupervisorStore();
  const [styleMode, setStyleMode] = useState<AlarmModalMode>(
    () => initialStyle ?? resolveAlarmStyle(config.alarmStyle)
  );
  const [quotaAlert, setQuotaAlert] = useState<QuotaAlertPayload | null>(null);

  useEffect(() => {
    document.documentElement.classList.add('is-transparent-window');
    document.body.classList.add('is-transparent-window');
    return () => {
      document.documentElement.classList.remove('is-transparent-window');
      document.body.classList.remove('is-transparent-window');
    };
  }, []);

  useEffect(() => {
    window.desktopPet?.getQuotaAlert?.().then((alertData) => {
      if (alertData) setQuotaAlert(alertData);
    });

    return window.desktopPet?.onSync((event, payload) => {
      if (
        event === 'set-alarm-style' &&
        (payload === 'claude-ban' || payload === 'no-overtime' || payload === 'quota-exhausted')
      ) {
        setStyleMode(payload);
      } else if (event === 'set-alarm-state' && payload && typeof payload === 'object') {
        const state = payload as { style?: AlarmModalMode; quotaAlert?: QuotaAlertPayload | null };
        if (state.style) setStyleMode(state.style);
        if (state.quotaAlert !== undefined) setQuotaAlert(state.quotaAlert);
      }
    });
  }, []);

  const isQuotaMode = styleMode === 'quota-exhausted';

  return (
    <div className="desktop-alarm-shell">
      <OvertimeBanModal
        open={true}
        styleMode={styleMode}
        offWorkTime={config.offWorkTime}
        escapeStreak={config.escapeStreak}
        quotaAlert={quotaAlert}
        onOpenLeaveCard={
          isQuotaMode
            ? () => {
                const poolName = quotaAlert?.poolName || '主力模型池';
                const pct =
                  typeof quotaAlert?.remainingPercent === 'number'
                    ? quotaAlert.remainingPercent
                    : 0;
                const resetText = formatResetDuration(quotaAlert?.resetTimeIso).short;
                window.desktopPet?.openPanel('workshop', {
                  template: 'quota-leave',
                  reason: makeQuotaLeaveReason(poolName, pct, resetText),
                  nonce: Date.now(),
                });
                window.desktopPet?.closeCurrentWindow();
              }
            : undefined
        }
        onEscape={() => {
          if (isQuotaMode) {
            window.desktopPet?.broadcast('quota-ack');
          } else {
            updateConfig((prev) => ({ ...prev, escapeStreak: prev.escapeStreak + 1 }));
            window.desktopPet?.broadcast('escape-alarm');
          }
          window.desktopPet?.closeCurrentWindow();
        }}
        onSnooze={() => {
          window.desktopPet?.broadcast(isQuotaMode ? 'quota-snooze' : 'snooze-alarm');
          window.desktopPet?.closeCurrentWindow();
        }}
        onClose={() => {
          window.desktopPet?.closeCurrentWindow();
        }}
      />
    </div>
  );
};
