import React from 'react';
import { Radar, RefreshCw } from 'lucide-react';
import {
  formatResetDuration,
  getAgyHealthColor,
  getPoolBarColor,
} from '../hooks/useAgyUsage';
import type {
  AgyHealthLevel,
  AgyUsageSnapshot,
  SupervisorConfig,
} from '../types/supervisor';

interface AgyMiniPopoverProps {
  open: boolean;
  snapshot: AgyUsageSnapshot;
  health: AgyHealthLevel;
  config: SupervisorConfig;
  nowMs: number;
  refreshing: boolean;
  onRefresh: () => void;
  onOpenRadar: () => void;
  onMouseEnter?: () => void;
  onMouseLeave?: () => void;
}

export const AgyMiniPopover: React.FC<AgyMiniPopoverProps> = ({
  open,
  snapshot,
  health,
  config,
  nowMs,
  refreshing,
  onRefresh,
  onOpenRadar,
  onMouseEnter,
  onMouseLeave,
}) => {
  if (!open) return null;

  const healthColor = getAgyHealthColor(health);
  const fetchedTime = new Date(snapshot.fetchedAt).toTimeString().slice(0, 8);
  const statusText =
    health === 'offline'
      ? '待机中'
      : health === 'critical'
      ? '额度见底'
      : health === 'warning'
      ? '低额度预警'
      : '油量充沛';

  return (
    <div
      className="agy-mini-popover"
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      role="region"
      aria-label="Antigravity 模型配额详情"
    >
      <div className="agy-mini-header">
        <div className="agy-mini-title">
          <span
            className="status-dot"
            style={{
              width: 7,
              height: 7,
              backgroundColor: healthColor,
              boxShadow: `0 0 8px ${healthColor}`,
            }}
          />
          <span>AGY 配额监控</span>
          <span className="agy-mini-badge" style={{ color: healthColor }}>
            {statusText}
          </span>
        </div>

        <div className="agy-mini-actions">
          <button
            type="button"
            className="agy-mini-icon-btn"
            onClick={(e) => {
              e.stopPropagation();
              onRefresh();
            }}
            title="立即刷新"
          >
            <RefreshCw size={11} className={refreshing ? 'is-spinning' : ''} />
          </button>
          <button
            type="button"
            className="agy-mini-icon-btn"
            onClick={(e) => {
              e.stopPropagation();
              onOpenRadar();
            }}
            title="打开用量雷达"
          >
            <Radar size={11} />
          </button>
        </div>
      </div>

      {snapshot.status === 'connected' && snapshot.pools.length > 0 ? (
        <div className="agy-mini-list">
          {snapshot.pools.map((pool) => {
            const barColor = getPoolBarColor(
              pool.remainingPercent,
              config.agyWarningThreshold,
              config.agyCriticalThreshold,
              pool.color
            );
            const reset = formatResetDuration(pool.resetTimeIso, nowMs);
            return (
              <div key={pool.key} className="agy-pool-row">
                <div className="agy-pool-top">
                  <span className="agy-pool-name">{pool.name}</span>
                  <div className="agy-pool-meta">
                    <span className="agy-pool-reset">
                      {pool.disabled
                        ? '已锁定'
                        : reset.secondsLeft !== null
                        ? `${reset.short} 重置`
                        : pool.remainingPercent === 100
                        ? '满血'
                        : '待定'}
                    </span>
                    <strong className="agy-pool-pct" style={{ color: barColor }}>
                      {pool.remainingPercent}%
                    </strong>
                  </div>
                </div>
                <div className="agy-bar-track">
                  <div
                    className="agy-bar-fill"
                    style={{
                      width: `${Math.max(2, pool.remainingPercent)}%`,
                      background: `linear-gradient(90deg, ${barColor}bb, ${barColor})`,
                      boxShadow: `0 0 8px ${barColor}55`,
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="agy-mini-empty">
          <div>{snapshot.statusMessage || 'AGY 未运行 / 待机中'}</div>
          <div className="agy-mini-empty-sub">
            {snapshot.diagnostic || '启动 Antigravity 后自动本地只读同步'}
          </div>
        </div>
      )}

      <div className="agy-mini-footer">
        <span>点击胶囊切换显示模式</span>
        <span>{fetchedTime}</span>
      </div>
    </div>
  );
};
