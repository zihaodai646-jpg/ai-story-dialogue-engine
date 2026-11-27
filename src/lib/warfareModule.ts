import {
  GameState,
  ModuleActionSideEffects,
  WarfareArmy,
  WarfareAuthorityRole,
  WarfareBattleLogEntry,
  WarfareCampaign,
  WarfareCampaignEvent,
  WarfareCity,
  WarfareDialogueUpdate,
  WarfareFacilityType,
  WarfareFaction,
  WarfareGeneral,
  WarfareMilitaryTech,
  WarfareModuleData,
  WarfareRoute,
  WarfareUnitType,
  WorldAuxiliaryModule,
  ExternalWarTheater,
} from '../types';

export const WARFARE_STAGE_LABELS: Record<number, string> = {
  0: '尚未涉足战局（未解锁）',
  1: '普通民众 / 战局亲历者（观战与外部战乱情报）',
  2: '统兵将领（受命亲自率军行军攻城与临阵决断）',
  3: '割据统治者（招募训练、任命将领、修筑设施、御驾亲征）',
  4: '天下霸主 / 统一国策（全境军工列装与统一天下终局）',
};

export const WARFARE_ROLE_LABELS: Record<WarfareAuthorityRole, string> = {
  commoner: '普通民众（无兵权）',
  general: '统兵将领（率军实操）',
  ruler: '政权统治者（国策与兵权）',
};

export const UNIT_SPECS: Record<
  WarfareUnitType,
  {
    baseSpeedKmPerDay: number;
    recruitCostPer1000: number;
    monthlyUpkeepPer1000: number;
    attackWeight: number;
    siegeWeight: number;
    description: string;
  }
> = {
  步兵: {
    baseSpeedKmPerDay: 25,
    recruitCostPer1000: 1800,
    monthlyUpkeepPer1000: 260,
    attackWeight: 1.0,
    siegeWeight: 1.05,
    description: '攻守均衡的主力步卒，日行约 25 公里，适合长线推进与守城。',
  },
  骑兵: {
    baseSpeedKmPerDay: 48,
    recruitCostPer1000: 3600,
    monthlyUpkeepPer1000: 520,
    attackWeight: 1.38,
    siegeWeight: 0.72,
    description: '机动奔袭利器，日行约 48 公里，得养马场加成后更具突袭威力。',
  },
  弓弩: {
    baseSpeedKmPerDay: 27,
    recruitCostPer1000: 2300,
    monthlyUpkeepPer1000: 310,
    attackWeight: 1.15,
    siegeWeight: 1.12,
    description: '远程压制主力，守关与攻城压制城头守军效果显著。',
  },
  攻城营: {
    baseSpeedKmPerDay: 17,
    recruitCostPer1000: 3200,
    monthlyUpkeepPer1000: 450,
    attackWeight: 0.85,
    siegeWeight: 1.75,
    description: '携带云梯、冲车与抛石机，日行仅 17 公里，但破城效率极高。',
  },
  水师: {
    baseSpeedKmPerDay: 36,
    recruitCostPer1000: 2900,
    monthlyUpkeepPer1000: 410,
    attackWeight: 1.12,
    siegeWeight: 1.18,
    description: '擅沿河谷水道疾进，对水城与江防重镇具备天然优势。',
  },
};

export const FACILITY_CATALOG: Record<
  WarfareFacilityType,
  {
    name: string;
    cost: number;
    maxLevel: number;
    effectSummary: string;
    preferredTerrains?: string[];
  }
> = {
  horse_ranch: {
    name: '官营养马场',
    cost: 4200,
    maxLevel: 3,
    effectSummary: '骑兵招募费 -20%/级，己方骑兵机动 +12%/级、野战冲锋 +10%/级',
    preferredTerrains: ['平原', '草原'],
  },
  great_wall: {
    name: '长城与雄关壁垒',
    cost: 7500,
    maxLevel: 3,
    effectSummary: '城防值 +45%/级，敌军围城破防效率 -32%/级，显著稳固边疆',
    preferredTerrains: ['关隘', '山城'],
  },
  arsenal: {
    name: '官造军械工坊',
    cost: 4800,
    maxLevel: 3,
    effectSummary: '全军列装军工科技费用 -15%/级，新募部队初始训练度 +8/级',
  },
  granary: {
    name: '屯田常平粮仓',
    cost: 3600,
    maxLevel: 3,
    effectSummary: '本城月税收 +18%/级，全军月度粮饷维护费 -8%/级',
  },
  beacon_tower: {
    name: '烽火警备台',
    cost: 2800,
    maxLevel: 3,
    effectSummary: '预警敌军偷袭与粮道伏击，降低本城叛乱与突袭损失',
  },
};

