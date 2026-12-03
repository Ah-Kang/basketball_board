let enabled = false, recentInput = Date.now(), lastTick = Date.now(), pending = 0, consentVersion = 0;
const box = document.createElement('aside');box.className='analytics-consent';
box.innerHTML='<span>선택적 이용 분석: 클릭한 경기와 활성 이용 시간을 30일간 저장합니다. 이름·이메일·IP는 분석 DB에 저장하지 않습니다.</span><button data-choice="yes">동의</button><button data-choice="no">거절</button>';
document.body.append(box);
const settings=document.createElement('button');settings.type='button';settings.className='profile-menu-row';settings.innerHTML='<i data-lucide="sliders-horizontal" aria-hidden="true"></i><span>이용 분석 설정</span><small id="analyticsPreference"></small><i data-lucide="chevron-right" aria-hidden="true"></i>';(document.getElementById('profileAnalyticsSettings')||document.body).append(settings);
window.lucide?.createIcons();
settings.onclick=()=>{box.hidden=false;};
const preference=()=>{try{return localStorage.getItem('usage-consent');}catch{return 'no';}};
function showPreference(){document.getElementById('analyticsPreference').textContent=navigator.globalPrivacyControl?'차단됨':preference()==='yes'?'동의':preference()==='no'?'거절':'미설정';}
showPreference();
async function consent(accepted) {
  const version = ++consentVersion;
  enabled=false;pending=0;lastTick=Date.now();
  const r=await fetch('/api/analytics/consent',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({accepted})}).catch(()=>null);
  if (version === consentVersion) enabled=accepted&&Boolean(r?.ok);
}
box.onclick=e=>{const value=e.target.dataset.choice;if(!value)return;try{localStorage.setItem('usage-consent',value);}catch{}box.hidden=true;showPreference();consent(value==='yes' && !navigator.globalPrivacyControl);};
box.hidden=Boolean(preference())||Boolean(navigator.globalPrivacyControl);
if(preference()==='yes'&&!navigator.globalPrivacyControl)consent(true);
for(const event of ['pointerdown','keydown','scroll','touchstart'])window.addEventListener(event,()=>{recentInput=Date.now();},{passive:true});
function send(data) {
  if(!enabled)return;
  fetch('/api/analytics/event',{method:'POST',keepalive:true,headers:{'content-type':'application/json'},body:JSON.stringify({id:crypto.randomUUID(),...data})}).then(r=>{if(r.status===401&&enabled&&preference()==='yes'&&!navigator.globalPrivacyControl)consent(true);}).catch(()=>{});
}
function tick(){const now=Date.now();if(enabled&&!document.hidden&&now-recentInput<60000)pending+=Math.min(5,(now-lastTick)/1000);lastTick=now;}
function flush(){tick();const seconds=Math.floor(pending);pending=0;if(seconds)send({kind:'active',seconds});}
setInterval(tick,5000);setInterval(flush,30000);
document.addEventListener('visibilitychange',()=>{if(document.hidden)flush();lastTick=Date.now();});
window.addEventListener('pagehide',flush);
window.addEventListener('game-click',e=>send({kind:'click',eventId:e.detail.eventId}));
