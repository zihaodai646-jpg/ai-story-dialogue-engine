import React, { useMemo, useState } from 'react';
import {
  Activity,
  Flame,
  Swords,
  Clock,
  Sliders,
  GitMerge,
  Shield,
  Play,
  Pill,
  Lock,
} from 'lucide-react';
import {
  GameState,
  MeridianChannel,
  ModuleActionSideEffects,
  WorldAuxiliaryModule,
} from '../types';
import {
  MERIDIAN_STAGE_LABELS,
  applyInnerArtMeridianRewrite,
  computeExternalArtLearningRate,
  computeInnerArtHarmony,
  computeTotalMartialPowerBonus,
  consumeMartialElixir,
  cultivateMeditation,
  fuseInnerArtsIntoNewVein,
  practiceExternalMartialArt,
  setMeridianModuleStage,
  syncMeridianModuleSummary,
  toggleInnerArtActive,
} from '../lib/wuxiaMeridianModule';

export interface WuxiaMeridianModulePanelProps {
  module: WorldAuxiliaryModule;
  gameState?: GameState;
  isSandbox?: boolean;
  onChangeModule: (
    nextMod: WorldAuxiliaryModule,
    extraFlags?: Record<string, boolean>,
    sideEffects?: ModuleActionSideEffects
  ) => void;
  onTriggerAction?: (promptInstruction: string, label: string) => void;
}

type MeridianSubTab = 'meridians' | 'inner' | 'external' | 'elixirs';

