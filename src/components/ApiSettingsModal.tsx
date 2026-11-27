import React, { useEffect, useState, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  X,
  Settings,
  Zap,
  Sparkles,
  Image as ImageIcon,
  User,
  BookOpen,
  Edit2,
  Layout,
  Activity,
  Clock,
  RefreshCw,
  AlertTriangle,
  CheckCircle2,
  RotateCcw,
  Coins,
  BarChart3,
  ShieldCheck,
  SlidersHorizontal,
  Check,
} from 'lucide-react';
import {
  API_OPTIONS,
  ApiUsageSnapshot,
  QuotaTierId,
  VALID_CUSTOM_MODEL_ID_REGEX,
  isDeprecatedModelId,
  fetchApiUsage,
  probeApiQuota,
  resetApiUsageStats,
} from '../services/geminiService';
import { cn } from '../lib/utils';

interface ApiSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  config: {
    mainDialogueModel: string;
    dailyEventModel: string;
    templateModel: string;
    templateModifyModel: string;
    settlementModel: string;
    fallbackTextModel?: string;
    illustrationModel: string;
    portraitModel: string;
  };
  onChange: (key: string, value: string) => void;
}

interface QuotaPreferences {
  tier: QuotaTierId;
  budgetUsd: string;
  priorSpentUsd: string;
}

const QUOTA_PREF_STORAGE_KEY = 'galgame_api_quota_prefs';

function loadQuotaPreferences(): QuotaPreferences {
  try {
    const raw = localStorage.getItem(QUOTA_PREF_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        tier: parsed.tier === 'tier1' || parsed.tier === 'tier2' ? parsed.tier : 'free',
        budgetUsd: typeof parsed.budgetUsd === 'string' ? parsed.budgetUsd : '5.00',
        priorSpentUsd: typeof parsed.priorSpentUsd === 'string' ? parsed.priorSpentUsd : '0.00',
      };
    }
  } catch {
    // Ignore storage error
  }
  return {
    tier: 'free',
    budgetUsd: '5.00',
    priorSpentUsd: '0.00',
  };
}

function formatDurationSeconds(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  if (hrs > 0) return `${hrs}小时 ${String(mins).padStart(2, '0')}分 ${String(secs).padStart(2, '0')}秒`;
  if (mins > 0) return `${mins}分 ${String(secs).padStart(2, '0')}秒`;
  return `${secs}秒`;
}

function formatTokens(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}

