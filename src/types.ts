export type InventoryItemType = 'special' | 'evidence' | 'key' | 'consumable' | 'equipment' | 'normal';

export interface InventoryItem {
  id?: string;
  Name: string;
  Description?: string;
  Type?: InventoryItemType | string;
  IsSpecial?: boolean;
  Unique?: boolean;
  Quantity?: number;
  Identifier?: string;
  LinkedEventId?: string;
  Value?: number;
  /** Whether this obtained file/document is formatted & viewable as a .txt document */
  IsTxtFile?: boolean;
  /** Clean sanitized filename ending in .txt (e.g. "账目证据.txt") */
  FileName?: string;
  /** Concise readable .txt content (title + brief summary/description) */
  TxtContent?: string;
  /** Source / author of the .txt document (e.g. "本地导入", "陆语寒发送", "剧情获得") */
  FileSource?: string;
  /** Whether this .txt file serves as evidence or critical intel */
  IsEvidence?: boolean;
}

export interface PriceTableEntry {
  item: string;
  category: 'food' | 'luxury' | 'lodging' | 'service' | 'intel' | 'medical' | 'transport' | 'gift' | 'general';
  price: number;
  unit?: string;
  note?: string;
}

export interface Skill {
  Name: string;
  Description: string;
  Level?: number;
  Category?: string;
  Mastery?: number;
  PowerBonus?: number;
}

export type PowerSystemImportance = 'core' | 'moderate' | 'minor';

export interface PowerSystem {
  SystemName: string;
  Rank: string;
  Value: number;
  MaxValue?: number;
  CombatPower?: number;
  Importance?: PowerSystemImportance;
  Skills: Skill[];
}

export interface Character {
  id?: string;
  name?: string;
  image?: string;
  description?: string;
  Name: string;
  Age?: number;
  Birthday?: string;
  Birth_Month?: number;
  Birth_Day?: number;
  Birth_Year?: number;
  Last_Aged_Year?: number;
  Affection: number;
  Initial_Affection?: number;
  Corruption: number;
  Initial_Corruption?: number;
  Relationship: string;
  Status: string;
  Tension_Level: string;
  Known_Secrets: string[];
  Current_Status: string;
  Appearance: string;
  Outfit: string;
  Personality: string;
  Important_Experiences: string[];
  Recent_Experiences: string;
  Inventory: (string | InventoryItem)[];
  PowerSystem?: PowerSystem;
  Bio?: string;
  Inter_Relationships?: Record<string, string>;
  Past_Relationship?: string;
  Plot_Trajectory?: string[];
  Charm?: number;
  Intelligence?: number;
  Wisdom?: number;
  Stamina?: number;
  StatusScore?: number;
  StatusLabel?: string;
  Aliases?: string[];
  Identity?: string;
  Character_Origin?: 'initial' | 'dynamic';
  Initial_Age?: number;
  IsDead?: boolean;
  Death_Reason?: string;
  Dead_At_Day?: number;
  Has_Contact?: boolean;
  Contact_Added_Day?: number;
  /** 不可变底层动机（开局/初建锁定只读，严禁随手覆盖） */
  Core_Motivation?: string;
  /** 不可变底层秘密/底牌（开局/初建锁定只读，仅当面揭穿真相触发里程碑后才标记已揭露） */
  Core_Secret?: string;
  /** 底层秘密是否已被主角当面揭穿 */
  Core_Secret_Revealed?: boolean;
  Core_Secret_Revealed_Day?: number;
  /** 底层锚点是否已只读锁定 */
  Core_Anchor_Locked?: boolean;
  /** 动态当前议程（仅可追加阶段演变，不可推翻底层因果） */
  Active_Agenda?: string;
  /** 阶段策略演变轨迹（只增不减） */
  Agenda_History?: string[];
}

export interface SecondaryCharacter {
  Name: string;
  Status?: string;
  Bio?: string;
  Aliases?: string[];
  Identity?: string;
  IsDead?: boolean;
  Death_Reason?: string;
  Dead_At_Day?: number;
  Gender?: string;
  Species?: string;
  Current_Status?: string;
  [key: string]: any;
}

export interface Protagonist extends Character {
  Money?: number;
  Stamina?: number;
  StatusScore?: number;
  StatusLabel?: string;
}

export interface GalleryItem {
  id?: string;
  title?: string;
  url: string;
  prompt: string;
  type: 'portrait' | 'illustration';
  characterName?: string;
  description?: string;
  timestamp: number;
  unlockedAt?: number;
}

export interface HistorySummary {
  startIndex: number;
  endIndex: number;
  content: string;
}

export interface CharacterSettlement {
  name: string;
  affection: number;
  initialAffection?: number;
  affectionDelta?: number;
  corruption: number;
  interactionCount?: number;
  status?: 'conquered' | 'in_progress' | 'unconquered';
  statusLabel?: string;
  summary: string;
}

export interface SettlementArchive {
  id: string;
  templateName: string;
  templateDescription: string;
  characters: CharacterSettlement[];
  historySummaries: HistorySummary[];
  generalSummary: string;
  score: number;
  evaluation: string;
  playedTurns?: number;
  conqueredCount?: number;
  auditNote?: string;
  timestamp: number;
}

export interface SaveSlot {
  id: number;
  name: string;
  description?: string;
  type: 'auto' | 'manual';
  gameState: GameState | null;
  history: any[];
  options: any[];
  timestamp: number;
}

export type NarrativeEngineMode = 'linear' | 'event';

export type WorldEventCategory =
  | 'romance_confession'
  | 'corruption_submit'
  | 'world_crisis'
  | 'faction_scheme'
  | 'daily_milestone'
  | 'romance_crisis'
  | 'character_arc'
  | 'dynamic';

export type WorldEventStatus = 'latent' | 'foreshadowed' | 'in_progress' | 'triggered' | 'completed' | 'abolished';

export type WorldEventScale = 'large' | 'medium' | 'small';

export type WorldEventArchetype =
  | 'appointment'
  | 'delayed_operation'
  | 'daily_routine'
  | 'ad_hoc_arbitration'
  | 'branch_conflict'
  | 'crisis_alert'
  | 'milestone_check'
  | 'relationship_shift'
  | 'clue_discovery'
  | 'probabilistic_encounter'
  | 'character_personal_arc'
  | 'general';

export type RelationshipLeapType =
  | 'become_couple'
  | 'major_rescue_or_sacrifice'
  | 'secret_burden_shared'
  | 'master_submission_oath'
  | 'deep_boundary_breakthrough'
  | 'major_betrayal_or_heartbreak';

export interface VerifiedRelationshipLeap {
  characterName: string;
  leapType: RelationshipLeapType;
  affectionDelta: number;
  corruptionDelta: number;
  reason: string;
  evidenceQuote?: string;
  newRelationshipLabel?: string;
  moneySpent?: number;
  flagKey?: string;
}

export type WorldEventResolutionOutcome =
  | 'success'
  | 'partial'
  | 'failure'
  | 'timeout'
  | 'abolished'
  | 'bypassed';

