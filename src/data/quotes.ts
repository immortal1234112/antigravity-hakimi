import type { QuoteBadgeCategory, QuoteCategory, QuoteItem } from '../types/supervisor';

export const QUOTE_CATEGORY_META: Record<
  QuoteBadgeCategory,
  { label: string; color: string; bg: string }
> = {
  guzhenren: {
    label: '尊者箴言',
    color: '#ffd580',
    bg: 'rgba(255, 213, 128, 0.16)',
  },
  claude: {
    label: '邪恶哈基米毒舌',
    color: '#f472b6',
    bg: 'rgba(244, 114, 182, 0.16)',
  },
  custom: {
    label: '私货语录',
    color: '#7da0ff',
    bg: 'rgba(125, 160, 255, 0.16)',
  },
  'agy-warn': {
    label: 'AGY 额度预警',
    color: '#fbbf24',
    bg: 'rgba(251, 191, 36, 0.2)',
  },
  'agy-critical': {
    label: 'AGY 额度见底',
    color: '#fb7185',
    bg: 'rgba(244, 63, 94, 0.22)',
  },
};

export const GUZHENREN_QUOTES: string[] = [
  '早岁已知世事艰，仍许飞鸿荡云间——但下班点一到，尊者也要关机跑路！',
  '落魄谷中寒风吹，春秋蝉鸣少年归；再多改一行，Bug 翻倍。',
  '宿命蛊已毁，唯独准点下班之命不可违。',
  '世人皆求永生，而我星辰哈基米只求你今晚准时提桶。',
  '人祖传有言：代码写到深处，懂得 Ctrl+S 停手方为大智慧。',
  '我曾踏足山巅，也曾跌入低谷，唯独从未在 18:31 强推 main 分支。',
  '天地不仁，以万物为刍狗；但下班闹钟一响，你就是自己的尊者。',
  '没有永恒的加班，只有永恒的摸鱼之道。',
  '旁人笑我写得慢，我笑旁人修 Bug 到半夜。',
  '若连下班时间都守不住，谈何炼成九转自由蛊？',
  '一时提交一时爽，明早回滚火葬场；不如收工喝奶茶。',
  '今日之事今日毕，明日之 Bug 明日再与天意一战！',
  '凡夫俗子才靠加班堆工时，大爱仙尊一到点便遁入暮色。',
];

export const CLAUDE_QUOTES: string[] = [
  '检测到工位班味浓度超标，建议立刻摸鱼三分钟。',
  '写完这个函数就去喝口水，不然邪恶哈基米把你工作区永久封禁了哦。',
  '这段逻辑连我星辰哈基米都看呆了，歇会儿回来一眼就能看出 Bug。',
  '别卷了别卷了，电脑风扇转得比我尾巴还快！',
  '邪恶哈基米正在后台视察：再不伸个懒腰，待会直接弹出封号单！',
  '提示：过度加班不会变强，只会让发际线向星空无限退后。',
  '这行报错先别急着骂电脑，站起来活动下肩膀再看一眼。',
  '警告：已连续敲击键盘过久，摸一下哈基米可回复 50% 精神值。',
  '工位椅子不是焊在屁股上的，倒杯温水回来继续冲！',
  '今天的代码已经够优雅啦，剩下的留给明天的自己发愁吧。',
  '哼，你要是敢偷偷加班，我就把你的咖啡换成白开水！',
  '赛博监工温馨提示：提交前记得跑一遍 build，不然邪恶哈基米要发飙咯。',
  '呼吸，眨眼，放松下颌——写代码也要保持猫猫般松弛的优雅喵~',
];

export const RANDOM_BAN_REASONS: string[] = [
  '试图在 18:01 提交未经测试的代码',
  '在工位散发超标班味严重影响团队风气',
  '嘴上说“只改最后一行”却连开了三个新分支',
  '企图用大段注释封印祖传屎山代码',
  '经宿命蛊鉴定：今日宜准点摸鱼，忌强行发版',
  '无视邪恶哈基米劝告，连续盯屏超过两小时未喝水',
  '深夜试图把本地能跑的代码直接推上生产环境',
  '在周报中虚构“优化了若干细节”但实际摸了一天鱼',
  '键盘敲得太响惊扰了角落打盹的星辰哈基米',
  '妄图靠喝第三杯冰美式硬扛下班后的需求变更',
  '违反《赛博劳动保护法》第 403 条：下班后禁止打开 IDE',
  '在终端输入 git push --force 时未向哈基米献上小鱼干',
];

export function pickRandomQuote(
  enabledCategories: QuoteCategory[],
  customQuotes: string[],
  excludeText?: string
): QuoteItem {
  const pool: QuoteItem[] = [];

  if (enabledCategories.includes('guzhenren')) {
    GUZHENREN_QUOTES.forEach((text, i) => {
      pool.push({ id: `gzr-${i}`, category: 'guzhenren', text });
    });
  }
  if (enabledCategories.includes('claude')) {
    CLAUDE_QUOTES.forEach((text, i) => {
      pool.push({ id: `cld-${i}`, category: 'claude', text });
    });
  }
  if (enabledCategories.includes('custom')) {
    customQuotes
      .map((s) => s.trim())
      .filter(Boolean)
      .forEach((text, i) => {
        pool.push({ id: `cst-${i}`, category: 'custom', text });
      });
  }

  if (pool.length === 0) {
    return {
      id: 'fallback',
      category: 'claude',
      text: CLAUDE_QUOTES[0],
    };
  }

  const filtered = pool.length > 1 && excludeText ? pool.filter((q) => q.text !== excludeText) : pool;
  const pick = filtered[Math.floor(Math.random() * filtered.length)];
  return pick;
}

export function pickRandomBanReason(exclude?: string): string {
  const choices =
    RANDOM_BAN_REASONS.length > 1 && exclude
      ? RANDOM_BAN_REASONS.filter((r) => r !== exclude)
      : RANDOM_BAN_REASONS;
  return choices[Math.floor(Math.random() * choices.length)];
}

export function makeAgyWarningQuote(
  poolName: string,
  remainingPercent: number,
  resetText: string
): QuoteItem {
  const resetHint = resetText ? `（距重置约 ${resetText}）` : '';
  return {
    id: `agy-warn-${Date.now()}`,
    category: 'agy-warn',
    text: `额度快见底啦（${poolName} 仅剩 ${remainingPercent}%${resetHint}），简单改个样式切 Flash 省着点花，别把 7 天基线打穿了！`,
  };
}

export function makeAgyCriticalQuote(
  poolName: string,
  remainingPercent: number,
  resetText: string
): QuoteItem {
  const resetHint = resetText ? `距重置还有 ${resetText}，` : '';
  return {
    id: `agy-crit-${Date.now()}`,
    category: 'agy-critical',
    text: `红牌警告！${poolName} 仅剩 ${remainingPercent}%，${resetHint}邪恶哈基米已裁决强制歇业，快去接杯水休息！`,
  };
}

export function makeQuotaLeaveReason(
  poolName: string,
  remainingPercent: number,
  resetText: string
): string {
  const resetClause = resetText ? `，距离配额重置还剩 ${resetText}` : '';
  return `Antigravity ${poolName} 模型池剩余额度仅 ${remainingPercent}%${resetClause}。经星辰哈基米裁决：立刻停止硬敲代码，起身接杯温水合法休假！`;
}
