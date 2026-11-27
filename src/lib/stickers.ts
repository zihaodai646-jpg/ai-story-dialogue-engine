export interface ChatSticker {
  id: string;
  label: string;
  emoji: string;
  caption: string;
  meaning: string;
  accent: string;
}

export const CHAT_STICKERS: ChatSticker[] = [
  {
    id: 'sticker_shy',
    label: '脸红偷看',
    emoji: '😳',
    caption: '偷偷看你...',
    meaning: '表达害羞、心动、不好意思直说或期待对方温柔回应/夸奖',
    accent: 'border-rose-500/40 bg-rose-950/40 text-rose-200',
  },
  {
    id: 'sticker_hug',
    label: '求贴贴',
    emoji: '🫂',
    caption: '贴贴！',
    meaning: '撒娇求抱抱、黏人、主动拉近身体或情感距离',
    accent: 'border-pink-500/40 bg-pink-950/40 text-pink-200',
  },
  {
    id: 'sticker_milk_tea',
    label: '请你喝奶茶',
    emoji: '🧋',
    caption: '喝奶茶吗？',
    meaning: '发出轻松日常邀约、投喂示好、想找借口一起出门散步或约会',
    accent: 'border-amber-500/40 bg-amber-950/40 text-amber-200',
  },
  {
    id: 'sticker_pat',
    label: '摸摸头',
    emoji: '🫶',
    caption: '乖，摸摸头',
    meaning: '温柔安慰、宠溺哄人开心、表达偏爱与安抚情绪',
    accent: 'border-emerald-500/40 bg-emerald-950/40 text-emerald-200',
  },
  {
    id: 'sticker_angry_cute',
    label: '哼气鼓鼓',
    emoji: '😤',
    caption: '哼，不理你',
    meaning: '小傲娇闹别扭、轻微吃醋或故意赌气等着对方低头哄人',
    accent: 'border-orange-500/40 bg-orange-950/40 text-orange-200',
  },
  {
    id: 'sticker_sweat',
    label: '擦汗慌张',
    emoji: '😅',
    caption: '不是吧…',
    meaning: '尴尬心虚、无言吐槽、被戳中心事或打哈哈缓和气氛',
    accent: 'border-sky-500/40 bg-sky-950/40 text-sky-200',
  },
  {
    id: 'sticker_rose',
    label: '递小红花',
    emoji: '🌹',
    caption: '送你小花花',
    meaning: '真心夸赞、表达感谢、讨对方欢心或带有微妙暧昧的赞美',
    accent: 'border-red-500/40 bg-red-950/40 text-red-200',
  },
  {
    id: 'sticker_sleepy',
    label: '困成小猫',
    emoji: '😴',
    caption: '困到模糊…',
    meaning: '疲惫犯困、准备休息、互道晚安或撒娇示弱让人心疼',
    accent: 'border-indigo-500/40 bg-indigo-950/40 text-indigo-200',
  },
  {
    id: 'sticker_cheers',
    label: '好耶干杯',
    emoji: '🥂',
    caption: '好耶！',
    meaning: '开心兴奋、爽快答应约定、为好消息庆祝',
    accent: 'border-yellow-500/40 bg-yellow-950/40 text-yellow-200',
  },
  {
    id: 'sticker_beg',
    label: '拜托拜托',
    emoji: '🥹',
    caption: '拜托嘛~',
    meaning: '眼巴巴恳求、软磨硬泡、委屈撒娇希望对方心软答应请求',
    accent: 'border-purple-500/40 bg-purple-950/40 text-purple-200',
  },
];

export function getStickerById(id?: string | null): ChatSticker | undefined {
  if (!id) return undefined;
  const normalized = String(id).trim();
  return CHAT_STICKERS.find((s) => s.id === normalized || s.label === normalized);
}

export function formatStickerPromptGuide(): string {
  return CHAT_STICKERS.map(
    (s) => `- ${s.id}｜【${s.label}】(${s.emoji} "${s.caption}")：${s.meaning}`
  ).join('\n');
}