export interface WorldEventMoneyScaleRule {
  baseAmount: number;
  handlerName?: string;
  minRatio?: number;
  maxRatio?: number;
  label?: string;
}

export interface WorldEventOutcomeEffect {
  summary?: string;
  affectionDeltas?: Array<{ name: string; delta: number }>;
  corruptionDeltas?: Array<{ name: string; delta: number }>;
  relationshipUpdates?: Array<{ name: string; relationship?: string; label?: string }>;
  moneyDelta?: number;
  moneyScaleRule?: WorldEventMoneyScaleRule;
  powerDelta?: number;
  unlockSkills?: Array<string | Skill>;
  charmDelta?: number;
  intelligenceDelta?: number;
  staminaDelta?: number;
  statusDelta?: number;
  vitalityDelta?: number;
  addItems?: (string | InventoryItem)[];
  removeItems?: string[];
  grantFlags?: string[];
  revokeFlags?: string[];
  unlockEvents?: string[];
  abolishEvents?: string[];
  spawnSubEvents?: Array<Partial<WorldEventNode>>;
}

export interface WorldEventChoice {
  id: string;
  label: string;
  description?: string;
  matchKeywords?: string[];
  costMoney?: number;
  requiredItems?: string[];
  minCharm?: number;
  minIntelligence?: number;
  minPower?: number;
  minStamina?: number;
  minStatus?: number;
  outcome?: WorldEventOutcomeEffect;
  outcomeEffect?: WorldEventOutcomeEffect;
}

export interface WorldEventOutcomes {
  onSuccess?: WorldEventOutcomeEffect;
  onPartial?: WorldEventOutcomeEffect;
  onFailure?: WorldEventOutcomeEffect;
  onTimeout?: WorldEventOutcomeEffect;
}

export interface Coords3D {
  x: number; // -X=西(West), +X=东(East), meters
  y: number; // -Y=南(South), +Y=北(North), meters
  z: number; // vertical elevation / floor height in meters
}

export interface Point2D {
  x: number;
  y: number;
}

export type WorldScale = 'local' | 'regional' | 'grand_world';

export interface WorldZone {
  id: string;
  name: string;
  /** 所属城市/州府（大世界地图中辅助距离判定与分组；仅收模板涉及的初始城市） */
  city?: string;
  /** 所属大疆域/国度/省份（如"大理国"、"中原"；注意大地貌仅作归属标注，不可直接作为WorldZone） */
  region?: string;
  category?: string;
  description?: string;
  color?: string;
  center: Point2D;
  radiusMeters: number;
  boundaryPolygon: Point2D[];
  densityTier?: 'dense' | 'medium' | 'sparse';
}

export interface WorldLocation {
  id: string;
  name: string;
  aliases?: string[];
  /** 所属城市/聚落（如"大理城"、"姑苏城"、"兴庆府"） */
  city?: string;
  /** 所属大疆域/国度/省份（如"大理国"、"大宋江南"、"西夏"） */
  region?: string;
  /** 若为某大型建筑/王府/宗门内部子地点，可标注其父级地点ID */
  parentLocationId?: string;
  zoneId?: string;
  zoneName?: string;
  coords: Coords3D;
  floorLabel?: string;
  category?: string;
  description?: string;
  relativeRef?: string;
  isOwnedBase?: boolean;
  isSpawnOrigin?: boolean;
  discoveredDay?: number;
}

export type WorldSettingProfile =
  | 'strict_high_school'
  | 'elite_academy'
  | 'university'
  | 'corporate'
  | 'cultivation'
  | 'ancient'
  | 'modern_general';

export type WeeklyScheduleCategory =
  | 'class'
  | 'club'
  | 'meeting'
  | 'work'
  | 'training'
  | 'duty'
  | 'habit'
  | 'other';

export interface WeeklyScheduleRewardHint {
  intelligence?: number;
  charm?: number;
  stamina?: number;
  status?: number;
  money?: number;
}

export interface WeeklyScheduleItem {
  id: string;
  title: string;
  category: WeeklyScheduleCategory;
  /** 1 = 周一 ... 7 = 周日 */
  daysOfWeek: number[];
  startHour: number;
  startMinute: number;
  endHour: number;
  endMinute: number;
  location?: string;
  mandatory?: boolean;
  description?: string;
  instructorOrHost?: string;
  rewardHint?: WeeklyScheduleRewardHint;
  skipPenaltyLevel?: 'none' | 'mild' | 'moderate' | 'severe';
  /** Date keys like "2026-9-4" or "day:3" excused via 请假 */
  excusedDateKeys?: string[];
  /** Date keys like "2026-9-4" when protagonist attended */
  completedDateKeys?: string[];
  /** Date keys like "2026-9-4" when protagonist skipped without leave */
  missedDateKeys?: string[];
  /** 日程来源分组（如 school / club / work / faction / personal），支持多来源并存与按来源批量取消（如毕业只取消 school） */
  sourceGroup?: string;
  /** 日程来源展示名（如「学校课表」「公司考勤」「势力集会」「校园社团」） */
  sourceLabel?: string;
  active?: boolean;
  replacedBy?: string;
}

export interface WorldFestival {
  id: string;
  name: string;
  month: number;
  day: number;
  category?: 'traditional' | 'worldview' | 'school' | 'annual_event' | 'anniversary';
  description: string;
  isHoliday?: boolean;
  recurringAnnual?: boolean;
  addedDay?: number;
}

export type WorldFactLockCategory =
  | 'ownership_control'
  | 'faction_status'
  | 'relationship_stage'
  | 'truth_revealed'
  | 'irreversible_state';

export interface WorldFactLock {
  id: string;
  category: WorldFactLockCategory;
  /** 锁定主体，如 "陆氏集团控股权" / "陆语寒" / "姑姑派系" */
  subject: string;
  /** 不可逆事实状态，如 "主角控股51%" / "已彻底赢得信任" / "已架空削权" */
  status: string;
  /** 单调递增阶段权重（防止关系/掌控权倒退：1=试探博弈, 2=初步信任/摊牌, 3=彻底信任/确立关系, 4=生死相托/绝对掌控） */
  stageRank?: number;
  /** 明确禁止的倒退模式提示 */
  forbidRegressionHint?: string;
  lockedDay: number;
  sourceEventId?: string;
  irreversible?: boolean;
}

export type ProactiveSmsType =
  | 'appointment_reminder'
  | 'intel'
  | 'hangout_invite'
  | 'daily_care'
  | 'festival_birthday'
  | 'routine_alert';

export interface ProactiveMessageItem {
  id: string;
  senderName: string;
  type: ProactiveSmsType;
  text: string;
  stickerId?: string;
  day: number;
  timeLabel: string;
  read?: boolean;
  linkedEventId?: string;
  relatedActionHint?: string;
}

export type TravelMode =
  | 'stationary'
  | 'walk'
  | 'run'
  | 'bicycle'
  | 'ebike'
  | 'car_city'
  | 'car_highway'
  | 'subway_bus'
  | 'horse_carriage'
  | 'flying_sword'
  | 'teleport';

