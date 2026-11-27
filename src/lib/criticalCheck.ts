import type {
  CriticalCheckAttribute,
  CriticalCheckConfig,
  CriticalCheckProbabilities,
  CriticalCheckResult,
  CriticalCheckTier,
  GameState,
  MiniGameId,
  WorldEventNode,
} from '../types';

export interface MiniGameMeta {
  id: MiniGameId;
  attribute: CriticalCheckAttribute;
  nameAncient: string;
  nameModern: string;
  shortDesc: string;
  controlsHint: string;
  durationLabel: string;
}

export const MINI_GAME_CATALOG: Record<MiniGameId, MiniGameMeta> = {
  // === Intelligence (4) ===
  sokoban: {
    id: 'sokoban',
    attribute: 'intelligence',
    nameAncient: '石阵推演·微型推箱子',
    nameModern: '格局统筹·微型推箱子',
    shortDesc: '在步数与时限内将全部机关箱推入目标点，按步数效率计分。',
    controlsHint: '方向键 / WASD 或下方按键移动，支持撤回与重置',
    durationLabel: '25秒',
  },
  stealth_maze: {
    id: 'stealth_maze',
    attribute: 'intelligence',
    nameAncient: '暗影潜行·绕哨探秘',
    nameModern: '避开监控·微型潜行',
    shortDesc: '观察巡逻守卫的视野扇区，绕过视线潜入终点拿到关键情报。',
    controlsHint: '方向键 / WASD 或下方方向键移动，避开红色视野区',
    durationLabel: '22秒',
  },
  four_in_a_row: {
    id: 'four_in_a_row',
    attribute: 'intelligence',
    nameAncient: '珍珑残局·四子定胜',
    nameModern: '博弈残局·四子连珠',
    shortDesc: '在 5×5 残局中抢先连成 4 子击败防守 AI，越快破局分数越高。',
    controlsHint: '点击空位落子，横竖斜任意方向先连 4 子即胜',
    durationLabel: '25秒',
  },
  balance_scale: {
    id: 'balance_scale',
    attribute: 'intelligence',
    nameAncient: '权衡称量·筹码配平',
    nameModern: '筹码精算·天平配平',
    shortDesc: '从候选筹码中精准组合出目标总值，连破 2 轮即可满额加分。',
    controlsHint: '点击筹码放上/撤下托盘，凑齐精确目标值',
    durationLabel: '24秒',
  },

  // === Combat (3) ===
  bullet_dodge: {
    id: 'bullet_dodge',
    attribute: 'combat',
    nameAncient: '凌波微步·绝境避锋',
    nameModern: '极限闪避·弹幕走位',
    shortDesc: '在方框内操控身法躲避四面来袭剑气/暗器，顺路拾取金色破绽球加分。',
    controlsHint: '在战区内移动鼠标/手指，或按 WASD / 方向键走位',
    durationLabel: '12秒',
  },
  stance_duel: {
    id: 'stance_duel',
    attribute: 'combat',
    nameAncient: '三板斧·见招拆招',
    nameModern: '三回合·近身读心博弈',
    shortDesc: '强攻克架招、架招克轻功、轻功克强攻；观察对手起手破绽连克三合。',
    controlsHint: '每回合在倒计时内根据对手起手征兆选择克制招式',
    durationLabel: '18秒',
  },
  blade_intercept: {
    id: 'blade_intercept',
    attribute: 'combat',
    nameAncient: '凌空截刃·斩落暗器',
    nameModern: '精准拦截·凌空截击',
    shortDesc: '划动或点击斩落袭来的红色暗器，切勿误伤白色无辜器物。',
    controlsHint: '按住鼠标划过或直接点击红色目标斩落',
    durationLabel: '13秒',
  },

  // === Charm (3) ===
  heart_cards: {
    id: 'heart_cards',
    attribute: 'charm',
    nameAncient: '攻心为上·巧言牌局',
    nameModern: '攻心话术·三回合牌局',
    shortDesc: '观察对方每回合的心理防线与弱点，3 回合内打出克制话术击破心防。',
    controlsHint: '每回合从手牌中选择最切合弱点的 1 张互动牌',
    durationLabel: '22秒',
  },
  tavern_bluff: {
    id: 'tavern_bluff',
    attribute: 'charm',
    nameAncient: '酒桌博弈·廿一点试探',
    nameModern: '气场压制·廿一点博弈',
    shortDesc: '2 轮精简廿一点对决，可选择加码要牌、见好就收或虚张声势逼退对手。',
    controlsHint: '尽量接近但不超过 21 点，善用“虚张声势”迫使对手弃牌',
    durationLabel: '22秒',
  },
  rhythm_harmony: {
    id: 'rhythm_harmony',
    attribute: 'charm',
    nameAncient: '琴瑟和鸣·合拍共舞',
    nameModern: '默契节拍·双轨共舞',
    shortDesc: '跟随双轨节拍在音符落到金线时精准合拍，拉满默契与气场魅力。',
    controlsHint: '按 A / ←（左轨）与 L / →（右轨），或直接点击下方轨道键',
    durationLabel: '13秒',
  },
};