function cloneMod(mod: WorldAuxiliaryModule): WorldAuxiliaryModule {
  return JSON.parse(JSON.stringify(mod));
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function pushLog(
  wd: WarfareModuleData,
  category: WarfareBattleLogEntry['category'],
  text: string
) {
  wd.battleLogs.unshift({
    id: `wlog_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    day: wd.warDay,
    category,
    text,
  });
  if (wd.battleLogs.length > 60) {
    wd.battleLogs = wd.battleLogs.slice(0, 60);
  }
}

export function getControlTierLabel(effectiveControlPct: number, governanceStrength: number): string {
  const composite = effectiveControlPct * 0.55 + governanceStrength * 0.45;
  if (composite >= 82) return '铁腕实控 · 令行禁止';
  if (composite >= 62) return '稳固掌权 · 政令畅通';
  if (composite >= 42) return '有限实控 · 藩镇掣肘';
  return '弱势傀儡 · 尾大不掉';
}

export function getCityFacilityLevel(city: WarfareCity, type: WarfareFacilityType): number {
  return city.facilities.find((f) => f.type === type)?.level || 0;
}

export function getFactionFacilityTotal(
  wd: WarfareModuleData,
  factionId: string,
  type: WarfareFacilityType
): number {
  return wd.cities
    .filter((c) => c.factionId === factionId)
    .reduce((sum, c) => sum + getCityFacilityLevel(c, type), 0);
}

export function findRouteBetween(
  wd: WarfareModuleData,
  cityA: string,
  cityB: string
): WarfareRoute | undefined {
  return wd.routes.find(
    (r) =>
      (r.fromCityId === cityA && r.toCityId === cityB) ||
      (r.fromCityId === cityB && r.toCityId === cityA)
  );
}

export function getAdjacentCityIds(wd: WarfareModuleData, cityId: string): string[] {
  const res: string[] = [];
  for (const r of wd.routes) {
    if (r.fromCityId === cityId) res.push(r.toCityId);
    else if (r.toCityId === cityId) res.push(r.fromCityId);
  }
  return res;
}

/**
 * Computes realistic daily march speed (km/day) considering unit type, terrain,
 * built Post Road (驿道), Horse Ranch (养马场), military tech, and command/discipline.
 */
export function computeEffectiveMarchSpeedKmPerDay(
  wd: WarfareModuleData,
  army: WarfareArmy,
  route: WarfareRoute
): { speedKmPerDay: number; estimatedDays: number; breakdown: string[] } {
  const breakdown: string[] = [];
  let speed = army.baseSpeedKmPerDay || UNIT_SPECS[army.unitType]?.baseSpeedKmPerDay || 25;
  breakdown.push(`${army.unitType}基础 ${speed}km/日`);

  // Terrain modifier
  speed *= route.terrainSpeedMultiplier;
  if (route.terrainSpeedMultiplier !== 1) {
    breakdown.push(`${route.terrainLabel} ×${route.terrainSpeedMultiplier.toFixed(2)}`);
  }

  // Post Road (驿道) bonus
  if (route.hasPostRoad && route.postRoadLevel > 0) {
    const roadMult = 1 + 0.35 + (route.postRoadLevel - 1) * 0.12;
    speed *= roadMult;
    breakdown.push(`驿道 Lv.${route.postRoadLevel} +${Math.round((roadMult - 1) * 100)}%`);
  }

  // Horse ranch bonus for cavalry
  if (army.unitType === '骑兵') {
    const ranchLevels = Math.min(6, getFactionFacilityTotal(wd, army.factionId, 'horse_ranch'));
    if (ranchLevels > 0) {
      const ranchMult = 1 + ranchLevels * 0.12;
      speed *= ranchMult;
      breakdown.push(`养马场良驹 +${Math.round(ranchLevels * 12)}%`);
    }
  }

  // Equipped military tech speed bonus
  let techSpeedPct = 0;
  for (const tid of army.equippedTechIds) {
    const t = wd.militaryTechs.find((m) => m.id === tid && m.unlocked);
    if (t) techSpeedPct += t.marchSpeedBonusPct;
  }
  if (techSpeedPct > 0) {
    speed *= 1 + techSpeedPct / 100;
    breakdown.push(`军工科技 +${techSpeedPct}%`);
  }

  // General command bonus (subtle realistic discipline boost)
  const general = army.generalId ? wd.generals.find((g) => g.id === army.generalId) : undefined;
  if (general && general.command >= 75) {
    const cmdBonus = Math.round((general.command - 70) * 0.4);
    speed *= 1 + cmdBonus / 100;
    breakdown.push(`名将调度 +${cmdBonus}%`);
  }

  // Clamp to realistic pre-modern / semi-modern ground march ceiling so giant map never teleports
  const finalSpeed = Math.max(8, Math.min(95, Math.round(speed * 10) / 10));
  const estimatedDays = Math.max(1, Math.ceil(route.distanceKm / finalSpeed));
  return { speedKmPerDay: finalSpeed, estimatedDays, breakdown };
}

export function computeArmyCombatPower(wd: WarfareModuleData, army: WarfareArmy): {
  fieldPower: number;
  siegePower: number;
  casualtyReductionPct: number;
} {
  if (army.troops <= 0 || army.status === 'destroyed') {
    return { fieldPower: 0, siegePower: 0, casualtyReductionPct: 0 };
  }
  const spec = UNIT_SPECS[army.unitType] || UNIT_SPECS['步兵'];
  const general = army.generalId ? wd.generals.find((g) => g.id === army.generalId) : undefined;

  let techAttackPct = 0;
  let techSiegePct = 0;
  let casualtyRedPct = 0;
  for (const tid of army.equippedTechIds) {
    const t = wd.militaryTechs.find((m) => m.id === tid && m.unlocked);
    if (t) {
      techAttackPct += t.attackBonusPct;
      techSiegePct += t.siegeBonusPct;
      casualtyRedPct += t.casualtyReductionPct;
    }
  }

  const ranchBonusPct =
    army.unitType === '骑兵'
      ? Math.min(50, getFactionFacilityTotal(wd, army.factionId, 'horse_ranch') * 10)
      : 0;

  const trainFactor = 0.65 + (army.training / 100) * 0.7;
  const moraleFactor = 0.6 + (army.morale / 100) * 0.6;
  const cmdFactor = general ? 0.85 + (general.command / 100) * 0.45 : 0.75;
  const rulerFactor = army.isRulerLeading ? 1.18 : 1.0;

  const baseUnits = army.troops / 100;
  const fieldPower = Math.round(
    baseUnits *
      spec.attackWeight *
      trainFactor *
      moraleFactor *
      cmdFactor *
      rulerFactor *
      (1 + (techAttackPct + ranchBonusPct) / 100)
  );
  const siegePower = Math.round(
    baseUnits *
      spec.siegeWeight *
      trainFactor *
      moraleFactor *
      cmdFactor *
      rulerFactor *
      (1 + techSiegePct / 100)
  );

  return {
    fieldPower,
    siegePower,
    casualtyReductionPct: Math.min(55, casualtyRedPct),
  };
}

export function syncWarfareModuleSummary(mod: WorldAuxiliaryModule): WorldAuxiliaryModule {
  const wd = mod.warfareData;
  if (!wd) return mod;

  // Sync faction military powers
  for (const fac of wd.factions) {
    const facArmies = wd.armies.filter((a) => a.factionId === fac.id && a.status !== 'destroyed');
    const facCities = wd.cities.filter((c) => c.factionId === fac.id);
    const armyPow = facArmies.reduce((sum, a) => sum + computeArmyCombatPower(wd, a).fieldPower, 0);
    const garrisonPow = facCities.reduce((sum, c) => sum + Math.round(c.garrisonTroops / 110), 0);
    fac.militaryPower = armyPow + garrisonPow;
  }

  const playerCities = wd.cities.filter((c) => c.factionId === wd.playerFactionId);
  const totalCities = Math.max(1, wd.cities.length);
  const territoryPct = Math.round((playerCities.length / totalCities) * 100);
  const playerArmies = wd.armies.filter((a) => a.factionId === wd.playerFactionId && a.status !== 'destroyed');
  const totalTroops =
    playerArmies.reduce((s, a) => s + a.troops, 0) +
    playerCities.reduce((s, c) => s + c.garrisonTroops, 0);
  const playerFaction = wd.factions.find((f) => f.id === wd.playerFactionId);
  const activeCampaigns = wd.campaigns.filter((c) => c.phase === 'marching' || c.phase === 'encircling' || c.phase === 'assaulting').length;
  const activeExternalWars = wd.externalWars.filter((e) => e.status === 'active').length;

  mod.metrics = [
    {
      id: 'war_territory',
      label: '疆域占领',
      value: playerCities.length,
      maxValue: totalCities,
      unit: `城 (${territoryPct}%)`,
      visibleFromStage: 1,
    },
    {
      id: 'war_troops',
      label: '可战总兵力',
      value: totalTroops,
      unit: '人',
      visibleFromStage: 1,
    },
    {
      id: 'war_control',
      label: '实控 / 统治力',
      value: Math.round((wd.effectiveControlPct + wd.governanceStrength) / 2),
      maxValue: 100,
      unit: '%',
      visibleFromStage: 2,
    },
    {
      id: 'war_treasury',
      label: '军费国库',
      value: Math.round(wd.warTreasury),
      unit: '两',
      visibleFromStage: 3,
    },
    {
      id: 'war_frontlines',
      label: '进行中战事',
      value: activeCampaigns + activeExternalWars,
      unit: '线',
      visibleFromStage: 1,
    },
  ];

  // Auto-sync stage with role if unlocked
  if (mod.status !== 'locked') {
    if (wd.playerRole === 'ruler' && territoryPct >= wd.unificationTargetPct) {
      mod.currentStage = 4;
      mod.status = 'active';
    } else if (wd.playerRole === 'ruler') {
      mod.currentStage = Math.max(mod.currentStage, 3);
      mod.status = mod.currentStage >= 4 ? 'active' : 'partial';
    } else if (wd.playerRole === 'general') {
      mod.currentStage = Math.max(2, Math.min(mod.currentStage, 2));
      mod.status = 'partial';
    } else {
      mod.currentStage = 1;
      mod.status = 'partial';
    }
  }

  if (playerFaction) {
    playerFaction.treasury = wd.warTreasury;
  }

  return mod;
}

/**
 * Builds the default Continental Grand-Strategy Warfare Module Prototype.
 */
export function createWarfareModulePrototype(startStage: 0 | 1 | 2 | 3 | 4 = 3): WorldAuxiliaryModule {
  const initialRole: WarfareAuthorityRole =
    startStage >= 3 ? 'ruler' : startStage === 2 ? 'general' : 'commoner';

  const factions: WarfareFaction[] = [
    {
      id: 'fac_player',
      name: '大夏中枢',
      shortName: '夏',
      colorHex: '#f59e0b',
      rulerName: '主角阵营',
      isPlayerFaction: true,
      treasury: 24000,
      militaryPower: 0,
      diplomacyWithPlayer: 'self',
      description: '居中原腹心、坐拥丰饶粮仓与雄关要隘的实控政权，既可北拒铁骑亦可南图一统。',
    },
    {
      id: 'fac_north',
      name: '北朔汗国',
      shortName: '朔',
      colorHex: '#ef4444',
      rulerName: '拓跋烈',
      isPlayerFaction: false,
      treasury: 21000,
      militaryPower: 0,
      diplomacyWithPlayer: 'hostile',
      description: '盘踞塞北草原与幽燕险关的强悍骑兵帝国，屡屡南下叩关并与南楚争夺中原东翼。',
    },
    {
      id: 'fac_south',
      name: '南楚联盟',
      shortName: '楚',
      colorHex: '#38bdf8',
      rulerName: '楚昭王',
      isPlayerFaction: false,
      treasury: 26500,
      militaryPower: 0,
      diplomacyWithPlayer: 'neutral',
      description: '据大江天险与江南财赋之地的富庶联军，水师精锐、守城坚固，正与北朔激战于襄阳。',
    },
    {
      id: 'fac_west',
      name: '西戎诸部',
      shortName: '戎',
      colorHex: '#a855f7',
      rulerName: '赫连赤',
      isPlayerFaction: false,
      treasury: 14500,
      militaryPower: 0,
      diplomacyWithPlayer: 'neutral',
      description: '控扼河西丝路与优质牧场的西域强藩，盛产战马，常趁中原内耗伺机东进。',
    },
  ];

  const cities: WarfareCity[] = [
    {
      id: 'city_lingxiao',
      name: '凌霄京师',
      region: '中原腹心',
      factionId: 'fac_player',
      isCapital: true,
      isPlayerBase: true,
      xKm: 760,
      yKm: 560,
      terrain: '平原',
      population: 480000,
      garrisonTroops: 9500,
      wallLevel: 6,
      defenseRating: 78,
      taxIncomePerMonth: 4200,
      publicOrder: 82,
      facilities: [
        {
          type: 'granary',
          name: '屯田常平粮仓',
          level: 1,
          builtDay: 1,
          effectSummary: '本城月税收 +18%，全军月度粮饷维护费 -8%',
        },
      ],
      description: '四方官道交汇之帝都，城墙高厚、粮仓充盈，是全国军政中枢。',
    },
    {
      id: 'city_zhendong',
      name: '镇东雄关',
      region: '北疆咽喉',
      factionId: 'fac_player',
      xKm: 980,
      yKm: 390,
      terrain: '关隘',
      population: 145000,
      garrisonTroops: 6800,
      wallLevel: 7,
      defenseRating: 88,
      taxIncomePerMonth: 1650,
      publicOrder: 76,
      facilities: [
        {
          type: 'beacon_tower',
          name: '烽火警备台',
          level: 1,
          builtDay: 1,
          effectSummary: '预警北朔骑兵南下与粮道伏击',
        },
      ],
      description: '扼守南北交通咽喉的险要雄关，若在此修筑长城壁垒可一夫当关。',
    },
    {
      id: 'city_yunchuan',
      name: '云川平原',
      region: '西翼粮仓',
      factionId: 'fac_player',
      xKm: 540,
      yKm: 670,
      terrain: '平原',
      population: 310000,
      garrisonTroops: 4500,
      wallLevel: 4,
      defenseRating: 58,
      taxIncomePerMonth: 2800,
      publicOrder: 80,
      facilities: [],
      description: '水草丰美、沃野千里的产粮与牧马要地，极适合兴建养马场与屯田粮仓。',
    },
    {
      id: 'city_yanmen',
      name: '雁门北口',
      region: '幽燕边塞',
      factionId: 'fac_north',
      xKm: 1120,
      yKm: 270,
      terrain: '关隘',
      population: 130000,
      garrisonTroops: 7200,
      wallLevel: 6,
      defenseRating: 80,
      taxIncomePerMonth: 1500,
      publicOrder: 70,
      facilities: [],
      description: '北朔汗国南侵中原的前进大营，囤积大量战马与攻城物资。',
    },
    {
      id: 'city_shuofang',
      name: '朔方铁城',
      region: '塞北王庭',
      factionId: 'fac_north',
      isCapital: true,
      xKm: 860,
      yKm: 150,
      terrain: '草原',
      population: 260000,
      garrisonTroops: 11000,
      wallLevel: 5,
      defenseRating: 75,
      taxIncomePerMonth: 2600,
      publicOrder: 78,
      facilities: [
        {
          type: 'horse_ranch',
          name: '官营养马场',
          level: 2,
          builtDay: 1,
          effectSummary: '塞北铁骑良驹基地',
        },
      ],
      description: '北朔汗国王庭所在，控弦控马数万，铁骑精锐冠绝北方。',
    },
    {
      id: 'city_langjuxu',
      name: '狼居胥原',
      region: '大漠草原',
      factionId: 'fac_north',
      xKm: 520,
      yKm: 200,
      terrain: '草原',
      population: 110000,
      garrisonTroops: 5200,
      wallLevel: 3,
      defenseRating: 52,
      taxIncomePerMonth: 1200,
      publicOrder: 72,
      facilities: [],
      description: '辽阔无垠的天然牧场，连接塞北王庭与西戎河西走廊。',
    },
    {
      id: 'city_xiangyang',
      name: '襄阳重镇',
      region: '江汉锁钥',
      factionId: 'fac_south',
      xKm: 1240,
      yKm: 620,
      terrain: '水城',
      population: 340000,
      garrisonTroops: 8600,
      wallLevel: 7,
      defenseRating: 86,
      taxIncomePerMonth: 3100,
      publicOrder: 68,
      facilities: [],
      description: '南楚北境门户，正遭北朔偏师围攻，城高池深但久战疲敝。',
    },
    {
      id: 'city_jiangling',
      name: '江陵水城',
      region: '江南首府',
      factionId: 'fac_south',
      isCapital: true,
      xKm: 1140,
      yKm: 930,
      terrain: '水城',
      population: 520000,
      garrisonTroops: 11500,
      wallLevel: 6,
      defenseRating: 84,
      taxIncomePerMonth: 4800,
      publicOrder: 85,
      facilities: [],
      description: '南楚联盟陪都与财赋核心，水网密布、艨艟云集。',
    },
    {
      id: 'city_liangzhou',
      name: '凉州牧野',
      region: '河西走廊',
      factionId: 'fac_west',
      xKm: 300,
      yKm: 490,
      terrain: '草原',
      population: 185000,
      garrisonTroops: 6400,
      wallLevel: 5,
      defenseRating: 68,
      taxIncomePerMonth: 2000,
      publicOrder: 74,
      facilities: [
        {
          type: 'horse_ranch',
          name: '官营养马场',
          level: 1,
          builtDay: 1,
          effectSummary: '河西良马产区',
        },
      ],
      description: '商旅驼队与西域铁骑必经之咽喉重镇。',
    },
    {
      id: 'city_yumen',
      name: '玉门沙城',
      region: '西域边城',
      factionId: 'fac_west',
      isCapital: true,
      xKm: 170,
      yKm: 760,
      terrain: '山城',
      population: 160000,
      garrisonTroops: 7600,
      wallLevel: 5,
      defenseRating: 72,
      taxIncomePerMonth: 1900,
      publicOrder: 75,
      facilities: [],
      description: '西戎诸部大本营，外围戈壁绵延，易守难攻。',
    },
  ];

  const routes: WarfareRoute[] = [
    {
      id: 'rt_lx_zd',
      fromCityId: 'city_lingxiao',
      toCityId: 'city_zhendong',
      distanceKm: 280,
      terrainLabel: '官道平原',
      terrainSpeedMultiplier: 1.0,
      hasPostRoad: true,
      postRoadLevel: 1,
      postRoadBuildCost: 3400,
    },
    {
      id: 'rt_lx_yc',
      fromCityId: 'city_lingxiao',
      toCityId: 'city_yunchuan',
      distanceKm: 250,
      terrainLabel: '官道平原',
      terrainSpeedMultiplier: 1.0,
      hasPostRoad: true,
      postRoadLevel: 1,
      postRoadBuildCost: 3000,
    },
    {
      id: 'rt_zd_ym',
      fromCityId: 'city_zhendong',
      toCityId: 'city_yanmen',
      distanceKm: 210,
      terrainLabel: '险峻山道',
      terrainSpeedMultiplier: 0.72,
      hasPostRoad: false,
      postRoadLevel: 0,
      postRoadBuildCost: 4200,
    },
    {
      id: 'rt_zd_xy',
      fromCityId: 'city_zhendong',
      toCityId: 'city_xiangyang',
      distanceKm: 350,
      terrainLabel: '丘陵林道',
      terrainSpeedMultiplier: 0.85,
      hasPostRoad: false,
      postRoadLevel: 0,
      postRoadBuildCost: 4600,
    },
    {
      id: 'rt_lx_xy',
      fromCityId: 'city_lingxiao',
      toCityId: 'city_xiangyang',
      distanceKm: 490,
      terrainLabel: '河谷水道',
      terrainSpeedMultiplier: 0.92,
      hasPostRoad: false,
      postRoadLevel: 0,
      postRoadBuildCost: 5400,
    },
    {
      id: 'rt_yc_lz',
      fromCityId: 'city_yunchuan',
      toCityId: 'city_liangzhou',
      distanceKm: 310,
      terrainLabel: '戈壁荒漠',
      terrainSpeedMultiplier: 0.78,
      hasPostRoad: false,
      postRoadLevel: 0,
      postRoadBuildCost: 4400,
    },
    {
      id: 'rt_yc_jl',
      fromCityId: 'city_yunchuan',
      toCityId: 'city_jiangling',
      distanceKm: 650,
      terrainLabel: '丘陵林道',
      terrainSpeedMultiplier: 0.82,
      hasPostRoad: false,
      postRoadLevel: 0,
      postRoadBuildCost: 6800,
    },
    {
      id: 'rt_ym_sf',
      fromCityId: 'city_yanmen',
      toCityId: 'city_shuofang',
      distanceKm: 295,
      terrainLabel: '官道平原',
      terrainSpeedMultiplier: 0.96,
      hasPostRoad: true,
      postRoadLevel: 1,
      postRoadBuildCost: 3800,
    },
    {
      id: 'rt_ym_xy',
      fromCityId: 'city_yanmen',
      toCityId: 'city_xiangyang',
      distanceKm: 380,
      terrainLabel: '丘陵林道',
      terrainSpeedMultiplier: 0.86,
      hasPostRoad: false,
      postRoadLevel: 0,
      postRoadBuildCost: 4800,
    },
    {
      id: 'rt_sf_ljx',
      fromCityId: 'city_shuofang',
      toCityId: 'city_langjuxu',
      distanceKm: 350,
      terrainLabel: '官道平原',
      terrainSpeedMultiplier: 0.95,
      hasPostRoad: false,
      postRoadLevel: 0,
      postRoadBuildCost: 4000,
    },
    {
      id: 'rt_ljx_lz',
      fromCityId: 'city_langjuxu',
      toCityId: 'city_liangzhou',
      distanceKm: 370,
      terrainLabel: '戈壁荒漠',
      terrainSpeedMultiplier: 0.76,
      hasPostRoad: false,
      postRoadLevel: 0,
      postRoadBuildCost: 4700,
    },
    {
      id: 'rt_lz_ymc',
      fromCityId: 'city_liangzhou',
      toCityId: 'city_yumen',
      distanceKm: 300,
      terrainLabel: '戈壁荒漠',
      terrainSpeedMultiplier: 0.75,
      hasPostRoad: false,
      postRoadLevel: 0,
      postRoadBuildCost: 4100,
    },
    {
      id: 'rt_xy_jl',
      fromCityId: 'city_xiangyang',
      toCityId: 'city_jiangling',
      distanceKm: 330,
      terrainLabel: '河谷水道',
      terrainSpeedMultiplier: 0.98,
      hasPostRoad: true,
      postRoadLevel: 1,
      postRoadBuildCost: 3900,
    },
  ];

  const generals: WarfareGeneral[] = [
    {
      id: 'gen_protagonist',
      name: '主角（亲自统军）',
      factionId: 'fac_player',
      isProtagonist: true,
      title: initialRole === 'ruler' ? '最高统帅 · 御驾亲征' : '征北先锋将领',
      command: 82,
      valor: 84,
      loyalty: 100,
      ambition: 20,
      trait: '身先士卒 · 亲自督战时绝无倒戈之虞',
      status: 'active',
      assignedArmyId: initialRole === 'general' ? 'army_p1' : null,
      stipendCost: 0,
    },
    {
      id: 'gen_yue',
      name: '沈振远',
      factionId: 'fac_player',
      title: '镇北老将',
      command: 86,
      valor: 79,
      loyalty: 88,
      ambition: 24,
      trait: '老成持重 · 守城与围城稳健',
      status: 'active',
      assignedArmyId: initialRole === 'general' ? null : 'army_p1',
      stipendCost: 850,
    },
    {
      id: 'gen_han',
      name: '韩骁',
      factionId: 'fac_player',
      title: '骠骑校尉',
      command: 79,
      valor: 91,
      loyalty: 48,
      ambition: 78,
      trait: '悍勇善战 · 野心勃勃（低统治力下须防叛乱或阵前倒戈）',
      status: 'active',
      assignedArmyId: 'army_p2',
      stipendCost: 1100,
    },
    {
      id: 'gen_lin',
      name: '林昭',
      factionId: 'fac_player',
      title: '工兵参将',
      command: 74,
      valor: 65,
      loyalty: 76,
      ambition: 36,
      trait: '擅造攻城器械与急行军整备',
      status: 'active',
      assignedArmyId: null,
      stipendCost: 650,
    },
  ];

  const armies: WarfareArmy[] = [
    {
      id: 'army_p1',
      name: '龙骧中军营',
      factionId: 'fac_player',
      unitType: '步兵',
      troops: 12000,
      maxTroops: 15000,
      training: 74,
      morale: 82,
      baseSpeedKmPerDay: UNIT_SPECS['步兵'].baseSpeedKmPerDay,
      locationCityId: 'city_zhendong',
      generalId: initialRole === 'general' ? 'gen_protagonist' : 'gen_yue',
      isRulerLeading: false,
      equippedTechIds: [],
      monthlyUpkeep: Math.round((12000 / 1000) * UNIT_SPECS['步兵'].monthlyUpkeepPer1000),
      status: 'garrisoned',
      activeCampaignId: null,
    },
    {
      id: 'army_p2',
      name: '玄甲轻骑营',
      factionId: 'fac_player',
      unitType: '骑兵',
      troops: 6000,
      maxTroops: 8000,
      training: 78,
      morale: 80,
      baseSpeedKmPerDay: UNIT_SPECS['骑兵'].baseSpeedKmPerDay,
      locationCityId: 'city_lingxiao',
      generalId: 'gen_han',
      isRulerLeading: false,
      equippedTechIds: [],
      monthlyUpkeep: Math.round((6000 / 1000) * UNIT_SPECS['骑兵'].monthlyUpkeepPer1000),
      status: 'garrisoned',
      activeCampaignId: null,
    },
    {
      id: 'army_north_1',
      name: '北朔狼骑主力',
      factionId: 'fac_north',
      unitType: '骑兵',
      troops: 14000,
      maxTroops: 16000,
      training: 82,
      morale: 86,
      baseSpeedKmPerDay: 48,
      locationCityId: 'city_yanmen',
      generalId: null,
      equippedTechIds: [],
      monthlyUpkeep: 7200,
      status: 'garrisoned',
      activeCampaignId: null,
    },
    {
      id: 'army_south_1',
      name: '南楚荆襄水步军',
      factionId: 'fac_south',
      unitType: '水师',
      troops: 13500,
      maxTroops: 16000,
      training: 76,
      morale: 78,
      baseSpeedKmPerDay: 36,
      locationCityId: 'city_xiangyang',
      generalId: null,
      equippedTechIds: [],
      monthlyUpkeep: 5500,
      status: 'garrisoned',
      activeCampaignId: null,
    },
  ];

  const militaryTechs: WarfareMilitaryTech[] = [
    {
      id: 'mtech_trebuchet',
      name: '回回配重抛石机',
      category: '火器攻城',
      sourceModule: 'indigenous',
      description: '军械工坊自研的大型配重攻城器械，可远程轰塌高阶城墙与敌楼。',
      unlocked: true,
      unlockRequirementLabel: '初始军工图纸（可直接列装）',
      equipCostPerArmy: 2600,
      attackBonusPct: 6,
      siegeBonusPct: 28,
      casualtyReductionPct: 5,
      marchSpeedBonusPct: 0,
    },
    {
      id: 'mtech_crossbow',
      name: '神臂连发强弩',
      category: '甲胄冷兵',
      sourceModule: 'indigenous',
      description: '穿透力极强的制式军弩，显著强化野战齐射与守城火力压制。',
      unlocked: true,
      unlockRequirementLabel: '初始军工图纸（可直接列装）',
      equipCostPerArmy: 2200,
      attackBonusPct: 14,
      siegeBonusPct: 10,
      casualtyReductionPct: 6,
      marchSpeedBonusPct: 0,
    },
    {
      id: 'mtech_field_med',
      name: '军用战地急救特效药剂',
      category: '军医后勤',
      sourceModule: 'research_import',
      description: '从科研模块导入的止血抗感染与创伤修复制剂，大幅减少行军疫病与攻城战损。',
      unlocked: false,
      unlockRequirementLabel: '需科研模块完成任意 1 项药物/保健研发后一键导入',
      equipCostPerArmy: 2800,
      attackBonusPct: 4,
      siegeBonusPct: 5,
      casualtyReductionPct: 26,
      marchSpeedBonusPct: 6,
    },
    {
      id: 'mtech_stamina_serum',
      name: '军用体能强行军合剂',
      category: '特种战具',
      sourceModule: 'research_import',
      description: '源自科研模块体能机能分支的耐力补给配方，令长途大地图行军疲惫减半、突击更疾。',
      unlocked: false,
      unlockRequirementLabel: '需科研模块解锁体能/细胞机能分支或 2 项以上成果后导入',
      equipCostPerArmy: 3500,
      attackBonusPct: 18,
      siegeBonusPct: 12,
      casualtyReductionPct: 12,
      marchSpeedBonusPct: 22,
    },
    {
      id: 'mtech_cannon',
      name: '青铜红夷攻城火炮',
      category: '火器攻城',
      sourceModule: 'research_import',
      description: '结合科研模块精密冶金与提纯工艺锻造的管形重炮，对城墙与长城壁垒具毁灭性打击。',
      unlocked: false,
      unlockRequirementLabel: '需科研模块设施达标或完成 3 项研发成果后导入',
      equipCostPerArmy: 5200,
      attackBonusPct: 24,
      siegeBonusPct: 46,
      casualtyReductionPct: 8,
      marchSpeedBonusPct: -4,
    },
  ];

  const externalWars: ExternalWarTheater[] = [
    {
      id: 'ext_war_north_south',
      title: '北朔汗国 ⚔ 南楚联盟 · 襄阳攻防大战',
      attackerFactionId: 'fac_north',
      defenderFactionId: 'fac_south',
      contestedCityId: 'city_xiangyang',
      status: 'active',
      attackerAdvantage: 54,
      intensityLabel: '围城血战',
      startedDay: 1,
      lastUpdateDay: 1,
      latestBulletin: '北朔大军南越丘陵围困南楚重镇襄阳，双方在汉水两岸爆发拉锯血战，大批流民涌向大夏边境。',
      impactOnWorld: '东南粮价上涨，襄阳守军疲敝；作为旁观民众可避祸求生，作为 C 国统治者可择机渔翁得利或售卖军粮牟利。',
    },
    {
      id: 'ext_war_west_north',
      title: '西戎诸部 ⚔ 北朔汗国 · 河西牧场摩擦',
      attackerFactionId: 'fac_west',
      defenderFactionId: 'fac_north',
      contestedCityId: 'city_langjuxu',
      status: 'active',
      attackerAdvantage: 42,
      intensityLabel: '边境摩擦',
      startedDay: 1,
      lastUpdateDay: 1,
      latestBulletin: '西戎铁骑趁北朔主力南下襄阳之际，频繁袭扰狼居胥原草场，牵制北朔西翼兵力。',
      impactOnWorld: '战马价格剧烈波动，北朔腹背受敌，我方北伐压力随之减轻。',
    },
  ];

  const wd: WarfareModuleData = {
    playerRole: initialRole,
    effectiveControlPct: startStage >= 4 ? 92 : startStage === 3 ? 68 : startStage === 2 ? 45 : 15,
    governanceStrength: startStage >= 4 ? 88 : startStage === 3 ? 64 : startStage === 2 ? 48 : 20,
    reputationScore: 15,
    playerFactionId: 'fac_player',
    playerCommandedArmyId: initialRole === 'general' ? 'army_p1' : null,
    warTreasury: startStage >= 3 ? 24000 : 0,
    warDay: 1,
    mapScaleKm: {
      widthKm: 1600,
      heightKm: 1100,
      regionName: '九州四域大战略图（1600km × 1100km）',
    },
    unificationTargetPct: 80,
    factions,
    cities,
    routes,
    generals,
    armies,
    campaigns: [],
    campaignEvents: [],
    militaryTechs,
    externalWars,
    battleLogs: [
      {
        id: 'wlog_init_1',
        day: 1,
        category: 'external_war',
        text: '【天下战报】北朔汗国大举南下围攻南楚重镇「襄阳」，天下局势骤然紧张。',
      },
      {
        id: 'wlog_init_2',
        day: 1,
        category: 'politics',
        text: `【军政总览】当前身份：${WARFARE_ROLE_LABELS[initialRole]}；九州十城按真实公里尺度展开，各城之间行军须遵循写实路程。`,
      },
    ],
  };

  const baseModule: WorldAuxiliaryModule = {
    id: 'mod_war_strategy',
    title: '战争、疆域大地图与国策推演系统',
    subtitle: '权限分级（民/将/君）· 真实公里大地图 · 驿道/养马场/长城 · 行军破城事件 · 外部列强战局',
    category: 'war_strategy',
    summary:
      '在大尺度城市与城际路网地图上推演真实战争：区分普通人、将领、统治者（含实控度与统治力强弱）权限；支持花钱募兵、练兵、任将、御驾亲征、修建驿道/养马场/长城、导入科研模块军事科技、触发行军与破城抉择事件、防范低忠诚将领叛乱倒戈，并同步推演外部 A/B 国战争。',
    accentColor: 'rose',
    status: startStage === 0 ? 'locked' : startStage >= 4 ? 'active' : 'partial',
    hiddenWhileLocked: false,
    currentStage: startStage,
    unlockCondition: {
      requiredAnyFlags: ['War_Module_Unlocked', 'War_General_Appointed', 'War_Ruler_Base_Established'],
      description: '需在剧情中卷入战乱、获授兵权或建立实控根据地后激活战争推演系统',
    },
    stages: [
      {
        stageIndex: 1,
        title: '普通民众 / 战局亲历者',
        description: '可查阅真实大世界城池归属、列强交战（A 国 vs B 国）实时战报与难民/物价冲击，无兵权与国政权。',
        statusWhenReached: 'partial',
        unlockCondition: {
          requiredAnyFlags: ['War_Module_Unlocked', 'War_General_Appointed', 'War_Ruler_Base_Established'],
          description: '在剧情中卷入战乱或关注天下军情后激活',
        },
        unlockedCapabilities: ['view_continental_map', 'monitor_external_wars'],
      },
      {
        stageIndex: 2,
        title: '统兵将领',
        description: '获授一支军团指挥权，可亲自率军按真实公里行军、围城强攻、应对阵前单挑与破城处置等突发事件。',
        statusWhenReached: 'partial',
        unlockCondition: {
          requiredAnyFlags: ['War_General_Appointed', 'War_Ruler_Base_Established'],
          description: '在剧情中获任领军将领后开放统兵指挥权',
        },
        unlockedCapabilities: ['lead_assigned_army', 'resolve_campaign_events'],
      },
      {
        stageIndex: 3,
        title: '割据统治者',
        description: '实控城池根据地，解锁国库财政、招募与训练军队、拨款分配将领、御驾亲征、修筑驿道/养马场/长城及干预外部战局。',
        statusWhenReached: 'partial',
        unlockCondition: {
          requiredAnyFlags: ['War_Ruler_Base_Established'],
          description: '实际掌控城池根据地成为一方统治者后解锁全套军政权能',
        },
        unlockedCapabilities: [
          'recruit_and_train',
          'assign_generals',
          'ruler_personal_march',
          'build_war_facilities',
          'intervene_external_war',
        ],
      },
      {
        stageIndex: 4,
        title: '天下霸主 / 统一国策',
        description: '联动科研模块导入尖端军工科技列装全军，推进大一统战役并在占领 80% 以上城池后触发统一天下结局。',
        statusWhenReached: 'active',
        unlockCondition: {
          requiredAnyFlags: ['War_Tech_Integration', 'War_World_Unified'],
          description: '掌控过半疆域或打通科研军工联动后进入霸主阶段',
        },
        unlockedCapabilities: ['research_military_tech', 'world_unification_ending'],
      },
    ],
    metrics: [],
    endingGateFlags: ['War_World_Unified'],
    actions: [
      {
        id: 'act_war_council',
        label: '召开军前御议定夺进兵方略',
        description: '在主对话中召集幕僚与将领推演沙盘，明确下一步行军、补给或外交干预决策。',
        unlockedFromStage: 2,
        promptInstruction: '我召集麾下将领与军师展开大地图沙盘御议，结合当前敌我城防、驿道补给与列强战局，商讨下一步军事行动方略。',
      },
      {
        id: 'act_war_inspect_front',
        label: '亲巡大营校阅军马安抚士气',
        description: '在主对话中巡视军营检阅操练、赏赐将士，稳固将领忠诚与军心。',
        unlockedFromStage: 2,
        promptInstruction: '我亲自前往大营校场检阅将士操练与军械整备，并对有功部将与悍卒颁下赏赐以稳固军心。',
      },
    ],
    narrativeRolePrompt:
      '本剧本已挂载【战争、疆域大地图与国策推演系统】。严守以下铁律：① 严格尊重主角当前战争权限（普通人不可凭空调兵，将领仅能统率受命之部，统治者受实控度与统治力制约）；② 大地图城市间距以数百公里计，行军必须耗费真实天数（修通驿道方可显著提速），严禁瞬移破城；③ 攻城、破城处置、阵前单挑、将领忠诚危机与外部列强（A/B国）战局进展须与模块状态保持一致！',
    warfareData: wd,
  };

  return syncWarfareModuleSummary(baseModule);
}

/**
 * Changes role / control / governance (used in sandbox testing or plot-driven transitions).
 */
export function setWarfareRoleAndControl(
  mod: WorldAuxiliaryModule,
  params: {
    role?: WarfareAuthorityRole;
    effectiveControlPct?: number;
    governanceStrength?: number;
    playerFactionId?: string;
  }
): { module: WorldAuxiliaryModule; ok: boolean; message: string } {
  const next = cloneMod(mod);
  const wd = next.warfareData;
  if (!wd) return { module: mod, ok: false, message: '缺少战争模块数据' };

  if (params.role) {
    wd.playerRole = params.role;
    const protGen = wd.generals.find((g) => g.isProtagonist);
    if (params.role === 'general') {
      const firstPlayerArmy = wd.armies.find((a) => a.factionId === wd.playerFactionId && a.status !== 'destroyed');
      if (firstPlayerArmy && protGen) {
        wd.playerCommandedArmyId = firstPlayerArmy.id;
        // Free previous general on that army
        for (const g of wd.generals) {
          if (g.assignedArmyId === firstPlayerArmy.id && !g.isProtagonist) g.assignedArmyId = null;
        }
        protGen.assignedArmyId = firstPlayerArmy.id;
        protGen.title = '受命统兵将领';
        firstPlayerArmy.generalId = protGen.id;
        firstPlayerArmy.isRulerLeading = false;
      }
      if (next.status !== 'locked') next.currentStage = 2;
    } else if (params.role === 'ruler') {
      if (protGen) protGen.title = '最高统帅 · 御驾亲征';
      if (wd.warTreasury <= 0) wd.warTreasury = 18000;
      if (next.status !== 'locked') next.currentStage = Math.max(next.currentStage, 3);
    } else {
      wd.playerCommandedArmyId = null;
      if (next.status !== 'locked') next.currentStage = 1;
    }
  }
  if (params.effectiveControlPct !== undefined) {
    wd.effectiveControlPct = clamp(Math.round(params.effectiveControlPct), 5, 100);
  }
  if (params.governanceStrength !== undefined) {
    wd.governanceStrength = clamp(Math.round(params.governanceStrength), 5, 100);
  }
  if (params.playerFactionId && wd.factions.some((f) => f.id === params.playerFactionId)) {
    wd.playerFactionId = params.playerFactionId;
    for (const f of wd.factions) {
      f.isPlayerFaction = f.id === params.playerFactionId;
      if (f.isPlayerFaction) f.diplomacyWithPlayer = 'self';
    }
  }

  next.lastChangeNote = `权限调整：${WARFARE_ROLE_LABELS[wd.playerRole]}（实控 ${wd.effectiveControlPct}% · 统治力 ${wd.governanceStrength}）`;
  pushLog(wd, 'politics', next.lastChangeNote);
  return { module: syncWarfareModuleSummary(next), ok: true, message: next.lastChangeNote };
}

/**
 * Ruler-only: Recruit troops into a new or existing army stationed at an owned city (costs money).
 */
export function recruitArmy(
  mod: WorldAuxiliaryModule,
  params: {
    cityId: string;
    unitType: WarfareUnitType;
    troopsToRecruit: number;
    targetArmyId?: string;
    newArmyName?: string;
    usePersonalMoney?: boolean;
  }
): {
  module: WorldAuxiliaryModule;
  sideEffects?: ModuleActionSideEffects;
  ok: boolean;
  message: string;
} {
  const next = cloneMod(mod);
  const wd = next.warfareData;
  if (!wd) return { module: mod, ok: false, message: '缺少战争模块数据' };
  if (wd.playerRole !== 'ruler') {
    return { module: mod, ok: false, message: '仅【政权统治者】拥有募兵扩军权能（普通人与将领无权自行征兵）。' };
  }

  const city = wd.cities.find((c) => c.id === params.cityId && c.factionId === wd.playerFactionId);
  if (!city) return { module: mod, ok: false, message: '只能在己方实控城池招募军队。' };

  const count = clamp(Math.round(params.troopsToRecruit / 500) * 500, 1000, 10000);
  if (city.population < count * 5) {
    return { module: mod, ok: false, message: `「${city.name}」青壮丁口不足，难以一次强征 ${count} 人。` };
  }

  const spec = UNIT_SPECS[params.unitType];
  const ranchLvl = params.unitType === '骑兵' ? Math.min(3, getFactionFacilityTotal(wd, wd.playerFactionId, 'horse_ranch')) : 0;
  const controlOverhead = wd.effectiveControlPct < 50 ? 1.2 : 1.0;
  const cost = Math.round((count / 1000) * spec.recruitCostPer1000 * (1 - ranchLvl * 0.2) * controlOverhead);

  if (!params.usePersonalMoney && wd.warTreasury < cost) {
    return {
      module: mod,
      ok: false,
      message: `军费国库不足！招募 ${count} 名${params.unitType}需 ${cost} 两，当前国库仅 ${Math.round(wd.warTreasury)} 两。`,
    };
  }

  if (!params.usePersonalMoney) {
    wd.warTreasury -= cost;
  }
  city.population = Math.max(10000, city.population - count);

  const arsenalLv = getCityFacilityLevel(city, 'arsenal');
  const initTraining = clamp(42 + arsenalLv * 8 + Math.round(wd.governanceStrength * 0.15), 35, 85);

  const existing = params.targetArmyId
    ? wd.armies.find((a) => a.id === params.targetArmyId && a.factionId === wd.playerFactionId && a.status === 'garrisoned')
    : undefined;

  if (existing && existing.locationCityId === city.id && existing.unitType === params.unitType) {
    existing.troops += count;
    existing.maxTroops = Math.max(existing.maxTroops, existing.troops);
    existing.training = Math.round((existing.training * 0.75) + (initTraining * 0.25));
    existing.monthlyUpkeep = Math.round((existing.troops / 1000) * spec.monthlyUpkeepPer1000);
    next.lastChangeNote = `于「${city.name}」耗费 ${cost} 两为「${existing.name}」补充 ${count} 名${params.unitType}`;
  } else {
    const num = wd.armies.filter((a) => a.factionId === wd.playerFactionId).length + 1;
    const armyName = params.newArmyName?.trim() || `${city.name.slice(0, 2)}第${num}${params.unitType}营`;
    wd.armies.push({
      id: `army_p_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      name: armyName,
      factionId: wd.playerFactionId,
      unitType: params.unitType,
      troops: count,
      maxTroops: count + 2000,
      training: initTraining,
      morale: 74,
      baseSpeedKmPerDay: spec.baseSpeedKmPerDay,
      locationCityId: city.id,
      generalId: null,
      isRulerLeading: false,
      equippedTechIds: [],
      monthlyUpkeep: Math.round((count / 1000) * spec.monthlyUpkeepPer1000),
      status: 'garrisoned',
      activeCampaignId: null,
    });
    next.lastChangeNote = `于「${city.name}」耗费 ${cost} 两新编「${armyName}」（${params.unitType} ${count} 人）`;
  }

  pushLog(wd, 'politics', next.lastChangeNote);
  return {
    module: syncWarfareModuleSummary(next),
    sideEffects: params.usePersonalMoney ? { moneyDelta: -cost } : undefined,
    ok: true,
    message: next.lastChangeNote,
  };
}

