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
  text = normalizeDigits(text);
  const numeric = text.match(/(?:^|[^\d])(\d{2})(\d{2})\s*[~-]\s*(\d{2})(\d{2})(?:[^\d]|$)/);
  if (numeric) {
    const startHour = normalizeHour(numeric[1]);
    const endHour = normalizeHour(numeric[3]);
    if (startHour !== null && endHour !== null) {
      return {
        startTime: `${String(startHour).padStart(2, "0")}:${numeric[2]}`,
        endTime: `${String(endHour).padStart(2, "0")}:${numeric[4]}`
      };
    }
  }

  const range = text.match(/(오전|오후|저녁|밤|새벽)?\s*(\d{1,2})(?::|\.|시\s*)?(\d{2})?\s*(?:분)?\s*시?\s*[~-]\s*(오전|오후|저녁|밤|새벽)?\s*(\d{1,2})(?::|\.|시\s*)?(\d{2})?\s*(?:분)?\s*시?/);
  if (range) {
    const startHour = normalizeHour(range[2], range[1]);
    const inheritedMarker = range[1] && /오후|저녁|밤|새벽/.test(range[1]) ? range[1] : undefined;
    let endHour = normalizeHour(range[5], range[4] || inheritedMarker);
    if (startHour === null || endHour === null) return null;
    if (startHour >= 18 && endHour === 12 && !range[4]) endHour = 0;
    return {
      startTime: `${String(startHour).padStart(2, "0")}:${range[3] || "00"}`,
      endTime: `${String(endHour).padStart(2, "0")}:${range[6] || "00"}`
    };
  }

  const compact = text.match(/(오전|오후|저녁|밤|새벽)?\s*(\d{1,2})\s*시\s*(오전|오후|저녁|밤|새벽)?\s*(\d{1,2})\s*시/);
  if (!compact) return null;
  const startHour = normalizeHour(compact[2], compact[1]);
  const inheritedMarker = compact[1] && /오후|저녁|밤|새벽/.test(compact[1]) ? compact[1] : undefined;
  let endHour = normalizeHour(compact[4], compact[3] || inheritedMarker);
  if (startHour === null || endHour === null) return null;
  if (startHour >= 18 && endHour === 12 && !compact[3]) endHour = 0;
  return {
    startTime: `${String(startHour).padStart(2, "0")}:00`,
    endTime: `${String(endHour).padStart(2, "0")}:00`
  };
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
  if (marker && /오후|저녁|밤/.test(marker) && hour < 12) hour += 12;
  if (marker === "오전" && hour === 12) hour = 0;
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
  const match = text.match(/([가-힣A-Za-z0-9\s]+(?:체육관|센터|코트|학교|아레나))/);
  return match?.[1]?.trim() || `${area} 장소 미정`;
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