export const MINI_GAMES_BY_ATTRIBUTE: Record<CriticalCheckAttribute, MiniGameId[]> = {
  intelligence: ['sokoban', 'stealth_maze', 'four_in_a_row', 'balance_scale'],
  combat: ['bullet_dodge', 'stance_duel', 'blade_intercept'],
  charm: ['heart_cards', 'tavern_bluff', 'rhythm_harmony'],
};

export const ATTRIBUTE_LABELS: Record<CriticalCheckAttribute, string> = {
  combat: '武力 / 战力',
  intelligence: '智力 / 谋略',
  charm: '魅力 / 交际',
};

export const TIER_META: Record<
  CriticalCheckTier,
  { label: string; shortLabel: string; colorClass: string; barColor: string; summary: string }
> = {
  critical_fail: {
    label: '大失败',
    shortLabel: '大败',
    colorClass: 'text-rose-400',
    barColor: 'bg-rose-600',
    summary: '失策露怯，落入明显被动并付出额外代价',
  },
  fail: {
    label: '失败',
    shortLabel: '失败',
    colorClass: 'text-orange-400',
    barColor: 'bg-orange-500',
    summary: '棋差一着，未能压过对方，被迫退让或另寻他法',
  },
  draw: {
    label: '平手僵持',
    shortLabel: '平手',
    colorClass: 'text-amber-300',
    barColor: 'bg-amber-500',
    summary: '势均力敌、各有得失，双方陷入微妙胶着或换取折中条件',
  },
  success: {
    label: '成功',
    shortLabel: '成功',
    colorClass: 'text-emerald-400',
    barColor: 'bg-emerald-500',
    summary: '沉着破局，险中取胜，顺利达成此轮行动目标',
  },
  critical_success: {
    label: '大成功',
    shortLabel: '大胜',
    colorClass: 'text-sky-300',
    barColor: 'bg-sky-400',
    summary: '惊艳绝伦、以弱胜强，彻底掌控局面并赢得额外赞叹与收益',
  },
};

export function getMiniGameDisplayName(id: MiniGameId, flavor: 'ancient' | 'modern'): string {
  const meta = MINI_GAME_CATALOG[id];
  return flavor === 'ancient' ? meta.nameAncient : meta.nameModern;
}

export function inferWorldFlavor(state?: GameState | null): 'ancient' | 'modern' {
  if (!state) return 'modern';
  const profile = state.World_Setting_Profile;
  if (profile === 'ancient' || profile === 'cultivation') return 'ancient';
  const text = `${state.Template_Name || ''} ${state.World_Lore || ''} ${state.Location || ''}`;
  if (/(?:江湖|武林|大侠|皇宫|宗门|修仙|道长|王府|客栈|天龙|大理|少林|逍遥)/.test(text)) {
    return 'ancient';
  }
  return 'modern';
}

