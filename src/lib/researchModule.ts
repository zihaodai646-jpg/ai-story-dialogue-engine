import {
  AuxiliaryModuleStatus,
  GameState,
  InventoryItem,
  ResearchConsumable,
  ResearchExternalDataPacket,
  ResearchFacility,
  ResearchModuleData,
  ResearchStaffMember,
  ResearchTreeBranch,
  ResearchTreeNode,
  ResearcherAttributes,
  WorldAuxiliaryModule,
} from '../types';

export const RESEARCH_BRANCH_LABELS: Record<ResearchTreeBranch, string> = {
  foundation: '底层技术',
  beauty: '美容药（5维）',
  supplement: '保健品（3维）',
  physical: '体力机能药',
};

export const RESEARCH_STAGE_LABELS: Record<number, string> = {
  0: '阶段0 · 未解锁（隐藏/受限）',
  1: '阶段1 · 情报初探（仅阅览部分情报）',
  2: '阶段2 · 实验室接管（开放基础立项与人员编组）',
  3: '阶段3 · 核心研发统筹（开放经费、培养与外部数据导入）',
  4: '阶段4 · 全链路掌控（开放市场分销与顶级药物）',
};

export const PRESET_EXTERNAL_DATA_PACKETS: Array<Omit<ResearchExternalDataPacket, 'id' | 'importedDay'>> = [
  {
    title: '竞品三期临床代谢通路与超代偿图谱',
    source: '外部商业情报 / 学术会议纪要',
    domainTag: '体能代谢',
    summary: '揭示线粒体 ATP 瞬时供能与肌纤维恢复的耦合路径，可作为「体力与机能重构药剂」的外部验证数据。',
    bonusPct: 15,
    unlockKey: 'ext_metabolic_data',
  },
  {
    title: '古方珍稀植物活性苷质谱解析包',
    source: '第三方质谱检测中心',
    domainTag: '美容抗衰',
    summary: '包含高纯度抗氧化多酚与成纤维细胞促生片段数据，大幅加速美容药 3~5 维研发进程。',
    bonusPct: 12,
    unlockKey: 'ext_botanical_ms',
  },
  {
    title: '海外神经突触反应强化临床数据集',
    source: '跨境科研合作渠道',
    domainTag: '极限体魄',
    summary: '涵盖 400 例高强度耐力与神经反射临床双盲对照指标，是开启「极限体魄与神经反应强化剂」的关键外部数据。',
    bonusPct: 18,
    unlockKey: 'ext_neuro_clinical',
  },
];

export interface ResearchPrereqCheckItem {
  key: string;
  label: string;
  passed: boolean;
  detail: string;
}

export interface ResearchPrereqEvaluation {
  met: boolean;
  checks: ResearchPrereqCheckItem[];
}

export interface ResearchSpeedBreakdown {
  progressPerStep: number;
  multiplier: number;
  teamOutput: number;
  items: Array<{ label: string; bonusPct: number }>;
}

/**
 * Computes individual researcher capability score (0..120+) from their 3 core attributes.
 */
export function computeResearcherOutput(attrs: ResearcherAttributes): number {
  const intel = Math.max(0, Math.min(100, Number(attrs.intelligence) || 0));
  const lead = Math.max(0, Math.min(100, Number(attrs.leadership) || 0));
  const mindset = Math.max(0, Math.min(100, Number(attrs.researchMindset) || 0));
  return Math.round((intel * 0.4 + mindset * 0.45 + lead * 0.15) * 10) / 10;
}

/**
 * Computes combined team R&D capability and leadership synergy bonus for a set of assigned staff.
 */
export function computeTeamResearchOutput(
  staff: ResearchStaffMember[],
  assignedIds?: string[]
): {
  assigned: ResearchStaffMember[];
  totalOutput: number;
  maxIntelligence: number;
  maxResearchMindset: number;
  maxLeadership: number;
  leadershipSynergyPct: number;
} {
  const idSet = new Set(assignedIds || []);
  const assigned = staff.filter((s) => idSet.has(s.id));
  if (assigned.length === 0) {
    return {
      assigned: [],
      totalOutput: 0,
      maxIntelligence: 0,
      maxResearchMindset: 0,
      maxLeadership: 0,
      leadershipSynergyPct: 0,
    };
  }
  const baseSum = assigned.reduce((acc, s) => acc + computeResearcherOutput(s.attributes), 0);
  const maxIntelligence = Math.max(...assigned.map((s) => s.attributes.intelligence));
  const maxResearchMindset = Math.max(...assigned.map((s) => s.attributes.researchMindset));
  const maxLeadership = Math.max(...assigned.map((s) => s.attributes.leadership));
  // Leadership synergy scales when >= 2 researchers collaborate under a strong lead
  const leadershipSynergyPct =
    assigned.length >= 2 ? Math.round((maxLeadership / 100) * 28) : Math.round((maxLeadership / 100) * 10);
  const totalOutput = Math.round(baseSum * (1 + leadershipSynergyPct / 100) * 10) / 10;

  return {
    assigned,
    totalOutput,
    maxIntelligence,
    maxResearchMindset,
    maxLeadership,
    leadershipSynergyPct,
  };
}

function getInventoryItemName(item: string | InventoryItem): string {
  return typeof item === 'string' ? item : item?.Name || '';
}

function hasInventoryItemNamed(inventory: (string | InventoryItem)[] | undefined, targetName: string): boolean {
  if (!Array.isArray(inventory) || !targetName) return false;
  const normTarget = targetName.trim().toLowerCase();
  return inventory.some((it) => {
    const nm = getInventoryItemName(it).trim().toLowerCase();
    return nm === normTarget || nm.includes(normTarget) || normTarget.includes(nm);
  });
}

/**
 * Evaluates EVERY requirement needed to open/start a specific drug or tech node in the research tree.
 */
