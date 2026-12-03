const types={pickup:'픽업',practice:'연습게임',rental:'대관'};
const statuses={open:'모집 중',closed:'모집 마감',cancelled:'경기 취소',pending:'승인 대기',accepted:'참가 승인',rejected:'신청 거절',withdrawn:'신청 취소'};
const escape=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const gameId=value=>value.replace(/^native-/,'');
async function api(path,body) {
  const response=await fetch(path,body===undefined?{}:{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});
  const data=await response.json();
  if(!response.ok)throw new Error(data.error||'요청을 처리하지 못했습니다.');
  return data;
}
export function setupGames({regions,onLogin,onChanged}) {
  let user=null,generation=0,pendingGame=null,mineGeneration=0,mineView='applications';
  const dialog=document.createElement('dialog');dialog.className='native-dialog';
  dialog.setAttribute('aria-labelledby','nativeTitle');document.body.append(dialog);
  const management=document.createElement('dialog');management.className='native-dialog';
  management.setAttribute('aria-labelledby','mineTitle');document.body.append(management);
  management.addEventListener('click',event=>{if(event.target===management)management.close();});
  const listNotice=document.createElement('p');listNotice.className='native-notice';listNotice.setAttribute('role','status');document.querySelector('.filters').after(listNotice);
  function login(id=null) {pendingGame=id;dialog.close();management.close();onLogin('경기 등록과 신청은 로그인 후 이용해 주세요.');}
  function shell(title,body) {
    generation++;
    dialog.innerHTML=`<header><h2 id="nativeTitle">${escape(title)}</h2><button type="button" class="native-close" aria-label="닫기">×</button></header>${body}<p class="native-message" role="status"></p>`;
    dialog.querySelector('.native-close').onclick=()=>dialog.close();
    if(!dialog.open)dialog.showModal();
  }
  dialog.addEventListener('click',event=>{if(event.target===dialog)dialog.close();});
  dialog.addEventListener('close',()=>{generation++;});
  function message(value) {const target=dialog.querySelector('.native-message');if(target)target.textContent=value;}
  async function change(id,action,payload={}) {
    const current=generation;const buttons=[...dialog.querySelectorAll('button')];buttons.forEach(b=>{b.disabled=true;});
    try {await api(`/api/games/${id}/${action}`,payload);if(current!==generation)return;await open(id);void refreshMine();await onChanged();}
    catch(error){if(current===generation)message(error.message);}
    finally{buttons.forEach(b=>{b.disabled=false;});}
  }
  async function open(id) {
    id=gameId(id);shell('경기 상세','<p>불러오는 중</p>');const current=generation;
    try {
      const game=await api(`/api/games/${id}`);if(current!==generation)return;
      const started=new Date(`${game.date}T${game.startTime}:00+09:00`)<=new Date();
      shell(game.title,`<p class="native-meta">바스켓 등록 · ${escape(types[game.type])} · ${escape(statuses[game.status])}</p>
        <dl class="native-facts"><div><dt>날짜</dt><dd>${escape(game.date)}</dd></div><div><dt>시간</dt><dd>${escape(game.startTime)} ~ ${escape(game.endTime)}</dd></div><div><dt>지역</dt><dd>${escape(game.area)}</dd></div><div><dt>금액</dt><dd>${Number(game.fee).toLocaleString()}원</dd></div><div class="wide"><dt>장소</dt><dd>${escape(game.venue)}</dd></div></dl>
        <h3>경기 소개</h3><p class="native-description">${escape(game.description)}</p><div id="nativeActions"></div>`);
      const actions=dialog.querySelector('#nativeActions');
      if(!user) {actions.innerHTML='<button class="native-primary" type="button">로그인하고 신청하기</button>';actions.querySelector('button').onclick=()=>login(id);return;}
      if(game.phone||game.kakaoUrl) {
        const contacts=document.createElement('div');contacts.className='native-contact';
        if(game.phone) {const sms=document.createElement('a');sms.href=`sms:${game.phone}`;sms.textContent='문자 보내기';contacts.append(sms);const phone=document.createElement('span');phone.textContent=game.phone;contacts.append(phone);}
        if(game.kakaoUrl) {const link=document.createElement('a');link.href=game.kakaoUrl;link.target='_blank';link.rel='noopener noreferrer';link.className='kakao-link';link.textContent='카카오톡 보내기';contacts.append(link);}
        actions.append(contacts);
      }
      function button(label,action) {const b=document.createElement('button');b.type='button';b.className='native-secondary';b.textContent=label;b.onclick=action;actions.append(b);return b;}
      if(game.isOwner) {
        if(game.status!=='cancelled') {
          if(!started) {button('수정',()=>editor(game));button(game.status==='open'?'모집 마감':'모집 재개',()=>change(id,game.status==='open'?'close':'open'));}
          const cancel=button('경기 취소',()=>{cancel.textContent='참가 신청도 취소됩니다. 취소 확정';cancel.onclick=()=>change(id,'cancel');});
        }
        const heading=document.createElement('h3');heading.textContent=`신청자 ${game.applicants?.length||0}명`;actions.append(heading);
        if(!game.applicants?.length){const p=document.createElement('p');p.textContent='아직 신청자가 없습니다.';actions.append(p);}
        for(const applicant of game.applicants||[]) {
          const row=document.createElement('article');row.className='native-applicant';
          row.innerHTML=`<strong>${escape(applicant.display_name)}</strong><span>${escape(statuses[applicant.status])}</span><p>${escape(applicant.message||'남긴 말 없음')}</p>`;
          if(applicant.status==='pending'&&!started&&game.status!=='cancelled')for(const [action,label] of [['accept','승인'],['reject','거절']]) {const b=document.createElement('button');b.type='button';b.textContent=label;b.onclick=()=>change(id,action,{application_id:applicant.id});row.append(b);}
          actions.append(row);
        }
      } else {
        if(game.application) {const p=document.createElement('p');p.className='native-application-status';p.textContent=`내 신청: ${statuses[game.application.status]}`;actions.append(p);}
        if(['pending','accepted'].includes(game.application?.status)) button('신청 취소',()=>change(id,'withdraw'));
        else if(!started&&game.status==='open'&&(!game.application||game.application.status==='withdrawn')) {
          const form=document.createElement('form');form.className='native-form';
          form.innerHTML=`<label>참가자 이름 / 닉네임<input name="display_name" required maxlength="40" autocomplete="nickname"></label><label>등록자에게 남길 말<textarea name="message" maxlength="500" rows="3"></textarea></label><label class="native-check"><input type="checkbox" required>이름과 남길 말을 경기 등록자에게 전달하는 데 동의합니다.</label><button class="native-primary" type="submit">참가 신청</button>`;
          form.onsubmit=event=>{event.preventDefault();void change(id,'apply',Object.fromEntries(new FormData(form)));};actions.append(form);
        } else if(!game.application) {const p=document.createElement('p');p.textContent='현재 신청할 수 없는 경기입니다.';actions.append(p);}
      }
    } catch(error) {if(current===generation){shell('경기 상세','');message(error.message);}}
  }
  function editor(game=null) {
    if(!user){login();return;}
    shell(game?'경기 수정':'경기 등록',`<form class="native-form" id="nativeForm">
      <label>경기 제목<input name="title" required maxlength="100"></label>
      <fieldset><legend>경기 종류</legend><div class="native-types">${Object.entries(types).map(([value,label])=>`<label><input type="radio" name="type" value="${value}" ${value==='pickup'?'checked':''}>${label}</label>`).join('')}</div></fieldset>
      <div class="native-columns"><label>시·도<select name="province">${Object.keys(regions).map(p=>`<option>${p}</option>`).join('')}</select></label><label>시·군·구<select name="city"></select></label></div>
      <label>장소 / 상세 주소<input name="venue" required maxlength="150"></label><label>날짜<input type="date" name="date" required></label>
      <div class="native-columns"><label>시작 시간<input type="time" name="start_time" required></label><label>종료 시간<input type="time" name="end_time" required></label></div>
      <label>참가 / 대관 금액 (원)<input name="fee" type="number" min="0" max="10000000" step="1" value="0" required inputmode="numeric"></label>
      <label>간단한 소개<textarea name="description" required maxlength="2000" rows="5"></textarea></label>
      <label>문자 받을 휴대폰 번호<input name="phone" type="tel" maxlength="30" autocomplete="tel" placeholder="010-0000-0000"></label>
      <label>카카오톡 1:1 오픈채팅 링크<input name="kakao_url" type="url" maxlength="200" placeholder="https://open.kakao.com/o/..."></label>
      <label class="native-check"><input name="contact_consent" type="checkbox" required>입력한 연락처를 로그인한 이용자에게 제공하는 데 동의합니다.</label>
      <button class="native-primary" type="submit">${game?'변경 저장':'경기 등록'}</button></form>`);
    const form=dialog.querySelector('form');
    const fillCities=()=>{form.elements.city.replaceChildren(...regions[form.elements.province.value].map(city=>new Option(city,city)));};
    form.elements.province.onchange=fillCities;fillCities();
    form.elements.date.min=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
    if(game) {
      for(const key of ['title','type','province','venue','date','fee','description','phone'])form.elements[key].value=game[key]??'';
      fillCities();form.elements.city.value=game.city;form.elements.start_time.value=game.startTime;form.elements.end_time.value=game.endTime;form.elements.kakao_url.value=game.kakaoUrl||'';
    }
    form.onsubmit=async event=>{
      event.preventDefault();const current=generation;const submit=form.querySelector('[type=submit]');submit.disabled=true;
      const body={...Object.fromEntries(new FormData(form)),contact_consent:form.elements.contact_consent.checked};
      try {
        const saved=await api(game?`/api/games/${gameId(game.id)}/edit`:'/api/games',body);
        if(current!==generation)return;
        await open(gameId(game?.id||saved.id));void refreshMine();await onChanged();
      } catch(error){if(current===generation)message(error.message);}
      finally{submit.disabled=false;}
    };
  }
  async function refreshMine() {
    const currentUser=user?.id,currentMine=++mineGeneration;
    const view=mineView;
    const counts=document.querySelectorAll('[data-game-count]');
    counts.forEach(node=>{node.textContent=currentUser?'…':'0';});
    management.innerHTML=`<header><h2 id="mineTitle">${view==='hosted'?'등록한 경기':'신청한 경기'}</h2><button type="button" class="native-close" aria-label="닫기">×</button></header><button type="button" class="native-secondary" data-reload-mine>새로고침</button><div class="mine-history" aria-live="polite"><p class="empty-state">불러오는 중이에요.</p></div>`;
    management.querySelector('.native-close').onclick=()=>management.close();
    management.querySelector('[data-reload-mine]').onclick=()=>{void refreshMine();};
    const content=management.querySelector('.mine-history');
    if(!currentUser){content.replaceChildren();return;}
    try {
      const data=await api('/api/me/games');if(user?.id!==currentUser||currentMine!==mineGeneration)return;
      counts.forEach(node=>{node.textContent=data[node.dataset.gameCount].length;});
      content.replaceChildren();
      const rows=view==='hosted'?data.hosted.map(game=>({game,status:game.status})):data.applications;
      if(!rows.length){const p=document.createElement('p');p.className='empty-state';p.textContent=view==='hosted'?'아직 등록한 경기가 없어요.':'아직 신청한 경기가 없어요.';content.append(p);}
      for(const row of rows) {const b=document.createElement('button');b.type='button';b.className='native-history';b.innerHTML=`<strong>${escape(row.game.title)}</strong><span>${escape(row.game.date)} · ${escape(statuses[row.status]||row.status)}</span>`;b.onclick=()=>{management.close();void open(gameId(row.game.id));};content.append(b);}
    }catch(error){if(user?.id===currentUser&&currentMine===mineGeneration){counts.forEach(node=>{node.textContent='—';});const p=document.createElement('p');p.className='empty-state';p.textContent=error.message;content.replaceChildren(p);}}
  }
  document.querySelectorAll('[data-member-action="hosted"],[data-member-action="applications"]').forEach(button=>{button.onclick=()=>{
    if(!user){login();return;}
    mineView=button.dataset.memberAction;void refreshMine();management.showModal();
  };});
  document.querySelectorAll('[data-register]').forEach(button=>{button.onclick=()=>editor();});
  document.querySelector('[data-mobile-tab="profile"]').addEventListener('click',()=>{void refreshMine();});
  return {
    open,
    setUser(value) {user=value||null;dialog.close();management.close();void refreshMine();if(user&&pendingGame){const id=pendingGame;pendingGame=null;void open(id);}},
    async list() {try{const rows=await api('/api/games');listNotice.textContent='';return rows;}catch{listNotice.textContent='자체 경기 목록에 연결하지 못했습니다.';return [];}}
  };
}
