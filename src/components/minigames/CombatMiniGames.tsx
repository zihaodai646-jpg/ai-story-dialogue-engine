import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Swords, Shield, Wind } from 'lucide-react';
import { soundManager } from '../../lib/sounds';
import type { MiniGameComponentProps } from './IntelMiniGames';

// ============================================================================
// 5. BULLET DODGE (绝境弹幕闪避 — Undertale-style 12s Canvas Arena)
// ============================================================================
export const BulletDodgeGame: React.FC<MiniGameComponentProps> = ({ flavor, difficulty, onComplete }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [hp, setHp] = useState(3);
  const [orbs, setOrbs] = useState(0);
  const [timeLeft, setTimeLeft] = useState(12);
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
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = 320;
    const H = 240;
    let px = W / 2;
    let py = H / 2;
    let targetX: number | null = null;
    let targetY: number | null = null;
    const keys = new Set<string>();
    let curHp = 3;
    let curOrbs = 0;
    let invulnMs = 0;
    const startTs = performance.now();
    const durationMs = 12000;
    let lastTs = startTs;
    let spawnAccum = 0;
    let orbAccum = 0;
    let rafId = 0;

    interface Bullet {
      x: number;
      y: number;
      vx: number;
      vy: number;
      r: number;
      kind: 'hazard' | 'orb';
    }
    const bullets: Bullet[] = [];

    const spawnHazard = () => {
      const side = Math.floor(Math.random() * 4);
      let x = 0;
      let y = 0;
      if (side === 0) { x = Math.random() * W; y = -10; }
      else if (side === 1) { x = W + 10; y = Math.random() * H; }
      else if (side === 2) { x = Math.random() * W; y = H + 10; }
      else { x = -10; y = Math.random() * H; }

      // Aim slightly near player with slight spread
      const aimX = px + (Math.random() - 0.5) * 90;
      const aimY = py + (Math.random() - 0.5) * 70;
      const dx = aimX - x;
      const dy = aimY - y;
      const len = Math.hypot(dx, dy) || 1;
      const spd = (difficulty === 'hard' ? 130 : 105) + Math.random() * 45;
      bullets.push({ x, y, vx: (dx / len) * spd, vy: (dy / len) * spd, r: 6, kind: 'hazard' });
    };

    const spawnOrb = () => {
      const x = 35 + Math.random() * (W - 70);
      const y = 35 + Math.random() * (H - 70);
      bullets.push({ x, y, vx: (Math.random() - 0.5) * 18, vy: (Math.random() - 0.5) * 18, r: 8, kind: 'orb' });
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'w', 'a', 's', 'd', 'W', 'A', 'S', 'D'].includes(e.key)) {
        e.preventDefault();
        keys.add(e.key.toLowerCase());
        targetX = null;
        targetY = null;
      }
    };
    const onKeyUp = (e: KeyboardEvent) => keys.delete(e.key.toLowerCase());
    const updatePointer = (clientX: number, clientY: number) => {
      const rect = canvas.getBoundingClientRect();
      targetX = ((clientX - rect.left) / rect.width) * W;
      targetY = ((clientY - rect.top) / rect.height) * H;
    };
    const onMouseMove = (e: MouseEvent) => updatePointer(e.clientX, e.clientY);
    const onTouchMove = (e: TouchEvent) => {
      if (e.touches[0]) updatePointer(e.touches[0].clientX, e.touches[0].clientY);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    canvas.addEventListener('mousemove', onMouseMove);
    canvas.addEventListener('touchmove', onTouchMove, { passive: true });

    const loop = (now: number) => {
      if (doneRef.current) return;
      const dt = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;
      const elapsed = now - startTs;
      const remain = Math.max(0, Math.ceil((durationMs - elapsed) / 1000));
      setTimeLeft(remain);

      if (elapsed >= durationMs) {
        soundManager.playSuccess();
        const base = curHp === 3 ? 90 : curHp === 2 ? 68 : 44;
        const score = Math.min(100, base + curOrbs * 6);
        finish(score, `坚持 12 秒！剩余气血 ${curHp}/3，拾取破绽球 ${curOrbs} 个`);
        return;
      }

      if (invulnMs > 0) invulnMs -= dt * 1000;

      // Move player
      const moveSpd = 210;
      let vx = 0;
      let vy = 0;
      if (keys.has('arrowup') || keys.has('w')) vy -= 1;
      if (keys.has('arrowdown') || keys.has('s')) vy += 1;
      if (keys.has('arrowleft') || keys.has('a')) vx -= 1;
      if (keys.has('arrowright') || keys.has('d')) vx += 1;
      if (vx !== 0 || vy !== 0) {
        const l = Math.hypot(vx, vy);
        px += (vx / l) * moveSpd * dt;
        py += (vy / l) * moveSpd * dt;
      } else if (targetX !== null && targetY !== null) {
        const dx = targetX - px;
        const dy = targetY - py;
        const dist = Math.hypot(dx, dy);
        if (dist > 2) {
          const step = Math.min(dist, 270 * dt);
          px += (dx / dist) * step;
          py += (dy / dist) * step;
        }
      }
      px = Math.max(12, Math.min(W - 12, px));
      py = Math.max(12, Math.min(H - 12, py));

      // Spawn hazards & golden orbs
      spawnAccum += dt * 1000;
      const spawnInterval = difficulty === 'hard' ? 370 : 470;
      if (spawnAccum >= spawnInterval) {
        spawnAccum = 0;
        spawnHazard();
      }
      orbAccum += dt * 1000;
      if (orbAccum >= 2800) {
        orbAccum = 0;
        spawnOrb();
      }

      // Update bullets
      for (let i = bullets.length - 1; i >= 0; i--) {
        const b = bullets[i];
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        if (b.x < -25 || b.x > W + 25 || b.y < -25 || b.y > H + 25) {
          bullets.splice(i, 1);
          continue;
        }
        const d = Math.hypot(b.x - px, b.y - py);
        if (b.kind === 'orb' && d < b.r + 10) {
          bullets.splice(i, 1);
          curOrbs += 1;
          setOrbs(curOrbs);
          soundManager.playClick();
        } else if (b.kind === 'hazard' && invulnMs <= 0 && d < b.r + 7) {
          bullets.splice(i, 1);
          curHp -= 1;
          setHp(curHp);
          invulnMs = 750;
          if (curHp <= 0) {
            const survivedPct = Math.round((elapsed / durationMs) * 45);
            finish(Math.max(12, survivedPct + curOrbs * 4), `身法失守，坚持了 ${(elapsed / 1000).toFixed(1)} 秒`);
            return;
          }
        }
      }

      // Render
      ctx.fillStyle = '#09090b';
      ctx.fillRect(0, 0, W, H);

      // Subtle arena grid
      ctx.strokeStyle = 'rgba(255,255,255,0.04)';
      ctx.lineWidth = 1;
      for (let gx = 40; gx < W; gx += 40) {
        ctx.beginPath(); ctx.moveTo(gx, 0); ctx.lineTo(gx, H); ctx.stroke();
      }
      for (let gy = 40; gy < H; gy += 40) {
        ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(W, gy); ctx.stroke();
      }

      // Draw bullets
      for (const b of bullets) {
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
        if (b.kind === 'orb') {
          ctx.fillStyle = '#fbbf24';
          ctx.fill();
          ctx.strokeStyle = '#fef3c7';
          ctx.lineWidth = 2;
          ctx.stroke();
        } else {
          ctx.fillStyle = '#f43f5e';
          ctx.fill();
        }
      }

      // Draw player core
      ctx.save();
      if (invulnMs > 0 && Math.floor(invulnMs / 80) % 2 === 0) {
        ctx.globalAlpha = 0.35;
      }
      ctx.beginPath();
      ctx.arc(px, py, 8, 0, Math.PI * 2);
      ctx.fillStyle = '#38bdf8';
      ctx.fill();
      ctx.strokeStyle = '#e0f2fe';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();

      rafId = window.requestAnimationFrame(loop);
    };

    rafId = window.requestAnimationFrame(loop);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      canvas.removeEventListener('mousemove', onMouseMove);
      canvas.removeEventListener('touchmove', onTouchMove);
    };
  }, [difficulty, finish]);

  return (
    <div className="flex flex-col items-center gap-3">
      <div className="w-full max-w-[340px] flex items-center justify-between text-xs text-zinc-400 tabular-nums">
        <span>气血：{'♥'.repeat(Math.max(0, hp))}{'♡'.repeat(Math.max(0, 3 - hp))}</span>
        <span className="text-amber-300">{flavor === 'ancient' ? '破绽气团' : '借力球'}：{orbs}</span>
        <span className="text-sky-300 font-semibold">坚持 {timeLeft}s</span>
      </div>
      <canvas
        ref={canvasRef}
        width={320}
        height={240}
        className="w-[320px] h-[240px] rounded-xl border border-zinc-700 bg-zinc-950 cursor-crosshair touch-none"
      />
      <p className="text-[11px] text-zinc-500">在黑框内移动鼠标或按 WASD 躲避红弹，拾取金球可额外加分</p>
    </div>
  );
};

