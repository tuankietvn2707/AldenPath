const $=(q,root=document)=>root.querySelector(q), $$=(q,root=document)=>[...root.querySelectorAll(q)];
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const glyph={
 book:'<path d="M3 5q5-2 9 2 4-4 9-2v14q-5-2-9 2-4-4-9-2z"/><path d="M12 7v14"/>',brand:'<path d="M4 5q4 0 6.5 3v11Q7 16 4 16zM13 7q3-4 7-4v12q-4 0-7 4z" fill="currentColor" stroke="none"/>',dash:'<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',path:'<circle cx="5" cy="6" r="2.5"/><circle cx="19" cy="18" r="2.5"/><path d="M8 6h7a4 4 0 0 1 0 8H9a2 2 0 0 0 0 4h7"/>',users:'<circle cx="9" cy="8" r="3"/><path d="M2 20v-2q0-5 7-5t7 5v2M16 5q5 0 4 5M18 14q4 1 4 5"/>',cal:'<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 10h18m-13 4h2m3 0h2"/>',spark:'<path d="m12 3 2.1 6.9L21 12l-6.9 2.1L12 21l-2.1-6.9L3 12l6.9-2.1zM20 2v4m-2-2h4"/>',plug:'<path d="m8 8 8 8m-6-6 4-4m0 8 4-4M7 9l-2 2a5 5 0 0 0 7 7l2-2M5 19l-2 3"/>',folder:'<path d="M3 7a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',plus:'<path d="M12 5v14M5 12h14"/>',check:'<path d="m4 12 5 5L20 6"/>',pen:'<path d="m4 16-1 5 5-1 12-12-4-4zM13 7l4 4"/>',time:'<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>',layers:'<path d="m3 8 9-5 9 5-9 5zM3 12l9 5 9-5M3 16l9 5 9-5"/>',panel:'<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/>',chev:'<path d="m9 5 7 7-7 7"/>',menu:'<path d="M3 6h18M3 12h18M3 18h18"/>',close:'<path d="m6 6 12 12M18 6 6 18"/>',leaf:'<path d="M12 21c-2-7 1-12 7-16M12 16c-1-6 0-11 8-13 0 8-3 12-8 13zM11 17Q4 17 3 9q7 1 8 8Z"/>',note:'<path d="M5 3h10l4 4v14H5zM14 3v5h5M8 12h8m-8 4h6"/>',stack:'<rect x="4" y="4" width="13" height="14" rx="2"/><path d="M9 21h11V8"/>',undo:'<path d="M3 10h6M3 10l4-5M3 10a8 8 0 1 1 1 8"/>',flag:'<path d="M5 21V4q4-2 7 0t7 0v10q-4 2-7 0t-7 0"/>'};
