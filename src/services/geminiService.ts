import { GameState, GameResponse, GameTemplate, Character, NarrativeEngineMode } from "../types";

export const API_OPTIONS = {
  text: [
    { id: 'gemini-4-hydrogen', name: 'Gemini 4 Hydrogen (推荐 / 全能均衡)', description: '推理能力与文笔兼备，适合复杂剧情、长文描写与日常交互。' },
    { id: 'gemini-3.1-flash-lite', name: 'Gemini 3.1 Flash Lite (最为便宜 / 极速)', description: '极低成本，适合简单对话、日常与高额度快速响应。' },
    { id: 'gemini-4-neon', name: 'Gemini 4 Neon (高阶推理 / 需付费Key)', description: '更高复杂剧情逻辑与文采上限，需已绑定计费的付费 API Key。' },
    { id: 'gemini-4-carbon', name: 'Gemini 4 Carbon (旗舰长文 / 需付费Key)', description: '旗舰级深度推理与长上下文掌控，需已绑定计费的付费 API Key。' },
    { id: 'gemini-2.5-pro', name: 'Gemini 2.5 Pro (稳定高文笔 / 需付费Key)', description: '成熟稳定的长文叙事模型，适合作为手动切换备选。' },
  ],
  image: [
    { id: 'gemini-3.1-flash-lite-svg', name: 'Gemini 3.1 Flash Lite 矢量CG (超省额度 / 免费层极速出图)', description: '调用高配额轻量模型绘制分层矢量动漫CG，成本仅为原生生图的约 1/25，免费 API Key 即可出图、几乎不撞限流。' },
    { id: 'gemini-3.1-flash-lite-image', name: 'Gemini 3.1 Flash Lite Image (原生生图 / 性价比)', description: '官方原生位图生成，需已开通计费的付费 API Key（免费层生图额度通常为 0）。' },
    { id: 'gemini-nano-banana-2.1', name: 'Gemini Nano Banana 2.1 (最高画质 / 付费Key)', description: '支持高分辨率与复杂构图，消耗配额较多，需已开通计费的付费 API Key。' },
  ]
};

export const DEFAULT_API_CONFIG = {
  mainDialogueModel: 'gemini-4-hydrogen',
  dailyEventModel: 'gemini-4-hydrogen',
  templateModel: 'gemini-4-hydrogen',
  templateModifyModel: 'gemini-4-hydrogen',
  settlementModel: 'gemini-4-hydrogen',
  fallbackTextModel: 'gemini-3.1-flash-lite',
  illustrationModel: 'gemini-3.1-flash-lite-svg',
  portraitModel: 'gemini-3.1-flash-lite-svg',
};

const MODEL_MIGRATION_MAP: Record<string, string> = {
  'gemini-3.1-pro-preview': 'gemini-4-hydrogen',
  'gemini-3-flash-preview': 'gemini-4-hydrogen',
  'gemini-3.1-flash-lite-preview': 'gemini-3.1-flash-lite',
  'gemini-3.1-flash-image-preview': 'gemini-3.1-flash-lite-image',
  'gemini-2.5-flash-image': 'gemini-3.1-flash-lite-image',
  'gemini-1.5-flash': 'gemini-4-hydrogen',
  'gemini-1.5-pro': 'gemini-4-hydrogen',
  'gemini-pro': 'gemini-4-hydrogen',
  'gemini-2.0-flash': 'gemini-4-hydrogen',
  'gemini-2.0-pro': 'gemini-4-hydrogen',
  'gemini-2.0-flash-thinking': 'gemini-4-hydrogen',
};

export const VALID_CUSTOM_MODEL_ID_REGEX = /^[a-zA-Z0-9][a-zA-Z0-9._-]{2,79}$/;

export function isDeprecatedModelId(modelId: string): boolean {
  const m = String(modelId || '').trim().toLowerCase();
  if (!m) return false;
  return (
    m === 'gemini-pro' ||
    m.startsWith('gemini-1.0') ||
    m.startsWith('gemini-1.5') ||
    m.startsWith('gemini-2.0')
  );
}

export function normalizeApiConfig(rawConfig: any) {
  const merged = { ...DEFAULT_API_CONFIG, ...(rawConfig || {}) };
  for (const key of Object.keys(DEFAULT_API_CONFIG) as Array<keyof typeof DEFAULT_API_CONFIG>) {
    const rawVal = typeof merged[key] === 'string' ? merged[key].trim() : '';
    if (!rawVal || !VALID_CUSTOM_MODEL_ID_REGEX.test(rawVal)) {
      merged[key] = DEFAULT_API_CONFIG[key];
      continue;
    }
    if (MODEL_MIGRATION_MAP[rawVal]) {
      merged[key] = MODEL_MIGRATION_MAP[rawVal];
    } else if (isDeprecatedModelId(rawVal)) {
      merged[key] = DEFAULT_API_CONFIG[key];
    } else {
      merged[key] = rawVal;
    }
  }
  return merged;
}

