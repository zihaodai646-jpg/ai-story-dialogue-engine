export type QuotaTierId = 'free' | 'tier1' | 'tier2';

export interface ModelSpec {
  id: string;
  displayName: string;
  category: 'dialogue' | 'image';
  inputUsdPer1M: number;
  outputUsdPer1M: number;
  perImageUsd?: number;
  defaultTurnInputTokens: number;
  defaultTurnOutputTokens: number;
  defaultCallsPerTurn: number;
  quotas: Record<QuotaTierId, { rpd: number; rpm: number; tpm: number; note?: string }>;
}

export const MODEL_SPECS: Record<string, ModelSpec> = {
  'gemini-4-hydrogen': {
    id: 'gemini-4-hydrogen',
    displayName: 'Gemini 4 Hydrogen',
    category: 'dialogue',
    inputUsdPer1M: 0.30,
    outputUsdPer1M: 2.50,
    defaultTurnInputTokens: 11500,
    defaultTurnOutputTokens: 2800,
    defaultCallsPerTurn: 3,
    quotas: {
      free: { rpd: 250, rpm: 10, tpm: 250_000, note: '免费层约 250 请求/日' },
      tier1: { rpd: 10_000, rpm: 1_000, tpm: 4_000_000, note: '付费 Tier 1 高配额' },
      tier2: { rpd: 50_000, rpm: 2_000, tpm: 10_000_000, note: '付费 Tier 2+ 高并发' },
    },
  },
  'gemini-3.1-flash-lite': {
    id: 'gemini-3.1-flash-lite',
    displayName: 'Gemini 3.1 Flash Lite',
    category: 'dialogue',
    inputUsdPer1M: 0.10,
    outputUsdPer1M: 0.40,
    defaultTurnInputTokens: 10500,
    defaultTurnOutputTokens: 2000,
    defaultCallsPerTurn: 2.5,
    quotas: {
      free: { rpd: 1_000, rpm: 15, tpm: 250_000, note: '免费层最高约 1,000 请求/日' },
      tier1: { rpd: 15_000, rpm: 4_000, tpm: 4_000_000, note: '付费 Tier 1 超大份额' },
      tier2: { rpd: 100_000, rpm: 10_000, tpm: 10_000_000, note: '付费 Tier 2+ 极高上限' },
    },
  },
  'gemini-3.1-flash-lite-svg': {
    id: 'gemini-3.1-flash-lite-svg',
    displayName: 'Gemini 3.1 Flash Lite 矢量CG',
    category: 'image',
    inputUsdPer1M: 0.10,
    outputUsdPer1M: 0.40,
    defaultTurnInputTokens: 700,
    defaultTurnOutputTokens: 2400,
    defaultCallsPerTurn: 1,
    quotas: {
      free: { rpd: 1_000, rpm: 15, tpm: 250_000, note: '共用 Flash Lite 免费额度（免费可用）' },
      tier1: { rpd: 15_000, rpm: 4_000, tpm: 4_000_000, note: '共用 Flash Lite 付费超高额度' },
      tier2: { rpd: 100_000, rpm: 10_000, tpm: 10_000_000, note: '共用 Flash Lite 极高上限' },
    },
  },
  'gemini-3.1-flash-lite-image': {
    id: 'gemini-3.1-flash-lite-image',
    displayName: 'Gemini 3.1 Flash Lite Image',
    category: 'image',
    inputUsdPer1M: 0.25,
    outputUsdPer1M: 0.0,
    perImageUsd: 0.04,
    defaultTurnInputTokens: 450,
    defaultTurnOutputTokens: 1200,
    defaultCallsPerTurn: 1,
    quotas: {
      free: { rpd: 0, rpm: 0, tpm: 0, note: '免费层配额为 0（需付费 API Key）' },
      tier1: { rpd: 1_500, rpm: 50, tpm: 1_000_000, note: '付费 Tier 1 原生生图性价比首选' },
      tier2: { rpd: 10_000, rpm: 200, tpm: 4_000_000, note: '付费 Tier 2+ 原生生图' },
    },
  },
  'gemini-nano-banana-2.1': {
    id: 'gemini-nano-banana-2.1',
    displayName: 'Gemini Nano Banana 2.1',
    category: 'image',
    inputUsdPer1M: 0.50,
    outputUsdPer1M: 0.0,
    perImageUsd: 0.08,
    defaultTurnInputTokens: 500,
    defaultTurnOutputTokens: 1500,
    defaultCallsPerTurn: 1,
    quotas: {
      free: { rpd: 0, rpm: 0, tpm: 0, note: '免费层配额为 0（需付费 API Key）' },
      tier1: { rpd: 500, rpm: 20, tpm: 500_000, note: '付费 Tier 1 高画质生图' },
      tier2: { rpd: 5_000, rpm: 100, tpm: 2_000_000, note: '付费 Tier 2+ 高画质生图' },
    },
  },
};

