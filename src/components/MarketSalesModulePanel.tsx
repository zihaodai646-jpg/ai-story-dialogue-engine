import React, { useMemo, useState } from 'react';
import {
  BarChart3,
  Users,
  Megaphone,
  Package,
  Store,
  Plus,
  Sliders,
  Lock,
  CheckCircle2,
  Coins,
  Play,
  TrendingUp,
} from 'lucide-react';
import {
  GameState,
  ModuleActionSideEffects,
  SalesRepAttributes,
  SalesSegment,
  WorldAuxiliaryModule,
} from '../types';
import {
  SALES_STAGE_LABELS,
  addSalesProduct,
  addSalesRepMember,
  assignSalesRepProduct,
  computeSalesPeriodForecast,
  computeSalesRepScore,
  restockSalesProduct,
  setSalesModuleStage,
  settleSalesPeriod,
  syncSalesModuleSummary,
  toggleMarketingStrategy,
  trainSalesRepAttribute,
  unlockSalesChannel,
  updateSalesProductPrice,
} from '../lib/marketSalesModule';

export interface MarketSalesModulePanelProps {
  module: WorldAuxiliaryModule;
  gameState?: GameState;
  isSandbox?: boolean;
  onChangeModule: (
    nextMod: WorldAuxiliaryModule,
    extraFlags?: Record<string, boolean>,
    sideEffects?: ModuleActionSideEffects
  ) => void;
  onTriggerAction?: (promptInstruction: string, label: string) => void;
}

type SalesSubTab = 'dashboard' | 'team' | 'strategies' | 'catalog';

const SEGMENTS: SalesSegment[] = ['大众刚需', '中端品质', '高端私域', '企业B端'];