export interface WorldEventConditions {
  minDay?: number;
  maxDay?: number;
  timePeriod?: string;
  dueTimePeriod?: string;
  scheduledHour?: number;
  scheduledMinute?: number;
  dueHour?: number;
  dueMinute?: number;
  startHour?: number;
  startMinute?: number;
  endHour?: number;
  endMinute?: number;
  continuous?: boolean;
  initiatedDay?: number;
  maxHoursAwake?: number;
  weekdayOnly?: boolean;
  requiredSchoolHours?: boolean;
  requiredCompletedEvents?: string[];
  anyCompletedEvents?: string[];
  forbiddenEvents?: string[];
  requiredFlags?: string[];
  forbiddenFlags?: string[];
  terminateOnFlags?: string[];
  requiredAlive?: string[];
  requiredDead?: string[];
  minAffection?: Array<{ name: string; value: number }>;
  maxAffection?: Array<{ name: string; value: number }>;
  minCorruption?: Array<{ name: string; value: number }>;
  /** 群体好感门槛（如至少 8 位可攻略角色好感度 ≥ 75） */
  minCharactersAffectionCount?: { count: number; value: number };
  /** 群体调教度门槛（如天龙黑化终局需至少 10 位可攻略角色调教度 ≥ 70） */
  minCharactersCorruptionCount?: { count: number; value: number };
  /** 触发时必须与主角同场在场的角色名单（如告白需目标在场，或通过短信约见后再当面触发） */
  requiredPresentCharacters?: string[];
  minProtagonistPower?: number;
  minCharm?: number;
  minIntelligence?: number;
  minStamina?: number;
  minStatus?: number;
  minIntelTimesStatus?: number;
  minMoney?: number;
  requiredItems?: string[];
  requiredLocationKeywords?: string[];
  targetLocationId?: string;
  targetCoords?: Coords3D;
  locationToleranceMeters?: number;
}

export interface WorldEventNode {
  id: string;
  title: string;
  category: WorldEventCategory;
  scale?: WorldEventScale;
  routeTag?: string;
  parentEventId?: string;
  eventArchetype?: WorldEventArchetype;
  attachedCharacter?: string;
  hiddenUntilReady?: boolean;
  /** true = 需要主角在主界面对话中正面参与并实际演出剧情方可触发完成（如赢得授权、告白）；false = 无需主角亲自操作，满足条件即可由世界/后台自主发生（如公司药物研发进度、魔王入侵） */
  requiresProtagonistAction?: boolean;
  triggerProbability?: number;
  lastRolledTurnKey?: string;
  handlerName?: string;
  summary: string;
  /** 当事件因等效替代路径或实际剧情偏差被动态改写描述时，保留原始模板脚本梗概供对照 */
  originalSummary?: string;
  /** 若本事件通过“软条件等效替代/静态机缘提前探索”放行触发，记录具体放行依据 */
  equivalentTriggerNote?: string;
  /** 触发本事件时被事实等价绕行的过渡前置事件ID（完结时自动以 bypassed 平账，避免死锁或吃书） */
  bypassedPrerequisiteIds?: string[];
  /** 是否允许在满足核心硬门槛的前提下通过等效路径绕行前置（终局/定时大会/高阶数值门默认禁止） */
  allowEquivalentBypass?: boolean;
  foreshadowHint?: string;
  location?: string;
  locationId?: string;
  locationCoords?: Coords3D;
  timeWindowText?: string;
  attendees?: string[];
  purpose?: string;
  hiddenAgenda?: string;
  potentialIncidents?: string[];
  linkedEvents?: string[];
  choices?: WorldEventChoice[];
  progressNote?: string;
  progressPercent?: number;
  lastUpdatedDay?: number;
  lastUpdatedNote?: string;
  status: WorldEventStatus;
  priority: number;
  isDynamic?: boolean;
  mutexGroup?: string;
  conditions: WorldEventConditions;
  involvedCharacters?: string[];
  onCompleteFlags?: string[];
  outcomes?: WorldEventOutcomes;
  resolutionOutcome?: WorldEventResolutionOutcome;
  resolutionEffectSummary?: string;
  sequenceOrder?: number;
  triggeredDay?: number;
  completedDay?: number;
  abolishReason?: string;
}

export type ProtagonistGroupType =
  | 'club'
  | 'faction'
  | 'business'
  | 'sect'
  | 'secret'
  | 'custom';

export interface ProtagonistGroupMember {
  name: string;
  role: string;
  isMainCharacter?: boolean;
  joinedDay?: number;
  loyalty?: number;
  note?: string;
}

export interface ProtagonistGroup {
  id: string;
  name: string;
  type: ProtagonistGroupType;
  typeLabel?: string;
  charter: string;
  baseLocation?: string;
  foundedDay: number;
  reputation?: number;
  members: ProtagonistGroupMember[];
  active?: boolean;
}

export type AuxiliaryModuleStatus = 'locked' | 'partial' | 'active';

export type AuxiliaryModuleCategory =
  | 'research'
  | 'martial_meridian'
  | 'war_strategy'
  | 'finance_market'
  | 'faction_power'
  | 'custom';

export interface AuxiliaryModuleUnlockCondition {
  requiredFlags?: string[];
  requiredAnyFlags?: string[];
  requiredCompletedEvents?: string[];
  anyCompletedEvents?: string[];
  minDay?: number;
  minMoney?: number;
  minProtagonistPower?: number;
  minIntelligence?: number;
  minCharm?: number;
  requiresOwnedBase?: boolean;
  requiresProtagonistGroup?: boolean;
  minGroupMembers?: number;
  description?: string;
}

export interface AuxiliaryModuleStage {
  stageIndex: number;
  title: string;
  description: string;
  statusWhenReached: 'partial' | 'active';
  unlockCondition: AuxiliaryModuleUnlockCondition;
  unlockedCapabilities: string[];
  unlockFlagsOnReach?: string[];
}

export interface AuxiliaryModuleMetric {
  id: string;
  label: string;
  value: number;
  maxValue?: number;
  unit?: string;
  category?: 'infrastructure' | 'funding' | 'intel' | 'distribution' | 'military' | 'cultivation' | 'market' | 'custom';
  bonusContribution?: number;
  note?: string;
  visibleFromStage?: number;
}

export interface AuxiliaryModulePersonnelSlot {
  id: string;
  roleTitle: string;
  assignedName?: string;
  sourceGroupId?: string;
  bonusLabel?: string;
  unlockedFromStage?: number;
}

export interface AuxiliaryModuleTrack {
  id: string;
  title: string;
  summary?: string;
  progress: number;
  baseRatePerTurn?: number;
  bonusMultiplier?: number;
  bonusBreakdown?: string[];
  status: 'locked' | 'available' | 'in_progress' | 'completed';
  unlockedFromStage?: number;
  onCompleteFlags?: string[];
  linkedEventId?: string;
}

export interface AuxiliaryModuleIntelEntry {
  id: string;
  title: string;
  detail: string;
  unlocked: boolean;
  unlockedFromStage?: number;
  bonusNote?: string;
}

