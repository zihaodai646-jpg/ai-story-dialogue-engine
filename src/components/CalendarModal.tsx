import React, { useMemo, useState, useEffect, useRef } from 'react';
import {
  X,
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Clock,
  MapPin,
  Users,
  Cake,
  Sparkles,
  BookOpen,
  CheckCircle2,
  AlertTriangle,
  FileCheck2,
  ListChecks,
  Info,
  Plus,
  Trash2,
} from 'lucide-react';
import type {
  GameState,
  WorldEventNode,
  WeeklyScheduleItem,
  WeeklyScheduleCategory,
  WorldFestival,
  WorldSettingProfile,
} from '../types';
import {
  WEEKDAY_SHORT_ISO,
  WEEKDAY_NAMES_ISO,
  formatHM,
  formatScheduleTimeRange,
  getDateKey,
  getIsoWeekdayFromDate,
  addDaysToCalendar,
  daysBetweenDates,
  getFestivalsForDate,
  isHolidayDate,
  getScheduleItemsForDate,
  generateDefaultWorldFestivals,
  hydrateWeeklySchedule,
  inferScheduleSourceGroup,
  getScheduleSourceLabel,
  SCHEDULE_SOURCE_LABELS,
  detectWorldSettingProfile,
} from '../lib/routineAndCalendar';

interface CalendarModalProps {
  isOpen: boolean;
  onClose: () => void;
  gameState: GameState;
  initialTab?: 'month' | 'weekly' | 'festivals';
  onAttendScheduleItem?: (item: WeeklyScheduleItem) => void;
  onRequestLeaveScheduleItem?: (item?: WeeklyScheduleItem) => void;
  onAddAnnualFestival?: (fest: WorldFestival) => void;
  onUpdateWeeklySchedule?: (
    nextSchedule: WeeklyScheduleItem[],
    meta?: { clearSourceGroup?: string; note?: string }
  ) => void;
  disabled?: boolean;
}

type EntryKind = 'triggered' | 'scheduled' | 'birthday' | 'festival' | 'routine';

interface CalendarEntryDetail {
  id: string;
  kind: EntryKind;
  title: string;
  subtitle?: string;
  dateLabel: string;
  timeLabel?: string;
  location?: string;
  participants?: string[];
  statusLabel?: string;
  description: string;
  conditionsText?: string;
  consequenceNote?: string;
  scheduleItem?: WeeklyScheduleItem;
  isTodayRoutine?: boolean;
}

interface ContextMenuState {
  x: number;
  y: number;
  entry: CalendarEntryDetail;
}

const SETTING_PROFILE_LABELS: Record<WorldSettingProfile, string> = {
  strict_high_school: '严格普通高中（旷课严查并联系家长）',
  elite_academy: '贵族/精英学园（风纪委员与荣誉学分制）',
  university: '大学校园（必修点名平时分制，可退选/毕业取消）',
  corporate: '现代职场（考勤打卡与绩效扣薪，可离职取消）',
  cultivation: '自由修行模式（默认无强制课表，可自建宗门/势力例会）',
  ancient: '自由江湖/古风模式（默认无强制课表，可自建势力集会）',
  modern_general: '现代自由日程（非学生/上班族默认无强制课表，可自建日程）',
};

const CATEGORY_LABELS: Record<string, string> = {
  class: '必修课程',
  club: '固定社团',
  meeting: '例会/议事',
  work: '常规工作',
  training: '修炼/锻炼',
  study: '自习研读',
  other: '日常安排',
};

function parseBirthdayMD(
  birthday?: string,
  birthMonth?: number,
  birthDay?: number
): { month: number; day: number } | null {
  if (typeof birthMonth === 'number' && typeof birthDay === 'number' && birthMonth >= 1 && birthMonth <= 12 && birthDay >= 1 && birthDay <= 31) {
    return { month: birthMonth, day: birthDay };
  }
  if (!birthday) return null;
  const m = birthday.match(/(\d{1,2})\s*[月./-]\s*(\d{1,2})/);
  if (!m) return null;
  const mo = parseInt(m[1], 10);
  const da = parseInt(m[2], 10);
  if (mo >= 1 && mo <= 12 && da >= 1 && da <= 31) {
    return { month: mo, day: da };
  }
  return null;
}

function formatEventTimeWindow(ev: WorldEventNode): string {
  if (ev.timeWindowText) return ev.timeWindowText;
  const c = ev.conditions || {};
  if (c.scheduledHour !== undefined) {
    return `${formatHM(c.scheduledHour, c.scheduledMinute ?? 0)}`;
  }
  if (c.startHour !== undefined && c.endHour !== undefined) {
    return `${formatHM(c.startHour, c.startMinute ?? 0)} - ${formatHM(c.endHour, c.endMinute ?? 0)}`;
  }
  if (c.dueHour !== undefined) {
    return `${formatHM(c.dueHour, c.dueMinute ?? 0)}`;
  }
  if (c.dueTimePeriod) return c.dueTimePeriod;
  return '全天时段';
}

function buildConditionsSummary(ev: WorldEventNode): string {
  const parts: string[] = [];
  const c = ev.conditions || {};
  if (c.minDay !== undefined && c.maxDay !== undefined) {
    parts.push(c.minDay === c.maxDay ? `第${c.minDay}天` : `第${c.minDay}~${c.maxDay}天`);
  } else if (c.minDay !== undefined) {
    parts.push(`第${c.minDay}天起`);
  }
  if (ev.location) parts.push(`地点：${ev.location}`);
  if (c.requiredItems?.length) parts.push(`需物品：${c.requiredItems.join('、')}`);
  if (c.minCharm) parts.push(`魅力≥${c.minCharm}`);
  if (c.minIntelligence) parts.push(`智力≥${c.minIntelligence}`);
  if (ev.triggerProbability !== undefined && ev.triggerProbability < 1) {
    parts.push(`偶遇概率 ${Math.round(ev.triggerProbability * 100)}%`);
  }
  return parts.join(' · ') || '满足对应时间与剧情条件触发';
}

function computeSkipConsequenceHint(item: WeeklyScheduleItem, profile: WorldSettingProfile): string {
  if (!item.mandatory) {
    return '非强制日程：缺席无纪律处分，但会错过对应的小幅属性提升与社交机会。';
  }
  if (profile === 'strict_high_school') {
    return '普通高中严格考勤：未请假旷课将遭到班主任严肃追责、通报或通知家长（提前请假可完全规避）。';
  }
  if (profile === 'elite_academy') {
    return '贵族学园风纪制：未报备缺席会由风纪委员会记录并扣除荣誉学分（提前报备请假可规避）。';
  }
  if (profile === 'university') {
    return '大学考勤制：随堂点名缺席会扣除平时出勤分并微降状态（请假可免扣）。';
  }
  if (profile === 'corporate') {
    return '职场考勤制：旷工/缺席例会将受到主管问责并扣除绩效薪资（提前请假可规避）。';
  }
  if (profile === 'cultivation') {
    return '宗门戒律：无故缺席早课将受戒律堂训诫与门派贡献扣减。';
  }
  return '必修日常安排：未请假缺席会产生一定负面记录，提前请假可规避。';
}

