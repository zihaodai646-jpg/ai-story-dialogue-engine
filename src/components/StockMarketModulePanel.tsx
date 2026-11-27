import React, { useMemo, useState } from 'react';
import {
  TrendingUp,
  TrendingDown,
  Activity,
  Briefcase,
  Newspaper,
  Plus,
  RefreshCw,
  Sliders,
  Eye,
  Zap,
  Lock,
  Coins,
  Play,
} from 'lucide-react';
import {
  GameState,
  ListedCompany,
  ModuleActionSideEffects,
  StockSector,
  WorldAuxiliaryModule,
} from '../types';
import {
  PRESET_COMPANY_SHOCKS,
  STOCK_STAGE_LABELS,
  addListedCompany,
  advanceStockMarketSession,
  applyCompanyRealtimeUpdate,
  computePortfolioSummary,
  executeStockOrder,
  materializeCompanyInsiderEvent,
  setStockModuleStage,
  syncStockModuleSummary,
  unlockCompanyInsiderHint,
} from '../lib/stockMarketModule';

export interface StockMarketModulePanelProps {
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

type StockSubTab = 'market' | 'portfolio' | 'events' | 'listing';

const SECTORS: StockSector[] = [
  '科技与算力',
  '生物医药',
  '消费与零售',
  '新能源与制造',
  '金融与地产',
  '文娱与传媒',
];

const Sparkline: React.FC<{ data: number[]; positive: boolean }> = ({ data, positive }) => {
  const pts = data.length >= 2 ? data : [10, 10];
  const min = Math.min(...pts);
  const max = Math.max(...pts);
  const span = Math.max(0.01, max - min);
  const coords = pts
    .map((v, i) => {
      const x = (i / (pts.length - 1)) * 100;
      const y = 26 - ((v - min) / span) * 22;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
  return (
    <svg viewBox="0 0 100 30" className="w-24 h-7 shrink-0" aria-hidden="true">
      <polyline
        fill="none"
        stroke={positive ? '#10b981' : '#f43f5e'}
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={coords}
      />
    </svg>
  );
};

export const StockMarketModulePanel: React.FC<StockMarketModulePanelProps> = ({
  module: mod,
  gameState,
  isSandbox = false,
  onChangeModule,
  onTriggerAction,
}) => {
  const sd = mod.stockData;
  const [subTab, setSubTab] = useState<StockSubTab>('market');
  const [selectedCompanyId, setSelectedCompanyId] = useState<string>(sd?.companies[0]?.id || '');
  const [orderSide, setOrderSide] = useState<'buy' | 'sell'>('buy');
  const [orderShares, setOrderShares] = useState<number>(200);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Custom real-time company event form
  const [customHeadline, setCustomHeadline] = useState('');
  const [customImpactPct, setCustomImpactPct] = useState<number>(7);
  const [customFundDelta, setCustomFundDelta] = useState<number>(6);
  const [customStatusNote, setCustomStatusNote] = useState('');

  // Add new listed company form
  const [newTicker, setNewTicker] = useState('');
  const [newCompName, setNewCompName] = useState('');
  const [newSector, setNewSector] = useState<StockSector>('生物医药');
  const [newPrice, setNewPrice] = useState<number>(28);
  const [newCap, setNewCap] = useState<number>(120);
  const [newFund, setNewFund] = useState<number>(68);
  const [newDesc, setNewDesc] = useState('');
  const [newInsider, setNewInsider] = useState('');

  const portfolio = useMemo(
    () => (sd ? computePortfolioSummary(sd) : { marketValue: 0, costBasis: 0, unrealizedPnl: 0, unrealizedPnlPct: 0, totalEquity: 0 }),
    [sd]
  );

  if (!sd) {
    return (
      <div className="p-6 rounded-xl border border-zinc-800 bg-zinc-950 text-xs text-zinc-400">
        当前模块缺少股市行情数据。
      </div>
    );
  }

  const curStage = mod.status === 'locked' ? 0 : mod.currentStage;
  const selectedComp: ListedCompany =
    sd.companies.find((c) => c.id === selectedCompanyId) || sd.companies[0];
  const selectedHolding = sd.holdings.find((h) => h.companyId === selectedComp?.id);
  const protagonistMoney = Number(gameState?.Money ?? gameState?.Protagonist?.Money ?? 0);

  const notify = (type: 'ok' | 'err', text: string) => setFeedback({ type, text });

  const handleCashTransfer = (direction: 'deposit' | 'withdraw', amount: number) => {
    if (isSandbox) {
      const next = structuredClone(mod);
      if (direction === 'deposit') {
        next.stockData!.cashBalance += amount;
        next.lastChangeNote = `沙盘向证券账户注资 +¥${amount.toLocaleString()}`;
      } else {
        const take = Math.min(next.stockData!.cashBalance, amount);
        next.stockData!.cashBalance -= take;
        next.lastChangeNote = `沙盘从证券账户转出 ¥${take.toLocaleString()}`;
      }
      onChangeModule(syncStockModuleSummary(next));
      notify('ok', next.lastChangeNote!);
      return;
    }
    if (curStage < 2) {
      notify('err', '需解锁至阶段 2 后方可银证转账');
      return;
    }
    if (direction === 'deposit') {
      if (protagonistMoney < amount) {
        notify('err', `主角个人资金不足 ¥${amount.toLocaleString()}`);
        return;
      }
      const next = structuredClone(mod);
      next.stockData!.cashBalance += amount;
      next.lastChangeNote = `转入证券账户 ¥${amount.toLocaleString()}`;
      onChangeModule(syncStockModuleSummary(next), undefined, { moneyDelta: -amount });
      notify('ok', next.lastChangeNote);
    } else {
      if (sd.cashBalance < amount) {
        notify('err', `证券可用现金不足 ¥${amount.toLocaleString()}`);
        return;
      }
      const next = structuredClone(mod);
      next.stockData!.cashBalance -= amount;
      next.lastChangeNote = `从证券账户提现 ¥${amount.toLocaleString()} 至主角资金`;
      onChangeModule(syncStockModuleSummary(next), undefined, { moneyDelta: amount });
      notify('ok', next.lastChangeNote);
    }
  };

  const renderMarketTab = () => {
    const chgPct =
      selectedComp.prevClose > 0
        ? ((selectedComp.price - selectedComp.prevClose) / selectedComp.prevClose) * 100
        : 0;
    const estAmount = Math.round(selectedComp.price * Math.max(0, orderShares) * 100) / 100;
    const estFee = Math.max(5, Math.round(estAmount * sd.feeRate * 100) / 100);

    return (
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        {/* Left: Listed Companies Board */}
        <div className="xl:col-span-7 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-zinc-300">
              游戏内挂牌上市公司 ({sd.companies.length}) · 第 {sd.sessionCount} 交易时段 · 大盘情绪{' '}
              <span className={`font-mono ${sd.marketMood >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                {sd.marketMood >= 0 ? `+${sd.marketMood}` : sd.marketMood}
              </span>
            </span>
            <button
              type="button"
              onClick={() => {
                const res = advanceStockMarketSession(mod, Date.now() % 17);
                onChangeModule(res.module);
                notify('ok', res.message);
              }}
              className="px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs font-semibold text-amber-300 whitespace-nowrap inline-flex items-center gap-1.5"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              推进一交易时段
            </button>
          </div>

          <div className="border border-zinc-800/90 rounded-xl overflow-hidden divide-y divide-zinc-800/80 bg-zinc-950/75">
            {sd.companies.map((comp) => {
              const pct = comp.prevClose > 0 ? ((comp.price - comp.prevClose) / comp.prevClose) * 100 : 0;
              const up = pct >= 0;
              const holding = sd.holdings.find((h) => h.companyId === comp.id);
              const selected = comp.id === selectedComp.id;
              return (
                <button
                  key={comp.id}
                  type="button"
                  onClick={() => setSelectedCompanyId(comp.id)}
                  className={`w-full px-4 py-3 text-left flex items-center justify-between gap-3 transition-colors ${
                    selected ? 'bg-zinc-900/95' : 'hover:bg-zinc-900/50'
                  }`}
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-2 text-xs">
                      <span className="font-bold text-white truncate">{comp.name}</span>
                      <span className="font-mono text-zinc-500">{comp.ticker}</span>
                      <span className="text-zinc-600">·</span>
                      <span className="text-zinc-400">{comp.sector}</span>
                      {holding && holding.shares > 0 && (
                        <>
                          <span className="text-zinc-600">·</span>
                          <span className="font-mono text-amber-400">持 {holding.shares} 股</span>
                        </>
                      )}
                    </div>
                    <p className="text-[11px] text-zinc-500 truncate">{comp.realtimeStatus}</p>
                  </div>
                  <div className="flex items-center gap-4 shrink-0">
                    <Sparkline data={comp.priceHistory} positive={up} />
                    <div className="text-right w-24">
                      <p className="text-sm font-mono font-bold tabular-nums text-white">
                        ¥{comp.price.toFixed(2)}
                      </p>
                      <p className={`text-[11px] font-mono tabular-nums ${up ? 'text-emerald-400' : 'text-rose-400'}`}>
                        {up ? '涨 +' : '跌 '}
                        {pct.toFixed(2)}%
                      </p>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right: Company Detail, Insider Intel & Order Ticket */}
        <div className="xl:col-span-5 p-4 rounded-xl bg-zinc-900/60 border border-zinc-800 space-y-4 h-fit">
          <div className="space-y-1.5 border-b border-zinc-800/80 pb-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h4 className="text-base font-bold text-white">{selectedComp.name}</h4>
                <span className="text-xs font-mono text-zinc-400">{selectedComp.ticker}</span>
              </div>
              <span className={`text-sm font-mono font-bold tabular-nums ${chgPct >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                ¥{selectedComp.price.toFixed(2)} ({chgPct >= 0 ? '+' : ''}
                {chgPct.toFixed(2)}%)
              </span>
            </div>
            <p className="text-xs text-zinc-400 leading-relaxed">{selectedComp.description}</p>
            <div className="flex flex-wrap items-center gap-3 text-[11px] text-zinc-400 font-mono tabular-nums pt-1">
              <span>总市值 {selectedComp.marketCapYi} 亿</span>
              <span>·</span>
              <span>基本面 {selectedComp.fundamentals}/100</span>
              <span>·</span>
              <span>情绪 {selectedComp.sentiment >= 0 ? `+${selectedComp.sentiment}` : selectedComp.sentiment}</span>
            </div>
            <p className="text-[11px] text-zinc-300 pt-1">实时经营：{selectedComp.realtimeStatus}</p>
            {selectedComp.latestHeadline && (
              <p className="text-[11px] text-amber-300/90">最新动态：{selectedComp.latestHeadline}</p>
            )}
          </div>

          {/* Insider Info Asymmetry */}
          <div className="p-3 rounded-lg bg-zinc-950/80 border border-zinc-800 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-zinc-200 inline-flex items-center gap-1.5">
                <Eye className="w-3.5 h-3.5 text-amber-400" />
                未公开信息差 / 内幕研报
              </span>
              {selectedComp.insiderHint && !selectedComp.insiderUnlocked && (
                <button
                  type="button"
                  disabled={curStage < 3}
                  onClick={() => {
                    const res = unlockCompanyInsiderHint(mod, selectedComp.id);
                    if (res.ok) {
                      onChangeModule(res.module);
                      notify('ok', res.message);
                    } else {
                      notify('err', res.message);
                    }
                  }}
                  className="px-2.5 py-1 rounded bg-zinc-800 hover:bg-zinc-700 disabled:opacity-40 text-[11px] text-amber-300 whitespace-nowrap"
                >
                  {curStage < 3 ? '阶段3解锁调阅' : '调阅信息差'}
                </button>
              )}
            </div>
            {!selectedComp.insiderHint ? (
              <p className="text-[11px] text-zinc-500">该公司近期重大消息已充分兑现，暂无新的未公开信息差。</p>
            ) : selectedComp.insiderUnlocked ? (
              <div className="space-y-2">
                <p className="text-xs text-amber-200 leading-relaxed">{selectedComp.insiderHint}</p>
                <div className="flex items-center justify-between gap-2 pt-1">
                  <span className="text-[11px] font-mono text-zinc-400">
                    预计兑现冲击：{(selectedComp.insiderHintImpactPct || 0) >= 0 ? '利好 +' : '利空 '}
                    {selectedComp.insiderHintImpactPct || 0}%
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const res = materializeCompanyInsiderEvent(mod, selectedComp.id, gameState?.Day || 1);
                      if (res.ok) {
                        onChangeModule(res.module);
                        notify('ok', res.message);
                      } else {
                        notify('err', res.message);
                      }
                    }}
                    className="px-2.5 py-1 rounded bg-amber-600/20 hover:bg-amber-600/30 border border-amber-500/40 text-[11px] font-semibold text-amber-300 whitespace-nowrap"
                  >
                    触发该消息正式公告
                  </button>
                </div>
              </div>
            ) : (
              <p className="text-[11px] text-zinc-500">
                侦测到该公司存在尚未公开的经营异动线索。解锁阶段 3 权限后可提前破译以低买高卖。
              </p>
            )}
          </div>

          {/* Buy / Sell Order Ticket */}
          <div className="space-y-3 pt-1">
            <div className="flex items-center justify-between">
              <div className="flex bg-zinc-950 p-1 rounded-lg border border-zinc-800">
                <button
                  type="button"
                  onClick={() => setOrderSide('buy')}
                  className={`px-3 py-1 rounded text-xs font-semibold whitespace-nowrap ${
                    orderSide === 'buy' ? 'bg-emerald-600 text-white' : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  买入建仓
                </button>
                <button
                  type="button"
                  onClick={() => setOrderSide('sell')}
                  className={`px-3 py-1 rounded text-xs font-semibold whitespace-nowrap ${
                    orderSide === 'sell' ? 'bg-rose-600 text-white' : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  卖出平仓
                </button>
              </div>
              <span className="text-[11px] font-mono tabular-nums text-zinc-400">
                当前持仓 {selectedHolding?.shares || 0} 股
              </span>
            </div>

            <div className="flex items-center gap-2">
              <input
                type="number"
                min={100}
                step={100}
                value={orderShares}
                onChange={(e) => setOrderShares(Math.max(0, Number(e.target.value) || 0))}
                className="flex-1 px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-xs font-mono text-white"
              />
              {[100, 500, 1000].map((qty) => (
                <button
                  key={qty}
                  type="button"
                  onClick={() => setOrderShares(qty)}
                  className="px-2.5 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-[11px] font-mono text-zinc-200 whitespace-nowrap"
                >
                  {qty}股
                </button>
              ))}
            </div>

            <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-zinc-400">
              <span>预计成交额 ¥{estAmount.toLocaleString()}</span>
              <span>手续费 ¥{estFee.toFixed(2)}</span>
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                disabled={curStage < 2 || orderShares <= 0}
                onClick={() => {
                  const res = executeStockOrder(mod, {
                    companyId: selectedComp.id,
                    side: orderSide,
                    shares: orderShares,
                    currentDay: gameState?.Day || 1,
                  });
                  if (res.ok) {
                    onChangeModule(res.module);
                    notify('ok', res.message);
                  } else {
                    notify('err', res.message);
                  }
                }}
                className={`flex-1 py-2.5 px-4 rounded-lg text-xs font-bold text-white whitespace-nowrap transition-colors disabled:bg-zinc-800 disabled:text-zinc-500 ${
                  orderSide === 'buy' ? 'bg-emerald-600 hover:bg-emerald-500' : 'bg-rose-600 hover:bg-rose-500'
                }`}
              >
                {curStage < 2
                  ? '阶段2解锁实盘交易'
                  : orderSide === 'buy'
                    ? `确认买入 ${orderShares} 股`
                    : `确认卖出 ${orderShares} 股`}
              </button>
              {onTriggerAction && (
                <button
                  type="button"
                  onClick={() =>
                    onTriggerAction(
                      `我密切关注上市公司「${selectedComp.name}（${selectedComp.ticker}，现价 ¥${selectedComp.price.toFixed(2)}）」的实时动向，试图打探其最新经营情况并寻找商业/股价套利机会。`,
                      `【股市调研】${selectedComp.name}`
                    )
                  }
                  className="px-3 py-2.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs font-semibold text-zinc-100 whitespace-nowrap inline-flex items-center gap-1"
                >
                  <Play className="w-3 h-3 text-amber-400" />
                  剧情打探
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  };

  const renderPortfolioTab = () => (
    <div className="space-y-4">
      <div className="p-4 rounded-xl bg-zinc-900/60 border border-zinc-800 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <p className="text-xs font-semibold text-zinc-300 inline-flex items-center gap-1.5">
            <Coins className="w-4 h-4 text-amber-400" />
            银证资金划转
          </p>
          <p className="text-xs text-zinc-400 font-mono tabular-nums">
            证券可用现金 ¥{sd.cashBalance.toLocaleString()}
            {!isSandbox ? ` · 主角资金 ¥${protagonistMoney.toLocaleString()}` : ' · 沙盘测试账户'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={!isSandbox && (curStage < 2 || protagonistMoney < 20000)}
            onClick={() => handleCashTransfer('deposit', 20000)}
            className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 disabled:bg-zinc-800 disabled:text-zinc-500 text-xs font-semibold text-white whitespace-nowrap"
          >
            转入 ¥20,000
          </button>
          <button
            type="button"
            disabled={!isSandbox && (curStage < 2 || protagonistMoney < 50000)}
            onClick={() => handleCashTransfer('deposit', 50000)}
            className="px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 disabled:opacity-40 text-xs font-semibold text-amber-300 whitespace-nowrap"
          >
            转入 ¥50,000
          </button>
          <button
            type="button"
            disabled={sd.cashBalance < 20000}
            onClick={() => handleCashTransfer('withdraw', 20000)}
            className="px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 disabled:opacity-40 text-xs font-semibold text-zinc-200 whitespace-nowrap"
          >
            提现 ¥20,000
          </button>
        </div>
      </div>

      <div className="space-y-2">
        <h4 className="text-xs font-semibold text-zinc-300">当前持仓明细 ({sd.holdings.length})</h4>
        {sd.holdings.length === 0 ? (
          <div className="p-6 rounded-xl border border-dashed border-zinc-800 text-center text-xs text-zinc-500">
            暂无持仓股票，可前往「实时盘面」选购挂牌上市公司。
          </div>
        ) : (
          <div className="border border-zinc-800 rounded-xl divide-y divide-zinc-800/80 bg-zinc-950/75">
            {sd.holdings.map((h) => {
              const comp = sd.companies.find((c) => c.id === h.companyId);
              if (!comp) return null;
              const mv = comp.price * h.shares;
              const pnl = mv - h.avgCost * h.shares;
              const pnlPct = h.avgCost > 0 ? ((comp.price - h.avgCost) / h.avgCost) * 100 : 0;
              return (
                <div key={h.companyId} className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div>
                    <p className="font-bold text-white">
                      {comp.name} <span className="font-mono text-zinc-500">{comp.ticker}</span>
                    </p>
                    <p className="text-[11px] font-mono tabular-nums text-zinc-400">
                      持仓 {h.shares} 股 · 均价 ¥{h.avgCost.toFixed(2)} · 现价 ¥{comp.price.toFixed(2)}
                    </p>
                  </div>
                  <div className="flex items-center gap-4">
                    <div className="text-right font-mono tabular-nums">
                      <p className="font-bold text-zinc-100">市值 ¥{Math.round(mv).toLocaleString()}</p>
                      <p className={`text-[11px] ${pnl >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                        {pnl >= 0 ? '浮盈 +' : '浮亏 '}¥{Math.round(pnl).toLocaleString()} ({pnlPct >= 0 ? '+' : ''}
                        {pnlPct.toFixed(2)}%)
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedCompanyId(comp.id);
                        setOrderSide('sell');
                        setOrderShares(h.shares);
                        setSubTab('market');
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-[11px] text-zinc-200 whitespace-nowrap"
                    >
                      去卖出
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {sd.tradeHistory.length > 0 && (
        <div className="space-y-2">
          <h4 className="text-xs font-semibold text-zinc-300">最近成交记录 ({sd.tradeHistory.length})</h4>
          <div className="border border-zinc-800 rounded-xl divide-y divide-zinc-800/80 bg-zinc-950/60 max-h-52 overflow-y-auto">
            {sd.tradeHistory.slice(0, 12).map((tr) => (
              <div key={tr.id} className="px-4 py-2 flex items-center justify-between gap-2 text-[11px] font-mono tabular-nums">
                <div className="flex items-center gap-2 min-w-0">
                  <span className={tr.side === 'buy' ? 'text-emerald-400 font-bold' : 'text-rose-400 font-bold'}>
                    {tr.side === 'buy' ? '买入' : '卖出'}
                  </span>
                  <span className="text-zinc-200 truncate">{tr.companyName}</span>
                  <span className="text-zinc-500">
                    {tr.shares}股 @ ¥{tr.price.toFixed(2)}
                  </span>
                </div>
                <span className="text-zinc-400 shrink-0">
                  总额 ¥{Math.round(tr.totalAmount).toLocaleString()}
                  {tr.realizedPnl !== undefined
                    ? ` · 盈亏 ${tr.realizedPnl >= 0 ? '+' : ''}¥${Math.round(tr.realizedPnl).toLocaleString()}`
                    : ''}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );

  const renderEventsTab = () => (
    <div className="space-y-4">
      <div className="p-4 rounded-xl bg-zinc-900/60 border border-zinc-800 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-sm font-bold text-white">同步公司实时经营动态（立即驱动股价重定价）</h4>
            <p className="text-xs text-zinc-400 mt-0.5">
              当剧情中某家上市公司发生新药获批、业绩暴增、监管问询或合作签约时，可直接同步到此触发实时股价波动与基本面变更。
            </p>
          </div>
          <select
            value={selectedComp.id}
            onChange={(e) => setSelectedCompanyId(e.target.value)}
            className="px-3 py-1.5 rounded-lg bg-zinc-950 border border-zinc-800 text-xs text-zinc-100"
          >
            {sd.companies.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} ({c.ticker}) · ¥{c.price.toFixed(2)}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
          {PRESET_COMPANY_SHOCKS.map((sh) => (
            <button
              key={sh.label}
              type="button"
              onClick={() => {
                const res = applyCompanyRealtimeUpdate(mod, {
                  companyId: selectedComp.id,
                  headline: sh.headlineTemplate.replace('{name}', selectedComp.name),
                  impactPct: sh.impactPct,
                  fundamentalDelta: sh.fundamentalDelta,
                  sentimentDelta: sh.sentimentDelta,
                  realtimeStatus: sh.statusNote,
                  currentDay: gameState?.Day || 1,
                });
                if (res.ok) {
                  onChangeModule(res.module);
                  notify('ok', res.message);
                }
              }}
              className="p-3 rounded-lg bg-zinc-950 hover:bg-zinc-900 border border-zinc-800 text-left space-y-1 transition-colors"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-zinc-100">{sh.label}</span>
                <span className={`text-[11px] font-mono font-bold ${sh.impactPct >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                  {sh.impactPct >= 0 ? `+${sh.impactPct}%` : `${sh.impactPct}%`}
                </span>
              </div>
              <p className="text-[11px] text-zinc-500 line-clamp-1">{sh.statusNote}</p>
            </button>
          ))}
        </div>

        <div className="pt-3 border-t border-zinc-800/80 space-y-2.5">
          <p className="text-xs font-semibold text-zinc-300">自定义输入剧情公司动态</p>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-2.5">
            <input
              type="text"
              value={customHeadline}
              onChange={(e) => setCustomHeadline(e.target.value)}
              placeholder="例如：公司秘密拿下海外十亿大单"
              className="md:col-span-2 px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-xs text-zinc-100"
            />
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-zinc-950 border border-zinc-800">
              <span className="text-[11px] text-zinc-400 shrink-0">涨跌%</span>
              <input
                type="number"
                min={-20}
                max={20}
                value={customImpactPct}
                onChange={(e) => setCustomImpactPct(Number(e.target.value) || 0)}
                className="w-full bg-transparent text-xs font-mono text-zinc-100 focus:outline-none"
              />
            </div>
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-zinc-950 border border-zinc-800">
              <span className="text-[11px] text-zinc-400 shrink-0">基本面±</span>
              <input
                type="number"
                min={-25}
                max={25}
                value={customFundDelta}
                onChange={(e) => setCustomFundDelta(Number(e.target.value) || 0)}
                className="w-full bg-transparent text-xs font-mono text-zinc-100 focus:outline-none"
              />
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <input
              type="text"
              value={customStatusNote}
              onChange={(e) => setCustomStatusNote(e.target.value)}
              placeholder="更新后的公司实时状态描述（选填）"
              className="flex-1 px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-xs text-zinc-100"
            />
            <button
              type="button"
              disabled={!customHeadline.trim()}
              onClick={() => {
                const res = applyCompanyRealtimeUpdate(mod, {
                  companyId: selectedComp.id,
                  headline: customHeadline,
                  impactPct: customImpactPct,
                  fundamentalDelta: customFundDelta,
                  sentimentDelta: Math.round(customImpactPct * 1.5),
                  realtimeStatus: customStatusNote || undefined,
                  currentDay: gameState?.Day || 1,
                });
                if (res.ok) {
                  onChangeModule(res.module);
                  setCustomHeadline('');
                  setCustomStatusNote('');
                  notify('ok', res.message);
                }
              }}
              className="px-4 py-2 rounded-lg bg-amber-600 hover:bg-amber-500 disabled:bg-zinc-800 disabled:text-zinc-500 text-xs font-bold text-white whitespace-nowrap inline-flex items-center gap-1.5"
            >
              <Zap className="w-3.5 h-3.5" />
              立即生效并更新股价
            </button>
          </div>
        </div>
      </div>

      <div className="space-y-2">
        <h4 className="text-xs font-semibold text-zinc-300">实时快讯流水 ({sd.realtimeEvents.length})</h4>
        {sd.realtimeEvents.length === 0 ? (
          <p className="text-xs text-zinc-500">暂无已触发的实时公司事件。</p>
        ) : (
          <div className="border border-zinc-800 rounded-xl divide-y divide-zinc-800/80 bg-zinc-950/70">
            {sd.realtimeEvents.map((ev) => (
              <div key={ev.id} className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs">
                <div className="min-w-0">
                  <span className="font-semibold text-zinc-200">{ev.companyName}</span>
                  <span className="text-zinc-500 mx-1.5">·</span>
                  <span className="text-zinc-300">{ev.headline}</span>
                </div>
                <span className={`font-mono font-bold shrink-0 ${ev.impactPct >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                  {ev.impactPct >= 0 ? `+${ev.impactPct}%` : `${ev.impactPct}%`}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );

  const renderListingTab = () => (
    <div className="p-4 rounded-xl bg-zinc-900/60 border border-zinc-800 space-y-3.5">
      <div>
        <h4 className="text-sm font-bold text-white">新增游戏内挂牌上市公司</h4>
        <p className="text-xs text-zinc-400 mt-0.5">
          可按当前剧本世界观随时录入剧情企业（如主角家族企业、对手财团、科研合作方等）进入实时交易盘面。
        </p>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
        <input
          type="text"
          value={newCompName}
          onChange={(e) => setNewCompName(e.target.value)}
          placeholder="上市公司名称"
          className="px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-xs text-zinc-100"
        />
        <input
          type="text"
          value={newTicker}
          onChange={(e) => setNewTicker(e.target.value)}
          placeholder="股票代码（如 609888）"
          className="px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-xs font-mono text-zinc-100"
        />
        <select
          value={newSector}
          onChange={(e) => setNewSector(e.target.value as StockSector)}
          className="px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-xs text-zinc-100"
        >
          {SECTORS.map((sec) => (
            <option key={sec} value={sec}>
              {sec}
            </option>
          ))}
        </select>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
        <label className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-xs">
          <span className="text-zinc-400">初始股价(¥)</span>
          <input
            type="number"
            min={1}
            value={newPrice}
            onChange={(e) => setNewPrice(Number(e.target.value) || 10)}
            className="w-20 text-right bg-transparent font-mono text-zinc-100 focus:outline-none"
          />
        </label>
        <label className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-xs">
          <span className="text-zinc-400">初始市值(亿)</span>
          <input
            type="number"
            min={5}
            value={newCap}
            onChange={(e) => setNewCap(Number(e.target.value) || 50)}
            className="w-20 text-right bg-transparent font-mono text-zinc-100 focus:outline-none"
          />
        </label>
        <label className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-xs">
          <span className="text-zinc-400">基本面(0-100)</span>
          <input
            type="number"
            min={10}
            max={100}
            value={newFund}
            onChange={(e) => setNewFund(Number(e.target.value) || 65)}
            className="w-20 text-right bg-transparent font-mono text-zinc-100 focus:outline-none"
          />
        </label>
      </div>
      <input
        type="text"
        value={newDesc}
        onChange={(e) => setNewDesc(e.target.value)}
        placeholder="公司主营业务与世界观背景简介..."
        className="w-full px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-xs text-zinc-100"
      />
      <input
        type="text"
        value={newInsider}
        onChange={(e) => setNewInsider(e.target.value)}
        placeholder="预设未公开信息差线索（选填，供阶段3破译套利）"
        className="w-full px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-xs text-zinc-100"
      />
      <div className="flex justify-end">
        <button
          type="button"
          disabled={!newCompName.trim() || !newTicker.trim()}
          onClick={() => {
            const res = addListedCompany(mod, {
              ticker: newTicker,
              name: newCompName,
              sector: newSector,
              price: newPrice,
              marketCapYi: newCap,
              fundamentals: newFund,
              description: newDesc,
              insiderHint: newInsider || undefined,
            });
            if (res.ok) {
              onChangeModule(res.module);
              setNewCompName('');
              setNewTicker('');
              setNewDesc('');
              setNewInsider('');
              setSubTab('market');
              notify('ok', res.message);
            } else {
              notify('err', res.message);
            }
          }}
          className="px-4 py-2 rounded-lg bg-amber-600 hover:bg-amber-500 disabled:bg-zinc-800 disabled:text-zinc-500 text-xs font-bold text-white whitespace-nowrap inline-flex items-center gap-1.5"
        >
          <Plus className="w-3.5 h-3.5" />
          挂牌上市
        </button>
      </div>
    </div>
  );

  return (
    <div className="space-y-4">
      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
        <div className="p-3 rounded-xl bg-zinc-950/80 border border-zinc-800/90">
          <p className="text-[11px] text-zinc-500">账户权限阶段</p>
          <p className="text-sm font-mono font-bold tabular-nums text-amber-400 mt-0.5">
            阶段 {curStage} / 4
          </p>
        </div>
        <div className="p-3 rounded-xl bg-zinc-950/80 border border-zinc-800/90">
          <p className="text-[11px] text-zinc-500">证券总资产</p>
          <p className="text-sm font-mono font-bold tabular-nums text-white mt-0.5">
            ¥{Math.round(portfolio.totalEquity).toLocaleString()}
          </p>
        </div>
        <div className="p-3 rounded-xl bg-zinc-950/80 border border-zinc-800/90">
          <p className="text-[11px] text-zinc-500">可用保证金</p>
          <p className="text-sm font-mono font-bold tabular-nums text-zinc-100 mt-0.5">
            ¥{Math.round(sd.cashBalance).toLocaleString()}
          </p>
        </div>
        <div className="p-3 rounded-xl bg-zinc-950/80 border border-zinc-800/90">
          <p className="text-[11px] text-zinc-500">持仓浮动盈亏</p>
          <p
            className={`text-sm font-mono font-bold tabular-nums mt-0.5 ${
              portfolio.unrealizedPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'
            }`}
          >
            {portfolio.unrealizedPnl >= 0 ? '+' : ''}¥{Math.round(portfolio.unrealizedPnl).toLocaleString()}
          </p>
        </div>
        <div className="p-3 rounded-xl bg-zinc-950/80 border border-zinc-800/90 col-span-2 sm:col-span-1">
          <p className="text-[11px] text-zinc-500">累计实现盈亏</p>
          <p
            className={`text-sm font-mono font-bold tabular-nums mt-0.5 ${
              sd.realizedPnlTotal >= 0 ? 'text-emerald-400' : 'text-rose-400'
            }`}
          >
            {sd.realizedPnlTotal >= 0 ? '+' : ''}¥{Math.round(sd.realizedPnlTotal).toLocaleString()}
          </p>
        </div>
      </div>

      {/* Sandbox Switcher */}
      {isSandbox && (
        <div className="p-3.5 rounded-xl bg-zinc-900/80 border border-amber-500/30 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-amber-400 inline-flex items-center gap-1.5">
              <Sliders className="w-3.5 h-3.5" />
              沙盘模拟调试栏（切换权限阶段、注资测试、实时触发公司利好/暴雷）
            </span>
            <div className="flex items-center gap-1.5">
              {([0, 1, 2, 3, 4] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => onChangeModule(setStockModuleStage(mod, st))}
                  className={`px-2 py-1 rounded text-[11px] font-mono font-bold ${
                    curStage === st
                      ? 'bg-amber-600 text-white'
                      : 'bg-zinc-950 border border-zinc-800 text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  S{st}
                </button>
              ))}
            </div>
          </div>
          <p className="text-[11px] text-zinc-500">{STOCK_STAGE_LABELS[curStage]}</p>
        </div>
      )}

      {/* Sub-tabs */}
      <div className="flex items-center gap-1 border-b border-zinc-800 overflow-x-auto pb-0.5">
        {(
          [
            { id: 'market', label: '实时盘面与交易', icon: TrendingUp },
            { id: 'portfolio', label: '持仓与资金划转', icon: Briefcase },
            { id: 'events', label: '公司实时动态冲击', icon: Newspaper },
            { id: 'listing', label: '录入挂牌公司', icon: Plus },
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
                active ? 'border-amber-400 text-white' : 'border-transparent text-zinc-500 hover:text-zinc-300'
              }`}
            >
              <Icon className={`w-3.5 h-3.5 ${active ? 'text-amber-400' : 'text-zinc-500'}`} />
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
        {subTab === 'market' && renderMarketTab()}
        {subTab === 'portfolio' && renderPortfolioTab()}
        {subTab === 'events' && renderEventsTab()}
        {subTab === 'listing' && renderListingTab()}
      </div>
    </div>
  );
};
