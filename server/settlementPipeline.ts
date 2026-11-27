import type { GoogleGenAI } from "@google/genai";
import { ThinkingLevel } from "@google/genai";
import type { Character, GameState } from "../src/types.ts";
import { detectAICliches, isSameAsProtagonist } from "./dialoguePipeline.ts";

export interface SettlementCharacterInput {
  name: string;
  affection: number;
  initialAffection: number;
  affectionDelta: number;
  corruption: number;
  initialCorruption?: number;
  corruptionDelta?: number;
  interactionCount: number;
  status: 'conquered' | 'in_progress' | 'unconquered';
  statusLabel: string;
  summary: string;
}

export interface SettlementAuditMeta {
  playedTurns: number;
  totalCharacters: number;
  conqueredCount: number;
  inProgressCount: number;
  unconqueredCount: number;
  forbiddenFutureNodes?: string[];
  actualPlayedExcerpt?: string;
}

export interface CharacterSummaryContext {
  playedSnippets?: string[];
  playedMentions?: number;
  baselineAffection?: number;
  affectionDelta?: number;
  corruptionDelta?: number;
  conquestStatus?: 'conquered' | 'in_progress' | 'unconquered';
  forbiddenFutureNodes?: string[];
}

export function roundOneDecimal(val: any, fallback = 0): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.round(num * 10) / 10;
}

export function clampInitialAffection(val: any): number {
  return Math.min(20, Math.max(0, roundOneDecimal(val, 0)));
}

export function stripStateForRealityOnly(state: GameState): any {
  if (!state) return undefined;
  const stripped = JSON.parse(JSON.stringify(state));
  delete stripped.Gallery;
  delete stripped.GalleryItems;
  delete stripped.Plot_Outline;
  delete stripped.Main_Plot;
  delete stripped.Plot_Transition_200;
  delete stripped.Plot_Transition_Detail;
  delete stripped.Plot_Flags;
  delete stripped.Novel_Info;
  delete stripped.Current_Plot_Index;
  delete stripped.World_Lore;
  delete stripped.World_Events;
  delete stripped.Abolished_Events;

  if (stripped.Chronicles && stripped.Chronicles.length > 10) {
    stripped.Chronicles = stripped.Chronicles.slice(-10);
  }
  if (Array.isArray(stripped.Characters)) {
    stripped.Characters = stripped.Characters.map((c: any) => {
      const copy = { ...c };
      delete copy.Plot_Trajectory;
      if (Array.isArray(copy.Important_Experiences)) {
        copy.Important_Experiences = copy.Important_Experiences.slice(-6);
      }
      return copy;
    });
  }
  if (stripped.Protagonist) {
    delete stripped.Protagonist.Plot_Trajectory;
    if (Array.isArray(stripped.Protagonist.Important_Experiences)) {
      stripped.Protagonist.Important_Experiences = stripped.Protagonist.Important_Experiences.slice(-6);
    }
  }
  return stripped;
}

export function sanitizeHistoryForRealityPrompt(history: any[], limit = 10): Array<{ turn: number; choice?: string; narrative: string }> {
  if (!Array.isArray(history)) return [];
  const start = Math.max(0, history.length - limit);
  return history.slice(start).map((entry: any, idx: number) => ({
    turn: start + idx + 1,
    ...(entry?.choice ? { choice: String(entry.choice) } : {}),
    narrative: String(entry?.narrative || '').slice(0, 1500),
  }));
}

/**
 * Extracts distinctive multi-character event clauses from future/unvisited plot nodes,
 * outlines, or preset trajectories that did NOT appear in actual played history.
 */
