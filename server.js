import { createReadStream, createWriteStream, existsSync, mkdirSync, readFileSync, statSync } from "node:fs";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { extname, join, normalize, resolve } from "node:path";
import { fetchEventsFromSupabase, isSupabaseConfigured } from "./lib/supabase-events.js";
import { createAuth } from "./lib/auth.js";
import { createMemberStore } from "./lib/members.js";
import { createAnalytics } from "./lib/analytics.js";
import { createGameStore, handleGames } from "./lib/native-games.js";
const analytics = createAnalytics();
const games = createGameStore();

const root = resolve(process.cwd());
const auth = createAuth();
const members = createMemberStore();
const publicDir = join(root, "public");
const dataDir = resolve(process.env.APP_DATA_DIR || join(root, "data"));
mkdirSync(dataDir, { recursive: true });
const port = Number(process.env.PORT || 4173);
const host = process.env.HOST || "127.0.0.1";
const collectorUserId = sanitizeUserId(process.env.PRIMARY_COLLECTOR_USER_ID || "default");
const autoScrapeIntervalMs = Number(process.env.AUTO_SCRAPE_INTERVAL_MS || 5 * 60 * 1000);
const autoScrapeTimeoutMs = Number(process.env.AUTO_SCRAPE_TIMEOUT_MS || Math.max(60_000, autoScrapeIntervalMs - 15_000));
const autoScrapeEnabled = process.env.AUTO_SCRAPE_ENABLED !== "false";
const collectorState = {
  running: false,
  lastStartedAt: null,
  lastFinishedAt: null,
  lastExitCode: null,
  lastError: null,
  nextRunAt: null
};

const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml; charset=utf-8",
  ".jpg": "image/jpeg",
  ".png": "image/png"
};

function resolveRequestPath(parsed) {
  const pathname = decodeURIComponent(parsed.pathname);
  const requested = pathname === "/" ? "/index.html" : pathname;
  return join(publicDir, normalize(requested));
}

function isInside(base, target) {
  const relative = target.slice(base.length);
  return target.startsWith(base) && !relative.includes("..");
}

const server = createServer(async (req, res) => {
  const parsed = new URL(req.url || "/", `http://localhost:${port}`);

  if (parsed.pathname.startsWith("/api/")) {
    res.setHeader("cache-control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
  }
  if (req.method === "GET" && parsed.pathname === "/api/session") {
    sendJson(res, { required: false, configured: auth.configured, signupEnabled: auth.signupEnabled, user: await auth.user(req) });
    return;
  }
  if (req.method === "POST" && ["/api/login", "/api/signup", "/api/logout"].includes(parsed.pathname)) {
    const origin = req.headers.origin;
    let sameOrigin = false;
    try { sameOrigin = Boolean(origin && new URL(origin).host === req.headers.host); } catch {}
    if (!sameOrigin || !req.headers["content-type"]?.startsWith("application/json")) {
      sendJson(res, { error: "잘못된 요청입니다." }, 403); return;
    }
    if (parsed.pathname === "/api/logout") {
      res.setHeader("Set-Cookie", await auth.logout(req));
      sendJson(res, { ok: true }); return;
    }
    let body = "";
    try {
      for await (const chunk of req) {
        body += chunk;
        if (Buffer.byteLength(body) > 8192) { sendJson(res, { error: "요청이 너무 큽니다." }, 413); return; }
      }
      const credentials = JSON.parse(body);
      const result = await (parsed.pathname === "/api/signup" ? auth.signup : auth.login)(credentials.email, credentials.password);
      if (result.cookie) res.setHeader("Set-Cookie", result.cookie);
      sendJson(res, result.error ? { error: result.error } : { user: result.user }, result.status);
    } catch { sendJson(res, { error: "잘못된 요청입니다." }, 400); }
    return;
  }
  if (parsed.pathname.startsWith("/api/analytics") || parsed.pathname === "/api/admin/analytics") {
    await analytics.handle(req, res, parsed.pathname, await auth.user(req), async () => [...await readEvents(), ...await games.list()]); return;
  }
  if (parsed.pathname === "/api/games" || parsed.pathname.startsWith("/api/games/") || parsed.pathname === "/api/me/games") {
    await handleGames(req, res, parsed.pathname, await auth.user(req), games); return;
  }
  if (parsed.pathname.startsWith("/api/") && parsed.pathname !== "/api/events" && !await auth.user(req)) {
    sendJson(res, { error: "로그인이 필요합니다." }, 401); return;
  }

  if (req.method === "GET" && parsed.pathname === "/health") {
    sendJson(res, { ok: true });
    return;
  }

  if (["/api/me/profile", "/api/me/activities"].includes(parsed.pathname)) {
    const member = await auth.user(req);
    if (!member?.id) { sendJson(res, {error:"프로필을 사용하려면 로그인해 주세요."}, 401); return; }
    try {
      if (req.method === "GET") {
        sendJson(res, parsed.pathname.endsWith("profile") ? await members.profile(member) : await members.activities(member)); return;
      }
      if (req.method !== "POST") { sendJson(res,{error:"지원하지 않는 요청입니다."},405); return; }
      let originOk = false;
      try { originOk = new URL(req.headers.origin).host === req.headers.host; } catch {}
      if (!originOk || !req.headers["content-type"]?.startsWith("application/json")) { sendJson(res,{error:"잘못된 요청입니다."},403); return; }
      let raw="";
      for await (const chunk of req) {
        raw+=chunk;
        if (Buffer.byteLength(raw)>8192) {sendJson(res,{error:"요청이 너무 큽니다."},413);return;}
      }
      const input=JSON.parse(raw);
      if (parsed.pathname.endsWith("profile")) sendJson(res,await members.saveProfile(member,input));
      else {
        const event=(await readEvents()).find(item=>item.id===input.eventId);
        sendJson(res,await members.saveActivity(member,input.eventId,input.status,event));
      }
    } catch (error) {sendJson(res,{error:error instanceof SyntaxError ? "입력 내용을 확인해 주세요." : error.message},400);}
    return;
  }

  if (req.method === "GET" && parsed.pathname === "/api/events") {
    const events = await readEvents();
    sendJson(res, events.filter(event => event.accessMode === "public").map(({bodyText, contact, summary, ...event}) => event));
    return;
  }

  if (req.method === "GET" && parsed.pathname === "/api/collector") {
    sendJson(res, {
      enabled: autoScrapeEnabled,
      intervalMs: autoScrapeIntervalMs,
      timeoutMs: autoScrapeTimeoutMs,
      userId: collectorUserId,
      ...collectorState
    });
    return;
  }

  const filePath = resolveRequestPath(parsed);
  const base = publicDir;

  if (!isInside(base, filePath) || !existsSync(filePath) || !statSync(filePath).isFile()) {
    res.writeHead(404, { "content-type": "application/json; charset=utf-8" });
    res.end(JSON.stringify({ error: "Not found" }));
    return;
  }

  const type = mimeTypes[extname(filePath)] || "application/octet-stream";
  res.writeHead(200, {
    "content-type": type,
    "cache-control": "no-store"
  });
  createReadStream(filePath).pipe(res);
});

function sendJson(res, payload, status = 200) {
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store"
  });
  res.end(JSON.stringify(payload));
}