const KEYWORD_RESPONSES: Record<string, string> = {
  "状态": "系统提示：你当前的状态良好。体力充足，精神饱满。",
  "背包": "系统提示：你的背包里有一些基础物品，包括智能手机和一些干粮。",
  "任务": "系统提示：你当前的主线任务是探索星斗大森林，寻找合适的第一魂环。",
  "帮助": "系统提示：你可以通过输入文字与角色互动，或者选择下方的行动选项来推进剧情。在剧情模式下，角色会根据其预设轨迹行动。",
};

async function postJson<T>(url: string, body: unknown, signal?: AbortSignal): Promise<T> {
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal,
    });

    if (!response.ok) {
      let errMsg = response.statusText || 'Request failed';
      let errStatus = response.status;
      try {
        const errData = await response.json();
        if (errData?.error) errMsg = errData.error;
        if (errData?.status) errStatus = errData.status;
      } catch {
        // Ignore JSON parse error on error response
      }
      throw Object.assign(new Error(errMsg), { status: errStatus });
    }

    return await response.json() as T;
  } catch (err: any) {
    if (err?.name === 'AbortError' || signal?.aborted) {
      throw new Error('Aborted');
    }
    throw err;
  }
}

export async function modifyTemplate(
  template: GameTemplate,
  instruction: string,
  preferredModel: string = 'gemini-4-hydrogen'
): Promise<GameTemplate> {
  return postJson<GameTemplate>('/api/gemini/modify-template', {
    template,
    instruction,
    preferredModel,
  });
}

export async function generateTemplateStepByStep(
  userInput: string,
  onProgress: (stage: string, progress: number) => void,
  apiConfig: any,
  signal?: AbortSignal,
  novelInfo?: { name: string; chapter: string },
  presetPlot?: string,
  realityMode?: boolean,
  narrativeMode: NarrativeEngineMode = 'linear',
  eventImmersive: boolean = false,
  mapPrompt?: string,
  targetEventCount?: number,
  powerSystemName?: string
): Promise<GameTemplate> {
  try {
    const response = await fetch('/api/gemini/template-step-by-step', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        userInput,
        apiConfig,
        novelInfo,
        presetPlot,
        realityMode,
        narrativeMode,
        eventImmersive,
        mapPrompt,
        targetEventCount,
        powerSystemName,
      }),
      signal,
    });

    if (!response.ok) {
      let errMsg = response.statusText || 'Template generation failed';
      let errStatus = response.status;
      try {
        const errData = await response.json();
        if (errData?.error) errMsg = errData.error;
        if (errData?.status) errStatus = errData.status;
      } catch {
        // Ignore parse error
      }
      throw Object.assign(new Error(errMsg), { status: errStatus });
    }

    if (!response.body) {
      throw new Error('Streaming response not supported');
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let finalTemplate: GameTemplate | null = null;

    const processRawEvent = (rawEvent: string) => {
      if (!rawEvent.trim()) return;
      let eventName = 'message';
      const dataLines: string[] = [];

      for (const line of rawEvent.split(/\r?\n/)) {
        if (!line || line.startsWith(':')) continue;
        if (line.startsWith('event:')) {
          eventName = line.slice(6).trim();
        } else if (line.startsWith('data:')) {
          dataLines.push(line.slice(5).trim());
        }
      }

      if (dataLines.length === 0) return;
      const payload = JSON.parse(dataLines.join('\n'));

      if (eventName === 'progress') {
        onProgress(payload.stage, payload.progress);
      } else if (eventName === 'result') {
        finalTemplate = payload.template;
      } else if (eventName === 'error') {
        throw Object.assign(new Error(payload.error || 'Template generation failed'), {
          status: payload.status || 500,
        });
      }
    };

    while (true) {
      if (signal?.aborted) {
        await reader.cancel();
        throw new Error('Aborted');
      }
      const { value, done } = await reader.read();
      if (done) {
        buffer += decoder.decode();
        if (buffer.trim()) {
          for (const rawEvent of buffer.split(/\r?\n\r?\n/)) {
            processRawEvent(rawEvent);
          }
          buffer = '';
        }
        break;
      }

      buffer += decoder.decode(value, { stream: true });
      const events = buffer.split(/\r?\n\r?\n/);
      buffer = events.pop() || '';

      for (const rawEvent of events) {
        processRawEvent(rawEvent);
      }
    }

    if (!finalTemplate) {
      throw new Error('Generated template stream ended without a result');
    }

    return finalTemplate;
  } catch (err: any) {
    if (err?.name === 'AbortError' || signal?.aborted) {
      throw new Error('Aborted');
    }
    throw err;
  }
}

