import { GameTemplate, PlotPoint, WorldEventNode } from '../types';
import {
  TIANLONG_WORLD_LORE,
  TIANLONG_ZONES,
  TIANLONG_LOCATIONS,
  TIANLONG_PRICE_TABLE,
  TIANLONG_FESTIVALS,
  TIANLONG_PROTAGONIST,
  TIANLONG_CHARACTERS,
  TIANLONG_SECONDARY_CHARACTERS,
  TIANLONG_FACT_LOCKS,
} from './tianlongWorld';
import { TIANLONG_EVENTS_PART1 } from './tianlongEventsPart1';
import { TIANLONG_EVENTS_PART2 } from './tianlongEventsPart2';
import { createTianlongMeridianModule } from '../lib/wuxiaMeridianModule';

const locationCoordsById = new Map(
  TIANLONG_LOCATIONS.map((loc) => [loc.id, loc.coords])
);

export const TIANLONG_WORLD_EVENTS: WorldEventNode[] = [
  ...TIANLONG_EVENTS_PART1,
  ...TIANLONG_EVENTS_PART2,
].map((ev, index) => {
  const coords = ev.locationId ? locationCoordsById.get(ev.locationId) : undefined;
  return {
    ...ev,
    sequenceOrder: ev.sequenceOrder ?? index + 1,
    ...(coords && !ev.locationCoords ? { locationCoords: { ...coords } } : {}),
  };
});

export const TIANLONG_MAIN_PLOT_POINTS: PlotPoint[] = TIANLONG_WORLD_EVENTS.map((ev, idx) => ({
  id: ev.id,
  order: idx + 1,
  text: `${idx + 1}. ${ev.title}：${ev.summary}`,
}));

const START_LOCATION = TIANLONG_LOCATIONS[0];
const TIANLONG_MERIDIAN_MODULE = createTianlongMeridianModule();