const ico=n=>'<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+(glyph[n]||glyph.note)+'</svg>';
const navs={home:["Tổng quan","dash"],lessons:["Giáo án","book"],paths:["Chương trình","path"],people:["Học viên","users"],sessions:["Buổi học","cal"],resources:["Tài nguyên","folder"],ai:["Trợ lý AI","spark"],connection:["TutorFlow","plug"]};
const navGroups=[["Không gian",["home","lessons","paths","people","sessions"]],["Công cụ",["resources","ai","connection"]]];
const navLinks=()=>'<span class="nav-indicator" aria-hidden="true"></span>'+navGroups.map(([group,items])=>'<div class="navgroup">'+group+'</div>'+items.map(id=>'<button class="navitem" title="'+esc(navs[id][0])+'" aria-label="'+esc(navs[id][0])+'" data-act="go" data-id="'+id+'">'+ico(navs[id][1])+'<span class="navlabel">'+navs[id][0]+'</span><span class="navarrow" aria-hidden="true">›</span></button>').join('')).join('');
function syncNav(animate=true){
 const nav=$('#nav');if(!nav)return;
 if(!$('.nav-indicator',nav))nav.innerHTML=navLinks();
 const items=$$('.navitem',nav);let active=null;
 for(const btn of items){
  const isCur=btn.dataset.id===page;
  btn.classList.toggle('current',isCur);
  if(isCur){btn.setAttribute('aria-current','page');active=btn;}
  else btn.removeAttribute('aria-current');
 }
 const ind=$('.nav-indicator',nav);if(!ind||!active)return;
 const y=active.offsetTop, h=active.offsetHeight;
 if(!animate){ind.style.transition='none';ind.style.transform='translateY('+y+'px)';ind.style.height=h+'px';ind.style.opacity='1';void ind.offsetHeight;ind.style.transition='';}
 else{ind.style.opacity='1';ind.style.transform='translateY('+y+'px)';ind.style.height=h+'px';}
}
let db, page='', lastPage='', sessionTab='weekgrid', weekOffset=0, pathTab='template', resTab='resource', lessonView='list', filters={}, searchText='', editor=null, serial=0, authTab='login';
const authState={configured:false,localPreview:false,user:null,getToken:null,signOut:null,sdk:null};
const recs=k=>(db?.records||[]).filter(x=>x.kind===k), rec=(k,id)=>recs(k).find(x=>x.id===id), person=id=>db.people.find(x=>x.id===id), sess=id=>db.sessions.find(x=>x.id===id), uid=()=>crypto.randomUUID(), clone=x=>structuredClone(x);
const vi=(d,opts)=>new Intl.DateTimeFormat('vi-VN',{timeZone:'Asia/Ho_Chi_Minh',...opts}).format(new Date(d)), day=d=>vi(d,{day:'2-digit',month:'2-digit'}), hour=d=>vi(d,{hour:'2-digit',minute:'2-digit',hourCycle:'h23'}), full=d=>vi(d,{weekday:'long',day:'numeric',month:'long',year:'numeric'}), fold=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/đ/g,'d');
const act=(a,id='')=>' data-act="'+esc(a)+'" data-id="'+esc(id)+'"';
const button=(label,a,id='',cls='outline',icon='')=>'<button type="button" class="'+cls+'"'+act(a,id)+'>'+(icon?ico(icon):'')+esc(label)+'</button>';
const tile=(icon,color)=>'<span class="tile '+color+'">'+ico(icon)+'</span>';
const badge=(t,cl='')=>'<span class="badge '+cl+'">'+esc(t)+'</span>';
const pagehead=(t,sub,buttons='')=>'<div class="pagehead"><div><h1>'+t+'</h1><p>'+sub+'</p></div><div class="actions">'+buttons+'</div></div>';
const card=(title,icon,body,last='')=>'<section class="card"><div class="cardhead"><h2>'+ico(icon)+esc(title)+'</h2>'+last+'</div>'+body+'</section>';
const empty=(title,description='',action='')=>'<div class="empty">'+ico('book')+'<strong>'+esc(title)+'</strong>'+(description?'<span class="sub">'+esc(description)+'</span>':'')+action+'</div>';
const tabs=(list,current,a)=>'<div class="tabs">'+Object.entries(list).map(([id,n])=>button(n,a,id,id===current?'active':'')).join('')+'<span class="tab-indicator" aria-hidden="true"></span></div>';
function syncTabs(prevRect=null){
 const bar=$('.tabs'),ind=$('.tabs .tab-indicator'),actBtn=$('.tabs button.active');
 if(!bar||!ind||!actBtn)return;
 const br=bar.getBoundingClientRect(), ar=actBtn.getBoundingClientRect();
 const left=ar.left-br.left, top=ar.bottom-br.top-2, width=ar.width;
 if(prevRect){
  ind.style.transition='none';
  ind.style.opacity='1';
  ind.style.transform='translate('+prevRect.left+'px,'+prevRect.top+'px)';
  ind.style.width=prevRect.width+'px';
  void ind.offsetWidth;
  ind.style.transition='';
  requestAnimationFrame(()=>{ind.style.transform='translate('+left+'px,'+top+'px)';ind.style.width=width+'px';});
 }else{
  ind.style.transition='none';ind.style.opacity='1';ind.style.transform='translate('+left+'px,'+top+'px)';ind.style.width=width+'px';void ind.offsetWidth;ind.style.transition='';
 }
}
function switchSubTab(fn){
 const bar=$('.tabs'),actBtn=$('.tabs button.active');
 const prevRect=(bar&&actBtn)?(()=>{const br=bar.getBoundingClientRect(),ar=actBtn.getBoundingClientRect();return {left:ar.left-br.left,top:ar.bottom-br.top-2,width:ar.width};})():null;
 fn();
 syncTabs(prevRect);
 const panel=$('#lessonResults')||$('.weekgrid')||$('.gridlist')||$('.card');
 if(panel){panel.classList.remove('tab-enter');void panel.offsetWidth;panel.classList.add('tab-enter');}
}
async function authHeaders(base={}){const h=new Headers(base);if(authState.getToken){const tok=await authState.getToken();if(tok)h.set('Authorization','Bearer '+tok);}return h;}
async function request(url,options={}){const headers=await authHeaders(options.headers);const r=await fetch(url,{...options,headers});let v;try{v=await r.json();}catch{throw Error("Máy chủ chưa phản hồi. Vui lòng thử lại.");}if(!r.ok)throw Error(v.error||"Không thể hoàn tất thao tác.");return v;}
async function downloadProtected(url,filename){const headers=await authHeaders();const r=await fetch(url,{headers});if(!r.ok)throw Error('Không thể tải tệp.');const blob=await r.blob();const href=URL.createObjectURL(blob);const a=document.createElement('a');a.href=href;a.download=filename||'tai-lieu';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(href),1500);}
const apiJSON=(method,data)=>({method,headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
async function reload(){db=await request('/api/workspace');const pill=$('#source span');if(pill)pill.textContent=db.source==='tutorflow'?'TutorFlow · Đã kết nối':db.source==='error'?'TutorFlow · Lỗi kết nối':'TutorFlow · Chưa kết nối';}
function toast(message){const t=$('#toast');t.textContent=message;t.className='show';clearTimeout(toast.timer);toast.timer=setTimeout(()=>t.className='',3000);}
function modal(title,body){$('#modalTitle').textContent=title;$('#modalbody').innerHTML=body;const d=$('#dialog');if(!d.open)d.showModal();d.scrollTop=0;}
function close(force=false){const d=$('#dialog');if(!force&&d.open&&typeof editorDirty!=='undefined'&&editorDirty){if(!confirm('Bạn có thay đổi chưa lưu lên máy chủ. Đóng hộp thoại và giữ bản nháp trên thiết bị?'))return false;}if(d.open)d.close();editor=null;if(typeof editorDirty!=='undefined')editorDirty=false;return true;}
function go(p){if(!navs[p])p='home';if(!close())return;if(location.hash!=='#'+p)location.hash=p;else render();document.body.classList.remove('navopen');}
function render(){
 const next=navs[location.hash.slice(1)]?location.hash.slice(1):'home';
 const first=!lastPage, changed=next!==lastPage;
 page=next;lastPage=next;
 const sec=$('#section');sec.textContent=navs[page][0];
 if(changed&&!first){sec.classList.remove('crumb-enter');void sec.offsetWidth;sec.classList.add('crumb-enter');}
 syncNav(!first);
 renderMiniVinyl();
 const main=$('#main');
 main.innerHTML=({home:dashboard,lessons:lessonList,paths:pathList,people:peopleList,sessions:sessionList,resources:resources,ai:aiPage,connection:connection})[page]();
 syncTabs(null);
 if(changed){main.classList.remove('page-enter');void main.offsetWidth;main.classList.add('page-enter');}
 document.title=navs[page][0]+' · Alden Path';
}
const upcoming=()=>db.sessions.filter(s=>s.end>Date.now()), past=()=>db.sessions.filter(s=>s.end<=Date.now()).sort((a,b)=>b.start-a.start);
const weekAhead=()=>upcoming().filter(s=>s.start<Date.now()+7*86400000);
const openTasks=()=>recs('review').flatMap(r=>(r.data.items||[]).filter(a=>a.status!=='done').map(a=>({id:r.id,title:a.title})));
function slot(s){const p=person(s.personId)||{name:'Học viên',goal:''},ts=s.start,plan=rec('plan',s.id),review=rec('review',s.id);
const state=s.end<=Date.now()?(review?'Đã ghi nhận':'Chờ cập nhật'):(plan?'Đã lên kế hoạch':'Chưa có kế hoạch');
return '<button class="slot"'+act('session',s.id)+'><span class="datebox"><small>'+esc(vi(ts,{weekday:'short'}).toUpperCase())+'</small><b>'+esc(vi(ts,{day:'2-digit'}))+'</b></span><span class="grow"><strong>'+esc(p.name)+'</strong><small>'+hour(ts)+' – '+hour(s.end)+' · '+esc(p.goal)+'</small></span>'+badge(state,plan||review?'':'pending')+'</button>';}
const quick=(name,icon,color,a,id='')=>'<button class="quick"'+act(a,id)+'>'+tile(icon,color)+esc(name)+'</button>';
const cozyTracks=[
 {name:'Milk Foam Study',sub:'Lo-fi Rhodes ấm áp · 68 BPM',ms:1750,chords:[[261.63,329.63,392.00,493.88,587.33],[220.00,261.63,329.63,392.00,493.88],[174.61,220.00,261.63,329.63,392.00],[196.00,246.94,293.66,329.63,440.00]]},
 {name:'Rainy Lesson Prep',sub:'Piano chiều mưa nhẹ · 64 BPM',ms:1880,chords:[[220.00,261.63,329.63,493.88],[146.83,220.00,261.63,329.63],[196.00,246.94,293.66,349.23],[261.63,329.63,392.00,493.88]]},
 {name:'Sage Tea Afternoon',sub:'Hợp âm Jazz dịu mắt · 72 BPM',ms:1660,chords:[[311.13,392.00,466.16,587.33],[261.63,311.13,392.00,466.16],[207.65,261.63,311.13,392.00],[233.08,293.66,349.23,392.00]]}
];
const cozyPlayer={
 ctx:null, master:null, timer:null, noise:null, playing:false, index:0, step:0, volume:0.42,
 angle:0, omega:0, raf:0, lastTs:0,
 spinTick(ts){
  if(!this.lastTs)this.lastTs=ts;
  const dt=Math.min(0.05,(ts-this.lastTs)/1000);
  this.lastTs=ts;
  const target=this.playing?46:0;
  if(this.playing)this.omega+=(target-this.omega)*Math.min(1,dt*2.4);
  else this.omega*=Math.pow(0.16,dt);
  this.angle=(this.angle+this.omega*dt)%360;
  const rot='rotate('+this.angle.toFixed(2)+'deg)';
  const d=$('#vinylDisc'), m=$('#miniDisc');
  if(d)d.style.transform=rot;
  if(m)m.style.transform=rot;
  if(this.playing||this.omega>0.25){this.raf=requestAnimationFrame(t=>this.spinTick(t));}
  else{this.omega=0;this.raf=0;this.lastTs=0;}
 },
 kickSpin(){
  if(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)return;
  if(!this.raf){this.lastTs=0;this.raf=requestAnimationFrame(t=>this.spinTick(t));}
 },
 ensure(){
  if(this.ctx)return true;
  const AC=window.AudioContext||window.webkitAudioContext;
  if(!AC)return false;
  this.ctx=new AC();
  this.master=this.ctx.createGain();
  this.master.gain.value=this.volume;
  const filter=this.ctx.createBiquadFilter();
  filter.type='lowpass';filter.frequency.value=920;filter.Q.value=0.7;
  filter.connect(this.master);this.master.connect(this.ctx.destination);
  this.filter=filter;
  return true;
 },
 playChord(){
  if(!this.playing||!this.ctx)return;
  const tr=cozyTracks[this.index], chord=tr.chords[this.step%tr.chords.length];
  this.step++;
  const now=this.ctx.currentTime, dur=tr.ms/1000;
  chord.forEach((freq,i)=>{
   const osc=this.ctx.createOscillator(), g=this.ctx.createGain();
   osc.type=i%2===0?'sine':'triangle';
   osc.frequency.setValueAtTime(freq,now);
   osc.detune.setValueAtTime((i%2===0?3:-3),now);
   const start=now+i*0.045;
   g.gain.setValueAtTime(0.0001,start);
   g.gain.linearRampToValueAtTime(0.055/Math.max(1,chord.length/3),start+0.12);
   g.gain.exponentialRampToValueAtTime(0.0008,start+dur*1.08);
   osc.connect(g);g.connect(this.filter);
   osc.start(start);osc.stop(start+dur*1.12);
  });
 },
 startCrackle(){
  if(!this.ctx||this.noise)return;
  const len=this.ctx.sampleRate*2, buf=this.ctx.createBuffer(1,len,this.ctx.sampleRate), d=buf.getChannelData(0);
  for(let i=0;i<len;i++)d[i]=(Math.random()*2-1)*(Math.random()<0.0035?0.16:0.012);
  const src=this.ctx.createBufferSource();src.buffer=buf;src.loop=true;
  const hp=this.ctx.createBiquadFilter();hp.type='bandpass';hp.frequency.value=2200;
  const g=this.ctx.createGain();g.gain.value=0.05;
  src.connect(hp);hp.connect(g);g.connect(this.master);
  src.start();this.noise=src;
 },
 stopCrackle(){if(this.noise){try{this.noise.stop();}catch{}this.noise=null;}},
 async start(){
  if(!this.ensure())return;
  if(this.ctx.state==='suspended')await this.ctx.resume();
  this.playing=true;
  this.startCrackle();
  clearInterval(this.timer);
  this.playChord();
  this.timer=setInterval(()=>this.playChord(),cozyTracks[this.index].ms);
  this.syncUI();
  this.kickSpin();
 },
 pause(){
  this.playing=false;
  clearInterval(this.timer);this.timer=null;
  this.stopCrackle();
  this.syncUI();
  this.kickSpin();
 },
 toggle(){if(this.playing)this.pause();else this.start();},
 next(){
  this.index=(this.index+1)%cozyTracks.length;this.step=0;
  this.omega=Math.max(this.omega,16);
  if(this.playing)this.start();else{this.syncUI();this.kickSpin();}
 },
 setVol(v){
  this.volume=Math.max(0,Math.min(1,Number(v)));
  if(this.master&&this.ctx)this.master.gain.setTargetAtTime(this.volume,this.ctx.currentTime,0.04);
 },
 syncUI(){
  const tr=cozyTracks[this.index], cardEl=$('#vinylCard');
  if(cardEl){
   cardEl.classList.toggle('playing',this.playing);
   const st=$('#vinylState');if(st)st.textContent=this.playing?'Đang phát':'Tạm dừng';
   const nm=$('#vinylTitle');if(nm)nm.textContent=tr.name;
   const sb=$('#vinylSub');if(sb)sb.textContent=tr.sub;
   const btn=$('#vinylBtn');if(btn)btn.textContent=this.playing?'Tạm dừng':'Phát nhạc chill';
   const d=$('#vinylDisc');if(d)d.style.transform='rotate('+this.angle.toFixed(2)+'deg)';
  }
  renderMiniVinyl();
 }
};
const tonearmSvg='<svg class="tonearm" viewBox="0 0 48 92" fill="none" aria-hidden="true"><circle cx="37" cy="11" r="7.5" fill="#686158" stroke="#FFF9F0" stroke-width="2.2"/><path d="M37 15 30 56 18 74" stroke="#4D453D" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/><rect x="11" y="70" width="10" height="14" rx="2.5" transform="rotate(28 16 77)" fill="#B85B3E"/></svg>';
function vinylCardHtml(){
 const tr=cozyTracks[cozyPlayer.index];
 return '<section id="vinylCard" class="vinylcard '+(cozyPlayer.playing?'playing':'')+'"><div class="vinylmeta"><span class="vinylpill"><i></i><span id="vinylState">'+(cozyPlayer.playing?'Đang phát':'Tạm dừng')+'</span></span><h3 id="vinylTitle" class="vinyltitle">'+esc(tr.name)+'</h3><p id="vinylSub" class="vinylsub">'+esc(tr.sub)+'</p><div class="vinylctrls"><button id="vinylBtn" type="button" class="btn" data-act="vinyltoggle">'+(cozyPlayer.playing?'Tạm dừng':'Phát nhạc chill')+'</button><button type="button" class="outline" data-act="vinylnext">Đổi bài</button></div><div class="vinylvol"><small class="sub">Âm lượng</small><input id="vinylVol" type="range" min="0" max="1" step="0.02" aria-label="Âm lượng nhạc nền" value="'+cozyPlayer.volume+'"></div></div><div class="vinylstage"><div id="vinylDisc" class="vinyl" style="transform:rotate('+cozyPlayer.angle.toFixed(2)+'deg)" aria-hidden="true"></div>'+tonearmSvg+'</div></section>';
}
function renderMiniVinyl(){
 const host=$('#vinylMini');if(!host)return;
 const tr=cozyTracks[cozyPlayer.index];
 host.innerHTML='<div class="miniplayer '+(cozyPlayer.playing?'playing':'')+'"><span id="miniDisc" class="minidisc" style="transform:rotate('+cozyPlayer.angle.toFixed(2)+'deg)" aria-hidden="true"></span><div class="minitxt"><strong>'+esc(tr.name)+'</strong><small>'+(cozyPlayer.playing?'Đang phát nhạc chill':'Nhạc nền tạm dừng')+'</small></div><button type="button" class="tinybtn" data-act="vinyltoggle" aria-label="'+(cozyPlayer.playing?'Tạm dừng nhạc':'Phát nhạc chill')+'">'+(cozyPlayer.playing?'Dừng':'Phát')+'</button><button type="button" class="tinybtn" data-act="vinylnext" title="Đổi bài" aria-label="Đổi bài">›</button></div>';
}
const viDayKey=ts=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Ho_Chi_Minh'}).format(new Date(ts));
function groupByDay(list){
 const map=new Map();
 for(const s of list){const k=viDayKey(s.start);if(!map.has(k))map.set(k,{key:k,ts:s.start,items:[]});map.get(k).items.push(s);}
 return [...map.values()].map(g=>'<div class="daygroup"><div class="daygroup-head"><strong>'+esc(vi(g.ts,{weekday:'long',day:'2-digit',month:'2-digit'}))+'</strong>'+badge(g.items.length+' ca')+'</div>'+g.items.map(slot).join('')+'</div>').join('');
}
function greetingByHour(){
 const h=Number(vi(Date.now(),{hour:'2-digit',hourCycle:'h23'}));
 return h<12?'Chào buổi sáng':h<18?'Chào buổi chiều':'Chào buổi tối';
}
function dashboard(){
const near=weekAhead(),missing=near.filter(s=>!rec('plan',s.id)),unlogged=past().filter(s=>!rec('review',s.id)),left=openTasks();
const drafts=recs('lesson').filter(r=>r.data.status==='draft');
const stats=[
 ['Buổi trong 7 ngày',near.length,'cal','mint','week'],
 ['Chưa có kế hoạch',missing.length,'note','gold','unplanned'],
 ['Chờ ghi nhận',unlogged.length,'time','sky','pending'],
 ['Cần tiếp tục',left.length,'flag','peach','carry']
];
const recent=[...db.records].filter(r=>['lesson','template','path','plan'].includes(r.kind)).slice(0,5);
const helloName=authState.user?.displayName||authState.user?.email?.split('@')[0]||'Alden';
const nextNeedPlan=missing.find(s=>s.start<=Date.now()+48*3600000)||missing[0];
let focusTitle='Bắt đầu góc soạn bài hôm nay', focusDesc='Tạo một giáo án mới hoặc chuẩn bị lộ trình để sẵn sàng cho tuần dạy.', focusBtn=button('Tạo giáo án mới','newlesson','','btn','plus'), focusIcon='book', focusColor='mint';
if(nextNeedPlan){
 const fp=person(nextNeedPlan.personId)||{name:'Học viên'};
 focusTitle='Chuẩn bị buổi học với '+fp.name;
 focusDesc=day(nextNeedPlan.start)+' · '+hour(nextNeedPlan.start)+' – '+hour(nextNeedPlan.end)+' · Chưa gắn giáo án cho buổi này.';
 focusBtn=button('Chuẩn bị buổi học','session',nextNeedPlan.id,'btn','pen');
 focusIcon='cal';focusColor='gold';
}else if(drafts[0]){
 focusTitle='Tiếp tục bản nháp: '+drafts[0].data.title;
 focusDesc='Giáo án đang soạn dở. Bạn có thể hoàn thiện các hoạt động và lưu sẵn sàng.';
 focusBtn=button('Tiếp tục soạn bài','editlesson',drafts[0].id,'btn','pen');
 focusIcon='note';focusColor='peach';
}else if(unlogged[0]){
 const up=person(unlogged[0].personId)||{name:'Học viên'};
 focusTitle='Ghi nhận sau buổi học với '+up.name;
 focusDesc=day(unlogged[0].start)+' · '+hour(unlogged[0].start)+' · Lưu kết quả để AI gợi ý buổi tiếp theo chính xác hơn.';
 focusBtn=button('Ghi nhận buổi học','session',unlogged[0].id,'btn','check');
 focusIcon='time';focusColor='sky';
}
const workInProgress=[
 ...drafts.slice(0,3).map(r=>'<button class="rowlink"'+act('editlesson',r.id)+'><span>'+esc(r.data.title)+'</span>'+badge('Bản nháp','pending')+'</button>'),
 ...left.slice(0,3).map(x=>'<button class="rowlink"'+act('session',x.id)+'><span>'+esc(x.title)+'</span>'+badge('Cần tiếp tục','warn')+'</button>')
].join('');
const openBookMotif='<svg class="cozymotif" viewBox="0 0 140 90" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M16 74c0-30 24-54 54-54s54 24 54 54" stroke-dasharray="3 4"/><path d="M36 66q17-6 34 3 17-9 34-3V32q-17-6-34 3-17-9-34-3z"/><path d="M70 35v34"/></svg>';
return '<section class="cozyhead"><div><div class="cozydate">'+ico('cal')+'<span>'+esc(full(Date.now()))+'</span></div><h1 class="cozygreet">'+greetingByHour()+', '+esc(helloName)+'</h1><p class="cozysub">Bạn có <b>'+near.length+' buổi dạy</b> trong 7 ngày tới'+(db.source==='tutorflow'?' · Đã đồng bộ từ TutorFlow':'')+'.</p></div>'+openBookMotif+'</section>'
+'<div class="cozyrow"><section class="focuscard"><div class="focusleft">'+tile(focusIcon,focusColor)+'<div><div class="focuslabel">Nên làm tiếp theo</div><h2>'+esc(focusTitle)+'</h2><p>'+esc(focusDesc)+'</p></div></div><div>'+focusBtn+'</div></section>'+vinylCardHtml()+'</div>'
+'<div class="stats">'+stats.map(([label,n,i,c,id])=>'<button class="stat"'+act('sessiontab',id)+'>'+tile(i,c)+'<div class="statmeta"><strong>'+n+'</strong><label>'+label+'</label></div></button>').join('')+'</div>'
+'<div class="dashcols"><div class="stack">'+card('Buổi dạy sắp tới theo ngày','cal',upcoming().length?groupByDay(upcoming().slice(0,6)):empty('Chưa có buổi sắp tới','Khi có lịch mới từ TutorFlow, các buổi dạy sẽ hiện tại đây.'),button('Xem lịch tuần','sessiontab','weekgrid','textbtn'))+card('Nội dung gần đây','book',recent.length?recent.map(r=>'<button class="rowlink"'+act('openrecord',r.kind+'|'+r.id)+'><span>'+esc(r.data.title)+'</span>'+badge(r.kind==='lesson'?'Giáo án':r.kind==='path'?'Chương trình của học viên':r.kind==='template'?'Chương trình mẫu':'Kế hoạch')+'</button>').join(''):'<div class="quiet">Giáo án, chương trình và kế hoạch bạn vừa lưu sẽ xuất hiện ở đây.</div>')+'</div><div class="stack">'+card('Công việc đang làm dở','flag',workInProgress||'<div class="quiet">Hiện chưa có bản nháp hoặc hoạt động dạy dở nào.</div>')+card('Thao tác nhanh','layers',quick('Tạo chương trình bằng AI','spark','mint','aiprogram')+quick('Tạo chương trình mẫu','path','sky','newtemplate')+quick('Tạo giáo án mới','book','lilac','newlesson'))+card('Đề xuất đã lưu','spark',savedSuggestions(3))+'</div></div>';}
function tutorflowConnection(){
 const ok=db?.source==='tutorflow', err=db?.source==='error';
 const statusHtml=ok
  ?'<p><b>Đã kết nối TutorFlow (chỉ đọc)</b></p><p>Đang đồng bộ <b>'+db.people.length+' học viên</b> và <b>'+db.sessions.length+' buổi học</b> từ TutorFlow. Giáo án, kế hoạch và ghi nhận vẫn được lưu riêng trong Alden Path theo từng tài khoản.</p>'
  :err?'<p><b>Chưa đọc được dữ liệu TutorFlow</b></p><p class="err">'+esc(db.tutorflowError||'Lỗi kết nối TutorFlow.')+'</p>'
  :'<p><b>Chưa kết nối TutorFlow</b></p><p>Khi kết nối nguồn TutorFlow, danh sách học viên và lịch dạy sẽ hiển thị tại đây ở chế độ chỉ đọc. Giáo án, kế hoạch và ghi nhận được lưu riêng trong Alden Path.</p>';
 return pagehead('Kết nối TutorFlow','Nguồn học viên, nhóm và buổi học.')+'<div class="split">'+card('Trạng thái kết nối','plug',statusHtml)+card('Nguyên tắc đồng bộ chỉ đọc','note','<ul class="biglist"><li>Alden Path chỉ đọc danh sách học viên và lịch buổi dạy từ TutorFlow.</li><li>Không bao giờ ghi, sửa hay xóa dữ liệu ngược lại vào TutorFlow.</li><li>Giáo án, lộ trình, kế hoạch và ghi nhận sau buổi học được lưu riêng trong Alden Path.</li></ul>')+'</div>';
}
function connection(){
 const s=db.storage||{backend:"d1",files:"r2"};
 const count=Object.fromEntries(["lesson","activity","resource","template","path","plan","review","suggestion"].map(k=>[k,recs(k).length]));
 return tutorflowConnection()+'<div style="margin-top:18px">'+card('Lưu trữ & sao lưu','folder',
 '<p><b>'+esc(s.backend==="firestore"?"Cloud Firestore (Đang kết nối)":s.firebaseConfigured?"D1 / Cục bộ (Firebase đã cấu hình, chưa kích hoạt)":"D1 · Firebase chưa kích hoạt")+'</b></p>'+
 (s.projectId?'<p>Project ID: <code>'+esc(s.projectId)+'</code></p>':'<p class="sub">Chưa cấu hình dự án Firebase riêng của Alden Path.</p>')+
 '<p>Tệp từ 300 KB trở xuống được đồng bộ đám mây cùng tài khoản; tệp lớn hơn lưu cục bộ trên máy chủ hiện tại (trừ khi cấu hình R2). Bản JSON chứa dữ liệu và thông tin tệp.</p>'+
 '<button type="button" class="btn" data-act="backup">Tải bản sao lưu JSON</button>'+
 '<p class="sub">Giáo án '+count.lesson+' · Hoạt động '+count.activity+' · Tài liệu '+count.resource+' · Chương trình mẫu '+count.template+' · Chương trình của học viên '+count.path+' · Kế hoạch '+count.plan+' · Ghi nhận '+count.review+' · Đề xuất AI '+count.suggestion+'</p>'+
 recs("resource").filter(r=>r.data.fileId).map(r=>'<p>'+resourceLink(r)+'</p>').join('')+
 '<p class="notice">Site riêng tư dùng kiểm soát truy cập của ChatGPT bên ngoài ứng dụng. Máy chủ kiểm tra quyền chủ sở hữu cho API dữ liệu, sao lưu, AI và tệp.</p>')+'</div>';
}
function peopleList(){
 const q=fold(searchText);
 const rows=db.people.filter(p=>!q||fold(p.name+' '+p.goal).includes(q));
 return pagehead('Học viên','Danh sách học viên và nhóm từ TutorFlow.')
 +(db.people.length?'<div class="toolbar"><input id="peopleSearch" aria-label="Tìm học viên" placeholder="Tìm tên học viên hoặc mục tiêu…" value="'+esc(searchText)+'"></div>':'')
 +(rows.length?'<div class="gridlist">'+rows.map(p=>{
  const pPaths=recs('path').filter(r=>r.data.personId===p.id);
  const doneCount=past().filter(s=>s.personId===p.id).length;
  const upCount=upcoming().filter(s=>s.personId===p.id).length;
  const pg=pPaths[0]?pathProgress(pPaths[0].data):null;
  const pgHtml=pg?(pg.hasStructure
   ?'<div class="pbox"><div class="pbar"><span style="width:'+pg.pct+'%"></span></div><small class="sub">Chương trình: '+pg.pct+'% ('+pg.done+'/'+pg.total+' buổi xong'+(pg.review?' · '+pg.review+' cần ôn':'')+')</small></div>'
   :'<div class="pbox"><small class="sub">Chương trình chưa chia buổi dự kiến · '+doneCount+' buổi đã dạy</small></div>'):'';
  return '<article class="itemcard">'+tile('users',p.color)+'<h3>'+esc(p.name)+'</h3><div class="badges">'+badge(p.type)+badge(doneCount+' đã dạy')+badge(upCount+' sắp tới')+'</div><p class="sub">'+esc(p.goal||'Chưa có mục tiêu')+'</p>'+pgHtml+button('Xem hồ sơ dạy học','person',p.id,'outline')+'</article>';
 }).join('')+'</div>':'<div class="card">'+empty(db.people.length?'Không tìm thấy học viên phù hợp':'Chưa có học viên nào',db.people.length?'Thử từ khóa tìm kiếm khác.':'Chưa kết nối nguồn dữ liệu TutorFlow hoặc chưa có học viên được đồng bộ.')+'</div>');
}
function showPerson(id){
 const p=person(id);if(!p)return;
 const paths=recs('path').filter(r=>r.data.personId===id),history=past().filter(s=>s.personId===id),nexts=upcoming().filter(s=>s.personId===id);
 const structured=paths.map(r=>({r,pg:pathProgress(r.data)})).filter(x=>x.pg.hasStructure);
 const avgPct=structured.length?Math.round(structured.reduce((a,x)=>a+x.pg.pct,0)/structured.length):null;
 modal(p.name,'<p>'+badge(p.type)+' '+esc(p.goal)+'</p>'
  +'<div class="miniStats"><div><b>'+history.length+'</b><small>Đã dạy (lịch)</small></div><div><b>'+nexts.length+'</b><small>Sắp tới</small></div><div><b>'+(avgPct!==null?avgPct+'%':'—')+'</b><small>Nội dung xong</small></div></div>'
  +'<div class="subhead"><h3>Chương trình của học viên</h3>'+button('Áp dụng chương trình mẫu','assign','@'+id,'outline','plus')+'</div>'
  +paths.map(r=>{const pg=pathProgress(r.data);return '<div style="margin:8px 0">'+button(r.data.title+(pg.hasStructure?' · '+pg.pct+'% ('+pg.done+'/'+pg.total+' buổi)':' · Chưa chia buổi'),'editpath',r.id)+(pg.hasStructure?'<div class="pbar" style="margin-top:6px"><span style="width:'+pg.pct+'%"></span></div>':'')+'</div>';}).join('')
  +(paths.length?'':'<p class="quiet">Chưa có chương trình riêng.</p>')
  +'<h3>Lịch sử buổi học</h3>'+(history.length?history.slice(0,8).map(slot).join(''):'<p class="quiet">Chưa có buổi học đã qua.</p>'));
}
function renderWeekGrid(){
 const now=Date.now(), todayKey=viDayKey(now);
 const todayStart=Date.parse(todayKey+'T00:00:00+07:00');
 const wd=(new Date(todayStart+7*3600000).getUTCDay()+6)%7;
 const monStart=todayStart-(wd-weekOffset*7)*86400000;
 const days=Array.from({length:7},(_,i)=>monStart+i*86400000);
 const byDay=new Map(days.map(ts=>[viDayKey(ts),[]]));
 for(const s of db.sessions){const k=viDayKey(s.start);if(byDay.has(k))byDay.get(k).push(s);}
 const weekSessions=days.flatMap(ts=>byDay.get(viDayKey(ts)));
 const plannedCount=weekSessions.filter(s=>rec('plan',s.id)).length;
 const reviewedCount=weekSessions.filter(s=>rec('review',s.id)).length;
 const rangeLabel=day(days[0])+' – '+day(days[6]);
 const cols=days.map(ts=>{
  const k=viDayKey(ts), items=byDay.get(k), isToday=k===todayKey;
  const label=vi(ts,{weekday:'long'});
  const rows=items.length?items.map(s=>{
   const p=person(s.personId)||{name:'Học viên',goal:''}, pl=rec('plan',s.id), rv=rec('review',s.id);
   const cls=rv?'reviewed':pl?'planned':'';
   const st=s.end<=now?(rv?'✓ Đã ghi nhận':'Chờ cập nhật'):(pl?'✓ Đã lên kế hoạch':'Chưa có kế hoạch');
   return '<button type="button" class="dayslot '+cls+'"'+act('session',s.id)+'><div class="dayslot-top"><span>'+hour(s.start)+' – '+hour(s.end)+'</span>'+badge(st,pl||rv?'':'pending')+'</div><strong>'+esc(p.name)+'</strong><small>'+esc(p.goal||'Buổi học')+'</small></button>';
  }).join(''):'<div class="quiet" style="text-align:center;padding:12px 4px">Trống lịch</div>';
  return '<section class="daycol '+(isToday?'today':'')+'"><div class="daycol-head"><div><strong>'+esc(label)+(isToday?' · Hôm nay':'')+'</strong><small>'+day(ts)+'</small></div>'+badge(items.length+' ca',items.length?'':'pending')+'</div><div class="daylist">'+rows+'</div></section>';
 }).join('');
 return '<div class="weekbar"><div class="actions">'+button('‹ Tuần trước','weekprev','','outline')+button(weekOffset===0?'Tuần hiện tại ('+rangeLabel+')':'Về tuần này ('+rangeLabel+')','weeknow','','outline')+button('Tuần sau ›','weeknext','','outline')+'</div><div class="badges">'+badge('Ca tuần này: '+weekSessions.length)+badge('Đã lên kế hoạch: '+plannedCount+'/'+weekSessions.length)+badge('Đã ghi nhận: '+reviewedCount+'/'+weekSessions.length)+'</div></div><div class="weekgrid">'+cols+'</div>';
}
function sessionList(){
 const list=sessionTab==='week'?weekAhead():sessionTab==='unplanned'?weekAhead().filter(s=>!rec('plan',s.id)):sessionTab==='pending'?past().filter(s=>!rec('review',s.id)):sessionTab==='past'?past():sessionTab==='carry'?db.sessions.filter(s=>openTasks().some(t=>t.id===s.id)):upcoming();
 const body=sessionTab==='weekgrid'?renderWeekGrid():card('Danh sách buổi học theo ngày','cal',list.length?groupByDay(list):empty('Không có buổi nào trong mục này'));
 return pagehead('Buổi học','Lịch buổi dạy chia theo từng ngày theo giờ Việt Nam. Mở một buổi để lên kế hoạch hoặc ghi nhận kết quả.')+tabs({weekgrid:'Lịch tuần',next:'Sắp tới',week:'7 ngày tới',unplanned:'Chưa có kế hoạch',past:'Đã dạy',pending:'Chờ cập nhật',carry:'Cần tiếp tục'},sessionTab,'sessiontab')+body;
}
function toggleNav(){document.body.classList.toggle('navopen');syncNav(false);}
window.addEventListener('resize',()=>{if(db){syncNav(false);syncTabs(null);}});
$('#brand').innerHTML='<span class="mark">'+ico('brand')+'</span>Alden Path';
$('#crumbicon').innerHTML=ico('panel');$('#menu').innerHTML=ico('menu');$('#close').innerHTML=ico('close');$('#menu').onclick=toggleNav;$('#shade').hidden=false;$('#shade').onclick=toggleNav;$('#source').onclick=()=>go('connection');$('#close').onclick=close;
window.addEventListener('hashchange',()=>{if(db){close();render();window.scrollTo(0,0);}});
window.addEventListener('keydown',e=>{if(e.key==='Escape')document.body.classList.remove('navopen');});
const googleIcon='<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.4h6.5a5.6 5.6 0 0 1-2.4 3.7v3.1h3.9c2.3-2.1 3.5-5.2 3.5-8.9z"/><path fill="#34A853" d="M12 24c3.2 0 6-1.1 8-3l-3.9-3.1c-1.1.7-2.5 1.2-4.1 1.2-3.1 0-5.8-2.1-6.8-5H1.2v3.1A12 12 0 0 0 12 24z"/><path fill="#FBBC05" d="M5.2 14.1a7.2 7.2 0 0 1 0-4.2V6.8H1.2a12 12 0 0 0 0 10.4l4-3.1z"/><path fill="#EA4335" d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4A11.9 11.9 0 0 0 12 0 12 12 0 0 0 1.2 6.8l4 3.1c1-2.9 3.7-5.1 6.8-5.1z"/></svg>';
function authErrorText(e){
  const code=e?.code||'';
  if(code==='auth/invalid-credential'||code==='auth/wrong-password'||code==='auth/user-not-found')return 'Email hoặc mật khẩu chưa đúng.';
  if(code==='auth/email-already-in-use')return 'Email này đã được đăng ký. Hãy chuyển sang tab Đăng nhập.';
  if(code==='auth/weak-password')return 'Mật khẩu cần ít nhất 6 ký tự.';
  if(code==='auth/invalid-email')return 'Địa chỉ email chưa hợp lệ.';
  if(code==='auth/popup-closed-by-user')return 'Bạn đã đóng cửa sổ đăng nhập Google.';
  if(code==='auth/unauthorized-domain')return 'Tên miền hiện tại chưa được thêm vào Authorized domains trong Firebase Authentication.';
  if(code==='auth/operation-not-allowed')return 'Phương thức đăng nhập này chưa được bật trong Firebase Console → Authentication → Sign-in method.';
  return e?.message||'Không thể đăng nhập. Vui lòng thử lại.';
}
function syncProfile(user){
  const name=user?.displayName||(user?.email?user.email.split('@')[0]:'Alden');
  const meta=user?.email||'Không gian giáo viên';
  $('#profileName').textContent=name;
  $('#profileMeta').textContent=meta;
  const av=$('#profileAvatar');
  if(user?.photoURL){av.innerHTML='<img src="'+esc(user.photoURL)+'" alt="">';}
  else{av.textContent=(name[0]||'A').toUpperCase();}
  $('#logoutBtn').hidden=!user;
}
function showApp(user){
  $('#authscreen').hidden=true;
  $('.shell').hidden=false;
  syncProfile(user);
  init();
}
function renderAuthScreen(){
  $('.shell').hidden=true;
  const el=$('#authscreen');
  el.hidden=false;
  const reg=authTab==='register';
  el.innerHTML='<section class="authcard"><div class="authbrand"><span class="mark">'+ico('brand')+'</span>Alden Path</div>'
    +'<h1>'+(reg?'Tạo tài khoản mới':'Đăng nhập không gian dạy học')+'</h1>'
    +'<p class="sub">Mỗi tài khoản lưu trữ giáo án, lộ trình và ghi nhận buổi học riêng biệt.</p>'
    +'<div class="tabs"><button type="button" id="tabLogin" class="'+(!reg?'active':'')+'">Đăng nhập</button><button type="button" id="tabReg" class="'+(reg?'active':'')+'">Tạo tài khoản</button></div>'
    +(!authState.configured?'<div class="notice">Chưa cấu hình <code>FIREBASE_WEB_API_KEY</code> trong <code>.env</code> để kích hoạt đăng nhập Email &amp; Google trên Firebase.</div>':'')
    +'<form class="authform" id="loginForm">'
    +(reg?'<label class="field"><span>Tên hiển thị</span><input name="name" placeholder="Ví dụ: Cô Lan" autocomplete="name"></label>':'')
    +'<label class="field"><span>Email</span><input type="email" name="email" required placeholder="ten@gmail.com" autocomplete="email"></label>'
    +'<label class="field"><span>Mật khẩu</span><input type="password" name="password" required minlength="6" placeholder="Ít nhất 6 ký tự" autocomplete="'+(reg?'new-password':'current-password')+'"></label>'
    +'<div id="authErr" class="formerror" role="alert"></div>'
    +'<button type="submit" class="btn" '+(!authState.configured?'disabled':'')+'>'+(reg?'Tạo tài khoản':'Đăng nhập')+'</button>'
    +'</form>'
    +(!reg&&authState.configured?'<div class="authlinks"><button type="button" id="forgotBtn" class="textbtn">Quên mật khẩu?</button></div>':'')
    +'<div class="authsep"><span>hoặc</span></div>'
    +'<button type="button" id="googleBtn" class="googlebtn" '+(!authState.configured?'disabled':'')+'>'+googleIcon+'<span>Tiếp tục với Google</span></button>'
    +(!authState.configured&&authState.localPreview?'<div style="margin-top:14px;text-align:center"><button type="button" id="guestBtn" class="textbtn">Dùng thử cục bộ (chưa đăng nhập)</button></div>':'')
    +'</section>';
  $('#tabLogin').onclick=()=>{authTab='login';renderAuthScreen();};
  $('#tabReg').onclick=()=>{authTab='register';renderAuthScreen();};
  const showAuthErr=(msg,ok=false)=>{const b=$('#authErr');b.className=ok?'formerror notice':'formerror err';b.textContent=msg;};
  $('#loginForm').onsubmit=async e=>{
    e.preventDefault();if(!authState.sdk)return;
    const f=e.target, email=f.email.value.trim(), pass=f.password.value, name=f.name?.value.trim()||'';
    const btn=f.querySelector('button[type="submit"]');btn.disabled=true;
    try{
      if(reg){
        const cred=await authState.sdk.createUserWithEmailAndPassword(authState.sdk.auth,email,pass);
        if(name)await authState.sdk.updateProfile(cred.user,{displayName:name});
      }else{
        await authState.sdk.signInWithEmailAndPassword(authState.sdk.auth,email,pass);
      }
    }catch(err){showAuthErr(authErrorText(err));btn.disabled=false;}
  };
  if($('#forgotBtn'))$('#forgotBtn').onclick=async()=>{
    const email=$('#loginForm').email.value.trim();
    if(!email){showAuthErr('Hãy nhập email của bạn ở ô phía trên trước khi đặt lại mật khẩu.');return;}
    try{await authState.sdk.sendPasswordResetEmail(authState.sdk.auth,email);showAuthErr('Đã gửi email đặt lại mật khẩu tới '+email+'.',true);}
    catch(err){showAuthErr(authErrorText(err));}
  };
  $('#googleBtn').onclick=async()=>{
    if(!authState.sdk)return;
    const btn=$('#googleBtn');btn.disabled=true;
    try{await authState.sdk.signInWithPopup(authState.sdk.auth,new authState.sdk.GoogleAuthProvider());}
    catch(err){showAuthErr(authErrorText(err));btn.disabled=false;}
  };
  if($('#guestBtn'))$('#guestBtn').onclick=()=>showApp(null);
}
async function boot(){
  try{
    const cfg=await fetch('/api/auth/config').then(r=>r.json());
    authState.configured=!!cfg.configured;
    authState.localPreview=!!cfg.localPreview;
    if(!cfg.configured){renderAuthScreen();return;}
    const [{initializeApp},authMod]=await Promise.all([
      import('https://www.gstatic.com/firebasejs/11.6.0/firebase-app.js'),
      import('https://www.gstatic.com/firebasejs/11.6.0/firebase-auth.js')
    ]);
    const app=initializeApp({apiKey:cfg.apiKey,authDomain:cfg.authDomain,projectId:cfg.projectId});
    const auth=authMod.getAuth(app);
    authState.sdk={...authMod,auth};
    authState.signOut=()=>authMod.signOut(auth);
    authMod.onAuthStateChanged(auth,user=>{
      authState.user=user||null;
      authState.getToken=user?()=>user.getIdToken():null;
      if(user)showApp(user);
      else renderAuthScreen();
    });
  }catch(e){
    renderAuthScreen();
    const b=$('#authErr');if(b){b.className='formerror err';b.textContent=e.message||'Không thể khởi tạo đăng nhập.';}
  }
}