export interface ModelUsageCounter {
  model: string;
  requests: number;
  successes: number;
  errors429: number;
  otherErrors: number;
  promptTokens: number;
  outputTokens: number;
  thinkingTokens: number;
  totalTokens: number;
  estimatedCostUsd: number;
  lastUsedAt: number | null;
}

export interface TurnAverageStats {
  measuredTurns: number;
  avgCallsPerTurn: number;
  avgPromptTokensPerTurn: number;
  avgOutputTokensPerTurn: number;
  avgCostUsdPerTurn: number;
}

export interface RecentCallSample {
  ts: number;
  model: string;
  totalTokens: number;
  ok: boolean;
}

export interface ActiveTurnBucket {
  id: string;
  model: string;
  calls: number;
  promptTokens: number;
  outputTokens: number;
  thinkingTokens: number;
  costUsd: number;
}

export interface ApiUsageSnapshot {
  pacificDate: string;
  nextDailyResetIso: string;
  msUntilDailyReset: number;
  dailyResetLabel: string;
  totals: {
    requests: number;
    successes: number;
    errors429: number;
    promptTokens: number;
    outputTokens: number;
    thinkingTokens: number;
    totalTokens: number;
    estimatedCostUsd: number;
  };
  rollingMinute: {
    rpmUsed: number;
    tpmUsed: number;
    rpmResetSeconds: number;
    byModelRpm: Record<string, number>;
    byModelTpm: Record<string, number>;
  };
  rateLimitState: {
    inCooldown: boolean;
    cooldownRemainingSeconds: number;
    cooldownUntilIso: string | null;
    lastRateLimitModel: string | null;
    lastRateLimitMessage: string | null;
    suspectedTier: 'unknown' | 'free' | 'paid';
    nativeImageBlockedOnFreeTier: boolean;
    lastProbeAt: number | null;
    lastProbeSummary: string | null;
    lastNon429Error?: {
      model: string;
      status: number;
      message: string;
      at: number;
    } | null;
  };
  byModel: Record<string, ModelUsageCounter>;
  dialogueTurnAverages: Record<string, TurnAverageStats>;
  modelSpecs: Record<string, ModelSpec>;
}

function getPacificDateParts(nowMs: number): { year: number; month: number; day: number; hour: number; minute: number; second: number; key: string } {
  const dtf = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Los_Angeles',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
  const parts = dtf.formatToParts(new Date(nowMs));
  const map: Record<string, number> = {};
  for (const p of parts) {
    if (p.type !== 'literal') {
      map[p.type] = Number(p.value);
    }
  }
  const year = map.year;
  const month = map.month;
  const day = map.day;
  const hour = map.hour === 24 ? 0 : map.hour;
  const minute = map.minute;
  const second = map.second;
  const key = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  return { year, month, day, hour, minute, second, key };
}

