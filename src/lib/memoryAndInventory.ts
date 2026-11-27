import {
  Character,
  GameState,
  InventoryItem,
  InventoryItemType,
  WorldEventNode,
  WorldFactLock,
  WorldFactLockCategory,
} from '../types';
import {
  buildConciseTxtContent,
  isDocumentLikeItem,
  sanitizeTxtFileName,
  stripTxtExtension,
} from './txtDocuments';

// ============================================================================
// 1. UNIFIED INVENTORY DEDUPLICATION, UNIQUE SPECIAL LOCK & QUANTITY STACKING
// ============================================================================

const SPECIAL_OR_UNIQUE_REGEX =
  /(?:钥匙|门禁卡|通行证|房卡|证据|账本|流水|录音|录像|视频|合同|协议|密信|遗嘱|令牌|芯片|样本|U盘|硬盘|凭证|配方|秘籍|密匙|密钥|信物|手令|印章|公章|病历|清单|底片|档案|授权书|研究笔记|设计图|图纸|智能手机|手机|吊坠|项链|戒指|手链|玉佩|怀表|身份证|学生证|银行卡|黑卡|房产证|股权书|日记本|笔记本|手帕|发卡|照片|相片|徽章|胸针|名片|配枪|武器|法宝|宝剑)/i;

const STACKABLE_CONSUMABLE_REGEX =
  /(?:药水|药剂|丹药|药丸|止痛药|感冒药|创可贴|绷带|急救包|盒饭|便当|面包|三明治|零食|糖果|巧克力|饼干|蛋糕|苹果|水果|矿泉水|水|饮料|可乐|果汁|咖啡|奶茶|茶包|酒|红酒|啤酒|烟|香烟|灵石|金币|银币|铜币|子弹|弹药|符箓|灵符|鲜花|玫瑰|花束|礼物盒|门票|车票|餐券|优惠券|电池|材料|矿石|草药|画纸|颜料)/i;

const CORE_SPECIAL_NOUNS = [
  '智能手机', '手机', '门禁卡', '通行证', '房卡', '钥匙', '研究笔记', '设计图', '图纸',
  '授权书', '档案袋', '档案', '账本', '流水', '录音', '录像', '视频', '合同', '协议',
  '密信', '遗嘱', '令牌', '芯片', '样本', 'u盘', '硬盘', '凭证', '配方', '秘籍',
  '密匙', '密钥', '信物', '手令', '印章', '公章', '病历', '清单', '底片', '证据',
  '吊坠', '项链', '戒指', '手链', '玉佩', '怀表', '身份证', '学生证', '银行卡',
  '黑卡', '房产证', '股权书', '日记本', '笔记本', '手帕', '发卡', '照片', '相片',
  '徽章', '胸针', '名片',
];

const ZH_QTY_MAP: Record<string, number> = {
  '一': 1, '二': 2, '两': 2, '三': 3, '四': 4, '五': 5, '六': 6, '七': 7, '八': 8, '九': 9, '十': 10,
};

function parseSimpleZhQty(raw: string): number {
  const s = String(raw || '').trim();
  if (/^\d+$/.test(s)) return parseInt(s, 10);
  if (s === '十') return 10;
  if (s.includes('十')) {
    const [l, r] = s.split('十');
    return (l ? (ZH_QTY_MAP[l] || 1) : 1) * 10 + (r ? (ZH_QTY_MAP[r] || 0) : 0);
  }
  return ZH_QTY_MAP[s] ?? 1;
}

