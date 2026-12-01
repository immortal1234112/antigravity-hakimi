import { RelicDef } from '../types/game';

export const RELIC_LIST: RelicDef[] = [
  {
    id: 'relic_no_terminal',
    name: '【不看终端法则】',
    description: '每回合首次受到外部伤害时，减免 4 点。',
    flavorText: '“只要我不打开控制台，报错就不算发生。”',
    iconKey: 'eyeOff',
  },
  {
    id: 'relic_alchemy_master',
    name: '【炼道大宗师】',
    description: '配方失败或过热炸炉均不再扣除 SAN 值，且改为回复 1 点真元。',
    flavorText: '“把 404 当成正常产出的那一刻，你已经踏入化神境了。”',
    iconKey: 'flame',
  },
  {
    id: 'relic_dual_ai',
    name: '【双持 AI 协奏】',
    description: '每回合首次炼蛊不消耗真元。',
    flavorText: '“左手 Claude 右手 Gemini，开炉全自动白嫖算力！”',
    iconKey: 'cpu',
  },
  {
    id: 'relic_off_work',
    name: '【准点下班执念】',
    description: '每回合结束时，若真元已花光，稳定性 +6。',
    flavorText: '“今日算力已清零，谁也别想让我加班。”',
    iconKey: 'clock',
  },
  {
    id: 'relic_preheat',
    name: '【开局预热脚本】',
    description: '每场战斗开始时炉温自带 30%，第一次开炉即可直冲 60% 超频区间。',
    flavorText: '“先跑个空循环把 GPU 拉满，开局就能双倍炼成！”',
    iconKey: 'lightning',
  },
  {
    id: 'relic_debt_hedge',
    name: '【甩锅免责声明】',
    description: '自身【技术债】每层伤害降为 1 SAN，且甩锅转移时额外附加 2 层给 Boss。',
    flavorText: '“邮件已抄送全员，锅已经焊死在天劫身上了。”',
    iconKey: 'dodge',
  },
];

export const RELICS: Record<string, RelicDef> = Object.fromEntries(
  RELIC_LIST.map((r) => [r.id, r]),
);