/**
 * Ruler or commanding General: Train an army (costs money, boosts training & morale).
 */
export function trainArmy(
  mod: WorldAuxiliaryModule,
  armyId: string
): { module: WorldAuxiliaryModule; ok: boolean; message: string } {
  const next = cloneMod(mod);
  const wd = next.warfareData;
  if (!wd) return { module: mod, ok: false, message: '缺少战争模块数据' };
  if (wd.playerRole === 'commoner') {
    return { module: mod, ok: false, message: '普通民众无权整训军队。' };
  }

  const army = wd.armies.find((a) => a.id === armyId && a.factionId === wd.playerFactionId);
  if (!army) return { module: mod, ok: false, message: '未找到指定军团。' };
  if (wd.playerRole === 'general' && wd.playerCommandedArmyId !== army.id) {
    return { module: mod, ok: false, message: '身为将领，你仅能操练自己受命统辖的军团。' };
  }
  if (army.status !== 'garrisoned') {
    return { module: mod, ok: false, message: '该军团正在行军或作战中，无法在营地集中操练。' };
  }
  if (army.training >= 98) {
    return { module: mod, ok: false, message: `「${army.name}」训练度已达精锐巅峰（${army.training}）。` };
  }

  const cost = Math.max(600, Math.round((army.troops / 1000) * 180));
  if (wd.playerRole === 'ruler') {
    if (wd.warTreasury < cost) {
      return { module: mod, ok: false, message: `国库军费不足（操练需 ${cost} 两）。` };
    }
    wd.warTreasury -= cost;
  }

  const general = army.generalId ? wd.generals.find((g) => g.id === army.generalId) : undefined;
  const trainGain = Math.round(7 + (general ? general.command * 0.06 : 2));
  army.training = clamp(army.training + trainGain, 0, 100);
  army.morale = clamp(army.morale + 5, 0, 100);

  next.lastChangeNote = `整训「${army.name}」：训练度 +${trainGain}（现 ${army.training}），士气 +5${wd.playerRole === 'ruler' ? `，耗费军费 ${cost} 两` : '（由朝廷军费核销）'}`;
  pushLog(wd, 'politics', next.lastChangeNote);
  return { module: syncWarfareModuleSummary(next), ok: true, message: next.lastChangeNote };
}

