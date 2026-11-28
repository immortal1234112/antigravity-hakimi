import type { CardTemplateId } from '../types/supervisor';

export interface CardRenderInput {
  template: CardTemplateId;
  targetName: string;
  reason: string;
  supervisorName: string;
  offWorkTime: string;
  caseId: string;
}

const CARD_W = 900;
const CARD_H = 1160;

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function drawFourPointStar(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  color: string
) {
  ctx.save();
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const angle = (Math.PI / 4) * i - Math.PI / 2;
    const r = i % 2 === 0 ? outerR : innerR;
    const px = cx + Math.cos(angle) * r;
    const py = cy + Math.sin(angle) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function wrapChineseText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const lines: string[] = [];
  const paragraphs = text.split(/\r?\n/);
  for (const para of paragraphs) {
    let line = '';
    for (const ch of para) {
      const test = line + ch;
      if (ctx.measureText(test).width > maxWidth && line.length > 0) {
        lines.push(line);
        line = ch;
      } else {
        line = test;
      }
    }
    if (line) lines.push(line);
  }
  return lines.length > 0 ? lines : ['暂无说明'];
}

function drawHazardStripes(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  colorA: string,
  colorB: string
) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.fillStyle = colorA;
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = colorB;
  const step = 36;
  for (let sx = -h; sx < w + h; sx += step) {
    ctx.beginPath();
    ctx.moveTo(x + sx, y + h);
    ctx.lineTo(x + sx + 18, y + h);
    ctx.lineTo(x + sx + 18 + h, y);
    ctx.lineTo(x + sx + h, y);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function drawOfficialSeal(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  mainText: string,
  subText: string,
  color: string,
  glowColor: string
) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-0.24);
  ctx.shadowColor = glowColor;
  ctx.shadowBlur = 16;

  // Outer ring
  ctx.strokeStyle = color;
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.arc(0, 0, 108, 0, Math.PI * 2);
  ctx.stroke();

  // Inner dashed ring
  ctx.lineWidth = 2.5;
  ctx.setLineDash([7, 5]);
  ctx.beginPath();
  ctx.arc(0, 0, 93, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // Center star
  drawFourPointStar(ctx, 0, -42, 14, 5, color);

  // Main seal text
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '900 36px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText(mainText, 0, 8);

  // Sub text
  ctx.font = '700 15px ui-monospace, Consolas, monospace';
  ctx.fillText(subText, 0, 48);

  // Subtle distressed grain slashes
  ctx.globalCompositeOperation = 'destination-out';
  ctx.strokeStyle = 'rgba(0,0,0,0.22)';
  ctx.lineWidth = 2;
  for (let i = -80; i <= 80; i += 38) {
    ctx.beginPath();
    ctx.moveTo(i - 20, -90);
    ctx.lineTo(i + 25, 90);
    ctx.stroke();
  }
  ctx.restore();
}

