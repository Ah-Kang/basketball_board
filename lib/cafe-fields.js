export function decodeHtml(value) {
  return value
    .replaceAll("&amp;", "&")
    .replaceAll("&quot;", "\"")
    .replaceAll("&#39;", "'")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">");
}

export function inferProvider(url) {
  if (url.includes("cafe.naver.com")) return "naver";
  if (url.includes("cafe.daum.net")) return "daum";
  return "generic";
}

export function boardKey(board) {
  const provider = board.provider || inferProvider(board.url);
  try {
    const url = new URL(board.url);
    if (provider === "naver") {
      const cafeId = url.pathname.match(/cafes\/(\d+)/)?.[1] || url.searchParams.get("clubid") || "unknown";
      const menuId = url.pathname.match(/menus\/(\d+)/)?.[1] || url.searchParams.get("menuid") || "all";
      return `naver:${cafeId}:${menuId}`;
    }
    if (provider === "daum") {
      return `daum:${url.hostname}:${url.pathname.replace(/\/$/, "")}`;
    }
  } catch {
    return `${provider}:${board.url}`;
  }
  return `${provider}:${board.url}`;
}

export function cleanCafeName(name) {
  return String(name || "카페")
    .replace(/\s*메뉴\s*\d+\s*/g, "")
    .replace(/\s+/g, " ")
    .trim() || "카페";
}

export function inferDate(text, referenceDay = new Date().toISOString().slice(0, 10)) {
  text = normalizeDigits(text);
  const full = text.match(/(20\d{2})[.\-/년\s]+(\d{1,2})[.\-/월\s]+(\d{1,2})/);
  if (full) return formatDate(full[1], full[2], full[3]);

  const short = text.match(/(?:^|[^\d])(\d{1,2})\s*(?:[.\-/]|월)\s*(\d{1,2})\s*(?:일)?/);
  if (!short) return null;
  let year = Number(referenceDay.slice(0, 4));
  const currentMonth = Number(referenceDay.slice(5, 7));
  if (currentMonth === 12 && Number(short[1]) === 1) year++;
  if (currentMonth === 1 && Number(short[1]) === 12) year--;
  return formatDate(year, short[1], short[2]);
}

export function inferTime(text) {
  return timeMatches(text)[0]?.time || null;
}

const period = '(?:오전|오후|저녁|밤|새벽|아침|낮)';
const clock = `(?:${period}\\s*)?(?:\\d{1,2}\\s*[:.;]\\s*\\d{1,2}\\s*분?|\\d{1,2}\\s*시(?:\\s*(?:\\d{1,2}(?![\\d시])\\s*분?|반))?|\\d{3,4}|\\d{1,2})`;
const explicitClock = `(?:${period}\\s*)?(?:\\d{1,2}\\s*[:;]\\s*\\d{1,2}\\s*분?|\\d{1,2}\\s*시(?:\\s*(?:\\d{1,2}(?![\\d시])\\s*분?|반))?)`;

function titleText(text) {
  return normalizeDigits(text).replace(/[ㅡ～〜–—−]/g, '~').replace(/：/g, ':')
    .replace(/\bpm\s*/gi, '오후 ').replace(/\bam\s*/gi, '오전 ');
}