export function evaluateResearchNodePrerequisites(
  node: ResearchTreeNode,
  mod: WorldAuxiliaryModule,
  gameState?: GameState
): ResearchPrereqEvaluation {
  const rd = mod.researchData;
  if (!rd) return { met: false, checks: [] };

  const req = node.requirements || {};
  const checks: ResearchPrereqCheckItem[] = [];
  const nodeMap = new Map(rd.treeNodes.map((n) => [n.id, n]));
  const facMap = new Map(rd.facilities.map((f) => [f.id, f]));
  const consMap = new Map(rd.consumables.map((c) => [c.id, c]));
  const intelMap = new Map((mod.intelEntries || []).map((i) => [i.id, i]));
  const extKeys = new Set((rd.externalData || []).map((d) => d.unlockKey).filter(Boolean));

  // 1. Authority Stage gate
  const requiredStage = req.minStage ?? 2;
  const curStage = mod.status === 'locked' ? 0 : mod.currentStage;
  checks.push({
    key: 'stage',
    label: `模块权限阶段 ≥ 阶段 ${requiredStage}`,
    passed: curStage >= requiredStage,
    detail: curStage >= requiredStage ? `当前阶段 ${curStage}` : `当前仅阶段 ${curStage}，需随剧情解锁更高权限`,
  });

  // 2. Prerequisite foundation techs & prerequisite drugs (e.g. 美容3 + 保健3)
  for (const depId of req.requiredNodeIds || []) {
    const dep = nodeMap.get(depId);
    const passed = dep?.status === 'completed';
    checks.push({
      key: `node:${depId}`,
      label: `前置科研：${dep ? `${dep.code} · ${dep.title}` : depId}`,
      passed,
      detail: passed ? '已完成' : dep ? `当前进度 ${dep.progress}%` : '未完成',
    });
  }

  // 3. Key Intel requirements
  for (const intelId of req.requiredIntelIds || []) {
    const intel = intelMap.get(intelId);
    const passed = Boolean(intel?.unlocked);
    checks.push({
      key: `intel:${intelId}`,
      label: `关键情报：${intel?.title || intelId}`,
      passed,
      detail: passed ? '已掌握' : '未获取（需通过剧情事件或情报渠道解锁）',
    });
  }

  // 4. External Imported Key Data requirements
  for (const extKey of req.requiredExternalDataKeys || []) {
    const matchedPacket = (rd.externalData || []).find((d) => d.unlockKey === extKey);
    const passed = extKeys.has(extKey);
    checks.push({
      key: `ext:${extKey}`,
      label: `外部关键数据：${matchedPacket?.title || extKey}`,
      passed,
      detail: passed ? `已导入（+${matchedPacket?.bonusPct || 0}%）` : '尚未导入对应外部数据包',
    });
  }

  // 5. Research Facility level requirements
  for (const rf of req.requiredFacilities || []) {
    const fac = facMap.get(rf.facilityId);
    const curLv = fac?.level ?? 0;
    const passed = curLv >= rf.minLevel;
    checks.push({
      key: `fac:${rf.facilityId}`,
      label: `科研设施：${fac?.name || rf.facilityId} ≥ Lv.${rf.minLevel}`,
      passed,
      detail: `当前 Lv.${curLv}`,
    });
  }

  // 6. Key Items requirement (checks live Inventory OR imported external data matching item title)
  for (const itemName of req.requiredItems || []) {
    const inInventory = gameState ? hasInventoryItemNamed(gameState.Inventory, itemName) : false;
    const inExternal = (rd.externalData || []).some(
      (d) => d.title.includes(itemName) || d.summary.includes(itemName) || d.unlockKey === itemName
    );
    const passed = inInventory || inExternal;
    checks.push({
      key: `item:${itemName}`,
      label: `关键物品：${itemName}`,
      passed,
      detail: inInventory ? '背包已持有' : inExternal ? '已由外部样本数据提供' : '未持有（需在剧情中获取或导入对应样本）',
    });
  }

  // 7. Frontline Developer 3-axis Attribute requirements
  const team = computeTeamResearchOutput(rd.staff, node.assignedStaffIds);
  if (req.minDevIntelligence || req.minDevResearchMindset || req.minLeadLeadership) {
    if (team.assigned.length === 0) {
      checks.push({
        key: 'staff:none',
        label: '指派一线开发人员',
        passed: false,
        detail: '尚未为该项目编入一线研究人员',
      });
    } else {
      if (req.minDevIntelligence !== undefined) {
        const passed = team.maxIntelligence >= req.minDevIntelligence;
        checks.push({
          key: 'staff:intel',
          label: `一线研发智力 ≥ ${req.minDevIntelligence}`,
          passed,
          detail: `团队最高智力 ${team.maxIntelligence}`,
        });
      }
      if (req.minDevResearchMindset !== undefined) {
        const passed = team.maxResearchMindset >= req.minDevResearchMindset;
        checks.push({
          key: 'staff:mindset',
          label: `一线研究思维 ≥ ${req.minDevResearchMindset}`,
          passed,
          detail: `团队最高研究思维 ${team.maxResearchMindset}`,
        });
      }
      if (req.minLeadLeadership !== undefined) {
        const passed = team.maxLeadership >= req.minLeadLeadership;
        checks.push({
          key: 'staff:lead',
          label: `负责人领导力 ≥ ${req.minLeadLeadership}`,
          passed,
          detail: `团队最高领导力 ${team.maxLeadership}`,
        });
      }
    }
  } else if (team.assigned.length === 0) {
    checks.push({
      key: 'staff:assign',
      label: '至少指派 1 名一线开发人员',
      passed: false,
      detail: '请先选择参与本项目的科研人员',
    });
  }

  // 8. Protagonist Attribute requirements
  const protIntel = Number(gameState?.Protagonist?.Intelligence ?? gameState?.Player_Stats?.Intelligence ?? 65);
  const protCharm = Number(gameState?.Protagonist?.Charm ?? gameState?.Player_Stats?.Charm ?? 60);
  const protPower = Number(gameState?.Protagonist?.PowerSystem?.Value ?? gameState?.Player_Stats?.Strength ?? 20);
  if (req.minProtagonistIntelligence !== undefined) {
    checks.push({
      key: 'prot:intel',
      label: `主角智力 ≥ ${req.minProtagonistIntelligence}`,
      passed: protIntel >= req.minProtagonistIntelligence,
      detail: `当前主角智力 ${protIntel}`,
    });
  }
  if (req.minProtagonistCharm !== undefined) {
    checks.push({
      key: 'prot:charm',
      label: `主角魅力 ≥ ${req.minProtagonistCharm}`,
      passed: protCharm >= req.minProtagonistCharm,
      detail: `当前主角魅力 ${protCharm}`,
    });
  }
  if (req.minProtagonistPower !== undefined) {
    checks.push({
      key: 'prot:power',
      label: `主角武力/体魄 ≥ ${req.minProtagonistPower}`,
      passed: protPower >= req.minProtagonistPower,
      detail: `当前主角战力 ${protPower}`,
    });
  }

  // 9. Research Consumables requirements
  for (const rc of req.requiredConsumables || []) {
    const cons = consMap.get(rc.consumableId);
    const have = cons?.quantity ?? 0;
    const passed = have >= rc.amount;
    checks.push({
      key: `cons:${rc.consumableId}`,
      label: `科研消耗品：${cons?.name || rc.consumableId} ×${rc.amount}`,
      passed,
      detail: `库存 ${have} 份`,
    });
  }

  // 10. R&D Startup Funding
  if (req.fundingCost && req.fundingCost > 0) {
    const passed = rd.funding >= req.fundingCost;
    checks.push({
      key: 'funding',
      label: `立项启动经费 ≥ ¥${req.fundingCost.toLocaleString()}`,
      passed,
      detail: `当前科研经费 ¥${rd.funding.toLocaleString()}`,
    });
  }

  return {
    met: checks.every((c) => c.passed),
    checks,
  };
}

/**
 * Computes live per-step R&D progress speed and transparent bonus breakdown for a research node.
 */
export function computeActiveNodeSpeedBreakdown(
  node: ResearchTreeNode,
  mod: WorldAuxiliaryModule
): ResearchSpeedBreakdown {
  const rd = mod.researchData;
  if (!rd) {
    return { progressPerStep: node.baseProgressPerStep, multiplier: 1, teamOutput: 0, items: [] };
  }

  const items: Array<{ label: string; bonusPct: number }> = [];
  let totalBonusPct = 0;

  // 1. Facilities bonus
  const facBonus = rd.facilities.reduce((sum, f) => sum + f.level * f.bonusPctPerLevel, 0);
  if (facBonus > 0) {
    items.push({ label: '基础设施加成', bonusPct: facBonus });
    totalBonusPct += facBonus;
  }

  // 2. Assigned Researchers 3-axis Output bonus
  const team = computeTeamResearchOutput(rd.staff, node.assignedStaffIds);
  if (team.totalOutput > 0) {
    const staffPct = Math.round(team.totalOutput * 0.42);
    items.push({
      label: `一线研发团队 (${team.assigned.length}人 · 综合研发力 ${team.totalOutput}${team.leadershipSynergyPct ? ` · 领导协同+${team.leadershipSynergyPct}%` : ''})`,
      bonusPct: staffPct,
    });
    totalBonusPct += staffPct;
  }

  // 3. R&D Funding bonus (capped sensibly at +45%)
  const fundingPct = Math.min(45, Math.floor(rd.funding / 10000) * (rd.fundingBonusPctPer10k || 6));
  if (fundingPct > 0) {
    items.push({ label: '研发经费保障', bonusPct: fundingPct });
    totalBonusPct += fundingPct;
  }

  // 4. Unlocked Key Intel bonus
  const unlockedIntelCount = (mod.intelEntries || []).filter((i) => i.unlocked).length;
  if (unlockedIntelCount > 0) {
    const intelPct = unlockedIntelCount * 8;
    items.push({ label: `已掌握关键情报 (${unlockedIntelCount}条)`, bonusPct: intelPct });
    totalBonusPct += intelPct;
  }

  // 5. External Imported Key Data bonus
  const extPct = (rd.externalData || []).reduce((sum, d) => sum + (Number(d.bonusPct) || 0), 0);
  if (extPct > 0) {
    items.push({ label: `外部导入关键数据 (${rd.externalData.length}份)`, bonusPct: Math.min(60, extPct) });
    totalBonusPct += Math.min(60, extPct);
  }

  const multiplier = Math.round((1 + totalBonusPct / 100) * 100) / 100;
  const progressPerStep = Math.round(node.baseProgressPerStep * multiplier * 10) / 10;

  return {
    progressPerStep,
    multiplier,
    teamOutput: team.totalOutput,
    items,
  };
}

