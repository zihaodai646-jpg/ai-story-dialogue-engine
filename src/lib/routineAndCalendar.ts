import type {
  Character,
  ChatBubbleItem,
  GameState,
  ProactiveMessageItem,
  ProactiveSmsType,
  WeeklyScheduleCategory,
  WeeklyScheduleItem,
  WorldEventNode,
  WorldFestival,
  WorldSettingProfile,
} from '../types';
import { distance2D, normalizeLocationKey } from './spatial';

export const WEEKDAY_NAMES_ISO = ['', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六', '星期日'];
export const WEEKDAY_SHORT_ISO = ['', '周一', '周二', '周三', '周四', '周五', '周六', '周日'];

export function formatHM(hour: number, minute: number): string {
  const h = Math.max(0, Math.min(23, Math.floor(hour || 0)));
  const m = Math.max(0, Math.min(59, Math.floor(minute || 0)));
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function formatScheduleTimeRange(item: Pick<WeeklyScheduleItem, 'startHour' | 'startMinute' | 'endHour' | 'endMinute'>): string {
  return `${formatHM(item.startHour, item.startMinute)}-${formatHM(item.endHour, item.endMinute)}`;
}

export function getDateKey(year: number, month: number, dayOfMonth: number): string {
  return `${Math.floor(year)}-${Math.floor(month)}-${Math.floor(dayOfMonth)}`;
}

export function getIsoWeekdayFromDate(year: number, month: number, dayOfMonth: number): number {
  const d = new Date(Date.UTC(year, month - 1, dayOfMonth)).getUTCDay();
  return d === 0 ? 7 : d; // 1=Mon ... 7=Sun
}

export function getIsoWeekdayFromLabel(weekday?: string, year?: number, month?: number, dayOfMonth?: number): number {
  if (weekday) {
    const map: Record<string, number> = {
      星期一: 1, 周一: 1,
      星期二: 2, 周二: 2,
      星期三: 3, 周三: 3,
      星期四: 4, 周四: 4,
      星期五: 5, 周五: 5,
      星期六: 6, 周六: 6,
      星期日: 7, 星期天: 7, 周日: 7, 周天: 7,
    };
    const key = weekday.trim();
    if (map[key]) return map[key];
  }
  if (year && month && dayOfMonth) {
    return getIsoWeekdayFromDate(year, month, dayOfMonth);
  }
  return 1;
}

export function addDaysToCalendar(
  year: number,
  month: number,
  dayOfMonth: number,
  deltaDays: number
): { year: number; month: number; dayOfMonth: number; isoWeekday: number; weekdayLabel: string; dateKey: string } {
  const dt = new Date(Date.UTC(year, month - 1, dayOfMonth + deltaDays));
  const y = dt.getUTCFullYear();
  const m = dt.getUTCMonth() + 1;
  const d = dt.getUTCDate();
  const dow = dt.getUTCDay();
  const iso = dow === 0 ? 7 : dow;
  return {
    year: y,
    month: m,
    dayOfMonth: d,
    isoWeekday: iso,
    weekdayLabel: WEEKDAY_NAMES_ISO[iso],
    dateKey: getDateKey(y, m, d),
  };
}

export function daysBetweenDates(
  y1: number,
  m1: number,
  d1: number,
  y2: number,
  m2: number,
  d2: number
): number {
  const t1 = Date.UTC(y1, m1 - 1, d1);
  const t2 = Date.UTC(y2, m2 - 1, d2);
  return Math.round((t2 - t1) / 86400000);
}

/**
 * Classifies the world setting to tailor weekly routine schedules and truancy/absence consequences
 * (e.g. strict high school vs elite academy vs university vs corporate vs cultivation).
 */
export function detectWorldSettingProfile(
  loreText: string = '',
  location: string = '',
  protagonistIdentity: string = '',
  templateName: string = ''
): WorldSettingProfile {
  const txt = `${templateName} ${protagonistIdentity} ${location} ${loreText.slice(0, 2000)}`;
  if (/修真|修仙|宗门|灵气|金丹|筑基|炼气|御剑|魔宗|仙宗|道统|武魂|魂师/.test(txt)) {
    return 'cultivation';
  }
  if (/古代|王朝|皇宫|江湖|朝堂|王爷|书院|县衙|武林|镖局/.test(txt)) {
    return 'ancient';
  }
  if (/贵族学院|贵族学校|私立名校|圣路易斯|圣樱|贵族高中|皇家学院|大小姐学院|国际贵族|寄宿学院|学园都市/.test(txt)) {
    return 'elite_academy';
  }
  if (/大学|本科|研究生|大一|大二|大三|大四|教授|高等代数|拓扑学|微积分|系主任|选修课|学院|高校|校园科研/.test(txt)) {
    return 'university';
  }
  if (/高中|高一|高二|高三|中学|初三|班主任|高考|教导主任|晚自习|早读/.test(txt)) {
    return 'strict_high_school';
  }
  if (/公司|集团|职场|总裁|写字楼|上班|员工|部门经理|创业|科技公司|事务所|医院|研究院/.test(txt)) {
    return 'corporate';
  }
  if (/学校|教室|操场|社团|同学|学姐|学妹|宿舍/.test(txt)) {
    return 'university';
  }
  return 'modern_general';
}

export const BUILTIN_TRADITIONAL_FESTIVALS: WorldFestival[] = [
  { id: 'fest_new_year', name: '元旦', month: 1, day: 1, category: 'traditional', description: '公历新年第一天，全城放假迎新。', isHoliday: true, recurringAnnual: true },
  { id: 'fest_valentine', name: '情人节', month: 2, day: 14, category: 'traditional', description: '适合约会、互赠巧克力与心意礼物的浪漫节日。', isHoliday: false, recurringAnnual: true },
  { id: 'fest_qingming', name: '清明节', month: 4, day: 5, category: 'traditional', description: '踏青扫墓的传统节气假期。', isHoliday: true, recurringAnnual: true },
  { id: 'fest_labor', name: '劳动节', month: 5, day: 1, category: 'traditional', description: '春季小长假，商业街与景点人流如织。', isHoliday: true, recurringAnnual: true },
  { id: 'fest_youth', name: '青年节', month: 5, day: 4, category: 'traditional', description: '校园与青年群体常有纪念与社团展演。', isHoliday: false, recurringAnnual: true },
  { id: 'fest_teachers', name: '教师节', month: 9, day: 10, category: 'traditional', description: '向师长致意的节日，校园内常有献花与谢师活动。', isHoliday: false, recurringAnnual: true },
  { id: 'fest_national_1', name: '国庆节', month: 10, day: 1, category: 'traditional', description: '盛大法定长假首日，各处张灯结彩。', isHoliday: true, recurringAnnual: true },
  { id: 'fest_halloween', name: '万圣夜', month: 10, day: 31, category: 'traditional', description: '变装派对与夜间主题活动云集。', isHoliday: false, recurringAnnual: true },
  { id: 'fest_christmas_eve', name: '平安夜', month: 12, day: 24, category: 'traditional', description: '冬夜街灯璀璨，互赠平安果与约会的高峰夜晚。', isHoliday: false, recurringAnnual: true },
  { id: 'fest_christmas', name: '圣诞节', month: 12, day: 25, category: 'traditional', description: '冬季欢庆与聚会日。', isHoliday: false, recurringAnnual: true },
  { id: 'fest_nye', name: '跨年夜', month: 12, day: 31, category: 'traditional', description: '岁末倒计时与烟火晚会，适合与重要之人共度。', isHoliday: false, recurringAnnual: true },
];

export function generateDefaultWorldFestivals(
  loreText: string = '',
  profile?: WorldSettingProfile
): WorldFestival[] {
  const effectiveProfile = profile || detectWorldSettingProfile(loreText);
  const custom: WorldFestival[] = [];

  if (effectiveProfile === 'elite_academy') {
    custom.push(
      { id: 'fest_world_open', name: '秋季开学典礼', month: 9, day: 1, category: 'school', description: '学院礼堂举行盛大开学致辞与新生授徽仪式。', isHoliday: false, recurringAnnual: true },
      { id: 'fest_world_gala', name: '学院文化祭', month: 10, day: 18, category: 'school', description: '各大社团与名门子弟筹办的年度盛会，晚间举行化妆舞会。', isHoliday: true, recurringAnnual: true },
      { id: 'fest_world_founder', name: '校庆纪念日', month: 11, day: 15, category: 'school', description: '创校纪念日，全院放假一天并举办校友慈善晚宴。', isHoliday: true, recurringAnnual: true },
      { id: 'fest_world_winter_ball', name: '冬季慈善假面舞会', month: 12, day: 20, category: 'worldview', description: '贵族学院传统的年终社交盛事，重要家族悉数到场。', isHoliday: false, recurringAnnual: true },
      { id: 'fest_world_spring_cup', name: '春季院际杯', month: 4, day: 22, category: 'school', description: '剑道、马术、网球与学术辩论的跨校交流赛。', isHoliday: false, recurringAnnual: true }
    );
  } else if (effectiveProfile === 'university') {
    custom.push(
      { id: 'fest_world_term', name: '秋季开学日', month: 9, day: 1, category: 'school', description: '新学期选课与返校报到。', isHoliday: false, recurringAnnual: true },
      { id: 'fest_world_club_fair', name: '百团大战招新日', month: 9, day: 16, category: 'school', description: '全校社团集中摆摊招新，可自由更换或加入心仪社团。', isHoliday: false, recurringAnnual: true },
      { id: 'fest_world_sports', name: '秋季校运会', month: 10, day: 24, category: 'school', description: '全校停课举办田径与趣味运动会。', isHoliday: true, recurringAnnual: true },
      { id: 'fest_world_anniv', name: '校庆日', month: 11, day: 12, category: 'school', description: '建校周年纪念，举办学术论坛与草坪音乐节。', isHoliday: false, recurringAnnual: true },
      { id: 'fest_world_midterm', name: '期中考核周', month: 11, day: 6, category: 'school', description: '主干专业课集中随堂测验与论文提交。', isHoliday: false, recurringAnnual: true }
    );
  } else if (effectiveProfile === 'strict_high_school') {
    custom.push(
      { id: 'fest_world_term', name: '开学摸底考', month: 9, day: 2, category: 'school', description: '新学期全年级摸底测试，决定座位与重点关注名单。', isHoliday: false, recurringAnnual: true },
      { id: 'fest_world_sports', name: '秋季运动会', month: 10, day: 15, category: 'school', description: '难得停课两天的校园盛会。', isHoliday: true, recurringAnnual: true },
      { id: 'fest_world_midterm', name: '期中联考', month: 11, day: 10, category: 'school', description: '全市重点中学统一联考，紧接家长会。', isHoliday: false, recurringAnnual: true },
      { id: 'fest_world_art', name: '元旦文艺汇演', month: 12, day: 30, category: 'school', description: '各班排练节目登台演出，傍晚自由庆祝。', isHoliday: false, recurringAnnual: true }
    );
  } else if (effectiveProfile === 'corporate') {
    custom.push(
      { id: 'fest_world_q3', name: '季度战略复盘日', month: 9, day: 28, category: 'annual_event', description: '各部门汇报季度业绩与下季度预算。', isHoliday: false, recurringAnnual: true },
      { id: 'fest_world_summit', name: '城市行业峰会', month: 10, day: 20, category: 'worldview', description: '业界大佬与合作方齐聚的高端酒会与论坛。', isHoliday: false, recurringAnnual: true },
      { id: 'fest_world_gala', name: '集团年终盛典', month: 12, day: 28, category: 'annual_event', description: '年度颁奖、晚宴与核心人脉社交场合。', isHoliday: true, recurringAnnual: true },
      { id: 'fest_world_found', name: '公司周年庆', month: 5, day: 18, category: 'anniversary', description: '公司创立纪念日，发放津贴并举办团建。', isHoliday: true, recurringAnnual: true }
    );
  } else if (effectiveProfile === 'cultivation' || effectiveProfile === 'ancient') {
    custom.push(
      { id: 'fest_world_lantern', name: '上元灯会', month: 2, day: 15, category: 'worldview', description: '满城花灯如昼，坊市夜间彻夜开放，偶遇奇缘频发。', isHoliday: true, recurringAnnual: true },
      { id: 'fest_world_tournament', name: '宗门秋季大比', month: 9, day: 15, category: 'worldview', description: '检验弟子修为与功法造诣的年度盛会，优胜者赐秘宝灵石。', isHoliday: true, recurringAnnual: true },
      { id: 'fest_world_spirit_tide', name: '星月灵潮夜', month: 10, day: 12, category: 'worldview', description: '天地灵气最为充沛的奇异之夜，吐纳修炼事半功倍。', isHoliday: false, recurringAnnual: true },
      { id: 'fest_world_winter', name: '冬至祭典', month: 12, day: 21, category: 'worldview', description: '岁寒大祭，宗门/城中设宴酬谢天地师祖。', isHoliday: true, recurringAnnual: true }
    );
  } else {
    custom.push(
      { id: 'fest_world_market', name: '城市秋日市集', month: 9, day: 20, category: 'worldview', description: '中心广场举办手工艺与美食夜集，适合同行闲逛。', isHoliday: false, recurringAnnual: true },
      { id: 'fest_world_fireworks', name: '滨江烟火节', month: 10, day: 15, category: 'worldview', description: '年度大型沿江烟火汇演，夜晚人潮涌动。', isHoliday: false, recurringAnnual: true },
      { id: 'fest_world_music', name: '冬日星光音乐节', month: 12, day: 18, category: 'worldview', description: '冬季露天音乐演出与跨界社交聚会。', isHoliday: false, recurringAnnual: true }
    );
  }

  return mergeWorldFestivals(BUILTIN_TRADITIONAL_FESTIVALS, custom);
}

export function mergeWorldFestivals(
  existing?: WorldFestival[],
  incoming?: WorldFestival[]
): WorldFestival[] {
  const out: WorldFestival[] = [];
  const seen = new Set<string>();
  for (const f of [...(existing || []), ...(incoming || [])]) {
    if (!f || !f.name) continue;
    const m = Math.max(1, Math.min(12, Math.floor(Number(f.month) || 1)));
    const d = Math.max(1, Math.min(31, Math.floor(Number(f.day) || 1)));
    const key = `${m}-${d}-${f.name.trim()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      id: f.id || `fest_${m}_${d}_${out.length}`,
      name: f.name.trim(),
      month: m,
      day: d,
      category: f.category || 'worldview',
      description: String(f.description || f.name).trim(),
      isHoliday: Boolean(f.isHoliday),
      recurringAnnual: f.recurringAnnual !== false,
      addedDay: f.addedDay,
    });
  }
  return out;
}

export function getFestivalsForDate(
  month: number,
  dayOfMonth: number,
  worldFestivals?: WorldFestival[]
): WorldFestival[] {
  const pool =
    Array.isArray(worldFestivals) && worldFestivals.length > 0
      ? worldFestivals
      : BUILTIN_TRADITIONAL_FESTIVALS;
  return pool.filter((f) => f.month === month && f.day === dayOfMonth);
}

export function isHolidayDate(
  month: number,
  dayOfMonth: number,
  isoWeekday: number,
  worldFestivals?: WorldFestival[]
): boolean {
  if (isoWeekday === 6 || isoWeekday === 7) return true;
  return getFestivalsForDate(month, dayOfMonth, worldFestivals).some((f) => f.isHoliday);
}

export const SCHEDULE_SOURCE_LABELS: Record<string, string> = {
  school: '学校课表',
  club: '校园社团',
  work: '公司考勤',
  faction: '势力集会',
  personal: '个人日常',
};

export function inferScheduleSourceGroup(item: Pick<WeeklyScheduleItem, 'sourceGroup' | 'category' | 'title'>): string {
  if (item.sourceGroup && item.sourceGroup.trim()) return item.sourceGroup.trim();
  const title = String(item.title || '');
  if (/势力|门派|帮派|堂口|长老会|宗门|公会|组织|集会|家族会议|部属/.test(title)) return 'faction';
  if (item.category === 'class') return 'school';
  if (item.category === 'club') return 'club';
  if (item.category === 'work') return 'work';
  if (item.category === 'meeting') {
    if (/学生会|班会|班级/.test(title)) return 'school';
    if (/公司|部门|项目|晨会|周会/.test(title)) return 'work';
    return 'faction';
  }
  return 'personal';
}

export function getScheduleSourceLabel(item: Pick<WeeklyScheduleItem, 'sourceGroup' | 'sourceLabel' | 'category' | 'title'>): string {
  if (item.sourceLabel && item.sourceLabel.trim()) return item.sourceLabel.trim();
  const grp = inferScheduleSourceGroup(item);
  return SCHEDULE_SOURCE_LABELS[grp] || grp;
}

/**
 * Determines whether a world setting should auto-generate fixed weekly routines by default.
 * Only students (high school / elite academy / university) and office workers (corporate)
 * automatically receive fixed weekly routines; wuxia / ancient / cultivation / free modern
 * worlds stay free unless the protagonist explicitly adds routines (e.g. faction weekly meetings).
 */
export function shouldWorldProfileHaveDefaultSchedule(
  profile: WorldSettingProfile,
  state?: Partial<GameState>
): boolean {
  if (
    profile === 'strict_high_school' ||
    profile === 'elite_academy' ||
    profile === 'university' ||
    profile === 'corporate'
  ) {
    // Even in modern/school/corporate, if protagonist explicitly already graduated/retired in flags, don't regenerate
    const flags = state?.Plot_Flags || {};
    if (flags.Graduated_School && (profile === 'strict_high_school' || profile === 'elite_academy' || profile === 'university')) {
      return false;
    }
    if (flags.Resigned_Job && profile === 'corporate') {
      return false;
    }
    return true;
  }

  // Wuxia, ancient, cultivation, and free modern worlds do NOT force fixed daily classes/work!
  // Only opt in if protagonist's explicit identity is a modern student or salaried employee.
  if (profile === 'modern_general') {
    const idText = `${state?.Protagonist?.Identity || ''} ${state?.Protagonist?.Bio || ''}`;
    if (/(?:在校学生|高中生|大学生|研究生|上班族|公司职员|白领|打工人|实习生|员工|社畜)/.test(idText)) {
      return true;
    }
  }
  return false;
}

const LEGACY_FREE_WORLD_SCHEDULE_IDS = new Set([
  'wk_cult_morning',
  'wk_cult_lecture',
  'wk_cult_duty',
  'wk_gen_study',
  'wk_gen_club',
  'wk_gen_sync',
]);

/**
 * Hydrates Weekly_Schedule cleanly while respecting:
 * 1. Free worlds (wuxia/ancient/cultivation/free modern) start with [] instead of forced routines.
 * 2. Already initialized or graduated/cleared schedules stay empty rather than respawning.
 * 3. Legacy saves in free worlds that previously received hardcoded wk_cult_* / wk_gen_* defaults are cleaned up.
 */
export function hydrateWeeklySchedule(
  state: Partial<GameState>,
  profileOverride?: WorldSettingProfile
): { schedule: WeeklyScheduleItem[]; initialized: boolean } {
  const lore = `${state.World_Lore || ''} ${state.Plot_Outline || ''} ${state.Template_Description || ''}`;
  const profile =
    profileOverride ||
    state.World_Setting_Profile ||
    detectWorldSettingProfile(lore, state.Location || '', state.Protagonist?.Identity || '', state.Template_Name || '');

  const hasExistingArray = Array.isArray(state.Weekly_Schedule);
  const existing = hasExistingArray ? (state.Weekly_Schedule as WeeklyScheduleItem[]) : [];

  // Clean legacy auto-injected defaults in free worlds (ancient / cultivation / non-student modern)
  if (existing.length > 0 && !shouldWorldProfileHaveDefaultSchedule(profile, state)) {
    const cleaned = existing.filter((it) => it && !LEGACY_FREE_WORLD_SCHEDULE_IDS.has(it.id));
    if (cleaned.length !== existing.length) {
      return {
        schedule: cleaned.map((it) => ({
          ...it,
          sourceGroup: inferScheduleSourceGroup(it),
          sourceLabel: getScheduleSourceLabel(it),
        })),
        initialized: true,
      };
    }
  }

  // If already initialized or explicitly set (including [] after graduation or on free templates), keep as-is
  if (state.Weekly_Schedule_Initialized === true || (hasExistingArray && existing.length > 0)) {
    return {
      schedule: existing.map((it) => ({
        ...it,
        sourceGroup: inferScheduleSourceGroup(it),
        sourceLabel: getScheduleSourceLabel(it),
      })),
      initialized: true,
    };
  }

  // If Weekly_Schedule was explicitly set to [] on a free world, respect it
  if (hasExistingArray && !shouldWorldProfileHaveDefaultSchedule(profile, state)) {
    return { schedule: [], initialized: true };
  }

  // First-time hydration for student/office-worker settings
  const generated = generateDefaultWeeklySchedule({ ...state, World_Setting_Profile: profile });
  return { schedule: generated, initialized: true };
}

/**
 * Generates a realistic, setting-grounded Mon–Sun Weekly_Schedule ONLY for student/office-worker settings.
 * Wuxia, ancient, cultivation, and free modern worlds return [] by default.
 */
export function generateDefaultWeeklySchedule(state: Partial<GameState>): WeeklyScheduleItem[] {
  const lore = `${state.World_Lore || ''} ${state.Plot_Outline || ''} ${state.Template_Description || ''}`;
  const profile =
    state.World_Setting_Profile ||
    detectWorldSettingProfile(lore, state.Location || '', state.Protagonist?.Identity || '', state.Template_Name || '');

  if (!shouldWorldProfileHaveDefaultSchedule(profile, state)) {
    return [];
  }

  const findLoc = (regex: RegExp, fallback: string): string => {
    const hit = (state.World_Locations || []).find(
      (l) => regex.test(l.name) || (l.aliases || []).some((a) => regex.test(a))
    );
    return hit?.name || fallback;
  };

  if (profile === 'university') {
    const teachingLoc = findLoc(/教学楼|教室/, '主教学楼');
    const labLoc = findLoc(/实验楼|实验室/, '理科实验楼');
    const fieldLoc = findLoc(/操场|运动场|体育馆/, '田径操场');
    const libLoc = findLoc(/图书馆/, '校园图书馆');
    return [
      {
        id: 'wk_alg_mon_wed',
        title: '第一节：高等代数',
        category: 'class',
        sourceGroup: 'school',
        sourceLabel: '大学课表',
        daysOfWeek: [1, 3],
        startHour: 8,
        startMinute: 0,
        endHour: 9,
        endMinute: 40,
        location: teachingLoc,
        mandatory: true,
        description: '核心专业基础大课，偶尔随堂点名并计入平时分。',
        rewardHint: { intelligence: 0.25, stamina: -10 },
        skipPenaltyLevel: 'moderate',
        active: true,
      },
      {
        id: 'wk_topo_mon_thu',
        title: '第二节：拓扑学导论',
        category: 'class',
        sourceGroup: 'school',
        sourceLabel: '大学课表',
        daysOfWeek: [1, 4],
        startHour: 10,
        startMinute: 0,
        endHour: 11,
        endMinute: 40,
        location: teachingLoc,
        mandatory: true,
        description: '抽象而烧脑的数理进阶课程，认真听讲可稳步锻炼思维。',
        rewardHint: { intelligence: 0.3, stamina: -12 },
        skipPenaltyLevel: 'moderate',
        active: true,
      },
      {
        id: 'wk_eng_tue_fri',
        title: '第一节：大学英语精读',
        category: 'class',
        sourceGroup: 'school',
        sourceLabel: '大学课表',
        daysOfWeek: [2, 5],
        startHour: 8,
        startMinute: 30,
        endHour: 10,
        endMinute: 0,
        location: teachingLoc,
        mandatory: true,
        description: '语言表达与分组讨论课，课堂互动能略微锻炼社交从容感。',
        rewardHint: { intelligence: 0.15, charm: 0.1, stamina: -8 },
        skipPenaltyLevel: 'mild',
        active: true,
      },
      {
        id: 'wk_lab_wed_pm',
        title: '下午：专业实验与研讨',
        category: 'class',
        sourceGroup: 'school',
        sourceLabel: '大学课表',
        daysOfWeek: [3],
        startHour: 14,
        startMinute: 0,
        endHour: 16,
        endMinute: 0,
        location: labLoc,
        mandatory: true,
        description: '需要签到的分组实验课，缺席会影响实验成绩。',
        rewardHint: { intelligence: 0.25, stamina: -12 },
        skipPenaltyLevel: 'moderate',
        active: true,
      },
      {
        id: 'wk_club_tue_thu',
        title: '社团活动：足球社例行训练',
        category: 'club',
        sourceGroup: 'club',
        sourceLabel: '校园社团',
        daysOfWeek: [2, 4],
        startHour: 16,
        startMinute: 30,
        endHour: 18,
        endMinute: 0,
        location: fieldLoc,
        mandatory: false,
        description: '固定社团活动（可通过剧情改换、退出或新增其他社团）。',
        rewardHint: { charm: 0.15, stamina: -14, status: 4 },
        skipPenaltyLevel: 'mild',
        active: true,
      },
      {
        id: 'wk_reading_sat',
        title: '周末自由研习与社团交流',
        category: 'habit',
        sourceGroup: 'school',
        sourceLabel: '大学课表',
        daysOfWeek: [6],
        startHour: 10,
        startMinute: 0,
        endHour: 11,
        endMinute: 30,
        location: libLoc,
        mandatory: false,
        description: '周末自主巩固功课或整理笔记的清静时段。',
        rewardHint: { intelligence: 0.2, stamina: -6 },
        skipPenaltyLevel: 'none',
        active: true,
      },
    ];
  }

  if (profile === 'elite_academy') {
    const teachingLoc = findLoc(/教学楼|教室/, '主教学楼');
    const gardenLoc = findLoc(/花园|礼堂|会所|操场/, '学院活动区');
    const labLoc = findLoc(/实验楼|画室|图书馆/, '艺术与实验馆');
    return [
      {
        id: 'wk_elite_math',
        title: '第一节：高等数学与逻辑',
        category: 'class',
        sourceGroup: 'school',
        sourceLabel: '学院课表',
        daysOfWeek: [1, 3, 5],
        startHour: 8,
        startMinute: 30,
        endHour: 10,
        endMinute: 0,
        location: teachingLoc,
        mandatory: true,
        description: '学院精英班必修课程，缺席将由教务与学生会纪检登记学分扣减。',
        rewardHint: { intelligence: 0.25, stamina: -10 },
        skipPenaltyLevel: 'moderate',
        active: true,
      },
      {
        id: 'wk_elite_econ',
        title: '第二节：经济金融与社交礼仪',
        category: 'class',
        sourceGroup: 'school',
        sourceLabel: '学院课表',
        daysOfWeek: [2, 4],
        startHour: 10,
        startMinute: 15,
        endHour: 11,
        endMinute: 45,
        location: teachingLoc,
        mandatory: true,
        description: '贵族学院特色选修必修课，兼修格局、谈吐与商业基础。',
        rewardHint: { intelligence: 0.15, charm: 0.2, stamina: -8 },
        skipPenaltyLevel: 'mild',
        active: true,
      },
      {
        id: 'wk_elite_club',
        title: '社团活动：击剑/网球沙龙',
        category: 'club',
        sourceGroup: 'club',
        sourceLabel: '校园社团',
        daysOfWeek: [2, 4],
        startHour: 15,
        startMinute: 30,
        endHour: 17,
        endMinute: 0,
        location: gardenLoc,
        mandatory: false,
        description: '贵族学院下午固定社团时光，可在剧情中申请转入计算机社、美术社或退出。',
        rewardHint: { charm: 0.2, stamina: -10, status: 4 },
        skipPenaltyLevel: 'none',
        active: true,
      },
      {
        id: 'wk_elite_council',
        title: '学生会与班级沙龙例会',
        category: 'meeting',
        sourceGroup: 'school',
        sourceLabel: '学院课表',
        daysOfWeek: [5],
        startHour: 15,
        startMinute: 0,
        endHour: 16,
        endMinute: 15,
        location: labLoc,
        mandatory: true,
        description: '通报本周学院事务、舞会筹备与纪检风纪评分。',
        rewardHint: { charm: 0.15, intelligence: 0.1, stamina: -6 },
        skipPenaltyLevel: 'mild',
        active: true,
      },
    ];
  }

  if (profile === 'strict_high_school') {
    const teachingLoc = findLoc(/教学楼|教室/, '高二教学楼');
    const fieldLoc = findLoc(/操场|运动场/, '学校操场');
    return [
      {
        id: 'wk_hs_morning',
        title: '早读与第一节：数学/理综主课',
        category: 'class',
        sourceGroup: 'school',
        sourceLabel: '高中课表',
        daysOfWeek: [1, 2, 3, 4, 5],
        startHour: 7,
        startMinute: 30,
        endHour: 9,
        endMinute: 45,
        location: teachingLoc,
        mandatory: true,
        description: '普通重点高中严格考勤的上午主课，未请假旷课将被班主任严厉追责并通知家长。',
        rewardHint: { intelligence: 0.2, stamina: -12 },
        skipPenaltyLevel: 'severe',
        active: true,
      },
      {
        id: 'wk_hs_second',
        title: '上午后半段：语文/英语精讲',
        category: 'class',
        sourceGroup: 'school',
        sourceLabel: '高中课表',
        daysOfWeek: [1, 2, 3, 4, 5],
        startHour: 10,
        startMinute: 0,
        endHour: 11,
        endMinute: 50,
        location: teachingLoc,
        mandatory: true,
        description: '上午第二阶段主干课程。',
        rewardHint: { intelligence: 0.15, stamina: -10 },
        skipPenaltyLevel: 'severe',
        active: true,
      },
      {
        id: 'wk_hs_afternoon',
        title: '下午课程与随堂测验',
        category: 'class',
        sourceGroup: 'school',
        sourceLabel: '高中课表',
        daysOfWeek: [1, 2, 3, 4, 5],
        startHour: 14,
        startMinute: 0,
        endHour: 16,
        endMinute: 30,
        location: teachingLoc,
        mandatory: true,
        description: '下午常规正课与周测，需请假方可离校。',
        rewardHint: { intelligence: 0.2, stamina: -12 },
        skipPenaltyLevel: 'severe',
        active: true,
      },
      {
        id: 'wk_hs_club',
        title: '放学社团活动：足球社',
        category: 'club',
        sourceGroup: 'club',
        sourceLabel: '校园社团',
        daysOfWeek: [2, 4],
        startHour: 16,
        startMinute: 45,
        endHour: 17,
        endMinute: 50,
        location: fieldLoc,
        mandatory: false,
        description: '放学后的社团活动，可在对话中申请改换到计算机社、文学社或退出。',
        rewardHint: { charm: 0.15, stamina: -12, status: 5 },
        skipPenaltyLevel: 'none',
        active: true,
      },
    ];
  }

  if (profile === 'corporate' || profile === 'modern_general') {
    const officeLoc = findLoc(/大厦|公司|总部|办公室/, '公司办公区');
    return [
      {
        id: 'wk_corp_mon_meeting',
        title: '周一公司全体例会',
        category: 'meeting',
        sourceGroup: 'work',
        sourceLabel: '公司考勤',
        daysOfWeek: [1],
        startHour: 9,
        startMinute: 30,
        endHour: 11,
        endMinute: 0,
        location: officeLoc,
        mandatory: true,
        description: '汇报上周指标与本周重点推进事项，无故缺席会被上司问责扣绩效。',
        rewardHint: { intelligence: 0.15, charm: 0.1, stamina: -10 },
        skipPenaltyLevel: 'severe',
        active: true,
      },
      {
        id: 'wk_corp_daily_work',
        title: '日常岗位核心业务',
        category: 'work',
        sourceGroup: 'work',
        sourceLabel: '公司考勤',
        daysOfWeek: [1, 2, 3, 4, 5],
        startHour: 13,
        startMinute: 30,
        endHour: 17,
        endMinute: 30,
        location: officeLoc,
        mandatory: true,
        description: '日常项目推进与客户对接，稳定积累工作实绩与微薄业务成长。',
        rewardHint: { intelligence: 0.15, money: 180, stamina: -16 },
        skipPenaltyLevel: 'moderate',
        active: true,
      },
      {
        id: 'wk_corp_wed_review',
        title: '周三项目进度评审会',
        category: 'meeting',
        sourceGroup: 'work',
        sourceLabel: '公司考勤',
        daysOfWeek: [3],
        startHour: 10,
        startMinute: 0,
        endHour: 11,
        endMinute: 30,
        location: officeLoc,
        mandatory: true,
        description: '跨部门同步需求与方案评审。',
        rewardHint: { intelligence: 0.2, charm: 0.1, stamina: -10 },
        skipPenaltyLevel: 'moderate',
        active: true,
      },
      {
        id: 'wk_corp_fri_sync',
        title: '周五部门周会与复盘',
        category: 'meeting',
        sourceGroup: 'work',
        sourceLabel: '公司考勤',
        daysOfWeek: [5],
        startHour: 16,
        startMinute: 0,
        endHour: 17,
        endMinute: 15,
        location: officeLoc,
        mandatory: true,
        description: '总结本周工作成果并安排下周任务。',
        rewardHint: { intelligence: 0.1, charm: 0.1, stamina: -8 },
        skipPenaltyLevel: 'moderate',
        active: true,
      },
    ];
  }

  return [];
}

export function getScheduleItemsForDate(
  schedule: WeeklyScheduleItem[] | undefined,
  isoWeekday: number,
  dateKey: string,
  dayNumber: number,
  isHoliday: boolean
): Array<
  WeeklyScheduleItem & {
    statusForDate: 'holiday_off' | 'excused' | 'completed' | 'missed' | 'scheduled';
  }
> {
  if (!Array.isArray(schedule) || schedule.length === 0) return [];
  const dayKeyAlt = `day:${dayNumber}`;
  return schedule
    .filter((it) => it && it.active !== false && Array.isArray(it.daysOfWeek) && it.daysOfWeek.includes(isoWeekday))
    .sort((a, b) => a.startHour * 60 + a.startMinute - (b.startHour * 60 + b.startMinute))
    .map((it) => {
      const completed =
        (it.completedDateKeys || []).includes(dateKey) || (it.completedDateKeys || []).includes(dayKeyAlt);
      const excused =
        (it.excusedDateKeys || []).includes(dateKey) || (it.excusedDateKeys || []).includes(dayKeyAlt);
      const missed =
        (it.missedDateKeys || []).includes(dateKey) || (it.missedDateKeys || []).includes(dayKeyAlt);
      const statusForDate: 'holiday_off' | 'excused' | 'completed' | 'missed' | 'scheduled' = completed
        ? 'completed'
        : excused
          ? 'excused'
          : missed
            ? 'missed'
            : isHoliday && (it.category === 'class' || it.category === 'meeting' || it.category === 'work')
              ? 'holiday_off'
              : 'scheduled';
      return { ...it, statusForDate };
    });
}

export interface RoutineDialogueUpdateInput {
  action: 'excuse' | 'replace' | 'add' | 'remove' | 'clear_source';
  targetIdOrTitle?: string;
  newTitle?: string;
  newCategory?: WeeklyScheduleCategory;
  sourceGroup?: string;
  sourceLabel?: string;
  daysOfWeek?: number[];
  startHour?: number;
  startMinute?: number;
  endHour?: number;
  endMinute?: number;
  location?: string;
  mandatory?: boolean;
  description?: string;
  excuseDateKey?: string;
  reason?: string;
}

/**
 * Applies structured updates (from Call A, NLP extraction, or UI) to Weekly_Schedule:
 * - Excusing a class/meeting via 请假
 * - Switching clubs/courses (e.g. 足球社 -> 计算机社)
 * - Adding/dropping courses or establishing multi-source recurring activities (e.g. 势力每周集会)
 * - Clearing an entire source group (e.g. 毕业 -> cancels school & club routines while preserving faction/work routines)
 */
export function applyWeeklyScheduleUpdates(
  schedule: WeeklyScheduleItem[],
  updates: RoutineDialogueUpdateInput[],
  currentDateKey: string,
  currentDay: number
): { schedule: WeeklyScheduleItem[]; notes: string[] } {
  if (!Array.isArray(updates) || updates.length === 0) {
    return { schedule, notes: [] };
  }
  let next = schedule.map((it) => ({
    ...it,
    sourceGroup: inferScheduleSourceGroup(it),
    sourceLabel: getScheduleSourceLabel(it),
    excusedDateKeys: [...(it.excusedDateKeys || [])],
    completedDateKeys: [...(it.completedDateKeys || [])],
    missedDateKeys: [...(it.missedDateKeys || [])],
  }));
  const notes: string[] = [];

  const matchItemIndex = (target?: string): number => {
    if (!target) return -1;
    const t = target.trim().toLowerCase();
    let idx = next.findIndex((x) => x.active !== false && (x.id.toLowerCase() === t || x.title.toLowerCase() === t));
    if (idx >= 0) return idx;
    idx = next.findIndex(
      (x) =>
        x.active !== false &&
        (x.title.toLowerCase().includes(t) || t.includes(x.title.toLowerCase().replace(/^第[一二三四五]节[:：]?/, '')) || x.category === t)
    );
    return idx;
  };

  for (const upd of updates) {
    if (!upd || !upd.action) continue;
    if (upd.action === 'excuse') {
      const dateKey = upd.excuseDateKey || currentDateKey;
      const dayKey = `day:${currentDay}`;
      if (!upd.targetIdOrTitle || /全天|今天|今日|所有课|全部/.test(upd.targetIdOrTitle)) {
        let count = 0;
        for (const it of next) {
          if (it.active === false || !it.mandatory) continue;
          if (!it.excusedDateKeys!.includes(dateKey)) {
            it.excusedDateKeys!.push(dateKey);
            if (!it.excusedDateKeys!.includes(dayKey)) it.excusedDateKeys!.push(dayKey);
            count++;
          }
        }
        if (count > 0) notes.push(`已办理今日请假，规避了 ${count} 项必修日程的缺勤惩罚`);
      } else {
        const idx = matchItemIndex(upd.targetIdOrTitle);
        if (idx >= 0) {
          if (!next[idx].excusedDateKeys!.includes(dateKey)) {
            next[idx].excusedDateKeys!.push(dateKey);
          }
          notes.push(`已为「${next[idx].title}」办理请假（${dateKey}）`);
        }
      }
    } else if (upd.action === 'clear_source') {
      const rawGrp = String(upd.sourceGroup || upd.targetIdOrTitle || '').trim().toLowerCase();
      if (!rawGrp) continue;
      // Graduating school cancels both 'school' and 'club' campus routines, while keeping 'faction'/'work'/'personal' intact!
      const matchGroups =
        rawGrp === 'school' || /学校|校园|学院|课表|毕业/.test(rawGrp)
          ? new Set(['school', 'club'])
          : rawGrp === 'work' || /公司|职场|工作|辞职|离职/.test(rawGrp)
            ? new Set(['work'])
            : rawGrp === 'faction' || /势力|门派|帮派|堂口|集会/.test(rawGrp)
              ? new Set(['faction'])
              : new Set([rawGrp]);
      let removedCount = 0;
      for (const it of next) {
        if (it.active === false) continue;
        const itGrp = inferScheduleSourceGroup(it).toLowerCase();
        const itLabel = (it.sourceLabel || '').toLowerCase();
        if (matchGroups.has(itGrp) || (rawGrp.length >= 2 && itLabel.includes(rawGrp))) {
          it.active = false;
          removedCount++;
        }
      }
      if (removedCount > 0) {
        const label = SCHEDULE_SOURCE_LABELS[rawGrp] || upd.sourceLabel || rawGrp;
        notes.push(`已批量取消「${label}」来源的 ${removedCount} 项日常活动${upd.reason ? `（${upd.reason}）` : ''}，其他来源日程不受影响`);
      }
    } else if (upd.action === 'replace') {
      const idx = matchItemIndex(upd.targetIdOrTitle);
      if (idx >= 0 && upd.newTitle) {
        const oldTitle = next[idx].title;
        const nextCat = upd.newCategory || next[idx].category;
        const nextGrp = upd.sourceGroup || next[idx].sourceGroup || inferScheduleSourceGroup({ category: nextCat, title: upd.newTitle });
        next[idx] = {
          ...next[idx],
          title: upd.newTitle.trim(),
          category: nextCat,
          sourceGroup: nextGrp,
          sourceLabel: upd.sourceLabel || next[idx].sourceLabel || SCHEDULE_SOURCE_LABELS[nextGrp] || nextGrp,
          location: upd.location || next[idx].location,
          description: upd.description || `由「${oldTitle}」调整变更而来的每周固定活动`,
          daysOfWeek: Array.isArray(upd.daysOfWeek) && upd.daysOfWeek.length > 0 ? upd.daysOfWeek : next[idx].daysOfWeek,
          startHour: typeof upd.startHour === 'number' ? upd.startHour : next[idx].startHour,
          startMinute: typeof upd.startMinute === 'number' ? upd.startMinute : next[idx].startMinute,
          endHour: typeof upd.endHour === 'number' ? upd.endHour : next[idx].endHour,
          endMinute: typeof upd.endMinute === 'number' ? upd.endMinute : next[idx].endMinute,
        };
        notes.push(`周日程已更新：「${oldTitle}」变更为「${next[idx].title}」`);
      } else if (upd.newTitle) {
        const nextCat = upd.newCategory || 'club';
        const nextGrp = upd.sourceGroup || inferScheduleSourceGroup({ category: nextCat, title: upd.newTitle });
        const newId = `wk_dyn_${Date.now().toString(36)}_${next.length}`;
        next.push({
          id: newId,
          title: upd.newTitle.trim(),
          category: nextCat,
          sourceGroup: nextGrp,
          sourceLabel: upd.sourceLabel || SCHEDULE_SOURCE_LABELS[nextGrp] || nextGrp,
          daysOfWeek: Array.isArray(upd.daysOfWeek) && upd.daysOfWeek.length > 0 ? upd.daysOfWeek : [2, 4],
          startHour: upd.startHour ?? 16,
          startMinute: upd.startMinute ?? 30,
          endHour: upd.endHour ?? 18,
          endMinute: upd.endMinute ?? 0,
          location: upd.location,
          mandatory: upd.mandatory ?? false,
          description: upd.description || '剧情中新加入的每周固定活动',
          rewardHint: { intelligence: 0.15, charm: 0.15, stamina: -10 },
          skipPenaltyLevel: upd.mandatory ? 'moderate' : 'none',
          excusedDateKeys: [],
          completedDateKeys: [],
          missedDateKeys: [],
          active: true,
        });
        notes.push(`新增每周固定活动：「${upd.newTitle.trim()}」`);
      }
    } else if (upd.action === 'remove') {
      const idx = matchItemIndex(upd.targetIdOrTitle);
      if (idx >= 0) {
        next[idx].active = false;
        notes.push(`已取消/退出日常活动：「${next[idx].title}」`);
      }
    } else if (upd.action === 'add' && upd.newTitle) {
      const cleanNewTitle = upd.newTitle.trim();
      const already = next.some((x) => x.active !== false && x.title === cleanNewTitle);
      if (!already) {
        const nextCat = upd.newCategory || 'other';
        const nextGrp = upd.sourceGroup || inferScheduleSourceGroup({ category: nextCat, title: cleanNewTitle });
        const nextLabel = upd.sourceLabel || SCHEDULE_SOURCE_LABELS[nextGrp] || nextGrp;
        next.push({
          id: `wk_dyn_${Date.now().toString(36)}_${next.length}`,
          title: cleanNewTitle,
          category: nextCat,
          sourceGroup: nextGrp,
          sourceLabel: nextLabel,
          daysOfWeek: Array.isArray(upd.daysOfWeek) && upd.daysOfWeek.length > 0 ? upd.daysOfWeek : [3],
          startHour: upd.startHour ?? 15,
          startMinute: upd.startMinute ?? 0,
          endHour: upd.endHour ?? 16,
          endMinute: upd.endMinute ?? 30,
          location: upd.location,
          mandatory: upd.mandatory ?? false,
          description: upd.description || `剧情中新增的每周固定安排（来源：${nextLabel}）`,
          rewardHint: { intelligence: 0.15, charm: 0.1, stamina: -8 },
          skipPenaltyLevel: upd.mandatory ? 'moderate' : 'none',
          excusedDateKeys: [],
          completedDateKeys: [],
          missedDateKeys: [],
          active: true,
        });
        notes.push(`新增每周固定安排：「${cleanNewTitle}」（${nextLabel}）`);
      }
    }
  }

  return { schedule: next, notes };
}

function parseWeekdayListFromText(text: string): number[] {
  const map: Record<string, number> = {
    '一': 1, '二': 2, '三': 3, '四': 4, '五': 5, '六': 6, '日': 7, '天': 7,
  };
  const out = new Set<number>();
  const matches = text.matchAll(/(?:每?周|星期)([一二三四五六日天])/g);
  for (const m of matches) {
    if (map[m[1]]) out.add(map[m[1]]);
  }
  if (out.size === 0 && /每周末|周末/.test(text)) {
    out.add(6);
  }
  return Array.from(out).sort((a, b) => a - b);
}

/**
 * Deterministic NLP extractor for dialogue-driven changes to weekly routine:
 * - 请假 (leave request)
 * - 更换社团 (e.g. "把社团从足球社改成计算机社")
 * - 选课 / 退课 / 退出社团 / 取消某项日常活动
 * - 毕业 / 退学 / 休学 (clears 'school' & 'club' sources, keeps 'faction'/'work'/'personal')
 * - 辞职 / 离职 (clears 'work' source, keeps 'school'/'faction'/'personal')
 * - 新增势力每周集会 / 门派议事 (multi-source routine addition)
 * - 每年固定节日/纪念日
 */
export function extractRoutineUpdatesFromDialogue(
  userInput: string,
  narrative: string,
  schedule: WeeklyScheduleItem[],
  currentDateKey: string
): {
  scheduleUpdates: RoutineDialogueUpdateInput[];
  newFestivals: WorldFestival[];
} {
  const combined = `${userInput || ''}\n${narrative || ''}`;
  const scheduleUpdates: RoutineDialogueUpdateInput[] = [];
  const newFestivals: WorldFestival[] = [];

  // 1. Detect graduation / dropping out of school (cancels school & club routines only!)
  if (/(?:顺利毕业|正式毕业|毕业典礼结束|拿到毕业证|已经毕业了|办理退学|正式退学|办理休学)/.test(combined)) {
    const hasSchoolItems = schedule.some((it) => it.active !== false && ['school', 'club'].includes(inferScheduleSourceGroup(it)));
    if (hasSchoolItems) {
      scheduleUpdates.push({
        action: 'clear_source',
        sourceGroup: 'school',
        sourceLabel: '学校课表',
        reason: '毕业/离校',
      });
    }
  }

  // 2. Detect resignation from job (cancels work routines only!)
  if (/(?:正式辞职|办理离职|已经辞职|递交辞呈|离开公司|不再去公司上班)/.test(combined)) {
    const hasWorkItems = schedule.some((it) => it.active !== false && inferScheduleSourceGroup(it) === 'work');
    if (hasWorkItems) {
      scheduleUpdates.push({
        action: 'clear_source',
        sourceGroup: 'work',
        sourceLabel: '公司考勤',
        reason: '辞职/离职',
      });
    }
  }

  // 3. Detect leave request (请假)
  if (/(?:请假|请了(?:半天|一天|个)?假|病假|事假|批了假|准假|假条|向(?:老师|教授|班主任|导师|主管|领导)请假)/.test(combined)) {
    const matched = schedule.find((it) => it.active !== false && combined.includes(it.title.replace(/^第[一二三四五]节[:：]?/, '')));
    scheduleUpdates.push({
      action: 'excuse',
      targetIdOrTitle: matched ? matched.id : '全天',
      excuseDateKey: currentDateKey,
    });
  }

  // 4. Detect club switch (e.g. "把社团从足球社改成计算机社", "退出足球社，加入计算机社")
  const clubSwitchMatch =
    combined.match(/(?:把|将)?社团(?:活动)?(?:从)?([\u4e00-\u9fa5A-Za-z]{2,8}?)(?:社)?(?:改[成为]|换[成为]|转[到去入]|调[整换]到)了?([\u4e00-\u9fa5A-Za-z]{2,8})(?:社|部|协会)?/) ||
    combined.match(/(?:退出|离开)([\u4e00-\u9fa5A-Za-z]{2,8}社)[^。！？\n]{0,16}(?:加入|转入|报名|改为参加)了?([\u4e00-\u9fa5A-Za-z]{2,8}(?:社|部|协会))/);
  if (clubSwitchMatch) {
    const oldClub = clubSwitchMatch[1].trim().replace(/社$/, '');
    const rawNew = clubSwitchMatch[2].trim().replace(/^了/, '');
    const newClubTitle = /(?:社|部|协会)$/.test(rawNew) ? `社团活动：${rawNew}` : `社团活动：${rawNew}社`;
    const existingClub =
      schedule.find((it) => it.active !== false && oldClub.length >= 2 && it.title.includes(oldClub)) ||
      schedule.find((it) => it.active !== false && it.category === 'club');
    scheduleUpdates.push({
      action: 'replace',
      targetIdOrTitle: existingClub ? existingClub.id : 'club',
      newTitle: newClubTitle,
      newCategory: 'club',
      sourceGroup: 'club',
      sourceLabel: '校园社团',
      description: `已将固定社团活动变更为${rawNew.replace(/社$/, '')}社`,
    });
  } else {
    // 4b. Detect dropping a specific course / leaving a club / cancelling a recurring routine
    const dropMatch = combined.match(/(?:退选|退掉|退了|取消|不再上|退出)了?[「“]?([\u4e00-\u9fa5A-Za-z0-9·]{2,14})(?:课|课程|社团|社|例会|集会|活动)?[」”]?/);
    if (dropMatch) {
      const targetName = dropMatch[1].trim();
      const hit = schedule.find(
        (it) =>
          it.active !== false &&
          targetName.length >= 2 &&
          (it.title.includes(targetName) || targetName.includes(it.title.replace(/^(?:第[一二三四五]节|社团活动|下午|上午)[:：]?/, '')))
      );
      if (hit) {
        scheduleUpdates.push({
          action: 'remove',
          targetIdOrTitle: hit.id,
        });
      }
    }
  }

  // 5. Detect adding an elective course (选课/加选)
  const addCourseMatch = combined.match(/(?:选修|加选|新选|报名选修)了?[「“]?([\u4e00-\u9fa5A-Za-z]{2,12}(?:学|课|导论|基础|实务|史|论|设计|编程)?)[」”]?/);
  if (addCourseMatch && !/退选|退掉/.test(combined)) {
    const courseName = addCourseMatch[1].trim();
    if (courseName.length >= 2 && !/什么|一下|一些|这个|那个/.test(courseName)) {
      const days = parseWeekdayListFromText(combined);
      scheduleUpdates.push({
        action: 'add',
        newTitle: `选修课：${courseName}`,
        newCategory: 'class',
        sourceGroup: 'school',
        sourceLabel: '大学选修',
        daysOfWeek: days.length > 0 ? days : [2, 4],
        startHour: 14,
        startMinute: 0,
        endHour: 15,
        endMinute: 40,
        mandatory: false,
        description: `剧情中自主选修的课程：${courseName}`,
      });
    }
  }

  // 6. Detect establishing a recurring faction / organization weekly meeting (e.g. "定下每周五势力集会")
  const factionMeetMatch = combined.match(
    /(?:定下|设立|规定|确立|开启|安排)[^。！？\n]{0,16}(?:每(?:周|星期)[一二三四五六日天]|每周末|每周)[^。！？\n]{0,14}(?:势力|门派|帮派|堂口|宗门|组织|家族|商会|部属|核心)?(?:例会|集会|议事|点卯|大会|聚会)/
  );
  if (factionMeetMatch) {
    const snippet = factionMeetMatch[0];
    const days = parseWeekdayListFromText(snippet);
    const hourM = snippet.match(/(\d{1,2})\s*[点时]/);
    const startH = hourM ? Math.max(6, Math.min(22, Number(hourM[1]))) : 19;
    const titleM = snippet.match(/([\u4e00-\u9fa5]{2,8}(?:例会|集会|议事|点卯|大会|聚会))/);
    const title = titleM ? titleM[1] : '势力每周核心集会';
    scheduleUpdates.push({
      action: 'add',
      newTitle: title,
      newCategory: 'meeting',
      sourceGroup: 'faction',
      sourceLabel: '势力集会',
      daysOfWeek: days.length > 0 ? days : [5],
      startHour: startH,
      startMinute: 0,
      endHour: Math.min(23, startH + 2),
      endMinute: 0,
      mandatory: false,
      description: '主角自主确立的每周势力定期集会/议事日程。',
    });
  }

  // 7. Detect annual recurring festival/anniversary ("每年X月X日...纪念日/节/庆典")
  const annualMatch = combined.match(/每年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*[日号][^。！？\n]{0,12}(?:举办|庆祝|定为|举行)?[「“]?([\u4e00-\u9fa5]{2,10}(?:节|日|祭|会|典|纪念日))[」”]?/);
  if (annualMatch) {
    const m = Math.max(1, Math.min(12, Number(annualMatch[1])));
    const d = Math.max(1, Math.min(31, Number(annualMatch[2])));
    const fname = annualMatch[3].trim();
    newFestivals.push({
      id: `fest_dyn_${m}_${d}_${fname}`,
      name: fname,
      month: m,
      day: d,
      category: 'annual_event',
      description: `剧情中确立的每年固定纪念日/活动：${fname}`,
      isHoliday: /假|祭|庆/.test(fname),
      recurringAnnual: true,
    });
  }

  return { scheduleUpdates, newFestivals };
}

export interface RoutineEvaluationResult {
  updatedSchedule: WeeklyScheduleItem[];
  intelligenceDelta: number;
  charmDelta: number;
  staminaDelta: number;
  statusDelta: number;
  moneyDelta: number;
  ledgerNotes: string[];
  spawnedEvents: WorldEventNode[];
  missedItems: WeeklyScheduleItem[];
  attendedItems: WeeklyScheduleItem[];
}

/**
 * Evaluates whether protagonist attended or skipped mandatory Weekly_Schedule items
 * whose time window finished between prevClock and nextClock.
 * - Attending gives MODEST rewards (Intelligence +0.1~0.3, Charm +0.1~0.2)
 * - Skipping without 请假 produces setting-aware consequences (strict high school vs elite academy vs university vs corporate)
 */
export function evaluateRoutineAttendanceAndConsequences(params: {
  prevState: GameState;
  nextYear: number;
  nextMonth: number;
  nextDayOfMonth: number;
  nextDay: number;
  nextHour: number;
  nextMinute: number;
  userInput: string;
  narrative: string;
  activity?: string;
}): RoutineEvaluationResult {
  const { prevState, nextYear, nextMonth, nextDayOfMonth, nextDay, nextHour, nextMinute, userInput, narrative, activity } = params;
  const schedule = Array.isArray(prevState.Weekly_Schedule) ? prevState.Weekly_Schedule : [];
  if (schedule.length === 0) {
    return {
      updatedSchedule: schedule,
      intelligenceDelta: 0,
      charmDelta: 0,
      staminaDelta: 0,
      statusDelta: 0,
      moneyDelta: 0,
      ledgerNotes: [],
      spawnedEvents: [],
      missedItems: [],
      attendedItems: [],
    };
  }

  const prevDay = Math.max(1, Number(prevState.Day) || 1);
  const prevHour = Math.max(0, Math.min(23, Number(prevState.Hour) ?? 8));
  const prevMin = Math.max(0, Math.min(59, Number(prevState.Minute) ?? 0));
  const prevTotal = (prevDay - 1) * 1440 + prevHour * 60 + prevMin;
  const nextTotal = (nextDay - 1) * 1440 + nextHour * 60 + nextMinute;
  if (nextTotal <= prevTotal) {
    return {
      updatedSchedule: schedule,
      intelligenceDelta: 0,
      charmDelta: 0,
      staminaDelta: 0,
      statusDelta: 0,
      moneyDelta: 0,
      ledgerNotes: [],
      spawnedEvents: [],
      missedItems: [],
      attendedItems: [],
    };
  }

  const profile: WorldSettingProfile =
    prevState.World_Setting_Profile ||
    detectWorldSettingProfile(
      `${prevState.World_Lore || ''} ${prevState.Plot_Outline || ''}`,
      prevState.Location || '',
      prevState.Protagonist?.Identity || '',
      prevState.Template_Name || ''
    );
  const festivals = prevState.World_Festivals || BUILTIN_TRADITIONAL_FESTIVALS;
  const combinedText = `${activity || ''} ${userInput || ''} ${narrative || ''}`;
  const isSleepActivity = activity === '睡觉' || /睡到天亮|回房休息|一觉睡到/.test(combinedText);

  const nextSchedule = schedule.map((it) => ({
    ...it,
    excusedDateKeys: [...(it.excusedDateKeys || [])],
    completedDateKeys: [...(it.completedDateKeys || [])],
    missedDateKeys: [...(it.missedDateKeys || [])],
  }));

  let intelligenceDelta = 0;
  let charmDelta = 0;
  let staminaDelta = 0;
  let statusDelta = 0;
  let moneyDelta = 0;
  const ledgerNotes: string[] = [];
  const spawnedEvents: WorldEventNode[] = [];
  const missedItems: WeeklyScheduleItem[] = [];
  const attendedItems: WeeklyScheduleItem[] = [];

  // Only inspect current day (prevDay) and nextDay (at most 2 days to avoid spamming on long skips)
  const daysToCheck: Array<{ dayNum: number; offsetFromNext: number }> = [];
  const startCheckDay = Math.max(prevDay, nextDay - 1);
  for (let d = startCheckDay; d <= nextDay; d++) {
    daysToCheck.push({ dayNum: d, offsetFromNext: d - nextDay });
  }

  for (const { dayNum, offsetFromNext } of daysToCheck) {
    const cal = addDaysToCalendar(nextYear, nextMonth, nextDayOfMonth, offsetFromNext);
    const holiday = isHolidayDate(cal.month, cal.dayOfMonth, cal.isoWeekday, festivals);
    const dayKeyAlt = `day:${dayNum}`;

    for (const item of nextSchedule) {
      if (item.active === false) continue;
      if (!item.daysOfWeek.includes(cal.isoWeekday)) continue;
      if (holiday && (item.category === 'class' || item.category === 'meeting' || item.category === 'work')) {
        continue;
      }
      if (
        item.completedDateKeys!.includes(cal.dateKey) ||
        item.completedDateKeys!.includes(dayKeyAlt) ||
        item.excusedDateKeys!.includes(cal.dateKey) ||
        item.excusedDateKeys!.includes(dayKeyAlt) ||
        item.missedDateKeys!.includes(cal.dateKey) ||
        item.missedDateKeys!.includes(dayKeyAlt)
      ) {
        continue;
      }

      const itemStartTotal = (dayNum - 1) * 1440 + item.startHour * 60 + item.startMinute;
      const itemEndTotal = (dayNum - 1) * 1440 + item.endHour * 60 + item.endMinute;
      const overlappedWindow = prevTotal < itemEndTotal && nextTotal >= itemStartTotal + 15;
      const windowPassed = prevTotal < itemEndTotal && nextTotal >= itemEndTotal;
      if (!overlappedWindow && !windowPassed) continue;

      const cleanTitleToken = item.title.replace(/^第[一二三四五]节[:：]?|^上午[^：:]*[:：]|^下午[:：]?|^社团活动[:：]?/, '').trim();
      const categoryAttended =
        (item.category === 'class' && /上课|听课|讲台|课堂|教室里|教授讲|老师讲|记笔记|随堂/.test(combinedText)) ||
        (item.category === 'club' && /社团|训练|社员|活动室|练习/.test(combinedText)) ||
        (item.category === 'meeting' && /例会|开会|会议室|汇报|评审/.test(combinedText)) ||
        (item.category === 'work' && (activity === '工作' || /上班|工位|办公|处理业务|完成项目/.test(combinedText))) ||
        (item.category === 'training' && /晨课|吐纳|演武|修炼|练剑/.test(combinedText)) ||
        (item.category === 'duty' && /轮值|巡检|执勤|清点/.test(combinedText));
      const explicitTitleHit = cleanTitleToken.length >= 2 && combinedText.includes(cleanTitleToken);
      const explicitSkip = /翘课|逃课|逃学|旷课|不去上课|没去上课|溜出教室|翘掉|缺席|放鸽子|没去开会/.test(combinedText);

      const attended = !explicitSkip && !isSleepActivity && (explicitTitleHit || categoryAttended);

      if (attended) {
        item.completedDateKeys!.push(cal.dateKey);
        attendedItems.push(item);
        // Modest, realistic routine gains (user explicitly requested daily event rewards stay small)
        const r = item.rewardHint || {};
        const iGain = Math.min(0.35, Math.max(0, Number(r.intelligence ?? (item.category === 'class' ? 0.2 : 0.1))));
        const cGain = Math.min(0.25, Math.max(0, Number(r.charm ?? (item.category === 'club' || item.category === 'meeting' ? 0.15 : 0))));
        intelligenceDelta += iGain;
        charmDelta += cGain;
        if (typeof r.stamina === 'number') staminaDelta += Math.max(-14, Math.min(8, r.stamina));
        if (typeof r.status === 'number') statusDelta += Math.max(-4, Math.min(5, r.status));
        if (typeof r.money === 'number' && r.money > 0) moneyDelta += Math.min(250, r.money);
        const gainParts = [
          iGain > 0 ? `智力+${iGain.toFixed(1)}` : '',
          cGain > 0 ? `魅力+${cGain.toFixed(1)}` : '',
        ].filter(Boolean);
        ledgerNotes.push(`完成了日常日程「${item.title}」${gainParts.length ? `（微幅收获：${gainParts.join('、')}）` : ''}`);
      } else if (windowPassed && item.mandatory && item.skipPenaltyLevel !== 'none') {
        item.missedDateKeys!.push(cal.dateKey);
        missedItems.push(item);

        // Context-aware consequences by world setting!
        const totalMisses = item.missedDateKeys!.length;
        if (profile === 'strict_high_school') {
          statusDelta -= 8;
          ledgerNotes.push(
            `【普通高中旷课严惩】未请假缺席「${item.title}」（${formatScheduleTimeRange(item)}），班主任发现后记入违纪档案并准备联系家长约谈！`
          );
          const evtId = `evt_truancy_hs_${dayNum}_${item.id.slice(-6)}`;
          if (!(prevState.World_Events || []).some((e) => e.id === evtId)) {
            spawnedEvents.push({
              id: evtId,
              title: `班主任旷课问责：${item.title}`,
              category: 'daily_milestone',
              scale: 'small',
              eventArchetype: 'crisis_alert',
              summary: `主角无故旷了「${item.title}」，班主任已在教务处记下缺勤并要求今天内前往办公室写检讨说明，否则将通知家长并记过处分。`,
              foreshadowHint: '班长悄悄发消息说班主任脸色铁青，正在到处找你。',
              location: item.location || '教师办公室',
              timeWindowText: `第${nextDay}天 放学前`,
              status: 'foreshadowed',
              priority: 72,
              isDynamic: true,
              conditions: { minDay: nextDay, maxDay: nextDay + 1 },
              outcomes: {
                onFailure: { summary: '未及时接受约谈，学校正式通报批评并通知家长。', statusDelta: -10 },
              },
            });
          }
        } else if (profile === 'elite_academy') {
          statusDelta -= 4;
          ledgerNotes.push(
            `【贵族学院风纪记录】未请假缺席「${item.title}」，学生会纪检部按贵族学院规章扣除平时风纪学分（暂未惊动家族，但累计缺勤将影响社团与评优资格）。`
          );
          if (totalMisses >= 2) {
            const evtId = `evt_truancy_elite_${dayNum}`;
            if (!(prevState.World_Events || []).some((e) => e.id === evtId)) {
              spawnedEvents.push({
                id: evtId,
                title: '学生会纪检部缺勤约询',
                category: 'daily_milestone',
                scale: 'small',
                eventArchetype: 'appointment',
                summary: `因连续缺席「${item.title}」等课程，学生会纪检委员发来正式礼仪函，邀请主角前往学生会室解释原因并补签风纪说明。`,
                location: '学生会室',
                timeWindowText: `第${nextDay + 1}天 午休`,
                status: 'foreshadowed',
                priority: 58,
                isDynamic: true,
                conditions: { minDay: nextDay, maxDay: nextDay + 2 },
              });
            }
          }
        } else if (profile === 'university') {
          statusDelta -= 3;
          ledgerNotes.push(
            `【大学考勤扣分】未请假缺席「${item.title}」，任课教师随堂点名未到，本学期平时分扣减（累计缺勤 ${totalMisses} 次）。`
          );
          if (totalMisses >= 2) {
            const evtId = `evt_truancy_uni_${dayNum}`;
            if (!(prevState.World_Events || []).some((e) => e.id === evtId)) {
              spawnedEvents.push({
                id: evtId,
                title: `学业出勤预警：${item.title}`,
                category: 'daily_milestone',
                scale: 'small',
                eventArchetype: 'crisis_alert',
                summary: `因多次缺席「${item.title}」，教务系统与任课老师发出出勤预警，若继续缺课可能取消期末考试资格。`,
                location: item.location || '教学楼',
                status: 'foreshadowed',
                priority: 55,
                isDynamic: true,
                conditions: { minDay: nextDay, maxDay: nextDay + 3 },
              });
            }
          }
        } else if (profile === 'corporate') {
          statusDelta -= 6;
          moneyDelta -= 300;
          ledgerNotes.push(
            `【职场缺勤处罚】未请假缺席「${item.title}」，直属上司记旷工/缺会一次，本月绩效扣减 300。`
          );
        } else if (profile === 'cultivation' || profile === 'ancient') {
          statusDelta -= 5;
          ledgerNotes.push(
            `【宗门/书院戒律】未告假缺席「${item.title}」，值守执事记名一次，需补做功课或面壁自省。`
          );
        } else {
          statusDelta -= 3;
          ledgerNotes.push(`未按时处理日程「${item.title}」，带来轻微事务积压与心态烦躁。`);
        }
      }
    }
  }

  return {
    updatedSchedule: nextSchedule,
    intelligenceDelta: Math.round(intelligenceDelta * 100) / 100,
    charmDelta: Math.round(charmDelta * 100) / 100,
    staminaDelta,
    statusDelta,
    moneyDelta,
    ledgerNotes,
    spawnedEvents,
    missedItems,
    attendedItems,
  };
}

/**
 * Checks whether the protagonist owns a usable smartphone/mobile communicator.
 */
export function hasSmartphoneDevice(state?: Partial<GameState> | null): boolean {
  if (!state) return false;
  if (state.Plot_Flags?.Has_Smartphone === true) return true;
  if (state.Plot_Flags?.Has_Smartphone === false) return false;
  const inv = Array.isArray(state.Inventory) ? state.Inventory : [];
  return inv.some((item) => {
    const n = typeof item === 'string' ? item : item?.Name || '';
    return /智能手机|手机|电话|终端|通讯器|通讯玉简|传讯符|smartphone|phone/i.test(n);
  });
}

const CLOSE_RELATIONSHIP_REGEX =
  /姐姐|妹妹|姐|妹|母亲|妈妈|父亲|爸爸|表姐|表妹|堂姐|堂妹|姑姑|阿姨|青梅|竹马|女友|女朋友|恋人|爱人|妻子|老婆|未婚妻|室友|同桌|同学|同班|同事|上司|下属|老师|导师|教授|学姐|学妹|师姐|师妹|师尊|朋友|好友|闺蜜|死党|发小|熟人|邻居|助理|秘书|管家|女仆|搭档|队友/;

const STRANGER_RELATIONSHIP_REGEX =
  /陌生人|陌生|初见|偶遇|路人|未知|初次见面|萍水相逢|素昧平生|擦肩而过|不熟|素不相识|神秘/;

/**
 * Determines whether protagonist has a character's phone/WeChat contact info.
 * - Explicit `Has_Contact` boolean always wins.
 * - For legacy saves where `Has_Contact` is undefined:
 *   Close/familiar relationships, Affection >= 20, or existing chat history => true.
 *   Completely unfamiliar strangers => false until added in dialogue!
 */
export function hasCharacterContact(
  char: Partial<Character> | undefined | null,
  state?: Partial<GameState> | null
): boolean {
  if (!char || !char.Name) return false;
  if (char.Has_Contact === true) return true;
  if (char.Has_Contact === false) return false;

  const existingThread = state?.Chat_Threads?.[char.Name];
  if (Array.isArray(existingThread) && existingThread.length > 0) return true;

  const rel = `${char.Relationship || ''} ${char.Identity || ''}`;
  const aff = Number(char.Affection ?? 0);
  if (STRANGER_RELATIONSHIP_REGEX.test(rel) && aff < 20) {
    return false;
  }
  if (CLOSE_RELATIONSHIP_REGEX.test(rel) || aff >= 20) {
    return true;
  }
  // Default for newly added dynamic characters with low affection and unclear relationship: no contact yet
  if (char.Character_Origin === 'dynamic' && aff < 18) {
    return false;
  }
  return true;
}

/**
 * Detects explicit contact exchanges in dialogue (adding WeChat/friends, giving phone numbers, exchanging cards)
 * and returns character names whose `Has_Contact` should become `true`.
 */
export function detectContactExchangesInDialogue(
  userInput: string,
  narrative: string,
  characters: Character[] = []
): string[] {
  const combined = `${userInput || ''}\n${narrative || ''}`;
  if (!/(?:加(?:了个)?微信|加(?:了|上)?好友|通过(?:了)?好友|扫(?:了|一下)?二维码|交换(?:了)?联系方式|要到(?:了)?(?:电话|手机号|号码|微信|联系方式)|留(?:了|下)(?:电话|手机号|号码|微信|联系方式)|存(?:了|下)(?:电话|号码)|互换(?:了)?(?:名片|联系方式|号码)|把(?:手机)?号码(?:发|给|告诉)|通讯录|加了你)/.test(combined)) {
    return [];
  }
  const matched: string[] = [];
  for (const c of characters) {
    if (!c?.Name || c.Has_Contact === true) continue;
    const names = [c.Name, ...(c.Aliases || [])].filter((x) => x && x.length >= 2);
    if (names.some((n) => combined.includes(n))) {
      matched.push(c.Name);
    }
  }
  return matched;
}

export interface PhoneAvailabilityResult {
  allowedToOpen: boolean;
  canReply: boolean;
  reason?: 'dead' | 'no_phone' | 'no_contact' | 'sleeping' | 'bad_mood';
  noticeText?: string;
  coldReplyOnly?: boolean;
}

/**
 * Evaluates realistic phone/SMS/call availability:
 * 1. Dead -> blocked
 * 2. No smartphone -> blocked
 * 3. No contact info (completely unfamiliar) -> blocked
 * 4. Sleep hours (23:30 - 06:59 or sleeping status) -> likely no reply / unanswered call
 * 5. Bad mood / angry / cold war -> may read-and-ignore / reject call / give cold reply
 */
export function evaluatePhoneAvailability(
  char: Character,
  state: Partial<GameState>,
  mode: 'call' | 'message',
  seedSalt: number = 0
): PhoneAvailabilityResult {
  if (char.IsDead || char.Status === 'Dead') {
    return {
      allowedToOpen: false,
      canReply: false,
      reason: 'dead',
      noticeText: `${char.Name} 已在剧情中离世，无法联系。`,
    };
  }
  if (!hasSmartphoneDevice(state)) {
    return {
      allowedToOpen: false,
      canReply: false,
      reason: 'no_phone',
      noticeText: '当前未持有智能手机/通讯设备，无法使用通话与信息功能（可先在“购物”中购买智能手机）。',
    };
  }
  if (!hasCharacterContact(char, state)) {
    return {
      allowedToOpen: false,
      canReply: false,
      reason: 'no_contact',
      noticeText: `你还没有 ${char.Name} 的联系方式（需先在剧情中加好友、交换微信或要到电话号码）。`,
    };
  }

  const hour = Number(state.Hour ?? 12);
  const minute = Number(state.Minute ?? 0);
  const timeMin = hour * 60 + minute;
  const aff = Number(char.Affection ?? 0);
  const statusText = `${char.Current_Status || ''} ${char.Tension_Level || ''} ${char.Recent_Experiences || ''}`;

  // Deterministic pseudo-random roll in [0, 1) so behavior is consistent & testable
  const rollSeed = `${char.Name}#${state.Day || 1}#${hour}#${Math.floor(minute / 10)}#${mode}#${seedSalt}`;
  let h = 2166136261;
  for (let i = 0; i < rollSeed.length; i++) {
    h ^= rollSeed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const roll = ((h >>> 0) % 1000) / 1000;

  // 1. Sleep hours check (23:30 - 06:59, or explicitly marked sleeping)
  const isLateSleepWindow = timeMin >= 23 * 60 + 30 || timeMin < 7 * 60;
  const isExplicitlySleeping = /(?:熟睡|睡着了|已经入睡|正在睡觉|深夜休息|安睡)/.test(statusText);
  if (isExplicitlySleeping || isLateSleepWindow) {
    // High-affection characters have a small chance to wake up / still be awake, otherwise no reply
    const ignoreProb = isExplicitlySleeping ? 0.92 : aff >= 80 ? 0.55 : aff >= 50 ? 0.78 : 0.9;
    if (roll < ignoreProb) {
      return {
        allowedToOpen: true,
        canReply: false,
        reason: 'sleeping',
        noticeText:
          mode === 'call'
            ? `嘟……嘟……无人接听（现在是 ${formatHM(hour, minute)}，${char.Name} 似乎已经睡着了）。`
            : `消息已发出，但 ${char.Name} 暂时没有回复（现在已入夜休息时段，对方可能已经睡了）。`,
      };
    }
  }

  // 2. Bad mood / cold war / angry state check
  const isBadMood = /(?:生气|愤怒|冷战|心情极差|心情不好|很生气|暴怒|烦躁|委屈|哭泣|讨厌|厌恶|不想理|拒绝沟通|拉黑|恼火|赌气)/.test(
    statusText
  );
  const veryLowAff = aff <= 5 && /(?:冷漠|敌对|排斥|不满|警惕)/.test(statusText);
  if (isBadMood || veryLowAff) {
    const ignoreProb = mode === 'call' ? (aff >= 60 ? 0.55 : 0.78) : (aff >= 60 ? 0.45 : 0.7);
    if (roll < ignoreProb) {
      return {
        allowedToOpen: true,
        canReply: false,
        reason: 'bad_mood',
        noticeText:
          mode === 'call'
            ? `嘟……您拨打的电话暂时无人接听或被对方挂断（${char.Name} 此刻心情似乎不太好）。`
            : `对方已读，但暂时没有回复（${char.Name} 似乎正处在坏情绪中，不想多聊）。`,
      };
    }
    return {
      allowedToOpen: true,
      canReply: true,
      coldReplyOnly: true,
      noticeText: `${char.Name} 心情不太好，语气可能会比较冷淡简短。`,
    };
  }

  return { allowedToOpen: true, canReply: true };
}

/**
 * Evaluates proactive female character SMS after a turn (strictly rate-limited so it never spams!):
 * 1. Appointment reminder (late / about to miss an appointment -> rushing there reduces affection penalty!)
 * 2. Festival / Birthday greeting
 * 3. Intel / Clue message for foreshadowed event involving the character
 * 4. High-affection hangout/shopping invite (Affection >= 55)
 * 5. Daily care / routine alert (e.g. weather umbrella tip or class roll-call warning)
 */
export function evaluateProactiveSmsTriggers(params: {
  state: GameState;
  prevState?: GameState;
  worldEvents?: WorldEventNode[];
  missedRoutines?: WeeklyScheduleItem[];
}): {
  message?: ProactiveMessageItem;
  chatBubble?: ChatBubbleItem;
  updatedFlags: Record<string, any>;
} {
  const { state, worldEvents = [], missedRoutines = [] } = params;
  const flags: Record<string, any> = { ...(state.Plot_Flags || {}) };

  if (!hasSmartphoneDevice(state)) {
    return { updatedFlags: flags };
  }

  const day = Math.max(1, Number(state.Day) || 1);
  const hour = Math.max(0, Math.min(23, Number(state.Hour) ?? 12));
  const minute = Math.max(0, Math.min(59, Number(state.Minute) ?? 0));
  const nowTotalMin = (day - 1) * 1440 + hour * 60 + minute;
  const clockLabel = formatHM(hour, minute);

  // Never send proactive casual SMS in deep sleep hours (23:30 - 06:59)
  const isDeepNight = hour * 60 + minute >= 23 * 60 + 30 || hour < 7;

  const eligibleChars = (state.Characters || []).filter((c) => {
    if (!c?.Name || c.IsDead || c.Status === 'Dead') return false;
    if (!hasCharacterContact(c, state)) return false;
    return true;
  });
  if (eligibleChars.length === 0) {
    return { updatedFlags: flags };
  }

  const findCharByName = (name?: string): Character | undefined => {
    if (!name) return undefined;
    return eligibleChars.find(
      (c) => c.Name === name || (c.Aliases || []).includes(name) || c.Name.includes(name) || name.includes(c.Name)
    );
  };

  const makeSms = (
    sender: Character,
    type: ProactiveSmsType,
    text: string,
    extra?: { linkedEventId?: string; relatedActionHint?: string; stickerId?: string }
  ): { message: ProactiveMessageItem; chatBubble: ChatBubbleItem; updatedFlags: Record<string, any> } => {
    const id = `psms_${day}_${nowTotalMin}_${Math.random().toString(36).slice(2, 6)}`;
    flags.Last_Proactive_Sms_Min = nowTotalMin;
    flags[`Last_Proactive_Char_${sender.Name}_Min`] = nowTotalMin;
    const msg: ProactiveMessageItem = {
      id,
      senderName: sender.Name,
      type,
      text,
      stickerId: extra?.stickerId,
      day,
      timeLabel: clockLabel,
      read: false,
      linkedEventId: extra?.linkedEventId,
      relatedActionHint: extra?.relatedActionHint,
    };
    const bubble: ChatBubbleItem = {
      id,
      sender: 'character',
      senderName: sender.Name,
      text,
      stickerId: extra?.stickerId,
      timeLabel: clockLabel,
      day,
      proactiveType: type,
      linkedEventId: extra?.linkedEventId,
    };
    return { message: msg, chatBubble: bubble, updatedFlags: flags };
  };

  // Priority 1 (URGENT — bypasses casual cooldown): Missed / approaching appointment reminder!
  for (const ev of worldEvents) {
    if (!ev || ev.eventArchetype !== 'appointment') continue;
    if (ev.status !== 'foreshadowed' && ev.status !== 'latent' && ev.status !== 'in_progress') continue;
    const evDay = ev.conditions?.minDay ?? ev.conditions?.maxDay;
    const dueH = ev.conditions?.scheduledHour ?? ev.conditions?.dueHour ?? ev.conditions?.startHour;
    const dueM = ev.conditions?.scheduledMinute ?? ev.conditions?.dueMinute ?? ev.conditions?.startMinute ?? 0;
    if (evDay !== day || dueH === undefined) continue;

    const remFlag = `Sms_Reminded_Evt_${ev.id}`;
    if (flags[remFlag]) continue;

    const dueTotal = (day - 1) * 1440 + dueH * 60 + dueM;
    const diffMin = nowTotalMin - dueTotal; // -15..+45 min window around appointment start
    if (diffMin < -15 || diffMin > 45) continue;

    // Check if protagonist is ALREADY at the appointment location
    const atLocByCoords =
      ev.locationCoords && state.Current_Coords && distance2D(ev.locationCoords, state.Current_Coords) <= (ev.conditions?.locationToleranceMeters ?? 110);
    const atLocByName =
      ev.location && state.Location && normalizeLocationKey(ev.location) === normalizeLocationKey(state.Location);
    if (atLocByCoords || atLocByName) continue;

    const candidateNames = [
      ...(ev.attendees || []),
      ...(ev.involvedCharacters || []),
      ...(ev.attachedCharacter ? [ev.attachedCharacter] : []),
    ];
    const sender =
      candidateNames.map((n) => findCharByName(n)).find(Boolean) ||
      eligibleChars.find((c) => ev.title.includes(c.Name) || ev.summary.includes(c.Name));
    if (!sender) continue;

    flags[remFlag] = nowTotalMin;
    // Mark grace flag so arriving promptly after receiving her reminder reduces affection penalty!
    flags[`Appointment_Reminder_Grace_${ev.id}`] = {
      remindedAtMin: nowTotalMin,
      graceUntilMin: nowTotalMin + 45,
      senderName: sender.Name,
    };
    const locLabel = ev.location || '约好的地方';
    const text =
      diffMin >= 0
        ? `你到哪啦？约好${formatHM(dueH, dueM)}在「${locLabel}」见面的，我已经到了有一会儿了，要是耽搁了现在赶过来还来得及哦。`
        : `提醒你一下，马上${formatHM(dueH, dueM)}我们约在「${locLabel}」见面，别忘啦，我已经在路上了。`;
    return makeSms(sender, 'appointment_reminder', text, {
      linkedEventId: ev.id,
      relatedActionHint: `尽快前往「${locLabel}」赴约可减少迟到好感扣减`,
    });
  }

  // All non-urgent proactive SMS respect strict low-spam cooldown (>= 4.5 game hours globally, never deep night)
  if (isDeepNight) return { updatedFlags: flags };
  const lastGlobalMin = Number(flags.Last_Proactive_Sms_Min ?? -9999);
  if (nowTotalMin - lastGlobalMin < 270) {
    return { updatedFlags: flags };
  }

  // Filter out characters currently in the same scene (Active) or in bad mood or recently texted
  const remoteEligible = eligibleChars.filter((c) => {
    const lastCharMin = Number(flags[`Last_Proactive_Char_${c.Name}_Min`] ?? -9999);
    if (nowTotalMin - lastCharMin < 480) return false; // >= 8h per character
    if (/(?:生气|冷战|讨厌|拉黑|熟睡|睡着)/.test(`${c.Current_Status || ''} ${c.Tension_Level || ''}`)) return false;
    return true;
  });
  if (remoteEligible.length === 0) return { updatedFlags: flags };

  // Prefer offline/remote characters so someone standing right next to you doesn't randomly text you
  const preferredSenders = remoteEligible.filter((c) => c.Status === 'Offline');
  const pool = preferredSenders.length > 0 ? preferredSenders : remoteEligible;

  // Priority 1.5: Ready romance confession invitation when affection/prerequisites are met but target is currently Offline!
  const completedIdSet = new Set((state.Completed_Events || []).map((e) => e.id));
  for (const ev of worldEvents) {
    if (!ev || ev.category !== 'romance_confession') continue;
    if (ev.status !== 'foreshadowed' && ev.status !== 'latent' && ev.status !== 'in_progress') continue;
    const invFlag = `Sms_Confession_Invite_${ev.id}`;
    if (flags[invFlag]) continue;
    const c = ev.conditions || {};
    if (c.minDay !== undefined && day < c.minDay) continue;
    if (c.requiredCompletedEvents?.length && !c.requiredCompletedEvents.every((id) => completedIdSet.has(id))) continue;
    if (c.minCharm !== undefined && Number(state.Protagonist?.Charm ?? state.Player_Stats?.Charm ?? 50) < c.minCharm) continue;
    const affList = c.minAffection || [];
    const targetName = ev.attachedCharacter || c.requiredPresentCharacters?.[0] || affList[0]?.name || ev.involvedCharacters?.[0];
    if (!targetName) continue;
    const targetChar = preferredSenders.find((ch) => ch.Name === targetName || ch.Name.includes(targetName) || (ch.Aliases || []).includes(targetName));
    if (!targetChar) continue;
    const reqAff = affList.find((a) => a.name === targetChar.Name || targetChar.Name.includes(a.name))?.value ?? 60;
    if (Number(targetChar.Affection ?? 0) < reqAff) continue;

    flags[invFlag] = nowTotalMin;
    const locLabel = ev.location || '安静的地方';
    const text = `你现在有空吗？我心里有件一直很想当面告诉你的事……方便的话，来「${locLabel}」见我一面好不好？`;
    return makeSms(targetChar, 'hangout_invite', text, {
      stickerId: 'sticker_heart',
      linkedEventId: ev.id,
      relatedActionHint: `前往「${locLabel}」与「${targetChar.Name}」碰面即可触发告白剧情`,
    });
  }

  // Priority 2: Missed class/routine friendly tip-off ("点名啦！")
  if (missedRoutines.length > 0) {
    const skipped = missedRoutines[0];
    const tipFlag = `Sms_Routine_Tip_${day}_${skipped.id}`;
    if (!flags[tipFlag]) {
      const classmate = pool.find((c) => Number(c.Affection ?? 0) >= 25);
      if (classmate) {
        flags[tipFlag] = true;
        const text =
          skipped.category === 'class'
            ? `刚「${skipped.title}」点名了，没看见你人，老师还问了一句……你要是有急事赶紧补个假条呀。`
            : `「${skipped.title}」刚结束，你没来好像被记缺勤了，回头记得跟负责人解释一下。`;
        return makeSms(classmate, 'routine_alert', text);
      }
    }
  }

  // Priority 3: Festival or Protagonist Birthday greeting
  const curMonth = Number(state.Month || 0);
  const curDom = Number(state.DayOfMonth || 0);
  const protBdayMatch =
    state.Protagonist?.Birth_Month === curMonth && state.Protagonist?.Birth_Day === curDom;
  const festToday = curMonth && curDom ? getFestivalsForDate(curMonth, curDom, state.World_Festivals)[0] : undefined;
  if ((protBdayMatch || festToday) && !flags[`Sms_Holiday_Day_${day}`]) {
    const bestChar = [...pool].sort((a, b) => Number(b.Affection ?? 0) - Number(a.Affection ?? 0))[0];
    if (bestChar && Number(bestChar.Affection ?? 0) >= 35) {
      flags[`Sms_Holiday_Day_${day}`] = true;
      const text = protBdayMatch
        ? `生日快乐！今天这么特别的日子，晚上有空的话一起庆祝一下吧？我给你准备了小礼物。`
        : `今天是${festToday!.name}呀，外面挺热闹的，你今天打算怎么过？`;
      return makeSms(bestChar, 'festival_birthday', text, { stickerId: 'sticker_heart' });
    }
  }

  // Priority 4: Natural in-character personal message or external intel tip (NEVER leak event title or speak in 3rd person about self!)
  for (const ev of worldEvents) {
    if (!ev || ev.status !== 'foreshadowed') continue;
    if (ev.hiddenUntilReady) continue;
    if (ev.eventArchetype === 'appointment') continue; // Appointments handled by Priority 1 reminder
    const intelFlag = `Sms_Intel_Evt_${ev.id}`;
    if (flags[intelFlag]) continue;
    if (!ev.foreshadowHint && !ev.summary) continue;

    const invNames = [...(ev.involvedCharacters || []), ...(ev.attendees || []), ...(ev.attachedCharacter ? [ev.attachedCharacter] : [])];
    const informant = pool.find(
      (c) => Number(c.Affection ?? 0) >= 28 && invNames.some((n) => n === c.Name || c.Name.includes(n))
    );
    if (informant) {
      flags[intelFlag] = true;
      const text = formatNaturalProactiveIntelMessage(informant, ev, state);
      return makeSms(informant, 'intel', text, { linkedEventId: ev.id });
    }
  }

  // Priority 5: High-affection casual hangout invite or daily care (low probability so not spammy!)
  let hashVal = 2166136261;
  const seedStr = `proactive#${day}#${hour}#${state.Location || ''}#${pool.length}`;
  for (let i = 0; i < seedStr.length; i++) {
    hashVal ^= seedStr.charCodeAt(i);
    hashVal = Math.imul(hashVal, 16777619);
  }
  const casualRoll = ((hashVal >>> 0) % 100) / 100;
  if (casualRoll > 0.32) {
    return { updatedFlags: flags };
  }

  const highAffChars = pool.filter((c) => Number(c.Affection ?? 0) >= 55);
  if (highAffChars.length > 0 && hour >= 9 && hour <= 20) {
    const sender = highAffChars[Math.floor(casualRoll * 100) % highAffChars.length];
    const inviteTemplates = [
      `忙完了吗？我刚路过商圈看到一家挺不错的店，你要是待会儿有空，要不要一起出来逛逛？`,
      `突然有点想喝奶茶了，你现在方不方便？有空的话陪我去街角坐一会儿吧。`,
      `今天天气挺舒服的，老闷着怪无聊的，下午要不要一起出去走走？`,
    ];
    const text = inviteTemplates[(day + hour) % inviteTemplates.length];
    return makeSms(sender, 'hangout_invite', text, {
      stickerId: 'sticker_milktea',
      relatedActionHint: `可点开「${sender.Name}」信息回复是否赴约`,
    });
  }

  // Gentle weather / stamina daily care if raining or protagonist tired
  const isRainy = /雨|雪|风暴|暴雨/.test(state.Weather || '');
  const isTired = Number(state.Protagonist?.Stamina ?? 90) <= 45;
  if ((isRainy || isTired) && pool.some((c) => Number(c.Affection ?? 0) >= 35)) {
    const sender = [...pool].sort((a, b) => Number(b.Affection ?? 0) - Number(a.Affection ?? 0))[0];
    const text = isRainy
      ? `外面下${state.Weather || '雨'}了，你出门记得带伞，别淋湿着凉了。`
      : `看你最近忙得连轴转的，注意按时吃饭早点休息，别硬扛着呀。`;
    return makeSms(sender, 'daily_care', text);
  }

  return { updatedFlags: flags };
}

/**
 * Formats a proactive intel/foreshadow SMS in natural, human-like spoken Chinese:
 * - NEVER leaks internal event titles (no 「事件名」 or meta labels).
 * - When the event is centered on the sender herself (e.g. her own choice/keepsake/feelings),
 *   rewrites into genuine FIRST-PERSON ("我" -> "你") expressing her own intentions directly.
 * - When the event is external (other people/factions/venues), shares the concrete detail naturally
 *   without robotic templates.
 */
export function formatNaturalProactiveIntelMessage(
  informant: Character,
  ev: WorldEventNode,
  state?: Partial<GameState>
): string {
  const protName = state?.Protagonist?.Name?.trim() || '';
  const charName = informant.Name.trim();
  const rawSource = String(ev.foreshadowHint || ev.summary || '')
    .replace(/^【[^】]{1,16}】\s*/, '')
    .replace(/^(?:线索|伏笔|提示|动向|情报|约定与动向|事件概要)[:：]\s*/, '')
    .trim();

  const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const charRe = charName ? new RegExp(escapeRe(charName), 'g') : null;
  const protRe = protName && protName.length >= 2 ? new RegExp(escapeRe(protName), 'g') : null;

  const isSelfCentered =
    ev.attachedCharacter === charName ||
    ev.eventArchetype === 'character_personal_arc' ||
    (Boolean(charName) && ev.title.includes(charName)) ||
    (Boolean(charName) && rawSource.startsWith(charName)) ||
    /^她(?:将|把|打算|准备|决定|交出|拿|想|会|愿|心|对|一直)/.test(rawSource);

  let body = rawSource;
  if (protRe) body = body.replace(protRe, '你');
  body = body.replace(/主角/g, '你').replace(/男主/g, '你');

  if (isSelfCentered) {
    if (charRe) body = body.replace(charRe, '我');
    body = body
      .replace(/她自己/g, '我自己')
      .replace(/她的/g, '我的')
      .replace(/她/g, '我')
      // Convert omniscient past-tense summary into natural first-person intention
      .replace(/我交出了/g, '我打算把')
      .replace(/我拿出了/g, '我准备把')
      .replace(/我递出了/g, '我想把')
      .replace(/，?作为信任的最终抵押/g, '亲手交给你，把我的信任全部托付给你')
      .replace(/作为信任的抵押/g, '交给你，代表我对你的全部信任')
      .replace(/作为(?:定情|信任|最终)信物/g, '交给你当作我对你的信任')
      .replace(/我决定了/g, '我已经想清楚了，决定')
      .replace(/我向你吐露了/g, '有些一直藏在心里的话，我想亲口告诉你')
      .replace(/我向你表白了/g, '其实有句话我憋了很久，想当面跟你说')
      .replace(/我愿意/g, '我愿意');

    // Ensure if "我打算把..." lacks a closing verb like "交给你", complete it smoothly
    if (/我(?:打算|准备|想)把[^，。！？]+$/.test(body) && !/(?:给你|交给你|送给你|托付给你)/.test(body)) {
      body = `${body}亲手交给你`;
    }
    body = body.replace(/[。！!]+$/, '').trim();

    const aff = Number(informant.Affection ?? 40);
    const opener =
      aff >= 60
        ? '有件事我想了好久，还是想先跟你说一声——'
        : '有个一直放在心里的事，我想亲口告诉你——';
    const closer =
      ev.location && !body.includes(ev.location)
        ? `回头有空的话，我们在「${ev.location}」见一面吧。`
        : '回头有空见一面，我当面跟你说。';
    return `${opener}${body}。${closer}`;
  }

  // External rumor / concrete clue (no event title, conversational tone)
  if (charRe) body = body.replace(charRe, '我');
  body = body
    .replace(/准时赴约可推进关系[^。]*。?/g, '')
    .replace(/若失约[^。]*。?/g, '')
    .replace(/[。！!]+$/, '')
    .trim()
    .slice(0, 78);

  const daySeed = Math.max(1, Number(state?.Day || 1)) + body.length;
  const externalTemplates = [
    `对了，刚听说一件事觉得得提醒你一下——${body}。你自己留意着点。`,
    `顺口跟你说一声，我这边听到点风声：${body}。有需要的话随时找我。`,
    `刚才偶然听人提起来，${body}。提前告诉你，好心里有个准备。`,
  ];
  return externalTemplates[daySeed % externalTemplates.length];
}

/**
 * Builds a concise summary of today's Weekly_Schedule & Contact roster for AI prompts.
 */
export function summarizeWeeklyScheduleAndContactsForAI(state: Partial<GameState>): string {
  const lines: string[] = [];
  const year = Number(state.Year || 2026);
  const month = Number(state.Month || 9);
  const dom = Number(state.DayOfMonth || 1);
  const day = Number(state.Day || 1);
  const iso = getIsoWeekdayFromLabel(state.Weekday, year, month, dom);
  const dateKey = getDateKey(year, month, dom);
  const holiday = isHolidayDate(month, dom, iso, state.World_Festivals);
  const todayItems = getScheduleItemsForDate(state.Weekly_Schedule, iso, dateKey, day, holiday);
  const festivalsToday = getFestivalsForDate(month, dom, state.World_Festivals);

  const profileLabelMap: Record<WorldSettingProfile, string> = {
    strict_high_school: '严格普通高中（旷课将遭班主任严惩/通知家长）',
    elite_academy: '贵族/精英学院（旷课按风纪学分/学生会规章处置，与普通高中不同）',
    university: '大学校园（旷课扣平时分/累计触发学业预警）',
    corporate: '现代职场/企业（缺席例会扣绩效并受上司追责）',
    cultivation: '宗门/修真界（缺席晨课或轮值受执事戒律处分）',
    ancient: '古代书院/官场（缺席功课或点卯受先生/上官责罚）',
    modern_general: '现代日常环境',
  };
  const profile =
    state.World_Setting_Profile ||
    detectWorldSettingProfile(state.World_Lore || '', state.Location || '', state.Protagonist?.Identity || '', state.Template_Name || '');

  lines.push(`【每周固定日程与考勤背景：${profileLabelMap[profile]}】`);
  if (festivalsToday.length > 0) {
    lines.push(`- 今日节日/特殊纪念日：${festivalsToday.map((f) => `${f.name}${f.isHoliday ? '(放假)' : ''}：${f.description}`).join('；')}`);
  }
  if (todayItems.length > 0) {
    const statusMap = {
      holiday_off: '假日停课/休假',
      excused: '已请假免考勤',
      completed: '已完成',
      missed: '已缺勤',
      scheduled: '待进行',
    };
    const itemLines = todayItems.map(
      (it) =>
        `  · ${formatScheduleTimeRange(it)} ${it.title}${it.location ? `@${it.location}` : ''} [${it.mandatory ? '必修/必到' : '选修/社团'}｜${statusMap[it.statusForDate]}]`
    );
    lines.push(`- 今日（${WEEKDAY_NAMES_ISO[iso]}）固定安排：\n${itemLines.join('\n')}`);
  } else {
    lines.push(`- 今日（${WEEKDAY_NAMES_ISO[iso]}）无强制固定课表/例会安排，可自由支配。`);
  }

  const allActive = (state.Weekly_Schedule || []).filter((it) => it.active !== false);
  if (allActive.length > 0) {
    const clubs = allActive.filter((it) => it.category === 'club').map((it) => it.title);
    if (clubs.length > 0) {
      lines.push(`- 当前加入的固定社团：${clubs.join('、')}（玩家可在对话中提出请假或更换社团/课程）`);
    }
  }

  // Contact summary so AI knows who protagonist has contact with vs strangers
  const noContactNames = (state.Characters || [])
    .filter((c) => c?.Name && !c.IsDead && !hasCharacterContact(c, state))
    .map((c) => c.Name);
  if (noContactNames.length > 0) {
    lines.push(`- 尚未获得联系方式的角色（不可凭空发消息/打电话，需在剧情中加好友或要到号码）：${noContactNames.join('、')}`);
  }
  if (!hasSmartphoneDevice(state)) {
    lines.push(`- 【通讯限制】主角当前没有智能手机/通讯工具，无法使用远程通话与发消息。`);
  }

  return lines.join('\n');
}
