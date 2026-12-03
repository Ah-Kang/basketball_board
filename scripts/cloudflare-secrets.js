import { spawnSync } from 'node:child_process';

const names = ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'ADMIN_EMAILS'];
const secrets = Object.fromEntries(names.map(name => {
  if (!process.env[name]) throw new Error(`Missing ${name}`);
  return [name, process.env[name]];
}));
// Send only required values over stdin; never log them or create a secret file.
const result = spawnSync(process.execPath, ['node_modules/wrangler/bin/wrangler.js', 'secret', 'bulk'], {
  input: JSON.stringify(secrets), stdio: ['pipe', 'inherit', 'inherit'], env: process.env
});
process.exitCode = result.status ?? 1;
