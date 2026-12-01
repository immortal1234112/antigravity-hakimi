import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Code2,
  Grid,
  ImagePlus,
  LayoutPanelLeft,
  MessageSquareQuote,
  Monitor,
  MoonStar,
  PanelLeft,
  PanelRight,
  Radar,
  RotateCcw,
  Settings2,
  ShieldAlert,
  Sparkles,
  Stamp,
  Sun,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import { AgyMiniPopover } from './components/AgyMiniPopover';
import { CyberPet } from './components/CyberPet';
import { DesktopAlarmWindow } from './components/DesktopAlarmWindow';
import { DesktopGameWindow } from './components/DesktopGameWindow';
import { DesktopPanelWindow } from './components/DesktopPanelWindow';
import { DesktopPetView } from './components/DesktopPetView';
import { OvertimeBanModal } from './components/OvertimeBanModal';
import { QuoteBubble } from './components/QuoteBubble';
import { SettingsPanel } from './components/SettingsPanel';
import { StampWorkshopModal } from './components/StampWorkshopModal';
import { UsageRadarPanel } from './components/UsageRadarPanel';
import {
  makeAgyCriticalQuote,
  makeAgyWarningQuote,
  makeQuotaLeaveReason,
  pickRandomQuote,
} from './data/quotes';
import { getAgyHealthColor, useAgyUsage } from './hooks/useAgyUsage';
import { resolveAlarmStyle, useOvertimeAlarm } from './hooks/useOvertimeAlarm';
import { useSupervisorStore } from './hooks/useSupervisorStore';
import {
  PEEK_ASPECT_RATIO,
  PET_ACTIONS,
  PET_ACTION_MAP,
  type DockEdge,
  type PetAction,
  type SceneTheme,
  type ViewMode,
} from './types/pet';
import type {
  AgyHealthLevel,
  AlarmModalMode,
  CapsuleDisplayMode,
  PanelTab,
  QuotaAlertPayload,
  QuoteItem,
  WorkshopPresetPayload,
} from './types/supervisor';
import { playPetSfx } from './utils/sfx';

const SCENE_OPTIONS: { id: SceneTheme; label: string; icon: React.ReactNode }[] = [
  { id: 'starry', label: '星空展台', icon: <Sparkles size={14} /> },
  { id: 'vscode', label: 'VS Code 暗黑', icon: <Code2 size={14} /> },
  { id: 'light', label: '浅色桌面', icon: <Sun size={14} /> },
  { id: 'checker', label: '透明网格', icon: <Grid size={14} /> },
];

const ACTION_ICONS: Record<PetAction, React.ReactNode> = {
  idle: <Sparkles size={15} />,
  wink: <Zap size={15} />,
  coding: <Code2 size={15} />,
  poke: <Sparkles size={15} />,
  ban: <ShieldAlert size={15} />,
  sleep: <MoonStar size={15} />,
};

const CAPSULE_MODE_ORDER: CapsuleDisplayMode[] = ['both', 'agy', 'offwork'];