export async function generateTemplate(
  userInput: string,
  preferredModel: string = 'gemini-4-hydrogen',
  signal?: AbortSignal,
  novelInfo?: { name: string; chapter: string },
  presetPlot?: string,
  realityMode?: boolean,
  narrativeMode: NarrativeEngineMode = 'linear',
  eventImmersive: boolean = false,
  mapPrompt?: string,
  targetEventCount?: number,
  powerSystemName?: string
): Promise<GameTemplate> {
  return postJson<GameTemplate>(
    '/api/gemini/generate-template',
    {
      userInput,
      preferredModel,
      novelInfo,
      presetPlot,
      realityMode,
      narrativeMode,
      eventImmersive,
      mapPrompt,
      targetEventCount,
      powerSystemName,
    },
    signal
  );
}

export async function generateGameImage(
  narrative: string,
  characters: GameState['Characters'],
  customStyle: string = "",
  uncensoredMode: boolean = false,
  preferredModel: string = 'gemini-3.1-flash-lite-image',
  signal?: AbortSignal
): Promise<string> {
  const data = await postJson<{ imageUrl: string }>(
    '/api/gemini/generate-image',
    {
      narrative,
      characters,
      customStyle,
      uncensoredMode,
      preferredModel,
    },
    signal
  );
  return data.imageUrl;
}

export async function generateCharacterPortrait(
  character: GameState['Characters'][0],
  customStyle: string = "",
  uncensoredMode: boolean = false,
  preferredModel: string = 'gemini-3.1-flash-lite-image',
  signal?: AbortSignal
): Promise<string> {
  const data = await postJson<{ imageUrl: string }>(
    '/api/gemini/generate-portrait',
    {
      character,
      customStyle,
      uncensoredMode,
      preferredModel,
    },
    signal
  );
  return data.imageUrl;
}

export async function generateDailyEvent(
  activity: string,
  gameState: GameState,
  targetCharacter?: string,
  heartbeatMode: boolean = false,
  uncensoredMode: boolean = false,
  plotMode: boolean = false,
  preferredModel: string = 'gemini-4-hydrogen',
  signal?: AbortSignal,
  history: any[] = [],
  shoppingInfo?: { item: string; method: string },
  workInfo?: { content: string }
): Promise<{ narrative: string; updatedState: Partial<GameState> }> {
  return postJson<{ narrative: string; updatedState: Partial<GameState> }>(
    '/api/gemini/daily-event',
    {
      activity,
      gameState,
      targetCharacter,
      heartbeatMode,
      uncensoredMode,
      plotMode,
      preferredModel,
      history,
      shoppingInfo,
      workInfo,
    },
    signal
  );
}

export async function generateGameStep(
  userInput: string,
  currentState?: GameState,
  recentInteractions: string = "",
  heartbeatMode: boolean = false,
  longTextMode: boolean = false,
  uncensoredMode: boolean = false,
  plotMode: boolean = false,
  preferredModel: string = 'gemini-4-hydrogen',
  signal?: AbortSignal,
  writingStylePrompt?: { writingStyle?: string; customWritingStyle?: string }
): Promise<GameResponse> {
  const trimmedInput = userInput.trim();
  for (const keyword in KEYWORD_RESPONSES) {
    const keywordRegex = new RegExp(`^(?:Choice: \\[.*?\\]\\s*)?/?${keyword}$`, 'i');
    if (keywordRegex.test(trimmedInput)) {
      return {
        narrative: KEYWORD_RESPONSES[keyword],
        options: [{ id: 'A', text: '继续' }],
        saveData: currentState || ({} as GameState)
      };
    }
  }

  return postJson<GameResponse>(
    '/api/gemini/game-step',
    {
      userInput,
      currentState,
      recentInteractions,
      heartbeatMode,
      longTextMode,
      uncensoredMode,
      plotMode,
      preferredModel,
      writingStylePrompt,
    },
    signal
  );
}

export async function generateHistoryChunkSummary(
  historyEntries: any[],
  startIndex: number,
  preferredModel: string = 'gemini-4-hydrogen'
): Promise<string> {
  const data = await postJson<{ summary: string }>('/api/gemini/history-summary', {
    historyEntries,
    startIndex,
    preferredModel,
  });
  return data.summary;
}

