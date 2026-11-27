import {
  AuxiliaryModuleStatus,
  CompanyRealtimeEvent,
  ListedCompany,
  StockHolding,
  StockMarketModuleData,
  StockSector,
  WorldAuxiliaryModule,
} from '../types';

export const STOCK_STAGE_LABELS: Record<number, string> = {
  0: '阶段0 · 未开户（仅锁定占位）',
  1: '阶段1 · 行情观望（仅看公开盘面与财报摘要）',
  2: '阶段2 · 个人证券账户（开放自由买入卖出与持仓追踪）',
  3: '阶段3 · 信息差与机构研报（解锁内幕线索与公司动态冲击）',
  4: '阶段4 · 大宗资本运作（开放资本介入与定向影响公司基本面）',
};

export interface PresetCompanyShock {
  label: string;
  headlineTemplate: string;
  impactPct: number;
  fundamentalDelta: number;
  sentimentDelta: number;
  statusNote: string;
}

export const PRESET_COMPANY_SHOCKS: PresetCompanyShock[] = [
  {
    label: '核心产品/管线超预期获批',
    headlineTemplate: '{name}核心管线/新产品获批落地，订单预期大幅上修',
    impactPct: 9.2,
    fundamentalDelta: 10,
    sentimentDelta: 18,
    statusNote: '新产品放量在即，机构密集上调目标价',
  },
  {
    label: '季度财报业绩暴增',
    headlineTemplate: '{name}披露最新业绩快报，净利润同比增长超 45%',
    impactPct: 6.8,
    fundamentalDelta: 8,
    sentimentDelta: 12,
    statusNote: '营收与毛利率双升，现金流充沛',
  },
  {
    label: '突发监管问询 / 合规风险',
    headlineTemplate: '{name}收到监管合规问询函，市场担忧短期业务停摆',
    impactPct: -8.6,
    fundamentalDelta: -9,
    sentimentDelta: -20,
    statusNote: '面临合规核查，机构资金暂时回避',
  },
  {
    label: '核心高管离职 / 供应链危机',
    headlineTemplate: '{name}核心技术高管突发变动叠加关键产能受阻',
    impactPct: -6.4,
    fundamentalDelta: -7,
    sentimentDelta: -14,
    statusNote: '内部治理与交付承压，短期估值回落',
  },
  {
    label: '战略合作 / 重磅大单签约',
    headlineTemplate: '{name}与头部生态签署长期战略采购协议',
    impactPct: 5.5,
    fundamentalDelta: 6,
    sentimentDelta: 11,
    statusNote: '大单锁定未来业绩可见度',
  },
  {
    label: '行业政策利空 / 价格战爆发',
    headlineTemplate: '{name}所在赛道爆发激烈价格战，毛利率承压',
    impactPct: -5.2,
    fundamentalDelta: -5,
    sentimentDelta: -11,
    statusNote: '竞争加剧，市场观望情绪浓厚',
  },
];

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function cloneMod(mod: WorldAuxiliaryModule): WorldAuxiliaryModule {
  return structuredClone(mod);
}

export function computePortfolioSummary(sd: StockMarketModuleData): {
  marketValue: number;
  costBasis: number;
  unrealizedPnl: number;
  unrealizedPnlPct: number;
  totalEquity: number;
} {
  const companyMap = new Map(sd.companies.map((c) => [c.id, c]));
  let marketValue = 0;
  let costBasis = 0;
  for (const h of sd.holdings) {
    if (h.shares <= 0) continue;
    const comp = companyMap.get(h.companyId);
    if (!comp) continue;
    marketValue += h.shares * comp.price;
    costBasis += h.shares * h.avgCost;
  }
  const unrealizedPnl = round2(marketValue - costBasis);
  const unrealizedPnlPct = costBasis > 0 ? round2((unrealizedPnl / costBasis) * 100) : 0;
  return {
    marketValue: round2(marketValue),
    costBasis: round2(costBasis),
    unrealizedPnl,
    unrealizedPnlPct,
    totalEquity: round2(sd.cashBalance + marketValue),
  };
}

