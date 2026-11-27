import {
  GameState,
  WorldEventNode,
  WorldLocation,
} from '../types';

const ZH_DIGITS: Record<string, number> = {
  '零': 0, '〇': 0, '一': 1, '壹': 1, '二': 2, '贰': 2, '两': 2, '俩': 2,
  '三': 3, '叁': 3, '四': 4, '肆': 4, '五': 5, '伍': 5, '六': 6, '陆': 6,
  '七': 7, '柒': 7, '八': 8, '捌': 8, '九': 9, '玖': 9, '十': 10, '拾': 10,
};

export function parseZhCount(raw: string): number {
  const s = String(raw || '').trim();
  if (!s) return 0;
  if (/^\d+$/.test(s)) return parseInt(s, 10);
  if (s === '十' || s === '拾') return 10;
  if (s.includes('百')) {
    const [left, right] = s.split('百');
    const hundreds = left ? (ZH_DIGITS[left] || 1) : 1;
    const rem = right ? parseZhCount(right.replace(/^零/, '')) : 0;
    return hundreds * 100 + rem;
  }
  if (s.includes('十') || s.includes('拾')) {
    const parts = s.split(/[十拾]/);
    const tens = parts[0] ? (ZH_DIGITS[parts[0]] || 1) : 1;
    const ones = parts[1] ? (ZH_DIGITS[parts[1]] || 0) : 0;
    return tens * 10 + ones;
  }
  return ZH_DIGITS[s] ?? 0;
}

const WEEKDAY_CHAR_TO_NUM: Record<string, number> = {
  '日': 0, '天': 0,
  '一': 1, '二': 2, '三': 3, '四': 4, '五': 5, '六': 6,
};

const WEEKDAY_NAMES_ZH = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];

export function getStateCalendarInfo(state: Partial<GameState>): {
  day: number;
  year: number;
  month: number;
  dayOfMonth: number;
  weekdayIndex: number; // 0=Sun..6=Sat
  weekdayLabel: string;
} {
  const day = Math.max(1, Math.floor(Number(state.Day) || 1));
  if (
    typeof state.Year === 'number' &&
    typeof state.Month === 'number' &&
    typeof state.DayOfMonth === 'number'
  ) {
    const utc = new Date(Date.UTC(state.Year, state.Month - 1, state.DayOfMonth));
    const wd = utc.getUTCDay();
    return {
      day,
      year: utc.getUTCFullYear(),
      month: utc.getUTCMonth() + 1,
      dayOfMonth: utc.getUTCDate(),
      weekdayIndex: wd,
      weekdayLabel: WEEKDAY_NAMES_ZH[wd],
    };
  }
  // Fallback matches DEFAULT_START_YEAR=2025, MONTH=9, DAY=1 (2025-09-01 is Monday)
  const utc = new Date(Date.UTC(2025, 8, 1 + (day - 1)));
  const wd = utc.getUTCDay();
  return {
    day,
    year: utc.getUTCFullYear(),
    month: utc.getUTCMonth() + 1,
    dayOfMonth: utc.getUTCDate(),
    weekdayIndex: wd,
    weekdayLabel: WEEKDAY_NAMES_ZH[wd],
  };
}

export function getCalendarInfoForOffsetDay(
  state: Partial<GameState>,
  targetDay: number
): {
  day: number;
  year: number;
  month: number;
  dayOfMonth: number;
  weekdayIndex: number;
  weekdayLabel: string;
} {
  const base = getStateCalendarInfo(state);
  const delta = Math.floor(targetDay) - base.day;
  const utc = new Date(Date.UTC(base.year, base.month - 1, base.dayOfMonth + delta));
  const wd = utc.getUTCDay();
  return {
    day: Math.max(1, Math.floor(targetDay)),
    year: utc.getUTCFullYear(),
    month: utc.getUTCMonth() + 1,
    dayOfMonth: utc.getUTCDate(),
    weekdayIndex: wd,
    weekdayLabel: WEEKDAY_NAMES_ZH[wd],
  };
}

export interface ParsedClockMention {
  hour: number;
  minute: number;
  rawHour: number;
  periodLabel?: string;
  explicitClock: boolean;
  is24HourExplicit: boolean;
  periodWasExplicit: boolean;
}

export function parseClockMention(
  text: string,
  refHour: number = 8
): ParsedClockMention | null {
  const clean = String(text || '').trim();
  if (!clean) return null;

  const m = clean.match(
    /(凌晨|清晨|早上|早间|上午|中午|正午|下午|午后|傍晚|黄昏|晚上|今晚|今夜|明早|明晚|夜晚|夜间|深夜|半夜)?\s*(\d{1,2}|二十[一二三]|十[一二三四五六七八九]|[一二两三四五六七八九十零])\s*[点时:：]\s*(\d{1,2}|半|整|一刻|三刻|零[一二三四五六八九七]|[一二三四五]?十[一二三四五六七八九]?)?/
  );

  if (m) {
    const period = m[1] || '';
    const rawHourStr = m[2];
    const isZh = !/^\d+$/.test(rawHourStr);
    // Guard Chinese false positives like "有一点尴尬" / "那时候" / "八点钟" is valid
    const idx = m.index ?? 0;
    const prevChar = idx > 0 ? clean[idx - 1] : '';
    const afterChar = clean[idx + m[0].length] || '';
    const invalidZhPrefix = isZh && !period && !m[3] && /^(?:有|差|好|这|那|几|每|少|多|一)$/.test(prevChar);
    const invalidTimeSuffix = isZh && m[0].endsWith('时') && !period && !m[3];
    const invalidQuantifier = isZh && !period && !m[3] && /^[半天个份次下]/.test(afterChar);

    if (!invalidZhPrefix && !invalidTimeSuffix && !invalidQuantifier) {
      const rawHour = isZh ? parseZhCount(rawHourStr) : parseInt(rawHourStr, 10);
      if (Number.isFinite(rawHour) && rawHour >= 0 && rawHour <= 23) {
        let minute = 0;
        if (m[3] === '半') minute = 30;
        else if (m[3] === '一刻') minute = 15;
        else if (m[3] === '三刻') minute = 45;
        else if (m[3] === '整' || !m[3]) minute = 0;
        else if (/^\d+$/.test(m[3])) minute = Math.max(0, Math.min(59, parseInt(m[3], 10)));
        else minute = Math.max(0, Math.min(59, parseZhCount(m[3])));

        let hour = rawHour;
        const is24HourExplicit = rawHour >= 13 || rawHour === 0;
        const periodWasExplicit = Boolean(period);

        if (/下午|午后|傍晚|黄昏/.test(period) && hour >= 1 && hour <= 11) {
          hour += 12;
        } else if (/晚上|今晚|今夜|明晚|夜晚|夜间|深夜|半夜/.test(period) && hour >= 1 && hour <= 11) {
          hour += 12;
        } else if (/中午|正午/.test(period) && hour >= 1 && hour <= 4) {
          hour += 12;
        } else if (/凌晨/.test(period)) {
          if (hour === 12) hour = 0;
        } else if (!period && !is24HourExplicit && hour >= 1 && hour <= 6) {
          // Daytime / social appointments like "两点半画室见" -> 14:30 unless midnight explicitly mentioned
          if (refHour >= 5 || /(?:画室|见面|约|午|放学|茶|咖啡|图书馆|社团|网球|聊|谈|见|吃)/.test(clean)) {
            hour += 12;
          }
        }

        return {
          hour,
          minute,
          rawHour,
          periodLabel: period || undefined,
          explicitClock: true,
          is24HourExplicit,
          periodWasExplicit,
        };
      }
    }
  }

  // Fallback for period-only appointments like "星期三下午来画室"
  if (/(?:下午|午后)/.test(clean)) {
    return { hour: 14, minute: 30, rawHour: 14, periodLabel: '下午', explicitClock: false, is24HourExplicit: false, periodWasExplicit: true };
  }
  if (/(?:傍晚|黄昏|放学后)/.test(clean)) {
    return { hour: 17, minute: 30, rawHour: 17, periodLabel: '傍晚', explicitClock: false, is24HourExplicit: false, periodWasExplicit: true };
  }
  if (/(?:晚上|今晚|今夜|明晚|夜里)/.test(clean)) {
    return { hour: 19, minute: 30, rawHour: 19, periodLabel: '晚上', explicitClock: false, is24HourExplicit: false, periodWasExplicit: true };
  }
  if (/(?:中午|午间|午饭时)/.test(clean)) {
    return { hour: 12, minute: 30, rawHour: 12, periodLabel: '中午', explicitClock: false, is24HourExplicit: false, periodWasExplicit: true };
  }
  if (/(?:上午|早间|早上|明早|清晨)/.test(clean)) {
    return { hour: 9, minute: 30, rawHour: 9, periodLabel: '上午', explicitClock: false, is24HourExplicit: false, periodWasExplicit: true };
  }

  return null;
}

export type ExplicitDayKind =
  | 'explicit_weekday'
  | 'explicit_weekend'
  | 'explicit_date'
  | 'explicit_relative'
  | 'explicit_today'
  | 'none';

export interface ResolvedDayHint {
  targetDay: number;
  matchedDayPhrase?: string;
  weekdayLabel?: string;
  targetWeekdayIndex?: number;
  dayKind: ExplicitDayKind;
}

