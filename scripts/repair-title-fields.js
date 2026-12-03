import { writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { inferTime, inferVenue } from '../lib/cafe-fields.js';
import { koreaToday } from '../lib/event-cleanup.js';

// Dry run by default. Load the server-only environment with Node's --env-file.
const base = process.env.SUPABASE_URL?.replace(/\/$/, '');
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!base || !key) throw new Error('Supabase server configuration required');
const headers = {apikey:key, authorization:`Bearer ${key}`, 'content-type':'application/json', prefer:'return=representation'};
async function db(query, patch) {
  const response = await fetch(`${base}/rest/v1/events?${query}`, {
    method:patch ? 'PATCH' : 'GET', headers, body:patch ? JSON.stringify(patch) : undefined, signal:AbortSignal.timeout(15000)
  });
  if (!response.ok) throw new Error(`Supabase HTTP ${response.status}`);
  return response.json();
}
const candidates = [];
for (let offset = 0; ; offset += 500) {
  const query = new URLSearchParams({access_mode:'eq.public',date:`gte.${koreaToday()}`,select:'id,title,start_time,end_time,area,venue,source_url',order:'id',limit:'500',offset:String(offset)});
  const rows = await db(query);
  for (const row of rows) {
    let host; try { host = new URL(row.source_url).hostname; } catch { continue; }
    if (!['m.cafe.daum.net','cafe.naver.com'].includes(host)) continue;
    const time = inferTime(row.title) || {startTime:'00:00',endTime:'00:00'};
    const after = {start_time:time.startTime,end_time:time.endTime,venue:inferVenue(row.title,row.area)};
    if (Object.entries(after).some(([key,value]) => row[key] !== value)) candidates.push({before:row,after});
  }
  if (rows.length < 500) break;
}
console.log(JSON.stringify({changes:candidates.length,examples:candidates.slice(0,5)},null,2));
if (process.argv.includes('--apply') && candidates.length) {
  const backup = join(tmpdir(),`basket-title-fields-${Date.now()}.json`);
  writeFileSync(backup,JSON.stringify(candidates,null,2),{mode:0o600,flag:'wx'});
  let updated = 0;
  for (const {before,after} of candidates) {
    // Do not overwrite a title/field changed by a concurrent collector or review.
    const query = new URLSearchParams({access_mode:'eq.public',select:'id'});
    for (const key of ['id','title','start_time','end_time','venue']) query.set(key,`eq.${before[key]}`);
    updated += (await db(query,after)).length;
  }
  console.log(JSON.stringify({updated,concurrentlyChanged:candidates.length-updated,backup}));
}
