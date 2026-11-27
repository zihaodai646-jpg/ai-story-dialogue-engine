import React, { useState, useMemo, useEffect } from 'react';
import { X, Dices, Play, Shuffle, RotateCcw, CheckCircle2, SkipForward } from 'lucide-react';
import type {
  CriticalCheckAttribute,
  CriticalCheckConfig,
  CriticalCheckProbabilities,
  CriticalCheckResult,
  CriticalCheckTier,
  MiniGameId,
} from '../types';
import {
  ATTRIBUTE_LABELS,
  MINI_GAME_CATALOG,
  MINI_GAMES_BY_ATTRIBUTE,
  TIER_META,
  calculateCriticalProbabilities,
  computeMiniGameBonusPoints,
  getMiniGameDisplayName,
  pickRandomMiniGame,
  rollCriticalCheckOutcome,
} from '../lib/criticalCheck';
import {
  SokobanGame,
  StealthMazeGame,
  FourInARowGame,
  BalanceScaleGame,
} from './minigames/IntelMiniGames';
import {
  BulletDodgeGame,
  StanceDuelGame,
  BladeInterceptGame,
} from './minigames/CombatMiniGames';
import {
  HeartCardsGame,
  TavernBluffGame,
  RhythmHarmonyGame,
} from './minigames/CharmMiniGames';
import { soundManager } from '../lib/sounds';

interface CriticalCheckModalProps {
  isOpen: boolean;
  config: CriticalCheckConfig | null;
  isPractice?: boolean;
  onResolve: (result: CriticalCheckResult) => void;
  onCancel?: () => void;
}

type Stage = 'INTRO' | 'PLAYING' | 'RESULT';

const TIER_ORDER: CriticalCheckTier[] = [
  'critical_fail',
  'fail',
  'draw',
  'success',
  'critical_success',
];

const ProbabilityStrip: React.FC<{
  probs: CriticalCheckProbabilities;
  rollValue?: number | null;
  activeTier?: CriticalCheckTier | null;
}> = ({ probs, rollValue, activeTier }) => {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between text-xs text-zinc-400 tabular-nums">
        <span>五档概率分布</span>
        <span>
          胜率 <strong className="text-emerald-400">{probs.winRate}%</strong>
          <span className="mx-1.5 text-zinc-600">·</span>
          不败率 <strong className="text-amber-300">{probs.nonLossRate}%</strong>
        </span>
      </div>

      <div className="relative h-5 rounded-lg overflow-hidden flex bg-zinc-900 border border-zinc-800">
        {TIER_ORDER.map((tier) => {
          const pct = probs[tier];
          const meta = TIER_META[tier];
          const isHit = activeTier === tier;
          return (
            <div
              key={tier}
              style={{ width: `${pct}%` }}
              className={`${meta.barColor} h-full transition-all duration-300 flex items-center justify-center overflow-hidden ${
                isHit ? 'brightness-125 ring-2 ring-white/90 z-10' : 'opacity-85'
              }`}
              title={`${meta.label}: ${pct}%`}
            >
              {pct >= 11 && (
                <span className="text-[10px] font-bold text-zinc-950/90 tabular-nums whitespace-nowrap px-0.5">
                  {meta.shortLabel} {pct}%
                </span>
              )}
            </div>
          );
        })}

        {typeof rollValue === 'number' && (
          <div
            className="absolute top-0 bottom-0 w-0.5 bg-white shadow-[0_0_8px_#ffffff] z-20 transition-all duration-500"
            style={{ left: `${Math.max(1, Math.min(99, rollValue))}%` }}
          />
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px] text-zinc-400 tabular-nums">
        {TIER_ORDER.map((tier) => {
          const meta = TIER_META[tier];
          return (
            <span
              key={tier}
              className={activeTier === tier ? `${meta.colorClass} font-bold` : ''}
            >
              {meta.label} {probs[tier]}%
            </span>
          );
        })}
      </div>
    </div>
  );
};