/**
 * Keeps top-level WorldAuxiliaryModule metrics & tracks synced with researchData
 * so generic summary badges & AI prompt formatters always reflect live research numbers.
 */
export function syncResearchModuleSummary(mod: WorldAuxiliaryModule): WorldAuxiliaryModule {
  const rd = mod.researchData;
  if (!rd) return mod;

  const avgFacilityLv =
    rd.facilities.length > 0
      ? Math.round((rd.facilities.reduce((s, f) => s + f.level, 0) / rd.facilities.length) * 10) / 10
      : 0;
  const avgStaffOutput =
    rd.staff.length > 0
      ? Math.round((rd.staff.reduce((s, m) => s + computeResearcherOutput(m.attributes), 0) / rd.staff.length) * 10) / 10
      : 0;
  const unlockedIntel = (mod.intelEntries || []).filter((i) => i.unlocked).length;
  const unlockedChannels = rd.distributionChannels.filter((c) => c.unlocked).length;
  const completedCount = rd.treeNodes.filter((n) => n.status === 'completed').length;

  return {
    ...mod,
    metrics: [
      {
        id: 'rd_infra',
        label: '基础设施均级',
        value: avgFacilityLv,
        maxValue: 5,
        unit: '级',
        category: 'infrastructure',
        bonusContribution: Math.round(rd.facilities.reduce((s, f) => s + f.level * f.bonusPctPerLevel, 0)) / 100,
        visibleFromStage: 2,
      },
      {
        id: 'rd_staff_power',
        label: '研发团队均力',
        value: avgStaffOutput,
        maxValue: 100,
        unit: '分',
        category: 'custom',
        note: `在编 ${rd.staff.length} 名研究人员`,
        visibleFromStage: 2,
      },
      {
        id: 'rd_funding',
        label: '研发专项经费',
        value: Math.round(rd.funding / 1000) / 10,
        unit: '万',
        category: 'funding',
        visibleFromStage: 3,
      },
      {
        id: 'rd_intel_ext',
        label: '情报与外部数据',
        value: unlockedIntel + rd.externalData.length,
        unit: '份',
        category: 'intel',
        visibleFromStage: 1,
      },
      {
        id: 'rd_distribution',
        label: '市场分销渠道',
        value: unlockedChannels,
        maxValue: rd.distributionChannels.length,
        unit: '条',
        category: 'distribution',
        visibleFromStage: 4,
      },
      {
        id: 'rd_completed_nodes',
        label: '已完成科研项',
        value: completedCount,
        maxValue: rd.treeNodes.length,
        unit: '项',
        category: 'custom',
        visibleFromStage: 1,
      },
    ],
    tracks: rd.treeNodes
      .filter((n) => n.status === 'in_progress' || n.status === 'completed')
      .map((n) => {
        const spd = computeActiveNodeSpeedBreakdown(n, mod);
        return {
          id: n.id,
          title: `${n.code} · ${n.title}`,
          summary: n.summary,
          progress: n.progress,
          bonusMultiplier: spd.multiplier,
          bonusBreakdown: spd.items.map((x) => `${x.label} +${x.bonusPct}%`),
          status: n.status,
          onCompleteFlags: n.onCompleteFlags,
        };
      }),
  };
}

/**
 * Creates the flagship Drug & Biotech R&D Prototype Module.
 * Supports configuring starting authority stage (0 = locked, 1 = partial intel only, 2..4 = higher control).
 */
