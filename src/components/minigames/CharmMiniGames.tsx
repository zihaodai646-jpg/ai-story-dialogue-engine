import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Heart, Sparkles, Music } from 'lucide-react';
import { soundManager } from '../../lib/sounds';
import type { MiniGameComponentProps } from './IntelMiniGames';

// ============================================================================
// 8. HEART CARDS (攻心话术牌 — 3-Turn Tactical Social Card Battle)
// ============================================================================
type MoodTag = 'guarded' | 'teasing' | 'shy' | 'aloof';

interface SocialCard {
  id: string;
  titleAncient: string;
  titleModern: string;
  desc: string;
  counters: MoodTag;
  clashes: MoodTag;
}

const SOCIAL_CARDS: SocialCard[] = [
  { id: 'c_empathy', titleAncient: '温言体恤', titleModern: '顺势示弱', desc: '专破【戒备防备】', counters: 'guarded', clashes: 'aloof' },
  { id: 'c_wit', titleAncient: '巧言解颐', titleModern: '幽默解围', desc: '专破【嘴硬试探】', counters: 'teasing', clashes: 'shy' },
  { id: 'c_direct', titleAncient: '深情直抒', titleModern: '直球夸赞', desc: '专破【害羞动摇】', counters: 'shy', clashes: 'guarded' },
  { id: 'c_retreat', titleAncient: '欲擒故纵', titleModern: '以退为进', desc: '专破【矜持冷淡】', counters: 'aloof', clashes: 'teasing' },
  { id: 'c_tease', titleAncient: '借醋试心', titleModern: '微醋试探', desc: '专破【矜持冷淡】', counters: 'aloof', clashes: 'guarded' },
  { id: 'c_listen', titleAncient: '静听心声', titleModern: '共情倾听', desc: '专破【戒备防备】', counters: 'guarded', clashes: 'teasing' },
];

const MOOD_SCENES: Array<{ mood: MoodTag; label: string; cue: string; weakHint: string }> = [
  { mood: 'guarded', label: '戒备防备', cue: '对方目光微冷、刻意拉开半步距离，仍在试探你的诚意。', weakHint: '弱点：温言示弱 / 共情倾听' },
  { mood: 'teasing', label: '嘴硬试探', cue: '对方嘴角带笑却故意抛出刁难话头，看你如何接招。', weakHint: '弱点：幽默化解 / 巧言解围' },
  { mood: 'shy', label: '害羞动摇', cue: '对方耳尖泛红、视线闪烁不敢直视，心防已经松动。', weakHint: '弱点：直球夸赞 / 深情直抒' },
  { mood: 'aloof', label: '矜持冷淡', cue: '对方端着架子故作淡然，越急着讨好反而越容易被拿捏。', weakHint: '弱点：以退为进 / 欲擒故纵' },
];

