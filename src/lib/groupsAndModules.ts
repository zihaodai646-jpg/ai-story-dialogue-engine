import {
  AuxiliaryModuleCategory,
  AuxiliaryModuleStatus,
  AuxiliaryModuleUnlockCondition,
  Character,
  GameState,
  ProtagonistGroup,
  ProtagonistGroupMember,
  ProtagonistGroupType,
  SecondaryCharacter,
  WorldAuxiliaryModule,
  WorldEventNode,
} from '../types';
import { formatResearchDataForAIPrompt } from './researchModule';
import { formatStockDataForAIPrompt } from './stockMarketModule';
import { formatSalesDataForAIPrompt } from './marketSalesModule';
import { formatMeridianDataForAIPrompt } from './wuxiaMeridianModule';
import { formatWarfareDataForAIPrompt } from './warfareModule';

export const MAX_PROTAGONIST_GROUPS = 3;

export const GROUP_TYPE_LABELS: Record<ProtagonistGroupType, string> = {
  club: '社团 / 同好会',
  faction: '核心利益阵营',
  business: '商会 / 企业集团',
  sect: '门派 / 帮会',
  secret: '秘密结社',
  custom: '自定义团体',
};

export const MODULE_CATEGORY_LABELS: Record<AuxiliaryModuleCategory, string> = {
  research: '科研 / 药物研发',
  martial_meridian: '武学 / 经脉修炼',
  war_strategy: '战争 / 国策统一',
  finance_market: '金融 / 股票行情',
  faction_power: '势力 / 阵营博弈',
  custom: '专属扩展模块',
};

export const MODULE_STATUS_LABELS: Record<AuxiliaryModuleStatus, string> = {
  locked: '未解锁',
  partial: '阶段掌控中',
  active: '已全面掌控',
};

export interface ProtagonistGroupMutation {
  action: 'create' | 'recruit' | 'assign_role' | 'remove_member' | 'update' | 'disband';
  groupId?: string;
  groupName?: string;
  type?: ProtagonistGroupType;
  typeLabel?: string;
  charter?: string;
  baseLocation?: string;
  reputationDelta?: number;
  memberName?: string;
  role?: string;
  loyalty?: number;
  note?: string;
}

export interface WorldModuleUpdate {
  moduleId: string;
  metricUpdates?: Array<{ metricId: string; delta?: number; setValue?: number; note?: string }>;
  trackUpdates?: Array<{
    trackId: string;
    progressDelta?: number;
    setProgress?: number;
    status?: 'locked' | 'available' | 'in_progress' | 'completed';
    applyBonus?: boolean;
  }>;
  unlockIntelIds?: string[];
  assignPersonnel?: Array<{ slotId: string; assignedName?: string; sourceGroupId?: string }>;
  forceStage?: number;
  changeNote?: string;
}

function normKey(raw?: string): string {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[\s·・\-_—「」『』【】《》()（）]/g, '');
}

const INVALID_NPC_NAME_RE =
  /^(我|你|他|她|它|自己|本人|主角|大家|众人|所有人|他们|她们|有人|某人|别人|那人|此人|此女|此子|各位|诸位|兄弟|姐妹|朋友|同学|同事|部下|手下|属下|成员|人员|人员们|团体|阵营|社团|组织|帮派|商会|公司|核心|职务|职位|位置)$/;