export function createDrugResearchModulePrototype(initialStage: 0 | 1 | 2 | 3 | 4 = 1): WorldAuxiliaryModule {
  const status: AuxiliaryModuleStatus =
    initialStage === 0 ? 'locked' : initialStage >= 3 ? 'active' : 'partial';

  const facilities: ResearchFacility[] = [
    {
      id: 'fac_basic_lab',
      name: '基础理化分析室',
      description: '提供常规成分萃取、纯度滴定与配方稳定性测试。',
      level: 1,
      maxLevel: 5,
      upgradeCostBase: 12000,
      bonusPctPerLevel: 8,
      unlockedFromStage: 2,
    },
    {
      id: 'fac_cell_lab',
      name: '细胞活性与分子筛选中心',
      description: '支持成纤维细胞增殖测试、抗氧化通路筛选与深层修复验证。',
      level: initialStage >= 3 ? 1 : 0,
      maxLevel: 5,
      upgradeCostBase: 28000,
      bonusPctPerLevel: 12,
      unlockedFromStage: 2,
    },
    {
      id: 'fac_clinical_pilot',
      name: '无菌临床前中试车间',
      description: '开展高阶美容药与体能机能药物中试制备与安全性检验的核心设施。',
      level: 0,
      maxLevel: 5,
      upgradeCostBase: 45000,
      bonusPctPerLevel: 15,
      unlockedFromStage: 3,
    },
    {
      id: 'fac_genomics_lab',
      name: '基因与代谢组学超算实验室',
      description: '用于攻克细胞焕颜终极方案与极限体魄神经强化等尖端禁区项目。',
      level: 0,
      maxLevel: 5,
      upgradeCostBase: 80000,
      bonusPctPerLevel: 20,
      unlockedFromStage: 4,
    },
  ];

  const consumables: ResearchConsumable[] = [
    {
      id: 'cons_solvent',
      name: '高纯度生物活性溶剂',
      quantity: 4,
      unitCost: 2200,
      description: '各类美容、保健与体能药物萃取制备的基础耗材。',
    },
    {
      id: 'cons_extract',
      name: '稀有植物萃取原液',
      quantity: 3,
      unitCost: 3600,
      description: '富含活性多酚与肽段的天然萃取底料，美容与保健分支常用。',
    },
    {
      id: 'cons_cell_kit',
      name: '临床级细胞培养耗材包',
      quantity: 2,
      unitCost: 6500,
      description: '开展中试验证、疤痕修复与体能机能药物立项必备耗材。',
    },
    {
      id: 'cons_probe',
      name: '精密分子探针试剂',
      quantity: 1,
      unitCost: 12000,
      description: '高阶抗衰、全维修复与极限神经强化课题所需的特种分析试剂。',
    },
  ];

  const staff: ResearchStaffMember[] = [
    {
      id: 'staff_lin_qi',
      name: '林栖博士',
      title: '首席配方研究员',
      sourceType: 'lab',
      specialty: '透皮吸收与天然活性配方',
      attributes: { intelligence: 74, leadership: 68, researchMindset: 72 },
      trainingCount: 0,
    },
    {
      id: 'staff_zhou_yan',
      name: '周砚',
      title: '细胞药理实验员',
      sourceType: 'lab',
      specialty: '细胞代谢与微营养配比',
      attributes: { intelligence: 66, leadership: 52, researchMindset: 64 },
      trainingCount: 0,
    },
  ];

  const distributionChannels = [
    {
      id: 'dist_private_salon',
      name: '高端私人会所定向内供',
      description: '面向高净值圈层小批量高溢价供应，快速回笼早期研发经费。',
      unlocked: initialStage >= 4,
      unlockCost: 15000,
      revenueMultiplier: 1.2,
      reachLabel: '高端私域',
      unlockedFromStage: 4,
    },
    {
      id: 'dist_pharmacy_chain',
      name: '连锁药房与精品商超网点',
      description: '铺货美容与日常保健品的大众走量渠道，提供稳定现金流。',
      unlocked: false,
      unlockCost: 38000,
      revenueMultiplier: 1.8,
      reachLabel: '城市零售',
      unlockedFromStage: 4,
    },
    {
      id: 'dist_hospital_academic',
      name: '三甲临床合作与专业院线',
      description: '面向修复类高阶美容药与体能康复药剂的权威背书渠道。',
      unlocked: false,
      unlockCost: 72000,
      revenueMultiplier: 2.6,
      reachLabel: '专业医研',
      unlockedFromStage: 4,
    },
    {
      id: 'dist_global_export',
      name: '跨境高端生物医药分销网络',
      description: '面向全球财阀与跨国机构的顶级定制分销线，收益与话语权极高。',
      unlocked: false,
      unlockCost: 130000,
      revenueMultiplier: 4.0,
      reachLabel: '全球渠道',
      unlockedFromStage: 4,
    },
  ];

  const treeNodes: ResearchTreeNode[] = [
    // --- 底层技术分支 (3) ---
    {
      id: 'tech_extraction',
      code: '底层1',
      title: '纳米微囊萃取工艺',
      branch: 'foundation',
      tier: 1,
      summary: '提升有效活性成分提取纯度与常温保存稳定性，是高阶药物研发的工艺地基。',
      effectDescription: '解锁靶向吸收工艺与中阶美容/保健配方前置。',
      progress: 0,
      baseProgressPerStep: 28,
      status: 'available',
      requirements: {
        minStage: 2,
        requiredFacilities: [{ facilityId: 'fac_basic_lab', minLevel: 1 }],
        requiredConsumables: [{ consumableId: 'cons_solvent', amount: 1 }],
        minDevIntelligence: 58,
        fundingCost: 5000,
      },
      onCompleteFlags: ['RD_Tech_Extraction_Done'],
    },
    {
      id: 'tech_bio_absorption',
      code: '底层2',
      title: '靶向透皮与黏膜吸收技术',
      branch: 'foundation',
      tier: 2,
      summary: '突破角质层与代谢首过效应，使活性分子精准抵达真皮与目标组织。',
      effectDescription: '解锁美容3、保健3与线粒体修复技术前置。',
      progress: 0,
      baseProgressPerStep: 22,
      status: 'locked',
      requirements: {
        minStage: 2,
        requiredNodeIds: ['tech_extraction'],
        requiredFacilities: [{ facilityId: 'fac_basic_lab', minLevel: 2 }],
        requiredConsumables: [{ consumableId: 'cons_solvent', amount: 1 }],
        minDevIntelligence: 64,
        minDevResearchMindset: 62,
        fundingCost: 12000,
      },
      onCompleteFlags: ['RD_Tech_Absorption_Done'],
    },
    {
      id: 'tech_cell_repair',
      code: '底层3',
      title: '线粒体修复与细胞端粒稳态技术',
      branch: 'foundation',
      tier: 3,
      summary: '调控细胞能量代谢与损伤修复信号通路，是高阶抗衰与体能重构的底层钥匙。',
      effectDescription: '解锁美容4、美容5及身体体力机能药物研发树。',
      progress: 0,
      baseProgressPerStep: 16,
      status: 'locked',
      requirements: {
        minStage: 3,
        requiredNodeIds: ['tech_bio_absorption'],
        requiredFacilities: [{ facilityId: 'fac_cell_lab', minLevel: 2 }],
        requiredConsumables: [{ consumableId: 'cons_cell_kit', amount: 1 }],
        minDevIntelligence: 72,
        minDevResearchMindset: 70,
        minProtagonistIntelligence: 58,
        fundingCost: 24000,
      },
      onCompleteFlags: ['RD_Tech_CellRepair_Done'],
    },

    // --- 美容药 5 维分支 (美容1 -> 美容5) ---
    {
      id: 'drug_beauty_1',
      code: '美容1',
      title: '初阶褪黑美白精华',
      branch: 'beauty',
      tier: 1,
      summary: '靶向抑制酪氨酸酶活性，温和淡化表层晒斑与色素沉淀，提亮肤色。',
      effectDescription: '美容系入门主力单品，可快速验证市场口碑并带来早期现金流。',
      progress: 0,
      baseProgressPerStep: 30,
      status: 'available',
      requirements: {
        minStage: 2,
        requiredFacilities: [{ facilityId: 'fac_basic_lab', minLevel: 1 }],
        requiredConsumables: [{ consumableId: 'cons_solvent', amount: 1 }],
        minDevIntelligence: 55,
        fundingCost: 4000,
      },
      onCompleteFlags: ['RD_Drug_Beauty_1_Done'],
      marketValuePerTurn: 8000,
    },
    {
      id: 'drug_beauty_2',
      code: '美容2',
      title: '肌底水光盈润修护液',
      branch: 'beauty',
      tier: 2,
      summary: '深层修复表皮脂质屏障，强效补水锁水，明显改善干纹、泛红与熬夜暗沉。',
      effectDescription: '中端美容爆品，显著提升角色日常容颜状态与品牌复购率。',
      progress: 0,
      baseProgressPerStep: 24,
      status: 'locked',
      requirements: {
        minStage: 2,
        requiredNodeIds: ['drug_beauty_1'],
        requiredFacilities: [{ facilityId: 'fac_basic_lab', minLevel: 1 }],
        requiredConsumables: [{ consumableId: 'cons_extract', amount: 1 }],
        minDevIntelligence: 60,
        minDevResearchMindset: 58,
        fundingCost: 9000,
      },
      onCompleteFlags: ['RD_Drug_Beauty_2_Done'],
      marketValuePerTurn: 15000,
    },
    {
      id: 'drug_beauty_3',
      code: '美容3',
      title: '胶原重塑与轮廓紧致原液',
      branch: 'beauty',
      tier: 3,
      summary: '穿透真皮层激活成纤维细胞分泌Ⅰ/Ⅲ型胶原蛋白，逆转轻中度松弛与法令纹。',
      effectDescription: '高端美容线核心里程碑，同时也是开启「身体体力机能药物」的必备前置之一。',
      progress: 0,
      baseProgressPerStep: 18,
      status: 'locked',
      requirements: {
        minStage: 3,
        requiredNodeIds: ['drug_beauty_2', 'tech_bio_absorption'],
        requiredFacilities: [{ facilityId: 'fac_cell_lab', minLevel: 1 }],
        requiredConsumables: [
          { consumableId: 'cons_extract', amount: 1 },
          { consumableId: 'cons_solvent', amount: 1 },
        ],
        minDevIntelligence: 66,
        minDevResearchMindset: 65,
        minLeadLeadership: 60,
        fundingCost: 18000,
      },
      onCompleteFlags: ['RD_Drug_Beauty_3_Done'],
      marketValuePerTurn: 28000,
    },
    {
      id: 'drug_beauty_4',
      code: '美容4',
      title: '细胞抗衰与疤痕再生凝胶',
      branch: 'beauty',
      tier: 4,
      summary: '定向分解异常纤维化瘢痕组织，重塑真皮微血管网，高效修复陈旧疤痕与严重光老化。',
      effectDescription: '医疗级再生美容王牌，可作为攻略/交易中的稀缺高价值筹码。',
      progress: 0,
      baseProgressPerStep: 14,
      status: 'locked',
      requirements: {
        minStage: 3,
        requiredNodeIds: ['drug_beauty_3', 'tech_cell_repair'],
        requiredIntelIds: ['intel_dermal_regeneration'],
        requiredFacilities: [{ facilityId: 'fac_cell_lab', minLevel: 2 }],
        requiredConsumables: [
          { consumableId: 'cons_cell_kit', amount: 1 },
          { consumableId: 'cons_extract', amount: 2 },
        ],
        minDevIntelligence: 74,
        minDevResearchMindset: 72,
        minLeadLeadership: 66,
        minProtagonistIntelligence: 58,
        fundingCost: 35000,
      },
      onCompleteFlags: ['RD_Drug_Beauty_4_Done'],
      marketValuePerTurn: 52000,
    },
    {
      id: 'drug_beauty_5',
      code: '美容5',
      title: '全维细胞焕颜重塑剂',
      branch: 'beauty',
      tier: 5,
      summary: '美容科研树终极成果：修复大量恶劣皮肤、烧灼瘢痕与深度衰老损伤，重现巅峰年轻态。',
      effectDescription: '现象级稀世神药，具备改写行业格局与核心人物命运的顶级剧情影响力。',
      progress: 0,
      baseProgressPerStep: 10,
      status: 'locked',
      requirements: {
        minStage: 4,
        requiredNodeIds: ['drug_beauty_4'],
        requiredIntelIds: ['intel_dermal_regeneration'],
        requiredFacilities: [
          { facilityId: 'fac_clinical_pilot', minLevel: 2 },
          { facilityId: 'fac_genomics_lab', minLevel: 1 },
        ],
        requiredConsumables: [
          { consumableId: 'cons_cell_kit', amount: 2 },
          { consumableId: 'cons_probe', amount: 1 },
        ],
        minDevIntelligence: 82,
        minDevResearchMindset: 80,
        minLeadLeadership: 74,
        minProtagonistIntelligence: 68,
        minProtagonistCharm: 60,
        fundingCost: 68000,
      },
      onCompleteFlags: ['RD_Drug_Beauty_5_Done'],
      marketValuePerTurn: 110000,
    },

    // --- 保健品 3 维分支 (保健1 -> 保健3) ---
    {
      id: 'drug_supp_1',
      code: '保健1',
      title: '复合微营养平衡片',
      branch: 'supplement',
      tier: 1,
      summary: '精准配比辅酶、微量元素与植物提取物，缓解日常亚健康疲惫与代谢紊乱。',
      effectDescription: '稳定走量基础保健品，适合大众药房渠道铺货。',
      progress: 0,
      baseProgressPerStep: 28,
      status: 'available',
      requirements: {
        minStage: 2,
        requiredFacilities: [{ facilityId: 'fac_basic_lab', minLevel: 1 }],
        requiredConsumables: [{ consumableId: 'cons_extract', amount: 1 }],
        minDevIntelligence: 55,
        fundingCost: 4500,
      },
      onCompleteFlags: ['RD_Drug_Supp_1_Done'],
      marketValuePerTurn: 9000,
    },
    {
      id: 'drug_supp_2',
      code: '保健2',
      title: '神经舒缓与深睡修复胶囊',
      branch: 'supplement',
      tier: 2,
      summary: '温和调节昼夜节律与皮质醇水平，大幅提升深度睡眠质量与次日精力恢复效率。',
      effectDescription: '高压白领与精英圈层刚需保健品，可同步辅助主角恢复日常精力。',
      progress: 0,
      baseProgressPerStep: 22,
      status: 'locked',
      requirements: {
        minStage: 2,
        requiredNodeIds: ['drug_supp_1'],
        requiredFacilities: [{ facilityId: 'fac_basic_lab', minLevel: 2 }],
        requiredConsumables: [{ consumableId: 'cons_extract', amount: 1 }],
        minDevIntelligence: 62,
        minDevResearchMindset: 60,
        fundingCost: 11000,
      },
      onCompleteFlags: ['RD_Drug_Supp_2_Done'],
      marketValuePerTurn: 17000,
    },
    {
      id: 'drug_supp_3',
      code: '保健3',
      title: '免疫稳态与器官养护复合剂',
      branch: 'supplement',
      tier: 3,
      summary: '强化免疫屏障与内脏细胞代谢耐受基线，显著降低高负荷运转下的机体损耗。',
      effectDescription: '保健系高阶核心成果，同时是解锁「身体体力机能药物」的另一核心前置。',
      progress: 0,
      baseProgressPerStep: 17,
      status: 'locked',
      requirements: {
        minStage: 3,
        requiredNodeIds: ['drug_supp_2', 'tech_bio_absorption'],
        requiredFacilities: [{ facilityId: 'fac_cell_lab', minLevel: 1 }],
        requiredConsumables: [
          { consumableId: 'cons_extract', amount: 2 },
          { consumableId: 'cons_solvent', amount: 1 },
        ],
        minDevIntelligence: 68,
        minDevResearchMindset: 66,
        fundingCost: 20000,
      },
      onCompleteFlags: ['RD_Drug_Supp_3_Done'],
      marketValuePerTurn: 32000,
    },

    // --- 身体体力机能药物分支 (跨分支融合：需美容3 + 保健3 + 底层3 + 情报 + 设施 + 物品 + 人员/主角属性 + 耗材) ---
    {
      id: 'drug_phys_1',
      code: '体能1',
      title: '强效体力与机能重构药剂',
      branch: 'physical',
      tier: 4,
      summary: '融合美容3的深层组织再生与保健3的代谢稳态，全面突破人体体力上限与恢复速率。',
      effectDescription: '跨学科战略级药物：需集齐美容3、保健3、代谢通路关键情报、无菌临床中试车间、催化样本与精英一线团队方可立项。',
      progress: 0,
      baseProgressPerStep: 13,
      status: 'locked',
      requirements: {
        minStage: 3,
        requiredNodeIds: ['drug_beauty_3', 'drug_supp_3', 'tech_cell_repair'],
        requiredIntelIds: ['intel_metabolic_pathway'],
        requiredFacilities: [{ facilityId: 'fac_clinical_pilot', minLevel: 1 }],
        requiredItems: ['细胞活性催化样本'],
        requiredConsumables: [
          { consumableId: 'cons_solvent', amount: 2 },
          { consumableId: 'cons_cell_kit', amount: 2 },
        ],
        minDevIntelligence: 72,
        minDevResearchMindset: 70,
        minLeadLeadership: 65,
        minProtagonistIntelligence: 60,
        fundingCost: 42000,
      },
      onCompleteFlags: ['RD_Drug_Physical_1_Done'],
      marketValuePerTurn: 75000,
    },
    {
      id: 'drug_phys_2',
      code: '体能2',
      title: '极限体魄与神经反应强化剂',
      branch: 'physical',
      tier: 5,
      summary: '在体能1基础上叠加神经突触传导强化与细胞极限代偿，全面跃升爆发力、耐力与反应速度。',
      effectDescription: '科研树终极体能成果：需导入海外临床外部数据集并依托基因超算实验室攻关。',
      progress: 0,
      baseProgressPerStep: 9,
      status: 'locked',
      requirements: {
        minStage: 4,
        requiredNodeIds: ['drug_phys_1', 'drug_beauty_4'],
        requiredExternalDataKeys: ['ext_neuro_clinical'],
        requiredFacilities: [
          { facilityId: 'fac_clinical_pilot', minLevel: 2 },
          { facilityId: 'fac_genomics_lab', minLevel: 1 },
        ],
        requiredConsumables: [
          { consumableId: 'cons_cell_kit', amount: 2 },
          { consumableId: 'cons_probe', amount: 2 },
        ],
        minDevIntelligence: 84,
        minDevResearchMindset: 82,
        minLeadLeadership: 76,
        minProtagonistIntelligence: 70,
        fundingCost: 85000,
      },
      onCompleteFlags: ['RD_Drug_Physical_2_Done'],
      marketValuePerTurn: 150000,
    },
  ];

  const baseModule: WorldAuxiliaryModule = {
    id: 'mod_drug_research',
    title: '药物与生物科研中心',
    subtitle: '基础设施 · 三维人才 · 研发经费 · 关键情报/外部数据 · 科研树 · 市场分销',
    category: 'research',
    summary:
      '将底层工艺、美容5维、保健3维与身体体力机能药物统一收纳于可渐进解锁的科研体系中。研发速度吃设施、人员三维属性（智力/领导力/研究思维）、经费与外部关键数据多重加成，并与主线事件和终局路线联动。',
    accentColor: 'emerald',
    status,
    hiddenWhileLocked: false,
    currentStage: initialStage,
    unlockCondition: {
      requiredFlags: ['RD_Access_Intel'],
      description: '在剧情中接触核心科研线索或获得实验情报（Flag: RD_Access_Intel）后激活阶段1',
    },
    stages: [
      {
        stageIndex: 1,
        title: '情报初探 · 外围洞察',
        description: '仅能查看已获关键情报与科研树路线轮廓，尚无实验室实权，不能分配经费或立项研发。',
        statusWhenReached: 'partial',
        unlockCondition: {
          requiredFlags: ['RD_Access_Intel'],
          description: '在剧情中首次获取科研线外围情报',
        },
        unlockedCapabilities: ['intel_view', 'tree_preview'],
        unlockFlagsOnReach: ['RD_Stage_1_Reached'],
      },
      {
        stageIndex: 2,
        title: '实验室接管 · 基础立项权',
        description: '实际掌握基础实验室与耗材采购权限，可编入一线开发人员并开启初/中级药物立项。',
        statusWhenReached: 'partial',
        unlockCondition: {
          requiredFlags: ['RD_Control_Lab'],
          description: '在剧情事件中接管或组建实验室（Flag: RD_Control_Lab）',
        },
        unlockedCapabilities: ['facility_basic', 'staff_assign', 'consumable_buy', 'tier1_2_projects'],
        unlockFlagsOnReach: ['RD_Stage_2_Reached'],
      },
      {
        stageIndex: 3,
        title: '核心研发统筹 · 经费与培养',
        description: '彻底掌控科研体系核心权能：开放研发经费划拨、研究员三维属性培养、外部关键数据导入与高阶跨学科研发。',
        statusWhenReached: 'active',
        unlockCondition: {
          requiredFlags: ['RD_Full_Authority'],
          requiresProtagonistGroup: true,
          description: '彻底掌控研发主导权（Flag: RD_Full_Authority）且已创办至少 1 个个人团体',
        },
        unlockedCapabilities: ['funding_allocate', 'staff_training', 'external_data_import', 'core_projects'],
        unlockFlagsOnReach: ['RD_Stage_3_Reached'],
      },
      {
        stageIndex: 4,
        title: '全链路商业化 · 分销与终极课题',
        description: '打通市场分销渠道，可将成品药物转化为持续收益与势力影响力，并开放美容5与体能2等顶级禁区研发。',
        statusWhenReached: 'active',
        unlockCondition: {
          requiredFlags: ['RD_Commercial_License'],
          requiresOwnedBase: true,
          description: '取得商业化批文/核心渠道授权（Flag: RD_Commercial_License）并掌控实体据点',
        },
        unlockedCapabilities: ['market_distribution', 'tier5_projects', 'revenue_harvest'],
        unlockFlagsOnReach: ['RD_Stage_4_Reached'],
      },
    ],
    metrics: [],
    intelEntries: [
      {
        id: 'intel_dermal_regeneration',
        title: '真皮微循环与瘢痕逆转关键情报',
        detail: '记录成纤维细胞有序重排的靶点阈值，是解锁「美容4」「美容5」的关键前置情报。',
        unlocked: initialStage >= 3,
        unlockedFromStage: 3,
        bonusNote: '美容高阶研发 +8%',
      },
      {
        id: 'intel_metabolic_pathway',
        title: '肌纤维超代偿与代谢通路核心情报',
        detail: '揭示美容3活性肽与保健3辅酶复合后触发线粒体超代偿的配比规律，是立项「体能1」的必备情报。',
        unlocked: initialStage >= 3,
        unlockedFromStage: 3,
        bonusNote: '体能药物研发 +8%',
      },
      {
        id: 'intel_market_gap',
        title: '头部竞品临床副反应与市场空窗情报',
        detail: '掌握竞争对手在高端修复线的配方缺陷，分销阶段可提高产品溢价与谈判筹码。',
        unlocked: initialStage >= 1,
        unlockedFromStage: 1,
        bonusNote: '全线立项洞察 +8%',
      },
    ],
    actions: [
      {
        id: 'act_rd_review',
        label: '主持实验室科研例会',
        description: '召集一线科研人员复盘当前课题瓶颈，结合剧情推进在研药物进度并触发潜在突破。',
        unlockedFromStage: 2,
        promptInstruction: '我前往实验室主持科研例会，听取一线研发团队对当前在研药物进展、设施瓶颈与下一步攻关方向的汇报。',
      },
      {
        id: 'act_rd_hunt_intel',
        label: '暗中搜集关键科研情报与样本',
        description: '通过人脉、学术圈或商业渠道寻找稀缺配方情报、关键催化样本或外部临床数据。',
        unlockedFromStage: 1,
        promptInstruction: '我动用手头人脉与线索，开始暗中打探并搜集药物研发所需的关键情报、稀缺催化样本以及外部临床研究数据。',
      },
      {
        id: 'act_rd_market_pitch',
        label: '洽谈成品药物市场分销渠道',
        description: '携已完成研发的明星药物对接高端会所、连锁药房或专业院线，扩大市场份额与资金回笼。',
        unlockedFromStage: 4,
        promptInstruction: '我带着实验室已经攻克完成的成品药物资料，约见目标分销渠道负责人洽谈合作铺货与利润分成。',
      },
    ],
    narrativeRolePrompt:
      '本剧本挂载了【药物与生物科研中心】专属模块。请严格尊重主角当前所处的模块权限阶段（低阶段时不可提前越权分配核心经费或立项高阶药物），并将设施升级、一线人员（智力/领导力/研究思维）、关键情报/催化样本获取、以及美容/保健/体能药物的研发突破自然融入剧情发展。',
    researchData: {
      funding: initialStage >= 3 ? 45000 : initialStage >= 2 ? 15000 : 0,
      fundingBonusPctPer10k: 6,
      facilities,
      consumables,
      staff,
      externalData: [],
      distributionChannels,
      treeNodes,
      totalRevenueGenerated: 0,
    },
  };

  return syncResearchModuleSummary(baseModule);
}