/**
 * Determine whether a (playerStat, targetThreshold) pair falls inside the
 * "Critical Threshold Zone" where outcome is probabilistic and a mini-game applies.
 * - Clearly dominant (e.g. 100 vs 80) -> 'auto_win' (no mini-game needed!)
 * - Hopelessly outclassed (e.g. 40 vs 80) -> 'auto_fail' (no mini-game needed!)
 * - Near threshold (e.g. 78 vs 80, or within ~[-22%, +18%]) -> 'critical'
 */
export function classifyThresholdBand(
  playerStat: number,
  targetThreshold: number
): 'auto_win' | 'critical' | 'auto_fail' {
  const safeTarget = Math.max(15, Number(targetThreshold) || 60);
  const safePlayer = Math.max(0, Number(playerStat) || 0);
  const upperBand = Math.max(10, Math.round(safeTarget * 0.18));
  const lowerBand = Math.max(14, Math.round(safeTarget * 0.24));

  if (safePlayer >= safeTarget + upperBand) return 'auto_win';
  if (safePlayer < safeTarget - lowerBand) return 'auto_fail';
  return 'critical';
}

/**
 * Convert mini-game score (0..100) into an effective stat shift normalized to targetThreshold.
 * - null (skipped mini-game): 0 shift
 * - 100 score: +22% of threshold (or at least +16 raw points)
 * - 75 score: +12%
 * - 50 score: +3%
 * - 20 score: -6%
 * - 0 score: -12%
 */
export function computeMiniGameBonusPoints(
  miniGameScore: number | null,
  targetThreshold: number
): number {
  if (miniGameScore === null || !Number.isFinite(miniGameScore)) return 0;
  const s = Math.max(0, Math.min(100, miniGameScore));
  const scale = Math.max(65, targetThreshold);
  // Piecewise smooth curve:
  // s=0 -> -0.12, s=40 -> 0, s=100 -> +0.23
  let pct = 0;
  if (s >= 40) {
    pct = ((s - 40) / 60) * 0.23;
  } else {
    pct = -((40 - s) / 40) * 0.12;
  }
  return Math.round(pct * scale * 10) / 10;
}

/**
 * Calculate 5-tier probability distribution (summing to 100) for a critical check.
 */
