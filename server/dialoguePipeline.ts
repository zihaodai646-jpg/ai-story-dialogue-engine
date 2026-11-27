import type {
  GameState,
  Character,
  SecondaryCharacter,
  Protagonist,
  GameResponse,
  NarrativeEngineMode,
  InventoryItem,
  InventoryItemType,
  PriceTableEntry,
  WorldEventScale,
  WorldEventCategory,
  WorldEventArchetype,
  WorldEventChoice,
  WorldEventConditions,
  WorldEventOutcomeEffect,
  WorldEventOutcomes,
  WorldEventResolutionOutcome,
  WorldEventMoneyScaleRule,
  WorldEventNode,
  WorldEventStatus,
  RelationshipLeapType,
  VerifiedRelationshipLeap,
  Coords3D,
  Point2D,
  WorldZone,
  WorldLocation,
  TravelMode,
  WorldSettingProfile,
  WeeklyScheduleItem,
  WorldFestival,
  WorldFactLock,
  ProactiveMessageItem,
  ChatBubbleItem,
  Skill,
  PowerSystem,
  PowerSystemImportance,
  ProtagonistGroup,
  WorldAuxiliaryModule,
  MeridianDialogueUpdate,
  WarfareDialogueUpdate,
} from '../src/types.ts';
import {
  applyProtagonistGroupMutations,
  extractGroupMutationsFromDialogue,
  applyWorldModuleUpdates,
  evaluateWorldModules,
  type ProtagonistGroupMutation,
  type WorldModuleUpdate,
} from '../src/lib/groupsAndModules.ts';
import {
  syncMeridianModuleFromDialogueTurn,
} from '../src/lib/wuxiaMeridianModule.ts';
import {
  syncWarfareModuleFromDialogueTurn,
} from '../src/lib/warfareModule.ts';
import {
  distance2D,
  distance3D,
  formatDistanceMeters,
  formatCoords3D,
  resolveLocationInRegistry,
  resolveOrCreateLocation,
  mergeWorldZones,
  mergeWorldLocations,
  consolidateWorldLocations,
  isTransientTransitLocation,
  ensureZoneEnclosesLocations,
  initializeSpatialFallbackMap,
  syncEventsWithWorldLocations,
  estimateTravelTimeWindow,
  reconcileNarrativeTravelTimeText,
  summarizeSpatialContextForAI,
  detectWorldScale,
  sanitizeZoneNameIfMacroLandform,
  type TravelTimeEstimate,
} from '../src/lib/spatial.ts';
import {
  extractTimedCommitmentsFromNarrative,
  reconcileDynamicEventDayAndClock,
  syncAppointmentsFromDialogue,
  resolveNearestAppointmentDateTime,
  isAppointmentLikeEvent,
  isSameAppointmentSlot,
  matchesHistoricalAppointment,
  mergeAppointmentEventPair,
  type AppointmentMutationInput,
} from '../src/lib/commitmentParser.ts';
import {
  detectWorldSettingProfile,
  generateDefaultWorldFestivals,
  mergeWorldFestivals,
  getFestivalsForDate,
  isHolidayDate,
  generateDefaultWeeklySchedule,
  hydrateWeeklySchedule,
  shouldWorldProfileHaveDefaultSchedule,
  inferScheduleSourceGroup,
  getScheduleSourceLabel,
  getScheduleItemsForDate,
  applyWeeklyScheduleUpdates,
  extractRoutineUpdatesFromDialogue,
  evaluateRoutineAttendanceAndConsequences,
  hasSmartphoneDevice,
  hasCharacterContact,
  detectContactExchangesInDialogue,
  evaluatePhoneAvailability,
  evaluateProactiveSmsTriggers,
  formatNaturalProactiveIntelMessage,
  summarizeWeeklyScheduleAndContactsForAI,
  getDateKey,
  type RoutineDialogueUpdateInput,
} from '../src/lib/routineAndCalendar.ts';
import {
  consolidateInventory,
  mergeInventoryTurn,
  areSameInventoryItem,
  isUniqueOrSpecialItem,
  getInventoryItemQuantity,
  formatInventoryItemLabel,
  normalizeItemCoreKey,
  bootstrapCharacterAnchors,
  mergeCharacterAnchorAndAgenda,
  mergeWorldFactLocks,
  syncWorldFactLocksFromState,
  detectFactLockRegressions,
  buildThreeTierLongAndMidMemoryBlock,
} from '../src/lib/memoryAndInventory.ts';
import { stripTxtExtension } from '../src/lib/txtDocuments.ts';
import { parseCriticalCheckDirective } from '../src/lib/criticalCheck.ts';

export {
  distance2D,
  distance3D,
  formatDistanceMeters,
  formatCoords3D,
  resolveLocationInRegistry,
  resolveOrCreateLocation,
  mergeWorldZones,
  mergeWorldLocations,
  consolidateWorldLocations,
  isTransientTransitLocation,
  ensureZoneEnclosesLocations,
  initializeSpatialFallbackMap,
  syncEventsWithWorldLocations,
  estimateTravelTimeWindow,
  reconcileNarrativeTravelTimeText,
  summarizeSpatialContextForAI,
  detectWorldScale,
  sanitizeZoneNameIfMacroLandform,
  detectWorldSettingProfile,
  generateDefaultWorldFestivals,
  mergeWorldFestivals,
  getFestivalsForDate,
  isHolidayDate,
  generateDefaultWeeklySchedule,
  hydrateWeeklySchedule,
  shouldWorldProfileHaveDefaultSchedule,
  inferScheduleSourceGroup,
  getScheduleSourceLabel,
  getScheduleItemsForDate,
  applyWeeklyScheduleUpdates,
  extractRoutineUpdatesFromDialogue,
  evaluateRoutineAttendanceAndConsequences,
  hasSmartphoneDevice,
  hasCharacterContact,
  detectContactExchangesInDialogue,
  evaluatePhoneAvailability,
  evaluateProactiveSmsTriggers,
  formatNaturalProactiveIntelMessage,
  summarizeWeeklyScheduleAndContactsForAI,
  getDateKey,
  syncAppointmentsFromDialogue,
  resolveNearestAppointmentDateTime,
  consolidateInventory,
  mergeInventoryTurn,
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
};

function buildSpatialKnownCharacters(
  state?: Partial<GameState>
): Array<{ name: string; aliases?: string[]; relationship?: string }> {
  if (!state) return [];
  const list: Array<{ name: string; aliases?: string[]; relationship?: string }> = [];
  if (state.Protagonist?.Name) {
    list.push({
      name: state.Protagonist.Name,
      aliases: (state.Protagonist as any).Aliases,
      relationship: '主角',
    });
  }
  for (const c of state.Characters || []) {
    if (c?.Name) {
      list.push({
        name: c.Name,
        aliases: c.Aliases,
        relationship: [c.Relationship, c.Identity].filter(Boolean).join(' '),
      });
    }
  }
  for (const s of state.SecondaryCharacters || []) {
    if (s?.Name) {
      list.push({
        name: s.Name,
        aliases: s.Aliases,
        relationship: [s.Relationship, s.Identity].filter(Boolean).join(' '),
      });
    }
  }
  return list;
}

export const CLICHE_CHARACTER_NAMES: string[] = [
  '林轩', '苏婉儿', '叶辰', '萧炎', '林动', '顾北', '顾墨', '墨寒', '楚风',
  '夜枭', '冷霜', '白月', '艾莉丝', '爱丽丝', '亚瑟', '卡洛斯', '雪莉', '龙傲天',
];

export const NAMING_CRAFT_RULES = `
## 世界观适配与不落俗套命名铁律 (Genre-Authentic Character Naming Rules - MANDATORY)
- **小说模式铁律**：原著已有角色必须 **100% 沿用原著正式姓名**，严禁擅改；只有自定义模板或剧情中全新原创的 NPC 才按下方对应世界观拟名。
- **严禁烂大街网文塑料套名**：禁止使用「林轩、苏婉儿、叶辰、萧炎、顾北、墨寒、楚风、夜枭、白月、艾莉丝、爱丽丝、亚瑟、龙傲天」等高频套名，也不要堆砌「轩/涵/梓/婉/辰/墨/傲」等塑料网文后缀！
- 请严格根据当前作品所属世界观拟定自然贴切、有质感的名字：
  1. **现代都市 / 校园 / 职场**：真实自然的姓氏 + 贴合年代与家庭阶层的日常名（如「许嘉禾」「周景行」「程晚秋」「温书语」「沈知微」），切忌古风言情腔或霸总玛丽苏感。
  2. **中国古代 / 历史权谋 / 传统武侠**：考究的华夏姓氏 + 符合礼制或江湖气的本名，并可视身份附带「表字 / 别号 / 江湖绰号」（如「崔仲平（字景舒）」「谢蕴之」「梁镇北」）。
  3. **修仙 / 玄幻 / 仙侠**：区分凡尘「本名」与入宗后的「道号 / 灵号」（如「江听澜，道号素尘子」「虞青崖」），取象于四时、山川、星宿、药石草木，稳重清雅，禁止「弑天」「狂龙」类中二名。
  4. **西欧贵族 / 奇幻骑士 / 教会**：符合语言文化的真实教名 + 带领地介词的家族姓氏（如德语系「莱因哈特·冯·海因茨」、法语系「奥蕾莉亚·德·圣克莱尔」、低地/意系「卡米拉·范·霍恩」），体现家族与爵位脉络。
  5. **日系轻小说 / 和风**：真实自然的日语苗字与汉字名（如「高桥凪」「桐生汐音」「佐伯慎司」），避免生造怪词。
  6. **科幻 / 赛博 / 末日**：现实跨文化姓名 + 贴合职能的简练「代号 / 编号」（如「陆昭 · 代号“信天翁”」）。
`;

export function normEntityKey(name: string): string {
  return String(name || '')
    .trim()
    .replace(/[（(][^）)]*[）)]\s*$/g, '')
    .replace(/[\s·•・.。'"]/g, '')
    .toLowerCase();
}

export function getEntityKeySet(
  entity: { Name?: string; Aliases?: string[] } | string | null | undefined
): Set<string> {
  const keys = new Set<string>();
  if (!entity) return keys;
  if (typeof entity === 'string') {
    const k = normEntityKey(entity);
    if (k) keys.add(k);
    return keys;
  }
  const rawName = String(entity.Name || '').trim();
  if (rawName) {
    const baseKey = normEntityKey(rawName);
    if (baseKey) keys.add(baseKey);
    const parenMatches = rawName.match(/[（(]([^）)]{1,24})[）)]/g);
    if (parenMatches) {
      for (const m of parenMatches) {
        const innerKey = normEntityKey(m.slice(1, -1));
        if (innerKey && innerKey.length >= 2) keys.add(innerKey);
      }
    }
  }
  if (Array.isArray(entity.Aliases)) {
    for (const a of entity.Aliases) {
      const ak = normEntityKey(String(a || ''));
      if (ak) keys.add(ak);
    }
  }
  return keys;
}

export function resolveEntityIndex<T extends { Name?: string; Aliases?: string[] }>(
  list: T[],
  candidateName: string,
  candidateAliases?: string[]
): number {
  const targetKeys = getEntityKeySet({ Name: candidateName, Aliases: candidateAliases });
  if (targetKeys.size === 0) return -1;
  return list.findIndex((item) => {
    const itemKeys = getEntityKeySet(item);
    for (const k of targetKeys) {
      if (itemKeys.has(k)) return true;
    }
    return false;
  });
}

const SELF_MARKER_REGEX = /^(?:自己|本人|主角|主角本人|男主|女主|玩家|我自己|我|self|myself|protagonist|player)$/i;

function expandProtagonistVariantKeys(
  entity: { Name?: string; Aliases?: string[]; Identity?: string } | string | null | undefined
): Set<string> {
  const base = getEntityKeySet(entity);
  const out = new Set<string>(base);
  const addVariants = (raw: string) => {
    const cleaned = String(raw || '').trim();
    if (!cleaned) return;
    const strippedSelf = cleaned
      .replace(/^(?:主角|男主|女主|玩家|本人)[-·•\s:：]*/i, '')
      .replace(/[-·•\s:：]*(?:主角|本人|自己|玩家)$/i, '')
      .trim();
    const k = normEntityKey(strippedSelf);
    if (k && k.length >= 2) out.add(k);
  };
  if (typeof entity === 'string') {
    addVariants(entity);
  } else if (entity) {
    if (entity.Name) addVariants(entity.Name);
    if (Array.isArray(entity.Aliases)) {
      for (const a of entity.Aliases) addVariants(a);
    }
  }
  return out;
}

export function isSameAsProtagonist(
  candidate: {
    Name?: string;
    Aliases?: string[];
    Relationship?: string;
    Identity?: string;
    Bio?: string;
  } | string | null | undefined,
  protagonist: {
    Name?: string;
    Aliases?: string[];
    Identity?: string;
    Bio?: string;
  } | string | null | undefined
): boolean {
  if (!candidate || !protagonist) return false;
  const rawName = (typeof candidate === 'string' ? candidate : String(candidate.Name || '')).trim();
  if (rawName && SELF_MARKER_REGEX.test(rawName)) return true;
  if (typeof candidate !== 'string') {
    const rel = String(candidate.Relationship || '').trim();
    if (rel && SELF_MARKER_REGEX.test(rel)) return true;
    const id = String(candidate.Identity || '').trim();
    if (id && /^(?:主角|主角本人|男主|女主|玩家|本人|自己)(?:\s*[（(][^）)]*[）)])?$/i.test(id)) return true;
  }
  const candKeys = expandProtagonistVariantKeys(candidate);
  const protKeys = expandProtagonistVariantKeys(protagonist);
  for (const k of candKeys) {
    if (protKeys.has(k)) return true;
  }
  if (typeof candidate !== 'string' && typeof protagonist !== 'string') {
    const protName = normEntityKey(String(protagonist.Name || ''));
    const candName = normEntityKey(String(candidate.Name || ''));
    if (protName.length >= 2 && candName.length > protName.length && candName.startsWith(protName)) {
      const suffix = candName.slice(protName.length);
      if (/^(?:先生|女士|同学|教授|老师|医生|师兄|公子|少爷|阁下|本人|主角)$/.test(suffix)) {
        const protBioOrId = `${protagonist.Identity || ''} ${protagonist.Bio || ''}`;
        const candBioOrId = `${candidate.Identity || ''} ${candidate.Bio || ''}`;
        if (protBioOrId.includes(suffix) || candBioOrId.includes('主角') || candBioOrId.includes('本人')) {
          return true;
        }
      }
    }
    const cBio = String(candidate.Bio || '').trim();
    const pBio = String(protagonist.Bio || '').trim();
    if (cBio.length >= 20 && pBio.length >= 20 && cBio === pBio) return true;
  }
  return false;
}

export function mergeUniqueStrings(existing?: string[], incoming?: string[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of [...(existing || []), ...(incoming || [])]) {
    const s = String(raw || '').trim();
    if (!s) continue;
    const k = s.toLowerCase();
    if (!seen.has(k)) {
      seen.add(k);
      out.push(s);
    }
  }
  return out;
}

export function isCharacterDead(c: { Status?: string; IsDead?: boolean } | null | undefined): boolean {
  if (!c) return false;
  if (c.IsDead === true) return true;
  const st = String(c.Status || '').trim().toLowerCase();
  return /^(?:dead|deceased|死亡|已故|阵亡|殒命|身亡|去世)$/.test(st);
}

export const AI_CLICHE_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  { label: '不是……而是……', regex: /不是[^。！？\n]{1,26}而是/g },
  { label: '既……又……', regex: /既[^。！？\n]{1,18}又/g },
  { label: '不仅……更……', regex: /不仅[^。！？\n]{1,22}(?:更|而且)/g },
  { label: '与其说……不如说……', regex: /与其说[^。！？\n]{1,22}不如说/g },
  { label: '嘴角勾起弧度', regex: /嘴角(?:微微|轻轻|不自觉地)?勾起(?:一抹|一丝|一弯)?[^，。！？\n]{0,12}弧度/g },
  { label: '空气仿佛凝固/静止', regex: /(?:空气|周遭|时间|气氛)仿佛(?:在?这一刻)?(?:凝固|静止|停滞|冻结)/g },
  { label: '陷入死寂/呼吸一滞', regex: /(?:陷入(?:一片)?死寂|呼吸(?:猛地)?一滞|屏住了呼吸)/g },
  { label: '眼神深邃/复杂/晦暗', regex: /(?:眼神|眸光|眼底)(?:深邃|复杂|晦暗不明|闪过一丝|掠过一丝|微动)/g },
  { label: '心脏漏跳/如遭雷击', regex: /(?:心脏(?:猛地)?漏跳了一拍|如遭雷击|脑海(?:里)?嗡的一声)/g },
  { label: '莫名情绪/难以言喻', regex: /(?:一丝难以言喻的|莫名的情愫|复杂难言的情绪|悄悄发生着某种变化|悄然改变|悄然发生变化)/g },
  { label: '命运的齿轮', regex: /命运的齿轮(?:开始转动|悄然转动)?/g },
  { label: '仿佛在诉说着', regex: /仿佛在(?:默默|无声地)?诉说着/g },
  { label: '故作高深的物质/欲望/灵魂拔高', regex: /(?:在物质世界|欲望与爱情的平衡|灵魂的共振|宿命的羁绊|无声的宣誓|人性的博弈)/g },
  { label: '大纲空洞套话（暗潮/碰撞/序幕）', regex: /(?:暗潮涌动|波谲云诡|没有硝烟的战争|情感的碰撞|拉开了?序幕|掀开了?新的一页)/g },
  { label: '说教式结尾升华', regex: /(?:这一刻[，,]?[他她]终于明白|这不仅是一次[^，。！？\n]{1,20}更是|然而[他她]不知道的是)/g },
  { label: '嘉豪霸总笑与装腔微表情', regex: /(?:邪魅(?:一笑|勾唇)|嘴角(?:邪肆|戏谑)(?:地)?上扬|居高临下地(?:俯视|打量|看着)|玩味地打量|眼神(?:骤冷|一凛))/g },
  { label: '强硬威压与支配假大空', regex: /(?:释放出?(?:强大|恐怖|骇人|刺骨)?的?威压|气场全开|强硬地?(?:支配|掌控|征服|压迫)|彻底(?:沦陷|支配|臣服|驯服)|玩弄于股掌|不容置疑的(?:口吻|命令|语气)|看着猎物般|猎物一般|从身到心都属于)/g },
  { label: '泛化关系/气氛总结注水', regex: /(?:(?:两人的?|彼此的?)关系(?:在此刻|悄然|迅速)?(?:升温|更近了一?步|发生了变化)|气氛(?:变得|一时)(?:微妙|暧昧|旖旎|怪异)|彼此(?:之间|间)(?:多了几分|建立起)(?:默契|信任)|说不清道不明的|空气中弥漫着(?:暧昧|微妙|尴尬)|一切都在悄然)/g },
  { label: '空洞情绪播报总结', regex: /(?:内心五味杂陈|百感交集|思绪万千|心潮澎湃|心头涌起一股(?:复杂|莫名|奇异)的|脸上泛起一抹?(?:可疑的)?红晕|心跳(?:猛地|不由自主地)?加速)/g },
];

export function detectAICliches(text: string): string[] {
  if (!text) return [];
  const hits: string[] = [];
  for (const item of AI_CLICHE_PATTERNS) {
    if (item.regex.test(text)) {
      hits.push(item.label);
    }
    item.regex.lastIndex = 0;
  }
  return hits;
}

export const AI_OPTION_CLICHE_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  { label: '假大空利用爱意/支配沦陷', regex: /利用[^，。；\n]{0,20}(?:爱意|感情|关系|信任|愧疚)[^，。；\n]{0,24}(?:沦陷|支配|掌控|控制|顺从|臣服)/ },
  { label: '嘉豪味强行支配/威压词', regex: /(?:彻底沦陷|彻底支配|彻底臣服|彻底征服|强行支配|释放威压|展示(?:强大)?气场|居高临下|用眼神震慑|宣告主权|收入囊中|强硬掌控)/ },
  { label: '空洞心理博弈/AI策略腔', regex: /(?:试探[她他]的底线并|从心理上(?:瓦解|击溃|拿捏)|在精神上压迫|推进(?:两人|彼此)(?:的)?(?:感情|关系)升温|进一步(?:调教|驯化|掌控)|借机开展调教)/ },
  { label: '哲学说教/元叙事口吻', regex: /(?:在欲望与|寻求[^，。]{1,8}的平衡|打破彼此间的壁垒|跨越内心的防线|重塑彼此的关系)/ },
  { label: '对亲人/长辈强硬命令支配', regex: /(?:命令|威逼|强硬要求|霸道地要求|训斥|支配)(?:母亲|妈妈|妈|师尊|师父|姑姑|阿姨|姐姐|长辈)/ },
];

export interface OptionAuditResult {
  hasIssues: boolean;
  flagged: Array<{ id: string; text: string; reasons: string[] }>;
}

export function detectBadOptions(
  options: Array<{ id: string; text: string }>,
  context?: {
    hasElderOrMotherOnline?: boolean;
    protagonistIsWeak?: boolean;
    lowAffectionTarget?: boolean;
  }
): OptionAuditResult {
  if (!Array.isArray(options) || options.length === 0) {
    return { hasIssues: true, flagged: [{ id: 'A', text: '', reasons: ['缺少有效行动选项'] }] };
  }

  const flagged: Array<{ id: string; text: string; reasons: string[] }> = [];
  const seenTexts = new Set<string>();

  for (const opt of options) {
    const text = String(opt?.text || '').trim();
    const reasons: string[] = [];

    if (!text || text === '继续' || text === '继续...' || /^[#*\-_=]{2,}$/.test(text) || text.length < 4) {
      reasons.push('敷衍占位或残缺标记选项，无具体动作');
    } else {
      const normalized = text.replace(/[\s，。！？、“”"']/g, '');
      if (seenTexts.has(normalized)) {
        reasons.push('选项与其余选项内容高度重复');
      }
      seenTexts.add(normalized);

      if (/[（(][^）)]{2,20}(?:好感|距离|互动|推进|氛围|试探|调教|支配|攻略|节奏)[）)]\s*$/.test(text)) {
        reasons.push('选项末尾附带AI旁白攻略标签');
      }

      for (const pat of AI_OPTION_CLICHE_PATTERNS) {
        if (pat.regex.test(text)) {
          reasons.push(pat.label);
        }
      }

      if (text.length > 58 && /(?:从而|进而|借此|试图|让她彻底|让对方|内心|博弈|平衡|掌控)/.test(text)) {
        reasons.push('选项过长且偏宏观说教总结，缺乏自然真人行动感');
      }

      if (context?.hasElderOrMotherOnline && /(?:强硬|命令|支配|威压|威胁|训服|教训)/.test(text)) {
        reasons.push('面对母亲/长辈或亲人使用了出戏的强硬支配选项');
      }

      if (context?.protagonistIsWeak && /(?:威压|气场|俯视|居高临下|强行命令|镇压|强压)/.test(text)) {
        reasons.push('主角当前实力/地位弱小，强行装逼威压选项严重出戏');
      }
    }

    if (reasons.length > 0) {
      flagged.push({ id: opt.id || '?', text, reasons });
    }
  }

  return {
    hasIssues: flagged.length > 0,
    flagged,
  };
}

const ELDER_OR_FAMILY_REGEX = /(?:母亲|妈妈|亲妈|生母|养母|继母|妈|娘亲|阿姨|姑姑|姨母|师母|师尊|师父|导师|长辈|亲人|家人|姐姐|堂姐|表姐|嫂子)/;
const PEER_OR_CHILDHOOD_REGEX = /(?:青梅|竹马|同学|同桌|发小|室友|同事|学妹|学姐|朋友|邻家|校友)/;
const HIERARCHICAL_ELDER_TITLE_REGEX = /(?:师姐|大师姐|师叔|师伯|师尊|师父|导师|长老|宗主|前辈|上司|老板|总裁|董事长|总监|主管|经理|教授|老师|殿下|陛下|皇后|太后|贵妃|母亲|妈妈|阿姨|姑姑|姨母|姐姐|亲姐|表姐|堂姐|嫂子|学姐)/;
const INTIMATE_ROLEPLAY_REGEX = /(?:叫|喊|唤)(?:我|他|主角)?[“"「]?(?:爸爸|爹地|干爹|主人|老公|哥哥|小爸)[”"」]?|情趣(?:玩法|称呼|扮演|调情)|角色扮演|暧昧情趣|配合(?:喊|叫)(?:爸爸|主人|哥哥)/;

export function isIntimateRoleplayContext(text: string): boolean {
  return INTIMATE_ROLEPLAY_REGEX.test(String(text || ''));
}

export function hasCharacterHierarchyOverProtagonist(char: Partial<Character> | undefined): boolean {
  if (!char) return false;
  const text = `${char.Relationship || ''} ${char.Identity || ''} ${(char.Bio || '').slice(0, 120)}`;
  return HIERARCHICAL_ELDER_TITLE_REGEX.test(text);
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function auditAndSanitizeHonorifics(
  narrative: string,
  state: GameState | undefined,
  userInput: string = ''
): string {
  if (!narrative || !state?.Protagonist || !Array.isArray(state.Characters)) {
    return narrative;
  }
  const protAge = Number(state.Protagonist.Age) || 0;
  if (protAge <= 0) return narrative;

  const intimatePlay = isIntimateRoleplayContext(`${userInput}\n${narrative}`);
  let output = narrative;

  for (const c of state.Characters) {
    if (!c?.Name || isCharacterDead(c)) continue;
    const cAge = Number(c.Age) || 0;
    if (cAge <= 0) continue;
    // Block protagonist calling a clearly younger peer (<= protAge - 2) without seniority/hierarchy "xx姐"
    if (cAge <= protAge - 2 && !hasCharacterHierarchyOverProtagonist(c)) {
      const cleanName = c.Name.replace(/[（(][^）)]*[）)]\s*$/g, '').trim();
      if (cleanName.length < 2) continue;
      const given = cleanName.length >= 3 ? cleanName.slice(1) : cleanName;
      const lastChar = cleanName.slice(-1);
      const surname = cleanName.slice(0, 1);
      const tokens = Array.from(new Set([
        cleanName,
        given,
        `${surname}`,
        `小${lastChar}`,
        `${lastChar}`,
      ])).filter((t) => t && t.length >= 1);
      // Do not overwrite if a genuinely younger minor sibling/child exists in the scene
      const hasYoungerBystander =
        state.Characters.some((oc) => oc.Name !== c.Name && Number(oc.Age || 99) < cAge && output.includes(oc.Name)) ||
        (state.SecondaryCharacters || []).some((sc) => /(?:小弟|妹妹|小孩|儿童|幼|学生|弟子)/.test(`${sc.Identity || ''} ${sc.Bio || ''}`) && output.includes(sc.Name));

      const tokenAlt = tokens.map(escapeRegExp).join('|');
      // 1) Explicit protagonist speech / call verb: 喊了一声“xx姐” / 叫她“xx姐”
      const callRegex = new RegExp(
        `(喊|叫|唤|称呼?|(?:冲|对|朝|向)${escapeRegExp(cleanName)}(?:喊|叫|唤))([她他了着声一句]{0,5})\\s*([“"「]?)(?:${tokenAlt})姐([”"」]?)`,
        'g'
      );
      output = output.replace(callRegex, (_m, verb: string, mod: string, qOpen: string, qClose: string) => {
        if (intimatePlay) return _m;
        return `${verb}${mod}${qOpen}${given}${qClose}`;
      });

      // 2) Direct quote start when protagonist is speaking or no younger child is present
      if (!hasYoungerBystander && !intimatePlay) {
        const quoteStartRegex = new RegExp(
          `([“"「])(?:${tokenAlt})姐([，、！？~…\\s])`,
          'g'
        );
        output = output.replace(quoteStartRegex, `$1${given}$2`);
      }
    }
  }

  return output;
}

export interface CharacterDynamicSummary {
  guidanceText: string;
  protagonistIsWeak: boolean;
  hasElderOrMotherOnline: boolean;
  lowAffectionTarget: boolean;
}

export function buildCharacterDynamicGuidance(
  state: GameState | undefined,
  focusCharacters?: Character[],
  extraContextText: string = ''
): CharacterDynamicSummary {
  if (!state) {
    return {
      guidanceText: '',
      protagonistIsWeak: true,
      hasElderOrMotherOnline: false,
      lowAffectionTarget: true,
    };
  }

  const prot = state.Protagonist;
  const protAge = Number(prot?.Age) || 0;
  const protPower = Number(prot?.PowerSystem?.CombatPower ?? 100);
  const protRank = String(prot?.PowerSystem?.Rank || '').trim();
  const protBio = String(prot?.Bio || '');
  const weakRankRegex = /^(?:无|普通人|普通|F|E|D|入门|炼气|学徒|见习|初级|学生|平民)$/i;

  const chars = (focusCharacters && focusCharacters.length > 0 ? focusCharacters : state.Characters) || [];
  const maxTargetPower = chars.reduce((m, c) => Math.max(m, Number(c?.PowerSystem?.CombatPower ?? 0)), 0);

  const protagonistIsWeak =
    protPower <= 220 ||
    weakRankRegex.test(protRank) ||
    (maxTargetPower > 0 && maxTargetPower > protPower * 1.25) ||
    /(?:普通|学生|弱小|落魄|庶出|刚入门|平庸|底层|贫寒)/.test(protBio);

  const lines: string[] = [];
  if (protagonistIsWeak) {
    lines.push(
      `【主角弱小/成长初期写实约束】主角（${prot?.Name || '主角'}，战力${protPower}${protRank ? `/${protRank}` : ''}）目前并非无敌强者。严禁摆出“霸总继承人/天降龙王”式的威压、冷笑或强硬支配！请贴合其真实处境：靠观察脸色、贴心小事、嘴甜哄人、共事帮忙、幽默接话或利用日常契机一点点赢取信任与好感。`
    );
  }

  let hasElderOrMotherOnline = false;
  let lowAffectionTarget = false;
  const hasIntimatePlay = isIntimateRoleplayContext(extraContextText);

  for (const c of chars) {
    const rel = String(c?.Relationship || '');
    const bio = String(c?.Bio || '');
    const combined = `${rel} ${bio}`;
    const aff = Number(c?.Affection ?? 0);
    const cor = Number(c?.Corruption ?? 0);
    const charAge = Number(c?.Age) || 0;
    const hasHierarchy = hasCharacterHierarchyOverProtagonist(c);

    if (aff < 45) lowAffectionTarget = true;

    if (protAge > 0 && charAge > 0 && charAge <= protAge - 2 && !hasHierarchy) {
      lines.push(
        `【年龄与称谓秩序铁律 — ${c.Name}（${charAge}岁，比主角 ${protAge}岁 小 ${protAge - charAge}岁，且无师门/职场/亲缘上位头衔）】主角严禁称呼她为“${c.Name.slice(-1)}姐/xx姐”或对她用敬畏尊称！请直接喊名字、亲昵小名或同辈称呼。`
      );
    } else if (protAge > 0 && charAge >= protAge + 2 && (aff >= 55 || cor >= 35 || hasIntimatePlay)) {
      lines.push(
        `【年上亲密/情趣称呼例外放行 — ${c.Name}（${charAge}岁 vs 主角 ${protAge}岁）】正常社交保持晚辈/平辈礼节；但若两人已进入自愿亲密暧昧、恋人调情或情趣角色扮演（如伴侣配合玩家喊“爸爸/主人/哥哥”等），属于合理情趣体验，**务必自然配合呈现，绝不借年龄差生硬拦截！**`
      );
    }

    if (ELDER_OR_FAMILY_REGEX.test(combined)) {
      hasElderOrMotherOnline = true;
      if (cor < 35) {
        lines.push(
          `【亲人/母亲/长辈分寸铁律 — ${c.Name}（关系:${rel || '亲人/长辈'}，好感:${aff}，调教:${cor}）】绝对禁止“强硬继承人直接支配长辈”或冷酷命令调教！初期面对母亲/长辈必须保持晚辈或家人的礼数、依赖与温情。哪怕要推进亲密或边界模糊（调教度微涨），也必须把【亲情与爱】揉在一起：靠撒娇示弱、帮忙捏肩做家务、生病照顾、生活依赖与真情流露让她心软和纵容，绝不可生硬支配！`
        );
      } else {
        lines.push(
          `【亲人/长辈进阶互动 — ${c.Name}（好感:${aff}，调教:${cor}）】即便关系已较亲近，仍需保留彼此间真实的亲情牵绊、顾忌与半推半就的心疼感，不要把对话写得像冷血主奴。`
        );
      }
    } else if (PEER_OR_CHILDHOOD_REGEX.test(combined)) {
      lines.push(
        `【青梅/同窗/同辈日常感 — ${c.Name}（关系:${rel || '熟人'}，好感:${aff}，调教:${cor}）】互动必须充满生活烟火气（如递纸条、买奶茶、并肩走路拌嘴、吐槽作业/工作），靠真实相处中的推拉与小偏爱推进感情，严禁空洞说教和霸道支配。`
      );
    }

    if (cor < 15 && aff < 55) {
      lines.push(
        `【禁止硬塞调教 — ${c.Name}】当前好感(${aff})与调教(${cor})均较低，本轮若无自然诱因（如羞耻试探/贴身意外/暧昧对视），**禁止强行加入调教、羞辱或强迫肢体动作**，Corruption 保持 +0.0 即可！`
      );
    }

    // Persona & Relationship Arc Continuity Lock (gradual earned evolution, NEVER erratic oscillation or sudden stranger-reset)
    const importantExps = Array.isArray(c?.Important_Experiences) ? c.Important_Experiences.filter(Boolean).slice(-3) : [];
    const hasIntimateMilestone =
      aff >= 60 ||
      cor >= 45 ||
      /恋人|女友|伴侣|爱人|夫妻|道侣|未婚妻|定情|表白|交付|深爱|专属|亲密/.test(rel) ||
      importantExps.some((e) => /表白|确立关系|亲密|接吻|拥抱|同居|交付|托付|定情|救命/.test(String(e)));
    const arcPhase =
      aff >= 80 || cor >= 65
        ? '深爱/高度信任阶段（已建立牢不可破的情感纽带与默契）'
        : hasIntimateMilestone
        ? '亲密/信任确立阶段（已突破陌生防线，具备明确偏爱、私密默契与温情）'
        : aff >= 30 || cor >= 20
        ? '熟识/动摇过渡阶段（已建立一定熟悉感与互动记忆，逐步卸下表面防备）'
        : '初识/观望阶段（遵循原生性格边界与身份分寸，逐步试探了解）';
    const personalityAnchor = String(c?.Personality || '').trim().slice(0, 120);
    const motivationAnchor = String(c?.Core_Motivation || '').trim().slice(0, 90);
    const agendaAnchor = String(c?.Active_Agenda || '').trim().slice(0, 90);
    lines.push(
      `【人物形象一致性与关系弧光锁 — ${c.Name}（当前阶段：${arcPhase}｜好感:${aff}｜调教:${cor}｜关系:${rel || '未知'}）】` +
        `${personalityAnchor ? `原生性格底色：「${personalityAnchor}」；` : ''}` +
        `${motivationAnchor ? `底层动机：「${motivationAnchor}」；` : ''}` +
        `${agendaAnchor ? `当前议程：「${agendaAnchor}」；` : ''}` +
        `${importantExps.length > 0 ? `已发生共同里程碑：${importantExps.join('；')}。` : ''}` +
        `严格要求：① 人物性格、说话习惯与待主角态度必须与当前关系阶段和过往经历**一脉相承**，随关系深化呈现自然、渐进、有迹可循的弧光转变；` +
        `② **严禁隔三岔五人设漂移、情绪毫无缘由骤冷骤热，更绝对禁止在已建立亲密/信任关系后下一幕突然装陌生人或重新退回初次见面的冰冷防备姿态**（除非本轮刚发生重大背叛/严重伤害）；` +
        `③ 即使关系极深，也必须保留其核心性格底色与独特表达方式，展现“她本人的柔软与转变”，而非套用千篇一律的模板化讨好台词！`
    );
  }

  if (hasIntimatePlay) {
    lines.push(
      `【玩家主动情趣玩法放行】本轮玩家或对话语境包含双方互动中的情趣称呼/扮演请求（如让年上或熟识女角色喊“爸爸/主人/哥哥”等）；只要角色关系与好感/调教或暧昧气氛支撑（或处于情趣打闹语境），即可自然配合，不视为错误称谓。`
    );
  }

  return {
    guidanceText: lines.join('\n'),
    protagonistIsWeak,
    hasElderOrMotherOnline,
    lowAffectionTarget,
  };
}

export const WRITING_STYLE_PRESETS: Record<string, { label: string; instruction: string }> = {
  '自然写实': {
    label: '自然写实',
    instruction: '文风克制平实、自然生活化，像真人当面说话与自然动作描写，日常场景绝不强行深沉、不做哲学说教。',
  },
  '轻松日常': {
    label: '轻松日常',
    instruction: '节奏明快、口语鲜活，带有生活烟火气和恰当的吐槽停顿，人物互动自然接地气，杜绝苦大仇深和播音腔。',
  },
  '经典武侠': {
    label: '经典武侠',
    instruction: '贴近金庸/古龙式的传统江湖白话：讲究门派礼数、动作利落、一招一式清晰有风骨，对白简洁留白，不用现代译制腔或网文套话。',
  },
  '细腻言情': {
    label: '细腻言情',
    instruction: '注重目光交流、指尖触碰、声调高低与衣料气息等具体感官细节，情绪通过小动作自然流露，不直接喊口号也不堆砌华丽空词。',
  },
  '冷峻悬疑': {
    label: '冷峻悬疑',
    instruction: '短句为主，重视环境细节、微表情反常与信息差压迫感，留有悬念但叙事写实冷静，不靠“空气凝固”等俗套渲染气氛。',
  },
  '古风雅致': {
    label: '古风雅致',
    instruction: '用词兼顾古典器物、时令节气与雅致白话分寸，景随人转、含蓄有余韵，避免生硬堆砌骈文或生僻词汇。',
  },
};

export function resolveWritingStyleInstruction(writingStyle?: string, customWritingStyle?: string): string {
  const parts: string[] = [];
  if (writingStyle && writingStyle !== '自定义' && WRITING_STYLE_PRESETS[writingStyle]) {
    parts.push(`【选定文风：${WRITING_STYLE_PRESETS[writingStyle].label}】${WRITING_STYLE_PRESETS[writingStyle].instruction}`);
  } else if (writingStyle && writingStyle !== '自定义' && writingStyle.trim()) {
    parts.push(`【选定文风】${writingStyle.trim()}`);
  }
  if (customWritingStyle && customWritingStyle.trim()) {
    parts.push(`【玩家自定义文风提示词（必须严格贯彻）】${customWritingStyle.trim()}`);
  }
  if (parts.length === 0) {
    parts.push(`【默认文风】${WRITING_STYLE_PRESETS['自然写实'].instruction}`);
  }
  return parts.join('\n');
}

const POWER_KEYWORDS_REGEX =
  /战斗|打架|交手|切磋|比武|袭击|埋伏|追杀|刺杀|暗杀|伏击|逃跑|修炼|突破|升级|进阶|锻炼|健身|跑步|体能|举铁|拳击|散打|搏击|防身|格斗|霸凌|欺负|群殴|反击|习武|练功|练剑|学招|学技能|秘籍|功法|剑谱|秘药|丹药|试剂|基因药剂|强化液|洗髓|历练|高人指点|秘境|宗师|魂环|魂技|魂力|魂骨|内力|真气|招式|法术|魔法|魔力|异能|灵力|灵气|攻击|防御|受伤|重伤|击败|斩杀|敌手|高手|Boss|战力|境界|体质/i;

export function detectCombatOrPowerIntent(userInput: string, frameworkOrContext: string = ''): boolean {
  return POWER_KEYWORDS_REGEX.test(`${userInput}\n${frameworkOrContext}`);
}

// ============================================================================
// Comprehensive Power System, Worldview Naming, Skill Deduplication & Combat Engine
// ============================================================================

export interface WorldPowerSystemProfile {
  systemName: string;
  importance: PowerSystemImportance;
  isRealistic: boolean;
  defaultRank: string;
  defaultMaxValue: number;
  defaultCombatPower: number;
  maxRealisticCombatPower: number;
  allowedSkillHint: string;
}

const FANTASY_SYSTEM_PRESETS: Array<{
  pattern: RegExp;
  systemName: string;
  importance: PowerSystemImportance;
  defaultRank: string;
  defaultMaxValue: number;
  defaultCombatPower: number;
}> = [
  {
    pattern: /斗罗|武魂|魂师|魂环|魂兽|魂骨|史莱克|唐门|蓝银草|昊天锤/i,
    systemName: '魂力',
    importance: 'core',
    defaultRank: '十级魂士',
    defaultMaxValue: 100,
    defaultCombatPower: 120,
  },
  {
    pattern: /修仙|仙侠|筑基|金丹|元婴|化神|炼气|灵根|飞升|渡劫|仙宗|道侣|丹药|灵石|法宝/i,
    systemName: '灵气',
    importance: 'core',
    defaultRank: '炼气三层',
    defaultMaxValue: 100,
    defaultCombatPower: 140,
  },
  {
    pattern: /武侠|江湖|门派|内功|内力|真气|剑客|宗师|侠客|轻功|丐帮|少林|武当|魔教|盟主|秘籍/i,
    systemName: '内力',
    importance: 'core',
    defaultRank: '三流武者',
    defaultMaxValue: 100,
    defaultCombatPower: 130,
  },
  {
    pattern: /魔法|魔力|魔导师|法杖|精灵|巨龙|骑士团|勇者|魔王|西幻|学院魔法|咒语|魔兽/i,
    systemName: '魔力',
    importance: 'core',
    defaultRank: '见习法师',
    defaultMaxValue: 100,
    defaultCombatPower: 130,
  },
  {
    pattern: /异能|超能力|觉醒者|末世|丧尸|变异|灵能|精神力|念力|鬼怪|诡异|咒术|猎魔|忍者|查克拉|霸气|恶魔果实/i,
    systemName: '异能',
    importance: 'core',
    defaultRank: 'E级觉醒者',
    defaultMaxValue: 100,
    defaultCombatPower: 130,
  },
  {
    pattern: /机甲|星际|赛博|义体|舰队|基因改造|未来战士|武装/i,
    systemName: '战力',
    importance: 'moderate',
    defaultRank: 'D级武装者',
    defaultMaxValue: 100,
    defaultCombatPower: 140,
  },
];

const EXPLICIT_REALISTIC_NAMES = /^(?:体质|体能|体魄|现实体质|综合体质|身体素质)$/;
const EXPLICIT_SUPER_SYSTEM_NAMES = /魂力|内力|真气|灵气|灵力|魔力|异能|斗气|查克拉|霸气|仙力|神力|源力|念力|星力|战力|武道/;

export function inferWorldPowerSystemProfile(
  contextText: string = '',
  explicitSystemName?: string,
  existingSystemName?: string
): WorldPowerSystemProfile {
  const cleanExplicit = String(explicitSystemName || '').trim();
  const cleanExisting = String(existingSystemName || '').trim();
  const chosenExplicit = cleanExplicit && !/^(?:自动|默认|auto|基础能力|未知能力|无)$/i.test(cleanExplicit)
    ? cleanExplicit
    : '';
  const chosenExisting = cleanExisting && !/^(?:自动|默认|auto|基础能力|未知能力|无)$/i.test(cleanExisting)
    ? cleanExisting
    : '';

  const blob = String(contextText || '');
  const matchedFantasy = FANTASY_SYSTEM_PRESETS.find((p) => p.pattern.test(blob));

  if (chosenExplicit) {
    const isExplicitRealistic = EXPLICIT_REALISTIC_NAMES.test(chosenExplicit);
    const isExplicitSuper = EXPLICIT_SUPER_SYSTEM_NAMES.test(chosenExplicit);
    const isRealistic = isExplicitRealistic || (!isExplicitSuper && !matchedFantasy);
    return {
      systemName: chosenExplicit,
      importance: isRealistic ? 'minor' : (matchedFantasy?.importance || 'core'),
      isRealistic,
      defaultRank: isRealistic ? '普通体质' : (matchedFantasy?.defaultRank || '初阶'),
      defaultMaxValue: matchedFantasy?.defaultMaxValue || 100,
      defaultCombatPower: isRealistic ? 95 : (matchedFantasy?.defaultCombatPower || 120),
      maxRealisticCombatPower: 185,
      allowedSkillHint: isRealistic
        ? '仅允许现实格斗/运动防身技能（如基础拳击、散打防身、柔道擒拿、长跑耐力），严禁玄幻/超自然技能！'
        : `契合「${chosenExplicit}」世界观的武技、身法、心法或战斗技能，严禁同名/同源重复学习。`,
    };
  }

  if (chosenExisting) {
    const isExistingRealistic = EXPLICIT_REALISTIC_NAMES.test(chosenExisting);
    const isExistingSuper = EXPLICIT_SUPER_SYSTEM_NAMES.test(chosenExisting);
    const isRealistic = isExistingRealistic || (!isExistingSuper && !matchedFantasy);
    return {
      systemName: chosenExisting,
      importance: isRealistic ? 'minor' : (matchedFantasy?.importance || 'core'),
      isRealistic,
      defaultRank: isRealistic ? '普通体质' : (matchedFantasy?.defaultRank || '初阶'),
      defaultMaxValue: matchedFantasy?.defaultMaxValue || 100,
      defaultCombatPower: isRealistic ? 95 : (matchedFantasy?.defaultCombatPower || 120),
      maxRealisticCombatPower: 185,
      allowedSkillHint: isRealistic
        ? '仅允许现实格斗/运动防身技能（如基础拳击、散打防身、柔道擒拿、长跑耐力），严禁玄幻/超自然技能！'
        : `契合「${chosenExisting}」世界观的武技、身法、心法或战斗技能，严禁同名/同源重复学习。`,
    };
  }

  if (matchedFantasy) {
    return {
      systemName: matchedFantasy.systemName,
      importance: matchedFantasy.importance,
      isRealistic: false,
      defaultRank: matchedFantasy.defaultRank,
      defaultMaxValue: matchedFantasy.defaultMaxValue,
      defaultCombatPower: matchedFantasy.defaultCombatPower,
      maxRealisticCombatPower: 185,
      allowedSkillHint: `契合「${matchedFantasy.systemName}」世界观的战斗技巧、功法或专属技能，严禁同名/同源重复学习。`,
    };
  }

  // Modern / Realistic world default -> 体质 (minor importance, restrained updates)
  return {
    systemName: '体质',
    importance: 'minor',
    isRealistic: true,
    defaultRank: '普通体质',
    defaultMaxValue: 100,
    defaultCombatPower: 95,
    maxRealisticCombatPower: 185,
    allowedSkillHint: '现实世界仅允许少量贴合设定的现实技能（如基础拳击、散打防身、柔道擒拿、长跑耐力），严禁出现超自然/玄幻招式！',
  };
}

// --- Strict Skill Normalization, Deduplication & Same-Type Merging Engine ---

const GENERIC_SKILL_CATEGORY_STEMS = new Set([
  '剑法', '剑术', '刀法', '刀术', '拳法', '掌法', '腿法', '指法', '枪法', '棍法',
  '身法', '步法', '轻功', '内功', '心法', '功法', '法术', '魔法', '魂技', '战技',
  '武技', '格斗', '防身', '防身术', '武术', '体术', '箭术', '暗器', '毒术', '阵法', '御剑',
]);

const SKILL_GENERIC_MODIFIER_PREFIX_RE =
  /^(?:第[一二三四五六七八九十\d]+(?:魂技|式|重|层|阶|招)[\s·:：-]*|初级|中级|高级|顶级|大师级?|宗师级?|入门级?|基础|进阶|强化|改良|改版|精进|高阶|低阶|简易|标准|实战|街头|校园|普通|常规|通用|专业|业余|现代|传统|女子|防身|自卫|应急|快速|极速|组合|连环|完美|极致|超级|终极|绝世|无双|霸王|狂暴|疾风|烈焰|寒冰|雷霆|紫电|暗影|幽冥|星辰|青云|蓝银|昊天|玄天|紫极|鬼影|八极|咏春|自由|综合|近身|近战|贴身)+/i;

const SKILL_TRAILING_NOISE_RE =
  /(?:[\s·•—\-]*(?:lv\.?\s*\d+|level\s*\d+|第?[一二三四五六七八九十\d]+(?:级|层|重|阶|段)|[（(][^）)]{1,14}[）)]|【[^】]{1,14}】|初阶|中阶|高阶|入门|精通|圆满|大成|小成|改|版|技|术|法))+$/gi;

const SKILL_SYNONYM_FAMILIES: Array<{ family: string; pattern: RegExp }> = [
  { family: 'boxing', pattern: /拳击|直拳|勾拳|摆拳|组合拳|刺拳/ },
  { family: 'sanda', pattern: /散打|搏击|自由搏击|踢拳|泰拳/ },
  { family: 'grappling', pattern: /擒拿|柔道|柔术|摔跤|过肩摔|锁技|裸绞|防身擒拿/ },
  { family: 'pole_vault', pattern: /撑杆跳|撑竿跳|蓝银撑杆/ },
  { family: 'taekwondo', pattern: /跆拳道|旋风踢|回旋踢/ },
  { family: 'karate', pattern: /空手道|手刀|正拳/ },
  { family: 'fencing', pattern: /击剑|花剑|佩剑|重剑/ },
  { family: 'archery', pattern: /射箭|弓箭|弓术|箭术/ },
  { family: 'running', pattern: /长跑|短跑|冲刺|田径|耐力跑|疾跑/ },
  { family: 'military_cqc', pattern: /军体拳|军用格斗|近身格斗|特战格斗|格斗术/ },
  { family: 'first_aid', pattern: /急救|止血|包扎|外伤处理/ },
  { family: 'meditation', pattern: /冥想|吐纳|打坐|导引|闭关修炼/ },
];

export function cleanSkillDisplayName(rawName: string): string {
  return String(rawName || '')
    .trim()
    .replace(/\s*(?:Lv\.?\s*\d+|Level\s*\d+)$/i, '')
    .replace(/^[【\[]|[】\]]$/g, '')
    .trim();
}

export function normalizeSkillCoreKey(rawName: string): string {
  return cleanSkillDisplayName(rawName)
    .replace(/[（(][^）)]*[）)]/g, '')
    .replace(/[\s·•・—\-_:：'"`《》「」【】\[\]]/g, '')
    .toLowerCase();
}

export function normalizeSkillStem(rawName: string): string {
  let s = normalizeSkillCoreKey(rawName);
  // Strip trailing rank/noise markers
  let prev = '';
  while (s && s !== prev) {
    prev = s;
    s = s.replace(SKILL_TRAILING_NOISE_RE, '');
  }
  // Strip common prefix/elemental/tier qualifiers ONLY if at least 2 chars remain
  const stripped = s.replace(SKILL_GENERIC_MODIFIER_PREFIX_RE, '');
  if (stripped.length >= 2) {
    s = stripped;
  }
  return s;
}

function getSkillSynonymFamily(rawName: string): string | null {
  const cleaned = normalizeSkillCoreKey(rawName);
  if (!cleaned) return null;
  for (const entry of SKILL_SYNONYM_FAMILIES) {
    if (entry.pattern.test(cleaned)) {
      return entry.family;
    }
  }
  return null;
}

function skillBigramSimilarity(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a === b) return 1;
  if (a.length < 2 || b.length < 2) return 0;
  const setA = new Set<string>();
  const setB = new Set<string>();
  for (let i = 0; i < a.length - 1; i++) setA.add(a.slice(i, i + 2));
  for (let i = 0; i < b.length - 1; i++) setB.add(b.slice(i, i + 2));
  let inter = 0;
  for (const bg of setA) {
    if (setB.has(bg)) inter++;
  }
  const union = setA.size + setB.size - inter;
  return union > 0 ? inter / union : 0;
}

/**
 * Strict same-skill / same-type detector:
 * - "蓝银撑杆跳" vs "撑杆跳" => TRUE (same core action stem + containment)
 * - "基础拳击" vs "拳击" / "实战拳击" => TRUE (same synonym family & stem)
 * - "基础剑法" vs "剑法" => TRUE (generic prefix + generic category)
 * - "独孤九剑" vs "太极剑法" => FALSE (two distinct named schools!)
 */
export function areSkillsSameTypeOrDuplicate(nameA: string, nameB: string): boolean {
  const coreA = normalizeSkillCoreKey(nameA);
  const coreB = normalizeSkillCoreKey(nameB);
  if (!coreA || !coreB) return false;
  if (coreA === coreB) return true;

  // 1. Synonym family match (e.g. 基础拳击 vs 组合拳击, 蓝银撑杆跳 vs 撑杆跳, 散打 vs 自由搏击)
  const famA = getSkillSynonymFamily(coreA);
  const famB = getSkillSynonymFamily(coreB);
  if (famA && famB && famA === famB) {
    return true;
  }

  // 2. Stem comparison (stripping modifiers like 蓝银/初级/基础/强化/改良)
  const stemA = normalizeSkillStem(coreA);
  const stemB = normalizeSkillStem(coreB);
  if (stemA && stemB && stemA === stemB) {
    // If the shared stem is a broad weapon/category noun (e.g. "剑法"), ONLY merge if at least one side
    // is a generic/unbranded variant (e.g. "剑法" or "基础剑法"), NOT two distinct named arts ("太极剑法" vs "辟邪剑法")!
    if (GENERIC_SKILL_CATEGORY_STEMS.has(stemA)) {
      const aOnlyGenericPrefix = coreA.replace(SKILL_GENERIC_MODIFIER_PREFIX_RE, '') === stemA || coreA === stemA;
      const bOnlyGenericPrefix = coreB.replace(SKILL_GENERIC_MODIFIER_PREFIX_RE, '') === stemB || coreB === stemB;
      if (aOnlyGenericPrefix && bOnlyGenericPrefix) return true;
      // If one is bare generic ("剑法") and the other is qualified ("基础剑法"), merge; if both have unique school prefixes, keep separate
      if (coreA === stemA || coreB === stemB) return true;
      return false;
    }
    return true;
  }

  // 3. Direct substring containment for specific technique names (e.g. "撑杆跳" inside "蓝银撑杆跳")
  const shorter = coreA.length <= coreB.length ? coreA : coreB;
  const longer = coreA.length <= coreB.length ? coreB : coreA;
  if (shorter.length >= 2 && longer.includes(shorter)) {
    // If shorter is NOT a bare generic weapon noun (like "拳"/"剑"), or if shorter >= 3 chars (like "撑杆跳", "过肩摔", "无影脚")
    if (!GENERIC_SKILL_CATEGORY_STEMS.has(shorter) && (shorter.length >= 3 || longer.endsWith(shorter))) {
      return true;
    }
    // Even if shorter IS a generic category (e.g. "剑法") and longer is just genericPrefix + shorter ("基础剑法")
    if (GENERIC_SKILL_CATEGORY_STEMS.has(shorter) && longer.replace(SKILL_GENERIC_MODIFIER_PREFIX_RE, '') === shorter) {
      return true;
    }
  }

  // 4. High stem containment or bigram overlap for closely related variants (>= 0.62)
  if (stemA.length >= 3 && stemB.length >= 3) {
    if (stemA.includes(stemB) || stemB.includes(stemA)) return true;
    if (skillBigramSimilarity(stemA, stemB) >= 0.62) return true;
  }

  return false;
}

export function inferSkillCategory(name: string, desc: string = '', isRealistic: boolean = false): string {
  const blob = `${name} ${desc}`;
  if (/内功|心法|吐纳|冥想|灵力|魂力修炼|蓄力|回蓝|恢复/.test(blob)) return isRealistic ? '体能' : '内功';
  if (/身法|轻功|步法|撑杆|闪避|移动|长跑|跑酷|跳跃|疾步/.test(blob)) return '身法';
  if (/防御|护盾|金钟|铁布衫|格挡|反制|招架|护体/.test(blob)) return '防御';
  if (/剑|刀|枪|棍|弓|箭|暗器|兵器/.test(blob)) return '兵器';
  if (/法术|魔法|咒语|火球|冰霜|雷电|元素|魂技|异能/.test(blob)) return isRealistic ? '专长' : '超凡技';
  if (/拳|掌|腿|踢|散打|搏击|擒拿|柔道|格斗|防身|空手道|跆拳道/.test(blob)) return '格斗';
  return isRealistic ? '防身' : '武技';
}

export function computeSkillPowerBonus(level: number, isRealistic: boolean): number {
  const lv = Math.max(1, Math.min(10, Math.round(level || 1)));
  return isRealistic ? Math.round(lv * 6) : Math.round(12 + lv * 18);
}

export function getSkillLevelTitle(level: number): string {
  const lv = Math.max(1, Math.min(10, Math.round(level || 1)));
  if (lv <= 1) return '初窥门径';
  if (lv === 2) return '渐入佳境';
  if (lv === 3) return '驾轻就熟';
  if (lv === 4) return '融会贯通';
  if (lv === 5) return '炉火纯青';
  if (lv === 6) return '出神入化';
  if (lv === 7) return '一代宗师';
  if (lv === 8) return '返璞归真';
  if (lv === 9) return '绝世无双';
  return '登峰造极';
}

const FANTASY_SKILL_IN_REALISTIC_RE =
  /御剑|飞剑|火球术|雷法|仙术|魂环|魂技|元婴|剑气|真气外放|降龙十八掌|九阳神功|魔法阵|瞬移|御空|炼丹|噬魂|魔气|灵力爆发/;

export function mergeAndUpgradeCharacterSkills(
  existingSkills: Array<Skill | string> = [],
  incomingSkills: Array<Skill | string> = [],
  options: {
    allowLevelUpOnMatch?: boolean;
    isRealistic?: boolean;
    maxSkills?: number;
  } = {}
): {
  skills: Skill[];
  learnedNames: string[];
  upgradedNames: Array<{ name: string; fromLevel: number; toLevel: number }>;
  mergedDuplicates: Array<{ dropped: string; kept: string }>;
} {
  const isRealistic = Boolean(options.isRealistic);
  const allowLevelUpOnMatch = Boolean(options.allowLevelUpOnMatch);
  const maxSkills = options.maxSkills ?? (isRealistic ? 6 : 16);

  const normalizeEntry = (raw: Skill | string): Skill | null => {
    if (!raw) return null;
    if (typeof raw === 'string') {
      const cleanName = cleanSkillDisplayName(raw);
      if (!cleanName || cleanName.length < 2) return null;
      if (isRealistic && FANTASY_SKILL_IN_REALISTIC_RE.test(cleanName)) return null;
      return {
        Name: cleanName,
        Description: '通过实战与练习掌握的实用技巧。',
        Level: 1,
        Category: inferSkillCategory(cleanName, '', isRealistic),
        Mastery: 0,
        PowerBonus: computeSkillPowerBonus(1, isRealistic),
      };
    }
    const cleanName = cleanSkillDisplayName(raw.Name || '');
    if (!cleanName || cleanName.length < 2) return null;
    if (isRealistic && FANTASY_SKILL_IN_REALISTIC_RE.test(`${cleanName} ${raw.Description || ''}`)) {
      return null;
    }
    const rawLv = Number(raw.Level);
    const lv = Number.isFinite(rawLv) && rawLv >= 1 ? Math.min(10, Math.round(rawLv)) : 1;
    const desc = String(raw.Description || '').trim() || '通过实战与练习掌握的实用技巧。';
    const cat = String(raw.Category || '').trim() || inferSkillCategory(cleanName, desc, isRealistic);
    const mastery = Number.isFinite(Number(raw.Mastery)) ? Math.max(0, Math.min(100, Math.round(Number(raw.Mastery)))) : 0;
    return {
      Name: cleanName,
      Description: desc,
      Level: lv,
      Category: cat,
      Mastery: mastery,
      PowerBonus: computeSkillPowerBonus(lv, isRealistic),
    };
  };

  // Pick the richer/more specific canonical name when merging two same-type skills
  // e.g. "撑杆跳" + "蓝银撑杆跳" => "蓝银撑杆跳" (more specific worldview name!)
  // e.g. "拳击" + "基础拳击" => keep "拳击" or whichever is cleaner if one is just "基础"+X
  const pickBetterSkillName = (existingName: string, incomingName: string): string => {
    const eCore = normalizeSkillCoreKey(existingName);
    const iCore = normalizeSkillCoreKey(incomingName);
    if (eCore === iCore) return existingName;
    const eStem = normalizeSkillStem(existingName);
    const iStem = normalizeSkillStem(incomingName);
    // If incoming is strictly more specific with a thematic/non-generic prefix (like 蓝银撑杆跳 vs 撑杆跳)
    const isJustBasicPrefix = (n: string) => /^(?:基础|初级|入门|普通|简易)/.test(n);
    if (iCore.includes(eCore) && !isJustBasicPrefix(incomingName)) return incomingName;
    if (eCore.includes(iCore) && !isJustBasicPrefix(existingName)) return existingName;
    if (isJustBasicPrefix(existingName) && !isJustBasicPrefix(incomingName) && iStem === eStem) return incomingName;
    return existingName;
  };

  const result: Skill[] = [];
  const learnedNames: string[] = [];
  const upgradedNames: Array<{ name: string; fromLevel: number; toLevel: number }> = [];
  const mergedDuplicates: Array<{ dropped: string; kept: string }> = [];

  // Phase 1: Deduplicate existing skills deterministically
  for (const rawEx of existingSkills || []) {
    const norm = normalizeEntry(rawEx);
    if (!norm) continue;
    const matchIdx = result.findIndex((s) => areSkillsSameTypeOrDuplicate(s.Name, norm.Name));
    if (matchIdx >= 0) {
      const prev = result[matchIdx];
      const betterName = pickBetterSkillName(prev.Name, norm.Name);
      const nextLv = Math.min(10, Math.max(prev.Level || 1, norm.Level || 1));
      const bestDesc = norm.Description.length > prev.Description.length ? norm.Description : prev.Description;
      result[matchIdx] = {
        ...prev,
        Name: betterName,
        Description: bestDesc,
        Level: nextLv,
        Category: prev.Category || norm.Category,
        Mastery: Math.max(prev.Mastery || 0, norm.Mastery || 0),
        PowerBonus: computeSkillPowerBonus(nextLv, isRealistic),
      };
      if (betterName !== norm.Name) mergedDuplicates.push({ dropped: norm.Name, kept: betterName });
      else if (betterName !== prev.Name) mergedDuplicates.push({ dropped: prev.Name, kept: betterName });
    } else {
      result.push(norm);
    }
  }

  // Phase 2: Merge incoming skills with strict same-type deduplication & upgrade
  for (const rawInc of incomingSkills || []) {
    const norm = normalizeEntry(rawInc);
    if (!norm) continue;
    const matchIdx = result.findIndex((s) => areSkillsSameTypeOrDuplicate(s.Name, norm.Name));
    if (matchIdx >= 0) {
      const prev = result[matchIdx];
      const prevLv = Math.max(1, prev.Level || 1);
      const incLv = Math.max(1, norm.Level || 1);
      const betterName = pickBetterSkillName(prev.Name, norm.Name);
      let nextLv = Math.max(prevLv, incLv);
      if (allowLevelUpOnMatch && nextLv === prevLv && prevLv < 10) {
        // Only auto-increment if incoming actually represents practice/upgrade/variant evolution
        nextLv = Math.min(10, prevLv + 1);
      }
      const bestDesc =
        norm.Description && norm.Description !== '通过实战与练习掌握的实用技巧。' && norm.Description.length >= prev.Description.length
          ? norm.Description
          : prev.Description;
      result[matchIdx] = {
        ...prev,
        Name: betterName,
        Description: bestDesc,
        Level: nextLv,
        Category: prev.Category || norm.Category,
        Mastery: nextLv > prevLv ? 0 : Math.max(prev.Mastery || 0, norm.Mastery || 0),
        PowerBonus: computeSkillPowerBonus(nextLv, isRealistic),
      };
      if (nextLv > prevLv) {
        upgradedNames.push({ name: betterName, fromLevel: prevLv, toLevel: nextLv });
      }
      if (norm.Name !== betterName) {
        mergedDuplicates.push({ dropped: norm.Name, kept: betterName });
      }
    } else if (result.length < maxSkills) {
      result.push(norm);
      learnedNames.push(norm.Name);
    }
  }

  return { skills: result, learnedNames, upgradedNames, mergedDuplicates };
}

export function sanitizeCharacterPowerSystem(
  rawPower: Partial<PowerSystem> | undefined,
  profile: WorldPowerSystemProfile,
  prevPower?: PowerSystem,
  options: { allowSkillLevelUp?: boolean } = {}
): PowerSystem {
  const baseSysName =
    (prevPower?.SystemName && !/^(?:基础能力|未知能力|无)$/.test(prevPower.SystemName) ? prevPower.SystemName : '') ||
    (rawPower?.SystemName && !/^(?:基础能力|未知能力|无)$/.test(rawPower.SystemName) ? rawPower.SystemName : '') ||
    profile.systemName;
  const importance: PowerSystemImportance =
    prevPower?.Importance || rawPower?.Importance || profile.importance;
  const isRealistic = importance === 'minor' || profile.isRealistic;

  const maxVal = Math.max(10, Number(rawPower?.MaxValue ?? prevPower?.MaxValue ?? profile.defaultMaxValue) || 100);
  const rawVal = Number(rawPower?.Value ?? prevPower?.Value ?? (isRealistic ? 35 : 15));
  const clampedVal = round1(Math.max(0, Math.min(maxVal, Number.isFinite(rawVal) ? rawVal : 15)), 15);

  const rawCp = Number(rawPower?.CombatPower ?? prevPower?.CombatPower ?? profile.defaultCombatPower);
  let boundedCp = Math.max(10, Math.round(Number.isFinite(rawCp) ? rawCp : profile.defaultCombatPower));
  if (isRealistic) {
    boundedCp = Math.min(profile.maxRealisticCombatPower, boundedCp);
  }

  const rawRank = String(rawPower?.Rank || prevPower?.Rank || profile.defaultRank).trim();
  const resolvedRank = rawRank && rawRank !== 'F' ? rawRank : (isRealistic ? profile.defaultRank : (rawRank || profile.defaultRank));

  const mergedSkillsRes = mergeAndUpgradeCharacterSkills(
    prevPower?.Skills || [],
    Array.isArray(rawPower?.Skills) ? rawPower.Skills : [],
    {
      allowLevelUpOnMatch: Boolean(options.allowSkillLevelUp),
      isRealistic,
    }
  );

  return {
    SystemName: baseSysName,
    Rank: resolvedRank,
    Value: clampedVal,
    MaxValue: maxVal,
    CombatPower: boundedCp,
    Importance: importance,
    Skills: mergedSkillsRes.skills,
  };
}

export interface EffectiveCombatRating {
  systemName: string;
  importance: PowerSystemImportance;
  isRealistic: boolean;
  baseCp: number;
  statusFactor: number;
  skillCompensation: number;
  effectiveCp: number;
  topSkillsSummary: string;
}

export function computeEffectiveCombatRating(
  powerSystem: PowerSystem | undefined,
  stamina: number = 90,
  statusScore: number = 85,
  fallbackContext: string = ''
): EffectiveCombatRating {
  const profile = inferWorldPowerSystemProfile(fallbackContext, undefined, powerSystem?.SystemName);
  const isRealistic = (powerSystem?.Importance || profile.importance) === 'minor';
  const baseCp = Math.max(10, Math.round(Number(powerSystem?.CombatPower) || (Number(powerSystem?.Value) || 10) * (isRealistic ? 2.5 : 10)));

  // Fatigue / low status hurts base combat output, which skilled techniques can compensate for!
  const avgCondition = (Math.max(0, Math.min(100, stamina)) + Math.max(0, Math.min(100, statusScore))) / 2;
  let statusFactor = 1.0;
  if (avgCondition < 25) statusFactor = 0.68;
  else if (avgCondition < 45) statusFactor = 0.82;
  else if (avgCondition < 65) statusFactor = 0.92;
  else if (avgCondition >= 85) statusFactor = 1.06;

  const skills = Array.isArray(powerSystem?.Skills) ? powerSystem.Skills : [];
  let skillCompensation = 0;
  for (const sk of skills) {
    const lv = Math.max(1, Math.min(10, Number(sk?.Level) || 1));
    skillCompensation += Number.isFinite(Number(sk?.PowerBonus))
      ? Number(sk.PowerBonus)
      : computeSkillPowerBonus(lv, isRealistic);
  }
  // Cap skill compensation realistically so skills meaningfully rescue weak power/status without breaking physics
  const maxSkillComp = isRealistic ? Math.round(baseCp * 0.55 + 25) : Math.round(baseCp * 0.85 + 90);
  skillCompensation = Math.min(maxSkillComp, Math.round(skillCompensation));

  const effectiveCp = Math.max(10, Math.round(baseCp * statusFactor + skillCompensation));
  const topSkillsSummary = skills.length > 0
    ? skills
        .slice()
        .sort((a, b) => (b.Level || 1) - (a.Level || 1))
        .slice(0, 5)
        .map((s) => `${s.Name}(Lv.${s.Level || 1}/${getSkillLevelTitle(s.Level || 1)},+${s.PowerBonus ?? computeSkillPowerBonus(s.Level || 1, isRealistic)})`)
        .join('、')
    : '暂无战斗技能';

  return {
    systemName: powerSystem?.SystemName || profile.systemName,
    importance: powerSystem?.Importance || profile.importance,
    isRealistic,
    baseCp,
    statusFactor,
    skillCompensation,
    effectiveCp,
    topSkillsSummary,
  };
}

export interface PowerAndSkillCheckReport {
  profile: WorldPowerSystemProfile;
  rating: EffectiveCombatRating;
  combatActive: boolean;
  assassinationThreat: boolean;
  hiddenMasterTrial: boolean;
  trainingOrLearning: boolean;
  manualOrElixir: boolean;
  guidanceText: string;
}

const ASSASSINATION_RE = /刺杀|暗杀|伏击|埋伏|死士|杀手|偷袭|绝杀|袭杀|毒杀|围杀|狙击|致命一击/;
const HIDDEN_MASTER_TRIAL_RE = /隐秘强者|隐世高人|高人指点|前辈考验|宗师试炼|秘境历练|禁地历练|险地历练|传承考验|传功|剑冢|试炼塔/;
const COMBAT_BRAWL_RE = /打架|战斗|交手|切磋|比武|挑衅|霸凌|欺负|群殴|防身|反击|出手|迎战|对决|厮杀|格斗|动手|揍|教训|保护.*不被打/;
const TRAINING_LEARNING_RE = /锻炼|健身|跑步|俯卧撑|举铁|练拳|练功|修炼|打坐|吐纳|习武|学剑|学招|学技能|学习.*(?:拳|剑|刀|掌|腿|招|技|术|防身|散打|搏击|格斗|魂技)|练习|特训|切磋领悟|钻研招式/;
const MANUAL_OR_ELIXIR_RE = /秘籍|秘笈|功法|剑谱|刀谱|拳谱|魂骨|吸收魂环|秘药|丹药|洗髓丹|筑基丹|试剂|基因药剂|强化液|体能药剂|血清|灵草|天材地宝/;

export function evaluatePowerAndSkillChecks(state: GameState, userInput: string): PowerAndSkillCheckReport {
  const loreBlob = `${state.World_Lore || ''} ${state.Plot_Outline || ''} ${state.Template_Name || ''} ${state.Template_Description || ''}`;
  const protPower = state.Protagonist?.PowerSystem;
  const profile = inferWorldPowerSystemProfile(loreBlob, undefined, protPower?.SystemName);
  const stamina = Number(state.Protagonist?.Stamina ?? state.Player_Stats?.Stamina ?? 90);
  const statusScore = Number(state.Protagonist?.StatusScore ?? state.Player_Stats?.Status ?? 85);
  const intel = round1(state.Protagonist?.Intelligence ?? state.Player_Stats?.Intelligence, 50);

  const rating = computeEffectiveCombatRating(protPower, stamina, statusScore, loreBlob);
  const triggeredEvText = (state.World_Events || [])
    .filter((e) => e.status === 'triggered')
    .map((e) => `${e.title} ${e.summary} ${e.purpose || ''}`)
    .join(' ');
  const checkBlob = `${userInput}\n${triggeredEvText}`;

  const assassinationThreat = ASSASSINATION_RE.test(checkBlob);
  const hiddenMasterTrial = HIDDEN_MASTER_TRIAL_RE.test(checkBlob);
  const combatActive = COMBAT_BRAWL_RE.test(checkBlob) || assassinationThreat;
  const trainingOrLearning = TRAINING_LEARNING_RE.test(checkBlob);
  const manualOrElixir = MANUAL_OR_ELIXIR_RE.test(checkBlob);

  const lines: string[] = [];
  const protName = state.Protagonist?.Name || '主角';
  const existingSkillNames = (protPower?.Skills || []).map((s) => `${s.Name}(Lv.${s.Level || 1})`).join('、') || '无';

  // Always inject a compact baseline if realistic mode or if any combat/power trigger is active
  if (combatActive || hiddenMasterTrial || trainingOrLearning || manualOrElixir) {
    lines.push(
      `【武力值与战斗技能判定系统（体系：${rating.systemName}｜重要度：${rating.isRealistic ? '现实世界·次要体质' : '核心战斗体系'}）】`
    );
    lines.push(
      `- 主角「${protName}」当前${rating.systemName}：境界「${protPower?.Rank || profile.defaultRank}」，数值 ${(protPower?.Value ?? 10).toFixed(1)}/${protPower?.MaxValue || 100}，基础战力 ${rating.baseCp}，状态系数 ×${rating.statusFactor.toFixed(2)}（精力${stamina}/状态${statusScore}），技能弥补加成 +${rating.skillCompensation} → **综合实战战力 = ${rating.effectiveCp}**。`
    );
    lines.push(`- 已掌握技能（严格去重池）：${rating.topSkillsSummary}。`);

    if (rating.skillCompensation >= (rating.isRealistic ? 12 : 35) && (rating.statusFactor < 0.95 || rating.baseCp < 160)) {
      lines.push(
        `- **技能弥补判定生效**：主角虽基础${rating.systemName}或当前体力状态偏弱，但凭熟练技能（+${rating.skillCompensation} 战力补偿）可通过借力打力、预判卸力或招式衔接明显弥补短板！`
      );
    }

    if (assassinationThreat) {
      const lethalThreshold = rating.isRealistic ? 115 : 180;
      if (rating.effectiveCp < lethalThreshold * 0.72) {
        lines.push(
          `- **⚠️ 刺杀/绝境致命武力红线（CRITICAL）**：主角综合战力（${rating.effectiveCp}）严重低于刺杀威胁基准（${lethalThreshold}）！若主角硬拼且无外援解围或高阶保命脱身技，**必须在剧情中判定为重创濒死甚至当场暴毙（惨痛败北）**，严禁无视战力差距强行反杀！`
        );
      } else if (rating.effectiveCp < lethalThreshold) {
        lines.push(
          `- **刺杀险象判定**：主角综合战力（${rating.effectiveCp}）略低于刺杀威胁（${lethalThreshold}），硬扛会负伤，需依靠已有技能周旋、借助地形或队友配合才可险胜脱身。`
        );
      } else {
        lines.push(
          `- **刺杀反制判定**：主角综合战力（${rating.effectiveCp}）足以正面拆招，可凭借${rating.systemName}与技能化险为夷甚至生擒/击退刺客。`
        );
      }
    }

    if (hiddenMasterTrial) {
      const reqPower = rating.isRealistic ? 120 : 190;
      const reqIntel = 62;
      const powerOk = rating.effectiveCp >= reqPower;
      const intelOk = intel >= reqIntel;
      if (powerOk && intelOk) {
        lines.push(
          `- **隐秘强者历练双重达标（武力 ${rating.effectiveCp}≥${reqPower} 且 智力 ${intel}≥${reqIntel}）**：主角根骨与悟性兼备，可顺利通过考验，获得高人真传（大幅提升${rating.systemName}并解锁/升级高阶技能）！`
        );
      } else {
        lines.push(
          `- **隐秘强者历练门槛不足（需综合战力≥${reqPower} 且 智力≥${reqIntel}｜当前：战力 ${rating.effectiveCp} / 智力 ${intel}）**：${!powerOk ? '基础武力不足以承受威压或拆招；' : ''}${!intelOk ? '悟性智力不足以领悟深奥法门；' : ''}不可直接白给顶级传承，仅可获得点拨、皮肉之苦或要求先苦修再来！`
        );
      }
    }

    if (combatActive && !assassinationThreat) {
      // Compare against active characters' power if present
      const activePowerChars = (state.Characters || [])
        .filter((c) => !isCharacterDead(c) && !/^(?:offline|离线)$/i.test(String(c.Status || '')))
        .filter((c) => c.PowerSystem)
        .map((c) => `${c.Name}(${c.PowerSystem!.Rank}/战力${c.PowerSystem!.CombatPower ?? 100}/技能:${(c.PowerSystem!.Skills || []).map((s) => `${s.Name}Lv.${s.Level || 1}`).join('、') || '无'})`);
      lines.push(
        `- **战斗/冲突武力判定**：必须以主角综合实战战力（${rating.effectiveCp}，含技能弥补+${rating.skillCompensation}）与对手实力作客观比对，写出招式拆解、体能消耗与合理胜负；${activePowerChars.length > 0 ? `在场角色战力参考：${activePowerChars.join('；')}。` : ''}`
      );
    }

    if (trainingOrLearning) {
      lines.push(
        `- **锻炼/习技与严格防重铁律**：可通过循序渐进的练习小幅提升${rating.systemName}，或学会新战斗技巧/深化已有招式。**严禁重复学习同类技能**（例如已有「蓝银撑杆跳」就绝不能再学一个「撑杆跳」；已有「拳击」就不能再加「基础拳击」），遇到同源技能请直接提升其 \`Level\` 等级（Lv.1→Lv.2…→Lv.10）并在描述中写明精进！已有技能清单：${existingSkillNames}。`
      );
    }

    if (manualOrElixir) {
      lines.push(
        `- **秘籍/秘药/试剂增益判定**：获得并研读秘籍、服用秘药/强化试剂/丹药或吸收魂环，可在正文中真实提升${rating.systemName}数值与战力，并解锁对应新技能（或让已有同类技能直接升阶），请同步更新 JSON 中的 \`PowerSystem\`。`
      );
    }

    if (rating.isRealistic) {
      lines.push(
        `- **现实世界体质修正铁律**：本模板为现实世界观（体系：**${rating.systemName}**），武力体质属于次要辅助属性。仅在校园霸凌、防身冲突、系统健身或特殊试剂事件中适度触发，技能上限严格限制为现实技巧（如拳击、散打、柔道防身），**严禁编造任何内力/灵气/超能力招式**！`
      );
    }
  } else if (rating.isRealistic) {
    // Even on ordinary realistic turns, add a 1-line guard so LLM doesn't randomly inflate 体质
    lines.push(
      `【现实体质克制提示】当前为现实世界（体系：${rating.systemName}，战力 ${rating.baseCp}），普通日常对话/学习/约会无需改动 \`PowerSystem\`，仅在健身锻炼、冲突霸凌或特殊药剂事件时更新。`
    );
  }

  return {
    profile,
    rating,
    combatActive,
    assassinationThreat,
    hiddenMasterTrial,
    trainingOrLearning,
    manualOrElixir,
    guidanceText: lines.join('\n'),
  };
}

export function evaluatePowerAndSkillProgression(params: {
  prevState: GameState;
  protagonist: Protagonist;
  characters: Character[];
  userInput: string;
  narrative: string;
  rawProtPowerPatch?: Partial<PowerSystem>;
  eventOutcomePowerDelta: number;
  day: number;
}): { notes: string[] } {
  const {
    prevState,
    protagonist,
    characters,
    userInput,
    narrative,
    rawProtPowerPatch,
    eventOutcomePowerDelta,
    day,
  } = params;

  const notes: string[] = [];
  const loreBlob = `${prevState.World_Lore || ''} ${prevState.Plot_Outline || ''} ${prevState.Template_Name || ''} ${prevState.Template_Description || ''}`;
  const prevProtPower = prevState.Protagonist?.PowerSystem;
  const profile = inferWorldPowerSystemProfile(loreBlob, undefined, prevProtPower?.SystemName || protagonist.PowerSystem?.SystemName);
  const isRealistic = (prevProtPower?.Importance || protagonist.PowerSystem?.Importance || profile.importance) === 'minor';

  const combinedText = `${userInput}\n${narrative}`;
  const hasTraining = TRAINING_LEARNING_RE.test(combinedText);
  const hasCombat = COMBAT_BRAWL_RE.test(combinedText) || ASSASSINATION_RE.test(combinedText);
  const hasManualOrElixir = MANUAL_OR_ELIXIR_RE.test(combinedText);
  const hasTrial = HIDDEN_MASTER_TRIAL_RE.test(combinedText);
  const powerEventOccurred = hasTraining || hasCombat || hasManualOrElixir || hasTrial || eventOutcomePowerDelta !== 0;

  // 1. Protagonist PowerSystem sanitization, skill deduplication/upgrading, and smooth progression
  const prevSkills = prevProtPower?.Skills || [];
  const incomingProtSkills = Array.isArray(rawProtPowerPatch?.Skills)
    ? rawProtPowerPatch.Skills
    : (protagonist.PowerSystem?.Skills || []);

  // In realistic worlds without any training/combat/reagent/event trigger, keep PowerSystem stable (restrained updates!)
  if (isRealistic && !powerEventOccurred && prevProtPower) {
    const dedupOnly = mergeAndUpgradeCharacterSkills(prevSkills, [], { isRealistic: true, allowLevelUpOnMatch: false });
    protagonist.PowerSystem = {
      ...prevProtPower,
      SystemName: prevProtPower.SystemName || profile.systemName,
      Importance: 'minor',
      Skills: dedupOnly.skills,
    };
  } else {
    const allowLevelUp = hasTraining || hasCombat || hasManualOrElixir || hasTrial;
    const skillRes = mergeAndUpgradeCharacterSkills(prevSkills, incomingProtSkills, {
      allowLevelUpOnMatch: allowLevelUp,
      isRealistic,
    });

    const prevVal = round1(prevProtPower?.Value, isRealistic ? 35 : 15);
    const maxVal = Math.max(10, Number(protagonist.PowerSystem?.MaxValue ?? prevProtPower?.MaxValue ?? profile.defaultMaxValue) || 100);
    const prevCp = Math.max(10, Math.round(Number(prevProtPower?.CombatPower ?? profile.defaultCombatPower)));

    // Compute bounded value & combat power delta
    let rawValDelta = 0;
    if (rawProtPowerPatch?.Value !== undefined && Number.isFinite(Number(rawProtPowerPatch.Value))) {
      rawValDelta = Number(rawProtPowerPatch.Value) - prevVal;
    }
    if (rawValDelta === 0 && powerEventOccurred) {
      if (hasManualOrElixir) rawValDelta = isRealistic ? 1.5 : 4.5;
      else if (hasTrial) rawValDelta = isRealistic ? 1.0 : 3.5;
      else if (hasTraining) rawValDelta = isRealistic ? 0.5 : 1.5;
      else if (hasCombat) rawValDelta = isRealistic ? 0.3 : 1.0;
    }
    // Clamp per-turn power growth so it grows gradually & realistically
    const maxPosDelta = hasManualOrElixir || hasTrial ? (isRealistic ? 3.5 : 12) : (isRealistic ? 1.5 : 4.5);
    const maxNegDelta = hasCombat ? (isRealistic ? -2 : -5) : -1;
    const clampedValDelta = round1(Math.max(maxNegDelta, Math.min(maxPosDelta, rawValDelta)), 0);
    // Avoid double-counting eventOutcomePowerDelta (already applied to protagonist.PowerSystem.Value)
    const baseAfterEvent = eventOutcomePowerDelta !== 0 ? round1(protagonist.PowerSystem?.Value, prevVal) : prevVal;
    const nextVal = round1(Math.max(0, Math.min(maxVal, baseAfterEvent + (eventOutcomePowerDelta !== 0 ? 0 : clampedValDelta))), baseAfterEvent);

    let nextCp = prevCp;
    if (eventOutcomePowerDelta !== 0 && protagonist.PowerSystem?.CombatPower !== undefined) {
      nextCp = Math.round(Number(protagonist.PowerSystem.CombatPower));
    } else if (rawProtPowerPatch?.CombatPower !== undefined && Number.isFinite(Number(rawProtPowerPatch.CombatPower))) {
      const cpDiff = Number(rawProtPowerPatch.CombatPower) - prevCp;
      const maxCpJump = hasManualOrElixir || hasTrial ? (isRealistic ? 12 : 85) : (isRealistic ? 6 : 35);
      nextCp = prevCp + Math.round(Math.max(-25, Math.min(maxCpJump, cpDiff)));
    } else if (clampedValDelta !== 0) {
      nextCp = prevCp + Math.round(clampedValDelta * (isRealistic ? 2.5 : 8));
    }
    nextCp = Math.max(10, isRealistic ? Math.min(profile.maxRealisticCombatPower, nextCp) : nextCp);

    const sysName = prevProtPower?.SystemName && !/^(?:基础能力|未知能力|无)$/.test(prevProtPower.SystemName)
      ? prevProtPower.SystemName
      : profile.systemName;
    const resolvedRank = String(rawProtPowerPatch?.Rank || protagonist.PowerSystem?.Rank || prevProtPower?.Rank || profile.defaultRank).trim();

    protagonist.PowerSystem = {
      SystemName: sysName,
      Rank: resolvedRank && resolvedRank !== 'F' ? resolvedRank : (isRealistic ? profile.defaultRank : resolvedRank || profile.defaultRank),
      Value: nextVal,
      MaxValue: maxVal,
      CombatPower: nextCp,
      Importance: isRealistic ? 'minor' : (prevProtPower?.Importance || profile.importance),
      Skills: skillRes.skills,
    };

    if (nextVal > prevVal + 0.05 || nextCp > prevCp + 1) {
      notes.push(`${protagonist.Name}${sysName}提升：${prevVal.toFixed(1)}→${nextVal.toFixed(1)}（战力 ${prevCp}→${nextCp}）`);
    }
    for (const ln of skillRes.learnedNames) {
      notes.push(`${protagonist.Name}习得新技能【${ln} Lv.1】`);
    }
    for (const ug of skillRes.upgradedNames) {
      notes.push(`${protagonist.Name}技能【${ug.name}】精进升级：Lv.${ug.fromLevel}→Lv.${ug.toLevel}（${getSkillLevelTitle(ug.toLevel)}）`);
    }
    for (const md of skillRes.mergedDuplicates) {
      notes.push(`同类技能归并去重：「${md.dropped}」已并入「${md.kept}」避免重复学习`);
    }
  }

  // 2. Deduplicate & sanitize every Character's PowerSystem too (so heroines also get clean worldview naming & skill upgrades!)
  for (const ch of characters) {
    if (!ch) continue;
    const prevChar = (prevState.Characters || []).find((pc) => normEntityKey(pc.Name) === normEntityKey(ch.Name));
    if (ch.PowerSystem || prevChar?.PowerSystem) {
      const charPrevSkills = prevChar?.PowerSystem?.Skills || [];
      const charCurSkills = ch.PowerSystem?.Skills || [];
      const charSkillRes = mergeAndUpgradeCharacterSkills(charPrevSkills, charCurSkills, {
        allowLevelUpOnMatch: hasCombat || hasTraining || hasManualOrElixir,
        isRealistic,
      });
      ch.PowerSystem = {
        ...sanitizeCharacterPowerSystem(ch.PowerSystem, profile, prevChar?.PowerSystem, { allowSkillLevelUp: false }),
        Skills: charSkillRes.skills,
      };
      for (const ug of charSkillRes.upgradedNames) {
        notes.push(`${ch.Name}技能【${ug.name}】精进：Lv.${ug.fromLevel}→Lv.${ug.toLevel}`);
      }
    }
  }

  void day;
  return { notes };
}

// ============================================================================
// Inventory Deduplication, Special Tagging & Two-Way Anti-Hallucination Guard
// ============================================================================

const SPECIAL_ITEM_KEYWORD_REGEX =
  /(?:钥匙|门禁卡|通行证|房卡|证据|账本|流水|录音|录像|视频|合同|协议|密信|遗嘱|令牌|芯片|样本|U盘|硬盘|凭证|配方|秘籍|密匙|密钥|信物|手令|印章|公章|病历|清单|底片|档案袋|授权书|研究笔记|设计图|图纸)/i;

const VAGUE_SPECIAL_ONLY_REGEX =
  /^(?:钥匙|门禁卡|通行证|房卡|证据|账本|录音|合同|密信|令牌|芯片|样本|U盘|凭证|配方|密匙|密钥|信物|手令)$/i;

export function normalizeItemKey(raw: string): string {
  return String(raw || '')
    .trim()
    .replace(/\.txt$/i, '')
    .replace(/[【】\[\]（）()《》「」"'`·•\s]/g, '')
    .toLowerCase();
}

export function getInventoryItemName(item: string | InventoryItem | null | undefined): string {
  if (!item) return '';
  if (typeof item === 'string') return item.trim();
  return String(item.Name || '').trim();
}

export function inferInventoryItemType(name: string, desc: string = '', rawType?: string): InventoryItemType {
  const t = String(rawType || '').trim().toLowerCase();
  if (t === 'special' || t === 'evidence' || t === 'key' || t === 'consumable' || t === 'equipment' || t === 'normal') {
    return t as InventoryItemType;
  }
  const blob = `${stripTxtExtension(name)} ${desc}`;
  if (/证据|账本|流水|录音|录像|合同|密信|档案|病历|授权书|凭证/.test(blob)) return 'evidence';
  if (/钥匙|门禁卡|房卡|通行证|令牌|密匙|密钥|手令/.test(blob)) return 'key';
  if (/样本|配方|研究|图纸|设计图|秘籍|芯片|U盘|核心|信物|印章/.test(blob)) return 'special';
  if (/药|丹|盒饭|食物|饮料|咖啡|奶茶|水|零食|便当|面包/.test(blob)) return 'consumable';
  return 'normal';
}

export function isSpecialInventoryItem(item: string | InventoryItem | null | undefined): boolean {
  if (!item) return false;
  if (typeof item === 'string') return SPECIAL_ITEM_KEYWORD_REGEX.test(stripTxtExtension(item));
  if (item.IsSpecial || item.IsEvidence || item.IsTxtFile) return true;
  if (item.Type && (item.Type === 'special' || item.Type === 'evidence' || item.Type === 'key')) return true;
  return SPECIAL_ITEM_KEYWORD_REGEX.test(`${stripTxtExtension(item.Name || '')} ${item.Identifier || ''} ${item.Description || ''}`);
}

export function normalizeInventoryItem(raw: string | Partial<InventoryItem>): string | InventoryItem {
  if (typeof raw === 'string') {
    const clean = raw.trim();
    if (!clean) return '';
    if (SPECIAL_ITEM_KEYWORD_REGEX.test(clean)) {
      const inferredType = inferInventoryItemType(clean);
      return {
        Name: clean,
        Description: `${clean}（关键特殊物品/凭证）`,
        Type: inferredType,
        IsSpecial: true,
        Identifier: clean,
      };
    }
    return clean;
  }
  if (!raw || typeof raw !== 'object') return '';
  const name = String(raw.Name || '').trim();
  if (!name) return '';
  const desc = String(raw.Description || '').trim();
  const inferredType = inferInventoryItemType(name, desc, raw.Type);
  const isSpec = Boolean(raw.IsSpecial) || inferredType === 'special' || inferredType === 'evidence' || inferredType === 'key' || SPECIAL_ITEM_KEYWORD_REGEX.test(name);
  if (!desc && !isSpec && !raw.Type && !raw.Identifier && !raw.LinkedEventId && raw.Value === undefined) {
    return name;
  }
  return {
    Name: name,
    Description: desc || (isSpec ? `${name}（关键特殊物品）` : ''),
    Type: inferredType,
    IsSpecial: isSpec || undefined,
    Identifier: raw.Identifier ? String(raw.Identifier).trim() : (isSpec ? name : undefined),
    LinkedEventId: raw.LinkedEventId ? String(raw.LinkedEventId).trim() : undefined,
    Value: Number.isFinite(Number(raw.Value)) ? Number(raw.Value) : undefined,
  };
}

export function mergeInventoryList(
  prevInv: Array<string | InventoryItem> | undefined,
  addedItems: Array<string | Partial<InventoryItem>> = [],
  removedItems: Array<string | Partial<InventoryItem>> = [],
  options?: { treatAddedAsDelta?: boolean }
): Array<string | InventoryItem> {
  return mergeInventoryTurn(prevInv, addedItems, removedItems, options);
}

export function hasInventoryItem(
  inv: Array<string | InventoryItem> | undefined,
  query: string
): boolean {
  const qClean = stripTxtExtension(String(query || '').trim());
  const qKey = normalizeItemKey(qClean);
  const qCore = normalizeItemCoreKey(qClean);
  if (!qKey && !qCore) return false;

  const qCodes = qClean.match(/(?:\d{2,}|[A-Za-z]-?\d+)/g) || [];
  const items = Array.isArray(inv) ? inv : [];

  for (const item of items) {
    const name = getInventoryItemName(item);
    const nameNoExt = stripTxtExtension(name);
    const id = typeof item === 'string' ? '' : String(item.Identifier || '').trim();
    const fileName = typeof item === 'string' ? '' : String(item.FileName || '').trim();
    const fileNameNoExt = stripTxtExtension(fileName);
    const txtHeaderTitle =
      typeof item !== 'string' && item.TxtContent
        ? (item.TxtContent.match(/【文档名称】([^\r\n]+)/)?.[1] || '').trim()
        : '';
    const candidates = Array.from(
      new Set([name, nameNoExt, id, fileName, fileNameNoExt, stripTxtExtension(txtHeaderTitle)].filter(Boolean))
    );

    for (const cand of candidates) {
      const cKey = normalizeItemKey(cand);
      const cCore = normalizeItemCoreKey(cand);
      if (!cKey && !cCore) continue;
      if ((qKey && cKey === qKey) || (qCore && cCore === qCore)) return true;
      // If query has a crisp identifier code (e.g. "001"), candidate MUST share those codes
      if (qCodes.length > 0 && !qCodes.every(code => cand.toLowerCase().includes(code.toLowerCase()))) {
        continue;
      }
      if (qKey.length >= 3 && (cKey.includes(qKey) || (cKey.length >= 4 && qKey.includes(cKey)))) {
        return true;
      }
      if (qCore.length >= 3 && (cCore.includes(qCore) || (cCore.length >= 4 && qCore.includes(cCore)))) {
        return true;
      }
    }
  }
  return false;
}

export interface UnownedItemWarning {
  attemptedItem: string;
  reason: string;
}

export function detectUnownedItemUsageInInput(
  userInput: string,
  inventory: Array<string | InventoryItem> | undefined
): UnownedItemWarning[] {
  const text = String(userInput || '').trim();
  if (!text) return [];
  const warnings: UnownedItemWarning[] = [];
  const seen = new Set<string>();

  // Match phrases like "拿出001号生物实验室钥匙解锁" / "出示资产转移证据.txt" / "用门禁卡刷开"
  const actionRegex =
    /(?:拿出|掏出|出示|亮出|递出|使用|拿着|凭借|凭|用|刷)\s*([0-9A-Za-z\u4e00-\u9fa5·\-_]{1,20}?(?:钥匙|门禁卡|通行证|房卡|证据|账本|流水|录音|录像|合同|协议|密信|令牌|芯片|样本|U盘|硬盘|凭证|配方|密匙|密钥|信物|手令|印章|授权书|研究笔记|设计图|报告|档案|文件|遗嘱|契约)(?:\.txt)?)/gi;

  let m: RegExpExecArray | null;
  while ((m = actionRegex.exec(text)) !== null) {
    const rawPhrase = stripTxtExtension(
      String(m[1] || '').trim().replace(/^(?:那张|那把|这把|这张|那个|这个|那份|这份|手中的|手里的|我的|自己带的)/, '').trim()
    );
    if (!rawPhrase || rawPhrase.length < 2) continue;
    // Skip ultra-generic single-noun mentions like "文件"/"资料"/"报告" when not prefixed
    if (/^(?:文件|报告|档案|证据|合同|协议)$/.test(rawPhrase)) continue;
    const norm = normalizeItemKey(rawPhrase);
    if (!norm || seen.has(norm)) continue;
    seen.add(norm);

    if (!hasInventoryItem(inventory, rawPhrase)) {
      warnings.push({
        attemptedItem: rawPhrase,
        reason: `背包中实际并不存在「${rawPhrase}」`,
      });
    }
  }

  return warnings;
}

export function isVagueSpecialItemName(name: string): boolean {
  return VAGUE_SPECIAL_ONLY_REGEX.test(String(name || '').trim());
}

// ============================================================================
// Worldview Price Table, Stamina (精力), Status (状态) & Stats Sync
// ============================================================================

export function buildDefaultPriceTable(loreOrDesc: string = ''): PriceTableEntry[] {
  const text = String(loreOrDesc || '');
  if (/修仙|玄幻|仙侠|宗门|灵石|筑基|丹药|修士|江湖|武侠|古代|朝堂|皇宫|客栈|银两|铜钱/.test(text)) {
    const isXianxia = /修仙|灵石|筑基|宗门|金丹|灵脉/.test(text);
    const unit = isXianxia ? '灵石' : '两';
    return [
      { category: 'food', item: isXianxia ? '坊市灵谷简餐/茶水' : '巷口客栈素面汤饼', price: isXianxia ? 2 : 10, unit, note: '饱腹基础回复精力' },
      { category: 'luxury', item: isXianxia ? '灵膳雅座一席' : '酒楼包厢上等酒菜', price: isXianxia ? 30 : 120, unit, note: '招待同行或结交要人' },
      { category: 'lodging', item: isXianxia ? '上等聚灵厢房' : '上房歇宿', price: isXianxia ? 10 : 30, unit: `${unit}/晚` },
      { category: 'medical', item: isXianxia ? '下品回气丹/止血散' : '金疮药/内伤丸', price: isXianxia ? 15 : 50, unit },
      { category: 'gift', item: isXianxia ? '云锦法衣/玉簪' : '绸缎衣裙/步摇礼物', price: isXianxia ? 80 : 250, unit },
      { category: 'transport', item: isXianxia ? '跨城传讯符/灵舟船票' : '雇马车远行/驿递加急', price: isXianxia ? 20 : 40, unit },
    ];
  }
  if (/西欧|贵族|学院|骑士|公爵|伯爵|王室|魔法|魔晶|金币|银币/.test(text)) {
    return [
      { category: 'food', item: '街角烘焙面包与红茶', price: 15, unit: '银币' },
      { category: 'luxury', item: '双人正装晚宴', price: 240, unit: '金币' },
      { category: 'transport', item: '城内双驾马车包车', price: 60, unit: '金币' },
      { category: 'gift', item: '定制蕾丝礼服或宝石胸针', price: 1200, unit: '金币' },
      { category: 'medical', item: '中阶魔力药剂或手抄文献', price: 600, unit: '金币' },
    ];
  }
  return [
    { category: 'food', item: '校园食堂/快餐简餐', price: 25, unit: '元/份', note: '恢复日常精力与基本状态' },
    { category: 'food', item: '咖啡馆双人拿铁/奶茶', price: 58, unit: '元' },
    { category: 'food', item: '商场特色餐厅双人正餐', price: 260, unit: '元' },
    { category: 'luxury', item: '五星酒店包厢/私房菜', price: 1800, unit: '元' },
    { category: 'transport', item: '市内打车/跨区网约车', price: 42, unit: '元' },
    { category: 'gift', item: '护手霜/香水小样/花束', price: 280, unit: '元' },
    { category: 'luxury', item: '智能手表/轻奢首饰/定制礼物', price: 3600, unit: '元' },
    { category: 'service', item: '短途兼职或外包收益参考', price: 420, unit: '元/次' },
  ];
}

export function computeStatusLabel(statusScore: number, fatigued: boolean = false): string {
  const s = Math.max(0, Math.min(100, Math.round(statusScore)));
  if (s >= 88) return '神采奕奕';
  if (s >= 72) return '状态良好';
  if (s >= 54) return fatigued ? '略显困倦' : '状态平稳';
  if (s >= 35) return fatigued ? '疲惫困顿' : '精神欠佳';
  return '精力透支·急需休整';
}

export function syncProtagonistAndPlayerStats(state: Partial<GameState>): void {
  if (!state) return;
  const p = state.Protagonist;
  const ps = state.Player_Stats;

  const charm = Math.max(0, Math.min(100, round1(p?.Charm ?? ps?.Charm, 50)));
  const intel = Math.max(0, Math.min(100, round1(p?.Intelligence ?? ps?.Intelligence, 50)));
  const wisdom = Math.max(0, Math.min(100, round1(p?.Wisdom ?? charm, 50)));
  const stamina = Math.max(0, Math.min(100, Math.round(Number(p?.Stamina ?? ps?.Stamina ?? 90))));
  const rawStatus = p?.StatusScore ?? ps?.Status;
  const statusScore = Math.max(0, Math.min(100, Math.round(Number(rawStatus ?? Math.min(100, Math.round(stamina * 0.8 + 14))))));
  const strength = Math.max(0, Math.round(Number(ps?.Strength ?? p?.PowerSystem?.Value ?? 10)));
  const money = Math.max(0, Math.round(Number(state.Money ?? p?.Money ?? 0)));

  const fatiguedFlag = Boolean(state.Plot_Flags?.Stamina_Fatigued) || stamina <= 25;
  const statusLabel = p?.StatusLabel && p.StatusLabel.trim()
    ? p.StatusLabel.trim()
    : computeStatusLabel(statusScore, fatiguedFlag);

  if (state.Protagonist) {
    state.Protagonist.Charm = charm;
    state.Protagonist.Intelligence = intel;
    state.Protagonist.Wisdom = wisdom;
    state.Protagonist.Stamina = stamina;
    state.Protagonist.StatusScore = statusScore;
    state.Protagonist.StatusLabel = statusLabel;
    state.Protagonist.Money = money;
  }

  state.Money = money;
  state.Player_Stats = {
    Charm: charm,
    Intelligence: intel,
    Strength: strength,
    Stamina: stamina,
    Status: statusScore,
  };

  if (state.Plot_Flags) {
    if (stamina <= 25) {
      state.Plot_Flags.Stamina_Fatigued = true;
    } else if (stamina >= 45 && state.Plot_Flags.Stamina_Fatigued) {
      delete state.Plot_Flags.Stamina_Fatigued;
    }
  }
}

export function detectMealInDialogue(userInput: string, narrative: string = ''): boolean {
  const inputClean = String(userInput || '');
  const narClean = String(narrative || '').slice(-1400);
  const inputHasMeal =
    /(?:吃饭|去吃|吃早饭|吃早餐|吃午饭|吃午餐|吃晚饭|吃晚餐|吃宵夜|吃夜宵|去食堂|点餐|点外卖|下馆子|吃顿饭|吃面|喝粥|用膳|用餐|干饭)/.test(inputClean);
  const narConfirmsMeal =
    /(?:吃了一顿|吃完这顿|端起碗|夹了一筷|吃得差不多|咽下最后一口|填饱了肚子|解决完午饭|解决完晚饭|吃完早饭|吃完早餐|吃完晚饭|用过膳|点好菜吃|端上桌|吃饱喝足)/.test(narClean) &&
    !/(?:没吃成|没来得及吃|还没点菜|拒绝吃饭|放下筷子一口未动)/.test(narClean);
  return inputHasMeal || narConfirmsMeal;
}

export function applyStaminaAndStatusDynamics(params: {
  prevState: GameState;
  nextFlags: Record<string, any>;
  protagonist: Protagonist;
  userInput?: string;
  narrative?: string;
  activity?: string;
  elapsedMinutes: number;
  endTotalMinutes: number;
  didSleep: boolean;
  mealDetected: boolean;
  netAffectionDelta?: number;
  eventOutcomeStatusDelta?: number;
  eventOutcomeStaminaDelta?: number;
}): { stamina: number; statusScore: number; statusLabel: string; mealRecovered: boolean; sleepRecovered: boolean } {
  const {
    prevState,
    nextFlags,
    protagonist,
    userInput = '',
    narrative = '',
    activity = '',
    elapsedMinutes,
    endTotalMinutes,
    didSleep,
    mealDetected,
    netAffectionDelta = 0,
    eventOutcomeStatusDelta = 0,
    eventOutcomeStaminaDelta = 0,
  } = params;

  const prevStamina = Math.max(0, Math.min(100, Number(prevState.Protagonist?.Stamina ?? prevState.Player_Stats?.Stamina ?? 90)));
  const prevStatus = Math.max(0, Math.min(100, Number(prevState.Protagonist?.StatusScore ?? prevState.Player_Stats?.Status ?? 85)));

  // Linear baseline status mood offset preserved gently across turns (-12 ~ +22)
  const prevMoodBias = Math.max(-15, Math.min(22, Number(nextFlags.Status_Mood_Bias ?? (prevStatus - Math.round(prevStamina * 0.78)))));
  let moodBias = prevMoodBias * 0.82; // gradual mean-reversion
  let nextStamina = prevStamina;
  let sleepRecovered = false;
  let mealRecovered = false;

  if (didSleep || activity === '睡觉') {
    nextStamina = 98;
    moodBias = Math.max(10, moodBias + 6);
    sleepRecovered = true;
    nextFlags.Last_Sleep_Total_Min = endTotalMinutes;
    delete nextFlags.Stamina_Fatigued;
    delete nextFlags.Last_Fatigue_Warn_Min;
  } else {
    // Normal time awake drain (~2.6 per hour)
    const hourlyDrain = Math.round((Math.max(0, elapsedMinutes) / 60) * 2.8);
    nextStamina -= hourlyDrain;

    // Extra physical/mental exertion drain
    if (activity === '工作') nextStamina -= 12;
    else if (activity === '旅游') nextStamina -= 16;
    else if (activity === '约会') nextStamina -= 6;
    else if (/(?:战斗|打架|交手|单挑|训练|跑步|切磋|奔波|通宵|熬夜)/.test(`${userInput} ${narrative.slice(-600)}`)) {
      nextStamina -= 8;
    }

    // Continuous wakefulness fatigue check (>= 20h awake) BEFORE meal recovery so eating still restores stamina immediately
    const lastSleepMin = Number(nextFlags.Last_Sleep_Total_Min ?? endTotalMinutes);
    const hoursAwake = (endTotalMinutes - lastSleepMin) / 60;
    if (hoursAwake >= 20) {
      nextStamina = Math.min(nextStamina, hoursAwake >= 28 ? 22 : 35);
      moodBias -= hoursAwake >= 28 ? 10 : 5;
      nextFlags.Stamina_Fatigued = true;
    }

    // Immediate eating recovery (both Daily '吃饭' button AND main-dialogue meals)
    if (activity === '吃饭' || mealDetected) {
      const mealBoost = activity === '吃饭' ? 28 : 24;
      nextStamina = Math.min(100, Math.max(nextStamina, prevStamina) + mealBoost);
      moodBias += 8;
      mealRecovered = true;
      nextFlags.Last_Meal_Total_Min = endTotalMinutes;
    }
  }

  if (eventOutcomeStaminaDelta) {
    nextStamina += eventOutcomeStaminaDelta;
  }

  // Favorable / lucky / pleasant turns boost Status (non-linear positive shift on top of linear Stamina baseline)
  if (netAffectionDelta >= 1.5) moodBias += 6;
  else if (netAffectionDelta > 0) moodBias += 2;
  else if (netAffectionDelta <= -3) moodBias -= 7;

  if (activity === '旅游' || activity === '约会') moodBias += 6;
  if (/(?:开心|幸运|赚到|成功|获胜|惊喜|表扬|突破|顺心|高兴|舒畅)/.test(narrative.slice(-600))) {
    moodBias += 4;
  }
  if (/(?:被揍|挨打|受伤|被拒|丢脸|失约|惩罚|倒霉|扣钱|痛骂|流血)/.test(narrative.slice(-600))) {
    moodBias -= 7;
  }
  if (eventOutcomeStatusDelta) {
    moodBias += eventOutcomeStatusDelta;
  }

  nextStamina = Math.max(0, Math.min(100, Math.round(nextStamina)));
  moodBias = Math.max(-15, Math.min(22, Math.round(moodBias * 10) / 10));
  nextFlags.Status_Mood_Bias = moodBias;

  // Linear baseline from Stamina + favorable/setback offset
  const rawStatus = Math.round(nextStamina * 0.78 + 10 + moodBias);
  const nextStatusScore = Math.max(5, Math.min(100, rawStatus));
  const nextStatusLabel = computeStatusLabel(nextStatusScore, Boolean(nextFlags.Stamina_Fatigued) || nextStamina <= 25);

  protagonist.Stamina = nextStamina;
  protagonist.StatusScore = nextStatusScore;
  protagonist.StatusLabel = nextStatusLabel;

  return {
    stamina: nextStamina,
    statusScore: nextStatusScore,
    statusLabel: nextStatusLabel,
    mealRecovered,
    sleepRecovered,
  };
}

export interface AbilityCheckResult {
  attribute: 'charm' | 'intelligence';
  triggered: boolean;
  rawScore: number;
  effectiveScore: number;
  threshold: number;
  tier: 'critical_success' | 'success' | 'marginal' | 'failure';
  tierLabel: string;
  contextLabel: string;
  guidanceLine: string;
}

const CHARM_CHECK_REGEX =
  /(?:搭讪|撩|表白|告白|邀约|约她|请她|说服|劝说|拉拢|社交|晚宴|酒会|舞会|派对|演讲|主持|展示魅力|吸引|安抚|哄|套近乎|交际|公关|应酬|寒暄|打动|迷住|魅力|谈判|初次见面|留下好印象)/;

const INTEL_CHECK_REGEX =
  /(?:研究|研发|实验|推理|分析|查账|看穿|识破|解谜|做题|刷题|考试|论文|答辩|辩论|布局|谋划|策略|算计|破解|推导|演算|设计方案|编程|代码|审阅合同|合同条款|谈判条款|调查线索|复盘|参悟|研习|学习|复习|自习|读书|请教)/;

/**
 * Evaluates Charm (魅力判别) and Intelligence (智力判别) checks for the current player action,
 * factoring in Protagonist.StatusScore so fatigue/mood subtly affects real-time performance
 * without altering the stable base ability stats.
 */
export function evaluateCharmAndIntelligenceChecks(
  state: Partial<GameState>,
  userInput: string = ''
): {
  charmCheck?: AbilityCheckResult;
  intelligenceCheck?: AbilityCheckResult;
  guidanceText: string;
} {
  const cleanInput = String(userInput || '').trim();
  if (!cleanInput) return { guidanceText: '' };

  const rawCharm = Math.max(0, Math.min(100, round1(state.Protagonist?.Charm ?? state.Player_Stats?.Charm, 50)));
  const rawIntel = Math.max(0, Math.min(100, round1(state.Protagonist?.Intelligence ?? state.Player_Stats?.Intelligence, 50)));
  const statusScore = Math.max(5, Math.min(100, Number(state.Protagonist?.StatusScore ?? state.Player_Stats?.Status ?? 85)));

  let charmCheck: AbilityCheckResult | undefined;
  let intelligenceCheck: AbilityCheckResult | undefined;
  const lines: string[] = [];

  if (CHARM_CHECK_REGEX.test(cleanInput)) {
    const effectiveCharm = round1(rawCharm * (0.85 + 0.15 * (statusScore / 100)), rawCharm);
    let threshold = 48;
    let contextLabel = '日常社交与印象交互';
    if (/(?:晚宴|酒会|舞会|演讲|主持|公关|商业谈判|拉拢)/.test(cleanInput)) {
      threshold = 64;
      contextLabel = '正式社交场合与气场压阵';
    } else if (/(?:表白|告白|打动|说服|安抚|哄)/.test(cleanInput)) {
      threshold = 58;
      contextLabel = '攻略推进与情感说服';
    } else if (/(?:搭讪|邀约|约她|请她|套近乎|展示魅力)/.test(cleanInput)) {
      threshold = 52;
      contextLabel = '主动邀约与魅力吸引';
    }

    const diff = effectiveCharm - threshold;
    const tier: AbilityCheckResult['tier'] =
      diff >= 16 ? 'critical_success' : diff >= 0 ? 'success' : diff >= -10 ? 'marginal' : 'failure';
    const tierLabel =
      tier === 'critical_success'
        ? '魅力压场·大成功'
        : tier === 'success'
          ? '从容得体·判别通过'
          : tier === 'marginal'
            ? '表现平平·勉强过关'
            : '魅力不足·受阻冷场';

    const guidanceLine =
      tier === 'critical_success'
        ? `主角魅力突出（基础${rawCharm} / 实战${effectiveCharm} vs 门槛${threshold}，${contextLabel}）：言谈举止极具感染力，对方及在场众人明显产生好感与欣赏，社交/攻略进展顺畅自然。`
        : tier === 'success'
          ? `主角魅力达标（基础${rawCharm} / 实战${effectiveCharm} vs 门槛${threshold}，${contextLabel}）：谈吐大方得体、分寸恰当，能顺利拉近距离并赢得正面回应。`
          : tier === 'marginal'
            ? `主角魅力略逊门槛（基础${rawCharm} / 实战${effectiveCharm} vs 门槛${threshold}，${contextLabel}）：虽未失礼但缺乏亮眼记忆点，对方回应偏克制礼貌，需靠真诚细节慢慢挽回。`
            : `主角当前魅力不足（基础${rawCharm} / 实战${effectiveCharm} vs 门槛${threshold}，${contextLabel}）：在当前场合显得略生涩局促或缺乏说服力，对方容易婉拒、转移话题或保持戒心，切忌无视能力硬写全场惊艳！`;

    charmCheck = {
      attribute: 'charm',
      triggered: true,
      rawScore: rawCharm,
      effectiveScore: effectiveCharm,
      threshold,
      tier,
      tierLabel,
      contextLabel,
      guidanceLine,
    };
    lines.push(`- 【魅力判别｜${tierLabel}】${guidanceLine}`);
  }

  if (INTEL_CHECK_REGEX.test(cleanInput)) {
    const effectiveIntel = round1(rawIntel * (0.80 + 0.20 * (statusScore / 100)), rawIntel);
    let threshold = 48;
    let contextLabel = '学习理解与知识消化';
    if (/(?:研发|实验|破解|推导|演算|论文|答辩|设计方案|编程|代码)/.test(cleanInput)) {
      threshold = 66;
      contextLabel = '高难度研究推演与技术攻关';
    } else if (/(?:识破|看穿|查账|推理|布局|谋划|策略|算计|审阅合同|谈判条款|辩论|调查线索)/.test(cleanInput)) {
      threshold = 60;
      contextLabel = '局势研判、线索推理与博弈';
    } else if (/(?:考试|做题|刷题|复盘|参悟|解谜)/.test(cleanInput)) {
      threshold = 52;
      contextLabel = '解题分析与思路突破';
    }

    const diff = effectiveIntel - threshold;
    const tier: AbilityCheckResult['tier'] =
      diff >= 16 ? 'critical_success' : diff >= 0 ? 'success' : diff >= -10 ? 'marginal' : 'failure';
    const tierLabel =
      tier === 'critical_success'
        ? '洞察先机·大成功'
        : tier === 'success'
          ? '思路清晰·判别通过'
          : tier === 'marginal'
            ? '推演吃力·勉强推进'
            : '智力或状态受限·暂未看破';

    const guidanceLine =
      tier === 'critical_success'
        ? `主角智力敏锐（基础${rawIntel} / 实战${effectiveIntel} vs 门槛${threshold}，${contextLabel}）：能迅速抓住核心逻辑与隐藏漏洞，提出令人信服的见解或关键突破。`
        : tier === 'success'
          ? `主角智力达标（基础${rawIntel} / 实战${effectiveIntel} vs 门槛${threshold}，${contextLabel}）：条理分明，能扎实推进研究学习或理清眼前线索脉络。`
          : tier === 'marginal'
            ? `主角智力略感吃力（基础${rawIntel} / 实战${effectiveIntel} vs 门槛${threshold}，${contextLabel}）：需要反复查阅资料或借助他人提示才能磕绊解出一部分，进展较慢。`
            : `主角当前智力/专注状态不足（基础${rawIntel} / 实战${effectiveIntel} vs 门槛${threshold}，${contextLabel}）：面对复杂难题或深层暗算一时摸不透门道、易出现疏漏或卡壳，需继续积累学习或调整状态后再试，严禁硬写一眼洞穿一切！`;

    intelligenceCheck = {
      attribute: 'intelligence',
      triggered: true,
      rawScore: rawIntel,
      effectiveScore: effectiveIntel,
      threshold,
      tier,
      tierLabel,
      contextLabel,
      guidanceLine,
    };
    lines.push(`- 【智力判别｜${tierLabel}】${guidanceLine}`);
  }

  return {
    charmCheck,
    intelligenceCheck,
    guidanceText:
      lines.length > 0
        ? `【主角魅力与智力实时判别结果（剧情成败与人物反应必须遵循！）】\n${lines.join('\n')}`
        : '',
  };
}

/**
 * Authoritative, smooth, non-oscillating Charm & Intelligence growth engine.
 * - Charm grows gradually via heroine conquest (affection gains, milestones, relationship leaps) and social occasions.
 * - Intelligence grows gradually via studying, reading, research, experiments, deduction, and strategic analysis.
 * - Both stats move slowly (typically +0.0 ~ +1.2 per normal turn, up to +2.5 on major breakthroughs/leaps)
 *   and NEVER bounce up and down randomly from LLM JSON guesses.
 */
export function evaluateCharmAndIntelligenceProgression(params: {
  prevState: Partial<GameState>;
  nextFlags: Record<string, any>;
  protagonist: Protagonist;
  characters?: Character[];
  userInput?: string;
  narrative?: string;
  activity?: string;
  elapsedMinutes?: number;
  netAffectionDelta?: number;
  relationshipLeaps?: VerifiedRelationshipLeap[];
  eventOutcomeCharmDelta?: number;
  eventOutcomeIntelDelta?: number;
  stamina?: number;
  statusScore?: number;
  isShortDialogue?: boolean;
}): {
  charm: number;
  intelligence: number;
  charmDelta: number;
  intelligenceDelta: number;
  notes: string[];
} {
  const {
    prevState,
    nextFlags,
    protagonist,
    characters = [],
    userInput = '',
    narrative = '',
    activity = '',
    elapsedMinutes = 15,
    netAffectionDelta = 0,
    relationshipLeaps = [],
    eventOutcomeCharmDelta = 0,
    eventOutcomeIntelDelta = 0,
    stamina = 90,
    statusScore = 85,
    isShortDialogue = false,
  } = params;

  const prevCharm = Math.max(0, Math.min(100, round1(prevState.Protagonist?.Charm ?? prevState.Player_Stats?.Charm, 50)));
  const prevIntel = Math.max(0, Math.min(100, round1(prevState.Protagonist?.Intelligence ?? prevState.Player_Stats?.Intelligence, 50)));

  const combinedText = `${userInput}\n${activity}\n${narrative.slice(-1800)}`;
  const notes: string[] = [];

  // Diminishing returns factor so growth stays steady & realistic at higher tiers
  const dimFactor = (val: number) => (val >= 90 ? 0.45 : val >= 75 ? 0.72 : 1.0);

  // =========================================================================
  // 1. CHARM PROGRESSION (攻略女角色 + 社交场合)
  // =========================================================================
  let rawCharmGain = 0;

  if (isShortDialogue) {
    // Short messages/calls only yield micro Charm uptick on genuine affection gains, never drop
    if (netAffectionDelta >= 1.5) rawCharmGain += 0.2;
    else if (netAffectionDelta >= 0.5) rawCharmGain += 0.1;
  } else {
    // 1a. Heroine conquest: positive affection progress
    if (netAffectionDelta > 0) {
      rawCharmGain += Math.min(0.7, netAffectionDelta * 0.12);
    }

    // 1b. Heroine affection milestone crossings (40 / 60 / 80, one-time per heroine)
    for (const ch of characters) {
      if (!ch?.Name || isCharacterDead(ch)) continue;
      const aff = Number(ch.Affection ?? 0);
      const ck = normEntityKey(ch.Name);
      for (const tier of [40, 60, 80]) {
        const flagKey = `Charm_Milestone_${ck}_${tier}`;
        if (aff >= tier && !nextFlags[flagKey]) {
          nextFlags[flagKey] = true;
          const bonus = tier === 80 ? 1.2 : tier === 60 ? 0.9 : 0.6;
          rawCharmGain += bonus;
          notes.push(`攻略推进（${ch.Name}好感突破${tier}）魅力提升`);
        }
      }
    }

    // 1c. Verified major relationship leaps (confession/couple/rescue/oath)
    for (const lp of relationshipLeaps) {
      if (lp.leapType === 'major_betrayal_or_heartbreak') {
        rawCharmGain -= 0.5;
      } else if (lp.affectionDelta > 0 || lp.corruptionDelta > 0) {
        rawCharmGain += 1.1;
      }
    }

    // 1d. Dating / romantic activities & social occasions (社交场合)
    const socialCue = /(?:晚宴|酒会|舞会|派对|沙龙|社交|聚会|演讲|主持|商业谈判|谈判|公关|应酬|面试|社团招新|答谢会|宴会|联谊|形象改造|剪发|买西装|搭配礼服|礼仪)/.test(combinedText);
    const romanceCue = activity === '约会' || /(?:约会|表白|告白|送花|送礼|牵手|拥抱|亲吻|共进晚餐|逛街约会|哄开心|浪漫)/.test(combinedText);
    const socialFailCue = /(?:当众出丑|身败名裂|丑闻曝光|狼狈逃窜|遭全场嘲笑|彻底砸锅)/.test(narrative.slice(-1000));

    if (socialCue && !socialFailCue) {
      rawCharmGain += /(?:晚宴|酒会|舞会|演讲|主持|谈判|公关)/.test(combinedText) ? 0.5 : 0.3;
    }
    if (romanceCue && netAffectionDelta >= 0 && !socialFailCue) {
      rawCharmGain += activity === '约会' ? 0.5 : 0.3;
    }
    if (activity === '旅游') {
      rawCharmGain += 0.3;
    }

    // 1e. Rare negative shift ONLY on real public disgrace or heavy affection crash
    if (socialFailCue) {
      rawCharmGain = Math.min(rawCharmGain, -0.5);
    } else if (netAffectionDelta <= -10) {
      rawCharmGain = Math.min(rawCharmGain, -0.4);
    }

    // 1f. Bounded event outcome charm delta
    if (eventOutcomeCharmDelta !== 0) {
      rawCharmGain += Math.max(-1.5, Math.min(2.5, eventOutcomeCharmDelta));
    }
  }

  const scaledCharmDelta =
    rawCharmGain > 0
      ? round1(Math.min(relationshipLeaps.length > 0 || eventOutcomeCharmDelta > 0 ? 2.5 : 1.2, rawCharmGain * dimFactor(prevCharm)), 0)
      : round1(Math.max(-1.0, rawCharmGain), 0);
  const nextCharm = Math.max(0, Math.min(100, round1(prevCharm + scaledCharmDelta, prevCharm)));

  // =========================================================================
  // 2. INTELLIGENCE PROGRESSION (研究与学习)
  // =========================================================================
  let rawIntelGain = 0;

  if (!isShortDialogue) {
    const studyCue = /(?:学习|自习|看书|读书|复习|预习|上课|听课|笔记|做题|刷题|背诵|图书馆|请教|解惑|练题|考前|外语|备考|听讲座)/.test(combinedText);
    const researchCue = /(?:研究|研发|实验|论文|推导|演算|破译|分析数据|查账|调查线索|推理|复盘|编程|写代码|算法|设计方案|战略规划|谋划布局|答辩|辩论|审阅合同|参悟|炼丹|阵法|功法推演)/.test(combinedText);
    const intellectualWork = activity === '工作' && /(?:策划|方案|代码|研发|财务|分析|研究|设计|管理|写|翻译|咨询|教学|实验)/.test(combinedText);
    const studySkippedCue = /(?:翘课|逃课|没听进去|趴着睡着了|完全没看书|放弃思考)/.test(narrative.slice(-800));

    // Duration multiplier: longer focused study/research (e.g. hours or multi-day seclusion) yields more
    const timeMult =
      elapsedMinutes >= 1440
        ? Math.min(2.6, 1.4 + Math.floor(elapsedMinutes / 1440) * 0.35)
        : elapsedMinutes >= 120
          ? 1.35
          : elapsedMinutes >= 45
            ? 1.1
            : 0.85;

    // Fatigue efficiency penalty (tired brain learns slower, but never drops intelligence!)
    const focusMult = stamina <= 25 || statusScore <= 35 ? 0.55 : statusScore >= 85 ? 1.1 : 1.0;

    if (researchCue && !studySkippedCue) {
      rawIntelGain += 0.55 * timeMult * focusMult;
    }
    if (studyCue && !studySkippedCue) {
      rawIntelGain += 0.35 * timeMult * focusMult;
    }
    if (intellectualWork) {
      rawIntelGain += 0.4 * focusMult;
    } else if (activity === '工作' && rawIntelGain === 0) {
      rawIntelGain += 0.2 * focusMult;
    }

    // Bounded event outcome intelligence delta (almost never negative)
    if (eventOutcomeIntelDelta !== 0) {
      rawIntelGain += Math.max(-0.5, Math.min(2.5, eventOutcomeIntelDelta));
    }
  }

  const maxIntelGain = elapsedMinutes >= 1440 || eventOutcomeIntelDelta > 0 ? 2.5 : 1.2;
  const scaledIntelDelta =
    rawIntelGain > 0
      ? round1(Math.min(maxIntelGain, rawIntelGain * dimFactor(prevIntel)), 0)
      : round1(Math.max(-0.5, rawIntelGain), 0);
  const nextIntel = Math.max(0, Math.min(100, round1(prevIntel + scaledIntelDelta, prevIntel)));

  protagonist.Charm = nextCharm;
  protagonist.Intelligence = nextIntel;

  if (Math.floor(nextCharm) > Math.floor(prevCharm)) {
    notes.push(`主角魅力稳步提升至 ${nextCharm}`);
  }
  if (Math.floor(nextIntel) > Math.floor(prevIntel)) {
    notes.push(`主角智力稳步提升至 ${nextIntel}`);
  }

  return {
    charm: nextCharm,
    intelligence: nextIntel,
    charmDelta: round1(nextCharm - prevCharm, 0),
    intelligenceDelta: round1(nextIntel - prevIntel, 0),
    notes,
  };
}

export function reconcileMoneyWithPriceTableAndNarrative(
  prevMoney: number,
  rawNextMoney: number | undefined,
  state: Partial<GameState>,
  userInput: string = '',
  narrative: string = '',
  activity: string = ''
): { nextMoney: number; appliedDelta: number; reason?: string } {
  const safePrev = Math.max(0, Math.round(Number(prevMoney) || 0));
  if (rawNextMoney !== undefined && Number.isFinite(Number(rawNextMoney))) {
    const cleanAi = Math.max(0, Math.round(Number(rawNextMoney)));
    if (cleanAi !== safePrev) {
      return { nextMoney: cleanAi, appliedDelta: cleanAi - safePrev };
    }
  }

  const tail = String(narrative || '').slice(-900);
  // Check explicit structured expenditure / earning cue in narrative
  const spendMatch = tail.match(/(?:本次(?:支出|消费|花费)|共计消费|实际支付|付了|花费了?|花了)\s*[¥￥]?\s*(\d{1,7})\s*(?:元|块|灵石|金币|两)?/);
  if (spendMatch?.[1] && !/(?:收益|收入|进账|赚了)/.test(spendMatch[0])) {
    const cost = parseInt(spendMatch[1], 10);
    if (Number.isFinite(cost) && cost > 0 && cost <= safePrev * 2 + 10000) {
      const next = Math.max(0, safePrev - cost);
      return { nextMoney: next, appliedDelta: next - safePrev, reason: `正文消费 ¥${cost}` };
    }
  }

  const earnMatch = tail.match(/(?:获得报酬|本次收益|进账|入账|赚到|收到转账)\s*[¥￥+]?\s*(\d{1,7})\s*(?:元|块|灵石|金币|两)?/);
  if (earnMatch?.[1]) {
    const gain = parseInt(earnMatch[1], 10);
    if (Number.isFinite(gain) && gain > 0) {
      const next = safePrev + gain;
      return { nextMoney: next, appliedDelta: gain, reason: `正文收益 +¥${gain}` };
    }
  }

  // Fallback meal cost from Price_Table when AI forgot to deduct on '吃饭'
  if (activity === '吃饭') {
    const table = Array.isArray(state.Price_Table) && state.Price_Table.length > 0
      ? state.Price_Table
      : buildDefaultPriceTable(state.World_Lore || state.Template_Description || '');
    const cheapMeal = table.find(e => (e.category === 'food' || /餐|饭|面|食|饮|茶/.test(e.item)) && Number(e.price) > 0);
    const estCost = cheapMeal?.price ? Math.min(safePrev, Math.round(cheapMeal.price)) : Math.min(safePrev, 25);
    if (estCost > 0) {
      const next = Math.max(0, safePrev - estCost);
      return { nextMoney: next, appliedDelta: next - safePrev, reason: `日常吃饭按物价表结算 -¥${estCost}` };
    }
  }

  return { nextMoney: safePrev, appliedDelta: 0 };
}

export interface CalendarInfo {
  Year: number;
  Month: number;
  DayOfMonth: number;
  Weekday: string;
  CalendarLabel: string;
  Festival: string;
  Calendar_Event: string;
}

export interface ClockAdvanceResult extends CalendarInfo {
  Day: number;
  Hour: number;
  Minute: number;
  Time: string;
  Time_Spent: number;
  Time_Spent_Label: string;
  TotalMinutes: number;
}

const WEEKDAYS_ZH = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];
const DEFAULT_START_YEAR = 2025;
const DEFAULT_START_MONTH = 9;
const DEFAULT_START_DAY = 1;

export function parseChineseCount(raw: string): number {
  const s = String(raw || '').trim();
  if (!s) return 0;
  if (/^\d+$/.test(s)) return parseInt(s, 10);
  if (s === '半') return 0;
  if (s === '两' || s === '俩') return 2;
  const digitMap: Record<string, number> = {
    '零': 0, '〇': 0, '一': 1, '壹': 1, '二': 2, '两': 2, '贰': 2,
    '三': 3, '叁': 3, '四': 4, '肆': 4, '五': 5, '伍': 5,
    '六': 6, '陆': 6, '七': 7, '柒': 7, '八': 8, '捌': 8, '九': 9, '玖': 9,
  };
  let total = 0;
  let current = 0;
  for (const ch of s) {
    if (digitMap[ch] !== undefined) {
      current = digitMap[ch];
    } else if (ch === '十' || ch === '拾') {
      total += (current === 0 ? 1 : current) * 10;
      current = 0;
    } else if (ch === '百' || ch === '佰') {
      total += (current === 0 ? 1 : current) * 100;
      current = 0;
    } else if (ch === '千' || ch === '仟') {
      total += (current === 0 ? 1 : current) * 1000;
      current = 0;
    }
  }
  return total + current;
}

export function detectFestivalAndSchedule(
  month: number,
  dayOfMonth: number,
  weekday: string,
  worldFestivals?: WorldFestival[]
): { Festival: string; Calendar_Event: string } {
  const fixedFestivals: Record<string, string> = {
    '1-1': '元旦',
    '2-14': '情人节',
    '3-8': '妇女节',
    '4-5': '清明节',
    '5-1': '劳动节',
    '5-4': '青年节',
    '6-1': '儿童节',
    '9-1': '秋季开学日',
    '9-10': '教师节',
    '10-1': '国庆节',
    '10-2': '国庆假期',
    '10-3': '国庆假期',
    '10-31': '万圣夜',
    '11-11': '双十一',
    '12-24': '平安夜',
    '12-25': '圣诞节',
    '12-31': '跨年夜',
  };
  const customMatches = Array.isArray(worldFestivals) && worldFestivals.length > 0
    ? getFestivalsForDate(month, dayOfMonth, worldFestivals)
    : [];
  const key = `${month}-${dayOfMonth}`;
  const customNames = customMatches.map((f) => f.name);
  const festival = customNames.length > 0 ? customNames.join(' / ') : (fixedFestivals[key] || '');
  const isCustomHoliday = customMatches.some((f) => f.isHoliday);
  const isWeekend = weekday === '星期六' || weekday === '星期日';
  let eventDesc = '';
  if (festival && (isWeekend || isCustomHoliday)) {
    eventDesc = `${festival}・休假日`;
  } else if (festival) {
    eventDesc = festival;
  } else if (isWeekend) {
    eventDesc = '周末休假/自由活动日';
  } else {
    eventDesc = '常规工作日/上学日';
  }
  return { Festival: festival, Calendar_Event: eventDesc };
}

export function computeCalendarDate(
  year: number,
  month: number,
  dayOfMonth: number,
  addDays: number = 0,
  worldFestivals?: WorldFestival[]
): CalendarInfo {
  const safeY = Number.isFinite(year) && year >= 1 && year <= 9999 ? Math.floor(year) : DEFAULT_START_YEAR;
  const safeM = Number.isFinite(month) && month >= 1 && month <= 12 ? Math.floor(month) : DEFAULT_START_MONTH;
  const safeD = Number.isFinite(dayOfMonth) && dayOfMonth >= 1 && dayOfMonth <= 31 ? Math.floor(dayOfMonth) : DEFAULT_START_DAY;
  const safeAdd = Number.isFinite(addDays) ? Math.floor(addDays) : 0;

  const utc = new Date(Date.UTC(safeY, safeM - 1, safeD + safeAdd));
  const outY = utc.getUTCFullYear();
  const outM = utc.getUTCMonth() + 1;
  const outD = utc.getUTCDate();
  const weekday = WEEKDAYS_ZH[utc.getUTCDay()];
  const { Festival, Calendar_Event } = detectFestivalAndSchedule(outM, outD, weekday, worldFestivals);

  return {
    Year: outY,
    Month: outM,
    DayOfMonth: outD,
    Weekday: weekday,
    CalendarLabel: `${outY}年${outM}月${outD}日 ${weekday}`,
    Festival,
    Calendar_Event,
  };
}

export function resolveStateCalendar(state?: Partial<GameState>): CalendarInfo {
  const day = Math.max(1, Math.floor(Number(state?.Day) || 1));
  const fests = Array.isArray(state?.World_Festivals) ? state.World_Festivals : undefined;
  if (
    typeof state?.Year === 'number' &&
    typeof state?.Month === 'number' &&
    typeof state?.DayOfMonth === 'number'
  ) {
    return computeCalendarDate(state.Year, state.Month, state.DayOfMonth, 0, fests);
  }
  return computeCalendarDate(DEFAULT_START_YEAR, DEFAULT_START_MONTH, DEFAULT_START_DAY, day - 1, fests);
}

const MONTH_DAYS_MAX = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

export function formatBirthdayLabel(month: number, day: number): string {
  return `${month}月${day}日`;
}

export function parseBirthdayMonthDay(
  birthday?: string,
  birthMonth?: number,
  birthDay?: number
): { month: number; day: number } | null {
  if (
    typeof birthMonth === 'number' &&
    Number.isFinite(birthMonth) &&
    typeof birthDay === 'number' &&
    Number.isFinite(birthDay)
  ) {
    const m = Math.max(1, Math.min(12, Math.floor(birthMonth)));
    const d = Math.max(1, Math.min(MONTH_DAYS_MAX[m - 1], Math.floor(birthDay)));
    return { month: m, day: d };
  }
  const s = String(birthday || '').trim();
  if (!s || /未知|不详|待定/.test(s)) return null;
  const zhMatch = s.match(/(\d{1,2})\s*月\s*(\d{1,2})\s*[日号]?/);
  const slashMatch = s.match(/(?:^|\D)(\d{1,2})\s*[-/.]\s*(\d{1,2})(?:\D|$)/);
  const rawM = zhMatch ? Number(zhMatch[1]) : (slashMatch ? Number(slashMatch[1]) : 0);
  const rawD = zhMatch ? Number(zhMatch[2]) : (slashMatch ? Number(slashMatch[2]) : 0);
  if (rawM >= 1 && rawM <= 12 && rawD >= 1 && rawD <= 31) {
    const m = rawM;
    const d = Math.min(MONTH_DAYS_MAX[m - 1], rawD);
    return { month: m, day: d };
  }
  return null;
}

export function computeBirthYear(
  age: number,
  birthMonth: number,
  birthDay: number,
  refYear: number,
  refMonth: number,
  refDay: number
): number {
  const safeAge = Math.max(0, Math.floor(age));
  const hadBirthdayAlready =
    refMonth > birthMonth || (refMonth === birthMonth && refDay >= birthDay);
  return hadBirthdayAlready ? refYear - safeAge : refYear - safeAge - 1;
}

export function computeAgeOnDate(
  birthYear: number,
  birthMonth: number,
  birthDay: number,
  curYear: number,
  curMonth: number,
  curDay: number
): number {
  const hasBirthdayPassedThisYear =
    curMonth > birthMonth || (curMonth === birthMonth && curDay >= birthDay);
  return Math.max(0, curYear - birthYear - (hasBirthdayPassedThisYear ? 0 : 1));
}

function deterministicFallbackBirthday(name: string, seedOffset: number = 0): { month: number; day: number } {
  let hash = seedOffset * 31 + 17;
  for (let i = 0; i < name.length; i++) {
    hash = (hash * 131 + name.charCodeAt(i)) % 100000;
  }
  const month = (hash % 12) + 1;
  const day = ((Math.floor(hash / 12) + 5) % Math.min(28, MONTH_DAYS_MAX[month - 1])) + 1;
  return { month, day };
}

function deterministicSeedRange(name: string, min: number, max: number): number {
  let hash = 29;
  for (let i = 0; i < name.length; i++) {
    hash = (hash * 131 + name.charCodeAt(i)) % 100000;
  }
  return min + (hash % Math.max(1, max - min + 1));
}

function parseExplicitChineseAge(text: string): number | undefined {
  if (!text) return undefined;
  const clean = text.replace(/\s+/g, '');
  const arabicMatch =
    clean.match(/(?:现年|今年|年约|年纪约?|年龄[：:为]?|年方|芳龄|虚岁|实岁|约莫)([1-9]\d)岁/) ||
    clean.match(/(?:^|[，,；;。])([1-9]\d)岁(?!(?:那年|时|以前|之前|起|开始|就))/);
  if (arabicMatch?.[1]) {
    const n = Number(arabicMatch[1]);
    if (Number.isFinite(n) && n >= 12 && n <= 115) return n;
  }
  const cnMap: Record<string, number> = {
    '十二': 12, '十三': 13, '十四': 14, '十五': 15, '十六': 16, '十七': 17, '十八': 18, '十九': 19,
    '二十': 20, '二十一': 21, '二十二': 22, '二十三': 23, '二十四': 24, '二十五': 25, '二十六': 26, '二十七': 27, '二十八': 28, '二十九': 29,
    '三十': 30, '三十一': 31, '三十二': 32, '三十三': 33, '三十四': 34, '三十五': 35, '三十六': 36, '三十七': 37, '三十八': 38, '三十九': 39,
    '四十': 40, '四十一': 41, '四十二': 42, '四十三': 43, '四十四': 44, '四十五': 45, '四十六': 46, '四十七': 47, '四十八': 48, '四十九': 49,
    '五十': 50, '五十二': 52, '五十五': 55, '六十': 60,
    '二十多': 24, '二十出头': 22, '三十多': 34, '三十出头': 32, '三十来': 32, '四十多': 44, '四十出头': 42, '五十多': 54,
    '三旬': 34, '四旬': 44, '五旬': 54,
  };
  const cnMatch = clean.match(/(?:现年|今年|年约|年纪约?|年方|约莫)?(十[二三四五六七八九]|二十[一二三四五六七八九多]|三十[一二三四五六七八九多]|四十[一二三四五六七八九多]|五十[多]?|二十出头|三十出头|三十来|四十出头|二十|三十|四十|五十|六十|[三四五]旬)(?:岁|上下|左右)?/);
  if (cnMatch?.[1] && cnMap[cnMatch[1]] !== undefined) {
    return cnMap[cnMatch[1]];
  }
  return undefined;
}

export function inferRolePlausibleAge(
  char: {
    Name?: string;
    Age?: any;
    Identity?: string;
    Relationship?: string;
    Bio?: string;
    Personality?: string;
    Appearance?: string;
  },
  protagonistAge: number = 20
): { age: number; minAge: number; reason?: string; adjusted: boolean } {
  const safeProtAge = Math.max(12, Math.min(80, Math.round(Number(protagonistAge) || 20)));
  const rawNum = Number(char.Age);
  const hasExplicitNumeric = Number.isFinite(rawNum) && rawNum >= 12 && rawNum <= 120;
  const baseAge = hasExplicitNumeric ? Math.round(rawNum) : undefined;

  const idRelText = `${char.Identity || ''} ${char.Relationship || ''}`.trim();
  const bioDirect = String(char.Bio || '')
    // Ignore third-party relational mentions like "教授的女儿" / "师从某教授"
    .replace(/[^，。；\n]{0,12}(?:教授|博导|院长|校长|主任|处长|部长|医生|总裁|董事长|长老|宗主|师尊|老师)(?:的(?:女儿|儿子|孙女|学生|弟子|徒弟|妹妹|姐姐|妻子|未婚妻|助理))+/g, '')
    .replace(/(?:师从|拜入|父亲是|母亲是|家里是)[^，。；\n]{0,18}/g, '');
  const roleCorpus = `${idRelText} ${bioDirect}`;
  // Strip campus student-organization titles before evaluating adult administrative roles
  const adultTitleCorpus = roleCorpus.replace(/(?:学生会|团委|社团|辩论队|篮球队|足球队|校队|班级)(?:副)?(?:主席|部长|主任|队长|干事|助理)/g, '');
  const fullCorpus = `${idRelText} ${char.Bio || ''} ${char.Personality || ''} ${char.Appearance || ''}`;
  const isProdigyOrImmortal = /(?:少年天才|天才少女|破格提拔|破格晋升|神童|少年教授|少女教授|少年宗主|驻颜|冻龄|长生|老怪物|转世|实际年龄)/.test(fullCorpus);
  const explicitTextAge = parseExplicitChineseAge(`${char.Identity || ''} ${char.Bio || ''} ${char.Appearance || ''}`);

  // Baseline permits teen/minor template ages (12..120) so 14yo/17yo sisters are NEVER forcefully bumped to 19+
  let minAge = 12;
  let strictAdultFloor = false;
  let suggestedMin = 17;
  let suggestedMax = 23;
  let reason: string | undefined;

  const applyFloor = (floor: number, sugMin: number, sugMax: number, label: string, isStrictAdult: boolean = true) => {
    if (floor > minAge) {
      minAge = floor;
      suggestedMin = Math.max(floor, sugMin);
      suggestedMax = Math.max(suggestedMin + 2, sugMax);
      reason = label;
      if (isStrictAdult) strictAdultFloor = true;
    }
  };

  if (/(?:母亲|妈妈|生母|继母|养母|岳母|婆婆|干妈)/.test(idRelText)) {
    applyFloor(Math.max(32, safeProtAge + 15), Math.max(36, safeProtAge + 17), Math.max(46, safeProtAge + 24), '长辈母亲身份', true);
  } else if (/(?:阿姨|姨妈|小姨|姑姑|姑妈|伯母|婶婶)/.test(idRelText)) {
    applyFloor(Math.max(25, safeProtAge + 5), Math.max(28, safeProtAge + 7), Math.max(36, safeProtAge + 14), '长辈阿姨/姑姨身份', true);
  } else if (/(?:姐姐|亲姐|表姐|堂姐|师姐|学姐)/.test(idRelText) && !/(?:妹妹|学妹|师妹)/.test(idRelText)) {
    // Only suggest an elder-sister range when age is missing; NEVER override explicit minor/teen ages (like 17yo elder sister)
    if (!hasExplicitNumeric) {
      applyFloor(Math.max(15, safeProtAge + 1), Math.max(17, safeProtAge + 1), Math.max(22, safeProtAge + 3), '年长姐姐身份', false);
    }
  }

  if (/(?<!副)(?:院长|校长|主任医师)|院士|特级教师|系主任|太上长老|师祖|宗主|掌门|首席科学家|董事长|家主|族长|丞相|总督/.test(adultTitleCorpus)) {
    applyFloor(32, 35, 46, '资深院长/掌门/高层身份', true);
  }
  if (/(?:正教授|博士生导师|博导|(?<!副)教授)/.test(adultTitleCorpus)) {
    applyFloor(29, 32, 42, '教授/博导身份', true);
  }
  if (/(?:副教授|副院长|副校长|副主任医师|副主任|副处长|副部长|副局长|副总经理|副总|教导主任|科室主任|(?<!副|班)(?:主任|处长|部长|局长|科长)|主治医师|高级工程师|主编|总监|师叔|堂主|护法|馆主)/.test(adultTitleCorpus)) {
    applyFloor(26, 28, 36, '副教授/高级职称/部门主管身份', true);
  }
  if (/(?:总裁|CEO|创始人|老板|执事|掌柜)/.test(adultTitleCorpus)) {
    applyFloor(24, 26, 34, '企业负责人身份', true);
  }
  if (/(?:讲师|导师|班主任|辅导员|老师|教师|教官|(?<!实习)(?:医生|医师|大夫)|律师|法官|检察官|警官|刑警|法医|队长|研究员|经理|主管|顾问|制片人|编辑|药师)/.test(adultTitleCorpus)) {
    applyFloor(23, 25, 31, '教师/医生/职场骨干身份', true);
  }
  if (/(?:博士生|博士后|博士)/.test(adultTitleCorpus) && minAge < 23) {
    applyFloor(23, 24, 28, '博士身份', true);
  } else if (/(?:研究生|硕士|助教|实习医生)/.test(roleCorpus) && minAge < 21) {
    applyFloor(21, 22, 25, '研究生/助教身份', true);
  } else if (/(?:秘书|特助|职员|白领|护士)/.test(roleCorpus) && minAge < 20) {
    applyFloor(20, 21, 27, '成年职场身份', true);
  } else if (!hasExplicitNumeric && /(?:大学生|本科生|大一|大二|大三|大四|学妹|高校)/.test(roleCorpus) && minAge <= 18) {
    applyFloor(18, 18, 22, '大学生身份', false);
  } else if (!hasExplicitNumeric && /(?:高中生|高一|高二|高三)/.test(roleCorpus) && minAge <= 16) {
    minAge = 15;
    suggestedMin = 16;
    suggestedMax = 18;
  }

  // Decide final age
  let chosen = baseAge;
  if (explicitTextAge !== undefined && (explicitTextAge >= minAge || isProdigyOrImmortal || !strictAdultFloor)) {
    if (chosen === undefined || (strictAdultFloor && chosen < minAge)) {
      chosen = explicitTextAge;
    }
  }

  if (chosen === undefined) {
    chosen = deterministicSeedRange(String(char.Name || '角色'), suggestedMin, suggestedMax);
    return { age: Math.max(12, Math.min(120, chosen)), minAge, reason, adjusted: true };
  }

  // Only repair an already-set numeric Age if it strictly violates an adult/elder profession or parent floor
  if (!isProdigyOrImmortal && strictAdultFloor && chosen < minAge) {
    const repaired = deterministicSeedRange(String(char.Name || '角色'), suggestedMin, suggestedMax);
    return { age: Math.max(minAge, Math.min(120, repaired)), minAge, reason, adjusted: true };
  }

  return { age: Math.max(12, Math.min(120, chosen)), minAge, reason, adjusted: false };
}

export function normalizeCharacterAgeAndBirthday<
  T extends {
    Name?: string;
    Age?: number;
    Birthday?: string;
    Birth_Month?: number;
    Birth_Day?: number;
    Birth_Year?: number;
    Last_Aged_Year?: number;
    Identity?: string;
    Relationship?: string;
    Bio?: string;
    Personality?: string;
    Appearance?: string;
    Character_Origin?: 'initial' | 'dynamic';
    Initial_Age?: number;
  }
>(
  char: T,
  refCal: { Year: number; Month: number; DayOfMonth: number },
  seedOffset: number = 0,
  generateFallbackIfMissing: boolean = true,
  protagonistAge: number = 20
): T {
  const prevRawAge = Number(char.Age);
  const hasValidExistingAge = Number.isFinite(prevRawAge) && prevRawAge >= 12 && prevRawAge <= 120;
  // Initial template characters keep their authored Age strictly (only calendar aging may change it later).
  // Newly added ('dynamic') characters run role-based plausibility calibration.
  const isLockedInitial = char.Character_Origin === 'initial' && hasValidExistingAge;
  const roleAge = isLockedInitial
    ? { age: Math.round(prevRawAge), minAge: 12, adjusted: false }
    : inferRolePlausibleAge(char, protagonistAge);
  const age = roleAge.age;
  const ageWasChanged = !Number.isFinite(prevRawAge) || Math.round(prevRawAge) !== age;

  let parsed = parseBirthdayMonthDay(char.Birthday, char.Birth_Month, char.Birth_Day);
  if (!parsed && generateFallbackIfMissing) {
    parsed = deterministicFallbackBirthday(String(char.Name || '角色'), seedOffset);
  }
  if (!parsed) {
    return {
      ...char,
      Age: age,
      Last_Aged_Year: char.Last_Aged_Year ?? refCal.Year,
    };
  }
  const existingBirthYearValid =
    typeof char.Birth_Year === 'number' &&
    Number.isFinite(char.Birth_Year) &&
    !ageWasChanged &&
    Math.abs(computeAgeOnDate(Math.floor(char.Birth_Year), parsed.month, parsed.day, refCal.Year, refCal.Month, refCal.DayOfMonth) - age) <= 1;

  const birthYear = existingBirthYearValid
    ? Math.floor(char.Birth_Year!)
    : computeBirthYear(age, parsed.month, parsed.day, refCal.Year, refCal.Month, refCal.DayOfMonth);
  return {
    ...char,
    Age: age,
    Birth_Month: parsed.month,
    Birth_Day: parsed.day,
    Birth_Year: birthYear,
    Birthday: formatBirthdayLabel(parsed.month, parsed.day),
    Last_Aged_Year: char.Last_Aged_Year ?? refCal.Year,
  };
}

export function syncCharacterBirthdaysAndAges<
  T extends {
    Name?: string;
    Age?: number;
    Birthday?: string;
    Birth_Month?: number;
    Birth_Day?: number;
    Birth_Year?: number;
    Last_Aged_Year?: number;
    Important_Experiences?: string[];
    Status?: string;
    IsDead?: boolean;
  }
>(
  chars: T[],
  prevCal: { Year: number; Month: number; DayOfMonth: number },
  nextCal: { Year: number; Month: number; DayOfMonth: number },
  factsOut?: string[],
  chroniclesOut?: Array<{ day: number; time: string; location: string; summary: string }>,
  meta?: { day: number; time: string; location: string; isProtagonist?: boolean }
): T[] {
  return (chars || []).map((c) => {
    if (!c) return c;
    // Dead characters stop aging
    if (isCharacterDead(c)) return c;

    const currentAge = Math.max(0, Math.round(Number(c.Age) || 18));
    const parsed = parseBirthdayMonthDay(c.Birthday, c.Birth_Month, c.Birth_Day);

    if (parsed) {
      const anchoredBirthYear =
        typeof c.Birth_Year === 'number' && Number.isFinite(c.Birth_Year)
          ? Math.floor(c.Birth_Year)
          : computeBirthYear(currentAge, parsed.month, parsed.day, prevCal.Year, prevCal.Month, prevCal.DayOfMonth);
      const expectedAge = computeAgeOnDate(
        anchoredBirthYear,
        parsed.month,
        parsed.day,
        nextCal.Year,
        nextCal.Month,
        nextCal.DayOfMonth
      );
      if (expectedAge > currentAge) {
        const bdayLabel = formatBirthdayLabel(parsed.month, parsed.day);
        const note = meta?.isProtagonist
          ? `🎂【生辰增龄】${c.Name || '主角'}迎来 ${bdayLabel} 生辰，年岁增至 ${expectedAge} 岁`
          : `🎂【生辰增龄】${c.Name || '角色'}迎来 ${bdayLabel} 生日，年龄由 ${currentAge} 岁增长至 ${expectedAge} 岁`;
        if (factsOut) factsOut.push(note);
        if (chroniclesOut && meta) {
          chroniclesOut.push({
            day: meta.day,
            time: meta.time,
            location: meta.location,
            summary: note,
          });
        }
        const nextExp = Array.isArray(c.Important_Experiences)
          ? (c.Important_Experiences.includes(note) ? c.Important_Experiences : [...c.Important_Experiences, note])
          : c.Important_Experiences;
        return {
          ...c,
          Age: expectedAge,
          Birth_Month: parsed.month,
          Birth_Day: parsed.day,
          Birth_Year: anchoredBirthYear,
          Birthday: bdayLabel,
          Last_Aged_Year: nextCal.Year,
          ...(nextExp ? { Important_Experiences: nextExp } : {}),
        };
      }
      return {
        ...c,
        Age: currentAge,
        Birth_Month: parsed.month,
        Birth_Day: parsed.day,
        Birth_Year: anchoredBirthYear,
        Birthday: formatBirthdayLabel(parsed.month, parsed.day),
        Last_Aged_Year: c.Last_Aged_Year ?? nextCal.Year,
      };
    }

    // Fallback when save has no exact month/day: advance +1 on calendar year rollover (e.g. 2025 -> 2026)
    const baseYear = typeof c.Last_Aged_Year === 'number' ? c.Last_Aged_Year : prevCal.Year;
    if (nextCal.Year > baseYear) {
      const yearsDiff = nextCal.Year - baseYear;
      const aged = currentAge + yearsDiff;
      const note = `🎂【跨年增龄】时岁步入 ${nextCal.Year} 年，${c.Name || '角色'}年岁增长至 ${aged} 岁`;
      if (factsOut) factsOut.push(note);
      if (chroniclesOut && meta) {
        chroniclesOut.push({
          day: meta.day,
          time: meta.time,
          location: meta.location,
          summary: note,
        });
      }
      const nextExp = Array.isArray(c.Important_Experiences)
        ? (c.Important_Experiences.includes(note) ? c.Important_Experiences : [...c.Important_Experiences, note])
        : c.Important_Experiences;
      return {
        ...c,
        Age: aged,
        Last_Aged_Year: nextCal.Year,
        ...(nextExp ? { Important_Experiences: nextExp } : {}),
      };
    }

    return {
      ...c,
      Age: currentAge,
      Last_Aged_Year: baseYear,
    };
  });
}

const GENERIC_APPEARANCE_SNIPPET = '眉眼清隽有辨识度，身姿匀称自然';
const GENERIC_OUTFIT_SNIPPET = '身着合身得体的常服，衣料纹理细腻整洁';
const GENERIC_BIO_SNIPPET = '在本轮剧情中正式登场的关联人物';
const GENERIC_PERSONALITY_DEFAULT = '聪慧沉稳，有主见';

export function mergeProgressiveProfileFields(
  prevChar: Character,
  patch: any,
  refCal: { Year: number; Month: number; DayOfMonth: number },
  protagonistAge: number = 20,
  isOnline: boolean = true
): Pick<
  Character,
  'Identity' | 'Bio' | 'Personality' | 'Appearance' | 'Outfit' | 'Age' | 'Birthday' | 'Birth_Month' | 'Birth_Day' | 'Birth_Year' | 'Last_Aged_Year'
> {
  const prevId = String(prevChar.Identity || '').trim();
  const patchId = patch?.Identity ? String(patch.Identity).trim() : '';
  let nextIdentity = prevId || undefined;
  if (patchId) {
    if (!prevId || patchId.length > prevId.length || (!prevId.includes(patchId) && prevId.length < 18)) {
      nextIdentity = prevId && !patchId.includes(prevId) && prevId.length < 14 && patchId.length < 18
        ? `${prevId} / ${patchId}`
        : patchId;
    }
  }

  const prevBio = String(prevChar.Bio || '').trim();
  const patchBio = patch?.Bio ? String(patch.Bio).trim() : '';
  let nextBio = prevBio;
  if (patchBio.length >= 10) {
    const prevIsStub = !prevBio || prevBio.length < 48 || prevBio.includes(GENERIC_BIO_SNIPPET) || prevBio.includes('暂无简介');
    if (prevIsStub) {
      nextBio = patchBio;
    } else if (patchBio.length >= prevBio.length + 6) {
      nextBio = patchBio;
    } else if (!prevBio.includes(patchBio) && prevBio.length < 520) {
      const cleanPrev = prevBio.replace(/[。；;\s]+$/, '');
      nextBio = `${cleanPrev}；${patchBio}`;
    }
  }

  const prevPers = String(prevChar.Personality || '').trim();
  const patchPers = patch?.Personality ? String(patch.Personality).trim() : '';
  let nextPersonality = prevPers;
  if (patchPers.length >= 4) {
    const prevIsStub = !prevPers || prevPers === GENERIC_PERSONALITY_DEFAULT || prevPers === '普通' || prevPers.length < 14;
    if (prevIsStub || patchPers.length >= prevPers.length + 4) {
      nextPersonality = patchPers;
    } else if (!prevPers.includes(patchPers) && prevPers.length < 75) {
      nextPersonality = `${prevPers.replace(/[，,、。\s]+$/, '')}，${patchPers}`;
    }
  }

  const prevApp = String(prevChar.Appearance || '').trim();
  const patchApp = patch?.Appearance ? String(patch.Appearance).trim() : '';
  let nextAppearance = prevApp;
  if (isOnline && patchApp) {
    const prevIsGenericApp = prevApp.includes(GENERIC_APPEARANCE_SNIPPET) || prevApp.length < 28;
    if (patchApp.length >= 30 || (prevIsGenericApp && patchApp.length >= 18 && !patchApp.includes(GENERIC_APPEARANCE_SNIPPET))) {
      nextAppearance = patchApp;
    }
  }

  const prevOut = String(prevChar.Outfit || '').trim();
  const patchOut = patch?.Outfit ? String(patch.Outfit).trim() : '';
  let nextOutfit = prevOut;
  if (isOnline && patchOut) {
    const prevIsGenericOut = prevOut.includes(GENERIC_OUTFIT_SNIPPET) || prevOut.length < 28;
    if (patchOut.length >= 30 || (prevIsGenericOut && patchOut.length >= 18 && !patchOut.includes(GENERIC_OUTFIT_SNIPPET))) {
      nextOutfit = patchOut;
    }
  }

  const isInitialChar = prevChar.Character_Origin === 'initial';
  const prevHasNumericAge = Number.isFinite(Number(prevChar.Age)) && Number(prevChar.Age) >= 12 && Number(prevChar.Age) <= 120;

  // Initial template characters: NEVER allow AI patch.Age or heuristics to alter their Age/Birthday.
  // Their age ONLY advances naturally via syncCharacterBirthdaysAndAges when birthdays / years pass.
  if (isInitialChar && prevHasNumericAge) {
    const anchoredAge = Math.round(Number(prevChar.Age));
    const parsedPrevBday = parseBirthdayMonthDay(prevChar.Birthday, prevChar.Birth_Month, prevChar.Birth_Day);
    const anchoredBirthYear =
      typeof prevChar.Birth_Year === 'number' && Number.isFinite(prevChar.Birth_Year)
        ? Math.floor(prevChar.Birth_Year)
        : parsedPrevBday
          ? computeBirthYear(anchoredAge, parsedPrevBday.month, parsedPrevBday.day, refCal.Year, refCal.Month, refCal.DayOfMonth)
          : undefined;
    return {
      Identity: nextIdentity,
      Bio: nextBio,
      Personality: nextPersonality,
      Appearance: nextAppearance,
      Outfit: nextOutfit,
      Age: anchoredAge,
      Birthday: prevChar.Birthday || (parsedPrevBday ? formatBirthdayLabel(parsedPrevBday.month, parsedPrevBday.day) : undefined),
      Birth_Month: prevChar.Birth_Month ?? parsedPrevBday?.month,
      Birth_Day: prevChar.Birth_Day ?? parsedPrevBday?.day,
      Birth_Year: anchoredBirthYear,
      Last_Aged_Year: prevChar.Last_Aged_Year ?? refCal.Year,
    };
  }

  // Newly added ('dynamic') characters: allow progressive age/birthday calibration & role plausibility repair
  let candidateAge = prevChar.Age;
  if (patch?.Age !== undefined && Number.isFinite(Number(patch.Age))) {
    const numAge = Math.round(Number(patch.Age));
    if (numAge >= 12 && numAge <= 120) {
      candidateAge = numAge;
    }
  }

  const patchParsedBday = parseBirthdayMonthDay(patch?.Birthday, patch?.Birth_Month, patch?.Birth_Day);
  const candidateForAgeNorm = {
    ...prevChar,
    Identity: nextIdentity,
    Bio: nextBio,
    Personality: nextPersonality,
    Appearance: nextAppearance,
    Outfit: nextOutfit,
    Age: candidateAge,
    ...(patchParsedBday
      ? {
          Birth_Month: patchParsedBday.month,
          Birth_Day: patchParsedBday.day,
          Birthday: formatBirthdayLabel(patchParsedBday.month, patchParsedBday.day),
          Birth_Year: undefined,
        }
      : {}),
  };

  const normalized = normalizeCharacterAgeAndBirthday(
    candidateForAgeNorm,
    refCal,
    0,
    true,
    protagonistAge
  );

  return {
    Identity: nextIdentity,
    Bio: nextBio,
    Personality: nextPersonality,
    Appearance: nextAppearance,
    Outfit: nextOutfit,
    Age: normalized.Age,
    Birthday: normalized.Birthday,
    Birth_Month: normalized.Birth_Month,
    Birth_Day: normalized.Birth_Day,
    Birth_Year: normalized.Birth_Year,
    Last_Aged_Year: normalized.Last_Aged_Year,
  };
}

export function buildSparseProfileEnrichmentPrompt(
  characters: Character[],
  protagonistAge: number = 20
): string {
  const hints: string[] = [];
  for (const c of characters || []) {
    if (!c || isCharacterDead(c)) continue;
    // Initial template characters have locked ages & authored profiles — only dynamically added characters undergo progressive enrichment/age verification
    if (c.Character_Origin === 'initial') continue;
    const missing: string[] = [];
    const roleCheck = inferRolePlausibleAge(c, protagonistAge);
    if (roleCheck.adjusted && roleCheck.age !== c.Age) {
      missing.push(`年龄疑误(当前${c.Age}岁与「${c.Identity || roleCheck.reason || '身份'}」不符，请按实际身份修正Age为${roleCheck.age}左右)`);
    }
    if (!c.Identity || c.Identity.length < 3) missing.push('Identity身份职务');
    if (!c.Bio || c.Bio.length < 85 || c.Bio.includes(GENERIC_BIO_SNIPPET)) missing.push('Bio人物背景');
    if (!c.Personality || c.Personality === GENERIC_PERSONALITY_DEFAULT || c.Personality.length < 18) missing.push('Personality性格细节');
    if (!c.Appearance || c.Appearance.includes(GENERIC_APPEARANCE_SNIPPET)) missing.push('Appearance具体外貌');
    if (!Array.isArray(c.Known_Secrets) || c.Known_Secrets.length === 0) missing.push('Known_Secrets暗线秘密');
    if (missing.length > 0) {
      hints.push(`- ${c.Name}（新增角色｜当前${c.Age || '?'}岁${c.Identity ? `｜${c.Identity}` : ''}）：待逐步补充 ${missing.slice(0, 3).join('、')}`);
    }
  }
  if (hints.length === 0) return '';
  return `\n【新增人物资料渐进补充提示（仅限游戏中途新增角色；初始模板人物禁止改动年龄！不必本轮全部写满，随本轮剧情推进自然补全 1-2 项即可）】\n${hints.slice(0, 6).join('\n')}\n`;
}

export function formatElapsedLabel(minutes: number): string {
  const m = Math.max(1, Math.round(Number(minutes) || 15));
  if (m < 60) return `${m}分钟`;
  if (m < 1440) {
    const h = Math.floor(m / 60);
    const rem = m % 60;
    return rem > 0 ? `${h}小时${rem}分钟` : `${h}小时`;
  }
  const d = Math.floor(m / 1440);
  const remMin = m % 1440;
  const h = Math.floor(remMin / 60);
  return h > 0 ? `${d}天${h}小时` : `${d}天`;
}

export function getTimePeriodLabel(hour: number): string {
  const h = ((Math.floor(hour) % 24) + 24) % 24;
  if (h < 5) return '凌晨';
  if (h < 8) return '清晨';
  if (h < 12) return '上午';
  if (h < 14) return '中午';
  if (h < 18) return '下午';
  if (h < 20) return '傍晚';
  return '夜晚';
}

export function formatClockString(hour: number, minute: number): string {
  const h = ((Math.floor(hour) % 24) + 24) % 24;
  const m = ((Math.floor(minute) % 60) + 60) % 60;
  return `${getTimePeriodLabel(h)} ${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function advanceGameClock(
  prevDay: number = 1,
  prevHour: number = 8,
  prevMinute: number = 0,
  elapsedMinutes: number = 15,
  prevCalendar?: { Year?: number; Month?: number; DayOfMonth?: number; World_Festivals?: WorldFestival[] }
): ClockAdvanceResult {
  const safeDay = Math.max(1, Math.floor(Number(prevDay) || 1));
  const safeHour = Math.max(0, Math.min(23, Math.floor(Number(prevHour) ?? 8)));
  const safeMinute = Math.max(0, Math.min(59, Math.floor(Number(prevMinute) ?? 0)));
  // Allow multi-day / weeks / months spans (up to 100 years)
  const safeElapsed = Math.max(1, Math.min(36500 * 1440, Math.round(Number(elapsedMinutes) || 15)));

  const startTotal = (safeDay - 1) * 1440 + safeHour * 60 + safeMinute;
  const endTotal = startTotal + safeElapsed;

  const Day = Math.floor(endTotal / 1440) + 1;
  const dayDelta = Day - safeDay;
  const minInDay = endTotal % 1440;
  const Hour = Math.floor(minInDay / 60);
  const Minute = minInDay % 60;
  const Time = formatClockString(Hour, Minute);

  const cal = prevCalendar && typeof prevCalendar.Year === 'number' && typeof prevCalendar.Month === 'number' && typeof prevCalendar.DayOfMonth === 'number'
    ? computeCalendarDate(prevCalendar.Year, prevCalendar.Month, prevCalendar.DayOfMonth, dayDelta, prevCalendar.World_Festivals)
    : computeCalendarDate(DEFAULT_START_YEAR, DEFAULT_START_MONTH, DEFAULT_START_DAY, Day - 1, prevCalendar?.World_Festivals);

  return {
    Day,
    ...cal,
    Hour,
    Minute,
    Time,
    Time_Spent: safeElapsed,
    Time_Spent_Label: formatElapsedLabel(safeElapsed),
    TotalMinutes: endTotal,
  };
}

export interface NarrativeTimeSignal {
  dayJump: number;
  isSleepOrOvernight: boolean;
  hasExplicitClock: boolean;
  hasMidnightCue: boolean;
  lastHour?: number;
  lastMinute?: number;
  matchedPhrase?: string;
}

const SPATIAL_WEEK_GUARD_REGEX = /(?:环顾|打量|看[了看]?|扫视|环视|望向|张望|转[了转]?|走[了走]?|绕[了绕]?)(?:这)?[一四]周/;
const FUTURE_TIME_MARKER_REGEX = /(?:明天|明日|次日|翌日|明早|明晚|今晚|今夜|下周|下个?礼拜|下个月|周[一二三四五六日末]|星期[一二三四五六日天]|改天|届时|约好|约定|约在|定在|打算|准备|计划|相约|到时)/;
const MIDNIGHT_EXPLICIT_REGEX = /(?:凌晨|半夜|深夜|午夜|零点|零时|守夜|熬通宵|熬夜到(?:半夜|两点|三点)|彻夜未眠)/;

function pickNaturalMinute(seedStr: string, minVal: number, maxVal: number, forbidMultipleOf5 = true): number {
  let hash = 0;
  for (let i = 0; i < seedStr.length; i++) {
    hash = (hash * 31 + seedStr.charCodeAt(i)) >>> 0;
  }
  const span = Math.max(1, maxVal - minVal + 1);
  let val = minVal + (hash % span);
  if (forbidMultipleOf5 && val % 5 === 0) {
    val = val + 1 <= maxVal ? val + 1 : Math.max(minVal, val - 1);
  }
  return val;
}

function estimateRealisticActivityElapsed(
  narrative: string,
  userInput: string = '',
  seedKey: string = ''
): { minutes: number; hasExplicitDuration: boolean; exactDuration: number } {
  const ctx = `${userInput || ''} ${(narrative || '').slice(-900)}`;

  // 1. Check explicit narrative duration ("谈了约15分钟", "等了四十多分钟", "开了一个小时会")
  const explicitMinMatch = ctx.match(/(?:过了|等了|聊了|坐了|走了|花了|用了|谈了|大约|大概|不过|才|不到)?\s*([一二两三四五六七八九十\d]{1,3})\s*(?:多)?\s*分钟/);
  if (explicitMinMatch?.[1]) {
    const mins = /^\d+$/.test(explicitMinMatch[1])
      ? parseInt(explicitMinMatch[1], 10)
      : parseChineseCount(explicitMinMatch[1]);
    if (mins >= 1 && mins <= 360) {
      return { minutes: mins, hasExplicitDuration: true, exactDuration: mins };
    }
  }
  if (/一刻钟/.test(ctx)) return { minutes: 14, hasExplicitDuration: false, exactDuration: 15 };
  if (/半个?小时|半钟头/.test(ctx)) {
    return { minutes: pickNaturalMinute(`${seedKey}-halfh`, 27, 34), hasExplicitDuration: false, exactDuration: 30 };
  }

  // 2. Classify realistic activity duration without rigid multiples of 5
  const hasMeal = /(?:吃饭|吃午饭|吃晚饭|早饭|早餐|用膳|点菜|食堂|餐厅|聚餐|吃面|夜宵)/.test(ctx);
  const hasTalk = /(?:聊|谈|寒暄|一边.*一边|顺便|搭话|小纸条|问了|解释|商量|打电话|发消息|微信|短信)/.test(ctx);
  const hasMeeting = /(?:开会|会议|例会|议事|谈判|汇报|审批|董事会|磋商)/.test(ctx);
  const hasWalkOrErrand = /(?:逛街|买奶茶|散步|买东西|购物|开车|赶路|打车|乘车|前往|回家)/.test(ctx);
  const hasClassOrStudy = /(?:上课|早自习|晚自习|自习|讲课|考试|练剑|打坐)/.test(ctx);

  if (hasMeal && (hasTalk || (narrative || '').length < 950) && !/(?:大餐|满汉|宴席|酒席|喝醉|散席)/.test(ctx)) {
    return { minutes: pickNaturalMinute(`${seedKey}-mealchat`, 11, 18), hasExplicitDuration: false, exactDuration: 14 };
  }
  if (hasMeal) {
    return { minutes: pickNaturalMinute(`${seedKey}-meal`, 34, 48), hasExplicitDuration: false, exactDuration: 42 };
  }
  if (hasMeeting) {
    return { minutes: pickNaturalMinute(`${seedKey}-meet`, 42, 79), hasExplicitDuration: false, exactDuration: 58 };
  }
  if (hasWalkOrErrand) {
    return { minutes: pickNaturalMinute(`${seedKey}-walk`, 18, 37), hasExplicitDuration: false, exactDuration: 26 };
  }
  if (hasClassOrStudy) {
    return { minutes: pickNaturalMinute(`${seedKey}-class`, 38, 52), hasExplicitDuration: false, exactDuration: 44 };
  }
  if (hasTalk) {
    return { minutes: pickNaturalMinute(`${seedKey}-talk`, 4, 13), hasExplicitDuration: false, exactDuration: 8 };
  }
  return { minutes: pickNaturalMinute(`${seedKey}-gen`, 8, 19), hasExplicitDuration: false, exactDuration: 12 };
}

/**
 * Chronologically scans narrative (and userInput) to locate the LAST logical ending time cue,
 * safely ignoring spatial idioms ("环顾四周") and future plans ("明天下午三点见面").
 */
export function extractLastTimeCueFromNarrative(
  narrative: string,
  userInput: string = '',
  prevHour: number = 8
): NarrativeTimeSignal {
  const combined = `${narrative || ''}`.trim();
  const sentences = combined
    .split(/[。！？\n，,;；]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  let dayJump = 0;
  let isSleepOrOvernight = false;
  let hasExplicitClock = false;
  let hasMidnightCue = MIDNIGHT_EXPLICIT_REGEX.test(`${narrative || ''} ${userInput || ''}`);
  let lastHour: number | undefined;
  let lastMinute: number | undefined;
  let matchedPhrase: string | undefined;

  const scanSentence = (sent: string, isEndingSentence: boolean) => {
    const cleanedSent = sent.replace(SPATIAL_WEEK_GUARD_REGEX, ' ');

    // 1. Multi-day / week / month explicit spans (NEVER match spatial "环顾四周" or "走了一周")
    const multiDayMatch =
      cleanedSent.match(/(?:经过|过了|历时|足足|整整|闭门|闭关|苦修|研发|一晃|转眼)\s*([一二两三四五六七八九十百\d]+)\s*(?:天|日)/) ||
      cleanedSent.match(/([一二两三四五六七八九十百\d]+)\s*(?:天|日)(?:之后|以后|后|过去了|的?时间|闭门|闭关|研究)/) ||
      cleanedSent.match(/第([一二两三四五六七八九十百\d]+)(?:天|日)(?:清晨|早上|上午|中午|下午|傍晚|晚上|深夜)?/);
    if (multiDayMatch?.[1]) {
      const n = parseChineseCount(multiDayMatch[1]);
      if (n >= 2) {
        dayJump = Math.max(dayJump, multiDayMatch[0].startsWith('第') ? n - 1 : n);
        matchedPhrase = multiDayMatch[0];
      } else if (n === 1 && /(?:天之后|天后|日后|过去一天|整整一天)/.test(cleanedSent)) {
        dayJump = Math.max(dayJump, 1);
        matchedPhrase = multiDayMatch[0];
      }
    }

    if (/半个月|半月/.test(cleanedSent)) {
      dayJump = Math.max(dayJump, 15);
      matchedPhrase = '半个月';
    } else {
      // Strictly require explicit temporal context around 周/星期/礼拜
      const weekTemporalMatch =
        cleanedSent.match(/(?:过了|经过|历时|足足|整整|一晃|转眼|等待|长达|隔了|休息了)\s*([一二两三四五六七八九十\d]+)\s*(?:个)?(?:周|星期|礼拜)/) ||
        cleanedSent.match(/([一二两三四五六七八九十\d]+)\s*(?:个)?(?:周|星期|礼拜)\s*(?:之后|以后|过去了|的时间)/) ||
        cleanedSent.match(/(?:([一二两三四五六七八九十\d]+)周后|(\d+)个?(?:星期|礼拜)后)/);
      const rawWeekCount = weekTemporalMatch?.[1] || weekTemporalMatch?.[2];
      if (rawWeekCount) {
        const n = parseChineseCount(rawWeekCount);
        if (n >= 1 && n <= 52) {
          dayJump = Math.max(dayJump, n * 7);
          matchedPhrase = weekTemporalMatch[0];
        }
      }
    }

    // 2. Overnight / next-day / sleep cues (skip future appointment wording like "约好明天...")
    const hasFutureBookingOnly = /(?:约好|约定|约了|约在|打算|准备|计划|定在).{0,6}(?:明天|次日|明早)/.test(cleanedSent)
      && !/(?:到了|来到|转眼|一晃|终于).{0,6}(?:第二天|次日|明早)/.test(cleanedSent);
    const hasExplicitSleepTomorrow = /(?:直接|一直)?睡到(?:明天|次日|第二天|明日)/.test(userInput || '');
    const isDaytimeNapCue =
      prevHour >= 7 &&
      prevHour <= 17 &&
      !hasExplicitSleepTomorrow &&
      /(?:午睡|小睡|小憩|打盹|打个盹|眯一会儿|补觉|补个觉|睡一会儿|躺一会儿)/.test(`${userInput || ''} ${cleanedSent}`);
    if (!hasFutureBookingOnly && !isDaytimeNapCue && /(?:睡到(?:了)?(?:第二天|次日|天亮|天明|自然醒|早上|清晨)|一觉醒来|醒来时天已经亮|次日|第二天|翌日|隔天|隔日|转天|直到天亮|一夜过去|这一觉睡)/.test(cleanedSent)) {
      isSleepOrOvernight = true;
      // CRITICAL: If starting after midnight (00:00..04:59), waking in the morning is SAME calendar day (dayJump = 0)!
      if (prevHour >= 18 || (prevHour >= 5 && (hasExplicitSleepTomorrow || /第二天|次日|翌日|隔天|隔日|转天|一夜/.test(cleanedSent)))) {
        dayJump = Math.max(dayJump, 1);
      }
      matchedPhrase = matchedPhrase || '次日/睡醒';
      if (lastHour === undefined) {
        lastHour = prevHour >= 0 && prevHour <= 4 ? Math.min(10, Math.max(7, prevHour + 7)) : 7;
        lastMinute = pickNaturalMinute(cleanedSent, 14, 38);
      }
    }

    // 3. Explicit clock inside sentence — skip future appointments/promises!
    const isSentenceFuturePlan = FUTURE_TIME_MARKER_REGEX.test(cleanedSent)
      && !/(?:到了|已是|已经|时钟|手机屏幕|看了一眼表|现在已经|直到|终于|一直到|此时正好)/.test(cleanedSent);

    const clockRegex = /(凌晨|清晨|早上|早间|上午|中午|正午|下午|午后|傍晚|黄昏|晚上|夜晚|夜间|深夜|半夜)?\s*(\d{1,2}|二十[一二三]|十[一二三四五六七八九]|[一二两三四五六七八九十零])\s*[点时:：]\s*(\d{1,2}|半|整|一刻|三刻|零[一二三四五六七八九]|[一二三四五]?十[一二三四五六七八九]?)?/g;
    let cm: RegExpExecArray | null;
    while ((cm = clockRegex.exec(cleanedSent)) !== null) {
      if (isSentenceFuturePlan) continue;
      const precedingWindow = cleanedSent.slice(Math.max(0, cm.index - 18), cm.index);
      if (FUTURE_TIME_MARKER_REGEX.test(precedingWindow)) continue;

      const period = cm[1] || '';
      const rawHourStr = cm[2];
      const isChineseNumeral = !/^\d+$/.test(rawHourStr);
      if (isChineseNumeral && !period && !cm[3] && cm[0].includes('点') && /^(?:有|差|好|这|那|几|每|少|多)$/.test(cleanedSent[cm.index - 1] || '')) {
        continue;
      }
      if (isChineseNumeral && cm[0].endsWith('时') && !period && !cm[3]) {
        continue;
      }
      let h = isChineseNumeral ? parseChineseCount(rawHourStr) : parseInt(rawHourStr, 10);
      if (h < 0 || h > 23) continue;
      let min = 0;
      if (cm[3] === '半') min = 30;
      else if (cm[3] === '一刻') min = 15;
      else if (cm[3] === '三刻') min = 45;
      else if (cm[3] === '整') min = 0;
      else if (cm[3] && /^\d+$/.test(cm[3])) min = Math.min(59, parseInt(cm[3], 10));
      else if (cm[3]) min = Math.min(59, Math.max(0, parseChineseCount(cm[3])));

      if (/下午|午后|傍晚|黄昏/.test(period) && h >= 1 && h <= 11) h += 12;
      else if (/晚上|夜晚|夜间|深夜|半夜/.test(period) && h >= 1 && h <= 11) h += 12;
      else if (/中午|正午/.test(period) && h >= 1 && h <= 4) h += 12;
      else if (/凌晨/.test(period)) {
        hasMidnightCue = true;
        if (h === 12) h = 0;
      } else if (!period && h >= 1 && h <= 6 && prevHour >= 7 && prevHour <= 17 && dayJump === 0 && !isSleepOrOvernight) {
        // Bare "两点散会"/"三点半离开" in daytime context is afternoon (14:00/15:30), NEVER 02:00 凌晨!
        h += 12;
      }

      hasExplicitClock = true;
      lastHour = h;
      lastMinute = min;
      matchedPhrase = cm[0].trim();
    }

    // 4. Period / daily-milestone cues when no exact clock appeared in this sentence
    if ((isEndingSentence || /(?:到了|来到|转眼|一直到|终于|下课后|散会后|醒来|吃午饭|吃晚饭)/.test(cleanedSent)) && !isSentenceFuturePlan) {
      const hasClockInSent = /(?:\d{1,2}|二十[一二三]|十[一二三四五六七八九]|[一二两三四五六七八九十零])\s*[点时:：](?:\d{1,2}|半|整|一刻|三刻)?/.test(cleanedSent)
        && !/(?:有|差|好|这|那|几|每|少|多)[一二两]点/.test(cleanedSent);
      if (!hasClockInSent) {
        if (/(?:天刚蒙蒙亮|清晨|早起|一大早|晨光|早上)/.test(cleanedSent)) {
          lastHour = 7; lastMinute = pickNaturalMinute(cleanedSent, 12, 34); matchedPhrase = matchedPhrase || '清晨/早上';
        } else if (/(?:吃午饭|去吃午饭|用午膳|午饭时间|到了中午|正午时分|下课后.*午饭)/.test(cleanedSent)) {
          lastHour = 12; lastMinute = pickNaturalMinute(cleanedSent, 6, 28); matchedPhrase = matchedPhrase || '中午/午饭';
        } else if (/(?:到了下午|已是下午|午后时分)/.test(cleanedSent)) {
          lastHour = 14; lastMinute = pickNaturalMinute(cleanedSent, 12, 48); matchedPhrase = matchedPhrase || '下午';
        } else if (/(?:傍晚|黄昏|放学|夕阳|晚霞)/.test(cleanedSent)) {
          lastHour = 17; lastMinute = pickNaturalMinute(cleanedSent, 22, 54); matchedPhrase = matchedPhrase || '傍晚';
        } else if (/(?:吃晚饭|晚饭时间|夜幕降临|入夜|晚上)/.test(cleanedSent)) {
          lastHour = 19; lastMinute = pickNaturalMinute(cleanedSent, 12, 44); matchedPhrase = matchedPhrase || '晚上';
        } else if (MIDNIGHT_EXPLICIT_REGEX.test(cleanedSent)) {
          hasMidnightCue = true;
          lastHour = 23; lastMinute = pickNaturalMinute(cleanedSent, 12, 42); matchedPhrase = matchedPhrase || '深夜';
        }
      }
    }
  };

  const tailStartIdx = Math.max(0, sentences.length - 5);
  sentences.forEach((s, idx) => scanSentence(s, idx >= tailStartIdx));

  if (lastHour === undefined && userInput) {
    if (/睡觉|入睡|上床睡|回房睡|休息到天亮|睡到明天|睡一觉|午睡|补觉/.test(userInput)) {
      isSleepOrOvernight = true;
      const explicitTomorrow = /(?:睡到明天|睡到次日|睡到第二天|休息到明天)/.test(userInput);
      if (prevHour >= 0 && prevHour <= 4) {
        // Post-midnight sleep wakes on the SAME calendar morning (Day + 0)
        lastHour = Math.min(10, Math.max(7, prevHour + 7));
        lastMinute = pickNaturalMinute(userInput, 12, 36);
        matchedPhrase = '凌晨入睡到今晨';
      } else if (prevHour >= 5 && prevHour <= 6) {
        lastHour = prevHour + 5;
        lastMinute = pickNaturalMinute(userInput, 10, 34);
        matchedPhrase = '清晨补觉';
      } else if (prevHour >= 7 && prevHour <= 17 && !explicitTomorrow) {
        lastHour = Math.min(20, prevHour + 2);
        lastMinute = pickNaturalMinute(userInput, 8, 32);
        matchedPhrase = '白天小憩';
      } else {
        dayJump = Math.max(dayJump, 1);
        lastHour = 7;
        lastMinute = pickNaturalMinute(userInput, 14, 36);
        matchedPhrase = '睡觉到天亮';
      }
    } else if (/吃午饭|吃中饭/.test(userInput) && prevHour < 12) {
      lastHour = 12; lastMinute = pickNaturalMinute(userInput, 8, 24); matchedPhrase = '吃午饭';
    }
  }

  return { dayJump, isSleepOrOvernight, hasExplicitClock, hasMidnightCue, lastHour, lastMinute, matchedPhrase };
}

export const SHORT_DIALOGUE_MAX_MINUTES: Record<'message' | 'call' | 'click', number> = {
  message: 8,
  call: 20,
  click: 15,
};

export function resolveTurnClock(params: {
  prevState: Partial<GameState>;
  rawSaveData?: any;
  narrative?: string;
  userInput?: string;
  isShortDialogue?: boolean;
  interactionType?: 'message' | 'call' | 'click';
  maxElapsedMinutes?: number;
  travelEstimate?: TravelTimeEstimate;
  auditTimeOverride?: {
    targetDayOffset?: number;
    targetHour?: number;
    targetMinute?: number;
    estimatedTotalMinutes?: number;
    hasExplicitEndClock?: boolean;
    hasExplicitDayJump?: boolean;
  };
}): ClockAdvanceResult {
  const {
    prevState,
    rawSaveData = {},
    narrative = '',
    userInput = '',
    isShortDialogue = false,
    interactionType,
    maxElapsedMinutes,
    travelEstimate,
    auditTimeOverride,
  } = params;

  const safeDay = Math.max(1, Math.floor(Number(prevState.Day) || 1));
  const safeHour = Math.max(0, Math.min(23, Math.floor(Number(prevState.Hour) ?? 8)));
  const safeMinute = Math.max(0, Math.min(59, Math.floor(Number(prevState.Minute) ?? 0)));
  const prevTotal = (safeDay - 1) * 1440 + safeHour * 60 + safeMinute;
  const prevCal = resolveStateCalendar(prevState);

  if (isShortDialogue) {
    const modeKey = interactionType || 'message';
    const hardCap = Math.max(
      1,
      Math.min(
        30,
        Math.round(Number(maxElapsedMinutes) || SHORT_DIALOGUE_MAX_MINUTES[modeKey] || 15)
      )
    );
    const rawShortElapsed = Number(
      rawSaveData?.Minutes_Elapsed ?? rawSaveData?.Time_Spent ?? rawSaveData?.minutesElapsed
    );
    const defaultShort =
      modeKey === 'message'
        ? pickNaturalMinute(`${safeDay}-${safeHour}-${safeMinute}-${userInput}`, 1, Math.min(3, hardCap), false)
        : modeKey === 'call'
          ? pickNaturalMinute(`${safeDay}-${safeHour}-${safeMinute}-${userInput}`, 1, Math.min(4, hardCap), false)
          : pickNaturalMinute(`${safeDay}-${safeHour}-${safeMinute}-${userInput}`, 3, Math.min(12, hardCap), false);
    const chosenShort =
      Number.isFinite(rawShortElapsed) && rawShortElapsed >= 1
        ? Math.round(rawShortElapsed)
        : defaultShort;
    const boundedShortElapsed = Math.max(1, Math.min(hardCap, chosenShort));
    return advanceGameClock(safeDay, safeHour, safeMinute, boundedShortElapsed, {
      Year: prevCal.Year,
      Month: prevCal.Month,
      DayOfMonth: prevCal.DayOfMonth,
    });
  }

  const nlpSignal = extractLastTimeCueFromNarrative(narrative, userInput, safeHour);
  const realisticEst = estimateRealisticActivityElapsed(narrative, userInput, `${safeDay}-${safeHour}-${safeMinute}`);

  const rawElapsed = Number(
    auditTimeOverride?.estimatedTotalMinutes ??
    rawSaveData.Minutes_Elapsed ??
    rawSaveData.Time_Spent ??
    rawSaveData.minutesElapsed
  );
  let aiElapsed = Number.isFinite(rawElapsed) && rawElapsed >= 1 ? Math.round(rawElapsed) : undefined;

  // Guard against overly rigid 5-min multiples or bloated 120-min meal guesses when no multi-day/sleep cue exists
  if (
    aiElapsed &&
    aiElapsed <= 180 &&
    nlpSignal.dayJump === 0 &&
    !nlpSignal.isSleepOrOvernight &&
    !nlpSignal.hasExplicitClock
  ) {
    if (/(?:吃|午饭|晚饭|早饭|吃饭)/.test(`${userInput} ${narrative.slice(-400)}`) && aiElapsed >= 75 && realisticEst.minutes <= 50) {
      aiElapsed = realisticEst.minutes;
    } else if (aiElapsed % 5 === 0 && aiElapsed >= 5 && aiElapsed <= 90 && !realisticEst.hasExplicitDuration) {
      const jitter = ((safeDay + safeHour + safeMinute + narrative.length) % 4) - 1; // -1,0,1,2 -> -1/1/2
      const safeJitter = jitter === 0 ? 2 : jitter;
      aiElapsed = Math.max(3, aiElapsed + safeJitter);
    }
  }

  // Resolve target day/hour/minute carefully (ignore schema zero-clock 00:00 unless explicit)
  const rawDayOffset = auditTimeOverride?.targetDayOffset ?? rawSaveData.Target_Day_Offset ?? rawSaveData.Days_Elapsed;
  let rawTargetHour = auditTimeOverride?.targetHour ?? rawSaveData.Target_Hour ?? rawSaveData.Hour;
  let rawTargetMin = auditTimeOverride?.targetMinute ?? rawSaveData.Target_Minute ?? rawSaveData.Minute;

  const isZeroSchemaPlaceholder =
    auditTimeOverride &&
    auditTimeOverride.hasExplicitEndClock === false &&
    Number(rawTargetHour) === 0 &&
    Number(rawTargetMin ?? 0) === 0;
  if (isZeroSchemaPlaceholder) {
    rawTargetHour = rawSaveData.Target_Hour;
    rawTargetMin = rawSaveData.Target_Minute;
  }

  let hasTargetDay =
    rawDayOffset !== undefined &&
    Number.isFinite(Number(rawDayOffset)) &&
    Number(rawDayOffset) >= 1 &&
    (auditTimeOverride?.hasExplicitDayJump !== false || nlpSignal.dayJump >= 1 || nlpSignal.isSleepOrOvernight || (aiElapsed !== undefined && aiElapsed >= 480));
  let targetDayOffset = hasTargetDay ? Math.floor(Number(rawDayOffset)) : 0;

  if (nlpSignal.dayJump >= 2 && targetDayOffset < nlpSignal.dayJump && (!aiElapsed || aiElapsed < nlpSignal.dayJump * 1440 - 720)) {
    targetDayOffset = nlpSignal.dayJump;
    hasTargetDay = true;
  } else if (nlpSignal.isSleepOrOvernight && nlpSignal.dayJump >= 1 && targetDayOffset === 0 && (!aiElapsed || aiElapsed < 300)) {
    targetDayOffset = Math.max(targetDayOffset, nlpSignal.dayJump);
    hasTargetDay = true;
  }

  let hasTargetClock = rawTargetHour !== undefined && Number.isFinite(Number(rawTargetHour));
  let targetHour = hasTargetClock ? Math.max(0, Math.min(23, Math.floor(Number(rawTargetHour)))) : safeHour;
  let targetMinute = rawTargetMin !== undefined && Number.isFinite(Number(rawTargetMin))
    ? Math.max(0, Math.min(59, Math.floor(Number(rawTargetMin))))
    : realisticEst.minutes % 60;

  // Reject phantom midnight (00:00..04:59) from AI JSON when starting in daytime without midnight/sleep cues
  const looksPhantomMidnight =
    hasTargetClock &&
    targetHour <= 4 &&
    safeHour >= 7 &&
    safeHour <= 20 &&
    targetDayOffset === 0 &&
    !nlpSignal.hasMidnightCue &&
    !nlpSignal.isSleepOrOvernight &&
    nlpSignal.dayJump === 0;
  if (looksPhantomMidnight) {
    hasTargetClock = false;
  }

  if (!hasTargetClock && nlpSignal.lastHour !== undefined) {
    hasTargetClock = true;
    targetHour = nlpSignal.lastHour;
    targetMinute = nlpSignal.lastMinute ?? pickNaturalMinute(narrative, 4, 48);
  } else if (hasTargetDay && !hasTargetClock) {
    hasTargetClock = true;
    targetHour = nlpSignal.lastHour ?? 8;
    targetMinute = nlpSignal.lastMinute ?? pickNaturalMinute(narrative, 11, 44);
  }

  let computedElapsed = aiElapsed ?? realisticEst.minutes;

  if (hasTargetDay || hasTargetClock) {
    let targetTotal = (safeDay - 1 + targetDayOffset) * 1440 + targetHour * 60 + targetMinute;
    if (targetTotal <= prevTotal) {
      if (targetDayOffset === 0 && (nlpSignal.isSleepOrOvernight || (safeHour >= 21 && targetHour <= 10))) {
        targetTotal += 1440;
      } else if (aiElapsed && aiElapsed >= 1) {
        targetTotal = prevTotal + aiElapsed;
      } else {
        targetTotal = prevTotal + realisticEst.minutes;
      }
    }
    const deltaFromTarget = targetTotal - prevTotal;

    // Anti-overflow sanity clamp: daytime regular turn without multi-day/sleep/midnight cue cannot suddenly burn > 6h into midnight!
    const destHour = Math.floor((targetTotal % 1440) / 60);
    if (
      safeHour >= 7 &&
      safeHour <= 19 &&
      (destHour <= 4 || destHour >= 23) &&
      deltaFromTarget > 240 &&
      targetDayOffset === 0 &&
      !nlpSignal.hasMidnightCue &&
      !nlpSignal.isSleepOrOvernight &&
      nlpSignal.dayJump === 0
    ) {
      computedElapsed = aiElapsed && aiElapsed <= 180 ? aiElapsed : realisticEst.minutes;
    } else if (aiElapsed && Math.abs(aiElapsed - deltaFromTarget) <= 180 && aiElapsed > 0) {
      computedElapsed = aiElapsed;
    } else {
      computedElapsed = Math.max(1, deltaFromTarget);
    }
  } else if (nlpSignal.isSleepOrOvernight && (!aiElapsed || aiElapsed < 240)) {
    computedElapsed = pickNaturalMinute(narrative, 435, 515, false);
  }

  // Enforce physical travel-time minimum floor across distinct 3D coordinates (unless teleport)
  if (
    travelEstimate &&
    !travelEstimate.sameLocation &&
    travelEstimate.mode !== 'teleport' &&
    travelEstimate.minMinutes >= 2
  ) {
    if (computedElapsed < travelEstimate.minMinutes) {
      computedElapsed = Math.max(travelEstimate.minMinutes, travelEstimate.typicalMinutes);
    }
  }

  // Standalone leave requests ("请假" / "请个假" / "找老师请假") only take a few minutes (3-8 min), never 30+ min
  const isStandaloneLeaveInput =
    !nlpSignal.isSleepOrOvernight &&
    nlpSignal.dayJump === 0 &&
    /^(?:请假(?:[：:]|$|\s)|(?:去|向|给|找)?(?:老师|班主任|导员|辅导员|主管|上司|经理|教务处)?请(?:个|一下)?假)/.test(
      String(userInput || '').trim()
    );
  if (isStandaloneLeaveInput && computedElapsed > 8) {
    computedElapsed = pickNaturalMinute(`${safeDay}-${safeHour}-${safeMinute}-${userInput}`, 3, 7, false);
  }

  // Airtight Sleep Clock Guard: sleeping must advance time realistically (~1.5-3h daytime nap, ~6.5-10h overnight),
  // NEVER skip a full 24-hour day (e.g. Target_Day_Offset:1 + echoed evening Hour, or post-midnight 00:30 jumping to Day+1 07:30!)
  const isPureSleepInput = /(?:睡觉|入睡|上床睡|回房睡|回卧室睡|躺下睡|去睡|早点睡|洗洗睡|休息到天亮|睡到明天|睡到天亮|睡一觉|睡个觉|睡一会儿|午睡|睡午觉|睡个午觉|小睡|补觉|打个盹)/.test(String(userInput || '').trim());
  const hasExplicitMultiDaySpan = nlpSignal.dayJump >= 2 || /(?:连睡|闭关|过去|过了)\s*[二两三四五六七八九十\d]+\s*(?:天|日|周)/.test(`${userInput} ${narrative}`);
  if ((isPureSleepInput || nlpSignal.isSleepOrOvernight) && !hasExplicitMultiDaySpan) {
    const explicitTomorrowSleep = /(?:睡到明天|睡到次日|睡到第二天|休息到明天)/.test(String(userInput || ''));
    const curMinOfDay = safeHour * 60 + safeMinute;
    if (safeHour >= 0 && safeHour <= 4) {
      // Already after midnight: wake up on the SAME calendar day around 07:10..10:20 (6h~8.5h sleep)
      if (computedElapsed > 540 || computedElapsed < 240) {
        const wakeHour = Math.min(10, Math.max(7, safeHour + 7));
        const wakeMin = pickNaturalMinute(`${safeDay}-${safeHour}-${safeMinute}-${userInput}`, 10, 42);
        computedElapsed = Math.max(330, Math.min(520, wakeHour * 60 + wakeMin - curMinOfDay));
      }
    } else if (safeHour >= 5 && safeHour <= 6) {
      // Early morning sleep: wake up on SAME day after 3.5h~5.5h catch-up rest
      if (computedElapsed > 390 || computedElapsed < 150) {
        computedElapsed = pickNaturalMinute(`${safeDay}-${safeHour}-${safeMinute}-${userInput}`, 225, 325, false);
      }
    } else if (safeHour >= 7 && safeHour <= 17 && !explicitTomorrowSleep) {
      // Daytime sleep without explicit "睡到明天": realistic nap/rest 1.5h~3h on SAME day (never skip the whole day!)
      if (computedElapsed > 210 || computedElapsed < 45) {
        computedElapsed = pickNaturalMinute(`${safeDay}-${safeHour}-${safeMinute}-${userInput}`, 95, 175, false);
      }
    } else if (safeHour >= 18) {
      // Evening/night sleep (18:00..23:59): wake up NEXT morning around 07:05..08:15 (never +24h to next night!)
      const destTotal = prevTotal + computedElapsed;
      const destDayOffset = Math.floor(destTotal / 1440) - (safeDay - 1);
      const destHour = Math.floor((destTotal % 1440) / 60);
      const looksLikeSkippedWholeDay =
        destDayOffset >= 2 ||
        computedElapsed >= 840 ||
        (destDayOffset === 1 && destHour >= 12) ||
        computedElapsed < 240;
      if (looksLikeSkippedWholeDay) {
        const wakeHour = safeHour >= 23 ? 7 : 7;
        const wakeMin = pickNaturalMinute(`${safeDay}-${safeHour}-${safeMinute}-${userInput}`, 10, 46);
        computedElapsed = (1440 - curMinOfDay) + wakeHour * 60 + wakeMin;
      }
    }
  }

  // Respect explicit maxElapsedMinutes cap even on regular/daily turns
  if (typeof maxElapsedMinutes === 'number' && Number.isFinite(maxElapsedMinutes) && maxElapsedMinutes >= 1) {
    computedElapsed = Math.max(1, Math.min(Math.round(maxElapsedMinutes), computedElapsed));
  }

  return advanceGameClock(safeDay, safeHour, safeMinute, computedElapsed, {
    Year: prevCal.Year,
    Month: prevCal.Month,
    DayOfMonth: prevCal.DayOfMonth,
  });
}

const WEATHER_TRANSITIONS: Record<string, Array<{ weather: string; weight: number }>> = {
  '晴朗': [
    { weather: '晴朗', weight: 40 },
    { weather: '多云', weight: 30 },
    { weather: '微风', weight: 20 },
    { weather: '阴天', weight: 10 },
  ],
  '晴': [
    { weather: '晴', weight: 40 },
    { weather: '多云', weight: 30 },
    { weather: '微风', weight: 20 },
    { weather: '阴天', weight: 10 },
  ],
  '微风': [
    { weather: '晴朗', weight: 35 },
    { weather: '微风', weight: 30 },
    { weather: '多云', weight: 25 },
    { weather: '小雨', weight: 10 },
  ],
  '多云': [
    { weather: '多云', weight: 30 },
    { weather: '阴天', weight: 28 },
    { weather: '晴朗', weight: 24 },
    { weather: '小雨', weight: 18 },
  ],
  '阴天': [
    { weather: '阴天', weight: 28 },
    { weather: '小雨', weight: 32 },
    { weather: '多云', weight: 25 },
    { weather: '阵雨', weight: 15 },
  ],
  '小雨': [
    { weather: '小雨', weight: 30 },
    { weather: '阴天', weight: 30 },
    { weather: '多云', weight: 22 },
    { weather: '大雨', weight: 10 },
    { weather: '薄雾', weight: 8 },
  ],
  '阵雨': [
    { weather: '多云', weight: 35 },
    { weather: '阴天', weight: 25 },
    { weather: '小雨', weight: 25 },
    { weather: '晴朗', weight: 15 },
  ],
  '大雨': [
    { weather: '小雨', weight: 45 },
    { weather: '阴天', weight: 30 },
    { weather: '大雨', weight: 15 },
    { weather: '阵雨', weight: 10 },
  ],
  '薄雾': [
    { weather: '晴朗', weight: 35 },
    { weather: '多云', weight: 35 },
    { weather: '薄雾', weight: 20 },
    { weather: '阴天', weight: 10 },
  ],
};

function pickWeightedWeather(current: string): string {
  const pool = WEATHER_TRANSITIONS[current] || [
    { weather: '晴朗', weight: 35 },
    { weather: '多云', weight: 28 },
    { weather: '微风', weight: 17 },
    { weather: '阴天', weight: 12 },
    { weather: '小雨', weight: 8 },
  ];
  const totalWeight = pool.reduce((sum, p) => sum + p.weight, 0);
  let r = Math.random() * totalWeight;
  for (const item of pool) {
    r -= item.weight;
    if (r <= 0) return item.weather;
  }
  return pool[0].weather;
}

export function resolveIndependentWeather(
  currentWeather: string = '晴朗',
  currentTotalMinutes: number,
  lastChangeTotalMinutes?: number
): { weather: string; changed: boolean; minutesSinceChange: number; nextWeatherTimestamp: number } {
  const prevTimestamp = typeof lastChangeTotalMinutes === 'number' && Number.isFinite(lastChangeTotalMinutes)
    ? lastChangeTotalMinutes
    : currentTotalMinutes;
  const elapsed = Math.max(0, currentTotalMinutes - prevTimestamp);

  // Weather updates randomly only when enough time has passed (>= 180 mins / 3h)
  if (elapsed >= 180) {
    const newWeather = pickWeightedWeather(currentWeather);
    return {
      weather: newWeather,
      changed: newWeather !== currentWeather,
      minutesSinceChange: elapsed,
      nextWeatherTimestamp: currentTotalMinutes,
    };
  }

  return {
    weather: currentWeather || '晴朗',
    changed: false,
    minutesSinceChange: elapsed,
    nextWeatherTimestamp: prevTimestamp,
  };
}

/**
 * Extracts a focused, token-efficient slice of a ~10,000-character Plot_Outline:
 * always preserves the core worldview + full character relationship map, plus the
 * active arc & adjacent pacing window corresponding to currentIdx / totalNodes.
 */
export function extractRelevantPlotOutlineSlice(
  fullOutline: string | undefined,
  currentIdx: number,
  totalNodes: number,
  maxBudgetChars: number = 4200
): string {
  const clean = (fullOutline || '').trim();
  if (!clean) return '';
  if (clean.length <= maxBudgetChars) return clean;

  const relHeaderBudget = Math.min(2000, Math.floor(maxBudgetChars * 0.48));
  const arcBudget = Math.max(1200, maxBudgetChars - relHeaderBudget);

  // Split by major markdown sections (## or ### or 【第X部分】)
  const sections = clean.split(/(?=^#{1,3}\s+|^【第[一二三四五六七八九十\d]+部分)/m).map(s => s.trim()).filter(Boolean);

  if (sections.length >= 2) {
    // Section 0 (+ any explicit relationship section) forms the relationship & worldview backbone
    const relSections: string[] = [sections[0]];
    const arcSections: string[] = [];

    for (let i = 1; i < sections.length; i++) {
      const head = sections[i].slice(0, 80);
      if (/人物关系|关系网|角色谱系|势力架构/.test(head) && relSections.join('\n').length < relHeaderBudget) {
        relSections.push(sections[i]);
      } else {
        arcSections.push(sections[i]);
      }
    }

    const relBlock = relSections.join('\n\n').slice(0, relHeaderBudget);
    const arcCorpus = arcSections.length > 0 ? arcSections.join('\n\n') : clean.slice(relSections[0].length).trim();

    if (!arcCorpus) return relBlock;
    if (arcCorpus.length <= arcBudget) {
      return `${relBlock}\n\n${arcCorpus}`;
    }

    // Try matching exact node marker like #15 or 节点 15 / 节点#15
    const nodeNum = currentIdx + 1;
    let targetCenterPos = Math.floor((currentIdx / Math.max(1, totalNodes - 1)) * arcCorpus.length);
    const nodeRegex = new RegExp(`(?:#|节点\\s*#?|第)\\s*0?${nodeNum}(?:\\D|$)`);
    const match = nodeRegex.exec(arcCorpus);
    if (match && typeof match.index === 'number') {
      targetCenterPos = match.index;
    }

    const half = Math.floor(arcBudget / 2);
    let start = Math.max(0, targetCenterPos - Math.floor(half * 0.65));
    let end = Math.min(arcCorpus.length, start + arcBudget);
    if (end - start < arcBudget && start > 0) {
      start = Math.max(0, end - arcBudget);
    }

    const prefix = start > 0 ? '...\n' : '';
    const suffix = end < arcCorpus.length ? '\n...' : '';
    return `${relBlock}\n\n[当前阶段对应大纲片段 (节点 #${nodeNum}/${Math.max(1, totalNodes)})]\n${prefix}${arcCorpus.slice(start, end)}${suffix}`;
  }

  // Fallback for unstructured custom outline text
  const headPart = clean.slice(0, relHeaderBudget);
  const tailCorpus = clean.slice(relHeaderBudget);
  if (!tailCorpus) return headPart;
  const ratio = Math.max(0, Math.min(1, currentIdx / Math.max(1, totalNodes - 1)));
  const center = Math.floor(ratio * tailCorpus.length);
  const start = Math.max(0, Math.min(tailCorpus.length - arcBudget, center - Math.floor(arcBudget * 0.4)));
  const slice = tailCorpus.slice(Math.max(0, start), Math.min(tailCorpus.length, Math.max(0, start) + arcBudget));
  return `${headPart}\n\n[当前阶段对应大纲片段]\n${start > 0 ? '...\n' : ''}${slice}${start + arcBudget < tailCorpus.length ? '\n...' : ''}`;
}

export const WORLD_EVENT_CATEGORIES: WorldEventCategory[] = [
  'romance_confession',
  'corruption_submit',
  'world_crisis',
  'faction_scheme',
  'daily_milestone',
  'romance_crisis',
  'character_arc',
  'dynamic',
];

export function normalizeEventCategory(raw: any): WorldEventCategory {
  const s = String(raw || '').trim().toLowerCase();
  if (WORLD_EVENT_CATEGORIES.includes(s as WorldEventCategory)) {
    return s as WorldEventCategory;
  }
  if (/confess|告白|表白|定情/.test(s)) return 'romance_confession';
  if (/corrupt|submit|臣服|调教|沦陷|堕落/.test(s)) return 'corruption_submit';
  if (/crisis|invasion|war|入侵|大战|劫|灾|危机/.test(s)) return 'world_crisis';
  if (/scheme|plot|faction|阴谋|暗算|宗门|朝堂|势力|争夺/.test(s)) return 'faction_scheme';
  if (/exam|test|match|contest|考试|大比|考核|试炼|日常|节日/.test(s)) return 'daily_milestone';
  if (/jealous|triangle|conflict|修罗场|矛盾|决裂|情敌/.test(s)) return 'romance_crisis';
  if (/dynamic|动态|约定|报复/.test(s)) return 'dynamic';
  return 'character_arc';
}

export function normalizeEventStatus(raw: any): WorldEventStatus {
  const s = String(raw || '').trim().toLowerCase();
  if (s === 'in_progress' || s === 'ongoing' || s === '进行中') return 'in_progress';
  if (s === 'foreshadowed' || s === 'triggered' || s === 'completed' || s === 'abolished') {
    return s;
  }
  return 'latent';
}

export const WORLD_EVENT_ARCHETYPES: WorldEventArchetype[] = [
  'appointment',
  'delayed_operation',
  'daily_routine',
  'ad_hoc_arbitration',
  'branch_conflict',
  'crisis_alert',
  'milestone_check',
  'relationship_shift',
  'clue_discovery',
  'probabilistic_encounter',
  'character_personal_arc',
  'general',
];

export function normalizeEventArchetype(
  raw: any,
  title: string = '',
  summary: string = '',
  category: WorldEventCategory = 'character_arc'
): WorldEventArchetype {
  const s = String(raw || '').trim().toLowerCase();
  if (WORLD_EVENT_ARCHETYPES.includes(s as WorldEventArchetype)) {
    return s as WorldEventArchetype;
  }
  const text = `${title} ${summary}`;
  if (/偶遇|邂逅|撞见|概率遭遇|小巷敲诈|堵截|恰逢/.test(text)) return 'probabilistic_encounter';
  if (/约定|约好|约了|邀约|邀请|见面|赴约|碰头|会面|约在|相约|不见不散|画室.*见/.test(text)) return 'appointment';
  if (/专属支线|个人隐秘|告白心意|身世揭晓|好感表白|臣服蜕变/.test(text)) return 'character_personal_arc';
  if (/调集资金|筹集|筹款|拨款|资金到位|调拨|融资|收购推进|项目收尾|研发结算|暗中筹备|派人/.test(text)) return 'delayed_operation';
  if (/逃课|旷课|点名|迟到|作息|熬夜|睡眠|精力衰落|早自习|考勤/.test(text)) return 'daily_routine';
  if (/临时|打架|切磋|较量|武力判定|告白判定|出轨|捉奸|对峙裁决/.test(text)) return 'ad_hoc_arbitration';
  if (/线索|情报|密信|证据|账本|调查|遗迹开启|秘密/.test(text)) return 'clue_discovery';
  if (category === 'romance_crisis' || /二选一|站队|互斥|抉择|冲突摊牌/.test(text)) return 'branch_conflict';
  if (category === 'world_crisis' || category === 'faction_scheme') return 'crisis_alert';
  if (category === 'daily_milestone') return 'milestone_check';
  if (category === 'romance_confession' || category === 'corruption_submit') return 'relationship_shift';
  return 'general';
}

export function normalizeEventScale(raw: any, title: string = '', summary: string = '', category: WorldEventCategory = 'character_arc'): WorldEventScale {
  const s = String(raw || '').trim().toLowerCase();
  if (s === 'large' || s === '大' || s === '大型') return 'large';
  if (s === 'medium' || s === '中' || s === '中型') return 'medium';
  if (s === 'small' || s === '小' || s === '小型') return 'small';
  const text = `${title} ${summary}`;
  if (
    category === 'world_crisis' ||
    /(?:攻打地球|全面入侵|灭世|魔界总攻|战争爆发|皇城政变|宗门大战|跨国并购大战|全城危机|大型战役)/.test(text)
  ) {
    return 'large';
  }
  if (category === 'faction_scheme' || category === 'romance_crisis' || category === 'romance_confession' || category === 'corruption_submit') {
    return 'medium';
  }
  return 'small';
}

function normalizeOutcomeEffect(raw: any, depth: number = 0): WorldEventOutcomeEffect | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const eff: WorldEventOutcomeEffect = {};
  if (raw.summary && String(raw.summary).trim()) eff.summary = String(raw.summary).trim();
  const toDeltas = (arr: any) =>
    Array.isArray(arr)
      ? arr
          .filter((x: any) => x && String(x.name || x.Name || '').trim() && Number.isFinite(Number(x.delta ?? x.Delta)))
          .map((x: any) => ({ name: String(x.name || x.Name).trim(), delta: Number(x.delta ?? x.Delta) }))
      : undefined;
  const aff = toDeltas(raw.affectionDeltas);
  if (aff?.length) eff.affectionDeltas = aff;
  const cor = toDeltas(raw.corruptionDeltas);
  if (cor?.length) eff.corruptionDeltas = cor;
  if (Array.isArray(raw.relationshipUpdates)) {
    const ru = raw.relationshipUpdates
      .filter((x: any) => x && String(x.name || x.Name || '').trim() && String(x.label || x.Label || x.relationship || '').trim())
      .map((x: any) => ({
        name: String(x.name || x.Name).trim(),
        label: String(x.label || x.Label || x.relationship).trim(),
      }));
    if (ru.length) eff.relationshipUpdates = ru;
  }
  if (raw.moneyDelta !== undefined && Number.isFinite(Number(raw.moneyDelta))) {
    eff.moneyDelta = Math.round(Number(raw.moneyDelta));
  }
  if (raw.moneyScaleRule && typeof raw.moneyScaleRule === 'object' && Number.isFinite(Number(raw.moneyScaleRule.baseAmount))) {
    eff.moneyScaleRule = {
      baseAmount: Math.max(0, Math.round(Number(raw.moneyScaleRule.baseAmount))),
      handlerName: raw.moneyScaleRule.handlerName ? String(raw.moneyScaleRule.handlerName).trim() : undefined,
      minRatio: Number.isFinite(Number(raw.moneyScaleRule.minRatio)) ? Number(raw.moneyScaleRule.minRatio) : 0.35,
      maxRatio: Number.isFinite(Number(raw.moneyScaleRule.maxRatio)) ? Number(raw.moneyScaleRule.maxRatio) : 1.85,
      label: raw.moneyScaleRule.label ? String(raw.moneyScaleRule.label).trim() : undefined,
    };
  }
  if (raw.powerDelta !== undefined && Number.isFinite(Number(raw.powerDelta))) {
    eff.powerDelta = Math.round(Number(raw.powerDelta));
  }
  if (raw.vitalityDelta !== undefined && Number.isFinite(Number(raw.vitalityDelta))) {
    eff.vitalityDelta = Math.round(Number(raw.vitalityDelta));
  }
  if (raw.charmDelta !== undefined && Number.isFinite(Number(raw.charmDelta))) {
    eff.charmDelta = Math.round(Number(raw.charmDelta));
  }
  if (raw.intelligenceDelta !== undefined && Number.isFinite(Number(raw.intelligenceDelta))) {
    eff.intelligenceDelta = Math.round(Number(raw.intelligenceDelta));
  }
  if (raw.staminaDelta !== undefined && Number.isFinite(Number(raw.staminaDelta))) {
    eff.staminaDelta = Math.round(Number(raw.staminaDelta));
  }
  if (raw.statusDelta !== undefined && Number.isFinite(Number(raw.statusDelta))) {
    eff.statusDelta = Math.round(Number(raw.statusDelta));
  }
  const toStrArr = (a: any) =>
    Array.isArray(a) ? Array.from(new Set(a.map((x: any) => String(x || '').trim()).filter(Boolean))) : undefined;
  if (Array.isArray(raw.addItems)) {
    const cleanItems: Array<string | InventoryItem> = [];
    for (const item of raw.addItems) {
      const norm = normalizeInventoryItem(item);
      if (norm) cleanItems.push(norm);
    }
    if (cleanItems.length) eff.addItems = cleanItems;
  }
  const removeItems = toStrArr(raw.removeItems);
  if (removeItems?.length) eff.removeItems = removeItems;
  const grantFlags = toStrArr(raw.grantFlags);
  if (grantFlags?.length) eff.grantFlags = grantFlags;
  const revokeFlags = toStrArr(raw.revokeFlags);
  if (revokeFlags?.length) eff.revokeFlags = revokeFlags;
  const unlockEvents = toStrArr(raw.unlockEvents);
  if (unlockEvents?.length) eff.unlockEvents = unlockEvents;
  const abolishEvents = toStrArr(raw.abolishEvents);
  if (abolishEvents?.length) eff.abolishEvents = abolishEvents;
  if (depth < 1 && Array.isArray(raw.spawnSubEvents) && raw.spawnSubEvents.length > 0) {
    eff.spawnSubEvents = raw.spawnSubEvents
      .filter((s: any) => s && typeof s === 'object' && String(s.title || '').trim())
      .slice(0, 4)
      .map((s: any, idx: number) => ({
        ...s,
        id: s.id ? String(s.id).trim() : `evt_sub_${Date.now().toString(36).slice(-4)}_${idx + 1}`,
        scale: s.scale || 'small',
      }));
  }

  return Object.keys(eff).length > 0 ? eff : undefined;
}

function normalizeOutcomesObject(raw: any, depth: number = 0): WorldEventOutcomes | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const out: WorldEventOutcomes = {};
  const s = normalizeOutcomeEffect(raw.onSuccess, depth);
  if (s) out.onSuccess = s;
  const p = normalizeOutcomeEffect(raw.onPartial, depth);
  if (p) out.onPartial = p;
  const f = normalizeOutcomeEffect(raw.onFailure, depth);
  if (f) out.onFailure = f;
  const t = normalizeOutcomeEffect(raw.onTimeout, depth);
  if (t) out.onTimeout = t;
  return Object.keys(out).length > 0 ? out : undefined;
}

function normalizeConditionsObject(raw: any): WorldEventConditions {
  const c = raw && typeof raw === 'object' ? raw : {};
  const toStrList = (arr: any) =>
    Array.isArray(arr)
      ? Array.from(new Set(arr.map((x: any) => String(x || '').trim()).filter(Boolean)))
      : undefined;
  const toThresholdList = (arr: any) =>
    Array.isArray(arr)
      ? arr
          .filter((x: any) => x && String(x.name || x.Name || '').trim() && Number.isFinite(Number(x.value ?? x.Value)))
          .map((x: any) => ({
            name: String(x.name || x.Name).trim(),
            value: Math.max(0, Math.min(100, Number(x.value ?? x.Value))),
          }))
      : undefined;

  const out: WorldEventConditions = {};
  if (c.minDay !== undefined && Number.isFinite(Number(c.minDay)) && Number(c.minDay) >= 1) {
    out.minDay = Math.floor(Number(c.minDay));
  }
  if (c.maxDay !== undefined && Number.isFinite(Number(c.maxDay)) && Number(c.maxDay) >= 1) {
    out.maxDay = Math.floor(Number(c.maxDay));
    if (out.minDay !== undefined && out.maxDay < out.minDay) {
      out.maxDay = out.minDay;
    }
  }
  if (c.timePeriod && String(c.timePeriod).trim()) out.timePeriod = String(c.timePeriod).trim();
  if (c.dueTimePeriod && String(c.dueTimePeriod).trim()) out.dueTimePeriod = String(c.dueTimePeriod).trim();
  if (c.dueHour !== undefined && Number.isFinite(Number(c.dueHour))) {
    out.dueHour = Math.max(0, Math.min(23, Math.floor(Number(c.dueHour))));
  }
  if (c.dueMinute !== undefined && Number.isFinite(Number(c.dueMinute))) {
    out.dueMinute = Math.max(0, Math.min(59, Math.floor(Number(c.dueMinute))));
  }
  if (c.startHour !== undefined && Number.isFinite(Number(c.startHour))) {
    out.startHour = Math.max(0, Math.min(23, Math.floor(Number(c.startHour))));
  }
  if (c.startMinute !== undefined && Number.isFinite(Number(c.startMinute))) {
    out.startMinute = Math.max(0, Math.min(59, Math.floor(Number(c.startMinute))));
  }
  if (c.endHour !== undefined && Number.isFinite(Number(c.endHour))) {
    out.endHour = Math.max(0, Math.min(23, Math.floor(Number(c.endHour))));
  }
  if (c.endMinute !== undefined && Number.isFinite(Number(c.endMinute))) {
    out.endMinute = Math.max(0, Math.min(59, Math.floor(Number(c.endMinute))));
  }
  if (c.continuous !== undefined) out.continuous = Boolean(c.continuous);
  if (c.initiatedDay !== undefined && Number.isFinite(Number(c.initiatedDay)) && Number(c.initiatedDay) >= 1) {
    out.initiatedDay = Math.floor(Number(c.initiatedDay));
  }
  if (c.maxHoursAwake !== undefined && Number.isFinite(Number(c.maxHoursAwake)) && Number(c.maxHoursAwake) >= 1) {
    out.maxHoursAwake = Math.round(Number(c.maxHoursAwake));
  }
  if (c.weekdayOnly !== undefined) out.weekdayOnly = Boolean(c.weekdayOnly);
  if (c.requiredSchoolHours !== undefined) out.requiredSchoolHours = Boolean(c.requiredSchoolHours);

  const reqComp = toStrList(c.requiredCompletedEvents);
  if (reqComp?.length) out.requiredCompletedEvents = reqComp;
  const anyComp = toStrList(c.anyCompletedEvents);
  if (anyComp?.length) out.anyCompletedEvents = anyComp;
  const forbEv = toStrList(c.forbiddenEvents);
  if (forbEv?.length) out.forbiddenEvents = forbEv;
  const reqFlags = toStrList(c.requiredFlags);
  if (reqFlags?.length) out.requiredFlags = reqFlags;
  const forbFlags = toStrList(c.forbiddenFlags);
  if (forbFlags?.length) out.forbiddenFlags = forbFlags;
  const termFlags = toStrList(c.terminateOnFlags);
  if (termFlags?.length) out.terminateOnFlags = termFlags;
  const reqAlive = toStrList(c.requiredAlive);
  if (reqAlive?.length) out.requiredAlive = reqAlive;
  const reqDead = toStrList(c.requiredDead);
  if (reqDead?.length) out.requiredDead = reqDead;
  const minAff = toThresholdList(c.minAffection);
  if (minAff?.length) out.minAffection = minAff;
  const maxAff = toThresholdList(c.maxAffection);
  if (maxAff?.length) out.maxAffection = maxAff;
  const minCor = toThresholdList(c.minCorruption);
  if (minCor?.length) out.minCorruption = minCor;
  const reqPresent = toStrList(c.requiredPresentCharacters);
  if (reqPresent?.length) out.requiredPresentCharacters = reqPresent;
  if (
    c.minCharactersAffectionCount &&
    Number.isFinite(Number(c.minCharactersAffectionCount.count)) &&
    Number(c.minCharactersAffectionCount.count) > 0 &&
    Number.isFinite(Number(c.minCharactersAffectionCount.value))
  ) {
    out.minCharactersAffectionCount = {
      count: Math.max(1, Math.round(Number(c.minCharactersAffectionCount.count))),
      value: Math.max(0, Math.min(100, Math.round(Number(c.minCharactersAffectionCount.value)))),
    };
  }
  if (
    c.minCharactersCorruptionCount &&
    Number.isFinite(Number(c.minCharactersCorruptionCount.count)) &&
    Number(c.minCharactersCorruptionCount.count) > 0 &&
    Number.isFinite(Number(c.minCharactersCorruptionCount.value))
  ) {
    out.minCharactersCorruptionCount = {
      count: Math.max(1, Math.round(Number(c.minCharactersCorruptionCount.count))),
      value: Math.max(0, Math.min(100, Math.round(Number(c.minCharactersCorruptionCount.value)))),
    };
  }
  if (c.minProtagonistPower !== undefined && Number.isFinite(Number(c.minProtagonistPower)) && Number(c.minProtagonistPower) > 0) {
    out.minProtagonistPower = Math.round(Number(c.minProtagonistPower));
  }
  if (c.minMoney !== undefined && Number.isFinite(Number(c.minMoney)) && Number(c.minMoney) > 0) {
    out.minMoney = Math.round(Number(c.minMoney));
  }
  if (c.minCharm !== undefined && Number.isFinite(Number(c.minCharm)) && Number(c.minCharm) > 0) {
    out.minCharm = Math.min(100, Math.round(Number(c.minCharm)));
  }
  if (c.minIntelligence !== undefined && Number.isFinite(Number(c.minIntelligence)) && Number(c.minIntelligence) > 0) {
    out.minIntelligence = Math.min(100, Math.round(Number(c.minIntelligence)));
  }
  if (c.minStamina !== undefined && Number.isFinite(Number(c.minStamina)) && Number(c.minStamina) > 0) {
    out.minStamina = Math.min(100, Math.round(Number(c.minStamina)));
  }
  if (c.minStatus !== undefined && Number.isFinite(Number(c.minStatus)) && Number(c.minStatus) > 0) {
    out.minStatus = Math.min(100, Math.round(Number(c.minStatus)));
  }
  if (c.minIntelTimesStatus !== undefined && Number.isFinite(Number(c.minIntelTimesStatus)) && Number(c.minIntelTimesStatus) > 0) {
    out.minIntelTimesStatus = Math.round(Number(c.minIntelTimesStatus) * 10) / 10;
  }
  const reqItems = toStrList(c.requiredItems);
  if (reqItems?.length) out.requiredItems = reqItems;
  const reqLoc = toStrList(c.requiredLocationKeywords);
  if (reqLoc?.length) out.requiredLocationKeywords = reqLoc;
  if (c.targetLocationId && String(c.targetLocationId).trim()) {
    out.targetLocationId = String(c.targetLocationId).trim();
  }
  if (c.targetCoords && typeof c.targetCoords.x === 'number' && typeof c.targetCoords.y === 'number') {
    out.targetCoords = {
      x: Number(c.targetCoords.x),
      y: Number(c.targetCoords.y),
      z: Number(c.targetCoords.z) || 0,
    };
  }
  if (c.locationToleranceMeters !== undefined && Number.isFinite(Number(c.locationToleranceMeters)) && Number(c.locationToleranceMeters) > 0) {
    out.locationToleranceMeters = Math.round(Number(c.locationToleranceMeters));
  }

  return out;
}

export function parseExactClockFromText(
  text: string,
  refHour: number = 8
): { hour: number; minute: number; periodLabel?: string } | null {
  const clean = String(text || '').trim();
  if (!clean) return null;
  const m = clean.match(
    /(凌晨|清晨|早上|早间|上午|中午|正午|下午|午后|傍晚|黄昏|晚上|今晚|今夜|明早|明晚|夜晚|夜间|深夜|半夜)?\s*(\d{1,2}|二十[一二三]|十[一二三四五六七八九]|[一二两三四五六七八九十零])\s*[点时:：]\s*(\d{1,2}|半|整|一刻|三刻|零[一二三四五六七八九]|[一二三四五]?十[一二三四五六七八九]?)?/
  );
  if (!m) return null;
  const period = m[1] || '';
  const rawHourStr = m[2];
  const isZh = !/^\d+$/.test(rawHourStr);
  if (isZh && !period && !m[3]) return null;
  let hour = isZh ? parseChineseCount(rawHourStr) : parseInt(rawHourStr, 10);
  if (!Number.isFinite(hour) || hour < 0 || hour > 23) return null;
  let minute = 0;
  if (m[3] === '半') minute = 30;
  else if (m[3] === '一刻') minute = 15;
  else if (m[3] === '三刻') minute = 45;
  else if (m[3] === '整' || !m[3]) minute = 0;
  else if (/^\d+$/.test(m[3])) minute = Math.max(0, Math.min(59, parseInt(m[3], 10)));
  else minute = Math.max(0, Math.min(59, parseChineseCount(m[3])));

  if (/下午|午后|傍晚|黄昏/.test(period) && hour >= 1 && hour <= 11) hour += 12;
  else if (/晚上|今晚|今夜|明晚|夜晚|夜间|深夜|半夜/.test(period) && hour >= 1 && hour <= 11) hour += 12;
  else if (/中午|正午/.test(period) && hour >= 1 && hour <= 4) hour += 12;
  else if (/凌晨/.test(period) && hour === 12) hour = 0;
  else if (!period && hour >= 1 && hour <= 6 && refHour >= 7 && refHour <= 17) hour += 12;

  return { hour, minute, periodLabel: period || undefined };
}

export function formatEventClockWindow(ev: Partial<WorldEventNode>): string {
  if (ev.timeWindowText && String(ev.timeWindowText).trim()) return String(ev.timeWindowText).trim();
  const c = ev.conditions || {};
  const fmt = (h: number, m?: number) => `${String(h).padStart(2, '0')}:${String(m ?? 0).padStart(2, '0')}`;
  const dayStr = c.minDay && c.maxDay && c.minDay === c.maxDay
    ? `第${c.minDay}天`
    : c.maxDay
      ? `第${c.minDay ?? 1}~${c.maxDay}天`
      : c.minDay
        ? `第${c.minDay}天起`
        : '';
  if (c.startHour !== undefined && (c.endHour !== undefined || c.dueHour !== undefined)) {
    const endH = c.endHour ?? c.dueHour!;
    const endM = c.endHour !== undefined ? c.endMinute : c.dueMinute;
    return `${dayStr ? `${dayStr} ` : ''}${fmt(c.startHour, c.startMinute)}-${fmt(endH, endM)}`.trim();
  }
  if (c.dueHour !== undefined) {
    return `${dayStr ? `${dayStr} ` : ''}${fmt(c.dueHour, c.dueMinute)}`.trim();
  }
  if (c.dueTimePeriod) {
    return `${dayStr ? `${dayStr} ` : ''}${c.dueTimePeriod}`.trim();
  }
  return dayStr || '';
}

export function classifyAndEnrichEvent(
  rawEv: Partial<WorldEventNode> & Record<string, any>,
  rosterNames: string[] = []
): WorldEventNode {
  const category = normalizeEventCategory(rawEv.category);
  const title = String(rawEv.title || '').trim();
  const summary = String(rawEv.summary || '').trim();
  const archetype = normalizeEventArchetype(rawEv.eventArchetype, title, summary, category);
  const cond = normalizeConditionsObject(rawEv.conditions);
  const involved = Array.isArray(rawEv.involvedCharacters)
    ? Array.from(new Set<string>(rawEv.involvedCharacters.map((x: any) => String(x || '').trim()).filter(Boolean)))
    : undefined;
  const attendees = Array.isArray(rawEv.attendees)
    ? Array.from(new Set<string>(rawEv.attendees.map((x: any) => String(x || '').trim()).filter(Boolean)))
    : involved;

  let handlerName = rawEv.handlerName ? String(rawEv.handlerName).trim() : undefined;
  if (!handlerName && archetype === 'delayed_operation') {
    const m = `${title} ${summary}`.match(/(?:由|交由|委托|让|派)([^\s，。、“”"':：]{2,6})(?:负责|去办|筹集|调集|办理|操办|接洽)/);
    if (m?.[1]) handlerName = m[1].trim();
    else if (involved && involved.length > 0) handlerName = involved[0];
  }

  let outcomes = normalizeOutcomesObject(rawEv.outcomes);

  const fullText = `${title} ${summary} ${rawEv.timeWindowText || ''}`;
  const isScheduledSocial = archetype === 'appointment' || /邀约|邀请|晚宴|宴会|约会|赴约|打球|网球|球场|见面|做客|饭局|聚会|画室|写生|喝茶|喝咖啡/.test(fullText);

  if (isScheduledSocial) {
    if (cond.dueHour === undefined) {
      const parsedClock = parseExactClockFromText(fullText, 10);
      if (parsedClock) {
        cond.dueHour = parsedClock.hour;
        cond.dueMinute = parsedClock.minute;
      } else if (cond.dueTimePeriod === undefined) {
        if (/今晚|今夜|晚上|夜里|晚宴/.test(fullText)) { cond.dueHour = 21; cond.dueMinute = 30; }
        else if (/傍晚|黄昏/.test(fullText)) { cond.dueHour = 19; cond.dueMinute = 0; }
        else if (/下午/.test(fullText)) { cond.dueHour = 17; cond.dueMinute = 30; }
        else if (/中午|午间|午饭/.test(fullText)) { cond.dueHour = 13; cond.dueMinute = 0; }
        else if (/明早|上午|早上/.test(fullText)) { cond.dueHour = 11; cond.dueMinute = 0; }
      }
    } else if (cond.dueMinute === undefined) {
      cond.dueMinute = 0;
    }

    const targetChars = (attendees || involved || []).filter(n => !rosterNames[0] || normEntityKey(n) !== normEntityKey(rosterNames[0]));
    if (!outcomes?.onSuccess && targetChars.length > 0) {
      outcomes = {
        ...(outcomes || {}),
        onSuccess: {
          summary: `准时赴约并与${targetChars.slice(0, 2).join('、')}相处融洽，彼此好感明显增进`,
          affectionDeltas: targetChars.slice(0, 2).map(name => ({ name, delta: 4 })),
        },
      };
    }
    if (!outcomes?.onTimeout) {
      outcomes = {
        ...(outcomes || {}),
        onTimeout: {
          summary: '失约超时：未能在约定时限内到场，对方失望离开且好感度受损、关联线索或机会中断',
          affectionDeltas: targetChars.slice(0, 2).map(name => ({ name, delta: -6 })),
          revokeFlags: cond.requiredFlags?.filter(f => /promise|appoint|约|date|meet/i.test(f)),
        },
      };
    }
  }

  if (archetype === 'delayed_operation') {
    const moneyM = fullText.match(/(\d+(?:\.\d+)?)\s*(万|千万|亿|元|两|灵石|金币)?/);
    if (!outcomes?.onSuccess?.moneyScaleRule && /(?:调集|筹集|筹款|拨款|资金|款项|资金链|回笼|营收|分红)/.test(fullText)) {
      let baseAmt = 50000;
      if (moneyM) {
        const num = parseFloat(moneyM[1]);
        const unit = moneyM[2] || '';
        const mult = unit === '亿' ? 100000000 : unit === '千万' ? 10000000 : unit === '万' ? 10000 : 1;
        if (Number.isFinite(num) && num > 0) baseAmt = Math.round(num * mult);
      }
      outcomes = {
        ...(outcomes || {}),
        onSuccess: {
          ...(outcomes?.onSuccess || {}),
          summary: outcomes?.onSuccess?.summary || '阶段筹备到期结算，依据经办人能力与组织财力规模核定最终资金到位额',
          moneyScaleRule: {
            baseAmount: baseAmt,
            handlerName: handlerName || involved?.[0],
            minRatio: 0.35,
            maxRatio: 1.85,
            label: title,
          },
        },
      };
    }
  }

  // Detect continuous ongoing event (e.g. R&D, long-term romance arc, class, rest)
  if (cond.continuous === undefined && /研发|开发|持续|长期|恋爱|相处|筹备|修行|闭关|上课|学期/.test(fullText)) {
    if (archetype === 'delayed_operation' || category === 'character_arc' || category === 'daily_milestone') {
      cond.continuous = true;
    }
  }

  const location = rawEv.location
    ? String(rawEv.location).trim()
    : (cond.requiredLocationKeywords?.[0] ? String(cond.requiredLocationKeywords[0]).trim() : undefined);
  const potentialIncidents = Array.isArray(rawEv.potentialIncidents)
    ? Array.from(new Set<string>(rawEv.potentialIncidents.map((x: any) => String(x || '').trim()).filter(Boolean)))
    : undefined;
  const linkedEvents = Array.isArray(rawEv.linkedEvents)
    ? Array.from(new Set<string>(rawEv.linkedEvents.map((x: any) => String(x || '').trim()).filter(Boolean)))
    : undefined;

  const scale = normalizeEventScale(rawEv.scale, title, summary, category);
  const attachedCharRaw = rawEv.attachedCharacter ? String(rawEv.attachedCharacter).trim() : undefined;
  const attachedCharacter = attachedCharRaw || (archetype === 'character_personal_arc' ? (involved?.[0] || cond.minAffection?.[0]?.name || cond.minCorruption?.[0]?.name) : undefined);
  const hiddenUntilReady = archetype === 'appointment'
    ? false
    : rawEv.hiddenUntilReady !== undefined
      ? Boolean(rawEv.hiddenUntilReady)
      : (archetype === 'character_personal_arc' ? true : undefined);
  const triggerProbability =
    rawEv.triggerProbability !== undefined && Number.isFinite(Number(rawEv.triggerProbability))
      ? Math.max(0.05, Math.min(1, Number(rawEv.triggerProbability)))
      : (archetype === 'probabilistic_encounter' ? 0.45 : undefined);

  const normalizedChoices: WorldEventChoice[] | undefined = Array.isArray(rawEv.choices)
    ? rawEv.choices
        .filter((ch: any) => ch && String(ch.label || '').trim())
        .slice(0, 5)
        .map((ch: any, cIdx: number) => ({
          id: String(ch.id || `ch_${cIdx + 1}`).trim(),
          label: String(ch.label).trim(),
          matchKeywords: Array.isArray(ch.matchKeywords)
            ? ch.matchKeywords.map((k: any) => String(k || '').trim()).filter(Boolean)
            : undefined,
          requiredItems: Array.isArray(ch.requiredItems)
            ? ch.requiredItems.map((k: any) => String(k || '').trim()).filter(Boolean)
            : undefined,
          minCharm: Number.isFinite(Number(ch.minCharm)) ? Number(ch.minCharm) : undefined,
          minIntelligence: Number.isFinite(Number(ch.minIntelligence)) ? Number(ch.minIntelligence) : undefined,
          minMoney: Number.isFinite(Number(ch.minMoney)) ? Number(ch.minMoney) : undefined,
          outcome: normalizeOutcomeEffect(ch.outcome, 0) || {},
        }))
    : undefined;

  // Sanitize unrealistic infinite/absurd maxDay and enforce sensible finite deadlines on time-bound events
  if (cond.maxDay !== undefined) {
    if (!Number.isFinite(cond.maxDay) || cond.maxDay >= 999 || cond.maxDay <= 0) {
      delete cond.maxDay;
    }
  }
  const isTimelessEvent =
    category === 'romance_confession' ||
    category === 'corruption_submit' ||
    category === 'character_arc' ||
    category === 'romance_crisis' ||
    archetype === 'character_personal_arc' ||
    archetype === 'relationship_shift' ||
    archetype === 'clue_discovery' ||
    Boolean(rawEv.hiddenUntilReady);
  const isTimeBoundEvent =
    !isTimelessEvent &&
    (category === 'world_crisis' ||
      category === 'faction_scheme' ||
      category === 'daily_milestone' ||
      archetype === 'appointment' ||
      archetype === 'crisis_alert' ||
      archetype === 'milestone_check' ||
      archetype === 'delayed_operation' ||
      archetype === 'probabilistic_encounter');
  if (isTimeBoundEvent && cond.maxDay === undefined) {
    const baseMin = typeof cond.minDay === 'number' && cond.minDay >= 1 ? cond.minDay : 1;
    const defaultSpan =
      archetype === 'appointment'
        ? 1
        : category === 'daily_milestone' || archetype === 'milestone_check'
        ? 10
        : archetype === 'probabilistic_encounter'
        ? 25
        : category === 'faction_scheme' || archetype === 'crisis_alert'
        ? 21
        : scale === 'large'
        ? 45
        : 30;
    cond.maxDay = baseMin + defaultSpan;
  }
  if (cond.minDay !== undefined && cond.maxDay !== undefined && cond.maxDay < cond.minDay) {
    cond.maxDay = cond.minDay + (archetype === 'appointment' ? 1 : 7);
  }

  const routeTag = rawEv.routeTag ? String(rawEv.routeTag).trim() : undefined;

  const builtNode: WorldEventNode = {
    id: String(rawEv.id || '').trim() || 'evt_01',
    title,
    category,
    scale,
    routeTag,
    eventArchetype: archetype,
    parentEventId: rawEv.parentEventId ? String(rawEv.parentEventId).trim() : undefined,
    attachedCharacter,
    hiddenUntilReady,
    requiresProtagonistAction: rawEv.requiresProtagonistAction !== undefined ? Boolean(rawEv.requiresProtagonistAction) : undefined,
    triggerProbability,
    lastRolledTurnKey: rawEv.lastRolledTurnKey ? String(rawEv.lastRolledTurnKey).trim() : undefined,
    handlerName,
    summary,
    foreshadowHint: rawEv.foreshadowHint ? String(rawEv.foreshadowHint).trim() : undefined,
    location,
    locationId: rawEv.locationId ? String(rawEv.locationId).trim() : cond.targetLocationId,
    locationCoords: rawEv.locationCoords && typeof rawEv.locationCoords.x === 'number'
      ? { x: Number(rawEv.locationCoords.x), y: Number(rawEv.locationCoords.y), z: Number(rawEv.locationCoords.z) || 0 }
      : cond.targetCoords,
    timeWindowText: rawEv.timeWindowText ? String(rawEv.timeWindowText).trim() : undefined,
    attendees: attendees?.length ? attendees : undefined,
    purpose: rawEv.purpose ? String(rawEv.purpose).trim() : undefined,
    hiddenAgenda: rawEv.hiddenAgenda ? String(rawEv.hiddenAgenda).trim() : undefined,
    potentialIncidents: potentialIncidents?.length ? potentialIncidents : undefined,
    linkedEvents: linkedEvents?.length ? linkedEvents : undefined,
    choices: normalizedChoices?.length ? normalizedChoices : undefined,
    progressNote: rawEv.progressNote ? String(rawEv.progressNote).trim() : undefined,
    progressPercent:
      rawEv.progressPercent !== undefined && Number.isFinite(Number(rawEv.progressPercent))
        ? Math.max(0, Math.min(100, Math.round(Number(rawEv.progressPercent))))
        : undefined,
    lastUpdatedDay: typeof rawEv.lastUpdatedDay === 'number' ? rawEv.lastUpdatedDay : undefined,
    lastUpdatedNote: rawEv.lastUpdatedNote ? String(rawEv.lastUpdatedNote).trim() : undefined,
    status: normalizeEventStatus(rawEv.status),
    priority: Math.max(1, Math.min(100, Math.round(Number(rawEv.priority) || 50))),
    isDynamic: Boolean(rawEv.isDynamic),
    mutexGroup: rawEv.mutexGroup ? String(rawEv.mutexGroup).trim() : undefined,
    conditions: cond,
    involvedCharacters: involved?.length ? involved : attendees?.length ? attendees : (attachedCharacter ? [attachedCharacter] : undefined),
    onCompleteFlags: Array.isArray(rawEv.onCompleteFlags)
      ? Array.from(new Set(rawEv.onCompleteFlags.map((x: any) => String(x || '').trim()).filter(Boolean)))
      : undefined,
    outcomes,
    resolutionOutcome: rawEv.resolutionOutcome,
    resolutionEffectSummary: rawEv.resolutionEffectSummary ? String(rawEv.resolutionEffectSummary).trim() : undefined,
    sequenceOrder: typeof rawEv.sequenceOrder === 'number' ? rawEv.sequenceOrder : undefined,
    triggeredDay: typeof rawEv.triggeredDay === 'number' ? rawEv.triggeredDay : undefined,
    completedDay: typeof rawEv.completedDay === 'number' ? rawEv.completedDay : undefined,
    abolishReason: rawEv.abolishReason ? String(rawEv.abolishReason).trim() : undefined,
  };
  if (!builtNode.timeWindowText) {
    const computedWin = formatEventClockWindow(builtNode);
    if (computedWin) builtNode.timeWindowText = computedWin;
  }
  return builtNode;
}

/**
 * Validates and repairs causal event graph:
 * - Assigns canonical unique IDs
 * - Normalizes categories, archetypes, outcomes, conditions, and involvedCharacters against canonical roster names
 * - Preserves references to already-completed prerequisite IDs (via knownCompletedIds) while removing genuinely unknown IDs and breaking DAG cycles
 */
export function validateAndRepairEventGraph(
  rawEvents: any[],
  canonicalRosterNames: string[] = [],
  knownCompletedIds?: Iterable<string>
): WorldEventNode[] {
  if (!Array.isArray(rawEvents)) return [];

  const knownCompletedSet = new Set<string>(
    Array.from(knownCompletedIds || []).map(x => String(x || '').trim()).filter(Boolean)
  );

  const canonicalLookup = new Map<string, string>();
  for (const name of canonicalRosterNames) {
    const k = normEntityKey(name);
    if (k && !canonicalLookup.has(k)) canonicalLookup.set(k, name.trim());
  }
  const snapRosterName = (n: string): string => {
    const clean = String(n || '').trim();
    if (!clean) return '';
    return canonicalLookup.get(normEntityKey(clean)) || clean;
  };

  const nodes: WorldEventNode[] = [];
  const usedIds = new Set<string>();

  for (let i = 0; i < rawEvents.length; i++) {
    const item = rawEvents[i];
    if (!item || typeof item !== 'object') continue;
    const title = String(item.title || '').trim();
    const summary = String(item.summary || '').trim();
    if (!title || !summary) continue;

    let id = String(item.id || `evt_${String(nodes.length + 1).padStart(2, '0')}`).trim();
    if (!id || usedIds.has(id)) {
      let suffix = nodes.length + 1;
      while (usedIds.has(`evt_${String(suffix).padStart(2, '0')}`)) suffix++;
      id = `evt_${String(suffix).padStart(2, '0')}`;
    }
    usedIds.add(id);

    const enriched = classifyAndEnrichEvent({ ...item, id }, canonicalRosterNames);
    const cond = enriched.conditions;
    if (cond.requiredAlive) cond.requiredAlive = Array.from(new Set(cond.requiredAlive.map(snapRosterName).filter(Boolean)));
    if (cond.requiredDead) cond.requiredDead = Array.from(new Set(cond.requiredDead.map(snapRosterName).filter(Boolean)));
    if (cond.minAffection) cond.minAffection = cond.minAffection.map(t => ({ name: snapRosterName(t.name), value: t.value }));
    if (cond.maxAffection) cond.maxAffection = cond.maxAffection.map(t => ({ name: snapRosterName(t.name), value: t.value }));
    if (cond.minCorruption) cond.minCorruption = cond.minCorruption.map(t => ({ name: snapRosterName(t.name), value: t.value }));
    if (cond.requiredPresentCharacters) cond.requiredPresentCharacters = Array.from(new Set(cond.requiredPresentCharacters.map(snapRosterName).filter(Boolean)));
    if (enriched.involvedCharacters) {
      enriched.involvedCharacters = Array.from(new Set(enriched.involvedCharacters.map(snapRosterName).filter(Boolean)));
    }
    if (enriched.handlerName) {
      enriched.handlerName = snapRosterName(enriched.handlerName);
    }
    if (enriched.attachedCharacter) {
      enriched.attachedCharacter = snapRosterName(enriched.attachedCharacter);
    }

    nodes.push(enriched);
  }

  const validIdSet = new Set(nodes.map(n => n.id));
  const allowedDepSet = new Set([...validIdSet, ...knownCompletedSet]);
  const nodeMap = new Map(nodes.map(n => [n.id, n]));

  // Strip self-links & genuinely unknown event IDs (CRITICAL: retain knownCompletedIds!)
  for (const node of nodes) {
    if (node.conditions.requiredCompletedEvents) {
      node.conditions.requiredCompletedEvents = node.conditions.requiredCompletedEvents.filter(
        (depId) => depId !== node.id && allowedDepSet.has(depId)
      );
      if (node.conditions.requiredCompletedEvents.length === 0) delete node.conditions.requiredCompletedEvents;
    }
    if (node.conditions.anyCompletedEvents) {
      node.conditions.anyCompletedEvents = node.conditions.anyCompletedEvents.filter(
        (depId) => depId !== node.id && allowedDepSet.has(depId)
      );
      if (node.conditions.anyCompletedEvents.length === 0) delete node.conditions.anyCompletedEvents;
    }
    if (node.conditions.forbiddenEvents) {
      node.conditions.forbiddenEvents = node.conditions.forbiddenEvents.filter(
        (fid) => fid !== node.id && allowedDepSet.has(fid)
      );
      if (node.conditions.forbiddenEvents.length === 0) delete node.conditions.forbiddenEvents;
    }
  }

  // DFS cycle-breaker over dependency edges inside active graph
  const visitState = new Map<string, 0 | 1 | 2>();
  const breakCycles = (id: string) => {
    const st = visitState.get(id) ?? 0;
    if (st === 2) return;
    visitState.set(id, 1);
    const node = nodeMap.get(id);
    if (node) {
      if (node.conditions.requiredCompletedEvents) {
        const keptReq: string[] = [];
        for (const depId of node.conditions.requiredCompletedEvents) {
          if (validIdSet.has(depId)) {
            if (visitState.get(depId) === 1) continue;
            breakCycles(depId);
          }
          keptReq.push(depId);
        }
        if (keptReq.length > 0) node.conditions.requiredCompletedEvents = keptReq;
        else delete node.conditions.requiredCompletedEvents;
      }
      if (node.conditions.anyCompletedEvents) {
        const keptAny: string[] = [];
        for (const depId of node.conditions.anyCompletedEvents) {
          if (validIdSet.has(depId)) {
            if (visitState.get(depId) === 1) continue;
            breakCycles(depId);
          }
          keptAny.push(depId);
        }
        if (keptAny.length > 0) node.conditions.anyCompletedEvents = keptAny;
        else delete node.conditions.anyCompletedEvents;
      }
    }
    visitState.set(id, 2);
  };

  for (const node of nodes) {
    if ((visitState.get(node.id) ?? 0) === 0) {
      breakCycles(node.id);
    }
  }

  return nodes;
}

/**
 * Safely caps an active event pool without EVER dropping early-game template events
 * or active/foreshadowed/appointment events (replaces destructive `.slice(-90)` tail-slicing).
 */
export function pruneActiveEventPoolSafely(
  events: WorldEventNode[],
  maxCap: number = 240
): WorldEventNode[] {
  if (!Array.isArray(events) || events.length <= maxCap) return events;
  const protectedEvents: WorldEventNode[] = [];
  const trimmableDynamicLatent: WorldEventNode[] = [];
  for (const ev of events) {
    const isProtected =
      !ev.isDynamic ||
      ev.status === 'in_progress' ||
      ev.status === 'foreshadowed' ||
      ev.status === 'triggered' ||
      ev.eventArchetype === 'appointment';
    if (isProtected) {
      protectedEvents.push(ev);
    } else {
      trimmableDynamicLatent.push(ev);
    }
  }
  const remainingSlots = Math.max(0, maxCap - protectedEvents.length);
  if (trimmableDynamicLatent.length <= remainingSlots) {
    return [...protectedEvents, ...trimmableDynamicLatent];
  }
  // Keep highest-priority / newest dynamic latent filler up to remainingSlots
  const keptDynamic = trimmableDynamicLatent.slice(-remainingSlots);
  return [...protectedEvents, ...keptDynamic];
}

/**
 * Ensures every non-settled 'large' event (e.g., full-scale invasion, war, major crisis)
 * has at least 2 cascading follow-up branch sub-events chained onto it via parentEventId & requiredCompletedEvents.
 * NOTE: For rich pre-authored templates (>= 40 events), only dynamically created large events receive
 * auto-generated synthetic sub-events so handcrafted multi-arc event graphs (e.g. 120-event novels)
 * are never flooded with generic filler nodes.
 */
export function ensureLargeEventFollowups(
  nodes: WorldEventNode[],
  canonicalRosterNames: string[] = []
): WorldEventNode[] {
  if (!Array.isArray(nodes) || nodes.length === 0) return nodes;
  const isRichPreAuthoredGraph = nodes.filter((n) => !n.isDynamic).length >= 40;
  const out = nodes.map(n => ({ ...n, conditions: { ...(n.conditions || {}) } }));
  const usedIds = new Set(out.map(n => n.id));

  const nextUniqueId = (prefix: string): string => {
    let idx = 1;
    while (usedIds.has(`${prefix}_${idx}`)) idx++;
    const id = `${prefix}_${idx}`;
    usedIds.add(id);
    return id;
  };

  const addedNodes: WorldEventNode[] = [];
  const sideChars = canonicalRosterNames.slice(1).filter(Boolean);

  for (const ev of out) {
    if (ev.scale !== 'large') continue;
    if (ev.status === 'completed' || ev.status === 'abolished') continue;
    if (isRichPreAuthoredGraph && !ev.isDynamic) continue;

    const childCount = [...out, ...addedNodes].filter(
      other =>
        other.id !== ev.id &&
        (other.parentEventId === ev.id ||
          other.conditions?.requiredCompletedEvents?.includes(ev.id) ||
          ev.linkedEvents?.includes(other.id))
    ).length;

    if (childCount >= 2) continue;

    const needed = 2 - childCount;
    const isWarOrInvasion = /攻打|入侵|战争|魔界|兽潮|围城|政变|危机|总攻/.test(`${ev.title} ${ev.summary}`);
    const baseMinDay = ev.conditions?.minDay ? ev.conditions.minDay + 1 : undefined;
    const spawnedIds: string[] = [];

    const templates = isWarOrInvasion
      ? [
          {
            title: `${ev.title}·前锋分路突袭`,
            scale: 'medium' as WorldEventScale,
            category: 'world_crisis' as WorldEventCategory,
            archetype: 'crisis_alert' as WorldEventArchetype,
            summary: `继「${ev.title}」掀起大势震荡后，敌方/对手麾下精锐分路扑向前沿据点与外围防线，必须决定主力支援方向。`,
            foreshadowHint: '前线战报急传：对手主力虽未全军压境，其麾下先头部队已开始猛攻外围关键据点。',
          },
          {
            title: `${ev.title}·暗桩潜伏渗透`,
            scale: 'small' as WorldEventScale,
            category: 'faction_scheme' as WorldEventCategory,
            archetype: 'clue_discovery' as WorldEventArchetype,
            summary: `随「${ev.title}」余波蔓延，敌方暗子趁乱混入主角周边势力企图伺机破坏或窃取核心情报，亟待甄别清除。`,
            foreshadowHint: '身边近日多出几张看似普通的新面孔，往来行踪隐约与外部风声暗通款曲。',
          },
          {
            title: `${ev.title}·侧翼补给防线告警`,
            scale: 'medium' as WorldEventScale,
            category: 'faction_scheme' as WorldEventCategory,
            archetype: 'delayed_operation' as WorldEventArchetype,
            summary: `因「${ev.title}」引发战线拉长，另一处次要据点与后勤通道急需调配人手与资金维系运转。`,
            foreshadowHint: '后勤与同盟传来口信，外线物资与兵力调度已吃紧。',
          },
        ]
      : [
          {
            title: `${ev.title}·连锁余波分支一`,
            scale: 'medium' as WorldEventScale,
            category: ev.category === 'world_crisis' ? 'faction_scheme' : ev.category,
            archetype: 'crisis_alert' as WorldEventArchetype,
            summary: `由重大事件「${ev.title}」直接牵动的后续第一波连锁冲突，涉事各方在外部压力下被迫重新洗牌站队。`,
            foreshadowHint: '重大变故后的第一股余波正迅速向周边圈层扩散。',
          },
          {
            title: `${ev.title}·暗线潜伏渗透`,
            scale: 'small' as WorldEventScale,
            category: 'faction_scheme' as WorldEventCategory,
            archetype: 'clue_discovery' as WorldEventArchetype,
            summary: `大局震荡之后，别有用心之人借机安插眼线或散布流言靠近主角，暗中影响核心人物态度。`,
            foreshadowHint: '看似平静的日常角落里，有人正顺着乱局悄然接近。',
          },
        ];

    for (let i = 0; i < Math.min(templates.length, Math.max(2, needed)); i++) {
      const tpl = templates[i];
      const subId = nextUniqueId(`${ev.id}_sub`);
      spawnedIds.push(subId);
      const subNode = classifyAndEnrichEvent({
        id: subId,
        title: tpl.title,
        category: tpl.category,
        scale: tpl.scale,
        eventArchetype: tpl.archetype,
        parentEventId: ev.id,
        summary: tpl.summary,
        foreshadowHint: tpl.foreshadowHint,
        status: 'latent',
        priority: Math.max(45, (ev.priority || 70) - 8 - i * 4),
        isDynamic: ev.isDynamic,
        involvedCharacters: ev.involvedCharacters?.length ? ev.involvedCharacters : (sideChars[i] ? [sideChars[i]] : undefined),
        conditions: {
          requiredCompletedEvents: [ev.id],
          ...(baseMinDay ? { minDay: baseMinDay + i } : {}),
        },
        outcomes: {
          onSuccess: {
            summary: `妥善处置「${tpl.title}」，稳住局势并削弱后续连锁危机`,
            statusDelta: 5,
          },
          onFailure: {
            summary: `未能挡住「${tpl.title}」的冲击，防线受损且局势恶化`,
            statusDelta: -6,
          },
        },
      }, canonicalRosterNames);
      addedNodes.push(subNode);
    }

    ev.linkedEvents = Array.from(new Set([...(ev.linkedEvents || []), ...spawnedIds]));
  }

  return [...out, ...addedNodes];
}

export interface EventPreTurnEvaluation {
  activeEvents: WorldEventNode[];
  triggeredEvents: WorldEventNode[];
  /** Conditions satisfied, but requires protagonist to actively engage & play out in main dialogue (NEVER auto-completed!) */
  availableProtagonistEvents: WorldEventNode[];
  foreshadowedEvents: WorldEventNode[];
  newlyAbolishedEvents: WorldEventNode[];
  newlyCompletedEvents: WorldEventNode[];
  timedOutAppointments: WorldEventNode[];
  matchedChoiceByEventId: Record<string, WorldEventChoice>;
  settlementBriefings: string[];
}

const PROTAGONIST_ACTIVE_GOAL_REGEX =
  /(?:赢得|获得|取得|拿下|拿到|夺得|夺回|授权|告白|表白|求婚|确认关系|确立关系|成为恋人|说服|谈妥|签约|签下|签署|击败|打败|击退|揭穿|摊牌|潜入|查明|取证|递交|提交|交付|赴约|约会|攻略|推倒|臣服|立誓|认主|通过考核|通过面试|当选|接管|掌控|控股|收购|救出|解救|护住|劝说|拜师|习得|突破成功|亲自|当面|对质|谈判|表态)/;

const AUTONOMOUS_BACKGROUND_PROGRESS_REGEX =
  /(?:药物开发|药品研发|新药研发|研发进度|开发进度|项目进度|工程完工|阶段完工|资金到位|资金回笼|股息|分红|财报|审批下发|物流到达|生产完成|公司营收|公司盈利|势力扩张|暗部汇报|探子回报|进度达成|研发完成|量产|上市|临床试验|后台推进|自动结算|定期汇报)/;

const AUTONOMOUS_EXTERNAL_WORLD_REGEX =
  /(?:入侵|来袭|爆发|降临|灾难|动乱|政变|危机|袭击|围城|宣战|公告|地震|瘟疫|魔王|魔族|敌军|异变|崩坏|通缉|封锁|停电|股市崩盘|丑闻曝光|舆论爆发|发难|施压|断供|撤资|封杀|集结|通牒|兽潮|天灾|暗杀袭来|突发事件)/;

const EVENT_TOPIC_STOPWORDS = new Set([
  '事件', '任务', '剧情', '主角', '进行', '完成', '阶段', '触发', '达成', '开始', '结束',
  '推进', '发生', '世界', '日常', '重要', '关键', '特殊', '秘密', '隐藏', '分支', '主线', '支线',
  '第一', '第二', '第三', '一次', '一场', '一份', '一个', '关于', '以及', '或者', '需要', '可以',
  '已经', '正在', '之后', '之前', '目前', '当前', '目标', '行动', '计划', '机会', '决定', '选择',
]);

/**
 * Classifies whether a WorldEventNode can occur/complete autonomously when prerequisites are met
 * (e.g., company drug R&D milestone, Demon King invasion, external crisis, system daily routine)
 * OR MUST be actively engaged & played out by the protagonist in main dialogue
 * (e.g., winning lab authorization, confessing love, signing deals, confronting villains, appointments).
 */
export function classifyEventTriggerMode(ev: WorldEventNode): 'autonomous' | 'protagonist_dialogue' {
  if (ev.requiresProtagonistAction === true) return 'protagonist_dialogue';
  if (ev.requiresProtagonistAction === false) return 'autonomous';

  const arch = ev.eventArchetype;
  const cat = ev.category;
  if (arch === 'daily_routine' || arch === 'ad_hoc_arbitration' || arch === 'probabilistic_encounter') {
    return 'autonomous';
  }

  const blob = `${ev.title || ''} ${ev.summary || ''} ${ev.purpose || ''}`;
  const titleOnly = String(ev.title || '');

  // Romance / confession / submission / personal arc / appointments / clue discovery / branch conflicts ALWAYS need main dialogue!
  if (
    cat === 'romance_confession' ||
    cat === 'corruption_submit' ||
    cat === 'character_arc' ||
    cat === 'romance_crisis' ||
    arch === 'relationship_shift' ||
    arch === 'character_personal_arc' ||
    arch === 'appointment' ||
    arch === 'clue_discovery' ||
    arch === 'branch_conflict'
  ) {
    return 'protagonist_dialogue';
  }

  // Background delegated operations / company R&D progress without protagonist face-to-face requirement -> autonomous!
  if (
    arch === 'delayed_operation' ||
    (AUTONOMOUS_BACKGROUND_PROGRESS_REGEX.test(blob) && !/(?:告白|表白|约会|赴约|亲自谈判|亲自签署|当面对质|赢得.*授权)/.test(blob))
  ) {
    return 'autonomous';
  }

  // External world crisis / invasion (unless phrased as protagonist defeating/winning it) -> autonomous!
  if (
    (cat === 'world_crisis' || arch === 'crisis_alert') &&
    !/(?:赢得|击败|打败|击退|平息|化解|阻止成功|谈妥|签约|获得授权)/.test(titleOnly)
  ) {
    return 'autonomous';
  }

  // External faction move (villain launching an attack/scheme, not protagonist achieving a goal) -> autonomous!
  if (
    cat === 'faction_scheme' &&
    AUTONOMOUS_EXTERNAL_WORLD_REGEX.test(blob) &&
    !PROTAGONIST_ACTIVE_GOAL_REGEX.test(titleOnly)
  ) {
    return 'autonomous';
  }

  // Explicit protagonist goal / milestone check / achievement -> MUST play out in main dialogue!
  if (
    PROTAGONIST_ACTIVE_GOAL_REGEX.test(titleOnly) ||
    PROTAGONIST_ACTIVE_GOAL_REGEX.test(blob) ||
    arch === 'milestone_check' ||
    cat === 'daily_milestone'
  ) {
    return 'protagonist_dialogue';
  }

  // Delegated to another handler (not protagonist) with no protagonist goal verbs -> autonomous
  if (ev.handlerName && !/^(?:主角|自己|本人)$/.test(ev.handlerName.trim())) {
    return 'autonomous';
  }

  // Safe default: events involving protagonist or character interaction require dialogue rather than silent auto-completion
  return 'protagonist_dialogue';
}

function extractEventTopicTokens(ev: WorldEventNode): string[] {
  const rawPieces = [
    ev.title || '',
    ev.purpose || '',
    ev.location || '',
    ...(ev.conditions?.requiredLocationKeywords || []),
    ...(ev.conditions?.requiredItems || []).map((x) => stripTxtExtension(x)),
  ]
    .join(' ')
    .replace(/[【】\[\]（）()《》「」『』：:，,。！？!?.、·\-—_\/\\]/g, ' ');

  const tokens = new Set<string>();
  const words = rawPieces.split(/\s+/).filter(Boolean);
  for (const w of words) {
    const clean = w.trim();
    if (clean.length >= 2 && clean.length <= 12 && !EVENT_TOPIC_STOPWORDS.has(clean)) {
      tokens.add(clean);
    }
    // Extract meaningful 2-4 char CJK segments for compound Chinese titles like "赢得实验室授权" -> "实验室", "授权", "实验室授权"
    const cjkOnly = clean.replace(/[^\u4e00-\u9fa5]/g, '');
    if (cjkOnly.length >= 4) {
      // Strip leading action verbs to expose object nouns (e.g. "赢得实验室授权" -> "实验室授权")
      const strippedLead = cjkOnly.replace(/^(?:赢得|获得|取得|拿下|拿到|夺得|夺回|向|对|与|和|帮|替|给|去|在|完成|触发|开启)/, '');
      if (strippedLead.length >= 2 && !EVENT_TOPIC_STOPWORDS.has(strippedLead)) {
        tokens.add(strippedLead);
      }
      // Common high-signal domain nouns inside compound titles
      const domainMatches = cjkOnly.match(
        /(?:实验室|授权书|授权|告白|表白|求婚|晚宴|宴会|约会|网球|球场|股权|控股权|董事会|会议|合同|协议|证据|账本|秘籍|秘笈|神功|心法|剑谱|玉像|玉璧|琅嬛|福地|山洞|洞府|石室|密室|藏书阁|传承|奇遇|宝藏|遗迹|拜师|丹药|奇物|考核|面试|比赛|决斗|潜入|调查|谈判|签约|收购|研发|药物|解药|真相|秘密|信物|画室|医务室|图书馆|天台|酒吧|咖啡厅|办公室|书房|公司|家族|学院|学校|宗门|秘境|婚礼|订婚|分手|和解|道歉|救人|解救|暗杀|刺杀|毒药|黑卡|密码|门禁卡|钥匙)/g
      );
      if (domainMatches) {
        for (const dm of domainMatches) {
          if (dm.length >= 2 && !EVENT_TOPIC_STOPWORDS.has(dm)) tokens.add(dm);
        }
      }
      // Also slice non-overlapping 2-3 char tail/head meaningful segments when no domain keyword hit
      if (!domainMatches || domainMatches.length < 2) {
        const tail2 = strippedLead.slice(-2);
        const head2 = strippedLead.slice(0, 2);
        const head3 = strippedLead.slice(0, 3);
        if (tail2.length === 2 && !EVENT_TOPIC_STOPWORDS.has(tail2)) tokens.add(tail2);
        if (head2.length === 2 && !EVENT_TOPIC_STOPWORDS.has(head2)) tokens.add(head2);
        if (head3.length === 3 && !EVENT_TOPIC_STOPWORDS.has(head3)) tokens.add(head3);
      }
    }
  }
  return Array.from(tokens);
}

function getEventTargetCharacterNames(ev: WorldEventNode, state: GameState): string[] {
  const proKey = normEntityKey(state.Protagonist?.Name || '');
  const rawNames = [
    ...(ev.attachedCharacter ? [ev.attachedCharacter] : []),
    ...(ev.attendees || []),
    ...(ev.involvedCharacters || []),
    ...(ev.conditions?.minAffection || []).map((x) => x.name),
    ...(ev.conditions?.minCorruption || []).map((x) => x.name),
  ];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const n of rawNames) {
    const clean = String(n || '').trim();
    const k = normEntityKey(clean);
    if (!k || k === proKey || k === '主角' || seen.has(k)) continue;
    seen.add(k);
    out.push(clean);
  }
  return out;
}

function textMentionsAnyCharacter(text: string, names: string[], state: GameState): boolean {
  if (!text || names.length === 0) return false;
  for (const n of names) {
    if (text.includes(n)) return true;
    const ch = findFemaleInState(state, n);
    if (ch) {
      if (text.includes(ch.Name)) return true;
      for (const alias of ch.Aliases || []) {
        if (alias && alias.length >= 2 && text.includes(alias)) return true;
      }
    }
  }
  return false;
}

function isAnyCharacterCurrentlyActive(names: string[], state: GameState): boolean {
  for (const n of names) {
    const ch = findFemaleInState(state, n);
    if (ch && !isCharacterDead(ch) && /^(?:active|在线|在场)$/i.test(String(ch.Status || '').trim())) {
      return true;
    }
  }
  return false;
}

/**
 * Checks whether the player's current turn input actually engages a protagonist-dialogue event.
 * Prevents stat-ready events (e.g., Confession, Winning Lab Authorization) from hijacking unrelated turns.
 */
export function isProtagonistEventEngagedByInput(
  ev: WorldEventNode,
  userInput: string,
  recentContextText: string,
  state: GameState
): boolean {
  const input = String(userInput || '').trim();
  if (!input) return false;

  // 1. Explicit branch choice match always engages
  if (ev.choices?.length && matchEventChoice(ev, input)) return true;

  const targetChars = getEventTargetCharacterNames(ev, state);
  const inputMentionsChar = textMentionsAnyCharacter(input, targetChars, state);
  const recentTail = String(recentContextText || '').slice(-500);
  const charOnScene =
    targetChars.length === 0 ||
    inputMentionsChar ||
    isAnyCharacterCurrentlyActive(targetChars, state) ||
    textMentionsAnyCharacter(recentTail, targetChars, state);

  const titleAndSummary = `${ev.title || ''} ${ev.summary || ''}`;

  // 2. Romance confession / relationship confirmation requires explicit confession/romance intent in userInput!
  const isConfessionEvent =
    ev.category === 'romance_confession' ||
    /(?:告白|表白|求婚|确认关系|确立关系|成为恋人|正式交往)/.test(titleAndSummary);
  if (isConfessionEvent) {
    const hasConfessionIntent =
      /(?:告白|表白|喜欢你|我喜欢|爱你|在一起|做我女朋友|做我男朋友|成为恋人|交往|求婚|定情|确认关系|确立关系|心意|牵起.*手|拥抱|吻|亲吻)/.test(input);
    return hasConfessionIntent && charOnScene;
  }

  // 3. Corruption / submission breakthrough requires explicit dominance/submission intent in userInput!
  const isSubmissionEvent =
    ev.category === 'corruption_submit' ||
    /(?:臣服|认主|立誓效忠|彻底屈服|调教突破)/.test(titleAndSummary);
  if (isSubmissionEvent) {
    const hasSubIntent =
      /(?:臣服|认主|主人|调教|惩罚|顺从|命令|跪下|立誓|服从|屈服|支配|契约)/.test(input);
    return hasSubIntent && charOnScene;
  }

  // 4. Appointments engage when player arrives at/mentions the venue or meets the scheduled person
  if (ev.eventArchetype === 'appointment') {
    const locStr = String(state.Location || '');
    const atVenue = Boolean(
      (ev.location && locStr && (locStr.includes(ev.location) || ev.location.includes(locStr))) ||
      ev.conditions?.requiredLocationKeywords?.some((kw) => kw && locStr.includes(kw))
    );
    const mentionsAppt = /(?:赴约|约会|见面|去见|去找|准时到|过去找|晚宴|约定)/.test(input);
    if ((atVenue && (inputMentionsChar || mentionsAppt || isAnyCharacterCurrentlyActive(targetChars, state))) || (inputMentionsChar && mentionsAppt)) {
      return true;
    }
    if (ev.location && input.includes(ev.location)) return true;
  }

  // 5. General protagonist goal/milestone/clue/conflict: check topic token or required item engagement in userInput
  const tokens = extractEventTopicTokens(ev);
  const inputNorm = input.toLowerCase();
  let matchedTokenCount = 0;
  let strongTokenHit = false;
  for (const tok of tokens) {
    if (inputNorm.includes(tok.toLowerCase())) {
      matchedTokenCount++;
      if (tok.length >= 3) strongTokenHit = true;
    }
  }
  const mentionsRequiredItem = Boolean(
    ev.conditions?.requiredItems?.some((ri) => {
      const cleanRi = stripTxtExtension(ri);
      return cleanRi.length >= 2 && input.includes(cleanRi);
    })
  );

  if (strongTokenHit || matchedTokenCount >= 2 || (matchedTokenCount >= 1 && (inputMentionsChar || mentionsRequiredItem))) {
    return true;
  }
  // Static site exploration: if protagonist is physically at the event's site and actively exploring/searching/learning
  if (
    isStaticSiteOpportunityEvent(ev) &&
    isLocationEquivalentMatch(ev, String(state.Location || ''), input, state) &&
    /(?:探索|寻找|查找|搜寻|进入|走进|查看|调查|探寻|叩拜|磕头|参悟|学习|修炼|打开|推开|破开|机关|秘籍|玉像|玉璧|石室|洞府|洞口|秘境|藏书)/.test(input)
  ) {
    return true;
  }
  // If already actively in_progress in the immediately ongoing scene and user continues interacting with the character/topic
  if (
    ev.status === 'in_progress' &&
    tokens.some((tok) => recentTail.includes(tok)) &&
    (matchedTokenCount >= 1 || inputMentionsChar || mentionsRequiredItem)
  ) {
    return true;
  }
  return false;
}

/**
 * Post-narrative verification gate run in finalize():
 * Verifies that a protagonist-dialogue event ACTUALLY happened in the main dialogue (userInput + narrative)
 * before allowing it to transition into Completed_Events.
 */
export function verifyProtagonistEventHappenedInDialogue(
  ev: WorldEventNode,
  userInput: string,
  narrative: string,
  state: GameState
): { verified: boolean; reason?: string } {
  if (classifyEventTriggerMode(ev) === 'autonomous') {
    return { verified: true };
  }

  const combined = `${String(userInput || '')}\n${String(narrative || '')}`;
  const cleanNarrative = String(narrative || '');
  if (!cleanNarrative.trim()) {
    return { verified: false, reason: '缺少主界面正文实证，无法确认事件已发生' };
  }

  const targetChars = getEventTargetCharacterNames(ev, state);
  const titleAndSummary = `${ev.title || ''} ${ev.summary || ''}`;

  // 1. Romance confession / relationship confirmation proof
  const isConfessionEvent =
    ev.category === 'romance_confession' ||
    /(?:告白|表白|求婚|确认关系|确立关系|成为恋人|正式交往)/.test(titleAndSummary);
  if (isConfessionEvent) {
    if (targetChars.length > 0 && !textMentionsAnyCharacter(combined, targetChars, state)) {
      return { verified: false, reason: `正文中未出现告白对象（${targetChars.join('、')}）的正面互动` };
    }
    const hasConfessionProof =
      /(?:告白|表白|喜欢你|我喜欢你|我爱你|在一起吧|做我女朋友|做我男朋友|成为恋人|正式交往|确立.*关系|确认.*关系|求婚|定情|答应了你|点头答应|轻声说.*好|我也喜欢你|愿意和你在一起)/.test(
        combined
      );
    if (!hasConfessionProof) {
      return { verified: false, reason: '主对话未明确演出告白或确认关系剧情，不可因好感达标自动完成' };
    }
    const rejectedOnly =
      /(?:拒绝了你的告白|婉拒了|现在还不是时候|再给我一点时间|暂时先当朋友)/.test(cleanNarrative) &&
      !/(?:答应了|同意在一起|我也喜欢你|成为恋人|正式交往)/.test(cleanNarrative);
    if (rejectedOnly) {
      return { verified: false, reason: '告白剧情尚未达成确认结果' };
    }
    return { verified: true };
  }

  // 2. Corruption / submission proof
  const isSubmissionEvent =
    ev.category === 'corruption_submit' ||
    /(?:臣服|认主|立誓效忠|彻底屈服)/.test(titleAndSummary);
  if (isSubmissionEvent) {
    if (targetChars.length > 0 && !textMentionsAnyCharacter(combined, targetChars, state)) {
      return { verified: false, reason: `正文中未出现目标角色（${targetChars.join('、')}）` };
    }
    const hasSubProof = /(?:臣服|认主|叫.*主人|听从.*一切|完全顺从|彻底屈服|立誓|效忠|任由.*摆布)/.test(combined);
    if (!hasSubProof) {
      return { verified: false, reason: '主对话未实际演出臣服突破剧情，不可自动完成' };
    }
    return { verified: true };
  }

  // 3. Appointment proof: attendee or venue must actually appear in narrative
  if (ev.eventArchetype === 'appointment') {
    const charPresent = targetChars.length === 0 || textMentionsAnyCharacter(cleanNarrative, targetChars, state);
    const venuePresent = Boolean(ev.location && cleanNarrative.includes(ev.location));
    const tokens = extractEventTopicTokens(ev);
    const topicHit = tokens.some((t) => cleanNarrative.includes(t));
    if (!charPresent && !venuePresent && !topicHit) {
      return { verified: false, reason: '主对话正文未体现实际赴约碰面过程' };
    }
    return { verified: true };
  }

  // 4. General protagonist goal/milestone proof (e.g. "赢得实验室授权", "签署合作协议", "揭穿阴谋")
  const tokens = extractEventTopicTokens(ev);
  const matchedTokens = tokens.filter((t) => combined.toLowerCase().includes(t.toLowerCase()));
  const hasStrongMatch = matchedTokens.some((t) => t.length >= 3);
  const hasActionResolutionCue =
    /(?:授权|批准|同意|通过|签字|签署|盖章|递给|交出|交给|拿到|拿下|赢得|获得|取得|达成|谈妥|说服|击败|打败|揭穿|承认|曝光|真相大白|成功|权限|许可|到手|生效|归属|掌控|接管|解救|救出|参悟|习得|领悟|修习|修炼|拜师|磕头|叩拜|跪拜|发现|开启|打开|推开|找到|寻得|破开|触发|机关|秘籍|秘笈|玉像|玉璧|石室|结识|相识|同行|带路)/.test(
      cleanNarrative
    );
  const charHit = targetChars.length > 0 && textMentionsAnyCharacter(cleanNarrative, targetChars, state);

  // If title clearly asserts an achievement/authorization/deal, require topic presence AND (resolution cue or multiple tokens)
  const isGoalAchievement = PROTAGONIST_ACTIVE_GOAL_REGEX.test(ev.title || '');
  if (isGoalAchievement) {
    if (matchedTokens.length === 0) {
      return { verified: false, reason: `主对话未提及事件「${ev.title}」的核心内容，不可自动完成` };
    }
    if (matchedTokens.length >= 2 || (hasStrongMatch && hasActionResolutionCue) || (matchedTokens.length >= 1 && hasActionResolutionCue && (targetChars.length === 0 || charHit))) {
      return { verified: true };
    }
    return { verified: false, reason: `主对话仅泛泛提及，未正面演出「${ev.title}」的实质达成过程` };
  }

  // Non-achievement dialogue event (e.g., clue discovery, character arc)
  if (matchedTokens.length >= 1 || (targetChars.length > 0 && charHit && cleanNarrative.length >= 120)) {
    return { verified: true };
  }
  return { verified: false, reason: `主对话中未实际发生事件「${ev.title}」` };
}

function isEntityDeadInState(state: GameState, targetName: string): boolean {
  const targetKeys = getEntityKeySet(targetName);
  if (targetKeys.size === 0) return false;
  const checkMatch = (c: { Name?: string; Aliases?: string[] }) => {
    for (const k of getEntityKeySet(c)) {
      if (targetKeys.has(k)) return true;
    }
    return false;
  };
  const female = (state.Characters || []).find(checkMatch);
  if (female) return isCharacterDead(female);
  const sec = (state.SecondaryCharacters || []).find(checkMatch);
  if (sec) return isCharacterDead(sec);
  return (state.Dead_Log || []).some(d => checkMatch({ Name: d.Name }));
}

function findFemaleInState(state: GameState, targetName: string): Character | undefined {
  const idx = resolveEntityIndex(state.Characters || [], targetName);
  return idx >= 0 ? state.Characters[idx] : undefined;
}

function isFlagTruthy(flags: Record<string, any> | undefined, flagName: string): boolean {
  if (!flags) return false;
  const val = flags[flagName];
  if (val === undefined || val === null || val === false || val === 0 || val === '' || val === 'false') {
    return false;
  }
  return true;
}

function hasHarmonyBypassForMutex(
  event: WorldEventNode,
  flags: Record<string, any> | undefined
): boolean {
  if (!event.mutexGroup || !flags) return false;
  if (isFlagTruthy(flags, `Harmony_${event.mutexGroup}`) || isFlagTruthy(flags, `Reconcile_${event.mutexGroup}`)) {
    return true;
  }
  const reqFlags = event.conditions?.requiredFlags || [];
  const harmonyReq = reqFlags.filter(f => /(?:harmony|reconcile|both|harem|和解|调和|共处)/i.test(f));
  if (harmonyReq.length > 0 && harmonyReq.every(f => isFlagTruthy(flags, f))) {
    return true;
  }
  return false;
}

export function computeDelayedOperationYield(
  state: GameState,
  event: WorldEventNode,
  rule: WorldEventMoneyScaleRule
): { amount: number; ratio: number; handlerLabel: string; scaleNote: string } {
  const targetHandler = (rule.handlerName || event.handlerName || event.involvedCharacters?.[0] || '').trim();
  const pro = state.Protagonist;
  let handlerFactor = 1.0;
  let handlerLabel = targetHandler || (pro?.Name || '负责人');

  const scoreEntityCapability = (entity: any, fallbackText: string = ''): number => {
    if (!entity) return 1.0;
    const intel = Number(entity.Intelligence ?? 0);
    const wis = Number(entity.Wisdom ?? 0);
    const power = Number(entity.PowerSystem?.Value ?? 0);
    const cp = Number(entity.PowerSystem?.CombatPower ?? 0);
    const rank = String(entity.PowerSystem?.Rank || '').toUpperCase();
    const text = `${entity.Identity || ''} ${entity.Bio || ''} ${fallbackText}`;

    let score = 0.92;
    if (intel > 0 || wis > 0) {
      const avgStat = (intel || wis) * 0.5 + (wis || intel) * 0.5;
      score = 0.65 + (Math.min(100, Math.max(10, avgStat)) / 100) * 0.72;
    } else if (power > 0 || cp > 0) {
      const norm = Math.max(power / 100, Math.min(1.5, cp / 400));
      score = 0.72 + Math.min(0.68, norm * 0.55);
    }
    if (/^(SS|SSS|S)/.test(rank) || /总裁|董事长|财务总监|合伙人|宗主|长老|首席|王牌|精锐/.test(text)) {
      score += 0.16;
    } else if (/新手|实习|杂役|外门|普通|垫底/.test(text)) {
      score -= 0.14;
    }
    return Math.max(0.55, Math.min(1.48, score));
  };

  if (targetHandler && pro && resolveEntityIndex([{ Name: pro.Name, Aliases: pro.Aliases }], targetHandler) >= 0) {
    handlerFactor = scoreEntityCapability(pro, pro.Bio || '');
    handlerLabel = pro.Name;
  } else if (targetHandler) {
    const fIdx = resolveEntityIndex(state.Characters || [], targetHandler);
    if (fIdx >= 0) {
      const f = state.Characters[fIdx];
      handlerFactor = scoreEntityCapability(f, f.Bio || '');
      handlerLabel = f.Name;
    } else {
      const sIdx = resolveEntityIndex(state.SecondaryCharacters || [], targetHandler);
      if (sIdx >= 0) {
        const s = state.SecondaryCharacters[sIdx];
        handlerFactor = scoreEntityCapability(s, `${s.Bio || ''} ${s.Identity || ''}`);
        handlerLabel = s.Name;
      }
    }
  } else if (pro) {
    handlerFactor = scoreEntityCapability(pro, pro.Bio || '');
  }

  const currentMoney = Math.max(0, Number(state.Money ?? pro?.Money ?? 0));
  const flags = state.Plot_Flags || {};
  const explicitScaleVal = Number(
    flags.Company_Scale ?? flags.Org_Scale ?? flags.Faction_Scale ?? flags.Org_Fund_Factor
  );
  let orgScaleFactor = 1.0;
  let scaleNote = '常规资金盘子';

  if (Number.isFinite(explicitScaleVal) && explicitScaleVal > 0) {
    orgScaleFactor = explicitScaleVal <= 5
      ? Math.max(0.55, Math.min(1.45, explicitScaleVal))
      : Math.max(0.55, Math.min(1.45, 0.65 + (explicitScaleVal / 100) * 0.8));
    scaleNote = `组织规模系数 ${orgScaleFactor.toFixed(2)}`;
  } else {
    const flagBlob = Object.entries(flags).filter(([, v]) => Boolean(v)).map(([k, v]) => `${k}:${v}`).join(' ');
    const loreText = `${state.World_Lore || ''} ${pro?.Identity || ''} ${pro?.Bio || ''} ${flagBlob}`;
    if (/千亿|跨国集团|顶流财团|皇室国库|一线豪门|宗门底蕴雄厚/.test(loreText) || currentMoney >= 5000000) {
      orgScaleFactor = 1.32;
      scaleNote = '高规模组织财力/充裕流动资金';
    } else if (/中型企业|家族公司|上市子公司|地区商会|二流宗门/.test(loreText) || currentMoney >= 300000) {
      orgScaleFactor = 1.06;
      scaleNote = '中等企业/组织财力';
    } else if (/初创|小作坊|资金紧张|濒临破产|负债|草台班子|拮据/.test(loreText) || currentMoney < 10000) {
      orgScaleFactor = 0.68;
      scaleNote = '初创/偏紧资金盘子';
    }
  }

  const minRatio = Math.max(0.1, Number(rule.minRatio ?? 0.35));
  const maxRatio = Math.max(minRatio, Number(rule.maxRatio ?? 1.85));
  const rawRatio = handlerFactor * orgScaleFactor;
  const ratio = Math.max(minRatio, Math.min(maxRatio, Math.round(rawRatio * 100) / 100));
  const amount = Math.max(0, Math.round(rule.baseAmount * ratio));
  return { amount, ratio, handlerLabel, scaleNote };
}

export function matchEventChoice(
  event: WorldEventNode,
  userInput: string = '',
  explicitChoiceId?: string
): WorldEventChoice | undefined {
  const choices = event.choices;
  if (!Array.isArray(choices) || choices.length === 0) return undefined;
  if (explicitChoiceId) {
    const byId = choices.find(c => c.id === explicitChoiceId);
    if (byId) return byId;
  }
  const clean = String(userInput || '').trim();
  if (!clean) return undefined;
  let bestChoice: WorldEventChoice | undefined;
  let bestScore = 0;
  for (const ch of choices) {
    let score = 0;
    const kws = ch.matchKeywords && ch.matchKeywords.length > 0 ? ch.matchKeywords : [ch.label];
    for (const kw of kws) {
      if (kw && clean.includes(kw)) score += Math.max(2, kw.length);
    }
    if (clean.includes(ch.label)) score += ch.label.length * 2;
    if (score > bestScore) {
      bestScore = score;
      bestChoice = ch;
    }
  }
  return bestScore > 0 ? bestChoice : undefined;
}

export function applyEventOutcomeEffects(
  state: GameState,
  event: WorldEventNode,
  outcome: WorldEventResolutionOutcome,
  currentDay: number,
  explicitChoice?: WorldEventChoice
): {
  summary: string;
  cascadeAbolishIds: string[];
  unlockEventIds: string[];
  moneyDeltaApplied: number;
  charmDeltaApplied: number;
  intelligenceDeltaApplied: number;
  staminaDeltaApplied: number;
  statusDeltaApplied: number;
  spawnedSubEvents: WorldEventNode[];
} {
  let effect: WorldEventOutcomeEffect | undefined = explicitChoice?.outcome || explicitChoice?.outcomeEffect;
  if (!effect) {
    if (outcome === 'timeout') effect = event.outcomes?.onTimeout;
    else if (outcome === 'failure' || outcome === 'abolished') effect = event.outcomes?.onFailure;
    else if (outcome === 'partial') effect = event.outcomes?.onPartial || event.outcomes?.onSuccess;
    else effect = event.outcomes?.onSuccess;
  }

  // Fallback appointment timeout penalty even if template omitted explicit outcomes
  if (outcome === 'timeout' && !effect && event.eventArchetype === 'appointment') {
    const proName = state.Protagonist?.Name || '';
    const targets = (event.involvedCharacters || []).filter(n => !proName || normEntityKey(n) !== normEntityKey(proName));
    effect = {
      summary: '未能在期限内赴约，对方久等后失望离去',
      affectionDeltas: targets.slice(0, 2).map(name => ({ name, delta: -6 })),
      statusDelta: -5,
    };
  }

  if (!effect) {
    return {
      summary: outcome === 'timeout' ? '已超时作废' : outcome === 'failure' ? '事件处理失利' : '事件正常结算',
      cascadeAbolishIds: [],
      unlockEventIds: [],
      moneyDeltaApplied: 0,
      charmDeltaApplied: 0,
      intelligenceDeltaApplied: 0,
      staminaDeltaApplied: 0,
      statusDeltaApplied: 0,
      spawnedSubEvents: [],
    };
  }

  const notes: string[] = [];
  if (explicitChoice?.label) notes.push(`分支抉择【${explicitChoice.label}】`);
  if (effect.summary) notes.push(effect.summary);

  // Check if player arrived slightly late AFTER receiving her reminder SMS within grace window:
  // reduce late penalty substantially (-1.5 instead of full -6 timeout penalty!)
  const graceKey = `Appointment_Reminder_Grace_${event.id}`;
  const graceInfo = state.Plot_Flags?.[graceKey];
  if (
    graceInfo &&
    (outcome === 'success' || outcome === 'partial') &&
    event.eventArchetype === 'appointment'
  ) {
    const nowTotalMin = (currentDay - 1) * 1440 + Number(state.Hour ?? 12) * 60 + Number(state.Minute ?? 0);
    const evDay = event.conditions?.minDay ?? event.conditions?.maxDay ?? currentDay;
    const dueH = event.conditions?.dueHour ?? event.conditions?.startHour;
    const dueM = event.conditions?.dueMinute ?? event.conditions?.startMinute ?? 0;
    const dueTotal = dueH !== undefined ? (evDay - 1) * 1440 + dueH * 60 + dueM : 0;
    if (dueH !== undefined && nowTotalMin > dueTotal && nowTotalMin <= Number(graceInfo.graceUntilMin || 0)) {
      const senderIdx = graceInfo.senderName ? resolveEntityIndex(state.Characters || [], graceInfo.senderName) : -1;
      if (senderIdx >= 0 && !isCharacterDead(state.Characters[senderIdx])) {
        const prevVal = Number(state.Characters[senderIdx].Affection ?? 0);
        state.Characters[senderIdx].Affection = Math.max(0, Math.min(100, Math.round((prevVal - 1.5) * 10) / 10));
      }
      notes.push(`接到提醒短信后及时赶往赴约，虽微迟但大幅减轻了好感损失（仅-1.5，避免爽约重罚）`);
      if (state.Plot_Flags) delete state.Plot_Flags[graceKey];
    }
  }

  if (Array.isArray(effect.affectionDeltas)) {
    for (const d of effect.affectionDeltas) {
      const idx = resolveEntityIndex(state.Characters || [], d.name);
      if (idx >= 0 && !isCharacterDead(state.Characters[idx])) {
        const prevVal = Number(state.Characters[idx].Affection ?? 0);
        const nextVal = Math.max(0, Math.min(100, Math.round((prevVal + d.delta) * 10) / 10));
        state.Characters[idx].Affection = nextVal;
        notes.push(`${state.Characters[idx].Name}好感${d.delta >= 0 ? '+' : ''}${d.delta}`);
      }
    }
  }

  if (Array.isArray(effect.corruptionDeltas)) {
    for (const d of effect.corruptionDeltas) {
      const idx = resolveEntityIndex(state.Characters || [], d.name);
      if (idx >= 0 && !isCharacterDead(state.Characters[idx])) {
        const prevVal = Number(state.Characters[idx].Corruption ?? 0);
        const nextVal = Math.max(0, Math.min(100, Math.round((prevVal + d.delta) * 10) / 10));
        state.Characters[idx].Corruption = nextVal;
        notes.push(`${state.Characters[idx].Name}调教${d.delta >= 0 ? '+' : ''}${d.delta}`);
      }
    }
  }

  if (Array.isArray(effect.relationshipUpdates)) {
    for (const ru of effect.relationshipUpdates) {
      const idx = resolveEntityIndex(state.Characters || [], ru.name);
      const relLabel = ru.relationship || ru.label;
      if (idx >= 0 && !isCharacterDead(state.Characters[idx]) && relLabel) {
        state.Characters[idx].Relationship = relLabel;
        notes.push(`${state.Characters[idx].Name}关系→「${relLabel}」`);
      }
    }
  }

  let moneyDeltaApplied = 0;
  if (effect.moneyScaleRule && outcome === 'success') {
    const yieldRes = computeDelayedOperationYield(state, event, effect.moneyScaleRule);
    moneyDeltaApplied = yieldRes.amount;
    const prevMoney = Number(state.Money ?? state.Protagonist?.Money ?? 0);
    const nextMoney = Math.max(0, prevMoney + moneyDeltaApplied);
    state.Money = nextMoney;
    if (state.Protagonist) state.Protagonist.Money = nextMoney;
    notes.push(`由${yieldRes.handlerLabel}经办（${yieldRes.scaleNote}，系数×${yieldRes.ratio}）实际调集资金 +¥${moneyDeltaApplied.toLocaleString()}`);
  } else if (effect.moneyDelta && Number.isFinite(effect.moneyDelta)) {
    moneyDeltaApplied = Math.round(effect.moneyDelta);
    const prevMoney = Number(state.Money ?? state.Protagonist?.Money ?? 0);
    const nextMoney = Math.max(0, prevMoney + moneyDeltaApplied);
    state.Money = nextMoney;
    if (state.Protagonist) state.Protagonist.Money = nextMoney;
    notes.push(`资金${moneyDeltaApplied >= 0 ? '+' : ''}¥${moneyDeltaApplied}`);
  }

  if (effect.powerDelta && state.Protagonist?.PowerSystem) {
    const loreBlob = `${state.World_Lore || ''} ${state.Plot_Outline || ''} ${state.Template_Name || ''}`;
    const pProfile = inferWorldPowerSystemProfile(loreBlob, undefined, state.Protagonist.PowerSystem.SystemName);
    const isReal = (state.Protagonist.PowerSystem.Importance || pProfile.importance) === 'minor';
    const maxV = Math.max(10, Number(state.Protagonist.PowerSystem.MaxValue) || 100);
    const curVal = Number(state.Protagonist.PowerSystem.Value ?? 10);
    const curCp = Number(state.Protagonist.PowerSystem.CombatPower ?? 100);
    const nextVal = Math.max(0, Math.min(maxV, Math.round((curVal + effect.powerDelta) * 10) / 10));
    const cpStep = isReal ? effect.powerDelta * 3 : effect.powerDelta * 8;
    const nextCp = Math.max(10, isReal ? Math.min(pProfile.maxRealisticCombatPower, Math.round(curCp + cpStep)) : Math.round(curCp + cpStep));
    state.Protagonist.PowerSystem.Value = nextVal;
    state.Protagonist.PowerSystem.CombatPower = nextCp;
    notes.push(`${state.Protagonist.PowerSystem.SystemName || pProfile.systemName}${effect.powerDelta >= 0 ? '+' : ''}${effect.powerDelta}`);
  }

  if (Array.isArray(effect.unlockSkills) && effect.unlockSkills.length > 0 && state.Protagonist) {
    const loreBlob = `${state.World_Lore || ''} ${state.Plot_Outline || ''} ${state.Template_Name || ''}`;
    const pProfile = inferWorldPowerSystemProfile(loreBlob, undefined, state.Protagonist.PowerSystem?.SystemName);
    const isReal = (state.Protagonist.PowerSystem?.Importance || pProfile.importance) === 'minor';
    if (!state.Protagonist.PowerSystem) {
      state.Protagonist.PowerSystem = sanitizeCharacterPowerSystem(undefined, pProfile);
    }
    const skRes = mergeAndUpgradeCharacterSkills(state.Protagonist.PowerSystem.Skills || [], effect.unlockSkills, {
      allowLevelUpOnMatch: true,
      isRealistic: isReal,
    });
    state.Protagonist.PowerSystem.Skills = skRes.skills;
    if (skRes.learnedNames.length > 0) {
      notes.push(`解锁技能[${skRes.learnedNames.join('、')}]`);
    }
    if (skRes.upgradedNames.length > 0) {
      notes.push(`技能精进[${skRes.upgradedNames.map((u) => `${u.name} Lv.${u.toLevel}`).join('、')}]`);
    }
  }

  let charmDeltaApplied = 0;
  if (effect.charmDelta && Number.isFinite(Number(effect.charmDelta)) && state.Protagonist) {
    const rawC = Number(effect.charmDelta);
    // Keep event charm rewards/penalties smooth and bounded instead of jarring spikes
    charmDeltaApplied = round1(Math.max(-1.5, Math.min(2.5, rawC > 3 ? 1.5 + Math.min(1.0, (rawC - 3) * 0.15) : rawC)), 0);
    const prevCharm = round1(state.Protagonist.Charm ?? state.Player_Stats?.Charm, 50);
    state.Protagonist.Charm = Math.max(0, Math.min(100, round1(prevCharm + charmDeltaApplied, prevCharm)));
    if (charmDeltaApplied !== 0) notes.push(`魅力${charmDeltaApplied >= 0 ? '+' : ''}${charmDeltaApplied}`);
  }

  let intelligenceDeltaApplied = 0;
  if (effect.intelligenceDelta && Number.isFinite(Number(effect.intelligenceDelta)) && state.Protagonist) {
    const rawI = Number(effect.intelligenceDelta);
    intelligenceDeltaApplied = round1(Math.max(-0.5, Math.min(2.5, rawI > 3 ? 1.5 + Math.min(1.0, (rawI - 3) * 0.15) : rawI)), 0);
    const prevIntel = round1(state.Protagonist.Intelligence ?? state.Player_Stats?.Intelligence, 50);
    state.Protagonist.Intelligence = Math.max(0, Math.min(100, round1(prevIntel + intelligenceDeltaApplied, prevIntel)));
    if (intelligenceDeltaApplied !== 0) notes.push(`智力${intelligenceDeltaApplied >= 0 ? '+' : ''}${intelligenceDeltaApplied}`);
  }

  const staminaDeltaApplied = Number.isFinite(Number(effect.staminaDelta)) ? Math.round(Number(effect.staminaDelta)) : 0;
  if (staminaDeltaApplied && state.Protagonist) {
    const prevSta = Number(state.Protagonist.Stamina ?? state.Player_Stats?.Stamina ?? 90);
    state.Protagonist.Stamina = Math.max(0, Math.min(100, prevSta + staminaDeltaApplied));
    notes.push(`精力${staminaDeltaApplied >= 0 ? '+' : ''}${staminaDeltaApplied}`);
  }

  const statusDeltaApplied = Number.isFinite(Number(effect.statusDelta)) ? Math.round(Number(effect.statusDelta)) : 0;
  if (statusDeltaApplied && state.Protagonist) {
    const prevSt = Number(state.Protagonist.StatusScore ?? state.Player_Stats?.Status ?? 85);
    state.Protagonist.StatusScore = Math.max(5, Math.min(100, prevSt + statusDeltaApplied));
    state.Protagonist.StatusLabel = computeStatusLabel(state.Protagonist.StatusScore, state.Protagonist.Stamina !== undefined && state.Protagonist.Stamina <= 25);
    notes.push(`状态${statusDeltaApplied >= 0 ? '+' : ''}${statusDeltaApplied}`);
  }

  if (Array.isArray(effect.addItems) && effect.addItems.length > 0) {
    state.Inventory = mergeInventoryList(state.Inventory, effect.addItems, [], { treatAddedAsDelta: true });
    const addedNames = effect.addItems.map(getInventoryItemName).filter(Boolean);
    if (addedNames.length > 0) notes.push(`获得[${addedNames.join('、')}]`);
  }

  if (Array.isArray(effect.removeItems) && effect.removeItems.length > 0 && Array.isArray(state.Inventory)) {
    state.Inventory = mergeInventoryList(state.Inventory, [], effect.removeItems);
    notes.push(`失去[${effect.removeItems.join('、')}]`);
  }

  if (!state.Plot_Flags) state.Plot_Flags = {};
  for (const fl of effect.grantFlags || []) {
    if (fl) state.Plot_Flags[fl] = true;
  }
  for (const fl of effect.revokeFlags || []) {
    if (fl && fl in state.Plot_Flags) delete state.Plot_Flags[fl];
  }
  if (outcome === 'timeout' && event.eventArchetype === 'appointment') {
    state.Plot_Flags[`Missed_Appt_${event.id}`] = currentDay;
  }

  const rosterNames = [
    state.Protagonist?.Name || '主角',
    ...(state.Characters || []).map(c => c.Name),
    ...(state.SecondaryCharacters || []).map(s => s.Name),
  ];
  const spawnedSubEvents: WorldEventNode[] = Array.isArray(effect.spawnSubEvents)
    ? effect.spawnSubEvents.map((rawSub, idx) =>
        classifyAndEnrichEvent({
          ...rawSub,
          id: rawSub.id || `${event.id}_spawn_${currentDay}_${idx + 1}`,
          parentEventId: event.id,
          isDynamic: true,
        }, rosterNames)
      )
    : [];
  if (spawnedSubEvents.length > 0) {
    notes.push(`衍生后续事件[${spawnedSubEvents.map(s => s.title).join('、')}]`);
  }

  syncProtagonistAndPlayerStats(state);

  return {
    summary: notes.filter(Boolean).join('；') || '事件已按对应结局结算',
    cascadeAbolishIds: Array.isArray(effect.abolishEvents) ? effect.abolishEvents : [],
    unlockEventIds: Array.isArray(effect.unlockEvents) ? effect.unlockEvents : [],
    moneyDeltaApplied,
    charmDeltaApplied,
    intelligenceDeltaApplied,
    staminaDeltaApplied,
    statusDeltaApplied,
    spawnedSubEvents,
  };
}

function isAppointmentOverdue(
  ev: WorldEventNode,
  currentDay: number,
  currentHour: number,
  currentMinute: number,
  currentPeriod: string,
  flags?: Record<string, any>
): string {
  const c = ev.conditions || {};
  const nowTotalMin = (currentDay - 1) * 1440 + currentHour * 60 + currentMinute;
  const graceInfo = flags?.[`Appointment_Reminder_Grace_${ev.id}`];
  if (graceInfo && Number(graceInfo.graceUntilMin) >= nowTotalMin) {
    // Player received reminder SMS and is still inside the prompt arrival grace window
    return '';
  }

  if (c.maxDay !== undefined && currentDay > c.maxDay) {
    return ev.eventArchetype === 'appointment'
      ? `失约超时（约定最迟第${c.maxDay}天，未能按时赴约）`
      : `超过期限（第${c.maxDay}天截止）`;
  }
  const curMinOfDay = currentHour * 60 + currentMinute;
  if (c.maxDay === currentDay && (c.endHour !== undefined || c.dueHour !== undefined)) {
    const deadH = c.endHour ?? c.dueHour!;
    const deadM = c.endHour !== undefined ? (c.endMinute ?? 0) : (c.dueMinute ?? 0);
    const deadTotal = deadH * 60 + deadM;
    if (curMinOfDay > deadTotal) {
      const clockLbl = `${String(deadH).padStart(2, '0')}:${String(deadM).padStart(2, '0')}`;
      return ev.eventArchetype === 'appointment'
        ? `失约超时（第${currentDay}天 ${clockLbl} 截至前未能赶到${ev.location ? `「${ev.location}」` : '约定地点'}）`
        : `超过当日精准截止时间（第${currentDay}天 ${clockLbl}）`;
    }
  }
  if (ev.eventArchetype === 'appointment' && c.maxDay === currentDay && c.dueTimePeriod && c.dueHour === undefined && c.endHour === undefined) {
    const order = ['凌晨', '清晨', '上午', '中午', '下午', '傍晚', '夜晚', '深夜'];
    const curIdx = order.indexOf(currentPeriod);
    const dueIdx = order.indexOf(c.dueTimePeriod);
    if (curIdx >= 0 && dueIdx >= 0 && curIdx > dueIdx) {
      return `失约超时（未能在第${currentDay}天「${c.dueTimePeriod}」赴约）`;
    }
  }
  return '';
}

export function extractTimedCommitmentsFromText(
  text: string,
  state: Partial<GameState>,
  explicitPartnerName?: string
): WorldEventNode[] {
  const rawNodes = extractTimedCommitmentsFromNarrative(text, state, explicitPartnerName);
  if (rawNodes.length === 0) return [];
  const rosterNames = [
    state.Protagonist?.Name || '主角',
    ...(state.Characters || []).map((c) => c.Name),
    ...(state.SecondaryCharacters || []).map((s) => s.Name),
  ];
  return rawNodes.map((n) => classifyAndEnrichEvent(n, rosterNames));
}

export function applyDailyActivitySideEffects(
  prevState: GameState,
  activity: string,
  narrative: string,
  partialUpdated: Partial<GameState>
): Partial<GameState> {
  const next: Partial<GameState> = { ...partialUpdated };
  const mergedDay = Math.max(1, Number(next.Day ?? prevState.Day) || 1);
  const mergedHour = Math.max(0, Math.min(23, Number(next.Hour ?? prevState.Hour) ?? 8));
  const mergedMin = Math.max(0, Math.min(59, Number(next.Minute ?? prevState.Minute) ?? 0));
  const endTotalMinutes = (mergedDay - 1) * 1440 + mergedHour * 60 + mergedMin;
  const elapsedMin = Math.max(5, Number(next.Minutes_Elapsed ?? 35));

  const baseFlags: Record<string, any> = {
    ...(prevState.Plot_Flags || {}),
    ...(next.Plot_Flags || {}),
  };

  // Deduplicate & reconcile Inventory cleanly (support Removed_Inventory + canonical item dedup)
  const rawInvAdded = Array.isArray(next.Inventory) ? next.Inventory : [];
  const rawInvRemoved = Array.isArray((next as any).Removed_Inventory) ? (next as any).Removed_Inventory : [];
  next.Inventory = mergeInventoryList(prevState.Inventory || [], rawInvAdded, rawInvRemoved);
  delete (next as any).Removed_Inventory;

  // Money reconciliation using Price_Table & narrative cues
  const prevMoney = Number(prevState.Money ?? prevState.Protagonist?.Money ?? 0);
  const rawNextMoney = next.Money !== undefined ? Number(next.Money) : (next.Protagonist?.Money !== undefined ? Number(next.Protagonist.Money) : undefined);
  const moneyCheck = reconcileMoneyWithPriceTableAndNarrative(prevMoney, rawNextMoney, prevState, activity, narrative, activity);
  next.Money = moneyCheck.nextMoney;

  // Stamina & Linear Status sync across all daily activities (especially 吃饭 & 睡觉!)
  const nextProt: Protagonist = {
    ...(prevState.Protagonist || { Name: '主角', Age: 20, Affection: 0, Corruption: 0, Relationship: '自己', Status: 'Active', Tension_Level: '平静', Known_Secrets: [], Current_Status: '', Appearance: '', Outfit: '', Personality: '', Important_Experiences: [], Recent_Experiences: '', Inventory: [], Inter_Relationships: {} } as any),
    ...(next.Protagonist || {}),
    Money: next.Money,
    Inventory: next.Inventory.map(getInventoryItemName),
  };

  const staminaRes = applyStaminaAndStatusDynamics({
    prevState,
    nextFlags: baseFlags,
    protagonist: nextProt,
    userInput: activity,
    narrative,
    activity,
    elapsedMinutes: elapsedMin,
    endTotalMinutes,
    didSleep: activity === '睡觉',
    mealDetected: activity === '吃饭',
  });

  // Smooth non-oscillating Charm & Intelligence update (overrides any erratic LLM daily guess)
  let dailyAffDelta = 0;
  if (Array.isArray(next.Characters)) {
    const prevAffMap = new Map((prevState.Characters || []).map(c => [normEntityKey(c.Name), Number(c.Affection ?? 0)]));
    for (const nc of next.Characters) {
      if (!nc?.Name) continue;
      const k = normEntityKey(nc.Name);
      if (prevAffMap.has(k) && typeof nc.Affection === 'number') {
        dailyAffDelta += nc.Affection - (prevAffMap.get(k) ?? 0);
      }
    }
  }
  evaluateCharmAndIntelligenceProgression({
    prevState,
    nextFlags: baseFlags,
    protagonist: nextProt,
    characters: Array.isArray(next.Characters) ? next.Characters : (prevState.Characters || []),
    userInput: activity,
    narrative,
    activity,
    elapsedMinutes: elapsedMin,
    netAffectionDelta: dailyAffDelta,
    stamina: staminaRes.stamina,
    statusScore: staminaRes.statusScore,
  });

  // Protect initial character ages during daily activities too
  if (Array.isArray(next.Characters)) {
    next.Characters = next.Characters.map((nc) => {
      const idx = resolveEntityIndex(prevState.Characters || [], nc?.Name, nc?.Aliases);
      if (idx >= 0) {
        const orig = prevState.Characters[idx];
        if (orig.Character_Origin === 'initial' && Number.isFinite(Number(orig.Age))) {
          return {
            ...nc,
            Character_Origin: 'initial',
            Initial_Age: orig.Initial_Age ?? orig.Age,
            Age: orig.Age,
            Birthday: orig.Birthday,
            Birth_Month: orig.Birth_Month,
            Birth_Day: orig.Birth_Day,
            Birth_Year: orig.Birth_Year,
            Last_Aged_Year: orig.Last_Aged_Year,
          };
        }
      }
      return nc;
    });
  }

  if (activity === '睡觉') {
    nextProt.Current_Status = '刚睡醒休息充分，精力与状态恢复饱满';

    if (prevState.Narrative_Mode === 'event' || prevState.Settings?.NarrativeMode === 'event') {
      const prevActive = Array.isArray(prevState.World_Events) ? prevState.World_Events : [];
      const prevCompleted = Array.isArray(prevState.Completed_Events) ? prevState.Completed_Events : [];
      const isSleepFatigueEv = (ev: WorldEventNode) =>
        ev.id.startsWith('evt_routine_fatigue') ||
        ev.conditions?.maxHoursAwake !== undefined ||
        /熬夜|未眠|精力衰落|睡眠不足/.test(`${ev.title} ${ev.summary}`);

      const clearedNodes: WorldEventNode[] = prevActive
        .filter(isSleepFatigueEv)
        .map(ev => ({
          ...ev,
          status: 'completed' as WorldEventStatus,
          completedDay: mergedDay,
          resolutionOutcome: 'success' as WorldEventResolutionOutcome,
          resolutionEffectSummary: '已踏实睡眠休息，消除连续熬夜引发的精力衰落影响',
        }));

      next.World_Events = prevActive.filter(ev => !isSleepFatigueEv(ev));
      if (clearedNodes.length > 0) {
        const compMap = new Map(prevCompleted.map(e => [e.id, e]));
        for (const cn of clearedNodes) compMap.set(cn.id, cn);
        next.Completed_Events = Array.from(compMap.values());
      }
    }
  } else if (activity === '吃饭') {
    nextProt.Current_Status = `刚用过餐，体力与状态回升（精力 ${staminaRes.stamina}/100 · ${staminaRes.statusLabel}）`;
  }

  next.Plot_Flags = baseFlags;
  next.Protagonist = nextProt;
  next.Price_Table = Array.isArray(prevState.Price_Table) && prevState.Price_Table.length > 0
    ? prevState.Price_Table
    : buildDefaultPriceTable(prevState.World_Lore || prevState.Template_Description || '');

  syncProtagonistAndPlayerStats(next);

  // Sync 3D Spatial Location & Zone Registry during daily activities
  const prevZones = Array.isArray(prevState.World_Zones) ? prevState.World_Zones : [];
  const prevLocs = Array.isArray(prevState.World_Locations) ? prevState.World_Locations : [];
  const spatialBase = (prevZones.length > 0 || prevLocs.length > 0)
    ? {
        zones: prevZones,
        locations: prevLocs,
        currentLocationId: prevState.Current_Location_Id || '',
        currentCoords: prevState.Current_Coords || { x: 0, y: 0, z: 0 },
      }
    : initializeSpatialFallbackMap(prevState.Location || '起始地点', prevState.World_Lore || prevState.Template_Description || '');

  const dailyTargetLocName = String(next.Location || prevState.Location || '当前地点').trim();
  const dailyLocRes = resolveOrCreateLocation({
    zones: spatialBase.zones,
    locations: spatialBase.locations,
    name: dailyTargetLocName,
    relativeRef: narrative.slice(-300),
    currentCoords: spatialBase.currentCoords,
    currentLocationName: prevState.Location,
    protagonistName: prevState.Protagonist?.Name,
    knownCharacters: (prevState.Characters || []).map((c) => ({ name: c.Name, aliases: c.Aliases, relationship: c.Relationship })),
    currentDay: mergedDay,
  });
  next.Location = dailyLocRes.location.name;
  next.Current_Location_Id = dailyLocRes.location.id;
  next.Current_Coords = { ...dailyLocRes.location.coords };
  next.World_Zones = dailyLocRes.zones;
  next.World_Locations = dailyLocRes.locations;

  const curCal = resolveStateCalendar({ ...prevState, Day: mergedDay, Year: next.Year ?? prevState.Year, Month: next.Month ?? prevState.Month, DayOfMonth: next.DayOfMonth ?? prevState.DayOfMonth });
  const protObj = next.Protagonist || prevState.Protagonist;
  const protAge = protObj?.Age || 20;

  if (Array.isArray(next.Characters)) {
    next.Characters = next.Characters
      .filter((c: any) => c && c.Name && !isSameAsProtagonist(c, protObj))
      .map((c: any, idx: number) =>
        normalizeCharacterAgeAndBirthday(c, curCal, idx + 1, false, protAge)
      );
  }
  if (Array.isArray(next.SecondaryCharacters)) {
    next.SecondaryCharacters = next.SecondaryCharacters.filter(
      (s: any) => s && s.Name && !isSameAsProtagonist(s, protObj)
    );
  }

  // Hydrate & update Weekly_Schedule, World_Festivals, World_Setting_Profile on daily activities
  const settingProfile: WorldSettingProfile =
    prevState.World_Setting_Profile ||
    detectWorldSettingProfile(
      `${prevState.World_Lore || ''} ${prevState.Template_Description || ''}`,
      prevState.Location || '',
      nextProt.Identity || '',
      prevState.Template_Name || ''
    );
  const baseFestivals =
    Array.isArray(prevState.World_Festivals) && prevState.World_Festivals.length > 0
      ? prevState.World_Festivals
      : generateDefaultWorldFestivals(
          `${prevState.World_Lore || ''} ${prevState.Template_Description || ''}`,
          settingProfile
        );
  let weeklySchedule = hydrateWeeklySchedule(prevState, settingProfile).schedule;

  const dailyDateKey = getDateKey(curCal.Year, curCal.Month, curCal.DayOfMonth);
  const nlpRoutine = extractRoutineUpdatesFromDialogue(activity, narrative, weeklySchedule, dailyDateKey);
  const allDailyUpdates: RoutineDialogueUpdateInput[] = [...nlpRoutine.scheduleUpdates];
  if (/^请假/.test(activity.trim())) {
    const specificTitle = activity.replace(/^请假[:：]?\s*/, '').trim();
    allDailyUpdates.push({
      action: 'excuse',
      targetIdOrTitle: specificTitle || '全天',
      excuseDateKey: dailyDateKey,
    });
    baseFlags[`Excused_Day_${mergedDay}`] = true;
    baseFlags[`School_Leave_Day_${mergedDay}`] = true;
  }
  const appliedSched = applyWeeklyScheduleUpdates(weeklySchedule, allDailyUpdates, dailyDateKey, mergedDay);
  weeklySchedule = appliedSched.schedule;
  const mergedFests = mergeWorldFestivals(baseFestivals, nlpRoutine.newFestivals);

  const routineEval = evaluateRoutineAttendanceAndConsequences({
    prevState: {
      ...prevState,
      Weekly_Schedule: weeklySchedule,
      World_Festivals: mergedFests,
      World_Setting_Profile: settingProfile,
      Plot_Flags: baseFlags,
    },
    nextYear: curCal.Year,
    nextMonth: curCal.Month,
    nextDayOfMonth: curCal.DayOfMonth,
    nextDay: mergedDay,
    nextHour: mergedHour,
    nextMinute: mergedMin,
    userInput: activity,
    narrative,
    activity,
  });
  weeklySchedule = routineEval.updatedSchedule;

  // Apply modest daily routine stat effects (bounded small values)
  if (routineEval.intelligenceDelta !== 0) {
    const curI = round1(nextProt.Intelligence ?? 50, 50);
    nextProt.Intelligence = Math.max(0, Math.min(100, round1(curI + routineEval.intelligenceDelta, curI)));
  }
  if (routineEval.charmDelta !== 0) {
    const curC = round1(nextProt.Charm ?? 50, 50);
    nextProt.Charm = Math.max(0, Math.min(100, round1(curC + routineEval.charmDelta, curC)));
  }
  if (routineEval.staminaDelta !== 0) {
    nextProt.Stamina = Math.max(0, Math.min(100, Math.round((nextProt.Stamina ?? 85) + routineEval.staminaDelta)));
  }
  if (routineEval.statusDelta !== 0) {
    nextProt.StatusScore = Math.max(5, Math.min(100, Math.round((nextProt.StatusScore ?? 85) + routineEval.statusDelta)));
    nextProt.StatusLabel = computeStatusLabel(nextProt.StatusScore, (nextProt.Stamina ?? 85) <= 25);
  }
  if (routineEval.moneyDelta !== 0) {
    next.Money = Math.max(0, Number(next.Money ?? 0) + routineEval.moneyDelta);
    nextProt.Money = next.Money;
  }
  if (routineEval.spawnedEvents.length > 0 && (prevState.Narrative_Mode === 'event' || prevState.Settings?.NarrativeMode === 'event')) {
    const baseEvs = Array.isArray(next.World_Events) ? next.World_Events : (Array.isArray(prevState.World_Events) ? prevState.World_Events : []);
    const existingIds = new Set(baseEvs.map((e) => e.id));
    next.World_Events = [...baseEvs, ...routineEval.spawnedEvents.filter((se) => !existingIds.has(se.id))];
  }

  const dailyLedgerAdditions = [...appliedSched.notes, ...routineEval.ledgerNotes].map((n) => `[第${mergedDay}天·日常] ${n}`);
  if (dailyLedgerAdditions.length > 0) {
    next.Memory_Ledger = mergeUniqueStrings(prevState.Memory_Ledger, dailyLedgerAdditions).slice(-90);
  }

  const calFest = detectFestivalAndSchedule(curCal.Month, curCal.DayOfMonth, curCal.Weekday, mergedFests);
  next.Festival = calFest.Festival;
  next.Calendar_Event = calFest.Calendar_Event;
  next.World_Setting_Profile = settingProfile;
  next.World_Festivals = mergedFests;
  next.Weekly_Schedule = weeklySchedule;
  next.Weekly_Schedule_Initialized = true;
  next.Plot_Flags = baseFlags;
  next.Protagonist = nextProt;
  syncProtagonistAndPlayerStats(next);

  // Evaluate proactive SMS (e.g. appointment reminder while doing a daily activity)
  const dailySms = evaluateProactiveSmsTriggers({
    state: {
      ...prevState,
      ...next,
      Day: mergedDay,
      Hour: mergedHour,
      Minute: mergedMin,
      Year: curCal.Year,
      Month: curCal.Month,
      DayOfMonth: curCal.DayOfMonth,
      Weekday: curCal.Weekday,
      Plot_Flags: baseFlags,
      Characters: Array.isArray(next.Characters) ? next.Characters : (prevState.Characters || []),
      Weekly_Schedule: weeklySchedule,
      World_Festivals: mergedFests,
    } as GameState,
    prevState,
    worldEvents: Array.isArray(next.World_Events) ? next.World_Events : (prevState.World_Events || []),
    missedRoutines: routineEval.missedItems,
  });
  next.Plot_Flags = dailySms.updatedFlags;
  if (dailySms.message && dailySms.chatBubble) {
    const sender = dailySms.message.senderName;
    const prevThreads = prevState.Chat_Threads || {};
    next.Chat_Threads = {
      ...prevThreads,
      [sender]: [...(prevThreads[sender] || []), dailySms.chatBubble].slice(-60),
    };
    const prevUnread = prevState.Unread_Messages || {};
    next.Unread_Messages = {
      ...prevUnread,
      [sender]: (Number(prevUnread[sender]) || 0) + 1,
    };
    next.Proactive_Notifications = [
      dailySms.message,
      ...(prevState.Proactive_Notifications || []),
    ].slice(0, 12);
  }

  return next;
}

function evaluateDailyRoutineAndAdHocEvents(
  state: GameState,
  userInput: string = '',
  recentContextText: string = ''
): { nodes: WorldEventNode[]; notes: string[] } {
  const nodes: WorldEventNode[] = [];
  const notes: string[] = [];
  const currentDay = Math.max(1, Number(state.Day) || 1);
  const currentHour = Math.max(0, Math.min(23, Number(state.Hour) ?? 8));
  const currentMin = Math.max(0, Math.min(59, Number(state.Minute) ?? 0));
  const totalMinOfDay = currentHour * 60 + currentMin;
  const currentTotalMinutes = (currentDay - 1) * 1440 + totalMinOfDay;
  const flags = state.Plot_Flags || {};
  const location = String(state.Location || '');
  const cal = resolveStateCalendar(state);

  // 1. Weekday School Attendance Routine Check (respects 请假 / 病假 / 准假 / Excused_Day_X)
  const settingBlob = `${state.Template_Name || ''} ${state.Template_Description || ''} ${state.World_Lore || ''} ${state.Protagonist?.Identity || ''} ${state.Protagonist?.Bio || ''}`;
  const isCampusLife = /校园|高中|大学|中学|学园|学院|高三|高二|班级|班主任|学生/.test(settingBlob);
  const isWeekday = !/星期六|星期日/.test(cal.Weekday);
  const isPublicHoliday = Boolean(cal.Festival && /春节|国庆|中秋|端午|元旦|清明|五一|寒假|暑假/.test(cal.Festival));
  const inClassHours = (totalMinOfDay >= 8 * 60 + 15 && totalMinOfDay <= 11 * 60 + 40)
    || (totalMinOfDay >= 14 * 60 && totalMinOfDay <= 16 * 60 + 45);
  const onCampus = /学校|教室|教学楼|操场|校园|实验楼|图书馆|学生会|宿舍|食堂|学院|校园林荫/.test(location);
  const leaveInDialogue = /(?:请假|批假|准假|病假|事假|调休|假条|公假|免修|停课|放假)/.test(`${userInput} ${recentContextText.slice(-800)}`);
  const dateKeyToday = getDateKey(cal.Year, cal.Month, cal.DayOfMonth);
  const scheduleHasExcuse = (state.Weekly_Schedule || []).some(
    (it) => it.active !== false && it.mandatory && (it.excusedDateKeys?.includes(dateKeyToday) || it.excusedDateKeys?.includes(`day:${currentDay}`))
  );
  const hasLeavePass =
    isFlagTruthy(flags, 'On_Leave') ||
    isFlagTruthy(flags, 'Holiday_Pass') ||
    isFlagTruthy(flags, '已请假') ||
    isFlagTruthy(flags, `Excused_Day_${currentDay}`) ||
    isFlagTruthy(flags, `School_Leave_Day_${currentDay}`) ||
    scheduleHasExcuse ||
    leaveInDialogue;
  const headingToSchool = /回学校|去教室|去上课|回班级|回教室|去学校|赶去学校/.test(userInput);
  const alreadyCheckedTruancy = Number(flags.Last_Truancy_Check_Day) === currentDay;
  const settingProf: WorldSettingProfile =
    state.World_Setting_Profile ||
    detectWorldSettingProfile(settingBlob, location, state.Protagonist?.Identity || '', state.Template_Name || '');
  const isoWd = new Date(Date.UTC(cal.Year, cal.Month - 1, cal.DayOfMonth)).getUTCDay() || 7;
  const isCustomHol = isHolidayDate(cal.Month, cal.DayOfMonth, isoWd, state.World_Festivals || []);

  if (isCampusLife && isWeekday && !isPublicHoliday && !isCustomHol && inClassHours && !onCampus && !hasLeavePass && !headingToSchool && !alreadyCheckedTruancy) {
    const isStrictHS = settingProf === 'strict_high_school';
    const isElite = settingProf === 'elite_academy';
    const truancyTitle = isStrictHS
      ? '【日常考勤】高中旷课遭班主任严肃追责'
      : isElite
        ? '【学园风纪】贵族学园缺席仪课/学分警示'
        : '【大学考勤】必修课点名缺席提醒';
    const truancySummary = isStrictHS
      ? `当前为${cal.Weekday} ${String(currentHour).padStart(2, '0')}:${String(currentMin).padStart(2, '0')} 普通高中正课时间，主角却在校外「${location}」且未请假。严厉的班主任查堂点名发现旷课，已准备致电家长并要求返校写检讨，如能立刻补办合理请假可减轻处理。`
      : isElite
        ? `当前为${cal.Weekday} ${String(currentHour).padStart(2, '0')}:${String(currentMin).padStart(2, '0')} 贵族学园正课时段，主角未履行请假报备身处「${location}」。学园风纪委员会与教务管家已记录缺勤（贵族学园以风纪扣分与家族知会为主，而非普通高中式当众训斥），及时提交请假条或家族说明即可豁免。`
        : `当前为${cal.Weekday} ${String(currentHour).padStart(2, '0')}:${String(currentMin).padStart(2, '0')} 大学必修课时段，主角未请假身处「${location}」。任课教授/助教刚刚随堂点名，缺席会扣除平时出勤分；可通过补请假或找同学/老师说明挽回。`;
    nodes.push({
      id: `evt_routine_truancy_d${currentDay}`,
      title: truancyTitle,
      category: 'daily_milestone',
      eventArchetype: 'daily_routine',
      location: isElite ? '学园风纪处/教务处' : isStrictHS ? '班主任办公室/教室点名' : '大学教学楼考勤',
      timeWindowText: `第${currentDay}天 ${String(currentHour).padStart(2, '0')}:${String(currentMin).padStart(2, '0')} 上课时段`,
      purpose: isStrictHS
        ? '普通高中管理严格，旷课将触发班主任追责、通知家长与检讨处罚；请假可豁免'
        : isElite
          ? '贵族学园注重体面与学分积分，无故缺席会触发风纪委员问询与学分扣减；报备请假即可规避'
          : '大学课堂点名缺席仅扣除平时分与影响学习状态；请假即可免扣',
      summary: truancySummary,
      foreshadowHint: isStrictHS
        ? '手机不断震动，班主任已经发现你旷课并可能通知家长（请假可免予重罚）。'
        : isElite
          ? '风纪委员会发来体面而严肃的缺勤提示，建议尽快补交请假报备。'
          : '同学悄悄发消息提醒今天这节必修课老师点名了（请假可免扣平时分）。',
      status: 'in_progress',
      priority: isStrictHS ? 86 : isElite ? 78 : 72,
      isDynamic: true,
      conditions: { weekdayOnly: true, requiredSchoolHours: true, continuous: true },
      triggeredDay: currentDay,
      outcomes: {
        onSuccess: {
          summary: '已成功补办请假或妥善说明理由，免予缺勤处罚',
          grantFlags: [`Excused_Day_${currentDay}`, `School_Leave_Day_${currentDay}`],
        },
        onFailure: {
          summary: isStrictHS
            ? '高中旷课坐实，遭班主任严肃批评、写检讨并通知家长'
            : isElite
              ? '风纪处记录缺勤，扣除学园荣誉分并收到教务警告'
              : '课程平时考勤分被扣除',
          statusDelta: isStrictHS ? -12 : isElite ? -6 : -3,
          moneyDelta: isStrictHS ? -150 : 0,
          grantFlags: [`Truancy_Record_Day_${currentDay}`],
        },
      },
    });
    notes.push(`[日常考勤判定(${settingProf})] 今日为${cal.Weekday}在校时段（${cal.CalendarLabel} ${String(currentHour).padStart(2, '0')}:${String(currentMin).padStart(2, '0')}），主角尚在校外「${location}」无请假记录；请按世界观校园类型处理后果，主动请假可豁免。`);
  } else if (
    hasLeavePass &&
    isWeekday &&
    !isPublicHoliday &&
    (isCampusLife || (state.World_Events || []).some(e => e.id.startsWith('evt_routine_truancy') || e.conditions?.weekdayOnly))
  ) {
    notes.push(`[日常考勤豁免] 今日已请假批准（第${currentDay}天），豁免上课考勤约束，免予旷课惩罚。`);
  }

  // 2. Continuous Wakefulness / Sleep Deprivation Routine Check
  const lastSleepMin = Number(flags.Last_Sleep_Total_Min);
  const isSleepingInput = /睡觉|睡个觉|回床睡|睡到天亮|睡到明天|闭眼休息|睡一觉/.test(userInput);
  if (Number.isFinite(lastSleepMin) && lastSleepMin >= 0 && !isSleepingInput) {
    const hoursAwake = (currentTotalMinutes - lastSleepMin) / 60;
    const lastWarnMin = Number(flags.Last_Fatigue_Warn_Min ?? -9999);
    if (hoursAwake >= 22 && currentTotalMinutes - lastWarnMin >= 240) {
      const severe = hoursAwake >= 30;
      nodes.push({
        id: `evt_routine_fatigue_d${currentDay}`,
        title: severe ? '【健康预警】长期未眠精力严重衰落' : '【作息警示】连续熬夜精神疲惫',
        category: 'daily_milestone',
        eventArchetype: 'daily_routine',
        purpose: '连续熬夜导致的精力与状态滑坡，随时可通过「睡觉」日常活动或在剧情中入睡彻底消除',
        summary: `主角已连续约 ${Math.round(hoursAwake)} 小时未好好睡眠，${severe ? '太阳穴抽痛、眼下乌青明显、反应和交涉判断力大幅下滑，亟需尽快停下休息睡觉，否则强行行动极易失手或体力不支' : '眼皮发沉、精力开始明显滑坡，交谈与体能动作已略显迟钝'}。`,
        status: 'in_progress',
        priority: severe ? 88 : 74,
        isDynamic: true,
        conditions: { maxHoursAwake: 22, continuous: true },
        triggeredDay: currentDay,
        outcomes: {
          onPartial: {
            summary: '强撑倦意完成眼下琐事，但精力持续透支（入睡后立即消除）',
            powerDelta: severe ? -2 : -1,
            grantFlags: ['Stamina_Fatigued'],
          },
        },
      });
      notes.push(`[作息精力判定] 已连续清醒约 ${Math.round(hoursAwake)} 小时，出现明显的精力衰落（通过日常「睡觉」或入睡休息后即可彻底恢复）。`);
    }
  }

  // 3. Ad-Hoc Runtime Arbitrations triggered by immediate userInput
  const cleanInput = String(userInput || '').trim();
  if (cleanInput) {
    const proPower = Number(state.Protagonist?.PowerSystem?.CombatPower ?? 100);
    const activeFemales = (state.Characters || []).filter(c => !isCharacterDead(c) && !/^(?:offline|离线)$/i.test(String(c.Status || '')));
    const allFemales = (state.Characters || []).filter(c => !isCharacterDead(c));

    // 3a. Ad-Hoc Combat Clash Arbitration
    if (/(?:打一架|动手|揍他|揍她|扁他|收拾他|教训他|教训一番|干一架|单挑|拳打|迎战|出手打|打起来)/.test(cleanInput)) {
      const oppSec = (state.SecondaryCharacters || []).find(s => !isCharacterDead(s) && cleanInput.includes(s.Name));
      const oppFem = allFemales.find(f => cleanInput.includes(f.Name));
      const oppPower = Number((oppFem?.PowerSystem?.CombatPower ?? (oppSec as any)?.CombatPower) || 100);
      const oppName = oppFem?.Name || oppSec?.Name || '对手';
      const outcomeStr = proPower >= oppPower * 1.08
        ? `主角当前战力(${proPower})明显压制${oppName}(${oppPower})：正面交手将占尽上风把对方揍得爬不起来`
        : proPower < oppPower * 0.92
          ? `主角当前战力(${proPower})处于下风低于${oppName}(${oppPower})：硬碰硬不仅打不过反而会被对方狠揍一顿挂彩退场`
          : `主角(${proPower})与${oppName}(${oppPower})实力接近：近身搏斗难分高下、双方各自挨下几记重手`;

      nodes.push({
        id: `evt_adhoc_fight_d${currentDay}_${currentHour}${currentMin}`,
        title: `【临时战力裁决】与${oppName}正面冲突`,
        category: 'dynamic',
        eventArchetype: 'ad_hoc_arbitration',
        summary: outcomeStr,
        status: 'triggered',
        priority: 92,
        isDynamic: true,
        conditions: {},
        involvedCharacters: oppName !== '对手' ? [oppName] : undefined,
        triggeredDay: currentDay,
      });
      notes.push(`[临时武力裁决] ${outcomeStr}`);
    }

    // 3b. Ad-Hoc Confession Affection Gate
    if (/(?:向.{1,10}(?:表白|告白)|跟.{1,10}(?:表白|告白)|对.{1,10}(?:表白|告白)|做我女朋友|和我在一起|正式表白|开口告白)/.test(cleanInput)) {
      const target = allFemales.find(f => cleanInput.includes(f.Name)) || activeFemales[0];
      if (target) {
        const realityThreshold = state.Settings?.RealityMode ? 75 : 68;
        const curAff = Number(target.Affection ?? 0);
        const passed = curAff >= realityThreshold;
        nodes.push({
          id: `evt_adhoc_confess_d${currentDay}`,
          title: `【临时表白判定】向${target.Name}表白心意`,
          category: 'romance_confession',
          eventArchetype: 'ad_hoc_arbitration',
          summary: passed
            ? `${target.Name}当前好感度已达 ${curAff.toFixed(1)}（满足≥${realityThreshold}门槛），心意相通，可以依其性格自然害羞或坦率接受交往。`
            : `${target.Name}当前好感度仅 ${curAff.toFixed(1)}（未达 ${realityThreshold} 心动确认门槛），面对突然表白会觉得操之过急、错愕避让或委婉推拒，绝不能强行立刻答应！`,
          status: 'triggered',
          priority: 90,
          isDynamic: true,
          conditions: {},
          involvedCharacters: [target.Name],
          triggeredDay: currentDay,
        });
        notes.push(`[临时好感裁决] 表白对象${target.Name}好感 ${curAff.toFixed(1)}/${realityThreshold} -> ${passed ? '可顺势确定关系' : '好感不足，必须按性格自然婉拒或推延'}`);
      }
    }

    // 3c. Ad-Hoc Infidelity Discovery Arbitration (出轨发现与后宫极高好感判定)
    const intimateAction = /(?:吻了|亲吻|亲了|抱住|搂住|调情|推倒|摸了|暧昧|牵手约会|带回房|睡了)/.test(cleanInput);
    const targetB = allFemales.find(f => cleanInput.includes(f.Name));
    if (intimateAction && targetB) {
      const committedPartners = allFemales.filter(f =>
        f.Name !== targetB.Name &&
        ((f.Affection ?? 0) >= 65 || /恋人|女友|妻子|老婆|未婚妻|道侣|爱人/.test(f.Relationship || ''))
      );
      // Detect discovery when partner is currently online in-scene OR user explicitly mentions caught/discovery
      const witnessPartner = committedPartners.find(p =>
        /Active|Busy/i.test(String(p.Status || '')) ||
        cleanInput.includes(p.Name) ||
        /被发现|撞见|当场|看到/.test(cleanInput)
      );
      if (witnessPartner) {
        const affA = Number(witnessPartner.Affection ?? 0);
        const haremAccept = affA >= 88 || (affA >= 85 && (isFlagTruthy(flags, 'Harem_Harmony') || isFlagTruthy(flags, '包容体质')));
        nodes.push({
          id: `evt_adhoc_infidelity_d${currentDay}`,
          title: `【临时出轨判定】${witnessPartner.Name}撞见与${targetB.Name}亲密越界`,
          category: 'romance_crisis',
          eventArchetype: 'ad_hoc_arbitration',
          summary: haremAccept
            ? `${witnessPartner.Name}与主角情感极深（好感度 ${affA.toFixed(1)} ≥ 85+），撞破你与${targetB.Name}暧昧后虽难掩酸涩与震动，但因实在放不下这段感情，流露出咬牙忍让、要求定下规矩或半推半就默认多人共存的复杂妥协迹象。`
            : `${witnessPartner.Name}好感度（${affA.toFixed(1)}）未达到无条件纵容多线的极致，撞破你与${targetB.Name}亲密瞬间后必然情绪爆发、冷脸质问或甩手离去，当场好感重挫！`,
          status: 'triggered',
          priority: 95,
          isDynamic: true,
          conditions: {},
          involvedCharacters: [witnessPartner.Name, targetB.Name],
          triggeredDay: currentDay,
          outcomes: haremAccept
            ? {
                onPartial: {
                  summary: `${witnessPartner.Name}因极深感情勉强吞下委屈，提出默许与制约底线`,
                  affectionDeltas: [{ name: witnessPartner.Name, delta: -1.5 }],
                  grantFlags: [`Harem_Truce_${witnessPartner.Name}`],
                },
              }
            : {
                onFailure: {
                  summary: `出轨撞破引发信任破裂，${witnessPartner.Name}好感度大幅滑落`,
                  affectionDeltas: [{ name: witnessPartner.Name, delta: -12 }],
                  grantFlags: [`Jealousy_Crisis_${witnessPartner.Name}`],
                },
              },
        });
        notes.push(`[临时出轨判定] ${witnessPartner.Name}(好感${affA.toFixed(1)})撞破与${targetB.Name}越界 -> ${haremAccept ? '极高好感下出现痛苦妥协/后宫协商窗口' : '爆发质问争执且好感下滑'}`);
      }
    }

    // 3d & 3e. Ad-Hoc Charm & Intelligence Adjudication (魅力判别 & 智力判别)
    const abilityChecks = evaluateCharmAndIntelligenceChecks(state, cleanInput);
    if (abilityChecks.charmCheck) {
      const cc = abilityChecks.charmCheck;
      nodes.push({
        id: `evt_adhoc_charm_d${currentDay}_${currentHour}${currentMin}`,
        title: `【魅力判别】${cc.contextLabel}（${cc.tierLabel}）`,
        category: 'dynamic',
        eventArchetype: 'ad_hoc_arbitration',
        summary: cc.guidanceLine,
        status: 'triggered',
        priority: 86,
        isDynamic: true,
        conditions: {},
        triggeredDay: currentDay,
      });
      notes.push(`[魅力判别] ${cc.tierLabel}（有效魅力 ${cc.effectiveScore}/${cc.threshold}）`);
    }
    if (abilityChecks.intelligenceCheck) {
      const ic = abilityChecks.intelligenceCheck;
      nodes.push({
        id: `evt_adhoc_intel_d${currentDay}_${currentHour}${currentMin}`,
        title: `【智力判别】${ic.contextLabel}（${ic.tierLabel}）`,
        category: 'dynamic',
        eventArchetype: 'ad_hoc_arbitration',
        summary: ic.guidanceLine,
        status: 'triggered',
        priority: 86,
        isDynamic: true,
        conditions: {},
        triggeredDay: currentDay,
      });
      notes.push(`[智力判别] ${ic.tierLabel}（有效智力 ${ic.effectiveScore}/${ic.threshold}）`);
    }
  }

  return { nodes, notes };
}

function getCausalPhaseOrder(ev: WorldEventNode): number {
  const arch = ev.eventArchetype || normalizeEventArchetype(ev.eventArchetype, ev.title, ev.summary, ev.category);
  if (arch === 'daily_routine') return 1;
  if (arch === 'delayed_operation') return 2;
  if (arch === 'relationship_shift' || ev.category === 'romance_confession' || ev.category === 'corruption_submit') return 4;
  return 3;
}

/**
 * Hard-gate events that MUST strictly obey their prerequisites & thresholds and NEVER allow fuzzy prerequisite bypass
 * (e.g., Grand Endings, Dark Route 10-character corruption finales, Unification Wars, explicit allowEquivalentBypass=false, Formal Appointments).
 */
export function isStrictHardGateEvent(ev: WorldEventNode): boolean {
  if (ev.allowEquivalentBypass === false) return true;
  const blob = `${ev.title || ''} ${ev.summary || ''}`;
  if (/(?:终局|结局|统一天下|黑化结局|最终决战|大结局|称帝|一统天下|登基大典)/.test(blob)) return true;
  if (ev.conditions?.minCharactersCorruptionCount || ev.conditions?.minCharactersAffectionCount) return true;
  if (ev.eventArchetype === 'appointment') return true;
  return false;
}

/**
 * Events genuinely anchored to a scheduled time/assembly (e.g., banquet, tournament, exam, wedding, class)
 * where arriving early cannot conjure attendees before the scheduled day.
 */
export function isTimedScheduledEvent(ev: WorldEventNode): boolean {
  const c = ev.conditions || {};
  if (
    ev.eventArchetype === 'appointment' ||
    ev.eventArchetype === 'daily_routine' ||
    ev.eventArchetype === 'delayed_operation'
  ) {
    return true;
  }
  if (
    c.scheduledHour !== undefined ||
    c.dueHour !== undefined ||
    c.weekdayOnly ||
    c.requiredSchoolHours
  ) {
    return true;
  }
  const blob = `${ev.title || ''} ${ev.summary || ''}`;
  return /(?:大会|晚宴|宴会|典礼|大典|婚礼|拍卖会|开庭|集会|祭典|庆典|比武大会|珍珑棋局|英雄大会|考试|毕业|开学|迎新|寿宴|茶会)/.test(blob);
}

/**
 * Static physical site / exploration / secret-opportunity events (e.g., 琅嬛福地玉像, hidden manual, ruin, cave)
 * whose physical existence at a location does not depend on waiting for a scripted cliff-fall or arbitrary minDay.
 */
export function isStaticSiteOpportunityEvent(ev: WorldEventNode): boolean {
  if (isStrictHardGateEvent(ev) || isTimedScheduledEvent(ev)) return false;
  const c = ev.conditions || {};
  const blob = `${ev.title || ''} ${ev.summary || ''} ${ev.location || ''}`;
  const hasSiteSignal = /(?:玉像|玉璧|琅嬛|石室|山洞|洞府|秘籍|秘笈|神功|心法|剑谱|宝藏|遗迹|福地|藏书阁|密室|秘境|奇遇|探索|探寻|发现|寻找|寻得|拜师|传承|悬崖|峡谷|废墟|禁地|丹药|灵药|奇物|武学|绝学)/.test(blob);
  if (hasSiteSignal) return true;
  const hasSpatialTarget = Boolean(
    ev.location || c.requiredLocationKeywords?.length || c.targetLocationId || c.targetCoords
  );
  return hasSpatialTarget && (ev.eventArchetype === 'clue_discovery' || ev.category === 'character_arc' || ev.category === 'dynamic');
}

/**
 * Checks whether a prerequisite event represents a non-skippable hard milestone (death, ending, major conquest, final authorization)
 * vs. a soft transitional/introductory/narrative-path event (e.g., meeting 钟灵 via cliff-fall).
 */
export function isHardMilestonePrerequisite(reqEv: WorldEventNode): boolean {
  if (reqEv.allowEquivalentBypass === false) return true;
  if (reqEv.conditions?.minCharactersCorruptionCount || reqEv.conditions?.minCharactersAffectionCount) return true;
  const title = reqEv.title || '';
  return /(?:终局|结局|统一天下|夺取控股权|击杀|斩杀|杀死|毁灭|彻底击败|赢得最终|登基|研发完成|灭门|覆灭)/.test(title);
}

function extractLocationSegments(ev: WorldEventNode): string[] {
  const segs = new Set<string>();
  for (const kw of ev.conditions?.requiredLocationKeywords || []) {
    if (kw && kw.trim().length >= 2) segs.add(kw.trim());
  }
  if (ev.location) {
    const clean = ev.location.trim();
    if (clean.length >= 2) segs.add(clean);
    for (const part of clean.split(/[·\-—/、\s（）()【】\[\]]+/)) {
      const p = part.trim();
      if (p.length >= 2) segs.add(p);
    }
  }
  return Array.from(segs);
}

/**
 * Location matching with clean sub-segment & active-arrival recognition (while respecting distant coordinate guards).
 */
export function isLocationEquivalentMatch(
  ev: WorldEventNode,
  currentLocation: string,
  userInput: string,
  state: GameState
): boolean {
  const c = ev.conditions || {};
  const currentLocId = state.Current_Location_Id || '';
  const currentCoords = state.Current_Coords;
  const hasSpatialConstraint = Boolean(
    c.requiredLocationKeywords?.length ||
    c.targetLocationId ||
    c.targetCoords ||
    ev.location
  );
  if (!hasSpatialConstraint) return true;

  const locSegs = extractLocationSegments(ev);
  const keywordMatched = Boolean(
    currentLocation &&
    locSegs.some((kw) => currentLocation.includes(kw) || kw.includes(currentLocation))
  );
  const idMatched = Boolean(c.targetLocationId && currentLocId && c.targetLocationId === currentLocId);
  let coordMatched = false;
  let farAwayByCoords = false;
  if (c.targetCoords && currentCoords) {
    const tol = Math.max(30, Number(c.locationToleranceMeters) || 100);
    const d2 = distance2D(currentCoords, c.targetCoords);
    const dz = Math.abs((currentCoords.z || 0) - (c.targetCoords.z || 0));
    coordMatched = d2 <= tol && dz <= 8;
    // If coordinates explicitly put the site > 50km away, don't let pure text mention fake-teleport unless player explicitly arrived
    if (d2 > 50000) farAwayByCoords = true;
  }
  if (keywordMatched || idMatched || coordMatched) return true;

  // Player explicitly states going to / arriving at / searching this exact site in current turn input
  const cleanInput = String(userInput || '').trim();
  if (cleanInput && locSegs.length > 0 && !farAwayByCoords) {
    const arrivalVerb = /(?:前往|来到|到达|进入|走进|找到|探寻|直奔|闯入|去了|到了|就在|身处|探索|赶往|赶赴)/.test(cleanInput);
    if (arrivalVerb && locSegs.some((seg) => seg.length >= 2 && cleanInput.includes(seg))) {
      return true;
    }
  }
  return false;
}

/**
 * Evaluates whether unmet requiredCompletedEvents can be equivalently satisfied via verifiable in-world facts
 * WITHOUT ever bypassing hard gates (affection/corruption/stats/items/alive-dead/endings).
 */
export function evaluatePrerequisiteEquivalence(params: {
  ev: WorldEventNode;
  unmetReqIds: string[];
  poolById: Map<string, WorldEventNode>;
  state: GameState;
  userInput: string;
  recentContextText: string;
  locMatch: boolean;
  engagedByInput: boolean;
}): { satisfied: boolean; reasons: string[]; bypassedIds: string[] } {
  const { ev, unmetReqIds, poolById, state, userInput, recentContextText, locMatch, engagedByInput } = params;
  if (unmetReqIds.length === 0) return { satisfied: true, reasons: [], bypassedIds: [] };
  if (isStrictHardGateEvent(ev)) return { satisfied: false, reasons: [], bypassedIds: [] };

  const isStaticOpp = isStaticSiteOpportunityEvent(ev);
  const ledgerBlob = (state.Memory_Ledger || []).slice(-45).join('\n');
  const fullContextBlob = `${userInput || ''}\n${recentContextText || ''}\n${ledgerBlob}`;
  const reasons: string[] = [];
  const bypassedIds: string[] = [];

  for (const reqId of unmetReqIds) {
    const reqEv = poolById.get(reqId);
    if (reqEv && isHardMilestonePrerequisite(reqEv)) {
      return { satisfied: false, reasons: [], bypassedIds: [] };
    }

    let reqSatisfied = false;
    let reqReason = '';

    // Case 1: Prerequisite is an encounter/meeting/escort with a character who is ALREADY met/active/acquainted in GameState!
    if (reqEv) {
      const reqChars = getEventTargetCharacterNames(reqEv, state);
      const reqBlob = `${reqEv.title || ''} ${reqEv.summary || ''}`;
      const isMeetOrTransitionalReq =
        /(?:初遇|遇见|遇到|相识|结识|救下|解救|偶遇|同行|带路|坠崖|逃离|误入|闯入|前往|比武|冲突|相见)/.test(reqBlob) ||
        reqEv.eventArchetype === 'probabilistic_encounter' ||
        reqEv.category === 'character_arc';

      if (reqChars.length > 0 && isMeetOrTransitionalReq) {
        const metChar = reqChars.find((name) => {
          const ch = findFemaleInState(state, name);
          if (ch && !isCharacterDead(ch)) {
            const isActive = /^(?:active|在线|在场)$/i.test(String(ch.Status || '').trim());
            const affGrew = (ch.Affection ?? 0) > (ch.Initial_Affection ?? 0) || (ch.Affection ?? 0) >= 15;
            const hasExp = Boolean((ch.Recent_Experiences && ch.Recent_Experiences.length >= 6) || (ch.Important_Experiences && ch.Important_Experiences.length > 0));
            const mentioned = textMentionsAnyCharacter(fullContextBlob, [ch.Name, ...(ch.Aliases || [])], state);
            return isActive || affGrew || Boolean(ch.Has_Contact) || hasExp || mentioned;
          }
          // Secondary character already interacted with
          if (!isEntityDeadInState(state, name) && fullContextBlob.includes(name)) {
            return true;
          }
          return false;
        });

        if (metChar && (locMatch || engagedByInput || isStaticOpp)) {
          reqSatisfied = true;
          reqReason = `已通过实际剧情结识/接触「${metChar}」，事实等效替代前置「${reqEv.title}」`;
        }
      }
    }

    // Case 2: Static site opportunity direct-exploration equivalence (e.g. player goes directly to 无量玉璧 to seek 玉像/北冥神功 without scripted cliff-fall)
    if (!reqSatisfied && isStaticOpp && locMatch && engagedByInput) {
      reqSatisfied = true;
      reqReason = `主角已直接抵达机缘地「${ev.location || state.Location || '目标地点'}」并主动探索，等效绕行过渡前置「${reqEv?.title || reqId}」`;
    }

    // Case 3: Memory Ledger / Recent Dialogue directly proves the prerequisite's core topic & characters already occurred
    if (!reqSatisfied && reqEv) {
      const reqTokens = extractEventTopicTokens(reqEv);
      const hitTokens = reqTokens.filter((t) => fullContextBlob.includes(t));
      const reqChars = getEventTargetCharacterNames(reqEv, state);
      const charHit = reqChars.length === 0 || textMentionsAnyCharacter(fullContextBlob, reqChars, state);
      if (charHit && (hitTokens.length >= 2 || hitTokens.some((t) => t.length >= 3)) && (locMatch || engagedByInput)) {
        reqSatisfied = true;
        reqReason = `过往剧情实证已达成「${reqEv.title}」的实质前提（命中：${hitTokens.slice(0, 2).join('、')}）`;
      }
    }

    if (!reqSatisfied) {
      return { satisfied: false, reasons: [], bypassedIds: [] };
    }
    reasons.push(reqReason);
    bypassedIds.push(reqId);
  }

  return { satisfied: true, reasons, bypassedIds };
}

export function evaluateWorldEventsPreTurn(
  state: GameState,
  userInput: string = '',
  recentContextText: string = '',
  evalOptions?: { rollFn?: () => number }
): EventPreTurnEvaluation {
  const currentDay = Math.max(1, Number(state.Day) || 1);
  const currentHour = Math.max(0, Math.min(23, Number(state.Hour) ?? 8));
  const currentMinute = Math.max(0, Math.min(59, Number(state.Minute) ?? 0));
  const curMinOfDay = currentHour * 60 + currentMinute;
  const currentPeriod = getTimePeriodLabel(currentHour);
  const currentLocation = String(state.Location || '');
  const parsedCritCheck = parseCriticalCheckDirective(userInput);
  let proPower = Number(state.Protagonist?.PowerSystem?.CombatPower ?? 100);
  let proCharm = Number(state.Protagonist?.Charm ?? state.Player_Stats?.Charm ?? 50);
  let proIntel = Number(state.Protagonist?.Intelligence ?? state.Player_Stats?.Intelligence ?? 50);
  if (parsedCritCheck) {
    const isWin = parsedCritCheck.tier === 'success' || parsedCritCheck.tier === 'critical_success';
    const isLoss = parsedCritCheck.tier === 'fail' || parsedCritCheck.tier === 'critical_fail';
    if (parsedCritCheck.attribute === 'combat') {
      if (isWin) proPower = Math.max(proPower, parsedCritCheck.targetThreshold, parsedCritCheck.effectiveStat);
      else if (isLoss) proPower = Math.min(proPower, Math.max(0, parsedCritCheck.targetThreshold - 1));
    } else if (parsedCritCheck.attribute === 'intelligence') {
      if (isWin) proIntel = Math.max(proIntel, parsedCritCheck.targetThreshold, parsedCritCheck.effectiveStat);
      else if (isLoss) proIntel = Math.min(proIntel, Math.max(0, parsedCritCheck.targetThreshold - 1));
    } else if (parsedCritCheck.attribute === 'charm') {
      if (isWin) proCharm = Math.max(proCharm, parsedCritCheck.targetThreshold, parsedCritCheck.effectiveStat);
      else if (isLoss) proCharm = Math.min(proCharm, Math.max(0, parsedCritCheck.targetThreshold - 1));
    }
  }
  const proStamina = Number(state.Protagonist?.Stamina ?? state.Player_Stats?.Stamina ?? 90);
  const proStatus = Number(state.Protagonist?.StatusScore ?? state.Player_Stats?.Status ?? 85);
  const intelTimesStatus = Math.round(proIntel * (proStatus / 100) * 10) / 10;
  const currentMoney = Number(state.Money ?? state.Protagonist?.Money ?? 0);
  const flags = state.Plot_Flags || {};

  const completedList: WorldEventNode[] = Array.isArray(state.Completed_Events) ? state.Completed_Events : [];
  const abolishedList: WorldEventNode[] = Array.isArray(state.Abolished_Events) ? state.Abolished_Events : [];
  const rawActive: WorldEventNode[] = Array.isArray(state.World_Events) ? state.World_Events : [];

  const completedIds = new Set(completedList.map(e => e.id));
  const abolishedIds = new Set(abolishedList.map(e => e.id));
  const completedMutexGroups = new Set(
    completedList.map(e => e.mutexGroup).filter((g): g is string => Boolean(g && g.trim()))
  );

  const newlyCompletedEvents: WorldEventNode[] = [];
  const newlyAbolishedEvents: WorldEventNode[] = [];
  const timedOutAppointments: WorldEventNode[] = [];
  const settlementBriefings: string[] = [];
  const surviving: WorldEventNode[] = [];

  for (const rawEv of rawActive) {
    if (!rawEv || !rawEv.id) continue;
    const ev: WorldEventNode = classifyAndEnrichEvent({ ...rawEv, conditions: rawEv.conditions || {} });
    if (completedIds.has(ev.id) || abolishedIds.has(ev.id)) continue;
    if (ev.status === 'completed') {
      completedIds.add(ev.id);
      newlyCompletedEvents.push(ev);
      continue;
    }
    if (ev.status === 'abolished') {
      abolishedIds.add(ev.id);
      newlyAbolishedEvents.push(ev);
      continue;
    }
    if (
      ev.id.startsWith('evt_routine_truancy') &&
      (isFlagTruthy(flags, 'On_Leave') ||
        isFlagTruthy(flags, `Excused_Day_${currentDay}`) ||
        isFlagTruthy(flags, `School_Leave_Day_${currentDay}`) ||
        /(?:请假|批假|准假|病假|事假|假条)/.test(`${userInput} ${recentContextText.slice(-800)}`))
    ) {
      const doneEv: WorldEventNode = {
        ...ev,
        status: 'completed',
        completedDay: currentDay,
        resolutionOutcome: 'success',
        resolutionEffectSummary: '已批准请假，豁免当日考勤缺席影响',
      };
      completedIds.add(ev.id);
      newlyCompletedEvents.push(doneEv);
      continue;
    }
    if (ev.status === 'triggered') {
      if (ev.conditions?.continuous || classifyEventTriggerMode(ev) === 'protagonist_dialogue') {
        // Protagonist-dialogue events NEVER silently auto-complete just from carrying 'triggered' status!
        surviving.push({ ...ev, status: 'in_progress' });
        continue;
      }
      const doneEv: WorldEventNode = { ...ev, status: 'completed', completedDay: currentDay };
      completedIds.add(ev.id);
      if (doneEv.mutexGroup) completedMutexGroups.add(doneEv.mutexGroup);
      newlyCompletedEvents.push(doneEv);
      continue;
    }
    surviving.push(ev);
  }

  // Pass 1 & Cascade Pass: detect timeouts, appointments missed, blocked, dead-NPC, terminate flags, maxAffection expiry, mutex, broken-prereq
  let pool = surviving;
  for (let pass = 0; pass < 3; pass++) {
    const nextPool: WorldEventNode[] = [];
    let abolishedInPass = false;

    for (const ev of pool) {
      const c = ev.conditions || {};
      let reason = isAppointmentOverdue(ev, currentDay, currentHour, currentMinute, currentPeriod, flags);

      if (!reason && c.forbiddenEvents?.some(fid => completedIds.has(fid))) {
        reason = '互斥前置事件已发生，当前分支自动失效';
      } else if (!reason && c.forbiddenFlags?.some(fl => isFlagTruthy(flags, fl))) {
        const hitFlag = c.forbiddenFlags.find(fl => isFlagTruthy(flags, fl));
        reason = `因世界线状态「${hitFlag}」已定，当前事件不再触发`;
      } else if (!reason && c.terminateOnFlags?.some(fl => isFlagTruthy(flags, fl))) {
        const termFlag = c.terminateOnFlags.find(fl => isFlagTruthy(flags, fl));
        reason = `已达成自然终止条件「${termFlag}」（如学姐已毕业或结识途径已替代），当前事件关闭`;
      } else if (!reason && c.maxAffection?.some(t => {
        const ch = findFemaleInState(state, t.name);
        return ch && !isCharacterDead(ch) && (ch.Affection ?? 0) > t.value;
      })) {
        const overTarget = c.maxAffection.find(t => {
          const ch = findFemaleInState(state, t.name);
          return ch && !isCharacterDead(ch) && (ch.Affection ?? 0) > t.value;
        });
        reason = `与「${overTarget?.name}」好感度已超过阈值上限（>${overTarget?.value}），初遇/冲突类偶遇窗口自动关闭`;
      } else if (!reason && ev.attachedCharacter && isEntityDeadInState(state, ev.attachedCharacter)) {
        reason = `专属绑定人物「${ev.attachedCharacter}」已故，角色个人事件链废除`;
      } else if (!reason && c.requiredAlive?.some(name => isEntityDeadInState(state, name))) {
        const deadName = c.requiredAlive.find(name => isEntityDeadInState(state, name));
        reason = `关联人物「${deadName}」已故，因果链终止`;
      } else if (!reason && (c.minAffection?.some(t => isEntityDeadInState(state, t.name)) || c.minCorruption?.some(t => isEntityDeadInState(state, t.name)))) {
        const deadTarget = c.minAffection?.find(t => isEntityDeadInState(state, t.name))?.name
          || c.minCorruption?.find(t => isEntityDeadInState(state, t.name))?.name;
        reason = `角色「${deadTarget}」已故，感情/屈服支线废除`;
      } else if (!reason && ev.mutexGroup && completedMutexGroups.has(ev.mutexGroup) && !hasHarmonyBypassForMutex(ev, flags)) {
        reason = `互斥组「${ev.mutexGroup}」已有其他唯一分支尘埃落定`;
      } else if (!reason && c.requiredCompletedEvents?.some(reqId => abolishedIds.has(reqId))) {
        const badReq = c.requiredCompletedEvents.find(reqId => abolishedIds.has(reqId));
        const badReqNode = newlyAbolishedEvents.find(x => x.id === badReq) || abolishedList.find(x => x.id === badReq);
        const badReqReason = badReqNode?.abolishReason || '';
        const isDeathBroken = /已故|死亡/.test(badReqReason);
        const isMissingClue = ev.eventArchetype === 'clue_discovery' || /失约/.test(badReqReason);
        // Static exploration/opportunity sites (e.g., 无量玉璧玉像) should NOT cascade-die just because a transitional encounter expired or took an alternate path!
        const canSurviveViaAltPath = !isDeathBroken && !isMissingClue && isStaticSiteOpportunityEvent(ev);
        if (!canSurviveViaAltPath) {
          reason = isMissingClue
            ? `因前置约定/线索链「${badReq}」中断失约，关联线索彻底消失`
            : `必备前置事件「${badReq}」已废除，当前后续事件级联失效`;
        }
      } else if (
        !reason &&
        c.anyCompletedEvents &&
        c.anyCompletedEvents.length > 0 &&
        c.anyCompletedEvents.every(reqId => abolishedIds.has(reqId))
      ) {
        reason = '全部可选前置入口均已废除，当前事件链关闭';
      }

      if (reason) {
        abolishedIds.add(ev.id);
        const isTimeout = /超时|超过期限|超过当日精准截止|失约|窗口自动关闭/.test(reason);
        const abolishedNode: WorldEventNode = {
          ...ev,
          status: 'abolished',
          abolishReason: reason,
          resolutionOutcome: isTimeout ? 'timeout' : 'abolished',
        };
        newlyAbolishedEvents.push(abolishedNode);
        if (isTimeout && (ev.eventArchetype === 'appointment' || /晚宴|赴约|约会|网球|球场/.test(`${ev.title} ${ev.summary}`))) {
          timedOutAppointments.push(abolishedNode);
          settlementBriefings.push(`[失约已发生] 「${ev.title}」因${reason}已失效：对方失望离去，相关人物好感下调且依赖此约定的后续线索消失，本轮叙事中若提及此人须体现失约余波。`);
          for (const extraAbId of ev.outcomes?.onTimeout?.abolishEvents || []) {
            abolishedIds.add(extraAbId);
          }
        }
        abolishedInPass = true;
      } else {
        nextPool.push(ev);
      }
    }

    pool = nextPool;
    if (!abolishedInPass) break;
  }

  // Pass 2: Evaluate ready vs in_progress vs foreshadowed vs latent (exact HH:MM clock windows + stats/items/intelTimesStatus + probabilistic encounters + hidden personal arcs)
  const readyCandidates: WorldEventNode[] = [];
  const availableProtagonistEvents: WorldEventNode[] = [];
  const foreshadowedEvents: WorldEventNode[] = [];
  const updatedActive: WorldEventNode[] = [];
  const turnStamp = `${currentDay}_${currentHour}_${currentMinute}`;

  const poolById = new Map<string, WorldEventNode>();
  for (const item of pool) poolById.set(item.id, item);

  for (const ev of pool) {
    const c = ev.conditions || {};
    const dayOk =
      (c.minDay === undefined || currentDay >= c.minDay) &&
      (c.maxDay === undefined || currentDay <= c.maxDay);

    // Exact HH:MM start/end window check (either daily repeating clock window for encounters, or minDay match)
    let clockWindowOk = true;
    const isRecurringWindow = ev.eventArchetype === 'probabilistic_encounter' || (c.minDay !== undefined && c.maxDay !== undefined && c.maxDay > c.minDay);
    if (c.startHour !== undefined && (c.minDay === undefined || currentDay === c.minDay || isRecurringWindow)) {
      const startTotal = c.startHour * 60 + (c.startMinute ?? 0);
      if (curMinOfDay < startTotal) clockWindowOk = false;
    } else if (ev.eventArchetype === 'appointment' && c.dueHour !== undefined && (c.minDay === undefined || currentDay === c.minDay)) {
      const dueTotal = c.dueHour * 60 + (c.dueMinute ?? 0);
      if (curMinOfDay + 45 < dueTotal) clockWindowOk = false;
    }
    if (clockWindowOk && isRecurringWindow && (c.endHour !== undefined || c.dueHour !== undefined)) {
      const endH = c.endHour ?? c.dueHour!;
      const endM = c.endHour !== undefined ? (c.endMinute ?? 0) : (c.dueMinute ?? 0);
      if (curMinOfDay > endH * 60 + endM) clockWindowOk = false;
    }

    const periodOk = !c.timePeriod || currentPeriod === c.timePeriod || String(state.Time || '').includes(c.timePeriod);
    const unmetReqIds = (c.requiredCompletedEvents || []).filter(id => !completedIds.has(id));
    const reqEvOk = unmetReqIds.length === 0;
    const anyEvOk = !c.anyCompletedEvents?.length || c.anyCompletedEvents.some(id => completedIds.has(id));
    const reqFlagsOk = !c.requiredFlags?.length || c.requiredFlags.every(f => isFlagTruthy(flags, f));
    const forbFlagsOk = !c.forbiddenFlags?.length || !c.forbiddenFlags.some(f => isFlagTruthy(flags, f));
    const reqDeadOk = !c.requiredDead?.length || c.requiredDead.every(name => isEntityDeadInState(state, name));
    const affOk = !c.minAffection?.length || c.minAffection.every(t => {
      const ch = findFemaleInState(state, t.name);
      return ch && !isCharacterDead(ch) && (ch.Affection ?? 0) >= t.value;
    });
    const corOk = !c.minCorruption?.length || c.minCorruption.every(t => {
      const ch = findFemaleInState(state, t.name);
      return ch && !isCharacterDead(ch) && (ch.Corruption ?? 0) >= t.value;
    });
    const aliveCharactersList = (state.Characters || []).filter(ch => ch && !isCharacterDead(ch));
    const aggAffOk = !c.minCharactersAffectionCount || (
      aliveCharactersList.filter(ch => (ch.Affection ?? 0) >= c.minCharactersAffectionCount!.value).length >= c.minCharactersAffectionCount.count
    );
    const aggCorOk = !c.minCharactersCorruptionCount || (
      aliveCharactersList.filter(ch => (ch.Corruption ?? 0) >= c.minCharactersCorruptionCount!.value).length >= c.minCharactersCorruptionCount.count
    );

    // Co-presence requirement: requiredPresentCharacters MUST be alive and currently with the protagonist
    // (Status === 'Active' OR explicitly accompanying/interacting in userInput or recent scene context).
    // Also automatically applies to romance_confession / corruption_submit target characters!
    const sceneContextBlob = `${userInput || ''}\n${String(recentContextText || '').slice(-600)}`;
    const implicitPresentTargets: string[] = [];
    if (
      (!c.requiredPresentCharacters || c.requiredPresentCharacters.length === 0) &&
      (ev.category === 'romance_confession' || ev.category === 'corruption_submit')
    ) {
      const primaryTarget = ev.attachedCharacter || c.minAffection?.[0]?.name || c.minCorruption?.[0]?.name;
      if (primaryTarget) implicitPresentTargets.push(primaryTarget);
    }
    const effectiveRequiredPresent =
      c.requiredPresentCharacters && c.requiredPresentCharacters.length > 0
        ? c.requiredPresentCharacters
        : implicitPresentTargets;
    const presentOk =
      effectiveRequiredPresent.length === 0 ||
      effectiveRequiredPresent.every((reqName) => {
        const ch = findFemaleInState(state, reqName);
        if (ch) {
          if (isCharacterDead(ch)) return false;
          if (/^(?:active|在线|在场)$/i.test(String(ch.Status || '').trim())) return true;
          return textMentionsAnyCharacter(sceneContextBlob, [ch.Name, ...(ch.Aliases || [])], state);
        }
        // Secondary character fallback: alive and mentioned in current scene/input
        if (isEntityDeadInState(state, reqName)) return false;
        return sceneContextBlob.includes(reqName);
      });

    const powerOk = c.minProtagonistPower === undefined || proPower >= c.minProtagonistPower;
    const charmOk = c.minCharm === undefined || proCharm >= c.minCharm;
    const intelOk = c.minIntelligence === undefined || proIntel >= c.minIntelligence;
    const staminaOk = c.minStamina === undefined || proStamina >= c.minStamina;
    const statusOk = c.minStatus === undefined || proStatus >= c.minStatus;
    const intelStatusOk = c.minIntelTimesStatus === undefined || intelTimesStatus >= c.minIntelTimesStatus;
    const moneyOk = c.minMoney === undefined || currentMoney >= c.minMoney;
    const itemsOk = !c.requiredItems?.length || c.requiredItems.every(reqItem => hasInventoryItem(state.Inventory || [], reqItem));
    const hasSpatialConstraint = Boolean(
      c.requiredLocationKeywords?.length ||
      c.targetLocationId ||
      c.targetCoords
    );
    const locOk = hasSpatialConstraint
      ? isLocationEquivalentMatch(ev, currentLocation, userInput, state)
      : true;
    const siteMatchedForBypass = isLocationEquivalentMatch(ev, currentLocation, userInput, state);

    // Check if an unabolished event's hostile agenda needs dynamic revision because host's affection jumped up
    const purposeBlob = `${ev.purpose || ''} ${ev.hiddenAgenda || ''} ${ev.summary}`;
    if (/(?:打压|刁难|陷害|下马威|算计|羞辱|退婚|教训|拆台|敌对)/.test(purposeBlob)) {
      const hostNames = [...(ev.attendees || []), ...(ev.involvedCharacters || []), ...(ev.handlerName ? [ev.handlerName] : [])];
      for (const hName of hostNames) {
        const hostChar = findFemaleInState(state, hName);
        if (hostChar && !isCharacterDead(hostChar)) {
          const curAff = Number(hostChar.Affection ?? 0);
          const initAff = Number(hostChar.Initial_Affection ?? 10);
          if (curAff >= 45 || curAff >= initAff + 18) {
            settlementBriefings.push(
              `[事件智能演化提醒] 未废除事件「${ev.title}」(${ev.id}) 原定目的偏向「${ev.purpose || '敌对打压'}」，但关联角色「${hostChar.Name}」当前好感已升至 ${curAff.toFixed(1)}（较初识+${(curAff - initAff).toFixed(1)}）。请务必通过 updatedEvents 更新该事件的 purpose / summary / outcomes，使她转为暗中偏袒、顺水推舟拉拢或暖心护短！`
            );
            break;
          }
        }
      }
    }

    // HARD GATES (NEVER skipped): stats, affection/corruption, group counts, items, presence, alive/dead, flags
    const hardGatesOk =
      reqFlagsOk && forbFlagsOk && reqDeadOk &&
      affOk && corOk && aggAffOk && aggCorOk && presentOk &&
      powerOk && charmOk && intelOk && staminaOk && statusOk && intelStatusOk && moneyOk && itemsOk;

    const engagedByInput = isProtagonistEventEngagedByInput(ev, userInput, recentContextText, state);

    // SOFT PATH 1: Early-arrival exploration tolerance for static site opportunities (never for timed assemblies/appointments or expired maxDay!)
    let effectiveDayOk = dayOk;
    const eqNotes: string[] = [];
    if (
      !dayOk &&
      hardGatesOk &&
      c.minDay !== undefined &&
      currentDay < c.minDay &&
      (c.maxDay === undefined || currentDay <= c.maxDay) &&
      isStaticSiteOpportunityEvent(ev) &&
      siteMatchedForBypass &&
      engagedByInput
    ) {
      effectiveDayOk = true;
      eqNotes.push(`主角提前抵达静态机缘地「${ev.location || currentLocation}」主动探索（豁免原定第${c.minDay}天起）`);
    }

    // SOFT PATH 2: Equivalent prerequisite substitution (e.g., already met 钟灵 via alternate path OR directly arrived at 无量玉璧 to seek 玉像/北冥神功)
    let effectiveReqEvOk = reqEvOk;
    let effectiveAnyEvOk = anyEvOk;
    let bypassedPreIds: string[] = [];
    if (
      (!reqEvOk || !anyEvOk) &&
      hardGatesOk &&
      effectiveDayOk &&
      clockWindowOk &&
      periodOk &&
      locOk
    ) {
      if (!reqEvOk) {
        const eqEval = evaluatePrerequisiteEquivalence({
          ev,
          unmetReqIds,
          poolById,
          state,
          userInput,
          recentContextText,
          locMatch: siteMatchedForBypass,
          engagedByInput,
        });
        if (eqEval.satisfied) {
          effectiveReqEvOk = true;
          bypassedPreIds = eqEval.bypassedIds;
          eqNotes.push(...eqEval.reasons);
        }
      }
      if (!anyEvOk && c.anyCompletedEvents?.length) {
        // Any single prerequisite equivalently satisfied unlocks anyCompletedEvents
        for (const candPreId of c.anyCompletedEvents) {
          const singleEval = evaluatePrerequisiteEquivalence({
            ev,
            unmetReqIds: [candPreId],
            poolById,
            state,
            userInput,
            recentContextText,
            locMatch: siteMatchedForBypass,
            engagedByInput,
          });
          if (singleEval.satisfied) {
            effectiveAnyEvOk = true;
            bypassedPreIds = Array.from(new Set([...bypassedPreIds, ...singleEval.bypassedIds]));
            eqNotes.push(...singleEval.reasons);
            break;
          }
        }
      }
    }

    const equivalentTriggerNote = eqNotes.length > 0 ? eqNotes.join('；') : undefined;
    const candidateEv: WorldEventNode = equivalentTriggerNote
      ? {
          ...ev,
          equivalentTriggerNote,
          bypassedPrerequisiteIds: bypassedPreIds.length > 0 ? bypassedPreIds : ev.bypassedPrerequisiteIds,
        }
      : ev;

    const fullyReadyBase =
      effectiveDayOk && clockWindowOk && periodOk && effectiveReqEvOk && effectiveAnyEvOk && hardGatesOk && locOk;

    const triggerMode = classifyEventTriggerMode(candidateEv);

    if (candidateEv.status === 'in_progress') {
      if (fullyReadyBase) {
        if (triggerMode === 'autonomous' || engagedByInput) {
          readyCandidates.push(candidateEv);
        } else {
          availableProtagonistEvents.push(candidateEv);
        }
      }
      updatedActive.push({ ...candidateEv, status: 'in_progress' });
      continue;
    }

    const isProbabilistic =
      candidateEv.eventArchetype === 'probabilistic_encounter' ||
      (candidateEv.triggerProbability !== undefined && candidateEv.triggerProbability > 0 && candidateEv.triggerProbability < 1);

    if (fullyReadyBase) {
      if (equivalentTriggerNote && (triggerMode === 'autonomous' || engagedByInput)) {
        settlementBriefings.push(
          `[等效路径放行·需按实情改写事件描述] 事件「${candidateEv.title}」(${candidateEv.id}) 在全部硬条件满足的前提下通过等效路径放行（依据：${equivalentTriggerNote}）。请严格顺着本轮真实经过演绎（严禁生搬硬套未发生的原定桥段），并在推进/完结时通过 completedEventResolutions.summary 或 updatedEvents.summary 按实际发生过程改写该事件描述！`
        );
      }
      if (triggerMode === 'protagonist_dialogue') {
        // Protagonist-dialogue events NEVER auto-trigger or auto-complete on unrelated turns!
        // They only enter triggeredEvents when the player's main-dialogue input actually engages them.
        if (engagedByInput) {
          readyCandidates.push(candidateEv);
          updatedActive.push({ ...candidateEv, status: 'in_progress' });
        } else {
          const waitStatus: WorldEventStatus = candidateEv.hiddenUntilReady ? 'latent' : 'foreshadowed';
          const waitNode = { ...candidateEv, status: waitStatus };
          availableProtagonistEvents.push(waitNode);
          if (!candidateEv.hiddenUntilReady) foreshadowedEvents.push(waitNode);
          updatedActive.push(waitNode);
        }
      } else if (isProbabilistic) {
        const prob = Math.max(0.05, Math.min(1, Number(candidateEv.triggerProbability ?? 0.45)));
        const roll = evalOptions?.rollFn ? evalOptions.rollFn() : Math.random();
        const stampedEv = { ...candidateEv, lastRolledTurnKey: turnStamp };
        if (roll <= prob) {
          readyCandidates.push(stampedEv);
          updatedActive.push({ ...stampedEv, status: c.continuous ? 'in_progress' : 'foreshadowed' });
        } else {
          const missStatus: WorldEventStatus = candidateEv.hiddenUntilReady ? 'latent' : 'foreshadowed';
          const missNode = { ...stampedEv, status: missStatus };
          if (!candidateEv.hiddenUntilReady) foreshadowedEvents.push(missNode);
          updatedActive.push(missNode);
          settlementBriefings.push(
            `[地点偶遇未触发] 主角处于「${candidateEv.title}」对应的地点与时间段内，但本轮概率判定（触发率 ${Math.round(prob * 100)}%）未偶遇目标，请勿强行撞见对方。`
          );
        }
      } else {
        // Autonomous world/background event (e.g., drug R&D milestone, Demon King invasion) -> auto-triggers immediately!
        readyCandidates.push(candidateEv);
        updatedActive.push({ ...candidateEv, status: c.continuous ? 'in_progress' : 'foreshadowed' });
      }
    } else {
      const dayNear = c.minDay !== undefined && currentDay >= c.minDay - 2 && (c.maxDay === undefined || currentDay <= c.maxDay);
      const affNear = Boolean(
        c.minAffection?.length &&
        c.minAffection.some(t => {
          const ch = findFemaleInState(state, t.name);
          return ch && !isCharacterDead(ch) && (ch.Affection ?? 0) >= Math.max(10, t.value * 0.65);
        })
      );
      const corNear = Boolean(
        c.minCorruption?.length &&
        c.minCorruption.some(t => {
          const ch = findFemaleInState(state, t.name);
          return ch && !isCharacterDead(ch) && (ch.Corruption ?? 0) >= Math.max(10, t.value * 0.65);
        })
      );
      const upstreamReady =
        (c.requiredCompletedEvents?.length && c.requiredCompletedEvents.every(id => completedIds.has(id))) ||
        (c.anyCompletedEvents?.length && c.anyCompletedEvents.some(id => completedIds.has(id)));

      const aggNear = Boolean(
        (c.minCharactersAffectionCount &&
          aliveCharactersList.filter(ch => (ch.Affection ?? 0) >= c.minCharactersAffectionCount!.value).length >= Math.max(1, Math.ceil(c.minCharactersAffectionCount.count * 0.6))) ||
        (c.minCharactersCorruptionCount &&
          aliveCharactersList.filter(ch => (ch.Corruption ?? 0) >= c.minCharactersCorruptionCount!.value).length >= Math.max(1, Math.ceil(c.minCharactersCorruptionCount.count * 0.6)))
      );

      const locationOrPresencePendingOnly =
        dayOk && periodOk && reqEvOk && anyEvOk && reqFlagsOk && forbFlagsOk && reqDeadOk &&
        affOk && corOk && aggAffOk && aggCorOk && powerOk && charmOk && intelOk && staminaOk && statusOk && intelStatusOk && moneyOk && itemsOk && (!locOk || !presentOk);

      const isHiddenLocked = Boolean(ev.hiddenUntilReady) || ev.eventArchetype === 'character_personal_arc';
      const isNear = !isHiddenLocked && Boolean(ev.foreshadowHint || ev.eventArchetype === 'appointment') &&
        (locationOrPresencePendingOnly || upstreamReady || dayNear || affNear || corNear || aggNear || ev.isDynamic);
      const nextStatus: WorldEventStatus = isNear ? 'foreshadowed' : 'latent';
      const nextNode = { ...ev, status: nextStatus };
      if (nextStatus === 'foreshadowed' && !ev.hiddenUntilReady) foreshadowedEvents.push(nextNode);
      updatedActive.push(nextNode);
    }
  }

  // Synthesize Daily Routine & Ad-Hoc Arbitrations
  const adHoc = evaluateDailyRoutineAndAdHocEvents(state, userInput, recentContextText);
  for (const n of adHoc.nodes) {
    if (!readyCandidates.some(x => x.id === n.id)) {
      readyCandidates.push(n);
      updatedActive.push(n);
    }
  }
  settlementBriefings.push(...adHoc.notes);

  // Also preview delayed_operation expected yields in settlementBriefings so narrative matches exact RMB/amount
  for (const cand of readyCandidates) {
    if (cand.eventArchetype === 'delayed_operation' && cand.outcomes?.onSuccess?.moneyScaleRule) {
      const est = computeDelayedOperationYield(state, cand, cand.outcomes.onSuccess.moneyScaleRule);
      settlementBriefings.push(`[延迟调度结算预告] 「${cand.title}」由「${est.handlerLabel}」经办（${est.scaleNote}，核算系数×${est.ratio}），本轮到位资金按 **¥${est.amount.toLocaleString()}** 写入存档与正文！`);
    }
  }

  // Pass 3: Multi-event Phased Simultaneous Trigger Ordering & Scene Conflict Guard
  const adHocReady = readyCandidates.filter(c => c.eventArchetype === 'ad_hoc_arbitration' && c.isDynamic);
  const regularReady = readyCandidates.filter(c => !(c.eventArchetype === 'ad_hoc_arbitration' && c.isDynamic));

  regularReady.sort((a, b) => {
    const protEngagedDiff =
      Number(classifyEventTriggerMode(b) === 'protagonist_dialogue') -
      Number(classifyEventTriggerMode(a) === 'protagonist_dialogue');
    if (protEngagedDiff !== 0) return protEngagedDiff;
    const phaseDiff = getCausalPhaseOrder(a) - getCausalPhaseOrder(b);
    if (phaseDiff !== 0) return phaseDiff;
    const dynDiff = Number(Boolean(b.isDynamic)) - Number(Boolean(a.isDynamic));
    if (dynDiff !== 0) return dynDiff;
    const prioDiff = (b.priority || 50) - (a.priority || 50);
    if (prioDiff !== 0) return prioDiff;
    return (a.conditions?.maxDay ?? 9999) - (b.conditions?.maxDay ?? 9999);
  });

  const selectedRegular: WorldEventNode[] = [];
  const chosenMutex = new Set<string>();
  const phaseCounts = { 1: 0, 2: 0, 3: 0, 4: 0 };
  let lockedRemoteLocation = '';
  const regularBudget = Math.max(1, 3 - adHocReady.length);

  for (const cand of regularReady) {
    if (cand.mutexGroup && chosenMutex.has(cand.mutexGroup) && !hasHarmonyBypassForMutex(cand, flags)) {
      continue;
    }
    const phase = getCausalPhaseOrder(cand) as 1 | 2 | 3 | 4;
    const maxPhase1 = adHocReady.length > 0 ? 1 : 2;
    if (phase === 1 && phaseCounts[1] >= maxPhase1) continue;
    if (phase === 2 && phaseCounts[2] >= 1) continue;
    if (phase === 3 && phaseCounts[3] >= 1) continue;
    if (phase === 4 && phaseCounts[4] >= 1) continue;

    const candLocKws = cand.conditions?.requiredLocationKeywords || [];
    if (candLocKws.length > 0 && !candLocKws.some(kw => currentLocation.includes(kw))) {
      const candKey = candLocKws[0];
      if (lockedRemoteLocation && lockedRemoteLocation !== candKey) continue;
      lockedRemoteLocation = candKey;
    }

    phaseCounts[phase]++;
    selectedRegular.push(cand);
    if (cand.mutexGroup) chosenMutex.add(cand.mutexGroup);
    if (selectedRegular.length >= regularBudget) break;
  }

  const combinedTriggered = [...selectedRegular, ...adHocReady.slice(0, 2)];
  combinedTriggered.sort((a, b) => {
    const phaseDiff = getCausalPhaseOrder(a) - getCausalPhaseOrder(b);
    if (phaseDiff !== 0) return phaseDiff;
    return (b.priority || 50) - (a.priority || 50);
  });

  const matchedChoiceByEventId: Record<string, WorldEventChoice> = {};
  const triggeredEvents: WorldEventNode[] = combinedTriggered.map((cand, idx) => {
    if (cand.choices?.length) {
      const matched = matchEventChoice(cand, userInput);
      if (matched) {
        const choiceItemsOk =
          !matched.requiredItems?.length ||
          matched.requiredItems.every((ri) => hasInventoryItem(state.Inventory || [], ri));
        if (choiceItemsOk) {
          matchedChoiceByEventId[cand.id] = matched;
          settlementBriefings.push(`[事件分支抉择命中] 事件「${cand.title}」命中分支选项【${matched.label}】(${matched.id})，请按该分支后果推进并结算！`);
        } else {
          settlementBriefings.push(`[事件分支物品不足] 玩家意向指向分支【${matched.label}】，但背包缺少必要道具（${matched.requiredItems?.join('、')}），请按缺少关键道具受阻演绎。`);
        }
      }
    }
    const isProtagonistGated = classifyEventTriggerMode(cand) === 'protagonist_dialogue';
    return {
      ...cand,
      status: (cand.status === 'in_progress' || cand.conditions?.continuous || isProtagonistGated) ? 'in_progress' : 'triggered',
      triggeredDay: cand.triggeredDay ?? currentDay,
      sequenceOrder: idx + 1,
    };
  });

  const triggeredMap = new Map(triggeredEvents.map(e => [e.id, e]));
  const finalActiveEvents = updatedActive.map(ev => {
    const picked = triggeredMap.get(ev.id);
    return picked
      ? {
          ...ev,
          status: picked.status,
          triggeredDay: picked.triggeredDay,
          sequenceOrder: picked.sequenceOrder,
          equivalentTriggerNote: picked.equivalentTriggerNote ?? ev.equivalentTriggerNote,
          bypassedPrerequisiteIds: picked.bypassedPrerequisiteIds ?? ev.bypassedPrerequisiteIds,
        }
      : ev;
  });

  for (const cand of readyCandidates) {
    if (!triggeredMap.has(cand.id) && !cand.hiddenUntilReady && !foreshadowedEvents.some(f => f.id === cand.id)) {
      foreshadowedEvents.unshift({ ...cand, status: cand.status === 'in_progress' ? 'in_progress' : 'foreshadowed' });
    }
  }

  return {
    activeEvents: finalActiveEvents,
    triggeredEvents,
    availableProtagonistEvents: availableProtagonistEvents.slice(0, 8),
    foreshadowedEvents: foreshadowedEvents.slice(0, 8),
    newlyAbolishedEvents,
    newlyCompletedEvents,
    timedOutAppointments,
    matchedChoiceByEventId,
    settlementBriefings,
  };
}

export function formatEventContextForAI(
  evalRes: EventPreTurnEvaluation,
  state: GameState,
  loreBudgetChars: number = 3200
): string {
  const lore = (state.World_Lore || '').trim();
  const loreSlice = lore
    ? (lore.length > loreBudgetChars ? `${lore.slice(0, loreBudgetChars)}\n...（世界观余下略）` : lore)
    : '（暂无额外世界观文本）';

  const completedHist = (state.Completed_Events || [])
    .concat(evalRes.newlyCompletedEvents || [])
    .slice(-15)
    .map(e => {
      const outcomeLabel =
        e.resolutionOutcome === 'bypassed'
          ? '·变体等效绕行(未按原脚本经过)'
          : e.resolutionOutcome
            ? `·${e.resolutionOutcome}`
            : '';
      return `- [${e.id}] ${e.title}（第${e.completedDay || '?'}天${outcomeLabel}）：${e.resolutionOutcome === 'bypassed' ? e.summary : (e.resolutionEffectSummary ? `${e.summary}｜结果：${e.resolutionEffectSummary}` : e.summary)}`;
    })
    .join('\n') || '暂无';

  const scaleLabel = (s?: WorldEventScale): string =>
    s === 'large' ? '大型事件' : s === 'medium' ? '中型事件' : s === 'small' ? '小型事件' : '';

  const formatRichMeta = (e: WorldEventNode): string => {
    const parts: string[] = [];
    const scl = scaleLabel(e.scale);
    if (scl) parts.push(`规模:${scl}`);
    if (e.parentEventId) parts.push(`母事件:${e.parentEventId}`);
    if (e.attachedCharacter) parts.push(`专属人物:${e.attachedCharacter}`);
    const tw = formatEventClockWindow(e);
    if (tw) parts.push(`精准时间:${tw}`);
    if (e.triggerProbability !== undefined && e.triggerProbability < 1) {
      parts.push(`偶遇概率:${Math.round(e.triggerProbability * 100)}%`);
    }
    if (e.location) {
      const coordTag = e.locationCoords && state.Current_Coords
        ? `(坐标(${Math.round(e.locationCoords.x)},${Math.round(e.locationCoords.y)},${Math.round(e.locationCoords.z)}m)｜距主角${formatDistanceMeters(distance3D(e.locationCoords, state.Current_Coords))})`
        : '';
      parts.push(`地点:${e.location}${coordTag}`);
    }
    if (e.attendees?.length) parts.push(`参与人物:${e.attendees.join('、')}`);
    else if (e.involvedCharacters?.length) parts.push(`涉及人物:${e.involvedCharacters.join('、')}`);
    if (e.handlerName) parts.push(`经办:${e.handlerName}`);
    if (e.purpose) parts.push(`目的:${e.purpose}`);
    if (e.hiddenAgenda) parts.push(`潜在暗线:${e.hiddenAgenda}`);
    if (e.conditions?.requiredItems?.length) parts.push(`必备物品:${e.conditions.requiredItems.join('、')}`);
    const statReqs: string[] = [];
    if (e.conditions?.minCharm !== undefined) statReqs.push(`魅力≥${e.conditions.minCharm}`);
    if (e.conditions?.minIntelligence !== undefined) statReqs.push(`智力≥${e.conditions.minIntelligence}`);
    if (e.conditions?.minIntelTimesStatus !== undefined) statReqs.push(`智力×状态系数≥${e.conditions.minIntelTimesStatus}`);
    if (e.conditions?.minStamina !== undefined) statReqs.push(`精力≥${e.conditions.minStamina}`);
    if (e.conditions?.minStatus !== undefined) statReqs.push(`状态≥${e.conditions.minStatus}`);
    if (statReqs.length > 0) parts.push(`属性要求:${statReqs.join('/')}`);
    if (e.potentialIncidents?.length) parts.push(`可能突发:${e.potentialIncidents.join('；')}`);
    if (e.progressPercent !== undefined || e.progressNote) {
      parts.push(`进行进度:${e.progressPercent !== undefined ? `${e.progressPercent}% ` : ''}${e.progressNote || ''}`.trim());
    }
    if (e.mutexGroup) parts.push(`互斥组:${e.mutexGroup}`);
    return parts.join('｜');
  };

  const triggeredText = (evalRes.triggeredEvents || []).length > 0
    ? evalRes.triggeredEvents
        .slice()
        .sort((a, b) => (a.sequenceOrder ?? 99) - (b.sequenceOrder ?? 99))
        .map(e => {
          const seq = e.sequenceOrder ? `序号#${e.sequenceOrder}｜` : '';
          const arch = e.eventArchetype ? `原型=${e.eventArchetype}｜` : '';
          const modeTag = classifyEventTriggerMode(e) === 'autonomous'
            ? '【世界/后台自主发生】'
            : '【主角正面交互事件—须在正文实际演完结果才可结案】';
          const meta = formatRichMeta(e);
          const eqLine = e.equivalentTriggerNote
            ? `\n  ⚡等效替代触发：${e.equivalentTriggerNote}（严禁生搬原模板未发生桥段，须顺本轮实际剧情演绎并改写该事件 summary！）`
            : '';
          const choicesLine = e.choices?.length
            ? `\n  可选分支: ${e.choices.map(ch => `[${ch.id}:${ch.label}]`).join(' / ')}${evalRes.matchedChoiceByEventId?.[e.id] ? ` → 本轮已命中【${evalRes.matchedChoiceByEventId[e.id].label}】` : ''}`
            : '';
          return `- ${modeTag} [${seq}ID=${e.id}｜${arch}类别=${e.category}${meta ? `｜${meta}` : ''}] **${e.title}**：${e.summary}${eqLine}${choicesLine}`;
        })
        .join('\n')
    : '本轮暂无强制因果事件触发（玩家自由日常探索/攻略中，可顺应近期伏笔或回应玩家自身行动）。';

  const availableProtList = (evalRes.availableProtagonistEvents || []).filter(
    e => !(evalRes.triggeredEvents || []).some(te => te.id === e.id)
  );
  const availableProtText = availableProtList.length > 0
    ? `\n【条件已就绪、但须主角在主界面正面对话触发的事件（严禁自动完成！仅可在玩家主动推进时发生）】\n${availableProtList
        .slice(0, 6)
        .map(e => `- [ID=${e.id}｜${formatRichMeta(e)}] **${e.title}**：${e.summary}`)
        .join('\n')}\n`
    : '';

  const ongoingEvents = (evalRes.activeEvents || []).filter(
    e => e.status === 'in_progress' && !(evalRes.triggeredEvents || []).some(te => te.id === e.id)
  );
  const ongoingText = ongoingEvents.length > 0
    ? `\n【持续进行中事件（In-Progress — 随日常对话持续更新进度、人员、或因请假/好感改变调整条件）】\n${ongoingEvents
        .slice(0, 8)
        .map(e => `- [ID=${e.id}｜${formatRichMeta(e)}] **${e.title}**：${e.summary}`)
        .join('\n')}\n`
    : '';

  const briefingText = (evalRes.settlementBriefings || []).length > 0
    ? `\n【本轮预结算裁决、动态演化提醒与日常/失约简报（必须严格反映在剧情与事件更新中！）】\n${evalRes.settlementBriefings.map(b => `- ${b}`).join('\n')}\n`
    : '';

  const foreshadowText = (evalRes.foreshadowedEvents || [])
    .filter(e => !(e.hiddenUntilReady && e.status === 'latent') && !availableProtList.some(a => a.id === e.id))
    .length > 0
    ? evalRes.foreshadowedEvents
        .filter(e => !(e.hiddenUntilReady && e.status === 'latent') && !availableProtList.some(a => a.id === e.id))
        .slice(0, 6)
        .map(e => {
          const meta = formatRichMeta(e);
          return `- [ID=${e.id}${meta ? `｜${meta}` : ''}] ${e.title}｜暗线前兆：${e.foreshadowHint || e.summary.slice(0, 75)}`;
        }).join('\n')
    : '暂无即将临近的暗流前兆。';

  const activeFlags = Object.entries(state.Plot_Flags || {})
    .filter(([k, v]) => v && !k.startsWith('Weather_') && k !== 'Plot_Turns_On_Node' && k !== 'Last_Sleep_Total_Min' && k !== 'Last_Fatigue_Warn_Min')
    .slice(0, 20)
    .map(([k, v]) => `${k}=${JSON.stringify(v)}`)
    .join(', ');

  return `【世界观设定基石（World_Lore）】
${loreSlice}

【已激活事件/状态标记（Plot_Flags）】
${activeFlags || '暂无'}

【已发生事件历史（Completed_Events，绝不可吃书重复发生）】
${completedHist}
${briefingText}${ongoingText}
【本轮已触发事件（世界自主事件自动发生；主角正面交互事件须在正文实打实演完结果才可结案）】
${triggeredText}
${availableProtText}
【暗流前兆线索（Foreshadowed — 包含未来晚宴/约定/潜在方案，可按好感度与剧情发展用 updatedEvents 动态修正未废除事件的细节！）】
${foreshadowText}`;
}

export interface MainDialogueTempZone {
  fixedState: GameState;
  userInput: string;
  recentInteractions: string;
  narrativeMode: NarrativeEngineMode;
  eventImmersive: boolean;
  modes: {
    heartbeatMode: boolean;
    longTextMode: boolean;
    uncensoredMode: boolean;
    plotMode: boolean;
    realityMode: boolean;
    plotSpeed: number;
    writingStyle: string;
    customWritingStyle: string;
    writingStyleInstruction: string;
  };
  weatherResult: {
    weather: string;
    changed: boolean;
    minutesSinceChange: number;
    nextWeatherTimestamp: number;
  };
  eventEvaluation: EventPreTurnEvaluation;
  unownedItemWarnings: UnownedItemWarning[];
  selectedEventChoices: Array<{ eventId: string; choiceId: string }>;
  completedEventUpdates: Array<{ id: string; outcome?: WorldEventResolutionOutcome; summary?: string }>;
  bypassedEventUpdates: Array<{ id: string; reason: string; summary?: string }>;
  abolishedEventUpdates: Array<{ id: string; reason: string }>;
  updatedEventPatches: Array<{
    id: string;
    status?: WorldEventStatus;
    summary?: string;
    purpose?: string;
    hiddenAgenda?: string;
    location?: string;
    timeWindowText?: string;
    attendees?: string[];
    potentialIncidents?: string[];
    progressNote?: string;
    progressPercent?: number;
    dueHour?: number;
    dueMinute?: number;
    startHour?: number;
    startMinute?: number;
    endHour?: number;
    endMinute?: number;
    minDay?: number;
    maxDay?: number;
    continuous?: boolean;
    outcomes?: WorldEventOutcomes;
  }>;
  newDynamicEvents: WorldEventNode[];
  grantedFlags: string[];
  refinedContext: string;
  novelPlotDetails: string;
  powerSystemEnabled: boolean;
  combatKeywordsMatched: boolean;
  framework200: string;
  characterStatusUpdates: Record<string, string>;
  secondaryStatusUpdates: Record<string, string>;
  aliasMerges: Array<{
    existingName: string;
    role: 'female' | 'secondary';
    canonicalName?: string;
    newAlias?: string;
    updatedIdentity?: string;
  }>;
  newRomanceableFemales: Character[];
  newSecondaryCharacters: SecondaryCharacter[];
  deathEvents: Record<string, { dead: boolean; reason: string; role?: 'female' | 'secondary' }>;
  revivalDecisions: Record<string, { allowed: boolean; reason: string }>;
  relationshipLeaps: VerifiedRelationshipLeap[];
  itemAuditResult?: {
    hallucinatedItems: string[];
    repairedNarrative?: string;
    discoveredItems: InventoryItem[];
    removedItems: string[];
    notes: string[];
  };
  newFactEntries: string[];
  narrative: string;
  options: Array<{ id: string; text: string }>;
  rawSaveData: any;
  resolvedLocation?: string;
  worldZones: WorldZone[];
  worldLocations: WorldLocation[];
  currentLocationId: string;
  currentCoords: Coords3D;
  plannedMoveTarget?: {
    movedToLocation?: string;
    travelMode?: TravelMode;
    estimatedTravelMinutes?: number;
  };
  resolvedTimeOverride?: {
    targetDayOffset?: number;
    targetHour?: number;
    targetMinute?: number;
    estimatedTotalMinutes?: number;
    hasExplicitEndClock?: boolean;
    hasExplicitDayJump?: boolean;
  };
  finalMinutesElapsed: number;
  nextPlotIndex: number;
  nextPlotTransition200: string;
  worldSettingProfile: WorldSettingProfile;
  worldFestivals: WorldFestival[];
  weeklySchedule: WeeklyScheduleItem[];
  pendingScheduleUpdates: RoutineDialogueUpdateInput[];
  pendingAppointmentMutations: AppointmentMutationInput[];
  pendingNewContacts: string[];
  pendingNewFestivals: WorldFestival[];
  pendingFactLocks: Array<Partial<WorldFactLock>>;
  pendingSecretReveals: Array<{ characterName: string; evidence?: string }>;
  pendingAgendaUpdates: Array<{ characterName: string; newStage: string }>;
  auditLog: string[];
}

export const normalizeStatus = (status?: string): string => {
  const s = String(status || '').trim().toLowerCase();
  if (
    s === 'dead' ||
    s === 'deceased' ||
    s === '死亡' ||
    s === '已故' ||
    s === '阵亡' ||
    s === '殒命' ||
    s === '身亡' ||
    s === '去世'
  ) {
    return 'Dead';
  }
  if (s === 'busy' || s === '忙碌') return 'Busy';
  if (
    s === 'active' ||
    s === 'online' ||
    s === 'available' ||
    s === '在场' ||
    s === '在线' ||
    s === '主线'
  ) {
    return 'Active';
  }
  return 'Offline';
};

export function deduplicateGameRoster(
  protagonistName: string,
  protagonistAliases: string[] | undefined,
  characters: Character[],
  secondaryCharacters: SecondaryCharacter[],
  protagonistObj?: { Name?: string; Aliases?: string[]; Identity?: string; Bio?: string }
): { characters: Character[]; secondaryCharacters: SecondaryCharacter[] } {
  const proEntity = protagonistObj || { Name: protagonistName, Aliases: protagonistAliases };

  // 1. Deduplicate romanceable female Characters by Name + Aliases overlap & strictly exclude Protagonist
  const dedupedFemales: Character[] = [];
  const femaleKeyToIdx = new Map<string, number>();

  for (const rawChar of characters || []) {
    if (!rawChar || !rawChar.Name) continue;
    const cName = String(rawChar.Name).trim();
    if (!cName) continue;
    if (isSameAsProtagonist(rawChar, proEntity)) continue;
    const cKeys = getEntityKeySet(rawChar);

    let matchIdx: number | undefined;
    for (const k of cKeys) {
      if (femaleKeyToIdx.has(k)) {
        matchIdx = femaleKeyToIdx.get(k);
        break;
      }
    }

    if (matchIdx !== undefined) {
      const prev = dedupedFemales[matchIdx];
      const mergedAliases = mergeUniqueStrings(
        [...(prev.Aliases || []), ...(prev.Name !== cName ? [cName] : [])],
        rawChar.Aliases
      ).filter((a) => normEntityKey(a) !== normEntityKey(prev.Name));
      const mergedDead = isCharacterDead(prev) || isCharacterDead(rawChar);
      dedupedFemales[matchIdx] = {
        ...prev,
        Aliases: mergedAliases,
        Identity: (rawChar.Identity && rawChar.Identity.length > (prev.Identity || '').length) ? rawChar.Identity : prev.Identity,
        Bio: (rawChar.Bio && rawChar.Bio.length > (prev.Bio || '').length) ? rawChar.Bio : prev.Bio,
        Appearance: (rawChar.Appearance && rawChar.Appearance.length > (prev.Appearance || '').length) ? rawChar.Appearance : prev.Appearance,
        Outfit: (rawChar.Outfit && rawChar.Outfit.length > (prev.Outfit || '').length) ? rawChar.Outfit : prev.Outfit,
        Affection: Math.max(prev.Affection ?? 0, rawChar.Affection ?? 0),
        Corruption: Math.max(prev.Corruption ?? 0, rawChar.Corruption ?? 0),
        Known_Secrets: mergeUniqueStrings(prev.Known_Secrets, rawChar.Known_Secrets),
        Important_Experiences: mergeUniqueStrings(prev.Important_Experiences, rawChar.Important_Experiences),
        Inter_Relationships: { ...(prev.Inter_Relationships || {}), ...(rawChar.Inter_Relationships || {}) },
        Status: mergedDead ? 'Dead' : prev.Status,
        IsDead: mergedDead,
        Death_Reason: prev.Death_Reason || rawChar.Death_Reason,
        Dead_At_Day: prev.Dead_At_Day ?? rawChar.Dead_At_Day,
      };
      for (const k of getEntityKeySet(dedupedFemales[matchIdx])) {
        femaleKeyToIdx.set(k, matchIdx);
      }
    } else {
      const idx = dedupedFemales.length;
      const cleanChar: Character = {
        ...rawChar,
        Name: cName,
        Aliases: mergeUniqueStrings(rawChar.Aliases).filter((a) => normEntityKey(a) !== normEntityKey(cName)),
      };
      dedupedFemales.push(cleanChar);
      for (const k of getEntityKeySet(cleanChar)) {
        femaleKeyToIdx.set(k, idx);
      }
    }
  }

  // 2. Scrub any SecondaryCharacter overlapping Protagonist OR any Female Character (by Name + Aliases)
  // and merge internal duplicates within SecondaryCharacters
  const dedupedSecondary: SecondaryCharacter[] = [];
  const secKeyToIdx = new Map<string, number>();

  for (const sc of secondaryCharacters || []) {
    if (!sc || !sc.Name) continue;
    const scName = String(sc.Name).trim();
    if (!scName) continue;
    if (isSameAsProtagonist(sc, proEntity)) continue;
    const scKeys = getEntityKeySet(sc);

    let collidedFemaleIdx: number | undefined;
    for (const k of scKeys) {
      if (femaleKeyToIdx.has(k)) {
        collidedFemaleIdx = femaleKeyToIdx.get(k);
        break;
      }
    }
    if (collidedFemaleIdx !== undefined) {
      // Absorb secondary alias/identity/dead info onto the female Character, then delete secondary duplicate
      const targetFemale = dedupedFemales[collidedFemaleIdx];
      const extraAliases = [scName, ...(sc.Aliases || [])].filter((a) => normEntityKey(a) !== normEntityKey(targetFemale.Name));
      targetFemale.Aliases = mergeUniqueStrings(targetFemale.Aliases, extraAliases);
      if (!targetFemale.Identity && sc.Identity) targetFemale.Identity = sc.Identity;
      if (isCharacterDead(sc) && !isCharacterDead(targetFemale)) {
        targetFemale.Status = 'Dead';
        targetFemale.IsDead = true;
        targetFemale.Death_Reason = targetFemale.Death_Reason || sc.Death_Reason;
        targetFemale.Dead_At_Day = targetFemale.Dead_At_Day ?? sc.Dead_At_Day;
      }
      for (const k of getEntityKeySet(targetFemale)) {
        femaleKeyToIdx.set(k, collidedFemaleIdx);
      }
      continue;
    }

    let existingSecIdx: number | undefined;
    for (const k of scKeys) {
      if (secKeyToIdx.has(k)) {
        existingSecIdx = secKeyToIdx.get(k);
        break;
      }
    }

    if (existingSecIdx !== undefined) {
      const prevSec = dedupedSecondary[existingSecIdx];
      const mergedDead = isCharacterDead(prevSec) || isCharacterDead(sc);
      const mergedAliases = mergeUniqueStrings(
        [...(prevSec.Aliases || []), ...(prevSec.Name !== scName ? [scName] : [])],
        sc.Aliases
      ).filter((a) => normEntityKey(a) !== normEntityKey(prevSec.Name));
      dedupedSecondary[existingSecIdx] = {
        ...prevSec,
        Aliases: mergedAliases,
        Identity: (sc.Identity && sc.Identity.length > (prevSec.Identity || '').length) ? sc.Identity : prevSec.Identity,
        Bio: (sc.Bio && sc.Bio.length > (prevSec.Bio || '').length) ? sc.Bio : prevSec.Bio,
        Status: mergedDead ? 'Dead' : prevSec.Status,
        IsDead: mergedDead,
        Death_Reason: prevSec.Death_Reason || sc.Death_Reason,
        Dead_At_Day: prevSec.Dead_At_Day ?? sc.Dead_At_Day,
      };
      for (const k of getEntityKeySet(dedupedSecondary[existingSecIdx])) {
        secKeyToIdx.set(k, existingSecIdx);
      }
    } else {
      const idx = dedupedSecondary.length;
      const cleanSec: SecondaryCharacter = {
        ...sc,
        Name: scName,
        Aliases: mergeUniqueStrings(sc.Aliases).filter((a) => normEntityKey(a) !== normEntityKey(scName)),
      };
      dedupedSecondary.push(cleanSec);
      for (const k of getEntityKeySet(cleanSec)) {
        secKeyToIdx.set(k, idx);
      }
    }
  }

  return {
    characters: dedupedFemales,
    secondaryCharacters: dedupedSecondary,
  };
}

const round1 = (val: any, fallback = 0): number => {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.round(n * 10) / 10;
};

const sanitizeInterRelationships = (
  prevRels: Record<string, string> | undefined,
  deltaRels: any
): Record<string, string> => {
  const result: Record<string, string> = { ...(prevRels || {}) };
  if (!deltaRels || typeof deltaRels !== 'object') {
    for (const k of Object.keys(result)) {
      if (!result[k] || result[k].trim().length === 0) result[k] = '无';
    }
    return result;
  }

  const entries: Array<[string, string]> = Array.isArray(deltaRels)
    ? deltaRels
        .filter((x: any) => x && (x.CharacterName || x.Name))
        .map((x: any) => [String(x.CharacterName || x.Name).trim(), String(x.Relation || x.Relationship || '认识').trim()])
    : Object.entries(deltaRels).map(([k, v]) => [String(k).trim(), String(v || '').trim()]);

  for (const [k, rawV] of entries) {
    if (!k) continue;
    let v = rawV;
    if (!v || v === '无关系' || v === '没有') v = '无';
    // Prevent lazy single-character labels except valid "无"
    if (v.length === 1 && v !== '无') {
      v = result[k] && result[k].length > 1 ? result[k] : `${v}系关系`;
    }
    result[k] = v;
  }

  for (const k of Object.keys(result)) {
    if (!result[k]) result[k] = '无';
  }
  return result;
};

export interface RelationshipLeapRule {
  label: string;
  flagPrefix: string;
  minAffection: number;
  minCorruption: number;
  defaultAffectionDelta: number;
  minAffectionDelta: number;
  maxAffectionDelta: number;
  defaultCorruptionDelta: number;
  minCorruptionDelta: number;
  maxCorruptionDelta: number;
  requiresRealCostOrSacrifice?: boolean;
  allowRepeat?: boolean;
}

export const RELATIONSHIP_LEAP_RULES: Record<RelationshipLeapType, RelationshipLeapRule> = {
  become_couple: {
    label: '正式确定恋爱/伴侣关系',
    flagPrefix: 'Leap_Couple_',
    minAffection: 38,
    minCorruption: 0,
    defaultAffectionDelta: 20,
    minAffectionDelta: 14,
    maxAffectionDelta: 24,
    defaultCorruptionDelta: 0,
    minCorruptionDelta: 0,
    maxCorruptionDelta: 4,
  },
  major_rescue_or_sacrifice: {
    label: '生死救赎/倾力挽救挚亲危机',
    flagPrefix: 'Leap_Rescue_',
    minAffection: 10,
    minCorruption: 0,
    defaultAffectionDelta: 20,
    minAffectionDelta: 14,
    maxAffectionDelta: 25,
    defaultCorruptionDelta: 0,
    minCorruptionDelta: 0,
    maxCorruptionDelta: 5,
    requiresRealCostOrSacrifice: true,
  },
  secret_burden_shared: {
    label: '坦诚交付身家性命/重大秘密共担',
    flagPrefix: 'Leap_Secret_',
    minAffection: 22,
    minCorruption: 0,
    defaultAffectionDelta: 15,
    minAffectionDelta: 10,
    maxAffectionDelta: 20,
    defaultCorruptionDelta: 0,
    minCorruptionDelta: 0,
    maxCorruptionDelta: 5,
  },
  master_submission_oath: {
    label: '彻底臣服认主/主仆契约成立',
    flagPrefix: 'Leap_Submit_',
    minAffection: 0,
    minCorruption: 32,
    defaultAffectionDelta: 5,
    minAffectionDelta: 0,
    maxAffectionDelta: 10,
    defaultCorruptionDelta: 20,
    minCorruptionDelta: 15,
    maxCorruptionDelta: 25,
  },
  deep_boundary_breakthrough: {
    label: '核心底线突破/绝对隐私交付',
    flagPrefix: 'Leap_Boundary_',
    minAffection: 20,
    minCorruption: 18,
    defaultAffectionDelta: 4,
    minAffectionDelta: 0,
    maxAffectionDelta: 8,
    defaultCorruptionDelta: 16,
    minCorruptionDelta: 12,
    maxCorruptionDelta: 20,
  },
  major_betrayal_or_heartbreak: {
    label: '严重背叛/决裂性重创',
    flagPrefix: 'Leap_Betrayal_',
    minAffection: 0,
    minCorruption: 0,
    defaultAffectionDelta: -22,
    minAffectionDelta: -30,
    maxAffectionDelta: -14,
    defaultCorruptionDelta: 0,
    minCorruptionDelta: 0,
    maxCorruptionDelta: 0,
    allowRepeat: true,
  },
};

const RELATIONSHIP_LEAP_HINT_REGEX =
  /(?:表白|告白|在一起|做我女朋友|做我男朋友|答应了|交往|恋爱关系|确定关系|求婚|领证|医院|手术费|救(?:了)?[她他]|凑齐.*?钱|转(?:账|了).*?(?:万|元)|医药费|救父亲|救母|认主|主[人奴]|跪下|发誓效忠|戴上项圈|彻底臣服|绝对服从|背叛|决裂|分手|耳光|绝交)/;

export function shouldRunRelationshipLeapAudit(
  narrative: string,
  userInput: string,
  prevMoney: number,
  nextMoney: number
): boolean {
  const moneyDropped = prevMoney - nextMoney >= 5000;
  if (moneyDropped) return true;
  return RELATIONSHIP_LEAP_HINT_REGEX.test(`${userInput}\n${narrative}`);
}

export function validateAndResolveRelationshipLeaps(
  candidates: Array<Partial<VerifiedRelationshipLeap>>,
  state: GameState,
  moneySpentInTurn: number = 0,
  narrativeText: string = ''
): {
  verified: VerifiedRelationshipLeap[];
  rejected: Array<{ characterName: string; leapType: string; reason: string }>;
} {
  const verified: VerifiedRelationshipLeap[] = [];
  const rejected: Array<{ characterName: string; leapType: string; reason: string }> = [];
  if (!Array.isArray(candidates) || candidates.length === 0) {
    return { verified, rejected };
  }

  const chars = state.Characters || [];
  const flags = state.Plot_Flags || {};
  const seenKeys = new Set<string>();

  for (const cand of candidates) {
    const rawName = String(cand?.characterName || '').trim();
    const rawType = String(cand?.leapType || '').trim() as RelationshipLeapType;
    const rule = RELATIONSHIP_LEAP_RULES[rawType];
    if (!rawName || !rule) {
      if (rawName) rejected.push({ characterName: rawName, leapType: rawType || 'unknown', reason: '未匹配合法阶跃类型' });
      continue;
    }

    const idx = resolveEntityIndex(chars, rawName);
    if (idx < 0) {
      rejected.push({ characterName: rawName, leapType: rawType, reason: '人物档案中不存在该可攻略女角色' });
      continue;
    }
    const target = chars[idx];
    if (isCharacterDead(target)) {
      rejected.push({ characterName: target.Name, leapType: rawType, reason: '角色已故，无法触发关系阶跃' });
      continue;
    }

    const flagKey = `${rule.flagPrefix}${normEntityKey(target.Name)}`;
    if (!rule.allowRepeat && (flags[flagKey] || seenKeys.has(flagKey))) {
      rejected.push({ characterName: target.Name, leapType: rawType, reason: '该里程碑阶跃已结算过，禁止重复刷取' });
      continue;
    }
    if (rule.allowRepeat) {
      const dayKey = `${flagKey}_d${state.Day || 1}`;
      if (flags[dayKey] || seenKeys.has(dayKey)) {
        rejected.push({ characterName: target.Name, leapType: rawType, reason: '同一天不可重复叠加同一决裂阶跃' });
        continue;
      }
      seenKeys.add(dayKey);
    }

    const preAff = Number(target.Affection ?? 0);
    const preCor = Number(target.Corruption ?? 0);
    if (preAff < rule.minAffection) {
      rejected.push({
        characterName: target.Name,
        leapType: rawType,
        reason: `当前好感度 ${preAff.toFixed(1)} 低于前置门槛 ${rule.minAffection}，无法一步跃迁为「${rule.label}」`,
      });
      continue;
    }
    if (preCor < rule.minCorruption) {
      rejected.push({
        characterName: target.Name,
        leapType: rawType,
        reason: `当前调教度 ${preCor.toFixed(1)} 低于前置门槛 ${rule.minCorruption}，无法触发「${rule.label}」`,
      });
      continue;
    }

    if (rule.requiresRealCostOrSacrifice) {
      const claimedMoney = Number(cand.moneySpent ?? 0);
      const hasLifeDangerCue = /(?:救命|挡刀|替.*受|拼命|鲜血|医院|急救|手术|治疗|救活|凑钱|转账|还债|赎身)/.test(
        `${cand.reason || ''} ${cand.evidenceQuote || ''} ${narrativeText.slice(-1500)}`
      );
      if (claimedMoney > 0 && moneySpentInTurn <= 0 && !/(?:转账|付清|垫付|交了)/.test(narrativeText)) {
        rejected.push({
          characterName: target.Name,
          leapType: rawType,
          reason: '声称出钱救人但存档与正文中未产生实际资金付出',
        });
        continue;
      }
      if (!hasLifeDangerCue && moneySpentInTurn <= 0) {
        rejected.push({
          characterName: target.Name,
          leapType: rawType,
          reason: '缺少实质性生死相救或重大代价付出依据',
        });
        continue;
      }
    }

    const affDelta = Math.max(
      rule.minAffectionDelta,
      Math.min(rule.maxAffectionDelta, round1(cand.affectionDelta ?? rule.defaultAffectionDelta, rule.defaultAffectionDelta))
    );
    const corDelta = Math.max(
      rule.minCorruptionDelta,
      Math.min(rule.maxCorruptionDelta, round1(cand.corruptionDelta ?? rule.defaultCorruptionDelta, rule.defaultCorruptionDelta))
    );

    seenKeys.add(flagKey);
    verified.push({
      characterName: target.Name,
      leapType: rawType,
      affectionDelta: affDelta,
      corruptionDelta: corDelta,
      reason: String(cand.reason || rule.label).trim(),
      evidenceQuote: cand.evidenceQuote ? String(cand.evidenceQuote).trim().slice(0, 120) : undefined,
      newRelationshipLabel: cand.newRelationshipLabel ? String(cand.newRelationshipLabel).trim() : undefined,
      moneySpent: moneySpentInTurn > 0 ? moneySpentInTurn : Number(cand.moneySpent || 0),
      flagKey: rule.allowRepeat ? `${flagKey}_d${state.Day || 1}` : flagKey,
    });
  }

  return { verified, rejected };
}

export class MainDialoguePipeline {
  private tempZone: MainDialogueTempZone | null = null;

  initialize(
    currentState: GameState | undefined,
    userInput: string,
    recentInteractions: string,
    modes: {
      heartbeatMode: boolean;
      longTextMode: boolean;
      uncensoredMode: boolean;
      plotMode: boolean;
      writingStyle?: string;
      customWritingStyle?: string;
    }
  ): MainDialogueTempZone {
    const safeState: GameState = currentState
      ? JSON.parse(JSON.stringify(currentState))
      : {
          Day: 1,
          Time: '上午 08:00',
          Hour: 8,
          Minute: 0,
          Weather: '晴朗',
          Location: '起始地点',
          Money: 1000,
          Inventory: ['智能手机'],
          Characters: [],
          SecondaryCharacters: [],
          Main_Plot: [],
          Current_Plot_Index: 0,
          Plot_Transition_Detail: '',
          Plot_Transition_200: '',
          Plot_Flags: {},
          Settings: {},
        };

    const startDay = Math.max(1, Number(safeState.Day) || 1);
    const startHour = Math.max(0, Math.min(23, Number(safeState.Hour) ?? 8));
    const startMin = Math.max(0, Math.min(59, Number(safeState.Minute) ?? 0));
    const currentTotalMinutes = (startDay - 1) * 1440 + startHour * 60 + startMin;

    const weatherResult = resolveIndependentWeather(
      safeState.Weather || '晴朗',
      currentTotalMinutes,
      safeState.Plot_Flags?.Weather_Last_Total_Min
    );

    const writingStyle = modes.writingStyle || safeState.Settings?.WritingStyle || '自然写实';
    const customWritingStyle = modes.customWritingStyle ?? safeState.Settings?.CustomWritingStyle ?? '';
    const plotSpeed = Math.max(1, Math.min(5, Number(safeState.Settings?.PlotSpeed) || 3));
    const realityMode = Boolean(safeState.Settings?.RealityMode);

    const hasPowerSystem = Boolean(
      (safeState.Protagonist?.PowerSystem && safeState.Protagonist.PowerSystem.SystemName !== '基础能力') ||
      (safeState.Characters || []).some(c => c.PowerSystem && c.PowerSystem.SystemName !== '基础能力')
    );

    const narrativeMode: NarrativeEngineMode =
      safeState.Narrative_Mode === 'event' || safeState.Settings?.NarrativeMode === 'event'
        ? 'event'
        : 'linear';
    const eventImmersive = Boolean(safeState.Event_Immersive ?? safeState.Settings?.EventImmersive);
    if (!safeState.Plot_Flags) safeState.Plot_Flags = {};
    if (safeState.Plot_Flags.Last_Sleep_Total_Min === undefined) {
      safeState.Plot_Flags.Last_Sleep_Total_Min = currentTotalMinutes;
    }
    if (!Array.isArray(safeState.Price_Table) || safeState.Price_Table.length === 0) {
      safeState.Price_Table = buildDefaultPriceTable(safeState.World_Lore || safeState.Template_Description || '');
    }
    syncProtagonistAndPlayerStats(safeState);

    // Hydrate / ensure 3D Spatial Registry & Spawn Origin (0,0,0) even for legacy saves
    const hasExistingSpatial =
      (Array.isArray(safeState.World_Zones) && safeState.World_Zones.length > 0) ||
      (Array.isArray(safeState.World_Locations) && safeState.World_Locations.length > 0);
    let initZones: WorldZone[] = Array.isArray(safeState.World_Zones) ? safeState.World_Zones : [];
    let initLocations: WorldLocation[] = Array.isArray(safeState.World_Locations) ? safeState.World_Locations : [];
    let initCoords: Coords3D = safeState.Current_Coords || { x: 0, y: 0, z: 0 };
    let initLocId = safeState.Current_Location_Id || '';

    const initKnownChars = buildSpatialKnownCharacters(safeState);
    const initWorldLore = safeState.World_Lore || safeState.Template_Description || '';

    if (!hasExistingSpatial) {
      const fb = initializeSpatialFallbackMap(
        safeState.Location || '起始地点',
        initWorldLore
      );
      initZones = fb.zones;
      initLocations = fb.locations;
      initCoords = fb.currentCoords;
      initLocId = fb.currentLocationId;
    } else {
      // Consolidate pre-existing saves first to deduplicate venues & drop transient process roads
      const preCons = consolidateWorldLocations({
        zones: initZones,
        locations: initLocations,
        events: safeState.World_Events,
        currentLocationName: safeState.Location,
        currentLocationId: initLocId,
        currentCoords: initCoords,
        protagonistName: safeState.Protagonist?.Name,
        knownCharacters: initKnownChars,
        worldLore: initWorldLore,
      });
      initZones = preCons.zones;
      initLocations = preCons.locations;
      if (preCons.events && Array.isArray(safeState.World_Events)) {
        safeState.World_Events = preCons.events;
      }
      if (preCons.currentLocationName) safeState.Location = preCons.currentLocationName;
      if (preCons.currentLocationId) initLocId = preCons.currentLocationId;
      if (preCons.currentCoords) initCoords = { ...preCons.currentCoords };

      const curResolved = resolveOrCreateLocation({
        zones: initZones,
        locations: initLocations,
        name: safeState.Location || '起始地点',
        currentCoords: initCoords,
        currentLocationName: safeState.Location,
        currentDay: startDay,
        isSpawnOrigin: initLocations.length === 0,
        protagonistName: safeState.Protagonist?.Name,
        knownCharacters: initKnownChars,
        worldLore: initWorldLore,
        preferProximity: true,
      });
      initZones = curResolved.zones;
      initLocations = curResolved.locations;
      if (!curResolved.isTransient) {
        initLocId = curResolved.location.id;
        safeState.Location = curResolved.location.name;
      }
      initCoords = { ...curResolved.location.coords };
    }

    if (narrativeMode === 'event' && Array.isArray(safeState.World_Events) && safeState.World_Events.length > 0) {
      const synced = syncEventsWithWorldLocations(
        safeState.World_Events,
        initZones,
        initLocations,
        initWorldLore
      );
      safeState.World_Events = synced.events;
      initZones = synced.zones;
      initLocations = synced.locations;
    }

    const postInitCons = consolidateWorldLocations({
      zones: initZones,
      locations: initLocations,
      events: safeState.World_Events,
      currentLocationName: safeState.Location,
      currentLocationId: initLocId,
      currentCoords: initCoords,
      protagonistName: safeState.Protagonist?.Name,
      knownCharacters: initKnownChars,
      worldLore: initWorldLore,
    });
    initZones = postInitCons.zones;
    initLocations = postInitCons.locations;
    if (postInitCons.events && Array.isArray(safeState.World_Events)) {
      safeState.World_Events = postInitCons.events;
    }
    if (postInitCons.currentLocationName && !isTransientTransitLocation(postInitCons.currentLocationName)) {
      safeState.Location = postInitCons.currentLocationName;
    }
    if (postInitCons.currentLocationId) initLocId = postInitCons.currentLocationId;
    if (postInitCons.currentCoords) initCoords = { ...postInitCons.currentCoords };

    safeState.World_Zones = initZones;
    safeState.World_Locations = initLocations;
    safeState.Current_Location_Id = initLocId;
    safeState.Current_Coords = initCoords;

    // Hydrate Weekly Schedule, World Festivals, Setting Profile & Character Contact flags
    const initSettingProfile: WorldSettingProfile =
      safeState.World_Setting_Profile ||
      detectWorldSettingProfile(
        `${initWorldLore} ${safeState.Plot_Outline || ''}`,
        safeState.Location || '',
        safeState.Protagonist?.Identity || '',
        safeState.Template_Name || ''
      );
    const initFestivals: WorldFestival[] =
      Array.isArray(safeState.World_Festivals) && safeState.World_Festivals.length > 0
        ? safeState.World_Festivals
        : generateDefaultWorldFestivals(initWorldLore, initSettingProfile);
    const hydratedSchedInit = hydrateWeeklySchedule(safeState, initSettingProfile);
    const initWeeklySchedule: WeeklyScheduleItem[] = hydratedSchedInit.schedule;

    safeState.World_Setting_Profile = initSettingProfile;
    safeState.World_Festivals = initFestivals;
    safeState.Weekly_Schedule = initWeeklySchedule;
    safeState.Weekly_Schedule_Initialized = true;
    if (Array.isArray(safeState.Characters)) {
      safeState.Characters = safeState.Characters.map((c) => ({
        ...c,
        Has_Contact: hasCharacterContact(c, safeState),
      }));
    }

    const unownedItemWarnings = detectUnownedItemUsageInInput(userInput, safeState.Inventory || []);
    const eventEvaluation: EventPreTurnEvaluation =
      narrativeMode === 'event'
        ? evaluateWorldEventsPreTurn(safeState, userInput, recentInteractions)
        : {
            activeEvents: safeState.World_Events || [],
            triggeredEvents: [],
            availableProtagonistEvents: [],
            foreshadowedEvents: [],
            newlyAbolishedEvents: [],
            newlyCompletedEvents: [],
            timedOutAppointments: [],
            matchedChoiceByEventId: {},
            settlementBriefings: [],
          };

    if (unownedItemWarnings.length > 0 && narrativeMode === 'event') {
      for (const w of unownedItemWarnings) {
        eventEvaluation.settlementBriefings.push(`[关键物品持有校验警告] ${w.reason} 严禁顺着玩家假设直接生效！`);
      }
    }

    this.tempZone = {
      fixedState: safeState,
      userInput,
      recentInteractions,
      narrativeMode,
      eventImmersive,
      modes: {
        heartbeatMode: modes.heartbeatMode,
        longTextMode: modes.longTextMode,
        uncensoredMode: modes.uncensoredMode,
        plotMode: narrativeMode === 'event' ? false : modes.plotMode,
        realityMode,
        plotSpeed,
        writingStyle,
        customWritingStyle,
        writingStyleInstruction: resolveWritingStyleInstruction(writingStyle, customWritingStyle),
      },
      weatherResult,
      eventEvaluation,
      unownedItemWarnings,
      selectedEventChoices: [],
      completedEventUpdates: [],
      bypassedEventUpdates: [],
      abolishedEventUpdates: [],
      updatedEventPatches: [],
      newDynamicEvents: [],
      grantedFlags: [],
      refinedContext: '',
      novelPlotDetails: '',
      powerSystemEnabled: hasPowerSystem,
      combatKeywordsMatched: hasPowerSystem && detectCombatOrPowerIntent(userInput),
      framework200: '',
      characterStatusUpdates: {},
      secondaryStatusUpdates: {},
      aliasMerges: [],
      newRomanceableFemales: [],
      newSecondaryCharacters: [],
      deathEvents: {},
      revivalDecisions: {},
      relationshipLeaps: [],
      newFactEntries: [],
      narrative: '',
      options: [],
      rawSaveData: {},
      worldZones: initZones,
      worldLocations: initLocations,
      currentLocationId: initLocId,
      currentCoords: initCoords,
      finalMinutesElapsed: 15,
      nextPlotIndex: Number(safeState.Current_Plot_Index) || 0,
      nextPlotTransition200: safeState.Plot_Transition_200 || safeState.Plot_Transition_Detail || '',
      worldSettingProfile: initSettingProfile,
      worldFestivals: initFestivals,
      weeklySchedule: initWeeklySchedule,
      pendingScheduleUpdates: [],
      pendingAppointmentMutations: [],
      pendingNewContacts: [],
      pendingNewFestivals: [],
      pendingFactLocks: [],
      pendingSecretReveals: [],
      pendingAgendaUpdates: [],
      auditLog: [],
    };

    return this.tempZone;
  }

  getTempZone(): MainDialogueTempZone {
    if (!this.tempZone) throw new Error('MainDialoguePipeline tempZone is not initialized');
    return this.tempZone;
  }

  getHydratedNewFemales(): Character[] {
    return this.getTempZone().newRomanceableFemales || [];
  }

  isCleared(): boolean {
    return this.tempZone === null;
  }

  setNovelPlotDetails(details: string) {
    const tz = this.getTempZone();
    tz.novelPlotDetails = details;
  }

  setFrameworkAndStatuses(data: {
    refinedContext?: string;
    framework200?: string;
    femaleStatuses?: Array<{ Name: string; Status: string }>;
    secondaryStatuses?: Array<{ Name: string; Status: string }>;
    aliasMerges?: Array<{
      existingName: string;
      role: 'female' | 'secondary';
      canonicalName?: string;
      newAlias?: string;
      updatedIdentity?: string;
    }>;
    newRomanceableFemales?: Array<{
      Name: string;
      Age?: number;
      Birthday?: string;
      Birth_Month?: number;
      Birth_Day?: number;
      Bio?: string;
      Personality?: string;
      Relationship?: string;
      Appearance?: string;
      Outfit?: string;
      Identity?: string;
      Aliases?: string[];
      Core_Motivation?: string;
      Core_Secret?: string;
      Active_Agenda?: string;
    }>;
    newSecondaryCharacters?: Array<{
      Name: string;
      Bio: string;
      Identity?: string;
      Aliases?: string[];
      Gender?: string;
      Species?: string;
    }>;
    deathEvents?: Array<{ Name: string; Role?: 'female' | 'secondary'; Dead?: boolean; Reason?: string }>;
    newFactEntries?: string[];
    completedEventIds?: string[];
    completedEventSummaries?: Array<{ id: string; summary?: string }>;
    completedEventResolutions?: Array<{ id: string; outcome?: string; summary?: string }>;
    bypassedEvents?: Array<{ id: string; reason: string; summary?: string }>;
    abolishedEvents?: Array<{ id: string; reason: string }>;
    updatedEvents?: Array<{
      id: string;
      status?: string;
      summary?: string;
      purpose?: string;
      hiddenAgenda?: string;
      location?: string;
      timeWindowText?: string;
      attendees?: string[];
      potentialIncidents?: string[];
      progressNote?: string;
      progressPercent?: number;
      dueHour?: number;
      dueMinute?: number;
      startHour?: number;
      startMinute?: number;
      endHour?: number;
      endMinute?: number;
      minDay?: number;
      maxDay?: number;
      continuous?: boolean;
      outcomes?: any;
    }>;
    newDynamicEvents?: Array<{
      title: string;
      category?: string;
      scale?: string;
      eventArchetype?: string;
      parentEventId?: string;
      attachedCharacter?: string;
      hiddenUntilReady?: boolean;
      requiresProtagonistAction?: boolean;
      triggerProbability?: number;
      handlerName?: string;
      summary: string;
      foreshadowHint?: string;
      location?: string;
      timeWindowText?: string;
      attendees?: string[];
      purpose?: string;
      hiddenAgenda?: string;
      potentialIncidents?: string[];
      status?: string;
      progressNote?: string;
      progressPercent?: number;
      priority?: number;
      mutexGroup?: string;
      involvedCharacters?: string[];
      onCompleteFlags?: string[];
      minDay?: number;
      maxDay?: number;
      dueHour?: number;
      dueMinute?: number;
      startHour?: number;
      startMinute?: number;
      endHour?: number;
      endMinute?: number;
      continuous?: boolean;
      dueTimePeriod?: string;
      requiredLocationKeywords?: string[];
      requiredFlags?: string[];
      requiredItems?: string[];
      minCharm?: number;
      minIntelligence?: number;
      minStamina?: number;
      minStatus?: number;
      minIntelTimesStatus?: number;
      maxAffection?: Array<{ name: string; value: number }>;
      terminateOnFlags?: string[];
      choices?: any[];
      outcomes?: any;
      conditions?: any;
    }>;
    selectedEventChoices?: Array<{ eventId: string; choiceId: string }>;
    grantedFlags?: string[];
    locationMovement?: {
      movedToLocation?: string;
      travelMode?: TravelMode;
      estimatedTravelMinutes?: number;
    };
    newLocations?: Array<{
      name: string;
      aliases?: string[];
      city?: string;
      region?: string;
      zoneName?: string;
      category?: WorldLocation['category'];
      description?: string;
      relativeRef?: string;
      floorLabel?: string;
      isOwnedBase?: boolean;
      coordsHint?: Partial<Coords3D>;
    }>;
    scheduleUpdates?: RoutineDialogueUpdateInput[];
    appointmentMutations?: AppointmentMutationInput[];
    newContactsAdded?: string[];
    newAnnualFestivals?: Array<{
      name: string;
      month: number;
      day: number;
      description?: string;
      isHoliday?: boolean;
    }>;
    newFactLocks?: Array<Partial<WorldFactLock>>;
    secretReveals?: Array<{ characterName: string; evidence?: string }>;
    agendaUpdates?: Array<{ characterName: string; newStage: string }>;
  }) {
    const tz = this.getTempZone();
    if (data.refinedContext) tz.refinedContext = data.refinedContext;
    if (data.framework200) {
      tz.framework200 = data.framework200;
      if (tz.powerSystemEnabled && !tz.combatKeywordsMatched) {
        tz.combatKeywordsMatched = detectCombatOrPowerIntent(tz.userInput, tz.framework200);
      }
    }
    if (Array.isArray(data.scheduleUpdates) && data.scheduleUpdates.length > 0) {
      tz.pendingScheduleUpdates = [...tz.pendingScheduleUpdates, ...data.scheduleUpdates];
    }
    if (Array.isArray(data.appointmentMutations) && data.appointmentMutations.length > 0) {
      tz.pendingAppointmentMutations = [...tz.pendingAppointmentMutations, ...data.appointmentMutations];
    }
    if (Array.isArray(data.newFactLocks) && data.newFactLocks.length > 0) {
      tz.pendingFactLocks = [...tz.pendingFactLocks, ...data.newFactLocks];
    }
    if (Array.isArray(data.secretReveals) && data.secretReveals.length > 0) {
      tz.pendingSecretReveals = [...tz.pendingSecretReveals, ...data.secretReveals];
    }
    if (Array.isArray(data.agendaUpdates) && data.agendaUpdates.length > 0) {
      tz.pendingAgendaUpdates = [...tz.pendingAgendaUpdates, ...data.agendaUpdates];
    }
    if (Array.isArray(data.newContactsAdded) && data.newContactsAdded.length > 0) {
      tz.pendingNewContacts = mergeUniqueStrings(
        tz.pendingNewContacts,
        data.newContactsAdded.map((n) => String(n || '').trim()).filter(Boolean)
      );
    }
    if (Array.isArray(data.newAnnualFestivals) && data.newAnnualFestivals.length > 0) {
      for (const f of data.newAnnualFestivals) {
        if (!f?.name || !Number.isFinite(Number(f.month)) || !Number.isFinite(Number(f.day))) continue;
        tz.pendingNewFestivals.push({
          id: `fest_ai_${f.month}_${f.day}_${String(f.name).trim()}`,
          name: String(f.name).trim(),
          month: Math.max(1, Math.min(12, Math.floor(Number(f.month)))),
          day: Math.max(1, Math.min(31, Math.floor(Number(f.day)))),
          category: 'annual_event',
          description: String(f.description || '剧情确立的年度固定活动/纪念日').trim(),
          isHoliday: Boolean(f.isHoliday),
          recurringAnnual: true,
        });
      }
    }

    const knownCharsForSpatial = buildSpatialKnownCharacters(tz.fixedState);
    const worldLoreForSpatial = tz.fixedState.World_Lore || tz.fixedState.Template_Description || '';
    const worldScaleForSpatial = detectWorldScale(
      worldLoreForSpatial,
      tz.worldLocations,
      tz.worldZones,
      tz.fixedState.World_Scale
    );

    if (Array.isArray(data.newLocations)) {
      for (const nl of data.newLocations) {
        if (!nl?.name || !String(nl.name).trim()) continue;
        const res = resolveOrCreateLocation({
          zones: tz.worldZones,
          locations: tz.worldLocations,
          name: String(nl.name).trim(),
          aliases: nl.aliases,
          city: nl.city ? String(nl.city).trim() : undefined,
          region: nl.region ? String(nl.region).trim() : undefined,
          zoneName: nl.zoneName ? sanitizeZoneNameIfMacroLandform(String(nl.zoneName).trim(), String(nl.name).trim()) : undefined,
          category: nl.category,
          description: nl.description,
          relativeRef: nl.relativeRef || tz.framework200 || tz.userInput,
          floorLabel: nl.floorLabel,
          isOwnedBase: nl.isOwnedBase,
          coordsHint: nl.coordsHint,
          currentCoords: tz.currentCoords,
          currentLocationName: tz.fixedState.Location,
          currentDay: tz.fixedState.Day || 1,
          knownCharacters: knownCharsForSpatial,
          worldLore: worldLoreForSpatial,
          worldScale: worldScaleForSpatial,
          preferProximity: true,
        });
        tz.worldZones = res.zones;
        tz.worldLocations = res.locations;
      }
    }
    if (data.locationMovement && data.locationMovement.movedToLocation) {
      tz.plannedMoveTarget = {
        movedToLocation: String(data.locationMovement.movedToLocation).trim(),
        travelMode: data.locationMovement.travelMode,
        estimatedTravelMinutes: data.locationMovement.estimatedTravelMinutes,
      };
      const targetRes = resolveOrCreateLocation({
        zones: tz.worldZones,
        locations: tz.worldLocations,
        name: tz.plannedMoveTarget.movedToLocation,
        relativeRef: tz.framework200 || tz.userInput,
        currentCoords: tz.currentCoords,
        currentLocationName: tz.fixedState.Location,
        currentDay: tz.fixedState.Day || 1,
        knownCharacters: knownCharsForSpatial,
        worldLore: worldLoreForSpatial,
        worldScale: worldScaleForSpatial,
        preferProximity: true,
      });
      tz.worldZones = targetRes.zones;
      tz.worldLocations = targetRes.locations;
      if (!targetRes.isTransient && targetRes.location.name) {
        tz.plannedMoveTarget.movedToLocation = targetRes.location.name;
      }
    }

    if (tz.narrativeMode === 'event') {
      const parseOutcome = (rawOut?: string): WorldEventResolutionOutcome => {
        const s = String(rawOut || '').trim().toLowerCase();
        if (s === 'partial' || s === 'failure' || s === 'timeout' || s === 'abolished' || s === 'bypassed') return s;
        return 'success';
      };

      if (Array.isArray(data.selectedEventChoices)) {
        tz.selectedEventChoices = data.selectedEventChoices
          .filter(sc => sc && sc.eventId && sc.choiceId)
          .map(sc => ({ eventId: String(sc.eventId).trim(), choiceId: String(sc.choiceId).trim() }));
      }
      if (Array.isArray(data.completedEventIds)) {
        for (const eid of data.completedEventIds) {
          const cleanId = String(eid || '').trim();
          if (cleanId && !tz.completedEventUpdates.some(x => x.id === cleanId)) {
            tz.completedEventUpdates.push({ id: cleanId, outcome: 'success' });
          }
        }
      }
      if (Array.isArray(data.completedEventSummaries)) {
        for (const item of data.completedEventSummaries) {
          const cleanId = String(item?.id || '').trim();
          if (!cleanId) continue;
          const existing = tz.completedEventUpdates.find(x => x.id === cleanId);
          if (existing) {
            if (item.summary) existing.summary = String(item.summary).trim();
          } else {
            tz.completedEventUpdates.push({ id: cleanId, outcome: 'success', summary: item.summary ? String(item.summary).trim() : undefined });
          }
        }
      }
      if (Array.isArray(data.completedEventResolutions)) {
        for (const item of data.completedEventResolutions) {
          const cleanId = String(item?.id || '').trim();
          if (!cleanId) continue;
          const parsedOut = parseOutcome(item.outcome);
          const existing = tz.completedEventUpdates.find(x => x.id === cleanId);
          if (existing) {
            existing.outcome = parsedOut;
            if (item.summary) existing.summary = String(item.summary).trim();
          } else {
            tz.completedEventUpdates.push({
              id: cleanId,
              outcome: parsedOut,
              summary: item.summary ? String(item.summary).trim() : undefined,
            });
          }
        }
      }
      if (Array.isArray(data.bypassedEvents)) {
        for (const item of data.bypassedEvents) {
          const cleanId = String(item?.id || '').trim();
          if (!cleanId) continue;
          if (!tz.bypassedEventUpdates.some(x => x.id === cleanId)) {
            tz.bypassedEventUpdates.push({
              id: cleanId,
              reason: String(item.reason || '已由等效替代剧情绕行达成').trim(),
              summary: item.summary ? String(item.summary).trim() : undefined,
            });
          }
        }
      }
      if (Array.isArray(data.abolishedEvents)) {
        for (const item of data.abolishedEvents) {
          const cleanId = String(item?.id || '').trim();
          if (!cleanId) continue;
          if (!tz.abolishedEventUpdates.some(x => x.id === cleanId)) {
            tz.abolishedEventUpdates.push({ id: cleanId, reason: String(item.reason || '玩家行动导致事件取消').trim() });
          }
        }
      }
      if (Array.isArray(data.updatedEvents)) {
        tz.updatedEventPatches = data.updatedEvents
          .filter(ue => ue && String(ue.id || '').trim())
          .slice(0, 8)
          .map(ue => ({
            id: String(ue.id).trim(),
            status: ue.status ? normalizeEventStatus(ue.status) : undefined,
            summary: ue.summary ? String(ue.summary).trim() : undefined,
            purpose: ue.purpose ? String(ue.purpose).trim() : undefined,
            hiddenAgenda: ue.hiddenAgenda ? String(ue.hiddenAgenda).trim() : undefined,
            location: ue.location ? String(ue.location).trim() : undefined,
            timeWindowText: ue.timeWindowText ? String(ue.timeWindowText).trim() : undefined,
            attendees: Array.isArray(ue.attendees) ? ue.attendees.map(x => String(x || '').trim()).filter(Boolean) : undefined,
            potentialIncidents: Array.isArray(ue.potentialIncidents) ? ue.potentialIncidents.map(x => String(x || '').trim()).filter(Boolean) : undefined,
            progressNote: ue.progressNote ? String(ue.progressNote).trim() : undefined,
            progressPercent: ue.progressPercent !== undefined && Number.isFinite(Number(ue.progressPercent)) ? Number(ue.progressPercent) : undefined,
            dueHour: ue.dueHour !== undefined && Number.isFinite(Number(ue.dueHour)) ? Number(ue.dueHour) : undefined,
            dueMinute: ue.dueMinute !== undefined && Number.isFinite(Number(ue.dueMinute)) ? Number(ue.dueMinute) : undefined,
            startHour: ue.startHour !== undefined && Number.isFinite(Number(ue.startHour)) ? Number(ue.startHour) : undefined,
            startMinute: ue.startMinute !== undefined && Number.isFinite(Number(ue.startMinute)) ? Number(ue.startMinute) : undefined,
            endHour: ue.endHour !== undefined && Number.isFinite(Number(ue.endHour)) ? Number(ue.endHour) : undefined,
            endMinute: ue.endMinute !== undefined && Number.isFinite(Number(ue.endMinute)) ? Number(ue.endMinute) : undefined,
            minDay: ue.minDay !== undefined && Number.isFinite(Number(ue.minDay)) ? Number(ue.minDay) : undefined,
            maxDay: ue.maxDay !== undefined && Number.isFinite(Number(ue.maxDay)) ? Number(ue.maxDay) : undefined,
            continuous: ue.continuous !== undefined ? Boolean(ue.continuous) : undefined,
            outcomes: ue.outcomes,
          }));
      }
      if (Array.isArray(data.grantedFlags)) {
        tz.grantedFlags = mergeUniqueStrings(tz.grantedFlags, data.grantedFlags);
      }
      if (Array.isArray(data.newDynamicEvents)) {
        const dayTag = tz.fixedState.Day || 1;
        const rosterForDyn = [
          tz.fixedState.Protagonist?.Name || '主角',
          ...(tz.fixedState.Characters || []).map(c => c.Name),
        ];
        const parsedDyn: WorldEventNode[] = data.newDynamicEvents
          .filter(de => de && String(de.title || '').trim() && String(de.summary || '').trim())
          .slice(0, 4)
          .map((de, idx) => {
            const mergedCond = {
              ...(de.conditions && typeof de.conditions === 'object' ? de.conditions : {}),
              ...(de.minDay !== undefined ? { minDay: de.minDay } : {}),
              ...(de.maxDay !== undefined ? { maxDay: de.maxDay } : {}),
              ...(de.dueHour !== undefined ? { dueHour: de.dueHour } : {}),
              ...(de.dueMinute !== undefined ? { dueMinute: de.dueMinute } : {}),
              ...(de.startHour !== undefined ? { startHour: de.startHour } : {}),
              ...(de.startMinute !== undefined ? { startMinute: de.startMinute } : {}),
              ...(de.endHour !== undefined ? { endHour: de.endHour } : {}),
              ...(de.endMinute !== undefined ? { endMinute: de.endMinute } : {}),
              ...(de.continuous !== undefined ? { continuous: de.continuous } : {}),
              ...(de.dueTimePeriod ? { dueTimePeriod: de.dueTimePeriod } : {}),
              ...(de.requiredLocationKeywords?.length ? { requiredLocationKeywords: de.requiredLocationKeywords } : {}),
              ...(de.requiredFlags?.length ? { requiredFlags: de.requiredFlags } : {}),
              ...(de.requiredItems?.length ? { requiredItems: de.requiredItems } : {}),
              ...(de.minCharm !== undefined ? { minCharm: de.minCharm } : {}),
              ...(de.minIntelligence !== undefined ? { minIntelligence: de.minIntelligence } : {}),
              ...(de.minStamina !== undefined ? { minStamina: de.minStamina } : {}),
              ...(de.minStatus !== undefined ? { minStatus: de.minStatus } : {}),
              ...(de.minIntelTimesStatus !== undefined ? { minIntelTimesStatus: de.minIntelTimesStatus } : {}),
              ...(de.maxAffection?.length ? { maxAffection: de.maxAffection } : {}),
              ...(de.terminateOnFlags?.length ? { terminateOnFlags: de.terminateOnFlags } : {}),
            };
            const normCat = normalizeEventCategory(de.category || 'dynamic');
            const normArch = normalizeEventArchetype(de.eventArchetype, de.title, de.summary, normCat);
            const builtDyn = classifyAndEnrichEvent({
              id: `evt_dyn_${dayTag}_${Date.now().toString(36).slice(-4)}_${idx + 1}`,
              title: String(de.title).trim(),
              category: normCat,
              scale: normalizeEventScale(de.scale, String(de.title), String(de.summary), normCat),
              eventArchetype: normArch,
              parentEventId: de.parentEventId ? String(de.parentEventId).trim() : undefined,
              attachedCharacter: de.attachedCharacter ? String(de.attachedCharacter).trim() : undefined,
              hiddenUntilReady: normArch === 'appointment'
                ? false
                : de.hiddenUntilReady !== undefined
                  ? Boolean(de.hiddenUntilReady)
                  : (normArch === 'character_personal_arc'),
              requiresProtagonistAction: de.requiresProtagonistAction !== undefined
                ? Boolean(de.requiresProtagonistAction)
                : undefined,
              triggerProbability: de.triggerProbability !== undefined && Number.isFinite(Number(de.triggerProbability))
                ? Math.max(0.05, Math.min(1, Number(de.triggerProbability)))
                : undefined,
              handlerName: de.handlerName,
              summary: String(de.summary).trim(),
              foreshadowHint: de.foreshadowHint ? String(de.foreshadowHint).trim() : undefined,
              location: de.location ? String(de.location).trim() : undefined,
              timeWindowText: de.timeWindowText ? String(de.timeWindowText).trim() : undefined,
              attendees: Array.isArray(de.attendees) ? de.attendees.map(x => String(x || '').trim()).filter(Boolean) : undefined,
              purpose: de.purpose ? String(de.purpose).trim() : undefined,
              hiddenAgenda: de.hiddenAgenda ? String(de.hiddenAgenda).trim() : undefined,
              potentialIncidents: Array.isArray(de.potentialIncidents) ? de.potentialIncidents.map(x => String(x || '').trim()).filter(Boolean) : undefined,
              progressNote: de.progressNote ? String(de.progressNote).trim() : undefined,
              progressPercent: de.progressPercent !== undefined ? Number(de.progressPercent) : undefined,
              status: de.status ? normalizeEventStatus(de.status) : (de.continuous ? 'in_progress' : (normArch === 'appointment' ? 'foreshadowed' : 'latent')),
              priority: Math.max(20, Math.min(95, Number(de.priority) || 70)),
              isDynamic: true,
              mutexGroup: de.mutexGroup ? String(de.mutexGroup).trim() : undefined,
              conditions: mergedCond,
              involvedCharacters: Array.isArray(de.involvedCharacters) ? de.involvedCharacters.map(x => String(x || '').trim()).filter(Boolean) : undefined,
              onCompleteFlags: Array.isArray(de.onCompleteFlags) ? de.onCompleteFlags.map(x => String(x || '').trim()).filter(Boolean) : undefined,
              choices: Array.isArray(de.choices) ? de.choices : undefined,
              outcomes: de.outcomes,
            }, rosterForDyn);
            return reconcileDynamicEventDayAndClock(builtDyn, tz.fixedState);
          });
        const largeFollowups = ensureLargeEventFollowups(parsedDyn, rosterForDyn);
        const syncedDyn = syncEventsWithWorldLocations(
          largeFollowups,
          tz.worldZones,
          tz.worldLocations,
          tz.fixedState.World_Lore || ''
        );
        tz.worldZones = syncedDyn.zones;
        tz.worldLocations = syncedDyn.locations;
        tz.newDynamicEvents = syncedDyn.events;
      }
    }

    if (Array.isArray(data.aliasMerges)) {
      tz.aliasMerges = data.aliasMerges.filter((m) => m && m.existingName && m.existingName.trim());
    }

    const existingFemales = tz.fixedState.Characters || [];
    const existingSecondary = tz.fixedState.SecondaryCharacters || [];
    const proName = tz.fixedState.Protagonist?.Name || '主角';
    const proAliases = tz.fixedState.Protagonist?.Aliases || [];

    if (Array.isArray(data.femaleStatuses)) {
      for (const item of data.femaleStatuses) {
        if (item?.Name) {
          const cleanName = item.Name.trim();
          const fIdx = resolveEntityIndex(existingFemales, cleanName);
          const targetKey = fIdx >= 0 ? existingFemales[fIdx].Name.trim() : cleanName;
          tz.characterStatusUpdates[targetKey] = normalizeStatus(item.Status);
        }
      }
    }
    if (Array.isArray(data.secondaryStatuses)) {
      for (const item of data.secondaryStatuses) {
        if (item?.Name) {
          const cleanName = item.Name.trim();
          const sIdx = resolveEntityIndex(existingSecondary, cleanName);
          const targetKey = sIdx >= 0 ? existingSecondary[sIdx].Name.trim() : cleanName;
          tz.secondaryStatusUpdates[targetKey] = normalizeStatus(item.Status);
        }
      }
    }

    if (Array.isArray(data.deathEvents)) {
      for (const d of data.deathEvents) {
        if (d?.Name && d.Dead) {
          const k = normEntityKey(d.Name);
          if (k) {
            tz.deathEvents[k] = {
              dead: true,
              reason: String(d.Reason || '在剧情中死亡').trim(),
              role: d.Role,
            };
          }
        }
      }
    }

    // Vet & hydrate new important romanceable females (strict entity resolution against Protagonist + existing Females; promote if in Secondary)
    if (Array.isArray(data.newRomanceableFemales)) {
      const globalSysName = tz.fixedState.Protagonist?.PowerSystem?.SystemName || '基础能力';
      const proEntity = tz.fixedState.Protagonist || { Name: proName, Aliases: proAliases };
      const proAge = tz.fixedState.Protagonist?.Age || 20;
      const vettedFemales: Character[] = [];

      for (const nf of data.newRomanceableFemales) {
        const cleanName = String(nf?.Name || '').trim();
        if (!cleanName || cleanName.length < 2) continue;
        if (isSameAsProtagonist(nf, proEntity)) continue;

        const existingFIdx = resolveEntityIndex(existingFemales, cleanName, nf.Aliases);
        if (existingFIdx >= 0) {
          // Already exists in Characters -> fold any new alias/identity into aliasMerges instead of creating duplicate
          if (nf.Aliases?.length || nf.Identity) {
            tz.aliasMerges.push({
              existingName: existingFemales[existingFIdx].Name,
              role: 'female',
              newAlias: cleanName !== existingFemales[existingFIdx].Name ? cleanName : nf.Aliases?.[0],
              updatedIdentity: nf.Identity,
            });
          }
          tz.characterStatusUpdates[existingFemales[existingFIdx].Name.trim()] = 'Active';
          continue;
        }
        if (resolveEntityIndex(vettedFemales, cleanName, nf.Aliases) >= 0) continue;

        // Check if promoting from SecondaryCharacters
        const secIdx = resolveEntityIndex(existingSecondary, cleanName, nf.Aliases);
        const promotedSec = secIdx >= 0 ? existingSecondary[secIdx] : undefined;

        const safeApp = String(nf.Appearance || '').trim();
        const safeOut = String(nf.Outfit || '').trim();
        const padDesc = (s: string, fallback: string) =>
          s.length >= 30 ? s : `${s ? `${s}，` : ''}${fallback}`;

        const curCalForNew = resolveStateCalendar(tz.fixedState);
        const rawParsedAge = Number(nf.Age);
        const validProvidedAge = Number.isFinite(rawParsedAge) && rawParsedAge >= 12 && rawParsedAge <= 120
          ? Math.round(rawParsedAge)
          : undefined;
        const hydratedRaw: Character = {
          Name: cleanName,
          Age: validProvidedAge as any,
          Birthday: nf.Birthday ? String(nf.Birthday).trim() : undefined,
          Birth_Month: typeof nf.Birth_Month === 'number' ? nf.Birth_Month : undefined,
          Birth_Day: typeof nf.Birth_Day === 'number' ? nf.Birth_Day : undefined,
          Affection: 8.0,
          Initial_Affection: 8.0,
          Corruption: 0.0,
          Initial_Corruption: 0.0,
          Relationship: String(nf.Relationship || '初识').trim() || '初识',
          Status: 'Active',
          Tension_Level: '平静',
          Known_Secrets: [],
          Current_Status: '初登场互动中',
          Appearance: padDesc(
            safeApp,
            '眉眼清隽有辨识度，身姿匀称自然，发丝梳理整洁，举止神态带着鲜明的个人气质'
          ),
          Outfit: padDesc(
            safeOut,
            '身着合身得体的常服，衣料纹理细腻整洁，袖口与领口细节利落，配饰简洁恰当'
          ),
          Personality: String(nf.Personality || '聪慧沉稳，有主见').trim(),
          Bio: String(nf.Bio || promotedSec?.Bio || `${cleanName}，在本轮剧情中正式登场的关联人物。`).trim(),
          Important_Experiences: [`第${tz.fixedState.Day || 1}天在「${tz.fixedState.Location || '当前地点'}」与${proName}正式结识`],
          Recent_Experiences: `初遇${proName}`,
          Inventory: [],
          Inter_Relationships: {},
          Plot_Trajectory: [],
          PowerSystem: {
            SystemName: globalSysName,
            Rank: 'F',
            Value: 10,
            MaxValue: 100,
            CombatPower: 100,
            Skills: [],
          },
          Aliases: mergeUniqueStrings(promotedSec?.Aliases, [
            ...(nf.Aliases || []),
            ...(promotedSec && promotedSec.Name !== cleanName ? [promotedSec.Name] : []),
          ]).filter((a) => normEntityKey(a) !== normEntityKey(cleanName)),
          Identity: String(nf.Identity || promotedSec?.Identity || '').trim() || undefined,
          Character_Origin: 'dynamic',
          IsDead: promotedSec ? isCharacterDead(promotedSec) : false,
          Death_Reason: promotedSec?.Death_Reason,
          Dead_At_Day: promotedSec?.Dead_At_Day,
        };
        const hydrated = normalizeCharacterAgeAndBirthday(hydratedRaw, curCalForNew, vettedFemales.length + 1, true, proAge);
        hydrated.Character_Origin = 'dynamic';
        if (hydrated.IsDead) hydrated.Status = 'Dead';
        vettedFemales.push(hydrated);
      }
      tz.newRomanceableFemales = vettedFemales;
    }

    if (Array.isArray(data.newSecondaryCharacters)) {
      const vettedSec: SecondaryCharacter[] = [];
      const proEntity = tz.fixedState.Protagonist || { Name: proName, Aliases: proAliases };
      for (const sc of data.newSecondaryCharacters) {
        const cleanName = String(sc?.Name || '').trim();
        if (!cleanName || cleanName.length < 2) continue;
        // Exclude Protagonist, existing Females, newly vetted Females, existing Secondary
        if (isSameAsProtagonist(sc, proEntity)) continue;
        if (resolveEntityIndex(existingFemales, cleanName, sc.Aliases) >= 0) continue;
        if (resolveEntityIndex(tz.newRomanceableFemales, cleanName, sc.Aliases) >= 0) continue;
        if (resolveEntityIndex(existingSecondary, cleanName, sc.Aliases) >= 0) {
          const exIdx = resolveEntityIndex(existingSecondary, cleanName, sc.Aliases);
          tz.secondaryStatusUpdates[existingSecondary[exIdx].Name.trim()] = 'Active';
          continue;
        }
        if (resolveEntityIndex(vettedSec, cleanName, sc.Aliases) >= 0) continue;

        vettedSec.push({
          Name: cleanName,
          Bio: String(sc.Bio || '在剧情中起关键作用的关联人物。').trim(),
          Status: 'Active',
          Aliases: mergeUniqueStrings(sc.Aliases).filter((a) => normEntityKey(a) !== normEntityKey(cleanName)),
          Identity: sc.Identity ? String(sc.Identity).trim() : undefined,
          Gender: sc.Gender,
          Species: sc.Species,
        });
      }
      tz.newSecondaryCharacters = vettedSec;
    }

    if (Array.isArray(data.newFactEntries)) {
      tz.newFactEntries = mergeUniqueStrings(tz.newFactEntries, data.newFactEntries);
    }
  }

  setDeathAndRevivalOutcomes(data: {
    deaths?: Array<{ Name: string; Reason: string; Role?: 'female' | 'secondary' }>;
    revivals?: Array<{ Name: string; allowed: boolean; reason: string }>;
    extraFacts?: string[];
  }) {
    const tz = this.getTempZone();
    if (Array.isArray(data.deaths)) {
      for (const d of data.deaths) {
        if (!d?.Name) continue;
        const k = normEntityKey(d.Name);
        if (k) {
          tz.deathEvents[k] = {
            dead: true,
            reason: String(d.Reason || '已在剧情中死亡').trim(),
            role: d.Role,
          };
        }
      }
    }
    if (Array.isArray(data.revivals)) {
      for (const r of data.revivals) {
        if (!r?.Name) continue;
        const k = normEntityKey(r.Name);
        if (k) {
          tz.revivalDecisions[k] = {
            allowed: Boolean(r.allowed),
            reason: String(r.reason || '').trim(),
          };
        }
      }
    }
    if (Array.isArray(data.extraFacts)) {
      tz.newFactEntries = mergeUniqueStrings(tz.newFactEntries, data.extraFacts);
    }
  }

  setDraftOutput(narrative: string, options: Array<{ id: string; text: string }>, rawSaveData: any) {
    const tz = this.getTempZone();
    tz.narrative = narrative;
    tz.options = options.length > 0 ? options : [{ id: 'A', text: '继续' }];
    tz.rawSaveData = rawSaveData || {};
  }

  setRelationshipLeaps(
    leaps: VerifiedRelationshipLeap[],
    rejectedNotes: Array<{ characterName: string; leapType: string; reason: string }> = []
  ) {
    const tz = this.getTempZone();
    tz.relationshipLeaps = Array.isArray(leaps) ? leaps : [];
    for (const rej of rejectedNotes) {
      tz.auditLog.push(`[LeapRejected] ${rej.characterName}(${rej.leapType}): ${rej.reason}`);
    }
  }

  setItemAuditResults(res: {
    hallucinatedItems: string[];
    repairedNarrative?: string;
    discoveredItems: InventoryItem[];
    removedItems: string[];
    notes: string[];
  }) {
    const tz = this.getTempZone();
    tz.itemAuditResult = res;
    if (res.repairedNarrative && res.repairedNarrative.trim()) {
      tz.narrative = res.repairedNarrative.trim();
    }
    for (const note of res.notes || []) {
      tz.auditLog.push(`[ItemAudit] ${note}`);
    }
  }

  setCoherenceOverrides(overrides: {
    resolvedLocation?: string;
    resolvedTimeOverride?: {
      targetDayOffset?: number;
      targetHour?: number;
      targetMinute?: number;
      estimatedTotalMinutes?: number;
      hasExplicitEndClock?: boolean;
      hasExplicitDayJump?: boolean;
    };
    auditNote?: string;
  }) {
    const tz = this.getTempZone();
    if (overrides.resolvedLocation && overrides.resolvedLocation.trim()) {
      tz.resolvedLocation = overrides.resolvedLocation.trim();
    }
    if (overrides.resolvedTimeOverride) {
      tz.resolvedTimeOverride = overrides.resolvedTimeOverride;
    }
    if (overrides.auditNote) {
      tz.auditLog.push(overrides.auditNote);
    }
  }

  setPostNarrativeDynamicEvents(events: Array<{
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
  }>) {
    const tz = this.getTempZone();
    if (tz.narrativeMode !== 'event' || !Array.isArray(events) || events.length === 0) return;

    const curDay = Math.max(1, Number(tz.fixedState.Day) || 1);
    const rosterForPost = [
      tz.fixedState.Protagonist?.Name || '主角',
      ...(tz.fixedState.Characters || []).map(c => c.Name),
      ...(tz.fixedState.SecondaryCharacters || []).map(s => s.Name),
    ];

    const converted: WorldEventNode[] = [];
    for (let idx = 0; idx < Math.min(4, events.length); idx++) {
      const item = events[idx];
      if (!item?.title || !item?.summary) continue;
      const cleanTitle = String(item.title).trim();
      const normArch = normalizeEventArchetype(item.eventArchetype, cleanTitle, String(item.summary), 'character_arc');
      const offsetDay = item.targetDayOffset !== undefined && Number.isFinite(Number(item.targetDayOffset)) && Number(item.targetDayOffset) >= 0
        ? curDay + Math.floor(Number(item.targetDayOffset))
        : undefined;
      const startH = item.startHour !== undefined && Number.isFinite(Number(item.startHour)) ? Math.max(0, Math.min(23, Math.floor(Number(item.startHour)))) : undefined;
      const startM = item.startMinute !== undefined && Number.isFinite(Number(item.startMinute)) ? Math.max(0, Math.min(59, Math.floor(Number(item.startMinute)))) : undefined;
      const dueH = item.dueHour !== undefined && Number.isFinite(Number(item.dueHour)) ? Math.max(0, Math.min(23, Math.floor(Number(item.dueHour)))) : undefined;
      const dueM = item.dueMinute !== undefined && Number.isFinite(Number(item.dueMinute)) ? Math.max(0, Math.min(59, Math.floor(Number(item.dueMinute)))) : undefined;

      const attendees = Array.isArray(item.attendees) ? item.attendees.map(x => String(x || '').trim()).filter(Boolean) : [];
      const locStr = item.location ? String(item.location).trim() : undefined;

      const built = classifyAndEnrichEvent({
        id: `evt_post_${curDay}_${Date.now().toString(36).slice(-4)}_${idx + 1}`,
        title: cleanTitle,
        category: normArch === 'clue_discovery' ? 'faction_scheme' : 'character_arc',
        scale: 'small',
        eventArchetype: normArch,
        hiddenUntilReady: normArch === 'appointment' ? false : undefined,
        location: locStr,
        timeWindowText: item.timeWindowText ? String(item.timeWindowText).trim() : undefined,
        attendees,
        involvedCharacters: attendees,
        purpose: item.purpose ? String(item.purpose).trim() : undefined,
        summary: String(item.summary).trim(),
        foreshadowHint: item.timeWindowText && locStr
          ? `约定与动向：${item.timeWindowText} · ${locStr}（${cleanTitle}）`
          : cleanTitle,
        status: 'foreshadowed',
        priority: normArch === 'appointment' ? 84 : 74,
        isDynamic: true,
        conditions: {
          ...(offsetDay !== undefined ? { minDay: offsetDay, maxDay: offsetDay } : {}),
          ...(startH !== undefined ? { startHour: startH, startMinute: startM ?? 0 } : {}),
          ...(dueH !== undefined ? { dueHour: dueH, dueMinute: dueM ?? 0 } : {}),
          ...(locStr ? { requiredLocationKeywords: [locStr] } : {}),
          ...(attendees.length ? { requiredAlive: attendees } : {}),
        },
      }, rosterForPost);

      converted.push(reconcileDynamicEventDayAndClock(built, tz.fixedState));
    }

    if (converted.length > 0) {
      const synced = syncEventsWithWorldLocations(
        converted,
        tz.worldZones,
        tz.worldLocations,
        tz.fixedState.World_Lore || ''
      );
      tz.worldZones = synced.zones;
      tz.worldLocations = synced.locations;
      const existingTitles = new Set(tz.newDynamicEvents.map(e => normEntityKey(e.title)));
      for (const ev of synced.events) {
        if (!existingTitles.has(normEntityKey(ev.title))) {
          tz.newDynamicEvents.push(ev);
          existingTitles.add(normEntityKey(ev.title));
        }
      }
    }
  }

  setNarrative(narrative: string) {
    const tz = this.getTempZone();
    tz.narrative = narrative;
  }

  setTransitionOverride(newTransition: string) {
    const tz = this.getTempZone();
    if (newTransition && newTransition.trim()) {
      tz.nextPlotTransition200 = newTransition.trim();
    }
  }

  /**
   * Step 8: Audit all invariants, merge into GameResponse.saveData,
   * clear tempZone, and verify cleared.
   */
  finalize(): GameResponse {
    const tz = this.getTempZone();
    const prev = tz.fixedState;
    const raw = tz.rawSaveData || {};

    // 0. Resolve Spatial Movement, Owned Bases, Strict Location Deduplication & Bidirectional Travel Estimate
    const fromCoords: Coords3D = prev.Current_Coords || tz.currentCoords || { x: 0, y: 0, z: 0 };
    const fromLocName = prev.Location || '起始地点';
    const rawCandLocation =
      (tz.resolvedLocation && tz.resolvedLocation.trim())
        ? tz.resolvedLocation.trim()
        : (raw.Location && String(raw.Location).trim())
          ? String(raw.Location).trim()
          : (tz.plannedMoveTarget?.movedToLocation || prev.Location);
    const boughtBaseFlag = /(?:买下|购置|盘下|收购|置办|买了).{0,16}(?:会所|别墅|庄园|公寓|房子|店|商铺|大楼|基地|根据地|据点)/.test(
      `${tz.userInput} ${tz.narrative}`
    );
    const knownCharsFinalize = buildSpatialKnownCharacters(prev);
    const worldLoreFinalize = prev.World_Lore || prev.Template_Description || '';
    const endLocRes = resolveOrCreateLocation({
      zones: tz.worldZones,
      locations: tz.worldLocations,
      name: rawCandLocation,
      relativeRef: `${tz.framework200 || ''} ${tz.narrative.slice(-450)}`,
      isOwnedBase: boughtBaseFlag ? true : undefined,
      currentCoords: fromCoords,
      currentLocationName: fromLocName,
      currentDay: prev.Day || 1,
      knownCharacters: knownCharsFinalize,
      worldLore: worldLoreFinalize,
      preferProximity: true,
    });
    tz.worldZones = endLocRes.zones;
    tz.worldLocations = endLocRes.locations;
    const resolvedEndLoc = endLocRes.location;
    const resolvedEndLocIsTransient = Boolean(endLocRes.isTransient);
    const resolvedFinalLocationPre = resolvedEndLocIsTransient
      ? (rawCandLocation || resolvedEndLoc.name)
      : resolvedEndLoc.name;
    const resolvedCurrentLocationIdPre = resolvedEndLocIsTransient
      ? (prev.Current_Location_Id || tz.worldLocations[0]?.id || '')
      : resolvedEndLoc.id;

    const travelEstimate = estimateTravelTimeWindow({
      fromCoords,
      toCoords: resolvedEndLoc.coords,
      mode: tz.plannedMoveTarget?.travelMode,
      lore: prev.World_Lore || prev.Template_Description || '',
      userInput: tz.userInput,
      narrative: tz.narrative,
    });

    // 1. Dual-Mode Clock & Calendar Advancement (elapsed + explicit/NLP target arrival time + travel bounds + multi-day/sleep rollover)
    let clock = resolveTurnClock({
      prevState: prev,
      rawSaveData: raw,
      narrative: tz.narrative,
      userInput: tz.userInput,
      travelEstimate,
      auditTimeOverride: tz.resolvedTimeOverride,
    });

    const spatialRecon = reconcileNarrativeTravelTimeText({
      narrative: tz.narrative,
      fromLocName,
      toLocName: resolvedFinalLocationPre,
      fromCoords,
      toCoords: resolvedEndLoc.coords,
      travelEstimate,
      actualElapsedMinutes: clock.Time_Spent,
    });
    if (spatialRecon.corrected) {
      tz.narrative = spatialRecon.updatedNarrative;
      if (spatialRecon.adjustedElapsedMinutes > clock.Time_Spent) {
        const deltaExtra = spatialRecon.adjustedElapsedMinutes - clock.Time_Spent;
        const extraClock = advanceGameClock(clock.Day, clock.Hour, clock.Minute, deltaExtra, {
          Year: clock.Year,
          Month: clock.Month,
          DayOfMonth: clock.DayOfMonth,
        });
        clock = {
          ...extraClock,
          Time_Spent: spatialRecon.adjustedElapsedMinutes,
          Time_Spent_Label: formatElapsedLabel(spatialRecon.adjustedElapsedMinutes),
        };
      }
      if (spatialRecon.reason) {
        tz.auditLog.push(`[SpatialRecon] ${spatialRecon.reason}`);
      }
    }
    tz.finalMinutesElapsed = clock.Time_Spent;

    // 2. Plot Mode Tracking & Plot_Transition_200 Rule
    const totalPlots = Array.isArray(prev.Main_Plot) ? prev.Main_Plot.length : 0;
    const prevPlotIndex = Math.max(0, Number(prev.Current_Plot_Index) || 0);
    const prevTurnsOnNode = Math.max(0, Number(prev.Plot_Flags?.Plot_Turns_On_Node) || 0);
    const requestedIndex = raw.Current_Plot_Index !== undefined ? Number(raw.Current_Plot_Index) : prevPlotIndex;

    let finalPlotIndex = prevPlotIndex;
    if (tz.modes.plotMode && totalPlots > 0) {
      const clampedRequested = Math.max(prevPlotIndex, Math.min(totalPlots - 1, Math.floor(requestedIndex)));
      // Respect PlotSpeed guard: Lv.1 slow must spend at least 3 turns on node unless explicit Follow Plot command
      const isExplicitFollow = /按剧情模式推进|Follow Plot/i.test(tz.userInput);
      if (tz.modes.plotSpeed === 1 && !isExplicitFollow && prevTurnsOnNode < 3) {
        finalPlotIndex = prevPlotIndex;
        tz.auditLog.push('PlotSpeed Lv.1 guard kept Current_Plot_Index unchanged.');
      } else if (clampedRequested > prevPlotIndex + 1 && tz.modes.plotSpeed < 5) {
        // Prevent skipping multiple plot nodes in a single turn
        finalPlotIndex = prevPlotIndex + 1;
        tz.auditLog.push('Clamped multi-node jump to +1 step.');
      } else {
        finalPlotIndex = clampedRequested;
      }
    }
    tz.nextPlotIndex = finalPlotIndex;

    const plotIndexChanged = finalPlotIndex > prevPlotIndex;
    const nextTurnsOnNode = plotIndexChanged ? 0 : prevTurnsOnNode + 1;

    const prevTransition = prev.Plot_Transition_200 || prev.Plot_Transition_Detail || '';
    let finalTransition200 = prevTransition;
    if (tz.modes.plotMode) {
      if (plotIndexChanged) {
        // Must update Plot_Transition_200 when advancing to a new plot node
        const candidateTrans = tz.nextPlotTransition200 && tz.nextPlotTransition200 !== prevTransition
          ? tz.nextPlotTransition200
          : (raw.Plot_Transition_200 || raw.Plot_Transition_Detail || '');
        finalTransition200 = (candidateTrans && candidateTrans.trim()) ? candidateTrans.trim() : prevTransition;
      } else {
        // Strictly preserve existing transition when plot node has NOT changed
        finalTransition200 = prevTransition;
      }
    }

    // 3. Apply Alias Merges + Characters Merge, Death Lock & Strict Revival Guard, New Female Import
    const protAgeForAudit = prev.Protagonist?.Age || 20;
    const baseFemales: Character[] = (prev.Characters || [])
      .filter((c) => !isSameAsProtagonist(c, prev.Protagonist))
      .map((c) => ({ ...c }));
    const baseSecondary: SecondaryCharacter[] = (prev.SecondaryCharacters || [])
      .filter((s) => !isSameAsProtagonist(s, prev.Protagonist))
      .map((s) => ({ ...s }));

    for (const am of tz.aliasMerges || []) {
      if (am.role === 'female') {
        const idx = resolveEntityIndex(baseFemales, am.existingName);
        if (idx >= 0) {
          const target = baseFemales[idx];
          const extraAliases = [am.newAlias, am.canonicalName && am.canonicalName !== target.Name ? target.Name : undefined].filter(Boolean) as string[];
          if (am.canonicalName && am.canonicalName.trim() && am.canonicalName.trim() !== target.Name) {
            target.Name = am.canonicalName.trim();
          }
          target.Aliases = mergeUniqueStrings(target.Aliases, extraAliases).filter(
            (a) => normEntityKey(a) !== normEntityKey(target.Name)
          );
          if (am.updatedIdentity) target.Identity = am.updatedIdentity;
        }
      } else if (am.role === 'secondary') {
        const idx = resolveEntityIndex(baseSecondary, am.existingName);
        if (idx >= 0) {
          const target = baseSecondary[idx];
          const extraAliases = [am.newAlias, am.canonicalName && am.canonicalName !== target.Name ? target.Name : undefined].filter(Boolean) as string[];
          if (am.canonicalName && am.canonicalName.trim() && am.canonicalName.trim() !== target.Name) {
            target.Name = am.canonicalName.trim();
          }
          target.Aliases = mergeUniqueStrings(target.Aliases, extraAliases).filter(
            (a) => normEntityKey(a) !== normEntityKey(target.Name)
          );
          if (am.updatedIdentity) target.Identity = am.updatedIdentity;
        }
      }
    }

    const newlyRecordedDeaths: Array<{ Name: string; Day: number; Reason: string }> = [];
    const lookupAuditMap = <T,>(mapObj: Record<string, T>, entity: { Name?: string; Aliases?: string[] }): T | undefined => {
      for (const k of getEntityKeySet(entity)) {
        if (mapObj[k] !== undefined) return mapObj[k];
      }
      return undefined;
    };

    const rawChars: any[] = Array.isArray(raw.Characters) ? raw.Characters : [];
    const matchedRawIndices = new Set<number>();

    const findFemalePatch = (charEntity: Character) => {
      const charKeys = getEntityKeySet(charEntity);
      for (let i = 0; i < rawChars.length; i++) {
        const rc = rawChars[i];
        if (!rc?.Name) continue;
        const rcKeys = getEntityKeySet(rc);
        for (const k of rcKeys) {
          if (charKeys.has(k)) {
            matchedRawIndices.add(i);
            return rc;
          }
        }
      }
      return undefined;
    };

    const updatedCharacters: Character[] = baseFemales.map((prevChar) => {
      const patch = findFemalePatch(prevChar);
      const wasDead = isCharacterDead(prevChar);
      const deathEvent = lookupAuditMap(tz.deathEvents, prevChar);
      const revivalAudit = lookupAuditMap(tz.revivalDecisions, prevChar);

      let resolvedStatus = tz.characterStatusUpdates[prevChar.Name.trim()]
        || (patch?.Status ? normalizeStatus(patch.Status) : normalizeStatus(prevChar.Status));

      if (wasDead) {
        if (revivalAudit?.allowed === true) {
          // Strict revival passed: unlock back to Active & record canon revival
          const revivalNote = `第${clock.Day}天通过【${revivalAudit.reason || '世界观合法复活代价'}】重获新生`;
          tz.newFactEntries = mergeUniqueStrings(tz.newFactEntries, [`${prevChar.Name} ${revivalNote}`]);
          return {
            ...prevChar,
            Status: 'Active',
            IsDead: false,
            Death_Reason: undefined,
            Dead_At_Day: undefined,
            Current_Status: patch?.Current_Status || '刚经历复活',
            Important_Experiences: mergeUniqueStrings(prevChar.Important_Experiences, [revivalNote]),
          };
        }
        // Locked Dead: freeze stats, outfit, appearance, affection, corruption; forbid casual revival
        return {
          ...prevChar,
          Status: 'Dead',
          IsDead: true,
          Death_Reason: prevChar.Death_Reason || '已在剧情中死亡',
          Dead_At_Day: prevChar.Dead_At_Day ?? clock.Day,
          Current_Status: `已故（${prevChar.Death_Reason || '无法交互'}）`,
        };
      }

      const becomesDead =
        Boolean(deathEvent?.dead) ||
        resolvedStatus === 'Dead' ||
        Boolean(patch?.IsDead);

      if (becomesDead) {
        const reason = String(
          deathEvent?.reason || patch?.Death_Reason || patch?.Current_Status || '在剧情冲突中死亡'
        ).trim();
        const deathNote = `第${clock.Day}天于「${tz.resolvedLocation || raw.Location || prev.Location}」死亡（${reason}）`;
        newlyRecordedDeaths.push({ Name: prevChar.Name, Day: clock.Day, Reason: reason });
        tz.newFactEntries = mergeUniqueStrings(tz.newFactEntries, [`【死亡】${prevChar.Name} ${deathNote}`]);
        return {
          ...prevChar,
          Status: 'Dead',
          IsDead: true,
          Death_Reason: reason,
          Dead_At_Day: clock.Day,
          Current_Status: `已故（${reason}）`,
          Important_Experiences: mergeUniqueStrings(prevChar.Important_Experiences, [deathNote]),
        };
      }

      const leapForChar = (tz.relationshipLeaps || []).find(
        (lp) => normEntityKey(lp.characterName) === normEntityKey(prevChar.Name)
      );
      const isOnline = resolvedStatus !== 'Offline' || Boolean(leapForChar);
      const mergedAliases = mergeUniqueStrings(prevChar.Aliases, patch?.Aliases).filter(
        (a) => normEntityKey(a) !== normEntityKey(prevChar.Name)
      );

      const prevSecrets = Array.isArray(prevChar.Known_Secrets) ? prevChar.Known_Secrets : [];
      const addSecrets = Array.isArray(patch?.Known_Secrets)
        ? patch.Known_Secrets.map((s: any) => String(s || '').trim()).filter((s: string) => s && !prevSecrets.includes(s))
        : [];

      const explicitRevealForChar = (tz.pendingSecretReveals || []).some(
        (sr) => sr?.characterName && resolveEntityIndex([prevChar], sr.characterName) >= 0
      );
      const explicitAgendaForChar = (tz.pendingAgendaUpdates || []).find(
        (au) => au?.characterName && resolveEntityIndex([prevChar], au.characterName) >= 0
      )?.newStage;
      const anchorAndAgenda = mergeCharacterAnchorAndAgenda(prevChar, patch, {
        day: clock.Day,
        explicitReveal: explicitRevealForChar,
        explicitAgendaStage: explicitAgendaForChar,
      });

      if (!isOnline) {
        // Offline female: smart subtle recent status update + progressive Bio/Age/Identity repair + locked Core anchor
        const offlineProf = mergeProgressiveProfileFields(prevChar, patch, clock, protAgeForAudit, false);
        return {
          ...prevChar,
          ...offlineProf,
          ...anchorAndAgenda,
          Aliases: mergedAliases,
          Known_Secrets: [...prevSecrets, ...addSecrets],
          Status: 'Offline',
          Current_Status: (patch?.Current_Status && String(patch.Current_Status).trim())
            ? String(patch.Current_Status).trim()
            : prevChar.Current_Status,
          Recent_Experiences: (patch?.Recent_Experiences && String(patch.Recent_Experiences).trim())
            ? String(patch.Recent_Experiences).trim()
            : prevChar.Recent_Experiences,
        };
      }

      // Online female: full update with strict invariants + verified relationship step-jump integration + progressive profile enrichment
      const prevAff = prevChar.Affection ?? 0;
      let nextAff = prevAff;
      if (patch?.Affection !== undefined) {
        const candidateAff = round1(patch.Affection, prevAff);
        if (tz.modes.realityMode) {
          const delta = candidateAff - prevAff;
          const cappedDelta = delta > 1.5 ? 1.5 : (delta < -10 ? -10 : delta);
          nextAff = round1(Math.max(0, Math.min(100, prevAff + cappedDelta)), prevAff);
        } else {
          nextAff = round1(Math.max(0, Math.min(100, candidateAff)), prevAff);
        }
      }
      if (leapForChar && leapForChar.affectionDelta !== 0) {
        const leapedAff = round1(Math.max(0, Math.min(100, prevAff + leapForChar.affectionDelta)), nextAff);
        nextAff = leapForChar.affectionDelta > 0 ? Math.max(nextAff, leapedAff) : Math.min(nextAff, leapedAff);
      }

      const prevCor = prevChar.Corruption ?? 0;
      let nextCor = prevCor;
      if (patch?.Corruption !== undefined) {
        const candidateCor = round1(patch.Corruption, prevCor);
        if (tz.modes.realityMode) {
          const delta = candidateCor - prevCor;
          const cappedDelta = delta > 1.0 ? 1.0 : (delta < -10 ? -10 : delta);
          nextCor = round1(Math.max(0, Math.min(100, prevCor + cappedDelta)), prevCor);
        } else {
          nextCor = round1(Math.max(0, Math.min(100, candidateCor)), prevCor);
        }
      }
      if (leapForChar && leapForChar.corruptionDelta !== 0) {
        const leapedCor = round1(Math.max(0, Math.min(100, prevCor + leapForChar.corruptionDelta)), nextCor);
        nextCor = leapForChar.corruptionDelta > 0 ? Math.max(nextCor, leapedCor) : Math.min(nextCor, leapedCor);
      }

      const onlineProf = mergeProgressiveProfileFields(prevChar, patch, clock, protAgeForAudit, true);

      const prevExp = Array.isArray(prevChar.Important_Experiences) ? prevChar.Important_Experiences : [];
      const addExp = Array.isArray(patch?.Important_Experiences)
        ? patch.Important_Experiences.map((e: any) => String(e || '').trim()).filter((e: string) => e && !prevExp.includes(e))
        : [];
      const leapExpNote = leapForChar
        ? [`[第${clock.Day}天·关系阶跃] ${leapForChar.reason}（好感 ${leapForChar.affectionDelta >= 0 ? '+' : ''}${leapForChar.affectionDelta}${leapForChar.corruptionDelta ? ` / 调教 +${leapForChar.corruptionDelta}` : ''}）`]
        : [];
      const mergedExp = [...prevExp, ...addExp, ...leapExpNote];

      const charPowerProfile = inferWorldPowerSystemProfile(
        `${prev.World_Lore || ''} ${prev.Plot_Outline || ''} ${prev.Template_Name || ''}`,
        undefined,
        prevChar.PowerSystem?.SystemName || prev.Protagonist?.PowerSystem?.SystemName
      );
      const mergedPower = patch?.PowerSystem
        ? sanitizeCharacterPowerSystem(patch.PowerSystem, charPowerProfile, prevChar.PowerSystem, {
            allowSkillLevelUp: detectCombatOrPowerIntent(tz.userInput, tz.narrative),
          })
        : prevChar.PowerSystem;

      const nextRelationship =
        leapForChar?.newRelationshipLabel && leapForChar.newRelationshipLabel.length > 1
          ? leapForChar.newRelationshipLabel
          : (patch?.Relationship && String(patch.Relationship).trim().length > 1 && !SELF_MARKER_REGEX.test(String(patch.Relationship).trim()))
            ? String(patch.Relationship).trim()
            : prevChar.Relationship;

      return {
        ...prevChar,
        ...onlineProf,
        ...anchorAndAgenda,
        Aliases: mergedAliases,
        Status: resolvedStatus,
        Current_Status: patch?.Current_Status || prevChar.Current_Status,
        Tension_Level: patch?.Tension_Level || prevChar.Tension_Level,
        Relationship: nextRelationship,
        Affection: nextAff,
        Corruption: nextCor,
        Known_Secrets: [...prevSecrets, ...addSecrets],
        Recent_Experiences: patch?.Recent_Experiences || prevChar.Recent_Experiences,
        Important_Experiences: mergedExp,
        Inter_Relationships: sanitizeInterRelationships(prevChar.Inter_Relationships, patch?.Inter_Relationships),
        PowerSystem: mergedPower,
      };
    });

    // Append vetted new romanceable female characters imported in Call A (matching any Call B delta patch)
    for (const newF of tz.newRomanceableFemales || []) {
      if (isSameAsProtagonist(newF, prev.Protagonist)) continue;
      if (resolveEntityIndex(updatedCharacters, newF.Name, newF.Aliases) >= 0) continue;
      const patchIdx = rawChars.findIndex((rc, i) => !matchedRawIndices.has(i) && rc?.Name && resolveEntityIndex([newF], rc.Name, rc.Aliases) >= 0);
      const patch = patchIdx >= 0 ? rawChars[patchIdx] : undefined;
      const cappedAff = Math.min(20, Math.max(0, round1(patch?.Affection, newF.Affection ?? 8.0)));
      const cappedCor = Math.min(10, Math.max(0, round1(patch?.Corruption, newF.Corruption ?? 0)));
      const deathEvent = lookupAuditMap(tz.deathEvents, newF);
      const isNewDead = Boolean(deathEvent?.dead) || normalizeStatus(patch?.Status) === 'Dead' || Boolean(patch?.IsDead) || isCharacterDead(newF);
      if (isNewDead && !isCharacterDead(newF)) {
        const reason = String(deathEvent?.reason || patch?.Death_Reason || '在本轮死亡').trim();
        newlyRecordedDeaths.push({ Name: newF.Name, Day: clock.Day, Reason: reason });
      }
      const newProf = mergeProgressiveProfileFields(newF, patch, clock, protAgeForAudit, !isNewDead);
      const newSecrets = mergeUniqueStrings(
        newF.Known_Secrets,
        Array.isArray(patch?.Known_Secrets) ? patch.Known_Secrets.map((s: any) => String(s || '').trim()) : []
      );
      const newAnchorAndAgenda = mergeCharacterAnchorAndAgenda(newF, patch, { day: clock.Day });
      updatedCharacters.push({
        ...newF,
        ...newProf,
        ...newAnchorAndAgenda,
        Affection: cappedAff,
        Initial_Affection: cappedAff,
        Corruption: cappedCor,
        Initial_Corruption: cappedCor,
        Known_Secrets: newSecrets,
        Current_Status: isNewDead ? `已故（${deathEvent?.reason || patch?.Death_Reason || '死亡'}）` : (patch?.Current_Status || newF.Current_Status),
        Recent_Experiences: patch?.Recent_Experiences || newF.Recent_Experiences,
        Inter_Relationships: sanitizeInterRelationships(newF.Inter_Relationships, patch?.Inter_Relationships),
        Status: isNewDead ? 'Dead' : normalizeStatus(patch?.Status || newF.Status),
        IsDead: isNewDead,
        Death_Reason: isNewDead ? String(deathEvent?.reason || patch?.Death_Reason || newF.Death_Reason || '死亡').trim() : undefined,
        Dead_At_Day: isNewDead ? clock.Day : undefined,
      });
      tz.newFactEntries = mergeUniqueStrings(tz.newFactEntries, [
        `第${clock.Day}天新增重要可攻略女性角色「${newF.Name}」（${newProf.Age}岁｜身份：${newProf.Identity || newF.Relationship}）`,
      ]);
    }

    // 4. Secondary Characters Merge & Audit (Alias matching, Dead Lock, vetted additions, zero duplication)
    const rawSec: any[] = Array.isArray(raw.SecondaryCharacters) ? raw.SecondaryCharacters : [];
    const findSecPatch = (sec: SecondaryCharacter) => {
      const secKeys = getEntityKeySet(sec);
      return rawSec.find((rs) => {
        if (!rs?.Name) return false;
        const rsKeys = getEntityKeySet(rs);
        for (const k of rsKeys) {
          if (secKeys.has(k)) return true;
        }
        return false;
      });
    };

    const mergedSecondary: SecondaryCharacter[] = baseSecondary.map((prevSec) => {
      const name = String(prevSec?.Name || '').trim();
      const patch = findSecPatch(prevSec);
      const wasDead = isCharacterDead(prevSec);
      const deathEvent = lookupAuditMap(tz.deathEvents, prevSec);
      const revivalAudit = lookupAuditMap(tz.revivalDecisions, prevSec);

      if (wasDead) {
        if (revivalAudit?.allowed === true) {
          const revNote = `第${clock.Day}天通过【${revivalAudit.reason || '世界观合法复活代价'}】复活`;
          tz.newFactEntries = mergeUniqueStrings(tz.newFactEntries, [`${name} ${revNote}`]);
          return {
            ...prevSec,
            Status: 'Active',
            IsDead: false,
            Death_Reason: undefined,
            Dead_At_Day: undefined,
            Current_Status: patch?.Current_Status || '刚经历复活',
          };
        }
        return {
          ...prevSec,
          Status: 'Dead',
          IsDead: true,
          Death_Reason: prevSec.Death_Reason || '已在剧情中死亡',
          Dead_At_Day: prevSec.Dead_At_Day ?? clock.Day,
          Current_Status: `已故（${prevSec.Death_Reason || '无法交互'}）`,
        };
      }

      const nextStatus = tz.secondaryStatusUpdates[name]
        || (patch?.Status ? normalizeStatus(patch.Status) : normalizeStatus(prevSec.Status));

      if (Boolean(deathEvent?.dead) || nextStatus === 'Dead' || Boolean(patch?.IsDead)) {
        const reason = String(deathEvent?.reason || patch?.Death_Reason || patch?.Current_Status || '已在剧情中死亡').trim();
        newlyRecordedDeaths.push({ Name: name, Day: clock.Day, Reason: reason });
        tz.newFactEntries = mergeUniqueStrings(tz.newFactEntries, [`【死亡】配角${name} 第${clock.Day}天死亡（${reason}）`]);
        return {
          ...prevSec,
          Status: 'Dead',
          IsDead: true,
          Death_Reason: reason,
          Dead_At_Day: clock.Day,
          Current_Status: `已故（${reason}）`,
        };
      }

      if (nextStatus === 'Offline') {
        return {
          ...prevSec,
          Status: 'Offline',
        };
      }

      return {
        ...prevSec,
        Aliases: mergeUniqueStrings(prevSec.Aliases, patch?.Aliases).filter((a) => normEntityKey(a) !== normEntityKey(name)),
        Identity: patch?.Identity ? String(patch.Identity).trim() : prevSec.Identity,
        Status: nextStatus,
        Bio: (patch?.Bio && String(patch.Bio).trim()) ? String(patch.Bio).trim() : prevSec.Bio,
        Current_Status: patch?.Current_Status || prevSec.Current_Status,
      };
    });

    for (const newSec of tz.newSecondaryCharacters) {
      if (resolveEntityIndex(mergedSecondary, newSec.Name, newSec.Aliases) < 0) {
        const deathEvent = lookupAuditMap(tz.deathEvents, newSec);
        const deadOnArrival = Boolean(deathEvent?.dead);
        mergedSecondary.push({
          ...newSec,
          Status: deadOnArrival ? 'Dead' : 'Active',
          IsDead: deadOnArrival,
          Death_Reason: deadOnArrival ? deathEvent?.reason : undefined,
          Dead_At_Day: deadOnArrival ? clock.Day : undefined,
        });
      }
    }

    // Unified Zero-Duplication Guarantee across Protagonist / Characters / SecondaryCharacters (also drops promoted secondaries!)
    const prevProt = prev.Protagonist;
    const dedupedRoster = deduplicateGameRoster(
      prevProt?.Name || '主角',
      prevProt?.Aliases,
      updatedCharacters,
      mergedSecondary,
      prevProt
    );

    // 5. Protagonist Merge & Inventory/Money/Stats Reconciliation
    const rawProt = raw.Protagonist || {};
    const prevMoney = Number(prev.Money ?? prevProt?.Money ?? 0);
    const rawMoneyCandidate = raw.Money !== undefined && Number.isFinite(Number(raw.Money))
      ? Number(raw.Money)
      : (rawProt.Money !== undefined && Number.isFinite(Number(rawProt.Money)) ? Number(rawProt.Money) : undefined);
    const moneyReconcile = reconcileMoneyWithPriceTableAndNarrative(prevMoney, rawMoneyCandidate, prev, tz.userInput, tz.narrative);
    if (moneyReconcile.reason) tz.auditLog.push(`[MoneyAudit] ${moneyReconcile.reason}`);
    const nextMoney = moneyReconcile.nextMoney;

    const rawEchoedInv = Array.isArray(raw.Inventory)
      ? raw.Inventory
      : (Array.isArray(rawProt.Inventory) ? rawProt.Inventory : []);
    const auditedFreshInv = tz.itemAuditResult?.discoveredItems || [];
    const rawRemovedInv = [
      ...(Array.isArray(raw.Removed_Inventory) ? raw.Removed_Inventory : []),
      ...(Array.isArray(rawProt.Removed_Inventory) ? rawProt.Removed_Inventory : []),
      ...(tz.itemAuditResult?.removedItems || []),
    ];
    // Step 1: Merge raw LLM saveData.Inventory non-additively, skipping items already verified in auditedFreshInv so newly bought stackables get exact +delta once
    const filteredEchoInv = auditedFreshInv.length > 0
      ? rawEchoedInv.filter((it: any) => !auditedFreshInv.some((fresh) => areSameInventoryItem(it, fresh)))
      : rawEchoedInv;
    const afterEchoInv = mergeInventoryList(prev.Inventory || [], filteredEchoInv, [], { treatAddedAsDelta: false });
    // Step 2: Merge truly newly audited discoveries additively for stackables (unique/special items STILL strictly stay 1!) and apply removals
    const prevInv = mergeInventoryList(afterEchoInv, auditedFreshInv, rawRemovedInv, { treatAddedAsDelta: true });

    const prevProtExp = Array.isArray(prevProt?.Important_Experiences) ? prevProt.Important_Experiences : [];
    const addProtExp = Array.isArray(rawProt.Important_Experiences)
      ? rawProt.Important_Experiences.map((e: any) => String(e || '').trim()).filter((e: string) => e && !prevProtExp.includes(e))
      : [];

    const parseProStat = (rawVal: any, prevVal: any, fallback: number, minVal: number = 0): number => {
      const base = Number.isFinite(Number(prevVal)) ? Number(prevVal) : fallback;
      if (rawVal !== undefined && Number.isFinite(Number(rawVal))) {
        const cand = Math.round(Number(rawVal));
        const delta = cand - base;
        const clampedDelta = Math.max(-15, Math.min(15, delta));
        return Math.max(minVal, Math.min(100, base + clampedDelta));
      }
      return Math.max(minVal, Math.min(100, Math.round(base)));
    };

    // Charm & Intelligence are computed authoritatively in Step 7B (smooth, non-oscillating progression)
    // rather than trusting erratic per-turn ±15 LLM JSON guesses!
    const mergedCharm = Math.max(0, Math.min(100, round1(prevProt?.Charm ?? prev.Player_Stats?.Charm, 50)));
    const mergedIntel = Math.max(0, Math.min(100, round1(prevProt?.Intelligence ?? prev.Player_Stats?.Intelligence, 50)));
    const mergedStamina = parseProStat(rawProt.Stamina ?? raw.Player_Stats?.Stamina, prevProt?.Stamina ?? prev.Player_Stats?.Stamina, 90);
    const mergedStatusScore = parseProStat(rawProt.StatusScore ?? raw.Player_Stats?.Status, prevProt?.StatusScore ?? prev.Player_Stats?.Status, 85, 5);

    const mergedProtagonist: Protagonist | undefined = prevProt
      ? {
          ...prevProt,
          Status: 'Active',
          Money: nextMoney,
          Charm: mergedCharm,
          Intelligence: mergedIntel,
          Stamina: mergedStamina,
          StatusScore: mergedStatusScore,
          StatusLabel: computeStatusLabel(mergedStatusScore, mergedStamina <= 25),
          Inventory: prevInv.map(getInventoryItemName),
          Current_Status: rawProt.Current_Status || prevProt.Current_Status,
          Outfit: (rawProt.Outfit && String(rawProt.Outfit).trim().length >= 30) ? String(rawProt.Outfit).trim() : prevProt.Outfit,
          Recent_Experiences: rawProt.Recent_Experiences || prevProt.Recent_Experiences,
          Important_Experiences: [...prevProtExp, ...addProtExp],
          PowerSystem: (() => {
            const protProfile = inferWorldPowerSystemProfile(
              `${prev.World_Lore || ''} ${prev.Plot_Outline || ''} ${prev.Template_Name || ''}`,
              undefined,
              prevProt.PowerSystem?.SystemName || rawProt.PowerSystem?.SystemName
            );
            return rawProt.PowerSystem
              ? sanitizeCharacterPowerSystem(rawProt.PowerSystem, protProfile, prevProt.PowerSystem, {
                  allowSkillLevelUp: detectCombatOrPowerIntent(tz.userInput, tz.narrative),
                })
              : (prevProt.PowerSystem ? sanitizeCharacterPowerSystem(prevProt.PowerSystem, protProfile, prevProt.PowerSystem) : prevProt.PowerSystem);
          })(),
        }
      : undefined;

    const resolvedFinalLocation = resolvedFinalLocationPre;

    // 6. Anti-Retcon Memory Ledger & Chronicles Accumulation
    const turnFactSummary = (raw.Recent_Event && String(raw.Recent_Event).trim())
      ? String(raw.Recent_Event).trim()
      : (tz.framework200 ? tz.framework200.slice(0, 120) : tz.userInput.slice(0, 80));
    const turnLedgerBase = `[第${clock.Day}天 ${clock.Time} · ${resolvedFinalLocation}] ${turnFactSummary}`;
    const rawFactsFromSave: string[] = Array.isArray(raw.Memory_Ledger)
      ? raw.Memory_Ledger.map((f: any) => String(f || '').trim()).filter(Boolean)
      : [];
    const combinedLedger = mergeUniqueStrings(prev.Memory_Ledger, [
      turnLedgerBase,
      ...tz.newFactEntries.map((f) => `[第${clock.Day}天] ${f}`),
      ...rawFactsFromSave,
    ]).slice(-90);

    const prevChronicles = Array.isArray(prev.Chronicles) ? [...prev.Chronicles] : [];
    const aiChronicles = Array.isArray(raw.Chronicles) ? raw.Chronicles : [];
    const autoChronicle = {
      day: clock.Day,
      time: clock.Time,
      location: resolvedFinalLocation,
      summary: turnFactSummary,
    };
    const mergedChronicles = [...prevChronicles, ...aiChronicles, autoChronicle];

    // 6B. Birthday & Calendar Year Rollover Aging (Heroines + Protagonist; Deceased characters never age)
    const prevCal = resolveStateCalendar(prev);
    const birthdayFacts: string[] = [];
    const birthdayChronicles: Array<{ day: number; time: string; location: string; summary: string }> = [];
    const agedFemales = syncCharacterBirthdaysAndAges(
      dedupedRoster.characters,
      prevCal,
      clock,
      birthdayFacts,
      birthdayChronicles,
      { day: clock.Day, time: clock.Time, location: resolvedFinalLocation, isProtagonist: false }
    );
    dedupedRoster.characters = agedFemales;
    let finalMergedProtagonist = mergedProtagonist;
    if (finalMergedProtagonist) {
      const [agedProt] = syncCharacterBirthdaysAndAges(
        [finalMergedProtagonist],
        prevCal,
        clock,
        birthdayFacts,
        birthdayChronicles,
        { day: clock.Day, time: clock.Time, location: resolvedFinalLocation, isProtagonist: true }
      );
      finalMergedProtagonist = agedProt;
    }
    if (birthdayFacts.length > 0) {
      combinedLedger.push(...birthdayFacts);
      mergedChronicles.push(...birthdayChronicles);
    }

    // 6C. Record Verified Relationship Step-Jumps into Plot_Flags, Memory_Ledger & Chronicles
    const nextPlotFlags: Record<string, any> = {
      ...(prev.Plot_Flags || {}),
      ...(raw.Plot_Flags || {}),
      Weather_Last_Total_Min: tz.weatherResult.nextWeatherTimestamp,
      Plot_Turns_On_Node: nextTurnsOnNode,
    };
    for (const lp of tz.relationshipLeaps || []) {
      if (lp.flagKey) nextPlotFlags[lp.flagKey] = true;
      const leapSummary = `💫【关系阶跃】与「${lp.characterName}」${lp.reason}（好感度 ${lp.affectionDelta >= 0 ? '+' : ''}${lp.affectionDelta}${lp.corruptionDelta ? `，调教度 +${lp.corruptionDelta}` : ''}）`;
      combinedLedger.push(`[第${clock.Day}天 ${clock.Time}] ${leapSummary}`);
      mergedChronicles.push({
        day: clock.Day,
        time: clock.Time,
        location: resolvedFinalLocation,
        summary: leapSummary,
      });
    }

    const prevDeadLog = Array.isArray(prev.Dead_Log) ? [...prev.Dead_Log] : [];
    const nextDeadLog = [...prevDeadLog];
    for (const nd of newlyRecordedDeaths) {
      if (!nextDeadLog.some((x) => normEntityKey(x.Name) === normEntityKey(nd.Name))) {
        nextDeadLog.push(nd);
      }
    }

    // 7. Event Trigger Mode Graph Settlement & Outcome Effects (Only active when narrativeMode === 'event')
    let nextWorldEvents: WorldEventNode[] | undefined = prev.World_Events;
    let nextCompletedEvents: WorldEventNode[] | undefined = prev.Completed_Events;
    let nextAbolishedEvents: WorldEventNode[] | undefined = prev.Abolished_Events;

    // Update continuous wakefulness / sleep tracking across turns + school leave sync
    const endTotalMinutes = (clock.Day - 1) * 1440 + clock.Hour * 60 + clock.Minute;
    const didSleepInTurn =
      (/(?:睡觉|睡了一觉|睡到天亮|睡到明天|入睡|歇息一夜|沉沉睡去)/.test(`${tz.userInput} ${tz.narrative.slice(-500)}`) && clock.Time_Spent >= 240)
      || (clock.Time_Spent >= 360 && clock.Hour >= 5 && clock.Hour <= 10 && prev.Hour >= 21);
    if (didSleepInTurn) {
      nextPlotFlags.Last_Sleep_Total_Min = endTotalMinutes;
      delete nextPlotFlags.Stamina_Fatigued;
      delete nextPlotFlags.Last_Fatigue_Warn_Min;
      if (finalMergedProtagonist && /疲惫|困倦|精力衰落/.test(finalMergedProtagonist.Current_Status || '')) {
        finalMergedProtagonist.Current_Status = '休息充足，精力恢复饱满';
      }
    } else if (nextPlotFlags.Last_Sleep_Total_Min === undefined) {
      nextPlotFlags.Last_Sleep_Total_Min = endTotalMinutes - clock.Time_Spent;
    } else if (endTotalMinutes - Number(nextPlotFlags.Last_Sleep_Total_Min) >= 22 * 60) {
      nextPlotFlags.Stamina_Fatigued = true;
      nextPlotFlags.Last_Fatigue_Warn_Min = endTotalMinutes;
    }

    if (/(?:请假|批假|准假|病假|事假|假条|已免修|学校放假)/.test(`${tz.userInput} ${tz.narrative.slice(-600)}`)) {
      nextPlotFlags[`Excused_Day_${clock.Day}`] = true;
      nextPlotFlags[`School_Leave_Day_${clock.Day}`] = true;
    }

    let finalMoney = nextMoney;
    let finalInventory = prevInv;
    let outcomeCharmDelta = 0;
    let outcomeIntelDelta = 0;
    let outcomeStaminaDelta = 0;
    let outcomeStatusDelta = 0;
    let outcomePowerDelta = 0;
    const preOutcomeProtPowerVal = Number(finalMergedProtagonist?.PowerSystem?.Value ?? prev.Protagonist?.PowerSystem?.Value ?? 0);

    if (tz.narrativeMode === 'event') {
      const outcomeWorkingState: GameState = {
        ...prev,
        Day: clock.Day,
        Hour: clock.Hour,
        Minute: clock.Minute,
        Time: clock.Time,
        Location: resolvedFinalLocation,
        Current_Location_Id: resolvedEndLoc.id,
        Current_Coords: { ...resolvedEndLoc.coords },
        World_Zones: tz.worldZones,
        World_Locations: tz.worldLocations,
        Money: finalMoney,
        Inventory: finalInventory,
        Protagonist: finalMergedProtagonist ? { ...finalMergedProtagonist, Money: finalMoney } : undefined,
        Characters: dedupedRoster.characters,
        SecondaryCharacters: dedupedRoster.secondaryCharacters,
        Plot_Flags: nextPlotFlags,
        World_Lore: prev.World_Lore,
      };

      const completedMap = new Map<string, WorldEventNode>();
      for (const ce of prev.Completed_Events || []) {
        if (ce?.id) completedMap.set(ce.id, ce);
      }
      for (const nce of tz.eventEvaluation.newlyCompletedEvents || []) {
        if (nce?.id && !completedMap.has(nce.id)) {
          completedMap.set(nce.id, { ...nce, status: 'completed', completedDay: nce.completedDay ?? clock.Day });
        }
      }
      for (const lp of tz.relationshipLeaps || []) {
        const ruleInfo = RELATIONSHIP_LEAP_RULES[lp.leapType];
        const leapEvtId = `evt_leap_d${clock.Day}_${lp.flagKey || normEntityKey(lp.characterName)}`;
        if (!completedMap.has(leapEvtId)) {
          completedMap.set(leapEvtId, {
            id: leapEvtId,
            title: `${lp.characterName}：${ruleInfo?.label || lp.reason}`,
            category: lp.corruptionDelta >= 12 ? 'corruption_submit' : 'romance_confession',
            eventArchetype: 'relationship_shift',
            summary: `${lp.reason}${lp.evidenceQuote ? `（实证：${lp.evidenceQuote}）` : ''}`,
            status: 'completed',
            priority: 95,
            isDynamic: true,
            conditions: {},
            involvedCharacters: [lp.characterName],
            completedDay: clock.Day,
            resolutionOutcome: lp.affectionDelta < 0 ? 'failure' : 'success',
            resolutionEffectSummary: `好感 ${lp.affectionDelta >= 0 ? '+' : ''}${lp.affectionDelta}${lp.corruptionDelta ? `、调教 +${lp.corruptionDelta}` : ''}`,
          });
        }
      }

      const abolishedMap = new Map<string, WorldEventNode>();
      for (const ae of prev.Abolished_Events || []) {
        if (ae?.id && !completedMap.has(ae.id)) abolishedMap.set(ae.id, ae);
      }
      for (const nae of tz.eventEvaluation.newlyAbolishedEvents || []) {
        if (nae?.id && !completedMap.has(nae.id)) {
          let enrichedAb = { ...nae, status: 'abolished' as WorldEventStatus };
          if (nae.resolutionOutcome === 'timeout') {
            const effRes = applyEventOutcomeEffects(outcomeWorkingState, nae, 'timeout', clock.Day);
            outcomeCharmDelta += effRes.charmDeltaApplied;
            outcomeIntelDelta += effRes.intelligenceDeltaApplied;
            outcomeStaminaDelta += effRes.staminaDeltaApplied;
            outcomeStatusDelta += effRes.statusDeltaApplied;
            enrichedAb.resolutionEffectSummary = effRes.summary;
            combinedLedger.push(`[第${clock.Day}天·失约/超时结算] ${nae.title}：${effRes.summary}`);
            mergedChronicles.push({
              day: clock.Day,
              time: clock.Time,
              location: resolvedFinalLocation,
              summary: `【失约超时】${nae.title}（${effRes.summary}）`,
            });
          }
          abolishedMap.set(nae.id, enrichedAb);
        }
      }

      const patchMap = new Map(tz.updatedEventPatches.map(x => [x.id, x]));
      const explicitAbolishMap = new Map(tz.abolishedEventUpdates.map(x => [x.id, x.reason]));
      const explicitCompleteMap = new Map(tz.completedEventUpdates.map(x => [x.id, x]));
      const explicitChoiceMap = new Map((tz.selectedEventChoices || []).map(x => [x.eventId, x.choiceId]));
      const preActiveListRaw = tz.eventEvaluation.activeEvents || prev.World_Events || [];

      // Apply Call A dynamic updatedEventPatches onto non-abolished, non-completed events BEFORE settling
      const preActiveList = preActiveListRaw.map((ev) => {
        const patch = patchMap.get(ev.id);
        if (!patch) return ev;
        const patchedCond = {
          ...(ev.conditions || {}),
          ...(patch.minDay !== undefined ? { minDay: patch.minDay } : {}),
          ...(patch.maxDay !== undefined ? { maxDay: patch.maxDay } : {}),
          ...(patch.dueHour !== undefined ? { dueHour: patch.dueHour } : {}),
          ...(patch.dueMinute !== undefined ? { dueMinute: patch.dueMinute } : {}),
          ...(patch.startHour !== undefined ? { startHour: patch.startHour } : {}),
          ...(patch.startMinute !== undefined ? { startMinute: patch.startMinute } : {}),
          ...(patch.endHour !== undefined ? { endHour: patch.endHour } : {}),
          ...(patch.endMinute !== undefined ? { endMinute: patch.endMinute } : {}),
          ...(patch.continuous !== undefined ? { continuous: patch.continuous } : {}),
        };
        const rewrittenByPatch = Boolean(patch.summary && patch.summary.trim() && patch.summary.trim() !== ev.summary);
        const mergedNode = classifyAndEnrichEvent({
          ...ev,
          status: patch.status || ev.status,
          originalSummary: rewrittenByPatch ? (ev.originalSummary || ev.summary) : ev.originalSummary,
          summary: patch.summary || ev.summary,
          purpose: patch.purpose || ev.purpose,
          hiddenAgenda: patch.hiddenAgenda || ev.hiddenAgenda,
          location: patch.location || ev.location,
          timeWindowText: patch.timeWindowText || ev.timeWindowText,
          attendees: patch.attendees?.length ? patch.attendees : ev.attendees,
          potentialIncidents: patch.potentialIncidents?.length ? patch.potentialIncidents : ev.potentialIncidents,
          progressNote: patch.progressNote || ev.progressNote,
          progressPercent: patch.progressPercent !== undefined ? patch.progressPercent : ev.progressPercent,
          outcomes: patch.outcomes ? { ...(ev.outcomes || {}), ...patch.outcomes } : ev.outcomes,
          conditions: patchedCond,
          lastUpdatedDay: clock.Day,
          lastUpdatedNote: patch.progressNote || patch.purpose || (rewrittenByPatch ? '按实际剧情动态改写描述' : '随剧情进展智能更新'),
        });
        return mergedNode;
      });

      const activeById = new Map(preActiveList.map(e => [e.id, e]));
      const cascadeAbolishQueue: Array<{ id: string; reason: string }> = [];
      const unlockEventIds = new Set<string>();
      const spawnedFromOutcomes: WorldEventNode[] = [];

      const resolveChoiceForEvent = (src: WorldEventNode): WorldEventChoice | undefined => {
        const explicitChoiceId = explicitChoiceMap.get(src.id);
        if (explicitChoiceId && src.choices?.length) {
          const found = matchEventChoice(src, tz.userInput, explicitChoiceId);
          if (found) return found;
        }
        return tz.eventEvaluation.matchedChoiceByEventId?.[src.id] || matchEventChoice(src, tz.userInput);
      };

      const settleBypassedPrereqNode = (preEv: WorldEventNode, reasonText: string, customSummary?: string) => {
        if (completedMap.has(preEv.id) || abolishedMap.has(preEv.id)) return;
        if (isStrictHardGateEvent(preEv) || isHardMilestonePrerequisite(preEv)) return;
        const rewrittenSummary =
          (customSummary && customSummary.trim()) ||
          `【变体等效绕行】主角未按原定脚本执行，而是通过替代剧情达成等效前提（${reasonText}）。`;
        const bypassedNode: WorldEventNode = {
          ...preEv,
          status: 'completed',
          completedDay: clock.Day,
          originalSummary: preEv.originalSummary || preEv.summary,
          summary: rewrittenSummary,
          resolutionOutcome: 'bypassed',
          resolutionEffectSummary: `变体等效绕行平账：${reasonText}（避免原脚本死锁，且不重复触发未发生桥段的奖惩）`,
          lastUpdatedDay: clock.Day,
          lastUpdatedNote: '变体等效绕行自动平账',
        };
        completedMap.set(preEv.id, bypassedNode);
        // Grant safe route-progression flags so downstream events don't stay deadlocked
        for (const fl of preEv.onCompleteFlags || []) {
          if (fl && !/(?:ending|death|kill|defeat_boss|unified)/i.test(fl)) {
            nextPlotFlags[fl] = true;
          }
        }
        combinedLedger.push(`[第${clock.Day}天·变体绕行] 「${preEv.title}」已由替代剧情等效平账：${reasonText}`);
      };

      const settleCompletedNode = (src: WorldEventNode, overrideOutcome?: WorldEventResolutionOutcome, overrideSummary?: string) => {
        const resOut: WorldEventResolutionOutcome = overrideOutcome || src.resolutionOutcome || 'success';
        if (resOut === 'bypassed') {
          settleBypassedPrereqNode(src, overrideSummary || '由替代剧情等效达成', overrideSummary);
          return;
        }
        const chosenBranch = resolveChoiceForEvent(src);
        const effRes = applyEventOutcomeEffects(outcomeWorkingState, src, resOut, clock.Day, chosenBranch);
        outcomeCharmDelta += effRes.charmDeltaApplied;
        outcomeIntelDelta += effRes.intelligenceDeltaApplied;
        outcomeStaminaDelta += effRes.staminaDeltaApplied;
        outcomeStatusDelta += effRes.statusDeltaApplied;
        if (effRes.spawnedSubEvents.length > 0) {
          spawnedFromOutcomes.push(...effRes.spawnedSubEvents);
        }

        // Dynamic actualized description rewrite:
        // 1) Prefer Call A's explicit rewritten summary if provided
        // 2) If event triggered via equivalent path and Call A left original blueprint verbatim, auto-rewrite to reflect real occurrence!
        let finalSummary = overrideSummary && overrideSummary.trim() ? overrideSummary.trim() : src.summary;
        if (src.equivalentTriggerNote && (!overrideSummary || overrideSummary.trim() === src.summary.trim())) {
          const snippet = tz.framework200 ? tz.framework200.replace(/\s+/g, ' ').slice(0, 90) : '';
          finalSummary = `【按实际剧情改写】${src.equivalentTriggerNote}；于第${clock.Day}天在「${resolvedFinalLocation}」完成「${src.title}」${snippet ? `（实际经过：${snippet}${tz.framework200.length > 90 ? '…' : ''}）` : ''}。`;
        }
        const summaryWasRewritten = finalSummary !== src.summary;
        const doneNode: WorldEventNode = {
          ...src,
          status: 'completed',
          completedDay: clock.Day,
          originalSummary: summaryWasRewritten ? (src.originalSummary || src.summary) : src.originalSummary,
          summary: finalSummary,
          resolutionOutcome: resOut,
          resolutionEffectSummary: effRes.summary,
          lastUpdatedDay: summaryWasRewritten ? clock.Day : src.lastUpdatedDay,
          lastUpdatedNote: summaryWasRewritten ? '按本轮实际发生经过改写事件描述' : src.lastUpdatedNote,
        };
        completedMap.set(src.id, doneNode);

        // Automatically settle any bypassed transitional prerequisites so downstream chains stay healthy and AI never hallucinates skipped scenes!
        for (const bypassedPreId of src.bypassedPrerequisiteIds || []) {
          const preNode = activeById.get(bypassedPreId);
          if (preNode) {
            settleBypassedPrereqNode(
              preNode,
              `已直接推进后续事件「${doneNode.title}」（${src.equivalentTriggerNote || '等效路径触发'}）`
            );
          }
        }

        for (const fl of doneNode.onCompleteFlags || []) {
          if (fl) nextPlotFlags[fl] = true;
        }
        if (doneNode.eventArchetype === 'daily_routine' && doneNode.id.includes('truancy')) {
          nextPlotFlags.Last_Truancy_Check_Day = clock.Day;
        }
        for (const abId of effRes.cascadeAbolishIds) {
          cascadeAbolishQueue.push({ id: abId, reason: `前置事件「${doneNode.title}」结算触发分支作废` });
        }
        for (const unId of effRes.unlockEventIds) {
          unlockEventIds.add(unId);
        }
        combinedLedger.push(`[第${clock.Day}天·事件完结(${resOut})] ${doneNode.title}：${effRes.summary || doneNode.summary}`);
        mergedChronicles.push({
          day: clock.Day,
          time: clock.Time,
          location: resolvedFinalLocation,
          summary: `【事件完结】${doneNode.title}${effRes.summary ? `（${effRes.summary}）` : ''}`,
        });
      };

      for (const teRaw of tz.eventEvaluation.triggeredEvents || []) {
        const te = activeById.get(teRaw.id) || teRaw;
        if (explicitAbolishMap.has(te.id)) {
          const effFail = applyEventOutcomeEffects(outcomeWorkingState, te, 'abolished', clock.Day);
          outcomeCharmDelta += effFail.charmDeltaApplied;
          outcomeIntelDelta += effFail.intelligenceDeltaApplied;
          outcomeStaminaDelta += effFail.staminaDeltaApplied;
          outcomeStatusDelta += effFail.statusDeltaApplied;
          abolishedMap.set(te.id, {
            ...te,
            status: 'abolished',
            abolishReason: explicitAbolishMap.get(te.id) || '事件中断/废除',
            resolutionOutcome: 'abolished',
            resolutionEffectSummary: effFail.summary,
          });
          continue;
        }
        const upd = explicitCompleteMap.get(te.id);
        const patch = patchMap.get(te.id);
        const triggerMode = classifyEventTriggerMode(te);
        const keepInProgress =
          !upd &&
          (patch?.status === 'in_progress' || (te.conditions?.continuous && (patch?.progressPercent ?? te.progressPercent ?? 0) < 100));
        if (keepInProgress) {
          activeById.set(te.id, { ...te, status: 'in_progress' });
          continue;
        }

        if (triggerMode === 'protagonist_dialogue') {
          // Protagonist-dialogue events NEVER silently auto-complete without explicit resolution + real dialogue proof!
          if (!upd) {
            activeById.set(te.id, { ...te, status: 'in_progress' });
            continue;
          }
          const proof = verifyProtagonistEventHappenedInDialogue(te, tz.userInput, tz.narrative, outcomeWorkingState);
          if (!proof.verified) {
            tz.auditLog.push(`[事件防自动完成拦截] 「${te.title}」(${te.id})：${proof.reason || '本轮主对话未正面演出完成过程'}，保持待推进状态`);
            activeById.set(te.id, { ...te, status: te.status === 'in_progress' ? 'in_progress' : 'foreshadowed' });
            continue;
          }
          settleCompletedNode(te, upd.outcome, upd.summary);
          continue;
        }

        // Autonomous world/background event (e.g., drug R&D milestone, Demon King invasion) settles automatically!
        settleCompletedNode(te, upd?.outcome, upd?.summary);
      }

      for (const [cid, upd] of explicitCompleteMap.entries()) {
        if (completedMap.has(cid) || abolishedMap.has(cid)) continue;
        const src = activeById.get(cid);
        if (!src) continue;
        if (classifyEventTriggerMode(src) === 'protagonist_dialogue') {
          const proof = verifyProtagonistEventHappenedInDialogue(src, tz.userInput, tz.narrative, outcomeWorkingState);
          if (!proof.verified) {
            tz.auditLog.push(`[事件防自动完成拦截] 「${src.title}」(${src.id})：${proof.reason || '本轮主对话未实际发生该事件'}，拒绝误判完成`);
            continue;
          }
        }
        settleCompletedNode(src, upd.outcome, upd.summary);
      }

      // Process explicit AI-reported bypassed transitional prerequisites (strictly blocking hard-gate events!)
      for (const bItem of tz.bypassedEventUpdates || []) {
        if (completedMap.has(bItem.id) || abolishedMap.has(bItem.id)) continue;
        const src = activeById.get(bItem.id);
        if (!src) continue;
        if (isStrictHardGateEvent(src) || isHardMilestonePrerequisite(src)) {
          tz.auditLog.push(`[硬门槛保护] 拒绝绕行硬门槛事件「${src.title}」(${src.id})`);
          continue;
        }
        settleBypassedPrereqNode(src, bItem.reason, bItem.summary);
      }

      for (const [aid, aReason] of explicitAbolishMap.entries()) {
        if (completedMap.has(aid) || abolishedMap.has(aid)) continue;
        const src = activeById.get(aid);
        if (src) {
          const effFail = applyEventOutcomeEffects(outcomeWorkingState, src, 'abolished', clock.Day);
          outcomeCharmDelta += effFail.charmDeltaApplied;
          outcomeIntelDelta += effFail.intelligenceDeltaApplied;
          outcomeStaminaDelta += effFail.staminaDeltaApplied;
          outcomeStatusDelta += effFail.statusDeltaApplied;
          abolishedMap.set(aid, {
            ...src,
            status: 'abolished',
            abolishReason: aReason || '事件失效废除',
            resolutionOutcome: 'abolished',
            resolutionEffectSummary: effFail.summary,
          });
        }
      }

      for (const cAb of cascadeAbolishQueue) {
        if (completedMap.has(cAb.id) || abolishedMap.has(cAb.id)) continue;
        const src = activeById.get(cAb.id);
        if (src) {
          abolishedMap.set(cAb.id, {
            ...src,
            status: 'abolished',
            abolishReason: cAb.reason,
            resolutionOutcome: 'abolished',
          });
        }
      }

      for (const fl of tz.grantedFlags || []) {
        if (fl) nextPlotFlags[fl] = true;
      }

      // If player slept this turn, resolve any lingering fatigue routine events
      if (didSleepInTurn) {
        for (const ev of preActiveList) {
          if (
            !completedMap.has(ev.id) &&
            (ev.id.startsWith('evt_routine_fatigue') || ev.conditions?.maxHoursAwake !== undefined)
          ) {
            completedMap.set(ev.id, {
              ...ev,
              status: 'completed',
              completedDay: clock.Day,
              resolutionOutcome: 'success',
              resolutionEffectSummary: '已踏实入睡恢复精力，消除熬夜倦意影响',
            });
          }
        }
      }

      // Sync back mutated Money/Inventory/PowerSystem from outcome effects (Charm/Intelligence resolved smoothly in Step 7B)
      finalMoney = Number(outcomeWorkingState.Money ?? finalMoney);
      finalInventory = mergeInventoryList(
        Array.isArray(outcomeWorkingState.Inventory) ? outcomeWorkingState.Inventory : finalInventory
      );
      if (finalMergedProtagonist && outcomeWorkingState.Protagonist) {
        finalMergedProtagonist.Money = finalMoney;
        finalMergedProtagonist.Inventory = finalInventory.map(getInventoryItemName);
        if (outcomeWorkingState.Protagonist.PowerSystem) {
          outcomePowerDelta = round1(
            Number(outcomeWorkingState.Protagonist.PowerSystem.Value ?? preOutcomeProtPowerVal) - preOutcomeProtPowerVal,
            0
          );
          finalMergedProtagonist.PowerSystem = outcomeWorkingState.Protagonist.PowerSystem;
        }
      }

      // Merge any new dynamic events + spawned sub-events + deterministic dialogue commitments & deduplicate active pool
      const remainingActiveRaw: WorldEventNode[] = [];
      for (const ev of Array.from(activeById.values())) {
        if (completedMap.has(ev.id) || abolishedMap.has(ev.id)) continue;
        if (/^evt_adhoc_/.test(ev.id)) continue;
        if (ev.id.startsWith('evt_routine_fatigue') && didSleepInTurn) continue;
        const unlocked = unlockEventIds.has(ev.id);
        remainingActiveRaw.push(unlocked ? { ...ev, priority: Math.max(ev.priority, 82), status: 'foreshadowed' } : ev);
      }
      const existingTitlesNorm = new Set(
        [...remainingActiveRaw, ...completedMap.values()].map(e => normEntityKey(e.title))
      );
      const rosterNamesForRepair = [
        finalMergedProtagonist?.Name || '主角',
        ...dedupedRoster.characters.map(c => c.Name),
        ...dedupedRoster.secondaryCharacters.map(s => s.Name),
      ];
      const historicalEventsForDedup = [...completedMap.values(), ...abolishedMap.values()];
      for (const dyn of [...(tz.newDynamicEvents || []), ...spawnedFromOutcomes]) {
        const dynTitleNorm = normEntityKey(dyn.title);
        if (existingTitlesNorm.has(dynTitleNorm)) continue;
        if (isAppointmentLikeEvent(dyn)) {
          if (matchesHistoricalAppointment(dyn, historicalEventsForDedup)) continue;
          const dupActiveIdx = remainingActiveRaw.findIndex(
            (existing) => isAppointmentLikeEvent(existing) && isSameAppointmentSlot(existing, dyn)
          );
          if (dupActiveIdx >= 0) {
            remainingActiveRaw[dupActiveIdx] = mergeAppointmentEventPair(remainingActiveRaw[dupActiveIdx], dyn);
            continue;
          }
        }
        remainingActiveRaw.push(dyn);
        existingTitlesNorm.add(dynTitleNorm);
      }
      // Unified Appointment Lifecycle Sync: create / reschedule / cancel appointments with strict nearest-future timing
      const apptSyncRes = syncAppointmentsFromDialogue({
        state: outcomeWorkingState,
        activeEvents: remainingActiveRaw,
        abolishedEvents: Array.from(abolishedMap.values()),
        completedEvents: Array.from(completedMap.values()),
        userInput: tz.userInput,
        characterReply: tz.narrative,
        structuredMutations: tz.pendingAppointmentMutations || [],
      });
      if (apptSyncRes.changed) {
        remainingActiveRaw.length = 0;
        for (const ev of apptSyncRes.activeEvents) {
          remainingActiveRaw.push(classifyAndEnrichEvent(ev, rosterNamesForRepair));
        }
        for (const ae of apptSyncRes.abolishedEvents) {
          if (!abolishedMap.has(ae.id)) {
            abolishedMap.set(ae.id, ae);
          }
        }
        for (const fk of apptSyncRes.clearedFlagKeys) {
          delete nextPlotFlags[fk];
        }
        for (const note of apptSyncRes.notices) {
          combinedLedger.push(`[第${clock.Day}天·约定日程] ${note}`);
        }
      }

      const withLargeFollowups = ensureLargeEventFollowups(
        pruneActiveEventPoolSafely(remainingActiveRaw, 220),
        rosterNamesForRepair
      );
      const spatialSyncedPool = syncEventsWithWorldLocations(
        pruneActiveEventPoolSafely(withLargeFollowups, 240),
        tz.worldZones,
        tz.worldLocations,
        prev.World_Lore || ''
      );
      tz.worldZones = spatialSyncedPool.zones;
      tz.worldLocations = spatialSyncedPool.locations;
      const repairedPool = validateAndRepairEventGraph(
        spatialSyncedPool.events,
        rosterNamesForRepair,
        completedMap.keys()
      );

      // Post-turn sweep so mutex siblings, expired appointments & death-invalidated events move to Abolished_Events
      const postSweepState: GameState = {
        ...outcomeWorkingState,
        Day: clock.Day,
        Hour: clock.Hour,
        Minute: clock.Minute,
        Time: clock.Time,
        Location: resolvedFinalLocation,
        Money: finalMoney,
        Inventory: finalInventory,
        Protagonist: finalMergedProtagonist,
        Characters: dedupedRoster.characters,
        SecondaryCharacters: dedupedRoster.secondaryCharacters,
        Dead_Log: nextDeadLog,
        Plot_Flags: nextPlotFlags,
        World_Events: repairedPool,
        Completed_Events: Array.from(completedMap.values()),
        Abolished_Events: Array.from(abolishedMap.values()),
      };
      const postEval = evaluateWorldEventsPreTurn(postSweepState);
      for (const ae of postEval.newlyAbolishedEvents) {
        if (!completedMap.has(ae.id) && !abolishedMap.has(ae.id)) {
          abolishedMap.set(ae.id, ae);
        }
      }
      nextWorldEvents = postEval.activeEvents
        .filter(ev => !/^evt_adhoc_/.test(ev.id))
        .map(ev =>
          ev.status === 'triggered'
            ? { ...ev, status: (ev.conditions?.continuous ? 'in_progress' : 'foreshadowed') as WorldEventStatus, triggeredDay: undefined, sequenceOrder: undefined }
            : ev
        );
      nextCompletedEvents = Array.from(completedMap.values());
      nextAbolishedEvents = Array.from(abolishedMap.values());
    }

    // 7B. Compute net affection shift & finalize Protagonist Stamina + Linear Status dynamics
    const prevAffByKey = new Map<string, number>();
    for (const pc of prev.Characters || []) {
      prevAffByKey.set(normEntityKey(pc.Name), Number(pc.Affection ?? 0));
    }
    let netAffectionDelta = 0;
    for (const nc of dedupedRoster.characters) {
      const k = normEntityKey(nc.Name);
      if (prevAffByKey.has(k)) {
        netAffectionDelta += Number(nc.Affection ?? 0) - Number(prevAffByKey.get(k) ?? 0);
      }
    }
    const mealDetected = detectMealInDialogue(tz.userInput, tz.narrative);
    if (finalMergedProtagonist) {
      const dynSt = applyStaminaAndStatusDynamics({
        prevState: prev,
        nextFlags: nextPlotFlags,
        protagonist: finalMergedProtagonist,
        userInput: tz.userInput,
        narrative: tz.narrative,
        elapsedMinutes: clock.Time_Spent,
        endTotalMinutes,
        didSleep: didSleepInTurn,
        mealDetected,
        netAffectionDelta,
        eventOutcomeStatusDelta: outcomeStatusDelta,
        eventOutcomeStaminaDelta: outcomeStaminaDelta,
      });
      if (mealDetected && !didSleepInTurn) {
        finalMergedProtagonist.Current_Status = `用餐补充了体力（精力 ${dynSt.stamina}/100 · ${dynSt.statusLabel}）`;
      }

      // 7C. Smooth, gradual, non-oscillating Charm (conquest + social) & Intelligence (research + study) progression
      const abilityProg = evaluateCharmAndIntelligenceProgression({
        prevState: prev,
        nextFlags: nextPlotFlags,
        protagonist: finalMergedProtagonist,
        characters: dedupedRoster.characters,
        userInput: tz.userInput,
        narrative: tz.narrative,
        elapsedMinutes: clock.Time_Spent,
        netAffectionDelta,
        relationshipLeaps: tz.relationshipLeaps || [],
        eventOutcomeCharmDelta: outcomeCharmDelta,
        eventOutcomeIntelDelta: outcomeIntelDelta,
        stamina: dynSt.stamina,
        statusScore: dynSt.statusScore,
      });
      for (const note of abilityProg.notes) {
        combinedLedger.push(`[第${clock.Day}天·能力成长] ${note}`);
      }

      // 7C-Power. Gradual Power Progression, Strict Skill Deduplication/Upgrade & Realistic-World Throttling
      const powerProg = evaluatePowerAndSkillProgression({
        prevState: prev,
        protagonist: finalMergedProtagonist,
        characters: dedupedRoster.characters,
        userInput: tz.userInput,
        narrative: tz.narrative,
        rawProtPowerPatch: rawProt?.PowerSystem,
        eventOutcomePowerDelta: outcomePowerDelta,
        day: clock.Day,
      });
      for (const pNote of powerProg.notes) {
        combinedLedger.push(`[第${clock.Day}天·武力与技能] ${pNote}`);
      }
    }

    // 7D. Weekly Schedule Updates (请假/换社团/加减课), Modest Routine Rewards, Setting-Aware Truancy,
    //     Contact Discovery & Low-Spam Proactive Female SMS
    const finalDateKey = getDateKey(clock.Year, clock.Month, clock.DayOfMonth);
    const nlpRoutineTurn = extractRoutineUpdatesFromDialogue(
      tz.userInput,
      tz.narrative,
      tz.weeklySchedule,
      finalDateKey
    );
    const mergedSchedUpdates: RoutineDialogueUpdateInput[] = [
      ...tz.pendingScheduleUpdates,
      ...nlpRoutineTurn.scheduleUpdates,
    ];
    const schedApplyRes = applyWeeklyScheduleUpdates(
      tz.weeklySchedule,
      mergedSchedUpdates,
      finalDateKey,
      clock.Day
    );
    let finalWeeklySchedule = schedApplyRes.schedule;
    for (const upd of mergedSchedUpdates) {
      if (upd?.action === 'clear_source') {
        const sg = String(upd.sourceGroup || upd.targetIdOrTitle || '').toLowerCase();
        if (sg === 'school' || /学校|毕业|校园/.test(sg)) {
          nextPlotFlags.Graduated_School = true;
        } else if (sg === 'work' || /公司|辞职|离职/.test(sg)) {
          nextPlotFlags.Resigned_Job = true;
        }
      }
    }
    for (const sn of schedApplyRes.notes) {
      combinedLedger.push(`[第${clock.Day}天·日程变动] ${sn}`);
    }

    const finalWorldFestivals = mergeWorldFestivals(
      tz.worldFestivals,
      [...tz.pendingNewFestivals, ...nlpRoutineTurn.newFestivals]
    );
    const updatedFestForClock = detectFestivalAndSchedule(
      clock.Month,
      clock.DayOfMonth,
      clock.Weekday,
      finalWorldFestivals
    );
    clock.Festival = updatedFestForClock.Festival;
    clock.Calendar_Event = updatedFestForClock.Calendar_Event;

    // Contact exchange detection (加好友 / 加微信 / 要到电话号码)
    const nlpNewContacts = detectContactExchangesInDialogue(
      tz.userInput,
      tz.narrative,
      dedupedRoster.characters
    );
    const allNewContactNames = mergeUniqueStrings(tz.pendingNewContacts, nlpNewContacts);
    for (const cName of allNewContactNames) {
      const idx = resolveEntityIndex(dedupedRoster.characters, cName);
      if (idx >= 0 && dedupedRoster.characters[idx].Has_Contact !== true) {
        dedupedRoster.characters[idx].Has_Contact = true;
        dedupedRoster.characters[idx].Contact_Added_Day = clock.Day;
        combinedLedger.push(`[第${clock.Day}天·联系方式] 已添加「${dedupedRoster.characters[idx].Name}」的联系方式，可正常通话与发消息`);
      }
    }
    // Ensure newly added dynamic characters have explicit Has_Contact initialized
    for (const ch of dedupedRoster.characters) {
      if (ch.Has_Contact === undefined) {
        ch.Has_Contact = hasCharacterContact(ch, prev);
      }
    }

    // Evaluate attendance rewards (modest) and setting-aware truancy consequences across turn elapsed window
    const routineTurnEval = evaluateRoutineAttendanceAndConsequences({
      prevState: {
        ...prev,
        Weekly_Schedule: finalWeeklySchedule,
        World_Festivals: finalWorldFestivals,
        World_Setting_Profile: tz.worldSettingProfile,
        Plot_Flags: nextPlotFlags,
      },
      nextYear: clock.Year,
      nextMonth: clock.Month,
      nextDayOfMonth: clock.DayOfMonth,
      nextDay: clock.Day,
      nextHour: clock.Hour,
      nextMinute: clock.Minute,
      userInput: tz.userInput,
      narrative: tz.narrative,
    });
    finalWeeklySchedule = routineTurnEval.updatedSchedule;
    if (finalMergedProtagonist) {
      if (routineTurnEval.intelligenceDelta !== 0) {
        const curI = round1(finalMergedProtagonist.Intelligence ?? 50, 50);
        finalMergedProtagonist.Intelligence = Math.max(0, Math.min(100, round1(curI + routineTurnEval.intelligenceDelta, curI)));
      }
      if (routineTurnEval.charmDelta !== 0) {
        const curC = round1(finalMergedProtagonist.Charm ?? 50, 50);
        finalMergedProtagonist.Charm = Math.max(0, Math.min(100, round1(curC + routineTurnEval.charmDelta, curC)));
      }
      if (routineTurnEval.staminaDelta !== 0) {
        finalMergedProtagonist.Stamina = Math.max(0, Math.min(100, Math.round((finalMergedProtagonist.Stamina ?? 85) + routineTurnEval.staminaDelta)));
      }
      if (routineTurnEval.statusDelta !== 0) {
        finalMergedProtagonist.StatusScore = Math.max(5, Math.min(100, Math.round((finalMergedProtagonist.StatusScore ?? 85) + routineTurnEval.statusDelta)));
        finalMergedProtagonist.StatusLabel = computeStatusLabel(
          finalMergedProtagonist.StatusScore,
          (finalMergedProtagonist.Stamina ?? 85) <= 25
        );
      }
    }
    if (routineTurnEval.moneyDelta !== 0) {
      finalMoney = Math.max(0, finalMoney + routineTurnEval.moneyDelta);
      if (finalMergedProtagonist) finalMergedProtagonist.Money = finalMoney;
    }
    for (const rn of routineTurnEval.ledgerNotes) {
      combinedLedger.push(`[第${clock.Day}天·日程] ${rn}`);
    }
    if (tz.narrativeMode === 'event' && routineTurnEval.spawnedEvents.length > 0 && Array.isArray(nextWorldEvents)) {
      const existingEvIds = new Set(nextWorldEvents.map((e) => e.id));
      for (const se of routineTurnEval.spawnedEvents) {
        if (!existingEvIds.has(se.id)) {
          nextWorldEvents.push(se);
          existingEvIds.add(se.id);
        }
      }
    }

    const resolvedPriceTable = Array.isArray(prev.Price_Table) && prev.Price_Table.length > 0
      ? prev.Price_Table
      : buildDefaultPriceTable(prev.World_Lore || prev.Template_Description || '');

    // Final spatial consolidation pass: guarantee zero duplicate venues, no transient road pins, and clean event remapping
    const finalSpatialCons = consolidateWorldLocations({
      zones: tz.worldZones,
      locations: tz.worldLocations,
      events: nextWorldEvents,
      currentLocationName: resolvedFinalLocation,
      currentLocationId: resolvedCurrentLocationIdPre,
      currentCoords: { ...resolvedEndLoc.coords },
      protagonistName: finalMergedProtagonist?.Name || prev.Protagonist?.Name,
      knownCharacters: buildSpatialKnownCharacters({
        Protagonist: finalMergedProtagonist,
        Characters: dedupedRoster.characters,
        SecondaryCharacters: dedupedRoster.secondaryCharacters,
      }),
      worldLore: prev.World_Lore || prev.Template_Description || '',
    });
    const finalWorldZones = finalSpatialCons.zones;
    const finalWorldLocations = finalSpatialCons.locations;
    if (tz.narrativeMode === 'event' && Array.isArray(nextWorldEvents)) {
      nextWorldEvents = finalSpatialCons.events;
    }
    const finalOutputLocationName = resolvedEndLocIsTransient
      ? resolvedFinalLocation
      : (finalSpatialCons.currentLocationName || resolvedFinalLocation);
    const finalOutputLocationId = finalSpatialCons.currentLocationId || resolvedCurrentLocationIdPre;
    const finalOutputCoords = finalSpatialCons.currentCoords || { ...resolvedEndLoc.coords };

    // 7E. Proactive Female Character SMS (Appointment Reminder / Intel / High-Affection Hangout / Festival)
    let nextChatThreads: Record<string, ChatBubbleItem[]> | undefined = prev.Chat_Threads;
    let nextUnreadMessages: Record<string, number> | undefined = prev.Unread_Messages;
    let nextProactiveNotifications: ProactiveMessageItem[] | undefined = prev.Proactive_Notifications;
    const proactiveSmsRes = evaluateProactiveSmsTriggers({
      state: {
        ...prev,
        Day: clock.Day,
        Year: clock.Year,
        Month: clock.Month,
        DayOfMonth: clock.DayOfMonth,
        Weekday: clock.Weekday,
        Hour: clock.Hour,
        Minute: clock.Minute,
        Time: clock.Time,
        Weather: tz.weatherResult.weather,
        Location: finalOutputLocationName,
        Current_Location_Id: finalOutputLocationId,
        Current_Coords: { ...finalOutputCoords },
        Inventory: finalInventory,
        Characters: dedupedRoster.characters,
        Protagonist: finalMergedProtagonist,
        Plot_Flags: nextPlotFlags,
        Weekly_Schedule: finalWeeklySchedule,
        World_Festivals: finalWorldFestivals,
        World_Setting_Profile: tz.worldSettingProfile,
      } as GameState,
      prevState: prev,
      worldEvents: nextWorldEvents || [],
      missedRoutines: routineTurnEval.missedItems,
    });
    Object.assign(nextPlotFlags, proactiveSmsRes.updatedFlags);
    if (proactiveSmsRes.message && proactiveSmsRes.chatBubble) {
      const sender = proactiveSmsRes.message.senderName;
      nextChatThreads = {
        ...(prev.Chat_Threads || {}),
        [sender]: [...((prev.Chat_Threads || {})[sender] || []), proactiveSmsRes.chatBubble].slice(-60),
      };
      nextUnreadMessages = {
        ...(prev.Unread_Messages || {}),
        [sender]: (Number((prev.Unread_Messages || {})[sender]) || 0) + 1,
      };
      nextProactiveNotifications = [
        proactiveSmsRes.message,
        ...(prev.Proactive_Notifications || []),
      ].slice(0, 12);
      combinedLedger.push(`[第${clock.Day}天 ${clock.Time}·收到消息] ${sender}主动发来消息：「${proactiveSmsRes.message.text.slice(0, 48)}」`);
    }

    // 7F. Unified Protagonist Groups (max 3 active + automatic SecondaryCharacters sync) & Pluggable World_Modules Evaluation
    const aiRawGroupUpdates: ProtagonistGroupMutation[] = Array.isArray((tz.rawSaveData as any)?.Group_Updates)
      ? (tz.rawSaveData as any).Group_Updates
      : [];
    const fallbackGroupUpdates = extractGroupMutationsFromDialogue({
      userInput: tz.userInput,
      narrative: tz.narrative,
      existingGroups: prev.Protagonist_Groups,
      knownRosterNames: [
        ...dedupedRoster.characters.map((c) => c.Name),
        ...dedupedRoster.secondaryCharacters.map((s) => s.Name),
      ],
      protagonistName: finalMergedProtagonist?.Name || prev.Protagonist?.Name,
    });
    const mergedGroupRes = applyProtagonistGroupMutations({
      groups: prev.Protagonist_Groups,
      characters: dedupedRoster.characters,
      secondaryCharacters: dedupedRoster.secondaryCharacters,
      protagonistName: finalMergedProtagonist?.Name || prev.Protagonist?.Name,
      mutations: [...aiRawGroupUpdates, ...fallbackGroupUpdates],
      currentDay: clock.Day,
    });
    const finalProtagonistGroups: ProtagonistGroup[] | undefined =
      mergedGroupRes.groups.length > 0 || Array.isArray(prev.Protagonist_Groups)
        ? mergedGroupRes.groups
        : undefined;
    const finalSecondaryAfterGroups = mergedGroupRes.secondaryCharacters;
    for (const gNote of mergedGroupRes.notices) {
      combinedLedger.push(`[第${clock.Day}天·个人团体] ${gNote}`);
    }

    let finalWorldModules: WorldAuxiliaryModule[] | undefined = prev.World_Modules;
    if (Array.isArray(prev.World_Modules) && prev.World_Modules.length > 0) {
      const aiRawModuleUpdates: WorldModuleUpdate[] = Array.isArray((tz.rawSaveData as any)?.Module_Updates)
        ? (tz.rawSaveData as any).Module_Updates
        : [];
      const afterUpdates =
        aiRawModuleUpdates.length > 0
          ? applyWorldModuleUpdates({
              modules: prev.World_Modules,
              updates: aiRawModuleUpdates,
              currentDay: clock.Day,
            })
          : { modules: prev.World_Modules, unlockedFlags: {}, notices: [] };
      Object.assign(nextPlotFlags, afterUpdates.unlockedFlags);
      for (const mNote of afterUpdates.notices) {
        combinedLedger.push(`[第${clock.Day}天·专属模块] ${mNote}`);
      }

      // 7F-2. Wuxia Meridian System bi-directional sync (Events + Plot_Flags + Call B Meridian_Updates + Dialogue cultivation fallback)
      const effectiveCompletedEvents = tz.narrativeMode === 'event' ? nextCompletedEvents : prev.Completed_Events;
      const prevCompletedIdSet = new Set((prev.Completed_Events || []).map((e) => e.id));
      const newlyCompletedEventIds = (effectiveCompletedEvents || [])
        .map((e) => e.id)
        .filter((id) => !prevCompletedIdSet.has(id));
      const aiRawMeridianUpdate: MeridianDialogueUpdate | null =
        (tz.rawSaveData as any)?.Meridian_Updates && typeof (tz.rawSaveData as any).Meridian_Updates === 'object'
          ? ((tz.rawSaveData as any).Meridian_Updates as MeridianDialogueUpdate)
          : null;

      const meridianSyncRes = syncMeridianModuleFromDialogueTurn({
        modules: afterUpdates.modules,
        meridianUpdate: aiRawMeridianUpdate,
        userInput: tz.userInput,
        narrative: tz.narrative,
        minutesElapsed: clock.Time_Spent,
        currentDay: clock.Day,
        plotFlags: nextPlotFlags,
        completedEvents: effectiveCompletedEvents,
        newlyCompletedEventIds,
        protagonist: finalMergedProtagonist,
      });
      Object.assign(nextPlotFlags, meridianSyncRes.unlockedFlags);
      for (const merNote of meridianSyncRes.notices) {
        combinedLedger.push(`[第${clock.Day}天·经脉武学] ${merNote}`);
      }

      if (finalMergedProtagonist && (meridianSyncRes.protagonistPowerDelta !== 0 || meridianSyncRes.skillUpserts.length > 0 || meridianSyncRes.realmName)) {
        const curPs: PowerSystem = {
          ...(finalMergedProtagonist.PowerSystem || {
            SystemName: '武道内力',
            Value: 0,
            Rank: '未入流',
            CombatPower: 0,
            Skills: [],
          }),
        };
        if (meridianSyncRes.protagonistPowerDelta !== 0) {
          const baseVal = Number(curPs.Value || 0);
          const baseCp = Number(curPs.CombatPower ?? baseVal);
          curPs.Value = Math.max(0, Math.round(baseVal + meridianSyncRes.protagonistPowerDelta));
          curPs.CombatPower = Math.max(0, Math.round(baseCp + meridianSyncRes.protagonistPowerDelta));
        }
        if (meridianSyncRes.realmName) {
          curPs.Rank = meridianSyncRes.realmName;
        }
        if (meridianSyncRes.skillUpserts.length > 0) {
          const mergedSkills: Skill[] = Array.isArray(curPs.Skills) ? curPs.Skills.map((s) => ({ ...s })) : [];
          for (const up of meridianSyncRes.skillUpserts) {
            const normUp = String(up.Name || '').trim().replace(/[《》「」【】\s·•・]/g, '').toLowerCase();
            if (!normUp) continue;
            const existIdx = mergedSkills.findIndex((s) => {
              const ns = String(s.Name || '').trim().replace(/[《》「」【】\s·•・]/g, '').toLowerCase();
              return ns === normUp || ns.includes(normUp) || normUp.includes(ns);
            });
            if (existIdx >= 0) {
              const prevLv = Number(mergedSkills[existIdx].Level || 1);
              const nextLv = Number(up.Level || 1);
              mergedSkills[existIdx] = {
                ...mergedSkills[existIdx],
                Level: Math.max(prevLv, nextLv),
                Description: up.Description || mergedSkills[existIdx].Description,
                Category: up.Category || mergedSkills[existIdx].Category,
                PowerBonus: up.PowerBonus ?? mergedSkills[existIdx].PowerBonus,
              };
            } else {
              mergedSkills.push({ ...up });
            }
          }
          curPs.Skills = mergedSkills;
        }
        finalMergedProtagonist.PowerSystem = curPs;
      }

      // 7F-3. Warfare Module bi-directional sync (Warfare_Updates + multi-day dialogue march/external-war progression)
      const aiRawWarfareUpdate: WarfareDialogueUpdate | null =
        (tz.rawSaveData as any)?.Warfare_Updates && typeof (tz.rawSaveData as any).Warfare_Updates === 'object'
          ? ((tz.rawSaveData as any).Warfare_Updates as WarfareDialogueUpdate)
          : null;
      const warfareSyncRes = syncWarfareModuleFromDialogueTurn({
        modules: meridianSyncRes.modules,
        warfareUpdate: aiRawWarfareUpdate,
        minutesElapsed: clock.Time_Spent,
        currentDay: clock.Day,
        plotFlags: nextPlotFlags,
        protagonistPowerValue: Number(
          finalMergedProtagonist?.PowerSystem?.CombatPower ??
            finalMergedProtagonist?.PowerSystem?.Value ??
            0
        ),
      });
      Object.assign(nextPlotFlags, warfareSyncRes.unlockedFlags);
      for (const warNote of warfareSyncRes.notices) {
        combinedLedger.push(`[第${clock.Day}天·战局推演] ${warNote}`);
      }

      const modEvalRes = evaluateWorldModules({
        ...prev,
        Day: clock.Day,
        Money: finalMoney,
        Protagonist: finalMergedProtagonist,
        Characters: dedupedRoster.characters,
        SecondaryCharacters: finalSecondaryAfterGroups,
        World_Locations: finalWorldLocations,
        Completed_Events: effectiveCompletedEvents,
        Plot_Flags: nextPlotFlags,
        Protagonist_Groups: finalProtagonistGroups,
        World_Modules: warfareSyncRes.modules,
      } as GameState);
      finalWorldModules = modEvalRes.modules;
      Object.assign(nextPlotFlags, modEvalRes.unlockedFlags);
      for (const eNote of modEvalRes.notices) {
        combinedLedger.push(`[第${clock.Day}天·专属模块] ${eNote}`);
      }
    }

    const saveData: Partial<GameState> = {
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
      Weather: tz.weatherResult.weather,
      Location: finalOutputLocationName,
      Current_Location_Id: finalOutputLocationId,
      Current_Coords: { ...finalOutputCoords },
      World_Zones: finalWorldZones,
      World_Locations: finalWorldLocations,
      World_Setting_Profile: tz.worldSettingProfile,
      World_Festivals: finalWorldFestivals,
      Weekly_Schedule: finalWeeklySchedule,
      Weekly_Schedule_Initialized: true,
      ...(nextChatThreads ? { Chat_Threads: nextChatThreads } : {}),
      ...(nextUnreadMessages ? { Unread_Messages: nextUnreadMessages } : {}),
      ...(nextProactiveNotifications ? { Proactive_Notifications: nextProactiveNotifications } : {}),
      Money: finalMoney,
      Inventory: finalInventory,
      Removed_Inventory: tz.itemAuditResult?.removedItems?.length ? tz.itemAuditResult.removedItems : undefined,
      Price_Table: resolvedPriceTable,
      Main_Plot: prev.Main_Plot, // Strictly preserve all Main_Plot entries
      Plot_Outline: prev.Plot_Outline, // Strictly preserve ~10,000-char master outline
      Current_Plot_Index: tz.narrativeMode === 'event' ? 0 : finalPlotIndex,
      Plot_Transition_200: tz.narrativeMode === 'event' ? '' : finalTransition200,
      Plot_Transition_Detail: tz.narrativeMode === 'event' ? '' : finalTransition200,
      Narrative_Mode: tz.narrativeMode,
      Event_Immersive: tz.eventImmersive,
      World_Lore: prev.World_Lore,
      ...(tz.narrativeMode === 'event'
        ? {
            World_Events: nextWorldEvents,
            Completed_Events: nextCompletedEvents,
            Abolished_Events: nextAbolishedEvents,
          }
        : {}),
      Characters: dedupedRoster.characters,
      SecondaryCharacters: finalSecondaryAfterGroups,
      Protagonist: finalMergedProtagonist,
      ...(finalProtagonistGroups ? { Protagonist_Groups: finalProtagonistGroups } : {}),
      ...(finalWorldModules ? { World_Modules: finalWorldModules } : {}),
      Chronicles: mergedChronicles.slice(-200),
      Memory_Ledger: combinedLedger.slice(-90),
      World_Fact_Locks: mergeWorldFactLocks(
        syncWorldFactLocksFromState({
          ...prev,
          Day: clock.Day,
          Characters: dedupedRoster.characters,
          World_Locations: finalWorldLocations,
          Completed_Events: tz.narrativeMode === 'event' ? nextCompletedEvents : prev.Completed_Events,
          World_Fact_Locks: prev.World_Fact_Locks,
        }),
        tz.pendingFactLocks,
        clock.Day
      ),
      Dead_Log: nextDeadLog,
      Recent_Event: turnFactSummary,
      Plot_Flags: nextPlotFlags,
      Settings: {
        ...(prev.Settings || {}),
        HeartbeatMode: tz.modes.heartbeatMode,
        LongTextMode: tz.modes.longTextMode,
        UncensoredMode: tz.modes.uncensoredMode,
        PlotMode: tz.narrativeMode === 'event' ? false : tz.modes.plotMode,
        NarrativeMode: tz.narrativeMode,
        EventImmersive: tz.eventImmersive,
        RealityMode: tz.modes.realityMode,
        PlotSpeed: tz.modes.plotSpeed,
        WritingStyle: tz.modes.writingStyle,
        CustomWritingStyle: tz.modes.customWritingStyle,
      },
    };
    syncProtagonistAndPlayerStats(saveData);

    const result: GameResponse = {
      narrative: tz.narrative,
      options: tz.options,
      saveData,
    };

    // Clear tempZone and verify cleared
    this.tempZone = null;
    if (!this.isCleared()) {
      this.tempZone = null;
      throw new Error('MainDialoguePipeline tempZone failed to clear.');
    }

    return result;
  }
}