// ============================================================================
// Pure Research Module State Mutators (Immutable)
// ============================================================================

function cloneResearchMod(mod: WorldAuxiliaryModule): WorldAuxiliaryModule {
  return structuredClone(mod);
}

export function setResearchModuleStage(
  mod: WorldAuxiliaryModule,
  targetStage: 0 | 1 | 2 | 3 | 4
): WorldAuxiliaryModule {
  const next = cloneResearchMod(mod);
  next.currentStage = targetStage;
  next.status = targetStage === 0 ? 'locked' : targetStage >= 3 ? 'active' : 'partial';
  if (next.intelEntries) {
    next.intelEntries = next.intelEntries.map((intel) =>
      intel.unlockedFromStage && targetStage >= intel.unlockedFromStage
        ? { ...intel, unlocked: true }
        : intel
    );
  }
  return syncResearchModuleSummary(next);
}

export function toggleResearchIntel(mod: WorldAuxiliaryModule, intelId: string): WorldAuxiliaryModule {
  const next = cloneResearchMod(mod);
  if (next.intelEntries) {
    next.intelEntries = next.intelEntries.map((i) =>
      i.id === intelId ? { ...i, unlocked: !i.unlocked } : i
    );
  }
  return syncResearchModuleSummary(next);
}

export function assignStaffToResearchNode(
  mod: WorldAuxiliaryModule,
  nodeId: string,
  staffId: string
): WorldAuxiliaryModule {
  const next = cloneResearchMod(mod);
  const rd = next.researchData;
  if (!rd) return mod;
  const node = rd.treeNodes.find((n) => n.id === nodeId);
  if (!node) return mod;
  const current = new Set(node.assignedStaffIds || []);
  if (current.has(staffId)) {
    current.delete(staffId);
  } else {
    current.add(staffId);
  }
  node.assignedStaffIds = Array.from(current);
  return syncResearchModuleSummary(next);
}

