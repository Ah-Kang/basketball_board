import {isUpcoming} from './ui-events.js';
import {compareEvents} from './event-order.js';

const provinces=['서울','경기','인천','부산','대구','대전','광주','울산','세종','강원','충북','충남','전북','전남','경북','경남','제주'];
export function validatePreferences(input) {
  if(!input || typeof input!=='object' || Array.isArray(input))throw new Error('선호 조건을 확인해 주세요.');
  function choices(key,allowed) {
    const values=input[key];
    if(!Array.isArray(values)||values.length>allowed.length||values.some(value=>!allowed.includes(value)))throw new Error('선호 조건을 다시 선택해 주세요.');
    return [...new Set(values)];
  }
  if(!Array.isArray(input.regions)||input.regions.length>20)throw new Error('활동 지역은 최대 20개까지 선택해 주세요.');
  const regions=[];
  for(const item of input.regions) {
    if(!item||!provinces.includes(item.province)||typeof item.city!=='string'||!item.city.trim()||item.city.length>30||!/^[-가-힣a-zA-Z0-9 .]+$/.test(item.city))throw new Error('활동 지역을 다시 선택해 주세요.');
    const region={province:item.province,city:item.city.trim()};
    if(!regions.some(r=>r.province===region.province&&r.city===region.city))regions.push(region);
  }
  if(typeof input.completed!=='boolean')throw new Error('프로필 설정 상태를 확인해 주세요.');
  return {regions,types:choices('types',['pickup','practice','rental']),days:choices('days',[0,1,2,3,4,5,6]),times:choices('times',['morning','afternoon','evening']),completed:input.completed};
}

function normalizedCity(value){return String(value||'').replace(/[시군구]$/,'');}
export function matchesPreferences(event,preferences={}) {
  if(preferences.regions?.length&&!preferences.regions.some(region=>region.province===event.province&&normalizedCity(region.city)===normalizedCity(event.city)))return false;
  if(preferences.types?.length&&!preferences.types.includes(event.type))return false;
  const date=new Date(`${event.date}T12:00:00+09:00`);
  if(!Number.isFinite(date.getTime()))return false;
  // The UTC date at noon in Korea is the same calendar date, independent of the viewer's timezone.
  if(preferences.days?.length&&!preferences.days.includes(date.getUTCDay()))return false;
  if(preferences.times?.length) {
    if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(event.startTime||'') || (event.startTime==='00:00'&&event.endTime==='00:00'))return false;
    const hour=Number(event.startTime.slice(0,2));
    const period=hour>=6&&hour<12?'morning':hour>=12&&hour<18?'afternoon':'evening';
    if(!preferences.times.includes(period))return false;
  }
  return true;
}

export function personalizedEvents(events,profile,now=new Date()) {
  const preferences=profile?.preferences?.completed?profile.preferences:{};
  const skillScore=event=>{
    if(!['beginner','intermediate'].includes(profile?.skill))return 0;
    const text=`${event.title||''} ${event.level||''}`;
    if(/초보\s*(불가|제외)|초급\s*(불가|제외)/.test(text))return 0;
    return /입문|초보|초급|즐농/.test(text)?1:0;
  };
  return events.filter(event=>isUpcoming(event,now)&&matchesPreferences(event,preferences))
    .sort((a,b)=>skillScore(b)-skillScore(a)||compareEvents(a,b));
}