export function syncStockModuleSummary(mod: WorldAuxiliaryModule): WorldAuxiliaryModule {
  const sd = mod.stockData;
  if (!sd) return mod;
  const summary = computePortfolioSummary(sd);
  const unlockedHints = sd.companies.filter((c) => c.insiderUnlocked).length;

  return {
    ...mod,
    metrics: [
      {
        id: 'stk_equity',
        label: '证券总资产',
        value: round2(summary.totalEquity / 10000),
        unit: '万',
        category: 'funding',
        visibleFromStage: 2,
      },
      {
        id: 'stk_cash',
        label: '可用保证金',
        value: round2(sd.cashBalance / 10000),
        unit: '万',
        category: 'funding',
        visibleFromStage: 2,
      },
      {
        id: 'stk_pnl',
        label: '累计实现盈亏',
        value: round2(sd.realizedPnlTotal),
        unit: '元',
        category: 'custom',
        visibleFromStage: 2,
      },
      {
        id: 'stk_companies',
        label: '挂牌上市公司',
        value: sd.companies.length,
        unit: '家',
        category: 'custom',
        visibleFromStage: 1,
      },
      {
        id: 'stk_insider',
        label: '已破译信息差',
        value: unlockedHints,
        maxValue: sd.companies.length,
        unit: '条',
        category: 'intel',
        visibleFromStage: 3,
      },
    ],
  };
}