export function startResearchNodeTask(
  mod: WorldAuxiliaryModule,
  nodeId: string,
  gameState?: GameState
): { module: WorldAuxiliaryModule; ok: boolean; message: string } {
  const rd0 = mod.researchData;
  if (!rd0) return { module: mod, ok: false, message: '缺少科研模块数据' };
  const target0 = rd0.treeNodes.find((n) => n.id === nodeId);
  if (!target0) return { module: mod, ok: false, message: '未找到目标科研节点' };
  if (target0.status === 'completed') return { module: mod, ok: false, message: '该项目已完成研发' };
  if (target0.status === 'in_progress') return { module: mod, ok: false, message: '该项目已在研发推进中' };

  const evalRes = evaluateResearchNodePrerequisites(target0, mod, gameState);
  if (!evalRes.met) {
    const firstFail = evalRes.checks.find((c) => !c.passed);
    return {
      module: mod,
      ok: false,
      message: firstFail ? `条件未满足：${firstFail.label}（${firstFail.detail}）` : '开启条件尚未全部满足',
    };
  }

  const next = cloneResearchMod(mod);
  const rd = next.researchData!;
  const node = rd.treeNodes.find((n) => n.id === nodeId)!;

  // Deduct consumables and startup funding
  for (const rc of node.requirements.requiredConsumables || []) {
    const cons = rd.consumables.find((c) => c.id === rc.consumableId);
    if (cons) cons.quantity = Math.max(0, cons.quantity - rc.amount);
  }
  if (node.requirements.fundingCost) {
    rd.funding = Math.max(0, rd.funding - node.requirements.fundingCost);
  }

  node.status = 'in_progress';
  node.progress = Math.max(5, node.progress);
  next.lastChangeNote = `正式立项开启「${node.code} · ${node.title}」`;
  return {
    module: syncResearchModuleSummary(next),
    ok: true,
    message: `已立项开启「${node.code} · ${node.title}」`,
  };
}

