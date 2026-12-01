import { CARDS } from '../data/cards';
import { RECIPES } from '../data/recipes';
import { CardDef, CardInstance, RecipeDef } from '../types/game';

export const HEAT_PER_REFINE = 30;
export const OVERCLOCK_MIN = 60;
export const OVERHEAT_LIMIT = 100;
export const OVERHEAT_DAMAGE = 10;
export const EXPLOSION_DAMAGE = 5;

export const EXPLOSION_QUIPS: string[] = [
  '炼蛊失败！你写出了一坨 404',
  '炸炉啦！这波编译直接 Segmentation Fault',
  '丹炉冒黑烟：Cannot read properties of undefined',
  '炼成了一只野生 404 废蛊，产品经理正在赶来的路上',
  '真元逆流！报错栈溢出炸伤了发际线',
];

export type RefineStatus = 'overheat' | 'fizzle' | 'overclock_success' | 'success';

export interface RefineExecutionResult {
  status: RefineStatus;
  matched: boolean;
  isExplosion: boolean;
  isOverclocked: boolean;
  recipe: RecipeDef | null;
  outputCard: CardInstance;
  newHeat: number;
  sanDamage: number;
  manaDelta: number;
  log: string;
}

export function findRecipe(cardA: CardDef, cardB: CardDef): RecipeDef | null {
  if (cardA.category !== 'material' || cardB.category !== 'material') {
    return null;
  }

  const pairKey = [cardA.id, cardB.id].sort().join('+');
  for (const recipe of RECIPES) {
    if (recipe.inputs[0] === '*' || recipe.inputs[1] === '*') {
      continue;
    }
    const recipeKey = [...recipe.inputs].sort().join('+');
    if (recipeKey === pairKey) {
      return recipe;
    }
  }

  for (const recipe of RECIPES) {
    if (recipe.inputs[0] !== '*' && recipe.inputs[1] !== '*') {
      continue;
    }
    const requiredId = recipe.inputs[0] === '*' ? recipe.inputs[1] : recipe.inputs[0];
    if (cardA.id === requiredId || cardB.id === requiredId) {
      return recipe;
    }
  }

  return null;
}

export function matchRecipeById(idA: string, idB: string): RecipeDef | null {
  const defA = CARDS[idA];
  const defB = CARDS[idB];
  if (!defA || !defB) return null;
  return findRecipe(defA, defB);
}

export function executeRefine(
  cardA: CardDef,
  cardB: CardDef,
  currentHeat: number,
  hasAlchemyMaster: boolean,
  createInstance: (defId: string, opts?: Partial<CardInstance>) => CardInstance,
): RefineExecutionResult {
  const nextHeat = currentHeat + HEAT_PER_REFINE;

  if (nextHeat >= OVERHEAT_LIMIT) {
    return {
      status: 'overheat',
      matched: false,
      isExplosion: true,
      isOverclocked: false,
      recipe: null,
      outputCard: createInstance('curse_404'),
      newHeat: 0,
      sanDamage: hasAlchemyMaster ? 0 : OVERHEAT_DAMAGE,
      manaDelta: hasAlchemyMaster ? 1 : 0,
      log: hasAlchemyMaster
        ? '🔥 炉温突破 100% 算力过载！炼道大宗师免伤并回元 +1，产出【404 废蛊】'
        : '🔥 炉温突破 100% 发生算力过载！SAN -10，炉温泄压归零，产出一坨【404 废蛊】',
    };
  }

  const recipe = findRecipe(cardA, cardB);
  if (!recipe) {
    return {
      status: 'fizzle',
      matched: false,
      isExplosion: true,
      isOverclocked: false,
      recipe: null,
      outputCard: createInstance('curse_404'),
      newHeat: nextHeat,
      sanDamage: hasAlchemyMaster ? 0 : EXPLOSION_DAMAGE,
      manaDelta: hasAlchemyMaster ? 1 : 0,
      log: hasAlchemyMaster
        ? `💥 配方不对炸炉！大宗师回元 +1，炉温升至 ${nextHeat}%`
        : `💥 配方不对炸炉了！SAN -5，炉温升至 ${nextHeat}%`,
    };
  }

  const isOverclocked = nextHeat >= OVERCLOCK_MIN;
  const outputDef = CARDS[recipe.outputId];
  return {
    status: isOverclocked ? 'overclock_success' : 'success',
    matched: true,
    isExplosion: false,
    isOverclocked,
    recipe,
    outputCard: createInstance(recipe.outputId, { isOverclocked }),
    newHeat: nextHeat,
    sanDamage: 0,
    manaDelta: 0,
    log: isOverclocked
      ? `⚡ 超频炼成【${outputDef?.name ?? '仙蛊'}】！基础数值翻倍！`
      : `✨ 炼成【${outputDef?.name ?? '仙蛊'}】！炉温升至 ${nextHeat}%`,
  };
}

export function pickExplosionQuip(rng: () => number = Math.random): string {
  const idx = Math.floor(rng() * EXPLOSION_QUIPS.length);
  return EXPLOSION_QUIPS[Math.min(idx, EXPLOSION_QUIPS.length - 1)];
}
