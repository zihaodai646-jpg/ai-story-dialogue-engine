import {
  AuxiliaryModuleStatus,
  MarketSalesModuleData,
  MarketingStrategy,
  SalesChannelNode,
  SalesPeriodReport,
  SalesProduct,
  SalesRepAttributes,
  SalesRepMember,
  SalesSegment,
  WorldAuxiliaryModule,
} from '../types';

export const SALES_STAGE_LABELS: Record<number, string> = {
  0: '阶段0 · 未启盘（无商业销售权限）',
  1: '阶段1 · 市场调研与小批量试销',
  2: '阶段2 · 销售团队搭建与基础铺货',
  3: '阶段3 · 多维营销策略与大客户开发',
  4: '阶段4 · 全域品牌矩阵与大盘扩张',
};

function cloneMod(mod: WorldAuxiliaryModule): WorldAuxiliaryModule {
  return structuredClone(mod);
}

/**
 * Computes individual salesperson composite capability (0..100) from their 4 commercial dimensions.
 */
export function computeSalesRepScore(attrs: SalesRepAttributes): number {
  const p = Math.max(0, Math.min(100, Number(attrs.persuasion) || 0));
  const r = Math.max(0, Math.min(100, Number(attrs.relationship) || 0));
  const c = Math.max(0, Math.min(100, Number(attrs.channelExecution) || 0));
  const m = Math.max(0, Math.min(100, Number(attrs.management) || 0));
  return Math.round((p * 0.34 + r * 0.24 + c * 0.28 + m * 0.14) * 10) / 10;
}

export interface SalesForecastBreakdown {
  totalLeads: number;
  projectedUnits: number;
  projectedRevenue: number;
  projectedCogs: number;
  marketingBudget: number;
  payrollCost: number;
  channelCommission: number;
  projectedNetProfit: number;
  avgConversionPct: number;
  teamSynergyPct: number;
  brandDeltaNext: number;
  productLines: Array<{
    productId: string;
    name: string;
    leads: number;
    demandUnits: number;
    soldUnits: number;
    stockShortfall: number;
    effectiveUnitPrice: number;
    revenue: number;
    grossProfit: number;
    conversionPct: number;
    assignedRepsCount: number;
  }>;
}

/**
 * Deterministic, realistic commercial sales funnel projection:
 * Leads = Channel Reach * Brand Appeal * Active Marketing Reach * Rep Channel Execution + Repeat Customer Pool
 * Conversion = Base Segment Rate * Rep Persuasion * Active Marketing Conversion Lift * Team Management Synergy
 * Sold Units = min(Stock, round(Leads * Conversion))
 */
