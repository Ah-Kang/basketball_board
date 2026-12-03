const status = document.querySelector('#status');
const summary = document.querySelector('#collector-summary');
const checked = document.querySelector('#collector-checked');
const boards = document.querySelector('#collector-boards');
const refresh = document.querySelector('#refresh');
const labels = { healthy: '정상', failed: '수집 실패', stale: '갱신 지연', pending: '수집 기록 없음' };
const dateFormat = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
let loading = false;

function node(tag, value, className) {
  const element = document.createElement(tag);
  element.textContent = value;
  if (className) element.className = className;
  return element;
}
function time(value) { return value && Number.isFinite(Date.parse(value)) ? dateFormat.format(new Date(value)) : '기록 없음'; }
function rows(id, data) {
  const target = document.getElementById(id);
  target.replaceChildren();
  for (const values of data) { const row = document.createElement('tr'); for (const value of values) row.append(node('td', String(value))); target.append(row); }
}
function banner(state, text) {
  summary.dataset.state = state;
  summary.textContent = text;
  document.title = state === 'healthy' ? '바스켓 관리자' : '수집 확인 필요 · 바스켓 관리자';
}
function renderCollector(data) {
  if (!Array.isArray(data.boards) || !data.boards.length) throw new Error('수집 상태를 확인할 수 없습니다.');
  const problems = data.boards.filter(board => board.state !== 'healthy');
  const failed = problems.some(board => board.state === 'failed');
  banner(problems.length ? (failed ? 'failed' : 'stale') : 'healthy', problems.length ? `${problems.length}개 게시판 확인 필요 · ${problems.map(board => `${board.name}: ${labels[board.state] || '상태 미확인'}`).join(' / ')}` : '전체 게시판 정상 수집 중');
  checked.textContent = `마지막 확인 ${time(data.checkedAt)} · 자동 확인 30초 간격`;
  boards.replaceChildren();
  for (const board of data.boards) {
    const item = node('article', '', 'collector-board');
    item.dataset.state = board.state;
    const head = node('div', '', 'board-heading');
    head.append(node('h3', board.name), node('span', labels[board.state] || '상태 미확인', `badge ${board.state}`));
    item.append(head);
    const details = document.createElement('dl');
    for (const [label, value] of [['마지막 시도', time(board.attempted_at)], ['마지막 성공', time(board.succeeded_at)], ['읽은 제목 / 저장 일정', board.titles == null || board.events == null ? '이번 수집 결과 없음' : `${board.titles}개 / ${board.events}개`]]) {
      const row = document.createElement('div'); row.append(node('dt', label), node('dd', value)); details.append(row);
    }
    item.append(details);
    if (board.error) item.append(node('p', board.error, 'board-notice error'));
    else if (board.state === 'stale') item.append(node('p', `${Math.round(data.staleAfterMs / 60000)}분 이상 정상 갱신이 없습니다.`, 'board-notice'));
    else if (board.state === 'pending') item.append(node('p', '아직 수집 실행 기록이 없습니다.', 'board-notice'));
    else if (board.events === 0) item.append(node('p', '수집은 성공했지만 저장할 유효 일정이 없습니다.', 'board-notice'));
    boards.append(item);
  }
}
function clearAnalytics() { for (const id of ['metrics', 'top', 'daily']) document.getElementById(id).replaceChildren(); }
function renderAnalytics(data) {
  clearAnalytics();
  for (const [label, value] of [['방문 세션', data.sessions], ['원문 클릭', data.clicks], ['활성 시간(분)', Math.round(data.activeSeconds / 60)], ['로그인 이용자 클릭', data.memberClicks]]) {
    const item = node('div', label); item.append(node('strong', value)); document.querySelector('#metrics').append(item);
  }
  rows('top', data.top.map(row => [row.title, row.clicks]));
  rows('daily', data.daily.map(row => [row.day, row.clicks, Math.round(row.seconds / 60)]));
  status.textContent = data.sessions ? '갱신 완료' : '아직 집계된 데이터가 없습니다.';
}
async function get(path) {
  const response = await fetch(path, { cache: 'no-store', signal: AbortSignal.timeout(10000) });
  const data = await response.json();
  if (!response.ok) throw Object.assign(new Error(data.error || '조회 실패'), { status: response.status });
  return data;
}
async function load() {
  if (loading) return;
  loading = true;
  refresh.disabled = true;
  try {
    const [collector, analytics] = await Promise.allSettled([get('/api/collector'), get('/api/admin/analytics')]);
    if ([collector, analytics].some(result => result.status === 'rejected' && [401, 403].includes(result.reason.status))) {
      boards.replaceChildren(); clearAnalytics();
      banner('unavailable', '관리자 로그인이 필요합니다.');
      checked.textContent = '앱에서 관리자 계정으로 로그인해 주세요.';
      status.textContent = '관리자만 조회할 수 있습니다.';
      return;
    }
    try {
      if (collector.status === 'rejected') throw collector.reason;
      renderCollector(collector.value);
    } catch {
      boards.replaceChildren();
      banner('unavailable', '수집 상태 조회 실패 · 정상 동작 여부를 확인할 수 없습니다.');
      checked.textContent = '30초 후 다시 확인합니다.';
    }
    if (analytics.status === 'fulfilled') renderAnalytics(analytics.value);
    else { clearAnalytics(); status.textContent = '이용 분석을 불러오지 못했습니다.'; }
  } finally { loading = false; refresh.disabled = false; }
}
refresh.addEventListener('click', load);
document.addEventListener('visibilitychange', () => { if (!document.hidden) load(); });
setInterval(() => { if (!document.hidden) load(); }, 30000);
load();
