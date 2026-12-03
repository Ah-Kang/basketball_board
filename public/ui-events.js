export function eventSourceLabel(event) {
  if(event.sourceKind==='native')return '바스켓';
  const name=String(event.sourceCafe||'').trim();
  if(/BDR|동아리\s*농구/i.test(name))return 'BDR';
  if(/NSB|농심|콘로우|cornrow/i.test(name))return 'NSB 농심';
  return name||'카페';
}

export function eventStartLabel(event) {
  return !event.startTime || (event.startTime === '00:00' && event.endTime === '00:00') ? '시간 확인' : event.startTime;
}

export function eventTimeLabel(event) {
  if (eventStartLabel(event) === '시간 확인') return '시간 확인 필요';
  return event.endTime ? `${event.startTime}–${event.endTime}` : `${event.startTime} 시작 · 종료 시간 미정`;
}

export function koreaToday(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
}

export function dateKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
}

export function monthCells(date) {
  const first = new Date(date.getFullYear(), date.getMonth(), 1, 12);
  const count = Math.ceil((first.getDay() + new Date(first.getFullYear(),first.getMonth()+1,0).getDate()) / 7) * 7;
  return Array.from({length:count}, (_,i) => new Date(first.getFullYear(),first.getMonth(),1-first.getDay()+i,12));
}

export function weekCells(key) {
  const date = new Date(`${key}T12:00:00`);
  return Array.from({length:7}, (_,i) => new Date(date.getFullYear(),date.getMonth(),date.getDate()-date.getDay()+i,12));
}

export function isUpcoming(event, now = new Date()) {
  const today = koreaToday(now);
  if (!event.date || event.date < today || ['closed','cancelled'].includes(event.status)) return false;
  if (event.date > today || !event.startTime || (event.startTime === '00:00' && event.endTime === '00:00')) return true;
  const start = new Date(`${event.date}T${event.startTime}:00+09:00`).getTime();
  return Number.isFinite(start) && start > now.getTime();
}

export function recommendEvents(events, mode, now = new Date()) {
  const today = koreaToday(now);
  const start = new Date(`${today}T12:00:00`);
  // Sunday belongs to the current weekend, not the following Saturday.
  const offset = start.getDay() === 0 ? -1 : 6 - start.getDay();
  const saturday = dateKey(new Date(start.getFullYear(),start.getMonth(),start.getDate()+offset,12));
  const sunday = dateKey(new Date(start.getFullYear(),start.getMonth(),start.getDate()+offset+1,12));
  return events.filter(event => {
    if (!isUpcoming(event,now)) return false;
    if (mode === 'today') return event.date === today && Number(event.startTime?.split(':')[0]) >= 18;
    if (mode === 'weekend') return event.date >= saturday && event.date <= sunday;
    const text = `${event.title || ''} ${event.level || ''}`;
    return /초급|초보|입문|초중급/.test(text) && !/초보\s*(?:불가|제외)|초급\s*(?:불가|제외)/.test(text);
  });
}

export function groupCourts(events, now = new Date()) {
  const groups = new Map();
  for (const event of events) {
    const venue = String(event.venue || '').trim();
    if (!isUpcoming(event,now) || !venue || /확인|미정|미상|없음/.test(venue)) continue;
    const key = JSON.stringify([event.province || '', event.city || event.area || '', venue]);
    if (!groups.has(key)) groups.set(key,{key,venue,area:event.area || [event.province,event.city].filter(Boolean).join(' '),events:[]});
    groups.get(key).events.push(event);
  }
  return [...groups.values()].sort((a,b)=>b.events.length-a.events.length || a.venue.localeCompare(b.venue,'ko'));
}
