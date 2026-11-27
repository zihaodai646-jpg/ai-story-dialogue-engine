import React, { useMemo, useState } from 'react';
import {
  Castle,
  Compass,
  Crown,
  Flame,
  FlaskConical,
  Globe2,
  MapPin,
  Swords,
  Users,
  Wrench,
  AlertTriangle,
  FastForward,
  CheckCircle2,
  Lock,
} from 'lucide-react';
import {
  GameState,
  ModuleActionSideEffects,
  WarfareAuthorityRole,
  WarfareFacilityType,
  WarfareUnitType,
  WorldAuxiliaryModule,
} from '../types';
import {
  FACILITY_CATALOG,
  UNIT_SPECS,
  WARFARE_ROLE_LABELS,
  WARFARE_STAGE_LABELS,
  advanceWarfareDays,
  assignGeneralToArmy,
  buildCityFacility,
  buildPostRoad,
  computeArmyCombatPower,
  computeEffectiveMarchSpeedKmPerDay,
  equipTechToArmy,
  findRouteBetween,
  getAdjacentCityIds,
  getControlTierLabel,
  importMilitaryTechFromResearch,
  interveneExternalWar,
  launchMilitaryCampaign,
  recruitArmy,
  resolveCampaignEventChoice,
  rewardGeneral,
  setWarfareRoleAndControl,
  trainArmy,
} from '../lib/warfareModule';

export interface WarfareModulePanelProps {
  module: WorldAuxiliaryModule;
  gameState?: GameState;
  researchModule?: WorldAuxiliaryModule | null;
  isSandbox?: boolean;
  onChangeModule: (
    nextModule: WorldAuxiliaryModule,
    extraFlags?: Record<string, boolean>,
    sideEffects?: ModuleActionSideEffects
  ) => void;
  onTriggerAction?: (promptInstruction: string, label: string) => void;
}

type WarTab = 'map' | 'armies' | 'campaigns' | 'infra_tech' | 'external';

const UNIT_LIST: WarfareUnitType[] = ['步兵', '骑兵', '弓弩', '攻城营', '水师'];
const FACILITY_LIST: WarfareFacilityType[] = [
  'horse_ranch',
  'great_wall',
  'arsenal',
  'granary',
  'beacon_tower',
];