/**
 * Ruler-only: Assign a general to an army (costs appointment stipend) OR toggle 御驾亲征 (Ruler personal command).
 */
export function assignGeneralToArmy(
  mod: WorldAuxiliaryModule,
  params: {
    armyId: string;
    generalId: string | null;
    rulerPersonalLead?: boolean;
  }
): { module: WorldAuxiliaryModule; ok: boolean; message: string } {
  const next = cloneMod(mod);
  const wd = next.warfareData;
  if (!wd) return { module: mod, ok: false, message: '缺少战争模块数据' };
  if (wd.playerRole !== 'ruler') {
    return { module: mod, ok: false, message: '仅【政权统治者】可任免调配各军团将领或发动御驾亲征。' };
  }

  const army = wd.armies.find((a) => a.id === params.armyId && a.factionId === wd.playerFactionId);
  if (!army) return { module: mod, ok: false, message: '未找到指定军团。' };

  if (params.rulerPersonalLead) {
    // Unset ruler lead from any other army first (a ruler can only physically be in one army!)
    for (const a of wd.armies) {
      if (a.isRulerLeading && a.id !== army.id) {
        a.isRulerLeading = false;
        if (a.generalId === 'gen_protagonist') a.generalId = null;
      }
    }
    const prot = wd.generals.find((g) => g.isProtagonist);
    if (army.generalId && army.generalId !== prot?.id) {
      const oldG = wd.generals.find((g) => g.id === army.generalId);
      if (oldG) oldG.assignedArmyId = null;
    }
    army.isRulerLeading = true;
    army.generalId = prot?.id || null;
    if (prot) prot.assignedArmyId = army.id;
    army.morale = clamp(army.morale + 14, 0, 100);
    next.lastChangeNote = `统治者宣布【御驾亲征】，亲率「${army.name}」出阵！三军士气大振 +14，且绝无主将倒戈之忧。`;
    pushLog(wd, 'politics', next.lastChangeNote);
    return { module: syncWarfareModuleSummary(next), ok: true, message: next.lastChangeNote };
  }

  // Standard general assignment
  if (!params.generalId) {
    if (army.generalId) {
      const oldG = wd.generals.find((g) => g.id === army.generalId);
      if (oldG) oldG.assignedArmyId = null;
    }
    army.generalId = null;
    army.isRulerLeading = false;
    next.lastChangeNote = `已解除「${army.name}」的现任主将兵权。`;
    return { module: syncWarfareModuleSummary(next), ok: true, message: next.lastChangeNote };
  }

  const gen = wd.generals.find(
    (g) => g.id === params.generalId && g.factionId === wd.playerFactionId && g.status === 'active'
  );
  if (!gen) return { module: mod, ok: false, message: '所选将领不可用或已脱离阵营。' };

  const fee = gen.stipendCost || 800;
  if (wd.warTreasury < fee) {
    return { module: mod, ok: false, message: `拨付授印赏赐与行军饷银需 ${fee} 两，当前国库不足。` };
  }
  wd.warTreasury -= fee;

  // Release general's old army & target army's old general
  for (const a of wd.armies) {
    if (a.generalId === gen.id) {
      a.generalId = null;
      a.isRulerLeading = false;
    }
  }
  if (army.generalId) {
    const oldG = wd.generals.find((g) => g.id === army.generalId);
    if (oldG) oldG.assignedArmyId = null;
  }

  army.generalId = gen.id;
  army.isRulerLeading = Boolean(gen.isProtagonist);
  gen.assignedArmyId = army.id;
  gen.loyalty = clamp(gen.loyalty + 6, 0, 100);

  next.lastChangeNote = `拨款 ${fee} 两任命「${gen.name}」（统帅 ${gen.command} / 武勇 ${gen.valor}）统领「${army.name}」，忠诚 +6。`;
  pushLog(wd, 'politics', next.lastChangeNote);
  return { module: syncWarfareModuleSummary(next), ok: true, message: next.lastChangeNote };
}

/**
 * Ruler-only: Reward a general with money to raise loyalty and deter rebellion/defection.
 */
export function rewardGeneral(
  mod: WorldAuxiliaryModule,
  generalId: string
): { module: WorldAuxiliaryModule; ok: boolean; message: string } {
  const next = cloneMod(mod);
  const wd = next.warfareData;
  if (!wd) return { module: mod, ok: false, message: '缺少战争模块数据' };
  if (wd.playerRole !== 'ruler') {
    return { module: mod, ok: false, message: '仅统治者可颁下重赏笼络将领。' };
  }
  const gen = wd.generals.find((g) => g.id === generalId && g.factionId === wd.playerFactionId && g.status === 'active');
  if (!gen || gen.isProtagonist) return { module: mod, ok: false, message: '无法赏赐该对象。' };

  const cost = 1200;
  if (wd.warTreasury < cost) return { module: mod, ok: false, message: `国库不足 ${cost} 两。` };
  wd.warTreasury -= cost;
  gen.loyalty = clamp(gen.loyalty + 14, 0, 100);
  gen.ambition = clamp(gen.ambition - 4, 5, 100);
  next.lastChangeNote = `赏赐千金安抚「${gen.name}」：忠诚升至 ${gen.loyalty}，叛乱隐患下降。`;
  pushLog(wd, 'politics', next.lastChangeNote);
  return { module: syncWarfareModuleSummary(next), ok: true, message: next.lastChangeNote };
}

