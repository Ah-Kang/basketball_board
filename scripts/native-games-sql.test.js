import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

// Optional isolated PostgreSQL test runtime; never connects to the production database.
test('native games SQL lifecycle, ownership and duplicate protection', {skip:!process.env.PGLITE_MODULE}, async()=>{
  const {PGlite}=await import(process.env.PGLITE_MODULE);const db=new PGlite();
  try {
    await db.exec("create role anon; create role authenticated; create role service_role; create schema auth; create table auth.users(id uuid primary key);");
    await db.exec(await readFile(new URL('../supabase/native-games.sql',import.meta.url),'utf8'));
    const host='11111111-1111-4111-8111-111111111111',guest='22222222-2222-4222-8222-222222222222',other='33333333-3333-4333-8333-333333333333';
    for(const id of [host,guest,other])await db.query('insert into auth.users values ($1)',[id]);
    const game=(await db.query("insert into native_games(owner_id,title,type,province,city,venue,date,start_time,end_time,fee,description) values($1,'test','pickup','경기','용인','test',current_date+2,'19:00','21:00',10000,'intro') returning *",[host])).rows[0];
    const action=async(actor,kind,payload={})=>(await db.query('select change_native_game($1,$2,$3,$4) result',[actor,game.id,kind,JSON.stringify(payload)])).rows[0].result;
    await assert.rejects(()=>action(host,'apply',{display_name:'host'}),/self_apply/);
    await assert.rejects(()=>action(guest,'close'),/not_owner/);
    const application=await action(guest,'apply',{display_name:'guest',message:'hello'});
    assert.equal(application.status,'pending');
    const duplicate=await action(guest,'apply',{display_name:'duplicate'});assert.equal(duplicate.id,application.id);
    const edit={title:'updated',type:'pickup',province:'경기',city:'용인',venue:'test',date:new Date(game.date).toISOString().slice(0,10),start_time:'19:00',end_time:'21:00',fee:10000,description:'updated intro',phone:'',kakao_url:''};
    await action(host,'edit',edit);
    assert.equal((await db.query('select title from native_games where id=$1',[game.id])).rows[0].title,'updated');
    await assert.rejects(()=>action(host,'edit',{...edit,fee:20000}),/schedule_locked/);
    await assert.rejects(()=>action(other,'accept',{application_id:application.id}),/not_owner/);
    assert.equal((await action(host,'accept',{application_id:application.id})).status,'accepted');
    await action(guest,'withdraw');assert.equal((await action(guest,'apply',{display_name:'guest'})).status,'pending');
    await action(host,'close');await assert.rejects(()=>action(other,'apply',{display_name:'other'}),/not_open/);
    await action(host,'open');await action(host,'reject',{application_id:application.id});
    await assert.rejects(()=>action(guest,'apply',{display_name:'guest'}),/invalid_transition/);
    const second=await action(other,'apply',{display_name:'other'});
    await action(host,'cancel');
    assert.equal((await db.query('select status from game_applications where id=$1',[second.id])).rows[0].status,'cancelled');
    await assert.rejects(()=>action(host,'open'),/invalid_transition/);
    await db.exec('set role anon');
    await assert.rejects(()=>db.query('select * from native_games'),/permission denied/);
    await assert.rejects(()=>action(guest,'apply',{display_name:'x'}),/permission denied/);
  } finally {await db.close();}
});
