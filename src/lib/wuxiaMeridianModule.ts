import {
  AuxiliaryModuleStatus,
  ExternalArtCategory,
  ExternalMartialArt,
  FusedMeridianVein,
  GameState,
  InnerArtTemplate,
  MartialElixirOrTreasure,
  MeridianChannel,
  MeridianDialogueUpdate,
  ModuleActionSideEffects,
  Protagonist,
  QiAffinityType,
  Skill,
  SpecialBodyTrait,
  WorldAuxiliaryModule,
  WorldEventNode,
  WuxiaMeridianModuleData,
} from '../types';

export const MERIDIAN_STAGE_LABELS: Record<number, string> = {
  0: '阶段0 · 未启蒙（经脉闭塞，尚未踏入武道）',
  1: '阶段1 · 初通气感（可打坐吐纳与打通十二正经）',
  2: '阶段2 · 经脉贯通（开放外功习练、升级与奇经八脉冲击）',
  3: '阶段3 · 混修与改脉（支持多门内功混修、特殊功法改脉与服食丹药奇物）',
  4: '阶段4 · 融会贯通（可将多门内功融合成全新专属脉络，登峰造极）',
};

export const QI_AFFINITY_LIST: QiAffinityType[] = [
  '中正',
  '阳刚',
  '阴柔',
  '寒毒',
  '奇诡',
  '混元无相',
];

export const EXTERNAL_ART_CATEGORIES: ExternalArtCategory[] = [
  '拳掌',
  '剑法',
  '刀法',
  '指法',
  '轻功',
  '枪棍',
  '奇门',
];

function cloneMod(mod: WorldAuxiliaryModule): WorldAuxiliaryModule {
  return structuredClone(mod);
}

/**
 * Computes martial realm name dynamically from maxInternalQi & opened meridians.
 */
export function computeMartialRealm(md: WuxiaMeridianModuleData): string {
  const openedCount = md.meridians.filter((m) => m.status === 'opened' || m.status === 'altered').length;
  const fusedCount = md.fusedVeins.length;
  const cap = md.maxInternalQi;
  if (cap >= 1200 && fusedCount >= 1 && openedCount >= 12) return '陆地神仙 · 融脉归真';
  if (cap >= 800 && openedCount >= 10) return '绝顶宗师 · 奇经贯通';
  if (cap >= 480 && openedCount >= 7) return '一流高手 · 任督初开';
  if (cap >= 240 && openedCount >= 4) return '二流好手 · 真气盈脉';
  if (cap >= 100 && openedCount >= 1) return '三流入室 · 初通气感';
  return '初窥门径 · 炼精化气';
}

/**
 * Evaluates current mixed inner-art synergy / conflict state when cultivating multiple inner arts.
 */
export function computeInnerArtHarmony(md: WuxiaMeridianModuleData): {
  activeArts: InnerArtTemplate[];
  isMixedCultivation: boolean;
  harmonyPct: number; // 0..100
  conflictRiskLabel: string;
  qiGainPerHourTotal: number;
  hasInclusiveBridge: boolean;
} {
  const activeArts = md.innerArts.filter((a) => a.unlocked !== false && a.active);
  const hasInclusiveBridge =
    activeArts.some((a) => a.archetype === 'inclusive_bridge' || a.affinity === '混元无相') ||
    md.fusedVeins.length > 0;
  const isMixedCultivation = activeArts.length >= 2;

  const uniqueAffinities = new Set(activeArts.map((a) => a.affinity));
  let harmonyPct = 100;
  if (isMixedCultivation) {
    // Conflicting elemental pairs (阳刚 vs 阴柔/寒毒) reduce harmony unless bridged or fused
    const hasYang = uniqueAffinities.has('阳刚');
    const hasYinOrCold = uniqueAffinities.has('阴柔') || uniqueAffinities.has('寒毒');
    const basePenalty = (uniqueAffinities.size - 1) * 14 + (hasYang && hasYinOrCold ? 18 : 0);
    const bridgeRelief = hasInclusiveBridge ? 26 : 0;
    const talentRelief = Math.round((md.martialTalent - 50) * 0.35);
    const fusedRelief = md.fusedVeins.length * 15;
    harmonyPct = Math.max(30, Math.min(100, 100 - basePenalty + bridgeRelief + talentRelief + fusedRelief));
  }

  const conflictRiskLabel =
    !isMixedCultivation
      ? '单脉专修 · 真气纯粹'
      : harmonyPct >= 85
        ? '多脉相济 · 混修顺畅'
        : harmonyPct >= 65
          ? '真气微冲 · 可借打坐调和或融会贯通'
          : '寒热相激 · 建议修习兼容心法或尽早融会贯通';

  const traitQiBonus = md.specialTraits.reduce((s, t) => s + (t.qiGainBonusPct || 0), 0);
  const basePerHour =
    activeArts.length > 0
      ? activeArts.reduce((sum, a) => sum + a.qiGainPerHour * (1 + (a.level - 1) * 0.14), 0) *
        (activeArts.length > 1 ? 0.82 : 1)
      : 8;
  const qiGainPerHourTotal = Math.max(
    6,
    Math.round(basePerHour * (0.65 + (harmonyPct / 100) * 0.45) * (1 + traitQiBonus / 100) * 10) / 10
  );

  return {
    activeArts,
    isMixedCultivation,
    harmonyPct,
    conflictRiskLabel,
    qiGainPerHourTotal,
    hasInclusiveBridge,
  };
}

export interface ExternalArtLearningRateInfo {
  proficiencyPerSession: number;
  multiplier: number;
  speedLabel: string;
  factors: Array<{ label: string; bonusPct: number }>;
}

/**
 * Calculates how quickly the protagonist can learn or upgrade an External Martial Art.
 * Driven transparently by:
 * 1) Protagonist Talent + Intelligence
 * 2) Active Inner Arts & their levels (matching affinity + inclusive bridge archetype like 小无相-style!)
 * 3) Synergy with already learned related external arts (same category or linked synergyArtIds)
 * 4) Opened meridians & Fused Meridian Veins
 */
export function computeExternalArtLearningRate(
  art: ExternalMartialArt,
  md: WuxiaMeridianModuleData,
  gameState?: GameState
): ExternalArtLearningRateInfo {
  const factors: Array<{ label: string; bonusPct: number }> = [];
  let bonusPct = 0;

  // 1. Martial Talent + Protagonist Intelligence
  const protIntel = Number(gameState?.Protagonist?.Intelligence ?? gameState?.Player_Stats?.Intelligence ?? 65);
  const talentScore = Math.round(md.martialTalent * 0.65 + protIntel * 0.35);
  const talentPct = Math.round((talentScore - 50) * 0.9);
  if (talentPct !== 0) {
    factors.push({ label: `悟性天赋 (${md.martialTalent}) 与智力 (${protIntel})`, bonusPct: talentPct });
    bonusPct += talentPct;
  }

  // 2. Active Inner Arts: level bonus + affinity match + inclusive bridge universal accelerator
  const activeInner = md.innerArts.filter((a) => a.unlocked !== false && a.active);
  let innerMatchPct = 0;
  let inclusivePct = 0;
  for (const ia of activeInner) {
    const lvScale = 1 + (ia.level - 1) * 0.18;
    if (ia.archetype === 'inclusive_bridge' || ia.affinity === '混元无相') {
      inclusivePct += Math.round(ia.externalLearningBonusPct * lvScale);
    } else if (ia.affinity === art.preferredAffinity || art.preferredAffinity === '中正') {
      innerMatchPct += Math.round((14 + ia.externalLearningBonusPct * 0.6) * lvScale);
    } else {
      innerMatchPct += Math.round(ia.level * 3);
    }
  }
  if (inclusivePct > 0) {
    factors.push({ label: '兼容型内功法门万法相通加成', bonusPct: inclusivePct });
    bonusPct += inclusivePct;
  }
  if (innerMatchPct > 0) {
    factors.push({ label: `在修内功契合与等级加成 (${activeInner.length}门)`, bonusPct: innerMatchPct });
    bonusPct += innerMatchPct;
  }

  // 3. Related External Arts synergy (explicit synergyArtIds OR same category mastery)
  const learnedOthers = md.externalArts.filter((other) => other.unlocked !== false && other.learned && other.id !== art.id);
  let synergyPct = 0;
  const directMatches = learnedOthers.filter((o) => (art.synergyArtIds || []).includes(o.id));
  const sameCatMatches = learnedOthers.filter(
    (o) => o.category === art.category && !directMatches.some((d) => d.id === o.id)
  );
  if (directMatches.length > 0) {
    const val = directMatches.reduce((s, d) => s + 18 + d.level * 3, 0);
    synergyPct += val;
    factors.push({
      label: `关联外功触类旁通 (${directMatches.map((d) => d.name).join('、')})`,
      bonusPct: val,
    });
  }
  if (sameCatMatches.length > 0) {
    const val = Math.min(30, sameCatMatches.reduce((s, d) => s + 8 + d.level * 2, 0));
    synergyPct += val;
    factors.push({ label: `同系「${art.category}」武学底蕴`, bonusPct: val });
  }
  bonusPct += synergyPct;

  // 4. Opened Meridians & Fused New Veins
  const openedCount = md.meridians.filter((m) => m.status === 'opened' || m.status === 'altered').length;
  const meridianPct = Math.min(36, openedCount * 3);
  if (meridianPct > 0) {
    factors.push({ label: `已通经脉行气效率 (${openedCount}条)`, bonusPct: meridianPct });
    bonusPct += meridianPct;
  }
  const fusedPct = md.fusedVeins.reduce((s, v) => s + v.externalLearningBonusPct, 0);
  if (fusedPct > 0) {
    factors.push({ label: `融会贯通新脉络加成 (${md.fusedVeins.length}条)`, bonusPct: fusedPct });
    bonusPct += fusedPct;
  }

  const multiplier = Math.max(0.5, Math.round((1 + bonusPct / 100) * 100) / 100);
  const baseGain = 26 / Math.max(0.6, art.difficulty);
  const proficiencyPerSession = Math.max(8, Math.round(baseGain * multiplier));
  const speedLabel =
    multiplier >= 2.0
      ? '一日千里'
      : multiplier >= 1.45
        ? '融汇神速'
        : multiplier >= 1.1
          ? '稳步精进'
          : '勤修苦练';

  return {
    proficiencyPerSession,
    multiplier,
    speedLabel,
    factors,
  };
}

export function computeTotalMartialPowerBonus(md: WuxiaMeridianModuleData): number {
  const fromExternal = md.externalArts
    .filter((a) => a.unlocked !== false && a.learned)
    .reduce((s, a) => s + a.level * a.powerPerLevel, 0);
  const fromFused = md.fusedVeins.reduce((s, v) => s + v.combatPowerBonus, 0);
  const fromTraits = md.specialTraits.reduce((s, t) => s + (t.powerBonus || 0), 0);
  const fromQi = Math.floor(md.maxInternalQi / 60);
  return fromExternal + fromFused + fromTraits + fromQi;
}

export function syncMeridianModuleSummary(mod: WorldAuxiliaryModule): WorldAuxiliaryModule {
  const md = mod.meridianData;
  if (!md) return mod;
  md.realmName = computeMartialRealm(md);
  const opened = md.meridians.filter((m) => m.status === 'opened' || m.status === 'altered').length;
  const totalPower = computeTotalMartialPowerBonus(md);
  const learnedExt = md.externalArts.filter((a) => a.unlocked !== false && a.learned).length;

  return {
    ...mod,
    metrics: [
      {
        id: 'wx_qi',
        label: '内力修为',
        value: Math.round(md.internalQi),
        maxValue: Math.round(md.maxInternalQi),
        unit: '点',
        category: 'cultivation',
        visibleFromStage: 1,
      },
      {
        id: 'wx_meridians',
        label: '贯通经脉',
        value: opened,
        maxValue: md.meridians.length,
        unit: '条',
        category: 'cultivation',
        visibleFromStage: 1,
      },
      {
        id: 'wx_power',
        label: '武学实增武力',
        value: totalPower,
        unit: '点',
        category: 'military',
        visibleFromStage: 2,
      },
      {
        id: 'wx_ext_arts',
        label: '已修外功',
        value: learnedExt,
        maxValue: md.externalArts.length,
        unit: '门',
        category: 'cultivation',
        visibleFromStage: 2,
      },
      {
        id: 'wx_fused',
        label: '融合新脉络',
        value: md.fusedVeins.length,
        unit: '条',
        category: 'cultivation',
        visibleFromStage: 4,
      },
    ],
  };
}