function withoutDates(text) {
  // Preserve offsets so time spans can also be excluded from venue candidates.
  return text.replace(/(?:20\d{2}\s*[.\-/년]\s*)?\d{1,2}\s*월\s*\d{1,2}\s*일?|(?:20\d{2}[.\-/])?\d{1,2}\s*[./]\s*\d{1,2}\s*\.?|20\d{2}-\d{1,2}-\d{1,2}|\d{1,2}-\d{1,2}(?=\s*(?:\([월화수목금토일]|[월화수목금토일]요일|일))/g, (value, index) => {
    if (!inferDate(value)) return value;
    if (value.includes('.') && (/^[~-]/.test(text.slice(index + value.length).trimStart()) || /[~-]\s*$/.test(text.slice(0, index)))) return value;
    return ' '.repeat(value.length);
  });
}

function readClock(value) {
  const marker = value.match(new RegExp(period))?.[0];
  const raw = value.replace(new RegExp(period), '').replace(/\s+/g, '');
  let match = raw.match(/^(\d{1,2})(?:[:.;](\d{1,2})분?|시(?:(\d{1,2})분?|(반))?)?$/);
  if (!match && /^\d{3,4}$/.test(raw)) match = [raw, raw.slice(0, -2), raw.slice(-2)];
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = match[4] ? 30 : Number(match[2] || match[3] || 0);
  if (hour > 24 || minute > 59 || (hour === 24 && minute !== 0)) return null;
  return { hour, minute, marker };
}

function timeMatches(text) {
  const clean = withoutDates(titleText(text)).replace(/\b0\d{1,2}[- ]\d{3,4}[- ]\d{4}\b/g, value => ' '.repeat(value.length));
  const pattern = new RegExp(`(?<![\\d:.;/-])(${clock})\\s*(?:[~-]|부터)\\s*(${clock})(?:\\s*까지)?(?![\\d:.;]|월|일|명|원|번)|(?<![\\d:.;/-])(${explicitClock})\\s*(${explicitClock})(?![\\d:.;])|(?<![\\d:.;/-])(${explicitClock})(?![\\d:.;])`, 'g');
  const result = [];
  for (const match of clean.matchAll(pattern)) {
    const start = readClock(match[1] || match[3] || match[5]);
    const endRaw = match[2] || match[4];
    const end = endRaw ? readClock(endRaw) : null;
    if (!start || (endRaw && !end)) continue;
    const startHour = normalizeHour(start.hour, start.marker);
    let endHour = end && normalizeHour(end.hour, end.marker);
    if (end && !end.marker && end.hour < 12) {
      if (/오후|저녁|밤|낮/.test(start.marker || '')) endHour += 12;
      if (/오전|아침/.test(start.marker || '') && endHour < startHour) endHour += 12;
      if (startHour >= 18 && endHour < startHour && endHour >= 12) endHour -= 12;
    }
    if (end && !end.marker && startHour >= 18 && end.hour === 12) endHour = 0;
    const format = (hour, minute) => `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
    // Empty endTime means unknown; 00:00 is reserved for an explicitly parsed midnight.
    result.push({index:match.index, length:match[0].length, time:{startTime:format(startHour, start.minute), endTime:end ? format(endHour, end.minute) : ''}});
  }
  return result;
}

export function formatDate(year, month, day) {
  const yyyy = Number(year);
  const mm = Number(month);
  const dd = Number(day);
  if (!Number.isInteger(yyyy) || !Number.isInteger(mm) || !Number.isInteger(dd)) return null;
  if (mm < 1 || mm > 12 || dd < 1 || dd > 31) return null;
  if (new Date(Date.UTC(yyyy, mm - 1, dd)).getUTCDate() !== dd) return null;
  return `${yyyy}-${String(mm).padStart(2, "0")}-${String(dd).padStart(2, "0")}`;
}

export function normalizeHour(hourText, marker) {
  let hour = Number(hourText);
  if (!Number.isInteger(hour) || hour < 0 || hour > 24) return null;
  if (marker && /오후|저녁|밤|낮/.test(marker) && hour < 12) hour += 12;
  if (marker && /오전|새벽|아침/.test(marker) && hour === 12) hour = 0;
  if (hour === 24) hour = 0;
  return hour;
}

export function normalizeDigits(value) {
  return String(value || "").replace(/[０-９]/g, (digit) => String.fromCharCode(digit.charCodeAt(0) - 0xfee0));
}

export function inferType(text) {
  if (/연습\s*게임|상대팀|팀게임|교류전|친선전|초청|팀\s*구합니다|팀구합니다/.test(text)) return "practice";
  if (/대관|쉐어|공유|체육관\s*양도|코트\s*양도/.test(text)) return "rental";
  return "pickup";
}

export function inferArea(text, fallback = "미정") {
  const areas = ["용인", "하남", "동탄", "오산", "안양", "김포", "고양", "강북", "강서", "송파", "은평", "성동", "강동", "강남", "잠실", "성수", "마포", "홍대", "신촌", "건대", "노원", "수원", "분당", "일산", "인천"];
  return areas.find((area) => text.includes(area)) || fallback;
}

export function inferVenue(text, area) {
  let clean = titleText(text);
  for (const span of timeMatches(clean).reverse()) clean = clean.slice(0, span.index) + ' '.repeat(span.length) + clean.slice(span.index + span.length);
  clean = withoutDates(clean);
  const suffix = '(?:체육관|센터|코트|학교|아레나|수련관|운동장|스포츠|스포피아|보훈원|컨퍼런스장|전문대|짐|YMCA)';
  const pattern = new RegExp(`[가-힣A-Za-z0-9]*${suffix}`, 'gi');
  for (const match of clean.matchAll(pattern)) {
    let venue = match[0];
    if (/^팀|팀$/.test(venue)) continue;
    let prefix = clean.slice(0, match.index);
    for (let count = 0; count < 3; count++) {
      const before = prefix.match(/([가-힣A-Za-z0-9]+)\s+$/);
      if (!before || !(/시$|구$|동$|군$|역$|인근$|국제$/.test(before[1]) || before[1] === area || inferArea(before[1], '') === before[1] || (/^(?:컨퍼런스장|YMCA)$/i.test(venue) && !/팀|요일|모집|게스트/.test(before[1])))) break;
      venue = `${before[1]} ${venue}`;
      prefix = prefix.slice(0, before.index);
    }
    if (new RegExp(`^${suffix}$`, 'i').test(venue)) continue;
    const after = clean.slice(match.index + match[0].length).match(/^(?:\s+\d+층)?(?:\s+(?:[가-힣A-Za-z0-9]*(?:체육관|센터|코트|운동장)|[가-힣]+관))?(?:\s+\d+층)?/);
    return `${venue}${after?.[0] || ''}`.trim();
  }
  return `${area} 장소 미정`;
}

export function inferFee(text) {
  const won = text.match(/(\d{1,3}(?:,\d{3})*|\d+)\s*원/);
  if (won) return Number(won[1].replaceAll(",", ""));
  const manwon = text.match(/(\d+)\s*만\s*원/);
  if (manwon) return Number(manwon[1]) * 10000;
  return 0;
}

export function inferSpots(text) {
  const match = text.match(/(?:남은\s*)?(?:자리|인원|모집)\s*(\d+)\s*명?/);
  return match ? Number(match[1]) : 0;
}

export function stableId(value, provider = "cafe") {
  let hash = 0;
  for (const char of value) hash = ((hash << 5) - hash + char.charCodeAt(0)) | 0;
  return `${provider}-${Math.abs(hash)}`;
}