export function resolveTargetDayFromText(
  text: string,
  state: Partial<GameState>,
  targetHour?: number,
  targetMinute?: number,
  options?: { allowRollToNextWeek?: boolean }
): ResolvedDayHint | null {
  const clean = String(text || '').trim();
  const cal = getStateCalendarInfo(state);
  const curHour = Math.max(0, Math.min(23, Number(state.Hour) ?? 8));
  const curMin = Math.max(0, Math.min(59, Number(state.Minute) ?? 0));
  const allowRollToNextWeek = options?.allowRollToNextWeek !== false;

  // 1. Explicit weekday mention: 下周三 / 星期三 / 周三 / 礼拜三 / 本周三
  const wdMatch = clean.match(/(下个?|下下个?|这|本)?(?:星期|周|礼拜)([一二三四五六日天])/);
  if (wdMatch) {
    const prefix = wdMatch[1] || '';
    const targetWd = WEEKDAY_CHAR_TO_NUM[wdMatch[2]];
    if (targetWd !== undefined) {
      let diff = (targetWd - cal.weekdayIndex + 7) % 7;
      if (prefix.startsWith('下下')) {
        const daysToNextMon = (8 - cal.weekdayIndex) % 7 || 7;
        const offsetFromMon = (targetWd + 6) % 7;
        diff = daysToNextMon + offsetFromMon + 7;
      } else if (prefix.startsWith('下')) {
        // "下周三": Monday-based next calendar week
        const daysToNextMon = (8 - cal.weekdayIndex) % 7 || 7;
        const offsetFromMon = (targetWd + 6) % 7; // Mon=0..Sun=6
        diff = daysToNextMon + offsetFromMon;
      } else if (diff === 0) {
        // Same weekday mentioned without "下" (e.g., today is Wednesday and text mentions "星期三两点半").
        // NEVER silently teleport a bare same-weekday past time into next week (+7); only explicit "下周X" targets next week!
        // Keep diff = 0 so resolveNearestAppointmentDateTime can check evening today (for ambiguous 6..11) or reject past same-day times.
        diff = 0;
      }
      return {
        targetDay: cal.day + diff,
        matchedDayPhrase: wdMatch[0],
        weekdayLabel: WEEKDAY_NAMES_ZH[targetWd],
        targetWeekdayIndex: targetWd,
        dayKind: 'explicit_weekday',
      };
    }
  }

  // 2. Weekend mention
  const weekendMatch = clean.match(/(下个?|这|本)?周末/);
  if (weekendMatch) {
    const isNext = Boolean(weekendMatch[1]?.startsWith('下'));
    let diff = (6 - cal.weekdayIndex + 7) % 7;
    if (
      diff === 0 &&
      allowRollToNextWeek &&
      targetHour !== undefined &&
      targetHour * 60 + (targetMinute ?? 0) <= curHour * 60 + curMin
    ) {
      diff = 7;
    }
    if (isNext && cal.weekdayIndex < 6) diff += 7;
    return {
      targetDay: cal.day + diff,
      matchedDayPhrase: weekendMatch[0],
      weekdayLabel: '星期六',
      targetWeekdayIndex: 6,
      dayKind: 'explicit_weekend',
    };
  }

  // 3. Explicit Month/Day date (e.g., 9月12日)
  const dateMatch = clean.match(/(\d{1,2})\s*月\s*(\d{1,2})\s*[日号]/);
  if (dateMatch) {
    const m = Math.max(1, Math.min(12, parseInt(dateMatch[1], 10)));
    const d = Math.max(1, Math.min(31, parseInt(dateMatch[2], 10)));
    let targetYear = cal.year;
    let targetUtc = Date.UTC(targetYear, m - 1, d);
    const curUtc = Date.UTC(cal.year, cal.month - 1, cal.dayOfMonth);
    if (targetUtc < curUtc) {
      targetYear += 1;
      targetUtc = Date.UTC(targetYear, m - 1, d);
    }
    const diffDays = Math.round((targetUtc - curUtc) / 86400000);
    if (diffDays >= 0 && diffDays <= 365) {
      const targetWd = new Date(targetUtc).getUTCDay();
      return {
        targetDay: cal.day + diffDays,
        matchedDayPhrase: dateMatch[0],
        weekdayLabel: WEEKDAY_NAMES_ZH[targetWd],
        targetWeekdayIndex: targetWd,
        dayKind: 'explicit_date',
      };
    }
  }

  // 4. Relative day phrases
  const nDaysMatch = clean.match(/([一二两三四五六七八九十\d]{1,3})\s*天(?:后|之后|以后)/);
  if (nDaysMatch) {
    const n = parseZhCount(nDaysMatch[1]);
    if (n >= 1 && n <= 90) {
      const targetWd = (cal.weekdayIndex + n) % 7;
      return {
        targetDay: cal.day + n,
        matchedDayPhrase: nDaysMatch[0],
        weekdayLabel: WEEKDAY_NAMES_ZH[targetWd],
        targetWeekdayIndex: targetWd,
        dayKind: 'explicit_relative',
      };
    }
  }
  if (/大后天/.test(clean)) {
    const wd = (cal.weekdayIndex + 3) % 7;
    return { targetDay: cal.day + 3, matchedDayPhrase: '大后天', weekdayLabel: WEEKDAY_NAMES_ZH[wd], targetWeekdayIndex: wd, dayKind: 'explicit_relative' };
  }
  if (/后天/.test(clean)) {
    const wd = (cal.weekdayIndex + 2) % 7;
    return { targetDay: cal.day + 2, matchedDayPhrase: '后天', weekdayLabel: WEEKDAY_NAMES_ZH[wd], targetWeekdayIndex: wd, dayKind: 'explicit_relative' };
  }
  if (/明天|明日|次日|明早|明晚/.test(clean)) {
    const wd = (cal.weekdayIndex + 1) % 7;
    return { targetDay: cal.day + 1, matchedDayPhrase: '明天', weekdayLabel: WEEKDAY_NAMES_ZH[wd], targetWeekdayIndex: wd, dayKind: 'explicit_relative' };
  }
  if (/今天|今日|今晚|今夜|今早|今午/.test(clean)) {
    return {
      targetDay: cal.day,
      matchedDayPhrase: '今天',
      weekdayLabel: cal.weekdayLabel,
      targetWeekdayIndex: cal.weekdayIndex,
      dayKind: 'explicit_today',
    };
  }

  return null;
}

export interface ResolvedNearestDateTime {
  targetDay: number;
  hour: number;
  minute: number;
  weekdayLabel: string;
  explicitClock: boolean;
  dayKind: ExplicitDayKind;
  matchedDayPhrase?: string;
}

/**
 * Resolves an appointment date & clock following strict nearest-future semantics:
 * - Same-day future times ARE allowed (e.g. at 06:00 saying "8点" -> today 08:00).
 * - Same-day past times with explicit "今天" are rejected (cannot schedule in the past today).
 * - When no day is specified, picks the NEAREST future occurrence:
 *   - Fri 12:00 + "8点" -> Fri 20:00 (same day evening 8pm!)
 *   - Fri 12:00 + "上午九点" -> Sat 09:00 (tomorrow 9am!)
 *   - Fri 12:00 + "周日上午10点" -> this Sunday 10:00
 *   - Fri 12:00 + "周二两点" -> next Tuesday 14:00
 */
export function resolveNearestAppointmentDateTime(
  text: string,
  state: Partial<GameState>,
  options?: { allowPastSameDay?: boolean }
): ResolvedNearestDateTime | null {
  const clean = String(text || '').trim();
  if (!clean) return null;

  const cal = getStateCalendarInfo(state);
  const curDay = cal.day;
  const curHour = Math.max(0, Math.min(23, Number(state.Hour) ?? 8));
  const curMin = Math.max(0, Math.min(59, Number(state.Minute) ?? 0));
  const curMinTotal = curHour * 60 + curMin;

  // Handle relative hour/minute offsets like "两小时后" / "一小时后" / "半小时后" / "三十分钟后"
  const relHourMatch = clean.match(/([一二两三四五六\d])\s*个?小时(?:后|之后|以后)/);
  const relHalfHour = /半个?小时(?:后|之后|以后)/.test(clean);
  const relMinMatch = clean.match(/(\d{1,3}|[一二两三四五六]十?)\s*分钟(?:后|之后|以后)/);
  if (relHourMatch || relHalfHour || relMinMatch) {
    let addMin = 0;
    if (relHourMatch) addMin += parseZhCount(relHourMatch[1]) * 60;
    if (relHalfHour) addMin += 30;
    if (relMinMatch) addMin += parseZhCount(relMinMatch[1]);
    if (addMin >= 10 && addMin <= 720) {
      const total = curMinTotal + addMin;
      const dayAdd = Math.floor(total / 1440);
      const rem = total % 1440;
      const targetDay = curDay + dayAdd;
      const tCal = getCalendarInfoForOffsetDay(state, targetDay);
      return {
        targetDay,
        hour: Math.floor(rem / 60),
        minute: rem % 60,
        weekdayLabel: tCal.weekdayLabel,
        explicitClock: true,
        dayKind: dayAdd === 0 ? 'explicit_today' : 'explicit_relative',
      };
    }
  }

  const parsedClock = parseClockMention(clean, curHour);
  if (!parsedClock) return null;

  // First inspect explicit day cue without rolling
  const dayHintRaw = resolveTargetDayFromText(clean, state, undefined, undefined, { allowRollToNextWeek: false });
  const dayKind: ExplicitDayKind = dayHintRaw?.dayKind ?? 'none';

  // Case 1: Explicit day OTHER than today (weekday / weekend / date / tomorrow / N days later)
  if (dayHintRaw && dayKind !== 'explicit_today') {
    let hour = parsedClock.hour;
    const minute = parsedClock.minute;
    // Evening context cue for ambiguous 6..11 without period on a future day
    if (!parsedClock.periodWasExplicit && !parsedClock.is24HourExplicit && parsedClock.rawHour >= 6 && parsedClock.rawHour <= 11) {
      if (/(?:晚饭|晚餐|晚宴|夜宵|酒吧|夜景|看星星|夜市|晚会)/.test(clean)) {
        hour = parsedClock.rawHour + 12;
      } else {
        hour = parsedClock.rawHour;
      }
    }
    // Re-evaluate if the named weekday IS today
    let targetDay = dayHintRaw.targetDay;
    if (targetDay === curDay && !options?.allowPastSameDay) {
      const targetTotal = hour * 60 + minute;
      if (targetTotal <= curMinTotal) {
        // If ambiguous 6..11 without period, check evening today FIRST (e.g. Wed 10:00 + "周三8点" -> Wed 20:00)
        if (
          !parsedClock.periodWasExplicit &&
          !parsedClock.is24HourExplicit &&
          parsedClock.rawHour >= 6 &&
          parsedClock.rawHour <= 11 &&
          (parsedClock.rawHour + 12) * 60 + minute > curMinTotal
        ) {
          hour = parsedClock.rawHour + 12;
        } else {
          // NEVER silently teleport a bare same-weekday past time (e.g. Wed 16:00 recalling "星期三两点半") to next week (+7)!
          // Only explicit "下周三" (already handled with diff=7 in resolveTargetDayFromText) schedules next week.
          return null;
        }
      }
    }
    const tCal = getCalendarInfoForOffsetDay(state, targetDay);
    return {
      targetDay,
      hour,
      minute,
      weekdayLabel: tCal.weekdayLabel,
      explicitClock: parsedClock.explicitClock,
      dayKind,
      matchedDayPhrase: dayHintRaw.matchedDayPhrase,
    };
  }

  // Case 2: Explicit "今天" OR no day specified (nearest-future rule!)
  const isExplicitToday = dayKind === 'explicit_today';
  const minute = parsedClock.minute;

  // Subcase 2A: Period was explicit (e.g. "上午九点", "下午3点", "晚上8点") OR 24h explicit (e.g. "20:00")
  if (parsedClock.periodWasExplicit || parsedClock.is24HourExplicit) {
    const hour = parsedClock.hour;
    const totalMin = hour * 60 + minute;
    if (totalMin > curMinTotal || options?.allowPastSameDay) {
      return {
        targetDay: curDay,
        hour,
        minute,
        weekdayLabel: cal.weekdayLabel,
        explicitClock: parsedClock.explicitClock,
        dayKind: isExplicitToday ? 'explicit_today' : 'none',
        matchedDayPhrase: dayHintRaw?.matchedDayPhrase,
      };
    }
    // Already passed today:
    if (isExplicitToday) {
      // Explicit "今天上午9点" when it's already 12:00 -> cannot schedule past appointment today
      return null;
    }
    // No explicit day -> nearest future occurrence is TOMORROW at that exact hour (e.g. Fri 12:00 + "上午九点" -> Sat 09:00)!
    const nextDay = curDay + 1;
    const nextCal = getCalendarInfoForOffsetDay(state, nextDay);
    return {
      targetDay: nextDay,
      hour,
      minute,
      weekdayLabel: nextCal.weekdayLabel,
      explicitClock: parsedClock.explicitClock,
      dayKind: 'none',
    };
  }

  // Subcase 2B: NO explicit period and 1 <= rawHour <= 12 (e.g. "8点", "两点", "10点半")
  const rH = parsedClock.rawHour;
  if (rH >= 6 && rH <= 11) {
    const amMin = rH * 60 + minute;
    const pmHour = rH + 12;
    const pmMin = pmHour * 60 + minute;
    const eveningHint = /(?:晚饭|晚餐|晚宴|夜宵|酒吧|夜景|晚会|晚上)/.test(clean);

    if (!eveningHint && amMin > curMinTotal) {
      // e.g. 06:00 + "8点" -> today 08:00
      return {
        targetDay: curDay,
        hour: rH,
        minute,
        weekdayLabel: cal.weekdayLabel,
        explicitClock: true,
        dayKind,
      };
    }
    if (pmMin > curMinTotal) {
      // e.g. Fri 12:00 + "8点" -> Fri 20:00 (nearest future occurrence!)
      return {
        targetDay: curDay,
        hour: pmHour,
        minute,
        weekdayLabel: cal.weekdayLabel,
        explicitClock: true,
        dayKind,
      };
    }
    // Both AM & PM passed today (e.g. 21:00 + "8点")
    if (isExplicitToday && !options?.allowPastSameDay) return null;
    const nextDay = curDay + 1;
    const nextCal = getCalendarInfoForOffsetDay(state, nextDay);
    return {
      targetDay: nextDay,
      hour: eveningHint ? pmHour : rH,
      minute,
      weekdayLabel: nextCal.weekdayLabel,
      explicitClock: true,
      dayKind: 'none',
    };
  }

  // rH in 1..5 (without 凌晨 -> social daytime 13:00..17:00) or rH === 12 (12:00 noon)
  const socialHour = rH >= 1 && rH <= 5 ? rH + 12 : rH;
  const socialMin = socialHour * 60 + minute;
  if (socialMin > curMinTotal || options?.allowPastSameDay) {
    return {
      targetDay: curDay,
      hour: socialHour,
      minute,
      weekdayLabel: cal.weekdayLabel,
      explicitClock: true,
      dayKind,
    };
  }
  if (isExplicitToday) return null;
  const nextDay = curDay + 1;
  const nextCal = getCalendarInfoForOffsetDay(state, nextDay);
  return {
    targetDay: nextDay,
    hour: socialHour,
    minute,
    weekdayLabel: nextCal.weekdayLabel,
    explicitClock: true,
    dayKind: 'none',
  };
}