function isPlausiblePersonName(raw: string, protagonistName?: string): boolean {
  const s = String(raw || '').trim();
  if (!s || s.length < 2 || s.length > 10) return false;
  if (INVALID_NPC_NAME_RE.test(s)) return false;
  if (/[0-9０-９，。！？：；、\s"'“”‘’()（）\[\]【】]/.test(s)) return false;
  if (protagonistName && normKey(s) === normKey(protagonistName)) return false;
  if (/(加入|担任|负责|成为|作为|成立|创办|建立|团体|社团|阵营|帮派|门派|组织|商会|公司|部门|小组)/.test(s)) {
    return false;
  }
  return true;
}

export function getActiveProtagonistGroups(groups?: ProtagonistGroup[]): ProtagonistGroup[] {
  if (!Array.isArray(groups)) return [];
  return groups.filter((g) => g && g.active !== false && String(g.name || '').trim().length > 0);
}

/**
 * Ensures any character recruited into a protagonist group (especially when assigned a role/position)
 * is tracked in either main Characters OR SecondaryCharacters.
 * - Main characters stay in Characters (no duplication).
 * - Existing SecondaryCharacters get their Identity / Relationship / Current_Status enriched with group & role.
 * - Brand-new NPCs are automatically added to SecondaryCharacters with their group & assigned role!
 */
export function ensureGroupMemberInRoster(params: {
  characters: Character[];
  secondaryCharacters: SecondaryCharacter[];
  protagonistName?: string;
  memberName: string;
  role: string;
  groupName: string;
  day: number;
  note?: string;
}): {
  secondaryCharacters: SecondaryCharacter[];
  isMainCharacter: boolean;
  rosterAction: 'protagonist' | 'main_existing' | 'secondary_updated' | 'secondary_created';
  canonicalName: string;
} {
  const cleanName = String(params.memberName || '').trim();
  const cleanRole = String(params.role || '成员').trim() || '成员';
  const cleanGroup = String(params.groupName || '').trim();
  const targetKey = normKey(cleanName);

  if (!cleanName || (params.protagonistName && targetKey === normKey(params.protagonistName))) {
    return {
      secondaryCharacters: [...(params.secondaryCharacters || [])],
      isMainCharacter: false,
      rosterAction: 'protagonist',
      canonicalName: cleanName,
    };
  }

  const mainMatch = (params.characters || []).find((c) => normKey(c.Name) === targetKey);
  if (mainMatch) {
    return {
      secondaryCharacters: [...(params.secondaryCharacters || [])],
      isMainCharacter: true,
      rosterAction: 'main_existing',
      canonicalName: mainMatch.Name,
    };
  }

  const nextSec = [...(params.secondaryCharacters || [])];
  const secIdx = nextSec.findIndex((s) => normKey(s.Name) === targetKey);
  const tagText = `${cleanGroup}·${cleanRole}`;

  if (secIdx >= 0) {
    const existing = nextSec[secIdx];
    const prevId = String(existing.Identity || '').trim();
    const hasTag = prevId.includes(cleanGroup) && prevId.includes(cleanRole);
    const nextIdentity = hasTag
      ? prevId
      : prevId
        ? `${prevId} / ${tagText}`
        : tagText;
    const prevRel = String(existing.Relationship || '').trim();
    const nextRelationship = prevRel.includes(cleanGroup)
      ? prevRel
      : prevRel
        ? `${prevRel}（${tagText}）`
        : `主角所创「${cleanGroup}」成员（${cleanRole}）`;

    nextSec[secIdx] = {
      ...existing,
      Identity: nextIdentity,
      Relationship: nextRelationship,
      Status: existing.Status === 'Dead' ? 'Dead' : 'Active',
      Current_Status: `担任「${cleanGroup}」${cleanRole}${params.note ? ` · ${params.note}` : ''}`,
      Bio:
        existing.Bio && existing.Bio.includes(cleanGroup)
          ? existing.Bio
          : `${existing.Bio ? `${existing.Bio} ` : ''}第${params.day}天加入主角所创「${cleanGroup}」，担任${cleanRole}。`,
    };
    return {
      secondaryCharacters: nextSec,
      isMainCharacter: false,
      rosterAction: 'secondary_updated',
      canonicalName: existing.Name,
    };
  }

  // Not found in Characters or SecondaryCharacters -> create new SecondaryCharacter!
  const created: SecondaryCharacter = {
    Name: cleanName,
    Identity: tagText,
    Relationship: `主角所创「${cleanGroup}」成员（${cleanRole}）`,
    Status: 'Active',
    Current_Status: `担任「${cleanGroup}」${cleanRole}`,
    Bio:
      params.note && params.note.trim().length > 0
        ? `第${params.day}天由主角吸纳加入「${cleanGroup}」，担任${cleanRole}。${params.note.trim()}`
        : `第${params.day}天由主角亲自吸纳加入「${cleanGroup}」，并委任担任${cleanRole}职务。`,
  };
  nextSec.push(created);

  return {
    secondaryCharacters: nextSec,
    isMainCharacter: false,
    rosterAction: 'secondary_created',
    canonicalName: cleanName,
  };
}

export function applyProtagonistGroupMutations(params: {
  groups?: ProtagonistGroup[];
  characters?: Character[];
  secondaryCharacters?: SecondaryCharacter[];
  protagonistName?: string;
  mutations: ProtagonistGroupMutation[];
  currentDay: number;
}): {
  groups: ProtagonistGroup[];
  secondaryCharacters: SecondaryCharacter[];
  notices: string[];
  error?: string;
} {
  let groups: ProtagonistGroup[] = Array.isArray(params.groups)
    ? params.groups.map((g) => ({ ...g, members: Array.isArray(g.members) ? g.members.map((m) => ({ ...m })) : [] }))
    : [];
  const characters = Array.isArray(params.characters) ? params.characters : [];
  let secondaryCharacters: SecondaryCharacter[] = Array.isArray(params.secondaryCharacters)
    ? params.secondaryCharacters.map((s) => ({ ...s }))
    : [];
  const notices: string[] = [];
  let error: string | undefined;

  const findGroupIdx = (m: ProtagonistGroupMutation): number => {
    if (m.groupId) {
      const idx = groups.findIndex((g) => g.id === m.groupId && g.active !== false);
      if (idx >= 0) return idx;
    }
    if (m.groupName) {
      const nk = normKey(m.groupName);
      const exact = groups.findIndex((g) => g.active !== false && normKey(g.name) === nk);
      if (exact >= 0) return exact;
      const partial = groups.findIndex(
        (g) => g.active !== false && (normKey(g.name).includes(nk) || nk.includes(normKey(g.name)))
      );
      if (partial >= 0) return partial;
    }
    const activeIndices = groups
      .map((g, i) => (g.active !== false ? i : -1))
      .filter((i) => i >= 0);
    if (activeIndices.length === 1 && (m.action === 'recruit' || m.action === 'assign_role')) {
      return activeIndices[0];
    }
    return -1;
  };

  for (const mut of params.mutations || []) {
    if (!mut || !mut.action) continue;

    if (mut.action === 'create') {
      const cleanName = String(mut.groupName || '').trim();
      if (!cleanName) {
        error = '团体名称不能为空。';
        continue;
      }
      const existingIdx = groups.findIndex((g) => g.active !== false && normKey(g.name) === normKey(cleanName));
      if (existingIdx >= 0) {
        // Update charter/base instead of duplicating
        const existing = groups[existingIdx];
        groups[existingIdx] = {
          ...existing,
          charter: mut.charter?.trim() || existing.charter,
          baseLocation: mut.baseLocation?.trim() || existing.baseLocation,
        };
        continue;
      }
      const activeCount = getActiveProtagonistGroups(groups).length;
      if (activeCount >= MAX_PROTAGONIST_GROUPS) {
        error = `主角最多同时创办并维系 ${MAX_PROTAGONIST_GROUPS} 个活跃团体，请先解散现有团体后再新建。`;
        continue;
      }
      const gType: ProtagonistGroupType = mut.type && GROUP_TYPE_LABELS[mut.type] ? mut.type : 'faction';
      const newGroup: ProtagonistGroup = {
        id: mut.groupId || `grp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: cleanName,
        type: gType,
        typeLabel: mut.typeLabel?.trim() || GROUP_TYPE_LABELS[gType],
        charter: mut.charter?.trim() || '由主角亲自发起创立的专属团体，凝聚核心成员与共同利益。',
        baseLocation: mut.baseLocation?.trim() || undefined,
        foundedDay: params.currentDay,
        reputation: 15,
        members: [],
        active: true,
      };
      groups.push(newGroup);
      notices.push(`主角创立了新团体「${newGroup.name}」（${newGroup.typeLabel}）`);
      continue;
    }

    const gIdx = findGroupIdx(mut);
    if (gIdx < 0) continue;
    const targetGroup = groups[gIdx];

    if (mut.action === 'disband') {
      groups[gIdx] = { ...targetGroup, active: false };
      notices.push(`团体「${targetGroup.name}」已宣告解散`);
      continue;
    }

    if (mut.action === 'update') {
      const nextRep =
        mut.reputationDelta !== undefined
          ? Math.max(0, Math.min(100, Math.round((targetGroup.reputation ?? 15) + mut.reputationDelta)))
          : targetGroup.reputation;
      groups[gIdx] = {
        ...targetGroup,
        name: mut.groupName?.trim() || targetGroup.name,
        charter: mut.charter?.trim() || targetGroup.charter,
        baseLocation: mut.baseLocation !== undefined ? mut.baseLocation.trim() || undefined : targetGroup.baseLocation,
        reputation: nextRep,
      };
      continue;
    }

    if (mut.action === 'remove_member') {
      const mName = String(mut.memberName || '').trim();
      if (!mName) continue;
      const before = targetGroup.members.length;
      const filtered = targetGroup.members.filter((m) => normKey(m.name) !== normKey(mName));
      if (filtered.length !== before) {
        groups[gIdx] = { ...targetGroup, members: filtered };
        notices.push(`${mName} 已退出团体「${targetGroup.name}」`);
      }
      continue;
    }

    if (mut.action === 'recruit' || mut.action === 'assign_role') {
      const rawName = String(mut.memberName || '').trim();
      if (!rawName) continue;
      if (params.protagonistName && normKey(rawName) === normKey(params.protagonistName)) continue;
      const cleanRole = String(mut.role || '核心成员').trim() || '核心成员';

      const rosterSync = ensureGroupMemberInRoster({
        characters,
        secondaryCharacters,
        protagonistName: params.protagonistName,
        memberName: rawName,
        role: cleanRole,
        groupName: targetGroup.name,
        day: params.currentDay,
        note: mut.note,
      });
      secondaryCharacters = rosterSync.secondaryCharacters;
      const finalName = rosterSync.canonicalName || rawName;

      const nextMembers = [...targetGroup.members];
      const existingMIdx = nextMembers.findIndex((m) => normKey(m.name) === normKey(finalName));
      if (existingMIdx >= 0) {
        nextMembers[existingMIdx] = {
          ...nextMembers[existingMIdx],
          name: finalName,
          role: cleanRole,
          isMainCharacter: rosterSync.isMainCharacter,
          loyalty: mut.loyalty !== undefined ? Math.max(0, Math.min(100, mut.loyalty)) : nextMembers[existingMIdx].loyalty,
          note: mut.note?.trim() || nextMembers[existingMIdx].note,
        };
        notices.push(`团体「${targetGroup.name}」调整职务：${finalName} 担任「${cleanRole}」`);
      } else {
        const entry: ProtagonistGroupMember = {
          name: finalName,
          role: cleanRole,
          isMainCharacter: rosterSync.isMainCharacter,
          joinedDay: params.currentDay,
          loyalty: mut.loyalty !== undefined ? Math.max(0, Math.min(100, mut.loyalty)) : 65,
          note: mut.note?.trim() || undefined,
        };
        nextMembers.push(entry);
        const rosterTag =
          rosterSync.rosterAction === 'secondary_created'
            ? '（已自动收录至次要人物档案）'
            : rosterSync.rosterAction === 'secondary_updated'
              ? '（已同步更新次要人物档案）'
              : '';
        notices.push(`${finalName} 加入「${targetGroup.name}」并担任「${cleanRole}」${rosterTag}`);
      }
      groups[gIdx] = { ...targetGroup, members: nextMembers };
    }
  }

  return { groups, secondaryCharacters, notices, error };
}

/**
 * Deterministic fallback extractor from main dialogue:
 * catches explicit protagonist group founding and member recruitment + role assignment
 * so even if the LLM omits Group_Updates JSON, groups & SecondaryCharacters still stay in sync!
 */
export function extractGroupMutationsFromDialogue(params: {
  userInput: string;
  narrative: string;
  existingGroups?: ProtagonistGroup[];
  knownRosterNames?: string[];
  protagonistName?: string;
}): ProtagonistGroupMutation[] {
  const mutations: ProtagonistGroupMutation[] = [];
  const activeGroups = getActiveProtagonistGroups(params.existingGroups);
  const combined = `${params.userInput || ''}\n${params.narrative || ''}`;
  const inputText = String(params.userInput || '');

  // 1. Detect explicit founding of a new group from user intent
  const foundMatch = inputText.match(
    /(?:创办|创立|成立|组建|建立)(?:一个|一座|新的)?(?:名为|叫做|叫|称作)?[「『【《“"]?([\u4e00-\u9fa5A-Za-z]{2,12}(?:社|会|堂|帮|盟|阁|楼|坊|派|宗|团|营|司|院|组|协会|同盟|商会|集团|俱乐部|研究社|后援会)?)[」』】》”"]?/
  );
  if (foundMatch?.[1]) {
    const candidateName = foundMatch[1].trim();
    const looksLikeGroup =
      /(社|会|堂|帮|盟|阁|楼|坊|派|宗|团|营|司|院|组|协会|同盟|商会|集团|俱乐部|组织|阵营|势力)$/.test(candidateName);
    if (
      looksLikeGroup &&
      activeGroups.length < MAX_PROTAGONIST_GROUPS &&
      !activeGroups.some((g) => normKey(g.name) === normKey(candidateName))
    ) {
      const inferredType: ProtagonistGroupType = /(社|俱乐部|同好会|协会|研究社)$/.test(candidateName)
        ? 'club'
        : /(商会|集团|公司|商行|坊)$/.test(candidateName)
          ? 'business'
          : /(派|宗|帮|堂|阁|门)$/.test(candidateName)
            ? 'sect'
            : /(暗|影|密|秘)/.test(candidateName)
              ? 'secret'
              : 'faction';
      mutations.push({
        action: 'create',
        groupName: candidateName,
        type: inferredType,
        charter: `主角于剧情中发起组建的「${candidateName}」`,
      });
    }
  }

  const candidateGroupNames = [
    ...activeGroups.map((g) => g.name),
    ...mutations.filter((m) => m.action === 'create' && m.groupName).map((m) => m.groupName!),
  ];
  if (candidateGroupNames.length === 0) {
    return mutations;
  }

  // 2. Detect explicit recruitment + role assignment (e.g. "让陆大有加入无量会并担任外务管事" / "任命陈默为副社长")
  const matchedGroupName =
    candidateGroupNames.find((gn) => combined.includes(gn)) ||
    (candidateGroupNames.length === 1 ? candidateGroupNames[0] : undefined);

  if (matchedGroupName) {
    const recruitPatterns: RegExp[] = [
      /(?:让|请|邀|邀请|吸纳|吸收|招揽|收编)([\u4e00-\u9fa5]{2,5})加入(?:我(?:们)?的)?[^，。！？\n]{0,16}?(?:并|且|,|，)?(?:担任|任|出任|充任|负责|当|做|委任为)[「『【“"]?([\u4e00-\u9fa5A-Za-z]{2,10})[」』】”"]?/g,
      /(?:任命|委任|封|推举|提拔|指定)([\u4e00-\u9fa5]{2,5})(?:为|担任|出任|做|当)(?:「[^」]+」)?[「『【“"]?([\u4e00-\u9fa5A-Za-z]{2,10})[」』】”"]?/g,
      /([\u4e00-\u9fa5]{2,5})(?:正式)?加入(?:了)?[「『【《“"]?([^，。！？\n「」『』【】]{2,12})[」』】》”"]?[^，。！？\n]{0,8}?(?:担任|出任|负责)[「『【“"]?([\u4e00-\u9fa5A-Za-z]{2,10})[」』】”"]?/g,
    ];

    const seenPair = new Set<string>();
    for (const rx of recruitPatterns) {
      let m: RegExpExecArray | null;
      while ((m = rx.exec(inputText)) !== null) {
        const rawPerson = m[1]?.trim();
        const rawRole = (m[3] || m[2] || '').trim();
        if (!rawPerson || !rawRole) continue;
        if (!isPlausiblePersonName(rawPerson, params.protagonistName)) continue;
        const pairKey = `${normKey(matchedGroupName)}::${normKey(rawPerson)}`;
        if (seenPair.has(pairKey)) continue;
        seenPair.add(pairKey);
        mutations.push({
          action: 'recruit',
          groupName: matchedGroupName,
          memberName: rawPerson,
          role: rawRole,
        });
      }
    }
  }

  return mutations;
}

export function formatGroupsForAIPrompt(groups?: ProtagonistGroup[]): string {
  const active = getActiveProtagonistGroups(groups);
  const header = `【主角个人团体与核心阵营（上限 ${MAX_PROTAGONIST_GROUPS} 个，当前 ${active.length}/${MAX_PROTAGONIST_GROUPS}）】`;
  if (active.length === 0) {
    return `${header}
- 当前尚未创办任何团体。主角在剧情中可随时发起创立至多 ${MAX_PROTAGONIST_GROUPS} 个团体（可为轻松社团，也可为核心利益阵营/帮会/商盟）。
- 若本轮剧情中主角**正式创立团体**或**明确让某人加入团体并担任职务**，请在 JSON 的 \`"Group_Updates"\` 数组中输出对应变更（系统会自动将担任职务的非核心人物收录或更新至 SecondaryCharacters 次要人物档案）。`;
  }
  const lines = active.map((g, idx) => {
    const memberText =
      g.members.length > 0
        ? g.members.map((m) => `${m.name}（${m.role}${m.isMainCharacter ? '·核心' : '·次要'}）`).join('、')
        : '暂无已登记成员';
    return `${idx + 1}. 「${g.name}」[${g.typeLabel || GROUP_TYPE_LABELS[g.type] || g.type}]${g.baseLocation ? ` · 据点：${g.baseLocation}` : ''} · 宗旨：${g.charter} · 成员(${g.members.length})：${memberText}`;
  });
  return `${header}
${lines.join('\n')}
- 规则：主角至多同时拥有 ${MAX_PROTAGONIST_GROUPS} 个活跃团体；若本轮吸纳成员入团或任命职务，务必在 JSON 的 \`"Group_Updates"\` 中登记（\`{"action":"recruit","groupName":"...","memberName":"...","role":"..."}\`），即便对方是路人/次要人物也会自动沉淀到次要人物名单中。`;
}

// ============================================================================
// Pluggable Auxiliary Module Framework (Architecture & Evaluator — NO concrete modules)
// ============================================================================

export function checkModuleUnlockCondition(
  cond: AuxiliaryModuleUnlockCondition | undefined,
  state: GameState
): { met: boolean; missingReasons: string[] } {
  if (!cond) return { met: true, missingReasons: [] };
  const missing: string[] = [];
  const flags = state.Plot_Flags || {};
  const completedIds = new Set((state.Completed_Events || []).map((e) => e.id));
  const currentDay = Number(state.Day || 1);
  const money = Number(state.Money ?? state.Protagonist?.Money ?? 0);
  const power = Number(state.Protagonist?.PowerSystem?.Value ?? state.Player_Stats?.Strength ?? 0);
  const intel = Number(state.Protagonist?.Intelligence ?? state.Player_Stats?.Intelligence ?? 0);
  const charm = Number(state.Protagonist?.Charm ?? state.Player_Stats?.Charm ?? 0);
  const activeGroups = getActiveProtagonistGroups(state.Protagonist_Groups);
  const hasOwnedBase =
    Boolean(flags.Has_Owned_Base || flags.Owned_Base) ||
    (state.World_Locations || []).some((loc) => Boolean(loc.isOwnedBase)) ||
    activeGroups.some((g) => Boolean(g.baseLocation));

  if (cond.requiredFlags?.length) {
    for (const fl of cond.requiredFlags) {
      if (!flags[fl]) missing.push(`需达成剧情条件「${fl}」`);
    }
  }
  if (cond.requiredAnyFlags?.length) {
    const anyMet = cond.requiredAnyFlags.some((fl) => Boolean(flags[fl]));
    if (!anyMet) {
      missing.push(cond.description || `需满足以下任意条件之一：${cond.requiredAnyFlags.join(' / ')}`);
    }
  }
  if (cond.requiredCompletedEvents?.length) {
    for (const evId of cond.requiredCompletedEvents) {
      if (!completedIds.has(evId)) missing.push(`需完成前置事件「${evId}」`);
    }
  }
  if (cond.anyCompletedEvents?.length) {
    const anyEvMet = cond.anyCompletedEvents.some((evId) => completedIds.has(evId));
    if (!anyEvMet) {
      missing.push(cond.description || `需完成任意关联事件之一：${cond.anyCompletedEvents.join(' / ')}`);
    }
  }
  if (cond.minDay !== undefined && currentDay < cond.minDay) {
    missing.push(`需推进至第 ${cond.minDay} 天（当前第 ${currentDay} 天）`);
  }
  if (cond.minMoney !== undefined && money < cond.minMoney) {
    missing.push(`需持有资金 ≥ ${cond.minMoney}`);
  }
  if (cond.minProtagonistPower !== undefined && power < cond.minProtagonistPower) {
    missing.push(`需战力/武力 ≥ ${cond.minProtagonistPower}`);
  }
  if (cond.minIntelligence !== undefined && intel < cond.minIntelligence) {
    missing.push(`需智力 ≥ ${cond.minIntelligence}`);
  }
  if (cond.minCharm !== undefined && charm < cond.minCharm) {
    missing.push(`需魅力 ≥ ${cond.minCharm}`);
  }
  if (cond.requiresOwnedBase && !hasOwnedBase) {
    missing.push('需主角实际掌控一处根据地/据点');
  }
  if (cond.requiresProtagonistGroup && activeGroups.length === 0) {
    missing.push('需主角先创办至少 1 个个人团体或势力');
  }
  if (cond.minGroupMembers !== undefined) {
    const totalMembers = activeGroups.reduce((sum, g) => sum + g.members.length, 0);
    if (totalMembers < cond.minGroupMembers) {
      missing.push(`需团体成员总数 ≥ ${cond.minGroupMembers} 人`);
    }
  }

  return {
    met: missing.length === 0,
    missingReasons: missing,
  };
}

function computeModuleTrackBonuses(mod: WorldAuxiliaryModule): {
  multiplier: number;
  breakdown: string[];
} {
  const breakdown: string[] = [];
  let bonusPct = 0;

  for (const metric of mod.metrics || []) {
    if (metric.visibleFromStage && mod.currentStage < metric.visibleFromStage) continue;
    if (metric.bonusContribution && metric.value > 0) {
      const pct = Math.round(metric.bonusContribution * 100);
      if (pct > 0) {
        bonusPct += pct;
        breakdown.push(`${metric.label} (+${pct}%)`);
      }
    }
  }

  for (const slot of mod.personnelSlots || []) {
    if (slot.unlockedFromStage && mod.currentStage < slot.unlockedFromStage) continue;
    if (slot.assignedName) {
      bonusPct += 15;
      breakdown.push(`${slot.roleTitle}:${slot.assignedName} (${slot.bonusLabel || '+15%'})`);
    }
  }

  for (const intel of mod.intelEntries || []) {
    if (intel.unlocked && intel.bonusNote) {
      bonusPct += 10;
      breakdown.push(`情报:${intel.title} (${intel.bonusNote})`);
    }
  }

  return {
    multiplier: Math.round((1 + bonusPct / 100) * 100) / 100,
    breakdown,
  };
}

/**
 * Evaluates progressive stage unlocks, bonus multipliers, and Plot_Flag propagation
 * for all mounted World_Modules on the current GameState.
 */
export function evaluateWorldModules(state: GameState): {
  modules: WorldAuxiliaryModule[];
  unlockedFlags: Record<string, boolean>;
  notices: string[];
  changed: boolean;
} {
  const rawModules = state.World_Modules;
  if (!Array.isArray(rawModules) || rawModules.length === 0) {
    return { modules: [], unlockedFlags: {}, notices: [], changed: false };
  }

  const unlockedFlags: Record<string, boolean> = {};
  const notices: string[] = [];
  let changed = false;
  const currentDay = Number(state.Day || 1);

  const nextModules = rawModules.map((orig) => {
    const mod: WorldAuxiliaryModule = {
      ...orig,
      stages: Array.isArray(orig.stages) ? orig.stages.map((s) => ({ ...s })) : [],
      metrics: Array.isArray(orig.metrics) ? orig.metrics.map((m) => ({ ...m })) : [],
      personnelSlots: Array.isArray(orig.personnelSlots) ? orig.personnelSlots.map((p) => ({ ...p })) : undefined,
      tracks: Array.isArray(orig.tracks) ? orig.tracks.map((t) => ({ ...t })) : undefined,
      intelEntries: Array.isArray(orig.intelEntries) ? orig.intelEntries.map((i) => ({ ...i })) : undefined,
      actions: Array.isArray(orig.actions) ? orig.actions.map((a) => ({ ...a })) : undefined,
    };

    const prevStatus = mod.status;
    const prevStage = mod.currentStage || 0;

    // 1. Evaluate base unlock condition if currently locked
    if (mod.status === 'locked') {
      const baseCheck = checkModuleUnlockCondition(mod.unlockCondition, state);
      if (baseCheck.met) {
        const firstStage = mod.stages.find((s) => s.stageIndex === 1) || mod.stages[0];
        mod.currentStage = Math.max(1, firstStage?.stageIndex ?? 1);
        mod.status = firstStage?.statusWhenReached || 'active';
        mod.lastUpdatedDay = currentDay;
        mod.lastChangeNote = `模块已解锁：${firstStage?.title || mod.title}`;
        unlockedFlags[`Module_${mod.id}_Unlocked`] = true;
        if (mod.status === 'active') unlockedFlags[`Module_${mod.id}_Active`] = true;
        for (const fl of firstStage?.unlockFlagsOnReach || []) unlockedFlags[fl] = true;
        notices.push(`专属模块「${mod.title}」已开启（${MODULE_STATUS_LABELS[mod.status]}）`);
        changed = true;
      }
    }

    // 2. Evaluate progressive higher stages (monotonically advancing)
    if (mod.status !== 'locked' && mod.stages.length > 0) {
      const sortedStages = [...mod.stages].sort((a, b) => a.stageIndex - b.stageIndex);
      for (const st of sortedStages) {
        if (st.stageIndex <= mod.currentStage) continue;
        const stCheck = checkModuleUnlockCondition(st.unlockCondition, state);
        if (stCheck.met) {
          mod.currentStage = st.stageIndex;
          if (st.statusWhenReached === 'active') {
            mod.status = 'active';
            unlockedFlags[`Module_${mod.id}_Active`] = true;
          }
          mod.lastUpdatedDay = currentDay;
          mod.lastChangeNote = `阶段晋升：${st.title}`;
          unlockedFlags[`Module_${mod.id}_Stage_${st.stageIndex}`] = true;
          for (const fl of st.unlockFlagsOnReach || []) unlockedFlags[fl] = true;
          notices.push(`专属模块「${mod.title}」推进至阶段 ${st.stageIndex}：${st.title}`);
          changed = true;
        }
      }
    }

    // 3. Unlock stage-gated tracks & intel + recompute track bonus multipliers
    if (mod.status !== 'locked') {
      const bonusInfo = computeModuleTrackBonuses(mod);
      if (mod.tracks) {
        mod.tracks = mod.tracks.map((tr) => {
          let nextStatus = tr.status;
          if (nextStatus === 'locked' && (!tr.unlockedFromStage || mod.currentStage >= tr.unlockedFromStage)) {
            nextStatus = 'available';
            changed = true;
          }
          if (tr.progress >= 100 && nextStatus !== 'completed') {
            nextStatus = 'completed';
            changed = true;
            for (const fl of tr.onCompleteFlags || []) unlockedFlags[fl] = true;
            notices.push(`模块「${mod.title}」里程碑达成：${tr.title}`);
          }
          return {
            ...tr,
            status: nextStatus,
            bonusMultiplier: bonusInfo.multiplier,
            bonusBreakdown: bonusInfo.breakdown,
          };
        });
      }
      if (mod.intelEntries) {
        mod.intelEntries = mod.intelEntries.map((intel) => {
          if (!intel.unlocked && intel.unlockedFromStage && mod.currentStage >= intel.unlockedFromStage) {
            changed = true;
            return { ...intel, unlocked: true };
          }
          return intel;
        });
      }
    }

    if (mod.status !== prevStatus || mod.currentStage !== prevStage) {
      changed = true;
    }
    return mod;
  });

  return { modules: nextModules, unlockedFlags, notices, changed };
}

export function applyWorldModuleUpdates(params: {
  modules?: WorldAuxiliaryModule[];
  updates: WorldModuleUpdate[];
  currentDay: number;
}): {
  modules: WorldAuxiliaryModule[];
  unlockedFlags: Record<string, boolean>;
  notices: string[];
} {
  if (!Array.isArray(params.modules) || params.modules.length === 0) {
    return { modules: [], unlockedFlags: {}, notices: [] };
  }
  const unlockedFlags: Record<string, boolean> = {};
  const notices: string[] = [];

  const nextModules = params.modules.map((orig) => {
    const updList = (params.updates || []).filter((u) => u && u.moduleId === orig.id);
    if (updList.length === 0) return orig;

    const mod: WorldAuxiliaryModule = {
      ...orig,
      metrics: (orig.metrics || []).map((m) => ({ ...m })),
      tracks: orig.tracks ? orig.tracks.map((t) => ({ ...t })) : undefined,
      intelEntries: orig.intelEntries ? orig.intelEntries.map((i) => ({ ...i })) : undefined,
      personnelSlots: orig.personnelSlots ? orig.personnelSlots.map((p) => ({ ...p })) : undefined,
    };

    for (const upd of updList) {
      if (upd.forceStage !== undefined && upd.forceStage > mod.currentStage) {
        mod.currentStage = upd.forceStage;
        const targetStage = mod.stages.find((s) => s.stageIndex === upd.forceStage);
        mod.status = targetStage?.statusWhenReached || 'active';
        unlockedFlags[`Module_${mod.id}_Stage_${upd.forceStage}`] = true;
        if (mod.status === 'active') unlockedFlags[`Module_${mod.id}_Active`] = true;
        for (const fl of targetStage?.unlockFlagsOnReach || []) unlockedFlags[fl] = true;
        notices.push(`模块「${mod.title}」进入阶段 ${mod.currentStage}`);
      }

      for (const mu of upd.metricUpdates || []) {
        const metric = mod.metrics.find((m) => m.id === mu.metricId);
        if (!metric) continue;
        const rawNext =
          mu.setValue !== undefined
            ? mu.setValue
            : metric.value + (mu.delta ?? 0);
        const clamped =
          metric.maxValue !== undefined
            ? Math.max(0, Math.min(metric.maxValue, Math.round(rawNext * 10) / 10))
            : Math.max(0, Math.round(rawNext * 10) / 10);
        metric.value = clamped;
        if (mu.note) metric.note = mu.note;
      }

      if (mod.personnelSlots && upd.assignPersonnel?.length) {
        for (const ap of upd.assignPersonnel) {
          const slot = mod.personnelSlots.find((s) => s.id === ap.slotId);
          if (!slot) continue;
          slot.assignedName = ap.assignedName?.trim() || undefined;
          slot.sourceGroupId = ap.sourceGroupId;
        }
      }

      if (mod.intelEntries && upd.unlockIntelIds?.length) {
        for (const iid of upd.unlockIntelIds) {
          const entry = mod.intelEntries.find((i) => i.id === iid);
          if (entry && !entry.unlocked) {
            entry.unlocked = true;
            notices.push(`模块「${mod.title}」解锁关键情报：${entry.title}`);
          }
        }
      }

      const bonusInfo = computeModuleTrackBonuses(mod);
      if (mod.tracks && upd.trackUpdates?.length) {
        for (const tu of upd.trackUpdates) {
          const tr = mod.tracks.find((t) => t.id === tu.trackId);
          if (!tr) continue;
          if (tu.status) tr.status = tu.status;
          let nextProg = tr.progress;
          if (tu.setProgress !== undefined) {
            nextProg = tu.setProgress;
          } else if (tu.progressDelta !== undefined) {
            const mult = tu.applyBonus !== false ? bonusInfo.multiplier : 1;
            nextProg = tr.progress + tu.progressDelta * mult;
          }
          tr.progress = Math.max(0, Math.min(100, Math.round(nextProg * 10) / 10));
          tr.bonusMultiplier = bonusInfo.multiplier;
          tr.bonusBreakdown = bonusInfo.breakdown;
          if (tr.progress >= 100 && tr.status !== 'completed') {
            tr.status = 'completed';
            for (const fl of tr.onCompleteFlags || []) unlockedFlags[fl] = true;
            notices.push(`模块「${mod.title}」完成目标：${tr.title}`);
          } else if (tr.progress > 0 && tr.status === 'available') {
            tr.status = 'in_progress';
          }
        }
      }

      mod.lastUpdatedDay = params.currentDay;
      if (upd.changeNote) mod.lastChangeNote = upd.changeNote;
    }

    return mod;
  });

  return { modules: nextModules, unlockedFlags, notices };
}

/**
 * Formats mounted auxiliary modules for the main dialogue AI prompt.
 * Returns empty string when no modules exist on the template (zero prompt bloat on standard templates!).
 */
export function formatWorldModulesForAIPrompt(
  modules?: WorldAuxiliaryModule[],
  worldEvents?: WorldEventNode[]
): string {
  if (!Array.isArray(modules) || modules.length === 0) return '';

  const visibleModules = modules.filter((m) => m.status !== 'locked' || !m.hiddenWhileLocked);
  if (visibleModules.length === 0) return '';

  const eventMap = new Map((worldEvents || []).map((e) => [e.id, e]));
  const sections: string[] = [];

  for (const mod of visibleModules) {
    const curStageObj = mod.stages.find((s) => s.stageIndex === mod.currentStage);
    if (mod.status === 'locked') {
      const lockedMeridianDetail = mod.meridianData ? `\n${formatMeridianDataForAIPrompt(mod)}` : '';
      sections.push(
        `- 「${mod.title}」[未解锁]：${mod.unlockCondition?.description || '需满足前置剧情条件后方可激活'}（未解锁前严禁提前开放其核心操作）。${lockedMeridianDetail}`
      );
      continue;
    }

    const visibleMetrics = (mod.metrics || [])
      .filter((m) => !m.visibleFromStage || mod.currentStage >= m.visibleFromStage)
      .map((m) => `${m.label}:${m.value}${m.unit || ''}${m.maxValue ? `/${m.maxValue}` : ''}`)
      .join(' | ');

    const assignedStaff = (mod.personnelSlots || [])
      .filter((s) => (!s.unlockedFromStage || mod.currentStage >= s.unlockedFromStage) && s.assignedName)
      .map((s) => `${s.roleTitle}=${s.assignedName}`)
      .join('、');

    const activeTracks = (mod.tracks || [])
      .filter((t) => t.status === 'in_progress' || t.status === 'available')
      .slice(0, 3)
      .map((t) => `${t.title}(${t.progress}%${t.bonusMultiplier && t.bonusMultiplier > 1 ? `,加成×${t.bonusMultiplier}` : ''})`)
      .join('；');

    const linkedEvs = (mod.linkedEventIds || [])
      .map((id) => eventMap.get(id))
      .filter((e): e is WorldEventNode => Boolean(e))
      .slice(0, 3)
      .map((e) => `${e.title}[${e.status}]`)
      .join('、');

    const specializedDetail = [
      mod.researchData ? formatResearchDataForAIPrompt(mod) : '',
      mod.stockData ? formatStockDataForAIPrompt(mod) : '',
      mod.salesData ? formatSalesDataForAIPrompt(mod) : '',
      mod.meridianData ? formatMeridianDataForAIPrompt(mod) : '',
      mod.warfareData ? formatWarfareDataForAIPrompt(mod) : '',
    ]
      .filter(Boolean)
      .join('\n');

    sections.push(
      `- 「${mod.title}」[${MODULE_STATUS_LABELS[mod.status]}·阶段${mod.currentStage}${curStageObj ? `:${curStageObj.title}` : ''}]
  ${mod.narrativeRolePrompt ? `剧情职责：${mod.narrativeRolePrompt}` : `概览：${mod.summary}`}
  ${visibleMetrics ? `核心数值：${visibleMetrics}` : ''}
  ${assignedStaff ? `在岗人员：${assignedStaff}` : ''}
  ${activeTracks ? `推进项目：${activeTracks}` : ''}
  ${linkedEvs ? `关联事件集群：${linkedEvs}` : ''}${specializedDetail ? `\n${specializedDetail}` : ''}`
    );
  }

  return `【专属辅助模块实时状态与剧情联动】
${sections.join('\n')}
- 联动要求：若本轮剧情实质推进了上述模块的资源、经费、情报、军力、修炼或研发进度，请在正文自然体现其实际作用与加成效果，并在 JSON 的 \`"Module_Updates"\` 中返回对应数值/进度增量。`;
}