// ============================================================================
// 6. STANCE DUEL (三板斧读心 — 3-round telegraph RPS)
// ============================================================================
type Stance = 'strike' | 'guard' | 'agile';

interface TelegraphRound {
  hintText: string;
  likely: Stance;
  actual: Stance;
}

const STANCE_LABELS: Record<Stance, { ancient: string; modern: string; beats: Stance; desc: string }> = {
  strike: { ancient: '重势强攻', modern: '全力猛攻', beats: 'guard', desc: '克制架招防守' },
  guard: { ancient: '沉肩架招', modern: '稳守反击', beats: 'agile', desc: '克制游走轻功' },
  agile: { ancient: '轻功绕袭', modern: '闪身突袭', beats: 'strike', desc: '克制刚猛强攻' },
};

function createStanceRound(flavor: 'ancient' | 'modern', difficulty: 'normal' | 'hard'): TelegraphRound {
  const stances: Stance[] = ['strike', 'guard', 'agile'];
  const likely = stances[Math.floor(Math.random() * 3)];
  const honesty = difficulty === 'hard' ? 0.68 : 0.78;
  const isTrue = Math.random() < honesty;
  const others = stances.filter((s) => s !== likely);
  const actual = isTrue ? likely : others[Math.floor(Math.random() * others.length)];

  const hints: Record<Stance, string[]> = flavor === 'ancient'
    ? {
        strike: ['对方右肩微沉、内力向掌锋聚拢（大概率施展强攻）', '对手踏步前压、虎口绷紧（势要正面猛击）'],
        guard: ['对方重心后收、双臂微横胸前（似在蓄势架招）', '对手目光沉静、守住中门（大概率以守代攻）'],
        agile: ['对方足尖轻点、身形微侧欲动（大概率施展轻功绕袭）', '对手呼吸轻盈、视线扫向侧翼（似要游走抢攻）'],
      }
    : {
        strike: ['对方肩膀发力前倾、摆出重击架势（大概率强攻）', '对手呼吸急促、准备正面压上（势要硬拼）'],
        guard: ['对方双臂护住要害、微屈膝稳住下盘（大概率防守反击）', '对手脚步收紧、准备格挡卸力（似在等你先动）'],
        agile: ['对方脚尖高频挪动、重心偏向侧翼（大概率闪身突袭）', '对手眼神飘向你的盲区、随时准备绕侧（似要快攻）'],
      };

  const list = hints[likely];
  return {
    hintText: list[Math.floor(Math.random() * list.length)],
    likely,
    actual,
  };
}