/**
 * Reconciles AI-generated dynamic event conditions ONLY when minDay/maxDay is missing
 * or genuinely misaligned with a named weekday.
 * CRITICAL GUARD: NEVER teleports an already-scheduled event whose minDay already matches
 * its named weekday into next week just because the current clock has passed its hour!
 */
export function reconcileDynamicEventDayAndClock(
  ev: WorldEventNode,
  state: Partial<GameState>,
  options?: { isExistingEvent?: boolean }
): WorldEventNode {
  const fullText = `${ev.timeWindowText || ''} ${ev.title || ''} ${ev.summary || ''}`;
  const isAppt = ev.eventArchetype === 'appointment' || /邀约|邀请|约好|约定|约在|见面|赴约|画室/.test(fullText);
  if (!isAppt) return ev;

  const isExisting = Boolean(options?.isExistingEvent);
  const curDay = Math.max(1, Number(state.Day) || 1);
  const curHour = Math.max(0, Math.min(23, Number(state.Hour) ?? 8));

  const nextCond = { ...(ev.conditions || {}) };
  let updated = false;

  // Never hide spoken appointments
  let hiddenUntilReady = ev.hiddenUntilReady;
  if (ev.eventArchetype === 'appointment' && hiddenUntilReady) {
    hiddenUntilReady = false;
    updated = true;
  }

  // Check if event ALREADY has an explicit scheduled day that matches its mentioned weekday/date
  const existingDay = nextCond.minDay ?? nextCond.maxDay;
  const explicitDayNoRoll = resolveTargetDayFromText(fullText, state, undefined, undefined, { allowRollToNextWeek: false });
  const existingDayAlreadyMatchesWeekday =
    existingDay !== undefined &&
    explicitDayNoRoll?.targetWeekdayIndex !== undefined &&
    getCalendarInfoForOffsetDay(state, existingDay).weekdayIndex === explicitDayNoRoll.targetWeekdayIndex;

  // If this is an already-existing event (or already scheduled on a past day), DO NOT roll it into a future day/week!
  if ((isExisting && existingDay !== undefined) || (existingDay !== undefined && existingDay < curDay)) {
    const parsedClock = parseClockMention(fullText, curHour);
    if (parsedClock?.explicitClock && nextCond.scheduledHour === undefined) {
      nextCond.scheduledHour = parsedClock.hour;
      nextCond.scheduledMinute = parsedClock.minute;
      updated = true;
    }
    if (!updated) return ev;
    return {
      ...ev,
      hiddenUntilReady,
      conditions: nextCond,
    };
  }

  // Never project past-tense / already-completed narration onto a future day
  const looksPastTense = PAST_OR_COMPLETED_TENSE_REGEX.test(fullText) && !/(?:明天|明日|后天|大后天|下个?(?:星期|周|礼拜))/.test(fullText);

  // For newly created events (or events missing minDay/maxDay), resolve nearest future date & clock
  const nearest = looksPastTense ? null : resolveNearestAppointmentDateTime(fullText, state);
  const parsedClock = parseClockMention(fullText, curHour);

  if (nearest && !existingDayAlreadyMatchesWeekday) {
    if (
      nextCond.minDay === undefined ||
      nextCond.maxDay === undefined ||
      // Only fix a brand-new event whose AI maxDay was wrongly clamped to curDay when weekday clearly targets a future day
      (!isExisting && nearest.targetDay > curDay && nextCond.maxDay < nearest.targetDay && existingDay === curDay)
    ) {
      nextCond.minDay = nearest.targetDay;
      nextCond.maxDay = nearest.targetDay;
      updated = true;
    }
  }

  const resolvedHour = nearest?.hour ?? parsedClock?.hour;
  const resolvedMin = nearest?.minute ?? parsedClock?.minute ?? 0;
  const hasExplicitClock = Boolean(nearest?.explicitClock || parsedClock?.explicitClock);

  if (hasExplicitClock && resolvedHour !== undefined) {
    const targetMinTotal = resolvedHour * 60 + resolvedMin;
    if (nextCond.scheduledHour === undefined) {
      nextCond.scheduledHour = resolvedHour;
      nextCond.scheduledMinute = resolvedMin;
      updated = true;
    }
    if (nextCond.startHour === undefined) {
      const startTotal = Math.max(0, targetMinTotal - 20);
      nextCond.startHour = Math.floor(startTotal / 60);
      nextCond.startMinute = startTotal % 60;
      updated = true;
    }
    if (nextCond.dueHour === undefined || nextCond.dueHour * 60 + (nextCond.dueMinute ?? 0) < targetMinTotal) {
      const dueTotal = Math.min(23 * 60 + 55, targetMinTotal + 30);
      nextCond.dueHour = Math.floor(dueTotal / 60);
      nextCond.dueMinute = dueTotal % 60;
      updated = true;
    }
  }

  if (!updated) return ev;

  const finalDay = nextCond.minDay ?? nextCond.maxDay;
  const finalCal = finalDay !== undefined ? getCalendarInfoForOffsetDay(state, finalDay) : undefined;
  const exactH = nextCond.scheduledHour ?? resolvedHour ?? nextCond.dueHour;
  const exactM = nextCond.scheduledMinute ?? resolvedMin ?? nextCond.dueMinute ?? 0;
  const hh = exactH !== undefined ? String(exactH).padStart(2, '0') : undefined;
  const mm = String(exactM).padStart(2, '0');
  const dayLabel = finalDay && finalCal ? `第${finalDay}天(${finalCal.weekdayLabel})` : '';
  const repairedWindowText =
    ev.timeWindowText && !/^\s*第\d+天\s*$/.test(ev.timeWindowText)
      ? ev.timeWindowText
      : (dayLabel && hh ? `${dayLabel} ${hh}:${mm}` : ev.timeWindowText);

  return {
    ...ev,
    hiddenUntilReady,
    status: ev.status === 'latent' ? 'foreshadowed' : ev.status,
    timeWindowText: repairedWindowText || ev.timeWindowText,
    conditions: nextCond,
  };
}

const INVITATION_CUE_REGEX =
  /(?:约好|约定|约在|定在|约了|约个|邀约|邀请|相约|赴约|不见不散|准时到|准时来|别忘了|记得来|记得去|说定了|一言为定|就这么定了|到时见|到时候见|回头见|老地方见|等你|等我|见面|见一面|会面|碰头|碰面|出来见|聚一聚|一起去|一起吃|请你吃|请你喝|陪我去|陪你去|来找我|去找你|过来找我|来我这|有空吗|方便吗|能不能见|聊聊吧|谈谈吧|面谈|去打(?:网球|羽毛球|篮球))/;

const PAST_OR_COMPLETED_TENSE_REGEX =
  /(?:刚才|刚刚|方才|此前|之前|已经|早已|刚结束|结束了|刚回来|刚从|聊完|见完|赴约完|逛完|吃完|喝完|画完|昨天|前天|那天|上次|曾经|原本|本来|那时|当时|回忆|想起|刚刚在|刚在|已经去过|如约|准时到达|已经到了|刚散场|散场了|结束了刚才|刚刚结束|上一场|刚才的|昨天的|前天的)/;

const NEGATIVE_CANCEL_REGEX =
  /(?:取消了|先取消|作罢了|不去了|改天再说|算了|没去成|已经结束了|刚才在|昨天|上周|前天)/;

const REFUSAL_REPLY_REGEX =
  /(?:不行|没空|没时间|去不了|走不开|实在抽不出|抱歉.*(?:不行|没空|去不了|不能)|算了(?:吧)?.*(?:别|不)约|婉拒|拒绝了|还是改天吧|下次再约吧)/;

const AGREEMENT_REPLY_REGEX =
  /(?:好的|好呀|好啊|行|可以|没问题|一言为定|说定了|那就|不见不散|准时|等你|到时见|到时候见|没关系|理解|没事|改到|推迟|延后|先取消|取消吧|那就改|就这么定|嗯[，。！~]?|OK|ok|收到)/;

const RESCHEDULE_CUE_REGEX =
  /(?:推迟|延后|往后推|挪到|改到|改为|改成|调整到|换个时间|换到|晚点见|晚一点|提前到|提早到)/;

const CANCEL_APPT_CUE_REGEX =
  /(?:取消(?:今天|明天|这[次个]|原定|那个|我们)?的?(?:约会|约定|见面|邀约|饭局|计划)?|(?:约会|约定|见面|邀约).{0,8}(?:先取消|取消吧|取消了|作罢|算了)|今天有事.{0,12}(?:去不了|赴不了约|先取消)|临时有事.{0,12}(?:取消|不去了|改天))/;