/**
 * Ruler-only: Build / upgrade a war facility (养马场 / 长城 / 军械工坊 / 粮仓 / 烽火台) in a controlled city.
 */
export function buildCityFacility(
  mod: WorldAuxiliaryModule,
  cityId: string,
  facilityType: WarfareFacilityType
): { module: WorldAuxiliaryModule; ok: boolean; message: string } {
  const next = cloneMod(mod);
  const wd = next.warfareData;
  if (!wd) return { module: mod, ok: false, message: '缺少战争模块数据' };
  if (wd.playerRole !== 'ruler') {
    return { module: mod, ok: false, message: '仅【政权统治者】可兴修养马场、长城、工坊等大型战争设施。' };
  }

  const city = wd.cities.find((c) => c.id === cityId && c.factionId === wd.playerFactionId);
  if (!city) return { module: mod, ok: false, message: '只能在己方实控城池兴建战争设施。' };

  const spec = FACILITY_CATALOG[facilityType];
  const existing = city.facilities.find((f) => f.type === facilityType);
  const nextLv = (existing?.level || 0) + 1;
  if (nextLv > spec.maxLevel) {
    return { module: mod, ok: false, message: `「${city.name}」的${spec.name}已达满级 Lv.${spec.maxLevel}。` };
  }

  const cost = Math.round(spec.cost * (1 + (nextLv - 1) * 0.45));
  if (wd.warTreasury < cost) {
    return { module: mod, ok: false, message: `国库军费不足！修筑${spec.name} Lv.${nextLv} 需 ${cost} 两。` };
  }
  wd.warTreasury -= cost;

  if (existing) {
    existing.level = nextLv;
    existing.builtDay = wd.warDay;
  } else {
    city.facilities.push({
      type: facilityType,
      name: spec.name,
      level: 1,
      builtDay: wd.warDay,
      effectSummary: spec.effectSummary,
    });
  }

  if (facilityType === 'great_wall') {
    city.defenseRating = clamp(city.defenseRating + 22, 10, 180);
    city.wallLevel = Math.min(10, city.wallLevel + 1);
  } else if (facilityType === 'granary') {
    city.taxIncomePerMonth = Math.round(city.taxIncomePerMonth * 1.18);
  }

  wd.governanceStrength = clamp(wd.governanceStrength + 2, 0, 100);
  next.lastChangeNote = `在「${city.name}」耗费 ${cost} 两建成「${spec.name}」Lv.${nextLv}（${spec.effectSummary}）`;
  pushLog(wd, 'facility', next.lastChangeNote);
  return { module: syncWarfareModuleSummary(next), ok: true, message: next.lastChangeNote };
}

/**
 * Ruler-only: Build or upgrade a Post Road (驿道) connecting two cities (at least one owned by player).
 * Marching along a route with a Post Road accelerates movement significantly!
 */
export function buildPostRoad(
  mod: WorldAuxiliaryModule,
  routeId: string
): { module: WorldAuxiliaryModule; ok: boolean; message: string } {
  const next = cloneMod(mod);
  const wd = next.warfareData;
  if (!wd) return { module: mod, ok: false, message: '缺少战争模块数据' };
  if (wd.playerRole !== 'ruler') {
    return { module: mod, ok: false, message: '仅【政权统治者】可拨款修筑城际驿道。' };
  }

  const route = wd.routes.find((r) => r.id === routeId);
  if (!route) return { module: mod, ok: false, message: '未找到指定城际道路。' };

  const cA = wd.cities.find((c) => c.id === route.fromCityId);
  const cB = wd.cities.find((c) => c.id === route.toCityId);
  if (!cA || !cB || (cA.factionId !== wd.playerFactionId && cB.factionId !== wd.playerFactionId)) {
    return { module: mod, ok: false, message: '只能修筑与己方城池相连的城际驿道。' };
  }
  if (route.postRoadLevel >= 3) {
    return { module: mod, ok: false, message: `「${cA.name}—${cB.name}」驿道已达最高等级 Lv.3。` };
  }

  const cost = Math.round(route.postRoadBuildCost * (1 + route.postRoadLevel * 0.4));
  if (wd.warTreasury < cost) {
    return { module: mod, ok: false, message: `修筑该条 ${route.distanceKm} 公里驿道需 ${cost} 两，国库不足。` };
  }
  wd.warTreasury -= cost;
  route.hasPostRoad = true;
  route.postRoadLevel += 1;

  next.lastChangeNote = `斥资 ${cost} 两贯通「${cA.name} ⇄ ${cB.name}」城际驿道 Lv.${route.postRoadLevel}（${route.distanceKm}km），大军途经此路行军速度大幅提升！`;
  pushLog(wd, 'facility', next.lastChangeNote);
  return { module: syncWarfareModuleSummary(next), ok: true, message: next.lastChangeNote };
}

/**
 * Launch a military campaign (march from current city along a real route to attack an adjacent city).
 * Available to Ruler (any army) or General (their assigned army only).
 */
export function launchMilitaryCampaign(
  mod: WorldAuxiliaryModule,
  params: {
    armyId: string;
    targetCityId: string;
    rulerPersonalLead?: boolean;
  }
): { module: WorldAuxiliaryModule; ok: boolean; message: string } {
  const next = cloneMod(mod);
  const wd = next.warfareData;
  if (!wd) return { module: mod, ok: false, message: '缺少战争模块数据' };
  if (wd.playerRole === 'commoner') {
    return { module: mod, ok: false, message: '当前身份为普通民众，无法发动军事行动。' };
  }

  const army = wd.armies.find((a) => a.id === params.armyId && a.factionId === wd.playerFactionId);
  if (!army || army.status === 'destroyed' || army.troops < 500) {
    return { module: mod, ok: false, message: '该军团兵力不足或已溃散，无法出征。' };
  }
  if (wd.playerRole === 'general' && wd.playerCommandedArmyId !== army.id) {
    return { module: mod, ok: false, message: '身为将领，只能亲自率领受命管辖的军团出征。' };
  }
  if (army.status !== 'garrisoned') {
    return { module: mod, ok: false, message: `「${army.name}」正在执行其他军务，须待其归营后再调遣。` };
  }

  const fromCity = wd.cities.find((c) => c.id === army.locationCityId);
  const targetCity = wd.cities.find((c) => c.id === params.targetCityId);
  if (!fromCity || !targetCity) return { module: mod, ok: false, message: '出发城或目标城无效。' };
  if (targetCity.factionId === wd.playerFactionId) {
    // Peaceful redeployment along route
    const route = findRouteBetween(wd, fromCity.id, targetCity.id);
    if (!route) return { module: mod, ok: false, message: `「${fromCity.name}」与「${targetCity.name}」之间无直达城际干道，须逐城调防。` };
    const speedInfo = computeEffectiveMarchSpeedKmPerDay(wd, army, route);
    army.locationCityId = targetCity.id;
    next.lastChangeNote = `「${army.name}」沿「${fromCity.name}→${targetCity.name}」（${route.distanceKm}km，约耗时 ${speedInfo.estimatedDays} 天）调防进驻「${targetCity.name}」。`;
    pushLog(wd, 'march', next.lastChangeNote);
    return { module: syncWarfareModuleSummary(next), ok: true, message: next.lastChangeNote };
  }

  const route = findRouteBetween(wd, fromCity.id, targetCity.id);
  if (!route) {
    return {
      module: mod,
      ok: false,
      message: `大地图遵循真实地理接壤：「${fromCity.name}」与「${targetCity.name}」不直接通连，请先调军至邻近前线城池！`,
    };
  }

  // Handle Ruler personal lead toggle if requested
  if (params.rulerPersonalLead && wd.playerRole === 'ruler') {
    for (const a of wd.armies) {
      if (a.isRulerLeading && a.id !== army.id) a.isRulerLeading = false;
    }
    const prot = wd.generals.find((g) => g.isProtagonist);
    army.isRulerLeading = true;
    if (prot) {
      army.generalId = prot.id;
      prot.assignedArmyId = army.id;
    }
    army.morale = clamp(army.morale + 10, 0, 100);
  }

  // Mark diplomacy as at_war with defender faction
  const defFaction = wd.factions.find((f) => f.id === targetCity.factionId);
  if (defFaction && defFaction.diplomacyWithPlayer !== 'self') {
    defFaction.diplomacyWithPlayer = 'at_war';
  }

  const speedInfo = computeEffectiveMarchSpeedKmPerDay(wd, army, route);
  const campId = `camp_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;
  const campaign: WarfareCampaign = {
    id: campId,
    title: `${army.isRulerLeading ? '御驾亲征·' : ''}攻伐${targetCity.name}之役`,
    armyId: army.id,
    attackerFactionId: wd.playerFactionId,
    defenderFactionId: targetCity.factionId,
    fromCityId: fromCity.id,
    targetCityId: targetCity.id,
    routeId: route.id,
    phase: 'marching',
    totalDistanceKm: route.distanceKm,
    traveledKm: 0,
    effectiveSpeedKmPerDay: speedInfo.speedKmPerDay,
    usedPostRoad: route.hasPostRoad,
    siegeProgress: 0,
    daysElapsed: 0,
    attackerCasualties: 0,
    defenderCasualties: 0,
    isRulerLeading: Boolean(army.isRulerLeading),
    pendingEventId: null,
    startedDay: wd.warDay,
  };

  wd.campaigns.unshift(campaign);
  army.status = 'marching';
  army.activeCampaignId = campId;

  next.lastChangeNote = `${army.isRulerLeading ? '统治者御驾亲征，' : ''}「${army.name}」（${army.troops}人）自「${fromCity.name}」誓师出征「${targetCity.name}」：全程 ${route.distanceKm} 公里，${route.hasPostRoad ? '借驿道疾进' : '循野道行军'}，日行 ${speedInfo.speedKmPerDay} 公里，预计行军 ${speedInfo.estimatedDays} 日抵达城下！`;
  pushLog(wd, 'march', next.lastChangeNote);
  return { module: syncWarfareModuleSummary(next), ok: true, message: next.lastChangeNote };
}

function buildGeneralDuelEvent(
  camp: WarfareCampaign,
  targetCity: WarfareCity,
  day: number,
  defenderFactionName: string
): WarfareCampaignEvent {
  return {
    id: `wev_duel_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
    campaignId: camp.id,
    kind: 'general_duel',
    title: `阵前单挑：${defenderFactionName}悍将出城叫阵！`,
    description: `我军行进至「${targetCity.name}」外围阵前时，敌方先锋悍将单骑冲出阵门，挥戟大骂指名要与我军主将阵前单挑决死！两军数万目光齐聚阵前。`,
    dayTriggered: day,
    cityId: targetCity.id,
    resolved: false,
    options: [
      {
        id: 'opt_duel_lead',
        label: camp.isRulerLeading ? '御驾亲提兵刃出阵单挑' : '主将亲自出马阵前单挑',
        stance: 'martial',
        summary: '依我方主将武勇判定胜负：胜则斩将夺旗、敌军守城士气崩盘；败则主将负伤、士气受挫。',
        promptHook: `在「${targetCity.name}」城外两军阵前，面对敌方悍将纵马叫阵，我决定亲自出马迎战阵前单挑！`,
      },
      {
        id: 'opt_duel_volley',
        label: '冷酷下令万箭齐发射杀敌将',
        stance: 'pragmatic',
        summary: '不讲江湖单挑虚礼，保全主将安危并直接重创城外敌军士气，但仁义声望略降。',
        moraleDelta: 4,
        enemyGarrisonDelta: -450,
        reputationDelta: -6,
        promptHook: `面对「${targetCity.name}」阵前叫阵的敌将，我冷声拒绝对决，直接下令弓弩手万箭齐发将其乱箭射杀以震慑城头守军。`,
      },
      {
        id: 'opt_duel_hold',
        label: '坚壁按兵不动，以大阵缓步压境',
        stance: 'benevolent',
        summary: '稳扎稳打保存战力，士气微降但零额外伤亡。',
        moraleDelta: -3,
        troopsDelta: 0,
        promptHook: `面对敌将阵前挑衅，我严令全军坚守阵脚不为其所动，继续稳步向「${targetCity.name}」压境合围。`,
      },
    ],
  };
}