export function advanceResearchNodeStep(
  mod: WorldAuxiliaryModule,
  nodeId: string
): { module: WorldAuxiliaryModule; completedNow: boolean; unlockedFlags: Record<string, boolean>; message: string } {
  const next = cloneResearchMod(mod);
  const rd = next.researchData;
  if (!rd) return { module: mod, completedNow: false, unlockedFlags: {}, message: '缺少科研数据' };
  const node = rd.treeNodes.find((n) => n.id === nodeId);
  if (!node || node.status !== 'in_progress') {
    return { module: mod, completedNow: false, unlockedFlags: {}, message: '请先立项开启该科研项目' };
  }

  const spd = computeActiveNodeSpeedBreakdown(node, next);
  const delta = Math.max(4, spd.progressPerStep);
  node.progress = Math.min(100, Math.round((node.progress + delta) * 10) / 10);

  let completedNow = false;
  const unlockedFlags: Record<string, boolean> = {};
  if (node.progress >= 100) {
    node.status = 'completed';
    completedNow = true;
    for (const fl of node.onCompleteFlags || []) unlockedFlags[fl] = true;
    // Reward assigned frontline developers with real attribute growth!
    const assignedSet = new Set(node.assignedStaffIds || []);
    for (const member of rd.staff) {
      if (!assignedSet.has(member.id)) continue;
      member.attributes.researchMindset = Math.min(100, member.attributes.researchMindset + 2);
      member.attributes.intelligence = Math.min(100, member.attributes.intelligence + 1);
      if (assignedSet.size >= 2) {
        member.attributes.leadership = Math.min(100, member.attributes.leadership + 1);
      }
    }
    // Unlock downstream nodes whose prerequisite node list is now satisfied
    const completedSet = new Set(rd.treeNodes.filter((n) => n.status === 'completed').map((n) => n.id));
    for (const other of rd.treeNodes) {
      if (other.status === 'locked') {
        const depsOk = (other.requirements.requiredNodeIds || []).every((id) => completedSet.has(id));
        if (depsOk) other.status = 'available';
      }
    }
    next.lastChangeNote = `攻克完成「${node.code} · ${node.title}」，参研人员研究思维与智力获得成长`;
  } else {
    next.lastChangeNote = `推进「${node.code} · ${node.title}」进度 +${delta}%（当前 ${node.progress}%）`;
  }

  return {
    module: syncResearchModuleSummary(next),
    completedNow,
    unlockedFlags,
    message: next.lastChangeNote,
  };
}

export function trainResearcherAttribute(
  mod: WorldAuxiliaryModule,
  staffId: string,
  attrKey: keyof ResearcherAttributes,
  gain: number = 3,
  cost: number = 4000
): { module: WorldAuxiliaryModule; ok: boolean; message: string } {
  const next = cloneResearchMod(mod);
  const rd = next.researchData;
  if (!rd) return { module: mod, ok: false, message: '缺少科研数据' };
  if (next.currentStage < 3) {
    return { module: mod, ok: false, message: '需解锁至阶段 3（核心研发统筹）后方可开展研究员专项培养' };
  }
  const member = rd.staff.find((s) => s.id === staffId);
  if (!member) return { module: mod, ok: false, message: '未找到该研究人员' };
  if (member.attributes[attrKey] >= 100) {
    return { module: mod, ok: false, message: `${member.name}该项维度已达上限 100` };
  }
  if (rd.funding < cost) {
    return { module: mod, ok: false, message: `科研经费不足（需要 ¥${cost.toLocaleString()}）` };
  }
  rd.funding -= cost;
  member.attributes[attrKey] = Math.min(100, member.attributes[attrKey] + gain);
  member.trainingCount = (member.trainingCount || 0) + 1;
  const attrLabel = attrKey === 'intelligence' ? '智力' : attrKey === 'leadership' ? '领导力' : '研究思维';
  next.lastChangeNote = `${member.name} 接受专项培养，${attrLabel} +${gain}（现为 ${member.attributes[attrKey]}）`;
  return { module: syncResearchModuleSummary(next), ok: true, message: next.lastChangeNote };
}

export function addResearchStaffMember(
  mod: WorldAuxiliaryModule,
  params: {
    name: string;
    title: string;
    sourceType: 'main' | 'secondary' | 'group' | 'lab';
    intelligence: number;
    leadership: number;
    researchMindset: number;
    specialty?: string;
  }
): { module: WorldAuxiliaryModule; ok: boolean; message: string } {
  const next = cloneResearchMod(mod);
  const rd = next.researchData;
  if (!rd) return { module: mod, ok: false, message: '缺少科研数据' };
  const cleanName = params.name.trim();
  if (!cleanName) return { module: mod, ok: false, message: '请输入人物姓名' };
  if (rd.staff.some((s) => s.name === cleanName)) {
    return { module: mod, ok: false, message: `${cleanName} 已在研发团队名册中` };
  }
  rd.staff.push({
    id: `staff_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    name: cleanName,
    title: params.title.trim() || '一线研究员',
    sourceType: params.sourceType,
    specialty: params.specialty?.trim() || undefined,
    attributes: {
      intelligence: Math.max(20, Math.min(100, Math.round(params.intelligence))),
      leadership: Math.max(15, Math.min(100, Math.round(params.leadership))),
      researchMindset: Math.max(20, Math.min(100, Math.round(params.researchMindset))),
    },
    trainingCount: 0,
  });
  next.lastChangeNote = `吸纳 ${cleanName} 加入研发团队（${params.title || '一线研究员'}）`;
  return { module: syncResearchModuleSummary(next), ok: true, message: next.lastChangeNote };
}

export function upgradeResearchFacility(
  mod: WorldAuxiliaryModule,
  facilityId: string
): { module: WorldAuxiliaryModule; ok: boolean; message: string } {
  const next = cloneResearchMod(mod);
  const rd = next.researchData;
  if (!rd) return { module: mod, ok: false, message: '缺少科研数据' };
  const fac = rd.facilities.find((f) => f.id === facilityId);
  if (!fac) return { module: mod, ok: false, message: '未找到对应设施' };
  if (fac.unlockedFromStage && next.currentStage < fac.unlockedFromStage) {
    return { module: mod, ok: false, message: `需解锁至阶段 ${fac.unlockedFromStage} 后方可建设该设施` };
  }
  if (fac.level >= fac.maxLevel) return { module: mod, ok: false, message: `${fac.name} 已升至满级` };
  const cost = Math.round(fac.upgradeCostBase * (1 + fac.level * 0.55));
  if (rd.funding < cost) {
    return { module: mod, ok: false, message: `科研经费不足（升级需要 ¥${cost.toLocaleString()}）` };
  }
  rd.funding -= cost;
  fac.level += 1;
  next.lastChangeNote = `「${fac.name}」升级至 Lv.${fac.level}`;
  return { module: syncResearchModuleSummary(next), ok: true, message: next.lastChangeNote };
}

export function buyResearchConsumable(
  mod: WorldAuxiliaryModule,
  consumableId: string,
  amount: number = 1
): { module: WorldAuxiliaryModule; ok: boolean; message: string } {
  const next = cloneResearchMod(mod);
  const rd = next.researchData;
  if (!rd) return { module: mod, ok: false, message: '缺少科研数据' };
  if (next.currentStage < 2) {
    return { module: mod, ok: false, message: '需解锁至阶段 2 后方可采购科研耗材' };
  }
  const cons = rd.consumables.find((c) => c.id === consumableId);
  if (!cons) return { module: mod, ok: false, message: '未找到该耗材' };
  const cost = cons.unitCost * amount;
  if (rd.funding < cost) {
    return { module: mod, ok: false, message: `科研经费不足（需要 ¥${cost.toLocaleString()}）` };
  }
  rd.funding -= cost;
  cons.quantity += amount;
  next.lastChangeNote = `采购「${cons.name}」×${amount}`;
  return { module: syncResearchModuleSummary(next), ok: true, message: next.lastChangeNote };
}

export function importExternalResearchData(
  mod: WorldAuxiliaryModule,
  packet: Omit<ResearchExternalDataPacket, 'id' | 'importedDay'>,
  currentDay: number = 1
): { module: WorldAuxiliaryModule; ok: boolean; message: string } {
  const next = cloneResearchMod(mod);
  const rd = next.researchData;
  if (!rd) return { module: mod, ok: false, message: '缺少科研数据' };
  if (!packet.title.trim()) return { module: mod, ok: false, message: '外部数据包标题不能为空' };
  if (packet.unlockKey && rd.externalData.some((d) => d.unlockKey === packet.unlockKey)) {
    return { module: mod, ok: false, message: `已导入相同标识（${packet.unlockKey}）的外部数据` };
  }
  rd.externalData.push({
    id: `ext_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    title: packet.title.trim(),
    source: packet.source.trim() || '外部导入',
    domainTag: packet.domainTag.trim() || '通用科研',
    summary: packet.summary.trim() || '外部导入的关键实验参考数据。',
    bonusPct: Math.max(1, Math.min(35, Math.round(Number(packet.bonusPct) || 10))),
    unlockKey: packet.unlockKey?.trim() || undefined,
    importedDay: currentDay,
  });
  next.lastChangeNote = `导入外部关键数据「${packet.title.trim()}」（全线加成 +${Math.round(Number(packet.bonusPct) || 10)}%）`;
  return { module: syncResearchModuleSummary(next), ok: true, message: next.lastChangeNote };
}