export const WuxiaMeridianModulePanel: React.FC<WuxiaMeridianModulePanelProps> = ({
  module: mod,
  gameState,
  isSandbox = false,
  onChangeModule,
  onTriggerAction,
}) => {
  const md = mod.meridianData;
  const [subTab, setSubTab] = useState<MeridianSubTab>('meridians');
  const [selectedMeridianId, setSelectedMeridianId] = useState<string>('m_lung');
  const [meditateHours, setMeditateHours] = useState<number>(2);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Fusion selection (strictly unlocked inner arts only)
  const [fuseSelectedIds, setFuseSelectedIds] = useState<string[]>([]);
  const [fuseVeinName, setFuseVeinName] = useState('');

  const harmony = useMemo(() => (md ? computeInnerArtHarmony(md) : null), [md]);

  if (!md || !harmony) {
    return (
      <div className="p-6 rounded-xl border border-zinc-800 bg-zinc-950 text-xs text-zinc-400">
        当前模块缺少武侠经脉数据。
      </div>
    );
  }

  const curStage = mod.status === 'locked' ? 0 : mod.currentStage;
  const selectedMeridian: MeridianChannel =
    md.meridians.find((m) => m.id === selectedMeridianId) || md.meridians[0];
  const openedCount = md.meridians.filter((m) => m.status === 'opened' || m.status === 'altered').length;
  const totalPowerBonus = computeTotalMartialPowerBonus(md);
  const protagonistSkills = gameState?.Protagonist?.PowerSystem?.Skills || [];

  const unlockedInnerArts = md.innerArts.filter((a) => a.unlocked !== false);
  const lockedInnerArts = md.innerArts.filter((a) => a.unlocked === false);
  const unlockedExternalArts = md.externalArts.filter((a) => a.unlocked !== false);
  const lockedExternalArts = md.externalArts.filter((a) => a.unlocked === false);
  const heldElixirs = md.elixirs.filter((e) => e.quantity > 0);
  const unobtainedElixirs = md.elixirs.filter((e) => e.quantity <= 0);

  const notify = (type: 'ok' | 'err', text: string) => setFeedback({ type, text });

  const renderMeridiansTab = () => {
    const primaryList = md.meridians.filter((m) => m.group === 'primary_12');
    const extraList = md.meridians.filter((m) => m.group === 'extraordinary_8');
    const canMeditate = curStage >= 1 && (!md.strictDialogueUnlock || unlockedInnerArts.length > 0);

    return (
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        {/* Left: Interactive SVG Meridian Schematic */}
        <div className="xl:col-span-5 p-4 rounded-xl bg-zinc-950/85 border border-zinc-800/90 flex flex-col items-center justify-between gap-3">
          <div className="w-full flex items-center justify-between text-xs">
            <span className="font-semibold text-zinc-200">周身经脉脉络示意</span>
            <span className="font-mono text-[11px] text-zinc-400">
              已通 {openedCount}/{md.meridians.length} 条
            </span>
          </div>

          <svg viewBox="0 0 100 100" className="w-full max-w-[270px] h-72 select-none">
            <circle cx="50" cy="11" r="6.5" fill="none" stroke="#3f3f46" strokeWidth="1" />
            <path
              d="M50 18 L50 64 M50 24 L20 38 M50 24 L80 38 M50 64 L37 94 M50 64 L63 94"
              stroke="#27272a"
              strokeWidth="2.5"
              strokeLinecap="round"
            />
            <line
              x1="50"
              y1="16"
              x2="50"
              y2="65"
              stroke={md.fusedVeins.length > 0 ? '#a78bfa' : '#3f3f46'}
              strokeWidth={md.fusedVeins.length > 0 ? '1.6' : '0.9'}
              strokeDasharray={md.fusedVeins.length > 0 ? undefined : '2 2'}
            />
            {md.meridians.map((ch) => {
              const isSel = ch.id === selectedMeridian.id;
              const fill =
                ch.status === 'altered'
                  ? '#c084fc'
                  : ch.status === 'opened'
                    ? '#10b981'
                    : ch.status === 'opening'
                      ? '#f59e0b'
                      : '#3f3f46';
              return (
                <g
                  key={ch.id}
                  onClick={() => setSelectedMeridianId(ch.id)}
                  className="cursor-pointer"
                >
                  {isSel && (
                    <circle
                      cx={ch.x}
                      cy={ch.y}
                      r={4.8}
                      fill="none"
                      stroke="#ffffff"
                      strokeWidth="0.9"
                    />
                  )}
                  <circle cx={ch.x} cy={ch.y} r={ch.group === 'extraordinary_8' ? 3.1 : 2.5} fill={fill} />
                </g>
              );
            })}
          </svg>

          <div className="w-full flex flex-wrap items-center justify-center gap-3 text-[11px] text-zinc-400 border-t border-zinc-800/80 pt-2.5">
            <span>灰：未通</span>
            <span>·</span>
            <span className="text-amber-400">黄：冲穴中</span>
            <span>·</span>
            <span className="text-emerald-400">绿：已贯通</span>
            <span>·</span>
            <span className="text-violet-400">紫：内功改道</span>
          </div>
        </div>

        {/* Right: Selected Meridian Action & Timed Meditation */}
        <div className="xl:col-span-7 space-y-4">
          <div className="p-4 rounded-xl bg-zinc-900/60 border border-zinc-800 space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h4 className="text-sm font-bold text-white inline-flex items-center gap-1.5">
                  <Clock className="w-4 h-4 text-violet-400" />
                  打坐吐纳与冲穴通脉（与主对话修炼实时同步）
                </h4>
                <p className="text-xs text-zinc-400 mt-0.5">
                  {canMeditate ? (
                    <>
                      当前运转速率 <span className="font-mono text-emerald-400">+{harmony.qiGainPerHourTotal} 内力/小时</span> ·{' '}
                      {harmony.conflictRiskLabel}（调和度 {harmony.harmonyPct}%）
                    </>
                  ) : (
                    '尚未在主对话中习得内功心法，请先在剧情中参悟秘籍或拜师启蒙；习得后，主对话中的打坐修炼也会自动同步至此。'
                  )}
                </p>
              </div>
              <span className="text-[11px] font-mono text-zinc-400">
                累计闭关 {md.totalCultivationHours} 小时
              </span>
            </div>

            <div className="p-3 rounded-lg bg-zinc-950/80 border border-zinc-800/80 space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-zinc-100">
                  当前选定经脉：{selectedMeridian.name}
                  <span className="text-[11px] font-normal text-zinc-500 ml-2">
                    {selectedMeridian.group === 'primary_12' ? '十二正经' : '奇经八脉'}
                  </span>
                </span>
                <span className="font-mono text-[11px] text-emerald-400">
                  贯通上限 +{selectedMeridian.qiCapBonus}
                </span>
              </div>
              <p className="text-[11px] text-zinc-400">{selectedMeridian.description}</p>
              {selectedMeridian.status === 'altered' && (
                <p className="text-[11px] text-violet-300">
                  已由「{selectedMeridian.alteredBy}」改易脉络：{selectedMeridian.alteredEffect}
                </p>
              )}
              <div className="h-1.5 w-full rounded-full bg-zinc-800 overflow-hidden mt-1">
                <div
                  className={`h-full transition-all ${
                    selectedMeridian.status === 'altered'
                      ? 'bg-violet-400'
                      : selectedMeridian.status === 'opened'
                        ? 'bg-emerald-500'
                        : 'bg-amber-400'
                  }`}
                  style={{ width: `${selectedMeridian.progress}%` }}
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-1.5">
                <span className="text-xs text-zinc-400">闭关时长：</span>
                {[1, 2, 4, 8].map((h) => (
                  <button
                    key={h}
                    type="button"
                    onClick={() => setMeditateHours(h)}
                    className={`px-2.5 py-1 rounded-md text-xs font-mono font-semibold ${
                      meditateHours === h
                        ? 'bg-violet-600 text-white'
                        : 'bg-zinc-950 border border-zinc-800 text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {h}小时
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={!canMeditate}
                  onClick={() => {
                    const res = cultivateMeditation(mod, {
                      hours: meditateHours,
                      targetMeridianId: selectedMeridian.id,
                    });
                    if (res.ok) {
                      onChangeModule(res.module, undefined, res.sideEffects);
                      notify('ok', res.message);
                    } else {
                      notify('err', res.message);
                    }
                  }}
                  className="px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 disabled:bg-zinc-800 disabled:text-zinc-500 text-xs font-bold text-white whitespace-nowrap"
                >
                  {canMeditate ? `打坐修炼 ${meditateHours} 小时` : '需先习得内功'}
                </button>
                {onTriggerAction && canMeditate && (
                  <button
                    type="button"
                    onClick={() =>
                      onTriggerAction(
                        `我盘膝静坐，耗费 ${meditateHours} 个小时运转在修内功，重点冲击「${selectedMeridian.name}」。`,
                        `【闭关打坐】冲击${selectedMeridian.name}`
                      )
                    }
                    className="px-3 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs font-semibold text-zinc-100 whitespace-nowrap inline-flex items-center gap-1"
                  >
                    <Play className="w-3 h-3 text-violet-400" />
                    主对话闭关
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {[
              { title: '十二正经主脉', list: primaryList },
              { title: '奇经八脉（阶段2开放冲关）', list: extraList },
            ].map((grp) => (
              <div key={grp.title} className="p-3 rounded-xl bg-zinc-950/75 border border-zinc-800/90 space-y-2">
                <p className="text-[11px] font-semibold text-zinc-400">{grp.title}</p>
                <div className="space-y-1">
                  {grp.list.map((ch) => (
                    <button
                      key={ch.id}
                      type="button"
                      onClick={() => setSelectedMeridianId(ch.id)}
                      className={`w-full px-2.5 py-1.5 rounded-lg text-left flex items-center justify-between text-xs transition-colors ${
                        ch.id === selectedMeridian.id
                          ? 'bg-zinc-800 text-white'
                          : 'hover:bg-zinc-900 text-zinc-300'
                      }`}
                    >
                      <span className="truncate">{ch.name}</span>
                      <span
                        className={`font-mono text-[10px] shrink-0 ${
                          ch.status === 'altered'
                            ? 'text-violet-400'
                            : ch.status === 'opened'
                              ? 'text-emerald-400'
                              : ch.status === 'opening'
                                ? 'text-amber-400'
                                : 'text-zinc-500'
                        }`}
                      >
                        {ch.status === 'altered'
                          ? '已改道'
                          : ch.status === 'opened'
                            ? '已贯通'
                            : ch.status === 'opening'
                              ? `${ch.progress}%`
                              : '未通'}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  };

  const renderInnerTab = () => (
    <div className="space-y-4">
      <div>
        <h4 className="text-sm font-bold text-white">已习得内功心法 · 混修调和 · 改脉与融会贯通</h4>
        <p className="text-xs text-zinc-400 mt-0.5">
          所有内功心法均不可自定义添加，须在主对话剧情中拜师、参悟秘籍或触发对应武学事件正式习得后自动解锁。阶段 3 起支持多门内功混修与特殊内功改脉，阶段 4 可融会贯通开辟全新脉络。
        </p>
      </div>

      {/* Unlocked Inner Arts */}
      {unlockedInnerArts.length === 0 ? (
        <div className="p-5 rounded-xl bg-zinc-950/75 border border-zinc-800 text-center space-y-1.5">
          <p className="text-xs font-semibold text-zinc-300">当前尚未在主对话中习得任何内功心法</p>
          <p className="text-[11px] text-zinc-500">
            请前往主剧情探索武学奇遇（如无量山玉洞参悟北冥神功，或在镇南王府向长辈请教大理一阳心法），正式习得后此处会自动解锁。
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {unlockedInnerArts.map((art) => {
            const pickedForFuse = fuseSelectedIds.includes(art.id);
            return (
              <div
                key={art.id}
                className={`p-4 rounded-xl border space-y-2.5 ${
                  art.active ? 'bg-violet-950/20 border-violet-500/50' : 'bg-zinc-950/80 border-zinc-800/90'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h5 className="text-xs font-bold text-white">{art.name}</h5>
                    <p className="text-[11px] text-zinc-400">
                      {art.tierLabel} · 属性：{art.affinity} · Lv.{art.level}/{art.maxLevel} ({art.exp}%)
                    </p>
                  </div>
                  <span className={`text-[11px] font-semibold ${art.active ? 'text-emerald-400' : 'text-zinc-500'}`}>
                    {art.active ? '运转修炼中' : '未运转'}
                  </span>
                </div>
                <p className="text-[11px] text-zinc-400 leading-relaxed">{art.description}</p>
                {art.unlockSource && (
                  <p className="text-[10px] text-zinc-500">习得来源：{art.unlockSource}</p>
                )}
                <p className="text-[11px] font-mono text-zinc-400">
                  内力 +{art.qiGainPerHour}/时 · 外功悟速加成 +{art.externalLearningBonusPct}%
                </p>

                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-zinc-800/70">
                  <button
                    type="button"
                    onClick={() => {
                      const res = toggleInnerArtActive(mod, art.id);
                      if (res.ok) {
                        onChangeModule(res.module);
                        notify('ok', res.message);
                      } else {
                        notify('err', res.message);
                      }
                    }}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap ${
                      art.active ? 'bg-zinc-800 text-zinc-200 hover:bg-zinc-700' : 'bg-violet-600 hover:bg-violet-500 text-white'
                    }`}
                  >
                    {art.active ? '停止运转' : curStage >= 3 ? '加入混修运转' : '设为主修'}
                  </button>

                  {art.archetype === 'meridian_rewrite' && (
                    <button
                      type="button"
                      disabled={curStage < 3}
                      onClick={() => {
                        const res = applyInnerArtMeridianRewrite(mod, art.id);
                        if (res.ok) {
                          onChangeModule(res.module);
                          notify('ok', res.message);
                        } else {
                          notify('err', res.message);
                        }
                      }}
                      className="px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 disabled:opacity-40 text-xs font-semibold text-violet-300 whitespace-nowrap"
                    >
                      引气改脉
                    </button>
                  )}

                  <label className="ml-auto inline-flex items-center gap-1.5 text-[11px] text-zinc-400 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={pickedForFuse}
                      onChange={(e) => {
                        setFuseSelectedIds((prev) =>
                          e.target.checked ? [...prev, art.id] : prev.filter((id) => id !== art.id)
                        );
                      }}
                      className="accent-violet-500"
                    />
                    选入融脉
                  </label>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Fusion Workbench (融会贯通 -> Brand New Meridian Vein) */}
      <div className="p-4 rounded-xl bg-zinc-900/60 border border-zinc-800 space-y-3">
        <div>
          <h4 className="text-sm font-bold text-white inline-flex items-center gap-1.5">
            <GitMerge className="w-4 h-4 text-violet-400" />
            融会贯通 · 铸就全新融合脉络（阶段 4 解锁）
          </h4>
          <p className="text-xs text-zinc-400 mt-0.5">
            勾选上方至少 2 门已习得且达 Lv.2 的内功心法，将其融会贯通开辟独门新脉络，永久消除混修冲突并同步提升内力上限、外功悟速与实战武力。
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <input
            type="text"
            value={fuseVeinName}
            onChange={(e) => setFuseVeinName(e.target.value)}
            placeholder="为新融合脉络命名（如：逍遥北冥无极脉）"
            className="flex-1 min-w-[220px] px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-xs text-zinc-100"
          />
          <button
            type="button"
            disabled={curStage < 4 || fuseSelectedIds.length < 2}
            onClick={() => {
              const res = fuseInnerArtsIntoNewVein(mod, {
                artIds: fuseSelectedIds,
                customVeinName: fuseVeinName,
                currentDay: gameState?.Day || 1,
              });
              if (res.ok) {
                onChangeModule(res.module, undefined, res.sideEffects);
                setFuseSelectedIds([]);
                setFuseVeinName('');
                notify('ok', res.message);
              } else {
                notify('err', res.message);
              }
            }}
            className="px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 disabled:bg-zinc-800 disabled:text-zinc-500 text-xs font-bold text-white whitespace-nowrap"
          >
            融会贯通 ({fuseSelectedIds.length}门)
          </button>
        </div>

        {md.fusedVeins.length > 0 && (
          <div className="space-y-1.5 pt-2 border-t border-zinc-800/80">
            <p className="text-[11px] font-semibold text-zinc-400">已开辟融合新脉络 ({md.fusedVeins.length})</p>
            {md.fusedVeins.map((v) => (
              <div key={v.id} className="p-2.5 rounded-lg bg-violet-950/25 border border-violet-500/40 text-xs space-y-0.5">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-violet-200">{v.name}</span>
                  <span className="font-mono text-[11px] text-emerald-400">
                    上限+{v.qiCapBonus} · 武力+{v.combatPowerBonus} · 外功悟速+{v.externalLearningBonusPct}%
                  </span>
                </div>
                <p className="text-[11px] text-zinc-400">{v.description}</p>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Locked Canon Inner Arts (Read-only, unlocked strictly via main dialogue/events) */}
      {lockedInnerArts.length > 0 && (
        <div className="space-y-2.5 pt-2 border-t border-zinc-800/80">
          <div className="flex items-center justify-between">
            <h5 className="text-xs font-semibold text-zinc-400 inline-flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5 text-zinc-500" />
              尚未在主对话习得的内功心法 ({lockedInnerArts.length})
            </h5>
            <span className="text-[11px] text-zinc-500">需于主剧情明确学习或完成事件解锁</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {lockedInnerArts.map((art) => (
              <div key={art.id} className="p-3.5 rounded-xl bg-zinc-950/50 border border-zinc-800/70 opacity-80 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-zinc-300">{art.name}</span>
                  <span className="text-[10px] font-mono text-zinc-500">
                    {art.affinity} · 未习得
                  </span>
                </div>
                <p className="text-[11px] text-zinc-500 leading-relaxed">{art.description}</p>
                {art.unlockHint && (
                  <p className="text-[10px] text-amber-400/80">解锁途径：{art.unlockHint}</p>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );

  const renderExternalTab = () => (
    <div className="space-y-4">
      <div>
        <h4 className="text-sm font-bold text-white">已习得外功演练、升级与技能栏双射（直接提升实际武力）</h4>
        <p className="text-xs text-zinc-400 mt-0.5">
          外功均须在主对话中正式拜师、参悟或完成对应武学事件后解锁（不可自行新建）。习得后演练与升级速度受「悟性天赋」「在修内功（如小无相功大幅提速）」「关联外功触类旁通」「已通经脉与融合脉络」四重驱动，并与角色 Skills 与实战武力双向同步。
        </p>
      </div>

      {unlockedExternalArts.length === 0 ? (
        <div className="p-5 rounded-xl bg-zinc-950/75 border border-zinc-800 text-center space-y-1.5">
          <p className="text-xs font-semibold text-zinc-300">当前尚未在主对话中习得任何外功绝学</p>
          <p className="text-[11px] text-zinc-500">
            在主剧情中习得凌波微步、一阳指、六脉神剑、天山掌法或降龙掌意等招式后，将自动解锁并同步至此处与技能栏。
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {unlockedExternalArts.map((art) => {
            const rate = computeExternalArtLearningRate(art, md, gameState);
            const syncedInSkills = protagonistSkills.some((s) => s.Name === art.linkedSkillName || s.Name === art.name);
            return (
              <div key={art.id} className="p-4 rounded-xl bg-zinc-950/80 border border-zinc-800/90 space-y-2.5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <h5 className="text-sm font-bold text-white">{art.name}</h5>
                      <span className="text-[11px] text-zinc-400">
                        {art.category} · 契合{art.preferredAffinity} · 每级武力 +{art.powerPerLevel}
                      </span>
                      {art.learned && (
                        <span className="text-[11px] font-mono text-emerald-400">
                          {syncedInSkills ? '已与角色 Skills 双射同步' : '已习得（同步至武力与技能）'}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-zinc-400 mt-0.5">{art.description}</p>
                    {art.unlockSource && (
                      <p className="text-[10px] text-zinc-500 mt-0.5">习得来源：{art.unlockSource}</p>
                    )}
                  </div>
                  <div className="text-right font-mono tabular-nums shrink-0">
                    <p className="text-xs font-bold text-violet-300">
                      {art.learned ? `Lv.${art.level} / ${art.maxLevel}` : '刚入门'}
                    </p>
                    <p className="text-[11px] text-emerald-400">
                      悟速 {rate.speedLabel} ×{rate.multiplier} (+{rate.proficiencyPerSession}%/次)
                    </p>
                  </div>
                </div>

                <div className="h-1.5 w-full rounded-full bg-zinc-800 overflow-hidden">
                  <div className="h-full bg-violet-500 transition-all" style={{ width: `${art.proficiency}%` }} />
                </div>

                {rate.factors.length > 0 && (
                  <p className="text-[10px] text-zinc-500">
                    加速因子：{rate.factors.map((f) => `${f.label} (${f.bonusPct >= 0 ? '+' : ''}${f.bonusPct}%)`).join(' · ')}
                  </p>
                )}

                <div className="flex items-center justify-between pt-1">
                  <span className="text-[11px] font-mono text-zinc-400">
                    当前累计武力加成 +{art.learned ? art.level * art.powerPerLevel : 0}
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={curStage < 2 || (art.learned && art.level >= art.maxLevel)}
                      onClick={() => {
                        const res = practiceExternalMartialArt(mod, art.id, gameState);
                        if (res.ok) {
                          onChangeModule(res.module, undefined, res.sideEffects);
                          notify('ok', res.message);
                        } else {
                          notify('err', res.message);
                        }
                      }}
                      className="px-3.5 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 disabled:bg-zinc-800 disabled:text-zinc-500 text-xs font-semibold text-white whitespace-nowrap"
                    >
                      {curStage < 2
                        ? '阶段2开放演练'
                        : !art.learned
                          ? `参悟入门 (+${rate.proficiencyPerSession}%, 2小时)`
                          : art.level >= art.maxLevel
                            ? '已臻大圆满'
                            : `演练升级 (+${rate.proficiencyPerSession}%, 2小时)`}
                    </button>
                    {onTriggerAction && art.level < art.maxLevel && (
                      <button
                        type="button"
                        onClick={() =>
                          onTriggerAction(
                            `我寻一处空地静心演练已学的「${art.name}」，以在修内功催动招式变化，力求百尺竿头更进一步。`,
                            `【演武】精进${art.name}`
                          )
                        }
                        className="px-2.5 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs text-zinc-200 whitespace-nowrap"
                      >
                        主对话演练
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Locked External Arts (Read-only until learned in main dialogue or martial events) */}
      {lockedExternalArts.length > 0 && (
        <div className="space-y-2.5 pt-2 border-t border-zinc-800/80">
          <div className="flex items-center justify-between">
            <h5 className="text-xs font-semibold text-zinc-400 inline-flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5 text-zinc-500" />
              尚未在主对话习得的外功绝学 ({lockedExternalArts.length})
            </h5>
            <span className="text-[11px] text-zinc-500">需于主剧情明确学习或完成事件解锁</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {lockedExternalArts.map((art) => (
              <div key={art.id} className="p-3.5 rounded-xl bg-zinc-950/50 border border-zinc-800/70 opacity-80 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-zinc-300">{art.name}</span>
                  <span className="text-[10px] font-mono text-zinc-500">
                    {art.category} · 契合{art.preferredAffinity} · 未习得
                  </span>
                </div>
                <p className="text-[11px] text-zinc-500 leading-relaxed">{art.description}</p>
                {art.unlockHint && (
                  <p className="text-[10px] text-amber-400/80">解锁途径：{art.unlockHint}</p>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );

  const renderElixirsTab = () => (
    <div className="space-y-4">
      <div>
        <h4 className="text-sm font-bold text-white">丹药与天地奇物炼化（提升内力 · 赋予永久特殊体质/属性）</h4>
        <p className="text-xs text-zinc-400 mt-0.5">
          所有丹药与天地奇物均须通过主对话剧情奇遇或武学事件获得，不可自行凭空添加；服食炼化后将同步增幅丹田内力并觉醒永久体质特效。
        </p>
      </div>

      {/* Acquired Special Body Traits */}
      {md.specialTraits.length > 0 && (
        <div className="p-3.5 rounded-xl bg-emerald-950/20 border border-emerald-500/35 space-y-2">
          <p className="text-xs font-bold text-emerald-300 inline-flex items-center gap-1.5">
            <Shield className="w-3.5 h-3.5" />
            已觉醒奇物特殊体质与特效 ({md.specialTraits.length})
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {md.specialTraits.map((tr) => (
              <div key={tr.id} className="p-2.5 rounded-lg bg-zinc-950/80 border border-emerald-800/40 text-xs">
                <p className="font-bold text-white">
                  {tr.name} <span className="text-[10px] font-normal text-zinc-500">源自 {tr.sourceName}</span>
                </p>
                <p className="text-[11px] text-zinc-400 mt-0.5">{tr.effect}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Held Elixirs */}
      {heldElixirs.length === 0 ? (
        <div className="p-4 rounded-xl bg-zinc-950/75 border border-zinc-800 text-center text-xs text-zinc-400">
          当前囊中暂无待服食的丹药或天地奇物（可在江湖奇遇事件中获得）。
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {heldElixirs.map((item) => (
            <div key={item.id} className="p-4 rounded-xl bg-zinc-950/80 border border-zinc-800/90 flex flex-col justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-white">{item.name}</span>
                  <span className="text-xs font-mono text-amber-400">持有 ×{item.quantity}</span>
                </div>
                <p className="text-[11px] text-zinc-400 leading-relaxed">{item.description}</p>
                <p className="text-[11px] font-mono text-emerald-400/90">
                  内力 +{item.qiInstantGain} · 上限 +{item.maxQiBonus}
                  {item.grantsTrait ? ` · 觉醒「${item.grantsTrait.name}」` : ''}
                </p>
              </div>
              <div className="flex justify-end pt-2 border-t border-zinc-800/70">
                <button
                  type="button"
                  disabled={curStage < 3 || item.quantity <= 0}
                  onClick={() => {
                    const res = consumeMartialElixir(mod, item.id);
                    if (res.ok) {
                      onChangeModule(res.module, undefined, res.sideEffects);
                      notify('ok', res.message);
                    } else {
                      notify('err', res.message);
                    }
                  }}
                  className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:bg-zinc-800 disabled:text-zinc-500 text-xs font-semibold text-white whitespace-nowrap"
                >
                  {curStage < 3 ? '阶段3开放炼化' : '服食炼化 (1小时)'}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Unobtained Elixirs / Exotic Treasures */}
      {unobtainedElixirs.length > 0 && (
        <div className="space-y-2.5 pt-2 border-t border-zinc-800/80">
          <h5 className="text-xs font-semibold text-zinc-400 inline-flex items-center gap-1.5">
            <Lock className="w-3.5 h-3.5 text-zinc-500" />
            江湖传闻奇物与灵丹 ({unobtainedElixirs.length})
          </h5>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {unobtainedElixirs.map((item) => (
              <div key={item.id} className="p-3.5 rounded-xl bg-zinc-950/50 border border-zinc-800/70 opacity-80 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-zinc-300">{item.name}</span>
                  <span className="text-[10px] font-mono text-zinc-500">尚未持有</span>
                </div>
                <p className="text-[11px] text-zinc-500 leading-relaxed">{item.description}</p>
                {item.unlockHint && (
                  <p className="text-[10px] text-amber-400/80">获取途径：{item.unlockHint}</p>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );

  return (
    <div className="space-y-4">
      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
        <div className="p-3 rounded-xl bg-zinc-950/80 border border-zinc-800/90">
          <p className="text-[11px] text-zinc-500">当前武道境界</p>
          <p className="text-xs font-bold text-violet-300 mt-1 truncate">{md.realmName}</p>
        </div>
        <div className="p-3 rounded-xl bg-zinc-950/80 border border-zinc-800/90">
          <p className="text-[11px] text-zinc-500">丹田内力 / 上限</p>
          <p className="text-sm font-mono font-bold tabular-nums text-white mt-0.5">
            {Math.round(md.internalQi)} / {Math.round(md.maxInternalQi)}
          </p>
        </div>
        <div className="p-3 rounded-xl bg-zinc-950/80 border border-zinc-800/90">
          <p className="text-[11px] text-zinc-500">贯通经脉</p>
          <p className="text-sm font-mono font-bold tabular-nums text-emerald-400 mt-0.5">
            {openedCount} / {md.meridians.length} 条
          </p>
        </div>
        <div className="p-3 rounded-xl bg-zinc-950/80 border border-zinc-800/90">
          <p className="text-[11px] text-zinc-500">实增武力总值</p>
          <p className="text-sm font-mono font-bold tabular-nums text-amber-400 mt-0.5">+{totalPowerBonus}</p>
        </div>
        <div className="p-3 rounded-xl bg-zinc-950/80 border border-zinc-800/90 col-span-2 sm:col-span-1">
          <p className="text-[11px] text-zinc-500">已学内外功 / 悟性</p>
          <p className="text-sm font-mono font-bold tabular-nums text-zinc-100 mt-0.5">
            {unlockedInnerArts.length}内 {unlockedExternalArts.length}外 · 悟{md.martialTalent}
          </p>
        </div>
      </div>

      {/* Sandbox Controls */}
      {isSandbox && (
        <div className="p-3.5 rounded-xl bg-zinc-900/80 border border-violet-500/30 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-violet-400 inline-flex items-center gap-1.5">
              <Sliders className="w-3.5 h-3.5" />
              沙盘模拟调试栏（切换阶段 0~4、调整悟性天赋；功法解锁须由主对话剧情触发）
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1">
                {([0, 1, 2, 3, 4] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => onChangeModule(setMeridianModuleStage(mod, st))}
                    className={`px-2 py-1 rounded text-[11px] font-mono font-bold ${
                      curStage === st
                        ? 'bg-violet-600 text-white'
                        : 'bg-zinc-950 border border-zinc-800 text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    S{st}
                  </button>
                ))}
              </div>
              <label className="inline-flex items-center gap-1.5 text-[11px] text-zinc-400">
                <span>悟性</span>
                <input
                  type="number"
                  min={30}
                  max={100}
                  value={md.martialTalent}
                  onChange={(e) => {
                    const next = structuredClone(mod);
                    next.meridianData!.martialTalent = Math.max(30, Math.min(100, Number(e.target.value) || 70));
                    onChangeModule(syncMeridianModuleSummary(next));
                  }}
                  className="w-12 px-1.5 py-0.5 rounded bg-zinc-950 border border-zinc-800 font-mono text-zinc-100"
                />
              </label>
            </div>
          </div>
          <p className="text-[11px] text-zinc-500">{MERIDIAN_STAGE_LABELS[curStage]}</p>
        </div>
      )}

      {/* Sub-tabs */}
      <div className="flex items-center gap-1 border-b border-zinc-800 overflow-x-auto pb-0.5">
        {(
          [
            { id: 'meridians', label: '周身经脉与打坐', icon: Activity },
            { id: 'inner', label: `内功心法与融脉 (${unlockedInnerArts.length})`, icon: Flame },
            { id: 'external', label: `外功双射与升级 (${unlockedExternalArts.length})`, icon: Swords },
            { id: 'elixirs', label: `丹药奇物与体质 (${heldElixirs.length})`, icon: Pill },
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
                active ? 'border-violet-400 text-white' : 'border-transparent text-zinc-500 hover:text-zinc-300'
              }`}
            >
              <Icon className={`w-3.5 h-3.5 ${active ? 'text-violet-400' : 'text-zinc-500'}`} />
              {tab.label}
            </button>
          );
        })}
      </div>

      {feedback && (
        <div
          className={`px-3.5 py-2 rounded-lg text-xs border flex items-center justify-between gap-2 ${
            feedback.type === 'ok'
              ? 'bg-emerald-950/35 border-emerald-500/40 text-emerald-300'
              : 'bg-rose-950/35 border-rose-500/40 text-rose-300'
          }`}
        >
          <span>{feedback.text}</span>
          <button type="button" onClick={() => setFeedback(null)} className="text-[11px] opacity-70 hover:opacity-100">
            关闭
          </button>
        </div>
      )}

      <div>
        {subTab === 'meridians' && renderMeridiansTab()}
        {subTab === 'inner' && renderInnerTab()}
        {subTab === 'external' && renderExternalTab()}
        {subTab === 'elixirs' && renderElixirsTab()}
      </div>
    </div>
  );
};