function buildBreachCaptivesEvent(
  camp: WarfareCampaign,
  city: WarfareCity,
  day: number
): WarfareCampaignEvent {
  return {
    id: `wev_breach_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
    campaignId: camp.id,
    kind: 'breach_captives',
    title: `破城处置：城门既破，将士押来敌守府貌美母女`,
    description: `历经血战，我军终于轰开「${city.name}」城门！清查敌方守将府邸时，先登悍卒押来一对容色出众的贵族母女跪于阶前瑟瑟发抖，麾下诸将与刚历经厮杀的士卒皆屏息等候你的发落：`,
    dayTriggered: day,
    cityId: city.id,
    resolved: false,
    options: [
      {
        id: 'opt_captive_slave',
        label: '收为奴隶（纳入幕府/后宅管束）',
        stance: 'pragmatic',
        summary: '将这对母女收入自己帐下为奴并查抄府库财帛 +1800 两；威慑敌族但城池民心 -8、仁义风评 -10。',
        moraleDelta: 2,
        publicOrderDelta: -8,
        reputationDelta: -10,
        lootMoney: 1800,
        promptHook: `攻破「${city.name}」城门后，我将先登将士押来的敌守府貌美母女下令收为奴隶带入中军大帐管束，同时查抄府库充作军资。`,
      },
      {
        id: 'opt_captive_soldiers',
        label: '赏给将士（犒劳先登破城悍卒）',
        stance: 'ruthless',
        summary: '全军血性士气暴涨 +16、劫掠军资 +2600 两；但军纪受损、城池民心暴跌 -22、仁义风评 -20。',
        moraleDelta: 16,
        publicOrderDelta: -22,
        governanceDelta: -4,
        reputationDelta: -20,
        lootMoney: 2600,
        promptHook: `攻破「${city.name}」后，为酬谢连日浴血登城的先登将士，我将押来的敌方勋贵母女当众赏给了有功将士。`,
      },
      {
        id: 'opt_captive_kill',
        label: '直接杀死（斩草除根立威震慑）',
        stance: 'ruthless',
        summary: '以铁血杀伐彻底震慑城中残余旧部，实控统治威慑 +4；但残暴恶名大涨（风评 -18）、城池民心 -16。',
        moraleDelta: -2,
        publicOrderDelta: -16,
        governanceDelta: 4,
        reputationDelta: -18,
        lootMoney: 1200,
        promptHook: `攻破「${city.name}」城门后，为绝后患并震慑敌国旧族，我面无表情下令将押来的敌守家眷母女直接斩首示众。`,
      },
      {
        id: 'opt_captive_release',
        label: '原地释放（严明军纪安抚全城）',
        stance: 'benevolent',
        summary: '秋毫无犯并派兵护送出府，全城归心（民心 +18、仁义风评 +16、统治力 +4），仅部分嗜血悍卒略微不满（士气 -4）。',
        moraleDelta: -4,
        publicOrderDelta: 18,
        governanceDelta: 4,
        reputationDelta: 16,
        promptHook: `攻破「${city.name}」后，我严斥抢掠之风，下令将受惊的貌美母女原地释放并妥善安置，传令全军秋毫无犯以收拢全城民心。`,
      },
    ],
  };
}

function buildSupplyAmbushEvent(
  camp: WarfareCampaign,
  targetCity: WarfareCity,
  day: number
): WarfareCampaignEvent {
  return {
    id: `wev_ambush_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
    campaignId: camp.id,
    kind: 'ambush_supply',
    title: `行军遇袭：敌军游骑夜袭粮道！`,
    description: `大军远征「${targetCity.name}」途中拉长了补给线，敌方轻骑乘夜色潜入山谷纵火袭扰我军后方粮车！`,
    dayTriggered: day,
    cityId: targetCity.id,
    resolved: false,
    options: [
      {
        id: 'opt_ambush_counter',
        label: '设伏反杀敌方劫粮游骑',
        stance: 'martial',
        summary: '保住大半军粮并反歼敌军侦骑，士气 +8，但前军略损兵力 220 人。',
        moraleDelta: 8,
        troopsDelta: -220,
        enemyGarrisonDelta: -350,
        promptHook: `行军途中识破敌军夜袭粮道之计，我果断分兵设伏反杀敌方游骑，大振军威。`,
      },
      {
        id: 'opt_ambush_discard',
        label: '断尾焚毁受损辎重，急行军直逼城下',
        stance: 'pragmatic',
        summary: '迅速摆脱纠缠避免更大兵员损失，但士气 -5、额外耗费军费紧急采买补给。',
        moraleDelta: -5,
        lootMoney: -900,
        promptHook: `粮道遇袭后我果断舍弃受损辎重车队，集中主力加速赶赴「${targetCity.name}」城下。`,
      },
    ],
  };
}

/**
 * Advances the entire continental war simulation by `days` (1~15 days):
 * - Realistic km/day marching along routes (accelerated by Post Roads)
 * - Realistic siege warfare against walls, garrisons, and Great Wall fortifications
 * - Triggers marching events (duels, ambushes) and post-breach events (captive mother & daughter)
 * - Low-probability general defection / rebellion roll when loyalty & governance are weak
 * - Simulates External Wars (Nation A vs Nation B) with live map shifts
 * - Collects prorated taxes minus army upkeep
 */
export function advanceWarfareDays(
  mod: WorldAuxiliaryModule,
  days: number = 3,
  options?: { protagonistPowerValue?: number; deterministicSeed?: number }
): {
  module: WorldAuxiliaryModule;
  unlockedFlags: Record<string, boolean>;
  triggeredEvents: WarfareCampaignEvent[];
  ok: boolean;
  message: string;
} {
  const next = cloneMod(mod);
  const wd = next.warfareData;
  if (!wd) return { module: mod, unlockedFlags: {}, triggeredEvents: [], ok: false, message: '缺少战争模块数据' };

  const stepDays = clamp(Math.round(days || 1), 1, 30);
  const unlockedFlags: Record<string, boolean> = {};
  const triggeredEvents: WarfareCampaignEvent[] = [];
  const summaryLines: string[] = [];

  // Block advancing if there is an unresolved urgent campaign event for player's active campaign
  const unresolvedEvt = wd.campaignEvents.find((e) => !e.resolved);
  if (unresolvedEvt) {
    return {
      module: mod,
      unlockedFlags: {},
      triggeredEvents: [],
      ok: false,
      message: `尚有未处置的军前突发事件「${unresolvedEvt.title}」，请先在「征战与行军事件」中作出决断！`,
    };
  }

  wd.warDay += stepDays;

  // 1. Prorated Fiscal Balance (Ruler collects taxes scaled by effectiveControlPct & governanceStrength)
  if (wd.playerRole === 'ruler') {
    const ownedCities = wd.cities.filter((c) => c.factionId === wd.playerFactionId);
    const grossMonthlyTax = ownedCities.reduce((s, c) => s + c.taxIncomePerMonth, 0);
    const controlEfficiency = 0.4 + (wd.effectiveControlPct / 100) * 0.4 + (wd.governanceStrength / 100) * 0.2;
    const granaryLevels = Math.min(5, getFactionFacilityTotal(wd, wd.playerFactionId, 'granary'));
    const upkeepDiscount = 1 - granaryLevels * 0.08;
    const monthlyUpkeep = wd.armies
      .filter((a) => a.factionId === wd.playerFactionId && a.status !== 'destroyed')
      .reduce((s, a) => s + a.monthlyUpkeep, 0) * upkeepDiscount;

    const netDelta = Math.round(((grossMonthlyTax * controlEfficiency - monthlyUpkeep) / 30) * stepDays);
    wd.warTreasury = Math.max(0, wd.warTreasury + netDelta);
    if (Math.abs(netDelta) >= 100) {
      summaryLines.push(`军政净收支 ${netDelta >= 0 ? '+' : ''}${netDelta} 两`);
    }
  }

  // 2. Active Player/Faction Campaigns (Realistic Marching + Siege + Campaign Events)
  for (const camp of wd.campaigns) {
    if (camp.phase !== 'marching' && camp.phase !== 'encircling' && camp.phase !== 'assaulting') continue;
    const army = wd.armies.find((a) => a.id === camp.armyId);
    const targetCity = wd.cities.find((c) => c.id === camp.targetCityId);
    const route = wd.routes.find((r) => r.id === camp.routeId);
    if (!army || !targetCity || !route || army.troops <= 0) {
      camp.phase = 'defeated';
      camp.endedDay = wd.warDay;
      continue;
    }

    camp.daysElapsed += stepDays;
    const speedInfo = computeEffectiveMarchSpeedKmPerDay(wd, army, route);
    camp.effectiveSpeedKmPerDay = speedInfo.speedKmPerDay;
    camp.usedPostRoad = route.hasPostRoad;

    if (camp.phase === 'marching') {
      const distGain = Math.round(speedInfo.speedKmPerDay * stepDays * 10) / 10;
      const prevRatio = camp.traveledKm / Math.max(1, camp.totalDistanceKm);
      camp.traveledKm = Math.min(camp.totalDistanceKm, Math.round((camp.traveledKm + distGain) * 10) / 10);
      const nextRatio = camp.traveledKm / Math.max(1, camp.totalDistanceKm);

      // Trigger realistic mid-march / pre-gate event (enemy general duel or supply ambush)
      const hasMarchEventAlready = wd.campaignEvents.some(
        (e) => e.campaignId === camp.id && (e.kind === 'general_duel' || e.kind === 'ambush_supply')
      );
      if (!hasMarchEventAlready && nextRatio >= 0.52 && prevRatio < 0.85) {
        const defFac = wd.factions.find((f) => f.id === targetCity.factionId);
        const roll = options?.deterministicSeed !== undefined ? options.deterministicSeed : Math.random();
        const evt =
          roll < 0.62
            ? buildGeneralDuelEvent(camp, targetCity, wd.warDay, defFac?.name || '敌军')
            : buildSupplyAmbushEvent(camp, targetCity, wd.warDay);
        wd.campaignEvents.unshift(evt);
        camp.pendingEventId = evt.id;
        triggeredEvents.push(evt);
        pushLog(wd, 'event', `【行军突发】「${camp.title}」触发事件：${evt.title}`);
        summaryLines.push(`触发行军事件「${evt.title}」`);
      }

      if (camp.traveledKm >= camp.totalDistanceKm) {
        camp.phase = 'encircling';
        army.status = 'besieging';
        pushLog(
          wd,
          'march',
          `「${army.name}」历时 ${camp.daysElapsed} 日跋涉 ${camp.totalDistanceKm} 公里，终于兵临「${targetCity.name}」城下，开始合围筑垒！`
        );
        summaryLines.push(`大军抵达「${targetCity.name}」城下展开围城`);
      } else {
        summaryLines.push(`「${army.name}」行军至 ${Math.round(camp.traveledKm)}/${camp.totalDistanceKm}km`);
      }
    } else if (camp.phase === 'encircling' || camp.phase === 'assaulting') {
      const power = computeArmyCombatPower(wd, army);
      const greatWallLv = getCityFacilityLevel(targetCity, 'great_wall');
      const wallFactor = 1 + targetCity.wallLevel * 0.14 + greatWallLv * 0.42;
      const defStrength = Math.max(25, (targetCity.garrisonTroops / 95) * (targetCity.defenseRating / 65) * wallFactor);

      const siegeRatio = Math.max(0.28, Math.min(2.6, power.siegePower / defStrength));
      const progressGain = Math.round(stepDays * (5.2 * siegeRatio) * (camp.phase === 'assaulting' ? 1.25 : 0.9));
      camp.siegeProgress = clamp(camp.siegeProgress + progressGain, 0, 100);

      // Realistic casualties on both sides during siege
      const attLoss = Math.round(
        stepDays * (targetCity.garrisonTroops * 0.016) * (wallFactor / Math.max(0.8, siegeRatio)) * (1 - power.casualtyReductionPct / 100)
      );
      const defLoss = Math.round(stepDays * (army.troops * 0.022) * siegeRatio);

      army.troops = Math.max(0, army.troops - attLoss);
      targetCity.garrisonTroops = Math.max(0, targetCity.garrisonTroops - defLoss);
      camp.attackerCasualties += attLoss;
      camp.defenderCasualties += defLoss;

      if (camp.phase === 'encircling' && camp.siegeProgress >= 35) {
        camp.phase = 'assaulting';
        pushLog(wd, 'siege', `「${army.name}」在「${targetCity.name}」城外完成合围，发起登城强攻！`);
      }

      if (army.troops < 600 || army.morale <= 12) {
        camp.phase = 'defeated';
        camp.endedDay = wd.warDay;
        army.status = army.troops <= 100 ? 'destroyed' : 'garrisoned';
        army.activeCampaignId = null;
        army.morale = clamp(army.morale - 15, 10, 100);
        pushLog(wd, 'siege', `【攻城受挫】「${army.name}」强攻「${targetCity.name}」失利，损兵 ${camp.attackerCasualties} 人，被迫撤回「${wd.cities.find((c) => c.id === camp.fromCityId)?.name || '原营'}」。`);
        summaryLines.push(`强攻「${targetCity.name}」受挫退回`);
      } else if (camp.siegeProgress >= 100 || targetCity.garrisonTroops <= 200) {
        // City breached & captured!
        camp.phase = 'victory';
        camp.siegeProgress = 100;
        camp.endedDay = wd.warDay;
        targetCity.factionId = wd.playerFactionId;
        targetCity.garrisonTroops = Math.max(1200, Math.round(army.troops * 0.22));
        targetCity.publicOrder = clamp(targetCity.publicOrder - 14, 25, 85);
        army.locationCityId = targetCity.id;
        army.status = 'garrisoned';
        army.activeCampaignId = null;
        army.morale = clamp(army.morale + 12, 0, 100);
        wd.effectiveControlPct = clamp(wd.effectiveControlPct + 3, 0, 100);

        pushLog(
          wd,
          'siege',
          `【捷报破城】「${army.name}」攻克「${targetCity.name}」（历时 ${camp.daysElapsed} 日，我损 ${camp.attackerCasualties}、歼敌 ${camp.defenderCasualties}），城头易帜！`
        );
        summaryLines.push(`攻克「${targetCity.name}」城门！`);

        // Trigger post-breach captives event (貌美母女处置)
        const breachEvt = buildBreachCaptivesEvent(camp, targetCity, wd.warDay);
        wd.campaignEvents.unshift(breachEvt);
        camp.pendingEventId = breachEvt.id;
        triggeredEvents.push(breachEvt);
        pushLog(wd, 'event', `【破城急报】${breachEvt.title}`);
      } else {
        summaryLines.push(`围攻「${targetCity.name}」进度 ${camp.siegeProgress}%（我损 ${attLoss} / 敌损 ${defLoss}）`);
      }
    }
  }

  // 3. Low-Probability General Surrender / Rebellion Check (when Ruler governance/control is weak & general is disloyal)
  if (wd.playerRole === 'ruler') {
    for (const gen of wd.generals) {
      if (gen.factionId !== wd.playerFactionId || gen.isProtagonist || gen.status !== 'active' || !gen.assignedArmyId) {
        continue;
      }
      const army = wd.armies.find((a) => a.id === gen.assignedArmyId);
      if (!army || army.isRulerLeading || army.troops < 1500) continue;

      // Loyalty drifts slightly downward if governance is weak and ambition is high
      if (wd.governanceStrength < 50 && gen.ambition >= 65) {
        gen.loyalty = clamp(gen.loyalty - Math.ceil(stepDays / 4), 5, 100);
      }

      const riskBase =
        gen.loyalty < 45
          ? ((48 - gen.loyalty) * 0.0012 + Math.max(0, 60 - wd.governanceStrength) * 0.0008 + Math.max(0, gen.ambition - 60) * 0.0006) *
            stepDays
          : 0;
      const clampedRisk = Math.min(0.18, riskBase);
      const roll = options?.deterministicSeed !== undefined ? 0.99 : Math.random();

      if (clampedRisk > 0 && roll < clampedRisk) {
        if (army.status === 'marching' || army.status === 'besieging') {
          // Battlefield defection / surrender to enemy!
          const camp = wd.campaigns.find((c) => c.id === army.activeCampaignId);
          const enemyFactionId = camp?.defenderFactionId || 'fac_north';
          const enemyFac = wd.factions.find((f) => f.id === enemyFactionId);
          gen.status = 'defected';
          gen.factionId = enemyFactionId;
          gen.assignedArmyId = null;
          const defectedTroops = Math.round(army.troops * 0.45);
          army.troops = Math.max(500, army.troops - defectedTroops);
          army.generalId = null;
          army.morale = clamp(army.morale - 24, 10, 100);
          if (camp) {
            camp.phase = 'retreated';
            camp.endedDay = wd.warDay;
          }
          army.status = 'garrisoned';
          army.activeCampaignId = null;
          const note = `【惊变·阵前倒戈】主将「${gen.name}」（忠诚仅 ${gen.loyalty}）临阵携 ${defectedTroops} 名亲兵向「${enemyFac?.name || '敌国'}」投降！该路攻势被迫溃退！`;
          pushLog(wd, 'rebellion', note);
          summaryLines.push(`将领「${gen.name}」阵前投降！`);
        } else {
          // Armed rebellion seizing a non-capital city!
          const city = wd.cities.find((c) => c.id === army.locationCityId && c.factionId === wd.playerFactionId && !c.isCapital);
          if (city) {
            let rebelFac = wd.factions.find((f) => f.id === 'fac_rebel');
            if (!rebelFac) {
              rebelFac = {
                id: 'fac_rebel',
                name: `${gen.name}叛军`,
                shortName: '叛',
                colorHex: '#f97316',
                rulerName: gen.name,
                isPlayerFaction: false,
                treasury: 6000,
                militaryPower: 0,
                diplomacyWithPlayer: 'at_war',
                description: '由拥兵自重的叛将纠集旧部割据城池而成的叛乱势力。',
              };
              wd.factions.push(rebelFac);
            }
            gen.status = 'rebelled';
            gen.factionId = rebelFac.id;
            city.factionId = rebelFac.id;
            city.garrisonTroops += Math.round(army.troops * 0.7);
            army.factionId = rebelFac.id;
            wd.effectiveControlPct = clamp(wd.effectiveControlPct - 8, 5, 100);
            const note = `【惊变·拥兵叛乱】「${gen.name}」趁朝廷统治力薄弱（${wd.governanceStrength}），率「${army.name}」据守「${city.name}」扯旗谋反！`;
            pushLog(wd, 'rebellion', note);
            summaryLines.push(`将领「${gen.name}」据「${city.name}」叛乱！`);
          }
        }
      }
    }
  }

  // 4. External Wars Simulation (Nation A vs Nation B on the same continental map!)
  for (const ext of wd.externalWars) {
    if (ext.status !== 'active') continue;
    const attFac = wd.factions.find((f) => f.id === ext.attackerFactionId);
    const defFac = wd.factions.find((f) => f.id === ext.defenderFactionId);
    const contCity = wd.cities.find((c) => c.id === ext.contestedCityId);
    if (!attFac || !defFac || !contCity) continue;

    // If player already conquered the contested city, conclude external war
    if (contCity.factionId === wd.playerFactionId) {
      ext.status = 'concluded';
      ext.lastUpdateDay = wd.warDay;
      ext.latestBulletin = `由于我方已先一步夺占「${contCity.name}」，${attFac.name}与${defFac.name}围绕该城的战事宣告终止。`;
      continue;
    }

    const powerBias = (attFac.militaryPower - defFac.militaryPower) / Math.max(120, attFac.militaryPower + defFac.militaryPower);
    const randSwing = options?.deterministicSeed !== undefined ? 4 : (Math.random() - 0.45) * 14;
    const shift = Math.round((powerBias * 10 + randSwing) * (stepDays / 4));
    ext.attackerAdvantage = clamp(ext.attackerAdvantage + shift, 0, 100);
    ext.lastUpdateDay = wd.warDay;

    if (ext.attackerAdvantage >= 100) {
      contCity.factionId = attFac.id;
      contCity.garrisonTroops = Math.max(3000, Math.round(contCity.garrisonTroops * 0.6));
      ext.status = 'concluded';
      ext.intensityLabel = '决战定鼎';
      ext.latestBulletin = `【域外大捷】${attFac.name}历经苦战终于攻陷${defFac.name}重镇「${contCity.name}」，天下版图剧变！`;
      pushLog(wd, 'external_war', ext.latestBulletin);
      summaryLines.push(`外部战局：${attFac.name}攻陷「${contCity.name}」`);
    } else if (ext.attackerAdvantage <= 0) {
      ext.status = 'ceasefire';
      ext.intensityLabel = '边境摩擦';
      ext.latestBulletin = `【域外战报】${defFac.name}拼死守住「${contCity.name}」，${attFac.name}久攻不下被迫撤军休整。`;
      pushLog(wd, 'external_war', ext.latestBulletin);
      summaryLines.push(`外部战局：${defFac.name}守住「${contCity.name}」`);
    } else {
      ext.intensityLabel =
        ext.attackerAdvantage >= 75
          ? '决战定鼎'
          : ext.attackerAdvantage >= 52
            ? '围城血战'
            : ext.attackerAdvantage >= 30
              ? '主力会战'
              : '边境摩擦';
      ext.latestBulletin = `${attFac.name}与${defFac.name}仍在「${contCity.name}」激烈厮杀（攻方战局优势 ${ext.attackerAdvantage}% · ${ext.intensityLabel}），周边商路受阻。`;
    }
  }

  // 5. Check Unification Victory Condition
  const ownedCount = wd.cities.filter((c) => c.factionId === wd.playerFactionId).length;
  const territoryPct = Math.round((ownedCount / Math.max(1, wd.cities.length)) * 100);
  if (wd.playerRole === 'ruler' && territoryPct >= wd.unificationTargetPct) {
    unlockedFlags.War_World_Unified = true;
    next.currentStage = 4;
    next.status = 'active';
    pushLog(wd, 'politics', `【一统天下】己方已实控九州 ${ownedCount}/${wd.cities.length} 座重镇（${territoryPct}%），达成统一天下结局条件！`);
  }

  next.lastUpdatedDay = wd.warDay;
  next.lastChangeNote = summaryLines.length > 0 ? `推进 ${stepDays} 日：${summaryLines.slice(0, 3).join('；')}` : `大地图推演推进 ${stepDays} 日（第 ${wd.warDay} 日）`;

  return {
    module: syncWarfareModuleSummary(next),
    unlockedFlags,
    triggeredEvents,
    ok: true,
    message: next.lastChangeNote,
  };
}