export interface AuxiliaryModuleAction {
  id: string;
  label: string;
  description: string;
  costMoney?: number;
  costStamina?: number;
  unlockedFromStage?: number;
  promptInstruction: string;
}

export interface ResearcherAttributes {
  /** 智力 (0-100)：实验理解、数据解析与基础推演能力 */
  intelligence: number;
  /** 领导力 (0-100)：团队统筹协调与跨组协同加成 */
  leadership: number;
  /** 研究思维 (0-100)：突破瓶颈、跨领域联想与方案创新能力 */
  researchMindset: number;
}

export interface ResearchStaffMember {
  id: string;
  name: string;
  title: string;
  sourceType: 'main' | 'secondary' | 'group' | 'lab';
  attributes: ResearcherAttributes;
  specialty?: string;
  assignedNodeId?: string;
  trainingCount?: number;
}

export interface ResearchFacility {
  id: string;
  name: string;
  description: string;
  level: number;
  maxLevel: number;
  upgradeCostBase: number;
  bonusPctPerLevel: number;
  unlockedFromStage?: number;
}

export interface ResearchConsumable {
  id: string;
  name: string;
  quantity: number;
  unitCost: number;
  description: string;
}

export interface ResearchExternalDataPacket {
  id: string;
  title: string;
  source: string;
  domainTag: string;
  summary: string;
  bonusPct: number;
  unlockKey?: string;
  importedDay?: number;
}

export interface ResearchDistributionChannel {
  id: string;
  name: string;
  description: string;
  unlocked: boolean;
  unlockCost: number;
  revenueMultiplier: number;
  reachLabel: string;
  unlockedFromStage?: number;
}

export type ResearchTreeBranch = 'foundation' | 'beauty' | 'supplement' | 'physical';

export interface ResearchNodeRequirements {
  minStage?: number;
  /** 前置科研树节点（含底层技术与其他药物，如美容3 + 保健3） */
  requiredNodeIds?: string[];
  /** 前置关键情报 ID */
  requiredIntelIds?: string[];
  /** 所需外部导入的关键数据标识 */
  requiredExternalDataKeys?: string[];
  /** 所需科研设施及最低等级 */
  requiredFacilities?: Array<{ facilityId: string; minLevel: number }>;
  /** 所需关键物品名称（检查背包或已导入样本） */
  requiredItems?: string[];
  /** 开启任务时需消耗的科研消耗品 */
  requiredConsumables?: Array<{ consumableId: string; amount: number }>;
  /** 一线开发人员最低智力 */
  minDevIntelligence?: number;
  /** 一线开发人员最低研究思维 */
  minDevResearchMindset?: number;
  /** 研发团队负责人最低领导力 */
  minLeadLeadership?: number;
  /** 主角最低智力 */
  minProtagonistIntelligence?: number;
  /** 主角最低魅力 */
  minProtagonistCharm?: number;
  /** 主角最低武力/战力 */
  minProtagonistPower?: number;
  /** 立项启动经费 */
  fundingCost?: number;
}

export interface ResearchTreeNode {
  id: string;
  code: string;
  title: string;
  branch: ResearchTreeBranch;
  tier: number;
  summary: string;
  effectDescription: string;
  progress: number;
  baseProgressPerStep: number;
  status: 'locked' | 'available' | 'in_progress' | 'completed';
  requirements: ResearchNodeRequirements;
  assignedStaffIds?: string[];
  onCompleteFlags?: string[];
  linkedEventId?: string;
  marketValuePerTurn?: number;
}

export interface ResearchModuleData {
  funding: number;
  fundingBonusPctPer10k: number;
  facilities: ResearchFacility[];
  consumables: ResearchConsumable[];
  staff: ResearchStaffMember[];
  externalData: ResearchExternalDataPacket[];
  distributionChannels: ResearchDistributionChannel[];
  treeNodes: ResearchTreeNode[];
  totalRevenueGenerated?: number;
}

// ============================================================================
// Stock Market Module Data Types
// ============================================================================

export type StockSector =
  | '科技与算力'
  | '生物医药'
  | '消费与零售'
  | '新能源与制造'
  | '金融与地产'
  | '文娱与传媒';

export interface CompanyRealtimeEvent {
  id: string;
  companyId: string;
  companyName: string;
  headline: string;
  impactPct: number;
  fundamentalDelta: number;
  sentimentDelta: number;
  isInsiderOnly?: boolean;
  day: number;
}

export interface ListedCompany {
  id: string;
  ticker: string;
  name: string;
  sector: StockSector;
  description: string;
  price: number;
  prevClose: number;
  priceHistory: number[];
  marketCapYi: number;
  volatility: number;
  /** 经营基本面 (0-100) */
  fundamentals: number;
  /** 市场情绪/资金热度 (-50..+50) */
  sentiment: number;
  /** 公司实时运营状态摘要 */
  realtimeStatus: string;
  /** 尚未公开的内幕/信息差线索 */
  insiderHint?: string;
  insiderHintImpactPct?: number;
  insiderUnlocked?: boolean;
  /** 最近一次影响股价的公司动态 */
  latestHeadline?: string;
}

export interface StockHolding {
  companyId: string;
  shares: number;
  avgCost: number;
}

export interface StockTradeRecord {
  id: string;
  day: number;
  session: number;
  companyId: string;
  ticker: string;
  companyName: string;
  side: 'buy' | 'sell';
  shares: number;
  price: number;
  totalAmount: number;
  fee: number;
  realizedPnl?: number;
}

export interface StockMarketModuleData {
  sessionCount: number;
  marketMood: number; // -30..+30 macro sentiment
  cashBalance: number;
  feeRate: number;
  companies: ListedCompany[];
  holdings: StockHolding[];
  tradeHistory: StockTradeRecord[];
  realtimeEvents: CompanyRealtimeEvent[];
  realizedPnlTotal: number;
}

// ============================================================================
// Market Sales & Commercial Operations Module Data Types
// ============================================================================

export interface SalesRepAttributes {
  /** 沟通与成单话术 (0-100)：直接提升线索转化率 */
  persuasion: number;
  /** 客情维护与复购 (0-100)：提升老客复购与流失防护 */
  relationship: number;
  /** 渠道开拓执行力 (0-100)：扩大有效触达与铺货单量 */
  channelExecution: number;
  /** 团队统筹管理 (0-100)：多人协同加成 */
  management: number;
}

export interface SalesRepMember {
  id: string;
  name: string;
  roleTitle: string;
  sourceType: 'main' | 'secondary' | 'group' | 'hire';
  attributes: SalesRepAttributes;
  monthlySalary: number;
  assignedProductId?: string;
  specialty?: string;
  trainingCount?: number;
}

export type SalesSegment = '大众刚需' | '中端品质' | '高端私域' | '企业B端';

export interface SalesProduct {
  id: string;
  name: string;
  category: string;
  segment: SalesSegment;
  unitPrice: number;
  unitCost: number;
  stock: number;
  baseDemand: number;
  brandAppeal: number; // 0-100
  active: boolean;
  sourceNote?: string;
}

