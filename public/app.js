import {loadMember,clearMember,attachActivityActions,setupMemberActions} from './members.js';
import {setupGames} from './games.js';
import {compareEvents} from './event-order.js';
import {koreaToday, monthCells, weekCells, recommendEvents, groupCourts, eventSourceLabel} from './ui-events.js';
import {personalizedEvents} from './preferences.js';

const typeLabels = {
  pickup: "픽업",
  practice: "연습게임",
  rental: "대관"
};

const provinceCityMap = {
  서울: ["강남", "강동", "강북", "강서", "관악", "광진", "구로", "금천", "노원", "도봉", "동대문", "동작", "마포", "서대문", "서초", "성동", "성북", "송파", "양천", "영등포", "용산", "은평", "종로", "중구", "중랑"],
  경기: ["가평", "고양", "과천", "광명", "광주", "구리", "군포", "김포", "남양주", "동두천", "부천", "성남", "수원", "시흥", "안산", "안성", "안양", "양주", "양평", "여주", "연천", "오산", "용인", "의왕", "의정부", "이천", "파주", "평택", "포천", "하남", "화성", "분당", "일산", "판교"],
  인천: ["강화", "계양", "남동", "동구", "미추홀", "부평", "서구", "연수", "중구"],
  부산: ["강서", "금정", "기장", "남구", "동구", "동래", "부산진", "북구", "사상", "사하", "서구", "수영", "연제", "영도", "중구", "해운대"],
  대구: ["남구", "달서", "달성", "동구", "북구", "서구", "수성", "중구", "군위"],
  대전: ["대덕", "동구", "서구", "유성", "중구"],
  광주: ["광산", "남구", "동구", "북구", "서구"],
  울산: ["남구", "동구", "북구", "울주", "중구"],
  세종: ["세종"],
  강원: ["강릉", "고성", "동해", "삼척", "속초", "양구", "양양", "영월", "원주", "인제", "정선", "철원", "춘천", "태백", "평창", "홍천", "화천", "횡성"],
  충북: ["괴산", "단양", "보은", "영동", "옥천", "음성", "제천", "증평", "진천", "청주", "충주"],
  충남: ["계룡", "공주", "금산", "논산", "당진", "보령", "부여", "서산", "서천", "아산", "예산", "천안", "청양", "태안", "홍성"],
  전북: ["고창", "군산", "김제", "남원", "무주", "부안", "순창", "완주", "익산", "임실", "장수", "전주", "정읍", "진안"],
  전남: ["강진", "고흥", "곡성", "광양", "구례", "나주", "담양", "목포", "무안", "보성", "순천", "신안", "여수", "영광", "영암", "완도", "장성", "장흥", "진도", "함평", "해남", "화순"],
  경북: ["경산", "경주", "고령", "구미", "김천", "문경", "봉화", "상주", "성주", "안동", "영덕", "영양", "영주", "영천", "예천", "울릉", "울진", "의성", "청도", "청송", "칠곡", "포항"],
  경남: ["거제", "거창", "고성", "김해", "남해", "밀양", "사천", "산청", "양산", "의령", "진주", "창녕", "창원", "통영", "하동", "함안", "함양", "합천"],
  제주: ["서귀포", "제주"]
};

const provinceOrder = Object.keys(provinceCityMap);

const formatter = new Intl.DateTimeFormat("ko-KR", {
  year: "numeric",
  month: "long"
});

const dateLabelFormatter = new Intl.DateTimeFormat("ko-KR", {
  year: "numeric",
  month: "long",
  day: "numeric",
  weekday: "long"
});

const state = {
  events: [],
  month: new Date(`${koreaToday().slice(0,7)}-01T12:00:00`),
  selectedDate: koreaToday(),
  calendarExpanded: true,
  discovery: 'today',
  tab: "home",
  filters: {
    province: "all",
    city: "all",
    type: "all",
    openOnly: true
  }
};

const els = {
  monthLabel: document.getElementById("monthLabel"),
  calendar: document.getElementById("calendar"),
  weekCalendar: document.getElementById("weekCalendar"),
  eventList: document.getElementById("eventList"),
  selectedDate: document.getElementById("selectedDate"),
  provinceFilter: document.getElementById("provinceFilter"),
  cityFilter: document.getElementById("cityFilter"),
  openOnly: document.getElementById("openOnly"),
  prevMonth: document.getElementById("prevMonth"),
  nextMonth: document.getElementById("nextMonth"),
  syncStatus: document.getElementById("syncStatus"),
  calendarToggle: document.getElementById("calendarToggle"),
  calendarPanel: document.querySelector(".calendar-panel"),
  selectedTitle: document.getElementById("selectedTitle"),
  resultCount: document.getElementById("resultCount"),
  mobileTabs: document.querySelectorAll(".mobile-tabs [data-mobile-tab]"),
  typeFilter: document.getElementById("typeFilter"),
  eventDialog: document.getElementById("eventDialog"),
  dialogContent: document.getElementById("dialogContent"),
  dialogClose: document.getElementById("dialogClose")
};

