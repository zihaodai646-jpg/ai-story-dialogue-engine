import type { ChatTxtAttachment, InventoryItem } from '../types';

/**
 * Regex recognizing obtained documents / files / records / evidence that should be
 * represented and viewable in .txt format inside the game.
 */
export const DOCUMENT_FILE_ITEM_REGEX =
  /(?:\.txt$|文件|文档|资料|档案|合同|协议|报告|证明|信件|密信|情书|家书|遗书|遗嘱|日记|笔记|笔录|清单|证据|账本|账单|流水|报表|契约|秘籍|卷宗|调查|简报|病历|成绩单|通知书|策划书|计划书|名单|情报|授权书|凭证|图纸|设计图|录音文字|记录|备忘录|说明书|合同书|证明书|保证书|检讨书|剧本|手稿|传单|信笺|便签|字条)/i;

const EVIDENCE_DOCUMENT_REGEX =
  /(?:证据|账本|流水|合同|协议|密信|录音|笔录|档案|卷宗|调查|病历|授权书|遗嘱|清单|名单|情报|契约|凭证)/i;

const MAX_IMPORT_TXT_BYTES = 200 * 1024; // 200 KB safety cap
const MAX_STORED_TXT_CHARS = 6000;

export function sanitizeTxtFileName(rawName: string): string {
  let clean = String(rawName || '')
    .trim()
    .replace(/\.txt$/i, '')
    .replace(/[\\/:*?"<>|\r\n\t]+/g, '_')
    .replace(/^\.+/, '')
    .trim();
  if (!clean) clean = '未命名文档';
  if (clean.length > 48) clean = clean.slice(0, 48).trim();
  return `${clean}.txt`;
}

export function stripTxtExtension(name: string): string {
  return String(name || '').trim().replace(/\.txt$/i, '').trim();
}

export function isDocumentLikeItem(item: string | Partial<InventoryItem> | null | undefined): boolean {
  if (!item) return false;
  if (typeof item !== 'string') {
    if (item.IsTxtFile) return true;
    if (item.FileName && /\.txt$/i.test(item.FileName)) return true;
    if (String(item.Type || '').toLowerCase() === 'evidence') return true;
    const blob = `${item.Name || ''} ${item.Description || ''}`;
    return DOCUMENT_FILE_ITEM_REGEX.test(item.Name || '') || (/(?:文件|文档|档案|证据|资料|报告|记录)/.test(blob) && !/(?:手机|钥匙|门禁卡|药水|面包|蛋糕|咖啡|奶茶|衣服|项链|戒指|手链|吊坠)/.test(item.Name || ''));
  }
  return DOCUMENT_FILE_ITEM_REGEX.test(item);
}

export function buildConciseTxtContent(params: {
  title: string;
  description?: string;
  source?: string;
  isEvidence?: boolean;
  existingContent?: string;
}): string {
  const existing = String(params.existingContent || '').trim();
  if (existing && existing.length >= 6) {
    return existing.slice(0, MAX_STORED_TXT_CHARS);
  }
  const cleanTitle = stripTxtExtension(params.title) || '未命名文档';
  const desc = String(params.description || '').trim() || `关于「${cleanTitle}」的简明记录。`;
  const lines = [
    `【文档名称】${cleanTitle}.txt`,
    params.isEvidence ? '【文件性质】关键证据 / 资料' : '【文件性质】文本资料 / 记录',
    params.source ? `【来源】${params.source}` : '',
    '',
    '【简介描述】',
    desc,
  ].filter((line, idx, arr) => !(line === '' && arr[idx - 1] === ''));
  return lines.join('\n').trim();
}

export function enrichItemWithTxtFormat(
  raw: string | InventoryItem,
  defaultSource?: string
): InventoryItem {
  const base: InventoryItem =
    typeof raw === 'string'
      ? { Name: raw }
      : { ...raw };

  const cleanBaseName = stripTxtExtension(base.Name || '未命名文档');
  const fileName = sanitizeTxtFileName(base.FileName || cleanBaseName);
  const isEv =
    base.IsEvidence !== undefined
      ? Boolean(base.IsEvidence)
      : String(base.Type || '').toLowerCase() === 'evidence' || EVIDENCE_DOCUMENT_REGEX.test(`${cleanBaseName} ${base.Description || ''}`);
  const summary =
    String(base.Description || '').trim() ||
    (base.TxtContent ? extractBriefSummaryFromTxt(base.TxtContent) : `${cleanBaseName}的简介与记录。`);
  const content = buildConciseTxtContent({
    title: cleanBaseName,
    description: summary,
    source: base.FileSource || defaultSource,
    isEvidence: isEv,
    existingContent: base.TxtContent,
  });

  return {
    ...base,
    Name: fileName,
    Description: summary,
    Type: base.Type && base.Type !== 'normal' ? base.Type : (isEv ? 'evidence' : 'special'),
    IsSpecial: base.IsSpecial ?? true,
    Unique: base.Unique ?? true,
    IsTxtFile: true,
    FileName: fileName,
    TxtContent: content,
    FileSource: base.FileSource || defaultSource,
    IsEvidence: isEv,
  };
}

export function extractBriefSummaryFromTxt(content: string, maxLen: number = 160): string {
  const cleaned = String(content || '')
    .replace(/\r\n/g, '\n')
    .replace(/^【(?:文档名称|文件性质|来源|简介描述)】.*$/gm, '')
    .replace(/\n+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return '无正文简介。';
  return cleaned.length > maxLen ? `${cleaned.slice(0, maxLen)}…` : cleaned;
}

export function itemToChatTxtAttachment(item: string | InventoryItem): ChatTxtAttachment {
  const enriched = enrichItemWithTxtFormat(item);
  const title = stripTxtExtension(enriched.FileName || enriched.Name);
  const content = enriched.TxtContent || buildConciseTxtContent({ title, description: enriched.Description, isEvidence: enriched.IsEvidence });
  return {
    type: 'txt',
    fileName: enriched.FileName || sanitizeTxtFileName(title),
    title,
    summary: enriched.Description || extractBriefSummaryFromTxt(content),
    content,
    itemName: enriched.Name,
    isEvidence: enriched.IsEvidence,
    source: enriched.FileSource,
  };
}

export function chatTxtAttachmentToItem(att: ChatTxtAttachment, fallbackSource?: string): InventoryItem {
  const fileName = sanitizeTxtFileName(att.fileName || att.title || '收到文件');
  const title = stripTxtExtension(att.title || fileName);
  const summary = String(att.summary || '').trim() || extractBriefSummaryFromTxt(att.content || '');
  const content = buildConciseTxtContent({
    title,
    description: summary,
    source: att.source || fallbackSource,
    isEvidence: att.isEvidence,
    existingContent: att.content,
  });
  return {
    Name: fileName,
    Description: summary,
    Type: att.isEvidence ? 'evidence' : 'special',
    IsSpecial: true,
    Unique: true,
    IsTxtFile: true,
    FileName: fileName,
    TxtContent: content,
    FileSource: att.source || fallbackSource,
    IsEvidence: Boolean(att.isEvidence),
  };
}

export function downloadTxtFile(fileName: string, content: string): void {
  const safeName = sanitizeTxtFileName(fileName);
  const blob = new Blob([content || ''], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = safeName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function parseImportedTxtFile(file: File): Promise<{
  item: InventoryItem;
  attachment: ChatTxtAttachment;
}> {
  if (!file) {
    throw new Error('未选择文件。');
  }
  const lowerName = (file.name || '').toLowerCase();
  const isTxt = lowerName.endsWith('.txt') || file.type === 'text/plain' || file.type === '';
  if (!isTxt) {
    throw new Error('仅支持导入 .txt 纯文本文件。');
  }
  if (file.size > MAX_IMPORT_TXT_BYTES) {
    throw new Error('TXT 文件过大（上限 200KB），请精简后再导入。');
  }
  const rawText = await file.text();
  const safeContent = String(rawText || '').replace(/\u0000/g, '').trim().slice(0, MAX_STORED_TXT_CHARS);
  const fileName = sanitizeTxtFileName(file.name);
  const title = stripTxtExtension(fileName);
  const summary = extractBriefSummaryFromTxt(safeContent || `本地导入的文本文件：${title}`);
  const finalContent = safeContent || buildConciseTxtContent({ title, description: summary, source: '本地导入' });
  const isEv = EVIDENCE_DOCUMENT_REGEX.test(`${title} ${summary}`);

  const attachment: ChatTxtAttachment = {
    type: 'txt',
    fileName,
    title,
    summary,
    content: finalContent,
    itemName: fileName,
    isEvidence: isEv,
    source: '本地导入',
  };
  const item = chatTxtAttachmentToItem(attachment, '本地导入');
  return { item, attachment };
}