const VENUE_NOUN_REGEX =
  /(?:在|去|到|来|往|回|进)?([^\s，。、“”"':：!！？?点分半在去到来往回进出找记想约要会能可得]{0,8}(?:画室|美术室|艺术室|工作室|画廊|琴房|音乐室|社团活动室|社团教室|网球场|羽毛球场|篮球场|球场|图书馆|自习室|实验楼|实验室|教室|办公室|天台|操场|食堂|餐厅|咖啡馆|咖啡店|奶茶店|茶室|茶馆|会所|酒店|包厢|宴会厅|别墅|公寓|商场|游乐园|公园|医院|学校|校门|书房|客厅|花园|宿舍|凉亭|湖边))/;

const ACTIVITY_NOUN_REGEX =
  /(画画|写生|指导作画|打网球|打羽毛球|打篮球|喝咖啡|喝奶茶|喝茶|吃午饭|吃晚饭|吃饭|看电影|逛街|参加晚宴|赴宴|散步|补习|排练|练习|参观|聊聊天|聊聊|谈谈|面谈|对话|谈事|约会|见面|赴约)/;

const CORE_VENUE_KEYWORDS = [
  '画室', '美术室', '工作室', '画廊', '琴房', '音乐室', '社团活动室', '网球场', '羽毛球场', '篮球场', '球场',
  '图书馆', '自习室', '实验楼', '实验室', '教室', '办公室', '天台', '操场', '食堂', '餐厅',
  '咖啡馆', '咖啡店', '咖啡厅', '奶茶店', '茶室', '茶馆', '会所', '酒店', '包厢', '宴会厅',
  '别墅', '公寓', '商场', '游乐园', '公园', '医院', '校门', '书房', '客厅', '花园', '宿舍', '凉亭', '湖边',
];

export function extractCoreVenueTag(location?: string): string {
  const s = String(location || '').trim();
  if (!s) return '';
  for (const kw of CORE_VENUE_KEYWORDS) {
    if (s.includes(kw)) return kw;
  }
  return normNameKey(s);
}

const GENERIC_PURPOSE_NOISE = new Set([
  '约定', '赴约', '见面', '邀约', '对话', '主角', '对方', '今天', '明天', '后天', '下午', '上午', '晚上', '中午',
  '星期', '礼拜', '准时', '按约', '时间', '地点', '原因', '目的', '事情', '一下', '一起', '这里', '那里', '我们',
  '你们', '他们', '可以', '好的', '没问', '问题', '记得', '不要', '别忘', '好感', '失约', '离开', '推进', '关系',
]);

function extractPurposeTokens(text?: string): Set<string> {
  const clean = String(text || '')
    .replace(/【约定赴约】|第\d+天(?:\([^)]+\))?|\d{1,2}:\d{2}/g, ' ')
    .replace(/[（(][^）)]*改期[^）)]*[）)]/g, ' ')
    .replace(/[^\u4e00-\u9fa5]/g, '');
  const tokens = new Set<string>();
  for (let i = 0; i <= clean.length - 2; i++) {
    const bi = clean.slice(i, i + 2);
    if (!GENERIC_PURPOSE_NOISE.has(bi)) {
      tokens.add(bi);
    }
  }
  return tokens;
}