export function createWuxiaMeridianModulePrototype(
  initialStage: 0 | 1 | 2 | 3 | 4 = 2
): WorldAuxiliaryModule {
  const status: AuxiliaryModuleStatus =
    initialStage === 0 ? 'locked' : initialStage >= 3 ? 'active' : 'partial';

  // Real anatomical Wuxia meridians: Primary 12 (key channels) + Extraordinary 8
  const meridians: MeridianChannel[] = [
    // 十二正经代表主脉
    { id: 'm_lung', name: '手太阴肺经', group: 'primary_12', description: '吐纳行气之始，决定呼吸绵长与内力回复。', status: 'opened', progress: 100, qiCapBonus: 35, x: 34, y: 26 },
    { id: 'm_large_intestine', name: '手阳明大肠经', group: 'primary_12', description: '双臂发劲主道，增益拳掌剑招外放劲力。', status: 'opening', progress: 45, qiCapBonus: 35, x: 24, y: 34 },
    { id: 'm_stomach', name: '足阳明胃经', group: 'primary_12', description: '后天水谷精微之海，提升丹药吸收与体魄恢复。', status: 'blocked', progress: 0, qiCapBonus: 40, x: 42, y: 50 },
    { id: 'm_spleen', name: '足太阴脾经', group: 'primary_12', description: '运化气血根基，稳固混修真气时的下盘承载。', status: 'blocked', progress: 0, qiCapBonus: 40, x: 58, y: 50 },
    { id: 'm_heart', name: '手少阴心经', group: 'primary_12', description: '心脉主神明，贯通后大幅提升临敌反应与心境定力。', status: 'blocked', progress: 0, qiCapBonus: 45, x: 64, y: 28 },
    { id: 'm_pericardium', name: '手厥阴心包经', group: 'primary_12', description: '护心要道，抵御寒毒反噬与走火入魔之险。', status: 'blocked', progress: 0, qiCapBonus: 45, x: 74, y: 36 },
    { id: 'm_kidney', name: '足少阴肾经', group: 'primary_12', description: '先天元气所藏，打通后内力上限显著跃升。', status: 'blocked', progress: 0, qiCapBonus: 55, x: 44, y: 74 },
    { id: 'm_liver', name: '足厥阴肝经', group: 'primary_12', description: '主筋脉柔韧与爆发，显著增益轻功身法与连击速度。', status: 'blocked', progress: 0, qiCapBonus: 50, x: 56, y: 74 },
    // 奇经八脉
    { id: 'm_ren', name: '任脉（阴脉之海）', group: 'extraordinary_8', description: '行于腹中线，贯通后可汇纳诸阴经真气，是小周天基石。', status: 'blocked', progress: 0, qiCapBonus: 90, x: 50, y: 40 },
    { id: 'm_du', name: '督脉（阳脉之海）', group: 'extraordinary_8', description: '循背脊直上百会，与任脉齐通则成小周天生生不息。', status: 'blocked', progress: 0, qiCapBonus: 95, x: 50, y: 16 },
    { id: 'm_chong', name: '冲脉（十二经之海）', group: 'extraordinary_8', description: '贯穿气血要冲，最宜承载特殊内功改道与多脉融合。', status: 'blocked', progress: 0, qiCapBonus: 110, x: 50, y: 58 },
    { id: 'm_dai', name: '带脉', group: 'extraordinary_8', description: '横束腰腹诸经，贯通后可统摄多门异种内力不致散逸。', status: 'blocked', progress: 0, qiCapBonus: 85, x: 50, y: 65 },
    { id: 'm_yinwei', name: '阴维脉', group: 'extraordinary_8', description: '维系诸阴经脉络，阴柔/寒毒类内功改脉常用通道。', status: 'blocked', progress: 0, qiCapBonus: 80, x: 35, y: 62 },
    { id: 'm_yangwei', name: '阳维脉', group: 'extraordinary_8', description: '维系诸阳经脉络，阳刚护体真气贯通之关键。', status: 'blocked', progress: 0, qiCapBonus: 80, x: 65, y: 62 },
    { id: 'm_yinqiao', name: '阴跷脉', group: 'extraordinary_8', description: '起于足跟循内侧上行，主步法腾挪与闪避身法。', status: 'blocked', progress: 0, qiCapBonus: 75, x: 40, y: 88 },
    { id: 'm_yangqiao', name: '阳跷脉', group: 'extraordinary_8', description: '起于足外侧直贯肩颈，主纵跃爆发与长距奔袭。', status: 'blocked', progress: 0, qiCapBonus: 75, x: 60, y: 88 },
  ];

  // Strictly generic template slots (NO canon-specific named arts hardcoded; ready for per-template import!)
  const innerArts: InnerArtTemplate[] = [
    {
      id: 'inner_tpl_base',
      name: '【模板槽】中正培元吐纳心法',
      tierLabel: '基础内功模板',
      affinity: '中正',
      archetype: 'standard',
      description: '通用打坐吐纳与稳固丹田的内功模板，后续可按具体武侠剧本替换为对应门派正宗心法。',
      level: 2,
      maxLevel: 10,
      exp: 20,
      active: true,
      qiGainPerHour: 16,
      externalLearningBonusPct: 12,
      isTemplatePlaceholder: true,
    },
    {
      id: 'inner_tpl_inclusive',
      name: '【模板槽】无相包容型内功模板',
      tierLabel: '高兼容催动模板',
      affinity: '混元无相',
      archetype: 'inclusive_bridge',
      description: '通用高兼容型心法模板（可模拟小无相类特性）：显著加速各类不同门派外功学习，并大幅缓和混修多门内功时的真气冲突。',
      level: 1,
      maxLevel: 10,
      exp: 0,
      active: false,
      qiGainPerHour: 18,
      externalLearningBonusPct: 42,
      isTemplatePlaceholder: true,
    },
    {
      id: 'inner_tpl_rewrite',
      name: '【模板槽】异脉改道型内功模板',
      tierLabel: '特殊改脉模板',
      affinity: '阴柔',
      archetype: 'meridian_rewrite',
      description: '通用特殊改脉内功模板：修习至 Lv.2 及以上可逆转/改写指定经脉（如冲脉、阴维脉）的运行轨迹，赋予额外内力容量与特殊脉象。',
      level: 1,
      maxLevel: 10,
      exp: 0,
      active: false,
      qiGainPerHour: 22,
      externalLearningBonusPct: 16,
      rewriteMeridianIds: ['m_chong', 'm_yinwei'],
      rewriteEffectLabel: '逆运周天·经脉扩容 +40 内力上限',
      isTemplatePlaceholder: true,
    },
  ];

  const externalArts: ExternalMartialArt[] = [
    {
      id: 'ext_tpl_palm',
      name: '【模板槽】基础搏击拳掌',
      category: '拳掌',
      preferredAffinity: '中正',
      description: '通用入门外功模板，修习升级后直接提升角色实际武力并同步写入技能栏（Skills）。',
      level: 1,
      maxLevel: 10,
      proficiency: 30,
      learned: true,
      powerPerLevel: 3,
      difficulty: 0.9,
      synergyArtIds: ['ext_tpl_finger'],
      linkedSkillName: '基础搏击拳掌',
      isTemplatePlaceholder: true,
    },
    {
      id: 'ext_tpl_finger',
      name: '【模板槽】凌厉指剑外功',
      category: '指法',
      preferredAffinity: '阴柔',
      description: '高阶外功模板，需较强内力与悟性支撑；若已学拳掌底蕴或运转兼容型内功则习得极快。',
      level: 0,
      maxLevel: 10,
      proficiency: 0,
      learned: false,
      powerPerLevel: 5,
      difficulty: 1.35,
      synergyArtIds: ['ext_tpl_palm'],
      linkedSkillName: '凌厉指剑外功',
      isTemplatePlaceholder: true,
    },
    {
      id: 'ext_tpl_qinggong',
      name: '【模板槽】踏步身法轻功',
      category: '轻功',
      preferredAffinity: '混元无相',
      description: '通用身法轻功模板，修习升级同步提升实战武力、闪避与江湖赶路能力。',
      level: 0,
      maxLevel: 10,
      proficiency: 0,
      learned: false,
      powerPerLevel: 4,
      difficulty: 1.1,
      linkedSkillName: '踏步身法轻功',
      isTemplatePlaceholder: true,
    },
  ];

  const elixirs: MartialElixirOrTreasure[] = [
    {
      id: 'elix_tpl_pill',
      name: '【模板槽】培元聚气丹',
      kind: 'elixir',
      quantity: 2,
      description: '常规炼丹/灵药模板：服用后立即增补内力并永久拓宽少许内力上限，助益冲穴破境。',
      qiInstantGain: 45,
      maxQiBonus: 30,
      meridianBreakthroughBoost: 35,
      isTemplatePlaceholder: true,
    },
    {
      id: 'elix_tpl_poison_immune',
      name: '【模板槽】避毒异兽奇物（百毒不侵原型）',
      kind: 'exotic_treasure',
      quantity: 1,
      description: '奇物吞服原型模板（如天龙莽牯朱蛤类机制）：大幅增涨内力并赋予永久「百毒不侵」特殊体质。',
      qiInstantGain: 80,
      maxQiBonus: 65,
      grantsTrait: {
        name: '百毒不侵之躯',
        effect: '免疫绝大多数江湖奇毒与瘴气侵蚀，内力修炼效率 +10%',
        qiGainBonusPct: 10,
        powerBonus: 6,
        poisonImmunity: true,
      },
      isTemplatePlaceholder: true,
    },
    {
      id: 'elix_tpl_cold_venom',
      name: '【模板槽】极寒异虫奇物（寒毒内力原型）',
      kind: 'exotic_treasure',
      quantity: 1,
      description: '异种奇物原型模板（如冰蚕类机制）：服食后永久解锁「寒毒」真气属性并大幅提升战力。',
      qiInstantGain: 90,
      maxQiBonus: 80,
      grantsTrait: {
        name: '极寒玄毒真气',
        effect: '解锁「寒毒」内力属性，招式附带阴寒侵骨之效，实战武力 +10',
        unlockedAffinity: '寒毒',
        qiGainBonusPct: 12,
        powerBonus: 10,
      },
      isTemplatePlaceholder: true,
    },
  ];

  const baseModule: WorldAuxiliaryModule = {
    id: 'mod_wuxia_meridian',
    title: '武侠经脉与武学修炼体系',
    subtitle: '实景经脉图 · 耗时打坐修炼 · 特殊内功改脉 · 混修融会贯通 · 外功技能双射 · 丹药奇物',
    category: 'martial_meridian',
    summary:
      '以真实十二正经与奇经八脉为骨架的通用武侠修炼模板（未预设具体小说功法，可随时导入剧本专属功法与奇物）。支持耗费时间打坐冲脉、多门内功混修与融会贯通铸就新脉络、受悟性/内功/关联外功影响的外功学习加速（与角色 Skills 与实际武力双射），以及丹药奇物特效。',
    accentColor: 'violet',
    status,
    hiddenWhileLocked: false,
    currentStage: initialStage,
    unlockCondition: {
      requiredFlags: ['Wuxia_Meridian_Awakened'],
      description: '获得武学启蒙或打通初阶气感（Flag: Wuxia_Meridian_Awakened）后开启',
    },
    stages: [
      {
        stageIndex: 1,
        title: '初通气感 · 吐纳行气',
        description: '可查看人体经脉图谱，通过耗费时间打坐吐纳提升内力并打通十二正经。',
        statusWhenReached: 'partial',
        unlockCondition: { requiredFlags: ['Wuxia_Meridian_Awakened'], description: '初习吐纳感应丹田真气' },
        unlockedCapabilities: ['meditate', 'primary_meridians'],
      },
      {
        stageIndex: 2,
        title: '经脉初成 · 外功双射精进',
        description: '开放奇经八脉冲击与外功招式学习/升级，直接转化为主角真实武力并同步写入技能栏。',
        statusWhenReached: 'partial',
        unlockCondition: { minProtagonistPower: 15, description: '武力/内功初具根基后开放外功精进' },
        unlockedCapabilities: ['extraordinary_meridians', 'external_arts'],
      },
      {
        stageIndex: 3,
        title: '混修改脉 · 丹药奇物炼化',
        description: '可同时运转多门内功混修、触发特殊功法改写经脉，并服食丹药与天材地宝奇物。',
        statusWhenReached: 'active',
        unlockCondition: {
          requiredFlags: ['Wuxia_Mixed_Cultivation'],
          description: '涉猎多门武学机缘后开启混修、改脉与奇物炼化',
        },
        unlockedCapabilities: ['mixed_inner', 'meridian_rewrite', 'elixir_consume'],
      },
      {
        stageIndex: 4,
        title: '融会贯通 · 自创融合脉络',
        description: '可将自身修习的多门内功彻底融会贯通，凝练全新专属复合脉络，大幅破除瓶颈。',
        statusWhenReached: 'active',
        unlockCondition: {
          minProtagonistPower: 55,
          description: '内功修为臻至化境，可融汇诸家心法开创独门新脉',
        },
        unlockedCapabilities: ['inner_art_fusion'],
      },
    ],
    metrics: [],
    actions: [
      {
        id: 'act_wx_seclusion',
        label: '寻清静处闭关打坐冲击经脉',
        description: '在主剧情中花费数个时辰闭关吐纳，自然衔接经脉突破与内力增长剧情。',
        unlockedFromStage: 1,
        promptInstruction: '我寻一处清静无人之所盘膝打坐，运转体内在修内功心法，缓缓冲击尚未贯通的经脉穴位。',
      },
      {
        id: 'act_wx_spar',
        label: '演武拆招印证外功与内力契合',
        description: '通过实战演练或切磋验证外功熟练度与混修内力的衔接。',
        unlockedFromStage: 2,
        promptInstruction: '我找一处空旷演武场拆解演练已学外功招式，以体内真气催动招意，体悟招式之间的融会贯通。',
      },
    ],
    narrativeRolePrompt:
      '本剧本挂载了【武侠经脉与武学修炼体系】模块。请在剧情中自然尊重主角当前的经脉贯通度、在修/混修内功特性、融合新脉络、已学外功（与技能栏同步）以及服食奇物获得的特殊体质（如百毒不侵或寒毒真气）。',
    meridianData: {
      realmName: '三流入室 · 初通气感',
      internalQi: 95,
      maxInternalQi: 180,
      martialTalent: 70,
      totalCultivationHours: 0,
      meridians,
      innerArts,
      fusedVeins: [],
      externalArts,
      elixirs,
      specialTraits: [],
    },
  };

  return syncMeridianModuleSummary(baseModule);
}

export function setMeridianModuleStage(
  mod: WorldAuxiliaryModule,
  stage: 0 | 1 | 2 | 3 | 4
): WorldAuxiliaryModule {
  const next = cloneMod(mod);
  next.currentStage = stage;
  next.status = stage === 0 ? 'locked' : stage >= 3 ? 'active' : 'partial';
  return syncMeridianModuleSummary(next);
}

/**
 * Ordinary meditation / meridian breakthrough consuming real game hours.
 */
export function cultivateMeditation(
  mod: WorldAuxiliaryModule,
  params: {
    hours: number;
    targetMeridianId?: string;
  }
): {
  module: WorldAuxiliaryModule;
  sideEffects: ModuleActionSideEffects;
  ok: boolean;
  message: string;
} {
  const next = cloneMod(mod);
  const md = next.meridianData;
  if (!md) return { module: mod, sideEffects: {}, ok: false, message: '缺少经脉数据' };
  if (next.currentStage < 1) {
    return { module: mod, sideEffects: {}, ok: false, message: '需先踏入阶段 1（初通气感）方可打坐修炼' };
  }
  const unlockedInner = md.innerArts.filter((a) => a.unlocked !== false);
  if (md.strictDialogueUnlock && unlockedInner.length === 0) {
    return { module: mod, sideEffects: {}, ok: false, message: '尚未在主对话中习得任何内功心法，请先于剧情中参悟或拜师习得内功后再行打坐修炼' };
  }
  const hours = Math.max(1, Math.min(12, Math.round(params.hours || 2)));
  const harmony = computeInnerArtHarmony(md);

  const qiGain = Math.round(harmony.qiGainPerHourTotal * hours);
  const capGrow = Math.max(2, Math.round(qiGain * 0.25));
  md.maxInternalQi += capGrow;
  md.internalQi = Math.min(md.maxInternalQi, md.internalQi + qiGain);
  md.totalCultivationHours += hours;

  // Active inner arts gain exp & level up
  for (const ia of md.innerArts) {
    if (ia.unlocked === false || !ia.active || ia.level >= ia.maxLevel) continue;
    ia.exp += Math.round(hours * 16 * (harmony.harmonyPct / 100));
    while (ia.exp >= 100 && ia.level < ia.maxLevel) {
      ia.exp -= 100;
      ia.level += 1;
    }
  }

  // Optional meridian breakthrough progress
  let meridianNote = '';
  let powerGain = 0;
  if (params.targetMeridianId) {
    const ch = md.meridians.find((m) => m.id === params.targetMeridianId);
    if (ch && ch.status !== 'opened' && ch.status !== 'altered') {
      if (ch.group === 'extraordinary_8' && next.currentStage < 2) {
        meridianNote = '（奇经八脉需阶段2方可正式冲关，本次仅积蓄内力）';
      } else {
        const push = Math.round(hours * (14 + md.martialTalent * 0.16) * (harmony.harmonyPct / 100));
        ch.progress = Math.min(100, ch.progress + push);
        if (ch.progress >= 100) {
          ch.status = 'opened';
          md.maxInternalQi += ch.qiCapBonus;
          md.internalQi = Math.min(md.maxInternalQi, md.internalQi + Math.round(ch.qiCapBonus * 0.5));
          powerGain += ch.group === 'extraordinary_8' ? 3 : 1;
          meridianNote = `，成功贯通「${ch.name}」（内力上限 +${ch.qiCapBonus}）`;
        } else {
          ch.status = 'opening';
          meridianNote = `，「${ch.name}」冲穴进度至 ${ch.progress}%`;
        }
      }
    }
  }

  next.lastChangeNote = `打坐修炼 ${hours} 小时：内力 +${qiGain}，上限 +${capGrow}${meridianNote}`;
  return {
    module: syncMeridianModuleSummary(next),
    sideEffects: {
      timeMinutesDelta: hours * 60,
      staminaDelta: -Math.min(35, hours * 5),
      powerDelta: powerGain > 0 ? powerGain : undefined,
    },
    ok: true,
    message: next.lastChangeNote,
  };
}