export const HeartCardsGame: React.FC<MiniGameComponentProps> = ({ flavor, difficulty, onComplete }) => {
  const [turns] = useState(() =>
    [...MOOD_SCENES].sort(() => Math.random() - 0.5).slice(0, 3)
  );
  const [turnIdx, setTurnIdx] = useState(0);
  const [hand, setHand] = useState<SocialCard[]>(() => [...SOCIAL_CARDS].sort(() => Math.random() - 0.5).slice(0, 5));
  const [heartScore, setHeartScore] = useState(10);
  const [feedback, setFeedback] = useState('');
  const [timeLeft, setTimeLeft] = useState(difficulty === 'hard' ? 20 : 25);
  const doneRef = useRef(false);

  const finish = useCallback(
    (score: number, note: string) => {
      if (doneRef.current) return;
      doneRef.current = true;
      onComplete(Math.max(0, Math.min(100, Math.round(score))), note);
    },
    [onComplete]
  );

  useEffect(() => {
    const iv = window.setInterval(() => setTimeLeft((t) => (t <= 1 ? 0 : t - 1)), 1000);
    return () => window.clearInterval(iv);
  }, []);

  useEffect(() => {
    if (timeLeft === 0 && !doneRef.current) {
      finish(Math.min(100, heartScore), `对话超时，最终心动攻心值 ${heartScore}/100`);
    }
  }, [timeLeft, heartScore, finish]);

  const currentScene = turns[turnIdx];

  const playCard = (card: SocialCard) => {
    if (doneRef.current || !currentScene) return;
    soundManager.playClick();
    let gain = 18;
    let msg = '稳妥过渡，氛围小幅升温（+18）';
    if (card.counters === currentScene.mood) {
      gain = 32;
      msg = '直击心防破绽！对方神色明显动容（+32）';
      soundManager.playSuccess();
    } else if (card.clashes === currentScene.mood) {
      gain = 5;
      msg = '节奏略显唐突，对方微微收起情绪（+5）';
    }
    const nextScore = Math.min(100, heartScore + gain);
    setHeartScore(nextScore);
    setFeedback(msg);
    setHand((prev) => prev.filter((c) => c.id !== card.id));

    if (turnIdx + 1 >= 3) {
      window.setTimeout(() => {
        finish(nextScore, `三回合攻心结束，心动值达到 ${nextScore}/100`);
      }, 550);
    } else {
      setTurnIdx((i) => i + 1);
    }
  };

  return (
    <div className="flex flex-col items-center gap-4 w-full max-w-lg mx-auto">
      <div className="w-full flex items-center justify-between text-xs text-zinc-400 tabular-nums">
        <span>第 {Math.min(3, turnIdx + 1)}/3 回合</span>
        <span className="text-pink-300 font-semibold inline-flex items-center gap-1">
          <Heart className="w-3.5 h-3.5" /> 心动攻心值 {heartScore}/100
        </span>
        <span className="text-amber-300 font-semibold">{timeLeft}s</span>
      </div>

      <div className="w-full h-2 rounded-full bg-zinc-800 overflow-hidden">
        <div
          className="h-full bg-gradient-to-r from-pink-500 to-amber-400 transition-all duration-300"
          style={{ width: `${Math.min(100, heartScore)}%` }}
        />
      </div>

      {currentScene && (
        <div className="w-full p-4 rounded-xl bg-zinc-900/90 border border-zinc-800 space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-bold text-pink-300">对方当前心境：{currentScene.label}</span>
            <span className="text-zinc-400">{currentScene.weakHint}</span>
          </div>
          <p className="text-xs text-zinc-300 leading-relaxed">{currentScene.cue}</p>
          {feedback && <p className="text-[11px] text-emerald-400 pt-1 border-t border-zinc-800">{feedback}</p>}
        </div>
      )}

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 w-full">
        {hand.map((card) => (
          <button
            key={card.id}
            type="button"
            onClick={() => playCard(card)}
            className="p-3 rounded-xl border border-zinc-700 bg-zinc-950 hover:border-pink-400/70 hover:bg-zinc-900 text-left space-y-1 transition-colors"
          >
            <div className="text-xs font-bold text-zinc-100">
              {flavor === 'ancient' ? card.titleAncient : card.titleModern}
            </div>
            <div className="text-[10px] text-zinc-400">{card.desc}</div>
          </button>
        ))}
      </div>
    </div>
  );
};

// ============================================================================
// 9. TAVERN BLUFF / BLACKJACK 21 DUEL (酒桌廿一点博弈 — 2 Rounds)
// ============================================================================
interface PlayingCard {
  label: string;
  suit: string;
  value: number;
}

const SUITS = ['♠', '♥', '♦', '♣'];
function drawCard(): PlayingCard {
  const rank = Math.floor(Math.random() * 11) + 1; // 1..11 (A=11 or 1, 10=10/J/Q/K)
  const suit = SUITS[Math.floor(Math.random() * 4)];
  if (rank === 11) return { label: 'A', suit, value: 11 };
  if (rank === 10) {
    const faces = ['10', 'J', 'Q', 'K'];
    return { label: faces[Math.floor(Math.random() * faces.length)], suit, value: 10 };
  }
  return { label: String(rank), suit, value: rank };
}

function handValue(cards: PlayingCard[]): number {
  let sum = cards.reduce((a, c) => a + c.value, 0);
  let aces = cards.filter((c) => c.label === 'A').length;
  while (sum > 21 && aces > 0) {
    sum -= 10;
    aces -= 1;
  }
  return sum;
}