export function extractAppointmentReasonAndPurpose(params: {
  rawClause?: string;
  explicitReason?: string;
  partnerName: string;
  place: string;
  actionLabel: string;
}): string {
  const { rawClause = '', explicitReason = '', partnerName, place, actionLabel } = params;
  const trimmedExplicit = String(explicitReason || '').trim().replace(/^赴约原因[\/／]?目的[:：]?\s*/, '');
  if (trimmedExplicit.length >= 4) {
    return trimmedExplicit.slice(0, 80);
  }

  const clause = String(rawClause || '')
    .replace(/["“”'‘’「」『』]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  // Look for explicit purpose phrases ("为了...", "顺便...", "关于...", "聊聊...", "谈谈...", "讨论...", "商量...", "看看...", "指导...", "教你...", "一起...")
  const purposeMatch = clause.match(
    /(?:为了|顺便|想跟你|想和你|要跟你|要和你|专门|关于|聊聊|谈谈|商量|讨论|研究|指导|教你|陪你|请你|给你看|带你去|一起去|一起)([^，。！？!?]{3,36})/
  );
  if (purposeMatch) {
    const snippet = purposeMatch[0]
      .replace(/(?:(?:下个?|这|本)?(?:星期|周|礼拜)[一二三四五六日天]|今天|明天|后天|上午|下午|中午|晚上|傍晚|\d{1,2}[点时:：]\d{0,2}[半整]?|[一二两三四五六七八九十]+点半?)/g, '')
      .replace(/\s+/g, '')
      .trim();
    if (snippet.length >= 4) {
      return `与${partnerName}在「${place}」${snippet.slice(0, 48)}`;
    }
  }

  const cleanSnippet = clause
    .replace(/(?:(?:下个?|这|本)?(?:星期|周|礼拜)[一二三四五六日天]|今天|明天|后天|上午|下午|中午|晚上|傍晚|\d{1,2}[点时:：]\d{0,2}[半整]?|[一二两三四五六七八九十]+点半?)/g, '')
    .replace(/(?:好的|好呀|好啊|没问题|一言为定|不见不散|那就这么定了|到时候见|到时见|准时到|别忘了)/g, '')
    .replace(/^[，。、：:；;！？!?\s]+|[，。、：:；;！？!?\s]+$/g, '')
    .slice(0, 48);

  if (cleanSnippet.length >= 6) {
    return `因对话约定（${cleanSnippet}）前往「${place}」与${partnerName}${actionLabel}`;
  }

  return `应约前往「${place}」与${partnerName}${actionLabel === '画室邀约' ? '相聚作画与交流' : actionLabel}`;
}

function normNameKey(s: string): string {
  return String(s || '')
    .trim()
    .replace(/[\s·•・()（）「」『』【】\[\]'"“”]/g, '')
    .toLowerCase();
}

function findMatchingLocationInState(
  clause: string,
  worldLocations?: WorldLocation[]
): string | undefined {
  if (!Array.isArray(worldLocations) || worldLocations.length === 0) return undefined;
  let best: WorldLocation | undefined;
  let bestLen = 0;
  for (const loc of worldLocations) {
    if (!loc?.name) continue;
    const candidates = [loc.name, ...(loc.aliases || [])].filter(Boolean);
    for (const cname of candidates) {
      if (cname.length >= 2 && clause.includes(cname) && cname.length > bestLen) {
        best = loc;
        bestLen = cname.length;
      }
    }
  }
  return best?.name;
}

function findPartnerForClause(
  windowText: string,
  state: Partial<GameState>,
  explicitPartnerName?: string
): string | undefined {
  const allCandidates = [
    ...(state.Characters || []).filter((c) => c && c.Status !== 'Dead' && !c.IsDead),
    ...(state.SecondaryCharacters || []).filter((s) => s && s.Status !== 'Dead' && !s.IsDead),
  ];

  // Prefer matching character name/alias appearing closest to the clause
  let lastMatched: string | undefined;
  let lastPos = -1;
  for (const ch of allCandidates) {
    const names = [ch.Name, ...(ch.Aliases || [])].filter((x) => x && x.length >= 2);
    for (const nm of names) {
      const idx = windowText.lastIndexOf(nm);
      if (idx >= 0 && idx >= lastPos) {
        lastPos = idx;
        lastMatched = ch.Name;
      }
    }
  }
  if (lastMatched) return lastMatched;

  if (explicitPartnerName) {
    const hit = allCandidates.find(
      (c) =>
        normNameKey(c.Name) === normNameKey(explicitPartnerName) ||
        (c.Aliases || []).some((a) => normNameKey(a) === normNameKey(explicitPartnerName))
    );
    return hit?.Name || explicitPartnerName;
  }

  // Fallback if only 1 character is currently Active/Busy in scene
  const onlineChars = (state.Characters || []).filter(
    (c) => c && c.Status !== 'Offline' && c.Status !== 'Dead' && !c.IsDead
  );
  if (onlineChars.length === 1) return onlineChars[0].Name;

  return undefined;
}

function buildAppointmentEventNode(params: {
  state: Partial<GameState>;
  targetDay: number;
  hour: number;
  minute: number;
  partnerName: string;
  place: string;
  actionLabel: string;
  reasonOrPurpose?: string;
  rawClause?: string;
  customTitle?: string;
  customSummary?: string;
  existingId?: string;
}): WorldEventNode {
  const {
    state,
    targetDay,
    hour,
    minute,
    partnerName,
    place,
    actionLabel,
    reasonOrPurpose,
    rawClause,
    customTitle,
    customSummary,
    existingId,
  } = params;
  const calInfo = getCalendarInfoForOffsetDay(state, targetDay);
  const weekdayLbl = calInfo.weekdayLabel;
  const hh = String(hour).padStart(2, '0');
  const mm = String(minute).padStart(2, '0');
  const exactMinTotal = hour * 60 + minute;
  const startTotal = Math.max(0, exactMinTotal - 20);
  const dueTotal = Math.min(23 * 60 + 55, exactMinTotal + 30);
  const startH = Math.floor(startTotal / 60);
  const startM = startTotal % 60;
  const dueH = Math.floor(dueTotal / 60);
  const dueM = dueTotal % 60;

  const titlePrefix = /画室/.test(place) && actionLabel === '画室邀约' ? '画室邀约' : actionLabel;
  const dayTagText = `第${targetDay}天(${weekdayLbl})`;
  const finalTitle = customTitle
    ? (customTitle.includes(hh) ? customTitle : `【约定赴约】${dayTagText} ${hh}:${mm} ${customTitle.replace(/^【约定赴约】\s*/, '')}`)
    : `【约定赴约】${dayTagText} ${hh}:${mm} 与${partnerName}·${titlePrefix}`;

  const concretePurpose = extractAppointmentReasonAndPurpose({
    rawClause,
    explicitReason: reasonOrPurpose,
    partnerName,
    place,
    actionLabel: titlePrefix,
  });

  return {
    id: existingId || `evt_promise_d${targetDay}_${hh}${mm}_${normNameKey(partnerName).slice(0, 6)}`,
    title: finalTitle,
    category: 'character_arc',
    scale: 'small',
    eventArchetype: 'appointment',
    hiddenUntilReady: false,
    location: place,
    timeWindowText: `${dayTagText} ${hh}:${mm}`,
    attendees: [partnerName],
    involvedCharacters: [partnerName],
    purpose: `赴约原因/目的：${concretePurpose}`,
    summary:
      customSummary ||
      `邀约原因与目的：${concretePurpose}。主角与${partnerName}约定于 ${dayTagText} ${hh}:${mm} 在「${place}」见面；准时赴约可推进关系，临时有事可提前沟通改期或取消。`,
    foreshadowHint: `约定日程：${dayTagText} ${hh}:${mm} 与${partnerName}相约在「${place}」｜目的：${concretePurpose}。`,
    status: 'foreshadowed',
    priority: 84,
    isDynamic: true,
    conditions: {
      minDay: targetDay,
      maxDay: targetDay,
      scheduledHour: hour,
      scheduledMinute: minute,
      startHour: startH,
      startMinute: startM,
      dueHour: dueH,
      dueMinute: dueM,
      requiredLocationKeywords: [place],
      requiredAlive: [partnerName],
    },
    outcomes: {
      onSuccess: {
        summary: `准时赴约前往「${place}」完成「${titlePrefix}」（${concretePurpose}），${partnerName}十分开心`,
        affectionDeltas: [{ name: partnerName, delta: 4.5 }],
      },
      onTimeout: {
        summary: `错过${dayTagText} ${hh}:${mm}「${place}」之约（${concretePurpose}），${partnerName}空等一场后失望离开`,
        affectionDeltas: [{ name: partnerName, delta: -6 }],
      },
    },
  };
}

/**
 * Pure-TS sentence-window extractor that captures timed invitations/appointments
 * from dialogue/chat text using strict nearest-future time resolution.
 */
export function extractTimedCommitmentsFromNarrative(
  text: string,
  state: Partial<GameState>,
  explicitPartnerName?: string
): WorldEventNode[] {
  const clean = String(text || '').trim();
  if (!clean || !INVITATION_CUE_REGEX.test(clean)) return [];

  const curDay = Math.max(1, Number(state.Day) || 1);
  const curHour = Math.max(0, Math.min(23, Number(state.Hour) ?? 8));
  const curMin = Math.max(0, Math.min(59, Number(state.Minute) ?? 0));

  const rawClauses = clean
    .split(/[\n。！？!?]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const results: WorldEventNode[] = [];
  const seenKeys = new Set<string>();

  for (let i = 0; i < rawClauses.length; i++) {
    const curClause = rawClauses[i];
    const nextClause = rawClauses[i + 1] || '';
    const prevClause = rawClauses[i - 1] || '';

    // Check single sentence first; if time/venue spans adjacent sentence, pair them
    const windowTwo = nextClause ? `${curClause} ${nextClause}` : curClause;
    const hasTimeInCur = Boolean(parseClockMention(curClause, curHour) || resolveTargetDayFromText(curClause, state));
    const targetText = INVITATION_CUE_REGEX.test(curClause)
      ? (hasTimeInCur ? curClause : windowTwo)
      : windowTwo;

    if (!INVITATION_CUE_REGEX.test(targetText)) continue;
    if (NEGATIVE_CANCEL_REGEX.test(curClause) || RESCHEDULE_CUE_REGEX.test(curClause)) continue;
    // Block past-tense / already-completed narration (e.g. "刚才两点半在画室画完画") unless explicitly setting a NEW future day ("明天/后天/下周")
    const hasExplicitFutureDay = /(?:明天|明日|后天|大后天|下个?(?:星期|周|礼拜)|[一二两三四五六七八九十\d]+天后)/.test(targetText);
    if (PAST_OR_COMPLETED_TENSE_REGEX.test(curClause) && !hasExplicitFutureDay) continue;
    if (PAST_OR_COMPLETED_TENSE_REGEX.test(targetText) && !hasExplicitFutureDay && !/(?:再约|下次|待会儿|一会儿|稍后|晚上|今晚)/.test(targetText)) continue;

    const resolved = resolveNearestAppointmentDateTime(targetText, state);
    if (!resolved) continue;
    if (!resolved.explicitClock && resolved.dayKind === 'none') continue;

    // Double-check never in the past
    if (resolved.targetDay < curDay) continue;
    if (resolved.targetDay === curDay && resolved.hour * 60 + resolved.minute <= curHour * 60 + curMin) {
      continue;
    }

    const speakerWindow = [rawClauses[i - 2], prevClause, curClause, nextClause].filter(Boolean).join('\n');
    const matchedPartner = findPartnerForClause(speakerWindow, state, explicitPartnerName);
    if (!matchedPartner) continue;

    const existingLocName = findMatchingLocationInState(targetText, state.World_Locations);
    const locMatch = targetText.match(VENUE_NOUN_REGEX);
    const rawMatchedPlace = locMatch?.[1]
      ?.trim()
      .replace(/^(?:(?:星期|周|礼拜)[一二三四五六日天]|(?:明|后|今|这|本)[天日]|(?:早上|上午|中午|下午|晚上|清晨|傍晚)|记得|别忘了|一定|准时|顺便|先|再)+/, '')
      .replace(/^[的]/, '');
    const place =
      existingLocName ||
      rawMatchedPlace ||
      (/画室/.test(targetText) ? '画室' : /网球/.test(targetText) ? '网球场' : state.Location || '约定地点');

    const actMatch = targetText.match(ACTIVITY_NOUN_REGEX);
    const actionLabel = actMatch?.[1]
      ? actMatch[1]
      : /画室/.test(place)
        ? '画室邀约'
        : '约定见面';

    const hh = String(resolved.hour).padStart(2, '0');
    const mm = String(resolved.minute).padStart(2, '0');
    const dedupKey = `${resolved.targetDay}_${hh}:${mm}_${normNameKey(matchedPartner)}_${extractCoreVenueTag(place)}`;
    if (seenKeys.has(dedupKey)) continue;
    seenKeys.add(dedupKey);

    results.push(
      buildAppointmentEventNode({
        state,
        targetDay: resolved.targetDay,
        hour: resolved.hour,
        minute: resolved.minute,
        partnerName: matchedPartner,
        place,
        actionLabel,
        rawClause: targetText,
      })
    );
  }

  return results;
}

export interface AppointmentMutationInput {
  action: 'create' | 'reschedule' | 'cancel' | 'none';
  agreed?: boolean;
  eventId?: string;
  partnerName?: string;
  title?: string;
  dayText?: string;
  timeText?: string;
  location?: string;
  reason?: string;
  purpose?: string;
}

function eventInvolvesPartner(ev: WorldEventNode, partnerName?: string): boolean {
  if (!partnerName) return true;
  const pKey = normNameKey(partnerName);
  if (!pKey) return true;
  const names = [
    ...(ev.attendees || []),
    ...(ev.involvedCharacters || []),
    ...(ev.attachedCharacter ? [ev.attachedCharacter] : []),
  ];
  if (names.some((n) => normNameKey(n) === pKey || normNameKey(n).includes(pKey) || pKey.includes(normNameKey(n)))) {
    return true;
  }
  return normNameKey(ev.title).includes(pKey) || normNameKey(ev.summary).includes(pKey);
}

function findMatchingAppointmentEvent(
  events: WorldEventNode[],
  params: { eventId?: string; partnerName?: string; title?: string; hintText?: string }
): WorldEventNode | undefined {
  const candidates = events.filter(
    (e) =>
      e &&
      (e.eventArchetype === 'appointment' || /约定|邀约|见面|赴约/.test(e.title)) &&
      e.status !== 'completed' &&
      e.status !== 'abolished'
  );
  if (candidates.length === 0) return undefined;

  if (params.eventId) {
    const byId = candidates.find((e) => e.id === params.eventId);
    if (byId) return byId;
  }
  if (params.title) {
    const tKey = normNameKey(params.title);
    const byTitle = candidates.find(
      (e) => normNameKey(e.title) === tKey || normNameKey(e.title).includes(tKey) || tKey.includes(normNameKey(e.title))
    );
    if (byTitle) return byTitle;
  }

  // Filter by partner first
  const partnerMatches = params.partnerName
    ? candidates.filter((e) => eventInvolvesPartner(e, params.partnerName))
    : candidates;
  const pool = partnerMatches.length > 0 ? partnerMatches : candidates;

  // If hintText mentions an old hour (e.g. "12点的约会推迟到1点"), match that appointment specifically!
  if (params.hintText) {
    const oldTimeMatch = params.hintText.match(/(?:原定|本来|原来|之前约的|约好的?)?\s*(\d{1,2}|[一二两三四五六七八九十]+)\s*点(?:半)?\s*(?:的)?(?:约会|约定|见面|邀约)/);
    if (oldTimeMatch) {
      const oldH = /^\d+$/.test(oldTimeMatch[1]) ? parseInt(oldTimeMatch[1], 10) : parseZhCount(oldTimeMatch[1]);
      const byOldHour = pool.find((e) => {
        const sh = e.conditions?.scheduledHour ?? e.conditions?.dueHour;
        return sh !== undefined && (sh === oldH || sh === oldH + 12 || sh - 12 === oldH);
      });
      if (byOldHour) return byOldHour;
    }
  }

  // Pick the nearest upcoming appointment
  return [...pool].sort((a, b) => {
    const dA = (a.conditions?.minDay ?? 999) * 1440 + (a.conditions?.scheduledHour ?? a.conditions?.dueHour ?? 12) * 60;
    const dB = (b.conditions?.minDay ?? 999) * 1440 + (b.conditions?.scheduledHour ?? b.conditions?.dueHour ?? 12) * 60;
    return dA - dB;
  })[0];
}

function getEventPartnerKeys(ev: WorldEventNode): string[] {
  return [
    ...(ev.attendees || []),
    ...(ev.involvedCharacters || []),
    ...(ev.attachedCharacter ? [ev.attachedCharacter] : []),
  ]
    .map(normNameKey)
    .filter(Boolean);
}

function shareAppointmentPartner(a: WorldEventNode, b: WorldEventNode): boolean {
  const pA = getEventPartnerKeys(a);
  const pB = getEventPartnerKeys(b);
  if (pA.length === 0 && pB.length === 0) return true;
  if (pA.length === 0 || pB.length === 0) return false;
  return pA.some((x) => pB.some((y) => x === y || x.includes(y) || y.includes(x)));
}

function getAppointmentClockRange(ev: WorldEventNode): {
  sched?: number;
  start?: number;
  due?: number;
} {
  const sched = ev.conditions?.scheduledHour;
  const start = ev.conditions?.startHour ?? (sched !== undefined ? Math.max(0, sched - 1) : undefined);
  const due = ev.conditions?.dueHour ?? (sched !== undefined ? Math.min(23, sched + 1) : undefined);
  return { sched: sched ?? due ?? start, start, due };
}

function countSharedPurposeTokens(a: WorldEventNode, b: WorldEventNode): number {
  const tA = extractPurposeTokens(`${a.purpose || ''} ${a.summary || ''} ${a.title || ''}`);
  const tB = extractPurposeTokens(`${b.purpose || ''} ${b.summary || ''} ${b.title || ''}`);
  let shared = 0;
  for (const tok of tA) {
    if (tB.has(tok)) shared += 1;
  }
  return shared;
}

function venuesMatch(a: WorldEventNode, b: WorldEventNode): boolean {
  const locA = normNameKey(a.location || '');
  const locB = normNameKey(b.location || '');
  if (!locA || !locB) return false;
  if (locA === locB || locA.includes(locB) || locB.includes(locA)) return true;
  const tagA = extractCoreVenueTag(a.location);
  const tagB = extractCoreVenueTag(b.location);
  return Boolean(tagA && tagB && tagA === tagB && tagA !== normNameKey('约定地点'));
}

export function isAppointmentLikeEvent(ev: WorldEventNode): boolean {
  if (!ev) return false;
  if (ev.eventArchetype === 'appointment') return true;
  if (typeof ev.id === 'string' && ev.id.startsWith('evt_promise_')) return true;
  return /^【约定赴约】/.test(ev.title || '');
}

export function isSameAppointmentSlot(a: WorldEventNode, b: WorldEventNode): boolean {
  if (!a || !b) return false;
  if (a.id === b.id) return true;
  if (normNameKey(a.title) === normNameKey(b.title)) return true;

  const dayA = a.conditions?.minDay ?? a.conditions?.maxDay;
  const dayB = b.conditions?.minDay ?? b.conditions?.maxDay;
  if (dayA === undefined || dayB === undefined || dayA !== dayB) return false;

  if (!shareAppointmentPartner(a, b)) return false;

  const rA = getAppointmentClockRange(a);
  const rB = getAppointmentClockRange(b);

  // 1. Overlapping clock window or scheduledHour/dueHour within 2 hours (handles Call A dueHour=16 vs parser scheduledHour=14)
  const clockClose =
    rA.sched !== undefined && rB.sched !== undefined && Math.abs(rA.sched - rB.sched) <= 2;
  const intervalOverlap =
    rA.start !== undefined &&
    rA.due !== undefined &&
    rB.start !== undefined &&
    rB.due !== undefined &&
    rA.start <= rB.due &&
    rB.start <= rA.due;

  if (clockClose || intervalOverlap) return true;

  // 2. Same day + same partner + same venue (e.g. "婉悦画室" vs "画室")
  if (venuesMatch(a, b)) return true;

  // 3. Same day + same partner + high purpose/reason overlap (>= 3 shared non-generic CJK bigrams)
  if (countSharedPurposeTokens(a, b) >= 3) return true;

  return false;
}

/**
 * Checks if a candidate appointment duplicates an already-completed or abolished past event —
 * EVEN IF the candidate's day was erroneously shifted forward (e.g. +1 day or +7 days)!
 */
export function matchesHistoricalAppointment(
  candidate: WorldEventNode,
  pastEvents: WorldEventNode[]
): boolean {
  if (!candidate || !Array.isArray(pastEvents) || pastEvents.length === 0) return false;
  const candDay = candidate.conditions?.minDay ?? candidate.conditions?.maxDay;
  const candRange = getAppointmentClockRange(candidate);
  const candCoreTitle = normNameKey(
    (candidate.title || '')
      .replace(/^【约定赴约】\s*/, '')
      .replace(/^第\d+天(?:\([^)]+\))?\s*(?:\d{1,2}:\d{2})?\s*/, '')
  );

  for (const past of pastEvents) {
    if (!past) continue;
    if (past.id === candidate.id) return true;
    if (normNameKey(past.title) === normNameKey(candidate.title)) return true;
    if (isSameAppointmentSlot(candidate, past)) return true;

    if (!shareAppointmentPartner(candidate, past)) continue;

    const pastDay = past.conditions?.minDay ?? past.conditions?.maxDay;
    const pastRange = getAppointmentClockRange(past);
    const sameClock =
      candRange.sched !== undefined &&
      pastRange.sched !== undefined &&
      Math.abs(candRange.sched - pastRange.sched) <= 1;
    const sameVenue = venuesMatch(candidate, past);
    const sharedPurpose = countSharedPurposeTokens(candidate, past);
    const pastCoreTitle = normNameKey(
      (past.title || '')
        .replace(/^【约定赴约】\s*/, '')
        .replace(/^第\d+天(?:\([^)]+\))?\s*(?:\d{1,2}:\d{2})?\s*/, '')
    );
    const sameCoreTitle = Boolean(
      candCoreTitle.length >= 4 &&
        pastCoreTitle.length >= 4 &&
        (candCoreTitle === pastCoreTitle || candCoreTitle.includes(pastCoreTitle) || pastCoreTitle.includes(candCoreTitle))
    );

    const dayDelta =
      candDay !== undefined && pastDay !== undefined ? candDay - pastDay : undefined;
    const looksShiftedForward =
      dayDelta !== undefined && dayDelta >= 0 && (dayDelta === 0 || dayDelta === 1 || dayDelta % 7 === 0 || dayDelta <= 8);

    if (looksShiftedForward) {
      // Auto-generated evt_promise_ matching same partner + clock + (venue or core title or purpose)
      if (candidate.id.startsWith('evt_promise_') && sameClock && (sameVenue || sameCoreTitle || sharedPurpose >= 2)) {
        return true;
      }
      // Any appointment matching same partner + same venue + (same core title OR strong purpose overlap)
      if (sameVenue && (sameCoreTitle || sharedPurpose >= 3)) {
        return true;
      }
      // Same partner + same clock + exact same core title
      if (sameClock && sameCoreTitle) {
        return true;
      }
    }
  }
  return false;
}

export function computeAppointmentRichnessScore(ev: WorldEventNode): number {
  let score = 0;
  if (!ev.id.startsWith('evt_promise_')) score += 40;
  if (ev.purpose && !/按约定于第\d+天/.test(ev.purpose)) score += Math.min(30, ev.purpose.length * 0.5);
  if (ev.summary) score += Math.min(25, ev.summary.length * 0.25);
  if (ev.conditions?.scheduledHour !== undefined) score += 10;
  if (ev.location && ev.location !== '约定地点' && ev.location.length >= 3) score += 12;
  if (ev.outcomes?.onSuccess?.summary) score += 5;
  return score;
}

export function mergeAppointmentEventPair(primary: WorldEventNode, secondary: WorldEventNode): WorldEventNode {
  const [richer, weaker] =
    computeAppointmentRichnessScore(primary) >= computeAppointmentRichnessScore(secondary)
      ? [primary, secondary]
      : [secondary, primary];

  const mergedCond = {
    ...(weaker.conditions || {}),
    ...(richer.conditions || {}),
    scheduledHour: richer.conditions?.scheduledHour ?? weaker.conditions?.scheduledHour,
    scheduledMinute: richer.conditions?.scheduledMinute ?? weaker.conditions?.scheduledMinute,
    startHour: richer.conditions?.startHour ?? weaker.conditions?.startHour,
    startMinute: richer.conditions?.startMinute ?? weaker.conditions?.startMinute,
    dueHour: richer.conditions?.dueHour ?? weaker.conditions?.dueHour,
    dueMinute: richer.conditions?.dueMinute ?? weaker.conditions?.dueMinute,
  };

  const richerPurpose =
    richer.purpose && richer.purpose.length >= (weaker.purpose?.length || 0)
      ? richer.purpose
      : (weaker.purpose || richer.purpose);

  const richerLoc =
    richer.location && richer.location !== '约定地点' && richer.location.length >= (weaker.location?.length || 0)
      ? richer.location
      : (weaker.location && weaker.location !== '约定地点' ? weaker.location : richer.location);

  return {
    ...richer,
    location: richerLoc,
    purpose: richerPurpose,
    hiddenUntilReady: false,
    conditions: mergedCond,
  };
}

/**
 * Unified Appointment Lifecycle Engine shared by BOTH:
 * 1) Character Phone Message / Voice Call / Short Chat (`generateShortDialogue`)
 * 2) Main Story Dialogue (`MainDialoguePipeline.finalize`)
 *
 * Handles:
 * - Creating new timed appointments (with strict nearest-future date/clock resolution)
 * - Rescheduling existing appointments in-place (e.g. "12点推迟到1点", "改到明天下午3点", "延后1小时")
 * - Canceling existing appointments cleanly upon mutual agreement (moving to Abolished_Events without ghosting penalty)
 */
export function syncAppointmentsFromDialogue(params: {
  state: Partial<GameState>;
  activeEvents: WorldEventNode[];
  abolishedEvents?: WorldEventNode[];
  completedEvents?: WorldEventNode[];
  userInput: string;
  characterReply: string;
  partnerName?: string;
  sessionTranscriptText?: string;
  structuredMutations?: AppointmentMutationInput[];
}): {
  activeEvents: WorldEventNode[];
  abolishedEvents: WorldEventNode[];
  clearedFlagKeys: string[];
  notices: string[];
  changed: boolean;
} {
  const {
    state,
    userInput,
    characterReply,
    partnerName,
    sessionTranscriptText = '',
    structuredMutations = [],
  } = params;

  const activeList = [...(params.activeEvents || [])];
  const abolishedList = [...(params.abolishedEvents || [])];
  const completedList = [...(params.completedEvents || [])];
  const clearedFlagKeys: string[] = [];
  const notices: string[] = [];
  let changed = false;

  const replyClean = String(characterReply || '').trim();
  const inputClean = String(userInput || '').trim();
  const replyRefused = REFUSAL_REPLY_REGEX.test(replyClean) && !/(?:但是可以|不过可以|那就改到|改到|可以推迟|那就)/.test(replyClean);
  const replyAgreed = !replyRefused && (AGREEMENT_REPLY_REGEX.test(replyClean) || Boolean(replyClean));

  const applyRescheduleOnTarget = (
    targetEv: WorldEventNode,
    newTimeSourceText: string,
    newLocation?: string,
    reason?: string
  ): boolean => {
    // 1. Check relative shift directly on the existing appointment (e.g. "推迟1小时", "延后半小时", "提前30分钟")
    const curApptDay = targetEv.conditions?.minDay ?? targetEv.conditions?.maxDay ?? (Number(state.Day) || 1);
    const curApptH = targetEv.conditions?.scheduledHour ?? (targetEv.conditions?.dueHour !== undefined ? Math.max(0, targetEv.conditions.dueHour) : 12);
    const curApptM = targetEv.conditions?.scheduledMinute ?? targetEv.conditions?.dueMinute ?? 0;

    let newDay: number | undefined;
    let newH: number | undefined;
    let newM: number | undefined;

    const shiftDelayMatch = newTimeSourceText.match(/(?:推迟|延后|往后推|晚)\s*([一二两三四五六半\d]+)\s*(?:个?小时|分钟)/);
    const shiftEarlyMatch = newTimeSourceText.match(/(?:提前|提早|早)\s*([一二两三四五六半\d]+)\s*(?:个?小时|分钟)/);
    if (shiftDelayMatch || shiftEarlyMatch) {
      const mObj = shiftDelayMatch || shiftEarlyMatch!;
      const sign = shiftDelayMatch ? 1 : -1;
      const isHourUnit = /小时/.test(mObj[0]);
      const qty = mObj[1] === '半' ? 30 : (parseZhCount(mObj[1]) * (isHourUnit ? 60 : 1));
      if (qty > 0 && qty <= 480) {
        const shiftedTotal = curApptH * 60 + curApptM + sign * qty;
        const dayDelta = Math.floor(shiftedTotal / 1440);
        const rem = ((shiftedTotal % 1440) + 1440) % 1440;
        newDay = Math.max(Number(state.Day) || 1, curApptDay + dayDelta);
        newH = Math.floor(rem / 60);
        newM = rem % 60;
      }
    }

    // 2. Otherwise parse target time after reschedule preposition ("推迟到1点" / "改到明天下午3点")
    if (newDay === undefined || newH === undefined) {
      const afterPrepMatch = newTimeSourceText.match(/(?:推迟到|延后到|挪到|改到|改为|改成|调整到|换到|提前到|提早到)\s*([^，。！？\n]+)/);
      const parseTargetStr = afterPrepMatch ? afterPrepMatch[1] : newTimeSourceText;
      const resolved = resolveNearestAppointmentDateTime(parseTargetStr, state);
      if (resolved) {
        newDay = resolved.targetDay;
        newH = resolved.hour;
        newM = resolved.minute;
      }
    }

    if (newDay === undefined || newH === undefined) return false;
    const finalM = newM ?? 0;

    // Validate rescheduled time is not in the past
    const curDay = Math.max(1, Number(state.Day) || 1);
    const curMinTot = (Number(state.Hour) ?? 8) * 60 + (Number(state.Minute) ?? 0);
    if (newDay < curDay || (newDay === curDay && newH * 60 + finalM <= curMinTot)) {
      return false;
    }

    const calInfo = getCalendarInfoForOffsetDay(state, newDay);
    const hh = String(newH).padStart(2, '0');
    const mm = String(finalM).padStart(2, '0');
    const dayTag = `第${newDay}天(${calInfo.weekdayLabel})`;
    const exactMinTot = newH * 60 + finalM;
    const startTot = Math.max(0, exactMinTot - 20);
    const dueTot = Math.min(23 * 60 + 55, exactMinTot + 30);
    const finalLoc = newLocation?.trim() || targetEv.location || '约定地点';
    const partnerLbl = targetEv.attendees?.[0] || targetEv.involvedCharacters?.[0] || partnerName || '对方';

    const idx = activeList.findIndex((e) => e.id === targetEv.id);
    if (idx < 0) return false;

    const cleanSuffix = targetEv.title
      .replace(/^【约定赴约】\s*/, '')
      .replace(/^第\d+天(?:\([^)]+\))?\s*\d{1,2}:\d{2}\s*/, '')
      .trim() || `与${partnerLbl}·约定见面`;

    activeList[idx] = {
      ...targetEv,
      title: `【约定赴约】${dayTag} ${hh}:${mm} ${cleanSuffix}`,
      location: finalLoc,
      timeWindowText: `${dayTag} ${hh}:${mm}`,
      status: 'foreshadowed',
      hiddenUntilReady: false,
      summary: `${targetEv.summary.replace(/（已协商改期[^）]*）/g, '').trim()}（已协商改期至${dayTag} ${hh}:${mm}${newLocation ? ` · ${finalLoc}` : ''}${reason ? `：${reason}` : ''}）`,
      foreshadowHint: `约定日程（已改期）：${dayTag} ${hh}:${mm} 与${partnerLbl}相约在「${finalLoc}」。`,
      conditions: {
        ...(targetEv.conditions || {}),
        minDay: newDay,
        maxDay: newDay,
        scheduledHour: newH,
        scheduledMinute: finalM,
        startHour: Math.floor(startTot / 60),
        startMinute: startTot % 60,
        dueHour: Math.floor(dueTot / 60),
        dueMinute: dueTot % 60,
        requiredLocationKeywords: finalLoc ? [finalLoc] : targetEv.conditions?.requiredLocationKeywords,
      },
    };
    clearedFlagKeys.push(`Sms_Reminded_Evt_${targetEv.id}`, `Appointment_Reminder_Grace_${targetEv.id}`);
    notices.push(`已修改约定时间：与${partnerLbl}的约定改为 ${dayTag} ${hh}:${mm}${newLocation ? `（${finalLoc}）` : ''}`);
    changed = true;
    return true;
  };

  const applyCancelOnTarget = (targetEv: WorldEventNode, reason?: string): boolean => {
    const idx = activeList.findIndex((e) => e.id === targetEv.id);
    if (idx < 0) return false;
    const removed = activeList.splice(idx, 1)[0];
    const partnerLbl = removed.attendees?.[0] || removed.involvedCharacters?.[0] || partnerName || '对方';
    const cancelReason = reason ? `双方协商取消（${reason}）` : '双方已协商取消约定（不计失约惩罚）';
    if (!abolishedList.some((e) => e.id === removed.id)) {
      abolishedList.push({
        ...removed,
        status: 'abolished',
        abolishReason: cancelReason,
      });
    }
    clearedFlagKeys.push(`Sms_Reminded_Evt_${removed.id}`, `Appointment_Reminder_Grace_${removed.id}`);
    notices.push(`已协商取消约定：与${partnerLbl}原定于 ${removed.timeWindowText || '约定时间'} 的日程已取消`);
    changed = true;
    return true;
  };

  let handledStructuredAction = false;

  // 1. Apply structured LLM mutations first (from generateShortDialogue Appointment_Action or Call A appointmentMutations)
  for (const mut of structuredMutations) {
    if (!mut || !mut.action || mut.action === 'none') continue;
    if (mut.agreed === false) continue;

    const effPartner = mut.partnerName || partnerName;

    if (mut.action === 'cancel') {
      if (replyRefused && mut.agreed !== true) continue;
      const targetEv = findMatchingAppointmentEvent(activeList, {
        eventId: mut.eventId,
        partnerName: effPartner,
        title: mut.title,
        hintText: `${inputClean} ${replyClean}`,
      });
      if (targetEv && applyCancelOnTarget(targetEv, mut.reason)) {
        handledStructuredAction = true;
      }
      continue;
    }

    if (mut.action === 'reschedule') {
      if (replyRefused && mut.agreed !== true) continue;
      const targetEv = findMatchingAppointmentEvent(activeList, {
        eventId: mut.eventId,
        partnerName: effPartner,
        title: mut.title,
        hintText: `${inputClean} ${replyClean}`,
      });
      const timeBlob = [mut.dayText, mut.timeText, inputClean, replyClean].filter(Boolean).join(' ');
      if (targetEv && applyRescheduleOnTarget(targetEv, timeBlob, mut.location, mut.reason)) {
        handledStructuredAction = true;
      }
      continue;
    }

    if (mut.action === 'create') {
      if (replyRefused && mut.agreed !== true) continue;
      // Guard against hallucinated create mutations when neither input nor reply actually contains any invitation or time cue
      const rawTurnContext = `${inputClean}\n${replyClean}`;
      const timeBlob = [mut.dayText, mut.timeText].filter(Boolean).join(' ').trim() || rawTurnContext;
      const resolved = resolveNearestAppointmentDateTime(timeBlob, state);
      if (!resolved || !effPartner) continue;

      const existingLoc = findMatchingLocationInState(`${mut.location || ''} ${inputClean} ${replyClean}`, state.World_Locations);
      const place = existingLoc || mut.location?.trim() || state.Location || '约定地点';
      const newEv = buildAppointmentEventNode({
        state,
        targetDay: resolved.targetDay,
        hour: resolved.hour,
        minute: resolved.minute,
        partnerName: effPartner,
        place,
        actionLabel: mut.title?.trim() || '约定见面',
        reasonOrPurpose: mut.purpose || mut.reason,
        rawClause: rawTurnContext,
        customTitle: mut.title?.trim(),
      });

      const historicalPool = [...completedList, ...abolishedList];
      if (matchesHistoricalAppointment(newEv, historicalPool)) {
        handledStructuredAction = true;
        continue;
      }

      const activeDupIdx = activeList.findIndex((e) => isSameAppointmentSlot(e, newEv));
      if (activeDupIdx >= 0) {
        activeList[activeDupIdx] = mergeAppointmentEventPair(activeList[activeDupIdx], newEv);
        changed = true;
        handledStructuredAction = true;
      } else {
        activeList.push(newEv);
        notices.push(`已记录新约定：${newEv.timeWindowText} 与${effPartner}（${place}）`);
        changed = true;
        handledStructuredAction = true;
      }
    }
  }

  // 2. Deterministic NLP safety net (covers cancel -> reschedule -> create across userInput + characterReply + recent chat context)
  if (!handledStructuredAction) {
    const combinedTurn = `${inputClean}\n${replyClean}`;
    const detectedPartner =
      partnerName || findPartnerForClause(combinedTurn, state, partnerName);

    // 2A. Negotiated cancellation
    if (CANCEL_APPT_CUE_REGEX.test(combinedTurn) && replyAgreed) {
      const targetEv = findMatchingAppointmentEvent(activeList, {
        partnerName: detectedPartner,
        hintText: combinedTurn,
      });
      if (targetEv) {
        applyCancelOnTarget(targetEv, '临时有事协商取消');
        return { activeEvents: activeList, abolishedEvents: abolishedList, clearedFlagKeys, notices, changed };
      }
    }

    // 2B. Negotiated rescheduling (e.g. "把12点的约会推迟到1点", "改到明天下午3点")
    if (RESCHEDULE_CUE_REGEX.test(combinedTurn) && replyAgreed) {
      const targetEv = findMatchingAppointmentEvent(activeList, {
        partnerName: detectedPartner,
        hintText: combinedTurn,
      });
      if (targetEv) {
        const newLocMatch = combinedTurn.match(/(?:换到|改到|改为)([^\s，。！？]{2,10}(?:画室|咖啡馆|咖啡店|奶茶店|茶室|图书馆|餐厅|教室|办公室|操场|公园|商场|会所))/);
        const rescheduled = applyRescheduleOnTarget(targetEv, combinedTurn, newLocMatch?.[1]);
        if (rescheduled) {
          return { activeEvents: activeList, abolishedEvents: abolishedList, clearedFlagKeys, notices, changed };
        }
      }
    }

    // 2C. New appointment creation (pairs player's proposal + character's confirmation across chat turns!)
    if (!replyRefused) {
      // Only include at most the immediately preceding 1-2 lines of short-chat transcript for cross-turn proposal/reply pairing
      const recentTail = sessionTranscriptText
        ? sessionTranscriptText.split('\n').filter(Boolean).slice(-2).join('\n')
        : '';
      const pairText = [recentTail, inputClean, replyClean].filter(Boolean).join('\n');

      // Direct extractor on full text
      const extracted = extractTimedCommitmentsFromNarrative(pairText, state, detectedPartner);

      // Cross-turn fallback: time/place in player input (or immediately preceding line) + agreement in character reply!
      if (extracted.length === 0 && detectedPartner && replyAgreed) {
        const proposalText = `${recentTail}\n${inputClean}\n${replyClean}`;
        const hasPastOnly =
          PAST_OR_COMPLETED_TENSE_REGEX.test(proposalText) &&
          !/(?:明天|明日|后天|大后天|下个?(?:星期|周|礼拜)|待会儿|一会儿|稍后|今晚|晚上)/.test(proposalText);
        if (!hasPastOnly && INVITATION_CUE_REGEX.test(proposalText) && !CANCEL_APPT_CUE_REGEX.test(inputClean)) {
          const resolved = resolveNearestAppointmentDateTime(proposalText, state);
          if (resolved) {
            const existingLoc = findMatchingLocationInState(proposalText, state.World_Locations);
            const locMatch = proposalText.match(VENUE_NOUN_REGEX);
            const rawPlace = locMatch?.[1]
              ?.trim()
              .replace(/^(?:(?:星期|周|礼拜)[一二三四五六日天]|(?:明|后|今|这|本)[天日]|(?:早上|上午|中午|下午|晚上|清晨|傍晚)|记得|别忘了|一定|准时|顺便|先|再)+/, '')
              .replace(/^[的]/, '');
            const place = existingLoc || rawPlace || state.Location || '约定地点';
            const actMatch = proposalText.match(ACTIVITY_NOUN_REGEX);
            extracted.push(
              buildAppointmentEventNode({
                state,
                targetDay: resolved.targetDay,
                hour: resolved.hour,
                minute: resolved.minute,
                partnerName: detectedPartner,
                place,
                actionLabel: actMatch?.[1] || '约定见面',
                rawClause: proposalText,
              })
            );
          }
        }
      }

      const historicalPool = [...completedList, ...abolishedList];
      for (const ev of extracted) {
        if (matchesHistoricalAppointment(ev, historicalPool)) continue;
        const activeDupIdx = activeList.findIndex((e) => isSameAppointmentSlot(e, ev));
        if (activeDupIdx >= 0) {
          activeList[activeDupIdx] = mergeAppointmentEventPair(activeList[activeDupIdx], ev);
          changed = true;
        } else {
          activeList.push(ev);
          notices.push(`已记录新约定：${ev.timeWindowText} 与${ev.attendees?.[0] || detectedPartner || '对方'}（${ev.location || '约定地点'}）`);
          changed = true;
        }
      }
    }
  }

  return {
    activeEvents: activeList,
    abolishedEvents: abolishedList,
    clearedFlagKeys,
    notices,
    changed,
  };
}

export interface SaveHistorySnapshotLike {
  choice?: string;
  narrative?: string;
  interactor?: string;
  gameState?: Partial<GameState>;
}

/**
 * Repairs saves corrupted by earlier bugs where:
 * 1) Already-happened / past appointments were shifted forward into future days (e.g., Day 3 -> Day 10 or Day + 1);
 * 2) Auto-generated `evt_promise_*` ghosts were retroactively fabricated from old narration or unmentioned scenes;
 * 3) The same appointment spawned two separate active events.
 *
 * Strictly preserves legitimate upcoming appointments (including explicitly negotiated reschedules).
 */
export function repairCorruptedAppointmentsInSave(params: {
  state: Partial<GameState>;
  historyEntries?: SaveHistorySnapshotLike[];
}): {
  activeEvents: WorldEventNode[];
  abolishedEvents: WorldEventNode[];
  changed: boolean;
  repairedCount: number;
} {
  const { state, historyEntries = [] } = params;
  const curDay = Math.max(1, Number(state.Day) || 1);
  const curMinTotal = (Number(state.Hour) ?? 8) * 60 + (Number(state.Minute) ?? 0);

  const rawActive = Array.isArray(state.World_Events) ? [...state.World_Events] : [];
  const completedEvents = Array.isArray(state.Completed_Events) ? [...state.Completed_Events] : [];
  const abolishedEvents = Array.isArray(state.Abolished_Events) ? [...state.Abolished_Events] : [];
  const historicalPool = [...completedEvents, ...abolishedEvents];

  let changed = false;
  let repairedCount = 0;

  // Map earliest recorded minDay per event ID (and per partner+coreTitle) across historical turn snapshots
  const earliestDayById = new Map<string, number>();
  const earliestDayByPartnerCore = new Map<string, number>();
  const validPromiseDayKeys = new Set<string>(); // `${partnerKey}|${targetDay}|${hour}` legitimately scheduled in history

  const hasNegotiatedRescheduleText = (ev: WorldEventNode): boolean => {
    if (/已协商改期/.test(`${ev.summary || ''} ${ev.foreshadowHint || ''}`)) return true;
    const pKeys = getEventPartnerKeys(ev);
    return historyEntries.some((h) => {
      const txt = `${h.choice || ''}\n${h.narrative || ''}`;
      if (!RESCHEDULE_CUE_REGEX.test(txt)) return false;
      if (pKeys.length === 0) return true;
      const normTxt = normNameKey(txt);
      return pKeys.some((pk) => pk.length >= 2 && normTxt.includes(pk));
    });
  };

  for (let idx = 0; idx < historyEntries.length; idx++) {
    const h = historyEntries[idx];
    if (!h?.gameState) continue;
    const snapEvents = Array.isArray(h.gameState.World_Events) ? h.gameState.World_Events : [];
    for (const se of snapEvents) {
      if (!isAppointmentLikeEvent(se)) continue;
      const sDay = se.conditions?.minDay ?? se.conditions?.maxDay;
      if (typeof sDay !== 'number') continue;
      const prevMin = earliestDayById.get(se.id);
      if (prevMin === undefined || sDay < prevMin) {
        earliestDayById.set(se.id, sDay);
      }
      const pKey = getEventPartnerKeys(se)[0] || '';
      const coreTitle = normNameKey(
        (se.title || '')
          .replace(/^【约定赴约】\s*/, '')
          .replace(/^第\d+天(?:\([^)]+\))?\s*(?:\d{1,2}:\d{2})?\s*/, '')
      );
      if (pKey && coreTitle.length >= 3) {
        const compKey = `${pKey}|${coreTitle}`;
        const prevComp = earliestDayByPartnerCore.get(compKey);
        if (prevComp === undefined || sDay < prevComp) {
          earliestDayByPartnerCore.set(compKey, sDay);
        }
      }
    }

    // Re-extract ONLY legitimate future invitations under the hardened rules to validate `evt_promise_*` entries
    if (typeof h.gameState.Day === 'number') {
      const prevH = idx > 0 ? historyEntries[idx - 1] : undefined;
      const sameInteractorPrev =
        prevH && h.interactor && prevH.interactor === h.interactor
          ? [prevH.choice, prevH.narrative].filter(Boolean).join('\n')
          : '';
      const turnText = [sameInteractorPrev, h.choice, h.narrative].filter(Boolean).join('\n');
      if (turnText.trim()) {
        const legit = extractTimedCommitmentsFromNarrative(turnText, h.gameState, h.interactor);
        for (const le of legit) {
          const lDay = le.conditions?.minDay;
          const lHour = le.conditions?.scheduledHour;
          const lPartner = getEventPartnerKeys(le)[0] || '';
          if (lDay !== undefined && lHour !== undefined && lPartner) {
            validPromiseDayKeys.add(`${lPartner}|${lDay}|${lHour}`);
            validPromiseDayKeys.add(`${lPartner}|${lDay}|${lHour - 1}`);
            validPromiseDayKeys.add(`${lPartner}|${lDay}|${lHour + 1}`);
          }
        }
      }
    }
  }

  const hasExplicitNextWeekForPartner = (ev: WorldEventNode, targetDay: number): boolean => {
    const pKeys = getEventPartnerKeys(ev);
    const dayRegex = new RegExp(`下个?(?:星期|周|礼拜)|第${targetDay}天`);
    return historyEntries.some((h) => {
      const txt = `${h.choice || ''}\n${h.narrative || ''}`;
      if (!dayRegex.test(txt)) return false;
      if (pKeys.length === 0) return true;
      const normTxt = normNameKey(txt);
      return pKeys.some((pk) => pk.length >= 2 && normTxt.includes(pk));
    });
  };

  const cleanedActive: WorldEventNode[] = [];

  for (const rawEv of rawActive) {
    const ev = reconcileDynamicEventDayAndClock(rawEv, state, { isExistingEvent: true });
    if (ev !== rawEv) changed = true;

    if (!isAppointmentLikeEvent(ev)) {
      cleanedActive.push(ev);
      continue;
    }

    const evDay = ev.conditions?.minDay ?? ev.conditions?.maxDay;
    const isNegotiatedMove = hasNegotiatedRescheduleText(ev);

    // 1. Check if this active appointment duplicates an already-completed or already-abolished past appointment
    if (matchesHistoricalAppointment(ev, historicalPool)) {
      changed = true;
      repairedCount += 1;
      continue;
    }

    // 2. Check if its ID or text or historical snapshot proves it originally belonged to an EARLIER day and was shifted forward!
    if (typeof evDay === 'number' && !isNegotiatedMove) {
      let originalDay: number | undefined;

      const idDayMatch = ev.id.match(/^evt_promise_d(\d+)_/);
      if (idDayMatch?.[1]) {
        const d = parseInt(idDayMatch[1], 10);
        if (Number.isFinite(d) && d < evDay) originalDay = d;
      }

      const cleanTextForDay = `${ev.title || ''} ${ev.timeWindowText || ''} ${ev.foreshadowHint || ''}`.replace(/已协商改期[^）)]*/g, '');
      const titleDayMatches = Array.from(cleanTextForDay.matchAll(/第(\d+)天/g));
      for (const m of titleDayMatches) {
        const d = parseInt(m[1], 10);
        if (Number.isFinite(d) && d < evDay) {
          originalDay = originalDay !== undefined ? Math.min(originalDay, d) : d;
        }
      }

      const snapDayById = earliestDayById.get(ev.id);
      if (snapDayById !== undefined && snapDayById < evDay) {
        originalDay = originalDay !== undefined ? Math.min(originalDay, snapDayById) : snapDayById;
      }

      const pKey = getEventPartnerKeys(ev)[0] || '';
      const coreTitle = normNameKey(
        (ev.title || '')
          .replace(/^【约定赴约】\s*/, '')
          .replace(/^第\d+天(?:\([^)]+\))?\s*(?:\d{1,2}:\d{2})?\s*/, '')
      );
      if (pKey && coreTitle.length >= 3) {
        const snapDayByCore = earliestDayByPartnerCore.get(`${pKey}|${coreTitle}`);
        if (snapDayByCore !== undefined && snapDayByCore < evDay) {
          originalDay = originalDay !== undefined ? Math.min(originalDay, snapDayByCore) : snapDayByCore;
        }
      }

      if (originalDay !== undefined && originalDay < evDay) {
        changed = true;
        repairedCount += 1;
        // If the original day has ALREADY passed (or original same-day window already passed), drop it from active future schedule!
        const dueTotal = (ev.conditions?.dueHour ?? ev.conditions?.scheduledHour ?? 23) * 60 + (ev.conditions?.dueMinute ?? ev.conditions?.scheduledMinute ?? 59);
        if (originalDay < curDay || (originalDay === curDay && dueTotal <= curMinTotal)) {
          continue;
        }
        // Otherwise revert minDay/maxDay back to originalDay cleanly
        const origCal = getCalendarInfoForOffsetDay(state, originalDay);
        const revertedEv: WorldEventNode = {
          ...ev,
          timeWindowText: ev.timeWindowText?.replace(/第\d+天(?:\([^)]+\))?/, `第${originalDay}天(${origCal.weekdayLabel})`),
          conditions: {
            ...(ev.conditions || {}),
            minDay: originalDay,
            maxDay: originalDay,
          },
        };
        cleanedActive.push(revertedEv);
        continue;
      }

      // 2B. Catch non-promise appointments sitting +7 days out (e.g. Day 10 when today is Day 3) when NO history ever mentioned next week
      //     AND the event's partner + venue already happened in an earlier turn on Day <= curDay!
      if (
        evDay >= curDay + 6 &&
        historyEntries.length > 0 &&
        !hasExplicitNextWeekForPartner(ev, evDay)
      ) {
        const venueTag = extractCoreVenueTag(ev.location);
        const alreadyOccurredInHistory = historyEntries.some((h) => {
          const hDay = h.gameState?.Day;
          if (typeof hDay !== 'number' || hDay > curDay) return false;
          const txt = `${h.choice || ''}\n${h.narrative || ''}`;
          const normTxt = normNameKey(txt);
          const hasPartner = !pKey || normTxt.includes(pKey);
          const hasVenue = Boolean(venueTag && venueTag.length >= 2 && txt.includes(venueTag));
          const sameDayTurn = hDay === evDay - 7;
          return hasPartner && hasVenue && (sameDayTurn || PAST_OR_COMPLETED_TENSE_REGEX.test(txt));
        });
        if (alreadyOccurredInHistory) {
          changed = true;
          repairedCount += 1;
          continue;
        }
      }
    }

    // 3. Validate auto-generated `evt_promise_*` future appointments against actual history turns:
    //    If history exists and NO turn legitimately scheduled this auto-generated promise on `evDay`, it was a phantom/shifted ghost!
    if (
      ev.id.startsWith('evt_promise_') &&
      typeof evDay === 'number' &&
      !isNegotiatedMove &&
      historyEntries.length > 0
    ) {
      const pKey = getEventPartnerKeys(ev)[0] || '';
      const schedH = ev.conditions?.scheduledHour ?? ev.conditions?.dueHour;
      const isValidatedByHistory =
        Boolean(pKey && schedH !== undefined && validPromiseDayKeys.has(`${pKey}|${evDay}|${schedH}`));

      if (!isValidatedByHistory) {
        const dueTotal = (ev.conditions?.dueHour ?? schedH ?? 23) * 60 + (ev.conditions?.dueMinute ?? 59);
        const alreadyPast = evDay < curDay || (evDay === curDay && dueTotal <= curMinTotal);
        if (alreadyPast || evDay > curDay) {
          changed = true;
          repairedCount += 1;
          continue;
        }
      }
    }

    cleanedActive.push(ev);
  }

  // 4. Deduplicate remaining active appointments with upgraded isSameAppointmentSlot, keeping the richer entry
  const dedupedActive: WorldEventNode[] = [];
  for (const ev of cleanedActive) {
    if (!isAppointmentLikeEvent(ev)) {
      dedupedActive.push(ev);
      continue;
    }
    const dupIdx = dedupedActive.findIndex((existing) => isAppointmentLikeEvent(existing) && isSameAppointmentSlot(existing, ev));
    if (dupIdx >= 0) {
      dedupedActive[dupIdx] = mergeAppointmentEventPair(dedupedActive[dupIdx], ev);
      changed = true;
      repairedCount += 1;
      continue;
    }
    dedupedActive.push(ev);
  }

  return {
    activeEvents: dedupedActive,
    abolishedEvents,
    changed,
    repairedCount,
  };
}