async function readEvents() {
  if (isSupabaseConfigured()) {
    try {
      return await fetchEventsFromSupabase();
    } catch (error) {
      collectorState.lastError = error.message;
      console.log(error.message);
    }
  }
  const fallbackPath = join(dataDir, "events.json");
  if (!existsSync(fallbackPath)) return [];
  return JSON.parse(readFileSync(fallbackPath, "utf8"));
}

function sanitizeUserId(value) {
  return String(value)
    .trim()
    .replace(/[^\w.-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48) || "default";
}

server.listen(port, host, () => {
  console.log(`Basketball cafe board running at http://${host}:${port}`);
  startAutoScrape();
});

function startAutoScrape() {
  if (!autoScrapeEnabled) {
    console.log("자동 수집이 꺼져 있습니다.");
    return;
  }
  console.log(`${Math.round(autoScrapeIntervalMs / 60_000)}분마다 자동 수집합니다. 수집 계정: ${collectorUserId}`);
  runAutoScrape();
  scheduleNextAutoScrape();
}

function scheduleNextAutoScrape() {
  collectorState.nextRunAt = new Date(Date.now() + autoScrapeIntervalMs).toISOString();
  setTimeout(async () => {
    await runAutoScrape();
    scheduleNextAutoScrape();
  }, autoScrapeIntervalMs);
}

function runAutoScrape() {
  if (collectorState.running) return Promise.resolve();
  collectorState.running = true;
  collectorState.lastStartedAt = new Date().toISOString();
  collectorState.lastError = null;
  console.log(`[${new Date().toLocaleString("ko-KR")}] 자동 카페 수집 시작: ${collectorUserId}`);

  return new Promise((resolveRun) => {
    const logStream = createWriteStream(join(dataDir, "collector.log"), { flags: "a" });
    logStream.write(`\n[${collectorState.lastStartedAt}] 자동 카페 수집 시작: ${collectorUserId}\n`);
    const child = spawn("node", ["scripts/naver-cafe-scraper.js", "--user", collectorUserId, "--headless", "--non-interactive"], {
      cwd: root,
      env: {
        ...process.env,
        SCRAPER_HEADLESS: "true",
        SCRAPER_NONINTERACTIVE: "true"
      },
      stdio: ["ignore", "pipe", "pipe"]
    });
    child.stdout.pipe(logStream, { end: false });
    child.stderr.pipe(logStream, { end: false });
    const timeout = setTimeout(() => {
      collectorState.lastError = `수집 시간이 ${Math.round(autoScrapeTimeoutMs / 1000)}초를 넘어 종료했습니다.`;
      logStream.write(`[${new Date().toISOString()}] ${collectorState.lastError}\n`);
      child.kill("SIGTERM");
    }, autoScrapeTimeoutMs);
    child.on("exit", (code) => {
      clearTimeout(timeout);
      collectorState.running = false;
      collectorState.lastFinishedAt = new Date().toISOString();
      collectorState.lastExitCode = code;
      if (code !== 0 && !collectorState.lastError) collectorState.lastError = `수집기가 ${code} 코드로 종료됐습니다. data/collector.log를 확인하세요.`;
      logStream.write(`[${collectorState.lastFinishedAt}] 자동 카페 수집 종료: ${code === 0 ? "성공" : `실패 ${code}`}\n`);
      logStream.end();
      console.log(`자동 카페 수집 종료: ${code === 0 ? "성공" : `실패 ${code}`}`);
      resolveRun();
    });
    child.on("error", (error) => {
      clearTimeout(timeout);
      collectorState.running = false;
      collectorState.lastFinishedAt = new Date().toISOString();
      collectorState.lastExitCode = -1;
      collectorState.lastError = error.message;
      logStream.write(`[${collectorState.lastFinishedAt}] 자동 카페 수집 시작 실패: ${error.message}\n`);
      logStream.end();
      console.log(`자동 카페 수집 시작 실패: ${error.message}`);
      resolveRun();
    });
  });
}
