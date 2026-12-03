import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {validateGame,publicGame,createGameStore,handleGames} from '../lib/native-games.js';

const owner={id:'11111111-1111-4111-8111-111111111111'};
const applicant={id:'22222222-2222-4222-8222-222222222222'};
const gameId='33333333-3333-4333-8333-333333333333';
const now=new Date('2026-12-03T00:00:00Z');
const input={title:'용인 픽업',type:'pickup',province:'경기',city:'용인',venue:'용인 체육관',date:'2026-12-05',start_time:'19:00',end_time:'21:00',fee:'10000',description:'즐겁게 운동해요.',phone:'010-1234-5678',kakao_url:'https://open.kakao.com/o/test123',contact_consent:true};
const row={...input,id:gameId,owner_id:owner.id,status:'open'};
const env={SUPABASE_URL:'https://example.supabase.co',SUPABASE_SERVICE_ROLE_KEY:'test-only'};

test('native game validation strips identity and requires contact consent',()=>{
  const parsed=validateGame({...input,owner_id:applicant.id,status:'closed'},now);
  assert.equal(parsed.phone,'01012345678');assert.equal(parsed.fee,10000);
  assert.equal(parsed.owner_id,undefined);assert.equal(parsed.status,undefined);
  assert.throws(()=>validateGame({...input,contact_consent:false},now));
  assert.throws(()=>validateGame({...input,phone:'',kakao_url:''},now));
});
test('rejects invalid dates, past start, reversed time, fee, unsafe links',()=>{
  for(const patch of [{date:'2026-02-30'},{date:'2026-12-02'},{date:'2026-12-03',start_time:'08:00',end_time:'10:00'},{start_time:'22:00'},{fee:-1},{fee:'abc'},{fee:1.5},{kakao_url:'javascript:alert(1)'},{kakao_url:'https://open.kakao.com.evil.test/o/test'},{kakao_url:'https://user@open.kakao.com/o/test'}])assert.throws(()=>validateGame({...input,...patch},now));
});
test('public game representation omits phone, chat, owner and applicants',()=>{
  const game=publicGame({...row,applicants:[applicant]});
  for(const field of ['phone','kakao_url','owner_id','applicants'])assert.equal(game[field],undefined);
  assert.equal(game.sourceKind,'native');assert.equal(game.province,'경기');
});
test('creation and RPC actions bind authenticated identity, never payload identity',async()=>{
  const calls=[];
  const store=createGameStore({env,now:()=>now,request:async(url,opts)=>{calls.push({url,body:JSON.parse(opts.body)});return new Response(JSON.stringify(url.includes('/rpc/')?{}:[row]));}});
  await assert.rejects(()=>store.create(null,input));assert.equal(calls.length,0);
  await store.create(owner,{...input,owner_id:applicant.id});assert.equal(calls[0].body.owner_id,owner.id);
  await store.change(applicant,gameId,'apply',{display_name:'게스트',message:'가드입니다',p_actor:owner.id});
  assert.equal(calls[1].body.p_actor,applicant.id);assert.equal(calls[1].body.p_payload.p_actor,undefined);
});
test('guest detail does not fetch applicants or expose contacts',async()=>{
  const calls=[];const store=createGameStore({env,request:async url=>{calls.push(url);return new Response(JSON.stringify([row]));}});
  const detail=await store.detail(gameId,null);assert.equal(calls.length,1);assert.equal(detail.phone,undefined);assert.equal(detail.isOwner,false);
});
test('applicant detail is scoped to self; only owner gets applicant list',async()=>{
  const calls=[];const store=createGameStore({env,request:async url=>{calls.push(url);return new Response(JSON.stringify(url.includes('native_games?')?[row]:[]));}});
  const detail=await store.detail(gameId,applicant);assert.equal(detail.phone,input.phone);
  assert.match(calls.at(-1),new RegExp(`user_id=eq.${applicant.id}`));
  await store.detail(gameId,owner);assert.match(calls.at(-1),/game_applications\?game_id=/);assert.doesNotMatch(calls.at(-1),/user_id=eq/);
});
test('game routes reject unauthenticated writes and cross-origin posts before store',async()=>{
  let called=false;
  async function invoke(user,origin) {
    const req=Readable.from(['{}']);req.method='POST';req.headers={host:'app.test',origin,'content-type':'application/json'};
    let code;await handleGames(req,{writeHead:value=>{code=value;},end:()=>{}},'/api/games',user,{create:()=>{called=true;}});return code;
  }
  assert.equal(await invoke(null,'https://app.test'),401);
  assert.equal(await invoke(owner,'https://evil.test'),403);assert.equal(called,false);
});
test('database errors are sanitized, known state conflicts are preserved',async()=>{
  const store=createGameStore({env,request:async()=>new Response(JSON.stringify({message:'not_owner'}),{status:400})});
  await assert.rejects(()=>store.change(applicant,gameId,'close'),error=>error.status===403);
  const broken=createGameStore({env,request:async()=>new Response(JSON.stringify({message:'secret connection details'}),{status:500})});
  await assert.rejects(()=>broken.list(),error=>error.status===503&&!error.message.includes('secret'));
});
