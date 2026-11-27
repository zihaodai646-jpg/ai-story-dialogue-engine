import React, { useEffect, useMemo, useState } from 'react';
import {
  Users,
  Plus,
  UserPlus,
  Trash2,
  Shield,
  MapPin,
  Layers,
  Lock,
  Unlock,
  CheckCircle2,
  ChevronRight,
  Sparkles,
  X,
  Edit3,
  Briefcase,
  Play,
  Network,
} from 'lucide-react';
import {
  GameState,
  ModuleActionSideEffects,
  ProtagonistGroup,
  ProtagonistGroupType,
  WorldAuxiliaryModule,
  WorldEventNode,
} from '../types';
import {
  GROUP_TYPE_LABELS,
  MAX_PROTAGONIST_GROUPS,
  MODULE_CATEGORY_LABELS,
  MODULE_STATUS_LABELS,
  ProtagonistGroupMutation,
  WorldModuleUpdate,
  checkModuleUnlockCondition,
  getActiveProtagonistGroups,
} from '../lib/groupsAndModules';
import { ResearchModulePanel } from './ResearchModulePanel';
import { StockMarketModulePanel } from './StockMarketModulePanel';
import { MarketSalesModulePanel } from './MarketSalesModulePanel';
import { WuxiaMeridianModulePanel } from './WuxiaMeridianModulePanel';
import { WarfareModulePanel } from './WarfareModulePanel';

interface GroupsAndModulesModalProps {
  isOpen: boolean;
  initialTab?: 'groups' | 'modules';
  gameState: GameState;
  onClose: () => void;
  onApplyGroupMutation: (mutation: ProtagonistGroupMutation) => void;
  onApplyModuleUpdate: (update: WorldModuleUpdate) => void;
  onReplaceModule?: (
    nextMod: WorldAuxiliaryModule,
    extraFlags?: Record<string, boolean>,
    sideEffects?: ModuleActionSideEffects
  ) => void;
  onTriggerModuleAction?: (actionPrompt: string, actionLabel: string) => void;
}

const ACCENT_BORDER: Record<string, string> = {
  emerald: 'border-emerald-500/40',
  amber: 'border-amber-500/40',
  sky: 'border-sky-500/40',
  rose: 'border-rose-500/40',
  violet: 'border-violet-500/40',
};

const ACCENT_TEXT: Record<string, string> = {
  emerald: 'text-emerald-400',
  amber: 'text-amber-400',
  sky: 'text-sky-400',
  rose: 'text-rose-400',
  violet: 'text-violet-400',
};

const ACCENT_BAR: Record<string, string> = {
  emerald: 'bg-emerald-500',
  amber: 'bg-amber-500',
  sky: 'bg-sky-500',
  rose: 'bg-rose-500',
  violet: 'bg-violet-500',
};