export function calculateCriticalProbabilities(
  playerStat: number,
  targetThreshold: number,
  miniGameScore: number | null = null
): CriticalCheckProbabilities {
  const safeTarget = Math.max(15, targetThreshold);
  const bonusPts = computeMiniGameBonusPoints(miniGameScore, safeTarget);
  const effectiveStat = playerStat + bonusPts;
  // Normalized margin: 0 when equal, +0.2 when 20% above target, -0.2 when 20% below
  const margin = (effectiveStat - safeTarget) / Math.max(40, safeTarget);

  // Smooth logistic curve centered near margin = 0
  // At margin = 0 (equal stats, no bonus):
  // critFail ~ 6%, fail ~ 24%, draw ~ 22%, success ~ 38%, critSuccess ~ 10%
  // (total win = 48%, non-loss = 70% — exciting and fair near threshold!)
  const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

  const winCenter = 1 / (1 + Math.exp(-(margin * 6.8 + 0.04)));
  const drawWeight = clamp(0.24 * Math.exp(-Math.pow(margin * 4.2, 2)), 0.06, 0.26);

  const nonDraw = 1 - drawWeight;
  const totalWin = clamp(nonDraw * winCenter, 0.06, nonDraw - 0.05);
  const totalLoss = Math.max(0.05, nonDraw - totalWin);

  const critWinRatio = clamp(0.18 + margin * 1.15 + (miniGameScore !== null && miniGameScore >= 85 ? 0.12 : 0), 0.06, 0.52);
  const critFailRatio = clamp(0.20 - margin * 1.05 + (miniGameScore !== null && miniGameScore < 20 ? 0.12 : 0), 0.05, 0.48);

  const raw = {
    critical_fail: totalLoss * critFailRatio * 100,
    fail: totalLoss * (1 - critFailRatio) * 100,
    draw: drawWeight * 100,
    success: totalWin * (1 - critWinRatio) * 100,
    critical_success: totalWin * critWinRatio * 100,
  };

  // Round to integers summing strictly to 100
  const keys: CriticalCheckTier[] = ['critical_fail', 'fail', 'draw', 'success', 'critical_success'];
  const floored: Record<CriticalCheckTier, number> = {
    critical_fail: Math.max(1, Math.floor(raw.critical_fail)),
    fail: Math.max(1, Math.floor(raw.fail)),
    draw: Math.max(2, Math.floor(raw.draw)),
    success: Math.max(1, Math.floor(raw.success)),
    critical_success: Math.max(1, Math.floor(raw.critical_success)),
  };
  let sum = keys.reduce((acc, k) => acc + floored[k], 0);
  const remainders = keys
    .map((k) => ({ k, rem: raw[k] - Math.floor(raw[k]) }))
    .sort((a, b) => b.rem - a.rem);

  let idx = 0;
  while (sum < 100) {
    floored[remainders[idx % remainders.length].k] += 1;
    sum += 1;
    idx += 1;
  }
  while (sum > 100) {
    const largest = keys.reduce((best, k) => (floored[k] > floored[best] ? k : best), 'success' as CriticalCheckTier);
    if (floored[largest] > 1) {
      floored[largest] -= 1;
      sum -= 1;
    } else {
      break;
    }
  }

  return {
    ...floored,
    winRate: floored.success + floored.critical_success,
    nonLossRate: floored.draw + floored.success + floored.critical_success,
  };
}

export function rollCriticalCheckOutcome(
  config: CriticalCheckConfig,
  miniGameScore: number | null,
  miniGameNote: string = '',
  rollFn: () => number = Math.random
): CriticalCheckResult {
  const finalProbabilities = calculateCriticalProbabilities(
    config.playerStat,
    config.targetThreshold,
    miniGameScore
  );
  const rollValue = Math.max(0, Math.min(99.99, Math.round(rollFn() * 10000) / 100));

  let cursor = 0;
  let tier: CriticalCheckTier = 'success';
  const order: CriticalCheckTier[] = ['critical_fail', 'fail', 'draw', 'success', 'critical_success'];
  for (const t of order) {
    cursor += finalProbabilities[t];
    if (rollValue < cursor || t === 'critical_success') {
      tier = t;
      break;
    }
  }

  const bonusPts = computeMiniGameBonusPoints(miniGameScore, config.targetThreshold);
  return {
    config,
    playedMiniGame: miniGameScore !== null,
    miniGameScore,
    miniGameNote,
    finalProbabilities,
    rollValue,
    tier,
    tierLabel: TIER_META[tier].label,
    effectiveStatAfterBonus: Math.round((config.playerStat + bonusPts) * 10) / 10,
  };
}

/**
 * Randomly pick a mini-game from the attribute pool, avoiding the most recently played game.
 */
export function pickRandomMiniGame(
  attribute: CriticalCheckAttribute,
  lastPlayedId?: MiniGameId | null,
  rng: () => number = Math.random
): MiniGameId {
  const pool = MINI_GAMES_BY_ATTRIBUTE[attribute];
  const filtered = pool.length > 1 && lastPlayedId ? pool.filter((id) => id !== lastPlayedId) : pool;
  const idx = Math.floor(rng() * filtered.length);
  return filtered[Math.max(0, Math.min(filtered.length - 1, idx))];
}

