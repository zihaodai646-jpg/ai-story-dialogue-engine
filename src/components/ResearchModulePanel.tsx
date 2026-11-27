import React, { useMemo, useState } from 'react';
import {
  FlaskConical,
  Users,
  Building2,
  Database,
  Store,
  Lock,
  Unlock,
  CheckCircle2,
  XCircle,
  Sparkles,
  Plus,
  ArrowUpCircle,
  Upload,
  Play,
  Coins,
  FileJson,
  Sliders,
  ShieldCheck,
  TrendingUp,
} from 'lucide-react';
import {
  GameState,
  ResearchTreeBranch,
  ResearchTreeNode,
  ResearcherAttributes,
  WorldAuxiliaryModule,
} from '../types';
import {
  PRESET_EXTERNAL_DATA_PACKETS,
  RESEARCH_BRANCH_LABELS,
  RESEARCH_STAGE_LABELS,
  addResearchStaffMember,
  advanceResearchNodeStep,
  assignStaffToResearchNode,
  buyResearchConsumable,
  computeActiveNodeSpeedBreakdown,
  computeResearcherOutput,
  computeTeamResearchOutput,
  evaluateResearchNodePrerequisites,
  importExternalResearchData,
  parseExternalDataJsonInput,
  setResearchModuleStage,
  settleDistributionRevenue,
  startResearchNodeTask,
  syncResearchModuleSummary,
  toggleResearchIntel,
  trainResearcherAttribute,
  unlockDistributionChannel,
  upgradeResearchFacility,
} from '../lib/researchModule';

export interface ResearchModulePanelProps {
  module: WorldAuxiliaryModule;
  gameState?: GameState;
  isSandbox?: boolean;
  onChangeModule: (
    nextMod: WorldAuxiliaryModule,
    extraFlags?: Record<string, boolean>,
    protagonistMoneyDelta?: number
  ) => void;
  onTriggerAction?: (promptInstruction: string, label: string) => void;
}

type ResearchSubTab = 'tree' | 'staff' | 'facilities' | 'intel' | 'distribution';

const BRANCH_ORDER: ResearchTreeBranch[] = ['foundation', 'beauty', 'supplement', 'physical'];

const SAMPLE_EXT_JSON = JSON.stringify(
  [
    {
      title: '外部联合临床代谢组学对照集',
      source: '海外重点实验室合作导入',
      domainTag: '体能与修复',
      summary: '补充线粒体呼吸链调控与瘢痕微循环重建对照样本，全线科研提速。',
      bonusPct: 14,
      unlockKey: 'ext_metabolic_custom',
    },
  ],
  null,
  2
);