const icons = () => window.lucide?.createIcons();
let memberProfile=null;
const personalTab=document.createElement('button');personalTab.type='button';personalTab.dataset.discovery='personal';personalTab.textContent='맞춤';personalTab.hidden=true;personalTab.setAttribute('aria-pressed','false');document.querySelector('.discovery-tabs').prepend(personalTab);
const bookmarks = new Set();
try {
  const saved = JSON.parse(localStorage.getItem('basket-saved-events') || '[]');
  if (Array.isArray(saved)) saved.filter(id=>typeof id==='string').slice(0,500).forEach(id=>bookmarks.add(id));
} catch { /* Bookmarks remain available in memory when storage is blocked. */ }

document.body.dataset.mobileTab = "home";
let sessionReady = false;
const loginScreen = document.getElementById("loginScreen");
const guestButton = document.createElement("button");
guestButton.type = "button"; guestButton.textContent = "로그인 없이 둘러보기";
loginScreen.append(guestButton);
guestButton.addEventListener("click", initializeSession);
let signedIn = false;
const loginMessage = document.getElementById("loginMessage");
const loginForm = document.getElementById("loginForm");
const logoutButton = document.getElementById("logoutButton");
const signupToggle = document.getElementById("signupToggle");
let signupMode = false;
let signupEnabled = false;
let authConfigured = false;
const signupUnavailable=()=>!signupEnabled ? '현재 회원가입을 받지 않고 있습니다.' : !authConfigured ? '회원가입 설정을 준비 중입니다.' : '';
function setSignupMode(value) {
  signupMode = value;
  document.getElementById("loginTitle").textContent = value ? "바스켓 회원가입" : "바스켓에 로그인";
  document.getElementById("loginDescription").textContent = value ? "이메일과 비밀번호만 입력하면 바로 시작할 수 있어요." : "이메일 계정으로 로그인해 주세요.";
  document.getElementById("loginSubmit").textContent = value ? "가입하고 바로 시작하기" : "로그인";
  signupToggle.textContent = value ? "이미 계정이 있나요? 로그인" : "회원가입";
  document.getElementById('loginSubmit').disabled=value&&Boolean(signupUnavailable());
  loginForm.elements.password.autocomplete = value ? "new-password" : "current-password";
  loginForm.elements.password.minLength = value ? 8 : 1;
  loginForm.elements.password.maxLength = 128;
  loginForm.elements.password.placeholder = value ? "8자 이상" : "";
  loginForm.elements.password.value = "";
  loginMessage.textContent = value ? signupUnavailable() : '';
}
signupToggle.addEventListener("click", () => setSignupMode(!signupMode));

function requireLogin(message = "") {
  setSignupMode(false);
  document.querySelectorAll('dialog[open]').forEach(dialog=>dialog.close());
  clearMember();
  sessionReady = false;
  state.events = [];
  els.eventList.replaceChildren();
  els.calendar.replaceChildren();
  els.weekCalendar.replaceChildren();
  els.dialogContent.replaceChildren();
  closeEventDialog();
  document.getElementById("app").hidden = true;
  loginScreen.hidden = false;
  loginMessage.textContent = message;
  window.scrollTo({top:0,behavior:'instant'});
}

function requireSignup() {
  requireLogin();
  setSignupMode(true);
}

async function initializeSession({onboard=false}={}) {
  const response = await fetch("/api/session");
  if (!response.ok) throw new Error("로그인 상태를 확인할 수 없습니다.");
  const session = await response.json();
  signupEnabled = Boolean(session.signupEnabled);
  authConfigured = Boolean(session.configured);
  if (session.required && !session.user) {
    requireLogin(session.configured ? "" : "로그인 설정을 준비 중입니다.");
    return;
  }
  sessionReady = true;
  loginScreen.hidden = true;
  document.getElementById("app").hidden = false;
  signedIn = Boolean(session.user);
  logoutButton.hidden = !signedIn;
  document.getElementById('memberAccountNotice').textContent='';
  const memberReady=loadMember(session.user,{onboard});
  nativeUI.setUser(session.user);
  await loadEvents();
  await memberReady;
}