export function getNextPacificMidnightInfo(nowMs: number = Date.now()): {
  pacificDate: string;
  nextDailyResetIso: string;
  msUntilDailyReset: number;
  dailyResetLabel: string;
} {
  const pt = getPacificDateParts(nowMs);
  const secondsIntoDay = pt.hour * 3600 + pt.minute * 60 + pt.second;
  const secondsRemaining = Math.max(1, 86400 - secondsIntoDay);
  const msUntilDailyReset = secondsRemaining * 1000;
  const resetDate = new Date(nowMs + msUntilDailyReset);
  const bjTimeStr = new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(resetDate);
  const hrs = Math.floor(secondsRemaining / 3600);
  const mins = Math.floor((secondsRemaining % 3600) / 60);
  return {
    pacificDate: pt.key,
    nextDailyResetIso: resetDate.toISOString(),
    msUntilDailyReset,
    dailyResetLabel: `${hrs} 小时 ${mins} 分钟后重置（太平洋时间 00:00 / 北京时间约 ${bjTimeStr}）`,
  };
}

function normalizeSpecKey(model: string): string {
  if (MODEL_SPECS[model]) return model;
  if (model.includes('flash-lite-image')) return 'gemini-3.1-flash-lite-image';
  if (model.includes('nano-banana')) return 'gemini-nano-banana-2.1';
  if (model.includes('flash-lite')) return 'gemini-3.1-flash-lite';
  if (model.includes('hydrogen')) return 'gemini-4-hydrogen';
  return model;
}

export function estimateCallCostUsd(
  specKey: string,
  promptTokens: number,
  outputAndThinkingTokens: number,
  isImageOutput: boolean = false
): number {
  const spec = MODEL_SPECS[specKey] || MODEL_SPECS['gemini-4-hydrogen'];
  const tokenCost =
    (Math.max(0, promptTokens) / 1_000_000) * spec.inputUsdPer1M +
    (Math.max(0, outputAndThinkingTokens) / 1_000_000) * spec.outputUsdPer1M;
  const imageCost = isImageOutput && spec.perImageUsd ? spec.perImageUsd : 0;
  return tokenCost + imageCost;
}

class ApiUsageTracker {
  private pacificDate: string = getPacificDateParts(Date.now()).key;
  private byModel: Map<string, ModelUsageCounter> = new Map();
  private recentCalls: RecentCallSample[] = [];
  private activeTurnStack: ActiveTurnBucket[] = [];
  private turnHistory: Record<string, Array<{ calls: number; promptTokens: number; outputTokens: number; costUsd: number }>> = {};

  private cooldownUntilTs: number = 0;
  private lastRateLimitModel: string | null = null;
  private lastRateLimitMessage: string | null = null;
  private suspectedTier: 'unknown' | 'free' | 'paid' = 'unknown';
  private nativeImageBlockedOnFreeTier: boolean = false;
  private lastProbeAt: number | null = null;
  private lastProbeSummary: string | null = null;
  private lastNon429Error: { model: string; status: number; message: string; at: number } | null = null;

  private ensureSamePacificDay(nowMs: number = Date.now()) {
    const pt = getPacificDateParts(nowMs);
    if (pt.key !== this.pacificDate) {
      this.pacificDate = pt.key;
      this.byModel.clear();
      this.nativeImageBlockedOnFreeTier = false;
    }
  }

  private getOrCreateCounter(specKey: string): ModelUsageCounter {
    let counter = this.byModel.get(specKey);
    if (!counter) {
      counter = {
        model: specKey,
        requests: 0,
        successes: 0,
        errors429: 0,
        otherErrors: 0,
        promptTokens: 0,
        outputTokens: 0,
        thinkingTokens: 0,
        totalTokens: 0,
        estimatedCostUsd: 0,
        lastUsedAt: null,
      };
      this.byModel.set(specKey, counter);
    }
    return counter;
  }