// === Intent regexes for live turn critical-threshold detection ===
const COMBAT_INTENT_REGEX =
  /(?:动手|出招|交手|单挑|切磋|比武|迎战|硬刚|强闯|制服|击退|击败|打败|搏斗|拼命|格挡|反击|暗算|刺杀|突围|截击|决斗|拔剑|运功逼退|对掌|抢夺|硬抢|一战|过招)/;
const INTEL_INTENT_REGEX =
  /(?:识破|推理|拆穿|破译|破解|解谜|破阵|潜入|偷听|窃听|暗查|设局|布局|反制|算计|博弈|谈判|辩论|对质|套话|查账|伪造|反跟踪|策划|推演|解开机关|演戏骗过)/;
const CHARM_INTENT_REGEX =
  /(?:告白|表白|求婚|撩|魅惑|挑逗|调情|说服|劝说|拉拢|收服|俘获|安抚|敬酒|共舞|搭讪|邀约|攻心|示好|哄|倾诉|亲吻|拥抱|推倒|让她屈服|让她动心|确立关系)/;

function getProtagonistStat(state: GameState, attr: CriticalCheckAttribute): number {
  if (attr === 'combat') {
    return Number(state.Protagonist?.PowerSystem?.CombatPower ?? 100);
  }
  if (attr === 'intelligence') {
    return Number(state.Protagonist?.Intelligence ?? state.Player_Stats?.Intelligence ?? 60);
  }
  return Number(state.Protagonist?.Charm ?? state.Player_Stats?.Charm ?? 60);
}

function getCharacterResistanceThreshold(
  char: GameState['Characters'][number],
  attr: CriticalCheckAttribute
): number {
  if (attr === 'combat') {
    return Math.max(20, Number(char.PowerSystem?.CombatPower ?? 95));
  }
  if (attr === 'intelligence') {
    return Math.max(35, Number(char.Intelligence ?? 72));
  }
  // Charm resistance scales down smoothly as affection/corruption rises
  const aff = Number(char.Affection ?? 20);
  const cor = Number(char.Corruption ?? 0);
  const baseCharm = Number(char.Charm ?? 75);
  const resist = Math.round(baseCharm * 0.85 + 22 - aff * 0.28 - cor * 0.22);
  return Math.max(35, Math.min(110, resist));
}

function eventMatchesInput(ev: WorldEventNode, text: string, location: string): boolean {
  const hay = `${text} ${location}`;
  if (ev.title && text.includes(ev.title.slice(0, 4))) return true;
  if (ev.attachedCharacter && text.includes(ev.attachedCharacter)) return true;
  if ((ev.involvedCharacters || []).some((n) => n && text.includes(n))) return true;
  if (ev.location && location && (location.includes(ev.location) || ev.location.includes(location))) return true;
  if ((ev.conditions?.requiredLocationKeywords || []).some((kw) => kw && hay.includes(kw))) return true;
  return false;
}

/**
 * Inspect the player's action text + current GameState to decide whether
 * this turn triggers a Critical Threshold Check (near threshold ONLY!).
 */
