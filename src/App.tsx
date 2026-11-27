import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Heart, 
  User, 
  BookOpen, 
  Settings, 
  Save, 
  RotateCcw, 
  ChevronRight,
  ChevronUp,
  ChevronDown,
  Sparkles,
  Shield,
  Zap,
  Coffee,
  Moon,
  Sun,
  Table as TableIcon,
  X,
  Clock,
  Download,
  Upload,
  Trash2,
  Image as ImageIcon,
  Camera,
  Activity,
  History,
  ScrollText,
  Send,
  Square,
  Phone,
  MessageSquare,
  Home,
  Briefcase,
  ShoppingBag,
  Smartphone,
  Plane,
  Info,
  Sword,
  Flame,
  Scale,
  FileText,
  Edit2,
  PlusSquare,
  Calendar,
  MapPin,
  Globe,
  Network,
  Lock,
  Eye,
  AlertCircle,
  Smile,
  PhoneOff,
  PhoneCall,
  ArrowRight,
  Compass,
  Wallet,
  Users,
  Layers,
  FlaskConical,
  TrendingUp,
  BarChart3
} from 'lucide-react';
import Markdown from 'react-markdown';
import { GroupsAndModulesModal } from './components/GroupsAndModulesModal';
import { ResearchModulePanel } from './components/ResearchModulePanel';
import { StockMarketModulePanel } from './components/StockMarketModulePanel';
import { MarketSalesModulePanel } from './components/MarketSalesModulePanel';
import { WuxiaMeridianModulePanel } from './components/WuxiaMeridianModulePanel';
import { WarfareModulePanel } from './components/WarfareModulePanel';
import {
  createDrugResearchModulePrototype,
  RESEARCH_STAGE_LABELS,
} from './lib/researchModule';
import {
  createStockMarketModulePrototype,
  STOCK_STAGE_LABELS,
} from './lib/stockMarketModule';
import {
  createMarketSalesModulePrototype,
  SALES_STAGE_LABELS,
} from './lib/marketSalesModule';
import {
  createWuxiaMeridianModulePrototype,
  MERIDIAN_STAGE_LABELS,
} from './lib/wuxiaMeridianModule';
import {
  createWarfareModulePrototype,
  WARFARE_STAGE_LABELS,
} from './lib/warfareModule';
import {
  applyProtagonistGroupMutations,
  applyWorldModuleUpdates,
  evaluateWorldModules,
  getActiveProtagonistGroups,
  GROUP_TYPE_LABELS,
  MAX_PROTAGONIST_GROUPS,
  type ProtagonistGroupMutation,
  type WorldModuleUpdate,
} from './lib/groupsAndModules';
import { CHAT_STICKERS, getStickerById } from './lib/stickers';
import {
  consolidateWorldLocations,
  formatCoords3D,
  initializeSpatialFallbackMap,
  isTransientTransitLocation,
  mergeWorldLocations,
  mergeWorldZones,
  resolveLocationInRegistry,
  resolveOrCreateLocation,
  syncEventsWithWorldLocations,
} from './lib/spatial';
import {
  getStateCalendarInfo,
  repairCorruptedAppointmentsInSave,
} from './lib/commitmentParser';
import { ApiSettingsModal } from './components/ApiSettingsModal';
import { TemplateEditor } from './components/TemplateEditor';
import { WorldMapModal } from './components/WorldMapModal';
import { CalendarModal } from './components/CalendarModal';
import { CriticalCheckModal } from './components/CriticalCheckModal';
import {
  ATTRIBUTE_LABELS,
  calculateCriticalProbabilities,
  detectCriticalCheckContext,
  formatCriticalCheckDirective,
  inferWorldFlavor,
  pickRandomMiniGame,
} from './lib/criticalCheck';
import {
  detectWorldSettingProfile,
  generateDefaultWorldFestivals,
  hydrateWeeklySchedule,
  getScheduleItemsForDate,
  formatScheduleTimeRange,
  getDateKey,
  getIsoWeekdayFromDate,
  isHolidayDate,
  hasSmartphoneDevice,
  hasCharacterContact,
  mergeWorldFestivals,
} from './lib/routineAndCalendar';
import {
  consolidateInventory,
  mergeInventoryTurn,
  areSameInventoryItem,
  getInventoryItemQuantity,
  formatInventoryItemLabel,
  isUniqueOrSpecialItem,
  bootstrapCharacterAnchors,
  mergeCharacterAnchorAndAgenda,
  mergeWorldFactLocks,
  syncWorldFactLocksFromState,
  buildWorkingMemoryTier1Block,
} from './lib/memoryAndInventory';
import { 
  generateGameStep, 
  generateTemplate, 
  generateGameImage, 
  updateBiographies, 
  generateCharacterPortrait, 
  generateShortDialogue,
  generateDailyEvent,
  generateHistoryChunkSummary,
  generateCharacterSettlementSummary,
  generateFinalSettlement,
  generateTemplateStepByStep,
  API_OPTIONS,
  DEFAULT_API_CONFIG,
  normalizeApiConfig
} from './services/geminiService';
import { 
  GameState, 
  GameResponse, 
  SaveSlot, 
  GameTemplate, 
  GalleryItem, 
  Character, 
  InventoryItem,
  SettlementArchive,
  CharacterSettlement,
  HistorySummary,
  SecondaryCharacter,
  NarrativeEngineMode,
  WorldEventNode,
  WorldEventCategory,
  WorldEventArchetype,
  ChatBubbleItem,
  InteractionHistoryMeta,
  WeeklyScheduleItem,
  WorldFestival,
  ProactiveMessageItem,
  Skill,
  ChatTxtAttachment,
  ChatTransferPayload,
  CriticalCheckConfig,
  CriticalCheckResult,
  MiniGameId,
  WorldAuxiliaryModule,
  ModuleActionSideEffects,
} from './types';
import {
  buildConciseTxtContent,
  chatTxtAttachmentToItem,
  downloadTxtFile,
  enrichItemWithTxtFormat,
  isDocumentLikeItem,
  itemToChatTxtAttachment,
  parseImportedTxtFile,
  sanitizeTxtFileName,
  stripTxtExtension,
} from './lib/txtDocuments';
import { PREDEFINED_TEMPLATES } from './constants';
import { cn } from './lib/utils';
import { soundManager } from './lib/sounds';

import { dbService, STORES } from './services/dbService';

const MAX_SAVE_SLOTS = 100; // 90 manual + 10 auto
const AUTO_SAVE_START_ID = 91;
const MAX_TEMPLATES = 50;

const renderSafeText = (val: any) => {
  if (!val) return '';
  if (typeof val === 'string') return val;
  if (typeof val === 'object') {
    try {
      return Object.entries(val)
        .map(([k, v]) => `${k}: ${v}`)
        .join(' | ');
    } catch (e) {
      return JSON.stringify(val);
    }
  }
  return String(val);
};

const isCharDead = (c?: { Status?: string; IsDead?: boolean } | null): boolean => {
  if (!c) return false;
  if (c.IsDead === true) return true;
  const s = String(c.Status || '').trim().toLowerCase();
  return s === 'dead' || s === 'deceased' || s === '死亡' || s === '已故' || s === '阵亡' || s === '身亡';
};

const normEntityKeyClient = (name?: string): string => {
  if (!name || typeof name !== 'string') return '';
  return name
    .replace(/（[^）]*）|\([^)]*\)|【[^】]*】|\[[^\]]*\]/g, '')
    .replace(/[\s·•・.\-_'"“”‘’]/g, '')
    .trim()
    .toLowerCase();
};

const getClientEntityKeys = (entity: { Name?: string; Aliases?: string[] } | string | null | undefined): Set<string> => {
  const keys = new Set<string>();
  if (!entity) return keys;
  if (typeof entity === 'string') {
    const k = normEntityKeyClient(entity);
    if (k) keys.add(k);
    return keys;
  }
  const nk = normEntityKeyClient(entity.Name);
  if (nk) keys.add(nk);
  if (Array.isArray(entity.Aliases)) {
    for (const a of entity.Aliases) {
      const ak = normEntityKeyClient(a);
      if (ak) keys.add(ak);
    }
  }
  return keys;
};

const matchesClientEntity = (
  a: { Name?: string; Aliases?: string[] } | null | undefined,
  b: { Name?: string; Aliases?: string[] } | string | null | undefined
): boolean => {
  const ka = getClientEntityKeys(a);
  const kb = getClientEntityKeys(b);
  if (ka.size === 0 || kb.size === 0) return false;
  for (const k of ka) {
    if (kb.has(k)) return true;
  }
  return false;
};

const SELF_CLIENT_ROLE_REGEX = /^(?:自己|本人|主角|主角本人|男主|女主|玩家|我自己|我|self|myself|protagonist|player)$/i;

const isProtagonistEntity = (
  candidate: { Name?: string; Aliases?: string[]; Relationship?: string; Identity?: string; Bio?: string } | string | null | undefined,
  protagonist: { Name?: string; Aliases?: string[]; Identity?: string; Bio?: string } | string | null | undefined
): boolean => {
  if (!candidate || !protagonist) return false;
  const rawName = (typeof candidate === 'string' ? candidate : String(candidate.Name || '')).trim();
  if (rawName && SELF_CLIENT_ROLE_REGEX.test(rawName)) return true;
  if (typeof candidate !== 'string') {
    const rel = String(candidate.Relationship || '').trim();
    if (rel && SELF_CLIENT_ROLE_REGEX.test(rel)) return true;
    const id = String(candidate.Identity || '').trim();
    if (id && /^(?:主角|主角本人|男主|女主|玩家|本人|自己)(?:\s*[（(][^）)]*[）)])?$/i.test(id)) return true;
  }
  const stripRoleWrap = (s?: string) =>
    String(s || '')
      .replace(/^(?:主角|男主|女主|玩家|本人)[-·•\s:：]*/i, '')
      .replace(/[-·•\s:：]*(?:主角|本人|自己|玩家)$/i, '')
      .trim();
  const buildExpandedKeys = (ent: any) => {
    const ks = getClientEntityKeys(ent);
    if (typeof ent === 'string') {
      const k = normEntityKeyClient(stripRoleWrap(ent));
      if (k && k.length >= 2) ks.add(k);
    } else if (ent) {
      if (ent.Name) {
        const k = normEntityKeyClient(stripRoleWrap(ent.Name));
        if (k && k.length >= 2) ks.add(k);
      }
      if (Array.isArray(ent.Aliases)) {
        for (const a of ent.Aliases) {
          const k = normEntityKeyClient(stripRoleWrap(a));
          if (k && k.length >= 2) ks.add(k);
        }
      }
    }
    return ks;
  };
  const ck = buildExpandedKeys(candidate);
  const pk = buildExpandedKeys(protagonist);
  for (const k of ck) {
    if (pk.has(k)) return true;
  }
  if (typeof candidate !== 'string' && typeof protagonist !== 'string') {
    const pBio = String(protagonist.Bio || '').trim();
    const cBio = String(candidate.Bio || '').trim();
    if (pBio.length >= 20 && cBio.length >= 20 && pBio === cBio) return true;
  }
  return false;
};

const dedupeUniqueStringArr = (existing?: string[], incoming?: string[], maxItems = 40): string[] => {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const list of [existing || [], incoming || []]) {
    if (!Array.isArray(list)) continue;
    for (const raw of list) {
      const s = typeof raw === 'string' ? raw.trim() : '';
      if (!s) continue;
      const k = s.toLowerCase();
      if (seen.has(k)) continue;
      seen.add(k);
      out.push(s);
    }
  }
  return out.length > maxItems ? out.slice(-maxItems) : out;
};

const mergeChronicleEntries = (existing?: any[], incoming?: any[], maxItems = 200): any[] => {
  const out: any[] = [];
  const seen = new Set<string>();
  for (const list of [existing || [], incoming || []]) {
    if (!Array.isArray(list)) continue;
    for (const item of list) {
      if (!item) continue;
      if (typeof item === 'string') {
        const s = item.trim();
        if (!s) continue;
        const k = `str:${s.toLowerCase()}`;
        if (seen.has(k)) continue;
        seen.add(k);
        out.push({ day: '?', time: '', location: '', summary: s });
      } else if (typeof item === 'object') {
        const day = item.day ?? item.Day ?? '?';
        const time = String(item.time ?? item.Time ?? '').trim();
        const location = String(item.location ?? item.Location ?? '').trim();
        const summary = String(item.summary ?? item.Content ?? '').trim();
        if (!summary) continue;
        const k = `${day}|${time}|${summary.toLowerCase()}`;
        if (seen.has(k)) continue;
        seen.add(k);
        out.push({ day, time, location, summary });
      }
    }
  }
  return out.length > maxItems ? out.slice(-maxItems) : out;
};

const WEEKDAY_NAMES_CN = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];

const computeClientCalendar = (
  baseYear: number,
  baseMonth: number,
  baseDay: number,
  dayDelta: number
) => {
  const dt = new Date(Date.UTC(baseYear, baseMonth - 1, baseDay + dayDelta));
  const Year = dt.getUTCFullYear();
  const Month = dt.getUTCMonth() + 1;
  const DayOfMonth = dt.getUTCDate();
  const dow = dt.getUTCDay();
  const Weekday = WEEKDAY_NAMES_CN[dow];
  return {
    Year,
    Month,
    DayOfMonth,
    Weekday,
    CalendarLabel: `${Year}年${Month}月${DayOfMonth}日 ${Weekday}`,
    Calendar_Event: dow === 0 || dow === 6 ? '周末休息日（校园休假/商圈客流较旺）' : '常规工作日（上课/上班日常安排）',
  };
};

const formatDisplayClock = (state?: Partial<GameState> | null): string => {
  if (!state) return '上午 08:00';
  if (typeof state.Hour === 'number' && typeof state.Minute === 'number') {
    if (state.Time && state.Time.includes(':')) return state.Time;
    const hh = String(state.Hour).padStart(2, '0');
    const mm = String(state.Minute).padStart(2, '0');
    return `${state.Time || '上午'} ${hh}:${mm}`;
  }
  return state.Time || '上午 08:00';
};

const formatDisplayCalendar = (state?: Partial<GameState> | null): string => {
  if (!state) return '2025年9月1日 星期一';
  if (state.CalendarLabel) return state.CalendarLabel;
  if (typeof state.Year === 'number' && typeof state.Month === 'number' && typeof state.DayOfMonth === 'number') {
    return computeClientCalendar(state.Year, state.Month, state.DayOfMonth, 0).CalendarLabel;
  }
  const day = Math.max(1, Math.floor(Number(state.Day) || 1));
  return computeClientCalendar(2025, 9, 1, day - 1).CalendarLabel;
};

const EVENT_CATEGORY_LABELS: Record<WorldEventCategory, string> = {
  romance_confession: '心动告白',
  corruption_submit: '臣服沦陷',
  world_crisis: '世界危机',
  faction_scheme: '势力博弈',
  daily_milestone: '日常节点',
  romance_crisis: '感情危机',
  character_arc: '角色弧光',
  dynamic: '动态衍生',
};

const EVENT_ARCHETYPE_LABELS: Record<WorldEventArchetype, string> = {
  general: '常规',
  appointment: '约定见面',
  delayed_operation: '延迟调度',
  daily_routine: '日常考勤',
  ad_hoc_arbitration: '临时裁决',
  branch_conflict: '互斥抉择',
  crisis_alert: '危机突发',
  milestone_check: '节点考核',
  relationship_shift: '关系质变',
  clue_discovery: '线索追踪',
  probabilistic_encounter: '地点偶遇',
  character_personal_arc: '角色专属支线',
};

const computeClientStatusLabel = (statusScore: number, fatigued: boolean = false): string => {
  if (fatigued || statusScore <= 20) return '极度疲惫';
  if (statusScore <= 40) return '精神萎靡';
  if (statusScore <= 60) return '略显倦意';
  if (statusScore <= 78) return '精力平稳';
  if (statusScore <= 92) return '精神饱满';
  return '神采奕奕';
};

const getClientItemName = (item: string | InventoryItem): string => {
  if (!item) return '';
  return typeof item === 'string' ? item.trim() : String(item.Name || '').trim();
};

const isClientSpecialItem = (item: string | InventoryItem): boolean => {
  return isUniqueOrSpecialItem(item);
};

const dedupeClientInventory = (
  existing: Array<string | InventoryItem> = [],
  incoming: Array<string | InventoryItem> = [],
  removedNames: string[] = []
): Array<string | InventoryItem> => {
  return mergeInventoryTurn(existing, incoming, removedNames, { treatAddedAsDelta: false });
};

const mergeWorldEventLists = (existing?: WorldEventNode[], incoming?: WorldEventNode[]): WorldEventNode[] => {
  const map = new Map<string, WorldEventNode>();
  for (const list of [existing || [], incoming || []]) {
    if (!Array.isArray(list)) continue;
    for (const ev of list) {
      if (!ev || !ev.id) continue;
      map.set(ev.id, { ...(map.get(ev.id) || {}), ...ev });
    }
  }
  return Array.from(map.values());
};

const LU_ELDER_RELATIVE_REGEX = /(?:母亲|妈妈|生母|继母|养母|阿姨|姑妈|姑姑|奶奶|外婆|祖母|伯母|婶婶|教授|医生)/;

const round1Stat = (val: any, fallback: number): number => {
  const n = Number(val);
  return Number.isFinite(n) ? Math.round(n * 10) / 10 : fallback;
};

const formatAbilityStat = (val: any, fallback: number = 50): string => {
  const n = Math.max(0, round1Stat(val, fallback));
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
};

const computeNaturalCalendarAgeDelta = (
  fromCal: { year: number; month: number; dayOfMonth: number },
  toCal: { year: number; month: number; dayOfMonth: number },
  birthMonth?: number,
  birthDay?: number
): number => {
  if (toCal.year < fromCal.year) return 0;
  if (
    toCal.year === fromCal.year &&
    (toCal.month < fromCal.month || (toCal.month === fromCal.month && toCal.dayOfMonth <= fromCal.dayOfMonth))
  ) {
    return 0;
  }
  const bm = Number(birthMonth);
  const bd = Number(birthDay);
  if (Number.isFinite(bm) && bm >= 1 && bm <= 12 && Number.isFinite(bd) && bd >= 1 && bd <= 31) {
    let count = 0;
    for (let y = fromCal.year; y <= toCal.year; y++) {
      const afterFrom =
        y > fromCal.year || bm > fromCal.month || (bm === fromCal.month && bd > fromCal.dayOfMonth);
      const onOrBeforeTo =
        y < toCal.year || bm < toCal.month || (bm === toCal.month && bd <= toCal.dayOfMonth);
      if (afterFrom && onOrBeforeTo) count++;
    }
    return count;
  }
  return Math.max(0, toCal.year - fromCal.year);
};

const computeBirthYearKeepingBirthday = (
  cal: { year: number; month: number; dayOfMonth: number },
  targetAge: number,
  birthMonth?: number,
  birthDay?: number
): number => {
  const bm = Number(birthMonth);
  const bd = Number(birthDay);
  if (Number.isFinite(bm) && bm >= 1 && bm <= 12 && Number.isFinite(bd) && bd >= 1 && bd <= 31) {
    const passed = cal.month > bm || (cal.month === bm && cal.dayOfMonth >= bd);
    return cal.year - targetAge - (passed ? 0 : 1);
  }
  return cal.year - targetAge;
};

const tagTemplateCharactersAsInitial = (
  template: GameTemplate
): { template: GameTemplate; changed: boolean } => {
  const initState = template?.initialState;
  if (!initState) return { template, changed: false };
  let changed = false;

  let nextProt = initState.Protagonist;
  if (nextProt && (nextProt.Character_Origin !== 'initial' || nextProt.Initial_Age === undefined)) {
    nextProt = {
      ...nextProt,
      Character_Origin: 'initial',
      Initial_Age: typeof nextProt.Age === 'number' && Number.isFinite(nextProt.Age) ? Math.round(nextProt.Age) : nextProt.Initial_Age,
    };
    changed = true;
  }

  let nextChars = initState.Characters;
  if (Array.isArray(initState.Characters)) {
    nextChars = initState.Characters.map((c) => {
      if (!c) return c;
      const expectedInitAge =
        typeof c.Initial_Age === 'number' && Number.isFinite(c.Initial_Age)
          ? Math.round(c.Initial_Age)
          : typeof c.Age === 'number' && Number.isFinite(c.Age)
            ? Math.round(c.Age)
            : undefined;
      if (c.Character_Origin !== 'initial' || c.Initial_Age !== expectedInitAge) {
        changed = true;
        return {
          ...c,
          Character_Origin: 'initial' as const,
          Initial_Age: expectedInitAge,
        };
      }
      return c;
    });
  }

  if (!changed) return { template, changed: false };
  return {
    template: {
      ...template,
      initialState: {
        ...initState,
        Protagonist: nextProt,
        Characters: nextChars,
      },
    },
    changed: true,
  };
};

/**
 * Two-tier character origin maintenance & one-time Turn-0 age restoration:
 * - Splits characters into 'initial' (present in Turn 0 / template) and 'dynamic' (added mid-playthrough).
 * - When `restoreAgesFromOrigin === true` (one-time migration `initial_char_age_lock_v2`),
 *   restores every 'initial' character's age back to its original Turn-0 / template age + exact natural
 *   calendar aging (keeping birthdays strictly unchanged, and preserving Lu sisters' restored 17 & 14 ages).
 * - When `restoreAgesFromOrigin === false` (normal load/import), ONLY tags missing `Character_Origin`
 *   and reconciles missed appointments; NEVER alters any character's age.
 */
const getClientKnownChars = (
  state?: Partial<GameState> | null
): Array<{ name: string; aliases?: string[]; relationship?: string }> => {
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
};

const restoreInitialCharactersAndOrigins = (
  state: GameState,
  historyEntries?: Array<{ narrative?: string; choice?: string; gameState?: Partial<GameState>; interactor?: string }>,
  allTemplates?: GameTemplate[],
  restoreAgesFromOrigin: boolean = false
): { state: GameState; changed: boolean } => {
  let nextState = { ...state };
  let changed = false;
  const currentCal = getStateCalendarInfo(nextState);

  const turn0State =
    Array.isArray(historyEntries) && historyEntries.length > 0 && historyEntries[0]?.gameState
      ? historyEntries[0].gameState
      : undefined;
  const matchedTemplate = Array.isArray(allTemplates)
    ? allTemplates.find(
        (t) =>
          (state.Template_Id && t.id === state.Template_Id) ||
          (state.Template_Name && t.name === state.Template_Name)
      )
    : undefined;

  const initRoster: Character[] =
    Array.isArray(turn0State?.Characters) && turn0State!.Characters!.length > 0
      ? (turn0State!.Characters as Character[])
      : Array.isArray(matchedTemplate?.initialState?.Characters)
        ? (matchedTemplate!.initialState!.Characters as Character[])
        : [];
  const turn0Cal = getStateCalendarInfo(turn0State || matchedTemplate?.initialState || nextState);

  // Tag Protagonist as 'initial'
  if (nextState.Protagonist) {
    const pInitAge =
      typeof nextState.Protagonist.Initial_Age === 'number' && Number.isFinite(nextState.Protagonist.Initial_Age)
        ? Math.round(nextState.Protagonist.Initial_Age)
        : typeof turn0State?.Protagonist?.Age === 'number' && Number.isFinite(turn0State.Protagonist.Age)
          ? Math.round(turn0State.Protagonist.Age)
          : typeof nextState.Protagonist.Age === 'number' && Number.isFinite(nextState.Protagonist.Age)
            ? Math.round(nextState.Protagonist.Age)
            : undefined;
    if (nextState.Protagonist.Character_Origin !== 'initial' || nextState.Protagonist.Initial_Age !== pInitAge) {
      nextState = {
        ...nextState,
        Protagonist: {
          ...nextState.Protagonist,
          Character_Origin: 'initial',
          Initial_Age: pInitAge,
        },
      };
      changed = true;
    }
  }

  // Tag Characters as 'initial' vs 'dynamic' (and restore Turn-0 ages during one-time migration)
  if (Array.isArray(nextState.Characters) && nextState.Characters.length > 0) {
    // Identify if the save has a pair of non-elder Lu sisters already restored to 17 & 14 so we preserve them
    const luNonElderIndices: number[] = [];
    nextState.Characters.forEach((c, idx) => {
      if (!c?.Name) return;
      const nm = String(c.Name).trim();
      const roleTxt = `${c.Identity || ''} ${c.Relationship || ''} ${c.Bio || ''}`;
      if (nm.startsWith('陆') && !LU_ELDER_RELATIVE_REGEX.test(roleTxt)) {
        luNonElderIndices.push(idx);
      }
    });
    const hasLuSisterPair = luNonElderIndices.length === 2;

    let charsChanged = false;
    const nextChars = nextState.Characters.map((c, idx) => {
      if (!c || !c.Name) return c;
      const matchedInit = initRoster.find((ic) => ic && ic.Name && matchesClientEntity(ic, c));
      if (matchedInit) {
        const isLuSisterRestoredAlready =
          hasLuSisterPair &&
          luNonElderIndices.includes(idx) &&
          (Number(c.Age) === 17 || Number(c.Age) === 14);

        const rawInitAge =
          typeof matchedInit.Initial_Age === 'number' && Number.isFinite(matchedInit.Initial_Age)
            ? Math.round(matchedInit.Initial_Age)
            : typeof matchedInit.Age === 'number' && Number.isFinite(matchedInit.Age)
              ? Math.round(matchedInit.Age)
              : typeof c.Initial_Age === 'number' && Number.isFinite(c.Initial_Age)
                ? Math.round(c.Initial_Age)
                : typeof c.Age === 'number' && Number.isFinite(c.Age)
                  ? Math.round(c.Age)
                  : undefined;

        const effectiveInitAge = isLuSisterRestoredAlready ? Math.round(Number(c.Age)) : rawInitAge;
        let updatedChar: Character = c;

        if (c.Character_Origin !== 'initial' || (effectiveInitAge !== undefined && c.Initial_Age !== effectiveInitAge)) {
          updatedChar = {
            ...updatedChar,
            Character_Origin: 'initial',
            Initial_Age: effectiveInitAge,
          };
          charsChanged = true;
        }

        if (
          restoreAgesFromOrigin &&
          !isLuSisterRestoredAlready &&
          effectiveInitAge !== undefined &&
          effectiveInitAge >= 12 &&
          effectiveInitAge <= 120
        ) {
          const bm = updatedChar.Birth_Month ?? matchedInit.Birth_Month;
          const bd = updatedChar.Birth_Day ?? matchedInit.Birth_Day;
          const naturalYears = computeNaturalCalendarAgeDelta(turn0Cal, currentCal, bm, bd);
          const restoredAge = effectiveInitAge + naturalYears;
          if (Math.round(Number(updatedChar.Age)) !== restoredAge) {
            updatedChar = {
              ...updatedChar,
              Age: restoredAge,
              Birth_Year: computeBirthYearKeepingBirthday(currentCal, restoredAge, bm, bd),
              Last_Aged_Year: currentCal.year,
            };
            charsChanged = true;
          }
        }
        return updatedChar;
      }

      // Characters not present in Turn-0 / template roster are newly added ('dynamic')
      if (!c.Character_Origin) {
        charsChanged = true;
        return {
          ...c,
          Character_Origin: initRoster.length > 0 ? ('dynamic' as const) : ('initial' as const),
          Initial_Age:
            initRoster.length === 0 && typeof c.Age === 'number' && Number.isFinite(c.Age)
              ? Math.round(c.Age)
              : c.Initial_Age,
        };
      }
      return c;
    });

    if (charsChanged) {
      nextState = { ...nextState, Characters: nextChars };
      changed = true;
    }
  }

  // Repair any corrupted appointments in loaded saves (revert/remove past appointments mistakenly shifted into future days,
  // drop phantom auto-generated promises never actually agreed to in dialogue, and collapse duplicate same-appointment slots).
  // NEVER retroactively fabricate new future appointments from past history narration!
  if (nextState.Narrative_Mode === 'event' || nextState.Settings?.NarrativeMode === 'event') {
    const repairRes = repairCorruptedAppointmentsInSave({
      state: nextState,
      historyEntries,
    });
    if (repairRes.changed) {
      nextState.World_Events = repairRes.activeEvents;
      nextState.Abolished_Events = repairRes.abolishedEvents;
      changed = true;
    }
  }

  // Retroactively consolidate duplicate same-venue locations (e.g. 3 art studios, duplicate banquet halls),
  // attach unique prefixes + helper descriptions, drop transient process-only roads, and remap events.
  if (Array.isArray(nextState.World_Locations) && nextState.World_Locations.length > 0) {
    const spatialCons = consolidateWorldLocations({
      zones: nextState.World_Zones,
      locations: nextState.World_Locations,
      events: nextState.World_Events,
      currentLocationName: nextState.Location,
      currentLocationId: nextState.Current_Location_Id,
      currentCoords: nextState.Current_Coords,
      protagonistName: nextState.Protagonist?.Name,
      knownCharacters: getClientKnownChars(nextState),
      worldLore: nextState.World_Lore || nextState.Plot_Outline || nextState.Template_Name || '',
    });
    if (spatialCons.changed) {
      nextState = {
        ...nextState,
        World_Zones: spatialCons.zones,
        World_Locations: spatialCons.locations,
        ...(Array.isArray(nextState.World_Events) ? { World_Events: spatialCons.events } : {}),
        ...(spatialCons.currentLocationName && !isTransientTransitLocation(spatialCons.currentLocationName)
          ? { Location: spatialCons.currentLocationName }
          : {}),
        ...(spatialCons.currentLocationId ? { Current_Location_Id: spatialCons.currentLocationId } : {}),
        ...(spatialCons.currentCoords ? { Current_Coords: spatialCons.currentCoords } : {}),
      };
      changed = true;
    }
  }

  // Retroactively repair self-duplicated inventory items in loaded saves:
  // collapse duplicated special/unique items to 1 slot, and stack multi-copy consumables into Quantity (×N).
  if (Array.isArray(nextState.Inventory) && nextState.Inventory.length > 0) {
    const repairedInv = consolidateInventory(nextState.Inventory, { mode: 'repair_save' });
    const invChanged =
      repairedInv.length !== nextState.Inventory.length ||
      JSON.stringify(repairedInv) !== JSON.stringify(nextState.Inventory);
    if (invChanged) {
      nextState = {
        ...nextState,
        Inventory: repairedInv,
        Recent_Items: Array.isArray(nextState.Recent_Items)
          ? consolidateInventory(nextState.Recent_Items, { mode: 'repair_save' }).slice(-6)
          : nextState.Recent_Items,
        Protagonist: nextState.Protagonist
          ? { ...nextState.Protagonist, Inventory: repairedInv.map(formatInventoryItemLabel) }
          : nextState.Protagonist,
      };
      changed = true;
    }
  }

  // Bootstrap read-only Core_Motivation / Core_Secret & Active_Agenda on characters in loaded saves
  if (Array.isArray(nextState.Characters) && nextState.Characters.length > 0) {
    let anchorChanged = false;
    const anchoredChars = nextState.Characters.map((c) => {
      const bootstrapped = bootstrapCharacterAnchors(c);
      if (
        bootstrapped.Core_Motivation !== c.Core_Motivation ||
        bootstrapped.Core_Secret !== c.Core_Secret ||
        bootstrapped.Core_Anchor_Locked !== c.Core_Anchor_Locked ||
        bootstrapped.Active_Agenda !== c.Active_Agenda
      ) {
        anchorChanged = true;
      }
      return bootstrapped;
    });
    if (anchorChanged) {
      nextState = { ...nextState, Characters: anchoredChars };
      changed = true;
    }
  }

  // Sync irreversible World_Fact_Locks ledger for loaded saves
  const syncedLocks = syncWorldFactLocksFromState(nextState);
  if (
    syncedLocks.length > 0 &&
    JSON.stringify(syncedLocks) !== JSON.stringify(nextState.World_Fact_Locks || [])
  ) {
    nextState = { ...nextState, World_Fact_Locks: syncedLocks };
    changed = true;
  }

  return { state: nextState, changed };
};

export default function App() {
  const [gameState, setGameState] = useState<GameState | null>(null);
  const [narrative, setNarrative] = useState<string>('');
  const [options, setOptions] = useState<Array<{ id: string; text: string }>>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [loadingTime, setLoadingTime] = useState(0);
  const [isSetup, setIsSetup] = useState(true);
  const [setupStep, setSetupStep] = useState<'select_slot' | 'select_template' | 'generate_template'>('select_slot');
  const [selectedSlotId, setSelectedSlotId] = useState<number | null>(null);
  const [templates, setTemplates] = useState<GameTemplate[]>(PREDEFINED_TEMPLATES);
  const [templateMountedModules, setTemplateMountedModules] = useState<Record<string, WorldAuxiliaryModule[]>>(() => {
    try {
      const raw = localStorage.getItem('template_mounted_modules_v1');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') return parsed;
      }
    } catch {
      // ignore storage errors
    }
    return {};
  });
  const [activeSandboxModuleKey, setActiveSandboxModuleKey] = useState<
    'research' | 'stock' | 'sales' | 'meridian' | 'warfare' | null
  >(null);
  const [sandboxModules, setSandboxModules] = useState<
    Record<'research' | 'stock' | 'sales' | 'meridian' | 'warfare', WorldAuxiliaryModule>
  >(() => ({
    research: createDrugResearchModulePrototype(1),
    stock: createStockMarketModulePrototype(2),
    sales: createMarketSalesModulePrototype(2),
    meridian: createWuxiaMeridianModulePrototype(2),
    warfare: createWarfareModulePrototype(3),
  }));
  const [moduleMountTemplateId, setModuleMountTemplateId] = useState<string>('');
  const [moduleMountStartStage, setModuleMountStartStage] = useState<0 | 1 | 2 | 3 | 4>(1);
  const [moduleMountNotice, setModuleMountNotice] = useState<string | null>(null);
  const [generationMode, setGenerationMode] = useState<'custom' | 'novel'>('custom');
  const [novelName, setNovelName] = useState('');
  const [novelChapter, setNovelChapter] = useState('');
  const [customPrompt, setCustomPrompt] = useState('');
  const [history, setHistory] = useState<Array<{ 
    id: string;
    narrative: string; 
    choice?: string; 
    gameState: GameState; 
    options: Array<{ id: string; text: string }>;
    type?: 'narrative' | 'interaction';
    interactor?: string;
    interactionMeta?: InteractionHistoryMeta;
    timestamp?: number;
  }>>([]);
  const [heartbeatMode, setHeartbeatMode] = useState(false);
  const [longTextMode, setLongTextMode] = useState(false);
  const [uncensoredMode, setUncensoredMode] = useState(false);
  const [plotMode, setPlotMode] = useState(false);
  const [realityMode, setRealityMode] = useState(false);
  const [plotSpeed, setPlotSpeed] = useState(3); // 1-5
  const [writingStyle, setWritingStyle] = useState<string>('自然写实');
  const [customWritingStyle, setCustomWritingStyle] = useState<string>('');
  const [customInput, setCustomInput] = useState('');
  const [presetPlot, setPresetPlot] = useState('');
  const [showRelationTable, setShowRelationTable] = useState(false);
  const [showChronicles, setShowChronicles] = useState(false);
  const [showSkillsModal, setShowSkillsModal] = useState<Character | null>(null);
  const [showSaveLoad, setShowSaveLoad] = useState(false);
  const [showGallery, setShowGallery] = useState(false);
  const [showProtagonistProfile, setShowProtagonistProfile] = useState(false);
  const [showOptions, setShowOptions] = useState(true);
  const [isIllustrating, setIsIllustrating] = useState(false);
  const [imageQuality, setImageQuality] = useState<'high' | 'low'>('high');
  const [showApiSettings, setShowApiSettings] = useState(false);
  const [showFullPlot, setShowFullPlot] = useState(false);
  const [showPlotOutlineModal, setShowPlotOutlineModal] = useState(false);
  const [templateNarrativeMode, setTemplateNarrativeMode] = useState<NarrativeEngineMode>('linear');
  const [templateEventImmersive, setTemplateEventImmersive] = useState<boolean>(false);
  const [templateMapPrompt, setTemplateMapPrompt] = useState<string>('');
  const [templateTargetEvents, setTemplateTargetEvents] = useState<number>(65);
  const [templatePowerSystemName, setTemplatePowerSystemName] = useState<string>('');
  const [showWorldLoreModal, setShowWorldLoreModal] = useState(false);
  const [showEventIntelModal, setShowEventIntelModal] = useState(false);
  const [eventIntelTab, setEventIntelTab] = useState<'in_progress' | 'foreshadowed' | 'latent' | 'completed' | 'abolished'>('foreshadowed');
  const [apiConfig, setApiConfig] = useState(() => {
    const saved = localStorage.getItem('galgame_api_config');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        return normalizeApiConfig(parsed);
      } catch (e) {
        console.error("Failed to parse api config", e);
      }
    }
    return DEFAULT_API_CONFIG;
  });
  const [illustrationStyle, setIllustrationStyle] = useState("");
  const [interactionTarget, setInteractionTarget] = useState<{
    char: Character;
    type: 'click' | 'call' | 'message';
    sessionId: string;
    historyEntryId: string;
    totalMinutes: number;
  } | null>(null);
  const [interactionInput, setInteractionInput] = useState('');
  const [showStickerPicker, setShowStickerPicker] = useState(true);
  const [selectedStickerId, setSelectedStickerId] = useState<string | null>(null);
  const [showChatTxtDrawer, setShowChatTxtDrawer] = useState(false);
  const [showChatTransferDrawer, setShowChatTransferDrawer] = useState(false);
  const [chatTransferAmount, setChatTransferAmount] = useState('');
  const [chatTransferNote, setChatTransferNote] = useState('');
  const [quickTxtTitle, setQuickTxtTitle] = useState('');
  const [quickTxtSummary, setQuickTxtSummary] = useState('');
  const [quickTxtIsEvidence, setQuickTxtIsEvidence] = useState(true);
  const [chatActionError, setChatActionError] = useState<string | null>(null);
  const [viewingTxtDoc, setViewingTxtDoc] = useState<{
    fileName: string;
    title: string;
    summary?: string;
    content: string;
    isEvidence?: boolean;
    source?: string;
  } | null>(null);
  const [activeCallTurns, setActiveCallTurns] = useState<ChatBubbleItem[]>([]);
  const [activeChatSessionItems, setActiveChatSessionItems] = useState<ChatBubbleItem[]>([]);
  const [isInteracting, setIsInteracting] = useState(false);
  const interactionScrollRef = useRef<HTMLDivElement>(null);
  const [recentInteractions, setRecentInteractions] = useState<string[]>([]);
  const [showDateSelection, setShowDateSelection] = useState(false);
  const [showShoppingModal, setShowShoppingModal] = useState(false);
  const [shoppingItem, setShoppingItem] = useState('');
  const [shoppingMethod, setShoppingMethod] = useState('网购');
  const [showWorkModal, setShowWorkModal] = useState(false);
  const [workContent, setWorkContent] = useState('');
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const [saveSlots, setSaveSlots] = useState<SaveSlot[]>([]);
  const [autoSaveIndex, setAutoSaveIndex] = useState(0);
  const [editingSlotId, setEditingSlotId] = useState<number | null>(null);
  const [editingName, setEditingName] = useState('');
  const [error, setError] = useState<string | React.ReactNode>(null);
  
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [showWorldMapModal, setShowWorldMapModal] = useState(false);
  const [showCalendarModal, setShowCalendarModal] = useState(false);
  const [calendarInitialTab, setCalendarInitialTab] = useState<'month' | 'weekly' | 'festivals'>('month');
  const [showGroupsModulesModal, setShowGroupsModulesModal] = useState(false);
  const [groupsModulesInitialTab, setGroupsModulesInitialTab] = useState<'groups' | 'modules'>('groups');
  const [pendingCriticalCheck, setPendingCriticalCheck] = useState<{
    choice: { id: string; text: string } | string;
    config: CriticalCheckConfig;
  } | null>(null);
  const [practiceCriticalConfig, setPracticeCriticalConfig] = useState<CriticalCheckConfig | null>(null);
  const lastMiniGameIdRef = useRef<MiniGameId | null>(null);
  const [dismissedProactiveId, setDismissedProactiveId] = useState<string | null>(null);
  const [isGeneratingTemplate, setIsGeneratingTemplate] = useState(false);
  const [generationProgress, setGenerationProgress] = useState({ stage: '', percent: 0 });
  const [tempTemplate, setTempTemplate] = useState<GameTemplate | null>(null);
  const [showTemplateEditor, setShowTemplateEditor] = useState(false);

  // Settlement System State
  const [showSettlementArchive, setShowSettlementArchive] = useState(false);
  const [settlementArchives, setSettlementArchives] = useState<SettlementArchive[]>(() => {
    const saved = localStorage.getItem('galgame_settlement_archives');
    return saved ? JSON.parse(saved) : [];
  });
  const [isSettling, setIsSettling] = useState(false);
  const [settlementProgress, setSettlementProgress] = useState({ current: 0, total: 0, stage: '' });
  const [currentSettlement, setCurrentSettlement] = useState<SettlementArchive | null>(null);
  const [showSettlementResult, setShowSettlementResult] = useState(false);
  
  const scrollRef = useRef<HTMLDivElement>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const loadingTimerRef = useRef<number | null>(null);

  const isEventEngine = gameState?.Narrative_Mode === 'event';

  useEffect(() => {
    if (gameState?.Settings) {
      const evMode = gameState.Narrative_Mode === 'event';
      setHeartbeatMode(!!gameState.Settings.HeartbeatMode);
      setLongTextMode(!!gameState.Settings.LongTextMode);
      setUncensoredMode(!!gameState.Settings.UncensoredMode);
      setPlotMode(evMode ? false : !!gameState.Settings.PlotMode);
      setRealityMode(!!gameState.Settings.RealityMode);
      setPlotSpeed(gameState.Settings.PlotSpeed || 3);
      setWritingStyle(gameState.Settings.WritingStyle || '自然写实');
      setCustomWritingStyle(gameState.Settings.CustomWritingStyle || '');
      if (gameState.Settings.ApiConfig) {
        setApiConfig(normalizeApiConfig(gameState.Settings.ApiConfig));
      }
    }
  }, [gameState]);

  const handleApiConfigChange = (key: string, value: string) => {
    setApiConfig(prev => {
      const newConfig = { ...prev, [key]: value };
      localStorage.setItem('galgame_api_config', JSON.stringify(newConfig));
      if (gameState) {
        setGameState(g => g ? {
          ...g,
          Settings: {
            ...g.Settings!,
            ApiConfig: newConfig
          }
        } : null);
      }
      return newConfig;
    });
  };

  // Load saves and templates from IndexedDB on mount
  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    const loadInitialData = async () => {
      try {
        // 1. Load Saves
        let initialSaves = Array.from({ length: MAX_SAVE_SLOTS }, (_, i) => ({
          id: i + 1,
          name: i + 1 >= AUTO_SAVE_START_ID ? `自动存档 ${i + 1 - AUTO_SAVE_START_ID + 1}` : `存档槽位 ${i + 1}`,
          type: (i + 1 >= AUTO_SAVE_START_ID ? 'auto' : 'manual') as 'auto' | 'manual',
          gameState: null,
          history: [],
          options: [],
          timestamp: 0
        }));

        let savedSaves: SaveSlot[] | null = null;
        try {
          savedSaves = await dbService.getItem<SaveSlot[]>(STORES.SAVES, 'galgame_saves');
        } catch (e) {
          console.warn("IndexedDB load failed, falling back to localStorage", e);
        }

        if (!savedSaves) {
          const legacySaves = localStorage.getItem('galgame_saves');
          if (legacySaves) {
            try {
              savedSaves = JSON.parse(legacySaves);
            } catch (e) {}
          }
        }

        const needsInitialAgeLockRepair = !localStorage.getItem('initial_char_age_lock_v2');
        const needsSpatialDedupRepair = !localStorage.getItem('spatial_dedup_v2');
        let savesRepaired = false;
        let templatesRepaired = false;
        let sessionRepaired = false;

        // 1. Load Templates first so Turn-0/template roster fallback is available for origin tagging (NEVER mutate template ages)
        let savedTemplates: GameTemplate[] | null = null;
        try {
          savedTemplates = await dbService.getItem<GameTemplate[]>(STORES.TEMPLATES, 'galgame_templates');
        } catch (e) {}

        if (!savedTemplates) {
          const legacyTemplates = localStorage.getItem('galgame_templates');
          if (legacyTemplates) {
            try {
              savedTemplates = JSON.parse(legacyTemplates);
            } catch (e) {}
          }
        }
        const consolidateTemplateSpatial = (tpl: GameTemplate): { template: GameTemplate; changed: boolean } => {
          const locs = tpl.worldLocations || tpl.initialState?.World_Locations || [];
          if (!Array.isArray(locs) || locs.length === 0) return { template: tpl, changed: false };
          const cons = consolidateWorldLocations({
            zones: tpl.worldZones || tpl.initialState?.World_Zones || [],
            locations: locs,
            events: tpl.worldEvents || tpl.initialState?.World_Events || [],
            currentLocationName: tpl.initialState?.Location,
            currentLocationId: tpl.initialState?.Current_Location_Id,
            currentCoords: tpl.initialState?.Current_Coords,
            knownCharacters: getClientKnownChars(tpl.initialState),
            worldLore: tpl.worldLore || tpl.initialState?.World_Lore || tpl.description || '',
          });
          if (!cons.changed) return { template: tpl, changed: false };
          return {
            changed: true,
            template: {
              ...tpl,
              worldZones: cons.zones,
              worldLocations: cons.locations,
              ...(tpl.worldEvents ? { worldEvents: cons.events } : {}),
              initialState: tpl.initialState
                ? {
                    ...tpl.initialState,
                    World_Zones: cons.zones,
                    World_Locations: cons.locations,
                    ...(tpl.initialState.World_Events ? { World_Events: cons.events } : {}),
                    ...(cons.currentLocationName ? { Location: cons.currentLocationName } : {}),
                    ...(cons.currentLocationId ? { Current_Location_Id: cons.currentLocationId } : {}),
                  }
                : tpl.initialState,
            },
          };
        };

        const allTemplates: GameTemplate[] = PREDEFINED_TEMPLATES.map((t) =>
          consolidateTemplateSpatial(tagTemplateCharactersAsInitial(t).template).template
        );
        if (savedTemplates) {
          const nextSavedTemplates = savedTemplates.map((ct: any) => {
            const tagged = tagTemplateCharactersAsInitial(ct);
            if (tagged.changed) templatesRepaired = true;
            const spat = consolidateTemplateSpatial(tagged.template);
            if (spat.changed) templatesRepaired = true;
            return spat.template;
          });
          if (templatesRepaired) {
            dbService.setItem(STORES.TEMPLATES, 'galgame_templates', nextSavedTemplates).catch(() => {});
          }
          nextSavedTemplates.forEach((ct: any) => {
            if (!allTemplates.some(t => t.id === ct.id)) {
              allTemplates.push(ct);
            }
          });
          setTemplates(allTemplates.slice(0, MAX_TEMPLATES));
        } else {
          setTemplates(allTemplates.slice(0, MAX_TEMPLATES));
        }

        // 2. Tag initial/dynamic origins & perform one-time Turn-0 age restoration on saves
        if (savedSaves && Array.isArray(savedSaves)) {
          savedSaves.forEach(slot => {
            if (slot && typeof slot.id === 'number' && slot.id >= 1 && slot.id <= MAX_SAVE_SLOTS) {
              if (slot.gameState) {
                const rep = restoreInitialCharactersAndOrigins(
                  slot.gameState,
                  slot.history,
                  allTemplates,
                  needsInitialAgeLockRepair
                );
                if (rep.changed) {
                  slot = { ...slot, gameState: rep.state };
                  savesRepaired = true;
                }
              }
              initialSaves[slot.id - 1] = slot;
            }
          });
        }
        if (savesRepaired) {
          dbService.setItem(STORES.SAVES, 'galgame_saves', initialSaves).catch(() => {});
        }
        setSaveSlots(initialSaves);

        // 3. Load Archives
        let savedArchives: SettlementArchive[] | null = null;
        try {
          savedArchives = await dbService.getItem<SettlementArchive[]>(STORES.ARCHIVES, 'galgame_settlement_archives');
        } catch (e) {}

        if (!savedArchives) {
          const legacyArchives = localStorage.getItem('galgame_settlement_archives');
          if (legacyArchives) {
            try {
              savedArchives = JSON.parse(legacyArchives);
            } catch (e) {}
          }
        }
        if (savedArchives) setSettlementArchives(savedArchives);

        // 4. Load Session
        let currentSession: any = null;
        try {
          currentSession = await dbService.getItem<any>(STORES.SESSION, 'galgame_current_session');
        } catch (e) {}

        if (!currentSession) {
          const legacySession = localStorage.getItem('galgame_current_session');
          if (legacySession) {
            try {
              currentSession = JSON.parse(legacySession);
            } catch (e) {}
          }
        }

        if (currentSession && currentSession.gameState && currentSession.history) {
          let loadedSessionState = currentSession.gameState;
          const repSess = restoreInitialCharactersAndOrigins(
            loadedSessionState,
            currentSession.history,
            allTemplates,
            needsInitialAgeLockRepair
          );
          if (repSess.changed) {
            loadedSessionState = repSess.state;
            sessionRepaired = true;
          }
          const finalSessionState = ensureProtagonist(loadedSessionState);
          if (sessionRepaired) {
            dbService.setItem(STORES.SESSION, 'galgame_current_session', {
              ...currentSession,
              gameState: finalSessionState,
            }).catch(() => {});
          }
          setGameState(finalSessionState);
          setHistory(currentSession.history.map((h: any, i: number) => ({
            ...h,
            id: h.id || `h-session-${i}-${Date.now()}`,
            timestamp: h.timestamp || Date.now()
          })));
          setOptions(currentSession.options || []);
          const lastHistory = currentSession.history[currentSession.history.length - 1];
          if (lastHistory) {
            setNarrative(lastHistory.narrative);
          }
          setIsSetup(false);
        }

        if (needsInitialAgeLockRepair) {
          localStorage.setItem('initial_char_age_lock_v2', '1');
        }
        if (needsSpatialDedupRepair) {
          localStorage.setItem('spatial_dedup_v2', '1');
        }
      } catch (err) {
        console.error("Failed to load initial data", err);
      }
    };

    loadInitialData();

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // Session persistence
  useEffect(() => {
    const saveSession = async () => {
      if (gameState && !isSetup) {
        const session = {
          gameState: gameState,
          history: history,
          options,
          timestamp: Date.now()
        };
        
        try {
          await dbService.setItem(STORES.SESSION, 'galgame_current_session', session);
        } catch (e) {
          console.error("Failed to save current session", e);
        }
      }
    };

    // Debounce session saving
    const timer = setTimeout(saveSession, 1500);
    
    // Save on window close or tab switch
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        saveSession();
      }
    };
    
    const handleBeforeUnload = () => {
      saveSession();
    };

    window.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('beforeunload', handleBeforeUnload);

    return () => {
      clearTimeout(timer);
      window.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, [gameState, history, options, isSetup]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTo({
        top: scrollRef.current.scrollHeight,
        behavior: 'auto'
      });
    }
  }, [narrative, isLoading, error]);

  useEffect(() => {
    if (isLoading) {
      setLoadingTime(0);
      loadingTimerRef.current = window.setInterval(() => {
        setLoadingTime(prev => prev + 0.1);
      }, 100);
    } else {
      if (loadingTimerRef.current) clearInterval(loadingTimerRef.current);
    }
    return () => {
      if (loadingTimerRef.current) clearInterval(loadingTimerRef.current);
    };
  }, [isLoading]);

  const handleSelectSlot = (slotId: number) => {
    soundManager.playClick();
    const slot = saveSlots.find(s => s.id === slotId);
    if (slot && slot.gameState) {
      loadGame(slotId);
    } else {
      setSelectedSlotId(slotId);
      setSetupStep('select_template');
    }
  };

  const ensureProtagonist = (state: Partial<GameState> | undefined): GameState => {
    const safeState = state || {};
    const defaultPowerSystem = {
      SystemName: '基础能力', Rank: 'F', Value: 10, MaxValue: 100, CombatPower: 100, Skills: []
    };

    const baseCharm = Math.max(0, Math.min(100, round1Stat(safeState.Protagonist?.Charm ?? safeState.Player_Stats?.Charm, 50)));
    const baseIntel = Math.max(0, Math.min(100, round1Stat(safeState.Protagonist?.Intelligence ?? safeState.Player_Stats?.Intelligence, 50)));
    const baseStamina = Math.max(0, Math.min(100, Number(safeState.Protagonist?.Stamina ?? safeState.Player_Stats?.Stamina ?? 92) || 92));
    const baseStatusScore = Math.max(5, Math.min(100, Number(safeState.Protagonist?.StatusScore ?? safeState.Player_Stats?.Status ?? 86) || 86));
    const baseStatusLabel = safeState.Protagonist?.StatusLabel || computeClientStatusLabel(baseStatusScore, Boolean(safeState.Plot_Flags?.Stamina_Fatigued));
    const dedupedInv = consolidateInventory(Array.isArray(safeState.Inventory) ? safeState.Inventory : [], { mode: 'repair_save' });

    const defaultProtagonist = {
      Name: safeState.Protagonist?.Name || safeState.Template_Name || '主角',
      Age: 20,
      Affection: 0,
      Corruption: 0,
      Relationship: '自己',
      Status: 'Active',
      Tension_Level: '正常',
      Known_Secrets: [],
      Current_Status: '正在行动',
      Appearance: '普通青年',
      Outfit: '便服',
      Personality: '普通',
      Important_Experiences: ['开始了一段新的旅程'],
      Recent_Experiences: '正在探索这个世界',
      Inventory: dedupedInv.map(getClientItemName),
      Charm: baseCharm,
      Intelligence: baseIntel,
      Stamina: baseStamina,
      StatusScore: baseStatusScore,
      StatusLabel: baseStatusLabel,
      PowerSystem: defaultPowerSystem,
      Inter_Relationships: {}
    };

    const finalState = {
      ...safeState,
      Protagonist: {
        ...defaultProtagonist,
        ...(safeState.Protagonist || {}),
        Character_Origin: safeState.Protagonist?.Character_Origin || 'initial',
        Initial_Age: safeState.Protagonist?.Initial_Age ?? safeState.Protagonist?.Age ?? defaultProtagonist.Age,
        Charm: round1Stat(safeState.Protagonist?.Charm, baseCharm),
        Intelligence: round1Stat(safeState.Protagonist?.Intelligence, baseIntel),
        Stamina: Number(safeState.Protagonist?.Stamina ?? baseStamina),
        StatusScore: Number(safeState.Protagonist?.StatusScore ?? baseStatusScore),
        StatusLabel: safeState.Protagonist?.StatusLabel || baseStatusLabel,
        Status: 'Active' // Force Active at start
      },
      Characters: Array.isArray(safeState.Characters) ? safeState.Characters : [],
      SecondaryCharacters: Array.isArray(safeState.SecondaryCharacters) ? safeState.SecondaryCharacters : [],
      Inventory: dedupedInv,
      Main_Plot: Array.isArray(safeState.Main_Plot) ? safeState.Main_Plot : [],
      Plot_Outline: typeof safeState.Plot_Outline === 'string' ? safeState.Plot_Outline : '',
      Narrative_Mode: safeState.Narrative_Mode === 'event' || safeState.Settings?.NarrativeMode === 'event' ? 'event' : 'linear',
      Event_Immersive: Boolean(safeState.Event_Immersive ?? safeState.Settings?.EventImmersive ?? false),
      World_Lore: typeof safeState.World_Lore === 'string' ? safeState.World_Lore : '',
      World_Events: Array.isArray(safeState.World_Events) ? safeState.World_Events : [],
      Completed_Events: Array.isArray(safeState.Completed_Events) ? safeState.Completed_Events : [],
      Abolished_Events: Array.isArray(safeState.Abolished_Events) ? safeState.Abolished_Events : [],
      Protagonist_Groups: Array.isArray(safeState.Protagonist_Groups) ? safeState.Protagonist_Groups : [],
      ...(Array.isArray(safeState.World_Modules) && safeState.World_Modules.length > 0
        ? { World_Modules: safeState.World_Modules }
        : {}),
      Memory_Ledger: Array.isArray(safeState.Memory_Ledger) ? safeState.Memory_Ledger : [],
      Dead_Log: Array.isArray(safeState.Dead_Log) ? safeState.Dead_Log : [],
      Price_Table: Array.isArray(safeState.Price_Table) ? safeState.Price_Table : [],
      Money: safeState.Money || 0,
      Player_Stats: {
        Charm: baseCharm,
        Intelligence: baseIntel,
        Strength: Number(safeState.Player_Stats?.Strength ?? 10) || 10,
        Stamina: baseStamina,
        Status: baseStatusScore,
      },
      Location: safeState.Location || '初始地点',
      Time: safeState.Time || '第一天'
    } as GameState;

    if (finalState.Characters) {
      finalState.Characters = finalState.Characters.filter(
        c => c && c.Name && !isProtagonistEntity(c, finalState.Protagonist)
      );
      finalState.Characters.forEach(c => {
        if (!c.PowerSystem) {
          c.PowerSystem = { ...defaultPowerSystem, SystemName: '未知能力' };
        }
        if (!c.Relationship) c.Relationship = '陌生';
        if (!c.Important_Experiences) c.Important_Experiences = ['暂无重要经历'];
        if (!c.Inter_Relationships) c.Inter_Relationships = {};
      });
    }
    if (finalState.SecondaryCharacters) {
      finalState.SecondaryCharacters = finalState.SecondaryCharacters.filter(
        sc => sc && sc.Name && !isProtagonistEntity(sc, finalState.Protagonist)
      );
    }

    // Hydrate 3D Spatial Locations & 2D Closed-Curve Zones if missing (e.g. legacy saves)
    const knownCharsHydrate = getClientKnownChars(finalState);
    const loreHydrate = finalState.World_Lore || finalState.Plot_Outline || finalState.Template_Name || '';
    if (!Array.isArray(finalState.World_Locations) || finalState.World_Locations.length === 0) {
      const fbSpatial = initializeSpatialFallbackMap({
        initLocation: finalState.Location || '初始地点',
        loreOrOutline: loreHydrate,
        worldEvents: finalState.World_Events || [],
        mainPlots: finalState.Main_Plot || [],
      });
      finalState.World_Zones = fbSpatial.zones;
      finalState.World_Locations = fbSpatial.locations;
      const curLoc = resolveLocationInRegistry(fbSpatial.locations, finalState.Location || fbSpatial.locations[0]?.name || '初始地点', {
        knownCharacters: knownCharsHydrate,
      });
      finalState.Current_Location_Id = curLoc?.id || fbSpatial.locations[0]?.id;
      finalState.Current_Coords = curLoc?.coords || { x: 0, y: 0, z: 0 };
    } else {
      const zones = Array.isArray(finalState.World_Zones) ? finalState.World_Zones : [];
      const curRes = resolveOrCreateLocation({
        name: finalState.Location || finalState.World_Locations[0]?.name || '初始地点',
        zones,
        locations: finalState.World_Locations,
        currentCoords: finalState.Current_Coords || { x: 0, y: 0, z: 0 },
        knownCharacters: knownCharsHydrate,
        worldLore: loreHydrate,
        preferProximity: true,
      });
      finalState.World_Zones = curRes.zones;
      finalState.World_Locations = curRes.locations;
      if (!curRes.isTransient) {
        finalState.Current_Location_Id = curRes.location.id;
      } else if (!finalState.Current_Location_Id) {
        finalState.Current_Location_Id = curRes.locations[0]?.id;
      }
      finalState.Current_Coords = finalState.Current_Coords || curRes.location.coords;
    }

    if (finalState.Narrative_Mode === 'event' && Array.isArray(finalState.World_Events) && finalState.World_Events.length > 0) {
      const evSync = syncEventsWithWorldLocations({
        events: finalState.World_Events,
        zones: finalState.World_Zones || [],
        locations: finalState.World_Locations || [],
        settingText: loreHydrate,
        referenceCoords: finalState.Current_Coords || { x: 0, y: 0, z: 0 },
      });
      finalState.World_Events = evSync.events;
      finalState.World_Zones = evSync.zones;
      finalState.World_Locations = evSync.locations;
    }

    if (Array.isArray(finalState.World_Locations) && finalState.World_Locations.length > 0) {
      const cons = consolidateWorldLocations({
        zones: finalState.World_Zones,
        locations: finalState.World_Locations,
        events: finalState.World_Events,
        currentLocationName: finalState.Location,
        currentLocationId: finalState.Current_Location_Id,
        currentCoords: finalState.Current_Coords,
        knownCharacters: knownCharsHydrate,
        worldLore: loreHydrate,
      });
      finalState.World_Zones = cons.zones;
      finalState.World_Locations = cons.locations;
      if (Array.isArray(finalState.World_Events)) {
        finalState.World_Events = cons.events;
      }
      if (cons.currentLocationName && !isTransientTransitLocation(cons.currentLocationName)) {
        finalState.Location = cons.currentLocationName;
      }
      if (cons.currentLocationId) finalState.Current_Location_Id = cons.currentLocationId;
      if (cons.currentCoords) finalState.Current_Coords = cons.currentCoords;
    }

    // Hydrate Weekly Schedule, World Festivals, Setting Profile & Character Has_Contact
    const hydratedProfile =
      finalState.World_Setting_Profile ||
      detectWorldSettingProfile(
        `${loreHydrate} ${finalState.Template_Description || ''}`,
        finalState.Location || '',
        finalState.Protagonist?.Identity || '',
        finalState.Template_Name || ''
      );
    finalState.World_Setting_Profile = hydratedProfile;
    if (!Array.isArray(finalState.World_Festivals) || finalState.World_Festivals.length === 0) {
      finalState.World_Festivals = generateDefaultWorldFestivals(
        `${loreHydrate} ${finalState.Template_Description || ''}`,
        hydratedProfile
      );
    }
    const hydratedSched = hydrateWeeklySchedule(finalState, hydratedProfile);
    finalState.Weekly_Schedule = hydratedSched.schedule;
    finalState.Weekly_Schedule_Initialized = hydratedSched.initialized;
    if (Array.isArray(finalState.Characters)) {
      finalState.Characters = finalState.Characters.map((c) => ({
        ...c,
        Has_Contact: hasCharacterContact(c, finalState),
      }));
    }

    return finalState;
  };

  const getEffectiveTemplateModules = (template: GameTemplate): WorldAuxiliaryModule[] => {
    const base = Array.isArray(template.worldModules) && template.worldModules.length > 0
      ? template.worldModules
      : Array.isArray(template.initialState?.World_Modules)
        ? template.initialState.World_Modules
        : [];
    const overrides = templateMountedModules[template.id] || [];
    const merged = new Map<string, WorldAuxiliaryModule>();
    for (const m of base) merged.set(m.id, m);
    for (const m of overrides) merged.set(m.id, m);
    return Array.from(merged.values());
  };

  const handleMountPrototypeToTemplate = (
    targetTemplateId: string,
    moduleKey: 'research' | 'stock' | 'sales' | 'meridian' | 'warfare',
    startStage: 0 | 1 | 2 | 3 | 4
  ) => {
    const tpl = templates.find((t) => t.id === targetTemplateId);
    if (!tpl) return;
    const proto =
      moduleKey === 'research'
        ? createDrugResearchModulePrototype(startStage)
        : moduleKey === 'stock'
          ? createStockMarketModulePrototype(startStage)
          : moduleKey === 'sales'
            ? createMarketSalesModulePrototype(startStage)
            : moduleKey === 'meridian'
              ? createWuxiaMeridianModulePrototype(startStage)
              : createWarfareModulePrototype(startStage);
    setTemplateMountedModules((prev) => {
      const existing = prev[targetTemplateId] || [];
      const nextList = [...existing.filter((m) => m.id !== proto.id), proto];
      const nextMap = { ...prev, [targetTemplateId]: nextList };
      try {
        localStorage.setItem('template_mounted_modules_v1', JSON.stringify(nextMap));
      } catch {
        // ignore storage quota
      }
      return nextMap;
    });
    setModuleMountNotice(
      `已将「${proto.title}」（起始权限：阶段 ${startStage}）挂载至剧本《${tpl.name}》。开局后可在右上角「团体 / 模块」中随时开启控制台。`
    );
  };

  const handleUnmountModuleFromTemplate = (targetTemplateId: string, moduleId: string) => {
    const tpl = templates.find((t) => t.id === targetTemplateId);
    setTemplateMountedModules((prev) => {
      const existing = prev[targetTemplateId] || [];
      const nextList = existing.filter((m) => m.id !== moduleId);
      const nextMap = { ...prev };
      if (nextList.length > 0) {
        nextMap[targetTemplateId] = nextList;
      } else {
        delete nextMap[targetTemplateId];
      }
      try {
        localStorage.setItem('template_mounted_modules_v1', JSON.stringify(nextMap));
      } catch {
        // ignore
      }
      return nextMap;
    });
    if (tpl) {
      setModuleMountNotice(`已从剧本《${tpl.name}》卸载该专属模块。`);
    }
  };

  const handleStartWithTemplate = async (template: GameTemplate) => {
    soundManager.playTransition();
    // No need to set isLoading to true here as we start immediately
    setError(null);
    
    const initialState = ensureProtagonist(template.initialState);
    const resolvedMode: NarrativeEngineMode =
      template.narrativeMode === 'event' ||
      initialState.Narrative_Mode === 'event' ||
      initialState.Settings?.NarrativeMode === 'event'
        ? 'event'
        : 'linear';
    const resolvedImmersive = resolvedMode === 'event'
      ? Boolean(template.eventImmersive ?? initialState.Event_Immersive ?? initialState.Settings?.EventImmersive ?? false)
      : false;

    initialState.Template_Name = template.name;
    initialState.Template_Id = template.id;
    initialState.Narrative_Mode = resolvedMode;
    initialState.Event_Immersive = resolvedImmersive;
    if ((!initialState.World_Zones || initialState.World_Zones.length === 0) && Array.isArray(template.worldZones) && template.worldZones.length > 0) {
      initialState.World_Zones = template.worldZones;
    }
    if ((!initialState.World_Locations || initialState.World_Locations.length === 0) && Array.isArray(template.worldLocations) && template.worldLocations.length > 0) {
      initialState.World_Locations = template.worldLocations;
    }
    if ((!initialState.Price_Table || initialState.Price_Table.length === 0) && Array.isArray(template.priceTable) && template.priceTable.length > 0) {
      initialState.Price_Table = template.priceTable;
    }
    if ((!initialState.Protagonist_Groups || initialState.Protagonist_Groups.length === 0) && Array.isArray(template.protagonistGroups) && template.protagonistGroups.length > 0) {
      initialState.Protagonist_Groups = template.protagonistGroups;
    }
    const effectiveTemplateModules = getEffectiveTemplateModules(template);
    if ((!initialState.World_Modules || initialState.World_Modules.length === 0) && effectiveTemplateModules.length > 0) {
      initialState.World_Modules = structuredClone(effectiveTemplateModules);
    } else if (effectiveTemplateModules.length > 0) {
      const existingIds = new Set((initialState.World_Modules || []).map((m) => m.id));
      const extras = effectiveTemplateModules.filter((m) => !existingIds.has(m.id));
      if (extras.length > 0) {
        initialState.World_Modules = [...(initialState.World_Modules || []), ...structuredClone(extras)];
      }
    }

    if (resolvedMode === 'event') {
      initialState.World_Lore = initialState.World_Lore || template.worldLore || '';
      initialState.World_Events =
        Array.isArray(initialState.World_Events) && initialState.World_Events.length > 0
          ? initialState.World_Events
          : (Array.isArray(template.worldEvents) ? template.worldEvents : []);
      initialState.Completed_Events = [];
      initialState.Abolished_Events = [];
      initialState.Plot_Transition_200 = '';
      initialState.Plot_Outline = '';
    } else {
      initialState.Plot_Transition_200 = initialState.Plot_Transition_Detail || '';
      initialState.Plot_Outline = initialState.Plot_Outline || template.plotOutline || '';
    }

    const hydratedStartState = ensureProtagonist(initialState);
    initialState.World_Zones = hydratedStartState.World_Zones;
    initialState.World_Locations = hydratedStartState.World_Locations;
    initialState.Current_Location_Id = hydratedStartState.Current_Location_Id;
    initialState.Current_Coords = hydratedStartState.Current_Coords;
    if (resolvedMode === 'event') {
      initialState.World_Events = hydratedStartState.World_Events;
    }

    initialState.Settings = {
      ...(initialState.Settings || {}),
      NarrativeMode: resolvedMode,
      EventImmersive: resolvedImmersive,
      PlotMode: resolvedMode === 'event' ? false : !!initialState.Settings?.PlotMode,
    };

    if (initialState.Protagonist) {
      initialState.Protagonist = {
        ...initialState.Protagonist,
        Character_Origin: 'initial',
        Initial_Age: initialState.Protagonist.Initial_Age ?? initialState.Protagonist.Age,
      };
    }

    if (Array.isArray(initialState.Characters)) {
      initialState.Characters = initialState.Characters.map((c) => {
        const clampedAff = Math.min(20, Math.max(0, Math.round((Number(c.Affection) || 0) * 10) / 10));
        const clampedCorr = Math.min(20, Math.max(0, Math.round((Number(c.Corruption) || 0) * 10) / 10));
        return {
          ...c,
          Character_Origin: 'initial' as const,
          Initial_Age: typeof c.Initial_Age === 'number' && Number.isFinite(c.Initial_Age)
            ? Math.round(c.Initial_Age)
            : (typeof c.Age === 'number' && Number.isFinite(c.Age) ? Math.round(c.Age) : undefined),
          Affection: clampedAff,
          Initial_Affection: clampedAff,
          Corruption: clampedCorr,
          Initial_Corruption: clampedCorr,
        };
      });
    }
    
    // Sync settings from template
    if (initialState.Settings) {
      setHeartbeatMode(!!initialState.Settings.HeartbeatMode);
      setLongTextMode(!!initialState.Settings.LongTextMode);
      setUncensoredMode(!!initialState.Settings.UncensoredMode);
      setPlotMode(resolvedMode === 'event' ? false : !!initialState.Settings.PlotMode);
      setRealityMode(!!initialState.Settings.RealityMode);
      setPlotSpeed(initialState.Settings.PlotSpeed || 3);
      setWritingStyle(initialState.Settings.WritingStyle || '自然写实');
      setCustomWritingStyle(initialState.Settings.CustomWritingStyle || '');
    }

    // Start game immediately with template's pre-stored initial state, narrative and options
    setGameState(initialState);
    setNarrative(template.initialNarrative);
    setOptions(template.initialOptions);
    setHistory([{ 
      id: `h-init-${Date.now()}`,
      narrative: template.initialNarrative,
      gameState: initialState,
      options: template.initialOptions,
      timestamp: Date.now()
    }]);
    
    setIsSetup(false);
    soundManager.playSuccess();

    // Save to slot immediately if one was selected
    if (selectedSlotId !== null) {
      saveGame(selectedSlotId, template.name, template.description, initialState, [{ 
        id: `h-init-${Date.now()}`,
        narrative: template.initialNarrative,
        gameState: initialState,
        options: template.initialOptions,
        timestamp: Date.now()
      }], template.initialOptions);
    }
  };

  const handleDeleteTemplate = async (e: React.MouseEvent, templateId: string) => {
    e.stopPropagation();
    soundManager.playClick();
    const customTemplates = templates.filter(t => t.isCustom && t.id !== templateId);
    setTemplates([...PREDEFINED_TEMPLATES, ...customTemplates]);
    await dbService.setItem(STORES.TEMPLATES, 'galgame_templates', customTemplates);
  };
  const getErrorMessage = (err: any) => {
    if (!err) return "发生未知错误";
    
    const errMessage = err.message || (typeof err === 'string' ? err : JSON.stringify(err));
    const errStr = String(errMessage);
    
    const isQuotaError = 
      errStr.includes('429') || 
      err?.status === 429 || 
      err?.code === 429 || 
      errStr.includes('RESOURCE_EXHAUSTED') ||
      errStr.includes('Quota exceeded');
    
    const isRpcError = 
      errStr.includes('500') || 
      errStr.includes('Rpc failed') || 
      err?.status === 500;

    const isPermissionError = 
      errStr.includes('403') || 
      err?.status === 403 || 
      err?.code === 403 || 
      errStr.includes('PERMISSION_DENIED') ||
      errStr.includes('The caller does not have permission') ||
      errStr.includes('Requested entity was not found');

    const isServiceOverloaded =
      errStr.includes('503') ||
      err?.status === 503 ||
      err?.code === 503 ||
      errStr.includes('UNAVAILABLE') ||
      errStr.includes('high demand') ||
      errStr.includes('overloaded');

    if (isPermissionError) {
      return 'API 权限不足 (403 Permission Denied)：请检查服务端 API 密钥配置或模型权限。';
    }

    if (
      errStr.includes('免费层') ||
      errStr.includes('矢量CG') ||
      errStr.includes('矢量立绘') ||
      errStr.includes('安全策略过滤')
    ) {
      return errStr;
    }

    if (isQuotaError) return 'API 配额或调用频率已达上限（429 RESOURCE_EXHAUSTED）。请等待约 1 分钟后重试，或在「引擎 API 设置」的配额估算系统查看恢复时间与切换高额度模型。';
    if (isServiceOverloaded) return '所选模型当前上游服务器临时拥堵（503 UNAVAILABLE，并非 API 额度用尽）。系统已支持自动降级切换，请直接重试或在「引擎 API 设置」中切换为 Gemini 3.1 Flash Lite。';
    if (isRpcError) return '服务器响应异常 (RPC Error)。这通常是暂时的，请稍后重试。';
    
    return err?.message || errStr || '发生未知错误，请重试。';
  };

  const stopGeneration = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
      setIsLoading(false);
      setIsIllustrating(false);
      soundManager.playClick();
    }
  };

  const handleCreateTemplate = async () => {
    if (isLoading) return;
    if (generationMode === 'custom' && !customPrompt.trim()) return;
    if (generationMode === 'novel' && (!novelName.trim() || !novelChapter.trim())) return;
    
    // Abort previous request if any
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    
    abortControllerRef.current = new AbortController();
    soundManager.playTransition();
    setIsLoading(true);
    setGenerationProgress({ stage: '初始化生成引擎...', percent: 0 });
    setError(null);
    
    try {
      const newTemplate = await generateTemplateStepByStep(
        customPrompt,
        (stage, progress) => {
          setGenerationProgress({ stage, percent: progress });
        },
        apiConfig,
        abortControllerRef.current.signal,
        generationMode === 'novel' ? { name: novelName, chapter: novelChapter } : undefined,
        presetPlot,
        realityMode,
        templateNarrativeMode,
        templateEventImmersive,
        templateMapPrompt,
        templateNarrativeMode === 'event' ? templateTargetEvents : undefined,
        templatePowerSystemName.trim() || undefined
      );
      
      if (!newTemplate || !newTemplate.initialState) {
        throw new Error("生成的模板数据不完整或格式错误，请重试。");
      }

      const resolvedMode: NarrativeEngineMode =
        newTemplate.narrativeMode === 'event' || templateNarrativeMode === 'event' ? 'event' : 'linear';
      const resolvedImmersive = resolvedMode === 'event'
        ? Boolean(newTemplate.eventImmersive ?? templateEventImmersive)
        : false;
      
      // Automatically save to template library (preserving selected writing style & narrative engine)
      const templateToSave: GameTemplate = {
        ...newTemplate,
        narrativeMode: resolvedMode,
        eventImmersive: resolvedImmersive,
        isCustom: true,
        initialState: {
          ...newTemplate.initialState,
          Narrative_Mode: resolvedMode,
          Event_Immersive: resolvedImmersive,
          World_Lore: newTemplate.initialState.World_Lore || newTemplate.worldLore || '',
          World_Events: newTemplate.initialState.World_Events || newTemplate.worldEvents || [],
          Completed_Events: [],
          Abolished_Events: [],
          Settings: {
            ...(newTemplate.initialState.Settings || {}),
            NarrativeMode: resolvedMode,
            EventImmersive: resolvedImmersive,
            PlotMode: resolvedMode === 'event' ? false : !!newTemplate.initialState.Settings?.PlotMode,
            WritingStyle: writingStyle,
            CustomWritingStyle: customWritingStyle,
          },
        },
      };
      const customTemplates = templates.filter(t => t.isCustom);
      const updatedCustom = [...customTemplates, templateToSave].slice(0, MAX_TEMPLATES - PREDEFINED_TEMPLATES.length);
      setTemplates([...PREDEFINED_TEMPLATES, ...updatedCustom]);
      await dbService.setItem(STORES.TEMPLATES, 'galgame_templates', updatedCustom);

      // Transition cleanly into the Template Modification System for player review, confirmation, and saving
      setTempTemplate(templateToSave);
      setShowTemplateEditor(true);
      
      setError(null); // Clear any previous errors on success
    } catch (err: any) {
      if (err.message === 'Aborted') {
        console.log('Template generation aborted by user');
        return;
      }
      console.error(err);
      setError(getErrorMessage(err));
    } finally {
      setIsLoading(false);
      setGenerationProgress({ stage: '', percent: 0 });
      abortControllerRef.current = null;
    }
  };

  const handleEditTemplate = (template: GameTemplate) => {
    soundManager.playClick();
    setTempTemplate(template);
    setShowTemplateEditor(true);
  };

  const handleSaveTemplate = async (updatedTemplate: GameTemplate, startNow: boolean) => {
    soundManager.playSuccess();
    
    // If it's a predefined template, we need to clone it as a custom one
    const isPredefined = PREDEFINED_TEMPLATES.some(t => t.id === updatedTemplate.id);
    let templateToSave = { ...updatedTemplate };
    
    if (isPredefined && !updatedTemplate.isCustom) {
      templateToSave.id = `custom_${updatedTemplate.id}_${Date.now()}`;
      templateToSave.isCustom = true;
    }

    // Save template to custom list
    const customTemplates = templates.filter(t => t.isCustom);
    const existingIndex = customTemplates.findIndex(t => t.id === templateToSave.id);
    
    let updatedCustom;
    if (existingIndex !== -1) {
      // Update existing
      updatedCustom = [...customTemplates];
      updatedCustom[existingIndex] = templateToSave;
    } else {
      // Add new
      updatedCustom = [...customTemplates, templateToSave].slice(0, MAX_TEMPLATES - PREDEFINED_TEMPLATES.length);
    }
    
    setTemplates([...PREDEFINED_TEMPLATES, ...updatedCustom]);
    await dbService.setItem(STORES.TEMPLATES, 'galgame_templates', updatedCustom);
    
    // If startNow is true, start the game
    if (startNow) {
      await handleStartWithTemplate(templateToSave);
    } else {
      setSetupStep('select_template');
    }
    
    setShowTemplateEditor(false);
    setTempTemplate(null);
  };

  const handleCancelGeneration = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    setIsLoading(false);
    setSetupStep('select_template');
    soundManager.playClick();
  };

  const handleIllustrate = async () => {
    if (!gameState || isIllustrating) return;
    soundManager.playTransition();
    setIsIllustrating(true);
    abortControllerRef.current = new AbortController();
    try {
      const imageUrl = await generateGameImage(
        narrative, 
        gameState.Characters,
        illustrationStyle,
        uncensoredMode,
        apiConfig.illustrationModel,
        abortControllerRef.current.signal
      );
      
      const newItem: GalleryItem = {
        url: imageUrl,
        prompt: illustrationStyle || "Default Illustration Style",
        type: 'illustration',
        timestamp: Date.now()
      };

      setGameState(prev => {
        if (!prev) return null;
        return {
          ...prev,
          GalleryItems: [...(prev.GalleryItems || []), newItem]
        };
      });
      soundManager.playSuccess();
      setShowGallery(true);
    } catch (err: any) {
      console.error(err);
      setError(getErrorMessage(err));
    } finally {
      setIsIllustrating(false);
    }
  };

  const handlePortrait = async (character: Character) => {
    if (!gameState || isIllustrating) return;
    soundManager.playTransition();
    setIsIllustrating(true);
    abortControllerRef.current = new AbortController();
    try {
      const imageUrl = await generateCharacterPortrait(
        character,
        illustrationStyle,
        uncensoredMode,
        apiConfig.portraitModel,
        abortControllerRef.current.signal
      );
      
      const newItem: GalleryItem = {
        url: imageUrl,
        prompt: illustrationStyle || "Default Portrait Style",
        type: 'portrait',
        characterName: character.Name,
        timestamp: Date.now()
      };

      setGameState(prev => {
        if (!prev) return null;
        return {
          ...prev,
          GalleryItems: [...(prev.GalleryItems || []), newItem]
        };
      });
      soundManager.playSuccess();
      setShowGallery(true);
    } catch (err: any) {
      console.error(err);
      setError(getErrorMessage(err));
    } finally {
      setIsIllustrating(false);
    }
  };

  const executeChoiceTurn = async (
    choice: { id: string; text: string } | string,
    criticalResult?: CriticalCheckResult
  ) => {
    if (isLoading) return;
    soundManager.playClick();
    setIsLoading(true);
    setError(null);
    abortControllerRef.current = new AbortController();
    
    const choiceText = typeof choice === 'string' ? choice : choice.text;
    const choiceId = typeof choice === 'string' ? 'Custom' : choice.id;
    const critDirective = criticalResult ? formatCriticalCheckDirective(criticalResult) : '';
    const displayChoiceText = criticalResult
      ? `${choiceText} 【${criticalResult.config.attributeLabel}临界判别：${criticalResult.tierLabel}】`
      : choiceText;

    try {
      const prevEndTimeAnchor = `第${gameState?.Day || 1}天 ${formatDisplayCalendar(gameState)} ${formatDisplayClock(gameState)}`;
      const prevEndLocAnchor = gameState?.Location || '当前场景';

      // 3-Tier Hierarchical Memory: Tier 1 (last 5 turns verbatim + latest scene anchor + short interactions)
      // Tier 2 (Completed_Events causal chain) and Tier 3 (World_Fact_Locks + Character Core Anchors/Agendas) are injected server-side at highest priority.
      const combinedContext = buildWorkingMemoryTier1Block({
        history,
        currentState: gameState,
        recentInteractions,
        prevEndTimeAnchor,
        prevEndLocAnchor,
      });

      const effectivePlotMode = gameState?.Narrative_Mode === 'event' ? false : plotMode;
      const effectiveGameState: GameState = {
        ...gameState!,
        Settings: {
          ...(gameState?.Settings || {}),
          HeartbeatMode: heartbeatMode,
          LongTextMode: longTextMode,
          UncensoredMode: uncensoredMode,
          PlotMode: effectivePlotMode,
          RealityMode: realityMode,
          PlotSpeed: plotSpeed,
          WritingStyle: writingStyle,
          CustomWritingStyle: customWritingStyle,
          NarrativeMode: gameState?.Narrative_Mode || 'linear',
          EventImmersive: !!gameState?.Event_Immersive,
        },
      };

      let response = await generateGameStep(
        `Choice: [${choiceId}] ${choiceText}${critDirective}`,
        effectiveGameState,
        combinedContext,
        heartbeatMode,
        longTextMode,
        uncensoredMode,
        effectivePlotMode,
        apiConfig.mainDialogueModel,
        abortControllerRef.current.signal,
        { writingStyle, customWritingStyle }
      );

      // Clear recent interactions after a main dialogue step
      setRecentInteractions([]);
      
      // Update bios every 8 turns
      const currentTurn = history.length + 1;
      if (currentTurn % 8 === 0) {
        try {
          const mergedStateForBio = mergePartialState(gameState!, response.saveData);
          const cleanHistoryForBio = [...history.slice(-9), {
            narrative: response.narrative,
            choice: displayChoiceText,
          }].map((h: any) => ({
            choice: h?.choice,
            narrative: h?.narrative,
          }));
          const updatedPartial = await updateBiographies(
            mergedStateForBio,
            cleanHistoryForBio,
            apiConfig.mainDialogueModel
          );
          response.saveData = mergePartialState(response.saveData as GameState, updatedPartial as any);
        } catch (bioErr) {
          console.error("Bio update failed", bioErr);
        }
      }

      updateGame(response, displayChoiceText);
      setCustomInput('');
      soundManager.playSuccess();
    } catch (err: any) {
      console.error(err);
      setError(getErrorMessage(err));
    } finally {
      setIsLoading(false);
    }
  };

  const handleChoice = async (choice: { id: string; text: string } | string) => {
    if (isLoading) return;
    const choiceText = typeof choice === 'string' ? choice : choice.text;
    const critConfig = detectCriticalCheckContext(gameState, choiceText, lastMiniGameIdRef.current);
    if (critConfig) {
      soundManager.playClick();
      lastMiniGameIdRef.current = critConfig.miniGameId;
      setPendingCriticalCheck({ choice, config: critConfig });
      return;
    }
    await executeChoiceTurn(choice);
  };

  const openCriticalCheckPractice = () => {
    if (!gameState) return;
    soundManager.playClick();
    const flavor = inferWorldFlavor(gameState);
    const defaultAttr = 'intelligence' as const;
    const picked = pickRandomMiniGame(defaultAttr, lastMiniGameIdRef.current);
    lastMiniGameIdRef.current = picked;
    const pStat = Number(gameState.Protagonist?.Intelligence ?? gameState.Player_Stats?.Intelligence ?? 78);
    const target = pStat + 2;
    setPracticeCriticalConfig({
      id: `practice_${Date.now()}`,
      attribute: defaultAttr,
      attributeLabel: ATTRIBUTE_LABELS[defaultAttr],
      playerStat: pStat,
      targetThreshold: target,
      targetName: '临界演练目标',
      contextTitle: `${ATTRIBUTE_LABELS[defaultAttr]}临界判定演练`,
      actionSummary: '自由体验十款临界小游戏与五档概率演算',
      miniGameId: picked,
      difficulty: 'hard',
      worldFlavor: flavor,
      baseProbabilities: calculateCriticalProbabilities(pStat, target, null),
    });
  };

  const discardItem = (item: string | InventoryItem) => {
    if (!gameState) return;
    soundManager.playClick();
    setGameState(prev => {
      if (!prev) return null;
      const newInventory: Array<string | InventoryItem> = [];
      let handled = false;
      for (const cur of prev.Inventory || []) {
        if (!handled && areSameInventoryItem(cur, item)) {
          handled = true;
          const qty = getInventoryItemQuantity(cur);
          if (qty > 1 && typeof cur !== 'string') {
            newInventory.push({ ...cur, Quantity: qty - 1 });
          }
          // If qty <= 1, drop the slot completely
        } else {
          newInventory.push(cur);
        }
      }
      const stillOwned = newInventory.find((cur) => areSameInventoryItem(cur, item));
      const newRecent = stillOwned
        ? (prev.Recent_Items || []).map((ri) => (areSameInventoryItem(ri, item) ? stillOwned : ri))
        : (prev.Recent_Items || []).filter((ri) => !areSameInventoryItem(ri, item));
      return {
        ...prev,
        Inventory: newInventory,
        Recent_Items: newRecent,
        Protagonist: prev.Protagonist ? { ...prev.Protagonist, Inventory: newInventory.map(formatInventoryItemLabel) } : undefined
      };
    });
  };

  const processRecurringExpenses = (state: GameState): GameState => {
    if (!state.Recurring_Expenses) return state;
    let newMoney = state.Money;
    const newExpenses = state.Recurring_Expenses.map(exp => {
      const lastPaid = exp.Last_Paid_Day || 0;
      if (state.Day - lastPaid >= exp.Frequency) {
        newMoney -= exp.Amount;
        return { ...exp, Last_Paid_Day: state.Day };
      }
      return exp;
    });
    return { ...state, Money: newMoney, Recurring_Expenses: newExpenses };
  };

  const exportSaves = () => {
    soundManager.playClick();
    const dataStr = JSON.stringify(saveSlots);
    const dataUri = 'data:application/json;charset=utf-8,'+ encodeURIComponent(dataStr);
    const exportFileDefaultName = `galgame_saves_${new Date().toISOString().slice(0,10)}.json`;
    const linkElement = document.createElement('a');
    linkElement.setAttribute('href', dataUri);
    linkElement.setAttribute('download', exportFileDefaultName);
    linkElement.click();
  };

  const importSaves = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    soundManager.playClick();
    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const importedSaves = JSON.parse(event.target?.result as string);
        if (Array.isArray(importedSaves)) {
          const repairedImport = importedSaves.map((slot: SaveSlot) => {
            if (slot?.gameState) {
              const rep = restoreInitialCharactersAndOrigins(slot.gameState, slot.history, templates, false);
              if (rep.changed) return { ...slot, gameState: rep.state };
            }
            return slot;
          });
          setSaveSlots(repairedImport);
          dbService.setItem(STORES.SAVES, 'galgame_saves', repairedImport).catch(() => {});
          soundManager.playSuccess();
        }
      } catch (err) {
        console.error("Failed to import saves", err);
        setError("导入存档失败，请确保文件格式正确。");
      }
    };
    reader.readAsText(file);
  };

  const mergePartialState = (prev: GameState, updated: Partial<GameState>): GameState => {
    const newState = { ...prev, ...updated };

    // Merge Settings cleanly without dropping local preferences or locked engine flags
    if (prev.Settings || updated.Settings) {
      newState.Settings = {
        ...(prev.Settings || {}),
        ...(updated.Settings || {}),
      };
    }

    // Lock Narrative_Mode & Event_Immersive permanently during active gameplay
    const lockedNarrativeMode: NarrativeEngineMode =
      prev.Narrative_Mode === 'event' || newState.Narrative_Mode === 'event' ? 'event' : 'linear';
    const lockedEventImmersive = Boolean(prev.Event_Immersive ?? updated.Event_Immersive ?? false);
    newState.Narrative_Mode = lockedNarrativeMode;
    newState.Event_Immersive = lockedEventImmersive;
    if (newState.Settings) {
      newState.Settings.NarrativeMode = lockedNarrativeMode;
      newState.Settings.EventImmersive = lockedEventImmersive;
      if (lockedNarrativeMode === 'event') {
        newState.Settings.PlotMode = false;
      }
    }

    // Defensive 24-hour minute/hour -> Day rollover + calendar sync
    const hasHourUpdate = updated.Hour !== undefined || updated.Minute !== undefined;
    if (hasHourUpdate) {
      const rawMinute = Number(updated.Minute ?? prev.Minute ?? 0);
      const rawHour = Number(updated.Hour ?? prev.Hour ?? 8);
      const safeRawMin = Number.isFinite(rawMinute) ? Math.floor(rawMinute) : 0;
      const safeRawHour = Number.isFinite(rawHour) ? Math.floor(rawHour) : 8;
      const extraHours = Math.floor(safeRawMin / 60);
      const normalizedMinute = ((safeRawMin % 60) + 60) % 60;
      const totalHours = safeRawHour + extraHours;
      const extraDays = Math.floor(totalHours / 24);
      const normalizedHour = ((totalHours % 24) + 24) % 24;
      const baseDay = Math.max(1, Math.floor(Number(updated.Day ?? prev.Day ?? 1)));

      newState.Minute = normalizedMinute;
      newState.Hour = normalizedHour;
      newState.Day = baseDay + Math.max(0, extraDays);

      if (extraDays > 0 || extraHours !== 0 || !updated.Time) {
        const period =
          normalizedHour < 5 ? '凌晨' :
          normalizedHour < 8 ? '清晨' :
          normalizedHour < 12 ? '上午' :
          normalizedHour < 14 ? '中午' :
          normalizedHour < 18 ? '下午' :
          normalizedHour < 20 ? '傍晚' : '夜晚';
        newState.Time = `${period} ${String(normalizedHour).padStart(2, '0')}:${String(normalizedMinute).padStart(2, '0')}`;
      }
    } else {
      newState.Day = updated.Day ?? prev.Day ?? 1;
    }

    // Ensure calendar fields stay synced with Day when Day advances without server-provided calendar fields
    if (!updated.CalendarLabel) {
      const dayShift = (newState.Day || 1) - (prev.Day || 1);
      const baseY = prev.Year ?? 2025;
      const baseM = prev.Month ?? 9;
      const baseD = prev.DayOfMonth ?? 1;
      const cal = computeClientCalendar(baseY, baseM, baseD, prev.Year ? dayShift : (newState.Day || 1) - 1);
      newState.Year = cal.Year;
      newState.Month = cal.Month;
      newState.DayOfMonth = cal.DayOfMonth;
      newState.Weekday = cal.Weekday;
      newState.CalendarLabel = cal.CalendarLabel;
      if (!updated.Calendar_Event) newState.Calendar_Event = cal.Calendar_Event;
    }

    if (!newState.Weather) {
      newState.Weather = prev.Weather || '晴朗';
    }

    // Never erase Main_Plot, Plot_Outline, or Event Engine collections on partial state updates
    if ((!updated.Main_Plot || updated.Main_Plot.length === 0) && prev.Main_Plot && prev.Main_Plot.length > 0) {
      newState.Main_Plot = prev.Main_Plot;
    }
    if (!updated.Plot_Outline && prev.Plot_Outline) {
      newState.Plot_Outline = prev.Plot_Outline;
    }
    if (!updated.World_Lore && prev.World_Lore) {
      newState.World_Lore = prev.World_Lore;
    }
    if (!updated.World_Setting_Profile && prev.World_Setting_Profile) {
      newState.World_Setting_Profile = prev.World_Setting_Profile;
    }
    if ((!updated.World_Festivals || updated.World_Festivals.length === 0) && prev.World_Festivals?.length) {
      newState.World_Festivals = prev.World_Festivals;
    }
    if (updated.Weekly_Schedule === undefined && prev.Weekly_Schedule !== undefined) {
      newState.Weekly_Schedule = prev.Weekly_Schedule;
    }
    if (updated.Weekly_Schedule_Initialized === undefined && prev.Weekly_Schedule_Initialized !== undefined) {
      newState.Weekly_Schedule_Initialized = prev.Weekly_Schedule_Initialized;
    }
    if (!updated.Chat_Threads && prev.Chat_Threads) {
      newState.Chat_Threads = prev.Chat_Threads;
    }
    if (!updated.Unread_Messages && prev.Unread_Messages) {
      newState.Unread_Messages = prev.Unread_Messages;
    }
    if (!updated.Proactive_Notifications && prev.Proactive_Notifications) {
      newState.Proactive_Notifications = prev.Proactive_Notifications;
    }
    if (updated.Protagonist_Groups === undefined && prev.Protagonist_Groups !== undefined) {
      newState.Protagonist_Groups = prev.Protagonist_Groups;
    }
    if (updated.World_Modules === undefined && prev.World_Modules !== undefined) {
      newState.World_Modules = prev.World_Modules;
    }
    if (lockedNarrativeMode === 'event' || Array.isArray(updated.World_Events) || Array.isArray(updated.Abolished_Events)) {
      const mergedCompleted = Array.isArray(updated.Completed_Events)
        ? mergeWorldEventLists(prev.Completed_Events, updated.Completed_Events)
        : (prev.Completed_Events || []);
      const mergedAbolished = Array.isArray(updated.Abolished_Events)
        ? mergeWorldEventLists(prev.Abolished_Events, updated.Abolished_Events)
        : (prev.Abolished_Events || []);
      const settledIds = new Set<string>();
      for (const e of [...mergedCompleted, ...mergedAbolished]) {
        if (e?.id) settledIds.add(e.id);
      }
      const prevActive = Array.isArray(prev.World_Events) ? prev.World_Events : [];
      const activeMap = new Map<string, WorldEventNode>();
      if (Array.isArray(updated.World_Events)) {
        const newlySettledDelta =
          Math.max(0, mergedCompleted.length - (prev.Completed_Events?.length || 0)) +
          Math.max(0, mergedAbolished.length - (prev.Abolished_Events?.length || 0));
        // Guard: if a partial/corrupted update returns far fewer events than prev without settling them,
        // merge by ID over prevActive so a 120-event graph can NEVER be wiped down to 3 events!
        const looksLikeTruncatedPartial =
          prevActive.length >= 12 &&
          updated.World_Events.length < Math.max(6, prevActive.length - newlySettledDelta - 8);
        if (looksLikeTruncatedPartial) {
          for (const ev of prevActive) {
            if (!ev || !ev.id || settledIds.has(ev.id)) continue;
            activeMap.set(ev.id, ev);
          }
        }
        for (const ev of updated.World_Events) {
          if (!ev || !ev.id || settledIds.has(ev.id)) continue;
          activeMap.set(ev.id, ev);
        }
      } else {
        for (const ev of prevActive) {
          if (!ev || !ev.id || settledIds.has(ev.id)) continue;
          activeMap.set(ev.id, ev);
        }
      }
      newState.Completed_Events = mergedCompleted;
      newState.Abolished_Events = mergedAbolished;
      newState.World_Events = Array.from(activeMap.values());
    }

    // Merge 3D World_Zones & World_Locations cleanly without losing discovered venues or creating duplicates
    const knownCharsMerge = getClientKnownChars(newState);
    const worldLoreMerge = newState.World_Lore || newState.Plot_Outline || newState.Template_Name || '';
    let mergedZones = mergeWorldZones(prev.World_Zones, updated.World_Zones);
    let mergedLocations = mergeWorldLocations(prev.World_Locations, updated.World_Locations);
    if (updated.Location && mergedLocations.length > 0 && !updated.Current_Location_Id) {
      const locSync = resolveOrCreateLocation({
        name: updated.Location,
        zones: mergedZones,
        locations: mergedLocations,
        currentCoords: prev.Current_Coords || { x: 0, y: 0, z: 0 },
        currentLocationName: prev.Location,
        protagonistName: newState.Protagonist?.Name || prev.Protagonist?.Name,
        knownCharacters: knownCharsMerge,
        worldLore: worldLoreMerge,
        preferProximity: true,
      });
      mergedZones = locSync.zones;
      mergedLocations = locSync.locations;
      if (locSync.isTransient) {
        newState.Location = updated.Location;
        newState.Current_Location_Id = prev.Current_Location_Id;
        newState.Current_Coords = updated.Current_Coords || locSync.location.coords;
      } else {
        newState.Location = locSync.location.name;
        newState.Current_Location_Id = locSync.location.id;
        newState.Current_Coords = updated.Current_Coords || locSync.location.coords;
      }
    } else {
      newState.Current_Location_Id = updated.Current_Location_Id || prev.Current_Location_Id;
      newState.Current_Coords = updated.Current_Coords || prev.Current_Coords;
    }
    if (mergedLocations.length > 0) {
      const mergedCons = consolidateWorldLocations({
        zones: mergedZones,
        locations: mergedLocations,
        events: newState.World_Events,
        currentLocationName: newState.Location,
        currentLocationId: newState.Current_Location_Id,
        currentCoords: newState.Current_Coords,
        protagonistName: newState.Protagonist?.Name || prev.Protagonist?.Name,
        knownCharacters: knownCharsMerge,
        worldLore: worldLoreMerge,
      });
      mergedZones = mergedCons.zones;
      mergedLocations = mergedCons.locations;
      if (Array.isArray(newState.World_Events)) {
        newState.World_Events = mergedCons.events;
      }
      if (mergedCons.currentLocationName && !isTransientTransitLocation(mergedCons.currentLocationName)) {
        newState.Location = mergedCons.currentLocationName;
      }
      if (mergedCons.currentLocationId) newState.Current_Location_Id = mergedCons.currentLocationId;
      if (mergedCons.currentCoords) newState.Current_Coords = mergedCons.currentCoords;
    }
    if (mergedZones.length > 0) newState.World_Zones = mergedZones;
    if (mergedLocations.length > 0) newState.World_Locations = mergedLocations;

    // Merge Inventory with canonical anti-duplication & stacking support
    const removedInvNames = Array.isArray((updated as any).Removed_Inventory)
      ? (updated as any).Removed_Inventory.map((x: any) => String(x || '').trim()).filter(Boolean)
      : [];
    const isAuthoritativeMainTurn = Array.isArray(updated.Inventory) && Array.isArray(updated.World_Fact_Locks);
    if (isAuthoritativeMainTurn) {
      newState.Inventory = consolidateInventory(updated.Inventory || [], { mode: 'canonical' });
    } else if (updated.Inventory || removedInvNames.length > 0) {
      newState.Inventory = dedupeClientInventory(prev.Inventory || [], updated.Inventory || [], removedInvNames);
    }
    delete (newState as any).Removed_Inventory;

    if ((!updated.Price_Table || updated.Price_Table.length === 0) && prev.Price_Table && prev.Price_Table.length > 0) {
      newState.Price_Table = prev.Price_Table;
    }

    // Merge Chronicles additively (supports { day, time, location, summary }, legacy { Day, Time, Content }, and strings)
    if (updated.Chronicles) {
      const oldChron = prev.Chronicles || [];
      const newChron = updated.Chronicles || [];
      newState.Chronicles = mergeChronicleEntries(oldChron, newChron, 200);
    }

    // Merge Memory_Ledger additively (anti-retcon persistent facts)
    if (updated.Memory_Ledger) {
      newState.Memory_Ledger = dedupeUniqueStringArr(prev.Memory_Ledger, updated.Memory_Ledger, 120);
    } else if (prev.Memory_Ledger) {
      newState.Memory_Ledger = prev.Memory_Ledger;
    }

    // Merge World_Fact_Locks monotonically (never lose or downgrade locked facts)
    if (Array.isArray(updated.World_Fact_Locks) || Array.isArray(prev.World_Fact_Locks)) {
      newState.World_Fact_Locks = mergeWorldFactLocks(
        prev.World_Fact_Locks,
        updated.World_Fact_Locks,
        newState.Day || prev.Day || 1
      );
    }

    // Merge Dead_Log additively
    if (updated.Dead_Log) {
      const existingDeadLog = Array.isArray(prev.Dead_Log) ? prev.Dead_Log : [];
      const incomingDeadLog = Array.isArray(updated.Dead_Log) ? updated.Dead_Log : [];
      const mergedDeadLog = [...existingDeadLog];
      for (const item of incomingDeadLog) {
        if (!item?.Name) continue;
        const itemKey = normEntityKeyClient(item.Name);
        if (!mergedDeadLog.some(d => normEntityKeyClient(d.Name) === itemKey && d.Day === item.Day)) {
          mergedDeadLog.push(item);
        }
      }
      newState.Dead_Log = mergedDeadLog;
    } else if (prev.Dead_Log) {
      newState.Dead_Log = prev.Dead_Log;
    }

    // Merge Plot_Flags
    if (updated.Plot_Flags) {
      const mergedFlags: Record<string, any> = { ...(prev.Plot_Flags || {}), ...updated.Plot_Flags };
      if (
        updated.Plot_Flags.Last_Sleep_Total_Min !== undefined &&
        Number(updated.Plot_Flags.Last_Sleep_Total_Min) !== Number(prev.Plot_Flags?.Last_Sleep_Total_Min)
      ) {
        delete mergedFlags.Stamina_Fatigued;
        delete mergedFlags.Last_Fatigue_Warn_Min;
      }
      if (mergedFlags.Stamina_Fatigued === false) {
        delete mergedFlags.Stamina_Fatigued;
      }
      newState.Plot_Flags = mergedFlags;
    }

    // Merge SecondaryCharacters (Name+Alias resolution + Dead Lock)
    if (updated.SecondaryCharacters && Array.isArray(updated.SecondaryCharacters)) {
      const oldSec = prev.SecondaryCharacters || [];
      const newSec = updated.SecondaryCharacters;
      const mergedSec: SecondaryCharacter[] = [...oldSec];

      newSec.forEach(ns => {
        if (!ns || !ns.Name) return;
        const index = mergedSec.findIndex(os => matchesClientEntity(os, ns));
        if (index !== -1) {
          const prevItem = mergedSec[index];
          const wasDead = isCharDead(prevItem);
          const explicitRevival = ns.IsDead === false && Boolean(ns.Status) && !isCharDead({ Status: ns.Status, IsDead: ns.IsDead });
          const mergedItem: SecondaryCharacter = {
            ...prevItem,
            ...ns,
            Aliases: dedupeUniqueStringArr(prevItem.Aliases, ns.Aliases, 12),
            Identity: ns.Identity || prevItem.Identity,
          };
          if (wasDead && !explicitRevival) {
            mergedItem.Status = 'Dead';
            mergedItem.IsDead = true;
            mergedItem.Death_Reason = prevItem.Death_Reason || ns.Death_Reason || '已在剧情中死亡';
            mergedItem.Dead_At_Day = prevItem.Dead_At_Day || ns.Dead_At_Day || prev.Day || 1;
            mergedItem.Current_Status = prevItem.Current_Status || `已死亡（${mergedItem.Death_Reason}）`;
          } else if (isCharDead(mergedItem)) {
            mergedItem.Status = 'Dead';
            mergedItem.IsDead = true;
            mergedItem.Dead_At_Day = mergedItem.Dead_At_Day || prev.Day || 1;
          }
          mergedSec[index] = mergedItem;
        } else {
          const isNewDead = isCharDead(ns);
          mergedSec.push({
            ...ns,
            Status: isNewDead ? 'Dead' : (ns.Status || 'Offline'),
            IsDead: isNewDead ? true : ns.IsDead,
          });
        }
      });
      newState.SecondaryCharacters = mergedSec;
    } else if (updated.SecondaryCharacters === undefined) {
      newState.SecondaryCharacters = prev.SecondaryCharacters;
    }

    const activeProtForFilter = updated.Protagonist
      ? { ...(prev.Protagonist || {}), ...updated.Protagonist }
      : prev.Protagonist;

    // Merge Characters (Name+Alias resolution + Dead Lock + Strict Protagonist Exclusion)
    if (updated.Characters && Array.isArray(updated.Characters)) {
      const oldChars = (prev.Characters || []).filter(c => c && c.Name && !isProtagonistEntity(c, activeProtForFilter));
      const newChars = updated.Characters.filter(nc => nc && nc.Name && !isProtagonistEntity(nc, activeProtForFilter));
      const mergedChars = [...oldChars];

      newChars.forEach(nc => {
        if (!nc || !nc.Name) return;
        const index = mergedChars.findIndex(oc => matchesClientEntity(oc, nc));
        if (index !== -1) {
          const c = mergedChars[index];
          const wasDead = isCharDead(c);
          const explicitRevival = nc.IsDead === false && Boolean(nc.Status) && !isCharDead({ Status: nc.Status, IsDead: nc.IsDead });
          const mergedChar: Character = { ...c, ...nc };
          mergedChar.Aliases = dedupeUniqueStringArr(c.Aliases, nc.Aliases, 12);
          if (nc.Name !== c.Name && !mergedChar.Aliases.includes(nc.Name)) {
            // Keep canonical existing Name unless promoted; preserve alt name as alias
            mergedChar.Name = c.Name;
            mergedChar.Aliases = dedupeUniqueStringArr(mergedChar.Aliases, [nc.Name], 12);
          }
          mergedChar.Identity = (nc.Identity && String(nc.Identity).trim()) ? String(nc.Identity).trim() : c.Identity;
          mergedChar.Bio = (nc.Bio && String(nc.Bio).trim()) ? String(nc.Bio).trim() : c.Bio;
          mergedChar.Personality = (nc.Personality && String(nc.Personality).trim()) ? String(nc.Personality).trim() : c.Personality;
          mergedChar.Appearance = (nc.Appearance && String(nc.Appearance).trim()) ? String(nc.Appearance).trim() : c.Appearance;
          mergedChar.Outfit = (nc.Outfit && String(nc.Outfit).trim()) ? String(nc.Outfit).trim() : c.Outfit;
          mergedChar.Relationship = (nc.Relationship && String(nc.Relationship).trim() && !SELF_CLIENT_ROLE_REGEX.test(String(nc.Relationship).trim()))
            ? String(nc.Relationship).trim()
            : c.Relationship;
          mergedChar.Known_Secrets = dedupeUniqueStringArr(c.Known_Secrets, nc.Known_Secrets, 30);
          mergedChar.Character_Origin = c.Character_Origin ?? nc.Character_Origin;
          mergedChar.Initial_Age = c.Initial_Age ?? nc.Initial_Age;
          const isInitialLocked =
            mergedChar.Character_Origin === 'initial' &&
            typeof c.Age === 'number' &&
            Number.isFinite(c.Age) &&
            c.Age >= 12;
          const isNaturalCalendarAgeIncrement =
            typeof nc.Age === 'number' &&
            Number.isFinite(nc.Age) &&
            typeof c.Age === 'number' &&
            nc.Age === c.Age + 1 &&
            ((Number(nc.Last_Aged_Year) || 0) > (Number(c.Last_Aged_Year) || 0) ||
              (Number(newState.Year) || 0) > (Number(prev.Year) || 0));

          if (isInitialLocked && !isNaturalCalendarAgeIncrement) {
            mergedChar.Age = c.Age;
            mergedChar.Birthday = c.Birthday;
            mergedChar.Birth_Month = c.Birth_Month;
            mergedChar.Birth_Day = c.Birth_Day;
            mergedChar.Birth_Year = c.Birth_Year;
            mergedChar.Last_Aged_Year = c.Last_Aged_Year;
          } else {
            mergedChar.Age = (typeof nc.Age === 'number' && Number.isFinite(nc.Age) && nc.Age >= 12) ? nc.Age : c.Age;
            mergedChar.Birthday = nc.Birthday || c.Birthday;
            mergedChar.Birth_Month = nc.Birth_Month ?? c.Birth_Month;
            mergedChar.Birth_Day = nc.Birth_Day ?? c.Birth_Day;
            mergedChar.Birth_Year = nc.Birth_Year ?? c.Birth_Year;
            mergedChar.Last_Aged_Year = nc.Last_Aged_Year ?? c.Last_Aged_Year;
          }

          // Merge Important_Experiences
          if (nc.Important_Experiences) {
            const oldExp = c.Important_Experiences || [];
            const newExp = nc.Important_Experiences || [];
            mergedChar.Important_Experiences = [...oldExp, ...newExp.filter(e => !oldExp.includes(e))];
          }

          // Merge Inter_Relationships
          if (nc.Inter_Relationships) {
            mergedChar.Inter_Relationships = { ...(c.Inter_Relationships || {}), ...nc.Inter_Relationships };
          }

          // Merge PowerSystem Skills with strict same-type deduplication (prevents e.g. 蓝银撑杆跳 + 撑杆跳)
          if (nc.PowerSystem) {
            const oldPower = c.PowerSystem || { SystemName: '', Rank: '', Value: 0, MaxValue: 100, CombatPower: 0, Skills: [] };
            const incomingSkills = Array.isArray(nc.PowerSystem.Skills) ? nc.PowerSystem.Skills : [];
            const mergedSkills = incomingSkills.length > 0
              ? dedupeClientSkills(oldPower.Skills || [], incomingSkills)
              : (oldPower.Skills || []);
            mergedChar.PowerSystem = { ...oldPower, ...nc.PowerSystem, Skills: mergedSkills };
          }

          if (wasDead && !explicitRevival) {
            mergedChar.Status = 'Dead';
            mergedChar.IsDead = true;
            mergedChar.Death_Reason = c.Death_Reason || nc.Death_Reason || '已在剧情中死亡';
            mergedChar.Dead_At_Day = c.Dead_At_Day || nc.Dead_At_Day || prev.Day || 1;
            mergedChar.Affection = c.Affection;
            mergedChar.Corruption = c.Corruption;
            mergedChar.Outfit = c.Outfit;
            mergedChar.PowerSystem = c.PowerSystem;
            mergedChar.Current_Status = c.Current_Status || `已死亡（${mergedChar.Death_Reason}）`;
          } else if (isCharDead(mergedChar)) {
            mergedChar.Status = 'Dead';
            mergedChar.IsDead = true;
            mergedChar.Dead_At_Day = mergedChar.Dead_At_Day || prev.Day || 1;
          }

          const anchorFields = mergeCharacterAnchorAndAgenda(c, mergedChar, { day: newState.Day || prev.Day || 1 });
          mergedChars[index] = { ...mergedChar, ...anchorFields };
        } else {
          const isNewDead = isCharDead(nc);
          mergedChars.push(
            bootstrapCharacterAnchors({
              ...nc,
              Character_Origin: nc.Character_Origin || 'dynamic',
              Status: isNewDead ? 'Dead' : (nc.Status || 'Active'),
              IsDead: isNewDead ? true : nc.IsDead,
            })
          );
        }
      });
      newState.Characters = mergedChars;
    } else if (updated.Characters === undefined) {
      newState.Characters = prev.Characters;
    }

    // Merge Protagonist
    if (updated.Protagonist) {
      const oldP = prev.Protagonist!;
      const newP = updated.Protagonist;
      const isNaturalProtAgeInc =
        typeof newP.Age === 'number' &&
        Number.isFinite(newP.Age) &&
        typeof oldP.Age === 'number' &&
        newP.Age === oldP.Age + 1 &&
        ((Number(newP.Last_Aged_Year) || 0) > (Number(oldP.Last_Aged_Year) || 0) ||
          (Number(newState.Year) || 0) > (Number(prev.Year) || 0));
      const mergedP = {
        ...oldP,
        ...newP,
        Character_Origin: oldP.Character_Origin || 'initial',
        Initial_Age: oldP.Initial_Age ?? oldP.Age,
        Age:
          typeof oldP.Age === 'number' && Number.isFinite(oldP.Age) && oldP.Age >= 12 && !isNaturalProtAgeInc
            ? oldP.Age
            : (typeof newP.Age === 'number' && Number.isFinite(newP.Age) ? newP.Age : oldP.Age),
        Birthday: oldP.Birthday || newP.Birthday,
        Birth_Month: oldP.Birth_Month ?? newP.Birth_Month,
        Birth_Day: oldP.Birth_Day ?? newP.Birth_Day,
        Birth_Year: isNaturalProtAgeInc ? (newP.Birth_Year ?? oldP.Birth_Year) : (oldP.Birth_Year ?? newP.Birth_Year),
        Last_Aged_Year: isNaturalProtAgeInc ? (newP.Last_Aged_Year ?? oldP.Last_Aged_Year) : (oldP.Last_Aged_Year ?? newP.Last_Aged_Year),
      };
      
      if (newP.Important_Experiences) {
        const oldExp = oldP.Important_Experiences || [];
        const newExp = newP.Important_Experiences || [];
        mergedP.Important_Experiences = [...oldExp, ...newExp.filter(e => !oldExp.includes(e))];
      }

      if (newP.Inter_Relationships) {
        mergedP.Inter_Relationships = { ...(oldP.Inter_Relationships || {}), ...newP.Inter_Relationships };
      }

      // Merge PowerSystem Skills with strict same-type deduplication
      if (newP.PowerSystem) {
        const oldPower = oldP.PowerSystem || { SystemName: '', Rank: '', Value: 0, MaxValue: 100, CombatPower: 0, Skills: [] };
        const incomingSkills = Array.isArray(newP.PowerSystem.Skills) ? newP.PowerSystem.Skills : [];
        const mergedSkills = incomingSkills.length > 0
          ? dedupeClientSkills(oldPower.Skills || [], incomingSkills)
          : (oldPower.Skills || []);
        mergedP.PowerSystem = { ...oldPower, ...newP.PowerSystem, Skills: mergedSkills };
      }
      
      if (Array.isArray(newState.Inventory)) {
        mergedP.Inventory = newState.Inventory.map(formatInventoryItemLabel);
      } else if (newP.Inventory || removedInvNames.length > 0) {
        const mergedProtInv = dedupeClientInventory(oldP.Inventory || [], newP.Inventory || [], removedInvNames);
        mergedP.Inventory = mergedProtInv.map(formatInventoryItemLabel);
      }
      newState.Protagonist = mergedP;
    }

    // Re-sync irreversible World_Fact_Locks after character & location merges
    newState.World_Fact_Locks = syncWorldFactLocksFromState(newState);

    // Sync Protagonist & Player_Stats cleanly (1-decimal precision, smooth non-oscillating stats)
    if (newState.Protagonist) {
      const syncedCharm = Math.max(0, Math.min(100, round1Stat(
        updated.Protagonist?.Charm ?? updated.Player_Stats?.Charm ?? newState.Protagonist.Charm ?? newState.Player_Stats?.Charm ?? prev.Player_Stats?.Charm,
        50
      )));
      const syncedIntel = Math.max(0, Math.min(100, round1Stat(
        updated.Protagonist?.Intelligence ?? updated.Player_Stats?.Intelligence ?? newState.Protagonist.Intelligence ?? newState.Player_Stats?.Intelligence ?? prev.Player_Stats?.Intelligence,
        50
      )));
      const syncedStamina = Math.max(0, Math.min(100, Number(
        updated.Protagonist?.Stamina ?? updated.Player_Stats?.Stamina ?? newState.Protagonist.Stamina ?? newState.Player_Stats?.Stamina ?? prev.Player_Stats?.Stamina ?? 90
      )));
      const syncedStatusScore = Math.max(5, Math.min(100, Number(
        updated.Protagonist?.StatusScore ?? updated.Player_Stats?.Status ?? newState.Protagonist.StatusScore ?? newState.Player_Stats?.Status ?? prev.Player_Stats?.Status ?? 85
      )));
      const isFatigued = Boolean(newState.Plot_Flags?.Stamina_Fatigued) || syncedStamina <= 25;
      newState.Protagonist = {
        ...newState.Protagonist,
        Charm: syncedCharm,
        Intelligence: syncedIntel,
        Wisdom: syncedIntel,
        Stamina: syncedStamina,
        StatusScore: syncedStatusScore,
        StatusLabel: updated.Protagonist?.StatusLabel || computeClientStatusLabel(syncedStatusScore, isFatigued),
      };
      newState.Player_Stats = {
        Charm: syncedCharm,
        Intelligence: syncedIntel,
        Strength: Number(updated.Player_Stats?.Strength ?? newState.Player_Stats?.Strength ?? prev.Player_Stats?.Strength ?? 10),
        Stamina: syncedStamina,
        Status: syncedStatusScore,
      };
    }

    // Zero-duplication cleanup across Protagonist, Characters, and SecondaryCharacters
    const finalProtRef = newState.Protagonist || prev.Protagonist;
    const protKeys = getClientEntityKeys(finalProtRef);
    if (Array.isArray(newState.Characters)) {
      const dedupedChars: Character[] = [];
      for (const ch of newState.Characters) {
        if (!ch?.Name) continue;
        if (isProtagonistEntity(ch, finalProtRef)) continue;
        const dupIdx = dedupedChars.findIndex(existing => matchesClientEntity(existing, ch));
        if (dupIdx === -1) {
          dedupedChars.push(ch);
        } else {
          const ex = dedupedChars[dupIdx];
          const dead = isCharDead(ex) || isCharDead(ch);
          dedupedChars[dupIdx] = {
            ...ex,
            ...ch,
            Name: ex.Name,
            Aliases: dedupeUniqueStringArr(ex.Aliases, [...(ch.Aliases || []), ch.Name], 12).filter(a => normEntityKeyClient(a) !== normEntityKeyClient(ex.Name)),
            Known_Secrets: dedupeUniqueStringArr(ex.Known_Secrets, ch.Known_Secrets, 30),
            Important_Experiences: dedupeUniqueStringArr(ex.Important_Experiences, ch.Important_Experiences, 40),
            Status: dead ? 'Dead' : (ch.Status || ex.Status),
            IsDead: dead ? true : ex.IsDead,
            Death_Reason: ex.Death_Reason || ch.Death_Reason,
            Dead_At_Day: ex.Dead_At_Day || ch.Dead_At_Day,
          };
        }
      }
      newState.Characters = dedupedChars;
    }

    if (Array.isArray(newState.SecondaryCharacters)) {
      const dedupedSec: SecondaryCharacter[] = [];
      for (const sc of newState.SecondaryCharacters) {
        if (!sc?.Name) continue;
        if (isProtagonistEntity(sc, finalProtRef)) continue;
        const scKeys = getClientEntityKeys(sc);
        let overlapsProtOrFemale = false;
        for (const k of scKeys) {
          if (protKeys.has(k)) {
            overlapsProtOrFemale = true;
            break;
          }
        }
        if (!overlapsProtOrFemale && Array.isArray(newState.Characters)) {
          overlapsProtOrFemale = newState.Characters.some(ch => matchesClientEntity(ch, sc));
        }
        if (overlapsProtOrFemale) continue;

        const secIdx = dedupedSec.findIndex(existing => matchesClientEntity(existing, sc));
        if (secIdx === -1) {
          dedupedSec.push(sc);
        } else {
          const ex = dedupedSec[secIdx];
          const dead = isCharDead(ex) || isCharDead(sc);
          dedupedSec[secIdx] = {
            ...ex,
            ...sc,
            Name: ex.Name,
            Aliases: dedupeUniqueStringArr(ex.Aliases, [...(sc.Aliases || []), sc.Name], 12).filter(a => normEntityKeyClient(a) !== normEntityKeyClient(ex.Name)),
            Status: dead ? 'Dead' : (sc.Status || ex.Status),
            IsDead: dead ? true : ex.IsDead,
            Death_Reason: ex.Death_Reason || sc.Death_Reason,
            Dead_At_Day: ex.Dead_At_Day || sc.Dead_At_Day,
          };
        }
      }
      newState.SecondaryCharacters = dedupedSec;
    }

    return newState as GameState;
  };

  const handleDailyActivity = async (activity: string, targetChar?: string, shoppingInfo?: { item: string; method: string }, workInfo?: { content: string }) => {
    if (isLoading || !gameState) return;
    if (activity === '约会' && targetChar) {
      const matched = gameState.Characters?.find(c => matchesClientEntity(c, targetChar));
      if (isCharDead(matched)) {
        setError(`${matched?.Name || targetChar} 已在剧情中死亡（${matched?.Death_Reason || '已故'}），无法邀请约会。`);
        setShowDateSelection(false);
        return;
      }
    }
    
    soundManager.playClick();
    setIsLoading(true);
    setError(null);
    setShowDateSelection(false);
    setShowShoppingModal(false);
    setShowWorkModal(false);
    setShoppingItem('');
    setWorkContent('');
    abortControllerRef.current = new AbortController();

    try {
      const effectiveDailyPlotMode = gameState.Narrative_Mode === 'event' ? false : plotMode;
      const effectiveStateForDaily: GameState = {
        ...gameState,
        Settings: {
          ...(gameState.Settings || {}),
          HeartbeatMode: heartbeatMode,
          LongTextMode: longTextMode,
          UncensoredMode: uncensoredMode,
          PlotMode: effectiveDailyPlotMode,
          RealityMode: realityMode,
          PlotSpeed: plotSpeed,
          WritingStyle: writingStyle,
          CustomWritingStyle: customWritingStyle,
          NarrativeMode: gameState.Narrative_Mode || 'linear',
          EventImmersive: !!gameState.Event_Immersive,
        },
      };
      const { narrative: dailyNarrative, updatedState } = await generateDailyEvent(
        activity,
        effectiveStateForDaily,
        targetChar,
        heartbeatMode,
        uncensoredMode,
        effectiveDailyPlotMode,
        apiConfig.dailyEventModel,
        abortControllerRef.current.signal,
        history.slice(-14).map(h => ({ choice: h.choice, narrative: h.narrative })),
        shoppingInfo,
        workInfo
      );
      
      // Calculate final state
      let nextState = mergePartialState(gameState, updatedState);
      
      // Backend Buffer Simulation: Final Data Processing
      const successKeywords = ['购买成功', '获得了', '买到了', '成功购买', '支付了'];
      const isSuccessInNarrative = successKeywords.some(kw => dailyNarrative.includes(kw));
      
      if (activity === '购物' && shoppingInfo) {
        if (isSuccessInNarrative) {
          // Ensure item is in inventory
          if (!nextState.Inventory) nextState.Inventory = [];
          const currentInvNames = nextState.Inventory.map(i => typeof i === 'string' ? i : i.Name);
          if (!currentInvNames.includes(shoppingInfo.item)) {
            nextState.Inventory.push(shoppingInfo.item);
          }

          // Special Handling: Smartphone
          if (shoppingInfo.item.includes('智能手机') || shoppingInfo.item.toLowerCase().includes('smartphone')) {
            if (!nextState.Plot_Flags) nextState.Plot_Flags = {};
            nextState.Plot_Flags.Has_Smartphone = true;
            // Ensure specific naming for recognition
            if (!currentInvNames.includes('智能手机')) {
              nextState.Inventory.push('智能手机');
            }
          }
        } else {
          // If narrative says failed, rollback money/item/clock changes if AI accidentally included them
          nextState.Money = gameState.Money;
          nextState.Inventory = gameState.Inventory;
          nextState.Day = gameState.Day;
          nextState.Year = gameState.Year;
          nextState.Month = gameState.Month;
          nextState.DayOfMonth = gameState.DayOfMonth;
          nextState.Weekday = gameState.Weekday;
          nextState.CalendarLabel = gameState.CalendarLabel;
          nextState.Festival = gameState.Festival;
          nextState.Calendar_Event = gameState.Calendar_Event;
          nextState.Time = gameState.Time;
          nextState.Hour = gameState.Hour;
          nextState.Minute = gameState.Minute;
          nextState.Time_Spent = gameState.Time_Spent;
        }
      }

      // Specialized Work Validation: Ensure money is correctly recorded
      if (activity === '工作') {
        // Try to extract earnings from narrative if JSON seems stuck or capped
        const earningsMatch = dailyNarrative.match(/(?:获得报酬|收益|赚到|收入|报酬)[:：\s]*(\d+)/);
        if (earningsMatch) {
          const earnedAmount = parseInt(earningsMatch[1], 10);
          if (!isNaN(earnedAmount)) {
            // If the AI didn't update the money correctly in JSON, we force it here
            // We check if the new money is at least old money + earned amount
            if (nextState.Money <= gameState.Money) {
              nextState.Money = gameState.Money + earnedAmount;
            }
          }
        }
      }

      // Ensure Smartphone Persistence and Functionality
      if (!nextState.Inventory) nextState.Inventory = [];
      const inventoryNames = nextState.Inventory.map(i => typeof i === 'string' ? i : i.Name);
      const hasPhoneInInv = inventoryNames.some(name => name.includes('智能手机') || name.toLowerCase().includes('smartphone'));
      
      if (hasPhoneInInv) {
        if (!nextState.Plot_Flags) nextState.Plot_Flags = {};
        nextState.Plot_Flags.Has_Smartphone = true;
      }
      
      // Sync Protagonist Inventory
      if (nextState.Protagonist) {
        nextState.Protagonist.Inventory = nextState.Inventory;
      }

      // Defensive mirror for Sleep activity: ensure stamina fatigue & sleep debuff events clear immediately
      if (activity === '睡觉') {
        const sleepDay = Math.max(1, Number(nextState.Day) || 1);
        const sleepHour = Math.max(0, Math.min(23, Number(nextState.Hour) ?? 7));
        const sleepMin = Math.max(0, Math.min(59, Number(nextState.Minute) ?? 0));
        const nextFlags: Record<string, any> = {
          ...(nextState.Plot_Flags || {}),
          Last_Sleep_Total_Min: (sleepDay - 1) * 1440 + sleepHour * 60 + sleepMin,
        };
        delete nextFlags.Stamina_Fatigued;
        delete nextFlags.Last_Fatigue_Warn_Min;
        nextState.Plot_Flags = nextFlags;

        if (nextState.Narrative_Mode === 'event' && Array.isArray(nextState.World_Events)) {
          const isFatigueEv = (ev: WorldEventNode) =>
            ev.id.startsWith('evt_routine_fatigue') ||
            ev.conditions?.maxHoursAwake !== undefined ||
            /熬夜|未眠|精力衰落|睡眠不足/.test(`${ev.title} ${ev.summary}`);
          const clearedFatigue = nextState.World_Events.filter(isFatigueEv).map(ev => ({
            ...ev,
            status: 'completed' as const,
            completedDay: sleepDay,
            resolutionOutcome: 'success' as const,
            resolutionEffectSummary: '已踏实睡眠休息，消除连续熬夜引发的精力衰落影响',
          }));
          if (clearedFatigue.length > 0) {
            nextState.World_Events = nextState.World_Events.filter(ev => !isFatigueEv(ev));
            nextState.Completed_Events = mergeWorldEventLists(nextState.Completed_Events, clearedFatigue);
          }
        }
      }

      const processedState = ensureProtagonist(processRecurringExpenses(nextState));
      
      // Update state
      setGameState(processedState);

      // Update history and auto-save
      const newHistory = [...history, {
        id: `h-daily-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
        narrative: `### [日常活动: ${activity}${targetChar ? ` - 与 ${targetChar}` : ''}]\n\n${dailyNarrative}`,
        gameState: processedState,
        options: options,
        type: 'narrative' as const,
        timestamp: Date.now()
      }];
      setHistory(newHistory);
      autoSave(processedState, newHistory, options);

      // Scroll to bottom
      setTimeout(() => {
        if (scrollRef.current) {
          scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
        }
      }, 100);

      soundManager.playSuccess();
    } catch (err: any) {
      console.error(err);
      setError(getErrorMessage(err));
    } finally {
      setIsLoading(false);
    }
  };
  const handleInteraction = async (character: Character, type: 'click' | 'call' | 'message') => {
    if (isLoading || isInteracting || !gameState) return;
    if (isCharDead(character)) {
      setError(`${character.Name} 已在剧情中死亡（${character.Death_Reason || '已故'}），无法进行当面、通话或信息交互。`);
      return;
    }

    // Enforce smartphone & contact availability for Call / Message
    if (type === 'call' || type === 'message') {
      if (!hasSmartphoneDevice(gameState)) {
        setError("当前未持有智能手机/通讯设备，无法使用通话与信息功能（可先在“购物”中购买智能手机）。");
        return;
      }
      if (!hasCharacterContact(character, gameState)) {
        setError(`你还没有 ${character.Name} 的联系方式（需先在剧情中加好友、交换微信或要到电话号码）。`);
        return;
      }
    }

    // Clear unread message badge & mark proactive notifications from this character as read
    if (type === 'message' && ((gameState.Unread_Messages?.[character.Name] || 0) > 0 || (gameState.Proactive_Notifications || []).some(n => n.senderName === character.Name && !n.read))) {
      const nextUnread = { ...(gameState.Unread_Messages || {}), [character.Name]: 0 };
      const nextNotifs = (gameState.Proactive_Notifications || []).map(n =>
        n.senderName === character.Name ? { ...n, read: true } : n
      );
      const readState = ensureProtagonist({
        ...gameState,
        Unread_Messages: nextUnread,
        Proactive_Notifications: nextNotifs,
      });
      setGameState(readState);
      autoSave(readState, history, options);
    }

    const sessionId = `interact-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    setInteractionTarget({
      char: character,
      type,
      sessionId,
      historyEntryId: `h-${sessionId}`,
      totalMinutes: 0,
    });
    setInteractionInput('');
    setSelectedStickerId(null);
    setShowStickerPicker(type === 'message');
    setActiveCallTurns([]);
    setActiveChatSessionItems([]);
  };

  const buildSessionEffectiveState = (state: GameState): GameState => {
    const effectiveShortPlotMode = state.Narrative_Mode === 'event' ? false : plotMode;
    return {
      ...state,
      Settings: {
        ...(state.Settings || {}),
        HeartbeatMode: heartbeatMode,
        LongTextMode: longTextMode,
        UncensoredMode: uncensoredMode,
        PlotMode: effectiveShortPlotMode,
        RealityMode: realityMode,
        PlotSpeed: plotSpeed,
        WritingStyle: writingStyle,
        CustomWritingStyle: customWritingStyle,
        NarrativeMode: state.Narrative_Mode || 'linear',
        EventImmersive: !!state.Event_Immersive,
      },
    };
  };

  const formatTranscriptForHistory = (
    mode: 'call' | 'message',
    targetName: string,
    totalMinutes: number,
    items: ChatBubbleItem[]
  ): string => {
    const header =
      mode === 'call'
        ? `**[语音通话记录 · 与 ${targetName} · 约 ${Math.max(1, totalMinutes)} 分钟]**`
        : `**[手机信息记录 · 与 ${targetName} · 约 ${Math.max(1, totalMinutes)} 分钟]**`;
    const lines = items.map((it) => {
      const st = it.stickerId ? getStickerById(it.stickerId) : undefined;
      const stickerLabel = st ? ` [表情包：${st.label} ${st.emoji}]` : '';
      const fileLabel = it.attachment ? ` [TXT文件：${it.attachment.fileName}（${it.attachment.summary}）]` : '';
      const transferLabel = it.transfer
        ? ` [${it.transfer.direction === 'to_character' ? '转出' : '收到转账'} ¥${it.transfer.amount.toLocaleString()}${it.transfer.note ? ` · ${it.transfer.note}` : ''}${it.transfer.status === 'returned' ? '（已退回）' : ''}]`
        : '';
      const prefix = it.sender === 'player' ? (gameState?.Protagonist?.Name || '我') : targetName;
      return `- **${prefix}**：${it.text || ''}${stickerLabel}${fileLabel}${transferLabel}`;
    });
    return `${header}\n\n${lines.join('\n')}`;
  };

  const openTxtDocFromItem = (item: string | InventoryItem) => {
    const enriched = enrichItemWithTxtFormat(item);
    const title = stripTxtExtension(enriched.FileName || enriched.Name);
    setViewingTxtDoc({
      fileName: enriched.FileName || sanitizeTxtFileName(title),
      title,
      summary: enriched.Description,
      content: enriched.TxtContent || buildConciseTxtContent({ title, description: enriched.Description, isEvidence: enriched.IsEvidence }),
      isEvidence: enriched.IsEvidence,
      source: enriched.FileSource,
    });
  };

  const handleImportTxtToInventory = async (file: File): Promise<ChatTxtAttachment | null> => {
    if (!gameState) return null;
    try {
      const { item, attachment } = await parseImportedTxtFile(file);
      const nextInventory = mergeInventoryTurn(gameState.Inventory || [], [item]);
      const nextState = ensureProtagonist({
        ...gameState,
        Inventory: nextInventory,
        Recent_Items: consolidateInventory([...(gameState.Recent_Items || []), item], { mode: 'repair_save' }).slice(-6),
        Protagonist: gameState.Protagonist
          ? { ...gameState.Protagonist, Inventory: nextInventory.map(formatInventoryItemLabel) }
          : gameState.Protagonist,
      });
      setGameState(nextState);
      return attachment;
    } catch (err: any) {
      setError(err?.message || '导入 TXT 文件失败');
      return null;
    }
  };

  const submitMessageTurn = async (
    directStickerIdOrPayload?:
      | string
      | {
          stickerId?: string;
          txtFile?: ChatTxtAttachment;
          transfer?: { amount: number; note?: string };
        }
  ) => {
    if (!interactionTarget || interactionTarget.type !== 'message' || !gameState || isInteracting || isLoading) return;
    const { char, sessionId, historyEntryId, totalMinutes } = interactionTarget;
    if (isCharDead(char)) {
      setError(`${char.Name} 已在剧情中死亡，无法继续发信息。`);
      setInteractionTarget(null);
      return;
    }

    const payload = typeof directStickerIdOrPayload === 'string'
      ? { stickerId: directStickerIdOrPayload }
      : (directStickerIdOrPayload || {});
    const useStickerId = payload.stickerId || selectedStickerId || undefined;
    const sentTxtFile = payload.txtFile;
    const rawTransfer = payload.transfer;
    const currentMoney = Number(gameState.Money ?? gameState.Protagonist?.Money ?? 0);
    let sentTransfer: { amount: number; note?: string } | undefined;

    if (rawTransfer) {
      const amt = Math.round(Number(rawTransfer.amount));
      if (!Number.isFinite(amt) || amt < 1) {
        setChatActionError('请输入有效的正整数转账金额。');
        return;
      }
      if (amt > currentMoney) {
        setChatActionError(`当前余额不足（可用 ¥${currentMoney.toLocaleString()}）。`);
        return;
      }
      sentTransfer = {
        amount: amt,
        note: String(rawTransfer.note || '').trim().slice(0, 48) || undefined,
      };
    }

    const typedText = interactionInput.trim();
    const sentSticker = getStickerById(useStickerId);
    if (!typedText && !sentSticker && !sentTxtFile && !sentTransfer) return;

    setChatActionError(null);
    const apiUserInputParts: string[] = [];
    if (typedText) apiUserInputParts.push(typedText);
    if (sentSticker) apiUserInputParts.push(`[发送表情包：${sentSticker.label}]`);
    if (sentTxtFile) apiUserInputParts.push(`[发送TXT文件：${sentTxtFile.fileName}（${sentTxtFile.summary}）]`);
    if (sentTransfer) {
      apiUserInputParts.push(`[直接向${char.Name}转账 ¥${sentTransfer.amount.toLocaleString()}${sentTransfer.note ? `，备注：${sentTransfer.note}` : ''}]`);
    }
    const apiUserInput = apiUserInputParts.join(' ');
    const playerName = gameState.Protagonist?.Name || '我';
    const currentClock = formatDisplayClock(gameState);

    soundManager.playClick();
    setIsInteracting(true);
    setError(null);
    abortControllerRef.current = new AbortController();

    // Deduct player's outgoing transfer immediately in the state snapshot passed to the AI
    const preTransferMoney = sentTransfer ? Math.max(0, currentMoney - sentTransfer.amount) : currentMoney;
    const preSendInventory = sentTxtFile
      ? mergeInventoryTurn(gameState.Inventory || [], [chatTxtAttachmentToItem(sentTxtFile, sentTxtFile.source || '自制/发送文档')])
      : gameState.Inventory;
    const baseStateForSend: GameState = ensureProtagonist({
      ...gameState,
      Money: preTransferMoney,
      Inventory: preSendInventory,
      Protagonist: gameState.Protagonist
        ? { ...gameState.Protagonist, Money: preTransferMoney, Inventory: preSendInventory.map(formatInventoryItemLabel) }
        : gameState.Protagonist,
    });

    const playerBubble: ChatBubbleItem = {
      id: `msg-p-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      sender: 'player',
      senderName: playerName,
      text: typedText,
      stickerId: sentSticker?.id,
      attachment: sentTxtFile,
      transfer: sentTransfer
        ? {
            amount: sentTransfer.amount,
            direction: 'to_character',
            note: sentTransfer.note,
            status: 'completed',
          }
        : undefined,
      timeLabel: currentClock,
      day: gameState.Day,
    };

    const existingThread = gameState.Chat_Threads?.[char.Name] || [];
    const transcriptForAI = [...existingThread.slice(-12), playerBubble].map((b) => {
      const extraParts: string[] = [];
      if (b.text) extraParts.push(b.text);
      if (b.attachment) extraParts.push(`[TXT文件:${b.attachment.fileName} - ${b.attachment.summary}]`);
      if (b.transfer) {
        extraParts.push(`[${b.transfer.direction === 'to_character' ? '转账给对方' : '对方转账给自己'} ¥${b.transfer.amount}${b.transfer.note ? `(${b.transfer.note})` : ''}]`);
      }
      return {
        speaker: b.sender === 'player' ? ('player' as const) : ('character' as const),
        text: extraParts.join(' '),
        stickerId: b.stickerId,
      };
    });

    // Optimistically clear composer & drawers
    setInteractionInput('');
    setSelectedStickerId(null);
    setShowChatTxtDrawer(false);
    setShowChatTransferDrawer(false);
    setChatTransferAmount('');
    setChatTransferNote('');

    try {
      const effectiveStateForShort = buildSessionEffectiveState(baseStateForSend);
      const effectiveShortPlotMode = baseStateForSend.Narrative_Mode === 'event' ? false : plotMode;
      const res = await generateShortDialogue(
        effectiveStateForShort,
        char.Name,
        'message',
        apiUserInput,
        effectiveShortPlotMode,
        apiConfig.shortDialogueModel,
        abortControllerRef.current.signal,
        history.slice(-14).map(h => ({ choice: h.choice, narrative: h.narrative })),
        {
          stickerId: sentSticker?.id,
          sessionTranscript: transcriptForAI,
          sentTxtFile,
          sentTransfer,
        }
      );

      const replyText = (res.replyText ?? res.narrative ?? '').trim();
      const replySticker = getStickerById(res.replyStickerId);
      const stepMinutes = Math.max(1, Math.min(5, Number(res.minutesElapsed ?? res.updatedState?.Minutes_Elapsed) || 2));
      const newTotalMinutes = Math.min(8, totalMinutes + stepMinutes);

      // Keep total cumulative chat session clock advance bounded <= 8 minutes
      const allowedAdvance = Math.max(0, newTotalMinutes - totalMinutes);
      let nextState = mergePartialState(baseStateForSend, {
        ...res.updatedState,
        Location: baseStateForSend.Location,
        ...(allowedAdvance === 0 ? {
          Day: baseStateForSend.Day,
          Year: baseStateForSend.Year,
          Month: baseStateForSend.Month,
          DayOfMonth: baseStateForSend.DayOfMonth,
          Weekday: baseStateForSend.Weekday,
          CalendarLabel: baseStateForSend.CalendarLabel,
          Festival: baseStateForSend.Festival,
          Calendar_Event: baseStateForSend.Calendar_Event,
          Hour: baseStateForSend.Hour,
          Minute: baseStateForSend.Minute,
          Time: baseStateForSend.Time,
        } : {}),
      });

      // Ensure received .txt file from character is stored cleanly in Inventory
      if (res.replyTxtFile) {
        const recvItem = chatTxtAttachmentToItem(res.replyTxtFile, `${char.Name}通过信息发送`);
        const mergedInvWithFile = mergeInventoryTurn(nextState.Inventory || [], [recvItem]);
        nextState = {
          ...nextState,
          Inventory: mergedInvWithFile,
          Recent_Items: consolidateInventory([...(nextState.Recent_Items || []), recvItem], { mode: 'repair_save' }).slice(-6),
          Protagonist: nextState.Protagonist
            ? { ...nextState.Protagonist, Inventory: mergedInvWithFile.map(formatInventoryItemLabel) }
            : nextState.Protagonist,
        };
      }

      // Sync exact money after outgoing transfer, optional refund, and/or incoming character transfer
      let expectedMoney = preTransferMoney;
      if (res.returnedPlayerTransfer && sentTransfer) {
        expectedMoney += sentTransfer.amount;
        if (playerBubble.transfer) {
          playerBubble.transfer = { ...playerBubble.transfer, status: 'returned' };
        }
      }
      if (res.transferToPlayer && Number(res.transferToPlayer.amount) > 0) {
        expectedMoney += Math.round(Number(res.transferToPlayer.amount));
      }
      nextState = {
        ...nextState,
        Money: Math.max(0, Math.round(expectedMoney)),
        Protagonist: nextState.Protagonist
          ? { ...nextState.Protagonist, Money: Math.max(0, Math.round(expectedMoney)) }
          : nextState.Protagonist,
      };

      const replyClock = formatDisplayClock(nextState);
      const charBubble: ChatBubbleItem = res.noReply
        ? {
            id: `msg-sys-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            sender: 'character',
            senderName: '系统提示',
            text: res.narrative || `${char.Name} 暂时没有回复。`,
            timeLabel: replyClock,
            day: nextState.Day,
            isSystemNotice: true,
          }
        : {
            id: `msg-c-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            sender: 'character',
            senderName: char.Name,
            text: replyText,
            stickerId: replySticker?.id,
            attachment: res.replyTxtFile,
            transfer: res.transferToPlayer
              ? {
                  amount: Math.round(Number(res.transferToPlayer.amount)),
                  direction: 'to_player',
                  note: res.transferToPlayer.note,
                  status: 'completed',
                }
              : undefined,
            timeLabel: replyClock,
            day: nextState.Day,
          };

      const systemNoticeBubbles: ChatBubbleItem[] = [];
      if (res.returnedPlayerTransfer && sentTransfer) {
        systemNoticeBubbles.push({
          id: `msg-ret-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          sender: 'character',
          senderName: '转账提醒',
          text: `${char.Name} 退回了你的转账 ¥${sentTransfer.amount.toLocaleString()}，款项已原路退回余额。`,
          timeLabel: replyClock,
          day: nextState.Day,
          isSystemNotice: true,
        });
      }
      if (res.transferToPlayer && Number(res.transferToPlayer.amount) > 0) {
        systemNoticeBubbles.push({
          id: `msg-in-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          sender: 'character',
          senderName: '收款提醒',
          text: `已收到 ${char.Name} 的转账 +¥${Math.round(Number(res.transferToPlayer.amount)).toLocaleString()}，当前余额 ¥${Math.round(expectedMoney).toLocaleString()}。`,
          timeLabel: replyClock,
          day: nextState.Day,
          isSystemNotice: true,
        });
      }
      if (res.replyTxtFile) {
        systemNoticeBubbles.push({
          id: `msg-file-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          sender: 'character',
          senderName: '文件入库',
          text: `已接收文件「${res.replyTxtFile.fileName}」并自动保存至背包（点击文件卡片即可打开查看或导出 .txt）。`,
          timeLabel: replyClock,
          day: nextState.Day,
          isSystemNotice: true,
        });
      }
      if (res.appointmentNotice) {
        systemNoticeBubbles.push({
          id: `msg-appt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          sender: 'character',
          senderName: '日程同步',
          text: res.appointmentNotice,
          timeLabel: replyClock,
          day: nextState.Day,
          isSystemNotice: true,
        });
      }

      const addedBubbles = [playerBubble, charBubble, ...systemNoticeBubbles];
      const nextThread = [...existingThread, ...addedBubbles].slice(-40);
      nextState = ensureProtagonist({
        ...nextState,
        Chat_Threads: {
          ...(nextState.Chat_Threads || gameState.Chat_Threads || {}),
          [char.Name]: nextThread,
        },
      });

      const nextSessionItems = [...activeChatSessionItems, ...addedBubbles];
      setActiveChatSessionItems(nextSessionItems);
      setInteractionTarget(prev => prev ? {
        ...prev,
        char: nextState.Characters?.find(c => matchesClientEntity(c, char)) || prev.char,
        totalMinutes: newTotalMinutes,
      } : null);
      setGameState(nextState);

      // Clear stale main-screen options so outdated action buttons don't linger after texting
      if (options.length > 0) {
        setOptions([]);
      }

      const consolidatedNarrative = formatTranscriptForHistory('message', char.Name, newTotalMinutes, nextSessionItems);
      const interactionMeta: InteractionHistoryMeta = {
        mode: 'message',
        targetName: char.Name,
        totalMinutes: newTotalMinutes,
        items: nextSessionItems,
      };

      setRecentInteractions(prev => {
        const prefix = `[SESSION:${sessionId}]`;
        const summary = `${prefix} 与 ${char.Name} 手机信息聊天（约${newTotalMinutes}分钟）：\n${nextSessionItems.map(it => {
          const st = it.stickerId ? getStickerById(it.stickerId) : undefined;
          const filePart = it.attachment ? ` [TXT文件:${it.attachment.fileName} - ${it.attachment.summary}]` : '';
          const transferPart = it.transfer
            ? ` [${it.transfer.direction === 'to_character' ? '转出' : '收到转账'} ¥${it.transfer.amount}${it.transfer.note ? `(${it.transfer.note})` : ''}${it.transfer.status === 'returned' ? '·已退回' : ''}]`
            : '';
          return `${it.sender === 'player' ? playerName : char.Name}: ${it.text}${st ? ` [表情包:${st.label}]` : ''}${filePart}${transferPart}`;
        }).join('\n')}`;
        const filtered = prev.filter(x => !x.startsWith(prefix));
        return [...filtered.slice(-4), summary];
      });

      const existingIdx = history.findIndex(h => h.id === historyEntryId);
      const entryObj = {
        id: historyEntryId,
        narrative: consolidatedNarrative,
        gameState: nextState,
        options: [] as Array<{ id: string; text: string }>,
        type: 'interaction' as const,
        interactor: char.Name,
        interactionMeta,
        timestamp: Date.now(),
      };
      const newHistory =
        existingIdx >= 0
          ? history.map((h, i) => (i === existingIdx ? entryObj : h))
          : [...history, entryObj];

      setHistory(newHistory);
      autoSave(nextState, newHistory, []);
      soundManager.playSuccess();

      setTimeout(() => {
        if (interactionScrollRef.current) {
          interactionScrollRef.current.scrollTop = interactionScrollRef.current.scrollHeight;
        }
      }, 60);
    } catch (err: any) {
      console.error(err);
      setError(getErrorMessage(err));
    } finally {
      setIsInteracting(false);
    }
  };

  const submitCallTurn = async (listenOnly: boolean = false) => {
    if (!interactionTarget || interactionTarget.type !== 'call' || !gameState || isInteracting || isLoading) return;
    const { char, sessionId, historyEntryId, totalMinutes } = interactionTarget;
    if (isCharDead(char)) {
      setError(`${char.Name} 已在剧情中死亡，通话中断。`);
      setInteractionTarget(null);
      return;
    }

    const spokenText = listenOnly
      ? '“嗯，我在听，你继续说。”'
      : (interactionInput.trim() || (activeCallTurns.length === 0 ? '“喂？在忙吗？”' : '“嗯，然后呢？”'));

    const playerName = gameState.Protagonist?.Name || '我';
    const currentClock = formatDisplayClock(gameState);

    soundManager.playClick();
    setIsInteracting(true);
    setError(null);
    abortControllerRef.current = new AbortController();

    const playerTurn: ChatBubbleItem = {
      id: `call-p-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      sender: 'player',
      senderName: playerName,
      text: spokenText,
      timeLabel: currentClock,
      day: gameState.Day,
    };

    const transcriptForAI = [...activeCallTurns.slice(-14), playerTurn].map((t) => ({
      speaker: t.sender === 'player' ? ('player' as const) : ('character' as const),
      text: t.text,
    }));

    if (!listenOnly) setInteractionInput('');

    try {
      const effectiveStateForShort = buildSessionEffectiveState(gameState);
      const effectiveShortPlotMode = gameState.Narrative_Mode === 'event' ? false : plotMode;
      const res = await generateShortDialogue(
        effectiveStateForShort,
        char.Name,
        'call',
        spokenText,
        effectiveShortPlotMode,
        apiConfig.shortDialogueModel,
        abortControllerRef.current.signal,
        history.slice(-14).map(h => ({ choice: h.choice, narrative: h.narrative })),
        {
          sessionTranscript: transcriptForAI,
          isLiveCallTurn: true,
        }
      );

      const replyText = (res.replyText ?? res.narrative ?? '').trim();
      const stepMinutes = Math.max(1, Math.min(4, Number(res.minutesElapsed ?? res.updatedState?.Minutes_Elapsed) || 2));
      const newTotalMinutes = Math.min(20, totalMinutes + stepMinutes);
      const allowedAdvance = Math.max(0, newTotalMinutes - totalMinutes);

      let nextState = mergePartialState(gameState, {
        ...res.updatedState,
        Location: gameState.Location,
        ...(allowedAdvance === 0 ? {
          Day: gameState.Day,
          Year: gameState.Year,
          Month: gameState.Month,
          DayOfMonth: gameState.DayOfMonth,
          Weekday: gameState.Weekday,
          CalendarLabel: gameState.CalendarLabel,
          Festival: gameState.Festival,
          Calendar_Event: gameState.Calendar_Event,
          Hour: gameState.Hour,
          Minute: gameState.Minute,
          Time: gameState.Time,
        } : {}),
      });
      nextState = ensureProtagonist(nextState);

      const charTurn: ChatBubbleItem = res.noReply
        ? {
            id: `call-sys-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            sender: 'character',
            senderName: '通话状态',
            text: res.narrative || '对方暂时无人接听。',
            timeLabel: formatDisplayClock(nextState),
            day: nextState.Day,
            isSystemNotice: true,
          }
        : {
            id: `call-c-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            sender: 'character',
            senderName: char.Name,
            text: replyText,
            timeLabel: formatDisplayClock(nextState),
            day: nextState.Day,
          };

      const callApptBubble: ChatBubbleItem | null = res.appointmentNotice
        ? {
            id: `call-appt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            sender: 'character',
            senderName: '日程同步',
            text: res.appointmentNotice,
            timeLabel: formatDisplayClock(nextState),
            day: nextState.Day,
            isSystemNotice: true,
          }
        : null;

      const nextCallTurns = callApptBubble
        ? [...activeCallTurns, playerTurn, charTurn, callApptBubble]
        : [...activeCallTurns, playerTurn, charTurn];
      setActiveCallTurns(nextCallTurns);
      setInteractionTarget(prev => prev ? {
        ...prev,
        char: nextState.Characters?.find(c => matchesClientEntity(c, char)) || prev.char,
        totalMinutes: newTotalMinutes,
      } : null);
      setGameState(nextState);

      // Clear stale main-screen options whenever a call occurs
      if (options.length > 0) {
        setOptions([]);
      }

      const consolidatedNarrative = formatTranscriptForHistory('call', char.Name, newTotalMinutes, nextCallTurns);
      const interactionMeta: InteractionHistoryMeta = {
        mode: 'call',
        targetName: char.Name,
        totalMinutes: newTotalMinutes,
        items: nextCallTurns,
      };

      setRecentInteractions(prev => {
        const prefix = `[SESSION:${sessionId}]`;
        const summary = `${prefix} 与 ${char.Name} 实时语音通话（约${newTotalMinutes}分钟）：\n${nextCallTurns.map(it => `${it.sender === 'player' ? playerName : char.Name}: ${it.text}`).join('\n')}`;
        const filtered = prev.filter(x => !x.startsWith(prefix));
        return [...filtered.slice(-4), summary];
      });

      const existingIdx = history.findIndex(h => h.id === historyEntryId);
      const entryObj = {
        id: historyEntryId,
        narrative: consolidatedNarrative,
        gameState: nextState,
        options: [] as Array<{ id: string; text: string }>,
        type: 'interaction' as const,
        interactor: char.Name,
        interactionMeta,
        timestamp: Date.now(),
      };
      const newHistory =
        existingIdx >= 0
          ? history.map((h, i) => (i === existingIdx ? entryObj : h))
          : [...history, entryObj];

      setHistory(newHistory);
      autoSave(nextState, newHistory, []);
      soundManager.playSuccess();

      setTimeout(() => {
        if (interactionScrollRef.current) {
          interactionScrollRef.current.scrollTop = interactionScrollRef.current.scrollHeight;
        }
      }, 60);
    } catch (err: any) {
      console.error(err);
      setError(getErrorMessage(err));
    } finally {
      setIsInteracting(false);
    }
  };

  const closeInteractionModal = () => {
    const hadRemoteSession =
      interactionTarget &&
      ((interactionTarget.type === 'call' && activeCallTurns.length > 0) ||
        (interactionTarget.type === 'message' && activeChatSessionItems.length > 0));
    soundManager.playClick();
    setInteractionTarget(null);
    setActiveCallTurns([]);
    setActiveChatSessionItems([]);
    setSelectedStickerId(null);
    setShowChatTxtDrawer(false);
    setShowChatTransferDrawer(false);
    setChatActionError(null);
    if (hadRemoteSession) {
      setTimeout(() => {
        if (scrollRef.current) {
          scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
        }
      }, 80);
    }
  };

  const submitInteraction = async () => {
    if (!interactionTarget || !gameState || isLoading || isInteracting) return;
    if (interactionTarget.type === 'message') {
      await submitMessageTurn();
      return;
    }
    if (interactionTarget.type === 'call') {
      await submitCallTurn(false);
      return;
    }
    
    const { char, type } = interactionTarget;
    if (isCharDead(char)) {
      setError(`${char.Name} 已在剧情中死亡，无法继续交互。`);
      setInteractionTarget(null);
      return;
    }
    const userInput = interactionInput.trim() || "打个招呼";
    
    soundManager.playClick();
    setIsLoading(true);
    setError(null);
    setInteractionTarget(null);
    abortControllerRef.current = new AbortController();

    try {
      const effectiveShortPlotMode = gameState.Narrative_Mode === 'event' ? false : plotMode;
      const effectiveStateForShort = buildSessionEffectiveState(gameState);
      const { narrative, updatedState } = await generateShortDialogue(
        effectiveStateForShort,
        char.Name,
        type,
        userInput,
        effectiveShortPlotMode,
        apiConfig.shortDialogueModel,
        abortControllerRef.current.signal,
        history.slice(-14).map(h => ({ choice: h.choice, narrative: h.narrative }))
      );
      
      const interactionText = `> **${gameState.Template_Name || '主角'}** (${type}): ${userInput}\n**${char.Name}**: ${narrative}`;
      setRecentInteractions(prev => [...prev.slice(-4), interactionText]);

      // Calculate final state
      const nextState = mergePartialState(gameState, updatedState);
      const finalState = ensureProtagonist(nextState);

      setGameState(finalState);

      // Update history and auto-save
      const newHistory = [...history, {
        id: `h-interact-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
        narrative: `> **${gameState.Template_Name || '主角'}**: ${userInput}\n\n${narrative}`,
        gameState: finalState,
        options: options,
        type: 'interaction' as const,
        interactor: char.Name,
        interactionMeta: {
          mode: 'click' as const,
          targetName: char.Name,
        },
        timestamp: Date.now()
      }];
      setHistory(newHistory);
      autoSave(finalState, newHistory, options);

      soundManager.playSuccess();
    } catch (err: any) {
      console.error(err);
      setError(getErrorMessage(err));
    } finally {
      setIsLoading(false);
    }
  };

  const updateGame = (response: GameResponse, choiceText?: string) => {
    const currentGameState = gameState ? { ...gameState } : null;

    setNarrative(response.narrative);
    setOptions(response.options);
    
    // Calculate the new state first
    let newState: GameState;
    if (!currentGameState) {
      newState = ensureProtagonist(response.saveData);
    } else {
      const nextState = mergePartialState(currentGameState, response.saveData);
      
      // Ensure Smartphone is always in inventory
      if (!nextState.Inventory) nextState.Inventory = [];
      const inventoryNames = nextState.Inventory.map(i => typeof i === 'string' ? i : i.Name);
      if (!inventoryNames.includes('智能手机')) {
        const prevInventoryNames = currentGameState.Inventory.map(i => typeof i === 'string' ? i : i.Name);
        if (prevInventoryNames.includes('智能手机')) {
          nextState.Inventory.push('智能手机');
        }
      }

      newState = ensureProtagonist(nextState);
      newState = processRecurringExpenses(newState);

      // Sanitize Recent_Event to ensure it's a string
      if (newState.Recent_Event && typeof newState.Recent_Event !== 'string') {
        newState.Recent_Event = renderSafeText(newState.Recent_Event);
      }
      
      if (newState.Protagonist_Bio && typeof newState.Protagonist_Bio !== 'string') {
        newState.Protagonist_Bio = renderSafeText(newState.Protagonist_Bio);
      }

      if (newState.Characters) {
        newState.Characters = newState.Characters.map(char => ({
          ...char,
          Bio: typeof char.Bio !== 'string' ? renderSafeText(char.Bio) : char.Bio
        }));
      }

      if (currentGameState.Template_Name && !newState.Template_Name) {
        newState.Template_Name = currentGameState.Template_Name;
      }
      if (currentGameState.Gallery && (!newState.Gallery || newState.Gallery.length === 0)) {
        newState.Gallery = currentGameState.Gallery;
      }
    }

    // Update state
    setGameState(newState);

    // Update history and auto-save
    if (choiceText && currentGameState) {
      const newHistory = [...history, { 
        id: `h-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
        narrative: response.narrative, 
        choice: choiceText,
        gameState: { ...newState },
        options: response.options,
        timestamp: Date.now()
      }];
      setHistory(newHistory);
      autoSave(newState, newHistory, response.options);
    } else if (!choiceText) {
      // Initial state
      const newHistory = [{ 
        id: `h-init-${Date.now()}`,
        narrative: response.narrative, 
        gameState: { ...newState },
        options: response.options,
        timestamp: Date.now()
      }];
      setHistory(newHistory);
      autoSave(newState, newHistory, response.options);
    }
  };

  const handleBacktrack = (index: number) => {
    soundManager.playClick();
    const historyItem = history[index];
    if (historyItem && historyItem.gameState) {
      setNarrative(historyItem.narrative);
      setOptions(historyItem.options);
      setGameState(prev => ({
        ...historyItem.gameState,
        GalleryItems: prev?.GalleryItems || []
      }));
      setHistory(prev => prev.slice(0, index + 1));
    }
  };

  const pruneGameStateForSave = (state: GameState | null): GameState | null => {
    if (!state) return null;
    // With IndexedDB, we can keep much more. Only prune if truly excessive.
    const pruned = { ...state };
    if (pruned.GalleryItems && pruned.GalleryItems.length > 200) {
      pruned.GalleryItems = pruned.GalleryItems.slice(-200);
    }
    if (pruned.Gallery && pruned.Gallery.length > 200) {
      pruned.Gallery = pruned.Gallery.slice(-200);
    }
    if (pruned.Chronicles && pruned.Chronicles.length > 500) {
      pruned.Chronicles = pruned.Chronicles.slice(-500);
    }
    if (pruned.Memory_Ledger && pruned.Memory_Ledger.length > 150) {
      pruned.Memory_Ledger = pruned.Memory_Ledger.slice(-150);
    }
    if (pruned.Inventory && pruned.Inventory.length > 500) {
      pruned.Inventory = pruned.Inventory.slice(-500);
    }
    if (pruned.Completed_Events && pruned.Completed_Events.length > 300) {
      pruned.Completed_Events = pruned.Completed_Events.slice(-300);
    }
    if (pruned.Abolished_Events && pruned.Abolished_Events.length > 300) {
      pruned.Abolished_Events = pruned.Abolished_Events.slice(-300);
    }
    if (pruned.Chat_Threads) {
      const compactThreads: Record<string, ChatBubbleItem[]> = {};
      for (const [k, list] of Object.entries(pruned.Chat_Threads)) {
        if (Array.isArray(list)) compactThreads[k] = list.slice(-40);
      }
      pruned.Chat_Threads = compactThreads;
    }
    return pruned;
  };

  const pruneHistoryForSave = (history: any[], keepGameStateCount: number = 500) => {
    if (!history || history.length === 0) return [];
    
    // With IndexedDB, we keep full history for a much longer time.
    const historyLength = history.length;
    const result = new Array(historyLength);
    
    for (let i = 0; i < historyLength; i++) {
      const entry = history[i];
      // Keep full gameState for the last N entries and the very first entry (initial state)
      if (i >= historyLength - keepGameStateCount || i === 0) {
        result[i] = entry;
      } else {
        // For extremely old entries, we still keep the narrative but can strip heavy state if needed
        // However, the user asked not to remove history, so we keep it all for now.
        result[i] = entry;
      }
    }
    
    return result;
  };

  const handleSettlement = async () => {
    if (!gameState || history.length === 0) {
      setError("当前没有足够的历史记录进行结算。");
      return;
    }

    setIsSettling(true);
    setSettlementProgress({ current: 0, total: 0, stage: '正在校验已发生剧情与角色互动...' });

    try {
      // 1. Separate opening card from actual played interaction turns
      const playedEntries = history.filter((entry, idx) => idx > 0 || Boolean(entry?.choice));
      const playedTurns = playedEntries.length;
      const openingCharacters = history[0]?.gameState?.Characters || [];

      // Collect forbidden future plot/outline/event sources so server audit can detect leaks
      const isEvMode = gameState.Narrative_Mode === 'event';
      const currentPlotIdx = Math.max(0, Number(gameState.Current_Plot_Index) || 0);
      const unvisitedPlots = isEvMode
        ? []
        : (Array.isArray(gameState.Main_Plot) ? gameState.Main_Plot.slice(currentPlotIdx + 1) : []);
      const untriggeredEventStrings = isEvMode
        ? [
            ...(Array.isArray(gameState.World_Events) ? gameState.World_Events : []).map((e) => `${e.title || ''}：${e.summary || ''}`),
            ...(Array.isArray(gameState.Abolished_Events) ? gameState.Abolished_Events : []).map((e) => `${e.title || ''}：${e.summary || ''}`),
            ...(gameState.World_Lore ? [gameState.World_Lore] : []),
          ].filter(Boolean)
        : [];
      const characterTrajectories = (gameState.Characters || []).flatMap((c) =>
        Array.isArray(c.Plot_Trajectory) ? c.Plot_Trajectory : []
      );
      const forbiddenFutureNodes = [
        ...unvisitedPlots,
        ...untriggeredEventStrings,
        ...(!isEvMode && gameState.Plot_Outline ? [gameState.Plot_Outline] : []),
        ...characterTrajectories,
      ];

      // 2. Chunk ONLY actually played entries (skip AI chunking if 0 dialogue turns!)
      const chunkSize = 10;
      const chunks: Array<Array<{ choice?: string; narrative: string }>> = [];
      for (let i = 0; i < playedEntries.length; i += chunkSize) {
        chunks.push(
          playedEntries.slice(i, i + chunkSize).map((e) => ({
            choice: e?.choice,
            narrative: String(e?.narrative || ''),
          }))
        );
      }

      const historySummaries: string[] = [];
      if (chunks.length > 0) {
        setSettlementProgress({ current: 0, total: chunks.length, stage: '正在核查并整理已发生历史记录...' });
        for (let i = 0; i < chunks.length; i++) {
          setSettlementProgress((prev) => ({ ...prev, current: i + 1 }));
          const summary = await generateHistoryChunkSummary(chunks[i], i * chunkSize, apiConfig.dailyEventModel);
          historySummaries.push(summary);
        }
      }

      // 3. Evaluate factual interaction & progression for EVERY female character
      const allCharacters = gameState.Characters || [];
      const characterFacts = allCharacters.map((char) => {
        const openingChar = openingCharacters.find((oc: any) => oc?.Name === char.Name);
        const rawInitAff =
          typeof char.Initial_Affection === 'number'
            ? char.Initial_Affection
            : openingChar
            ? Math.min(20, Math.max(0, Number(openingChar.Affection) || 0))
            : Math.min(20, Math.max(0, Number(char.Affection) || 0));
        const rawInitCorr =
          typeof char.Initial_Corruption === 'number'
            ? char.Initial_Corruption
            : openingChar
            ? Math.min(20, Math.max(0, Number(openingChar.Corruption) || 0))
            : Math.min(20, Math.max(0, Number(char.Corruption) || 0));

        const currentAff = Math.round((Number(char.Affection) || 0) * 10) / 10;
        const currentCorr = Math.round((Number(char.Corruption) || 0) * 10) / 10;
        const affDelta = Math.round((currentAff - rawInitAff) * 10) / 10;
        const corrDelta = Math.round((currentCorr - rawInitCorr) * 10) / 10;

        const matchingEntries = playedEntries.filter((e) => {
          const text = `${e?.choice || ''}\n${e?.narrative || ''}`;
          return Boolean(char.Name) && text.includes(char.Name);
        });
        const playedMentions = matchingEntries.length;
        const playedSnippets = matchingEntries.slice(-8).map((e, idx) => {
          const prefix = e?.choice ? `[玩家行动：${e.choice}] ` : '';
          return `#${idx + 1} ${prefix}${String(e?.narrative || '').slice(0, 420)}`;
        });

        let status: 'conquered' | 'in_progress' | 'unconquered' = 'unconquered';
        let statusLabel = '未攻略 · 暂无互动';
        if (
          playedMentions >= 1 &&
          affDelta >= 15 &&
          (currentAff >= 60 || (currentAff >= 50 && currentCorr >= 40))
        ) {
          status = 'conquered';
          statusLabel = '已攻略';
        } else if (playedMentions >= 1 || affDelta > 0.5 || corrDelta > 0.5) {
          status = 'in_progress';
          statusLabel = playedMentions >= 1 ? '互动推进中（未攻略）' : '略有波动（未攻略）';
        }

        return {
          char,
          initialAffection: rawInitAff,
          affectionDelta: affDelta,
          corruptionDelta: corrDelta,
          playedMentions,
          playedSnippets,
          status,
          statusLabel,
        };
      });

      const activeForAiSummary = characterFacts.filter(
        (f) => f.playedMentions >= 1 || Math.abs(f.affectionDelta) > 0.5 || Math.abs(f.corruptionDelta) > 0.5
      );

      setSettlementProgress({
        current: 0,
        total: Math.max(1, activeForAiSummary.length),
        stage: '正在审计人物互动档案（反幻觉核查）...',
      });

      const characterSettlements: CharacterSettlement[] = [];
      let processedIdx = 0;
      for (const fact of characterFacts) {
        let summaryText = '';
        if (fact.playedMentions === 0 && Math.abs(fact.affectionDelta) <= 0.5 && Math.abs(fact.corruptionDelta) <= 0.5) {
          summaryText = `截至本次结算，主角尚未在已游玩的剧情中与「${fact.char.Name}」展开实质性互动（好感度维持初始值 ${fact.initialAffection.toFixed(1)}% → ${(fact.char.Affection ?? 0).toFixed(1)}%），处于未攻略状态。`;
        } else {
          processedIdx += 1;
          setSettlementProgress((prev) => ({ ...prev, current: processedIdx }));
          const cleanCharForSummary = { ...fact.char, Plot_Trajectory: [] };
          summaryText = await generateCharacterSettlementSummary(
            cleanCharForSummary,
            historySummaries,
            apiConfig.settlementModel,
            {
              playedSnippets: fact.playedSnippets,
              playedMentions: fact.playedMentions,
              baselineAffection: fact.initialAffection,
              affectionDelta: fact.affectionDelta,
              corruptionDelta: fact.corruptionDelta,
              conquestStatus: fact.status,
              forbiddenFutureNodes,
            }
          );
        }

        characterSettlements.push({
          name: fact.char.Name,
          affection: fact.char.Affection ?? 0,
          initialAffection: fact.initialAffection,
          affectionDelta: fact.affectionDelta,
          corruption: fact.char.Corruption ?? 0,
          interactionCount: fact.playedMentions,
          status: fact.status,
          statusLabel: fact.statusLabel,
          summary: summaryText,
        });
      }

      // Order: Conquered -> In Progress -> Unconquered
      const orderRank = { conquered: 0, in_progress: 1, unconquered: 2 };
      characterSettlements.sort((a, b) => (orderRank[a.status || 'unconquered'] ?? 2) - (orderRank[b.status || 'unconquered'] ?? 2));

      const conqueredCount = characterSettlements.filter((c) => c.status === 'conquered').length;
      const inProgressCount = characterSettlements.filter((c) => c.status === 'in_progress').length;
      const unconqueredCount = characterSettlements.filter((c) => c.status === 'unconquered').length;

      // 4. Generate audited & objectively calibrated final evaluation
      setSettlementProgress({ current: 0, total: 1, stage: '正在校准评分并生成最终总评纪要...' });
      const finalResult = await generateFinalSettlement(
        gameState.Template_Name || "未知剧本",
        gameState.Template_Description || "无剧本描述",
        characterSettlements,
        historySummaries,
        apiConfig.settlementModel,
        {
          playedTurns,
          totalCharacters: allCharacters.length,
          conqueredCount,
          inProgressCount,
          unconqueredCount,
          forbiddenFutureNodes,
          actualPlayedExcerpt: playedEntries
            .slice(-8)
            .map((e) => `${e?.choice ? `[选择:${e.choice}] ` : ''}${String(e?.narrative || '').slice(0, 350)}`)
            .join('\n'),
        }
      );

      const newArchive: SettlementArchive = {
        id: `settlement_${Date.now()}`,
        templateName: gameState.Template_Name || "未知剧本",
        templateDescription: gameState.Template_Description || "无剧本描述",
        characters: characterSettlements,
        historySummaries: historySummaries.map((content, i) => ({
          startIndex: i * chunkSize,
          endIndex: Math.min((i + 1) * chunkSize - 1, Math.max(0, playedEntries.length - 1)),
          content
        })),
        generalSummary: finalResult.generalSummary,
        score: finalResult.score,
        evaluation: finalResult.evaluation,
        playedTurns,
        conqueredCount: finalResult.conqueredCount ?? conqueredCount,
        auditNote: finalResult.auditNote,
        timestamp: Date.now()
      };

      const updatedArchives = [newArchive, ...settlementArchives].slice(0, 200);
      setSettlementArchives(updatedArchives);
      await dbService.setItem(STORES.ARCHIVES, 'galgame_settlement_archives', updatedArchives);

      setCurrentSettlement(newArchive);
      setShowSettlementResult(true);
    } catch (err: any) {
      console.error("Settlement failed:", err);
      setError(getErrorMessage(err));
    } finally {
      setIsSettling(false);
    }
  };

  const deleteSettlementArchive = async (id: string) => {
    const updated = settlementArchives.filter(a => a.id !== id);
    setSettlementArchives(updated);
    await dbService.setItem(STORES.ARCHIVES, 'galgame_settlement_archives', updated);
  };

  const saveGame = (slotId: number, customName?: string, customDescription?: string, customState?: GameState, customHistory?: any[], customOptions?: any[]) => {
    if (!gameState && !customState) return;
    
    try {
      // Use functional update to ensure we have the latest saveSlots
      setSaveSlots(prevSaves => {
        const newSaves = [...prevSaves];
        const index = newSaves.findIndex(s => s.id === slotId);
        if (index === -1) return prevSaves;

        const stateToSave = pruneGameStateForSave(customState ? { ...customState } : (gameState ? { ...gameState } : null));
        const historyToSave = customHistory ? [...customHistory] : [...history];
        
        // With IndexedDB, we can keep much more history.
        const isCoreSlot = (slotId >= 1 && slotId <= 6) || (slotId === 91 || slotId === 92);
        const historyLimit = isCoreSlot ? 1000 : 500;

        newSaves[index] = {
          ...newSaves[index],
          gameState: stateToSave,
          history: pruneHistoryForSave(historyToSave, historyLimit),
          options: customOptions ? [...customOptions] : [...options],
          timestamp: Date.now(),
          name: customName || newSaves[index].name || (slotId >= AUTO_SAVE_START_ID ? `自动存档 ${slotId - AUTO_SAVE_START_ID + 1}` : `存档槽位 ${slotId}`),
          description: customDescription || newSaves[index].description || (stateToSave?.Recent_Event ? renderSafeText(stateToSave.Recent_Event).substring(0, 100) : '')
        };
        
        // Persist to IndexedDB asynchronously
        setTimeout(async () => {
          try {
            await dbService.setItem(STORES.SAVES, 'galgame_saves', newSaves);
          } catch (e) {
            console.error("IndexedDB save failed", e);
          }
        }, 0);

        return newSaves;
      });
      
      soundManager.playSuccess();
    } catch (err) {
      console.error("Save failed", err);
      setError("存档失败：存储空间可能已满或数据损坏。");
    }
  };

  const autoSave = (state: GameState, history: any[], options: any[]) => {
    setAutoSaveIndex(prevIndex => {
      const slotId = AUTO_SAVE_START_ID + prevIndex;
      // Use setTimeout to move the save operation out of the current render/update cycle
      setTimeout(() => {
        saveGame(slotId, undefined, undefined, state, history, options);
      }, 0);
      return (prevIndex + 1) % 2;
    });
  };

  const updateSaveSlotMetadata = (slotId: number, newName: string, newDescription?: string) => {
    setSaveSlots(prevSaves => {
      const newSaves = [...prevSaves];
      const index = newSaves.findIndex(s => s.id === slotId);
      if (index !== -1) {
        newSaves[index] = { 
          ...newSaves[index], 
          name: newName,
          description: newDescription !== undefined ? newDescription : newSaves[index].description
        };
        dbService.setItem(STORES.SAVES, 'galgame_saves', newSaves).catch(e => {
          console.error("IndexedDB rename failed", e);
        });
      }
      return newSaves;
    });
    soundManager.playSuccess();
  };

  const loadGame = (slotId: number) => {
    const slot = saveSlots.find(s => s.id === slotId);
    if (!slot || !slot.gameState) return;
    soundManager.playTransition();
    
    const repairedSlot = restoreInitialCharactersAndOrigins(slot.gameState, slot.history, templates, false);
    const loadedState = ensureProtagonist(repairedSlot.state);
    if (loadedState.Narrative_Mode === 'event') {
      loadedState.Settings = {
        ...(loadedState.Settings || {}),
        NarrativeMode: 'event',
        EventImmersive: !!loadedState.Event_Immersive,
        PlotMode: false,
      };
    }
    
    // Sync settings from loaded state
    if (loadedState.Settings) {
      setHeartbeatMode(!!loadedState.Settings.HeartbeatMode);
      setLongTextMode(!!loadedState.Settings.LongTextMode);
      setUncensoredMode(!!loadedState.Settings.UncensoredMode);
      setPlotMode(loadedState.Narrative_Mode === 'event' ? false : !!loadedState.Settings.PlotMode);
      setRealityMode(!!loadedState.Settings.RealityMode);
      setPlotSpeed(loadedState.Settings.PlotSpeed || 3);
      setWritingStyle(loadedState.Settings.WritingStyle || '自然写实');
      setCustomWritingStyle(loadedState.Settings.CustomWritingStyle || '');
    }

    setGameState(loadedState);
    setHistory(slot.history.map((h: any, i: number) => ({
      ...h,
      id: h.id || `h-loaded-${slotId}-${i}-${Date.now()}`,
      timestamp: h.timestamp || Date.now()
    })));
    const lastHistory = slot.history[slot.history.length - 1];
    setNarrative(lastHistory.narrative);
    setOptions(lastHistory.options || slot.options || []);
    setIsSetup(false);
    setSetupStep('select_slot');
    setSelectedSlotId(null);
    setShowSaveLoad(false);
  };

  const deleteSave = (slotId: number) => {
    soundManager.playClick();
    setSaveSlots(prevSaves => {
      const newSaves = [...prevSaves];
      const index = newSaves.findIndex(s => s.id === slotId);
      if (index !== -1) {
        newSaves[index] = {
          id: slotId,
          name: "空存档",
          type: "manual",
          gameState: null,
          history: [],
          options: [],
          timestamp: 0
        };
        dbService.setItem(STORES.SAVES, 'galgame_saves', newSaves).catch(e => {
          console.error("IndexedDB delete failed", e);
        });
      }
      return newSaves;
    });
  };

  const resetGame = () => {
    soundManager.playClick();
    setGameState(null);
    setNarrative('');
    setOptions([]);
    setIsSetup(true);
    setSetupStep('select_slot');
    setSelectedSlotId(null);
    setHistory([]);
    setError(null);
    setHeartbeatMode(false);
    setLongTextMode(false);
    setUncensoredMode(false);
    setPlotMode(false);
    setRealityMode(false);
    setPlotSpeed(3);
    setWritingStyle('自然写实');
    setCustomWritingStyle('');
    setShowWorldLoreModal(false);
    setShowEventIntelModal(false);
    setEventIntelTab('foreshadowed');
    dbService.removeItem(STORES.SESSION, 'galgame_current_session').catch(e => {
      console.error("IndexedDB session remove failed", e);
    });
    localStorage.removeItem('galgame_current_session');
  };

  if (isSetup) {
    return (
      <div className="fixed inset-0 bg-[#050505] text-white flex flex-col items-center p-6 md:p-12 font-sans overflow-y-auto custom-scrollbar z-50">
        {/* Network Status Indicator */}
        <div className="fixed top-4 right-4 z-[100] flex items-center gap-2 px-3 py-1.5 bg-black/50 backdrop-blur-md border border-zinc-900 rounded-full shadow-2xl pointer-events-none">
          <div className={cn(
            "w-1.5 h-1.5 rounded-full transition-all duration-500",
            isOnline ? "bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.5)]" : "bg-red-500 shadow-[0_0_8px_rgba(239,68,68,0.5)] animate-pulse"
          )} />
          <span className="text-[10px] font-black uppercase tracking-widest text-zinc-500">
            {isOnline ? 'Online' : 'Offline'}
          </span>
        </div>
        <motion.div 
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="max-w-4xl w-full space-y-12 py-12"
        >
          <div className="space-y-4 text-center">
            <motion.h1 
              className="text-6xl md:text-8xl font-black tracking-tighter uppercase italic"
              initial={{ scale: 0.9 }}
              animate={{ scale: 1 }}
              transition={{ duration: 0.8, ease: "easeOut" }}
            >
              心弦之影
            </motion.h1>
            <p className="text-zinc-500 tracking-[0.2em] uppercase text-sm font-semibold">
              Shadows of the Heart • AI Narrative Engine
            </p>
          </div>

          <AnimatePresence mode="wait">
            {setupStep === 'select_slot' && (
              <motion.div 
                key="select_slot"
                initial={{ opacity: 0, x: -20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 20 }}
                className="w-full space-y-8"
              >
                <div className="flex items-center justify-between border-b border-zinc-900 pb-4">
                  <h2 className="text-xs font-black uppercase tracking-widest text-zinc-500">选择存档槽位</h2>
                  <span className="text-[10px] text-zinc-700 uppercase font-bold">6 Slots Available</span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                  {saveSlots?.map((slot, sIdx) => (
                    <div
                      role="button"
                      tabIndex={0}
                      key={`slot-${slot.id}-${sIdx}`}
                      onClick={(e) => { e.preventDefault(); e.stopPropagation(); handleSelectSlot(slot.id); }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          e.stopPropagation();
                          handleSelectSlot(slot.id);
                        }
                      }}
                      className="p-6 border border-zinc-900 rounded-2xl bg-zinc-950/50 hover:border-zinc-400 transition-all duration-500 text-left group relative overflow-hidden cursor-pointer"
                    >
                      <div className="relative z-10 space-y-4">
                        <div className="flex justify-between items-center">
                          <span className="text-[10px] font-black text-zinc-700 uppercase">Slot {slot.id.toString().padStart(2, '0')}</span>
                          <div className="flex items-center gap-2">
                            {slot.gameState && (
                              <button
                                type="button"
                                onClick={(e) => { e.preventDefault(); e.stopPropagation(); deleteSave(slot.id); }}
                                className="p-1.5 text-zinc-700 hover:text-red-500 transition-colors bg-zinc-900/50 rounded-lg"
                                title="删除存档 (Delete)"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            )}
                            {slot.gameState && <Sparkles className="w-3 h-3 text-white animate-pulse" />}
                          </div>
                        </div>
                        {slot.gameState ? (
                          <div className="space-y-2">
                            <p className="text-sm font-bold text-white italic truncate">{slot.gameState.Template_Name}</p>
                            <p className="text-[10px] text-zinc-500 font-bold whitespace-normal break-words">
                              第 {slot.gameState.Day} 天 • {formatDisplayCalendar(slot.gameState)} • {formatDisplayClock(slot.gameState)}
                            </p>
                            <p className="text-[10px] text-zinc-700">{new Date(slot.timestamp).toLocaleDateString()}</p>
                          </div>
                        ) : (
                          <div className="h-12 flex items-center justify-center border border-dashed border-zinc-900 rounded-xl">
                            <p className="text-[10px] text-zinc-800 uppercase font-bold">空存档位</p>
                          </div>
                        )}
                      </div>
                      <div className="absolute inset-0 bg-gradient-to-br from-zinc-900 to-transparent opacity-0 group-hover:opacity-100 transition-opacity" />
                    </div>
                  ))}
                </div>
              </motion.div>
            )}

            {setupStep === 'select_template' && (
              <motion.div 
                key="select_template"
                initial={{ opacity: 0, x: -20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 20 }}
                className="w-full space-y-8"
              >
                <div className="flex items-center justify-between border-b border-zinc-900 pb-4">
                  <div className="flex items-center gap-4">
                    <button type="button" onClick={(e) => { e.preventDefault(); e.stopPropagation(); setSetupStep('select_slot'); }} className="text-zinc-500 hover:text-white transition-colors">
                      <X className="w-4 h-4 rotate-90" />
                    </button>
                    <h2 className="text-xs font-black uppercase tracking-widest text-zinc-500">选择剧本模板 (Slot {selectedSlotId?.toString().padStart(2, '0')})</h2>
                  </div>
                  <span className="text-[10px] text-zinc-700 uppercase font-bold">{templates.length}/{MAX_TEMPLATES} Templates</span>
                </div>
                
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {templates?.map((template, tIdx) => (
                    <div key={`template-${template.id}-${tIdx}`} className="relative group">
                      <button
                        type="button"
                        onClick={(e) => { e.preventDefault(); e.stopPropagation(); handleStartWithTemplate(template); }}
                        disabled={isLoading}
                        className="w-full p-6 border border-zinc-900 rounded-2xl bg-zinc-950/50 hover:border-zinc-400 transition-all duration-500 text-left relative overflow-hidden"
                      >
                        <div className="relative z-10 space-y-2">
                          <div className="flex justify-between items-center gap-3">
                            <h3 className="text-lg font-bold group-hover:text-white transition-colors truncate">{template.name}</h3>
                            <ChevronRight className="w-4 h-4 text-zinc-600 group-hover:text-white transition-all transform group-hover:translate-x-1 shrink-0" />
                          </div>
                          <p className="text-zinc-500 text-xs leading-relaxed line-clamp-2">{template.description}</p>
                          <p className="text-[11px] font-semibold tracking-wider text-zinc-600">
                            {(template.narrativeMode === 'event' || template.initialState?.Narrative_Mode === 'event')
                              ? `事件触发网 · ${(template.eventImmersive ?? template.initialState?.Event_Immersive) ? '完全沉浸式' : '情报辅助模式'}`
                              : '线性剧情推进'}
                          </p>
                          {(() => {
                            const mounted = getEffectiveTemplateModules(template);
                            if (mounted.length === 0) return null;
                            return (
                              <p className="text-[11px] font-medium text-emerald-400/90 truncate">
                                已挂载专属模块：{mounted.map((m) => `${m.title}（阶段${m.currentStage}）`).join('、')}
                              </p>
                            );
                          })()}
                        </div>
                        <div className="absolute inset-0 bg-gradient-to-br from-zinc-900 to-transparent opacity-0 group-hover:opacity-100 transition-opacity" />
                      </button>
                      <div className="absolute top-4 right-4 flex gap-2 z-20 opacity-0 group-hover:opacity-100 transition-opacity">
                        <button 
                          type="button"
                          onClick={(e) => { e.preventDefault(); e.stopPropagation(); handleEditTemplate(template); }}
                          className="p-2 text-zinc-700 hover:text-orange-500 transition-colors"
                          title="编辑模板 (Edit)"
                        >
                          <Edit2 className="w-3 h-3" />
                        </button>
                        {template.isCustom && (
                          <button 
                            type="button"
                            onClick={(e) => { e.preventDefault(); e.stopPropagation(); handleDeleteTemplate(e, template.id); }}
                            className="p-2 text-zinc-700 hover:text-red-500 transition-colors"
                            title="删除模板 (Delete)"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                  
                  {templates.length < MAX_TEMPLATES && (
                    <button
                      type="button"
                      onClick={(e) => { e.preventDefault(); e.stopPropagation(); setSetupStep('generate_template'); }}
                      className="p-6 border border-dashed border-zinc-900 rounded-2xl bg-zinc-950/20 hover:border-zinc-400 transition-all duration-500 text-center group flex flex-col items-center justify-center space-y-2"
                    >
                      <Sparkles className="w-6 h-6 text-zinc-700 group-hover:text-white transition-colors" />
                      <span className="text-xs font-bold text-zinc-600 group-hover:text-white transition-colors uppercase tracking-widest">生成新模板</span>
                    </button>
                  )}
                </div>

                {/* Dedicated Auxiliary Module Library Area on Template Screen */}
                <div className="pt-6 border-t border-zinc-900 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <Layers className="w-4 h-4 text-emerald-400" />
                      <h3 className="text-xs font-black uppercase tracking-widest text-zinc-300">
                        专属辅助模块专区（4 大标准原型 · 沙盘调试 / 按需挂载至任意剧本）
                      </h3>
                    </div>
                    <span className="text-[11px] text-zinc-500">
                      默认不强制绑定 · 支持四阶段渐进解锁与主剧情深度联动
                    </span>
                  </div>

                  {(() => {
                    const effectiveTargetTplId = moduleMountTemplateId || templates[0]?.id || '';
                    const targetTpl = templates.find((t) => t.id === effectiveTargetTplId);
                    const mountedIdsOnTarget = new Set(
                      targetTpl ? getEffectiveTemplateModules(targetTpl).map((m) => m.id) : []
                    );

                    const MODULE_CATALOG: Array<{
                      key: 'research' | 'stock' | 'sales' | 'meridian' | 'warfare';
                      moduleId: string;
                      title: string;
                      tag: string;
                      description: string;
                      highlights: string[];
                      accentBorder: string;
                      accentText: string;
                      accentBtn: string;
                      Icon: React.ComponentType<{ className?: string }>;
                    }> = [
                      {
                        key: 'research',
                        moduleId: 'mod_drug_research',
                        title: '药物与生物科研中心',
                        tag: '科研树 · 三维培养 · 外部数据',
                        description:
                          '含基础设施、一线研发人员（智力 / 领导力 / 研究思维培养）、研发经费、外部 JSON 关键数据导入与分销回款，以及美容 5 维 + 保健 3 阶 + 体能跨分支科研树。',
                        highlights: [
                          '多条件立项校验：前置药物 + 底层工艺 + 情报 + 设施 + 耗材 + 人员属性',
                          '支持开局锁定/仅获部分情报，随剧情事件逐步接管完整科研权能',
                        ],
                        accentBorder: 'border-emerald-500/30',
                        accentText: 'text-emerald-400',
                        accentBtn: 'bg-emerald-600 hover:bg-emerald-500',
                        Icon: FlaskConical,
                      },
                      {
                        key: 'stock',
                        moduleId: 'mod_stock_market',
                        title: '实时股票与资本交易所',
                        tag: '上市公司 · 实时消息驱动 · 信息差套利',
                        description:
                          '内置游戏世界上市公司档案、K线走势与基本面/情绪评分；公司发生实时业务变化或舆情冲击时股价即时重估，支持资金划转、买入抛售与内幕信息差低买高卖。',
                        highlights: [
                          '实时事件注入：财报超预期、监管审查、新品爆发或自定义新闻立即调价',
                          '支持解锁并兑现内幕信息差，持仓成本、浮盈与已实现盈亏实时核算',
                        ],
                        accentBorder: 'border-sky-500/30',
                        accentText: 'text-sky-400',
                        accentBtn: 'bg-sky-600 hover:bg-sky-500',
                        Icon: TrendingUp,
                      },
                      {
                        key: 'sales',
                        moduleId: 'mod_market_sales',
                        title: '商业市场销售与营销中心',
                        tag: '销售团队 · 营销策略 · 现实漏斗结算',
                        description:
                          '构建贴近现实的商业销售闭环：销售人员四维能力（说服/客情/渠道/管理）与培养、可组合营销策略、分销渠道、商品库存定价，以及按周期结算毛利与复购沉淀。',
                        highlights: [
                          '现实销售漏斗：线索触达 → 团队转化率 → 库存约束实销 → 净利与复购池',
                          '支持一键导入科研模块已完工药物作为商业新品上架销售',
                        ],
                        accentBorder: 'border-amber-500/30',
                        accentText: 'text-amber-400',
                        accentBtn: 'bg-amber-600 hover:bg-amber-500',
                        Icon: BarChart3,
                      },
                      {
                        key: 'meridian',
                        moduleId: 'mod_wuxia_meridian',
                        title: '武侠经脉与武学修炼体系',
                        tag: '真实经脉 · 混修融脉 · 外功技能双射 · 丹药奇物',
                        description:
                          '通用武侠骨架模板（无预设具体小说招式，按需导入）：含十二正经与奇经八脉图谱、耗时打坐吐纳、异脉改道、多门内功混修与融会贯通造新脉、外功升级及奇物丹药。',
                        highlights: [
                          '外功学习速度联动悟性、在修内功（含无相包容型加速）及关联外功',
                          '外功升级与人物技能栏/实际武力双射同步；丹药奇物可解锁百毒不侵/寒毒等体质',
                        ],
                        accentBorder: 'border-violet-500/30',
                        accentText: 'text-violet-400',
                        accentBtn: 'bg-violet-600 hover:bg-violet-500',
                        Icon: Activity,
                      },
                      {
                        key: 'warfare',
                        moduleId: 'mod_war_strategy',
                        title: '战争、疆域大地图与国策推演系统',
                        tag: '民/将/君权限 · 真实公里城图 · 驿道长城 · 外部列强战争',
                        description:
                          '模拟超大尺度城市与城际路网地图：区分普通人、将领、统治者（含实控度与统治力强弱）权限；支持花钱募兵练兵任将、御驾亲征、真实公里行军攻城、行军与破城抉择事件、驿道/养马场/长城、科研军工导入、将领叛变及 A/B 国外部战局推演。',
                        highlights: [
                          '真实行军速度与城际驿道加速，行军与破城触发阵前单挑、俘虏处置等写实事件',
                          '支持导入科研模块军工科技列装全军，并实时推演外部列强战争（普通民众或 C 国视角）',
                        ],
                        accentBorder: 'border-rose-500/30',
                        accentText: 'text-rose-400',
                        accentBtn: 'bg-rose-600 hover:bg-rose-500',
                        Icon: Sword,
                      },
                    ];

                    return (
                      <div className="space-y-3.5">
                        {/* Shared Target Template & Starting Stage Toolbar */}
                        <div className="p-3.5 rounded-xl bg-zinc-950/80 border border-zinc-800/90 flex flex-wrap items-center justify-between gap-3">
                          <div className="flex flex-wrap items-center gap-2.5">
                            <span className="text-[11px] font-semibold text-zinc-400 whitespace-nowrap">
                              目标剧本：
                            </span>
                            <select
                              value={effectiveTargetTplId}
                              onChange={(e) => {
                                setModuleMountTemplateId(e.target.value);
                                setModuleMountNotice(null);
                              }}
                              className="px-3 py-1.5 rounded-lg bg-zinc-900 border border-zinc-800 text-xs text-zinc-100 focus:outline-none focus:border-emerald-500 max-w-[230px]"
                            >
                              {templates.map((t) => (
                                <option key={t.id} value={t.id}>
                                  {t.name}
                                </option>
                              ))}
                            </select>
                            <span className="text-[11px] font-semibold text-zinc-400 whitespace-nowrap">
                              挂载开局阶段：
                            </span>
                            <select
                              value={moduleMountStartStage}
                              onChange={(e) =>
                                setModuleMountStartStage(Number(e.target.value) as 0 | 1 | 2 | 3 | 4)
                              }
                              className="px-3 py-1.5 rounded-lg bg-zinc-900 border border-zinc-800 text-xs text-zinc-100 focus:outline-none focus:border-emerald-500 max-w-[240px]"
                            >
                              <option value={0}>阶段 0 · 未解锁（需剧情触发）</option>
                              <option value={1}>阶段 1 · 初步接触 / 部分权能</option>
                              <option value={2}>阶段 2 · 正式启用 / 核心实操</option>
                              <option value={3}>阶段 3 · 进阶权能 / 深度体系</option>
                              <option value={4}>阶段 4 · 完全掌控 / 终阶开放</option>
                            </select>
                          </div>
                          <span className="text-[11px] font-mono tabular-nums text-zinc-500">
                            当前剧本已挂载 {mountedIdsOnTarget.size} 个模块
                          </span>
                        </div>

                        {moduleMountNotice && (
                          <p className="text-xs text-emerald-400 bg-emerald-950/30 border border-emerald-500/30 rounded-lg px-3.5 py-2">
                            {moduleMountNotice}
                          </p>
                        )}

                        {/* 2x2 Prototype Grid */}
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          {MODULE_CATALOG.map((item) => {
                            const IconComp = item.Icon;
                            const isMounted = mountedIdsOnTarget.has(item.moduleId);
                            return (
                              <div
                                key={item.key}
                                className={`p-4 rounded-2xl bg-zinc-950/80 border ${item.accentBorder} flex flex-col justify-between gap-3.5`}
                              >
                                <div className="space-y-2">
                                  <div className="flex items-start justify-between gap-2">
                                    <div className="flex items-center gap-2 min-w-0">
                                      <IconComp className={`w-4 h-4 ${item.accentText} shrink-0`} />
                                      <h4 className="text-sm font-bold text-white truncate">
                                        {item.title}
                                      </h4>
                                    </div>
                                    <span
                                      className={`text-[11px] font-mono whitespace-nowrap ${
                                        isMounted ? 'text-emerald-400' : 'text-zinc-500'
                                      }`}
                                    >
                                      {isMounted ? '已挂载' : '未挂载'}
                                    </span>
                                  </div>
                                  <p className={`text-[11px] font-medium ${item.accentText}`}>
                                    {item.tag}
                                  </p>
                                  <p className="text-xs text-zinc-400 leading-relaxed">
                                    {item.description}
                                  </p>
                                  <div className="space-y-1 pt-1.5 border-t border-zinc-900">
                                    {item.highlights.map((h, idx) => (
                                      <p key={idx} className="text-[11px] text-zinc-500 leading-snug">
                                        · {h}
                                      </p>
                                    ))}
                                  </div>
                                </div>

                                <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-zinc-900">
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.preventDefault();
                                      e.stopPropagation();
                                      setActiveSandboxModuleKey(item.key);
                                    }}
                                    className={`px-3 py-1.5 rounded-lg ${item.accentBtn} text-xs font-bold text-white whitespace-nowrap inline-flex items-center gap-1.5 transition-colors`}
                                  >
                                    <IconComp className="w-3.5 h-3.5" />
                                    沙盘预览与调试
                                  </button>
                                  <div className="flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      disabled={!effectiveTargetTplId}
                                      onClick={(e) => {
                                        e.preventDefault();
                                        e.stopPropagation();
                                        handleMountPrototypeToTemplate(
                                          effectiveTargetTplId,
                                          item.key,
                                          moduleMountStartStage
                                        );
                                      }}
                                      className="px-3 py-1.5 rounded-lg bg-zinc-100 hover:bg-white text-black text-xs font-bold whitespace-nowrap transition-colors"
                                    >
                                      {isMounted ? '更新阶段' : '挂载到此模板'}
                                    </button>
                                    {isMounted && (
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.preventDefault();
                                          e.stopPropagation();
                                          handleUnmountModuleFromTemplate(
                                            effectiveTargetTplId,
                                            item.moduleId
                                          );
                                        }}
                                        className="px-2.5 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-xs text-rose-400 whitespace-nowrap transition-colors"
                                      >
                                        卸载
                                      </button>
                                    )}
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })()}
                </div>

                {/* Universal Auxiliary Module Interactive Sandbox Preview Modal */}
                {activeSandboxModuleKey && (() => {
                  const activeMod = sandboxModules[activeSandboxModuleKey];
                  const sandboxMeta: Record<
                    'research' | 'stock' | 'sales' | 'meridian' | 'warfare',
                    {
                      subtitle: string;
                      accentText: string;
                      stageLabels: Record<number, string>;
                      resetFactory: () => WorldAuxiliaryModule;
                      Icon: React.ComponentType<{ className?: string }>;
                    }
                  > = {
                    research: {
                      subtitle:
                        '自由切换权限阶段（0~4）、培养研究员三维属性、导入外部 JSON 数据包、体验美容 5 维与体能跨分支研发树',
                      accentText: 'text-emerald-400',
                      stageLabels: RESEARCH_STAGE_LABELS,
                      resetFactory: () => createDrugResearchModulePrototype(1),
                      Icon: FlaskConical,
                    },
                    stock: {
                      subtitle:
                        '体验上市公司实时消息调价、信息差线索解锁与兑现、资金划转、买入/抛售与组合收益核算',
                      accentText: 'text-sky-400',
                      stageLabels: STOCK_STAGE_LABELS,
                      resetFactory: () => createStockMarketModulePrototype(2),
                      Icon: TrendingUp,
                    },
                    sales: {
                      subtitle:
                        '体验销售团队四维培养、现实营销策略组合、渠道开拓、备货调价与多维度漏斗周期结算',
                      accentText: 'text-amber-400',
                      stageLabels: SALES_STAGE_LABELS,
                      resetFactory: () => createMarketSalesModulePrototype(2),
                      Icon: BarChart3,
                    },
                    meridian: {
                      subtitle:
                        '体验十二正经与奇经八脉打坐贯通、异脉改道、多内功混修与融会贯通新脉、外功学习与丹药奇物（纯模板槽位）',
                      accentText: 'text-violet-400',
                      stageLabels: MERIDIAN_STAGE_LABELS,
                      resetFactory: () => createWuxiaMeridianModulePrototype(2),
                      Icon: Activity,
                    },
                    warfare: {
                      subtitle:
                        '自由切换普通民众/统兵将领/政权统治者权限与实控度，体验大地图城际真实公里行军、驿道长城、破城处置与外部列强战争',
                      accentText: 'text-rose-400',
                      stageLabels: WARFARE_STAGE_LABELS,
                      resetFactory: () => createWarfareModulePrototype(3),
                      Icon: Sword,
                    },
                  };
                  const meta = sandboxMeta[activeSandboxModuleKey];
                  const HeaderIcon = meta.Icon;

                  const handleSandboxUpdate = (nextMod: WorldAuxiliaryModule) => {
                    setSandboxModules((prev) => ({
                      ...prev,
                      [activeSandboxModuleKey]: nextMod,
                    }));
                  };

                  return (
                    <div
                      className="fixed inset-0 z-50 flex items-center justify-center p-4 md:p-6 bg-black/85 backdrop-blur-md"
                      onClick={() => setActiveSandboxModuleKey(null)}
                    >
                      <div
                        className="w-full max-w-6xl max-h-[90vh] bg-zinc-950 border border-zinc-800 rounded-2xl flex flex-col overflow-hidden shadow-2xl"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="px-6 py-4 border-b border-zinc-900 flex flex-wrap items-center justify-between gap-3">
                          <div className="flex items-center gap-3 min-w-0">
                            <HeaderIcon className={`w-4 h-4 ${meta.accentText} shrink-0`} />
                            <div className="min-w-0">
                              <h3 className="text-sm font-bold text-white truncate">
                                {activeMod.title} · 沙盘预览与机制调试台
                              </h3>
                              <p className="text-[11px] text-zinc-500">
                                {meta.subtitle}
                              </p>
                            </div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() =>
                                setSandboxModules((prev) => ({
                                  ...prev,
                                  [activeSandboxModuleKey]: meta.resetFactory(),
                                }))
                              }
                              className="px-3 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-xs text-zinc-300 whitespace-nowrap"
                            >
                              重置沙盘
                            </button>
                            <button
                              type="button"
                              onClick={() => setActiveSandboxModuleKey(null)}
                              className="p-2 rounded-lg text-zinc-500 hover:text-white hover:bg-zinc-900 transition-colors"
                              aria-label="关闭"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                        <div className="flex-1 overflow-y-auto p-6 custom-scrollbar">
                          {activeSandboxModuleKey === 'research' && (
                            <ResearchModulePanel
                              module={activeMod}
                              isSandbox={true}
                              onChangeModule={(nextMod) => handleSandboxUpdate(nextMod)}
                            />
                          )}
                          {activeSandboxModuleKey === 'stock' && (
                            <StockMarketModulePanel
                              module={activeMod}
                              isSandbox={true}
                              onChangeModule={(nextMod) => handleSandboxUpdate(nextMod)}
                            />
                          )}
                          {activeSandboxModuleKey === 'sales' && (
                            <MarketSalesModulePanel
                              module={activeMod}
                              isSandbox={true}
                              onChangeModule={(nextMod) => handleSandboxUpdate(nextMod)}
                            />
                          )}
                          {activeSandboxModuleKey === 'meridian' && (
                            <WuxiaMeridianModulePanel
                              module={activeMod}
                              isSandbox={true}
                              onChangeModule={(nextMod) => handleSandboxUpdate(nextMod)}
                            />
                          )}
                          {activeSandboxModuleKey === 'warfare' && (
                            <WarfareModulePanel
                              module={activeMod}
                              researchModule={sandboxModules.research}
                              isSandbox={true}
                              onChangeModule={(nextMod) => handleSandboxUpdate(nextMod)}
                            />
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })()}
              </motion.div>
            )}

            {setupStep === 'generate_template' && (
              <motion.div 
                key="generate_template"
                initial={{ opacity: 0, x: -20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 20 }}
                className="max-w-2xl mx-auto space-y-8"
              >
                <div className="flex items-center justify-between border-b border-zinc-900 pb-4">
                  <div className="flex items-center gap-4">
                    <button type="button" onClick={(e) => { e.preventDefault(); e.stopPropagation(); handleCancelGeneration(); }} className="text-zinc-500 hover:text-white transition-colors">
                      <X className="w-4 h-4 rotate-90" />
                    </button>
                    <h2 className="text-xs font-black uppercase tracking-widest text-zinc-500">AI 剧本生成器</h2>
                  </div>
                  <div className="flex bg-zinc-900 p-1 rounded-xl">
                    <button 
                      type="button"
                      onClick={(e) => { e.preventDefault(); e.stopPropagation(); setGenerationMode('custom'); }}
                      className={cn(
                        "px-4 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-widest transition-all",
                        generationMode === 'custom' ? "bg-white text-black" : "text-zinc-500 hover:text-white"
                      )}
                    >
                      完全自定义
                    </button>
                    <button 
                      type="button"
                      onClick={(e) => { e.preventDefault(); e.stopPropagation(); setGenerationMode('novel'); }}
                      className={cn(
                        "px-4 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-widest transition-all",
                        generationMode === 'novel' ? "bg-white text-black" : "text-zinc-500 hover:text-white"
                      )}
                    >
                      小说改编 (联网)
                    </button>
                  </div>
                </div>

                <div className="space-y-6">
                  {generationMode === 'novel' && (
                    <div className="grid grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <label className="text-[10px] uppercase font-bold text-zinc-600 tracking-widest">小说名称</label>
                        <input 
                          type="text"
                          placeholder="例如：斗罗大陆"
                          className="w-full bg-zinc-950 border border-zinc-900 rounded-xl p-4 focus:border-zinc-400 outline-none text-sm transition-all"
                          value={novelName}
                          onChange={(e) => setNovelName(e.target.value)}
                        />
                      </div>
                      <div className="space-y-2">
                        <label className="text-[10px] uppercase font-bold text-zinc-600 tracking-widest">目前章节</label>
                        <input 
                          type="text"
                          placeholder="例如：第100章"
                          className="w-full bg-zinc-950 border border-zinc-900 rounded-xl p-4 focus:border-zinc-400 outline-none text-sm transition-all"
                          value={novelChapter}
                          onChange={(e) => setNovelChapter(e.target.value)}
                        />
                      </div>
                    </div>
                  )}

                  <div className="space-y-4">
                    <p className="text-sm text-zinc-400 leading-relaxed">
                      {generationMode === 'custom' 
                        ? "描述你想要的剧本背景、人物设定或核心冲突。AI 将为你生成一个完整的初始模板。"
                        : "输入小说信息，AI 将上网查询对应数据并结合你的补充描述生成模板。"}
                    </p>
                    <textarea 
                      placeholder={generationMode === 'custom' 
                        ? "例如：一个发生在未来都市的侦探故事，四位女角色分别是我的助手、神秘委托人、竞争对手和黑帮大姐头..."
                        : "补充描述（可选）：例如希望加入原创角色，或者侧重描写某段剧情..."}
                      className="w-full bg-zinc-950 border border-zinc-900 rounded-2xl p-6 focus:border-zinc-400 outline-none text-sm resize-none h-40 transition-all"
                      value={customPrompt}
                      onChange={(e) => setCustomPrompt(e.target.value)}
                    />
                  </div>

                  <div className="space-y-4 p-4 bg-zinc-950 border border-zinc-900 rounded-2xl">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-[10px] uppercase font-bold text-zinc-500 tracking-widest flex items-center gap-2">
                        <Network className="w-3.5 h-3.5 text-emerald-400" />
                        <span>叙事推进引擎 (Narrative Engine)</span>
                      </label>
                      <span className="text-[10px] font-bold text-zinc-400 whitespace-nowrap shrink-0">
                        {templateNarrativeMode === 'event' ? '树网因果触发' : '线性主线推进'}
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <button
                        type="button"
                        onClick={(e) => { e.preventDefault(); e.stopPropagation(); soundManager.playClick(); setTemplateNarrativeMode('linear'); }}
                        className={cn(
                          "p-3.5 rounded-xl border text-left transition-all space-y-1",
                          templateNarrativeMode === 'linear'
                            ? "bg-white text-black border-white"
                            : "bg-zinc-900/50 border-zinc-800 text-zinc-400 hover:text-white hover:border-zinc-700"
                        )}
                      >
                        <p className="text-xs font-black tracking-wide">线性剧情模式</p>
                        <p className={cn("text-[11px] leading-snug", templateNarrativeMode === 'linear' ? "text-zinc-700" : "text-zinc-500")}>
                          生成万字大纲与约100条连续剧情节点，可随时开启剧情模式按主线推进。
                        </p>
                      </button>
                      <button
                        type="button"
                        onClick={(e) => { e.preventDefault(); e.stopPropagation(); soundManager.playClick(); setTemplateNarrativeMode('event'); }}
                        className={cn(
                          "p-3.5 rounded-xl border text-left transition-all space-y-1",
                          templateNarrativeMode === 'event'
                            ? "bg-white text-black border-white"
                            : "bg-zinc-900/50 border-zinc-800 text-zinc-400 hover:text-white hover:border-zinc-700"
                        )}
                      >
                        <p className="text-xs font-black tracking-wide">事件触发网模式</p>
                        <p className={cn("text-[11px] leading-snug", templateNarrativeMode === 'event' ? "text-zinc-700" : "text-zinc-500")}>
                          构建世界观与最高120个因果事件，支持多条件门控、互斥支线与黑化/第二主线。
                        </p>
                      </button>
                    </div>

                    {templateNarrativeMode === 'event' && (
                      <div className="pt-3 border-t border-zinc-900 space-y-4">
                        <div className="space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[10px] uppercase font-bold text-emerald-400 tracking-widest flex items-center gap-1.5">
                              <Network className="w-3 h-3" />
                              初始事件规模上限（最高支持 120 条因果事件）
                            </span>
                            <span className="text-[11px] font-bold text-emerald-300 tabular-nums">
                              目标约 {templateTargetEvents} 条
                            </span>
                          </div>
                          <div className="grid grid-cols-4 gap-2">
                            {[
                              { count: 45, label: '45 条 · 精简' },
                              { count: 65, label: '65 条 · 标准' },
                              { count: 90, label: '90 条 · 丰富' },
                              { count: 120, label: '120 条 · 上限' },
                            ].map((opt) => {
                              const active = templateTargetEvents === opt.count;
                              return (
                                <button
                                  key={opt.count}
                                  type="button"
                                  onClick={(e) => {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    soundManager.playClick();
                                    setTemplateTargetEvents(opt.count);
                                  }}
                                  className={cn(
                                    "py-2 px-2 rounded-xl text-[11px] font-bold border transition-all text-center",
                                    active
                                      ? "bg-emerald-500/20 border-emerald-500/60 text-emerald-200"
                                      : "bg-zinc-900/50 border-zinc-800 text-zinc-400 hover:text-white hover:border-zinc-700"
                                  )}
                                >
                                  {opt.label}
                                </button>
                              );
                            })}
                          </div>
                          <p className="text-[11px] text-zinc-500 leading-snug">
                            分批构建主线、角色弧光、复合条件门控与互斥支线；在设定或预设事件中指定特殊世界线（如「武侠黑化路线」）时将自动构筑完整专属分支链。
                          </p>
                        </div>

                        <div className="space-y-2.5 pt-3 border-t border-zinc-900/80">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[10px] uppercase font-bold text-amber-400 tracking-widest flex items-center gap-1.5">
                              <Lock className="w-3 h-3" />
                              沉浸式信息透明度（开局后永久锁定，无法修改）
                            </span>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <button
                              type="button"
                              onClick={(e) => { e.preventDefault(); e.stopPropagation(); soundManager.playClick(); setTemplateEventImmersive(false); }}
                              className={cn(
                                "p-3 rounded-xl border text-left transition-all space-y-1",
                                !templateEventImmersive
                                  ? "bg-emerald-500/15 border-emerald-500/60 text-emerald-200"
                                  : "bg-zinc-900/40 border-zinc-800 text-zinc-400 hover:text-zinc-200"
                              )}
                            >
                              <div className="flex items-center gap-1.5 text-xs font-bold">
                                <Eye className="w-3.5 h-3.5" />
                                <span>情报辅助模式</span>
                              </div>
                              <p className="text-[11px] text-zinc-400 leading-snug">
                                可在侧边栏查看已浮现的前兆线索、触发条件、互斥分支与废除历史。
                              </p>
                            </button>
                            <button
                              type="button"
                              onClick={(e) => { e.preventDefault(); e.stopPropagation(); soundManager.playClick(); setTemplateEventImmersive(true); }}
                              className={cn(
                                "p-3 rounded-xl border text-left transition-all space-y-1",
                                templateEventImmersive
                                  ? "bg-amber-500/15 border-amber-500/60 text-amber-200"
                                  : "bg-zinc-900/40 border-zinc-800 text-zinc-400 hover:text-zinc-200"
                              )}
                            >
                              <div className="flex items-center gap-1.5 text-xs font-bold">
                                <Lock className="w-3.5 h-3.5" />
                                <span>完全沉浸式</span>
                              </div>
                              <p className="text-[11px] text-zinc-400 leading-snug">
                                隐藏所有未来事件与前置提示，仅显示世界观与已发生事件历史。
                              </p>
                            </button>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="space-y-3 p-4 bg-zinc-950 border border-zinc-900 rounded-2xl">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-[10px] uppercase font-bold text-zinc-500 tracking-widest flex items-center gap-2">
                        <Compass className="w-3.5 h-3.5 text-sky-400" />
                        <span>个性化三维地图设定（可选）</span>
                      </label>
                      <span className="text-[10px] font-bold text-sky-400/90 whitespace-nowrap shrink-0">
                        专属地图生成环节
                      </span>
                    </div>
                    <textarea
                      value={templateMapPrompt}
                      onChange={(e) => setTemplateMapPrompt(e.target.value)}
                      rows={3}
                      placeholder="描述你想要的地理板块、方位布局、势力地盘或核心建筑地标（可选）。例如：北面是青云宗主峰与后山禁地，东面为临湖商业坊市与沈氏茶楼，西郊是废弃古庙与黑市码头；AI 将据此先生成专属三维地图，并让后续事件自然锚定在这些地点上。"
                      className="w-full bg-black/50 border border-zinc-800 focus:border-sky-500/60 rounded-xl p-3.5 text-xs text-zinc-200 placeholder:text-zinc-600 outline-none resize-y transition-all leading-relaxed"
                    />
                  </div>

                  <div className="space-y-3 p-4 bg-zinc-950 border border-zinc-900 rounded-2xl">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-[10px] uppercase font-bold text-zinc-500 tracking-widest flex items-center gap-2">
                        <Sword className="w-3.5 h-3.5 text-amber-400" />
                        <span>武力值体系名称（随世界观自适应）</span>
                      </label>
                      <span className="text-[10px] font-bold text-amber-400/90 whitespace-nowrap shrink-0">
                        {templatePowerSystemName.trim() || '自动按世界观判定'}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {[
                        { value: '', label: '自动判定' },
                        { value: '魂力', label: '魂力 (斗罗)' },
                        { value: '内力', label: '内力 (武侠)' },
                        { value: '灵气', label: '灵气 (修仙)' },
                        { value: '魔力', label: '魔力 (奇幻)' },
                        { value: '异能', label: '异能 (都市超凡)' },
                        { value: '体质', label: '体质 (现实世界)' },
                      ].map((preset) => {
                        const active = templatePowerSystemName.trim() === preset.value;
                        return (
                          <button
                            key={preset.label}
                            type="button"
                            onClick={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              soundManager.playClick();
                              setTemplatePowerSystemName(preset.value);
                            }}
                            className={cn(
                              "px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition-all",
                              active
                                ? "bg-amber-500/20 border-amber-500/60 text-amber-200"
                                : "bg-zinc-900/50 border-zinc-800 text-zinc-400 hover:text-white hover:border-zinc-700"
                            )}
                          >
                            {preset.label}
                          </button>
                        );
                      })}
                    </div>
                    <input
                      type="text"
                      value={templatePowerSystemName}
                      onChange={(e) => setTemplatePowerSystemName(e.target.value)}
                      placeholder="留空自动识别（斗罗→魂力、武侠→内力、修仙→灵气、现实→体质），或直接输入自定义名称..."
                      className="w-full bg-black/50 border border-zinc-800 focus:border-amber-500/60 rounded-xl px-3.5 py-2.5 text-xs text-zinc-200 placeholder:text-zinc-600 outline-none transition-all"
                    />
                    <p className="text-[11px] text-zinc-500 leading-snug">
                      开局将为主角与全部可攻略角色分配贴合该体系的初始武力值与去重技能；现实世界（体质）将自动启用低频修正，仅在健身、防身/校园霸凌或特殊药剂事件中适度触发。
                    </p>
                  </div>

                  <div className="space-y-2">
                    <label className="text-[10px] uppercase font-bold text-zinc-600 tracking-widest">
                      {templateNarrativeMode === 'event' ? '预设关键事件 / 专属支线与第二主线要求 (可选)' : '预设剧情 (剧情模式内容)'}
                    </label>
                    <textarea 
                      placeholder={templateNarrativeMode === 'event'
                        ? "在此输入希望注入事件网的关键事件、多条件伏笔或专属支线/第二主线要求（例如：加入武侠黑化路线、某角色互斥支线），每行一个。留空则由 AI 自动构筑最多 120 条因果事件网。"
                        : "在此输入预设剧情点，每行一个。AI 将以此作为剧情模式的追踪内容。如果为空，AI 将自动生成约 100 条剧情。"}
                      className="w-full bg-zinc-950 border border-zinc-900 rounded-2xl p-6 focus:border-zinc-400 outline-none text-sm resize-none h-40 transition-all"
                      value={presetPlot}
                      onChange={(e) => setPresetPlot(e.target.value)}
                    />
                  </div>

                  <div className="space-y-3 p-4 bg-zinc-950 border border-zinc-900 rounded-2xl">
                    <div className="flex items-center justify-between">
                      <label className="text-[10px] uppercase font-bold text-zinc-500 tracking-widest flex items-center gap-2">
                        <FileText className="w-3.5 h-3.5 text-amber-400" />
                        <span>文风设定与提示词 (Writing Style)</span>
                      </label>
                      <span className="text-[10px] font-bold text-amber-400">{writingStyle || '自然写实'}</span>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {['自然写实', '轻松日常', '经典武侠', '细腻言情', '冷峻悬疑', '古风雅致', '自定义'].map((styleName) => {
                        const active = (writingStyle || '自然写实') === styleName;
                        return (
                          <button
                            key={styleName}
                            type="button"
                            onClick={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              soundManager.playClick();
                              setWritingStyle(styleName);
                            }}
                            className={cn(
                              "px-3 py-1.5 rounded-xl text-xs font-bold border transition-all",
                              active
                                ? "bg-amber-500/20 border-amber-500/60 text-amber-300"
                                : "bg-zinc-900/60 border-zinc-800 text-zinc-500 hover:text-zinc-200 hover:border-zinc-700"
                            )}
                          >
                            {styleName}
                          </button>
                        );
                      })}
                    </div>
                    <textarea
                      value={customWritingStyle}
                      onChange={(e) => setCustomWritingStyle(e.target.value)}
                      rows={2}
                      placeholder="自定义文风提示词（可选，例如：生活化短句、白描对话、杜绝故作高深的说教）..."
                      className="w-full bg-black/50 border border-zinc-800 focus:border-amber-500/60 rounded-xl p-3 text-xs text-zinc-200 placeholder:text-zinc-600 outline-none resize-y transition-all"
                    />
                  </div>

                  <div className="flex items-center justify-between p-4 bg-zinc-950 border border-zinc-900 rounded-2xl">
                    <div className="flex items-center gap-3">
                      <div className={cn("p-2 rounded-xl", realityMode ? "bg-white text-black" : "bg-zinc-900 text-zinc-500")}>
                        <Activity className="w-4 h-4" />
                      </div>
                      <div>
                        <p className="text-xs font-bold text-white uppercase tracking-widest">现实模式 (Reality Mode)</p>
                        <p className="text-[10px] text-zinc-500">更真实、更慢的好感度变化与关系描写</p>
                      </div>
                    </div>
                    <button 
                      type="button"
                      onClick={(e) => { e.preventDefault(); e.stopPropagation(); soundManager.playClick(); setRealityMode(!realityMode); }}
                      className={cn(
                        "w-12 h-6 rounded-full transition-all relative",
                        realityMode ? "bg-white" : "bg-zinc-800"
                      )}
                    >
                      <div className={cn(
                        "absolute top-1 w-4 h-4 rounded-full transition-all",
                        realityMode ? "right-1 bg-black" : "left-1 bg-zinc-500"
                      )} />
                    </button>
                  </div>
                  
                  <div className="flex gap-4">
                    <button 
                      type="button"
                      onClick={(e) => { e.preventDefault(); e.stopPropagation(); handleCancelGeneration(); }}
                      className="flex-1 py-4 border border-zinc-900 text-zinc-500 font-black uppercase tracking-widest rounded-2xl hover:bg-zinc-900 transition-all"
                    >
                      取消返回
                    </button>
                    <button 
                      type="button"
                      onClick={(e) => { e.preventDefault(); e.stopPropagation(); handleCreateTemplate(); }}
                      disabled={isLoading || (generationMode === 'custom' && !customPrompt.trim()) || (generationMode === 'novel' && (!novelName.trim() || !novelChapter.trim()))}
                      className="flex-[2] py-4 bg-white text-black font-black uppercase tracking-widest rounded-2xl hover:bg-zinc-200 transition-all disabled:opacity-50 flex items-center justify-center gap-3"
                    >
                      {isLoading ? (
                        <>
                          <div className="w-4 h-4 border-2 border-black border-t-transparent rounded-full animate-spin" />
                          <span>正在编织命运...</span>
                        </>
                      ) : (
                        <>
                          <Sparkles className="w-4 h-4" />
                          <span>生成并进入模板确认</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {/* Loading Overlay */}
                <AnimatePresence>
                  {isLoading && (
                    <motion.div 
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      className="absolute inset-0 z-50 bg-black/90 backdrop-blur-2xl flex flex-col items-center justify-center p-8 text-center rounded-3xl"
                    >
                      <div className="relative w-32 h-32 mb-10">
                        <motion.div 
                          animate={{ rotate: 360 }}
                          transition={{ duration: 4, repeat: Infinity, ease: "linear" }}
                          className="absolute inset-0 border-t-2 border-r-2 border-white/10 rounded-full"
                        />
                        <motion.div 
                          animate={{ rotate: -360 }}
                          transition={{ duration: 2, repeat: Infinity, ease: "linear" }}
                          className="absolute inset-4 border-b-2 border-l-2 border-white/30 rounded-full"
                        />
                        <div className="absolute inset-0 flex items-center justify-center">
                          <Sparkles className="w-8 h-8 text-white animate-pulse" />
                        </div>
                      </div>
                      
                      <div className="space-y-6 max-w-md w-full">
                        <div className="space-y-2">
                          <h3 className="text-xl font-black text-white uppercase tracking-[0.2em]">
                            {generationProgress.stage || '正在生成剧本...'}
                          </h3>
                          <p className="text-[10px] text-white/40 font-black uppercase tracking-widest">
                            AI 正在按部就班地构建您的世界
                          </p>
                        </div>
                        
                        {generationProgress.percent > 0 && (
                          <div className="space-y-3">
                            <div className="w-full h-1 bg-white/5 rounded-full overflow-hidden">
                              <motion.div 
                                initial={{ width: 0 }}
                                animate={{ width: `${generationProgress.percent}%` }}
                                className="h-full bg-white shadow-[0_0_15px_rgba(255,255,255,0.5)]"
                              />
                            </div>
                            <div className="flex justify-between text-[10px] font-black text-white/30 uppercase tracking-widest">
                              <span>Generation Progress</span>
                              <span>{Math.round(generationProgress.percent)}%</span>
                            </div>
                          </div>
                        )}

                        <div className="pt-8">
                          <button 
                            onClick={stopGeneration}
                            className="px-8 py-2.5 border border-white/10 rounded-full text-[10px] font-black text-white/30 hover:text-white hover:border-white/40 transition-all uppercase tracking-widest"
                          >
                            取消生成 (Cancel)
                          </button>
                        </div>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </motion.div>
            )}
          </AnimatePresence>

          {error && (
            <motion.div 
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className="p-6 border border-red-900/50 bg-red-950/20 rounded-2xl space-y-4"
            >
              <div className="flex items-center gap-2 text-red-500">
                <Shield className="w-4 h-4" />
                <span className="text-xs font-black uppercase tracking-widest">生成失败 (Generation Failed)</span>
              </div>
              <div className="text-sm text-zinc-400 leading-relaxed">
                {typeof error === 'string' ? error : '发生未知错误，请重试。'}
              </div>
              <button 
                type="button"
                onClick={() => setError(null)}
                className="text-[10px] uppercase font-bold text-zinc-500 hover:text-white transition-colors underline underline-offset-4"
              >
                清除错误并重试
              </button>
            </motion.div>
          )}
        </motion.div>
        <AnimatePresence>
          {showTemplateEditor && tempTemplate && (
            <div className="relative z-[120]">
              <TemplateEditor 
                template={tempTemplate}
                onSave={handleSaveTemplate}
                apiConfig={apiConfig}
                onApiConfigChange={handleApiConfigChange}
                onCancel={() => {
                  setShowTemplateEditor(false);
                  setTempTemplate(null);
                  setSetupStep('select_template');
                }}
              />
            </div>
          )}
        </AnimatePresence>
      </div>
    );
  }

  return (
    <div className="min-h-[100dvh] bg-[#050505] text-zinc-200 flex flex-col md:flex-row font-sans selection:bg-white selection:text-black overflow-x-hidden touch-manipulation">
      {/* Mobile Sidebar Toggle */}
      <div className="md:hidden fixed bottom-6 right-6 z-[60] flex flex-col gap-3">
        <button 
          type="button"
          onClick={(e) => { e.preventDefault(); e.stopPropagation(); setIsSidebarOpen(!isSidebarOpen); }}
          className="w-12 h-12 bg-white text-black rounded-full shadow-2xl flex items-center justify-center transition-transform active:scale-90"
        >
          {isSidebarOpen ? <X className="w-6 h-6" /> : <User className="w-6 h-6" />}
        </button>
      </div>

      {/* Network Status Indicator */}
      <div className="fixed top-4 right-4 z-[100] flex items-center gap-2 px-3 py-1.5 bg-black/50 backdrop-blur-md border border-zinc-900 rounded-full shadow-2xl pointer-events-none">
        <div className={cn(
          "w-1.5 h-1.5 rounded-full transition-all duration-500",
          isOnline ? "bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.5)]" : "bg-red-500 shadow-[0_0_8px_rgba(239,68,68,0.5)] animate-pulse"
        )} />
        <span className="text-[10px] font-black uppercase tracking-widest text-zinc-500">
          {isOnline ? 'Online' : 'Offline'}
        </span>
      </div>
      {/* Sidebar - Stats */}
      <aside className={cn(
        "fixed inset-0 z-50 bg-[#050505] md:relative md:inset-auto md:z-auto md:flex",
        "w-full md:w-80 border-b md:border-b-0 md:border-r border-zinc-900 p-6 space-y-8 overflow-y-auto max-h-[100dvh] transition-transform duration-500",
        isSidebarOpen ? "translate-x-0" : "-translate-x-full md:translate-x-0",
        !isSidebarOpen && "hidden md:block"
      )}>
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-black uppercase tracking-widest text-zinc-500">Status</h2>
          <div className="flex gap-2">
            <button 
              type="button"
              onClick={(e) => { e.preventDefault(); e.stopPropagation(); soundManager.playClick(); setShowSaveLoad(true); }} 
              className="p-2 hover:bg-zinc-900 rounded-full transition-colors"
              title="Save/Load"
            >
              <Save className="w-4 h-4" />
            </button>
            <button 
              type="button"
              onClick={(e) => { e.preventDefault(); e.stopPropagation(); soundManager.playClick(); setShowRelationTable(true); }} 
              className="p-2 hover:bg-zinc-900 rounded-full transition-colors"
              title="Relationship Table"
            >
              <TableIcon className="w-4 h-4" />
            </button>
            <button 
              type="button"
              onClick={(e) => { e.preventDefault(); e.stopPropagation(); soundManager.playClick(); setShowGallery(true); }} 
              className="p-2 hover:bg-zinc-900 rounded-full transition-colors"
              title="Gallery"
            >
              <ImageIcon className="w-4 h-4" />
            </button>
            <button 
              type="button"
              onClick={(e) => { e.preventDefault(); e.stopPropagation(); soundManager.playClick(); setShowApiSettings(true); }} 
              className="p-2 hover:bg-zinc-900 rounded-full transition-colors text-indigo-400 hover:text-indigo-300"
              title="API Settings"
            >
              <Zap className="w-4 h-4" />
            </button>
            <button 
              type="button"
              onClick={(e) => { e.preventDefault(); e.stopPropagation(); soundManager.playClick(); setShowChronicles(true); }} 
              className="p-2 hover:bg-zinc-900 rounded-full transition-colors"
              title="Chronicles"
            >
              <ScrollText className="w-4 h-4" />
            </button>
            <button 
              type="button"
              onClick={(e) => { e.preventDefault(); e.stopPropagation(); soundManager.playClick(); setShowWorldMapModal(true); }} 
              className="p-2 hover:bg-zinc-900 rounded-full transition-colors text-sky-400 hover:text-sky-300"
              title="3D 世界地图 (World Map)"
            >
              <Compass className="w-4 h-4" />
            </button>
            <button 
              type="button"
              onClick={(e) => { e.preventDefault(); e.stopPropagation(); soundManager.playClick(); setShowSettlementArchive(true); }} 
              className="p-2 hover:bg-zinc-900 rounded-full transition-colors text-emerald-400 hover:text-emerald-300"
              title="Settlement Archives"
            >
              <FileText className="w-4 h-4" />
            </button>
            <button 
              type="button"
              onClick={(e) => { e.preventDefault(); e.stopPropagation(); resetGame(); }} 
              className="p-2 hover:bg-zinc-900 rounded-full transition-colors text-zinc-500 hover:text-white"
              title="Return to Main Menu"
            >
              <Home className="w-4 h-4" />
            </button>
            <button 
              type="button"
              onClick={(e) => { 
                e.preventDefault(); 
                e.stopPropagation(); 
                soundManager.playClick();
                setIsSetup(true);
                setSetupStep('select_template');
              }} 
              className="p-2 hover:bg-zinc-900 rounded-full transition-colors text-amber-500 hover:text-amber-400"
              title="New Template (Jump to Selection)"
            >
              <PlusSquare className="w-4 h-4" />
            </button>
          </div>
        </div>

        {gameState && (
          <div className="space-y-8">
            {/* Template Info */}
            {gameState.Template_Name && (
              <div className="p-3 border border-zinc-900 rounded-xl bg-zinc-950/50">
                <p className="text-[10px] text-zinc-600 uppercase font-bold mb-1">Current Scenario</p>
                <p className="text-sm font-bold text-white italic">{gameState.Template_Name}</p>
              </div>
            )}

            {/* Mode Toggles */}
            <div className="grid grid-cols-1 gap-3">
              {/* Heartbeat Mode Toggle */}
              <div className="p-3 border border-zinc-900 rounded-xl bg-zinc-950/50 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-zinc-500">
                    <Activity className={cn("w-3 h-3", heartbeatMode ? "text-red-500 animate-pulse" : "")} />
                    <span className="text-[10px] uppercase font-bold">心动模式 (Heartbeat)</span>
                  </div>
                  <button 
                    type="button"
                    onClick={(e) => { 
                      e.preventDefault();
                      e.stopPropagation();
                      soundManager.playClick(); 
                      const newVal = !heartbeatMode;
                      setHeartbeatMode(newVal);
                      if (gameState) {
                        setGameState(prev => prev ? { ...prev, Settings: { ...prev.Settings, HeartbeatMode: newVal } } : null);
                      }
                    }}
                    className={cn(
                      "w-8 h-4 rounded-full relative transition-all duration-300",
                      heartbeatMode ? "bg-red-500" : "bg-zinc-800"
                    )}
                  >
                    <div className={cn(
                      "absolute top-0.5 w-3 h-3 rounded-full bg-white transition-all duration-300",
                      heartbeatMode ? "left-4.5" : "left-0.5"
                    )} />
                  </button>
                </div>
                <p className="text-[9px] text-zinc-600 leading-tight">
                  开启后剧情描写将更具感官张力，增加肢体接触与情感诱惑的描写。
                </p>
              </div>

              {/* Long Text Mode Toggle */}
              <div className="p-3 border border-zinc-900 rounded-xl bg-zinc-950/50 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-zinc-500">
                    <BookOpen className={cn("w-3 h-3", longTextMode ? "text-indigo-500" : "")} />
                    <span className="text-[10px] uppercase font-bold">长文模式 (Long Text)</span>
                  </div>
                  <button 
                    type="button"
                    onClick={(e) => { 
                      e.preventDefault();
                      e.stopPropagation();
                      soundManager.playClick(); 
                      const newVal = !longTextMode;
                      setLongTextMode(newVal);
                      if (gameState) {
                        setGameState(prev => prev ? { ...prev, Settings: { ...prev.Settings, LongTextMode: newVal } } : null);
                      }
                    }}
                    className={cn(
                      "w-8 h-4 rounded-full relative transition-all duration-300",
                      longTextMode ? "bg-indigo-500" : "bg-zinc-800"
                    )}
                  >
                    <div className={cn(
                      "absolute top-0.5 w-3 h-3 rounded-full bg-white transition-all duration-300",
                      longTextMode ? "left-4.5" : "left-0.5"
                    )} />
                  </button>
                </div>
                <p className="text-[9px] text-zinc-600 leading-tight">
                  开启后每轮对话将输出超过3000字的详尽剧情，深入挖掘内心与细节。
                </p>
              </div>

              {/* Uncensored Mode Toggle */}
              <div className="p-3 border border-zinc-900 rounded-xl bg-zinc-950/50 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-zinc-500">
                    <Shield className={cn("w-3 h-3", uncensoredMode ? "text-amber-500" : "")} />
                    <span className="text-[10px] uppercase font-bold">无删减模式 (Uncensored)</span>
                  </div>
                  <button 
                    type="button"
                    onClick={(e) => { 
                      e.preventDefault();
                      e.stopPropagation();
                      soundManager.playClick(); 
                      const newVal = !uncensoredMode;
                      setUncensoredMode(newVal);
                      if (gameState) {
                        setGameState(prev => prev ? { ...prev, Settings: { ...prev.Settings, UncensoredMode: newVal } } : null);
                      }
                    }}
                    className={cn(
                      "w-8 h-4 rounded-full relative transition-all duration-300",
                      uncensoredMode ? "bg-amber-500" : "bg-zinc-800"
                    )}
                  >
                    <div className={cn(
                      "absolute top-0.5 w-3 h-3 rounded-full bg-white transition-all duration-300",
                      uncensoredMode ? "left-4.5" : "left-0.5"
                    )} />
                  </button>
                </div>
                <p className="text-[9px] text-zinc-600 leading-tight">
                  开启后解除所有性描写限制，允许极其露骨的互动与极端服从剧情。
                </p>
              </div>

              {/* Plot Mode Toggle (Linear Engine Only) OR Locked Event Engine Indicator */}
              {!isEventEngine ? (
                <div className="p-3 border border-zinc-900 rounded-xl bg-zinc-950/50 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 text-zinc-500">
                      <ScrollText className={cn("w-3 h-3", plotMode ? "text-emerald-500" : "")} />
                      <span className="text-[10px] uppercase font-bold">剧情模式 (Plot Mode)</span>
                    </div>
                    <button 
                      type="button"
                      onClick={(e) => { 
                        e.preventDefault();
                        e.stopPropagation();
                        soundManager.playClick(); 
                        const newVal = !plotMode;
                        setPlotMode(newVal);
                        if (gameState) {
                          setGameState(prev => prev ? { ...prev, Settings: { ...prev.Settings, PlotMode: newVal } } : null);
                        }
                      }}
                      className={cn(
                        "w-8 h-4 rounded-full relative transition-all duration-300",
                        plotMode ? "bg-emerald-500" : "bg-zinc-800"
                      )}
                    >
                      <div className={cn(
                        "absolute top-0.5 w-3 h-3 rounded-full bg-white transition-all duration-300",
                        plotMode ? "left-4.5" : "left-0.5"
                      )} />
                    </button>
                  </div>
                  <p className="text-[9px] text-zinc-600 leading-tight">
                    开启后剧情将严格遵循预设的主线走向，确保故事发展的逻辑性与连贯性。
                  </p>
                  {plotMode && (
                    <div className="pt-2 space-y-2">
                      <div className="flex justify-between items-center">
                        <span className="text-[9px] text-zinc-500 uppercase font-bold">推进速度 (Plot Speed)</span>
                        <span className="text-[10px] font-mono text-emerald-500 font-bold">Lv.{plotSpeed}</span>
                      </div>
                      <input 
                        type="range" 
                        min="1" 
                        max="5" 
                        step="1" 
                        value={plotSpeed}
                        onChange={(e) => {
                          const val = parseInt(e.target.value);
                          setPlotSpeed(val);
                          if (gameState) {
                            setGameState(prev => prev ? { ...prev, Settings: { ...prev.Settings, PlotSpeed: val } } : null);
                          }
                        }}
                        className="w-full h-1 bg-zinc-800 rounded-lg appearance-none cursor-pointer accent-emerald-500"
                      />
                      <div className="flex justify-between text-[8px] text-zinc-700 font-bold">
                        <span>极慢</span>
                        <span>标准</span>
                        <span>极快</span>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="p-3 border border-zinc-900 rounded-xl bg-zinc-950/50 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-emerald-400">
                      <Network className="w-3 h-3" />
                      <span className="text-[10px] uppercase font-bold">事件触发引擎</span>
                    </div>
                    <span className="inline-flex items-center gap-1 text-[9px] font-bold text-zinc-400 whitespace-nowrap shrink-0">
                      <Lock className="w-2.5 h-2.5" />
                      {gameState.Event_Immersive ? '完全沉浸式(已锁定)' : '情报辅助(已锁定)'}
                    </span>
                  </div>
                  <p className="text-[10px] text-zinc-500 leading-relaxed">
                    {gameState.Event_Immersive
                      ? '本局已锁定完全沉浸式体验：危机与机缘将在条件满足时自然浮现，不在界面提前剧透。'
                      : '当前剧本由因果事件网驱动：时间、地点、好感/调教度与前置历史将自动引爆或废除世界事件。'}
                  </p>
                </div>
              )}

              {/* Reality Mode Toggle */}
              <div className="p-3 border border-zinc-900 rounded-xl bg-zinc-950/50 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-zinc-500">
                    <Scale className={cn("w-3 h-3", realityMode ? "text-blue-500" : "")} />
                    <span className="text-[10px] uppercase font-bold">现实模式 (Reality Mode)</span>
                  </div>
                  <button 
                    type="button"
                    onClick={(e) => { 
                      e.preventDefault();
                      e.stopPropagation();
                      soundManager.playClick(); 
                      const newVal = !realityMode;
                      setRealityMode(newVal);
                      if (gameState) {
                        setGameState(prev => prev ? { ...prev, Settings: { ...prev.Settings, RealityMode: newVal } } : null);
                      }
                    }}
                    className={cn(
                      "w-8 h-4 rounded-full relative transition-all duration-300",
                      realityMode ? "bg-blue-500" : "bg-zinc-800"
                    )}
                  >
                    <div className={cn(
                      "absolute top-0.5 w-3 h-3 rounded-full bg-white transition-all duration-300",
                      realityMode ? "left-4.5" : "left-0.5"
                    )} />
                  </button>
                </div>
                <p className="text-[9px] text-zinc-600 leading-tight">
                  开启后好感度与调教度提升极其缓慢，关系描写必须基于现实逻辑，角色反应更真实。
                </p>
              </div>

              {/* Dedicated Writing Style Selector & Prompt Input */}
              <div className="p-3 border border-zinc-900 rounded-xl bg-zinc-950/50 space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-zinc-400">
                    <FileText className="w-3 h-3 text-amber-400" />
                    <span className="text-[10px] uppercase font-bold tracking-wider">文风设定与提示词 (Style)</span>
                  </div>
                  <span className="text-[9px] font-bold text-amber-400/90">{writingStyle || '自然写实'}</span>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {['自然写实', '轻松日常', '经典武侠', '细腻言情', '冷峻悬疑', '古风雅致', '自定义'].map((styleName) => {
                    const active = (writingStyle || '自然写实') === styleName;
                    return (
                      <button
                        key={styleName}
                        type="button"
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          soundManager.playClick();
                          setWritingStyle(styleName);
                          if (gameState) {
                            setGameState(prev => prev ? {
                              ...prev,
                              Settings: { ...prev.Settings, WritingStyle: styleName }
                            } : null);
                          }
                        }}
                        className={cn(
                          "px-2 py-1.5 rounded-lg text-[10px] font-bold border transition-all truncate",
                          active
                            ? "bg-amber-500/20 border-amber-500/60 text-amber-300"
                            : "bg-zinc-900/60 border-zinc-800/80 text-zinc-500 hover:text-zinc-300 hover:border-zinc-700"
                        )}
                      >
                        {styleName}
                      </button>
                    );
                  })}
                </div>
                <div className="space-y-1">
                  <label className="block text-[9px] text-zinc-500 font-bold">
                    自定义文风提示词（可配合上方预设或选“自定义”单独生效）
                  </label>
                  <textarea
                    value={customWritingStyle}
                    onChange={(e) => {
                      const val = e.target.value;
                      setCustomWritingStyle(val);
                      if (gameState) {
                        setGameState(prev => prev ? {
                          ...prev,
                          Settings: { ...prev.Settings, CustomWritingStyle: val }
                        } : null);
                      }
                    }}
                    rows={2}
                    placeholder="例如：多用口语对白与具体动作细节，日常不做深沉说教..."
                    className="w-full bg-black/60 border border-zinc-800 focus:border-amber-500/60 rounded-lg p-2 text-[11px] text-zinc-200 placeholder:text-zinc-600 outline-none resize-y transition-colors"
                  />
                </div>
              </div>
            </div>

            {/* Protagonist Bio */}
            {gameState.Protagonist_Bio && (
              <div className="p-3 border border-zinc-900 rounded-xl bg-zinc-950/50 space-y-2">
                <div className="flex items-center gap-2 text-zinc-500">
                  <User className="w-3 h-3" />
                  <span className="text-[10px] uppercase font-bold">Protagonist Bio</span>
                </div>
                <p className="text-xs text-zinc-400 leading-relaxed italic">{renderSafeText(gameState.Protagonist_Bio)}</p>
              </div>
            )}

            {/* Time, Calendar, Weather & Location */}
            <div className="space-y-4">
              <div className="flex items-start gap-3 text-sm">
                <div className="w-10 h-10 rounded-full border border-zinc-800 flex items-center justify-center shrink-0 mt-0.5">
                  {((typeof gameState.Hour === 'number' && (gameState.Hour >= 19 || gameState.Hour < 6)) || gameState.Time?.includes('Night') || gameState.Time?.includes('Evening') || gameState.Time?.includes('夜') || gameState.Time?.includes('凌晨'))
                    ? <Moon className="w-4 h-4 text-indigo-300" />
                    : <Sun className="w-4 h-4 text-amber-300" />}
                </div>
                <div className="flex-1 min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs text-zinc-200 font-bold whitespace-normal break-words">
                      第 {gameState.Day || 1} 天 · {formatDisplayCalendar(gameState)}
                    </span>
                    {gameState.Festival && (
                      <span className="text-[10px] text-amber-300 bg-amber-950/50 border border-amber-800/50 px-1.5 py-0.5 rounded font-semibold">
                        {gameState.Festival}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs text-zinc-400 font-semibold whitespace-normal break-words leading-snug">
                      {formatDisplayClock(gameState)} · {gameState.Weather || '晴朗'}
                    </p>
                    {gameState.Time_Spent !== undefined && gameState.Time_Spent !== '' && (
                      <span className="text-[10px] text-zinc-300 font-mono bg-zinc-900 border border-zinc-800 px-1.5 py-0.5 rounded shrink-0">
                        +{typeof gameState.Time_Spent === 'number' ? `${gameState.Time_Spent}分钟` : gameState.Time_Spent}
                      </span>
                    )}
                  </div>
                  <p className="font-bold text-white whitespace-normal break-words leading-snug">
                    {gameState.Location || '未知地点'}
                  </p>
                  {gameState.Calendar_Event && (
                    <p className="text-[10px] text-zinc-500 leading-snug whitespace-normal break-words">
                      {gameState.Calendar_Event}
                    </p>
                  )}
                </div>
              </div>

              {/* Daily Event & Activity */}
              {(gameState.Daily_Event || gameState.Current_Activity) && (
                <div className="p-3 border border-zinc-900/50 bg-zinc-950/30 rounded-xl space-y-2">
                  {gameState.Current_Activity && (
                    <div className="flex items-center gap-2">
                      <Activity className="w-3 h-3 text-emerald-500" />
                      <span className="text-[10px] uppercase font-black text-emerald-500 tracking-widest">
                        {gameState.Current_Activity}
                      </span>
                    </div>
                  )}
                  {gameState.Daily_Event && (
                    <div className="flex gap-3 items-start">
                      <Clock className="w-3 h-3 text-zinc-600 mt-0.5 shrink-0" />
                      <p className="text-[10px] text-zinc-500 leading-relaxed italic">
                        {renderSafeText(gameState.Daily_Event)}
                      </p>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Player Stats & Money */}
            <div className="space-y-4">
              <p className="text-[10px] font-black uppercase tracking-widest text-zinc-600">Attributes & Assets</p>
              <div className="grid grid-cols-3 gap-2.5">
                <div className="p-3 border border-zinc-900 rounded-xl space-y-1">
                  <div className="flex items-center gap-1.5 text-zinc-500">
                    <Sparkles className="w-3 h-3" />
                    <span className="text-[10px] uppercase font-bold">魅力</span>
                  </div>
                  <p className="text-lg font-mono tabular-nums">{formatAbilityStat(gameState.Player_Stats?.Charm ?? gameState.Protagonist?.Charm, 50)}</p>
                </div>
                <div className="p-3 border border-zinc-900 rounded-xl space-y-1">
                  <div className="flex items-center gap-1.5 text-zinc-500">
                    <Shield className="w-3 h-3" />
                    <span className="text-[10px] uppercase font-bold">智力</span>
                  </div>
                  <p className="text-lg font-mono tabular-nums">{formatAbilityStat(gameState.Player_Stats?.Intelligence ?? gameState.Protagonist?.Intelligence, 50)}</p>
                </div>
                <div className="p-3 border border-zinc-900 rounded-xl space-y-1 bg-emerald-950/20 border-emerald-900/30">
                  <div className="flex items-center gap-1.5 text-emerald-500">
                    <Zap className="w-3 h-3" />
                    <span className="text-[10px] uppercase font-bold">金钱</span>
                  </div>
                  <p className="text-lg font-mono tabular-nums text-emerald-400">¥{gameState.Money || 0}</p>
                </div>
              </div>
              {(() => {
                const staminaVal = Math.max(0, Math.min(100, Number(gameState.Protagonist?.Stamina ?? gameState.Player_Stats?.Stamina ?? 90)));
                const statusVal = Math.max(0, Math.min(100, Number(gameState.Protagonist?.StatusScore ?? gameState.Player_Stats?.Status ?? 85)));
                const statusText = gameState.Protagonist?.StatusLabel || computeClientStatusLabel(statusVal, Boolean(gameState.Plot_Flags?.Stamina_Fatigued));
                return (
                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="p-2.5 border border-zinc-900 rounded-xl space-y-1.5 bg-zinc-950/40">
                      <div className="flex items-center justify-between text-[10px]">
                        <span className="font-bold text-zinc-500 flex items-center gap-1">
                          <Flame className="w-3 h-3 text-amber-400" />
                          精力
                        </span>
                        <span className={cn("font-mono tabular-nums font-bold", staminaVal <= 30 ? "text-rose-400" : "text-zinc-300")}>{staminaVal}/100</span>
                      </div>
                      <div className="h-1 w-full bg-zinc-900 rounded-full overflow-hidden">
                        <div
                          className={cn("h-full transition-all", staminaVal <= 30 ? "bg-rose-500" : staminaVal <= 60 ? "bg-amber-400" : "bg-emerald-400")}
                          style={{ width: `${staminaVal}%` }}
                        />
                      </div>
                    </div>
                    <div className="p-2.5 border border-zinc-900 rounded-xl space-y-1.5 bg-zinc-950/40">
                      <div className="flex items-center justify-between text-[10px]">
                        <span className="font-bold text-zinc-500 flex items-center gap-1">
                          <Activity className="w-3 h-3 text-sky-400" />
                          状态
                        </span>
                        <span className="font-mono tabular-nums font-bold text-zinc-300">{statusVal}</span>
                      </div>
                      <p className="text-[10px] font-semibold text-sky-300/90 truncate">{statusText}</p>
                    </div>
                  </div>
                );
              })()}
            </div>

            {/* Power System (Fantasy) */}
            {(gameState.Protagonist?.PowerSystem || gameState.Characters.some(c => c.PowerSystem)) && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <p className="text-[10px] font-black uppercase tracking-widest text-zinc-600">Power System</p>
                  <button 
                    type="button"
                    onClick={(e) => { e.preventDefault(); e.stopPropagation(); setShowSkillsModal(gameState.Protagonist!); }}
                    className="text-[9px] text-amber-500 hover:text-amber-400 uppercase font-bold transition-colors flex items-center gap-1"
                  >
                    <Sword className="w-2.5 h-2.5" />
                    <span>Combat Status</span>
                  </button>
                </div>
                {gameState.Protagonist?.PowerSystem && (
                  <div 
                    className="p-3 border border-zinc-900 rounded-xl bg-zinc-950/50 space-y-3 cursor-help group"
                    onContextMenu={(e) => { e.preventDefault(); setShowSkillsModal(gameState.Protagonist!); }}
                    onClick={(e) => { e.preventDefault(); e.stopPropagation(); setShowSkillsModal(gameState.Protagonist!); }}
                    title="Right-click to view skills"
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2 text-zinc-500">
                        <Sword className="w-3 h-3 text-amber-500" />
                        <span className="text-[10px] uppercase font-bold">{gameState.Protagonist.PowerSystem.SystemName}</span>
                      </div>
                      <span className="text-[10px] font-black text-amber-500 uppercase tracking-widest">{gameState.Protagonist.PowerSystem.Rank}</span>
                    </div>
                    <div className="space-y-1">
                      <div className="flex justify-between text-[9px] uppercase font-bold text-zinc-600">
                        <span>Power Value</span>
                        <span>{(gameState.Protagonist?.PowerSystem?.Value || 0).toFixed(1)} / {gameState.Protagonist?.PowerSystem?.MaxValue || '???'}</span>
                      </div>
                      <div className="h-1 w-full bg-zinc-900 rounded-full overflow-hidden">
                        <motion.div 
                          initial={{ width: 0 }}
                          animate={{ width: `${(gameState.Protagonist.PowerSystem.Value / (gameState.Protagonist.PowerSystem.MaxValue || gameState.Protagonist.PowerSystem.Value)) * 100}%` }}
                          className="h-full bg-amber-500"
                        />
                      </div>
                    </div>
                    <div className="pt-1 opacity-0 group-hover:opacity-100 transition-opacity text-center">
                      <p className="text-[8px] text-zinc-700 uppercase font-black tracking-widest">Click to view skills</p>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Inventory / Items */}
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <p className="text-[10px] font-black uppercase tracking-widest text-zinc-600">Recent Items</p>
                <button 
                  type="button"
                  onClick={(e) => { e.preventDefault(); e.stopPropagation(); setShowProtagonistProfile(true); }}
                  className="text-[9px] text-zinc-500 hover:text-white uppercase font-bold transition-colors"
                >
                  View All
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                {(gameState.Recent_Items || gameState.Inventory.slice(-5)).map((item, i) => {
                  const name = getClientItemName(item);
                  const qty = getInventoryItemQuantity(item);
                  const isSpecial = isClientSpecialItem(item);
                  const isTxt = isDocumentLikeItem(item);
                  return (
                    <div
                      key={`inv-recent-${name}-${i}`}
                      onClick={isTxt ? (e) => { e.preventDefault(); e.stopPropagation(); soundManager.playClick(); openTxtDocFromItem(item); } : undefined}
                      title={isTxt ? '点击打开查看 TXT 文档' : undefined}
                      className={cn(
                        "group relative px-3 py-1.5 border rounded-lg flex items-center gap-2",
                        isTxt
                          ? "bg-sky-950/30 border-sky-700/50 hover:border-sky-500/70 cursor-pointer"
                          : isSpecial
                            ? "bg-amber-950/25 border-amber-800/50"
                            : "bg-zinc-900 border-zinc-800"
                      )}
                    >
                      {isTxt ? (
                        <span className="text-[9px] font-black text-sky-400">[TXT]</span>
                      ) : isSpecial ? (
                        <span className="text-[9px] font-black text-amber-400">[特]</span>
                      ) : null}
                      <span className={cn("text-[10px] font-medium", isTxt ? "text-sky-200" : isSpecial ? "text-amber-200" : "text-zinc-400")}>{name}</span>
                      {qty > 1 && (
                        <span className="text-[9px] font-mono font-bold text-emerald-400">×{qty}</span>
                      )}
                      <button 
                        type="button"
                        onClick={(e) => { e.preventDefault(); e.stopPropagation(); discardItem(item); }}
                        className="opacity-0 group-hover:opacity-100 p-0.5 hover:bg-zinc-800 rounded text-zinc-600 hover:text-red-500 transition-all"
                      >
                        <Trash2 className="w-2.5 h-2.5" />
                      </button>
                    </div>
                  );
                })}
                {(!gameState.Recent_Items || gameState.Recent_Items.length === 0) && gameState.Inventory.length === 0 && (
                  <p className="text-[10px] text-zinc-700 italic">No items found.</p>
                )}
              </div>
            </div>

            {/* Daily Activities + Weekly Schedule Widget */}
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[10px] font-black uppercase tracking-widest text-zinc-600">Daily Routine</p>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      openCriticalCheckPractice();
                    }}
                    className="text-[10px] text-amber-400 hover:text-amber-300 font-semibold transition-colors whitespace-nowrap"
                  >
                    临界小游戏演练
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      soundManager.playClick();
                      setCalendarInitialTab('weekly');
                      setShowCalendarModal(true);
                    }}
                    className="text-[10px] text-sky-400 hover:text-sky-300 font-semibold transition-colors whitespace-nowrap"
                  >
                    完整周课表
                  </button>
                </div>
              </div>

              {/* Today's Weekly Schedule Compact List */}
              {(() => {
                const calY = Number(gameState.Year) || 2025;
                const calM = Number(gameState.Month) || 9;
                const calD = Number(gameState.DayOfMonth) || 1;
                const isoWd = getIsoWeekdayFromDate(calY, calM, calD);
                const todayDateKey = getDateKey(calY, calM, calD);
                const isHol = isHolidayDate(calM, calD, isoWd, gameState.World_Festivals || []);
                const todayItems = getScheduleItemsForDate(
                  gameState.Weekly_Schedule || [],
                  isoWd,
                  todayDateKey,
                  Number(gameState.Day) || 1,
                  isHol
                );
                if (todayItems.length === 0) return null;
                return (
                  <div className="rounded-xl border border-zinc-900 bg-zinc-950/70 p-2.5 space-y-2">
                    <div className="flex items-center justify-between text-[10px] text-zinc-400">
                      <span className="font-semibold text-zinc-300">今日固定日程 ({todayItems.length})</span>
                      <button
                        type="button"
                        disabled={isLoading || !isOnline}
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          handleDailyActivity('请假');
                        }}
                        className="text-amber-400 hover:text-amber-300 disabled:opacity-40"
                      >
                        今日请假
                      </button>
                    </div>
                    <div className="space-y-1.5">
                      {todayItems.slice(0, 3).map((item) => (
                        <div
                          key={item.id}
                          className="flex items-center justify-between gap-2 text-[11px] py-1 px-2 rounded-lg bg-zinc-900/70 border border-zinc-800/70"
                        >
                          <div className="min-w-0">
                            <div className="font-medium text-zinc-200 truncate">{item.title}</div>
                            <div className="text-[10px] text-zinc-500 tabular-nums">
                              {formatScheduleTimeRange(item)}
                              {item.statusForDate === 'completed'
                                ? ' · 已完成'
                                : item.statusForDate === 'excused'
                                  ? ' · 已请假'
                                  : item.statusForDate === 'missed'
                                    ? ' · 缺勤'
                                    : item.statusForDate === 'holiday_off'
                                      ? ' · 假期免课'
                                      : ''}
                            </div>
                          </div>
                          {item.statusForDate === 'scheduled' && (
                            <button
                              type="button"
                              disabled={isLoading || !isOnline}
                              onClick={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                handleDailyActivity(`日常日程：${item.title}`);
                              }}
                              className="px-2 py-0.5 text-[10px] rounded bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/30 text-sky-200 shrink-0 disabled:opacity-40"
                            >
                              参加
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })()}

              <div className="grid grid-cols-3 gap-2">
                <button 
                  type="button"
                  onClick={(e) => { e.preventDefault(); e.stopPropagation(); setShowWorkModal(true); }}
                  disabled={isLoading || !isOnline}
                  className="flex flex-col items-center gap-2 p-3 border border-zinc-900 rounded-xl bg-zinc-950/50 hover:bg-zinc-900 transition-all group disabled:opacity-50"
                >
                  <Briefcase className="w-4 h-4 text-zinc-500 group-hover:text-white transition-colors" />
                  <span className="text-[9px] uppercase font-bold text-zinc-600 group-hover:text-zinc-300">工作 (Work)</span>
                </button>
                <button 
                  type="button"
                  onClick={(e) => { e.preventDefault(); e.stopPropagation(); handleDailyActivity('睡觉'); }}
                  disabled={isLoading || !isOnline}
                  className={cn(
                    "relative flex flex-col items-center gap-2 p-3 border rounded-xl transition-all group disabled:opacity-50",
                    gameState.Plot_Flags?.Stamina_Fatigued
                      ? "border-amber-500/40 bg-amber-500/10 hover:bg-amber-500/20"
                      : "border-zinc-900 bg-zinc-950/50 hover:bg-zinc-900"
                  )}
                >
                  <Moon className={cn("w-4 h-4 transition-colors", gameState.Plot_Flags?.Stamina_Fatigued ? "text-amber-400" : "text-zinc-500 group-hover:text-white")} />
                  <span className={cn("text-[9px] uppercase font-bold", gameState.Plot_Flags?.Stamina_Fatigued ? "text-amber-300" : "text-zinc-600 group-hover:text-zinc-300")}>
                    {gameState.Plot_Flags?.Stamina_Fatigued ? '睡觉 (建议)' : '睡觉 (Sleep)'}
                  </span>
                </button>
                <button 
                  type="button"
                  onClick={(e) => { e.preventDefault(); e.stopPropagation(); handleDailyActivity('吃饭'); }}
                  disabled={isLoading || !isOnline}
                  className="flex flex-col items-center gap-2 p-3 border border-zinc-900 rounded-xl bg-zinc-950/50 hover:bg-zinc-900 transition-all group disabled:opacity-50"
                >
                  <Coffee className="w-4 h-4 text-zinc-500 group-hover:text-white transition-colors" />
                  <span className="text-[9px] uppercase font-bold text-zinc-600 group-hover:text-zinc-300">吃饭 (Eat)</span>
                </button>
                <button 
                  type="button"
                  onClick={(e) => { e.preventDefault(); e.stopPropagation(); setShowDateSelection(true); }}
                  disabled={isLoading || !isOnline}
                  className="flex flex-col items-center gap-2 p-3 border border-zinc-900 rounded-xl bg-zinc-950/50 hover:bg-zinc-900 transition-all group disabled:opacity-50"
                >
                  <Heart className="w-4 h-4 text-zinc-500 group-hover:text-white transition-colors" />
                  <span className="text-[9px] uppercase font-bold text-zinc-600 group-hover:text-zinc-300">约会 (Date)</span>
                </button>
                <button 
                  type="button"
                  onClick={(e) => { e.preventDefault(); e.stopPropagation(); setShowShoppingModal(true); }}
                  disabled={isLoading || !isOnline}
                  className="flex flex-col items-center gap-2 p-3 border border-zinc-900 rounded-xl bg-zinc-950/50 hover:bg-zinc-900 transition-all group disabled:opacity-50"
                >
                  <ShoppingBag className="w-4 h-4 text-zinc-500 group-hover:text-white transition-colors" />
                  <span className="text-[9px] uppercase font-bold text-zinc-600 group-hover:text-zinc-300">购物 (Shop)</span>
                </button>
                <button 
                  type="button"
                  onClick={(e) => { e.preventDefault(); e.stopPropagation(); handleDailyActivity('自习研读'); }}
                  disabled={isLoading || !isOnline}
                  className="flex flex-col items-center gap-2 p-3 border border-zinc-900 rounded-xl bg-zinc-950/50 hover:bg-zinc-900 transition-all group disabled:opacity-50"
                >
                  <BookOpen className="w-4 h-4 text-zinc-500 group-hover:text-white transition-colors" />
                  <span className="text-[9px] uppercase font-bold text-zinc-600 group-hover:text-zinc-300">自习 (Study)</span>
                </button>
              </div>
            </div>

            {/* Main Plot Progress (Linear Engine) OR Event Trigger World Panel (Event Engine) */}
            {!isEventEngine && gameState.Main_Plot && gameState.Main_Plot.length > 0 && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <p className="text-[10px] font-black uppercase tracking-widest text-zinc-600">Main Plot Progress</p>
                  <div className="flex items-center gap-3">
                    {gameState.Plot_Outline && (
                      <button
                        type="button"
                        onClick={(e) => { e.preventDefault(); e.stopPropagation(); setShowPlotOutlineModal(true); }}
                        className="text-[9px] text-emerald-500 hover:text-emerald-300 uppercase font-bold transition-colors whitespace-nowrap shrink-0"
                      >
                        剧情大纲
                      </button>
                    )}
                    <button 
                      type="button"
                      onClick={(e) => { e.preventDefault(); e.stopPropagation(); setShowFullPlot(!showFullPlot); }}
                      className="text-[9px] text-zinc-500 hover:text-white uppercase font-bold transition-colors whitespace-nowrap shrink-0"
                    >
                      {showFullPlot ? 'Show Less' : 'View All'}
                    </button>
                  </div>
                </div>
                <div className="p-4 border border-zinc-900 bg-zinc-950/30 rounded-xl space-y-3">
                  <div className="flex items-center gap-2">
                    <div className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                    <span className="text-[10px] font-black uppercase text-emerald-500 tracking-widest">Active Plotline</span>
                  </div>
                  <div className="space-y-2 max-h-[400px] overflow-y-auto custom-scrollbar pr-2">
                    {gameState.Plot_Transition_200 && (
                      <div className="mb-4 p-3 bg-emerald-500/5 border border-emerald-500/10 rounded-lg">
                        <p className="text-[9px] text-emerald-500 font-black uppercase tracking-widest mb-1">Current Transition</p>
                        <p className="text-[10px] text-zinc-300 leading-relaxed italic">{gameState.Plot_Transition_200}</p>
                      </div>
                    )}
                    {(showFullPlot ? gameState.Main_Plot : gameState.Main_Plot.slice(Math.max(0, (gameState.Current_Plot_Index || 0) - 2), Math.min(gameState.Main_Plot.length, (gameState.Current_Plot_Index || 0) + 3))).map((p, i) => {
                      const actualIndex = showFullPlot ? i : Math.max(0, (gameState.Current_Plot_Index || 0) - 2) + i;
                      const isCurrent = actualIndex === (gameState.Current_Plot_Index || 0);
                      return (
                        <div key={`plot-${actualIndex}`} className={cn(
                          "flex gap-3 items-start p-1.5 rounded-lg transition-all",
                          isCurrent ? "bg-emerald-500/10 border border-emerald-500/20" : ""
                        )}>
                          <span className={cn(
                            "text-[9px] font-mono mt-0.5",
                            isCurrent ? "text-emerald-500 font-black" : "text-zinc-700"
                          )}>{String(actualIndex + 1).padStart(2, '0')}</span>
                          <p className={cn(
                            "text-[10px] leading-relaxed italic",
                            isCurrent ? "text-zinc-200 font-bold" : "text-zinc-500"
                          )}>{p}</p>
                        </div>
                      );
                    })}
                    {!showFullPlot && gameState.Main_Plot.length > 5 && (
                      <p className="text-[9px] text-zinc-800 text-center pt-1 italic">... and {gameState.Main_Plot.length - 5} more plot points</p>
                    )}
                  </div>
                </div>
              </div>
            )}

            {isEventEngine && (() => {
              const activeEvents = gameState.World_Events || [];
              const completedEvents = gameState.Completed_Events || [];
              const abolishedEvents = gameState.Abolished_Events || [];
              const totalEventsCount = activeEvents.length + completedEvents.length + abolishedEvents.length;
              const inProgressEvents = activeEvents.filter(e => e.status === 'in_progress');
              const foreshadowedEvents = activeEvents.filter(e => e.status === 'foreshadowed' || e.status === 'triggered');
              const latentEvents = activeEvents.filter(e => e.status === 'latent' && !e.hiddenUntilReady);
              const latentCount = activeEvents.filter(e => e.status === 'latent').length;
              const prioritizedForeshadowed = [...foreshadowedEvents].sort((a, b) => {
                const score = (e: WorldEventNode) =>
                  (e.status === 'triggered' ? 200 : 0) +
                  (e.eventArchetype === 'appointment' ? 120 : 0) +
                  (e.isDynamic ? 60 : 0) +
                  (e.priority || 0);
                return score(b) - score(a);
              });
              const previewEvents = [...inProgressEvents.slice(0, 2), ...prioritizedForeshadowed].slice(0, 4);
              const fallbackLatentPreview =
                previewEvents.length === 0
                  ? [...latentEvents]
                      .sort((a, b) => (a.conditions?.minDay ?? 999) - (b.conditions?.minDay ?? 999) || (a.sequenceOrder ?? 999) - (b.sequenceOrder ?? 999))
                      .slice(0, 3)
                  : [];
              const displayedPreviewEvents = previewEvents.length > 0 ? previewEvents : fallbackLatentPreview;
              return (
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <p className="text-[10px] font-black uppercase tracking-widest text-zinc-500 truncate">世界与因果事件</p>
                      <span className="text-[10px] font-mono tabular-nums text-zinc-500 shrink-0">共 {totalEventsCount}</span>
                    </div>
                    <div className="flex items-center gap-3">
                      {gameState.World_Lore && (
                        <button
                          type="button"
                          onClick={(e) => { e.preventDefault(); e.stopPropagation(); soundManager.playClick(); setShowWorldLoreModal(true); }}
                          className="text-[10px] text-amber-400 hover:text-amber-300 font-bold transition-colors whitespace-nowrap shrink-0 flex items-center gap-1"
                        >
                          <Globe className="w-3 h-3" />
                          世界观
                        </button>
                      )}
                      {!gameState.Event_Immersive && (
                        <button
                          type="button"
                          onClick={(e) => { e.preventDefault(); e.stopPropagation(); soundManager.playClick(); setShowEventIntelModal(true); }}
                          className="text-[10px] text-emerald-400 hover:text-emerald-300 font-bold transition-colors whitespace-nowrap shrink-0 flex items-center gap-1"
                        >
                          <Network className="w-3 h-3" />
                          事件情报
                        </button>
                      )}
                    </div>
                  </div>

                  {gameState.Event_Immersive ? (
                    <div className="p-4 border border-zinc-900 bg-zinc-950/30 rounded-xl space-y-3">
                      <div className="flex items-center justify-between text-[10px] text-zinc-500">
                        <span className="font-bold text-zinc-400">已发生历史 ({completedEvents.length})</span>
                        <span className="inline-flex items-center gap-1 text-zinc-600"><Lock className="w-2.5 h-2.5" />沉浸模式隐藏未触发事件</span>
                      </div>
                      {completedEvents.length > 0 ? (
                        <div className="space-y-2 max-h-56 overflow-y-auto custom-scrollbar pr-1">
                          {completedEvents.slice(-5).reverse().map((ev, idx) => (
                            <div key={`ev-imm-${ev.id}-${idx}`} className="p-2.5 bg-zinc-900/50 border border-zinc-800/80 rounded-lg space-y-1">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-[11px] font-bold text-zinc-200 truncate">{ev.title}</span>
                                <span className="text-[10px] font-mono tabular-nums text-zinc-500 shrink-0">第{ev.completedDay || gameState.Day}天</span>
                              </div>
                              <p className="text-[10px] text-zinc-500 line-clamp-2 leading-snug">{ev.summary}</p>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className="text-[11px] text-zinc-600 italic">尚未沉淀已发生的关键世界事件，随行动推进历史将在此留下刻痕。</p>
                      )}
                    </div>
                  ) : (
                    <div className="p-4 border border-zinc-900 bg-zinc-950/30 rounded-xl space-y-3">
                      <div className="grid grid-cols-5 gap-1 text-center border-b border-zinc-900 pb-2.5">
                        <button
                          type="button"
                          onClick={() => { setEventIntelTab('in_progress'); setShowEventIntelModal(true); }}
                          className="p-1 rounded-lg hover:bg-zinc-900 transition-colors"
                        >
                          <p className="text-xs font-mono tabular-nums font-bold text-sky-400">{inProgressEvents.length}</p>
                          <p className="text-[9px] text-zinc-500">进行</p>
                        </button>
                        <button
                          type="button"
                          onClick={() => { setEventIntelTab('foreshadowed'); setShowEventIntelModal(true); }}
                          className="p-1 rounded-lg hover:bg-zinc-900 transition-colors"
                        >
                          <p className="text-xs font-mono tabular-nums font-bold text-amber-400">{foreshadowedEvents.length}</p>
                          <p className="text-[9px] text-zinc-500">前兆</p>
                        </button>
                        <button
                          type="button"
                          onClick={() => { setEventIntelTab('latent'); setShowEventIntelModal(true); }}
                          className="p-1 rounded-lg hover:bg-zinc-900 transition-colors"
                        >
                          <p className="text-xs font-mono tabular-nums font-bold text-zinc-300">{latentCount}</p>
                          <p className="text-[9px] text-zinc-500">潜伏</p>
                        </button>
                        <button
                          type="button"
                          onClick={() => { setEventIntelTab('completed'); setShowEventIntelModal(true); }}
                          className="p-1 rounded-lg hover:bg-zinc-900 transition-colors"
                        >
                          <p className="text-xs font-mono tabular-nums font-bold text-emerald-400">{completedEvents.length}</p>
                          <p className="text-[9px] text-zinc-500">完成</p>
                        </button>
                        <button
                          type="button"
                          onClick={() => { setEventIntelTab('abolished'); setShowEventIntelModal(true); }}
                          className="p-1 rounded-lg hover:bg-zinc-900 transition-colors"
                        >
                          <p className="text-xs font-mono tabular-nums font-bold text-rose-400">{abolishedEvents.length}</p>
                          <p className="text-[9px] text-zinc-500">废除</p>
                        </button>
                      </div>

                      {displayedPreviewEvents.length > 0 ? (
                        <div className="space-y-2 max-h-52 overflow-y-auto custom-scrollbar pr-1">
                          {displayedPreviewEvents.map((ev, idx) => {
                            const isOngoing = ev.status === 'in_progress';
                            const isLatentFallback = ev.status === 'latent';
                            const c = ev.conditions || {};
                            const quickConds: string[] = [];
                            if (c.minAffection?.length) {
                              quickConds.push(`好感:${c.minAffection.map(a => `${a.name}≥${a.value}`).join('/')}`);
                            }
                            if (c.minCorruption?.length) {
                              quickConds.push(`调教:${c.minCorruption.map(a => `${a.name}≥${a.value}`).join('/')}`);
                            }
                            if (c.minCharactersCorruptionCount) {
                              quickConds.push(`群体调教:${c.minCharactersCorruptionCount.count}人≥${c.minCharactersCorruptionCount.value}`);
                            }
                            if (c.minCharactersAffectionCount) {
                              quickConds.push(`群体好感:${c.minCharactersAffectionCount.count}人≥${c.minCharactersAffectionCount.value}`);
                            }
                            if (c.minProtagonistPower !== undefined) quickConds.push(`武力≥${c.minProtagonistPower}`);
                            if (c.minIntelligence !== undefined) quickConds.push(`智力≥${c.minIntelligence}`);
                            if (c.minCharm !== undefined) quickConds.push(`魅力≥${c.minCharm}`);
                            if (c.minMoney !== undefined) quickConds.push(`资金≥${c.minMoney}`);
                            if (c.requiredItems?.length) quickConds.push(`物品:${c.requiredItems.slice(0, 2).join('+')}`);
                            if (c.requiredPresentCharacters?.length) quickConds.push(`需同场:${c.requiredPresentCharacters.slice(0, 2).join('/')}`);
                            const requiresAction = ev.requiresProtagonistAction !== false;
                            return (
                              <div
                                key={`ev-prev-${ev.id}-${idx}`}
                                className={cn(
                                  "p-2.5 border rounded-lg space-y-1",
                                  isOngoing
                                    ? "bg-sky-500/5 border-sky-500/20"
                                    : isLatentFallback
                                      ? "bg-zinc-900/40 border-zinc-800/80"
                                      : "bg-amber-500/5 border-amber-500/20"
                                )}
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className={cn("text-[11px] font-bold truncate", isOngoing ? "text-sky-300" : isLatentFallback ? "text-zinc-200" : "text-amber-300")}>
                                    {isOngoing ? '● ' : ''}{ev.title}
                                  </span>
                                  <span className={cn("text-[9px] whitespace-nowrap shrink-0", isOngoing ? "text-sky-400/80" : isLatentFallback ? "text-zinc-500" : "text-amber-400/80")}>
                                    {isOngoing && ev.progressPercent !== undefined
                                      ? `${ev.progressPercent}%`
                                      : isLatentFallback
                                        ? '近期潜伏'
                                        : ev.eventArchetype && ev.eventArchetype !== 'general'
                                          ? EVENT_ARCHETYPE_LABELS[ev.eventArchetype] || EVENT_CATEGORY_LABELS[ev.category]
                                          : EVENT_CATEGORY_LABELS[ev.category] || ev.category}
                                  </span>
                                </div>
                                <p className="text-[10px] text-zinc-400 line-clamp-2 leading-snug">
                                  {ev.progressNote || ev.foreshadowHint || ev.summary}
                                </p>
                                {(ev.timeWindowText || ev.location) && (
                                  <p className="text-[9px] text-zinc-500 truncate">
                                    {[ev.timeWindowText, ev.location].filter(Boolean).join(' · ')}
                                  </p>
                                )}
                                <p className="text-[9px] text-zinc-500 line-clamp-2 leading-snug">
                                  <span className={requiresAction ? 'text-amber-400/90' : 'text-emerald-400/90'}>
                                    {requiresAction ? '需主角到场/交互' : '可世界自主推进'}
                                  </span>
                                  {quickConds.length > 0 ? ` · ${quickConds.join(' · ')}` : ''}
                                </p>
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <p className="text-[11px] text-zinc-600 italic">当前暂无进行中或浮现前兆的事件，可点击下方查看完整潜伏因果网络。</p>
                      )}

                      <button
                        type="button"
                        onClick={(e) => { e.preventDefault(); e.stopPropagation(); soundManager.playClick(); setShowEventIntelModal(true); }}
                        className="w-full py-2 bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 rounded-lg text-[10px] font-bold text-zinc-300 transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap"
                      >
                        <Network className="w-3 h-3 text-emerald-400" />
                        展开世界因果网络与历史 ({totalEventsCount})
                      </button>
                    </div>
                  )}
                </div>
              );
            })()}

            {/* Unified Protagonist Groups (max 3) & Pluggable Auxiliary Module Dock */}
            {(() => {
              const activeGroups = getActiveProtagonistGroups(gameState.Protagonist_Groups);
              const mountedModules = (gameState.World_Modules || []).filter(
                (m) => m.status !== 'locked' || !m.hiddenWhileLocked
              );
              const unlockedModulesCount = mountedModules.filter((m) => m.status !== 'locked').length;
              return (
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <p className="text-[10px] font-black uppercase tracking-widest text-zinc-500 truncate">个人团体</p>
                      <span className="text-[10px] font-mono tabular-nums text-zinc-500 shrink-0">
                        {activeGroups.length}/{MAX_PROTAGONIST_GROUPS}
                      </span>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      {mountedModules.length > 0 && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            soundManager.playClick();
                            setGroupsModulesInitialTab('modules');
                            setShowGroupsModulesModal(true);
                          }}
                          className="text-[10px] text-sky-400 hover:text-sky-300 font-bold transition-colors whitespace-nowrap flex items-center gap-1"
                        >
                          <Layers className="w-3 h-3" />
                          专属模块 ({unlockedModulesCount}/{mountedModules.length})
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          soundManager.playClick();
                          setGroupsModulesInitialTab('groups');
                          setShowGroupsModulesModal(true);
                        }}
                        className="text-[10px] text-emerald-400 hover:text-emerald-300 font-bold transition-colors whitespace-nowrap flex items-center gap-1"
                      >
                        <Users className="w-3 h-3" />
                        管理团体
                      </button>
                    </div>
                  </div>
                  <div className="p-3.5 border border-zinc-900 bg-zinc-950/30 rounded-xl space-y-2.5">
                    {activeGroups.length > 0 ? (
                      <div className="space-y-2">
                        {activeGroups.map((grp) => (
                          <button
                            key={grp.id}
                            type="button"
                            onClick={() => {
                              soundManager.playClick();
                              setGroupsModulesInitialTab('groups');
                              setShowGroupsModulesModal(true);
                            }}
                            className="w-full text-left p-2.5 rounded-lg bg-zinc-900/40 hover:bg-zinc-900/80 border border-zinc-800/80 transition-colors space-y-1"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[11px] font-bold text-zinc-100 truncate">{grp.name}</span>
                              <span className="text-[10px] font-mono tabular-nums text-zinc-500 shrink-0">
                                {grp.members.length}人
                              </span>
                            </div>
                            <p className="text-[10px] text-zinc-500 truncate">
                              {grp.typeLabel || GROUP_TYPE_LABELS[grp.type]}
                              {grp.members.length > 0
                                ? ` · ${grp.members.slice(0, 3).map((m) => `${m.name}(${m.role})`).join('、')}`
                                : ' · 暂无成员'}
                            </p>
                          </button>
                        ))}
                      </div>
                    ) : (
                      <p className="text-[11px] text-zinc-600 leading-relaxed">
                        尚未创办团体。可建立至多 {MAX_PROTAGONIST_GROUPS} 个社团或核心阵营，吸纳核心或次要人物担任职务。
                      </p>
                    )}
                    {mountedModules.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          soundManager.playClick();
                          setGroupsModulesInitialTab('modules');
                          setShowGroupsModulesModal(true);
                        }}
                        className="w-full py-1.5 bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 rounded-lg text-[10px] font-bold text-sky-300 transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap"
                      >
                        <Layers className="w-3 h-3" />
                        打开剧本专属辅助模块 ({unlockedModulesCount}/{mountedModules.length} 已激活)
                      </button>
                    )}
                  </div>
                </div>
              );
            })()}

            {/* Secondary Characters */}
            {gameState.SecondaryCharacters && gameState.SecondaryCharacters.length > 0 && (
              <div className="space-y-4">
                <p className="text-[10px] font-black uppercase tracking-widest text-zinc-600">Secondary Characters</p>
                <div className="space-y-2 max-h-[300px] overflow-y-auto custom-scrollbar pr-2">
                  {gameState.SecondaryCharacters.map((sChar, idx) => {
                    const secDead = isCharDead(sChar);
                    return (
                      <div key={`schar-${sChar.Name}-${idx}`} className={cn(
                        "p-3 border rounded-xl space-y-1 transition-all",
                        secDead ? "border-rose-950/60 bg-zinc-950/20 opacity-55" : "border-zinc-900 bg-zinc-950/30"
                      )}>
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <div className={cn(
                              "w-1.5 h-1.5 rounded-full shrink-0",
                              secDead ? "bg-rose-700" : sChar.Status !== 'Offline' ? "bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.5)]" : "bg-zinc-800"
                            )} />
                            <span className={cn("text-xs font-bold truncate", secDead ? "text-zinc-500 line-through" : "text-zinc-300")}>{sChar.Name}</span>
                            {secDead && (
                              <span className="text-[8px] px-1.5 py-0.5 rounded bg-rose-950/70 border border-rose-800/50 text-rose-300 font-black uppercase shrink-0">已故</span>
                            )}
                          </div>
                          <span className="text-[8px] text-zinc-600 uppercase font-black shrink-0">{sChar.Gender || 'NPC'} / {sChar.Species || 'Human'}</span>
                        </div>
                        {(sChar.Identity || (sChar.Aliases && sChar.Aliases.length > 0)) && (
                          <p className="text-[9px] text-zinc-500 truncate">
                            {[sChar.Identity, sChar.Aliases?.length ? `别名:${sChar.Aliases.join('、')}` : ''].filter(Boolean).join(' · ')}
                          </p>
                        )}
                        <p className="text-[10px] text-zinc-500 line-clamp-1 italic">
                          {secDead ? (sChar.Death_Reason ? `已故：${sChar.Death_Reason}` : '已故') : (sChar.Current_Status || sChar.Bio)}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Characters */}
            <div className="space-y-4">
              <p className="text-[10px] font-black uppercase tracking-widest text-zinc-600">Relationships</p>
              <div className="space-y-3">
                {gameState.Characters?.map((char, cidx) => {
                  const charDead = isCharDead(char);
                  return (
                    <div key={`char-${char.Name}-${cidx}`} className={cn(
                      "p-4 border rounded-xl space-y-3 transition-all duration-500",
                      charDead
                        ? "border-rose-950/60 bg-zinc-950/40 opacity-60"
                        : char.Status !== 'Offline'
                          ? "border-zinc-700 bg-zinc-900/40 shadow-[0_0_15px_rgba(255,255,255,0.05)]"
                          : "border-zinc-900 bg-zinc-950/30 opacity-60"
                    )}>
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <div className={cn(
                            "w-1.5 h-1.5 rounded-full shrink-0",
                            charDead ? "bg-rose-600" : char.Status !== 'Offline' ? "bg-emerald-500 animate-pulse" : "bg-zinc-800"
                          )} />
                          <span className={cn("font-bold text-sm truncate", charDead && "text-zinc-400 line-through")}>{char.Name}</span>
                          {charDead && (
                            <span className="text-[8px] px-1.5 py-0.5 rounded bg-rose-950/80 border border-rose-800/60 text-rose-300 font-black uppercase shrink-0">
                              已故
                            </span>
                          )}
                        </div>
                        <span className="text-[9px] px-2 py-0.5 rounded-full border border-zinc-800 text-zinc-500 uppercase font-black tracking-tighter shrink-0">
                          {char.Relationship || char.Tension_Level}
                        </span>
                      </div>
                      {(char.Age || char.Birthday || char.Identity || (char.Aliases && char.Aliases.length > 0)) && (
                        <p className="text-[9px] text-zinc-500 truncate -mt-1.5 tabular-nums">
                          {[
                            char.Age ? `${char.Age}岁` : '',
                            char.Birthday ? `生日 ${char.Birthday}` : (char.Birth_Month && char.Birth_Day ? `生日 ${char.Birth_Month}月${char.Birth_Day}日` : ''),
                            char.Identity || '',
                            char.Aliases?.length ? `别名:${char.Aliases.join('、')}` : ''
                          ].filter(Boolean).join(' · ')}
                        </p>
                      )}
                      {charDead && char.Death_Reason && (
                        <p className="text-[10px] text-rose-400/80 italic line-clamp-2 -mt-1">
                          死因：{char.Death_Reason}
                        </p>
                      )}
                      <div className="grid grid-cols-2 gap-3">
                        <div className="space-y-1">
                          <div className="flex justify-between text-[8px] text-zinc-600 uppercase font-bold">
                            <span>Aff</span>
                            <span>{(char.Affection ?? 0).toFixed(1)}%</span>
                          </div>
                          <div className="h-0.5 bg-zinc-900 rounded-full overflow-hidden">
                            <motion.div 
                              initial={{ width: 0 }}
                              animate={{ width: `${char.Affection}%` }}
                              className="h-full bg-white"
                            />
                          </div>
                        </div>
                        <div className="space-y-1">
                          <div className="flex justify-between text-[8px] text-rose-900 uppercase font-bold">
                            <span>Cor</span>
                            <span>{(char.Corruption ?? 0).toFixed(1)}%</span>
                          </div>
                          <div className="h-0.5 bg-zinc-900 rounded-full overflow-hidden">
                            <motion.div 
                              initial={{ width: 0 }}
                              animate={{ width: `${char.Corruption || 0}%` }}
                              className="h-full bg-rose-500"
                            />
                          </div>
                        </div>
                      </div>

                      {charDead ? (
                        <div className="pt-1">
                          <div className="w-full py-1.5 bg-rose-950/20 border border-rose-900/30 rounded-lg text-[9px] text-rose-400/80 uppercase font-black tracking-widest text-center">
                            已故 · 无法进行交互
                          </div>
                        </div>
                      ) : (() => {
                        const phoneReady = hasSmartphoneDevice(gameState);
                        const contactReady = hasCharacterContact(char, gameState);
                        const unreadCount = Number(gameState.Unread_Messages?.[char.Name] || 0);
                        const remoteDisabled = !phoneReady || !contactReady;
                        return (
                          <div className="flex gap-1.5 pt-1">
                            {char.Status !== 'Offline' && (
                              <button 
                                type="button"
                                onClick={(e) => { e.preventDefault(); e.stopPropagation(); handleInteraction(char, 'click'); }}
                                className="flex-1 py-1.5 bg-zinc-800 hover:bg-zinc-700 rounded-lg text-[9px] uppercase font-black tracking-widest transition-all flex items-center justify-center gap-1.5"
                              >
                                <Activity className="w-2.5 h-2.5" />
                                当面
                              </button>
                            )}
                            <button 
                              type="button"
                              onClick={(e) => { e.preventDefault(); e.stopPropagation(); handleInteraction(char, 'call'); }}
                              title={!phoneReady ? '需要持有智能手机' : !contactReady ? '尚未获取该角色联系方式' : '发起语音通话'}
                              className={cn(
                                "flex-1 py-1.5 rounded-lg text-[9px] uppercase font-black tracking-widest transition-all flex items-center justify-center gap-1.5",
                                remoteDisabled
                                  ? "bg-zinc-950 border border-zinc-800/80 text-zinc-600"
                                  : "bg-zinc-900 hover:bg-zinc-800 text-zinc-200"
                              )}
                            >
                              {remoteDisabled ? <Lock className="w-2.5 h-2.5" /> : <Phone className="w-2.5 h-2.5" />}
                              {!phoneReady ? '需手机' : !contactReady ? '无联系' : '通话'}
                            </button>
                            <button 
                              type="button"
                              onClick={(e) => { e.preventDefault(); e.stopPropagation(); handleInteraction(char, 'message'); }}
                              title={!phoneReady ? '需要持有智能手机' : !contactReady ? '尚未获取该角色联系方式' : '查看/发送信息'}
                              className={cn(
                                "relative flex-1 py-1.5 rounded-lg text-[9px] uppercase font-black tracking-widest transition-all flex items-center justify-center gap-1.5",
                                remoteDisabled
                                  ? "bg-zinc-950 border border-zinc-800/80 text-zinc-600"
                                  : unreadCount > 0
                                    ? "bg-sky-500/20 border border-sky-500/50 text-sky-200 hover:bg-sky-500/30"
                                    : "bg-zinc-900 hover:bg-zinc-800 text-zinc-200"
                              )}
                            >
                              {remoteDisabled ? <Lock className="w-2.5 h-2.5" /> : <MessageSquare className="w-2.5 h-2.5" />}
                              <span>信息{unreadCount > 0 ? ` (${unreadCount})` : ''}</span>
                            </button>
                          </div>
                        );
                      })()}
                    </div>
                  );
                })}
              </div>
            </div>

          </div>
        )}
      </aside>

      {/* Main Content */}
      <main className="flex-grow flex flex-col relative overflow-hidden h-[100dvh] w-full">
        {/* Main Header Status Bar: Always displays full non-clipped Day, Calendar Date, Festival, Clock, Weather, Time Spent & Location */}
        {gameState && (
          <header className="shrink-0 border-b border-zinc-900/80 bg-zinc-950/90 backdrop-blur px-6 md:px-12 py-2.5 z-10">
            <div className="max-w-3xl mx-auto flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 text-xs">
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 min-w-0">
                <Calendar className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                <span className="font-bold text-zinc-100 whitespace-normal break-words tabular-nums">
                  第 {gameState.Day || 1} 天 · {formatDisplayCalendar(gameState)}
                </span>
                {gameState.Festival && (
                  <span className="text-[10px] text-amber-300 bg-amber-950/60 border border-amber-800/50 px-1.5 py-0.5 rounded font-semibold">
                    {gameState.Festival}
                  </span>
                )}
                <span className="text-zinc-600">|</span>
                <span className="text-zinc-300 font-mono tabular-nums whitespace-normal break-words">
                  {formatDisplayClock(gameState)}
                </span>
                <span className="text-zinc-400">· {gameState.Weather || '晴朗'}</span>
                {gameState.Time_Spent !== undefined && gameState.Time_Spent !== '' && (
                  <span className="text-[10px] text-zinc-300 font-mono tabular-nums bg-zinc-900 border border-zinc-800 px-1.5 py-0.5 rounded">
                    +{typeof gameState.Time_Spent === 'number' ? `${gameState.Time_Spent}分钟` : gameState.Time_Spent}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2 text-zinc-200 font-semibold min-w-0">
                <MapPin className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span className="whitespace-normal break-words">{gameState.Location || '未知地点'}</span>
                {gameState.Current_Coords && (
                  <span className="hidden sm:inline text-[11px] font-mono tabular-nums text-zinc-400 whitespace-nowrap shrink-0">
                    {formatCoords3D(gameState.Current_Coords)}
                  </span>
                )}
                <button
                  type="button"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    soundManager.playClick();
                    setCalendarInitialTab('month');
                    setShowCalendarModal(true);
                  }}
                  className="px-2 py-0.5 rounded border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 text-[11px] font-medium text-amber-300 transition-colors whitespace-nowrap shrink-0 flex items-center gap-1"
                  title="打开世界日历、预定约会与每周日程表"
                >
                  <Calendar className="w-3 h-3" />
                  <span>日历</span>
                </button>
                <button
                  type="button"
                  onClick={(e) => { e.preventDefault(); e.stopPropagation(); soundManager.playClick(); setShowWorldMapModal(true); }}
                  className="px-2 py-0.5 rounded border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 text-[11px] font-medium text-sky-300 transition-colors whitespace-nowrap shrink-0 flex items-center gap-1"
                  title="打开三维世界空间与区域地图"
                >
                  <Compass className="w-3 h-3" />
                  <span>地图</span>
                </button>
              </div>
            </div>
          </header>
        )}

        {/* Narrative Area */}
        <div 
          ref={scrollRef}
          className="flex-grow overflow-y-auto p-8 md:p-16 space-y-12"
        >
          <AnimatePresence>
            {history?.map((entry, idx) => (
              <motion.div
                key={`${entry.id || 'history'}-${idx}`}
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.8 }}
                className="max-w-3xl mx-auto space-y-8"
              >
                {entry.choice && (
                  <div className="flex justify-center items-center gap-4">
                    <div className="h-px bg-zinc-900 flex-grow" />
                    <span className="text-[10px] uppercase tracking-[0.3em] text-zinc-600 font-black px-4 py-2 border border-zinc-900 rounded-full bg-black/50">
                      Chosen: {entry.choice}
                    </span>
                    <div className="h-px bg-zinc-900 flex-grow" />
                    {entry.gameState && (
                      <button 
                        type="button"
                        onClick={(e) => { e.preventDefault(); e.stopPropagation(); handleBacktrack(idx); }}
                        className="p-2 hover:bg-zinc-900 rounded-full text-zinc-700 hover:text-white transition-all group relative"
                        title="Backtrack to this point"
                      >
                        <History className="w-3 h-3" />
                        <span className="absolute left-full ml-2 px-2 py-1 bg-zinc-900 text-[8px] whitespace-nowrap opacity-0 group-hover:opacity-100 transition-opacity rounded border border-zinc-800">
                          回到此处 (Backtrack)
                        </span>
                      </button>
                    )}
                  </div>
                )}
                {!entry.choice && idx > 0 && entry.gameState && (
                   <div className="flex justify-end">
                     <button 
                        type="button"
                        onClick={(e) => { e.preventDefault(); e.stopPropagation(); handleBacktrack(idx); }}
                        className="p-2 hover:bg-zinc-900 rounded-full text-zinc-700 hover:text-white transition-all group relative"
                        title="Backtrack to this point"
                      >
                        <History className="w-3 h-3" />
                      </button>
                   </div>
                )}
                <div className="prose prose-invert prose-zinc max-w-none">
                  {entry.type === 'interaction' && (
                    <div className="flex items-center justify-between gap-2 mb-4">
                      <div className="flex items-center gap-2">
                        <div className={cn(
                          "w-1 h-4",
                          entry.interactionMeta?.mode === 'call'
                            ? "bg-blue-500"
                            : entry.interactionMeta?.mode === 'message'
                              ? "bg-purple-500"
                              : "bg-emerald-500"
                        )} />
                        <span className={cn(
                          "text-[10px] uppercase font-black tracking-widest",
                          entry.interactionMeta?.mode === 'call'
                            ? "text-blue-400"
                            : entry.interactionMeta?.mode === 'message'
                              ? "text-purple-400"
                              : "text-emerald-500"
                        )}>
                          {entry.interactionMeta?.mode === 'call'
                            ? `语音通话记录 · ${entry.interactor}`
                            : entry.interactionMeta?.mode === 'message'
                              ? `手机信息记录 · ${entry.interactor}`
                              : `Interaction with ${entry.interactor}`}
                        </span>
                      </div>
                      {entry.interactionMeta?.totalMinutes ? (
                        <span className="text-[10px] font-mono text-zinc-500 tabular-nums">
                          约 {entry.interactionMeta.totalMinutes} 分钟
                        </span>
                      ) : null}
                    </div>
                  )}
                  {entry.type === 'interaction' && entry.interactionMeta?.items && entry.interactionMeta.items.length > 0 ? (
                    <div className={cn(
                      "rounded-2xl border p-4 space-y-2.5 not-prose",
                      entry.interactionMeta.mode === 'call'
                        ? "border-blue-950/60 bg-zinc-950/70"
                        : "border-purple-950/50 bg-zinc-950/70"
                    )}>
                      {entry.interactionMeta.items.map((item) => {
                        const sticker = getStickerById(item.stickerId);
                        const isPlayer = item.sender === 'player';
                        if (entry.interactionMeta?.mode === 'call') {
                          return (
                            <div key={item.id} className="flex items-baseline gap-2.5 text-sm leading-relaxed">
                              <span className={cn(
                                "text-[11px] font-black shrink-0 min-w-[3.2rem]",
                                isPlayer ? "text-emerald-400" : "text-blue-300"
                              )}>
                                {item.senderName}
                              </span>
                              <span className="text-zinc-200">{item.text}</span>
                              {item.timeLabel && (
                                <span className="ml-auto text-[10px] font-mono text-zinc-600 shrink-0 tabular-nums">
                                  {item.timeLabel}
                                </span>
                              )}
                            </div>
                          );
                        }
                        return (
                          <div key={item.id} className={cn("flex flex-col gap-1", isPlayer ? "items-end" : "items-start")}>
                            <div className="flex items-center gap-1.5 text-[10px] text-zinc-500">
                              <span>{item.senderName}</span>
                              {item.timeLabel && <span className="font-mono tabular-nums">{item.timeLabel}</span>}
                            </div>
                            <div className={cn(
                              "max-w-[85%] rounded-2xl px-3.5 py-2 text-sm space-y-1.5",
                              isPlayer
                                ? "bg-emerald-950/60 border border-emerald-800/40 text-emerald-50"
                                : "bg-zinc-900 border border-zinc-800 text-zinc-200"
                            )}>
                              {item.text && <p className="leading-relaxed whitespace-pre-wrap">{item.text}</p>}
                              {sticker && (
                                <div className={cn("inline-flex items-center gap-2 px-2.5 py-1.5 rounded-xl border text-xs", sticker.accent)}>
                                  <span className="text-xl leading-none">{sticker.emoji}</span>
                                  <div className="leading-tight">
                                    <div className="font-bold text-[11px]">{sticker.label}</div>
                                    <div className="text-[10px] opacity-80">{sticker.caption}</div>
                                  </div>
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className={cn(
                      "leading-relaxed font-serif text-zinc-300",
                      entry.type === 'interaction' 
                        ? "text-base italic border-l-2 border-zinc-800 pl-6 py-2" 
                        : "text-lg md:text-xl first-letter:text-5xl first-letter:font-black first-letter:mr-3 first-letter:float-left first-letter:text-white"
                    )}>
                      <Markdown>{entry.narrative}</Markdown>
                    </div>
                  )}
                </div>
                {idx < history.length - 1 && <div className="h-px bg-zinc-900 w-24 mx-auto" />}
              </motion.div>
            ))}
          </AnimatePresence>

          {isLoading && (
            <div className="max-w-3xl mx-auto space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-4 text-zinc-500 italic animate-pulse">
                  <Sparkles className="w-5 h-5" />
                  <span>命运正在交织...</span>
                </div>
                <button 
                  type="button"
                  onClick={(e) => { e.preventDefault(); e.stopPropagation(); stopGeneration(); }}
                  className="px-4 py-2 bg-red-950/30 border border-red-900/50 text-red-500 rounded-full text-[10px] font-black uppercase tracking-widest hover:bg-red-900/50 transition-all flex items-center gap-2"
                >
                  <Square className="w-3 h-3 fill-current" />
                  手动停止 (Stop)
                </button>
              </div>
              <div className="flex items-center gap-2 text-[10px] font-mono text-zinc-700 uppercase tracking-widest">
                <Clock className="w-3 h-3" />
                <span>Processing: {(loadingTime || 0).toFixed(1)}s</span>
              </div>
            </div>
          )}

          {isIllustrating && (
            <div className="max-w-3xl mx-auto space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-4 text-emerald-500 italic animate-pulse">
                  <Camera className="w-5 h-5" />
                  <span>正在捕捉瞬间...</span>
                </div>
                <button 
                  type="button"
                  onClick={(e) => { e.preventDefault(); e.stopPropagation(); stopGeneration(); }}
                  className="px-4 py-2 bg-red-950/30 border border-red-900/50 text-red-500 rounded-full text-[10px] font-black uppercase tracking-widest hover:bg-red-900/50 transition-all flex items-center gap-2"
                >
                  <Square className="w-3 h-3 fill-current" />
                  手动停止 (Stop)
                </button>
              </div>
            </div>
          )}

          {error && (
            <div className="max-w-3xl mx-auto p-6 border border-red-900/50 bg-red-950/20 rounded-2xl space-y-3">
              <div className="flex items-center gap-2 text-red-500">
                <Shield className="w-4 h-4" />
                <span className="text-xs font-black uppercase tracking-widest">System Error</span>
              </div>
              <div className="text-sm text-zinc-300 leading-relaxed">
                {typeof error === 'string' || React.isValidElement(error) ? error : renderSafeText(error)}
              </div>
              <div className="flex items-center gap-4 pt-1">
                <button
                  type="button"
                  onClick={(e) => { e.preventDefault(); e.stopPropagation(); setError(null); }}
                  className="text-[11px] uppercase font-bold text-emerald-400 hover:text-emerald-300 transition-colors underline underline-offset-4"
                >
                  关闭提示继续
                </button>
                <button 
                  type="button"
                  onClick={(e) => { e.preventDefault(); e.stopPropagation(); resetGame(); }}
                  className="text-[11px] uppercase font-bold text-zinc-500 hover:text-white transition-colors underline underline-offset-4"
                >
                  返回主菜单
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Options Area */}
        <div className="border-t border-zinc-900 bg-[#050505]/80 backdrop-blur-xl relative">
          <div className="absolute -top-10 left-1/2 -translate-x-1/2 z-20">
            <button
              type="button"
              onClick={(e) => { e.preventDefault(); e.stopPropagation(); soundManager.playClick(); setShowOptions(!showOptions); }}
              className="flex items-center gap-2 px-4 py-2 bg-zinc-950 border border-zinc-900 rounded-t-xl text-[10px] font-black uppercase tracking-widest text-zinc-500 hover:text-white transition-all shadow-2xl"
            >
              {showOptions ? <ChevronDown className="w-3 h-3" /> : <ChevronUp className="w-3 h-3" />}
              {showOptions ? '隐藏选项' : '显示选项'}
            </button>
          </div>

          <AnimatePresence>
            {showOptions && (
              <motion.div 
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={{ duration: 0.5, ease: "easeInOut" }}
                className="overflow-hidden"
              >
                <div className="p-8 max-h-[70vh] overflow-y-auto custom-scrollbar">
                  <div className="max-w-3xl mx-auto space-y-6">
                    {/* Settlement Button */}
                    <div className="flex justify-center mb-4">
                      <button
                        type="button"
                        onClick={(e) => { e.preventDefault(); e.stopPropagation(); handleSettlement(); }}
                        disabled={isLoading || isSettling || history.length === 0}
                        className="px-6 py-2 bg-emerald-950/30 border border-emerald-900/50 text-emerald-500 rounded-full text-[10px] font-black uppercase tracking-[0.3em] hover:bg-emerald-900/50 transition-all flex items-center gap-2 disabled:opacity-30"
                      >
                        <ScrollText className="w-3 h-3" />
                        进行结算 (Settlement)
                      </button>
                    </div>

                    <div className="flex flex-col gap-4">
                      <div className="flex flex-col md:flex-row gap-4 items-end">
                        <div className="flex-grow space-y-2">
                          <p className="text-[10px] font-black uppercase tracking-widest text-zinc-600">插画风格 (Illustration Style)</p>
                          <input 
                            type="text"
                            value={illustrationStyle}
                            onChange={(e) => setIllustrationStyle(e.target.value)}
                            placeholder="例如: 赛博朋克, 唯美古风, 极简黑白..."
                            className="w-full bg-zinc-950 border border-zinc-900 rounded-xl py-2 px-4 text-xs focus:border-white outline-none transition-all"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={(e) => { e.preventDefault(); e.stopPropagation(); handleIllustrate(); }}
                          disabled={isIllustrating || isLoading}
                          className="flex items-center gap-2 px-6 py-2 bg-white text-black rounded-full text-[10px] font-black uppercase tracking-widest hover:bg-zinc-200 transition-all disabled:opacity-50 h-10"
                        >
                          <Camera className="w-3 h-3" />
                          生成插画 (Illustrate)
                        </button>
                      </div>
                    </div>
                    <div className="flex flex-col gap-4">
                      {!isEventEngine && plotMode && (
                        <button
                          type="button"
                          onClick={(e) => { 
                            e.preventDefault(); 
                            e.stopPropagation(); 
                            handleChoice("【系统指令：请严格按照剧情模式推进主线剧情，确保叙事贴合原作/预设剧情，推进速度遵循当前设置。】"); 
                          }}
                          disabled={isLoading}
                          className="w-full p-4 bg-gradient-to-r from-emerald-600/20 to-teal-600/20 border border-emerald-500/40 rounded-xl text-emerald-400 hover:from-emerald-600/30 hover:to-teal-600/30 transition-all flex items-center justify-center gap-3 group relative overflow-hidden shadow-[0_0_20px_rgba(16,185,129,0.1)]"
                        >
                          <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/5 to-transparent -translate-x-full group-hover:animate-[shimmer_2s_infinite]" />
                          <ScrollText className="w-4 h-4 group-hover:scale-110 transition-transform relative z-10" />
                          <span className="text-sm font-black uppercase tracking-[0.2em] relative z-10 drop-shadow-sm">
                            按剧情模式推进 (Follow Plot)
                          </span>
                          <div className="absolute right-4 w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                        </button>
                      )}
                      {(!options || options.length === 0) &&
                      history.length > 0 &&
                      history[history.length - 1]?.type === 'interaction' &&
                      (history[history.length - 1]?.interactionMeta?.mode === 'call' ||
                        history[history.length - 1]?.interactionMeta?.mode === 'message') ? (
                        <div className="p-4 rounded-xl border border-zinc-800/80 bg-zinc-950/70 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                          <div className="space-y-0.5">
                            <p className="text-xs font-semibold text-zinc-200">
                              已完成一次{history[history.length - 1]?.interactionMeta?.mode === 'call' ? '语音通话' : '信息沟通'}并写入历史记录
                            </p>
                            <p className="text-[11px] text-zinc-500">
                              通话/信息发生前的不合时宜旧选项已自动移除。可在下方输入下一步行动，或直接顺接刚才对话推进。
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              handleChoice(`顺接刚才与${history[history.length - 1]?.interactor || '对方'}的${history[history.length - 1]?.interactionMeta?.mode === 'call' ? '通话' : '信息'}互动，自然继续接下来的行动与剧情。`);
                            }}
                            disabled={isLoading || !isOnline}
                            className="shrink-0 px-4 py-2 bg-white text-black hover:bg-zinc-200 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all disabled:opacity-40"
                          >
                            <span>顺接对话继续</span>
                            <ArrowRight className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          {options?.map((option, idx) => (
                            <button
                              key={`option-${option.id || `opt-${idx}`}-${idx}`}
                              type="button"
                              onClick={(e) => { e.preventDefault(); e.stopPropagation(); handleChoice(option); }}
                              disabled={isLoading}
                              className="group relative p-4 text-left border border-zinc-800 rounded-xl hover:border-white transition-all duration-300 disabled:opacity-50"
                            >
                              <div className="flex items-start gap-4">
                                <span className="text-[10px] font-black text-zinc-600 group-hover:text-white transition-colors pt-1">
                                  [{option.id}]
                                </span>
                                <span className="text-sm font-medium group-hover:translate-x-1 transition-transform inline-block">
                                  {option.text}
                                </span>
                              </div>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Custom Input */}
                    <div className="relative group">
                      <input 
                        type="text"
                        value={customInput}
                        onChange={(e) => setCustomInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && customInput.trim() && !isLoading && isOnline) {
                            e.preventDefault();
                            e.stopPropagation();
                            handleChoice(customInput);
                          }
                        }}
                        disabled={!isOnline}
                        placeholder={isOnline ? "输入你的自定义行动或对话..." : "离线状态下无法进行 AI 交互"}
                        className={cn(
                          "w-full bg-zinc-950 border border-zinc-900 rounded-2xl py-4 pl-6 pr-16 text-sm outline-none transition-all group-hover:border-zinc-700",
                          isOnline ? "focus:border-white" : "opacity-50 cursor-not-allowed"
                        )}
                      />
                      <button 
                        type="button"
                        onClick={(e) => { e.preventDefault(); e.stopPropagation(); customInput.trim() && handleChoice(customInput); }}
                        disabled={!customInput.trim() || isLoading || !isOnline}
                        className="absolute right-2 top-1/2 -translate-y-1/2 p-2 bg-white text-black rounded-xl hover:bg-zinc-200 transition-all disabled:opacity-0"
                      >
                        <Send className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </main>

      {/* Settlement Modals */}
      {isSettling && <SettlementProgressModal progress={settlementProgress} />}
      <AnimatePresence>
        {showSettlementResult && currentSettlement && (
          <SettlementResultModal 
            archive={currentSettlement} 
            onClose={() => setShowSettlementResult(false)} 
          />
        )}
        {showSettlementArchive && (
          <SettlementArchiveModal 
            archives={settlementArchives}
            onClose={() => setShowSettlementArchive(false)}
            onDelete={deleteSettlementArchive}
            onView={(archive) => {
              setCurrentSettlement(archive);
              setShowSettlementResult(true);
            }}
          />
        )}
      </AnimatePresence>

      {/* Modals */}
      <AnimatePresence>
        {showRelationTable && gameState && (
          <RelationTableModal 
            characters={[gameState.Protagonist, ...gameState.Characters]} 
            onClose={() => setShowRelationTable(false)} 
            onGeneratePortrait={handlePortrait}
            isIllustrating={isIllustrating}
            onViewSkills={setShowSkillsModal}
          />
        )}
        {showSaveLoad && (
          <SaveLoadModal 
            saveSlots={saveSlots} 
            onClose={() => setShowSaveLoad(false)} 
            onLoad={loadGame}
            onSave={saveGame}
            onDelete={deleteSave}
            onExport={exportSaves}
            onImport={importSaves}
            onUpdateMetadata={updateSaveSlotMetadata}
          />
        )}
        {interactionTarget && gameState && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/90 backdrop-blur-md"
            onClick={(e) => { e.preventDefault(); e.stopPropagation(); if (!isInteracting) closeInteractionModal(); }}
          >
            {interactionTarget.type === 'message' ? (
              <motion.div
                initial={{ scale: 0.94, y: 16 }}
                animate={{ scale: 1, y: 0 }}
                exit={{ scale: 0.94, y: 16 }}
                className="bg-zinc-950 border border-zinc-800 rounded-3xl w-full max-w-lg h-[82vh] max-h-[720px] flex flex-col overflow-hidden shadow-2xl"
                onClick={(e) => { e.preventDefault(); e.stopPropagation(); }}
              >
                {/* Chat Header */}
                <div className="px-5 py-4 border-b border-zinc-900 flex items-center justify-between shrink-0 bg-zinc-950">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="p-2 bg-purple-950/60 border border-purple-800/40 rounded-xl shrink-0">
                      <MessageSquare className="w-4 h-4 text-purple-400" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <h3 className="text-sm font-black text-white truncate">{interactionTarget.char.Name}</h3>
                        <span className="text-[10px] text-zinc-400 truncate">
                          {interactionTarget.char.Relationship || interactionTarget.char.Identity || '联系人'}
                        </span>
                      </div>
                      <p className="text-[10px] text-zinc-500 font-mono tabular-nums">
                        {formatDisplayClock(gameState)} · 已聊 {interactionTarget.totalMinutes} 分钟（单次上限8分）
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={isInteracting}
                    onClick={(e) => { e.preventDefault(); e.stopPropagation(); closeInteractionModal(); }}
                    className="px-3 py-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-xs font-bold text-zinc-300 hover:text-white transition-all flex items-center gap-1.5 disabled:opacity-40"
                  >
                    <X className="w-3.5 h-3.5" />
                    结束聊天
                  </button>
                </div>

                {/* Chat Thread Messages */}
                <div
                  ref={interactionScrollRef}
                  className="flex-1 overflow-y-auto p-4 space-y-3 bg-[#09090b] custom-scrollbar"
                >
                  {(() => {
                    const thread = gameState.Chat_Threads?.[interactionTarget.char.Name] || [];
                    if (thread.length === 0) {
                      return (
                        <div className="h-full flex flex-col items-center justify-center text-center text-zinc-600 space-y-2 py-12">
                          <MessageSquare className="w-8 h-8 opacity-30" />
                          <p className="text-xs">暂无消息记录，发一句问候或挑个表情包开场吧</p>
                        </div>
                      );
                    }
                    return thread.map((msg) => {
                      if (msg.isSystemNotice) {
                        return (
                          <div key={msg.id} className="flex justify-center py-1">
                            <div className="px-3 py-1.5 rounded-lg bg-zinc-900/90 border border-amber-500/30 text-[11px] text-amber-200/90 text-center max-w-[90%]">
                              {msg.text}
                            </div>
                          </div>
                        );
                      }
                      const isPlayer = msg.sender === 'player';
                      const sticker = getStickerById(msg.stickerId);
                      const proactiveLabel =
                        msg.proactiveType === 'appointment_reminder'
                          ? '约会提醒'
                          : msg.proactiveType === 'intel'
                            ? '情报消息'
                            : msg.proactiveType === 'hangout_invite'
                              ? '邀约消息'
                              : msg.proactiveType === 'festival_birthday'
                                ? '节日问候'
                                : msg.proactiveType === 'routine_alert'
                                  ? '考勤提醒'
                                  : msg.proactiveType === 'daily_care'
                                    ? '日常关心'
                                    : '';
                      return (
                        <div key={msg.id} className={cn("flex flex-col gap-1", isPlayer ? "items-end" : "items-start")}>
                          <div className="flex items-center gap-1.5 text-[10px] text-zinc-500 px-1">
                            <span>{msg.senderName}</span>
                            {proactiveLabel && <span className="text-sky-400">· {proactiveLabel}</span>}
                            {msg.timeLabel && <span className="font-mono tabular-nums">{msg.timeLabel}</span>}
                          </div>
                          <div className={cn(
                            "max-w-[82%] rounded-2xl px-3.5 py-2.5 text-sm space-y-2",
                            isPlayer
                              ? "bg-emerald-900/50 border border-emerald-700/40 text-emerald-50 rounded-tr-sm"
                              : "bg-zinc-900 border border-zinc-800 text-zinc-100 rounded-tl-sm"
                          )}>
                            {msg.text && <p className="leading-relaxed whitespace-pre-wrap">{msg.text}</p>}
                            {msg.transfer && (
                              <div className={cn(
                                "rounded-xl border px-3 py-2.5 min-w-[205px] space-y-1",
                                msg.transfer.status === 'returned'
                                  ? "bg-zinc-950/70 border-zinc-700/60 text-zinc-300"
                                  : msg.transfer.direction === 'to_player'
                                    ? "bg-emerald-950/70 border-emerald-500/50 text-emerald-50"
                                    : "bg-amber-950/70 border-amber-500/50 text-amber-50"
                              )}>
                                <div className="flex items-center justify-between gap-3">
                                  <div className="flex items-center gap-1.5">
                                    <Wallet className={cn(
                                      "w-4 h-4 shrink-0",
                                      msg.transfer.status === 'returned'
                                        ? "text-zinc-400"
                                        : msg.transfer.direction === 'to_player'
                                          ? "text-emerald-400"
                                          : "text-amber-400"
                                    )} />
                                    <span className="text-[11px] font-bold">
                                      {msg.transfer.direction === 'to_player' ? '收到对方转账' : '直接转账'}
                                    </span>
                                  </div>
                                  <span className={cn(
                                    "text-[10px] font-semibold px-1.5 py-0.5 rounded",
                                    msg.transfer.status === 'returned'
                                      ? "bg-zinc-800 text-zinc-400"
                                      : msg.transfer.direction === 'to_player'
                                        ? "bg-emerald-900/80 text-emerald-300"
                                        : "bg-amber-900/80 text-amber-200"
                                  )}>
                                    {msg.transfer.status === 'returned'
                                      ? '已退回'
                                      : msg.transfer.direction === 'to_player'
                                        ? '已入账'
                                        : '已转出'}
                                  </span>
                                </div>
                                <div className="text-lg font-black font-mono tabular-nums tracking-tight">
                                  {msg.transfer.direction === 'to_player' ? '+' : ''}¥{msg.transfer.amount.toLocaleString()}
                                </div>
                                {msg.transfer.note && (
                                  <p className="text-[11px] opacity-80 truncate">备注：{msg.transfer.note}</p>
                                )}
                              </div>
                            )}
                            {msg.attachment && msg.attachment.type === 'txt' && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  soundManager.playClick();
                                  setViewingTxtDoc({
                                    fileName: msg.attachment!.fileName,
                                    title: msg.attachment!.title,
                                    summary: msg.attachment!.summary,
                                    content: msg.attachment!.content,
                                    isEvidence: msg.attachment!.isEvidence,
                                    source: msg.attachment!.source || msg.senderName,
                                  });
                                }}
                                className="w-full text-left rounded-xl border border-sky-500/40 bg-sky-950/50 hover:bg-sky-900/50 px-3 py-2.5 transition-all space-y-1 min-w-[215px]"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <div className="flex items-center gap-1.5 min-w-0">
                                    <FileText className="w-4 h-4 text-sky-400 shrink-0" />
                                    <span className="text-xs font-bold text-sky-100 truncate">{msg.attachment.fileName}</span>
                                  </div>
                                  <span className="text-[9px] font-black uppercase px-1.5 py-0.5 rounded bg-sky-900/70 text-sky-300 shrink-0">
                                    {msg.attachment.isEvidence ? '证据 TXT' : 'TXT'}
                                  </span>
                                </div>
                                <p className="text-[11px] text-sky-200/80 line-clamp-2 leading-snug">
                                  {msg.attachment.summary}
                                </p>
                                <p className="text-[10px] text-sky-400/90 font-semibold">点击打开查看 / 导出 .txt</p>
                              </button>
                            )}
                            {sticker && (
                              <div className={cn("inline-flex items-center gap-2.5 px-3 py-2 rounded-xl border", sticker.accent)}>
                                <span className="text-2xl leading-none">{sticker.emoji}</span>
                                <div className="leading-tight">
                                  <div className="text-xs font-bold">{sticker.label}</div>
                                  <div className="text-[10px] opacity-80">{sticker.caption}</div>
                                </div>
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    });
                  })()}
                  {isInteracting && (
                    <div className="flex items-center gap-2 text-xs text-zinc-400 italic px-2 py-1 animate-pulse">
                      <span>{interactionTarget.char.Name} 正在输入中...</span>
                    </div>
                  )}
                </div>

                {/* Chat Action Error Toast */}
                {chatActionError && (
                  <div className="px-4 py-1.5 bg-red-950/70 border-t border-red-800/60 text-[11px] text-red-200 flex items-center justify-between shrink-0">
                    <span>{chatActionError}</span>
                    <button type="button" onClick={() => setChatActionError(null)} className="text-red-300 hover:text-white">
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                )}

                {/* Send TXT File Drawer (Pick from Inventory / Import Local .txt / Quick Create .txt) */}
                {showChatTxtDrawer && (
                  <div className="border-t border-zinc-900 bg-zinc-950/95 px-3.5 py-3 shrink-0 space-y-2.5 max-h-64 overflow-y-auto custom-scrollbar">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold text-sky-300 flex items-center gap-1.5">
                        <FileText className="w-3.5 h-3.5" />
                        发送 TXT 文件（作为证据或资料发给 {interactionTarget.char.Name}）
                      </span>
                      <div className="flex items-center gap-2">
                        <label className="cursor-pointer px-2 py-1 rounded-lg bg-sky-950/80 border border-sky-700/60 hover:bg-sky-900/70 text-[10px] font-bold text-sky-200 flex items-center gap-1">
                          <Upload className="w-3 h-3" />
                          导入本地 .txt
                          <input
                            type="file"
                            accept=".txt,text/plain"
                            className="hidden"
                            onChange={async (e) => {
                              const file = e.target.files?.[0];
                              e.target.value = '';
                              if (!file) return;
                              const att = await handleImportTxtToInventory(file);
                              if (att) {
                                submitMessageTurn({ txtFile: att });
                              }
                            }}
                          />
                        </label>
                        <button
                          type="button"
                          onClick={() => setShowChatTxtDrawer(false)}
                          className="text-[10px] text-zinc-500 hover:text-zinc-300"
                        >
                          收起
                        </button>
                      </div>
                    </div>

                    {(() => {
                      const docItems = (gameState.Inventory || []).filter((it) => isDocumentLikeItem(it));
                      return docItems.length > 0 ? (
                        <div className="space-y-1.5">
                          <p className="text-[10px] text-zinc-500 font-semibold">从背包选择已有 TXT 文件发送：</p>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                            {docItems.map((it, idx) => {
                              const att = itemToChatTxtAttachment(it);
                              return (
                                <button
                                  key={`chat-doc-${att.fileName}-${idx}`}
                                  type="button"
                                  disabled={isInteracting}
                                  onClick={(e) => {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    submitMessageTurn({ txtFile: att });
                                  }}
                                  className="text-left px-2.5 py-2 rounded-xl bg-zinc-900/80 hover:bg-sky-950/50 border border-zinc-800 hover:border-sky-700/60 transition-all disabled:opacity-40"
                                >
                                  <div className="flex items-center justify-between gap-1.5">
                                    <span className="text-[11px] font-bold text-sky-200 truncate">{att.fileName}</span>
                                    {att.isEvidence && <span className="text-[9px] text-amber-400 font-bold shrink-0">证据</span>}
                                  </div>
                                  <p className="text-[10px] text-zinc-400 truncate mt-0.5">{att.summary}</p>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      ) : (
                        <p className="text-[10px] text-zinc-500">背包中暂无文件，可点击右上角「导入本地 .txt」或下方快速新建发送。</p>
                      );
                    })()}

                    <div className="pt-2 border-t border-zinc-900 space-y-1.5">
                      <p className="text-[10px] text-zinc-500 font-semibold">快速新建 .txt 证据/备忘并发送：</p>
                      <div className="flex gap-1.5">
                        <input
                          type="text"
                          value={quickTxtTitle}
                          onChange={(e) => setQuickTxtTitle(e.target.value)}
                          placeholder="文件名（如：通话记录证据）"
                          className="flex-1 bg-zinc-900 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-sky-600"
                        />
                        <label className="flex items-center gap-1 px-2 text-[10px] text-zinc-400 select-none cursor-pointer">
                          <input
                            type="checkbox"
                            checked={quickTxtIsEvidence}
                            onChange={(e) => setQuickTxtIsEvidence(e.target.checked)}
                            className="accent-sky-500"
                          />
                          证据
                        </label>
                      </div>
                      <div className="flex gap-1.5">
                        <input
                          type="text"
                          value={quickTxtSummary}
                          onChange={(e) => setQuickTxtSummary(e.target.value)}
                          placeholder="简明描述/要点内容（不必太长）"
                          className="flex-1 bg-zinc-900 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-sky-600"
                        />
                        <button
                          type="button"
                          disabled={isInteracting || !quickTxtTitle.trim()}
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            const cleanFile = sanitizeTxtFileName(quickTxtTitle.trim());
                            const title = stripTxtExtension(cleanFile);
                            const summary = quickTxtSummary.trim() || `关于「${title}」的简明记录。`;
                            const att: ChatTxtAttachment = {
                              type: 'txt',
                              fileName: cleanFile,
                              title,
                              summary,
                              content: buildConciseTxtContent({ title, description: summary, source: '主角整理', isEvidence: quickTxtIsEvidence }),
                              itemName: cleanFile,
                              isEvidence: quickTxtIsEvidence,
                              source: '主角整理',
                            };
                            setQuickTxtTitle('');
                            setQuickTxtSummary('');
                            submitMessageTurn({ txtFile: att });
                          }}
                          className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:bg-zinc-800 disabled:text-zinc-600 text-white text-[11px] font-bold shrink-0"
                        >
                          生成并发送
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {/* Direct Money Transfer Drawer */}
                {showChatTransferDrawer && (
                  <div className="border-t border-zinc-900 bg-zinc-950/95 px-3.5 py-3 shrink-0 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold text-amber-300 flex items-center gap-1.5">
                        <Wallet className="w-3.5 h-3.5" />
                        向 {interactionTarget.char.Name} 直接转账（当前余额 ¥{Number(gameState.Money ?? gameState.Protagonist?.Money ?? 0).toLocaleString()}）
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowChatTransferDrawer(false)}
                        className="text-[10px] text-zinc-500 hover:text-zinc-300"
                      >
                        收起
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {[50, 200, 500, 1000, 5000].map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setChatTransferAmount(String(preset))}
                          className="px-2.5 py-1 rounded-lg bg-zinc-900 hover:bg-amber-950/50 border border-zinc-800 hover:border-amber-700/60 text-[11px] font-mono text-amber-300"
                        >
                          ¥{preset}
                        </button>
                      ))}
                    </div>
                    <div className="flex gap-2">
                      <input
                        type="number"
                        min={1}
                        step={1}
                        value={chatTransferAmount}
                        onChange={(e) => setChatTransferAmount(e.target.value)}
                        placeholder="转账金额 (¥)"
                        className="w-32 bg-zinc-900 border border-zinc-800 rounded-xl px-3 py-2 text-xs font-mono text-amber-200 placeholder:text-zinc-600 focus:outline-none focus:border-amber-500"
                      />
                      <input
                        type="text"
                        value={chatTransferNote}
                        onChange={(e) => setChatTransferNote(e.target.value)}
                        placeholder="转账备注（可选，如：买奶茶/报销）"
                        className="flex-1 bg-zinc-900 border border-zinc-800 rounded-xl px-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-amber-500"
                      />
                      <button
                        type="button"
                        disabled={isInteracting || !chatTransferAmount || Number(chatTransferAmount) < 1}
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          submitMessageTurn({
                            transfer: {
                              amount: Math.round(Number(chatTransferAmount)),
                              note: chatTransferNote.trim(),
                            },
                          });
                        }}
                        className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:bg-zinc-800 disabled:text-zinc-600 text-black text-xs font-black shrink-0"
                      >
                        确认转账
                      </button>
                    </div>
                    <p className="text-[10px] text-zinc-500">
                      提示：对方也可在对话中主动向你转账或退回你的转账，收支会实时同步到你的账户余额。
                    </p>
                  </div>
                )}

                {/* 10 Built-in Stickers Drawer */}
                {showStickerPicker && (
                  <div className="border-t border-zinc-900 bg-zinc-950/95 px-3 py-2.5 shrink-0">
                    <div className="flex items-center justify-between mb-2 px-1">
                      <span className="text-[10px] font-bold text-zinc-400 tracking-wide">
                        表情包（点击直接发送，若有文字则一并附带）
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowStickerPicker(false)}
                        className="text-[10px] text-zinc-500 hover:text-zinc-300"
                      >
                        收起
                      </button>
                    </div>
                    <div className="grid grid-cols-5 gap-1.5">
                      {CHAT_STICKERS.map((st) => (
                        <button
                          key={st.id}
                          type="button"
                          disabled={isInteracting}
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            submitMessageTurn(st.id);
                          }}
                          title={`${st.label}：${st.meaning}`}
                          className={cn(
                            "flex flex-col items-center justify-center py-1.5 px-1 rounded-xl border transition-all hover:scale-[1.03] active:scale-95 disabled:opacity-40",
                            st.accent
                          )}
                        >
                          <span className="text-lg leading-none">{st.emoji}</span>
                          <span className="text-[10px] font-bold mt-1 truncate max-w-full">{st.label}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Chat Composer */}
                <div className="p-3 border-t border-zinc-900 bg-zinc-950 flex items-end gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setShowChatTxtDrawer(false);
                      setShowChatTransferDrawer(false);
                      setShowStickerPicker(v => !v);
                    }}
                    title="表情包"
                    className={cn(
                      "p-2.5 rounded-xl border transition-all shrink-0",
                      showStickerPicker
                        ? "bg-purple-950/60 border-purple-700/50 text-purple-300"
                        : "bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-white"
                    )}
                  >
                    <Smile className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setShowStickerPicker(false);
                      setShowChatTransferDrawer(false);
                      setShowChatTxtDrawer(v => !v);
                    }}
                    title="发送或导入 TXT 证据/资料文件"
                    className={cn(
                      "p-2.5 rounded-xl border transition-all shrink-0",
                      showChatTxtDrawer
                        ? "bg-sky-950/70 border-sky-700/60 text-sky-300"
                        : "bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-sky-300"
                    )}
                  >
                    <FileText className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setShowStickerPicker(false);
                      setShowChatTxtDrawer(false);
                      setShowChatTransferDrawer(v => !v);
                    }}
                    title="直接向对方转账"
                    className={cn(
                      "p-2.5 rounded-xl border transition-all shrink-0",
                      showChatTransferDrawer
                        ? "bg-amber-950/70 border-amber-700/60 text-amber-300"
                        : "bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-amber-300"
                    )}
                  >
                    <Wallet className="w-4 h-4" />
                  </button>
                  <textarea
                    autoFocus
                    rows={1}
                    value={interactionInput}
                    onChange={(e) => setInteractionInput(e.target.value)}
                    placeholder={`给 ${interactionTarget.char.Name} 发消息...（Enter 发送）`}
                    className="flex-1 bg-zinc-900/70 border border-zinc-800 rounded-xl px-3.5 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-zinc-600 resize-none max-h-24"
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        submitMessageTurn();
                      }
                    }}
                  />
                  <button
                    type="button"
                    disabled={isInteracting || (!interactionInput.trim() && !selectedStickerId)}
                    onClick={(e) => { e.preventDefault(); e.stopPropagation(); submitMessageTurn(); }}
                    className="px-4 py-2.5 bg-white hover:bg-zinc-200 disabled:bg-zinc-800 disabled:text-zinc-600 text-black rounded-xl text-xs font-black transition-all shrink-0 flex items-center gap-1.5"
                  >
                    <Send className="w-3.5 h-3.5" />
                    发送
                  </button>
                </div>
              </motion.div>
            ) : interactionTarget.type === 'call' ? (
              <motion.div
                initial={{ scale: 0.94, y: 16 }}
                animate={{ scale: 1, y: 0 }}
                exit={{ scale: 0.94, y: 16 }}
                className="bg-zinc-950 border border-blue-900/40 rounded-3xl w-full max-w-lg h-[78vh] max-h-[680px] flex flex-col overflow-hidden shadow-2xl"
                onClick={(e) => { e.preventDefault(); e.stopPropagation(); }}
              >
                {/* Live Voice Call Header */}
                <div className="px-6 py-4 border-b border-zinc-900 flex items-center justify-between shrink-0 bg-gradient-to-r from-zinc-950 via-blue-950/20 to-zinc-950">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="p-2.5 bg-blue-950/60 border border-blue-700/50 rounded-2xl relative shrink-0">
                      <PhoneCall className="w-4 h-4 text-blue-400 animate-pulse" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <h3 className="text-sm font-black text-white truncate">{interactionTarget.char.Name}</h3>
                        <span className="text-[10px] text-blue-300 font-semibold">实时通话中</span>
                      </div>
                      <p className="text-[10px] text-zinc-400 font-mono tabular-nums truncate">
                        {interactionTarget.char.Relationship || interactionTarget.char.Identity || '通话对象'} · 当前 {formatDisplayClock(gameState)} · 已通话 {interactionTarget.totalMinutes} 分钟
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={isInteracting}
                    onClick={(e) => { e.preventDefault(); e.stopPropagation(); closeInteractionModal(); }}
                    className="px-3.5 py-2 bg-rose-600 hover:bg-rose-500 disabled:opacity-40 text-white rounded-full text-xs font-black transition-all flex items-center gap-1.5 shadow-lg shrink-0"
                  >
                    <PhoneOff className="w-3.5 h-3.5" />
                    挂断通话
                  </button>
                </div>

                {/* Turn-by-Turn Spoken Call Transcript */}
                <div
                  ref={interactionScrollRef}
                  className="flex-1 overflow-y-auto p-5 space-y-3 bg-[#07080c] custom-scrollbar"
                >
                  {activeCallTurns.length === 0 ? (
                    <div className="h-full flex flex-col items-center justify-center text-center space-y-3 py-10">
                      <div className="w-12 h-12 rounded-full bg-blue-950/40 border border-blue-800/40 flex items-center justify-center">
                        <PhoneCall className="w-5 h-5 text-blue-400" />
                      </div>
                      <div className="space-y-1 max-w-xs">
                        <p className="text-sm font-bold text-zinc-200">已接通 {interactionTarget.char.Name} 的电话</p>
                        <p className="text-xs text-zinc-500">
                          你们可以你一句我一句持续对话，直到你点击右上角「挂断通话」。
                        </p>
                      </div>
                    </div>
                  ) : (
                    activeCallTurns.map((turn) => {
                      if (turn.isSystemNotice) {
                        return (
                          <div key={turn.id} className="flex justify-center py-1">
                            <div className="px-3.5 py-2 rounded-lg bg-zinc-900/90 border border-amber-500/30 text-xs text-amber-200/90 text-center max-w-[92%]">
                              {turn.text}
                            </div>
                          </div>
                        );
                      }
                      const isPlayer = turn.sender === 'player';
                      return (
                        <div
                          key={turn.id}
                          className={cn(
                            "rounded-2xl px-4 py-3 border text-sm space-y-1",
                            isPlayer
                              ? "bg-zinc-900/60 border-zinc-800 text-zinc-200 ml-8"
                              : "bg-blue-950/25 border-blue-900/40 text-blue-50 mr-8"
                          )}
                        >
                          <div className="flex items-center justify-between text-[10px]">
                            <span className={cn("font-black", isPlayer ? "text-emerald-400" : "text-blue-400")}>
                              {turn.senderName}
                            </span>
                            {turn.timeLabel && <span className="font-mono text-zinc-500 tabular-nums">{turn.timeLabel}</span>}
                          </div>
                          <p className="leading-relaxed whitespace-pre-wrap">{turn.text}</p>
                        </div>
                      );
                    })
                  )}
                  {isInteracting && (
                    <div className="flex items-center gap-2 text-xs text-blue-300/80 italic px-2 py-1 animate-pulse">
                      <span>听筒那头，{interactionTarget.char.Name} 正在回应...</span>
                    </div>
                  )}
                </div>

                {/* Call Voice Input Bar */}
                <div className="p-4 border-t border-zinc-900 bg-zinc-950 space-y-2.5 shrink-0">
                  <div className="flex items-center gap-2">
                    <input
                      autoFocus
                      type="text"
                      value={interactionInput}
                      onChange={(e) => setInteractionInput(e.target.value)}
                      placeholder={activeCallTurns.length === 0 ? `接通后你想说的第一句话...（留空则说“喂，在忙吗？”）` : `接话回应 ${interactionTarget.char.Name}...（Enter 发送）`}
                      className="flex-1 bg-zinc-900/70 border border-zinc-800 rounded-xl px-3.5 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-blue-600"
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          submitCallTurn(false);
                        }
                      }}
                    />
                    <button
                      type="button"
                      disabled={isInteracting}
                      onClick={(e) => { e.preventDefault(); e.stopPropagation(); submitCallTurn(false); }}
                      className="px-4 py-2.5 bg-white hover:bg-zinc-200 disabled:bg-zinc-800 disabled:text-zinc-600 text-black rounded-xl text-xs font-black transition-all shrink-0 flex items-center gap-1.5"
                    >
                      <Send className="w-3.5 h-3.5" />
                      说话
                    </button>
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-zinc-500 px-1">
                    <button
                      type="button"
                      disabled={isInteracting}
                      onClick={(e) => { e.preventDefault(); e.stopPropagation(); submitCallTurn(true); }}
                      className="text-blue-400 hover:text-blue-300 disabled:opacity-40 font-semibold transition-colors"
                    >
                      简短“嗯”一声让对方继续说 →
                    </button>
                    <span>挂断后整通通话将记入剧情历史</span>
                  </div>
                </div>
              </motion.div>
            ) : (
              <motion.div 
                initial={{ scale: 0.9, y: 20 }}
                animate={{ scale: 1, y: 0 }}
                exit={{ scale: 0.9, y: 20 }}
                className="bg-zinc-950 border border-zinc-800 rounded-3xl w-full max-w-md overflow-hidden shadow-2xl"
                onClick={(e) => { e.preventDefault(); e.stopPropagation(); }}
              >
                <div className="p-6 border-b border-zinc-900 flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="p-2 bg-zinc-900 rounded-xl">
                      <Activity className="w-4 h-4 text-emerald-500" />
                    </div>
                    <div>
                      <h3 className="text-sm font-black uppercase tracking-widest text-white">当面交流</h3>
                      <p className="text-[10px] text-zinc-500 uppercase tracking-widest">与 {interactionTarget.char.Name} 互动</p>
                    </div>
                  </div>
                  <button 
                    type="button"
                    onClick={(e) => { e.preventDefault(); e.stopPropagation(); setInteractionTarget(null); }}
                    className="p-2 hover:bg-zinc-900 rounded-full text-zinc-500 hover:text-white transition-all"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                
                <div className="p-6 space-y-4 max-h-[70vh] overflow-y-auto custom-scrollbar">
                  <textarea
                    autoFocus
                    value={interactionInput}
                    onChange={(e) => setInteractionInput(e.target.value)}
                    placeholder="你想对她说些什么？"
                    className="w-full h-32 bg-zinc-900/50 border border-zinc-800 rounded-2xl p-4 text-sm text-zinc-200 placeholder:text-zinc-700 focus:outline-none focus:border-zinc-600 transition-all resize-none"
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                        e.preventDefault();
                        submitInteraction();
                      }
                    }}
                  />
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] text-zinc-600 uppercase font-bold tracking-widest">
                      {interactionInput.length} / 100 字
                    </span>
                    <button
                      type="button"
                      onClick={(e) => { e.preventDefault(); e.stopPropagation(); submitInteraction(); }}
                      disabled={isLoading}
                      className="px-8 py-3 bg-white hover:bg-zinc-200 disabled:bg-zinc-800 disabled:text-zinc-600 text-black rounded-full text-xs font-black uppercase tracking-widest transition-all shadow-lg"
                    >
                      {isLoading ? '正在响应...' : '确认发送'}
                    </button>
                  </div>
                </div>
              </motion.div>
            )}
          </motion.div>
        )}
        {showGallery && gameState && (
          <GalleryModal 
            items={gameState.GalleryItems || []} 
            onClose={() => setShowGallery(false)} 
            quality={imageQuality}
            onQualityChange={setImageQuality}
          />
        )}
        {showChronicles && gameState && (
          <ChroniclesModal 
            chronicles={gameState.Chronicles || []} 
            onClose={() => setShowChronicles(false)}
            onSelect={(text) => {
              setCustomInput(text);
              setShowChronicles(false);
              soundManager.playClick();
            }}
          />
        )}
        <AnimatePresence>
          {showSkillsModal && (
            <SkillsModal 
              character={showSkillsModal} 
              onClose={() => setShowSkillsModal(null)} 
            />
          )}
        </AnimatePresence>
        <ApiSettingsModal 
          isOpen={showApiSettings}
          onClose={() => setShowApiSettings(false)}
          config={apiConfig}
          onChange={handleApiConfigChange}
        />
        {showDateSelection && gameState && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/90 backdrop-blur-md"
            onClick={(e) => { e.preventDefault(); e.stopPropagation(); setShowDateSelection(false); }}
          >
            <motion.div 
              initial={{ scale: 0.9, y: 20 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.9, y: 20 }}
              className="bg-zinc-950 border border-zinc-800 rounded-3xl w-full max-w-md overflow-hidden shadow-2xl"
              onClick={(e) => { e.preventDefault(); e.stopPropagation(); }}
            >
              <div className="p-6 border-b border-zinc-900 flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-black uppercase tracking-widest text-white">选择约会对象</h3>
                  <p className="text-[10px] text-zinc-500 uppercase tracking-widest">Select a character to date</p>
                </div>
                <button 
                  type="button"
                  onClick={(e) => { e.preventDefault(); e.stopPropagation(); setShowDateSelection(false); }}
                  className="p-2 hover:bg-zinc-900 rounded-full text-zinc-500 hover:text-white transition-all"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-6 space-y-3 max-h-[60vh] overflow-y-auto custom-scrollbar">
                {gameState.Characters.map((char, ci) => {
                  const charDead = isCharDead(char);
                  return (
                    <button
                      key={`date-char-select-${char.Name}-${ci}`}
                      type="button"
                      disabled={charDead}
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        if (!charDead) handleDailyActivity('约会', char.Name);
                      }}
                      className={cn(
                        "w-full p-4 border rounded-2xl transition-all flex items-center justify-between group",
                        charDead
                          ? "border-rose-950/60 bg-zinc-950/40 opacity-50 cursor-not-allowed"
                          : "border-zinc-900 bg-zinc-900/50 hover:bg-zinc-900 hover:border-zinc-700"
                      )}
                    >
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-full bg-zinc-800 flex items-center justify-center text-[10px] font-black text-zinc-500 group-hover:text-white transition-colors">
                          {char.Name[0]}
                        </div>
                        <div className="text-left">
                          <span className={cn("text-sm font-bold transition-colors", charDead ? "text-zinc-500 line-through" : "text-zinc-300 group-hover:text-white")}>{char.Name}</span>
                          {charDead && (
                            <p className="text-[10px] text-rose-400">已故 · 无法约会</p>
                          )}
                        </div>
                      </div>
                      {!charDead && <ChevronRight className="w-4 h-4 text-zinc-700 group-hover:text-white transition-all" />}
                    </button>
                  );
                })}
              </div>
              <div className="p-6 border-t border-zinc-900">
                <button
                  onClick={() => setShowDateSelection(false)}
                  className="w-full py-3 bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-white rounded-xl text-[10px] font-black uppercase tracking-widest transition-all flex items-center justify-center gap-2"
                >
                  <X className="w-3 h-3" />
                  取消并返回 (Cancel)
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}

        {showWorkModal && gameState && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/90 backdrop-blur-md"
            onClick={(e) => { e.preventDefault(); e.stopPropagation(); setShowWorkModal(false); setWorkContent(''); }}
          >
            <motion.div 
              initial={{ scale: 0.9, y: 20 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.9, y: 20 }}
              className="bg-zinc-950 border border-zinc-800 rounded-3xl w-full max-w-md overflow-hidden shadow-2xl"
              onClick={(e) => { e.preventDefault(); e.stopPropagation(); }}
            >
              <div className="p-6 border-b border-zinc-900 flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-black uppercase tracking-widest text-white">工作内容</h3>
                  <p className="text-[10px] text-zinc-500 uppercase tracking-widest">Work Details</p>
                </div>
                <button 
                  onClick={() => { setShowWorkModal(false); setWorkContent(''); }}
                  className="p-2 hover:bg-zinc-900 rounded-full text-zinc-500 hover:text-white transition-all"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-6 space-y-4">
                <div className="space-y-2">
                  <label className="text-[10px] font-black uppercase tracking-widest text-zinc-500">你想做什么工作？ (Optional)</label>
                  <textarea 
                    value={workContent}
                    onChange={(e) => setWorkContent(e.target.value)}
                    placeholder="例如：去工地搬砖、在咖啡厅当服务生、去公司加班..."
                    className="w-full px-4 py-3 bg-zinc-900 border border-zinc-800 rounded-xl text-sm text-white placeholder:text-zinc-700 focus:outline-none focus:border-zinc-600 transition-all min-h-[100px] resize-none"
                  />
                  <p className="text-[10px] text-zinc-600 italic">提示：留空则由系统根据主角属性自动决定。</p>
                </div>
                
                <div className="pt-4">
                  <button
                    onClick={() => handleDailyActivity('工作', undefined, undefined, { content: workContent })}
                    className="w-full py-4 bg-white text-black hover:bg-zinc-200 rounded-2xl text-[10px] font-black uppercase tracking-widest transition-all flex items-center justify-center gap-2"
                  >
                    <Briefcase className="w-4 h-4" />
                    开始工作 (Start Working)
                  </button>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}

        {showShoppingModal && gameState && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/90 backdrop-blur-md"
            onClick={(e) => { e.preventDefault(); e.stopPropagation(); setShowShoppingModal(false); setShoppingItem(''); }}
          >
            <motion.div 
              initial={{ scale: 0.9, y: 20 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.9, y: 20 }}
              className="bg-zinc-950 border border-zinc-800 rounded-3xl w-full max-w-md overflow-hidden shadow-2xl"
              onClick={(e) => { e.preventDefault(); e.stopPropagation(); }}
            >
              <div className="p-6 border-b border-zinc-900 flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-black uppercase tracking-widest text-white">购物中心</h3>
                  <p className="text-[10px] text-zinc-500 uppercase tracking-widest">Shopping Center</p>
                </div>
                <button 
                  onClick={() => { setShowShoppingModal(false); setShoppingItem(''); }}
                  className="p-2 hover:bg-zinc-900 rounded-full text-zinc-500 hover:text-white transition-all"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-6 space-y-4">
                <div className="flex items-center gap-2 p-3 bg-emerald-500/10 border border-emerald-500/20 rounded-2xl">
                  <div className="p-2 bg-emerald-500 rounded-lg">
                    <Smartphone className="w-4 h-4 text-black" />
                  </div>
                  <div className="flex-1">
                    <p className="text-[10px] font-black uppercase tracking-widest text-emerald-500">推荐商品 (Featured)</p>
                    <p className="text-xs text-white font-bold">最新款智能手机 (Smartphone)</p>
                  </div>
                  <button 
                    onClick={() => {
                      setShoppingItem('智能手机');
                      setShoppingMethod('去专卖店');
                    }}
                    className="px-3 py-1.5 bg-emerald-500 text-black text-[10px] font-black uppercase rounded-lg hover:bg-emerald-400 transition-all"
                  >
                    快速选择
                  </button>
                </div>

                <div className="space-y-2">
                  <label className="text-[10px] font-black uppercase tracking-widest text-zinc-500">购买物品 (Item)</label>
                  <input 
                    type="text"
                    value={shoppingItem}
                    onChange={(e) => setShoppingItem(e.target.value)}
                    placeholder="例如：新鲜蔬菜、名牌手表..."
                    className="w-full px-4 py-3 bg-zinc-900 border border-zinc-800 rounded-xl text-sm text-white placeholder:text-zinc-700 focus:outline-none focus:border-zinc-600 transition-all"
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-[10px] font-black uppercase tracking-widest text-zinc-500">购买方式 (Method)</label>
                  <div className="grid grid-cols-2 gap-2">
                    {['网购', '去商场', '去专卖店', '去菜市场'].map((method) => (
                      <button
                        key={method}
                        onClick={() => setShoppingMethod(method)}
                        className={cn(
                          "px-4 py-3 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all border",
                          shoppingMethod === method 
                            ? "bg-white text-black border-white" 
                            : "bg-zinc-900 text-zinc-500 border-zinc-800 hover:border-zinc-700"
                        )}
                      >
                        {method}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="pt-4">
                  <button
                    onClick={() => handleDailyActivity('购物', undefined, { item: shoppingItem, method: shoppingMethod })}
                    disabled={!shoppingItem.trim()}
                    className="w-full py-4 bg-white text-black hover:bg-zinc-200 rounded-2xl text-[10px] font-black uppercase tracking-widest transition-all flex items-center justify-center gap-2 disabled:opacity-50"
                  >
                    <ShoppingBag className="w-4 h-4" />
                    确认购买 (Confirm Purchase)
                  </button>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
        {showProtagonistProfile && gameState && (
          <ProtagonistProfileModal 
            gameState={gameState} 
            onClose={() => setShowProtagonistProfile(false)}
            onDiscard={discardItem}
            onImportTxt={handleImportTxtToInventory}
            onOpenTxtDoc={openTxtDocFromItem}
          />
        )}
        {viewingTxtDoc && (
          <motion.div
            key="txt-viewer-modal"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={(e) => { e.preventDefault(); e.stopPropagation(); setViewingTxtDoc(null); }}
            className="fixed inset-0 z-[90] flex items-center justify-center p-4 bg-black/85 backdrop-blur-md"
          >
            <motion.div
              initial={{ scale: 0.94, y: 12 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.94, y: 12 }}
              onClick={(e) => { e.preventDefault(); e.stopPropagation(); }}
              className="bg-zinc-950 border border-sky-800/60 rounded-3xl max-w-lg w-full max-h-[82vh] flex flex-col overflow-hidden shadow-2xl"
            >
              <div className="px-6 py-4 border-b border-zinc-900 flex items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="p-2 rounded-xl bg-sky-950/70 border border-sky-700/50 shrink-0">
                    <FileText className="w-4 h-4 text-sky-400" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h3 className="text-sm font-black text-white truncate">{viewingTxtDoc.fileName}</h3>
                      {viewingTxtDoc.isEvidence && (
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-950/80 border border-amber-700/50 text-amber-300 shrink-0">
                          证据
                        </span>
                      )}
                    </div>
                    {viewingTxtDoc.source && (
                      <p className="text-[10px] text-zinc-500 truncate">来源：{viewingTxtDoc.source}</p>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setViewingTxtDoc(null)}
                  className="p-1.5 rounded-lg text-zinc-500 hover:text-white hover:bg-zinc-900"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-6 overflow-y-auto flex-1 custom-scrollbar">
                <pre className="whitespace-pre-wrap break-words font-mono text-xs leading-relaxed text-zinc-200 bg-zinc-900/60 border border-zinc-800/80 rounded-2xl p-4">
                  {viewingTxtDoc.content}
                </pre>
              </div>
              <div className="px-6 py-4 border-t border-zinc-900 flex items-center justify-end gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    soundManager.playClick();
                    downloadTxtFile(viewingTxtDoc.fileName, viewingTxtDoc.content);
                  }}
                  className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold flex items-center gap-1.5 transition-all"
                >
                  <Download className="w-3.5 h-3.5" />
                  导出 .txt 文件
                </button>
                <button
                  type="button"
                  onClick={() => setViewingTxtDoc(null)}
                  className="px-4 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-200 text-xs font-bold transition-all"
                >
                  关闭
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
        {showPlotOutlineModal && !isEventEngine && gameState?.Plot_Outline && (
          <motion.div
            key="plot-outline-modal"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 md:p-10 bg-black/95 backdrop-blur-xl"
            onClick={() => setShowPlotOutlineModal(false)}
          >
            <motion.div
              initial={{ scale: 0.96, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.96, opacity: 0 }}
              className="w-full max-w-4xl max-h-[85vh] bg-zinc-950 border border-zinc-800 rounded-3xl flex flex-col overflow-hidden shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-6 py-5 border-b border-zinc-900 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <BookOpen className="w-5 h-5 text-emerald-500" />
                  <div>
                    <h3 className="text-sm font-black uppercase tracking-widest text-white">主控剧情大纲 (Plot Outline)</h3>
                    <p className="text-[10px] text-zinc-500 mt-0.5">
                      当前字数：{gameState.Plot_Outline.replace(/[\s#*`>~_\[\]()]/g, '').length.toLocaleString()} 字 ｜ 含人物关系与剧情走向
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowPlotOutlineModal(false)}
                  className="p-2 rounded-full text-zinc-500 hover:text-white hover:bg-zinc-900 transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto p-6 md:p-8 custom-scrollbar prose prose-invert prose-sm max-w-none leading-relaxed text-zinc-300 whitespace-pre-wrap">
                <Markdown>{gameState.Plot_Outline}</Markdown>
              </div>
            </motion.div>
          </motion.div>
        )}

        {showWorldLoreModal && isEventEngine && gameState?.World_Lore && (
          <motion.div
            key="world-lore-modal"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 md:p-10 bg-black/95 backdrop-blur-xl"
            onClick={() => setShowWorldLoreModal(false)}
          >
            <motion.div
              initial={{ scale: 0.96, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.96, opacity: 0 }}
              className="w-full max-w-4xl max-h-[85vh] bg-zinc-950 border border-zinc-800 rounded-3xl flex flex-col overflow-hidden shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-6 py-5 border-b border-zinc-900 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <Globe className="w-5 h-5 text-amber-400" />
                  <div>
                    <h3 className="text-sm font-black uppercase tracking-widest text-white">世界观与势力档案 (World Lore)</h3>
                    <p className="text-[10px] text-zinc-500 mt-0.5">
                      当前世界基础设定与阵营法则 · 无剧透
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowWorldLoreModal(false)}
                  className="p-2 rounded-full text-zinc-500 hover:text-white hover:bg-zinc-900 transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto p-6 md:p-8 custom-scrollbar prose prose-invert prose-sm max-w-none leading-relaxed text-zinc-300 whitespace-pre-wrap">
                <Markdown>{gameState.World_Lore}</Markdown>
              </div>
            </motion.div>
          </motion.div>
        )}

        {showEventIntelModal && isEventEngine && !gameState?.Event_Immersive && gameState && (() => {
          const allActive = (gameState.World_Events || []).filter(
            e => !(e.hiddenUntilReady && e.status === 'latent')
          );
          const inProgressList = allActive.filter(e => e.status === 'in_progress');
          const foreshadowedList = allActive.filter(e => e.status === 'foreshadowed' || e.status === 'triggered');
          const latentList = allActive.filter(e => e.status === 'latent');
          const completedList = [...(gameState.Completed_Events || [])].reverse();
          const abolishedList = [...(gameState.Abolished_Events || [])].reverse();
          const currentList =
            eventIntelTab === 'in_progress' ? inProgressList :
            eventIntelTab === 'foreshadowed' ? foreshadowedList :
            eventIntelTab === 'latent' ? latentList :
            eventIntelTab === 'completed' ? completedList : abolishedList;
          const allEventTitleById = new Map<string, string>();
          for (const ev of [...allActive, ...completedList, ...abolishedList]) {
            if (ev?.id) allEventTitleById.set(ev.id, ev.title || ev.id);
          }

          return (
            <motion.div
              key="event-intel-modal"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-50 flex items-center justify-center p-4 md:p-10 bg-black/95 backdrop-blur-xl"
              onClick={() => setShowEventIntelModal(false)}
            >
              <motion.div
                initial={{ scale: 0.96, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.96, opacity: 0 }}
                className="w-full max-w-5xl max-h-[88vh] bg-zinc-950 border border-zinc-800 rounded-3xl flex flex-col overflow-hidden shadow-2xl"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="px-6 py-5 border-b border-zinc-900 flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <Network className="w-5 h-5 text-emerald-400 shrink-0" />
                    <div>
                      <h3 className="text-sm font-black uppercase tracking-widest text-white">世界事件因果网络与情报库</h3>
                      <p className="text-[10px] text-zinc-500 mt-0.5">
                        情报辅助模式（已锁定）· 精准 HH:MM 日程、进行中事件、智能演化意图、互斥分支与历史记录
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowEventIntelModal(false)}
                    className="p-2 rounded-full text-zinc-500 hover:text-white hover:bg-zinc-900 transition-colors shrink-0"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <div className="px-6 border-b border-zinc-900 flex items-center gap-6 overflow-x-auto">
                  {[
                    { key: 'in_progress' as const, label: `进行中 (${inProgressList.length})` },
                    { key: 'foreshadowed' as const, label: `暗流前兆 (${foreshadowedList.length})` },
                    { key: 'latent' as const, label: `潜伏因果 (${latentList.length})` },
                    { key: 'completed' as const, label: `已完成历史 (${completedList.length})` },
                    { key: 'abolished' as const, label: `已废除淘汰 (${abolishedList.length})` },
                  ].map((tab) => (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => setEventIntelTab(tab.key)}
                      className={cn(
                        "py-3.5 text-xs font-bold border-b-2 transition-colors whitespace-nowrap shrink-0",
                        eventIntelTab === tab.key
                          ? "border-emerald-400 text-white"
                          : "border-transparent text-zinc-500 hover:text-zinc-300"
                      )}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                <div className="flex-1 overflow-y-auto p-6 space-y-4 custom-scrollbar">
                  {currentList.length === 0 ? (
                    <div className="py-16 text-center text-sm text-zinc-600">
                      该分类下暂无事件记录。
                    </div>
                  ) : (
                    currentList.map((ev, idx) => {
                      const cond = ev.conditions || {};
                      type CondRow = { text: string; state: 'met' | 'unmet' | 'info' };
                      const condRows: CondRow[] = [];
                      const curDay = Math.max(1, Number(gameState.Day) || 1);
                      const curLoc = String(gameState.Location || '');
                      const curChars = gameState.Characters || [];
                      const curCompletedIds = new Set((gameState.Completed_Events || []).map((e) => e.id));
                      const curFlags = gameState.Plot_Flags || {};
                      const curMoneyNum = (() => {
                        const raw = String(gameState.Money ?? gameState.Protagonist?.Money ?? '0').replace(/,/g, '');
                        const m = raw.match(/-?\d+(?:\.\d+)?/);
                        return m ? parseFloat(m[0]) : 0;
                      })();
                      const curPower = Number(gameState.Protagonist?.PowerSystem?.CombatPower ?? 100);
                      const curCharm = Number(gameState.Protagonist?.Charm ?? gameState.Player_Stats?.Charm ?? 50);
                      const curIntel = Number(gameState.Protagonist?.Intelligence ?? gameState.Player_Stats?.Intelligence ?? 50);
                      const curStamina = Number(gameState.Protagonist?.Stamina ?? gameState.Player_Stats?.Stamina ?? 90);
                      const curStatus = Number(gameState.Protagonist?.StatusScore ?? gameState.Player_Stats?.Status ?? 85);
                      const curIntelStatus = Math.round(curIntel * (curStatus / 100) * 10) / 10;
                      const allInvItems = [
                        ...(gameState.Inventory || []),
                        ...(gameState.Protagonist?.Inventory || []),
                      ];
                      const curInvNorms = allInvItems.map((it) =>
                        stripTxtExtension(typeof it === 'string' ? it : String(it?.Name || '')).toLowerCase()
                      ).filter(Boolean);
                      const hasReqItem = (req: string) => {
                        const rn = stripTxtExtension(req).toLowerCase();
                        return curInvNorms.some((inv) => inv === rn || inv.includes(rn) || rn.includes(inv));
                      };
                      const findChar = (name: string) =>
                        curChars.find((c) => c.Name === name || c.Name.includes(name) || name.includes(c.Name));
                      const isCharPresent = (name: string) => {
                        const c = findChar(name);
                        return Boolean(c && c.Status === 'Active' && !c.IsDead);
                      };

                      const startClockStr = cond.startHour !== undefined
                        ? `${String(cond.startHour).padStart(2, '0')}:${String(cond.startMinute ?? 0).padStart(2, '0')}`
                        : undefined;
                      const dueClockStr = cond.dueHour !== undefined
                        ? `${String(cond.dueHour).padStart(2, '0')}:${String(cond.dueMinute ?? 0).padStart(2, '0')}`
                        : undefined;

                      const dayWindowMet =
                        (cond.minDay === undefined || curDay >= cond.minDay) &&
                        (cond.maxDay === undefined || curDay <= cond.maxDay);

                      if (ev.timeWindowText) {
                        condRows.push({
                          text: `精确时间：${ev.timeWindowText}${cond.minDay !== undefined || cond.maxDay !== undefined ? `（当前第 ${curDay} 天）` : ''}`,
                          state: cond.minDay !== undefined || cond.maxDay !== undefined ? (dayWindowMet ? 'met' : 'unmet') : 'info',
                        });
                      } else if (cond.minDay !== undefined || cond.maxDay !== undefined || startClockStr || dueClockStr) {
                        const rangePart = startClockStr && dueClockStr
                          ? ` ${startClockStr}~${dueClockStr}`
                          : startClockStr
                            ? ` ${startClockStr}起`
                            : dueClockStr
                              ? ` ${dueClockStr}前`
                              : cond.dueTimePeriod ? ` ${cond.dueTimePeriod}截` : '';
                        condRows.push({
                          text: `时间窗口：第 ${cond.minDay ?? 1} 天 ~ ${cond.maxDay ?? '∞'} 天${cond.timePeriod ? ` (${cond.timePeriod})` : ''}${rangePart}（当前第 ${curDay} 天）`,
                          state: dayWindowMet ? 'met' : 'unmet',
                        });
                      } else if (cond.timePeriod) {
                        const curTimeLabel = String(gameState.Time || '');
                        const tpMet = curTimeLabel.includes(cond.timePeriod);
                        condRows.push({
                          text: `时段限制：${cond.timePeriod}（当前：${curTimeLabel || '未知'}）`,
                          state: tpMet ? 'met' : 'unmet',
                        });
                      }

                      if (ev.location || cond.requiredLocationKeywords?.length) {
                        const kws = cond.requiredLocationKeywords?.length
                          ? cond.requiredLocationKeywords
                          : ev.location
                            ? [ev.location]
                            : [];
                        const locMet = kws.some((k) => curLoc.includes(k) || k.includes(curLoc));
                        const locLabel = ev.location && cond.requiredLocationKeywords?.length
                          ? `${ev.location}（关键词：${cond.requiredLocationKeywords.join(' / ')}）`
                          : ev.location || (cond.requiredLocationKeywords || []).join(' / ');
                        condRows.push({
                          text: `发生地点：${locLabel}（当前位于：${curLoc || '未知'}）`,
                          state: locMet ? 'met' : 'unmet',
                        });
                      }

                      const implicitPresentTargets = (() => {
                        const set = new Set<string>(cond.requiredPresentCharacters || []);
                        if (ev.category === 'romance_confession' || ev.category === 'corruption_submit') {
                          if (ev.attachedCharacter) set.add(ev.attachedCharacter);
                          for (const a of cond.minAffection || []) set.add(a.name);
                          for (const a of cond.minCorruption || []) set.add(a.name);
                        }
                        return Array.from(set);
                      })();
                      if (implicitPresentTargets.length > 0) {
                        const presentMet = implicitPresentTargets.every((n) => isCharPresent(n));
                        const detail = implicitPresentTargets
                          .map((n) => `${n}(${isCharPresent(n) ? '在场' : '未在场'})`)
                          .join('、');
                        condRows.push({
                          text: `需同场角色：${detail}`,
                          state: presentMet ? 'met' : 'unmet',
                        });
                      }

                      if (ev.attendees?.length) {
                        condRows.push({ text: `出席/参与人物：${ev.attendees.join('、')}`, state: 'info' });
                      }
                      if (ev.handlerName) {
                        condRows.push({ text: `负责经办人：${ev.handlerName}`, state: 'info' });
                      }
                      if (cond.requiredCompletedEvents?.length) {
                        const reqMet = cond.requiredCompletedEvents.every((id) => curCompletedIds.has(id));
                        condRows.push({
                          text: `前置事件(全部完成)：${cond.requiredCompletedEvents.map((id) => `${allEventTitleById.get(id) || id}${curCompletedIds.has(id) ? '✓' : '✗'}`).join(' ＋ ')}`,
                          state: reqMet ? 'met' : 'unmet',
                        });
                      }
                      if (cond.anyCompletedEvents?.length) {
                        const anyMet = cond.anyCompletedEvents.some((id) => curCompletedIds.has(id));
                        condRows.push({
                          text: `前置事件(任一即可)：${cond.anyCompletedEvents.map((id) => `${allEventTitleById.get(id) || id}${curCompletedIds.has(id) ? '✓' : ''}`).join(' ／ ')}`,
                          state: anyMet ? 'met' : 'unmet',
                        });
                      }
                      if (cond.forbiddenEvents?.length) {
                        const forbOk = !cond.forbiddenEvents.some((id) => curCompletedIds.has(id));
                        condRows.push({
                          text: `冲突事件(不可先完成)：${cond.forbiddenEvents.map((id) => allEventTitleById.get(id) || id).join('、')}`,
                          state: forbOk ? 'met' : 'unmet',
                        });
                      }
                      if (ev.linkedEvents?.length) {
                        condRows.push({
                          text: `关联后续事件：${ev.linkedEvents.map((id) => allEventTitleById.get(id) || id).join('、')}`,
                          state: 'info',
                        });
                      }
                      if (cond.requiredFlags?.length) {
                        const flMet = cond.requiredFlags.every((f) => Boolean(curFlags[f]));
                        condRows.push({
                          text: `必备剧情标记：${cond.requiredFlags.map((f) => `${f}${curFlags[f] ? '✓' : '✗'}`).join('、')}`,
                          state: flMet ? 'met' : 'unmet',
                        });
                      }
                      if (cond.forbiddenFlags?.length) {
                        const fblOk = !cond.forbiddenFlags.some((f) => Boolean(curFlags[f]));
                        condRows.push({
                          text: `禁忌剧情标记：${cond.forbiddenFlags.join('、')}`,
                          state: fblOk ? 'met' : 'unmet',
                        });
                      }
                      if (cond.requiredAlive?.length) {
                        const aliveOk = cond.requiredAlive.every((n) => {
                          const c = findChar(n);
                          return !c || (!c.IsDead && c.Status !== 'Dead');
                        });
                        condRows.push({ text: `角色必须存活：${cond.requiredAlive.join('、')}`, state: aliveOk ? 'met' : 'unmet' });
                      }
                      if (cond.requiredDead?.length) {
                        const deadOk = cond.requiredDead.every((n) => {
                          const c = findChar(n);
                          return Boolean(c && (c.IsDead || c.Status === 'Dead'));
                        });
                        condRows.push({ text: `角色必须死亡：${cond.requiredDead.join('、')}`, state: deadOk ? 'met' : 'unmet' });
                      }
                      if (cond.minAffection?.length) {
                        const affMet = cond.minAffection.every((a) => (findChar(a.name)?.Affection ?? 0) >= a.value);
                        const detail = cond.minAffection
                          .map((a) => `${a.name} ≥ ${a.value}（当前 ${findChar(a.name)?.Affection ?? 0}）`)
                          .join('，');
                        condRows.push({ text: `好感度要求：${detail}`, state: affMet ? 'met' : 'unmet' });
                      }
                      if (cond.minCorruption?.length) {
                        const corMet = cond.minCorruption.every((c) => (findChar(c.name)?.Corruption ?? 0) >= c.value);
                        const detail = cond.minCorruption
                          .map((c) => `${c.name} ≥ ${c.value}（当前 ${findChar(c.name)?.Corruption ?? 0}）`)
                          .join('，');
                        condRows.push({ text: `调教度要求：${detail}`, state: corMet ? 'met' : 'unmet' });
                      }
                      if (cond.minCharactersAffectionCount) {
                        const { count, value } = cond.minCharactersAffectionCount;
                        const matched = curChars.filter((c) => !c.IsDead && c.Status !== 'Dead' && (c.Affection ?? 0) >= value).length;
                        condRows.push({
                          text: `群体好感要求：至少 ${count} 人好感度 ≥ ${value}（当前达标 ${matched}/${count} 人）`,
                          state: matched >= count ? 'met' : 'unmet',
                        });
                      }
                      if (cond.minCharactersCorruptionCount) {
                        const { count, value } = cond.minCharactersCorruptionCount;
                        const matched = curChars.filter((c) => !c.IsDead && c.Status !== 'Dead' && (c.Corruption ?? 0) >= value).length;
                        condRows.push({
                          text: `群体调教要求：至少 ${count} 人调教度 ≥ ${value}（当前达标 ${matched}/${count} 人）`,
                          state: matched >= count ? 'met' : 'unmet',
                        });
                      }
                      if (cond.minProtagonistPower !== undefined) {
                        condRows.push({
                          text: `最低武力/战力：≥ ${cond.minProtagonistPower}（当前 ${curPower}）`,
                          state: curPower >= cond.minProtagonistPower ? 'met' : 'unmet',
                        });
                      }
                      if (cond.minIntelligence !== undefined) {
                        condRows.push({
                          text: `最低智力：≥ ${cond.minIntelligence}（当前 ${curIntel}）`,
                          state: curIntel >= cond.minIntelligence ? 'met' : 'unmet',
                        });
                      }
                      if (cond.minCharm !== undefined) {
                        condRows.push({
                          text: `最低魅力：≥ ${cond.minCharm}（当前 ${curCharm}）`,
                          state: curCharm >= cond.minCharm ? 'met' : 'unmet',
                        });
                      }
                      if (cond.minStamina !== undefined) {
                        condRows.push({
                          text: `最低精力：≥ ${cond.minStamina}（当前 ${curStamina}）`,
                          state: curStamina >= cond.minStamina ? 'met' : 'unmet',
                        });
                      }
                      if (cond.minStatus !== undefined) {
                        condRows.push({
                          text: `最低状态分：≥ ${cond.minStatus}（当前 ${curStatus}）`,
                          state: curStatus >= cond.minStatus ? 'met' : 'unmet',
                        });
                      }
                      if (cond.minIntelTimesStatus !== undefined) {
                        condRows.push({
                          text: `综合算力门槛(智力×状态%)：≥ ${cond.minIntelTimesStatus}（当前 ${curIntelStatus}）`,
                          state: curIntelStatus >= cond.minIntelTimesStatus ? 'met' : 'unmet',
                        });
                      }
                      if (cond.minMoney !== undefined) {
                        condRows.push({
                          text: `最低资金：≥ ${cond.minMoney}（当前 ${curMoneyNum}）`,
                          state: curMoneyNum >= cond.minMoney ? 'met' : 'unmet',
                        });
                      }
                      if (cond.requiredItems?.length) {
                        const itemsMet = cond.requiredItems.every((r) => hasReqItem(r));
                        condRows.push({
                          text: `必备关键物品/文件：${cond.requiredItems.map((r) => `${r}${hasReqItem(r) ? '✓' : '✗'}`).join('、')}`,
                          state: itemsMet ? 'met' : 'unmet',
                        });
                      }
                      if (cond.maxAffection?.length) {
                        condRows.push({
                          text: `好感上限(超过终止)：${cond.maxAffection.map((a) => `${a.name}≤${a.value}`).join('，')}`,
                          state: 'info',
                        });
                      }
                      if (cond.terminateOnFlags?.length) {
                        condRows.push({
                          text: `满足标记即终止：${cond.terminateOnFlags.join('、')}`,
                          state: 'info',
                        });
                      }
                      const requiresAction = ev.requiresProtagonistAction !== false;

                      return (
                        <div
                          key={`intel-${ev.id}-${idx}`}
                          className="p-4 border border-zinc-900 bg-zinc-900/20 rounded-2xl space-y-2.5"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2.5 min-w-0 flex-wrap">
                              {ev.sequenceOrder !== undefined && (
                                <span className="text-[11px] font-mono font-bold text-amber-400 tabular-nums shrink-0">#{ev.sequenceOrder}</span>
                              )}
                              {ev.scale && (
                                <span className={cn(
                                  "text-[10px] font-bold px-1.5 py-0.5 rounded border shrink-0",
                                  ev.scale === 'large'
                                    ? "text-rose-300 border-rose-500/40 bg-rose-950/30"
                                    : ev.scale === 'medium'
                                      ? "text-amber-300 border-amber-500/40 bg-amber-950/30"
                                      : "text-zinc-400 border-zinc-700 bg-zinc-900/60"
                                )}>
                                  {ev.scale === 'large' ? '大事件' : ev.scale === 'medium' ? '中事件' : '小事件'}
                                </span>
                              )}
                              <span className={cn(
                                "text-[10px] font-bold px-1.5 py-0.5 rounded border shrink-0",
                                requiresAction
                                  ? "text-amber-300 border-amber-500/35 bg-amber-950/25"
                                  : "text-emerald-300 border-emerald-500/35 bg-emerald-950/25"
                              )}>
                                {requiresAction ? '需主角正面参与' : '世界自主发生'}
                              </span>
                              <span className="text-sm font-bold text-white">{ev.title}</span>
                              <span className="text-[11px] font-mono text-zinc-500">{ev.id}</span>
                              {ev.attachedCharacter && (
                                <span className="text-[10px] font-bold text-pink-300 whitespace-nowrap">· 专属：{ev.attachedCharacter}</span>
                              )}
                              {ev.triggerProbability !== undefined && ev.triggerProbability < 1 && (
                                <span className="text-[10px] font-bold text-amber-300 tabular-nums whitespace-nowrap">· 偶遇率 {Math.round(ev.triggerProbability * 100)}%</span>
                              )}
                              {ev.isDynamic && (
                                <span className="text-[10px] font-bold text-sky-400 whitespace-nowrap">· 对话动态衍生</span>
                              )}
                              {ev.resolutionOutcome === 'bypassed' && (
                                <span className="text-[10px] font-bold text-amber-300 whitespace-nowrap">· 变体等效绕行</span>
                              )}
                              {ev.equivalentTriggerNote && (
                                <span className="text-[10px] font-bold text-cyan-300 whitespace-nowrap">· 等效路径放行</span>
                              )}
                              {ev.originalSummary && ev.originalSummary !== ev.summary ? (
                                <span className="text-[10px] font-bold text-emerald-400 whitespace-nowrap">· 已按实际剧情改写</span>
                              ) : ev.lastUpdatedNote ? (
                                <span className="text-[10px] font-bold text-emerald-400 whitespace-nowrap">· 随剧情动态更新</span>
                              ) : null}
                            </div>
                            <div className="flex items-center gap-3 text-[11px] text-zinc-400 shrink-0 whitespace-nowrap">
                              {ev.status === 'in_progress' && (
                                <span className="text-sky-400 font-bold">进行中</span>
                              )}
                              {ev.eventArchetype && ev.eventArchetype !== 'general' && (
                                <span className="text-sky-300">{EVENT_ARCHETYPE_LABELS[ev.eventArchetype] || ev.eventArchetype}</span>
                              )}
                              <span>{EVENT_CATEGORY_LABELS[ev.category] || ev.category}</span>
                              <span className="tabular-nums">P{ev.priority}</span>
                              {ev.mutexGroup && (
                                <span className="text-amber-400 font-semibold">互斥：{ev.mutexGroup}</span>
                              )}
                            </div>
                          </div>

                          <p className="text-xs text-zinc-300 leading-relaxed">{ev.summary}</p>
                          {ev.equivalentTriggerNote && (
                            <p className="text-[11px] text-cyan-300/90 leading-snug">
                              等效放行依据：{ev.equivalentTriggerNote}
                            </p>
                          )}
                          {ev.originalSummary && ev.originalSummary !== ev.summary && (
                            <details className="text-[11px] text-zinc-500">
                              <summary className="cursor-pointer hover:text-zinc-300 select-none">
                                查看改写前的原定脚本梗概
                              </summary>
                              <p className="mt-1 pl-2 border-l border-zinc-800 text-zinc-500 leading-relaxed">
                                {ev.originalSummary}
                              </p>
                            </details>
                          )}
                          {ev.choices && ev.choices.length > 0 && (
                            <p className="text-[11px] text-sky-300/90 leading-snug">
                              可选分支：{ev.choices.map((ch) => `[${ch.id}] ${ch.label}`).join(' / ')}
                            </p>
                          )}

                          {(ev.purpose || ev.hiddenAgenda) && (
                            <div className="p-2.5 rounded-xl bg-zinc-950/70 border border-zinc-800/80 space-y-1 text-[11px]">
                              {ev.purpose && (
                                <p className="text-zinc-300"><span className="text-zinc-500 font-bold">事件目的：</span>{ev.purpose}</p>
                              )}
                              {ev.hiddenAgenda && (
                                <p className="text-amber-300/90"><span className="text-amber-500 font-bold">隐藏暗线：</span>{ev.hiddenAgenda}</p>
                              )}
                            </div>
                          )}

                          {ev.potentialIncidents && ev.potentialIncidents.length > 0 && (
                            <p className="text-[11px] text-rose-300/90 leading-relaxed">
                              可能突发事件：{ev.potentialIncidents.join('；')}
                            </p>
                          )}

                          {(ev.status === 'in_progress' || ev.progressPercent !== undefined || ev.progressNote) && (
                            <div className="space-y-1.5 pt-1">
                              <div className="flex items-center justify-between text-[11px]">
                                <span className="text-sky-400 font-semibold">持续推进进度：{ev.progressNote || '正在持续进行中'}</span>
                                {ev.progressPercent !== undefined && (
                                  <span className="font-mono text-sky-300">{ev.progressPercent}%</span>
                                )}
                              </div>
                              {ev.progressPercent !== undefined && (
                                <div className="w-full h-1.5 rounded-full bg-zinc-900 overflow-hidden">
                                  <div
                                    className="h-full bg-sky-400 transition-all"
                                    style={{ width: `${Math.max(4, Math.min(100, ev.progressPercent))}%` }}
                                  />
                                </div>
                              )}
                            </div>
                          )}

                          {ev.foreshadowHint && (
                            <p className="text-[11px] text-amber-300/90 leading-relaxed">
                              前兆征兆：{ev.foreshadowHint}
                            </p>
                          )}

                          {ev.involvedCharacters && ev.involvedCharacters.length > 0 && (
                            <p className="text-[11px] text-zinc-400">
                              关联角色：{ev.involvedCharacters.join('、')}
                            </p>
                          )}

                          {(ev.outcomes?.onSuccess?.summary || ev.outcomes?.onTimeout?.summary || ev.outcomes?.onFailure?.summary) && (
                            <div className="text-[11px] space-y-0.5 text-zinc-400">
                              {ev.outcomes?.onSuccess?.summary && (
                                <p className="text-emerald-400/90">✓ 顺利完成：{ev.outcomes.onSuccess.summary}</p>
                              )}
                              {(ev.outcomes?.onTimeout?.summary || ev.outcomes?.onFailure?.summary) && (
                                <p className="text-rose-400/90">✕ 失约/失败后果：{ev.outcomes?.onTimeout?.summary || ev.outcomes?.onFailure?.summary}</p>
                              )}
                            </div>
                          )}

                          {condRows.length > 0 && (
                            <div className="pt-2 border-t border-zinc-800/80 space-y-1">
                              <p className="text-[10px] font-bold text-zinc-500 uppercase tracking-wider">触发与达成判定条件（实时核验）</p>
                              {condRows.map((row, li) => (
                                <p
                                  key={`cond-${ev.id}-${li}`}
                                  className={cn(
                                    "text-[11px] leading-snug",
                                    eventIntelTab === 'completed' || eventIntelTab === 'abolished'
                                      ? "text-zinc-400"
                                      : row.state === 'met'
                                        ? "text-emerald-400/95"
                                        : row.state === 'unmet'
                                          ? "text-amber-300/90"
                                          : "text-zinc-400"
                                  )}
                                >
                                  {eventIntelTab === 'completed' || eventIntelTab === 'abolished'
                                    ? '· '
                                    : row.state === 'met'
                                      ? '✓ '
                                      : row.state === 'unmet'
                                        ? '✗ '
                                        : '· '}
                                  {row.text}
                                </p>
                              ))}
                            </div>
                          )}

                          {eventIntelTab === 'completed' && (
                            <p className="text-[11px] text-emerald-400 font-semibold leading-relaxed">
                              已于第 {ev.completedDay || '?'} 天结算（{ev.resolutionOutcome || 'success'}）
                              {ev.resolutionEffectSummary ? `：${ev.resolutionEffectSummary}` : ''}
                              {ev.onCompleteFlags?.length ? ` · 解锁标记：${ev.onCompleteFlags.join('、')}` : ''}
                            </p>
                          )}

                          {eventIntelTab === 'abolished' && (
                            <div className="space-y-1">
                              <p className="text-[11px] text-rose-400 font-semibold flex items-center gap-1.5">
                                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                                废除原因：{ev.abolishReason || '条件过期或因果前提已被截断'}
                              </p>
                              {ev.resolutionEffectSummary && (
                                <p className="text-[11px] text-rose-300/90 leading-snug">
                                  后续影响：{ev.resolutionEffectSummary}
                                </p>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              </motion.div>
            </motion.div>
          );
        })()}
      </AnimatePresence>
      <WorldMapModal
        isOpen={showWorldMapModal}
        onClose={() => setShowWorldMapModal(false)}
        gameState={gameState}
      />
      {gameState && (
        <CalendarModal
          isOpen={showCalendarModal}
          onClose={() => setShowCalendarModal(false)}
          gameState={gameState}
          initialTab={calendarInitialTab}
          disabled={isLoading || !isOnline}
          onAttendScheduleItem={(item: WeeklyScheduleItem) => {
            handleDailyActivity(`日常日程：${item.title}`);
          }}
          onRequestLeaveScheduleItem={(item?: WeeklyScheduleItem) => {
            handleDailyActivity(item ? `请假：${item.title}` : '请假');
          }}
          onAddAnnualFestival={(fest: WorldFestival) => {
            const nextFests = mergeWorldFestivals(gameState.World_Festivals || [], [fest]);
            const updatedSt = ensureProtagonist({
              ...gameState,
              World_Festivals: nextFests,
            });
            setGameState(updatedSt);
            autoSave(updatedSt, history, options);
          }}
          onUpdateWeeklySchedule={(nextSchedule: WeeklyScheduleItem[], meta?: { clearSourceGroup?: string; note?: string }) => {
            const nextFlags = { ...(gameState.Plot_Flags || {}) };
            if (meta?.clearSourceGroup === 'school') {
              nextFlags.Graduated_School = true;
            } else if (meta?.clearSourceGroup === 'work') {
              nextFlags.Resigned_Job = true;
            }
            const nextLedger = meta?.note
              ? [...(gameState.Memory_Ledger || []), `【日程变更】${meta.note}`].slice(-40)
              : gameState.Memory_Ledger;
            const updatedSt = ensureProtagonist({
              ...gameState,
              Weekly_Schedule: nextSchedule,
              Weekly_Schedule_Initialized: true,
              Plot_Flags: nextFlags,
              Memory_Ledger: nextLedger,
            });
            setGameState(updatedSt);
            autoSave(updatedSt, history, options);
          }}
        />
      )}
      <CriticalCheckModal
        isOpen={Boolean(pendingCriticalCheck || practiceCriticalConfig)}
        config={pendingCriticalCheck ? pendingCriticalCheck.config : practiceCriticalConfig}
        isPractice={!pendingCriticalCheck && Boolean(practiceCriticalConfig)}
        onResolve={(res) => {
          if (pendingCriticalCheck) {
            const choiceToRun = pendingCriticalCheck.choice;
            setPendingCriticalCheck(null);
            executeChoiceTurn(choiceToRun, res);
          } else {
            setPracticeCriticalConfig(null);
          }
        }}
        onCancel={() => {
          if (pendingCriticalCheck) {
            setPendingCriticalCheck(null);
          } else {
            setPracticeCriticalConfig(null);
          }
        }}
      />
      {gameState && (
        <GroupsAndModulesModal
          isOpen={showGroupsModulesModal}
          initialTab={groupsModulesInitialTab}
          gameState={gameState}
          onClose={() => setShowGroupsModulesModal(false)}
          onApplyGroupMutation={(mutation: ProtagonistGroupMutation) => {
            const res = applyProtagonistGroupMutations({
              groups: gameState.Protagonist_Groups,
              characters: gameState.Characters,
              secondaryCharacters: gameState.SecondaryCharacters,
              protagonistName: gameState.Protagonist?.Name,
              mutations: [mutation],
              currentDay: gameState.Day || 1,
            });
            const nextLedger = [
              ...(gameState.Memory_Ledger || []),
              ...res.notices.map((n) => `[第${gameState.Day || 1}天·个人团体] ${n}`),
            ].slice(-90);
            const intermediateState = mergePartialState(gameState, {
              Protagonist_Groups: res.groups,
              SecondaryCharacters: res.secondaryCharacters,
              Memory_Ledger: nextLedger,
            });
            const modEval = evaluateWorldModules(intermediateState);
            const finalState = modEval.changed
              ? mergePartialState(intermediateState, {
                  World_Modules: modEval.modules,
                  Plot_Flags: { ...(intermediateState.Plot_Flags || {}), ...modEval.unlockedFlags },
                })
              : intermediateState;
            setGameState(finalState);
            autoSave(finalState, history, options);
          }}
          onApplyModuleUpdate={(upd: WorldModuleUpdate) => {
            const updRes = applyWorldModuleUpdates({
              modules: gameState.World_Modules,
              updates: [upd],
              currentDay: gameState.Day || 1,
            });
            const nextFlags = { ...(gameState.Plot_Flags || {}), ...updRes.unlockedFlags };
            const nextLedger = [
              ...(gameState.Memory_Ledger || []),
              ...updRes.notices.map((n) => `[第${gameState.Day || 1}天·专属模块] ${n}`),
            ].slice(-90);
            const intermediateState = mergePartialState(gameState, {
              World_Modules: updRes.modules,
              Plot_Flags: nextFlags,
              Memory_Ledger: nextLedger,
            });
            const evalRes = evaluateWorldModules(intermediateState);
            const finalState = evalRes.changed
              ? mergePartialState(intermediateState, {
                  World_Modules: evalRes.modules,
                  Plot_Flags: { ...(intermediateState.Plot_Flags || {}), ...evalRes.unlockedFlags },
                })
              : intermediateState;
            setGameState(finalState);
            autoSave(finalState, history, options);
          }}
          onReplaceModule={(nextMod, extraFlags, sideEffects?: ModuleActionSideEffects) => {
            const nextModules = (gameState.World_Modules || []).map((m) =>
              m.id === nextMod.id ? nextMod : m
            );
            const nextFlags = {
              ...(gameState.Plot_Flags || {}),
              ...(extraFlags || {}),
            };
            const nextLedger = nextMod.lastChangeNote
              ? [
                  ...(gameState.Memory_Ledger || []),
                  `[第${gameState.Day || 1}天·${nextMod.title}] ${nextMod.lastChangeNote}`,
                ].slice(-90)
              : gameState.Memory_Ledger;
            const patch: Partial<GameState> = {
              World_Modules: nextModules,
              Plot_Flags: nextFlags,
              Memory_Ledger: nextLedger,
            };

            let nextProtagonist = gameState.Protagonist
              ? { ...gameState.Protagonist }
              : undefined;
            let nextPlayerStats = gameState.Player_Stats
              ? { ...gameState.Player_Stats }
              : undefined;

            // 1. Money delta sync
            if (sideEffects?.moneyDelta !== undefined && sideEffects.moneyDelta !== 0) {
              const currentMoney = Number(gameState.Money ?? gameState.Protagonist?.Money ?? 0);
              const nextMoney = Math.max(0, Math.round(currentMoney + sideEffects.moneyDelta));
              patch.Money = nextMoney;
              if (nextProtagonist) {
                nextProtagonist = { ...nextProtagonist, Money: nextMoney };
              }
            }

            // 2. Stamina delta sync
            if (sideEffects?.staminaDelta !== undefined && sideEffects.staminaDelta !== 0) {
              const curStamina = Number(
                gameState.Protagonist?.Stamina ?? gameState.Player_Stats?.Stamina ?? 90
              );
              const nextStamina = Math.max(
                0,
                Math.min(100, Math.round(curStamina + sideEffects.staminaDelta))
              );
              if (nextProtagonist) {
                nextProtagonist = { ...nextProtagonist, Stamina: nextStamina };
              }
              if (nextPlayerStats) {
                nextPlayerStats = { ...nextPlayerStats, Stamina: nextStamina };
              }
            }

            // 3. Time advance sync (e.g. meditation / cultivation hours)
            if (sideEffects?.timeMinutesDelta && sideEffects.timeMinutesDelta > 0) {
              const timeStr = String(gameState.Time || '09:00');
              const m = timeStr.match(/(\d{1,2}):(\d{2})/);
              const curH = m ? Math.min(23, Math.max(0, parseInt(m[1], 10))) : 9;
              const curM = m ? Math.min(59, Math.max(0, parseInt(m[2], 10))) : 0;
              const totalMinutes = curH * 60 + curM + Math.round(sideEffects.timeMinutesDelta);
              const dayCarry = Math.floor(totalMinutes / 1440);
              const remMinutes = ((totalMinutes % 1440) + 1440) % 1440;
              const nextH = Math.floor(remMinutes / 60);
              const nextM = remMinutes % 60;
              patch.Time = `${String(nextH).padStart(2, '0')}:${String(nextM).padStart(2, '0')}`;
              if (dayCarry > 0) {
                patch.Day = (Number(gameState.Day) || 1) + dayCarry;
              }
            }

            // 4. Power & Skill bijection sync (e.g. Wuxia external arts / realm / elixirs)
            if (
              (sideEffects?.powerDelta && sideEffects.powerDelta !== 0) ||
              (sideEffects?.skillUpserts && sideEffects.skillUpserts.length > 0)
            ) {
              if (nextProtagonist) {
                const existingPs = nextProtagonist.PowerSystem || {
                  SystemName: '武道修为',
                  Rank: nextMod.meridianData?.realmName || '初窥门径',
                  Value: Number(gameState.Player_Stats?.Strength ?? 50),
                  MaxValue: 100,
                  CombatPower: Number(gameState.Player_Stats?.Strength ?? 50),
                  Skills: [],
                };
                const powerDelta = Math.round(sideEffects.powerDelta || 0);
                const nextValue = Math.max(0, (Number(existingPs.Value) || 0) + powerDelta);
                const nextCombat = Math.max(
                  0,
                  (Number(existingPs.CombatPower ?? existingPs.Value) || 0) + powerDelta
                );

                let nextSkills: Skill[] = Array.isArray(existingPs.Skills)
                  ? [...existingPs.Skills]
                  : [];
                if (sideEffects.skillUpserts && sideEffects.skillUpserts.length > 0) {
                  for (const upsert of sideEffects.skillUpserts) {
                    const lvMatch = upsert.Level.match(/\d+/);
                    const parsedLv = lvMatch ? Number(lvMatch[0]) : 1;
                    const idx = nextSkills.findIndex(
                      (sk) => sk.Name.trim() === upsert.Name.trim()
                    );
                    const skillObj: Skill = {
                      Name: upsert.Name.trim(),
                      Level: parsedLv,
                      Category: '外功武学',
                      Description: `${upsert.Level} · ${upsert.Description}`,
                    };
                    if (idx >= 0) {
                      nextSkills[idx] = { ...nextSkills[idx], ...skillObj };
                    } else {
                      nextSkills.push(skillObj);
                    }
                  }
                }

                nextProtagonist = {
                  ...nextProtagonist,
                  PowerSystem: {
                    ...existingPs,
                    Rank: nextMod.meridianData?.realmName || existingPs.Rank,
                    Value: nextValue,
                    MaxValue: Math.max(Number(existingPs.MaxValue) || 100, nextValue),
                    CombatPower: nextCombat,
                    Skills: nextSkills,
                  },
                };
              }
              if (nextPlayerStats && sideEffects.powerDelta) {
                nextPlayerStats = {
                  ...nextPlayerStats,
                  Strength: Math.max(
                    0,
                    Math.round((Number(nextPlayerStats.Strength) || 0) + sideEffects.powerDelta)
                  ),
                };
              }
            }

            if (nextProtagonist) patch.Protagonist = nextProtagonist;
            if (nextPlayerStats) patch.Player_Stats = nextPlayerStats;

            const intermediateState = mergePartialState(gameState, patch);
            const evalRes = evaluateWorldModules(intermediateState);
            const finalState = evalRes.changed
              ? mergePartialState(intermediateState, {
                  World_Modules: evalRes.modules,
                  Plot_Flags: { ...(intermediateState.Plot_Flags || {}), ...evalRes.unlockedFlags },
                })
              : intermediateState;
            setGameState(finalState);
            autoSave(finalState, history, options);
          }}
          onTriggerModuleAction={(promptInstruction) => {
            handleChoice(promptInstruction);
          }}
        />
      )}
      {/* Subtle Proactive Female SMS Notification Toast */}
      {(() => {
        if (!gameState || interactionTarget) return null;
        const latestUnread = (gameState.Proactive_Notifications || []).find(
          (n: ProactiveMessageItem) => !n.read && n.id !== dismissedProactiveId
        );
        if (!latestUnread) return null;
        const senderChar = (gameState.Characters || []).find(
          (c) => c.Name === latestUnread.senderName
        );
        const typeLabel =
          latestUnread.type === 'appointment_reminder'
            ? '约会提醒'
            : latestUnread.type === 'intel'
              ? '情报线索'
              : latestUnread.type === 'hangout_invite'
                ? '外出邀约'
                : latestUnread.type === 'festival_birthday'
                  ? '节日问候'
                  : latestUnread.type === 'routine_alert'
                    ? '考勤提醒'
                    : '新消息';
        return (
          <div className="fixed bottom-24 right-5 z-40 w-[320px] max-w-[90vw] rounded-xl border border-sky-500/40 bg-zinc-900/95 backdrop-blur shadow-2xl p-3.5 text-zinc-100 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <MessageSquare className="w-4 h-4 text-sky-400 shrink-0" />
                <span className="text-xs font-semibold truncate">{latestUnread.senderName}</span>
                <span className="text-[10px] text-sky-300 shrink-0">· {typeLabel}</span>
              </div>
              <button
                type="button"
                onClick={() => setDismissedProactiveId(latestUnread.id)}
                className="p-0.5 text-zinc-400 hover:text-zinc-100 rounded"
                aria-label="关闭通知"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <p className="text-xs text-zinc-300 leading-relaxed line-clamp-3">
              {latestUnread.text}
            </p>
            {latestUnread.relatedActionHint && (
              <div className="text-[10px] text-amber-300/90">
                {latestUnread.relatedActionHint}
              </div>
            )}
            <div className="flex items-center justify-between pt-1">
              <span className="text-[10px] text-zinc-500 tabular-nums">
                第{latestUnread.day}天 {latestUnread.timeLabel}
              </span>
              {senderChar && (
                <button
                  type="button"
                  onClick={() => {
                    setDismissedProactiveId(latestUnread.id);
                    handleInteraction(senderChar, 'message');
                  }}
                  className="px-2.5 py-1 text-[11px] font-medium rounded-md bg-sky-600 hover:bg-sky-500 text-white transition-colors"
                >
                  打开回复
                </button>
              )}
            </div>
          </div>
        );
      })()}
      <AnimatePresence>
        {showTemplateEditor && tempTemplate && (
          <TemplateEditor 
            template={tempTemplate}
            onSave={handleSaveTemplate}
            apiConfig={apiConfig}
            onApiConfigChange={handleApiConfigChange}
            onCancel={() => {
              setShowTemplateEditor(false);
              setTempTemplate(null);
              setSetupStep('select_template');
            }}
          />
        )}
      </AnimatePresence>
    </div>
  );
}

function RelationTableModal({ characters, onClose, onGeneratePortrait, isIllustrating, onViewSkills }: { 
  characters: any[], 
  onClose: () => void,
  onGeneratePortrait: (char: any) => void,
  isIllustrating: boolean,
  onViewSkills: (char: any) => void
}) {
  return (
    <motion.div 
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 md:p-12 bg-black/95 backdrop-blur-xl"
    >
      <motion.div 
        initial={{ scale: 0.95, y: 20 }}
        animate={{ scale: 1, y: 0 }}
        exit={{ scale: 0.95, y: 20 }}
        className="bg-zinc-950 border border-zinc-800 rounded-[2rem] w-full max-w-6xl h-full max-h-[90vh] flex flex-col overflow-hidden shadow-[0_0_100px_rgba(0,0,0,0.8)]"
      >
        <div className="p-8 border-b border-zinc-900 flex items-center justify-between bg-zinc-950/80 backdrop-blur-md z-10">
          <div>
            <h2 className="text-2xl font-black uppercase italic tracking-tighter text-white">人物关系档案</h2>
            <p className="text-xs text-zinc-500 uppercase tracking-widest mt-1">Character Relationship Database</p>
          </div>
          <button 
            type="button"
            onClick={(e) => { e.preventDefault(); e.stopPropagation(); soundManager.playClick(); onClose(); }}
            className="flex items-center gap-2 px-6 py-3 bg-zinc-900 hover:bg-zinc-800 rounded-full text-xs font-bold uppercase tracking-widest transition-all text-zinc-400 hover:text-white"
          >
            <X className="w-4 h-4" />
            <span>关闭档案 (Close)</span>
          </button>
        </div>
        
        <div className="flex-grow overflow-y-auto p-8 custom-scrollbar">
          {/* Relationship Network Summary */}
          <div className="mb-12 p-8 bg-zinc-900/20 border border-zinc-900 rounded-[2.5rem] space-y-6">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-rose-500/20 rounded-xl text-rose-400">
                <TableIcon className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-xl font-black uppercase tracking-tighter text-white">全角色社交网络 (Social Network)</h3>
                <p className="text-[10px] text-zinc-500 uppercase tracking-widest">Inter-character relationships at a glance</p>
              </div>
            </div>
            
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {characters?.map((char, ci) => {
                const netDead = isCharDead(char);
                return (
                <div key={`net-${char.Name}-${ci}`} className={cn("p-4 bg-zinc-950 border rounded-2xl space-y-3", netDead ? "border-rose-950/60 opacity-60" : "border-zinc-900")}>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <div className={cn("w-2 h-2 rounded-full", netDead ? "bg-rose-600" : "bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.5)]")} />
                      <span className={cn("text-sm font-black", netDead ? "text-zinc-400 line-through" : "text-white")}>{char.Name}</span>
                    </div>
                    {netDead && (
                      <span className="text-[9px] px-1.5 py-0.5 bg-rose-950/70 border border-rose-800/50 text-rose-300 rounded font-black uppercase">已故</span>
                    )}
                  </div>
                  <div className="space-y-1.5">
                    {char.Inter_Relationships && typeof char.Inter_Relationships === 'object' && !Array.isArray(char.Inter_Relationships) ? (
                      (() => {
                        const validRels = Object.entries(char.Inter_Relationships)
                          .filter(([otherName]) => characters.some(c => c.Name === otherName));
                        
                        if (validRels.length === 0) return <p className="text-[10px] text-zinc-700 italic">暂无社交记录...</p>;
                        
                        return validRels.map(([otherName, rel], ri) => (
                          <div key={`rel-summary-${char.Name}-${otherName}-${ri}`} className="flex items-center justify-between text-[10px]">
                            <span className="text-zinc-500 font-bold">对 {otherName}</span>
                            <span className="px-2 py-0.5 bg-rose-950/30 text-rose-400 rounded-md border border-rose-900/20 font-black uppercase">
                              {typeof rel === 'string' ? rel : (typeof rel === 'object' && rel !== null ? (rel as any).description || (rel as any).status || JSON.stringify(rel) : String(rel))}
                            </span>
                          </div>
                        ));
                      })()
                    ) : (
                      <p className="text-[10px] text-zinc-700 italic">暂无社交记录...</p>
                    )}
                  </div>
                </div>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-8">
            {characters?.map((char, i) => {
              const detailDead = isCharDead(char);
              return (
              <motion.div 
                key={`char-detail-${char.Name}-${i}`}
                initial={{ opacity: 0, x: -20 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: i * 0.1 }}
                className={cn(
                  "group relative p-8 border rounded-3xl transition-all duration-500",
                  detailDead ? "border-rose-950/60 bg-zinc-950/40 opacity-75" : "border-zinc-900 bg-zinc-900/10 hover:bg-zinc-900/30"
                )}
              >
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
                  {/* Basic Info */}
                  <div className="lg:col-span-3 space-y-4">
                    <div className="flex items-center gap-3 flex-wrap">
                      <div className={cn(
                        "w-3 h-3 rounded-full",
                        detailDead ? "bg-rose-600" : char.Status === 'Active' ? "bg-emerald-500 animate-pulse shadow-[0_0_10px_rgba(16,185,129,0.5)]" : "bg-zinc-800"
                      )} />
                      <h3 className={cn("text-2xl font-black", detailDead ? "text-zinc-400 line-through" : "text-white")}>{char.Name}</h3>
                      {detailDead && (
                        <span className="text-[10px] px-2 py-0.5 rounded bg-rose-950/80 border border-rose-800/60 text-rose-300 font-black uppercase">已故 (Dead)</span>
                      )}
                    </div>
                    <div className="text-[11px] text-zinc-400 space-y-1">
                      <p className="tabular-nums text-zinc-300 font-medium">
                        {[
                          `年龄：${char.Age ?? 18} 岁`,
                          (char.Birthday || (char.Birth_Month && char.Birth_Day))
                            ? `生日：${char.Birthday || `${char.Birth_Month}月${char.Birth_Day}日`}`
                            : '生日：未载明'
                        ].join(' · ')}
                      </p>
                      {char.Identity && <p>身份：{char.Identity}</p>}
                      {Array.isArray(char.Aliases) && char.Aliases.length > 0 && (
                        <p>别名/称呼：{char.Aliases.join('、')}</p>
                      )}
                    </div>
                    {detailDead && char.Death_Reason && (
                      <div className="p-2.5 bg-rose-950/30 border border-rose-900/40 rounded-xl text-xs text-rose-300">
                        死亡记录：{char.Death_Reason}{char.Dead_At_Day ? `（第${char.Dead_At_Day}天）` : ''}
                      </div>
                    )}
                    <div className="space-y-4">
                      {/* Affection Bar */}
                      <div className="space-y-2">
                        <div className="flex justify-between items-end">
                          <span className="text-[10px] uppercase font-bold text-zinc-600">好感度 (Affection)</span>
                          <span className="font-mono text-sm text-white">{(char.Affection ?? 0).toFixed(1)}%</span>
                        </div>
                        <div className="w-full h-1.5 bg-zinc-900 rounded-full overflow-hidden">
                          <motion.div 
                            initial={{ width: 0 }}
                            animate={{ width: `${char.Affection}%` }}
                            className="h-full bg-gradient-to-r from-zinc-700 to-white" 
                          />
                        </div>
                      </div>

                      {/* Corruption Bar */}
                      <div className="space-y-2">
                        <div className="flex justify-between items-end">
                          <span className="text-[10px] uppercase font-bold text-rose-900/60">调教度 (Corruption)</span>
                          <span className="font-mono text-sm text-rose-500">{(char.Corruption ?? 0).toFixed(1)}%</span>
                        </div>
                        <div className="w-full h-1.5 bg-zinc-900 rounded-full overflow-hidden">
                          <motion.div 
                            initial={{ width: 0 }}
                            animate={{ width: `${char.Corruption || 0}%` }}
                            className="h-full bg-gradient-to-r from-rose-950 to-rose-500" 
                          />
                        </div>
                      </div>

                      {/* Power System Info */}
                      {char.PowerSystem && (
                        <div 
                          className="p-4 border border-zinc-900 rounded-2xl bg-zinc-950/50 space-y-3 cursor-help group/power"
                          onClick={(e) => { e.preventDefault(); e.stopPropagation(); onViewSkills(char); }}
                          title="Click to view skills"
                        >
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2 text-zinc-500">
                              <Sword className="w-3 h-3 text-amber-500" />
                              <span className="text-[10px] uppercase font-bold">{char.PowerSystem.SystemName}</span>
                            </div>
                            <span className="text-[10px] font-black text-amber-500 uppercase tracking-widest">{char.PowerSystem.Rank}</span>
                          </div>
                          <div className="space-y-1">
                            <div className="flex justify-between text-[9px] uppercase font-bold text-zinc-600">
                              <span>Power Value</span>
                              <span>{(char.PowerSystem?.Value ?? 0).toFixed(1)} / {char.PowerSystem?.MaxValue || '???'}</span>
                            </div>
                            <div className="h-1 w-full bg-zinc-900 rounded-full overflow-hidden">
                              <motion.div 
                                initial={{ width: 0 }}
                                animate={{ width: `${(char.PowerSystem.Value / (char.PowerSystem.MaxValue || char.PowerSystem.Value)) * 100}%` }}
                                className="h-full bg-amber-500"
                              />
                            </div>
                          </div>
                          <div className="pt-1 opacity-0 group-hover/power:opacity-100 transition-opacity text-center">
                            <p className="text-[8px] text-zinc-700 uppercase font-black tracking-widest">Click to view skills</p>
                          </div>
                        </div>
                      )}

                      <button
                        type="button"
                        onClick={(e) => { e.preventDefault(); e.stopPropagation(); onGeneratePortrait(char); }}
                        disabled={isIllustrating}
                        className="w-full py-3 border border-zinc-800 rounded-xl text-[10px] font-black uppercase tracking-widest text-zinc-500 hover:text-white hover:border-white transition-all disabled:opacity-50 flex items-center justify-center gap-2"
                      >
                        <Camera className="w-3 h-3" />
                        生成精美立绘 (Portrait)
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-2 pt-2">
                      <span className="text-[10px] px-3 py-1.5 rounded-lg border border-zinc-800 bg-zinc-950 text-zinc-400 uppercase font-black tracking-widest">
                        {char.Tension_Level}
                      </span>
                      <span className="text-[10px] px-3 py-1.5 rounded-lg border border-rose-900/30 bg-rose-950/20 text-rose-400 uppercase font-black tracking-widest">
                        {char.Relationship || '未知关系'}
                      </span>
                    </div>
                  </div>

                  {/* Status & Bio */}
                  <div className="lg:col-span-6 space-y-6">
                    <div className="grid grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <p className="text-[10px] uppercase font-bold text-zinc-600">当前状态 (Current Status)</p>
                        <p className="text-sm text-zinc-300 italic leading-relaxed">
                          {char.Current_Status}
                        </p>
                      </div>
                      <div className="space-y-2">
                        <p className="text-[10px] uppercase font-bold text-zinc-600">出场状态 (Presence)</p>
                        <div className="flex items-center gap-2">
                          <span className={cn(
                            "text-[10px] px-2 py-1 rounded-md font-black uppercase tracking-widest",
                            detailDead
                              ? "bg-rose-950/70 text-rose-300 border border-rose-800/60"
                              : char.Status === 'Active'
                                ? "bg-emerald-500/20 text-emerald-400 border border-emerald-500/30"
                                : "bg-zinc-800 text-zinc-500 border border-zinc-700"
                          )}>
                            {detailDead ? 'Dead (已故)' : char.Status === 'Active' ? 'Active (在场)' : 'Standby (待机)'}
                          </span>
                        </div>
                      </div>
                    </div>
                    {char.Inter_Relationships && typeof char.Inter_Relationships === 'object' && !Array.isArray(char.Inter_Relationships) && (
                      (() => {
                        const validRels = Object.entries(char.Inter_Relationships)
                          .filter(([otherName]) => characters.some(c => c.Name === otherName));
                        
                        if (validRels.length === 0) return null;
                        
                        return (
                          <div className="space-y-2">
                            <p className="text-[10px] uppercase font-bold text-zinc-600">人物关系 (Inter-relationships)</p>
                            <div className="flex flex-wrap gap-2">
                              {validRels.map(([name, rel], ri) => (
                                <div key={`rel-inter-${char.Name}-${name}-${ri}`} className="px-3 py-1.5 bg-zinc-900 border border-zinc-800 rounded-xl flex items-center gap-2">
                                  <span className="text-[10px] text-zinc-500 font-bold uppercase tracking-widest">{name}:</span>
                                  <span className="text-[10px] text-white font-black uppercase tracking-widest">
                                    {typeof rel === 'string' ? rel : (typeof rel === 'object' && rel !== null ? (rel as any).description || (rel as any).status || JSON.stringify(rel) : String(rel))}
                                  </span>
                                </div>
                              ))}
                            </div>
                          </div>
                        );
                      })()
                    )}
                    <div className="space-y-2">
                      <p className="text-[10px] uppercase font-bold text-zinc-600">身材外貌 (Appearance)</p>
                      <p className="text-sm text-zinc-300 italic leading-relaxed">
                        {char.Appearance || 'Default Appearance'}
                      </p>
                    </div>
                    <div className="space-y-2">
                      <p className="text-[10px] uppercase font-bold text-zinc-600">衣着打扮 (Outfit)</p>
                      <p className="text-sm text-zinc-300 italic leading-relaxed">
                        {char.Outfit || 'Default Outfit'}
                      </p>
                    </div>
                    <div className="space-y-2">
                      <p className="text-[10px] uppercase font-bold text-zinc-600">性格特征 (Personality)</p>
                      <p className="text-sm text-zinc-300 italic leading-relaxed">
                        {char.Personality || 'Default Personality'}
                      </p>
                    </div>
                    <div className="space-y-2">
                      <p className="text-[10px] uppercase font-bold text-zinc-600">近期经历 (Recent Experiences)</p>
                      <p className="text-sm text-zinc-400 italic leading-relaxed bg-zinc-900/20 p-3 rounded-xl border border-zinc-900/50">
                        {char.Recent_Experiences || 'No recent experiences.'}
                      </p>
                    </div>
                    <div className="space-y-2">
                      <p className="text-[10px] uppercase font-bold text-zinc-600">人物简介 (Biography)</p>
                      <p className="text-xs text-zinc-500 leading-relaxed">
                        {renderSafeText(char.Bio) || 'No bio available.'}
                      </p>
                    </div>
                  </div>

                  {/* Experiences & Secrets */}
                  <div className="lg:col-span-3 space-y-6">
                    <div className="space-y-4">
                      <p className="text-[10px] uppercase font-bold text-zinc-600">重要经历 (Important Experiences)</p>
                      <div className="space-y-2 max-h-[200px] overflow-y-auto custom-scrollbar pr-2">
                        {Array.isArray(char.Important_Experiences) ? char.Important_Experiences.map((exp: string, ei: number) => (
                          <div key={`exp-${char.Name}-${ei}`} className="p-3 bg-zinc-900/50 border border-zinc-900 rounded-xl text-[10px] text-zinc-400 leading-relaxed">
                            {exp}
                          </div>
                        )) : (typeof char.Important_Experiences === 'string' ? (
                          <div className="p-3 bg-zinc-900/50 border border-zinc-900 rounded-xl text-[10px] text-zinc-400 leading-relaxed">
                            {char.Important_Experiences}
                          </div>
                        ) : null)}
                      </div>
                    </div>
                    <div className="space-y-4">
                      <p className="text-[10px] uppercase font-bold text-zinc-600">已知秘密 (Secrets Known)</p>
                      <div className="flex flex-wrap gap-2">
                        {Array.isArray(char.Known_Secrets) && char.Known_Secrets.length > 0 ? char.Known_Secrets.map((s: string, si: number) => (
                          <span key={`secret-${char.Name}-${si}`} className="text-[10px] bg-zinc-950 px-3 py-2 rounded-xl border border-zinc-800 text-zinc-400 font-medium">
                            {s}
                          </span>
                        )) : (
                          <span className="text-[10px] text-zinc-700 italic">None yet...</span>
                        )}
                      </div>
                    </div>
                    {(char.Core_Motivation || char.Active_Agenda) && (
                      <div className="space-y-2.5 pt-2 border-t border-zinc-900">
                        {char.Core_Motivation && (
                          <div className="p-2.5 bg-zinc-950/80 border border-zinc-800/80 rounded-xl space-y-1">
                            <p className="text-[9px] uppercase font-black tracking-wider text-amber-500/80">底层动机 (锚点锁定)</p>
                            <p className="text-[10px] text-zinc-300 leading-relaxed">{char.Core_Motivation}</p>
                          </div>
                        )}
                        {char.Core_Secret && char.Core_Secret_Revealed && (
                          <div className="p-2.5 bg-amber-950/20 border border-amber-800/40 rounded-xl space-y-1">
                            <p className="text-[9px] uppercase font-black tracking-wider text-amber-400">
                              已揭露底牌{char.Core_Secret_Revealed_Day ? ` (第${char.Core_Secret_Revealed_Day}天)` : ''}
                            </p>
                            <p className="text-[10px] text-amber-200/90 leading-relaxed">{char.Core_Secret}</p>
                          </div>
                        )}
                        {char.Active_Agenda && (
                          <div className="p-2.5 bg-zinc-900/40 border border-zinc-800/70 rounded-xl space-y-1">
                            <p className="text-[9px] uppercase font-black tracking-wider text-zinc-500">当前表层议程</p>
                            <p className="text-[10px] text-zinc-300 leading-relaxed">{char.Active_Agenda}</p>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </motion.div>
              );
            })}
          </div>
        </div>
        
        <div className="p-8 bg-zinc-900/30 border-t border-zinc-900 flex items-center justify-between">
          <p className="text-[10px] text-zinc-600 uppercase tracking-[0.2em]">
            End of Records • Confidential Data
          </p>
          <div className="flex items-center gap-2 text-[10px] text-zinc-500">
            <Shield className="w-3 h-3" />
            <span>Secure Access Protocol</span>
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
}

function SettlementProgressModal({ progress }: { progress: { current: number, total: number, stage: string } }) {
  const percent = progress.total > 0 ? Math.round((progress.current / progress.total) * 100) : 0;
  
  return (
    <motion.div 
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className="fixed inset-0 z-[100] flex items-center justify-center p-6 bg-black/90 backdrop-blur-xl"
    >
      <div className="max-w-md w-full space-y-8 text-center">
        <div className="relative inline-block">
          <div className="w-24 h-24 rounded-full border-2 border-zinc-800 flex items-center justify-center">
            <span className="text-2xl font-black font-mono">{percent}%</span>
          </div>
          <motion.div 
            animate={{ rotate: 360 }}
            transition={{ duration: 2, repeat: Infinity, ease: "linear" }}
            className="absolute inset-0 border-t-2 border-emerald-500 rounded-full"
          />
        </div>
        <div className="space-y-2">
          <h3 className="text-xl font-black uppercase italic tracking-tighter text-white">{progress.stage}</h3>
          <p className="text-[10px] text-zinc-500 uppercase tracking-[0.3em] font-bold">
            Processing {progress.current} / {progress.total}
          </p>
        </div>
        <div className="w-full h-1 bg-zinc-900 rounded-full overflow-hidden">
          <motion.div 
            initial={{ width: 0 }}
            animate={{ width: `${percent}%` }}
            className="h-full bg-emerald-500"
          />
        </div>
        <p className="text-xs text-zinc-400 italic leading-relaxed">
          正在调取历史记忆，重构因果链条... 请稍候。
        </p>
      </div>
    </motion.div>
  );
}

function SettlementResultModal({ archive, onClose }: { archive: SettlementArchive, onClose: () => void }) {
  return (
    <motion.div 
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-[100] flex items-center justify-center p-6 bg-black/95 backdrop-blur-2xl overflow-y-auto"
      onClick={(e) => { e.preventDefault(); e.stopPropagation(); onClose(); }}
    >
      <motion.div 
        initial={{ scale: 0.9, y: 50 }}
        animate={{ scale: 1, y: 0 }}
        className="max-w-5xl w-full bg-zinc-950 border border-zinc-800 rounded-[2.5rem] overflow-hidden shadow-2xl my-8"
        onClick={(e) => { e.preventDefault(); e.stopPropagation(); }}
      >
        <div className="p-10 border-b border-zinc-900 flex items-center justify-between bg-gradient-to-r from-zinc-950 to-zinc-900">
          <div>
            <div className="flex items-center gap-3 mb-2">
              <ScrollText className="w-5 h-5 text-emerald-500" />
              <h2 className="text-3xl font-black uppercase italic tracking-tighter text-white">攻略结算报告</h2>
            </div>
            <p className="text-xs text-zinc-500 uppercase tracking-widest">Settlement Report • {archive.templateName}</p>
          </div>
          <button 
            type="button"
            onClick={(e) => { e.preventDefault(); e.stopPropagation(); onClose(); }}
            className="p-3 hover:bg-zinc-800 rounded-full transition-all text-zinc-500 hover:text-white"
          >
            <X className="w-8 h-8" />
          </button>
        </div>

        <div className="p-10 space-y-12 max-h-[70vh] overflow-y-auto custom-scrollbar">
          {/* Score & Evaluation */}
          <div className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
              <div className="p-8 border border-emerald-500/20 bg-emerald-500/5 rounded-3xl flex flex-col items-center justify-center text-center space-y-4">
                <p className="text-[10px] font-black uppercase tracking-[0.4em] text-emerald-500/60">恋爱能力评分</p>
                <div className="text-7xl font-black font-mono text-white tracking-tighter">
                  {archive.score}<span className="text-2xl text-emerald-500/40 ml-1">/100</span>
                </div>
              </div>
              <div className="p-8 border border-zinc-800 bg-zinc-900/20 rounded-3xl flex flex-col items-center justify-center text-center space-y-4">
                <p className="text-[10px] font-black uppercase tracking-[0.4em] text-zinc-500">最终单词评价</p>
                <div className="text-4xl font-black italic text-white tracking-tight">
                  「 {archive.evaluation} 」
                </div>
              </div>
            </div>
            {(typeof archive.playedTurns === 'number' || archive.auditNote) && (
              <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 rounded-2xl bg-zinc-900/40 border border-zinc-800/80 text-xs text-zinc-400">
                <span>
                  实际互动回合：<strong className="text-white font-mono">{archive.playedTurns ?? archive.historySummaries.length}</strong> 轮
                  {' · '}
                  已攻略角色：<strong className="text-emerald-400 font-mono">
                    {archive.conqueredCount ?? archive.characters.filter(c => c.status === 'conquered').length}
                  </strong> / {archive.characters.length} 人
                </span>
                {archive.auditNote && (
                  <span className="text-[11px] text-emerald-400/80">{archive.auditNote}</span>
                )}
              </div>
            )}
          </div>

          {/* General Summary */}
          <div className="space-y-6">
            <div className="flex items-center gap-4">
              <div className="h-px bg-zinc-800 flex-grow" />
              <h3 className="text-xl font-black uppercase italic tracking-widest text-zinc-400">总评纪要 (General Summary)</h3>
              <div className="h-px bg-zinc-800 flex-grow" />
            </div>
            <div className="prose prose-invert prose-zinc max-w-none">
              <div className="text-lg leading-relaxed font-serif text-zinc-300 whitespace-pre-wrap first-letter:text-5xl first-letter:font-black first-letter:mr-3 first-letter:float-left first-letter:text-white">
                {archive.generalSummary}
              </div>
            </div>
          </div>

          {/* Character Settlements */}
          <div className="space-y-8">
            <div className="flex items-center gap-4">
              <div className="h-px bg-zinc-800 flex-grow" />
              <h3 className="text-xl font-black uppercase italic tracking-widest text-zinc-400">角色攻略与互动档案 (Character Archives)</h3>
              <div className="h-px bg-zinc-800 flex-grow" />
            </div>
            <div className="grid grid-cols-1 gap-6">
              {archive.characters.map((char, i) => {
                const status = char.status || (char.affection >= 60 ? 'conquered' : 'in_progress');
                const badgeClass =
                  status === 'conquered'
                    ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/40'
                    : status === 'in_progress'
                    ? 'bg-amber-500/15 text-amber-300 border-amber-500/40'
                    : 'bg-zinc-800/70 text-zinc-400 border-zinc-700';
                const statusText =
                  char.statusLabel ||
                  (status === 'conquered' ? '已攻略' : status === 'in_progress' ? '互动推进中（未攻略）' : '未攻略 · 暂无互动');

                return (
                  <div key={`settlement-char-${char.name}-${i}`} className="p-8 border border-zinc-900 bg-zinc-950 rounded-3xl space-y-6">
                    <div className="flex flex-wrap items-center justify-between gap-4">
                      <div className="flex items-center gap-3">
                        <h4 className="text-2xl font-black text-white">{char.name}</h4>
                        <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${badgeClass}`}>
                          {statusText}
                        </span>
                        {typeof char.interactionCount === 'number' && (
                          <span className="text-[11px] font-mono text-zinc-500">
                            互动 {char.interactionCount} 轮
                          </span>
                        )}
                      </div>
                      <div className="flex gap-6">
                        <div className="flex flex-col items-end">
                          <span className="text-[8px] uppercase font-bold text-zinc-600">Affection</span>
                          <span className="text-sm font-mono text-emerald-500">
                            {typeof char.initialAffection === 'number'
                              ? `${char.initialAffection.toFixed(1)}% → ${(char.affection ?? 0).toFixed(1)}% (${(char.affectionDelta ?? 0) >= 0 ? '+' : ''}${(char.affectionDelta ?? 0).toFixed(1)})`
                              : `${(char.affection ?? 0).toFixed(1)}%`}
                          </span>
                        </div>
                        <div className="flex flex-col items-end">
                          <span className="text-[8px] uppercase font-bold text-zinc-600">Corruption</span>
                          <span className="text-sm font-mono text-rose-500">{(char.corruption ?? 0).toFixed(1)}%</span>
                        </div>
                      </div>
                    </div>
                    <div className="text-sm text-zinc-400 leading-relaxed italic border-l-2 border-zinc-800 pl-6 py-2">
                      {char.summary}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* History Summaries */}
          {archive.historySummaries.length > 0 && (
            <div className="space-y-8">
              <div className="flex items-center gap-4">
                <div className="h-px bg-zinc-800 flex-grow" />
                <h3 className="text-xl font-black uppercase italic tracking-widest text-zinc-400">记录总结 (Chronicle Summaries)</h3>
                <div className="h-px bg-zinc-800 flex-grow" />
              </div>
              <div className="space-y-6">
                {archive.historySummaries.map((summary, i) => (
                  <div key={`settlement-summary-${i}`} className="space-y-3">
                    <div className="flex items-center gap-3">
                      <span className="text-[10px] font-mono text-zinc-700">CHUNK {String(i + 1).padStart(2, '0')}</span>
                      <span className="text-[8px] text-zinc-800 uppercase font-black tracking-widest">Records {summary.startIndex + 1} - {summary.endIndex + 1}</span>
                      <div className="h-px bg-zinc-900 flex-grow" />
                    </div>
                    <p className="text-sm text-zinc-500 leading-relaxed">
                      {summary.content}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="p-8 bg-zinc-900/30 border-t border-zinc-900 flex items-center justify-between">
          <p className="text-[10px] text-zinc-600 uppercase tracking-[0.2em]">
            Final Settlement Data • Persisted in Archives
          </p>
          <button 
            type="button"
            onClick={(e) => { e.preventDefault(); e.stopPropagation(); onClose(); }}
            className="px-8 py-3 bg-white text-black text-[10px] font-black uppercase tracking-widest rounded-full hover:bg-zinc-200 transition-all"
          >
            确认并关闭 (Confirm)
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
}

function SettlementArchiveModal({ archives, onClose, onDelete, onView }: { 
  archives: SettlementArchive[], 
  onClose: () => void,
  onDelete: (id: string) => void,
  onView: (archive: SettlementArchive) => void
}) {
  return (
    <motion.div 
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 flex items-center justify-center p-6 bg-black/90 backdrop-blur-md"
      onClick={(e) => { e.preventDefault(); e.stopPropagation(); onClose(); }}
    >
      <motion.div 
        initial={{ scale: 0.9, y: 20 }}
        animate={{ scale: 1, y: 0 }}
        exit={{ scale: 0.9, y: 20 }}
        className="bg-zinc-950 border border-zinc-800 rounded-3xl w-full max-w-4xl overflow-hidden shadow-2xl"
        onClick={(e) => { e.preventDefault(); e.stopPropagation(); }}
      >
        <div className="p-8 border-b border-zinc-900 flex items-center justify-between">
          <div>
            <h2 className="text-2xl font-black uppercase italic tracking-tighter">档案系统 (Archives)</h2>
            <p className="text-xs text-zinc-500 uppercase tracking-widest mt-1">Settlement History & Evaluations</p>
          </div>
          <button 
            type="button"
            onClick={(e) => { e.preventDefault(); e.stopPropagation(); onClose(); }}
            className="p-2 hover:bg-zinc-900 rounded-full transition-colors"
          >
            <X className="w-6 h-6" />
          </button>
        </div>

        <div className="p-8 max-h-[60vh] overflow-y-auto custom-scrollbar">
          {archives.length === 0 ? (
            <div className="py-20 text-center space-y-4">
              <div className="w-16 h-16 rounded-full border border-zinc-900 flex items-center justify-center mx-auto opacity-20">
                <ScrollText className="w-8 h-8" />
              </div>
              <p className="text-zinc-600 uppercase text-[10px] font-black tracking-widest">No archives found</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {archives.map((archive, idx) => (
                <div 
                  key={`${archive.id}-${idx}`}
                  className="group p-5 border border-zinc-900 bg-zinc-950/50 hover:bg-zinc-900/50 hover:border-zinc-700 rounded-2xl transition-all duration-300 relative overflow-hidden"
                >
                  <div className="flex justify-between items-start mb-4">
                    <div className="space-y-1">
                      <h4 className="text-sm font-bold text-zinc-200 group-hover:text-white transition-colors">{archive.templateName}</h4>
                      <p className="text-[10px] text-zinc-500 uppercase font-bold">{new Date(archive.timestamp).toLocaleString()}</p>
                    </div>
                    <div className="text-right">
                      <div className="text-xl font-black font-mono text-emerald-500">{archive.score}</div>
                      <div className="text-[8px] uppercase font-black text-zinc-600">{archive.evaluation}</div>
                    </div>
                  </div>
                  
                  <div className="flex items-center gap-4 pt-4 border-t border-zinc-900">
                    <button 
                      type="button"
                      onClick={(e) => { e.preventDefault(); e.stopPropagation(); onView(archive); }}
                      className="flex-1 py-2 bg-zinc-800 hover:bg-zinc-700 rounded-lg text-[9px] uppercase font-black tracking-widest transition-all flex items-center justify-center gap-2"
                    >
                      <BookOpen className="w-3 h-3" />
                      查看 (View)
                    </button>
                    <button 
                      type="button"
                      onClick={(e) => { e.preventDefault(); e.stopPropagation(); onDelete(archive.id); }}
                      className="p-2 bg-zinc-900 hover:bg-red-950/30 text-zinc-600 hover:text-red-500 rounded-lg transition-all"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="p-8 bg-zinc-900/30 border-t border-zinc-900 flex items-center justify-between">
          <p className="text-[10px] text-zinc-600 uppercase tracking-[0.2em]">
            {archives.length} / 100 Archives Stored
          </p>
          <div className="flex items-center gap-2 text-[10px] text-zinc-500">
            <Shield className="w-3 h-3" />
            <span>Secure Archive Protocol</span>
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
}

function SaveLoadModal({ saveSlots, onClose, onLoad, onSave, onDelete, onExport, onImport, onUpdateMetadata }: { 
  saveSlots: SaveSlot[], 
  onClose: () => void, 
  onLoad: (id: number) => void,
  onSave: ((id: number, name?: string, description?: string) => void) | null,
  onDelete: (id: number) => void,
  onExport: () => void,
  onImport: (e: React.ChangeEvent<HTMLInputElement>) => void,
  onUpdateMetadata: (id: number, name: string, description?: string) => void
}) {
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editName, setEditName] = useState('');
  const [editDesc, setEditDesc] = useState('');

  const handleStartRename = (slot: SaveSlot) => {
    setEditingId(slot.id);
    setEditName(slot.name || `存档槽位 ${slot.id}`);
    setEditDesc(slot.description || '');
  };

  const handleConfirmRename = (id: number) => {
    onUpdateMetadata(id, editName.trim(), editDesc.trim());
    setEditingId(null);
  };

  return (
    <motion.div 
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 flex items-center justify-center p-6 bg-black/90 backdrop-blur-md"
    >
      <motion.div 
        initial={{ scale: 0.9, y: 20 }}
        animate={{ scale: 1, y: 0 }}
        exit={{ scale: 0.9, y: 20 }}
        className="bg-zinc-950 border border-zinc-800 rounded-3xl w-full max-w-4xl overflow-hidden shadow-2xl"
      >
        <div className="p-8 border-b border-zinc-900 flex items-center justify-between">
          <div>
            <h2 className="text-2xl font-black uppercase italic tracking-tighter">记忆碎片</h2>
            <p className="text-xs text-zinc-500 uppercase tracking-widest mt-1">Save & Load Memory Fragments</p>
          </div>
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-2">
              <label className="cursor-pointer p-2 bg-zinc-900 hover:bg-zinc-800 rounded-xl text-zinc-400 hover:text-white transition-all flex items-center gap-2 text-[10px] font-bold uppercase tracking-widest">
                <Upload className="w-3 h-3" />
                <span>导入 (Import)</span>
                <input type="file" accept=".json" onChange={onImport} className="hidden" />
              </label>
              <button 
                type="button"
                onClick={(e) => { e.preventDefault(); e.stopPropagation(); onExport(); }}
                className="p-2 bg-zinc-900 hover:bg-zinc-800 rounded-xl text-zinc-400 hover:text-white transition-all flex items-center gap-2 text-[10px] font-bold uppercase tracking-widest"
              >
                <Download className="w-3 h-3" />
                <span>导出 (Export)</span>
              </button>
            </div>
            <button 
              type="button"
              onClick={(e) => { e.preventDefault(); e.stopPropagation(); soundManager.playClick(); onClose(); }}
              className="p-2 hover:bg-zinc-900 rounded-full transition-colors"
            >
              <X className="w-6 h-6" />
            </button>
          </div>
        </div>
        
        <div className="p-8 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 max-h-[85vh] overflow-y-auto custom-scrollbar">
          {saveSlots?.map((slot, sIdx) => (
            <div 
              key={`save-slot-${slot.id}-${sIdx}`} 
              className={cn(
                "p-6 border rounded-2xl space-y-4 relative group transition-all",
                slot.type === 'auto' ? "bg-blue-500/5 border-blue-500/20" : "bg-zinc-900/20 border-zinc-900"
              )}
            >
              <div className="flex justify-between items-start">
                <div className="flex flex-col w-full">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[10px] font-black text-zinc-700 uppercase">
                      Slot {slot.id.toString().padStart(2, '0')} {slot.type === 'auto' && "• AUTO"}
                    </span>
                    {((slot.id >= 1 && slot.id <= 6) || (slot.id === 91 || slot.id === 92)) && (
                      <span className="px-1.5 py-0.5 bg-amber-500/10 text-amber-500 text-[8px] font-black uppercase rounded border border-amber-500/20">
                        Core
                      </span>
                    )}
                  </div>
                  {editingId === slot.id ? (
                    <div className="flex flex-col gap-2 mt-2">
                      <input 
                        autoFocus
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        placeholder="存档名称"
                        className="bg-zinc-900 border border-zinc-700 rounded px-2 py-1 text-xs text-white focus:outline-none focus:border-white w-full"
                      />
                      <textarea 
                        value={editDesc}
                        onChange={(e) => setEditDesc(e.target.value)}
                        placeholder="存档简介"
                        rows={2}
                        className="bg-zinc-900 border border-zinc-700 rounded px-2 py-1 text-[10px] text-zinc-400 focus:outline-none focus:border-white w-full resize-none"
                      />
                      <div className="flex gap-2">
                        <button 
                          onClick={() => handleConfirmRename(slot.id)}
                          className="px-2 py-1 bg-white text-black text-[10px] font-bold rounded"
                        >
                          确认
                        </button>
                        <button 
                          onClick={() => setEditingId(null)}
                          className="px-2 py-1 bg-zinc-800 text-white text-[10px] font-bold rounded"
                        >
                          取消
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-col gap-1 group/name">
                      <div className="flex items-center gap-2">
                        <h3 className="text-sm font-bold text-zinc-300 truncate max-w-[150px]">
                          {slot.name || (slot.type === 'auto' ? '自动存档' : '存档槽位')}
                        </h3>
                        <button 
                          type="button"
                          onClick={(e) => { e.preventDefault(); e.stopPropagation(); handleStartRename(slot); }}
                          className="opacity-0 group-hover/name:opacity-100 p-1 text-zinc-600 hover:text-white transition-all"
                        >
                          <Settings className="w-3 h-3" />
                        </button>
                      </div>
                      {slot.description && (
                        <p className="text-[10px] text-zinc-500 line-clamp-2 italic">
                          {slot.description}
                        </p>
                      )}
                    </div>
                  )}
                </div>
                {slot.gameState && (
                  <button 
                    type="button"
                    onClick={(e) => { e.preventDefault(); e.stopPropagation(); onDelete(slot.id); }}
                    className="p-1.5 text-zinc-700 hover:text-red-500 transition-colors opacity-0 group-hover:opacity-100"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                )}
              </div>

              {slot.gameState ? (
                <div className="space-y-3">
                  <div className="p-3 bg-black/40 rounded-xl border border-white/5">
                    <p className="text-xs font-bold text-zinc-300 line-clamp-2 italic">
                      "{renderSafeText(slot.gameState.Recent_Event)}"
                    </p>
                  </div>
                  <div className="flex flex-wrap justify-between gap-2 text-[10px] text-zinc-500 font-bold">
                    <span className="whitespace-normal break-words">
                      第 {slot.gameState.Day} 天 • {formatDisplayCalendar(slot.gameState)} • {formatDisplayClock(slot.gameState)}
                    </span>
                    {slot.history && slot.history.length > 0 && (
                      <span className="text-zinc-600 shrink-0">History: {slot.history.length}</span>
                    )}
                  </div>
                  <div className="flex items-center gap-2 text-[10px] text-zinc-600">
                    <ImageIcon className="w-3 h-3" />
                    <span>{slot.gameState.Gallery?.length || 0} Images</span>
                  </div>
                  <p className="text-[10px] text-zinc-600">
                    {new Date(slot.timestamp).toLocaleString()}
                  </p>
                  <div className="flex gap-2 pt-2">
                    <button 
                      type="button"
                      onClick={(e) => { e.preventDefault(); e.stopPropagation(); onLoad(slot.id); }}
                      className="flex-grow py-2 bg-white text-black text-[10px] font-black uppercase rounded-lg hover:bg-zinc-200 transition-colors"
                    >
                      Load
                    </button>
                    {onSave && slot.type !== 'auto' && (
                      <button 
                        type="button"
                        onClick={(e) => { e.preventDefault(); e.stopPropagation(); onSave(slot.id); }}
                        className="px-3 py-2 border border-zinc-800 text-zinc-400 hover:text-white hover:border-zinc-400 transition-all rounded-lg"
                      >
                        <Save className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <div className="h-32 flex flex-col items-center justify-center border border-dashed border-zinc-900 rounded-xl space-y-2">
                  <p className="text-[10px] text-zinc-700 uppercase font-bold">Empty Slot</p>
                  {onSave && slot.type !== 'auto' && (
                    <button 
                      type="button"
                      onClick={(e) => { e.preventDefault(); e.stopPropagation(); onSave(slot.id); }}
                      className="text-[10px] text-zinc-500 hover:text-white transition-colors flex items-center gap-1"
                    >
                      <Download className="w-3 h-3" /> Save Current
                    </button>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
        
        <div className="p-8 bg-zinc-900/30 border-t border-zinc-900 text-center">
          <p className="text-[10px] text-zinc-600 uppercase tracking-[0.2em]">
            Select a fragment to continue your journey
          </p>
        </div>
      </motion.div>
    </motion.div>
  );
}

function GalleryModal({ items, onClose, quality, onQualityChange }: { 
  items: GalleryItem[], 
  onClose: () => void,
  quality: 'high' | 'low',
  onQualityChange: (q: 'high' | 'low') => void
}) {
  const [selectedItem, setSelectedItem] = useState<GalleryItem | null>(null);

  return (
    <motion.div 
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 flex items-center justify-center p-6 bg-black/95 backdrop-blur-xl"
    >
      <motion.div 
        initial={{ scale: 0.9, y: 20 }}
        animate={{ scale: 1, y: 0 }}
        exit={{ scale: 0.9, y: 20 }}
        className="bg-zinc-950 border border-zinc-800 rounded-3xl w-full max-w-6xl overflow-hidden shadow-2xl flex flex-col h-[85vh]"
      >
        <div className="p-8 border-b border-zinc-900 flex items-center justify-between">
          <div className="flex items-center gap-8">
            <div>
              <h2 className="text-2xl font-black uppercase italic tracking-tighter">画廊 (Gallery)</h2>
              <p className="text-xs text-zinc-500 uppercase tracking-widest mt-1">Captured Moments & High Quality Portraits</p>
            </div>
            <div className="flex items-center bg-zinc-900 p-1 rounded-xl border border-zinc-800">
              <button 
                type="button"
                onClick={(e) => { e.preventDefault(); e.stopPropagation(); onQualityChange('high'); }}
                className={cn(
                  "px-4 py-2 rounded-lg text-[10px] font-black uppercase tracking-widest transition-all",
                  quality === 'high' ? "bg-white text-black shadow-lg" : "text-zinc-500 hover:text-zinc-300"
                )}
              >
                High Quality (Paid)
              </button>
              <button 
                type="button"
                onClick={(e) => { e.preventDefault(); e.stopPropagation(); onQualityChange('low'); }}
                className={cn(
                  "px-4 py-2 rounded-lg text-[10px] font-black uppercase tracking-widest transition-all",
                  quality === 'low' ? "bg-white text-black shadow-lg" : "text-zinc-500 hover:text-zinc-300"
                )}
              >
                Free API (Low)
              </button>
            </div>
          </div>
          <button 
            type="button"
            onClick={(e) => { e.preventDefault(); e.stopPropagation(); soundManager.playClick(); onClose(); }}
            className="p-2 hover:bg-zinc-900 rounded-full transition-colors"
          >
            <X className="w-6 h-6" />
          </button>
        </div>
        
        <div className="flex-grow p-8 overflow-y-auto custom-scrollbar">
          {(items?.length ?? 0) > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {items?.slice().reverse().map((item, i) => (
                <motion.div 
                  key={`gallery-item-${item.id || 'img'}-${i}`}
                  initial={{ opacity: 0, scale: 0.9 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ delay: i * 0.05 }}
                  onClick={(e) => { e.preventDefault(); e.stopPropagation(); setSelectedItem(item); }}
                  className={cn(
                    "rounded-xl overflow-hidden border border-zinc-900 bg-zinc-900/50 group relative cursor-pointer",
                    item.type === 'portrait' ? "aspect-[3/4]" : "aspect-video"
                  )}
                >
                  <img 
                    src={item.url} 
                    alt={item.prompt} 
                    className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-110"
                    referrerPolicy="no-referrer"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/20 to-transparent opacity-0 group-hover:opacity-100 transition-opacity flex flex-col justify-end p-4">
                    <div className="space-y-1">
                      <span className="text-[8px] font-black uppercase tracking-widest text-zinc-400">
                        {item.type === 'portrait' ? `Portrait: ${item.characterName}` : 'Illustration'}
                      </span>
                      <p className="text-[10px] text-white line-clamp-2 italic">"{item.prompt}"</p>
                    </div>
                  </div>
                </motion.div>
              ))}
            </div>
          ) : (
            <div className="h-full flex flex-col items-center justify-center space-y-4 text-zinc-700">
              <Camera className="w-12 h-12 opacity-20" />
              <p className="text-sm uppercase tracking-widest font-bold">画廊空空如也 (Gallery is empty)</p>
            </div>
          )}
        </div>
      </motion.div>

      <AnimatePresence>
        {selectedItem && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={(e) => { e.preventDefault(); e.stopPropagation(); setSelectedItem(null); }}
            className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/90 backdrop-blur-2xl cursor-zoom-out"
          >
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              className="relative max-w-5xl max-h-full"
              onClick={(e) => { e.preventDefault(); e.stopPropagation(); }}
            >
              <img 
                src={selectedItem.url} 
                alt={selectedItem.prompt}
                className="rounded-2xl shadow-2xl border border-zinc-800 max-h-[90vh] object-contain"
                referrerPolicy="no-referrer"
              />
              <div className="absolute -bottom-16 left-0 right-0 text-center space-y-2">
                <p className="text-white text-sm font-medium italic">"{selectedItem.prompt}"</p>
                <div className="flex justify-center gap-4">
                  <span className="text-[10px] uppercase tracking-widest text-zinc-500">
                    Type: {selectedItem.type}
                  </span>
                  {selectedItem.characterName && (
                    <span className="text-[10px] uppercase tracking-widest text-zinc-500">
                      Character: {selectedItem.characterName}
                    </span>
                  )}
                </div>
              </div>
              <button 
                type="button"
                onClick={(e) => { e.preventDefault(); e.stopPropagation(); setSelectedItem(null); }}
                className="absolute -top-12 -right-12 p-3 bg-zinc-900 hover:bg-zinc-800 rounded-full text-white transition-all shadow-xl border border-zinc-800"
              >
                <X className="w-6 h-6" />
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}
function ProtagonistProfileModal({
  gameState,
  onClose,
  onDiscard,
  onImportTxt,
  onOpenTxtDoc,
}: {
  gameState: GameState;
  onClose: () => void;
  onDiscard: (item: string | InventoryItem) => void;
  onImportTxt?: (file: File) => Promise<ChatTxtAttachment | null>;
  onOpenTxtDoc?: (item: string | InventoryItem) => void;
}) {
  const p = gameState.Protagonist;
  const [selectedItem, setSelectedItem] = useState<InventoryItem | string | null>(null);
  if (!p) return null;

  return (
    <motion.div 
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/95 backdrop-blur-xl"
      onClick={(e) => { e.preventDefault(); e.stopPropagation(); onClose(); }}
    >
      <motion.div 
        initial={{ scale: 0.95, y: 20 }}
        animate={{ scale: 1, y: 0 }}
        exit={{ scale: 0.95, y: 20 }}
        className="bg-zinc-950 border border-zinc-800 rounded-[32px] w-full max-w-4xl max-h-[90vh] overflow-hidden shadow-2xl flex flex-col"
        onClick={(e) => { e.preventDefault(); e.stopPropagation(); }}
      >
        <div className="p-8 border-b border-zinc-900 flex items-center justify-between bg-zinc-900/20">
          <div>
            <h2 className="text-2xl font-black uppercase italic tracking-tighter text-white">主角档案 (Protagonist Profile)</h2>
            <p className="text-[10px] text-zinc-500 uppercase tracking-[0.3em] font-bold mt-1">Personal Dossier & Inventory</p>
          </div>
          <button 
            type="button"
            onClick={(e) => { e.preventDefault(); e.stopPropagation(); onClose(); }}
            className="p-3 hover:bg-zinc-900 rounded-full text-zinc-500 hover:text-white transition-all"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-grow overflow-y-auto p-8 custom-scrollbar">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-12">
            {/* Left Column: Basic Info */}
            <div className="space-y-8">
              <div className="space-y-4">
                <div className="w-full aspect-square bg-zinc-900 rounded-3xl flex items-center justify-center border border-zinc-800 shadow-inner">
                  <User className="w-24 h-24 text-zinc-700" />
                </div>
                <div className="text-center space-y-1">
                  <h3 className="text-3xl font-black text-white">{p.Name}</h3>
                  <p className="text-xs text-zinc-400 tabular-nums font-medium">
                    {[
                      `${p.Age ?? 18} 岁`,
                      (p.Birthday || (p.Birth_Month && p.Birth_Day))
                        ? `生日 ${p.Birthday || `${p.Birth_Month}月${p.Birth_Day}日`}`
                        : null
                    ].filter(Boolean).join(' · ')}
                  </p>
                  <p className="text-zinc-500 text-xs uppercase tracking-widest font-bold">{p.Outfit}</p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="p-4 bg-zinc-900/50 border border-zinc-800 rounded-2xl space-y-1">
                  <p className="text-[10px] text-zinc-500 uppercase font-black">魅力 (Charm)</p>
                  <p className="text-2xl font-mono tabular-nums text-white">{formatAbilityStat(gameState.Player_Stats?.Charm ?? p.Charm, 50)}</p>
                  <p className="text-[10px] text-zinc-500 truncate">攻略与社交提升</p>
                </div>
                <div className="p-4 bg-zinc-900/50 border border-zinc-800 rounded-2xl space-y-1">
                  <p className="text-[10px] text-zinc-500 uppercase font-black">智力 (Intel)</p>
                  <p className="text-2xl font-mono tabular-nums text-white">{formatAbilityStat(gameState.Player_Stats?.Intelligence ?? p.Intelligence, 50)}</p>
                  <p className="text-[10px] text-zinc-500 truncate">研究与学习提升</p>
                </div>
                <div className="p-4 bg-zinc-900/50 border border-zinc-800 rounded-2xl space-y-1">
                  <p className="text-[10px] text-amber-400 uppercase font-black">精力 (Stamina)</p>
                  <p className="text-2xl font-mono tabular-nums text-amber-300">{p.Stamina ?? gameState.Player_Stats?.Stamina ?? 90}<span className="text-xs text-zinc-500">/100</span></p>
                </div>
                <div className="p-4 bg-zinc-900/50 border border-zinc-800 rounded-2xl space-y-1">
                  <p className="text-[10px] text-sky-400 uppercase font-black">状态 (Status)</p>
                  <p className="text-xl font-mono tabular-nums text-sky-300">{p.StatusScore ?? gameState.Player_Stats?.Status ?? 85}</p>
                  <p className="text-[10px] text-zinc-400 truncate">{p.StatusLabel || '精力平稳'}</p>
                </div>
                <div className="p-4 bg-emerald-950/20 border border-emerald-900/30 rounded-2xl space-y-1 col-span-2">
                  <p className="text-[10px] text-emerald-500 uppercase font-black">金钱 (Money)</p>
                  <p className="text-2xl font-mono tabular-nums text-emerald-400">¥{gameState.Money || 0}</p>
                </div>
              </div>

              {gameState.Recurring_Expenses && gameState.Recurring_Expenses.length > 0 && (
                <div className="p-4 bg-zinc-900/30 border border-zinc-800 rounded-2xl space-y-3">
                  <p className="text-[10px] text-zinc-500 uppercase font-black">Recurring Expenses</p>
                  {gameState.Recurring_Expenses.map((exp, i) => (
                    <div key={`expense-${exp.Name}-${i}`} className="flex justify-between items-center text-[10px]">
                      <span className="text-zinc-400">{exp.Name}</span>
                      <span className="text-rose-500 font-mono">-¥{exp.Amount} / {exp.Frequency}d</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Middle Column: Experiences */}
            <div className="md:col-span-2 space-y-10">
              <section className="space-y-4">
                <div className="flex items-center gap-3">
                  <ScrollText className="w-4 h-4 text-zinc-500" />
                  <h4 className="text-xs font-black uppercase tracking-widest text-zinc-400">重大历史经历 (Important Experiences)</h4>
                </div>
                <div className="space-y-3">
                  {Array.isArray(p.Important_Experiences) ? p.Important_Experiences.map((exp, i) => (
                    <div key={`prot-exp-${i}`} className="p-4 bg-zinc-900/30 border border-zinc-900 rounded-2xl text-sm text-zinc-300 leading-relaxed">
                      {exp}
                    </div>
                  )) : (typeof p.Important_Experiences === 'string' ? (
                    <div className="p-4 bg-zinc-900/30 border border-zinc-900 rounded-2xl text-sm text-zinc-300 leading-relaxed">
                      {p.Important_Experiences}
                    </div>
                  ) : null)}
                </div>
              </section>

              <section className="space-y-4">
                <div className="flex items-center gap-3">
                  <History className="w-4 h-4 text-zinc-500" />
                  <h4 className="text-xs font-black uppercase tracking-widest text-zinc-400">近期动态 (Recent Experiences)</h4>
                </div>
                <p className="text-sm text-zinc-400 leading-relaxed bg-zinc-900/20 p-4 rounded-2xl border border-zinc-900/50 italic">
                  {p.Recent_Experiences}
                </p>
              </section>

              <section className="space-y-4">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-3">
                    <Briefcase className="w-4 h-4 text-zinc-500" />
                    <h4 className="text-xs font-black uppercase tracking-widest text-zinc-400">背包物品 (Inventory - {gameState.Inventory.length}/300)</h4>
                  </div>
                  {onImportTxt && (
                    <label className="cursor-pointer px-3 py-1.5 rounded-xl bg-sky-950/60 hover:bg-sky-900/60 border border-sky-700/50 text-[11px] font-bold text-sky-200 flex items-center gap-1.5 transition-all">
                      <Upload className="w-3.5 h-3.5" />
                      导入本地 .txt 文件
                      <input
                        type="file"
                        accept=".txt,text/plain"
                        className="hidden"
                        onChange={async (e) => {
                          const f = e.target.files?.[0];
                          e.target.value = '';
                          if (f) {
                            await onImportTxt(f);
                          }
                        }}
                      />
                    </label>
                  )}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {gameState.Inventory.map((item, i) => {
                    const name = typeof item === 'string' ? item : item.Name;
                    const desc = typeof item === 'string' ? null : item.Description;
                    const special = isUniqueOrSpecialItem(item);
                    const isTxt = isDocumentLikeItem(item);
                    const qty = getInventoryItemQuantity(item);
                    const identifier = typeof item !== 'string' ? item.Identifier : undefined;
                    return (
                      <div 
                        key={`prot-inv-${name}-${i}`} 
                        onContextMenu={(e) => {
                          e.preventDefault();
                          setSelectedItem(item);
                        }}
                        onClick={() => {
                          if (isTxt && onOpenTxtDoc) {
                            onOpenTxtDoc(item);
                          } else {
                            setSelectedItem(item);
                          }
                        }}
                        className={cn(
                          "group p-3 border rounded-xl flex items-center justify-between transition-all cursor-pointer relative",
                          isTxt
                            ? "bg-sky-950/25 border-sky-700/50 hover:border-sky-500/70"
                            : special
                              ? "bg-amber-950/20 border-amber-700/50 hover:border-amber-500/70"
                              : "bg-zinc-900/50 border-zinc-800 hover:border-zinc-600"
                        )}
                        title={isTxt ? "点击打开查看 TXT 文档（右键查看属性）" : desc ? "点击或右键查看详情" : undefined}
                      >
                        <div className="min-w-0 mr-2">
                          <div className="flex items-center gap-1.5">
                            {isTxt ? (
                              <span className="text-[9px] font-black text-sky-400 shrink-0">[TXT]</span>
                            ) : special ? (
                              <span className="text-[9px] font-black text-amber-400 shrink-0">[特殊]</span>
                            ) : null}
                            <span className={cn("text-xs truncate", isTxt ? "text-sky-200 font-semibold" : special ? "text-amber-200 font-semibold" : "text-zinc-300")}>{name}</span>
                            {qty > 1 && (
                              <span className="text-[10px] font-mono font-bold text-emerald-400 shrink-0">×{qty}</span>
                            )}
                          </div>
                          {identifier && (
                            <p className="text-[10px] font-mono text-zinc-500 truncate mt-0.5">{identifier}</p>
                          )}
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          {isTxt ? (
                            <FileText className="w-3 h-3 text-sky-400" />
                          ) : desc ? (
                            <Info className="w-3 h-3 text-zinc-600 group-hover:text-zinc-400" />
                          ) : null}
                          <button 
                            type="button"
                            onClick={(e) => { e.preventDefault(); e.stopPropagation(); onDiscard(item); }}
                            className="p-1.5 hover:bg-zinc-800 rounded-lg text-zinc-600 hover:text-red-500 transition-all"
                            title={qty > 1 ? "丢弃 1 个" : "Discard Item"}
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                  {gameState.Inventory.length === 0 && (
                    <p className="text-xs text-zinc-600 italic col-span-full py-8 text-center border border-dashed border-zinc-900 rounded-2xl">
                      背包空空如也...
                    </p>
                  )}
                </div>
              </section>

              {gameState.Price_Table && gameState.Price_Table.length > 0 && (
                <section className="space-y-3">
                  <div className="flex items-center gap-3">
                    <Globe className="w-4 h-4 text-zinc-500" />
                    <h4 className="text-xs font-black uppercase tracking-widest text-zinc-400">当前世界观物价表 (Price Reference)</h4>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-52 overflow-y-auto custom-scrollbar pr-1">
                    {gameState.Price_Table.map((entry, idx) => (
                      <div key={`price-${entry.item}-${idx}`} className="px-3.5 py-2.5 bg-zinc-900/35 border border-zinc-800/80 rounded-xl flex items-center justify-between gap-2 text-xs">
                        <div className="min-w-0">
                          <p className="text-zinc-200 font-medium truncate">{entry.item}</p>
                          <p className="text-[10px] text-zinc-500">{entry.category}{entry.note ? ` · ${entry.note}` : ''}</p>
                        </div>
                        <span className="font-mono tabular-nums text-emerald-400 font-bold shrink-0">
                          ¥{entry.price}{entry.unit ? `/${entry.unit}` : ''}
                        </span>
                      </div>
                    ))}
                  </div>
                </section>
              )}
            </div>
          </div>
        </div>
      </motion.div>

      <AnimatePresence>
        {selectedItem && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={(e) => { e.preventDefault(); e.stopPropagation(); setSelectedItem(null); }}
            className="fixed inset-0 z-[80] flex items-center justify-center p-4 bg-black/80 backdrop-blur-md"
          >
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              onClick={(e) => { e.preventDefault(); e.stopPropagation(); }}
              className="bg-zinc-950 border border-zinc-800 p-8 rounded-3xl max-w-md w-full space-y-4 shadow-2xl"
            >
              <div className="flex items-center justify-between">
                <div className="space-y-1">
                  <h3 className="text-xl font-black uppercase italic tracking-tighter text-white flex items-center gap-2">
                    <span>{typeof selectedItem === 'string' ? selectedItem : selectedItem.Name}</span>
                    {getInventoryItemQuantity(selectedItem) > 1 && (
                      <span className="text-sm font-mono not-italic text-emerald-400">×{getInventoryItemQuantity(selectedItem)}</span>
                    )}
                  </h3>
                  {typeof selectedItem !== 'string' && (selectedItem.IsSpecial || selectedItem.Identifier || selectedItem.Type || getInventoryItemQuantity(selectedItem) > 1) && (
                    <p className="text-[11px] font-mono text-amber-400">
                      {[
                        selectedItem.IsSpecial ? '关键特殊物品' : null,
                        getInventoryItemQuantity(selectedItem) > 1 ? `数量: ×${getInventoryItemQuantity(selectedItem)}` : null,
                        selectedItem.Type ? `分类:${selectedItem.Type}` : null,
                        selectedItem.Identifier ? `标识:${selectedItem.Identifier}` : null
                      ].filter(Boolean).join(' · ')}
                    </p>
                  )}
                </div>
                <button type="button" onClick={(e) => { e.preventDefault(); e.stopPropagation(); setSelectedItem(null); }} className="text-zinc-500 hover:text-white">
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="p-4 bg-zinc-900/50 border border-zinc-800 rounded-2xl">
                <p className="text-sm text-zinc-400 leading-relaxed italic">
                  {typeof selectedItem === 'string' ? "暂无详细描述。" : (selectedItem.Description || "暂无详细描述。")}
                </p>
              </div>
              <div className="flex gap-2">
                {isDocumentLikeItem(selectedItem) && (
                  <>
                    {onOpenTxtDoc && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          const target = selectedItem;
                          setSelectedItem(null);
                          onOpenTxtDoc(target);
                        }}
                        className="flex-1 py-3 bg-sky-600 hover:bg-sky-500 text-white rounded-xl text-xs font-black uppercase tracking-wider transition-all flex items-center justify-center gap-1.5"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        打开 TXT
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        const enriched = enrichItemWithTxtFormat(selectedItem);
                        downloadTxtFile(enriched.FileName || enriched.Name, enriched.TxtContent || enriched.Description || '');
                      }}
                      className="px-4 py-3 bg-zinc-900 hover:bg-zinc-800 border border-sky-700/50 text-sky-300 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5"
                    >
                      <Download className="w-3.5 h-3.5" />
                      导出
                    </button>
                  </>
                )}
                <button 
                  type="button"
                  onClick={(e) => { e.preventDefault(); e.stopPropagation(); setSelectedItem(null); }}
                  className="flex-1 py-3 bg-white text-black rounded-xl text-xs font-black uppercase tracking-widest hover:bg-zinc-200 transition-all"
                >
                  关闭 (Close)
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

function ChroniclesModal({ chronicles, onClose, onSelect }: { 
  chronicles: any[], 
  onClose: () => void,
  onSelect: (text: string) => void
}) {
  return (
    <motion.div 
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 md:p-12 bg-black/95 backdrop-blur-xl"
    >
      <motion.div 
        initial={{ scale: 0.95, y: 20 }}
        animate={{ scale: 1, y: 0 }}
        exit={{ scale: 0.95, y: 20 }}
        className="bg-zinc-950 border border-zinc-800 rounded-[2rem] w-full max-w-4xl h-full max-h-[80vh] flex flex-col overflow-hidden shadow-2xl"
      >
        <div className="p-8 border-b border-zinc-900 flex items-center justify-between bg-zinc-950/80 backdrop-blur-md z-10">
          <div>
            <h2 className="text-2xl font-black uppercase italic tracking-tighter text-white">命运纪事</h2>
            <p className="text-xs text-zinc-500 uppercase tracking-widest mt-1">Chronicles of Destiny • Narrative Essence</p>
          </div>
          <button 
            type="button"
            onClick={(e) => { e.preventDefault(); e.stopPropagation(); soundManager.playClick(); onClose(); }}
            className="flex items-center gap-2 px-6 py-3 bg-zinc-900 hover:bg-zinc-800 rounded-full text-xs font-bold uppercase tracking-widest transition-all text-zinc-400 hover:text-white"
          >
            <X className="w-4 h-4" />
            <span>关闭 (Close)</span>
          </button>
        </div>
        
        <div className="flex-grow overflow-y-auto p-8 custom-scrollbar space-y-4">
          {chronicles.length > 0 ? (
            <div className="space-y-6">
              {chronicles.map((entry, i) => {
                const cDay = typeof entry === 'string' ? '?' : (entry?.day ?? entry?.Day ?? '?');
                const cTime = typeof entry === 'string' ? '' : (entry?.time ?? entry?.Time ?? '');
                const cLoc = typeof entry === 'string' ? '' : (entry?.location ?? entry?.Location ?? '');
                const cContent = typeof entry === 'string'
                  ? entry
                  : (entry?.summary ?? entry?.Content ?? JSON.stringify(entry));
                return (
                  <motion.div 
                    key={`chronicle-${cDay}-${cTime}-${i}`}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: i * 0.05 }}
                    onClick={(e) => { e.preventDefault(); e.stopPropagation(); onSelect(cContent); }}
                    className="group p-6 border border-zinc-900 rounded-2xl bg-zinc-900/10 hover:bg-zinc-900/40 hover:border-zinc-700 transition-all cursor-pointer relative overflow-hidden"
                  >
                    <div className="absolute top-0 left-0 w-1 h-full bg-zinc-800 group-hover:bg-white transition-colors" />
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-[10px] font-black text-zinc-600 uppercase tracking-widest tabular-nums">
                        Day {cDay}{cTime ? ` • ${cTime}` : ''}{cLoc ? ` • ${cLoc}` : ''}
                      </span>
                      <span className="text-[8px] text-zinc-800 uppercase font-bold group-hover:text-zinc-500 transition-colors">
                        Click to use as input
                      </span>
                    </div>
                    <p className="text-sm text-zinc-400 group-hover:text-zinc-200 transition-colors leading-relaxed">
                      {cContent}
                    </p>
                  </motion.div>
                );
              })}
            </div>
          ) : (
            <div className="h-full flex flex-col items-center justify-center text-zinc-700 space-y-4">
              <ScrollText className="w-12 h-12 opacity-20" />
              <p className="text-sm uppercase tracking-widest font-bold opacity-50">尚无纪事记录</p>
            </div>
          )}
        </div>
        
        <div className="p-8 bg-zinc-900/30 border-t border-zinc-900 text-center">
          <p className="text-[10px] text-zinc-600 uppercase tracking-[0.2em]">
            Memory Fragments • Preserved by Engine
          </p>
        </div>
      </motion.div>
    </motion.div>
  );
}

function dedupeClientSkills(oldSkills: Skill[] = [], newSkills: Skill[] = []): Skill[] {
  const cleanCore = (name: string) =>
    String(name || '')
      .trim()
      .replace(/\s*(?:Lv\.?\s*\d+|Level\s*\d+)$/i, '')
      .replace(/[（(][^）)]*[）)]/g, '')
      .replace(/[\s·•・—\-_:：'"`《》「」【】\[\]]/g, '')
      .toLowerCase();
  const stripMod = (core: string) => {
    const s = core.replace(/^(?:第[一二三四五六七八九十\d]+(?:魂技|式|重|层|阶|招)|初级|中级|高级|顶级|入门|基础|进阶|强化|改良|实战|街头|校园|普通|蓝银|青云|太极|自由|综合|近身)+/, '');
    return s.length >= 2 ? s : core;
  };
  const isSame = (a: string, b: string) => {
    const ca = cleanCore(a);
    const cb = cleanCore(b);
    if (!ca || !cb) return false;
    if (ca === cb) return true;
    const sa = stripMod(ca);
    const sb = stripMod(cb);
    if (sa === sb && sa.length >= 2) return true;
    const shorter = ca.length <= cb.length ? ca : cb;
    const longer = ca.length <= cb.length ? cb : ca;
    return shorter.length >= 3 && longer.includes(shorter);
  };
  const out: Skill[] = [];
  for (const sk of [...oldSkills, ...newSkills]) {
    if (!sk || !sk.Name) continue;
    const idx = out.findIndex((x) => isSame(x.Name, sk.Name));
    if (idx >= 0) {
      const prev = out[idx];
      const keepName = sk.Name.length > prev.Name.length && !/^(?:基础|初级|入门)/.test(sk.Name) ? sk.Name : prev.Name;
      out[idx] = {
        ...prev,
        ...sk,
        Name: keepName,
        Level: Math.max(prev.Level || 1, sk.Level || 1),
        Description: (sk.Description && sk.Description.length >= (prev.Description || '').length) ? sk.Description : prev.Description,
      };
    } else {
      out.push({ ...sk, Level: Math.max(1, sk.Level || 1) });
    }
  }
  return out;
}

function SkillsModal({ character, onClose }: { character: Character; onClose: () => void }) {
  if (!character.PowerSystem) return null;
  const isRealistic = character.PowerSystem.Importance === 'minor' || character.PowerSystem.SystemName === '体质';
  const totalSkillBonus = (character.PowerSystem.Skills || []).reduce(
    (sum, s) => sum + (Number.isFinite(Number(s.PowerBonus)) ? Number(s.PowerBonus) : (isRealistic ? (s.Level || 1) * 6 : 12 + (s.Level || 1) * 18)),
    0
  );
  const baseCp = Number(character.PowerSystem.CombatPower || 0);
  const effectiveCp = baseCp + totalSkillBonus;

  return (
    <motion.div 
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/90 backdrop-blur-xl"
      onClick={(e) => { e.preventDefault(); e.stopPropagation(); onClose(); }}
    >
      <motion.div 
        initial={{ scale: 0.9, y: 20 }}
        animate={{ scale: 1, y: 0 }}
        exit={{ scale: 0.9, y: 20 }}
        className="bg-zinc-950 border border-zinc-800 rounded-3xl w-full max-w-2xl overflow-hidden shadow-2xl"
        onClick={(e) => { e.preventDefault(); e.stopPropagation(); }}
      >
        <div className="p-8 border-b border-zinc-900 flex items-center justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-3 mb-1">
              <Sword className="w-5 h-5 text-amber-500" />
              <h2 className="text-xl font-black uppercase tracking-tighter text-white">{character.Name} - {character.PowerSystem.SystemName}</h2>
              <span className={cn(
                "px-2 py-0.5 rounded text-[10px] font-bold border",
                isRealistic
                  ? "bg-zinc-900 border-zinc-700 text-zinc-400"
                  : "bg-amber-500/10 border-amber-500/40 text-amber-300"
              )}>
                {isRealistic ? '现实体质模式 · 次要低频' : '核心战斗体系'}
              </span>
            </div>
            <p className="text-xs text-zinc-500 uppercase tracking-widest">Power Rank: <span className="text-amber-500">{character.PowerSystem.Rank}</span></p>
          </div>
          <button 
            type="button"
            onClick={(e) => { e.preventDefault(); e.stopPropagation(); onClose(); }}
            className="p-3 hover:bg-zinc-900 rounded-full text-zinc-500 hover:text-white transition-all"
          >
            <X className="w-6 h-6" />
          </button>
        </div>

        <div className="p-8 space-y-8 overflow-y-auto max-h-[70vh] custom-scrollbar">
          <div className="grid grid-cols-2 gap-6">
            <div className="p-6 border border-zinc-900 rounded-2xl bg-zinc-900/20 space-y-4">
              <p className="text-[10px] font-black uppercase tracking-widest text-zinc-600">{character.PowerSystem.SystemName} 数值</p>
              <div className="space-y-4">
                <div className="space-y-2">
                  <div className="flex justify-between text-xs font-bold">
                    <span className="text-zinc-400">当前进度</span>
                    <span className="text-white font-mono">{(character.PowerSystem?.Value ?? 0).toFixed(1)}</span>
                  </div>
                  <div className="h-2 w-full bg-zinc-900 rounded-full overflow-hidden">
                    <motion.div 
                      initial={{ width: 0 }}
                      animate={{ width: `${Math.min(100, (character.PowerSystem.Value / Math.max(1, character.PowerSystem.MaxValue || character.PowerSystem.Value || 100)) * 100)}%` }}
                      className="h-full bg-amber-500 shadow-[0_0_10px_rgba(245,158,11,0.5)]"
                    />
                  </div>
                </div>
                {character.PowerSystem.MaxValue && (
                  <div className="flex justify-between text-[10px] uppercase font-bold text-zinc-600">
                    <span>上限潜力</span>
                    <span>{character.PowerSystem.MaxValue}</span>
                  </div>
                )}
              </div>
            </div>

            <div className="p-6 border border-zinc-900 rounded-2xl bg-zinc-900/20 flex flex-col justify-center items-center text-center space-y-2">
              <Flame className="w-8 h-8 text-amber-500" />
              <div className="space-y-1">
                <p className="text-[10px] font-black uppercase tracking-widest text-zinc-600">综合实战战力 (含技能弥补)</p>
                <p className="text-2xl font-black text-white font-mono tracking-tighter">
                  {effectiveCp > 0 ? effectiveCp.toLocaleString() : '---'}
                </p>
                <p className="text-[10px] text-zinc-500 font-mono">
                  基础 {baseCp} + 技能补偿 +{totalSkillBonus}
                </p>
              </div>
            </div>
          </div>

          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <p className="text-[10px] font-black uppercase tracking-widest text-zinc-600">已掌握技能与战斗技巧（同类技能自动升阶去重）</p>
              <span className="text-[10px] text-zinc-500 font-mono">{character.PowerSystem.Skills.length} 项</span>
            </div>
            <div className="grid grid-cols-1 gap-4">
              {character.PowerSystem.Skills.map((skill, idx) => {
                const lv = Math.max(1, skill.Level || 1);
                const bonus = Number.isFinite(Number(skill.PowerBonus)) ? Number(skill.PowerBonus) : (isRealistic ? lv * 6 : 12 + lv * 18);
                return (
                  <motion.div 
                    key={`skill-${skill.Name}-${idx}`}
                    initial={{ opacity: 0, x: -10 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: idx * 0.06 }}
                    className="p-5 border border-zinc-900 rounded-2xl bg-zinc-900/10 hover:bg-zinc-900/30 transition-all group"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-lg bg-amber-500/10 flex items-center justify-center text-amber-500 font-black text-xs">
                          {idx + 1}
                        </div>
                        <h4 className="font-bold text-white group-hover:text-amber-400 transition-colors">{skill.Name}</h4>
                        {skill.Category && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-zinc-900 border border-zinc-800 text-zinc-400">
                            {skill.Category}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span className="text-[10px] font-black bg-amber-500/15 border border-amber-500/30 px-2 py-0.5 rounded text-amber-300 font-mono">
                          Lv.{lv}
                        </span>
                        <span className="text-[10px] font-bold bg-zinc-900 px-2 py-0.5 rounded text-emerald-400 font-mono">
                          +{bonus} 战力弥补
                        </span>
                      </div>
                    </div>
                    <p className="text-xs text-zinc-500 leading-relaxed pl-11">
                      {skill.Description}
                    </p>
                  </motion.div>
                );
              })}
              {character.PowerSystem.Skills.length === 0 && (
                <p className="text-xs text-zinc-700 italic text-center py-8">尚未习得战斗技巧，可通过主线锻炼、切磋、秘籍或特训逐步掌握。</p>
              )}
            </div>
          </div>
        </div>

        <div className="p-8 bg-zinc-900/30 border-t border-zinc-900 text-center">
          <p className="text-[10px] text-zinc-600 uppercase tracking-[0.2em]">
            Power System Analysis • Engine Authoritative Data
          </p>
        </div>
      </motion.div>
    </motion.div>
  );
}