export interface MarketingStrategy {
  id: string;
  name: string;
  type: 'content_kol' | 'channel_rebate' | 'key_account' | 'flash_promo' | 'brand_pr';
  description: string;
  budgetPerPeriod: number;
  reachMultiplier: number;
  conversionBonusPct: number;
  priceDiscountPct: number;
  brandDelta: number;
  targetSegments: SalesSegment[];
  active: boolean;
  unlockedFromStage?: number;
}

export interface SalesChannelNode {
  id: string;
  name: string;
  description: string;
  segment: SalesSegment;
  unlocked: boolean;
  unlockCost: number;
  reachCapacity: number;
  commissionRate: number; // 0.05 = 5%
  unlockedFromStage?: number;
}

export interface SalesPeriodReport {
  period: number;
  day: number;
  totalLeads: number;
  unitsSold: number;
  grossRevenue: number;
  cogsCost: number;
  marketingCost: number;
  payrollAndCommission: number;
  netProfit: number;
  conversionRatePct: number;
  brandIndexAfter: number;
  highlight: string;
}

export interface MarketSalesModuleData {
  periodCount: number;
  operatingFund: number;
  brandIndex: number; // 0-100
  repeatCustomerPool: number;
  products: SalesProduct[];
  salesReps: SalesRepMember[];
  strategies: MarketingStrategy[];
  channels: SalesChannelNode[];
  reports: SalesPeriodReport[];
  cumulativeRevenue: number;
  cumulativeProfit: number;
}

// ============================================================================
// Wuxia Meridians & Martial Arts Cultivation Module Data Types
// ============================================================================

export type QiAffinityType = '中正' | '阳刚' | '阴柔' | '寒毒' | '奇诡' | '混元无相';

export interface MeridianChannel {
  id: string;
  name: string;
  group: 'primary_12' | 'extraordinary_8';
  description: string;
  status: 'blocked' | 'opening' | 'opened' | 'altered';
  progress: number; // 0..100
  qiCapBonus: number;
  /** 特殊内功或奇物改写经脉后的脉络形态描述 */
  alteredBy?: string;
  alteredEffect?: string;
  /** SVG 示意图坐标 (0..100) */
  x: number;
  y: number;
}

export interface InnerArtTemplate {
  id: string;
  name: string;
  tierLabel: string;
  affinity: QiAffinityType;
  /** standard: 常规内功 | inclusive_bridge: 包容兼容型（如小无相功原型，可加速多类外功学习并缓和混修冲突） | meridian_rewrite: 改脉型 */
  archetype: 'standard' | 'inclusive_bridge' | 'meridian_rewrite';
  description: string;
  level: number;
  maxLevel: number;
  exp: number;
  /** 是否正在运转/修炼（支持多门同时开启实现混修） */
  active: boolean;
  /** 每小时修炼基础内力增益 */
  qiGainPerHour: number;
  /** 外功学习速度通用加成% */
  externalLearningBonusPct: number;
  /** 可改写的目标经脉 ID 及改道效果 */
  rewriteMeridianIds?: string[];
  rewriteEffectLabel?: string;
  /** 是否已在主对话/武学事件中正式学习解锁（false 时锁定不可自行修炼） */
  unlocked?: boolean;
  /** 未解锁时的剧情获取提示 */
  unlockHint?: string;
  /** 实际习得来源说明（事件名或主对话记录） */
  unlockSource?: string;
  /** 触发解锁的剧情事件 ID 列表 */
  unlockEventIds?: string[];
  /** 触发解锁的 Plot_Flags 键名列表 */
  unlockFlags?: string[];
  /** 标记为通用模板占位，便于后续按剧本导入具体功法 */
  isTemplatePlaceholder?: boolean;
}

export interface FusedMeridianVein {
  id: string;
  name: string;
  sourceArtNames: string[];
  resultingAffinity: QiAffinityType;
  qiCapBonus: number;
  externalLearningBonusPct: number;
  combatPowerBonus: number;
  description: string;
  createdDay: number;
}

export type ExternalArtCategory = '拳掌' | '剑法' | '刀法' | '指法' | '轻功' | '枪棍' | '奇门';

export interface ExternalMartialArt {
  id: string;
  name: string;
  category: ExternalArtCategory;
  preferredAffinity: QiAffinityType;
  description: string;
  level: number;
  maxLevel: number;
  proficiency: number; // 0..100
  learned: boolean;
  /** 每级带来的实际武力加成（与角色武力/Skills双射） */
  powerPerLevel: number;
  /** 基础学习难度系数（1.0 标准，越大越难） */
  difficulty: number;
  /** 关联协同外功 ID（学过相关外功可触类旁通加速） */
  synergyArtIds?: string[];
  /** 双射绑定的 Protagonist.Skills 技能名 */
  linkedSkillName: string;
  /** 是否已在主对话/武学事件中正式学习解锁（false 时锁定不可自行修炼） */
  unlocked?: boolean;
  /** 未解锁时的剧情获取提示 */
  unlockHint?: string;
  /** 实际习得来源说明 */
  unlockSource?: string;
  /** 触发解锁的剧情事件 ID 列表 */
  unlockEventIds?: string[];
  /** 触发解锁的 Plot_Flags 键名列表 */
  unlockFlags?: string[];
  isTemplatePlaceholder?: boolean;
}

export interface SpecialBodyTrait {
  id: string;
  name: string;
  sourceName: string;
  effect: string;
  unlockedAffinity?: QiAffinityType;
  qiGainBonusPct?: number;
  powerBonus?: number;
  poisonImmunity?: boolean;
}

export interface MartialElixirOrTreasure {
  id: string;
  name: string;
  kind: 'elixir' | 'exotic_treasure';
  quantity: number;
  description: string;
  qiInstantGain: number;
  maxQiBonus: number;
  meridianBreakthroughBoost?: number;
  grantsTrait?: Omit<SpecialBodyTrait, 'id' | 'sourceName'>;
  /** 获取/解锁该丹药奇物的剧情提示 */
  unlockHint?: string;
  /** 触发获取的剧情事件 ID 列表 */
  unlockEventIds?: string[];
  /** 触发获取的 Plot_Flags 键名列表 */
  unlockFlags?: string[];
  /** 若事件剧情中已直接吞服（如误吞莽牯朱蛤），触发对应 flag 自动炼化生效 */
  autoConsumeOnFlags?: string[];
  isTemplatePlaceholder?: boolean;
}

export interface WuxiaMeridianModuleData {
  realmName: string;
  internalQi: number;
  maxInternalQi: number;
  /** 悟性/武学天赋 (0-100) */
  martialTalent: number;
  /** 累计闭关打坐时长（小时） */
  totalCultivationHours: number;
  /** 严格主对话解锁模式：禁止玩家在模块面板自定义新增/跳过学习内外功，必须经由主对话或武学事件解锁 */
  strictDialogueUnlock?: boolean;
  meridians: MeridianChannel[];
  innerArts: InnerArtTemplate[];
  fusedVeins: FusedMeridianVein[];
  externalArts: ExternalMartialArt[];
  elixirs: MartialElixirOrTreasure[];
  specialTraits: SpecialBodyTrait[];
}