export function normalizeItemCoreKey(raw: string): string {
  return String(raw || '')
    .trim()
    .replace(/\.txt$/i, '')
    .replace(/[（(][^）)]{0,28}[）)]/g, '')
    .replace(/[【】\[\]《》「」『』"'`·•・\-\s_]/g, '')
    .replace(/(?:的|之|一枚|一把|一张|一份|一本|一根|一件|一颗|一块|一条|一只|一个|一瓶|一盒|一杯|一束)/g, '')
    .toLowerCase();
}

export function normalizeItemStrictKey(raw: string): string {
  return String(raw || '')
    .trim()
    .replace(/\.txt$/i, '')
    .replace(/[【】\[\]（）()《》「」『』"'`·•・\-\s_]/g, '')
    .toLowerCase();
}

export function parseItemNameAndQuantity(rawName: string): { baseName: string; parsedQuantity?: number } {
  let clean = String(rawName || '').trim();
  if (!clean) return { baseName: '' };

  // Trailing quantity: "矿泉水 ×3", "苹果 x2", "治疗药水*5", "面包(3个)", "灵石（共10块）"
  const trailingMatch = clean.match(
    /(?:\s*[×xX*]\s*(\d{1,4})|\s*[（(](?:共\s*)?(\d{1,4})\s*(?:个|份|瓶|盒|杯|支|颗|块|张|枚|本|束|袋|包|颗|件)?[）)])\s*$/
  );
  if (trailingMatch) {
    const qty = parseInt(trailingMatch[1] || trailingMatch[2], 10);
    const stripped = clean.slice(0, trailingMatch.index).trim();
    if (stripped && Number.isFinite(qty) && qty >= 1) {
      return { baseName: stripped, parsedQuantity: qty };
    }
  }

  // Leading quantity for non-identifier consumables: "3瓶矿泉水", "两盒巧克力" (NEVER strip "001号钥匙"!)
  if (!/^\d{2,}号/.test(clean)) {
    const leadingMatch = clean.match(/^(\d{1,3}|[二两三四五六七八九十])\s*(?:个|份|瓶|盒|杯|支|颗|块|张|包|袋|束)\s*(.{2,})$/);
    if (leadingMatch) {
      const qty = parseSimpleZhQty(leadingMatch[1]);
      const rest = leadingMatch[2].trim();
      if (rest && !SPECIAL_OR_UNIQUE_REGEX.test(rest) && Number.isFinite(qty) && qty >= 2) {
        return { baseName: rest, parsedQuantity: qty };
      }
    }
  }

  return { baseName: clean };
}

export function inferCanonicalItemType(name: string, desc: string = '', rawType?: string): InventoryItemType {
  const t = String(rawType || '').trim().toLowerCase();
  if (t === 'special' || t === 'evidence' || t === 'key' || t === 'consumable' || t === 'equipment' || t === 'normal') {
    return t as InventoryItemType;
  }
  const blob = `${name} ${desc}`;
  if (/证据|账本|流水|录音|录像|合同|协议|密信|档案|病历|授权书|凭证|遗嘱/.test(blob)) return 'evidence';
  if (/钥匙|门禁卡|房卡|通行证|令牌|密匙|密钥|手令/.test(blob)) return 'key';
  if (/样本|配方|研究|图纸|设计图|秘籍|芯片|U盘|硬盘|核心|信物|印章|吊坠|玉佩|怀表|手机/.test(blob)) return 'special';
  if (STACKABLE_CONSUMABLE_REGEX.test(blob)) return 'consumable';
  return 'normal';
}

export function isUniqueOrSpecialItem(item: string | Partial<InventoryItem> | null | undefined): boolean {
  if (!item) return false;
  if (typeof item === 'string') {
    if (STACKABLE_CONSUMABLE_REGEX.test(item) && !SPECIAL_OR_UNIQUE_REGEX.test(item)) return false;
    return SPECIAL_OR_UNIQUE_REGEX.test(item);
  }
  if (item.Unique === true || item.IsSpecial === true) return true;
  const t = String(item.Type || '').toLowerCase();
  if (t === 'special' || t === 'evidence' || t === 'key' || t === 'research' || t === 'equipment') return true;
  if (t === 'consumable' && !SPECIAL_OR_UNIQUE_REGEX.test(item.Name || '')) return false;
  return SPECIAL_OR_UNIQUE_REGEX.test(`${item.Name || ''}`);
}

export function getInventoryItemQuantity(item: string | Partial<InventoryItem> | null | undefined): number {
  if (!item) return 0;
  if (typeof item === 'string') {
    const parsed = parseItemNameAndQuantity(item);
    return isUniqueOrSpecialItem(parsed.baseName) ? 1 : Math.max(1, parsed.parsedQuantity || 1);
  }
  if (isUniqueOrSpecialItem(item)) return 1;
  const rawQty = Number(item.Quantity);
  if (Number.isFinite(rawQty) && rawQty >= 1) return Math.floor(rawQty);
  const parsed = parseItemNameAndQuantity(item.Name || '');
  return Math.max(1, parsed.parsedQuantity || 1);
}

export function formatInventoryItemLabel(item: string | InventoryItem): string {
  const name = typeof item === 'string' ? parseItemNameAndQuantity(item).baseName : parseItemNameAndQuantity(item.Name || '').baseName;
  if (!name) return '';
  const qty = getInventoryItemQuantity(item);
  return qty > 1 ? `${name} ×${qty}` : name;
}

function extractItemNumericCodes(text: string): string[] {
  return Array.from(String(text || '').matchAll(/(?:[A-Za-z]-?\d+|\d{2,}|[一二三四五六七八九十]+号)/g)).map((m) =>
    m[0].toLowerCase()
  );
}

function extractCoreSpecialNoun(text: string): string {
  const lower = String(text || '').toLowerCase();
  for (const noun of CORE_SPECIAL_NOUNS) {
    if (lower.includes(noun)) return noun;
  }
  return '';
}

function countSharedCjkBigrams(a: string, b: string): number {
  const cleanA = a.replace(/[^\u4e00-\u9fa5]/g, '');
  const cleanB = b.replace(/[^\u4e00-\u9fa5]/g, '');
  if (cleanA.length < 2 || cleanB.length < 2) return 0;
  const setA = new Set<string>();
  for (let i = 0; i <= cleanA.length - 2; i++) setA.add(cleanA.slice(i, i + 2));
  let shared = 0;
  for (let i = 0; i <= cleanB.length - 2; i++) {
    if (setA.has(cleanB.slice(i, i + 2))) shared += 1;
  }
  return shared;
}

function toNormalizedItemStruct(raw: string | Partial<InventoryItem>): InventoryItem | null {
  if (!raw) return null;
  if (typeof raw === 'string') {
    const parsed = parseItemNameAndQuantity(raw);
    if (!parsed.baseName) return null;
    const inferredType = inferCanonicalItemType(parsed.baseName);
    const isSpec = isUniqueOrSpecialItem(parsed.baseName);
    const isDoc = isDocumentLikeItem(parsed.baseName);
    const origCleanBase = stripTxtExtension(parsed.baseName);
    const displayName = isDoc ? sanitizeTxtFileName(parsed.baseName) : parsed.baseName;
    const defaultDesc = isDoc
      ? `${origCleanBase || stripTxtExtension(displayName)}（文本文件 / 简介记录）`
      : (isSpec ? `${parsed.baseName}（关键特殊物品/凭证）` : undefined);
    return {
      Name: displayName,
      Description: defaultDesc,
      Type: isDoc && inferredType === 'normal' ? 'evidence' : inferredType,
      IsSpecial: (isSpec || isDoc) || undefined,
      Unique: (isSpec || isDoc) || undefined,
      Quantity: (isSpec || isDoc) ? undefined : (parsed.parsedQuantity && parsed.parsedQuantity > 1 ? parsed.parsedQuantity : undefined),
      Identifier: (isSpec || isDoc) ? (origCleanBase || stripTxtExtension(displayName)) : undefined,
      ...(isDoc
        ? {
            IsTxtFile: true,
            FileName: displayName,
            TxtContent: buildConciseTxtContent({
              title: origCleanBase || stripTxtExtension(displayName),
              description: defaultDesc,
              isEvidence: inferredType === 'evidence',
            }),
            IsEvidence: inferredType === 'evidence' || undefined,
          }
        : {}),
    };
  }
  const parsed = parseItemNameAndQuantity(String(raw.Name || ''));
  if (!parsed.baseName) return null;
  const origCleanBase = stripTxtExtension(parsed.baseName);
  const desc = String(raw.Description || '').trim();
  const inferredType = inferCanonicalItemType(parsed.baseName, desc, raw.Type);
  const isDoc = isDocumentLikeItem({ ...raw, Name: parsed.baseName, Description: desc, Type: inferredType });
  const isSpec = isUniqueOrSpecialItem({ ...raw, Name: parsed.baseName, Type: inferredType }) || isDoc;
  const rawQty = Number(raw.Quantity);
  const qty = isSpec
    ? undefined
    : Math.max(1, Number.isFinite(rawQty) && rawQty >= 1 ? Math.floor(rawQty) : (parsed.parsedQuantity || 1));

  const fileName = isDoc ? sanitizeTxtFileName(raw.FileName || parsed.baseName) : undefined;
  const finalName = isDoc && fileName ? fileName : parsed.baseName;
  const finalDesc = desc || (isDoc ? `${origCleanBase || stripTxtExtension(finalName)}（文本文件 / 简介记录）` : (isSpec ? `${parsed.baseName}（关键特殊物品）` : undefined));
  const isEv = raw.IsEvidence !== undefined ? Boolean(raw.IsEvidence) : inferredType === 'evidence';

  return {
    id: raw.id,
    Name: finalName,
    Description: finalDesc,
    Type: isDoc && inferredType === 'normal' ? 'evidence' : inferredType,
    IsSpecial: isSpec || undefined,
    Unique: isSpec || undefined,
    Quantity: qty && qty > 1 ? qty : undefined,
    Identifier: raw.Identifier ? String(raw.Identifier).trim() : (isSpec ? (origCleanBase || stripTxtExtension(finalName)) : undefined),
    LinkedEventId: raw.LinkedEventId ? String(raw.LinkedEventId).trim() : undefined,
    Value: Number.isFinite(Number(raw.Value)) ? Number(raw.Value) : undefined,
    ...(isDoc && fileName
      ? {
          IsTxtFile: true,
          FileName: fileName,
          TxtContent: buildConciseTxtContent({
            title: stripTxtExtension(fileName),
            description: finalDesc,
            source: raw.FileSource,
            isEvidence: isEv,
            existingContent: raw.TxtContent,
          }),
          FileSource: raw.FileSource ? String(raw.FileSource).trim() : undefined,
          IsEvidence: isEv || undefined,
        }
      : {}),
  };
}

/**
 * Determines whether two inventory items represent the SAME canonical item:
 * - Strict exact match (ignoring punctuation/spaces/parenthetical decorations)
 * - Same special Identifier or LinkedEventId
 * - For unique/special items: handles LLM paraphrasing like
 *   "陆语寒儿时信物" vs "陆语寒的儿时信物（青玉吊坠）" vs "智能手机" vs "个人智能手机"
 *   while strictly separating different numbered keys (e.g. "001号钥匙" vs "002号钥匙")!
 */
export function areSameInventoryItem(aRaw: string | InventoryItem, bRaw: string | InventoryItem): boolean {
  const a: InventoryItem = typeof aRaw === 'string' ? { Name: aRaw } : aRaw;
  const b: InventoryItem = typeof bRaw === 'string' ? { Name: bRaw } : bRaw;
  const strictA = normalizeItemStrictKey(a.Name);
  const strictB = normalizeItemStrictKey(b.Name);
  if (!strictA || !strictB) return false;
  if (strictA === strictB) return true;

  const coreA = normalizeItemCoreKey(a.Name);
  const coreB = normalizeItemCoreKey(b.Name);
  if (coreA && coreB && coreA === coreB) return true;

  // Smartphone special alias
  if (/^(?:个人|我的|新款|旧款)?智能?手机$/.test(coreA) && /^(?:个人|我的|新款|旧款)?智能?手机$/.test(coreB)) {
    return true;
  }

  // Conflicting numbered codes (e.g. "001号实验室钥匙" vs "002号实验室钥匙") are ALWAYS distinct items
  const codesA = extractItemNumericCodes(`${a.Name} ${a.Identifier || ''}`);
  const codesB = extractItemNumericCodes(`${b.Name} ${b.Identifier || ''}`);
  if (codesA.length > 0 && codesB.length > 0) {
    const hasCommonCode = codesA.some((c) => codesB.includes(c));
    if (!hasCommonCode) return false;
  }

  const idA = a.Identifier ? normalizeItemCoreKey(a.Identifier) : '';
  const idB = b.Identifier ? normalizeItemCoreKey(b.Identifier) : '';
  const fnA = a.FileName ? normalizeItemCoreKey(a.FileName) : '';
  const fnB = b.FileName ? normalizeItemCoreKey(b.FileName) : '';
  if (
    (idA.length >= 2 && (idA === idB || idA === coreB || idA === fnB)) ||
    (idB.length >= 2 && (idB === coreA || idB === fnA)) ||
    (fnA.length >= 2 && fnB.length >= 2 && fnA === fnB)
  ) {
    return true;
  }

  if (a.LinkedEventId && b.LinkedEventId && a.LinkedEventId === b.LinkedEventId) {
    const nounA = extractCoreSpecialNoun(a.Name);
    const nounB = extractCoreSpecialNoun(b.Name);
    if (!nounA || !nounB || nounA === nounB) return true;
  }

  // Unique/special fuzzy containment & shared-noun guard (stops LLM paraphrasing self-duplication!)
  const specA = isUniqueOrSpecialItem(a);
  const specB = isUniqueOrSpecialItem(b);
  if (specA && specB) {
    if (coreA.length >= 3 && coreB.length >= 3 && (coreA.includes(coreB) || coreB.includes(coreA))) {
      return true;
    }
    // Check parenthetical alias overlap (e.g., "陆家玉佩（儿时信物）" vs "儿时信物")
    const fullA = normalizeItemStrictKey(`${a.Name} ${a.Identifier || ''}`);
    const fullB = normalizeItemStrictKey(`${b.Name} ${b.Identifier || ''}`);
    if (coreA.length >= 4 && fullB.includes(coreA)) return true;
    if (coreB.length >= 4 && fullA.includes(coreB)) return true;

    const nounA = extractCoreSpecialNoun(a.Name);
    const nounB = extractCoreSpecialNoun(b.Name);
    if (nounA && nounA === nounB) {
      const sharedBigrams = countSharedCjkBigrams(
        `${a.Name} ${a.Description || ''}`,
        `${b.Name} ${b.Description || ''}`
      );
      if (sharedBigrams >= 3) return true;
    }
  }

  return false;
}

function mergeTwoItemStructs(
  existing: InventoryItem,
  incoming: InventoryItem,
  qtyMode: 'keep_one' | 'add' | 'max'
): InventoryItem {
  const isSpec = isUniqueOrSpecialItem(existing) || isUniqueOrSpecialItem(incoming);
  // Prefer more specific (longer, non-generic) display name
  const bestName =
    incoming.Name.length > existing.Name.length && !/[（(]/.test(incoming.Name)
      ? incoming.Name
      : existing.Name;
  const bestDesc =
    (incoming.Description?.length || 0) > (existing.Description?.length || 0)
      ? incoming.Description
      : existing.Description;
  const bestId =
    existing.Identifier && existing.Identifier.length >= (incoming.Identifier?.length || 0)
      ? existing.Identifier
      : (incoming.Identifier || existing.Identifier);

  let nextQty: number | undefined;
  if (isSpec || qtyMode === 'keep_one') {
    nextQty = undefined; // Unique special items ALWAYS stay count = 1
  } else {
    const qA = getInventoryItemQuantity(existing);
    const qB = getInventoryItemQuantity(incoming);
    const mergedQ = qtyMode === 'add' ? Math.min(999, qA + qB) : Math.max(qA, qB);
    nextQty = mergedQ > 1 ? mergedQ : undefined;
  }

  const isTxt = Boolean(existing.IsTxtFile || incoming.IsTxtFile);
  const bestFileName = isTxt ? sanitizeTxtFileName(existing.FileName || incoming.FileName || bestName) : undefined;
  const bestTxtContent =
    (incoming.TxtContent?.length || 0) > (existing.TxtContent?.length || 0)
      ? incoming.TxtContent
      : existing.TxtContent;

  return {
    ...existing,
    ...incoming,
    Name: isTxt && bestFileName ? bestFileName : bestName,
    Description: bestDesc,
    Type: incoming.Type && incoming.Type !== 'normal' ? incoming.Type : existing.Type,
    IsSpecial: isSpec || undefined,
    Unique: isSpec || undefined,
    Quantity: nextQty,
    Identifier: bestId,
    LinkedEventId: existing.LinkedEventId || incoming.LinkedEventId,
    Value: incoming.Value ?? existing.Value,
    ...(isTxt && bestFileName
      ? {
          IsTxtFile: true,
          FileName: bestFileName,
          TxtContent: bestTxtContent,
          FileSource: existing.FileSource || incoming.FileSource,
          IsEvidence: Boolean(existing.IsEvidence || incoming.IsEvidence) || undefined,
        }
      : {}),
  };
}

function formatStoredInventoryEntry(item: InventoryItem): string | InventoryItem {
  const isSpec = isUniqueOrSpecialItem(item) || Boolean(item.IsTxtFile);
  const qty = getInventoryItemQuantity(item);
  if (
    !isSpec &&
    !item.IsTxtFile &&
    qty <= 1 &&
    !item.Description &&
    (!item.Type || item.Type === 'normal') &&
    !item.Identifier &&
    !item.LinkedEventId &&
    item.Value === undefined
  ) {
    return item.Name;
  }
  const clean: InventoryItem = { Name: item.Name };
  if (item.id) clean.id = item.id;
  if (item.Description) clean.Description = item.Description;
  if (item.Type) clean.Type = item.Type;
  if (isSpec) {
    clean.IsSpecial = true;
    clean.Unique = true;
  }
  if (!isSpec && qty > 1) {
    clean.Quantity = qty;
  }
  if (item.Identifier) clean.Identifier = item.Identifier;
  if (item.LinkedEventId) clean.LinkedEventId = item.LinkedEventId;
  if (item.IsTxtFile) {
    clean.IsTxtFile = true;
    clean.FileName = item.FileName || sanitizeTxtFileName(item.Name);
    if (item.TxtContent) clean.TxtContent = item.TxtContent;
    if (item.FileSource) clean.FileSource = item.FileSource;
    if (item.IsEvidence) clean.IsEvidence = true;
  }
  if (item.Value !== undefined) clean.Value = item.Value;
  return clean;
}

/**
 * Consolidates a single inventory array:
 * - Duplicate unique/special items ALWAYS collapse to 1 single entry (NEVER self-replicated, NEVER x18).
 * - Duplicate stackable consumables/normal items collapse into 1 slot with Quantity = sum (displayed as ×N).
 */
export function consolidateInventory(
  rawItems: Array<string | Partial<InventoryItem>> | undefined,
  options?: { mode?: 'repair_save' | 'canonical' }
): Array<string | InventoryItem> {
  const list = Array.isArray(rawItems) ? rawItems : [];
  const structs: InventoryItem[] = [];

  for (const raw of list) {
    const parsed = toNormalizedItemStruct(raw);
    if (!parsed) continue;
    const matchIdx = structs.findIndex((ex) => areSameInventoryItem(ex, parsed));
    if (matchIdx >= 0) {
      const isSpec = isUniqueOrSpecialItem(structs[matchIdx]) || isUniqueOrSpecialItem(parsed);
      structs[matchIdx] = mergeTwoItemStructs(
        structs[matchIdx],
        parsed,
        isSpec ? 'keep_one' : 'add'
      );
    } else {
      structs.push(parsed);
    }
  }

  return structs.map(formatStoredInventoryEntry);
}

/**
 * Turn-level inventory merge that prevents LLM full-inventory echoes from duplicating OR over-stacking existing items:
 * - Unique/special items: NEVER duplicated and NEVER increment quantity when already owned.
 * - Stackable items:
 *   - If `treatAddedAsDelta === true` (e.g., shopping, event rewards, freshly audited new pickups), adds quantity into the single stacked slot (`×N`).
 *   - If `treatAddedAsDelta === false` (raw LLM `saveData.Inventory` which often echoes already-owned items), merges metadata and keeps `max(prevQty, incomingQty)` without falsely doubling!
 */
export function mergeInventoryTurn(
  prevInv: Array<string | InventoryItem> | undefined,
  addedItems: Array<string | Partial<InventoryItem>> = [],
  removedItems: Array<string | Partial<InventoryItem>> = [],
  options?: { treatAddedAsDelta?: boolean }
): Array<string | InventoryItem> {
  const treatAddedAsDelta = Boolean(options?.treatAddedAsDelta);

  // 1. Consolidate previous inventory first so legacy dupes are cleaned immediately
  const structs: InventoryItem[] = [];
  for (const raw of prevInv || []) {
    const parsed = toNormalizedItemStruct(raw);
    if (!parsed) continue;
    const idx = structs.findIndex((ex) => areSameInventoryItem(ex, parsed));
    if (idx >= 0) {
      const isSpec = isUniqueOrSpecialItem(structs[idx]) || isUniqueOrSpecialItem(parsed);
      structs[idx] = mergeTwoItemStructs(structs[idx], parsed, isSpec ? 'keep_one' : 'add');
    } else {
      structs.push(parsed);
    }
  }

  // 2. Apply additions
  // Collapse duplicates inside addedItems first to detect genuine multi-gain within one turn
  const addedStructs: InventoryItem[] = [];
  for (const raw of addedItems || []) {
    const parsed = toNormalizedItemStruct(raw);
    if (!parsed) continue;
    const idx = addedStructs.findIndex((ex) => areSameInventoryItem(ex, parsed));
    if (idx >= 0) {
      const isSpec = isUniqueOrSpecialItem(addedStructs[idx]) || isUniqueOrSpecialItem(parsed);
      addedStructs[idx] = mergeTwoItemStructs(
        addedStructs[idx],
        parsed,
        isSpec ? 'keep_one' : (treatAddedAsDelta ? 'add' : 'max')
      );
    } else {
      addedStructs.push(parsed);
    }
  }

  for (const inc of addedStructs) {
    const idx = structs.findIndex((ex) => areSameInventoryItem(ex, inc));
    if (idx >= 0) {
      const isSpec = isUniqueOrSpecialItem(structs[idx]) || isUniqueOrSpecialItem(inc);
      structs[idx] = mergeTwoItemStructs(
        structs[idx],
        inc,
        isSpec ? 'keep_one' : (treatAddedAsDelta ? 'add' : 'max')
      );
    } else {
      structs.push(inc);
    }
  }

  // 3. Apply removals (decrement stacked consumables by removed qty; remove unique items cleanly)
  for (const rawRem of removedItems || []) {
    const remStruct = toNormalizedItemStruct(rawRem);
    if (!remStruct) continue;
    const remQty = getInventoryItemQuantity(remStruct);
    const idx = structs.findIndex((ex) => areSameInventoryItem(ex, remStruct));
    if (idx < 0) continue;
    const cur = structs[idx];
    const isSpec = isUniqueOrSpecialItem(cur);
    const curQty = getInventoryItemQuantity(cur);
    if (!isSpec && curQty > remQty) {
      structs[idx] = { ...cur, Quantity: curQty - remQty > 1 ? curQty - remQty : undefined };
    } else {
      structs.splice(idx, 1);
    }
  }

  return structs.map(formatStoredInventoryEntry);
}

// ============================================================================
// 2. DUAL-TRACK CHARACTER ARCHIVE: IMMUTABLE CORE ANCHOR + DYNAMIC AGENDA
// ============================================================================

function normSimpleKey(s: string): string {
  return String(s || '')
    .trim()
    .replace(/[\s·•・()（）「」『』【】\[\]'"“”]/g, '')
    .toLowerCase();
}

/**
 * Bootstraps read-only Core_Motivation / Core_Secret anchor locks on an existing or newly created character.
 * Non-destructive: preserves existing Bio/Secrets while locking Core_Motivation & Core_Secret once established.
 */
export function bootstrapCharacterAnchors(char: Character): Character {
  if (!char || !char.Name) return char;

  let coreMotivation = (char.Core_Motivation || '').trim();
  let coreSecret = (char.Core_Secret || '').trim();
  let activeAgenda = (char.Active_Agenda || '').trim();
  const agendaHistory = Array.isArray(char.Agenda_History)
    ? char.Agenda_History.map((s) => String(s || '').trim()).filter(Boolean)
    : [];

  // Derive non-destructive baseline Core_Secret from first Known_Secrets entry ONLY if absent
  if (!coreSecret && Array.isArray(char.Known_Secrets) && char.Known_Secrets.length > 0) {
    const firstSecret = String(char.Known_Secrets[0] || '').trim();
    if (firstSecret.length >= 6) {
      coreSecret = firstSecret;
    }
  }

  // Derive baseline Core_Motivation from Bio/Personality hint if template didn't explicitly fill it yet
  if (!coreMotivation && char.Bio && char.Bio.trim().length >= 12) {
    const motiveMatch = char.Bio.match(/(?:真正(?:的)?(?:目的|动机|心思|底牌|执念)|表面[^，。；]{2,20}[，,]\s*(?:实则|其实|暗中)[^。；]{4,45}|一心(?:想要|为了)[^。；]{4,35}|为了(?:守护|保护|报复|查清|摆脱|夺回)[^。；]{4,35})/);
    if (motiveMatch?.[0]) {
      coreMotivation = motiveMatch[0].trim();
    }
  }

  if (activeAgenda && agendaHistory.length === 0) {
    agendaHistory.push(activeAgenda);
  } else if (!activeAgenda && agendaHistory.length > 0) {
    activeAgenda = agendaHistory.slice(-4).join(' -> ');
  }

  const shouldLock = Boolean(char.Core_Anchor_Locked || coreMotivation || coreSecret);

  return {
    ...char,
    ...(coreMotivation ? { Core_Motivation: coreMotivation } : {}),
    ...(coreSecret ? { Core_Secret: coreSecret } : {}),
    ...(shouldLock ? { Core_Anchor_Locked: true } : {}),
    ...(activeAgenda ? { Active_Agenda: activeAgenda } : {}),
    ...(agendaHistory.length > 0 ? { Agenda_History: agendaHistory.slice(-8) } : {}),
  };
}

/**
 * Enforces dual-track character archive integrity during per-turn updates:
 * 1) Core_Motivation & Core_Secret are READ-ONLY once set/locked — AI CANNOT overwrite or fabricate a new core secret!
 * 2) Core_Secret_Revealed can ONLY transition false -> true (monotonic, never reverts) when explicitly revealed.
 * 3) Active_Agenda is APPEND-ONLY: records stage progression ("阶段A -> 阶段B") without erasing prior trajectory.
 */
export function mergeCharacterAnchorAndAgenda(
  prevChar: Character,
  patch: Partial<Character> | undefined,
  options?: { day?: number; explicitReveal?: boolean; explicitAgendaStage?: string }
): Pick<
  Character,
  | 'Core_Motivation'
  | 'Core_Secret'
  | 'Core_Secret_Revealed'
  | 'Core_Secret_Revealed_Day'
  | 'Core_Anchor_Locked'
  | 'Active_Agenda'
  | 'Agenda_History'
> {
  const prevBoot = bootstrapCharacterAnchors(prevChar);
  const day = options?.day ?? 1;

  // 1. Immutable Core_Motivation
  const prevMot = (prevBoot.Core_Motivation || '').trim();
  const patchMot = String(patch?.Core_Motivation || '').trim();
  const finalMotivation = prevMot || patchMot || undefined;

  // 2. Immutable Core_Secret (only lockable once; never overwritten by AI!)
  const prevSec = (prevBoot.Core_Secret || '').trim();
  const patchSec = String(patch?.Core_Secret || '').trim();
  const finalSecret = prevSec || patchSec || undefined;

  // 3. Monotonic reveal flag (only true once face-to-face reveal milestone triggers; never flips back!)
  const wasRevealed = Boolean(prevBoot.Core_Secret_Revealed);
  const newlyRevealed = !wasRevealed && Boolean(options?.explicitReveal || patch?.Core_Secret_Revealed === true);
  const finalRevealed = wasRevealed || newlyRevealed || undefined;
  const finalRevealedDay = wasRevealed
    ? prevBoot.Core_Secret_Revealed_Day
    : (newlyRevealed ? day : undefined);

  // 4. Append-only Active_Agenda chain
  const history = Array.isArray(prevBoot.Agenda_History) ? [...prevBoot.Agenda_History] : [];
  if (history.length === 0 && prevBoot.Active_Agenda) {
    const existingStages = prevBoot.Active_Agenda.split(/\s*(?:->|→)\s*/).map((s) => s.trim()).filter(Boolean);
    history.push(...existingStages);
  }

  const candidateStageRaw = String(options?.explicitAgendaStage || patch?.Active_Agenda || '').trim();
  if (candidateStageRaw) {
    // If patch gave a chained string "A -> B", extract the newest trailing stage so we don't duplicate old stages
    const parts = candidateStageRaw.split(/\s*(?:->|→)\s*/).map((s) => s.trim()).filter(Boolean);
    const newestStage = parts[parts.length - 1] || candidateStageRaw;
    const latestExisting = history[history.length - 1] || '';
    if (
      newestStage.length >= 3 &&
      normSimpleKey(newestStage) !== normSimpleKey(latestExisting) &&
      !normSimpleKey(latestExisting).includes(normSimpleKey(newestStage))
    ) {
      history.push(newestStage.slice(0, 60));
    }
  }

  const trimmedHistory = history.slice(-8);
  const finalAgenda = trimmedHistory.length > 0 ? trimmedHistory.slice(-4).join(' -> ') : undefined;

  return {
    Core_Motivation: finalMotivation,
    Core_Secret: finalSecret,
    Core_Secret_Revealed: finalRevealed,
    Core_Secret_Revealed_Day: finalRevealedDay,
    Core_Anchor_Locked: Boolean(prevBoot.Core_Anchor_Locked || finalMotivation || finalSecret) || undefined,
    Active_Agenda: finalAgenda,
    Agenda_History: trimmedHistory.length > 0 ? trimmedHistory : undefined,
  };
}

// ============================================================================
// 3. IRREVERSIBLE WORLD FACT LOCKS (势力资产锁 / 关系阶段锁 / 防倒退校验)
// ============================================================================

const CONQUERED_OR_TRUST_REL_REGEX =
  /(?:恋人|女友|女朋友|妻子|未婚妻|爱人|伴侣|道侣|彻底信任|完全信任|深信不疑|生死相托|归心|死心塌地|绝对信任|亲密同盟|主仆|专属|奴隶|挚爱|倾心)/;

const CONFESSED_OR_ALLY_REL_REGEX =
  /(?:摊牌|同盟|盟友|信任|交心|暧昧升温|双向奔赴|心防卸下|信赖|坦诚相待)/;

const OWNERSHIP_EVENT_REGEX =
  /(?:控股权|控股|股份|收购|接管|买下|购得|拿下|掌控|据点|总控|实控|所有权|产权|继承权)/;

const FACTION_DOWNFALL_REGEX =
  /(?:架空|削权|入狱|倒台|瓦解|破产|逐出|罢免|落网|伏法|投降|臣服|解散|彻底败北)/;

export function makeFactLockId(category: WorldFactLockCategory, subject: string): string {
  return `lock_${category}_${normSimpleKey(subject).slice(0, 24)}`;
}

/**
 * Monotonic merge for WorldFactLocks:
 * - NEVER drops old locks via sliding window.
 * - Same (category + subject) lock can only upgrade (higher stageRank or richer status), NEVER regress!
 */
export function mergeWorldFactLocks(
  prevLocks: WorldFactLock[] | undefined,
  incomingLocks: Array<Partial<WorldFactLock>> | undefined,
  currentDay: number = 1
): WorldFactLock[] {
  const out: WorldFactLock[] = [];
  const keyToIdx = new Map<string, number>();

  const upsert = (raw: Partial<WorldFactLock>) => {
    const subject = String(raw?.subject || '').trim();
    const status = String(raw?.status || '').trim();
    if (!subject || !status) return;
    const category: WorldFactLockCategory = (
      ['ownership_control', 'faction_status', 'relationship_stage', 'truth_revealed', 'irreversible_state'].includes(
        String(raw.category || '')
      )
        ? raw.category
        : 'irreversible_state'
    ) as WorldFactLockCategory;

    const key = `${category}::${normSimpleKey(subject)}`;
    const lockObj: WorldFactLock = {
      id: raw.id || makeFactLockId(category, subject),
      category,
      subject,
      status,
      stageRank: typeof raw.stageRank === 'number' && Number.isFinite(raw.stageRank) ? raw.stageRank : undefined,
      forbidRegressionHint: raw.forbidRegressionHint ? String(raw.forbidRegressionHint).trim() : undefined,
      lockedDay: Math.max(1, Number(raw.lockedDay) || currentDay),
      sourceEventId: raw.sourceEventId,
      irreversible: raw.irreversible !== false,
    };

    const existingIdx = keyToIdx.get(key);
    if (existingIdx !== undefined) {
      const prev = out[existingIdx];
      const prevRank = prev.stageRank ?? 1;
      const nextRank = lockObj.stageRank ?? prevRank;
      // Monotonic guard: NEVER downgrade a locked stageRank!
      if (nextRank < prevRank) return;
      out[existingIdx] = {
        ...prev,
        status: nextRank > prevRank || lockObj.status.length >= prev.status.length ? lockObj.status : prev.status,
        stageRank: Math.max(prevRank, nextRank),
        forbidRegressionHint: lockObj.forbidRegressionHint || prev.forbidRegressionHint,
        sourceEventId: prev.sourceEventId || lockObj.sourceEventId,
        lockedDay: Math.min(prev.lockedDay, lockObj.lockedDay),
        irreversible: true,
      };
      return;
    }

    keyToIdx.set(key, out.length);
    out.push(lockObj);
  };

  for (const l of prevLocks || []) upsert(l);
  for (const l of incomingLocks || []) upsert(l);

  return out;
}

/**
 * Automatically derives & synchronizes World_Fact_Locks from:
 * 1) Characters (conquered / deep trust / couple / revealed Core_Secret)
 * 2) Completed_Events (ownership/control gains, faction downfalls, trust/confession milestones)
 * 3) World_Locations owned bases (isOwnedBase === true)
 */
export function syncWorldFactLocksFromState(state: Partial<GameState>): WorldFactLock[] {
  const curDay = Math.max(1, Number(state.Day) || 1);
  const derived: Partial<WorldFactLock>[] = [];

  // 1. Relationship Stage & Truth Revealed Locks from Characters
  for (const ch of state.Characters || []) {
    if (!ch || !ch.Name) continue;
    const rel = String(ch.Relationship || '').trim();
    const aff = Number(ch.Affection) || 0;
    const cor = Number(ch.Corruption) || 0;
    const expBlob = (ch.Important_Experiences || []).join('；');

    if (
      aff >= 78 ||
      cor >= 78 ||
      CONQUERED_OR_TRUST_REL_REGEX.test(rel) ||
      /(?:彻底赢得.*信任|完全信任|交出.*信物|正式确立(?:恋爱|情侣|伴侣|主仆)|生死相托|归心)/.test(expBlob)
    ) {
      const stageDesc = CONQUERED_OR_TRUST_REL_REGEX.test(rel)
        ? `已确立稳定关系「${rel}」（好感${aff}/调教${cor}），已彻底赢得信任`
        : `已彻底赢得${ch.Name}的深层信任（关系:${rel || '亲密'}，好感${aff}）`;
      derived.push({
        category: 'relationship_stage',
        subject: ch.Name,
        status: stageDesc,
        stageRank: aff >= 90 || cor >= 90 ? 4 : 3,
        forbidRegressionHint: `严禁让${ch.Name}无故退回初次猜忌、试探防备或利益博弈阶段`,
        lockedDay: curDay,
      });
    } else if (
      aff >= 55 ||
      CONFESSED_OR_ALLY_REL_REGEX.test(rel) ||
      /(?:当面摊牌|彻底说开|坦诚相待|结为同盟)/.test(expBlob)
    ) {
      derived.push({
        category: 'relationship_stage',
        subject: ch.Name,
        status: `已进入坦诚/信任阶段（关系:${rel || '信赖'}，好感${aff}）`,
        stageRank: 2,
        forbidRegressionHint: `严禁退回陌生敌对或装作未曾摊牌/建立初步信任`,
        lockedDay: curDay,
      });
    }

    if (ch.Core_Secret && ch.Core_Secret_Revealed) {
      derived.push({
        category: 'truth_revealed',
        subject: `${ch.Name}的底层秘密`,
        status: `已于第${ch.Core_Secret_Revealed_Day || curDay}天当面揭穿：${ch.Core_Secret.slice(0, 60)}`,
        stageRank: 3,
        forbidRegressionHint: `禁止装作该秘密尚未揭穿或另编新秘密顶替`,
        lockedDay: ch.Core_Secret_Revealed_Day || curDay,
      });
    }
  }

  // 2. Owned Bases from 3D World Locations
  for (const loc of state.World_Locations || []) {
    if (!loc?.name || !loc.isOwnedBase) continue;
    derived.push({
      category: 'ownership_control',
      subject: loc.name,
      status: `主角已拥有/掌控据点「${loc.name}」`,
      stageRank: 3,
      forbidRegressionHint: `禁止再写主角试图重新买下或夺取已归属自己的「${loc.name}」`,
      lockedDay: loc.discoveredDay || curDay,
    });
  }

  // 3. Irreversible Outcomes from Completed_Events
  for (const ev of state.Completed_Events || []) {
    if (!ev || (ev.resolutionOutcome && ev.resolutionOutcome !== 'success' && ev.resolutionOutcome !== 'partial')) {
      continue;
    }
    const text = `${ev.title || ''} ${ev.resolutionEffectSummary || ''} ${ev.outcomes?.onSuccess?.summary || ''}`;
    const doneDay = ev.completedDay || curDay;

    if (OWNERSHIP_EVENT_REGEX.test(text)) {
      derived.push({
        category: 'ownership_control',
        subject: ev.title,
        status: (ev.resolutionEffectSummary || ev.outcomes?.onSuccess?.summary || ev.title).slice(0, 70),
        stageRank: 3,
        forbidRegressionHint: `「${ev.title}」的权属/控制权已锁定，禁止再写重新夺取已属主角的控制权`,
        lockedDay: doneDay,
        sourceEventId: ev.id,
      });
    } else if (FACTION_DOWNFALL_REGEX.test(text)) {
      derived.push({
        category: 'faction_status',
        subject: ev.title,
        status: (ev.resolutionEffectSummary || ev.outcomes?.onSuccess?.summary || ev.title).slice(0, 70),
        stageRank: 3,
        forbidRegressionHint: `该势力/反派已完成清算或削权，禁止无故复辟回满血状态`,
        lockedDay: doneDay,
        sourceEventId: ev.id,
      });
    } else if (
      (ev.category === 'romance_confession' || ev.category === 'corruption_submit' || /(?:交出.*信物|彻底信任|正式确立|当面摊牌)/.test(text)) &&
      (ev.attendees?.[0] || ev.involvedCharacters?.[0])
    ) {
      const partner = ev.attendees?.[0] || ev.involvedCharacters?.[0] || ev.title;
      derived.push({
        category: 'relationship_stage',
        subject: partner,
        status: (ev.resolutionEffectSummary || ev.outcomes?.onSuccess?.summary || ev.title).slice(0, 70),
        stageRank: 3,
        forbidRegressionHint: `已完成「${ev.title}」，禁止让${partner}倒退回博弈/猜忌阶段`,
        lockedDay: doneDay,
        sourceEventId: ev.id,
      });
    }
  }

  return mergeWorldFactLocks(state.World_Fact_Locks || [], derived, curDay);
}

export interface FactLockRegressionViolation {
  lockId: string;
  category: WorldFactLockCategory;
  subject: string;
  status: string;
  target: 'narrative' | 'option';
  optionIndex?: number;
  optionId?: string;
  reason: string;
}

const OWNERSHIP_REGRESSION_REGEX =
  /(?:重新夺回|设法夺回|夺取.*控股权|争取.*控股权|试图拿下|重新买下|重新掌管|抢回.*控制权|怎么才能拿到.*控股)/;

const RELATIONSHIP_REGRESSION_REGEX =
  /(?:试探.*底细|重新博弈|仍在博弈|互相试探|能否赢得.*初步信任|怀疑.*是不是敌人|重新审视.*可不可信|防备.*试探|试探.*是否站队|赢取.*信任)/;

const TRUTH_REGRESSION_REGEX =
  /(?:试探.*究竟隐瞒了什么|查明.*真正秘密|她到底藏着什么底牌|还没揭穿.*秘密)/;

/**
 * Post-generation anti-regression detector:
 * Inspects generated narrative & options against World_Fact_Locks to catch:
 * 1) Trying to "re-seize" ownership/control already locked to the protagonist;
 * 2) Regressing conquered / high-trust characters (stageRank >= 3) back into suspicion/mind-game bargaining;
 * 3) Treating an already-revealed Core_Secret as still hidden.
 */
export function detectFactLockRegressions(params: {
  narrative: string;
  options: Array<{ id: string; text: string }>;
  factLocks: WorldFactLock[];
  userInput?: string;
}): FactLockRegressionViolation[] {
  const { narrative, options, factLocks, userInput = '' } = params;
  if (!Array.isArray(factLocks) || factLocks.length === 0) return [];

  // Respect explicit player-initiated betrayal/breakup/sell-off
  const playerTriggeredReversal = /(?:分手|决裂|背叛|抛弃|卖掉股份|转让股权|交出控制权|驱逐)/.test(userInput);
  if (playerTriggeredReversal) return [];

  const violations: FactLockRegressionViolation[] = [];

  const subjectMatchesText = (subject: string, text: string): boolean => {
    const cleanSub = subject.replace(/的底层秘密|控股权|状态|派系/g, '').trim();
    if (cleanSub.length >= 2 && text.includes(cleanSub)) return true;
    const core = normSimpleKey(cleanSub);
    if (core.length >= 2 && normSimpleKey(text).includes(core)) return true;
    return false;
  };

  for (const lock of factLocks) {
    if (!lock.subject) continue;

    // Check Options first (very high precision & easy to fix!)
    options.forEach((opt, idx) => {
      const t = opt?.text || '';
      if (!t) return;
      if (lock.category === 'ownership_control' && OWNERSHIP_REGRESSION_REGEX.test(t) && subjectMatchesText(lock.subject, t)) {
        violations.push({
          lockId: lock.id,
          category: lock.category,
          subject: lock.subject,
          status: lock.status,
          target: 'option',
          optionIndex: idx,
          optionId: opt.id,
          reason: `选项试图“重新夺回/拿下”已归属主角的「${lock.subject}」（当前已锁定：${lock.status}）`,
        });
      }
      if (
        lock.category === 'relationship_stage' &&
        (lock.stageRank ?? 1) >= 3 &&
        RELATIONSHIP_REGRESSION_REGEX.test(t) &&
        subjectMatchesText(lock.subject, t)
      ) {
        violations.push({
          lockId: lock.id,
          category: lock.category,
          subject: lock.subject,
          status: lock.status,
          target: 'option',
          optionIndex: idx,
          optionId: opt.id,
          reason: `选项将已深度信任/攻略的「${lock.subject}」倒退回了试探博弈阶段（已锁定：${lock.status}）`,
        });
      }
      if (lock.category === 'truth_revealed' && TRUTH_REGRESSION_REGEX.test(t) && subjectMatchesText(lock.subject, t)) {
        violations.push({
          lockId: lock.id,
          category: lock.category,
          subject: lock.subject,
          status: lock.status,
          target: 'option',
          optionIndex: idx,
          optionId: opt.id,
          reason: `选项将已当面揭穿的「${lock.subject}」当作未知秘密重新试探`,
        });
      }
    });

    // Check Narrative clauses (windowed around subject mention to avoid false positives)
    const clauses = String(narrative || '').split(/[\n。！？!?]+/);
    for (const clause of clauses) {
      if (!clause.trim() || !subjectMatchesText(lock.subject, clause)) continue;
      // Ignore past-tense recollection ("回想起当初夺回控股权...")
      if (/(?:当初|曾经|以前|之前|那时|早就|已经夺回|已经掌控|早已)/.test(clause)) continue;

      if (lock.category === 'ownership_control' && OWNERSHIP_REGRESSION_REGEX.test(clause)) {
        violations.push({
          lockId: lock.id,
          category: lock.category,
          subject: lock.subject,
          status: lock.status,
          target: 'narrative',
          reason: `正文出现倒退描写（“${clause.trim().slice(0, 40)}”），与已锁定权属「${lock.subject}: ${lock.status}」冲突`,
        });
        break;
      }
      if (
        lock.category === 'relationship_stage' &&
        (lock.stageRank ?? 1) >= 3 &&
        RELATIONSHIP_REGRESSION_REGEX.test(clause)
      ) {
        violations.push({
          lockId: lock.id,
          category: lock.category,
          subject: lock.subject,
          status: lock.status,
          target: 'narrative',
          reason: `正文将已确立信任的「${lock.subject}」写回博弈试探（“${clause.trim().slice(0, 40)}”），与已锁定阶段「${lock.status}」冲突`,
        });
        break;
      }
    }
  }

  return violations;
}

// ============================================================================
// 4. THREE-TIER HIERARCHICAL MEMORY BUILDER (REPLACING "ONE-POT SUMMARY")
// ============================================================================

const LOCK_CATEGORY_LABELS: Record<WorldFactLockCategory, string> = {
  ownership_control: '权属/控制权锁',
  faction_status: '势力/反派状态锁',
  relationship_stage: '关系阶段锁',
  truth_revealed: '真相已揭露锁',
  irreversible_state: '不可逆世界事实',
};

/**
 * Builds Tier 3 (Immutable Long-Term Anchors: World Fact Locks + Character Core Motivations/Secrets + Active Agendas)
 * AND Tier 2 (Mid-Term Completed Events Causal Chain — NEVER evicted by casual chat!).
 * Designed to sit at the HIGHEST PRIORITY of Call A, Call B, Daily Events, and Short Dialogues.
 */
export function buildThreeTierLongAndMidMemoryBlock(state: Partial<GameState> | undefined): string {
  if (!state) return '';
  const sections: string[] = [];

  // -------------------------------------------------------------------------
  // TIER 3: LONG-TERM IMMUTABLE ANCHORS (永不滑动丢弃、最高优先级硬约束)
  // -------------------------------------------------------------------------
  const syncedLocks = syncWorldFactLocksFromState(state);
  const tier3Parts: string[] = [];

  if (syncedLocks.length > 0) {
    const lockLines = syncedLocks.map((l) => {
      const cat = LOCK_CATEGORY_LABELS[l.category] || '不可逆锁';
      const rankTag = l.stageRank ? ` [阶段Lv.${l.stageRank}]` : '';
      const forbid = l.forbidRegressionHint ? `｜⛔${l.forbidRegressionHint}` : '';
      return `- [${cat}${rankTag}] ${l.subject} => ${l.status}（第${l.lockedDay}天锁定${forbid}）`;
    });
    tier3Parts.push(
      `【Tier 3A · 不可逆世界事实账本 / 势力资产与关系阶段锁（最高优先级硬约束 — 永不回滚！）】\n${lockLines.join('\n')}\n铁律：凡已锁定的权属/控制权、势力倒台、真相揭露与关系阶段，严禁在正文或选项中出现“重新夺回已属于主角的控制权”或“已彻底信任的角色倒退回博弈试探”等回滚剧情！`
    );
  }

  // Dual-Track Character Anchors (Immutable Core_Motivation / Core_Secret vs Append-Only Active_Agenda)
  const anchorLines: string[] = [];
  for (const rawCh of state.Characters || []) {
    if (!rawCh?.Name) continue;
    const ch = bootstrapCharacterAnchors(rawCh);
    const pieces: string[] = [];
    if (ch.Core_Motivation) pieces.push(`底层动机[只读锁定]:${ch.Core_Motivation}`);
    if (ch.Core_Secret) {
      pieces.push(
        ch.Core_Secret_Revealed
          ? `底层底牌[第${ch.Core_Secret_Revealed_Day || '?'}天已当面揭穿]:${ch.Core_Secret}`
          : `底层底牌[只读锁定·未揭穿]:${ch.Core_Secret}`
      );
    }
    if (ch.Active_Agenda) {
      pieces.push(`当前表层议程:${ch.Active_Agenda}`);
    }
    if (pieces.length > 0) {
      anchorLines.push(`- ${ch.Name}（${ch.Relationship || '未知'}｜好感${ch.Affection ?? 0}）：${pieces.join(' ｜ ')}`);
    }
  }
  if (anchorLines.length > 0) {
    tier3Parts.push(
      `【Tier 3B · 人物双轨档案锚点（底层动机/秘密只读锁定，严禁AI随手另编新秘密顶替；表层议程仅可顺着因果追加阶段演变！）】\n${anchorLines.join('\n')}`
    );
  }

  if (tier3Parts.length > 0) {
    sections.push(tier3Parts.join('\n\n'));
  }

  // -------------------------------------------------------------------------
  // TIER 2: MID-TERM EVENT CAUSAL CHAIN (Completed_Events 永久可见，不被闲聊挤出)
  // -------------------------------------------------------------------------
  const completed = Array.isArray(state.Completed_Events) ? state.Completed_Events : [];
  const abolished = Array.isArray(state.Abolished_Events) ? state.Abolished_Events : [];
  const ongoing = (Array.isArray(state.World_Events) ? state.World_Events : []).filter(
    (e) => e && (e.status === 'in_progress' || e.status === 'triggered')
  );

  const tier2Lines: string[] = [];
  if (completed.length > 0) {
    // Sort chronologically by completedDay; keep ALL major/medium/character_arc/faction/romance events permanently!
    const sorted = [...completed].sort((a, b) => (a.completedDay || 0) - (b.completedDay || 0));
    const majorOrKey: WorldEventNode[] = [];
    const minorRoutine: WorldEventNode[] = [];
    for (const ev of sorted) {
      const isMajor =
        ev.scale === 'large' ||
        ev.scale === 'medium' ||
        ev.category === 'world_crisis' ||
        ev.category === 'faction_scheme' ||
        ev.category === 'romance_confession' ||
        ev.category === 'corruption_submit' ||
        ev.category === 'romance_crisis' ||
        ev.category === 'character_arc';
      if (isMajor) majorOrKey.push(ev);
      else minorRoutine.push(ev);
    }
    const kept = [...majorOrKey, ...minorRoutine.slice(-14)].sort(
      (a, b) => (a.completedDay || 0) - (b.completedDay || 0)
    );

    for (const ev of kept) {
      const dayTag = `第${ev.completedDay || ev.conditions?.minDay || '?'}天`;
      const outcomeLabel =
        ev.resolutionOutcome === 'failure'
          ? '失利'
          : ev.resolutionOutcome === 'partial'
            ? '部分达成'
            : ev.resolutionOutcome === 'timeout'
              ? '超时'
              : '达成';
      const who = [...(ev.attendees || []), ...(ev.involvedCharacters || [])].filter(Boolean).slice(0, 3).join('/');
      const loc = ev.location ? `@${ev.location}` : '';
      const resultText = (
        ev.resolutionEffectSummary ||
        ev.outcomes?.onSuccess?.summary ||
        ev.summary ||
        ''
      )
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 88);
      const flagsTag = ev.onCompleteFlags?.length ? `｜标记:${ev.onCompleteFlags.slice(0, 3).join(',')}` : '';
      tier2Lines.push(`- [${dayTag}·${outcomeLabel}] ${ev.title}${who ? `(${who}${loc})` : loc ? `(${loc})` : ''} → ${resultText}${flagsTag}`);
    }
  }

  // Include major abolished branches (e.g. thwarted schemes or negotiated cancellations) so AI never replays them
  const majorAbolished = abolished
    .filter((e) => e && (e.scale === 'large' || e.scale === 'medium' || e.eventArchetype === 'appointment'))
    .slice(-8);
  for (const ae of majorAbolished) {
    tier2Lines.push(`- [已作废/结束] ${ae.title}（原因：${ae.abolishReason || '已过时或被替代'}）`);
  }

  if (ongoing.length > 0) {
    for (const oe of ongoing.slice(0, 6)) {
      tier2Lines.push(`- [进行中事件线] ${oe.title}（进度：${oe.progressNote || oe.summary.slice(0, 50)}）`);
    }
  }

  if (tier2Lines.length > 0) {
    sections.push(
      `【Tier 2 · 中程事件因果链（已完结事件树永久留存 — 绝不被日常闲聊挤出窗口，严禁遗忘战果、代价与已获筹码！）】\n${tier2Lines.join('\n')}`
    );
  }

  return sections.join('\n\n');
}

/**
 * Builds Tier 1 Working Memory (last 4-5 turns verbatim) on the client before sending to the server.
 * Replaces the old "one-pot soup" truncation so recent actions, exact locations, emotions, and unfinished dialogue threads stay crystal clear.
 */
export function buildWorkingMemoryTier1Block(params: {
  history: Array<{ choice?: string; narrative?: string; gameState?: Partial<GameState> }>;
  currentState: Partial<GameState> | null | undefined;
  recentInteractions?: string[];
  prevEndTimeAnchor: string;
  prevEndLocAnchor: string;
}): string {
  const { history, recentInteractions = [], prevEndTimeAnchor, prevEndLocAnchor } = params;
  if (!Array.isArray(history) || history.length === 0) {
    return recentInteractions.length > 0
      ? `[上一幕之后进行的短交互记录]\n${recentInteractions.join('\n')}`
      : '';
  }

  // Keep the last 5 turns in Tier 1 Working Memory verbatim (zero one-pot re-summarizing!)
  const workingWindowSize = 5;
  const workingSlice = history.slice(-workingWindowSize);
  const startTurnNumber = Math.max(1, history.length - workingSlice.length + 1);
  const lastIdx = workingSlice.length - 1;

  const workingTurnBlocks: string[] = [];
  for (let i = 0; i < workingSlice.length; i++) {
    const entry = workingSlice[i];
    const turnNo = startTurnNumber + i;
    const isLatest = i === lastIdx;
    const snapDay = entry.gameState?.Day;
    const snapLoc = entry.gameState?.Location;
    const meta = [snapDay ? `第${snapDay}天` : '', snapLoc || ''].filter(Boolean).join(' · ');
    const rawNarrative = String(entry.narrative || '').trim();

    if (isLatest) {
      const latestBody = rawNarrative.length > 3200
        ? `${rawNarrative.slice(0, 420)}\n...（中段略）...\n${rawNarrative.slice(-2600)}`
        : rawNarrative;
      workingTurnBlocks.push(
        `[紧邻上一幕 · 第${turnNo}幕（必须严格紧接此处的场景、人物位置与未尽动作/对话继续输出，禁止突兀跳转或退回到前半段！）]\n[上一幕结束停驻锚点：地点=${prevEndLocAnchor}｜时间=${prevEndTimeAnchor}]\n${entry.choice ? `上一幕玩家选择：${entry.choice}\n` : ''}${latestBody}`
      );
    } else {
      // Keep full verbatim dialogue & emotional/positional details for turns -4..-2 (cap only if huge >1400 chars)
      const body = rawNarrative.length > 1400
        ? `${rawNarrative.slice(0, 320)}\n...\n${rawNarrative.slice(-1020)}`
        : rawNarrative;
      workingTurnBlocks.push(
        `[近期工作记忆 · 第${turnNo}幕${meta ? `(${meta})` : ''}]\n${entry.choice ? `玩家行动：${entry.choice}\n` : ''}${body}`
      );
    }
  }

  const interactionBlock =
    recentInteractions.length > 0
      ? `[上一幕之后进行的短交互记录]\n${recentInteractions.join('\n')}`
      : '';

  return [
    `【Tier 1 · 近期工作记忆（最近 ${workingSlice.length} 轮原话，保留动作、位置、情绪细节与未尽对话线头）】`,
    ...workingTurnBlocks,
    interactionBlock,
  ]
    .filter(Boolean)
    .join('\n\n');
}
