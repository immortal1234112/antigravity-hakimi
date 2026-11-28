import React from 'react';
import {
  Activity,
  AlertTriangle,
  Coffee,
  Link2,
  Radar,
  RefreshCw,
  ShieldCheck,
  Stamp,
} from 'lucide-react';
import { useAgyLifecycle } from '../hooks/useAgyLifecycle';
import {
  formatResetDuration,
  getAgyHealthColor,
  getPoolBarColor,
  type DemoAgyMode,
} from '../hooks/useAgyUsage';
import type {
  AgyHealthLevel,
  AgyUsageSnapshot,
  CapsuleDisplayMode,
  SupervisorConfig,
} from '../types/supervisor';

interface UsageRadarPanelProps {
  snapshot: AgyUsageSnapshot;
  health: AgyHealthLevel;
  config: SupervisorConfig;
  nowMs: number;
  refreshing: boolean;
  isDesktop: boolean;
  demoMode: DemoAgyMode;
  onSetDemoMode: (mode: DemoAgyMode) => void;
  onRefresh: () => void;
  onUpdateConfig: (
    updater: Partial<SupervisorConfig> | ((prev: SupervisorConfig) => SupervisorConfig)
  ) => void;
  onGenerateQuotaLeaveCard: () => void;
  onTestQuotaAlarm: () => void;
}

const CAPSULE_MODES: { id: CapsuleDisplayMode; label: string }[] = [
  { id: 'both', label: '并排显示' },
  { id: 'agy', label: '仅 AGY 额度' },
  { id: 'offwork', label: '仅下班倒计时' },
];

const POLL_OPTIONS = [
  { value: 30, label: '每 30 秒' },
  { value: 45, label: '每 45 秒（推荐）' },
  { value: 60, label: '每 60 秒' },
  { value: 90, label: '每 90 秒' },
];

const DEMO_OPTIONS: { id: DemoAgyMode; label: string }[] = [
  { id: 'healthy', label: '健康 78%' },
  { id: 'warning', label: '预警 22%' },
  { id: 'critical', label: '见底 0%' },
  { id: 'offline', label: '未运行' },
];

const RING_RADIUS = 30;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