export const StanceDuelGame: React.FC<MiniGameComponentProps> = ({ flavor, difficulty, onComplete }) => {
  const [roundIdx, setRoundIdx] = useState(0);
  const [roundData, setRoundData] = useState<TelegraphRound>(() => createStanceRound(flavor, difficulty));
  const [results, setResults] = useState<Array<'win' | 'draw' | 'lose'>>([]);
  const [lastFeedback, setLastFeedback] = useState<string>('');
  const [timeLeft, setTimeLeft] = useState(6);
  const [locked, setLocked] = useState(false);
  const doneRef = useRef(false);

  const finish = useCallback(
    (score: number, note: string) => {
      if (doneRef.current) return;
      doneRef.current = true;
      onComplete(Math.max(0, Math.min(100, Math.round(score))), note);
    },
    [onComplete]
  );

  const resolvePick = useCallback(
    (pick: Stance | null) => {
      if (locked || doneRef.current) return;
      setLocked(true);
      soundManager.playClick();

      let outcome: 'win' | 'draw' | 'lose' = 'lose';
      if (pick === null) {
        outcome = 'lose';
      } else if (pick === roundData.actual) {
        outcome = 'draw';
      } else if (STANCE_LABELS[pick].beats === roundData.actual) {
        outcome = 'win';
        soundManager.playSuccess();
      } else {
        outcome = 'lose';
      }

      const enemyLabel = flavor === 'ancient' ? STANCE_LABELS[roundData.actual].ancient : STANCE_LABELS[roundData.actual].modern;
      const feintTag = roundData.actual !== roundData.likely ? '（对手使了虚招！）' : '';
      setLastFeedback(
        `对手出「${enemyLabel}」${feintTag} → ${outcome === 'win' ? '你拆招得手！' : outcome === 'draw' ? '双方招式相抵' : '落入下风'}`
      );

      const nextRes = [...results, outcome];
      setResults(nextRes);

      window.setTimeout(() => {
        if (nextRes.length >= 3) {
          const wins = nextRes.filter((r) => r === 'win').length;
          const draws = nextRes.filter((r) => r === 'draw').length;
          const score = Math.min(100, Math.max(10, wins * 33 + draws * 16 + (wins === 3 ? 1 : 0)));
          finish(score, `三合交锋结束：${wins} 胜 ${draws} 平 ${3 - wins - draws} 负`);
        } else {
          setRoundIdx((i) => i + 1);
          setRoundData(createStanceRound(flavor, difficulty));
          setTimeLeft(6);
          setLocked(false);
        }
      }, 950);
    },
    [locked, roundData, flavor, results, difficulty, finish]
  );

  useEffect(() => {
    if (locked || doneRef.current) return;
    const iv = window.setInterval(() => {
      setTimeLeft((t) => {
        if (t <= 1) {
          window.clearInterval(iv);
          return 0;
        }
        return t - 1;
      });
    }, 1000);
    return () => window.clearInterval(iv);
  }, [locked, roundIdx]);

  useEffect(() => {
    if (timeLeft === 0 && !locked && !doneRef.current) {
      resolvePick(null);
    }
  }, [timeLeft, locked, resolvePick]);

  return (
    <div className="flex flex-col items-center gap-4 w-full max-w-md mx-auto">
      <div className="w-full flex items-center justify-between text-xs text-zinc-400 tabular-nums">
        <span>第 {roundIdx + 1}/3 合</span>
        <span>
          战绩：{results.map((r) => (r === 'win' ? '胜' : r === 'draw' ? '平' : '负')).join(' · ') || '尚未交手'}
        </span>
        <span className={timeLeft <= 2 ? 'text-rose-400 font-semibold' : 'text-amber-300 font-semibold'}>
          出招倒计时 {timeLeft}s
        </span>
      </div>

      <div className="w-full p-4 rounded-xl bg-zinc-900/90 border border-zinc-800 space-y-2 text-center">
        <p className="text-xs text-zinc-500">对手起手征兆（注意虚实）</p>
        <p className="text-sm font-semibold text-amber-200 leading-relaxed">{roundData.hintText}</p>
        {lastFeedback && (
          <p className="text-xs text-sky-300 pt-1 border-t border-zinc-800">{lastFeedback}</p>
        )}
      </div>

      <div className="grid grid-cols-3 gap-2.5 w-full">
        {(['strike', 'guard', 'agile'] as Stance[]).map((st) => {
          const info = STANCE_LABELS[st];
          const Icon = st === 'strike' ? Swords : st === 'guard' ? Shield : Wind;
          return (
            <button
              key={st}
              type="button"
              disabled={locked}
              onClick={() => resolvePick(st)}
              className="p-3 rounded-xl border border-zinc-700 bg-zinc-900 hover:border-amber-400 hover:bg-zinc-800 disabled:opacity-50 flex flex-col items-center gap-1.5 transition-colors"
            >
              <Icon className="w-5 h-5 text-amber-300" />
              <span className="text-xs font-bold text-zinc-100">
                {flavor === 'ancient' ? info.ancient : info.modern}
              </span>
              <span className="text-[10px] text-zinc-400">{info.desc}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
};

// ============================================================================
// 7. BLADE INTERCEPT (凌空截刃 — 13s Canvas Swipe/Click Slash)
// ============================================================================
export const BladeInterceptGame: React.FC<MiniGameComponentProps> = ({ flavor, difficulty, onComplete }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [sliced, setSliced] = useState(0);
  const [missed, setMissed] = useState(0);
  const [friendlyHits, setFriendlyHits] = useState(0);
  const [timeLeft, setTimeLeft] = useState(13);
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
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = 340;
    const H = 240;
    const startTs = performance.now();
    const durationMs = 13000;
    let lastTs = startTs;
    let spawnAccum = 0;
    let rafId = 0;

    let countSliced = 0;
    let countMissed = 0;
    let countFriendly = 0;
    let isPointerDown = false;
    const trail: Array<{ x: number; y: number; life: number }> = [];

    interface FlyingObj {
      x: number;
      y: number;
      vx: number;
      vy: number;
      r: number;
      kind: 'hostile' | 'innocent';
      alive: boolean;
    }
    const items: FlyingObj[] = [];

    const spawnItem = () => {
      const fromLeft = Math.random() < 0.5;
      const x = fromLeft ? 25 + Math.random() * 80 : W - 25 - Math.random() * 80;
      const y = H + 10;
      const vx = fromLeft ? 55 + Math.random() * 75 : -(55 + Math.random() * 75);
      const vy = -(245 + Math.random() * 55);
      const isInnocent = Math.random() < 0.22;
      items.push({
        x,
        y,
        vx,
        vy,
        r: isInnocent ? 15 : 17,
        kind: isInnocent ? 'innocent' : 'hostile',
        alive: true,
      });
    };

    const hitAt = (cx: number, cy: number) => {
      trail.push({ x: cx, y: cy, life: 1 });
      for (const it of items) {
        if (!it.alive) continue;
        if (Math.hypot(it.x - cx, it.y - cy) <= it.r + 10) {
          it.alive = false;
          if (it.kind === 'hostile') {
            countSliced += 1;
            setSliced(countSliced);
            soundManager.playClick();
          } else {
            countFriendly += 1;
            setFriendlyHits(countFriendly);
          }
        }
      }
    };

    const toCanvas = (clientX: number, clientY: number) => {
      const rect = canvas.getBoundingClientRect();
      return {
        x: ((clientX - rect.left) / rect.width) * W,
        y: ((clientY - rect.top) / rect.height) * H,
      };
    };

    const onMouseDown = (e: MouseEvent) => {
      isPointerDown = true;
      const p = toCanvas(e.clientX, e.clientY);
      hitAt(p.x, p.y);
    };
    const onMouseMove = (e: MouseEvent) => {
      if (!isPointerDown) return;
      const p = toCanvas(e.clientX, e.clientY);
      hitAt(p.x, p.y);
    };
    const onMouseUp = () => { isPointerDown = false; };
    const onTouchStart = (e: TouchEvent) => {
      isPointerDown = true;
      if (e.touches[0]) {
        const p = toCanvas(e.touches[0].clientX, e.touches[0].clientY);
        hitAt(p.x, p.y);
      }
    };
    const onTouchMove = (e: TouchEvent) => {
      if (e.touches[0]) {
        const p = toCanvas(e.touches[0].clientX, e.touches[0].clientY);
        hitAt(p.x, p.y);
      }
    };
    const onTouchEnd = () => { isPointerDown = false; };

    canvas.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    canvas.addEventListener('touchstart', onTouchStart, { passive: true });
    canvas.addEventListener('touchmove', onTouchMove, { passive: true });
    window.addEventListener('touchend', onTouchEnd);

    const loop = (now: number) => {
      if (doneRef.current) return;
      const dt = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;
      const elapsed = now - startTs;
      setTimeLeft(Math.max(0, Math.ceil((durationMs - elapsed) / 1000)));

      if (elapsed >= durationMs) {
        soundManager.playSuccess();
        const totalHostile = Math.max(1, countSliced + countMissed);
        const acc = (countSliced / totalHostile) * 100;
        const score = Math.max(10, Math.min(100, acc - countFriendly * 18 + (countSliced >= 10 ? 8 : 0)));
        finish(score, `截落暗器 ${countSliced} 枚，漏掉 ${countMissed} 枚，误伤 ${countFriendly} 次`);
        return;
      }

      spawnAccum += dt * 1000;
      const interval = difficulty === 'hard' ? 680 : 820;
      if (spawnAccum >= interval && elapsed < durationMs - 1200) {
        spawnAccum = 0;
        spawnItem();
      }

      const gravity = 250;
      for (let i = items.length - 1; i >= 0; i--) {
        const it = items[i];
        it.x += it.vx * dt;
        it.y += it.vy * dt;
        it.vy += gravity * dt;
        if (!it.alive || it.y > H + 30) {
          if (it.alive && it.kind === 'hostile') {
            countMissed += 1;
            setMissed(countMissed);
          }
          items.splice(i, 1);
        }
      }

      for (let i = trail.length - 1; i >= 0; i--) {
        trail[i].life -= dt * 4.5;
        if (trail[i].life <= 0) trail.splice(i, 1);
      }

      ctx.fillStyle = '#09090b';
      ctx.fillRect(0, 0, W, H);

      // Blade trail
      if (trail.length >= 2) {
        for (let i = 1; i < trail.length; i++) {
          ctx.beginPath();
          ctx.moveTo(trail[i - 1].x, trail[i - 1].y);
          ctx.lineTo(trail[i].x, trail[i].y);
          ctx.strokeStyle = `rgba(56, 189, 248, ${Math.max(0, trail[i].life)})`;
          ctx.lineWidth = 3;
          ctx.stroke();
        }
      }

      for (const it of items) {
        ctx.beginPath();
        ctx.arc(it.x, it.y, it.r, 0, Math.PI * 2);
        if (it.kind === 'hostile') {
          ctx.fillStyle = '#e11d48';
          ctx.fill();
          ctx.strokeStyle = '#fda4af';
          ctx.lineWidth = 2;
          ctx.stroke();
          ctx.fillStyle = '#ffffff';
          ctx.font = 'bold 12px sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(flavor === 'ancient' ? '刃' : '危', it.x, it.y);
        } else {
          ctx.fillStyle = '#e4e4e7';
          ctx.fill();
          ctx.strokeStyle = '#71717a';
          ctx.lineWidth = 2;
          ctx.stroke();
          ctx.fillStyle = '#18181b';
          ctx.font = 'bold 11px sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('勿', it.x, it.y);
        }
      }

      rafId = window.requestAnimationFrame(loop);
    };

    rafId = window.requestAnimationFrame(loop);
    return () => {
      window.cancelAnimationFrame(rafId);
      canvas.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      canvas.removeEventListener('touchstart', onTouchStart);
      canvas.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', onTouchEnd);
    };
  }, [flavor, difficulty, finish]);

  return (
    <div className="flex flex-col items-center gap-3">
      <div className="w-full max-w-[340px] flex items-center justify-between text-xs text-zinc-400 tabular-nums">
        <span className="text-emerald-400">截落：{sliced}</span>
        <span className="text-rose-400">漏掉：{missed} · 误伤：{friendlyHits}</span>
        <span className="text-amber-300 font-semibold">{timeLeft}s</span>
      </div>
      <canvas
        ref={canvasRef}
        width={340}
        height={240}
        className="w-[340px] h-[240px] rounded-xl border border-zinc-700 bg-zinc-950 cursor-crosshair touch-none"
      />
      <p className="text-[11px] text-zinc-500">按住鼠标划过或点击红色目标斩落，避开白色「勿」字物体</p>
    </div>
  );
};