export function toggleInnerArtActive(
  mod: WorldAuxiliaryModule,
  artId: string
): { module: WorldAuxiliaryModule; ok: boolean; message: string } {
  const next = cloneMod(mod);
  const md = next.meridianData;
  if (!md) return { module: mod, ok: false, message: '缺少经脉数据' };
  const target = md.innerArts.find((a) => a.id === artId);
  if (!target) return { module: mod, ok: false, message: '未找到该内功心法' };
  if (target.unlocked === false) {
    return {
      module: mod,
      ok: false,
      message: `尚未在主对话剧情中习得「${target.name}」，不可自行运转修炼（${target.unlockHint || '请先于主剧情中学习解锁'}）`,
    };
  }

  const activeCount = md.innerArts.filter((a) => a.unlocked !== false && a.active).length;
  if (!target.active && activeCount >= 1 && next.currentStage < 3) {
    // Below stage 3, switch exclusively instead of mixing
    for (const a of md.innerArts) a.active = a.id === artId;
    next.lastChangeNote = `切换主修内功为「${target.name}」（阶段3后解锁多门内功混修）`;
    return { module: syncMeridianModuleSummary(next), ok: true, message: next.lastChangeNote };
  }

  target.active = !target.active;
  next.lastChangeNote = target.active
    ? `开始运转「${target.name}」（当前在修 ${md.innerArts.filter((a) => a.unlocked !== false && a.active).length} 门）`
    : `暂停运转「${target.name}」`;
  return { module: syncMeridianModuleSummary(next), ok: true, message: next.lastChangeNote };
}

/**
 * Triggers a special meridian-rewriting Inner Art to reshape target meridians.
 */
export function applyInnerArtMeridianRewrite(
  mod: WorldAuxiliaryModule,
  artId: string
): { module: WorldAuxiliaryModule; ok: boolean; message: string } {
  const next = cloneMod(mod);
  const md = next.meridianData;
  if (!md) return { module: mod, ok: false, message: '缺少经脉数据' };
  if (next.currentStage < 3) {
    return { module: mod, ok: false, message: '需解锁至阶段 3 后方可施展特殊内功改易经脉' };
  }
  const art = md.innerArts.find((a) => a.id === artId);
  if (!art || art.archetype !== 'meridian_rewrite' || !art.rewriteMeridianIds?.length) {
    return { module: mod, ok: false, message: '该心法不含改脉法门' };
  }
  if (art.unlocked === false) {
    return { module: mod, ok: false, message: `尚未在主对话剧情中习得「${art.name}」，无法引气改脉` };
  }
  if (art.level < 2) {
    return { module: mod, ok: false, message: `需将「${art.name}」修至 Lv.2 以上方可引气改脉（当前 Lv.${art.level}）` };
  }

  let alteredCount = 0;
  for (const mid of art.rewriteMeridianIds) {
    const ch = md.meridians.find((m) => m.id === mid);
    if (!ch || ch.status === 'altered') continue;
    ch.status = 'altered';
    ch.progress = 100;
    ch.alteredBy = art.name;
    ch.alteredEffect = art.rewriteEffectLabel || '真气改道·经脉拓宽';
    md.maxInternalQi += 40;
    alteredCount += 1;
  }
  if (alteredCount === 0) {
    return { module: mod, ok: false, message: '目标经脉均已完成改道重塑' };
  }
  next.lastChangeNote = `以「${art.name}」成功改易 ${alteredCount} 条经脉走向，内力上限 +${alteredCount * 40}`;
  return { module: syncMeridianModuleSummary(next), ok: true, message: next.lastChangeNote };
}

/**
 * Fuses 2+ cultivated Inner Arts (融会贯通) into a brand-new custom FusedMeridianVein!
 */
export function fuseInnerArtsIntoNewVein(
  mod: WorldAuxiliaryModule,
  params: {
    artIds: string[];
    customVeinName: string;
    currentDay?: number;
  }
): {
  module: WorldAuxiliaryModule;
  sideEffects: ModuleActionSideEffects;
  ok: boolean;
  message: string;
} {
  const next = cloneMod(mod);
  const md = next.meridianData;
  if (!md) return { module: mod, sideEffects: {}, ok: false, message: '缺少经脉数据' };
  if (next.currentStage < 4) {
    return { module: mod, sideEffects: {}, ok: false, message: '需解锁至阶段 4（融会贯通）后方可融合铸就新脉络' };
  }
  const chosen = md.innerArts.filter((a) => a.unlocked !== false && params.artIds.includes(a.id));
  if (chosen.length < 2) {
    return { module: mod, sideEffects: {}, ok: false, message: '请至少选择 2 门已在主对话中习得的内功进行融会贯通' };
  }
  const underLevel = chosen.find((a) => a.level < 2);
  if (underLevel) {
    return {
      module: mod,
      sideEffects: {},
      ok: false,
      message: `「${underLevel.name}」火候尚浅，需至少 Lv.2 方可参与融脉（当前 Lv.${underLevel.level}）`,
    };
  }
  const veinName = params.customVeinName.trim() || `自创融脉·${chosen.map((c) => c.affinity).join('合')}经`;
  const totalLv = chosen.reduce((s, a) => s + a.level, 0);
  const qiCapBonus = 70 + totalLv * 22;
  const extBonus = 15 + chosen.length * 8;
  const powerBonus = 6 + totalLv * 2;

  const newVein: FusedMeridianVein = {
    id: `vein_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
    name: veinName,
    sourceArtNames: chosen.map((c) => c.name),
    resultingAffinity: '混元无相',
    qiCapBonus,
    externalLearningBonusPct: extBonus,
    combatPowerBonus: powerBonus,
    description: `将 ${chosen.map((c) => c.name).join(' + ')} 融会贯通所开辟的独门复合脉络，彻底化解异种真气冲突。`,
    createdDay: params.currentDay || 1,
  };
  md.fusedVeins.push(newVein);
  md.maxInternalQi += qiCapBonus;
  md.internalQi = Math.min(md.maxInternalQi, md.internalQi + Math.round(qiCapBonus * 0.6));

  next.lastChangeNote = `融会贯通开辟全新脉络「${veinName}」（内力上限 +${qiCapBonus}，实战武力 +${powerBonus}，外功悟速 +${extBonus}%）`;
  return {
    module: syncMeridianModuleSummary(next),
    sideEffects: {
      timeMinutesDelta: 240,
      powerDelta: powerBonus,
      skillUpserts: [
        {
          Name: veinName,
          Level: '融会贯通',
          Description: newVein.description,
        },
      ],
    },
    ok: true,
    message: next.lastChangeNote,
  };
}

/**
 * Learns or practices/upgrades an External Martial Art (with 1-to-1 bijection into Protagonist.Skills & real Power!).
 */
export function practiceExternalMartialArt(
  mod: WorldAuxiliaryModule,
  artId: string,
  gameState?: GameState
): {
  module: WorldAuxiliaryModule;
  sideEffects: ModuleActionSideEffects;
  ok: boolean;
  message: string;
} {
  const next = cloneMod(mod);
  const md = next.meridianData;
  if (!md) return { module: mod, sideEffects: {}, ok: false, message: '缺少经脉数据' };
  if (next.currentStage < 2) {
    return { module: mod, sideEffects: {}, ok: false, message: '需解锁至阶段 2 后方可系统习练并升级外功' };
  }
  const art = md.externalArts.find((a) => a.id === artId);
  if (!art) return { module: mod, sideEffects: {}, ok: false, message: '未找到目标外功' };
  if (art.unlocked === false) {
    return {
      module: mod,
      sideEffects: {},
      ok: false,
      message: `尚未在主对话剧情中正式学习「${art.name}」，无法自行演练（${art.unlockHint || '需在主对话中拜师或参悟解锁'}）`,
    };
  }
  if (art.learned && art.level >= art.maxLevel) {
    return { module: mod, sideEffects: {}, ok: false, message: `「${art.name}」已臻至大圆满 Lv.${art.maxLevel}` };
  }

  const rate = computeExternalArtLearningRate(art, md, gameState);
  let powerDelta = 0;
  let actionDesc = '';

  if (!art.learned) {
    art.proficiency = Math.min(100, art.proficiency + rate.proficiencyPerSession);
    if (art.proficiency >= 100) {
      art.learned = true;
      art.level = 1;
      art.proficiency = 0;
      powerDelta = art.powerPerLevel;
      actionDesc = `正式学会外功「${art.name}」Lv.1（实际武力 +${powerDelta}，已同步写入技能栏）`;
    } else {
      actionDesc = `参悟外功「${art.name}」入门进度 +${rate.proficiencyPerSession}%（当前 ${art.proficiency}%，效率 ${rate.speedLabel} ×${rate.multiplier}）`;
    }
  } else {
    art.proficiency = Math.min(100, art.proficiency + rate.proficiencyPerSession);
    if (art.proficiency >= 100) {
      art.level += 1;
      art.proficiency = 0;
      powerDelta = art.powerPerLevel;
      actionDesc = `外功「${art.name}」突破升至 Lv.${art.level}（实际武力 +${powerDelta}，已同步更新技能栏）`;
    } else {
      actionDesc = `苦练外功「${art.name}」熟练度 +${rate.proficiencyPerSession}%（Lv.${art.level} · ${art.proficiency}%）`;
    }
  }

  const skillUpserts = art.learned
    ? [
        {
          Name: art.linkedSkillName || art.name,
          Level: `Lv.${art.level} (${art.level >= 8 ? '化境' : art.level >= 5 ? '登堂入室' : art.level >= 3 ? '纯熟' : '初成'})`,
          Description: `${art.category}外功 · ${art.description}（累计武力增益 +${art.level * art.powerPerLevel}）`,
        },
      ]
    : undefined;

  next.lastChangeNote = actionDesc;
  return {
    module: syncMeridianModuleSummary(next),
    sideEffects: {
      timeMinutesDelta: 120,
      staminaDelta: -10,
      powerDelta: powerDelta > 0 ? powerDelta : undefined,
      skillUpserts,
    },
    ok: true,
    message: actionDesc,
  };
}

/**
 * Consumes an Elixir or Exotic Treasure (丹药/奇物) to boost Qi & grant permanent special traits!
 */
export function consumeMartialElixir(
  mod: WorldAuxiliaryModule,
  elixirId: string
): {
  module: WorldAuxiliaryModule;
  sideEffects: ModuleActionSideEffects;
  ok: boolean;
  message: string;
} {
  const next = cloneMod(mod);
  const md = next.meridianData;
  if (!md) return { module: mod, sideEffects: {}, ok: false, message: '缺少经脉数据' };
  if (next.currentStage < 3) {
    return { module: mod, sideEffects: {}, ok: false, message: '需解锁至阶段 3 后方可炼化丹药与奇物' };
  }
  const item = md.elixirs.find((e) => e.id === elixirId);
  if (!item || item.quantity <= 0) {
    return { module: mod, sideEffects: {}, ok: false, message: '当前背包/模块内已无该丹药或奇物库存' };
  }

  item.quantity -= 1;
  md.maxInternalQi += item.maxQiBonus;
  md.internalQi = Math.min(md.maxInternalQi, md.internalQi + item.qiInstantGain);

  let powerDelta = 0;
  let traitNote = '';
  if (item.grantsTrait && !md.specialTraits.some((t) => t.name === item.grantsTrait!.name)) {
    const newTrait: SpecialBodyTrait = {
      id: `trait_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      sourceName: item.name,
      ...item.grantsTrait,
    };
    md.specialTraits.push(newTrait);
    powerDelta += newTrait.powerBonus || 0;
    traitNote = `，觉醒特殊体质/特效「${newTrait.name}」`;
    if (item.id === 'tl_elix_bingcan' || item.grantsTrait.unlockedAffinity === '寒毒') {
      const bcInner = md.innerArts.find((a) => a.id === 'tl_inner_bingcan');
      if (bcInner && bcInner.unlocked === false) {
        bcInner.unlocked = true;
        bcInner.level = 1;
        bcInner.unlockSource = `服食炼化「${item.name}」觉醒`;
        traitNote += '，并解锁「冰蚕寒毒玄功」';
      }
    }
  }

  if (item.meridianBreakthroughBoost) {
    const nextBlocked = md.meridians.find((m) => m.status === 'opening' || m.status === 'blocked');
    if (nextBlocked) {
      nextBlocked.progress = Math.min(100, nextBlocked.progress + item.meridianBreakthroughBoost);
      if (nextBlocked.progress >= 100) {
        nextBlocked.status = 'opened';
        md.maxInternalQi += nextBlocked.qiCapBonus;
      } else {
        nextBlocked.status = 'opening';
      }
    }
  }

  next.lastChangeNote = `服食炼化「${item.name}」：内力 +${item.qiInstantGain}，上限 +${item.maxQiBonus}${traitNote}`;
  return {
    module: syncMeridianModuleSummary(next),
    sideEffects: {
      timeMinutesDelta: 60,
      powerDelta: powerDelta > 0 ? powerDelta : undefined,
      skillUpserts: item.grantsTrait
        ? [
            {
              Name: item.grantsTrait.name,
              Level: '天生/奇物特效',
              Description: item.grantsTrait.effect,
            },
          ]
        : undefined,
    },
    ok: true,
    message: next.lastChangeNote,
  };
}

/**
 * Allows importing a custom Inner Art, External Art, or Elixir template cleanly at runtime or per-template setup.
 */
