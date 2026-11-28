export type PetAction = 'idle' | 'wink' | 'coding' | 'poke' | 'ban' | 'sleep';

export type DockEdge = 'none' | 'left' | 'right';

export type PeekPose = 'rest' | 'wave';

export const PEEK_ASPECT_RATIO = 288 / 512;

export const PEEK_SPRITES: Record<'left' | 'right', Record<PeekPose, string>> = {
  left: {
    rest: './sprites/peek-left-rest.png',
    wave: './sprites/peek-left-wave.png',
  },
  right: {
    rest: './sprites/peek-right-rest.png',
    wave: './sprites/peek-right-wave.png',
  },
};

export type SceneTheme = 'starry' | 'vscode' | 'light' | 'checker';

export type ViewMode = 'stage' | 'corner';

export interface PetActionMeta {
  id: PetAction;
  label: string;
  zhLabel: string;
  badgeText: string;
  description: string;
  accentColor: string;
  glowColor: string;
  spritePath: string;
  soundFreqs: number[];
}

export const PET_ACTIONS: PetActionMeta[] = [
  {
    id: 'idle',
    label: 'Idle',
    zhLabel: '待机',
    badgeText: '待机陪跑中',
    description: '安安静静蹲在角落陪你写代码，偶尔眨眼卖萌',
    accentColor: '#7da0ff',
    glowColor: 'rgba(125, 160, 255, 0.35)',
    spritePath: './sprites/idle.png',
    soundFreqs: [523.25, 659.25],
  },
  {
    id: 'wink',
    label: 'Wink',
    zhLabel: '卖萌',
    badgeText: '星光发射喵~',
    description: '招牌 Wink 举爪动作，摸头或轻戳时给你加满元气',
    accentColor: '#ffd580',
    glowColor: 'rgba(255, 213, 128, 0.4)',
    spritePath: './sprites/wink.png',
    soundFreqs: [587.33, 783.99, 1046.5],
  },
  {
    id: 'coding',
    label: 'Coding',
    zhLabel: '敲代码',
    badgeText: '全速写码中',
    description: '召唤星辰全息键盘和你并肩作战，Debug 效率翻倍',
    accentColor: '#a78bfa',
    glowColor: 'rgba(167, 139, 250, 0.42)',
    spritePath: './sprites/coding.png',
    soundFreqs: [440, 554.37, 659.25],
  },
  {
    id: 'poke',
    label: 'Poke',
    zhLabel: '戳一戳',
    badgeText: '别、别乱戳啦！',
    description: '连点三次或拎起来时会炸毛害羞，耳朵都会吓平',
    accentColor: '#f472b6',
    glowColor: 'rgba(244, 114, 182, 0.4)',
    spritePath: './sprites/poke.png',
    soundFreqs: [659.25, 523.25, 783.99],
  },
  {
    id: 'ban',
    label: 'No Overtime',
    zhLabel: '禁加班',
    badgeText: '已亮出封禁印章',
    description: '下班点一到直接掏出赛博印章，强行劝你保存代码跑路',
    accentColor: '#fb7185',
    glowColor: 'rgba(251, 113, 133, 0.45)',
    spritePath: './sprites/ban.png',
    soundFreqs: [220, 164.81, 329.63],
  },
  {
    id: 'sleep',
    label: 'Sleep',
    zhLabel: '打盹',
    badgeText: '电量耗尽打盹中',
    description: '摸鱼或长时间无操作会自动趴下呼呼大睡，戳一下就醒',
    accentColor: '#818cf8',
    glowColor: 'rgba(129, 140, 248, 0.35)',
    spritePath: './sprites/sleep.png',
    soundFreqs: [392, 329.63],
  },
];

export const PET_ACTION_MAP: Record<PetAction, PetActionMeta> = Object.fromEntries(
  PET_ACTIONS.map((item) => [item.id, item])
) as Record<PetAction, PetActionMeta>;