export function detectCriticalCheckContext(
  state: GameState | null | undefined,
  actionText: string,
  lastMiniGameId?: MiniGameId | null,
  rng: () => number = Math.random
): CriticalCheckConfig | null {
  if (!state) return null;
  const cleanText = String(actionText || '').trim();
  if (!cleanText || cleanText.length < 2) return null;

  // Ignore purely passive / navigation / sleep / daily routine commands
  if (/^(?:睡觉|休息|原地等待|跳过|查看|打开|请假|日常日程：)/.test(cleanText)) {
    return null;
  }

  const flavor = inferWorldFlavor(state);
  const currentLocation = String(state.Location || '');
  const completedIds = new Set((state.Completed_Events || []).map((e) => e.id));

  // 1) Check intent attribute priorities
  const wantsCombat = COMBAT_INTENT_REGEX.test(cleanText);
  const wantsIntel = INTEL_INTENT_REGEX.test(cleanText);
  const wantsCharm = CHARM_INTENT_REGEX.test(cleanText);

  const intentAttrs: CriticalCheckAttribute[] = [];
  if (wantsCombat) intentAttrs.push('combat');
  if (wantsIntel) intentAttrs.push('intelligence');
  if (wantsCharm) intentAttrs.push('charm');

  // 2) First inspect active/foreshadowed world events with explicit stat thresholds
  const activeEvents = (state.World_Events || []).filter(
    (e) => e && (e.status === 'foreshadowed' || e.status === 'in_progress' || e.status === 'latent')
  );

  for (const ev of activeEvents) {
    const c = ev.conditions || {};
    if (c.requiredCompletedEvents?.length && !c.requiredCompletedEvents.every((id) => completedIds.has(id))) {
      continue;
    }
    if (!eventMatchesInput(ev, cleanText, currentLocation)) continue;

    const checks: Array<{ attr: CriticalCheckAttribute; threshold: number }> = [];
    if (typeof c.minProtagonistPower === 'number' && c.minProtagonistPower > 0 && (wantsCombat || intentAttrs.length === 0)) {
      checks.push({ attr: 'combat', threshold: c.minProtagonistPower });
    }
    if (typeof c.minIntelligence === 'number' && c.minIntelligence > 0 && (wantsIntel || intentAttrs.length === 0)) {
      checks.push({ attr: 'intelligence', threshold: c.minIntelligence });
    }
    if (typeof c.minCharm === 'number' && c.minCharm > 0 && (wantsCharm || intentAttrs.length === 0)) {
      checks.push({ attr: 'charm', threshold: c.minCharm });
    }

    for (const chk of checks) {
      const playerStat = getProtagonistStat(state, chk.attr);
      const band = classifyThresholdBand(playerStat, chk.threshold);
      if (band === 'critical') {
        const miniGameId = pickRandomMiniGame(chk.attr, lastMiniGameId, rng);
        return {
          id: `chk_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          attribute: chk.attr,
          attributeLabel: ATTRIBUTE_LABELS[chk.attr],
          playerStat,
          targetThreshold: chk.threshold,
          targetName: ev.attachedCharacter || ev.title,
          contextTitle: `事件临界判别：${ev.title}`,
          actionSummary: cleanText.slice(0, 60),
          relatedEventId: ev.id,
          miniGameId,
          difficulty: playerStat < chk.threshold ? 'hard' : 'normal',
          worldFlavor: flavor,
          baseProbabilities: calculateCriticalProbabilities(playerStat, chk.threshold, null),
        };
      }
    }
  }

  // 3) Next check on-scene active characters / named targets when player initiates a contest
  if (intentAttrs.length === 0) return null;

  const primaryAttr = intentAttrs[0];
  const aliveChars = (state.Characters || []).filter((c) => c && !c.IsDead && c.Status !== 'Dead');
  const mentionedChar = aliveChars.find(
    (c) => cleanText.includes(c.Name) || (c.Aliases || []).some((a) => a && cleanText.includes(a))
  );
  const activeSceneChars = aliveChars.filter((c) => c.Status === 'Active');

  let targetChar = mentionedChar;
  if (!targetChar && activeSceneChars.length > 0) {
    if (primaryAttr === 'combat') {
      // Pick strongest active character in scene as potential opponent
      targetChar = [...activeSceneChars].sort(
        (a, b) => Number(b.PowerSystem?.CombatPower ?? 0) - Number(a.PowerSystem?.CombatPower ?? 0)
      )[0];
    } else {
      targetChar = activeSceneChars[0];
    }
  }

  if (!targetChar) return null;

  const playerStat = getProtagonistStat(state, primaryAttr);
  const targetThreshold = getCharacterResistanceThreshold(targetChar, primaryAttr);
  const band = classifyThresholdBand(playerStat, targetThreshold);
  if (band !== 'critical') {
    // Crushing win or hopeless gap -> no mini-game!
    return null;
  }

  const miniGameId = pickRandomMiniGame(primaryAttr, lastMiniGameId, rng);
  return {
    id: `chk_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    attribute: primaryAttr,
    attributeLabel: ATTRIBUTE_LABELS[primaryAttr],
    playerStat,
    targetThreshold,
    targetName: targetChar.Name,
    contextTitle: `${ATTRIBUTE_LABELS[primaryAttr]}临界交锋 · 对阵 ${targetChar.Name}`,
    actionSummary: cleanText.slice(0, 60),
    miniGameId,
    difficulty: playerStat < targetThreshold ? 'hard' : 'normal',
    worldFlavor: flavor,
    baseProbabilities: calculateCriticalProbabilities(playerStat, targetThreshold, null),
  };
}

/**
 * Format a compact structured directive appended to userInput for backend pipeline & narrative AI.
 */
export function formatCriticalCheckDirective(result: CriticalCheckResult): string {
  const { config } = result;
  const gameName = getMiniGameDisplayName(config.miniGameId, config.worldFlavor);
  const scorePart = result.playedMiniGame && result.miniGameScore !== null
    ? `小游戏「${gameName}」得分 ${result.miniGameScore}/100`
    : '跳过小游戏直接掷骰';
  const eventTag = config.relatedEventId ? `|eventId=${config.relatedEventId}` : '';
  return (
    `\n[临界判别结算|attr=${config.attribute}|tier=${result.tier}|stat=${config.playerStat}|target=${config.targetThreshold}|effective=${result.effectiveStatAfterBonus}|score=${result.miniGameScore ?? -1}|winRate=${result.finalProbabilities.winRate}%${eventTag}]\n` +
    `（系统判定铁律：本次「${config.contextTitle}」处于临界区间，主角${config.attributeLabel} ${config.playerStat} vs 门槛 ${config.targetThreshold}，经${scorePart}修正后胜率 ${result.finalProbabilities.winRate}%，最终骰出【${result.tierLabel}】——${TIER_META[result.tier].summary}。正文与状态结算必须严格按【${result.tierLabel}】演绎，不得违背此判定结果！）`
  );
}

export interface ParsedCriticalCheckDirective {
  attribute: CriticalCheckAttribute;
  tier: CriticalCheckTier;
  playerStat: number;
  targetThreshold: number;
  effectiveStat: number;
  score: number | null;
  winRate: number;
  relatedEventId?: string;
}

export function parseCriticalCheckDirective(input: string): ParsedCriticalCheckDirective | null {
  if (!input) return null;
  const m = input.match(/\[临界判别结算\|([^\]]+)\]/);
  if (!m) return null;
  const kv: Record<string, string> = {};
  for (const part of m[1].split('|')) {
    const eq = part.indexOf('=');
    if (eq > 0) {
      kv[part.slice(0, eq).trim()] = part.slice(eq + 1).trim();
    }
  }
  const attr = kv.attr as CriticalCheckAttribute;
  const tier = kv.tier as CriticalCheckTier;
  if (!['combat', 'intelligence', 'charm'].includes(attr)) return null;
  if (!['critical_fail', 'fail', 'draw', 'success', 'critical_success'].includes(tier)) return null;

  const rawScore = Number(kv.score);
  return {
    attribute: attr,
    tier,
    playerStat: Number(kv.stat) || 0,
    targetThreshold: Number(kv.target) || 0,
    effectiveStat: Number(kv.effective) || Number(kv.stat) || 0,
    score: Number.isFinite(rawScore) && rawScore >= 0 ? rawScore : null,
    winRate: parseInt(kv.winRate || '50', 10) || 50,
    relatedEventId: kv.eventId || undefined,
  };
}