export function computeSalesPeriodForecast(sd: MarketSalesModuleData): SalesForecastBreakdown {
  const unlockedChannels = sd.channels.filter((c) => c.unlocked);
  const activeStrategies = sd.strategies.filter((s) => s.active);
  const activeProducts = sd.products.filter((p) => p.active);

  const maxManagement =
    sd.salesReps.length > 0 ? Math.max(...sd.salesReps.map((r) => r.attributes.management)) : 0;
  const teamSynergyPct =
    sd.salesReps.length >= 2 ? Math.round((maxManagement / 100) * 24) : Math.round((maxManagement / 100) * 8);
  const avgRelationship =
    sd.salesReps.length > 0
      ? sd.salesReps.reduce((s, r) => s + r.attributes.relationship, 0) / sd.salesReps.length
      : 45;

  const marketingBudget = activeStrategies.reduce((s, st) => s + st.budgetPerPeriod, 0);
  const payrollCost = sd.salesReps.reduce((s, r) => s + r.monthlySalary, 0);
  const brandDeltaNext = activeStrategies.reduce((s, st) => s + st.brandDelta, 0);

  let totalLeads = 0;
  let projectedUnits = 0;
  let projectedRevenue = 0;
  let projectedCogs = 0;
  let channelCommission = 0;
  const productLines: SalesForecastBreakdown['productLines'] = [];

  for (const prod of activeProducts) {
    const matchingChannels = unlockedChannels.filter((ch) => ch.segment === prod.segment);
    const channelReach =
      matchingChannels.length > 0
        ? matchingChannels.reduce((s, c) => s + c.reachCapacity, 0)
        : Math.round(prod.baseDemand * 2.2);
    const avgCommRate =
      matchingChannels.length > 0
        ? matchingChannels.reduce((s, c) => s + c.commissionRate, 0) / matchingChannels.length
        : 0.06;

    // Reps assigned to this product, or fallback to unassigned general reps at 55% focus
    const dedicatedReps = sd.salesReps.filter((r) => r.assignedProductId === prod.id);
    const poolReps = dedicatedReps.length > 0 ? dedicatedReps : sd.salesReps;
    const focusFactor = dedicatedReps.length > 0 ? 1 : 0.6;

    const avgPersuasion =
      poolReps.length > 0
        ? poolReps.reduce((s, r) => s + r.attributes.persuasion, 0) / poolReps.length
        : 45;
    const avgChannelExec =
      poolReps.length > 0
        ? poolReps.reduce((s, r) => s + r.attributes.channelExecution, 0) / poolReps.length
        : 45;

    // Matching marketing strategies boost reach & conversion; non-matching give 30% spillover
    let reachMult = 1;
    let convBonusPct = 0;
    let discountPct = 0;
    for (const st of activeStrategies) {
      const aligned = st.targetSegments.includes(prod.segment);
      reachMult += (st.reachMultiplier - 1) * (aligned ? 1 : 0.3);
      convBonusPct += st.conversionBonusPct * (aligned ? 1 : 0.25);
      if (aligned) discountPct += st.priceDiscountPct;
    }
    discountPct = Math.min(35, discountPct);

    const repReachFactor = (0.7 + (avgChannelExec / 100) * 0.75) * (0.85 + Math.min(4, poolReps.length) * 0.14) * focusFactor;
    const brandFactor = 0.72 + ((sd.brandIndex * 0.55 + prod.brandAppeal * 0.45) / 100) * 0.65;
    const repeatBoost = Math.round((sd.repeatCustomerPool / Math.max(1, activeProducts.length)) * (0.18 + (avgRelationship / 100) * 0.22));
    const leads = Math.max(15, Math.round(channelReach * reachMult * repReachFactor * brandFactor + repeatBoost));

    // Realistic segment baseline conversion rate
    const baseConv =
      prod.segment === '大众刚需'
        ? 0.11
        : prod.segment === '中端品质'
          ? 0.085
          : prod.segment === '高端私域'
            ? 0.065
            : 0.05;
    const repConvMult = 0.65 + (avgPersuasion / 100) * 0.85;
    const synergyMult = 1 + teamSynergyPct / 100;
    const strategyConvMult = 1 + convBonusPct / 100;
    const effectiveConv = Math.min(0.42, baseConv * repConvMult * synergyMult * strategyConvMult);

    const demandUnits = Math.max(1, Math.round(leads * effectiveConv));
    const soldUnits = Math.min(prod.stock, demandUnits);
    const stockShortfall = Math.max(0, demandUnits - prod.stock);

    const effectiveUnitPrice = Math.round(prod.unitPrice * (1 - discountPct / 100) * 100) / 100;
    const revenue = Math.round(soldUnits * effectiveUnitPrice);
    const cogs = Math.round(soldUnits * prod.unitCost);
    const comm = Math.round(revenue * avgCommRate);

    totalLeads += leads;
    projectedUnits += soldUnits;
    projectedRevenue += revenue;
    projectedCogs += cogs;
    channelCommission += comm;

    productLines.push({
      productId: prod.id,
      name: prod.name,
      leads,
      demandUnits,
      soldUnits,
      stockShortfall,
      effectiveUnitPrice,
      revenue,
      grossProfit: revenue - cogs,
      conversionPct: Math.round(effectiveConv * 1000) / 10,
      assignedRepsCount: dedicatedReps.length,
    });
  }

  const projectedNetProfit = Math.round(
    projectedRevenue - projectedCogs - marketingBudget - payrollCost - channelCommission
  );
  const avgConversionPct =
    totalLeads > 0 ? Math.round((projectedUnits / totalLeads) * 1000) / 10 : 0;

  return {
    totalLeads,
    projectedUnits,
    projectedRevenue,
    projectedCogs,
    marketingBudget,
    payrollCost,
    channelCommission,
    projectedNetProfit,
    avgConversionPct,
    teamSynergyPct,
    brandDeltaNext,
    productLines,
  };
}

