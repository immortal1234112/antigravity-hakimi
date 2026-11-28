import React, { useEffect, useState } from 'react';
import { Radar, Settings2, Sparkles, Stamp, X } from 'lucide-react';
import { makeQuotaLeaveReason } from '../data/quotes';
import { useAgyUsage } from '../hooks/useAgyUsage';
import { useSupervisorStore } from '../hooks/useSupervisorStore';
import type { PanelTab, WorkshopPresetPayload } from '../types/supervisor';
import { SettingsPanel } from './SettingsPanel';
import { StampWorkshopModal } from './StampWorkshopModal';
import { UsageRadarPanel } from './UsageRadarPanel';

interface DesktopPanelWindowProps {
  initialTab: PanelTab;
}

export const DesktopPanelWindow: React.FC<DesktopPanelWindowProps> = ({ initialTab }) => {
  const [tab, setTab] = useState<PanelTab>(initialTab);
  const [workshopPreset, setWorkshopPreset] = useState<WorkshopPresetPayload | null>(null);
  const { config, updateConfig } = useSupervisorStore();
  const agy = useAgyUsage(config);

  useEffect(() => {
    document.documentElement.classList.add('is-transparent-window');
    document.body.classList.add('is-transparent-window');
    return () => {
      document.documentElement.classList.remove('is-transparent-window');
      document.body.classList.remove('is-transparent-window');
    };
  }, []);

  useEffect(() => {
    return window.desktopPet?.onSync((event, payload) => {
      if (
        event === 'switch-panel-tab' &&
        (payload === 'workshop' || payload === 'settings' || payload === 'radar')
      ) {
        setTab(payload);
      } else if (event === 'apply-workshop-preset' && payload && typeof payload === 'object') {
        setWorkshopPreset({ ...(payload as WorkshopPresetPayload), nonce: Date.now() });
        setTab('workshop');
      }
    });
  }, []);

  const buildCurrentQuotaAlert = () => {
    const pool = agy.primaryPool;
    return {
      poolName: pool?.name || '主力模型池',
      remainingPercent: pool?.remainingPercent ?? 0,
      resetTimeIso: pool?.resetTimeIso ?? null,
    };
  };

  const handleGenerateQuotaLeaveCard = () => {
    const alert = buildCurrentQuotaAlert();
    setWorkshopPreset({
      template: 'quota-leave',
      reason: makeQuotaLeaveReason(alert.poolName, alert.remainingPercent, agy.resetDisplay.short),
      nonce: Date.now(),
    });
    setTab('workshop');
  };

  const handleTestQuotaAlarm = () => {
    window.desktopPet?.openAlarm('quota-exhausted', buildCurrentQuotaAlert());
  };

  return (
    <div className="desktop-panel-shell">
      <div className="desktop-panel-titlebar">
        <div className="desktop-panel-brand">
          <Sparkles size={15} color="#ffd580" />
          <span>星辰哈基米 · 控制台</span>
        </div>

        <div className="desktop-panel-tabs">
          <button
            type="button"
            className={`seg-btn ${tab === 'radar' ? 'active-cyan' : ''}`}
            onClick={() => setTab('radar')}
          >
            <Radar size={13} />
            <span>用量雷达</span>
          </button>
          <button
            type="button"
            className={`seg-btn ${tab === 'workshop' ? 'active-gold' : ''}`}
            onClick={() => setTab('workshop')}
          >
            <Stamp size={13} />
            <span>整活工坊</span>
          </button>
          <button
            type="button"
            className={`seg-btn ${tab === 'settings' ? 'active-violet' : ''}`}
            onClick={() => setTab('settings')}
          >
            <Settings2 size={13} />
            <span>闹钟与语录</span>
          </button>
          <button
            type="button"
            className="panel-close-btn"
            onClick={() => window.desktopPet?.closeCurrentWindow()}
            title="关闭窗口"
          >
            <X size={15} />
          </button>
        </div>
      </div>

      <div className="desktop-panel-body">
        {tab === 'radar' ? (
          <UsageRadarPanel
            snapshot={agy.snapshot}
            health={agy.health}
            config={config}
            nowMs={agy.nowMs}
            refreshing={agy.refreshing}
            isDesktop={agy.isDesktop}
            demoMode={agy.demoMode}
            onSetDemoMode={agy.setDemoMode}
            onRefresh={() => {
              void agy.refresh();
            }}
            onUpdateConfig={updateConfig}
            onGenerateQuotaLeaveCard={handleGenerateQuotaLeaveCard}
            onTestQuotaAlarm={handleTestQuotaAlarm}
          />
        ) : tab === 'workshop' ? (
          <StampWorkshopModal
            open={true}
            embedded={true}
            offWorkTime={config.offWorkTime}
            muted={config.muted}
            preset={workshopPreset}
          />
        ) : (
          <SettingsPanel
            open={true}
            embedded={true}
            config={config}
            onUpdateConfig={updateConfig}
            onTriggerQuote={() => {
              window.desktopPet?.broadcast('trigger-quote');
            }}
          />
        )}
      </div>
    </div>
  );
};