/**
 * Resolves a pending marching / duel / post-breach captives campaign event.
 */
export function resolveCampaignEventChoice(
  mod: WorldAuxiliaryModule,
  eventId: string,
  optionId: string,
  protagonistPowerValue?: number
): {
  module: WorldAuxiliaryModule;
  promptHook?: string;
  ok: boolean;
  message: string;
} {
  const next = cloneMod(mod);
  const wd = next.warfareData;
  if (!wd) return { module: mod, ok: false, message: '缺少战争模块数据' };

  const evt = wd.campaignEvents.find((e) => e.id === eventId);
  if (!evt || evt.resolved) return { module: mod, ok: false, message: '该军前事件已处置或不存在。' };
  const opt = evt.options.find((o) => o.id === optionId);
  if (!opt) return { module: mod, ok: false, message: '无效处置选项。' };

  const camp = wd.campaigns.find((c) => c.id === evt.campaignId);
  const army = camp ? wd.armies.find((a) => a.id === camp.armyId) : undefined;
  const city = evt.cityId ? wd.cities.find((c) => c.id === evt.cityId) : undefined;

  let outcomeText = '';

  // Special duel resolution based on general's valor + protagonist combat power
  if (evt.kind === 'general_duel' && opt.id === 'opt_duel_lead') {
    const general = army?.generalId ? wd.generals.find((g) => g.id === army.generalId) : undefined;
    const baseValor = general?.valor || 78;
    const powerBoost = camp?.isRulerLeading && protagonistPowerValue ? Math.min(25, Math.round(protagonistPowerValue / 8)) : 0;
    const winProb = clamp((baseValor + powerBoost - 50) / 60, 0.35, 0.94);
    const won = Math.random() < winProb;

    if (won) {
      if (army) army.morale = clamp(army.morale + 18, 0, 100);
      if (city) city.garrisonTroops = Math.max(400, city.garrisonTroops - 900);
      if (camp) camp.siegeProgress = clamp(camp.siegeProgress + 16, 0, 95);
      wd.reputationScore = clamp(wd.reputationScore + 10, -100, 100);
      outcomeText = `阵前单挑大胜！${general?.name || '我军主将'}数十合内斩敌先锋于马下，敌军守城胆寒（守军溃散 -900），我军士气暴涨 +18！`;
    } else {
      if (army) army.morale = clamp(army.morale - 12, 10, 100);
      if (general && !general.isProtagonist) general.status = 'injured';
      outcomeText = `阵前单挑惜败负伤！敌将武艺惊人，我军主将中创退回本阵，全军士气受挫 -12。`;
    }
  } else {
    if (army && opt.moraleDelta) army.morale = clamp(army.morale + opt.moraleDelta, 5, 100);
    if (army && opt.troopsDelta) army.troops = Math.max(200, army.troops + opt.troopsDelta);
    if (city && opt.publicOrderDelta) city.publicOrder = clamp(city.publicOrder + opt.publicOrderDelta, 5, 100);
    if (city && opt.enemyGarrisonDelta) city.garrisonTroops = Math.max(200, city.garrisonTroops + opt.enemyGarrisonDelta);
    if (opt.governanceDelta) wd.governanceStrength = clamp(wd.governanceStrength + opt.governanceDelta, 5, 100);
    if (opt.reputationDelta) wd.reputationScore = clamp(wd.reputationScore + opt.reputationDelta, -100, 100);
    if (opt.lootMoney) wd.warTreasury = Math.max(0, wd.warTreasury + opt.lootMoney);
    outcomeText = `已择定「${opt.label}」：${opt.summary}`;
  }

  evt.resolved = true;
  evt.chosenOptionLabel = opt.label;
  evt.outcomeText = outcomeText;
  if (camp && camp.pendingEventId === evt.id) {
    camp.pendingEventId = null;
  }

  next.lastChangeNote = outcomeText;
  pushLog(wd, 'event', `【军前决断】${evt.title} → ${outcomeText}`);
  return {
    module: syncWarfareModuleSummary(next),
    promptHook: opt.promptHook,
    ok: true,
    message: outcomeText,
  };
}

/**
 * Imports completed technologies from a mounted Research Module into Warfare military tech blueprints!
 */
export function importMilitaryTechFromResearch(
  warfareMod: WorldAuxiliaryModule,
  researchMod?: WorldAuxiliaryModule | null
): { module: WorldAuxiliaryModule; importedCount: number; ok: boolean; message: string } {
  const next = cloneMod(warfareMod);
  const wd = next.warfareData;
  if (!wd) return { module: warfareMod, importedCount: 0, ok: false, message: '缺少战争模块数据' };

  if (!researchMod?.researchData) {
    return {
      module: warfareMod,
      importedCount: 0,
      ok: false,
      message: '当前剧本未挂载【科研模块】，无法导入科研军工科技（可先挂载药物/科研模块后再联动）。',
    };
  }

  const rd = researchMod.researchData;
  const completedNodes = (rd.treeNodes || []).filter((n) => n.status === 'completed');
  const completedCount = completedNodes.length;
  const hasFoundationCompleted = completedNodes.some((n) => n.branch === 'foundation');
  const labLevel = (rd.facilities || []).reduce((s, f) => s + f.level, 0);

  let imported = 0;
  const unlockedNames: string[] = [];

  for (const mt of wd.militaryTechs) {
    if (mt.sourceModule !== 'research_import' || mt.unlocked) continue;
    if (mt.id === 'mtech_field_med' && (completedCount >= 1 || hasFoundationCompleted)) {
      mt.unlocked = true;
      imported += 1;
      unlockedNames.push(mt.name);
    } else if (
      mt.id === 'mtech_stamina_serum' &&
      (completedCount >= 2 || completedNodes.some((n) => n.branch === 'physical'))
    ) {
      mt.unlocked = true;
      imported += 1;
      unlockedNames.push(mt.name);
    } else if (mt.id === 'mtech_cannon' && (completedCount >= 3 || labLevel >= 6)) {
      mt.unlocked = true;
      imported += 1;
      unlockedNames.push(mt.name);
    }
  }

  // Also convert any newly completed non-mapped research node into a bespoke imported military tech!
  for (const node of completedNodes) {
    const customId = `mtech_res_${node.id}`;
    if (wd.militaryTechs.some((t) => t.id === customId || t.sourceNodeId === node.id)) continue;
    wd.militaryTechs.push({
      id: customId,
      name: `军用转化·${node.title}`,
      category: node.branch === 'physical' ? '特种战具' : '军医后勤',
      sourceModule: 'research_import',
      sourceNodeId: node.id,
      description: `直接转化自科研模块已完工成果「${node.title}」的军用制式装备/补给包。`,
      unlocked: true,
      unlockRequirementLabel: `已由科研模块成果「${node.title}」导入`,
      equipCostPerArmy: 2400 + node.tier * 450,
      attackBonusPct: node.branch === 'physical' ? 8 + node.tier * 4 : 4,
      siegeBonusPct: 4 + node.tier * 2,
      casualtyReductionPct: node.branch === 'supplement' ? 14 + node.tier * 3 : 8,
      marchSpeedBonusPct: node.branch === 'physical' ? 10 : 3,
    });
    imported += 1;
    unlockedNames.push(`军用转化·${node.title}`);
  }

  if (imported === 0) {
    return {
      module: warfareMod,
      importedCount: 0,
      ok: false,
      message: `科研模块当前尚无新的可军用化成果（已完成 ${completedCount} 项、设施总级 ${labLevel}），请先在科研中心推进研发！`,
    };
  }

  next.lastChangeNote = `从科研模块成功导入 ${imported} 项军工科技：${unlockedNames.join('、')}`;
  pushLog(wd, 'tech', `【科研军工联动】${next.lastChangeNote}`);
  return {
    module: syncWarfareModuleSummary(next),
    importedCount: imported,
    ok: true,
    message: next.lastChangeNote,
  };
}