export function syncSalesModuleSummary(mod: WorldAuxiliaryModule): WorldAuxiliaryModule {
  const sd = mod.salesData;
  if (!sd) return mod;
  const fc = computeSalesPeriodForecast(sd);
  const avgRep =
    sd.salesReps.length > 0
      ? Math.round((sd.salesReps.reduce((s, r) => s + computeSalesRepScore(r.attributes), 0) / sd.salesReps.length) * 10) / 10
      : 0;

  return {
    ...mod,
    metrics: [
      {
        id: 'sls_fund',
        label: '运营周转资金',
        value: Math.round((sd.operatingFund / 10000) * 10) / 10,
        unit: '万',
        category: 'funding',
        visibleFromStage: 1,
      },
      {
        id: 'sls_brand',
        label: '品牌认知指数',
        value: sd.brandIndex,
        maxValue: 100,
        unit: '分',
        category: 'distribution',
        visibleFromStage: 1,
      },
      {
        id: 'sls_rep_avg',
        label: '销售团队均力',
        value: avgRep,
        maxValue: 100,
        unit: '分',
        category: 'custom',
        visibleFromStage: 2,
      },
      {
        id: 'sls_projected_profit',
        label: '本期预计净利',
        value: Math.round(fc.projectedNetProfit),
        unit: '元',
        category: 'distribution',
        visibleFromStage: 2,
      },
      {
        id: 'sls_repeat_pool',
        label: '复购客户池',
        value: sd.repeatCustomerPool,
        unit: '人',
        category: 'custom',
        visibleFromStage: 2,
      },
    ],
  };
}