export const MarketSalesModulePanel: React.FC<MarketSalesModulePanelProps> = ({
  module: mod,
  gameState,
  isSandbox = false,
  onChangeModule,
  onTriggerAction,
}) => {
  const sd = mod.salesData;
  const [subTab, setSubTab] = useState<SalesSubTab>('dashboard');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Add sales rep form
  const [showAddRep, setShowAddRep] = useState(false);
  const [repName, setRepName] = useState('');
  const [repRole, setRepRole] = useState('销售顾问');
  const [repSource, setRepSource] = useState<'hire' | 'main' | 'secondary' | 'group'>('hire');
  const [repPersuasion, setRepPersuasion] = useState(66);
  const [repRel, setRepRel] = useState(64);
  const [repChannel, setRepChannel] = useState(62);
  const [repMgmt, setRepMgmt] = useState(55);
  const [repSalary, setRepSalary] = useState(7200);

  // Add product form
  const [showAddProd, setShowAddProd] = useState(false);
  const [prodName, setProdName] = useState('');
  const [prodCategory, setProdCategory] = useState('主力消费品');
  const [prodSegment, setProdSegment] = useState<SalesSegment>('中端品质');
  const [prodPrice, setProdPrice] = useState(299);
  const [prodCost, setProdCost] = useState(95);
  const [prodStock, setProdStock] = useState(120);

  const forecast = useMemo(() => (sd ? computeSalesPeriodForecast(sd) : null), [sd]);

  const recruitableCandidates = useMemo(() => {
    if (!gameState || !sd) return [];
    const existing = new Set(sd.salesReps.map((r) => r.name));
    const list: Array<{ name: string; sourceType: 'main' | 'secondary' | 'group'; detail: string; charm: number }> = [];
    for (const c of gameState.Characters || []) {
      if (!c?.Name || c.Status === 'Dead' || existing.has(c.Name)) continue;
      list.push({
        name: c.Name,
        sourceType: 'main',
        detail: `核心人物 · ${c.Identity || ''}`,
        charm: Math.max(55, Math.min(92, Number(c.Charm) || 70)),
      });
    }
    for (const s of gameState.SecondaryCharacters || []) {
      if (!s?.Name || s.Status === 'Dead' || existing.has(s.Name) || list.some((x) => x.name === s.Name)) continue;
      list.push({ name: s.Name, sourceType: 'secondary', detail: `次要人物 · ${s.Identity || ''}`, charm: 65 });
    }
    for (const g of gameState.Protagonist_Groups || []) {
      if (!g?.active) continue;
      for (const m of g.members || []) {
        if (!m?.name || existing.has(m.name) || list.some((x) => x.name === m.name)) continue;
        list.push({ name: m.name, sourceType: 'group', detail: `团体「${g.name}」· ${m.role}`, charm: 68 });
      }
    }
    return list;
  }, [gameState, sd]);

  // Detect completed drugs from Research Module if mounted simultaneously!
  const researchCompletedDrugs = useMemo(() => {
    const rdMod = (gameState?.World_Modules || []).find((m) => Boolean(m.researchData));
    if (!rdMod?.researchData || !sd) return [];
    const existingNames = new Set(sd.products.map((p) => p.name));
    return rdMod.researchData.treeNodes.filter(
      (n) => n.status === 'completed' && (n.marketValuePerTurn || 0) > 0 && !existingNames.has(n.title)
    );
  }, [gameState?.World_Modules, sd]);

  if (!sd || !forecast) {
    return (
      <div className="p-6 rounded-xl border border-zinc-800 bg-zinc-950 text-xs text-zinc-400">
        当前模块缺少市场销售数据。
      </div>
    );
  }

  const curStage = mod.status === 'locked' ? 0 : mod.currentStage;
  const protagonistMoney = Number(gameState?.Money ?? gameState?.Protagonist?.Money ?? 0);
  const notify = (type: 'ok' | 'err', text: string) => setFeedback({ type, text });

  const handleFundTransfer = (amount: number) => {
    if (isSandbox) {
      const next = structuredClone(mod);
      next.salesData!.operatingFund += amount;
      next.lastChangeNote = `沙盘补充运营资金 +¥${amount.toLocaleString()}`;
      onChangeModule(syncSalesModuleSummary(next));
      notify('ok', next.lastChangeNote);
      return;
    }
    if (protagonistMoney < amount) {
      notify('err', `主角持有资金不足 ¥${amount.toLocaleString()}`);
      return;
    }
    const next = structuredClone(mod);
    next.salesData!.operatingFund += amount;
    next.lastChangeNote = `向销售中心划拨运营资金 ¥${amount.toLocaleString()}`;
    onChangeModule(syncSalesModuleSummary(next), undefined, { moneyDelta: -amount });
    notify('ok', next.lastChangeNote);
  };

  const renderDashboardTab = () => (
    <div className="space-y-4">
      {/* Live Funnel Projection & Settle CTA */}
      <div className="p-4 rounded-xl bg-zinc-900/60 border border-zinc-800 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h4 className="text-sm font-bold text-white">本期销售漏斗预测与损益试算（第 {sd.periodCount + 1} 期）</h4>
            <p className="text-xs text-zinc-400 mt-0.5">
              综合渠道曝光、团队四维能力（团队协同 +{forecast.teamSynergyPct}%）、生效营销策略与当前库存实时演算。
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={curStage < 1 || forecast.projectedUnits <= 0}
              onClick={() => {
                const res = settleSalesPeriod(mod, gameState?.Day || 1);
                if (res.ok) {
                  onChangeModule(res.module);
                  notify('ok', res.message);
                } else {
                  notify('err', res.message);
                }
              }}
              className="px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:bg-zinc-800 disabled:text-zinc-500 text-xs font-bold text-white whitespace-nowrap inline-flex items-center gap-1.5"
            >
              <TrendingUp className="w-3.5 h-3.5" />
              结算本周期销售回款
            </button>
            {onTriggerAction && (
              <button
                type="button"
                onClick={() =>
                  onTriggerAction(
                    `我视察市场销售中心，结合当前品牌指数 ${sd.brandIndex} 与在售主力单品，部署新一轮大客户拜访与渠道铺货行动。`,
                    '【市场销售】部署营销战役'
                  )
                }
                className="px-3 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs font-semibold text-zinc-100 whitespace-nowrap inline-flex items-center gap-1"
              >
                <Play className="w-3 h-3 text-sky-400" />
                剧情推进
              </button>
            )}
          </div>
        </div>

        {/* P&L Breakdown Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
          <div className="p-3 rounded-lg bg-zinc-950/80 border border-zinc-800/80">
            <p className="text-[11px] text-zinc-500">有效线索 / 转化率</p>
            <p className="font-mono font-bold tabular-nums text-white mt-0.5">
              {forecast.totalLeads.toLocaleString()} 人 · {forecast.avgConversionPct}%
            </p>
          </div>
          <div className="p-3 rounded-lg bg-zinc-950/80 border border-zinc-800/80">
            <p className="text-[11px] text-zinc-500">预计成交量 / 营收</p>
            <p className="font-mono font-bold tabular-nums text-sky-400 mt-0.5">
              {forecast.projectedUnits} 件 · ¥{forecast.projectedRevenue.toLocaleString()}
            </p>
          </div>
          <div className="p-3 rounded-lg bg-zinc-950/80 border border-zinc-800/80">
            <p className="text-[11px] text-zinc-500">营销 + 薪资 + 渠道佣金</p>
            <p className="font-mono font-bold tabular-nums text-zinc-200 mt-0.5">
              ¥{(forecast.marketingBudget + forecast.payrollCost + forecast.channelCommission).toLocaleString()}
            </p>
          </div>
          <div className="p-3 rounded-lg bg-zinc-950/80 border border-zinc-800/80">
            <p className="text-[11px] text-zinc-500">预计本期净利润（含货本）</p>
            <p
              className={`font-mono font-bold tabular-nums mt-0.5 ${
                forecast.projectedNetProfit >= 0 ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              {forecast.projectedNetProfit >= 0 ? '+' : ''}¥{forecast.projectedNetProfit.toLocaleString()}
            </p>
          </div>
        </div>

        {/* Per-Product Funnel Rows */}
        <div className="border border-zinc-800/90 rounded-lg divide-y divide-zinc-800/70 bg-zinc-950/70">
          {forecast.productLines.map((line) => (
            <div key={line.productId} className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="min-w-0">
                <span className="font-semibold text-zinc-100">{line.name}</span>
                <span className="text-[11px] text-zinc-500 ml-2">
                  折后单价 ¥{line.effectiveUnitPrice} · 专责销售 {line.assignedRepsCount} 人
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono tabular-nums">
                <span className="text-zinc-400">线索 {line.leads}</span>
                <span className="text-sky-400">转化 {line.conversionPct}%</span>
                <span className="text-zinc-100">成交 {line.soldUnits} 件</span>
                {line.stockShortfall > 0 && (
                  <span className="text-amber-400 font-semibold">缺货 {line.stockShortfall} 件</span>
                )}
                <span className="text-emerald-400 font-semibold">营收 ¥{line.revenue.toLocaleString()}</span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Period Settlement History */}
      <div className="space-y-2">
        <h4 className="text-xs font-semibold text-zinc-300">历史销售结算报表 ({sd.reports.length})</h4>
        {sd.reports.length === 0 ? (
          <p className="text-xs text-zinc-500">尚未完成首个销售周期结算，点击上方「结算本周期销售回款」即可生成真实损益报表。</p>
        ) : (
          <div className="border border-zinc-800 rounded-xl divide-y divide-zinc-800/80 bg-zinc-950/70">
            {sd.reports.slice(0, 8).map((rep) => (
              <div key={rep.period} className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="space-y-0.5">
                  <p className="font-semibold text-zinc-100">
                    第 {rep.period} 期 · 成交 {rep.unitsSold} 件 · 转化率 {rep.conversionRatePct}%
                  </p>
                  <p className="text-[11px] text-zinc-500">{rep.highlight}</p>
                </div>
                <div className="text-right font-mono tabular-nums">
                  <p className="text-zinc-200">营收 ¥{rep.grossRevenue.toLocaleString()}</p>
                  <p className={`text-[11px] font-bold ${rep.netProfit >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                    净利 {rep.netProfit >= 0 ? '+' : ''}¥{rep.netProfit.toLocaleString()}
                  </p>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );

  const renderTeamTab = () => (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h4 className="text-sm font-bold text-white">一线销售团队（沟通话术 · 客情维护 · 渠道开拓 · 团队统筹）</h4>
          <p className="text-xs text-zinc-400 mt-0.5">
            每位销售人员的四维能力直接作用于转化率、复购率与曝光拓客；指定负责单品可获得 100% 专注度，每期实战后自动成长。
          </p>
        </div>
        <button
          type="button"
          disabled={curStage < 2}
          onClick={() => setShowAddRep((v) => !v)}
          className="px-3.5 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:bg-zinc-800 disabled:text-zinc-500 text-xs font-semibold text-white whitespace-nowrap inline-flex items-center gap-1.5"
        >
          <Plus className="w-3.5 h-3.5" />
          招聘 / 编入销售
        </button>
      </div>

      {showAddRep && (
        <div className="p-4 rounded-xl bg-zinc-900/70 border border-sky-500/30 space-y-3">
          {recruitableCandidates.length > 0 && (
            <select
              value=""
              onChange={(e) => {
                const chosen = recruitableCandidates.find((c) => c.name === e.target.value);
                if (chosen) {
                  setRepName(chosen.name);
                  setRepSource(chosen.sourceType);
                  setRepPersuasion(chosen.charm);
                  setRepRel(Math.max(55, chosen.charm - 4));
                  setRepChannel(Math.max(50, chosen.charm - 8));
                }
              }}
              className="w-full px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-xs text-zinc-100"
            >
              <option value="">-- 从当前剧本人物 / 团体成员调入，或下方手动招聘 --</option>
              {recruitableCandidates.map((c) => (
                <option key={c.name} value={c.name}>
                  {c.name}（{c.detail}）
                </option>
              ))}
            </select>
          )}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
            <input
              type="text"
              value={repName}
              onChange={(e) => setRepName(e.target.value)}
              placeholder="销售姓名"
              className="px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-xs text-zinc-100"
            />
            <input
              type="text"
              value={repRole}
              onChange={(e) => setRepRole(e.target.value)}
              placeholder="岗位（如：大客户总监）"
              className="px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-xs text-zinc-100"
            />
            <label className="flex items-center justify-between px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-xs">
              <span className="text-zinc-400">周期薪资(¥)</span>
              <input
                type="number"
                min={0}
                step={500}
                value={repSalary}
                onChange={(e) => setRepSalary(Number(e.target.value) || 0)}
                className="w-20 text-right bg-transparent font-mono text-zinc-100 focus:outline-none"
              />
            </label>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {[
              { label: '沟通话术', val: repPersuasion, set: setRepPersuasion },
              { label: '客情维护', val: repRel, set: setRepRel },
              { label: '渠道开拓', val: repChannel, set: setRepChannel },
              { label: '团队统筹', val: repMgmt, set: setRepMgmt },
            ].map((item) => (
              <div key={item.label} className="space-y-1">
                <div className="flex justify-between text-[11px]">
                  <span className="text-zinc-400">{item.label}</span>
                  <span className="font-mono text-zinc-200">{item.val}</span>
                </div>
                <input
                  type="range"
                  min={35}
                  max={92}
                  value={item.val}
                  onChange={(e) => item.set(Number(e.target.value))}
                  className="w-full accent-sky-500"
                />
              </div>
            ))}
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowAddRep(false)} className="px-3 py-1.5 text-xs text-zinc-400">
              取消
            </button>
            <button
              type="button"
              onClick={() => {
                const res = addSalesRepMember(mod, {
                  name: repName,
                  roleTitle: repRole,
                  sourceType: repSource,
                  persuasion: repPersuasion,
                  relationship: repRel,
                  channelExecution: repChannel,
                  management: repMgmt,
                  monthlySalary: repSalary,
                });
                if (res.ok) {
                  onChangeModule(res.module);
                  setRepName('');
                  setShowAddRep(false);
                  notify('ok', res.message);
                } else {
                  notify('err', res.message);
                }
              }}
              className="px-4 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-xs font-semibold text-white whitespace-nowrap"
            >
              确认入职
            </button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
        {sd.salesReps.map((rep) => {
          const score = computeSalesRepScore(rep.attributes);
          const rows: Array<{ key: keyof SalesRepAttributes; label: string; color: string }> = [
            { key: 'persuasion', label: '沟通话术（转化）', color: 'bg-sky-500' },
            { key: 'relationship', label: '客情维护（复购）', color: 'bg-emerald-500' },
            { key: 'channelExecution', label: '渠道开拓（触达）', color: 'bg-amber-500' },
            { key: 'management', label: '团队统筹（协同）', color: 'bg-violet-500' },
          ];
          return (
            <div key={rep.id} className="p-4 rounded-xl bg-zinc-950/80 border border-zinc-800/90 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <h5 className="text-sm font-bold text-white">{rep.name}</h5>
                    <span className="text-[11px] text-zinc-400">{rep.roleTitle}</span>
                  </div>
                  <p className="text-[11px] font-mono text-zinc-500">
                    周期薪资 ¥{rep.monthlySalary.toLocaleString()}
                    {rep.specialty ? ` · ${rep.specialty}` : ''}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-[10px] text-zinc-500">综合销售力</p>
                  <p className="text-base font-mono font-bold text-sky-400 tabular-nums">{score}</p>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 text-xs pt-1 border-t border-zinc-800/70">
                <span className="text-zinc-400 shrink-0">主攻负责单品：</span>
                <select
                  value={rep.assignedProductId || ''}
                  onChange={(e) => onChangeModule(assignSalesRepProduct(mod, rep.id, e.target.value || undefined))}
                  className="px-2.5 py-1 rounded bg-zinc-900 border border-zinc-800 text-xs text-zinc-100 max-w-[200px]"
                >
                  <option value="">全线通用支持</option>
                  {sd.products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-2">
                {rows.map((r) => {
                  const val = rep.attributes[r.key];
                  return (
                    <div key={r.key} className="space-y-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-zinc-300">{r.label}</span>
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-zinc-100 tabular-nums">{val}/100</span>
                          <button
                            type="button"
                            disabled={curStage < 3 || val >= 100 || sd.operatingFund < 3500}
                            onClick={() => {
                              const res = trainSalesRepAttribute(mod, rep.id, r.key, 4, 3500);
                              if (res.ok) {
                                onChangeModule(res.module);
                                notify('ok', res.message);
                              } else {
                                notify('err', res.message);
                              }
                            }}
                            className="px-2 py-0.5 rounded bg-zinc-800 hover:bg-zinc-700 disabled:opacity-40 text-[10px] font-semibold text-sky-300 whitespace-nowrap"
                          >
                            培训 +4 (¥3.5k)
                          </button>
                        </div>
                      </div>
                      <div className="h-1.5 rounded-full bg-zinc-800 overflow-hidden">
                        <div className={`h-full ${r.color}`} style={{ width: `${val}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );

  const renderStrategiesTab = () => (
    <div className="space-y-5">
      <div className="space-y-2.5">
        <h4 className="text-xs font-semibold text-zinc-300">营销策略组合（按目标客群匹配度生效，可自由叠加组合）</h4>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {sd.strategies.map((st) => {
            const locked = st.unlockedFromStage !== undefined && curStage < st.unlockedFromStage;
            return (
              <div
                key={st.id}
                className={`p-4 rounded-xl border flex flex-col justify-between gap-3 ${
                  st.active
                    ? 'bg-sky-950/20 border-sky-500/50'
                    : 'bg-zinc-950/80 border-zinc-800/90'
                }`}
              >
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-white">{st.name}</span>
                    <span className="text-xs font-mono text-amber-400">
                      预算 ¥{st.budgetPerPeriod.toLocaleString()}/期
                    </span>
                  </div>
                  <p className="text-[11px] text-zinc-400 leading-relaxed">{st.description}</p>
                  <p className="text-[11px] font-mono text-zinc-400 pt-1">
                    曝光 ×{st.reachMultiplier} · 转化 +{st.conversionBonusPct}%
                    {st.priceDiscountPct > 0 ? ` · 让利 -${st.priceDiscountPct}%` : ''} · 品牌{' '}
                    {st.brandDelta >= 0 ? `+${st.brandDelta}` : st.brandDelta}
                  </p>
                  <p className="text-[10px] text-zinc-500">主攻客群：{st.targetSegments.join(' / ')}</p>
                </div>
                <div className="flex items-center justify-between pt-2 border-t border-zinc-800/70">
                  <span className={`text-[11px] font-semibold ${st.active ? 'text-sky-400' : 'text-zinc-500'}`}>
                    {st.active ? '投放执行中' : '未启用'}
                  </span>
                  {locked ? (
                    <span className="text-[11px] text-zinc-500 inline-flex items-center gap-1">
                      <Lock className="w-3 h-3" />
                      阶段{st.unlockedFromStage}解锁
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        const res = toggleMarketingStrategy(mod, st.id);
                        if (res.ok) {
                          onChangeModule(res.module);
                          notify('ok', res.message);
                        } else {
                          notify('err', res.message);
                        }
                      }}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap ${
                        st.active
                          ? 'bg-zinc-800 hover:bg-zinc-700 text-zinc-200'
                          : 'bg-sky-600 hover:bg-sky-500 text-white'
                      }`}
                    >
                      {st.active ? '暂停策略' : '启用投放'}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Channels */}
      <div className="space-y-2.5">
        <h4 className="text-xs font-semibold text-zinc-300">销售渠道矩阵（决定各价格带客群的最大曝光触达容量）</h4>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {sd.channels.map((ch) => (
            <div
              key={ch.id}
              className={`p-3.5 rounded-xl border flex flex-col justify-between gap-2.5 ${
                ch.unlocked ? 'bg-emerald-950/15 border-emerald-700/40' : 'bg-zinc-950/80 border-zinc-800/90'
              }`}
            >
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-zinc-100">{ch.name}</span>
                  <span className="text-[11px] text-sky-400">{ch.segment}</span>
                </div>
                <p className="text-[11px] text-zinc-400">{ch.description}</p>
                <p className="text-[11px] font-mono text-zinc-500">
                  单期触达容量 {ch.reachCapacity} 人 · 渠道抽佣 {Math.round(ch.commissionRate * 100)}%
                </p>
              </div>
              <div className="flex items-center justify-between pt-2 border-t border-zinc-800/70">
                {ch.unlocked ? (
                  <span className="text-[11px] font-semibold text-emerald-400 inline-flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    渠道运营中
                  </span>
                ) : (
                  <button
                    type="button"
                    disabled={
                      (ch.unlockedFromStage !== undefined && curStage < ch.unlockedFromStage) ||
                      sd.operatingFund < ch.unlockCost
                    }
                    onClick={() => {
                      const res = unlockSalesChannel(mod, ch.id);
                      if (res.ok) {
                        onChangeModule(res.module);
                        notify('ok', res.message);
                      } else {
                        notify('err', res.message);
                      }
                    }}
                    className="px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 disabled:opacity-40 text-xs font-semibold text-zinc-100 whitespace-nowrap"
                  >
                    开拓渠道 (¥{ch.unlockCost.toLocaleString()})
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );

  const renderCatalogTab = () => (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="text-xs font-semibold text-zinc-300">商品进销存与定价管理 ({sd.products.length})</span>
          <button
            type="button"
            onClick={() => handleFundTransfer(30000)}
            className="px-2.5 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-[11px] font-semibold text-amber-300 whitespace-nowrap inline-flex items-center gap-1"
          >
            <Coins className="w-3 h-3" />
            {isSandbox ? '沙盘注资 +¥30,000' : '从主角资金划拨 ¥30,000'}
          </button>
        </div>
        <button
          type="button"
          onClick={() => setShowAddProd((v) => !v)}
          className="px-3.5 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-xs font-semibold text-white whitespace-nowrap inline-flex items-center gap-1.5"
        >
          <Plus className="w-3.5 h-3.5" />
          上架新商品
        </button>
      </div>

      {/* Cross-module link: import finished drugs from Research Module if present */}
      {researchCompletedDrugs.length > 0 && (
        <div className="p-3.5 rounded-xl bg-emerald-950/20 border border-emerald-500/30 space-y-2">
          <p className="text-xs font-semibold text-emerald-300">
            检测到「药物与生物科研中心」已有 {researchCompletedDrugs.length} 款成品药研发完成，可一键导入上市销售：
          </p>
          <div className="flex flex-wrap gap-2">
            {researchCompletedDrugs.map((drug) => (
              <button
                key={drug.id}
                type="button"
                onClick={() => {
                  const price = Math.max(280, Math.round((drug.marketValuePerTurn || 10000) / 25));
                  const res = addSalesProduct(mod, {
                    name: drug.title,
                    category: '自研生物成品药',
                    segment: drug.tier >= 4 ? '高端私域' : '中端品质',
                    unitPrice: price,
                    unitCost: Math.round(price * 0.28),
                    stock: 80,
                    sourceNote: `联动科研模块成果（${drug.code}）`,
                  });
                  if (res.ok) {
                    onChangeModule(res.module);
                    notify('ok', res.message);
                  }
                }}
                className="px-3 py-1.5 rounded-lg bg-emerald-600/25 hover:bg-emerald-600/35 border border-emerald-500/40 text-xs text-emerald-200 whitespace-nowrap"
              >
                导入上架「{drug.title}」
              </button>
            ))}
          </div>
        </div>
      )}

      {showAddProd && (
        <div className="p-4 rounded-xl bg-zinc-900/70 border border-sky-500/30 space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
            <input
              type="text"
              value={prodName}
              onChange={(e) => setProdName(e.target.value)}
              placeholder="商品名称"
              className="px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-xs text-zinc-100"
            />
            <input
              type="text"
              value={prodCategory}
              onChange={(e) => setProdCategory(e.target.value)}
              placeholder="品类"
              className="px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-xs text-zinc-100"
            />
            <select
              value={prodSegment}
              onChange={(e) => setProdSegment(e.target.value as SalesSegment)}
              className="px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-xs text-zinc-100"
            >
              {SEGMENTS.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-3 gap-2.5">
            <label className="flex items-center justify-between px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-xs">
              <span className="text-zinc-400">售价(¥)</span>
              <input
                type="number"
                value={prodPrice}
                onChange={(e) => setProdPrice(Number(e.target.value) || 0)}
                className="w-16 text-right bg-transparent font-mono text-zinc-100"
              />
            </label>
            <label className="flex items-center justify-between px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-xs">
              <span className="text-zinc-400">单件成本(¥)</span>
              <input
                type="number"
                value={prodCost}
                onChange={(e) => setProdCost(Number(e.target.value) || 0)}
                className="w-16 text-right bg-transparent font-mono text-zinc-100"
              />
            </label>
            <label className="flex items-center justify-between px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-xs">
              <span className="text-zinc-400">初始库存</span>
              <input
                type="number"
                value={prodStock}
                onChange={(e) => setProdStock(Number(e.target.value) || 0)}
                className="w-16 text-right bg-transparent font-mono text-zinc-100"
              />
            </label>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowAddProd(false)} className="px-3 py-1.5 text-xs text-zinc-400">
              取消
            </button>
            <button
              type="button"
              onClick={() => {
                const res = addSalesProduct(mod, {
                  name: prodName,
                  category: prodCategory,
                  segment: prodSegment,
                  unitPrice: prodPrice,
                  unitCost: prodCost,
                  stock: prodStock,
                });
                if (res.ok) {
                  onChangeModule(res.module);
                  setProdName('');
                  setShowAddProd(false);
                  notify('ok', res.message);
                } else {
                  notify('err', res.message);
                }
              }}
              className="px-4 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-xs font-semibold text-white"
            >
              确认上架
            </button>
          </div>
        </div>
      )}

      <div className="space-y-2.5">
        {sd.products.map((prod) => {
          const marginPct = prod.unitPrice > 0 ? Math.round(((prod.unitPrice - prod.unitCost) / prod.unitPrice) * 100) : 0;
          return (
            <div
              key={prod.id}
              className="p-4 rounded-xl bg-zinc-950/80 border border-zinc-800/90 flex flex-wrap items-center justify-between gap-3"
            >
              <div className="space-y-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap text-xs">
                  <span className="font-bold text-white">{prod.name}</span>
                  <span className="text-zinc-500">{prod.category}</span>
                  <span className="text-zinc-600">·</span>
                  <span className="text-sky-400">{prod.segment}</span>
                </div>
                <p className="text-[11px] font-mono tabular-nums text-zinc-400">
                  售价 ¥{prod.unitPrice} · 成本 ¥{prod.unitCost} · 毛利率 {marginPct}% · 当前库存{' '}
                  <span className={prod.stock < 40 ? 'text-amber-400 font-bold' : 'text-zinc-100 font-bold'}>
                    {prod.stock} 件
                  </span>
                </p>
                {prod.sourceNote && <p className="text-[11px] text-zinc-500">{prod.sourceNote}</p>}
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    const res = updateSalesProductPrice(mod, prod.id, prod.unitPrice - 20);
                    if (res.ok) onChangeModule(res.module);
                  }}
                  className="px-2 py-1 rounded bg-zinc-900 border border-zinc-800 hover:border-zinc-700 text-[11px] font-mono text-zinc-300"
                >
                  降价 ¥20
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const res = updateSalesProductPrice(mod, prod.id, prod.unitPrice + 20);
                    if (res.ok) onChangeModule(res.module);
                  }}
                  className="px-2 py-1 rounded bg-zinc-900 border border-zinc-800 hover:border-zinc-700 text-[11px] font-mono text-zinc-300"
                >
                  提价 ¥20
                </button>
                <button
                  type="button"
                  disabled={curStage < 2}
                  onClick={() => {
                    const res = restockSalesProduct(mod, prod.id, 100);
                    if (res.ok) {
                      onChangeModule(res.module);
                      notify('ok', res.message);
                    } else {
                      notify('err', res.message);
                    }
                  }}
                  className="px-3 py-1 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:bg-zinc-800 disabled:text-zinc-500 text-xs font-semibold text-white whitespace-nowrap"
                >
                  补货 +100 (¥{(prod.unitCost * 100).toLocaleString()})
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );

  return (
    <div className="space-y-4">
      {/* Top KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
        <div className="p-3 rounded-xl bg-zinc-950/80 border border-zinc-800/90">
          <p className="text-[11px] text-zinc-500">商业运营阶段</p>
          <p className="text-sm font-mono font-bold tabular-nums text-sky-400 mt-0.5">阶段 {curStage} / 4</p>
        </div>
        <div className="p-3 rounded-xl bg-zinc-950/80 border border-zinc-800/90">
          <p className="text-[11px] text-zinc-500">运营周转资金</p>
          <p className="text-sm font-mono font-bold tabular-nums text-white mt-0.5">
            ¥{sd.operatingFund.toLocaleString()}
          </p>
        </div>
        <div className="p-3 rounded-xl bg-zinc-950/80 border border-zinc-800/90">
          <p className="text-[11px] text-zinc-500">品牌认知指数</p>
          <p className="text-sm font-mono font-bold tabular-nums text-emerald-400 mt-0.5">{sd.brandIndex} / 100</p>
        </div>
        <div className="p-3 rounded-xl bg-zinc-950/80 border border-zinc-800/90">
          <p className="text-[11px] text-zinc-500">沉淀复购客池</p>
          <p className="text-sm font-mono font-bold tabular-nums text-amber-400 mt-0.5">
            {sd.repeatCustomerPool.toLocaleString()} 人
          </p>
        </div>
        <div className="p-3 rounded-xl bg-zinc-950/80 border border-zinc-800/90 col-span-2 sm:col-span-1">
          <p className="text-[11px] text-zinc-500">累计商业营收</p>
          <p className="text-sm font-mono font-bold tabular-nums text-zinc-100 mt-0.5">
            ¥{sd.cumulativeRevenue.toLocaleString()}
          </p>
        </div>
      </div>

      {/* Sandbox Controls */}
      {isSandbox && (
        <div className="p-3.5 rounded-xl bg-zinc-900/80 border border-sky-500/30 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-sky-400 inline-flex items-center gap-1.5">
              <Sliders className="w-3.5 h-3.5" />
              沙盘模拟调试栏（切换销售权能阶段，实时对比人员能力与营销策略对净利的影响）
            </span>
            <div className="flex items-center gap-1.5">
              {([0, 1, 2, 3, 4] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => onChangeModule(setSalesModuleStage(mod, st))}
                  className={`px-2 py-1 rounded text-[11px] font-mono font-bold ${
                    curStage === st
                      ? 'bg-sky-600 text-white'
                      : 'bg-zinc-950 border border-zinc-800 text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  S{st}
                </button>
              ))}
            </div>
          </div>
          <p className="text-[11px] text-zinc-500">{SALES_STAGE_LABELS[curStage]}</p>
        </div>
      )}

      {/* Sub-tabs */}
      <div className="flex items-center gap-1 border-b border-zinc-800 overflow-x-auto pb-0.5">
        {(
          [
            { id: 'dashboard', label: '销售漏斗与结算', icon: BarChart3 },
            { id: 'team', label: '销售团队与培训', icon: Users },
            { id: 'strategies', label: '营销策略与渠道', icon: Megaphone },
            { id: 'catalog', label: '商品定价与进销存', icon: Package },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = subTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setSubTab(tab.id);
                setFeedback(null);
              }}
              className={`px-3.5 py-2 text-xs font-semibold whitespace-nowrap inline-flex items-center gap-1.5 border-b-2 transition-colors ${
                active ? 'border-sky-400 text-white' : 'border-transparent text-zinc-500 hover:text-zinc-300'
              }`}
            >
              <Icon className={`w-3.5 h-3.5 ${active ? 'text-sky-400' : 'text-zinc-500'}`} />
              {tab.label}
            </button>
          );
        })}
      </div>

      {feedback && (
        <div
          className={`px-3.5 py-2 rounded-lg text-xs border flex items-center justify-between gap-2 ${
            feedback.type === 'ok'
              ? 'bg-emerald-950/35 border-emerald-500/40 text-emerald-300'
              : 'bg-rose-950/35 border-rose-500/40 text-rose-300'
          }`}
        >
          <span>{feedback.text}</span>
          <button type="button" onClick={() => setFeedback(null)} className="text-[11px] opacity-70 hover:opacity-100">
            关闭
          </button>
        </div>
      )}

      <div>
        {subTab === 'dashboard' && renderDashboardTab()}
        {subTab === 'team' && renderTeamTab()}
        {subTab === 'strategies' && renderStrategiesTab()}
        {subTab === 'catalog' && renderCatalogTab()}
      </div>
    </div>
  );
};