export const ApiSettingsModal: React.FC<ApiSettingsModalProps> = ({ isOpen, onClose, config, onChange }) => {
  const [usage, setUsage] = useState<ApiUsageSnapshot | null>(null);
  const [isLoadingUsage, setIsLoadingUsage] = useState(false);
  const [isProbing, setIsProbing] = useState(false);
  const [includeImageProbe, setIncludeImageProbe] = useState(false);
  const [probeMessage, setProbeMessage] = useState<string | null>(null);
  const [usageError, setUsageError] = useState<string | null>(null);
  const [prefs, setPrefs] = useState<QuotaPreferences>(loadQuotaPreferences);
  const [nowTick, setNowTick] = useState(() => Date.now());
  const [customDrafts, setCustomDrafts] = useState<Record<string, string>>({});
  const [customErrors, setCustomErrors] = useState<Record<string, string>>({});
  const [customSavedKey, setCustomSavedKey] = useState<string | null>(null);

  const applyCustomModel = (configKey: string, rawValue: string) => {
    const trimmed = rawValue.trim();
    if (!trimmed) {
      setCustomErrors((prev) => ({ ...prev, [configKey]: '请输入有效的模型 ID（例如 gemini-4-neon）' }));
      return;
    }
    if (!VALID_CUSTOM_MODEL_ID_REGEX.test(trimmed)) {
      setCustomErrors((prev) => ({ ...prev, [configKey]: '仅支持字母、数字、点、横杠与下划线（3~80字符）' }));
      return;
    }
    if (isDeprecatedModelId(trimmed)) {
      setCustomErrors((prev) => ({ ...prev, [configKey]: '该旧代模型（1.5/2.0/gemini-pro）已停用，请改用 2.5/3.1/4 系列模型 ID' }));
      return;
    }
    setCustomErrors((prev) => {
      const next = { ...prev };
      delete next[configKey];
      return next;
    });
    onChange(configKey, trimmed);
    setCustomSavedKey(configKey);
    window.setTimeout(() => {
      setCustomSavedKey((curr) => (curr === configKey ? null : curr));
    }, 1800);
  };

  const updatePrefs = (patch: Partial<QuotaPreferences>) => {
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      try {
        localStorage.setItem(QUOTA_PREF_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage error
      }
      return next;
    });
  };

  const refreshUsage = useCallback(async () => {
    setIsLoadingUsage(true);
    setUsageError(null);
    try {
      const data = await fetchApiUsage();
      setUsage(data);
    } catch (err: any) {
      setUsageError(err?.message || '获取配额数据失败');
    } finally {
      setIsLoadingUsage(false);
    }
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    refreshUsage();
    const timer = window.setInterval(() => {
      setNowTick(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isOpen, refreshUsage]);

  const handleProbeQuota = async () => {
    if (isProbing) return;
    setIsProbing(true);
    setUsageError(null);
    setProbeMessage(null);
    try {
      const result = await probeApiQuota(includeImageProbe);
      setUsage(result.snapshot);
      setProbeMessage(result.summary);
      if (result.snapshot.rateLimitState.suspectedTier === 'paid' && prefs.tier === 'free') {
        updatePrefs({ tier: 'tier1' });
      }
    } catch (err: any) {
      setUsageError(err?.message || '配额探测失败');
    } finally {
      setIsProbing(false);
    }
  };

  const handleResetStats = async () => {
    try {
      const snapshot = await resetApiUsageStats();
      setUsage(snapshot);
      setProbeMessage('已清空本地实时统计计数');
    } catch (err: any) {
      setUsageError(err?.message || '重置失败');
    }
  };

  if (!isOpen) return null;

  const totalBudget = Math.max(0, parseFloat(prefs.budgetUsd) || 0);
  const priorSpent = Math.max(0, parseFloat(prefs.priorSpentUsd) || 0);
  const sessionSpent = usage?.totals.estimatedCostUsd || 0;
  const totalSpent = priorSpent + sessionSpent;
  const remainingUsd = Math.max(0, totalBudget - totalSpent);
  const budgetUsedPct = totalBudget > 0 ? Math.min(100, (totalSpent / totalBudget) * 100) : 0;

  const dailyResetSec = usage
    ? Math.max(0, Math.floor((new Date(usage.nextDailyResetIso).getTime() - nowTick) / 1000))
    : 0;

  const cooldownSec = usage?.rateLimitState.cooldownUntilIso
    ? Math.max(0, Math.ceil((new Date(usage.rateLimitState.cooldownUntilIso).getTime() - nowTick) / 1000))
    : 0;

  const estimateDialogueTurns = (modelKey: 'gemini-4-hydrogen' | 'gemini-3.1-flash-lite') => {
    const spec = usage?.modelSpecs[modelKey];
    const counter = usage?.byModel[modelKey];
    const avg = usage?.dialogueTurnAverages[modelKey];
    if (!spec || !avg) {
      return {
        avgCost: modelKey === 'gemini-4-hydrogen' ? 0.0105 : 0.00185,
        avgCalls: modelKey === 'gemini-4-hydrogen' ? 3 : 2.5,
        avgIn: modelKey === 'gemini-4-hydrogen' ? 11500 : 10500,
        avgOut: modelKey === 'gemini-4-hydrogen' ? 2800 : 2000,
        measuredTurns: 0,
        rpdLimit: modelKey === 'gemini-4-hydrogen' ? 250 : 1000,
        rpdUsed: 0,
        turnsByRpd: modelKey === 'gemini-4-hydrogen' ? 83 : 400,
        turnsByBudget: null as number | null,
        effectiveTurns: modelKey === 'gemini-4-hydrogen' ? 83 : 400,
        bottleneck: '日配额 (RPD)',
      };
    }

    const rpdLimit = spec.quotas[prefs.tier].rpd;
    const rpdUsed = counter?.requests || 0;
    const remainingRequests = Math.max(0, rpdLimit - rpdUsed);
    const turnsByRpd = Math.floor(remainingRequests / Math.max(1, avg.avgCallsPerTurn));
    const turnsByBudget = totalBudget > 0 && avg.avgCostUsdPerTurn > 0
      ? Math.floor(remainingUsd / avg.avgCostUsdPerTurn)
      : null;

    let effectiveTurns = turnsByRpd;
    let bottleneck = '每日份额 (RPD)';
    if (turnsByBudget !== null && turnsByBudget < turnsByRpd) {
      effectiveTurns = turnsByBudget;
      bottleneck = '预估余额 ($)';
    }

    return {
      avgCost: avg.avgCostUsdPerTurn,
      avgCalls: avg.avgCallsPerTurn,
      avgIn: avg.avgPromptTokensPerTurn,
      avgOut: avg.avgOutputTokensPerTurn,
      measuredTurns: avg.measuredTurns,
      rpdLimit,
      rpdUsed,
      turnsByRpd,
      turnsByBudget,
      effectiveTurns,
      bottleneck,
    };
  };

  const hydrogenEst = estimateDialogueTurns('gemini-4-hydrogen');
  const flashLiteEst = estimateDialogueTurns('gemini-3.1-flash-lite');

  const isUsingNativeImage =
    config.illustrationModel === 'gemini-3.1-flash-lite-image' ||
    config.illustrationModel === 'gemini-nano-banana-2.1' ||
    config.portraitModel === 'gemini-3.1-flash-lite-image' ||
    config.portraitModel === 'gemini-nano-banana-2.1';

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/90 backdrop-blur-xl"
        onClick={(e) => { e.preventDefault(); e.stopPropagation(); onClose(); }}
      >
        <motion.div
          initial={{ scale: 0.94, y: 16 }}
          animate={{ scale: 1, y: 0 }}
          exit={{ scale: 0.94, y: 16 }}
          className="bg-zinc-950 border border-zinc-800 rounded-3xl w-full max-w-3xl overflow-hidden shadow-2xl"
          onClick={(e) => { e.preventDefault(); e.stopPropagation(); }}
        >
          <div className="px-6 py-5 border-b border-zinc-900 flex items-center justify-between">
            <div>
              <div className="flex items-center gap-3 mb-1">
                <Settings className="w-5 h-5 text-indigo-500" />
                <h2 className="text-xl font-black uppercase tracking-tighter text-white">引擎 API 设置与配额估算</h2>
              </div>
              <p className="text-[11px] text-zinc-500 uppercase tracking-widest">
                Engine API Configuration &amp; Quota Estimator
              </p>
            </div>
            <button
              type="button"
              onClick={(e) => { e.preventDefault(); e.stopPropagation(); onClose(); }}
              className="p-2.5 hover:bg-zinc-900 rounded-full text-zinc-500 hover:text-white transition-all"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="p-6 space-y-8 overflow-y-auto max-h-[76vh] custom-scrollbar">
            {/* API Quota & Balance Estimation Panel */}
            <section className="p-5 rounded-2xl border border-indigo-500/30 bg-gradient-to-br from-indigo-950/20 via-zinc-950 to-zinc-950 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <BarChart3 className="w-4 h-4 text-indigo-400" />
                  <div>
                    <h3 className="text-xs font-black uppercase tracking-widest text-white">
                      API 使用监测与余额 / 轮次估算系统
                    </h3>
                    <p className="text-[10px] text-zinc-500">
                      基于每次调用真实返回的 Token 用量与太平洋时间每日配额窗口实时推算
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <label className="flex items-center gap-1.5 text-[10px] text-zinc-400 cursor-pointer select-none px-2 py-1 rounded-lg bg-zinc-900/70 border border-zinc-800">
                    <input
                      type="checkbox"
                      checked={includeImageProbe}
                      onChange={(e) => setIncludeImageProbe(e.target.checked)}
                      className="accent-indigo-500"
                    />
                    <span>含原生生图探测</span>
                  </label>
                  <button
                    type="button"
                    onClick={handleProbeQuota}
                    disabled={isProbing}
                    className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-[11px] font-bold flex items-center gap-1.5 transition-all"
                  >
                    <Activity className={cn("w-3.5 h-3.5", isProbing && "animate-pulse")} />
                    <span>{isProbing ? '探测中...' : '立即检测状态'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={refreshUsage}
                    disabled={isLoadingUsage}
                    className="p-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-400 hover:text-white transition-all"
                    title="刷新统计"
                  >
                    <RefreshCw className={cn("w-3.5 h-3.5", isLoadingUsage && "animate-spin")} />
                  </button>
                  <button
                    type="button"
                    onClick={handleResetStats}
                    className="p-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-400 hover:text-rose-400 transition-all"
                    title="重置今日统计"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Status & Alert Badges */}
              {(probeMessage || usageError || cooldownSec > 0 || usage?.rateLimitState.nativeImageBlockedOnFreeTier) && (
                <div className="space-y-2">
                  {cooldownSec > 0 && (
                    <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/40 flex items-center justify-between gap-3 text-xs text-amber-300">
                      <div className="flex items-center gap-2">
                        <AlertTriangle className="w-4 h-4 shrink-0" />
                        <span>
                          {usage?.rateLimitState.lastRateLimitModel === 'gemini-4-hydrogen'
                            ? '主模型 (gemini-4-hydrogen) 暂限流/拥堵，对话将自动切换 Flash Lite；恢复等待：'
                            : `触发速率限制 (${usage?.rateLimitState.lastRateLimitModel || 'API'})，预计恢复等待：`}
                        </span>
                      </div>
                      <span className="font-mono font-bold shrink-0">{formatDurationSeconds(cooldownSec)}</span>
                    </div>
                  )}
                  {usage?.rateLimitState.nativeImageBlockedOnFreeTier && (
                    <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/40 flex flex-wrap items-center justify-between gap-2 text-xs text-rose-300">
                      <div className="flex items-center gap-2">
                        <AlertTriangle className="w-4 h-4 shrink-0" />
                        <span>检测到当前 Key 原生生图配额为 0（免费层），建议切换为超省额度「矢量CG」模式！</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          onChange('illustrationModel', 'gemini-3.1-flash-lite-svg');
                          onChange('portraitModel', 'gemini-3.1-flash-lite-svg');
                        }}
                        className="px-2.5 py-1 rounded-lg bg-rose-500 text-white text-[10px] font-bold hover:bg-rose-400"
                      >
                        一键切换矢量CG
                      </button>
                    </div>
                  )}
                  {probeMessage && (
                    <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center gap-2 text-xs text-emerald-300">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>实测结果：{probeMessage}</span>
                    </div>
                  )}
                  {usageError && (
                    <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300">
                      {usageError}
                    </div>
                  )}
                </div>
              )}

              {/* Plan Tier & Budget Calibration */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 p-3.5 rounded-xl bg-black/50 border border-zinc-900">
                <div className="space-y-1.5">
                  <label className="block text-[10px] font-bold text-zinc-400 uppercase">API 配额档位</label>
                  <div className="grid grid-cols-3 gap-1">
                    {([
                      { id: 'free', label: '免费层' },
                      { id: 'tier1', label: 'Tier 1' },
                      { id: 'tier2', label: 'Tier 2+' },
                    ] as const).map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => updatePrefs({ tier: t.id })}
                        className={cn(
                          "py-1.5 rounded-lg text-[10px] font-bold border transition-all",
                          prefs.tier === t.id
                            ? "bg-indigo-500/20 border-indigo-500 text-indigo-300"
                            : "bg-zinc-900/60 border-zinc-800 text-zinc-500 hover:text-zinc-300"
                        )}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="space-y-1.5">
                  <label className="block text-[10px] font-bold text-zinc-400 uppercase">
                    可用余额 / 本月预算 ($ USD)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    value={prefs.budgetUsd}
                    onChange={(e) => updatePrefs({ budgetUsd: e.target.value })}
                    placeholder="如 5.00（填 0 仅看日配额）"
                    className="w-full bg-zinc-950 border border-zinc-800 focus:border-indigo-500 rounded-lg px-2.5 py-1.5 text-xs font-mono text-white outline-none"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-[10px] font-bold text-zinc-400 uppercase">
                    先前已用校准 ($ USD)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={prefs.priorSpentUsd}
                    onChange={(e) => updatePrefs({ priorSpentUsd: e.target.value })}
                    placeholder="0.00"
                    className="w-full bg-zinc-950 border border-zinc-800 focus:border-indigo-500 rounded-lg px-2.5 py-1.5 text-xs font-mono text-white outline-none"
                  />
                </div>
              </div>

              {/* 4 Summary Metrics */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <div className="p-3 rounded-xl bg-zinc-900/40 border border-zinc-900 space-y-1">
                  <p className="text-[10px] text-zinc-500 font-bold uppercase">今日请求 / 实时 RPM</p>
                  <p className="text-base font-mono font-bold text-white">
                    {usage?.totals.requests ?? 0} 次
                  </p>
                  <p className="text-[10px] text-zinc-500">
                    近60秒 {usage?.rollingMinute.rpmUsed ?? 0} 次
                    {usage?.rollingMinute.rpmResetSeconds ? ` (${usage.rollingMinute.rpmResetSeconds}s释放)` : ''}
                  </p>
                </div>

                <div className="p-3 rounded-xl bg-zinc-900/40 border border-zinc-900 space-y-1">
                  <p className="text-[10px] text-zinc-500 font-bold uppercase">累计 Token 消耗</p>
                  <p className="text-base font-mono font-bold text-white">
                    {formatTokens(usage?.totals.totalTokens ?? 0)}
                  </p>
                  <p className="text-[10px] text-zinc-500">
                    入 {formatTokens(usage?.totals.promptTokens ?? 0)} / 出+思{' '}
                    {formatTokens((usage?.totals.outputTokens ?? 0) + (usage?.totals.thinkingTokens ?? 0))}
                  </p>
                </div>

                <div className="p-3 rounded-xl bg-zinc-900/40 border border-zinc-900 space-y-1">
                  <div className="flex items-center justify-between">
                    <p className="text-[10px] text-zinc-500 font-bold uppercase">估算消费 / 余额</p>
                    <Coins className="w-3 h-3 text-emerald-400" />
                  </div>
                  <p className="text-base font-mono font-bold text-emerald-400">
                    {totalBudget > 0 ? `$${remainingUsd.toFixed(3)}` : '按日配额'}
                  </p>
                  <p className="text-[10px] text-zinc-500">
                    本次 ${sessionSpent.toFixed(4)}
                    {totalBudget > 0 ? ` / 总额 $${totalBudget.toFixed(2)}` : ''}
                  </p>
                  {totalBudget > 0 && (
                    <div className="h-1 bg-zinc-800 rounded-full overflow-hidden mt-1">
                      <div
                        className={cn(
                          "h-full transition-all",
                          budgetUsedPct > 85 ? "bg-rose-500" : budgetUsedPct > 60 ? "bg-amber-500" : "bg-emerald-500"
                        )}
                        style={{ width: `${Math.max(2, 100 - budgetUsedPct)}%` }}
                      />
                    </div>
                  )}
                </div>

                <div className="p-3 rounded-xl bg-zinc-900/40 border border-zinc-900 space-y-1">
                  <div className="flex items-center justify-between">
                    <p className="text-[10px] text-zinc-500 font-bold uppercase">日配额重置时间</p>
                    <Clock className="w-3 h-3 text-indigo-400" />
                  </div>
                  <p className="text-sm font-mono font-bold text-indigo-300">
                    {usage ? formatDurationSeconds(dailyResetSec) : '--'}
                  </p>
                  <p className="text-[10px] text-zinc-500 leading-tight">
                    太平洋时间 00:00（北京时间约16:00）恢复当日份额
                  </p>
                </div>
              </div>

              {/* Dual Dialogue Model Remaining Turns Estimator */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <p className="text-[11px] font-black uppercase tracking-wider text-zinc-300">
                    两种对话模型可继续游玩轮次估算（含自动分步与去AI润色开销）
                  </p>
                  <span className="text-[10px] text-zinc-500">单轮主对话约 2~3 次模型调用</span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {/* Gemini 4 Hydrogen */}
                  <div className={cn(
                    "p-4 rounded-xl border space-y-2.5",
                    config.mainDialogueModel === 'gemini-4-hydrogen'
                      ? "bg-indigo-500/10 border-indigo-500/40"
                      : "bg-zinc-900/30 border-zinc-800"
                  )}>
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-xs font-black text-white">Gemini 4 Hydrogen (全能主力)</p>
                        <p className="text-[10px] text-zinc-500">
                          {hydrogenEst.measuredTurns > 0
                            ? `基于近期 ${hydrogenEst.measuredTurns} 轮实测均值`
                            : '基于引擎标准长上下文均值'}
                        </p>
                      </div>
                      {config.mainDialogueModel === 'gemini-4-hydrogen' ? (
                        <span className="px-2 py-0.5 rounded bg-indigo-500/20 text-indigo-300 text-[10px] font-bold">
                          当前使用
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onChange('mainDialogueModel', 'gemini-4-hydrogen')}
                          className="px-2 py-0.5 rounded bg-zinc-800 hover:bg-indigo-600 text-zinc-300 hover:text-white text-[10px] font-bold transition-all"
                        >
                          设为当前
                        </button>
                      )}
                    </div>

                    <div className="flex items-baseline justify-between border-y border-zinc-800/80 py-2">
                      <span className="text-xs text-zinc-400">预计还可对话：</span>
                      <div className="text-right">
                        <span className="text-xl font-black font-mono text-indigo-300">
                          约 {hydrogenEst.effectiveTurns} 轮
                        </span>
                        <p className="text-[10px] text-zinc-500">瓶颈：{hydrogenEst.bottleneck}</p>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-y-1 text-[10px] text-zinc-400">
                      <span>单轮均耗：{formatTokens(hydrogenEst.avgIn + hydrogenEst.avgOut)} tokens</span>
                      <span className="text-right">单轮估算：${hydrogenEst.avgCost.toFixed(4)}</span>
                      <span>
                        日配额余：{hydrogenEst.turnsByRpd} 轮 ({hydrogenEst.rpdUsed}/{hydrogenEst.rpdLimit}次)
                      </span>
                      <span className="text-right">
                        余额可撑：{hydrogenEst.turnsByBudget !== null ? `${hydrogenEst.turnsByBudget} 轮` : '未设预算'}
                      </span>
                    </div>
                  </div>

                  {/* Gemini 3.1 Flash Lite */}
                  <div className={cn(
                    "p-4 rounded-xl border space-y-2.5",
                    config.mainDialogueModel === 'gemini-3.1-flash-lite'
                      ? "bg-emerald-500/10 border-emerald-500/40"
                      : "bg-zinc-900/30 border-zinc-800"
                  )}>
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-xs font-black text-white">Gemini 3.1 Flash Lite (极速省钱)</p>
                        <p className="text-[10px] text-zinc-500">
                          {flashLiteEst.measuredTurns > 0
                            ? `基于近期 ${flashLiteEst.measuredTurns} 轮实测均值`
                            : '单轮成本约 Hydrogen 的 1/5'}
                        </p>
                      </div>
                      {config.mainDialogueModel === 'gemini-3.1-flash-lite' ? (
                        <span className="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[10px] font-bold">
                          当前使用
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onChange('mainDialogueModel', 'gemini-3.1-flash-lite')}
                          className="px-2 py-0.5 rounded bg-zinc-800 hover:bg-emerald-600 text-zinc-300 hover:text-white text-[10px] font-bold transition-all"
                        >
                          切换省额度
                        </button>
                      )}
                    </div>

                    <div className="flex items-baseline justify-between border-y border-zinc-800/80 py-2">
                      <span className="text-xs text-zinc-400">预计还可对话：</span>
                      <div className="text-right">
                        <span className="text-xl font-black font-mono text-emerald-300">
                          约 {flashLiteEst.effectiveTurns} 轮
                        </span>
                        <p className="text-[10px] text-zinc-500">瓶颈：{flashLiteEst.bottleneck}</p>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-y-1 text-[10px] text-zinc-400">
                      <span>单轮均耗：{formatTokens(flashLiteEst.avgIn + flashLiteEst.avgOut)} tokens</span>
                      <span className="text-right">单轮估算：${flashLiteEst.avgCost.toFixed(4)}</span>
                      <span>
                        日配额余：{flashLiteEst.turnsByRpd} 轮 ({flashLiteEst.rpdUsed}/{flashLiteEst.rpdLimit}次)
                      </span>
                      <span className="text-right">
                        余额可撑：{flashLiteEst.turnsByBudget !== null ? `${flashLiteEst.turnsByBudget} 轮` : '未设预算'}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Per-Model Quota Share Table */}
              <div className="space-y-2">
                <p className="text-[11px] font-black uppercase tracking-wider text-zinc-300">
                  各模型每日参考份额与实时消耗明细 ({prefs.tier === 'free' ? 'Free 免费层' : prefs.tier === 'tier1' ? 'Tier 1 付费版' : 'Tier 2+ 高阶付费'})
                </p>
                <div className="overflow-x-auto rounded-xl border border-zinc-900 bg-black/40">
                  <table className="w-full text-left text-[11px]">
                    <thead className="bg-zinc-900/60 text-zinc-400 uppercase text-[10px]">
                      <tr>
                        <th className="py-2 px-3">模型</th>
                        <th className="py-2 px-3">已用 / 日份额 (RPD)</th>
                        <th className="py-2 px-3">分钟并发 (RPM)</th>
                        <th className="py-2 px-3">估算花费</th>
                        <th className="py-2 px-3">说明</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-900 text-zinc-300">
                      {Object.values(usage?.modelSpecs || {}).map((spec) => {
                        const cnt = usage?.byModel[spec.id];
                        const quota = spec.quotas[prefs.tier];
                        const used = cnt?.requests || 0;
                        const rpmUsed = usage?.rollingMinute.byModelRpm[spec.id] || 0;
                        return (
                          <tr key={spec.id} className="hover:bg-zinc-900/30">
                            <td className="py-2 px-3 font-bold text-white whitespace-nowrap">{spec.displayName}</td>
                            <td className="py-2 px-3 font-mono whitespace-nowrap">
                              <span className={quota.rpd === 0 ? 'text-rose-400' : 'text-zinc-200'}>
                                {used} / {quota.rpd}
                              </span>
                            </td>
                            <td className="py-2 px-3 font-mono whitespace-nowrap">
                              {rpmUsed} / {quota.rpm}
                            </td>
                            <td className="py-2 px-3 font-mono text-emerald-400 whitespace-nowrap">
                              ${(cnt?.estimatedCostUsd || 0).toFixed(4)}
                            </td>
                            <td className="py-2 px-3 text-[10px] text-zinc-500">{quota.note || '-'}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </section>

            {/* Manual API Model Routing & Security Banner */}
            <section className="p-4 rounded-2xl border border-zinc-800 bg-zinc-900/40 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <SlidersHorizontal className="w-4 h-4 text-indigo-400" />
                  <h3 className="text-xs font-black uppercase tracking-widest text-white">
                    手动 API 模型路由配置（支持自定义模型 ID）
                  </h3>
                </div>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/10 border border-emerald-500/30 text-[10px] font-bold text-emerald-300">
                  <ShieldCheck className="w-3 h-3" />
                  密钥由服务端安全托管
                </span>
              </div>
              <p className="text-[11px] text-zinc-400 leading-relaxed">
                下方每个模块既可点选推荐预设，也可在「手动配置模型 ID」输入框直接填写任意可用 Gemini 模型 ID（如 <code className="text-indigo-300 font-mono">gemini-4-neon</code>、<code className="text-indigo-300 font-mono">gemini-4-carbon</code>、<code className="text-indigo-300 font-mono">gemini-2.5-pro</code>、<code className="text-indigo-300 font-mono">gemini-3-pro-image</code>）。出于安全合规要求，API Key 不在浏览器界面明文保存，请在 AI Studio 的 <span className="text-zinc-200 font-bold">Settings &gt; Secrets</span> 中配置服务端 <code className="text-emerald-300 font-mono">GEMINI_API_KEY</code>。
              </p>
            </section>

            {/* Reusable Manual + Preset Model Sections */}
            {(
              [
                {
                  key: 'mainDialogueModel',
                  title: '主线剧情模型 (Main Dialogue)',
                  kind: 'text' as const,
                  icon: <Zap className="w-4 h-4 text-amber-500" />,
                  activeCard: 'bg-indigo-500/10 border-indigo-500/50 ring-1 ring-indigo-500/50',
                  dot: 'bg-indigo-500 shadow-[0_0_8px_rgba(99,102,241,0.8)]',
                  placeholder: '手动输入模型 ID，如 gemini-4-neon / gemini-4-carbon',
                },
                {
                  key: 'templateModel',
                  title: '模板生成模型 (Template Generation)',
                  kind: 'text' as const,
                  icon: <BookOpen className="w-4 h-4 text-blue-500" />,
                  activeCard: 'bg-blue-500/10 border-blue-500/50 ring-1 ring-blue-500/50',
                  dot: 'bg-blue-500 shadow-[0_0_8px_rgba(59,130,246,0.8)]',
                  placeholder: '手动输入模型 ID，如 gemini-4-hydrogen / gemini-4-neon',
                },
                {
                  key: 'templateModifyModel',
                  title: '模板修改模型 (Template Modification)',
                  kind: 'text' as const,
                  icon: <Edit2 className="w-4 h-4 text-orange-500" />,
                  activeCard: 'bg-orange-500/10 border-orange-500/50 ring-1 ring-orange-500/50',
                  dot: 'bg-orange-500 shadow-[0_0_8px_rgba(249,115,22,0.8)]',
                  placeholder: '手动输入模型 ID，如 gemini-4-hydrogen',
                },
                {
                  key: 'settlementModel',
                  title: '结算系统模型 (Settlement System)',
                  kind: 'text' as const,
                  icon: <Layout className="w-4 h-4 text-purple-500" />,
                  activeCard: 'bg-purple-500/10 border-purple-500/50 ring-1 ring-purple-500/50',
                  dot: 'bg-purple-500 shadow-[0_0_8px_rgba(168,85,247,0.8)]',
                  placeholder: '手动输入模型 ID，如 gemini-4-hydrogen',
                },
                {
                  key: 'dailyEventModel',
                  title: '日常活动模型 (Daily Events)',
                  kind: 'text' as const,
                  icon: <Sparkles className="w-4 h-4 text-emerald-500" />,
                  activeCard: 'bg-emerald-500/10 border-emerald-500/50 ring-1 ring-emerald-500/50',
                  dot: 'bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.8)]',
                  placeholder: '手动输入模型 ID，如 gemini-3.1-flash-lite',
                },
                {
                  key: 'fallbackTextModel',
                  title: '限流自动回退模型 (Fallback Text Model)',
                  kind: 'text' as const,
                  icon: <RefreshCw className="w-4 h-4 text-cyan-400" />,
                  activeCard: 'bg-cyan-500/10 border-cyan-500/50 ring-1 ring-cyan-500/50',
                  dot: 'bg-cyan-400 shadow-[0_0_8px_rgba(34,211,238,0.8)]',
                  placeholder: '当主模型限流或 503 时自动切换，如 gemini-3.1-flash-lite',
                },
              ] as const
            ).map((slot) => {
              const currentValue = (config as any)[slot.key] || (slot.key === 'fallbackTextModel' ? 'gemini-3.1-flash-lite' : 'gemini-4-hydrogen');
              const isPreset = API_OPTIONS.text.some((o) => o.id === currentValue);
              const draftVal = customDrafts[slot.key] ?? currentValue;
              const errMsg = customErrors[slot.key];
              return (
                <div key={slot.key} className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      {slot.icon}
                      <h3 className="text-xs font-black uppercase tracking-widest text-zinc-400">{slot.title}</h3>
                    </div>
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-zinc-900 border border-zinc-800 text-zinc-300">
                      当前：{currentValue}{!isPreset ? ' (手动自定义)' : ''}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    {API_OPTIONS.text.map((opt) => (
                      <button
                        type="button"
                        key={opt.id}
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setCustomDrafts((prev) => ({ ...prev, [slot.key]: opt.id }));
                          setCustomErrors((prev) => {
                            const next = { ...prev };
                            delete next[slot.key];
                            return next;
                          });
                          onChange(slot.key, opt.id);
                        }}
                        className={cn(
                          'p-3.5 rounded-2xl border text-left transition-all',
                          currentValue === opt.id
                            ? slot.activeCard
                            : 'bg-zinc-900/20 border-zinc-900 hover:border-zinc-700'
                        )}
                      >
                        <div className="flex justify-between items-center gap-2 mb-1">
                          <span className="text-xs font-bold text-white">{opt.name}</span>
                          {currentValue === opt.id && <div className={cn('w-2 h-2 rounded-full shrink-0', slot.dot)} />}
                        </div>
                        <p className="text-[10px] text-zinc-500 leading-relaxed">{opt.description}</p>
                      </button>
                    ))}
                  </div>
                  {/* Manual Custom Model Input */}
                  <div className="p-3 rounded-xl bg-black/50 border border-zinc-800/80 space-y-1.5">
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={draftVal}
                        onChange={(e) => {
                          setCustomDrafts((prev) => ({ ...prev, [slot.key]: e.target.value }));
                          if (customErrors[slot.key]) {
                            setCustomErrors((prev) => {
                              const next = { ...prev };
                              delete next[slot.key];
                              return next;
                            });
                          }
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            applyCustomModel(slot.key, draftVal);
                          }
                        }}
                        placeholder={slot.placeholder}
                        className="flex-1 bg-zinc-950 border border-zinc-800 focus:border-indigo-500 rounded-lg px-3 py-1.5 text-xs font-mono text-zinc-100 placeholder:text-zinc-600 outline-none"
                      />
                      <button
                        type="button"
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          applyCustomModel(slot.key, draftVal);
                        }}
                        className="px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-indigo-600 text-zinc-200 hover:text-white text-[11px] font-bold flex items-center gap-1 transition-all shrink-0"
                      >
                        {customSavedKey === slot.key ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-300" />
                            <span>已生效</span>
                          </>
                        ) : (
                          <span>应用手动ID</span>
                        )}
                      </button>
                    </div>
                    {errMsg && <p className="text-[10px] text-rose-400">{errMsg}</p>}
                  </div>
                </div>
              );
            })}

            {/* Illustration Diagnostic Note */}
            {isUsingNativeImage && (
              <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-200 space-y-1.5">
                <p className="font-bold flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-400" />
                  <span>关于原生插画生成失败的说明</span>
                </p>
                <p className="text-zinc-400 leading-relaxed">
                  原生生图模型（Flash Lite Image / Nano Banana）均属于付费层专属模型，免费 API Key 配额为 0；同时已修复旧版图片尺寸参数兼容性与敏感词拦截问题。若当前无法出图，强烈推荐上方「<span className="text-emerald-300 font-bold">Gemini 3.1 Flash Lite 矢量CG</span>」（约 1/25 成本、免费层千级配额即可直出）。
                </p>
              </div>
            )}

            {/* Image Model Slots (Preset + Manual Custom ID) */}
            {(
              [
                {
                  key: 'illustrationModel',
                  title: '插画生成模型 (Illustration)',
                  icon: <ImageIcon className="w-4 h-4 text-rose-500" />,
                  activeCard: 'bg-rose-500/10 border-rose-500/50 ring-1 ring-rose-500/50',
                  dot: 'bg-rose-500 shadow-[0_0_8px_rgba(244,63,94,0.8)]',
                  placeholder: '手动输入生图模型 ID，如 gemini-3-pro-image / gemini-nano-banana-2.1',
                },
                {
                  key: 'portraitModel',
                  title: '立绘生成模型 (Portrait)',
                  icon: <User className="w-4 h-4 text-amber-500" />,
                  activeCard: 'bg-amber-500/10 border-amber-500/50 ring-1 ring-amber-500/50',
                  dot: 'bg-amber-500 shadow-[0_0_8px_rgba(245,158,11,0.8)]',
                  placeholder: '手动输入立绘模型 ID，如 gemini-3.1-flash-lite-svg / gemini-3-pro-image',
                },
              ] as const
            ).map((slot) => {
              const currentValue = (config as any)[slot.key] || 'gemini-3.1-flash-lite-svg';
              const isPreset = API_OPTIONS.image.some((o) => o.id === currentValue);
              const draftVal = customDrafts[slot.key] ?? currentValue;
              const errMsg = customErrors[slot.key];
              return (
                <div key={slot.key} className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      {slot.icon}
                      <h3 className="text-xs font-black uppercase tracking-widest text-zinc-400">{slot.title}</h3>
                    </div>
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-zinc-900 border border-zinc-800 text-zinc-300">
                      当前：{currentValue}{!isPreset ? ' (手动自定义)' : ''}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 gap-2.5">
                    {API_OPTIONS.image.map((opt) => (
                      <button
                        type="button"
                        key={opt.id}
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setCustomDrafts((prev) => ({ ...prev, [slot.key]: opt.id }));
                          setCustomErrors((prev) => {
                            const next = { ...prev };
                            delete next[slot.key];
                            return next;
                          });
                          onChange(slot.key, opt.id);
                        }}
                        className={cn(
                          'p-3.5 rounded-2xl border text-left transition-all',
                          currentValue === opt.id
                            ? slot.activeCard
                            : 'bg-zinc-900/20 border-zinc-900 hover:border-zinc-700'
                        )}
                      >
                        <div className="flex justify-between items-center gap-2 mb-1">
                          <span className="text-xs font-bold text-white">{opt.name}</span>
                          {currentValue === opt.id && <div className={cn('w-2 h-2 rounded-full shrink-0', slot.dot)} />}
                        </div>
                        <p className="text-[10px] text-zinc-500 leading-relaxed">{opt.description}</p>
                      </button>
                    ))}
                  </div>
                  <div className="p-3 rounded-xl bg-black/50 border border-zinc-800/80 space-y-1.5">
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={draftVal}
                        onChange={(e) => {
                          setCustomDrafts((prev) => ({ ...prev, [slot.key]: e.target.value }));
                          if (customErrors[slot.key]) {
                            setCustomErrors((prev) => {
                              const next = { ...prev };
                              delete next[slot.key];
                              return next;
                            });
                          }
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            applyCustomModel(slot.key, draftVal);
                          }
                        }}
                        placeholder={slot.placeholder}
                        className="flex-1 bg-zinc-950 border border-zinc-800 focus:border-rose-500 rounded-lg px-3 py-1.5 text-xs font-mono text-zinc-100 placeholder:text-zinc-600 outline-none"
                      />
                      <button
                        type="button"
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          applyCustomModel(slot.key, draftVal);
                        }}
                        className="px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-rose-600 text-zinc-200 hover:text-white text-[11px] font-bold flex items-center gap-1 transition-all shrink-0"
                      >
                        {customSavedKey === slot.key ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-300" />
                            <span>已生效</span>
                          </>
                        ) : (
                          <span>应用手动ID</span>
                        )}
                      </button>
                    </div>
                    {errMsg && <p className="text-[10px] text-rose-400">{errMsg}</p>}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="px-6 py-4 bg-zinc-900/30 border-t border-zinc-900 text-center">
            <p className="text-[10px] text-zinc-600 uppercase tracking-[0.2em]">
              Engine Configuration • Quota &amp; Cost Telemetry
            </p>
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
};