export const CriticalCheckModal: React.FC<CriticalCheckModalProps> = ({
  isOpen,
  config,
  isPractice = false,
  onResolve,
  onCancel,
}) => {
  const [stage, setStage] = useState<Stage>('INTRO');
  const [activeConfig, setActiveConfig] = useState<CriticalCheckConfig | null>(config);
  const [result, setResult] = useState<CriticalCheckResult | null>(null);
  const [gameRunKey, setGameRunKey] = useState(0);

  useEffect(() => {
    if (isOpen && config) {
      setActiveConfig(config);
      setStage('INTRO');
      setResult(null);
      setGameRunKey((k) => k + 1);
    }
  }, [isOpen, config]);

  const activeMeta = activeConfig ? MINI_GAME_CATALOG[activeConfig.miniGameId] : null;

  const liveBaseProbs = useMemo(() => {
    if (!activeConfig) return null;
    return calculateCriticalProbabilities(activeConfig.playerStat, activeConfig.targetThreshold, null);
  }, [activeConfig]);

  if (!isOpen || !activeConfig || !activeMeta || !liveBaseProbs) return null;

  const handlePracticeAttrChange = (attr: CriticalCheckAttribute) => {
    const nextGame = pickRandomMiniGame(attr, activeConfig.miniGameId);
    const nextCfg: CriticalCheckConfig = {
      ...activeConfig,
      attribute: attr,
      attributeLabel: ATTRIBUTE_LABELS[attr],
      miniGameId: nextGame,
      contextTitle: `${ATTRIBUTE_LABELS[attr]}临界判定演练`,
      baseProbabilities: calculateCriticalProbabilities(
        activeConfig.playerStat,
        activeConfig.targetThreshold,
        null
      ),
    };
    setActiveConfig(nextCfg);
    setStage('INTRO');
    setResult(null);
  };

  const handlePracticeGamePick = (gid: MiniGameId) => {
    setActiveConfig({ ...activeConfig, miniGameId: gid });
    setStage('INTRO');
    setResult(null);
  };

  const handlePracticeStatChange = (field: 'playerStat' | 'targetThreshold', val: number) => {
    const clamped = Math.max(10, Math.min(2000, Math.round(val) || 10));
    const nextPlayer = field === 'playerStat' ? clamped : activeConfig.playerStat;
    const nextTarget = field === 'targetThreshold' ? clamped : activeConfig.targetThreshold;
    setActiveConfig({
      ...activeConfig,
      playerStat: nextPlayer,
      targetThreshold: nextTarget,
      difficulty: nextPlayer < nextTarget ? 'hard' : 'normal',
      baseProbabilities: calculateCriticalProbabilities(nextPlayer, nextTarget, null),
    });
  };

  const handleStartGame = () => {
    soundManager.playClick();
    setGameRunKey((k) => k + 1);
    setStage('PLAYING');
  };

  const handleSkipToRoll = () => {
    soundManager.playClick();
    const res = rollCriticalCheckOutcome(activeConfig, null, '未进行小游戏增幅，按基础属性直接掷骰');
    setResult(res);
    setStage('RESULT');
  };

  const handleMiniGameComplete = (score: number, note: string) => {
    const res = rollCriticalCheckOutcome(activeConfig, score, note);
    setResult(res);
    setStage('RESULT');
  };

  const handleReplayPractice = () => {
    const nextGame = pickRandomMiniGame(activeConfig.attribute, activeConfig.miniGameId);
    setActiveConfig({ ...activeConfig, miniGameId: nextGame });
    setResult(null);
    setStage('INTRO');
    setGameRunKey((k) => k + 1);
  };

  const renderMiniGame = () => {
    const commonProps = {
      flavor: activeConfig.worldFlavor,
      difficulty: activeConfig.difficulty,
      onComplete: handleMiniGameComplete,
    };
    switch (activeConfig.miniGameId) {
      case 'sokoban':
        return <SokobanGame key={gameRunKey} {...commonProps} />;
      case 'stealth_maze':
        return <StealthMazeGame key={gameRunKey} {...commonProps} />;
      case 'four_in_a_row':
        return <FourInARowGame key={gameRunKey} {...commonProps} />;
      case 'balance_scale':
        return <BalanceScaleGame key={gameRunKey} {...commonProps} />;
      case 'bullet_dodge':
        return <BulletDodgeGame key={gameRunKey} {...commonProps} />;
      case 'stance_duel':
        return <StanceDuelGame key={gameRunKey} {...commonProps} />;
      case 'blade_intercept':
        return <BladeInterceptGame key={gameRunKey} {...commonProps} />;
      case 'heart_cards':
        return <HeartCardsGame key={gameRunKey} {...commonProps} />;
      case 'tavern_bluff':
        return <TavernBluffGame key={gameRunKey} {...commonProps} />;
      case 'rhythm_harmony':
        return <RhythmHarmonyGame key={gameRunKey} {...commonProps} />;
    }
  };

  const gameTitle = getMiniGameDisplayName(activeConfig.miniGameId, activeConfig.worldFlavor);
  const diffGap = activeConfig.playerStat - activeConfig.targetThreshold;

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/85 backdrop-blur-md">
      <div className="w-full max-w-2xl max-h-[92vh] bg-zinc-950 border border-zinc-800 rounded-2xl flex flex-col overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="px-6 py-4 border-b border-zinc-800/90 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h3 className="text-base font-bold text-zinc-100 truncate">
              {activeConfig.contextTitle}
            </h3>
            <p className="text-xs text-zinc-400 mt-0.5 tabular-nums">
              {activeConfig.attributeLabel}
              <span className="mx-1.5 text-zinc-600">·</span>
              主角 <strong className="text-zinc-100">{activeConfig.playerStat}</strong> vs 目标门槛{' '}
              <strong className="text-amber-300">{activeConfig.targetThreshold}</strong>
              <span className="mx-1.5 text-zinc-600">·</span>
              差值 {diffGap >= 0 ? `+${diffGap}` : diffGap}（临界博弈区间）
            </p>
          </div>
          {onCancel && (isPractice || stage === 'INTRO') && (
            <button
              type="button"
              onClick={onCancel}
              className="p-2 rounded-lg text-zinc-500 hover:text-zinc-200 hover:bg-zinc-900 transition-colors shrink-0"
              aria-label="关闭"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {/* Practice Controls (only in Practice/Test Arena mode) */}
          {isPractice && stage !== 'PLAYING' && (
            <div className="p-4 rounded-xl bg-zinc-900/60 border border-zinc-800 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1 p-1 bg-zinc-950 rounded-lg border border-zinc-800">
                  {(['combat', 'intelligence', 'charm'] as CriticalCheckAttribute[]).map((attr) => (
                    <button
                      key={attr}
                      type="button"
                      onClick={() => handlePracticeAttrChange(attr)}
                      className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                        activeConfig.attribute === attr
                          ? 'bg-zinc-800 text-white'
                          : 'text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      {ATTRIBUTE_LABELS[attr]}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-3 text-xs text-zinc-300 tabular-nums">
                  <label className="flex items-center gap-1.5">
                    主角
                    <input
                      type="number"
                      value={activeConfig.playerStat}
                      onChange={(e) => handlePracticeStatChange('playerStat', Number(e.target.value))}
                      className="w-16 px-2 py-1 rounded bg-zinc-950 border border-zinc-700 text-center text-zinc-100"
                    />
                  </label>
                  <label className="flex items-center gap-1.5">
                    门槛
                    <input
                      type="number"
                      value={activeConfig.targetThreshold}
                      onChange={(e) => handlePracticeStatChange('targetThreshold', Number(e.target.value))}
                      className="w-16 px-2 py-1 rounded bg-zinc-950 border border-zinc-700 text-center text-amber-300"
                    />
                  </label>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {MINI_GAMES_BY_ATTRIBUTE[activeConfig.attribute].map((gid) => {
                  const selected = activeConfig.miniGameId === gid;
                  return (
                    <button
                      key={gid}
                      type="button"
                      onClick={() => handlePracticeGamePick(gid)}
                      className={`px-2.5 py-1 text-xs rounded-md border transition-colors whitespace-nowrap ${
                        selected
                          ? 'border-sky-500 bg-sky-500/15 text-sky-300 font-semibold'
                          : 'border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      {getMiniGameDisplayName(gid, activeConfig.worldFlavor)}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Probability Bar */}
          <ProbabilityStrip
            probs={result ? result.finalProbabilities : liveBaseProbs}
            rollValue={result ? result.rollValue : null}
            activeTier={result ? result.tier : null}
          />

          {/* Stage: INTRO */}
          {stage === 'INTRO' && (
            <div className="p-5 rounded-xl bg-zinc-900/50 border border-zinc-800 space-y-4">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-xs text-zinc-400">
                  <span>随机抽取临界试炼 · 预计耗时 {activeMeta.durationLabel}</span>
                  <span>{activeConfig.difficulty === 'hard' ? '逆势破局难度' : '势均力敌难度'}</span>
                </div>
                <h4 className="text-lg font-bold text-zinc-100">{gameTitle}</h4>
                <p className="text-sm text-zinc-300 leading-relaxed">{activeMeta.shortDesc}</p>
                <p className="text-xs text-zinc-400 pt-1">操作方式：{activeMeta.controlsHint}</p>
              </div>

              {!isPractice && activeConfig.actionSummary && (
                <div className="pt-3 border-t border-zinc-800 text-xs text-zinc-400">
                  当前行动：{activeConfig.actionSummary}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={handleStartGame}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-zinc-950 text-sm font-bold transition-colors whitespace-nowrap"
                >
                  <Play className="w-4 h-4" />
                  开始挑战（冲击胜率加成）
                </button>
                <button
                  type="button"
                  onClick={handleSkipToRoll}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 text-zinc-200 text-xs font-semibold transition-colors whitespace-nowrap"
                >
                  <SkipForward className="w-3.5 h-3.5" />
                  跳过小游戏直接掷骰
                </button>
              </div>
            </div>
          )}

          {/* Stage: PLAYING */}
          {stage === 'PLAYING' && (
            <div className="p-5 rounded-xl bg-zinc-900/40 border border-zinc-800">
              {renderMiniGame()}
            </div>
          )}

          {/* Stage: RESULT */}
          {stage === 'RESULT' && result && (
            <div className="p-5 rounded-xl bg-zinc-900/60 border border-zinc-800 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-xs text-zinc-400 tabular-nums">
                    最终判定骰点 {result.rollValue.toFixed(1)} / 100
                    <span className="mx-1.5 text-zinc-600">·</span>
                    等效属性 {result.effectiveStatAfterBonus} vs 门槛 {activeConfig.targetThreshold}
                  </p>
                  <h4 className={`text-2xl font-bold mt-1 ${TIER_META[result.tier].colorClass}`}>
                    【{result.tierLabel}】
                  </h4>
                </div>

                {result.playedMiniGame && result.miniGameScore !== null && (
                  <div className="text-right tabular-nums">
                    <p className="text-xs text-zinc-400">{gameTitle}</p>
                    <p className="text-lg font-bold text-zinc-100">
                      得分 {result.miniGameScore} / 100
                    </p>
                    <p className="text-[11px] text-sky-300">
                      属性修正{' '}
                      {(() => {
                        const b = computeMiniGameBonusPoints(
                          result.miniGameScore,
                          activeConfig.targetThreshold
                        );
                        return b >= 0 ? `+${b}` : `${b}`;
                      })()}
                    </p>
                  </div>
                )}
              </div>

              <p className="text-xs text-zinc-300 leading-relaxed">
                {result.miniGameNote && <span className="text-zinc-400 block mb-1">{result.miniGameNote}</span>}
                判定走向：{TIER_META[result.tier].summary}
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                {!isPractice ? (
                  <button
                    type="button"
                    onClick={() => onResolve(result)}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 text-sm font-bold transition-colors whitespace-nowrap"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    带入剧情继续推进
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={handleStartGame}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-zinc-950 text-xs font-bold transition-colors whitespace-nowrap"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      再玩一局
                    </button>
                    <button
                      type="button"
                      onClick={handleReplayPractice}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 text-zinc-200 text-xs font-semibold transition-colors whitespace-nowrap"
                    >
                      <Shuffle className="w-3.5 h-3.5" />
                      随机换一个小游戏
                    </button>
                    {onCancel && (
                      <button
                        type="button"
                        onClick={onCancel}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-zinc-800 text-zinc-400 hover:text-zinc-200 text-xs transition-colors whitespace-nowrap"
                      >
                        <Dices className="w-3.5 h-3.5" />
                        结束演练
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