export function buildForbiddenFuturePhrases(
  forbiddenSources: string[],
  actualCorpus: string
): string[] {
  const cleanCorpus = String(actualCorpus || '').replace(/\s+/g, '');
  const phrases = new Set<string>();

  for (const src of forbiddenSources || []) {
    if (!src || typeof src !== 'string') continue;
    const stripped = src
      .replace(/^[\d.\s、:：\[\]()（）-]+/, '')
      .replace(/【[^】]{1,20}】/g, ' ');
    const parts = stripped.split(/[，。！？；：\n\r、"'“”‘’]+/);
    for (const rawPart of parts) {
      const part = rawPart.trim();
      if (part.length < 7) continue;
      // Ignore generic structural headings
      if (/^(?:第[一二三四五六七八九十\d]+[章幕卷]|高密冲突|日常缓冲|核心事件|人物关系)/.test(part)) continue;
      const compact = part.replace(/\s+/g, '');
      if (compact.length < 7) continue;
      if (!cleanCorpus.includes(compact)) {
        phrases.add(compact.slice(0, 28));
      }
    }
  }
  return Array.from(phrases).slice(0, 120);
}

export function detectOutlineLeaks(candidateText: string, forbiddenPhrases: string[]): string[] {
  if (!candidateText || !forbiddenPhrases || forbiddenPhrases.length === 0) return [];
  const compactText = candidateText.replace(/\s+/g, '');
  const leaks: string[] = [];

  for (const phrase of forbiddenPhrases) {
    if (phrase.length < 7) continue;
    if (compactText.includes(phrase)) {
      leaks.push(phrase);
      continue;
    }
    // Check 7-char sliding substring overlap for long outline sentences
    if (phrase.length >= 12) {
      let matchedChunk = false;
      for (let i = 0; i <= phrase.length - 8; i += 4) {
        const chunk = phrase.slice(i, i + 8);
        if (compactText.includes(chunk)) {
          leaks.push(chunk);
          matchedChunk = true;
          break;
        }
      }
      if (matchedChunk && leaks.length >= 8) break;
    }
  }
  return Array.from(new Set(leaks));
}

export function detectUnconqueredFabrications(
  text: string,
  unconqueredNames: string[],
  conqueredCount: number
): string[] {
  if (!text) return [];
  const warnings: string[] = [];
  const conquestVerbs = /(?:成功攻略|已被攻略|收入后宫|彻底沦陷|深深爱上|确定恋爱关系|结为伴侣|步入婚姻|海誓山盟|以身相许|完全臣服)/;

  if (conqueredCount === 0 && conquestVerbs.test(text)) {
    warnings.push('实际未攻略任何角色，文本中出现了虚假攻略成功措辞');
  }

  const sentences = text.split(/[。！？\n]+/);
  for (const name of unconqueredNames || []) {
    if (!name) continue;
    for (const sentence of sentences) {
      if (sentence.includes(name) && conquestVerbs.test(sentence)) {
        warnings.push(`未攻略角色「${name}」被虚假描述为已攻略/沦陷`);
        break;
      }
    }
  }
  return Array.from(new Set(warnings));
}

export function filterBiographyUpdateHallucinations(
  updatedPartial: any,
  prevState: GameState,
  recentHistory: any[]
): any {
  if (!updatedPartial || typeof updatedPartial !== 'object') return {};
  let cleaned = JSON.parse(JSON.stringify(updatedPartial));
  if (Array.isArray(cleaned)) {
    const proItem = cleaned.find((x: any) => isSameAsProtagonist(x, prevState?.Protagonist));
    const charItems = cleaned.filter((x: any) => x && x.Name && !isSameAsProtagonist(x, prevState?.Protagonist));
    cleaned = {
      ...(proItem ? { Protagonist: proItem } : {}),
      Characters: charItems,
    };
  }

  const recentCorpus = sanitizeHistoryForRealityPrompt(recentHistory, 12)
    .map((h) => `${h.choice || ''} ${h.narrative}`)
    .join('\n');

  const currentIdx = Math.max(0, Number(prevState.Current_Plot_Index) || 0);
  const unvisitedPlots = Array.isArray(prevState.Main_Plot)
    ? prevState.Main_Plot.slice(currentIdx + 1)
    : [];
  const unvisitedEvents = [
    ...(Array.isArray(prevState.World_Events) ? prevState.World_Events : []),
    ...(Array.isArray(prevState.Abolished_Events) ? prevState.Abolished_Events : []),
  ].flatMap((ev) => [ev?.title || '', ev?.summary || '', ev?.foreshadowHint || '']);
  const trajectories = (prevState.Characters || []).flatMap((c) =>
    Array.isArray(c.Plot_Trajectory) ? c.Plot_Trajectory : []
  );
  const forbiddenPhrases = buildForbiddenFuturePhrases(
    [...unvisitedPlots, prevState.Plot_Outline || '', prevState.World_Lore || '', ...unvisitedEvents, ...trajectories],
    recentCorpus
  );

  const isLeakedExperience = (expText: string): boolean => {
    if (!expText || typeof expText !== 'string') return true;
    const leaks = detectOutlineLeaks(expText, forbiddenPhrases);
    return leaks.length > 0;
  };

  if (Array.isArray(cleaned.Characters)) {
    cleaned.Characters = cleaned.Characters
      .filter((nc: any) => nc && nc.Name && !isSameAsProtagonist(nc, prevState?.Protagonist))
      .map((nc: any) => {
        if (!nc || !nc.Name) return nc;
        const nameMentionedRecently = recentCorpus.includes(nc.Name);
        if (!nameMentionedRecently) {
          // Character never appeared in recent history: do NOT allow biography/experience rewrite
          const safeCopy = { Name: nc.Name };
          return safeCopy;
        }
        if (Array.isArray(nc.Important_Experiences)) {
          nc.Important_Experiences = nc.Important_Experiences.filter(
            (exp: any) => typeof exp === 'string' && !isLeakedExperience(exp)
          );
        }
        if (typeof nc.Bio === 'string' && detectOutlineLeaks(nc.Bio, forbiddenPhrases).length > 0) {
          delete nc.Bio;
        }
        return nc;
      })
      .filter((nc: any) => nc && Object.keys(nc).length > 1);
  }

  if (cleaned.Protagonist) {
    if (Array.isArray(cleaned.Protagonist.Important_Experiences)) {
      cleaned.Protagonist.Important_Experiences = cleaned.Protagonist.Important_Experiences.filter(
        (exp: any) => typeof exp === 'string' && !isLeakedExperience(exp)
      );
    }
    if (
      typeof cleaned.Protagonist.Bio === 'string' &&
      detectOutlineLeaks(cleaned.Protagonist.Bio, forbiddenPhrases).length > 0
    ) {
      delete cleaned.Protagonist.Bio;
    }
  }

  return cleaned;
}

export function computeObjectiveLoveScore(params: {
  playedTurns: number;
  totalCharacters: number;
  characters: SettlementCharacterInput[];
  aiScoreCandidate?: number;
  aiEvaluationCandidate?: string;
}): {
  score: number;
  baseScore: number;
  ceiling: number;
  conqueredCount: number;
  inProgressCount: number;
  unconqueredCount: number;
  evaluation: string;
} {
  const { playedTurns, totalCharacters, characters, aiScoreCandidate, aiEvaluationCandidate } = params;
  const list = Array.isArray(characters) ? characters : [];
  const conquered = list.filter((c) => c.status === 'conquered');
  const inProgress = list.filter((c) => c.status === 'in_progress');
  const unconquered = list.filter((c) => c.status === 'unconquered');

  if (playedTurns <= 0) {
    return {
      score: 0,
      baseScore: 0,
      ceiling: 0,
      conqueredCount: 0,
      inProgressCount: 0,
      unconqueredCount: list.length,
      evaluation: '尚未启程',
    };
  }

  // 1. Conquered heroines points (max 55)
  const expectedTarget = Math.max(1, Math.min(Math.max(1, totalCharacters), 3));
  let conqueredPoints = 0;
  if (conquered.length > 0) {
    const avgQuality =
      conquered.reduce((sum, c) => {
        const affPart = Math.min(100, Math.max(0, c.affection)) * 0.75;
        const deltaPart = Math.min(80, Math.max(0, c.affectionDelta)) * 0.35;
        const corrPart = Math.min(100, Math.max(0, c.corruption)) * 0.15;
        return sum + Math.min(100, affPart + deltaPart + corrPart);
      }, 0) / conquered.length;
    const countFactor = Math.min(1, conquered.length / expectedTarget);
    conqueredPoints = 55 * (0.55 * countFactor + 0.45 * (avgQuality / 100));
  }

  // 2. Genuine interaction progression points across all actively interacted characters (max 25)
  const activeProgressed = list.filter(
    (c) => c.interactionCount >= 1 && (c.affectionDelta > 0 || (c.corruptionDelta || 0) > 0)
  );
  const totalPositiveDelta = activeProgressed.reduce(
    (sum, c) => sum + Math.max(0, c.affectionDelta) + Math.max(0, (c.corruptionDelta || 0) * 0.5),
    0
  );
  const progressPoints = Math.min(25, totalPositiveDelta * 0.35 + activeProgressed.length * 2.5);

  // 3. Dialogue engagement points (max 10)
  const engagementPoints = Math.min(10, playedTurns * 0.8);

  const baseScore = Math.min(90, Math.round(conqueredPoints + progressPoints + engagementPoints));

  // Strict ceilings so short/no-conquest runs can NEVER inflate to 80+
  const maxDelta = list.reduce((m, c) => Math.max(m, c.affectionDelta || 0), 0);
  let ceiling = 100;
  if (playedTurns <= 2 && conquered.length === 0) {
    ceiling = 25;
  } else if (conquered.length === 0 && maxDelta < 20) {
    ceiling = 45;
  } else if (conquered.length === 0) {
    ceiling = 59;
  } else if (conquered.length === 1 && totalCharacters >= 2) {
    ceiling = 84;
  }

  let finalScore = baseScore;
  if (Number.isFinite(aiScoreCandidate)) {
    const minAllowed = Math.max(0, baseScore - 8);
    const maxAllowed = Math.min(ceiling, baseScore + 15);
    finalScore = Math.round(Math.min(maxAllowed, Math.max(minAllowed, Number(aiScoreCandidate))));
  } else {
    finalScore = Math.min(ceiling, baseScore);
  }
  finalScore = Math.max(0, Math.min(100, finalScore));

  // Calibrate evaluation label so a 15-point run never gets "后宫之王"
  let evaluation = (aiEvaluationCandidate || '').trim();
  const overstatedRegex = /(?:后宫之王|情圣|恋爱大师|魅魔之主|万花丛中|攻略大师|神级攻略|纯爱战神)/;
  if (!evaluation || (finalScore < 45 && overstatedRegex.test(evaluation))) {
    if (finalScore < 15) evaluation = '初识试探';
    else if (finalScore < 30) evaluation = '浅尝辄止';
    else if (finalScore < 45) evaluation = '渐入佳境';
    else if (finalScore < 60) evaluation = '情愫暗生';
    else if (finalScore < 80) evaluation = '稳步攻略';
    else evaluation = '情场高手';
  }

  return {
    score: finalScore,
    baseScore,
    ceiling,
    conqueredCount: conquered.length,
    inProgressCount: inProgress.length,
    unconqueredCount: unconquered.length,
    evaluation,
  };
}

export async function auditSettlementTextWithAI(params: {
  ai: GoogleGenAI;
  model: string;
  draftText: string;
  factualGroundTruth: string;
  forbiddenPhrases: string[];
  unconqueredNames: string[];
  conqueredCount: number;
  roleLabel: string;
  targetMaxChars?: number;
  signal?: AbortSignal;
}): Promise<{ auditedText: string; fixedIssues: string[] }> {
  const {
    ai,
    model,
    draftText,
    factualGroundTruth,
    forbiddenPhrases,
    unconqueredNames,
    conqueredCount,
    roleLabel,
    targetMaxChars,
    signal,
  } = params;

  const cleanDraft = String(draftText || '').trim();
  if (!cleanDraft) return { auditedText: '', fixedIssues: [] };

  const leaks = detectOutlineLeaks(cleanDraft, forbiddenPhrases);
  const conquestWarnings = detectUnconqueredFabrications(cleanDraft, unconqueredNames, conqueredCount);
  const cliches = detectAICliches(cleanDraft);

  const detectedProblems = [
    ...leaks.map((l) => `疑似剧透/抄写未发生大纲片段：「${l}」`),
    ...conquestWarnings,
    ...(cliches.length > 0 ? [`包含AI套话：${cliches.join('、')}`] : []),
  ];

  // Always run verification pass on substantive summaries to catch subtle semantic hallucinations
  const auditPrompt = `
你是 Galgame 结算系统的【反幻觉与事实核查审计官】。
待审核对象：${roleLabel}

【唯一允许采信的真实已发生历史与实测数据】
${factualGroundTruth.slice(0, 12000)}

${unconqueredNames.length > 0 ? `【明确未攻略/无互动角色名单（严禁写成已攻略或编造恋爱事件）】\n${unconqueredNames.join('、')}\n` : ''}
${detectedProblems.length > 0 ? `【程序预检已拦截到的疑似幻觉/大纲泄露问题（必须彻底修正！）】\n- ${detectedProblems.join('\n- ')}\n` : ''}

【待审核文本草稿】
"""
${cleanDraft}
"""

审计与修正铁律（MANDATORY）：
1. 逐句核对草稿中的每一件事件、见面、对话、告白、契约或关系进展，确认其在【真实已发生历史】中**确实发生过**。
2. **彻底删除或改写任何未发生的情节**：包括剧情大纲剧透、原著后续事件、角色背景预言、或AI为了凑字数脑补出来的互动。
3. **严格尊重攻略事实**：绝不允许将好感度变化极微或未互动的「未攻略角色」写成已攻略、沦陷或恋人；如果实际互动很少，就如实简明概括，宁短勿编！
4. 清除“不是……而是……”等AI套话。
${targetMaxChars ? `5. 输出篇幅控制在 ${targetMaxChars} 字以内。` : ''}
6. 直接输出修正后的纯文本正文（不要输出“审计完成”“已删除”等系统元说明）。
`;

  try {
    const resp = await ai.models.generateContent({
      model,
      contents: auditPrompt,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        maxOutputTokens: 4096,
      },
    });
    const fixed = (resp.text || '').trim();
    if (fixed && fixed.length >= 20) {
      return {
        auditedText: fixed,
        fixedIssues: detectedProblems,
      };
    }
  } catch (err: any) {
    if (signal?.aborted || err?.message === 'Aborted') throw err;
    console.warn('[SettlementAudit] Audit pass failed, applying deterministic fallback:', err?.message);
  }

  // Deterministic fallback if audit model call fails: strip sentences containing leaked outline phrases
  if (leaks.length > 0 || conquestWarnings.length > 0) {
    const sentences = cleanDraft.split(/([。！？\n]+)/);
    let kept = '';
    for (let i = 0; i < sentences.length; i += 2) {
      const s = sentences[i] || '';
      const delim = sentences[i + 1] || '';
      const compact = s.replace(/\s+/g, '');
      const hasLeak = leaks.some((l) => compact.includes(l));
      const hasBadConquest = detectUnconqueredFabrications(s, unconqueredNames, conqueredCount).length > 0;
      if (!hasLeak && !hasBadConquest) {
        kept += s + delim;
      }
    }
    return {
      auditedText: kept.trim() || '截至本次结算，仅保留已确认真实发生的历史互动记录。',
      fixedIssues: detectedProblems,
    };
  }

  return { auditedText: cleanDraft, fixedIssues: [] };
}
