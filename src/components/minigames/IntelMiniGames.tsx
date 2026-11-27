import React, { useState, useEffect, useCallback, useRef } from 'react';
import { RotateCcw, Undo2, ArrowUp, ArrowDown, ArrowLeft, ArrowRight, Eye, ShieldAlert } from 'lucide-react';
import { soundManager } from '../../lib/sounds';

export interface MiniGameComponentProps {
  flavor: 'ancient' | 'modern';
  difficulty: 'normal' | 'hard';
  onComplete: (score: number, note: string) => void;
}

// ============================================================================
// 1. SOKOBAN (微型推箱子) — 4 verified solvable 6x6 puzzles
// ============================================================================
interface SokobanPuzzle {
  name: string;
  optimal: number;
  rows: string[]; // '#' wall, '.' floor, 'G' goal, '$' box, '@' player
}

const SOKOBAN_PUZZLES: SokobanPuzzle[] = [
  {
    name: '玄门双石',
    optimal: 10,
    rows: [
      '######',
      '#G...#',
      '#.$..#',
      '#.@$.#',
      '#...G#',
      '######',
    ],
  },
  {
    name: '奇门错位',
    optimal: 9,
    rows: [
      '######',
      '#.G..#',
      '#.$@.#',
      '##.$.#',
      '#...G#',
      '######',
    ],
  },
  {
    name: '对角归位',
    optimal: 11,
    rows: [
      '######',
      '#..G.#',
      '#.$..#',
      '#.@$.#',
      '#G...#',
      '######',
    ],
  },
  {
    name: '双璧合阵',
    optimal: 12,
    rows: [
      '######',
      '#G..G#',
      '#.$..#',
      '#..$.#',
      '#.@..#',
      '######',
    ],
  },
];

interface Pos {
  r: number;
  c: number;
}

function parseSokoban(puzzle: SokobanPuzzle) {
  const walls = new Set<string>();
  const goals = new Set<string>();
  const boxes: Pos[] = [];
  let player: Pos = { r: 1, c: 1 };
  puzzle.rows.forEach((row, r) => {
    row.split('').forEach((ch, c) => {
      const key = `${r},${c}`;
      if (ch === '#') walls.add(key);
      if (ch === 'G') goals.add(key);
      if (ch === '$') boxes.push({ r, c });
      if (ch === '@') player = { r, c };
    });
  });
  return { walls, goals, boxes, player, rows: puzzle.rows.length, cols: puzzle.rows[0].length };
}