export interface MeridianDialogueUpdate {
  /** 本轮主对话打坐/闭关修炼小时数 */
  meditationHours?: number;
  /** 本轮主对话重点冲击的经脉名称或ID */
  targetMeridianName?: string;
  /** 本轮主对话明确成功贯通的经脉名称列表 */
  meridianOpenedNames?: string[];
  /** 本轮主对话直接增减的丹田内力/内力上限（如吸功、传功、服药） */
  internalQiDelta?: number;
  maxInternalQiDelta?: number;
  /** 本轮主对话明确新学习/获传的内功（须有实际教学/参悟剧情支撑） */
  unlockedInnerArts?: Array<{
    name: string;
    affinity?: QiAffinityType;
    archetype?: 'standard' | 'inclusive_bridge' | 'meridian_rewrite';
    description?: string;
    level?: number;
    activate?: boolean;
    source?: string;
  }>;
  /** 本轮主对话运转/修炼已解锁内功的进度 */
  practicedInnerArts?: Array<{
    name: string;
    expDelta?: number;
    levelDelta?: number;
    activate?: boolean;
  }>;
  /** 本轮主对话明确新学习/获传的外功（须有实际教学/参悟剧情支撑） */
  unlockedExternalArts?: Array<{
    name: string;
    category?: ExternalArtCategory;
    preferredAffinity?: QiAffinityType;
    description?: string;
    level?: number;
    powerPerLevel?: number;
    source?: string;
  }>;
  /** 本轮主对话演练/实战精进已解锁外功的进度 */
  practicedExternalArts?: Array<{
    name: string;
    proficiencyDelta?: number;
    levelDelta?: number;
  }>;
  /** 本轮主对话施展改脉内功名称 */
  rewroteMeridiansByArt?: string;
  /** 本轮主对话融会贯通铸就新脉络 */
  fusedVein?: {
    name: string;
    sourceArtNames: string[];
    description?: string;
  };
  /** 本轮主对话服食丹药或奇物 */
  consumedElixirs?: Array<{
    name: string;
    qiGain?: number;
    maxQiBonus?: number;
    traitName?: string;
    traitEffect?: string;
    poisonImmunity?: boolean;
    unlockedAffinity?: QiAffinityType;
  }>;
  /** 本轮主对话获得但尚未服食的丹药/奇物 */
  obtainedElixirs?: Array<{
    name: string;
    quantity?: number;
    kind?: 'elixir' | 'exotic_treasure';
    description?: string;
    qiInstantGain?: number;
    maxQiBonus?: number;
  }>;
  changeNote?: string;
}

// ==================== 战争与国策大地图模块 (War Strategy Module) ====================

export type WarfareAuthorityRole = 'commoner' | 'general' | 'ruler';

export type WarfareUnitType = '步兵' | '骑兵' | '弓弩' | '攻城营' | '水师';

export type WarfareTerrainType = '平原' | '关隘' | '山城' | '水城' | '草原';

export type WarfareFacilityType =
  | 'horse_ranch'
  | 'great_wall'
  | 'arsenal'
  | 'granary'
  | 'beacon_tower';

export interface WarfareFaction {
  id: string;
  name: string;
  shortName: string;
  colorHex: string;
  rulerName: string;
  isPlayerFaction: boolean;
  treasury: number;
  militaryPower: number;
  diplomacyWithPlayer: 'ally' | 'neutral' | 'hostile' | 'at_war' | 'self';
  description: string;
}

export interface WarfareCityFacility {
  type: WarfareFacilityType;
  name: string;
  level: number;
  builtDay: number;
  effectSummary: string;
}

export interface WarfareCity {
  id: string;
  name: string;
  region: string;
  factionId: string;
  isCapital?: boolean;
  isPlayerBase?: boolean;
  /** 大世界真实公里坐标 */
  xKm: number;
  yKm: number;
  terrain: WarfareTerrainType;
  population: number;
  garrisonTroops: number;
  wallLevel: number;
  defenseRating: number;
  taxIncomePerMonth: number;
  publicOrder: number;
  facilities: WarfareCityFacility[];
  description?: string;
}

export interface WarfareRoute {
  id: string;
  fromCityId: string;
  toCityId: string;
  /** 两城真实路程（公里） */
  distanceKm: number;
  terrainLabel: '官道平原' | '丘陵林道' | '险峻山道' | '戈壁荒漠' | '河谷水道';
  terrainSpeedMultiplier: number;
  /** 是否已修建联系城市的驿道（经过时大幅提速） */
  hasPostRoad: boolean;
  postRoadLevel: number;
  postRoadBuildCost: number;
}

export interface WarfareGeneral {
  id: string;
  name: string;
  factionId: string;
  isProtagonist?: boolean;
  title: string;
  /** 统帅 1-100（影响行军调度、围城与全军战力） */
  command: number;
  /** 武勇 1-100（影响阵前单挑与强攻破城） */
  valor: number;
  /** 忠诚 0-100（过低叠加低统治力可能触发阵前投降或拥兵叛乱） */
  loyalty: number;
  /** 野心 0-100（野心越高、握兵越重越易心生异志） */
  ambition: number;
  trait: string;
  status: 'active' | 'injured' | 'defected' | 'rebelled' | 'killed';
  assignedArmyId?: string | null;
  stipendCost: number;
}

export interface WarfareMilitaryTech {
  id: string;
  name: string;
  category: '火器攻城' | '甲胄冷兵' | '军医后勤' | '侦察通讯' | '特种战具';
  sourceModule: 'research_import' | 'indigenous';
  sourceNodeId?: string;
  description: string;
  unlocked: boolean;
  unlockRequirementLabel: string;
  equipCostPerArmy: number;
  attackBonusPct: number;
  siegeBonusPct: number;
  casualtyReductionPct: number;
  marchSpeedBonusPct: number;
}

export interface WarfareArmy {
  id: string;
  name: string;
  factionId: string;
  unitType: WarfareUnitType;
  troops: number;
  maxTroops: number;
  /** 训练度 0-100 */
  training: number;
  /** 士气 0-100 */
  morale: number;
  /** 日行军基础速度（公里/天，按兵种写实设定） */
  baseSpeedKmPerDay: number;
  /** 当前驻扎或出发城市 */
  locationCityId: string;
  generalId: string | null;
  /** 统治者是否御驾亲征率领此军 */
  isRulerLeading?: boolean;
  /** 已列装的军事科技 ID 列表 */
  equippedTechIds: string[];
  monthlyUpkeep: number;
  status: 'garrisoned' | 'marching' | 'besieging' | 'retreating' | 'destroyed';
  activeCampaignId?: string | null;
}

export interface WarfareCampaignEventOption {
  id: string;
  label: string;
  stance: 'benevolent' | 'pragmatic' | 'ruthless' | 'martial';
  summary: string;
  moraleDelta?: number;
  publicOrderDelta?: number;
  governanceDelta?: number;
  reputationDelta?: number;
  troopsDelta?: number;
  enemyGarrisonDelta?: number;
  lootMoney?: number;
  promptHook?: string;
}

