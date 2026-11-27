import type { GameTemplate, Character, Protagonist, NarrativeEngineMode, WorldEventNode, PriceTableEntry, WorldZone, WorldLocation, Coords3D } from '../src/types.ts';
import {
  computeCalendarDate,
  formatClockString,
  validateAndRepairEventGraph,
  ensureLargeEventFollowups,
  normalizeCharacterAgeAndBirthday,
  deduplicateGameRoster,
  isSameAsProtagonist,
  mergeInventoryList,
  getInventoryItemName,
  buildDefaultPriceTable,
  syncProtagonistAndPlayerStats,
  computeStatusLabel,
  initializeSpatialFallbackMap,
  resolveOrCreateLocation,
  syncEventsWithWorldLocations,
  mergeWorldZones,
  mergeWorldLocations,
  ensureZoneEnclosesLocations,
  bootstrapCharacterAnchors,
  syncWorldFactLocksFromState,
  inferWorldPowerSystemProfile,
  sanitizeCharacterPowerSystem,
} from './dialoguePipeline.ts';

export interface TempGenerationData {
  mode: 'novel' | 'original';
  narrativeMode: NarrativeEngineMode;
  eventImmersive: boolean;
  novelInfo?: { name: string; chapter: string };
  novelResearch?: string;
  realityMode: boolean;
  names: {
    protagonist: string;
    romanceableFemales: string[];
  };
  protagonist: Partial<Protagonist>;
  romanceableFemales: Character[];
  powerSystem: {
    enabled: boolean;
    systemName?: string;
    details?: any;
  };
  plots: string[];
  plotOutline: string;
  worldLore: string;
  worldEvents: WorldEventNode[];
  worldZones?: WorldZone[];
  worldLocations?: WorldLocation[];
  priceTable?: PriceTableEntry[];
  secondaryCharacters: any[];
  metadata: {
    name: string;
    description: string;
    intro: string;
    plotTransition?: string;
    initialLocation?: string;
    startYear?: number;
    startMonth?: number;
    startDayOfMonth?: number;
    initialHour?: number;
    initialMinute?: number;
  };
  onlineStatus: Record<string, string>;
  bugCheckResults?: string;
}

const normalizeCharacterStatus = (status?: string): string => {
  const s = (status || '').trim().toLowerCase();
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
    s === '在线'
  ) {
    return 'Active';
  }
  return 'Offline';
};

const roundToOneDecimal = (val: any, fallback = 0): number => {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.round(num * 10) / 10;
};

export function normalizePersonKey(name: string): string {
  return String(name || '')
    .trim()
    .replace(/[（(][^）)]*[）)]\s*$/g, '')
    .replace(/[\s·•・.。'"]/g, '')
    .toLowerCase();
}

export function extractEntityKeys(entity: { Name?: string; Aliases?: string[] } | string | null | undefined): string[] {
  if (!entity) return [];
  if (typeof entity === 'string') {
    const k = normalizePersonKey(entity);
    return k ? [k] : [];
  }
  const keys = new Set<string>();
  const rawName = String(entity.Name || '').trim();
  if (rawName) {
    const baseKey = normalizePersonKey(rawName);
    if (baseKey) keys.add(baseKey);
    const parenMatches = rawName.match(/[（(]([^）)]{1,24})[）)]/g);
    if (parenMatches) {
      for (const m of parenMatches) {
        const inner = m.slice(1, -1).trim();
        const innerKey = normalizePersonKey(inner);
        if (innerKey && innerKey.length >= 2) keys.add(innerKey);
      }
    }
  }
  if (Array.isArray(entity.Aliases)) {
    for (const alias of entity.Aliases) {
      const aKey = normalizePersonKey(String(alias || ''));
      if (aKey) keys.add(aKey);
    }
  }
  return Array.from(keys);
}

export function mergeUniqueStringList(existing?: string[], incoming?: string[]): string[] {
  const result: string[] = [];
  const seen = new Set<string>();
  for (const item of [...(existing || []), ...(incoming || [])]) {
    const clean = String(item || '').trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      result.push(clean);
    }
  }
  return result;
}