export function addCustomInnerArt(
  mod: WorldAuxiliaryModule,
  params: {
    name: string;
    affinity: QiAffinityType;
    archetype: 'standard' | 'inclusive_bridge' | 'meridian_rewrite';
    qiGainPerHour: number;
    externalLearningBonusPct: number;
    description: string;
    rewriteMeridianIds?: string[];
    rewriteEffectLabel?: string;
  }
): { module: WorldAuxiliaryModule; ok: boolean; message: string } {
  const next = cloneMod(mod);
  const md = next.meridianData;
  if (!md) return { module: mod, ok: false, message: '缺少经脉数据' };
  const cleanName = params.name.trim();
  if (!cleanName) return { module: mod, ok: false, message: '请输入内功名称' };
  md.innerArts.push({
    id: `inner_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
    name: cleanName,
    tierLabel: params.archetype === 'inclusive_bridge' ? '包容兼容型' : params.archetype === 'meridian_rewrite' ? '特殊改脉型' : '自定义心法',
    affinity: params.affinity,
    archetype: params.archetype,
    description: params.description.trim() || '自定义导入的内功法门。',
    level: 1,
    maxLevel: 10,
    exp: 0,
    active: false,
    qiGainPerHour: Math.max(8, Math.min(80, Math.round(params.qiGainPerHour || 20))),
    externalLearningBonusPct: Math.max(0, Math.min(100, Math.round(params.externalLearningBonusPct || 15))),
    rewriteMeridianIds: params.archetype === 'meridian_rewrite' ? params.rewriteMeridianIds || ['m_chong'] : undefined,
    rewriteEffectLabel: params.rewriteEffectLabel?.trim() || undefined,
    isTemplatePlaceholder: false,
  });
  next.lastChangeNote = `收录新内功法门「${cleanName}」（${params.affinity}）`;
  return { module: syncMeridianModuleSummary(next), ok: true, message: next.lastChangeNote };
}

export function addCustomExternalArt(
  mod: WorldAuxiliaryModule,
  params: {
    name: string;
    category: ExternalArtCategory;
    preferredAffinity: QiAffinityType;
    powerPerLevel: number;
    difficulty: number;
    description: string;
    synergyArtIds?: string[];
  }
): { module: WorldAuxiliaryModule; ok: boolean; message: string } {
  const next = cloneMod(mod);
  const md = next.meridianData;
  if (!md) return { module: mod, ok: false, message: '缺少经脉数据' };
  const cleanName = params.name.trim();
  if (!cleanName) return { module: mod, ok: false, message: '请输入外功名称' };
  md.externalArts.push({
    id: `ext_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
    name: cleanName,
    category: params.category,
    preferredAffinity: params.preferredAffinity,
    description: params.description.trim() || '自定义收录的外功招式。',
    level: 0,
    maxLevel: 10,
    proficiency: 0,
    learned: false,
    powerPerLevel: Math.max(1, Math.min(15, Math.round(params.powerPerLevel || 4))),
    difficulty: Math.max(0.6, Math.min(2.5, Number(params.difficulty) || 1.1)),
    synergyArtIds: params.synergyArtIds,
    linkedSkillName: cleanName,
    isTemplatePlaceholder: false,
  });
  next.lastChangeNote = `收录新外功秘籍「${cleanName}」（${params.category}）`;
  return { module: syncMeridianModuleSummary(next), ok: true, message: next.lastChangeNote };
}