export const GroupsAndModulesModal: React.FC<GroupsAndModulesModalProps> = ({
  isOpen,
  initialTab = 'groups',
  gameState,
  onClose,
  onApplyGroupMutation,
  onApplyModuleUpdate,
  onReplaceModule,
  onTriggerModuleAction,
}) => {
  const [activeTab, setActiveTab] = useState<'groups' | 'modules'>(initialTab);
  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
    }
  }, [isOpen, initialTab]);
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');
  const [newGroupType, setNewGroupType] = useState<ProtagonistGroupType>('faction');
  const [newGroupCharter, setNewGroupCharter] = useState('');
  const [newGroupBase, setNewGroupBase] = useState(gameState.Location || '');
  const [formError, setFormError] = useState('');

  // Recruit / role assignment inline state keyed by groupId
  const [recruitGroupId, setRecruitGroupId] = useState<string | null>(null);
  const [recruitName, setRecruitName] = useState('');
  const [recruitRole, setRecruitRole] = useState('');
  const [recruitNote, setRecruitNote] = useState('');
  const [editingMember, setEditingMember] = useState<{ groupId: string; name: string; role: string } | null>(null);
  const [confirmDisbandId, setConfirmDisbandId] = useState<string | null>(null);

  // Module selection
  const mountedModules = useMemo<WorldAuxiliaryModule[]>(
    () => (Array.isArray(gameState.World_Modules) ? gameState.World_Modules : []),
    [gameState.World_Modules]
  );
  const visibleModules = useMemo(
    () => mountedModules.filter((m) => m.status !== 'locked' || !m.hiddenWhileLocked),
    [mountedModules]
  );
  const [selectedModuleId, setSelectedModuleId] = useState<string>('');

  const activeGroups = useMemo(
    () => getActiveProtagonistGroups(gameState.Protagonist_Groups),
    [gameState.Protagonist_Groups]
  );

  const knownRosterOptions = useMemo(() => {
    const main = (gameState.Characters || [])
      .filter((c) => c && c.Name && c.Status !== 'Dead')
      .map((c) => ({ name: c.Name, kind: '核心人物' as const, detail: c.Identity || c.Relationship || '' }));
    const secondary = (gameState.SecondaryCharacters || [])
      .filter((s) => s && s.Name && s.Status !== 'Dead')
      .map((s) => ({ name: s.Name, kind: '次要人物' as const, detail: s.Identity || s.Relationship || '' }));
    return [...main, ...secondary];
  }, [gameState.Characters, gameState.SecondaryCharacters]);

  const allEventsById = useMemo(() => {
    const map = new Map<string, WorldEventNode>();
    for (const ev of [
      ...(gameState.World_Events || []),
      ...(gameState.Completed_Events || []),
      ...(gameState.Abolished_Events || []),
    ]) {
      if (ev?.id) map.set(ev.id, ev);
    }
    return map;
  }, [gameState.World_Events, gameState.Completed_Events, gameState.Abolished_Events]);

  if (!isOpen) return null;

  const effectiveModule: WorldAuxiliaryModule | undefined =
    visibleModules.find((m) => m.id === selectedModuleId) || visibleModules[0];

  const handleCreateGroup = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = newGroupName.trim();
    if (!cleanName) {
      setFormError('请输入团体名称');
      return;
    }
    if (activeGroups.length >= MAX_PROTAGONIST_GROUPS) {
      setFormError(`最多同时创办 ${MAX_PROTAGONIST_GROUPS} 个活跃团体`);
      return;
    }
    if (activeGroups.some((g) => g.name.trim() === cleanName)) {
      setFormError('已存在同名活跃团体');
      return;
    }
    onApplyGroupMutation({
      action: 'create',
      groupName: cleanName,
      type: newGroupType,
      charter: newGroupCharter.trim() || `由${gameState.Protagonist?.Name || '主角'}发起创办的「${cleanName}」。`,
      baseLocation: newGroupBase.trim() || undefined,
    });
    setNewGroupName('');
    setNewGroupCharter('');
    setFormError('');
    setShowCreateForm(false);
  };

  const handleRecruitSubmit = (e: React.FormEvent, group: ProtagonistGroup) => {
    e.preventDefault();
    const cleanName = recruitName.trim();
    const cleanRole = recruitRole.trim() || '成员';
    if (!cleanName) return;
    onApplyGroupMutation({
      action: 'recruit',
      groupId: group.id,
      groupName: group.name,
      memberName: cleanName,
      role: cleanRole,
      note: recruitNote.trim() || undefined,
    });
    setRecruitName('');
    setRecruitRole('');
    setRecruitNote('');
    setRecruitGroupId(null);
  };

  const renderGroupsTab = () => (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-zinc-800/80">
        <div>
          <h4 className="text-sm font-bold text-zinc-100">
            主角自建团体与核心阵营
          </h4>
          <p className="text-xs text-zinc-400 mt-1">
            可创办社团、商盟、门派或核心利益集团（上限 {MAX_PROTAGONIST_GROUPS} 个）。吸纳非核心人物并委任职务后，将自动收录或同步至「次要人物」档案。
          </p>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <span className="text-xs font-mono tabular-nums text-zinc-400">
            活跃名额 <span className="text-zinc-100 font-bold">{activeGroups.length}</span> / {MAX_PROTAGONIST_GROUPS}
          </span>
          <button
            type="button"
            disabled={activeGroups.length >= MAX_PROTAGONIST_GROUPS}
            onClick={() => {
              setFormError('');
              setNewGroupBase(gameState.Location || '');
              setShowCreateForm((v) => !v);
            }}
            className="px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap inline-flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-500 disabled:bg-zinc-800 disabled:text-zinc-500 text-white transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            创办团体
          </button>
        </div>
      </div>

      {showCreateForm && (
        <form
          onSubmit={handleCreateGroup}
          className="p-4 rounded-xl bg-zinc-900/70 border border-emerald-500/30 space-y-3.5"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-emerald-400">新建团体档案</span>
            <button
              type="button"
              onClick={() => setShowCreateForm(false)}
              className="text-xs text-zinc-500 hover:text-zinc-200"
            >
              取消
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="space-y-1">
              <label className="text-[11px] text-zinc-400">团体名称</label>
              <input
                type="text"
                value={newGroupName}
                onChange={(e) => setNewGroupName(e.target.value)}
                placeholder="例如：无量同盟 / 听雨研学社"
                maxLength={20}
                className="w-full px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-xs text-zinc-100 focus:outline-none focus:border-emerald-500"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] text-zinc-400">团体性质</label>
              <select
                value={newGroupType}
                onChange={(e) => setNewGroupType(e.target.value as ProtagonistGroupType)}
                className="w-full px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-xs text-zinc-100 focus:outline-none focus:border-emerald-500"
              >
                {(Object.keys(GROUP_TYPE_LABELS) as ProtagonistGroupType[]).map((k) => (
                  <option key={k} value={k}>
                    {GROUP_TYPE_LABELS[k]}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-[11px] text-zinc-400">据点 / 活动场所（选填）</label>
              <input
                type="text"
                value={newGroupBase}
                onChange={(e) => setNewGroupBase(e.target.value)}
                placeholder="例如：大理城西别院 / 活动室"
                maxLength={28}
                className="w-full px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-xs text-zinc-100 focus:outline-none focus:border-emerald-500"
              />
            </div>
          </div>
          <div className="space-y-1">
            <label className="text-[11px] text-zinc-400">团体宗旨 / 核心定位</label>
            <input
              type="text"
              value={newGroupCharter}
              onChange={(e) => setNewGroupCharter(e.target.value)}
              placeholder="描述团体的目标、利益纽带或日常活动定位..."
              maxLength={120}
              className="w-full px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-xs text-zinc-100 focus:outline-none focus:border-emerald-500"
            />
          </div>
          {formError && <p className="text-xs text-rose-400">{formError}</p>}
          <div className="flex justify-end gap-2">
            <button
              type="submit"
              className="px-4 py-2 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white whitespace-nowrap"
            >
              确认创办
            </button>
          </div>
        </form>
      )}

      {activeGroups.length === 0 ? (
        <div className="p-8 rounded-xl border border-dashed border-zinc-800 text-center space-y-2">
          <Users className="w-7 h-7 text-zinc-600 mx-auto" />
          <p className="text-sm font-semibold text-zinc-300">尚未创办任何个人团体</p>
          <p className="text-xs text-zinc-500 max-w-md mx-auto leading-relaxed">
            你可以直接在此点击「创办团体」，或在主界面剧情对话中发起创立社团、商会、帮派或核心阵营（至多 3 个），并随时吸纳核心或次要人物担任要职。
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {activeGroups.map((group) => {
            const isRecruitingHere = recruitGroupId === group.id;
            const isConfirmingDisband = confirmDisbandId === group.id;
            return (
              <div
                key={group.id}
                className="p-4 rounded-xl bg-zinc-900/50 border border-zinc-800/90 space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <h5 className="text-sm font-bold text-white">{group.name}</h5>
                      <span className="text-[11px] font-medium text-emerald-400">
                        {group.typeLabel || GROUP_TYPE_LABELS[group.type]}
                      </span>
                      <span className="text-[11px] font-mono tabular-nums text-zinc-500">
                        第{group.foundedDay}天创立
                      </span>
                    </div>
                    <p className="text-xs text-zinc-400 leading-relaxed">{group.charter}</p>
                    <div className="flex flex-wrap items-center gap-4 text-[11px] text-zinc-500 pt-0.5">
                      {group.baseLocation && (
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="w-3 h-3 text-zinc-500" />
                          据点：{group.baseLocation}
                        </span>
                      )}
                      <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                        <Shield className="w-3 h-3 text-zinc-500" />
                        声望：{group.reputation ?? 15}
                      </span>
                      <span className="font-mono tabular-nums">成员：{group.members.length} 人</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setRecruitGroupId(isRecruitingHere ? null : group.id);
                        setRecruitName('');
                        setRecruitRole('');
                        setRecruitNote('');
                      }}
                      className="px-3 py-1.5 rounded-lg text-xs font-medium bg-zinc-800 hover:bg-zinc-700 text-zinc-100 inline-flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <UserPlus className="w-3.5 h-3.5 text-emerald-400" />
                      吸纳 / 任免
                    </button>
                    {isConfirmingDisband ? (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            onApplyGroupMutation({ action: 'disband', groupId: group.id });
                            setConfirmDisbandId(null);
                          }}
                          className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-rose-600 hover:bg-rose-500 text-white whitespace-nowrap"
                        >
                          确认解散
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDisbandId(null)}
                          className="px-2 py-1.5 rounded-lg text-xs text-zinc-400 hover:text-zinc-200 whitespace-nowrap"
                        >
                          取消
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDisbandId(group.id)}
                        className="p-1.5 rounded-lg text-zinc-500 hover:text-rose-400 hover:bg-zinc-800/80 transition-colors"
                        title="解散团体"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {isRecruitingHere && (
                  <form
                    onSubmit={(e) => handleRecruitSubmit(e, group)}
                    className="p-3.5 rounded-lg bg-zinc-950/90 border border-zinc-800 space-y-3"
                  >
                    <p className="text-[11px] text-zinc-400">
                      选择已有角色或直接输入新人物姓名并指定职务（非核心角色将自动收录/更新至次要人物档案）：
                    </p>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                      <div>
                        <input
                          type="text"
                          list={`roster-options-${group.id}`}
                          value={recruitName}
                          onChange={(e) => setRecruitName(e.target.value)}
                          placeholder="输入或选择人物姓名"
                          className="w-full px-3 py-1.5 rounded-md bg-zinc-900 border border-zinc-800 text-xs text-zinc-100 focus:outline-none focus:border-emerald-500"
                        />
                        <datalist id={`roster-options-${group.id}`}>
                          {knownRosterOptions.map((opt) => (
                            <option key={`${opt.kind}-${opt.name}`} value={opt.name}>
                              {opt.name}（{opt.kind}{opt.detail ? ` · ${opt.detail}` : ''}）
                            </option>
                          ))}
                        </datalist>
                      </div>
                      <input
                        type="text"
                        value={recruitRole}
                        onChange={(e) => setRecruitRole(e.target.value)}
                        placeholder="委任职务（如：副社长 / 外务管事）"
                        className="w-full px-3 py-1.5 rounded-md bg-zinc-900 border border-zinc-800 text-xs text-zinc-100 focus:outline-none focus:border-emerald-500"
                      />
                      <input
                        type="text"
                        value={recruitNote}
                        onChange={(e) => setRecruitNote(e.target.value)}
                        placeholder="职责备注（选填）"
                        className="w-full px-3 py-1.5 rounded-md bg-zinc-900 border border-zinc-800 text-xs text-zinc-100 focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setRecruitGroupId(null)}
                        className="px-3 py-1.5 rounded-md text-xs text-zinc-400 hover:text-zinc-200"
                      >
                        取消
                      </button>
                      <button
                        type="submit"
                        disabled={!recruitName.trim()}
                        className="px-3.5 py-1.5 rounded-md text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 disabled:bg-zinc-800 disabled:text-zinc-500 text-white whitespace-nowrap"
                      >
                        确认加入并同步档案
                      </button>
                    </div>
                  </form>
                )}

                {group.members.length > 0 ? (
                  <div className="divide-y divide-zinc-800/70 border-t border-zinc-800/70">
                    {group.members.map((m) => {
                      const isEditing =
                        editingMember?.groupId === group.id && editingMember?.name === m.name;
                      return (
                        <div
                          key={`${group.id}-${m.name}`}
                          className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span className="font-semibold text-zinc-100">{m.name}</span>
                            <span className="text-[11px] text-zinc-500">
                              {m.isMainCharacter ? '核心角色' : '次要人物'}
                            </span>
                            {isEditing ? (
                              <div className="flex items-center gap-1.5">
                                <input
                                  type="text"
                                  value={editingMember.role}
                                  onChange={(e) =>
                                    setEditingMember({ ...editingMember, role: e.target.value })
                                  }
                                  className="px-2 py-0.5 rounded bg-zinc-950 border border-emerald-500/60 text-xs text-white w-32 focus:outline-none"
                                />
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (editingMember.role.trim()) {
                                      onApplyGroupMutation({
                                        action: 'assign_role',
                                        groupId: group.id,
                                        memberName: m.name,
                                        role: editingMember.role.trim(),
                                      });
                                    }
                                    setEditingMember(null);
                                  }}
                                  className="text-[11px] font-semibold text-emerald-400 hover:text-emerald-300"
                                >
                                  保存
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingMember(null)}
                                  className="text-[11px] text-zinc-500 hover:text-zinc-300"
                                >
                                  取消
                                </button>
                              </div>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-amber-300/90 font-medium">
                                <Briefcase className="w-3 h-3 text-amber-400/70" />
                                {m.role}
                              </span>
                            )}
                            {m.note && (
                              <span className="text-[11px] text-zinc-500 truncate max-w-[200px]">
                                · {m.note}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-3 shrink-0">
                            {m.joinedDay && (
                              <span className="text-[11px] font-mono tabular-nums text-zinc-600">
                                D{m.joinedDay}加入
                              </span>
                            )}
                            {!isEditing && (
                              <button
                                type="button"
                                onClick={() =>
                                  setEditingMember({ groupId: group.id, name: m.name, role: m.role })
                                }
                                className="text-zinc-500 hover:text-zinc-200 transition-colors"
                                title="调整职务"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                onApplyGroupMutation({
                                  action: 'remove_member',
                                  groupId: group.id,
                                  memberName: m.name,
                                })
                              }
                              className="text-zinc-600 hover:text-rose-400 transition-colors"
                              title="移出团体"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-xs text-zinc-500 border-t border-zinc-800/70 pt-3">
                    暂无登记成员。点击上方「吸纳 / 任免」或在主对话中委任他人职务即可纳入名册。
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );

  const renderModulesTab = () => {
    if (visibleModules.length === 0) {
      return (
        <div className="p-8 rounded-xl border border-dashed border-zinc-800 text-center space-y-3">
          <Layers className="w-8 h-8 text-zinc-600 mx-auto" />
          <div className="space-y-1">
            <h4 className="text-sm font-bold text-zinc-200">当前剧本未挂载专属辅助模块</h4>
            <p className="text-xs text-zinc-500 max-w-lg mx-auto leading-relaxed">
              专属模块框架已就绪，支持按剧本定制科研研发、武学经脉、国策战争、股市行情或势力系统，并严格遵循「阶段逐步解锁 → 资源/人员/情报加成联动 → 关联事件集群收敛 → 终局路线前置」机制。当特定剧本挂载模块并在剧情中满足条件后，将自动在此展开完整交互控制台。
            </p>
          </div>
          {mountedModules.length > 0 && (
            <p className="text-[11px] text-amber-400/90">
              当前世界存在 {mountedModules.length} 个未显露的隐藏模块，将在满足前置剧情条件后逐步浮现。
            </p>
          )}
        </div>
      );
    }

    const mod = effectiveModule!;
    const accentKey = mod.accentColor || 'emerald';
    const accentText = ACCENT_TEXT[accentKey] || ACCENT_TEXT.emerald;
    const accentBorder = ACCENT_BORDER[accentKey] || ACCENT_BORDER.emerald;
    const accentBar = ACCENT_BAR[accentKey] || ACCENT_BAR.emerald;

    const nextStageObj = [...(mod.stages || [])]
      .sort((a, b) => a.stageIndex - b.stageIndex)
      .find((s) => s.stageIndex > mod.currentStage);
    const nextStageCheck =
      mod.status === 'locked'
        ? checkModuleUnlockCondition(mod.unlockCondition, gameState)
        : nextStageObj
          ? checkModuleUnlockCondition(nextStageObj.unlockCondition, gameState)
          : null;

    const visibleMetrics = (mod.metrics || []).filter(
      (m) => mod.status !== 'locked' && (!m.visibleFromStage || mod.currentStage >= m.visibleFromStage)
    );
    const visibleSlots = (mod.personnelSlots || []).filter(
      (s) => mod.status !== 'locked' && (!s.unlockedFromStage || mod.currentStage >= s.unlockedFromStage)
    );
    const visibleTracks = (mod.tracks || []).filter(
      (t) => mod.status !== 'locked' && (!t.unlockedFromStage || mod.currentStage >= t.unlockedFromStage)
    );
    const visibleIntel = (mod.intelEntries || []).filter(
      (i) => mod.status !== 'locked' && (i.unlocked || !i.unlockedFromStage || mod.currentStage >= i.unlockedFromStage)
    );
    const visibleActions = (mod.actions || []).filter(
      (a) => mod.status !== 'locked' && (!a.unlockedFromStage || mod.currentStage >= a.unlockedFromStage)
    );
    const linkedEvents = (mod.linkedEventIds || [])
      .map((id) => allEventsById.get(id))
      .filter((e): e is WorldEventNode => Boolean(e));

    const assignablePeople = Array.from(
      new Set([
        ...activeGroups.flatMap((g) => g.members.map((m) => m.name)),
        ...knownRosterOptions.map((r) => r.name),
      ])
    );

    const hasSpecializedWorkbench = Boolean(
      onReplaceModule &&
        (mod.researchData || mod.stockData || mod.salesData || mod.meridianData || mod.warfareData)
    );

    const handleTriggerAndClose = onTriggerModuleAction
      ? (promptInstruction: string, label: string) => {
          onTriggerModuleAction(promptInstruction, label);
          onClose();
        }
      : undefined;

    return (
      <div className="grid grid-cols-1 md:grid-cols-12 gap-5">
        {/* Module Rail */}
        <div className={`${hasSpecializedWorkbench ? 'md:col-span-3' : 'md:col-span-4'} space-y-2`}>
          <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-500 px-1">
            已挂载模块 ({visibleModules.length})
          </p>
          {visibleModules.map((item) => {
            const selected = item.id === mod.id;
            const itemAccent = ACCENT_TEXT[item.accentColor || 'emerald'] || 'text-emerald-400';
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSelectedModuleId(item.id)}
                className={`w-full text-left p-3.5 rounded-xl border transition-colors space-y-1.5 ${
                  selected
                    ? 'bg-zinc-900 border-zinc-700'
                    : 'bg-zinc-950/60 border-zinc-900 hover:border-zinc-800'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-zinc-100 truncate">{item.title}</span>
                  {item.status === 'locked' ? (
                    <Lock className="w-3.5 h-3.5 text-zinc-600 shrink-0" />
                  ) : (
                    <Unlock className={`w-3.5 h-3.5 shrink-0 ${itemAccent}`} />
                  )}
                </div>
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-zinc-500">{MODULE_CATEGORY_LABELS[item.category]}</span>
                  <span className={item.status === 'locked' ? 'text-zinc-500' : itemAccent}>
                    {MODULE_STATUS_LABELS[item.status]}
                    {item.status !== 'locked' && item.stages.length > 0
                      ? ` · ${item.currentStage}/${item.stages.length}`
                      : ''}
                  </span>
                </div>
              </button>
            );
          })}
        </div>

        {/* Module Workbench */}
        <div className={`${hasSpecializedWorkbench ? 'md:col-span-9' : 'md:col-span-8'} p-5 rounded-xl bg-zinc-900/40 border ${accentBorder} space-y-5`}>
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-base font-bold text-white">{mod.title}</h4>
                {mod.subtitle && <p className="text-xs text-zinc-400">{mod.subtitle}</p>}
              </div>
              <span className={`text-xs font-semibold ${mod.status === 'locked' ? 'text-zinc-500' : accentText}`}>
                {MODULE_STATUS_LABELS[mod.status]}
              </span>
            </div>
            <p className="text-xs text-zinc-400 leading-relaxed">{mod.summary}</p>
          </div>

          {mod.researchData && onReplaceModule ? (
            <ResearchModulePanel
              module={mod}
              gameState={gameState}
              isSandbox={false}
              onChangeModule={(nextMod, extraFlags, moneyDelta) =>
                onReplaceModule(nextMod, extraFlags, moneyDelta !== undefined ? { moneyDelta } : undefined)
              }
              onTriggerAction={handleTriggerAndClose}
            />
          ) : mod.stockData && onReplaceModule ? (
            <StockMarketModulePanel
              module={mod}
              gameState={gameState}
              isSandbox={false}
              onChangeModule={onReplaceModule}
              onTriggerAction={handleTriggerAndClose}
            />
          ) : mod.salesData && onReplaceModule ? (
            <MarketSalesModulePanel
              module={mod}
              gameState={gameState}
              isSandbox={false}
              onChangeModule={onReplaceModule}
              onTriggerAction={handleTriggerAndClose}
            />
          ) : mod.meridianData && onReplaceModule ? (
            <WuxiaMeridianModulePanel
              module={mod}
              gameState={gameState}
              isSandbox={false}
              onChangeModule={onReplaceModule}
              onTriggerAction={handleTriggerAndClose}
            />
          ) : mod.warfareData && onReplaceModule ? (
            <WarfareModulePanel
              module={mod}
              gameState={gameState}
              researchModule={visibleModules.find((m) => Boolean(m.researchData)) || null}
              isSandbox={false}
              onChangeModule={onReplaceModule}
              onTriggerAction={handleTriggerAndClose}
            />
          ) : (
          <>
          {/* Stage Stepper */}
          {mod.stages.length > 0 && (
            <div className="space-y-2.5 pt-3 border-t border-zinc-800/80">
              <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">
                掌控阶段与解锁路线
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {[...mod.stages]
                  .sort((a, b) => a.stageIndex - b.stageIndex)
                  .map((st) => {
                    const reached = mod.status !== 'locked' && mod.currentStage >= st.stageIndex;
                    return (
                      <div
                        key={st.stageIndex}
                        className={`p-3 rounded-lg border space-y-1 ${
                          reached
                            ? 'bg-zinc-900/90 border-zinc-700'
                            : 'bg-zinc-950/50 border-zinc-900 opacity-70'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1 text-[11px]">
                          <span className={`font-mono font-bold ${reached ? accentText : 'text-zinc-500'}`}>
                            阶段 {st.stageIndex}
                          </span>
                          {reached ? (
                            <CheckCircle2 className={`w-3.5 h-3.5 ${accentText}`} />
                          ) : (
                            <Lock className="w-3 h-3 text-zinc-600" />
                          )}
                        </div>
                        <p className="text-xs font-semibold text-zinc-200">{st.title}</p>
                        <p className="text-[11px] text-zinc-500 leading-snug">{st.description}</p>
                      </div>
                    );
                  })}
              </div>
              {nextStageCheck && !nextStageCheck.met && (
                <div className="p-3 rounded-lg bg-zinc-950/80 border border-zinc-800 text-xs text-zinc-400 space-y-1">
                  <p className="font-semibold text-zinc-300">
                    {mod.status === 'locked'
                      ? '开启模块前置条件'
                      : `下一阶段「${nextStageObj?.title}」解锁条件`}
                  </p>
                  <ul className="space-y-0.5 text-[11px] text-zinc-500">
                    {nextStageCheck.missingReasons.map((r, i) => (
                      <li key={i}>• {r}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          {/* Core Metrics */}
          {visibleMetrics.length > 0 && (
            <div className="space-y-2.5 pt-3 border-t border-zinc-800/80">
              <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">
                核心资源与要素指标
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                {visibleMetrics.map((metric) => (
                  <div
                    key={metric.id}
                    className="p-3 rounded-lg bg-zinc-950/70 border border-zinc-800/90 space-y-1"
                  >
                    <p className="text-[11px] text-zinc-400">{metric.label}</p>
                    <p className="text-base font-mono font-bold tabular-nums text-white">
                      {metric.value}
                      {metric.unit || ''}
                      {metric.maxValue !== undefined && (
                        <span className="text-[11px] font-normal text-zinc-500">
                          {' '}
                          / {metric.maxValue}
                        </span>
                      )}
                    </p>
                    {metric.bonusContribution ? (
                      <p className={`text-[10px] ${accentText}`}>
                        加成 +{Math.round(metric.bonusContribution * 100)}%
                      </p>
                    ) : null}
                    {metric.note && <p className="text-[10px] text-zinc-500 line-clamp-1">{metric.note}</p>}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Personnel Assignment */}
          {visibleSlots.length > 0 && (
            <div className="space-y-2.5 pt-3 border-t border-zinc-800/80">
              <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">
                人员配置与编制指派
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {visibleSlots.map((slot) => (
                  <div
                    key={slot.id}
                    className="p-3 rounded-lg bg-zinc-950/70 border border-zinc-800/90 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-zinc-200">{slot.roleTitle}</p>
                      <p className="text-[10px] text-zinc-500">{slot.bonusLabel || '在岗提供效率加成'}</p>
                    </div>
                    <select
                      value={slot.assignedName || ''}
                      onChange={(e) =>
                        onApplyModuleUpdate({
                          moduleId: mod.id,
                          assignPersonnel: [{ slotId: slot.id, assignedName: e.target.value || undefined }],
                          changeNote: e.target.value
                            ? `指派 ${e.target.value} 担任「${slot.roleTitle}」`
                            : `撤销「${slot.roleTitle}」在岗人选`,
                        })
                      }
                      className="px-2.5 py-1.5 rounded-md bg-zinc-900 border border-zinc-800 text-xs text-zinc-100 focus:outline-none focus:border-emerald-500 max-w-[140px]"
                    >
                      <option value="">待指派</option>
                      {assignablePeople.map((name) => (
                        <option key={name} value={name}>
                          {name}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Progress Tracks with Bonus Breakdown */}
          {visibleTracks.length > 0 && (
            <div className="space-y-2.5 pt-3 border-t border-zinc-800/80">
              <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">
                核心项目进度与加成
              </p>
              <div className="space-y-2.5">
                {visibleTracks.map((tr) => (
                  <div
                    key={tr.id}
                    className="p-3 rounded-lg bg-zinc-950/70 border border-zinc-800/90 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-zinc-100">{tr.title}</span>
                      <div className="flex items-center gap-2.5 text-[11px] font-mono tabular-nums">
                        {tr.bonusMultiplier && tr.bonusMultiplier > 1 && (
                          <span className={accentText}>倍率 ×{tr.bonusMultiplier}</span>
                        )}
                        <span className="text-zinc-200 font-bold">{tr.progress}%</span>
                      </div>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-zinc-800 overflow-hidden">
                      <div
                        className={`h-full transition-all duration-300 ${accentBar}`}
                        style={{ width: `${Math.min(100, Math.max(0, tr.progress))}%` }}
                      />
                    </div>
                    {tr.summary && <p className="text-[11px] text-zinc-400">{tr.summary}</p>}
                    {tr.bonusBreakdown && tr.bonusBreakdown.length > 0 && (
                      <p className="text-[10px] text-zinc-500">
                        生效加成：{tr.bonusBreakdown.join(' · ')}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Intel Entries */}
          {visibleIntel.length > 0 && (
            <div className="space-y-2 pt-3 border-t border-zinc-800/80">
              <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">
                已掌握关键情报
              </p>
              <div className="space-y-1.5">
                {visibleIntel.map((intel) => (
                  <div
                    key={intel.id}
                    className="p-2.5 rounded-lg bg-zinc-950/70 border border-zinc-800/80 text-xs space-y-0.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-zinc-200">{intel.title}</span>
                      {intel.bonusNote && <span className={`text-[10px] ${accentText}`}>{intel.bonusNote}</span>}
                    </div>
                    <p className="text-[11px] text-zinc-400 leading-snug">{intel.detail}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Linked Event Cluster */}
          {linkedEvents.length > 0 && (
            <div className="space-y-2 pt-3 border-t border-zinc-800/80">
              <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-500 inline-flex items-center gap-1.5">
                <Network className="w-3.5 h-3.5 text-zinc-500" />
                模块关联事件集群 ({linkedEvents.length})
              </p>
              <div className="space-y-1.5">
                {linkedEvents.map((ev) => (
                  <div
                    key={ev.id}
                    className="px-3 py-2 rounded-lg bg-zinc-950/60 border border-zinc-900 flex items-center justify-between gap-2 text-xs"
                  >
                    <span className="text-zinc-200 truncate">{ev.title}</span>
                    <span className="text-[11px] text-zinc-500 shrink-0">{ev.status}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Interactive Module Actions -> Dispatch into Main Dialogue */}
          {visibleActions.length > 0 && onTriggerModuleAction && (
            <div className="space-y-2 pt-3 border-t border-zinc-800/80">
              <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">
                可执行模块指令（联动主剧情）
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {visibleActions.map((act) => (
                  <button
                    key={act.id}
                    type="button"
                    onClick={() => {
                      onTriggerModuleAction(act.promptInstruction, `【${mod.title}】${act.label}`);
                      onClose();
                    }}
                    className="p-3 rounded-lg bg-zinc-950 hover:bg-zinc-900 border border-zinc-800 hover:border-zinc-700 text-left transition-colors space-y-1 group"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-zinc-100 inline-flex items-center gap-1.5">
                        <Play className={`w-3 h-3 ${accentText}`} />
                        {act.label}
                      </span>
                      <ChevronRight className="w-3.5 h-3.5 text-zinc-600 group-hover:text-zinc-300" />
                    </div>
                    <p className="text-[11px] text-zinc-500 leading-snug">{act.description}</p>
                    {(act.costMoney || act.costStamina) && (
                      <p className="text-[10px] font-mono text-amber-400/90">
                        {[
                          act.costMoney ? `经费 -${act.costMoney}` : '',
                          act.costStamina ? `精力 -${act.costStamina}` : '',
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                    )}
                  </button>
                ))}
              </div>
            </div>
          )}
          </>
          )}
        </div>
      </div>
    );
  };

  const isWideWorkbench =
    activeTab === 'modules' &&
    Boolean(
      effectiveModule?.researchData ||
        effectiveModule?.stockData ||
        effectiveModule?.salesData ||
        effectiveModule?.meridianData
    );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 md:p-8 bg-black/85 backdrop-blur-md"
      onClick={onClose}
    >
      <div
        className={`w-full ${isWideWorkbench ? 'max-w-6xl' : 'max-w-4xl'} max-h-[90vh] bg-zinc-950 border border-zinc-800 rounded-2xl flex flex-col overflow-hidden shadow-2xl transition-all`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-zinc-900 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Sparkles className="w-4 h-4 text-emerald-400 shrink-0" />
            <div>
              <h3 className="text-sm font-bold tracking-wide text-white">
                个人团体与专属模块中心
              </h3>
              <p className="text-[11px] text-zinc-500">
                统一管理主角创办团体（上限 {MAX_PROTAGONIST_GROUPS} 个）及剧本专属阶段式辅助系统
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-zinc-500 hover:text-white hover:bg-zinc-900 transition-colors"
            aria-label="关闭"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="px-6 border-b border-zinc-900 flex items-center gap-6">
          <button
            type="button"
            onClick={() => setActiveTab('groups')}
            className={`py-3 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap inline-flex items-center gap-2 ${
              activeTab === 'groups'
                ? 'border-emerald-400 text-white'
                : 'border-transparent text-zinc-500 hover:text-zinc-300'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            个人团体 ({activeGroups.length}/{MAX_PROTAGONIST_GROUPS})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('modules')}
            className={`py-3 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap inline-flex items-center gap-2 ${
              activeTab === 'modules'
                ? 'border-emerald-400 text-white'
                : 'border-transparent text-zinc-500 hover:text-zinc-300'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            专属辅助模块 ({visibleModules.length})
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 custom-scrollbar">
          {activeTab === 'groups' ? renderGroupsTab() : renderModulesTab()}
        </div>
      </div>
    </div>
  );
};