export const SokobanGame: React.FC<MiniGameComponentProps> = ({ flavor, difficulty, onComplete }) => {
  const [puzzleIdx] = useState(() => Math.floor(Math.random() * SOKOBAN_PUZZLES.length));
  const puzzle = SOKOBAN_PUZZLES[puzzleIdx];
  const initial = React.useMemo(() => parseSokoban(puzzle), [puzzle]);

  const [player, setPlayer] = useState<Pos>(initial.player);
  const [boxes, setBoxes] = useState<Pos[]>(initial.boxes);
  const [history, setHistory] = useState<Array<{ player: Pos; boxes: Pos[] }>>([]);
  const [moves, setMoves] = useState(0);
  const totalTime = difficulty === 'hard' ? 22 : 28;
  const [timeLeft, setTimeLeft] = useState(totalTime);
  const doneRef = useRef(false);

  const finish = useCallback(
    (score: number, note: string) => {
      if (doneRef.current) return;
      doneRef.current = true;
      onComplete(Math.max(0, Math.min(100, Math.round(score))), note);
    },
    [onComplete]
  );

  const countOnGoal = useCallback(
    (bx: Pos[]) => bx.filter((b) => initial.goals.has(`${b.r},${b.c}`)).length,
    [initial.goals]
  );

  useEffect(() => {
    const timer = window.setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(timer);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (timeLeft === 0 && !doneRef.current) {
      const placed = countOnGoal(boxes);
      const partial = placed === 0 ? 15 : placed === 1 ? 52 : 85;
      finish(partial, `时间耗尽，已归位 ${placed}/${boxes.length} 个机关箱`);
    }
  }, [timeLeft, boxes, countOnGoal, finish]);

  const move = useCallback(
    (dr: number, dc: number) => {
      if (doneRef.current) return;
      const nr = player.r + dr;
      const nc = player.c + dc;
      const nKey = `${nr},${nc}`;
      if (initial.walls.has(nKey)) return;

      const boxIdx = boxes.findIndex((b) => b.r === nr && b.c === nc);
      if (boxIdx !== -1) {
        const bnr = nr + dr;
        const bnc = nc + dc;
        const bnKey = `${bnr},${bnc}`;
        if (initial.walls.has(bnKey) || boxes.some((b) => b.r === bnr && b.c === bnc)) {
          return;
        }
        const nextBoxes = boxes.map((b, i) => (i === boxIdx ? { r: bnr, c: bnc } : b));
        setHistory((h) => [...h, { player, boxes }]);
        setPlayer({ r: nr, c: nc });
        setBoxes(nextBoxes);
        const nextMoves = moves + 1;
        setMoves(nextMoves);
        soundManager.playClick();

        if (countOnGoal(nextBoxes) === nextBoxes.length) {
          soundManager.playSuccess();
          const extra = Math.max(0, nextMoves - puzzle.optimal);
          const score = Math.max(65, 100 - extra * 3 + Math.min(8, Math.floor(timeLeft / 4)));
          finish(Math.min(100, score), `破阵成功！用时 ${totalTime - timeLeft} 秒、共 ${nextMoves} 步（最优 ${puzzle.optimal} 步）`);
        }
      } else {
        setHistory((h) => [...h, { player, boxes }]);
        setPlayer({ r: nr, c: nc });
        setMoves((m) => m + 1);
      }
    },
    [player, boxes, initial.walls, moves, countOnGoal, puzzle.optimal, timeLeft, totalTime, finish]
  );

  const handleUndo = useCallback(() => {
    if (doneRef.current || history.length === 0) return;
    const prev = history[history.length - 1];
    setHistory((h) => h.slice(0, -1));
    setPlayer(prev.player);
    setBoxes(prev.boxes);
    setMoves((m) => Math.max(0, m - 1));
  }, [history]);

  const handleReset = useCallback(() => {
    if (doneRef.current) return;
    setPlayer(initial.player);
    setBoxes(initial.boxes);
    setHistory([]);
    setMoves(0);
  }, [initial]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') { e.preventDefault(); move(-1, 0); }
      else if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') { e.preventDefault(); move(1, 0); }
      else if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') { e.preventDefault(); move(0, -1); }
      else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') { e.preventDefault(); move(0, 1); }
      else if (e.key === 'z' || e.key === 'Z') { e.preventDefault(); handleUndo(); }
      else if (e.key === 'r' || e.key === 'R') { e.preventDefault(); handleReset(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [move, handleUndo, handleReset]);

  const placedCount = countOnGoal(boxes);

  return (
    <div className="flex flex-col items-center gap-4">
      <div className="w-full flex items-center justify-between text-xs text-zinc-400 tabular-nums px-1">
        <span>局名：{puzzle.name} · 归位 {placedCount}/{boxes.length}</span>
        <span>步数 {moves}（参考 {puzzle.optimal} 步）</span>
        <span className={timeLeft <= 6 ? 'text-rose-400 font-semibold' : 'text-amber-300 font-semibold'}>
          剩余 {timeLeft}s
        </span>
      </div>

      <div
        className="grid gap-1.5 p-3 rounded-xl bg-zinc-900/90 border border-zinc-800"
        style={{ gridTemplateColumns: `repeat(${initial.cols}, minmax(0, 1fr))` }}
      >
        {Array.from({ length: initial.rows }).map((_, r) =>
          Array.from({ length: initial.cols }).map((__, c) => {
            const key = `${r},${c}`;
            const isWall = initial.walls.has(key);
            const isGoal = initial.goals.has(key);
            const isBox = boxes.some((b) => b.r === r && b.c === c);
            const isPlayer = player.r === r && player.c === c;
            const boxOnGoal = isBox && isGoal;

            return (
              <div
                key={key}
                className={`w-11 h-11 sm:w-12 sm:h-12 rounded-lg flex items-center justify-center text-sm font-bold transition-transform duration-150 select-none ${
                  isWall
                    ? 'bg-zinc-800 border border-zinc-700/70'
                    : boxOnGoal
                      ? 'bg-emerald-600/90 border border-emerald-400 text-white shadow-sm'
                      : isBox
                        ? 'bg-amber-600/85 border border-amber-400/80 text-zinc-950'
                        : isPlayer
                          ? 'bg-sky-500/90 border border-sky-300 text-zinc-950'
                          : isGoal
                            ? 'bg-emerald-950/50 border border-dashed border-emerald-500/70 text-emerald-400'
                            : 'bg-zinc-950/80 border border-zinc-800/60'
                }`}
              >
                {isWall
                  ? ''
                  : isPlayer
                    ? (flavor === 'ancient' ? '侠' : '我')
                    : isBox
                      ? (boxOnGoal ? '✓' : flavor === 'ancient' ? '石' : '箱')
                      : isGoal
                        ? '◎'
                        : ''}
              </div>
            );
          })
        )}
      </div>

      <div className="flex items-center gap-4">
        <div className="grid grid-cols-3 gap-1.5">
          <div />
          <button
            type="button"
            onClick={() => move(-1, 0)}
            className="w-10 h-10 rounded-lg bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 flex items-center justify-center text-zinc-200"
            aria-label="向上"
          >
            <ArrowUp className="w-4 h-4" />
          </button>
          <div />
          <button
            type="button"
            onClick={() => move(0, -1)}
            className="w-10 h-10 rounded-lg bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 flex items-center justify-center text-zinc-200"
            aria-label="向左"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => move(1, 0)}
            className="w-10 h-10 rounded-lg bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 flex items-center justify-center text-zinc-200"
            aria-label="向下"
          >
            <ArrowDown className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => move(0, 1)}
            className="w-10 h-10 rounded-lg bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 flex items-center justify-center text-zinc-200"
            aria-label="向右"
          >
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        <div className="flex flex-col gap-2">
          <button
            type="button"
            onClick={handleUndo}
            disabled={history.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs rounded-lg border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 disabled:opacity-40 text-zinc-200"
          >
            <Undo2 className="w-3.5 h-3.5" /> 撤回 (Z)
          </button>
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs rounded-lg border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 text-zinc-200"
          >
            <RotateCcw className="w-3.5 h-3.5" /> 重置 (R)
          </button>
        </div>
      </div>
    </div>
  );
};

// ============================================================================
// 2. STEALTH MAZE (微型潜行躲哨)
// ============================================================================
interface GuardDef {
  path: Pos[];
  dirs: Array<{ dr: number; dc: number }>;
}

const STEALTH_MAPS: Array<{
  walls: string[];
  start: Pos;
  goal: Pos;
  guards: GuardDef[];
}> = [
  {
    walls: ['1,2', '2,2', '4,1', '4,3', '3,4', '1,4'],
    start: { r: 5, c: 0 },
    goal: { r: 0, c: 5 },
    guards: [
      {
        path: [{ r: 2, c: 1 }, { r: 2, c: 1 }, { r: 3, c: 1 }, { r: 3, c: 2 }],
        dirs: [{ dr: 0, dc: -1 }, { dr: 1, dc: 0 }, { dr: 0, dc: 1 }, { dr: -1, dc: 0 }],
      },
      {
        path: [{ r: 1, c: 3 }, { r: 2, c: 3 }, { r: 2, c: 4 }, { r: 1, c: 3 }],
        dirs: [{ dr: 0, dc: 1 }, { dr: 1, dc: 0 }, { dr: -1, dc: 0 }, { dr: 0, dc: -1 }],
      },
    ],
  },
  {
    walls: ['1,1', '2,3', '3,1', '3,2', '4,4', '1,4'],
    start: { r: 5, c: 0 },
    goal: { r: 0, c: 5 },
    guards: [
      {
        path: [{ r: 2, c: 2 }, { r: 2, c: 1 }, { r: 1, c: 2 }, { r: 2, c: 2 }],
        dirs: [{ dr: 1, dc: 0 }, { dr: 0, dc: -1 }, { dr: 0, dc: 1 }, { dr: -1, dc: 0 }],
      },
      {
        path: [{ r: 3, c: 4 }, { r: 2, c: 4 }, { r: 3, c: 3 }, { r: 3, c: 4 }],
        dirs: [{ dr: -1, dc: 0 }, { dr: 0, dc: 1 }, { dr: 1, dc: 0 }, { dr: 0, dc: -1 }],
      },
    ],
  },
];

export const StealthMazeGame: React.FC<MiniGameComponentProps> = ({ flavor, difficulty, onComplete }) => {
  const [mapIdx] = useState(() => Math.floor(Math.random() * STEALTH_MAPS.length));
  const map = STEALTH_MAPS[mapIdx];
  const wallSet = React.useMemo(() => new Set(map.walls), [map]);

  const [player, setPlayer] = useState<Pos>(map.start);
  const [tick, setTick] = useState(0);
  const [caughtCount, setCaughtCount] = useState(0);
  const [flashCaught, setFlashCaught] = useState(false);
  const totalTime = difficulty === 'hard' ? 20 : 24;
  const [timeLeft, setTimeLeft] = useState(totalTime);
  const doneRef = useRef(false);

  const finish = useCallback(
    (score: number, note: string) => {
      if (doneRef.current) return;
      doneRef.current = true;
      onComplete(Math.max(0, Math.min(100, Math.round(score))), note);
    },
    [onComplete]
  );

  const computeVision = useCallback(
    (t: number) => {
      const guardPos = new Set<string>();
      const vision = new Set<string>();
      const guardDirs = new Map<string, { dr: number; dc: number }>();

      for (const g of map.guards) {
        const idx = t % g.path.length;
        const pos = g.path[idx];
        const dir = g.dirs[idx];
        const gKey = `${pos.r},${pos.c}`;
        guardPos.add(gKey);
        guardDirs.set(gKey, dir);

        for (let step = 1; step <= 2; step++) {
          const vr = pos.r + dir.dr * step;
          const vc = pos.c + dir.dc * step;
          if (vr < 0 || vr >= 6 || vc < 0 || vc >= 6) break;
          const vk = `${vr},${vc}`;
          if (wallSet.has(vk)) break;
          vision.add(vk);
        }
      }
      return { guardPos, vision, guardDirs };
    },
    [map.guards, wallSet]
  );

  const { guardPos, vision } = React.useMemo(() => computeVision(tick), [computeVision, tick]);

  useEffect(() => {
    const patrolMs = difficulty === 'hard' ? 620 : 780;
    const iv = window.setInterval(() => {
      setTick((t) => t + 1);
    }, patrolMs);
    return () => window.clearInterval(iv);
  }, [difficulty]);

  useEffect(() => {
    const iv = window.setInterval(() => {
      setTimeLeft((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(iv);
  }, []);

  useEffect(() => {
    const pKey = `${player.r},${player.c}`;
    if (!doneRef.current && (guardPos.has(pKey) || vision.has(pKey))) {
      setCaughtCount((c) => {
        const next = c + 1;
        if (next >= 3) {
          finish(18, '连续 3 次暴露在守卫视野中，潜行败露');
        }
        return next;
      });
      setFlashCaught(true);
      setPlayer(map.start);
      window.setTimeout(() => setFlashCaught(false), 450);
    }
  }, [player, guardPos, vision, map.start, finish]);

  useEffect(() => {
    if (timeLeft === 0 && !doneRef.current) {
      const dist = Math.abs(player.r - map.goal.r) + Math.abs(player.c - map.goal.c);
      const partial = Math.max(15, 65 - dist * 7 - caughtCount * 15);
      finish(partial, `潜行超时，距离目标仅差 ${dist} 格（被发现 ${caughtCount} 次）`);
    }
  }, [timeLeft, player, map.goal, caughtCount, finish]);

  const move = useCallback(
    (dr: number, dc: number) => {
      if (doneRef.current) return;
      const nr = player.r + dr;
      const nc = player.c + dc;
      if (nr < 0 || nr >= 6 || nc < 0 || nc >= 6) return;
      const nKey = `${nr},${nc}`;
      if (wallSet.has(nKey)) return;
      soundManager.playClick();
      setPlayer({ r: nr, c: nc });
      if (nr === map.goal.r && nc === map.goal.c) {
        soundManager.playSuccess();
        const score = Math.max(40, 100 - caughtCount * 24 + (timeLeft >= 10 ? 0 : -Math.max(0, 8 - timeLeft)));
        finish(score, caughtCount === 0 ? `零暴露完美潜入！剩余 ${timeLeft} 秒` : `成功抵达目标点（途中暴露 ${caughtCount} 次）`);
      }
    },
    [player, wallSet, map.goal, caughtCount, timeLeft, finish]
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') { e.preventDefault(); move(-1, 0); }
      else if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') { e.preventDefault(); move(1, 0); }
      else if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') { e.preventDefault(); move(0, -1); }
      else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') { e.preventDefault(); move(0, 1); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [move]);

  return (
    <div className="flex flex-col items-center gap-4">
      <div className="w-full flex items-center justify-between text-xs text-zinc-400 tabular-nums px-1">
        <span>目标：抵达右上角「{flavor === 'ancient' ? '密函' : '终点'}」</span>
        <span className={caughtCount > 0 ? 'text-rose-400 font-semibold' : 'text-emerald-400'}>
          暴露次数：{caughtCount}/3
        </span>
        <span className={timeLeft <= 6 ? 'text-rose-400 font-semibold' : 'text-amber-300 font-semibold'}>
          剩余 {timeLeft}s
        </span>
      </div>

      <div
        className={`grid grid-cols-6 gap-1.5 p-3 rounded-xl border transition-colors ${
          flashCaught ? 'bg-rose-950/60 border-rose-500' : 'bg-zinc-900/90 border-zinc-800'
        }`}
      >
        {Array.from({ length: 6 }).map((_, r) =>
          Array.from({ length: 6 }).map((__, c) => {
            const key = `${r},${c}`;
            const isWall = wallSet.has(key);
            const isGoal = r === map.goal.r && c === map.goal.c;
            const isPlayer = r === player.r && c === player.c;
            const isGuard = guardPos.has(key);
            const isVision = vision.has(key);

            return (
              <div
                key={key}
                className={`w-11 h-11 sm:w-12 sm:h-12 rounded-lg flex items-center justify-center text-xs font-bold select-none transition-colors ${
                  isWall
                    ? 'bg-zinc-800 border border-zinc-700'
                    : isPlayer
                      ? 'bg-sky-500 border border-sky-300 text-zinc-950'
                      : isGuard
                        ? 'bg-rose-600 border border-rose-400 text-white'
                        : isVision
                          ? 'bg-rose-500/25 border border-rose-500/50 text-rose-300'
                          : isGoal
                            ? 'bg-emerald-600/30 border border-emerald-400 text-emerald-300'
                            : 'bg-zinc-950/85 border border-zinc-800/70 text-zinc-600'
                }`}
              >
                {isWall ? '' : isPlayer ? '潜' : isGuard ? <Eye className="w-4 h-4" /> : isGoal ? '★' : isVision ? <ShieldAlert className="w-3.5 h-3.5 opacity-60" /> : ''}
              </div>
            );
          })
        )}
      </div>

      <div className="grid grid-cols-3 gap-1.5">
        <div />
        <button type="button" onClick={() => move(-1, 0)} className="w-10 h-10 rounded-lg bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 flex items-center justify-center text-zinc-200"><ArrowUp className="w-4 h-4" /></button>
        <div />
        <button type="button" onClick={() => move(0, -1)} className="w-10 h-10 rounded-lg bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 flex items-center justify-center text-zinc-200"><ArrowLeft className="w-4 h-4" /></button>
        <button type="button" onClick={() => move(1, 0)} className="w-10 h-10 rounded-lg bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 flex items-center justify-center text-zinc-200"><ArrowDown className="w-4 h-4" /></button>
        <button type="button" onClick={() => move(0, 1)} className="w-10 h-10 rounded-lg bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 flex items-center justify-center text-zinc-200"><ArrowRight className="w-4 h-4" /></button>
      </div>
    </div>
  );
};

// ============================================================================
// 3. FOUR IN A ROW ENDGAME (残局四子杀 5x5)
// ============================================================================
type Stone = 0 | 1 | 2; // 0 empty, 1 player, 2 AI

const ENDGAME_OPENINGS: Stone[][][] = [
  [
    [0, 0, 0, 0, 0],
    [0, 1, 2, 0, 0],
    [0, 0, 1, 2, 0],
    [0, 2, 0, 0, 0],
    [0, 0, 0, 0, 0],
  ],
  [
    [0, 0, 0, 0, 0],
    [0, 2, 1, 0, 0],
    [0, 0, 1, 0, 0],
    [0, 0, 2, 2, 0],
    [0, 0, 0, 0, 0],
  ],
  [
    [0, 0, 0, 0, 0],
    [0, 0, 2, 1, 0],
    [0, 0, 1, 0, 0],
    [0, 2, 0, 2, 0],
    [0, 0, 0, 0, 0],
  ],
];

function checkFourWinner(board: Stone[][]): Stone {
  const dirs = [
    [0, 1],
    [1, 0],
    [1, 1],
    [1, -1],
  ];
  for (let r = 0; r < 5; r++) {
    for (let c = 0; c < 5; c++) {
      const s = board[r][c];
      if (!s) continue;
      for (const [dr, dc] of dirs) {
        let count = 1;
        for (let k = 1; k < 4; k++) {
          const nr = r + dr * k;
          const nc = c + dc * k;
          if (nr < 0 || nr >= 5 || nc < 0 || nc >= 5 || board[nr][nc] !== s) break;
          count++;
        }
        if (count >= 4) return s;
      }
    }
  }
  return 0;
}

function pickAiMove(board: Stone[][], difficulty: 'normal' | 'hard'): Pos | null {
  const empties: Pos[] = [];
  for (let r = 0; r < 5; r++) {
    for (let c = 0; c < 5; c++) {
      if (board[r][c] === 0) empties.push({ r, c });
    }
  }
  if (empties.length === 0) return null;

  // 1. Immediate AI win
  for (const p of empties) {
    board[p.r][p.c] = 2;
    const win = checkFourWinner(board) === 2;
    board[p.r][p.c] = 0;
    if (win) return p;
  }
  // 2. Block player's immediate 4-in-a-row
  for (const p of empties) {
    board[p.r][p.c] = 1;
    const block = checkFourWinner(board) === 1;
    board[p.r][p.c] = 0;
    if (block) return p;
  }
  // 3. Heuristic score (prefer center & adjacent to existing stones)
  let best = empties[0];
  let bestScore = -999;
  for (const p of empties) {
    let sc = 4 - (Math.abs(p.r - 2) + Math.abs(p.c - 2));
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        if (dr === 0 && dc === 0) continue;
        const nr = p.r + dr;
        const nc = p.c + dc;
        if (nr >= 0 && nr < 5 && nc >= 0 && nc < 5) {
          if (board[nr][nc] === 2) sc += difficulty === 'hard' ? 3 : 2;
          if (board[nr][nc] === 1) sc += 1.5;
        }
      }
    }
    sc += Math.random() * (difficulty === 'hard' ? 0.8 : 2.2);
    if (sc > bestScore) {
      bestScore = sc;
      best = p;
    }
  }
  return best;
}

export const FourInARowGame: React.FC<MiniGameComponentProps> = ({ difficulty, onComplete }) => {
  const [board, setBoard] = useState<Stone[][]>(() =>
    ENDGAME_OPENINGS[Math.floor(Math.random() * ENDGAME_OPENINGS.length)].map((r) => [...r])
  );
  const [turn, setTurn] = useState<'player' | 'ai'>('player');
  const [playerMoves, setPlayerMoves] = useState(0);
  const [timeLeft, setTimeLeft] = useState(25);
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
      finish(40, '棋局思考超时，未能分出胜负');
    }
  }, [timeLeft, finish]);

  const handleCellClick = (r: number, c: number) => {
    if (doneRef.current || turn !== 'player' || board[r][c] !== 0) return;
    soundManager.playClick();
    const next = board.map((row) => [...row]);
    next[r][c] = 1;
    const movesNow = playerMoves + 1;
    setBoard(next);
    setPlayerMoves(movesNow);

    const w = checkFourWinner(next);
    if (w === 1) {
      soundManager.playSuccess();
      const score = Math.max(76, 100 - Math.max(0, movesNow - 3) * 5);
      finish(score, `仅用 ${movesNow} 手绝杀破局，连成四子！`);
      return;
    }
    const hasEmpty = next.some((row) => row.some((v) => v === 0));
    if (!hasEmpty) {
      finish(55, '棋盘下满，双方弈成和棋');
      return;
    }

    setTurn('ai');
    window.setTimeout(() => {
      if (doneRef.current) return;
      const aiCopy = next.map((row) => [...row]);
      const aiMove = pickAiMove(aiCopy, difficulty);
      if (!aiMove) {
        finish(55, '棋盘弈和');
        return;
      }
      aiCopy[aiMove.r][aiMove.c] = 2;
      setBoard(aiCopy);
      const w2 = checkFourWinner(aiCopy);
      if (w2 === 2) {
        finish(22, '对手抢先连成四子，此局告负');
        return;
      }
      if (!aiCopy.some((row) => row.some((v) => v === 0))) {
        finish(55, '双方缠斗成和棋');
        return;
      }
      setTurn('player');
    }, 360);
  };

  return (
    <div className="flex flex-col items-center gap-4">
      <div className="w-full flex items-center justify-between text-xs text-zinc-400 tabular-nums px-1">
        <span>执金子（你）先连 4 子即胜 · 已落 {playerMoves} 手</span>
        <span className={turn === 'player' ? 'text-amber-300 font-semibold' : 'text-zinc-400'}>
          {turn === 'player' ? '轮到你落子' : '对手思索中…'}
        </span>
        <span className={timeLeft <= 6 ? 'text-rose-400 font-semibold' : 'text-zinc-300'}>
          {timeLeft}s
        </span>
      </div>

      <div className="grid grid-cols-5 gap-2 p-3.5 rounded-xl bg-zinc-900/90 border border-zinc-800">
        {board.map((row, r) =>
          row.map((cell, c) => (
            <button
              key={`${r}-${c}`}
              type="button"
              onClick={() => handleCellClick(r, c)}
              disabled={cell !== 0 || turn !== 'player'}
              className={`w-12 h-12 sm:w-14 sm:h-14 rounded-lg border flex items-center justify-center transition-colors ${
                cell === 0
                  ? 'bg-zinc-950/90 border-zinc-800 hover:border-amber-500/60 hover:bg-zinc-900 cursor-pointer'
                  : 'bg-zinc-950/90 border-zinc-800/80 cursor-default'
              }`}
            >
              {cell === 1 && (
                <span className="w-8 h-8 rounded-full bg-amber-400 border-2 border-amber-200 shadow-sm block" />
              )}
              {cell === 2 && (
                <span className="w-8 h-8 rounded-full bg-zinc-400 border-2 border-zinc-200 shadow-sm block" />
              )}
            </button>
          ))
        )}
      </div>
    </div>
  );
};

// ============================================================================
// 4. BALANCE SCALE / CHIP SUM (天平配重 / 筹码配平 — 2 rapid solvable rounds)
// ============================================================================
interface BalanceRound {
  target: number;
  chips: number[];
}

function generateBalanceRound(difficulty: 'normal' | 'hard'): BalanceRound {
  const count = difficulty === 'hard' ? 7 : 6;
  const pool = new Set<number>();
  while (pool.size < count) {
    pool.add(Math.floor(Math.random() * 19) + 2);
  }
  const chips = Array.from(pool).sort((a, b) => a - b);
  const pickCount = difficulty === 'hard' ? 3 : Math.random() < 0.5 ? 2 : 3;
  const shuffled = [...chips].sort(() => Math.random() - 0.5);
  const target = shuffled.slice(0, pickCount).reduce((s, v) => s + v, 0);
  return { target, chips };
}

export const BalanceScaleGame: React.FC<MiniGameComponentProps> = ({ flavor, difficulty, onComplete }) => {
  const [roundIdx, setRoundIdx] = useState(0);
  const [round, setRound] = useState<BalanceRound>(() => generateBalanceRound(difficulty));
  const [selected, setSelected] = useState<number[]>([]);
  const [solvedCount, setSolvedCount] = useState(0);
  const totalTime = difficulty === 'hard' ? 22 : 26;
  const [timeLeft, setTimeLeft] = useState(totalTime);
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
      const score = solvedCount === 0 ? 20 : 62;
      finish(score, `时间耗尽，成功配平 ${solvedCount}/2 轮`);
    }
  }, [timeLeft, solvedCount, finish]);

  const currentSum = selected.reduce((acc, idx) => acc + (round.chips[idx] || 0), 0);
  const diff = currentSum - round.target;
  const tiltDeg = Math.max(-14, Math.min(14, diff * 1.4));

  const toggleChip = (idx: number) => {
    if (doneRef.current) return;
    soundManager.playClick();
    const next = selected.includes(idx) ? selected.filter((i) => i !== idx) : [...selected, idx];
    setSelected(next);
    const nextSum = next.reduce((acc, i) => acc + (round.chips[i] || 0), 0);
    if (nextSum === round.target) {
      soundManager.playSuccess();
      const nextSolved = solvedCount + 1;
      setSolvedCount(nextSolved);
      if (nextSolved >= 2) {
        const speedBonus = Math.min(20, timeLeft);
        finish(Math.min(100, 82 + speedBonus), `两轮筹码精准配平！剩余 ${timeLeft} 秒`);
      } else {
        window.setTimeout(() => {
          setRoundIdx((r) => r + 1);
          setRound(generateBalanceRound(difficulty));
          setSelected([]);
        }, 380);
      }
    }
  };

  return (
    <div className="flex flex-col items-center gap-5 w-full max-w-md mx-auto">
      <div className="w-full flex items-center justify-between text-xs text-zinc-400 tabular-nums">
        <span>第 {roundIdx + 1}/2 轮 · 目标配重</span>
        <span className={timeLeft <= 6 ? 'text-rose-400 font-semibold' : 'text-amber-300 font-semibold'}>
          剩余 {timeLeft}s
        </span>
      </div>

      {/* Animated Balance Beam */}
      <div className="w-full py-4 px-5 rounded-xl bg-zinc-900/90 border border-zinc-800 flex flex-col items-center gap-3">
        <div className="w-full flex items-center justify-between text-xs tabular-nums">
          <div className="text-zinc-300">
            左盘（目标）：<span className="text-lg font-bold text-amber-300">{round.target}</span>
          </div>
          <div className="text-zinc-300">
            右盘（已放）：<span className={`text-lg font-bold ${diff === 0 ? 'text-emerald-400' : diff > 0 ? 'text-rose-400' : 'text-sky-300'}`}>{currentSum}</span>
          </div>
        </div>

        <div className="w-full h-14 flex flex-col items-center justify-center relative">
          <div
            className="w-4/5 h-1.5 rounded-full bg-zinc-600 transition-transform duration-200 relative"
            style={{ transform: `rotate(${tiltDeg}deg)` }}
          >
            <div className="absolute -left-2 -top-2 w-5 h-5 rounded-full bg-amber-400/90 border border-amber-200" />
            <div className={`absolute -right-2 -top-2 w-5 h-5 rounded-full border ${diff === 0 ? 'bg-emerald-400 border-emerald-200' : 'bg-sky-400/90 border-sky-200'}`} />
          </div>
          <div className="w-0 h-0 border-l-[10px] border-r-[10px] border-b-[14px] border-l-transparent border-r-transparent border-b-zinc-700 mt-1" />
        </div>

        <p className="text-[11px] text-zinc-400">
          {diff === 0
            ? '天平完全平衡！'
            : diff > 0
              ? `右盘偏重 ${diff}，点击已选${flavor === 'ancient' ? '砝码' : '筹码'}可撤回`
              : `还差 ${Math.abs(diff)} 达成平衡`}
        </p>
      </div>

      {/* Candidate Weights */}
      <div className="flex flex-wrap items-center justify-center gap-2.5">
        {round.chips.map((val, idx) => {
          const active = selected.includes(idx);
          return (
            <button
              key={`${roundIdx}-${idx}`}
              type="button"
              onClick={() => toggleChip(idx)}
              className={`min-w-[56px] h-12 px-3 rounded-xl border text-base font-bold tabular-nums transition-all ${
                active
                  ? 'bg-sky-500 border-sky-300 text-zinc-950 -translate-y-1 shadow-md'
                  : 'bg-zinc-900 border-zinc-700 text-zinc-100 hover:border-amber-400/70'
              }`}
            >
              {val}
            </button>
          );
        })}
      </div>
    </div>
  );
};
