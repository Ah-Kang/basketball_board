import {setupOnboarding} from './onboarding.js';

const labels={interested:'관심',applied:'신청 기록',attended:'참여 기록',cancelled:'취소'};
let generation=0;
let memberUser=null;
let profileData={},onboarding;
let actions={login:()=>{},signup:()=>{},saved:()=>{},profileChanged:()=>{}};
const icon=name=>`<i data-lucide="${name}" aria-hidden="true"></i>`;
const menu=(action,name,label,count='')=>`<button class="profile-menu-row" type="button" data-member-action="${action}">${icon(name)}<span>${label}</span>${count}${icon('chevron-right')}</button>`;
const panel=document.createElement('section');
panel.className='member-panel';
panel.setAttribute('aria-label','내 프로필');
panel.innerHTML=`<div class="profile-heading"><div class="profile-avatar">${icon('user-round')}</div><div><h2 id="profileName">반가워요, 플레이어</h2><p id="profileSubtitle" class="muted">오늘도 함께 뛰어요</p></div><button id="editProfile" class="icon-button" type="button" aria-label="프로필 수정" title="프로필 수정" hidden>${icon('sliders-horizontal')}</button></div>
<div id="memberAuth" class="profile-auth"><button id="memberLogin" class="member-primary" type="button">로그인</button><button id="memberSignup" class="profile-signup" type="button">회원가입</button></div>
<section class="profile-section" aria-labelledby="myBasketballTitle"><h3 id="myBasketballTitle">내 농구</h3>
${menu('applications','calendar-days','신청한 경기','<small data-game-count="applications">0</small>')}
${menu('hosted','plus','등록한 경기','<small data-game-count="hosted">0</small>')}
${menu('saved','bookmark','관심 경기','<small id="profileSavedCount">0</small>')}
${menu('activities','calendar-days','카페 활동 기록')}
</section>
<section class="profile-section" aria-labelledby="profileSettingsTitle"><h3 id="profileSettingsTitle">설정</h3>
${menu('preferences','sliders-horizontal','맞춤 추천 설정')}
<div class="profile-menu-row profile-unavailable"><span>관심 조건 알림</span><small>준비중</small></div>
<div class="profile-theme"><div class="profile-setting-label">${icon('moon')}<span id="themeLabel">화면 모드</span></div><div class="theme-options" role="group" aria-labelledby="themeLabel"><label><input type="radio" name="themePreference" value="system">기기 설정</label><label><input type="radio" name="themePreference" value="light">기본</label><label><input type="radio" name="themePreference" value="dark">다크</label></div></div>
${menu('privacy','user-round','개인정보 및 이용 안내')}
<div id="profileAnalyticsSettings"></div>
<button id="logoutButton" class="profile-menu-row profile-logout" type="button" hidden><span>로그아웃</span>${icon('chevron-right')}</button>
<p id="memberAccountNotice" class="member-help" role="status"></p>
</section>`;
document.querySelector('#app main').append(panel);
function sheet(title,content) {
  const dialog=document.createElement('dialog');dialog.className='event-dialog member-dialog';
  dialog.setAttribute('aria-label',title);
  dialog.innerHTML=`<div class="dialog-shell"><header class="section-heading"><h2>${title}</h2><button type="button" class="icon-button" aria-label="닫기">${icon('x')}</button></header>${content}</div>`;
  dialog.querySelector('header button').onclick=()=>dialog.close();
  dialog.addEventListener('click',event=>{if(event.target===dialog)dialog.close();});
  document.body.append(dialog);return dialog;
}
const profileDialog=sheet('프로필 수정',`<p class="member-help">프로필과 활동 기록은 현재 본인에게만 보여요.</p>
<p id="memberNotice" role="status"></p>
<button id="retryProfile" class="native-secondary" type="button" hidden>다시 불러오기</button>
<form id="memberForm"><label>닉네임<input name="nickname" maxlength="24" required placeholder="코트에서 불릴 이름"></label>
<label>활동 지역<input name="region" maxlength="60" placeholder="예: 서울 강서구"></label>
<div class="member-columns"><label>포지션<select name="position"><option value="">선택 안 함</option><option value="guard">가드</option><option value="forward">포워드</option><option value="center">센터</option><option value="any">상관없음</option></select></label>
<label>실력<select name="skill"><option value="">선택 안 함</option><option value="beginner">입문</option><option value="intermediate">중급</option><option value="advanced">상급</option></select></label></div>
<label>자기소개<textarea name="bio" maxlength="300" rows="3" placeholder="좋아하는 플레이와 함께하고 싶은 농구를 소개해 주세요."></textarea></label>
<button class="member-primary" type="submit">프로필 저장</button></form>`);
const activityDialog=sheet('카페 활동 기록',`<div class="member-activity-heading"><span></span><button id="reloadActivities" type="button">새로고침</button></div>
<p class="member-help">외부 카페에서 직접 신청한 뒤 기록해 주세요. 여기서 상태를 바꿔도 주최자에게 신청되거나 취소되지 않아요.</p>
<p id="activityNotice" class="member-help" role="status"></p><p id="memberCounts"></p><div id="memberActivities"></div>`);
const privacyDialog=sheet('개인정보 및 이용 안내',`<div class="profile-privacy"><h3>계정과 프로필</h3><p>로그인 정보는 계정 인증에 사용됩니다. 닉네임, 활동 지역, 포지션, 실력, 자기소개와 카페 활동 기록은 본인에게만 표시됩니다.</p><h3>경기 등록과 신청</h3><p>등록한 경기 정보는 다른 이용자에게 공개됩니다. 등록자가 제공한 연락처는 로그인한 이용자에게 표시되며, 참가 신청 시 이름과 남길 말이 경기 등록자에게 전달됩니다.</p><h3>관심 경기와 화면 설정</h3><p>관심 경기와 화면 모드는 현재 브라우저에 저장됩니다. 다른 기기와 자동으로 동기화되지 않습니다.</p><h3>선택적 이용 분석</h3><p>동의한 경우에만 클릭한 경기와 활성 이용 시간을 분석용으로 수집합니다. 분석 데이터는 30일간 보관하며, 이름·이메일·IP는 분석 DB에 저장하지 않습니다. 마이의 이용 분석 설정에서 동의를 변경할 수 있습니다.</p><h3>외부 카페</h3><p>외부 카페 경기는 원문에서 신청해 주세요. 카페 활동 기록을 변경해도 실제 신청이나 취소가 되지는 않습니다.</p></div>`);
const nav=document.createElement('button');
const preferencePrivacy=document.createElement('section');
preferencePrivacy.innerHTML='<h3>맞춤 추천</h3><p>선택한 활동 지역·경기 종류·요일·시간대와 농구 수준을 계정에 저장해 경기와 농구장 추천에 사용합니다. 포지션은 프로필에 보관됩니다. 마이의 맞춤 추천 설정에서 언제든 변경할 수 있습니다.</p>';
privacyDialog.querySelector('.profile-privacy').append(preferencePrivacy);
nav.type='button';nav.dataset.mobileTab='profile';nav.setAttribute('aria-pressed','false');
nav.innerHTML='<i data-lucide="user-round" aria-hidden="true"></i><span>마이</span>';
document.querySelector('.mobile-tabs').append(nav);
const form=document.getElementById('memberForm');
const notice=document.getElementById('memberNotice');
const list=document.getElementById('memberActivities');
const activityNotice=document.getElementById('activityNotice');
function renderIdentity(profile={}) {
  document.getElementById('profileName').textContent=memberUser ? profile.nickname||'바스켓 플레이어' : '반가워요, 플레이어';
  document.getElementById('profileSubtitle').textContent=memberUser ? profile.region||'오늘도 함께 뛰어요' : '오늘도 함께 뛰어요';
  document.getElementById('editProfile').hidden=!memberUser;
  document.getElementById('memberAuth').hidden=Boolean(memberUser);
}
function acceptProfile(profile) {
  profileData=profile;renderIdentity(profile);
  for(const key of ['nickname','region','position','skill','bio'])form.elements[key].value=profile[key]||'';
  actions.profileChanged(profile);
}
export function setupMemberActions(value) {
  actions=value;
  onboarding=setupOnboarding({regions:value.regions,onSave:async input=>{
    const current=generation;
    const profile=await api('/api/me/profile',input);
    if(current!==generation)throw new Error('로그인 상태가 변경되었습니다. 다시 로그인해 주세요.');
    acceptProfile(profile);actions.home();
  }});
}
document.getElementById('memberLogin').onclick=()=>actions.login();
document.getElementById('memberSignup').onclick=()=>actions.signup();
document.getElementById('editProfile').onclick=()=>{if(form.hidden)profileDialog.showModal();else onboarding.open(profileData);};
panel.addEventListener('click',event=>{
  const action=event.target.closest('[data-member-action]')?.dataset.memberAction;
  if(action==='saved')actions.saved();
  if(action==='privacy')privacyDialog.showModal();
  if(action==='preferences') {
    if(!memberUser){actions.login('맞춤 추천 설정은 로그인 후 저장할 수 있어요.');return;}
    if(form.hidden){profileDialog.showModal();return;}
    onboarding.open(profileData);
  }
  if(action==='activities') {
    if(!memberUser){actions.login('카페 활동 기록은 로그인 후 확인해 주세요.');return;}
    activityDialog.showModal();void refreshActivities();
  }
});