export const UsageRadarPanel: React.FC<UsageRadarPanelProps> = ({
  snapshot,
  health,
  config,
  nowMs,
  refreshing,
  isDesktop,
  demoMode,
  onSetDemoMode,
  onRefresh,
  onUpdateConfig,
  onGenerateQuotaLeaveCard,
  onTestQuotaAlarm,
}) => {
  const lifecycle = useAgyLifecycle();
  const healthColor = getAgyHealthColor(health);
  const fetchedTime = new Date(snapshot.fetchedAt).toTimeString().slice(0, 8);
  const healthLabel =
    health === 'offline'
      ? 'AGY 未运行 / 待机中'
      : health === 'critical'
      ? '额度见底 · 建议停手喝水'
      : health === 'warning'
      ? '黄灯预警 · 建议切 Flash 省油'
      : '绿灯健康 · 火力全开中';

  return (
    <div className="radar-panel">
      <div className="settings-scroll">
        {/* Top Connection Status Banner */}
        <div className="radar-hero">
          <div className="radar-hero-left">
            <div className="radar-status-row">
              <span
                className="status-dot"
                style={{
                  width: 9,
                  height: 9,
                  backgroundColor: healthColor,
                  boxShadow: `0 0 10px ${healthColor}`,
                }}
              />
              <strong className="radar-status-title">{healthLabel}</strong>
              {snapshot.planName && (
                <span className="radar-plan-pill">{snapshot.planName}</span>
              )}
            </div>
            <div className="radar-sub-row">
              <span className="radar-ro-tag">
                <ShieldCheck size={12} />
                纯本地只读 · 零 Token · 上次同步 {fetchedTime}
              </span>
              {snapshot.source && (
                <span className="radar-source-pill" title={snapshot.source}>
                  {snapshot.source}
                </span>
              )}
            </div>
          </div>

          <button
            type="button"
            className="radar-refresh-btn"
            onClick={onRefresh}
            disabled={refreshing}
          >
            <RefreshCw size={14} className={refreshing ? 'is-spinning' : ''} />
            <span>{refreshing ? '扫描中...' : '手动刷新'}</span>
          </button>
        </div>

        {/* Web Preview Simulator */}
        {!isDesktop && (
          <div className="settings-group">
            <div className="radar-sim-header">
              <span className="settings-group-title">网页调试模拟状态</span>
              <span className="radar-sim-tip">桌面版会自动连接本地 Language Server</span>
            </div>
            <div className="radar-sim-row">
              {DEMO_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  className={`size-preset-btn ${demoMode === opt.id ? 'is-active' : ''}`}
                  onClick={() => onSetDemoMode(opt.id)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Circular Quota Rings */}
        <div className="settings-group">
          <div className="form-label-row">
            <div className="settings-group-title" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <Radar size={14} color="#7da0ff" />
              <span>各模型池实时油量</span>
            </div>
            <span className="radar-pool-count">
              {snapshot.status === 'connected'
                ? `${snapshot.pools.length} 个模型池`
                : '等待本地服务'}
            </span>
          </div>

          {snapshot.status === 'connected' && snapshot.pools.length > 0 ? (
            <div className="radar-rings-grid">
              {snapshot.pools.map((pool) => {
                const ringColor = getPoolBarColor(
                  pool.remainingPercent,
                  config.agyWarningThreshold,
                  config.agyCriticalThreshold,
                  pool.color
                );
                const dashOffset =
                  RING_CIRCUMFERENCE * (1 - Math.max(0, Math.min(100, pool.remainingPercent)) / 100);
                const reset = formatResetDuration(pool.resetTimeIso, nowMs);

                return (
                  <div key={pool.key} className="radar-ring-card">
                    <div className="radar-ring-wrap">
                      <svg className="radar-ring-svg" viewBox="0 0 76 76">
                        <circle
                          cx="38"
                          cy="38"
                          r={RING_RADIUS}
                          className="radar-ring-bg"
                        />
                        <circle
                          cx="38"
                          cy="38"
                          r={RING_RADIUS}
                          className="radar-ring-fg"
                          style={{
                            stroke: ringColor,
                            strokeDasharray: RING_CIRCUMFERENCE,
                            strokeDashoffset: dashOffset,
                            filter: `drop-shadow(0 0 6px ${ringColor}66)`,
                          }}
                        />
                      </svg>
                      <div className="radar-ring-center" style={{ color: ringColor }}>
                        {pool.remainingPercent}%
                      </div>
                    </div>

                    <div className="radar-ring-info">
                      <div className="radar-ring-name">{pool.name}</div>
                      <div className="radar-ring-reset">
                        {pool.disabled
                          ? '受周限暂停（已锁定）'
                          : reset.friendly
                          ? reset.friendly
                          : pool.remainingPercent === 100
                          ? '满血待命中'
                          : '等待刷新时间'}
                      </div>
                      <div className="radar-ring-models" title={pool.modelLabels.join(' / ')}>
                        {pool.modelLabels.slice(0, 2).join(' · ')}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="radar-offline-card">
              <Activity size={22} color="#94a3b8" />
              <div>
                <div className="radar-offline-title">
                  {snapshot.status === 'connected'
                    ? '已连接本地服务，但暂未解析到配额字段'
                    : '当前未检测到本地 Antigravity 语言服务'}
                </div>
                <div className="radar-offline-desc">
                  桌宠正在后台静默待机，打开 Antigravity IDE / App 后会自动拉取 127.0.0.1 本地配额数据。
                </div>
                {snapshot.diagnostic && (
                  <div className="radar-diag-text">诊断：{snapshot.diagnostic}</div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Threshold & Display Controls */}
        <div className="settings-group">
          <div className="settings-group-title">血条预警与底部胶囊设置</div>

          <div className="size-slider-row">
            <span className="form-label">
              黄灯预警阈值：低于 {config.agyWarningThreshold}% 探头冒泡
            </span>
            <input
              type="range"
              min={15}
              max={60}
              step={5}
              value={config.agyWarningThreshold}
              onChange={(e) => onUpdateConfig({ agyWarningThreshold: Number(e.target.value) })}
              className="star-slider size-slider-wide"
            />
          </div>

          <div className="size-slider-row">
            <span className="form-label">
              红牌见底阈值：低于 {config.agyCriticalThreshold}% 亮 BAN 立绘
            </span>
            <input
              type="range"
              min={0}
              max={Math.max(5, Math.min(25, config.agyWarningThreshold - 5))}
              step={5}
              value={config.agyCriticalThreshold}
              onChange={(e) => onUpdateConfig({ agyCriticalThreshold: Number(e.target.value) })}
              className="star-slider size-slider-wide"
            />
          </div>

          <div className="settings-row-grid">
            <label className="form-field">
              <span className="form-label">后台轮询间隔（建议 30~60s）</span>
              <select
                className="star-input"
                value={config.agyPollIntervalSec}
                onChange={(e) => onUpdateConfig({ agyPollIntervalSec: Number(e.target.value) })}
              >
                {POLL_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>

            <div className="form-field">
              <span className="form-label">底部胶囊默认显示</span>
              <div className="radar-capsule-seg">
                {CAPSULE_MODES.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    className={`size-preset-btn ${config.capsuleMode === m.id ? 'is-active' : ''}`}
                    onClick={() => onUpdateConfig({ capsuleMode: m.id })}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="settings-inline-actions">
            <label className="toggle-label">
              <input
                type="checkbox"
                checked={config.agyAutoAlertEnabled}
                onChange={(e) => onUpdateConfig({ agyAutoAlertEnabled: e.target.checked })}
              />
              <span>低额度自动变脸（黄灯探头提醒 / 红灯 BAN 裁决窗）</span>
            </label>
          </div>
        </div>

        {/* Antigravity Lifecycle Auto Start / Stop */}
        <div className="settings-group lifecycle-card">
          <div className="lifecycle-header">
            <div className="lifecycle-title-wrap">
              <Link2 size={15} color="#7da0ff" />
              <div>
                <div className="settings-group-title" style={{ margin: 0 }}>
                  跟随 Antigravity 自动启停
                </div>
                <div className="lifecycle-sub">
                  开启后：启动 Antigravity 自动拉起桌宠，关闭 Antigravity 自动退出桌宠
                </div>
              </div>
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={lifecycle.state.enabled}
              disabled={lifecycle.busy}
              onClick={() => void lifecycle.toggleEnabled(!lifecycle.state.enabled)}
              className={`star-switch ${lifecycle.state.enabled ? 'is-on' : ''}`}
              title={lifecycle.state.enabled ? '点击关闭联动' : '点击开启联动'}
            >
              <span className="star-switch-thumb" />
            </button>
          </div>

          <div className="lifecycle-pills">
            {isDesktop ? (
              <>
                <span className={`lifecycle-pill ${lifecycle.state.watcherRunning ? 'is-ok' : ''}`}>
                  守护脚本：{lifecycle.state.watcherRunning ? '运行中' : '未运行'}
                </span>
                <span className={`lifecycle-pill ${lifecycle.state.startupRegistered ? 'is-ok' : ''}`}>
                  开机自启守护：{lifecycle.state.startupRegistered ? '已注册' : '未注册'}
                </span>
              </>
            ) : (
              <span className="lifecycle-pill">网页调试模式（桌面版内开关真实生效）</span>
            )}
          </div>

          <div className="lifecycle-tip">
            也可随时双击根目录 <code>联动Antigravity自动启停.bat</code> 在不启动桌宠时开关。
          </div>
          {lifecycle.error && <div className="lifecycle-error">{lifecycle.error}</div>}
        </div>

        {/* Workshop & Alarm Linkage */}
        <div className="radar-linkage-card">
          <div className="radar-linkage-text">
            <div className="radar-linkage-title">额度清零整活联动</div>
            <div className="radar-linkage-desc">
              油量见底直接签发《Antigravity 额度耗尽强制休假单》发群，或者预览裁决弹窗。
            </div>
          </div>

          <div className="radar-linkage-actions">
            <button
              type="button"
              className="radar-leave-btn"
              onClick={onGenerateQuotaLeaveCard}
            >
              <Stamp size={14} />
              <span>一键生成强制休假单</span>
            </button>
            <button
              type="button"
              className="test-boom-btn"
              onClick={onTestQuotaAlarm}
            >
              <AlertTriangle size={14} />
              <span>预览裁决窗</span>
            </button>
          </div>
        </div>

        <div className="radar-safety-foot">
          <Coffee size={13} />
          <span>只读红线：仅本地查询 RetrieveUserQuotaSummary，不注入任何 Prompt，不占用额外 LLM Token。</span>
        </div>
      </div>
    </div>
  );
};