export function createStockMarketModulePrototype(
  initialStage: 0 | 1 | 2 | 3 | 4 = 2
): WorldAuxiliaryModule {
  const status: AuxiliaryModuleStatus =
    initialStage === 0 ? 'locked' : initialStage >= 3 ? 'active' : 'partial';

  const companies: ListedCompany[] = [
    {
      id: 'comp_xinghe_bio',
      ticker: '608102',
      name: '星禾生物医药',
      sector: '生物医药',
      description: '主打细胞修护与高端医美原料的科创上市药企，对新药临床审批与竞品口碑极度敏感。',
      price: 42.6,
      prevClose: 41.8,
      priceHistory: [38.4, 39.2, 40.5, 40.1, 41.8, 42.6],
      marketCapYi: 186,
      volatility: 0.045,
      fundamentals: 74,
      sentiment: 10,
      realtimeStatus: '核心抗衰管线处于三期临床尾声，市场关注审批节点',
      insiderHint: '内部临床统计显示三期主要终点达标概率超 85%，公告落地前存在低位吸筹窗口。',
      insiderHintImpactPct: 11.5,
      insiderUnlocked: initialStage >= 3,
      latestHeadline: '研发投入占比维持 22%，机构调研频次上升',
    },
    {
      id: 'comp_qingyun_ai',
      ticker: '300918',
      name: '青云智算科技',
      sector: '科技与算力',
      description: '提供国产推理加速芯片与政企算力集群服务的高弹性成长股，波动剧烈。',
      price: 68.5,
      prevClose: 70.2,
      priceHistory: [61.0, 64.8, 72.5, 71.1, 70.2, 68.5],
      marketCapYi: 420,
      volatility: 0.065,
      fundamentals: 68,
      sentiment: -4,
      realtimeStatus: '前期涨幅过大引发获利回吐，等待下季度大客户交付验收',
      insiderHint: '两家头部云厂商已秘密签下年度算力扩容备忘录，预计两日后盘后公告。',
      insiderHintImpactPct: 13.0,
      insiderUnlocked: false,
      latestHeadline: '算力板块短线分歧加大，成交额维持高位',
    },
    {
      id: 'comp_jinhui_retail',
      ticker: '600547',
      name: '锦汇新消费集团',
      sector: '消费与零售',
      description: '掌控全国高端百货与精品美妆集合店的零售龙头，现金流稳健但易受渠道价格战冲击。',
      price: 24.8,
      prevClose: 24.6,
      priceHistory: [23.9, 24.1, 24.5, 24.3, 24.6, 24.8],
      marketCapYi: 265,
      volatility: 0.028,
      fundamentals: 79,
      sentiment: 5,
      realtimeStatus: '核心商圈客流回暖，正筹备高端美妆/大健康专柜扩容',
      insiderHint: '华东区供应链结算系统出现短暂账期逾期，短期或有小幅业绩预警。',
      insiderHintImpactPct: -7.5,
      insiderUnlocked: false,
      latestHeadline: '节假日同店销售额同比增长 9.4%',
    },
    {
      id: 'comp_tianyuan_energy',
      ticker: '002764',
      name: '天源固态新能源',
      sector: '新能源与制造',
      description: '专注高能量密度固态电池与储能系统集成，受原材料价格和海外关税影响明显。',
      price: 31.2,
      prevClose: 32.1,
      priceHistory: [35.0, 34.4, 33.2, 32.8, 32.1, 31.2],
      marketCapYi: 310,
      volatility: 0.052,
      fundamentals: 61,
      sentiment: -12,
      realtimeStatus: '碳酸锂与海外关税传闻压制估值，股价逼近阶段支撑位',
      insiderHint: '欧洲车企联合认证已通过终审，前期传闻的关税冲击实际豁免该型号电池。',
      insiderHintImpactPct: 10.2,
      insiderUnlocked: false,
      latestHeadline: '主力资金连续三日净流出，市场等待产能利用率拐点',
    },
    {
      id: 'comp_haicheng_media',
      ticker: '301125',
      name: '海城星芒文娱',
      sector: '文娱与传媒',
      description: '涵盖影视制作、艺人经纪与直播电商矩阵的内容公司，极易受舆情爆款或丑闻冲击。',
      price: 16.4,
      prevClose: 15.9,
      priceHistory: [14.8, 15.1, 15.6, 15.3, 15.9, 16.4],
      marketCapYi: 92,
      volatility: 0.072,
      fundamentals: 56,
      sentiment: 14,
      realtimeStatus: '暑期档重点剧集热度发酵，MCN 直播间 GMV 走强',
      insiderHint: '头部签约主播涉嫌税务与虚假宣传被监管盯上，一旦曝光将面临剧烈杀跌。',
      insiderHintImpactPct: -14.5,
      insiderUnlocked: false,
      latestHeadline: '新剧宣发话题登顶热搜，游资短线关注度升温',
    },
  ];

  const baseModule: WorldAuxiliaryModule = {
    id: 'mod_stock_market',
    title: '实时股票与资本交易所',
    subtitle: '游戏内上市公司 · 实时经营动态驱动股价 · 信息差套利 · 持仓盈亏结算',
    category: 'finance_market',
    summary:
      '收录世界观内的核心上市公司，股价随公司实时经营动态、剧情事件冲击与市场情绪动态刷新。支持渐进式开户权限、买卖做差价、利用信息差低买高卖，以及高阶段资本介入。',
    accentColor: 'amber',
    status,
    hiddenWhileLocked: false,
    currentStage: initialStage,
    unlockCondition: {
      requiredFlags: ['Stock_Market_Access'],
      description: '接触金融圈线索或开通证券权限（Flag: Stock_Market_Access）后激活',
    },
    stages: [
      {
        stageIndex: 1,
        title: '行情观望 · 公开盘面',
        description: '可浏览游戏内上市公司股价、走势与公开动态，尚未开通实盘交易账户。',
        statusWhenReached: 'partial',
        unlockCondition: { requiredFlags: ['Stock_Market_Access'], description: '开始关注证券市场行情' },
        unlockedCapabilities: ['quote_view'],
      },
      {
        stageIndex: 2,
        title: '实盘交易 · 自由买卖',
        description: '开通个人证券账户，可从主角资金划转保证金并进行建仓、加仓、平仓操作。',
        statusWhenReached: 'partial',
        unlockCondition: { minMoney: 10000, description: '持有可用启动资金 ≥ ¥10,000 或在剧情中开户' },
        unlockedCapabilities: ['trade_execute', 'cash_transfer'],
      },
      {
        stageIndex: 3,
        title: '信息差通道 · 研报与内幕',
        description: '解锁深度信息差线索与公司实时动态同步，提前洞察利好/暴雷事件低买高卖。',
        statusWhenReached: 'active',
        unlockCondition: {
          requiredFlags: ['Stock_Insider_Channel'],
          description: '在剧情中建立金融人脉/信息差来源（Flag: Stock_Insider_Channel）',
        },
        unlockedCapabilities: ['insider_intel', 'realtime_shock_sync'],
      },
      {
        stageIndex: 4,
        title: '资本做市 · 影响上市公司',
        description: '具备大宗交易与资本介入能力，可通过增持举牌、联合机构或公关动作反向左右上市公司基本面。',
        statusWhenReached: 'active',
        unlockCondition: {
          requiresProtagonistGroup: true,
          description: '已创办个人商业/资本团体并积累足够证券资产',
        },
        unlockedCapabilities: ['capital_intervention', 'custom_listing'],
      },
    ],
    metrics: [],
    actions: [
      {
        id: 'act_stock_research',
        label: '约见券商与行业线人打探信息差',
        description: '在主剧情中接触金融人士或公司内部人员，获取尚未公开的利好或暴雷线索。',
        unlockedFromStage: 2,
        promptInstruction: '我动用人脉约见熟悉上市公司的券商研究员或内部线人，试图打探近期可能引发股价剧烈波动的未公开消息。',
      },
      {
        id: 'act_stock_intervene',
        label: '发起资本运作影响目标上市公司',
        description: '依托手中持股与商业势力，对目标上市公司发起合作、举牌或舆论施压。',
        unlockedFromStage: 4,
        promptInstruction: '我依托自身资本与团队影响力，针对目标上市公司筹划一轮商业合作或资本运作，借此改变其市场预期与股价走势。',
      },
    ],
    narrativeRolePrompt:
      '本剧本挂载了【实时股票与资本交易所】模块。若剧情中发生涉及某家上市公司的重大利好、新产品发布、丑闻、监管调查或财报变动，请自然体现其对股价的冲击，并允许主角依据信息差低买高卖。',
    stockData: {
      sessionCount: 1,
      marketMood: 4,
      cashBalance: initialStage >= 2 ? 100000 : 0,
      feeRate: 0.0015,
      companies,
      holdings: [],
      tradeHistory: [],
      realtimeEvents: [],
      realizedPnlTotal: 0,
    },
  };

  return syncStockModuleSummary(baseModule);
}

