import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Copy, Dices, Download, Stamp, X } from 'lucide-react';
import { pickRandomBanReason } from '../data/quotes';
import type { CardTemplateId, WorkshopPresetPayload } from '../types/supervisor';
import { renderSupervisorCard } from '../utils/cardCanvas';
import { playPetSfx } from '../utils/sfx';

interface StampWorkshopModalProps {
  open: boolean;
  onClose?: () => void;
  offWorkTime: string;
  muted: boolean;
  embedded?: boolean;
  preset?: WorkshopPresetPayload | null;
}

const TEMPLATES: { id: CardTemplateId; label: string; badge: string }[] = [
  { id: 'ban-notice', label: '永久封禁通知单', badge: '封号' },
  { id: 'quota-leave', label: 'AGY 强制休假单', badge: '休假' },
  { id: 'exemption-medal', label: '特赦免封金牌', badge: '金牌' },
  { id: 'escape-pass', label: '准点跑路通行证', badge: '通行证' },
];

function makeCaseId(): string {
  return `HJM-${String(Math.floor(1000 + Math.random() * 9000))}`;
}

export const StampWorkshopModal: React.FC<StampWorkshopModalProps> = ({
  open,
  onClose,
  offWorkTime,
  muted,
  embedded = false,
  preset = null,
}) => {
  const [template, setTemplate] = useState<CardTemplateId>('ban-notice');
  const [targetName, setTargetName] = useState('打工人');
  const [reason, setReason] = useState(() => pickRandomBanReason());
  const [supervisorName, setSupervisorName] = useState('星辰哈基米 / 邪恶哈基米');
  const [caseId, setCaseId] = useState(() => makeCaseId());
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [stampAnimKey, setStampAnimKey] = useState<number>(0);
  const [copyFeedback, setCopyFeedback] = useState<string>('');

  const renderReqRef = useRef(0);
  const pendingStampSoundRef = useRef(false);
  const copyFeedbackTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyFeedbackTimerRef.current) window.clearTimeout(copyFeedbackTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!preset) return;
    setTemplate(preset.template);
    if (preset.reason) {
      setReason(preset.reason);
    }
    setCaseId(makeCaseId());
    playPetSfx(preset.template === 'ban-notice' || preset.template === 'quota-leave' ? 'ban' : 'wink', muted);
  }, [preset, muted]);

  const generateCard = useCallback(
    async (withSound = false) => {
      const reqId = ++renderReqRef.current;
      const url = await renderSupervisorCard({
        template,
        targetName,
        reason,
        supervisorName,
        offWorkTime,
        caseId,
      });
      if (reqId !== renderReqRef.current) return;
      setPreviewUrl(url);
      setStampAnimKey((k) => k + 1);
      if (withSound) {
        playPetSfx(
          template === 'ban-notice' || template === 'quota-leave' ? 'ban' : 'wink',
          muted
        );
      }
    },
    [caseId, muted, offWorkTime, reason, supervisorName, template]
  );

  useEffect(() => {
    if (open || embedded) {
      const shouldPlaySound = pendingStampSoundRef.current;
      pendingStampSoundRef.current = false;
      void generateCard(shouldPlaySound);
    }
  }, [open, embedded, generateCard]);

  if (!open && !embedded) return null;

  const handleRandomReason = () => {
    setReason((prev) => pickRandomBanReason(prev));
    setCaseId(makeCaseId());
  };

  const handleCopyImage = async () => {
    if (!previewUrl) return;
    try {
      if (window.desktopPet) {
        const ok = await window.desktopPet.copyImageDataUrl(previewUrl);
        setCopyFeedback(ok ? '已复制到剪贴板，快去群里 Ctrl+V！' : '复制失败，请尝试下载 PNG');
      } else if (navigator.clipboard && 'ClipboardItem' in window) {
        const res = await fetch(previewUrl);
        const blob = await res.blob();
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        setCopyFeedback('已复制到剪贴板，快去群里 Ctrl+V！');
      } else {
        setCopyFeedback('当前环境不支持直接复制图片，请点击下载 PNG');
      }
    } catch {
      setCopyFeedback('剪贴板权限受限，请点击下载 PNG 保存斗图');
    }
    if (copyFeedbackTimerRef.current) window.clearTimeout(copyFeedbackTimerRef.current);
    copyFeedbackTimerRef.current = window.setTimeout(() => setCopyFeedback(''), 2800);
  };

  const handleDownload = () => {
    if (!previewUrl) return;
    const link = document.createElement('a');
    link.href = previewUrl;
    link.download = `星辰哈基米-${template}-${caseId}.png`;
    link.click();
  };

  const body = (
    <div className={`workshop-panel ${embedded ? 'is-embedded' : ''}`}>
      {!embedded && onClose && (
        <div className="panel-top-row">
          <div className="panel-title-wrap">
            <Stamp size={18} color="#ffd580" />
            <h3>一键整活 · 封号单 & 免封金牌工坊</h3>
          </div>
          <button type="button" className="panel-close-btn" onClick={onClose} title="关闭">
            <X size={16} />
          </button>
        </div>
      )}

      <div className="workshop-grid">
        {/* Left live Canvas preview */}
        <div className="workshop-preview-col">
          <div key={stampAnimKey} className="workshop-card-frame">
            {previewUrl ? (
              <img src={previewUrl} alt="整活卡片预览" className="workshop-card-img" />
            ) : (
              <div className="workshop-loading">正在盖章渲染中...</div>
            )}
          </div>
        </div>

        {/* Right controls */}
        <div className="workshop-form-col">
          <div className="form-section">
            <label className="form-label">选择整活模板</label>
            <div className="template-tabs">
              {TEMPLATES.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTemplate(t.id)}
                  className={`template-tab ${template === t.id ? 'is-active' : ''}`}
                >
                  <span>{t.label}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="form-section">
            <label className="form-label">对象昵称</label>
            <input
              type="text"
              className="star-input"
              value={targetName}
              onChange={(e) => setTargetName(e.target.value)}
              placeholder="输入同事 / 群友 / 自己的昵称"
              maxLength={24}
            />
          </div>

          <div className="form-section">
            <div className="form-label-row">
              <label className="form-label">整活理由</label>
              <button type="button" className="mini-dice-btn" onClick={handleRandomReason}>
                <Dices size={13} />
                <span>随机一句</span>
              </button>
            </div>
            <textarea
              className="star-textarea"
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="输入封禁或特赦理由..."
              maxLength={80}
            />
          </div>

          <div className="form-section">
            <label className="form-label">签发监工</label>
            <input
              type="text"
              className="star-input"
              value={supervisorName}
              onChange={(e) => setSupervisorName(e.target.value)}
              maxLength={28}
            />
          </div>

          <div className="workshop-btn-stack">
            <button
              type="button"
              className="primary-stamp-btn"
              onClick={() => {
                pendingStampSoundRef.current = true;
                setCaseId(makeCaseId());
              }}
            >
              <Stamp size={16} />
              <span>盖章生成新编号</span>
            </button>

            <div className="workshop-export-row">
              <button type="button" className="export-btn is-copy" onClick={handleCopyImage}>
                {copyFeedback ? <Check size={15} /> : <Copy size={15} />}
                <span>一键复制发群</span>
              </button>

              <button type="button" className="export-btn" onClick={handleDownload}>
                <Download size={15} />
                <span>下载 PNG</span>
              </button>
            </div>

            {copyFeedback && <div className="copy-toast">{copyFeedback}</div>}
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