export function deduplicateSecondaryCharacters<
  T extends { Name?: string; Aliases?: string[]; Identity?: string; Bio?: string; Status?: string; IsDead?: boolean; Death_Reason?: string; Dead_At_Day?: number }
>(
  secondaryCharacters: T[],
  protagonistName: string,
  femaleCharacters: Array<{ Name?: string; Aliases?: string[] }>,
  protagonistAliases?: string[]
): T[] {
  if (!Array.isArray(secondaryCharacters)) return [];

  const reservedKeys = new Set<string>();
  for (const k of extractEntityKeys({ Name: protagonistName, Aliases: protagonistAliases })) {
    reservedKeys.add(k);
  }

  for (const fc of femaleCharacters || []) {
    for (const k of extractEntityKeys(fc)) {
      reservedKeys.add(k);
    }
  }

  const keyToResultIndex = new Map<string, number>();
  const filtered: T[] = [];

  for (const sc of secondaryCharacters) {
    if (!sc || typeof sc !== 'object') continue;
    const rawName = String(sc.Name || '').trim();
    if (!rawName) continue;
    const scKeys = extractEntityKeys(sc);
    if (scKeys.length === 0) continue;

    // Directly delete secondary characters matching protagonist or romanceable females (by Name or Aliases)
    if (scKeys.some((k) => reservedKeys.has(k))) continue;

    // If matching an already-seen secondary character by Name or Aliases, merge instead of duplicating
    let existingIdx: number | undefined;
    for (const k of scKeys) {
      if (keyToResultIndex.has(k)) {
        existingIdx = keyToResultIndex.get(k);
        break;
      }
    }

    if (existingIdx !== undefined) {
      const prev = filtered[existingIdx];
      const mergedAliases = mergeUniqueStringList(
        [...(prev.Aliases || []), ...(prev.Name && prev.Name !== rawName ? [prev.Name] : [])],
        [...(sc.Aliases || []), ...(prev.Name && sc.Name !== prev.Name ? [rawName] : [])]
      ).filter((a) => normalizePersonKey(a) !== normalizePersonKey(prev.Name || ''));

      const mergedIsDead = Boolean(prev.IsDead) || prev.Status === 'Dead' || Boolean(sc.IsDead) || normalizeCharacterStatus(sc.Status) === 'Dead';
      filtered[existingIdx] = {
        ...prev,
        Aliases: mergedAliases,
        Identity: (sc.Identity && sc.Identity.length > (prev.Identity || '').length) ? sc.Identity : prev.Identity,
        Bio: (sc.Bio && sc.Bio.length > (prev.Bio || '').length) ? sc.Bio : prev.Bio,
        Status: mergedIsDead ? 'Dead' : (prev.Status === 'Active' || sc.Status === 'Active' ? 'Active' : prev.Status || sc.Status),
        IsDead: mergedIsDead,
        Death_Reason: prev.Death_Reason || sc.Death_Reason,
        Dead_At_Day: prev.Dead_At_Day ?? sc.Dead_At_Day,
      };
      for (const k of scKeys) keyToResultIndex.set(k, existingIdx);
      continue;
    }

    const idx = filtered.length;
    filtered.push(sc);
    for (const k of scKeys) keyToResultIndex.set(k, idx);
  }

  return filtered;
}

export class TemplateGenerator {
  private tempData: TempGenerationData | null = null;

  initialize(
    mode: 'novel' | 'original',
    novelName?: string,
    novelChapter?: string,
    realityMode: boolean = false,
    narrativeMode: NarrativeEngineMode = 'linear',
    eventImmersive: boolean = false
  ) {
    this.tempData = {
      mode,
      narrativeMode,
      eventImmersive: Boolean(eventImmersive),
      novelInfo: novelName ? { name: novelName, chapter: novelChapter || '第一章' } : undefined,
      realityMode,
      names: { protagonist: '', romanceableFemales: [] },
      protagonist: {},
      romanceableFemales: [],
      powerSystem: { enabled: false },
      plots: [],
      plotOutline: '',
      worldLore: '',
      worldEvents: [],
      worldZones: [],
      worldLocations: [],
      priceTable: [],
      secondaryCharacters: [],
      metadata: { name: '', description: '', intro: '', plotTransition: '' },
      onlineStatus: {}
    };
    return this.tempData;
  }

