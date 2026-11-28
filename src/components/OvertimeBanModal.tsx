import React, { useEffect, useState } from 'react';
import { AlertOctagon, Coffee, ShieldBan, Sparkles, Stamp, X } from 'lucide-react';
import { formatResetDuration } from '../hooks/useAgyUsage';
import type { AlarmModalMode, QuotaAlertPayload } from '../types/supervisor';

interface OvertimeBanModalProps {
  open: boolean;
  styleMode: AlarmModalMode;
  offWorkTime: string;
  escapeStreak: number;
  quotaAlert?: QuotaAlertPayload | null;
  onOpenLeaveCard?: () => void;
  onEscape: () => void;
  onSnooze: () => void;
  onClose: () => void;
}

const DODGE_OFFSETS = [
  { x: 0, y: 0 },
  { x: 56, y: -14 },
  { x: -64, y: 12 },
];

const RETORT_LINES = [
  '再写 5 分钟',
  '还写？已向邪恶哈基米举报！(1/2)',
  '真倔啊，最后宽限 5 分钟！(点我确认)',
];

export const OvertimeBanModal: React.FC<OvertimeBanModalProps> = ({
  open,
  styleMode,
  offWorkTime,
  escapeStreak,
  quotaAlert = null,
  onOpenLeaveCard,
  onEscape,
  onSnooze,
  onClose,
}) => {
  const [stubbornCount, setStubbornCount] = useState(0);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const isQuotaExhausted = styleMode === 'quota-exhausted';

  useEffect(() => {
    if (!open || !isQuotaExhausted) return;
    setNowMs(Date.now());
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, [open, isQuotaExhausted]);

  if (!open) return null;

  const isClaudeBan = styleMode === 'claude-ban';
  const offset = DODGE_OFFSETS[Math.min(stubbornCount, DODGE_OFFSETS.length - 1)];
  const snoozeText = RETORT_LINES[Math.min(stubbornCount, RETORT_LINES.length - 1)];
  const reset = formatResetDuration(quotaAlert?.resetTimeIso, nowMs);
  const poolName = quotaAlert?.poolName || '主力模型池';
  const remainingPercent =
    typeof quotaAlert?.remainingPercent === 'number' ? quotaAlert.remainingPercent : 0;

  const handleStubbornClick = () => {
    if (isQuotaExhausted) {
      onSnooze();
      return;
    }
    if (stubbornCount < 2) {
      setStubbornCount((c) => c + 1);
      return;
    }
    setStubbornCount(0);
    onSnooze();
  };

  const handleEscapeClick = () => {
    setStubbornCount(0);
    onEscape();
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true">
      <div
        className={`alarm-card ${
          isQuotaExhausted ? 'is-quota' : isClaudeBan ? 'is-claude' : 'is-decree'
        }`}
      >
        <div className="alarm-hazard-bar" />

        <button
          type="button"
          className="alarm-close-btn"
          onClick={() => {
            setStubbornCount(0);
            onClose();
          }}
          title="关闭"
        >
          <X size={16} />
        </button>

        <div className="alarm-content">
          <div className="alarm-hero-row">
            <div className="alarm-sprite-wrap">
              <img src="./sprites/ban.png" alt="星辰哈基米禁止加班" className="alarm-sprite" />
              <div className="alarm-stamp-badge">
                {isQuotaExhausted ? '额度清零' : isClaudeBan ? '永久封禁' : '禁止加班'}
              </div>
            </div>

            <div className="alarm-head-text">
              <div className="alarm-code-pill">
                {isQuotaExhausted || isClaudeBan ? (
                  <ShieldBan size={13} />
                ) : (
                  <AlertOctagon size={13} />
                )}
                <span>
                  {isQuotaExhausted
                    ? 'ERR_AGY_QUOTA_0 · 额度耗尽裁决窗'
                    : isClaudeBan
                    ? 'ERR_OVERTIME_403 · 邪恶哈基米裁决'
                    : `下班闹钟 ${offWorkTime} · 强制跑路令`}
                </span>
              </div>

              <h2 className="alarm-title">
                {isQuotaExhausted
                  ? '⛔ Antigravity 额度已见底 · 强制去接杯水！'
                  : isClaudeBan
                  ? '邪恶哈基米已将你的工作区永久封禁'
                  : '⛔ 禁止加班 · 立即保存代码跑路！'}
              </h2>

              <p className="alarm-desc">
                {isQuotaExhausted
                  ? `检测到 ${poolName} 剩余油量仅 ${remainingPercent}%。别硬撑了，趁着配额冷却期赶紧起身走两步、喝口水摸会儿鱼！`
                  : isClaudeBan
                  ? `检测到已到达设定下班点（${offWorkTime}），继续敲代码将触发星辰哈基米拔电源协议。请立刻 Ctrl+S 并合上电脑！`
                  : `神仙也救不了加班的打工人！下班点 ${offWorkTime} 已到，请即刻提桶跑路，当前已累计准点跑路 ${escapeStreak} 次。`}
              </p>
            </div>
          </div>

          {isQuotaExhausted ? (
            <div className="alarm-quota-countdown">
              <div>
                <div className="alarm-quota-label">距 {poolName} 配额重置还剩</div>
                <div className="alarm-quota-sub">
                  {reset.secondsLeft !== null ? `预计 ${reset.short} 后满血复活` : '等待服务端下发重置时间'}
                </div>
              </div>
              <div className="alarm-quota-clock">{reset.clock}</div>
            </div>
          ) : (
            <div className="alarm-meta-box">
              <span>执行监工：星辰哈基米 / 邪恶哈基米</span>
              <span>惩罚等级：强制关机 & 没收咖啡</span>
            </div>
          )}

          <div className="alarm-actions">
            <button type="button" className="alarm-escape-btn" onClick={handleEscapeClick}>
              {isQuotaExhausted ? <Coffee size={16} /> : <Sparkles size={16} />}
              <span>{isQuotaExhausted ? '遵命，去接杯水休息' : '遵命，马上保存跑路'}</span>
            </button>

            {isQuotaExhausted && onOpenLeaveCard && (
              <button type="button" className="alarm-leave-btn" onClick={onOpenLeaveCard}>
                <Stamp size={15} />
                <span>生成强制休假单</span>
              </button>
            )}

            <button
              type="button"
              className="alarm-snooze-btn"
              onClick={handleStubbornClick}
              style={
                isQuotaExhausted
                  ? undefined
                  : {
                      transform: `translate(${offset.x}px, ${offset.y}px)`,
                      transition: 'transform 0.22s cubic-bezier(0.22, 1.3, 0.36, 1)',
                    }
              }
            >
              {isQuotaExhausted ? '30 分钟后再提醒' : snoozeText}
            </button>
          </div>
        </div>

        <div className="alarm-hazard-bar" />
      </div>
    </div>
  );
};
