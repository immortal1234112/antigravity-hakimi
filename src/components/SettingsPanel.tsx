import React, { useState } from 'react';
import { Link2, Plus, Settings2, Trash2, Trophy, X } from 'lucide-react';
import { useAgyLifecycle } from '../hooks/useAgyLifecycle';
import type { AlarmStyle, QuoteCategory, SupervisorConfig } from '../types/supervisor';

interface SettingsPanelProps {
  open: boolean;
  onClose?: () => void;
  config: SupervisorConfig;
  onUpdateConfig: (
    updater: Partial<SupervisorConfig> | ((prev: SupervisorConfig) => SupervisorConfig)
  ) => void;
  onTriggerQuote: () => void;
  embedded?: boolean;
}

const SIZE_PRESETS = [
  { value: 130, label: '迷你 130px' },
  { value: 172, label: '标准 172px' },
  { value: 220, label: '大号 220px' },
];

const INTERVAL_OPTIONS = [
  { value: 15, label: '每 15 秒（调试）' },
  { value: 300, label: '每 5 分钟' },
  { value: 900, label: '每 15 分钟（推荐）' },
  { value: 1800, label: '每 30 分钟' },
  { value: 0, label: '关闭自动冒泡' },
];

const CATEGORY_OPTIONS: { id: QuoteCategory; label: string; desc: string }[] = [
  { id: 'guzhenren', label: '《蛊真人》尊者语录', desc: '宿命蛊、大爱仙尊等高能提神台词' },
  { id: 'claude', label: '邪恶哈基米毒舌', desc: '催喝水、检测班味、工作区封禁警告' },
  { id: 'custom', label: '自定义私货池', desc: '下方你亲手添加的专属语录' },
];

const ALARM_STYLE_OPTIONS: { id: AlarmStyle; label: string }[] = [
  { id: 'random', label: '随机切换（推荐）' },
  { id: 'claude-ban', label: '邪恶哈基米工作区封禁' },
  { id: 'no-overtime', label: '⛔ 禁止加班强制跑路令' },
];

