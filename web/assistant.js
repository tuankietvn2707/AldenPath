const modes={create:'Tạo giáo án mới',evaluate:'Đánh giá giáo án / lộ trình',next:'Đề xuất buổi tiếp theo',progress:'Đánh giá quá trình học tập',roadmap:'Theo dõi lộ trình học viên',organize:'Sắp xếp ghi chú'};
function savedSuggestions(limit=100){const saved=recs('suggestion').filter(r=>r.data.status!=='ignored').slice(0,limit);return saved.length?saved.map(r=>'<button class="rowlink"'+act('openrecord','suggestion|'+r.id)+'>'+esc(r.data.title)+' '+badge(r.data.status==='accepted'?'Đã chấp nhận':'Bản nháp')+'</button>').join(''):'<div class="quiet">Chưa có đề xuất nào được lưu.</div>';}
function aiPage(){
 const icons=['book','check','cal','flag','path','note'];
 const p=db.aiProviders||{};
 const pills=[['Gemini',p.gemini],['ChatGPT (OpenAI)',p.openai],['Claude (Anthropic)',p.claude]].map(([n,on])=>badge(n+(on?' · Sẵn sàng':' · Chưa đặt key'),on?'':'pending')).join(' ');
 return pagehead('Trợ lý AI','Tạo bản nháp giáo án, đánh giá tiến độ và theo dõi lộ trình từ dữ liệu thực tế.')
  +'<div class="card" style="margin-bottom:18px;padding:16px 20px"><div class="flex" style="justify-content:space-between"><div><strong>Hệ thống AI dự phòng chéo</strong><p class="sub" style="margin:4px 0 0">Khi một AI gặp quá tải hoặc hết hạn mức, máy chủ sẽ tự động chuyển sang AI còn lại.</p></div><div class="badges">'+pills+'</div></div></div>'
  +'<div class="split">'+card('Tác vụ','spark',Object.entries(modes).map(([k,t],i)=>quick(t,icons[i],['mint','gold','sky','lilac','mint','peach'][i],'aimode',k)).join(''))+card('Đề xuất đã lưu','note',savedSuggestions())+'</div>';
}
function aiForm(mode,sessionId=''){editor=null;const s=sess(sessionId);let body='';
if(mode==='create')body=grid(mapFields({},[['title','Tên bài / chủ đề'],['book','Sách, unit, trang'],['audience','Đối tượng'],['level','Trình độ'],['duration','Thời lượng (phút)','number'],['skill','Kỹ năng trọng tâm'],['goals','Mục tiêu','textarea'],['language','Yêu cầu ngôn ngữ Anh – Việt'],['notes','Hướng dẫn / trích đoạn tài liệu tự nhập','textarea',true]]));
if(mode==='evaluate'){const items=[...recs('lesson'),...recs('template'),...recs('path'),...recs('plan')];body=items.length?field('target','Chọn nội dung',{},'select',true,Object.fromEntries(items.map(r=>[r.kind+'|'+r.id,r.data.title]))):'<p class="notice">Hãy lưu một giáo án hoặc lộ trình để đánh giá.</p>';}
if(['next','progress','roadmap'].includes(mode))body=field('personId','Học viên / nhóm',{personId:s?.personId},'select',true,Object.fromEntries(db.people.map(p=>[p.id,p.name])))+'<p class="sub">'+(mode==='roadmap'?'Phân tích lộ trình riêng của học viên cùng lịch sử và lịch sắp tới từ TutorFlow.':'Dùng lộ trình riêng và tối đa 5 buổi gần nhất đã có kế hoạch hoặc ghi nhận. Nội dung tệp đính kèm không được gửi.')+'</p>';
if(mode==='organize')body=field('notes','Ghi chú cần sắp xếp',{},'textarea',true);
const p=db.aiProviders||{};const providerOpts={auto:'Tự động (Tự chuyển khi quá tải)'};if(p.gemini)providerOpts.gemini='Ưu tiên Gemini';if(p.openai)providerOpts.openai='Ưu tiên ChatGPT (OpenAI)';if(p.claude)providerOpts.claude='Ưu tiên Claude (Anthropic)';
modal(modes[mode],'<form id="aiform" data-mode="'+mode+'" data-session="'+esc(sessionId)+'">'+body+(db.ai?field('provider','Nguồn AI ưu tiên',{provider:'auto'},'select',true,providerOpts):'<p class="notice">AI chưa được cấu hình.</p>')+'<details class="bucket"><summary>Dữ liệu sẽ gửi</summary><div class="inside"><pre id="aiContext" class="report"></pre></div></details><div class="formerror" role="alert"></div><div class="formactions">'+button('Đóng','close')+'<button type="submit" class="btn" '+(!db.ai?'disabled':'')+'>'+ico('spark')+'Tạo bản nháp</button></div></form>');showContext();}
function teachingOnly(d){if(!d)return null;const omit=new Set(['id','sourceId','sourceVersion','sourceLessonId','pathId','resourceIds','personId','fileId','filename','url','statusInternal','sourceTemplate']);return JSON.parse(JSON.stringify(d,(key,value)=>omit.has(key)?undefined:value));}
function attachedTexts(ids=[]){return (ids||[]).map(id=>rec('resource',id)).filter(Boolean).slice(0,4).map(r=>({ten:r.data.title,banDoToanSach:(r.data.bookIndex||'').slice(0,8000),ghiChu:r.data.notes||'',noiDung:(r.data.extractedText||'').slice(0,4000)})).filter(x=>x.banDoToanSach||x.ghiChu||x.noiDung);}
function collectAI(f){const fields=getFields(f),mode=f.dataset.mode;if(mode==='evaluate'){const [k,id]=(fields.target||'').split('|'),d=rec(k,id)?.data;return {loai:k,noiDung:teachingOnly(d),resourceIds:d?.resourceIds||[],taiLieuLienQuan:attachedTexts(d?.resourceIds)};}if(['next','progress','roadmap'].includes(mode)){const id=fields.personId,anchor=sess(f.dataset.session);const limit=mode==='roadmap'?10:5;const history=past().filter(s=>s.personId===id&&(!anchor||anchor.personId!==id||s.start<=anchor.start)&&(rec('review',s.id)||rec('plan',s.id))).slice(0,limit);const resIds=new Set();recs('path').filter(r=>r.data.personId===id).forEach(r=>(r.data.resourceIds||[]).forEach(x=>resIds.add(x)));history.forEach(s=>(rec('plan',s.id)?.data.resourceIds||[]).forEach(x=>resIds.add(x)));const out={hocVien:person(id)?.name||'',mucTieuHocVien:person(id)?.goal||'',loTrinh:recs('path').filter(r=>r.data.personId===id).map(r=>({mucTieu:r.data.goals,trangThai:r.data.status,cacGiaiDoan:(r.data.stages||[]).map(stg=>({giaiDoan:stg.title,buoi:(stg.sessions||[]).map(ps=>({chuDe:ps.topic,tienDo:ps.progress}))})),cacBuoc:(r.data.steps||[]).map(x=>({chuDe:x.stage,bai:x.lesson?.title,ghiChu:x.notes,trangThai:x.status}))})),cacBuoiGanDay:history.map(s=>({ngay:day(s.start),keHoach:teachingOnly(rec('plan',s.id)?.data),ghiNhan:teachingOnly(rec('review',s.id)?.data)})),resourceIds:[...resIds],taiLieuLienQuan:attachedTexts([...resIds])};if(mode==='roadmap')out.buoiSapToi=upcoming().filter(s=>s.personId===id).slice(0,5).map(s=>({ngay:day(s.start),gio:hour(s.start)+' - '+hour(s.end),keHoach:teachingOnly(rec('plan',s.id)?.data)?.title||''}));return out;}return fields;}
function showContext(){const f=$('#aiform');if(f)$('#aiContext').textContent=JSON.stringify(collectAI(f),null,2);}
async function runAI(f){const mode=f.dataset.mode,provider=f.elements.provider?.value||'auto',context=collectAI(f);if(mode==='evaluate'&&!context.noiDung)throw Error('Chọn một giáo án hoặc lộ trình trước.');if(mode==='organize'&&!context.notes?.trim())throw Error('Hãy nhập ghi chú cần sắp xếp.');
const out=await request('/api/ai',apiJSON('POST',{mode,provider,context}));if(!f.isConnected)return;
if(mode==='create'){edit('lesson','',cleanLesson(out.lesson));toast('Đã tạo bản nháp'+(out.provider?' ('+out.provider+')':'')+'. Hãy kiểm tra trước khi lưu.');return;}
edit('suggestion','',{title:modes[mode]+(out.provider?' · '+out.provider:''),text:out.text,status:'draft',mode,sessionId:f.dataset.session||'',personId:f.elements.personId?.value||''});}
function openRecord(key){const [k,id]=key.split('|');if(k==='plan')showSession(id);else if(k==='lesson')viewLesson(id);else edit(k,id);}
function askDelete(key){const [k,id]=key.split('|'),r=rec(k,id);if(!r)return;modal('Xóa nội dung?',definition('Mục sẽ xóa',r.data.title)+(k==='resource'?'<p>Tài liệu này cũng sẽ ngừng mở được từ giáo án đang liên kết.</p>':'')+'<div class="formactions">'+button('Quay lại','close')+button('Xóa','confirmdelete',key,'outline danger')+'</div>');}
async function removeRecord(key){const [k,id]=key.split('|'),r=rec(k,id);await request('/api/records/'+k+'/'+encodeURIComponent(id),apiJSON('DELETE',{version:r.version}));await reload();close();render();toast('Đã xóa.');}
async function reextractBook(id){
  toast('Đang trích xuất lại toàn bộ văn bản từ tệp…');
  const res=await request('/api/resources/'+encodeURIComponent(id)+'/reextract',apiJSON('POST',{}));
  await reload();
  render();
  if($('#dialog').open)edit('resource',id);
  toast(res.extractNote||'Đã cập nhật nội dung trích xuất.');
}
let idxJob=null;
function readIdxLocal(id){try{const raw=localStorage.getItem('alden-idx-'+id);return raw?JSON.parse(raw):null;}catch{return null;}}
function saveIdxLocal(id,data){try{localStorage.setItem('alden-idx-'+id,JSON.stringify({savedAt:Date.now(),...data}));}catch{}}
function clearIdxLocal(id){try{localStorage.removeItem('alden-idx-'+id);}catch{}}
async function aiIndexBook(id){
  const r=rec('resource',id);if(!r)return;
  modal('AI đọc & phân tích chi tiết toàn sách',
    '<p><b>'+esc(r.data.title)+'</b></p><p class="sub">Đang kiểm tra cấu trúc sách và tiến trình đã lưu…</p><div class="formerror" role="alert"></div><div class="formactions">'+button('Đóng','close')+'</div>'
  );
  const plan=await request('/api/resources/'+encodeURIComponent(id)+'/index-plan',apiJSON('POST',{}));
  if(!$('#dialog').open)return;
  const local=readIdxLocal(id);
  const serverCompleted=plan.savedProgress?.completed||{};
  const localCompleted=(local&&local.mode===plan.mode&&local.totalBatches===plan.totalBatches&&local.completed)?local.completed:{};
  const mergedCompleted={...localCompleted,...serverCompleted};
  const doneCount=Object.keys(mergedCompleted).filter(k=>mergedCompleted[k]).length;
  const savedBanner=doneCount>0
    ?'<div class="notice"><div><strong>📌 Đã lưu tiến trình đọc dở: '+doneCount+'/'+plan.totalBatches+' đợt</strong><br><small>Bạn có thể tiếp tục ngay từ đợt kế tiếp mà không mất dữ liệu đã phân tích.</small></div></div>'
    :'';
  const defProvider=plan.savedProgress?.provider||local?.provider||'auto';
  idxJob={id,plan,provider:defProvider,completed:mergedCompleted,cursor:0};
  modal('AI đọc & phân tích chi tiết toàn sách',
    '<form id="aiindexform" data-id="'+esc(id)+'">'
    +'<p><b>'+esc(r.data.title)+'</b>'+(plan.pageCount?' · '+plan.pageCount+' trang':'')+' · Chia thành <b>'+plan.totalBatches+' đợt</b></p>'
    +savedBanner
    +'<p class="sub">Mỗi đợt đọc xong sẽ tự động lưu tiến trình lên máy chủ & thiết bị để có thể tiếp tục ngay nếu gặp sự cố mạng hoặc hết hạn mức AI.</p>'
    +'<label class="field wide"><span>Chọn AI phân tích</span><select name="provider">'+bookProviderOptionsHtml()+'</select></label>'
    +'<div class="formerror" role="alert"></div>'
    +'<div class="formactions"><div class="actions">'+button('Đóng','close')
    +(doneCount>0?button('↻ Đọc mới từ đầu','resetindex',id,'outline danger')+button('✨ Lưu '+doneCount+' phần đã đọc','savepartialindex','','outline'):'')
    +'<button type="submit" class="btn">'+ico('spark')+(doneCount>0?'Tiếp tục ('+doneCount+'/'+plan.totalBatches+' đã xong)':'Bắt đầu đọc toàn bộ sách')+'</button></div></div>'
    +'</form>'
  );
  const sel=$('#aiindexform select[name="provider"]');if(sel)sel.value=defProvider;
}
function renderIdxProgress(){
  if(!idxJob)return;
  const {plan,completed}=idxJob;
  const doneKeys=Object.keys(completed).filter(k=>completed[k]).sort((a,b)=>Number(a)-Number(b));
  const doneCount=doneKeys.length;
  const pct=Math.max(4,Math.round((doneCount/plan.totalBatches)*90));
  const b=$('#aiIndexBar'), pv=$('#aiIndexPreview');
  if(b)b.style.width=pct+'%';
  if(pv&&doneCount){
    pv.style.display='block';
    pv.textContent=doneKeys.map(k=>'--- Đợt '+(Number(k)+1)+'/'+plan.totalBatches+' ---\n'+completed[k]).join('\n\n');
    pv.scrollTop=pv.scrollHeight;
  }
}
async function runAiIndexLoop(){
  if(!idxJob)return;
  const {id,plan}=idxJob;
  const r=rec('resource',id);if(!r)return;
  const setStatus=(pct,msg)=>{const b=$('#aiIndexBar'),s=$('#aiIndexStatus');if(b)b.style.width=pct+'%';if(s)s.textContent=msg;};
  const recBox=$('#aiIndexRecovery'), errEl=$('#dialog[open] .formerror');
  if(recBox)recBox.style.display='none';
  if(errEl){errEl.className='formerror';errEl.textContent='';}
  renderIdxProgress();
  while(idxJob.cursor<plan.batches.length){
    if(!$('#aiIndexBar')?.isConnected)return;
    const i=idxJob.cursor;
    if(idxJob.completed[String(i)]){idxJob.cursor++;continue;}
    const batch=plan.batches[i];
    const doneNow=Object.keys(idxJob.completed).filter(k=>idxJob.completed[k]).length;
    setStatus(Math.max(6,Math.round((doneNow/plan.totalBatches)*90)),'Đang đọc đợt '+(i+1)+'/'+plan.totalBatches+': '+batch.label+' (Nguồn: '+idxJob.provider+')…');
    try{
      const out=await request('/api/resources/'+encodeURIComponent(id)+'/index-batch',apiJSON('POST',{mode:plan.mode,provider:idxJob.provider,totalBatches:plan.totalBatches,pageCount:plan.pageCount,...batch}));
      idxJob.completed[String(i)]=out.summary||'';
      saveIdxLocal(id,{mode:plan.mode,totalBatches:plan.totalBatches,pageCount:plan.pageCount,provider:idxJob.provider,completed:idxJob.completed});
      renderIdxProgress();
      idxJob.cursor++;
    }catch(err){
      if(!$('#aiIndexBar')?.isConnected)return;
      const doneCnt=Object.keys(idxJob.completed).filter(k=>idxJob.completed[k]).length;
      setStatus(Math.max(6,Math.round((doneCnt/plan.totalBatches)*90)),'Đã tạm dừng tại đợt '+(i+1)+'/'+plan.totalBatches+' (đã lưu an toàn '+doneCnt+' phần trước đó).');
      if(errEl){errEl.className='formerror err';errEl.textContent=err.message;}
      if(recBox){
        recBox.style.display='block';
        recBox.innerHTML='<div style="margin:10px 0"><label class="field wide"><span>Có thể đổi nguồn AI rồi bấm tiếp tục:</span><select id="aiResumeProvider">'+bookProviderOptionsHtml()+'</select></label></div>'
          +'<div class="actions">'
          +button('▶ Tiếp tục từ đợt '+(i+1)+'/'+plan.totalBatches,'resumeindex','','btn','spark')
          +button('⏭ Bỏ qua đợt này','skipindex','','outline')
          +(doneCnt>0?button('✨ Lưu '+doneCnt+' phần đã đọc thành bản đồ','savepartialindex','','outline'):'')
          +'</div>';
        const rs=$('#aiResumeProvider');if(rs)rs.value=idxJob.provider;
      }
      return;
    }
  }
  await finalizeAiIndex();
}
async function finalizeAiIndex(){
  if(!idxJob)return;
  const {id,plan,completed,provider}=idxJob;
  const keys=Object.keys(completed).filter(k=>completed[k]).sort((a,b)=>Number(a)-Number(b));
  const partials=keys.map(k=>completed[k]);
  if(!partials.length)throw Error('Chưa có phần dữ liệu nào được đọc để lưu.');
  const b=$('#aiIndexBar'),s=$('#aiIndexStatus'),recBox=$('#aiIndexRecovery');
  if(recBox)recBox.style.display='none';
  if(b)b.style.width='95%';
  if(s)s.textContent='Đang hợp nhất '+partials.length+' phần thành bản đồ Từ vựng · Công thức · Chunking…';
  await request('/api/resources/'+encodeURIComponent(id)+'/index-save',apiJSON('POST',{partials,pageCount:plan.pageCount,provider}));
  clearIdxLocal(id);
  idxJob=null;
  if(b)b.style.width='100%';
  if(s)s.textContent='Hoàn tất!';
  await reload();
  render();
  viewBookMap(id);
  toast('AI đã hoàn thành bản đồ chi tiết toàn bộ sách!');
}
async function runAiIndexBook(f){
  const id=f.dataset.id, provider=f.elements.provider?.value||'auto';
  const r=rec('resource',id);if(!r||!idxJob)return;
  idxJob.provider=provider;
  idxJob.cursor=0;
  modal('AI đang đọc & lập bản đồ chi tiết',
    '<p><b>'+esc(r.data.title)+'</b> · Nguồn AI: <span id="aiIdxProvLabel">'+esc(provider)+'</span></p>'
    +'<div class="pbar" style="margin:10px 0"><span id="aiIndexBar" style="width:5%"></span></div>'
    +'<p id="aiIndexStatus" class="sub">Đang tiếp tục đọc chi tiết…</p>'
    +'<pre id="aiIndexPreview" class="report" style="max-height:220px;overflow:auto;display:none"></pre>'
    +'<div class="formerror" role="alert"></div>'
    +'<div id="aiIndexRecovery" style="display:none;margin-top:10px"></div>'
    +'<div class="formactions">'+button('Tạm dừng / Đóng (giữ tiến trình)','close')+'</div>'
  );
  await runAiIndexLoop();
}
async function resumeAiIndex(){
  if(!idxJob)return;
  const rs=$('#aiResumeProvider');
  if(rs){idxJob.provider=rs.value;const lbl=$('#aiIdxProvLabel');if(lbl)lbl.textContent=idxJob.provider;}
  await runAiIndexLoop();
}
async function skipAiIndex(){
  if(!idxJob)return;
  const rs=$('#aiResumeProvider');
  if(rs){idxJob.provider=rs.value;const lbl=$('#aiIdxProvLabel');if(lbl)lbl.textContent=idxJob.provider;}
  idxJob.cursor++;
  await runAiIndexLoop();
}
async function resetAiIndex(id){
  await request('/api/resources/'+encodeURIComponent(id)+'/index-reset',apiJSON('POST',{}));
  clearIdxLocal(id);
  idxJob=null;
  toast('Đã xóa tiến trình đọc dở cũ.');
  await aiIndexBook(id);
}
async function structureBookMap(id){
  const r=rec('resource',id);if(!r)return;
  const provider=$('#bookAiProvider')?.value||'auto';
  toast('AI ('+provider+') đang chuẩn hóa chi tiết Từ vựng · Công thức · Chunking…');
  const res=await request('/api/resources/'+encodeURIComponent(id)+'/structure-index',apiJSON('POST',{text:r.data.bookIndex||'',provider}));
  await reload();
  render();
  if($('#dialog').open)viewBookMap(id);
  toast('Đã chuẩn hóa bản đồ sách chi tiết'+(res.provider?' ('+res.provider+')':'')+'!');
}
function analyzeUnitModal(key){
  const [id,idxStr]=key.split('|'), unitIndex=Number(idxStr), r=rec('resource',id);
  if(!r)return;
  const d=r.data, map=parseBookOutline(d.bookIndex,d.bookMap), u=map?.units?.[unitIndex];
  if(!u)return;
  const nums=[...(String(u.pages||'').matchAll(/\d+/g))].map(m=>Number(m[0]));
  const totalP=Number(d.pageCount)||120, totalU=Math.max(1,map.units.length);
  const estStart=nums[0]||Math.max(1,Math.floor(unitIndex*totalP/totalU)+1);
  const estEnd=nums[1]||(nums[0]?nums[0]+11:Math.min(totalP,estStart+11));
  const curProvider=$('#bookAiProvider')?.value||'auto';
  modal('Phân tích sâu · '+u.code+(u.title&&u.title!==u.code?' — '+u.title:''),
    '<form id="analyzeunitform" data-id="'+esc(id)+'" data-unit="'+unitIndex+'">'
    +'<p class="notice">AI sẽ đọc kỹ đúng dải trang của Unit này để trích xuất toàn bộ <b>Từ vựng trọng tâm</b>, <b>Công thức ngữ pháp</b>, <b>Mẫu câu giao tiếp Chunking</b> và <b>chi tiết từng Lesson</b>.</p>'
    +grid(field('startPage','Từ trang PDF',{startPage:estStart},'number')+field('endPage','Đến trang PDF (tối đa ~20 trang/lượt)',{endPage:estEnd},'number'))
    +'<label class="field wide" style="margin-top:10px"><span>Chọn AI phân tích</span><select name="provider">'+bookProviderOptionsHtml()+'</select></label>'
    +'<div class="formerror" role="alert"></div>'
    +'<div class="formactions"><div class="actions">'+button('Quay lại bản đồ','viewbookmap',id)+'<button type="submit" class="btn">'+ico('spark')+'Phân tích sâu Unit này</button></div></div>'
    +'</form>'
  );
  const sel=$('#analyzeunitform select[name="provider"]');if(sel)sel.value=curProvider;
}
async function runAnalyzeUnit(f){
  const id=f.dataset.id, unitIndex=Number(f.dataset.unit);
  const startPage=Number(f.elements.startPage.value)||1, endPage=Number(f.elements.endPage.value)||startPage+10;
  const provider=f.elements.provider?.value||'auto';
  const res=await request('/api/resources/'+encodeURIComponent(id)+'/analyze-unit',apiJSON('POST',{unitIndex,startPage,endPage,provider}));
  await reload();render();viewBookMap(id);
  toast('Đã phân tích sâu xong '+res.unit.code+(res.provider?' ('+res.provider+')':'')+'!');
}
const handlers={
go,close:()=>close(),session:showSession,person:showPerson,newlesson:()=>edit('lesson'),editlesson:id=>edit('lesson',id),viewlesson:viewLesson,copylesson:id=>{const d=clone(rec('lesson',id).data);d.title+=' · Bản sao';edit('lesson','',d);},
newactivity:()=>edit('activity'),newresource:()=>edit('resource'),newtemplate:()=>edit('template'),editpath:id=>edit('path',id),viewpath:viewPath,assign,openrecord:openRecord,delete:askDelete,confirmdelete:removeRecord,upload,print:()=>window.print(),
reextractbook:reextractBook,aiindexbook:aiIndexBook,resumeindex:resumeAiIndex,skipindex:skipAiIndex,resetindex:resetAiIndex,savepartialindex:finalizeAiIndex,viewbookmap:viewBookMap,structurebook:structureBookMap,analyzeunit:analyzeUnitModal,aiprogramfrombook:id=>aiProgramForm(id),
sessiontab:id=>{sessionTab=id;if(page==='sessions')switchSubTab(()=>render());else go('sessions');},weekprev:()=>switchSubTab(()=>{weekOffset--;render();}),weeknext:()=>switchSubTab(()=>{weekOffset++;render();}),weeknow:()=>switchSubTab(()=>{weekOffset=0;render();}),vinyltoggle:()=>cozyPlayer.toggle(),vinylnext:()=>cozyPlayer.next(),restab:id=>switchSubTab(()=>{resTab=id;render();}),pathtab:id=>switchSubTab(()=>{pathTab=id;render();}),lessonview:id=>switchSubTab(()=>{lessonView=id;render();}),clearfilter:()=>{filters={};searchText='';render();},
draft:()=>saveEditor(true),actadd:()=>addActivity(false),actbank:()=>addActivity(true),
aiprogram:aiProgramForm,
syncsessions:n=>{capture();editor.d.sessions=String(Number(n)||0);editorDirty=true;saveLocalDraft(editor.kind,editor.id,editor.d);drawEditor();},
stageadd:()=>{capture();editor.d.stages.push({id:uid(),title:'Giai đoạn '+(editor.d.stages.length+1),goal:'',sessions:[{id:uid(),order:1,topic:'',goal:'',focus:'',minutes:Number(editor.d.sessionMinutes)||60,materialNote:'',notes:'',reviewNote:'',status:'todo'}]});editorDirty=true;saveLocalDraft(editor.kind,editor.id,editor.d);drawEditor();},
psessadd:siStr=>{capture();const st=editor.d.stages[Number(siStr)];if(st){st.sessions.push({id:uid(),order:st.sessions.length+1,topic:'',goal:'',focus:'',minutes:Number(editor.d.sessionMinutes)||60,materialNote:'',notes:'',reviewNote:'',status:'todo'});editorDirty=true;saveLocalDraft(editor.kind,editor.id,editor.d);drawEditor();}},
choosepsesslesson:choosePlannedLesson,
setpsesslesson:id=>{const r=rec('lesson',id),[si,pi]=String(editor.editIndex||'').split('|').map(Number);const s=editor.d.stages[si]?.sessions?.[pi];if(r&&s){s.lesson=clone(r.data);s.sourceId=r.id;s.sourceVersion=r.version;editorDirty=true;saveLocalDraft(editor.kind,editor.id,editor.d);drawEditor();}},
editpsesslesson:key=>{capture();editor.editIndex=key;const [si,pi]=key.split('|').map(Number);const s=editor.d.stages[si]?.sessions?.[pi];if(s)edit('nested','',s.lesson||{title:s.topic||'',goal:s.goal||'',duration:String(s.minutes||editor.d.sessionMinutes||60),activities:[]},editor);},
aisessionlesson:aiLessonForPlannedSession,
regenstage:regenStageAI,regensession:regenSessionAI,suggestschedule:suggestScheduleModal,
restoredraft:()=>{const d=readLocalDraft(editor.kind,editor.id);if(d?.data){editor.d=(editor.kind==='template'||editor.kind==='path')?normalizeProgramData(d.data,editor.kind):clone(d.data);editor.draftRestored=true;editorDirty=true;drawEditor();toast('Đã khôi phục bản nháp trên thiết bị.');}},
discarddraft:()=>{clearLocalDraft(editor.kind,editor.id);const r=editor.id?rec(editor.kind,editor.id):null;if(r)editor.d=(editor.kind==='template'||editor.kind==='path')?normalizeProgramData(r.data,editor.kind):clone(r.data);editorDirty=false;drawEditor();toast('Đã bỏ bản nháp trên thiết bị.');},
backeditor:drawEditor,
chooseplan:planPick,editplan:id=>edit('plan',id),review:editReview,aimode:mode=>aiForm(mode),ainext:id=>aiForm('next',id),
backup:()=>downloadProtected('/api/backup','alden-path-backup.json'),
downloadfile:v=>{const i=v.indexOf('|');return downloadProtected('/api/file/'+encodeURIComponent(i>0?v.slice(0,i):v),i>0?v.slice(i+1):'tai-lieu');},
logout:()=>authState.signOut?.(),
retry:init};
for(const direction of ['up','down','remove']){
  handlers['act'+direction]=i=>{capture();adjust(editor.d.activities,Number(i),direction);resetRows('act');};
  handlers['stage'+direction]=i=>{capture();adjust(editor.d.stages,Number(i),direction);editorDirty=true;saveLocalDraft(editor.kind,editor.id,editor.d);drawEditor();};
  handlers['psess'+direction]=key=>{capture();const [si,pi]=String(key).split('|').map(Number);const st=editor.d.stages[si];if(st){adjust(st.sessions,pi,direction);editorDirty=true;saveLocalDraft(editor.kind,editor.id,editor.d);drawEditor();}};
}
function showError(err){const f=$('#dialog[open] .formerror');if(f){f.className='formerror err';f.textContent=err.message;f.scrollIntoView({block:'nearest'});}else toast(err.message);}
async function busy(el,fn){if(el?.dataset.busy)return;const oldText=el?.textContent;if(el){el.dataset.busy='1';el.disabled=true;if(el.closest('#aiform'))el.textContent='Đang tạo bản nháp…';}try{await fn();}catch(e){showError(e);}finally{if(el){el.disabled=false;delete el.dataset.busy;if(el.closest('#aiform'))el.textContent=oldText;}}}
document.addEventListener('click',e=>{const el=e.target.closest('[data-act]');if(!el)return;e.preventDefault();const fn=handlers[el.dataset.act];if(fn)busy(el,()=>fn(el.dataset.id||''));});
document.addEventListener('submit',e=>{e.preventDefault();const f=e.target;const submissions={editform:()=>saveEditor(false),assignform:()=>assignSubmit(f),planpick:()=>createPlan(f),aiform:()=>runAI(f),aiprogramform:()=>runAiProgram(f),allocform:()=>applySchedulePlan(f),aiindexform:()=>runAiIndexBook(f),analyzeunitform:()=>runAnalyzeUnit(f),uploadform:async()=>{
  const file=f.elements.file.files[0];
  if(!file||!file.size)throw Error('Vui lòng chọn tệp hợp lệ.');
  const CHUNK_SIZE=240*1024;
  let res;
  if(file.size<=CHUNK_SIZE){
    res=await request('/api/uploads',{method:'POST',body:new FormData(f)});
  }else{
    const uploadId=crypto.randomUUID();
    const totalChunks=Math.ceil(file.size/CHUNK_SIZE);
    const box=$('#uploadProgress',f),bar=$('#uploadBar',f),st=$('#uploadStatus',f);
    if(box)box.style.display='block';
    let done=0, nextIdx=0;
    const workers=Array.from({length:Math.min(3,totalChunks)},async()=>{
      while(nextIdx<totalChunks){
        const i=nextIdx++;
        const part=file.slice(i*CHUNK_SIZE,Math.min(file.size,(i+1)*CHUNK_SIZE));
        const fd=new FormData();
        fd.append('uploadId',uploadId);
        fd.append('index',String(i));
        fd.append('totalChunks',String(totalChunks));
        fd.append('chunk',part,file.name+'.part'+i);
        let attempt=0;
        while(true){
          try{await request('/api/uploads/chunk',{method:'POST',body:fd});break;}
          catch(err){if(++attempt>2)throw err;await new Promise(r=>setTimeout(r,400*attempt));}
        }
        done++;
        if(bar)bar.style.width=Math.round((done/totalChunks)*90)+'%';
        if(st)st.textContent='Đang tải lên phần '+done+'/'+totalChunks+' ('+Math.round((done/totalChunks)*100)+'%)…';
      }
    });
    await Promise.all(workers);
    if(bar)bar.style.width='95%';
    if(st)st.textContent='Đang ghép lại tệp hoàn chỉnh và trích xuất nội dung…';
    res=await request('/api/uploads/complete',apiJSON('POST',{uploadId,totalChunks,size:file.size,filename:file.name,title:f.elements.title.value,notes:f.elements.notes.value}));
    if(bar)bar.style.width='100%';
  }
  await reload();close(true);render();toast(res?.extractNote||res?.data?.extractNote||'Đã tải lên và ghép tệp hoàn chỉnh.');
}};if(submissions[f.id])busy(e.submitter,submissions[f.id]);});
document.addEventListener('input',e=>{if(e.target.id==='vinylVol')cozyPlayer.setVol(e.target.value);if(e.target.id==='bookMapSearch'){const box=$('[data-bookmap-id]');const r=box?rec('resource',box.dataset.bookmapId):null;const unitsEl=$('#bookMapUnits');if(r&&unitsEl)unitsEl.innerHTML=renderBookUnits(parseBookOutline(r.data.bookIndex,r.data.bookMap),e.target.value,box.dataset.bookmapId);return;}if(e.target.id==='lessonSearch'){searchText=e.target.value;$('#lessonResults').innerHTML=lessonResults();}if(e.target.id==='peopleSearch'){searchText=e.target.value;const pos=e.target.selectionStart;render();const el=$('#peopleSearch');if(el){el.focus();el.setSelectionRange(pos,pos);}}if(e.target.closest('#aiform'))showContext();if(e.target.closest('#aiprogramform'))refreshAiProgramPreview();if(e.target.closest('#editform')&&e.target.id!=='bookMapSearch'){editorDirty=true;if(editor&&editor.kind!=='nested'){capture();const saved=saveLocalDraft(editor.kind,editor.id,editor.d);const pc=$('#programConsistency');if(pc&&(editor.kind==='template'||editor.kind==='path'))pc.innerHTML=programConsistencyHtml(editor.d);const st=$('#saveState');if(st){st.className='savestate dirty';st.textContent=saved?'Có thay đổi chưa lưu lên máy chủ (đã giữ nháp trên thiết bị)':'Có thay đổi chưa lưu lên máy chủ';}}}});
document.addEventListener('change',e=>{if(e.target.dataset.filter){filters[e.target.dataset.filter]=e.target.value;$('#lessonResults').innerHTML=lessonResults();}if(e.target.closest('#planpick')&&e.target.name==='pathId')refreshPlanOptions();if(e.target.closest('#aiform'))showContext();if(e.target.closest('#aiprogramform'))refreshAiProgramPreview();if(e.target.closest('#editform')&&e.target.id!=='bookMapSearch'){editorDirty=true;if(editor&&editor.kind!=='nested'){capture();saveLocalDraft(editor.kind,editor.id,editor.d);}}});
window.addEventListener('beforeunload',e=>{if(typeof editorDirty!=='undefined'&&editorDirty){e.preventDefault();e.returnValue='';}});
document.addEventListener('cancel',e=>{if(e.target?.id==='dialog'&&!close()){e.preventDefault();}},true);
async function init(){try{await reload();render();}catch(e){$('#main').innerHTML=card('Chưa tải được dữ liệu','plug',definition('Trạng thái',e.message)+button('Thử lại','retry'));}}
boot();