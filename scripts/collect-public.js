import { collectPublicBoards } from '../lib/public-cafe-collector.js';
import { isSupabaseConfigured, upsertEventsToSupabase, deletePastEvents } from '../lib/supabase-events.js';

const result = await collectPublicBoards();
console.log(JSON.stringify(result.reports, null, 2));
if (isSupabaseConfigured()) {
  await upsertEventsToSupabase(result.events);
  console.log(`Saved ${result.events.length} public title events; pruned ${await deletePastEvents()} past events.`);
}
if (result.reports.some(report => !report.ok)) process.exitCode = 1;