export const TIANLONG_DUANYU_TEMPLATE: GameTemplate = {
  id: 'tianlong_duanyu_120',
  name: '天龙八部 · 段誉逆命录（127事件·经脉武学完整版）',
  title: '天龙八部 · 段誉逆命录（127事件·经脉武学完整版）',
  description:
    '以大理镇南王世子段誉为主角，自无量山剑湖宫启程直至雁门关与契丹王庭终章，完整收录127条环环相扣的因果与武学奇遇事件、10座核心城镇、17处精细小区域与33处真实万里尺度地图节点，并专属挂靠【天龙武学与周身经脉体系】辅助模块。所有内功（北冥神功、大理枯禅一阳内功、小无相功、无崖子七十年逍遥真气、八荒六合唯我独尊功、少林易筋经、冰蚕寒毒玄功）与外功（凌波微步、一阳指、六脉神剑、天山六阳掌/折梅手、白虹掌力、降龙十八掌、斗转星移）均须在主对话或对应事件中正式学习解锁，主对话打坐修炼与演武实时同步至经脉系统；收录14位可攻略红颜与三大终局分支。',
  narrativeMode: 'event',
  eventImmersive: false,
  worldScale: 'grand_world',
  worldLore: TIANLONG_WORLD_LORE,
  worldEvents: TIANLONG_WORLD_EVENTS,
  worldZones: TIANLONG_ZONES,
  worldLocations: TIANLONG_LOCATIONS,
  priceTable: TIANLONG_PRICE_TABLE,
  worldFestivals: TIANLONG_FESTIVALS,
  weeklySchedule: [],
  worldSettingProfile: 'ancient',
  worldFactLocks: TIANLONG_FACT_LOCKS,
  worldModules: [structuredClone(TIANLONG_MERIDIAN_MODULE)],
  mainPlot: TIANLONG_MAIN_PLOT_POINTS,
  initialState: {
    Day: 1,
    Year: 1091,
    Month: 4,
    DayOfMonth: 12,
    Weekday: '周三',
    CalendarLabel: '元祐六年四月十二',
    Calendar_Event: '无量剑东西宗五年一度比剑之日',
    Time: '09:20',
    Hour: 9,
    Minute: 20,
    Weather: '山岚微晴',
    Location: START_LOCATION.name,
    Current_Location_Id: START_LOCATION.id,
    Current_Coords: { ...START_LOCATION.coords },
    World_Scale: 'grand_world',
    World_Zones: TIANLONG_ZONES,
    World_Locations: TIANLONG_LOCATIONS,
    Price_Table: TIANLONG_PRICE_TABLE,
    World_Festivals: TIANLONG_FESTIVALS,
    Weekly_Schedule: [],
    Weekly_Schedule_Initialized: true,
    World_Setting_Profile: 'ancient',
    World_Fact_Locks: TIANLONG_FACT_LOCKS,
    Money: TIANLONG_PROTAGONIST.Money ?? 680,
    Inventory: [...TIANLONG_PROTAGONIST.Inventory],
    Characters: TIANLONG_CHARACTERS,
    SecondaryCharacters: TIANLONG_SECONDARY_CHARACTERS,
    Protagonist: TIANLONG_PROTAGONIST,
    Protagonist_Bio: TIANLONG_PROTAGONIST.Bio,
    Player_Stats: {
      Charm: TIANLONG_PROTAGONIST.Charm,
      Intelligence: TIANLONG_PROTAGONIST.Intelligence,
      Strength: 18,
      Stamina: TIANLONG_PROTAGONIST.Stamina,
      Status: TIANLONG_PROTAGONIST.StatusScore,
    },
    Novel_Info: {
      name: '天龙八部',
      chapter: '第一回 青衫磊落险峰行（无量山剑湖宫）',
    },
    Narrative_Mode: 'event',
    Event_Immersive: false,
    World_Lore: TIANLONG_WORLD_LORE,
    World_Events: TIANLONG_WORLD_EVENTS,
    Completed_Events: [],
    Abolished_Events: [],
    World_Modules: [structuredClone(TIANLONG_MERIDIAN_MODULE)],
    Main_Plot: TIANLONG_MAIN_PLOT_POINTS.map((p) => p.text),
    Current_Plot_Index: 0,
    Plot_Transition_Detail: '无量山剑湖宫比剑启幕，一段横跨大理、姑苏、中原、天山、西夏与雁门关的传奇江湖由此展开。',
    Plot_Flags: {
      world_power_system: '内力',
      starting_arc: 'wuliang_jianhugong',
    },
    Settings: {
      NarrativeMode: 'event',
      EventImmersive: false,
      PlotMode: false,
      RealityMode: false,
    },
  },
  initialNarrative:
    '暮春四月的无量山岚气未散，剑湖宫飞檐下白瀑轰鸣，清冽水雾顺着石阶扑面而来。\n\n你一身月白长衫外罩湖蓝道袍，摇着那柄题满周易卦辞的湘妃竹折扇，才刚躲开大理镇南王府催婚逼武的唠叨，闲逛到这处偏僻山门。正殿之中剑气交鸣，无量剑东宗掌门左子穆与西宗辛双清正为了五年一度的剑湖宫居留权斗得面红耳赤，一招一式虽煞有介事，在你这读惯了佛经易理的书生眼里却未免有些拘泥。\n\n殿外青石廊下忽有几片西瓜子壳轻飘飘落了下来，恰好擦过你的肩头。你下意识抬头望去，只见高耸的横梁上坐着个十六七岁的翠衣少女，两条小腿一晃一晃，手里抓着把瓜子嗑得正香，肩头还蹲着一只通体雪白、眼珠滴溜直转的小貂。她察觉你抬头，不但不躲，反倒弯起一双亮晶晶的杏眼冲你做了个鬼脸，压低声音冲梁下笑道：“喂，那穿青衫的书呆子，别傻站着啦，待会儿神农帮那群丑八怪冲进来，可有好戏瞧呢！”\n\n话音未落，山门外果然骤起一阵尖锐哨响与杂乱脚步声，满身草药腥气的神农帮帮众已提着药锄兵刃围了上来。',
  initialOptions: [
    { id: 'A', text: '合扇微笑拱手，仰头压低声音询问梁上翠衣少女名姓与神农帮来意' },
    { id: 'B', text: '步入剑湖宫大殿旁观东西宗比剑，顺便看看左子穆如何应付门外变故' },
    { id: 'C', text: '先绕去剑湖宫后山石径探看地势，留意那片云雾缭绕的无量玉壁' },
  ],
};
