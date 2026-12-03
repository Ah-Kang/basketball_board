import test from 'node:test';
import assert from 'node:assert/strict';
import {koreaToday,monthCells,weekCells,dateKey,recommendEvents,isUpcoming,groupCourts} from '../public/ui-events.js';

const now=new Date('2026-12-03T07:00:00Z');
const event={id:'one',date:'2026-12-03',status:'open',startTime:'19:00',endTime:'21:00',title:'초급 픽업',level:'초급',venue:'체육관',area:'서울 성동'};

test('today uses Korea time even when the viewer is outside Korea',()=>{
  assert.equal(koreaToday(new Date('2026-12-31T15:01:00Z')),'2027-01-01');
});
test('month cells use whole weeks without an unnecessary sixth row',()=>{
  assert.equal(monthCells(new Date(2026,11,1)).length,35);
  assert.equal(monthCells(new Date(2026,7,1)).length,42);
  assert.equal(monthCells(new Date(2026,1,1)).length,28);
  assert.equal(dateKey(monthCells(new Date(2026,11,1))[0]),'2026-11-29');
});
test('collapsed calendar follows the selected week across a year boundary',()=>{
  assert.deepEqual(weekCells('2027-01-01').map(dateKey),['2026-12-27','2026-12-28','2026-12-29','2026-12-30','2026-12-31','2027-01-01','2027-01-02']);
});
test('recommendations exclude started and unavailable games',()=>{
  assert.deepEqual(recommendEvents([event,{...event,id:'past',startTime:'15:00'},{...event,id:'closed',status:'closed'},{...event,id:'cancelled',status:'cancelled'}],'today',now).map(e=>e.id),['one']);
  assert.equal(isUpcoming({...event,date:'2026-12-02'},now),false);
  assert.equal(isUpcoming({...event,startTime:'00:00',endTime:'00:00'},now),true);
  assert.equal(recommendEvents([{...event,startTime:'00:00',endTime:'00:00'}],'today',now).length,0);
});
test('weekend recommendations handle Sunday and year transitions',()=>{
  const rows=['2027-01-02','2027-01-03','2027-01-09'].map(date=>({...event,id:date,date}));
  assert.deepEqual(recommendEvents(rows,'weekend',new Date('2026-12-31T07:00:00Z')).map(e=>e.date),['2027-01-02','2027-01-03']);
  assert.deepEqual(recommendEvents(rows,'weekend',new Date('2027-01-03T07:00:00Z')).map(e=>e.date),['2027-01-03']);
});
test('beginner recommendations do not invent skill levels',()=>{
  assert.equal(recommendEvents([{...event,title:'게스트 모집',level:''}],'beginner',now).length,0);
  assert.equal(recommendEvents([{...event,title:'초보 불가',level:''}],'beginner',now).length,0);
  assert.equal(recommendEvents([event],'beginner',now).length,1);
});
test('court groups contain only known venues with upcoming games',()=>{
  const rows=[event,{...event,id:'two'},{...event,id:'other',area:'경기 용인'},{...event,id:'unknown',venue:'장소 확인 필요'},{...event,id:'past',date:'2026-12-01'}];
  const groups=groupCourts(rows,now);
  assert.equal(groups.length,2);assert.equal(groups[0].events.length,2);
  assert.notEqual(groups[0].key,groups[1].key);
});