async function api(path,body) {
  const response=await fetch(path,body===undefined?{}:{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});
  const data=await response.json();
  if (!response.ok) throw new Error(data.error || '요청을 처리하지 못했습니다.');
  return data;
}
function showActivities(rows) {
  list.replaceChildren();
  document.getElementById('memberCounts').textContent=`최근 ${rows.length}개 기록 · 관심 ${rows.filter(r=>r.status==='interested').length} · 신청 ${rows.filter(r=>r.status==='applied').length} · 참여 ${rows.filter(r=>r.status==='attended').length}`;
  if (!rows.length) {const p=document.createElement('p');p.className='member-help';p.textContent='아직 기록이 없어요. 경기 상세에서 관심 경기를 저장해 보세요.';list.append(p);}
  for (const row of rows) {
    const card=document.createElement('article');card.className='member-activity';
    const heading=document.createElement('h3');heading.textContent=row.event_snapshot.title;
    const detail=document.createElement('p');detail.textContent=[row.event_snapshot.date,row.event_snapshot.startTime,row.event_snapshot.area].filter(Boolean).join(' · ');
    const label=document.createElement('label');label.textContent='내 기록 상태';
    const select=document.createElement('select');
    for (const [value,text] of Object.entries(labels)) select.add(new Option(text,value));
    select.value=row.status; label.append(select);
    select.addEventListener('change',async()=>{
      const previous=row.status;select.disabled=true;const current=generation;
      try {await api('/api/me/activities',{eventId:row.event_id,status:select.value});if(current!==generation)return;const refreshed=await refreshActivities();if(current===generation&&refreshed)activityNotice.textContent='활동 기록을 저장했어요.';}
      catch(error){if(current===generation){select.value=previous;activityNotice.textContent=error.message;}}
      finally{select.disabled=false;}
    });
    card.append(heading,detail,label);list.append(card);
  }
}
async function refreshActivities() {
  const current=generation;activityNotice.textContent='기록을 불러오는 중이에요.';
  try {const rows=await api('/api/me/activities');if(current===generation){showActivities(rows);activityNotice.textContent='';return true;}}
  catch(error){if(current===generation)activityNotice.textContent=error.message;}
}
export function clearMember() {
  profileData={};actions.profileChanged(null);
  generation++;memberUser=null;renderIdentity();profileDialog.close();activityDialog.close();form.reset();list.replaceChildren();notice.textContent='';activityNotice.textContent='';document.getElementById('memberCounts').textContent='';form.hidden=true;
}
export async function loadMember(user,{onboard=false}={}) {
  clearMember();memberUser=user?.id?user:null;renderIdentity();
  if(!memberUser)return;
  await refreshProfile();
  if(onboard&&memberUser?.id===user.id&&!form.hidden)onboarding.open(profileData);
}
async function refreshProfile() {
  const current=++generation;
  const retry=document.getElementById('retryProfile');retry.hidden=true;
  notice.textContent='프로필을 불러오고 있어요.';form.hidden=true;
  try {
    const profile=await api('/api/me/profile');
    if(current!==generation)return;
    for(const key of ['nickname','region','position','skill','bio'])form.elements[key].value=profile[key]||'';
    acceptProfile(profile);form.hidden=false;notice.textContent=profile.nickname?'':'닉네임을 정하고 나만의 프로필을 완성해 보세요.';
  }catch(error){if(current===generation){notice.textContent=error.message;retry.hidden=false;}}
}
document.getElementById('retryProfile').onclick=()=>{if(memberUser)void refreshProfile();};
form.addEventListener('submit',async event=>{
  event.preventDefault();const current=generation;const button=form.querySelector('button');button.disabled=true;
  try{const profile=await api('/api/me/profile',Object.fromEntries(new FormData(form)));if(current===generation){acceptProfile(profile);notice.textContent='프로필을 저장했어요. 다른 기기에서도 이어서 사용할 수 있어요.';}}
  catch(error){if(current===generation)notice.textContent=error.message;}
  finally{button.disabled=false;}
});
document.getElementById('reloadActivities').addEventListener('click',()=>{void refreshActivities();});