export const CalendarModal: React.FC<CalendarModalProps> = ({
  isOpen,
  onClose,
  gameState,
  initialTab = 'month',
  onAttendScheduleItem,
  onRequestLeaveScheduleItem,
  onAddAnnualFestival,
  onUpdateWeeklySchedule,
  disabled = false,
}) => {
  const currentYear = Number(gameState.Year) || 2025;
  const currentMonth = Number(gameState.Month) || 9;
  const currentDayOfMonth = Number(gameState.DayOfMonth) || 1;
  const currentGameDay = Math.max(1, Number(gameState.Day) || 1);
  const todayKey = getDateKey(currentYear, currentMonth, currentDayOfMonth);

  const [activeTab, setActiveTab] = useState<'month' | 'weekly' | 'festivals'>(initialTab);
  const [viewYear, setViewYear] = useState(currentYear);
  const [viewMonth, setViewMonth] = useState(currentMonth);
  const [selectedDateKey, setSelectedDateKey] = useState(todayKey);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);

  // Add annual festival mini-form state
  const [showAddFest, setShowAddFest] = useState(false);
  const [newFestName, setNewFestName] = useState('');
  const [newFestMonth, setNewFestMonth] = useState(String(currentMonth));
  const [newFestDay, setNewFestDay] = useState(String(currentDayOfMonth));
  const [newFestDesc, setNewFestDesc] = useState('');
  const [newFestHoliday, setNewFestHoliday] = useState(false);

  // Add custom routine mini-form state
  const [showAddRoutine, setShowAddRoutine] = useState(false);
  const [newRoutineTitle, setNewRoutineTitle] = useState('');
  const [newRoutineSource, setNewRoutineSource] = useState<'faction' | 'school' | 'club' | 'work' | 'personal'>('faction');
  const [newRoutineDays, setNewRoutineDays] = useState<number[]>([5]);
  const [newRoutineStartHour, setNewRoutineStartHour] = useState('19');
  const [newRoutineEndHour, setNewRoutineEndHour] = useState('21');
  const [newRoutineLocation, setNewRoutineLocation] = useState('');
  const [newRoutineMandatory, setNewRoutineMandatory] = useState(false);

  const popoverRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
      setViewYear(currentYear);
      setViewMonth(currentMonth);
      setSelectedDateKey(todayKey);
      setContextMenu(null);
    }
  }, [isOpen, initialTab, currentYear, currentMonth, todayKey]);

  useEffect(() => {
    if (!contextMenu) return;
    const handleOutside = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setContextMenu(null);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setContextMenu(null);
    };
    window.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      window.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [contextMenu]);

  const settingProfile: WorldSettingProfile = useMemo(() => {
    return (
      gameState.World_Setting_Profile ||
      detectWorldSettingProfile(
        `${gameState.World_Lore || ''} ${gameState.Template_Description || ''}`,
        gameState.Location || '',
        gameState.Protagonist?.Identity || '',
        gameState.Template_Name || ''
      )
    );
  }, [gameState]);

  const festivals: WorldFestival[] = useMemo(() => {
    if (Array.isArray(gameState.World_Festivals) && gameState.World_Festivals.length > 0) {
      return gameState.World_Festivals;
    }
    return generateDefaultWorldFestivals(
      `${gameState.World_Lore || ''} ${gameState.Template_Description || ''}`,
      settingProfile
    );
  }, [gameState.World_Festivals, gameState.World_Lore, gameState.Template_Description, settingProfile]);

  const rawWeeklySchedule: WeeklyScheduleItem[] = useMemo(() => {
    return hydrateWeeklySchedule(gameState, settingProfile).schedule;
  }, [gameState, settingProfile]);

  const weeklySchedule: WeeklyScheduleItem[] = useMemo(() => {
    return rawWeeklySchedule.filter((x) => x.active !== false);
  }, [rawWeeklySchedule]);

  const activeSourceGroups = useMemo(() => {
    const map = new Map<string, { group: string; label: string; count: number }>();
    for (const item of weeklySchedule) {
      const group = inferScheduleSourceGroup(item);
      const label = getScheduleSourceLabel(item);
      const prev = map.get(group);
      if (prev) {
        prev.count += 1;
      } else {
        map.set(group, { group, label, count: 1 });
      }
    }
    return Array.from(map.values());
  }, [weeklySchedule]);

  const handleToggleRoutineDay = (d: number) => {
    setNewRoutineDays((prev) =>
      prev.includes(d)
        ? prev.length > 1
          ? prev.filter((x) => x !== d)
          : prev
        : [...prev, d].sort((a, b) => a - b)
    );
  };

  const handleCreateCustomRoutine = () => {
    if (!onUpdateWeeklySchedule) return;
    const title = newRoutineTitle.trim();
    if (!title) return;
    const sh = Math.max(0, Math.min(23, Number(newRoutineStartHour) || 19));
    const eh = Math.max(sh + 1, Math.min(23, Number(newRoutineEndHour) || sh + 2));
    const categoryMap: Record<typeof newRoutineSource, WeeklyScheduleCategory> = {
      faction: 'meeting',
      school: 'class',
      club: 'club',
      work: 'work',
      personal: 'other',
    };
    const newItem: WeeklyScheduleItem = {
      id: `wk_custom_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      title,
      category: categoryMap[newRoutineSource],
      sourceGroup: newRoutineSource,
      sourceLabel: SCHEDULE_SOURCE_LABELS[newRoutineSource] || '自定义安排',
      daysOfWeek: newRoutineDays.length > 0 ? newRoutineDays : [5],
      startHour: sh,
      startMinute: 0,
      endHour: eh,
      endMinute: 0,
      location: newRoutineLocation.trim() || gameState.Location || '常驻据点',
      mandatory: newRoutineMandatory,
      active: true,
      description: `手动新增的固定日常（来源：${SCHEDULE_SOURCE_LABELS[newRoutineSource] || newRoutineSource}）。`,
    };
    onUpdateWeeklySchedule([...rawWeeklySchedule, newItem], {
      note: `新增日常活动：${title}（${newItem.sourceLabel}）`,
    });
    setNewRoutineTitle('');
    setNewRoutineLocation('');
    setShowAddRoutine(false);
  };

  const handleCancelSingleRoutine = (item: WeeklyScheduleItem) => {
    if (!onUpdateWeeklySchedule) return;
    const next = rawWeeklySchedule.map((it) =>
      it.id === item.id ? { ...it, active: false } : it
    );
    onUpdateWeeklySchedule(next, {
      note: `已取消固定日常：${item.title}（${getScheduleSourceLabel(item)}）`,
    });
  };

  const handleCancelSourceGroup = (group: string, label: string) => {
    if (!onUpdateWeeklySchedule) return;
    const next = rawWeeklySchedule.map((it) => {
      const g = inferScheduleSourceGroup(it);
      const shouldDeactivate =
        group === 'school' ? g === 'school' || g === 'club' : g === group;
      return shouldDeactivate ? { ...it, active: false } : it;
    });
    const noteText =
      group === 'school'
        ? '已取消全部校园课表与社团日常（毕业/退学），其他来源日程保持不受影响'
        : group === 'work'
          ? '已取消全部职场考勤日常（离职），其他来源日程保持不受影响'
          : `已取消全部【${label}】来源的固定日常`;
    onUpdateWeeklySchedule(next, {
      clearSourceGroup: group,
      note: noteText,
    });
  };

  const birthdaysList = useMemo(() => {
    const list: Array<{
      id: string;
      name: string;
      role: string;
      age?: number;
      month: number;
      day: number;
      birthdayText: string;
    }> = [];
    if (gameState.Protagonist) {
      const md = parseBirthdayMD(
        gameState.Protagonist.Birthday,
        gameState.Protagonist.Birth_Month,
        gameState.Protagonist.Birth_Day
      );
      if (md) {
        list.push({
          id: 'bday_protagonist',
          name: gameState.Protagonist.Name || '主角',
          role: '主角本人',
          age: gameState.Protagonist.Age,
          month: md.month,
          day: md.day,
          birthdayText: `${md.month}月${md.day}日`,
        });
      }
    }
    for (const c of gameState.Characters || []) {
      if (!c?.Name || c.IsDead || c.Status === 'Dead') continue;
      const md = parseBirthdayMD(c.Birthday, c.Birth_Month, c.Birth_Day);
      if (md) {
        list.push({
          id: `bday_${c.Name}`,
          name: c.Name,
          role: c.Relationship || c.Identity || '角色',
          age: c.Age,
          month: md.month,
          day: md.day,
          birthdayText: `${md.month}月${md.day}日`,
        });
      }
    }
    return list;
  }, [gameState.Protagonist, gameState.Characters]);

  // Convert gameDay -> calendar DateKey using currentGameDay as anchor
  const gameDayToDateKey = (targetGameDay: number): { dateKey: string; label: string } => {
    const delta = Math.floor(targetGameDay) - currentGameDay;
    const d = addDaysToCalendar(currentYear, currentMonth, currentDayOfMonth, delta);
    return {
      dateKey: getDateKey(d.year, d.month, d.dayOfMonth),
      label: `${d.year}年${d.month}月${d.dayOfMonth}日（第${targetGameDay}天）`,
    };
  };

  // Index triggered/completed events and scheduled upcoming appointments/events by DateKey
  const eventMapByDateKey = useMemo(() => {
    const map = new Map<string, CalendarEntryDetail[]>();
    const pushEntry = (key: string, entry: CalendarEntryDetail) => {
      const arr = map.get(key) || [];
      if (!arr.some((x) => x.id === entry.id)) {
        arr.push(entry);
        map.set(key, arr);
      }
    };

    // 1. Completed / triggered historical events
    for (const ev of gameState.Completed_Events || []) {
      if (!ev?.id) continue;
      const evDay = ev.completedDay ?? ev.triggeredDay ?? ev.conditions?.minDay;
      if (!evDay) continue;
      const { dateKey, label } = gameDayToDateKey(evDay);
      pushEntry(dateKey, {
        id: `comp_${ev.id}`,
        kind: 'triggered',
        title: ev.title,
        subtitle: ev.resolutionOutcome === 'failure' ? '已结案 · 失利' : '已触发 · 已完成',
        dateLabel: label,
        timeLabel: formatEventTimeWindow(ev),
        location: ev.location,
        participants: ev.attendees?.length ? ev.attendees : ev.involvedCharacters,
        statusLabel: ev.resolutionEffectSummary || '已完成结算',
        description: ev.summary || ev.purpose || '已完成的历史剧情事件',
      });
    }

    // 2. Active World_Events: split into triggered/in_progress vs scheduled/upcoming (not yet triggered!)
    for (const ev of gameState.World_Events || []) {
      if (!ev?.id) continue;
      if (ev.hiddenUntilReady && ev.status === 'latent') continue; // Respect hidden personal arcs until ready
      const isAlreadyTriggered = ev.status === 'triggered' || ev.status === 'in_progress';
      const targetDay = isAlreadyTriggered
        ? (ev.triggeredDay ?? ev.conditions?.minDay ?? currentGameDay)
        : (ev.conditions?.minDay ?? ev.conditions?.maxDay);
      if (!targetDay) continue;
      const { dateKey, label } = gameDayToDateKey(targetDay);
      const isAppt = ev.eventArchetype === 'appointment';
      pushEntry(dateKey, {
        id: `act_${ev.id}`,
        kind: isAlreadyTriggered ? 'triggered' : 'scheduled',
        title: ev.title,
        subtitle: isAlreadyTriggered
          ? (ev.status === 'in_progress' ? '进行中事件' : '已触发事件')
          : (isAppt ? '已预定约会 · 待赴约' : '已预定事件 · 未触发'),
        dateLabel: label,
        timeLabel: formatEventTimeWindow(ev),
        location: ev.location,
        participants: ev.attendees?.length ? ev.attendees : ev.involvedCharacters,
        statusLabel: isAlreadyTriggered
          ? (ev.progressNote || (ev.progressPercent !== undefined ? `进度 ${ev.progressPercent}%` : '已触发'))
          : '尚未触发（按时间/地点赴约后触发）',
        description: ev.summary || ev.purpose || ev.foreshadowHint || '已预定的事件安排',
        conditionsText: buildConditionsSummary(ev),
      });
    }

    // 3. Chronicles (significant triggered records for days without event nodes, e.g. linear mode)
    const chroniclesByDay = new Map<number, typeof gameState.Chronicles>();
    for (const ch of gameState.Chronicles || []) {
      if (!ch?.day || !ch?.summary) continue;
      const arr = chroniclesByDay.get(ch.day) || [];
      arr.push(ch);
      chroniclesByDay.set(ch.day, arr);
    }
    for (const [dayNum, list] of chroniclesByDay.entries()) {
      const { dateKey, label } = gameDayToDateKey(dayNum);
      const existing = map.get(dateKey) || [];
      // Show up to 2 key chronicle entries if not already covered by event nodes
      const significant = (list || []).filter(
        (c) => /【事件|【关系阶跃|约会|生日|表白|失约|请假|日程/.test(c.summary) || existing.length === 0
      );
      significant.slice(-2).forEach((ch, idx) => {
        pushEntry(dateKey, {
          id: `chr_${dayNum}_${idx}_${ch.time}`,
          kind: 'triggered',
          title: ch.summary.length > 26 ? `${ch.summary.slice(0, 26)}…` : ch.summary,
          subtitle: '历史已发生记录',
          dateLabel: label,
          timeLabel: ch.time,
          location: ch.location,
          statusLabel: '已发生',
          description: ch.summary,
        });
      });
    }

    return map;
  }, [gameState.Completed_Events, gameState.World_Events, gameState.Chronicles, currentYear, currentMonth, currentDayOfMonth, currentGameDay]);

  const buildDayEntries = (year: number, month: number, dayOfMonth: number): CalendarEntryDetail[] => {
    const key = getDateKey(year, month, dayOfMonth);
    const weekdayIso = getIsoWeekdayFromDate(year, month, dayOfMonth);
    const dateLabel = `${year}年${month}月${dayOfMonth}日 ${WEEKDAY_NAMES_ISO[weekdayIso]}`;
    const result: CalendarEntryDetail[] = [];

    // Festivals
    const dayFests = getFestivalsForDate(month, dayOfMonth, festivals);
    for (const f of dayFests) {
      result.push({
        id: `fest_${f.id}_${key}`,
        kind: 'festival',
        title: f.name,
        subtitle: f.category === 'worldview' ? '世界观专属节日' : f.category === 'annual_event' ? '年度固定事件' : '传统/法定节日',
        dateLabel,
        statusLabel: f.isHoliday ? '放假/休假日（豁免必修课/考勤）' : '纪念/庆典日',
        description: f.description,
      });
    }

    // Birthdays
    for (const b of birthdaysList) {
      if (b.month === month && b.day === dayOfMonth) {
        result.push({
          id: `${b.id}_${key}`,
          kind: 'birthday',
          title: `${b.name} 生日`,
          subtitle: `${b.role}${b.age ? ` · 当前 ${b.age} 岁` : ''}`,
          dateLabel,
          participants: [b.name],
          statusLabel: '年度生日纪念（当日送礼或陪伴有惊喜互动）',
          description: `${b.name}（${b.role}）的生日（${b.birthdayText}）。若当日与之互动或赠送礼物，可触发专属庆生剧情与好感回应。`,
        });
      }
    }

    // Events (scheduled & triggered)
    const evEntries = eventMapByDateKey.get(key) || [];
    result.push(...evEntries);

    // Weekly routines (only show as entries in inspector; compact count on grid)
    const isoWdForDate = getIsoWeekdayFromDate(year, month, dayOfMonth);
    const dayOffsetFromToday = daysBetweenDates(currentYear, currentMonth, currentDayOfMonth, year, month, dayOfMonth);
    const isHol = isHolidayDate(month, dayOfMonth, isoWdForDate, festivals);
    const dayRoutines = getScheduleItemsForDate(
      weeklySchedule,
      isoWdForDate,
      key,
      currentGameDay + dayOffsetFromToday,
      isHol
    );
    const isToday = key === todayKey;
    for (const r of dayRoutines) {
      const stLabel =
        r.statusForDate === 'completed'
          ? '已完成'
          : r.statusForDate === 'excused'
            ? '已请假豁免'
            : r.statusForDate === 'missed'
              ? '未参加/缺勤'
              : r.statusForDate === 'holiday_off'
                ? '节假日免课'
                : '待进行';
      const rewardParts: string[] = [];
      if (r.rewardHint?.intelligence) rewardParts.push(`智力 +${r.rewardHint.intelligence}`);
      if (r.rewardHint?.charm) rewardParts.push(`魅力 +${r.rewardHint.charm}`);
      if (r.rewardHint?.stamina) rewardParts.push(`精力 ${r.rewardHint.stamina}`);
      result.push({
        id: `rt_${r.id}_${key}`,
        kind: 'routine',
        title: r.title,
        subtitle: `${CATEGORY_LABELS[r.category] || '周常活动'} · ${r.mandatory ? '必修/固定' : '选修/自由'}`,
        dateLabel,
        timeLabel: formatScheduleTimeRange(r),
        location: r.location,
        statusLabel: stLabel,
        description: r.description || '每周固定进行的日常日程安排。',
        conditionsText: rewardParts.length > 0 ? `日常微幅收益：${rewardParts.join('、')}` : '日常活动微幅积累',
        consequenceNote: computeSkipConsequenceHint(r, settingProfile),
        scheduleItem: r,
        isTodayRoutine: isToday && r.statusForDate === 'scheduled',
      });
    }

    return result;
  };

  // Build 42-cell month grid (Monday first)
  const monthGrid = useMemo(() => {
    const firstDayUtc = new Date(Date.UTC(viewYear, viewMonth - 1, 1));
    const firstIso = firstDayUtc.getUTCDay() === 0 ? 7 : firstDayUtc.getUTCDay();
    const startOffset = 1 - firstIso; // <= 0
    const cells: Array<{
      year: number;
      month: number;
      dayOfMonth: number;
      dateKey: string;
      inCurrentMonth: boolean;
      isToday: boolean;
      gameDayNum: number;
    }> = [];
    for (let i = 0; i < 42; i++) {
      const d = addDaysToCalendar(viewYear, viewMonth, 1, startOffset + i);
      const dateKey = getDateKey(d.year, d.month, d.dayOfMonth);
      const diff = daysBetweenDates(currentYear, currentMonth, currentDayOfMonth, d.year, d.month, d.dayOfMonth);
      cells.push({
        year: d.year,
        month: d.month,
        dayOfMonth: d.dayOfMonth,
        dateKey,
        inCurrentMonth: d.month === viewMonth && d.year === viewYear,
        isToday: dateKey === todayKey,
        gameDayNum: currentGameDay + diff,
      });
    }
    return cells;
  }, [viewYear, viewMonth, currentYear, currentMonth, currentDayOfMonth, currentGameDay, todayKey]);

  const selectedDateParts = useMemo(() => {
    const [y, m, d] = selectedDateKey.split('-').map((n) => parseInt(n, 10));
    return {
      year: Number.isFinite(y) ? y : currentYear,
      month: Number.isFinite(m) ? m : currentMonth,
      dayOfMonth: Number.isFinite(d) ? d : currentDayOfMonth,
    };
  }, [selectedDateKey, currentYear, currentMonth, currentDayOfMonth]);

  const selectedDayEntries = useMemo(
    () => buildDayEntries(selectedDateParts.year, selectedDateParts.month, selectedDateParts.dayOfMonth),
    [selectedDateParts, festivals, birthdaysList, eventMapByDateKey, weeklySchedule, settingProfile, todayKey]
  );

  const openContextMenu = (e: React.MouseEvent, entry: CalendarEntryDetail) => {
    e.preventDefault();
    e.stopPropagation();
    const popW = 340;
    const popH = 320;
    const clampedX = Math.min(Math.max(12, e.clientX), window.innerWidth - popW - 12);
    const clampedY = Math.min(Math.max(12, e.clientY), window.innerHeight - popH - 12);
    setContextMenu({ x: clampedX, y: clampedY, entry });
  };

  const handleShiftMonth = (delta: number) => {
    let m = viewMonth + delta;
    let y = viewYear;
    if (m < 1) {
      m = 12;
      y -= 1;
    } else if (m > 12) {
      m = 1;
      y += 1;
    }
    setViewYear(y);
    setViewMonth(m);
  };

  const handleCreateFestival = () => {
    const name = newFestName.trim();
    const mo = Math.max(1, Math.min(12, parseInt(newFestMonth, 10) || currentMonth));
    const da = Math.max(1, Math.min(31, parseInt(newFestDay, 10) || currentDayOfMonth));
    if (!name || !onAddAnnualFestival) return;
    onAddAnnualFestival({
      id: `fest_custom_${mo}_${da}_${Date.now().toString(36)}`,
      name,
      month: mo,
      day: da,
      category: 'annual_event',
      description: newFestDesc.trim() || `每年 ${mo}月${da}日 的固定纪念/活动日`,
      isHoliday: newFestHoliday,
      recurringAnnual: true,
    });
    setNewFestName('');
    setNewFestDesc('');
    setNewFestHoliday(false);
    setShowAddFest(false);
  };

  const daysUntilAnnualMD = (month: number, day: number): number => {
    let diff = daysBetweenDates(currentYear, currentMonth, currentDayOfMonth, currentYear, month, day);
    if (diff < 0) {
      diff = daysBetweenDates(currentYear, currentMonth, currentDayOfMonth, currentYear + 1, month, day);
    }
    return diff;
  };

  if (!isOpen) return null;

  const entryStyle = (kind: EntryKind) => {
    switch (kind) {
      case 'scheduled':
        return {
          dot: 'bg-sky-400',
          row: 'bg-sky-500/10 hover:bg-sky-500/15 border-sky-500/30 text-sky-200',
          label: '预定事件',
        };
      case 'triggered':
        return {
          dot: 'bg-emerald-400',
          row: 'bg-emerald-500/10 hover:bg-emerald-500/15 border-emerald-500/30 text-emerald-200',
          label: '已触发',
        };
      case 'birthday':
        return {
          dot: 'bg-rose-400',
          row: 'bg-rose-500/10 hover:bg-rose-500/15 border-rose-500/30 text-rose-200',
          label: '生日',
        };
      case 'festival':
        return {
          dot: 'bg-amber-400',
          row: 'bg-amber-500/10 hover:bg-amber-500/15 border-amber-500/30 text-amber-200',
          label: '节日',
        };
      default:
        return {
          dot: 'bg-zinc-400',
          row: 'bg-zinc-800/70 hover:bg-zinc-800 border-zinc-700/70 text-zinc-200',
          label: '周常日程',
        };
    }
  };

  const todayWeekdayIso = getIsoWeekdayFromDate(currentYear, currentMonth, currentDayOfMonth);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-3 sm:p-5"
      onClick={onClose}
    >
      <div
        className="w-full max-w-6xl h-[88vh] max-h-[840px] bg-zinc-950 border border-zinc-800 rounded-xl shadow-2xl flex flex-col overflow-hidden text-zinc-100"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b border-zinc-800 bg-zinc-900/70">
          <div className="flex items-center gap-3">
            <CalendarIcon className="w-5 h-5 text-sky-400" />
            <div>
              <h2 className="text-base font-semibold tracking-tight text-zinc-100">
                世界日历与周常日程
              </h2>
              <p className="text-xs text-zinc-400 tabular-nums">
                当前：{currentYear}年{currentMonth}月{currentDayOfMonth}日 {WEEKDAY_NAMES_ISO[todayWeekdayIso]} · 第{currentGameDay}天 · {formatHM(Number(gameState.Hour ?? 8), Number(gameState.Minute ?? 0))}
                {gameState.Festival ? ` · ${gameState.Festival}` : ''}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="inline-flex rounded-lg border border-zinc-800 bg-zinc-900 p-0.5">
              <button
                onClick={() => setActiveTab('month')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                  activeTab === 'month'
                    ? 'bg-zinc-800 text-zinc-100'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                月历总览
              </button>
              <button
                onClick={() => setActiveTab('weekly')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                  activeTab === 'weekly'
                    ? 'bg-zinc-800 text-zinc-100'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                每周日程表 ({weeklySchedule.length})
              </button>
              <button
                onClick={() => setActiveTab('festivals')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                  activeTab === 'festivals'
                    ? 'bg-zinc-800 text-zinc-100'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                节日与生日 ({festivals.length + birthdaysList.length})
              </button>
            </div>

            <button
              onClick={onClose}
              className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition-colors"
              aria-label="关闭日历"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Sub-bar legend & right-click tip */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-2 border-b border-zinc-800/80 bg-zinc-900/30 text-[11px] text-zinc-400">
          <div className="flex flex-wrap items-center gap-4">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-sky-400" />
              已预定未触发（约会/事件）
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-emerald-400" />
              已触发/已完成事件
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-rose-400" />
              角色生日
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-amber-400" />
              世界观节日/年度活动
            </span>
          </div>
          <div className="inline-flex items-center gap-1.5 text-zinc-400">
            <Info className="w-3.5 h-3.5 text-sky-400" />
            <span>右键点击任意事件、约会、节日或日程条目可查看详细内容</span>
          </div>
        </div>

        {/* Main Content */}
        <div className="flex-1 min-h-0 overflow-hidden">
          {activeTab === 'month' && (
            <div className="h-full grid grid-cols-1 lg:grid-cols-12">
              {/* Left: Month Calendar Grid */}
              <div className="lg:col-span-8 flex flex-col border-b lg:border-b-0 lg:border-r border-zinc-800 min-h-0">
                <div className="flex items-center justify-between px-4 py-2.5 border-b border-zinc-800/70">
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => handleShiftMonth(-1)}
                      className="p-1.5 rounded-md border border-zinc-800 hover:bg-zinc-800 text-zinc-300"
                      title="上一个月"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <span className="text-sm font-semibold tabular-nums min-w-[104px] text-center">
                      {viewYear} 年 {viewMonth} 月
                    </span>
                    <button
                      onClick={() => handleShiftMonth(1)}
                      className="p-1.5 rounded-md border border-zinc-800 hover:bg-zinc-800 text-zinc-300"
                      title="下一个月"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                  <button
                    onClick={() => {
                      setViewYear(currentYear);
                      setViewMonth(currentMonth);
                      setSelectedDateKey(todayKey);
                    }}
                    className="px-2.5 py-1 text-xs rounded-md border border-zinc-700 hover:bg-zinc-800 text-zinc-200 transition-colors"
                  >
                    回到今日
                  </button>
                </div>

                {/* Weekday Headers */}
                <div className="grid grid-cols-7 border-b border-zinc-800/70 bg-zinc-900/40">
                  {[1, 2, 3, 4, 5, 6, 7].map((w) => (
                    <div
                      key={w}
                      className={`py-1.5 text-center text-[11px] font-medium ${
                        w >= 6 ? 'text-amber-300/80' : 'text-zinc-400'
                      }`}
                    >
                      {WEEKDAY_SHORT_ISO[w]}
                    </div>
                  ))}
                </div>

                {/* 6x7 Grid */}
                <div className="flex-1 grid grid-cols-7 grid-rows-6 min-h-0 overflow-y-auto">
                  {monthGrid.map((cell) => {
                    const allEntries = buildDayEntries(cell.year, cell.month, cell.dayOfMonth);
                    const highlightEntries = allEntries.filter((x) => x.kind !== 'routine');
                    const routineCount = allEntries.length - highlightEntries.length;
                    const isSelected = cell.dateKey === selectedDateKey;

                    return (
                      <div
                        key={cell.dateKey}
                        onClick={() => setSelectedDateKey(cell.dateKey)}
                        onContextMenu={(e) => {
                          if (highlightEntries.length > 0) {
                            openContextMenu(e, highlightEntries[0]);
                          } else if (allEntries.length > 0) {
                            openContextMenu(e, allEntries[0]);
                          }
                        }}
                        className={`p-1.5 border-r border-b border-zinc-800/60 cursor-pointer flex flex-col gap-1 transition-colors min-h-[76px] ${
                          !cell.inCurrentMonth
                            ? 'bg-zinc-950/60 text-zinc-600'
                            : isSelected
                              ? 'bg-zinc-800/80 ring-1 ring-inset ring-sky-400/70'
                              : 'bg-zinc-950 hover:bg-zinc-900/70'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span
                            className={`text-xs font-medium tabular-nums inline-flex items-center justify-center w-5 h-5 rounded ${
                              cell.isToday
                                ? 'bg-sky-500 text-zinc-950 font-bold'
                                : cell.inCurrentMonth
                                  ? 'text-zinc-200'
                                  : 'text-zinc-600'
                            }`}
                          >
                            {cell.dayOfMonth}
                          </span>
                          {cell.gameDayNum >= 1 && cell.inCurrentMonth && (
                            <span className="text-[10px] text-zinc-500 tabular-nums">
                              D{cell.gameDayNum}
                            </span>
                          )}
                        </div>

                        <div className="flex-1 flex flex-col gap-0.5 overflow-hidden">
                          {highlightEntries.slice(0, 2).map((ent) => {
                            const st = entryStyle(ent.kind);
                            return (
                              <div
                                key={ent.id}
                                onContextMenu={(e) => openContextMenu(e, ent)}
                                className="flex items-center gap-1 px-1 py-0.5 rounded bg-zinc-900/90 border border-zinc-800/80 text-[10px] truncate text-zinc-200 hover:border-zinc-600"
                                title={`${ent.title}（右键查看详情）`}
                              >
                                <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${st.dot}`} />
                                <span className="truncate">{ent.title}</span>
                              </div>
                            );
                          })}
                          {highlightEntries.length > 2 && (
                            <span className="text-[10px] text-sky-400 pl-1 tabular-nums">
                              +{highlightEntries.length - 2} 项
                            </span>
                          )}
                          {highlightEntries.length === 0 && routineCount > 0 && cell.inCurrentMonth && (
                            <span className="text-[10px] text-zinc-500 pl-0.5 tabular-nums">
                              {routineCount} 项周常
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Right: Selected Day Inspector */}
              <div className="lg:col-span-4 flex flex-col bg-zinc-900/35 min-h-0">
                <div className="px-4 py-3 border-b border-zinc-800/80 flex items-center justify-between">
                  <div>
                    <div className="text-sm font-semibold text-zinc-100 tabular-nums">
                      {selectedDateParts.year}年{selectedDateParts.month}月{selectedDateParts.dayOfMonth}日{' '}
                      {WEEKDAY_NAMES_ISO[getIsoWeekdayFromDate(selectedDateParts.year, selectedDateParts.month, selectedDateParts.dayOfMonth)]}
                    </div>
                    <div className="text-[11px] text-zinc-400 mt-0.5">
                      {selectedDateKey === todayKey
                        ? '今日日程与事件（右键条目查详情）'
                        : `共 ${selectedDayEntries.length} 条记录（右键条目查详情）`}
                    </div>
                  </div>
                  {selectedDateKey === todayKey && onRequestLeaveScheduleItem && (
                    <button
                      disabled={disabled}
                      onClick={() => onRequestLeaveScheduleItem(undefined)}
                      className="px-2.5 py-1 text-[11px] rounded-md border border-amber-500/40 bg-amber-500/10 text-amber-200 hover:bg-amber-500/20 disabled:opacity-50 transition-colors"
                    >
                      今日请假
                    </button>
                  )}
                </div>

                <div className="flex-1 overflow-y-auto p-3.5 space-y-2.5">
                  {selectedDayEntries.length === 0 ? (
                    <div className="py-10 text-center text-xs text-zinc-500">
                      这一天暂无固定日程、节日或已记录事件
                    </div>
                  ) : (
                    selectedDayEntries.map((ent) => {
                      const st = entryStyle(ent.kind);
                      return (
                        <div
                          key={ent.id}
                          onContextMenu={(e) => openContextMenu(e, ent)}
                          className={`p-3 rounded-lg border transition-colors cursor-context-menu ${st.row}`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${st.dot}`} />
                                <span className="text-xs font-semibold truncate">{ent.title}</span>
                              </div>
                              {ent.subtitle && (
                                <div className="text-[11px] opacity-80 mt-0.5">{ent.subtitle}</div>
                              )}
                            </div>
                            {ent.timeLabel && (
                              <span className="text-[11px] opacity-80 tabular-nums shrink-0">
                                {ent.timeLabel}
                              </span>
                            )}
                          </div>

                          <p className="text-[11px] text-zinc-300/90 mt-1.5 line-clamp-2 leading-relaxed">
                            {ent.description}
                          </p>

                          {(ent.location || ent.statusLabel) && (
                            <div className="mt-2 pt-1.5 border-t border-white/10 flex flex-wrap items-center justify-between gap-1.5 text-[10px] text-zinc-300/80">
                              {ent.location && (
                                <span className="inline-flex items-center gap-1 truncate">
                                  <MapPin className="w-3 h-3 shrink-0" />
                                  {ent.location}
                                </span>
                              )}
                              {ent.statusLabel && <span className="opacity-90">{ent.statusLabel}</span>}
                            </div>
                          )}

                          {ent.isTodayRoutine && ent.scheduleItem && (onAttendScheduleItem || onRequestLeaveScheduleItem) && (
                            <div className="mt-2 flex items-center gap-2">
                              {onAttendScheduleItem && (
                                <button
                                  disabled={disabled}
                                  onClick={() => onAttendScheduleItem(ent.scheduleItem!)}
                                  className="px-2.5 py-1 text-[11px] rounded bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/40 text-sky-100 disabled:opacity-50"
                                >
                                  去参加
                                </button>
                              )}
                              {ent.scheduleItem.mandatory && onRequestLeaveScheduleItem && (
                                <button
                                  disabled={disabled}
                                  onClick={() => onRequestLeaveScheduleItem(ent.scheduleItem!)}
                                  className="px-2.5 py-1 text-[11px] rounded bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-200 disabled:opacity-50"
                                >
                                  请假
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            </div>
          )}

          {activeTab === 'weekly' && (
            <div className="h-full flex flex-col overflow-hidden">
              <div className="px-5 py-3 border-b border-zinc-800/80 bg-zinc-900/30 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs text-zinc-300">
                    <ListChecks className="w-4 h-4 text-sky-400 shrink-0" />
                    <span>当前日程体系：{SETTING_PROFILE_LABELS[settingProfile]}</span>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    {onUpdateWeeklySchedule && (
                      <button
                        type="button"
                        onClick={() => setShowAddRoutine((v) => !v)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded-md border border-sky-500/40 bg-sky-500/10 hover:bg-sky-500/20 text-sky-300 transition-colors"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        新增固定日程（如势力集会/选课）
                      </button>
                    )}
                  </div>
                </div>

                {activeSourceGroups.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2 text-[11px]">
                    <span className="text-zinc-500">当前生效来源：</span>
                    {activeSourceGroups.map((sg) => {
                      const clearLabel =
                        sg.group === 'school'
                          ? '清空学校课表(毕业/退学)'
                          : sg.group === 'work'
                            ? '清空职场考勤(离职)'
                            : `清空${sg.label}`;
                      return (
                        <span
                          key={sg.group}
                          className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border border-zinc-700/80 bg-zinc-900/80 text-zinc-300"
                        >
                          <span>{sg.label} ({sg.count})</span>
                          {onUpdateWeeklySchedule && (
                            <button
                              type="button"
                              onClick={() => handleCancelSourceGroup(sg.group, sg.label)}
                              className="text-[10px] text-rose-400 hover:text-rose-300 underline decoration-rose-500/50 ml-0.5"
                              title={`仅取消此来源的日常，保留其他来源`}
                            >
                              {clearLabel}
                            </button>
                          )}
                        </span>
                      );
                    })}
                  </div>
                )}

                <p className="text-[11px] text-zinc-500">
                  支持多来源日常并存与独立取消：在对话中选课/退课、毕业/离职，或定下“势力每周集会”都会实时同步到本表；毕业仅取消学校与社团日程，不会影响势力集会等其他来源。
                </p>

                {showAddRoutine && onUpdateWeeklySchedule && (
                  <div className="p-3 rounded-lg border border-zinc-700 bg-zinc-950/90 space-y-2.5">
                    <div className="grid grid-cols-1 md:grid-cols-4 gap-2">
                      <input
                        type="text"
                        value={newRoutineTitle}
                        onChange={(e) => setNewRoutineTitle(e.target.value)}
                        placeholder="日程名称，如：大理势力每周议事 / 选修剑道课"
                        className="md:col-span-2 px-2.5 py-1.5 text-xs bg-zinc-900 border border-zinc-700 rounded text-zinc-100 outline-none focus:border-sky-500"
                      />
                      <select
                        value={newRoutineSource}
                        onChange={(e) => setNewRoutineSource(e.target.value as any)}
                        className="px-2.5 py-1.5 text-xs bg-zinc-900 border border-zinc-700 rounded text-zinc-200 outline-none focus:border-sky-500"
                      >
                        <option value="faction">来源：势力/帮派集会</option>
                        <option value="school">来源：校园/课程</option>
                        <option value="club">来源：社团/兴趣</option>
                        <option value="work">来源：职场/公务</option>
                        <option value="personal">来源：个人习惯</option>
                      </select>
                      <input
                        type="text"
                        value={newRoutineLocation}
                        onChange={(e) => setNewRoutineLocation(e.target.value)}
                        placeholder="地点（默认当前地点）"
                        className="px-2.5 py-1.5 text-xs bg-zinc-900 border border-zinc-700 rounded text-zinc-100 outline-none focus:border-sky-500"
                      />
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-1 flex-wrap">
                        <span className="text-[11px] text-zinc-400 mr-1">每周：</span>
                        {[1, 2, 3, 4, 5, 6, 7].map((d) => {
                          const selected = newRoutineDays.includes(d);
                          return (
                            <button
                              key={d}
                              type="button"
                              onClick={() => handleToggleRoutineDay(d)}
                              className={`px-2 py-0.5 rounded text-[11px] border transition-colors ${
                                selected
                                  ? 'border-sky-500 bg-sky-500/20 text-sky-300'
                                  : 'border-zinc-700 bg-zinc-900 text-zinc-400 hover:text-zinc-200'
                              }`}
                            >
                              {WEEKDAY_SHORT_ISO[d]}
                            </button>
                          );
                        })}
                      </div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <label className="text-[11px] text-zinc-400 flex items-center gap-1">
                          开始
                          <input
                            type="number"
                            min={0}
                            max={23}
                            value={newRoutineStartHour}
                            onChange={(e) => setNewRoutineStartHour(e.target.value)}
                            className="w-12 px-1.5 py-0.5 bg-zinc-900 border border-zinc-700 rounded text-zinc-100 text-center"
                          />
                          :00
                        </label>
                        <label className="text-[11px] text-zinc-400 flex items-center gap-1">
                          结束
                          <input
                            type="number"
                            min={1}
                            max={23}
                            value={newRoutineEndHour}
                            onChange={(e) => setNewRoutineEndHour(e.target.value)}
                            className="w-12 px-1.5 py-0.5 bg-zinc-900 border border-zinc-700 rounded text-zinc-100 text-center"
                          />
                          :00
                        </label>
                        <label className="text-[11px] text-zinc-300 flex items-center gap-1 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={newRoutineMandatory}
                            onChange={(e) => setNewRoutineMandatory(e.target.checked)}
                          />
                          强制/必修
                        </label>
                        <button
                          type="button"
                          onClick={handleCreateCustomRoutine}
                          disabled={!newRoutineTitle.trim()}
                          className="px-3 py-1 rounded bg-sky-600 hover:bg-sky-500 disabled:opacity-40 text-white text-xs font-medium"
                        >
                          保存日程
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowAddRoutine(false)}
                          className="px-2 py-1 rounded border border-zinc-700 text-zinc-400 hover:text-zinc-200 text-xs"
                        >
                          取消
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {weeklySchedule.length === 0 ? (
                <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-3">
                  <div className="w-12 h-12 rounded-2xl bg-zinc-900 border border-zinc-800 flex items-center justify-center">
                    <ListChecks className="w-6 h-6 text-zinc-500" />
                  </div>
                  <div className="space-y-1 max-w-md">
                    <h4 className="text-sm font-semibold text-zinc-200">当前无强制固定日常（自由行动模式）</h4>
                    <p className="text-xs text-zinc-400 leading-relaxed">
                      武侠江湖、修仙界或非学生/非上班族状态不会强行塞入固定课表。你可以完全自由安排每天的行程，也可以随时在上方手动新增或在对话中定下新的固定日程（例如“每周五傍晚举行势力集会”）。
                    </p>
                  </div>
                  {onUpdateWeeklySchedule && !showAddRoutine && (
                    <button
                      type="button"
                      onClick={() => setShowAddRoutine(true)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs rounded-lg border border-sky-500/40 bg-sky-500/10 hover:bg-sky-500/20 text-sky-300 transition-colors"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      创建一条自定义周常日程
                    </button>
                  )}
                </div>
              ) : (
                <div className="flex-1 overflow-y-auto p-4 grid grid-cols-1 md:grid-cols-7 gap-2.5">
                  {[1, 2, 3, 4, 5, 6, 7].map((isoDay) => {
                    const isTodayCol = isoDay === todayWeekdayIso;
                    const items = weeklySchedule
                      .filter((it) => it.daysOfWeek.includes(isoDay))
                      .sort((a, b) => a.startHour * 60 + a.startMinute - (b.startHour * 60 + b.startMinute));

                    return (
                      <div
                        key={isoDay}
                        className={`rounded-lg border flex flex-col min-h-[240px] ${
                          isTodayCol
                            ? 'border-sky-500/50 bg-sky-950/20'
                            : 'border-zinc-800 bg-zinc-900/40'
                        }`}
                      >
                        <div
                          className={`px-3 py-2 border-b text-xs font-semibold flex items-center justify-between ${
                            isTodayCol
                              ? 'border-sky-500/30 text-sky-300'
                              : 'border-zinc-800 text-zinc-300'
                          }`}
                        >
                          <span>{WEEKDAY_NAMES_ISO[isoDay]}</span>
                          {isTodayCol && <span className="text-[10px] text-sky-400">今天</span>}
                        </div>

                        <div className="p-2 space-y-2 flex-1">
                          {items.length === 0 ? (
                            <div className="text-[11px] text-zinc-500 text-center py-6">自由活动</div>
                          ) : (
                            items.map((item) => {
                              const doneToday = isTodayCol && item.completedDateKeys?.includes(todayKey);
                              const excusedToday = isTodayCol && item.excusedDateKeys?.includes(todayKey);
                              const missedToday = isTodayCol && item.missedDateKeys?.includes(todayKey);
                              const sourceLabel = getScheduleSourceLabel(item);
                              const sourceGroup = inferScheduleSourceGroup(item);
                              const detail: CalendarEntryDetail = {
                                id: `wk_${isoDay}_${item.id}`,
                                kind: 'routine',
                                title: item.title,
                                subtitle: `${sourceLabel} · ${CATEGORY_LABELS[item.category] || '周常活动'} · ${item.mandatory ? '必修' : '选修/自由'}`,
                                dateLabel: `每${WEEKDAY_NAMES_ISO[isoDay]}`,
                                timeLabel: formatScheduleTimeRange(item),
                                location: item.location,
                                statusLabel: doneToday
                                  ? '今日已完成'
                                  : excusedToday
                                    ? '今日已请假'
                                    : missedToday
                                      ? '今日缺勤'
                                      : isTodayCol
                                        ? '今日待进行'
                                        : '每周例行',
                                description: item.description || '每周固定进行的日常日程安排。',
                                consequenceNote: computeSkipConsequenceHint(item, settingProfile),
                                scheduleItem: item,
                                isTodayRoutine: isTodayCol && !doneToday && !excusedToday && !missedToday,
                              };
                              return (
                                <div
                                  key={`${isoDay}_${item.id}`}
                                  onContextMenu={(e) => openContextMenu(e, detail)}
                                  className="p-2.5 rounded-md border border-zinc-800 bg-zinc-950/90 hover:border-zinc-600 transition-colors cursor-context-menu space-y-1"
                                >
                                  <div className="flex items-center justify-between gap-1">
                                    <span className="text-[10px] text-sky-400 tabular-nums font-medium">
                                      {formatScheduleTimeRange(item)}
                                    </span>
                                    {onUpdateWeeklySchedule && (
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          handleCancelSingleRoutine(item);
                                        }}
                                        className="text-[10px] text-zinc-500 hover:text-rose-400 transition-colors inline-flex items-center gap-0.5"
                                        title="取消此项日常活动（退课/退社/取消集会）"
                                      >
                                        <Trash2 className="w-2.5 h-2.5" />
                                        取消
                                      </button>
                                    )}
                                  </div>
                                  <div className="text-xs font-medium text-zinc-100 leading-snug">
                                    {item.title}
                                  </div>
                                  {item.location && (
                                    <div className="text-[10px] text-zinc-400 truncate">
                                      {item.location}
                                    </div>
                                  )}
                                  <div className="flex items-center justify-between gap-1 pt-1 text-[10px] flex-wrap">
                                    <span
                                      className={`px-1.5 py-0.5 rounded border ${
                                        sourceGroup === 'faction'
                                          ? 'border-purple-500/30 bg-purple-950/40 text-purple-300'
                                          : sourceGroup === 'work'
                                            ? 'border-emerald-500/30 bg-emerald-950/40 text-emerald-300'
                                            : sourceGroup === 'club'
                                              ? 'border-sky-500/30 bg-sky-950/40 text-sky-300'
                                              : 'border-zinc-700/80 bg-zinc-900/80 text-zinc-400'
                                      }`}
                                    >
                                      {sourceLabel}
                                    </span>
                                    <span className={item.mandatory ? 'text-amber-300/90' : 'text-zinc-500'}>
                                      {item.mandatory ? '必修' : '自由'}
                                    </span>
                                  </div>
                                  {(doneToday || excusedToday || missedToday) && (
                                    <div className="pt-0.5 text-[10px]">
                                      {doneToday && (
                                        <span className="inline-flex items-center gap-0.5 text-emerald-400">
                                          <CheckCircle2 className="w-3 h-3" /> 今日已上
                                        </span>
                                      )}
                                      {excusedToday && (
                                        <span className="inline-flex items-center gap-0.5 text-amber-300">
                                          <FileCheck2 className="w-3 h-3" /> 今日已请假
                                        </span>
                                      )}
                                      {missedToday && (
                                        <span className="inline-flex items-center gap-0.5 text-rose-400">
                                          <AlertTriangle className="w-3 h-3" /> 今日缺勤
                                        </span>
                                      )}
                                    </div>
                                  )}
                                </div>
                              );
                            })
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {activeTab === 'festivals' && (
            <div className="h-full overflow-y-auto p-5 grid grid-cols-1 lg:grid-cols-2 gap-5">
              {/* Left: Worldview Festivals & Annual Recurring Events */}
              <div className="border border-zinc-800 rounded-xl bg-zinc-900/35 flex flex-col overflow-hidden">
                <div className="px-4 py-3 border-b border-zinc-800 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-amber-400" />
                    <h3 className="text-sm font-semibold">世界观节日与年度固定活动</h3>
                  </div>
                  {onAddAnnualFestival && (
                    <button
                      onClick={() => setShowAddFest((v) => !v)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded-md border border-zinc-700 hover:bg-zinc-800 text-zinc-200"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      新增年度纪念日
                    </button>
                  )}
                </div>

                {showAddFest && (
                  <div className="p-3.5 border-b border-zinc-800 bg-zinc-900/70 space-y-2.5">
                    <div className="grid grid-cols-12 gap-2">
                      <input
                        type="text"
                        value={newFestName}
                        onChange={(e) => setNewFestName(e.target.value)}
                        placeholder="节日/纪念日名称（如：学园祭、纪念日）"
                        className="col-span-6 px-2.5 py-1.5 text-xs rounded bg-zinc-950 border border-zinc-700 text-zinc-100 focus:outline-none focus:border-sky-500"
                      />
                      <input
                        type="number"
                        min={1}
                        max={12}
                        value={newFestMonth}
                        onChange={(e) => setNewFestMonth(e.target.value)}
                        placeholder="月"
                        className="col-span-3 px-2 py-1.5 text-xs rounded bg-zinc-950 border border-zinc-700 text-zinc-100 tabular-nums"
                      />
                      <input
                        type="number"
                        min={1}
                        max={31}
                        value={newFestDay}
                        onChange={(e) => setNewFestDay(e.target.value)}
                        placeholder="日"
                        className="col-span-3 px-2 py-1.5 text-xs rounded bg-zinc-950 border border-zinc-700 text-zinc-100 tabular-nums"
                      />
                    </div>
                    <input
                      type="text"
                      value={newFestDesc}
                      onChange={(e) => setNewFestDesc(e.target.value)}
                      placeholder="活动简介（选填）"
                      className="w-full px-2.5 py-1.5 text-xs rounded bg-zinc-950 border border-zinc-700 text-zinc-100 focus:outline-none focus:border-sky-500"
                    />
                    <div className="flex items-center justify-between">
                      <label className="inline-flex items-center gap-1.5 text-xs text-zinc-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={newFestHoliday}
                          onChange={(e) => setNewFestHoliday(e.target.checked)}
                          className="rounded border-zinc-600"
                        />
                        当日放假（免必修课/考勤）
                      </label>
                      <button
                        onClick={handleCreateFestival}
                        disabled={!newFestName.trim()}
                        className="px-3 py-1 text-xs rounded bg-sky-600 hover:bg-sky-500 text-white disabled:opacity-40"
                      >
                        添加到日历
                      </button>
                    </div>
                  </div>
                )}

                <div className="divide-y divide-zinc-800/70">
                  {[...festivals]
                    .sort((a, b) => daysUntilAnnualMD(a.month, a.day) - daysUntilAnnualMD(b.month, b.day))
                    .map((f) => {
                      const until = daysUntilAnnualMD(f.month, f.day);
                      const detail: CalendarEntryDetail = {
                        id: `fdir_${f.id}`,
                        kind: 'festival',
                        title: f.name,
                        subtitle:
                          f.category === 'worldview'
                            ? '世界观专属节日'
                            : f.category === 'annual_event'
                              ? '年度固定活动'
                              : '传统/法定节日',
                        dateLabel: `每年 ${f.month}月${f.day}日`,
                        statusLabel: f.isHoliday ? '放假/休假日' : '常规庆典日',
                        description: f.description,
                      };
                      return (
                        <div
                          key={f.id}
                          onContextMenu={(e) => openContextMenu(e, detail)}
                          className="px-4 py-3 hover:bg-zinc-800/40 transition-colors cursor-context-menu flex items-start justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-semibold text-amber-200">{f.name}</span>
                              {f.isHoliday && (
                                <span className="text-[10px] text-emerald-400">休假</span>
                              )}
                              {f.category === 'worldview' && (
                                <span className="text-[10px] text-sky-400">世界观专属</span>
                              )}
                            </div>
                            <p className="text-[11px] text-zinc-400 mt-0.5 line-clamp-2">
                              {f.description}
                            </p>
                          </div>
                          <div className="text-right shrink-0 tabular-nums">
                            <div className="text-xs font-medium text-zinc-200">
                              {f.month}月{f.day}日
                            </div>
                            <div className="text-[10px] text-zinc-500">
                              {until === 0 ? '就是今天' : `${until} 天后`}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                </div>
              </div>

              {/* Right: Birthdays */}
              <div className="border border-zinc-800 rounded-xl bg-zinc-900/35 flex flex-col overflow-hidden">
                <div className="px-4 py-3 border-b border-zinc-800 flex items-center gap-2">
                  <Cake className="w-4 h-4 text-rose-400" />
                  <h3 className="text-sm font-semibold">人物生日簿</h3>
                </div>
                <div className="divide-y divide-zinc-800/70">
                  {birthdaysList.length === 0 ? (
                    <div className="p-6 text-center text-xs text-zinc-500">暂无已记录的生日信息</div>
                  ) : (
                    [...birthdaysList]
                      .sort((a, b) => daysUntilAnnualMD(a.month, a.day) - daysUntilAnnualMD(b.month, b.day))
                      .map((b) => {
                        const until = daysUntilAnnualMD(b.month, b.day);
                        const detail: CalendarEntryDetail = {
                          id: `bdir_${b.id}`,
                          kind: 'birthday',
                          title: `${b.name} 生日`,
                          subtitle: `${b.role}${b.age ? ` · 当前 ${b.age} 岁` : ''}`,
                          dateLabel: `每年 ${b.birthdayText}`,
                          participants: [b.name],
                          statusLabel: until === 0 ? '今天过生日！' : `距离下次生日还有 ${until} 天`,
                          description: `${b.name}（${b.role}）的年度生日。当日互动或赠礼可触发专属庆生剧情。`,
                        };
                        return (
                          <div
                            key={b.id}
                            onContextMenu={(e) => openContextMenu(e, detail)}
                            className="px-4 py-3 hover:bg-zinc-800/40 transition-colors cursor-context-menu flex items-center justify-between gap-3"
                          >
                            <div>
                              <div className="text-xs font-semibold text-rose-200">{b.name}</div>
                              <div className="text-[11px] text-zinc-400 mt-0.5">
                                {b.role}
                                {b.age ? ` · ${b.age}岁` : ''}
                              </div>
                            </div>
                            <div className="text-right tabular-nums">
                              <div className="text-xs font-medium text-zinc-200">{b.birthdayText}</div>
                              <div className={`text-[10px] ${until === 0 ? 'text-rose-400 font-semibold' : 'text-zinc-500'}`}>
                                {until === 0 ? '就是今天' : `${until} 天后`}
                              </div>
                            </div>
                          </div>
                        );
                      })
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Right-click Detailed Inspection Popover */}
      {contextMenu && (
        <div
          ref={popoverRef}
          style={{ left: contextMenu.x, top: contextMenu.y }}
          className="fixed z-[60] w-[336px] max-w-[92vw] rounded-xl border border-zinc-700 bg-zinc-900 shadow-2xl p-4 text-zinc-100 space-y-2.5"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="text-[10px] uppercase tracking-wider text-sky-400 font-medium">
                {entryStyle(contextMenu.entry.kind).label}详情
              </div>
              <h4 className="text-sm font-semibold text-zinc-50 mt-0.5">
                {contextMenu.entry.title}
              </h4>
              {contextMenu.entry.subtitle && (
                <div className="text-[11px] text-zinc-400 mt-0.5">{contextMenu.entry.subtitle}</div>
              )}
            </div>
            <button
              onClick={() => setContextMenu(null)}
              className="p-1 rounded hover:bg-zinc-800 text-zinc-400 hover:text-zinc-100"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="space-y-1.5 text-xs text-zinc-300 border-t border-b border-zinc-800 py-2.5">
            <div className="flex items-center gap-2">
              <CalendarIcon className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
              <span className="tabular-nums">{contextMenu.entry.dateLabel}</span>
            </div>
            {contextMenu.entry.timeLabel && (
              <div className="flex items-center gap-2">
                <Clock className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                <span className="tabular-nums">{contextMenu.entry.timeLabel}</span>
              </div>
            )}
            {contextMenu.entry.location && (
              <div className="flex items-center gap-2">
                <MapPin className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                <span>{contextMenu.entry.location}</span>
              </div>
            )}
            {contextMenu.entry.participants && contextMenu.entry.participants.length > 0 && (
              <div className="flex items-center gap-2">
                <Users className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                <span>相关人物：{contextMenu.entry.participants.join('、')}</span>
              </div>
            )}
            {contextMenu.entry.statusLabel && (
              <div className="flex items-center gap-2">
                <BookOpen className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                <span>状态：{contextMenu.entry.statusLabel}</span>
              </div>
            )}
          </div>

          <p className="text-xs text-zinc-200 leading-relaxed whitespace-pre-wrap">
            {contextMenu.entry.description}
          </p>

          {contextMenu.entry.conditionsText && (
            <div className="text-[11px] text-zinc-400 bg-zinc-950/80 border border-zinc-800 rounded-md px-2.5 py-1.5">
              {contextMenu.entry.conditionsText}
            </div>
          )}

          {contextMenu.entry.consequenceNote && (
            <div className="text-[11px] text-amber-200/90 bg-amber-950/30 border border-amber-500/25 rounded-md px-2.5 py-1.5">
              {contextMenu.entry.consequenceNote}
            </div>
          )}

          {contextMenu.entry.isTodayRoutine && contextMenu.entry.scheduleItem && (
            <div className="flex items-center gap-2 pt-1">
              {onAttendScheduleItem && (
                <button
                  disabled={disabled}
                  onClick={() => {
                    onAttendScheduleItem(contextMenu.entry.scheduleItem!);
                    setContextMenu(null);
                    onClose();
                  }}
                  className="flex-1 py-1.5 text-xs font-medium rounded-md bg-sky-600 hover:bg-sky-500 text-white disabled:opacity-50"
                >
                  立即参加此日程
                </button>
              )}
              {contextMenu.entry.scheduleItem.mandatory && onRequestLeaveScheduleItem && (
                <button
                  disabled={disabled}
                  onClick={() => {
                    onRequestLeaveScheduleItem(contextMenu.entry.scheduleItem!);
                    setContextMenu(null);
                    onClose();
                  }}
                  className="px-3 py-1.5 text-xs font-medium rounded-md border border-zinc-700 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 disabled:opacity-50"
                >
                  请假
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