  private pruneRecentCalls(nowMs: number = Date.now()) {
    const cutoff = nowMs - 60_000;
    this.recentCalls = this.recentCalls.filter((c) => c.ts > cutoff);
  }

  startTurn(dialogueModel: string): string {
    const id = `turn-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    this.activeTurnStack.push({
      id,
      model: normalizeSpecKey(dialogueModel),
      calls: 0,
      promptTokens: 0,
      outputTokens: 0,
      thinkingTokens: 0,
      costUsd: 0,
    });
    return id;
  }

  finishTurn(turnId: string, succeeded: boolean) {
    const idx = this.activeTurnStack.findIndex((t) => t.id === turnId);
    if (idx === -1) return;
    const [bucket] = this.activeTurnStack.splice(idx, 1);
    if (!succeeded || bucket.calls === 0) return;
    const list = this.turnHistory[bucket.model] || [];
    list.push({
      calls: bucket.calls,
      promptTokens: bucket.promptTokens,
      outputTokens: bucket.outputTokens + bucket.thinkingTokens,
      costUsd: bucket.costUsd,
    });
    if (list.length > 20) list.shift();
    this.turnHistory[bucket.model] = list;
  }

  recordSuccess(
    rawModel: string,
    usageMetadata?: {
      promptTokenCount?: number;
      candidatesTokenCount?: number;
      thoughtsTokenCount?: number;
      totalTokenCount?: number;
    },
    logicalModelOverride?: string,
    isImageOutput: boolean = false
  ) {
    const nowMs = Date.now();
    this.ensureSamePacificDay(nowMs);
    this.pruneRecentCalls(nowMs);

    const specKey = normalizeSpecKey(logicalModelOverride || rawModel);
    const counter = this.getOrCreateCounter(specKey);

    const promptTokens = Number(usageMetadata?.promptTokenCount || 0);
    const outputTokens = Number(usageMetadata?.candidatesTokenCount || 0);
    const thinkingTokens = Number(usageMetadata?.thoughtsTokenCount || 0);
    const totalTokens =
      Number(usageMetadata?.totalTokenCount || 0) || promptTokens + outputTokens + thinkingTokens;
    const costUsd = estimateCallCostUsd(specKey, promptTokens, outputTokens + thinkingTokens, isImageOutput);

    counter.requests += 1;
    counter.successes += 1;
    counter.promptTokens += promptTokens;
    counter.outputTokens += outputTokens;
    counter.thinkingTokens += thinkingTokens;
    counter.totalTokens += totalTokens;
    counter.estimatedCostUsd += costUsd;
    counter.lastUsedAt = nowMs;

    this.recentCalls.push({
      ts: nowMs,
      model: specKey,
      totalTokens,
      ok: true,
    });

    if (isImageOutput && (specKey === 'gemini-3.1-flash-lite-image' || specKey === 'gemini-nano-banana-2.1')) {
      this.suspectedTier = 'paid';
      this.nativeImageBlockedOnFreeTier = false;
    }

    const activeTurn = this.activeTurnStack[this.activeTurnStack.length - 1];
    if (activeTurn) {
      activeTurn.calls += 1;
      activeTurn.promptTokens += promptTokens;
      activeTurn.outputTokens += outputTokens;
      activeTurn.thinkingTokens += thinkingTokens;
      activeTurn.costUsd += costUsd;
    }
  }

  recordError(rawModel: string, err: any, logicalModelOverride?: string) {
    const nowMs = Date.now();
    this.ensureSamePacificDay(nowMs);
    this.pruneRecentCalls(nowMs);

    const specKey = normalizeSpecKey(logicalModelOverride || rawModel);
    const counter = this.getOrCreateCounter(specKey);

    const msg = String(err?.message || err || '');
    const status = Number(err?.status || err?.code || 0);
    const is429 = status === 429 || msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED');

    counter.requests += 1;
    counter.lastUsedAt = nowMs;

    this.recentCalls.push({
      ts: nowMs,
      model: specKey,
      totalTokens: 0,
      ok: false,
    });

    if (is429) {
      counter.errors429 += 1;

      const isZeroLimit = msg.includes('limit: 0') || msg.includes('Limit: 0');
      if (isZeroLimit && (specKey === 'gemini-3.1-flash-lite-image' || specKey === 'gemini-nano-banana-2.1')) {
        this.nativeImageBlockedOnFreeTier = true;
        this.suspectedTier = 'free';
      } else if (msg.includes('free_tier')) {
        this.suspectedTier = 'free';
      }

      if (isZeroLimit) {
        // Paid-only model having limit:0 on free tier should NOT freeze text models in cooldown or overwrite text rate-limit status
      } else {
        this.lastRateLimitModel = specKey;
        this.lastRateLimitMessage = msg.slice(0, 260);
        const retryMatch = msg.match(/retry in\s*([\d.]+)s/i) || msg.match(/"retryDelay"\s*:\s*"(\d+)s"/i);
        const retrySecs = retryMatch ? Math.max(5, Math.ceil(parseFloat(retryMatch[1]))) : 60;
        if (retrySecs > 0) {
          this.cooldownUntilTs = Math.max(this.cooldownUntilTs, nowMs + retrySecs * 1000);
        }
      }
    } else {
      counter.otherErrors += 1;
      this.lastNon429Error = {
        model: specKey,
        status: status || (msg.includes('503') ? 503 : msg.includes('500') ? 500 : 0),
        message: msg.slice(0, 260),
        at: nowMs,
      };
    }
  }

  recordProbeResult(summary: string, updates?: { suspectedTier?: 'unknown' | 'free' | 'paid'; nativeImageBlocked?: boolean }) {
    this.lastProbeAt = Date.now();
    this.lastProbeSummary = summary;
    if (updates?.suspectedTier) {
      this.suspectedTier = updates.suspectedTier;
    }
    if (typeof updates?.nativeImageBlocked === 'boolean') {
      this.nativeImageBlockedOnFreeTier = updates.nativeImageBlocked;
    }
  }

  resetStats() {
    this.byModel.clear();
    this.recentCalls = [];
    this.turnHistory = {};
    this.cooldownUntilTs = 0;
    this.lastRateLimitModel = null;
    this.lastRateLimitMessage = null;
    this.lastProbeSummary = null;
    this.lastNon429Error = null;
  }

  getSnapshot(): ApiUsageSnapshot {
    const nowMs = Date.now();
    this.ensureSamePacificDay(nowMs);
    this.pruneRecentCalls(nowMs);

    const resetInfo = getNextPacificMidnightInfo(nowMs);

    const byModelObj: Record<string, ModelUsageCounter> = {};
    for (const key of Object.keys(MODEL_SPECS)) {
      byModelObj[key] = this.byModel.get(key) || {
        model: key,
        requests: 0,
        successes: 0,
        errors429: 0,
        otherErrors: 0,
        promptTokens: 0,
        outputTokens: 0,
        thinkingTokens: 0,
        totalTokens: 0,
        estimatedCostUsd: 0,
        lastUsedAt: null,
      };
    }
    for (const [key, val] of this.byModel.entries()) {
      if (!byModelObj[key]) byModelObj[key] = val;
    }

    const totals = {
      requests: 0,
      successes: 0,
      errors429: 0,
      promptTokens: 0,
      outputTokens: 0,
      thinkingTokens: 0,
      totalTokens: 0,
      estimatedCostUsd: 0,
    };
    for (const c of Object.values(byModelObj)) {
      totals.requests += c.requests;
      totals.successes += c.successes;
      totals.errors429 += c.errors429;
      totals.promptTokens += c.promptTokens;
      totals.outputTokens += c.outputTokens;
      totals.thinkingTokens += c.thinkingTokens;
      totals.totalTokens += c.totalTokens;
      totals.estimatedCostUsd += c.estimatedCostUsd;
    }

    const byModelRpm: Record<string, number> = {};
    const byModelTpm: Record<string, number> = {};
    let oldestTs = nowMs;
    for (const sample of this.recentCalls) {
      byModelRpm[sample.model] = (byModelRpm[sample.model] || 0) + 1;
      byModelTpm[sample.model] = (byModelTpm[sample.model] || 0) + sample.totalTokens;
      if (sample.ts < oldestTs) oldestTs = sample.ts;
    }

    const rpmResetSeconds =
      this.recentCalls.length > 0 ? Math.max(1, Math.ceil((oldestTs + 60_000 - nowMs) / 1000)) : 0;

    const cooldownRemainingSeconds =
      this.cooldownUntilTs > nowMs ? Math.ceil((this.cooldownUntilTs - nowMs) / 1000) : 0;

    const dialogueTurnAverages: Record<string, TurnAverageStats> = {};
    for (const modelKey of ['gemini-4-hydrogen', 'gemini-3.1-flash-lite']) {
      const spec = MODEL_SPECS[modelKey];
      const measured = this.turnHistory[modelKey] || [];
      if (measured.length > 0) {
        const sumCalls = measured.reduce((a, b) => a + b.calls, 0);
        const sumIn = measured.reduce((a, b) => a + b.promptTokens, 0);
        const sumOut = measured.reduce((a, b) => a + b.outputTokens, 0);
        const sumCost = measured.reduce((a, b) => a + b.costUsd, 0);
        dialogueTurnAverages[modelKey] = {
          measuredTurns: measured.length,
          avgCallsPerTurn: Number((sumCalls / measured.length).toFixed(1)),
          avgPromptTokensPerTurn: Math.round(sumIn / measured.length),
          avgOutputTokensPerTurn: Math.round(sumOut / measured.length),
          avgCostUsdPerTurn: sumCost / measured.length,
        };
      } else {
        const baselineCost = estimateCallCostUsd(
          modelKey,
          spec.defaultTurnInputTokens,
          spec.defaultTurnOutputTokens,
          false
        );
        dialogueTurnAverages[modelKey] = {
          measuredTurns: 0,
          avgCallsPerTurn: spec.defaultCallsPerTurn,
          avgPromptTokensPerTurn: spec.defaultTurnInputTokens,
          avgOutputTokensPerTurn: spec.defaultTurnOutputTokens,
          avgCostUsdPerTurn: baselineCost,
        };
      }
    }

    return {
      pacificDate: resetInfo.pacificDate,
      nextDailyResetIso: resetInfo.nextDailyResetIso,
      msUntilDailyReset: resetInfo.msUntilDailyReset,
      dailyResetLabel: resetInfo.dailyResetLabel,
      totals,
      rollingMinute: {
        rpmUsed: this.recentCalls.length,
        tpmUsed: this.recentCalls.reduce((s, x) => s + x.totalTokens, 0),
        rpmResetSeconds,
        byModelRpm,
        byModelTpm,
      },
      rateLimitState: {
        inCooldown: cooldownRemainingSeconds > 0,
        cooldownRemainingSeconds,
        cooldownUntilIso: cooldownRemainingSeconds > 0 ? new Date(this.cooldownUntilTs).toISOString() : null,
        lastRateLimitModel: this.lastRateLimitModel,
        lastRateLimitMessage: this.lastRateLimitMessage,
        suspectedTier: this.suspectedTier,
        nativeImageBlockedOnFreeTier: this.nativeImageBlockedOnFreeTier,
        lastProbeAt: this.lastProbeAt,
        lastProbeSummary: this.lastProbeSummary,
        lastNon429Error: this.lastNon429Error,
      },
      byModel: byModelObj,
      dialogueTurnAverages,
      modelSpecs: MODEL_SPECS,
    };
  }
}

export const apiUsageTracker = new ApiUsageTracker();