function WebDebugApp() {
  const { config, updateConfig } = useSupervisorStore();
  const agy = useAgyUsage(config);
  const [action, setAction] = useState<PetAction>('idle');
  const [scene, setScene] = useState<SceneTheme>('starry');
  const [viewMode, setViewMode] = useState<ViewMode>('stage');
  const petSize = config.petSize;
  const [autoMode, setAutoMode] = useState<boolean>(true);
  const [position, setPosition] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [dockEdge, setDockEdge] = useState<DockEdge>('none');
  const [edgeHint, setEdgeHint] = useState<DockEdge>('none');
  const [customImageUrl, setCustomImageUrl] = useState<string | null>(null);
  const [peekAlertNonce, setPeekAlertNonce] = useState(0);
  const [cornerPopoverOpen, setCornerPopoverOpen] = useState(false);

  const [quote, setQuote] = useState<QuoteItem | null>(null);
  const [consoleOpen, setConsoleOpen] = useState(false);
  const [consoleTab, setConsoleTab] = useState<PanelTab>('settings');
  const [workshopPreset, setWorkshopPreset] = useState<WorkshopPresetPayload | null>(null);
  const [alarmOpen, setAlarmOpen] = useState(false);
  const [alarmStyleMode, setAlarmStyleMode] = useState<AlarmModalMode>('claude-ban');
  const [quotaAlert, setQuotaAlert] = useState<QuotaAlertPayload | null>(null);
  const [escapeBanner, setEscapeBanner] = useState<string>('');

  const stageRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const customImageUrlRef = useRef<string | null>(null);
  const quoteHideTimerRef = useRef<number | null>(null);
  const bannerTimerRef = useRef<number | null>(null);
  const prevHealthRef = useRef<AgyHealthLevel>('offline');
  const hasShownWelcomeRef = useRef(false);

  const activeMeta = PET_ACTION_MAP[action];
  const isLightScene = scene === 'light';

  const replaceCustomImageUrl = useCallback((nextUrl: string | null) => {
    const prev = customImageUrlRef.current;
    if (prev && prev !== nextUrl) {
      URL.revokeObjectURL(prev);
    }
    customImageUrlRef.current = nextUrl;
    setCustomImageUrl(nextUrl);
  }, []);

  const showEscapeBanner = useCallback((message: string) => {
    setEscapeBanner(message);
    if (bannerTimerRef.current) window.clearTimeout(bannerTimerRef.current);
    bannerTimerRef.current = window.setTimeout(() => {
      setEscapeBanner('');
    }, 4000);
  }, []);

  const triggerQuote = useCallback(() => {
    setQuote((prev) =>
      pickRandomQuote(config.enabledQuoteCategories, config.customQuotes, prev?.text)
    );
    if (quoteHideTimerRef.current) window.clearTimeout(quoteHideTimerRef.current);
    quoteHideTimerRef.current = window.setTimeout(() => {
      setQuote(null);
    }, 10000);
  }, [config.customQuotes, config.enabledQuoteCategories]);

  const triggerQuoteRef = useRef(triggerQuote);
  useEffect(() => {
    triggerQuoteRef.current = triggerQuote;
  }, [triggerQuote]);

  useEffect(() => {
    if (!hasShownWelcomeRef.current) {
      hasShownWelcomeRef.current = true;
      const t = window.setTimeout(() => {
        triggerQuoteRef.current();
      }, 700);
      return () => {
        window.clearTimeout(t);
      };
    }
    return undefined;
  }, []);

  useEffect(() => {
    return () => {
      if (quoteHideTimerRef.current) window.clearTimeout(quoteHideTimerRef.current);
      if (bannerTimerRef.current) window.clearTimeout(bannerTimerRef.current);
      if (customImageUrlRef.current) URL.revokeObjectURL(customImageUrlRef.current);
    };
  }, []);

  useEffect(() => {
    if (config.quoteIntervalSec <= 0) return;
    const timer = window.setInterval(() => {
      triggerQuote();
    }, config.quoteIntervalSec * 1000);
    return () => window.clearInterval(timer);
  }, [config.quoteIntervalSec, triggerQuote]);

  const openAlarm = useCallback(
    (style?: AlarmModalMode, alertPayload?: QuotaAlertPayload | null) => {
      const resolved = style ?? resolveAlarmStyle(config.alarmStyle);
      setAlarmStyleMode(resolved);
      if (alertPayload !== undefined) {
        setQuotaAlert(alertPayload);
      }
      setAction('ban');
      setAlarmOpen(true);
      playPetSfx('ban', config.muted);
    },
    [config.alarmStyle, config.muted]
  );

  const { countdown, scheduleSnooze, clearSnooze } = useOvertimeAlarm({
    config,
    onTriggerAlarm: (style) => openAlarm(style),
    onMarkTriggeredToday: (dateStr) => updateConfig({ lastTriggeredDate: dateStr }),
  });

  useEffect(() => {
    const prev = prevHealthRef.current;
    prevHealthRef.current = agy.health;
    if (!config.agyAutoAlertEnabled || !agy.primaryPool) return;
    if (agy.health === 'warning' && prev !== 'warning') {
      setQuote(
        makeAgyWarningQuote(
          agy.primaryPool.name,
          agy.primaryPool.remainingPercent,
          agy.resetDisplay.short
        )
      );
      setPeekAlertNonce((n) => n + 1);
      playPetSfx('poke', config.muted);
    } else if (agy.health === 'critical' && prev !== 'critical') {
      const payload: QuotaAlertPayload = {
        poolName: agy.primaryPool.name,
        remainingPercent: agy.primaryPool.remainingPercent,
        resetTimeIso: agy.primaryPool.resetTimeIso,
      };
      setQuote(
        makeAgyCriticalQuote(
          agy.primaryPool.name,
          agy.primaryPool.remainingPercent,
          agy.resetDisplay.short
        )
      );
      openAlarm('quota-exhausted', payload);
    }
  }, [
    agy.health,
    agy.primaryPool,
    agy.resetDisplay.short,
    config.agyAutoAlertEnabled,
    config.muted,
    openAlarm,
  ]);

  const cycleCapsuleMode = () => {
    const idx = CAPSULE_MODE_ORDER.indexOf(config.capsuleMode);
    const next = CAPSULE_MODE_ORDER[(idx + 1) % CAPSULE_MODE_ORDER.length];
    updateConfig({ capsuleMode: next });
  };

  const buildCurrentQuotaAlert = (): QuotaAlertPayload => ({
    poolName: agy.primaryPool?.name || '主力模型池',
    remainingPercent: agy.primaryPool?.remainingPercent ?? 0,
    resetTimeIso: agy.primaryPool?.resetTimeIso ?? null,
  });

  const handleGenerateQuotaLeaveCard = () => {
    const alert = buildCurrentQuotaAlert();
    setWorkshopPreset({
      template: 'quota-leave',
      reason: makeQuotaLeaveReason(alert.poolName, alert.remainingPercent, agy.resetDisplay.short),
      nonce: Date.now(),
    });
    setConsoleTab('workshop');
    setConsoleOpen(true);
  };

  const handleSelectAction = (next: PetAction) => {
    setAction(next);
    playPetSfx(next, config.muted);
  };

  const snapStageToEdge = useCallback(
    (edge: DockEdge) => {
      if (edge === 'none') {
        setDockEdge('none');
        setPosition({ x: 0, y: 0 });
        return;
      }
      const stageEl = stageRef.current;
      if (!stageEl) {
        setDockEdge(edge);
        return;
      }
      const rect = stageEl.getBoundingClientRect();
      const dockW = Math.round(petSize * PEEK_ASPECT_RATIO);
      const targetX = edge === 'left' ? -(rect.width / 2 - dockW / 2) : rect.width / 2 - dockW / 2;
      setPosition((prev) => ({ x: targetX, y: prev.y }));
      setDockEdge(edge);
    },
    [petSize]
  );

  // Keep flush alignment with viewport edges when window resizes or petSize changes
  useEffect(() => {
    if (dockEdge === 'none') return;
    const syncEdgeX = () => {
      const stageEl = stageRef.current;
      if (!stageEl) return;
      const rect = stageEl.getBoundingClientRect();
      const dockW = Math.round(petSize * PEEK_ASPECT_RATIO);
      const targetX =
        dockEdge === 'left' ? -(rect.width / 2 - dockW / 2) : rect.width / 2 - dockW / 2;
      setPosition((prev) => (prev.x === targetX ? prev : { x: targetX, y: prev.y }));
    };
    syncEdgeX();
    window.addEventListener('resize', syncEdgeX);
    return () => window.removeEventListener('resize', syncEdgeX);
  }, [dockEdge, petSize]);

  const handleUploadChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    replaceCustomImageUrl(URL.createObjectURL(file));
    e.target.value = '';
  };

  const handleResetCustomImage = () => {
    replaceCustomImageUrl(null);
  };

  const sceneClass = `scene-${scene}`;
  const isStageDocked = viewMode === 'stage' && dockEdge !== 'none';

  return (
    <div className={`app-shell ${sceneClass}`}>
      {scene === 'starry' && (
        <div className="starry-dots">
          <div
            className="starry-dot"
            style={{ top: '16%', left: '12%', width: 4, height: 4, background: 'rgba(253, 230, 138, 0.85)', boxShadow: '0 0 10px #ffd580' }}
          />
          <div
            className="starry-dot"
            style={{ top: '24%', right: '18%', width: 6, height: 6, background: 'rgba(196, 181, 253, 0.8)', boxShadow: '0 0 12px #a78bfa' }}
          />
          <div
            className="starry-dot"
            style={{ bottom: '28%', left: '22%', width: 4, height: 4, background: 'rgba(147, 197, 253, 0.75)', boxShadow: '0 0 10px #7da0ff' }}
          />
          <div
            className="starry-dot"
            style={{ top: '36%', right: '32%', width: 4, height: 4, background: 'rgba(254, 243, 199, 0.65)' }}
          />
          <div
            className="starry-dot"
            style={{ bottom: '20%', right: '14%', width: 6, height: 6, background: 'rgba(249, 168, 212, 0.65)', boxShadow: '0 0 10px #f472b6' }}
          />
        </div>
      )}

      {scene === 'vscode' && (
        <div className="vscode-backdrop">
          <div className="vscode-titlebar">
            <div className="vscode-dots">
              <span className="vscode-dot" style={{ background: 'rgba(244, 63, 94, 0.85)' }} />
              <span className="vscode-dot" style={{ background: 'rgba(251, 191, 36, 0.85)' }} />
              <span className="vscode-dot" style={{ background: 'rgba(52, 211, 153, 0.85)' }} />
              <span style={{ marginLeft: 8, color: '#d4d4d8' }}>cyber-pet-supervisor.tsx — 桌宠工作区</span>
            </div>
            <span style={{ color: '#71717a' }}>TypeScript React · UTF-8</span>
          </div>
          <div className="vscode-body">
            <div className="vscode-sidebar">
              <div className="vscode-explorer-title">Explorer</div>
              <div className="vscode-tree">
                <div style={{ color: '#c4b5fd' }}>▾ src/</div>
                <div style={{ paddingLeft: 12, color: '#a1a1aa' }}>components/CyberPet.tsx</div>
                <div style={{ paddingLeft: 12, color: '#a1a1aa' }}>components/QuoteBubble.tsx</div>
                <div style={{ paddingLeft: 12, color: '#a1a1aa' }}>components/OvertimeBanModal.tsx</div>
                <div style={{ paddingLeft: 12, color: '#fde68a' }}>utils/cardCanvas.ts</div>
                <div style={{ paddingLeft: 12, color: '#a1a1aa' }}>App.tsx</div>
              </div>
            </div>
            <div className="vscode-code">
              <div>
                <span style={{ color: '#c084fc' }}>import</span> {'{ CyberPet }'}{' '}
                <span style={{ color: '#c084fc' }}>from</span>{' '}
                <span style={{ color: '#fcd34d' }}>'./components/CyberPet'</span>;
              </div>
              <div>
                <span style={{ color: '#c084fc' }}>const</span>{' '}
                <span style={{ color: '#7dd3fc' }}>OFF_WORK_TIME</span> ={' '}
                <span style={{ color: '#fde68a' }}>'{config.offWorkTime}'</span>;
              </div>
              <div style={{ color: '#71717a' }}>// 星辰哈基米实时监工中：到点强制保存代码跑路</div>
              <div>
                <span style={{ color: '#c084fc' }}>export function</span>{' '}
                <span style={{ color: '#6ee7b7' }}>watchCodingSession</span>() {'{'}
              </div>
              <div style={{ paddingLeft: 20 }}>
                <span style={{ color: '#c084fc' }}>if</span> (isOvertime()){' '}
                <span style={{ color: '#fb7185' }}>triggerNoOvertimeBan</span>();
              </div>
              <div style={{ paddingLeft: 20 }}>
                <span style={{ color: '#c084fc' }}>return</span>{' '}
                <span style={{ color: '#fcd34d' }}>'星光能量 +100%'</span>;
              </div>
              <div>{'}'}</div>
            </div>
          </div>
        </div>
      )}

      {/* Top Glass Header */}
      <header className="top-header">
        <div className="brand-group">
          <div className="brand-badge">
            <Sparkles size={16} />
          </div>
          <div>
            <div className="brand-title-row">
              <h1 className="brand-title">星辰哈基米 · 赛博监工调试台</h1>
              <span className="phase-pill">Web + Desktop</span>
            </div>
            <p className="brand-sub">网页实时调试动作、骚话气泡、防加班弹窗与整活封号单（同步桌面挂件配置）</p>
          </div>
        </div>

        <div className="header-controls">
          <div className="segmented-group">
            {SCENE_OPTIONS.map((item) => {
              const active = scene === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setScene(item.id)}
                  className={`seg-btn ${active ? 'active-violet' : ''}`}
                >
                  {item.icon}
                  <span className="seg-label-desktop">{item.label}</span>
                </button>
              );
            })}
          </div>

          <div className="segmented-group">
            <button
              type="button"
              onClick={() => setViewMode('stage')}
              className={`seg-btn ${viewMode === 'stage' ? 'active-gold' : ''}`}
            >
              <Monitor size={14} />
              <span>自由舞台</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('corner')}
              className={`seg-btn ${viewMode === 'corner' ? 'active-gold' : ''}`}
            >
              <LayoutPanelLeft size={14} />
              <span>角落挂件预览</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => updateConfig({ muted: !config.muted })}
            title={config.muted ? '开启音效' : '静音'}
            className="icon-btn"
          >
            {config.muted ? (
              <VolumeX size={16} color="#9ca3af" />
            ) : (
              <Volume2 size={16} color="#fde68a" />
            )}
          </button>
        </div>
      </header>

      {/* Main Interactive Playground */}
      <main ref={stageRef} className="stage-main">
        {edgeHint !== 'none' && (
          <div className={`edge-snap-glow ${edgeHint === 'left' ? 'is-left' : 'is-right'}`} />
        )}
        {escapeBanner && <div className="escape-toast">{escapeBanner}</div>}

        {viewMode === 'stage' ? (
          <div className="stage-center">
            <div className="stage-quote-anchor">
              <QuoteBubble
                quote={quote}
                onClose={() => setQuote(null)}
                onNext={triggerQuote}
              />
            </div>

            <CyberPet
              action={action}
              onActionChange={setAction}
              size={petSize}
              autoMode={autoMode}
              muted={config.muted}
              customImageUrl={customImageUrl}
              onCustomImageDrop={(url) => replaceCustomImageUrl(url)}
              position={position}
              onPositionChange={setPosition}
              draggable={true}
              containerRef={stageRef}
              dockEdge={dockEdge}
              onDockEdgeChange={setDockEdge}
              onEdgeHintChange={setEdgeHint}
              peekAlertNonce={peekAlertNonce}
            />

            <div className={`status-pill ${isLightScene ? 'is-light' : ''} ${isStageDocked ? 'is-hidden-docked' : ''}`}>
              <div className="status-info">
                <span
                  className="status-dot"
                  style={{
                    backgroundColor: countdown.isOvertime ? '#fb7185' : activeMeta.accentColor,
                    boxShadow: `0 0 10px ${countdown.isOvertime ? '#fb7185' : activeMeta.accentColor}`,
                  }}
                />
                <span style={{ fontWeight: 600 }}>
                  {dockEdge === 'left'
                    ? '左侧贴边偷看中'
                    : dockEdge === 'right'
                    ? '右侧贴边偷看中'
                    : activeMeta.badgeText}
                </span>
                <span className="status-desc">· {countdown.label}</span>
              </div>

              <div className="status-divider" />

              <button
                type="button"
                className="reset-pos-btn"
                onClick={() => {
                  setConsoleTab('radar');
                  setConsoleOpen(true);
                }}
                title="点击打开用量雷达"
              >
                <span
                  className="status-dot"
                  style={{
                    width: 7,
                    height: 7,
                    backgroundColor: getAgyHealthColor(agy.health),
                  }}
                />
                <span>
                  {agy.snapshot.status === 'connected' && agy.snapshot.lowestRemainingPercent !== null
                    ? `AGY ${agy.snapshot.lowestRemainingPercent}% · ${agy.resetDisplay.short}`
                    : 'AGY 待机中'}
                </span>
              </button>

              <div className="status-divider" />

              <label className="size-control">
                <span style={{ opacity: 0.78 }}>尺寸 {petSize}px</span>
                <input
                  type="range"
                  min={110}
                  max={240}
                  step={4}
                  value={petSize}
                  onChange={(e) => updateConfig({ petSize: Number(e.target.value) })}
                  className="star-slider"
                />
              </label>

              <div className="status-divider" />

              <button
                type="button"
                onClick={() => snapStageToEdge(dockEdge === 'left' ? 'none' : 'left')}
                className={`reset-pos-btn ${dockEdge === 'left' ? 'is-edge-active' : ''}`}
                title="贴靠左边缘预览半隐藏动画"
              >
                <PanelLeft size={12} />
                左贴边
              </button>

              <button
                type="button"
                onClick={() => snapStageToEdge(dockEdge === 'right' ? 'none' : 'right')}
                className={`reset-pos-btn ${dockEdge === 'right' ? 'is-edge-active' : ''}`}
                title="贴靠右边缘预览半隐藏动画"
              >
                <PanelRight size={12} />
                右贴边
              </button>

              {(dockEdge !== 'none' || position.x !== 0 || position.y !== 0) && (
                <button
                  type="button"
                  onClick={() => snapStageToEdge('none')}
                  className="reset-pos-btn"
                >
                  <RotateCcw size={12} />
                  复位
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="corner-stage">
            <div className={`corner-hint ${isLightScene ? 'is-light' : ''}`}>
              右下角已切换为桌面挂件真实尺寸（{petSize}px）— 点击下方「控制台」可调节尺寸、闹钟语录与封号单
            </div>

            <div className="corner-dock-anchor">
              <div style={{ marginBottom: 8 }}>
                <QuoteBubble
                  quote={quote}
                  compact={true}
                  onClose={() => setQuote(null)}
                  onNext={triggerQuote}
                />
              </div>

              <CyberPet
                action={action}
                onActionChange={setAction}
                size={petSize}
                autoMode={autoMode}
                muted={config.muted}
                customImageUrl={customImageUrl}
                onCustomImageDrop={(url) => replaceCustomImageUrl(url)}
                position={{ x: 0, y: 0 }}
                onPositionChange={() => {}}
                draggable={false}
                peekAlertNonce={peekAlertNonce}
              />

              <div
                className="corner-capsule-wrap"
                onMouseEnter={() => setCornerPopoverOpen(true)}
                onMouseLeave={() => setCornerPopoverOpen(false)}
              >
                <AgyMiniPopover
                  open={cornerPopoverOpen}
                  snapshot={agy.snapshot}
                  health={agy.health}
                  config={config}
                  nowMs={agy.nowMs}
                  refreshing={agy.refreshing}
                  onRefresh={() => {
                    void agy.refresh();
                  }}
                  onOpenRadar={() => {
                    setCornerPopoverOpen(false);
                    setConsoleTab('radar');
                    setConsoleOpen(true);
                  }}
                />
                <button
                  type="button"
                  className="corner-capsule is-clickable"
                  onClick={cycleCapsuleMode}
                  title="点击切换显示模式 · 悬停查看各模型池进度条"
                >
                  <span
                    style={{
                      width: 8,
                      height: 8,
                      borderRadius: 999,
                      backgroundColor:
                        config.capsuleMode === 'offwork'
                          ? countdown.isOvertime
                            ? '#fb7185'
                            : activeMeta.accentColor
                          : getAgyHealthColor(agy.health),
                      boxShadow: `0 0 8px ${
                        config.capsuleMode === 'offwork'
                          ? countdown.isOvertime
                            ? '#fb7185'
                            : activeMeta.accentColor
                          : getAgyHealthColor(agy.health)
                      }`,
                    }}
                  />
                  {config.capsuleMode === 'agy' ? (
                    <>
                      <span>
                        {agy.snapshot.status === 'connected' &&
                        agy.snapshot.lowestRemainingPercent !== null
                          ? `AGY ${agy.snapshot.lowestRemainingPercent}%`
                          : 'AGY 待机中'}
                      </span>
                      <span style={{ opacity: 0.4 }}>|</span>
                      <span style={{ fontFamily: 'ui-monospace, monospace', color: '#fde68a' }}>
                        {agy.snapshot.status === 'connected'
                          ? `${agy.resetDisplay.short} 重置`
                          : '未连接'}
                      </span>
                    </>
                  ) : config.capsuleMode === 'both' ? (
                    <>
                      <span>
                        {agy.snapshot.status === 'connected' &&
                        agy.snapshot.lowestRemainingPercent !== null
                          ? `AGY ${agy.snapshot.lowestRemainingPercent}% · ${agy.resetDisplay.short}`
                          : 'AGY 待机中'}
                      </span>
                      <span style={{ opacity: 0.4 }}>|</span>
                      <span style={{ fontFamily: 'ui-monospace, monospace', color: '#fde68a' }}>
                        下班 {countdown.shortFormatted}
                      </span>
                    </>
                  ) : (
                    <>
                      <span>{activeMeta.zhLabel}</span>
                      <span style={{ opacity: 0.4 }}>|</span>
                      <span style={{ fontFamily: 'ui-monospace, monospace', color: '#fde68a' }}>
                        {countdown.label}
                      </span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Bottom Floating Action & Feature Dock */}
      <footer className={`bottom-footer ${isStageDocked ? 'is-hidden-docked' : ''}`}>
        <div className="action-dock">
          <div className="action-list">
            {PET_ACTIONS.map((item) => {
              const active = action === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectAction(item.id)}
                  className={`action-btn ${active ? 'is-active' : ''}`}
                >
                  <span style={{ display: 'flex', color: active ? '#ffd580' : item.accentColor }}>
                    {ACTION_ICONS[item.id]}
                  </span>
                  <span>{item.zhLabel}</span>
                </button>
              );
            })}
          </div>

          <div className="utility-list">
            <button type="button" onClick={triggerQuote} className="util-btn is-quote-btn">
              <MessageSquareQuote size={14} color="#ffd580" />
              冒个泡
            </button>

            <button
              type="button"
              onClick={() => {
                setConsoleTab('radar');
                setConsoleOpen(true);
              }}
              className="util-btn"
            >
              <Radar size={14} color="#34d399" />
              用量雷达
            </button>

            <button
              type="button"
              onClick={() => setConsoleOpen(true)}
              className="util-btn is-workshop-btn"
            >
              <Settings2 size={14} color="#c4b5fd" />
              控制台
            </button>

            <button
              type="button"
              onClick={() => setAutoMode((v) => !v)}
              className={`util-btn ${autoMode ? 'auto-on' : 'auto-off'}`}
            >
              <span
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: 999,
                  backgroundColor: autoMode ? '#34d399' : '#71717a',
                  boxShadow: autoMode ? '0 0 8px #34d399' : 'none',
                }}
              />
              自动灵动
            </button>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleUploadChange}
              style={{ display: 'none' }}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="util-btn"
            >
              <ImagePlus size={14} color="#fde68a" />
              换图
            </button>

            {customImageUrl && (
              <button
                type="button"
                onClick={handleResetCustomImage}
                className="util-btn reset-img"
              >
                <RotateCcw size={14} />
                恢复
              </button>
            )}
          </div>
        </div>

        <p className={`footer-tip ${isLightScene ? 'is-light' : ''}`}>
          单击戳一戳 · 连点 3 次炸毛 · 双击摸摸头 · 拖到左/右边缘半隐藏偷看 · 拖出即恢复 · 支持「启动星辰哈基米桌宠.bat」一键常驻 Windows 桌面
        </p>
      </footer>

      {/* Modals for Web Debug Mode */}
      <OvertimeBanModal
        open={alarmOpen}
        styleMode={alarmStyleMode}
        offWorkTime={config.offWorkTime}
        escapeStreak={config.escapeStreak}
        quotaAlert={quotaAlert}
        onOpenLeaveCard={
          alarmStyleMode === 'quota-exhausted'
            ? () => {
                setAlarmOpen(false);
                handleGenerateQuotaLeaveCard();
              }
            : undefined
        }
        onEscape={() => {
          clearSnooze();
          setAlarmOpen(false);
          if (alarmStyleMode === 'quota-exhausted') {
            setAction('wink');
            playPetSfx('pet', config.muted);
            showEscapeBanner('💧 已收到！快去接杯温水休息一会儿吧');
            return;
          }
          setAction('wink');
          playPetSfx('pet', config.muted);
          const nextStreak = config.escapeStreak + 1;
          updateConfig((prev) => ({ ...prev, escapeStreak: prev.escapeStreak + 1 }));
          showEscapeBanner(`✨ 跑路成功！已累计准点下班 ${nextStreak} 次`);
          triggerQuote();
        }}
        onSnooze={() => {
          setAlarmOpen(false);
          setAction('ban');
          if (alarmStyleMode === 'quota-exhausted') {
            showEscapeBanner('⏰ 已设置 30 分钟后再次提醒休息');
            return;
          }
          scheduleSnooze(5);
          showEscapeBanner('⏰ 已宽限 5 分钟，倒计时结束后邪恶哈基米将继续封禁');
        }}
        onClose={() => setAlarmOpen(false)}
      />

      {consoleOpen && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="desktop-panel-shell is-web-modal">
            <div className="desktop-panel-titlebar">
              <div className="desktop-panel-brand">
                <Sparkles size={15} color="#ffd580" />
                <span>星辰哈基米 · 控制台</span>
              </div>

              <div className="desktop-panel-tabs">
                <button
                  type="button"
                  className={`seg-btn ${consoleTab === 'radar' ? 'active-cyan' : ''}`}
                  onClick={() => setConsoleTab('radar')}
                >
                  <Radar size={13} />
                  <span>用量雷达</span>
                </button>
                <button
                  type="button"
                  className={`seg-btn ${consoleTab === 'workshop' ? 'active-gold' : ''}`}
                  onClick={() => setConsoleTab('workshop')}
                >
                  <Stamp size={13} />
                  <span>整活工坊</span>
                </button>
                <button
                  type="button"
                  className={`seg-btn ${consoleTab === 'settings' ? 'active-violet' : ''}`}
                  onClick={() => setConsoleTab('settings')}
                >
                  <Settings2 size={13} />
                  <span>闹钟与语录</span>
                </button>
                <button
                  type="button"
                  className="panel-close-btn"
                  onClick={() => setConsoleOpen(false)}
                  title="关闭控制台"
                >
                  <X size={15} />
                </button>
              </div>
            </div>

            <div className="desktop-panel-body">
              {consoleTab === 'radar' ? (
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
                  onTestQuotaAlarm={() => openAlarm('quota-exhausted', buildCurrentQuotaAlert())}
                />
              ) : consoleTab === 'workshop' ? (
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
                    triggerQuote();
                  }}
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function App() {
  const params = new URLSearchParams(window.location.search);
  const mode = params.get('mode');

  if (mode === 'desktop-pet') {
    return <DesktopPetView />;
  }
  if (mode === 'desktop-panel') {
    const rawTab = params.get('tab');
    const tab: PanelTab =
      rawTab === 'settings' || rawTab === 'radar' ? rawTab : 'workshop';
    return <DesktopPanelWindow initialTab={tab} />;
  }
  if (mode === 'desktop-game') {
    return <DesktopGameWindow />;
  }
  if (mode === 'desktop-alarm') {
    const styleParam = params.get('style');
    const style: AlarmModalMode | undefined =
      styleParam === 'claude-ban' ||
      styleParam === 'no-overtime' ||
      styleParam === 'quota-exhausted'
        ? styleParam
        : undefined;
    return <DesktopAlarmWindow initialStyle={style} />;
  }

  return <WebDebugApp />;
}

export default App;