export function attachActivityActions(container,event) {
  const box=document.createElement('section');box.className='record-actions';
  const help=document.createElement('p');help.className='member-help';help.textContent='개인 기록만 저장돼요. 실제 신청은 원문에서 진행해 주세요.';
  const message=document.createElement('p');message.setAttribute('role','status');
  const select=document.createElement('select');select.setAttribute('aria-label','이 경기의 내 활동 상태');
  for(const [value,text] of Object.entries(labels))select.add(new Option(text,value));
  const button=document.createElement('button');button.type='button';button.className='member-primary';button.textContent='내 활동에 저장';
  const current=generation;button.disabled=true;
  api('/api/me/activities').then(rows=>{if(current!==generation)return;const saved=rows.find(r=>r.event_id===event.id);if(saved){select.value=saved.status;message.textContent='저장한 기록이에요. 상태를 변경할 수 있어요.';}button.disabled=false;}).catch(error=>{message.textContent=error.message;});
  button.addEventListener('click',async()=>{
    button.disabled=true;
    try{await api('/api/me/activities',{eventId:event.id,status:select.value});if(current!==generation)return;message.textContent='내 활동에 저장했어요.';await refreshActivities();}
    catch(error){if(current===generation)message.textContent=error.message;}
    finally{button.disabled=false;}
  });
  box.append(help,select,button,message);container.append(box);
}