export const WarfareModulePanel: React.FC<WarfareModulePanelProps> = ({
  module,
  gameState,
  researchModule,
  isSandbox = false,
  onChangeModule,
  onTriggerAction,
}) => {
  const wd = module.warfareData;
  const [activeTab, setActiveTab] = useState<WarTab>('map');
  const [selectedCityId, setSelectedCityId] = useState<string>(
    wd?.cities.find((c) => c.isPlayerBase)?.id || wd?.cities[0]?.id || ''
  );
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string; promptHook?: string } | null>(null);

  // Recruit form state
  const [recruitCityId, setRecruitCityId] = useState<string>('');
  const [recruitUnitType, setRecruitUnitType] = useState<WarfareUnitType>('步兵');
  const [recruitCount, setRecruitCount] = useState<number>(3000);

  // Campaign launch form state
  const [launchArmyId, setLaunchArmyId] = useState<string>('');
  const [launchTargetCityId, setLaunchTargetCityId] = useState<string>('');
  const [launchRulerLead, setLaunchRulerLead] = useState<boolean>(false);

  // Facility build city selector
  const [infraCityId, setInfraCityId] = useState<string>('');
  // Tech equip army selector
  const [equipArmyId, setEquipArmyId] = useState<string>('');

  if (!wd) return null;

  const isLocked = module.status === 'locked' && !isSandbox;
  const isRuler = wd.playerRole === 'ruler';
  const isGeneral = wd.playerRole === 'general';
  const isCommoner = wd.playerRole === 'commoner';

  const playerCities = useMemo(
    () => wd.cities.filter((c) => c.factionId === wd.playerFactionId),
    [wd.cities, wd.playerFactionId]
  );
  const playerArmies = useMemo(
    () => wd.armies.filter((a) => a.factionId === wd.playerFactionId && a.status !== 'destroyed'),
    [wd.armies, wd.playerFactionId]
  );
  const playerGenerals = useMemo(
    () => wd.generals.filter((g) => g.factionId === wd.playerFactionId),
    [wd.generals, wd.playerFactionId]
  );
  const pendingEvents = useMemo(
    () => wd.campaignEvents.filter((e) => !e.resolved),
    [wd.campaignEvents]
  );
  const activeCampaigns = useMemo(
    () =>
      wd.campaigns.filter(
        (c) => c.phase === 'marching' || c.phase === 'encircling' || c.phase === 'assaulting'
      ),
    [wd.campaigns]
  );

  const effectiveSelectedCityId =
    wd.cities.some((c) => c.id === selectedCityId) ? selectedCityId : wd.cities[0]?.id || '';
  const selectedCity = wd.cities.find((c) => c.id === effectiveSelectedCityId);

  const effectiveRecruitCityId =
    playerCities.some((c) => c.id === recruitCityId) ? recruitCityId : playerCities[0]?.id || '';
  const effectiveInfraCityId =
    playerCities.some((c) => c.id === infraCityId) ? infraCityId : playerCities[0]?.id || '';

  const commandableArmies = useMemo(() => {
    if (isRuler) return playerArmies;
    if (isGeneral) return playerArmies.filter((a) => a.id === wd.playerCommandedArmyId);
    return [];
  }, [isRuler, isGeneral, playerArmies, wd.playerCommandedArmyId]);

  const effectiveLaunchArmyId =
    commandableArmies.some((a) => a.id === launchArmyId)
      ? launchArmyId
      : commandableArmies[0]?.id || '';
  const launchArmy = commandableArmies.find((a) => a.id === effectiveLaunchArmyId);

  const launchAdjacentCityIds = useMemo(() => {
    if (!launchArmy) return [];
    return getAdjacentCityIds(wd, launchArmy.locationCityId);
  }, [wd, launchArmy]);

  const effectiveLaunchTargetId = launchAdjacentCityIds.includes(launchTargetCityId)
    ? launchTargetCityId
    : launchAdjacentCityIds.find(
        (cid) => wd.cities.find((c) => c.id === cid)?.factionId !== wd.playerFactionId
      ) ||
      launchAdjacentCityIds[0] ||
      '';

  const launchPreviewRoute =
    launchArmy && effectiveLaunchTargetId
      ? findRouteBetween(wd, launchArmy.locationCityId, effectiveLaunchTargetId)
      : undefined;
  const launchSpeedPreview =
    launchArmy && launchPreviewRoute
      ? computeEffectiveMarchSpeedKmPerDay(wd, launchArmy, launchPreviewRoute)
      : null;

  const effectiveEquipArmyId =
    playerArmies.some((a) => a.id === equipArmyId) ? equipArmyId : playerArmies[0]?.id || '';

  const playerFaction = wd.factions.find((f) => f.id === wd.playerFactionId);
  const ownedPct = Math.round((playerCities.length / Math.max(1, wd.cities.length)) * 100);
  const protagonistPower = Number(
    gameState?.Protagonist?.PowerSystem?.CombatPower ??
      gameState?.Protagonist?.PowerSystem?.Value ??
      0
  );

  const applyResult = (
    res: {
      module: WorldAuxiliaryModule;
      ok: boolean;
      message: string;
      unlockedFlags?: Record<string, boolean>;
      sideEffects?: ModuleActionSideEffects;
      promptHook?: string;
    }
  ) => {
    setFeedback({ ok: res.ok, text: res.message, promptHook: res.promptHook });
    if (res.ok) {
      onChangeModule(res.module, res.unlockedFlags, res.sideEffects);
    }
  };

  if (isLocked) {
    return (
      <div className="p-5 rounded-xl bg-zinc-950/70 border border-zinc-800 space-y-3">
        <div className="flex items-center gap-2 text-zinc-300">
          <Lock className="w-4 h-4 text-zinc-500 shrink-0" />
          <h5 className="text-sm font-semibold">战争与疆域大地图尚未解锁</h5>
        </div>
        <p className="text-xs text-zinc-400 leading-relaxed">
          {module.unlockCondition?.description || '需在主线剧情中卷入战乱、获授兵权或实际掌控根据地后激活。'}
        </p>
        <p className="text-xs text-zinc-500">
          当前大世界外部战局暗流涌动，待满足前置条件后将按实际身份（普通民众 / 统兵将领 / 政权统治者）开放对应权能。
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Sandbox Role & Control Switcher */}
      {isSandbox && (
        <div className="p-3.5 rounded-xl bg-zinc-900/70 border border-zinc-800 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-zinc-200">
              沙盘权限调试（切换身份与实控统治力）
            </span>
            <div className="flex items-center gap-1 p-1 bg-zinc-950 rounded-lg border border-zinc-800">
              {(['commoner', 'general', 'ruler'] as WarfareAuthorityRole[]).map((role) => (
                <button
                  key={role}
                  type="button"
                  onClick={() => applyResult(setWarfareRoleAndControl(module, { role }))}
                  className={`px-3 py-1 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
                    wd.playerRole === role
                      ? 'bg-rose-600 text-white'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {role === 'commoner' ? '普通民众' : role === 'general' ? '统兵将领' : '政权统治者'}
                </button>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <label className="space-y-1">
              <div className="flex items-center justify-between text-zinc-400">
                <span>实控程度</span>
                <span className="font-mono tabular-nums text-zinc-200">{wd.effectiveControlPct}%</span>
              </div>
              <input
                type="range"
                min={10}
                max={100}
                value={wd.effectiveControlPct}
                onChange={(e) =>
                  applyResult(
                    setWarfareRoleAndControl(module, { effectiveControlPct: Number(e.target.value) })
                  )
                }
                className="w-full accent-rose-500"
              />
            </label>
            <label className="space-y-1">
              <div className="flex items-center justify-between text-zinc-400">
                <span>统治力（低统治力下悍将易叛乱）</span>
                <span className="font-mono tabular-nums text-zinc-200">{wd.governanceStrength}/100</span>
              </div>
              <input
                type="range"
                min={10}
                max={100}
                value={wd.governanceStrength}
                onChange={(e) =>
                  applyResult(
                    setWarfareRoleAndControl(module, { governanceStrength: Number(e.target.value) })
                  )
                }
                className="w-full accent-rose-500"
              />
            </label>
          </div>
        </div>
      )}

      {/* Top Strategic KPI Strip (Clean typography, zero pills) */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="p-3 rounded-xl bg-zinc-950/70 border border-zinc-800/90 space-y-0.5">
          <p className="text-[11px] text-zinc-500">战争权限 · 第 {wd.warDay} 日</p>
          <p className="text-sm font-bold text-rose-400 truncate">
            {wd.playerRole === 'ruler' ? '政权统治者' : wd.playerRole === 'general' ? '统兵将领' : '普通民众'}
          </p>
          <p className="text-[11px] text-zinc-400 truncate">
            {getControlTierLabel(wd.effectiveControlPct, wd.governanceStrength)}
          </p>
        </div>

        <div className="p-3 rounded-xl bg-zinc-950/70 border border-zinc-800/90 space-y-0.5">
          <p className="text-[11px] text-zinc-500">实控疆域（统一目标 {wd.unificationTargetPct}%）</p>
          <p className="text-sm font-bold font-mono tabular-nums text-amber-300">
            {playerCities.length} / {wd.cities.length} 城 ({ownedPct}%)
          </p>
          <p className="text-[11px] text-zinc-400 truncate">
            阵营：{playerFaction?.name || '己方'}
          </p>
        </div>

        <div className="p-3 rounded-xl bg-zinc-950/70 border border-zinc-800/90 space-y-0.5">
          <p className="text-[11px] text-zinc-500">实控度 / 统治力</p>
          <p className="text-sm font-bold font-mono tabular-nums text-zinc-100">
            {wd.effectiveControlPct}% / {wd.governanceStrength}
          </p>
          <p className="text-[11px] text-zinc-400 font-mono tabular-nums">
            仁暴风评：{wd.reputationScore >= 0 ? `+${wd.reputationScore}` : wd.reputationScore}
          </p>
        </div>

        <div className="p-3 rounded-xl bg-zinc-950/70 border border-zinc-800/90 space-y-0.5">
          <p className="text-[11px] text-zinc-500">军费国库</p>
          <p className="text-sm font-bold font-mono tabular-nums text-emerald-400">
            {isRuler ? `${Math.round(wd.warTreasury).toLocaleString()} 两` : '无国库支配权'}
          </p>
          <p className="text-[11px] text-zinc-400 font-mono tabular-nums">
            机动军团：{playerArmies.length} 支
          </p>
        </div>

        <div className="p-3 rounded-xl bg-zinc-950/70 border border-zinc-800/90 space-y-0.5">
          <p className="text-[11px] text-zinc-500">进行中战线</p>
          <p className="text-sm font-bold font-mono tabular-nums text-sky-300">
            己方 {activeCampaigns.length} · 域外 {wd.externalWars.filter((e) => e.status === 'active').length}
          </p>
          <p className="text-[11px] text-zinc-400 truncate">
            {pendingEvents.length > 0
              ? `待决军前事件 ${pendingEvents.length} 项`
              : WARFARE_STAGE_LABELS[module.currentStage]?.split('（')[0]}
          </p>
        </div>
      </div>

      {/* Urgent Pending Event Banner */}
      {pendingEvents.length > 0 && activeTab !== 'campaigns' && (
        <div className="p-3.5 rounded-xl bg-rose-950/40 border border-rose-500/40 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs text-rose-200">
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>
              军前突发事件待决：<strong className="text-white">{pendingEvents[0].title}</strong>（处置后方可继续推进战局日程）
            </span>
          </div>
          <button
            type="button"
            onClick={() => setActiveTab('campaigns')}
            className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-xs font-semibold text-white whitespace-nowrap transition-colors"
          >
            前往决断
          </button>
        </div>
      )}

      {/* Feedback Bar */}
      {feedback && (
        <div
          className={`p-3 rounded-xl border text-xs flex flex-wrap items-center justify-between gap-2 ${
            feedback.ok
              ? 'bg-emerald-950/30 border-emerald-500/30 text-emerald-300'
              : 'bg-rose-950/30 border-rose-500/30 text-rose-300'
          }`}
        >
          <span className="leading-relaxed">{feedback.text}</span>
          {feedback.promptHook && onTriggerAction && (
            <button
              type="button"
              onClick={() => onTriggerAction(feedback.promptHook!, '同步战局决断至主对话')}
              className="px-3 py-1 rounded-lg bg-zinc-100 hover:bg-white text-black text-xs font-semibold whitespace-nowrap shrink-0"
            >
              送入主对话演绎
            </button>
          )}
        </div>
      )}

      {/* Navigation Tabs + Quick Time Advance Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-2 border-b border-zinc-800/80">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-zinc-950 rounded-lg border border-zinc-800">
          {[
            { id: 'map' as WarTab, label: '疆域大地图', Icon: Compass },
            { id: 'armies' as WarTab, label: '军团与将领', Icon: Users },
            {
              id: 'campaigns' as WarTab,
              label: pendingEvents.length > 0 ? `征战事件 (${pendingEvents.length})` : '征战与行军',
              Icon: Swords,
            },
            { id: 'infra_tech' as WarTab, label: '设施与军工科技', Icon: Wrench },
            { id: 'external' as WarTab, label: '外部列强战局', Icon: Globe2 },
          ].map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap inline-flex items-center gap-1.5 transition-colors ${
                activeTab === id
                  ? 'bg-zinc-800 text-white'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              {label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5">
          <span className="text-[11px] text-zinc-500 mr-1">推演日程：</span>
          {[1, 3, 7].map((d) => (
            <button
              key={d}
              type="button"
              onClick={() =>
                applyResult(
                  advanceWarfareDays(module, d, { protagonistPowerValue: protagonistPower })
                )
              }
              className="px-2.5 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-xs font-mono tabular-nums text-zinc-200 whitespace-nowrap inline-flex items-center gap-1 transition-colors"
            >
              <FastForward className="w-3 h-3 text-rose-400" />+{d}日
            </button>
          ))}
        </div>
      </div>

      {/* ==================== TAB 1: CONTINENTAL STRATEGIC MAP ==================== */}
      {activeTab === 'map' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Interactive SVG Map */}
          <div className="lg:col-span-8 p-3 rounded-xl bg-zinc-950 border border-zinc-800 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-zinc-200">{wd.mapScaleKm.regionName}</span>
              <div className="flex flex-wrap items-center gap-3 text-[11px] text-zinc-400">
                {wd.factions.map((fac) => (
                  <span key={fac.id} className="inline-flex items-center gap-1.5">
                    <span
                      className="w-2.5 h-2.5 rounded-sm inline-block"
                      style={{ backgroundColor: fac.colorHex }}
                    />
                    {fac.name}
                  </span>
                ))}
                <span className="text-amber-400">━━ 驿道加速</span>
                <span className="text-zinc-500">╌╌ 普通野道</span>
              </div>
            </div>

            <div className="w-full overflow-hidden rounded-lg bg-[#0d1117] border border-zinc-800/90">
              <svg
                viewBox={`0 0 ${wd.mapScaleKm.widthKm} ${wd.mapScaleKm.heightKm}`}
                className="w-full h-auto block select-none"
                role="img"
                aria-label="大世界城市与城际路网战略图"
              >
                {/* 200km Grid */}
                {Array.from({ length: 8 }).map((_, i) => (
                  <line
                    key={`gx_${i}`}
                    x1={i * 200}
                    y1={0}
                    x2={i * 200}
                    y2={wd.mapScaleKm.heightKm}
                    stroke="#1e293b"
                    strokeWidth={1.5}
                    strokeDasharray="6 10"
                  />
                ))}
                {Array.from({ length: 6 }).map((_, i) => (
                  <line
                    key={`gy_${i}`}
                    x1={0}
                    y1={i * 200}
                    x2={wd.mapScaleKm.widthKm}
                    y2={i * 200}
                    stroke="#1e293b"
                    strokeWidth={1.5}
                    strokeDasharray="6 10"
                  />
                ))}

                {/* Scale Bar (200km) */}
                <g transform="translate(50, 1035)">
                  <line x1={0} y1={0} x2={200} y2={0} stroke="#94a3b8" strokeWidth={3} />
                  <line x1={0} y1={-8} x2={0} y2={8} stroke="#94a3b8" strokeWidth={2} />
                  <line x1={200} y1={-8} x2={200} y2={8} stroke="#94a3b8" strokeWidth={2} />
                  <text x={100} y={-14} textAnchor="middle" fill="#94a3b8" fontSize={22} fontFamily="monospace">
                    比例尺 200 km（步兵约8日 · 驿道约5日）
                  </text>
                </g>

                {/* Inter-city Routes */}
                {wd.routes.map((rt) => {
                  const cA = wd.cities.find((c) => c.id === rt.fromCityId);
                  const cB = wd.cities.find((c) => c.id === rt.toCityId);
                  if (!cA || !cB) return null;
                  const mx = (cA.xKm + cB.xKm) / 2;
                  const my = (cA.yKm + cB.yKm) / 2;
                  return (
                    <g key={rt.id}>
                      <line
                        x1={cA.xKm}
                        y1={cA.yKm}
                        x2={cB.xKm}
                        y2={cB.yKm}
                        stroke={rt.hasPostRoad ? '#f59e0b' : '#475569'}
                        strokeWidth={rt.hasPostRoad ? 6 : 3.5}
                        strokeDasharray={rt.hasPostRoad ? undefined : '12 10'}
                        opacity={rt.hasPostRoad ? 0.9 : 0.65}
                      />
                      <rect
                        x={mx - 44}
                        y={my - 14}
                        width={88}
                        height={24}
                        rx={4}
                        fill="#0f172a"
                        opacity={0.85}
                      />
                      <text
                        x={mx}
                        y={my + 4}
                        textAnchor="middle"
                        fill={rt.hasPostRoad ? '#fbbf24' : '#94a3b8'}
                        fontSize={18}
                        fontFamily="monospace"
                      >
                        {rt.distanceKm}km{rt.hasPostRoad ? '·驿' : ''}
                      </text>
                    </g>
                  );
                })}

                {/* Active Marching Armies interpolated along routes */}
                {activeCampaigns.map((camp) => {
                  const fromC = wd.cities.find((c) => c.id === camp.fromCityId);
                  const toC = wd.cities.find((c) => c.id === camp.targetCityId);
                  if (!fromC || !toC) return null;
                  const ratio =
                    camp.phase === 'marching'
                      ? Math.min(0.92, Math.max(0.1, camp.traveledKm / Math.max(1, camp.totalDistanceKm)))
                      : 0.92;
                  const ax = fromC.xKm + (toC.xKm - fromC.xKm) * ratio;
                  const ay = fromC.yKm + (toC.yKm - fromC.yKm) * ratio;
                  return (
                    <g key={camp.id} transform={`translate(${ax}, ${ay})`}>
                      <circle r={22} fill="#e11d48" stroke="#fef2f2" strokeWidth={4} />
                      <text y={7} textAnchor="middle" fill="#ffffff" fontSize={20} fontWeight="bold">
                        {camp.isRulerLeading ? '驾' : '军'}
                      </text>
                    </g>
                  );
                })}

                {/* Cities */}
                {wd.cities.map((city) => {
                  const fac = wd.factions.find((f) => f.id === city.factionId);
                  const color = fac?.colorHex || '#94a3b8';
                  const isSel = city.id === effectiveSelectedCityId;
                  const hasWall = city.facilities.some((f) => f.type === 'great_wall');
                  const hasExtWar = wd.externalWars.some(
                    (e) => e.status === 'active' && e.contestedCityId === city.id
                  );
                  return (
                    <g
                      key={city.id}
                      transform={`translate(${city.xKm}, ${city.yKm})`}
                      onClick={() => setSelectedCityId(city.id)}
                      className="cursor-pointer"
                    >
                      {isSel && (
                        <circle
                          r={city.isCapital ? 48 : 39}
                          fill="none"
                          stroke="#ffffff"
                          strokeWidth={4}
                          strokeDasharray="8 6"
                        />
                      )}
                      {hasWall && (
                        <circle
                          r={city.isCapital ? 41 : 33}
                          fill="none"
                          stroke="#cbd5e1"
                          strokeWidth={3.5}
                        />
                      )}
                      <circle
                        r={city.isCapital ? 32 : 24}
                        fill={color}
                        stroke="#09090b"
                        strokeWidth={4}
                      />
                      <text
                        y={7}
                        textAnchor="middle"
                        fill="#09090b"
                        fontSize={city.isCapital ? 24 : 20}
                        fontWeight="bold"
                      >
                        {fac?.shortName || '城'}
                      </text>
                      {hasExtWar && (
                        <text
                          x={30}
                          y={-22}
                          fill="#fb7185"
                          fontSize={24}
                          fontWeight="bold"
                        >
                          ⚔
                        </text>
                      )}
                      <text
                        y={city.isCapital ? 58 : 48}
                        textAnchor="middle"
                        fill="#f8fafc"
                        fontSize={24}
                        fontWeight="bold"
                      >
                        {city.name}
                      </text>
                      <text
                        y={city.isCapital ? 82 : 70}
                        textAnchor="middle"
                        fill="#94a3b8"
                        fontSize={18}
                        fontFamily="monospace"
                      >
                        守军 {(city.garrisonTroops / 1000).toFixed(1)}k · 墙Lv.{city.wallLevel}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>
          </div>

          {/* Selected City Dossier */}
          <div className="lg:col-span-4 p-4 rounded-xl bg-zinc-950/80 border border-zinc-800 space-y-3.5">
            {selectedCity ? (
              <>
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <h5 className="text-sm font-bold text-white flex items-center gap-1.5">
                      <MapPin className="w-4 h-4 text-rose-400 shrink-0" />
                      {selectedCity.name}
                    </h5>
                    <span className="text-xs font-semibold text-amber-300">
                      {wd.factions.find((f) => f.id === selectedCity.factionId)?.name || '未知势力'}
                    </span>
                  </div>
                  <p className="text-[11px] text-zinc-400">
                    {selectedCity.region} · {selectedCity.terrain}
                    {selectedCity.isCapital ? ' · 国家都城' : ''}
                  </p>
                  {selectedCity.description && (
                    <p className="text-xs text-zinc-400 leading-relaxed pt-1">
                      {selectedCity.description}
                    </p>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs pt-2 border-t border-zinc-800/80 font-mono tabular-nums">
                  <div className="text-zinc-400">
                    人口：<span className="text-zinc-100">{(selectedCity.population / 10000).toFixed(1)} 万</span>
                  </div>
                  <div className="text-zinc-400">
                    驻防：<span className="text-zinc-100">{selectedCity.garrisonTroops.toLocaleString()} 人</span>
                  </div>
                  <div className="text-zinc-400">
                    城墙 / 城防：<span className="text-zinc-100">Lv.{selectedCity.wallLevel} / {selectedCity.defenseRating}</span>
                  </div>
                  <div className="text-zinc-400">
                    月税 / 民心：<span className="text-zinc-100">{selectedCity.taxIncomePerMonth} 两 / {selectedCity.publicOrder}</span>
                  </div>
                </div>

                {/* Built Facilities at this City */}
                <div className="space-y-1.5 pt-2 border-t border-zinc-800/80">
                  <p className="text-[11px] font-semibold text-zinc-400">城内已建战争设施</p>
                  {selectedCity.facilities.length === 0 ? (
                    <p className="text-xs text-zinc-500">暂无大型战争设施</p>
                  ) : (
                    <div className="space-y-1">
                      {selectedCity.facilities.map((f) => (
                        <div key={f.type} className="text-xs text-zinc-300 flex items-center justify-between gap-2">
                          <span>{f.name} Lv.{f.level}</span>
                          <span className="text-[11px] text-zinc-500 truncate max-w-[160px]">{f.effectSummary}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Connected Inter-city Routes */}
                <div className="space-y-1.5 pt-2 border-t border-zinc-800/80">
                  <p className="text-[11px] font-semibold text-zinc-400">直达城际道路（真实公里）</p>
                  <div className="space-y-1.5">
                    {wd.routes
                      .filter(
                        (r) => r.fromCityId === selectedCity.id || r.toCityId === selectedCity.id
                      )
                      .map((rt) => {
                        const otherId =
                          rt.fromCityId === selectedCity.id ? rt.toCityId : rt.fromCityId;
                        const otherCity = wd.cities.find((c) => c.id === otherId);
                        const canBuildRoad =
                          isRuler &&
                          (selectedCity.factionId === wd.playerFactionId ||
                            otherCity?.factionId === wd.playerFactionId) &&
                          rt.postRoadLevel < 3;
                        const roadCost = Math.round(
                          rt.postRoadBuildCost * (1 + rt.postRoadLevel * 0.4)
                        );
                        return (
                          <div
                            key={rt.id}
                            className="p-2 rounded-lg bg-zinc-900/70 border border-zinc-800/80 flex items-center justify-between gap-2 text-xs"
                          >
                            <div className="min-w-0">
                              <p className="text-zinc-200 truncate">
                                → {otherCity?.name || otherId} ·{' '}
                                <span className="font-mono tabular-nums">{rt.distanceKm}km</span>
                              </p>
                              <p className="text-[11px] text-zinc-500">
                                {rt.terrainLabel} ·{' '}
                                {rt.hasPostRoad ? `已修驿道 Lv.${rt.postRoadLevel}` : '未修驿道'}
                              </p>
                            </div>
                            {canBuildRoad && (
                              <button
                                type="button"
                                onClick={() => applyResult(buildPostRoad(module, rt.id))}
                                className="px-2.5 py-1 rounded-md bg-amber-600/90 hover:bg-amber-500 text-[11px] font-semibold text-white whitespace-nowrap shrink-0"
                              >
                                {rt.hasPostRoad ? `升级驿道` : `修驿道`} ({roadCost}两)
                              </button>
                            )}
                          </div>
                        );
                      })}
                  </div>
                </div>

                {/* Stationed Armies at this city */}
                <div className="space-y-1.5 pt-2 border-t border-zinc-800/80">
                  <p className="text-[11px] font-semibold text-zinc-400">驻扎机动军团</p>
                  {wd.armies.filter(
                    (a) => a.locationCityId === selectedCity.id && a.status !== 'destroyed'
                  ).length === 0 ? (
                    <p className="text-xs text-zinc-500">当前无驻扎野战军团</p>
                  ) : (
                    wd.armies
                      .filter(
                        (a) => a.locationCityId === selectedCity.id && a.status !== 'destroyed'
                      )
                      .map((a) => (
                        <div
                          key={a.id}
                          className="text-xs text-zinc-300 flex items-center justify-between gap-2"
                        >
                          <span>
                            {a.name}（{a.unitType}）
                          </span>
                          <span className="font-mono tabular-nums text-zinc-400">
                            {a.troops.toLocaleString()}人
                          </span>
                        </div>
                      ))
                  )}
                </div>
              </>
            ) : null}
          </div>
        </div>
      )}

      {/* ==================== TAB 2: ARMIES & GENERALS ==================== */}
      {activeTab === 'armies' && (
        <div className="space-y-5">
          {isCommoner && (
            <div className="p-4 rounded-xl bg-zinc-950/70 border border-zinc-800 text-xs text-zinc-400">
              当前身份为<strong className="text-zinc-200">普通民众</strong>，仅可阅览天下军情，无权招募训练军队或调配将领。
            </div>
          )}

          {/* Ruler Recruitment Form */}
          {isRuler && (
            <div className="p-4 rounded-xl bg-zinc-950/80 border border-zinc-800 space-y-3">
              <h5 className="text-xs font-bold text-zinc-200">招募新军 / 补充兵员（花费军费国库）</h5>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
                <select
                  value={effectiveRecruitCityId}
                  onChange={(e) => setRecruitCityId(e.target.value)}
                  className="px-3 py-2 rounded-lg bg-zinc-900 border border-zinc-800 text-zinc-100"
                >
                  {playerCities.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}（{(c.population / 10000).toFixed(1)}万人）
                    </option>
                  ))}
                </select>
                <select
                  value={recruitUnitType}
                  onChange={(e) => setRecruitUnitType(e.target.value as WarfareUnitType)}
                  className="px-3 py-2 rounded-lg bg-zinc-900 border border-zinc-800 text-zinc-100"
                >
                  {UNIT_LIST.map((ut) => (
                    <option key={ut} value={ut}>
                      {ut}（日行 {UNIT_SPECS[ut].baseSpeedKmPerDay}km · {UNIT_SPECS[ut].recruitCostPer1000}两/千人）
                    </option>
                  ))}
                </select>
                <select
                  value={recruitCount}
                  onChange={(e) => setRecruitCount(Number(e.target.value))}
                  className="px-3 py-2 rounded-lg bg-zinc-900 border border-zinc-800 text-zinc-100 font-mono"
                >
                  {[2000, 3000, 5000, 8000].map((n) => (
                    <option key={n} value={n}>
                      招募 {n.toLocaleString()} 人
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={!effectiveRecruitCityId}
                  onClick={() =>
                    applyResult(
                      recruitArmy(module, {
                        cityId: effectiveRecruitCityId,
                        unitType: recruitUnitType,
                        troopsToRecruit: recruitCount,
                      })
                    )
                  }
                  className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-semibold whitespace-nowrap transition-colors"
                >
                  拨款招募
                </button>
              </div>
              <p className="text-[11px] text-zinc-500">
                {UNIT_SPECS[recruitUnitType].description}
              </p>
            </div>
          )}

          {/* Player Armies Grid */}
          <div className="space-y-2.5">
            <h5 className="text-xs font-bold text-zinc-300">
              己方野战军团（{playerArmies.length} 支）
            </h5>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {playerArmies.map((army) => {
                const locCity = wd.cities.find((c) => c.id === army.locationCityId);
                const gen = army.generalId
                  ? wd.generals.find((g) => g.id === army.generalId)
                  : undefined;
                const pow = computeArmyCombatPower(wd, army);
                const isMyCommand = isRuler || (isGeneral && wd.playerCommandedArmyId === army.id);
                return (
                  <div
                    key={army.id}
                    className="p-4 rounded-xl bg-zinc-950/80 border border-zinc-800 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h6 className="text-sm font-bold text-white flex items-center gap-1.5">
                          {army.name}
                          {army.isRulerLeading && (
                            <Crown className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                          )}
                        </h6>
                        <p className="text-xs text-zinc-400">
                          {army.unitType} · 驻「{locCity?.name || '行军中'}」· 基础日行 {army.baseSpeedKmPerDay}km
                        </p>
                      </div>
                      <span className="text-xs font-mono tabular-nums text-zinc-300">
                        {army.status === 'garrisoned'
                          ? '待命驻防'
                          : army.status === 'marching'
                            ? '大地图行军中'
                            : '围城作战中'}
                      </span>
                    </div>

                    <div className="grid grid-cols-3 gap-2 text-xs font-mono tabular-nums text-zinc-300 pt-2 border-t border-zinc-800/80">
                      <div>兵力：{army.troops.toLocaleString()}</div>
                      <div>训练：{army.training}/100</div>
                      <div>士气：{army.morale}/100</div>
                      <div>野战力：{pow.fieldPower}</div>
                      <div>攻城力：{pow.siegePower}</div>
                      <div>月饷：{army.monthlyUpkeep}两</div>
                    </div>

                    <div className="text-xs text-zinc-400">
                      主将：
                      <span className="text-zinc-100 font-medium">
                        {army.isRulerLeading
                          ? '统治者御驾亲征（绝不叛乱）'
                          : gen
                            ? `${gen.name}（统${gen.command}/武${gen.valor}/忠${gen.loyalty}）`
                            : '暂缺主将（战力折损）'}
                      </span>
                    </div>

                    {army.equippedTechIds.length > 0 && (
                      <div className="text-[11px] text-emerald-400">
                        已列装军工：
                        {army.equippedTechIds
                          .map((tid) => wd.militaryTechs.find((t) => t.id === tid)?.name || tid)
                          .join(' · ')}
                      </div>
                    )}

                    {/* Controls */}
                    {isMyCommand && (
                      <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-zinc-800/80">
                        <button
                          type="button"
                          disabled={army.status !== 'garrisoned'}
                          onClick={() => applyResult(trainArmy(module, army.id))}
                          className="px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 disabled:opacity-40 text-xs text-zinc-100 whitespace-nowrap transition-colors"
                        >
                          操练整训
                        </button>

                        {isRuler && (
                          <>
                            <select
                              value={army.generalId || ''}
                              onChange={(e) =>
                                applyResult(
                                  assignGeneralToArmy(module, {
                                    armyId: army.id,
                                    generalId: e.target.value || null,
                                  })
                                )
                              }
                              className="px-2.5 py-1.5 rounded-lg bg-zinc-900 border border-zinc-700 text-xs text-zinc-200 max-w-[165px]"
                            >
                              <option value="">— 任免将领 —</option>
                              {playerGenerals
                                .filter((g) => g.status === 'active' && !g.isProtagonist)
                                .map((g) => (
                                  <option key={g.id} value={g.id}>
                                    {g.name} (统{g.command}/忠{g.loyalty} · {g.stipendCost}两)
                                  </option>
                                ))}
                            </select>

                            {!army.isRulerLeading && (
                              <button
                                type="button"
                                onClick={() =>
                                  applyResult(
                                    assignGeneralToArmy(module, {
                                      armyId: army.id,
                                      generalId: null,
                                      rulerPersonalLead: true,
                                    })
                                  )
                                }
                                className="px-3 py-1.5 rounded-lg bg-amber-600/90 hover:bg-amber-500 text-xs font-semibold text-white whitespace-nowrap inline-flex items-center gap-1 transition-colors"
                              >
                                <Crown className="w-3.5 h-3.5" />
                                御驾亲征
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Generals Roster & Loyalty Risk */}
          <div className="space-y-2.5 pt-2 border-t border-zinc-800/80">
            <h5 className="text-xs font-bold text-zinc-300">
              将领名册与忠诚监控（低忠诚 + 低统治力存在阵前投降或据城叛乱风险）
            </h5>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {wd.generals.map((g) => {
                const riskHigh = !g.isProtagonist && g.status === 'active' && g.loyalty < 52;
                const assigned = wd.armies.find((a) => a.id === g.assignedArmyId);
                return (
                  <div
                    key={g.id}
                    className="p-3.5 rounded-xl bg-zinc-950/70 border border-zinc-800 flex flex-col justify-between gap-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-xs font-bold text-white">
                          {g.name} · <span className="text-zinc-400 font-normal">{g.title}</span>
                        </p>
                        <p className="text-[11px] text-zinc-500 mt-0.5">{g.trait}</p>
                      </div>
                      <span
                        className={`text-[11px] font-semibold whitespace-nowrap ${
                          g.status === 'defected' || g.status === 'rebelled'
                            ? 'text-rose-400'
                            : riskHigh
                              ? 'text-amber-400'
                              : 'text-emerald-400'
                        }`}
                      >
                        {g.status === 'defected'
                          ? '已阵前倒戈'
                          : g.status === 'rebelled'
                            ? '已拥兵叛乱'
                            : g.status === 'injured'
                              ? '负伤休养'
                              : riskHigh
                                ? '忠诚隐患'
                                : '在役效忠'}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono tabular-nums text-zinc-300">
                      <span>
                        统帅 {g.command} · 武勇 {g.valor} · 忠诚 {g.loyalty} · 野心 {g.ambition}
                      </span>
                      {isRuler && !g.isProtagonist && g.status === 'active' && (
                        <button
                          type="button"
                          onClick={() => applyResult(rewardGeneral(module, g.id))}
                          className="px-2.5 py-1 rounded-md bg-zinc-800 hover:bg-zinc-700 text-[11px] text-amber-300 whitespace-nowrap"
                        >
                          赏赐安抚 (1200两)
                        </button>
                      )}
                    </div>
                    {assigned && (
                      <p className="text-[11px] text-zinc-500">当前统辖：{assigned.name}</p>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ==================== TAB 3: CAMPAIGNS & MARCH EVENTS ==================== */}
      {activeTab === 'campaigns' && (
        <div className="space-y-5">
          {/* Urgent Pending Campaign Events (Breach Captives / General Duel / Ambush) */}
          {pendingEvents.length > 0 && (
            <div className="space-y-3">
              <h5 className="text-xs font-bold text-rose-400 flex items-center gap-1.5">
                <Flame className="w-4 h-4" />
                军前紧急突发事件（请立即决断）
              </h5>
              {pendingEvents.map((evt) => (
                <div
                  key={evt.id}
                  className="p-4 rounded-xl bg-rose-950/25 border border-rose-500/40 space-y-3"
                >
                  <div>
                    <h6 className="text-sm font-bold text-white">{evt.title}</h6>
                    <p className="text-xs text-zinc-300 leading-relaxed mt-1">{evt.description}</p>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    {evt.options.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() =>
                          applyResult(
                            resolveCampaignEventChoice(module, evt.id, opt.id, protagonistPower)
                          )
                        }
                        className="text-left p-3 rounded-lg bg-zinc-950/90 hover:bg-zinc-900 border border-zinc-800 hover:border-rose-500/50 transition-colors space-y-1"
                      >
                        <p className="text-xs font-bold text-zinc-100">{opt.label}</p>
                        <p className="text-[11px] text-zinc-400 leading-snug">{opt.summary}</p>
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Launch Military Campaign Panel */}
          {!isCommoner && (
            <div className="p-4 rounded-xl bg-zinc-950/80 border border-zinc-800 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h5 className="text-xs font-bold text-zinc-200">
                  发动军事行动（遵循大地图真实公里与城际通连）
                </h5>
                {isGeneral && (
                  <span className="text-[11px] text-amber-400">
                    将领权限：仅可亲自率领受命管辖之军团出征
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <select
                  value={effectiveLaunchArmyId}
                  onChange={(e) => setLaunchArmyId(e.target.value)}
                  className="px-3 py-2 rounded-lg bg-zinc-900 border border-zinc-800 text-zinc-100"
                >
                  {commandableArmies.map((a) => {
                    const loc = wd.cities.find((c) => c.id === a.locationCityId)?.name || '未知';
                    return (
                      <option key={a.id} value={a.id}>
                        {a.name}（{a.unitType} {a.troops}人 · 驻{loc}）
                      </option>
                    );
                  })}
                </select>

                <select
                  value={effectiveLaunchTargetId}
                  onChange={(e) => setLaunchTargetCityId(e.target.value)}
                  className="px-3 py-2 rounded-lg bg-zinc-900 border border-zinc-800 text-zinc-100"
                >
                  {launchAdjacentCityIds.map((cid) => {
                    const c = wd.cities.find((x) => x.id === cid);
                    if (!c) return null;
                    const fac = wd.factions.find((f) => f.id === c.factionId);
                    const isEnemy = c.factionId !== wd.playerFactionId;
                    return (
                      <option key={cid} value={cid}>
                        {isEnemy ? '⚔ 攻伐 ' : '→ 调防 '}
                        {c.name}（{fac?.shortName} · 守军{c.garrisonTroops}）
                      </option>
                    );
                  })}
                </select>

                <button
                  type="button"
                  disabled={!launchArmy || !effectiveLaunchTargetId || launchArmy.status !== 'garrisoned'}
                  onClick={() =>
                    applyResult(
                      launchMilitaryCampaign(module, {
                        armyId: effectiveLaunchArmyId,
                        targetCityId: effectiveLaunchTargetId,
                        rulerPersonalLead: isRuler && launchRulerLead,
                      })
                    )
                  }
                  className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 disabled:opacity-40 text-white font-semibold whitespace-nowrap transition-colors"
                >
                  誓师出征
                </button>
              </div>

              {launchPreviewRoute && launchSpeedPreview && (
                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-zinc-800/70 text-[11px] text-zinc-400 font-mono tabular-nums">
                  <span>
                    真实路程 {launchPreviewRoute.distanceKm} km · {launchPreviewRoute.terrainLabel} ·{' '}
                    {launchPreviewRoute.hasPostRoad
                      ? `驿道 Lv.${launchPreviewRoute.postRoadLevel} 加速`
                      : '无驿道'}
                    {' · '}
                    <strong className="text-amber-300">
                      日行 {launchSpeedPreview.speedKmPerDay} km（约需 {launchSpeedPreview.estimatedDays} 天抵达城下）
                    </strong>
                  </span>
                  {isRuler && (
                    <label className="inline-flex items-center gap-1.5 text-amber-300 font-sans cursor-pointer">
                      <input
                        type="checkbox"
                        checked={launchRulerLead}
                        onChange={(e) => setLaunchRulerLead(e.target.checked)}
                        className="accent-amber-500"
                      />
                      统治者御驾亲征（士气+10 · 杜绝将领叛变）
                    </label>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Active & Recent Campaigns */}
          <div className="space-y-2.5">
            <h5 className="text-xs font-bold text-zinc-300">战役进度（大地图行军与围城实况）</h5>
            {wd.campaigns.length === 0 ? (
              <p className="text-xs text-zinc-500 p-4 rounded-xl bg-zinc-950/60 border border-zinc-900">
                当前尚无我方出征战役。选定军团与接壤目标城池后即可誓师行军，点击上方「+3日 / +7日」推进真实路程与攻城。
              </p>
            ) : (
              <div className="space-y-2.5">
                {wd.campaigns.slice(0, 8).map((c) => {
                  const army = wd.armies.find((a) => a.id === c.armyId);
                  const fromC = wd.cities.find((x) => x.id === c.fromCityId);
                  const toC = wd.cities.find((x) => x.id === c.targetCityId);
                  const marchPct = Math.round((c.traveledKm / Math.max(1, c.totalDistanceKm)) * 100);
                  return (
                    <div
                      key={c.id}
                      className="p-3.5 rounded-xl bg-zinc-950/80 border border-zinc-800 space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-bold text-white">
                          {c.title}（{army?.name || '军团'}：{fromC?.name} → {toC?.name}）
                        </span>
                        <span className="font-mono tabular-nums text-zinc-400">
                          {c.phase === 'marching'
                            ? `行军中 · ${Math.round(c.traveledKm)}/${c.totalDistanceKm}km (${c.effectiveSpeedKmPerDay}km/日)`
                            : c.phase === 'encircling'
                              ? `合围筑垒 · 破城 ${c.siegeProgress}%`
                              : c.phase === 'assaulting'
                                ? `登城血战 · 破城 ${c.siegeProgress}%`
                                : c.phase === 'victory'
                                  ? '已攻克占领'
                                  : '攻势中止/退回'}
                        </span>
                      </div>
                      <div className="w-full h-1.5 rounded-full bg-zinc-900 overflow-hidden">
                        <div
                          className={`h-full transition-all ${
                            c.phase === 'marching'
                              ? 'bg-amber-500'
                              : c.phase === 'victory'
                                ? 'bg-emerald-500'
                                : 'bg-rose-500'
                          }`}
                          style={{
                            width: `${c.phase === 'marching' ? marchPct : c.siegeProgress}%`,
                          }}
                        />
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-zinc-500">
                        <span>
                          已历 {c.daysElapsed} 日 · {c.usedPostRoad ? '经驿道加速' : '野道行军'}
                        </span>
                        <span>
                          累计战损：我方 {c.attackerCasualties} / 敌方 {c.defenderCasualties}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Battle Logs */}
          <div className="space-y-2 pt-2 border-t border-zinc-800/80">
            <h5 className="text-xs font-bold text-zinc-400">军情战报纪要</h5>
            <div className="max-h-48 overflow-y-auto space-y-1.5 pr-1">
              {wd.battleLogs.slice(0, 14).map((log) => (
                <div
                  key={log.id}
                  className="text-xs text-zinc-300 flex items-baseline gap-2 leading-relaxed"
                >
                  <span className="font-mono tabular-nums text-[11px] text-zinc-500 shrink-0">
                    第{log.day}日
                  </span>
                  <span>{log.text}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ==================== TAB 4: WAR FACILITIES & RESEARCH MILITARY TECH ==================== */}
      {activeTab === 'infra_tech' && (
        <div className="space-y-5">
          {/* City War Facilities */}
          <div className="p-4 rounded-xl bg-zinc-950/80 border border-zinc-800 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Castle className="w-4 h-4 text-amber-400" />
                <h5 className="text-xs font-bold text-zinc-100">
                  城池战争设施修建（养马场 · 长城壁垒 · 军械工坊 · 粮仓 · 烽火台）
                </h5>
              </div>
              {isRuler && (
                <select
                  value={effectiveInfraCityId}
                  onChange={(e) => setInfraCityId(e.target.value)}
                  className="px-3 py-1.5 rounded-lg bg-zinc-900 border border-zinc-800 text-xs text-zinc-100"
                >
                  {playerCities.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}（{c.terrain}）
                    </option>
                  ))}
                </select>
              )}
            </div>

            {!isRuler ? (
              <p className="text-xs text-zinc-500">
                仅政权统治者可拨款在实控城池修建长城、养马场与城际驿道。
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {FACILITY_LIST.map((ft) => {
                  const spec = FACILITY_CATALOG[ft];
                  const city = wd.cities.find((c) => c.id === effectiveInfraCityId);
                  const curLv = city?.facilities.find((f) => f.type === ft)?.level || 0;
                  const nextLv = curLv + 1;
                  const cost = Math.round(spec.cost * (1 + curLv * 0.45));
                  const maxed = curLv >= spec.maxLevel;
                  return (
                    <div
                      key={ft}
                      className="p-3 rounded-lg bg-zinc-900/60 border border-zinc-800 flex flex-col justify-between gap-2.5"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-white">{spec.name}</span>
                          <span className="text-[11px] font-mono tabular-nums text-amber-300">
                            Lv.{curLv}/{spec.maxLevel}
                          </span>
                        </div>
                        <p className="text-[11px] text-zinc-400 leading-snug">
                          {spec.effectSummary}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={maxed || !effectiveInfraCityId}
                        onClick={() =>
                          applyResult(buildCityFacility(module, effectiveInfraCityId, ft))
                        }
                        className="w-full py-1.5 rounded-lg bg-zinc-800 hover:bg-amber-600 disabled:opacity-40 text-xs font-medium text-zinc-100 transition-colors"
                      >
                        {maxed ? '已达满级' : `修建 Lv.${nextLv}（${cost.toLocaleString()} 两）`}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Research Module Military Tech Integration */}
          <div className="p-4 rounded-xl bg-zinc-950/80 border border-zinc-800 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5">
                <h5 className="text-xs font-bold text-emerald-300 flex items-center gap-1.5">
                  <FlaskConical className="w-4 h-4" />
                  军事科技与科研模块联动列装
                </h5>
                <p className="text-[11px] text-zinc-400">
                  {researchModule?.researchData
                    ? `已侦测到科研模块「${researchModule.title}」（已完成 ${(researchModule.researchData.treeNodes || []).filter((t) => t.status === 'completed').length} 项研发成果），可一键转化导入军工装备。`
                    : '尚未侦测到已挂载的科研模块；初始制式军械可直接列装，挂载科研模块后可解锁更多尖端军事科技。'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    applyResult(importMilitaryTechFromResearch(module, researchModule))
                  }
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white whitespace-nowrap transition-colors"
                >
                  从科研模块导入军事科技
                </button>
                {isRuler && playerArmies.length > 0 && (
                  <select
                    value={effectiveEquipArmyId}
                    onChange={(e) => setEquipArmyId(e.target.value)}
                    className="px-2.5 py-1.5 rounded-lg bg-zinc-900 border border-zinc-800 text-xs text-zinc-100"
                  >
                    {playerArmies.map((a) => (
                      <option key={a.id} value={a.id}>
                        列装目标：{a.name}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {wd.militaryTechs.map((tech) => {
                const targetArmy = playerArmies.find((a) => a.id === effectiveEquipArmyId);
                const alreadyEquipped = Boolean(targetArmy?.equippedTechIds.includes(tech.id));
                return (
                  <div
                    key={tech.id}
                    className={`p-3.5 rounded-xl border flex flex-col justify-between gap-2.5 ${
                      tech.unlocked
                        ? 'bg-zinc-900/60 border-zinc-700'
                        : 'bg-zinc-950/60 border-zinc-900 opacity-75'
                    }`}
                  >
                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-white">{tech.name}</span>
                        <span className="text-[11px] text-zinc-400">
                          {tech.category} · {tech.unlocked ? '已解锁' : '待导入'}
                        </span>
                      </div>
                      <p className="text-[11px] text-zinc-400 leading-snug">{tech.description}</p>
                      <p className="text-[11px] font-mono tabular-nums text-emerald-400">
                        野战 +{tech.attackBonusPct}% · 攻城 +{tech.siegeBonusPct}% · 减损 +{tech.casualtyReductionPct}%
                        {tech.marchSpeedBonusPct !== 0
                          ? ` · 行军 ${tech.marchSpeedBonusPct > 0 ? '+' : ''}${tech.marchSpeedBonusPct}%`
                          : ''}
                      </p>
                      {!tech.unlocked && (
                        <p className="text-[11px] text-amber-400/90">{tech.unlockRequirementLabel}</p>
                      )}
                    </div>
                    {isRuler && tech.unlocked && targetArmy && (
                      <button
                        type="button"
                        disabled={alreadyEquipped}
                        onClick={() =>
                          applyResult(equipTechToArmy(module, targetArmy.id, tech.id))
                        }
                        className="w-full py-1.5 rounded-lg bg-zinc-800 hover:bg-emerald-600 disabled:opacity-50 text-xs font-medium text-zinc-100 inline-flex items-center justify-center gap-1.5 transition-colors"
                      >
                        {alreadyEquipped ? (
                          <>
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                            「{targetArmy.name}」已列装
                          </>
                        ) : (
                          `为「${targetArmy.name}」列装（${tech.equipCostPerArmy} 两）`
                        )}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ==================== TAB 5: EXTERNAL WARS (A vs B) ==================== */}
      {activeTab === 'external' && (
        <div className="space-y-4">
          <div className="p-3.5 rounded-xl bg-zinc-950/70 border border-zinc-800 text-xs text-zinc-400 leading-relaxed">
            天下不止己方一隅：大世界各国（如 A 国与 B 国）会随日程自主爆发战争、围城易主并引发流民与粮价波动。
            {isCommoner
              ? ' 你当前身为普通民众，可密切关注外部战报并在主对话中避祸求生或借机投军。'
              : isRuler
                ? ' 你作为 C 国统治者，可静观其变、高价倒卖军粮、接纳流民，或暗中资助一方坐收渔利。'
                : ' 你当前身为将领，可借外部列强互相消耗之机向主君进言择机北伐或南进。'}
          </div>

          <div className="space-y-3">
            {wd.externalWars.map((ext) => {
              const att = wd.factions.find((f) => f.id === ext.attackerFactionId);
              const def = wd.factions.find((f) => f.id === ext.defenderFactionId);
              const city = wd.cities.find((c) => c.id === ext.contestedCityId);
              return (
                <div
                  key={ext.id}
                  className="p-4 rounded-xl bg-zinc-950/80 border border-zinc-800 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h6 className="text-sm font-bold text-white">{ext.title}</h6>
                      <p className="text-[11px] text-zinc-400">
                        争夺重镇：{city?.name || ext.contestedCityId} · 战况：{ext.intensityLabel} ·{' '}
                        {ext.status === 'active'
                          ? '激战中'
                          : ext.status === 'ceasefire'
                            ? '休战停火'
                            : '已分胜负'}
                      </p>
                    </div>
                    <span className="text-xs font-mono tabular-nums text-rose-300">
                      {att?.shortName}优势 {ext.attackerAdvantage}% / {def?.shortName}守势{' '}
                      {100 - ext.attackerAdvantage}%
                    </span>
                  </div>

                  {/* Advantage Bar */}
                  <div className="w-full h-2 rounded-full bg-sky-950 overflow-hidden">
                    <div
                      className="h-full bg-rose-500 transition-all"
                      style={{ width: `${ext.attackerAdvantage}%` }}
                    />
                  </div>

                  <p className="text-xs text-zinc-300 leading-relaxed">{ext.latestBulletin}</p>
                  <p className="text-[11px] text-zinc-500">局势外溢影响：{ext.impactOnWorld}</p>

                  {ext.status === 'active' && (
                    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-zinc-800/80">
                      {isCommoner ? (
                        <button
                          type="button"
                          onClick={() =>
                            applyResult(interveneExternalWar(module, ext.id, 'accept_refugees'))
                          }
                          className="px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs text-zinc-100 whitespace-nowrap"
                        >
                          打探战乱风声 / 避祸投军
                        </button>
                      ) : isRuler ? (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              applyResult(interveneExternalWar(module, ext.id, 'sell_supplies'))
                            }
                            className="px-3 py-1.5 rounded-lg bg-amber-600/90 hover:bg-amber-500 text-xs font-medium text-white whitespace-nowrap"
                          >
                            倒卖军粮 (+3200两)
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              applyResult(interveneExternalWar(module, ext.id, 'accept_refugees'))
                            }
                            className="px-3 py-1.5 rounded-lg bg-emerald-600/90 hover:bg-emerald-500 text-xs font-medium text-white whitespace-nowrap"
                          >
                            接纳流民 (+1.8万人口)
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              applyResult(interveneExternalWar(module, ext.id, 'back_defender'))
                            }
                            className="px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs text-sky-300 whitespace-nowrap"
                          >
                            暗助{def?.shortName}守城 (-2000两)
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              applyResult(interveneExternalWar(module, ext.id, 'back_attacker'))
                            }
                            className="px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs text-rose-300 whitespace-nowrap"
                          >
                            暗助{att?.shortName}猛攻 (-2000两)
                          </button>
                        </>
                      ) : (
                        <span className="text-[11px] text-zinc-500">
                          将领身份暂无外交拨款权限，可借对手被外部战局牵制之机出兵攻城。
                        </span>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
