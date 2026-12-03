import test from 'node:test';
import assert from 'node:assert/strict';
import {validatePreferences,matchesPreferences,personalizedEvents} from '../public/preferences.js';
import {validateProfile,createMemberStore} from '../lib/members.js';
import {groupCourts} from '../public/ui-events.js';
import {readFile} from 'node:fs/promises';

const preferences={regions:[{province:'서울',city:'송파'}],types:['pickup'],days:[5],times:['evening'],completed:true};
const base={id:'one',title:'송파 픽업',date:'2027-01-01',startTime:'18:00',endTime:'20:00',type:'pickup',province:'서울',city:'송파구',status:'open',venue:'송파 체육관'};
const now=new Date('2026-12-03T12:00:00+09:00');
test('preferences validate, deduplicate and exclude identity or unknown fields',()=>{
  assert.deepEqual(validatePreferences({...preferences,regions:[...preferences.regions,...preferences.regions],user_id:'other'}),preferences);
  for(const input of [{...preferences,days:['5']},{...preferences,days:[7]},{...preferences,times:['night']},{...preferences,types:['other']},{...preferences,regions:[{province:'invalid',city:'송파'}]},{...preferences,completed:'yes'},null])assert.throws(()=>validatePreferences(input));
  assert.throws(()=>validatePreferences({...preferences,regions:Array(21).fill(preferences.regions[0])}));
});
test('matching combines region, type, Korean calendar weekday and start period',()=>{
  assert.equal(matchesPreferences(base,preferences),true);
  for(const changes of [{province:'부산'},{city:'강남'},{date:'2027-01-02'},{type:'practice'},{startTime:'11:00'},{startTime:''},{startTime:'00:00',endTime:'00:00'}])assert.equal(matchesPreferences({...base,...changes},preferences),false);
});
test('time boundaries and overnight hours are deterministic',()=>{
  for(const [time,period] of [['06:00','morning'],['11:59','morning'],['12:00','afternoon'],['17:59','afternoon'],['18:00','evening'],['02:00','evening']])assert.equal(matchesPreferences({...base,startTime:time},{times:[period]}),true);
});
test('empty selections are unrestricted, unknown constrained locations do not match',()=>{
  assert.equal(matchesPreferences(base,{regions:[],types:[],days:[],times:[]}),true);
  assert.equal(matchesPreferences({...base,province:undefined,city:undefined},preferences),false);
});
test('recommendations exclude closed, past, mismatched and unknown-time events',()=>{
  const events=[base,{...base,id:'closed',status:'closed'},{...base,id:'old',date:'2026-01-01'},{...base,id:'wrong',city:'강남'},{...base,id:'unknown',startTime:''}];
  assert.deepEqual(personalizedEvents(events,{preferences},now).map(event=>event.id),['one']);
  assert.deepEqual(groupCourts(personalizedEvents(events,{preferences},now),now).map(court=>court.venue),['송파 체육관']);
});
test('beginner-friendly labels rank first without inventing unlisted skill or position',()=>{
  const events=[base,{...base,id:'friendly',title:'초급 환영 픽업'},{...base,id:'excluded',title:'초보 불가 픽업'}];
  assert.equal(personalizedEvents(events,{preferences,skill:'beginner',position:'guard'},now)[0].id,'friendly');
  assert.equal(personalizedEvents(events,{preferences,skill:'advanced'},now)[0].id,'one');
});
test('profile edits without preferences leave existing preferences untouched',()=>{
  const input={nickname:'플레이어',region:'서울',position:'guard',skill:'beginner',bio:''};
  assert.equal(Object.hasOwn(validateProfile(input),'preferences'),false);
  assert.deepEqual(validateProfile({...input,preferences}).preferences,preferences);
});
test('preference saves use the authenticated owner and preserve the complete payload',async()=>{
  const calls=[],user={id:'11111111-1111-4111-8111-111111111111'};
  const store=createMemberStore({env:{SUPABASE_URL:'https://test.invalid'},request:async(url,options)=>{calls.push({url,...options});return new Response(JSON.stringify([{user_id:user.id}]));}});
  await store.saveProfile(user,{nickname:'민수',region:'서울 송파',position:'guard',skill:'intermediate',bio:'',preferences,user_id:'other'});
  assert.ok(calls.at(-1).url.includes(`user_id=eq.${user.id}`));
  assert.deepEqual(JSON.parse(calls.at(-1).body).preferences,preferences);
  assert.equal(JSON.parse(calls.at(-1).body).user_id,undefined);
});
test('SQL migration is repeatable, preserves profiles and private access', {skip:!process.env.PGLITE_MODULE}, async()=>{
  const {PGlite}=await import(process.env.PGLITE_MODULE);const db=new PGlite();
  try {
    await db.exec('create role anon; create role authenticated; create schema auth; create table auth.users(id uuid primary key);');
    await db.exec(await readFile(new URL('../supabase/members.sql',import.meta.url),'utf8'));
    await db.exec("alter table profiles drop column preferences; insert into auth.users values ('11111111-1111-4111-8111-111111111111'); insert into profiles(user_id,nickname) values ('11111111-1111-4111-8111-111111111111','existing');");
    const sql=await readFile(new URL('../supabase/profile-preferences.sql',import.meta.url),'utf8');
    await db.exec(sql);await db.exec(sql);
    assert.deepEqual((await db.query('select nickname,preferences from profiles')).rows,[{nickname:'existing',preferences:{}}]);
    await db.query('update profiles set preferences=$1',[JSON.stringify(preferences)]);
    assert.deepEqual((await db.query('select preferences from profiles')).rows[0].preferences,preferences);
    await assert.rejects(()=>db.query('update profiles set preferences=$1',['[]']));
    const access=(await db.query("select has_table_privilege('anon','profiles','select') as guest, has_table_privilege('authenticated','profiles','select') as member")).rows[0];
    assert.deepEqual(access,{guest:false,member:false});
  } finally {await db.close();}
});