export function createMarketSalesModulePrototype(
  initialStage: 0 | 1 | 2 | 3 | 4 = 2
): WorldAuxiliaryModule {
  const status: AuxiliaryModuleStatus =
    initialStage === 0 ? 'locked' : initialStage >= 3 ? 'active' : 'partial';

  const products: SalesProduct[] = [
    {
      id: 'prod_skin_serum',
      name: '臻萃焕亮修护精华（标准版）',
      category: '中端美妆个护',
      segment: '中端品质',
      unitPrice: 368,
      unitCost: 112,
      stock: 180,
      baseDemand: 120,
      brandAppeal: 68,
      active: true,
      sourceNote: '主力高毛利爆品，适合内容种草与连锁精品柜台联动',
    },
    {
      id: 'prod_daily_vita',
      name: '元气平衡复合营养素',
      category: '大众健康快消',
      segment: '大众刚需',
      unitPrice: 128,
      unitCost: 42,
      stock: 320,
      baseDemand: 240,
      brandAppeal: 60,
      active: true,
      sourceNote: '高频复购走量单品，适合满减促销与零售终端陈列',
    },
    {
      id: 'prod_vip_box',
      name: '高定私享礼盒套装',
      category: '高端礼赠 / 私域',
      segment: '高端私域',
      unitPrice: 1680,
      unitCost: 480,
      stock: 45,
      baseDemand: 35,
      brandAppeal: 75,
      active: true,
      sourceNote: '极高客单价与利润率，高度依赖大客户顾问式直销能力',
    },
  ];

  const salesReps: SalesRepMember[] = [
    {
      id: 'rep_su_wan',
      name: '苏晚',
      roleTitle: '区域销售主管',
      sourceType: 'hire',
      attributes: { persuasion: 74, relationship: 72, channelExecution: 68, management: 70 },
      monthlySalary: 9500,
      assignedProductId: 'prod_skin_serum',
      specialty: '美妆零售谈判与团队带教',
      trainingCount: 0,
    },
    {
      id: 'rep_chen_mo',
      name: '陈默',
      roleTitle: '渠道开拓专员',
      sourceType: 'hire',
      attributes: { persuasion: 64, relationship: 58, channelExecution: 76, management: 50 },
      monthlySalary: 6800,
      assignedProductId: 'prod_daily_vita',
      specialty: '商超铺货与地推冲量',
      trainingCount: 0,
    },
  ];

  const strategies: MarketingStrategy[] = [
    {
      id: 'strat_content_kol',
      name: '精准内容种草与达人测评矩阵',
      type: 'content_kol',
      description: '投放真实测评与垂类口碑内容，显著扩大中端与大众曝光触达并提升品牌认知。',
      budgetPerPeriod: 12000,
      reachMultiplier: 1.48,
      conversionBonusPct: 16,
      priceDiscountPct: 0,
      brandDelta: 4,
      targetSegments: ['中端品质', '大众刚需'],
      active: true,
      unlockedFromStage: 2,
    },
    {
      id: 'strat_channel_rebate',
      name: '渠道返利与终端黄金陈列补贴',
      type: 'channel_rebate',
      description: '通过阶梯返点争取线下药房/精品商超黄金货架位，大幅放大走量动销。',
      budgetPerPeriod: 16000,
      reachMultiplier: 1.6,
      conversionBonusPct: 12,
      priceDiscountPct: 4,
      brandDelta: 2,
      targetSegments: ['大众刚需', '中端品质'],
      active: false,
      unlockedFromStage: 2,
    },
    {
      id: 'strat_key_account',
      name: '高净值私享沙龙与大客户顾问直销',
      type: 'key_account',
      description: '面向高净值圈层与企业采购举办封闭体验会，极大拉升高客单转化率。',
      budgetPerPeriod: 20000,
      reachMultiplier: 1.35,
      conversionBonusPct: 32,
      priceDiscountPct: 0,
      brandDelta: 5,
      targetSegments: ['高端私域', '企业B端'],
      active: false,
      unlockedFromStage: 3,
    },
    {
      id: 'strat_flash_promo',
      name: '限时大促与组合满减冲量',
      type: 'flash_promo',
      description: '以 12% 价格让利换取短期爆发式成交与库存周转，但会轻微稀释高端调性。',
      budgetPerPeriod: 8000,
      reachMultiplier: 1.55,
      conversionBonusPct: 26,
      priceDiscountPct: 12,
      brandDelta: -1,
      targetSegments: ['大众刚需', '中端品质'],
      active: false,
      unlockedFromStage: 2,
    },
    {
      id: 'strat_brand_pr',
      name: '权威媒体公关与行业背书战役',
      type: 'brand_pr',
      description: '打造长期品牌护城河，全品类提升品牌认知与高端议价能力。',
      budgetPerPeriod: 28000,
      reachMultiplier: 1.28,
      conversionBonusPct: 14,
      priceDiscountPct: 0,
      brandDelta: 8,
      targetSegments: ['高端私域', '中端品质', '企业B端'],
      active: false,
      unlockedFromStage: 4,
    },
  ];

  const channels: SalesChannelNode[] = [
    {
      id: 'ch_direct_social',
      name: '线上自营商城与私域社群',
      description: '低抽佣自营渠道，沉淀老客复购资产。',
      segment: '中端品质',
      unlocked: true,
      unlockCost: 0,
      reachCapacity: 950,
      commissionRate: 0.04,
      unlockedFromStage: 1,
    },
    {
      id: 'ch_city_retail',
      name: '城市连锁商超与便利终端',
      description: '大众快消核心动销渠道，曝光体量大但抽佣略高。',
      segment: '大众刚需',
      unlocked: initialStage >= 2,
      unlockCost: 18000,
      reachCapacity: 1800,
      commissionRate: 0.12,
      unlockedFromStage: 2,
    },
    {
      id: 'ch_private_club',
      name: '高端会所与精选买手专柜',
      description: '精准触达高净值客群，适合高溢价套装与稀缺单品。',
      segment: '高端私域',
      unlocked: false,
      unlockCost: 35000,
      reachCapacity: 480,
      commissionRate: 0.15,
      unlockedFromStage: 3,
    },
    {
      id: 'ch_b2b_enterprise',
      name: '企业集采与跨区域代理分销',
      description: '大批量 B 端合约出货，放量迅速且回款体量庞大。',
      segment: '企业B端',
      unlocked: false,
      unlockCost: 60000,
      reachCapacity: 1100,
      commissionRate: 0.09,
      unlockedFromStage: 4,
    },
  ];

  const baseModule: WorldAuxiliaryModule = {
    id: 'mod_market_sales',
    title: '商业市场销售与营销中心',
    subtitle: '四维销售团队 · 真实营销策略组合 · 进销存与毛利漏斗 · 品牌复购资产',
    category: 'custom',
    summary:
      '模拟现实商业销售全链路：根据销售人员沟通话术、客情维护、渠道开拓与管理能力，叠加不同营销策略的触达、转化与毛利取舍，完成库存补货、渠道拓展与真实利润表结算。',
    accentColor: 'sky',
    status,
    hiddenWhileLocked: false,
    currentStage: initialStage,
    unlockCondition: {
      requiredFlags: ['Sales_Center_Open'],
      description: '开启商业产品销售或建立商贸团队（Flag: Sales_Center_Open）后激活',
    },
    stages: [
      {
        stageIndex: 1,
        title: '市场调研 · 试销摸底',
        description: '可查看商品毛利结构、自营小批量试销，尚不能大规模扩编团队或投放大预算营销。',
        statusWhenReached: 'partial',
        unlockCondition: { requiredFlags: ['Sales_Center_Open'], description: '启动首批商品试销' },
        unlockedCapabilities: ['trial_sales'],
      },
      {
        stageIndex: 2,
        title: '销售建队 · 基础营销铺货',
        description: '开放招聘与编入销售人员、补货进销存、开通零售渠道及基础种草/促销策略。',
        statusWhenReached: 'partial',
        unlockCondition: { minMoney: 20000, description: '具备运营周转资金或在剧情中搭建销售小组' },
        unlockedCapabilities: ['staff_hire', 'restock', 'basic_strategies'],
      },
      {
        stageIndex: 3,
        title: '策略协同 · 培训与大客户开发',
        description: '开放销售四维能力专项培训、高端私域渠道与大客户顾问式直销策略。',
        statusWhenReached: 'active',
        unlockCondition: {
          requiresProtagonistGroup: true,
          description: '已创办个人团体/商贸组织并建立稳定货源',
        },
        unlockedCapabilities: ['rep_training', 'key_account_strategy'],
      },
      {
        stageIndex: 4,
        title: '全域品牌扩张 · B端大盘掌控',
        description: '开放权威品牌公关战役与全国企业集采代理渠道，实现规模化商业闭环。',
        statusWhenReached: 'active',
        unlockCondition: {
          requiresOwnedBase: true,
          description: '掌控实体经营据点并达成较高品牌认知度',
        },
        unlockedCapabilities: ['brand_pr', 'b2b_channel'],
      },
    ],
    metrics: [],
    actions: [
      {
        id: 'act_sales_pitch',
        label: '亲自出马拜访核心大客户',
        description: '带队洽谈重点渠道或大额采购订单，在主剧情中拉升成交与品牌声望。',
        unlockedFromStage: 2,
        promptInstruction: '我带着核心销售骨干与样品方案，亲自拜访目标大客户与渠道负责人洽谈大额合作订单。',
      },
      {
        id: 'act_sales_campaign',
        label: '主持新品营销战役复盘会',
        description: '结合当前营销策略与转化漏斗，在主剧情中推动一轮爆发式品牌营销事件。',
        unlockedFromStage: 3,
        promptInstruction: '我召集销售与市场团队复盘近期转化率、客单价与库存周转，敲定下一阶段品牌推广与渠道放量方案。',
      },
    ],
    narrativeRolePrompt:
      '本剧本挂载了【商业市场销售与营销中心】模块。请将主角旗下商品的口碑、销售人员能力差异、营销策略落地效果以及真实商业竞争融入剧情发展。',
    salesData: {
      periodCount: 0,
      operatingFund: initialStage >= 2 ? 60000 : 15000,
      brandIndex: 42,
      repeatCustomerPool: 160,
      products,
      salesReps,
      strategies,
      channels,
      reports: [],
      cumulativeRevenue: 0,
      cumulativeProfit: 0,
    },
  };

  return syncSalesModuleSummary(baseModule);
}