export const SettingsPanel: React.FC<SettingsPanelProps> = ({
  open,
  onClose,
  config,
  onUpdateConfig,
  onTriggerQuote,
  embedded = false,
}) => {
  const [newQuote, setNewQuote] = useState('');
  const lifecycle = useAgyLifecycle();

  if (!open && !embedded) return null;

  const toggleCategory = (cat: QuoteCategory) => {
    onUpdateConfig((prev) => {
      const exists = prev.enabledQuoteCategories.includes(cat);
      const next = exists
        ? prev.enabledQuoteCategories.filter((c) => c !== cat)
        : [...prev.enabledQuoteCategories, cat];
      return {
        ...prev,
        enabledQuoteCategories: next.length > 0 ? next : [cat],
      };
    });
  };

  const handleAddQuote = () => {
    const trimmed = newQuote.trim();
    if (!trimmed) return;
    onUpdateConfig((prev) => ({
      ...prev,
      customQuotes: [trimmed, ...prev.customQuotes],
      enabledQuoteCategories: prev.enabledQuoteCategories.includes('custom')
        ? prev.enabledQuoteCategories
        : [...prev.enabledQuoteCategories, 'custom'],
    }));
    setNewQuote('');
  };

  const handleRemoveQuote = (idx: number) => {
    onUpdateConfig((prev) => ({
      ...prev,
      customQuotes: prev.customQuotes.filter((_, i) => i !== idx),
    }));
  };

  const body = (
    <div className={`settings-panel ${embedded ? 'is-embedded' : ''}`}>
      {!embedded && onClose && (
        <div className="panel-top-row">
          <div className="panel-title-wrap">
            <Settings2 size={18} color="#a78bfa" />
            <h3>监工设置 · 防加班闹钟 & 骚话语录池</h3>
          </div>
          <button type="button" className="panel-close-btn" onClick={onClose} title="关闭">
            <X size={16} />
          </button>
        </div>
      )}

      <div className="settings-scroll">
        {/* Streak banner */}
        <div className="streak-banner">
          <div className="streak-left">
            <Trophy size={18} color="#ffd580" />
            <span>已累计准点下班跑路</span>
          </div>
          <strong className="streak-count">{config.escapeStreak} 次</strong>
        </div>

        {/* AGY Auto Start / Stop quick switch */}
        <div className="settings-group lifecycle-card">
          <div className="lifecycle-header">
            <div className="lifecycle-title-wrap">
              <Link2 size={15} color="#7da0ff" />
              <div>
                <div className="settings-group-title" style={{ margin: 0 }}>
                  联动 Antigravity 自动启停
                </div>
                <div className="lifecycle-sub">
                  启动 Antigravity 时自动拉起桌宠，关闭时自动退出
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
        </div>

        {/* Pet size section */}
        <div className="settings-group">
          <div className="settings-group-title">形象尺寸</div>
          <div className="size-slider-row">
            <span className="form-label">当前尺寸：{config.petSize}px</span>
            <input
              type="range"
              min={110}
              max={240}
              step={4}
              value={config.petSize}
              onChange={(e) => onUpdateConfig({ petSize: Number(e.target.value) })}
              className="star-slider size-slider-wide"
            />
          </div>
          <div className="size-preset-row">
            {SIZE_PRESETS.map((preset) => (
              <button
                key={preset.value}
                type="button"
                className={`size-preset-btn ${config.petSize === preset.value ? 'is-active' : ''}`}
                onClick={() => onUpdateConfig({ petSize: preset.value })}
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>

        {/* Off-work alarm section */}
        <div className="settings-group">
          <div className="settings-group-title">防加班闹钟</div>
          <div className="settings-row-grid">
            <label className="form-field">
              <span className="form-label">每日下班时间</span>
              <input
                type="time"
                className="star-input"
                value={config.offWorkTime}
                onChange={(e) =>
                  onUpdateConfig({ offWorkTime: e.target.value || '18:30', lastTriggeredDate: '' })
                }
              />
            </label>

            <label className="form-field">
              <span className="form-label">到点弹窗风格</span>
              <select
                className="star-input"
                value={config.alarmStyle}
                onChange={(e) => onUpdateConfig({ alarmStyle: e.target.value as AlarmStyle })}
              >
                {ALARM_STYLE_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="settings-inline-actions">
            <label className="toggle-label">
              <input
                type="checkbox"
                checked={config.alarmEnabled}
                onChange={(e) => onUpdateConfig({ alarmEnabled: e.target.checked })}
              />
              <span>到下班点自动弹出防加班封禁窗</span>
            </label>
          </div>
        </div>

        {/* Quote bubble settings */}
        <div className="settings-group">
          <div className="settings-group-title">陪跑骚话气泡</div>
          <div className="settings-row-grid">
            <label className="form-field">
              <span className="form-label">自动冒泡频率</span>
              <select
                className="star-input"
                value={config.quoteIntervalSec}
                onChange={(e) => onUpdateConfig({ quoteIntervalSec: Number(e.target.value) })}
              >
                {INTERVAL_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>

            <div className="form-field" style={{ justifyContent: 'flex-end' }}>
              <button type="button" className="util-btn" onClick={onTriggerQuote}>
                💬 立刻测试冒一句骚话
              </button>
            </div>
          </div>

          <div className="category-grid">
            {CATEGORY_OPTIONS.map((cat) => {
              const checked = config.enabledQuoteCategories.includes(cat.id);
              return (
                <label key={cat.id} className={`category-card ${checked ? 'is-checked' : ''}`}>
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleCategory(cat.id)}
                  />
                  <div>
                    <div className="category-title">{cat.label}</div>
                    <div className="category-desc">{cat.desc}</div>
                  </div>
                </label>
              );
            })}
          </div>
        </div>

        {/* Custom quotes editor */}
        <div className="settings-group">
          <div className="settings-group-title">自定义私货语录（{config.customQuotes.length} 条）</div>
          <div className="custom-quote-add">
            <input
              type="text"
              className="star-input"
              value={newQuote}
              onChange={(e) => setNewQuote(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleAddQuote();
              }}
              placeholder="写一句自己的提神语录 / 内部梗，按回车添加..."
            />
            <button type="button" className="add-quote-btn" onClick={handleAddQuote}>
              <Plus size={15} />
              <span>添加</span>
            </button>
          </div>

          <div className="custom-quote-list">
            {config.customQuotes.map((q, idx) => (
              <div key={`${idx}-${q.slice(0, 10)}`} className="custom-quote-item">
                <span>{q}</span>
                <button
                  type="button"
                  className="del-quote-btn"
                  onClick={() => handleRemoveQuote(idx)}
                  title="删除"
                >
                  <Trash2 size={13} />
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );

  if (embedded) return body;

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true">
      {body}
    </div>
  );
};