export function setStockModuleStage(
  mod: WorldAuxiliaryModule,
  stage: 0 | 1 | 2 | 3 | 4
): WorldAuxiliaryModule {
  const next = cloneMod(mod);
  next.currentStage = stage;
  next.status = stage === 0 ? 'locked' : stage >= 3 ? 'active' : 'partial';
  return syncStockModuleSummary(next);
}

export function executeStockOrder(
  mod: WorldAuxiliaryModule,
  params: {
    companyId: string;
    side: 'buy' | 'sell';
    shares: number;
    currentDay?: number;
  }
): { module: WorldAuxiliaryModule; ok: boolean; message: string } {
  const next = cloneMod(mod);
  const sd = next.stockData;
  if (!sd) return { module: mod, ok: false, message: '缺少股市模块数据' };
  if (next.currentStage < 2) {
    return { module: mod, ok: false, message: '需解锁至阶段 2（个人证券账户）后方可买卖股票' };
  }
  const shares = Math.floor(Number(params.shares) || 0);
  if (shares <= 0) return { module: mod, ok: false, message: '委托股数必须大于 0' };
  const comp = sd.companies.find((c) => c.id === params.companyId);
  if (!comp) return { module: mod, ok: false, message: '未找到目标上市公司' };

  const gross = round2(comp.price * shares);
  const fee = round2(Math.max(5, gross * sd.feeRate));

  if (params.side === 'buy') {
    const totalCost = round2(gross + fee);
    if (sd.cashBalance < totalCost) {
      return {
        module: mod,
        ok: false,
        message: `证券可用资金不足（需 ¥${totalCost.toLocaleString()}，当前 ¥${sd.cashBalance.toLocaleString()}）`,
      };
    }
    sd.cashBalance = round2(sd.cashBalance - totalCost);
    const existing = sd.holdings.find((h) => h.companyId === comp.id);
    if (existing) {
      const nextShares = existing.shares + shares;
      existing.avgCost = round2((existing.shares * existing.avgCost + totalCost) / nextShares);
      existing.shares = nextShares;
    } else {
      sd.holdings.push({
        companyId: comp.id,
        shares,
        avgCost: round2(totalCost / shares),
      });
    }
    sd.tradeHistory.unshift({
      id: `trd_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      day: params.currentDay || 1,
      session: sd.sessionCount,
      companyId: comp.id,
      ticker: comp.ticker,
      companyName: comp.name,
      side: 'buy',
      shares,
      price: comp.price,
      totalAmount: totalCost,
      fee,
    });
    sd.tradeHistory = sd.tradeHistory.slice(0, 40);
    next.lastChangeNote = `买入「${comp.name}」${shares} 股 @ ¥${comp.price.toFixed(2)}`;
    return { module: syncStockModuleSummary(next), ok: true, message: next.lastChangeNote };
  } else {
    const existing = sd.holdings.find((h) => h.companyId === comp.id);
    if (!existing || existing.shares < shares) {
      return { module: mod, ok: false, message: `可卖持仓不足（当前持有 ${existing?.shares || 0} 股）` };
    }
    const netProceeds = round2(gross - fee);
    const realizedPnl = round2(netProceeds - existing.avgCost * shares);
    sd.cashBalance = round2(sd.cashBalance + netProceeds);
    sd.realizedPnlTotal = round2(sd.realizedPnlTotal + realizedPnl);
    existing.shares -= shares;
    if (existing.shares <= 0) {
      sd.holdings = sd.holdings.filter((h) => h.companyId !== comp.id);
    }
    sd.tradeHistory.unshift({
      id: `trd_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      day: params.currentDay || 1,
      session: sd.sessionCount,
      companyId: comp.id,
      ticker: comp.ticker,
      companyName: comp.name,
      side: 'sell',
      shares,
      price: comp.price,
      totalAmount: netProceeds,
      fee,
      realizedPnl,
    });
    sd.tradeHistory = sd.tradeHistory.slice(0, 40);
    const pnlSign = realizedPnl >= 0 ? `+¥${realizedPnl.toLocaleString()}` : `-¥${Math.abs(realizedPnl).toLocaleString()}`;
    next.lastChangeNote = `卖出「${comp.name}」${shares} 股 @ ¥${comp.price.toFixed(2)}（实现盈亏 ${pnlSign}）`;
    return { module: syncStockModuleSummary(next), ok: true, message: next.lastChangeNote };
  }
}