export function setSalesModuleStage(
  mod: WorldAuxiliaryModule,
  stage: 0 | 1 | 2 | 3 | 4
): WorldAuxiliaryModule {
  const next = cloneMod(mod);
  next.currentStage = stage;
  next.status = stage === 0 ? 'locked' : stage >= 3 ? 'active' : 'partial';
  return syncSalesModuleSummary(next);
}

export function toggleMarketingStrategy(
  mod: WorldAuxiliaryModule,
  strategyId: string
): { module: WorldAuxiliaryModule; ok: boolean; message: string } {
  const next = cloneMod(mod);
  const sd = next.salesData;
  if (!sd) return { module: mod, ok: false, message: '缺少销售模块数据' };
  const strat = sd.strategies.find((s) => s.id === strategyId);
  if (!strat) return { module: mod, ok: false, message: '未找到营销策略' };
  if (!strat.active && strat.unlockedFromStage && next.currentStage < strat.unlockedFromStage) {
    return { module: mod, ok: false, message: `需解锁至阶段 ${strat.unlockedFromStage} 后方可启用该策略` };
  }
  strat.active = !strat.active;
  next.lastChangeNote = `${strat.active ? '启用' : '暂停'}营销策略「${strat.name}」`;
  return { module: syncSalesModuleSummary(next), ok: true, message: next.lastChangeNote };
}