  getTempData() {
    return this.tempData;
  }

  isCleared(): boolean {
    return this.tempData === null;
  }

  setNovelResearch(research: string) {
    if (!this.tempData) throw new Error("Temp data not initialized");
    this.tempData.novelResearch = research;
  }

  setNames(protagonist: string, females: string[]) {
    if (!this.tempData) throw new Error("Temp data not initialized");
    this.tempData.names = { protagonist, romanceableFemales: females };
  }

  setProtagonist(data: Partial<Protagonist>) {
    if (!this.tempData) throw new Error("Temp data not initialized");
    this.tempData.protagonist = { ...this.tempData.protagonist, ...data };
  }

  setFemales(females: Character[]) {
    if (!this.tempData) throw new Error("Temp data not initialized");
    this.tempData.romanceableFemales = females;
  }

  setPowerSystem(enabled: boolean, systemName?: string, details?: any) {
    if (!this.tempData) throw new Error("Temp data not initialized");
    this.tempData.powerSystem = { enabled, systemName, details };
  }

  setPlots(plots: string[]) {
    if (!this.tempData) throw new Error("Temp data not initialized");
    this.tempData.plots = plots;
  }

  setPlotOutline(outline: string) {
    if (!this.tempData) throw new Error("Temp data not initialized");
    this.tempData.plotOutline = outline || '';
  }

  setWorldLore(lore: string) {
    if (!this.tempData) throw new Error("Temp data not initialized");
    this.tempData.worldLore = lore || '';
  }

  setWorldEvents(events: WorldEventNode[]) {
    if (!this.tempData) throw new Error("Temp data not initialized");
    this.tempData.worldEvents = Array.isArray(events) ? events : [];
  }

  setPriceTable(table: PriceTableEntry[]) {
    if (!this.tempData) throw new Error("Temp data not initialized");
    this.tempData.priceTable = Array.isArray(table) ? table : [];
  }

  setSpatialMap(zones: WorldZone[], locations: WorldLocation[]) {
    if (!this.tempData) throw new Error("Temp data not initialized");
    this.tempData.worldZones = Array.isArray(zones) ? zones : [];
    this.tempData.worldLocations = Array.isArray(locations) ? locations : [];
  }

  setSecondaryCharacters(chars: any[]) {
    if (!this.tempData) throw new Error("Temp data not initialized");
    this.tempData.secondaryCharacters = chars;
  }

  setMetadata(
    name: string,
    description: string,
    intro: string,
    plotTransition?: string,
    sceneInit?: {
      initialLocation?: string;
      startYear?: number;
      startMonth?: number;
      startDayOfMonth?: number;
      initialHour?: number;
      initialMinute?: number;
    }
  ) {
    if (!this.tempData) throw new Error("Temp data not initialized");
    this.tempData.metadata = {
      name,
      description,
      intro,
      plotTransition: plotTransition ?? this.tempData.metadata.plotTransition,
      initialLocation: sceneInit?.initialLocation || this.tempData.metadata.initialLocation,
      startYear: sceneInit?.startYear ?? this.tempData.metadata.startYear,
      startMonth: sceneInit?.startMonth ?? this.tempData.metadata.startMonth,
      startDayOfMonth: sceneInit?.startDayOfMonth ?? this.tempData.metadata.startDayOfMonth,
      initialHour: sceneInit?.initialHour ?? this.tempData.metadata.initialHour,
      initialMinute: sceneInit?.initialMinute ?? this.tempData.metadata.initialMinute,
    };
  }

  setOnlineStatus(status: Record<string, string>) {
    if (!this.tempData) throw new Error("Temp data not initialized");
    this.tempData.onlineStatus = status;
  }

  setBugCheckResults(results: string) {
    if (!this.tempData) throw new Error("Temp data not initialized");
    this.tempData.bugCheckResults = results;
  }