export const TavernBluffGame: React.FC<MiniGameComponentProps> = ({ difficulty, onComplete }) => {
  const [roundIdx, setRoundIdx] = useState(0);
  const [playerHand, setPlayerHand] = useState<PlayingCard[]>(() => [drawCard(), drawCard()]);
  const [enemyHand, setEnemyHand] = useState<PlayingCard[]>(() => [drawCard(), drawCard()]);
  const [revealed, setRevealed] = useState(false);
  const [bluffUsed, setBluffUsed] = useState(false);
  const [roundPoints, setRoundPoints] = useState<number[]>([]);
  const [statusMsg, setStatusMsg] = useState('选择加码要牌、稳住停牌，或虚张声势施压逼退对手');
  const doneRef = useRef(false);

  const finish = useCallback(
    (score: number, note: string) => {
      if (doneRef.current) return;
      doneRef.current = true;
      onComplete(Math.max(0, Math.min(100, Math.round(score))), note);
    },
    [onComplete]
  );

  const concludeRound = useCallback(
    (pts: number, msg: string) => {
      setRevealed(true);
      setStatusMsg(msg);
      const nextPts = [...roundPoints, pts];
      setRoundPoints(nextPts);
      window.setTimeout(() => {
        if (nextPts.length >= 2) {
          const total = Math.min(100, Math.round(nextPts[0] + nextPts[1]));
          finish(total, `两轮酒桌博弈结束，气场得分 ${total}/100`);
        } else {
          setRoundIdx(1);
          setPlayerHand([drawCard(), drawCard()]);
          setEnemyHand([drawCard(), drawCard()]);
          setRevealed(false);
          setBluffUsed(false);
          setStatusMsg('第 2 轮开局：观察对手明牌，决定加码或施压');
        }
      }, 1050);
    },
    [roundPoints, finish]
  );

  const handleHit = () => {
    if (revealed || doneRef.current) return;
    soundManager.playClick();
    const next = [...playerHand, drawCard()];
    setPlayerHand(next);
    const val = handValue(next);
    if (val > 21) {
      concludeRound(12, `点数 ${val} 爆牌，本轮落败`);
    } else if (val === 21) {
      soundManager.playSuccess();
      concludeRound(50, `正好 21 点完美压制！本轮大胜`);
    }
  };

  const handleStand = () => {
    if (revealed || doneRef.current) return;
    soundManager.playClick();
    const eHand = [...enemyHand];
    while (handValue(eHand) < (difficulty === 'hard' ? 17 : 16)) {
      eHand.push(drawCard());
    }
    setEnemyHand(eHand);
    const pv = handValue(playerHand);
    const ev = handValue(eHand);
    if (ev > 21 || pv > ev) {
      soundManager.playSuccess();
      concludeRound(48, `你 ${pv} 点胜过对手 ${ev > 21 ? `${ev}(爆牌)` : `${ev}点`}！`);
    } else if (pv === ev) {
      concludeRound(30, `双方同为 ${pv} 点，平分秋色`);
    } else {
      concludeRound(15, `对手 ${ev} 点略胜你的 ${pv} 点`);
    }
  };

  const handleBluff = () => {
    if (revealed || bluffUsed || doneRef.current) return;
    setBluffUsed(true);
    soundManager.playClick();
    const ev = handValue(enemyHand);
    const foldThreshold = difficulty === 'hard' ? 15 : 17;
    if (ev <= foldThreshold) {
      soundManager.playSuccess();
      concludeRound(46, `你气场全开虚张声势，对手心虚弃牌认输！（对手暗牌仅 ${ev} 点）`);
    } else {
      setStatusMsg('对手面不改色看穿了你的虚张声势！请继续决策（要牌或停牌）');
    }
  };

  const pVal = handValue(playerHand);
  const eVal = handValue(enemyHand);

  return (
    <div className="flex flex-col items-center gap-4 w-full max-w-md mx-auto">
      <div className="w-full flex items-center justify-between text-xs text-zinc-400 tabular-nums">
        <span>第 {roundIdx + 1}/2 轮 · 目标逼近 21 点</span>
        <span>累计气场分：{roundPoints.reduce((a, b) => a + b, 0)}</span>
      </div>

      {/* Card Table */}
      <div className="w-full p-4 rounded-xl bg-emerald-950/35 border border-emerald-900/60 space-y-4">
        <div className="space-y-1.5">
          <div className="text-[11px] text-zinc-400 flex justify-between">
            <span>对手底牌</span>
            <span className="tabular-nums">{revealed ? `${eVal} 点` : `明牌 ${enemyHand[0]?.value} + ?`}</span>
          </div>
          <div className="flex items-center gap-2">
            {enemyHand.map((c, idx) => {
              const hidden = !revealed && idx === 1;
              const isRed = c.suit === '♥' || c.suit === '♦';
              return (
                <div
                  key={`e-${idx}`}
                  className={`w-12 h-16 rounded-lg border flex flex-col items-center justify-center font-bold shadow-sm ${
                    hidden
                      ? 'bg-zinc-800 border-zinc-600 text-zinc-400'
                      : 'bg-zinc-100 border-zinc-300 ' + (isRed ? 'text-rose-600' : 'text-zinc-900')
                  }`}
                >
                  {hidden ? '?' : (
                    <>
                      <span className="text-sm leading-none">{c.label}</span>
                      <span className="text-xs">{c.suit}</span>
                    </>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        <div className="h-px bg-emerald-800/40" />

        <div className="space-y-1.5">
          <div className="text-[11px] text-zinc-300 flex justify-between">
            <span>你的手牌</span>
            <span className={`font-bold tabular-nums ${pVal > 21 ? 'text-rose-400' : 'text-amber-300'}`}>
              {pVal} 点
            </span>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            {playerHand.map((c, idx) => {
              const isRed = c.suit === '♥' || c.suit === '♦';
              return (
                <div
                  key={`p-${idx}`}
                  className={`w-12 h-16 rounded-lg border bg-white border-zinc-200 flex flex-col items-center justify-center font-bold shadow-sm ${
                    isRed ? 'text-rose-600' : 'text-zinc-900'
                  }`}
                >
                  <span className="text-sm leading-none">{c.label}</span>
                  <span className="text-xs">{c.suit}</span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      <p className="text-xs text-amber-200/90 text-center min-h-[18px]">{statusMsg}</p>

      <div className="grid grid-cols-3 gap-2 w-full">
        <button
          type="button"
          disabled={revealed}
          onClick={handleHit}
          className="py-2.5 px-3 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-40 text-white text-xs font-bold transition-colors"
        >
          加码要牌
        </button>
        <button
          type="button"
          disabled={revealed}
          onClick={handleStand}
          className="py-2.5 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-xs font-bold transition-colors"
        >
          稳住摊牌
        </button>
        <button
          type="button"
          disabled={revealed || bluffUsed}
          onClick={handleBluff}
          className="py-2.5 px-3 rounded-lg bg-amber-600 hover:bg-amber-500 disabled:opacity-40 text-zinc-950 text-xs font-bold transition-colors inline-flex items-center justify-center gap-1"
        >
          <Sparkles className="w-3.5 h-3.5" /> 虚张声势
        </button>
      </div>
    </div>
  );
};

// ============================================================================
// 10. RHYTHM HARMONY (合拍共舞 / 琴瑟和鸣 — 2-Lane Gentle 13s Rhythm Game)
// ============================================================================
interface RhythmNote {
  id: number;
  lane: 0 | 1;
  hitTimeMs: number;
  judged?: 'perfect' | 'good' | 'miss';
}

function playPentatonicChime(lane: 0 | 1) {
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const freqs = lane === 0 ? [392, 440, 523.25] : [587.33, 659.25, 783.99];
    osc.frequency.value = freqs[Math.floor(Math.random() * freqs.length)];
    osc.type = 'sine';
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.22);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.24);
    window.setTimeout(() => ctx.close().catch(() => {}), 300);
  } catch {
    // ignore audio autoplay restriction
  }
}

export const RhythmHarmonyGame: React.FC<MiniGameComponentProps> = ({ flavor, difficulty, onComplete }) => {
  const [notes] = useState<RhythmNote[]>(() => {
    const list: RhythmNote[] = [];
    const step = difficulty === 'hard' ? 760 : 900;
    const count = difficulty === 'hard' ? 13 : 11;
    for (let i = 0; i < count; i++) {
      list.push({
        id: i,
        lane: (Math.random() < 0.5 ? 0 : 1) as 0 | 1,
        hitTimeMs: 1400 + i * step,
      });
    }
    return list;
  });

  const [elapsedMs, setElapsedMs] = useState(0);
  const [perfectCount, setPerfectCount] = useState(0);
  const [goodCount, setGoodCount] = useState(0);
  const [missCount, setMissCount] = useState(0);
  const [judgeFlash, setJudgeFlash] = useState<string>('');
  const notesRef = useRef<RhythmNote[]>(notes.map((n) => ({ ...n })));
  const startRef = useRef<number>(performance.now());
  const doneRef = useRef(false);

  const finish = useCallback(
    (score: number, note: string) => {
      if (doneRef.current) return;
      doneRef.current = true;
      onComplete(Math.max(0, Math.min(100, Math.round(score))), note);
    },
    [onComplete]
  );

  const totalEndMs = (notes[notes.length - 1]?.hitTimeMs || 10000) + 1100;

  useEffect(() => {
    let rafId = 0;
    const loop = (now: number) => {
      if (doneRef.current) return;
      const el = now - startRef.current;
      setElapsedMs(el);

      let newlyMissed = 0;
      for (const n of notesRef.current) {
        if (!n.judged && el - n.hitTimeMs > 240) {
          n.judged = 'miss';
          newlyMissed++;
        }
      }
      if (newlyMissed > 0) {
        setMissCount((m) => m + newlyMissed);
      }

      if (el >= totalEndMs) {
        const p = notesRef.current.filter((n) => n.judged === 'perfect').length;
        const g = notesRef.current.filter((n) => n.judged === 'good').length;
        const total = notesRef.current.length;
        const raw = ((p * 1.0 + g * 0.68) / Math.max(1, total)) * 100;
        soundManager.playSuccess();
        finish(raw, `共 ${total} 拍：完美 ${p} · 良好 ${g} · 漏拍 ${total - p - g}`);
        return;
      }
      rafId = window.requestAnimationFrame(loop);
    };
    rafId = window.requestAnimationFrame(loop);
    return () => window.cancelAnimationFrame(rafId);
  }, [totalEndMs, finish]);

  const triggerLane = useCallback((lane: 0 | 1) => {
    if (doneRef.current) return;
    const nowEl = performance.now() - startRef.current;
    let bestNote: RhythmNote | null = null;
    let bestDiff = 9999;
    for (const n of notesRef.current) {
      if (n.judged || n.lane !== lane) continue;
      const d = Math.abs(n.hitTimeMs - nowEl);
      if (d < bestDiff) {
        bestDiff = d;
        bestNote = n;
      }
    }
    if (bestNote && bestDiff <= 230) {
      playPentatonicChime(lane);
      if (bestDiff <= 115) {
        bestNote.judged = 'perfect';
        setPerfectCount((c) => c + 1);
        setJudgeFlash('完美合拍！');
      } else {
        bestNote.judged = 'good';
        setGoodCount((c) => c + 1);
        setJudgeFlash('节拍良好');
      }
    } else {
      soundManager.playClick();
      setJudgeFlash('稍有抢拍');
    }
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'a' || e.key === 'A' || e.key === 'ArrowLeft') {
        e.preventDefault();
        triggerLane(0);
      } else if (e.key === 'l' || e.key === 'L' || e.key === 'ArrowRight') {
        e.preventDefault();
        triggerLane(1);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [triggerLane]);

  const travelWindowMs = 1500;
  const hitLinePct = 82;

  return (
    <div className="flex flex-col items-center gap-3 w-full max-w-sm mx-auto">
      <div className="w-full flex items-center justify-between text-xs text-zinc-400 tabular-nums">
        <span className="text-emerald-400">完美 {perfectCount}</span>
        <span className="text-amber-300">良好 {goodCount}</span>
        <span className="text-rose-400">漏拍 {missCount}</span>
      </div>

      {/* 2-Lane Track */}
      <div className="relative w-full h-56 rounded-xl bg-zinc-950 border border-zinc-800 overflow-hidden grid grid-cols-2">
        <div className="border-r border-zinc-800/80 relative" />
        <div className="relative" />

        {/* Hit line */}
        <div
          className="absolute left-0 right-0 h-1 bg-amber-400/80 shadow-[0_0_8px_rgba(251,191,36,0.5)]"
          style={{ top: `${hitLinePct}%` }}
        />

        {/* Falling notes */}
        {notesRef.current.map((n) => {
          if (n.judged) return null;
          const timeToHit = n.hitTimeMs - elapsedMs;
          if (timeToHit > travelWindowMs || timeToHit < -220) return null;
          const progress = 1 - timeToHit / travelWindowMs;
          const topPct = progress * hitLinePct;
          return (
            <div
              key={n.id}
              className={`absolute w-14 h-7 -ml-7 -mt-3.5 rounded-lg border flex items-center justify-center text-xs font-bold shadow-sm ${
                n.lane === 0
                  ? 'left-1/4 bg-sky-500/90 border-sky-200 text-zinc-950'
                  : 'left-3/4 bg-pink-500/90 border-pink-200 text-white'
              }`}
              style={{ top: `${topPct}%` }}
            >
              <Music className="w-3.5 h-3.5" />
            </div>
          );
        })}

        {judgeFlash && (
          <div className="absolute top-3 inset-x-0 text-center text-xs font-bold text-amber-300 pointer-events-none">
            {judgeFlash}
          </div>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3 w-full">
        <button
          type="button"
          onClick={() => triggerLane(0)}
          className="py-3 rounded-xl bg-sky-600/25 hover:bg-sky-600/40 border border-sky-500/60 text-sky-200 text-xs font-bold transition-colors"
        >
          {flavor === 'ancient' ? '左弦 (A / ←)' : '左拍 (A / ←)'}
        </button>
        <button
          type="button"
          onClick={() => triggerLane(1)}
          className="py-3 rounded-xl bg-pink-600/25 hover:bg-pink-600/40 border border-pink-500/60 text-pink-200 text-xs font-bold transition-colors"
        >
          {flavor === 'ancient' ? '右弦 (L / →)' : '右拍 (L / →)'}
        </button>
      </div>
    </div>
  );
};