export function restockSalesProduct(
  mod: WorldAuxiliaryModule,
  productId: string,
  units: number
): { module: WorldAuxiliaryModule; ok: boolean; message: string } {
  const next = cloneMod(mod);
  const sd = next.salesData;
  if (!sd) return { module: mod, ok: false, message: '缺少销售数据' };
  const prod = sd.products.find((p) => p.id === productId);
  if (!prod) return { module: mod, ok: false, message: '未找到目标商品' };
  const qty = Math.max(1, Math.floor(units));
  const totalCost = Math.round(prod.unitCost * qty);
  if (sd.operatingFund < totalCost) {
    return { module: mod, ok: false, message: `运营资金不足（补货需 ¥${totalCost.toLocaleString()}）` };
  }
  sd.operatingFund -= totalCost;
  prod.stock += qty;
  next.lastChangeNote = `为「${prod.name}」补货 +${qty} 件（采购支出 ¥${totalCost.toLocaleString()}）`;
  return { module: syncSalesModuleSummary(next), ok: true, message: next.lastChangeNote };
}

export function updateSalesProductPrice(
  mod: WorldAuxiliaryModule,
  productId: string,
  newPrice: number
): { module: WorldAuxiliaryModule; ok: boolean; message: string } {
  const next = cloneMod(mod);
  const sd = next.salesData;
  if (!sd) return { module: mod, ok: false, message: '缺少销售数据' };
  const prod = sd.products.find((p) => p.id === productId);
  if (!prod) return { module: mod, ok: false, message: '未找到目标商品' };
  const clamped = Math.max(prod.unitCost + 5, Math.round(newPrice));
  prod.unitPrice = clamped;
  next.lastChangeNote = `调整「${prod.name}」售价至 ¥${clamped}`;
  return { module: syncSalesModuleSummary(next), ok: true, message: next.lastChangeNote };
}