export async function renderSupervisorCard(input: CardRenderInput): Promise<string> {
  const canvas = document.createElement('canvas');
  canvas.width = CARD_W;
  canvas.height = CARD_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const spritePath =
    input.template === 'ban-notice' || input.template === 'quota-leave'
      ? './sprites/ban.png'
      : input.template === 'exemption-medal'
      ? './sprites/wink.png'
      : './sprites/idle.png';
  const spriteImg = await loadImage(spritePath);

  const now = new Date();
  const dateStr = `${now.getFullYear()}.${String(now.getMonth() + 1).padStart(2, '0')}.${String(
    now.getDate()
  ).padStart(2, '0')} ${String(now.getHours()).padStart(2, '0')}:${String(
    now.getMinutes()
  ).padStart(2, '0')}`;

  // Theme palette per template
  const theme =
    input.template === 'ban-notice'
      ? {
          bgTop: '#190c1c',
          bgBottom: '#291026',
          border: '#fb7185',
          accent: '#fb7185',
          badgeBg: 'rgba(244, 63, 94, 0.22)',
          title: '永 久 封 禁 通 知 单',
          enTitle: 'PERMANENT WORKSPACE BAN NOTICE',
          sealMain: '永久封禁',
          sealSub: 'NO OVERTIME',
          sealColor: '#fb3758',
          sealGlow: 'rgba(251, 55, 88, 0.4)',
          reasonLabel: '违规事实 / BAN REASON',
          footerNote: '请立即保存代码关机跑路 · 申诉无效',
        }
      : input.template === 'quota-leave'
      ? {
          bgTop: '#1b1024',
          bgBottom: '#2e1526',
          border: '#fb923c',
          accent: '#fdba74',
          badgeBg: 'rgba(251, 146, 60, 0.2)',
          title: 'A G Y 强 制 休 假 单',
          enTitle: 'ANTIGRAVITY QUOTA DEPLETED · MANDATORY BREAK',
          sealMain: '额度耗尽',
          sealSub: 'TAKE A BREAK',
          sealColor: '#fb7185',
          sealGlow: 'rgba(251, 113, 133, 0.42)',
          reasonLabel: '油量告急通告 / QUOTA EXHAUSTED REPORT',
          footerNote: '配额重置前禁止硬敲代码 · 请立刻接杯水休息！',
        }
      : input.template === 'exemption-medal'
      ? {
          bgTop: '#13112b',
          bgBottom: '#231b46',
          border: '#fcd34d',
          accent: '#ffd580',
          badgeBg: 'rgba(251, 191, 36, 0.2)',
          title: '特 赦 免 封 金 牌',
          enTitle: 'ROYAL CYBER EXEMPTION MEDAL',
          sealMain: '特赦免封',
          sealSub: 'VIP PASS',
          sealColor: '#fbbf24',
          sealGlow: 'rgba(251, 191, 36, 0.45)',
          reasonLabel: '特赦事由 / PRIVILEGE GRANT',
          footerNote: '凭此金牌今日可豁免一次邪恶哈基米封禁并合法摸鱼',
        }
      : {
          bgTop: '#10152e',
          bgBottom: '#1c244f',
          border: '#818cf8',
          accent: '#a5b4fc',
          badgeBg: 'rgba(129, 140, 248, 0.22)',
          title: '准 点 跑 路 通 行 证',
          enTitle: 'ON-TIME ESCAPE BOARDING PASS',
          sealMain: '准点放行',
          sealSub: 'APPROVED',
          sealColor: '#34d399',
          sealGlow: 'rgba(52, 211, 153, 0.4)',
          reasonLabel: '放行备注 / ESCAPE CLEARANCE',
          footerNote: `准点时刻 ${input.offWorkTime} · 祝下班愉快，远离 Bug！`,
        };

  // Card Background
  const grad = ctx.createLinearGradient(0, 0, 0, CARD_H);
  grad.addColorStop(0, theme.bgTop);
  grad.addColorStop(1, theme.bgBottom);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, CARD_W, CARD_H);

  // Subtle decorative starry dots
  const stars = [
    [90, 140, 10],
    [810, 160, 12],
    [130, 1020, 9],
    [780, 980, 11],
    [460, 110, 8],
  ];
  for (const [sx, sy, sr] of stars) {
    drawFourPointStar(ctx, sx, sy, sr, sr * 0.35, `${theme.accent}66`);
  }

  // Outer card frame
  drawRoundedRect(ctx, 28, 28, CARD_W - 56, CARD_H - 56, 30);
  ctx.strokeStyle = theme.border;
  ctx.lineWidth = 4;
  ctx.stroke();

  drawRoundedRect(ctx, 42, 42, CARD_W - 84, CARD_H - 84, 22);
  ctx.strokeStyle = `${theme.border}44`;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Top stripes for ban-notice / quota-leave or gold bar for medal
  if (input.template === 'ban-notice') {
    drawHazardStripes(ctx, 44, 44, CARD_W - 88, 22, '#2b0d17', '#e11d48');
    drawHazardStripes(ctx, 44, CARD_H - 66, CARD_W - 88, 22, '#2b0d17', '#e11d48');
  } else if (input.template === 'quota-leave') {
    drawHazardStripes(ctx, 44, 44, CARD_W - 88, 22, '#28131d', '#f97316');
    drawHazardStripes(ctx, 44, CARD_H - 66, CARD_W - 88, 22, '#28131d', '#f97316');
  } else {
    ctx.fillStyle = theme.border;
    ctx.fillRect(140, 56, CARD_W - 280, 4);
    ctx.fillRect(140, CARD_H - 60, CARD_W - 280, 4);
  }

  // Header metadata row
  ctx.fillStyle = theme.accent;
  ctx.font = '700 20px ui-monospace, Consolas, monospace';
  ctx.textAlign = 'left';
  ctx.fillText(`CASE ${input.caseId}`, 74, 110);

  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(255,255,255,0.62)';
  ctx.fillText(dateStr, CARD_W - 74, 110);

  // Main Title
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 50px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText(theme.title, CARD_W / 2, 180);

  ctx.fillStyle = theme.accent;
  ctx.font = '700 18px ui-monospace, Consolas, sans-serif';
  ctx.fillText(theme.enTitle, CARD_W / 2, 218);

  // Avatar medallion with character sprite
  const avatarY = 372;
  ctx.save();
  ctx.beginPath();
  ctx.arc(CARD_W / 2, avatarY, 126, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = theme.border;
  ctx.stroke();
  ctx.clip();

  if (spriteImg) {
    ctx.drawImage(spriteImg, CARD_W / 2 - 134, avatarY - 132, 268, 268);
  }
  ctx.restore();

  // Target Name pill
  drawRoundedRect(ctx, 90, 534, CARD_W - 180, 96, 18);
  ctx.fillStyle = theme.badgeBg;
  ctx.fill();
  ctx.strokeStyle = `${theme.border}55`;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
  ctx.font = '600 19px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText(
    input.template === 'ban-notice'
      ? '被封禁对象 / TARGET DEVELOPER'
      : input.template === 'quota-leave'
      ? '强制休假人 / DEPLETED DEVELOPER'
      : input.template === 'exemption-medal'
      ? '特赦受赏人 / HONOREE'
      : '持证跑路人 / PASS HOLDER',
    CARD_W / 2,
    566
  );

  ctx.fillStyle = '#ffffff';
  ctx.font = '800 34px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText(input.targetName.trim() || '打工人', CARD_W / 2, 608);

  // Reason box
  drawRoundedRect(ctx, 90, 656, CARD_W - 180, 264, 20);
  ctx.fillStyle = 'rgba(10, 10, 24, 0.45)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.fillStyle = theme.accent;
  ctx.font = '700 18px "PingFang SC", ui-monospace, sans-serif';
  ctx.fillText(theme.reasonLabel, 124, 700);

  ctx.fillStyle = '#f3f0ff';
  ctx.font = '600 30px "PingFang SC", "Microsoft YaHei", sans-serif';
  const lines = wrapChineseText(ctx, input.reason.trim() || '无理由整活', CARD_W - 256);
  lines.slice(0, 4).forEach((line, idx) => {
    ctx.fillText(line, 124, 756 + idx * 46);
  });

  // Footer signature
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(255,255,255,0.6)';
  ctx.font = '600 19px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText('签发监工：', 96, 982);

  ctx.fillStyle = '#ffffff';
  ctx.font = '700 25px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText(input.supervisorName.trim() || '星辰哈基米 / 邪恶哈基米', 96, 1020);

  ctx.fillStyle = theme.accent;
  ctx.font = '600 18px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText(theme.footerNote, 96, 1068);

  // Stamp seal over bottom-right
  drawOfficialSeal(
    ctx,
    CARD_W - 196,
    986,
    theme.sealMain,
    theme.sealSub,
    theme.sealColor,
    theme.sealGlow
  );

  return canvas.toDataURL('image/png');
}