loginForm.addEventListener("submit", async event => {
  event.preventDefault();
  if(signupMode&&signupUnavailable()){loginMessage.textContent=signupUnavailable();return;}
  const submit = document.getElementById("loginSubmit");
  submit.disabled = true;
  signupToggle.disabled = true;
  loginMessage.textContent = signupMode ? "가입하고 있어요." : "로그인하고 있어요.";
  try {
    const response = await fetch(signupMode ? "/api/signup" : "/api/login", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: loginForm.elements.email.value, password: loginForm.elements.password.value })
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "로그인하지 못했습니다.");
    const onboard=signupMode;
    loginForm.reset();
    setSignupMode(false);
    await initializeSession({onboard});
  } catch (error) { loginMessage.textContent = error.message; }
  finally { submit.disabled = signupMode&&Boolean(signupUnavailable()); signupToggle.disabled = false; }
});
logoutButton.addEventListener("click", async () => {
  if (!signedIn) { requireLogin(); return; }
  try {
    const response = await fetch("/api/logout", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
    if (!response.ok) throw new Error();
    clearMember(); await initializeSession();
  } catch { document.getElementById('memberAccountNotice').textContent = "로그아웃하지 못했습니다. 다시 시도해 주세요."; }
});

async function loadEvents() {
  const response = await fetch("/api/events");
  if (response.status === 401) { requireLogin("다시 로그인해 주세요."); return; }
  if (!response.ok) throw new Error("events.json을 불러오지 못했습니다.");
  state.events = await response.json();
  state.events.push(...await nativeUI.list());
  fillRegionOptions(true);
  els.syncStatus.textContent = `화면 갱신 ${new Date().toLocaleTimeString("ko-KR", { timeZone:'Asia/Seoul', hour: "2-digit", minute: "2-digit" })}`;
  document.getElementById("todayLabel").textContent = dateLabelFormatter.format(new Date(`${koreaToday()}T12:00:00`));
  render();
}

function fillRegionOptions(reset = false) {
  if (reset) {
    els.provinceFilter.replaceChildren(new Option("지역 전체", "all"));
    els.cityFilter.replaceChildren(new Option("시·구 전체", "all"));
  }

  const provinces = provinceOrder;

  for (const province of provinces) {
    if ([...els.provinceFilter.options].some((option) => option.value === province)) continue;
    const option = document.createElement("option");
    option.value = province;
    option.textContent = province;
    els.provinceFilter.append(option);
  }

  if (![...els.provinceFilter.options].some((option) => option.value === state.filters.province)) {
    state.filters.province = "all";
    state.filters.city = "all";
  }
  els.provinceFilter.value = state.filters.province;
  fillCityOptions();
}

function fillCityOptions() {
  const selectedProvince = state.filters.province;
  const currentCity = state.filters.city;
  els.cityFilter.replaceChildren(new Option("시·구 전체", "all"));

  const cities = [...new Set([...(provinceCityMap[selectedProvince] || []), ...state.events
    .map(getEventRegion)
    .filter((region) => selectedProvince === "all" || region.province === selectedProvince)
    .map((region) => region.city)
    .filter(Boolean), ...(currentCity !== 'all' ? [currentCity] : [])])]
    .sort((a, b) => a.localeCompare(b, "ko-KR"));

  for (const city of cities) {
    const option = document.createElement("option");
    option.value = city;
    option.textContent = city;
    els.cityFilter.append(option);
  }

  if (![...els.cityFilter.options].some((option) => option.value === currentCity)) {
    state.filters.city = "all";
  }
  els.cityFilter.value = state.filters.city;
}

function filteredEvents() {
  return state.events.filter((event) => {
    const region = getEventRegion(event);
    if (state.filters.province !== "all" && region.province !== state.filters.province) return false;
    if (state.filters.city !== "all" && region.city !== state.filters.city) return false;
    if (state.filters.type !== "all" && event.type !== state.filters.type) return false;
    if (state.filters.openOnly && event.status !== "open") return false;
    return true;
  });
}

function getEventRegion(event) {
  if (event.sourceKind === 'native') return {province:event.province,city:event.city};
  const haystack = [event.area, event.venue, event.title, event.summary, event.bodyText].filter(Boolean).join(" ");
  const area = normalizePlaceToken(event.area);

  for (const [province, cities] of Object.entries(provinceCityMap)) {
    if (area && cities.includes(area)) return { province, city: area };
  }

  for (const province of provinceOrder) {
    const provinceMatch = haystack.includes(province);
    const city = provinceCityMap[province].find((name) => haystack.includes(name));
    if (city) return { province, city };
    if (provinceMatch) return { province, city: "" };
  }

  return { province: "", city: area || event.area || "" };
}

function normalizePlaceToken(value) {
  return String(value || "")
    .replace(/특별시|광역시|특별자치시|특별자치도|자치도|도|시|군|구/g, "")
    .trim();
}

function isoDate(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function render() {
  const events = filteredEvents();
  const grouped = groupByDate(events);

  els.monthLabel.textContent = formatter.format(state.month);
  els.calendar.replaceChildren();
  els.weekCalendar.replaceChildren();
  const cells = monthCells(state.month);
  els.calendarPanel.style.setProperty('--month-height',`${cells.length / 7 * 48 - 3}px`);
  updateCalendarMode();
  els.provinceFilter.dataset.active = String(state.filters.province !== "all");
  els.cityFilter.dataset.active = String(state.filters.city !== "all");
  els.typeFilter.value = state.filters.type;
  els.openOnly.checked = state.filters.openOnly;

  for (const [container, dates] of [[els.calendar,cells],[els.weekCalendar,weekCells(state.selectedDate)]]) for (const date of dates) {
    const key = isoDate(date);
    const dayEvents = grouped.get(key) || [];
    const button = document.createElement("button");
    button.type = "button";
    button.className = "day";
    button.classList.toggle("is-muted", date.getMonth() !== state.month.getMonth());
    button.classList.toggle("is-selected", key === state.selectedDate);
    button.classList.toggle("is-today", key === koreaToday());
    button.setAttribute("aria-pressed", String(key === state.selectedDate));
    if (key === koreaToday()) button.setAttribute("aria-current", "date");
    const kinds = Object.keys(typeLabels).filter(type=>dayEvents.some(event=>event.type===type));
    button.setAttribute("aria-label", `${dateLabelFormatter.format(date)}, 일정 ${dayEvents.length}개 ${kinds.map(type=>typeLabels[type]).join(', ')}`);

    const head = document.createElement("div");
    head.className = "day-number";
    head.textContent = date.getDate();
    button.append(head);

    const count = document.createElement("span");
    count.className = "day-dots";
    count.setAttribute('aria-hidden','true');
    count.innerHTML = kinds.map(type=>`<b class="event-dot ${type}"></b>`).join('');
    button.append(count);
    button.addEventListener("click", () => {
      state.selectedDate = key;
      if (date.getMonth() !== state.month.getMonth()) {
        state.month = new Date(date.getFullYear(), date.getMonth(), 1);
      }
      render();
      const activeCalendar = state.calendarExpanded ? els.calendar : els.weekCalendar;
      [...activeCalendar.children].find((day) => day.getAttribute("aria-pressed") === "true")?.focus({ preventScroll: true });
    });
    container.append(button);
  }

  renderSelectedDay(events);
  renderHome(events);
  const saved = state.events.filter(event=>bookmarks.has(event.id)).sort(compareEvents);
  document.getElementById('savedCount').textContent = `${saved.length}개`;
  document.getElementById('profileSavedCount').textContent = saved.length;
  renderEventCards(document.getElementById('savedList'),saved,'저장한 경기가 없어요. 경기의 북마크를 눌러 관심 경기를 모아보세요.');
  icons();
}

function updateCalendarMode() {
  const compact = !state.calendarExpanded;
  els.calendarPanel.classList.toggle('is-compact',compact);
  els.calendarToggle.setAttribute('aria-expanded',String(!compact));
  els.calendarToggle.setAttribute('aria-label','월간 달력 펼치기');
  for (const [id,hidden] of [['monthDates',compact],['weekDates',!compact]]) {
    const node = document.getElementById(id);
    node.inert = hidden;
    node.setAttribute('aria-hidden',String(hidden));
  }
  els.prevMonth.setAttribute('aria-label',compact?'이전 주':'이전 달');
  els.nextMonth.setAttribute('aria-label',compact?'다음 주':'다음 달');
}

let scrollQueued = false;
window.addEventListener('scroll',()=>{
  if (state.tab !== 'events' || scrollQueued) return;
  scrollQueued = true;
  requestAnimationFrame(()=>{
    scrollQueued = false;
    if (state.tab !== 'events') return;
    const expanded = window.scrollY < 8 ? true : window.scrollY > 90 ? false : state.calendarExpanded;
    if (expanded !== state.calendarExpanded) { state.calendarExpanded = expanded; updateCalendarMode(); }
  });
},{passive:true});

function groupByDate(events) {
  const grouped = new Map();
  for (const event of events) {
    const list = grouped.get(event.date) || [];
    list.push(event);
    grouped.set(event.date, list);
  }
  return grouped;
}

function renderSelectedDay(events) {
  const targetDate = new Date(`${state.selectedDate}T00:00:00`);
  const targetKey = isoDate(targetDate);
  const dayEvents = events
    .filter((event) => event.date === targetKey)
    .sort(compareEvents);

  els.selectedTitle.textContent = targetKey === koreaToday() ? "오늘 갈 수 있는 게임" : "선택한 날의 경기";
  els.selectedDate.textContent = dateLabelFormatter.format(targetDate);
  els.resultCount.textContent = `${dayEvents.length}개`;
  renderEventCards(els.eventList, dayEvents, "조건에 맞는 경기가 없어요. 날짜나 지역 필터를 바꿔보세요.");
}

function renderEventCards(container, events, emptyMessage) {
  container.replaceChildren();

  if (!events.length) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    empty.textContent = emptyMessage;
    container.append(empty);
    return;
  }

  for (const event of events) {
    const isNative = event.sourceKind === 'native';
    const card = document.createElement(isNative ? "button" : "a");
    if (isNative) card.type = 'button';
    let source;
    if (!isNative) {
      try { source = new URL(event.sourceUrl); } catch { continue; }
      if (source.protocol !== "https:" || !["cafe.naver.com", "m.cafe.naver.com", "m.cafe.daum.net", "cafe.daum.net"].includes(source.hostname)) continue;
      card.href = source.href; card.target = "_blank"; card.rel = "noopener noreferrer";
    }
    card.className = "event-card";
    const kind = Object.hasOwn(typeLabels,event.type) ? event.type : 'pickup';
    card.setAttribute("aria-label", `${event.title} ${isNative ? '상세 및 신청' : '원문보기'}`);
    card.innerHTML = `
      <div class="card-topline"><span class="type-badge ${kind}"><b class="event-dot ${kind}" aria-hidden="true"></b>${escapeHtml(typeLabels[event.type] || event.type)}</span><span class="event-start">${escapeHtml(event.startTime && event.startTime !== '00:00' ? event.startTime : '시간 확인')}<small class="event-day">${event.date === koreaToday() ? '오늘' : escapeHtml(event.date?.slice(5).replace('-','.'))}</small></span></div>
      <h3>${escapeHtml(event.title)}</h3>
      <p class="event-time">${escapeHtml(event.date)} · ${event.startTime === "00:00" && event.endTime === "00:00" ? "시간 확인 필요" : `${escapeHtml(event.startTime)}–${escapeHtml(event.endTime)}`}</p>
      <p class="event-place">${escapeHtml([event.area, event.venue].filter(Boolean).join(" · "))}</p>
      <div class="card-footer"><span class="card-origin">${isNative ? formatFee(event.fee) : `원문에서 확인<span class="card-source">${escapeHtml(eventSourceLabel(event))}</span>`}</span><span class="badge ${event.status !== 'open' ? 'closed' : ''}">${event.status === 'open' ? '모집 중' : event.status === 'cancelled' ? '경기 취소' : '마감'}</span></div>
    `;
    card.addEventListener("click", () => {
      window.dispatchEvent(new CustomEvent("game-click", {detail:{eventId:event.id}}));
      if (isNative) void nativeUI.open(event.id);
    });
    const shell = document.createElement('article');
    shell.className = 'event-shell';
    const save = document.createElement('button');
    save.type = 'button'; save.className = 'bookmark-button'; save.dataset.bookmark = event.id;
    save.setAttribute('aria-label',`${event.title} 관심 저장`);
    save.setAttribute('aria-pressed',String(bookmarks.has(event.id)));
    save.innerHTML = '<i data-lucide="bookmark" aria-hidden="true"></i>';
    save.addEventListener('click',()=>{
      if (bookmarks.has(event.id)) bookmarks.delete(event.id);
      else { if (bookmarks.size >= 500) bookmarks.delete(bookmarks.values().next().value); bookmarks.add(event.id); }
      try { localStorage.setItem('basket-saved-events',JSON.stringify([...bookmarks])); } catch { /* Keep the in-memory bookmark. */ }
      render();
      document.querySelectorAll('[data-bookmark]').forEach(button=>button.setAttribute('aria-pressed',String(bookmarks.has(button.dataset.bookmark))));
      [...container.querySelectorAll('[data-bookmark]')].find(button=>button.dataset.bookmark===event.id)?.focus({preventScroll:true});
    });
    shell.append(card,save); container.append(shell);
  }
}

function regionalEvents() {
  return state.events.filter(event=>{
    const region = getEventRegion(event);
    return (state.filters.province === 'all' || region.province === state.filters.province)
      && (state.filters.city === 'all' || region.city === state.filters.city);
  });
}

function currentCourts() {
  const events=regionalEvents().map(event=>({...event,...getEventRegion(event)}));
  const courts=groupCourts(memberProfile?.preferences?.completed?personalizedEvents(events,homeProfile()):events);
  return courts;
}

function homeProfile() {
  if(state.filters.province==='all'||!memberProfile)return memberProfile;
  // A manually selected region takes precedence over saved regions.
  return {...memberProfile,preferences:{...memberProfile.preferences,regions:[]}};
}

function homeRecommendations() {
  if(state.discovery==='personal')return personalizedEvents(regionalEvents().map(event=>({...event,...getEventRegion(event)})),homeProfile());
  return recommendEvents(regionalEvents(),state.discovery).sort(compareEvents);
}

function renderHome() {
  const region = [state.filters.province === 'all' ? '전국' : state.filters.province,state.filters.city === 'all' ? '전체' : state.filters.city].join(' ');
  document.querySelector('#homeRegion span').textContent = region;
  const titles = {personal:`${memberProfile?.nickname||'플레이어'}님을 위한 경기`,today:'오늘의 추천 경기',weekend:'주말에 함께 뛰어요',beginner:'가볍게 시작하는 농구'};
  const preferenceRegions=memberProfile?.preferences?.regions?.map(r=>`${r.province} ${r.city}`).join(' · ');
  const reasons = {personal:state.filters.province==='all'?preferenceRegions||'지역 전체':'선택한 지역',today:'오늘 저녁 · 시작 전 경기',weekend:'이번 토요일과 일요일',beginner:'초급 참여 가능으로 안내된 경기'};
  document.getElementById('recommendTitle').textContent = titles[state.discovery];
  document.getElementById('recommendReason').textContent = state.discovery==='personal'?reasons.personal:`${region} · ${reasons[state.discovery]}`;
  document.querySelectorAll('[data-discovery]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.discovery===state.discovery)));
  const recommended = homeRecommendations().slice(0,3);
  renderEventCards(document.getElementById('recommendations'),recommended,'조건에 맞는 추천 경기가 없어요. 다른 지역이나 날짜의 일정을 확인해보세요.');
  renderCourts(document.getElementById('courtList'),currentCourts().slice(0,2));
}

function renderCourts(container,courts) {
  container.replaceChildren();
  if (!courts.length) { const empty=document.createElement('p'); empty.className='empty-state'; empty.textContent='예정된 경기의 장소가 확인되면 여기에 모아드릴게요.'; container.append(empty); return; }
  for (const court of courts) {
    const button = document.createElement('button'); button.type='button'; button.className='court-tile';
    const image = /야외|공원/.test(court.venue) ? 'outdoor' : 'indoor';
    button.innerHTML=`<div class="court-photo"><img src="/assets/court-${image}.jpg" alt="농구 코트 예시 사진" loading="lazy" width="400" height="280"><span>예시 이미지</span></div><h3>${escapeHtml(court.venue)}</h3><p>${escapeHtml(court.area || '지역 확인 필요')} · 예정 경기 ${court.events.length}개</p>`;
    button.addEventListener('click',()=>{
      openDiscovery(court.venue);
      const content=document.getElementById('discoveryContent');
      const description=document.createElement('p');description.className='section-description';description.textContent=[court.area,'경기 글에 안내된 장소입니다. 주소와 시설은 원문에서 확인해주세요.'].filter(Boolean).join(' · ');content.append(description);
      const list=document.createElement('div');list.className='event-list';content.append(list);
      renderEventCards(list,court.events.sort(compareEvents),'예정된 경기가 없습니다.');icons();
    });
    container.append(button);
  }
}

function openDiscovery(title) {
  document.getElementById('discoveryTitle').textContent=title;
  document.getElementById('discoveryContent').replaceChildren();
  document.getElementById('discoveryContent').className='';
  const dialog=document.getElementById('discoveryDialog');
  if (!dialog.open) dialog.showModal();
}

document.getElementById('allCourts').addEventListener('click',()=>{
  openDiscovery('경기가 열리는 코트');
  const container=document.getElementById('discoveryContent');container.className='court-list';
  renderCourts(container,currentCourts());icons();
});
document.getElementById('searchButton').addEventListener('click',()=>{
  openDiscovery('경기와 농구장 검색');
  const container=document.getElementById('discoveryContent');container.className='';
  const input=document.createElement('input');input.type='search';input.className='search-input';input.placeholder='경기, 지역, 농구장 검색';input.setAttribute('aria-label','경기, 지역, 농구장 검색');
  const results=document.createElement('div');results.className='event-list';results.setAttribute('aria-live','polite');container.append(input,results);
  input.addEventListener('input',()=>{
    const query=input.value.trim().toLocaleLowerCase();
    const events=query?state.events.filter(event=>event.date>=koreaToday()&&[event.title,event.venue,event.area].join(' ').toLocaleLowerCase().includes(query)).sort(compareEvents):[];
    renderEventCards(results,events,query?'검색 결과가 없어요.':'경기 이름이나 지역을 입력해주세요.');icons();
  });
  input.focus();
});
document.querySelectorAll('[data-discovery]').forEach(button=>button.addEventListener('click',()=>{state.discovery=button.dataset.discovery;renderHome();icons();}));

function openEventDialog(event) {
  const bodyText = event.bodyText || event.summary || "수집된 본문 내용이 없습니다.";
  els.dialogContent.innerHTML = `
    <header class="dialog-header">
      <span class="badge ${event.status === "closed" ? "closed" : ""}">${event.status === "open" ? "모집중" : "마감"}</span>
      <h2>${escapeHtml(event.title)}</h2>
      <p>수집한 일정 상세</p>
    </header>
    <dl class="dialog-meta">
      <div><dt>종류</dt><dd>${escapeHtml(typeLabels[event.type] || event.type)}</dd></div>
      <div><dt>날짜</dt><dd>${escapeHtml(event.date)}</dd></div>
      <div><dt>시간</dt><dd>${escapeHtml(event.startTime)}-${escapeHtml(event.endTime)}</dd></div>
      <div><dt>지역</dt><dd>${escapeHtml(event.area)}</dd></div>
      <div><dt>장소</dt><dd>${escapeHtml(event.venue)}</dd></div>
      <div><dt>레벨</dt><dd>${escapeHtml(event.level)}</dd></div>
      <div><dt>참가비</dt><dd>${formatFee(event.fee)}</dd></div>
      <div><dt>남은 자리</dt><dd>${Number(event.spots || 0)}</dd></div>
    </dl>
    ${contactSectionHtml(event.contact)}
    <section class="dialog-section">
      <h3>원문</h3>
      <pre class="article-body">${escapeHtml(bodyText)}</pre>
    </section>
    <div class="dialog-actions">
      <a class="source-link" href="${escapeAttribute(event.sourceUrl)}" target="_blank" rel="noreferrer">원문보기</a>
    </div>
  `;
  attachActivityActions(els.dialogContent,event);
  if (typeof els.eventDialog.showModal === "function") {
    els.eventDialog.showModal();
  } else {
    els.eventDialog.setAttribute("open", "");
  }
}

function contactSectionHtml(contact) {
  if (!contact) return "";
  const phones = Array.isArray(contact.phones) ? contact.phones : [];
  const openChatUrls = Array.isArray(contact.openChatUrls) ? contact.openChatUrls : [];
  const kakaoIds = Array.isArray(contact.kakaoIds) ? contact.kakaoIds : [];
  const snippets = Array.isArray(contact.snippets) ? contact.snippets : [];
  if (!phones.length && !openChatUrls.length && !kakaoIds.length && !snippets.length) return "";

  const items = [
    ...phones.map((phone) => `<a href="tel:${escapeAttribute(phone.replaceAll("-", ""))}">${escapeHtml(phone)}</a>`),
    ...openChatUrls.map((url) => `<a href="${escapeAttribute(url)}" target="_blank" rel="noreferrer">오픈채팅</a>`),
    ...kakaoIds.map((id) => `<span>카톡 ${escapeHtml(id)}</span>`)
  ].join("");
  const snippetHtml = snippets.map((snippet) => `<p>${escapeHtml(snippet)}</p>`).join("");

  return `
    <section class="dialog-section contact-section">
      <h3>신청 연락처</h3>
      ${items ? `<div class="contact-items">${items}</div>` : ""}
      ${snippetHtml ? `<div class="contact-snippets">${snippetHtml}</div>` : ""}
    </section>
  `;
}

function formatFee(fee) {
  if (fee === null || fee === undefined || fee === "") return "비용 미정";
  return `${fee.toLocaleString("ko-KR")}원`;
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function escapeAttribute(value) {
  return escapeHtml(value).replaceAll("`", "&#96;");
}

function moveDate(direction) {
  const date = new Date(`${state.selectedDate}T00:00:00`);
  if (state.calendarExpanded) {
    const nextMonth = new Date(date.getFullYear(), date.getMonth() + direction, 1);
    const lastDay = new Date(nextMonth.getFullYear(), nextMonth.getMonth() + 1, 0).getDate();
    date.setDate(1);
    date.setFullYear(nextMonth.getFullYear(), nextMonth.getMonth(), Math.min(Number(state.selectedDate.slice(-2)), lastDay));
  } else date.setDate(date.getDate() + direction * 7);
  state.selectedDate = isoDate(date);
  state.month = new Date(date.getFullYear(), date.getMonth(), 1);
  render();
}
els.prevMonth.addEventListener("click", () => moveDate(-1));
els.nextMonth.addEventListener("click", () => moveDate(1));
els.calendarToggle.addEventListener("click", () => {
  state.calendarExpanded = true;
  updateCalendarMode();
  window.scrollTo({top:0,behavior:'instant'});
});
document.getElementById("goToday").addEventListener("click", () => {
  const today = new Date(`${koreaToday()}T12:00:00`);
  state.selectedDate = koreaToday();
  state.month = new Date(today.getFullYear(), today.getMonth(), 1);
  state.calendarExpanded = true;
  render();
  window.scrollTo({top:0,behavior:'instant'});
});
document.getElementById("browseSchedule").addEventListener("click", () => {
  const first=homeRecommendations()[0];
  state.selectedDate=first?.date || koreaToday();state.month=new Date(`${state.selectedDate.slice(0,7)}-01T12:00:00`);
  state.filters.type='all';setMobileTab('events');
});
document.getElementById("resetFilters").addEventListener("click", () => {
  state.filters = {province: "all", city: "all", type: "all", openOnly: true};
  els.openOnly.checked = true;
  fillRegionOptions(true);
  render();
  openFilters();
});

els.provinceFilter.addEventListener("change", (event) => {
  state.filters.province = event.target.value;
  state.filters.city = "all";
  fillCityOptions();
  render();
});

els.cityFilter.addEventListener("change", (event) => {
  state.filters.city = event.target.value;
  render();
});

els.typeFilter.addEventListener("change", () => {
  state.filters.type = els.typeFilter.value;
  render();
});

const filterDialog=document.getElementById('filterDialog');
const filterForm=document.getElementById('filterForm');
function filterCities(value=state.filters.city) {
  const province=filterForm.elements.province.value;
  const cities=[...new Set([...(provinceCityMap[province]||[]),...state.events.map(getEventRegion).filter(region=>province==='all'||region.province===province).map(region=>region.city).filter(Boolean)])].sort((a,b)=>a.localeCompare(b,'ko'));
  filterForm.elements.city.replaceChildren(new Option('전체','all'),...cities.map(city=>new Option(city,city)));
  filterForm.elements.city.value=cities.includes(value)?value:'all';
}
function openFilters() {
  filterForm.elements.province.replaceChildren(new Option('전체','all'),...provinceOrder.map(province=>new Option(province,province)));
  filterForm.elements.province.value=state.filters.province;filterCities();
  filterForm.elements.type.value=state.filters.type;els.openOnly.checked=state.filters.openOnly;
  if(!filterDialog.open)filterDialog.showModal();
}
document.getElementById('homeRegion').addEventListener('click',openFilters);
document.getElementById('filterButton').addEventListener('click',openFilters);
filterForm.elements.province.addEventListener('change',()=>filterCities('all'));
filterForm.addEventListener('submit',event=>{
  event.preventDefault();state.filters={province:filterForm.elements.province.value,city:filterForm.elements.city.value,type:filterForm.elements.type.value,openOnly:els.openOnly.checked};
  fillRegionOptions(true);render();filterDialog.close();
});
document.querySelectorAll('[data-close-dialog]').forEach(button=>button.addEventListener('click',()=>button.closest('dialog').close()));
for(const dialog of [filterDialog,document.getElementById('discoveryDialog')])dialog.addEventListener('click',event=>{if(event.target===dialog)dialog.close();});

for (const tab of els.mobileTabs) {
  tab.addEventListener("click", () => {
    setMobileTab(tab.dataset.mobileTab);
  });
}

els.dialogClose.addEventListener("click", () => {
  closeEventDialog();
});

els.eventDialog.addEventListener("click", (event) => {
  if (event.target === els.eventDialog) closeEventDialog();
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && els.eventDialog.open) closeEventDialog();
});

function closeEventDialog() {
  if (typeof els.eventDialog.close === "function") {
    els.eventDialog.close();
  } else {
    els.eventDialog.removeAttribute("open");
  }
}

function setMobileTab(tabName = "home") {
  state.tab = tabName;
  document.body.dataset.mobileTab = tabName;
  for (const [selector,tab] of [['.home-view','home'],['.schedule-view','events'],['.saved-view','saved'],['.member-panel','profile']]) document.querySelector(selector).hidden=tabName!==tab;
  state.calendarExpanded = true;
  for (const tab of els.mobileTabs) {
    tab.classList.toggle("is-active", tab.dataset.mobileTab === tabName);
    tab.setAttribute("aria-pressed", String(tab.dataset.mobileTab === tabName));
  }
  render();
  window.scrollTo({ top: 0, behavior:'instant' });
}

const nativeUI = setupGames({regions:provinceCityMap,onLogin:requireLogin,onChanged:loadEvents});
setupMemberActions({login:requireLogin,signup:requireSignup,saved:()=>setMobileTab('saved'),home:()=>setMobileTab('home'),regions:provinceCityMap,profileChanged:profile=>{
  const wasPersonalized=Boolean(memberProfile?.preferences?.completed);
  memberProfile=profile;
  personalTab.hidden=!profile?.preferences?.completed;
  if(profile?.preferences?.completed&&!wasPersonalized)state.discovery='personal';
  if(!profile?.preferences?.completed&&state.discovery==='personal')state.discovery='today';
  renderHome();icons();
}});
document.querySelector('.member-panel').hidden=true;
icons();
initializeSession().catch(() => {
  requireLogin("서버에 연결할 수 없습니다. 잠시 후 새로고침해 주세요.");
});

setInterval(() => {
  if (!sessionReady) return;
  loadEvents().catch(() => {
    els.syncStatus.textContent = "자동 새로고침 실패";
  });
}, 60_000);