  finalize(): GameTemplate {
    if (!this.tempData) throw new Error("Temp data not initialized");

    const {
      metadata,
      protagonist,
      romanceableFemales,
      plots,
      plotOutline,
      worldLore,
      worldEvents,
      priceTable,
      narrativeMode,
      eventImmersive,
      secondaryCharacters,
      onlineStatus,
      powerSystem,
      novelInfo,
      realityMode,
    } = this.tempData;
    const worldPowerProfile = inferWorldPowerSystemProfile(
      `${worldLore || ''} ${plotOutline || ''} ${metadata?.description || ''} ${metadata?.name || ''} ${novelInfo?.name || ''}`,
      powerSystem?.systemName
    );
    const globalSystemName = worldPowerProfile.systemName;

    const sanitizeChar = (c: any, isProtagonist = false): Character => {
      if (!c || typeof c !== 'object') {
        c = { Name: isProtagonist ? "主角" : "未知角色" };
      }

      const sanitizePower = (p: any) =>
        sanitizeCharacterPowerSystem(
          p
            ? {
                ...p,
                SystemName: p?.SystemName && !/^(?:基础能力|未知能力|无)$/.test(String(p.SystemName)) ? p.SystemName : globalSystemName,
                Importance: p?.Importance || worldPowerProfile.importance,
              }
            : {
                SystemName: globalSystemName,
                Importance: worldPowerProfile.importance,
              },
          worldPowerProfile
        );

      const mapRels = (rels: any) => {
        if (!rels) return {};
        if (typeof rels === 'string') return {};
        if (Array.isArray(rels)) {
          return rels.reduce((acc: any, curr: any) => {
            if (curr && typeof curr === 'object' && curr.CharacterName) {
              acc[curr.CharacterName] = curr.Relation || "认识";
            } else if (curr && typeof curr === 'object' && curr.Name) {
              acc[curr.Name] = curr.Relation || curr.Relationship || "认识";
            }
            return acc;
          }, {});
        }
        if (rels && typeof rels === 'object') return rels;
        return {};
      };

      const resolvedStatus = isProtagonist
        ? 'Active'
        : normalizeCharacterStatus((c.Name && onlineStatus[c.Name]) ? onlineStatus[c.Name] : c.Status);

      const clampedAffection = isProtagonist
        ? 0
        : Math.min(20, Math.max(0, roundToOneDecimal(c.Affection, 0)));
      const clampedCorruption = isProtagonist
        ? 0
        : Math.min(20, Math.max(0, roundToOneDecimal(c.Corruption, 0)));

      const parsedAgeNum = Number(c.Age);
      const baseChar: Character = {
        Name: c.Name || (isProtagonist ? "主角" : "未知角色"),
        Age: (Number.isFinite(parsedAgeNum) && parsedAgeNum >= 12 && parsedAgeNum <= 120 ? Math.round(parsedAgeNum) : undefined) as any,
        Birthday: c.Birthday ? String(c.Birthday).trim() : undefined,
        Birth_Month: typeof c.Birth_Month === 'number' ? c.Birth_Month : undefined,
        Birth_Day: typeof c.Birth_Day === 'number' ? c.Birth_Day : undefined,
        Birth_Year: typeof c.Birth_Year === 'number' ? c.Birth_Year : undefined,
        Bio: c.Bio || "",
        Personality: c.Personality || "",
        Appearance: c.Appearance || "",
        Outfit: c.Outfit || "",
        Relationship: c.Relationship || (isProtagonist ? "自己" : "陌生"),
        Affection: clampedAffection,
        Initial_Affection: clampedAffection,
        Corruption: clampedCorruption,
        Initial_Corruption: clampedCorruption,
        Status: resolvedStatus,
        Tension_Level: c.Tension_Level || "平静",
        Current_Status: c.Current_Status || (resolvedStatus === 'Dead' ? "已故" : "空闲"),
        Known_Secrets: Array.isArray(c.Known_Secrets) ? c.Known_Secrets : [],
        Core_Motivation: c.Core_Motivation ? String(c.Core_Motivation).trim() : undefined,
        Core_Secret: c.Core_Secret ? String(c.Core_Secret).trim() : undefined,
        Core_Anchor_Locked: Boolean(c.Core_Motivation || c.Core_Secret) || undefined,
        Active_Agenda: c.Active_Agenda ? String(c.Active_Agenda).trim() : undefined,
        Agenda_History: c.Active_Agenda ? [String(c.Active_Agenda).trim()] : undefined,
        Recent_Experiences: c.Recent_Experiences || "暂无近期经历",
        Important_Experiences: Array.isArray(c.Important_Experiences) ? c.Important_Experiences : [],
        Inventory: Array.isArray(c.Inventory) ? c.Inventory : [],
        Inter_Relationships: mapRels(c.Inter_Relationships),
        Plot_Trajectory: Array.isArray(c.Plot_Trajectory) ? c.Plot_Trajectory : [],
        PowerSystem: sanitizePower(c.PowerSystem),
        Charm: Number(c.Charm) || 50,
        Intelligence: Number(c.Intelligence) || 50,
        Wisdom: Number(c.Wisdom) || 50,
        Aliases: mergeUniqueStringList(Array.isArray(c.Aliases) ? c.Aliases : []),
        Identity: c.Identity ? String(c.Identity).trim() : undefined,
        IsDead: resolvedStatus === 'Dead' || Boolean(c.IsDead),
        Death_Reason: c.Death_Reason ? String(c.Death_Reason).trim() : undefined,
        Dead_At_Day: typeof c.Dead_At_Day === 'number' ? c.Dead_At_Day : undefined,
      };
      return baseChar;
    };

    const initCal = computeCalendarDate(
      metadata?.startYear ?? 2025,
      metadata?.startMonth ?? 9,
      metadata?.startDayOfMonth ?? 1,
      0
    );

    const initStamina = protagonist.Stamina !== undefined && Number.isFinite(Number(protagonist.Stamina))
      ? Math.max(0, Math.min(100, Math.round(Number(protagonist.Stamina))))
      : 92;
    const initStatusScore = protagonist.StatusScore !== undefined && Number.isFinite(Number(protagonist.StatusScore))
      ? Math.max(5, Math.min(100, Math.round(Number(protagonist.StatusScore))))
      : 86;
    const normalizedInitInventory = mergeInventoryList(
      ['智能手机'],
      Array.isArray(protagonist.Inventory) ? protagonist.Inventory : []
    );

    const finalProtagonistRaw: Protagonist = normalizeCharacterAgeAndBirthday(
      {
        ...sanitizeChar(protagonist, true),
        Name: protagonist.Name || "主角",
        Character_Origin: 'initial',
        Money: Number(protagonist.Money) || 1000,
        Stamina: initStamina,
        StatusScore: initStatusScore,
        StatusLabel: computeStatusLabel(initStatusScore, initStamina <= 25),
        Inventory: normalizedInitInventory.map(getInventoryItemName),
        Status: 'Active',
      },
      initCal,
      0,
      true
    );
    const finalProtagonist: Protagonist = {
      ...finalProtagonistRaw,
      Character_Origin: 'initial',
      Initial_Age: finalProtagonistRaw.Age,
    };

    const rawCharacters = Array.isArray(romanceableFemales)
      ? romanceableFemales
          .filter((f) => f && !isSameAsProtagonist(f, finalProtagonist))
          .map((f, idx) => {
            const norm = normalizeCharacterAgeAndBirthday(
              { ...sanitizeChar(f, false), Character_Origin: 'initial' },
              initCal,
              idx + 1,
              true,
              finalProtagonist.Age
            );
            return { ...norm, Character_Origin: 'initial' as const, Initial_Age: norm.Age };
          })
      : [];

    const rawSecondaryChars = Array.isArray(secondaryCharacters)
      ? secondaryCharacters.map((sc: any) => ({
          Name: String(sc?.Name || "无名配角").trim(),
          Status: normalizeCharacterStatus(sc?.Status),
          Bio: sc?.Bio || "",
          Aliases: mergeUniqueStringList(Array.isArray(sc?.Aliases) ? sc.Aliases : []),
          Identity: sc?.Identity ? String(sc.Identity).trim() : undefined,
          IsDead: normalizeCharacterStatus(sc?.Status) === 'Dead' || Boolean(sc?.IsDead),
          Death_Reason: sc?.Death_Reason ? String(sc?.Death_Reason).trim() : undefined,
          Dead_At_Day: typeof sc?.Dead_At_Day === 'number' ? sc.Dead_At_Day : undefined,
          Gender: sc?.Gender,
          Species: sc?.Species,
        }))
      : [];

    const dedupedRoster = deduplicateGameRoster(
      finalProtagonist.Name,
      finalProtagonist.Aliases,
      rawCharacters,
      deduplicateSecondaryCharacters(rawSecondaryChars, finalProtagonist.Name, rawCharacters, finalProtagonist.Aliases),
      finalProtagonist
    );
    const finalCharacters = dedupedRoster.characters.map((c) => bootstrapCharacterAnchors(c));
    const finalSecondaryChars = dedupedRoster.secondaryCharacters;

    const cleanedPlots = Array.isArray(plots)
      ? plots.map(p => (typeof p === 'string' ? p.trim() : String(p || '').trim())).filter(Boolean)
      : [];

    const templateId = `temp-${Date.now()}`;
    const templateName = metadata?.name || "未命名剧本";
    const templateDesc = metadata?.description || "无简介";
    const defaultTransition = metadata?.plotTransition?.trim() || (
      cleanedPlots.length > 0
        ? `当前正处于开篇节点「${cleanedPlots[0]}」，后续将顺势引出「${cleanedPlots[1] || '下一阶段事件'}」${cleanedPlots[2] ? `与「${cleanedPlots[2]}」` : ''}。`
        : '故事开始了。'
    );
    const initHour = typeof metadata?.initialHour === 'number' && Number.isFinite(metadata.initialHour)
      ? Math.max(0, Math.min(23, Math.floor(metadata.initialHour)))
      : 8;
    const initMinute = typeof metadata?.initialMinute === 'number' && Number.isFinite(metadata.initialMinute)
      ? Math.max(0, Math.min(59, Math.floor(metadata.initialMinute)))
      : 0;
    const initTimeStr = formatClockString(initHour, initMinute);
    const initLocation = (metadata?.initialLocation && metadata.initialLocation.trim())
      ? metadata.initialLocation.trim()
      : '起始地点';

    const isEventMode = narrativeMode === 'event';
    const rosterNames = [
      finalProtagonist.Name,
      ...finalCharacters.map(c => c.Name),
      ...finalSecondaryChars.map(s => s.Name),
    ];
    let validatedEvents = isEventMode
      ? ensureLargeEventFollowups(validateAndRepairEventGraph(worldEvents || [], rosterNames), rosterNames).slice(0, 120)
      : [];
    const resolvedPriceTable = Array.isArray(priceTable) && priceTable.length > 0
      ? priceTable
      : buildDefaultPriceTable(`${worldLore || ''} ${templateDesc}`);

    // Build / validate 3D Spatial Registry anchored at protagonist spawn origin (0, 0, 0)
    const fallbackSpatial = initializeSpatialFallbackMap({
      initLocation,
      loreOrOutline: `${worldLore || ''}\n${templateDesc}\n${metadata?.intro || ''}`,
      worldEvents: validatedEvents,
      mainPlots: cleanedPlots,
    });
    let resolvedZones = mergeWorldZones(
      Array.isArray(this.tempData?.worldZones) && this.tempData.worldZones.length > 0 ? this.tempData.worldZones : fallbackSpatial.zones,
      []
    );
    let resolvedLocations = mergeWorldLocations(
      Array.isArray(this.tempData?.worldLocations) && this.tempData.worldLocations.length > 0 ? this.tempData.worldLocations : fallbackSpatial.locations,
      [],
      resolvedZones
    );
    const spawnRes = resolveOrCreateLocation({
      zones: resolvedZones,
      locations: resolvedLocations,
      name: initLocation,
      description: '主角出生与故事起点（坐标系原点）',
      isSpawnOrigin: true,
      currentCoords: { x: 0, y: 0, z: 0 },
      currentDay: 1,
    });
    resolvedZones = spawnRes.zones;
    resolvedLocations = spawnRes.locations.map((loc) =>
      loc.id === spawnRes.location.id
        ? { ...loc, isSpawnOrigin: true, coords: { x: 0, y: 0, z: loc.coords.z ?? 0 } }
        : loc
    );
    if (isEventMode && validatedEvents.length > 0) {
      const evSync = syncEventsWithWorldLocations(validatedEvents, resolvedZones, resolvedLocations, worldLore || templateDesc);
      validatedEvents = evSync.events;
      resolvedZones = evSync.zones;
      resolvedLocations = evSync.locations;
    } else {
      resolvedZones = ensureZoneEnclosesLocations(resolvedZones, resolvedLocations);
    }
    const spawnLocFinal = resolvedLocations.find((l) => l.id === spawnRes.location.id) || spawnRes.location;
    const initCoords: Coords3D = { ...spawnLocFinal.coords };

    const template: GameTemplate = {
      id: templateId,
      name: templateName,
      title: templateName,
      description: templateDesc,
      narrativeMode: isEventMode ? 'event' : 'linear',
      eventImmersive: isEventMode ? Boolean(eventImmersive) : undefined,
      initialNarrative: metadata?.intro || "故事开始了...",
      initialOptions: [
        { id: 'opt-1', text: '顺势试探，观察局势' },
        { id: 'opt-2', text: '开口搭话，表明来意' },
        { id: 'opt-3', text: '四下打量一番，留意眼前的动静' }
      ],
      mainPlot: isEventMode ? [] : cleanedPlots.map((p, i) => ({ id: `p-${i}`, text: p, order: i })),
      plotOutline: isEventMode ? '' : (plotOutline || '').trim(),
      worldLore: isEventMode ? (worldLore || '').trim() : undefined,
      worldEvents: isEventMode ? validatedEvents : undefined,
      worldZones: resolvedZones,
      worldLocations: resolvedLocations,
      priceTable: resolvedPriceTable,
      initialState: {
        Day: 1,
        Year: initCal.Year,
        Month: initCal.Month,
        DayOfMonth: initCal.DayOfMonth,
        Weekday: initCal.Weekday,
        CalendarLabel: initCal.CalendarLabel,
        Festival: initCal.Festival,
        Calendar_Event: initCal.Calendar_Event,
        Time: initTimeStr,
        Hour: initHour,
        Minute: initMinute,
        Weather: '晴',
        Location: spawnLocFinal.name,
        Current_Location_Id: spawnLocFinal.id,
        Current_Coords: initCoords,
        World_Zones: resolvedZones,
        World_Locations: resolvedLocations,
        Money: finalProtagonist.Money || 1000,
        Inventory: normalizedInitInventory,
        Price_Table: resolvedPriceTable,
        Characters: finalCharacters,
        SecondaryCharacters: finalSecondaryChars,
        Main_Plot: isEventMode ? [] : cleanedPlots,
        Current_Plot_Index: 0,
        Plot_Transition_Detail: isEventMode ? '' : defaultTransition,
        Plot_Transition_200: isEventMode ? '' : defaultTransition,
        Plot_Outline: isEventMode ? '' : (plotOutline || '').trim(),
        Narrative_Mode: isEventMode ? 'event' : 'linear',
        Event_Immersive: isEventMode ? Boolean(eventImmersive) : false,
        World_Lore: isEventMode ? (worldLore || '').trim() : undefined,
        World_Events: isEventMode ? validatedEvents : undefined,
        Completed_Events: isEventMode ? [] : undefined,
        Abolished_Events: isEventMode ? [] : undefined,
        Protagonist_Bio: finalProtagonist.Bio || "",
        Protagonist: finalProtagonist,
        Plot_Flags: {},
        Memory_Ledger: [],
        Dead_Log: [],
        Chronicles: [],
        Settings: {
          PlotMode: !isEventMode,
          NarrativeMode: isEventMode ? 'event' : 'linear',
          EventImmersive: isEventMode ? Boolean(eventImmersive) : false,
          RealityMode: realityMode
        },
        Novel_Info: novelInfo,
        Template_Name: templateName,
        Template_Id: templateId,
        Template_Description: templateDesc
      }
    };

    syncProtagonistAndPlayerStats(template.initialState);
    const initialFactLocks = syncWorldFactLocksFromState(template.initialState);
    template.worldFactLocks = initialFactLocks;
    template.initialState.World_Fact_Locks = initialFactLocks;

    // Clear temp data zone and explicitly verify it has been cleared
    this.tempData = null;
    if (!this.isCleared()) {
      this.tempData = null;
      throw new Error("Temp generation data zone failed to clear.");
    }

    return template;
  }
}
