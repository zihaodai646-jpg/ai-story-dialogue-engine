import type {
  Coords3D,
  GameState,
  Point2D,
  TravelMode,
  WorldEventNode,
  WorldLocation,
  WorldScale,
  WorldZone,
} from '../types';

export interface TravelTimeEstimate {
  mode: TravelMode;
  modeLabel: string;
  distance2D: number;
  distance3D: number;
  deltaZ: number;
  minMinutes: number;
  typicalMinutes: number;
  maxMinutes: number;
  sameLocation: boolean;
}

export interface RelativeCueMatch {
  anchorLocation?: WorldLocation;
  anchorZone?: WorldZone;
  anchorCoords?: Coords3D;
  suggestedCoords?: Coords3D;
  floorZ?: number;
  floorLabel?: string;
  explicitDistanceMeters?: number;
  reason?: string;
}

export interface SpatialReconciliationResult {
  updatedNarrative: string;
  adjustedElapsedMinutes: number;
  corrected: boolean;
  reason?: string;
}

export const DEFAULT_FLOOR_HEIGHT_M = 3.5;

function stableHash(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function seededFloat(seedStr: string, salt: number = 0): number {
  const h = stableHash(`${seedStr}#${salt}`);
  return (h % 100000) / 100000;
}

export function normalizeLocationKey(raw: string | undefined | null): string {
  if (!raw) return '';
  let s = String(raw).trim();
  // Strip outer brackets/quotes
  s = s.replace(/^[【「『"'(（]+|[】」』"')）]+$/g, '').trim();
  // Strip leading directional prepositions often emitted by narrative/AI
  s = s.replace(/^(?:当前位于|位于|身处|来到|到达|回到|前往|去往|抵达|处于|在)\s*/i, '').trim();
  // Strip trailing non-essential punctuation
  s = s.replace(/[，。！？、；：.!?,;:]+$/g, '').trim();
  // Normalize spaces and case
  s = s.replace(/\s+/g, '').toLowerCase();
  return s;
}

function extractFloorOrRoomTokens(key: string): string[] {
  const tokens: string[] = [];
  const matches = key.match(/(?:负?[一二三四五六七八九十\d]+(?:楼|层|f)|b\d+|高?[一二三\d]+[\(（]?\d+[\)）]?班|\d+号楼|\d+室|\d+房)/gi);
  if (matches) {
    for (const m of matches) tokens.push(m.toLowerCase());
  }
  const subParts = key.match(/(天台|顶楼|地下室|地下车库|一楼|大厅|前台|卧房|卧室|房间|书房|藏书阁|藏经阁|静苑|居院|正堂|大堂|偏厅|后院|茶花后院|后花园|冰窖|枯井|大殿|后山|悬崖|厢房|客房|佛堂|禅房|练武场|演武场|地牢|密室|琅嬛玉洞|厨房|药房)/g);
  if (subParts) {
    for (const sp of subParts) tokens.push(sp);
  }
  // Compound dot-separated sub-area e.g. "镇南王府·段誉卧房" -> keep sub-area token distinct
  const dotIdx = Math.max(key.indexOf('·'), key.indexOf('•'), key.indexOf('-'));
  if (dotIdx > 0 && dotIdx < key.length - 1) {
    const sub = key.slice(dotIdx + 1).trim();
    if (sub.length >= 2) tokens.push(`sub:${sub}`);
  }
  return Array.from(new Set(tokens));
}

function hasConflictingFloorOrRoom(keyA: string, keyB: string): boolean {
  const tokA = extractFloorOrRoomTokens(keyA);
  const tokB = extractFloorOrRoomTokens(keyB);
  // If one explicitly names a compound sub-room (e.g. "镇南王府·段誉卧房") and the other is the parent estate ("大理镇南王府"),
  // keep them as distinct spatial nodes!
  const aHasSub = tokA.some((t) => t.startsWith('sub:'));
  const bHasSub = tokB.some((t) => t.startsWith('sub:'));
  if (aHasSub !== bHasSub) return true;
  if (tokA.length === 0 || tokB.length === 0) return false;
  return tokA.some((t) => !tokB.includes(t)) || tokB.some((t) => !tokA.includes(t));
}

export function normalizeCityKey(city?: string | null): string {
  if (!city) return '';
  return String(city)
    .trim()
    .replace(/^[【「『"'(（]+|[】」』"')）]+$/g, '')
    .replace(/(?:市|城|府|州|县|镇|郡|域)$/g, '')
    .replace(/\s+/g, '')
    .toLowerCase();
}

export function hasConflictingDistinctCities(cityA?: string | null, cityB?: string | null): boolean {
  const a = normalizeCityKey(cityA);
  const b = normalizeCityKey(cityB);
  if (!a || !b) return false;
  if (a === b || a.includes(b) || b.includes(a)) return false;
  return true;
}

/**
 * Prevents confusing two distinct named proper sites in a large world
 * (e.g., "大理镇南王府" vs "中原聚贤庄", "曼陀山庄" vs "大理镇南王府", "大理天龙寺" vs "少室山少林寺").
 */
export function hasConflictingDistinctProperSite(nameA: string, nameB: string): boolean {
  const a = normalizeSoftLocationKey(nameA);
  const b = normalizeSoftLocationKey(nameB);
  if (!a || !b || a === b) return false;
  if (a.includes(b) || b.includes(a)) return false;

  const stripGenericGeo = (s: string) =>
    s
      .replace(/^(?:大理|姑苏|苏州|无锡|洛阳|中原|北疆|西夏|西域|江南|东海|南疆|京城|长安|汴京|临安|天山|少室山|无量山|太湖|兴庆府|契丹)/, '')
      .replace(/(?:区|处|内|外|旁|附近)$/, '')
      .trim();

  const rootA = stripGenericGeo(a);
  const rootB = stripGenericGeo(b);
  if (rootA.length >= 2 && rootB.length >= 2) {
    if (rootA === rootB || rootA.includes(rootB) || rootB.includes(rootA)) return false;
    // Both have distinct proper cores (e.g. "镇南王府" vs "聚贤庄", "曼陀山庄" vs "镇南王府")
    const isGenericCore = (r: string) =>
      /^(?:画室|宴会厅|晚宴|咖啡厅|宿舍|图书馆|实验室|教室|食堂|操场|花园|会所|别墅|庄园|豪宅|宅邸|府邸|医院|酒店|办公室|餐厅|公园|商场|客栈|酒楼|大殿|山门|皇宫|王府)$/.test(r);
    if (!isGenericCore(rootA) && !isGenericCore(rootB)) {
      return true;
    }
  }
  return false;
}

const MACRO_LANDFORM_ZONE_REGEX =
  /^(?:[\u4e00-\u9fa5]{1,6})(?:大?草原|大?沙漠|大?戈壁|大?荒漠|大?高原|大?平原|水乡|大地|全境|疆域|群山|连脉|无尽海域|大洋|大陆|九州|天下|江湖|武林|中原腹地|江南水乡|北疆草原|契丹草原|塞外草原|西域大漠|西域雪原)$/;

const COMPOUND_MACRO_LANDFORM_REGEX =
  /(?:契丹草原|蒙古草原|北疆草原|塞外草原|江南水乡|西域大漠|中原大地|东海之滨|无尽海域|苍茫大陆)/;

/**
 * Returns true if a zone name is an overly broad macro landform (e.g. "契丹草原", "江南水乡")
 * that should NOT be used as a WorldZone (zones should be concrete bounded districts/compounds like "契丹皇宫").
 */
export function isMacroLandformZoneName(name?: string | null): boolean {
  const clean = String(name || '').trim();
  if (!clean) return false;
  if (/(?:皇宫|王府|王帐|军营|大营|山庄|燕子坞|寺|观|宫|城|镇|谷|峰|阁|楼|坊|街|校|院|村|庄|关|隘|港|岛|区|堡|殿|堂|宅|府)$/.test(clean) && !COMPOUND_MACRO_LANDFORM_REGEX.test(clean)) {
    return false;
  }
  return MACRO_LANDFORM_ZONE_REGEX.test(clean) || COMPOUND_MACRO_LANDFORM_REGEX.test(clean);
}

export function sanitizeZoneNameIfMacroLandform(name: string, fallbackSiteName?: string): string {
  const clean = String(name || '').trim();
  if (!clean) return clean;
  if (!isMacroLandformZoneName(clean)) return clean;
  if (fallbackSiteName && fallbackSiteName.trim().length >= 2 && !isMacroLandformZoneName(fallbackSiteName)) {
    const base = fallbackSiteName.trim().split(/[·•-]/)[0].trim();
    return base.length >= 2 ? `${base}片区` : clean;
  }
  return clean
    .replace(/与契丹草原|与江南水乡|与西域大漠/g, '')
    .replace(/契丹草原/g, '契丹皇宫与王帐')
    .replace(/江南水乡/g, '姑苏水榭区')
    .replace(/大?草原$/g, '王帐片区')
    .replace(/大?(?:沙漠|戈壁|荒漠)$/g, '绿洲驿站区')
    .replace(/水乡$/g, '水镇片区')
    .replace(/大地$/g, '核心城坊')
    .trim();
}

export function detectWorldScale(
  worldLore?: string,
  locations: WorldLocation[] = [],
  zones: WorldZone[] = [],
  explicitScale?: WorldScale
): WorldScale {
  if (explicitScale === 'grand_world' || explicitScale === 'regional' || explicitScale === 'local') {
    return explicitScale;
  }
  // 1. Check actual coordinate span
  if (locations.length >= 2) {
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const l of locations) {
      if (l.coords.x < minX) minX = l.coords.x;
      if (l.coords.x > maxX) maxX = l.coords.x;
      if (l.coords.y < minY) minY = l.coords.y;
      if (l.coords.y > maxY) maxY = l.coords.y;
    }
    const span = Math.hypot(maxX - minX, maxY - minY);
    if (span >= 80000) return 'grand_world';
    if (span >= 22000) return 'regional';
  }
  // 2. Check distinct cities
  const cities = new Set<string>();
  for (const l of locations) {
    const ck = normalizeCityKey(l.city);
    if (ck) cities.add(ck);
  }
  for (const z of zones) {
    const ck = normalizeCityKey(z.city);
    if (ck) cities.add(ck);
  }
  if (cities.size >= 2) return 'grand_world';

  // 3. Check lore cues
  const lore = `${worldLore || ''} ${zones.map((z) => z.name).join(' ')} ${locations.map((l) => l.name).join(' ')}`;
  if (/(?:武侠|江湖|修仙|修真|仙侠|玄幻|大陆|九州|王朝|各国|诸侯|帝国|王国|大理|西夏|契丹|大辽|中原|江南|西域|北疆|边塞|跨省|跨国|多城|仙界|魔界|灵界|宗门林立|天龙八部|斗罗大陆)/.test(lore)) {
    return 'grand_world';
  }
  if (/(?:市郊|跨区|省内|周边城镇|远郊)/.test(lore)) {
    return 'regional';
  }
  return 'local';
}

export function extractCityHintFromText(text: string, existingCities: string[]): string | undefined {
  const clean = String(text || '').trim();
  if (!clean) return undefined;
  const sortedCities = [...existingCities].filter(Boolean).sort((a, b) => b.length - a.length);
  for (const city of sortedCities) {
    const core = normalizeCityKey(city);
    if (clean.includes(city) || (core.length >= 2 && clean.toLowerCase().includes(core))) {
      return city;
    }
  }
  const cityMatch = clean.match(/([\u4e00-\u9fa5]{2,4}(?:城|市|府|州|县|镇|关|王庭))/);
  if (cityMatch && !/(?:皇城|内城|外城|城门|城楼|小镇|大城|古城|本城|该城|城内|城外)/.test(cityMatch[1])) {
    return cityMatch[1];
  }
  return undefined;
}

export function normalizeSoftLocationKey(raw: string | undefined | null): string {
  let k = normalizeLocationKey(raw);
  if (!k) return '';
  k = k.replace(/(?:内部|里面|门口外|大门口|大门前|入口处|大厅里|现场|会场|内|里|外|旁)$/g, '');
  return k.trim();
}

export type VenueSemanticType =
  | 'art_studio'
  | 'banquet_hall'
  | 'cafe'
  | 'dormitory'
  | 'library'
  | 'lab'
  | 'classroom'
  | 'canteen'
  | 'playground'
  | 'garden'
  | 'clubhouse'
  | 'villa_residence'
  | 'hospital'
  | 'hotel'
  | 'office'
  | 'bookstore'
  | 'restaurant'
  | 'park'
  | 'shop'
  | 'bar'
  | 'tea_house'
  | 'mall'
  | 'station'
  | 'other';

const VENUE_TYPE_RULES: Array<{ type: VenueSemanticType; regex: RegExp; canonicalNoun: string }> = [
  { type: 'art_studio', regex: /(?:画室|美术室|艺术室|绘画室|作画室|画坊|油画室)/, canonicalNoun: '画室' },
  { type: 'banquet_hall', regex: /(?:宴会厅|晚宴现场|晚宴厅|晚宴会场|宴会现场|宴会场|酒会厅|酒会现场|舞会厅|宴席厅)/, canonicalNoun: '宴会厅' },
  { type: 'cafe', regex: /(?:咖啡厅|咖啡馆|咖啡店|猫咖|茶咖)/, canonicalNoun: '咖啡厅' },
  { type: 'dormitory', regex: /(?:男生宿舍|女生宿舍|学生宿舍|学校宿舍|宿舍楼|宿舍|寝室)/, canonicalNoun: '宿舍' },
  { type: 'library', regex: /(?:图书馆|藏书楼|藏经阁|阅览室)/, canonicalNoun: '图书馆' },
  { type: 'lab', regex: /(?:实验楼|实验室|科研室|研发室|化验室)/, canonicalNoun: '实验室' },
  { type: 'classroom', regex: /(?:阶梯教室|主教学楼|教学楼|自习室|教室)/, canonicalNoun: '教学楼' },
  { type: 'canteen', regex: /(?:学生食堂|食堂|饭堂)/, canonicalNoun: '食堂' },
  { type: 'playground', regex: /(?:操场|运动场|田径场|网球场|篮球场|羽毛球场|体育馆)/, canonicalNoun: '运动场' },
  { type: 'garden', regex: /(?:后花园|植物园|小花园|花园)/, canonicalNoun: '花园' },
  { type: 'clubhouse', regex: /(?:私人会所|高级会所|会所|俱乐部)/, canonicalNoun: '会所' },
  { type: 'villa_residence', regex: /(?:别墅|庄园|公馆|宅邸|府邸|豪宅|公寓|老宅|主宅|宅子|住宅|住处|住所|家宅|官邸|私宅|大宅)/, canonicalNoun: '宅邸' },
  { type: 'hospital', regex: /(?:医院|医务室|诊所|卫生室)/, canonicalNoun: '医院' },
  { type: 'hotel', regex: /(?:大酒店|酒店|宾馆|大饭店)/, canonicalNoun: '酒店' },
  { type: 'office', regex: /(?:总裁办|办公室|会议室|写字楼|工作室)/, canonicalNoun: '办公室' },
  { type: 'bookstore', regex: /(?:书店|书吧|旧书店)/, canonicalNoun: '书店' },
  { type: 'restaurant', regex: /(?:西餐厅|中餐厅|日料店|料理店|火锅店|甜品店|蛋糕店|奶茶店|餐厅|饭店|餐馆)/, canonicalNoun: '餐厅' },
  { type: 'park', regex: /(?:公园|广场)/, canonicalNoun: '公园' },
  { type: 'bar', regex: /(?:清吧|酒吧|酒馆)/, canonicalNoun: '酒吧' },
  { type: 'tea_house', regex: /(?:茶室|茶馆|茶楼)/, canonicalNoun: '茶室' },
  { type: 'mall', regex: /(?:购物中心|商业中心|百货大楼|商场|商业街)/, canonicalNoun: '商场' },
  { type: 'shop', regex: /(?:便利店|小卖部|超市|花店|服装店|精品店|药店)/, canonicalNoun: '商店' },
  { type: 'station', regex: /(?:地铁站|火车站|高铁站|公交站|机场|码头)/, canonicalNoun: '车站' },
];

export function detectVenueType(text: string | undefined | null): VenueSemanticType {
  const s = String(text || '').trim();
  if (!s) return 'other';
  for (const rule of VENUE_TYPE_RULES) {
    if (rule.regex.test(s)) return rule.type;
  }
  return 'other';
}

const LANDMARK_ROAD_ALLOW_REGEX =
  /(?:步行街|商业街|美食街|酒吧街|古街|老街|文化街|风情街|樱花大道|银杏大道|梧桐大道|星光大道|中央大道|滨江大道|长安街|淮海路|南京路|王府井|外滩|十里长街|御街)/;

const TRANSIENT_VEHICLE_REGEX =
  /(?:车内|车里|车厢|后座|副驾|驾驶座|出租车内|出租车上|网约车上|私家车内|轿车内|迈巴赫内|公交车上|地铁上|地铁车厢|电梯内|电梯里|飞机上|高铁上|船舱内)/;

const TRANSIENT_WEATHER_TIME_MOOD_REGEX =
  /(?:雨中|雨夜|雪中|雪夜|雾中|风中|微风|夕阳|黄昏|傍晚|清晨|深夜|夜色|夜晚|午后|昏暗|空旷|寂静|喧嚣|陌生|回家|上学|放学|前往|去往|返程|沿途|途中|半路|半途|路边|街头|街尾|雨后|淋雨)/;

const ROAD_LIKE_SUFFIX_REGEX =
  /(?:街道上?|马路上?|大马路上?|公路上?|高架桥?上?|高架路|人行道上?|十字路口|红绿灯路口|路口|街角|巷口|小巷子?|小路上?|林荫小?道|林荫路|乡间小路|道路上?|路上|街上|街边|走廊上?|楼道里?|过道上?|人来人往的街)$/;

/**
 * Classifies whether a location string is a transient / process-only road, transit scene, or vehicle interior
 * (e.g. "雨中的街道", "回家的路上", "马路上", "车内") that should NOT be registered as a permanent map pin.
 * Iconic / properly named landmark streets (e.g. "樱花大道", "淮海路", "南京路步行街") return false (allowed).
 */
export function isTransientTransitLocation(
  rawName: string | undefined | null,
  description?: string,
  contextText?: string
): boolean {
  const clean = String(rawName || '').trim().replace(/^[【「『"'(（]+|[】」』"')）]+$/g, '').trim();
  if (!clean) return true;

  // Vehicle interiors are always transient
  if (TRANSIENT_VEHICLE_REGEX.test(clean)) return true;

  // Explicit landmark streets / commercial avenues are allowed
  if (LANDMARK_ROAD_ALLOW_REGEX.test(clean)) return false;

  // Standalone vague transit phrases
  if (/^(?:路上|途中|沿途|半路|街上|街道|马路|大马路|公路|小路|小巷|巷子|路口|十字路口|街角|巷口|人行道|高架|高架路|车内|车里|走廊|楼道|户外|室外|某处|附近)$/.test(clean)) {
    return true;
  }

  // Weather/time/process-modified road phrases (e.g., "雨中的街道", "回家的路上", "傍晚的小路", "去学校途中")
  if (TRANSIENT_WEATHER_TIME_MOOD_REGEX.test(clean) && (ROAD_LIKE_SUFFIX_REGEX.test(clean) || /(?:路|街|道|巷|途)$/.test(clean))) {
    return true;
  }

  // Generic road phrase without a concrete proper geographic name (e.g., "学校门口的路", "画室外的街道", "附近马路")
  if (ROAD_LIKE_SUFFIX_REGEX.test(clean)) {
    const stem = clean
      .replace(/(?:的|上|里|内|外|旁|边|口|前|后|门口|附近|一带|方向)$/g, '')
      .replace(ROAD_LIKE_SUFFIX_REGEX, '')
      .replace(/(?:的|前|后|外|旁|边|附近|门口|门外|一带)$/g, '')
      .trim();
    if (!stem || stem.length < 2) return true;
    if (/^(?:某条|这条|那条|一条|空荡|潮湿|湿漉漉|安静|热闹|繁华|偏僻|校外|校门|门口|门外|小区外|画室外|回家|上学|放学|去往|前往|通往|附近|旁边)/.test(stem)) {
      return true;
    }
    if (/(?:门口|门外|外面|外边|附近|周围|旁边|对面|回家|去往|前往|路上|途中)/.test(clean)) {
      return true;
    }
  }

  // Check if description itself explicitly tags it as transient transit with no landmark noun
  if (description && /(?:途中|路过|经过的路段|临时路过)/.test(description) && /(?:路|街|道|巷)$/.test(clean) && !LANDMARK_ROAD_ALLOW_REGEX.test(clean)) {
    return true;
  }
  void contextText;
  return false;
}

const GENERIC_BARE_VENUE_REGEX =
  /^(?:(?:学校|校园|校内|校外|附近|周边|街角|门口|楼下|楼上|二楼|三楼|顶楼|地下|周一|周二|周三|周四|周五|周六|周日|星期[一二三四五六日天]|今晚|明晚|明天|今天|姐姐的?|妹妹的?|她的?|他的?|主角的?|我的?|学生|男生|女生|豪华|高级|私人|市中心|市内|城中|本地|某家|一家|那个|这个)?(?:画室|美术室|艺术室|晚宴现场|晚宴厅|晚宴会场|宴会现场|宴会厅|酒会现场|酒会厅|咖啡厅|咖啡馆|咖啡店|奶茶店|宿舍|宿舍楼|寝室|食堂|饭堂|图书馆|实验楼|实验室|教学楼|教室|自习室|操场|运动场|花园|会所|俱乐部|餐厅|西餐厅|中餐厅|饭店|餐馆|酒店|宾馆|书店|花店|便利店|超市|公园|酒吧|茶室|茶馆|蛋糕店|甜品店|办公室|会议室|工作室|别墅|公寓))$/;

const GENERIC_DESCRIPTOR_PREFIXES =
  /^(?:学校|校园|校内|校外|附近|周边|街角|门口|楼下|楼上|二楼|三楼|顶楼|地下|周一|周二|周三|周四|周五|周六|周日|星期[一二三四五六日天]|今晚|明晚|明天|今天|姐姐的?|妹妹的?|她的?|他的?|主角的?|我的?|学生|男生|女生|豪华|高级|私人|某家|一家|那个|这个)+/;

const GENERIC_HOME_REF_REGEX =
  /^(?:(?:回|回到|返回)?(?:我|自己|主角)?的?)?(?:家|家里|家中|老家|我家|自己家|自己的家|主角家|主角的家|住所|住处|宅子|主宅|家宅|卧室|自己卧室|房间|自己房间)$/;

const SCHOOL_CAMPUS_ZONE_REGEX =
  /(?:学校|学院|校园|中学|高中|初中|小学|大学|校区|教学楼|教室|操场|校园区|教务处|校门)/;

export function isGenericHomeReference(name: string | undefined | null): boolean {
  const clean = normalizeLocationKey(name);
  if (!clean) return false;
  return GENERIC_HOME_REF_REGEX.test(clean);
}

export function isSchoolOrCampusText(text: string | undefined | null): boolean {
  return SCHOOL_CAMPUS_ZONE_REGEX.test(String(text || ''));
}

export function findProtagonistHomeLocation(
  locations: WorldLocation[],
  opts: {
    protagonistName?: string;
    knownCharacters?: Array<{ name: string; aliases?: string[]; relationship?: string }>;
    excludeId?: string;
  } = {}
): WorldLocation | undefined {
  if (!Array.isArray(locations) || locations.length === 0) return undefined;
  const pName = String(opts.protagonistName || '').trim();
  const pSurname = pName.length >= 2 && /^[\u4e00-\u9fa5]/.test(pName) ? pName.slice(0, 1) : '';
  const nonProtCharNames = new Set(
    (opts.knownCharacters || [])
      .map((c) => String(c.name || '').trim())
      .filter((n) => n && n !== pName)
  );

  let best: { loc: WorldLocation; score: number } | null = null;
  for (const loc of locations) {
    if (!loc?.name || (opts.excludeId && loc.id === opts.excludeId)) continue;
    const name = String(loc.name).trim();
    const desc = String(loc.description || '').trim();
    const zone = String(loc.zoneName || '').trim();
    const aliases = Array.isArray(loc.aliases) ? loc.aliases : [];
    const combined = `${name} ${aliases.join(' ')} ${desc}`;
    const vType = detectVenueType(name);
    const isBareHome = isGenericHomeReference(name);
    const inSchoolZone = isSchoolOrCampusText(zone) || isSchoolOrCampusText(name);

    // Check if explicitly owned by a non-protagonist character (e.g. "苏曼青的别墅")
    let ownedByOtherChar = false;
    for (const cn of nonProtCharNames) {
      if (cn.length >= 2 && (name.includes(cn) || (desc.includes(`${cn}的家`) || desc.includes(`${cn}的住所`) || desc.includes(`${cn}居住`)))) {
        // Unless it's also explicitly the protagonist's surname/family home or owned base
        if (!loc.isOwnedBase && !(pSurname && name.startsWith(pSurname))) {
          ownedByOtherChar = true;
          break;
        }
      }
    }
    if (ownedByOtherChar) continue;

    let score = 0;
    if (loc.isOwnedBase) score += 85;
    if (vType === 'villa_residence') score += 55;
    if (loc.category === 'base' || loc.category === 'residential') score += 35;
    if (/(?:主角的家|自己的家|家中|家里|主角居住|居住地|家庭住址|家族豪宅|家族宅邸|老宅|私宅)/.test(combined)) score += 45;
    if (aliases.some((a) => isGenericHomeReference(a))) score += 40;
    if (pSurname && (name.startsWith(`${pSurname}氏`) || name.startsWith(`${pSurname}家`))) score += 65;
    if (pName && name.includes(pName) && /(?:家|宅|寓|室|屋|房|居|府|庄|苑)/.test(name)) score += 60;
    if (/(?:豪宅|别墅|庄园|公馆|宅邸|府邸|老宅|公寓|住宅)/.test(name)) score += 30;
    if (loc.isSpawnOrigin && !inSchoolZone && (vType === 'villa_residence' || loc.category === 'residential' || loc.category === 'base' || /(?:家|宅|寓|别墅|豪宅|宿舍|卧室)/.test(combined))) {
      score += 25;
    }

    // Strongly deprioritize bare generic "家" and anything wrongly placed inside a school/campus zone
    if (isBareHome) score -= 50;
    if (inSchoolZone && !loc.isOwnedBase && vType !== 'dormitory') score -= 90;
    if (isBareHome && inSchoolZone) score -= 120;

    // Require genuine residential signal (> 25) unless bare home is the ONLY candidate
    if (score >= 25 || (isBareHome && !inSchoolZone && score > -60)) {
      if (!best || score > best.score) {
        best = { loc, score };
      }
    }
  }
  return best?.loc;
}

export function isGenericBareLocationName(name: string | undefined | null): boolean {
  const clean = String(name || '').trim().replace(/^[【「『"'(（]+|[】」』"')）]+$/g, '').trim();
  if (!clean) return true;
  if (GENERIC_HOME_REF_REGEX.test(normalizeLocationKey(clean))) return true;
  if (GENERIC_BARE_VENUE_REGEX.test(clean)) return true;
  return false;
}

const CUSTOM_PREFIX_POOLS: Partial<Record<VenueSemanticType, string[]>> = {
  cafe: ['爱心', '晴窗', '慢时光', '拾光', '浅夏', '云栖', '栀子', '微光'],
  restaurant: ['知味', '青梧', '松月', '暖灯', '临江', '锦庭', '白露'],
  banquet_hall: ['云顶', '兰亭', '星耀', '锦华', '金悦', '铂悦'],
  art_studio: ['清墨', '光影', '晨露', '素年', '青藤', '初晴'],
  hotel: ['铂悦', '云栖', '星辰', '锦华', '兰庭', '银杏'],
  clubhouse: ['云端', '琥珀', '星辉', '澜庭', '鎏金'],
  bookstore: ['墨香', '见山', '青禾', '旧梦', '知秋'],
  tea_house: ['清茗', '竹影', '听雨', '浮生', '云水'],
  bar: ['蓝调', '微醺', '琥珀', '星夜', '旧唱机'],
  park: ['翠湖', '梧桐', '晨曦', '白鹭', '明月'],
  shop: ['街角星辰', '晨光', '优品', '晴空', '邻里'],
  villa_residence: ['翠微', '云溪', '半山', '兰苑', '枫林'],
};

const NON_OWNER_WORDS = new Set([
  '学校', '校园', '校内', '校外', '附近', '周边', '街角', '门口', '楼下', '楼上',
  '一楼', '二楼', '三楼', '顶楼', '地下', '中心', '市中心', '学生', '男生', '女生',
  '周一', '周二', '周三', '周四', '周五', '周六', '周日', '星期一', '星期二', '星期三',
  '星期四', '星期五', '星期六', '星期日', '星期天', '今晚', '明晚', '明天', '今天',
  '晚宴', '宴会', '酒会', '舞会', '派对', '活动', '现场', '会场', '高级', '豪华',
  '私人', '公共', '普通', '安静', '热闹', '大型', '小型', '新建', '老旧', '主活动',
]);

export interface LocationIdentityTokens {
  venueType: VenueSemanticType;
  owners: string[];
  roles: string[];
  eventKeywords: string[];
}

export function extractLocationIdentityTokens(
  name: string,
  aliases: string[] = [],
  description: string = '',
  extraContext: string = '',
  knownCharacters: Array<{ name: string; aliases?: string[]; relationship?: string }> = []
): LocationIdentityTokens {
  // Strip relative proximity clauses ("位于XX附近/对面/旁") so nearby landmarks don't pollute owner/venue identity
  const cleanDescForIdentity = (description || '').replace(/位于[^\s，。；]{1,14}(?:附近|对面|隔壁|旁边的?|一侧|门口)/g, '');
  const combinedPrimary = [name, ...(aliases || []), cleanDescForIdentity].filter(Boolean).join(' ');
  const combinedAll = [combinedPrimary, extraContext].filter(Boolean).join(' ');
  const nameVenueType = detectVenueType(name);
  const aliasVenueType = nameVenueType !== 'other' ? nameVenueType : detectVenueType((aliases || []).join(' '));
  const venueType = aliasVenueType !== 'other' ? aliasVenueType : detectVenueType(cleanDescForIdentity);

  const owners = new Set<string>();
  const roles = new Set<string>();
  const eventKeywords = new Set<string>();

  // 1. Match known character names & aliases (highest precision)
  for (const ch of knownCharacters || []) {
    if (!ch?.name) continue;
    const namesToCheck = [ch.name, ...(ch.aliases || [])].filter((x) => x && x.length >= 2);
    let matchedChar = false;
    for (const nm of namesToCheck) {
      if (combinedAll.includes(nm)) {
        owners.add(ch.name);
        matchedChar = true;
        break;
      }
      // Also check 2-char given name suffix (e.g. "婉悦" from "苏婉悦" or "林婉悦")
      if (nm.length >= 3) {
        const given = nm.slice(1);
        if (given.length >= 2 && combinedPrimary.includes(given)) {
          owners.add(ch.name);
          matchedChar = true;
          break;
        }
      }
    }
    // Map kinship relationship words in primary name/description to character owner
    if (!matchedChar && ch.relationship) {
      if (/姐/.test(ch.relationship) && /(?:姐姐|大姐|长姐)/.test(combinedPrimary)) {
        owners.add(ch.name);
        roles.add('姐姐');
      } else if (/妹/.test(ch.relationship) && /(?:妹妹|小妹)/.test(combinedPrimary)) {
        owners.add(ch.name);
        roles.add('妹妹');
      }
    }
  }

  // 2. Regex-based person/owner extraction from name/description (e.g., "苏曼青宴会厅", "苏曼青请客的地方", "婉悦画室")
  const ownerPatterns = [
    /([\u4e00-\u9fa5]{2,3})(?:的|所开|名下|主办|请客|举办|举办的|专属|私人)?(?:画室|美术室|宴会厅|晚宴厅|晚宴现场|会所|别墅|公寓|办公室|工作室|书房|琴房|家)/g,
    /([\u4e00-\u9fa5]{2,3})(?:请客|主办|邀约|邀请|作画|画画|居住|常去)/g,
  ];
  for (const pat of ownerPatterns) {
    let m: RegExpExecArray | null;
    while ((m = pat.exec(combinedPrimary)) !== null) {
      const cand = m[1].trim();
      if (cand.length >= 2 && !NON_OWNER_WORDS.has(cand) && !/(?:的|在|去|到|与|和|了)$/.test(cand)) {
        owners.add(cand);
      }
    }
  }

  // 3. Kinship/role tokens
  for (const r of ['姐姐', '妹妹', '母亲', '老师', '教授', '导师', '学姐', '学妹', '会长', '总裁', '校花']) {
    if (combinedPrimary.includes(r)) roles.add(r);
  }

  // 4. Event / occasion tokens
  for (const ek of ['晚宴', '宴会', '酒会', '舞会', '画展', '作画', '写生', '请客', '周五', '周三', '社团']) {
    if (combinedPrimary.includes(ek)) eventKeywords.add(ek);
  }

  return {
    venueType,
    owners: Array.from(owners),
    roles: Array.from(roles),
    eventKeywords: Array.from(eventKeywords),
  };
}

function hasSharedOwnerOrRole(a: LocationIdentityTokens, b: LocationIdentityTokens): boolean {
  for (const oa of a.owners) {
    for (const ob of b.owners) {
      if (oa === ob || (oa.length >= 2 && ob.length >= 2 && (oa.includes(ob) || ob.includes(oa)))) {
        return true;
      }
    }
  }
  for (const ra of a.roles) {
    if (b.roles.includes(ra)) return true;
  }
  return false;
}

function hasConflictingDistinctOwners(a: LocationIdentityTokens, b: LocationIdentityTokens): boolean {
  if (a.owners.length === 0 || b.owners.length === 0) return false;
  return !a.owners.some((oa) =>
    b.owners.some((ob) => oa === ob || (oa.length >= 2 && ob.length >= 2 && (oa.includes(ob) || ob.includes(oa))))
  );
}

function extractInstitutionPrefix(
  zoneName?: string,
  worldLore?: string,
  existingLocations: WorldLocation[] = []
): string | undefined {
  const candidatesText = [
    zoneName || '',
    ...existingLocations.map((l) => `${l.zoneName || ''} ${l.name || ''}`),
    (worldLore || '').slice(0, 1200),
  ].join(' ');

  const instRegex =
    /([\u4e00-\u9fa5A-Za-z]{2,8})(?:学院|大学|中学|高中|学园|学校|书院|私立|国际|集团|公司|宗|派|圣地)/g;
  let instMatch: RegExpExecArray | null;
  while ((instMatch = instRegex.exec(candidatesText)) !== null) {
    let stem = instMatch[1]
      .replace(/^.*?(?:发生在|坐落于|就读于|毕业于|位于|来到|走进|进入|前往|身处|住在|处于|属于|名为|叫做|称为|[在于为是的])/, '')
      .replace(/^(?:这所|那所|一所|某所|本市|当地|私立|公立|重点|名牌|知名|著名)+/, '')
      .trim();
    if (stem.length >= 2 && stem.length <= 6 && !/^(?:主活动|核心|某|这|那|普通|本地|市中心|大学|高中|初中|学生|学校|校园|女子|男子|贵族|著名)$/.test(stem)) {
      return stem;
    }
  }
  if (zoneName) {
    const cleanedZone = zoneName
      .replace(/(?:主活动校区|主活动生活圈|核心山门\/主城区|中央商务区|市中心商圈|远郊工业带|核心驻地与商区)$/, '')
      .replace(/(?:校区|商圈|园区|片区|区域|区)$/, '')
      .trim();
    if (cleanedZone.length >= 2 && cleanedZone.length <= 6 && !/^(?:主活动|核心|独立|未知)$/.test(cleanedZone)) {
      return cleanedZone;
    }
  }
  return undefined;
}

/**
 * Ensures any newly registered permanent location gets a distinctive prefix (owner / institution / custom brand)
 * and a clear semantic helper description while preserving the raw phrase as an alias for future lookup.
 */
export function ensureUniqueLocationNameAndDesc(opts: {
  rawName: string;
  aliases?: string[];
  description?: string;
  relativeRef?: string;
  zoneName?: string;
  existingLocations: WorldLocation[];
  knownCharacters?: Array<{ name: string; aliases?: string[]; relationship?: string }>;
  worldLore?: string;
  currentLocationName?: string;
}): {
  name: string;
  aliases: string[];
  description?: string;
} {
  const cleanName = String(opts.rawName || '').trim().replace(/^[【「『"'(（]+|[】」』"')）]+$/g, '').trim();
  const aliasSet = new Set<string>((opts.aliases || []).filter((a) => a && a.trim().length >= 2));
  let finalName = cleanName;
  let finalDesc = (opts.description || '').trim();

  const tokens = extractLocationIdentityTokens(
    cleanName,
    Array.from(aliasSet),
    finalDesc,
    opts.relativeRef || '',
    opts.knownCharacters || []
  );

  // Clean up vague event-time venue names like "周五晚宴现场" -> "<Host>宴会厅" or distinctive banquet hall
  const isEventVenueLabel = /(?:晚宴现场|宴会现场|酒会现场|活动现场)$/.test(cleanName);
  const needsPrefix = isGenericBareLocationName(cleanName) || isEventVenueLabel;

  if (needsPrefix) {
    const usedNames = new Set(opts.existingLocations.map((l) => normalizeLocationKey(l.name)));
    const coreNoun =
      VENUE_TYPE_RULES.find((r) => r.type === tokens.venueType)?.canonicalNoun ||
      cleanName.replace(GENERIC_DESCRIPTOR_PREFIXES, '') ||
      cleanName;

    let candidate = '';

    // 1. Personal / hosted venues: use owner name (e.g. "婉悦画室", "苏曼青宴会厅")
    if (
      tokens.owners.length > 0 &&
      ['art_studio', 'banquet_hall', 'villa_residence', 'office', 'clubhouse'].includes(tokens.venueType)
    ) {
      const owner = tokens.owners[0];
      const shortOwner =
        tokens.venueType === 'art_studio' && owner.length === 3 ? owner.slice(1) : owner;
      const targetNoun = tokens.venueType === 'banquet_hall' ? '宴会厅' : coreNoun;
      candidate = `${shortOwner}${targetNoun}`;
      if (!finalDesc) {
        if (tokens.venueType === 'art_studio') {
          finalDesc = tokens.roles.includes('姐姐')
            ? `姐姐（${owner}）用于作画的专属画室`
            : `${owner}用于作画的专属画室`;
        } else if (tokens.venueType === 'banquet_hall') {
          finalDesc = `${owner}请客举办晚宴的宴会厅`;
        } else {
          finalDesc = `${owner}相关的${targetNoun}`;
        }
      }
    }

    // 2. Campus / institutional buildings: attach institution prefix (e.g. "圣路易斯男生宿舍一号楼")
    if (
      !candidate &&
      ['dormitory', 'classroom', 'lab', 'canteen', 'library', 'playground', 'garden'].includes(tokens.venueType)
    ) {
      const inst = extractInstitutionPrefix(opts.zoneName, opts.worldLore, opts.existingLocations);
      if (inst && !cleanName.includes(inst)) {
        if (tokens.venueType === 'dormitory') {
          const genderPart = /女/.test(cleanName) ? '女生宿舍' : /男/.test(cleanName) ? '男生宿舍' : '学生宿舍';
          const numPart = /(?:\d+|[一二三四五])号楼/.test(cleanName) ? '' : '一号楼';
          candidate = `${inst}${genderPart}${numPart}`;
        } else {
          const stripped = cleanName.replace(/^(?:学校|校园|校内|学生)/, '');
          candidate = `${inst}${stripped || coreNoun}`;
        }
      }
    }

    // 3. Distinctive custom prefix from curated pool (e.g. "爱心咖啡厅") when no owner/institution applies
    if (!candidate) {
      const pool = CUSTOM_PREFIX_POOLS[tokens.venueType];
      if (pool && pool.length > 0) {
        const baseNoun = cleanName
          .replace(GENERIC_DESCRIPTOR_PREFIXES, '')
          .replace(/(?:现场|会场)$/, '厅') || coreNoun;
        const startIdx = stableHash(`${cleanName}#${opts.currentLocationName || ''}#${opts.existingLocations.length}`) % pool.length;
        for (let i = 0; i < pool.length; i++) {
          const prefix = pool[(startIdx + i) % pool.length];
          const tryName = `${prefix}${baseNoun}`;
          if (!usedNames.has(normalizeLocationKey(tryName))) {
            candidate = tryName;
            break;
          }
        }
      }
    }

    if (candidate && normalizeLocationKey(candidate) !== normalizeLocationKey(cleanName)) {
      aliasSet.add(cleanName);
      finalName = candidate;
    }
  }

  // Enrich helpful semantic description when missing
  if (!finalDesc) {
    if (tokens.venueType === 'art_studio') {
      finalDesc = tokens.roles.includes('姐姐')
        ? '姐姐用于作画的地方'
        : tokens.owners[0]
          ? `${tokens.owners[0]}用于作画的画室`
          : '用于绘画创作的画室';
    } else if (tokens.venueType === 'banquet_hall') {
      finalDesc = tokens.owners[0]
        ? `${tokens.owners[0]}请客举办晚宴的地方`
        : '举办正式晚宴与社交聚会的宴会厅';
    } else if (tokens.venueType === 'cafe' && opts.currentLocationName) {
      finalDesc = `位于${opts.currentLocationName}附近的特色咖啡厅`;
    } else if (tokens.venueType === 'dormitory') {
      finalDesc = '校内日常起居住宿的宿舍楼';
    }
  }

  aliasSet.delete(finalName);
  return {
    name: finalName,
    aliases: Array.from(aliasSet).slice(0, 12),
    description: finalDesc || undefined,
  };
}

export function distance2D(a?: Partial<Coords3D> | Point2D | null, b?: Partial<Coords3D> | Point2D | null): number {
  const ax = Number(a?.x) || 0;
  const ay = Number(a?.y) || 0;
  const bx = Number(b?.x) || 0;
  const by = Number(b?.y) || 0;
  return Math.hypot(ax - bx, ay - by);
}

export function distance3D(a?: Partial<Coords3D> | null, b?: Partial<Coords3D> | null): number {
  const ax = Number(a?.x) || 0;
  const ay = Number(a?.y) || 0;
  const az = Number(a?.z) || 0;
  const bx = Number(b?.x) || 0;
  const by = Number(b?.y) || 0;
  const bz = Number(b?.z) || 0;
  return Math.hypot(ax - bx, ay - by, az - bz);
}

export function formatDistanceMeters(meters: number): string {
  const m = Math.max(0, Math.round(meters));
  if (m < 1000) return `${m}m`;
  if (m < 10000) return `${(m / 1000).toFixed(2)}km`;
  if (m < 100000) return `${(m / 1000).toFixed(1)}km`;
  return `${Math.round(m / 1000).toLocaleString('en-US')}km`;
}

function formatAxisMeters(val: number, posLabel: string, negLabel: string, zeroLabel: string): string {
  if (val === 0) return zeroLabel;
  const dir = val > 0 ? posLabel : negLabel;
  const abs = Math.abs(val);
  if (abs < 10000) return `${dir}${abs}m`;
  if (abs < 100000) return `${dir}${(abs / 1000).toFixed(1)}km`;
  return `${dir}${Math.round(abs / 1000).toLocaleString('en-US')}km`;
}

export function formatCoords3D(coords?: Partial<Coords3D> | null): string {
  const x = Math.round(Number(coords?.x) || 0);
  const y = Math.round(Number(coords?.y) || 0);
  const z = Math.round((Number(coords?.z) || 0) * 10) / 10;
  const ew = formatAxisMeters(x, '东', '西', '原点X');
  const ns = formatAxisMeters(y, '北', '南', '原点Y');
  if (Math.abs(x) >= 10000 || Math.abs(y) >= 10000) {
    return `(${ew}·${ns}, Z:${z}m)`;
  }
  return `(${x}, ${y}, ${z}m｜${ew}·${ns})`;
}

export function parseChineseNumeral(raw: string): number | null {
  const trimmed = raw.trim();
  if (/^-?\d+(?:\.\d+)?$/.test(trimmed)) return Number(trimmed);
  const map: Record<string, number> = {
    零: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5,
    六: 6, 七: 7, 八: 8, 九: 9, 十: 10,
  };
  if (trimmed in map) return map[trimmed];
  const mTen = trimmed.match(/^十([一二三四五六七八九])$/);
  if (mTen) return 10 + map[mTen[1]];
  const mTens = trimmed.match(/^([二三四五六七八九])十([一二三四五六七八九])?$/);
  if (mTens) return map[mTens[1]] * 10 + (mTens[2] ? map[mTens[2]] : 0);
  return null;
}

export function parseFloorElevation(locationName: string, contextText: string = ''): { z?: number; floorLabel?: string } {
  const combined = `${locationName} ${contextText}`;
  const bMatch = combined.match(/(?:负|地下|B)([一二三四五\d]+)(?:楼|层|F)?/i);
  if (bMatch) {
    const lvl = parseChineseNumeral(bMatch[1]) ?? 1;
    return {
      z: -Math.max(1, Math.min(8, lvl)) * DEFAULT_FLOOR_HEIGHT_M,
      floorLabel: `B${Math.max(1, Math.min(8, lvl))}`,
    };
  }
  if (/地下车库|地下室|地牢|地下密室|负一层/.test(combined)) {
    return { z: -DEFAULT_FLOOR_HEIGHT_M, floorLabel: 'B1' };
  }
  if (/天台|楼顶|屋顶|顶层|顶楼/.test(locationName)) {
    return { z: 5 * DEFAULT_FLOOR_HEIGHT_M, floorLabel: '天台/顶楼' };
  }
  const fMatch = combined.match(/([一二三四五六七八九十\d]+)\s*(?:楼|层|F)\b/i)
    || locationName.match(/([一二三四五六七八九十\d]+)(?:楼|层|F)/i);
  if (fMatch) {
    const lvl = parseChineseNumeral(fMatch[1]);
    if (lvl && lvl >= 1 && lvl <= 80) {
      return {
        z: Math.round(((lvl - 1) * DEFAULT_FLOOR_HEIGHT_M) * 10) / 10,
        floorLabel: `${lvl}F`,
      };
    }
  }
  return {};
}

export function pointInPolygon(point: Point2D, polygon: Point2D[]): boolean {
  if (!Array.isArray(polygon) || polygon.length < 3) return false;
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const xi = polygon[i].x;
    const yi = polygon[i].y;
    const xj = polygon[j].x;
    const yj = polygon[j].y;
    const intersect =
      yi > point.y !== yj > point.y &&
      point.x < ((xj - xi) * (point.y - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/**
 * Builds a smooth 2D closed-curve polygon (10 control vertices) enclosing center & memberPoints.
 */
export function buildSmoothClosedPolygon(
  center: Point2D,
  radiusMeters: number,
  memberPoints: Point2D[] = [],
  seedStr: string = 'zone'
): Point2D[] {
  const vertexCount = 10;
  const minRadius = Math.max(45, radiusMeters);
  const points: Point2D[] = [];

  for (let i = 0; i < vertexCount; i++) {
    const angle = (i / vertexCount) * Math.PI * 2;
    const dirX = Math.cos(angle);
    const dirY = Math.sin(angle);
    // Slight organic undulation (0.94 ~ 1.12) so zones look like real organic district boundaries
    const wobble = 0.94 + seededFloat(seedStr, i + 11) * 0.18;
    let r = minRadius * wobble;

    // Expand radially along this vertex direction if any member point lies close/outside
    for (const mp of memberPoints) {
      const dx = mp.x - center.x;
      const dy = mp.y - center.y;
      const dist = Math.hypot(dx, dy);
      if (dist <= 1) continue;
      const dot = (dx * dirX + dy * dirY) / dist;
      if (dot > 0.35) {
        const needed = dist * (1.18 + (1 - dot) * 0.25) + 28;
        if (needed > r) r = needed;
      }
    }

    points.push({
      x: Math.round(center.x + dirX * r),
      y: Math.round(center.y + dirY * r),
    });
  }

  return points;
}

/**
 * Generates an SVG closed smooth cubic-bezier path using Catmull-Rom spline interpolation.
 * Note: invertY = true maps +Y (North) to SVG -Y (Up).
 */
export function catmullRomClosedSvgPath(points: Point2D[], invertY: boolean = true): string {
  if (!Array.isArray(points) || points.length < 3) return '';
  const n = points.length;
  const mapY = (y: number) => (invertY ? -y : y);
  const pts = points.map((p) => ({ x: p.x, y: mapY(p.y) }));

  let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  const tension = 6; // standard Catmull-Rom tension divisor
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const p3 = pts[(i + 2) % n];

    const cp1x = p1.x + (p2.x - p0.x) / tension;
    const cp1y = p1.y + (p2.y - p0.y) / tension;
    const cp2x = p2.x - (p3.x - p1.x) / tension;
    const cp2y = p2.y - (p3.y - p1.y) / tension;

    d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
  }
  return `${d} Z`;
}

export function ensureZoneEnclosesLocations(
  zones: WorldZone[],
  locations: WorldLocation[]
): WorldZone[] {
  return zones.map((zone) => {
    const members = locations.filter(
      (loc) =>
        loc.zoneId === zone.id ||
        (zone.name && loc.zoneName && normalizeLocationKey(loc.zoneName) === normalizeLocationKey(zone.name))
    );
    if (members.length === 0) {
      const poly =
        Array.isArray(zone.boundaryPolygon) && zone.boundaryPolygon.length >= 6
          ? zone.boundaryPolygon
          : buildSmoothClosedPolygon(zone.center, zone.radiusMeters || 180, [], zone.id || zone.name);
      return { ...zone, boundaryPolygon: poly };
    }

    const memberPts = members.map((m) => ({ x: m.coords.x, y: m.coords.y }));
    const existingPoly = Array.isArray(zone.boundaryPolygon) && zone.boundaryPolygon.length >= 6
      ? zone.boundaryPolygon
      : null;

    let maxDist = zone.radiusMeters || 150;
    let sumX = 0;
    let sumY = 0;
    for (const p of memberPts) {
      sumX += p.x;
      sumY += p.y;
    }
    const centroid = {
      x: members.length >= 2 ? Math.round((zone.center.x * 0.55) + (sumX / members.length) * 0.45) : zone.center.x,
      y: members.length >= 2 ? Math.round((zone.center.y * 0.55) + (sumY / members.length) * 0.45) : zone.center.y,
    };

    const allInsideExisting = existingPoly
      ? memberPts.every((p) => pointInPolygon(p, existingPoly))
      : false;

    for (const p of memberPts) {
      const d = distance2D(centroid, p) + 35;
      if (d > maxDist) maxDist = d;
    }

    if (allInsideExisting && existingPoly) {
      return {
        ...zone,
        radiusMeters: Math.max(zone.radiusMeters || 120, Math.round(maxDist)),
        boundaryPolygon: existingPoly,
      };
    }

    return {
      ...zone,
      center: zone.center,
      radiusMeters: Math.round(maxDist),
      boundaryPolygon: buildSmoothClosedPolygon(zone.center, maxDist, memberPts, zone.id || zone.name),
    };
  });
}

export interface ResolveRegistryContext {
  zoneHint?: string;
  cityHint?: string;
  description?: string;
  relativeRef?: string;
  currentCoords?: Coords3D;
  protagonistName?: string;
  knownCharacters?: Array<{ name: string; aliases?: string[]; relationship?: string }>;
}

export function resolveLocationInRegistry(
  locations: WorldLocation[],
  rawName: string,
  zoneHintOrCtx?: string | ResolveRegistryContext
): WorldLocation | undefined {
  if (!rawName || !Array.isArray(locations) || locations.length === 0) return undefined;
  const ctx: ResolveRegistryContext =
    typeof zoneHintOrCtx === 'string'
      ? { zoneHint: zoneHintOrCtx }
      : (zoneHintOrCtx || {});

  const cleanName = String(rawName).trim();
  const normTarget = normalizeLocationKey(cleanName);
  const softTarget = normalizeSoftLocationKey(cleanName);
  const normZone = normalizeLocationKey(ctx.zoneHint);
  const knownCities = Array.from(new Set(locations.map((l) => l.city).filter(Boolean) as string[]));
  const targetCity = ctx.cityHint || extractCityHintFromText(`${cleanName} ${ctx.zoneHint || ''}`, knownCities);
  if (!normTarget) return undefined;

  // 0. Generic Home Reference ("家" / "家里" / "家中" / "回家") MUST resolve to the real registered residence
  // (e.g. "秦氏豪宅" / "大理镇南王府") instead of matching a bogus bare "家" pin or creating a duplicate near school!
  if (isGenericHomeReference(cleanName)) {
    const canonicalHome = findProtagonistHomeLocation(locations, {
      protagonistName: ctx.protagonistName,
      knownCharacters: ctx.knownCharacters,
    });
    if (canonicalHome && (!isGenericHomeReference(canonicalHome.name) || !isSchoolOrCampusText(canonicalHome.zoneName))) {
      return canonicalHome;
    }
  }

  // 1. Exact ID or normalized exact Name match
  for (const loc of locations) {
    if (!loc) continue;
    if (loc.id === cleanName || normalizeLocationKey(loc.name) === normTarget) {
      return loc;
    }
  }

  // 2. Exact Alias match (guarded by city conflict check when explicit city is provided)
  for (const loc of locations) {
    if (!loc?.aliases?.length) continue;
    if (hasConflictingDistinctCities(targetCity, loc.city)) continue;
    if (loc.aliases.some((a) => normalizeLocationKey(a) === normTarget)) {
      return loc;
    }
  }

  // 3. Soft location key match (e.g. "市中心图书馆内" -> "市中心图书馆", keeping distinct floors/rooms & cities separate)
  if (softTarget && softTarget.length >= 2) {
    for (const loc of locations) {
      if (hasConflictingDistinctCities(targetCity, loc.city)) continue;
      const locSoft = normalizeSoftLocationKey(loc.name);
      if (locSoft === softTarget && !hasConflictingFloorOrRoom(normTarget, normalizeLocationKey(loc.name))) {
        return loc;
      }
      if (loc.aliases?.some((a) => normalizeSoftLocationKey(a) === softTarget && !hasConflictingFloorOrRoom(normTarget, normalizeLocationKey(a)))) {
        return loc;
      }
    }
  }

  // 4. Zone-prefixed or high-overlap substring match e.g. "学校·实验楼" or "圣樱学院操场"
  if (normTarget.length >= 3) {
    const candidates: Array<{ loc: WorldLocation; score: number }> = [];
    for (const loc of locations) {
      const locKey = normalizeLocationKey(loc.name);
      const zKey = normalizeLocationKey(loc.zoneName);
      if (!locKey) continue;
      if (hasConflictingFloorOrRoom(normTarget, locKey)) continue;
      if (hasConflictingDistinctCities(targetCity, loc.city)) continue;
      if (hasConflictingDistinctProperSite(cleanName, loc.name)) continue;

      if (zKey && normTarget === `${zKey}${locKey}`) {
        return loc;
      }
      if (zKey && normTarget.includes(zKey) && normTarget.includes(locKey)) {
        candidates.push({ loc, score: locKey.length + zKey.length + 10 });
        continue;
      }
      if (locKey.length >= 4 && (normTarget.includes(locKey) || locKey.includes(normTarget))) {
        const zoneBoost = normZone && zKey === normZone ? 8 : 0;
        const lengthRatio = Math.min(locKey.length, normTarget.length) / Math.max(locKey.length, normTarget.length);
        if (lengthRatio >= 0.58 || (zoneBoost > 0 && lengthRatio >= 0.46)) {
          candidates.push({ loc, score: Math.min(locKey.length, normTarget.length) + zoneBoost });
        }
      }
    }
    if (candidates.length > 0) {
      candidates.sort((a, b) => b.score - a.score);
      return candidates[0].loc;
    }
  }

  // 5. Semantic Identity Match (Name + Aliases + Description + Owner/Role + VenueType)
  // Strictly guarded against collapsing distinct named sites or cross-city locations in grand worlds!
  const targetTokens = extractLocationIdentityTokens(
    cleanName,
    [],
    ctx.description || '',
    ctx.relativeRef || '',
    ctx.knownCharacters || []
  );

  if (targetTokens.venueType !== 'other') {
    const targetIsBare = isGenericBareLocationName(cleanName) || /(?:现场|会场)$/.test(cleanName);
    const sameTypeLocs = locations.filter((loc) => {
      if (!loc?.name) return false;
      if (hasConflictingFloorOrRoom(normTarget, normalizeLocationKey(loc.name))) return false;
      if (hasConflictingDistinctCities(targetCity, loc.city)) return false;
      if (hasConflictingDistinctProperSite(cleanName, loc.name)) return false;
      const locTokens = extractLocationIdentityTokens(
        loc.name,
        loc.aliases || [],
        loc.description || '',
        loc.relativeRef || '',
        ctx.knownCharacters || []
      );
      return locTokens.venueType === targetTokens.venueType;
    });

    if (sameTypeLocs.length > 0) {
      const scored: Array<{ loc: WorldLocation; score: number }> = [];
      for (const loc of sameTypeLocs) {
        const locTokens = extractLocationIdentityTokens(
          loc.name,
          loc.aliases || [],
          loc.description || '',
          loc.relativeRef || '',
          ctx.knownCharacters || []
        );
        // Never collapse two venues explicitly owned by two different named characters
        if (hasConflictingDistinctOwners(targetTokens, locTokens)) continue;

        const locIsBare = isGenericBareLocationName(loc.name) || /(?:现场|会场)$/.test(loc.name);
        const sharedOwner = hasSharedOwnerOrRole(targetTokens, locTokens);

        // If BOTH names are specific proper names (neither is bare generic like "画室"/"晚宴现场"),
        // never merge unless they share the same owner AND are physically close (or no conflicting coords).
        if (!targetIsBare && !locIsBare) {
          const farApart = ctx.currentCoords && distance2D(ctx.currentCoords, loc.coords) > 800;
          if (!sharedOwner || farApart) continue;
        }

        let score = 0;
        if (sharedOwner) score += 45;

        // Description/alias cross-mention
        const locDescNorm = normalizeLocationKey(`${loc.description || ''} ${(loc.aliases || []).join(' ')}`);
        if (softTarget.length >= 2 && locDescNorm.includes(softTarget)) score += 20;

        // Shared event keywords (e.g. "晚宴", "周五", "请客", "作画")
        const sharedEvents = targetTokens.eventKeywords.filter((k) => locTokens.eventKeywords.includes(k));
        if (sharedEvents.length > 0) score += sharedEvents.length * 14;

        // Same zone or nearby coordinates
        const zKey = normalizeLocationKey(loc.zoneName);
        if (normZone && zKey && normZone === zKey) score += 12;
        if (ctx.currentCoords && distance2D(ctx.currentCoords, loc.coords) <= 320) score += 10;

        // Bare generic name ("画室", "宴会厅", "周五晚宴现场", "宿舍", "咖啡厅") resolves to existing venue of same type
        if (targetIsBare || locIsBare) {
          if (sameTypeLocs.length === 1) {
            score += 24;
          } else if (sharedOwner || sharedEvents.length > 0 || (ctx.currentCoords && distance2D(ctx.currentCoords, loc.coords) <= 350)) {
            score += 18;
          } else if (targetTokens.venueType === 'art_studio' || targetTokens.venueType === 'banquet_hall' || targetTokens.venueType === 'dormitory') {
            score += 14;
          }
        }

        // Minimum confidence gate: require strong semantic match (>= 22)
        if (score >= 22) {
          scored.push({ loc, score });
        }
      }

      if (scored.length > 0) {
        scored.sort((a, b) => b.score - a.score);
        return scored[0].loc;
      }
    }
  }

  return undefined;
}

export function resolveZoneInRegistry(
  zones: WorldZone[],
  zoneName?: string
): WorldZone | undefined {
  if (!zoneName || !Array.isArray(zones) || zones.length === 0) return undefined;
  const norm = normalizeLocationKey(zoneName);
  if (!norm) return undefined;
  for (const z of zones) {
    if (z.id === zoneName || normalizeLocationKey(z.name) === norm) return z;
  }
  for (const z of zones) {
    const zNorm = normalizeLocationKey(z.name);
    if (zNorm.length >= 2 && (norm.includes(zNorm) || zNorm.includes(norm))) return z;
  }
  return undefined;
}

function parseExplicitDistanceMeters(text: string): number | undefined {
  const kmMatch = text.match(/(\d+(?:\.\d+)?)\s*(?:公里|千米|km)\b/i);
  if (kmMatch) return Math.round(Number(kmMatch[1]) * 1000);

  const liMatch = text.match(/(\d+(?:\.\d+)?)\s*里(?:地|路|外|之遥)?/);
  if (liMatch) return Math.round(Number(liMatch[1]) * 500);

  const mMatch = text.match(/(\d+(?:\.\d+)?)\s*(?:米|公尺|m)(?![a-z])/i);
  if (mMatch) return Math.round(Number(mMatch[1]));

  if (/上千里|数千里|千里之外/.test(text)) return 650000;
  if (/几百公里|数百公里/.test(text)) return 380000;
  if (/几百里|数百里/.test(text)) return 180000;
  if (/几十公里|数十公里/.test(text)) return 42000;
  if (/几十里|数十里/.test(text)) return 22000;
  if (/十几公里/.test(text)) return 16000;
  if (/几里|数里/.test(text)) return 2500;
  if (/几十米|数十米|几十步|一街之隔|马路对面|街对面|对面/.test(text)) return 45;
  if (/十几米|十来米|几步|隔壁|紧挨着|旁边的|一侧/.test(text)) return 22;
  if (/几百米|数百米/.test(text)) return 320;
  if (/一两公里|一两千米/.test(text)) return 1500;
  if (/几公里|数公里/.test(text)) return 3500;
  if (/远郊|郊外工厂|郊区/.test(text)) return 16000;
  return undefined;
}

function extractDirectionVector(text: string): { dx: number; dy: number } | null {
  let dx = 0;
  let dy = 0;
  if (/东北/.test(text)) return { dx: 0.707, dy: 0.707 };
  if (/西北/.test(text)) return { dx: -0.707, dy: 0.707 };
  if (/东南/.test(text)) return { dx: 0.707, dy: -0.707 };
  if (/西南/.test(text)) return { dx: -0.707, dy: -0.707 };

  if (/(?:向北|朝北|北面|北边|北侧|以北|正北|北门|北部)/.test(text)) dy += 1;
  if (/(?:向南|朝南|南面|南边|南侧|以南|正南|南门|南部)/.test(text)) dy -= 1;
  if (/(?:向东|朝东|东面|东边|东侧|以东|正东|东门|东部)/.test(text)) dx += 1;
  if (/(?:向西|朝西|西面|西边|西侧|以西|正西|西门|西部)/.test(text)) dx -= 1;

  if (dx === 0 && dy === 0) return null;
  const len = Math.hypot(dx, dy) || 1;
  return { dx: dx / len, dy: dy / len };
}

export function parseRelativeSpatialCue(
  text: string,
  existingLocations: WorldLocation[],
  existingZones: WorldZone[],
  currentCoords: Coords3D = { x: 0, y: 0, z: 0 }
): RelativeCueMatch {
  const cleanText = String(text || '').trim();
  if (!cleanText) return {};

  const floorInfo = parseFloorElevation(cleanText);
  const explicitDist = parseExplicitDistanceMeters(cleanText);
  const dirVec = extractDirectionVector(cleanText);

  // Find longest matching known anchor location or zone mentioned inside relative cue
  let anchorLocation: WorldLocation | undefined;
  let bestLocLen = 0;
  for (const loc of existingLocations) {
    if (!loc?.name) continue;
    const candidates = [loc.name, ...(loc.aliases || [])];
    for (const c of candidates) {
      if (c.length >= 2 && cleanText.includes(c) && c.length > bestLocLen) {
        anchorLocation = loc;
        bestLocLen = c.length;
      }
    }
  }

  let anchorZone: WorldZone | undefined;
  let bestZoneLen = 0;
  for (const z of existingZones) {
    if (z?.name && z.name.length >= 2 && cleanText.includes(z.name) && z.name.length > bestZoneLen) {
      anchorZone = z;
      bestZoneLen = z.name.length;
    }
  }

  const anchorCoords: Coords3D | undefined = anchorLocation
    ? { ...anchorLocation.coords }
    : anchorZone
      ? { x: anchorZone.center.x, y: anchorZone.center.y, z: 0 }
      : undefined;

  // Same building multi-floor placement if "X的Y楼/天台" without horizontal offset
  if (anchorLocation && floorInfo.z !== undefined && !explicitDist && !dirVec && !/对面|隔壁|旁/.test(cleanText)) {
    return {
      anchorLocation,
      anchorZone,
      anchorCoords,
      floorZ: floorInfo.z,
      floorLabel: floorInfo.floorLabel,
      suggestedCoords: {
        x: anchorLocation.coords.x,
        y: anchorLocation.coords.y,
        z: floorInfo.z,
      },
      reason: `位于「${anchorLocation.name}」垂直楼层 (${floorInfo.floorLabel || `${floorInfo.z}m`})`,
    };
  }

  const base = anchorCoords || currentCoords;
  if (explicitDist !== undefined || dirVec || anchorLocation || /对面|隔壁|旁|附近/.test(cleanText)) {
    const dist = explicitDist ?? (/对面|隔壁|旁/.test(cleanText) ? 45 : 180);
    const angle = seededFloat(cleanText, 7) * Math.PI * 2;
    const vx = dirVec ? dirVec.dx : Math.cos(angle);
    const vy = dirVec ? dirVec.dy : Math.sin(angle);
    const zVal = floorInfo.z ?? (anchorLocation ? 0 : base.z ?? 0);

    return {
      anchorLocation,
      anchorZone,
      anchorCoords,
      explicitDistanceMeters: dist,
      floorZ: floorInfo.z,
      floorLabel: floorInfo.floorLabel,
      suggestedCoords: {
        x: Math.round(base.x + vx * dist),
        y: Math.round(base.y + vy * dist),
        z: zVal,
      },
      reason: anchorLocation
        ? `依据「${anchorLocation.name}」推算偏移约${dist}m`
        : `依据相对方位推算偏移约${dist}m`,
    };
  }

  return {
    floorZ: floorInfo.z,
    floorLabel: floorInfo.floorLabel,
  };
}

function inferScaleBandMeters(
  name: string,
  zoneName?: string,
  category?: string,
  worldScale: WorldScale = 'local'
): { minR: number; maxR: number } {
  const txt = `${name} ${zoneName || ''} ${category || ''}`;
  if (worldScale === 'grand_world') {
    if (/(?:卧房|卧室|书房|正堂|偏厅|后院|静苑|居院|藏书阁|藏经阁|厢房|冰窖|枯井|后山|前庭|偏殿|禅房)/.test(txt)) {
      return { minR: 28, maxR: 110 };
    }
    if (/(?:皇宫|王府|寺|观|酒楼|客栈|坊市|市集|城内|城西|城东|城南|城北|街道|书院|衙门)/.test(txt)) {
      return { minR: 1200, maxR: 8500 };
    }
    if (/(?:山谷|山庄|幽谷|山峰|险峰|古刹|林|湖|郊外|城外|寨|庄)/.test(txt)) {
      return { minR: 18000, maxR: 75000 };
    }
    if (/(?:外邦|异国|边关|关隘|塞外|北疆|西域|中原|江南|辽|西夏|吐蕃|跨省|跨州|千里|极北|极西|东海|魔域|仙域|秘境)/.test(txt)) {
      return { minR: 280000, maxR: 1400000 };
    }
    return { minR: 80000, maxR: 420000 };
  }
  if (/郊区|远郊|郊外|工厂|荒野|港口|码头|机场|车站|高铁站|火车站|高速|山区|山林|森林|矿场|基地外围|秘密仓库|废弃/.test(txt)) {
    return { minR: 9500, maxR: 26000 };
  }
  if (/市中心|商业街|cbd|广场|金融|大厦|医院|警局|法院|公园|步行街|市政府|图书馆|酒店|会所|俱乐部|体育馆|美术馆/.test(txt)) {
    return { minR: 1600, maxR: 5400 };
  }
  if (/校园|学校|学院|教学楼|实验楼|操场|运动场|食堂|宿舍|花园|大门|教室|图书馆|社团|医务室|小卖部|网吧|巷|家中|家里|公寓|小区/.test(txt)) {
    return { minR: 28, maxR: 220 };
  }
  return { minR: 800, maxR: 3500 };
}

function avoidExact2DCollision(
  candidate: Coords3D,
  existingLocations: WorldLocation[],
  allowSameXYDifferentFloor: boolean,
  seedKey: string,
  targetMeta?: { city?: string; zoneId?: string; zoneName?: string; worldScale?: WorldScale }
): Coords3D {
  let x = Math.round(candidate.x);
  let y = Math.round(candidate.y);
  const z = Math.round((candidate.z || 0) * 10) / 10;

  for (let attempt = 0; attempt < 18; attempt++) {
    const conflict = existingLocations.find((loc) => {
      const d2 = distance2D({ x, y }, loc.coords);
      // Cross-city distinct locations in a grand world must NEVER overlap or sit side-by-side!
      const diffCity = hasConflictingDistinctCities(targetMeta?.city, loc.city);
      if (diffCity && d2 < 35000) return true;

      // Distinct zones inside the same city should keep clear separation (>= 180m) unless same compound
      const sameZone =
        (targetMeta?.zoneId && loc.zoneId && targetMeta.zoneId === loc.zoneId) ||
        (targetMeta?.zoneName && loc.zoneName && normalizeLocationKey(targetMeta.zoneName) === normalizeLocationKey(loc.zoneName));
      const minDist = sameZone ? 24 : (targetMeta?.worldScale === 'grand_world' ? 120 : 22);

      if (d2 >= minDist) return false;
      if (allowSameXYDifferentFloor && Math.abs((loc.coords.z || 0) - z) >= 2.5) {
        return false;
      }
      return true;
    });
    if (!conflict) break;
    const diffCity = hasConflictingDistinctCities(targetMeta?.city, conflict.city);
    const angle = (attempt * 1.15) + seededFloat(seedKey, attempt) * Math.PI * 2;
    const nudge = diffCity
      ? (120000 + attempt * 65000)
      : (32 + attempt * 22);
    x = Math.round(x + Math.cos(angle) * nudge);
    y = Math.round(y + Math.sin(angle) * nudge);
  }
  return { x, y, z };
}

export interface ResolveLocationOptions {
  zones: WorldZone[];
  locations: WorldLocation[];
  name: string;
  aliases?: string[];
  city?: string;
  region?: string;
  parentLocationId?: string;
  zoneName?: string;
  category?: WorldLocation['category'];
  description?: string;
  relativeRef?: string;
  coordsHint?: Partial<Coords3D>;
  floorLabel?: string;
  isOwnedBase?: boolean;
  isSpawnOrigin?: boolean;
  currentCoords?: Coords3D;
  currentLocationName?: string;
  currentDay?: number;
  protagonistName?: string;
  knownCharacters?: Array<{ name: string; aliases?: string[]; relationship?: string }>;
  worldLore?: string;
  worldScale?: WorldScale;
  preferProximity?: boolean;
  allowTransient?: boolean;
}

const EXPLICIT_FAR_LOCATION_REGEX =
  /(?:郊区|远郊|郊外|工厂|荒野|港口|码头|机场|高铁站|火车站|高速|山区|山林|森林|矿场|秘境|外市|跨城|异国|海外|废弃仓库|边关|关隘|塞外|北疆|西域|中原|江南|契丹|西夏|大辽|吐蕃|千里|百里)/;

export function resolveOrCreateLocation(opts: ResolveLocationOptions): {
  location: WorldLocation;
  zones: WorldZone[];
  locations: WorldLocation[];
  created: boolean;
  isTransient?: boolean;
} {
  const rawName = String(opts.name || '').trim() || '未知地点';
  const cleanName = rawName.replace(/^[【「『]+|[】」』]+$/g, '').trim();
  let zones = [...(opts.zones || [])];
  let locations = [...(opts.locations || [])];
  const isHomeRef = isGenericHomeReference(cleanName);

  const worldScale = detectWorldScale(opts.worldLore, locations, zones, opts.worldScale);
  const existingCities = Array.from(
    new Set([
      ...locations.map((l) => l.city),
      ...zones.map((z) => z.city),
    ].filter(Boolean) as string[])
  );
  const inferredCity =
    (opts.city && opts.city.trim()) ||
    extractCityHintFromText(`${cleanName} ${opts.zoneName || ''} ${opts.relativeRef || ''}`, existingCities);

  // 1. Semantic + Exact + Alias + Description lookup against existing registry
  const existing = resolveLocationInRegistry(locations, cleanName, {
    zoneHint: opts.zoneName,
    cityHint: inferredCity,
    description: opts.description,
    relativeRef: opts.relativeRef,
    currentCoords: opts.currentCoords,
    protagonistName: opts.protagonistName,
    knownCharacters: opts.knownCharacters,
  });
  if (existing) {
    const mergedAliases = Array.from(
      new Set([
        ...(existing.aliases || []),
        ...(opts.aliases || []),
        ...(cleanName !== existing.name ? [cleanName] : []),
      ].filter(Boolean))
    ).slice(0, 12);

    // Upgrade existing bare generic name if the new input provides a clearer specific name
    const shouldUpgradeName =
      !existing.isSpawnOrigin &&
      (isGenericBareLocationName(existing.name) || /(?:现场|会场)$/.test(existing.name)) &&
      !isGenericBareLocationName(cleanName) &&
      !/(?:现场|会场)$/.test(cleanName);

    const nextName = shouldUpgradeName ? cleanName : existing.name;
    const finalAliases = Array.from(
      new Set([
        ...mergedAliases,
        ...(shouldUpgradeName ? [existing.name] : []),
      ].filter((a) => a && a !== nextName))
    ).slice(0, 12);

    let nextDesc = existing.description || '';
    if (opts.description && opts.description.trim()) {
      const incDesc = opts.description.trim();
      if (!nextDesc) {
        nextDesc = incDesc;
      } else if (!nextDesc.includes(incDesc) && !incDesc.includes(nextDesc) && nextDesc.length < 70) {
        nextDesc = `${nextDesc}；${incDesc}`;
      } else if (incDesc.length > nextDesc.length) {
        nextDesc = incDesc;
      }
    }

    const updatedLoc: WorldLocation = {
      ...existing,
      name: nextName,
      aliases: finalAliases.length > 0 ? finalAliases : existing.aliases,
      city: existing.city || inferredCity,
      region: existing.region || opts.region,
      parentLocationId: existing.parentLocationId || opts.parentLocationId,
      description: nextDesc || existing.description,
      isOwnedBase: opts.isOwnedBase ?? existing.isOwnedBase,
      category: opts.isOwnedBase ? 'base' : (existing.category || opts.category),
      floorLabel: opts.floorLabel || existing.floorLabel,
    };

    locations = locations.map((l) => (l.id === existing.id ? updatedLoc : l));
    return { location: updatedLoc, zones, locations, created: false };
  }

  // 2. Filter transient process-only roads / vehicle interiors (e.g. "雨中的街道", "回家的路上", "车内")
  if (
    !opts.isSpawnOrigin &&
    !opts.isOwnedBase &&
    !opts.allowTransient &&
    isTransientTransitLocation(cleanName, opts.description, opts.relativeRef)
  ) {
    const cue = parseRelativeSpatialCue(
      [opts.relativeRef, cleanName].filter(Boolean).join(' '),
      locations,
      zones,
      opts.currentCoords || { x: 0, y: 0, z: 0 }
    );
    const ephemeralCoords: Coords3D = cue.suggestedCoords || opts.currentCoords || { x: 0, y: 0, z: 0 };
    const ephemeralLoc: WorldLocation = {
      id: `transient_${stableHash(cleanName).toString(36)}`,
      name: cleanName,
      aliases: [],
      coords: ephemeralCoords,
      category: 'transit',
      description: '临时经过的路段/行程状态（不作为永久地图地标收录）',
    };
    return {
      location: ephemeralLoc,
      zones,
      locations,
      created: false,
      isTransient: true,
    };
  }

  // 3. Determine zone & relative cue
  let matchedZone = resolveZoneInRegistry(zones, opts.zoneName);
  const cueText = [opts.relativeRef, opts.floorLabel, opts.description, cleanName].filter(Boolean).join(' ');
  const cue = parseRelativeSpatialCue(cueText, locations, zones, opts.currentCoords || { x: 0, y: 0, z: 0 });
  if (!matchedZone && cue.anchorZone) {
    matchedZone = cue.anchorZone;
  } else if (!matchedZone && cue.anchorLocation?.zoneId) {
    matchedZone = zones.find((z) => z.id === cue.anchorLocation?.zoneId);
  }

  // 4. Enforce distinctive prefix naming & semantic helper description
  // For generic home references with no existing residence on the map, never create a bare "家" (and never place it in a school zone!)
  let namingInput = cleanName;
  let namingAliases = [...(opts.aliases || [])];
  let namingDesc = opts.description || '';
  if (isHomeRef) {
    const pName = String(opts.protagonistName || '').trim();
    const pSurname = pName.length >= 2 && /^[\u4e00-\u9fa5]/.test(pName) ? pName.slice(0, 1) : '';
    namingInput = pSurname ? `${pSurname}氏住宅` : (pName ? `${pName}的住所` : '翠微住宅');
    namingAliases = Array.from(new Set([...namingAliases, '家', '家里', '家中', cleanName]));
    if (!namingDesc) namingDesc = '主角日常居住的家';
    if (matchedZone && isSchoolOrCampusText(matchedZone.name)) {
      matchedZone = zones.find((z) => /(?:住宅|居住|别墅|豪宅|生活|小区|社区|家园)/.test(z.name)) || undefined;
    }
  }

  const enrichedNaming = ensureUniqueLocationNameAndDesc({
    rawName: namingInput,
    aliases: namingAliases,
    description: namingDesc,
    relativeRef: opts.relativeRef,
    zoneName: matchedZone?.name || (isHomeRef && isSchoolOrCampusText(opts.zoneName) ? undefined : opts.zoneName),
    existingLocations: locations,
    knownCharacters: opts.knownCharacters,
    worldLore: opts.worldLore,
    currentLocationName: opts.currentLocationName,
  });
  const finalName = enrichedNaming.name;

  // Double-check if enriched name now matches an existing location
  const postEnrichMatch = resolveLocationInRegistry(locations, finalName, {
    zoneHint: matchedZone?.name || opts.zoneName,
    cityHint: inferredCity || matchedZone?.city,
    description: enrichedNaming.description,
    relativeRef: opts.relativeRef,
    currentCoords: opts.currentCoords,
    protagonistName: opts.protagonistName,
    knownCharacters: opts.knownCharacters,
  });
  if (postEnrichMatch) {
    const mergedAliases = Array.from(
      new Set([
        ...(postEnrichMatch.aliases || []),
        ...enrichedNaming.aliases,
        ...(cleanName !== postEnrichMatch.name ? [cleanName] : []),
      ].filter((a) => a && a !== postEnrichMatch.name))
    ).slice(0, 12);
    const updatedLoc: WorldLocation = {
      ...postEnrichMatch,
      aliases: mergedAliases,
      city: postEnrichMatch.city || inferredCity || matchedZone?.city,
      region: postEnrichMatch.region || opts.region || matchedZone?.region,
      description: postEnrichMatch.description || enrichedNaming.description,
    };
    locations = locations.map((l) => (l.id === postEnrichMatch.id ? updatedLoc : l));
    return { location: updatedLoc, zones, locations, created: false };
  }

  const resolvedCity = inferredCity || matchedZone?.city || cue.anchorLocation?.city;
  const resolvedRegion = opts.region || matchedZone?.region || cue.anchorLocation?.region;
  const currentLocObj = opts.currentLocationName
    ? resolveLocationInRegistry(locations, opts.currentLocationName, { knownCharacters: opts.knownCharacters })
    : (opts.currentCoords
        ? locations.find((l) => distance2D(opts.currentCoords!, l.coords) <= 500)
        : undefined);
  const currentCity =
    currentLocObj?.city ||
    (opts.currentCoords
      ? zones.find((z) => z.city && distance2D(opts.currentCoords!, z.center) <= (z.radiusMeters || 300) * 1.6)?.city
      : undefined);
  const isDifferentCityFromCurrent = hasConflictingDistinctCities(resolvedCity, currentCity);

  // If the target belongs to an already-known city, gather its city cluster
  const sameCityLocations = resolvedCity
    ? locations.filter((l) => l.city && !hasConflictingDistinctCities(l.city, resolvedCity))
    : [];

  const floorFromName = parseFloorElevation(finalName, [opts.floorLabel, opts.relativeRef, enrichedNaming.description].filter(Boolean).join(' '));
  let coords: Coords3D;

  const hasValidNonOriginHint =
    opts.coordsHint &&
    typeof opts.coordsHint.x === 'number' &&
    typeof opts.coordsHint.y === 'number' &&
    Number.isFinite(opts.coordsHint.x) &&
    Number.isFinite(opts.coordsHint.y) &&
    !(opts.coordsHint.x === 0 && opts.coordsHint.y === 0 && !opts.isSpawnOrigin);

  const isExplicitlyFar =
    EXPLICIT_FAR_LOCATION_REGEX.test(`${finalName} ${opts.zoneName || ''} ${opts.relativeRef || ''}`) ||
    isDifferentCityFromCurrent;
  // Never place a residence/home near a school/campus via proximity!
  const currentAnchorInSchool =
    Boolean(opts.currentCoords) &&
    (isSchoolOrCampusText(opts.currentLocationName) ||
      zones.some(
        (z) =>
          isSchoolOrCampusText(z.name) &&
          distance2D(opts.currentCoords!, z.center) <= (z.radiusMeters || 240) * 1.4
      ));
  const isResidenceTarget = isHomeRef || detectVenueType(finalName) === 'villa_residence' || opts.category === 'residential' || Boolean(opts.isOwnedBase);
  const useProximity =
    opts.preferProximity !== false &&
    Boolean(opts.currentCoords) &&
    !opts.isSpawnOrigin &&
    !isExplicitlyFar &&
    !isDifferentCityFromCurrent &&
    !(isResidenceTarget && currentAnchorInSchool);

  if (opts.isSpawnOrigin) {
    coords = { x: 0, y: 0, z: floorFromName.z ?? 0 };
  } else if (cue.suggestedCoords) {
    coords = cue.suggestedCoords;
  } else if (hasValidNonOriginHint && opts.coordsHint) {
    coords = {
      x: Math.round(opts.coordsHint.x!),
      y: Math.round(opts.coordsHint.y!),
      z: typeof opts.coordsHint.z === 'number' && Number.isFinite(opts.coordsHint.z)
        ? opts.coordsHint.z
        : (floorFromName.z ?? 0),
    };
  } else if (matchedZone && !hasConflictingDistinctCities(resolvedCity, matchedZone.city)) {
    const rMax = Math.max(45, (matchedZone.radiusMeters || 180) * 0.72);
    const rMin = Math.min(28, rMax * 0.25);
    const angle = seededFloat(finalName, 1) * Math.PI * 2;
    const dist = rMin + seededFloat(finalName, 2) * (rMax - rMin);
    coords = {
      x: Math.round(matchedZone.center.x + Math.cos(angle) * dist),
      y: Math.round(matchedZone.center.y + Math.sin(angle) * dist),
      z: floorFromName.z ?? 0,
    };
  } else if (
    sameCityLocations.length > 0 &&
    (isDifferentCityFromCurrent || !useProximity || !opts.currentCoords || (worldScale === 'grand_world' && !finalName.includes('·')))
  ) {
    // Place inside the target city at realistic intra-city distance (1.2km ~ 5.5km from existing city anchor)
    const anchorCityLoc = sameCityLocations[0];
    const angle = seededFloat(`${finalName}#${resolvedCity}`, 9) * Math.PI * 2;
    const dist = 1200 + seededFloat(finalName, 10) * 4300;
    coords = {
      x: Math.round(anchorCityLoc.coords.x + Math.cos(angle) * dist),
      y: Math.round(anchorCityLoc.coords.y + Math.sin(angle) * dist),
      z: floorFromName.z ?? 0,
    };
  } else if (useProximity && opts.currentCoords) {
    // Proximity Principle (就近原则): place unspecified newly visited locations naturally near current position!
    const anchor = opts.currentCoords;
    const nearZone = matchedZone && distance2D(anchor, matchedZone.center) <= Math.max(350, (matchedZone.radiusMeters || 200) * 1.8)
      ? matchedZone
      : zones.find(
          (z) =>
            !hasConflictingDistinctCities(resolvedCity, z.city) &&
            ((Array.isArray(z.boundaryPolygon) && pointInPolygon({ x: anchor.x, y: anchor.y }, z.boundaryPolygon)) ||
              distance2D(anchor, z.center) <= (z.radiusMeters || 220) * 1.25)
        );
    const isDenseNearby = nearZone?.densityTier === 'dense';
    const minDist = isDenseNearby ? 35 : 75;
    const maxDist = isDenseNearby ? 145 : 320;
    const angle = seededFloat(`${finalName}#${Math.round(anchor.x)}#${Math.round(anchor.y)}`, 5) * Math.PI * 2;
    const dist = minDist + seededFloat(finalName, 6) * (maxDist - minDist);
    coords = {
      x: Math.round(anchor.x + Math.cos(angle) * dist),
      y: Math.round(anchor.y + Math.sin(angle) * dist),
      z: floorFromName.z ?? 0,
    };
    if (!matchedZone && nearZone && !(isResidenceTarget && isSchoolOrCampusText(nearZone.name)) && distance2D(coords, nearZone.center) <= (nearZone.radiusMeters || 220) * 1.45) {
      matchedZone = nearZone;
    }
  } else {
    const band = inferScaleBandMeters(finalName, opts.zoneName, opts.category, worldScale);
    const angle = seededFloat(finalName, 3) * Math.PI * 2;
    const dist = band.minR + seededFloat(finalName, 4) * (band.maxR - band.minR);
    coords = {
      x: Math.round(Math.cos(angle) * dist),
      y: Math.round(Math.sin(angle) * dist),
      z: floorFromName.z ?? 0,
    };
  }

  const allowSameXY = Boolean(floorFromName.z !== undefined || cue.floorZ !== undefined);
  coords = opts.isSpawnOrigin
    ? coords
    : avoidExact2DCollision(coords, locations, allowSameXY, finalName, {
        city: resolvedCity || matchedZone?.city,
        zoneId: matchedZone?.id,
        zoneName: matchedZone?.name || opts.zoneName,
        worldScale,
      });

  // Auto-create a bounded small zone if explicit zoneName was supplied and doesn't exist yet
  // Never allow macro landforms (e.g. "契丹草原") as a WorldZone!
  const sanitizedZoneName = opts.zoneName
    ? sanitizeZoneNameIfMacroLandform(opts.zoneName.trim(), finalName)
    : undefined;
  if (!matchedZone && sanitizedZoneName && sanitizedZoneName.length >= 2) {
    const zoneRadius = worldScale === 'grand_world'
      ? (/(?:王府|山庄|寺|观|宫|府|宅|谷|院|坞)/.test(sanitizedZoneName) ? 450 : 1600)
      : (inferScaleBandMeters(finalName, sanitizedZoneName, opts.category, worldScale).minR < 300 ? 220 : 650);
    const zoneCenter: Point2D = { x: coords.x, y: coords.y };
    const newZoneId = `zone_${stableHash(sanitizedZoneName).toString(36)}`;
    matchedZone = {
      id: newZoneId,
      name: sanitizedZoneName,
      city: resolvedCity,
      region: resolvedRegion,
      center: zoneCenter,
      radiusMeters: zoneRadius,
      boundaryPolygon: buildSmoothClosedPolygon(zoneCenter, zoneRadius, [zoneCenter], newZoneId),
      densityTier: zoneRadius <= 350 ? 'dense' : zoneRadius <= 1800 ? 'medium' : 'sparse',
    };
    zones.push(matchedZone);
  } else if (!matchedZone && zones.length > 0) {
    // Attach to enclosing zone if coordinates already fall inside its polygon and city doesn't conflict
    const inside = zones.find(
      (z) =>
        !hasConflictingDistinctCities(resolvedCity, z.city) &&
        ((Array.isArray(z.boundaryPolygon) && pointInPolygon({ x: coords.x, y: coords.y }, z.boundaryPolygon)) ||
          distance2D(coords, z.center) <= (z.radiusMeters || 180))
    );
    if (inside) matchedZone = inside;
  }

  const finalCity = resolvedCity || matchedZone?.city || (!isDifferentCityFromCurrent && useProximity ? currentCity : undefined);
  const finalRegion = resolvedRegion || matchedZone?.region;
  const newId = `loc_${stableHash(`${finalName}#${finalCity || ''}#${matchedZone?.id || ''}`).toString(36)}`;
  const newLocation: WorldLocation = {
    id: newId,
    name: finalName,
    aliases: enrichedNaming.aliases,
    city: finalCity,
    region: finalRegion,
    parentLocationId: opts.parentLocationId,
    zoneId: matchedZone?.id,
    zoneName: matchedZone?.name || sanitizedZoneName,
    coords,
    floorLabel: opts.floorLabel || floorFromName.floorLabel,
    category: opts.isOwnedBase ? 'base' : (opts.category || (/家|寓|宅|舍|府/.test(finalName) ? 'residence' : /校|楼|室|场|堂/.test(finalName) ? 'campus' : 'landmark')),
    description: enrichedNaming.description,
    isSpawnOrigin: opts.isSpawnOrigin,
    isOwnedBase: opts.isOwnedBase,
    discoveredDay: opts.currentDay ?? 1,
    relativeRef: opts.relativeRef || cue.reason || (useProximity && opts.currentLocationName ? `遵循就近原则位于「${opts.currentLocationName}」附近` : undefined),
  };

  locations.push(newLocation);
  zones = ensureZoneEnclosesLocations(zones, locations);

  return {
    location: newLocation,
    zones,
    locations,
    created: true,
  };
}

export function mergeWorldZones(existing: WorldZone[] = [], incoming: WorldZone[] = []): WorldZone[] {
  const result: WorldZone[] = [...(existing || [])];
  for (const iz of incoming || []) {
    if (!iz?.name) continue;
    const idx = result.findIndex(
      (ez) => ez.id === iz.id || normalizeLocationKey(ez.name) === normalizeLocationKey(iz.name)
    );
    if (idx !== -1) {
      const prev = result[idx];
      const mergedPoly =
        Array.isArray(iz.boundaryPolygon) && iz.boundaryPolygon.length >= 6
          ? iz.boundaryPolygon
          : Array.isArray(prev.boundaryPolygon) && prev.boundaryPolygon.length >= 6
            ? prev.boundaryPolygon
            : buildSmoothClosedPolygon(prev.center || iz.center, Math.max(prev.radiusMeters || 150, iz.radiusMeters || 150), [], prev.id || prev.name);
      result[idx] = {
        ...prev,
        ...iz,
        id: prev.id,
        boundaryPolygon: mergedPoly,
        radiusMeters: Math.max(prev.radiusMeters || 120, iz.radiusMeters || 120),
      };
    } else {
      const center = iz.center || { x: 0, y: 0 };
      const rad = Math.max(60, Number(iz.radiusMeters) || 180);
      result.push({
        ...iz,
        id: iz.id || `zone_${stableHash(iz.name).toString(36)}`,
        center,
        radiusMeters: rad,
        boundaryPolygon:
          Array.isArray(iz.boundaryPolygon) && iz.boundaryPolygon.length >= 6
            ? iz.boundaryPolygon
            : buildSmoothClosedPolygon(center, rad, [], iz.id || iz.name),
      });
    }
  }
  return result;
}

export function mergeWorldLocations(
  existing: WorldLocation[] = [],
  incoming: WorldLocation[] = [],
  zones: WorldZone[] = []
): WorldLocation[] {
  const result: WorldLocation[] = [...(existing || [])];
  for (const il of incoming || []) {
    if (!il?.name) continue;
    if (!il.isSpawnOrigin && !il.isOwnedBase && isTransientTransitLocation(il.name, il.description, il.relativeRef)) {
      continue;
    }
    const match = resolveLocationInRegistry(result, il.name, {
      zoneHint: il.zoneName,
      cityHint: il.city,
      description: il.description,
      relativeRef: il.relativeRef,
      currentCoords: il.coords,
    });
    if (match) {
      const idx = result.findIndex((r) => r.id === match.id);
      const shouldUpgrade =
        !match.isSpawnOrigin &&
        (isGenericBareLocationName(match.name) || /(?:现场|会场)$/.test(match.name)) &&
        !isGenericBareLocationName(il.name) &&
        !/(?:现场|会场)$/.test(il.name);
      const canonName = shouldUpgrade ? il.name : match.name;
      const mergedAliases = Array.from(
        new Set([
          ...(match.aliases || []),
          ...(il.aliases || []),
          ...(il.name !== canonName ? [il.name] : []),
          ...(match.name !== canonName ? [match.name] : []),
        ].filter((a) => a && a !== canonName))
      ).slice(0, 12);
      const mergedDesc =
        il.description && (!match.description || il.description.length > match.description.length)
          ? il.description
          : match.description;
      result[idx] = {
        ...match,
        ...il,
        id: match.id,
        name: canonName,
        city: match.city || il.city,
        region: match.region || il.region,
        parentLocationId: match.parentLocationId || il.parentLocationId,
        aliases: mergedAliases,
        description: mergedDesc,
        coords: match.isSpawnOrigin ? { x: 0, y: 0, z: match.coords.z ?? 0 } : (match.coords || il.coords),
        isOwnedBase: Boolean(match.isOwnedBase || il.isOwnedBase),
        isSpawnOrigin: Boolean(match.isSpawnOrigin || il.isSpawnOrigin),
      };
    } else {
      const zMatch = resolveZoneInRegistry(zones, il.zoneName);
      result.push({
        ...il,
        id: il.id || `loc_${stableHash(il.name).toString(36)}`,
        city: il.city || zMatch?.city,
        region: il.region || zMatch?.region,
        zoneId: il.zoneId || zMatch?.id,
        zoneName: il.zoneName || zMatch?.name,
        coords: il.coords || { x: 0, y: 0, z: 0 },
      });
    }
  }
  return result;
}

/**
 * Retroactive & runtime consolidation pass:
 * 1. Removes transient process-only roads/vehicles (e.g. "雨中的街道") from permanent World_Locations.
 * 2. Merges duplicate locations referring to the same physical venue (e.g. 3 studios -> 1 canonical studio;
 *    "苏曼青宴会厅" + "周五晚宴现场" -> 1 canonical banquet hall with aliases + description).
 * 3. Upgrades remaining bare generic names with distinctive prefixes & semantic descriptions.
 * 4. Remaps World_Events, Current_Location_Id, and Location cleanly so everything stays consistent.
 */
export function consolidateWorldLocations(params: {
  zones?: WorldZone[];
  locations?: WorldLocation[];
  events?: WorldEventNode[];
  currentLocationName?: string;
  currentLocationId?: string;
  currentCoords?: Coords3D;
  protagonistName?: string;
  knownCharacters?: Array<{ name: string; aliases?: string[]; relationship?: string }>;
  worldLore?: string;
}): {
  zones: WorldZone[];
  locations: WorldLocation[];
  events: WorldEventNode[];
  currentLocationName?: string;
  currentLocationId?: string;
  currentCoords?: Coords3D;
  changed: boolean;
} {
  const rawLocations = Array.isArray(params.locations) ? params.locations : [];
  const rawZones = Array.isArray(params.zones) ? params.zones : [];
  const rawEvents = Array.isArray(params.events) ? params.events : [];
  const knownCharacters = params.knownCharacters || [];
  const protagonistName = params.protagonistName;

  if (rawLocations.length === 0) {
    return {
      zones: rawZones,
      locations: rawLocations,
      events: rawEvents,
      currentLocationName: params.currentLocationName,
      currentLocationId: params.currentLocationId,
      currentCoords: params.currentCoords,
      changed: false,
    };
  }

  let changed = false;
  const eventContextByLocId = new Map<string, string>();
  for (const ev of rawEvents) {
    const evPeople = [
      ...(Array.isArray(ev.attendees) ? ev.attendees : []),
      ...(Array.isArray(ev.involvedCharacters) ? ev.involvedCharacters : []),
      ...(ev.attachedCharacter ? [ev.attachedCharacter] : []),
    ];
    const snippet = [ev.title, ev.location, ev.purpose, ev.summary, ...evPeople]
      .filter(Boolean)
      .join(' ');
    if (ev.locationId) {
      eventContextByLocId.set(ev.locationId, `${eventContextByLocId.get(ev.locationId) || ''} ${snippet}`.trim());
    }
    if (ev.location) {
      const k = normalizeLocationKey(ev.location);
      eventContextByLocId.set(`name:${k}`, `${eventContextByLocId.get(`name:${k}`) || ''} ${snippet}`.trim());
    }
  }

  const scoreCanonicalPriority = (loc: WorldLocation): number => {
    let s = 0;
    const isBareHome = isGenericHomeReference(loc.name);
    const inSchoolZone = isSchoolOrCampusText(loc.zoneName);
    if (loc.isSpawnOrigin) s += 120;
    if (loc.isOwnedBase) s += 90;
    if (detectVenueType(loc.name) === 'villa_residence' && !inSchoolZone) s += 65;
    if (!isGenericBareLocationName(loc.name) && !/(?:现场|会场)$/.test(loc.name)) s += 40;
    const tok = extractLocationIdentityTokens(loc.name, loc.aliases || [], loc.description || '', '', knownCharacters);
    if (tok.owners.length > 0) s += 25;
    if (loc.description && loc.description.length >= 8) s += 15;
    if (loc.aliases && loc.aliases.length > 0) s += 8;
    s += Math.min(12, (loc.name || '').length);
    // Heavily demote bare generic "家" (especially if wrongly placed inside a school zone) so real homes like "秦氏豪宅" ALWAYS win!
    if (isBareHome) s -= 150;
    if (isBareHome && inSchoolZone) s -= 180;
    return s;
  };

  // Step 1: Filter transient road junk
  const nonTransient: WorldLocation[] = [];
  const droppedTransientIds = new Set<string>();
  for (const loc of rawLocations) {
    if (!loc?.name) continue;
    if (!loc.isSpawnOrigin && !loc.isOwnedBase && isTransientTransitLocation(loc.name, loc.description, loc.relativeRef)) {
      droppedTransientIds.add(loc.id);
      changed = true;
      continue;
    }
    nonTransient.push(loc);
  }

  // Step 2: Sort by canonical richness so the best-named/most-specific record becomes anchor
  const sorted = [...nonTransient].sort((a, b) => scoreCanonicalPriority(b) - scoreCanonicalPriority(a));

  const canonicals: WorldLocation[] = [];
  const idRemap = new Map<string, string>();
  const nameRemap = new Map<string, string>();

  for (const loc of sorted) {
    const evCtx =
      eventContextByLocId.get(loc.id) ||
      eventContextByLocId.get(`name:${normalizeLocationKey(loc.name)}`) ||
      '';
    const locTokens = extractLocationIdentityTokens(
      loc.name,
      loc.aliases || [],
      loc.description || '',
      `${loc.relativeRef || ''} ${evCtx}`,
      knownCharacters
    );

    // Try standard semantic match first (includes Step 0 generic home -> real residence matching!)
    let targetCanon = resolveLocationInRegistry(canonicals, loc.name, {
      zoneHint: loc.zoneName,
      cityHint: loc.city,
      description: `${loc.description || ''} ${evCtx}`,
      relativeRef: loc.relativeRef,
      currentCoords: loc.coords,
      protagonistName,
      knownCharacters,
    });

    // Extra explicit home repair: any bare "家"/"家里"/"家中" pin (especially inside a school zone)
    // MUST collapse into an existing real residence like "秦氏豪宅" / "大理镇南王府"!
    if (!targetCanon && isGenericHomeReference(loc.name)) {
      const existingRealHome = findProtagonistHomeLocation(canonicals, {
        protagonistName,
        knownCharacters,
        excludeId: loc.id,
      });
      if (existingRealHome && !isGenericHomeReference(existingRealHome.name)) {
        targetCanon = existingRealHome;
      }
    }

    // Extra consolidation check for same-type duplicates (e.g., 3 studios or banquet hall + Friday banquet site)
    // Strictly guarded against collapsing distinct named sites or cross-city landmarks in grand worlds!
    if (!targetCanon && locTokens.venueType !== 'other') {
      for (const cand of canonicals) {
        if (hasConflictingFloorOrRoom(normalizeLocationKey(loc.name), normalizeLocationKey(cand.name))) continue;
        if (hasConflictingDistinctCities(loc.city, cand.city)) continue;
        if (hasConflictingDistinctProperSite(loc.name, cand.name)) continue;
        const candEvCtx =
          eventContextByLocId.get(cand.id) ||
          eventContextByLocId.get(`name:${normalizeLocationKey(cand.name)}`) ||
          '';
        const candTokens = extractLocationIdentityTokens(
          cand.name,
          cand.aliases || [],
          cand.description || '',
          `${cand.relativeRef || ''} ${candEvCtx}`,
          knownCharacters
        );
        if (candTokens.venueType !== locTokens.venueType) continue;
        if (hasConflictingDistinctOwners(locTokens, candTokens)) continue;

        const sharedOwner = hasSharedOwnerOrRole(locTokens, candTokens);
        const sharedEvent = locTokens.eventKeywords.some((k) => candTokens.eventKeywords.includes(k));
        const eitherBare =
          isGenericBareLocationName(loc.name) ||
          isGenericBareLocationName(cand.name) ||
          /(?:现场|会场)$/.test(loc.name) ||
          /(?:现场|会场)$/.test(cand.name);
        const closeBy = distance2D(loc.coords, cand.coords) <= 22 && Math.abs((loc.coords.z || 0) - (cand.coords.z || 0)) < 2.5;

        if (
          (sharedOwner && (eitherBare || distance2D(loc.coords, cand.coords) <= 600)) ||
          (closeBy && eitherBare) ||
          (locTokens.venueType === 'banquet_hall' && (sharedEvent || eitherBare)) ||
          (locTokens.venueType === 'art_studio' && (eitherBare || locTokens.owners.length === 0 || candTokens.owners.length === 0)) ||
          (locTokens.venueType === 'dormitory' && eitherBare)
        ) {
          targetCanon = cand;
          break;
        }
      }
    }

    if (targetCanon) {
      changed = true;
      idRemap.set(loc.id, targetCanon.id);
      nameRemap.set(loc.name, targetCanon.name);
      for (const al of loc.aliases || []) nameRemap.set(al, targetCanon.name);

      const mergedAliases = Array.from(
        new Set([
          ...(targetCanon.aliases || []),
          ...(loc.aliases || []),
          ...(loc.name !== targetCanon.name ? [loc.name] : []),
        ].filter((a) => a && a !== targetCanon.name))
      ).slice(0, 12);

      let mergedDesc = targetCanon.description || '';
      if (loc.description && loc.description.trim()) {
        const d = loc.description.trim();
        if (!mergedDesc) mergedDesc = d;
        else if (!mergedDesc.includes(d) && !d.includes(mergedDesc) && mergedDesc.length < 70) {
          mergedDesc = `${mergedDesc}；${d}`;
        }
      }

      const cIdx = canonicals.findIndex((c) => c.id === targetCanon!.id);
      canonicals[cIdx] = {
        ...targetCanon,
        aliases: mergedAliases,
        description: mergedDesc || targetCanon.description,
        isOwnedBase: Boolean(targetCanon.isOwnedBase || loc.isOwnedBase),
        isSpawnOrigin: Boolean(targetCanon.isSpawnOrigin || loc.isSpawnOrigin),
        floorLabel: targetCanon.floorLabel || loc.floorLabel,
      };
    } else {
      canonicals.push({ ...loc });
      idRemap.set(loc.id, loc.id);
    }
  }

  // Step 3: Upgrade any still-bare generic canonical names (except spawn origin unless super bare) with prefixes & descriptions
  const upgradedCanonicals: WorldLocation[] = [];
  for (const loc of canonicals) {
    const evCtx =
      eventContextByLocId.get(loc.id) ||
      eventContextByLocId.get(`name:${normalizeLocationKey(loc.name)}`) ||
      '';
    const enriched = ensureUniqueLocationNameAndDesc({
      rawName: loc.name,
      aliases: loc.aliases,
      description: loc.description,
      relativeRef: `${loc.relativeRef || ''} ${evCtx}`.trim(),
      zoneName: loc.zoneName,
      existingLocations: upgradedCanonicals,
      knownCharacters,
      worldLore: params.worldLore,
    });
    if (enriched.name !== loc.name || enriched.description !== loc.description || enriched.aliases.length !== (loc.aliases || []).length) {
      if (enriched.name !== loc.name) {
        nameRemap.set(loc.name, enriched.name);
        changed = true;
      } else if (enriched.description !== loc.description) {
        changed = true;
      }
      upgradedCanonicals.push({
        ...loc,
        name: enriched.name,
        aliases: enriched.aliases,
        description: enriched.description,
      });
    } else {
      upgradedCanonicals.push(loc);
    }
  }

  // Step 3.5: Anti-collision pass — guarantee NO two distinct canonical locations share identical (x, y, z)
  const scaleDetected = detectWorldScale(params.worldLore, upgradedCanonicals, rawZones);
  for (let i = 0; i < upgradedCanonicals.length; i++) {
    const loc = upgradedCanonicals[i];
    if (loc.isSpawnOrigin) continue;
    const prior = upgradedCanonicals.slice(0, i);
    const hasOverlap = prior.some(
      (p) =>
        (distance2D(loc.coords, p.coords) < 16 && Math.abs((loc.coords.z || 0) - (p.coords.z || 0)) < 2.5) ||
        (hasConflictingDistinctCities(loc.city, p.city) && distance2D(loc.coords, p.coords) < 25000)
    );
    if (hasOverlap) {
      const safeCoords = avoidExact2DCollision(loc.coords, prior, true, `${loc.id}#${loc.name}`, {
        city: loc.city,
        zoneId: loc.zoneId,
        zoneName: loc.zoneName,
        worldScale: scaleDetected,
      });
      upgradedCanonicals[i] = { ...loc, coords: safeCoords };
      changed = true;
    }
  }

  const byId = new Map<string, WorldLocation>(upgradedCanonicals.map((l) => [l.id, l]));

  // Step 4: Remap World_Events
  const nextEvents = rawEvents.map((ev) => {
    if (!ev) return ev;
    const mappedId = ev.locationId ? idRemap.get(ev.locationId) : undefined;
    let targetLoc = mappedId ? byId.get(mappedId) : undefined;
    if (!targetLoc && ev.location) {
      const renamed = nameRemap.get(ev.location) || ev.location;
      targetLoc = resolveLocationInRegistry(upgradedCanonicals, renamed, {
        description: `${ev.title} ${ev.summary || ''}`,
        knownCharacters,
      });
    }
    if (!targetLoc) return ev;

    const kws = Array.from(
      new Set([
        targetLoc.name,
        ...(targetLoc.aliases || []).slice(0, 3),
        ...(ev.conditions?.requiredLocationKeywords || []),
      ].filter(Boolean))
    );
    const evChanged =
      ev.location !== targetLoc.name ||
      ev.locationId !== targetLoc.id ||
      ev.conditions?.targetLocationId !== targetLoc.id;
    if (evChanged) changed = true;
    return {
      ...ev,
      location: targetLoc.name,
      locationId: targetLoc.id,
      locationCoords: { ...targetLoc.coords },
      conditions: {
        ...(ev.conditions || {}),
        targetLocationId: targetLoc.id,
        targetCoords: { ...targetLoc.coords },
        requiredLocationKeywords:
          ev.conditions?.requiredLocationKeywords !== undefined ||
          ev.eventArchetype === 'probabilistic_encounter' ||
          ev.eventArchetype === 'appointment'
            ? kws
            : ev.conditions?.requiredLocationKeywords,
      },
    };
  });

  // Step 5: Remap current location pointers
  let nextCurrentId = params.currentLocationId;
  let nextCurrentName = params.currentLocationName;
  let nextCurrentCoords = params.currentCoords;

  if (nextCurrentId && idRemap.has(nextCurrentId)) {
    const mapped = byId.get(idRemap.get(nextCurrentId)!);
    if (mapped) {
      nextCurrentId = mapped.id;
      if (nextCurrentName && !isTransientTransitLocation(nextCurrentName)) {
        nextCurrentName = mapped.name;
      }
      nextCurrentCoords = nextCurrentCoords || { ...mapped.coords };
    }
  } else if (nextCurrentId && droppedTransientIds.has(nextCurrentId)) {
    // Current pin was a dropped transient road -> point Current_Location_Id to nearest real location
    const ref = nextCurrentCoords || { x: 0, y: 0, z: 0 };
    const nearest = [...upgradedCanonicals].sort((a, b) => distance2D(a.coords, ref) - distance2D(b.coords, ref))[0];
    nextCurrentId = nearest?.id;
  } else if (nextCurrentName && nameRemap.has(nextCurrentName)) {
    const newName = nameRemap.get(nextCurrentName)!;
    const hit = upgradedCanonicals.find((l) => l.name === newName);
    nextCurrentName = newName;
    if (hit) nextCurrentId = hit.id;
  }

  const nextZones = ensureZoneEnclosesLocations(rawZones, upgradedCanonicals);

  return {
    zones: nextZones,
    locations: upgradedCanonicals,
    events: nextEvents,
    currentLocationName: nextCurrentName,
    currentLocationId: nextCurrentId,
    currentCoords: nextCurrentCoords,
    changed,
  };
}

export interface SpatialFallbackMapOptions {
  initLocation: string;
  loreOrOutline?: string;
  worldEvents?: WorldEventNode[];
  mainPlots?: string[];
}

export function initializeSpatialFallbackMap(
  initialLocationOrOpts: string | SpatialFallbackMapOptions,
  contextTextArg: string = ''
): { zones: WorldZone[]; locations: WorldLocation[]; currentLocationId: string; currentCoords: Coords3D } {
  const optsObj: SpatialFallbackMapOptions =
    typeof initialLocationOrOpts === 'string'
      ? { initLocation: initialLocationOrOpts, loreOrOutline: contextTextArg }
      : initialLocationOrOpts;
  const initialLocation = optsObj.initLocation;
  const contextText = optsObj.loreOrOutline || '';
  const cleanInit = String(initialLocation || '').trim() || '起点区域';
  const combined = `${cleanInit} ${contextText}`;
  const isCampus = /校|学院|中学|高中|大学|教室|宿舍|操场|班|社团/.test(combined);
  const isFantasy = /宗|门派|仙|修真|魔|剑|峰|殿|宫|城主|大陆|王国|异界/.test(combined);
  const isCorp = /集团|公司|写字楼|办公室|总裁|豪门|大厦|别墅|庄园/.test(combined);

  const zones: WorldZone[] = [];
  const locations: WorldLocation[] = [];

  const spawnFloor = parseFloorElevation(cleanInit, contextText);
  const spawnCoords: Coords3D = { x: 0, y: 0, z: spawnFloor.z ?? 0 };

  if (isCampus) {
    const schoolZoneId = 'zone_school_core';
    const instPrefix = extractInstitutionPrefix(undefined, combined, []) || '校园';
    const zoneTitle = instPrefix !== '校园' ? `${instPrefix}校区` : '主活动校区';
    const campusLocs: Array<Omit<WorldLocation, 'zoneId' | 'zoneName'>> = [
      {
        id: `loc_${stableHash(cleanInit).toString(36)}`,
        name: cleanInit,
        aliases: [],
        coords: spawnCoords,
        floorLabel: spawnFloor.floorLabel,
        category: 'campus',
        isSpawnOrigin: true,
        description: '主角出生与开局所处地点（世界坐标系原点）',
      },
      { id: 'loc_school_gate', name: `${instPrefix}正门`, aliases: ['学校大门', '校门口', '校门'], coords: { x: 0, y: -155, z: 0 }, category: 'campus', description: `${zoneTitle}主出入口大门` },
      { id: 'loc_teaching_bldg', name: `${instPrefix}主教学楼`, aliases: ['教学楼', '主教学楼'], coords: { x: 25, y: 20, z: 0 }, floorLabel: '1F', category: 'campus', description: `${zoneTitle}日常上课的主要教学楼` },
      { id: 'loc_lab_bldg', name: `${instPrefix}实验楼`, aliases: ['实验楼', '理科实验楼'], coords: { x: -115, y: 55, z: 0 }, category: 'campus', description: `${zoneTitle}理科与科研实验大楼` },
      { id: 'loc_playground', name: `${instPrefix}田径操场`, aliases: ['操场', '运动场', '田径场'], coords: { x: 145, y: -35, z: 0 }, category: 'campus', description: `${zoneTitle}室外运动与社团训练操场` },
      { id: 'loc_canteen', name: `${instPrefix}第一食堂`, aliases: ['食堂', '学生食堂', '学校餐厅'], coords: { x: -95, y: -70, z: 0 }, category: 'commercial', description: `${zoneTitle}学生日常用餐食堂` },
      { id: 'loc_dorm', name: `${instPrefix}男生宿舍一号楼`, aliases: ['宿舍', '学校宿舍', '学生宿舍', '宿舍楼'], coords: { x: -175, y: 120, z: 0 }, category: 'residence', description: `${zoneTitle}学生日常住宿的宿舍楼` },
      { id: 'loc_garden', name: `${instPrefix}中心花园`, aliases: ['校园花园', '后花园', '花园'], coords: { x: 75, y: 85, z: 0 }, category: 'campus', description: `${zoneTitle}林荫散步花园` },
      { id: 'loc_library_campus', name: `${instPrefix}图书馆`, aliases: ['学校图书馆', '校园图书馆', '图书馆'], coords: { x: 110, y: 140, z: 0 }, category: 'campus', description: `${zoneTitle}藏书与自习图书馆` },
    ];
    for (const l of campusLocs) {
      if (l.id !== campusLocs[0].id && normalizeLocationKey(l.name) === normalizeLocationKey(cleanInit)) continue;
      locations.push({ ...l, zoneId: schoolZoneId, zoneName: zoneTitle });
    }
    zones.push({
      id: schoolZoneId,
      name: zoneTitle,
      description: '主角高频活动的密集校园区域（内部建筑相距数十至百余米）',
      center: { x: 0, y: 15 },
      radiusMeters: 250,
      boundaryPolygon: buildSmoothClosedPolygon({ x: 0, y: 15 }, 250, locations.map((l) => l.coords), schoolZoneId),
      densityTier: 'dense',
    });

    // City commercial zone (~2.8 km north-east)
    const cityZoneId = 'zone_city_center';
    const cityCenter = { x: 2200, y: 1950 };
    const cityLocs: WorldLocation[] = [
      { id: 'loc_city_library', name: '市中心图书馆', aliases: ['市图书馆'], zoneId: cityZoneId, zoneName: '市中心商圈', coords: { x: 2080, y: 1880, z: 0 }, category: 'landmark' },
      { id: 'loc_city_mall', name: '繁华商业街', aliases: ['商业广场', '市中心购物中心'], zoneId: cityZoneId, zoneName: '市中心商圈', coords: { x: 2340, y: 2050, z: 0 }, category: 'commercial' },
    ];
    locations.push(...cityLocs);
    zones.push({
      id: cityZoneId,
      name: '市中心商圈',
      description: '距离校区约2~3公里的都市核心商业文化区',
      center: cityCenter,
      radiusMeters: 650,
      boundaryPolygon: buildSmoothClosedPolygon(cityCenter, 650, cityLocs.map((l) => l.coords), cityZoneId),
      densityTier: 'medium',
    });

    // Sparse distant outskirts
    const suburbZoneId = 'zone_outskirts';
    const suburbCenter = { x: -13500, y: 11200 };
    const suburbLoc: WorldLocation = {
      id: 'loc_suburb_factory',
      name: '西郊旧工业区',
      aliases: ['郊区工厂', '西郊废弃仓库'],
      zoneId: suburbZoneId,
      zoneName: '远郊工业带',
      coords: { x: -13600, y: 11300, z: 0 },
      category: 'suburb',
    };
    locations.push(suburbLoc);
    zones.push({
      id: suburbZoneId,
      name: '远郊工业带',
      description: '远离市区十余公里的稀疏远郊地段',
      center: suburbCenter,
      radiusMeters: 1600,
      boundaryPolygon: buildSmoothClosedPolygon(suburbCenter, 1600, [suburbLoc.coords], suburbZoneId),
      densityTier: 'sparse',
    });
  } else if (isFantasy) {
    const coreZoneId = 'zone_sect_core';
    const sectLocs: WorldLocation[] = [
      {
        id: `loc_${stableHash(cleanInit).toString(36)}`,
        name: cleanInit,
        aliases: [],
        zoneId: coreZoneId,
        zoneName: '核心山门/主城区',
        coords: spawnCoords,
        floorLabel: spawnFloor.floorLabel,
        category: 'landmark',
        isSpawnOrigin: true,
      },
      { id: 'loc_sect_plaza', name: '演武广场', aliases: ['练武场'], zoneId: coreZoneId, zoneName: '核心山门/主城区', coords: { x: 95, y: -45, z: 0 }, category: 'landmark' },
      { id: 'loc_sect_pavilion', name: '藏经阁', aliases: ['藏书楼'], zoneId: coreZoneId, zoneName: '核心山门/主城区', coords: { x: -80, y: 110, z: 7 }, floorLabel: '3F', category: 'landmark' },
      { id: 'loc_sect_gate', name: '山门石阶', aliases: ['山门'], zoneId: coreZoneId, zoneName: '核心山门/主城区', coords: { x: 0, y: -220, z: -12 }, category: 'landmark' },
    ];
    for (const l of sectLocs) {
      if (l.id !== sectLocs[0].id && normalizeLocationKey(l.name) === normalizeLocationKey(cleanInit)) continue;
      locations.push(l);
    }
    zones.push({
      id: coreZoneId,
      name: '核心山门/主城区',
      center: { x: 0, y: -20 },
      radiusMeters: 320,
      boundaryPolygon: buildSmoothClosedPolygon({ x: 0, y: -20 }, 320, locations.map((l) => l.coords), coreZoneId),
      densityTier: 'dense',
    });

    const marketZoneId = 'zone_spirit_market';
    const marketLoc: WorldLocation = {
      id: 'loc_spirit_market',
      name: '山下坊市',
      aliases: ['灵石坊市'],
      zoneId: marketZoneId,
      zoneName: '外围坊市',
      coords: { x: 2600, y: -3100, z: -20 },
      category: 'commercial',
    };
    locations.push(marketLoc);
    zones.push({
      id: marketZoneId,
      name: '外围坊市',
      center: { x: 2600, y: -3100 },
      radiusMeters: 700,
      boundaryPolygon: buildSmoothClosedPolygon({ x: 2600, y: -3100 }, 700, [marketLoc.coords], marketZoneId),
      densityTier: 'medium',
    });
  } else {
    const hubZoneId = 'zone_main_hub';
    const hubTitle = isCorp ? '核心驻地与商区' : '主活动生活圈';
    const hubLocs: WorldLocation[] = [
      {
        id: `loc_${stableHash(cleanInit).toString(36)}`,
        name: cleanInit,
        aliases: [],
        zoneId: hubZoneId,
        zoneName: hubTitle,
        coords: spawnCoords,
        floorLabel: spawnFloor.floorLabel,
        category: 'residence',
        isSpawnOrigin: true,
      },
      { id: 'loc_street_cafe', name: '街角咖啡厅', aliases: ['附近咖啡馆'], zoneId: hubZoneId, zoneName: hubTitle, coords: { x: 75, y: 45, z: 0 }, category: 'commercial' },
      { id: 'loc_convenience', name: '24小时便利店', aliases: ['便利店'], zoneId: hubZoneId, zoneName: hubTitle, coords: { x: -55, y: -60, z: 0 }, category: 'commercial' },
      { id: 'loc_metro_station', name: '中心地铁站', aliases: ['地铁站'], zoneId: hubZoneId, zoneName: hubTitle, coords: { x: 185, y: -90, z: -7 }, floorLabel: 'B2', category: 'transit' },
    ];
    for (const l of hubLocs) {
      if (l.id !== hubLocs[0].id && normalizeLocationKey(l.name) === normalizeLocationKey(cleanInit)) continue;
      locations.push(l);
    }
    zones.push({
      id: hubZoneId,
      name: hubTitle,
      center: { x: 40, y: -15 },
      radiusMeters: 260,
      boundaryPolygon: buildSmoothClosedPolygon({ x: 40, y: -15 }, 260, locations.map((l) => l.coords), hubZoneId),
      densityTier: 'dense',
    });

    const cityZoneId = 'zone_cbd';
    const cityLocs: WorldLocation[] = [
      { id: 'loc_cbd_tower', name: isCorp ? '集团总部大楼' : '市中心金融大厦', aliases: ['总部大楼', '市中心大厦'], zoneId: cityZoneId, zoneName: '中央商务区', coords: { x: 3100, y: 2400, z: 0 }, category: 'commercial' },
      { id: 'loc_city_library', name: '市中心图书馆', aliases: ['城市图书馆'], zoneId: cityZoneId, zoneName: '中央商务区', coords: { x: 2550, y: 2100, z: 0 }, category: 'landmark' },
    ];
    locations.push(...cityLocs);
    zones.push({
      id: cityZoneId,
      name: '中央商务区',
      center: { x: 2850, y: 2250 },
      radiusMeters: 750,
      boundaryPolygon: buildSmoothClosedPolygon({ x: 2850, y: 2250 }, 750, cityLocs.map((l) => l.coords), cityZoneId),
      densityTier: 'medium',
    });

    const suburbZoneId = 'zone_suburb_port';
    const suburbLoc: WorldLocation = {
      id: 'loc_suburb_warehouse',
      name: '东郊仓储物流园',
      aliases: ['郊区仓库'],
      zoneId: suburbZoneId,
      zoneName: '东郊无人仓储带',
      coords: { x: 16800, y: -9400, z: 0 },
      category: 'suburb',
    };
    locations.push(suburbLoc);
    zones.push({
      id: suburbZoneId,
      name: '东郊无人仓储带',
      center: { x: 16800, y: -9400 },
      radiusMeters: 1800,
      boundaryPolygon: buildSmoothClosedPolygon({ x: 16800, y: -9400 }, 1800, [suburbLoc.coords], suburbZoneId),
      densityTier: 'sparse',
    });
  }

  let finalZones = ensureZoneEnclosesLocations(zones, locations);
  let finalLocations = locations;
  if (Array.isArray(optsObj.worldEvents) && optsObj.worldEvents.length > 0) {
    const syncedEv = syncEventsWithWorldLocations(optsObj.worldEvents, finalZones, finalLocations, contextText);
    finalZones = syncedEv.zones;
    finalLocations = syncedEv.locations;
  }
  const spawn = finalLocations.find((l) => l.isSpawnOrigin) || finalLocations[0];
  return {
    zones: finalZones,
    locations: finalLocations,
    currentLocationId: spawn.id,
    currentCoords: { ...spawn.coords },
  };
}

export interface SyncEventsWithLocationsOptions {
  events: WorldEventNode[];
  zones: WorldZone[];
  locations: WorldLocation[];
  settingText?: string;
  referenceCoords?: Coords3D;
}

/**
 * Binds world events (especially appointments, probabilistic encounters, and located events)
 * to deduplicated concrete WorldLocation records and attaches coordinate gating info.
 */
export function syncEventsWithWorldLocations(
  eventsOrOpts: WorldEventNode[] | SyncEventsWithLocationsOptions,
  zonesArg?: WorldZone[],
  locationsArg?: WorldLocation[],
  settingTextArg: string = ''
): { events: WorldEventNode[]; zones: WorldZone[]; locations: WorldLocation[] } {
  const events = Array.isArray(eventsOrOpts) ? eventsOrOpts : eventsOrOpts.events;
  const zones = Array.isArray(eventsOrOpts) ? (zonesArg || []) : eventsOrOpts.zones;
  const locations = Array.isArray(eventsOrOpts) ? (locationsArg || []) : eventsOrOpts.locations;
  const refCoords = Array.isArray(eventsOrOpts) ? undefined : eventsOrOpts.referenceCoords;

  let nextZones = [...(zones || [])];
  let nextLocations = [...(locations || [])];
  const nextEvents: WorldEventNode[] = [];

  for (const ev of events || []) {
    if (!ev) continue;
    const rawSpot = (ev.location && ev.location.trim())
      || (ev.conditions?.requiredLocationKeywords?.[0]?.trim())
      || '';

    if (!rawSpot || /^(任意|任何|无限制|随机|未知|待定)$/i.test(rawSpot)) {
      nextEvents.push(ev);
      continue;
    }

    const eventAttendees = Array.from(
      new Set([
        ...(Array.isArray(ev.attendees) ? ev.attendees : []),
        ...(Array.isArray(ev.involvedCharacters) ? ev.involvedCharacters : []),
        ...(ev.attachedCharacter ? [ev.attachedCharacter] : []),
      ].filter(Boolean))
    );
    const eventDesc = [
      ev.purpose ? `${ev.title}（${ev.purpose}）` : `${ev.title}发生地`,
      eventAttendees.length > 0 ? `相关人物：${eventAttendees.join('、')}` : '',
    ].filter(Boolean).join('；');

    const res = resolveOrCreateLocation({
      zones: nextZones,
      locations: nextLocations,
      name: rawSpot,
      description: eventDesc,
      relativeRef: [ev.title, ev.summary, eventAttendees.join(' ')].filter(Boolean).join(' '),
      currentCoords: refCoords,
      knownCharacters: eventAttendees.map((n) => ({ name: n })),
      worldLore: Array.isArray(eventsOrOpts) ? settingTextArg : eventsOrOpts.settingText,
      preferProximity: false,
    });
    nextZones = res.zones;
    nextLocations = res.locations;

    if (res.isTransient) {
      nextEvents.push(ev);
      continue;
    }

    const loc = res.location;
    const existingKws = Array.isArray(ev.conditions?.requiredLocationKeywords)
      ? ev.conditions.requiredLocationKeywords
      : [];
    const mergedKws = Array.from(
      new Set([loc.name, ...(loc.aliases || []).slice(0, 2), ...existingKws].filter(Boolean))
    );
    const defaultTolerance = ev.eventArchetype === 'probabilistic_encounter' || ev.eventArchetype === 'appointment'
      ? (loc.category === 'suburb' ? 350 : 85)
      : 120;

    nextEvents.push({
      ...ev,
      location: loc.name,
      locationId: ev.locationId || loc.id,
      locationCoords: ev.locationCoords || { ...loc.coords },
      conditions: {
        ...(ev.conditions || {}),
        targetLocationId: ev.conditions?.targetLocationId || loc.id,
        targetCoords: ev.conditions?.targetCoords || { ...loc.coords },
        locationToleranceMeters: ev.conditions?.locationToleranceMeters ?? defaultTolerance,
        requiredLocationKeywords:
          ev.conditions?.requiredLocationKeywords !== undefined || ev.eventArchetype === 'probabilistic_encounter' || ev.eventArchetype === 'appointment'
            ? mergedKws
            : undefined,
      },
    });
  }

  return {
    events: nextEvents,
    zones: ensureZoneEnclosesLocations(nextZones, nextLocations),
    locations: nextLocations,
  };
}

export function inferTravelMode(
  text: string,
  distanceMeters: number,
  loreText: string = ''
): { mode: TravelMode; label: string } {
  const txt = `${text || ''} ${loreText || ''}`;
  if (/瞬移|空间传送|传送阵|缩地成寸/.test(text || '')) {
    return { mode: 'teleport', label: '空间传送' };
  }
  if (/御剑|腾云|飞行法宝|御风而行/.test(text || '') || (/御剑|飞行/.test(loreText) && distanceMeters >= 1500 && !/汽车|地铁|公交|打车|步行/.test(text || ''))) {
    return { mode: 'flying_sword', label: '御剑/遁空' };
  }
  if (/高铁|高速|飙车|上高架|跑车疾驰/.test(text || '')) {
    return { mode: 'car_highway', label: '高速驾车' };
  }
  if (/开车|驾车|坐车|打车|网约车|出租车|专车|轿车|迈巴赫|劳斯莱斯|宾利/.test(text || '')) {
    return { mode: 'car_city', label: '乘车/驾车' };
  }
  if (/地铁|公交|轻轨|巴士|电车/.test(text || '')) {
    return { mode: 'subway_bus', label: '地铁/公交' };
  }
  if (/骑电动车|小电驴|电瓶车|摩托/.test(text || '')) {
    return { mode: 'ebike', label: '电动车/摩托' };
  }
  if (/骑车|单车|自行车/.test(text || '')) {
    return { mode: 'bicycle', label: '骑行单车' };
  }
  if (/马车|骑马|快马/.test(text || '') || (/古代|江湖|武侠|王朝/.test(txt) && distanceMeters >= 1200)) {
    return { mode: 'horse_carriage', label: '骑马/马车' };
  }
  if (/快跑|飞奔|狂奔|百米冲刺|跑过去|急奔/.test(text || '')) {
    return { mode: 'run', label: '奔跑赶路' };
  }
  if (distanceMeters <= 900) {
    return { mode: 'walk', label: '步行' };
  }
  if (distanceMeters <= 3500) {
    return /步行|走过去|走路|散步/.test(text || '')
      ? { mode: 'walk', label: '步行' }
      : { mode: 'subway_bus', label: '市内通勤' };
  }
  return /步行|徒步|走着去/.test(text || '')
    ? { mode: 'walk', label: '长途步行' }
    : { mode: 'car_city', label: '乘车通行' };
}

export function estimateTravelTimeWindow(params: {
  fromCoords?: Coords3D;
  toCoords?: Coords3D;
  distanceMeters?: number;
  mode?: TravelMode;
  lore?: string;
  userInput?: string;
  narrative?: string;
}): TravelTimeEstimate {
  const d2 = params.distanceMeters !== undefined
    ? Math.max(0, params.distanceMeters)
    : distance2D(params.fromCoords, params.toCoords);
  const d3 = params.distanceMeters !== undefined
    ? Math.max(0, params.distanceMeters)
    : distance3D(params.fromCoords, params.toCoords);
  const dz = Math.abs((params.toCoords?.z || 0) - (params.fromCoords?.z || 0));

  if (d2 < 8 && dz < 1.5) {
    return {
      mode: 'stationary',
      modeLabel: '原地停留',
      distance2D: Math.round(d2),
      distance3D: Math.round(d3),
      deltaZ: Math.round(dz * 10) / 10,
      minMinutes: 0,
      typicalMinutes: 0,
      maxMinutes: 0,
      sameLocation: true,
    };
  }

  const combinedText = `${params.userInput || ''} ${params.narrative || ''}`;
  const inferred = params.mode && params.mode !== 'stationary'
    ? { mode: params.mode, label: params.mode }
    : inferTravelMode(combinedText, d2, params.lore || '');

  // Speeds in meters per minute: [fast, typical, slow], plus fixed boarding/stair overhead minutes
  const profile: Record<TravelMode, { fastMpm: number; typMpm: number; slowMpm: number; overhead: number; label: string }> = {
    stationary: { fastMpm: 80, typMpm: 70, slowMpm: 55, overhead: 0, label: '原地' },
    walk: { fastMpm: 92, typMpm: 75, slowMpm: 55, overhead: 0, label: '步行' },
    run: { fastMpm: 210, typMpm: 165, slowMpm: 130, overhead: 0, label: '奔跑' },
    bicycle: { fastMpm: 300, typMpm: 230, slowMpm: 175, overhead: 2, label: '骑行' },
    ebike: { fastMpm: 450, typMpm: 350, slowMpm: 260, overhead: 2, label: '电动车' },
    subway_bus: { fastMpm: 550, typMpm: 380, slowMpm: 260, overhead: 8, label: '地铁/公交' },
    car_city: { fastMpm: 680, typMpm: 460, slowMpm: 280, overhead: 4, label: '市内乘车' },
    car_highway: { fastMpm: 1450, typMpm: 1150, slowMpm: 850, overhead: 5, label: '高速驾车' },
    horse_carriage: { fastMpm: 360, typMpm: 240, slowMpm: 160, overhead: 3, label: '骑马/马车' },
    flying_sword: { fastMpm: 2400, typMpm: 1600, slowMpm: 1000, overhead: 1, label: '御剑/遁空' },
    teleport: { fastMpm: 50000, typMpm: 30000, slowMpm: 15000, overhead: 1, label: '空间传送' },
  };

  const p = profile[inferred.mode] || profile.walk;
  // Vertical travel (stairs/elevator): ~0.35 min per floor (3.5m)
  const verticalMinutes = dz >= 2.5 ? Math.max(1, Math.round((dz / DEFAULT_FLOOR_HEIGHT_M) * 0.45)) : 0;

  if (d2 < 20 && dz >= 2.5) {
    // Same building different floor
    const minM = Math.max(1, verticalMinutes);
    const typM = Math.max(2, verticalMinutes + 1);
    return {
      mode: inferred.mode,
      modeLabel: `${p.label}/上下楼`,
      distance2D: Math.round(d2),
      distance3D: Math.round(d3),
      deltaZ: Math.round(dz * 10) / 10,
      minMinutes: minM,
      typicalMinutes: typM,
      maxMinutes: typM + 3,
      sameLocation: false,
    };
  }

  const effectiveOverhead = d2 >= 350 ? p.overhead : 0;
  let minMinutes = Math.max(1, Math.floor(d2 / p.fastMpm + effectiveOverhead * 0.5 + verticalMinutes * 0.7));
  let typicalMinutes = Math.max(minMinutes, Math.round(d2 / p.typMpm + effectiveOverhead + verticalMinutes));
  let maxMinutes = Math.max(typicalMinutes + 2, Math.ceil(d2 / p.slowMpm + effectiveOverhead * 1.5 + verticalMinutes * 1.5));

  // Long-distance cross-city multi-day realism (rest/lodging stops for horse/walk > 45 km)
  if (d2 >= 45000 && (inferred.mode === 'horse_carriage' || inferred.mode === 'walk' || inferred.mode === 'run')) {
    const kmPerDayFast = inferred.mode === 'horse_carriage' ? 130 : 48;
    const kmPerDayTyp = inferred.mode === 'horse_carriage' ? 75 : 32;
    const kmPerDaySlow = inferred.mode === 'horse_carriage' ? 45 : 22;
    const km = d2 / 1000;
    minMinutes = Math.max(minMinutes, Math.round((km / kmPerDayFast) * 1440));
    typicalMinutes = Math.max(minMinutes, Math.round((km / kmPerDayTyp) * 1440));
    maxMinutes = Math.max(typicalMinutes + 60, Math.round((km / kmPerDaySlow) * 1440));
  }

  return {
    mode: inferred.mode,
    modeLabel: p.label,
    distance2D: Math.round(d2),
    distance3D: Math.round(d3),
    deltaZ: Math.round(dz * 10) / 10,
    minMinutes,
    typicalMinutes,
    maxMinutes,
    sameLocation: false,
  };
}

/**
 * Reverse-checks the generated narrative & elapsed minutes when traveling between two coordinates.
 * Fixes physical impossibilities (e.g. "步行十二公里只用了5分钟") and removes false duration claims.
 */
export function reconcileNarrativeTravelTimeText(params: {
  narrative: string;
  fromLocName: string;
  toLocName: string;
  fromCoords?: Coords3D;
  toCoords?: Coords3D;
  travelEstimate: TravelTimeEstimate;
  actualElapsedMinutes: number;
}): SpatialReconciliationResult {
  const { travelEstimate, actualElapsedMinutes } = params;
  let updatedNarrative = params.narrative || '';
  let adjustedElapsed = Math.max(1, Math.round(actualElapsedMinutes || 1));
  let corrected = false;
  let reason: string | undefined;

  if (travelEstimate.sameLocation || travelEstimate.distance2D < 120) {
    return { updatedNarrative, adjustedElapsedMinutes: adjustedElapsed, corrected: false };
  }

  // Enforce physical travel floor (except teleport)
  if (adjustedElapsed < travelEstimate.minMinutes && travelEstimate.mode !== 'teleport') {
    adjustedElapsed = travelEstimate.typicalMinutes;
    corrected = true;
    reason = `路程约${formatDistanceMeters(travelEstimate.distance2D)}（${travelEstimate.modeLabel}），耗时由${actualElapsedMinutes}分钟修正为至少${adjustedElapsed}分钟`;
  }

  // Detect blatantly contradictory short travel phrasing in prose (e.g. "不到两分钟就走到了十公里外" or "五分钟便穿过市区")
  if (travelEstimate.minMinutes >= 15) {
    const shortClaimMatch = updatedNarrative.match(/((?:不到|仅仅|只用了|不过|短短)([一二三四五六七八九十\d]+)\s*分钟[，,\s]*(?:便|就)?(?:走到了|跑到了|赶到了|抵达了|来到了|穿过了)[^。！？\n]{0,18})/);
    if (shortClaimMatch) {
      const claimedNum = parseChineseNumeral(shortClaimMatch[2]);
      if (claimedNum !== null && claimedNum < travelEstimate.minMinutes * 0.5) {
        const replacement = `经过${adjustedElapsed}分钟左右的${travelEstimate.modeLabel}奔波，终于赶到了`;
        updatedNarrative = updatedNarrative.replace(shortClaimMatch[1], replacement);
        corrected = true;
        reason = reason || `修正文本中与实际距离(${formatDistanceMeters(travelEstimate.distance2D)})矛盾的耗时描述`;
      }
    }
  }

  // Soft clamp excessive walk claims for nearby campus destinations (e.g. 60m building walk taking 90 minutes with no other activity)
  if (travelEstimate.distance2D <= 250 && /几十米|一百米|隔壁|楼上|楼下/.test(updatedNarrative)) {
    const absurdLongWalk = updatedNarrative.match(/(?:走了足足|步行了)([一二三四五\d]+)\s*个?小时/);
    if (absurdLongWalk) {
      updatedNarrative = updatedNarrative.replace(absurdLongWalk[0], '只花了两三分钟便来到');
      corrected = true;
      reason = reason || '修正近距离移动被误写成数小时步行的空间冲突';
    }
  }

  return {
    updatedNarrative,
    adjustedElapsedMinutes: adjustedElapsed,
    corrected,
    reason,
  };
}

export function summarizeSpatialContextForAI(
  state: Partial<GameState> | undefined,
  maxLocations: number = 22,
  maxZones: number = 10
): string {
  if (!state) return '';
  const zones = Array.isArray(state.World_Zones) ? state.World_Zones : [];
  const locs = Array.isArray(state.World_Locations) ? state.World_Locations : [];
  const currentCoords = state.Current_Coords || { x: 0, y: 0, z: 0 };

  if (zones.length === 0 && locs.length === 0) {
    return `当前地点：${state.Location || '未知地点'}｜参考坐标：${formatCoords3D(currentCoords)}`;
  }

  const worldScale = detectWorldScale(state.World_Lore || state.Plot_Outline || '', locs, zones, state.World_Scale);
  const currentLocObj = state.Current_Location_Id
    ? locs.find((l) => l.id === state.Current_Location_Id)
    : locs.find((l) => normalizeLocationKey(l.name) === normalizeLocationKey(state.Location));
  const currentCityLabel = currentLocObj?.city ? `｜所属城市：${currentLocObj.city}${currentLocObj.region ? `(${currentLocObj.region})` : ''}` : '';

  const lines: string[] = [];
  lines.push(
    worldScale === 'grand_world'
      ? `【当前大世界空间坐标与城市层级规则（世界尺度：大世界跨地域；原点=(0,0,0)；+Y北/-Y南/-X西/+X东；同府邸房间数十米、同城地标数公里、跨城跨国数百至数千公里）】`
      : `【当前空间坐标与坐标系规则（原点=出生点(0,0,0)；+Y北 / -Y南 / -X西 / +X东 / Z高度每层≈3.5m）】`
  );
  lines.push(`- 主角当前位置：${state.Location || '未知地点'}${currentCityLabel}｜精确坐标：${formatCoords3D(currentCoords)}${state.Current_Location_Id ? ` (ID:${state.Current_Location_Id})` : ''}`);

  // Group cities summary for grand-world spatial awareness
  const cityMap = new Map<string, { region?: string; count: number; nearestDist: number }>();
  for (const l of locs) {
    if (!l.city) continue;
    const d = distance2D(l.coords, currentCoords);
    const prev = cityMap.get(l.city);
    if (!prev) {
      cityMap.set(l.city, { region: l.region, count: 1, nearestDist: d });
    } else {
      prev.count += 1;
      if (d < prev.nearestDist) prev.nearestDist = d;
    }
  }
  if (cityMap.size > 0) {
    const cityDigest = Array.from(cityMap.entries())
      .sort((a, b) => a[1].nearestDist - b[1].nearestDist)
      .map(([cName, info]) => `${cName}${info.region ? `(${info.region})` : ''}[${info.count}处·距当前约${formatDistanceMeters(info.nearestDist)}]`);
    lines.push(`- 当前已收录城市/聚落(${cityMap.size}个)：${cityDigest.join('；')}`);
  }

  if (zones.length > 0) {
    const sortedZones = [...zones].sort((a, b) => distance2D(a.center, currentCoords) - distance2D(b.center, currentCoords));
    const zoneDigest = sortedZones.slice(0, maxZones).map((z) => {
      const count = locs.filter((l) => l.zoneId === z.id || l.zoneName === z.name).length;
      const cityPrefix = z.city ? `${z.city}·` : '';
      return `${cityPrefix}${z.name}[半径约${formatDistanceMeters(z.radiusMeters)} 内含${count}处]`;
    });
    lines.push(`- 已登记具体小区域(${zones.length}个，严禁用宏观大地貌如"草原/水乡"当区域)：${zoneDigest.join('；')}`);
  }

  if (locs.length > 0) {
    const sorted = [...locs].sort((a, b) => distance3D(a.coords, currentCoords) - distance3D(b.coords, currentCoords));
    const shown = sorted.slice(0, maxLocations).map((l) => {
      const d = distance3D(l.coords, currentCoords);
      const tags: string[] = [];
      if (l.isSpawnOrigin) tags.push('出生原点');
      if (l.isOwnedBase) tags.push('主角名下据点');
      if (l.floorLabel) tags.push(l.floorLabel);
      const tagStr = tags.length > 0 ? `[${tags.join('/')}]` : '';
      const geoTag = l.city && l.zoneName
        ? `<${l.city}·${l.zoneName}>`
        : l.city
          ? `<${l.city}>`
          : l.zoneName
            ? `<${l.zoneName}>`
            : '';
      const aliasTag = l.aliases?.length ? `(别名:${l.aliases.slice(0, 3).join('/')})` : '';
      const descTag = l.description ? `｜说明:${l.description.slice(0, 28)}` : '';
      return `  · ${l.name}${aliasTag}${tagStr}${geoTag}${descTag}｜距当前${formatDistanceMeters(d)}`;
    });
    lines.push(`- 已登记三维地点（按距主角由近到远；请严格区分不同城市与不同建筑，绝不可将两处不同地点混淆或重叠生成，也勿重复新建已有场所！）：\n${shown.join('\n')}`);
  }

  if (worldScale === 'grand_world') {
    lines.push(`- 大世界距离与防混淆铁律：同院落/王府内房间相距仅几十米（步行1-3分钟）；同城不同地标相距1~10公里（步行/骑马十余分钟至1小时）；跨城/跨国相距数百至上千公里（骑马/马车需数日至十余日，御剑/遁空亦需数小时至数日）。**绝对禁止将不同城市的地点混淆为同一处（例如镇南王府与聚贤庄相距上千公里，绝不可合并或瞬移），也禁止把"契丹草原"等大地貌当作区域名！**`);
  } else {
    lines.push(`- 速度与交通约束：步行约75m/min(4.5km/h)、奔跑约165m/min、骑行约230m/min、地铁公交约380m/min+换乘、市内乘车约460m/min。严禁出现移动数公里只花两三分钟的时空穿帮！`);
  }
  return lines.join('\n');
}