export interface WarfareCampaignEvent {
  id: string;
  campaignId: string;
  kind: 'breach_captives' | 'general_duel' | 'ambush_supply' | 'weather_delay' | 'gate_traitor' | 'rebellion_warning';
  title: string;
  description: string;
  dayTriggered: number;
  cityId?: string;
  resolved: boolean;
  chosenOptionLabel?: string;
  outcomeText?: string;
  options: WarfareCampaignEventOption[];
}

export interface WarfareCampaign {
  id: string;
  title: string;
  armyId: string;
  attackerFactionId: string;
  defenderFactionId: string;
  fromCityId: string;
  targetCityId: string;
  routeId: string;
  phase: 'marching' | 'encircling' | 'assaulting' | 'victory' | 'defeated' | 'retreated';
  /** 总路程与已行军公里数 */
  totalDistanceKm: number;
  traveledKm: number;
  effectiveSpeedKmPerDay: number;
  usedPostRoad: boolean;
  /** 攻城进度 0-100 */
  siegeProgress: number;
  daysElapsed: number;
  attackerCasualties: number;
  defenderCasualties: number;
  isRulerLeading: boolean;
  pendingEventId?: string | null;
  startedDay: number;
  endedDay?: number;
}

export interface ExternalWarTheater {
  id: string;
  title: string;
  attackerFactionId: string;
  defenderFactionId: string;
  contestedCityId: string;
  status: 'active' | 'ceasefire' | 'concluded';
  /** 攻方优势进度 0-100（>=100 攻占城池，<=0 攻势挫败） */
  attackerAdvantage: number;
  intensityLabel: '边境摩擦' | '主力会战' | '围城血战' | '决战定鼎';
  startedDay: number;
  lastUpdateDay: number;
  latestBulletin: string;
  impactOnWorld: string;
  playerIntervened?: boolean;
}

export interface WarfareBattleLogEntry {
  id: string;
  day: number;
  category: 'march' | 'siege' | 'event' | 'rebellion' | 'external_war' | 'facility' | 'tech' | 'politics';
  text: string;
}

export interface WarfareModuleData {
  /** 玩家当前战争权限：普通人 / 将领 / 统治者 */
  playerRole: WarfareAuthorityRole;
  /** 对本国/据点的实控程度 0-100（强控 vs 弱控/傀儡） */
  effectiveControlPct: number;
  /** 统治力 0-100（影响财政征收、征兵效率与将领叛乱抑制） */
  governanceStrength: number;
  /** 威望 / 仁暴风评 (-100 ~ +100，正值仁义，负值残暴威慑) */
  reputationScore: number;
  /** 玩家所属阵营 ID（普通人时为所在国，统治者时为实控国） */
  playerFactionId: string;
  /** 若主角是「将领」，其当前受命亲自统辖的军团 ID */
  playerCommandedArmyId?: string | null;
  /** 军费国库（统治者可直接拨款，也可由个人资金划入） */
  warTreasury: number;
  /** 当前战局推演天数 */
  warDay: number;
  /** 真实大世界地图尺寸（公里） */
  mapScaleKm: {
    widthKm: number;
    heightKm: number;
    regionName: string;
  };
  /** 统一天下所需占领城市比例（默认 80%） */
  unificationTargetPct: number;
  factions: WarfareFaction[];
  cities: WarfareCity[];
  routes: WarfareRoute[];
  generals: WarfareGeneral[];
  armies: WarfareArmy[];
  campaigns: WarfareCampaign[];
  campaignEvents: WarfareCampaignEvent[];
  militaryTechs: WarfareMilitaryTech[];
  externalWars: ExternalWarTheater[];
  battleLogs: WarfareBattleLogEntry[];
}

export interface WarfareDialogueUpdate {
  setRole?: WarfareAuthorityRole;
  effectiveControlDelta?: number;
  governanceDelta?: number;
  reputationDelta?: number;
  warTreasuryDelta?: number;
  advanceDays?: number;
  captureCityName?: string;
  newOwnerFactionName?: string;
  rebelGeneralName?: string;
  defectGeneralName?: string;
  externalWarNote?: string;
  changeNote?: string;
}

export interface ModuleActionSideEffects {
  moneyDelta?: number;
  timeMinutesDelta?: number;
  staminaDelta?: number;
  powerDelta?: number;
  skillUpserts?: Array<{
    Name: string;
    Level: string;
    Description: string;
  }>;
}

export interface WorldAuxiliaryModule {
  id: string;
  title: string;
  subtitle?: string;
  category: AuxiliaryModuleCategory;
  summary: string;
  accentColor?: 'emerald' | 'amber' | 'sky' | 'rose' | 'violet';
  status: AuxiliaryModuleStatus;
  hiddenWhileLocked?: boolean;
  currentStage: number;
  unlockCondition: AuxiliaryModuleUnlockCondition;
  stages: AuxiliaryModuleStage[];
  metrics: AuxiliaryModuleMetric[];
  personnelSlots?: AuxiliaryModulePersonnelSlot[];
  tracks?: AuxiliaryModuleTrack[];
  intelEntries?: AuxiliaryModuleIntelEntry[];
  actions?: AuxiliaryModuleAction[];
  linkedEventIds?: string[];
  endingGateFlags?: string[];
  narrativeRolePrompt?: string;
  lastUpdatedDay?: number;
  lastChangeNote?: string;
  /** 药物/生物科研模块专用结构化数据 */
  researchData?: ResearchModuleData;
  /** 股票交易与上市公司实时行情模块数据 */
  stockData?: StockMarketModuleData;
  /** 市场销售与营销策略模块数据 */
  salesData?: MarketSalesModuleData;
  /** 武侠经脉、内外功与丹药奇物模块数据 */
  meridianData?: WuxiaMeridianModuleData;
  /** 战争、大地图城邦征伐与外部列强战局模块数据 */
  warfareData?: WarfareModuleData;
}

export interface PlotPoint {
  id: string;
  text: string;
  order?: number;
}

export interface GameTemplate {
  id: string;
  name: string;
  description: string;
  initialState: GameState;
  initialNarrative: string;
  initialOptions: { id: string; text: string }[];
  mainPlot: PlotPoint[];
  plotOutline?: string;
  narrativeMode?: NarrativeEngineMode;
  eventImmersive?: boolean;
  worldLore?: string;
  worldEvents?: WorldEventNode[];
  worldZones?: WorldZone[];
  worldLocations?: WorldLocation[];
  worldScale?: WorldScale;
  priceTable?: PriceTableEntry[];
  weeklySchedule?: WeeklyScheduleItem[];
  worldFestivals?: WorldFestival[];
  worldSettingProfile?: WorldSettingProfile;
  worldFactLocks?: WorldFactLock[];
  protagonistGroups?: ProtagonistGroup[];
  worldModules?: WorldAuxiliaryModule[];
  isCustom?: boolean;
  createdAt?: string;
  title?: string; // Added for compatibility with Backstage.tsx
}

export type Template = GameTemplate;

