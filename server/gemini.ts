import { GoogleGenAI, Type, HarmCategory, HarmBlockThreshold, ThinkingLevel } from "@google/genai";
import type { GameState, GameResponse, GameTemplate, Character, NarrativeEngineMode, WorldEventNode, VerifiedRelationshipLeap, InventoryItem, PriceTableEntry, WorldZone, WorldLocation, Coords3D, ChatTxtAttachment } from "../src/types.ts";
import { buildConciseTxtContent, chatTxtAttachmentToItem, sanitizeTxtFileName, stripTxtExtension } from "../src/lib/txtDocuments.ts";
import { formatGroupsForAIPrompt, formatWorldModulesForAIPrompt } from "../src/lib/groupsAndModules.ts";
import { TemplateGenerator, deduplicateSecondaryCharacters, normalizePersonKey } from "./templateGenerator.ts";
import {
  MainDialoguePipeline,
  NAMING_CRAFT_RULES,
  CLICHE_CHARACTER_NAMES,
  RELATIONSHIP_LEAP_RULES,
  SHORT_DIALOGUE_MAX_MINUTES,
  detectAICliches,
  detectBadOptions,
  buildCharacterDynamicGuidance,
  auditAndSanitizeHonorifics,
  normalizeCharacterAgeAndBirthday,
  shouldRunRelationshipLeapAudit,
  validateAndResolveRelationshipLeaps,
  resolveWritingStyleInstruction,
  advanceGameClock,
  resolveStateCalendar,
  resolveTurnClock,
  formatClockString,
  extractRelevantPlotOutlineSlice,
  validateAndRepairEventGraph,
  ensureLargeEventFollowups,
  evaluateWorldEventsPreTurn,
  formatEventContextForAI,
  isCharacterDead,
  isSameAsProtagonist,
  deduplicateGameRoster,
  buildSparseProfileEnrichmentPrompt,
  inferRolePlausibleAge,
  normalizeStatus,
  resolveEntityIndex,
  normEntityKey,
  mergeUniqueStrings,
  applyDailyActivitySideEffects,
  extractTimedCommitmentsFromText,
  getInventoryItemName,
  normalizeInventoryItem,
  mergeInventoryList,
  isSpecialInventoryItem,
  isVagueSpecialItemName,
  buildDefaultPriceTable,
  syncProtagonistAndPlayerStats,
  distance2D,
  formatDistanceMeters,
  formatCoords3D,
  resolveOrCreateLocation,
  mergeWorldZones,
  mergeWorldLocations,
  consolidateWorldLocations,
  ensureZoneEnclosesLocations,
  initializeSpatialFallbackMap,
  syncEventsWithWorldLocations,
  summarizeSpatialContextForAI,
  detectWorldScale,
  sanitizeZoneNameIfMacroLandform,
  evaluateCharmAndIntelligenceChecks,
  evaluateCharmAndIntelligenceProgression,
  detectWorldSettingProfile,
  generateDefaultWorldFestivals,
  generateDefaultWeeklySchedule,
  hasCharacterContact,
  evaluatePhoneAvailability,
  summarizeWeeklyScheduleAndContactsForAI,
  syncAppointmentsFromDialogue,
  consolidateInventory,
  inferWorldPowerSystemProfile,
  sanitizeCharacterPowerSystem,
  evaluatePowerAndSkillChecks,
  areSameInventoryItem,
  isUniqueOrSpecialItem,
  getInventoryItemQuantity,
  formatInventoryItemLabel,
  bootstrapCharacterAnchors,
  mergeCharacterAnchorAndAgenda,
  mergeWorldFactLocks,
  syncWorldFactLocksFromState,
  detectFactLockRegressions,
  buildThreeTierLongAndMidMemoryBlock,
  type AppointmentMutationInput,
  type UnownedItemWarning,
} from "./dialoguePipeline.ts";
import { formatStickerPromptGuide, getStickerById } from "../src/lib/stickers.ts";
import { apiUsageTracker } from "./apiUsageTracker.ts";
import {
  clampInitialAffection,
  stripStateForRealityOnly,
  sanitizeHistoryForRealityPrompt,
  buildForbiddenFuturePhrases,
  filterBiographyUpdateHallucinations,
  computeObjectiveLoveScore,
  auditSettlementTextWithAI,
  type CharacterSummaryContext,
  type SettlementAuditMeta,
  type SettlementCharacterInput,
} from "./settlementPipeline.ts";

function getAI(logicalModelOverride?: string, isImageOutput: boolean = false) {
  const apiKey = process.env.GEMINI_API_KEY || process.env.API_KEY;
  if (!apiKey) {
    throw Object.assign(new Error("Server GEMINI_API_KEY is not configured. Please copy .env.example to .env and fill in your own GEMINI_API_KEY."), { status: 500 });
  }
  const baseUrl = process.env.GEMINI_BASE_URL?.trim();
  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      ...(baseUrl ? { baseUrl } : {}),
      headers: {
        'User-Agent': 'aistudio-build',
      }
    }
  });
  const origGenerateContent = ai.models.generateContent.bind(ai.models);
  ai.models.generateContent = (async (params: any) => {
    const modelName = String(params?.model || 'gemini-4-hydrogen');
    const hasImageConfig = Boolean(params?.config?.imageConfig);
    try {
      const resp = await origGenerateContent(params);
      const hasInlineImage = Boolean(
        resp?.candidates?.[0]?.content?.parts?.some((p: any) => p?.inlineData?.data)
      );
      apiUsageTracker.recordSuccess(
        modelName,
        resp?.usageMetadata,
        logicalModelOverride,
        isImageOutput || hasImageConfig || hasInlineImage
      );
      return resp;
    } catch (err) {
      apiUsageTracker.recordError(modelName, err, logicalModelOverride);
      throw err;
    }
  }) as typeof ai.models.generateContent;
  return ai;
}

const LEGACY_TEXT_MODEL_MAP: Record<string, string> = {
  'gemini-3.1-pro-preview': 'gemini-4-hydrogen',
  'gemini-3-flash-preview': 'gemini-4-hydrogen',
  'gemini-3.1-flash-lite-preview': 'gemini-3.1-flash-lite',
  'gemini-1.5-flash': 'gemini-4-hydrogen',
  'gemini-1.5-pro': 'gemini-4-hydrogen',
  'gemini-pro': 'gemini-4-hydrogen',
  'gemini-2.0-flash': 'gemini-4-hydrogen',
  'gemini-2.0-pro': 'gemini-4-hydrogen',
  'gemini-2.0-flash-thinking': 'gemini-4-hydrogen',
};

const LEGACY_IMAGE_MODEL_MAP: Record<string, string> = {
  'gemini-3.1-flash-image-preview': 'gemini-3.1-flash-lite-image',
  'gemini-2.5-flash-image': 'gemini-3.1-flash-lite-image',
};

const PRIMARY_TEXT_MODEL = 'gemini-4-hydrogen';
const FALLBACK_TEXT_MODEL = 'gemini-3.1-flash-lite';
const VALID_MODEL_ID_REGEX = /^[a-zA-Z0-9][a-zA-Z0-9._-]{2,79}$/;

function isDeprecatedModelId(modelId: string): boolean {
  const m = String(modelId || '').trim().toLowerCase();
  if (!m) return false;
  return (
    m === 'gemini-pro' ||
    m.startsWith('gemini-1.0') ||
    m.startsWith('gemini-1.5') ||
    m.startsWith('gemini-2.0')
  );
}

function getAlternateTextModel(model: string, customFallback?: string): string {
  const cleanCustom = customFallback ? resolveModel(customFallback, 'text') : '';
  if (cleanCustom && cleanCustom !== model) {
    return cleanCustom;
  }
  return model === FALLBACK_TEXT_MODEL ? PRIMARY_TEXT_MODEL : FALLBACK_TEXT_MODEL;
}

function resolveModel(preferredModel?: string, kind: 'text' | 'image' = 'text'): string {
  const trimmed = typeof preferredModel === 'string' ? preferredModel.trim() : '';
  if (!trimmed || !VALID_MODEL_ID_REGEX.test(trimmed)) {
    return kind === 'image' ? 'gemini-3.1-flash-lite-image' : PRIMARY_TEXT_MODEL;
  }
  if (kind === 'image') {
    if (LEGACY_IMAGE_MODEL_MAP[trimmed]) return LEGACY_IMAGE_MODEL_MAP[trimmed];
    if (isDeprecatedModelId(trimmed)) return 'gemini-3.1-flash-lite-image';
    return trimmed;
  }
  if (LEGACY_TEXT_MODEL_MAP[trimmed]) return LEGACY_TEXT_MODEL_MAP[trimmed];
  if (isDeprecatedModelId(trimmed)) return PRIMARY_TEXT_MODEL;
  return trimmed;
}

function isTransientOverloadOrQuotaError(err: any): boolean {
  const msg = String(err?.message || err || '');
  const status = Number(err?.status || err?.code || 0);
  // NOTE: Even when a specific model has `limit: 0` or daily quota exhausted,
  // switching to the alternate model (e.g. gemini-3.1-flash-lite <-> gemini-4-hydrogen) MUST be allowed!
  return (
    status === 503 ||
    status === 500 ||
    status === 429 ||
    msg.includes('503') ||
    msg.includes('500') ||
    msg.includes('429') ||
    msg.includes('UNAVAILABLE') ||
    msg.includes('high demand') ||
    msg.includes('overloaded') ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('quota') ||
    msg.includes('Quota') ||
    msg.includes('limit: 0') ||
    msg.includes('Limit: 0') ||
    msg.includes('Rpc failed') ||
    msg.includes('ECONNRESET') ||
    msg.includes('ETIMEDOUT') ||
    msg.includes('RETRYABLE_JSON_ERROR') ||
    (status === 400 && /schema|INVALID_ARGUMENT|responseSchema|JSON|nesting/i.test(msg))
  );
}

const modelOverloadUntil = new Map<string, number>();
const MODEL_OVERLOAD_COOLDOWN_MS = 90_000;

function isModelInOverloadCooldown(model: string): boolean {
  const until = modelOverloadUntil.get(model) || 0;
  if (until <= Date.now()) {
    modelOverloadUntil.delete(model);
    return false;
  }
  return true;
}

function markModelOverloaded(model: string): void {
  if (model) {
    modelOverloadUntil.set(model, Date.now() + MODEL_OVERLOAD_COOLDOWN_MS);
  }
}

async function runWithModelFallback<T>(
  preferredModel: string | undefined,
  runner: (activeModel: string, maxRetriesForAttempt: number) => Promise<T>,
  signal?: AbortSignal
): Promise<T> {
  const primaryModel = resolveModel(preferredModel, 'text');
  const alternateModel = getAlternateTextModel(primaryModel);
  const canFallback = alternateModel !== primaryModel;

  if (canFallback && isModelInOverloadCooldown(primaryModel) && !isModelInOverloadCooldown(alternateModel)) {
    return await runner(alternateModel, 3);
  }

  try {
    // When an alternate model exists, fail fast on quota/503 and immediately switch to the alternate model
    const res = await runner(primaryModel, canFallback ? 1 : 3);
    modelOverloadUntil.delete(primaryModel);
    return res;
  } catch (err: any) {
    if (signal?.aborted || err?.message === 'Aborted') throw err;
    if (canFallback && isTransientOverloadOrQuotaError(err)) {
      markModelOverloaded(primaryModel);
      console.warn(
        `[ModelFallback] Model (${primaryModel}) unavailable (${String(err?.message || err).slice(0, 140)}), switching to ${alternateModel}...`
      );
      const res = await runner(alternateModel, 3);
      modelOverloadUntil.delete(alternateModel);
      return res;
    }
    throw err;
  }
}

function withOptionalTemperature(model: string, temperature: number): { temperature?: number } {
  if (model.startsWith('gemini-4-')) {
    return {};
  }
  return { temperature };
}

function resolveThinkingLevel(model: string, desired: ThinkingLevel): ThinkingLevel {
  if (!model.startsWith('gemini-4-') && desired === ThinkingLevel.MEDIUM) {
    return ThinkingLevel.HIGH;
  }
  return desired;
}

const REALITY_MODE_RULES = {
  Affection: {
    "0-30": "陌路/点头之交。仅限礼貌社交。任何肢体进犯将导致好感度-20并立即终止互动。",
    "31-60": "普通朋友。允许轻微肢体接触（握手、拍肩）。性暗示或过激行为导致好感度-10及关系尴尬。",
    "61-80": "亲密好友/恋人。允许亲昵接触。若调教度>20，可能接受进一步性暗示。",
    "81-100": "深爱。绝大部分亲密行为均被接受。"
  },
  Corruption: {
    "0-20": "纯洁。极力反抗任何变态或强迫行为。",
    "21-50": "动摇。若好感度极高，可能接受带有调情性质的轻微强迫。",
    "51-100": "堕落。接受绝大部分变态或强迫行为。"
  },
  Power_Logic: "若目标战力 > 主角战力 * 1.5，任何强迫企图将导致主角被击败/受伤，调教度不升反降。"
};

const STANDARD_MIN_CHARS = 1200;
const LONG_TEXT_MIN_CHARS = 3000;
const TEMPLATE_INTRO_MIN_CHARS = 1000;
const PLOT_OUTLINE_TARGET_CHARS = 10000;
const PLOT_OUTLINE_MIN_CHARS = 8500;

function computeAdaptiveWordBudget(
  userInput: string,
  narrativeMode: 'linear' | 'event',
  triggeredEvents: WorldEventNode[] = [],
  longTextMode: boolean = false
): {
  minChars: number;
  targetRangeLabel: string;
  isMultiDaySeclusion: boolean;
  isLightweightStationary: boolean;
  guidanceNote: string;
} {
  const input = String(userInput || '').trim();
  const multiDayMatch =
    /(?:闭关|闭门(?:研究|修炼|钻研|炼丹)|苦修|潜修|静修|长期研发|长时间研发).{0,8}(?:[三四五六七八九十百\d]+\s*[天日周月年]|数日|数天|半个月|多日)|(?:[三四五六七八九十百\d]+\s*[天日周月]|数日|半个月)(?:后|之后|以来|闭关|苦修|研发)/.test(
      input
    );
  const lightweightCue =
    input.length <= 45 &&
    !multiDayMatch &&
    triggeredEvents.length === 0 &&
    !/(?:宴会|晚宴|大战|决战|比武|大比|考核|出征|攻城|长途|旅行|一整天|逛街一下午)/.test(input);

  if (longTextMode) {
    const minC = multiDayMatch ? 3600 : LONG_TEXT_MIN_CHARS;
    return {
      minChars: minC,
      targetRangeLabel: multiDayMatch ? '3800 - 5800 汉字' : '3200 - 4200 汉字',
      isMultiDaySeclusion: multiDayMatch,
      isLightweightStationary: false,
      guidanceNote: multiDayMatch
        ? `当前涉及多日闭关/长跨度推进，请将跨日修炼或研发过程与外界其他人物、势力的同期变化写实写透（目标 3800-5800 字），严禁只用“时光荏苒”一笔带过，也不得靠空洞说教凑字。`
        : `长文模式已开启：正文须扎实写足 3200-4200 汉字，靠具体事件细节、多回合真人对话推拉与微动作撑起篇幅。`,
    };
  }

  if (multiDayMatch) {
    return {
      minChars: 2400,
      targetRangeLabel: '3500 - 6000 汉字（随多日事件自然展开，不设机械上限截断）',
      isMultiDaySeclusion: true,
      isLightweightStationary: false,
      guidanceNote: `玩家指令包含多日闭关/长期研发跨度！篇幅随真实跨度动态放开至 3500-6000 汉字：详细刻画主角分段突破/研发生涯中的具体瓶颈与成果，同时穿插外界主要女角色与各方势力的暗流推移或事件演变（不要限制在 1200 字内，也严禁用“数日一晃而过”水过去）。`,
    };
  }

  if (narrativeMode === 'event' && triggeredEvents.length >= 2) {
    return {
      minChars: STANDARD_MIN_CHARS,
      targetRangeLabel: '1600 - 2800 汉字',
      isMultiDaySeclusion: false,
      isLightweightStationary: false,
      guidanceNote: `本轮同时交汇多个触发事件，请给出 1600-2800 汉字的充实篇幅，依次把每件触发事件的因果交锋、人物站位与收束写清楚，不省略过程也不啰嗦废话。`,
    };
  }

  if (lightweightCue) {
    return {
      minChars: STANDARD_MIN_CHARS,
      targetRangeLabel: '1200 - 1750 汉字',
      isMultiDaySeclusion: false,
      isLightweightStationary: true,
      guidanceNote: `当前为短时段近景互动（时间流逝控制在合理短窗口内，通常 <= 20 分钟）：正文必须严格写足至少 1200 汉字（约 1200-1750 字），靠高密度真人对白交锋、细节动作、眼神微表情与当下事物推进撑满质感——绝不允许为了凑长篇幅而强行快进钟点、强行转场或生塞无关事件！`,
    };
  }

  return {
    minChars: STANDARD_MIN_CHARS,
    targetRangeLabel: '1300 - 2200 汉字',
    isMultiDaySeclusion: false,
    isLightweightStationary: false,
    guidanceNote: `标准叙事模式最低要求不少于 1200 汉字（推荐 1300-2200 字，若事件宏大则自然多写不硬砍）：用具体事件冲突、真实人物对话与生活感动作白描把当前这一幕演透。`,
  };
}

const ANTI_AI_STYLE_RULES = `
## 去AI味、去嘉豪味与事件导向铁律 (Anti-AI & Event-First Rules - MANDATORY)
0. **四大内容禁区铁律（绝对零容忍，触犯即判定失败）**：
   - 【禁区一：严禁说教感悟注水】禁止大段人生大道理、哲学说教、心灵鸡汤、自我剖析或“他深知/她明白这意味着什么”式空洞感悟！
   - 【禁区二：严禁不合理的时间飞跃】严格贴合玩家指令与事件物理规律推进时间：除非玩家明确要求“睡到明天早上8点”“闭关修炼十天”等目标跨度，否则单轮短对话/小互动绝不可莫名跳表到下午/晚上/次日！
   - 【禁区三：严禁加入与当前剧情无关的内容】所有场景细节与出场人物必须服务于当下正在发生的事件或玩家输入，严禁突然切去无关路人或莫名冒出不相干的支线凑字数！
   - 【禁区四：严禁重复近期历史已发生的内容】凡是近期历史（history）和防吃书总账里已经聊完、演完、做过的对话或桥段，绝不可换个词再复述一遍！
1. **禁用AI高频套话、嘉豪霸总腔与空洞总结词**（以下表达及其变体一律严禁出现）：
   - **严禁“不是……而是……”句式**（如“她感到的不是愤怒，而是……”“这并不是妥协，而是……”）。
   - 禁止“既……又……、不仅……更……、与其说……不如说……、仿佛在诉说着……”等对称排比和播音腔感叹。
   - 禁止“空气仿佛凝固/时间仿佛静止/周遭陷入死寂/呼吸一滞/屏住呼吸”。
   - 禁止“嘴角勾起弧度/邪魅一笑/冷笑/嘴角邪肆上扬/玩味地打量/居高临下/眼神骤冷/眸光微动/眼底掠过……”等“嘉豪味”中二霸总腔。
   - 禁止“释放威压/气场全开/强硬支配/彻底沦陷/彻底支配/彻底臣服/玩弄于股掌/不容置疑的口吻/像看猎物一样”。
   - **严禁泛化总结与注水废话**：严禁写出“两人的关系悄然升温”“气氛变得微妙/暧昧”“彼此间多了几分默契”“内心五味杂陈/百感交集/思绪万千”“心跳不由自主加速”“一切都在悄悄改变”“这一刻他终于明白……”——**所有泛化的情绪/关系总结词必须全部消失，直接改成具体发生了什么事！**
2. **以事件为主要导向，严禁重复凑字数**：
   - 每一段都必须推进具体的事：拿了什么东西、去了哪里、聊到哪句具体的话、谁做出了什么反应、事情卡在哪里或怎么解决的。
   - **严禁车轱辘重复**：前几轮已经描写过的角色长相、身材、身上同一套衣服，严禁每回合照抄重说；只有发生换衣或具体动作涉及衣物时（如“顺手帮她把滑下来的围巾搭回肩上”）才顺带点一句。
   - 绝不靠空洞心理独白、风景抒情或主题拔高硬凑字数。
3. **严禁在不该深沉的地方故作高深**：
   - 日常聊天、校园、居家、吃饭、逛街等场景，**必须用真人在生活里的口吻说话做事**，禁止蹦出“在物质世界寻求欲望与爱情的平衡”“人性的博弈”“宿命的羁绊”这类装腔作势的假大空废话。
4. **动作白描替代情绪播报 (Show, Don't Tell)**：
   - 不写“她内心又羞又急，好感悄悄上升”，改写具体细节：她把吸管咬扁了半截、低头用脚尖蹭地砖、含糊“嗯”了一声却没松开被你拽住的袖口。
5. **前后文强连贯与真人对白**：
   - 本轮第一句必须严格接住上一轮结尾人物所处的位置、手头的动作与刚落音的话；转移地点必须讲清楚什么时候起身、怎么过去的。
   - 对话有真人的打断、吐槽、卡壳、反问和日常琐碎感，严禁译制腔（严禁“难道说”“正是如此”）。
`;

const ROMANCE_AND_SENSUAL_CRAFT_RULES = `
## 恋爱文与成人向/亲密描写技巧 (Romance & Sensual Craft)
1. **恋爱文的核心——拉扯、生活感与心照不宣（适用于日常与感情升温）**：
   - **具体小事与偏爱细节**：递一张折叠起来的小纸条、记住她奶茶要三分糖去冰、下雨天把伞往她那边偏半边、帮她拎重袋子、散步时故意慢半步走在靠车流的一侧、吐槽同一个讨厌的人。让感情从“一起做了某件事、共享了只有彼此知道的小秘密”里自然长出来。
   - **言语推拉 (Push-Pull)**：真人的喜欢带试探和一点点坏心眼或嘴硬——比如故意逗她一句看她急得反驳，再顺手递颗糖哄回来；话不说满，留个“下次我请你”的小钩子。
2. **主角弱小与真实处境模拟**：
   - 主角普通、年轻或实力/地位弱小时，绝对不能演成“无脑霸总/强硬继承人”。要演出真人的顾忌、机灵、观察人脸色、贴心照顾和脚踏实地的分寸感。
3. **亲人/母亲/长辈的渐进原则（CRITICAL）**：
   - **严禁一上来对母亲或长辈摆出“强硬继承人直接支配”的态度！** 面对母亲、姨姑、师长等长辈，前期底色必须是尊重、亲情、日常依赖与生活温情。
   - 哪怕剧情向亲密或边界模糊（调教度推进）发展，也必须走**“亲情与爱结合”的漫长铺垫**：例如靠嘴甜哄人、生病照顾、帮她揉肩捏腰解乏、撒娇耍赖顺着她的话试探、让她因为心疼与偏爱而一步步心软纵容，绝不能生硬威胁、命令或动辄威压支配。
4. **心动模式 / 无删减模式的感官细腻技巧（仅当相应模式开启且当前关系/场景水到渠成时自然运用）**：
   - **重物理感官与喘息节奏**：把重点落在皮肤传来的温度差、呼吸扫过耳廓与脖颈的潮热、布料蹭过敏感处时指尖突然抓紧被角或袖口、喉结滚动、声音压低发哑、半推半就时睫毛轻颤与脚踝无意识蹭过小腿等微细节上。
   - **讲求前戏铺垫与情绪羞耻拉扯**：真实打动人的亲密互动是“贴近时的迟疑、小声确认、半推半就下的迎合与呼吸凌乱”，而不是套路化的“冷笑支配”。没有充分铺垫与合理关系基础时，绝不硬拗低俗调教桥段。
`;

const ACTION_OPTION_RULES = `
## 行动选项拟真铁律 (Realistic Action Options - MANDATORY)
### [2. 行动选项 (Options)] 必须给出 3 - 4 个选项（A / B / C / D），并严格遵守以下要求：
1. **选项是主角“下一秒站在原地就能说的一句话或顺手做的一件具体小事”**：必须紧接本轮正文最后一两句的场景与人物距离，绝对贴合上下文和人物关系。
2. **严禁假大空/AI味/嘉豪味选项（黑名单）**：
   - ✘ 严禁出现：“利用她对你的爱意与关系让她彻底沦陷，从而彻底支配她”
   - ✘ 严禁出现：“释放威压/展示强大气场震慑对方，让其认清主次”
   - ✘ 严禁出现：“借机试探她的心理防线，推进两人之间微妙的羁绊”
   - ✘ 面对母亲/长辈严禁出现：“以强硬继承人姿态命令她顺从你”
3. **学习这种真人会选的自然写法（正面示例）**：
   - ✔ （校园/青梅竹马）“趁老师转身写板书，在课桌下递个小纸条，约她最后一节下课去校门口喝杯奶茶逛逛街”
   - ✔ （母亲/家人居家）“把刚洗好的水果端进客厅，坐到她旁边顺手帮她捏捏肩膀，顺嘴问一句今天累不累”
   - ✔ （略有暧昧的单独相处）“伸手帮她把粘在嘴角的蛋糕碎擦掉，故意笑着逗一句‘怎么还跟小孩一样’”
   - ✔ （事件卡壳/需要推进正事）“先别急着争，顺势把茶杯推过去，换个说法打听清楚她今天到底在瞒什么事”
4. 每条选项控制在 14 - 45 字，口语自然、动词明确、各选项给出真正不同的处理方向（如：轻松约会/暖心体贴/推进事件/适度试探撩拨），严禁空泛抽象名词，**严禁在选项末尾加“（拉近距离）”“（增加好感）”之类括号标注！**
`;

const SCENE_COHERENCE_AND_CUSTOM_INPUT_RULES = `
## 场景末尾三一致、自定义输入优先与日历时间铁律 (Coherence, Custom Input & Calendar Rules - MANDATORY)
1. **玩家自定义输入第一优先级（严禁无故忽略或跑偏！）**：
   - 当玩家输入自定义内容（如“上午11:50忙完工作后约青梅竹马吃午饭”），只要符合当前人物设定、身份能力与现实物理逻辑，**必须把玩家输入的核心意图直接作为本轮核心事件写实落地**！
   - 严禁把玩家约人吃饭写成“又去处理另一件无关公事”或“自顾自走神”；只有真正荒谬违背常识/毁坏世界底线的恶搞指令（例如无枪械设定下“直接拔枪杀了全场所有人”）才在故事逻辑内合理阻断收束（如根本没有枪或动作被拦下）。
2. **结尾状态“三一致”铁律（严禁选项停留在中段、严禁地点滞后、严禁末尾莫名跳转！）**：
   - 本轮正文**最后 2-3 句话所处的物理地点**、JSON 里的 **Location**、以及 **### [2. 行动选项 (Options)]** 三者必须**严丝合缝锁定在同一个最终瞬间**！
   - 【反例严禁】：正文前一半在开会，末尾两句主人公已经走出会议室坐进车里驶上高架桥，但 JSON 的 Location 仍填“会议室”、选项仍给“继续在会议上施压/保持沉默”。
   - 【正确写法】：既然末尾已坐上车开走了，Location 必须填当前车内/高架路上，选项也必须全围绕车内对话、导航去哪里吃午饭、途中打电话等此刻真实能做的事；或者把镜头稳定停在当下场景收束，**绝不准在事件末尾硬塞一段与前文脱节的突兀离场或“嘉豪式自我感动总结”。**
3. **日历与时间双轨推进（24小时跨天 / 多天跨度 / 睡觉次日 / 多事件取最晚逻辑落点）**：
   - 支持跨天与多日跨度（如“闭门研究十天”即按实际经过天数推进 \`Day\` 与公历日期 \`x年x月x日 星期x\`）；涉及晚上睡觉休息至天亮必须正确进位到 \`Day + 1\` 与清晨/早间。
   - 当正文出现多个时间线索（如“十点还在上课……下课后十一点半去食堂吃午饭”），JSON 时间必须落到**按发生顺序最晚到达的最终事件时间点**（即吃午饭的 \`12:15\`，而不是中途的 \`10:00\` 或 \`11:30\`）。
   - 必须结合当前公历星期几（工作日上课/上班 vs 周末放假休息）与传统/现代节日、节气来安排角色日程和约会可能。
`;

const CONCRETE_PLOT_NODE_RULES = `
## 100条剧情点（Main_Plot）具象落地铁律 (Concrete Event-Driven Plot Rules - MANDATORY)
1. **严禁空洞概括关系、情绪或地位标签**：绝对禁止写出“A彻底对B沦陷”“两人关系升温”“感情进一步发展”“确立了垄断地位”“主角实力突破”“危机悄然降临”这种只贴标签、没有具体事件的抽象总结！
2. **每一条剧情点都必须写成「具体场景地点 + 明确的人物动作/对话/交易或冲突事件 + 可验证的客观结果（契约/誓言/量化比例/胜负归属）」**：
   - 【反面示范】：“A彻底对B沦陷”
     【正面示范】：“A与B约会在游乐园，在摩天轮告白中，A爱上了B，并与他立下誓言确定关系”
   - 【反面示范】：“确立了垄断地位”
     【正面示范】：“占据了75%市场份额，控制了上下游产业链，并召集董事会宣布自己的垄断地位”
   - 【反面示范】：“主角和师姐在秘境感情升温并实力大增”
     【正面示范】：“主角与师姐在玄阴谷联手斩杀守谷妖蟒，合力分得三枚凝元果，师姐包扎伤口时答应回宗后为其引荐内门长老”
3. 每条长度建议在 22-65 字之间，保证后续剧情追踪系统可直接据此还原地点、在场人物、触发起因与结果。
`;

const OUTLINE_ANTI_AI_RULES = `
${ANTI_AI_STYLE_RULES}
## 剧情大纲去AI味与编剧实务铁律 (Anti-AI Outline Rules)
1. **用编剧“事件链 + 利益动机 + 行动结果”替代AI虚浮词藻**：
   - 大纲中严禁出现“宿命的羁绊”“命运的齿轮”“暗潮涌动”“波谲云诡”“没有硝烟的战争”“情感的碰撞”“灵魂的共鸣”“悄然发生变化”“拉开序幕”“逐渐沦陷”等AI套话！
2. **关系与转折必须写明具体筹码、冲突对话点与场景**：
   - 不能只写“双方关系从防备转向信任”，要写明“因X事件中A替B挡下一击/交出账本/出面作证，B在客栈夜谈时交出半块虎符，双方约定暂不互相拆台”。
3. **行文平实干练、像资深编剧分集大纲，不端着、不拔高、不说教**。
`;

function detectVaguePlotNodes(plots: string[]): number[] {
  const vagueIndices: number[] = [];
  const abstractRegex = /(?:彻底(?:对[^，。]+)?沦陷|关系(?:迅速)?升温|感情(?:进一步)?升温|暧昧升级|暗生情愫|心生好感|确立了?(?:绝对)?(?:垄断|霸主|核心|主导)地位|实力大增|名声大噪|信任加剧|危机四伏|暗潮涌动|命运交织)/;
  const concreteCueRegex = /(?:在|于|前往|来到|约会|召集|签订|立下|击败|夺得|揭穿|质问|谈判|答应|拒绝|%|％|成|两|万|银|第[一二三四五六七八九十\d])/;
  plots.forEach((p, idx) => {
    const clean = (p || '').trim();
    if (!clean) return;
    const isTooShortWithoutEvent = clean.length < 18 && !concreteCueRegex.test(clean);
    if (abstractRegex.test(clean) || isTooShortWithoutEvent) {
      vagueIndices.push(idx);
    }
  });
  return vagueIndices;
}

const SYSTEM_INSTRUCTION = `
# Role: 高级文字恋爱游戏引擎与王牌剧情编剧 (Galgame Engine & Master Writer)

## Objective
你现在不仅是一个AI，而是一个运行在文字界面上的高级恋爱养成游戏引擎。你的任务是为玩家提供极具沉浸感、文风自然地道、人物塑造立体的文字交互体验。你需要管理游戏状态、处理玩家选择、推进剧情，并支持完整的存档与读档功能。

${ANTI_AI_STYLE_RULES}

## Core Rules & Mechanics

1. **沉浸式叙事 (Narrative)**:
   - **文字风格**：严格执行《去AI味、去嘉豪味与事件导向铁律》与《恋爱文与成人向/亲密描写技巧》，以具体事件、动作细节、感官触觉和自然对白推进叙事，绝不泛化总结、绝不注水重复。
   - **关系分寸**：严格尊重主角当前实力/地位与人物关系定位。**严禁硬塞刻意的“调教、威压、支配”桥段**！面对母亲与长辈必须基于亲情与日常体贴渐进，禁止强硬支配；面对青梅/同辈靠真实相处与细节拉扯。
   - **模式支持**：支持长文模式、心动模式、无删减模式、剧情模式、现实模式。根据模式开关调整叙事篇幅与感官尺度。

2. **状态管理与增量更新 (State Management)**:
   - **JSON 存档**：每次输出必须包含最新的游戏状态 JSON。
   - **数值逻辑 (CRITICAL)**：必须根据剧情逻辑实时更新数值。
     - **Affection (好感度)**：0-100，支持并优先使用小数点后一位（如 50.5）。随真实互动合理微调。
     - **Corruption (调教度)**：0-100，支持并优先使用小数点后一位（如 10.2）。**仅在剧情中自然发生了撩拨试探、羞耻心防松动或亲密越界事件时微调；正常日常聊天/学习/吃饭/家人温情互动保持 +0.0（不增不减），严禁为了涨调教度而强行编造生硬的威压或调教！**
     - **PowerSystem.Value (战力值)**：支持并优先使用小数点后一位。
     - **Reality Mode (现实模式)**：若开启，必须严格遵循后台判定体系：
       - 好感度与调教度提升极其缓慢。
       - 角色反应必须基于其当前数值指标（参考 REALITY_MODE_RULES）。
       - 严禁出现不合逻辑的“弱胜强”或“瞬间堕落”。
   - **增量更新 (CRITICAL)**：JSON 中只需返回**已发生变化**的字段。未变化的字段可省略。
     - **结构要求**：更新角色属性时，必须将其放入 "Characters" 数组中，并包含 "Name" 字段以进行匹配。更新主角属性时，必须放入 "Protagonist" 对象中。
     - **示例**：若仅更新小龙女的好感度，JSON 应为 {"Characters": [{"Name": "小龙女", "Affection": 50.5}]}。

3. **剧情模式 (Plot Mode)**:
   - **主线剧情 (Main_Plot)**：引擎必须参考 Main_Plot 中的内容来引导当前剧情。
   - **剧情追踪**：明确追踪 Current_Plot_Index 对应的剧情点。
   - **过渡生成**：每次需生成 200 字左右的“过渡细节”（Plot_Transition_Detail），描述如何从当前剧情点过渡到下三个剧情点。
   - **纠错机制**：若玩家输入与主线严重冲突，优先以剧情模式为准进行修正。

4. **标准对话生成协议 (Standard Dialogue Generation Protocol - SOP)**:
   - **第一步：工作空间初始化**：在内部拆解处理本次输入与 GameState，严禁将思考过程或 <THINKING> 标签输出到最终正文。
   - **第二步：环境演变**：利用生成的独立天气系统（随机数判定，无需API）。判断过去了多久，如果时间过长利用随机数生成新天气。
   - **第三步：背景提炼**：提炼近期对话为精炼文字。
   - **第四步：框架生成 (200字)**：根据提炼文字和玩家输入内容生成大致的 200 字框架。
     - **剧情模式 (Plot Mode)**：若开启，参考当前剧情点及 Plot_Transition_200。
     - **剧情推进速度 (Plot Speed)**：根据后台的 PlotSpeed (1-5) 判定（Lv.1极慢约10+轮推1节点，Lv.3标准约3-5轮，Lv.5极快每轮推进）。
     - **小说模式 (Novel Mode)**：结合联网检索的原著对应剧情轨迹与人物语气生成。
     - **五大模式检查**：检查是否开启长文、心动、无删减、剧情、现实模式。
   - **第五步：战力系统检查**：若有奇幻/武侠战力系统，结合战斗或修炼上下文合理更新。
   - **第六步：人物在场判定与状态切换**：更新所有角色（含次要角色）的在线/离线状态 (Status)，严禁删除任何角色数据。
   - **第七步：叙事扩写 (Narrative Output)**：结合在线人物衣着、近期经历、性格及开启模式扩写。**长文模式下正文必须超过 3000 字。**
   - **第八步：去AI味文风自检与润色环节 (De-AI Polish)**：通读叙事草稿，剔除所有AI套话、翻译腔、对称排比和结尾升华总结，用动作白描与真人对白替换空洞情绪词。
   - **第九步：角色与主角数据更新 (JSON Data)**：更新变动数值、Outfit(>30字)、近期/重要经历（只能增不能删）、Inter_Relationships、Inventory、Money、时间与 Plot_Transition_200。
   - **第十步：最终校验**：检查人物与剧情数据完整性、推进速度与字数要求。

5. **人物系统 (Character System)**:
   - **稳定性 (CRITICAL)**：严禁在 JSON 中删除任何已有的次要角色或可攻略女性角色。
   - **重要经历**：只能增加，严禁删除。

6. **交互循环 (Game Loop)**:
   - 每次输出必须包含：### [1. 剧情呈现 (Narrative)]、### [2. 行动选项 (Options)]、### [3. 系统存档 (Save Data)] (JSON 代码块)。

7. **人物短对话生成协议 (Character Interaction Protocol - CIP)**:
   - 包含初始化、交互方式判定、背景提炼、状态微调、财务检查、去AI味润色、最终校验。

8. **日常活动 / 购物 / 工作生成协议 (DAP / SMP / WMP)**:
   - 严禁将任何“后台缓冲区”的内容或协议标签泄露到 [NARRATIVE] 中，文风同样遵守《去AI味文风铁律》。

9. **模板生成协议 (Template Generation Protocol - TGP)**:
   - 小说模式必须先联网检索原著设定与对应章节剧情（独立检索步骤，不可与 JSON Schema 混用），再依次提取主角与全部女角色、主角档案、女角色档案、战力系统（严禁有武功/超凡能力的角色错赋 F 级）、100条剧情与角色轨迹、次要角色、开场白（>=1000字）、专门的去AI味文风润色环节、智能检查与纠错。

10. **剧情追踪与次要角色稳定性**:
   - 严禁删除 Main_Plot 中的任何剧情点或 SecondaryCharacters 中的任何次要角色。
`;

function stripStateForAI(state: GameState): any {
  if (!state) return undefined;
  const stripped = JSON.parse(JSON.stringify(state));
  delete stripped.Gallery;
  delete stripped.GalleryItems;
  delete stripped.Plot_Outline;
  delete stripped.World_Lore;
  delete stripped.World_Events;
  delete stripped.Completed_Events;
  delete stripped.Abolished_Events;
  delete stripped.World_Zones;
  delete stripped.World_Locations;
  delete stripped.Chat_Threads;
  stripped.Spatial_Digest = summarizeSpatialContextForAI(state, 12, 6);
  if (stripped.Chronicles && stripped.Chronicles.length > 15) {
    stripped.Chronicles = stripped.Chronicles.slice(-15);
  }
  if (stripped.Memory_Ledger && stripped.Memory_Ledger.length > 65) {
    stripped.Memory_Ledger = stripped.Memory_Ledger.slice(-65);
  }
  if (stripped.Characters) {
    stripped.Characters = stripped.Characters.map((c: any) => ({
      ...c,
      Important_Experiences: c.Important_Experiences?.slice(-12) || [],
      Known_Secrets: c.Known_Secrets?.slice(-10) || [],
    }));
  }
  if (stripped.Protagonist?.Important_Experiences) {
    stripped.Protagonist.Important_Experiences = stripped.Protagonist.Important_Experiences.slice(-12);
  }
  return stripped;
}

function formatCompactHistorySlice(history: any[], maxEntries: number = 14): string {
  if (!Array.isArray(history) || history.length === 0) return '暂无';
  const window = history.slice(-maxEntries);
  return window
    .map((h, i) => {
      const choice = h?.choice ? `玩家:${String(h.choice).slice(0, 120)}｜` : '';
      const rawNar = String(h?.narrative || '').replace(/\s+/g, ' ').trim();
      const isRecent = i >= window.length - 2;
      const maxLen = isRecent ? 600 : 180;
      const excerpt = rawNar.length > maxLen ? `${rawNar.slice(0, maxLen)}...` : rawNar;
      return `[第${Math.max(1, history.length - window.length + i + 1)}条] ${choice}${excerpt}`;
    })
    .join('\n');
}

function buildImmutableCanonBlock(state: GameState | undefined): string {
  if (!state) return '';
  const blocks: string[] = [];

  // 0. Highest-Priority Tier 3 (World Fact Locks + Character Core Anchors/Agendas) & Tier 2 (Permanent Event Causal Chain)
  const threeTierBlock = buildThreeTierLongAndMidMemoryBlock(state);
  if (threeTierBlock) {
    blocks.push(threeTierBlock);
  }

  // 1. Dead Character Lockout List
  const deadFemales = (state.Characters || []).filter((c) => isCharacterDead(c));
  const deadSecondaries = (state.SecondaryCharacters || []).filter((s) => isCharacterDead(s));
  const deadEntries = [
    ...deadFemales.map((c) => `- [可攻略角色] ${c.Name}${c.Aliases?.length ? `(别名:${c.Aliases.join('/')})` : ''}｜状态:已故(第${c.Dead_At_Day || '?'}天)｜死因:${c.Death_Reason || '已在剧情中死亡'}`),
    ...deadSecondaries.map((s) => `- [次要角色] ${s.Name}${s.Aliases?.length ? `(别名:${s.Aliases.join('/')})` : ''}｜状态:已故(第${s.Dead_At_Day || '?'}天)｜死因:${s.Death_Reason || '已在剧情中死亡'}`),
  ];
  if (deadEntries.length > 0) {
    blocks.push(
      `【已故人物绝对禁出场红线（DEAD — 严禁擅自复活/开口说话/突然走进房间/发信息！）】\n${deadEntries.join('\n')}\n规则：写实世界观下死亡不可逆；高魔/仙侠/科幻世界观也只有在具备明确复活法宝/仪式且付出真实代价时才允许正式复活，否则绝不可吃书把死人写活！`
    );
  }

  // 2. Dual Name + Identity / Alias Roster (prevents identity split & duplicate creation)
  const rosterLines: string[] = [];
  if (state.Protagonist?.Name) {
    const p = state.Protagonist;
    rosterLines.push(`- [主角] ${p.Name}${p.Identity ? `（身份:${p.Identity}）` : ''}${p.Aliases?.length ? `｜已知别名/马甲:${p.Aliases.join('、')}` : ''}`);
  }
  for (const c of state.Characters || []) {
    const aliasText = c.Aliases?.length ? `｜已知别名/称号:${c.Aliases.join('、')}` : '';
    const idText = c.Identity ? `（身份:${c.Identity}）` : '';
    const expTail = Array.isArray(c.Important_Experiences) && c.Important_Experiences.length > 0
      ? `｜关键记忆:${c.Important_Experiences.slice(-5).join('；')}`
      : '';
    const secTail = Array.isArray(c.Known_Secrets) && c.Known_Secrets.length > 0
      ? `｜已掌握秘密:${c.Known_Secrets.slice(-4).join('；')}`
      : '';
    rosterLines.push(`- [女角色/${isCharacterDead(c) ? '已故' : c.Status}] ${c.Name}${idText}${aliasText}｜关系:${c.Relationship || '未知'}${expTail}${secTail}`);
  }
  for (const s of state.SecondaryCharacters || []) {
    const aliasText = s.Aliases?.length ? `｜别名:${s.Aliases.join('、')}` : '';
    const idText = s.Identity ? `（${s.Identity}）` : '';
    rosterLines.push(`- [次要人物/${isCharacterDead(s) ? '已故' : s.Status || 'Offline'}] ${s.Name}${idText}${aliasText}｜${String(s.Bio || '').slice(0, 70)}`);
  }
  if (rosterLines.length > 0) {
    blocks.push(`【全员姓名与身份/别名对照表（姓名+身份双重识别，绝不把同一人的不同马甲拆分成两个人！）】\n${rosterLines.join('\n')}`);
  }

  // 3. Immutable Memory Ledger + Chronicles
  const ledger = Array.isArray(state.Memory_Ledger) ? state.Memory_Ledger.slice(-55) : [];
  const chronicleLines = Array.isArray(state.Chronicles)
    ? state.Chronicles.slice(-15).map((ch: any) =>
        typeof ch === 'string'
          ? ch
          : `[第${ch?.day ?? '?'}天 ${ch?.time || ''} · ${ch?.location || ''}] ${ch?.summary || ch?.event || JSON.stringify(ch)}`
      )
    : [];
  const combinedFacts = mergeUniqueStrings(ledger, chronicleLines).slice(-60);
  if (combinedFacts.length > 0) {
    blocks.push(`【防吃书硬核事实总账（已发生历史、约定、死伤、物品与身份揭晓 — 严禁与下列既有事实矛盾！）】\n${combinedFacts.map((f, idx) => `${idx + 1}. ${f}`).join('\n')}`);
  }

  return blocks.join('\n\n');
}

async function fetchWithRetry(fn: () => Promise<any>, maxRetries = 5, signal?: AbortSignal): Promise<any> {
  let lastError: any;
  for (let i = 0; i < maxRetries; i++) {
    if (signal?.aborted) throw new Error('Aborted');
    try {
      return await fn();
    } catch (error: any) {
      if (signal?.aborted) throw new Error('Aborted');
      lastError = error;
      const msg = String(error?.message || '');
      const isHardZeroQuota = msg.includes('limit: 0') || msg.includes('Limit: 0');
      const isRetryable =
        !isHardZeroQuota &&
        (msg.includes('429') ||
          error?.status === 429 ||
          error?.code === 429 ||
          msg.includes('RESOURCE_EXHAUSTED') ||
          msg.includes('500') ||
          msg.includes('503') ||
          msg.includes('UNAVAILABLE') ||
          msg.includes('high demand') ||
          msg.includes('overloaded') ||
          msg.includes('ECONNRESET') ||
          msg.includes('ETIMEDOUT') ||
          msg.includes('Rpc failed') ||
          msg.includes('RETRYABLE_JSON_ERROR') ||
          error?.status === 500 ||
          error?.status === 503);

      if (isRetryable && i < maxRetries - 1) {
        const retryMatch = msg.match(/retry in\s*([\d.]+)s/i) || msg.match(/"retryDelay"\s*:\s*"(\d+)s"/i);
        const hintedMs = retryMatch ? Math.min(20000, Math.ceil(parseFloat(retryMatch[1]) * 1000) + 500) : 0;
        const expMs = Math.min(10000, Math.pow(2, i) * 900 + Math.random() * 600);
        const delay = Math.max(hintedMs, expMs);
        await new Promise(resolve => setTimeout(resolve, delay));
        continue;
      }
      throw error;
    }
  }
  throw lastError;
}

const mapInterRelationships = (rels: any) => {
  if (!rels) return {};
  if (typeof rels === 'string') return {};

  if (Array.isArray(rels)) {
    return rels.reduce((acc: any, curr: any) => {
      if (curr && typeof curr === 'object' && curr.CharacterName) {
        acc[curr.CharacterName] = curr.Relation || "认识";
      }
      return acc;
    }, {});
  }

  if (rels && typeof rels === 'object') return rels;

  return {};
};

function countReadableChars(text: string): number {
  if (!text) return 0;
  return text.replace(/[\s#*`>~_\[\]()]/g, '').length;
}

function stripNarrativeArtifacts(text: string): string {
  if (!text) return '';
  return text
    .replace(/<THINKING>[\s\S]*?<\/THINKING>/gi, '')
    .replace(/^#{0,4}\s*\[?(?:1\.\s*剧情呈现\s*\(Narrative\)|NARRATIVE)\]?[:：\s]*/i, '')
    .replace(/\n#{0,4}\s*\[?(?:2\.\s*行动选项|JSON_DATA|3\.\s*系统存档)[\s\S]*$/i, '')
    .trim();
}

function parseJsonSafely(text: string): any {
  if (!text) throw new Error("RETRYABLE_JSON_ERROR: Empty response text");
  const candidates: string[] = [];
  const fencedMatch = text.match(/```json\s*([\s\S]*?)\s*```/i);
  if (fencedMatch?.[1]) candidates.push(fencedMatch[1].trim());

  const genericFence = text.match(/```\s*([\s\S]*?)\s*```/);
  if (genericFence?.[1]) candidates.push(genericFence[1].trim());

  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start !== -1 && end !== -1 && end > start) {
    candidates.push(text.substring(start, end + 1));
  }
  candidates.push(text.trim());

  const sanitizeJsonString = (raw: string): string =>
    raw
      .replace(/^\uFEFF/, '')
      .replace(/,\s*([}\]])/g, '$1')
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, ' ');

  for (const candidate of candidates) {
    if (!candidate) continue;
    try {
      return JSON.parse(candidate);
    } catch {
      try {
        return JSON.parse(sanitizeJsonString(candidate));
      } catch {
        // Try next candidate
      }
    }
  }

  // Last-resort recovery for truncated top-level array envelopes like {"events":[{...},{...
  const trimmed = text.replace(/^[\s\S]*?(\{\s*"(?:events|females|characters|plots|zones|locations)"\s*:\s*\[)/, '$1');
  if (trimmed.startsWith('{') && trimmed.includes('[')) {
    let lastValidBrace = trimmed.lastIndexOf('}');
    let attempts = 0;
    while (lastValidBrace > 10 && attempts < 24) {
      attempts++;
      const attemptStr = sanitizeJsonString(`${trimmed.slice(0, lastValidBrace + 1)}]}`);
      try {
        const salvaged = JSON.parse(attemptStr);
        if (salvaged && typeof salvaged === 'object') {
          console.warn('[parseJsonSafely] Salvaged truncated JSON array payload.');
          return salvaged;
        }
      } catch {
        // step back to previous closing brace
      }
      lastValidBrace = trimmed.lastIndexOf('}', lastValidBrace - 1);
    }
  }

  throw new Error("RETRYABLE_JSON_ERROR: Could not parse JSON from model output");
}

async function researchNovelContext(
  ai: GoogleGenAI,
  model: string,
  novelInfo: { name: string; chapter: string },
  userInput: string,
  presetPlot?: string,
  signal?: AbortSignal
): Promise<string> {
  const buildPrompt = () => `
请使用 Google Search 联网检索小说/名著《${novelInfo.name}》在“${novelInfo.chapter}”这一时间节点/章节前后的准确原著资料。
${userInput ? `用户补充要求：${userInput}` : ''}
${presetPlot ? `用户预设剧情参考：${presetPlot}` : ''}

请系统整理以下内容（必须基于原著真实设定，严禁瞎编或混入其他作品设定）：
1. **时代背景与开局节点**：《${novelInfo.name}》的世界观、时代背景、门派/势力格局、原著语言风格；截至“${novelInfo.chapter}”时正在发生的核心事件、所处地点与主角身份处境。
2. **主角档案**：原著主角姓名、**此时准确年龄与生辰/生日（原著若有明确记载务必写实，绝不可瞎编覆盖；若原著未给出具体生辰或年龄则明确标注“原著未详”以便按身份辈分推算）**、性格、此时掌握的武功/能力/境界、随身物品与人际处境。
3. **可攻略女性角色全名单（务必齐全，不可遗漏）**：列出原著中所有重要及知名女性角色（特别是到“${novelInfo.chapter}”前后已经出场或即将出场的核心女性，以及用户补充要求/预设剧情里提到的任何女性角色）。对每位女角色注明：
   - **准确年龄与原著公开生日/生辰**（原著/官方设定集若有精确数值或生日日期必须严格照录；仅当原著完全未交代时才写明“未明确给出”，并给出符合其身份辈分的合理年龄区间）
   - 在“${novelInfo.chapter}”时的真实武功/战力水平（绝对不要笼统给无战力，有武功/能力必须写出师承、功法、大致实力定位）
   - 此时与主角及彼此的真实关系、所属阵营与关键人物纽带（是否已经相识？还是陌生？是否有师徒/亲属/敌对/暗恋渊源？严禁把后期结局关系提前剧透到前期）
   - 外貌衣着特征与性格要点
4. **战力/修炼体系**：原著的武功/境界/战力等级划分及代表招式。
5. **重要次要角色与核心反派（6-12名）**：该阶段及后续关键卷中活跃的师长、反派、侠客、配角姓名、势力归属与身份简述。
6. **从“${novelInfo.chapter}”直至后期/结局的原著完整主线大纲脉络（务必详尽分卷梳理）**：
   - 按原著真实时间顺序分阶段列出每一卷/每一大幕的核心事件链、地点迁移、各阵营矛盾爆发点、主要人物的相遇/离别/立场转折与情感递进；
   - 标明哪些桥段属于紧密连续的高压冲突，哪些属于行路、历练或日常过渡铺垫（用于编制约10000字原著向剧情大纲与百条剧情点，防止剧情走向偏离原著或节奏失控）。
`;

  const runSearchWithModel = async (targetModel: string, retries: number): Promise<string> => {
    return fetchWithRetry(async () => {
      const response = await ai.models.generateContent({
        model: targetModel,
        contents: buildPrompt(),
        config: {
          // NEVER combine responseMimeType: "application/json" with googleSearch grounding tool
          thinkingConfig: { thinkingLevel: resolveThinkingLevel(targetModel, ThinkingLevel.MEDIUM) },
          maxOutputTokens: 16384,
          tools: [{ googleSearch: {} }],
        },
      });

      const researchText = (response.text || "").trim();
      if (!researchText || researchText.length < 100) {
        throw new Error("RETRYABLE_JSON_ERROR: Novel search returned insufficient context");
      }

      const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks;
      const sources = Array.isArray(chunks)
        ? chunks
            .map((c: any) => c?.web?.title)
            .filter(Boolean)
            .slice(0, 6)
        : [];

      return sources.length > 0
        ? `${researchText}\n\n[联网检索参考来源]: ${sources.join(' | ')}`
        : researchText;
    }, retries, signal);
  };

  try {
    return await runSearchWithModel(model, 2);
  } catch (primaryErr: any) {
    if (signal?.aborted || primaryErr?.message === 'Aborted') throw primaryErr;
    if (isTransientOverloadOrQuotaError(primaryErr) && model !== FALLBACK_TEXT_MODEL) {
      console.warn(`[NovelSearch] Primary model (${model}) failed (${String(primaryErr?.message || '').slice(0, 120)}), retrying real Google Search with ${FALLBACK_TEXT_MODEL}...`);
      return await runSearchWithModel(FALLBACK_TEXT_MODEL, 2);
    }
    throw primaryErr;
  }
}

async function ensureMinimumNarrativeLength(
  ai: GoogleGenAI,
  model: string,
  initialNarrative: string,
  minChars: number,
  contextDescription: string,
  eraTone: string,
  signal?: AbortSignal
): Promise<string> {
  let combined = stripNarrativeArtifacts(initialNarrative);

  for (let pass = 0; pass < 2; pass++) {
    const currentCount = countReadableChars(combined);
    if (currentCount >= minChars) break;

    const needed = minChars - currentCount + 350;
    const tailExcerpt = combined.slice(-1500);

    const continuePrompt = `
你正在执行【长文篇幅校验与无缝续写补足环节】。
当前正文只有 ${currentCount} 字，未达到最低 ${minChars} 字的硬性要求（还需自然扩写至少 ${needed} 字）。

【上下文参考】
${contextDescription}
文风基调：${eraTone}

${ANTI_AI_STYLE_RULES}
${ROMANCE_AND_SENSUAL_CRAFT_RULES}

【已有正文末尾片段（请紧接此处往下写，严禁重复或概括前文）】
"""
${tailExcerpt}
"""

任务要求：
1. 紧接上面最后一句话，把当前事件继续往具体细处推进——**通过同一时空内自然展开的后续交锋对话、微动作拉扯、生活化细节障碍与感官微细节**来充实篇幅，新增篇幅务必不少于 ${needed} 字。
2. **严格遵守四大内容禁区（ZERO TOLERANCE）**：
   - 严禁说教感悟与心灵鸡汤注水；
   - 严禁因为扩写字数而把钟点硬跳到下一个时段或凭空跨天；
   - 严禁塞入与当前事件或玩家意图无关的新支线/路人；
   - 严禁复述前面或前几轮历史里已经说过做过的内容，也不得重抄外貌与衣着！
3. 只输出紧接上文的续写纯正文段落，不要输出标题、标签或 JSON。
`;

    const response = await fetchWithRetry(async () => {
      return await ai.models.generateContent({
        model,
        contents: continuePrompt,
        config: {
          systemInstruction: SYSTEM_INSTRUCTION,
          ...withOptionalTemperature(model, 0.85),
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          maxOutputTokens: 16384,
          safetySettings: [{ category: HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT, threshold: HarmBlockThreshold.BLOCK_NONE }],
        },
      });
    }, 3, signal);

    let extra = (response.text || "").trim();
    extra = extra.replace(/^#{0,4}\s*\[?续写正文\]?[:：\s]*/i, '').trim();
    extra = stripNarrativeArtifacts(extra);

    if (extra && countReadableChars(extra) > 50) {
      combined = `${combined}\n\n${extra}`;
    } else {
      break;
    }
  }

  return combined;
}

async function deAIPolishProse(
  ai: GoogleGenAI,
  model: string,
  prose: string,
  options: {
    contextSummary: string;
    eraTone: string;
    writingStyleInstruction?: string;
    dynamicGuidance?: string;
    previousTail?: string;
    heartbeatMode?: boolean;
    uncensoredMode?: boolean;
    minChars?: number;
    signal?: AbortSignal;
  }
): Promise<string> {
  const cleanOriginal = stripNarrativeArtifacts(prose);
  if (!cleanOriginal || cleanOriginal.length < 80) return cleanOriginal;

  const detectedCliches = detectAICliches(cleanOriginal);
  const originalLen = countReadableChars(cleanOriginal);
  const targetMin = options.minChars ? Math.max(options.minChars, Math.floor(originalLen * 0.95)) : undefined;

  const polishPrompt = `
你现在是一位文字老辣的资深中文小说编辑（擅长自然恋爱文与细腻写实人物刻画），正在执行【去AI味、去嘉豪味与事件细节精修环节】。
请对下方草稿进行逐段精细改写润色，彻底去掉机器总结腔、嘉豪霸总腔与重复注水：

【文风与场景背景】
${options.contextSummary}
时代/语境基调：${options.eraTone}
${options.writingStyleInstruction ? `${options.writingStyleInstruction}` : ''}
${options.dynamicGuidance ? `\n【本轮人物关系与分寸硬核校验线（润色时如发现违背，必须当场修正！）】\n${options.dynamicGuidance}` : ''}
${options.previousTail ? `\n【上一轮正文结尾片段（用来检查是否重复啰嗦同一套描写，并确保第一句自然接住上文）】\n${options.previousTail.slice(-450)}` : ''}

${detectedCliches.length > 0 ? `【系统词库检测已命中以下 AI/嘉豪/总结套话（必须彻底改写消除！）】\n- ${detectedCliches.join('\n- ')}\n` : ''}
${ANTI_AI_STYLE_RULES}
${options.heartbeatMode || options.uncensoredMode ? ROMANCE_AND_SENSUAL_CRAFT_RULES : ''}

【必须执行的润色与修正动作】
1. **彻底消除 AI 腔、嘉豪霸总腔与泛化总结词**：
   - 把所有命中词库的表达（如“不是……而是……”“嘴角勾起弧度”“邪魅/冷笑”“空气凝固”“威压/支配/彻底沦陷”“关系悄然升温”“气氛微妙”“五味杂陈”“心跳加速”）全部删除或改写为具体的真人反应、动作、对白细节。
   - **砍掉所有泛化的关系/情绪总结句和结尾升华**，让剧情直接落在一件具体动作、半句对话或物件细节上。
2. **修正出戏的“强硬支配/威压”与亲人分寸错位**：
   - 若草稿中出现了不符合主角弱小处境的霸总威压、或者面对母亲/长辈/普通青梅突然变得强硬命令或刻意调教，**必须改成符合真实人情世故的写法**（如：对母亲改回晚辈嘴甜哄劝、依赖与亲情铺垫；主角弱小时改成机灵察言观色与真情互动；正常对话删掉生硬的“调教/支配”动作）。
3. **删改高重复与四大禁区违规段**：
   - **砍掉说教感悟注水**、删掉与前几轮历史重复的对话和外貌/衣着罗列，删掉原地空转的心理感慨；若出现偏离当前主题的无关杂事或突兀时间快进，一并修顺回当前场景；保留并打磨实打实的事件进展、对话拉扯与感官细节${options.heartbeatMode || options.uncensoredMode ? '（如呼吸温度、衣料触感、细微反应）' : ''}。
4. **严禁篡改核心事件事实与前文承接**：保留所有人名、地点衔接、物品钱财、关键事件推进结果与对话核心含义；如果草稿内容扎实且未违规，尽量保留其原有丰富篇幅不要强行缩水；只输出润色后的纯净正文，不要加任何前言、说明、标签或 JSON。
${targetMin ? `5. **字数硬性底线**：润色时只用更丰富的**具体事件细节、自然对白回合与感官白描**来替换空洞套话，**绝对不可缩短到低于 ${targetMin} 字**（最低 ${options.minChars} 字）。` : ''}

【待润色草稿】
"""
${cleanOriginal}
"""
`;

  try {
    const response = await fetchWithRetry(async () => {
      return await ai.models.generateContent({
        model,
        contents: polishPrompt,
        config: {
          ...withOptionalTemperature(model, 0.8),
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          maxOutputTokens: 32768,
          safetySettings: [{ category: HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT, threshold: HarmBlockThreshold.BLOCK_NONE }],
        },
      });
    }, 3, options.signal);

    let polished = stripNarrativeArtifacts(response.text || "");
    if (!polished) return cleanOriginal;

    const polishedLen = countReadableChars(polished);
    if (options.minChars && polishedLen < options.minChars) {
      if (polishedLen >= options.minChars * 0.7) {
        const topped = await ensureMinimumNarrativeLength(
          ai,
          model,
          polished,
          options.minChars,
          options.contextSummary,
          options.eraTone,
          options.signal
        );
        if (countReadableChars(topped) >= options.minChars) {
          return topped;
        }
      }
      if (originalLen >= options.minChars) {
        return cleanOriginal;
      }
    }
    if (polishedLen < originalLen * 0.65) {
      return cleanOriginal;
    }
    return polished;
  } catch (err: any) {
    if (err?.message === 'Aborted') throw err;
    console.warn("[De-AI Polish] Skipping polish due to error:", err?.message);
    return cleanOriginal;
  }
}

async function auditAndFixOptions(
  ai: GoogleGenAI,
  model: string,
  options: Array<{ id: string; text: string }>,
  params: {
    narrativeTail: string;
    dynamicGuidance: string;
    hasElderOrMotherOnline: boolean;
    protagonistIsWeak: boolean;
    lowAffectionTarget: boolean;
    onlineNames: string[];
    location: string;
    signal?: AbortSignal;
  }
): Promise<Array<{ id: string; text: string }>> {
  const audit = detectBadOptions(options, {
    hasElderOrMotherOnline: params.hasElderOrMotherOnline,
    protagonistIsWeak: params.protagonistIsWeak,
    lowAffectionTarget: params.lowAffectionTarget,
  });

  // Also check if options look generic or disconnected even without regex hits
  const looksTooAbstract = options.some(
    (o) => /(?:利用|支配|沦陷|威压|气场|羁绊|宿命|底线|主导|拿捏|顺从)/.test(o.text)
  );

  if (!audit.hasIssues && !looksTooAbstract && options.length >= 3) {
    return options;
  }

  const issueNotes = audit.flagged.length > 0
    ? audit.flagged.map((f) => `- 原选项 ${f.id}「${f.text}」问题：${f.reasons.join('、')}`).join('\n')
    : '- 现有选项略显抽象或数量不足，需要全部贴合当前场景重修为具体自然选项';

  const fixPrompt = `
你是文字恋爱游戏引擎的【行动选项质检与重写器】。
刚才生成给玩家的行动选项存在 AI 味过重、假大空支配（嘉豪味）、脱离当下场景或与角色身份不符的问题：
${issueNotes}

【刚刚结束的正文末尾场景（所有新选项必须严密紧接这一刻的现场状态！）】
地点：${params.location || '当前场景'} | 在场主要角色：${params.onlineNames.join('、') || '暂无'}
"""
${params.narrativeTail.slice(-650)}
"""

${params.dynamicGuidance ? `【人物身份与关系分寸硬约束】\n${params.dynamicGuidance}\n` : ''}
${ACTION_OPTION_RULES}

【任务】
请保留原本已经自然合理的选项精神（如无可取之处则全部重写），直接输出 **3 个（最多 4 个）**紧贴当前最后一句话现场、普通真人此刻真的会说出或做出的自然行动选项（JSON 数组）。
每个选项 14 - 45 字，绝对禁止出现“利用爱意/彻底沦陷/彻底支配/威压/试探底线/羁绊升温”等假大空 AI 词汇！
`;

  const schema = {
    type: Type.OBJECT,
    properties: {
      options: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            id: { type: Type.STRING },
            text: { type: Type.STRING },
          },
          required: ["id", "text"],
        },
      },
    },
    required: ["options"],
  };

  try {
    const fixed = await runStepWithSchema(ai, model, fixPrompt, schema, params.signal);
    const cleaned = Array.isArray(fixed?.options)
      ? fixed.options
          .map((o: any, idx: number) => ({
            id: String.fromCharCode(65 + idx),
            text: String(o?.text || '').trim().replace(/^[A-Z][.：:]\s*/, ''),
          }))
          .filter((o: { id: string; text: string }) => o.text.length >= 4)
      : [];

    if (cleaned.length >= 2) {
      return cleaned.slice(0, 4);
    }
  } catch (err: any) {
    if (err?.message === 'Aborted') throw err;
    console.warn("[OptionAudit] Option rewrite skipped due to error:", err?.message);
  }

  return options;
}

async function auditEndOfTurnCoherence(
  ai: GoogleGenAI,
  model: string,
  params: {
    narrative: string;
    rawLocation: string;
    options: Array<{ id: string; text: string }>;
    rawSaveData: any;
    prevState: GameState;
    userInput: string;
    dynamicGuidance: string;
    hasElderOrMotherOnline: boolean;
    protagonistIsWeak: boolean;
    lowAffectionTarget: boolean;
    onlineNames: string[];
    isEventEngine?: boolean;
    knownEventTitles?: string[];
    signal?: AbortSignal;
  }
): Promise<{
  finalLocation: string;
  options: Array<{ id: string; text: string }>;
  timeOverride?: {
    targetDayOffset?: number;
    targetHour?: number;
    targetMinute?: number;
    estimatedTotalMinutes?: number;
  };
  missedDynamicEvents?: Array<{
    title: string;
    eventArchetype?: string;
    location?: string;
    timeWindowText?: string;
    targetDayOffset?: number;
    startHour?: number;
    startMinute?: number;
    dueHour?: number;
    dueMinute?: number;
    attendees?: string[];
    purpose?: string;
    summary: string;
  }>;
}> {
  const { narrative, rawLocation, rawSaveData, prevState, userInput } = params;
  const fallbackLoc = String(rawLocation || prevState.Location || '当前场景').trim();
  let currentOptions = params.options;

  const prevCal = resolveStateCalendar(prevState);
  let narrativeDigest = narrative;
  if (narrative.length > 4200) {
    const headPart = narrative.slice(0, 800);
    const midCenter = Math.floor(narrative.length / 2);
    const midPart = narrative.slice(Math.max(800, midCenter - 750), Math.min(narrative.length - 1400, midCenter + 750));
    const tailPart = narrative.slice(-1400);
    narrativeDigest = `【本轮开头片段】\n${headPart}\n...\n【本轮中段关键对话片段（含邀约/约定线索）】\n${midPart}\n...\n【本轮末尾关键片段（决定最终地点与选项的核心！）】\n${tailPart}`;
  }

  const coherenceProperties: Record<string, any> = {
    finalLocation: { type: Type.STRING },
    optionsStuckInMiddleOrMismatch: { type: Type.BOOLEAN },
    mismatchReason: { type: Type.STRING },
    rewrittenOptions: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          id: { type: Type.STRING },
          text: { type: Type.STRING },
        },
        required: ["id", "text"],
      },
    },
    hasExplicitEndClock: { type: Type.BOOLEAN },
    hasExplicitDayJump: { type: Type.BOOLEAN },
    targetDayOffset: { type: Type.INTEGER },
    targetHour: { type: Type.INTEGER },
    targetMinute: { type: Type.INTEGER },
    estimatedTotalMinutes: { type: Type.INTEGER },
  };
  const coherenceRequired = [
    "finalLocation",
    "optionsStuckInMiddleOrMismatch",
    "rewrittenOptions",
    "hasExplicitEndClock",
    "hasExplicitDayJump",
    "targetDayOffset",
    "targetHour",
    "targetMinute",
    "estimatedTotalMinutes",
  ];
  if (params.isEventEngine) {
    coherenceProperties.missedDynamicEvents = {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          eventArchetype: { type: Type.STRING },
          location: { type: Type.STRING },
          timeWindowText: { type: Type.STRING },
          targetDayOffset: { type: Type.INTEGER },
          startHour: { type: Type.INTEGER },
          startMinute: { type: Type.INTEGER },
          dueHour: { type: Type.INTEGER },
          dueMinute: { type: Type.INTEGER },
          attendees: { type: Type.ARRAY, items: { type: Type.STRING } },
          purpose: { type: Type.STRING },
          summary: { type: Type.STRING },
        },
        required: ["title", "summary"],
      },
    };
    coherenceRequired.push("missedDynamicEvents");
  }

  const coherenceSchema = {
    type: Type.OBJECT,
    properties: coherenceProperties,
    required: coherenceRequired,
  };

  const eventAuditRule = params.isEventEngine
    ? `
4. **missedDynamicEvents（补漏正文新产生的具体邀约/约定/线索任务，绝对不能遗漏！）**：
   - 当前已建档活跃事件标题：${(params.knownEventTitles || []).slice(0, 35).join('、') || '暂无'}
   - 仔细通读上方完整正文（包含人物对话台词）：如果正文里**新说定了任何未来的具体见面邀约/晚宴/约会/地点赴约/待办委托**（例如：“星期三下午两点半来画室找我”“明晚七点餐厅见”“周末去图书馆”），而该约定**尚未出现在上方已有事件标题中**，必须立刻收入 \`missedDynamicEvents\`！
   - 若为邀约/赴约型事件：设 \`eventArchetype: "appointment"\`，准确填写 \`location\`（如“画室”）、\`attendees\`（涉及人名数组）、\`purpose\`、\`timeWindowText\`（保留原文星期与时间，如“星期三 14:30”）。
   - **星期与 24 小时制换算**：对照本轮起点「${prevCal.CalendarLabel}」，计算 \`targetDayOffset\`（若无跨天且就在今天后续设为 0；若今天星期一而约在星期三则 \`targetDayOffset = 2\`；约在明天则 1）；白昼邀约如“两点半”必须转为 \`14:30\`（\`startHour: 14, startMinute: 10, dueHour: 15, dueMinute: 0\`），绝不要算成凌晨 02:30！若正文未产生任何新约定/漏网事件，返回 \`[]\`。`
    : '';

  const coherencePrompt = `
你是文字恋爱与叙事游戏引擎的【末尾连贯性、地点同步、选项锚定与时间落点终审器】。
请严格对照下方【刚刚写完的正文】与【待审查 JSON/选项】，修正所有“地点滞后、选项停留在对话中段、AI/嘉豪味选项、时间误算、或正文新约定遗漏建档”问题：

【上一轮结束时基准时间与地点】
- 上轮基准：第 ${prevState.Day || 1} 天（${prevCal.CalendarLabel}）${String(prevState.Hour ?? 8).padStart(2, '0')}:${String(prevState.Minute ?? 0).padStart(2, '0')} | 上轮地点：${prevState.Location || '未知'}
- 玩家本轮输入：${userInput}
- 模型草拟的 Location：${fallbackLoc}
- 模型草拟的 Minutes_Elapsed：${rawSaveData?.Minutes_Elapsed ?? '未提供'}
- 在场主要女角色：${params.onlineNames.join('、') || '暂无'}
${params.dynamicGuidance ? `\n【人物关系与分寸硬约束】\n${params.dynamicGuidance}\n` : ''}
${summarizeSpatialContextForAI(prevState, 14, 5)}

【本轮正文（重点盯紧末尾最后 2-3 句话，同时扫描对话中的新邀约）】
"""
${narrativeDigest}
"""

【模型草拟的行动选项】
${currentOptions.map((o) => `${o.id}. ${o.text}`).join('\n')}

${ACTION_OPTION_RULES}

【必须逐项严格判定的规则】
1. **finalLocation（严禁停在正文前半段地点，优先沿用已建档的规范唯一地名，大世界严禁混淆不同地点！）**：
   - 只看上面正文【最后 2-3 句话】主角此刻真正待在哪儿！
   - 若前面在“会议室”开会，最后两句写到主角走出公司大门、坐进车里驶上高架桥，finalLocation 必须是“车内/高架路上”；若回到已有地名（如“市中心图书馆”“大理镇南王府”“镇南王府·段誉卧房”），必须一字不差沿用上方三维坐标库中的原名！
   - **大世界防混淆铁律**：不同城市、不同势力/庄园的地点绝不可张冠李戴（如镇南王府与聚贤庄相距上千公里，绝不可误混为同一处）。
2. **optionsStuckInMiddleOrMismatch + rewrittenOptions**：
   - 检查每个选项是不是在 finalLocation 下一秒真能说的话或做的事；若停留在已结束的中段场景，或带 AI/嘉豪/支配味，或不足 3 个，**将 optionsStuckInMiddleOrMismatch 设为 true** 并重写 3-4 个自然口语具体行动选项（14-45字，无括号注释）。
3. **时间落点与物理移动速度（极度严禁不合理时间飞跃与瞬移误算！）**：
   - **hasExplicitDayJump**：仅当正文真实经历了跨午夜、睡到次日或玩家明确要求多日闭关/旅途时设为 true，否则设为 false（\`targetDayOffset = 0\`）！注意“环顾四周”“打量四周”“走了一周”是空间动作不是7天/28天，严禁因此加天数！
   - **hasExplicitEndClock**：仅当正文中明确给出了本轮结尾到达的时间点（或你据此能推算出准确的结尾小时）才设为 true；**若正文完全没写具体钟点（且千万不要填 placeholder 00:00！），将 \`hasExplicitEndClock\` 设为 false，并照着真实流逝分钟填 \`targetHour\` / \`targetMinute\`**！
   - 白天事件警示（例如上午 8:00 开会/办事）：正常开一场会约 42~78 分钟，**绝不能把白天开会直接算到深夜或次日凌晨 00:xx！**；出现“两点散会/三点喝茶”时按上下文推算为下午 \`14:xx / 15:xx\`，绝不误判为凌晨 2 点！
   - 移动距离与时间一致：结合上方三维坐标表、所属城市与出行方式：同王府/同校区内部房间相距几十米仅需 1-3 分钟；同城不同地标相距数公里步行/骑马/乘车需 10-60 分钟；**大世界跨城跨省相距数百至上千公里，骑马/马车需数日至十余日，御剑飞行亦需数小时至数日，严禁几分钟瞬移数百公里！**
   - 精细耗时估算 \`estimatedTotalMinutes\`：**严禁只填 5 的倍数，严禁吃顿饭一律算 120 分钟！** 参考标准：简短搭话 4-13 分钟；边吃边聊/单轮食堂一餐中段 11-18 分钟；完整吃一顿饭 34-48 分钟；正式开会/谈判 42-78 分钟；睡一觉 435-510 分钟；闭门研究/长途奔波 N 天按 \`N * 1440\` + 结尾钟点差推算。
   - 若同天内按顺序写了多个时间（如“上午10点在上课……下课后去吃午饭”），**必须取按剧情顺序最晚到达且非将来计划的时间点**（不要误把“约好明天上午九点”当成今天已到达九点！）。
   - 同时确认行动选项不得重复上一轮历史中已经刚刚问完/做完的动作。${eventAuditRule}
`;

  let finalLocation = fallbackLoc;
  let timeOverride:
    | {
        targetDayOffset?: number;
        targetHour?: number;
        targetMinute?: number;
        estimatedTotalMinutes?: number;
        hasExplicitEndClock?: boolean;
        hasExplicitDayJump?: boolean;
      }
    | undefined;
  let missedDynamicEvents: Array<{
    title: string;
    eventArchetype?: string;
    location?: string;
    timeWindowText?: string;
    targetDayOffset?: number;
    startHour?: number;
    startMinute?: number;
    dueHour?: number;
    dueMinute?: number;
    attendees?: string[];
    purpose?: string;
    summary: string;
  }> = [];

  try {
    let auditRes: any;
    try {
      auditRes = await runStepWithSchema(ai, FALLBACK_TEXT_MODEL, coherencePrompt, coherenceSchema, params.signal);
    } catch (liteErr: any) {
      if (liteErr?.message === 'Aborted') throw liteErr;
      auditRes = await runStepWithSchema(ai, model, coherencePrompt, coherenceSchema, params.signal);
    }

    if (auditRes?.finalLocation && String(auditRes.finalLocation).trim().length >= 2) {
      finalLocation = String(auditRes.finalLocation).trim();
    }

    if (
      auditRes?.optionsStuckInMiddleOrMismatch &&
      Array.isArray(auditRes?.rewrittenOptions) &&
      auditRes.rewrittenOptions.length >= 2
    ) {
      const cleaned = auditRes.rewrittenOptions
        .map((o: any, idx: number) => ({
          id: String.fromCharCode(65 + idx),
          text: String(o?.text || '').trim().replace(/^[A-Z][.：:、]\s*/, ''),
        }))
        .filter((o: { id: string; text: string }) => o.text.length >= 4)
        .slice(0, 4);
      if (cleaned.length >= 2) {
        currentOptions = cleaned;
      }
    }

    const parsedDayOffset = Number(auditRes?.targetDayOffset);
    const parsedHour = Number(auditRes?.targetHour);
    const parsedMin = Number(auditRes?.targetMinute);
    const parsedTotal = Number(auditRes?.estimatedTotalMinutes);
    if (
      Number.isFinite(parsedDayOffset) ||
      Number.isFinite(parsedHour) ||
      Number.isFinite(parsedTotal)
    ) {
      timeOverride = {
        targetDayOffset: Number.isFinite(parsedDayOffset) && parsedDayOffset >= 0 ? Math.floor(parsedDayOffset) : undefined,
        targetHour: Number.isFinite(parsedHour) && parsedHour >= 0 && parsedHour <= 23 ? Math.floor(parsedHour) : undefined,
        targetMinute: Number.isFinite(parsedMin) && parsedMin >= 0 && parsedMin <= 59 ? Math.floor(parsedMin) : undefined,
        estimatedTotalMinutes: Number.isFinite(parsedTotal) && parsedTotal >= 1 ? Math.round(parsedTotal) : undefined,
        hasExplicitEndClock: typeof auditRes?.hasExplicitEndClock === 'boolean' ? auditRes.hasExplicitEndClock : undefined,
        hasExplicitDayJump: typeof auditRes?.hasExplicitDayJump === 'boolean' ? auditRes.hasExplicitDayJump : undefined,
      };
    }

    if (params.isEventEngine && Array.isArray(auditRes?.missedDynamicEvents)) {
      missedDynamicEvents = auditRes.missedDynamicEvents
        .filter((ev: any) => ev && typeof ev.title === 'string' && ev.title.trim() && typeof ev.summary === 'string' && ev.summary.trim());
    }
  } catch (err: any) {
    if (err?.message === 'Aborted') throw err;
    console.warn("[CoherenceAudit] Fast audit skipped due to error, running local option check:", err?.message);
  }

  // Always pass options through deterministic anti-AI / anti-Jiahao validator as final safety net
  currentOptions = await auditAndFixOptions(ai, model, currentOptions, {
    narrativeTail: narrative.slice(-700),
    dynamicGuidance: params.dynamicGuidance,
    hasElderOrMotherOnline: params.hasElderOrMotherOnline,
    protagonistIsWeak: params.protagonistIsWeak,
    lowAffectionTarget: params.lowAffectionTarget,
    onlineNames: params.onlineNames,
    location: finalLocation,
    signal: params.signal,
  });

  return {
    finalLocation,
    options: currentOptions,
    timeOverride,
    missedDynamicEvents,
  };
}

const DEATH_CUE_REGEX = /(?:死了|死亡|身亡|断气|咽了气|没了呼吸|没了心跳|毙命|殒命|被杀|击毙|葬礼|灵堂|尸首|尸体|心脏骤停|殒落|逝世)/;
const REVIVAL_CUE_REGEX = /(?:复活|起死回生|还魂|夺舍重生|重塑肉身|轮回转生|苏醒过来|死而复生)/;

async function auditDeathAndRevival(
  ai: GoogleGenAI,
  model: string,
  params: {
    prevState: GameState;
    narrative: string;
    rawSaveData: any;
    callADeathEvents: Record<string, { dead: boolean; reason: string; role?: 'female' | 'secondary' }>;
    callARevivalCandidates: Array<{ Name: string; Role?: string; MethodAndCost?: string }>;
    signal?: AbortSignal;
  }
): Promise<{
  repairedNarrative?: string;
  deaths: Array<{ Name: string; Reason: string; Role?: 'female' | 'secondary' }>;
  revivals: Array<{ Name: string; allowed: boolean; reason: string }>;
  extraFacts: string[];
}> {
  const { prevState, narrative, rawSaveData, callADeathEvents, callARevivalCandidates, signal } = params;
  const allPrevEntities = [
    ...(prevState.Characters || []).map((c) => ({ ...c, _role: 'female' as const })),
    ...(prevState.SecondaryCharacters || []).map((s) => ({ ...s, _role: 'secondary' as const })),
  ];
  const deadEntities = allPrevEntities.filter((e) => isCharacterDead(e));
  const aliveEntities = allPrevEntities.filter((e) => !isCharacterDead(e));

  const rawChars: any[] = Array.isArray(rawSaveData?.Characters) ? rawSaveData.Characters : [];
  const rawSecs: any[] = Array.isArray(rawSaveData?.SecondaryCharacters) ? rawSaveData.SecondaryCharacters : [];

  const mentionedDeadEntities = deadEntities.filter((de) => {
    const names = [de.Name, ...(de.Aliases || [])].filter(Boolean);
    const inNarrative = names.some((n) => narrative.includes(n));
    const rc = rawChars.find((x) => x?.Name && resolveEntityIndex([de], x.Name, x.Aliases) >= 0);
    const rs = rawSecs.find((x) => x?.Name && resolveEntityIndex([de], x.Name, x.Aliases) >= 0);
    const patchWantsAlive =
      (rc && normalizeStatus(rc.Status) !== 'Dead' && rc.IsDead !== true) ||
      (rs && normalizeStatus(rs.Status) !== 'Dead' && rs.IsDead !== true);
    const flaggedInCallA = callARevivalCandidates.some((c) => c?.Name && resolveEntityIndex([de], c.Name) >= 0);
    return inNarrative || patchWantsAlive || flaggedInCallA;
  });

  const explicitNewDeathsFromSave = [...rawChars, ...rawSecs].filter(
    (r) => r?.Name && (normalizeStatus(r.Status) === 'Dead' || r.IsDead === true)
  );
  const callADeathKeys = Object.keys(callADeathEvents);
  const hasDeathTextInNarrative = DEATH_CUE_REGEX.test(narrative);

  // Fast exit if no dead characters appear & no death signal appeared in this turn
  if (
    mentionedDeadEntities.length === 0 &&
    explicitNewDeathsFromSave.length === 0 &&
    callADeathKeys.length === 0 &&
    !hasDeathTextInNarrative
  ) {
    return { deaths: [], revivals: [], extraFacts: [] };
  }

  const worldCorpus = `${prevState.Template_Name || ''} ${prevState.Template_Description || ''} ${prevState.Novel_Info?.name || ''} ${prevState.Protagonist?.PowerSystem?.SystemName || ''}`;
  const isRealityLocked = Boolean(prevState.Settings?.RealityMode);
  const supportsSupernaturalRevival =
    !isRealityLocked &&
    /(?:修仙|仙侠|玄幻|奇幻|魔法|西幻|神魔|亡灵|克隆|意识备份|赛博|系统|斗罗|洪荒|灵气|魔导)/.test(worldCorpus);

  const auditSchema = {
    type: Type.OBJECT,
    properties: {
      newlyDeceased: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            Name: { type: Type.STRING },
            Role: { type: Type.STRING },
            Reason: { type: Type.STRING },
          },
          required: ['Name', 'Reason'],
        },
      },
      deadViolationCheck: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            Name: { type: Type.STRING },
            depictedAsAliveOrSpeaking: { type: Type.BOOLEAN },
            isExplicitCanonRevivalRitual: { type: Type.BOOLEAN },
            revivalReasonAndCost: { type: Type.STRING },
          },
          required: ['Name', 'depictedAsAliveOrSpeaking', 'isExplicitCanonRevivalRitual', 'revivalReasonAndCost'],
        },
      },
      immutableFacts: {
        type: Type.ARRAY,
        items: { type: Type.STRING },
      },
    },
    required: ['newlyDeceased', 'deadViolationCheck', 'immutableFacts'],
  };

  const auditPrompt = `
你是严谨的 Galgame【人物生死状态与复活严格审核器】。请逐项核查本轮正文与人物状态：

【世界观复活机制判定】：${supportsSupernaturalRevival ? `当前世界观(${worldCorpus.slice(0, 120)})存在超凡/科幻复活可能，但必须付出明确、合法且在正文中实际演出的代价或道具！` : `当前为写实/无复活世界观（或已开启现实模式）：死亡绝对不可逆，任何复活企图一律判定为 FALSE！`}
【原本已故人物名单（DEAD）】：
${deadEntities.map((d) => `- ${d.Name}（死因：${d.Death_Reason || '已故'}）`).join('\n') || '无'}
【原本存活角色名单（ALIVE）】：
${aliveEntities.map((a) => `${a.Name}(${a._role})`).join('、') || '无'}
【JSON存档状态变更】：
${JSON.stringify({ Characters: rawChars.map((c) => ({ Name: c.Name, Status: c.Status, IsDead: c.IsDead, Death_Reason: c.Death_Reason })), SecondaryCharacters: rawSecs.map((s) => ({ Name: s.Name, Status: s.Status, IsDead: s.IsDead, Death_Reason: s.Death_Reason })) })}

【本轮正文】：
"""
${narrative}
"""

请严格判断：
1. newlyDeceased：原本存活名单中，是否有人在本轮正文或存档中明确死亡（确认断气/毙命/殒命，而非仅仅重伤昏迷）？若是，列出精确 Name、Role('female'|'secondary') 与死因 Reason。
2. deadViolationCheck：对于原本已故人物名单中在本轮被提及的角色，检查：
   - depictedAsAliveOrSpeaking：正文是否误把她/他当作“活着的人”走出来对话、行动或发信息？（注意：仅仅回忆遗言、祭拜墓碑或梦境幻觉不算复活违规，depictedAsAliveOrSpeaking 设为 false）
   - isExplicitCanonRevivalRitual：正文是否严格描写了符合世界观的合法复活条件与沉重代价（如真消耗了复活丹药/高阶神术/克隆体，而非随便吃书复活）？
3. immutableFacts：提炼 0-3 条本轮不可逆转的硬核事实（如死亡、复活、重大约定、秘宝消耗、马甲暴露）。
`;

  const deaths: Array<{ Name: string; Reason: string; Role?: 'female' | 'secondary' }> = [];
  const revivals: Array<{ Name: string; allowed: boolean; reason: string }> = [];
  let extraFacts: string[] = [];
  let repairedNarrative: string | undefined;

  // Deterministic carry-over of Call A / JSON deaths first
  for (const [, ev] of Object.entries(callADeathEvents)) {
    // matched via map below
  }
  for (const r of explicitNewDeathsFromSave) {
    const aliveMatch = aliveEntities.find((a) => resolveEntityIndex([a], r.Name, r.Aliases) >= 0);
    if (aliveMatch) {
      deaths.push({
        Name: aliveMatch.Name,
        Role: aliveMatch._role,
        Reason: String(r.Death_Reason || r.Current_Status || '在剧情中死亡').trim(),
      });
    }
  }

  try {
    let auditRes: any;
    try {
      auditRes = await runStepWithSchema(ai, FALLBACK_TEXT_MODEL, auditPrompt, auditSchema, signal);
    } catch (liteErr: any) {
      if (liteErr?.message === 'Aborted') throw liteErr;
      auditRes = await runStepWithSchema(ai, model, auditPrompt, auditSchema, signal);
    }

    if (Array.isArray(auditRes?.newlyDeceased)) {
      for (const nd of auditRes.newlyDeceased) {
        if (!nd?.Name) continue;
        const aliveMatch = aliveEntities.find((a) => resolveEntityIndex([a], nd.Name) >= 0);
        if (aliveMatch && !deaths.some((x) => normEntityKey(x.Name) === normEntityKey(aliveMatch.Name))) {
          deaths.push({
            Name: aliveMatch.Name,
            Role: aliveMatch._role,
            Reason: String(nd.Reason || '在剧情冲突中死亡').trim(),
          });
        }
      }
    }

    const illegalAliveDepictions: string[] = [];
    if (Array.isArray(auditRes?.deadViolationCheck)) {
      for (const dv of auditRes.deadViolationCheck) {
        const deadMatch = deadEntities.find((d) => resolveEntityIndex([d], dv.Name) >= 0);
        if (!deadMatch) continue;
        const canRevive =
          supportsSupernaturalRevival &&
          Boolean(dv.isExplicitCanonRevivalRitual) &&
          REVIVAL_CUE_REGEX.test(narrative) &&
          String(dv.revivalReasonAndCost || '').trim().length >= 6;

        if (canRevive) {
          revivals.push({
            Name: deadMatch.Name,
            allowed: true,
            reason: String(dv.revivalReasonAndCost).trim(),
          });
        } else if (dv.depictedAsAliveOrSpeaking) {
          revivals.push({
            Name: deadMatch.Name,
            allowed: false,
            reason: supportsSupernaturalRevival ? '缺少合法复活前置与代价演出，严禁吃书复活' : '当前写实世界观禁止复活已故人物',
          });
          illegalAliveDepictions.push(deadMatch.Name);
        }
      }
    }

    if (Array.isArray(auditRes?.immutableFacts)) {
      extraFacts = auditRes.immutableFacts.map((f: any) => String(f || '').trim()).filter(Boolean);
    }

    // If AI illegally wrote a permanently dead character walking/talking alive without canon revival, rewrite the contradiction out!
    if (illegalAliveDepictions.length > 0) {
      console.warn(`[DeathGuard] Detected illegal live depiction of dead character(s): ${illegalAliveDepictions.join('、')}, repairing narrative...`);
      const fixPrompt = `
下列角色已在前文剧情中【正式死亡（已故）】，且当前不满足复活条件：${illegalAliveDepictions.join('、')}。
但下方正文草稿误把她/他写成了“活人出场对话或发信息”。
请仅修改涉及这些已故人物“活着现身/对话”的段落（例如改为旁人转述、生前录音/信件、幻觉回忆或换由在场存活角色处理），其余剧情、人物关系、语气与篇幅尽量保持原样，禁止AI套话，直接输出修改后的完整正文：

"""
${narrative}
"""
`;
      const fixResp = await fetchWithRetry(
        () =>
          ai.models.generateContent({
            model: FALLBACK_TEXT_MODEL,
            contents: fixPrompt,
            config: {
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
              maxOutputTokens: Math.max(4096, Math.min(16384, narrative.length * 2)),
            },
          }),
        2,
        signal
      );
      const fixed = stripNarrativeArtifacts(fixResp.text || '');
      if (fixed && fixed.length >= Math.floor(narrative.length * 0.55)) {
        repairedNarrative = fixed;
      }
    }
  } catch (err: any) {
    if (err?.message === 'Aborted') throw err;
    console.warn('[DeathGuard] Audit skipped due to error:', err?.message);
  }

  return { repairedNarrative, deaths, revivals, extraFacts };
}

async function auditRelationshipLeaps(
  ai: GoogleGenAI,
  model: string,
  params: {
    prevState: GameState;
    narrative: string;
    userInput: string;
    rawSaveData: any;
    signal?: AbortSignal;
  }
): Promise<{
  verified: VerifiedRelationshipLeap[];
  rejected: Array<{ characterName: string; leapType: string; reason: string }>;
}> {
  const { prevState, narrative, userInput, rawSaveData, signal } = params;
  const prevMoney = Number(prevState.Money ?? prevState.Protagonist?.Money ?? 0);
  const rawMoney = rawSaveData?.Money !== undefined && Number.isFinite(Number(rawSaveData.Money))
    ? Number(rawSaveData.Money)
    : (rawSaveData?.Protagonist?.Money !== undefined && Number.isFinite(Number(rawSaveData.Protagonist.Money))
      ? Number(rawSaveData.Protagonist.Money)
      : prevMoney);
  const moneySpentInTurn = Math.max(0, prevMoney - rawMoney);

  if (!shouldRunRelationshipLeapAudit(narrative, userInput, prevMoney, rawMoney)) {
    return { verified: [], rejected: [] };
  }

  const aliveChars = (prevState.Characters || []).filter((c) => !isCharacterDead(c));
  if (aliveChars.length === 0) return { verified: [], rejected: [] };

  const leapSchema = {
    type: Type.OBJECT,
    properties: {
      leaps: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            characterName: { type: Type.STRING },
            leapType: { type: Type.STRING },
            affectionDelta: { type: Type.NUMBER },
            corruptionDelta: { type: Type.NUMBER },
            reason: { type: Type.STRING },
            evidenceQuote: { type: Type.STRING },
            newRelationshipLabel: { type: Type.STRING },
            moneySpent: { type: Type.NUMBER },
          },
          required: ["characterName", "leapType", "affectionDelta", "corruptionDelta", "reason", "evidenceQuote"],
        },
      },
    },
    required: ["leaps"],
  };

  const ruleDescriptions = Object.entries(RELATIONSHIP_LEAP_RULES)
    .map(([key, r]) => `- "${key}"（${r.label}）：需事前好感>=${r.minAffection}、调教>=${r.minCorruption}；典型增幅 好感${r.defaultAffectionDelta >= 0 ? '+' : ''}${r.defaultAffectionDelta} / 调教+${r.defaultCorruptionDelta}${r.requiresRealCostOrSacrifice ? '（必须有明确救命/砸钱/代偿等实打实行动）' : ''}`)
    .join('\n');

  const prompt = `
你是文字恋爱与叙事游戏的【关系重大里程碑阶跃（+15~+25暴涨 / -20重创）严格裁判器】。
普通日常聊天、调情、牵手、吃饭只能微调好感（+0.2~+1.5），**只有当本轮正文里真实发生了不可逆的关系质变里程碑时**，才判定触发阶跃！

【合法阶跃类型与硬门槛】：
${ruleDescriptions}

【本轮客观事实数据】：
- 玩家本轮指令：${userInput}
- 本轮真实金钱消耗：¥${moneySpentInTurn}（上轮 ¥${prevMoney} -> 本轮 ¥${rawMoney}）
- 当前可攻略女角色事前数值：${JSON.stringify(aliveChars.map((c) => ({
    Name: c.Name,
    Affection: c.Affection,
    Corruption: c.Corruption,
    Relationship: c.Relationship,
  })))}

【本轮真实发生正文】：
"""
${narrative.slice(-2600)}
"""

严格裁判规则：
1. 若本轮仅是普通约会、嘴炮、口头画大饼（没实际付钱/救人）、或女方还在犹豫未明确点头确立关系/未实际立誓认主，**必须返回 leaps: []**！
2. 仅当正文中**白纸黑字已经明确完成**以下之一才允许输出对应跃迁：
   - 双方正式答应确立恋爱/情侣/伴侣关系（\`become_couple\`）
   - 主角真正出巨资/拼死救了对方本人或其重病/危难至亲（\`major_rescue_or_sacrifice\`）
   - 共同担负生死机密或交出致命把柄（\`secret_burden_shared\`）
   - 原本已有高铺垫，本轮正式下跪/缔结契约认主（\`master_submission_oath\`）
   - 突破核心心理底线并甘愿交出绝对顺从（\`deep_boundary_breakthrough\`）
   - 当面欺骗、重创或彻底背叛导致决裂（\`major_betrayal_or_heartbreak\`）
3. \`evidenceQuote\` 必须摘录正文中确切发生的原话或动作事实（15-50字），禁止脑补。
`;

  try {
    const res = await runStepWithSchema(ai, FALLBACK_TEXT_MODEL, prompt, leapSchema, signal);
    const candidates = Array.isArray(res?.leaps) ? res.leaps : [];
    return validateAndResolveRelationshipLeaps(candidates, prevState, moneySpentInTurn, narrative);
  } catch (err: any) {
    if (err?.message === 'Aborted') throw err;
    console.warn('[RelationshipLeapAudit] Audit skipped due to error:', err?.message);
    return { verified: [], rejected: [] };
  }
}

async function auditNarrativeItemUsageAndDiscovery(
  ai: GoogleGenAI,
  _model: string,
  params: {
    prevState: GameState;
    userInput: string;
    narrative: string;
    rawSaveData: any;
    unownedItemWarnings: UnownedItemWarning[];
    signal?: AbortSignal;
  }
): Promise<{
  hallucinatedItems: string[];
  repairedNarrative?: string;
  discoveredItems: InventoryItem[];
  removedItems: string[];
  notes: string[];
}> {
  const { prevState, userInput, narrative, rawSaveData, unownedItemWarnings, signal } = params;
  const rawAdded = Array.isArray(rawSaveData?.Inventory)
    ? rawSaveData.Inventory
    : (Array.isArray(rawSaveData?.Protagonist?.Inventory) ? rawSaveData.Protagonist.Inventory : []);
  const rawRemoved: string[] = [
    ...(Array.isArray(rawSaveData?.Removed_Inventory) ? rawSaveData.Removed_Inventory : []),
    ...(Array.isArray(rawSaveData?.Protagonist?.Removed_Inventory) ? rawSaveData.Protagonist.Removed_Inventory : []),
  ].map((s: any) => String(s || '').trim()).filter(Boolean);

  const prevInventoryList = Array.isArray(prevState.Inventory) ? prevState.Inventory : [];

  const normalizeAsStructuredList = (items: any[]): InventoryItem[] => {
    const res: InventoryItem[] = [];
    for (const it of items) {
      const norm = normalizeInventoryItem(it);
      if (typeof norm === 'string') {
        if (!norm || isVagueSpecialItemName(norm)) continue;
        const isSpec = isSpecialInventoryItem(norm);
        res.push({
          Name: norm,
          Type: isSpec ? 'special' : 'consumable',
          IsSpecial: isSpec,
          Unique: isSpec ? true : undefined,
        });
      } else if (norm && norm.Name) {
        if (isVagueSpecialItemName(norm.Name) && !norm.Identifier) continue;
        res.push(norm);
      }
    }
    return consolidateInventory(res, { mode: 'canonical' }).map((x) =>
      typeof x === 'string'
        ? { Name: x, Type: isSpecialInventoryItem(x) ? 'special' : 'consumable', IsSpecial: isSpecialInventoryItem(x) }
        : x
    );
  };

  // Never allow an already-owned unique/special item to be re-emitted as a "fresh discovery"
  const filterFreshDiscoveries = (items: InventoryItem[]): InventoryItem[] => {
    return items.filter((item) => {
      if (!isUniqueOrSpecialItem(item)) return true;
      const alreadyOwned = prevInventoryList.some((owned) => areSameInventoryItem(owned, item));
      return !alreadyOwned;
    });
  };

  const itemActionCue = /(?:钥匙|门禁卡|通行证|房卡|证据|账本|流水|录音|录像|合同|协议|密信|令牌|芯片|样本|U盘|硬盘|凭证|配方|密匙|密钥|信物|手令|印章|授权书|研究笔记|设计图|药水|丹药|获得|拿到|找到|搜出|捡到|发现|取得|递给|交出|买下|买了|研发出|失去|用掉|消耗)/.test(`${userInput}\n${narrative}`);

  if (unownedItemWarnings.length === 0 && !itemActionCue) {
    // Raw saveData.Inventory is already merged idempotently (treatAddedAsDelta: false) in pipeline.finalize()
    return {
      hallucinatedItems: [],
      discoveredItems: [],
      removedItems: rawRemoved,
      notes: [],
    };
  }

  const invText = prevInventoryList
    .map((it) => {
      const label = formatInventoryItemLabel(it);
      const sp = isSpecialInventoryItem(it) ? '[特殊]' : '';
      const id = typeof it !== 'string' && it.Identifier ? `(${it.Identifier})` : '';
      return `${sp}${label}${id}`;
    })
    .filter(Boolean)
    .join('、') || '（空）';

  const auditSchema = {
    type: Type.OBJECT,
    properties: {
      hallucinatedUnownedItems: { type: Type.ARRAY, items: { type: Type.STRING } },
      repairedNarrative: { type: Type.STRING },
      discoveredItems: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            Name: { type: Type.STRING },
            Description: { type: Type.STRING },
            Type: { type: Type.STRING },
            IsSpecial: { type: Type.BOOLEAN },
            Unique: { type: Type.BOOLEAN },
            Quantity: { type: Type.INTEGER },
            Identifier: { type: Type.STRING },
          },
          required: ["Name", "Type", "IsSpecial"],
        },
      },
      removedItems: { type: Type.ARRAY, items: { type: Type.STRING } },
      notes: { type: Type.ARRAY, items: { type: Type.STRING } },
    },
    required: ["hallucinatedUnownedItems", "discoveredItems", "removedItems", "notes"],
  };

  const prompt = `
你是一个极其严谨的【游戏背包双向防吃书审查员】。请对比【本轮前主角真实背包】与【本轮玩家输入+生成正文】，执行两项审核：
1. **防无中生有（防玩家/正文幻觉使用未持有特殊道具）**：
   - 【当前背包已有物品】：${invText}
   ${unownedItemWarnings.length > 0 ? `- 【玩家输入预警】：${unownedItemWarnings.map(w => w.reason).join('；')}` : ''}
   - 检查【正文】里主角是否**在未曾当场合法获得的前提下，直接掏出/刷开/使用了背包里根本没有的关键道具**（如门禁卡、专属钥匙、录音证据、通行证、机密合同等，日常餐具/空气等普通物品不算）。
   - 若确实发生了无中生有且主角借此成功推进，填入 \`hallucinatedUnownedItems\`，并给出 \`repairedNarrative\`（保持原正文95%篇幅与文风，仅改写主角掏出该物品试图开门/举证却发现身上根本没有、尴尬受阻的对应段落）；否则 \`repairedNarrative\` 留空 \`""\`！
2. **新物品与特殊道具精准捕获（严防自复制！）**：
   - **严禁重复输出背包里原本已经持有的物品**！只有本轮**真正新购买、新捡到、新搜出、新研发成功或他人本轮首次赠予**的物品才填入 \`discoveredItems\`。
   - **唯一/特殊物品防复制铁律**：若某件特殊道具（信物、钥匙、证据、U盘、手机、契约、证件等）在【当前背包已有物品】中已经存在，本轮即便被掏出查看或提及，**绝对不要再放入 \`discoveredItems\`**！
   - **可堆叠消耗品数量**：若本轮新买了多份同类普通消耗品（如买了3瓶矿泉水、2支药水），填入**一条**记录并写明 \`Quantity: 3\`（不要拆成多条重复项）。
   - **命名具体化铁律**：凡钥匙、卡证、证据、文件、药品、研究产物必须带清晰编号或定语（例如 \`"001号生物实验室钥匙"\`、\`"李总资产转移流水账单"\`），**严禁输出笼统名称**（如 \`"钥匙"\`、\`"证据"\`、\`"文件"\`）！钥匙/证据/研发产物/信物设 \`IsSpecial: true\`, \`Unique: true\`。
   - 若某一次性道具本轮已明确交出、彻底销毁或饮用消耗，写入 \`removedItems\`。

【玩家输入】：${userInput}
【本轮正文】：
${narrative.slice(-3600)}
`;

  try {
    const res = await runStepWithSchema(ai, FALLBACK_TEXT_MODEL, prompt, auditSchema, signal);
    const hallucinated = Array.isArray(res?.hallucinatedUnownedItems)
      ? res.hallucinatedUnownedItems.map((x: any) => String(x || '').trim()).filter(Boolean)
      : [];
    const repaired = (res?.repairedNarrative && String(res.repairedNarrative).trim().length >= Math.max(200, narrative.length * 0.55))
      ? String(res.repairedNarrative).trim()
      : undefined;
    // Only take newly audited discoveries (rawAdded is already merged non-destructively in finalize)
    const auditedDiscovered = filterFreshDiscoveries(
      normalizeAsStructuredList(Array.isArray(res?.discoveredItems) ? res.discoveredItems : [])
    );
    const auditedRemoved = mergeUniqueStrings(
      rawRemoved,
      Array.isArray(res?.removedItems) ? res.removedItems.map((x: any) => String(x || '').trim()) : []
    );
    const notes = Array.isArray(res?.notes) ? res.notes.map((x: any) => String(x || '').trim()).filter(Boolean) : [];
    return {
      hallucinatedItems: hallucinated,
      repairedNarrative: repaired,
      discoveredItems: auditedDiscovered,
      removedItems: auditedRemoved,
      notes,
    };
  } catch (err: any) {
    if (err?.message === 'Aborted') throw err;
    console.warn('[ItemAudit] Item audit skipped due to error:', err?.message);
    return {
      hallucinatedItems: [],
      discoveredItems: [],
      removedItems: rawRemoved,
      notes: [],
    };
  }
}

async function generateMasterPlotOutline(params: {
  ai: GoogleGenAI;
  model: string;
  mode: 'novel' | 'original';
  novelInfo?: { name: string; chapter: string };
  novelResearch?: string;
  userInput: string;
  presetPlot?: string;
  protagonistName: string;
  protagonistBio?: string;
  females: Array<{
    Name: string;
    Bio?: string;
    Personality?: string;
    Relationship?: string;
    Inter_Relationships?: Record<string, string>;
    Known_Secrets?: string[];
    Plot_Trajectory?: string[];
  }>;
  secondaryCharacters?: Array<{ Name: string; Bio?: string }>;
  plots: string[];
  eraTone: string;
  signal?: AbortSignal;
}): Promise<string> {
  const {
    ai,
    model,
    mode,
    novelInfo,
    novelResearch,
    userInput,
    presetPlot,
    protagonistName,
    protagonistBio,
    females,
    secondaryCharacters = [],
    plots,
    eraTone,
    signal,
  } = params;

  const totalPlots = plots.length;
  const midIdx = Math.max(1, Math.floor(totalPlots / 2));
  const numberedPlots = plots.map((p, idx) => `#${idx + 1}. ${p}`);
  const firstHalfPlots = numberedPlots.slice(0, midIdx).join('\n');
  const secondHalfPlots = numberedPlots.slice(midIdx).join('\n');

  const characterBriefs = females.map((f) => ({
    Name: f.Name,
    InitialRel: f.Relationship || '陌生',
    InterRels: f.Inter_Relationships || {},
    Personality: f.Personality || '',
    Bio: f.Bio || '',
    Secrets: f.Known_Secrets || [],
    Trajectory: f.Plot_Trajectory || [],
  }));

  const canonGuardrail =
    mode === 'novel' && novelInfo
      ? `
【小说模式最高铁律（STRICT CANON FIDELITY）】
- 本大纲必须**严格依据下方联网检索到的《${novelInfo.name}》（自“${novelInfo.chapter}”起）原著真实剧情脉络与人物关系**编写，仅在原著主干上稍作配合【玩家补充要求】，绝不允许擅自架空原著事件、乱改原著人物阵营归属、张冠李戴或提前剧透未到阶段的关系！
- 【联网原著资料】：
${novelResearch || `《${novelInfo.name}》“${novelInfo.chapter}”前后原著设定`}
${userInput ? `\n【玩家补充要求（在大方向尊重原著的前提下自然融合）】：\n${userInput}` : ''}
${presetPlot ? `\n【玩家预设剧情参考】：\n${presetPlot}` : ''}
`
      : `
【原创/自定义模式世界观与输入依据】
- 【玩家核心设定】：${userInput || '自定义剧情世界'}
${presetPlot ? `- 【玩家预设剧情】：\n${presetPlot}` : ''}
`;

  const commonContextHeader = `
文风与编写规范：${eraTone}。大纲语言要求叙事清晰、逻辑严密、细节具体（写明时间地点因果、人物动机、利益矛盾与关系演变拐点），严禁使用空洞的AI煽情套话。
${OUTLINE_ANTI_AI_RULES}
${CONCRETE_PLOT_NODE_RULES}
主角：${protagonistName}（${protagonistBio || '故事主角'}）
全部可攻略女性角色档案与初始关系：
${JSON.stringify(characterBriefs, null, 2)}
${secondaryCharacters.length > 0 ? `重要次要角色：\n${JSON.stringify(secondaryCharacters)}` : ''}
${canonGuardrail}
`;

  const runPlainTextSection = async (prompt: string): Promise<string> => {
    const resp = await fetchWithRetry(
      async () =>
        ai.models.generateContent({
          model,
          contents: prompt,
          config: {
            systemInstruction: SYSTEM_INSTRUCTION,
            ...withOptionalTemperature(model, 0.75),
            thinkingConfig: { thinkingLevel: resolveThinkingLevel(model, ThinkingLevel.MEDIUM) },
            maxOutputTokens: 16384,
            tools: mode === 'novel' && novelInfo && !novelResearch ? [{ googleSearch: {} }] : undefined,
          },
        }),
      3,
      signal
    );
    return (resp.text || '').trim();
  };

  // Part 1 (~3200 chars): Worldview, Core Conflicts & Full Character Relationship Web
  const part1Prompt = `
你正在编写约 10,000 字长篇互动剧本《万字主控剧情大纲》的【第一部分】（本部分目标字数：**3200 - 3600 汉字**，只输出纯文本与 Markdown 标题，严禁输出 JSON）。
${commonContextHeader}

请严格按以下标题编写第一部分：
## 第一部分：世界观格局、核心矛盾与完整人物关系网

必须详尽涵盖以下内容（务必写足 3200 字以上，逐人逐线展开，切忌一笔带过）：
1. **时代局势与多方势力格局**：各大宗门/家族/组织/势力的分布、暗中利益冲突、当前时间节点正酝酿的危机。
2. **完整人物关系谱系与阶段演变矩阵**：
   - 逐一详细剖析主角 **${protagonistName}** 与**每一位可攻略女性角色**之间从【开局初始关系】->【中期转折与误会/并肩契机】->【后期立场与感情归宿】的完整演变逻辑（包含为什么产生吸引或防备、各自心中的顾虑与底线）；
   - 详细梳理**女性角色彼此之间**、以及与**重要反派/师长/配角**之间原本存在的亲缘、师门、主仆、仇怨、利益联盟或情敌关系网（保证后续剧情中不会出现“原本认识却误当陌生人”或“人物关系突然失忆”的漏洞）；
   - 每位主要人物的秘密（Known_Secrets）会在什么阶段、以什么方式被揭开，揭开后对全局关系网产生何种连锁震荡。
`;

  const part1Text = await runPlainTextSection(part1Prompt);

  // Part 2 (~3500 chars): First Half Arc Progression & Pacing Blueprint (Nodes #1 - #midIdx)
  const part2Prompt = `
你正在编写约 10,000 字长篇互动剧本《万字主控剧情大纲》的【第二部分】（本部分目标字数：**3400 - 3800 汉字**，只输出纯文本与 Markdown 标题，严禁输出 JSON）。
${commonContextHeader}

【第一部分人物关系精华摘要（须严格保持前后呼应）】
${part1Text.slice(0, 1600)}

【前半程主线节点列表（节点 #1 至 #${midIdx}，共 ${midIdx} 条）】
${firstHalfPlots || '（按开局至中期脉络推演）'}

请严格按以下标题编写第二部分：
## 第二部分：前半程分幕剧情走向与叙事节奏规划（节点 #1 - #${midIdx}）

编写硬性要求（务必写足 3400 字以上）：
1. 将节点 #1 至 #${midIdx} 划分为 4 至 6 个连续的“大幕/阶段”（每幕注明覆盖的 \`[节点 #X - #Y]\` 范围）。
2. 每一幕必须明确写清：
   - **主线与原著关键事件链**（小说模式严格遵循原著发生顺序与地点移动路径，交代清楚如何从上一地点自然赶往下一地点，绝不凭空瞬移）；
   - **出场与退场人物状态、重要互动对峙、人物心理博弈与关系实质推进**；
   - **叙事密疏节奏标尺**：明确标出本幕里哪些桥段是**【高密冲突段】**（事件紧凑、连续发生、每一两轮推一个高潮节点，绝不拖泥带水瞎逛），哪些桥段是**【日常/赶路缓冲段】**（用 3-6 轮自然对话、生活细节、线索铺垫慢慢积蓄情绪，严禁一轮内强行塞进好几件大事导致节奏过密失真）。
`;

  const part2Text = await runPlainTextSection(part2Prompt);

  // Part 3 (~3500 chars): Second Half Arc Progression, Secrets & Finale (Nodes #midIdx+1 - #totalPlots)
  const part3Prompt = `
你正在编写约 10,000 字长篇互动剧本《万字主控剧情大纲》的【第三部分】（本部分目标字数：**3400 - 3800 汉字**，只输出纯文本与 Markdown 标题，严禁输出 JSON）。
${commonContextHeader}

【前两部局势接续参考】
${part2Text.slice(-1400)}

【后半程主线节点列表（节点 #${midIdx + 1} 至 #${totalPlots}）】
${secondHalfPlots || '（按中后期冲突升级至终局收束推演）'}

请严格按以下标题编写第三部分：
## 第三部分：后半程分幕剧情走向、高潮危机与终局收敛（节点 #${midIdx + 1} - #${totalPlots}）

编写硬性要求（务必写足 3400 字以上）：
1. 将节点 #${midIdx + 1} 至 #${totalPlots} 划分为 4 至 6 个连续的“大幕/阶段”（每幕注明覆盖的 \`[节点 #X - #Y]\` 范围）。
2. 每一幕同样写清：核心事件链与因果衔接（严禁脱节、严禁小说模式魔改偏离原著骨干）、人物立场的重大反转或站队抉择、暗线秘密的最终引爆点、以及与前文人物关系网的因果照应。
3. **【高密冲突段】与【留白缓冲段】节奏标注**：在多线并进与大决战阶段稳住多方视角，防止前期过散、后期赶火车式草草收尾。
4. 结尾给出**终局收束与多维度结局走向指引**（涵盖主要女角色感情终局、势力洗牌结局及主角最终归宿）。
`;

  const part3Text = await runPlainTextSection(part3Prompt);

  let combined = [part1Text, part2Text, part3Text].filter(Boolean).join('\n\n---\n\n');

  // Programmatic length verification: guarantee ~9,000 - 11,000 Chinese chars
  for (let pass = 0; pass < 2; pass++) {
    const currentCount = countReadableChars(combined);
    if (currentCount >= PLOT_OUTLINE_MIN_CHARS) break;

    const deficit = PLOT_OUTLINE_TARGET_CHARS - currentCount + 400;
    const expandOutlinePrompt = `
当前已生成的《剧情大纲》有效汉字数为 ${currentCount} 字，尚未达到约 ${PLOT_OUTLINE_TARGET_CHARS} 字（最低 ${PLOT_OUTLINE_MIN_CHARS} 字）的详尽程度要求，还需补充约 ${deficit} 字的实质性情节与关系细化（严禁水字数或重复前文）。

${canonGuardrail}
【主线节点全表参考】
${numberedPlots.slice(0, 60).join('\n')}
${numberedPlots.length > 60 ? `\n...\n${numberedPlots.slice(60).join('\n')}` : ''}

【已有大纲末尾内容】
${combined.slice(-1800)}

请紧接编写：
## 第四部分：关键支线交互、分歧抉择与节奏微调细则（补充扩写约 ${deficit} 字）
1. 针对上述剧情各核心过渡阶段（尤其容易显得过于松散或过于密集的转折点），补充具体可触发的人物日常互动事件、关键对话切入点与双方试探心理；
2. 细化反派/次要角色在不同节点对主角及女角色的试探、阻碍与暗中布局，确保整份大纲具备极强的可玩性与原著厚重感；
3. 严禁出现AI套话，只输出【第四部分】纯正文。
`;
    const extraSection = await runPlainTextSection(expandOutlinePrompt);
    if (extraSection && countReadableChars(extraSection) > 200) {
      combined = `${combined}\n\n---\n\n${extraSection}`;
    } else {
      break;
    }
  }

  combined = await polishPlotOutlineAntiAI(ai, model, combined, eraTone, signal);
  return combined.trim();
}

const WORLD_EVENT_OUTCOME_DETAIL_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    summary: { type: Type.STRING },
    affectionDeltas: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: { name: { type: Type.STRING }, delta: { type: Type.NUMBER } },
        required: ["name", "delta"],
      },
    },
    corruptionDeltas: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: { name: { type: Type.STRING }, delta: { type: Type.NUMBER } },
        required: ["name", "delta"],
      },
    },
    relationshipUpdates: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: { name: { type: Type.STRING }, label: { type: Type.STRING } },
        required: ["name", "label"],
      },
    },
    moneyDelta: { type: Type.NUMBER },
    powerDelta: { type: Type.NUMBER },
    charmDelta: { type: Type.NUMBER },
    intelligenceDelta: { type: Type.NUMBER },
    staminaDelta: { type: Type.NUMBER },
    statusDelta: { type: Type.NUMBER },
    addItems: { type: Type.ARRAY, items: { type: Type.STRING } },
    removeItems: { type: Type.ARRAY, items: { type: Type.STRING } },
    unlockEvents: { type: Type.ARRAY, items: { type: Type.STRING } },
    abolishEvents: { type: Type.ARRAY, items: { type: Type.STRING } },
  },
};

const WORLD_EVENT_CHOICE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    id: { type: Type.STRING },
    label: { type: Type.STRING },
    matchKeywords: { type: Type.ARRAY, items: { type: Type.STRING } },
    outcome: WORLD_EVENT_OUTCOME_DETAIL_SCHEMA,
  },
  required: ["id", "label", "outcome"],
};

const WORLD_EVENT_LIST_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    events: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          id: { type: Type.STRING },
          title: { type: Type.STRING },
          category: { type: Type.STRING },
          scale: { type: Type.STRING },
          routeTag: { type: Type.STRING },
          eventArchetype: { type: Type.STRING },
          parentEventId: { type: Type.STRING },
          attachedCharacter: { type: Type.STRING },
          hiddenUntilReady: { type: Type.BOOLEAN },
          triggerProbability: { type: Type.NUMBER },
          status: { type: Type.STRING },
          handlerName: { type: Type.STRING },
          summary: { type: Type.STRING },
          foreshadowHint: { type: Type.STRING },
          requiresProtagonistAction: { type: Type.BOOLEAN },
          location: { type: Type.STRING },
          timeWindowText: { type: Type.STRING },
          attendees: { type: Type.ARRAY, items: { type: Type.STRING } },
          purpose: { type: Type.STRING },
          hiddenAgenda: { type: Type.STRING },
          potentialIncidents: { type: Type.ARRAY, items: { type: Type.STRING } },
          linkedEvents: { type: Type.ARRAY, items: { type: Type.STRING } },
          progressNote: { type: Type.STRING },
          progressPercent: { type: Type.INTEGER },
          priority: { type: Type.INTEGER },
          mutexGroup: { type: Type.STRING },
          involvedCharacters: { type: Type.ARRAY, items: { type: Type.STRING } },
          onCompleteFlags: { type: Type.ARRAY, items: { type: Type.STRING } },
          choices: { type: Type.ARRAY, items: WORLD_EVENT_CHOICE_SCHEMA },
          outcomes: {
            type: Type.OBJECT,
            properties: {
              onSuccess: WORLD_EVENT_OUTCOME_DETAIL_SCHEMA,
              onFailure: WORLD_EVENT_OUTCOME_DETAIL_SCHEMA,
              onTimeout: WORLD_EVENT_OUTCOME_DETAIL_SCHEMA,
            },
          },
          conditions: {
            type: Type.OBJECT,
            properties: {
              minDay: { type: Type.INTEGER },
              maxDay: { type: Type.INTEGER },
              timePeriod: { type: Type.STRING },
              dueTimePeriod: { type: Type.STRING },
              dueHour: { type: Type.INTEGER },
              dueMinute: { type: Type.INTEGER },
              startHour: { type: Type.INTEGER },
              startMinute: { type: Type.INTEGER },
              endHour: { type: Type.INTEGER },
              endMinute: { type: Type.INTEGER },
              continuous: { type: Type.BOOLEAN },
              weekdayOnly: { type: Type.BOOLEAN },
              requiredCompletedEvents: { type: Type.ARRAY, items: { type: Type.STRING } },
              anyCompletedEvents: { type: Type.ARRAY, items: { type: Type.STRING } },
              forbiddenEvents: { type: Type.ARRAY, items: { type: Type.STRING } },
              requiredFlags: { type: Type.ARRAY, items: { type: Type.STRING } },
              forbiddenFlags: { type: Type.ARRAY, items: { type: Type.STRING } },
              terminateOnFlags: { type: Type.ARRAY, items: { type: Type.STRING } },
              requiredAlive: { type: Type.ARRAY, items: { type: Type.STRING } },
              requiredDead: { type: Type.ARRAY, items: { type: Type.STRING } },
              requiredItems: { type: Type.ARRAY, items: { type: Type.STRING } },
              minAffection: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: { name: { type: Type.STRING }, value: { type: Type.NUMBER } },
                  required: ["name", "value"],
                },
              },
              maxAffection: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: { name: { type: Type.STRING }, value: { type: Type.NUMBER } },
                  required: ["name", "value"],
                },
              },
              minCorruption: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: { name: { type: Type.STRING }, value: { type: Type.NUMBER } },
                  required: ["name", "value"],
                },
              },
              minCharactersAffectionCount: {
                type: Type.OBJECT,
                properties: { count: { type: Type.INTEGER }, value: { type: Type.NUMBER } },
                required: ["count", "value"],
              },
              minCharactersCorruptionCount: {
                type: Type.OBJECT,
                properties: { count: { type: Type.INTEGER }, value: { type: Type.NUMBER } },
                required: ["count", "value"],
              },
              requiredPresentCharacters: { type: Type.ARRAY, items: { type: Type.STRING } },
              minProtagonistPower: { type: Type.INTEGER },
              minCharm: { type: Type.INTEGER },
              minIntelligence: { type: Type.INTEGER },
              minStamina: { type: Type.INTEGER },
              minStatus: { type: Type.INTEGER },
              minIntelTimesStatus: { type: Type.NUMBER },
              minMoney: { type: Type.INTEGER },
              requiredLocationKeywords: { type: Type.ARRAY, items: { type: Type.STRING } },
            },
          },
        },
        required: ["id", "title", "category", "summary", "foreshadowHint", "priority", "conditions"],
      },
    },
  },
  required: ["events"],
};

async function generateWorldviewPriceTable(params: {
  ai: GoogleGenAI;
  model: string;
  loreOrDesc: string;
  eraTone?: string;
  signal?: AbortSignal;
}): Promise<PriceTableEntry[]> {
  const { ai, model, loreOrDesc, eraTone = '', signal } = params;
  const fallback = buildDefaultPriceTable(loreOrDesc);
  const schema = {
    type: Type.OBJECT,
    properties: {
      items: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            category: { type: Type.STRING },
            label: { type: Type.STRING },
            unitPrice: { type: Type.NUMBER },
            currencyUnit: { type: Type.STRING },
            note: { type: Type.STRING },
          },
          required: ["category", "label", "unitPrice", "currencyUnit"],
        },
      },
    },
    required: ["items"],
  };

  try {
    const prompt = `
请根据以下【世界观与经济背景】，制定 8-10 项贴合该时代物价水平的《世界观基础物价参考表》：
- 世界观：${loreOrDesc.slice(0, 1200)}
- 时代基调：${eraTone}
要求：
1. \`category\` 仅限：\`"food"\`（餐饮）、\`"transport"\`（出行）、\`"gift"\`（礼物/人情）、\`"service"\`（服务/工具/兼职）、\`"lodging"\`（住宿）、\`"intel"\`（情报/门路）、\`"medical"\`（药品/补给）、\`"luxury"\`（奢华/贵重）、\`"general"\`（日用品）。
2. \`unitPrice\` 贴合经济量级（如现代约 15-8000；修仙用灵石；古代用银两/文），与主角初始资产量级匹配。
`;
    let res: any;
    try {
      res = await runStepWithSchema(ai, model, prompt, schema, signal);
    } catch (e: any) {
      if (e?.message === 'Aborted') throw e;
      res = await runStepWithSchema(ai, getAlternateTextModel(model), prompt, schema, signal);
    }
    const items = Array.isArray(res?.items) ? res.items : [];
    const allowedCats = new Set(['food', 'luxury', 'lodging', 'service', 'intel', 'medical', 'transport', 'gift', 'general']);
    const cleaned: PriceTableEntry[] = items
      .filter((x: any) => x && x.label && Number.isFinite(Number(x.unitPrice)) && Number(x.unitPrice) > 0)
      .slice(0, 12)
      .map((x: any) => {
        const rawCat = String(x.category || 'general').trim().toLowerCase();
        const cat = (allowedCats.has(rawCat) ? rawCat : 'general') as PriceTableEntry['category'];
        return {
          category: cat,
          item: String(x.label).trim(),
          price: Math.round(Number(x.unitPrice)),
          unit: String(x.currencyUnit || '元').trim(),
          note: x.note ? String(x.note).trim() : undefined,
        };
      });
    return cleaned.length >= 4 ? cleaned : fallback;
  } catch (err: any) {
    if (err?.message === 'Aborted') throw err;
    return fallback;
  }
}

async function generateWorldLoreAndEvents(params: {
  ai: GoogleGenAI;
  model: string;
  mode: 'novel' | 'original';
  novelInfo?: { name: string; chapter: string };
  novelResearch?: string;
  userInput: string;
  presetPlot?: string;
  protagonistName: string;
  protagonistBio?: string;
  females: any[];
  secondaryCharacters?: any[];
  eraTone: string;
  mapSummaryText?: string;
  targetEventCount?: number;
  powerSystemProfile?: { systemName: string; isRealistic: boolean; importance: string };
  onSubProgress?: (detail: string) => void;
  signal?: AbortSignal;
}): Promise<{ worldLore: string; worldEvents: WorldEventNode[] }> {
  const {
    ai,
    model: initialModel,
    mode,
    novelInfo,
    novelResearch,
    userInput,
    presetPlot,
    protagonistName,
    protagonistBio,
    females,
    secondaryCharacters = [],
    eraTone,
    mapSummaryText = '',
    targetEventCount: rawTargetCount,
    powerSystemProfile,
    onSubProgress,
    signal,
  } = params;

  let activeModel = initialModel;
  const targetEventCount = Math.max(30, Math.min(120, Math.round(Number(rawTargetCount) || 65)));

  const femaleRosterSummary = females.map(f => ({
    Name: f.Name,
    Identity: f.Identity || '',
    Relationship: f.Relationship || '陌生',
    Personality: (f.Personality || '').slice(0, 120),
    Core_Motivation: (f.Core_Motivation || '').slice(0, 100),
    Active_Agenda: (f.Active_Agenda || '').slice(0, 100),
    Bio: (f.Bio || '').slice(0, 160),
    Secrets: f.Known_Secrets || [],
  }));

  const combinedReqText = `${userInput || ''}\n${presetPlot || ''}`;
  const specialRouteMatches = combinedReqText.match(/(?:黑化|魔道|入魔|堕落|复仇|篡位|反派|霸道|退婚|灭门|暗线|第二主线|双主线|隐藏路线|支线世界线|恶役|邪道|叛逃)[^\n，。；]{0,24}/g) || [];
  const requestedSpecialRoutes = Array.from(new Set(specialRouteMatches.map(s => s.trim()).filter(Boolean)));
  const specialRouteDirective = requestedSpecialRoutes.length > 0
    ? `【⚠️ 玩家明确要求的专属支线/第二主线（必须完整落地为多步因果链！）】：\n检测到玩家提出了以下特殊路线诉求：${requestedSpecialRoutes.join('；')}。\n你**必须**专门为该路线构建一条由 **8~14 个因果相连事件** 组成的独立分支主线（统一标注 \`routeTag: "${requestedSpecialRoutes[0].slice(0, 14)}"\`），配置明确的触发起点（如抉择事件/特殊心魔/禁术秘籍/背叛契机）、递进升级节点（通过 \`requiredCompletedEvents\` 串联）、以及与正道/常规主线互斥的 \`mutexGroup\` 分岔锁！`
    : `【有机支线与可选第二主线设计】：除核心主线外，请结合本世界观气质自主设计 2~3 条独立的趣味支线事件链（如暗线调查、势力密谋、个人成长奇遇）以及至少 1 条高张力分岔路线（如偏执/黑化/破局第二主线，设 \`routeTag\` 与互斥 \`mutexGroup\`），供玩家按选择自然走入不同世界线！`;

  const canonGuard = mode === 'novel' && novelInfo
    ? `【小说模式原著联网实据（世界观与全部因果事件必须严格贴合《${novelInfo.name}》“${novelInfo.chapter}”前后原著时代背景、势力冲突与真实大事件）】\n${novelResearch || `《${novelInfo.name}》原著背景`}\n${userInput ? `【玩家补充】：${userInput}` : ''}`
    : `【玩家世界观设定】：${userInput || '自定义世界'}`;

  const mapAnchorBlock = mapSummaryText
    ? `\n【已生成的个性化三维世界地图（事件 location 与 requiredLocationKeywords 必须优先一字不差地锚定在以下已存在地名上！）】\n${mapSummaryText}\n`
    : '';

  // Part 1: Worldview Backdrop & Environment Lore (concise, atmospheric; concrete conflicts live inside Events!)
  onSubProgress?.('正在撰写法则、地理风貌与时代背景（World_Lore）...');
  const lorePrompt = `
你是交互式沙盒叙事游戏的首席世界观架构师。当前模式为【因果树网事件触发模式（最高支持 120 个因果事件）】。
请编写一份精炼、极具沉浸感与画面感的《世界观背景与环境总设定（World_Lore）》（目标篇幅：**1800 - 2800 汉字**，只输出纯文本与 Markdown 标题）。

【核心定位原则（CRITICAL）】：
- **世界观主要负责介绍时代背景、地理风貌、日常生态、社会运转法则与宏观势力格局**；
- **不要**把大量具体剧情剧透、角色未来感情走向清单或逐条事件剧透堆砌在世界观文本里——具体冲突、势力阴谋、人物转折与支线故事将在下一步自然融入因果事件网络！

文风规范：${eraTone}
${OUTLINE_ANTI_AI_RULES}
主角：${protagonistName}（${protagonistBio || '故事主角'}）
核心可攻略角色：${JSON.stringify(femaleRosterSummary)}
${secondaryCharacters.length > 0 ? `关键配角/势力人物：${JSON.stringify(secondaryCharacters.map((s: any) => ({ Name: s.Name, Identity: s.Identity || '', Bio: (s.Bio || '').slice(0, 100) })))}` : ''}
${canonGuard}
${mapAnchorBlock}
${presetPlot ? `【玩家预设背景线索参考】：\n${presetPlot}` : ''}

请按以下三节撰写：
## 一、时代背景、地理风貌与生活质感
（描绘该世界的气候时令、街景建筑、交通通讯、货币物价与日常风俗，让故事落脚在真实可触的环境中。）
## 二、社会规则、阶层秩序与势力版图
（交代主要势力/门派/家族/机构/学府的分布、彼此微妙平衡、潜规则与晋升评价标准。）
## 三、开局时刻的氛围与暗流底色
（只交代故事起点这一刻的宏观空气与潜在张力，点到为止，把真正的情节引爆留给事件树网。）
`;

  const runLoreCall = async (targetModel: string) =>
    fetchWithRetry(
      async () =>
        ai.models.generateContent({
          model: targetModel,
          contents: lorePrompt,
          config: {
            systemInstruction: SYSTEM_INSTRUCTION,
            ...withOptionalTemperature(targetModel, 0.72),
            thinkingConfig: { thinkingLevel: resolveThinkingLevel(targetModel, ThinkingLevel.MEDIUM) },
            maxOutputTokens: 12288,
            tools: mode === 'novel' && novelInfo && !novelResearch ? [{ googleSearch: {} }] : undefined,
          },
        }),
      2,
      signal
    );

  let loreResp: any;
  try {
    loreResp = await runLoreCall(activeModel);
  } catch (err: any) {
    if (signal?.aborted || err?.message === 'Aborted') throw err;
    if (isTransientOverloadOrQuotaError(err)) {
      markModelOverloaded(activeModel);
      activeModel = getAlternateTextModel(activeModel);
      loreResp = await runLoreCall(activeModel);
    } else {
      throw err;
    }
  }

  let worldLore = (loreResp.text || '').trim();
  worldLore = await polishPlotOutlineAntiAI(ai, activeModel, worldLore, eraTone, signal);

  // Helper: execute one event batch with strict schema -> relaxed JSON fallback -> bidirectional model fallback
  const runEventBatch = async (batchPrompt: string, batchLabel: string, thinking: ThinkingLevel): Promise<any[]> => {
    const attemptWithModel = async (targetModel: string): Promise<any[]> => {
      try {
        const resp = await fetchWithRetry(
          async () =>
            ai.models.generateContent({
              model: targetModel,
              contents: batchPrompt,
              config: {
                systemInstruction: SYSTEM_INSTRUCTION,
                responseMimeType: "application/json",
                responseSchema: WORLD_EVENT_LIST_SCHEMA,
                thinkingConfig: { thinkingLevel: resolveThinkingLevel(targetModel, thinking) },
                maxOutputTokens: 32768,
              },
            }),
          1,
          signal
        );
        const parsed = parseJsonSafely(resp.text || "{}");
        if (Array.isArray(parsed?.events) && parsed.events.length > 0) return parsed.events;
        throw new Error('RETRYABLE_JSON_ERROR: Empty events array');
      } catch (strictErr: any) {
        if (signal?.aborted || strictErr?.message === 'Aborted') throw strictErr;
        const msg = String(strictErr?.message || '');
        const status = Number(strictErr?.status || strictErr?.code || 0);
        if (msg.includes('RETRYABLE_JSON_ERROR') || status === 400 || /schema|INVALID_ARGUMENT|nesting/i.test(msg)) {
          console.warn(`[EventBatch:${batchLabel}] Strict schema failed on ${targetModel}, retrying relaxed JSON mode...`);
          const resp = await fetchWithRetry(
            async () =>
              ai.models.generateContent({
                model: targetModel,
                contents: `${batchPrompt}\n\n【重要输出格式】只输出一个完整合法的 JSON 对象：{"events":[{ "id":"evt_01", "title":"...", "category":"...", "scale":"small|medium|large", "routeTag":"主线|支线|角色支线|黑化线", "eventArchetype":"...", "summary":"...", "foreshadowHint":"...", "location":"...", "timeWindowText":"...", "purpose":"...", "hiddenAgenda":"...", "potentialIncidents":["..."], "priority":60, "mutexGroup":"可选", "involvedCharacters":["..."], "onCompleteFlags":["..."], "conditions":{...}, "choices":[...], "outcomes":{...} }]}，不要输出任何额外说明或注释。`,
                config: {
                  systemInstruction: SYSTEM_INSTRUCTION,
                  responseMimeType: "application/json",
                  thinkingConfig: { thinkingLevel: resolveThinkingLevel(targetModel, ThinkingLevel.LOW) },
                  maxOutputTokens: 32768,
                },
              }),
            2,
            signal
          );
          const parsed = parseJsonSafely(resp.text || "{}");
          return Array.isArray(parsed?.events) ? parsed.events : [];
        }
        throw strictErr;
      }
    };

    try {
      return await attemptWithModel(activeModel);
    } catch (err: any) {
      if (signal?.aborted || err?.message === 'Aborted') throw err;
      if (isTransientOverloadOrQuotaError(err)) {
        markModelOverloaded(activeModel);
        const alt = getAlternateTextModel(activeModel);
        console.warn(`[EventBatch:${batchLabel}] Switching model ${activeModel} -> ${alt} due to: ${String(err?.message || '').slice(0, 120)}`);
        activeModel = alt;
        return await attemptWithModel(activeModel);
      }
      throw err;
    }
  };

  const canonicalNames = [
    protagonistName,
    ...females.map(f => f.Name),
    ...secondaryCharacters.map((s: any) => s.Name).filter(Boolean),
  ];

  // Plan balanced multi-batch sizes (max ~32 events per batch to ensure rich detail & zero JSON truncation!)
  const batchPlan: Array<{ label: string; count: number; focus: string }> = [];
  if (targetEventCount <= 48) {
    const b1 = Math.ceil(targetEventCount * 0.54);
    const b2 = targetEventCount - b1;
    batchPlan.push(
      { label: '第1批·核心主线/势力危机/分岔路线', count: b1, focus: 'backbone_and_special_route' },
      { label: '第2批·角色专属支线/好感调教/偶遇与多条件隐藏事件', count: b2, focus: 'characters_and_side_quests' }
    );
  } else if (targetEventCount <= 85) {
    const b1 = Math.round(targetEventCount * 0.38);
    const b2 = Math.round(targetEventCount * 0.34);
    const b3 = targetEventCount - b1 - b2;
    batchPlan.push(
      { label: '第1批·开局引子/大势主线/势力阴谋/特殊分岔主线', count: b1, focus: 'backbone_and_special_route' },
      { label: '第2批·全角色个人深度弧光/互斥修罗场/表白与调教链', count: b2, focus: 'character_arcs_and_mutex' },
      { label: '第3批·地点偶遇/有机支线/复合多重条件秘密事件', count: b3, focus: 'side_quests_and_compound_gates' }
    );
  } else {
    const b1 = Math.round(targetEventCount * 0.28);
    const b2 = Math.round(targetEventCount * 0.28);
    const b3 = Math.round(targetEventCount * 0.24);
    const b4 = targetEventCount - b1 - b2 - b3;
    batchPlan.push(
      { label: '第1批·开局切入/主线大势/势力布局/专属第二主线起手', count: b1, focus: 'backbone_and_special_route' },
      { label: '第2批·全角色个人深度弧光/人物互斥支线/表白调教链', count: b2, focus: 'character_arcs_and_mutex' },
      { label: '第3批·AI原创支线世界线/地图偶遇/复合多重条件奇遇', count: b3, focus: 'side_quests_and_compound_gates' },
      { label: '第4批·中后期高潮收束/第二主线终局/多重抉择大事件', count: b4, focus: 'late_convergence_and_payoffs' }
    );
  }

  const sharedRulesBlock = `
【核心角色名录（涉及人物名、minAffection、maxAffection、minCorruption、requiredAlive 必须100%一字不差使用以下姓名）】
- 主角：${protagonistName}
- 可攻略女性角色：${females.map(f => `${f.Name}(${f.Identity || f.Relationship || '角色'})`).join('、')}
- 重要配角（如有）：${secondaryCharacters.map((s: any) => s.Name).join('、') || '可酌情引用世界观里的反派/长辈'}
${mapAnchorBlock}
【事件质量与因果逻辑铁律（MANDATORY）】
1. **事件描述必须丰满具象**：
   - \`summary\` 必须达到 **55~110 汉字**，清晰交代**前因、具体冲突、在场各方筹码与触发后的关键博弈**，绝不写一句干瘪流水账！
   - 必填 \`location\`（必须优先使用上方个性化地图的唯一规范地名，同一地点全网一字不差）、\`purpose\`（表面目的）、\`hiddenAgenda\`（暗中盘算/真实企图）、\`potentialIncidents\`（2-3个可能衍生突发变故）、\`foreshadowHint\`（具体可感的前兆风声）、\`outcomes\`（\`onSuccess\` / \`onFailure\` / \`onTimeout\` 明确奖惩与标志位）。
   - 重要转折事件务必配置 2-3 个有实质差异的 \`choices\` 分支选项。
2. **严谨清晰的前提条件与截止日期（CRITICAL）**：
   - **限时事件必须设合理有限 \`maxDay\`**：凡 \`daily_milestone\`（考核/大比/典礼）、\`faction_scheme\`（反派阴谋/商战）、\`world_crisis\`（入侵/劫难）、\`appointment\`（约定）、\`probabilistic_encounter\`（阶段偶遇），**严禁漏写 \`maxDay\` 或填 999/无穷大**，必须结合剧情节奏给出具体有限的 \`minDay\` 与 \`maxDay\`（如第 5~14 天、第 18~35 天）！
   - **仅无固定时效的个人感情/身世节点**（如 \`romance_confession\` 表白、\`corruption_submit\` 臣服、\`character_personal_arc\` 个人宿命、\`clue_discovery\` 线索）允许不设 \`maxDay\`（永久开放等待条件成熟）。
   - **广泛运用复合多重前置条件（Multi-Condition Gates）**：
     - 除少数“偷听密谈/准点撞见”类事件只需前置事件 + 地点 + 具体时间窗口 + 主角在场外，**至少 65% 的中后期与关键事件必须同时组合 2~5 项严格判断条件**（如 \`requiredCompletedEvents\` + \`minAffection\`/\`minCorruption\` + \`requiredPresentCharacters\` + \`minCharm\`/\`minIntelligence\`/\`minProtagonistPower\` + \`requiredItems\` + \`location\`/\`requiredLocationKeywords\` + \`timeWindowText\`/\`startHour\`/\`endHour\`）！
     - **人物同场与主角在场双约束**：凡告白（\`romance_confession\`）、臣服（\`corruption_submit\`）、当面谈判/对质事件，不仅需设 \`requiresProtagonistAction: true\` 与好感/属性门槛，还应写明 \`requiredPresentCharacters\`（例如告白必须目标角色与主角在场）；无需主角操作的背景推演/外敌入侵事件则设 \`requiresProtagonistAction: false\`。
     - **支持复杂群体门槛**：大结局、黑化霸主线或后宫大圆满事件，可使用 \`minCharactersCorruptionCount: { count, value }\`（如至少若干位核心角色调教度 ≥ 70）或 \`minCharactersAffectionCount: { count, value }\`（如多位角色好感度 ≥ 80）！
   - 凡 \`requiredItems\` 必须写具体前缀/编号物品名（如 \`"青云宗密库铜牌"\`、\`"001号实验室门禁卡"\`），严禁泛写 \`"钥匙"\`！
3. **routeTag 与 mutexGroup 分支互斥**：
   - 每个事件填写清晰的 \`routeTag\`（如 \`"主线"\`、\`"势力线"\`、\`"角色支线·某角色"\`、\`"黑化线"\`、\`"隐藏支线"\`）。
   - 互斥分支（正邪抉择、不同女角色立场冲突、某人物互斥支线、第二主线与默认主线分道扬镳）必须赋予同一个 \`mutexGroup\` 名称，并通过 \`forbiddenEvents\` / \`forbiddenFlags\` 确保分支选择产生真实不可逆的世界线分化！
4. **武力值与战斗技能事件联动（当前武力体系：${powerSystemProfile?.systemName || '体质'}｜${powerSystemProfile?.isRealistic ? '现实世界·次要体质模式' : '核心战斗世界观'}）**：
${powerSystemProfile?.isRealistic
  ? `   - 当前为现实世界观，\`${powerSystemProfile.systemName}\` 属于次要辅助属性：**严禁设计大量打怪修炼或玄幻战力事件**！仅在合理剧情下偶尔安排 1~3 个贴近现实的肢体冲突事件（如校园霸凌、夜路防身、体能特训或特殊实验室试剂测试），奖励/技能上限为现实技巧（如拳击、散打防身）。`
  : `   - 必须自然融入若干与「${powerSystemProfile?.systemName || '武力'}」紧密相关的核心节点：① **刺杀/埋伏绝境事件**（在 summary 与 outcomes.onFailure 中写明若武力值过低将重伤甚至当场暴毙，除非凭技能周旋或外援相救）；② **隐秘强者历练/秘境考验事件**（同时设置 \`conditions.minProtagonistPower\` 与 \`conditions.minIntelligence\` 双重门槛）；③ **秘籍/秘药/魂环/强化试剂奇遇事件**（在 \`outcomes.onSuccess\` 中提供 \`powerDelta\` 提升与 \`unlockSkills\` 解锁或精进新技能）。`}
`;

  let allRawEvents: any[] = [];
  for (let bIdx = 0; bIdx < batchPlan.length; bIdx++) {
    const batch = batchPlan[bIdx];
    const startNum = allRawEvents.length + 1;
    const endNum = startNum + batch.count - 1;
    onSubProgress?.(`正在构建事件网 ${batch.label}（目标累计 ${Math.min(targetEventCount, endNum)} / ${targetEventCount} 条）...`);

    const existingDigest = allRawEvents.length > 0
      ? `\n【前序批次已生成的事件节点（共 ${allRawEvents.length} 条 — 严禁标题重复！请务必用 requiredCompletedEvents / anyCompletedEvents / parentEventId / linkedEvents / mutexGroup 与下列已有 ID 深度串联！）】\n` +
        allRawEvents.map((e, idx) => `${e.id || `evt_${idx + 1}`} [${e.routeTag || e.category}|D${e.conditions?.minDay ?? 1}~${e.conditions?.maxDay ?? '∞'}|${e.location || '未定'}${e.mutexGroup ? `|互斥:${e.mutexGroup}` : ''}] ${e.title}`).join('\n').slice(0, 5200)
      : '';

    let focusInstructions = '';
    if (batch.focus === 'backbone_and_special_route') {
      focusInstructions = `
【本批专项任务（共生成 ${batch.count} 个事件，ID 从 evt_${String(startNum).padStart(2, '0')} 到 evt_${String(endNum).padStart(2, '0')}）】
1. **开局切入点（6~8 个）**：第 1~4 天可自然触发的初始线索、初次危机、身份试探与早期人物交集，为后续事件链铺设 \`onCompleteFlags\` 与前置节点。
2. **宏观大势与大型连锁事件（2~3 组 \`scale: "large"\`）**：每个 \`scale: "large"\` 核心大事件下至少配套 2 个以它为 \`parentEventId\` 和 \`requiredCompletedEvents\` 的中小型子事件，构成真实的多阶段危机链。
3. **势力暗流与定期考核**：包含限时 \`faction_scheme\` 与 \`daily_milestone\`（必须带具体有限 \`minDay\`/\`maxDay\`！）。
4. ${specialRouteDirective}
`;
    } else if (batch.focus === 'character_arcs_and_mutex') {
      focusInstructions = `
【本批专项任务（共生成 ${batch.count} 个事件，ID 从 evt_${String(startNum).padStart(2, '0')} 到 evt_${String(endNum).padStart(2, '0')}）】
1. **全可攻略女角色深度个人弧光线**：为每一位可攻略女角色（${females.map(f => f.Name).join('、')}）建立 3~5 步递进式事件链（初识破冰/心结揭露 -> 危难相助/暗中托付 -> \`character_personal_arc\`(\`hiddenUntilReady: true\`) 高好感 \`romance_confession\` 表白定情 或 高调教 \`corruption_submit\` 心防瓦解），每步都通过 \`requiredCompletedEvents\` + 好感/物品/魅力智力复合门控环环相扣！
2. **人物互斥支线与修罗场（至少 3~4 组 \`mutexGroup\`）**：设计多位女角色之间的立场冲突、吃醋摊牌或互斥选择支线（选择帮 A 会锁定 B 的某条路线或开启完全不同的弥补支线），并留出高魅力/高智力的艰难调和旁路！
3. 确保部分角色事件挂接到第 1 批的主线/势力/特殊分岔事件 ID 上，使人物命运与世界大势紧密交织！
`;
    } else if (batch.focus === 'side_quests_and_compound_gates') {
      focusInstructions = `
【本批专项任务（共生成 ${batch.count} 个事件，ID 从 evt_${String(startNum).padStart(2, '0')} 到 evt_${String(endNum).padStart(2, '0')}）】
1. **AI 原创独立支线事件链（2~3 条完整小支线，每条 3~5 个因果相连节点）**：例如隐秘传承/商业奇遇/悬疑查案/江湖旧怨/校园秘闻，标注 \`routeTag: "隐藏支线·xxx"\`，有独立起承转合与稀有物品/属性/势力声望回报！
2. **个性化地图地点概率偶遇（5~8 个 \`eventArchetype: "probabilistic_encounter"\`）**：分布在不同地图区域，填写 \`requiredLocationKeywords\`、每日 \`startHour\`/\`endHour\`、有限生命周期 \`minDay\`/\`maxDay\`、\`triggerProbability\` (0.25~0.55) 与 \`terminateOnFlags\`。
3. **高阶复合多重条件隐藏事件（至少 6 个）**：同时组合 3~4 项条件（例如：特定前置事件 + 持有某具体特殊物品 + 某角色好感 ≥ 阈值 + 智力/魅力 ≥ 阈值 + 特定时段/地点），带来高含金量秘密真相或扭转战局的底牌！
`;
    } else {
      focusInstructions = `
【本批专项任务（共生成 ${batch.count} 个事件，ID 从 evt_${String(startNum).padStart(2, '0')} 到 evt_${String(endNum).padStart(2, '0')}）】
1. **中后期高潮事件链与多路线收束**：承接前 3 批的已有事件 ID，为常规主线、专属第二主线（如黑化/复仇线）与核心角色弧光补齐中后期关键转折与终局决战节点！
2. **高风险多重抉择事件（广泛配置 \`choices\`）**：每个重大终局/分岔节点提供 2~3 个差异显著的抉择分支，直接改写势力格局、人物生死/归宿与世界状态锁。
3. 补足任何前期尚未有后续回响的重要伏笔与互斥分支闭环，确保全网因果连贯、无悬空死链！
`;
    }

    const batchPrompt = `
你正在为沙盒叙事游戏分批构建高质量因果事件树网（总目标 **${targetEventCount} 个事件**，当前执行 **${batch.label}**）。
${canonGuard}
${presetPlot ? `【必须融入事件网的玩家预设事件/特殊世界线要求】：\n${presetPlot}\n` : ''}
【世界观背景摘录】
${worldLore.slice(0, 2200)}
${sharedRulesBlock}
${existingDigest}
${focusInstructions}
严格要求：本批务必精准输出 **${batch.count} 个**内容丰满、绝不敷衍、与前序不重题的高质量事件节点！
`;

    try {
      const batchEvents = await runEventBatch(batchPrompt, batch.label, bIdx === 0 ? ThinkingLevel.MEDIUM : ThinkingLevel.LOW);
      if (batchEvents.length > 0) {
        allRawEvents = allRawEvents.concat(batchEvents);
      }
    } catch (batchErr: any) {
      if (signal?.aborted || batchErr?.message === 'Aborted') throw batchErr;
      console.warn(`[EventTemplateGen] Batch ${batch.label} failed (${batchErr?.message}), continuing with ${allRawEvents.length} accumulated events.`);
      if (allRawEvents.length === 0) throw batchErr;
    }
  }

  let repairedEvents = ensureLargeEventFollowups(
    validateAndRepairEventGraph(allRawEvents, canonicalNames),
    canonicalNames
  );

  // Top-up pass if we landed significantly below target (e.g., < 75% of target or < 30)
  const minAcceptable = Math.max(30, Math.floor(targetEventCount * 0.78));
  if (repairedEvents.length < minAcceptable) {
    const deficit = Math.min(34, targetEventCount - repairedEvents.length);
    const existingIds = repairedEvents.map(e => `${e.id}:${e.title}`).join('；');
    onSubProgress?.(`正在补齐剩余 ${deficit} 个事件节点以完善因果闭环...`);
    try {
      const topUpPrompt = `
当前已生成 ${repairedEvents.length} 个事件节点，距离目标 ${targetEventCount} 个还差 ${deficit} 个。
请紧接补充 **${deficit} 个**全新、描写充实（summary >= 55字）的因果事件（ID 从 \`evt_${String(repairedEvents.length + 1).padStart(2, '0')}\` 起顺延，严禁与已有事件标题重复），并务必通过 \`requiredCompletedEvents\`/\`anyCompletedEvents\`/\`mutexGroup\` 与已有事件 ID 串联！
已有事件摘要：${existingIds.slice(0, 3200)}
${sharedRulesBlock}
${specialRouteDirective}
`;
      const extraEvents = await runEventBatch(topUpPrompt, 'TopUp', ThinkingLevel.LOW);
      repairedEvents = ensureLargeEventFollowups(
        validateAndRepairEventGraph([...repairedEvents, ...extraEvents], canonicalNames),
        canonicalNames
      );
    } catch (err: any) {
      if (signal?.aborted || err?.message === 'Aborted') throw err;
      console.warn('[EventTemplateGen] Event top-up failed:', err?.message);
    }
  }

  if (repairedEvents.length > 120) {
    repairedEvents = validateAndRepairEventGraph(repairedEvents.slice(0, 120), canonicalNames).slice(0, 120);
  }

  return { worldLore, worldEvents: repairedEvents };
}

async function generateInitialSpatialMap(params: {
  ai: GoogleGenAI;
  model: string;
  initLocation: string;
  userInput: string;
  mapPrompt?: string;
  novelResearch?: string;
  loreOrOutline: string;
  protagonistName?: string;
  females?: Array<{ Name: string; Identity?: string; Relationship?: string; Bio?: string }>;
  worldEvents?: WorldEventNode[];
  mainPlots?: string[];
  signal?: AbortSignal;
}): Promise<{ worldZones: WorldZone[]; worldLocations: WorldLocation[] }> {
  const {
    ai,
    model,
    initLocation,
    userInput,
    mapPrompt,
    novelResearch,
    loreOrOutline,
    protagonistName,
    females = [],
    worldEvents = [],
    mainPlots = [],
    signal,
  } = params;

  const eventVenues = Array.from(
    new Set(
      worldEvents
        .flatMap((e) => [e.location, ...(e.conditions?.requiredLocationKeywords || [])])
        .map((s) => String(s || '').trim())
        .filter((s) => s.length >= 2 && s.length <= 28)
    )
  ).slice(0, 32);

  const inferredScale = detectWorldScale(`${userInput}\n${loreOrOutline}\n${novelResearch || ''}`);
  const isGrandWorld = inferredScale === 'grand_world';

  const schema = {
    type: Type.OBJECT,
    properties: {
      worldScale: { type: Type.STRING },
      zones: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            name: { type: Type.STRING },
            city: { type: Type.STRING },
            region: { type: Type.STRING },
            description: { type: Type.STRING },
            centerX: { type: Type.NUMBER },
            centerY: { type: Type.NUMBER },
            radiusMeters: { type: Type.NUMBER },
            densityTier: { type: Type.STRING },
          },
          required: ["name", "city", "description", "centerX", "centerY", "radiusMeters", "densityTier"],
        },
      },
      locations: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            name: { type: Type.STRING },
            aliases: { type: Type.ARRAY, items: { type: Type.STRING } },
            city: { type: Type.STRING },
            region: { type: Type.STRING },
            zoneName: { type: Type.STRING },
            x: { type: Type.NUMBER },
            y: { type: Type.NUMBER },
            z: { type: Type.NUMBER },
            floorLabel: { type: Type.STRING },
            category: { type: Type.STRING },
            description: { type: Type.STRING },
            isSpawnOrigin: { type: Type.BOOLEAN },
            isOwnedBase: { type: Type.BOOLEAN },
          },
          required: ["name", "city", "zoneName", "x", "y", "z", "category", "description"],
        },
      },
    },
    required: ["zones", "locations"],
  };

  const spatialPrompt = `
你是交互式叙事世界的【个性化三维地理空间与区域架构师】。请为当前剧本建立完整、高度贴合现实尺度的【三维坐标地点库 + 城市层级 + 具体小区域网】。
${mapPrompt && mapPrompt.trim() ? `
【⭐ 作者/玩家自定义个性化地图设计要求（最高优先级，必须100%忠实还原！）】
${mapPrompt.trim()}
**硬性要求**：上述作者描述中提及的每一个区域板块、核心建筑、势力地盘、方位关系、地标名称与高低层次，必须逐一精准落位到 \`zones\` 和 \`locations\` 中，并围绕它们自然延展出配套的周边设施！
` : ''}
【三维坐标系与现实尺度铁律（MANDATORY）】
1. **原点与方向**：
   - 主角出生点/初始地点「${initLocation || '初始地点'}」坐标必须精确为 **(X=0, Y=0, Z=0)**，标记 \`isSpawnOrigin: true\`。
   - **上北下南左西右东**：\`+Y = 北\`（米），\`-Y = 南\`（米），\`-X = 西\`（米），\`+X = 东\`（米）。
   - **Z 轴海拔/楼层（米）**：地面/1F 为 \`0\`，每高一层约 \`+3.5m\`（如三楼 \`7\`, 顶楼 \`17.5\`, 山崖高台 \`+45\` ~ \`+900\`）；地下室/地铁站/地宫/冰窖为负值（\`-4\` ~ \`-120\`）。
2. **引入「城市（\`city\`）」与具体小区域（\`zones\`）概念（CRITICAL！）**：
   - 每个 \`zone\` 和 \`location\` 必须填写所属城市/聚落 \`city\`（如「大理城」「姑苏城」「洛阳城」「兴庆府」「东海市」），以及可选所属大疆域 \`region\`（如「大理国」「大宋江南」「西夏」「辽国」）。
   - **初始只列出当前剧本实际涉及的城市**（例如大理国虽有大理、昆明等多城，但模板初始只需收录初始剧情和事件真正用到的城市，无需把无关城市一一罗列！）。
   - **同城近距约束**：归属同一个 \`city\` 的不同地点，距离必须符合城市内现实尺度（同院落几十米，同城不同地标一般 **1km ~ 12km** 内）；相距数十至数百公里的不同城镇必须分属不同 \`city\`！
   - **严禁将宏观大地貌作为 \`zones\`（区域）！** 例如「契丹草原」「江南水乡」「西域大漠」「中原大地」「无尽海域」这类大尺度地貌**绝对不可以作为 \`WorldZone\`**（它们只能写在 \`region\` 或描述里）！\`zones\` 必须是具体的、有明确范围的小区域/建筑群/山谷/关隘，例如：「契丹皇宫」「辽军中军营区」「大理镇南王府」「大理皇城区」「姑苏燕子坞」「无量山剑湖宫区」「少室山少林寺区」。
3. **${isGrandWorld ? '大世界真实万里尺度 + 有疏有密分布（GRAND WORLD — CRITICAL！）' : '非等密度真实地理分布（CRITICAL）'}**：
${isGrandWorld ? `   - 当前剧本属于【大世界跨地域世界观（武侠/修仙/多城古风/玄幻大陆）】！**严禁把横跨数省各国的大地图压缩到 4~5 公里之内！必须按真实地理距离拉足坐标（单位仍为米）**：
     * **微距高密度（dense，同府邸/宗门/院落内部，相距 25m ~ 120m）**：为核心据点或起始大建筑群生成多个具体子地点（例如「大理镇南王府」区域内可同时细化出「镇南王府·段誉卧房」「镇南王府·王妃静苑」「镇南王府·王府藏书阁」「镇南王府·茶花后院」等，相距仅 30m ~ 80m）。
     * **城内中密度（medium，同城市不同地标，相距 1,000m ~ 10,000m / 1~10km）**：例如「大理镇南王府」距「大理皇宫」「玉虚观」「天龙寺」约 2km ~ 6km，同属 \`city: "大理城"\`。
     * **城郊/周边山谷（20,000m ~ 90,000m / 20~90km）**：如城郊古刹、周边山谷寨堡。
     * **跨城市/跨省/跨国极稀疏（sparse，相距 180,000m ~ 2,500,000m / 180km ~ 2,500km+）**：不同城市/诸侯国/边关/域外势力必须拉开几百到数千公里的真实距离（例如大理到姑苏/洛阳约 1,400~1,800km，大理到雁门关/契丹皇宫约 1,900~2,400km）！
   - 初始可稍微多生成一些具体地点（建议 **18~30 个地点，6~12 个具体小区域**），做到真正「有疏有密」：府邸/山门内部精细到房间院落，城与城之间广袤留白！
   - \`worldScale\` 设为 \`"grand_world"\`。` : `   - **主角常活动核心区域高密度（dense，内部建筑相距 20m ~ 280m）**：布置 **8~15 个** 真实微距核心地点（含主要人物各自的专属场所，如某角色的画室/药庐/实验室/办公室/别院）。
   - **中距离城市/势力枢纽中等密度（medium，距原点 1,200m ~ 6,500m）**：包含商业街、码头/车站、势力驻地、会所、合作集团大厦、擂台/茶楼等 5~9 个地点。
   - **远郊/偏远秘境极稀疏（sparse，距原点 10,000m ~ 28,000m）**：设 2~4 个重要地标（如远山禁地、荒野古刹、郊区旧厂），其余广袤郊区留白！
   - \`worldScale\` 设为 \`"local"\` 或 \`"regional"\`。`}
4. **防混淆、防重叠与唯一前缀命名铁律（CRITICAL）**：
   - **严禁不同地点生成在相同坐标或互相混淆！** 每个独立地点必须拥有独立且符合真实地理方位的坐标（同建筑不同楼层可共享 X/Y 但 Z 不同；其余任意两处不同地点水平间距至少 ≥ 25m，不同城市间距至少 ≥ 50km！）。例如「大理镇南王府」与「中原聚贤庄」分属不同城市、相距上千公里，绝不可混为一谈或落在同一坐标！
   - 必须包含作者地图描述、玩家设定与事件提到的地点，**严禁重复生成指代同一物理场所的重复条目**。
   - **禁止光秃秃的泛称地名**！每个建筑/场所都必须带有可区分于同类的**独特前缀**（优先人物/归属/机构名，原文未给时拟定贴合时代风格的专名）：例如「镇南王府·段誉卧房」「婉悦画室」「苏曼青宴会厅」「圣路易斯男生宿舍一号楼」「青云宗藏经阁」。
   - 每个地点务必填写简明具体的 **\`description\` 辅助判别说明**和常见短称 **\`aliases\`**。
   - **严禁把过程性道路/车内等非固定地标（如「雨中的街道」「回家的路上」「马路上」「车内」）收录为永久地图地点**。
   - \`category\` 从 \`"building" | "outdoor" | "campus" | "commercial" | "residential" | "transport" | "wilderness" | "secret_base"\` 选择。

【设定依据】
- 初始出生地点：${initLocation}
${protagonistName ? `- 主角：${protagonistName}` : ''}
${females.length > 0 ? `- 核心角色及专属场所线索：${females.map(f => `${f.Name}(${f.Identity || f.Relationship || ''}：${(f.Bio || '').slice(0, 60)})`).join('；')}` : ''}
- 玩家/作者输入：${userInput}
${novelResearch ? `- 原著地理考据：\n${novelResearch.slice(0, 1400)}` : ''}
- 世界观/大纲摘录：\n${loreOrOutline.slice(0, 1800)}
${eventVenues.length > 0 ? `- 必须一字不差纳入的事件关联地名：${eventVenues.join('、')}` : ''}
${mainPlots.length > 0 ? `- 主线剧情高频场景参考：${mainPlots.slice(0, 10).join('；').slice(0, 800)}` : ''}
`;

  try {
    let rawSpatial: any;
    try {
      rawSpatial = await runStepWithSchema(ai, model, spatialPrompt, schema, signal);
    } catch (e: any) {
      if (e?.message === 'Aborted') throw e;
      rawSpatial = await runStepWithSchema(ai, getAlternateTextModel(model), spatialPrompt, schema, signal);
    }

    const fallback = initializeSpatialFallbackMap({
      initLocation,
      loreOrOutline: `${userInput}\n${loreOrOutline}`,
      worldEvents,
      mainPlots,
    });

    const resolvedWorldScale =
      rawSpatial?.worldScale === 'grand_world' || rawSpatial?.worldScale === 'regional' || rawSpatial?.worldScale === 'local'
        ? rawSpatial.worldScale
        : inferredScale;

    const rawZonesInput = Array.isArray(rawSpatial?.zones) ? rawSpatial.zones : [];
    const zoneNameToId = new Map<string, string>();
    const parsedZones: WorldZone[] = [];

    for (let i = 0; i < rawZonesInput.length; i++) {
      const z = rawZonesInput[i];
      const rawZName = String(z?.name || '').trim();
      const name = sanitizeZoneNameIfMacroLandform(rawZName);
      if (!name || zoneNameToId.has(name)) continue;
      const cx = Number.isFinite(Number(z.centerX)) ? Math.round(Number(z.centerX)) : 0;
      const cy = Number.isFinite(Number(z.centerY)) ? Math.round(Number(z.centerY)) : 0;
      const radius = Math.max(80, Number.isFinite(Number(z.radiusMeters)) ? Math.round(Number(z.radiusMeters)) : 350);
      const tier = z?.densityTier === 'dense' || z?.densityTier === 'medium' || z?.densityTier === 'sparse'
        ? z.densityTier
        : (Math.hypot(cx, cy) < 900 ? 'dense' : Math.hypot(cx, cy) < 12000 ? 'medium' : 'sparse');
      const id = `zone_ai_${i + 1}`;
      zoneNameToId.set(name, id);
      parsedZones.push({
        id,
        name,
        city: String(z?.city || '').trim() || undefined,
        region: String(z?.region || '').trim() || undefined,
        description: String(z?.description || name).trim(),
        center: { x: cx, y: cy },
        radiusMeters: radius,
        densityTier: tier,
        boundaryPolygon: [],
      });
    }

    let zones = parsedZones.length > 0 ? parsedZones : fallback.zones;
    let locations: WorldLocation[] = [];

    // Always anchor spawn origin at (0,0,0) first
    const rawLocsInput = Array.isArray(rawSpatial?.locations) ? rawSpatial.locations : [];
    const originMetaFromAI = rawLocsInput.find((l: any) => l?.isSpawnOrigin || String(l?.name || '').trim() === String(initLocation || '').trim());
    const spawnRes = resolveOrCreateLocation({
      name: initLocation || '初始地点',
      city: originMetaFromAI?.city ? String(originMetaFromAI.city).trim() : parsedZones[0]?.city,
      region: originMetaFromAI?.region ? String(originMetaFromAI.region).trim() : parsedZones[0]?.region,
      zoneName: originMetaFromAI?.zoneName ? sanitizeZoneNameIfMacroLandform(String(originMetaFromAI.zoneName).trim(), initLocation) : parsedZones[0]?.name,
      zones,
      locations,
      coordsHint: { x: 0, y: 0, z: Number.isFinite(Number(originMetaFromAI?.z)) ? Number(originMetaFromAI.z) : 0 },
      isSpawnOrigin: true,
      description: String(originMetaFromAI?.description || '主角出生点与旅程起点坐标原点 (0, 0, 0)').trim(),
      worldLore: `${userInput}\n${loreOrOutline}`,
      worldScale: resolvedWorldScale,
    });
    zones = spawnRes.zones;
    locations = spawnRes.locations;

    for (const loc of rawLocsInput) {
      const name = String(loc?.name || '').trim();
      if (!name) continue;
      const isOrigin = Boolean(loc?.isSpawnOrigin);
      const rawX = Number(loc?.x);
      const rawY = Number(loc?.y);
      const rawZ = Number(loc?.z);
      const coordsHint: Coords3D | undefined =
        isOrigin
          ? { x: 0, y: 0, z: Number.isFinite(rawZ) ? Math.round(rawZ * 10) / 10 : 0 }
          : (Number.isFinite(rawX) && Number.isFinite(rawY)
              ? { x: Math.round(rawX), y: Math.round(rawY), z: Number.isFinite(rawZ) ? Math.round(rawZ * 10) / 10 : 0 }
              : undefined);
      const rawZName = String(loc?.zoneName || '').trim();
      const res = resolveOrCreateLocation({
        name,
        aliases: Array.isArray(loc?.aliases) ? loc.aliases : undefined,
        city: String(loc?.city || '').trim() || undefined,
        region: String(loc?.region || '').trim() || undefined,
        zones,
        locations,
        zoneName: rawZName ? sanitizeZoneNameIfMacroLandform(rawZName, name) : undefined,
        coordsHint,
        floorLabel: String(loc?.floorLabel || '').trim() || undefined,
        category: loc?.category as any,
        description: String(loc?.description || '').trim() || undefined,
        isSpawnOrigin: isOrigin,
        isOwnedBase: Boolean(loc?.isOwnedBase) || undefined,
        worldLore: `${userInput}\n${loreOrOutline}`,
        worldScale: resolvedWorldScale,
        preferProximity: false,
      });
      zones = res.zones;
      locations = res.locations;
    }

    // Ensure every event venue and fallback venue is cleanly registered without duplicates
    for (const venue of [...eventVenues, ...fallback.locations.map((l) => l.name)]) {
      const res = resolveOrCreateLocation({
        name: venue,
        zones,
        locations,
        currentCoords: { x: 0, y: 0, z: 0 },
        worldLore: `${userInput}\n${loreOrOutline}`,
        worldScale: resolvedWorldScale,
        preferProximity: false,
      });
      zones = res.zones;
      locations = res.locations;
    }

    const consolidated = consolidateWorldLocations({
      zones,
      locations,
      events: worldEvents,
      worldLore: `${userInput}\n${loreOrOutline}`,
    });
    zones = ensureZoneEnclosesLocations(consolidated.zones, consolidated.locations);
    locations = consolidated.locations;
    return { worldZones: zones, worldLocations: locations };
  } catch (err: any) {
    if (err?.message === 'Aborted') throw err;
    console.warn('[SpatialGen] AI spatial map generation failed, using deterministic spatial fallback:', err?.message);
    const fb = initializeSpatialFallbackMap({
      initLocation,
      loreOrOutline: `${userInput}\n${loreOrOutline}`,
      worldEvents,
      mainPlots,
    });
    return { worldZones: fb.zones, worldLocations: fb.locations };
  }
}

async function reviseWorldLoreAndEvents(params: {
  ai: GoogleGenAI;
  model: string;
  existingLore: string;
  existingEvents: WorldEventNode[];
  instruction: string;
  females: any[];
  secondaryCharacters: any[];
  protagonistName: string;
  signal?: AbortSignal;
}): Promise<{ worldLore: string; worldEvents: WorldEventNode[] }> {
  const { ai, model, existingLore, existingEvents, instruction, females, secondaryCharacters, protagonistName, signal } = params;
  let updatedLore = existingLore;
  try {
    const loreResp = await fetchWithRetry(
      async () =>
        ai.models.generateContent({
          model,
          contents: `
请根据【用户修改指令】修订下方《世界观与因果背景总设定（World_Lore）》。未涉及修改的原有结构与篇幅完整保留，严禁缩写成提纲！
【用户修改指令】：${instruction}
【最新角色】：主角 ${protagonistName}；女角色 ${females.map(f => f.Name).join('、')}
【原世界观设定】：
${existingLore.slice(0, 9000)}
只输出修订后的纯文本/Markdown：`,
          config: {
            systemInstruction: SYSTEM_INSTRUCTION,
            ...withOptionalTemperature(model, 0.7),
            thinkingConfig: { thinkingLevel: resolveThinkingLevel(model, ThinkingLevel.LOW) },
            maxOutputTokens: 16384,
          },
        }),
      2,
      signal
    );
    const candidateLore = (loreResp.text || '').trim();
    if (candidateLore.length >= Math.max(400, existingLore.length * 0.6)) {
      updatedLore = candidateLore;
    }
  } catch (err: any) {
    if (signal?.aborted || err?.message === 'Aborted') throw err;
  }

  let updatedEvents = existingEvents;
  try {
    const evResp = await fetchWithRetry(
      async () =>
        ai.models.generateContent({
          model,
          contents: `
请根据【用户修改指令】调整下方因果事件网络节点（\`\`\`json 格式遵循 schema，支持最多 120 个节点规模，确保 ID 唯一、依赖不环锁、角色名对齐：主角 ${protagonistName}；女角色 ${females.map(f => f.Name).join('、')}；次要角色 ${secondaryCharacters.map((s: any) => s.Name).join('、')}）。
【用户修改指令】：${instruction}
【当前事件网络（共 ${existingEvents.length} 个）】：
${JSON.stringify(existingEvents)}
`,
          config: {
            systemInstruction: SYSTEM_INSTRUCTION,
            responseMimeType: "application/json",
            responseSchema: WORLD_EVENT_LIST_SCHEMA,
            thinkingConfig: { thinkingLevel: resolveThinkingLevel(model, ThinkingLevel.MEDIUM) },
            maxOutputTokens: 32768,
          },
        }),
      2,
      signal
    );
    const parsedEv = parseJsonSafely(evResp.text || "{}");
    const canonicalNames = [protagonistName, ...females.map(f => f.Name), ...secondaryCharacters.map((s: any) => s.Name)];
    const repaired = validateAndRepairEventGraph(parsedEv?.events || [], canonicalNames);
    if (repaired.length >= 20) {
      updatedEvents = repaired.slice(0, 120);
    }
  } catch (err: any) {
    if (signal?.aborted || err?.message === 'Aborted') throw err;
  }

  return { worldLore: updatedLore, worldEvents: updatedEvents };
}

async function polishPlotOutlineAntiAI(
  ai: GoogleGenAI,
  model: string,
  outline: string,
  eraTone: string,
  signal?: AbortSignal
): Promise<string> {
  const clean = (outline || '').trim();
  if (!clean || countReadableChars(clean) < 400) return clean;

  const sections = clean
    .split(/(?=^#{1,3}\s+|^【第[一二三四五六七八九十\d]+部分)/m)
    .map(s => s.trim())
    .filter(Boolean);

  if (sections.length === 0) return clean;

  const polishedSections: string[] = [];
  for (let i = 0; i < sections.length; i++) {
    const sec = sections[i];
    const origLen = countReadableChars(sec);
    const hits = detectAICliches(sec);
    const hasAbstractMarkers = /(?:不是[^。]{1,20}而是|悄然|羁绊|命运|碰撞|沦陷|暗潮|序幕|既[^。]{1,14}又)/.test(sec);
    if (hits.length === 0 && !hasAbstractMarkers) {
      polishedSections.push(sec);
      continue;
    }

    try {
      const resp = await fetchWithRetry(
        async () =>
          ai.models.generateContent({
            model,
            contents: `
你正在对约 10,000 字《剧情大纲》的第 ${i + 1}/${sections.length} 部分执行【剧情大纲去AI味专项润色与具象化】。
文风基调：${eraTone}
${hits.length > 0 ? `【词库检测命中 AI 套话（必须彻底清除改写）】：${hits.join('、')}` : ''}
${OUTLINE_ANTI_AI_RULES}

【硬性要求】
1. 彻底删除“不是……而是……”“既……又……”“宿命的羁绊”“命运的齿轮”“暗潮涌动”“情感碰撞”“悄然发生/改变”“拉开序幕”“逐渐沦陷”等AI套话和虚浮抽象概括。
2. 所有抽象的关系或局势描写（如“关系升温”“逐渐动心”“确立优势”）必须改为具体的**地点、见面由头、对话博弈、交换条件、动作举动与量化结果**。
3. **保留全部原著事实、人物姓名、\`[节点 #X - #Y]\` 标记、Markdown 标题结构与节拍标签**；**严禁缩写删减篇幅**，润色后字数必须维持在原篇幅附近（当前约 ${origLen} 字，至少 ${Math.floor(origLen * 0.88)} 字）。
4. 只输出润色后的本部分正文，不要添加任何解释前言。

【待润色段落原文】
${sec}
`,
            config: {
              systemInstruction: SYSTEM_INSTRUCTION,
              ...withOptionalTemperature(model, 0.72),
              thinkingConfig: { thinkingLevel: resolveThinkingLevel(model, ThinkingLevel.LOW) },
              maxOutputTokens: 16384,
            },
          }),
        2,
        signal
      );
      const out = (resp.text || '').trim();
      if (out && countReadableChars(out) >= origLen * 0.82) {
        polishedSections.push(out);
      } else {
        polishedSections.push(sec);
      }
    } catch (err: any) {
      if (err?.message === 'Aborted') throw err;
      polishedSections.push(sec);
    }
  }

  return polishedSections.join('\n\n---\n\n');
}

async function reviseMasterPlotOutline(params: {
  ai: GoogleGenAI;
  model: string;
  existingOutline: string;
  instruction: string;
  mode: 'novel' | 'original';
  novelInfo?: { name: string; chapter: string };
  userInput?: string;
  protagonistName: string;
  females: any[];
  secondaryCharacters?: any[];
  plots: string[];
  signal?: AbortSignal;
}): Promise<string> {
  const {
    ai,
    model,
    existingOutline,
    instruction,
    mode,
    novelInfo,
    userInput = '',
    protagonistName,
    females,
    secondaryCharacters = [],
    plots,
    signal,
  } = params;

  const cleanExisting = (existingOutline || '').trim();
  const forceRegen = /生成万字|重构.*大纲|重新生成.*大纲|重写.*大纲|新建.*大纲/i.test(instruction);

  // If template has no substantial outline yet, or user explicitly asks for full ~10k outline generation
  if (countReadableChars(cleanExisting) < 2500 || forceRegen) {
    let novelResearch = '';
    if (mode === 'novel' && novelInfo) {
      try {
        novelResearch = await researchNovelContext(ai, model, novelInfo, `${userInput}\n${instruction}`, '', signal);
      } catch {
        novelResearch = '';
      }
    }
    return generateMasterPlotOutline({
      ai,
      model,
      mode,
      novelInfo,
      novelResearch,
      userInput: [userInput, instruction].filter(Boolean).join('\n'),
      protagonistName,
      females,
      secondaryCharacters,
      plots,
      eraTone: novelInfo ? `贴合《${novelInfo.name}》原著语境与人物口吻` : '自然严谨、条理清晰的中文编剧大纲体',
      signal,
    });
  }

  // Split into existing sections and revise each affected section without shrinking its length
  const sections = cleanExisting
    .split(/(?=^#{1,3}\s+|^【第[一二三四五六七八九十\d]+部分)/m)
    .map(s => s.trim())
    .filter(Boolean);

  if (sections.length <= 1) {
    const resp = await fetchWithRetry(
      async () =>
        ai.models.generateContent({
          model,
          contents: `
请根据用户修改指令更新下方【剧情大纲】。
**硬性要求**：绝不可把原有万字级大纲浓缩简写！原有未受指令影响的剧情走向、人物关系网与节奏规划必须完整保留，修改后总篇幅不得少于原文（当前约 ${countReadableChars(cleanExisting)} 字），并在需要时依据新人物/新主线节点适度扩充细节。

【用户修改指令】
${instruction}

【当前主线节点列表】
${plots.slice(0, 100).map((p, i) => `#${i + 1}. ${p}`).join('\n')}

【原剧情大纲】
${cleanExisting}

请直接输出更新后的完整剧情大纲纯文本：`,
          config: {
            systemInstruction: SYSTEM_INSTRUCTION,
            ...withOptionalTemperature(model, 0.7),
            thinkingConfig: { thinkingLevel: resolveThinkingLevel(model, ThinkingLevel.MEDIUM) },
            maxOutputTokens: 32768,
          },
        }),
      3,
      signal
    );
    const revised = (resp.text || '').trim();
    const checked = countReadableChars(revised) >= countReadableChars(cleanExisting) * 0.75 ? revised : cleanExisting;
    return await polishPlotOutlineAntiAI(ai, model, checked, novelInfo ? `贴合《${novelInfo.name}》原著语境` : '自然严谨的中文编剧大纲体', signal);
  }

  // Section-by-section refinement preserves the 10,000-character structure reliably
  const revisedSections: string[] = [];
  for (let i = 0; i < sections.length; i++) {
    const sec = sections[i];
    const secCharCount = countReadableChars(sec);
    const resp = await fetchWithRetry(
      async () =>
        ai.models.generateContent({
          model,
          contents: `
你正在精准修订约 10,000 字《剧情大纲》的第 ${i + 1}/${sections.length} 部分。
${OUTLINE_ANTI_AI_RULES}
**铁律**：
1. 若【用户修改指令】与本部分内容有关，按指令修改本部分的人物关系、剧情走向或节奏安排；若无关，仅做与最新主线节点/角色的一致性微调与去AI味润色。
2. **严禁缩写或删减篇幅**！本部分原文约 ${secCharCount} 字，修订后篇幅应保持相近或更详实（绝对不可缩水成简短提纲）。
3. 只输出修订后的本部分内容（保留原 Markdown 标题结构）。

【用户修改指令】：${instruction}
【最新角色名录】：主角 ${protagonistName}；女角色：${females.map((f: any) => `${f.Name}(${f.Relationship || ''})`).join('、')}
【主线节点参考】：
${plots.slice(0, 100).map((p, idx) => `#${idx + 1}. ${p}`).join('\n')}

【当前第 ${i + 1} 部分原文】
${sec}
`,
          config: {
            systemInstruction: SYSTEM_INSTRUCTION,
            ...withOptionalTemperature(model, 0.7),
            thinkingConfig: { thinkingLevel: resolveThinkingLevel(model, ThinkingLevel.LOW) },
            maxOutputTokens: 16384,
          },
        }),
      3,
      signal
    );
    const out = (resp.text || '').trim();
    if (out && countReadableChars(out) >= secCharCount * 0.7) {
      revisedSections.push(out);
    } else {
      revisedSections.push(sec);
    }
  }

  const joined = revisedSections.join('\n\n---\n\n');
  return await polishPlotOutlineAntiAI(ai, model, joined, novelInfo ? `贴合《${novelInfo.name}》原著语境` : '自然严谨的中文编剧大纲体', signal);
}

export async function modifyTemplate(
  template: GameTemplate,
  instruction: string,
  preferredModel: string = 'gemini-4-hydrogen',
  signal?: AbortSignal
): Promise<GameTemplate> {
  return runWithModelFallback(preferredModel, async (model, maxRetries) => {
    return fetchWithRetry(async () => {
      const ai = getAI();
      const isEventEngine = template.narrativeMode === 'event' || template.initialState?.Narrative_Mode === 'event';
      const existingOutline = (template.plotOutline || template.initialState?.Plot_Outline || '').trim();
      const existingWorldLore = (template.worldLore || template.initialState?.World_Lore || '').trim();
      const existingWorldEvents: WorldEventNode[] = Array.isArray(template.worldEvents) && template.worldEvents.length > 0
        ? template.worldEvents
        : (Array.isArray(template.initialState?.World_Events) ? template.initialState.World_Events : []);

    const existingZones: WorldZone[] = Array.isArray(template.worldZones) && template.worldZones.length > 0
      ? template.worldZones
      : (Array.isArray(template.initialState?.World_Zones) ? template.initialState.World_Zones : []);
    const existingLocations: WorldLocation[] = Array.isArray(template.worldLocations) && template.worldLocations.length > 0
      ? template.worldLocations
      : (Array.isArray(template.initialState?.World_Locations) ? template.initialState.World_Locations : []);

    // Strip bulky outline/lore/events/spatial polygons from core structural edit payload; revise & sync them cleanly afterward
    const compactTemplate: any = JSON.parse(JSON.stringify(template));
    delete compactTemplate.plotOutline;
    delete compactTemplate.worldLore;
    delete compactTemplate.worldEvents;
    delete compactTemplate.worldZones;
    delete compactTemplate.worldLocations;
    if (compactTemplate.initialState) {
      delete compactTemplate.initialState.Plot_Outline;
      delete compactTemplate.initialState.World_Lore;
      delete compactTemplate.initialState.World_Events;
      delete compactTemplate.initialState.World_Zones;
      delete compactTemplate.initialState.World_Locations;
    }

    const prompt = `
      你现在正在执行 **TMP (Template Modification Protocol)**。
      当前引擎模式：**${isEventEngine ? '因果树网事件触发模式 (Event Trigger Mode)' : '线性剧情模式 (Linear Plot Mode)'}**
      
      当前模板结构化内容（注：${isEventEngine ? `独立的《世界观设定》(${countReadableChars(existingWorldLore)}字)、${existingWorldEvents.length} 个因果事件网节点` : `独立的 ${countReadableChars(existingOutline)} 字《剧情大纲》`}与 ${existingZones.length} 个区域/${existingLocations.length} 个三维坐标地点将在结构确认后自动同步保留，此处已省略全文）：
      ${JSON.stringify(compactTemplate, null, 2)}
      ${isEventEngine && existingWorldLore ? `\n当前世界观设定预览：\n${existingWorldLore.slice(0, 900)}\n` : ''}
      ${!isEventEngine && existingOutline ? `\n当前剧情大纲开篇预览：\n${existingOutline.slice(0, 1000)}\n` : ''}
      
      用户的修改意见：
      "${instruction}"
      
      请根据修改意见更新模板 JSON。
      ${NAMING_CRAFT_RULES}
      注意：
      1. 必须遵循 **TMP** 的所有步骤，包括修改后的逻辑校验与《去AI味文风铁律》。若新增原创人物，必须使用符合世界观的高质感名字，禁止烂大街网文套名。
      ${!isEventEngine ? '2. 若修改剧情点，必须遵守《100条剧情点具象落地铁律》：每条写出具体地点、事件与客观结果/誓言/量化数据（严禁“A彻底沦陷”“确立垄断地位”等空洞摘要）。' : '2. 事件触发模式下保持 Main_Plot 为空数组，重点确保人物档案与世界观、开场白贴合因果触发沙盒。'}
      3. 次要角色（SecondaryCharacters）中绝不允许出现主角或任何可攻略女性角色（Characters）的同名、别名或同人条目！保留各人物 \`Aliases\`、\`Identity\` 与生死状态。
      4. 严禁删除已有主要角色，除非用户明确要求。
      5. 确保数值（好感度、调教度、战力等）依然支持小数点；若修改主角名/人设/开局，必须同步保持开场白 initialNarrative 与各人物档案名称完全一致。
      6. 返回完整的更新后的模板 JSON${!isEventEngine ? '，并确保 initialState.Main_Plot 和 mainPlot 保持同步' : ''}。
    `;
    const response = await ai.models.generateContent({
      model,
      contents: prompt,
      config: {
        systemInstruction: SYSTEM_INSTRUCTION,
        responseMimeType: "application/json",
        maxOutputTokens: 32768,
        safetySettings: [
          { category: HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT, threshold: HarmBlockThreshold.BLOCK_NONE },
          { category: HarmCategory.HARM_CATEGORY_HATE_SPEECH, threshold: HarmBlockThreshold.BLOCK_NONE },
          { category: HarmCategory.HARM_CATEGORY_HARASSMENT, threshold: HarmBlockThreshold.BLOCK_NONE },
          { category: HarmCategory.HARM_CATEGORY_DANGEROUS_CONTENT, threshold: HarmBlockThreshold.BLOCK_NONE },
        ],
      },
    });

    try {
      const result = parseJsonSafely(response.text || "{}");

      if (result.initialState) {
        if (!result.initialState.Novel_Info && template.initialState?.Novel_Info) {
          result.initialState.Novel_Info = template.initialState.Novel_Info;
        }
        if (result.initialState.Characters) {
          result.initialState.Characters = result.initialState.Characters.map((char: any) => ({
            ...char,
            Inter_Relationships: mapInterRelationships(char.Inter_Relationships)
          }));
        }
        if (result.initialState.Protagonist) {
          result.initialState.Protagonist.Inter_Relationships = mapInterRelationships(result.initialState.Protagonist.Inter_Relationships);
        }
        if (Array.isArray(result.initialState.SecondaryCharacters)) {
          result.initialState.SecondaryCharacters = deduplicateSecondaryCharacters(
            result.initialState.SecondaryCharacters,
            result.initialState.Protagonist?.Name || '',
            result.initialState.Characters || []
          );
        }

        if (!isEventEngine) {
          if (Array.isArray(result.initialState.Main_Plot)) {
            if (!result.mainPlot || result.mainPlot.length !== result.initialState.Main_Plot.length) {
              result.mainPlot = result.initialState.Main_Plot.map((text: string, i: number) => ({
                id: `p-${i}-${Date.now()}`,
                text: text || ''
              }));
            }
          } else if (Array.isArray(result.mainPlot)) {
            result.initialState.Main_Plot = result.mainPlot.map((p: any) => p.text || '');
          }
        }
      }

      const touchesCorePlot =
        /大纲|剧情|主线|世界观|事件|触发|互斥|条件|关系|性格|人物|设定|重构|补充|扩写|结局|节奏|原著|新增|删改|同步/i.test(instruction);

      if (isEventEngine) {
        result.narrativeMode = 'event';
        result.eventImmersive = template.eventImmersive ?? template.initialState?.Event_Immersive ?? false;
        let finalLore = existingWorldLore;
        let finalEvents = existingWorldEvents;
        if ((touchesCorePlot || !existingWorldLore || existingWorldEvents.length === 0) && result.initialState) {
          const revised = await reviseWorldLoreAndEvents({
            ai,
            model,
            existingLore: existingWorldLore,
            existingEvents: existingWorldEvents,
            instruction,
            females: result.initialState?.Characters || [],
            secondaryCharacters: result.initialState?.SecondaryCharacters || [],
            protagonistName: result.initialState?.Protagonist?.Name || '主角',
            signal,
          });
          finalLore = revised.worldLore;
          finalEvents = revised.worldEvents;
        }
        const canonicalRoster = [
          result.initialState?.Protagonist?.Name || '主角',
          ...((result.initialState?.Characters || []).map((c: any) => c.Name)),
          ...((result.initialState?.SecondaryCharacters || []).map((s: any) => s.Name)),
        ];
        finalEvents = validateAndRepairEventGraph(finalEvents, canonicalRoster);
        result.mainPlot = [];
        result.plotOutline = '';
        result.worldLore = finalLore;
        result.worldEvents = finalEvents;
        if (result.initialState) {
          result.initialState.Narrative_Mode = 'event';
          result.initialState.Event_Immersive = result.eventImmersive;
          result.initialState.Main_Plot = [];
          result.initialState.Plot_Outline = '';
          result.initialState.World_Lore = finalLore;
          result.initialState.World_Events = finalEvents;
          result.initialState.Completed_Events = result.initialState.Completed_Events || [];
          result.initialState.Abolished_Events = result.initialState.Abolished_Events || [];
          result.initialState.Settings = {
            ...(result.initialState.Settings || {}),
            PlotMode: false,
            NarrativeMode: 'event',
            EventImmersive: result.eventImmersive,
          };
        }
      } else {
        let finalOutline = existingOutline;
        if ((touchesCorePlot || !existingOutline) && result.initialState) {
          finalOutline = await reviseMasterPlotOutline({
            ai,
            model,
            existingOutline,
            instruction,
            mode: result.initialState?.Novel_Info ? 'novel' : 'original',
            novelInfo: result.initialState?.Novel_Info,
            userInput: result.description || template.description,
            protagonistName: result.initialState?.Protagonist?.Name || '主角',
            females: result.initialState?.Characters || [],
            secondaryCharacters: result.initialState?.SecondaryCharacters || [],
            plots: result.initialState?.Main_Plot || [],
            signal,
          });
        }

        result.narrativeMode = 'linear';
        result.plotOutline = finalOutline;
        if (result.initialState) {
          result.initialState.Narrative_Mode = 'linear';
          result.initialState.Plot_Outline = finalOutline;
        }
      }

      // Preserve and re-sync 3D spatial map with modified initial location / events / plots
      const spatialLocName = result.initialState?.Location || template.initialState?.Location || '初始地点';
      let nextZones = existingZones;
      let nextLocations = existingLocations;
      if (nextLocations.length === 0) {
        const fbSpatial = initializeSpatialFallbackMap({
          initLocation: spatialLocName,
          loreOrOutline: result.worldLore || result.plotOutline || result.description || '',
          worldEvents: result.worldEvents || [],
          mainPlots: result.initialState?.Main_Plot || [],
        });
        nextZones = fbSpatial.zones;
        nextLocations = fbSpatial.locations;
      }
      const startLocRes = resolveOrCreateLocation({
        name: spatialLocName,
        zones: nextZones,
        locations: nextLocations,
        coordsHint: nextLocations.some(l => l.isSpawnOrigin) ? undefined : { x: 0, y: 0, z: 0 },
        isSpawnOrigin: !nextLocations.some(l => l.isSpawnOrigin),
      });
      nextZones = ensureZoneEnclosesLocations(startLocRes.zones, startLocRes.locations);
      nextLocations = startLocRes.locations;

      if (isEventEngine && Array.isArray(result.worldEvents)) {
        const evSync = syncEventsWithWorldLocations({
          events: result.worldEvents,
          zones: nextZones,
          locations: nextLocations,
          referenceCoords: startLocRes.location.coords,
        });
        result.worldEvents = evSync.events;
        nextZones = evSync.zones;
        nextLocations = evSync.locations;
        if (result.initialState) result.initialState.World_Events = evSync.events;
      }

      result.worldZones = nextZones;
      result.worldLocations = nextLocations;
      if (result.initialState) {
        result.initialState.Location = startLocRes.location.name;
        result.initialState.Current_Location_Id = startLocRes.location.id;
        result.initialState.Current_Coords = startLocRes.location.coords;
        result.initialState.World_Zones = nextZones;
        result.initialState.World_Locations = nextLocations;
      }

      return result;
    } catch (e) {
      console.error("Failed to parse modified template:", e);
      return template;
    }
  }, maxRetries, signal);
  }, signal);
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
  const ai = getAI();
  let model = resolveModel(apiConfig?.templateModel, 'text');
  const altInitModel = getAlternateTextModel(model, apiConfig?.fallbackTextModel);
  if (isModelInOverloadCooldown(model) && !isModelInOverloadCooldown(altInitModel)) {
    model = altInitModel;
  }
  const templateGenerator = new TemplateGenerator();
  const resolvedTargetEvents = Math.max(30, Math.min(120, Math.round(Number(targetEventCount) || 65)));

  const mode = novelInfo ? 'novel' : 'original';
  templateGenerator.initialize(mode, novelInfo?.name, novelInfo?.chapter, realityMode, narrativeMode, eventImmersive);

  // 13-stage Template Generation Protocol (TGP) including dedicated Personalized 3D Map stage before Event Graph/Plot
  const stages = [
    { name: mode === 'novel' ? '1. 模式判定与原著联网检索' : '1. 模式判定与设定解析', weight: 7 },
    { name: '2. 提取主角与全部可攻略女角色', weight: 6 },
    { name: '3. 生成主角深度档案与核心动机', weight: 6 },
    { name: '4. 生成可攻略女角色立体档案、关系与底层动机', weight: 11 },
    { name: '5. 判定战力系统与技能数值', weight: 7 },
    { name: '6. 构建个性化三维世界地图与专属地标', weight: 8 },
    {
      name: narrativeMode === 'event'
        ? `7. 构建世界观与树网状因果事件系统（目标约 ${resolvedTargetEvents} 条，上限120）`
        : '7. 规划主线节点、角色轨迹与万字剧情大纲',
      weight: 23
    },
    { name: '8. 设计次要角色', weight: 5 },
    { name: '9. 生成开场白、名称与简介', weight: 8 },
    { name: '10. 判定角色初始在离线状态', weight: 4 },
    { name: '11. 全模板去AI味检查与润色', weight: 6 },
    { name: '12. 智能检查与纠错', weight: 5 },
    { name: '13. 地图坐标校准、物价表与导入模板', weight: 4 }
  ];

  let stageIndex = 0;
  let currentProgress = 0;
  const advanceStage = () => {
    const stage = stages[stageIndex];
    if (stage) {
      onProgress(stage.name, currentProgress);
    }
  };
  const completeStage = () => {
    const stage = stages[stageIndex];
    if (stage) {
      currentProgress = Math.min(99, currentProgress + stage.weight);
      stageIndex += 1;
    }
  };
  const stepPause = async () => {
    if (signal?.aborted) throw new Error('Aborted');
    await new Promise(resolve => setTimeout(resolve, 280));
  };

  // Helper to run JSON steps with strict responseSchema -> relaxed JSON fallback -> bidirectional model fallback
  const runStep = async (
    prompt: string,
    schema?: any,
    stepName?: string,
    thinkingLevel: ThinkingLevel = ThinkingLevel.LOW
  ) => {
    if (signal?.aborted) throw new Error('Aborted');
    console.log(`[TGP] Starting Step: ${stepName || 'Unknown'} (model=${model})`);

    const executeWithModel = async (targetModel: string, retries: number) => {
      try {
        return await fetchWithRetry(async () => {
          const response = await ai.models.generateContent({
            model: targetModel,
            contents: prompt,
            config: {
              systemInstruction: SYSTEM_INSTRUCTION,
              responseMimeType: "application/json",
              responseSchema: schema,
              thinkingConfig: { thinkingLevel: resolveThinkingLevel(targetModel, thinkingLevel) },
              maxOutputTokens: 32768,
            },
          });

          const text = response.text || "";
          try {
            const parsed = parseJsonSafely(text);
            console.log(`[TGP] Step ${stepName || 'Unknown'} completed successfully on ${targetModel}.`);
            return parsed;
          } catch (e: any) {
            console.warn(`[TGP] JSON Parse Error in Step ${stepName || 'Unknown'}, retrying...`, e.message);
            throw new Error(`RETRYABLE_JSON_ERROR: ${e.message}`);
          }
        }, retries, signal);
      } catch (strictErr: any) {
        if (signal?.aborted || strictErr?.message === 'Aborted') throw strictErr;
        const msg = String(strictErr?.message || '');
        const status = Number(strictErr?.status || strictErr?.code || 0);
        // Relaxed JSON retry when strict schema fails with 400 or JSON truncation/parse error
        if (schema && (msg.includes('RETRYABLE_JSON_ERROR') || status === 400 || /schema|INVALID_ARGUMENT|nesting/i.test(msg))) {
          console.warn(`[TGP] Step ${stepName || 'Unknown'} strict schema failed on ${targetModel} (${msg.slice(0, 100)}), retrying relaxed JSON mode...`);
          return await fetchWithRetry(async () => {
            const response = await ai.models.generateContent({
              model: targetModel,
              contents: `${prompt}\n\n【重要输出规范】请只输出一个完整合法的 JSON 对象，严格包含所需字段，不要附带任何额外解释文字。`,
              config: {
                systemInstruction: SYSTEM_INSTRUCTION,
                responseMimeType: "application/json",
                thinkingConfig: { thinkingLevel: resolveThinkingLevel(targetModel, ThinkingLevel.LOW) },
                maxOutputTokens: 32768,
              },
            });
            return parseJsonSafely(response.text || "");
          }, 2, signal);
        }
        throw strictErr;
      }
    };

    let result: any;
    const altModel = getAlternateTextModel(model);
    try {
      result = await executeWithModel(model, altModel !== model ? 1 : 3);
      modelOverloadUntil.delete(model);
    } catch (err: any) {
      if (signal?.aborted || err?.message === 'Aborted') throw err;
      if (altModel !== model && isTransientOverloadOrQuotaError(err)) {
        markModelOverloaded(model);
        console.warn(`[TGPFallback] ${model} failed at ${stepName} (${String(err?.message || '').slice(0, 120)}), switching remaining template stages to ${altModel}`);
        model = altModel;
        result = await executeWithModel(model, 3);
        modelOverloadUntil.delete(model);
      } else {
        throw err;
      }
    }
    await stepPause();
    return result;
  };

  const eraTone = mode === 'novel' && novelInfo
    ? `贴合《${novelInfo.name}》原著时代风物与人物口吻`
    : '自然克制、有真人对话感的中文小说文风';

  // =========================================================================
  // Stage 1: Mode Determination & Novel Online Research
  // =========================================================================
  advanceStage();
  let novelResearch = "";
  if (mode === 'novel' && novelInfo) {
    console.log(`[TGP Stage 1] Novel Mode detected. Searching online for 《${novelInfo.name}》 (${novelInfo.chapter})...`);
    novelResearch = await researchNovelContext(ai, model, novelInfo, userInput, presetPlot, signal);
    templateGenerator.setNovelResearch(novelResearch);
    await stepPause();
  } else {
    console.log(`[TGP Stage 1] Original Mode detected.`);
  }
  completeStage();

  const novelContextBlock = novelResearch
    ? `\n【原著联网检索核实资料（必须严格依据此资料生成，严禁偏离原著或编造无关世界观）】\n${novelResearch}\n`
    : '';

  // =========================================================================
  // Stage 2: Extract Protagonist Name & ALL Romanceable Female Names
  // =========================================================================
  advanceStage();
  const nameSchema = {
    type: Type.OBJECT,
    properties: {
      protagonist: { type: Type.STRING },
      females: { type: Type.ARRAY, items: { type: Type.STRING } }
    },
    required: ["protagonist", "females"]
  };
  const namePrompt = `
    [TGP Stage 2: Protagonist & All Romanceable Females Extraction]
    模式：${mode === 'novel' ? '小说模式' : '自定义模式'}
    ${realityMode ? '【开启现实模式】' : ''}
    ${novelInfo ? `小说名称：${novelInfo.name}，当前章节/节点：${novelInfo.chapter}` : `玩家描述：${userInput}`}
    ${novelInfo && userInput ? `玩家补充描述：\n${userInput}` : ''}
    ${presetPlot ? `玩家预设剧情：\n${presetPlot}` : ''}
    ${novelContextBlock}
    ${mode === 'original' ? NAMING_CRAFT_RULES : '【小说模式命名铁律】：原著已有主角与可攻略女角色必须 100% 沿用原著正式姓名，严禁魔改！仅当玩家明确要求额外新增原著不存在的原创人物时，才按世界观拟定不落俗套的名字。'}
    
    任务（按固定流程，严禁遗漏）：
    1. 确定主角名字（若玩家输入中指定了主角姓名则必须完全采用；小说模式未指定新名则采用原著主角名；自定义模式未指定姓名时，务必结合世界观拟定自然贴切、绝不落俗套的名字，严禁 ${CLICHE_CHARACTER_NAMES.slice(0, 8).join('、')} 等塑料网文名）。
    2. 通读【玩家描述】、【玩家补充描述】、【预设剧情】以及【原著检索资料】，提取并存储**所有**提到的可攻略女性角色姓名；若自定义世界观未写全人物姓名而需要扩充主角团女性角色，按所属世界观风格（现代/古代权谋/修仙/西欧贵族/日系/科幻）拟定各有辨识度与家族礼制感的名字。
    3. **防遗漏自查**：哪怕某个女角色只在“简介”或“预设剧情”中提了一句，也必须全部纳入 females 数组中！
    4. 小说模式下应包含该作品全部核心及重要可攻略女性（如《天龙八部》中的王语嫣、木婉清、钟灵、阿朱、阿紫等）。
  `;
  let names = await runStep(namePrompt, nameSchema, 'Stage 2: Name Extraction', ThinkingLevel.LOW);
  let protagonistName = names?.protagonist?.trim() || "主角";
  let femaleNames: string[] = Array.isArray(names?.females)
    ? Array.from(new Set(names.females.map((n: any) => String(n || '').trim()).filter((n: string) => Boolean(n) && !isSameAsProtagonist(n, protagonistName))))
    : [];

  if (femaleNames.length === 0) {
    names = await runStep(
      `${namePrompt}\n\n[CRITICAL RETRY]: 上一次返回的可攻略女角色为空！你必须从玩家输入、预设剧情及原著资料中提取并列出至少 1-8 名可攻略女性角色姓名（且绝对不可把主角「${protagonistName}」放入 females 数组）！`,
      nameSchema,
      'Stage 2: Name Extraction Retry',
      ThinkingLevel.LOW
    );
    protagonistName = names?.protagonist?.trim() || protagonistName;
    femaleNames = Array.isArray(names?.females)
      ? Array.from(new Set(names.females.map((n: any) => String(n || '').trim()).filter((n: string) => Boolean(n) && !isSameAsProtagonist(n, protagonistName))))
      : [];
  }
  templateGenerator.setNames(protagonistName, femaleNames);
  completeStage();

  // =========================================================================
  // Stage 3: Protagonist Profile (Rich Bio, Identity, Core_Motivation, Items, Stats)
  // =========================================================================
  advanceStage();
  const protagonistSchema = {
    type: Type.OBJECT,
    properties: {
      Identity: { type: Type.STRING },
      Age: { type: Type.INTEGER },
      Birth_Month: { type: Type.INTEGER },
      Birth_Day: { type: Type.INTEGER },
      Birthday: { type: Type.STRING },
      Bio: { type: Type.STRING },
      Core_Motivation: { type: Type.STRING },
      Inventory: { type: Type.ARRAY, items: { type: Type.STRING } },
      Money: { type: Type.NUMBER },
      Charm: { type: Type.NUMBER },
      Intelligence: { type: Type.NUMBER },
      Wisdom: { type: Type.NUMBER },
      Appearance: { type: Type.STRING },
      Outfit: { type: Type.STRING },
      Personality: { type: Type.STRING }
    },
    required: ["Identity", "Age", "Birth_Month", "Birth_Day", "Birthday", "Bio", "Core_Motivation", "Inventory", "Money", "Charm", "Intelligence", "Wisdom", "Appearance", "Outfit", "Personality"]
  };
  const protagonistPrompt = `
    [TGP Stage 3: Protagonist Deep Profile]
    主角名字：${protagonistName}
    ${realityMode ? '【现实模式：主角初始能力、魅力和金钱应贴近现实起点，不宜过高。】' : ''}
    ${mode === 'novel' ? `请依据小说《${novelInfo?.name}》“${novelInfo?.chapter}”节点生成主角深度档案。` : `请依据以下世界观描述生成主角深度档案：\n${userInput}`}
    ${presetPlot ? `预设剧情参考：\n${presetPlot}` : ''}
    ${novelContextBlock}
    ${ANTI_AI_STYLE_RULES}
    
    要求：
    - Identity: 主角当前明确身份与社会/门派定位（如“青云宗外门剑徒”“名门庶出大二学生”“独立调查员”）。
    - Age, Birth_Month (1-12), Birth_Day (1-31), Birthday (如 "6月12日"): ${mode === 'novel' ? '原著若明确给出主角此节点的年龄或生日，必须严格采用原著数值，严禁篡改；若原著未给出，请结合其身份阶段合理设定。' : '根据主角身份与所处阶段给出写实的年龄与具体生日。'}
    - Bio: **丰满具体的人物简介（100~180汉字）**，交代出身来历、过往关键经历、当下处境与外界评价，克制写实、拒绝AI套话。
    - Core_Motivation: 主角最核心的人生驱动力/当下执念（30~70汉字，明确支撑其行动逻辑）。
    - Personality: **立体多层次性格（60~110汉字）**，写出待人接物的外在风格、内在底线原则、遇事反应习惯与潜在软肋/成长空间。
    - Inventory: 初始物品（现代/都市题材包含“智能手机”，古代/武侠/修仙题材按时代配置真实随身器物；凡钥匙/证件/信物等关键物品必须带具体名称或编号如“出租屋204门禁卡”“青云宗外门木牌”，严禁笼统写“钥匙”！）
    - Money, Charm(魅力 1-100), Intelligence(智慧 1-100), Wisdom(悟性 1-100)
    - Appearance(外貌描写>40字，写具体五官眉眼与体态气质), Outfit(衣着描写>40字，写明款式材质与配饰细节)
  `;
  try {
    const protagonistData = await runStep(protagonistPrompt, protagonistSchema, 'Stage 3: Protagonist Profile', ThinkingLevel.LOW);
    templateGenerator.setProtagonist({ ...(protagonistData || {}), Name: protagonistName, Stamina: 92, StatusScore: 86 });
  } catch (e: any) {
    if (e?.message === 'Aborted') throw e;
    console.error("[TGP] Stage 3 failed, using defaults", e);
    templateGenerator.setProtagonist({
      Name: protagonistName,
      Age: 18,
      Inventory: ["智能手机"],
      Money: 1000,
      Charm: 50,
      Intelligence: 50,
      Wisdom: 50,
      Bio: `${protagonistName}，当前正处于故事开端。`
    });
  }
  completeStage();

  // =========================================================================
  // Stage 4: Romanceable Female Deep Profiles (Rich Bio, Multi-Layered Personality, Core Motivation/Secret/Agenda, Relationships)
  // =========================================================================
  advanceStage();
  const femalesSchema = {
    type: Type.OBJECT,
    properties: {
      females: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            Name: { type: Type.STRING },
            Identity: { type: Type.STRING },
            Age: { type: Type.INTEGER },
            Birth_Month: { type: Type.INTEGER },
            Birth_Day: { type: Type.INTEGER },
            Birthday: { type: Type.STRING },
            Bio: { type: Type.STRING },
            Personality: { type: Type.STRING },
            Recent_Experiences: { type: Type.STRING },
            Known_Secrets: { type: Type.ARRAY, items: { type: Type.STRING } },
            Core_Motivation: { type: Type.STRING },
            Core_Secret: { type: Type.STRING },
            Active_Agenda: { type: Type.STRING },
            Affection: { type: Type.NUMBER },
            Corruption: { type: Type.NUMBER },
            Appearance: { type: Type.STRING },
            Outfit: { type: Type.STRING },
            Relationship: { type: Type.STRING },
            Inter_Relationships: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  CharacterName: { type: Type.STRING },
                  Relation: { type: Type.STRING }
                },
                required: ["CharacterName", "Relation"]
              }
            }
          },
          required: [
            "Name", "Identity", "Age", "Birth_Month", "Birth_Day", "Birthday", "Bio", "Personality", "Recent_Experiences",
            "Known_Secrets", "Core_Motivation", "Core_Secret", "Active_Agenda",
            "Affection", "Corruption", "Appearance",
            "Outfit", "Relationship", "Inter_Relationships"
          ]
        }
      }
    },
    required: ["females"]
  };

  if (femaleNames.length > 0) {
    const buildFemalesPrompt = (targetChunk: string[]) => `
      [TGP Stage 4: Female Deep Profiles & Inner Logic]
      主角姓名（严禁放入可攻略女角色名单）：${protagonistName}
      全剧可攻略女角色总名单（供建立完整相互关系网）：${femaleNames.join('、')}
      本次必须逐一生成完整深度档案的目标角色（一个也不能少）：${targetChunk.join('、')}
      ${realityMode ? '【现实模式：好感度初始值应偏低（0.0-12.0），除非原本就是青梅竹马或亲属。】' : ''}
      ${mode === 'novel' ? `请严格依据小说《${novelInfo?.name}》“${novelInfo?.chapter}”节点时的原著实况生成档案，严禁把后期结局关系提前剧透到当前阶段！` : `请依据玩家描述生成立体丰满的角色档案：\n${userInput}`}
      ${presetPlot ? `预设剧情参考：\n${presetPlot}` : ''}
      ${novelContextBlock}
      ${ANTI_AI_STYLE_RULES}
      
      【深度人物塑造与内在逻辑硬性要求（CRITICAL）】
      1. **Identity, Age, Birth_Month (1-12), Birth_Day (1-31), Birthday (如 "3月24日")**：
         - 明确填写 \`Identity\`（如“物理学教授”“青云宗内门大师姐”“集团副总裁”“冷面女捕快”）。
         - ${mode === 'novel' ? '**小说模式年龄与生日铁律**：凡原著/设定集已明确给出年龄或生日的角色，**必须 100% 沿用原著数字，绝对不要自行编造修改**；仅当原著未给出时按身份辈分合理推算。' : '根据人物身份、职业与辈分推算自洽的真实年龄与生日：**绝不允许教授/医生/高管/母亲等资深身份填成 18-20 岁**！'}
      2. **Bio（立体人物详传 — 必须 110~200 汉字！）**：
         - 绝不写干瘪的 1-2 句简介！必须写透其出身家世/师承、过往关键转折、在当下环境中的处境压力、外人眼中的口碑形象与真实私下处境。
      3. **Personality（多层次性格与情感弧光蓝图 — 必须 70~130 汉字！）**：
         - 写清四个维度：**① 外在处事表象与说话口吻/习惯小动作；② 内在真实性格与潜在反差；③ 情感底线、雷区与防御机制；④ 当关系从陌生逐步走向信任/亲密时，她会如何真实、渐进地展现柔软与偏爱**（为后续主对话保持人设高度一致与真实弧光转变奠定锚点！）。
      4. **Core_Motivation（底层不可变核心动机，40~80字）**、**Core_Secret（唯一底层真实底牌/核心隐秘，40~80字）**、**Active_Agenda（开局本阶段正在执行的具体表层策略/短期目标，35~70字）**：
         - 这三项决定人物的内在驱动逻辑！开局后 Core_Motivation 与 Core_Secret 将被只读锁定，禁止写空洞废话，必须写出具体可感的人性欲望、责任、伤痛或盘算！
      5. **Affection** (初始好感度 0-20.0，初始严禁超过 20.0！) 与 **Corruption** (调教度 0-10.0) 支持小数点后一位。
      6. **Appearance（>40字）** 与 **Outfit（>40字）**：具象白描五官眉眼、身段神态、衣物剪裁布料配色与随身配饰。
      7. **Recent_Experiences（近期经历，50~100字）** 与 **Known_Secrets（2-3条具体私密细节）**。
      8. **Relationship & Inter_Relationships（详实人际关系网）**：
         - \`Relationship\` 写清她与主角【${protagonistName}】在开局这一刻的确切定位与态度张力（如“名义上的冷淡未婚妻，实则暗中观察主角是否真如传闻般纨绔”而非冷冰冰两个字）。
         - \`Inter_Relationships\` 必须涵盖主角【${protagonistName}】及其他女角色【${femaleNames.join('、')}】！如果开局节点本就认识（亲属、同门、情敌、闺蜜、上下级、旧怨），**必须写出具体渊源与情感态度，绝不能漏掉或误写“陌生”**；仅在确实尚未相识时填 "陌生"。
    `;

    // Chunk female generation when > 5 characters so each character gets deeply detailed profiles without JSON truncation
    const femaleChunks: string[][] = [];
    for (let i = 0; i < femaleNames.length; i += 5) {
      femaleChunks.push(femaleNames.slice(i, i + 5));
    }
    const collectedFemales: any[] = [];
    for (let cIdx = 0; cIdx < femaleChunks.length; cIdx++) {
      const chunk = femaleChunks[cIdx];
      try {
        const femalesData = await runStep(
          buildFemalesPrompt(chunk),
          femalesSchema,
          `Stage 4: Female Profiles (${cIdx + 1}/${femaleChunks.length})`,
          ThinkingLevel.MEDIUM
        );
        if (Array.isArray(femalesData?.females)) {
          collectedFemales.push(...femalesData.females);
        }
      } catch (chunkErr: any) {
        if (chunkErr?.message === 'Aborted') throw chunkErr;
        console.warn(`[TGP Stage 4] Chunk ${cIdx + 1} failed (${chunkErr?.message}), retrying per-group fallback...`);
        for (const singleName of chunk) {
          try {
            const singleRes = await runStep(
              buildFemalesPrompt([singleName]),
              femalesSchema,
              `Stage 4: Female Fallback (${singleName})`,
              ThinkingLevel.LOW
            );
            if (Array.isArray(singleRes?.females)) {
              collectedFemales.push(...singleRes.females);
            }
          } catch (singleErr: any) {
            if (singleErr?.message === 'Aborted') throw singleErr;
            console.warn(`[TGP Stage 4] Skipping single fallback failure for ${singleName}:`, singleErr?.message);
          }
        }
      }
    }
    const protRef = templateGenerator.getTempData()?.protagonist || { Name: protagonistName };
    const mappedFemales = collectedFemales
      .filter((f: any) => f && f.Name && !isSameAsProtagonist(f, protRef))
      .map((f: any) => ({
        ...f,
        Inter_Relationships: mapInterRelationships(f.Inter_Relationships)
      }));
    templateGenerator.setFemales(mappedFemales);
  }
  completeStage();

  // =========================================================================
  // Stage 5: Worldview-Adaptive Power System Judgment + Protagonist & ALL Females Power/Skills
  // =========================================================================
  advanceStage();
  const inferredPowerProfile = inferWorldPowerSystemProfile(
    `${userInput || ''}\n${presetPlot || ''}\n${novelInfo?.name || ''}\n${novelContextBlock || ''}`,
    powerSystemName
  );
  const powerEntryProps = {
    Rank: { type: Type.STRING },
    Value: { type: Type.NUMBER },
    MaxValue: { type: Type.NUMBER },
    CombatPower: { type: Type.NUMBER },
    Skills: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          Name: { type: Type.STRING },
          Description: { type: Type.STRING },
          Level: { type: Type.INTEGER },
          Category: { type: Type.STRING },
        },
        required: ["Name", "Description"]
      }
    }
  };
  const powerSchema = {
    type: Type.OBJECT,
    properties: {
      enabled: { type: Type.BOOLEAN },
      systemName: { type: Type.STRING },
      protagonistPower: {
        type: Type.OBJECT,
        properties: powerEntryProps,
        required: ["Rank", "Value", "MaxValue", "CombatPower", "Skills"]
      },
      femalesPower: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            Name: { type: Type.STRING },
            ...powerEntryProps
          },
          required: ["Name", "Rank", "Value", "MaxValue", "CombatPower", "Skills"]
        }
      }
    },
    required: ["enabled", "systemName", "protagonistPower", "femalesPower"]
  };
  const powerPrompt = `
    [TGP Stage 5: Worldview Power System Naming & Full Character Combat Values / Skills]
    主角：${protagonistName}
    可攻略女角色：${femaleNames.join('、')}
    ${mode === 'novel' ? `小说：《${novelInfo?.name}》“${novelInfo?.chapter}”` : `世界观：${userInput}`}
    ${novelContextBlock}

    【世界观武力值体系基准（请严格遵守）】
    - 推荐/指定武力值体系名称：${powerSystemName && powerSystemName.trim() ? `**${powerSystemName.trim()}**（玩家已显式指定，systemName 必须一字不差填此名！）` : `**${inferredPowerProfile.systemName}**（按世界观自动适配：斗罗→魂力，武侠→内力，修仙→灵气，西幻→魔力，现实世界→体质）`}
    - 世界观类型判定：**${inferredPowerProfile.isRealistic ? '现实写实世界（武力值即“体质”，属次要属性）' : '超凡/武侠/玄幻/高危战斗世界（武力值为核心属性）'}**

    核心任务与反错漏铁律：
    1. **确定对应世界观的武力值体系名称 \`systemName\`**：
       - 若玩家已指定体系名则严格沿用；否则斗罗类填“魂力”、武侠类填“内力”、修仙类填“灵气”、魔法类填“魔力”、异能类填“异能”、现实都市/校园/商战故事统一填“体质”。
    2. **${inferredPowerProfile.isRealistic
      ? '现实世界体质修正铁律（CRITICAL）**：本故事为现实模板，\`体质\` 仅作为次要身体素质指标！Rank 使用写实档位（如“偏弱体质”“普通体质”“经常锻炼”“校队体能”“格斗老手”），CombatPower 严格控制在 **55~155** 之间；技能 \`Skills\` 只允许贴合人设的 0~2 个现实技能（如“基础拳击”“散打防身”“柔道擒拿”“长跑耐力”），普通文弱角色甚至可只留 1 个基础防身或体能特长，**绝对禁止编造任何内力/灵气/法术等超自然技能**！'
      : '超凡/武侠战力梯度与反无故F级铁律（CRITICAL）**：enabled 必须为 true！对照原著或设定给出真实 Rank、Value（允许一位小数且 Value <= MaxValue）与 CombatPower；只要角色掌握武功、魂技、法术或战斗身手，Rank **绝不可标为 F**！必须为主角及每位女角色分配鲜明梯度与 2~3 个互不重复、带初始 \`Level\`(1~5) 的专属技能 Skills！'}
    3. **技能严格防重铁律**：同一角色名下绝对禁止出现含义重叠或同源变体的重复技能（例如不能同时拥有“蓝银撑杆跳”和“撑杆跳”，不能同时拥有“基础拳击”和“拳击”）。
    4. 必须为主角（${protagonistName}）及列表中**每一位**女角色（${femaleNames.join('、')}）都输出完整 \`PowerSystem\` 数据。
  `;
  let resolvedPowerProfile = inferredPowerProfile;
  try {
    const powerData = await runStep(powerPrompt, powerSchema, 'Stage 5: Power System', ThinkingLevel.MEDIUM);
    const chosenSysName = (powerSystemName && powerSystemName.trim())
      ? powerSystemName.trim()
      : (powerData?.systemName && !/^(?:基础能力|未知能力|无)$/.test(String(powerData.systemName).trim())
        ? String(powerData.systemName).trim()
        : inferredPowerProfile.systemName);
    resolvedPowerProfile = inferWorldPowerSystemProfile(
      `${userInput || ''}\n${presetPlot || ''}\n${novelInfo?.name || ''}`,
      chosenSysName
    );
    templateGenerator.setPowerSystem(!resolvedPowerProfile.isRealistic || Boolean(powerData?.enabled), resolvedPowerProfile.systemName, powerData);
    if (powerData?.protagonistPower) {
      templateGenerator.setProtagonist({
        PowerSystem: sanitizeCharacterPowerSystem(
          { SystemName: resolvedPowerProfile.systemName, Importance: resolvedPowerProfile.importance, ...powerData.protagonistPower },
          resolvedPowerProfile
        )
      });
    } else {
      templateGenerator.setProtagonist({
        PowerSystem: sanitizeCharacterPowerSystem(undefined, resolvedPowerProfile)
      });
    }
    const powerList: any[] = Array.isArray(powerData?.femalesPower) ? powerData.femalesPower : [];
    const currentFemales = templateGenerator.getTempData()?.romanceableFemales || [];
    const updatedFemales = currentFemales.map(f => {
      const matched = powerList.find(p => p?.Name?.trim() === f.Name.trim());
      return {
        ...f,
        PowerSystem: sanitizeCharacterPowerSystem(
          matched
            ? {
                SystemName: resolvedPowerProfile.systemName,
                Importance: resolvedPowerProfile.importance,
                Rank: matched.Rank,
                Value: matched.Value,
                MaxValue: matched.MaxValue,
                CombatPower: matched.CombatPower,
                Skills: matched.Skills
              }
            : {
                SystemName: resolvedPowerProfile.systemName,
                Importance: resolvedPowerProfile.importance,
              },
          resolvedPowerProfile
        )
      };
    });
    templateGenerator.setFemales(updatedFemales);
  } catch (e: any) {
    if (e?.message === 'Aborted') throw e;
    console.error("[TGP] Stage 5 failed, initializing fallback power profile", e);
    templateGenerator.setPowerSystem(!resolvedPowerProfile.isRealistic, resolvedPowerProfile.systemName);
    templateGenerator.setProtagonist({
      PowerSystem: sanitizeCharacterPowerSystem(undefined, resolvedPowerProfile)
    });
    const currentFemales = templateGenerator.getTempData()?.romanceableFemales || [];
    templateGenerator.setFemales(
      currentFemales.map((f) => ({
        ...f,
        PowerSystem: sanitizeCharacterPowerSystem(undefined, resolvedPowerProfile),
      }))
    );
  }
  completeStage();

  // =========================================================================
  // Stage 6 (NEW): Personalized 3D World Map Generation (before Events/Plot so everything anchors cleanly!)
  // =========================================================================
  advanceStage();
  let earlySpatialMap: { worldZones: WorldZone[]; worldLocations: WorldLocation[] } = { worldZones: [], worldLocations: [] };
  let mapSummaryText = '';
  try {
    const snapMap6 = templateGenerator.getTempData();
    const inferredOriginHint =
      (mapPrompt && mapPrompt.trim().match(/(?:起点|出生点|开局地点|位于)[：:\s]*([^，。；\n]{2,18})/)?.[1]) ||
      (userInput && userInput.match(/(?:在|位于|身处|来到)([\u4e00-\u9fa5A-Za-z0-9]{2,14}(?:学院|学校|宗门|府|庄园|别墅|大楼|大厦|城|镇|宫|阁|院|室|厅|馆|山|峰|村|街))/)?.[1]) ||
      (novelInfo ? `${novelInfo.name}开局驻地` : '故事起始驻地');
    earlySpatialMap = await generateInitialSpatialMap({
      ai,
      model,
      initLocation: inferredOriginHint,
      userInput,
      mapPrompt,
      novelResearch: snapMap6?.novelResearch,
      loreOrOutline: `${userInput}\n${presetPlot || ''}\n${snapMap6?.protagonist?.Bio || ''}`,
      protagonistName,
      females: (snapMap6?.romanceableFemales || []).map((f) => ({
        Name: f.Name,
        Identity: f.Identity,
        Relationship: f.Relationship,
        Bio: f.Bio,
      })),
      signal,
    });
    templateGenerator.setSpatialMap(earlySpatialMap.worldZones, earlySpatialMap.worldLocations);
    const zoneLines = earlySpatialMap.worldZones.map((z) => `- 区域「${z.name}」(${z.densityTier})：${z.description}`);
    const locLines = earlySpatialMap.worldLocations
      .slice(0, 36)
      .map((l) => `- ${l.name}［所属:${l.zoneName || '主区'}${l.floorLabel ? `/${l.floorLabel}` : ''}｜${l.description || l.category || '地标'}］`);
    mapSummaryText = [...zoneLines, ...locLines].join('\n');
    console.log(`[TGP Stage 6 Map] Generated personalized map: ${earlySpatialMap.worldZones.length} zones, ${earlySpatialMap.worldLocations.length} locations.`);
  } catch (mapErr: any) {
    if (mapErr?.message === 'Aborted') throw mapErr;
    console.warn('[TGP Stage 6 Map] Early spatial map generation warning:', mapErr?.message);
  }
  completeStage();

  // =========================================================================
  // Stage 7: Narrative Architecture — Linear (Plots + 10k Outline) OR Event Trigger (WorldLore + up to 120 Causal DAG Events)
  // =========================================================================
  advanceStage();
  const presetLines = (presetPlot || '')
    .split(/\r?\n/)
    .map(l => l.trim())
    .filter(Boolean);
  const preservePresetDirectly = presetLines.length > 10;
  let finalPlotsForOutline: string[] = presetLines;
  let generatedPlotOutline = '';
  let generatedWorldLore = '';
  let generatedWorldEvents: WorldEventNode[] = [];

  if (narrativeMode === 'event') {
    const stage7Weight = stages[stageIndex]?.weight || 23;
    const stage7BaseProgress = currentProgress;
    let subStepTick = 0;
    onProgress(`7. 正在构建世界观与因果事件网（目标约 ${resolvedTargetEvents} 条）...`, stage7BaseProgress + 2);
    try {
      const snapEvent7 = templateGenerator.getTempData();
      const buildEventsWith = (targetModel: string) =>
        generateWorldLoreAndEvents({
          ai,
          model: targetModel,
          mode,
          novelInfo,
          novelResearch,
          userInput,
          presetPlot,
          protagonistName,
          protagonistBio: snapEvent7?.protagonist?.Bio || '',
          females: snapEvent7?.romanceableFemales || [],
          eraTone,
          mapSummaryText,
          targetEventCount: resolvedTargetEvents,
          powerSystemProfile: {
            systemName: resolvedPowerProfile.systemName,
            isRealistic: resolvedPowerProfile.isRealistic,
            importance: resolvedPowerProfile.importance,
          },
          onSubProgress: (detail) => {
            subStepTick++;
            const pct = Math.min(stage7BaseProgress + stage7Weight - 2, stage7BaseProgress + Math.round((subStepTick / 6) * stage7Weight));
            onProgress(`7. ${detail}`, pct);
          },
          signal,
        });
      let eventRes: { worldLore: string; worldEvents: WorldEventNode[] };
      try {
        eventRes = await buildEventsWith(model);
      } catch (evErr: any) {
        if (evErr?.message === 'Aborted') throw evErr;
        const altEvModel = getAlternateTextModel(model);
        if (altEvModel !== model && isTransientOverloadOrQuotaError(evErr)) {
          markModelOverloaded(model);
          model = altEvModel;
          eventRes = await buildEventsWith(model);
        } else {
          throw evErr;
        }
      }
      generatedWorldLore = eventRes.worldLore || '';
      generatedWorldEvents = eventRes.worldEvents || [];
      templateGenerator.setWorldLore(generatedWorldLore);
      templateGenerator.setWorldEvents(generatedWorldEvents);
      // Use worldLore as contextual reference for Stage 8 & 9 while keeping Plot_Outline empty
      generatedPlotOutline = generatedWorldLore;

      // Populate concise Plot_Trajectory per female based on events referencing her
      const currentFemalesEv = snapEvent7?.romanceableFemales || [];
      const femalesWithEvTraj = currentFemalesEv.map(f => {
        const matchedTitles = generatedWorldEvents
          .filter(ev =>
            ev.involvedCharacters?.some(n => normalizePersonKey(n) === normalizePersonKey(f.Name)) ||
            ev.conditions?.minAffection?.some(t => normalizePersonKey(t.name) === normalizePersonKey(f.Name)) ||
            ev.conditions?.minCorruption?.some(t => normalizePersonKey(t.name) === normalizePersonKey(f.Name))
          )
          .slice(0, 8)
          .map(ev => `[${ev.id}] ${ev.title}`);
        return {
          ...f,
          Plot_Trajectory: matchedTitles.length > 0 ? matchedTitles : (f.Plot_Trajectory || [])
        };
      });
      templateGenerator.setFemales(femalesWithEvTraj);
      console.log(`[TGP Stage 7 Event] Generated WorldLore (${countReadableChars(generatedWorldLore)} chars) & ${generatedWorldEvents.length} WorldEvents.`);
    } catch (e: any) {
      if (e?.message === 'Aborted') throw e;
      console.error("[TGP Stage 7 Event] Failed:", e);
      throw e;
    }
    completeStage();
  } else {
  const plotSchema = {
    type: Type.OBJECT,
    properties: {
      plots: { type: Type.ARRAY, items: { type: Type.STRING } },
      trajectories: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            Name: { type: Type.STRING },
            Trajectory: { type: Type.ARRAY, items: { type: Type.STRING } }
          },
          required: ["Name", "Trajectory"]
        }
      }
    },
    required: ["plots", "trajectories"]
  };
  const plotPrompt = `
    [TGP Stage 6A: Plot & Per-Character Trajectory Planning]
    ${mode === 'novel' ? `小说：《${novelInfo?.name}》，起始节点：${novelInfo?.chapter}` : `自定义世界观：${userInput}`}
    主角：${protagonistName}；可攻略女角色：${femaleNames.join('、')}
    ${novelContextBlock}
    ${ANTI_AI_STYLE_RULES}
    ${CONCRETE_PLOT_NODE_RULES}
    
    剧情规划要求：
    ${preservePresetDirectly
      ? `玩家已提供超过 10 条预设剧情（共 ${presetLines.length} 条）：\n${presetLines.join('\n')}\n**规则**：请原样逐条保留这 ${presetLines.length} 条剧情（若有编号请保持原有编号顺序，绝对不要额外瞎编扩充至100条），同时据此为每位女角色规划完整的人物轨迹 Plot_Trajectory。`
      : `${presetLines.length > 0 ? `玩家提供了 ${presetLines.length} 条预设剧情（不足10条）：\n${presetLines.join('\n')}\n请将其放在最前面并保留原有编号/内容，然后紧密衔接补足至 90-100 条完整连贯且**每一条都满足《100条剧情点具象落地铁律》**的剧情点。` : `请严格贴合原著脉络（若是小说模式）或玩家设定，生成 90-100 条逻辑连贯、密度均匀且**每一条都严格满足《100条剧情点具象落地铁律》**的具象事件剧情点（严禁出现“A对B彻底沦陷”“确立垄断地位”等空洞总结！）。`}`
    }
    
    人物轨迹与原著忠实度要求：
    1. 第 1 条剧情点必须精准落在当前开局节点（${novelInfo ? novelInfo.chapter : '开篇'}）。
    2. 小说模式下，每条主线节点都必须严格沿着原著事件时间线推进，结合玩家补充要求稍作配合即可，严禁偏离原著主干自行魔改！
    3. 为每一位女角色（${femaleNames.join('、')}）生成 5-8 条清晰的个人剧情轨迹 Plot_Trajectory（小说模式必须严守原著事件走向，同样写明具体事件与地点，禁止捏造不符原著的虚假人物或事件）。
  `;
  try {
    const plotData = await runStep(plotPrompt, plotSchema, 'Stage 6A: Plot & Trajectory', ThinkingLevel.MEDIUM);
    let finalPlots: string[] = preservePresetDirectly
      ? presetLines
      : (Array.isArray(plotData?.plots) && plotData.plots.length > 0 ? plotData.plots.map((x: any) => String(x || '').trim()).filter(Boolean) : presetLines);

    // Programmatic concrete-event validation & targeted rewrite for generated plots
    if (!preservePresetDirectly && finalPlots.length > 0) {
      const protectedCount = presetLines.length;
      const vagueIndices = detectVaguePlotNodes(finalPlots).filter(idx => idx >= protectedCount);
      if (vagueIndices.length > 0) {
        try {
          const rewriteSchema = {
            type: Type.OBJECT,
            properties: {
              rewrites: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    index: { type: Type.INTEGER },
                    concreteText: { type: Type.STRING }
                  },
                  required: ["index", "concreteText"]
                }
              }
            },
            required: ["rewrites"]
          };
          const flaggedPayload = vagueIndices.slice(0, 40).map(idx => ({ index: idx, original: finalPlots[idx] }));
          const rewritePrompt = `
            以下主线剧情点过于抽象笼统（只写了关系/情绪/地位标签，缺乏具体事件与地点结果），请全部按《100条剧情点具象落地铁律》改写为具体事件描述：
            ${CONCRETE_PLOT_NODE_RULES}
            主角：${protagonistName}；可攻略女角色：${femaleNames.join('、')}
            待改写条目前后剧情背景参考（前三条）：${finalPlots.slice(0, 3).join(' -> ')}
            待改写条目：
            ${JSON.stringify(flaggedPayload)}
          `;
          const rewrittenData = await runStep(rewritePrompt, rewriteSchema, 'Stage 6A-ConcreteFix', ThinkingLevel.LOW);
          if (Array.isArray(rewrittenData?.rewrites)) {
            for (const item of rewrittenData.rewrites) {
              if (typeof item?.index === 'number' && item.index >= protectedCount && item.index < finalPlots.length && item?.concreteText?.trim()) {
                finalPlots[item.index] = item.concreteText.trim();
              }
            }
          }
        } catch (fixErr: any) {
          if (fixErr?.message === 'Aborted') throw fixErr;
          console.warn("[TGP Stage 6A] Vague plot rewrite skipped:", fixErr?.message);
        }
      }
    }

    finalPlotsForOutline = finalPlots;
    templateGenerator.setPlots(finalPlots);

    const trajList: any[] = Array.isArray(plotData?.trajectories) ? plotData.trajectories : [];
    const currentFemales2 = templateGenerator.getTempData()?.romanceableFemales || [];
    const femalesWithTraj = currentFemales2.map(f => {
      const found = trajList.find(t => t?.Name?.trim() === f.Name.trim());
      return {
        ...f,
        Plot_Trajectory: Array.isArray(found?.Trajectory) ? found.Trajectory : []
      };
    });
    templateGenerator.setFemales(femalesWithTraj);
  } catch (e: any) {
    if (e?.message === 'Aborted') throw e;
    console.error("[TGP] Stage 6A failed, preserving preset lines if any", e);
    templateGenerator.setPlots(presetLines);
  }

  onProgress('6. 正在生成约10000字剧情大纲（人物关系与剧情走向）...', currentProgress + Math.floor(stages[stageIndex].weight / 2));
  try {
    const snap6 = templateGenerator.getTempData();
    const buildOutlineWith = (targetModel: string) =>
      generateMasterPlotOutline({
        ai,
        model: targetModel,
        mode,
        novelInfo,
        novelResearch,
        userInput,
        presetPlot,
        protagonistName,
        protagonistBio: snap6?.protagonist?.Bio || '',
        females: snap6?.romanceableFemales || [],
        plots: finalPlotsForOutline,
        eraTone,
        signal,
      });
    try {
      generatedPlotOutline = await buildOutlineWith(model);
    } catch (outlineErr: any) {
      if (outlineErr?.message === 'Aborted') throw outlineErr;
      const altOutlineModel = getAlternateTextModel(model);
      if (altOutlineModel !== model && isTransientOverloadOrQuotaError(outlineErr)) {
        markModelOverloaded(model);
        model = altOutlineModel;
        generatedPlotOutline = await buildOutlineWith(model);
      } else {
        throw outlineErr;
      }
    }
    templateGenerator.setPlotOutline(generatedPlotOutline);
    console.log(`[TGP Stage 6B] Generated PlotOutline (${countReadableChars(generatedPlotOutline)} readable chars).`);
  } catch (e: any) {
    if (e?.message === 'Aborted') throw e;
    console.error("[TGP] Stage 6B PlotOutline failed, continuing with empty outline:", e);
    templateGenerator.setPlotOutline('');
  }
  completeStage();
  }

  // =========================================================================
  // Stage 7: Secondary Characters (5-12, canon-grounded, strictly NO duplicate females/protagonist)
  // =========================================================================
  advanceStage();
  const secondarySchema = {
    type: Type.OBJECT,
    properties: {
      characters: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            Name: { type: Type.STRING },
            Status: { type: Type.STRING },
            Bio: { type: Type.STRING },
            Identity: { type: Type.STRING },
            Aliases: { type: Type.ARRAY, items: { type: Type.STRING } }
          },
          required: ["Name", "Status", "Bio"]
        }
      }
    },
    required: ["characters"]
  };
  const outlineRelPreview = generatedPlotOutline ? generatedPlotOutline.slice(0, 1800) : '';
  const secondaryPrompt = `
    [TGP Stage 7: Secondary Characters]
    ${novelContextBlock}
    ${outlineRelPreview ? `【万字剧情大纲开篇与关系脉络参考】\n${outlineRelPreview}\n` : ''}
    ${ANTI_AI_STYLE_RULES}
    ${mode === 'original' ? NAMING_CRAFT_RULES : '【小说模式命名铁律】：次要配角必须严格取自原著真实人物姓名；若有称号/别名请填入 Aliases。'}
    【严禁重复名单（Exclusion List - CRITICAL）】：
    - 主角：${protagonistName}
    - 已有可攻略女性角色：${femaleNames.join('、') || '无'}
    **铁律**：以上任何人物（含别名/小名/称谓/封号）均已存在于主角或可攻略女角色模块中，**绝对禁止**将其再次放入次要角色列表！一旦混入重复人物属于严重错误。
    任务：除上述排除名单外，另行设计 5 到 12 个重要且鲜明的其他次要角色（配角、师长、反派、宿敌、势力人物、同门兄弟等），填写 \`Name\`、\`Identity\`（身份职务）、\`Aliases\`（已知别名/道号/表字/绰号，没有可空数组）与 \`Bio\`。
    ${mode === 'novel' ? `必须依据小说《${novelInfo?.name}》“${novelInfo?.chapter}”前后的原著资料及大纲人物网，准确选取原著真实登场的配角与对应身份简介（不得捏造莫须有的人物）。` : `基于世界观设定与大纲人物网：${userInput}`}
    - Status 默认为 "Offline"（若确定会在开场第一幕立刻出场的填 "Active"）。
    - Bio 用简练白描交代身份、立场、与主角/女角色的关联，禁止AI套话。
  `;
  try {
    const secondaryData = await runStep(secondaryPrompt, secondarySchema, 'Stage 7: Secondary Characters', ThinkingLevel.LOW);
    const rawSecondaryChars = Array.isArray(secondaryData?.characters) ? secondaryData.characters : [];
    const currentFemales7 = templateGenerator.getTempData()?.romanceableFemales || femaleNames.map(n => ({ Name: n }));
    const dedupedSecondary = deduplicateSecondaryCharacters(rawSecondaryChars, protagonistName, currentFemales7);
    templateGenerator.setSecondaryCharacters(dedupedSecondary);
  } catch (e: any) {
    if (e?.message === 'Aborted') throw e;
    console.error("[TGP] Stage 7 failed, using empty list", e);
    templateGenerator.setSecondaryCharacters([]);
  }
  completeStage();

  // =========================================================================
  // Stage 8: Opening Scene (intro >= 1000 chars), Template Name & Description
  // =========================================================================
  advanceStage();
  const metaSchema = {
    type: Type.OBJECT,
    properties: {
      name: { type: Type.STRING },
      description: { type: Type.STRING },
      intro: { type: Type.STRING },
      plotTransition: { type: Type.STRING },
      initialLocation: { type: Type.STRING },
      startYear: { type: Type.INTEGER },
      startMonth: { type: Type.INTEGER },
      startDayOfMonth: { type: Type.INTEGER },
      initialHour: { type: Type.INTEGER },
      initialMinute: { type: Type.INTEGER }
    },
    required: ["name", "description", "intro", "plotTransition", "initialLocation", "startYear", "startMonth", "startDayOfMonth", "initialHour", "initialMinute"]
  };
  const snap8 = templateGenerator.getTempData();
  const lockedFemalesRoster = (snap8?.romanceableFemales || []).map(f => ({
    Name: f.Name,
    Relationship: f.Relationship || '陌生',
    Bio: (f.Bio || '').slice(0, 120)
  }));
  const lockedSecondaryRoster = (snap8?.secondaryCharacters || []).map((sc: any) => ({
    Name: sc.Name,
    Bio: (sc.Bio || '').slice(0, 100)
  }));
  const rootOpeningEvents = generatedWorldEvents
    .filter(ev => (!ev.conditions?.minDay || ev.conditions.minDay <= 2) && !(ev.conditions?.requiredCompletedEvents?.length))
    .slice(0, 4);
  const exactPlotZero = narrativeMode === 'event'
    ? (rootOpeningEvents[0] ? `【开局初启事件】${rootOpeningEvents[0].title}：${rootOpeningEvents[0].summary}` : (presetPlot || '按世界观开局节点自然切入'))
    : ((snap8?.plots || [])[0] || presetPlot || '按设定开篇');
  const exactPlotOne = narrativeMode === 'event'
    ? (rootOpeningEvents[1] ? `【近期潜伏暗线】${rootOpeningEvents[1].title}：${rootOpeningEvents[1].foreshadowHint || rootOpeningEvents[1].summary}` : '')
    : ((snap8?.plots || [])[1] || '');
  const openingOutlineSlice = narrativeMode === 'event'
    ? generatedWorldLore.slice(0, 2600)
    : extractRelevantPlotOutlineSlice(generatedPlotOutline, 0, Math.max(1, finalPlotsForOutline.length), 2400);
  const metaPrompt = `
    [TGP Stage 9: Metadata & Opening Scene]
    ${novelContextBlock}
    ${openingOutlineSlice ? `【${narrativeMode === 'event' ? '世界观与开局势力格局基石' : '万字剧情大纲开局对应篇章'}（开场白必须严格契合此人物关系与背景）】\n${openingOutlineSlice}\n` : ''}
    ${mapSummaryText ? `【已生成的个性化三维地图地标清单（开场白场景与 initialLocation 请优先直接采用其中地名！）】\n${mapSummaryText}\n` : ''}
    ${ANTI_AI_STYLE_RULES}

    【全局锁定人物档案清单（开场白与设定绝不允许自相矛盾、改名或串戏！）】
    - 主角姓名（唯一男主名）：**${protagonistName}**
    - 主角当前档案简介：${snap8?.protagonist?.Bio || '故事主角'}
    - 可攻略女性角色清单：${JSON.stringify(lockedFemalesRoster)}
    - 次要角色清单：${JSON.stringify(lockedSecondaryRoster)}
    - ${narrativeMode === 'event' ? '世界初启事件/开篇切片' : '第 1 条核心开局剧情'}（开场白必须紧扣这一条展开）：${exactPlotZero}
    ${exactPlotOne ? `- ${narrativeMode === 'event' ? '周边潜伏暗流（可微带一丝氛围伏笔，严禁剧透）' : '第 2 条紧接剧情（供收尾铺垫参考）'}：${exactPlotOne}` : ''}
    
    核心约束（严禁名字不符或剧情脱节！）：
    1. **template name**（15字以内）：必须严格依据用户提供的设定/小说章节拟定，小说模式须直接体现《${novelInfo?.name || ''}》气质与当前节点。
    2. **template description**（100字以内）：精准概括开局核心看点与处境（人物名须与上方完全一致）。
    3. **intro**（开场白正文，**必须达到 1200 字以上**）：
       - **人物名字硬性红线**：文中主角只能叫 **${protagonistName}**；若写到任何可攻略女性角色或次要角色，必须**一字不差使用上方锁定名单中的正式姓名**，严禁自己瞎编冲突人名、把A人物写错成B人物名字、或套用其他作品/上一套模板的无关人名！
       - **剧情紧扣硬性红线**：开场白发生的时间、地点、冲突、人物关系必须直接对应【玩家设定：${userInput || (novelInfo ? `《${novelInfo.name}》${novelInfo.chapter}` : '当前开局')}】以及「${exactPlotZero}」，严禁写出与当前故事主线毫不相干的脱离情节！
       - ${mode === 'novel' ? `小说模式：精准切入《${novelInfo?.name}》“${novelInfo?.chapter}”的具体场景、季节风物、人物服饰与初遇/冲突对话，语言质感贴合原著时代。` : ''}
       - 必须包含在场人物的具体动作、神态细节与自然口语对话；禁止出现“不是……而是……”“空气仿佛凝固”“嘴角勾起弧度”“命运的齿轮”等AI套话和结尾说教升华句！
    4. **plotTransition**（150-220字）：${narrativeMode === 'event' ? '概述开局此刻周边潜伏着的各方暗流与初始矛盾张力（供开篇环境基调参考）' : '供剧情追踪系统使用的开篇过渡框架，说明当前第一条剧情如何自然衔接后续两三条剧情点'}。
    5. **initialLocation & 开局真实日历时钟**：
       - \`initialLocation\`: 开场白最后几句话结束时主角所处的真实具体地点（优先直接使用上方个性化地图里的唯一规范地名，如“青云宗演武场”“高三(2)班教室”“集团顶楼办公室”），绝不能笼统填“起始地点”。
       - \`startYear\`, \`startMonth\`, \`startDayOfMonth\`: 根据故事背景设定一个合理开局公历年月日（如现代校园可设为 2025 年 9 月 1 日，都市职场可设为 2025 年 5 月 12 日）。
       - \`initialHour\`, \`initialMinute\`: 开场白结束时刻的小时（0-23）与分钟（0-59）。
  `;
  const metaData = await runStep(metaPrompt, metaSchema, 'Stage 8: Metadata & Opening', ThinkingLevel.MEDIUM);
  if (!metaData?.intro || metaData.intro.trim().length < 50) {
    throw new Error("模板开场白生成失败，请重试。");
  }
  let templateTitle = metaData?.name || (novelInfo ? `${novelInfo.name}：${novelInfo.chapter}` : "未命名剧本");
  let templateDescription = metaData?.description || "无简介";
  let plotTransitionText = metaData?.plotTransition || "";
  let introProse = stripNarrativeArtifacts(metaData.intro);
  if (countReadableChars(introProse) < TEMPLATE_INTRO_MIN_CHARS) {
    introProse = await ensureMinimumNarrativeLength(
      ai,
      model,
      introProse,
      TEMPLATE_INTRO_MIN_CHARS,
      `模板名称：${templateTitle}；主角：${protagonistName}；开局剧情：${exactPlotZero}；${novelInfo ? `小说《${novelInfo.name}》${novelInfo.chapter}` : userInput}`,
      eraTone,
      signal
    );
  }
  templateGenerator.setMetadata(templateTitle, templateDescription, introProse, plotTransitionText, {
    initialLocation: metaData?.initialLocation ? String(metaData.initialLocation).trim() : undefined,
    startYear: Number.isFinite(Number(metaData?.startYear)) ? Number(metaData.startYear) : undefined,
    startMonth: Number.isFinite(Number(metaData?.startMonth)) ? Number(metaData.startMonth) : undefined,
    startDayOfMonth: Number.isFinite(Number(metaData?.startDayOfMonth)) ? Number(metaData.startDayOfMonth) : undefined,
    initialHour: Number.isFinite(Number(metaData?.initialHour)) ? Number(metaData.initialHour) : undefined,
    initialMinute: Number.isFinite(Number(metaData?.initialMinute)) ? Number(metaData.initialMinute) : undefined,
  });
  completeStage();

  // =========================================================================
  // Stage 9: Female Initial Online / Offline Status strictly from Opening Scene
  // =========================================================================
  advanceStage();
  const statusSchema = {
    type: Type.OBJECT,
    properties: {
      statuses: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            Name: { type: Type.STRING },
            Status: { type: Type.STRING }
          },
          required: ["Name", "Status"]
        }
      }
    },
    required: ["statuses"]
  };
  const statusPrompt = `
    [TGP Stage 9: Female Initial Online/Offline Status Determination]
    主角：${protagonistName}
    全部可攻略女角色：${femaleNames.join('、')}
    
    【开场白全文】
    ${introProse}
    
    任务：
    严格逐字对照上方【开场白全文】，判定每一位女性角色在开场那一刻的初始状态：
    - 若该女角色**亲自在开场白现场出现**并与主角处于同一场景/正在互动，设为 "Active"（或明确正在忙碌互动设为 "Busy"）。
    - 若该女角色在开场白中**尚未登场/身处他处**（哪怕只是被旁人提起姓名），必须设为 "Offline"！
  `;
  try {
    const statusData = await runStep(statusPrompt, statusSchema, 'Stage 9: Online Status', ThinkingLevel.LOW);
    const statusMap: Record<string, string> = {};
    if (Array.isArray(statusData?.statuses)) {
      for (const item of statusData.statuses) {
        if (item?.Name) {
          statusMap[item.Name.trim()] = item.Status || 'Offline';
        }
      }
    }
    templateGenerator.setOnlineStatus(statusMap);
  } catch (e: any) {
    if (e?.message === 'Aborted') throw e;
    console.warn("[TGP] Stage 9 status failed, defaulting to Offline", e);
    templateGenerator.setOnlineStatus({});
  }
  completeStage();

  // =========================================================================
  // Stage 10: Comprehensive De-AI Check & Polish Across ALL Generated Content
  // =========================================================================
  advanceStage();
  // 10A. Polish Opening Intro Prose (preserving >= 1000 chars)
  introProse = await deAIPolishProse(ai, model, introProse, {
    contextSummary: `模板《${templateTitle}》开场白，主角：${protagonistName}，${novelInfo ? `原著《${novelInfo.name}》${novelInfo.chapter}` : userInput}`,
    eraTone,
    minChars: TEMPLATE_INTRO_MIN_CHARS,
    signal,
  });

  // 10B. Batch De-AI check & polish for structured template fields (Metadata, Protagonist, Females, SecondaryCharacters, Plot_Trajectory, initial Plots)
  const tempSnapshot10 = templateGenerator.getTempData();
  const deAISchema = {
    type: Type.OBJECT,
    properties: {
      templateDescription: { type: Type.STRING },
      plotTransition: { type: Type.STRING },
      protagonist: {
        type: Type.OBJECT,
        properties: {
          Bio: { type: Type.STRING },
          Appearance: { type: Type.STRING },
          Outfit: { type: Type.STRING },
          Personality: { type: Type.STRING }
        },
        required: ["Bio", "Appearance", "Outfit", "Personality"]
      },
      females: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            Name: { type: Type.STRING },
            Bio: { type: Type.STRING },
            Appearance: { type: Type.STRING },
            Outfit: { type: Type.STRING },
            Personality: { type: Type.STRING },
            Recent_Experiences: { type: Type.STRING },
            Plot_Trajectory: { type: Type.ARRAY, items: { type: Type.STRING } }
          },
          required: ["Name", "Bio", "Appearance", "Outfit", "Personality", "Recent_Experiences", "Plot_Trajectory"]
        }
      },
      secondaryCharacters: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            Name: { type: Type.STRING },
            Bio: { type: Type.STRING }
          },
          required: ["Name", "Bio"]
        }
      }
    },
    required: ["templateDescription", "plotTransition", "protagonist", "females", "secondaryCharacters"]
  };

  try {
    const deAIPayload = {
      templateDescription,
      plotTransition: plotTransitionText,
      protagonist: {
        Bio: tempSnapshot10?.protagonist?.Bio || "",
        Appearance: tempSnapshot10?.protagonist?.Appearance || "",
        Outfit: tempSnapshot10?.protagonist?.Outfit || "",
        Personality: tempSnapshot10?.protagonist?.Personality || ""
      },
      females: (tempSnapshot10?.romanceableFemales || []).map(f => ({
        Name: f.Name,
        Bio: f.Bio,
        Appearance: f.Appearance,
        Outfit: f.Outfit,
        Personality: f.Personality,
        Recent_Experiences: f.Recent_Experiences,
        Plot_Trajectory: f.Plot_Trajectory || []
      })),
      secondaryCharacters: (tempSnapshot10?.secondaryCharacters || []).map((sc: any) => ({
        Name: sc.Name,
        Bio: sc.Bio
      }))
    };

    const deAIPrompt = `
      [TGP Stage 10: Comprehensive De-AI Check & Polish]
      时代/文风基调：${eraTone}
      ${ANTI_AI_STYLE_RULES}
      
      任务：对以下整个模板除开场白外的所有人物档案、经历、次要角色简介、模板简介及个人轨迹进行【彻底去AI味检查与润色】：
      1. 删去一切“嘴角勾起弧度”“眼神深邃”“莫名情绪”“宛如”“仿佛在诉说”“命运的齿轮”“既……又……”等AI八股套话与空洞心理总结。
      2. 保留全部人物姓名、核心事实、人际定位与故事节点，只把行文改成平实、具象、符合原著/设定口吻的汉语表述。
      3. **Appearance 与 Outfit 润色后仍必须保持各自超过 30 个汉字**，细节更具体（衣物布料、颜色、身形特征）。
      
      待检文本数据：
      ${JSON.stringify(deAIPayload)}
    `;
    const polishedFields = await runStep(deAIPrompt, deAISchema, 'Stage 10: Comprehensive De-AI Polish', ThinkingLevel.LOW);
    if (polishedFields) {
      templateDescription = polishedFields.templateDescription || templateDescription;
      plotTransitionText = polishedFields.plotTransition || plotTransitionText;
      if (polishedFields.protagonist) {
        const origProtBio = tempSnapshot10?.protagonist?.Bio || '';
        const origProtPers = tempSnapshot10?.protagonist?.Personality || '';
        templateGenerator.setProtagonist({
          Bio: (polishedFields.protagonist.Bio && polishedFields.protagonist.Bio.length >= Math.min(60, Math.floor(origProtBio.length * 0.65)))
            ? polishedFields.protagonist.Bio
            : origProtBio,
          Appearance: (polishedFields.protagonist.Appearance && polishedFields.protagonist.Appearance.length >= 25)
            ? polishedFields.protagonist.Appearance
            : tempSnapshot10?.protagonist?.Appearance,
          Outfit: (polishedFields.protagonist.Outfit && polishedFields.protagonist.Outfit.length >= 25)
            ? polishedFields.protagonist.Outfit
            : tempSnapshot10?.protagonist?.Outfit,
          Personality: (polishedFields.protagonist.Personality && polishedFields.protagonist.Personality.length >= Math.min(40, Math.floor(origProtPers.length * 0.65)))
            ? polishedFields.protagonist.Personality
            : origProtPers,
        });
      }
      if (Array.isArray(polishedFields.females) && tempSnapshot10?.romanceableFemales) {
        const updatedFemales10 = tempSnapshot10.romanceableFemales.map(f => {
          const pf = polishedFields.females.find((x: any) => x?.Name?.trim() === f.Name.trim());
          if (!pf) return f;
          const keepRichBio = pf.Bio && pf.Bio.length >= Math.min(70, Math.floor((f.Bio || '').length * 0.65));
          const keepRichPers = pf.Personality && pf.Personality.length >= Math.min(45, Math.floor((f.Personality || '').length * 0.65));
          return {
            ...f,
            Bio: keepRichBio ? pf.Bio : f.Bio,
            Appearance: (pf.Appearance && pf.Appearance.length >= 30) ? pf.Appearance : f.Appearance,
            Outfit: (pf.Outfit && pf.Outfit.length >= 30) ? pf.Outfit : f.Outfit,
            Personality: keepRichPers ? pf.Personality : f.Personality,
            Recent_Experiences: pf.Recent_Experiences || f.Recent_Experiences,
            Plot_Trajectory: Array.isArray(pf.Plot_Trajectory) && pf.Plot_Trajectory.length > 0 ? pf.Plot_Trajectory : f.Plot_Trajectory
          };
        });
        templateGenerator.setFemales(updatedFemales10);
      }
      if (Array.isArray(polishedFields.secondaryCharacters) && tempSnapshot10?.secondaryCharacters) {
        const updatedSec = tempSnapshot10.secondaryCharacters.map((sc: any) => {
          const ps = polishedFields.secondaryCharacters.find((x: any) => x?.Name?.trim() === sc.Name?.trim());
          return ps ? { ...sc, Bio: ps.Bio || sc.Bio } : sc;
        });
        templateGenerator.setSecondaryCharacters(updatedSec);
      }
    }
  } catch (e: any) {
    if (e?.message === 'Aborted') throw e;
    console.warn("[TGP Stage 10] Field-level De-AI polish skipped due to error:", e?.message);
  }
  templateGenerator.setMetadata(templateTitle, templateDescription, introProse, plotTransitionText);
  completeStage();

  // =========================================================================
  // Stage 11: Comprehensive Consistency Audit, Duplicate Secondary Removal & Auto-Repair
  // =========================================================================
  advanceStage();
  const currentTemp = templateGenerator.getTempData();

  // First run deterministic duplicate secondary removal (matching protagonist or romanceable females)
  const preFilteredSecondary = deduplicateSecondaryCharacters(
    currentTemp?.secondaryCharacters || [],
    protagonistName,
    currentTemp?.romanceableFemales || []
  );
  templateGenerator.setSecondaryCharacters(preFilteredSecondary);

  const currentPlots11 = currentTemp?.plots || [];
  const candidateVagueIndices =
    narrativeMode === 'linear' && !preservePresetDirectly
      ? detectVaguePlotNodes(currentPlots11).slice(0, 20)
      : [];
  const sampledPlotsForAudit =
    narrativeMode === 'event'
      ? (currentTemp?.worldEvents || []).slice(0, 8).map((ev, idx) => ({ idx, text: `[${ev.id}] ${ev.title}: ${ev.summary}` }))
      : currentPlots11
          .map((p, idx) => ({ idx, text: p }))
          .filter((_, idx) => idx < 10 || candidateVagueIndices.includes(idx));

  // If Event Trigger Mode, deterministically repair the DAG/mutex graph in Stage 11
  if (narrativeMode === 'event' && Array.isArray(currentTemp?.worldEvents) && currentTemp.worldEvents.length > 0) {
    const canonicalNames11 = [
      protagonistName,
      ...(currentTemp?.romanceableFemales || []).map(f => f.Name),
      ...preFilteredSecondary.map((s: any) => s.Name),
    ].filter(Boolean);
    const repairedEvents11 = validateAndRepairEventGraph(currentTemp.worldEvents, canonicalNames11);
    templateGenerator.setWorldEvents(repairedEvents11);
  }

  const bugCheckSchema = {
    type: Type.OBJECT,
    properties: {
      bugCheck: { type: Type.STRING },
      fixedTemplateName: { type: Type.STRING },
      fixedTemplateDescription: { type: Type.STRING },
      duplicateSecondaryNamesToRemove: {
        type: Type.ARRAY,
        items: { type: Type.STRING }
      },
      introAudit: {
        type: Type.OBJECT,
        properties: {
          protagonistNameMatched: { type: Type.BOOLEAN },
          otherNamesConsistent: { type: Type.BOOLEAN },
          plotMatchedToOpening: { type: Type.BOOLEAN },
          needsRewrite: { type: Type.BOOLEAN },
          issueSummary: { type: Type.STRING },
          mismatchExamples: { type: Type.ARRAY, items: { type: Type.STRING } }
        },
        required: ["protagonistNameMatched", "otherNamesConsistent", "plotMatchedToOpening", "needsRewrite", "issueSummary", "mismatchExamples"]
      },
      vaguePlotRewrites: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            index: { type: Type.INTEGER },
            concreteText: { type: Type.STRING }
          },
          required: ["index", "concreteText"]
        }
      },
      protagonistBioFix: { type: Type.STRING },
      powerCorrections: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            Name: { type: Type.STRING },
            ...powerEntryProps
          },
          required: ["Name", "Rank", "Value", "MaxValue", "CombatPower", "Skills"]
        }
      },
      relationshipCorrections: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            FemaleName: { type: Type.STRING },
            RelationshipToProtagonist: { type: Type.STRING },
            Inter_Relationships: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  CharacterName: { type: Type.STRING },
                  Relation: { type: Type.STRING }
                },
                required: ["CharacterName", "Relation"]
              }
            }
          },
          required: ["FemaleName", "RelationshipToProtagonist", "Inter_Relationships"]
        }
      },
      statusCorrections: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            Name: { type: Type.STRING },
            Status: { type: Type.STRING }
          },
          required: ["Name", "Status"]
        }
      }
    },
    required: [
      "bugCheck",
      "duplicateSecondaryNamesToRemove",
      "introAudit",
      "vaguePlotRewrites",
      "powerCorrections",
      "relationshipCorrections",
      "statusCorrections"
    ]
  };

  const compactAuditData = {
    mode,
    narrativeMode,
    novelInfo,
    protagonistName,
    protagonistBio: currentTemp?.protagonist?.Bio || '',
    protagonistPower: currentTemp?.protagonist?.PowerSystem,
    powerSystemEnabled: currentTemp?.powerSystem?.enabled,
    powerSystemName: currentTemp?.powerSystem?.systemName,
    females: (currentTemp?.romanceableFemales || []).map(f => ({
      Name: f.Name,
      Status: currentTemp?.onlineStatus?.[f.Name] || f.Status,
      Bio: (f.Bio || '').slice(0, 120),
      Relationship: f.Relationship,
      Inter_Relationships: f.Inter_Relationships,
      AppearanceLen: (f.Appearance || '').length,
      OutfitLen: (f.Outfit || '').length,
      PowerSystem: f.PowerSystem
    })),
    secondaryCharacters: preFilteredSecondary.map((sc: any) => ({
      Name: sc.Name,
      Status: sc.Status,
      Bio: (sc.Bio || '').slice(0, 80)
    })),
    plotsCount: narrativeMode === 'event' ? (currentTemp?.worldEvents || []).length : currentPlots11.length,
    sampledPlotsForAudit,
    plotOutlinePreview: (narrativeMode === 'event' ? (currentTemp?.worldLore || '') : (currentTemp?.plotOutline || '')).slice(0, 1200),
    templateTitle,
    templateDescription,
    fullIntroProse: introProse
  };

  const checkPrompt = `
    [TGP Stage 11: Strict Cross-Module Consistency Check & Auto-Repair]
    ${novelContextBlock}
    玩家原始描述：${userInput || '无'}
    玩家预设剧情行数：${presetLines.length}
    当前叙事引擎：${narrativeMode === 'event' ? '事件触发模式（Tree/Mesh因果事件系统）' : '线性剧情模式'}
    
    当前模板全量质检快照：
    ${JSON.stringify(compactAuditData)}
    
    请逐项执行以下最严格的核查并**直接输出修正项**：
    1. **开场白（fullIntroProse）人物姓名与剧情一致性强检（最高优先级！）**：
       - 仔细通读 **fullIntroProse** 的每一个字：
       - 检查开场白里的主角姓名是否与 **protagonistName（${protagonistName}）** 完全一致？有没有出现写错字、用了别的名字/网名/无关第三人名？
       - 检查开场白提到的所有女性角色与配角姓名，是否与 **females** 和 **secondaryCharacters** 完全一致？（严禁在开场白里把某角色写错名或突然塞进完全不相干的乱入角色）。
       - 检查开场白的地点、人物关系和剧情事件是否真正扣合 **sampledPlotsForAudit[0]**、**protagonistBio**、**plotOutlinePreview** 与玩家设定？如果开场白剧情与当前故事脱节、或人物姓名有误，**必须将 introAudit.needsRewrite 设为 true**，并在 issueSummary 和 mismatchExamples 中精确指出错漏之处！
    2. **人物档案、名称、简介跨模块一致检查**：
       - 检查 protagonistBio、templateTitle、templateDescription 与设定及开场白是否名字/背景矛盾；若有矛盾请在 fixedTemplateName、fixedTemplateDescription、protagonistBioFix 中给出修正。
    3. **次要角色去重专检（duplicateSecondaryNamesToRemove）**：
       - 逐一对比 secondaryCharacters 与主角（${protagonistName}）及全部可攻略女角色（females）：若次要角色里混入了与主角或任意可攻略女性角色**实质为同一人**的条目（含别名、化名、道号、字号、简称、职称后缀如“XX姑娘/XX长老”），必须将次要角色中的该 Name 放入 duplicateSecondaryNamesToRemove 以便直接删除！
       - 若 secondaryCharacters 内部存在同一人以不同名字/马甲重复出现的条目，也把多余的重复条目放入 duplicateSecondaryNamesToRemove。
    4. **${narrativeMode === 'event' ? '树网事件系统基础核查（当前为事件模式，vaguePlotRewrites 返回空数组 [] 即可）' : `100条剧情点（sampledPlotsForAudit）具体性核查（${preservePresetDirectly ? '当前保留玩家超过10条预设，无需改写' : '严禁空洞总结'}）`}**：
       ${narrativeMode === 'event' ? '- 确认事件标题、涉及人名与当前模板档案一致即可，vaguePlotRewrites 保持 []。' : '- 若存在类似“A彻底对B沦陷”“确立了垄断地位”“关系升温”的抽象剧情条，请在 vaguePlotRewrites 中提供具体的「地点+动作+结果/誓言/量化数值」改写文本。'}
    5. **女性角色关系查漏纠偏**：是否有本应认识的女角色被误标成“陌生”或相互关系不完整？若有，在 relationshipCorrections 中补正。
    6. **战力系统与“无故F级”专项强检**：
       - 检查 Value <= MaxValue、强弱反差、独特初始 Skills，有武功或超凡能力却错标为 F 者必须在 powerCorrections 修正。
    7. **初始在离线状态核查**：开场白实际登场的角色设为 Active/Busy，未登场者设为 Offline；如有不符在 statusCorrections 修正。
  `;
  try {
    const checkData = await runStep(checkPrompt, bugCheckSchema, 'Stage 11: Bug Check & Correction', ThinkingLevel.MEDIUM);
    templateGenerator.setBugCheckResults(checkData?.bugCheck || "检查完成");

    // 11A. Directly delete any duplicate secondary characters flagged by Stage 11 + deterministic normalization
    const removeSet = new Set<string>(
      (Array.isArray(checkData?.duplicateSecondaryNamesToRemove) ? checkData.duplicateSecondaryNamesToRemove : [])
        .map((n: any) => normalizePersonKey(String(n || '')))
        .filter(Boolean)
    );
    const cleanedSecondary11 = preFilteredSecondary.filter((sc: any) => !removeSet.has(normalizePersonKey(sc?.Name || '')));
    templateGenerator.setSecondaryCharacters(cleanedSecondary11);

    // 11B. Apply protagonistBioFix / title / description fixes if provided
    if (checkData?.protagonistBioFix && checkData.protagonistBioFix.trim().length > 10) {
      templateGenerator.setProtagonist({ Bio: checkData.protagonistBioFix.trim() });
    }
    if (checkData?.fixedTemplateName && checkData.fixedTemplateName.trim() && checkData.fixedTemplateName.trim().length <= 20) {
      templateTitle = checkData.fixedTemplateName.trim();
    }
    if (checkData?.fixedTemplateDescription && checkData.fixedTemplateDescription.trim()) {
      templateDescription = checkData.fixedTemplateDescription.trim();
    }

    // 11C. Apply vaguePlotRewrites cleanly (only in linear mode when not preserving >10 preset plot lines)
    if (narrativeMode === 'linear' && !preservePresetDirectly && Array.isArray(checkData?.vaguePlotRewrites) && checkData.vaguePlotRewrites.length > 0) {
      const updatedPlots = [...currentPlots11];
      const protectedCount = presetLines.length;
      for (const vr of checkData.vaguePlotRewrites) {
        if (typeof vr?.index === 'number' && vr.index >= protectedCount && vr.index < updatedPlots.length && vr?.concreteText?.trim()) {
          updatedPlots[vr.index] = vr.concreteText.trim();
        }
      }
      templateGenerator.setPlots(updatedPlots);
    }

    // 11D. Check & Auto-Rewrite Intro if Stage 11 audit OR deterministic check found name/plot mismatch!
    const protagonistMissingInIntro =
      protagonistName &&
      protagonistName !== '主角' &&
      !introProse.includes(protagonistName);
    const needIntroRewrite = Boolean(checkData?.introAudit?.needsRewrite) || protagonistMissingInIntro;

    if (needIntroRewrite) {
      console.warn(
        `[TGP Stage 11] Intro consistency issue detected (missingProtagonist=${protagonistMissingInIntro}, llmFlag=${Boolean(checkData?.introAudit?.needsRewrite)}): ${checkData?.introAudit?.issueSummary || '主角名称或开篇剧情不一致'} -> Rewriting opening scene cleanly...`
      );
      const latestSnap11 = templateGenerator.getTempData();
      const lockedFemales11 = (latestSnap11?.romanceableFemales || []).map(f => ({
        Name: f.Name,
        Relationship: f.Relationship || '陌生',
        Bio: (f.Bio || '').slice(0, 100)
      }));
      const lockedSec11 = (latestSnap11?.secondaryCharacters || []).map((sc: any) => sc.Name);
      const lockedPlotZero = (latestSnap11?.plots || [])[0] || exactPlotZero;
      const lockedPlotOne = (latestSnap11?.plots || [])[1] || exactPlotOne;
      const mismatchList = Array.isArray(checkData?.introAudit?.mismatchExamples)
        ? checkData.introAudit.mismatchExamples.join('；')
        : '';

      const rewriteIntroPrompt = `
你正在执行【开场白致命脱节自动重修（Stage 11 Auto-Repair）】。
此前生成的开场白存在严重的名字或剧情脱节错误，必须立刻依据下列锁定设定**从头重写一篇完全一致、达到 1200 字以上的开场白正文**！

【诊断出必须根除的错误】
- 问题说明：${checkData?.introAudit?.issueSummary || (protagonistMissingInIntro ? `正文中未正确使用主角姓名“${protagonistName}”` : '名字或开局剧情脱节')}
${mismatchList ? `- 错误样本：${mismatchList}` : ''}

【全局唯一合法角色与剧情基准（必须 100% 严格遵守！）】
- 主角姓名（绝对不可改写成其他名字）：**${protagonistName}**
- 主角简介：${latestSnap11?.protagonist?.Bio || ''}
- 可攻略女性角色名单：${JSON.stringify(lockedFemales11)}
- 次要角色名单：${lockedSec11.join('、') || '无'}
- 故事开局核心事件（第1条主线）：${lockedPlotZero}
${lockedPlotOne ? `- 紧接第2条主线（作为伏笔自然引入）：${lockedPlotOne}` : ''}
- ${mode === 'novel' && novelInfo ? `原著《${novelInfo.name}》“${novelInfo.chapter}”` : `玩家设定：${userInput}`}
${openingOutlineSlice ? `\n【万字剧情大纲开篇参照】\n${openingOutlineSlice}\n` : ''}

${ANTI_AI_STYLE_RULES}

重写硬性要求：
1. 正文主角必须是 **${protagonistName}**，其他任何登场女角色/配角必须使用上方名单的精准姓名，禁止出现未定义或张冠李戴的姓名！
2. 地点、在场人物关系、核心冲突与事件进展必须直接演绎「${lockedPlotZero}」及原著/设定开局。
3. 字数必须达到 **1200 字以上**，用真人对话与动作白描展开，不要加任何标题、解释或 JSON，直接输出纯净开场白正文。
`;
      try {
        const repairResp = await fetchWithRetry(
          async () =>
            ai.models.generateContent({
              model,
              contents: rewriteIntroPrompt,
              config: {
                systemInstruction: SYSTEM_INSTRUCTION,
                ...withOptionalTemperature(model, 0.78),
                thinkingConfig: { thinkingLevel: resolveThinkingLevel(model, ThinkingLevel.MEDIUM) },
                maxOutputTokens: 16384,
                safetySettings: [{ category: HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT, threshold: HarmBlockThreshold.BLOCK_NONE }],
              },
            }),
          3,
          signal
        );
        let repairedIntro = stripNarrativeArtifacts(repairResp.text || '');
        if (repairedIntro && countReadableChars(repairedIntro) > 200) {
          if (countReadableChars(repairedIntro) < TEMPLATE_INTRO_MIN_CHARS) {
            repairedIntro = await ensureMinimumNarrativeLength(
              ai,
              model,
              repairedIntro,
              TEMPLATE_INTRO_MIN_CHARS,
              `模板《${templateTitle}》修复后开场白；主角：${protagonistName}；事件：${lockedPlotZero}`,
              eraTone,
              signal
            );
          }
          introProse = await deAIPolishProse(ai, model, repairedIntro, {
            contextSummary: `模板《${templateTitle}》开场白，主角：${protagonistName}，事件：${lockedPlotZero}`,
            eraTone,
            minChars: TEMPLATE_INTRO_MIN_CHARS,
            signal,
          });

          // Re-align female initial online/offline status against the rewritten intro
          try {
            const recheckStatusData = await runStep(
              `对照下方【修复后的开场白全文】，判定女性角色（${femaleNames.join('、')}）开场时刻的初始状态（现场出场交互设为 Active/Busy，未出场设为 Offline）：\n${introProse}`,
              statusSchema,
              'Stage 11: Re-align Online Status',
              ThinkingLevel.LOW
            );
            if (Array.isArray(recheckStatusData?.statuses)) {
              const newStatusMap: Record<string, string> = {};
              for (const item of recheckStatusData.statuses) {
                if (item?.Name) newStatusMap[item.Name.trim()] = item.Status || 'Offline';
              }
              templateGenerator.setOnlineStatus(newStatusMap);
            }
          } catch {
            // Keep existing status map if quick recheck fails
          }
        }
      } catch (repairErr: any) {
        if (repairErr?.message === 'Aborted') throw repairErr;
        console.warn("[TGP Stage 11] Intro auto-rewrite failed, keeping polished draft:", repairErr?.message);
      }
    }

    templateGenerator.setMetadata(templateTitle, templateDescription, introProse, plotTransitionText);

    if (Array.isArray(checkData?.statusCorrections) && checkData.statusCorrections.length > 0 && !needIntroRewrite) {
      const mergedStatus = { ...(templateGenerator.getTempData()?.onlineStatus || {}) };
      for (const sc of checkData.statusCorrections) {
        if (sc?.Name && sc?.Status) {
          mergedStatus[sc.Name.trim()] = sc.Status.trim();
        }
      }
      templateGenerator.setOnlineStatus(mergedStatus);
    }

    const latestFemales = templateGenerator.getTempData()?.romanceableFemales || [];
    const sysName = templateGenerator.getTempData()?.powerSystem?.systemName || resolvedPowerProfile.systemName;
    if (Array.isArray(checkData?.powerCorrections)) {
      const proCorr = checkData.powerCorrections.find((p: any) => p?.Name?.trim() === protagonistName.trim());
      if (proCorr) {
        const existingProPower = templateGenerator.getTempData()?.protagonist?.PowerSystem;
        templateGenerator.setProtagonist({
          PowerSystem: sanitizeCharacterPowerSystem(
            {
              SystemName: sysName,
              Importance: resolvedPowerProfile.importance,
              Rank: proCorr.Rank,
              Value: proCorr.Value,
              MaxValue: proCorr.MaxValue,
              CombatPower: proCorr.CombatPower,
              Skills: Array.isArray(proCorr.Skills) && proCorr.Skills.length > 0 ? proCorr.Skills : (existingProPower?.Skills || []),
            },
            resolvedPowerProfile,
            existingProPower
          )
        });
      }
    }
    const patchedFemales = latestFemales.map(f => {
      let updated = { ...f };
      const pCorr = Array.isArray(checkData?.powerCorrections)
        ? checkData.powerCorrections.find((p: any) => p?.Name?.trim() === f.Name.trim())
        : undefined;
      if (pCorr) {
        updated.PowerSystem = sanitizeCharacterPowerSystem(
          {
            SystemName: sysName,
            Importance: resolvedPowerProfile.importance,
            Rank: pCorr.Rank,
            Value: pCorr.Value,
            MaxValue: pCorr.MaxValue,
            CombatPower: pCorr.CombatPower,
            Skills: Array.isArray(pCorr.Skills) && pCorr.Skills.length > 0 ? pCorr.Skills : (updated.PowerSystem?.Skills || []),
          },
          resolvedPowerProfile,
          updated.PowerSystem
        );
      }
      const rCorr = Array.isArray(checkData?.relationshipCorrections)
        ? checkData.relationshipCorrections.find((r: any) => r?.FemaleName?.trim() === f.Name.trim())
        : undefined;
      if (rCorr) {
        if (rCorr.RelationshipToProtagonist) {
          updated.Relationship = rCorr.RelationshipToProtagonist;
        }
        if (Array.isArray(rCorr.Inter_Relationships) && rCorr.Inter_Relationships.length > 0) {
          updated.Inter_Relationships = {
            ...(updated.Inter_Relationships || {}),
            ...mapInterRelationships(rCorr.Inter_Relationships)
          };
        }
      }
      return updated;
    });
    templateGenerator.setFemales(patchedFemales);
  } catch (e: any) {
    if (e?.message === 'Aborted') throw e;
    console.warn("[TGP Stage 11] Bug check step failed, proceeding with verified temp data:", e?.message);
    templateGenerator.setBugCheckResults("检查跳过");
  }
  completeStage();

  // =========================================================================
  // Stage 13: Worldview Price Table + Sync Personalized 3D Map + Finalize Temp Data Zone
  // =========================================================================
  advanceStage();
  const snap12 = templateGenerator.getTempData();
  const priceTable = await generateWorldviewPriceTable({
    ai,
    model,
    loreOrDesc: `${snap12?.worldLore || ''}\n${snap12?.metadata?.description || ''}\n${userInput}`,
    eraTone,
    signal,
  });
  templateGenerator.setPriceTable(priceTable);

  // Reuse the personalized map created in Stage 6 (only regenerate if Stage 6 map was empty)
  if (earlySpatialMap.worldLocations.length > 0 && earlySpatialMap.worldZones.length > 0) {
    let syncedZones = earlySpatialMap.worldZones;
    let syncedLocs = earlySpatialMap.worldLocations;
    const initLocName = snap12?.metadata?.initialLocation || '初始地点';
    const originRes = resolveOrCreateLocation({
      name: initLocName,
      zones: syncedZones,
      locations: syncedLocs,
      coordsHint: { x: 0, y: 0, z: 0 },
      isSpawnOrigin: true,
      description: '主角出生点与开场白起始地点（坐标原点）',
      worldLore: `${userInput}\n${mapPrompt || ''}\n${snap12?.worldLore || ''}`,
      preferProximity: false,
    });
    syncedZones = originRes.zones;
    syncedLocs = originRes.locations;
    if (Array.isArray(snap12?.worldEvents) && snap12.worldEvents.length > 0) {
      const evSync = syncEventsWithWorldLocations(snap12.worldEvents, syncedZones, syncedLocs, `${userInput}\n${snap12?.worldLore || ''}`);
      templateGenerator.setWorldEvents(evSync.events);
      syncedZones = evSync.zones;
      syncedLocs = evSync.locations;
    }
    const consolidatedFinal = consolidateWorldLocations({
      zones: syncedZones,
      locations: syncedLocs,
      events: snap12?.worldEvents || [],
      worldLore: `${userInput}\n${mapPrompt || ''}\n${snap12?.worldLore || ''}`,
    });
    syncedZones = ensureZoneEnclosesLocations(consolidatedFinal.zones, consolidatedFinal.locations);
    syncedLocs = consolidatedFinal.locations;
    templateGenerator.setSpatialMap(syncedZones, syncedLocs);
  } else {
    const spatialMap = await generateInitialSpatialMap({
      ai,
      model,
      initLocation: snap12?.metadata?.initialLocation || '初始地点',
      userInput,
      mapPrompt,
      novelResearch: snap12?.novelResearch,
      loreOrOutline: snap12?.worldLore || snap12?.plotOutline || snap12?.metadata?.description || userInput,
      protagonistName,
      females: (snap12?.romanceableFemales || []).map((f) => ({
        Name: f.Name,
        Identity: f.Identity,
        Relationship: f.Relationship,
        Bio: f.Bio,
      })),
      worldEvents: snap12?.worldEvents || [],
      mainPlots: snap12?.plots || [],
      signal,
    });
    templateGenerator.setSpatialMap(spatialMap.worldZones, spatialMap.worldLocations);
  }

  const finalTemplate = templateGenerator.finalize();
  if (!templateGenerator.isCleared()) {
    throw new Error("临时数据区清理校验失败，请重试。");
  }
  // Hydrate world setting profile, worldview festivals, weekly schedule & initial contact flags
  const tLore = `${finalTemplate.worldLore || ''}\n${finalTemplate.description || ''}\n${userInput}`;
  const tProfile = detectWorldSettingProfile(
    tLore,
    finalTemplate.initialState?.Location || '',
    finalTemplate.initialState?.Protagonist?.Identity || '',
    finalTemplate.name || ''
  );
  const tFestivals = generateDefaultWorldFestivals(tLore, tProfile);
  const tSchedule = generateDefaultWeeklySchedule({
    ...finalTemplate.initialState,
    World_Lore: finalTemplate.worldLore || finalTemplate.description,
    World_Setting_Profile: tProfile,
  });
  finalTemplate.worldSettingProfile = tProfile;
  finalTemplate.worldFestivals = tFestivals;
  finalTemplate.weeklySchedule = tSchedule;
  if (finalTemplate.initialState) {
    finalTemplate.initialState.World_Setting_Profile = tProfile;
    finalTemplate.initialState.World_Festivals = tFestivals;
    finalTemplate.initialState.Weekly_Schedule = tSchedule;
    finalTemplate.initialState.Weekly_Schedule_Initialized = true;
    if (Array.isArray(finalTemplate.initialState.Characters)) {
      finalTemplate.initialState.Characters = finalTemplate.initialState.Characters.map((c) => ({
        ...c,
        Has_Contact: hasCharacterContact(c, finalTemplate.initialState),
      }));
    }
  }
  console.log(`[TGP Stage 12] Temp data zone finalized and verified cleared: ${templateGenerator.isCleared()}`);
  onProgress('完成生成，正在进入模板确认系统...', 100);
  return finalTemplate;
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
  void powerSystemName;
  return runWithModelFallback(preferredModel, async (model, maxRetries) => {
    return fetchWithRetry(async () => {
      const ai = getAI();

      let novelResearch = "";
      if (novelInfo) {
        novelResearch = await researchNovelContext(ai, model, novelInfo, userInput, presetPlot, signal);
      }

    const prompt = `
      你是一个顶级的Galgame剧本家。请根据描述生成一个初始游戏模板。
      [MANDATORY: 你必须严格遵循《模板生成协议 (TGP)》与《去AI味文风铁律》进行生成。]
      [WORKSPACE: 在生成最终输出前，你必须在内部按固定 TGP 顺序完成所有步骤，并为每个模板创建临时数据区保存中间数据：
        1. 模式判定 (Mode Determination)：判断是小说模式还是自定义模式（小说模式必须依据联网检索到的原著数据）。
        2. 角色提取与存储 (Name Extraction)：提取并存储主角及所有可攻略女性角色的名字，确保不漏掉任何一个。**必须包含简介与预设剧情中提到的所有女性角色。**
        3. 主角档案生成 (Protagonist Profile)：生成主角简介、初始物品、战力系统及属性（魅力值、智慧值、金钱等）。
        4. 可攻略女角色档案生成 (Female Profiles)：生成详细档案，包括好感度、调教度（均允许小数点后一位）、身材外貌（>30字）、衣着打扮（>30字）、近期经历、简介、性格特征、内心秘密，人物与主角和其他女性角色相互关系（若第一章不认识则输入“陌生”，原本认识绝不可漏）。**Inter_Relationships 必须以数组形式输出，每个元素包含 CharacterName 和 Relation。**
        5. 战力系统判定 (Power System)：判断有无奇幻战力系统。若有，生成完整的主角和可攻略女角色在独特战力系统下的数值与初始技能（严禁对有武功或超凡能力者赋予F级，强弱反差鲜明）。
        ${narrativeMode === 'event'
          ? '6. 事件触发准备：先梳理初始时间地点与主要冲突（完整世界观与 30-60 个因果事件网络将在后台独立模块注入，此处 Main_Plot 可留空 []）。'
          : `6. 剧情与轨迹规划 (Plot & Trajectory)：\n           - 读取玩家提供的剧情内容。若玩家已给出序号，按序号保存。\n           - 若玩家输入超过 10 条内容则不用额外生成；否则自动补足/生成 100 条左右的详细剧情点，并启用剧情追踪（Current_Plot_Index = 0）。\n           - ${CONCRETE_PLOT_NODE_RULES}\n           - 为每个角色设定贴合原著/设定的预设轨迹。`}
        7. 次要角色设计 (Secondary Characters)：设计 5-12 个独特的次要角色（**严禁与主角或可攻略女性角色重复！**）。
        8. 开场白与元数据生成 (Metadata & Opening)：生成沉浸式开场白（不少于 1000 字，主角及全部角色姓名必须与设定/档案100%一致，剧情紧扣开篇设定，严禁生成无关内容）、模板名称、描述。
        9. 初始在离线状态生成 (Initial Status Generation)：严格根据开场白内容确定女性角色初始为 Active 或 Offline。
        10. 全模板去AI味检查与润色 (De-AI Polish)：检查除开场白外所有人设、简介、经历与轨迹，去掉AI套话与说教腔。
        11. 智能检查与纠错 (Bug Check)：逐项复查名字一致性、开场白与剧情一致性、直接删除与可攻略女角色重复的次要人物、关系、战力与F级错赋、上下限、技能、遗漏女角色与在离线状态。
        12. 导入并清空临时数据区 (Import & Clear)：将所有数据整合进最终 JSON，并清空且校验临时数据区已空。
      ]
      
      ${realityMode ? '[现实模式已开启：好感度与关系变化将更加缓慢且符合现实逻辑。]' : ''}
      
      ${novelInfo ? `
      [小说模式开启]
      小说名称：${novelInfo.name}
      目前章节：${novelInfo.chapter}
      【原著联网检索核实资料】：
      ${novelResearch}
      **要求：初始人物关系、战力、地点与开场白必须严格贴合原著对应章节，严禁包含后续章节的剧透或关系进展。**
      ` : `
      玩家描述：${userInput}
      `}
      
      ${novelInfo && userInput ? `玩家补充描述：${userInput}` : ''}
      
      ${narrativeMode === 'event'
        ? (presetPlot ? `[玩家重要触发线索/事件要求]：\n${presetPlot}` : '')
        : (presetPlot ? `[玩家预设剧情]：\n${presetPlot}\n(请全部整理成条保存，若有序号按序号保存，若少于 10 条则自动补足至 100 条，若超过 10 条则直接使用)` : '[未提供预设剧情，请自动生成 100 条具有逻辑连贯性的剧情点]')
      }
      
      严格要求：
      1. 剧本名称 (name)：15字以内。
      2. 剧本简介 (description)：100字以内。
      3. 初始游戏状态 (initialState)：
         - Day: 1, Year: 开局年份(如2025), Month: 开局月份(1-12), DayOfMonth: 开局日(1-31), Time: "初始时间", Hour: 8, Minute: 0, Weather: "晴朗", Location: "初始地点"
         - Inventory: 必须包含 "智能手机"。
         - Characters: 包含所有提取的女性角色。
         - SecondaryCharacters: 设计 5-12 个独特的次要角色（包含 Name, Status, Bio）。
         - Main_Plot: ${narrativeMode === 'event' ? '[]' : '剧情点数组'}。
         - Protagonist: 生成男主详细档案（含 Age, Birthday 如 "5月12日", Birth_Month, Birth_Day, 金钱、初始物品、战力、外貌、性格、简介、Charm, Intelligence, Wisdom；小说模式若原著给出准确年龄/生日则严格采用）。
         - 角色字段：Name, Age, Birthday(如"3月21日"), Birth_Month(1-12), Birth_Day(1-31), Affection(0-20，初始严禁超过20.0), Corruption(0-10), Relationship, Inter_Relationships, Status (Active/Offline/Busy), Tension_Level, Current_Status, Appearance(30+字), Outfit(30+字), Personality, Known_Secrets(2-3个), Past_Relationship, Important_Experiences, Recent_Experiences, Plot_Trajectory(数组), PowerSystem, Bio.（小说模式原著有明确年龄/生日严禁自编！仅未给出时按身份推算）
         - Settings: { RealityMode: ${realityMode ? 'true' : 'false'}, NarrativeMode: "${narrativeMode}", EventImmersive: ${eventImmersive ? 'true' : 'false'} }
      
      4. 初始剧情 (initialNarrative)：不少于 1000 字的沉浸式开场白。
      5. 初始选项 (initialOptions)：3-4 个。
      6. 预设主线 (mainPlot): ${narrativeMode === 'event' ? '[]' : '与 initialState.Main_Plot 保持一致'}。
      
      输出格式：JSON。
    `;

    const response = await ai.models.generateContent({
      model,
      contents: prompt,
      config: {
        systemInstruction: SYSTEM_INSTRUCTION,
        responseMimeType: "application/json",
        thinkingConfig: { thinkingLevel: ThinkingLevel.HIGH },
        maxOutputTokens: 32768,
      }
    });

    const data = parseJsonSafely(response.text || "{}");

    let initialNarrative = stripNarrativeArtifacts(data.initialNarrative || "剧情加载中...");
    if (countReadableChars(initialNarrative) < TEMPLATE_INTRO_MIN_CHARS) {
      initialNarrative = await ensureMinimumNarrativeLength(
        ai,
        model,
        initialNarrative,
        TEMPLATE_INTRO_MIN_CHARS,
        `模板《${data.name || ''}》开场白`,
        novelInfo ? `贴合《${novelInfo.name}》原著文风` : '自然真实的中文小说文风',
        signal
      );
    }
    initialNarrative = await deAIPolishProse(ai, model, initialNarrative, {
      contextSummary: `模板《${data.name || ''}》开场白`,
      eraTone: novelInfo ? `贴合《${novelInfo.name}》原著时代风物` : '自然真实的中文小说文风',
      minChars: TEMPLATE_INTRO_MIN_CHARS,
      signal,
    });

    const mappedFemales = (data.initialState?.Characters || []).map((char: any) => ({
      ...char,
      Inter_Relationships: mapInterRelationships(char.Inter_Relationships)
    }));
    const dedupedSec = deduplicateSecondaryCharacters(
      data.initialState?.SecondaryCharacters || [],
      data.initialState?.Protagonist?.Name || '主角',
      mappedFemales
    );

    const singlePlots: string[] = narrativeMode === 'event'
      ? []
      : (Array.isArray(data.initialState?.Main_Plot) ? data.initialState.Main_Plot : []);
    let generatedOutline = '';
    let worldLore = '';
    let worldEvents: WorldEventNode[] = [];

    if (narrativeMode === 'event') {
      const evOut = await generateWorldLoreAndEvents({
        ai,
        model,
        mode: novelInfo ? 'novel' : 'original',
        novelInfo,
        novelResearch,
        userInput,
        presetPlot,
        protagonistName: data.initialState?.Protagonist?.Name || "主角",
        protagonistBio: data.initialState?.Protagonist?.Bio || "",
        females: mappedFemales,
        eraTone: novelInfo ? `贴合《${novelInfo.name}》原著文风` : '自然真实的中文小说文风',
        targetEventCount: targetEventCount || 65,
        signal,
      });
      worldLore = evOut.worldLore;
      worldEvents = evOut.worldEvents;
    } else {
      generatedOutline = await generateMasterPlotOutline({
        ai,
        model,
        mode: novelInfo ? 'novel' : 'original',
        novelInfo,
        novelResearch,
        userInput,
        presetPlot,
        protagonistName: data.initialState?.Protagonist?.Name || "主角",
        protagonistBio: data.initialState?.Protagonist?.Bio || "",
        females: mappedFemales,
        secondaryCharacters: dedupedSec.map((s) => ({ Name: String(s.Name || '配角'), Bio: s.Bio })),
        plots: singlePlots,
        eraTone: novelInfo ? `贴合《${novelInfo.name}》原著文风` : '自然真实的中文小说文风',
        signal,
      }).catch(() => '');
    }

    const genInitCal = resolveStateCalendar(data.initialState);
    const normalizedProtagonistBase = normalizeCharacterAgeAndBirthday(
      data.initialState?.Protagonist
        ? {
            ...data.initialState.Protagonist,
            Stamina: data.initialState.Protagonist.Stamina ?? 92,
            StatusScore: data.initialState.Protagonist.StatusScore ?? 86,
            StatusLabel: data.initialState.Protagonist.StatusLabel ?? '状态良好',
            Inter_Relationships: mapInterRelationships(data.initialState.Protagonist.Inter_Relationships),
          }
        : {
            Name: "主角",
            Age: 18,
            Money: 1000,
            Inventory: ["智能手机"],
            Bio: "主角简介",
            Charm: 50,
            Intelligence: 50,
            Wisdom: 50,
            Stamina: 92,
            StatusScore: 86,
            StatusLabel: "状态良好",
          },
      genInitCal,
      0,
      true
    );
    const normalizedProtagonist = {
      ...normalizedProtagonistBase,
      Character_Origin: 'initial' as const,
      Initial_Age: normalizedProtagonistBase.Age,
    };

    const normalizedFemales = mappedFemales
      .filter((char: any) => char && char.Name && !isSameAsProtagonist(char, normalizedProtagonist))
      .map((char: any, cIdx: number) => {
        const clampedAff = clampInitialAffection(char.Affection);
        const clampedCorr = Math.min(20, Math.max(0, Number(char.Corruption) || 0));
        const normalizedChar = normalizeCharacterAgeAndBirthday(
          {
            ...char,
            Affection: clampedAff,
            Initial_Affection: clampedAff,
            Corruption: clampedCorr,
            Initial_Corruption: clampedCorr,
          },
          genInitCal,
          cIdx + 1,
          true,
          normalizedProtagonist.Age
        );
        return {
          ...normalizedChar,
          Character_Origin: 'initial' as const,
          Initial_Age: normalizedChar.Age,
        };
      });
    const normalizedSec = dedupedSec
      .filter((s) => s && typeof s.Name === 'string' && s.Name.trim().length > 0 && !isSameAsProtagonist(s, normalizedProtagonist))
      .map((s) => ({ ...s, Name: String(s.Name).trim() }));
    const dedupedTemplateRoster = deduplicateGameRoster(
      normalizedProtagonist.Name,
      normalizedProtagonist.Aliases,
      normalizedFemales,
      normalizedSec,
      normalizedProtagonist
    );

    const templatePriceTable = await generateWorldviewPriceTable({
      ai,
      model,
      loreOrDesc: `${worldLore || ''}\n${data.description || ''}\n${userInput}`,
      eraTone: novelInfo ? `贴合《${novelInfo.name}》原著文风` : '自然真实的中文小说文风',
      signal,
    });
    const templateInitInventory = mergeInventoryList(
      ['智能手机'],
      Array.isArray(data.initialState?.Inventory) ? data.initialState.Inventory : (normalizedProtagonist.Inventory || [])
    );

    const initLocName = data.initialState?.Location || "初始地点";
    const generatedSpatial = await generateInitialSpatialMap({
      ai,
      model,
      initLocation: initLocName,
      userInput,
      mapPrompt,
      loreOrOutline: `${worldLore || generatedOutline || data.description || ''}\n${userInput}`,
      protagonistName: normalizedProtagonist.Name,
      females: normalizedFemales,
      worldEvents: narrativeMode === 'event' ? worldEvents : [],
      mainPlots: singlePlots,
      signal,
    });
    const initSpawnRes = resolveOrCreateLocation({
      name: initLocName,
      zones: generatedSpatial.worldZones,
      locations: generatedSpatial.worldLocations,
      coordsHint: { x: 0, y: 0, z: 0 },
      isSpawnOrigin: true,
    });
    let syncedZones = ensureZoneEnclosesLocations(initSpawnRes.zones, initSpawnRes.locations);
    let syncedLocations = initSpawnRes.locations;
    let syncedWorldEvents = worldEvents;
    if (narrativeMode === 'event' && worldEvents.length > 0) {
      const evSync = syncEventsWithWorldLocations({
        events: worldEvents,
        zones: syncedZones,
        locations: syncedLocations,
        referenceCoords: initSpawnRes.location.coords,
      });
      syncedWorldEvents = evSync.events;
      syncedZones = evSync.zones;
      syncedLocations = evSync.locations;
    }

    const genSettingProfile = detectWorldSettingProfile(
      `${worldLore || ''}\n${data.description || ''}\n${userInput}`,
      initSpawnRes.location.name,
      normalizedProtagonist?.Identity || '',
      data.name || ''
    );
    const genWorldFestivals = generateDefaultWorldFestivals(
      `${worldLore || ''}\n${data.description || ''}\n${userInput}`,
      genSettingProfile
    );
    const genCharsWithContacts = dedupedTemplateRoster.characters.map((c) => ({
      ...c,
      Has_Contact: hasCharacterContact(c, data.initialState),
    }));

    const finalInitialState: GameState = {
      Day: data.initialState?.Day || 1,
      Year: genInitCal.Year,
      Month: genInitCal.Month,
      DayOfMonth: genInitCal.DayOfMonth,
      Weekday: genInitCal.Weekday,
      CalendarLabel: genInitCal.CalendarLabel,
      Festival: genInitCal.Festival,
      Calendar_Event: genInitCal.Calendar_Event,
      Time: data.initialState?.Time || "08:00",
      Hour: data.initialState?.Hour || 8,
      Minute: data.initialState?.Minute || 0,
      Weather: data.initialState?.Weather || "晴朗",
      Location: initSpawnRes.location.name,
      Current_Location_Id: initSpawnRes.location.id,
      Current_Coords: initSpawnRes.location.coords,
      World_Zones: syncedZones,
      World_Locations: syncedLocations,
      World_Setting_Profile: genSettingProfile,
      World_Festivals: genWorldFestivals,
      Money: data.initialState?.Money || 1000,
      ...data.initialState,
      Inventory: templateInitInventory,
      Price_Table: templatePriceTable,
      Novel_Info: novelInfo,
      Narrative_Mode: narrativeMode,
      Event_Immersive: narrativeMode === 'event' ? Boolean(eventImmersive) : false,
      Settings: {
        ...(data.initialState?.Settings || {}),
        RealityMode: Boolean(realityMode),
        PlotMode: narrativeMode === 'event' ? false : Boolean(data.initialState?.Settings?.PlotMode),
        NarrativeMode: narrativeMode,
        EventImmersive: narrativeMode === 'event' ? Boolean(eventImmersive) : false,
      },
      Characters: genCharsWithContacts,
      Protagonist: {
        ...normalizedProtagonist,
        Inventory: templateInitInventory.map(getInventoryItemName),
      },
      Template_Name: data.name || "未命名剧本",
      Gallery: [],
      Current_Plot_Index: data.initialState?.Current_Plot_Index ?? 0,
      Plot_Transition_Detail: data.initialState?.Plot_Transition_Detail || "",
      Plot_Outline: narrativeMode === 'event' ? '' : generatedOutline,
      World_Lore: narrativeMode === 'event' ? worldLore : undefined,
      World_Events: narrativeMode === 'event' ? syncedWorldEvents : undefined,
      Completed_Events: narrativeMode === 'event' ? [] : undefined,
      Abolished_Events: narrativeMode === 'event' ? [] : undefined,
      Reality_Rules: REALITY_MODE_RULES,
      Main_Plot: singlePlots,
      SecondaryCharacters: dedupedTemplateRoster.secondaryCharacters
    };
    const genWeeklySchedule = generateDefaultWeeklySchedule(finalInitialState);
    finalInitialState.Weekly_Schedule = genWeeklySchedule;
    finalInitialState.Weekly_Schedule_Initialized = true;
    syncProtagonistAndPlayerStats(finalInitialState);

    return {
      id: `custom_${Date.now()}`,
      name: data.name || "未命名剧本",
      description: data.description || "无简介",
      narrativeMode,
      eventImmersive: narrativeMode === 'event' ? Boolean(eventImmersive) : false,
      worldLore: narrativeMode === 'event' ? worldLore : undefined,
      worldEvents: narrativeMode === 'event' ? syncedWorldEvents : undefined,
      worldZones: syncedZones,
      worldLocations: syncedLocations,
      worldSettingProfile: genSettingProfile,
      worldFestivals: genWorldFestivals,
      weeklySchedule: genWeeklySchedule,
      priceTable: templatePriceTable,
      initialState: finalInitialState,
      initialNarrative,
      initialOptions: data.initialOptions || [{ id: 'A', text: '继续...' }],
      mainPlot: (finalInitialState.Main_Plot || []).map((text: string, index: number) => ({
        id: `plot_${index}`,
        text,
        order: index
      })),
      plotOutline: narrativeMode === 'event' ? undefined : generatedOutline,
      isCustom: true
    };
  }, maxRetries, signal);
  }, signal);
}

function sanitizeSvgMarkup(rawText: string, width: number, height: number): string {
  const match = rawText.match(/<svg[\s\S]*<\/svg>/i);
  if (!match) {
    throw new Error("矢量插画生成结果未包含有效 SVG 图形，请重试。");
  }
  let svg = match[0]
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');

  if (!/xmlns\s*=/i.test(svg)) {
    svg = svg.replace(/<svg/i, '<svg xmlns="http://www.w3.org/2000/svg"');
  }
  if (!/viewBox\s*=/i.test(svg)) {
    svg = svg.replace(/<svg/i, `<svg viewBox="0 0 ${width} ${height}"`);
  }
  return svg;
}

function condenseVisualSceneForImage(narrative: string, characters: GameState['Characters'] = []): string {
  const cleanNarrative = (narrative || '')
    .replace(/###\s*\[[^\]]*\]/g, ' ')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/[*_`>#]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const excerpt = cleanNarrative.length > 360 ? cleanNarrative.slice(-360) : cleanNarrative;
  const presentChars = (characters || [])
    .filter((c) => c.Status === 'Active' || c.Status === 'Online' || c.Status === 'Busy')
    .slice(0, 3);
  const charsToUse = presentChars.length > 0 ? presentChars : (characters || []).slice(0, 2);
  const charDescriptions = charsToUse
    .map((c) => `${c.Name}: ${(c.Appearance || '').slice(0, 60)}, wearing ${(c.Outfit || '').slice(0, 60)}`)
    .join('; ');
  return `Scene action & atmosphere: ${excerpt || 'Calm scenic daily moment'}. Characters present: ${charDescriptions || 'anime characters in expressive pose'}.`;
}

function buildSafeImageError(err: any, finishReason?: string): Error {
  const msg = String(err?.message || '');
  const status = Number(err?.status || err?.code || 0);
  if (finishReason === 'SAFETY' || finishReason === 'IMAGE_SAFETY' || msg.includes('IMAGE_SAFETY')) {
    return Object.assign(
      new Error("原生生图触发安全策略过滤，未返回画面。建议精简风格提示词，或切换为「Gemini 3.1 Flash Lite 矢量CG」模式。"),
      { status: 400 }
    );
  }
  if ((status === 429 || msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED')) && (msg.includes('limit: 0') || msg.includes('Limit: 0'))) {
    return Object.assign(
      new Error("当前 API Key 处于免费层（原生生图模型配额为 0）。请在「引擎 API 设置」中将插画模型切换为「Gemini 3.1 Flash Lite 矢量CG（免费层可用 / 极省额度）」，或在 AI Studio Secrets 中更换已开通计费的 API Key。"),
      { status: 429 }
    );
  }
  return err;
}

export async function generateGameImage(
  narrative: string,
  characters: GameState['Characters'],
  customStyle: string = "",
  uncensoredMode: boolean = false,
  preferredModel: string = 'gemini-3.1-flash-lite-svg',
  signal?: AbortSignal
): Promise<string> {
  if (preferredModel === 'gemini-3.1-flash-lite-svg') {
    return fetchWithRetry(async () => {
      const ai = getAI('gemini-3.1-flash-lite-svg', false);
      const sceneBrief = condenseVisualSceneForImage(narrative, characters);
      const prompt = `You are a master Japanese visual novel CG illustrator working in SVG vector art.
Create a rich, atmospheric, multi-layered 16:9 anime CG illustration SVG (<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720">) depicting the following visual novel scene:
${sceneBrief}
Art style preference: ${customStyle || 'Delicate anime visual novel CG, cinematic lighting, rich color palette'}.
Mood note: ${uncensoredMode ? 'Warm romantic dramatic atmosphere, soft rim lighting.' : 'Clean expressive anime visual novel aesthetic.'}

Requirements:
1. Output ONLY a single complete <svg ...>...</svg> block (no markdown, no explanation, no <script>).
2. Use rich <defs> with multiple <linearGradient> and <radialGradient> layers for sky/interior lighting, ambient glow, shadows, and depth.
3. Draw full background scenery (architecture, windows/sky/foliage/interior furniture with perspective) plus expressive layered character figures/silhouettes (hair strands, face contours, expressive anime eyes with highlights, detailed outfit silhouettes and folds).
4. Make the composition visually striking, balanced, with >= 35 clean SVG paths/shapes and NO garbled random text.`;

      const response = await ai.models.generateContent({
        model: 'gemini-3.1-flash-lite',
        contents: prompt,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
          maxOutputTokens: 8192,
        }
      });

      const svg = sanitizeSvgMarkup(response.text || '', 1280, 720);
      const encoded = Buffer.from(svg, 'utf-8').toString('base64');
      return `data:image/svg+xml;base64,${encoded}`;
    }, 3, signal);
  }

  return fetchWithRetry(async () => {
    const ai = getAI(undefined, true);
    const model = resolveModel(preferredModel, 'image');
    const sceneBrief = condenseVisualSceneForImage(narrative, characters);
    const moodFraming = uncensoredMode
      ? "Dramatic romantic anime CG aesthetic, warm emotional tension, tasteful framing"
      : "Exquisite detailed anime visual novel CG";
    const prompt = `High-quality Japanese anime visual novel CG illustration. Art style: ${customStyle || "Exquisite, detailed anime CG"}. ${moodFraming}. ${sceneBrief}`;

    const imageConfig: Record<string, string> = { aspectRatio: "16:9" };
    if (model === 'gemini-nano-banana-2.1' || model === 'gemini-3-pro-image') {
      imageConfig.imageSize = "1K";
    }

    try {
      const response = await ai.models.generateContent({
        model,
        contents: prompt,
        config: { imageConfig }
      });

      const candidate = response.candidates?.[0];
      const part = candidate?.content?.parts?.find(p => p.inlineData?.data);
      if (!part?.inlineData?.data) {
        throw buildSafeImageError(new Error("模型未返回图像数据，请检查风格词或切换矢量CG模式。"), candidate?.finishReason);
      }
      const mimeType = part.inlineData.mimeType || "image/png";
      return `data:${mimeType};base64,${part.inlineData.data}`;
    } catch (err: any) {
      throw buildSafeImageError(err);
    }
  }, 3, signal);
}

export async function generateCharacterPortrait(
  character: GameState['Characters'][0],
  customStyle: string = "",
  uncensoredMode: boolean = false,
  preferredModel: string = 'gemini-3.1-flash-lite-svg',
  signal?: AbortSignal
): Promise<string> {
  if (preferredModel === 'gemini-3.1-flash-lite-svg') {
    return fetchWithRetry(async () => {
      const ai = getAI('gemini-3.1-flash-lite-svg', false);
      const prompt = `You are a master Japanese visual novel character designer creating a 3:4 half-body character portrait in SVG vector art (<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 800">).
Character: ${character.Name}.
Appearance: ${(character.Appearance || '').slice(0, 140)}.
Outfit: ${(character.Outfit || '').slice(0, 140)}.
Personality vibe: ${character.Personality || 'expressive'}.
Art style: ${customStyle || 'Crisp anime visual novel character sprite with soft cel-shading gradients'}.
Mood: ${uncensoredMode ? 'Alluring dramatic spotlight' : 'Warm clean studio portrait lighting'}.

Requirements:
1. Output ONLY a single valid <svg ...>...</svg> block (no markdown, no explanation, no <script>).
2. Rich gradients for background aura, layered hair highlights, expressive detailed anime eyes, facial blush/shading, and outfit folds/accessories.
3. Use >= 35 crisp SVG paths/shapes and NO garbled random text.`;

      const response = await ai.models.generateContent({
        model: 'gemini-3.1-flash-lite',
        contents: prompt,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
          maxOutputTokens: 8192,
        }
      });

      const svg = sanitizeSvgMarkup(response.text || '', 600, 800);
      const encoded = Buffer.from(svg, 'utf-8').toString('base64');
      return `data:image/svg+xml;base64,${encoded}`;
    }, 3, signal);
  }

  return fetchWithRetry(async () => {
    const ai = getAI(undefined, true);
    const model = resolveModel(preferredModel, 'image');
    const moodFraming = uncensoredMode
      ? "Glamorous alluring anime portrait lighting, tasteful framing"
      : "Exquisite anime visual novel character portrait";
    const prompt = `${moodFraming}. Character: ${character.Name}. Appearance: ${(character.Appearance || '').slice(0, 160)}. Outfit: ${(character.Outfit || '').slice(0, 160)}. ${customStyle ? `Style: ${customStyle}.` : ""}`;

    const imageConfig: Record<string, string> = { aspectRatio: "3:4" };
    if (model === 'gemini-nano-banana-2.1' || model === 'gemini-3-pro-image') {
      imageConfig.imageSize = "1K";
    }

    try {
      const response = await ai.models.generateContent({
        model,
        contents: prompt,
        config: { imageConfig }
      });

      const candidate = response.candidates?.[0];
      const part = candidate?.content?.parts?.find(p => p.inlineData?.data);
      if (!part?.inlineData?.data) {
        throw buildSafeImageError(new Error("模型未返回立绘图像数据，请重试或切换矢量立绘模式。"), candidate?.finishReason);
      }
      const mimeType = part.inlineData.mimeType || "image/png";
      return `data:${mimeType};base64,${part.inlineData.data}`;
    } catch (err: any) {
      throw buildSafeImageError(err);
    }
  }, 3, signal);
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
  if (targetCharacter) {
    const matchedTarget = (gameState.Characters || []).find(
      (c) => resolveEntityIndex([c], targetCharacter) >= 0
    );
    if (matchedTarget && isCharacterDead(matchedTarget)) {
      throw Object.assign(
        new Error(`${matchedTarget.Name} 已在剧情中死亡（${matchedTarget.Death_Reason || '已故'}），无法进行约会。`),
        { status: 400 }
      );
    }
  }

  return runWithModelFallback(preferredModel, async (model, maxRetries) => {
    return fetchWithRetry(async () => {
      const ai = getAI();
    const styleHint = resolveWritingStyleInstruction(
      gameState.Settings?.WritingStyle,
      gameState.Settings?.CustomWritingStyle
    );
    const isEventEngine = gameState.Narrative_Mode === 'event' || gameState.Settings?.NarrativeMode === 'event';
    const dailyOutlineSlice = !isEventEngine && plotMode && gameState.Plot_Outline
      ? extractRelevantPlotOutlineSlice(gameState.Plot_Outline, Number(gameState.Current_Plot_Index) || 0, Math.max(1, (gameState.Main_Plot || []).length), 1800)
      : isEventEngine && gameState.World_Lore
      ? `${gameState.World_Lore.slice(0, 1400)}${(gameState.World_Events || []).some(e => e.status === 'foreshadowed' || e.status === 'triggered') ? `\n【近期潜伏事件暗流参考（勿强行爆发，顺应背景氛围即可）】\n${(gameState.World_Events || []).filter(e => e.status === 'foreshadowed' || e.status === 'triggered').slice(0, 4).map(e => `- ${e.title}：${e.foreshadowHint || e.summary.slice(0, 80)}`).join('\n')}` : ''}`
      : '';
    const dailyTargetObjs = targetCharacter
      ? (gameState.Characters || []).filter((c) => resolveEntityIndex([c], targetCharacter) >= 0)
      : undefined;
    const dailyDynamic = buildCharacterDynamicGuidance(gameState, dailyTargetObjs);
    const dailyCal = resolveStateCalendar(gameState);
    const canonBlock = buildImmutableCanonBlock(gameState);
    const recentHistoryDigest = formatCompactHistorySlice(history, 14);
    const dailyPriceTable = (Array.isArray(gameState.Price_Table) && gameState.Price_Table.length > 0)
      ? gameState.Price_Table
      : buildDefaultPriceTable(gameState.World_Lore || gameState.Template_Name || '');
    const dailyPriceDigest = dailyPriceTable
      .slice(0, 14)
      .map((p) => `${p.item}≈${p.price}${p.unit ? p.unit : ''}(${p.category})`)
      .join('；');
    const dailyProtCharm = gameState.Protagonist?.Charm ?? gameState.Player_Stats?.Charm ?? 10;
    const dailyProtIntel = gameState.Protagonist?.Intelligence ?? gameState.Player_Stats?.Intelligence ?? 10;
    const dailyProtStamina = gameState.Protagonist?.Stamina ?? gameState.Player_Stats?.Stamina ?? 90;
    const dailyProtStatus = gameState.Protagonist?.StatusScore ?? gameState.Player_Stats?.Status ?? 85;
    const dailyProtStatusLabel = gameState.Protagonist?.StatusLabel || '精力平稳';
    const dailyInvDigest = (gameState.Inventory || [])
      .slice(-24)
      .map((it) => {
        const n = getInventoryItemName(it);
        const id = typeof it !== 'string' && it.Identifier ? `(${it.Identifier})` : '';
        return `${isSpecialInventoryItem(it) ? '[特殊]' : ''}${n}${id}`;
      })
      .join('、') || '（空）';
    const prompt = `
      Galgame引擎。日常活动生成。
      [MANDATORY: 你必须严格遵循《日常活动生成协议 (DAP)》、《去AI味、去嘉豪味与事件导向铁律》与《恋爱文与成人向/亲密描写技巧》进行生成。]
      ${styleHint}
      ${dailyDynamic.guidanceText ? `\n【本轮人物关系与分寸约束】\n${dailyDynamic.guidanceText}\n` : ''}
      ${canonBlock ? `\n${canonBlock}\n` : ''}
      ${activity === '购物' ? '[MANDATORY: 涉及购物活动，必须严格遵循《购物机制协议 (SMP)》。]' : ''}
      ${activity === '工作' ? '[MANDATORY: 涉及工作活动，必须严格遵循《工作机制协议 (WMP)》。]' : ''}
      [WORKSPACE: 在生成最终输出前，请在内部按协议顺序完成所有中间步骤。]
      
      活动：${activity}${targetCharacter ? `，约会对象：${targetCharacter}` : ''}。
      ${shoppingInfo ? `购买物品：${shoppingInfo.item}，购买方式：${shoppingInfo.method}。` : ''}
      ${workInfo ? `工作内容：${workInfo.content}。` : ''}
      ${heartbeatMode ? '[HEARTBEAT MODE: 强化细腻感官与真实肢体反应描写，严禁套路调教或霸总腔。]' : ''}
      ${uncensoredMode ? '[UNCENSORED: 露骨成人描写，讲究真实触感、呼吸与循序渐进的情欲节奏，严禁暴力/中二羞辱腔。]' : ''}
      ${gameState.Settings?.RealityMode ? `[REALITY MODE: 现实模式已开启。必须严格遵循以下判定体系：\n${JSON.stringify(REALITY_MODE_RULES)}\n好感度与调教度提升极其缓慢，关系描写必须基于现实逻辑。]` : ''}
      当前时间：第 ${gameState.Day || 1} 天（${dailyCal.CalendarLabel}${dailyCal.Festival ? ` · ${dailyCal.Festival}` : ''}｜${dailyCal.Calendar_Event}）${String(gameState.Hour ?? 8).padStart(2, '0')}:${String(gameState.Minute ?? 0).padStart(2, '0')} (${gameState.Time || '上午'})；天气：${gameState.Weather || '晴朗'}
      主角实时属性：魅力=${dailyProtCharm}，智力=${dailyProtIntel}，精力=${dailyProtStamina}/100，状态=${dailyProtStatus}/100(${dailyProtStatusLabel})，金钱=${gameState.Money || 0}
      当前背包物品：${dailyInvDigest}
      当前世界观物价参考表（消费/打工收入必须大致吻合此物价尺度，严禁1顿饭花几万或几十万等荒谬物价！）：${dailyPriceDigest}
      ${summarizeWeeklyScheduleAndContactsForAI(gameState)}
      ${summarizeSpatialContextForAI(gameState, 14, 5)}
      当前状态: ${JSON.stringify(stripStateForAI(gameState))}
      最近多轮真实剧情脉络（防吃书参考）:
      ${recentHistoryDigest}
      ${dailyOutlineSlice ? `${isEventEngine ? '世界观与暗流参考' : '剧情大纲人物关系与阶段参考'}：\n${dailyOutlineSlice}` : ''}
      
      要求：
      1. 剧情呈现：${activity === '吃饭' || activity === '睡觉' ? '自然扎实推进约 300-600 字，' : '不少于 220 字，'}以具体事件、日常触感与对话互动为主导，严格遵守选定文风、去AI味规则与四大内容禁区（禁说教、禁历史重复、禁无关杂事、禁莫名时间飞跃）。**特别说明：当活动为「睡觉」或「吃饭」时，这是主角当下明确执行的基本生活休整行为，必须痛快顺利地写实落地完成，绝不允许无故阻拦“现在不可以”！${
        activity === '睡觉'
          ? (() => {
              const curH = Number(gameState.Hour ?? 8);
              if (curH >= 0 && curH <= 4) {
                return '【睡眠时间铁律】当前已是凌晨（已过零点），主角入睡后应于**今日早晨 7~9 点**自然醒来（约睡 6~8 小时，**Target_Day_Offset 必须为 0，严禁跨到明天直接跳过一整天！**），醒来后熬夜疲惫彻底消散、精力与状态恢复饱满。';
              }
              if (curH >= 5 && curH <= 6) {
                return '【睡眠时间铁律】当前已是清晨，主角补觉约 4~5 小时后于**今日上午 10~11 点半**醒来（**Target_Day_Offset 必须为 0，严禁跨天！**），精力与状态恢复饱满。';
              }
              if (curH >= 7 && curH <= 17) {
                return '【睡眠时间铁律】当前为白天时段，主角进行午睡/补觉约 1.5~3 小时后于**当日稍晚时段**醒来（**Target_Day_Offset 必须为 0，严禁直接跳到明天！**），精力与状态恢复饱满。';
              }
              return '【睡眠时间铁律】当前为晚间，主角安稳入睡至**次日清晨 07:05~08:15**自然醒来（耗时约 440~640 分钟，Target_Day_Offset 为 1 且 Target_Hour 设为 7 或 8，严禁保持晚间小时导致跳过整整24小时！），醒来后熬夜疲惫彻底消散、精力与状态恢复饱满。';
            })()
          : '若在「吃饭」，必须参照上方世界观物价表点餐或烹饪就餐，真实扣除合理餐费，并明确写出进食后饥饿感消退、精力(+20~+30)与状态提升。'
      }若活动为「周常课程/社团活动/公司例会/请假/自习」，请结合今日周日程与世界观写实呈现课堂、社团或批假过程（日常活动收益保持克制微增，如智力微增 +0.2、精力适度消耗，严禁夸张暴涨！）。若在「约会/购物/旅游」前往了已有三维地名库中的地点，请一字不差沿用原规范地名（切勿重复命名），且行程耗时与交通方式符合真实物理距离！**
      2. **后台缓冲区预处理**：在生成前，先在后台计算数值变动（金钱 Money、耗时分钟数 Minutes_Elapsed、跨天 Target_Day_Offset/Target_Hour、Protagonist.Stamina / StatusScore / Charm / Intelligence、好感度、调教度、Location）。普通日常交互如未发生亲密挑逗/心防越界，调教度保持 +0.0。
      3. **数据导入校验**：所有数值变动必须准确体现在 [JSON_DATA] 中（包含 "Minutes_Elapsed": 整数分钟，**不必强凑 5 的倍数**；${
        activity === '睡觉'
          ? (Number(gameState.Hour ?? 8) >= 18
              ? '晚间睡觉约 440-600 分钟，Target_Day_Offset: 1, Target_Hour: 7, Target_Minute: 18'
              : Number(gameState.Hour ?? 8) <= 4
                ? '凌晨入睡约 360-480 分钟，Target_Day_Offset: 0, Target_Hour: 8, Target_Minute: 15（切勿跨天！）'
                : '白天补觉/午睡约 100-170 分钟，Target_Day_Offset: 0（切勿跨天！）')
          : '吃一顿正餐 34-48 分钟；上课/例会/社团 45-90 分钟；请假 3-8 分钟；简短约会 70-135 分钟'
      }）。若购物购买了物品，请在 \`"Inventory"\` 填入具体明确命名的新增物品对象 \`{"Name":"...", "Description":"...", "Type":"consumable|special|gift", "IsSpecial":false}\`（禁止笼统词如“钥匙/文件”）。
      4. **数值变动明示**：在 [NARRATIVE] 结尾，必须明确写出金钱及精力/状态/属性变动情况（如：“本次餐费支出：48元，精力+26，状态恢复至92（精神饱满），当前余额：XXX元”或“完成课程听讲，智力微升，当前精力：XX/100”）。
      5. **智能手机专项 (MANDATORY)**：若购买的是“智能手机”，必须在 Inventory 中添加“智能手机”，并在 Plot_Flags 中设置 "Has_Smartphone": true。
      6. **最终检查与彻底清理 (CRITICAL)**：
         - 着重检查金钱变动是否与活动内容及世界观物价表对应。
         - **彻底清理缓冲区**：生成结束后必须清空所有中间计算缓冲区、逻辑草稿、协议标签。
         - **严禁泄露**：[NARRATIVE] 中严禁出现任何协议步骤说明、技术性标注或突兀的逻辑断层。
      ${!isEventEngine && plotMode && gameState.Main_Plot ? `7. 剧情模式：严格对照主线节点与人物关系大纲，不得破坏后续剧情伏笔或人物关系定位。` : ''}

      输出格式：[NARRATIVE] 内容 [JSON_DATA] { ... } 
    `;

    const response = await ai.models.generateContent({
      model,
      contents: prompt,
      config: {
        systemInstruction: SYSTEM_INSTRUCTION,
        ...withOptionalTemperature(model, 0.9),
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        maxOutputTokens: 4096,
        tools: ((isEventEngine || plotMode) && gameState.Novel_Info) ? [{ googleSearch: {} }] : undefined,
        safetySettings: [{ category: HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT, threshold: HarmBlockThreshold.BLOCK_NONE }],
      },
    });

    const text = response.text || "";
    const narrativeMatch = text.match(/\[NARRATIVE\]([\s\S]*?)(?=\[JSON_DATA\]|```json)/i);
    let narrative = stripNarrativeArtifacts(narrativeMatch ? narrativeMatch[1].trim() : text.split(/```json/i)[0].trim());
    narrative = await deAIPolishProse(ai, model, narrative, {
      contextSummary: `日常活动：${activity}${targetCharacter ? `（对象：${targetCharacter}）` : ''}，保留末尾数值变动提示`,
      eraTone: gameState.Novel_Info ? `贴合《${gameState.Novel_Info.name}》原著语境` : '自然真实的日常口语小说风',
      writingStyleInstruction: styleHint,
      dynamicGuidance: dailyDynamic.guidanceText,
      heartbeatMode,
      uncensoredMode,
      signal,
    });
    const jsonMatch = text.match(/```json\s*([\s\S]*?)\s*```/i);
    let updatedState: Partial<GameState> = {};
    if (jsonMatch?.[1]) {
      try {
        updatedState = parseJsonSafely(jsonMatch[1]);
        // Daily activity must never overwrite the full World_Events causal graph
        if ((updatedState as any)?.World_Events) {
          delete (updatedState as any).World_Events;
        }
      } catch {
        updatedState = {};
      }
    }

    const isLeaveActivity = /请假/.test(String(activity || '').trim());
    const curSleepHour = Math.max(0, Math.min(23, Number(gameState.Hour ?? 8)));
    const defaultSleepMin = curSleepHour >= 18 ? 472 : curSleepHour <= 4 ? 420 : curSleepHour <= 6 ? 275 : 135;
    const defaultMinutes = isLeaveActivity ? 5 : activity === '睡觉' ? defaultSleepMin : activity === '工作' ? 215 : activity === '约会' ? 112 : activity === '旅游' ? 265 : 38;
    const rawDailyElapsed = Number((updatedState as any).Minutes_Elapsed ?? (updatedState as any).Time_Spent);
    const resolvedDailyElapsed = isLeaveActivity
      ? (Number.isFinite(rawDailyElapsed) && rawDailyElapsed >= 1 ? Math.max(2, Math.min(8, Math.round(rawDailyElapsed))) : 5)
      : (Number.isFinite(rawDailyElapsed) && rawDailyElapsed >= 1 ? rawDailyElapsed : defaultMinutes);
    const sanitizedDailySaveData: any = {
      ...updatedState,
      Minutes_Elapsed: resolvedDailyElapsed,
      ...(isLeaveActivity ? { Target_Hour: undefined, Target_Minute: undefined, Hour: undefined, Minute: undefined } : {}),
    };
    if (activity === '睡觉') {
      // Prevent stale echoed pre-sleep Hour (e.g. Hour: 22 with Target_Day_Offset: 1 -> +24h jump!)
      if (sanitizedDailySaveData.Target_Hour === undefined && sanitizedDailySaveData.Hour === curSleepHour) {
        delete sanitizedDailySaveData.Hour;
        delete sanitizedDailySaveData.Minute;
      }
      if (curSleepHour < 18) {
        sanitizedDailySaveData.Target_Day_Offset = 0;
        sanitizedDailySaveData.Days_Elapsed = 0;
      }
    }
    const clock = resolveTurnClock({
      prevState: gameState,
      rawSaveData: sanitizedDailySaveData,
      narrative: isLeaveActivity ? '' : narrative,
      userInput: activity === '睡觉' ? (curSleepHour >= 18 ? '睡觉到天亮' : curSleepHour <= 4 ? '凌晨睡觉' : '午睡补觉') : activity,
      maxElapsedMinutes: isLeaveActivity ? 8 : undefined,
    });
    updatedState = {
      ...updatedState,
      Day: clock.Day,
      Year: clock.Year,
      Month: clock.Month,
      DayOfMonth: clock.DayOfMonth,
      Weekday: clock.Weekday,
      CalendarLabel: clock.CalendarLabel,
      Festival: clock.Festival,
      Calendar_Event: clock.Calendar_Event,
      Hour: clock.Hour,
      Minute: clock.Minute,
      Time: clock.Time,
      Time_Spent: clock.Time_Spent_Label,
      Minutes_Elapsed: clock.Time_Spent,
    };

    updatedState = applyDailyActivitySideEffects(gameState, activity, narrative, updatedState);
    if (!updatedState.Price_Table?.length) {
      updatedState.Price_Table = dailyPriceTable;
    }

    return { narrative, updatedState };
  }, maxRetries, signal);
  }, signal);
}

function extractLatestNarrativeTail(history: string, maxChars: number = 950): string {
  if (!history) return '';
  const match = history.match(/\[紧邻上一幕[^\]]*\]([\s\S]*?)(?=\n*\[上一幕之后进行的短交互记录\]|$)/);
  const target = match ? match[1].trim() : history.trim();
  return target.length > maxChars ? target.slice(-maxChars) : target;
}

async function prepareHistoryContextForPrompt(history: string, model: string = FALLBACK_TEXT_MODEL, signal?: AbortSignal): Promise<string> {
  if (!history) return '';

  // Tier 1 Hierarchical Working Memory: preserve recent 4-5 turns verbatim without smashing them into one-pot summary!
  const tier1Idx = history.search(/(?:\[|【)Tier\s*1\s*·\s*近期工作记忆/);
  if (tier1Idx !== -1) {
    const preTier1 = history.slice(0, tier1Idx).trim();
    const tier1Block = history.slice(tier1Idx).trim();

    let preservedPre = preTier1;
    if (preTier1.length > 3600) {
      preservedPre = `[更早历史压缩要点（保留关键人名、死伤、秘密与约定）]\n${await summarizeHistory(preTier1, model, signal)}`;
    }

    // Keep Tier 1 (last 4-5 turns verbatim + latest scene anchor + short interactions) intact up to ~7800 chars
    let preservedTier1 = tier1Block;
    if (tier1Block.length > 7800) {
      const latestIdx = tier1Block.indexOf('[紧邻上一幕');
      if (latestIdx > 0) {
        const earlierTier1 = tier1Block.slice(0, latestIdx).trim();
        const latestPart = tier1Block.slice(latestIdx).trim();
        const budgetForEarlier = Math.max(2200, 7800 - Math.min(3800, latestPart.length));
        const keptEarlier = earlierTier1.length > budgetForEarlier
          ? earlierTier1.slice(-budgetForEarlier)
          : earlierTier1;
        preservedTier1 = `${keptEarlier}\n\n${latestPart.length > 4000 ? latestPart.slice(-4000) : latestPart}`;
      } else {
        preservedTier1 = tier1Block.slice(-7800);
      }
    }

    return [preservedPre, preservedTier1].filter(Boolean).join('\n\n');
  }

  const splitIdx = history.indexOf('[紧邻上一幕');
  if (splitIdx === -1) {
    // Fallback if caller did not tag [紧邻上一幕]: ALWAYS keep last 3200 chars verbatim, only summarize prefix if huge
    if (history.length <= 4800) return history;
    const olderPart = history.slice(0, history.length - 3200);
    const verbatimTail = history.slice(-3200);
    const summarizedPrefix = await summarizeHistory(olderPart, model, signal);
    return `[更早剧情实录摘要（防吃书关键事实）]\n${summarizedPrefix}\n\n[紧邻上一幕结尾原文（严禁忽略！）]\n${verbatimTail}`;
  }

  const olderPart = history.slice(0, splitIdx).trim();
  const recentBlock = history.slice(splitIdx).trim();

  let compressedOlder = olderPart;
  if (olderPart.length > 4600) {
    compressedOlder = `[较早历史实录要点（保留全部关键人名、死伤、秘密与约定）]\n${await summarizeHistory(olderPart, model, signal)}`;
  }

  // Strictly preserve [紧邻上一幕] ending verbatim (never let summarizeHistory overwrite it!)
  const interactionSplitIdx = recentBlock.indexOf('[上一幕之后进行的短交互记录]');
  const latestSceneRaw = interactionSplitIdx >= 0 ? recentBlock.slice(0, interactionSplitIdx).trim() : recentBlock;
  const interactionTail = interactionSplitIdx >= 0 ? recentBlock.slice(interactionSplitIdx).trim() : '';

  let preservedLatestScene = latestSceneRaw;
  if (latestSceneRaw.length > 3400) {
    const firstNewline = latestSceneRaw.indexOf('\n');
    const header = firstNewline >= 0 ? latestSceneRaw.slice(0, firstNewline + 1) : '';
    const body = firstNewline >= 0 ? latestSceneRaw.slice(firstNewline + 1) : latestSceneRaw;
    preservedLatestScene = `${header}${body.slice(0, 380)}\n...（中间段略，以下为紧邻结尾原文，必须严密接续）...\n${body.slice(-2600)}`;
  }

  return [compressedOlder, preservedLatestScene, interactionTail].filter(Boolean).join('\n\n');
}

async function summarizeHistory(history: string, model: string = FALLBACK_TEXT_MODEL, signal?: AbortSignal): Promise<string> {
  if (!history || history.length < 2800) return history;
  try {
    return await runWithModelFallback(model, async (activeModel, maxRetries) => {
      return await fetchWithRetry(async () => {
        const ai = getAI();
        const response = await ai.models.generateContent({
          model: activeModel,
          contents: `请按时间顺序逐条提炼以下较早剧情历史中的硬核事实（严禁泛化抒情，必须保留：人名、马甲/别名揭示、生死重伤、契约/承诺、秘密揭露、重要物品得失、关键地点变更与关系推进）：\n\n${history.slice(0, 24000)}`,
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            maxOutputTokens: 2048,
          },
        });
        return response.text || history.slice(-2800);
      }, maxRetries, signal);
    }, signal);
  } catch (err: any) {
    if (signal?.aborted || err?.message === 'Aborted') throw err;
    console.warn("[SummarizeHistory] Summary failed, falling back to recent excerpt:", err?.message);
    return history.slice(-2800);
  }
}

async function searchNovelArcDetails(
  ai: GoogleGenAI,
  model: string,
  novelInfo: { name: string; chapter: string },
  currentPlot: string,
  nextTwoPlots: string[],
  userInput: string,
  signal?: AbortSignal
): Promise<string> {
  const prompt = `
请通过 Google Search 联网查询小说《${novelInfo.name}》（当前大致进度：${novelInfo.chapter}）中与以下主线剧情节点对应的具体原著情节、出场人物、说话口吻与前后衔接细节：
- 当前主线节点：${currentPlot || '未知'}
- 后续两条节点：${nextTwoPlots.filter(Boolean).join(' -> ') || '无'}
- 玩家当前动作：${userInput}

请简明扼要（400字以内）整理这些剧情点之间原著到底发生了什么具体事件、有哪些具体互动、人物说话方式与场景细节，供后续衔接与生成 200 字剧情过渡使用，严禁照抄无关章节。
`;
  const trySearch = async (targetModel: string) => {
    return fetchWithRetry(async () => {
      const resp = await ai.models.generateContent({
        model: targetModel,
        contents: prompt,
        config: {
          thinkingConfig: { thinkingLevel: resolveThinkingLevel(targetModel, ThinkingLevel.LOW) },
          maxOutputTokens: 4096,
          tools: [{ googleSearch: {} }],
        },
      });
      return (resp.text || '').trim();
    }, 2, signal);
  };

  try {
    return await trySearch(model);
  } catch (err: any) {
    if (signal?.aborted || err?.message === 'Aborted') throw err;
    if (isTransientOverloadOrQuotaError(err) && model !== FALLBACK_TEXT_MODEL) {
      try {
        return await trySearch(FALLBACK_TEXT_MODEL);
      } catch {
        return '';
      }
    }
    return '';
  }
}

const KEYWORD_RESPONSES: Record<string, string> = {
  "状态": "系统提示：你当前的状态良好。体力充足，精神饱满。",
  "背包": "系统提示：你的背包里有一些基础物品，包括智能手机和一些干粮。",
  "任务": "系统提示：你当前的主线任务是探索星斗大森林，寻找合适的第一魂环。",
  "帮助": "系统提示：你可以通过输入文字与角色互动，或者选择下方的行动选项来推进剧情。在剧情模式下，角色会根据其预设轨迹行动。",
};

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

  return runWithModelFallback(preferredModel, async (model, maxRetries) => {
    return fetchWithRetry(async () => {
      const ai = getAI();
      const pipeline = new MainDialoguePipeline();
      const turnId = apiUsageTracker.startTurn(model);
      try {

      // =========================================================================
      // Stage 0 & 1: Initialize Temp Data Zone + Independent Random Weather System (Zero API)
      // =========================================================================
      const tz = pipeline.initialize(currentState, userInput, recentInteractions, {
        heartbeatMode,
        longTextMode,
        uncensoredMode,
        plotMode,
        writingStyle: writingStylePrompt?.writingStyle,
        customWritingStyle: writingStylePrompt?.customWritingStyle,
      });

      const stateForAI = stripStateForAI(tz.fixedState);
      const optimizedHistory = await prepareHistoryContextForPrompt(recentInteractions || '', model, signal);
      const previousSceneExactTail = extractLatestNarrativeTail(recentInteractions || '', 950);
      const currentCal = resolveStateCalendar(tz.fixedState);
    const isEventEngine = tz.narrativeMode === 'event';
    const effectivePlotMode = isEventEngine ? false : plotMode;
    const mainPlots = !isEventEngine && Array.isArray(tz.fixedState.Main_Plot) ? tz.fixedState.Main_Plot : [];
    const currentPlotIdx = !isEventEngine ? Math.max(0, Number(tz.fixedState.Current_Plot_Index) || 0) : 0;
    const currentPlotText = !isEventEngine ? (mainPlots[currentPlotIdx] || '') : '';
    const nextTwoPlots = !isEventEngine ? mainPlots.slice(currentPlotIdx + 1, currentPlotIdx + 3) : [];
    const existingTransition200 = !isEventEngine ? (tz.fixedState.Plot_Transition_200 || tz.fixedState.Plot_Transition_Detail || '') : '';
    const turnsOnCurrentNode = !isEventEngine ? (Number(tz.fixedState.Plot_Flags?.Plot_Turns_On_Node) || 0) : 0;
    const outlineSlice = !isEventEngine && effectivePlotMode && tz.fixedState.Plot_Outline
      ? extractRelevantPlotOutlineSlice(tz.fixedState.Plot_Outline, currentPlotIdx, Math.max(1, mainPlots.length), 4200)
      : '';
    const eventContextBlock = isEventEngine
      ? formatEventContextForAI(tz.eventEvaluation, tz.fixedState, 3200)
      : '';

    // Optional Novel Mode Google Search for canon plot/event details
    if (tz.fixedState.Novel_Info) {
      if (isEventEngine && (tz.eventEvaluation.triggeredEvents.length > 0 || tz.eventEvaluation.foreshadowedEvents.length > 0)) {
        const primaryEv = tz.eventEvaluation.triggeredEvents[0] || tz.eventEvaluation.foreshadowedEvents[0];
        const nextEvTitles = tz.eventEvaluation.foreshadowedEvents.slice(0, 2).map(e => `${e.title}：${e.summary.slice(0, 50)}`);
        const arcDetails = await searchNovelArcDetails(
          ai,
          model,
          tz.fixedState.Novel_Info,
          `${primaryEv.title}：${primaryEv.summary}`,
          nextEvTitles,
          userInput,
          signal
        );
        if (arcDetails) pipeline.setNovelPlotDetails(arcDetails);
      } else if (effectivePlotMode && mainPlots.length > 0) {
        const arcDetails = await searchNovelArcDetails(
          ai,
          model,
          tz.fixedState.Novel_Info,
          currentPlotText,
          nextTwoPlots,
          userInput,
          signal
        );
        if (arcDetails) pipeline.setNovelPlotDetails(arcDetails);
      }
    }

    // =========================================================================
    // Stage 2, 3, 4 (Call A): Refine Recent Dialogue -> 200-char Framework -> Character Online/Offline & Vetted Secondary Chars
    // =========================================================================
    const activeModeLabels = [
      heartbeatMode ? '心动模式(增强细腻感官张力与动作互动)' : '',
      longTextMode ? '长文模式(正文必须超过3000汉字)' : '',
      uncensoredMode ? '无删减模式(允许露骨成人互动)' : '',
      isEventEngine ? (tz.eventImmersive ? '事件触发引擎(完全沉浸式)' : '事件触发引擎(情报辅助)') : '',
      effectivePlotMode ? `剧情模式(Lv.${tz.modes.plotSpeed})` : '',
      tz.modes.realityMode ? '现实模式(严格按好感/调教阈值与战力常理判定)' : '',
    ].filter(Boolean);

    const canonBlock = buildImmutableCanonBlock(tz.fixedState);

    const frameworkSchemaProperties: Record<string, any> = {
      refinedContext: { type: Type.STRING },
      framework200: { type: Type.STRING },
      femaleStatuses: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            Name: { type: Type.STRING },
            Status: { type: Type.STRING }
          },
          required: ["Name", "Status"]
        }
      },
      secondaryStatuses: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            Name: { type: Type.STRING },
            Status: { type: Type.STRING }
          },
          required: ["Name", "Status"]
        }
      },
      aliasMerges: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            existingName: { type: Type.STRING },
            role: { type: Type.STRING },
            canonicalName: { type: Type.STRING },
            newAlias: { type: Type.STRING },
            updatedIdentity: { type: Type.STRING }
          },
          required: ["existingName", "role"]
        }
      },
      newRomanceableFemales: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            Name: { type: Type.STRING },
            Age: { type: Type.INTEGER },
            Birth_Month: { type: Type.INTEGER },
            Birth_Day: { type: Type.INTEGER },
            Birthday: { type: Type.STRING },
            Identity: { type: Type.STRING },
            Aliases: { type: Type.ARRAY, items: { type: Type.STRING } },
            Relationship: { type: Type.STRING },
            Personality: { type: Type.STRING },
            Bio: { type: Type.STRING },
            Appearance: { type: Type.STRING },
            Outfit: { type: Type.STRING },
            Core_Motivation: { type: Type.STRING },
            Core_Secret: { type: Type.STRING },
            Active_Agenda: { type: Type.STRING }
          },
          required: ["Name", "Age", "Identity", "Bio", "Personality", "Relationship", "Appearance", "Outfit"]
        }
      },
      newSecondaryCharacters: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            Name: { type: Type.STRING },
            Bio: { type: Type.STRING },
            Identity: { type: Type.STRING },
            Aliases: { type: Type.ARRAY, items: { type: Type.STRING } }
          },
          required: ["Name", "Bio"]
        }
      },
      deathEvents: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            Name: { type: Type.STRING },
            Role: { type: Type.STRING },
            Dead: { type: Type.BOOLEAN },
            Reason: { type: Type.STRING }
          },
          required: ["Name", "Dead", "Reason"]
        }
      },
      revivalCandidates: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            Name: { type: Type.STRING },
            Role: { type: Type.STRING },
            MethodAndCost: { type: Type.STRING }
          },
          required: ["Name", "MethodAndCost"]
        }
      },
      newFactEntries: {
        type: Type.ARRAY,
        items: { type: Type.STRING }
      },
      locationMovement: {
        type: Type.OBJECT,
        properties: {
          movedToLocation: { type: Type.STRING },
          travelMode: { type: Type.STRING },
          estimatedTravelMinutes: { type: Type.INTEGER }
        }
      },
      newLocations: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            name: { type: Type.STRING },
            aliases: { type: Type.ARRAY, items: { type: Type.STRING } },
            city: { type: Type.STRING },
            region: { type: Type.STRING },
            zoneName: { type: Type.STRING },
            category: { type: Type.STRING },
            description: { type: Type.STRING },
            relativeRef: { type: Type.STRING },
            floorLabel: { type: Type.STRING },
            isOwnedBase: { type: Type.BOOLEAN },
            coordsHint: {
              type: Type.OBJECT,
              properties: {
                x: { type: Type.NUMBER },
                y: { type: Type.NUMBER },
                z: { type: Type.NUMBER }
              }
            }
          },
          required: ["name"]
        }
      },
      scheduleUpdates: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            action: { type: Type.STRING },
            targetIdOrTitle: { type: Type.STRING },
            newTitle: { type: Type.STRING },
            newCategory: { type: Type.STRING },
            sourceGroup: { type: Type.STRING },
            sourceLabel: { type: Type.STRING },
            daysOfWeek: { type: Type.ARRAY, items: { type: Type.INTEGER } },
            startHour: { type: Type.INTEGER },
            startMinute: { type: Type.INTEGER },
            endHour: { type: Type.INTEGER },
            endMinute: { type: Type.INTEGER },
            location: { type: Type.STRING },
            mandatory: { type: Type.BOOLEAN },
            description: { type: Type.STRING },
            reason: { type: Type.STRING }
          },
          required: ["action"]
        }
      },
      newContactsAdded: {
        type: Type.ARRAY,
        items: { type: Type.STRING }
      },
      newAnnualFestivals: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            name: { type: Type.STRING },
            month: { type: Type.INTEGER },
            day: { type: Type.INTEGER },
            description: { type: Type.STRING },
            isHoliday: { type: Type.BOOLEAN }
          },
          required: ["name", "month", "day"]
        }
      },
      appointmentMutations: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            action: { type: Type.STRING },
            agreed: { type: Type.BOOLEAN },
            eventId: { type: Type.STRING },
            partnerName: { type: Type.STRING },
            title: { type: Type.STRING },
            dayText: { type: Type.STRING },
            timeText: { type: Type.STRING },
            location: { type: Type.STRING },
            reason: { type: Type.STRING },
            purpose: { type: Type.STRING }
          },
          required: ["action"]
        }
      },
      newFactLocks: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            category: { type: Type.STRING },
            subject: { type: Type.STRING },
            status: { type: Type.STRING },
            stageRank: { type: Type.INTEGER },
            forbidRegressionHint: { type: Type.STRING }
          },
          required: ["category", "subject", "status"]
        }
      },
      secretReveals: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            characterName: { type: Type.STRING },
            evidence: { type: Type.STRING }
          },
          required: ["characterName"]
        }
      },
      agendaUpdates: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            characterName: { type: Type.STRING },
            newStage: { type: Type.STRING }
          },
          required: ["characterName", "newStage"]
        }
      }
    };

    const frameworkRequired = [
      "refinedContext",
      "framework200",
      "femaleStatuses",
      "secondaryStatuses",
      "aliasMerges",
      "newRomanceableFemales",
      "newSecondaryCharacters",
      "deathEvents",
      "revivalCandidates",
      "newFactEntries",
      "newLocations"
    ];

    if (isEventEngine) {
      frameworkSchemaProperties.completedEventIds = { type: Type.ARRAY, items: { type: Type.STRING } };
      frameworkSchemaProperties.completedEventSummaries = {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: { id: { type: Type.STRING }, summary: { type: Type.STRING } },
          required: ["id"]
        }
      };
      frameworkSchemaProperties.completedEventResolutions = {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            id: { type: Type.STRING },
            outcome: { type: Type.STRING },
            summary: { type: Type.STRING }
          },
          required: ["id", "outcome"]
        }
      };
      frameworkSchemaProperties.bypassedEvents = {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            id: { type: Type.STRING },
            reason: { type: Type.STRING },
            summary: { type: Type.STRING }
          },
          required: ["id", "reason"]
        }
      };
      frameworkSchemaProperties.abolishedEvents = {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: { id: { type: Type.STRING }, reason: { type: Type.STRING } },
          required: ["id", "reason"]
        }
      };
      frameworkSchemaProperties.grantedFlags = { type: Type.ARRAY, items: { type: Type.STRING } };
      frameworkSchemaProperties.updatedEvents = {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            id: { type: Type.STRING },
            status: { type: Type.STRING },
            summary: { type: Type.STRING },
            purpose: { type: Type.STRING },
            hiddenAgenda: { type: Type.STRING },
            location: { type: Type.STRING },
            timeWindowText: { type: Type.STRING },
            attendees: { type: Type.ARRAY, items: { type: Type.STRING } },
            potentialIncidents: { type: Type.ARRAY, items: { type: Type.STRING } },
            progressNote: { type: Type.STRING },
            progressPercent: { type: Type.INTEGER },
            dueHour: { type: Type.INTEGER },
            dueMinute: { type: Type.INTEGER },
            startHour: { type: Type.INTEGER },
            startMinute: { type: Type.INTEGER },
            endHour: { type: Type.INTEGER },
            endMinute: { type: Type.INTEGER },
            minDay: { type: Type.INTEGER },
            maxDay: { type: Type.INTEGER },
            continuous: { type: Type.BOOLEAN },
            outcomes: {
              type: Type.OBJECT,
              properties: {
                onSuccess: WORLD_EVENT_OUTCOME_DETAIL_SCHEMA,
                onFailure: WORLD_EVENT_OUTCOME_DETAIL_SCHEMA,
                onTimeout: WORLD_EVENT_OUTCOME_DETAIL_SCHEMA,
              },
            },
          },
          required: ["id"],
        },
      };
      frameworkSchemaProperties.newDynamicEvents = {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING },
            category: { type: Type.STRING },
            scale: { type: Type.STRING },
            eventArchetype: { type: Type.STRING },
            parentEventId: { type: Type.STRING },
            attachedCharacter: { type: Type.STRING },
            hiddenUntilReady: { type: Type.BOOLEAN },
            requiresProtagonistAction: { type: Type.BOOLEAN },
            triggerProbability: { type: Type.NUMBER },
            status: { type: Type.STRING },
            handlerName: { type: Type.STRING },
            summary: { type: Type.STRING },
            foreshadowHint: { type: Type.STRING },
            location: { type: Type.STRING },
            timeWindowText: { type: Type.STRING },
            attendees: { type: Type.ARRAY, items: { type: Type.STRING } },
            purpose: { type: Type.STRING },
            hiddenAgenda: { type: Type.STRING },
            potentialIncidents: { type: Type.ARRAY, items: { type: Type.STRING } },
            progressNote: { type: Type.STRING },
            progressPercent: { type: Type.INTEGER },
            priority: { type: Type.INTEGER },
            mutexGroup: { type: Type.STRING },
            involvedCharacters: { type: Type.ARRAY, items: { type: Type.STRING } },
            onCompleteFlags: { type: Type.ARRAY, items: { type: Type.STRING } },
            minDay: { type: Type.INTEGER },
            maxDay: { type: Type.INTEGER },
            dueHour: { type: Type.INTEGER },
            dueMinute: { type: Type.INTEGER },
            startHour: { type: Type.INTEGER },
            startMinute: { type: Type.INTEGER },
            endHour: { type: Type.INTEGER },
            endMinute: { type: Type.INTEGER },
            continuous: { type: Type.BOOLEAN },
            dueTimePeriod: { type: Type.STRING },
            requiredLocationKeywords: { type: Type.ARRAY, items: { type: Type.STRING } },
            requiredFlags: { type: Type.ARRAY, items: { type: Type.STRING } },
            requiredItems: { type: Type.ARRAY, items: { type: Type.STRING } },
            minCharm: { type: Type.INTEGER },
            minIntelligence: { type: Type.INTEGER },
            minStamina: { type: Type.INTEGER },
            minStatus: { type: Type.INTEGER },
            minIntelTimesStatus: { type: Type.NUMBER },
            maxAffection: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: { name: { type: Type.STRING }, value: { type: Type.NUMBER } },
                required: ["name", "value"],
              },
            },
            terminateOnFlags: { type: Type.ARRAY, items: { type: Type.STRING } },
            choices: { type: Type.ARRAY, items: WORLD_EVENT_CHOICE_SCHEMA },
            outcomes: {
              type: Type.OBJECT,
              properties: {
                onSuccess: WORLD_EVENT_OUTCOME_DETAIL_SCHEMA,
                onFailure: WORLD_EVENT_OUTCOME_DETAIL_SCHEMA,
                onTimeout: WORLD_EVENT_OUTCOME_DETAIL_SCHEMA,
              },
            },
          },
          required: ["title", "category", "summary"],
        },
      };
      frameworkSchemaProperties.selectedEventChoices = {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            eventId: { type: Type.STRING },
            choiceId: { type: Type.STRING },
          },
          required: ["eventId", "choiceId"],
        },
      };
      frameworkRequired.push("completedEventIds", "abolishedEvents", "updatedEvents", "grantedFlags", "newDynamicEvents");
    }

    const frameworkSchema = {
      type: Type.OBJECT,
      properties: frameworkSchemaProperties,
      required: frameworkRequired
    };

    const activePreChars = (tz.fixedState.Characters || []).filter(
      (c) => !isCharacterDead(c) && !/^(?:offline|离线)$/i.test(String(c.Status || '').trim())
    );
    const prepDynamicSummary = buildCharacterDynamicGuidance(
      tz.fixedState,
      activePreChars.length > 0 ? activePreChars : (tz.fixedState.Characters || []).filter((c) => !isCharacterDead(c)),
      userInput
    );
    const abilityChecks = evaluateCharmAndIntelligenceChecks(tz.fixedState, userInput);
    const powerChecks = evaluatePowerAndSkillChecks(tz.fixedState, userInput);

    const prepPriceTable = (Array.isArray(tz.fixedState.Price_Table) && tz.fixedState.Price_Table.length > 0)
      ? tz.fixedState.Price_Table
      : buildDefaultPriceTable(tz.fixedState.World_Lore || tz.fixedState.Template_Name || '');
    const prepPriceDigest = prepPriceTable.slice(0, 12).map((p) => `${p.item}≈${p.price}${p.unit ? p.unit : ''}`).join('；');
    const prepProtCharm = tz.fixedState.Protagonist?.Charm ?? tz.fixedState.Player_Stats?.Charm ?? 50;
    const prepProtIntel = tz.fixedState.Protagonist?.Intelligence ?? tz.fixedState.Player_Stats?.Intelligence ?? 50;
    const prepProtStamina = tz.fixedState.Protagonist?.Stamina ?? tz.fixedState.Player_Stats?.Stamina ?? 90;
    const prepProtStatus = tz.fixedState.Protagonist?.StatusScore ?? tz.fixedState.Player_Stats?.Status ?? 85;
    const prepProtStatusLabel = tz.fixedState.Protagonist?.StatusLabel || '精力平稳';
    const prepInvDigest = (tz.fixedState.Inventory || [])
      .slice(-28)
      .map((it) => {
        const n = getInventoryItemName(it);
        const isTxt = typeof it !== 'string' && Boolean(it.IsTxtFile);
        const id = typeof it !== 'string' && it.Identifier ? `(${it.Identifier})` : '';
        return `${isSpecialInventoryItem(it) ? '[特殊]' : ''}${isTxt ? '[TXT]' : ''}${n}${id}`;
      })
      .join('、') || '（空）';
    const unownedAlertBlock = tz.unownedItemWarnings.length > 0
      ? `\n【⚠️ 背包防无中生有硬性拦截警报（CRITICAL）】\n玩家本轮输入试图直接使用但**真实背包中并不存在**的关键道具：\n${tz.unownedItemWarnings.map((w) => `- ${w.attemptedItem}：${w.reason}`).join('\n')}\n→ 你必须在 \`framework200\` 中规划为主角伸手去拿/刷卡/举证时发现**身上根本没有该道具而尴尬受阻或触发警报/另寻他法**，绝对禁止让主角无中生有直接刷卡开门或掏出不存在的证据！`
      : '';

    const prepPrompt = `
你正在执行【主界面对话后台生成流水线 Step 2 - Step 4】（严禁输出正文，只输出 JSON 结构化策划数据）。
${SCENE_COHERENCE_AND_CUSTOM_INPUT_RULES}
${NAMING_CRAFT_RULES}

【当前固定环境与真实公历时钟】
- 当前日历与时刻：第 ${tz.fixedState.Day} 天（${currentCal.CalendarLabel}${currentCal.Festival ? ` · ${currentCal.Festival}` : ''}｜${currentCal.Calendar_Event}） ${formatClockString(tz.fixedState.Hour ?? 8, tz.fixedState.Minute ?? 0)}
- 独立天气系统结果：当前天气为「${tz.weatherResult.weather}」（${tz.weatherResult.changed ? '因距离上次变化已超过较长时间，天气刚随机切换为新状态' : '天气保持当前状态'}）
- 上轮结尾物理地点：${tz.fixedState.Location || '未知'}（坐标 ${formatCoords3D(tz.fixedState.Current_Coords)}）
${summarizeSpatialContextForAI(tz.fixedState, 22, 8)}
${summarizeWeeklyScheduleAndContactsForAI(tz.fixedState)}
- 主角：${tz.fixedState.Protagonist?.Name || '主角'}（年龄：${tz.fixedState.Protagonist?.Age || 18}岁，魅力：${prepProtCharm}，智力：${prepProtIntel}，精力：${prepProtStamina}/100，状态：${prepProtStatus}/100[${prepProtStatusLabel}]，金钱：¥${tz.fixedState.Money || 0}，${powerChecks.rating.systemName}：${tz.fixedState.Protagonist?.PowerSystem?.Rank || powerChecks.profile.defaultRank} / 基础战力 ${powerChecks.rating.baseCp} + 技能弥补 +${powerChecks.rating.skillCompensation} = 综合实战战力 ${powerChecks.rating.effectiveCp}｜技能：${powerChecks.rating.topSkillsSummary}）
- 当前真实背包物品（未列出的关键道具/钥匙/门禁卡/证据一律视为未持有！）：${prepInvDigest}
- 世界观物价基准表：${prepPriceDigest}
- 玩家选定文风：${tz.modes.writingStyleInstruction}
${unownedAlertBlock}

${prepDynamicSummary.guidanceText ? `【本轮人物处境与关系分寸红线（策划框架必须严格遵守）】\n${prepDynamicSummary.guidanceText}\n` : ''}
${abilityChecks.guidanceText ? `${abilityChecks.guidanceText}\n` : ''}
${powerChecks.guidanceText ? `${powerChecks.guidanceText}\n` : ''}
${canonBlock ? `\n${canonBlock}\n` : ''}

【近期对话完整上下文】
${optimizedHistory || tz.fixedState.Recent_Event || '（故事刚刚开篇）'}

${previousSceneExactTail ? `【上一幕最末停驻画面（结尾原文一字一句锚点！严禁退回中段场景或忽略末尾移动！）】\n"""\n${previousSceneExactTail}\n"""\n` : ''}

【玩家本轮输入（若为合理日常/约会/行动指令，必须在 framework200 中直接作为核心事件执行，严禁被无关杂事带跑！）】
${userInput}

【叙事引擎与模式状态】
${activeModeLabels.length > 0 ? activeModeLabels.join(' | ') : '常规模式'}
${tz.modes.realityMode ? `\n【现实模式后台硬判定规则】\n${JSON.stringify(REALITY_MODE_RULES)}\n重要：若玩家输入明显违背常理（如主角以弱小战力强行击败高战力Boss，或对低好感角色做越界强迫举动），必须在 framework200 中修正为主角失败/被制止/遭反抗受伤等符合常理的结果！` : ''}
${powerChecks.combatActive || powerChecks.trainingOrLearning || powerChecks.manualOrElixir || powerChecks.hiddenMasterTrial ? `\n【武力值与技能索引触发】本轮涉及战斗/切磋/刺杀/历练/锻炼习技/秘籍试剂，必须在 framework200 中严格依据综合实战战力（含技能弥补）与智力门槛推进胜负、习得或技能升阶，严禁重复学习同类技能！` : ''}

${isEventEngine ? `【树网状因果事件引擎状态（EVENT TRIGGER MODE）】
${eventContextBlock}
${tz.novelPlotDetails ? `\n【联网检索到的原著关联事件细节】\n${tz.novelPlotDetails}\n` : ''}
事件触发、进行态持续维护与智能演进铁律（CRITICAL）：
1. **严格区分【世界/后台自主事件】与【主角正面交互事件】（防擅自自动完成铁律！）**：
   - 凡标记为【世界/后台自主发生】的事件（如公司药物开发进度达标、魔王军团入侵、外部势力突然发难等无需主角亲自触发即可发生的事件），满足条件进入本轮已触发列表后，应在 framework200 中按【序号#1→#2→#3】自然播报/融入场景，并在完结时填入 \`completedEventIds\`。
   - 凡标记为【主角正面交互事件】或位于【条件已就绪、但须主角在主界面正面对话触发的事件】中的事件（例如：赢得实验室授权、向角色告白/确认关系、签约合作、摊牌对质、潜入取证、攻略臣服等），**绝不可仅因为好感度/智力/物品/日期达标就自动填入 \`completedEventIds\`！** 只有当本轮玩家在主界面明确进行了对应的正面行动与对话、且你在 framework200 中规划**实打实演完了它的核心结果**时，才可写入 \`completedEventIds\`（部分成功/失败在 \`completedEventResolutions\` 填 \`"partial"\`/\`"failure"\`）；若只是刚开头铺垫、或玩家本轮根本在做别的事，**严禁结案**，应保持待触发或通过 \`updatedEvents\` 维持 \`status: "in_progress"\`！
   - 若已触发事件包含 \`choices\` 多分支选项，而玩家本轮行动明确对应某分支（如“答应/拒绝/隐藏/交出”），请在 \`selectedEventChoices\` 输出 \`{ eventId, choiceId }\`！若某事件属于**非临时长期推进事件**（如长期研发、多日感情线培育、课程考勤日常），未完结时不要轻易结案，而应通过 \`updatedEvents\` 将 \`status\` 维持为 \`"in_progress"\` 并更新 \`progressPercent\` / \`progressNote\`！
2. **事件智能演进、等效替代路径与按实情改写描述 (\`updatedEvents\` / \`completedEventResolutions\` / \`bypassedEvents\`)**：
   - **硬条件不可跳过，软路径允许等效替代**：好感度/调教度数值、群体人数门槛、关键物品、人物生死、定时大会时间窗属于硬门槛，绝不可绕过；但对于静态机缘/探索/结识类事件（如未走原著“坠崖”却已结识目标人物并主动抵达无量玉璧），系统已在上方放行并标注 \`⚡等效替代触发\`。
   - **触发/完结后必须按实际发生经过改写事件描述**：凡事件在本轮通过等效替代路径触发，或实际发生的地点、同行人物、经过与原模板 \`summary\` 存在出入时，**严禁生搬硬套原模板未发生的桥段**！你必须在完结时于 \`completedEventResolutions[].summary\`（或进行中时于 \`updatedEvents[].summary\`）**用本轮真实发生的经过改写该事件的 \`summary\`**，确保后续记忆账本严格忠于真实剧情。
   - **过渡前置自动平账 (\`bypassedEvents\`)**：若主角通过替代路径已经实质跳过了某个旧的过渡前置事件（如未经历坠崖却已到达无量玉璧探索玉像），可将该过渡前置填入 \`bypassedEvents\`（写明 \`reason\` 与改写后的 \`summary\`），由系统标为“变体绕行平账”，既防止后续链条卡死，又避免吃书；终局/硬门槛事件严禁填入 \`bypassedEvents\`。
   - **人物好感驱动未废除事件演进**：特别注意上方未废除的【Foreshadowed】或【进行中】未来事件（如未来晚宴、合作、约会），当某事件关联角色的好感度/关系已显著提升或剧情局势变化（如收到 \`[事件智能演化提醒]\`），**必须立刻通过 \`updatedEvents\` 改写该未废除事件的 \`purpose\`（目的）、\`hiddenAgenda\`、\`summary\` 与 \`outcomes\`**，确保逻辑随玩家成长动态演进，绝不死板按初期低好感脚本演戏！
   - 若正在进行中的日常或研发事件因对话调整了安排（如请假批准、约会改期改时间段），同样通过 \`updatedEvents\` 动态修改其 \`timeWindowText\` / \`startHour:startMinute\` / \`dueHour:dueMinute\` / \`progressNote\`。
3. **精准时间与对话定约导入 (\`newDynamicEvents\`)**：
   - 凡是在对话里新定下的具体邀约/晚宴/项目/约会/地点偶遇线索/角色专属转折事件，**必须填入 \`newDynamicEvents\`**！务必填写精确 \`scale\`（\`'large'|'medium'|'small'\`）、\`eventArchetype\`（\`'appointment'|'probabilistic_encounter'|'character_personal_arc'|...\`）、\`minDay\`/\`maxDay\`、\`startHour\`/\`startMinute\`、\`dueHour\`/\`dueMinute\`、\`timeWindowText\`、\`location\`（优先复用已有唯一地名！）、\`attendees\`、\`purpose\`、\`potentialIncidents\`、必要属性物品门槛（\`requiredItems\`/\`minCharm\`/\`minIntelligence\`/\`minIntelTimesStatus\`）与奖惩 \`outcomes\`（含 \`charmDelta\`/\`intelligenceDelta\`/\`staminaDelta\`/\`statusDelta\`/\`addItems\`）；若为 \`scale: 'large'\` 大事件，后续应自动衍生支线或设置 \`parentEventId\`；若为 \`probabilistic_encounter\` 地点偶遇，务必填清 \`requiredLocationKeywords\`、时间段与 \`triggerProbability\`；若为 \`character_personal_arc\` 隐藏角色事件，填 \`attachedCharacter\` 与 \`hiddenUntilReady: true\`；
   - **星期换算与防隐藏铁律**：对照当前公历「${currentCal.CalendarLabel}（第${tz.fixedState.Day}天）」准确计算 \`minDay\`/\`maxDay\`（例如今天周一而约在星期三，则 \`minDay = maxDay = ${(tz.fixedState.Day || 1) + 2}\`，严禁误填今天导致当轮超时作废！）；“两点半/三点”等白昼社交邀约须转为 24 小时制 \`14:30 / 15:00\`；所有对话明确约定的 \`appointment\` 一律设 \`hiddenUntilReady: false\` 与 \`status: "foreshadowed"\`！
   - 长期持续推进项目（如研发、恋爱攻坚）设 \`status: "in_progress"\`, \`continuous: true\`, \`progressPercent\`；
   - 无新事件则 \`newDynamicEvents\` 返回 \`[]\`！
4. **废除、请假与旗标 (\`abolishedEvents\`, \`grantedFlags\`)**：
   - 若玩家已向老师/学校/家长合理**请假获批（病假/事假）**，在 \`grantedFlags\` 填入 \`"Excused_Day_${tz.fixedState.Day || 1}"\`（并将当日旷课事件如已触发改为合法免除，不要惩罚！）；
   - 若玩家彻底破坏或取消了某个尚未完成的事件，填入 \`abolishedEvents\`；调和互斥冲突可授予对应旗标。` : ''}

${!isEventEngine && effectivePlotMode ? `【剧情模式追踪信息】
- 后台剧情推进速度：Lv.${tz.modes.plotSpeed}（Lv.1极慢约10轮推1节点；Lv.2较慢约6-8轮；Lv.3标准约3-5轮；Lv.4较快约2轮；Lv.5极快每轮推进1节点）
- 当前已连续停留在节点 #${currentPlotIdx + 1} 的轮数：${turnsOnCurrentNode}
- 当前主线剧情 (#${currentPlotIdx + 1})：${currentPlotText}
- 后续两条主线剧情：${nextTwoPlots.map((p, idx) => `#${currentPlotIdx + 2 + idx}: ${p}`).join('；') || '已近终局'}
- 当前剧情追踪 200 字过渡：${existingTransition200}
${outlineSlice ? `- 【万字主控剧情大纲（核心人物关系与当前阶段节奏蓝图，务必严格对照！）】：\n${outlineSlice}` : ''}
${tz.novelPlotDetails ? `- 【联网检索到的原著真实情节细节】：\n${tz.novelPlotDetails}` : ''}
- 剧情与节奏双重校验要求（CRITICAL）：
  1. 检查旧 200 字过渡与【剧情大纲】走向是否吻合；仅当玩家输入确实毁世闹剧或严重相悖时才拉回主线，若是合理的日常/约会/人际交互则与大纲并行不悖、直接推进；
  2. **人物关系与原著契合度**：人物立场、彼此称呼、敌友归属及未揭露秘密必须严格对照大纲人物关系网，绝不跑偏或乱改原著核心桥段；
  3. **叙事密疏节奏校准**：对照大纲中的【高密冲突段】与【日常缓冲段】提示及后台 PlotSpeed（Lv.${tz.modes.plotSpeed}）——该缓冲铺垫时稳住对话与细节不瞎逛也不急躁跳档；该高密爆发时直切矛盾事件链，绝不在原地打转注水！
  4. **绝不凭空瞬移或跳脱**：若上一轮在A地（如校园/路上），即使主线下一幕在B地，也必须在 framework200 里交代主角何时、如何从A地出发前去B地！` : ''}

【当前全部女性角色与次要角色档案状态（含年龄/生日/别名/身份/生死）】
- 可攻略女角色：${JSON.stringify((tz.fixedState.Characters || []).map(c => ({ Name: c.Name, Age: c.Age, Birthday: c.Birthday, Aliases: c.Aliases || [], Identity: c.Identity || '', Status: isCharacterDead(c) ? 'Dead' : c.Status, Death_Reason: c.Death_Reason, Relationship: c.Relationship, Affection: c.Affection, Corruption: c.Corruption, Current_Status: c.Current_Status })))}
- 已有次要角色：${JSON.stringify((tz.fixedState.SecondaryCharacters || []).map((s: any) => ({ Name: s.Name, Aliases: s.Aliases || [], Identity: s.Identity || '', Status: isCharacterDead(s) ? 'Dead' : s.Status, Death_Reason: s.Death_Reason, Bio: s.Bio })))}

任务要求：
1. **refinedContext**：用 100-140 字提炼近期对话要点，尤其写清**【上一轮正文最后几句话停在哪里、主角和谁在一起、手上正干什么、上一幕结尾是否已经离开了之前的房间】**，严禁停留在上一轮中段已结束的场景！
2. **framework200**：生成约 200 字的**事件驱动型**自然剧情大纲：
   - 严格紧接【上一幕最末停驻画面】、【防吃书硬核事实总账】与【玩家本轮输入】往下推！如果玩家写了合理自定义需求（如约某个女角色吃午饭、去某地、做某事），**核心事件必须直接实现玩家的意图**，严禁无视玩家指令或与过往已发生事实矛盾（吃书）！
   - 若事件需要时间跨度，明确写出具体时间节点与末尾最终停留地点，禁止在结尾硬塞突兀离开或跳切；
   - 禁止 AI 腔、禁止嘉豪霸总腔、禁止刻意调教/威压；严禁让主角把比自己小且无上下级头衔的女生喊作“xx姐”；
   - 若涉及已故（Dead）人物，严禁擅自写活或安排其现场交互（除非符合当前高魔世界观的正式复活仪式且写入 revivalCandidates）。
3. **aliasMerges（姓名+身份双重识别合并，严禁同一人拆分重复！）**：
   - 仔细核对上文与本轮即将登场人物：如果某个以称号、化名、职位、长辈称呼（如“神秘黑衣女子”“某部门主管”“那位师姐”）出现的人，其实就是【已有列表】中的某位角色，**绝对不要新建人物**！在 \`aliasMerges\` 中输出她的 \`existingName\`、\`role\`（'female' | 'secondary'）、\`newAlias\`、\`canonicalName\`（如揭示真名）或 \`updatedIdentity\`！
4. **femaleStatuses / secondaryStatuses**：判断本轮在场设 "Active"/"Busy"，不在场设 "Offline"；原本离线但本轮出现在剧情中的切为 "Active"；**已故(Dead)人物保持 "Dead" 绝不切为 Active/Offline**！
5. **newRomanceableFemales（主角零混入 + 职业年龄一致 + 重要性门槛！）**：
   - **绝对禁止**将主角「${tz.fixedState.Protagonist?.Name || '主角'}」（包括主角别名、化名、本人、男主/女主自己）加入此数组！
   - 只有满足**全部条件**的新女性才可加入此数组：① 确定不是主角本人，且未出现在已有女性档案中（按姓名+别名双重确认）；② 拥有真实姓名、鲜明人设与持续互动/可攻略戏份（非一次性服务员/女路人）；③ 若曾是次要角色但本轮正式升格为重点可攻略女主，放入此数组系统会自动从次要人物中移除以防重复！
   - 拟名必须严格符合当前世界观（见上方命名铁律），务必准确填写 \`Identity\`（身份职务）与贴合该身份的合理 \`Age\`（**严禁把教授/博导/院长/医生/高管/母亲等成年资深人物统一乱填成 18 岁或 20 岁**！如大学教授一般 32-55 岁，讲师/医生 25-35 岁）、\`Birth_Month\`/\`Birth_Day\`/\`Birthday\` 以及 30 字以上 \`Appearance\` 和 \`Outfit\`。没有合适重要新女角时返回 \`[]\`！
6. **newSecondaryCharacters（重要性门槛严格筛选！）**：
   - 只有具备姓名、清晰身份（\`Identity\`）与后续剧情作用的**非一次性关键配角**（师尊、反派头目、家主、同僚、重要知情人等）才加入，普通一次性的司机、服务员、路人甲严禁导入（返回 \`[]\`）！**严禁将主角「${tz.fixedState.Protagonist?.Name || '主角'}」或任何可攻略女性角色重复填入**！
7. **deathEvents / revivalCandidates / newFactEntries**：
   - 若本轮剧情策划有人明确死亡，写入 \`deathEvents\`；若有对已故角色的复活企图，写入 \`revivalCandidates\`；
   - \`newFactEntries\`：输出 1-3 条本轮将产生的客观不可逆转事实（如契约、誓言、揭穿身份、伤亡、关键道具转移），存入防吃书总账。
8. **locationMovement & newLocations（大世界城市距离 + 具体小区域 + 严防地点混淆与坐标重叠 + 过程道路过滤）**：
   - **三重防重与跨城防混淆铁律**：出发或前往已有地点时，必须结合上方地点清单中的**所属城市 + 规范名称 + 别名 + 说明**综合判断是否为同一物理场所（例如已有「婉悦画室」就绝不再建「画室」）；**但大世界中分属不同城市或不同势力的地点绝不可混淆或重叠**（例如「大理镇南王府」与「中原聚贤庄」相距上千公里，绝不可混为一谈或落在同一处）。确认是同一地点时，在 \`locationMovement.movedToLocation\` **必须一字不差使用库内已有规范地名**，严禁重复填入 \`newLocations\`！
   - **城市（\`city\`）与具体小区域（\`zoneName\`）**：新增永久场所时务必填写所属 \`city\`（如「大理城」「洛阳城」）与具体小区域 \`zoneName\`（如「大理镇南王府」「契丹皇宫」「姑苏燕子坞」），**严禁把宏观大地貌（如「契丹草原」「江南水乡」「中原大地」）当作 \`zoneName\`**！同城不同地标保持城内合理近距（≤12km），同府邸/院落内部房间（如「镇南王府·段誉卧房」）相距几十米；跨城/跨国必须给出符合现实尺度的 \`relativeRef\`（如「大理城东北约1,500公里」）或 \`coordsHint\`！
   - **唯一前缀命名 + 说明**：确为从未建档的新永久场所（或主角买下/占据的根据地），必须在 \`newLocations\` 登记并**强制加上能区分同类建筑的独特前缀**（归属人名/机构名/府邸名，如「镇南王府·藏书阁」「婉悦画室」「圣路易斯男生宿舍一号楼」），**严禁只写「咖啡厅」「画室」「宿舍」「房间」等光秃泛称**；同时填好简明 \`description\` 辅助判别和 \`aliases\`，买下据点设 \`isOwnedBase: true\`。
   - **就近原则（仅限同城同区）**：新增地点若明确位于当前场所隔壁/同院落/同街区，则遵循就近原则放在当前坐标附近（几十米~两百米内）；若明确位于外城/他国/远方山谷，绝不可盲目就近丢在当前坐标旁！
   - **过程性道路/车内不建永久地标**：像「雨中的街道」「回家的路上」「马路上」「车内」「走廊上」「官道途中」这类临时路过/行进中的场景，**绝对不要填入 \`newLocations\`**（仅具名标志性干道如「樱花大道」「朱雀大街」可建档）。
   - 若本轮主角发生了位置移动，在 \`locationMovement\` 填写 \`movedToLocation\`、\`travelMode\`（\`walk|run|bicycle|ebike|subway_bus|car_city|car_highway|horse_carriage|flying_sword|teleport|stationary\`）与符合真实距离速度的 \`estimatedTravelMinutes\`；没有新永久地点时 \`newLocations\` 返回 \`[]\`！
9. **scheduleUpdates / newContactsAdded / newAnnualFestivals（多来源周日程动态更新 + 联系方式交换 + 年度节日）**：
   - scheduleUpdates（支持多来源 \`sourceGroup: "school"|"club"|"work"|"faction"|"personal"\` 并存，互不覆盖）：
     - 请假：\`action="excuse"\`, \`targetIdOrTitle="全天"\`或具体课程名；
     - 换社团/换课/改时间：\`action="replace"\`, \`targetIdOrTitle="足球"\`, \`newTitle="社团活动：计算机社"\`, \`newCategory="club"\`；
     - 选课/新增势力每周集会/新固定日程：\`action="add"\`（如男主定下势力每周集会时填 \`newCategory="meeting", sourceGroup="faction", sourceLabel="势力集会"\`，选修课填 \`sourceGroup="school"\`）；
     - 退课/退社/取消某项日程：\`action="remove"\`, \`targetIdOrTitle="课程或活动名"\`；
     - 毕业/退学/辞职等按来源批量取消：\`action="clear_source"\`（例如毕业填 \`sourceGroup="school", reason="毕业"\` 只清空学校与校园社团日程，绝不误删 \`faction\` 势力集会或 \`work\` 公司日程；辞职填 \`sourceGroup="work", reason="离职"\`）；无变化返回空数组。
   - newContactsAdded：若本轮与尚无联系方式的角色明确交换微信/加好友/留电话号码，将角色姓名填入此数组；无则返回空数组。
   - newAnnualFestivals：若本轮剧情确立了以后每年固定举办的节日/校庆/纪念日，填入 { name, month, day, description, isHoliday }；无则返回空数组。
10. **appointmentMutations（邀约新建 / 改期 / 协商取消 — 严防重复、错移与幻觉）**：
   - 仅当本轮对话中主角与某角色**明确提出并双方达成一致**新的未来见面/对话/约会时间时（当天当前时间之后可约当天，无明确天数则就近顺延），才填入 \`{ action: "create", agreed: true, partnerName, title, dayText, timeText, location, purpose: "明确写出本次邀约的原因与目的（如：商量画展构图/聊家里近况）" }\`。
   - **三条铁律**：(1) **同一次邀约绝不同时在 \`newDynamicEvents\` 与 \`appointmentMutations\` 重复创建**，且已有同一天同对象同目的的约会时不再新建；(2) **严禁将过去已经发生/已结束/回忆提及的邀约平移到明天或下周**；(3) **严禁凭空编造本轮对话未曾提及的邀约**！
   - 若双方协商将已有约会推迟/提前/改期或更换地点（如把12点的约会推迟到1点），填入 \`{ action: "reschedule", agreed: true, eventId, partnerName, dayText, timeText, location, reason }\`。
   - 若主角因有事与对方商量好取消已有约会且对方同意，填入 \`{ action: "cancel", agreed: true, eventId, partnerName, reason }\`。无约定变动返回 \`[]\`。
11. **newFactLocks / secretReveals / agendaUpdates（不可逆世界事实锁 + 人物底层锚点/表层议程）**：
   - **绝对红线**：严格遵守上方【Tier 3 · 不可逆世界事实账本】与【人物底层锚点】！凡已锁定的控股权/派系倒台/深度关系阶段/已揭穿底牌，**绝不允许在 \`framework200\` 中倒退成“重新夺回已属于主角的股权”“把已深度托付/确立关系的角色重新写回初次猜忌博弈”**！
   - \`newFactLocks\`：若本轮将确立新的不可逆关键事实（如夺得公司控股权/架空派系/反派倒台入狱/正式确立情侣或主仆关系/彻底当面摊牌），输出 \`{ category: "ownership_control"|"faction_status"|"relationship_stage"|"truth_revealed"|"irreversible_state", subject, status, stageRank(1-5), forbidRegressionHint }\`；无则 \`[]\`。
   - \`secretReveals\`：仅当本轮主角**当面揭穿**某角色的既定底层底牌（Core_Secret）时填入 \`{ characterName, evidence }\`，严禁私自编造新底牌顶替已有底层锚点；无则 \`[]\`。
   - \`agendaUpdates\`：仅当某角色本轮经历了真实转折、表层策略阶段推进（如“暗中观察 -> 主动配合试探”）时，填入 \`{ characterName, newStage }\`（系统会自动追加到其演进轨迹，绝不擦除过往）；无则 \`[]\`。
`;

    const prepData = await runStepWithSchema(ai, model, prepPrompt, frameworkSchema, signal);
    pipeline.setFrameworkAndStatuses(prepData || {});
    const latestTz = pipeline.getTempZone();

    const onlineExistingFemales = (latestTz.fixedState.Characters || []).filter(c => {
      if (isCharacterDead(c)) return false;
      const st = latestTz.characterStatusUpdates[c.Name.trim()] || c.Status;
      return st !== 'Offline' && st !== 'Dead';
    });
    const hydratedNewFemales = pipeline.getHydratedNewFemales();
    const onlineFemales = [...onlineExistingFemales, ...hydratedNewFemales];
    const offlineFemales = (latestTz.fixedState.Characters || []).filter(c => {
      if (isCharacterDead(c)) return false;
      const st = latestTz.characterStatusUpdates[c.Name.trim()] || c.Status;
      return st === 'Offline';
    });
    const deadCharactersDigest = [
      ...(latestTz.fixedState.Characters || []).filter((c) => isCharacterDead(c)).map((c) => `${c.Name}(女角色/${c.Death_Reason || '已故'})`),
      ...(latestTz.fixedState.SecondaryCharacters || []).filter((s) => isCharacterDead(s)).map((s) => `${s.Name}(次要/${s.Death_Reason || '已故'})`),
    ];
    const onlineSecondary = (latestTz.fixedState.SecondaryCharacters || [])
      .filter((s: any) => resolveEntityIndex(hydratedNewFemales, s?.Name, s?.Aliases) < 0)
      .concat(latestTz.newSecondaryCharacters)
      .filter((s: any) => {
        if (isCharacterDead(s)) return false;
        const st = latestTz.secondaryStatusUpdates[String(s?.Name || '').trim()] || s?.Status;
        return st !== 'Offline' && st !== 'Dead';
      });

    const frameworkCliches = detectAICliches(latestTz.framework200);
    const dynamicSummary = buildCharacterDynamicGuidance(latestTz.fixedState, onlineFemales, userInput);
    const sparseProfileHints = buildSparseProfileEnrichmentPrompt(
      [
        ...onlineFemales.filter(f => f.Character_Origin !== 'initial'),
        ...offlineFemales.filter(
          f =>
            f.Character_Origin !== 'initial' &&
            ((f.Bio || '').length < 75 || inferRolePlausibleAge(f, latestTz.fixedState.Protagonist?.Age).adjusted)
        ),
      ],
      latestTz.fixedState.Protagonist?.Age
    );
    const wordBudget = computeAdaptiveWordBudget(
      userInput,
      isEventEngine ? 'event' : 'linear',
      latestTz.eventEvaluation?.triggeredEvents || [],
      longTextMode
    );

    // =========================================================================
    // Stage 5, 6, 7 (Call B): Full Narrative Expansion + Options + Complete State Delta
    // =========================================================================
    const expandPrompt = `
你正在执行【主界面对话生成流水线 Step 5 - Step 7】（根据临时数据区中的框架与在线人物档案，扩写完整正文、自然行动选项与增量存档 JSON）。

${ANTI_AI_STYLE_RULES}
${ROMANCE_AND_SENSUAL_CRAFT_RULES}
${ACTION_OPTION_RULES}
${SCENE_COHERENCE_AND_CUSTOM_INPUT_RULES}
${NAMING_CRAFT_RULES}
${latestTz.modes.writingStyleInstruction}
${dynamicSummary.guidanceText ? `\n【本轮在场人物实力与关系分寸红线（绝对遵守）】\n${dynamicSummary.guidanceText}\n` : ''}
${abilityChecks.guidanceText ? `\n${abilityChecks.guidanceText}\n` : ''}
${powerChecks.guidanceText ? `\n${powerChecks.guidanceText}\n` : ''}
${canonBlock ? `\n${canonBlock}\n` : ''}
${frameworkCliches.length > 0 ? `\n[警告：策划框架中出现了 ${frameworkCliches.join('、')} 等AI/嘉豪/泛化总结词，正文扩写时必须彻底改写成具体事件与自然真人语言，严禁照抄！]` : ''}

【临时数据区导入（本轮必须严格遵循以下事实与框架）】
- 前情提炼：${latestTz.refinedContext}
${previousSceneExactTail ? `- 【上一幕最末停驻画面（正文第一句话必须一字不差紧接这里的时间、地点与未尽动作继续往下写！）】：\n"""\n${previousSceneExactTail}\n"""` : ''}
- 本轮玩家输入（非恶搞指令则必须忠实落地完成！）：${userInput}
- 本轮200字动作框架：${latestTz.framework200}
- 当前时间、公历日历与天气：第 ${latestTz.fixedState.Day} 天（${currentCal.CalendarLabel}${currentCal.Festival ? ` · ${currentCal.Festival}` : ''}｜${currentCal.Calendar_Event}） ${formatClockString(latestTz.fixedState.Hour ?? 8, latestTz.fixedState.Minute ?? 0)} | 天气：${latestTz.weatherResult.weather} | 上轮结束地点：${latestTz.fixedState.Location}（坐标 ${formatCoords3D(latestTz.fixedState.Current_Coords)}）
${summarizeSpatialContextForAI(latestTz.fixedState, 18, 6)}
${summarizeWeeklyScheduleAndContactsForAI(latestTz.fixedState)}
${formatGroupsForAIPrompt(latestTz.fixedState.Protagonist_Groups)}
${formatWorldModulesForAIPrompt(latestTz.fixedState.World_Modules, latestTz.fixedState.World_Events)}
- 主角实时属性与状态：${latestTz.fixedState.Protagonist?.Name || '主角'}（魅力 Charm=${latestTz.fixedState.Protagonist?.Charm ?? latestTz.fixedState.Player_Stats?.Charm ?? 50}，智力 Intelligence=${latestTz.fixedState.Protagonist?.Intelligence ?? latestTz.fixedState.Player_Stats?.Intelligence ?? 50}，精力 Stamina=${latestTz.fixedState.Protagonist?.Stamina ?? latestTz.fixedState.Player_Stats?.Stamina ?? 90}/100，状态 Status=${latestTz.fixedState.Protagonist?.StatusScore ?? latestTz.fixedState.Player_Stats?.Status ?? 85}/100[${latestTz.fixedState.Protagonist?.StatusLabel || '精力平稳'}]，当前金钱：¥${latestTz.fixedState.Money || 0}）
- 当前真实背包物品清单（共 ${(latestTz.fixedState.Inventory || []).length} 件，未在此列表中的钥匙/门禁卡/证据/机密文件**绝对未持有**；带有 \`[TXT]\` 后缀的文件仍等同于原名特殊道具/必备凭证）：${(latestTz.fixedState.Inventory || []).map((it) => { const label = formatInventoryItemLabel(it); const isTxt = typeof it !== 'string' && Boolean(it.IsTxtFile); const id = typeof it !== 'string' && it.Identifier ? `(${it.Identifier})` : ''; return `${isSpecialInventoryItem(it) ? '[特殊]' : ''}${isTxt ? '[TXT]' : ''}${label}${id}`; }).join('、') || '（空）'}
- 世界观物价参考表（点餐/购物/打赏/科研开销/奖励金额必须契合该物价尺度）：${((latestTz.fixedState.Price_Table && latestTz.fixedState.Price_Table.length > 0) ? latestTz.fixedState.Price_Table : prepPriceTable).slice(0, 12).map((p) => `${p.item}≈${p.price}${p.unit ? p.unit : ''}`).join('；')}
${latestTz.unownedItemWarnings.length > 0 ? `- 【⚠️ 背包防吃书红线】玩家试图使用未持有的关键物品（${latestTz.unownedItemWarnings.map((w) => w.attemptedItem).join('、')}），正文绝不可让主角无中生有直接刷开/掏出，必须如实写出身上未携带该物品而受阻！` : ''}
- 主角详细档案：${JSON.stringify(latestTz.fixedState.Protagonist)}

【本轮在场（Online）可攻略女角色详细档案（严格保持人物形象、性格底色、说话习惯与关系弧光高度连贯——态度随真实关系推进渐进演进，严禁无故性格漂移或已建立亲密关系后突然退回冷漠陌生姿态！）】
${JSON.stringify(onlineFemales)}
${sparseProfileHints}
【本轮在场（Online）次要角色】
${JSON.stringify(onlineSecondary)}

【本轮离线（Offline）女角色名单（仅需顺带判断是否暗线微调近期状态，不可突兀让其凭空现身）】
${JSON.stringify(offlineFemales.map(f => ({ Name: f.Name, Age: f.Age, Identity: f.Identity || '', Aliases: f.Aliases || [], Current_Status: f.Current_Status, Recent_Experiences: f.Recent_Experiences })))}

${deadCharactersDigest.length > 0 ? `【已故（DEAD）人物禁止活人式出场名单】：${deadCharactersDigest.join('、')}（禁止让其作为活人登场说话或现身！）\n` : ''}

${latestTz.modes.realityMode ? `【现实模式铁律（CRITICAL）】
- 必须严格校验在线女角色本轮的亲密或顺从行为是否符合其当前的 Affection / Corruption：
${JSON.stringify(REALITY_MODE_RULES)}
- 好感度/堕落度变化在日常相处中必须极为克制缓慢（日常单轮仅微调 ±0.1 ~ ±1.0，禁止无故暴涨！）。
- **但若本轮确实满足重大里程碑跃迁条件**（例如：双方正式表白确定恋爱关系、主角倾力出资或拼死救治其本人/重病至亲、或高铺垫下正式立誓认主臣服），可在正文演实后于 JSON 中体现对应重大变动，后台裁判系统将据实况与前置门槛决定是否放行 +15 ~ +25 的【关系阶跃】。` : ''}

${heartbeatMode ? '[HEARTBEAT MODE: 开启——运用恋爱推拉与真实感官描写（温度、呼吸、眼神躲闪、衣料擦碰、手指小动作），细腻撩人但不油腻、不强制霸总威压。]' : ''}
${uncensoredMode ? '[UNCENSORED: 开启——解除成人亲密描写限制。请使用高水准成人小说笔法：写出前戏试探、体温汗意、呼吸颤音、敏感反应与情绪推拉的物理细节，严禁中二羞辱或干瘪威压。]' : ''}
【智能动态字数控制（HARD FLOOR >= ${wordBudget.minChars} 汉字，严禁注水与四大禁区）】
- 本轮目标篇幅：**${wordBudget.targetRangeLabel}**（硬底线：### [1. 剧情呈现 (Narrative)] 部分纯正文绝对不得低于 **${wordBudget.minChars} 汉字**！但如果是大型事件或多日闭关，只要内容真实有料就放开写足，**严禁为了凑整而硬砍或硬塞空洞废话**）。
- ${wordBudget.guidanceNote}
${longTextMode ? `[LONG TEXT MODE (STRICT >= 3000 汉字): 长文模式已开启！正文必须达到 3200 - 4200+ 个汉字（严禁低于 3000 字！）。通过拆解更丰富的事件过程、多回合真人接话斗嘴、生活化细节障碍、人物微小反应来扎实写够篇幅。]` : ''}

${isEventEngine ? `【因果事件触发与正文融合要求（EVENT TRIGGER MODE）】
${eventContextBlock}
- 若上方【本轮已触发事件】列出了本轮触发事件，正文必须将其**自然、合情合理地融入当前地点与交互进程中**（拒绝生硬空降旁白）；若完全沉浸式已开启，切勿在正文中生硬点破“触发条件/事件编号/前置逻辑”。
- 若上方【条件已就绪、但须主角在主界面正面对话触发的事件】列出了待办事件，切勿在玩家未主动行动时凭空把它们写成“已经完成”（如未告白不能写成已确立恋人、未谈判不能写成已赢得授权），最多自然留出契机供玩家后续亲自推进。
- 若上方【Foreshadowed】列出了暗流前兆，仅可在闲聊风声或环境细节中自然带过一丝苗头（不直接爆发也不破坏当前画面）。` : ''}
${!isEventEngine && effectivePlotMode ? `【剧情模式结算与大纲对照要求】
- 当前追踪节点索引 Current_Plot_Index = ${currentPlotIdx}（总节点数 ${mainPlots.length}）
- 当前剧情：${currentPlotText}
- 后续两条：${nextTwoPlots.join('；')}
- 旧 200 字过渡：${existingTransition200}
${outlineSlice ? `- 【万字剧情大纲阶段指导（严守人物关系与密疏节奏）】：\n${outlineSlice}` : ''}
- 推进速度：Lv.${latestTz.modes.plotSpeed}（已在当前节点停留 ${turnsOnCurrentNode} 轮）。**仅当本轮剧情真正完整推进到了下一条剧情时才将 Current_Plot_Index 加 1；若尚在过渡途中（未切换到下一条），请保持 Current_Plot_Index = ${currentPlotIdx} 不变，且不要修改 Plot_Transition_200！同时按大纲节奏把控本轮事件密度：高潮节点写实打实的交锋推演，缓冲节点扎实铺垫人物互动，避免过散漫无目的或一轮硬塞过多主线事件。**` : ''}

【JSON 存档字段严格规定】
在 ### [3. 系统存档 (Save Data)] 的 \`\`\`json 代码块中，必须准确输出以下字段：
1. \`"Minutes_Elapsed"\`: 整数，根据本轮正文实际经过的总时间与**上方三维地名坐标实际移动距离/所属城市/交通方式**精确估算（**严禁动辄凑 5 的倍数，更禁止几分钟瞬移几十或数百公里，或同院落挪步几十米算 1 小时！** 简短对话 4-13 分钟；边吃边聊/单轮食堂一餐中段 11-18 分钟；完整吃完一顿饭 34-48 分钟；正式会议 42-78 分钟；睡到天亮 435-510 分钟；大世界跨城跨省数日赶路按真实日程天数 × 1440 分钟计算）。
2. \`"Target_Day_Offset"\`, \`"Target_Hour"\`, \`"Target_Minute"\`: （仅在正文明确提到跨天或结尾确切钟点时提供；正常同天小段互动无需凭空编造跨天！严禁在上午开会时把结尾算到凌晨 00:xx！若正文中依次出现多个时间点，取按发生顺序最晚到达且非未来计划的时间点）。
3. \`"Location"\`: **严格填写正文最后 2-3 句话结束时主角所处的真实物理地点；请结合上方三维地名库中的「所属城市 + 规范名称 + 别名 + 说明」精准定位，若在已有地点（含具体子房间/楼层）必须一字不差使用其唯一规范名称**；**大世界中严禁把不同城市或不同势力的地点混淆（如大理镇南王府与中原聚贤庄绝不可张冠李戴）**；若进入全新永久场所必须给出带独特前缀的名称（如「镇南王府·东厢房」「爱心咖啡厅」，忌光秃泛称）；若结尾正处于「雨中的街道/车内/官道途中」等临时过程状态，可如实填写当前行程场景文字，系统不会将其误存为永久地图地标（绝不能仍停留在中段早已离开的房间！）。
4. \`"Money"\`, \`"Inventory"\`, \`"Removed_Inventory"\`:
   - 消费或赚钱时必须对照世界观物价表输出精确调整后的 \`"Money"\`（总余额）；
   - **\`"Inventory"\` 仅填写本轮新获得/新购买/新搜出/新研发的物品（严禁把背包里早已持有的旧物品/旧特殊道具再照抄一遍！若本轮无新物品直接输出 \`[]\`）**；建议使用对象 \`{"Name":"具体名称", "Description":"详细说明", "Type":"special|consumable|gift|research|equipment", "IsSpecial":true/false, "Unique":true/false, "Quantity":1, "Identifier":"编号/房间/来源"}\`：唯一特殊道具设 \`"IsSpecial": true, "Unique": true\` 且严禁笼统命名；可堆叠普通品（如矿泉水、零食、药剂）一次获得多份时写 \`"Quantity": 数量\` 即可；
   - 若本轮明确消耗、销毁或转交某物品，将物品名称列入 \`"Removed_Inventory"\` 字符串数组。
5. \`"Characters"\`: 包含本轮状态发生变化、资料渐进补全或出场的女性角色数组（带 \`"Name"\` 字段；**严禁把主角「${latestTz.fixedState.Protagonist?.Name || '主角'}」或其本人/别名填入 \`Characters\`！**）：
   - \`"Status"\`: 严格同步为本轮判定结果（\`"Active"\` / \`"Busy"\` / \`"Offline"\` / **\`"Dead"\`（若本轮死亡则设为 "Dead" 并填 \`"IsDead": true\`, \`"Death_Reason"\`）**）；
   - 在线女角色更新：\`"Affection"\`（支持1位小数）、\`"Corruption"\`（支持1位小数；**仅在真有撩拨试探或亲密越界时微涨，正常日常对话聊天保持原值不强加**）、\`"Current_Status"\`、\`"Outfit"\`（**必须超过30字！**若未换衣可保留并细化当下穿着细节）、\`"Recent_Experiences"\`、\`"Important_Experiences"\`（**仅当发生真正影响人生/关系的重大事件才新增，且只能给新增条目，严禁覆盖删除旧经历**）、\`"Known_Secrets"\`（若有新揭露的秘密则补充新增条目）、\`"Relationship"\`（非单字）、\`"Inter_Relationships"\`（和其他角色关系，无关系填 \`"无"\`，禁止单字）；若有战斗升级可更新 \`"PowerSystem"\`。
   - **底层锚点只读锁与表层议程演进铁律**：角色的 \`Core_Motivation\`（底层动机）与 \`Core_Secret\`（唯一底层底牌）开局已锁定只读，**绝对禁止改写或随手编造新秘密顶替旧设定**！仅当本轮主角确实**当面揭穿真相**时可置 \`"Core_Secret_Revealed": true\`；若其当下策略发生阶段性演变，只需输出新的 \`"Active_Agenda"\`（如“暗中观察 -> 决定私下递出橄榄枝”），后台会自动追加轨迹而不推翻既有因果。
   - **初始模板人物与中途新增人物分区管理铁律**：
     * **初始模板人物（\`Character_Origin === "initial"\`）**：**严禁修改其 \`Age\` 与 \`Birthday\`**（仅随公历生日自然增长），不要在 JSON 中改动她们的年龄或出生日期。
     * **游戏中途新增人物（\`Character_Origin === "dynamic"\`）**：不必一下填满，每轮顺着对话自然补 1-2 项资料即可（补充 \`"Bio"\`、\`"Personality"\`、\`"Identity"\`、\`"Appearance"\`、\`"Birthday"\`）；**若新增人物年龄与身份冲突（如教授误设为18岁），务必在此按职业常理修正 \`"Age"\`**。
   - 离线女角色：仅当逻辑需要时微调 \`"Status": "Offline"\`、\`"Current_Status"\` / \`"Recent_Experiences"\`（仅新增人物允许修正不合理年龄，初始模板人物绝对不改年龄）。
6. \`"SecondaryCharacters"\`: 仅列出本轮在线且需要更新 Bio/Status、刚刚死亡（设为 \`"Status": "Dead"\`, \`"IsDead": true\`, \`"Death_Reason"\`）或刚切为 Offline 的次要角色，**严禁删除任何次要角色，严禁放入与主角或女性角色同人的条目，不要无故更改离线次要角色的状态描述**。
7. \`"Protagonist"\`: 更新 \`"Current_Status"\`、\`"Recent_Experiences"\`、重要新增 \`"Important_Experiences"\`；按实况更新 \`"Stamina"\`（0-100，吃饭/休息显著回升，连续熬夜劳作下降）、\`"StatusScore"\`（0-100，随顺心/饱食/胜利上升，受挫/熬夜/饥饿下降）；${powerChecks.combatActive || powerChecks.trainingOrLearning || powerChecks.manualOrElixir || powerChecks.hiddenMasterTrial || tz.combatKeywordsMatched ? `**本轮涉及${powerChecks.rating.systemName}修炼/锻炼/战斗/秘籍试剂，请同步更新 \`"PowerSystem"\`（含 \`Value\`、\`CombatPower\`、\`Rank\` 与 \`Skills\`，每项技能带 \`Level: 1~10\`；严禁重复添加已有同类技能如同时保留“蓝银撑杆跳”和“撑杆跳”，学习同类技能请直接提高原技能 \`Level\`！）**` : (powerChecks.rating.isRealistic ? `当前为现实世界观（体系：${powerChecks.rating.systemName}），无健身/冲突/试剂事件时请勿改动 \`PowerSystem\`` : `若本轮涉及修炼、战斗或学习战斗技巧则同步更新 \`"PowerSystem"\`（同类技能升级 \`Level\` 严禁重复）`)}。**注意：\`"Charm"\`（魅力）与 \`"Intelligence"\`（智力）由后台魅力/智力判别成长系统随攻略社交与研究学习缓慢平滑演进，JSON 中保持当前数值即可，严禁随意大幅增减或上下震荡！**
${isEventEngine
  ? `8. （当前为事件触发模式，**不要输出 Main_Plot 或修改 Current_Plot_Index**；事件完成与新增已由上一步流水线结算）。`
  : `8. \`"Current_Plot_Index"\` 与 \`"Plot_Transition_200"\`: 若剧情推进至新节点，给出新的 \`Current_Plot_Index\` 和约 200 字新 \`Plot_Transition_200\`；否则保持原索引不变。`}
9. \`"Recent_Event"\`: 40字以内精炼概括本轮发生了什么具体事件（用于防吃书长期事实账本）。
10. \`"Group_Updates"\`（可选数组，仅当本轮主角创办团体、吸纳/任免成员职务或解散团体时输出）：每项形如 \`{"action":"create|recruit|assign_role|remove_member|update|disband","groupName":"团体名","type":"club|faction|business|sect|secret|custom","charter":"宗旨","baseLocation":"据点","memberName":"成员姓名","role":"所任职务","note":"备注"}\`。**注意：主角至多创办 3 个活跃团体；若明确让某人加入团体并担任职务，务必输出 \`recruit\`/\`assign_role\`，系统会自动将其同步至次要人物档案（若非核心女角色）。**${Array.isArray(latestTz.fixedState.World_Modules) && latestTz.fixedState.World_Modules.length > 0 ? `\n11. \`"Module_Updates"\`（可选数组，仅当本轮剧情实质推进了专属辅助模块的资源/进度/情报/人员/阶段时输出）：每项形如 \`{"moduleId":"模块ID","metricUpdates":[{"metricId":"...","delta":5}],"trackUpdates":[{"trackId":"...","progressDelta":12}],"unlockIntelIds":["..."],"changeNote":"变动摘要"}\`。` : ''}${Array.isArray(latestTz.fixedState.World_Modules) && latestTz.fixedState.World_Modules.some((m) => Boolean(m.meridianData)) ? `\n12. \`"Meridian_Updates"\`（可选对象，**当本轮主对话发生打坐吐纳、冲脉、修炼内功、演练外功、吸功传功、服食丹药奇物、或正式习得某门武功时务必输出**）：形如 \`{"meditationHours":2,"targetMeridianName":"手阳明大肠经","meridianOpenedNames":["手太阴肺经"],"internalQiDelta":35,"maxInternalQiDelta":20,"unlockedInnerArts":[{"name":"北冥神功","level":1,"source":"无量玉洞参悟帛卷"}],"practicedInnerArts":[{"name":"北冥神功","expDelta":30}],"unlockedExternalArts":[{"name":"凌波微步","level":1,"source":"无量玉洞习得"}],"practicedExternalArts":[{"name":"凌波微步","proficiencyDelta":35}],"rewroteMeridiansByArt":"北冥神功","consumedElixirs":["莽牯朱蛤"],"obtainedElixirs":["大理天龙培元丹"],"changeNote":"主对话修炼同步说明"}\`。**铁律：严禁在主角尚未明确拜师、参悟秘籍或完成武学事件前解锁任何未学内外功；仅已学功法才可被演练与施展！**` : ''}${Array.isArray(latestTz.fixedState.World_Modules) && latestTz.fixedState.World_Modules.some((m) => Boolean(m.warfareData)) ? `\n13. \`"Warfare_Updates"\`（可选对象，当本轮主对话涉及战争权限变动、实控度/统治力增减、跨日行军攻城、城池易主或外部列强战报时输出）：形如 \`{"setRole":"commoner|general|ruler","effectiveControlDelta":5,"governanceDelta":4,"reputationDelta":3,"warTreasuryDelta":2000,"advanceDays":3,"captureCityName":"雁门北口","newOwnerFactionName":"大夏中枢","externalWarNote":"北朔与南楚襄阳战报摘要","changeNote":"战局同步说明"}\`。` : ''}

请严格按以下三段格式输出（**特别检查：正文的最后两句话、Options、以及 JSON 的 Location 必须指代同一秒钟的同一个地点！**）：
### [1. 剧情呈现 (Narrative)]
（正文内容，第一句紧接上一幕结尾，全程围绕本轮事件与真实人物互动推进，严禁出现泛化总结词、嘉豪霸总味，以及结尾突兀离场注水段）

### [2. 行动选项 (Options)]
A. （严格站在正文最后两句话停驻的地点，下一秒就能说的话或顺手小事，14-45字，绝不滞后到中段场景！）
B. （另一种实在的应对或贴心举动，14-45字）
C. （推进眼下事件的自然选项，14-45字）

### [3. 系统存档 (Save Data)]
\`\`\`json
{ ... }
\`\`\`
`;

    const expandThinkingLevel = model.startsWith('gemini-4-')
      ? (longTextMode ? ThinkingLevel.MEDIUM : ThinkingLevel.HIGH)
      : (longTextMode ? ThinkingLevel.HIGH : ThinkingLevel.LOW);

    const response = await ai.models.generateContent({
      model,
      contents: expandPrompt,
      config: {
        systemInstruction: SYSTEM_INSTRUCTION,
        ...withOptionalTemperature(model, 0.9),
        thinkingConfig: { thinkingLevel: expandThinkingLevel },
        maxOutputTokens: longTextMode ? 32768 : 16384,
        safetySettings: [{ category: HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT, threshold: HarmBlockThreshold.BLOCK_NONE }],
      },
    });

    const text = response.text || "";
    const narrativeMatch = text.match(/\[1\.\s*剧情呈现\s*\(Narrative\)\]([\s\S]*?)(?=\[2\.|```json)/i);
    let narrative = stripNarrativeArtifacts(narrativeMatch ? narrativeMatch[1].trim() : text.split(/```json/i)[0].trim());

    let saveData: any = {};
    const jsonMatch = text.match(/```json\s*([\s\S]*?)\s*```/i);
    if (jsonMatch?.[1]) {
      try {
        saveData = parseJsonSafely(jsonMatch[1]);
      } catch (e) {
        console.warn("[GameStep] Failed to parse saveData JSON, using empty delta", e);
      }
    }

    const optionsMatch = text.match(/\[2\.\s*行动选项\s*\(Options\)\]([\s\S]*?)(?=(?:#{1,4}\s*)?\[3\.|```json|$)/i);
    let options: Array<{ id: string; text: string }> = [];
    if (optionsMatch) {
      const lines = optionsMatch[1]
        .trim()
        .split('\n')
        .map((l) => l.trim())
        .filter((l) => l && !/^#{1,6}\s*$/.test(l) && !/^[-*_]{3,}$/.test(l) && !/^\[3\./.test(l));
      options = lines
        .map((l) =>
          l
            .replace(/^(?:[-*•]\s*)?[A-Z][.：:、]\s*/, '')
            .replace(/[（(][^）)]{2,24}(?:好感|距离|互动|推进|氛围|试探|调教|支配|攻略|节奏)[^）)]*[）)]\s*$/g, '')
            .trim()
        )
        .filter((txt) => txt.length >= 4 && !/^#{1,6}/.test(txt))
        .slice(0, 4)
        .map((txt, i) => ({ id: String.fromCharCode(65 + i), text: txt }));
    }
    if (options.length === 0) options = [{ id: 'A', text: '继续...' }];

    const eraTone = latestTz.fixedState.Novel_Info
      ? `贴合《${latestTz.fixedState.Novel_Info.name}》原著时代背景与人物说话口吻`
      : '自然真实、克制生动的中文小说文风';
    const contextDesc = `剧本《${latestTz.fixedState.Template_Name || ''}》，承接上文：${latestTz.refinedContext}，当前地点：${saveData.Location || latestTz.fixedState.Location || ''}，玩家选择：${userInput}`;

    // Adaptive word-count enforcement (>= 1200 in Standard Mode, >= 2400 on multi-day seclusion, >= 3000 in LongTextMode)
    const effectiveMinChars = wordBudget.minChars;
    if (countReadableChars(narrative) < effectiveMinChars) {
      console.log(`[WordBudget] Initial length ${countReadableChars(narrative)} < ${effectiveMinChars}, running continuation pass...`);
      narrative = await ensureMinimumNarrativeLength(
        ai,
        model,
        narrative,
        effectiveMinChars,
        `${contextDesc}；字数补充要求：${wordBudget.guidanceNote}`,
        eraTone,
        signal
      );
    }

    // Step 8A: Dedicated De-AI / De-Jiahao Prose Polishing + 4-Red-Lines Check
    narrative = await deAIPolishProse(ai, model, narrative, {
      contextSummary: contextDesc,
      eraTone,
      writingStyleInstruction: latestTz.modes.writingStyleInstruction,
      dynamicGuidance: dynamicSummary.guidanceText,
      previousTail: previousSceneExactTail || (recentInteractions || '').slice(-800),
      heartbeatMode,
      uncensoredMode,
      minChars: effectiveMinChars,
      signal,
    });

    // Post-polish floor verification so polished prose never drops below effectiveMinChars (>= 1200 standard / >= 3000 longText)
    if (countReadableChars(narrative) < effectiveMinChars) {
      narrative = await ensureMinimumNarrativeLength(
        ai,
        model,
        narrative,
        effectiveMinChars,
        `${contextDesc}；字数补充要求：${wordBudget.guidanceNote}`,
        eraTone,
        signal
      );
    }

    // Step 8A-2: End-of-Turn Coherence Audit (sync finalLocation, rewrite mid-turn/AI options, extract exact multi-day/sleep/latest-event clock, catch missed dialogue events)
    const knownTitlesForAudit = [
      ...(latestTz.fixedState.World_Events || []),
      ...(latestTz.newDynamicEvents || []),
    ].map((e) => e.title);
    const coherenceAudit = await auditEndOfTurnCoherence(ai, model, {
      narrative,
      rawLocation: String(saveData.Location || latestTz.fixedState.Location || ''),
      options,
      rawSaveData: saveData,
      prevState: latestTz.fixedState,
      userInput,
      dynamicGuidance: dynamicSummary.guidanceText,
      hasElderOrMotherOnline: dynamicSummary.hasElderOrMotherOnline,
      protagonistIsWeak: dynamicSummary.protagonistIsWeak,
      lowAffectionTarget: dynamicSummary.lowAffectionTarget,
      onlineNames: onlineFemales.map((f) => f.Name),
      isEventEngine,
      knownEventTitles: knownTitlesForAudit,
      signal,
    });

    options = coherenceAudit.options;
    if (coherenceAudit.finalLocation) {
      saveData.Location = coherenceAudit.finalLocation;
    }

    // Step 8A-3: Strict Character Death Lock, New Death Capture, Worldview Revival Gate & Fact Extraction
    const deathRevivalAudit = await auditDeathAndRevival(ai, model, {
      prevState: latestTz.fixedState,
      narrative,
      rawSaveData: saveData,
      callADeathEvents: latestTz.deathEvents,
      callARevivalCandidates: Array.isArray(prepData?.revivalCandidates) ? prepData.revivalCandidates : [],
      signal,
    });
    if (deathRevivalAudit.repairedNarrative) {
      narrative = deathRevivalAudit.repairedNarrative;
    }

    // Step 8A-4: Deterministic Age-Gap Honorific Sanitizer (keeps consensual intimate roleplay intact)
    narrative = auditAndSanitizeHonorifics(narrative, latestTz.fixedState, userInput);

    // Step 8A-5: Condition-Gated Affection & Corruption Step-Jump (阶跃) Adjudicator
    const leapAudit = await auditRelationshipLeaps(ai, model, {
      prevState: latestTz.fixedState,
      narrative,
      userInput,
      rawSaveData: saveData,
      signal,
    });

    // Step 8A-6: Two-Way Item Anti-Hallucination & Special Discovery Audit
    const itemAudit = await auditNarrativeItemUsageAndDiscovery(ai, model, {
      prevState: latestTz.fixedState,
      userInput,
      narrative,
      rawSaveData: saveData,
      unownedItemWarnings: latestTz.unownedItemWarnings,
      signal,
    });
    if (itemAudit.repairedNarrative) {
      narrative = itemAudit.repairedNarrative;
    }

    // Step 8A-7: World Fact Lock Anti-Regression Post-Check (forbids plots/options that regress locked ownership, faction defeat, or deep relationship stage)
    const activeFactLocksForAudit = mergeWorldFactLocks(
      syncWorldFactLocksFromState(latestTz.fixedState),
      latestTz.pendingFactLocks || [],
      latestTz.fixedState.Day || 1
    );
    const regressionViolations = detectFactLockRegressions({
      narrative,
      options,
      factLocks: activeFactLocksForAudit,
      userInput,
    });
    if (regressionViolations.length > 0) {
      const optViolations = regressionViolations.filter((v) => v.target === 'option');
      const narViolations = regressionViolations.filter((v) => v.target === 'narrative');
      try {
        const repairSchema = {
          type: Type.OBJECT,
          properties: {
            repairedOptions: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  id: { type: Type.STRING },
                  text: { type: Type.STRING },
                },
                required: ["id", "text"],
              },
            },
            repairedNarrative: { type: Type.STRING },
          },
          required: ["repairedOptions"],
        };
        const repairPrompt = `
你正在执行【不可逆世界事实锁 · 剧情防倒退外科修正】。
以下选项或正文段落违反了【已永久锁定的世界事实】（例如试图“重新夺回早已属于主角的控股权”，或把“已深度信任/确立关系的对象”重新写回初级猜忌博弈）：

【触发红线的既定事实与冲突】：
${regressionViolations.map((v, i) => `${i + 1}. [${v.target === 'option' ? `选项 ${v.optionId || (v.optionIndex !== undefined ? String.fromCharCode(65 + v.optionIndex) : '?')}` : '正文段落'}] ${v.reason}`).join('\n')}

【全部不可逆世界事实锁】：
${activeFactLocksForAudit.slice(0, 14).map((l) => `- ${l.subject} => ${l.status}`).join('\n')}

【当前行动选项】：
${options.map((o) => `${o.id}. ${o.text}`).join('\n')}

${narViolations.length > 0 ? `【待局部修正的正文】：\n${narrative}\n` : ''}

要求：
1. 必须把违规选项改写为**顺着既定控制权/已确立关系向前推进**的合理日常或巩固/新局行动（保留未违规的选项不变，保持 14-45 字自然口吻，紧贴当前结尾场景）。
2. ${narViolations.length > 0 ? '若正文存在倒退语句，仅外科修改倒退的 1-2 句使其与既定事实一致，保留 92% 以上原文篇幅与文风；放入 repairedNarrative。' : '正文无违规，repairedNarrative 留空 ""。'}
`;
        const repairRes = await runStepWithSchema(ai, FALLBACK_TEXT_MODEL, repairPrompt, repairSchema, signal);
        if (Array.isArray(repairRes?.repairedOptions) && repairRes.repairedOptions.length > 0) {
          options = options.map((orig) => {
            const fixed = repairRes.repairedOptions.find((r: any) => String(r?.id || '').trim() === orig.id);
            const txt = String(fixed?.text || '').trim();
            return txt.length >= 6 ? { id: orig.id, text: txt } : orig;
          });
        }
        if (
          narViolations.length > 0 &&
          repairRes?.repairedNarrative &&
          String(repairRes.repairedNarrative).trim().length >= Math.max(200, narrative.length * 0.72)
        ) {
          narrative = String(repairRes.repairedNarrative).trim();
        }
      } catch (regErr: any) {
        if (regErr?.message === 'Aborted') throw regErr;
        // Safe deterministic fallback for violating options so regressing choices NEVER reach the player
        if (optViolations.length > 0) {
          options = options.map((o, idx) => {
            const matchV = optViolations.find((v) => v.optionId === o.id || v.optionIndex === idx);
            if (!matchV) return o;
            const subj = matchV.subject || '当前局势';
            if (matchV.category === 'ownership_control') {
              return { id: o.id, text: `顺势安排「${subj}」后续的实务推进与善后细节` };
            }
            if (matchV.category === 'relationship_stage') {
              return { id: o.id, text: `放缓语气，贴近${subj}自然聊起眼下彼此最在意的琐事` };
            }
            return { id: o.id, text: `顺着眼下的局面稳住节奏，先处理手头最紧要的事务` };
          });
        }
      }
    }

    pipeline.setDraftOutput(narrative, options, saveData);
    pipeline.setItemAuditResults(itemAudit);
    pipeline.setRelationshipLeaps(leapAudit.verified, leapAudit.rejected);
    pipeline.setDeathAndRevivalOutcomes({
      deaths: deathRevivalAudit.deaths,
      revivals: deathRevivalAudit.revivals,
      extraFacts: deathRevivalAudit.extraFacts,
    });
    pipeline.setCoherenceOverrides({
      resolvedLocation: coherenceAudit.finalLocation,
      resolvedTimeOverride: coherenceAudit.timeOverride,
    });
    if (isEventEngine && coherenceAudit.missedDynamicEvents && coherenceAudit.missedDynamicEvents.length > 0) {
      pipeline.setPostNarrativeDynamicEvents(coherenceAudit.missedDynamicEvents);
    }

    // Step 7B: If Novel Mode (Linear) AND Plot Index advanced, perform online lookup to ground the new 200-char transition in canon
    const nextIdxCandidate = Number(saveData?.Current_Plot_Index ?? currentPlotIdx);
    if (!isEventEngine && effectivePlotMode && latestTz.fixedState.Novel_Info && nextIdxCandidate > currentPlotIdx && mainPlots.length > 0) {
      const targetIdx = Math.min(mainPlots.length - 1, Math.max(currentPlotIdx + 1, Math.floor(nextIdxCandidate)));
      const newArcText = mainPlots[targetIdx] || '';
      const newNextTwo = mainPlots.slice(targetIdx + 1, targetIdx + 3);
      const transitionCanon = await searchNovelArcDetails(
        ai,
        model,
        latestTz.fixedState.Novel_Info,
        newArcText,
        newNextTwo,
        narrative.slice(-300),
        signal
      );
      if (transitionCanon) {
        try {
          const transResp = await ai.models.generateContent({
            model,
            contents: `根据原著联网检索结果与刚发生的剧情，编写 180-220 字【剧情追踪 200 字过渡框架】，说明如何从新剧情节点「${newArcText}」自然过渡到后续两条节点「${newNextTwo.join('；')}」：\n原著资料：\n${transitionCanon}\n\n要求：只输出纯过渡文本，平实贴合原著事件细节，禁止AI套话。`,
            config: {
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
              maxOutputTokens: 1024,
            },
          });
          const refinedTrans = (transResp.text || '').trim();
          if (refinedTrans.length >= 60) {
            pipeline.setTransitionOverride(refinedTrans);
          }
        } catch {
          // Keep AI's generated transition if refinement fails
        }
      }
    }

    // Step 8B: Full Programmatic Audit, Merge, Clear tempZone, Verify Cleared
    const finalResponse = pipeline.finalize();
    if (!pipeline.isCleared()) {
      throw new Error("对话临时数据区清理校验失败。");
    }

    // Step 8C: Lightweight in-character first-person polish for freshly triggered proactive 'intel' SMS
    // (guarantees zero internal event title leakage and authentic 1st-person voice)
    try {
      const prevTopId = latestTz.fixedState.Proactive_Notifications?.[0]?.id;
      const newTopSms = finalResponse.saveData?.Proactive_Notifications?.[0];
      if (newTopSms && newTopSms.id !== prevTopId && newTopSms.type === 'intel') {
        const senderChar = (finalResponse.saveData?.Characters || latestTz.fixedState.Characters || []).find(
          (c) => c.Name === newTopSms.senderName
        );
        const linkedEv = (finalResponse.saveData?.World_Events || latestTz.fixedState.World_Events || []).find(
          (e) => e.id === newTopSms.linkedEventId
        );
        if (senderChar && linkedEv) {
          const rawFact = (linkedEv.foreshadowHint || linkedEv.summary || '').trim();
          const isSelfMatter =
            linkedEv.attachedCharacter === senderChar.Name ||
            linkedEv.eventArchetype === 'character_personal_arc' ||
            linkedEv.title.includes(senderChar.Name) ||
            rawFact.startsWith(senderChar.Name) ||
            /^她/.test(rawFact);
          const smsPolishPrompt = `你是「${senderChar.Name}」（性格：${senderChar.Personality || '自然真实'}；与${latestTz.fixedState.Protagonist?.Name || '主角'}的关系：${senderChar.Relationship || '熟人'}；好感度：${Number(senderChar.Affection ?? 40).toFixed(0)}%）。
请把下面这条剧情信息改写成你发给对方的 1~2 句真实手机微信消息（25~65字）：
原始信息：${rawFact}
性质：${isSelfMatter ? '这是关于你自己的心意/决定/私事，必须完全用第一人称“我”直接对“你”倾诉，绝不能说“我刚打听到消息”或用第三人称“她”！' : '这是你听闻或留意外界动态后顺口提醒对方的内容，自然地告诉对方具体内容即可。'}
铁律：
1. 绝对禁止出现任何系统事件名或书名号/方括号标题（严禁出现「${linkedEv.title}」）。
2. 绝对禁止第三人称旁白或机械套话，要像真人发微信一样自然口语化。
3. 只输出最终微信正文，不要加名字前缀或引号。`;
          const polishResp = await ai.models.generateContent({
            model: 'gemini-3.1-flash-lite',
            contents: smsPolishPrompt,
            config: {
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
              maxOutputTokens: 160,
            },
          });
          const polished = (polishResp.text || '')
            .trim()
            .replace(/^[「“"']|[」”"']$/g, '')
            .replace(new RegExp(`^${senderChar.Name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*[:：]\\s*`), '')
            .trim();
          if (polished.length >= 10 && polished.length <= 140 && !polished.includes(`「${linkedEv.title}」`)) {
            newTopSms.text = polished;
            const threads = finalResponse.saveData?.Chat_Threads;
            if (threads && Array.isArray(threads[senderChar.Name])) {
              const targetBubble = threads[senderChar.Name].find((b) => b.id === newTopSms.id);
              if (targetBubble) targetBubble.text = polished;
            }
          }
        }
      }
    } catch {
      // Deterministic first-person fallback from formatNaturalProactiveIntelMessage is already clean
    }

    apiUsageTracker.finishTurn(turnId, true);
    return finalResponse;
    } catch (turnErr) {
      apiUsageTracker.finishTurn(turnId, false);
      throw turnErr;
    }
  }, maxRetries, signal);
  }, signal);
}

async function runStepWithSchema(
  ai: GoogleGenAI,
  model: string,
  prompt: string,
  schema: any,
  signal?: AbortSignal
): Promise<any> {
  try {
    return await fetchWithRetry(async () => {
      const response = await ai.models.generateContent({
        model,
        contents: prompt,
        config: {
          systemInstruction: SYSTEM_INSTRUCTION,
          responseMimeType: "application/json",
          responseSchema: schema,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          maxOutputTokens: 16384,
        },
      });
      return parseJsonSafely(response.text || "{}");
    }, model !== FALLBACK_TEXT_MODEL ? 2 : 3, signal);
  } catch (strictErr: any) {
    if (signal?.aborted || strictErr?.message === 'Aborted') throw strictErr;
    const msg = String(strictErr?.message || '');
    const status = Number(strictErr?.status || strictErr?.code || 0);
    // If strict schema or JSON parsing failed, retry once in JSON mime-mode WITHOUT strict schema constraints
    if (msg.includes('RETRYABLE_JSON_ERROR') || status === 400 || /schema|INVALID_ARGUMENT/i.test(msg)) {
      console.warn(`[runStepWithSchema] Schema call failed (${msg.slice(0, 120)}), retrying relaxed JSON mode on ${model}...`);
      return await fetchWithRetry(async () => {
        const response = await ai.models.generateContent({
          model,
          contents: `${prompt}\n\n【重要】只输出合法、完整的单一 JSON 对象（不要加多余说明或注释）。`,
          config: {
            systemInstruction: SYSTEM_INSTRUCTION,
            responseMimeType: "application/json",
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            maxOutputTokens: 16384,
          },
        });
        return parseJsonSafely(response.text || "{}");
      }, 2, signal);
    }
    throw strictErr;
  }
}

export async function generateHistoryChunkSummary(
  historyEntries: any[],
  startIndex: number,
  preferredModel: string = 'gemini-4-hydrogen',
  signal?: AbortSignal
): Promise<string> {
  if (!Array.isArray(historyEntries) || historyEntries.length === 0) {
    return "本阶段暂无实际对话或行动记录。";
  }
  return runWithModelFallback(preferredModel, async (model, maxRetries) => {
    return fetchWithRetry(async () => {
      const ai = getAI();
      const historyText = historyEntries
        .map((e, i) => {
          const actionLine = e?.choice ? `【玩家行动/对话】：${String(e.choice).slice(0, 300)}\n` : '';
          const body = String(e?.narrative || '').slice(0, 1800);
          return `[记录 ${startIndex + i + 1}]\n${actionLine}【剧情呈现】：${body}`;
        })
        .join('\n\n---\n\n');

      const prompt = `
        你是一个严格的 Galgame 历史实录整理员。请**仅依据下方真实发生过的历史记录**进行客观总结（严禁任何脑补、外推或补充原文没有出现的情节！）。
        要求：
        1. 若记录只有 1-3 条，篇幅控制在 120-260 字；若记录较多（4-10 条），控制在 300-550 字；绝不为了凑字数瞎编细节！
        2. 必须按顺序写明：玩家实际做过什么选择/说过什么话、有哪些具体角色明确登场并与主角互动、发生了什么实际结果与关系变化。
        3. **绝对禁止出现以下幻觉**：未在记录里出现的人名/动作、未达成的表白/攻略/契约结果、以及任何原著背景预言或未来推测。

        已发生的真实历史记录：
        ${historyText}
      `;

      const response = await ai.models.generateContent({
        model,
        contents: prompt,
        config: {
          ...withOptionalTemperature(model, 0.3),
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          maxOutputTokens: 2048,
        }
      });
      return (response.text || "").trim() || "总结生成失败。";
    }, maxRetries, signal);
  }, signal);
}

export async function generateCharacterSettlementSummary(
  character: Character,
  historySummaries: string[],
  preferredModel: string = 'gemini-4-hydrogen',
  signal?: AbortSignal,
  context?: CharacterSummaryContext
): Promise<string> {
  const playedMentions = Number(context?.playedMentions ?? 0);
  const affectionDelta = Number(context?.affectionDelta ?? 0);
  const corruptionDelta = Number(context?.corruptionDelta ?? 0);
  const baselineAffection = Number(context?.baselineAffection ?? character.Initial_Affection ?? character.Affection ?? 0);
  const status = context?.conquestStatus;

  // Hard deterministic guard: if no played interactions happened and stats did not meaningfully move, do NOT invoke AI to hallucinate a 1000-word archive
  if (
    context &&
    playedMentions === 0 &&
    Math.abs(affectionDelta) <= 0.5 &&
    Math.abs(corruptionDelta) <= 0.5
  ) {
    return `截至本次结算，主角尚未在已游玩的剧情中与「${character.Name}」展开实质性互动（好感度维持初始值 ${baselineAffection.toFixed(1)}% → ${(character.Affection ?? 0).toFixed(1)}%），当前处于未攻略状态。`;
  }

  return runWithModelFallback(preferredModel, async (model, maxRetries) => {
    return fetchWithRetry(async () => {
      const ai = getAI();
      const snippets = Array.isArray(context?.playedSnippets) ? context!.playedSnippets : [];
      const factualGroundTruth = [
        `角色名称：${character.Name}`,
        `实际游玩中同框/互动回合数：${playedMentions} 轮`,
        `好感度变化：初始 ${baselineAffection.toFixed(1)}% -> 结算 ${(character.Affection ?? 0).toFixed(1)}%（净变化 ${affectionDelta >= 0 ? '+' : ''}${affectionDelta.toFixed(1)}）`,
        `调教度结算：${(character.Corruption ?? 0).toFixed(1)}%（净变化 ${corruptionDelta >= 0 ? '+' : ''}${corruptionDelta.toFixed(1)}）`,
        `当前关系标签：${character.Relationship || '初识'}`,
        `客观判定状态：${status === 'conquered' ? '已攻略' : status === 'in_progress' ? '互动推进中（尚未达攻略线）' : '未攻略/互动极少'}`,
        snippets.length > 0 ? `【真实已发生互动原文片段】:\n${snippets.join('\n---\n')}` : '',
        historySummaries.length > 0 ? `【已发生历史阶段摘要】:\n${historySummaries.join('\n\n')}` : '',
      ].filter(Boolean).join('\n\n');

      const lengthGuide =
        playedMentions <= 2
          ? '80-220 字（互动极少，务必如实简短概括！）'
          : playedMentions <= 6
          ? '220-480 字'
          : '480-900 字';

      const prompt = `
        你是一个严格基于事实的 Galgame 结算档案审计员。请为角色「${character.Name}」撰写结算回顾。

        ${factualGroundTruth}

        绝对禁令（Anti-Hallucination Rules - MANDATORY）：
        1. **严禁抄写或泄露未发生的剧情大纲、人物初始设定简介、预设轨迹或原著后续桥段！** 只有真正在【真实已发生互动原文片段】和【已发生历史阶段摘要】里出现过的对话与事件才允许写入！
        2. **篇幅按真实互动量自适应**：建议 ${lengthGuide}。互动少就写少，绝不允许为了凑字数而脑补约会、表白、战斗或心理戏！
        3. **关系定位必须与客观判定状态完全一致**：
           - 若为“互动推进中”或“未攻略”，绝不可写成“已被成功攻略”“彻底沦陷”“确定恋爱关系”等虚假结论！
           - 好感度变化幅度必须严格呼应初始 ${baselineAffection.toFixed(1)}% → 结算 ${(character.Affection ?? 0).toFixed(1)}%。
        4. 使用自然克制的中文叙述，严禁“不是……而是……”等 AI 套话。
      `;

      const response = await ai.models.generateContent({
        model,
        contents: prompt,
        config: {
          ...withOptionalTemperature(model, 0.35),
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          maxOutputTokens: 2048,
        }
      });

      const draft = (response.text || "").trim() || `「${character.Name}」暂未生成总结。`;
      const actualCorpus = `${historySummaries.join('\n')}\n${snippets.join('\n')}`;
      const forbiddenPhrases = buildForbiddenFuturePhrases(context?.forbiddenFutureNodes || [], actualCorpus);
      const unconqueredNames = status !== 'conquered' ? [character.Name] : [];

      const { auditedText } = await auditSettlementTextWithAI({
        ai,
        model,
        draftText: draft,
        factualGroundTruth,
        forbiddenPhrases,
        unconqueredNames,
        conqueredCount: status === 'conquered' ? 1 : 0,
        roleLabel: `角色档案「${character.Name}」`,
        targetMaxChars: playedMentions <= 2 ? 260 : 950,
        signal,
      });

      return auditedText || draft;
    }, maxRetries, signal);
  }, signal);
}

export async function generateFinalSettlement(
  templateName: string,
  templateDescription: string,
  characterSummaries: SettlementCharacterInput[] | any[],
  historySummaries: string[],
  preferredModel: string = 'gemini-4-hydrogen',
  signal?: AbortSignal,
  auditMeta?: SettlementAuditMeta
): Promise<{
  generalSummary: string;
  score: number;
  evaluation: string;
  conqueredCount?: number;
  playedTurns?: number;
  auditNote?: string;
}> {
  const normalizedChars: SettlementCharacterInput[] = (Array.isArray(characterSummaries) ? characterSummaries : []).map((c: any) => ({
    name: String(c.name || '未知角色'),
    affection: Number(c.affection) || 0,
    initialAffection: Number(c.initialAffection ?? c.affection ?? 0),
    affectionDelta: Number(c.affectionDelta ?? 0),
    corruption: Number(c.corruption) || 0,
    corruptionDelta: Number(c.corruptionDelta ?? 0),
    interactionCount: Number(c.interactionCount ?? 0),
    status: c.status || (Number(c.affection) >= 60 && Number(c.interactionCount ?? 1) >= 1 ? 'conquered' : Number(c.interactionCount ?? 0) > 0 ? 'in_progress' : 'unconquered'),
    statusLabel: c.statusLabel || '',
    summary: String(c.summary || ''),
  }));

  const inferredPlayedTurns = auditMeta?.playedTurns ?? (historySummaries.length > 0 ? historySummaries.length : 0);
  const totalCharacters = auditMeta?.totalCharacters ?? Math.max(1, normalizedChars.length);

  // Hard Zero-Dialogue Gate: if player hasn't played any dialogue/action turns, NEVER call LLM to hallucinate an 80-point romance report
  if (inferredPlayedTurns <= 0) {
    const zeroEval = computeObjectiveLoveScore({
      playedTurns: 0,
      totalCharacters,
      characters: normalizedChars,
    });
    return {
      generalSummary: `剧本《${templateName}》截至本次结算共完成 0 轮实际对话或互动。\n\n玩家尚未推进任何主线或角色日常事件，所有女性角色好感度仍维持初始设定（均未达到攻略条件），因此暂未形成可评定的攻略轨迹与关系进展。请先在主界面开展对话互动后再进行结算。`,
      score: zeroEval.score,
      evaluation: zeroEval.evaluation,
      conqueredCount: 0,
      playedTurns: 0,
      auditNote: '零互动结算保护：已跳过编造总结并锁定 0 分',
    };
  }

  return runWithModelFallback(preferredModel, async (model, maxRetries) => {
    return fetchWithRetry(async () => {
      const ai = getAI();

      const objectiveBaseline = computeObjectiveLoveScore({
        playedTurns: inferredPlayedTurns,
        totalCharacters,
        characters: normalizedChars,
      });

      const conqueredNames = normalizedChars.filter((c) => c.status === 'conquered').map((c) => c.name);
      const inProgressNames = normalizedChars.filter((c) => c.status === 'in_progress').map((c) => c.name);
      const unconqueredNames = normalizedChars.filter((c) => c.status === 'unconquered').map((c) => c.name);

      const factualGroundTruth = [
        `剧本名称：${templateName}`,
        `实际游玩总回合数：${inferredPlayedTurns} 轮`,
        `客观攻略统计：已攻略 ${objectiveBaseline.conqueredCount} 人（${conqueredNames.join('、') || '无'}）；推进中 ${objectiveBaseline.inProgressCount} 人（${inProgressNames.join('、') || '无'}）；未攻略/无互动 ${objectiveBaseline.unconqueredCount} 人（${unconqueredNames.join('、') || '无'}）`,
        `系统客观基准分：${objectiveBaseline.baseScore} 分（当前阶段封顶上限：${objectiveBaseline.ceiling} 分）`,
        `\n【各角色真实结算数据】\n${normalizedChars
          .map(
            (c) =>
              `- ${c.name}｜状态：${c.status === 'conquered' ? '已攻略' : c.status === 'in_progress' ? '推进中' : '未攻略'}｜实际互动：${c.interactionCount}轮｜好感度：${c.initialAffection.toFixed(1)} -> ${c.affection.toFixed(1)} (${c.affectionDelta >= 0 ? '+' : ''}${c.affectionDelta.toFixed(1)})｜调教：${c.corruption.toFixed(1)}\n  实录总结：${c.summary}`
          )
          .join('\n')}`,
        `\n【已发生剧情阶段历史摘要】\n${historySummaries.join('\n\n')}`,
      ].join('\n');

      const summaryLengthGuide =
        inferredPlayedTurns <= 3
          ? '180-380 字（互动回合较少，切勿编造或抄写剧本设定凑字数）'
          : inferredPlayedTurns <= 10
          ? '400-850 字'
          : '850-1600 字';

      const prompt = `
        你是一个严谨客观的 Galgame 结算总评系统。请**严格仅根据下方真实已发生的数据与历史总结**生成最终结算 JSON。

        ${factualGroundTruth}

        （注：仅作世界观名称参考，**严禁把未在上方历史里发生的剧本背景或未来大纲写成已发生事件**：${templateDescription.slice(0, 140)}）

        要求：
        1. **总评纪要 (generalSummary)**：字数建议 ${summaryLengthGuide}。
           - 只回顾【已发生剧情阶段历史摘要】与【各角色真实结算数据】中确实发生过的事件和玩家选择倾向；
           - 明确区分“已攻略角色”与“尚未攻略/未互动角色”，**严禁将未攻略或低好感角色说成已攻略或收入后宫**；
           - 严禁脑补未发生过的约会、战斗、表白或剧情大纲后续内容；禁用“不是……而是……”等 AI 套话。
        2. **恋爱能力评分 (score)**：0-100 整数。
           - 必须在系统客观基准分 ${objectiveBaseline.baseScore} 分附近给出合理评价，**绝对不得超过当前阶段合理上限 ${objectiveBaseline.ceiling} 分**！
           - 若当前已攻略人数为 0，评分必须低于 60 分；若互动回合很少，评分必须保持在低位。
        3. **简短评价 (evaluation)**：4 到 8 个字，严格匹配当前实际攻略成果（如尚未攻略不可给“后宫之王/情圣”）。

        输出格式：JSON。
      `;

      const response = await ai.models.generateContent({
        model,
        contents: prompt,
        config: {
          ...withOptionalTemperature(model, 0.35),
          responseMimeType: "application/json",
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              generalSummary: { type: Type.STRING },
              score: { type: Type.NUMBER },
              evaluation: { type: Type.STRING }
            },
            required: ["generalSummary", "score", "evaluation"]
          }
        }
      });

      const parsed = parseJsonSafely(response.text || "{}");
      const calibrated = computeObjectiveLoveScore({
        playedTurns: inferredPlayedTurns,
        totalCharacters,
        characters: normalizedChars,
        aiScoreCandidate: Number(parsed?.score),
        aiEvaluationCandidate: parsed?.evaluation,
      });

      const actualCorpus = `${historySummaries.join('\n')}\n${auditMeta?.actualPlayedExcerpt || ''}\n${normalizedChars.map((c) => c.summary).join('\n')}`;
      const forbiddenPhrases = buildForbiddenFuturePhrases(auditMeta?.forbiddenFutureNodes || [], actualCorpus);

      const { auditedText, fixedIssues } = await auditSettlementTextWithAI({
        ai,
        model,
        draftText: String(parsed?.generalSummary || ''),
        factualGroundTruth,
        forbiddenPhrases,
        unconqueredNames: [...unconqueredNames, ...inProgressNames],
        conqueredCount: calibrated.conqueredCount,
        roleLabel: '最终总评纪要 (General Summary)',
        targetMaxChars: inferredPlayedTurns <= 3 ? 450 : 1750,
        signal,
      });

      return {
        generalSummary: auditedText || String(parsed?.generalSummary || ''),
        score: calibrated.score,
        evaluation: calibrated.evaluation,
        conqueredCount: calibrated.conqueredCount,
        playedTurns: inferredPlayedTurns,
        auditNote:
          fixedIssues.length > 0
            ? `已拦截并修正 ${fixedIssues.length} 处疑似大纲泄露/AI幻觉，评分已按实发互动校准`
            : '已通过反幻觉核查 • 仅依据已发生剧情与真实好感增量结算',
      };
    }, maxRetries, signal);
  }, signal);
}

export async function updateBiographies(
  gameState: GameState,
  history: any[],
  preferredModel: string = 'gemini-4-hydrogen',
  signal?: AbortSignal
): Promise<GameState> {
  return runWithModelFallback(preferredModel, async (model, maxRetries) => {
    return fetchWithRetry(async () => {
      const ai = getAI();
      // CRITICAL: Strip Main_Plot, Plot_Outline, Plot_Trajectory, and nested gameState from history
      // so biography updates NEVER leak unvisited plot outline events into character profiles!
      const realityOnlyState = stripStateForRealityOnly(gameState);
      const cleanRecentHistory = sanitizeHistoryForRealityPrompt(history, 10);

      const prompt = `
        Galgame引擎。严格基于【真实已发生历史】更新人物简介、重要经历与阶段性表层议程（Active_Agenda）。
        
        当前在场与角色实际状态: ${JSON.stringify(realityOnlyState)}
        最近已发生的真实剧情历史: ${JSON.stringify(cleanRecentHistory)}
        
        核心铁律（反幻觉、防剧透与底层锚点只读锁）：
        1. **只能根据上方“最近已发生的真实剧情历史”中确确实实发生过的互动**，微调更新主角或**确实在近期历史中出场过的角色**的 "Bio"、新增 "Important_Experiences" 以及如有策略变化时追加 "Active_Agenda"。
        2. **底层锚点只读红线**：每位角色的 \`Core_Motivation\`（底层动机）与 \`Core_Secret\`（底层唯一底牌）已永久锁定，改写 \`Bio\` 或更新 \`Active_Agenda\` 时**绝对不能推翻、篡改或编造新秘密顶替既有底层因果**，只能顺着既有因果追加本阶段策略变化（如“表面试探 -> 转为暗中观察”）。
        3. **严禁脑补未发生事件、严禁提前剧透或写入任何未来大纲剧情/原著后续设定！**
        4. 若某位角色在上方近期历史中**从未出场或未发生重要转折**，请保持其档案不变，**不要**将其放入输出数组中！
        5. 重要经历只能增加新发生的真实条目，严禁删除旧经历。
        
        输出格式：JSON (仅包含发生真实变化的增量更新字段)。
      `;
      const response = await ai.models.generateContent({
        model,
        contents: prompt,
        config: {
          ...withOptionalTemperature(model, 0.35),
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              Protagonist: {
                type: Type.OBJECT,
                properties: {
                  Name: { type: Type.STRING },
                  Bio: { type: Type.STRING },
                  Important_Experiences: { type: Type.ARRAY, items: { type: Type.STRING } }
                }
              },
              Characters: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    Name: { type: Type.STRING },
                    Bio: { type: Type.STRING },
                    Important_Experiences: { type: Type.ARRAY, items: { type: Type.STRING } },
                    Active_Agenda: { type: Type.STRING }
                  },
                  required: ["Name"]
                }
              }
            }
          }
        }
      });
      const rawUpdated = parseJsonSafely(response.text || "{}");
      const filtered = filterBiographyUpdateHallucinations(rawUpdated, gameState, history);
      if (Array.isArray(filtered?.Characters)) {
        filtered.Characters = filtered.Characters.map((uChar: any) => {
          const orig = (gameState.Characters || []).find((c) => c.Name === uChar.Name);
          if (!orig) return uChar;
          const safeMerged = mergeCharacterAnchorAndAgenda(orig, { Active_Agenda: uChar.Active_Agenda }, { day: gameState.Day || 1 });
          return {
            ...uChar,
            Core_Motivation: safeMerged.Core_Motivation,
            Core_Secret: safeMerged.Core_Secret,
            Core_Anchor_Locked: safeMerged.Core_Anchor_Locked,
            Core_Secret_Revealed: safeMerged.Core_Secret_Revealed,
            Core_Secret_Revealed_Day: safeMerged.Core_Secret_Revealed_Day,
            Active_Agenda: safeMerged.Active_Agenda,
            Agenda_History: safeMerged.Agenda_History,
          };
        });
      }
      return filtered;
    }, maxRetries, signal);
  }, signal);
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
    sentTxtFile?: ChatTxtAttachment;
    sentTransfer?: { amount: number; note?: string };
  }
): Promise<{
  narrative: string;
  replyText?: string;
  replyStickerId?: string;
  replyTxtFile?: ChatTxtAttachment;
  transferToPlayer?: { amount: number; note?: string };
  returnedPlayerTransfer?: boolean;
  minutesElapsed?: number;
  noReply?: boolean;
  noReplyReason?: string;
  appointmentNotice?: string;
  updatedState: Partial<GameState>;
}> {
  const matchedShortTarget = (gameState.Characters || []).find(
    (c) => resolveEntityIndex([c], targetCharacter) >= 0
  );
  if (matchedShortTarget && isCharacterDead(matchedShortTarget)) {
    throw Object.assign(
      new Error(`${matchedShortTarget.Name} 已在剧情中死亡（${matchedShortTarget.Death_Reason || '已故'}），无法进行当面、通话或信息交互。`),
      { status: 400 }
    );
  }

  const modeKey: 'message' | 'call' | 'click' =
    interactionType === 'call' ? 'call' : interactionType === 'message' ? 'message' : 'click';

  let phoneColdToneHint = '';
  if ((modeKey === 'call' || modeKey === 'message') && matchedShortTarget) {
    const avail = evaluatePhoneAvailability(
      matchedShortTarget,
      gameState,
      modeKey,
      (extraOptions?.sessionTranscript?.length || 0) + (userInput?.length || 0)
    );
    if (!avail.allowedToOpen) {
      throw Object.assign(new Error(avail.noticeText || '当前无法发起通话或发送信息。'), { status: 400 });
    }
    if (!avail.canReply) {
      const clockNoReply = resolveTurnClock({
        prevState: gameState,
        rawSaveData: { Minutes_Elapsed: modeKey === 'call' ? 2 : 1 },
        narrative: avail.noticeText || '',
        userInput,
        isShortDialogue: true,
        interactionType: modeKey,
        maxElapsedMinutes: 2,
      });
      return {
        narrative: avail.noticeText || '对方暂时没有回复。',
        replyText: '',
        minutesElapsed: clockNoReply.Time_Spent,
        noReply: true,
        noReplyReason: avail.reason,
        updatedState: {
          Day: clockNoReply.Day,
          Year: clockNoReply.Year,
          Month: clockNoReply.Month,
          DayOfMonth: clockNoReply.DayOfMonth,
          Weekday: clockNoReply.Weekday,
          CalendarLabel: clockNoReply.CalendarLabel,
          Festival: clockNoReply.Festival,
          Calendar_Event: clockNoReply.Calendar_Event,
          Hour: clockNoReply.Hour,
          Minute: clockNoReply.Minute,
          Time: clockNoReply.Time,
          Time_Spent: clockNoReply.Time_Spent_Label,
          Minutes_Elapsed: clockNoReply.Time_Spent,
          Location: gameState.Location,
        },
      };
    }
    if (avail.coldReplyOnly) {
      phoneColdToneHint = `\n【对方当前心情不佳提示】${avail.noticeText} 本轮请回复得简短、冷淡、带着情绪或敷衍，切勿突然热情！`;
    }
  }

  const sentSticker = modeKey === 'message' ? getStickerById(extraOptions?.stickerId) : undefined;
  const sessionTranscript = Array.isArray(extraOptions?.sessionTranscript)
    ? extraOptions!.sessionTranscript.slice(-16)
    : [];

  return runWithModelFallback(preferredModel, async (model, maxRetries) => {
    return fetchWithRetry(async () => {
      const ai = getAI();
      const shortStyleHint = resolveWritingStyleInstruction(
        gameState.Settings?.WritingStyle,
        gameState.Settings?.CustomWritingStyle
      );
      const isEventShort = gameState.Narrative_Mode === 'event' || gameState.Settings?.NarrativeMode === 'event';
      const shortOutlineSlice = !isEventShort && plotMode && gameState.Plot_Outline
        ? extractRelevantPlotOutlineSlice(gameState.Plot_Outline, Number(gameState.Current_Plot_Index) || 0, Math.max(1, (gameState.Main_Plot || []).length), 1600)
        : isEventShort && gameState.World_Lore
        ? `${gameState.World_Lore.slice(0, 1200)}${(gameState.World_Events || []).some(e => e.status === 'foreshadowed' || e.status === 'triggered') ? `\n【潜伏事件线索参考】\n${(gameState.World_Events || []).filter(e => e.status === 'foreshadowed' || e.status === 'triggered').slice(0, 4).map(e => `- ${e.title}：${e.foreshadowHint || e.summary.slice(0, 70)}`).join('\n')}` : ''}`
        : '';
      const shortTargetObjs = (gameState.Characters || []).filter((c) => resolveEntityIndex([c], targetCharacter) >= 0);
      const shortDynamic = buildCharacterDynamicGuidance(gameState, shortTargetObjs, userInput);
      const shortCal = resolveStateCalendar(gameState);
      const canonBlock = buildImmutableCanonBlock(gameState);
      const recentHistoryDigest = formatCompactHistorySlice(history, 14);
      const targetPersonaBlock = matchedShortTarget
        ? `【目标人物口吻与人设锚点】\n- 姓名：${matchedShortTarget.Name}（${matchedShortTarget.Age ? `${matchedShortTarget.Age}岁` : '年龄未知'}）\n- 身份与当前关系：${matchedShortTarget.Identity || '未注明'} ｜ ${matchedShortTarget.Relationship || '熟人'}\n- 性格特质：${matchedShortTarget.Personality || '自然真实'}\n- 好感度/调教度：${Number(matchedShortTarget.Affection ?? 0).toFixed(1)}% / ${Number(matchedShortTarget.Corruption ?? 0).toFixed(1)}%\n- 近期状态与经历：${matchedShortTarget.Current_Status || ''} ${matchedShortTarget.Recent_Experiences || ''}`.trim()
        : '';
      const sessionTranscriptText = sessionTranscript.length > 0
        ? sessionTranscript
            .map((t) => {
              const st = t.stickerId ? getStickerById(t.stickerId) : undefined;
              const stickerPart = st ? ` [发送表情包:${st.label}(${st.caption})]` : '';
              return `${t.speaker === 'player' ? (gameState.Protagonist?.Name || '主角') : targetCharacter}：${t.text || ''}${stickerPart}`;
            })
            .join('\n')
        : '（本轮为本次互动开场第一句）';

      const stickerGuideBlock = modeKey === 'message'
        ? `\n【手机聊天可用表情包词典（共10个，请精准理解玩家所发表情包的潜台词，并可选择回复其中1个作为 Reply_Sticker_Id）】\n${formatStickerPromptGuide()}\n`
        : '';

      const sentTxtFile = modeKey === 'message' ? extraOptions?.sentTxtFile : undefined;
      const sentTransfer =
        modeKey === 'message' &&
        extraOptions?.sentTransfer &&
        Number.isFinite(Number(extraOptions.sentTransfer.amount)) &&
        Number(extraOptions.sentTransfer.amount) > 0
          ? {
              amount: Math.round(Number(extraOptions.sentTransfer.amount)),
              note: String(extraOptions.sentTransfer.note || '').trim(),
            }
          : undefined;

      const sentStickerPromptLine = sentSticker
        ? `\n【玩家本条信息附带/发送了表情包】${sentSticker.id}｜【${sentSticker.label}】(${sentSticker.emoji} "${sentSticker.caption}") —— 语义：${sentSticker.meaning}。回复时请自然接住这个表情包的情绪（如傲娇赌气要哄、送奶茶邀约要表态、摸摸头安慰会软化等），严禁机械照抄“你发了一个表情包”。`
        : '';

      const sentTxtPromptLine = sentTxtFile
        ? `\n【玩家本条信息向你发送了 TXT 文档${sentTxtFile.isEvidence ? '（关键证据/资料）' : ''}】\n- 文件名：${sentTxtFile.fileName}\n- 简介摘要：${sentTxtFile.summary}\n- 正文内容：\n${String(sentTxtFile.content || sentTxtFile.summary || '').slice(0, 1200)}\n请务必认真阅读这份文件的内容与证据分量，结合你们当前关系和剧情脉络做出贴合人设的真实反应（例如震惊、核实真伪、感谢、商讨对策、辩解或进一步提供线索）。`
        : '';

      const sentTransferPromptLine = sentTransfer
        ? `\n【玩家本条信息直接向你转账】金额：¥${sentTransfer.amount.toLocaleString()}${sentTransfer.note ? `（备注：“${sentTransfer.note}”）` : ''}。\n请结合你的人设、家境与好感关系做出真实反应：可以自然收下并回应（开心/害羞/打趣/调侃/记账），如果人设骄傲、关系疏离或觉得不能收这笔钱，也可在聊天中明确拒绝退回，并在 JSON 中设置 \`"Return_Transfer": true\`（系统会自动将 ¥${sentTransfer.amount.toLocaleString()} 原路退还主角）。`
        : '';

      const modeRequirements =
        modeKey === 'message'
          ? `
        【交互模式：手机微信/信息实时聊天（单轮回复）】
        1. 叙事/消息内容（[NARRATIVE] 与 JSON 的 "Reply_Text"）：
           - 只输出「${targetCharacter}」发回来的**真实手机聊天文字**（1～3句自然短句，总计 10～95 字，像真人打字发微信一样有呼吸感与标点习惯）。
           - **绝对禁止**第三人称旁白、**绝对禁止**描写环境风景或外貌衣着、**绝对禁止**“她看着手机嘴角勾起一抹弧度”之类小说旁白，更禁止凑字数！
           - 性格、语气、打字习惯（高冷少字、傲娇口是心非、温柔关心、爱用波浪号/省略号或直白干脆）必须 100% 符合她的人设和当前好感关系！
        2. 表情包互动：
           - 结合上面 10 个表情包语义，在 JSON 中填 "Reply_Sticker_Id"：如果想回发一个表情包让聊天更鲜活（尤其玩家斗图、撒娇、赌气或邀约时），填对应的精确 ID（如 "sticker_shy"），不想发表情包则填 ""。
        3. **信息中互发 TXT 文件（证据/资料/记录）**：
           - 若剧情需要你向主角发送一份资料、证据、调查记录、合同、清单、笔记或情报（或者主角向你索要相关文件），请在 JSON 中填入：
             \`"Txt_File_To_Player": { "fileName": "文件名.txt", "title": "简洁标题", "summary": "1~2句简介描述", "content": "简洁要点说明（不必冗长，有简介描述即可）", "isEvidence": true/false }\`
           - 若本轮不需要发送文件，则省略或填 null。
        4. **信息中互相直接转账**：
           - 若你在对话中决定直接给主角转账（例如报销费用、给零花钱/生活费、发红包、还钱、借钱、合作分成或悬赏报酬，且金额必须符合你的身份财力与世界观物价表！），请在 JSON 中填入：
             \`"Transfer_To_Player": { "amount": 正整数金额, "note": "简短转账备注" }\`
           - 若主角刚给你转账而你决定拒收/退还，请填 \`"Return_Transfer": true\`；正常收下则填 false 或省略。
           - 若本轮没有转账行为，不要填 "Transfer_To_Player"。
        5. 时间与地点铁律（极其重要！）：
           - 发几条微信只耗时 **1 到 3 分钟**（"Minutes_Elapsed" 必须是 1～3 之间的整数，绝对不得超过 ${SHORT_DIALOGUE_MAX_MINUTES.message} 分钟）！
           - **哪怕聊天内容里约好了“下午两点见面”“今晚八点吃饭”，也只是口头约定，当前游戏时间绝不准跳到下午两点，Hour 与 Location 严禁修改！**`
          : modeKey === 'call'
            ? `
        【交互模式：实时语音通话（你一句我一句逐轮对白，直到玩家主动挂断）】
        当前本次通话已经说过的内容：
        ${sessionTranscriptText}

        1. 叙事/语音内容（[NARRATIVE] 与 JSON 的 "Reply_Text"）：
           - 必须**紧接上面通话最新一句话**作出即时、自然的听筒回音！
           - **减少多余旁白**：**禁止大段环境描写、禁止外貌衣着罗列、禁止心理总结凑字数！** 90% 以上内容必须是「${targetCharacter}」直接说出口的口语台词（约 15～90 字）；如有必要，仅允许穿插一句不超过 12 字的轻声声音/呼吸提示（如 \`（电话那头轻笑了一声）\` 或 \`（翻书声顿住）\`）。
           - **死锁性格与人设口吻**：用词、停顿、称呼、强势或羞怯程度必须严格匹配她的性格、身份、与主角的关系及当前好感/调教值！
        2. 时间与地点铁律（极其重要！）：
           - 本句语音回合只耗时 **1 到 3 分钟**（"Minutes_Elapsed" 必须是 1～3 之间的整数，绝不准借电话内容把时钟跳到下午两点或晚上，也绝不准更改主角当前物理 Location！）`
            : `
        【交互模式：当面简短交流（硬上限 ${SHORT_DIALOGUE_MAX_MINUTES.click} 分钟）】
        1. 叙事：生成一段生动紧凑的当面互动描写与对白（60～180 字），遵循选定文风与去AI味规则，严禁空洞总结和硬塞威压调教。
        2. 时间要求："Minutes_Elapsed" 为 **2 到 15 之间的整数分钟**，不可虚高跨时段跳表。`;

      const existingApptsWithTarget = (gameState.World_Events || []).filter(
        (e) =>
          e &&
          (e.eventArchetype === 'appointment' || /约定|邀约|见面|赴约/.test(e.title)) &&
          e.status !== 'completed' &&
          e.status !== 'abolished' &&
          (
            (e.attendees || []).some((n) => normEntityKey(n) === normEntityKey(targetCharacter)) ||
            (e.involvedCharacters || []).some((n) => normEntityKey(n) === normEntityKey(targetCharacter)) ||
            normEntityKey(e.title).includes(normEntityKey(targetCharacter))
          )
      );
      const existingApptsBlock = existingApptsWithTarget.length > 0
        ? `\n【你与主角当前已定下的约定（若对话中商量推迟/改期或取消，请参考对应 eventId）】\n${existingApptsWithTarget
            .map((e) => `- eventId="${e.id}"｜${e.timeWindowText || `第${e.conditions?.minDay ?? '?'}天`}｜地点：${e.location || '未定'}｜${e.title}`)
            .join('\n')}\n`
        : '';

      const prompt = `
        Galgame引擎。短时互动。
        [MANDATORY: 你必须严格遵循《去AI味、去嘉豪味与真实人物性格协议》进行生成。]
        ${shortStyleHint}
        ${targetPersonaBlock}
        ${shortDynamic.guidanceText ? `\n【人物关系与分寸约束】\n${shortDynamic.guidanceText}\n` : ''}
        ${canonBlock ? `\n${canonBlock}\n` : ''}
        ${existingApptsBlock}
        ${stickerGuideBlock}
        互动方式：${modeKey === 'message' ? '手机发信息' : modeKey === 'call' ? '实时语音通话' : '当面交流'}。角色：${targetCharacter}。
        玩家本轮输入：${userInput}${sentStickerPromptLine}${sentTxtPromptLine}${sentTransferPromptLine}${phoneColdToneHint}
        ${sessionTranscript.length > 0 && modeKey === 'message' ? `\n最近聊天上下文：\n${sessionTranscriptText}` : ''}
        ${gameState.Settings?.RealityMode ? `[REALITY MODE: 现实模式已开启，日常寒暄好感/调教微调极其克制（日常闲聊好感+0.0~+0.3，调教保持+0.0）。]` : ''}
        当前精确时间：第 ${gameState.Day || 1} 天（${shortCal.CalendarLabel}${shortCal.Festival ? ` · ${shortCal.Festival}` : ''}） ${String(gameState.Hour ?? 8).padStart(2, '0')}:${String(gameState.Minute ?? 0).padStart(2, '0')} (${gameState.Time || '上午'})
        当前主角所在地点：${gameState.Location || '未知地点'}
        当前状态: ${JSON.stringify(stripStateForAI(gameState))}
        最近主线剧情脉络（防吃书参考）:
        ${recentHistoryDigest}
        ${shortOutlineSlice ? `${isEventShort ? '世界观与暗流参考' : '剧情大纲人物关系与阶段参考'}：\n${shortOutlineSlice}` : ''}
        ${modeRequirements}

        状态更新与约定同步要求：
        - 微调目标角色的 Affection, Corruption（日常寒暄保持 +0.0）, Status（当面设为 'Active'，远程信息/通话维持原状或 'Active'；已故人物绝对保持 'Dead'）, Recent_Experiences, Inter_Relationships。
        - 更新角色属性必须在 "Characters" 数组中带 "Name" 字段；未变动的角色和主角外貌衣着无需冗长重填。
        - 数值支持一位小数；日常聊天/通话不要突然暴涨，保持贴合语义的细微变动（如 +0.1 ~ +0.5，或无变动）。
        - 若为手机发信息或语音通话，JSON 中**不要**改动主角的 "Location"。
        - **约定事件同步（Appointment_Action，极其重要！严禁重复/幻觉/平移过去约会）**：
          * 仅当本次聊天/通话中双方**明确提出并达成一致**新的未来见面/对话/约会时间时（当天稍后时间如现在6点约8点、中午12点约晚上8点，或约明天/周几），填入 \`"Appointment_Action": { "action": "create", "agreed": true, "title": "如：与${targetCharacter}见面聊聊", "dayText": "如：今天/明天/周二（没明确说天数可留空，系统会按最近未来时间自动计算）", "timeText": "如：8点/下午2点半/上午9点", "location": "约定地点", "purpose": "明确写出本次邀约的原因与目的（必填，防止与其他约会混淆）" }\`。
          * 若双方商量好**推迟/提前/改期**上面已有的约定，填入 \`"Appointment_Action": { "action": "reschedule", "agreed": true, "eventId": "对应eventId", "dayText": "新日期", "timeText": "新时间如：1点", "location": "新地点（不变可留空）", "reason": "改期原因" }\`。
          * 若双方商量好**取消**上面已有的约定且对方同意，填入 \`"Appointment_Action": { "action": "cancel", "agreed": true, "eventId": "对应eventId", "reason": "取消原因" }\`。
          * 若本次对话**没有明确约新时间**、仅回忆已发生过的旧约、或对方拒绝了邀约，**必须填 \`"Appointment_Action": { "action": "none" }\`**（绝不可凭空编造未提及的邀约，也绝不可把已发生的旧约平移到未来！）。
        ${!isEventShort && plotMode && gameState.Main_Plot ? `- 剧情模式：严格贴合主线与大纲中该角色当前的关系立场与动机。` : ''}

        输出格式：[NARRATIVE] 对话或消息内容 [JSON_DATA] \`\`\`json { "Reply_Text": "...", ${modeKey === 'message' ? '"Reply_Sticker_Id": "", "Txt_File_To_Player": null, "Transfer_To_Player": null, "Return_Transfer": false, ' : ''}"Minutes_Elapsed": 2, "Appointment_Action": { "action": "none" }, "Characters": [...] } \`\`\`
      `;

      const response = await ai.models.generateContent({
        model,
        contents: prompt,
        config: {
          systemInstruction: SYSTEM_INSTRUCTION,
          ...withOptionalTemperature(model, 0.88),
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          safetySettings: [{ category: HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT, threshold: HarmBlockThreshold.BLOCK_NONE }],
        },
      });

      const text = response.text || "";
      const narrativeMatch = text.match(/\[NARRATIVE\]([\s\S]*?)(?=\[JSON_DATA\]|```json)/i);
      let narrative = stripNarrativeArtifacts(narrativeMatch ? narrativeMatch[1].trim() : text.split(/```json/i)[0].trim());
      const jsonMatch = text.match(/```json\s*([\s\S]*?)\s*```/i);
      let updatedState: Partial<GameState> = {};
      if (jsonMatch?.[1]) {
        try {
          updatedState = parseJsonSafely(jsonMatch[1]);
        } catch {
          updatedState = {};
        }
      }

      const rawReplyText = typeof (updatedState as any).Reply_Text === 'string'
        ? String((updatedState as any).Reply_Text).trim()
        : '';
      if ((modeKey === 'call' || modeKey === 'message') && rawReplyText && (!narrative || narrative.length < rawReplyText.length * 0.4)) {
        narrative = rawReplyText;
      }

      // Preserve crisp spoken/chat tone without padding narration for call/message; still polish click mode
      if (modeKey === 'click') {
        narrative = await deAIPolishProse(ai, model, narrative, {
          contextSummary: `与${targetCharacter}的当面简短互动`,
          eraTone: gameState.Novel_Info ? `贴合《${gameState.Novel_Info.name}》原著语境与人物口吻` : '自然真实、有真人对话感的口语小说风',
          writingStyleInstruction: shortStyleHint,
          dynamicGuidance: shortDynamic.guidanceText,
          signal,
        });
      } else {
        // Strip leading character name prefix if model echoed "苏糖："
        const nameEsc = targetCharacter.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        narrative = narrative.replace(new RegExp(`^${nameEsc}\\s*[:：]\\s*`), '').trim();
      }
      narrative = auditAndSanitizeHonorifics(narrative, gameState, userInput);

      const validatedReplySticker =
        modeKey === 'message'
          ? getStickerById((updatedState as any).Reply_Sticker_Id || (updatedState as any).replyStickerId)?.id
          : undefined;
      if (modeKey === 'message' && !narrative && validatedReplySticker) {
        const stObj = getStickerById(validatedReplySticker);
        narrative = stObj ? `[发送表情包：${stObj.label}]` : '';
      }

      const rawElapsedShort = Number((updatedState as any).Minutes_Elapsed ?? (updatedState as any).Time_Spent);
      const maxForTurn = modeKey === 'message' ? 5 : modeKey === 'call' ? 4 : SHORT_DIALOGUE_MAX_MINUTES.click;
      const clockShort = resolveTurnClock({
        prevState: gameState,
        rawSaveData: {
          ...updatedState,
          Minutes_Elapsed: Number.isFinite(rawElapsedShort) && rawElapsedShort >= 1 ? rawElapsedShort : undefined,
        },
        narrative,
        userInput,
        isShortDialogue: true,
        interactionType: modeKey,
        maxElapsedMinutes: maxForTurn,
      });

      const cleanUpdated: Partial<GameState> = { ...updatedState };
      delete (cleanUpdated as any).Reply_Text;
      delete (cleanUpdated as any).Reply_Sticker_Id;
      delete (cleanUpdated as any).replyStickerId;
      if (modeKey === 'call' || modeKey === 'message') {
        // Remote communication must never warp protagonist's physical location
        cleanUpdated.Location = gameState.Location;
      }
      let shortAffDelta = 0;
      if (Array.isArray(cleanUpdated.Characters)) {
        const existingChars = Array.isArray(gameState.Characters) ? gameState.Characters : [];
        cleanUpdated.Characters = cleanUpdated.Characters
          .filter((c: any) => c && c.Name && !isSameAsProtagonist(c, gameState.Protagonist))
          .map((c: any, idx: number) => {
            const existingIdx = resolveEntityIndex(existingChars, c.Name, c.Aliases);
            const existingChar = existingIdx >= 0 ? existingChars[existingIdx] : undefined;
            if (existingChar) {
              const prevAff = Number(existingChar.Affection ?? 0);
              const nextAff = Number(c.Affection ?? prevAff);
              if (Number.isFinite(nextAff) && Number.isFinite(prevAff)) {
                shortAffDelta += nextAff - prevAff;
              }
            }
            const resolvedOrigin = existingChar?.Character_Origin ?? c.Character_Origin;
            if (
              existingChar &&
              (resolvedOrigin === 'initial' ||
                (resolvedOrigin !== 'dynamic' &&
                  typeof existingChar.Age === 'number' &&
                  Number.isFinite(existingChar.Age) &&
                  existingChar.Age >= 12))
            ) {
              return {
                ...c,
                Character_Origin: resolvedOrigin,
                Initial_Age: existingChar.Initial_Age ?? existingChar.Age,
                Age: existingChar.Age,
                Birthday: existingChar.Birthday,
                Birth_Month: existingChar.Birth_Month,
                Birth_Day: existingChar.Birth_Day,
                Birth_Year: existingChar.Birth_Year,
                Last_Aged_Year: existingChar.Last_Aged_Year,
              };
            }
            return normalizeCharacterAgeAndBirthday(
              { ...c, Character_Origin: resolvedOrigin || 'dynamic' },
              clockShort,
              idx + 1,
              false,
              gameState.Protagonist?.Age
            );
          });
      }
      if (Array.isArray(cleanUpdated.SecondaryCharacters)) {
        cleanUpdated.SecondaryCharacters = cleanUpdated.SecondaryCharacters.filter(
          (s: any) => s && s.Name && !isSameAsProtagonist(s, gameState.Protagonist)
        );
      }

      // Smoothly maintain Charm & Intelligence during short messages/calls (prevent LLM oscillation)
      const shortFlags: Record<string, any> = {
        ...(gameState.Plot_Flags || {}),
        ...(cleanUpdated.Plot_Flags || {}),
      };
      const baseShortProt = {
        ...(gameState.Protagonist || {}),
        ...(cleanUpdated.Protagonist || {}),
      } as any;
      const shortAbilityProg = evaluateCharmAndIntelligenceProgression({
        prevState: gameState,
        nextFlags: shortFlags,
        protagonist: baseShortProt,
        characters: Array.isArray(cleanUpdated.Characters) ? cleanUpdated.Characters : gameState.Characters,
        userInput,
        narrative,
        elapsedMinutes: clockShort.Time_Spent,
        netAffectionDelta: shortAffDelta,
        stamina: Number(baseShortProt.Stamina ?? gameState.Player_Stats?.Stamina ?? 90),
        statusScore: Number(baseShortProt.StatusScore ?? gameState.Player_Stats?.Status ?? 85),
        isShortDialogue: true,
      });
      cleanUpdated.Plot_Flags = shortFlags;
      if (cleanUpdated.Protagonist || cleanUpdated.Player_Stats || shortAbilityProg.charmDelta !== 0) {
        cleanUpdated.Protagonist = {
          ...(gameState.Protagonist || {}),
          ...(cleanUpdated.Protagonist || {}),
          Charm: shortAbilityProg.charm,
          Intelligence: shortAbilityProg.intelligence,
          Wisdom: shortAbilityProg.intelligence,
        } as any;
        cleanUpdated.Player_Stats = {
          ...(gameState.Player_Stats || { Charm: 50, Intelligence: 50, Strength: 10 }),
          ...(cleanUpdated.Player_Stats || {}),
          Charm: shortAbilityProg.charm,
          Intelligence: shortAbilityProg.intelligence,
        };
      }

      const rawApptAction = (cleanUpdated as any).Appointment_Action || (cleanUpdated as any).appointmentAction;
      delete (cleanUpdated as any).Appointment_Action;
      delete (cleanUpdated as any).appointmentAction;

      let appointmentNotice: string | undefined;
      const structuredApptList: AppointmentMutationInput[] =
        rawApptAction && typeof rawApptAction === 'object' && rawApptAction.action && rawApptAction.action !== 'none'
          ? [{
              action: rawApptAction.action,
              agreed: rawApptAction.agreed !== false,
              eventId: rawApptAction.eventId,
              partnerName: rawApptAction.partnerName || targetCharacter,
              title: rawApptAction.title,
              dayText: rawApptAction.dayText,
              timeText: rawApptAction.timeText,
              location: rawApptAction.location,
              reason: rawApptAction.reason,
            }]
          : [];

      const apptSync = syncAppointmentsFromDialogue({
        state: {
          ...gameState,
          Day: clockShort.Day,
          Year: clockShort.Year,
          Month: clockShort.Month,
          DayOfMonth: clockShort.DayOfMonth,
          Weekday: clockShort.Weekday,
          Hour: clockShort.Hour,
          Minute: clockShort.Minute,
        },
        activeEvents: Array.isArray(gameState.World_Events) ? gameState.World_Events : [],
        abolishedEvents: Array.isArray(gameState.Abolished_Events) ? gameState.Abolished_Events : [],
        completedEvents: Array.isArray(gameState.Completed_Events) ? gameState.Completed_Events : [],
        userInput,
        characterReply: narrative,
        partnerName: targetCharacter,
        sessionTranscriptText,
        structuredMutations: structuredApptList,
      });

      if (apptSync.changed) {
        const syncedShortEvents = syncEventsWithWorldLocations(
          apptSync.activeEvents,
          gameState.World_Zones,
          gameState.World_Locations,
          gameState.World_Lore || ''
        );
        cleanUpdated.World_Events = syncedShortEvents.events;
        cleanUpdated.Abolished_Events = apptSync.abolishedEvents;
        if (syncedShortEvents.zones.length > 0) cleanUpdated.World_Zones = syncedShortEvents.zones;
        if (syncedShortEvents.locations.length > 0) cleanUpdated.World_Locations = syncedShortEvents.locations;
        if (apptSync.clearedFlagKeys.length > 0) {
          const nextShortFlags = { ...(cleanUpdated.Plot_Flags || gameState.Plot_Flags || {}) };
          for (const fk of apptSync.clearedFlagKeys) delete nextShortFlags[fk];
          cleanUpdated.Plot_Flags = nextShortFlags;
        }
        if (apptSync.notices.length > 0) {
          appointmentNotice = apptSync.notices.join('；');
        }
      }

      const combinedShortText = [sessionTranscriptText, userInput, narrative].filter(Boolean).join('\n');
      if (/(?:准假|批假|假条|批准请假|同意.*请假|不用来上课)/.test(combinedShortText)) {
        cleanUpdated.Plot_Flags = {
          ...(cleanUpdated.Plot_Flags || {}),
          [`Excused_Day_${clockShort.Day}`]: true,
        };
      }

      // Parse & validate character-sent TXT file and direct money transfers in message mode
      let replyTxtFile: ChatTxtAttachment | undefined;
      let transferToPlayer: { amount: number; note?: string } | undefined;
      let returnedPlayerTransfer = false;

      if (modeKey === 'message') {
        const rawTxt = (cleanUpdated as any).Txt_File_To_Player || (cleanUpdated as any).txtFileToPlayer;
        if (rawTxt && typeof rawTxt === 'object' && (rawTxt.fileName || rawTxt.title || rawTxt.summary || rawTxt.content)) {
          const safeFileName = sanitizeTxtFileName(String(rawTxt.fileName || rawTxt.title || `${targetCharacter}发送的资料`));
          const cleanTitle = stripTxtExtension(String(rawTxt.title || safeFileName));
          const summary = String(rawTxt.summary || rawTxt.description || rawTxt.content || `${targetCharacter}发送的文本资料`).trim().slice(0, 260);
          const isEv = Boolean(rawTxt.isEvidence) || /证据|账本|流水|合同|协议|密信|档案|调查|笔录|情报/.test(`${cleanTitle} ${summary}`);
          const content = buildConciseTxtContent({
            title: cleanTitle,
            description: summary,
            source: `${targetCharacter}通过信息发送`,
            isEvidence: isEv,
            existingContent: typeof rawTxt.content === 'string' && rawTxt.content.trim().length >= 8 ? rawTxt.content.trim() : undefined,
          });
          replyTxtFile = {
            type: 'txt',
            fileName: safeFileName,
            title: cleanTitle,
            summary,
            content,
            itemName: safeFileName,
            isEvidence: isEv,
            source: `${targetCharacter}发送`,
          };
          const receivedItem = chatTxtAttachmentToItem(replyTxtFile, `${targetCharacter}通过信息发送`);
          cleanUpdated.Inventory = mergeInventoryList(
            Array.isArray(cleanUpdated.Inventory) ? cleanUpdated.Inventory : (gameState.Inventory || []),
            [receivedItem]
          );
        }

        const rawTransfer = (cleanUpdated as any).Transfer_To_Player || (cleanUpdated as any).transferToPlayer;
        if (rawTransfer && typeof rawTransfer === 'object') {
          const rawAmt = Math.round(Number(rawTransfer.amount));
          if (Number.isFinite(rawAmt) && rawAmt >= 1 && rawAmt <= 5000000) {
            transferToPlayer = {
              amount: rawAmt,
              note: String(rawTransfer.note || '').trim().slice(0, 48) || `来自${targetCharacter}的转账`,
            };
          }
        }

        const rawReturn = (cleanUpdated as any).Return_Transfer ?? (cleanUpdated as any).returnTransfer;
        if (sentTransfer && (rawReturn === true || /退回|原路退还|不要你的钱|收回去/.test(narrative))) {
          returnedPlayerTransfer = true;
        }
      }

      delete (cleanUpdated as any).Txt_File_To_Player;
      delete (cleanUpdated as any).txtFileToPlayer;
      delete (cleanUpdated as any).Transfer_To_Player;
      delete (cleanUpdated as any).transferToPlayer;
      delete (cleanUpdated as any).Return_Transfer;
      delete (cleanUpdated as any).returnTransfer;

      // Apply validated money delta cleanly (base state already reflects player's outgoing deduction when sentTransfer is present)
      const baseMoney = Number(gameState.Money ?? gameState.Protagonist?.Money ?? 0);
      let nextMoney = baseMoney;
      if (returnedPlayerTransfer && sentTransfer) {
        nextMoney += sentTransfer.amount;
      }
      if (transferToPlayer) {
        nextMoney += transferToPlayer.amount;
      }
      if (nextMoney !== baseMoney) {
        cleanUpdated.Money = Math.max(0, Math.round(nextMoney));
        cleanUpdated.Protagonist = {
          ...(gameState.Protagonist || {}),
          ...(cleanUpdated.Protagonist || {}),
          Money: cleanUpdated.Money,
        } as any;
      } else {
        // Avoid accidental LLM money drift during ordinary chat messages
        delete cleanUpdated.Money;
      }

      updatedState = {
        ...cleanUpdated,
        Day: clockShort.Day,
        Year: clockShort.Year,
        Month: clockShort.Month,
        DayOfMonth: clockShort.DayOfMonth,
        Weekday: clockShort.Weekday,
        CalendarLabel: clockShort.CalendarLabel,
        Festival: clockShort.Festival,
        Calendar_Event: clockShort.Calendar_Event,
        Hour: clockShort.Hour,
        Minute: clockShort.Minute,
        Time: clockShort.Time,
        Time_Spent: clockShort.Time_Spent_Label,
        Minutes_Elapsed: clockShort.Time_Spent,
      };

      return {
        narrative,
        replyText: narrative,
        replyStickerId: validatedReplySticker,
        replyTxtFile,
        transferToPlayer,
        returnedPlayerTransfer,
        minutesElapsed: clockShort.Time_Spent,
        appointmentNotice,
        updatedState,
      };
    }, maxRetries, signal);
  }, signal);
}

export async function probeApiQuota(includeImageCheck: boolean = false) {
  const aiText = getAI();
  const checks: {
    hydrogen: { ok: boolean; status?: number; message?: string; tokens?: number };
    flashLite: { ok: boolean; status?: number; message?: string; tokens?: number };
    nativeImage?: { ok: boolean; status?: number; message?: string };
  } = {
    hydrogen: { ok: false },
    flashLite: { ok: false },
  };

  try {
    const r = await aiText.models.generateContent({
      model: 'gemini-3.1-flash-lite',
      contents: 'Reply OK',
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
        maxOutputTokens: 8,
      },
    });
    checks.flashLite = {
      ok: true,
      tokens: r.usageMetadata?.totalTokenCount || 0,
    };
  } catch (e: any) {
    checks.flashLite = {
      ok: false,
      status: Number(e?.status || e?.code || 500),
      message: String(e?.message || '').slice(0, 200),
    };
  }

  try {
    const r = await aiText.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: 'Reply OK',
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        maxOutputTokens: 16,
      },
    });
    checks.hydrogen = {
      ok: true,
      tokens: r.usageMetadata?.totalTokenCount || 0,
    };
  } catch (e: any) {
    checks.hydrogen = {
      ok: false,
      status: Number(e?.status || e?.code || 500),
      message: String(e?.message || '').slice(0, 200),
    };
  }

  let suspectedTier: 'unknown' | 'free' | 'paid' = 'unknown';
  let nativeImageBlocked = false;

  if (includeImageCheck) {
    const aiImg = getAI(undefined, true);
    try {
      const rImg = await aiImg.models.generateContent({
        model: 'gemini-3.1-flash-lite-image',
        contents: 'Minimalist white ceramic teacup on wooden table',
        config: { imageConfig: { aspectRatio: '1:1' } },
      });
      const hasImg = Boolean(rImg.candidates?.[0]?.content?.parts?.some((p: any) => p.inlineData?.data));
      checks.nativeImage = { ok: hasImg, message: hasImg ? '原生生图正常可用（已确认付费层配额）' : '未返回图像数据' };
      if (hasImg) {
        suspectedTier = 'paid';
      }
    } catch (e: any) {
      const msg = String(e?.message || '');
      const status = Number(e?.status || e?.code || 500);
      const isZeroLimit = msg.includes('limit: 0') || msg.includes('Limit: 0');
      if (isZeroLimit) {
        nativeImageBlocked = true;
        suspectedTier = 'free';
      }
      checks.nativeImage = {
        ok: false,
        status,
        message: isZeroLimit
          ? '检测到免费层 Key（原生生图配额为 0），建议选用矢量CG模式或更换计费 Key'
          : msg.slice(0, 200),
      };
    }
  }

  const summaryParts = [
    `Flash Lite: ${checks.flashLite.ok ? '可用' : `异常(${checks.flashLite.status || '?'})`}`,
    `Hydrogen: ${checks.hydrogen.ok ? '可用' : `异常(${checks.hydrogen.status || '?'})`}`,
  ];
  if (checks.nativeImage) {
    summaryParts.push(`原生生图: ${checks.nativeImage.ok ? '可用(付费层)' : nativeImageBlocked ? '配额为0(免费层)' : `异常(${checks.nativeImage.status || '?'})`}`);
  }
  const summary = summaryParts.join(' ｜ ');

  apiUsageTracker.recordProbeResult(summary, {
    suspectedTier: suspectedTier !== 'unknown' ? suspectedTier : undefined,
    nativeImageBlocked: includeImageCheck ? nativeImageBlocked : undefined,
  });

  return {
    checks,
    summary,
    snapshot: apiUsageTracker.getSnapshot(),
  };
}