export function addCustomElixir(
  mod: WorldAuxiliaryModule,
  params: {
    name: string;
    kind: 'elixir' | 'exotic_treasure';
    qiInstantGain: number;
    maxQiBonus: number;
    description: string;
    traitName?: string;
    traitEffect?: string;
    unlockedAffinity?: QiAffinityType;
    poisonImmunity?: boolean;
    powerBonus?: number;
  }
): { module: WorldAuxiliaryModule; ok: boolean; message: string } {
  const next = cloneMod(mod);
  const md = next.meridianData;
  if (!md) return { module: mod, ok: false, message: '缺少经脉数据' };
  const cleanName = params.name.trim();
  if (!cleanName) return { module: mod, ok: false, message: '请输入丹药或奇物名称' };
  md.elixirs.push({
    id: `elix_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
    name: cleanName,
    kind: params.kind,
    quantity: 1,
    description: params.description.trim() || '自定义导入的丹药/天地奇物。',
    qiInstantGain: Math.max(0, Math.round(params.qiInstantGain || 50)),
    maxQiBonus: Math.max(0, Math.round(params.maxQiBonus || 40)),
    grantsTrait: params.traitName?.trim()
      ? {
          name: params.traitName.trim(),
          effect: params.traitEffect?.trim() || '奇物炼化赋予的特殊体质',
          unlockedAffinity: params.unlockedAffinity,
          poisonImmunity: params.poisonImmunity,
          powerBonus: params.powerBonus || 0,
        }
      : undefined,
    isTemplatePlaceholder: false,
  });
  next.lastChangeNote = `存入丹药/奇物「${cleanName}」×1`;
  return { module: syncMeridianModuleSummary(next), ok: true, message: next.lastChangeNote };
}

/**
 * Dedicated 天龙八部 (段誉) Meridian & Martial Arts Module.
 * All canon inner arts, external arts, and exotic treasures start LOCKED (unlocked: false / quantity: 0)
 * and can ONLY be unlocked via main-dialogue learning or completing martial events!
 */
export function createTianlongMeridianModule(): WorldAuxiliaryModule {
  const meridians: MeridianChannel[] = [
    // 十二正经主脉
    { id: 'm_lung', name: '手太阴肺经', group: 'primary_12', description: '北冥神功起运要道与吐纳之始，贯通后内力循环绵长不绝。', status: 'blocked', progress: 0, qiCapBonus: 40, x: 34, y: 26 },
    { id: 'm_large_intestine', name: '手阳明大肠经', group: 'primary_12', description: '六脉神剑「商阳剑」循行主脉，贯通后指剑发劲迅捷凌厉。', status: 'blocked', progress: 0, qiCapBonus: 45, x: 24, y: 34 },
    { id: 'm_stomach', name: '足阳明胃经', group: 'primary_12', description: '后天水谷精微之海，大幅提升丹药奇物炼化与体魄底蕴。', status: 'blocked', progress: 0, qiCapBonus: 45, x: 42, y: 50 },
    { id: 'm_spleen', name: '足太阴脾经', group: 'primary_12', description: '运化气血根基，稳固混修多门绝学时的真气承载。', status: 'blocked', progress: 0, qiCapBonus: 45, x: 58, y: 50 },
    { id: 'm_heart', name: '手少阴心经', group: 'primary_12', description: '六脉神剑「少冲剑」要脉，主神明定力与剑气灵动变化。', status: 'blocked', progress: 0, qiCapBonus: 55, x: 64, y: 28 },
    { id: 'm_pericardium', name: '手厥阴心包经', group: 'primary_12', description: '六脉神剑「中冲剑」与护心要道，抵御奇毒与走火入魔反噬。', status: 'blocked', progress: 0, qiCapBonus: 55, x: 74, y: 36 },
    { id: 'm_kidney', name: '足少阴肾经', group: 'primary_12', description: '先天元气所藏，打通后丹田内力容量大幅跃升。', status: 'blocked', progress: 0, qiCapBonus: 65, x: 44, y: 74 },
    { id: 'm_liver', name: '足厥阴肝经', group: 'primary_12', description: '主筋脉柔韧与身法爆发，极益凌波微步腾挪闪避。', status: 'blocked', progress: 0, qiCapBonus: 60, x: 56, y: 74 },
    // 奇经八脉
    { id: 'm_ren', name: '任脉（阴脉之海）', group: 'extraordinary_8', description: '北冥神功汇纳百川之阴脉总海，贯通后吸纳内力倍增。', status: 'blocked', progress: 0, qiCapBonus: 110, x: 50, y: 40 },
    { id: 'm_du', name: '督脉（阳脉之海）', group: 'extraordinary_8', description: '循背脊直上百会，与任脉齐通则成小周天，一阳指与六脉剑气收发由心。', status: 'blocked', progress: 0, qiCapBonus: 115, x: 50, y: 16 },
    { id: 'm_chong', name: '冲脉（十二经之海）', group: 'extraordinary_8', description: '贯穿气血要冲，最宜承载北冥逆运改道与逍遥诸脉融合。', status: 'blocked', progress: 0, qiCapBonus: 130, x: 50, y: 58 },
    { id: 'm_dai', name: '带脉', group: 'extraordinary_8', description: '横束腰腹诸经，贯通后统摄异种真气（如北冥、一阳、寒毒）不致散逸。', status: 'blocked', progress: 0, qiCapBonus: 95, x: 50, y: 65 },
    { id: 'm_yinwei', name: '阴维脉', group: 'extraordinary_8', description: '维系诸阴经脉络，阴柔与冰蚕寒毒内功改脉之关键通道。', status: 'blocked', progress: 0, qiCapBonus: 90, x: 35, y: 62 },
    { id: 'm_yangwei', name: '阳维脉', group: 'extraordinary_8', description: '维系诸阳经脉络，八荒六合与至阳护体真气贯通之核心。', status: 'blocked', progress: 0, qiCapBonus: 90, x: 65, y: 62 },
    { id: 'm_yinqiao', name: '阴跷脉', group: 'extraordinary_8', description: '起于足跟循内侧上行，与凌波微步周易步法相辅相成。', status: 'blocked', progress: 0, qiCapBonus: 85, x: 40, y: 88 },
    { id: 'm_yangqiao', name: '阳跷脉', group: 'extraordinary_8', description: '起于足外侧直贯肩颈，主长途奔袭与纵跃身法爆发。', status: 'blocked', progress: 0, qiCapBonus: 85, x: 60, y: 88 },
  ];

  const innerArts: InnerArtTemplate[] = [
    {
      id: 'tl_inner_beiming',
      name: '北冥神功',
      tierLabel: '逍遥派绝顶 · 改脉吸功',
      affinity: '阴柔',
      archetype: 'meridian_rewrite',
      description: '逍遥派无上内功，逆运手太阴肺经与任冲二脉，可引世人之内力为我有，纳百川归于北冥沧海，并改易经脉走向大幅扩容丹田。',
      level: 0,
      maxLevel: 10,
      exp: 0,
      active: false,
      qiGainPerHour: 28,
      externalLearningBonusPct: 22,
      rewriteMeridianIds: ['m_lung', 'm_chong', 'm_ren'],
      rewriteEffectLabel: '北冥逆运·纳百川归海，经脉扩容 +40/脉',
      unlocked: false,
      unlockHint: '于无量山琅嬛福地玉洞获得帛卷并参悟（事件「习得北冥神功与凌波微步」），或在主对话中明确修习解锁',
      unlockEventIds: ['ev_tl_004'],
      unlockFlags: ['learned_beiming'],
    },
    {
      id: 'tl_inner_dali_yiyang',
      name: '大理枯禅一阳内功',
      tierLabel: '大理段氏正宗 · 纯阳根基',
      affinity: '阳刚',
      archetype: 'standard',
      description: '大理皇室镇南王府与天龙寺一脉相传的纯阳内功心法，中正平和、沛然刚健，是催动「一阳指」与「六脉神剑」的正统内力根基。',
      level: 0,
      maxLevel: 10,
      exp: 0,
      active: false,
      qiGainPerHour: 20,
      externalLearningBonusPct: 18,
      unlocked: false,
      unlockHint: '在大理镇南王府或天龙寺向段正淳/保定帝/枯荣大师请教习练（事件「镇南王府习练大理段氏一阳指与枯禅内功」）',
      unlockEventIds: ['ev_tl_121'],
      unlockFlags: ['learned_yiyangzhi'],
    },
    {
      id: 'tl_inner_xiaowuxiang',
      name: '小无相功',
      tierLabel: '逍遥派绝学 · 万法兼容',
      affinity: '混元无相',
      archetype: 'inclusive_bridge',
      description: '逍遥派至高无相神功，无形无相、包罗万象！运转后可大幅加速天下各门各派外功学习，并强力调和混修多门异种内功时的真气冲突。',
      level: 0,
      maxLevel: 10,
      exp: 0,
      active: false,
      qiGainPerHour: 26,
      externalLearningBonusPct: 58,
      unlocked: false,
      unlockHint: '通过无崖子传承（擂鼓山）、琅嬛玉洞参悟（事件「琅嬛玉洞密卷参悟小无相功真谛」）、冰窖获李秋水传功或枯井吸纳鸠摩智内力解锁',
      unlockEventIds: ['ev_tl_070', 'ev_tl_071', 'ev_tl_083', 'ev_tl_086', 'ev_tl_124'],
      unlockFlags: ['learned_xiaowuxiang', 'wuyazi_legacy_done'],
    },
    {
      id: 'tl_inner_xiaoyao_70',
      name: '无崖子七十年逍遥真气',
      tierLabel: '绝世传承 · 混元沧海',
      affinity: '混元无相',
      archetype: 'inclusive_bridge',
      description: '承自逍遥派掌门无崖子七十年苦修的精纯混元真气，与北冥神功水乳交融，打坐吐纳进境一日千里。',
      level: 0,
      maxLevel: 10,
      exp: 0,
      active: false,
      qiGainPerHour: 36,
      externalLearningBonusPct: 40,
      unlocked: false,
      unlockHint: '破开擂鼓山珍珑棋局并承接无崖子功力传承（事件「接受无崖子七十年北冥真气传承」或「与虚竹平分无崖子功力」）',
      unlockEventIds: ['ev_tl_070', 'ev_tl_071'],
      unlockFlags: ['wuyazi_legacy_done', 'inherited_wuyazi_full', 'inherited_wuyazi_shared'],
    },
    {
      id: 'tl_inner_bahuang',
      name: '八荒六合唯我独尊功',
      tierLabel: '灵鹫宫镇派 · 至阳改脉',
      affinity: '阳刚',
      archetype: 'meridian_rewrite',
      description: '天山童姥独门至高内功，运转时真气充盈督脉与阳维脉，可重塑至阳脉络，大幅提升功力上限与疗伤回气速度。',
      level: 0,
      maxLevel: 10,
      exp: 0,
      active: false,
      qiGainPerHour: 30,
      externalLearningBonusPct: 24,
      rewriteMeridianIds: ['m_du', 'm_yangwei'],
      rewriteEffectLabel: '独尊至阳·重塑督脉与阳维脉',
      unlocked: false,
      unlockHint: '于缥缈峰灵鹫宫深得天山童姥信赖并获亲传（事件「缥缈峰天山童姥亲授八荒六合独尊心法」）',
      unlockEventIds: ['ev_tl_125'],
      unlockFlags: ['learned_bahuang'],
    },
    {
      id: 'tl_inner_yijinjing',
      name: '少林易筋经',
      tierLabel: '武林至宝 · 洗髓改脉',
      affinity: '中正',
      archetype: 'meridian_rewrite',
      description: '达摩祖师所传佛门至高无上神功，脱胎换骨、洗髓伐毛，改易带脉与肾经使诸般异种内力归于圆融祥和。',
      level: 0,
      maxLevel: 10,
      exp: 0,
      active: false,
      qiGainPerHour: 32,
      externalLearningBonusPct: 32,
      rewriteMeridianIds: ['m_dai', 'm_kidney'],
      rewriteEffectLabel: '洗髓易筋·拓宽带脉与先天肾经',
      unlocked: false,
      unlockHint: '于少林藏经阁机缘参悟梵文古卷（事件「少林藏经阁梵文奇缘悟易筋经」）或在主对话中获扫地僧点化习得',
      unlockEventIds: ['ev_tl_126'],
      unlockFlags: ['learned_yijinjing'],
    },
    {
      id: 'tl_inner_bingcan',
      name: '冰蚕寒毒玄功',
      tierLabel: '极寒异脉 · 寒毒改脉',
      affinity: '寒毒',
      archetype: 'meridian_rewrite',
      description: '吸纳炼化千年冰蚕寒气并导引阴维脉所成的奇诡绝世寒功，掌风所至冰封百步，须凭深厚北冥或易筋根基方能驾驭而不受反噬。',
      level: 0,
      maxLevel: 10,
      exp: 0,
      active: false,
      qiGainPerHour: 27,
      externalLearningBonusPct: 16,
      rewriteMeridianIds: ['m_yinwei'],
      rewriteEffectLabel: '玄冰改道·阴维脉凝结寒毒真气',
      unlocked: false,
      unlockHint: '获得并服食炼化奇物「千年冰蚕」（事件「燕云奇遇收服千年冰蚕」）后解锁',
      unlockEventIds: [],
      unlockFlags: ['absorbed_bingcan'],
    },
  ];

  const externalArts: ExternalMartialArt[] = [
    {
      id: 'tl_ext_lingbo',
      name: '凌波微步',
      category: '轻功',
      preferredAffinity: '混元无相',
      description: '依伏羲六十四卦方位踏行的天下第一轻功身法，避敌招式出神入化，每踏完一圈更可自然滋养北冥内力。',
      level: 0,
      maxLevel: 10,
      proficiency: 0,
      learned: false,
      powerPerLevel: 14,
      difficulty: 1.0,
      linkedSkillName: '凌波微步',
      unlocked: false,
      unlockHint: '于无量山琅嬛福地玉洞参悟帛卷（事件「习得北冥神功与凌波微步」）解锁',
      unlockEventIds: ['ev_tl_004'],
      unlockFlags: ['learned_lingbo'],
    },
    {
      id: 'tl_ext_yiyangzhi',
      name: '一阳指',
      category: '指法',
      preferredAffinity: '阳刚',
      description: '大理段氏镇国绝学，指力出神入化，可点穴救伤、破敌护体，修习后对参悟「六脉神剑」有显著触类旁通加速！',
      level: 0,
      maxLevel: 10,
      proficiency: 0,
      learned: false,
      powerPerLevel: 13,
      difficulty: 1.05,
      synergyArtIds: ['tl_ext_liumai'],
      linkedSkillName: '一阳指',
      unlocked: false,
      unlockHint: '在镇南王府或天龙寺随段正淳、段正明习练段氏正宗指法（事件「镇南王府习练大理段氏一阳指与枯禅内功」）解锁',
      unlockEventIds: ['ev_tl_121'],
      unlockFlags: ['learned_yiyangzhi'],
    },
    {
      id: 'tl_ext_liumai',
      name: '六脉神剑',
      category: '指法',
      preferredAffinity: '混元无相',
      description: '大理天龙寺至高无上神功，以浑厚内力自双手六经激射无形剑气，凌厉绝伦无坚不摧；已修一阳指或小无相功可大幅加速精进！',
      level: 0,
      maxLevel: 10,
      proficiency: 0,
      learned: false,
      powerPerLevel: 20,
      difficulty: 1.45,
      synergyArtIds: ['tl_ext_yiyangzhi'],
      linkedSkillName: '六脉神剑',
      unlocked: false,
      unlockHint: '于大理天龙寺牟尼堂参悟剑谱并实战激发剑气（事件「激战鸠摩智与六脉神剑初鸣」）解锁',
      unlockEventIds: ['ev_tl_024', 'ev_tl_086'],
      unlockFlags: ['learned_liumai', 'liumai_perfected'],
    },
    {
      id: 'tl_ext_tianshan_liuyang',
      name: '天山六阳掌',
      category: '拳掌',
      preferredAffinity: '阳刚',
      description: '逍遥派至刚至阳绝世掌法，刚柔并济且可运化生死符、化解阴寒奇毒，补全近身搏击之威。',
      level: 0,
      maxLevel: 10,
      proficiency: 0,
      learned: false,
      powerPerLevel: 16,
      difficulty: 1.25,
      synergyArtIds: ['tl_ext_tianshan_zhemei', 'tl_ext_baihong'],
      linkedSkillName: '天山六阳掌',
      unlocked: false,
      unlockHint: '于灵鹫宫后山石壁得天山童姥指点参悟（事件「灵鹫宫后山石壁参悟天山六阳掌与折梅手」）解锁',
      unlockEventIds: ['ev_tl_078'],
      unlockFlags: ['learned_tianshan_arts'],
    },
    {
      id: 'tl_ext_tianshan_zhemei',
      name: '天山折梅手',
      category: '拳掌',
      preferredAffinity: '混元无相',
      description: '三路掌法三路擒拿手，包罗天下一切兵刃拳脚变化，可化尽诸派奇招、越战越强。',
      level: 0,
      maxLevel: 10,
      proficiency: 0,
      learned: false,
      powerPerLevel: 16,
      difficulty: 1.25,
      synergyArtIds: ['tl_ext_tianshan_liuyang', 'tl_ext_douzhuan'],
      linkedSkillName: '天山折梅手',
      unlocked: false,
      unlockHint: '于灵鹫宫后山石壁参悟（事件「灵鹫宫后山石壁参悟天山六阳掌与折梅手」）解锁',
      unlockEventIds: ['ev_tl_078'],
      unlockFlags: ['learned_tianshan_arts'],
    },
    {
      id: 'tl_ext_baihong',
      name: '白虹掌力',
      category: '拳掌',
      preferredAffinity: '阴柔',
      description: '李秋水成名绝技，掌力曲直如意、飘忽难测，可凌空变向绕过敌手防御直击要害。',
      level: 0,
      maxLevel: 10,
      proficiency: 0,
      learned: false,
      powerPerLevel: 15,
      difficulty: 1.2,
      synergyArtIds: ['tl_ext_tianshan_liuyang'],
      linkedSkillName: '白虹掌力',
      unlocked: false,
      unlockHint: '于西夏皇宫冰窖化解童姥与李秋水宿怨获传（事件「冰窖化解童姥与李秋水百年宿怨」）解锁',
      unlockEventIds: ['ev_tl_083'],
      unlockFlags: ['resolved_tonglao_qiushui'],
    },
    {
      id: 'tl_ext_xianglong',
      name: '降龙十八掌',
      category: '拳掌',
      preferredAffinity: '阳刚',
      description: '天下第一刚猛外功掌法，自《周易》卦象化出刚柔相济之理，气势排山倒海、震慑群雄。',
      level: 0,
      maxLevel: 10,
      proficiency: 0,
      learned: false,
      powerPerLevel: 19,
      difficulty: 1.4,
      synergyArtIds: ['tl_ext_tianshan_liuyang'],
      linkedSkillName: '降龙十八掌',
      unlocked: false,
      unlockHint: '与乔峰结拜后请教演武切磋（事件「松鹤楼外萧峰演武指点降龙掌意」）或在主对话中获萧峰亲传解锁',
      unlockEventIds: ['ev_tl_122'],
      unlockFlags: ['learned_xianglong_palm'],
    },
    {
      id: 'tl_ext_douzhuan',
      name: '斗转星移',
      category: '奇门',
      preferredAffinity: '奇诡',
      description: '姑苏慕容氏绝技，借力打力、以彼之道还施彼身，配合王语嫣天下武学见识更可将敌招原路奉还。',
      level: 0,
      maxLevel: 10,
      proficiency: 0,
      learned: false,
      powerPerLevel: 15,
      difficulty: 1.3,
      synergyArtIds: ['tl_ext_tianshan_zhemei'],
      linkedSkillName: '斗转星移',
      unlocked: false,
      unlockHint: '与王语嫣在曼陀山庄/燕子坞共参天下武学典籍（事件「姑苏参合庄与王语嫣共参斗转星移」）解锁',
      unlockEventIds: ['ev_tl_127'],
      unlockFlags: ['learned_douzhuan'],
    },
  ];

  const elixirs: MartialElixirOrTreasure[] = [
    {
      id: 'tl_elix_manggu',
      name: '万毒之王·莽牯朱蛤',
      kind: 'exotic_treasure',
      quantity: 0,
      description: '通体朱红、鸣声如牯牛的万毒之王。吞服后不仅内力暴涨，更永久铸就「百毒不侵之躯」，免疫星宿毒功与悲酥清风。',
      qiInstantGain: 150,
      maxQiBonus: 120,
      meridianBreakthroughBoost: 50,
      grantsTrait: {
        name: '百毒不侵之躯',
        effect: '吞食万毒之王莽牯朱蛤所铸奇异体质，免疫绝大多数江湖奇毒与悲酥清风，打坐修炼效率 +12%',
        qiGainBonusPct: 12,
        powerBonus: 18,
        poisonImmunity: true,
      },
      unlockHint: '于万劫谷奇遇误吞莽牯朱蛤（事件「万劫谷石室误吞莽牯朱蛤」）自动炼化觉醒',
      unlockEventIds: ['ev_tl_013'],
      unlockFlags: ['ate_manggu_zhuhai'],
      autoConsumeOnFlags: ['ate_manggu_zhuhai', 'poison_immune'],
    },
    {
      id: 'tl_elix_bingcan',
      name: '极寒异虫·千年冰蚕',
      kind: 'exotic_treasure',
      quantity: 0,
      description: '生于长白雪山冰穴的罕世奇虫，通体透明、寒气彻骨。服食炼化后永久觉醒「极寒玄毒真气」并解锁「寒毒」真气属性与冰蚕寒毒玄功！',
      qiInstantGain: 160,
      maxQiBonus: 140,
      meridianBreakthroughBoost: 45,
      grantsTrait: {
        name: '极寒玄毒真气',
        effect: '炼化千年冰蚕所成极寒真气，永久解锁「寒毒」内力属性与冰蚕寒毒玄功，招式附带彻骨冰寒，武力 +20',
        unlockedAffinity: '寒毒',
        qiGainBonusPct: 14,
        powerBonus: 20,
      },
      unlockHint: '通过燕云奇遇或神木王鼎收服千年冰蚕（事件「燕云奇遇收服千年冰蚕」）获得后可选择炼化',
      unlockEventIds: ['ev_tl_123'],
      unlockFlags: ['got_bingcan'],
      autoConsumeOnFlags: ['absorbed_bingcan'],
    },
    {
      id: 'tl_elix_tianlong_dan',
      name: '大理天龙培元丹',
      kind: 'elixir',
      quantity: 0,
      description: '大理皇室与天龙寺秘炼的温润灵丹，服食后可迅猛稳固真气、拓宽内力上限并助益打通阻塞经脉。',
      qiInstantGain: 80,
      maxQiBonus: 55,
      meridianBreakthroughBoost: 45,
      unlockHint: '完成镇南王府习武事件（事件「镇南王府习练大理段氏一阳指与枯禅内功」）或于大理天龙寺获赐',
      unlockEventIds: ['ev_tl_121'],
      unlockFlags: ['learned_yiyangzhi'],
    },
    {
      id: 'tl_elix_dahuandan',
      name: '少林大还丹',
      kind: 'elixir',
      quantity: 0,
      description: '少林寺百年秘制圣药，一颗可抵数年苦修，大幅增补丹田内力并助力冲开奇经八脉瓶颈。',
      qiInstantGain: 140,
      maxQiBonus: 95,
      meridianBreakthroughBoost: 70,
      unlockHint: '于少林藏经阁参悟机缘（事件「少林藏经阁梵文奇缘悟易筋经」）或获少林高僧赠予',
      unlockEventIds: ['ev_tl_126'],
      unlockFlags: ['learned_yijinjing'],
    },
  ];

  const baseModule: WorldAuxiliaryModule = {
    id: 'mod_tianlong_meridian',
    title: '天龙武学与周身经脉体系',
    subtitle: '实景经脉图 · 主对话同步修炼 · 剧情解锁内外功 · 混修融脉 · 外功技能双射 · 奇物炼化',
    category: 'martial_meridian',
    summary:
      '专为《天龙八部》段誉打造的内力与经脉修炼体系。开局尚未习武，所有内功（北冥神功、一阳内功、小无相功、无崖子七十年真气、八荒六合、易筋经、冰蚕玄功）与外功（凌波微步、一阳指、六脉神剑、天山六阳掌/折梅手、白虹掌力、降龙十八掌、斗转星移）均须在主对话或对应武学事件中正式学习后方可解锁修炼；主对话中的打坐吐纳、冲脉与演武均会实时同步至此。',
    accentColor: 'violet',
    status: 'locked',
    hiddenWhileLocked: false,
    currentStage: 0,
    unlockCondition: {
      requiredAnyFlags: ['Wuxia_Meridian_Awakened', 'learned_beiming', 'learned_yiyangzhi', 'learned_xiaowuxiang'],
      anyCompletedEvents: ['ev_tl_004', 'ev_tl_121'],
      description: '需在主对话或武学事件中习得首门内功（如无量玉洞习得「北冥神功」或镇南王府习练「大理枯禅一阳内功」）后开启经脉修炼',
    },
    stages: [
      {
        stageIndex: 1,
        title: '初通气感 · 吐纳行气',
        description: '习得首门内功心法，开启丹田气感，可在主对话或面板中打坐修炼并打通十二正经。',
        statusWhenReached: 'partial',
        unlockCondition: {
          requiredAnyFlags: ['Wuxia_Meridian_Awakened', 'learned_beiming', 'learned_yiyangzhi', 'learned_xiaowuxiang'],
          description: '在主对话或事件中习得首门内功心法',
        },
        unlockedCapabilities: ['meditate', 'primary_meridians'],
      },
      {
        stageIndex: 2,
        title: '经脉初成 · 外功双射精进',
        description: '开放奇经八脉冲击与已学外功招式的演练升级，直接转化为实战武力并同步写入技能栏。',
        statusWhenReached: 'partial',
        unlockCondition: {
          requiredAnyFlags: ['learned_lingbo', 'learned_yiyangzhi', 'learned_liumai', 'Wuxia_External_Unlocked'],
          description: '在主对话中习得至少一门外功招式（如凌波微步、一阳指或六脉神剑）',
        },
        unlockedCapabilities: ['extraordinary_meridians', 'external_arts'],
      },
      {
        stageIndex: 3,
        title: '混修改脉 · 奇物炼化',
        description: '支持多门已学内功同修调和、特殊功法（如北冥逆运、易筋洗髓）改易经脉，并炼化莽牯朱蛤、千年冰蚕等天地奇物。',
        statusWhenReached: 'active',
        unlockCondition: {
          requiredAnyFlags: ['Wuxia_Mixed_Cultivation', 'ate_manggu_zhuhai', 'wuyazi_legacy_done', 'learned_xiaowuxiang', 'got_bingcan'],
          description: '修习两门及以上内功，或获得奇物/无崖子传承后开启混修改脉与奇物炼化',
        },
        unlockedCapabilities: ['mixed_inner', 'meridian_rewrite', 'elixir_consume'],
      },
      {
        stageIndex: 4,
        title: '融会贯通 · 逍遥无极新脉',
        description: '将多门高阶内功融会贯通，凝练古今未有的独门融合脉络，踏入武林神话绝巅。',
        statusWhenReached: 'active',
        unlockCondition: {
          requiredAnyFlags: ['liumai_perfected', 'sweeping_monk_enlightenment', 'martial_arts_transcendent', 'Wuxia_Fusion_Ready'],
          description: '六脉神剑大圆满、少林藏经阁论道顿悟或内功修为臻至化境后解锁融脉',
        },
        unlockedCapabilities: ['inner_art_fusion'],
      },
    ],
    linkedEventIds: [
      'ev_tl_004',
      'ev_tl_013',
      'ev_tl_024',
      'ev_tl_070',
      'ev_tl_071',
      'ev_tl_078',
      'ev_tl_083',
      'ev_tl_086',
      'ev_tl_099',
      'ev_tl_118',
      'ev_tl_121',
      'ev_tl_122',
      'ev_tl_123',
      'ev_tl_124',
      'ev_tl_125',
      'ev_tl_126',
      'ev_tl_127',
    ],
    metrics: [],
    actions: [
      {
        id: 'act_tl_meditate',
        label: '寻清静处盘膝打坐运转内功冲脉',
        description: '在主对话中耗费时辰吐纳行气，正文描写与耗时将自动同步至经脉系统。',
        unlockedFromStage: 1,
        promptInstruction: '我寻一处清静无人之所盘膝打坐，沉心运转已学内功心法，引动丹田真气缓缓冲击尚未贯通的经脉穴位。',
      },
      {
        id: 'act_tl_practice_ext',
        label: '演武拆招精进已学外功绝学',
        description: '在主对话中演练已习得的外功招式，体会内功催动与招式精进并同步熟练度。',
        unlockedFromStage: 2,
        promptInstruction: '我在空旷庭院或山间空地静心演练已学外功招式，以体内真气贯注其中，细细体悟招意与步法衔接。',
      },
    ],
    narrativeRolePrompt:
      '本剧本已挂载【天龙武学与周身经脉体系】。严守以下铁律：① 主角未解锁的内功与外功绝对尚未学会，禁止凭空施展；② 仅当本轮主对话中主角明确通过拜师请教、参悟秘籍、传功或完成对应武学事件正式习得某功法时，才在 JSON 的 Meridian_Updates 中解锁；③ 主对话中的打坐吐纳、冲脉突破、演武练招、吸纳内力或服食丹药奇物，务必如实写入 Meridian_Updates，确保主对话修炼与经脉系统实时同步！',
    meridianData: {
      realmName: '未入武道 · 书生之躯',
      internalQi: 0,
      maxInternalQi: 60,
      martialTalent: 84,
      totalCultivationHours: 0,
      strictDialogueUnlock: true,
      meridians,
      innerArts,
      fusedVeins: [],
      externalArts,
      elixirs,
      specialTraits: [],
    },
  };

  return syncMeridianModuleSummary(baseModule);
}

function normalizeMartialName(name: string): string {
  return String(name || '')
    .trim()
    .replace(/[《》「」【】\s·•・]/g, '')
    .toLowerCase();
}

function findMatchingInnerArt(arts: InnerArtTemplate[], queryName: string): InnerArtTemplate | undefined {
  const norm = normalizeMartialName(queryName);
  if (!norm) return undefined;
  return arts.find((a) => {
    const an = normalizeMartialName(a.name);
    return an === norm || an.includes(norm) || norm.includes(an);
  });
}

function findMatchingExternalArt(arts: ExternalMartialArt[], queryName: string): ExternalMartialArt | undefined {
  const norm = normalizeMartialName(queryName);
  if (!norm) return undefined;
  return arts.find((a) => {
    const an = normalizeMartialName(a.name);
    const sn = normalizeMartialName(a.linkedSkillName);
    return an === norm || sn === norm || an.includes(norm) || norm.includes(an);
  });
}

function findMatchingMeridian(channels: MeridianChannel[], queryName: string): MeridianChannel | undefined {
  const norm = normalizeMartialName(queryName);
  if (!norm) return undefined;
  return channels.find((ch) => {
    const cn = normalizeMartialName(ch.name);
    return ch.id === queryName || cn === norm || cn.includes(norm) || norm.includes(cn);
  });
}

const DIALOGUE_LEARN_PROOF_REGEX =
  /(?:习得|学会|领悟|参悟|传授|相授|亲授|授以|练成|初成|入门|印入脑海|记熟|口诀|心法|指点|灌入|灌顶|贯入|传承|吸纳|秘籍|秘卷|帛卷|图谱|壁画|梵文|掌意|剑意|身法)/;

const DIALOGUE_CULTIVATE_REGEX =
  /(?:打坐|吐纳|闭关|盘膝|运功|运转内力|运转真气|行气|冲穴|冲击经脉|打通经脉|调息|静坐修炼|潜心修炼|勤修|演练|习练|拆招|苦练|精进|修炼内功|修炼武功)/;

function upsertSkillIntoList(skills: Skill[], skill: Skill): Skill[] {
  const next = [...skills];
  const normTarget = normalizeMartialName(skill.Name);
  const idx = next.findIndex((s) => {
    const ns = normalizeMartialName(s.Name);
    return ns === normTarget || (normTarget.length >= 3 && (ns.includes(normTarget) || normTarget.includes(ns)));
  });
  if (idx >= 0) {
    next[idx] = {
      ...next[idx],
      Name: next[idx].Name.length >= skill.Name.length ? next[idx].Name : skill.Name,
      Level: Math.max(Number(next[idx].Level || 1), Number(skill.Level || 1)),
      Description: skill.Description || next[idx].Description,
      Category: skill.Category || next[idx].Category,
    };
  } else {
    next.push(skill);
  }
  return next;
}

/**
 * Synchronizes Main Dialogue cultivation, martial learning, and completed martial events
 * directly into any mounted Wuxia Meridian module (and bi-directionally back into Protagonist.PowerSystem).
 */
export function syncMeridianModuleFromDialogueTurn(params: {
  modules?: WorldAuxiliaryModule[];
  meridianUpdate?: MeridianDialogueUpdate | null;
  userInput: string;
  narrative: string;
  minutesElapsed: number;
  currentDay: number;
  plotFlags: Record<string, any>;
  completedEvents?: WorldEventNode[];
  newlyCompletedEventIds?: string[];
  protagonist?: Protagonist;
}): {
  modules: WorldAuxiliaryModule[];
  unlockedFlags: Record<string, boolean>;
  notices: string[];
  protagonistPowerDelta: number;
  skillUpserts: Skill[];
  realmName?: string;
} {
  if (!Array.isArray(params.modules) || params.modules.length === 0) {
    return {
      modules: params.modules || [],
      unlockedFlags: {},
      notices: [],
      protagonistPowerDelta: 0,
      skillUpserts: [],
    };
  }

  const unlockedFlags: Record<string, boolean> = {};
  const notices: string[] = [];
  let protagonistPowerDelta = 0;
  const skillUpserts: Skill[] = [];
  let resolvedRealmName: string | undefined;

  const completedIdSet = new Set((params.completedEvents || []).map((e) => e.id));
  const newEvSet = new Set(params.newlyCompletedEventIds || []);
  const combinedText = `${params.userInput || ''}\n${params.narrative || ''}`;
  const hasLearningProof = DIALOGUE_LEARN_PROOF_REGEX.test(combinedText) || newEvSet.size > 0;
  const existingSkills = Array.isArray(params.protagonist?.PowerSystem?.Skills)
    ? params.protagonist!.PowerSystem!.Skills!
    : [];

  const nextModules = params.modules.map((orig) => {
    if (!orig.meridianData) return orig;
    const mod = cloneMod(orig);
    const md = mod.meridianData!;
    let touched = false;
    const turnChanges: string[] = [];

    const ensureStageAtLeast = (stage: 1 | 2 | 3 | 4) => {
      if (mod.status === 'locked' || mod.currentStage < stage) {
        mod.currentStage = Math.max(mod.currentStage, stage);
        mod.status = mod.currentStage >= 3 ? 'active' : 'partial';
        touched = true;
      }
    };

    const syncFlagKey = (key: string) => `Meridian_Sync_${key}`;
    const alreadySynced = (key: string) => Boolean(params.plotFlags[syncFlagKey(key)] || unlockedFlags[syncFlagKey(key)]);
    const markSynced = (key: string) => {
      unlockedFlags[syncFlagKey(key)] = true;
    };

    // =========================================================================
    // PASS A: Deterministic Unlock & Sync from Completed Events / Plot Flags / Skills
    // =========================================================================
    for (const ia of md.innerArts) {
      const matchedFlag = (ia.unlockFlags || []).find((fl) => Boolean(params.plotFlags[fl]));
      const matchedEv = (ia.unlockEventIds || []).find((evId) => completedIdSet.has(evId));
      const matchedSkill = existingSkills.find((sk) => {
        const sn = normalizeMartialName(sk.Name);
        const an = normalizeMartialName(ia.name);
        return sn === an || (an.length >= 3 && sn.includes(an)) || (sn.length >= 3 && an.includes(sn));
      });

      if ((matchedFlag || matchedEv || matchedSkill) && ia.unlocked === false) {
        ia.unlocked = true;
        ia.level = Math.max(1, Number(matchedSkill?.Level) || 1);
        ia.unlockSource = matchedEv
          ? `剧情事件解锁 (${matchedEv})`
          : matchedFlag
            ? `剧情历程解锁 (${matchedFlag})`
            : `角色技能同步 (${matchedSkill?.Name})`;
        if (!md.innerArts.some((x) => x.unlocked !== false && x.active)) {
          ia.active = true;
        }
        unlockedFlags.Wuxia_Meridian_Awakened = true;
        ensureStageAtLeast(1);
        touched = true;
        turnChanges.push(`解锁内功「${ia.name}」Lv.${ia.level}`);
        notices.push(`经脉体系同步：正式解锁内功心法「${ia.name}」`);
      } else if (ia.unlocked !== false && matchedSkill && Number(matchedSkill.Level) > ia.level) {
        ia.level = Math.min(ia.maxLevel, Number(matchedSkill.Level));
        touched = true;
      }
    }

    for (const ea of md.externalArts) {
      const matchedFlag = (ea.unlockFlags || []).find((fl) => Boolean(params.plotFlags[fl]));
      const matchedEv = (ea.unlockEventIds || []).find((evId) => completedIdSet.has(evId));
      const matchedSkill = existingSkills.find((sk) => {
        const sn = normalizeMartialName(sk.Name);
        const an = normalizeMartialName(ea.name);
        return sn === an || (an.length >= 3 && sn.includes(an)) || (sn.length >= 3 && an.includes(sn));
      });

      if ((matchedFlag || matchedEv || matchedSkill) && ea.unlocked === false) {
        ea.unlocked = true;
        ea.learned = true;
        ea.level = Math.max(1, Math.min(ea.maxLevel, Number(matchedSkill?.Level) || 1));
        ea.unlockSource = matchedEv
          ? `剧情事件解锁 (${matchedEv})`
          : matchedFlag
            ? `剧情历程解锁 (${matchedFlag})`
            : `角色技能同步 (${matchedSkill?.Name})`;
        unlockedFlags.Wuxia_External_Unlocked = true;
        ensureStageAtLeast(2);
        touched = true;
        turnChanges.push(`解锁外功「${ea.name}」Lv.${ea.level}`);
        notices.push(`经脉体系同步：正式解锁外功绝学「${ea.name}」Lv.${ea.level}`);
      } else if (ea.unlocked !== false && matchedSkill && Number(matchedSkill.Level) > ea.level) {
        ea.learned = true;
        ea.level = Math.min(ea.maxLevel, Number(matchedSkill.Level));
        touched = true;
      }
    }

    // Event-specific iconic Qi / Meridian / Elixir milestones (idempotent via sync flags)
    if ((params.plotFlags.learned_beiming || completedIdSet.has('ev_tl_004')) && !alreadySynced('tl_beiming_init')) {
      markSynced('tl_beiming_init');
      const lung = md.meridians.find((m) => m.id === 'm_lung');
      if (lung && lung.status === 'blocked') {
        lung.status = 'opened';
        lung.progress = 100;
      }
      md.maxInternalQi = Math.max(md.maxInternalQi + 140, 200);
      md.internalQi = Math.min(md.maxInternalQi, Math.max(md.internalQi + 120, 140));
      touched = true;
      turnChanges.push('北冥初成贯通手太阴肺经，丹田内力大增');
    }

    if ((params.plotFlags.wuyazi_legacy_done || completedIdSet.has('ev_tl_070') || completedIdSet.has('ev_tl_071')) && !alreadySynced('tl_wuyazi_qi')) {
      markSynced('tl_wuyazi_qi');
      const isFull = Boolean(params.plotFlags.inherited_wuyazi_full || completedIdSet.has('ev_tl_070'));
      const surge = isFull ? 380 : 240;
      md.maxInternalQi += surge;
      md.internalQi = Math.min(md.maxInternalQi, md.internalQi + surge);
      for (const mid of ['m_ren', 'm_chong']) {
        const ch = md.meridians.find((m) => m.id === mid);
        if (ch && ch.status !== 'opened' && ch.status !== 'altered') {
          ch.status = 'opened';
          ch.progress = 100;
        }
      }
      unlockedFlags.Wuxia_Mixed_Cultivation = true;
      ensureStageAtLeast(3);
      touched = true;
      turnChanges.push(`承接无崖子逍遥真气（内力上限 +${surge}，任冲二脉贯通）`);
      notices.push(`经脉体系同步：无崖子逍遥真气入体，内力上限 +${surge}，任脉与冲脉豁然贯通！`);
    }

    if ((params.plotFlags.liumai_perfected || params.plotFlags.absorbed_jiumozhi || completedIdSet.has('ev_tl_086')) && !alreadySynced('tl_jiumozhi_absorb')) {
      markSynced('tl_jiumozhi_absorb');
      md.maxInternalQi += 260;
      md.internalQi = Math.min(md.maxInternalQi, md.internalQi + 260);
      const liumai = md.externalArts.find((a) => a.id === 'tl_ext_liumai');
      if (liumai) {
        liumai.unlocked = true;
        liumai.learned = true;
        liumai.level = 10;
        liumai.proficiency = 100;
      }
      unlockedFlags.Wuxia_Fusion_Ready = true;
      ensureStageAtLeast(4);
      touched = true;
      turnChanges.push('吸纳鸠摩智毕生修为，六脉神剑臻至 Lv.10 大圆满');
    }

    if ((params.plotFlags.martial_arts_transcendent || completedIdSet.has('ev_tl_118')) && !alreadySynced('tl_transcendent_vein')) {
      markSynced('tl_transcendent_vein');
      if (!md.fusedVeins.some((v) => v.name.includes('无极'))) {
        md.fusedVeins.push({
          id: 'vein_tl_wuji',
          name: '逍遥北冥六脉无极脉',
          sourceArtNames: md.innerArts.filter((a) => a.unlocked !== false).map((a) => a.name).slice(0, 4),
          resultingAffinity: '混元无相',
          qiCapBonus: 260,
          externalLearningBonusPct: 45,
          combatPowerBonus: 45,
          description: '融汇北冥、小无相、逍遥诸般绝学于一炉的古今第一复合脉络。',
          createdDay: params.currentDay,
        });
        md.maxInternalQi += 260;
        md.internalQi = md.maxInternalQi;
        ensureStageAtLeast(4);
        touched = true;
        turnChanges.push('融会贯通铸就「逍遥北冥六脉无极脉」');
      }
    }

    // Sync Elixirs & Exotic Treasures from events/flags
    for (const item of md.elixirs) {
      const shouldAutoConsume = (item.autoConsumeOnFlags || []).some((fl) => Boolean(params.plotFlags[fl]));
      const shouldGrant =
        (item.unlockFlags || []).some((fl) => Boolean(params.plotFlags[fl])) ||
        (item.unlockEventIds || []).some((evId) => completedIdSet.has(evId));

      if (shouldAutoConsume && !alreadySynced(`elix_consume_${item.id}`)) {
        markSynced(`elix_consume_${item.id}`);
        md.maxInternalQi += item.maxQiBonus;
        md.internalQi = Math.min(md.maxInternalQi, md.internalQi + item.qiInstantGain);
        if (item.grantsTrait && !md.specialTraits.some((t) => t.name === item.grantsTrait!.name)) {
          md.specialTraits.push({
            id: `trait_${item.id}`,
            sourceName: item.name,
            ...item.grantsTrait,
          });
          turnChanges.push(`炼化奇物「${item.name}」觉醒「${item.grantsTrait.name}」`);
          notices.push(`经脉体系同步：奇物「${item.name}」炼化入体，觉醒「${item.grantsTrait.name}」！`);
        }
        if (item.id === 'tl_elix_bingcan') {
          const bcInner = md.innerArts.find((a) => a.id === 'tl_inner_bingcan');
          if (bcInner && bcInner.unlocked === false) {
            bcInner.unlocked = true;
            bcInner.level = 1;
            bcInner.unlockSource = '炼化千年冰蚕觉醒';
          }
        }
        unlockedFlags.Wuxia_Mixed_Cultivation = true;
        ensureStageAtLeast(3);
        touched = true;
      } else if (shouldGrant && !alreadySynced(`elix_grant_${item.id}`)) {
        markSynced(`elix_grant_${item.id}`);
        item.quantity += 1;
        touched = true;
        turnChanges.push(`获得丹药/奇物「${item.name}」×1`);
        notices.push(`经脉体系同步：收入丹药/奇物「${item.name}」×1`);
      }
    }

    // =========================================================================
    // PASS B: Structured AI `Meridian_Updates` from Call B JSON
    // =========================================================================
    const upd = params.meridianUpdate;
    let aiHandledCultivation = false;

    if (upd && typeof upd === 'object') {
      // 1. Unlocked Inner Arts (strictly requires dialogue learning proof!)
      for (const uia of upd.unlockedInnerArts || []) {
        if (!uia?.name || !hasLearningProof) continue;
        const existing = findMatchingInnerArt(md.innerArts, uia.name);
        if (existing) {
          if (existing.unlocked === false) {
            existing.unlocked = true;
            existing.level = Math.max(1, Math.min(existing.maxLevel, Number(uia.level) || 1));
            existing.unlockSource = uia.source || `第${params.currentDay}天主对话正式习得`;
            if (uia.activate !== false && (!md.innerArts.some((x) => x.unlocked !== false && x.active) || mod.currentStage >= 3)) {
              existing.active = true;
            }
            unlockedFlags.Wuxia_Meridian_Awakened = true;
            ensureStageAtLeast(1);
            touched = true;
            turnChanges.push(`主对话习得内功「${existing.name}」Lv.${existing.level}`);
            notices.push(`经脉体系同步：主对话正式习得内功「${existing.name}」`);
          }
        } else {
          // Newly learned world inner art in main dialogue
          const newArt: InnerArtTemplate = {
            id: `inner_dlg_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
            name: uia.name.trim(),
            tierLabel: uia.archetype === 'inclusive_bridge' ? '兼容心法' : uia.archetype === 'meridian_rewrite' ? '改脉心法' : '主线习得心法',
            affinity: uia.affinity || '中正',
            archetype: uia.archetype || 'standard',
            description: uia.description?.trim() || `第${params.currentDay}天于主对话剧情中正式习得的内功心法。`,
            level: Math.max(1, Math.min(10, Number(uia.level) || 1)),
            maxLevel: 10,
            exp: 0,
            active: uia.activate !== false && (!md.innerArts.some((x) => x.unlocked !== false && x.active) || mod.currentStage >= 3),
            qiGainPerHour: 22,
            externalLearningBonusPct: uia.archetype === 'inclusive_bridge' ? 40 : 18,
            unlocked: true,
            unlockSource: uia.source || `第${params.currentDay}天主对话正式习得`,
          };
          md.innerArts.push(newArt);
          unlockedFlags.Wuxia_Meridian_Awakened = true;
          ensureStageAtLeast(1);
          touched = true;
          turnChanges.push(`主对话习得新内功「${newArt.name}」Lv.${newArt.level}`);
          notices.push(`经脉体系同步：主对话正式习得内功「${newArt.name}」`);
        }
      }

      // 2. Unlocked External Arts (strictly requires dialogue learning proof!)
      for (const uea of upd.unlockedExternalArts || []) {
        if (!uea?.name || !hasLearningProof) continue;
        const existing = findMatchingExternalArt(md.externalArts, uea.name);
        if (existing) {
          if (existing.unlocked === false) {
            existing.unlocked = true;
            existing.learned = true;
            existing.level = Math.max(1, Math.min(existing.maxLevel, Number(uea.level) || 1));
            existing.unlockSource = uea.source || `第${params.currentDay}天主对话正式习得`;
            unlockedFlags.Wuxia_External_Unlocked = true;
            ensureStageAtLeast(2);
            protagonistPowerDelta += existing.powerPerLevel;
            touched = true;
            turnChanges.push(`主对话习得外功「${existing.name}」Lv.${existing.level}`);
            notices.push(`经脉体系同步：主对话正式习得外功「${existing.name}」Lv.${existing.level}`);
          }
        } else {
          const lv = Math.max(1, Math.min(10, Number(uea.level) || 1));
          const pPerLv = Math.max(3, Math.min(20, Number(uea.powerPerLevel) || 10));
          const newExt: ExternalMartialArt = {
            id: `ext_dlg_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
            name: uea.name.trim(),
            category: uea.category || '拳掌',
            preferredAffinity: uea.preferredAffinity || '中正',
            description: uea.description?.trim() || `第${params.currentDay}天于主对话剧情中正式习得的外功绝学。`,
            level: lv,
            maxLevel: 10,
            proficiency: 0,
            learned: true,
            powerPerLevel: pPerLv,
            difficulty: 1.15,
            linkedSkillName: uea.name.trim(),
            unlocked: true,
            unlockSource: uea.source || `第${params.currentDay}天主对话正式习得`,
          };
          md.externalArts.push(newExt);
          unlockedFlags.Wuxia_External_Unlocked = true;
          ensureStageAtLeast(2);
          protagonistPowerDelta += pPerLv * lv;
          touched = true;
          turnChanges.push(`主对话习得新外功「${newExt.name}」Lv.${lv}`);
          notices.push(`经脉体系同步：主对话正式习得外功「${newExt.name}」Lv.${lv}`);
        }
      }

      // 3. Direct meditation hours in main dialogue
      const medHrs = Number(upd.meditationHours || 0);
      if (medHrs > 0 && md.innerArts.some((a) => a.unlocked !== false)) {
        aiHandledCultivation = true;
        const clampedHours = Math.max(0.5, Math.min(24, medHrs));
        ensureStageAtLeast(1);
        if (!md.innerArts.some((a) => a.unlocked !== false && a.active)) {
          const firstUnlocked = md.innerArts.find((a) => a.unlocked !== false);
          if (firstUnlocked) firstUnlocked.active = true;
        }
        const harmony = computeInnerArtHarmony(md);
        const qiGain = Math.round(harmony.qiGainPerHourTotal * clampedHours);
        const capGrow = Math.max(2, Math.round(qiGain * 0.25));
        md.maxInternalQi += capGrow;
        md.internalQi = Math.min(md.maxInternalQi, md.internalQi + qiGain);
        md.totalCultivationHours = Math.round((md.totalCultivationHours + clampedHours) * 10) / 10;

        for (const ia of md.innerArts) {
          if (ia.unlocked === false || !ia.active || ia.level >= ia.maxLevel) continue;
          ia.exp += Math.round(clampedHours * 16 * (harmony.harmonyPct / 100));
          while (ia.exp >= 100 && ia.level < ia.maxLevel) {
            ia.exp -= 100;
            ia.level += 1;
            turnChanges.push(`内功「${ia.name}」晋升至 Lv.${ia.level}`);
          }
        }

        const targetCh = upd.targetMeridianName
          ? findMatchingMeridian(md.meridians, upd.targetMeridianName)
          : md.meridians.find((m) => m.status === 'opening' || (m.status === 'blocked' && (mod.currentStage >= 2 || m.group === 'primary_12')));
        if (targetCh && targetCh.status !== 'opened' && targetCh.status !== 'altered') {
          const push = Math.round(clampedHours * (14 + md.martialTalent * 0.16) * (harmony.harmonyPct / 100));
          targetCh.progress = Math.min(100, targetCh.progress + push);
          if (targetCh.progress >= 100) {
            targetCh.status = 'opened';
            md.maxInternalQi += targetCh.qiCapBonus;
            md.internalQi = Math.min(md.maxInternalQi, md.internalQi + Math.round(targetCh.qiCapBonus * 0.5));
            protagonistPowerDelta += targetCh.group === 'extraordinary_8' ? 8 : 4;
            turnChanges.push(`主对话打坐贯通「${targetCh.name}」(上限+${targetCh.qiCapBonus})`);
          } else {
            targetCh.status = 'opening';
            turnChanges.push(`主对话打坐 ${clampedHours}h：内力+${qiGain}，「${targetCh.name}」${targetCh.progress}%`);
          }
        } else {
          turnChanges.push(`主对话打坐 ${clampedHours}h：内力+${qiGain}，上限+${capGrow}`);
        }
        touched = true;
      }

      // 4. Explicit meridian breakthroughs
      for (const mName of upd.meridianOpenedNames || []) {
        const ch = findMatchingMeridian(md.meridians, mName);
        if (ch && ch.status !== 'opened' && ch.status !== 'altered') {
          ch.status = 'opened';
          ch.progress = 100;
          md.maxInternalQi += ch.qiCapBonus;
          md.internalQi = Math.min(md.maxInternalQi, md.internalQi + Math.round(ch.qiCapBonus * 0.5));
          protagonistPowerDelta += ch.group === 'extraordinary_8' ? 8 : 4;
          touched = true;
          turnChanges.push(`贯通经脉「${ch.name}」`);
        }
      }

      // 5. Direct Qi delta (absorption, transmission, etc.)
      if (typeof upd.maxInternalQiDelta === 'number' && upd.maxInternalQiDelta !== 0) {
        const capped = Math.max(-100, Math.min(350, Math.round(upd.maxInternalQiDelta)));
        md.maxInternalQi = Math.max(60, md.maxInternalQi + capped);
        touched = true;
      }
      if (typeof upd.internalQiDelta === 'number' && upd.internalQiDelta !== 0) {
        const capped = Math.max(-200, Math.min(350, Math.round(upd.internalQiDelta)));
        md.internalQi = Math.max(0, Math.min(md.maxInternalQi, md.internalQi + capped));
        touched = true;
        if (capped > 0) turnChanges.push(`丹田内力 +${capped}`);
      }

      // 6. Practiced Inner Arts (only unlocked arts!)
      for (const pia of upd.practicedInnerArts || []) {
        const art = findMatchingInnerArt(md.innerArts, pia.name);
        if (!art || art.unlocked === false) continue;
        aiHandledCultivation = true;
        if (pia.activate) art.active = true;
        if (pia.levelDelta && pia.levelDelta > 0) {
          art.level = Math.min(art.maxLevel, art.level + Math.min(2, Math.round(pia.levelDelta)));
        }
        if (pia.expDelta && pia.expDelta > 0) {
          art.exp += Math.min(100, Math.round(pia.expDelta));
          while (art.exp >= 100 && art.level < art.maxLevel) {
            art.exp -= 100;
            art.level += 1;
          }
        }
        touched = true;
        turnChanges.push(`修炼内功「${art.name}」至 Lv.${art.level}(${art.exp}%)`);
      }

      // 7. Practiced External Arts (only unlocked arts!)
      for (const pea of upd.practicedExternalArts || []) {
        const art = findMatchingExternalArt(md.externalArts, pea.name);
        if (!art || art.unlocked === false) continue;
        aiHandledCultivation = true;
        const rate = computeExternalArtLearningRate(art, md);
        const gain = pea.proficiencyDelta && pea.proficiencyDelta > 0
          ? Math.min(100, Math.round(pea.proficiencyDelta * rate.multiplier))
          : rate.proficiencyPerSession;
        art.learned = true;
        if (art.level === 0) art.level = 1;
        art.proficiency += gain;
        const prevLv = art.level;
        if (pea.levelDelta && pea.levelDelta > 0) {
          art.level = Math.min(art.maxLevel, art.level + Math.min(2, Math.round(pea.levelDelta)));
        }
        while (art.proficiency >= 100 && art.level < art.maxLevel) {
          art.proficiency -= 100;
          art.level += 1;
        }
        if (art.level > prevLv) {
          protagonistPowerDelta += (art.level - prevLv) * art.powerPerLevel;
          turnChanges.push(`演武突破：外功「${art.name}」升至 Lv.${art.level}`);
        } else {
          turnChanges.push(`演练外功「${art.name}」熟练度 ${art.proficiency}%`);
        }
        touched = true;
      }

      // 8. Meridian rewrite via special inner art
      if (upd.rewroteMeridiansByArt) {
        const art = findMatchingInnerArt(md.innerArts, upd.rewroteMeridiansByArt);
        if (art && art.unlocked !== false && art.archetype === 'meridian_rewrite' && art.rewriteMeridianIds?.length) {
          for (const mid of art.rewriteMeridianIds) {
            const ch = md.meridians.find((m) => m.id === mid);
            if (ch && ch.status !== 'altered') {
              ch.status = 'altered';
              ch.progress = 100;
              ch.alteredBy = art.name;
              ch.alteredEffect = art.rewriteEffectLabel || '特殊内功改道拓宽';
              md.maxInternalQi += 40;
              touched = true;
              turnChanges.push(`以「${art.name}」改易「${ch.name}」`);
            }
          }
        }
      }

      // 9. Fused Meridian Vein in dialogue
      if (upd.fusedVein?.name && Array.isArray(upd.fusedVein.sourceArtNames) && upd.fusedVein.sourceArtNames.length >= 2) {
        const matchedSources = upd.fusedVein.sourceArtNames
          .map((n) => findMatchingInnerArt(md.innerArts, n))
          .filter((a): a is InnerArtTemplate => Boolean(a && a.unlocked !== false));
        if (matchedSources.length >= 2 && !md.fusedVeins.some((v) => v.name === upd.fusedVein!.name)) {
          const totalLv = matchedSources.reduce((s, a) => s + Math.max(1, a.level), 0);
          const qiCapBonus = 70 + totalLv * 22;
          const powerBonus = 6 + totalLv * 2;
          md.fusedVeins.push({
            id: `vein_dlg_${Date.now()}`,
            name: upd.fusedVein.name.trim(),
            sourceArtNames: matchedSources.map((a) => a.name),
            resultingAffinity: '混元无相',
            qiCapBonus,
            externalLearningBonusPct: 15 + matchedSources.length * 8,
            combatPowerBonus: powerBonus,
            description: upd.fusedVein.description?.trim() || `融会贯通 ${matchedSources.map((a) => a.name).join(' + ')} 所铸新脉络。`,
            createdDay: params.currentDay,
          });
          md.maxInternalQi += qiCapBonus;
          md.internalQi = Math.min(md.maxInternalQi, md.internalQi + Math.round(qiCapBonus * 0.6));
          protagonistPowerDelta += powerBonus;
          ensureStageAtLeast(4);
          touched = true;
          turnChanges.push(`主对话融会贯通铸就新脉络「${upd.fusedVein.name}」`);
        }
      }

      // 10. Consumed & Obtained Elixirs
      for (const ce of upd.consumedElixirs || []) {
        if (!ce?.name) continue;
        const matched = md.elixirs.find((e) => normalizeMartialName(e.name).includes(normalizeMartialName(ce.name)) || normalizeMartialName(ce.name).includes(normalizeMartialName(e.name)));
        const qiG = matched ? matched.qiInstantGain : Math.max(0, Math.min(200, Number(ce.qiGain) || 50));
        const capG = matched ? matched.maxQiBonus : Math.max(0, Math.min(180, Number(ce.maxQiBonus) || 40));
        if (matched && matched.quantity > 0) matched.quantity -= 1;
        md.maxInternalQi += capG;
        md.internalQi = Math.min(md.maxInternalQi, md.internalQi + qiG);
        const traitSpec = matched?.grantsTrait || (ce.traitName ? {
          name: ce.traitName,
          effect: ce.traitEffect || '服食奇物觉醒之特殊体质',
          poisonImmunity: ce.poisonImmunity,
          unlockedAffinity: ce.unlockedAffinity,
          powerBonus: 12,
        } : undefined);
        if (traitSpec && !md.specialTraits.some((t) => t.name === traitSpec.name)) {
          md.specialTraits.push({
            id: `trait_dlg_${Date.now()}_${Math.random().toString(36).slice(2, 4)}`,
            sourceName: matched?.name || ce.name,
            ...traitSpec,
          });
          protagonistPowerDelta += traitSpec.powerBonus || 0;
        }
        if ((matched?.id === 'tl_elix_bingcan' || ce.name.includes('冰蚕')) && !md.innerArts.find((a) => a.id === 'tl_inner_bingcan')?.unlocked) {
          const bc = md.innerArts.find((a) => a.id === 'tl_inner_bingcan');
          if (bc) {
            bc.unlocked = true;
            bc.level = 1;
            bc.unlockSource = '主对话炼化千年冰蚕觉醒';
          }
        }
        touched = true;
        turnChanges.push(`主对话炼化「${matched?.name || ce.name}」(内力+${qiG})`);
      }

      for (const oe of upd.obtainedElixirs || []) {
        if (!oe?.name) continue;
        const matched = md.elixirs.find((e) => normalizeMartialName(e.name).includes(normalizeMartialName(oe.name)) || normalizeMartialName(oe.name).includes(normalizeMartialName(e.name)));
        const qty = Math.max(1, Math.min(5, Number(oe.quantity) || 1));
        if (matched) {
          matched.quantity += qty;
        } else {
          md.elixirs.push({
            id: `elix_dlg_${Date.now()}_${Math.random().toString(36).slice(2, 4)}`,
            name: oe.name.trim(),
            kind: oe.kind || 'elixir',
            quantity: qty,
            description: oe.description?.trim() || '主对话剧情中获得的丹药或奇物。',
            qiInstantGain: Math.max(0, Math.min(180, Number(oe.qiInstantGain) || 60)),
            maxQiBonus: Math.max(0, Math.min(150, Number(oe.maxQiBonus) || 40)),
          });
        }
        touched = true;
        turnChanges.push(`获得丹药/奇物「${oe.name}」×${qty}`);
      }
    }

    // =========================================================================
    // PASS C: Deterministic Main-Dialogue Cultivation Fallback (when AI omits Meridian_Updates)
    // =========================================================================
    const unlockedInnerArts = md.innerArts.filter((a) => a.unlocked !== false);
    if (!aiHandledCultivation && unlockedInnerArts.length > 0 && DIALOGUE_CULTIVATE_REGEX.test(combinedText)) {
      const estHours = Math.max(0.5, Math.min(8, Math.round(((params.minutesElapsed || 45) / 60) * 10) / 10));
      if (!unlockedInnerArts.some((a) => a.active)) {
        unlockedInnerArts[0].active = true;
      }
      const harmony = computeInnerArtHarmony(md);
      const qiGain = Math.max(5, Math.round(harmony.qiGainPerHourTotal * estHours));
      const capGrow = Math.max(2, Math.round(qiGain * 0.25));
      md.maxInternalQi += capGrow;
      md.internalQi = Math.min(md.maxInternalQi, md.internalQi + qiGain);
      md.totalCultivationHours = Math.round((md.totalCultivationHours + estHours) * 10) / 10;

      for (const ia of unlockedInnerArts) {
        if (!ia.active || ia.level >= ia.maxLevel) continue;
        ia.exp += Math.max(8, Math.round(estHours * 16 * (harmony.harmonyPct / 100)));
        while (ia.exp >= 100 && ia.level < ia.maxLevel) {
          ia.exp -= 100;
          ia.level += 1;
        }
      }

      // Check if a specific meridian was named in dialogue, else advance current opening/next primary meridian
      const namedCh = md.meridians.find((m) => {
        const shortName = m.name.replace(/（.*）/, '');
        return combinedText.includes(shortName) || combinedText.includes(m.name);
      });
      const targetCh =
        (namedCh && namedCh.status !== 'opened' && namedCh.status !== 'altered' ? namedCh : undefined) ||
        md.meridians.find((m) => m.status === 'opening') ||
        md.meridians.find((m) => m.status === 'blocked' && (mod.currentStage >= 2 || m.group === 'primary_12'));
      if (targetCh) {
        const push = Math.max(6, Math.round(estHours * (12 + md.martialTalent * 0.14) * (harmony.harmonyPct / 100)));
        targetCh.progress = Math.min(100, targetCh.progress + push);
        if (targetCh.progress >= 100) {
          targetCh.status = 'opened';
          md.maxInternalQi += targetCh.qiCapBonus;
          md.internalQi = Math.min(md.maxInternalQi, md.internalQi + Math.round(targetCh.qiCapBonus * 0.5));
          protagonistPowerDelta += targetCh.group === 'extraordinary_8' ? 8 : 4;
          turnChanges.push(`主对话修炼贯通「${targetCh.name}」`);
        } else {
          targetCh.status = 'opening';
          turnChanges.push(`主对话修炼 ${estHours}h：内力+${qiGain}，「${targetCh.name}」冲穴至 ${targetCh.progress}%`);
        }
      }

      // Also check if any ALREADY-UNLOCKED external art was explicitly practiced in dialogue
      for (const ea of md.externalArts) {
        if (ea.unlocked === false) continue;
        if (combinedText.includes(ea.name) && ea.level < ea.maxLevel) {
          const rate = computeExternalArtLearningRate(ea, md);
          ea.learned = true;
          if (ea.level === 0) ea.level = 1;
          ea.proficiency += Math.round(rate.proficiencyPerSession * Math.min(1.5, Math.max(0.5, estHours / 2)));
          while (ea.proficiency >= 100 && ea.level < ea.maxLevel) {
            ea.proficiency -= 100;
            ea.level += 1;
            protagonistPowerDelta += ea.powerPerLevel;
            turnChanges.push(`主对话演练突破：「${ea.name}」升至 Lv.${ea.level}`);
          }
        }
      }
      touched = true;
    }

    // Unlock Stage 3 flag automatically when >= 2 inner arts are unlocked
    const totalUnlockedInner = md.innerArts.filter((a) => a.unlocked !== false).length;
    if (totalUnlockedInner >= 1) {
      unlockedFlags.Wuxia_Meridian_Awakened = true;
      ensureStageAtLeast(1);
    }
    if (md.externalArts.some((a) => a.unlocked !== false)) {
      unlockedFlags.Wuxia_External_Unlocked = true;
      ensureStageAtLeast(2);
    }
    if (totalUnlockedInner >= 2) {
      unlockedFlags.Wuxia_Mixed_Cultivation = true;
      ensureStageAtLeast(3);
    }

    // =========================================================================
    // PASS D: Strict Bijection Sync back to Protagonist.PowerSystem.Skills
    // =========================================================================
    if (mod.status !== 'locked') {
      for (const ea of md.externalArts) {
        if (ea.unlocked === false || !ea.learned || ea.level <= 0) continue;
        skillUpserts.push({
          Name: ea.linkedSkillName || ea.name,
          Level: ea.level,
          Category: ea.category,
          Description: `${ea.category}外功 · ${ea.description}（累计武力增益 +${ea.level * ea.powerPerLevel}）`,
          PowerBonus: ea.level * ea.powerPerLevel,
        });
      }
      for (const ia of md.innerArts) {
        if (ia.unlocked === false || ia.level <= 0) continue;
        skillUpserts.push({
          Name: ia.name,
          Level: ia.level,
          Category: '内功',
          Description: `${ia.tierLabel} · ${ia.description}`,
        });
      }
      for (const tr of md.specialTraits) {
        skillUpserts.push({
          Name: tr.name,
          Level: 5,
          Category: '体质',
          Description: tr.effect,
          PowerBonus: tr.powerBonus,
        });
      }
      for (const fv of md.fusedVeins) {
        skillUpserts.push({
          Name: fv.name,
          Level: 10,
          Category: '融脉绝学',
          Description: fv.description,
          PowerBonus: fv.combatPowerBonus,
        });
      }
    }

    if (touched) {
      mod.lastUpdatedDay = params.currentDay;
      mod.lastChangeNote = upd?.changeNote || turnChanges.slice(0, 3).join('；') || mod.lastChangeNote;
      if (turnChanges.length > 0 && notices.length === 0) {
        notices.push(`经脉同步：${turnChanges.slice(0, 2).join('；')}`);
      }
    }

    const synced = syncMeridianModuleSummary(mod);
    if (synced.status !== 'locked' && synced.meridianData) {
      resolvedRealmName = synced.meridianData.realmName;
    }
    return synced;
  });

  // Deduplicate skillUpserts cleanly
  let dedupedSkills: Skill[] = [];
  for (const sk of skillUpserts) {
    dedupedSkills = upsertSkillIntoList(dedupedSkills, sk);
  }

  return {
    modules: nextModules,
    unlockedFlags,
    notices,
    protagonistPowerDelta,
    skillUpserts: dedupedSkills,
    realmName: resolvedRealmName,
  };
}

export function formatMeridianDataForAIPrompt(mod: WorldAuxiliaryModule): string {
  const md = mod.meridianData;
  if (!md) return '';
  if (mod.status === 'locked') {
    const lockedInner = md.innerArts.filter((a) => a.unlocked === false).map((a) => a.name).join('、');
    const lockedExt = md.externalArts.filter((a) => a.unlocked === false).map((a) => a.name).join('、');
    return [
      `  武道状态：尚未启蒙（经脉闭塞，尚未习得任何内外功！严禁让主角凭空施展未学武功）`,
      lockedInner ? `  待剧情习得内功：${lockedInner}` : '',
      lockedExt ? `  待剧情习得外功：${lockedExt}` : '',
      `  同步规则：仅当本轮主对话中主角明确参悟秘籍/拜师请教/完成武学事件正式习得武功时，在 JSON 的 Meridian_Updates 中返回 unlockedInnerArts / unlockedExternalArts！`,
    ]
      .filter(Boolean)
      .join('\n');
  }
  const opened = md.meridians.filter((m) => m.status === 'opened' || m.status === 'altered');
  const altered = md.meridians.filter((m) => m.status === 'altered');
  const unlockedInner = md.innerArts.filter((a) => a.unlocked !== false);
  const lockedInner = md.innerArts.filter((a) => a.unlocked === false).map((a) => a.name);
  const activeInner = unlockedInner
    .filter((a) => a.active)
    .map((a) => `${a.name} Lv.${a.level}(${a.affinity})`)
    .join(' + ');
  const standbyInner = unlockedInner
    .filter((a) => !a.active)
    .map((a) => `${a.name} Lv.${a.level}`)
    .join('、');
  const fused = md.fusedVeins.map((v) => `${v.name}(由${v.sourceArtNames.join('+')}融合)`).join('、');
  const learnedExt = md.externalArts
    .filter((a) => a.unlocked !== false && a.learned)
    .map((a) => `${a.name} Lv.${a.level}`)
    .join('、');
  const lockedExt = md.externalArts
    .filter((a) => a.unlocked === false)
    .map((a) => a.name);
  const traits = md.specialTraits.map((t) => `${t.name}(${t.effect})`).join('、');
  const heldElixirs = md.elixirs.filter((e) => e.quantity > 0).map((e) => `${e.name}×${e.quantity}`).join('、');

  return [
    `  武道修为：${md.realmName} | 内力 ${Math.round(md.internalQi)}/${Math.round(md.maxInternalQi)} | 贯通经脉 ${opened.length}/${md.meridians.length}条${altered.length ? `（其中异变改道 ${altered.map((a) => a.name).join('、')}）` : ''}`,
    activeInner ? `  当前运转内功：${activeInner}` : '  当前运转内功：（暂无，须先运转已学内功）',
    standbyInner ? `  已解锁备用内功：${standbyInner}` : '',
    fused ? `  融会贯通新脉络：${fused}` : '',
    learnedExt ? `  已习得外功（与技能栏双射）：${learnedExt}` : '  已习得外功：（尚未习得）',
    traits ? `  奇物特殊体质/特效：${traits}` : '',
    heldElixirs ? `  囊中持有丹药/奇物：${heldElixirs}` : '',
    lockedInner.length || lockedExt.length
      ? `  【严格锁定·尚未习得禁止凭空施展】：内功[${lockedInner.join('、') || '无'}] 外功[${lockedExt.join('、') || '无'}]`
      : '',
  ]
    .filter(Boolean)
    .join('\n');
}
