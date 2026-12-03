import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseTitlePost } from './naver-cafe-scraper.js';
import { isAdmin, createAnalytics } from '../lib/analytics.js';
import { Readable } from 'node:stream';
import { randomUUID } from 'node:crypto';
const board={name:'BDR',provider:'daum',url:'https://m.cafe.daum.net/dongarry/Dilr'};
test('제목만 파싱하고 본문과 연락처를 제거',()=>{
 const event=parseTitlePost({title:'[용인] 12/5 19:00~21:00 JJ클랜 게스트 모집',url:board.url+'/1',provider:'daum',body:'강남 체육관 010-1234-5678'},board);
 assert.equal(event.area,'용인');assert.equal(event.startTime,'19:00');assert.equal(event.bodyText,'');assert.equal(event.contact,null);assert.equal(event.accessMode,'public');
});
test('날짜 없는 글은 오늘로 추정하지 않음',()=>assert.equal(parseTitlePost({title:'게스트 모집',provider:'daum'},board),null));
test('관리자는 별도 허용 목록만 사용',()=>{
 assert.equal(isAdmin({email:'user@test.com'},{SELF_SIGNUP_ENABLED:'true'}),false);
 assert.equal(isAdmin({email:'owner@test.com'},{ADMIN_EMAILS:'owner@test.com'}),true);
 assert.equal(isAdmin(null,{ADMIN_EMAILS:'owner@test.com'}),false);
});
test('비관리자는 분석 DB에 접근하지 못함',async()=>{
 let called=false;let code;
 const analytics=createAnalytics({request:async()=>{called=true;}});
 await analytics.handle({method:'GET',headers:{}},{writeHead:c=>{code=c;},end:()=>{}},'/api/admin/analytics',null,()=>[]);
 assert.equal(code,403);assert.equal(called,false);
});

function fixture() {
 let time=100000;const calls=[];
 const analytics=createAnalytics({env:{SUPABASE_URL:'https://example.supabase.co',SUPABASE_SERVICE_ROLE_KEY:'test',ADMIN_EMAILS:'admin@test.com'},now:()=>time,request:async(url,options)=>{calls.push({url,...options,body:options.body&&JSON.parse(options.body)});return new Response(null,{status:204});}});
 async function invoke(path,input, cookie='',origin='https://app.test',user=null) {
  const req=Readable.from([JSON.stringify(input)]);req.method='POST';req.headers={origin,host:'app.test','content-type':'application/json',cookie};
  const result={headers:{}};const res={setHeader:(key,value)=>{result.headers[key]=value;},writeHead:code=>{result.status=code;},end:body=>{result.body=JSON.parse(body);}};
  await analytics.handle(req,res,path,user,async()=>[{id:'public-game',title:'경기 제목',area:'용인',type:'pickup',accessMode:'public'},{id:'private-game',accessMode:'authenticated'}]);return result;
 }
 return {calls,invoke,advance:seconds=>{time+=seconds*1000;}};
}
test('명시적인 동의 전과 동의 철회 후에는 수집하지 않음',async()=>{
 const f=fixture();const payload={id:randomUUID(),kind:'click',eventId:'public-game'};
 assert.equal((await f.invoke('/api/analytics/event',payload)).status,401);assert.equal(f.calls.length,0);
 const accepted=await f.invoke('/api/analytics/consent',{accepted:true});const cookie=accepted.headers['Set-Cookie'].split(';')[0];
 assert.equal(accepted.status,200);
 assert.equal((await f.invoke('/api/analytics/event',payload,cookie)).status,200);
 assert.equal(f.calls.at(-1).body.member,false);assert.equal(f.calls.at(-1).body.title,'경기 제목');
 const count=f.calls.length;
 await f.invoke('/api/analytics/event',payload,cookie);assert.equal(f.calls.length,count);
 await f.invoke('/api/analytics/consent',{accepted:false},cookie);
 assert.equal((await f.invoke('/api/analytics/event',{...payload,id:randomUUID()},cookie)).status,401);
 assert.equal(f.calls.length,count);
});
test('외부 사이트 요청, 비공개 글 클릭, 과도한 사용 시간을 방지',async()=>{
 const f=fixture();assert.equal((await f.invoke('/api/analytics/consent',{accepted:true},'','https://other.test')).status,403);
 const accepted=await f.invoke('/api/analytics/consent',{accepted:true});const cookie=accepted.headers['Set-Cookie'].split(';')[0];
 assert.equal((await f.invoke('/api/analytics/event',{id:randomUUID(),kind:'click',eventId:'private-game'},cookie)).status,400);
 f.advance(10);await f.invoke('/api/analytics/event',{id:randomUUID(),kind:'active',seconds:10000},cookie);
 assert.equal(f.calls.at(-1).body.seconds,10);
 assert.equal('email' in f.calls.at(-1).body,false);assert.equal('ip' in f.calls.at(-1).body,false);
 f.advance(60);await f.invoke('/api/analytics/event',{id:randomUUID(),kind:'active',seconds:10000},cookie);
 assert.equal(f.calls.at(-1).body.seconds,30);
});