export interface Settings {
  HeartbeatMode?: boolean;
  LongTextMode?: boolean;
  UncensoredMode?: boolean;
  PlotMode?: boolean;
  RealityMode?: boolean;
  PlotSpeed?: number; // 1-5
  NarrativeMode?: NarrativeEngineMode;
  EventImmersive?: boolean;
  WritingStyle?: string;
  CustomWritingStyle?: string;
  ImageQuality?: 'high' | 'low';
  ApiConfig?: any;
  model?: string;
  temperature?: number;
  maxTokens?: number;
  topP?: number;
  topK?: number;
  systemInstruction?: string;
}

export interface GameState {
  Day: number;
  Year?: number;
  Month?: number;
  DayOfMonth?: number;
  Weekday?: string;
  CalendarLabel?: string;
  Festival?: string;
  Calendar_Event?: string;
  Time: string;
  Hour: number;
  Minute: number;
  Weather: string;
  Location: string;
  Current_Location_Id?: string;
  Current_Coords?: Coords3D;
  World_Zones?: WorldZone[];
  World_Locations?: WorldLocation[];
  World_Scale?: WorldScale;
  Money: number;
  Inventory: (string | InventoryItem)[];
  Removed_Inventory?: string[];
  Price_Table?: PriceTableEntry[];
  Characters: Character[];
  SecondaryCharacters?: SecondaryCharacter[];
  Main_Plot: string[];
  Current_Plot_Index: number;
  Plot_Transition_Detail: string;
  Plot_Transition_200?: string; // 200-word transition framework
  Plot_Outline?: string; // ~10,000-char master plot & relationship outline
  Narrative_Mode?: NarrativeEngineMode;
  Event_Immersive?: boolean; // Locked at template creation; true = fully immersive
  World_Lore?: string; // Worldview lore (Event Trigger Mode)
  World_Events?: WorldEventNode[]; // Active / latent / foreshadowed causal mesh events
  Completed_Events?: WorldEventNode[]; // Permanent historical log of completed events
  Abolished_Events?: WorldEventNode[]; // Expired / blocked / mutex-excluded events
  Protagonist?: Protagonist;
  Protagonist_Bio?: string;
  Plot_Flags: Record<string, any>;
  Recent_Event?: string;
  Settings?: Settings;
  GalleryItems?: GalleryItem[];
  Gallery?: GalleryItem[];
  Chronicles?: any[];
  Memory_Ledger?: string[];
  Dead_Log?: Array<{ Name: string; Day: number; Reason: string }>;
  Template_Name?: string;
  Template_Id?: string;
  Recent_Items?: (string | InventoryItem)[];
  Recurring_Expenses?: any[];
  Novel_Info?: { name: string; chapter: string };
  Reality_Rules?: any;
  Template_Description?: string;
  Time_Spent?: number | string;
  Minutes_Elapsed?: number;
  Daily_Event?: string;
  Current_Activity?: string;
  Player_Stats?: {
    Charm?: number;
    Intelligence?: number;
    Strength?: number;
    Stamina?: number;
    Status?: number;
    [key: string]: number | undefined;
  };
  Game_Mode?: string;
  Chat_Threads?: Record<string, ChatBubbleItem[]>;
  Weekly_Schedule?: WeeklyScheduleItem[];
  /** 标记周日程表是否已初始化（防止自由世界/毕业清零后被强行重填默认课表） */
  Weekly_Schedule_Initialized?: boolean;
  World_Festivals?: WorldFestival[];
  World_Setting_Profile?: WorldSettingProfile;
  Unread_Messages?: Record<string, number>;
  Proactive_Notifications?: ProactiveMessageItem[];
  /** 不可逆世界事实账本 / 势力资产锁（永不按轮次滑动丢弃） */
  World_Fact_Locks?: WorldFactLock[];
  /** 主角创办的团体/社团/核心势力（至多 3 个活跃团体） */
  Protagonist_Groups?: ProtagonistGroup[];
  /** 模板专属可插拔辅助模块（按剧情阶段与条件逐步解锁，默认为空） */
  World_Modules?: WorldAuxiliaryModule[];
}

export interface ChatTxtAttachment {
  type: 'txt';
  fileName: string;
  title: string;
  summary: string;
  content: string;
  itemName?: string;
  isEvidence?: boolean;
  source?: string;
}

export interface ChatTransferPayload {
  amount: number;
  direction: 'to_character' | 'to_player';
  note?: string;
  status: 'completed' | 'returned';
}

export interface ChatBubbleItem {
  id: string;
  sender: 'player' | 'character';
  senderName: string;
  text: string;
  stickerId?: string;
  timeLabel?: string;
  day?: number;
  isSystemNotice?: boolean;
  proactiveType?: ProactiveSmsType;
  linkedEventId?: string;
  attachment?: ChatTxtAttachment;
  transfer?: ChatTransferPayload;
}

export interface CallTurnItem {
  id: string;
  speaker: 'player' | 'character';
  speakerName: string;
  text: string;
  timeLabel?: string;
}

export interface InteractionHistoryMeta {
  mode: 'call' | 'message' | 'click';
  targetName: string;
  totalMinutes?: number;
  items?: ChatBubbleItem[];
}

export interface GameResponse {
  Narrative?: string;
  Options?: { id: string; text: string }[];
  GameState_Update?: Partial<GameState>;
  narrative?: string;
  options?: { id: string; text: string }[];
  saveData?: Partial<GameState>;
  Thought_Process?: string;
}

export type CriticalCheckAttribute = 'combat' | 'intelligence' | 'charm';

export type CriticalCheckTier =
  | 'critical_fail'
  | 'fail'
  | 'draw'
  | 'success'
  | 'critical_success';

export type MiniGameId =
  // Intelligence (4)
  | 'sokoban'
  | 'stealth_maze'
  | 'four_in_a_row'
  | 'balance_scale'
  // Combat (3)
  | 'bullet_dodge'
  | 'stance_duel'
  | 'blade_intercept'
  // Charm (3)
  | 'heart_cards'
  | 'tavern_bluff'
  | 'rhythm_harmony';

export interface CriticalCheckProbabilities {
  critical_fail: number;
  fail: number;
  draw: number;
  success: number;
  critical_success: number;
  winRate: number;
  nonLossRate: number;
}

export interface CriticalCheckConfig {
  id: string;
  attribute: CriticalCheckAttribute;
  attributeLabel: string;
  playerStat: number;
  targetThreshold: number;
  targetName: string;
  contextTitle: string;
  actionSummary: string;
  relatedEventId?: string;
  miniGameId: MiniGameId;
  difficulty: 'normal' | 'hard';
  worldFlavor: 'ancient' | 'modern';
  baseProbabilities: CriticalCheckProbabilities;
}

export interface CriticalCheckResult {
  config: CriticalCheckConfig;
  playedMiniGame: boolean;
  miniGameScore: number | null; // 0..100 or null if skipped
  miniGameNote: string;
  finalProbabilities: CriticalCheckProbabilities;
  rollValue: number; // 0..99.99
  tier: CriticalCheckTier;
  tierLabel: string;
  effectiveStatAfterBonus: number;
}