export async function generateCharacterSettlementSummary(
  character: Character,
  historySummaries: string[],
  preferredModel: string = 'gemini-4-hydrogen',
  context?: {
    playedSnippets?: string[];
    playedMentions?: number;
    baselineAffection?: number;
    affectionDelta?: number;
    corruptionDelta?: number;
    conquestStatus?: 'conquered' | 'in_progress' | 'unconquered';
    forbiddenFutureNodes?: string[];
  }
): Promise<string> {
  const data = await postJson<{ summary: string }>('/api/gemini/character-summary', {
    character,
    historySummaries,
    preferredModel,
    context,
  });
  return data.summary;
}

export async function generateFinalSettlement(
  templateName: string,
  templateDescription: string,
  characterSummaries: any[],
  historySummaries: string[],
  preferredModel: string = 'gemini-4-hydrogen',
  auditMeta?: {
    playedTurns: number;
    totalCharacters: number;
    conqueredCount: number;
    inProgressCount: number;
    unconqueredCount: number;
    forbiddenFutureNodes?: string[];
    actualPlayedExcerpt?: string;
  }
): Promise<{
  generalSummary: string;
  score: number;
  evaluation: string;
  conqueredCount?: number;
  playedTurns?: number;
  auditNote?: string;
}> {
  return postJson<{
    generalSummary: string;
    score: number;
    evaluation: string;
    conqueredCount?: number;
    playedTurns?: number;
    auditNote?: string;
  }>(
    '/api/gemini/final-settlement',
    {
      templateName,
      templateDescription,
      characterSummaries,
      historySummaries,
      preferredModel,
      auditMeta,
    }
  );
}

export async function updateBiographies(
  gameState: GameState,
  history: any[],
  preferredModel: string = 'gemini-4-hydrogen'
): Promise<GameState> {
  return postJson<GameState>('/api/gemini/update-biographies', {
    gameState,
    history,
    preferredModel,
  });
}

export async function generateShortDialogue(
  gameState: GameState,
  targetCharacter: string,
  interactionType: string,
  userInput: string,
  plotMode: boolean = false,
  preferredModel: string = 'gemini-4-hydrogen',
  signal?: AbortSignal,
  history: any[] = [],
  extraOptions?: {
    stickerId?: string;
    sessionTranscript?: Array<{ speaker: 'player' | 'character'; text: string; stickerId?: string }>;
    isLiveCallTurn?: boolean;
    sentTxtFile?: import('../types').ChatTxtAttachment;
    sentTransfer?: { amount: number; note?: string };
  }
): Promise<{
  narrative: string;
  replyText?: string;
  replyStickerId?: string;
  replyTxtFile?: import('../types').ChatTxtAttachment;
  transferToPlayer?: { amount: number; note?: string };
  returnedPlayerTransfer?: boolean;
  minutesElapsed?: number;
  noReply?: boolean;
  noReplyReason?: string;
  appointmentNotice?: string;
  updatedState: Partial<GameState>;
}> {
  return postJson<{
    narrative: string;
    replyText?: string;
    replyStickerId?: string;
    replyTxtFile?: import('../types').ChatTxtAttachment;
    transferToPlayer?: { amount: number; note?: string };
    returnedPlayerTransfer?: boolean;
    minutesElapsed?: number;
    noReply?: boolean;
    noReplyReason?: string;
    appointmentNotice?: string;
    updatedState: Partial<GameState>;
  }>(
    '/api/gemini/short-dialogue',
    {
      gameState,
      targetCharacter,
      interactionType,
      userInput,
      plotMode,
      preferredModel,
      history,
      extraOptions,
    },
    signal
  );
}

export type QuotaTierId = 'free' | 'tier1' | 'tier2';

export interface ApiModelSpec {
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
  };
  byModel: Record<string, {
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
  }>;
  dialogueTurnAverages: Record<string, {
    measuredTurns: number;
    avgCallsPerTurn: number;
    avgPromptTokensPerTurn: number;
    avgOutputTokensPerTurn: number;
    avgCostUsdPerTurn: number;
  }>;
  modelSpecs: Record<string, ApiModelSpec>;
}

export async function fetchApiUsage(): Promise<ApiUsageSnapshot> {
  const response = await fetch('/api/gemini/usage');
  if (!response.ok) {
    throw new Error('无法获取 API 使用统计');
  }
  return await response.json() as ApiUsageSnapshot;
}

export async function resetApiUsageStats(): Promise<ApiUsageSnapshot> {
  return postJson<ApiUsageSnapshot>('/api/gemini/usage/reset', {});
}

export async function probeApiQuota(includeImageCheck: boolean = false): Promise<{
  checks: {
    hydrogen: { ok: boolean; status?: number; message?: string; tokens?: number };
    flashLite: { ok: boolean; status?: number; message?: string; tokens?: number };
    nativeImage?: { ok: boolean; status?: number; message?: string };
  };
  summary: string;
  snapshot: ApiUsageSnapshot;
}> {
  return postJson('/api/gemini/probe-quota', { includeImageCheck });
}