/**
 * Equips an unlocked military technology to a player army (costs warTreasury).
 */
export function equipTechToArmy(
  mod: WorldAuxiliaryModule,
  armyId: string,
  techId: string
): { module: WorldAuxiliaryModule; ok: boolean; message: string } {
  const next = cloneMod(mod);
  const wd = next.warfareData;
  if (!wd) return { module: mod, ok: false, message: '缺少战争模块数据' };
  if (wd.playerRole !== 'ruler') {
    return { module: mod, ok: false, message: '仅政权统治者可拨款为军团列装军工科技。' };
  }

  const army = wd.armies.find((a) => a.id === armyId && a.factionId === wd.playerFactionId);
  const tech = wd.militaryTechs.find((t) => t.id === techId);
  if (!army || !tech) return { module: mod, ok: false, message: '军团或军事科技不存在。' };
  if (!tech.unlocked) return { module: mod, ok: false, message: `「${tech.name}」尚未解锁（${tech.unlockRequirementLabel}）。` };
  if (army.equippedTechIds.includes(tech.id)) {
    return { module: mod, ok: false, message: `「${army.name}」已列装「${tech.name}」。` };
  }

  const arsenalLevels = Math.min(4, getFactionFacilityTotal(wd, wd.playerFactionId, 'arsenal'));
  const cost = Math.round(tech.equipCostPerArmy * (1 - arsenalLevels * 0.15));
  if (wd.warTreasury < cost) {
    return { module: mod, ok: false, message: `列装「${tech.name}」需军费 ${cost} 两，当前国库不足。` };
  }
  wd.warTreasury -= cost;
  army.equippedTechIds.push(tech.id);

  next.lastChangeNote = `耗资 ${cost} 两为「${army.name}」全员列装「${tech.name}」（攻 +${tech.attackBonusPct}% · 攻城 +${tech.siegeBonusPct}% · 减损 +${tech.casualtyReductionPct}%）`;
  pushLog(wd, 'tech', next.lastChangeNote);
  return { module: syncWarfareModuleSummary(next), ok: true, message: next.lastChangeNote };
}

/**
 * Intervene in or react to an External War (Nation A vs Nation B) as a Commoner or Nation C Ruler!
 */
export function interveneExternalWar(
  mod: WorldAuxiliaryModule,
  theaterId: string,
  action: 'sell_supplies' | 'accept_refugees' | 'back_defender' | 'back_attacker'
): {
  module: WorldAuxiliaryModule;
  promptHook?: string;
  ok: boolean;
  message: string;
} {
  const next = cloneMod(mod);
  const wd = next.warfareData;
  if (!wd) return { module: mod, ok: false, message: '缺少战争模块数据' };

  const ext = wd.externalWars.find((e) => e.id === theaterId && e.status === 'active');
  if (!ext) return { module: mod, ok: false, message: '该外部战事已平息或不存在。' };

  const attFac = wd.factions.find((f) => f.id === ext.attackerFactionId);
  const defFac = wd.factions.find((f) => f.id === ext.defenderFactionId);

  if (wd.playerRole === 'commoner') {
    return {
      module: mod,
      promptHook: `得知${attFac?.name || '甲国'}与${defFac?.name || '乙国'}在战场上打得天昏地暗，我作为普通民众决定打探战局风声、提前囤粮避祸或借机投军。`,
      ok: true,
      message: '普通民众无法动用国家资源干预列强战事，已为你生成主对话避祸/打探战局行动指令。',
    };
  }

  if (wd.playerRole !== 'ruler') {
    return { module: mod, ok: false, message: '仅政权统治者可行使外交与军资干预外部列强战争。' };
  }

  let msg = '';
  let promptHook = '';
  if (action === 'sell_supplies') {
    wd.warTreasury += 3200;
    ext.playerIntervened = true;
    msg = `向「${ext.title}」交战双方高价倒卖军粮与铁料，大赚战争财 +3200 两！`;
    promptHook = `趁${attFac?.name}与${defFac?.name}激战正酣，我密令商队以双倍市价向战区倒卖粮草与军需，趁势充盈国库。`;
  } else if (action === 'accept_refugees') {
    const baseCity = wd.cities.find((c) => c.factionId === wd.playerFactionId && c.isCapital) || wd.cities.find((c) => c.factionId === wd.playerFactionId);
    if (baseCity) {
      baseCity.population += 18000;
      baseCity.taxIncomePerMonth += 260;
    }
    wd.reputationScore = clamp(wd.reputationScore + 8, -100, 100);
    ext.playerIntervened = true;
    msg = `开仓放粮接纳「${ext.title}」战乱流民，「${baseCity?.name || '本国'}」人口 +18,000、仁义威望 +8！`;
    promptHook = `面对邻国战乱涌来的大批难民，我下令边境开闸赈济并分田安置，大收民心同时充实国内丁口。`;
  } else if (action === 'back_defender') {
    if (wd.warTreasury < 2000) return { module: mod, ok: false, message: '暗助守方军资需 2000 两，国库不足。' };
    wd.warTreasury -= 2000;
    ext.attackerAdvantage = clamp(ext.attackerAdvantage - 16, 5, 95);
    ext.playerIntervened = true;
    if (defFac) defFac.diplomacyWithPlayer = 'ally';
    msg = `密拨 2000 两军械暗助「${defFac?.name}」守城，牵制「${attFac?.name}」攻势（攻方优势 -16%）！`;
    promptHook = `为防${attFac?.name}一家独大，我暗中向苦守的${defFac?.name}输送军械粮草，令两国继续陷入消耗战。`;
  } else {
    if (wd.warTreasury < 2000) return { module: mod, ok: false, message: '暗助攻方需 2000 两，国库不足。' };
    wd.warTreasury -= 2000;
    ext.attackerAdvantage = clamp(ext.attackerAdvantage + 16, 5, 95);
    ext.playerIntervened = true;
    msg = `密运 2000 两军资协助「${attFac?.name}」猛攻，加速击溃「${defFac?.name}」（攻方优势 +16%）！`;
    promptHook = `我暗中与${attFac?.name}达成默契并资助其粮饷，推动战火扩大以削弱对手实力。`;
  }

  ext.lastUpdateDay = wd.warDay;
  next.lastChangeNote = msg;
  pushLog(wd, 'external_war', `【干预外部战局】${msg}`);
  return { module: syncWarfareModuleSummary(next), promptHook, ok: true, message: msg };
}

/**
 * Bi-directionally syncs Main Dialogue warfare updates into any mounted Warfare module.
 */
export function syncWarfareModuleFromDialogueTurn(params: {
  modules?: WorldAuxiliaryModule[];
  warfareUpdate?: WarfareDialogueUpdate | null;
  minutesElapsed: number;
  currentDay: number;
  plotFlags: Record<string, any>;
  protagonistPowerValue?: number;
}): {
  modules: WorldAuxiliaryModule[];
  unlockedFlags: Record<string, boolean>;
  notices: string[];
} {
  if (!Array.isArray(params.modules) || params.modules.length === 0) {
    return { modules: params.modules || [], unlockedFlags: {}, notices: [] };
  }

  const unlockedFlags: Record<string, boolean> = {};
  const notices: string[] = [];
  const upd = params.warfareUpdate;

  const nextModules = params.modules.map((orig) => {
    if (!orig.warfareData) return orig;
    let mod = cloneMod(orig);
    const wd = mod.warfareData!;
    let touched = false;

    // Auto role promotion from plot flags
    if (params.plotFlags.War_Ruler_Base_Established && wd.playerRole !== 'ruler') {
      wd.playerRole = 'ruler';
      if (mod.status === 'locked') mod.status = 'partial';
      mod.currentStage = Math.max(mod.currentStage, 3);
      if (wd.warTreasury < 10000) wd.warTreasury = 15000;
      touched = true;
      notices.push('战争体系升级：你已实际掌控根据地，晋升为【政权统治者】！');
    } else if (params.plotFlags.War_General_Appointed && wd.playerRole === 'commoner') {
      wd.playerRole = 'general';
      if (mod.status === 'locked') mod.status = 'partial';
      mod.currentStage = Math.max(mod.currentStage, 2);
      touched = true;
      notices.push('战争体系升级：你已获授兵权，晋升为【统兵将领】！');
    }

    if (upd && typeof upd === 'object') {
      if (upd.setRole) {
        const res = setWarfareRoleAndControl(mod, { role: upd.setRole });
        mod = res.module;
        touched = true;
        notices.push(res.message);
      }
      const wd2 = mod.warfareData!;
      if (typeof upd.effectiveControlDelta === 'number' && upd.effectiveControlDelta !== 0) {
        wd2.effectiveControlPct = clamp(wd2.effectiveControlPct + Math.round(upd.effectiveControlDelta), 5, 100);
        touched = true;
      }
      if (typeof upd.governanceDelta === 'number' && upd.governanceDelta !== 0) {
        wd2.governanceStrength = clamp(wd2.governanceStrength + Math.round(upd.governanceDelta), 5, 100);
        touched = true;
      }
      if (typeof upd.reputationDelta === 'number' && upd.reputationDelta !== 0) {
        wd2.reputationScore = clamp(wd2.reputationScore + Math.round(upd.reputationDelta), -100, 100);
        touched = true;
      }
      if (typeof upd.warTreasuryDelta === 'number' && upd.warTreasuryDelta !== 0) {
        wd2.warTreasury = Math.max(0, wd2.warTreasury + Math.round(upd.warTreasuryDelta));
        touched = true;
      }
      if (upd.captureCityName) {
        const city = wd2.cities.find((c) => c.name.includes(upd.captureCityName!) || upd.captureCityName!.includes(c.name));
        if (city) {
          const newFac = upd.newOwnerFactionName
            ? wd2.factions.find((f) => f.name.includes(upd.newOwnerFactionName!))
            : wd2.factions.find((f) => f.id === wd2.playerFactionId);
          if (newFac) {
            city.factionId = newFac.id;
            pushLog(wd2, 'siege', `【主线同步】「${city.name}」现已归属「${newFac.name}」掌控！`);
            notices.push(`战争同步：「${city.name}」归属变更为「${newFac.name}」`);
            touched = true;
          }
        }
      }
      if (upd.externalWarNote) {
        pushLog(wd2, 'external_war', `【主线域外战报】${upd.externalWarNote}`);
        touched = true;
      }
      if (typeof upd.advanceDays === 'number' && upd.advanceDays >= 1) {
        const adv = advanceWarfareDays(mod, upd.advanceDays, { protagonistPowerValue: params.protagonistPowerValue });
        if (adv.ok) {
          mod = adv.module;
          Object.assign(unlockedFlags, adv.unlockedFlags);
          notices.push(adv.message);
          touched = true;
        }
      }
      if (upd.changeNote && mod.warfareData) {
        mod.lastChangeNote = upd.changeNote;
      }
    } else if (params.minutesElapsed >= 1440 && mod.status !== 'locked') {
      // Multi-day main-dialogue time passage naturally advances marching/external wars!
      const elapsedDays = Math.min(10, Math.floor(params.minutesElapsed / 1440));
      const hasUnresolved = mod.warfareData!.campaignEvents.some((e) => !e.resolved);
      if (elapsedDays >= 1 && !hasUnresolved) {
        const adv = advanceWarfareDays(mod, elapsedDays, { protagonistPowerValue: params.protagonistPowerValue });
        if (adv.ok) {
          mod = adv.module;
          Object.assign(unlockedFlags, adv.unlockedFlags);
          touched = true;
        }
      }
    }

    if (touched) {
      mod.lastUpdatedDay = params.currentDay;
    }
    return syncWarfareModuleSummary(mod);
  });

  return { modules: nextModules, unlockedFlags, notices };
}

export function formatWarfareDataForAIPrompt(mod: WorldAuxiliaryModule): string {
  const wd = mod.warfareData;
  if (!wd) return '';

  const playerFac = wd.factions.find((f) => f.id === wd.playerFactionId);
  const ownedCities = wd.cities.filter((c) => c.factionId === wd.playerFactionId);
  const activeCamps = wd.campaigns.filter((c) => c.phase === 'marching' || c.phase === 'encircling' || c.phase === 'assaulting');
  const pendingEvts = wd.campaignEvents.filter((e) => !e.resolved);
  const activeExtWars = wd.externalWars.filter((e) => e.status === 'active');

  const lines: string[] = [
    `  战争权限：${WARFARE_ROLE_LABELS[wd.playerRole]}（实控度 ${wd.effectiveControlPct}% · 统治力 ${wd.governanceStrength}/100 · ${getControlTierLabel(wd.effectiveControlPct, wd.governanceStrength)}）`,
    `  大世界版图（${wd.mapScaleKm.regionName}）：我方「${playerFac?.name || '己方'}」控城 ${ownedCities.length}/${wd.cities.length} 座（${ownedCities.map((c) => c.name).join('、') || '无'}），军费国库 ${Math.round(wd.warTreasury)} 两`,
  ];

  if (activeCamps.length > 0) {
    lines.push(
      `  进行中战事：${activeCamps
        .map((c) => {
          const tc = wd.cities.find((x) => x.id === c.targetCityId)?.name || c.targetCityId;
          return `${c.title}（${c.phase === 'marching' ? `行军 ${Math.round(c.traveledKm)}/${c.totalDistanceKm}km·日行${c.effectiveSpeedKmPerDay}km` : `攻城进度 ${c.siegeProgress}%`}，目标${tc}${c.isRulerLeading ? '·御驾亲征' : ''}）`;
        })
        .join('；')}`
    );
  }
  if (pendingEvts.length > 0) {
    lines.push(`  待决军前突发事件：${pendingEvts.map((e) => e.title).join('；')}`);
  }
  if (activeExtWars.length > 0) {
    lines.push(
      `  外部列强战局（A vs B）：${activeExtWars
        .map((e) => `${e.title}[${e.intensityLabel}·攻方优势${e.attackerAdvantage}%]`)
        .join('；')}`
    );
  }
  lines.push(
    `  推演铁律：严禁逾越当前战争权限，严禁无视数百公里真实路程瞬间破城；主线涉及跨日行军、城池易主、将领叛变或权限晋升时，务必写入 JSON 的 Warfare_Updates！`
  );
  return lines.join('\n');
}