/**
 * Applies a real-time company development/event (e.g. from plot or user input)
 * immediately updating fundamentals, sentiment, and stock price!
 */
export function applyCompanyRealtimeUpdate(
  mod: WorldAuxiliaryModule,
  params: {
    companyId: string;
    headline: string;
    impactPct: number;
    fundamentalDelta: number;
    sentimentDelta: number;
    realtimeStatus?: string;
    currentDay?: number;
  }
): { module: WorldAuxiliaryModule; ok: boolean; message: string } {
  const next = cloneMod(mod);
  const sd = next.stockData;
  if (!sd) return { module: mod, ok: false, message: '缺少股市数据' };
  const comp = sd.companies.find((c) => c.id === params.companyId);
  if (!comp) return { module: mod, ok: false, message: '未找到目标上市公司' };

  const clampedImpact = Math.max(-20, Math.min(20, Number(params.impactPct) || 0));
  comp.prevClose = comp.price;
  comp.price = Math.max(1, round2(comp.price * (1 + clampedImpact / 100)));
  comp.priceHistory = [...comp.priceHistory, comp.price].slice(-18);
  comp.fundamentals = Math.max(5, Math.min(100, Math.round(comp.fundamentals + params.fundamentalDelta)));
  comp.sentiment = Math.max(-50, Math.min(50, Math.round(comp.sentiment + params.sentimentDelta)));
  comp.marketCapYi = Math.max(5, round2(comp.marketCapYi * (1 + clampedImpact / 100)));
  comp.latestHeadline = params.headline.trim();
  if (params.realtimeStatus?.trim()) {
    comp.realtimeStatus = params.realtimeStatus.trim();
  }

  const ev: CompanyRealtimeEvent = {
    id: `stk_ev_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
    companyId: comp.id,
    companyName: comp.name,
    headline: params.headline.trim(),
    impactPct: clampedImpact,
    fundamentalDelta: params.fundamentalDelta,
    sentimentDelta: params.sentimentDelta,
    day: params.currentDay || 1,
  };
  sd.realtimeEvents.unshift(ev);
  sd.realtimeEvents = sd.realtimeEvents.slice(0, 24);
  next.lastChangeNote = `公司动态更新：${comp.name} ${clampedImpact >= 0 ? '+' : ''}${clampedImpact.toFixed(1)}%（${comp.latestHeadline}）`;

  return { module: syncStockModuleSummary(next), ok: true, message: next.lastChangeNote };
}

/**
 * Realizes a company's hidden insider hint into public news (information asymmetry payoff!).
 */
export function materializeCompanyInsiderEvent(
  mod: WorldAuxiliaryModule,
  companyId: string,
  currentDay: number = 1
): { module: WorldAuxiliaryModule; ok: boolean; message: string } {
  const sd0 = mod.stockData;
  const comp0 = sd0?.companies.find((c) => c.id === companyId);
  if (!comp0 || !comp0.insiderHint) {
    return { module: mod, ok: false, message: '该公司暂无待兑现的内幕信息差事件' };
  }
  const impact = comp0.insiderHintImpactPct ?? 8;
  const res = applyCompanyRealtimeUpdate(mod, {
    companyId,
    headline: `【信息兑现】${comp0.insiderHint}`,
    impactPct: impact,
    fundamentalDelta: impact >= 0 ? 8 : -8,
    sentimentDelta: impact >= 0 ? 16 : -16,
    realtimeStatus: impact >= 0 ? '前期未公开利好正式公告，资金抢筹推升估值' : '潜在风险正式曝光，市场快速重定价',
    currentDay,
  });
  if (res.ok && res.module.stockData) {
    const c = res.module.stockData.companies.find((x) => x.id === companyId);
    if (c) {
      c.insiderHint = undefined;
      c.insiderUnlocked = false;
    }
  }
  return res;
}

export function unlockCompanyInsiderHint(
  mod: WorldAuxiliaryModule,
  companyId: string
): { module: WorldAuxiliaryModule; ok: boolean; message: string } {
  const next = cloneMod(mod);
  const sd = next.stockData;
  if (!sd) return { module: mod, ok: false, message: '缺少股市数据' };
  if (next.currentStage < 3) {
    return { module: mod, ok: false, message: '需解锁至阶段 3（信息差通道）后方可调取内幕线索' };
  }
  const comp = sd.companies.find((c) => c.id === companyId);
  if (!comp || !comp.insiderHint) {
    return { module: mod, ok: false, message: '该公司当前暂无未公开内幕线索' };
  }
  comp.insiderUnlocked = true;
  next.lastChangeNote = `破译「${comp.name}」未公开信息差线索`;
  return { module: syncStockModuleSummary(next), ok: true, message: next.lastChangeNote };
}

/**
 * Advances all listed stocks by one trading session driven by each company's live fundamentals + sentiment + macro mood.
 */
export function advanceStockMarketSession(
  mod: WorldAuxiliaryModule,
  seedOffset: number = 0
): { module: WorldAuxiliaryModule; message: string } {
  const next = cloneMod(mod);
  const sd = next.stockData;
  if (!sd) return { module: mod, message: '缺少股市数据' };

  sd.sessionCount += 1;
  // Deterministic-feeling bounded market mood drift
  const moodWave = Math.sin(sd.sessionCount * 1.37 + seedOffset) * 6;
  sd.marketMood = Math.max(-25, Math.min(25, Math.round(sd.marketMood * 0.65 + moodWave)));

  for (let idx = 0; idx < sd.companies.length; idx++) {
    const c = sd.companies[idx];
    const fundamentalBias = ((c.fundamentals - 55) / 100) * 0.025;
    const sentimentBias = (c.sentiment / 100) * 0.032;
    const macroBias = (sd.marketMood / 100) * 0.02;
    const wave = Math.sin(sd.sessionCount * 2.13 + idx * 1.91 + seedOffset) * c.volatility * 0.85;
    const pctChange = Math.max(-0.1, Math.min(0.1, fundamentalBias + sentimentBias + macroBias + wave));

    c.prevClose = c.price;
    c.price = Math.max(1, round2(c.price * (1 + pctChange)));
    c.priceHistory = [...c.priceHistory, c.price].slice(-18);
    c.marketCapYi = Math.max(5, round2(c.marketCapYi * (1 + pctChange)));
    // Sentiment mean-reverts slightly each session
    c.sentiment = Math.round(c.sentiment * 0.8);
  }

  next.lastChangeNote = `推进至第 ${sd.sessionCount} 个交易时段，已按实时基本面刷新全部 ${sd.companies.length} 家挂牌股`;
  return { module: syncStockModuleSummary(next), message: next.lastChangeNote };
}

export function addListedCompany(
  mod: WorldAuxiliaryModule,
  params: {
    ticker: string;
    name: string;
    sector: StockSector;
    price: number;
    marketCapYi: number;
    fundamentals: number;
    description: string;
    realtimeStatus?: string;
    insiderHint?: string;
    insiderHintImpactPct?: number;
  }
): { module: WorldAuxiliaryModule; ok: boolean; message: string } {
  const next = cloneMod(mod);
  const sd = next.stockData;
  if (!sd) return { module: mod, ok: false, message: '缺少股市数据' };
  const name = params.name.trim();
  const ticker = params.ticker.trim().toUpperCase();
  if (!name || !ticker) return { module: mod, ok: false, message: '公司名称与股票代码不能为空' };
  if (sd.companies.some((c) => c.ticker === ticker || c.name === name)) {
    return { module: mod, ok: false, message: '已存在相同代码或名称的上市公司' };
  }
  const p = Math.max(1, round2(Number(params.price) || 20));
  sd.companies.push({
    id: `comp_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
    ticker,
    name,
    sector: params.sector,
    description: params.description.trim() || '世界观新增挂牌上市公司。',
    price: p,
    prevClose: p,
    priceHistory: [round2(p * 0.96), round2(p * 0.98), p],
    marketCapYi: Math.max(5, round2(Number(params.marketCapYi) || 80)),
    volatility: 0.048,
    fundamentals: Math.max(10, Math.min(100, Math.round(params.fundamentals || 65))),
    sentiment: 5,
    realtimeStatus: params.realtimeStatus?.trim() || '新挂牌交易，市场关注其成长性',
    insiderHint: params.insiderHint?.trim() || undefined,
    insiderHintImpactPct: params.insiderHintImpactPct ?? 9,
    insiderUnlocked: false,
  });
  next.lastChangeNote = `新增游戏内上市公司「${name} (${ticker})」挂牌交易`;
  return { module: syncStockModuleSummary(next), ok: true, message: next.lastChangeNote };
}