export function parseExternalDataJsonInput(
  rawJson: string
): { packets: Array<Omit<ResearchExternalDataPacket, 'id' | 'importedDay'>>; error?: string } {
  try {
    const parsed = JSON.parse(rawJson);
    const list = Array.isArray(parsed) ? parsed : [parsed];
    const packets: Array<Omit<ResearchExternalDataPacket, 'id' | 'importedDay'>> = [];
    for (const item of list) {
      if (!item || typeof item !== 'object' || !String(item.title || '').trim()) continue;
      packets.push({
        title: String(item.title).trim(),
        source: String(item.source || '外部 JSON 导入').trim(),
        domainTag: String(item.domainTag || '外部数据').trim(),
        summary: String(item.summary || '外部结构化科研数据包').trim(),
        bonusPct: Math.max(1, Math.min(35, Number(item.bonusPct) || 10)),
        unlockKey: item.unlockKey ? String(item.unlockKey).trim() : undefined,
      });
    }
    if (packets.length === 0) {
      return { packets: [], error: 'JSON 中未检测到包含 title 字段的有效数据包' };
    }
    return { packets };
  } catch {
    return { packets: [], error: 'JSON 格式解析失败，请检查引号与括号是否完整' };
  }
}

export function unlockDistributionChannel(
  mod: WorldAuxiliaryModule,
  channelId: string
): { module: WorldAuxiliaryModule; ok: boolean; message: string } {
  const next = cloneResearchMod(mod);
  const rd = next.researchData;
  if (!rd) return { module: mod, ok: false, message: '缺少科研数据' };
  if (next.currentStage < 4) {
    return { module: mod, ok: false, message: '需解锁至阶段 4（全链路商业化）后方可开拓市场分销渠道' };
  }
  const ch = rd.distributionChannels.find((c) => c.id === channelId);
  if (!ch) return { module: mod, ok: false, message: '未找到分销渠道' };
  if (ch.unlocked) return { module: mod, ok: false, message: '该渠道已开通' };
  if (rd.funding < ch.unlockCost) {
    return { module: mod, ok: false, message: `科研经费不足（开通渠道需 ¥${ch.unlockCost.toLocaleString()}）` };
  }
  rd.funding -= ch.unlockCost;
  ch.unlocked = true;
  next.lastChangeNote = `开通市场分销渠道「${ch.name}」（收益倍率 ×${ch.revenueMultiplier}）`;
  return { module: syncResearchModuleSummary(next), ok: true, message: next.lastChangeNote };
}

export function settleDistributionRevenue(mod: WorldAuxiliaryModule): {
  module: WorldAuxiliaryModule;
  revenue: number;
  message: string;
} {
  const next = cloneResearchMod(mod);
  const rd = next.researchData;
  if (!rd || next.currentStage < 4) {
    return { module: mod, revenue: 0, message: '需解锁至阶段 4 后方可进行市场分销结算' };
  }
  const completedDrugs = rd.treeNodes.filter((n) => n.status === 'completed' && (n.marketValuePerTurn || 0) > 0);
  const unlockedChannels = rd.distributionChannels.filter((c) => c.unlocked);
  if (completedDrugs.length === 0) {
    return { module: mod, revenue: 0, message: '尚无已完成的成品药物可供上市分销' };
  }
  if (unlockedChannels.length === 0) {
    return { module: mod, revenue: 0, message: '请先开通至少 1 条市场分销渠道' };
  }
  const baseVal = completedDrugs.reduce((sum, d) => sum + (d.marketValuePerTurn || 0), 0);
  const maxMult = Math.max(...unlockedChannels.map((c) => c.revenueMultiplier));
  const channelSynergy = 1 + (unlockedChannels.length - 1) * 0.25;
  const revenue = Math.round(baseVal * maxMult * channelSynergy);
  rd.funding += revenue;
  rd.totalRevenueGenerated = (rd.totalRevenueGenerated || 0) + revenue;
  next.lastChangeNote = `市场分销回款 +¥${revenue.toLocaleString()}（${completedDrugs.length} 款成品药 × ${unlockedChannels.length} 条渠道）`;
  return { module: syncResearchModuleSummary(next), revenue, message: next.lastChangeNote };
}

export function formatResearchDataForAIPrompt(mod: WorldAuxiliaryModule): string {
  const rd = mod.researchData;
  if (!rd || mod.status === 'locked') return '';
  const facSummary = rd.facilities
    .filter((f) => f.level > 0)
    .map((f) => `${f.name} Lv.${f.level}`)
    .join('、');
  const staffSummary = rd.staff
    .map((s) => `${s.name}(智${s.attributes.intelligence}/领${s.attributes.leadership}/思${s.attributes.researchMindset})`)
    .join('、');
  const inProg = rd.treeNodes
    .filter((n) => n.status === 'in_progress')
    .map((n) => `${n.code}·${n.title}(${n.progress}%)`)
    .join('；');
  const done = rd.treeNodes
    .filter((n) => n.status === 'completed')
    .map((n) => `${n.code}·${n.title}`)
    .join('、');
  const extSummary = rd.externalData.map((d) => `${d.title}(+${d.bonusPct}%)`).join('、');
  const channels = rd.distributionChannels.filter((c) => c.unlocked).map((c) => c.name).join('、');

  return [
    `  科研权限：阶段 ${mod.currentStage}/4 | 专项经费：¥${rd.funding.toLocaleString()}`,
    facSummary ? `  基础设施：${facSummary}` : '',
    staffSummary ? `  一线研发团队：${staffSummary}` : '',
    inProg ? `  在研课题：${inProg}` : '',
    done ? `  已攻克成果：${done}` : '',
    extSummary ? `  已导入外部关键数据：${extSummary}` : '',
    channels ? `  已开通分销渠道：${channels}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}