export function addSalesProduct(
  mod: WorldAuxiliaryModule,
  params: {
    name: string;
    category: string;
    segment: SalesSegment;
    unitPrice: number;
    unitCost: number;
    stock: number;
    sourceNote?: string;
  }
): { module: WorldAuxiliaryModule; ok: boolean; message: string } {
  const next = cloneMod(mod);
  const sd = next.salesData;
  if (!sd) return { module: mod, ok: false, message: '缺少销售数据' };
  const cleanName = params.name.trim();
  if (!cleanName) return { module: mod, ok: false, message: '商品名称不能为空' };
  const cost = Math.max(1, Math.round(params.unitCost));
  const price = Math.max(cost + 10, Math.round(params.unitPrice));
  sd.products.push({
    id: `prod_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
    name: cleanName,
    category: params.category.trim() || '自定义商品',
    segment: params.segment,
    unitPrice: price,
    unitCost: cost,
    stock: Math.max(0, Math.round(params.stock)),
    baseDemand: 100,
    brandAppeal: 65,
    active: true,
    sourceNote: params.sourceNote?.trim() || undefined,
  });
  next.lastChangeNote = `上架新商品「${cleanName}」（售价 ¥${price} / 成本 ¥${cost}）`;
  return { module: syncSalesModuleSummary(next), ok: true, message: next.lastChangeNote };
}

export function assignSalesRepProduct(
  mod: WorldAuxiliaryModule,
  repId: string,
  productId?: string
): WorldAuxiliaryModule {
  const next = cloneMod(mod);
  const sd = next.salesData;
  if (!sd) return mod;
  const rep = sd.salesReps.find((r) => r.id === repId);
  if (!rep) return mod;
  rep.assignedProductId = productId || undefined;
  return syncSalesModuleSummary(next);
}

export function trainSalesRepAttribute(
  mod: WorldAuxiliaryModule,
  repId: string,
  attrKey: keyof SalesRepAttributes,
  gain: number = 4,
  cost: number = 3500
): { module: WorldAuxiliaryModule; ok: boolean; message: string } {
  const next = cloneMod(mod);
  const sd = next.salesData;
  if (!sd) return { module: mod, ok: false, message: '缺少销售数据' };
  if (next.currentStage < 3) {
    return { module: mod, ok: false, message: '需解锁至阶段 3 后方可开展销售团队专项培训' };
  }
  const rep = sd.salesReps.find((r) => r.id === repId);
  if (!rep) return { module: mod, ok: false, message: '未找到该销售人员' };
  if (rep.attributes[attrKey] >= 100) {
    return { module: mod, ok: false, message: `${rep.name} 该项能力已满 100` };
  }
  if (sd.operatingFund < cost) {
    return { module: mod, ok: false, message: `运营资金不足（需 ¥${cost.toLocaleString()}）` };
  }
  sd.operatingFund -= cost;
  rep.attributes[attrKey] = Math.min(100, rep.attributes[attrKey] + gain);
  rep.trainingCount = (rep.trainingCount || 0) + 1;
  const labels: Record<keyof SalesRepAttributes, string> = {
    persuasion: '沟通话术',
    relationship: '客情维护',
    channelExecution: '渠道开拓',
    management: '团队统筹',
  };
  next.lastChangeNote = `${rep.name} 完成实战培训，${labels[attrKey]} +${gain}（现为 ${rep.attributes[attrKey]}）`;
  return { module: syncSalesModuleSummary(next), ok: true, message: next.lastChangeNote };
}

export function addSalesRepMember(
  mod: WorldAuxiliaryModule,
  params: {
    name: string;
    roleTitle: string;
    sourceType: 'main' | 'secondary' | 'group' | 'hire';
    persuasion: number;
    relationship: number;
    channelExecution: number;
    management: number;
    monthlySalary: number;
    specialty?: string;
  }
): { module: WorldAuxiliaryModule; ok: boolean; message: string } {
  const next = cloneMod(mod);
  const sd = next.salesData;
  if (!sd) return { module: mod, ok: false, message: '缺少销售数据' };
  if (next.currentStage < 2) {
    return { module: mod, ok: false, message: '需解锁至阶段 2 后方可扩编销售人员' };
  }
  const cleanName = params.name.trim();
  if (!cleanName) return { module: mod, ok: false, message: '请输入销售人员姓名' };
  if (sd.salesReps.some((r) => r.name === cleanName)) {
    return { module: mod, ok: false, message: `${cleanName} 已在销售团队中` };
  }
  sd.salesReps.push({
    id: `rep_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
    name: cleanName,
    roleTitle: params.roleTitle.trim() || '销售顾问',
    sourceType: params.sourceType,
    attributes: {
      persuasion: Math.max(20, Math.min(100, Math.round(params.persuasion))),
      relationship: Math.max(20, Math.min(100, Math.round(params.relationship))),
      channelExecution: Math.max(20, Math.min(100, Math.round(params.channelExecution))),
      management: Math.max(15, Math.min(100, Math.round(params.management))),
    },
    monthlySalary: Math.max(0, Math.round(params.monthlySalary)),
    specialty: params.specialty?.trim() || undefined,
    trainingCount: 0,
  });
  next.lastChangeNote = `编入销售人员「${cleanName}」（${params.roleTitle || '销售顾问'}）`;
  return { module: syncSalesModuleSummary(next), ok: true, message: next.lastChangeNote };
}

export function unlockSalesChannel(
  mod: WorldAuxiliaryModule,
  channelId: string
): { module: WorldAuxiliaryModule; ok: boolean; message: string } {
  const next = cloneMod(mod);
  const sd = next.salesData;
  if (!sd) return { module: mod, ok: false, message: '缺少销售数据' };
  const ch = sd.channels.find((c) => c.id === channelId);
  if (!ch) return { module: mod, ok: false, message: '未找到渠道' };
  if (ch.unlocked) return { module: mod, ok: false, message: '渠道已开通' };
  if (ch.unlockedFromStage && next.currentStage < ch.unlockedFromStage) {
    return { module: mod, ok: false, message: `需解锁至阶段 ${ch.unlockedFromStage} 后方可开拓该渠道` };
  }
  if (sd.operatingFund < ch.unlockCost) {
    return { module: mod, ok: false, message: `运营资金不足（开通需 ¥${ch.unlockCost.toLocaleString()}）` };
  }
  sd.operatingFund -= ch.unlockCost;
  ch.unlocked = true;
  next.lastChangeNote = `开拓销售渠道「${ch.name}」`;
  return { module: syncSalesModuleSummary(next), ok: true, message: next.lastChangeNote };
}

