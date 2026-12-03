import {validatePreferences} from './preferences.js';

const escape=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const options=(name,items,type='checkbox')=>items.map(([value,label])=>`<label class="onboarding-choice"><input type="${type}" name="${name}" value="${value}"><span>${label}</span></label>`).join('');

export function setupOnboarding({regions,onSave}) {
  let step=0,selectedRegions=[],busy=false;
  const dialog=document.createElement('dialog');dialog.className='onboarding-dialog';
  dialog.setAttribute('aria-labelledby','onboardingHeading');
  dialog.innerHTML=`<form class="onboarding-form">
    <div class="onboarding-progress" role="progressbar" aria-label="프로필 설정 진행" aria-valuemin="1" aria-valuemax="3"><span></span><span></span><span></span></div>
    <header class="onboarding-header"><button type="button" data-back class="icon-button" aria-label="이전 단계"><i data-lucide="chevron-left" aria-hidden="true"></i></button><strong>바스켓</strong><button type="button" data-skip>나중에</button></header>
    <div class="onboarding-content"><h2 id="onboardingHeading" tabindex="-1"></h2><p id="onboardingSubtitle" class="muted"></p>
    <section data-step="0"><label class="onboarding-label">닉네임<input name="nickname" maxlength="24" required autocomplete="nickname" placeholder="코트에서 불릴 이름"></label>
    <fieldset><legend>주 포지션</legend><div class="onboarding-options">${options('position',[['guard','가드'],['forward','포워드'],['center','센터'],['any','상관없음']],'radio')}</div></fieldset>
    <fieldset><legend>농구 수준</legend><div class="onboarding-options">${options('skill',[['beginner','입문'],['intermediate','즐농'],['advanced','중급 이상']],'radio')}</div></fieldset><label class="onboarding-label">소개 <small>선택</small><textarea name="bio" maxlength="300" rows="2"></textarea></label></section>
    <section data-step="1" hidden><label class="onboarding-label">시·도<select name="province">${Object.keys(regions).map(province=>`<option>${province}</option>`).join('')}</select></label><fieldset><legend>시·구 <small>여러 지역 선택</small></legend><div class="onboarding-cities"></div></fieldset><div class="onboarding-selected" aria-label="선택한 활동 지역"></div></section>
    <section data-step="2" hidden><fieldset><legend>경기 종류</legend><div class="onboarding-options">${options('types',[['pickup','픽업'],['practice','연습게임'],['rental','대관']])}</div></fieldset><fieldset><legend>선호 요일</legend><div class="onboarding-days">${options('days',[[1,'월'],[2,'화'],[3,'수'],[4,'목'],[5,'금'],[6,'토'],[0,'일']])}</div></fieldset><fieldset><legend>선호 시간</legend><div class="onboarding-options">${options('times',[['morning','오전'],['afternoon','오후'],['evening','저녁·심야']])}</div></fieldset></section>
    <p class="onboarding-notice" role="status"></p></div>
    <footer class="onboarding-footer"><button type="submit" class="member-primary">다음</button></footer>
  </form>`;
  document.body.append(dialog);
  const form=dialog.querySelector('form'),notice=dialog.querySelector('.onboarding-notice');
  const heading=dialog.querySelector('h2');
  const titles=['어떤 플레이어인가요?','주로 어디서 뛰세요?','어떤 경기를 찾으세요?'];
  const subtitles=['함께 뛸 준비를 시작해요','자주 찾는 지역을 골라주세요','취향에 맞게 골라주세요'];
  function showStep(focus=true) {
    dialog.querySelectorAll('[data-step]').forEach(section=>{section.hidden=Number(section.dataset.step)!==step;});
    heading.textContent=titles[step];dialog.querySelector('#onboardingSubtitle').textContent=subtitles[step];
    dialog.querySelector('.onboarding-progress').setAttribute('aria-valuenow',String(step+1));
    dialog.querySelector('.onboarding-progress').setAttribute('aria-valuetext',`${step+1} / 3 단계`);
    dialog.querySelectorAll('.onboarding-progress span').forEach((span,index)=>span.classList.toggle('complete',index<=step));
    dialog.querySelector('[data-back]').setAttribute('aria-label',step?'이전 단계':'설정 닫기');
    form.querySelector('[type="submit"]').textContent=step===2?'저장하고 시작하기':'다음';
    notice.textContent='';dialog.scrollTop=0;if(focus)heading.focus();
  }
  function renderRegions() {
    const province=form.elements.province.value;
    dialog.querySelector('.onboarding-cities').innerHTML=regions[province].map(city=>`<label class="onboarding-choice"><input type="checkbox" name="city" value="${escape(city)}" ${selectedRegions.some(r=>r.province===province&&r.city===city)?'checked':''}><span>${escape(city)}</span></label>`).join('');
    renderSelectedRegions();
  }
  function renderSelectedRegions() {
    const list=dialog.querySelector('.onboarding-selected');list.replaceChildren();
    for(const region of selectedRegions) {
      const button=document.createElement('button');button.type='button';button.className='region-selection';
      button.textContent=`${region.province} ${region.city} ×`;button.setAttribute('aria-label',`${region.province} ${region.city} 선택 해제`);
      button.onclick=()=>{selectedRegions=selectedRegions.filter(r=>r!==region);renderRegions();};list.append(button);
    }
  }
  form.elements.province.onchange=renderRegions;
  form.addEventListener('change',event=>{
    if(event.target.name!=='city')return;
    const province=form.elements.province.value,city=event.target.value;
    if(event.target.checked) {
      if(selectedRegions.length>=20){event.target.checked=false;notice.textContent='활동 지역은 최대 20개까지 선택할 수 있어요.';return;}
      selectedRegions.push({province,city});
    } else selectedRegions=selectedRegions.filter(r=>r.province!==province||r.city!==city);
    notice.textContent='';renderSelectedRegions();
  });
  dialog.querySelector('[data-back]').onclick=()=>{if(step){step--;showStep();}else dialog.close();};
  dialog.querySelector('[data-skip]').onclick=()=>dialog.close();
  dialog.addEventListener('cancel',event=>{if(busy)event.preventDefault();});
  form.onsubmit=async event=>{
    event.preventDefault();if(busy)return;
    if(!form.elements.nickname.value.trim()){step=0;showStep();form.elements.nickname.focus();notice.textContent='닉네임을 입력해 주세요.';return;}
    if(step<2){step++;showStep();return;}
    const data=new FormData(form);
    const input={nickname:data.get('nickname').trim(),position:data.get('position')||'',skill:data.get('skill')||'',bio:data.get('bio').trim(),region:selectedRegions.map(r=>`${r.province} ${r.city}`).join(', ').slice(0,60)};
    try {
      input.preferences=validatePreferences({regions:selectedRegions,types:data.getAll('types'),days:data.getAll('days').map(Number),times:data.getAll('times'),completed:true});
      busy=true;dialog.querySelectorAll('button,input,select,textarea').forEach(el=>{el.disabled=true;});notice.textContent='정보를 저장하고 있어요.';
      await onSave(input);dialog.close();
    }catch(error){notice.textContent=error.message;}
    finally{busy=false;dialog.querySelectorAll('button,input,select,textarea').forEach(el=>{el.disabled=false;});}
  };
  return {open(profile={}) {
    if(busy)return;step=0;form.reset();notice.textContent='';
    const preferences=profile.preferences||{};
    selectedRegions=(preferences.regions||[]).filter(r=>regions[r.province]?.includes(r.city)).map(r=>({...r}));
    form.elements.nickname.value=profile.nickname||'';
    form.elements.bio.value=profile.bio||'';
    for(const name of ['position','skill'])if(profile[name])form.elements[name].value=profile[name];
    for(const name of ['types','days','times'])form.querySelectorAll(`input[name="${name}"]`).forEach(input=>{input.checked=(preferences[name]||[]).map(String).includes(input.value);});
    form.elements.province.value=selectedRegions[0]?.province||Object.keys(regions)[0];renderRegions();showStep(false);
    window.lucide?.createIcons();if(!dialog.open)dialog.showModal();heading.focus();
  }};
}