export function formatStockDataForAIPrompt(mod: WorldAuxiliaryModule): string {
  const sd = mod.stockData;
  if (!sd || mod.status === 'locked') return '';
  const port = computePortfolioSummary(sd);
  const quotes = sd.companies
    .map((c) => {
      const chg = c.prevClose > 0 ? ((c.price - c.prevClose) / c.prevClose) * 100 : 0;
      return `${c.name}(${c.ticker}) ¥${c.price.toFixed(2)}(${chg >= 0 ? '+' : ''}${chg.toFixed(1)}%, 基本面${c.fundamentals}, 动态:${c.realtimeStatus})`;
    })
    .join('；');
  const holds = sd.holdings
    .map((h) => {
      const c = sd.companies.find((x) => x.id === h.companyId);
      return c ? `${c.name} ${h.shares}股(成本¥${h.avgCost.toFixed(2)})` : '';
    })
    .filter(Boolean)
    .join('、');

  return [
    `  证券账户：阶段 ${mod.currentStage}/4 | 可用现金 ¥${sd.cashBalance.toLocaleString()} | 持仓市值 ¥${port.marketValue.toLocaleString()} | 浮动盈亏 ¥${port.unrealizedPnl.toLocaleString()}`,
    `  挂牌公司实时行情：${quotes}`,
    holds ? `  当前持仓：${holds}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}