export const ResearchModulePanel: React.FC<ResearchModulePanelProps> = ({
  module: mod,
  gameState,
  isSandbox = false,
  onChangeModule,
  onTriggerAction,
}) => {
  const rd = mod.researchData;
  const [subTab, setSubTab] = useState<ResearchSubTab>('tree');
  const [selectedNodeId, setSelectedNodeId] = useState<string>('drug_beauty_1');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Sandbox mock protagonist overrides (for testing key items & protagonist Intelligence in template preview)
  const [sandboxHasCatalystItem, setSandboxHasCatalystItem] = useState<boolean>(false);
  const [sandboxProtIntel, setSandboxProtIntel] = useState<number>(65);
  const [sandboxProtCharm, setSandboxProtCharm] = useState<number>(62);

  // Add researcher inline form
  const [showAddStaff, setShowAddStaff] = useState(false);
  const [newStaffSource, setNewStaffSource] = useState<'lab' | 'main' | 'secondary' | 'group'>('lab');
  const [newStaffName, setNewStaffName] = useState('');
  const [newStaffTitle, setNewStaffTitle] = useState('一线研究员');
  const [newStaffSpecialty, setNewStaffSpecialty] = useState('');
  const [newStaffIntel, setNewStaffIntel] = useState(68);
  const [newStaffLead, setNewStaffLead] = useState(58);
  const [newStaffMindset, setNewStaffMindset] = useState(66);

  // External data import tabs
  const [extImportMode, setExtImportMode] = useState<'preset' | 'form' | 'json'>('preset');
  const [extTitle, setExtTitle] = useState('');
  const [extSource, setExtSource] = useState('外部合作渠道');
  const [extDomain, setExtDomain] = useState('药物临床');
  const [extBonusPct, setExtBonusPct] = useState(12);
  const [extUnlockKey, setExtUnlockKey] = useState('');
  const [extSummary, setExtSummary] = useState('');
  const [extJsonText, setExtJsonText] = useState('');

  // Effective GameState used for prerequisite checks (live GameState or synthetic sandbox state)
  const effectiveGameState = useMemo<GameState | undefined>(() => {
    if (!isSandbox && gameState) return gameState;
    return {
      Protagonist: {
        Name: '主角（沙盘测试）',
        Gender: 'Male',
        Intelligence: sandboxProtIntel,
        Charm: sandboxProtCharm,
        PowerSystem: { Name: '体魄', Value: 40, Realm: '常人' },
      },
      Player_Stats: {
        Intelligence: sandboxProtIntel,
        Charm: sandboxProtCharm,
        Strength: 40,
      },
      Inventory: sandboxHasCatalystItem ? ['细胞活性催化样本'] : [],
      Day: 1,
    } as unknown as GameState;
  }, [isSandbox, gameState, sandboxHasCatalystItem, sandboxProtIntel, sandboxProtCharm]);

  // Recruitable roster candidates in live game mode
  const recruitableCandidates = useMemo(() => {
    if (!gameState) return [];
    const existing = new Set((rd?.staff || []).map((s) => s.name));
    const list: Array<{ name: string; sourceType: 'main' | 'secondary' | 'group'; detail: string; intel: number }> = [];
    for (const c of gameState.Characters || []) {
      if (!c?.Name || c.Status === 'Dead' || existing.has(c.Name)) continue;
      list.push({
        name: c.Name,
        sourceType: 'main',
        detail: `核心人物 · ${c.Identity || c.Relationship || ''}`,
        intel: Math.max(55, Math.min(92, Number(c.Intelligence) || 70)),
      });
    }
    for (const s of gameState.SecondaryCharacters || []) {
      if (!s?.Name || s.Status === 'Dead' || existing.has(s.Name)) continue;
      if (list.some((x) => x.name === s.Name)) continue;
      list.push({
        name: s.Name,
        sourceType: 'secondary',
        detail: `次要人物 · ${s.Identity || ''}`,
        intel: 66,
      });
    }
    for (const g of gameState.Protagonist_Groups || []) {
      if (!g?.active) continue;
      for (const m of g.members || []) {
        if (!m?.name || existing.has(m.name) || list.some((x) => x.name === m.name)) continue;
        list.push({
          name: m.name,
          sourceType: 'group',
          detail: `团体「${g.name}」· ${m.role}`,
          intel: 68,
        });
      }
    }
    return list;
  }, [gameState, rd?.staff]);

  if (!rd) {
    return (
      <div className="p-6 rounded-xl border border-zinc-800 bg-zinc-950 text-xs text-zinc-400">
        当前模块缺少科研结构化数据。
      </div>
    );
  }

  const curStage = mod.status === 'locked' ? 0 : mod.currentStage;
  const selectedNode: ResearchTreeNode =
    rd.treeNodes.find((n) => n.id === selectedNodeId) || rd.treeNodes[0];

  const selectedEval = evaluateResearchNodePrerequisites(selectedNode, mod, effectiveGameState);
  const selectedSpeed = computeActiveNodeSpeedBreakdown(selectedNode, mod);
  const selectedTeam = computeTeamResearchOutput(rd.staff, selectedNode.assignedStaffIds);

  const completedNodesCount = rd.treeNodes.filter((n) => n.status === 'completed').length;
  const inProgressCount = rd.treeNodes.filter((n) => n.status === 'in_progress').length;
  const unlockedIntelCount = (mod.intelEntries || []).filter((i) => i.unlocked).length;
  const avgTeamScore =
    rd.staff.length > 0
      ? Math.round((rd.staff.reduce((s, m) => s + computeResearcherOutput(m.attributes), 0) / rd.staff.length) * 10) / 10
      : 0;

  const protagonistMoney = Number(gameState?.Money ?? gameState?.Protagonist?.Money ?? 0);

  const notify = (type: 'ok' | 'err', text: string) => {
    setFeedback({ type, text });
  };

  const handleInjectFunding = (amount: number) => {
    if (isSandbox) {
      const next = structuredClone(mod);
      next.researchData!.funding += amount;
      next.lastChangeNote = `沙盘测试注资 +¥${amount.toLocaleString()}`;
      onChangeModule(syncResearchModuleSummary(next));
      notify('ok', `已向科研账户注入沙盘测试经费 ¥${amount.toLocaleString()}`);
      return;
    }
    if (curStage < 3) {
      notify('err', '需解锁至阶段 3（核心研发统筹）后方可自主划拨研发经费');
      return;
    }
    if (protagonistMoney < amount) {
      notify('err', `主角当前持有资金不足 ¥${amount.toLocaleString()}`);
      return;
    }
    const next = structuredClone(mod);
    next.researchData!.funding += amount;
    next.lastChangeNote = `从主角个人资金划拨科研经费 ¥${amount.toLocaleString()}`;
    onChangeModule(syncResearchModuleSummary(next), undefined, -amount);
    notify('ok', `已划拨 ¥${amount.toLocaleString()} 至研发专项经费`);
  };

  const handleSandboxFastForwardPhysicalPrereqs = () => {
    const next = structuredClone(mod);
    next.currentStage = 3;
    next.status = 'active';
    const doneIds = new Set([
      'tech_extraction',
      'tech_bio_absorption',
      'tech_cell_repair',
      'drug_beauty_1',
      'drug_beauty_2',
      'drug_beauty_3',
      'drug_supp_1',
      'drug_supp_2',
      'drug_supp_3',
    ]);
    for (const node of next.researchData!.treeNodes) {
      if (doneIds.has(node.id)) {
        node.status = 'completed';
        node.progress = 100;
      } else if (node.id === 'drug_phys_1') {
        node.status = 'available';
        node.assignedStaffIds = next.researchData!.staff.map((s) => s.id);
      }
    }
    const pilot = next.researchData!.facilities.find((f) => f.id === 'fac_clinical_pilot');
    if (pilot && pilot.level < 1) pilot.level = 1;
    const cellLab = next.researchData!.facilities.find((f) => f.id === 'fac_cell_lab');
    if (cellLab && cellLab.level < 2) cellLab.level = 2;
    if (next.intelEntries) {
      next.intelEntries = next.intelEntries.map((i) => ({ ...i, unlocked: true }));
    }
    next.researchData!.funding = Math.max(next.researchData!.funding, 120000);
    setSandboxHasCatalystItem(true);
    setSandboxProtIntel(68);
    setSelectedNodeId('drug_phys_1');
    onChangeModule(syncResearchModuleSummary(next));
    notify('ok', '沙盘已一键满足「体能1」全部前置条件（美容3+保健3+底层3+代谢情报+中试车间+催化样本），可直接体验立项攻关！');
  };

  const renderTreeTab = () => (
    <div className="space-y-4">
      {curStage === 0 && (
        <div className="p-3.5 rounded-lg bg-zinc-900/90 border border-amber-500/30 text-xs text-amber-200/90 flex items-center justify-between gap-3">
          <span>当前模块处于「阶段0 · 未解锁」状态，仅展示科研蓝图轮廓；需在剧情中触发前置事件后逐步解锁权限。</span>
        </div>
      )}
      {curStage === 1 && (
        <div className="p-3.5 rounded-lg bg-zinc-900/90 border border-emerald-500/30 text-xs text-emerald-200/90">
          当前权限为「阶段1 · 情报初探」：可检视科研树与立项门槛，但尚未接管实验室实权，推进至阶段2后即可指派人员并立项研发。
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        {/* Left: 4-Branch Tech Tree Lanes */}
        <div className="xl:col-span-7 space-y-3.5">
          {BRANCH_ORDER.map((branch) => {
            const branchNodes = rd.treeNodes
              .filter((n) => n.branch === branch)
              .sort((a, b) => a.tier - b.tier);
            return (
              <div
                key={branch}
                className="p-3.5 rounded-xl bg-zinc-950/75 border border-zinc-800/90 space-y-2.5"
              >
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                    {RESEARCH_BRANCH_LABELS[branch]}
                  </span>
                  <span className="text-[11px] font-mono tabular-nums text-zinc-500">
                    已完成 {branchNodes.filter((n) => n.status === 'completed').length}/{branchNodes.length}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  {branchNodes.map((node) => {
                    const isSelected = node.id === selectedNode.id;
                    const ev = evaluateResearchNodePrerequisites(node, mod, effectiveGameState);
                    const statusLabel =
                      node.status === 'completed'
                        ? '已攻克'
                        : node.status === 'in_progress'
                          ? `研发中 ${node.progress}%`
                          : ev.met
                            ? '可立项'
                            : '条件未齐';
                    const statusColor =
                      node.status === 'completed'
                        ? 'text-emerald-400'
                        : node.status === 'in_progress'
                          ? 'text-amber-400'
                          : ev.met
                            ? 'text-sky-400'
                            : 'text-zinc-500';
                    return (
                      <button
                        key={node.id}
                        type="button"
                        onClick={() => setSelectedNodeId(node.id)}
                        className={`p-2.5 rounded-lg border text-left transition-all space-y-1.5 ${
                          isSelected
                            ? 'bg-zinc-900 border-emerald-500/70 ring-1 ring-emerald-500/30'
                            : node.status === 'completed'
                              ? 'bg-emerald-950/20 border-emerald-900/50 hover:border-emerald-700/70'
                              : 'bg-zinc-950 border-zinc-800/80 hover:border-zinc-700'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="text-[10px] font-mono font-bold text-zinc-400">
                            {node.code}
                          </span>
                          <span className={`text-[10px] font-semibold font-mono tabular-nums ${statusColor}`}>
                            {statusLabel}
                          </span>
                        </div>
                        <p className="text-xs font-semibold text-zinc-100 leading-snug line-clamp-2">
                          {node.title}
                        </p>
                        <div className="h-1 w-full rounded-full bg-zinc-800 overflow-hidden">
                          <div
                            className={`h-full transition-all ${
                              node.status === 'completed'
                                ? 'bg-emerald-500'
                                : node.status === 'in_progress'
                                  ? 'bg-amber-400'
                                  : 'bg-zinc-700'
                            }`}
                            style={{ width: `${node.status === 'completed' ? 100 : node.progress}%` }}
                          />
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>

        {/* Right: Selected Node Inspector & Prerequisite Checklist */}
        <div className="xl:col-span-5 p-4 rounded-xl bg-zinc-900/60 border border-zinc-800 space-y-4 h-fit">
          <div className="space-y-1.5 border-b border-zinc-800/80 pb-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-mono font-bold text-emerald-400">
                {selectedNode.code} · {RESEARCH_BRANCH_LABELS[selectedNode.branch]}
              </span>
              {selectedNode.marketValuePerTurn ? (
                <span className="text-[11px] font-mono tabular-nums text-amber-400">
                  单期市场基准 ¥{selectedNode.marketValuePerTurn.toLocaleString()}
                </span>
              ) : (
                <span className="text-[11px] text-zinc-500">底层核心工艺</span>
              )}
            </div>
            <h4 className="text-base font-bold text-white">{selectedNode.title}</h4>
            <p className="text-xs text-zinc-300 leading-relaxed">{selectedNode.summary}</p>
            <p className="text-[11px] text-zinc-400 leading-relaxed">
              作用定位：{selectedNode.effectDescription}
            </p>
          </div>

          {/* Assign Frontline Staff */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                指派一线开发人员
              </span>
              <span className="text-[11px] font-mono tabular-nums text-emerald-400">
                团队综合研发力 {selectedTeam.totalOutput}
                {selectedTeam.leadershipSynergyPct > 0 ? `（协同+${selectedTeam.leadershipSynergyPct}%）` : ''}
              </span>
            </div>
            <div className="space-y-1.5">
              {rd.staff.map((member) => {
                const assigned = (selectedNode.assignedStaffIds || []).includes(member.id);
                const out = computeResearcherOutput(member.attributes);
                return (
                  <button
                    key={member.id}
                    type="button"
                    disabled={curStage < 2 || selectedNode.status === 'completed'}
                    onClick={() => {
                      const next = assignStaffToResearchNode(mod, selectedNode.id, member.id);
                      onChangeModule(next);
                    }}
                    className={`w-full px-3 py-2 rounded-lg border text-left flex items-center justify-between gap-2 transition-colors disabled:opacity-50 ${
                      assigned
                        ? 'bg-emerald-950/35 border-emerald-500/60 text-zinc-100'
                        : 'bg-zinc-950/70 border-zinc-800 text-zinc-400 hover:border-zinc-700'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold text-zinc-100">{member.name}</span>
                        <span className="text-[10px] text-zinc-500">{member.title}</span>
                      </div>
                      <p className="text-[10px] font-mono tabular-nums text-zinc-400">
                        智 {member.attributes.intelligence} · 领 {member.attributes.leadership} · 思{' '}
                        {member.attributes.researchMindset} · 研发力 {out}
                      </p>
                    </div>
                    <span
                      className={`text-[11px] font-semibold shrink-0 ${
                        assigned ? 'text-emerald-400' : 'text-zinc-500'
                      }`}
                    >
                      {assigned ? '已编入' : '指派'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Prerequisite Checklist */}
          <div className="space-y-2 border-t border-zinc-800/80 pt-3">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                立项开启条件核验 ({selectedEval.checks.filter((c) => c.passed).length}/{selectedEval.checks.length})
              </span>
              <span
                className={`text-[11px] font-semibold ${
                  selectedEval.met ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {selectedEval.met ? '全部满足' : '存在未满足项'}
              </span>
            </div>
            <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
              {selectedEval.checks.map((chk) => (
                <div
                  key={chk.key}
                  className="px-2.5 py-1.5 rounded-md bg-zinc-950/80 border border-zinc-800/80 flex items-start justify-between gap-2 text-[11px]"
                >
                  <div className="flex items-start gap-1.5 min-w-0">
                    {chk.passed ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                    ) : (
                      <XCircle className="w-3.5 h-3.5 text-rose-400 shrink-0 mt-0.5" />
                    )}
                    <span className={chk.passed ? 'text-zinc-200' : 'text-zinc-400'}>{chk.label}</span>
                  </div>
                  <span
                    className={`text-[10px] font-mono tabular-nums shrink-0 text-right ${
                      chk.passed ? 'text-emerald-400/90' : 'text-rose-400/90'
                    }`}
                  >
                    {chk.detail}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Live Speed & Bonus Multiplier Breakdown */}
          <div className="p-3 rounded-lg bg-zinc-950/80 border border-zinc-800/80 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-zinc-400 font-medium">预计单次攻关推进速率</span>
              <span className="font-mono font-bold tabular-nums text-emerald-400">
                +{selectedSpeed.progressPerStep}% / 次（总倍率 ×{selectedSpeed.multiplier}）
              </span>
            </div>
            {selectedSpeed.items.length > 0 ? (
              <div className="space-y-1 border-t border-zinc-800/70 pt-1.5">
                {selectedSpeed.items.map((it, idx) => (
                  <div key={idx} className="flex items-center justify-between text-[10px] text-zinc-400">
                    <span className="truncate pr-2">{it.label}</span>
                    <span className="font-mono tabular-nums text-emerald-400 shrink-0">+{it.bonusPct}%</span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-[10px] text-zinc-500">指派研究员、升级设施或导入外部数据后将实时叠加研发提速。</p>
            )}
          </div>

          {/* Progress & Action Buttons */}
          <div className="space-y-2.5 pt-1">
            {selectedNode.status === 'in_progress' && (
              <div className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-zinc-400">当前研发进度</span>
                  <span className="font-mono font-bold tabular-nums text-amber-400">
                    {selectedNode.progress}%
                  </span>
                </div>
                <div className="h-2 w-full rounded-full bg-zinc-800 overflow-hidden">
                  <div
                    className="h-full bg-amber-400 transition-all duration-300"
                    style={{ width: `${selectedNode.progress}%` }}
                  />
                </div>
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              {selectedNode.status === 'completed' ? (
                <div className="w-full py-2.5 px-3 rounded-lg bg-emerald-950/40 border border-emerald-500/40 text-xs font-semibold text-emerald-300 text-center">
                  该课题已攻克完成（已解锁下游研发前置与市场化资格）
                </div>
              ) : selectedNode.status === 'in_progress' ? (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      const res = advanceResearchNodeStep(mod, selectedNode.id);
                      onChangeModule(res.module, res.unlockedFlags);
                      notify('ok', res.message);
                    }}
                    className="flex-1 py-2.5 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white whitespace-nowrap transition-colors"
                  >
                    推进实验攻关 (+{selectedSpeed.progressPerStep}%)
                  </button>
                  {onTriggerAction && (
                    <button
                      type="button"
                      onClick={() =>
                        onTriggerAction(
                          `我亲自前往实验室督导「${selectedNode.code} · ${selectedNode.title}」的研发攻关（当前进度 ${selectedNode.progress}%），与一线团队讨论技术难点并推动实质突破。`,
                          `【科研攻关】${selectedNode.title}`
                        )
                      }
                      className="py-2.5 px-3 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs font-semibold text-zinc-100 whitespace-nowrap inline-flex items-center gap-1.5"
                    >
                      <Play className="w-3.5 h-3.5 text-emerald-400" />
                      剧情攻关
                    </button>
                  )}
                </>
              ) : (
                <button
                  type="button"
                  disabled={!selectedEval.met}
                  onClick={() => {
                    const res = startResearchNodeTask(mod, selectedNode.id, effectiveGameState);
                    if (res.ok) {
                      onChangeModule(res.module);
                      notify('ok', res.message);
                    } else {
                      notify('err', res.message);
                    }
                  }}
                  className="w-full py-2.5 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:bg-zinc-800 disabled:text-zinc-500 text-xs font-bold text-white whitespace-nowrap transition-colors"
                >
                  {selectedEval.met ? `正式立项开启「${selectedNode.code}」` : '尚有前置条件未满足，无法立项'}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );

  const renderStaffTab = () => (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h4 className="text-sm font-bold text-zinc-100">一线研究人员与三维属性培养</h4>
          <p className="text-xs text-zinc-400 mt-0.5">
            每人具备「智力」「领导力」「研究思维」三维属性，直接决定团队综合研发力、协同倍率及高阶药物立项门槛。攻克课题时参研人员亦会自动获得成长。
          </p>
        </div>
        <button
          type="button"
          disabled={curStage < 2}
          onClick={() => setShowAddStaff((v) => !v)}
          className="px-3.5 py-2 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 disabled:bg-zinc-800 disabled:text-zinc-500 text-white whitespace-nowrap inline-flex items-center gap-1.5"
        >
          <Plus className="w-3.5 h-3.5" />
          编入研究员
        </button>
      </div>

      {showAddStaff && (
        <div className="p-4 rounded-xl bg-zinc-900/70 border border-emerald-500/30 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-emerald-400">吸纳一线研究人员</span>
            <button
              type="button"
              onClick={() => setShowAddStaff(false)}
              className="text-xs text-zinc-500 hover:text-zinc-200"
            >
              收起
            </button>
          </div>
          {recruitableCandidates.length > 0 && (
            <div className="space-y-1">
              <label className="text-[11px] text-zinc-400">从当前世界人物 / 团体成员中快捷调入</label>
              <select
                value=""
                onChange={(e) => {
                  const chosen = recruitableCandidates.find((c) => c.name === e.target.value);
                  if (chosen) {
                    setNewStaffName(chosen.name);
                    setNewStaffSource(chosen.sourceType);
                    setNewStaffIntel(chosen.intel);
                    setNewStaffLead(Math.max(45, chosen.intel - 8));
                    setNewStaffMindset(Math.max(50, chosen.intel - 4));
                  }
                }}
                className="w-full px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-xs text-zinc-100"
              >
                <option value="">-- 选择已有角色快速填充，或下方手动录入 --</option>
                {recruitableCandidates.map((c) => (
                  <option key={c.name} value={c.name}>
                    {c.name}（{c.detail}）
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
            <input
              type="text"
              value={newStaffName}
              onChange={(e) => setNewStaffName(e.target.value)}
              placeholder="研究员姓名"
              className="px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-xs text-zinc-100"
            />
            <input
              type="text"
              value={newStaffTitle}
              onChange={(e) => setNewStaffTitle(e.target.value)}
              placeholder="岗位头衔（如：分子药理主研）"
              className="px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-xs text-zinc-100"
            />
            <input
              type="text"
              value={newStaffSpecialty}
              onChange={(e) => setNewStaffSpecialty(e.target.value)}
              placeholder="擅长方向（选填）"
              className="px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-xs text-zinc-100"
            />
          </div>
          <div className="grid grid-cols-3 gap-3">
            {[
              { label: '初始智力', val: newStaffIntel, set: setNewStaffIntel },
              { label: '初始领导力', val: newStaffLead, set: setNewStaffLead },
              { label: '初始研究思维', val: newStaffMindset, set: setNewStaffMindset },
            ].map((item) => (
              <div key={item.label} className="space-y-1">
                <div className="flex justify-between text-[11px]">
                  <span className="text-zinc-400">{item.label}</span>
                  <span className="font-mono tabular-nums text-zinc-200">{item.val}</span>
                </div>
                <input
                  type="range"
                  min={35}
                  max={92}
                  value={item.val}
                  onChange={(e) => item.set(Number(e.target.value))}
                  className="w-full accent-emerald-500"
                />
              </div>
            ))}
          </div>
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => {
                const res = addResearchStaffMember(mod, {
                  name: newStaffName,
                  title: newStaffTitle,
                  sourceType: newStaffSource,
                  intelligence: newStaffIntel,
                  leadership: newStaffLead,
                  researchMindset: newStaffMindset,
                  specialty: newStaffSpecialty,
                });
                if (res.ok) {
                  onChangeModule(res.module);
                  setNewStaffName('');
                  setNewStaffSpecialty('');
                  setShowAddStaff(false);
                  notify('ok', res.message);
                } else {
                  notify('err', res.message);
                }
              }}
              className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white whitespace-nowrap"
            >
              确认编入科研团队
            </button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
        {rd.staff.map((member) => {
          const output = computeResearcherOutput(member.attributes);
          const attrRows: Array<{ key: keyof ResearcherAttributes; label: string; color: string }> = [
            { key: 'intelligence', label: '智力', color: 'bg-sky-500' },
            { key: 'leadership', label: '领导力', color: 'bg-amber-500' },
            { key: 'researchMindset', label: '研究思维', color: 'bg-emerald-500' },
          ];
          return (
            <div
              key={member.id}
              className="p-4 rounded-xl bg-zinc-950/80 border border-zinc-800/90 space-y-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <h5 className="text-sm font-bold text-white">{member.name}</h5>
                    <span className="text-[11px] text-zinc-400">{member.title}</span>
                  </div>
                  {member.specialty && (
                    <p className="text-[11px] text-zinc-500 mt-0.5">专长：{member.specialty}</p>
                  )}
                </div>
                <div className="text-right shrink-0">
                  <p className="text-[10px] text-zinc-500">综合研发力</p>
                  <p className="text-base font-mono font-bold tabular-nums text-emerald-400">{output}</p>
                </div>
              </div>

              <div className="space-y-2">
                {attrRows.map((row) => {
                  const val = member.attributes[row.key];
                  return (
                    <div key={row.key} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-zinc-300">{row.label}</span>
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-semibold tabular-nums text-zinc-100">{val}/100</span>
                          <button
                            type="button"
                            disabled={curStage < 3 || val >= 100 || rd.funding < 4000}
                            onClick={() => {
                              const res = trainResearcherAttribute(mod, member.id, row.key, 3, 4000);
                              if (res.ok) {
                                onChangeModule(res.module);
                                notify('ok', res.message);
                              } else {
                                notify('err', res.message);
                              }
                            }}
                            className="px-2 py-0.5 rounded bg-zinc-800 hover:bg-zinc-700 disabled:opacity-40 text-[10px] font-semibold text-emerald-300 whitespace-nowrap"
                            title="阶段3解锁：消耗 ¥4,000 经费开展专项培养，+3"
                          >
                            培养 +3 (¥4k)
                          </button>
                        </div>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-zinc-800 overflow-hidden">
                        <div
                          className={`h-full transition-all ${row.color}`}
                          style={{ width: `${val}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
              {curStage < 3 && (
                <p className="text-[10px] text-zinc-500 pt-1">
                  提示：需推进至「阶段 3 · 核心研发统筹」后方可动用经费进行专项属性培养。
                </p>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );

  const renderFacilitiesTab = () => (
    <div className="space-y-5">
      {/* Funding Bar */}
      <div className="p-4 rounded-xl bg-zinc-900/70 border border-zinc-800 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Coins className="w-4 h-4 text-amber-400" />
            <span className="text-xs font-bold text-zinc-200">研发专项经费池</span>
          </div>
          <p className="text-xl font-mono font-bold tabular-nums text-white">
            ¥{rd.funding.toLocaleString()}
          </p>
          <p className="text-[11px] text-zinc-400">
            经费保障加成：当前 +{Math.min(45, Math.floor(rd.funding / 10000) * (rd.fundingBonusPctPer10k || 6))}%（每储备 ¥10,000 提供 +{rd.fundingBonusPctPer10k || 6}%，上限 +45%）
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {isSandbox ? (
            <button
              type="button"
              onClick={() => handleInjectFunding(50000)}
              className="px-3.5 py-2 rounded-lg bg-amber-600 hover:bg-amber-500 text-xs font-semibold text-white whitespace-nowrap"
            >
              沙盘注资 +¥50,000
            </button>
          ) : (
            <>
              <span className="text-[11px] font-mono tabular-nums text-zinc-400 mr-1">
                主角资金：¥{protagonistMoney.toLocaleString()}
              </span>
              <button
                type="button"
                disabled={curStage < 3 || protagonistMoney < 10000}
                onClick={() => handleInjectFunding(10000)}
                className="px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 disabled:opacity-40 text-xs font-semibold text-amber-300 whitespace-nowrap"
              >
                划拨 ¥10,000
              </button>
              <button
                type="button"
                disabled={curStage < 3 || protagonistMoney < 30000}
                onClick={() => handleInjectFunding(30000)}
                className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 disabled:opacity-40 text-xs font-semibold text-white whitespace-nowrap"
              >
                划拨 ¥30,000
              </button>
            </>
          )}
        </div>
      </div>

      {/* Facilities */}
      <div className="space-y-2.5">
        <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-400">科研基础设施（影响项目立项门槛与全线提速）</h4>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {rd.facilities.map((fac) => {
            const upgradeCost = Math.round(fac.upgradeCostBase * (1 + fac.level * 0.55));
            const stageLocked = fac.unlockedFromStage !== undefined && curStage < fac.unlockedFromStage;
            const maxed = fac.level >= fac.maxLevel;
            return (
              <div
                key={fac.id}
                className="p-3.5 rounded-xl bg-zinc-950/80 border border-zinc-800/90 flex flex-col justify-between gap-3"
              >
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-zinc-100">{fac.name}</span>
                    <span className="text-xs font-mono font-bold tabular-nums text-emerald-400">
                      Lv.{fac.level} / {fac.maxLevel}
                    </span>
                  </div>
                  <p className="text-[11px] text-zinc-400 leading-relaxed">{fac.description}</p>
                </div>
                <div className="flex items-center justify-between gap-2 pt-2 border-t border-zinc-800/70">
                  <span className="text-[11px] font-mono tabular-nums text-zinc-400">
                    当前加成 +{fac.level * fac.bonusPctPerLevel}%（每级 +{fac.bonusPctPerLevel}%）
                  </span>
                  {stageLocked ? (
                    <span className="text-[11px] text-zinc-500 inline-flex items-center gap-1">
                      <Lock className="w-3 h-3" />
                      阶段{fac.unlockedFromStage}开放
                    </span>
                  ) : maxed ? (
                    <span className="text-[11px] font-semibold text-emerald-400">已满级</span>
                  ) : (
                    <button
                      type="button"
                      disabled={rd.funding < upgradeCost}
                      onClick={() => {
                        const res = upgradeResearchFacility(mod, fac.id);
                        if (res.ok) {
                          onChangeModule(res.module);
                          notify('ok', res.message);
                        } else {
                          notify('err', res.message);
                        }
                      }}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:bg-zinc-800 disabled:text-zinc-500 text-[11px] font-semibold text-white whitespace-nowrap inline-flex items-center gap-1"
                    >
                      <ArrowUpCircle className="w-3.5 h-3.5" />
                      升级 (¥{upgradeCost.toLocaleString()})
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Consumables */}
      <div className="space-y-2.5">
        <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-400">科研消耗品库存（立项时按课题消耗）</h4>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {rd.consumables.map((cons) => (
            <div
              key={cons.id}
              className="p-3.5 rounded-xl bg-zinc-950/80 border border-zinc-800/90 flex items-center justify-between gap-3"
            >
              <div className="min-w-0 space-y-0.5">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-zinc-100">{cons.name}</span>
                  <span className="text-xs font-mono font-bold tabular-nums text-sky-400">
                    库存 {cons.quantity}
                  </span>
                </div>
                <p className="text-[11px] text-zinc-500 line-clamp-2">{cons.description}</p>
                <p className="text-[10px] font-mono tabular-nums text-zinc-400">
                  单价 ¥{cons.unitCost.toLocaleString()} / 份
                </p>
              </div>
              <div className="flex flex-col gap-1.5 shrink-0">
                <button
                  type="button"
                  disabled={curStage < 2 || rd.funding < cons.unitCost}
                  onClick={() => {
                    const res = buyResearchConsumable(mod, cons.id, 1);
                    if (res.ok) {
                      onChangeModule(res.module);
                      notify('ok', res.message);
                    } else {
                      notify('err', res.message);
                    }
                  }}
                  className="px-2.5 py-1 rounded bg-zinc-800 hover:bg-zinc-700 disabled:opacity-40 text-[11px] font-semibold text-zinc-100 whitespace-nowrap"
                >
                  采购 +1
                </button>
                <button
                  type="button"
                  disabled={curStage < 2 || rd.funding < cons.unitCost * 5}
                  onClick={() => {
                    const res = buyResearchConsumable(mod, cons.id, 5);
                    if (res.ok) {
                      onChangeModule(res.module);
                      notify('ok', res.message);
                    } else {
                      notify('err', res.message);
                    }
                  }}
                  className="px-2.5 py-1 rounded bg-zinc-800 hover:bg-zinc-700 disabled:opacity-40 text-[11px] font-semibold text-emerald-300 whitespace-nowrap"
                >
                  采购 +5
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );

  const renderIntelTab = () => (
    <div className="space-y-5">
      {/* Key Story Intel */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-400">
            关键科研情报（已掌握 {unlockedIntelCount}/{(mod.intelEntries || []).length}）
          </h4>
          {isSandbox && (
            <span className="text-[11px] text-amber-400">沙盘模式可手动切换情报解锁状态</span>
          )}
        </div>
        <div className="space-y-2">
          {(mod.intelEntries || []).map((intel) => (
            <div
              key={intel.id}
              className={`p-3.5 rounded-xl border flex items-start justify-between gap-3 ${
                intel.unlocked
                  ? 'bg-emerald-950/15 border-emerald-800/50'
                  : 'bg-zinc-950/70 border-zinc-800/80 opacity-75'
              }`}
            >
              <div className="space-y-1 min-w-0">
                <div className="flex items-center gap-2">
                  {intel.unlocked ? (
                    <Unlock className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  ) : (
                    <Lock className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
                  )}
                  <span className="text-xs font-bold text-zinc-100">{intel.title}</span>
                  {intel.bonusNote && (
                    <span className="text-[10px] text-emerald-400 font-medium">{intel.bonusNote}</span>
                  )}
                </div>
                <p className="text-[11px] text-zinc-400 leading-relaxed">{intel.detail}</p>
              </div>
              {isSandbox && (
                <button
                  type="button"
                  onClick={() => onChangeModule(toggleResearchIntel(mod, intel.id))}
                  className="px-2.5 py-1 rounded-md bg-zinc-800 hover:bg-zinc-700 text-[11px] text-zinc-200 whitespace-nowrap shrink-0"
                >
                  {intel.unlocked ? '设为未获' : '模拟解锁'}
                </button>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* External Key Data Importer */}
      <div className="p-4 rounded-xl bg-zinc-900/60 border border-zinc-800 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-sm font-bold text-zinc-100 inline-flex items-center gap-1.5">
              <Upload className="w-4 h-4 text-sky-400" />
              外部关键数据导入中心
            </h4>
            <p className="text-xs text-zinc-400 mt-0.5">
              支持导入预设数据包、结构化表单或外部 JSON 数据；导入后立即提供全线研发提速，并可满足如「体能2」等特定高阶课题的外部数据前置。
            </p>
          </div>
          <div className="flex bg-zinc-950 p-1 rounded-lg border border-zinc-800">
            {[
              { id: 'preset', label: '预设数据包' },
              { id: 'form', label: '手动录入' },
              { id: 'json', label: 'JSON 导入' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setExtImportMode(tab.id as 'preset' | 'form' | 'json')}
                className={`px-2.5 py-1 rounded text-[11px] font-semibold transition-colors whitespace-nowrap ${
                  extImportMode === tab.id ? 'bg-zinc-800 text-white' : 'text-zinc-500 hover:text-zinc-300'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {curStage < 3 && (
          <p className="text-[11px] text-amber-400/90">
            当前为阶段 {curStage}：完整权限体系下需解锁至「阶段 3 · 核心研发统筹」后方可导入外部关键数据。
          </p>
        )}

        {extImportMode === 'preset' && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
            {PRESET_EXTERNAL_DATA_PACKETS.map((pkt) => {
              const already = rd.externalData.some((d) => d.unlockKey === pkt.unlockKey);
              return (
                <div
                  key={pkt.unlockKey}
                  className="p-3 rounded-lg bg-zinc-950/80 border border-zinc-800 flex flex-col justify-between gap-2.5"
                >
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[10px]">
                      <span className="text-sky-400 font-semibold">{pkt.domainTag}</span>
                      <span className="font-mono text-emerald-400">+{pkt.bonusPct}%</span>
                    </div>
                    <p className="text-xs font-bold text-zinc-100 leading-snug">{pkt.title}</p>
                    <p className="text-[11px] text-zinc-500 leading-snug">{pkt.summary}</p>
                    <p className="text-[10px] font-mono text-zinc-600">key: {pkt.unlockKey}</p>
                  </div>
                  <button
                    type="button"
                    disabled={already || curStage < 3}
                    onClick={() => {
                      const res = importExternalResearchData(mod, pkt, gameState?.Day || 1);
                      if (res.ok) {
                        onChangeModule(res.module);
                        notify('ok', res.message);
                      } else {
                        notify('err', res.message);
                      }
                    }}
                    className="w-full py-1.5 rounded-md bg-sky-600 hover:bg-sky-500 disabled:bg-zinc-800 disabled:text-zinc-500 text-[11px] font-semibold text-white whitespace-nowrap"
                  >
                    {already ? '已导入系统' : '一键导入'}
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {extImportMode === 'form' && (
          <div className="space-y-2.5">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
              <input
                type="text"
                value={extTitle}
                onChange={(e) => setExtTitle(e.target.value)}
                placeholder="数据包标题（必填）"
                className="px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-xs text-zinc-100"
              />
              <input
                type="text"
                value={extSource}
                onChange={(e) => setExtSource(e.target.value)}
                placeholder="数据来源"
                className="px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-xs text-zinc-100"
              />
              <input
                type="text"
                value={extDomain}
                onChange={(e) => setExtDomain(e.target.value)}
                placeholder="所属领域（如：美容抗衰）"
                className="px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-xs text-zinc-100"
              />
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
              <input
                type="text"
                value={extUnlockKey}
                onChange={(e) => setExtUnlockKey(e.target.value)}
                placeholder="解锁标识 unlockKey（选填，如 ext_neuro_clinical）"
                className="md:col-span-2 px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-xs text-zinc-100"
              />
              <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-zinc-950 border border-zinc-800">
                <span className="text-[11px] text-zinc-400 shrink-0">提速%</span>
                <input
                  type="number"
                  min={1}
                  max={35}
                  value={extBonusPct}
                  onChange={(e) => setExtBonusPct(Number(e.target.value))}
                  className="w-full bg-transparent text-xs font-mono text-zinc-100 focus:outline-none"
                />
              </div>
            </div>
            <input
              type="text"
              value={extSummary}
              onChange={(e) => setExtSummary(e.target.value)}
              placeholder="核心摘要 / 样本内容说明..."
              className="w-full px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-xs text-zinc-100"
            />
            <div className="flex justify-end">
              <button
                type="button"
                disabled={curStage < 3 || !extTitle.trim()}
                onClick={() => {
                  const res = importExternalResearchData(
                    mod,
                    {
                      title: extTitle,
                      source: extSource,
                      domainTag: extDomain,
                      bonusPct: extBonusPct,
                      unlockKey: extUnlockKey || undefined,
                      summary: extSummary,
                    },
                    gameState?.Day || 1
                  );
                  if (res.ok) {
                    onChangeModule(res.module);
                    setExtTitle('');
                    setExtUnlockKey('');
                    setExtSummary('');
                    notify('ok', res.message);
                  } else {
                    notify('err', res.message);
                  }
                }}
                className="px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:bg-zinc-800 disabled:text-zinc-500 text-xs font-semibold text-white whitespace-nowrap"
              >
                导入外部关键数据
              </button>
            </div>
          </div>
        )}

        {extImportMode === 'json' && (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-zinc-400 inline-flex items-center gap-1.5">
                <FileJson className="w-3.5 h-3.5 text-sky-400" />
                粘贴单条对象或数组 JSON（需含 title 字段）
              </span>
              <button
                type="button"
                onClick={() => setExtJsonText(SAMPLE_EXT_JSON)}
                className="text-sky-400 hover:text-sky-300"
              >
                填入示例 JSON
              </button>
            </div>
            <textarea
              rows={5}
              value={extJsonText}
              onChange={(e) => setExtJsonText(e.target.value)}
              placeholder='[{"title":"...","source":"...","domainTag":"...","bonusPct":15,"unlockKey":"ext_neuro_clinical","summary":"..."}]'
              className="w-full p-3 rounded-lg bg-zinc-950 border border-zinc-800 text-xs font-mono text-zinc-200 focus:outline-none focus:border-sky-500"
            />
            <div className="flex justify-end">
              <button
                type="button"
                disabled={curStage < 3 || !extJsonText.trim()}
                onClick={() => {
                  const parsed = parseExternalDataJsonInput(extJsonText);
                  if (parsed.error) {
                    notify('err', parsed.error);
                    return;
                  }
                  let currentMod = mod;
                  let importedCount = 0;
                  for (const pkt of parsed.packets) {
                    const res = importExternalResearchData(currentMod, pkt, gameState?.Day || 1);
                    if (res.ok) {
                      currentMod = res.module;
                      importedCount += 1;
                    }
                  }
                  if (importedCount > 0) {
                    onChangeModule(currentMod);
                    setExtJsonText('');
                    notify('ok', `成功解析并导入 ${importedCount} 份外部关键数据包`);
                  } else {
                    notify('err', '未导入新数据包（可能 unlockKey 已存在）');
                  }
                }}
                className="px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:bg-zinc-800 disabled:text-zinc-500 text-xs font-semibold text-white whitespace-nowrap"
              >
                解析并批量导入 JSON
              </button>
            </div>
          </div>
        )}

        {/* Imported list */}
        <div className="space-y-2 border-t border-zinc-800/80 pt-3">
          <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
            已导入外部关键数据 ({rd.externalData.length})
          </p>
          {rd.externalData.length === 0 ? (
            <p className="text-xs text-zinc-500">尚未导入外部关键数据。</p>
          ) : (
            <div className="space-y-1.5">
              {rd.externalData.map((d) => (
                <div
                  key={d.id}
                  className="p-2.5 rounded-lg bg-zinc-950/80 border border-zinc-800 flex items-start justify-between gap-2 text-xs"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-semibold text-zinc-100">{d.title}</span>
                      <span className="text-[10px] text-sky-400">{d.domainTag}</span>
                      {d.unlockKey && (
                        <span className="text-[10px] font-mono text-zinc-500">[{d.unlockKey}]</span>
                      )}
                    </div>
                    <p className="text-[11px] text-zinc-400">{d.summary}</p>
                  </div>
                  <span className="text-[11px] font-mono font-bold text-emerald-400 shrink-0">
                    +{d.bonusPct}%
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );

  const renderDistributionTab = () => {
    const completedDrugs = rd.treeNodes.filter(
      (n) => n.status === 'completed' && (n.marketValuePerTurn || 0) > 0
    );
    const unlockedChannels = rd.distributionChannels.filter((c) => c.unlocked);
    const projectedRevenue =
      completedDrugs.length > 0 && unlockedChannels.length > 0
        ? Math.round(
            completedDrugs.reduce((s, d) => s + (d.marketValuePerTurn || 0), 0) *
              Math.max(...unlockedChannels.map((c) => c.revenueMultiplier)) *
              (1 + (unlockedChannels.length - 1) * 0.25)
          )
        : 0;

    return (
      <div className="space-y-5">
        {/* Progressive Authority Roadmap */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-400 inline-flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
              渐进式权限解锁路线（随剧情事件逐步开放全链路权能）
            </h4>
            <span className="text-xs font-mono text-emerald-400">当前：阶段 {curStage} / 4</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-2.5">
            {[...mod.stages]
              .sort((a, b) => a.stageIndex - b.stageIndex)
              .map((st) => {
                const reached = curStage >= st.stageIndex;
                return (
                  <div
                    key={st.stageIndex}
                    className={`p-3 rounded-xl border space-y-1.5 ${
                      reached
                        ? 'bg-emerald-950/20 border-emerald-500/40'
                        : 'bg-zinc-950/70 border-zinc-800/80 opacity-75'
                    }`}
                  >
                    <div className="flex items-center justify-between text-[11px]">
                      <span className={`font-mono font-bold ${reached ? 'text-emerald-400' : 'text-zinc-500'}`}>
                        阶段 {st.stageIndex}
                      </span>
                      {reached ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <Lock className="w-3.5 h-3.5 text-zinc-600" />
                      )}
                    </div>
                    <p className="text-xs font-bold text-zinc-100">{st.title}</p>
                    <p className="text-[11px] text-zinc-400 leading-snug">{st.description}</p>
                    {st.unlockCondition?.description && (
                      <p className="text-[10px] text-zinc-500 pt-1 border-t border-zinc-800/70">
                        触发：{st.unlockCondition.description}
                      </p>
                    )}
                  </div>
                );
              })}
          </div>
        </div>

        {/* Revenue Settlement Summary */}
        <div className="p-4 rounded-xl bg-zinc-900/70 border border-zinc-800 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-emerald-400" />
              <span className="text-xs font-bold text-zinc-100">市场分销商业化结算</span>
            </div>
            <p className="text-xs text-zinc-400">
              可上市成品药 <span className="font-mono font-bold text-zinc-100">{completedDrugs.length}</span> 款 · 已开通渠道{' '}
              <span className="font-mono font-bold text-zinc-100">{unlockedChannels.length}</span> 条 · 累计回笼{' '}
              <span className="font-mono font-bold text-emerald-400">
                ¥{(rd.totalRevenueGenerated || 0).toLocaleString()}
              </span>
            </p>
            <p className="text-[11px] font-mono tabular-nums text-amber-400">
              本期预计分销回款：¥{projectedRevenue.toLocaleString()}
            </p>
          </div>
          <button
            type="button"
            disabled={curStage < 4 || projectedRevenue <= 0}
            onClick={() => {
              const res = settleDistributionRevenue(mod);
              if (res.revenue > 0) {
                onChangeModule(res.module);
                notify('ok', res.message);
              } else {
                notify('err', res.message);
              }
            }}
            className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:bg-zinc-800 disabled:text-zinc-500 text-xs font-bold text-white whitespace-nowrap"
          >
            结算本期分销回款
          </button>
        </div>

        {/* Channels */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {rd.distributionChannels.map((ch) => (
            <div
              key={ch.id}
              className={`p-3.5 rounded-xl border flex flex-col justify-between gap-3 ${
                ch.unlocked
                  ? 'bg-emerald-950/15 border-emerald-700/50'
                  : 'bg-zinc-950/80 border-zinc-800/90'
              }`}
            >
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-zinc-100">{ch.name}</span>
                  <span className="text-[11px] font-mono font-bold text-amber-400">
                    倍率 ×{ch.revenueMultiplier}
                  </span>
                </div>
                <p className="text-[11px] text-zinc-400 leading-relaxed">{ch.description}</p>
              </div>
              <div className="flex items-center justify-between pt-2 border-t border-zinc-800/70">
                <span className="text-[11px] text-zinc-500">覆盖定位：{ch.reachLabel}</span>
                {ch.unlocked ? (
                  <span className="text-[11px] font-semibold text-emerald-400">已开通运营</span>
                ) : (
                  <button
                    type="button"
                    disabled={curStage < 4 || rd.funding < ch.unlockCost}
                    onClick={() => {
                      const res = unlockDistributionChannel(mod, ch.id);
                      if (res.ok) {
                        onChangeModule(res.module);
                        notify('ok', res.message);
                      } else {
                        notify('err', res.message);
                      }
                    }}
                    className="px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 disabled:opacity-40 text-[11px] font-semibold text-zinc-100 whitespace-nowrap"
                  >
                    开拓渠道 (¥{ch.unlockCost.toLocaleString()})
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {/* Top KPI Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
        <div className="p-3 rounded-xl bg-zinc-950/80 border border-zinc-800/90">
          <p className="text-[10px] text-zinc-500 uppercase tracking-wider">权限掌控阶段</p>
          <p className="text-sm font-mono font-bold tabular-nums text-emerald-400 mt-0.5">
            阶段 {curStage} / 4
          </p>
        </div>
        <div className="p-3 rounded-xl bg-zinc-950/80 border border-zinc-800/90">
          <p className="text-[10px] text-zinc-500 uppercase tracking-wider">研发专项经费</p>
          <p className="text-sm font-mono font-bold tabular-nums text-white mt-0.5">
            ¥{rd.funding.toLocaleString()}
          </p>
        </div>
        <div className="p-3 rounded-xl bg-zinc-950/80 border border-zinc-800/90">
          <p className="text-[10px] text-zinc-500 uppercase tracking-wider">研发团队均力</p>
          <p className="text-sm font-mono font-bold tabular-nums text-sky-400 mt-0.5">
            {avgTeamScore} ({rd.staff.length}人)
          </p>
        </div>
        <div className="p-3 rounded-xl bg-zinc-950/80 border border-zinc-800/90">
          <p className="text-[10px] text-zinc-500 uppercase tracking-wider">情报与外部数据</p>
          <p className="text-sm font-mono font-bold tabular-nums text-amber-400 mt-0.5">
            {unlockedIntelCount} 情报 / {rd.externalData.length} 数据
          </p>
        </div>
        <div className="p-3 rounded-xl bg-zinc-950/80 border border-zinc-800/90 col-span-2 sm:col-span-1">
          <p className="text-[10px] text-zinc-500 uppercase tracking-wider">科研树进度</p>
          <p className="text-sm font-mono font-bold tabular-nums text-zinc-100 mt-0.5">
            {completedNodesCount}/{rd.treeNodes.length}
            {inProgressCount > 0 ? ` (${inProgressCount}在研)` : ''}
          </p>
        </div>
      </div>

      {/* Sandbox Preview Controls (Template Screen Only) */}
      {isSandbox && (
        <div className="p-3.5 rounded-xl bg-zinc-900/80 border border-emerald-500/30 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-emerald-400 inline-flex items-center gap-1.5">
              <Sliders className="w-3.5 h-3.5" />
              沙盘模拟调试栏（用于自由测试渐进权限解锁与跨分支前置联动）
            </span>
            <button
              type="button"
              onClick={handleSandboxFastForwardPhysicalPrereqs}
              className="px-3 py-1 rounded-md bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 text-[11px] font-semibold text-emerald-300 whitespace-nowrap inline-flex items-center gap-1"
            >
              <Sparkles className="w-3 h-3" />
              一键模拟达标「体能1」全部前置
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] text-zinc-400">切换权限阶段：</span>
              {([0, 1, 2, 3, 4] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => onChangeModule(setResearchModuleStage(mod, st))}
                  className={`px-2 py-1 rounded text-[11px] font-mono font-bold transition-colors ${
                    curStage === st
                      ? 'bg-emerald-600 text-white'
                      : 'bg-zinc-950 border border-zinc-800 text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  S{st}
                </button>
              ))}
            </div>
            <label className="inline-flex items-center gap-1.5 text-[11px] text-zinc-300 cursor-pointer">
              <input
                type="checkbox"
                checked={sandboxHasCatalystItem}
                onChange={(e) => setSandboxHasCatalystItem(e.target.checked)}
                className="accent-emerald-500"
              />
              模拟持有关键物品「细胞活性催化样本」
            </label>
            <div className="flex items-center gap-1.5 text-[11px] text-zinc-400">
              <span>主角智力</span>
              <input
                type="number"
                min={30}
                max={100}
                value={sandboxProtIntel}
                onChange={(e) => setSandboxProtIntel(Number(e.target.value) || 0)}
                className="w-14 px-1.5 py-0.5 rounded bg-zinc-950 border border-zinc-800 text-xs font-mono text-zinc-100"
              />
              <span>魅力</span>
              <input
                type="number"
                min={30}
                max={100}
                value={sandboxProtCharm}
                onChange={(e) => setSandboxProtCharm(Number(e.target.value) || 0)}
                className="w-14 px-1.5 py-0.5 rounded bg-zinc-950 border border-zinc-800 text-xs font-mono text-zinc-100"
              />
            </div>
          </div>
          <p className="text-[11px] text-zinc-500">{RESEARCH_STAGE_LABELS[curStage]}</p>
        </div>
      )}

      {/* Sub-tab Navigation */}
      <div className="flex items-center gap-1 border-b border-zinc-800 overflow-x-auto pb-0.5">
        {(
          [
            { id: 'tree', label: '科研树与立项', icon: FlaskConical },
            { id: 'staff', label: '一线研发团队', icon: Users },
            { id: 'facilities', label: '设施、经费与耗材', icon: Building2 },
            { id: 'intel', label: '情报与外部数据导入', icon: Database },
            { id: 'distribution', label: '市场分销与权限', icon: Store },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = subTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setSubTab(tab.id);
                setFeedback(null);
              }}
              className={`px-3.5 py-2 text-xs font-semibold whitespace-nowrap inline-flex items-center gap-1.5 border-b-2 transition-colors ${
                active
                  ? 'border-emerald-400 text-white'
                  : 'border-transparent text-zinc-500 hover:text-zinc-300'
              }`}
            >
              <Icon className={`w-3.5 h-3.5 ${active ? 'text-emerald-400' : 'text-zinc-500'}`} />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Inline Feedback Banner */}
      {feedback && (
        <div
          className={`px-3.5 py-2 rounded-lg text-xs border flex items-center justify-between gap-2 ${
            feedback.type === 'ok'
              ? 'bg-emerald-950/35 border-emerald-500/40 text-emerald-300'
              : 'bg-rose-950/35 border-rose-500/40 text-rose-300'
          }`}
        >
          <span>{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-[11px] opacity-70 hover:opacity-100 shrink-0"
          >
            关闭
          </button>
        </div>
      )}

      {/* Active Sub-tab Content */}
      <div>
        {subTab === 'tree' && renderTreeTab()}
        {subTab === 'staff' && renderStaffTab()}
        {subTab === 'facilities' && renderFacilitiesTab()}
        {subTab === 'intel' && renderIntelTab()}
        {subTab === 'distribution' && renderDistributionTab()}
      </div>
    </div>
  );
};
