import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Flame, MessageSquareQuote, Radar, Settings2 } from 'lucide-react';
import {
  makeAgyCriticalQuote,
  makeAgyWarningQuote,
  pickRandomQuote,
} from '../data/quotes';
import { getAgyHealthColor, useAgyUsage } from '../hooks/useAgyUsage';
import { resolveAlarmStyle, useOvertimeAlarm } from '../hooks/useOvertimeAlarm';
import { useSupervisorStore } from '../hooks/useSupervisorStore';
import { PET_ACTION_MAP, type DockEdge, type PetAction } from '../types/pet';
import type {
  AgyHealthLevel,
  CapsuleDisplayMode,
  QuoteItem,
} from '../types/supervisor';
import { playPetSfx } from '../utils/sfx';
import { AgyMiniPopover } from './AgyMiniPopover';
import { CyberPet } from './CyberPet';
import { QuoteBubble } from './QuoteBubble';

const CAPSULE_MODE_ORDER: CapsuleDisplayMode[] = ['both', 'agy', 'offwork'];

export const DesktopPetView: React.FC = () => {
  const { config, updateConfig } = useSupervisorStore();
  const [action, setAction] = useState<PetAction>('idle');
  const [quote, setQuote] = useState<QuoteItem | null>(null);
  const [isDraggingWindow, setIsDraggingWindow] = useState(false);
  const [showHoverBar, setShowHoverBar] = useState(false);
  const [showQuotaPopover, setShowQuotaPopover] = useState(false);
  const [dockEdge, setDockEdge] = useState<DockEdge>('none');
  const [edgeHint, setEdgeHint] = useState<DockEdge>('none');
  const [peekAlertNonce, setPeekAlertNonce] = useState(0);

  const hoverCountRef = useRef(0);
  const popoverHideTimerRef = useRef<number | null>(null);
  const quoteHideTimerRef = useRef<number | null>(null);
  const prevHealthRef = useRef<AgyHealthLevel>('offline');
  const warnedResetKeyRef = useRef<string>('');
  const criticalResetKeyRef = useRef<string>('');
  const quotaSnoozeUntilRef = useRef<number>(0);
  const autoBannedByQuotaRef = useRef<boolean>(false);
  const hasShownWelcomeRef = useRef(false);

  // Transparent background for frameless Electron window (both html & body)
  useEffect(() => {
    document.documentElement.classList.add('is-transparent-window');
    document.body.classList.add('is-transparent-window');
    return () => {
      document.documentElement.classList.remove('is-transparent-window');
      document.body.classList.remove('is-transparent-window');
    };
  }, []);

  const syncMousePassThrough = useCallback((dragging: boolean) => {
    const shouldCapture = dragging || hoverCountRef.current > 0;
    window.desktopPet?.setIgnoreMouseEvents(!shouldCapture);
  }, []);

  const handleZoneEnter = useCallback(() => {
    hoverCountRef.current += 1;
    setShowHoverBar(true);
    syncMousePassThrough(isDraggingWindow);
  }, [isDraggingWindow, syncMousePassThrough]);

  const handleZoneLeave = useCallback(() => {
    hoverCountRef.current = Math.max(0, hoverCountRef.current - 1);
    if (hoverCountRef.current === 0) {
      setShowHoverBar(false);
      setShowQuotaPopover(false);
    }
    syncMousePassThrough(isDraggingWindow);
  }, [isDraggingWindow, syncMousePassThrough]);

  const openPopover = useCallback(() => {
    if (popoverHideTimerRef.current) {
      window.clearTimeout(popoverHideTimerRef.current);
      popoverHideTimerRef.current = null;
    }
    setShowQuotaPopover(true);
  }, []);

  const scheduleClosePopover = useCallback(() => {
    if (popoverHideTimerRef.current) window.clearTimeout(popoverHideTimerRef.current);
    popoverHideTimerRef.current = window.setTimeout(() => {
      setShowQuotaPopover(false);
    }, 170);
  }, []);

  const showBubbleQuote = useCallback((nextQuote: QuoteItem, durationMs = 9500) => {
    setQuote(nextQuote);
    if (quoteHideTimerRef.current) window.clearTimeout(quoteHideTimerRef.current);
    quoteHideTimerRef.current = window.setTimeout(() => {
      setQuote(null);
    }, durationMs);
  }, []);

  const showRandomQuote = useCallback(() => {
    setQuote((prev) => {
      const picked = pickRandomQuote(config.enabledQuoteCategories, config.customQuotes, prev?.text);
      return picked;
    });
    if (quoteHideTimerRef.current) window.clearTimeout(quoteHideTimerRef.current);
    quoteHideTimerRef.current = window.setTimeout(() => {
      setQuote(null);
    }, 9500);
  }, [config.customQuotes, config.enabledQuoteCategories]);

  const showRandomQuoteRef = useRef(showRandomQuote);
  useEffect(() => {
    showRandomQuoteRef.current = showRandomQuote;
  }, [showRandomQuote]);

  // Initial welcome quote on launch
  useEffect(() => {
    if (!hasShownWelcomeRef.current) {
      hasShownWelcomeRef.current = true;
      const t = window.setTimeout(() => {
        showRandomQuoteRef.current();
      }, 800);
      return () => {
        window.clearTimeout(t);
      };
    }
    return undefined;
  }, []);

  useEffect(() => {
    return () => {
      if (quoteHideTimerRef.current) window.clearTimeout(quoteHideTimerRef.current);
      if (popoverHideTimerRef.current) window.clearTimeout(popoverHideTimerRef.current);
    };
  }, []);

  // Periodic quote loop
  useEffect(() => {
    if (config.quoteIntervalSec <= 0) return;
    const timer = window.setInterval(() => {
      showRandomQuote();
    }, config.quoteIntervalSec * 1000);
    return () => window.clearInterval(timer);
  }, [config.quoteIntervalSec, showRandomQuote]);

  const handleOpenAlarm = useCallback(
    (style?: 'claude-ban' | 'no-overtime') => {
      const resolved = style ?? resolveAlarmStyle(config.alarmStyle);
      setAction('ban');
      playPetSfx('ban', config.muted);
      window.desktopPet?.openAlarm(resolved);
    },
    [config.alarmStyle, config.muted]
  );

  const { countdown, scheduleSnooze, clearSnooze } = useOvertimeAlarm({
    config,
    onTriggerAlarm: handleOpenAlarm,
    onMarkTriggeredToday: (dateStr) => updateConfig({ lastTriggeredDate: dateStr }),
  });

  const { snapshot, health, primaryPool, resetDisplay, nowMs, refreshing, refresh } =
    useAgyUsage(config);

  // Automatic expression & alert linkage based on AGY quota health
  useEffect(() => {
    const prev = prevHealthRef.current;
    prevHealthRef.current = health;

    if (health === 'healthy') {
      warnedResetKeyRef.current = '';
      criticalResetKeyRef.current = '';
      if (autoBannedByQuotaRef.current) {
        autoBannedByQuotaRef.current = false;
        setAction((curr) => (curr === 'ban' ? 'idle' : curr));
      }
      return;
    }

    if (!config.agyAutoAlertEnabled || !primaryPool) return;

    const resetKey = `${primaryPool.key}:${primaryPool.resetTimeIso || 'none'}`;

    if (health === 'warning' && prev !== 'warning' && warnedResetKeyRef.current !== resetKey) {
      warnedResetKeyRef.current = resetKey;
      showBubbleQuote(
        makeAgyWarningQuote(primaryPool.name, primaryPool.remainingPercent, resetDisplay.short),
        12500
      );
      setPeekAlertNonce((n) => n + 1);
      playPetSfx('poke', config.muted);
      return;
    }

    if (health === 'critical' && criticalResetKeyRef.current !== resetKey) {
      if (Date.now() < quotaSnoozeUntilRef.current) {
        autoBannedByQuotaRef.current = true;
        setAction('ban');
        return;
      }
      criticalResetKeyRef.current = resetKey;
      autoBannedByQuotaRef.current = true;
      setAction('ban');
      playPetSfx('ban', config.muted);
      showBubbleQuote(
        makeAgyCriticalQuote(primaryPool.name, primaryPool.remainingPercent, resetDisplay.short),
        13000
      );
      window.desktopPet?.openAlarm('quota-exhausted', {
        poolName: primaryPool.name,
        remainingPercent: primaryPool.remainingPercent,
        resetTimeIso: primaryPool.resetTimeIso,
      });
    }
  }, [
    config.agyAutoAlertEnabled,
    config.muted,
    health,
    primaryPool,
    resetDisplay.short,
    showBubbleQuote,
  ]);

  // Sync petSize changes to Electron window bounds
  useEffect(() => {
    window.desktopPet?.setPetSize?.(config.petSize);
  }, [config.petSize]);

  // Fetch initial dock edge once on mount
  useEffect(() => {
    let mounted = true;
    window.desktopPet?.getDockEdge?.().then((edge) => {
      if (mounted && (edge === 'left' || edge === 'right' || edge === 'none')) {
        setDockEdge(edge);
      }
    });
    return () => {
      mounted = false;
    };
  }, []);

  // Listen for IPC events from Tray / Alarm / Panel windows
  useEffect(() => {
    return window.desktopPet?.onSync((event, payload) => {
      if (event === 'set-action' && typeof payload === 'string') {
        autoBannedByQuotaRef.current = false;
        setAction(payload as PetAction);
      } else if (
        event === 'set-dock-edge' &&
        (payload === 'left' || payload === 'right' || payload === 'none')
      ) {
        setDockEdge(payload);
      } else if (
        event === 'set-edge-hint' &&
        (payload === 'left' || payload === 'right' || payload === 'none')
      ) {
        setEdgeHint(payload);
      } else if (event === 'trigger-quote') {
        showRandomQuote();
      } else if (event === 'snooze-alarm') {
        setAction('ban');
        scheduleSnooze(5);
      } else if (event === 'escape-alarm') {
        clearSnooze();
        setAction('wink');
        playPetSfx('pet', config.muted);
        showRandomQuote();
      } else if (event === 'quota-snooze') {
        quotaSnoozeUntilRef.current = Date.now() + 30 * 60 * 1000;
        criticalResetKeyRef.current = '';
        setAction('ban');
      } else if (event === 'quota-ack') {
        autoBannedByQuotaRef.current = false;
        setAction('wink');
        playPetSfx('pet', config.muted);
      }
    });
  }, [clearSnooze, config.muted, scheduleSnooze, showRandomQuote]);

  const handleWindowDrag = useCallback((phase: 'start' | 'move' | 'end') => {
    if (!window.desktopPet) return;
    if (phase === 'start') {
      setDockEdge('none');
      setEdgeHint('none');
      setShowQuotaPopover(false);
      window.desktopPet.dragStart();
    } else if (phase === 'move') {
      window.desktopPet.dragMove();
    } else if (phase === 'end') {
      setEdgeHint('none');
      window.desktopPet.dragEnd();
    }
  }, []);

  const cycleCapsuleMode = useCallback(() => {
    const idx = CAPSULE_MODE_ORDER.indexOf(config.capsuleMode);
    const next = CAPSULE_MODE_ORDER[(idx + 1) % CAPSULE_MODE_ORDER.length];
    updateConfig({ capsuleMode: next });
  }, [config.capsuleMode, updateConfig]);

  const meta = PET_ACTION_MAP[action];
  const isDocked = !isDraggingWindow && dockEdge !== 'none';

  const agyDotColor = getAgyHealthColor(health);
  const useAgyIndicator = config.capsuleMode !== 'offwork';
  const dotColor = useAgyIndicator
    ? agyDotColor
    : countdown.isOvertime
    ? '#fb7185'
    : meta.accentColor;

  const isConnected = snapshot.status === 'connected' && snapshot.lowestRemainingPercent !== null;
  const agyCompactText = isConnected
    ? `AGY ${snapshot.lowestRemainingPercent}% · ${resetDisplay.short}`
    : 'AGY 待机中';

  const capsuleStatusClass =
    config.capsuleMode === 'offwork'
      ? countdown.isOvertime
        ? 'is-overtime'
        : ''
      : health === 'critical' || (config.capsuleMode === 'both' && countdown.isOvertime)
      ? 'is-overtime'
      : health === 'warning'
      ? 'is-agy-warn'
      : health === 'offline'
      ? 'is-agy-offline'
      : '';

  return (
    <div
      className={`desktop-pet-root ${isDocked ? `is-docked is-docked-${dockEdge}` : ''}`}
    >
      {edgeHint !== 'none' && (
        <div className={`edge-snap-glow ${edgeHint === 'left' ? 'is-left' : 'is-right'}`} />
      )}

      {/* Top Quote Bubble Zone */}
      <div className="desktop-quote-slot">
        <QuoteBubble
          quote={quote}
          compact={true}
          onClose={() => setQuote(null)}
          onNext={showRandomQuote}
          onInteractiveEnter={handleZoneEnter}
          onInteractiveLeave={handleZoneLeave}
        />
      </div>

      {/* Interactive Pet Zone */}
      <div
        className="desktop-pet-slot"
        onMouseEnter={handleZoneEnter}
        onMouseLeave={handleZoneLeave}
      >
        <CyberPet
          action={action}
          onActionChange={setAction}
          size={config.petSize}
          autoMode={true}
          muted={config.muted}
          customImageUrl={null}
          position={{ x: 0, y: 0 }}
          onPositionChange={() => {}}
          draggable={false}
          onWindowDrag={(phase) => handleWindowDrag(phase)}
          onDragActiveChange={(dragging) => {
            setIsDraggingWindow(dragging);
            syncMousePassThrough(dragging);
          }}
          dockEdge={dockEdge}
          onDockEdgeChange={setDockEdge}
          onEdgeHintChange={setEdgeHint}
          peekAlertNonce={peekAlertNonce}
        />
      </div>

      {/* Bottom Slim Capsule + Hover Micro-Toolbar + Quota Popover */}
      <div
        className={`desktop-bottom-slot ${isDocked ? 'is-dock-hidden' : ''}`}
        onMouseEnter={isDocked ? undefined : handleZoneEnter}
        onMouseLeave={
          isDocked
            ? undefined
            : () => {
                scheduleClosePopover();
                handleZoneLeave();
              }
        }
      >
        <AgyMiniPopover
          open={!isDocked && showQuotaPopover}
          snapshot={snapshot}
          health={health}
          config={config}
          nowMs={nowMs}
          refreshing={refreshing}
          onRefresh={() => {
            void refresh();
          }}
          onOpenRadar={() => {
            setShowQuotaPopover(false);
            window.desktopPet?.openPanel('radar');
          }}
          onMouseEnter={openPopover}
          onMouseLeave={scheduleClosePopover}
        />

        <div
          className={`desktop-hover-tools ${
            !isDocked && showHoverBar && !showQuotaPopover ? 'is-visible' : ''
          }`}
        >
          <button
            type="button"
            className="desk-tool-btn"
            onClick={showRandomQuote}
            title="冒一句骚话"
          >
            <MessageSquareQuote size={13} />
          </button>
          <button
            type="button"
            className="desk-tool-btn"
            onClick={() => window.desktopPet?.openPanel('radar')}
            title="用量雷达"
          >
            <Radar size={13} />
          </button>
          <button
            type="button"
            className="desk-tool-btn"
            onClick={() => window.desktopPet?.openPanel('settings')}
            title="控制台"
          >
            <Settings2 size={13} />
          </button>
          <button
            type="button"
            className="desk-tool-btn"
            onClick={() => window.desktopPet?.openGame()}
            title="赛博炼蛊"
          >
            <Flame size={13} />
          </button>
        </div>

        <button
          type="button"
          className={`desktop-capsule is-clickable ${capsuleStatusClass}`}
          onClick={cycleCapsuleMode}
          onMouseEnter={openPopover}
          onMouseLeave={scheduleClosePopover}
          title="点击切换显示模式（并排 / AGY 额度 / 下班倒计时）· 悬停查看各模型池明细"
        >
          <span
            className="status-dot"
            style={{
              width: 8,
              height: 8,
              backgroundColor: dotColor,
              boxShadow: `0 0 8px ${dotColor}`,
            }}
          />

          {config.capsuleMode === 'agy' ? (
            <>
              <span className="capsule-agy-text">
                {isConnected ? `AGY ${snapshot.lowestRemainingPercent}%` : 'AGY 未运行'}
              </span>
              <span style={{ opacity: 0.35 }}>|</span>
              <span className="capsule-timer">
                {isConnected ? `${resetDisplay.short} 重置` : '待机中'}
              </span>
            </>
          ) : config.capsuleMode === 'both' ? (
            <>
              <span className="capsule-agy-text">{agyCompactText}</span>
              <span style={{ opacity: 0.35 }}>|</span>
              <span className="capsule-timer">
                {countdown.isOvertime
                  ? `超时 ${countdown.shortFormatted}`
                  : `下班 ${countdown.shortFormatted}`}
              </span>
            </>
          ) : (
            <>
              <span>{isDocked ? '贴边偷看' : meta.zhLabel}</span>
              <span style={{ opacity: 0.35 }}>|</span>
              <span className="capsule-timer">{countdown.label}</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
};