export function settleSalesPeriod(
  mod: WorldAuxiliaryModule,
  currentDay: number = 1
): { module: WorldAuxiliaryModule; report: SalesPeriodReport | null; ok: boolean; message: string } {
  const next = cloneMod(mod);
  const sd = next.salesData;
  if (!sd || next.currentStage < 1) {
    return { module: mod, report: null, ok: false, message: '模块尚未解锁，无法执行销售结算' };
  }
  const fc = computeSalesPeriodForecast(sd);
  if (fc.projectedUnits <= 0) {
    return { module: mod, report: null, ok: false, message: '当前在售商品库存不足，请先采购补货后再结算周期' };
  }

  // Deduct sold stock
  for (const line of fc.productLines) {
    const prod = sd.products.find((p) => p.id === line.productId);
    if (prod) {
      prod.stock = Math.max(0, prod.stock - line.soldUnits);
    }
  }

  sd.periodCount += 1;
  // Cashflow: receive grossRevenue minus marketing, payroll, commission (COGS was paid at restock!)
  const cashDelta = fc.projectedRevenue - fc.marketingBudget - fc.payrollCost - fc.channelCommission;
  sd.operatingFund = Math.round(sd.operatingFund + cashDelta);
  sd.brandIndex = Math.max(5, Math.min(100, Math.round(sd.brandIndex + fc.brandDeltaNext + (fc.projectedUnits > 120 ? 1 : 0))));
  const avgRel =
    sd.salesReps.length > 0
      ? sd.salesReps.reduce((s, r) => s + r.attributes.relationship, 0) / sd.salesReps.length
      : 50;
  const newRepeat = Math.round(fc.projectedUnits * (0.12 + (avgRel / 100) * 0.2));
  sd.repeatCustomerPool += newRepeat;
  sd.cumulativeRevenue += fc.projectedRevenue;
  sd.cumulativeProfit += fc.projectedNetProfit;

  // Reps gain realistic on-the-job growth
  for (const rep of sd.salesReps) {
    rep.attributes.persuasion = Math.min(100, rep.attributes.persuasion + 1);
    rep.attributes.relationship = Math.min(100, rep.attributes.relationship + 1);
  }

  const shortfallLines = fc.productLines.filter((l) => l.stockShortfall > 0);
  const highlight =
    shortfallLines.length > 0
      ? `热销断货提示：${shortfallLines.map((s) => `${s.name}缺货${s.stockShortfall}件`).join('、')}`
      : `本周期全线转化率 ${fc.avgConversionPct}%，新增复购客户 +${newRepeat} 人`;

  const report: SalesPeriodReport = {
    period: sd.periodCount,
    day: currentDay,
    totalLeads: fc.totalLeads,
    unitsSold: fc.projectedUnits,
    grossRevenue: fc.projectedRevenue,
    cogsCost: fc.projectedCogs,
    marketingCost: fc.marketingBudget,
    payrollAndCommission: fc.payrollCost + fc.channelCommission,
    netProfit: fc.projectedNetProfit,
    conversionRatePct: fc.avgConversionPct,
    brandIndexAfter: sd.brandIndex,
    highlight,
  };
  sd.reports.unshift(report);
  sd.reports = sd.reports.slice(0, 20);
  next.lastChangeNote = `第 ${sd.periodCount} 销售周期结算：成交 ${report.unitsSold} 件，营收 ¥${report.grossRevenue.toLocaleString()}，净利 ¥${report.netProfit.toLocaleString()}`;
  return { module: syncSalesModuleSummary(next), report, ok: true, message: next.lastChangeNote };
}

export function formatSalesDataForAIPrompt(mod: WorldAuxiliaryModule): string {
  const sd = mod.salesData;
  if (!sd || mod.status === 'locked') return '';
  const activeStrats = sd.strategies.filter((s) => s.active).map((s) => s.name).join('、');
  const reps = sd.salesReps
    .map((r) => `${r.name}(话术${r.attributes.persuasion}/客情${r.attributes.relationship}/渠道${r.attributes.channelExecution})`)
    .join('、');
  const prods = sd.products
    .filter((p) => p.active)
    .map((p) => `${p.name}(¥${p.unitPrice},库存${p.stock})`)
    .join('、');
  return [
    `  商业销售概况：阶段 ${mod.currentStage}/4 | 运营资金 ¥${sd.operatingFund.toLocaleString()} | 品牌指数 ${sd.brandIndex}/100 | 复购客户池 ${sd.repeatCustomerPool}人 | 累计营收 ¥${sd.cumulativeRevenue.toLocaleString()}`,
    prods ? `  在售商品：${prods}` : '',
    reps ? `  销售团队：${reps}` : '',
    activeStrats ? `  生效营销策略：${activeStrats}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}
