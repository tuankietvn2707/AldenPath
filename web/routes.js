function normalizeProgramData(raw,kind='template'){
  const d=clone(raw||{});
  if(!Array.isArray(d.stages)){
    if(Array.isArray(d.steps)&&d.steps.length){
      d.stages=d.steps.map((s,i)=>({
        id:s.id||uid(),
        title:s.stage||('Giai đoạn '+(i+1)),
        goal:s.notes||'',
        legacyLesson:s.lesson||null,
        legacyStatus:s.status||'new',
        sessions:[]
      }));
      d.needsStructure=true;
    }else{
      d.stages=[{id:uid(),title:'Giai đoạn 1: Nền tảng',goal:'',sessions:[{id:uid(),topic:'',goal:'',focus:'',minutes:Number(d.sessionMinutes)||60,materialNote:'',notes:'',reviewNote:'',progress:'todo'}]}];
    }
  }else{
    d.stages=d.stages.map((st,i)=>({
      id:st.id||uid(),
      title:st.title||('Giai đoạn '+(i+1)),
      goal:st.goal||'',
      legacyLesson:st.legacyLesson||null,
      sessions:Array.isArray(st.sessions)?st.sessions.map(s=>({
        id:s.id||uid(),
        topic:s.topic||s.title||'',
        goal:s.goal||'',
        focus:s.focus||'',
        minutes:Number(s.minutes)||Number(d.sessionMinutes)||60,
        materialNote:s.materialNote||'',
        lessonId:s.lessonId||'',
        lesson:s.lesson||null,
        notes:s.notes||'',
        reviewNote:s.reviewNote||'',
        progress:s.progress||'todo'
      })):[]
    }));
  }
  if(kind==='template'){
    delete d.status;
    for(const st of d.stages)for(const s of st.sessions)delete s.progress;
  }
  return d;
}
function programConsistencyHtml(d){
  const planned=(d.stages||[]).reduce((n,st)=>n+(st.sessions?.length||0),0);
  const declared=Number(d.sessions)||0;
  if(!planned&&d.needsStructure)return '<div class="notice">Chương trình cũ đang giữ nguyên các bước và giáo án. Hãy bấm <b>+ Thêm buổi dự kiến</b> ở từng giai đoạn để chia buổi và theo dõi tiến độ.</div>';
  if(declared>0&&declared!==planned)return '<div class="err"><div>Tổng số buổi dự kiến đang nhập là <b>'+declared+' buổi</b>, nhưng danh sách bên dưới hiện có <b>'+planned+' buổi dự kiến</b>. '+button('Đồng bộ thành '+planned+' buổi','syncsessions',String(planned),'tinybtn')+'</div></div>';
  return '<p class="sub">Đang có <b>'+(d.stages||[]).length+' giai đoạn</b> · <b>'+planned+' buổi dự kiến</b>'+(d.durationNote?' ('+esc(d.durationNote)+')':'')+'.</p>';
}
function plannedSessionRows(st,si,kind){
  return (st.sessions||[]).map((s,pi)=>{
    const lessonName=s.lesson?.title||(s.lessonId?rec('lesson',s.lessonId)?.data.title:'')||'';
    const progressSelect=kind==='path'?field('progress','Tiến độ nội dung',s,'select',false,sessionProgressLabels):'';
    const aiButtons=db.ai?button('Tạo giáo án bằng AI','aisessionlesson',si+'|'+pi,'outline','spark')+button('Tạo lại bằng AI','regensession',si+'|'+pi,'tinybtn'):'';
    return '<div class="editorblock psessblock" data-nested="psess" data-stage="'+si+'" data-session="'+pi+'">'
      +'<div class="subhead"><strong>Buổi dự kiến '+(pi+1)+'</strong><div class="actions">'+(pi>0?button('Lên','psessup',si+'|'+pi,'tinybtn'):'')+(pi<st.sessions.length-1?button('Xuống','psessdown',si+'|'+pi,'tinybtn'):'')+button('Bỏ','psessremove',si+'|'+pi,'tinybtn danger')+'</div></div>'
      +grid(field('topic','Chủ đề buổi dự kiến',s)+field('minutes','Thời lượng (phút)',s,'number')+field('goal','Mục tiêu buổi',s,'textarea')+field('focus','Kỹ năng / nội dung trọng tâm',s,'textarea')+field('materialNote','Tài liệu / phần tài liệu liên quan',s)+progressSelect+field('notes','Ghi chú giảng dạy',s,'textarea')+field('reviewNote','Nội dung đánh giá / ôn tập',s,'textarea'))
      +'<p class="sub">Giáo án gắn kèm: <b>'+esc(lessonName||'Chưa gắn (có thể soạn sau)')+'</b></p>'
      +'<div class="actions">'+button('Chọn giáo án','choosepsesslesson',si+'|'+pi,'outline')+button(s.lesson?'Chỉnh giáo án riêng':'Soạn giáo án','editpsesslesson',si+'|'+pi,'outline','pen')+aiButtons+'</div>'
      +'</div>';
  }).join('');
}
function stageRows(d,kind){
  return (d.stages||[]).map((st,si)=>'<div class="editorblock stageblock" data-nested="stage" data-stage="'+si+'">'
    +'<div class="subhead"><h3>Giai đoạn '+(si+1)+'</h3><div class="actions">'+(db.ai?button('Tạo lại giai đoạn bằng AI','regenstage',String(si),'tinybtn'):'')+(si>0?button('Lên','stageup',String(si),'tinybtn'):'')+(si<d.stages.length-1?button('Xuống','stagedown',String(si),'tinybtn'):'')+button('Bỏ','stageremove',String(si),'tinybtn danger')+'</div></div>'
    +grid(field('title','Tên giai đoạn',st,'text',true)+field('goal','Mục tiêu giai đoạn',st,'textarea',true))
    +(st.legacyLesson?'<p class="sub">Giáo án từ bản cũ được giữ lại: <b>'+esc(st.legacyLesson.title)+'</b></p>':'')
    +'<div class="subhead"><span>Danh sách buổi dự kiến</span>'+button('Thêm buổi dự kiến','psessadd',String(si),'outline','plus')+'</div>'
    +plannedSessionRows(st,si,kind)
    +'</div>').join('');
}
function routeForm(d,kind){
  return (kind==='path'?'<p class="notice">Chương trình riêng của <b>'+esc(person(d.personId)?.name||'học viên')+'</b>. Mọi chỉnh sửa tại đây không làm thay đổi chương trình mẫu gốc.</p>':'<p class="notice"><b>Chương trình mẫu</b> dùng chung cho nhiều học viên. Các trường theo dõi tiến độ sẽ chỉ xuất hiện sau khi bạn áp dụng cho một học viên cụ thể.</p>')
  +grid(mapFields(d,[['title','Tên chương trình'],['audience','Đối tượng'],['level','Trình độ đầu vào'],['sessions','Tổng số buổi dự kiến','number'],['sessionMinutes','Thời lượng mỗi buổi (phút)','number'],['frequency','Tần suất học dự kiến'],['durationNote','Ước tính thời gian (giả định)','text',true],['goals','Mục tiêu đầu ra có thể quan sát / đánh giá','textarea',true],['description','Mô tả tổng quan','textarea',true],['important','Hoạt động / tài liệu trọng tâm','textarea'],['notes','Lưu ý của giáo viên','textarea']])+(kind==='path'?field('status','Trạng thái chung',d,'select',true,statuses):''))
  +details('Tài liệu sử dụng',attach(d),!!(d.resourceIds&&d.resourceIds.length))
  +'<div class="subhead"><h3>Giai đoạn &amp; Buổi dự kiến</h3>'+button('Thêm giai đoạn','stageadd','','outline','plus')+'</div>'
  +'<div id="consistencyBox">'+programConsistencyHtml(d)+'</div>'
  +'<div id="stageRows">'+stageRows(d,kind)+'</div>';
}
function pathProgress(d){
  const norm=normalizeProgramData(d,'path');
  if(norm.needsStructure&&!(norm.stages||[]).some(st=>st.sessions?.length)){
    return {done:0,teaching:0,review:0,todo:0,total:0,pct:null,hasStructure:false};
  }
  const all=(norm.stages||[]).flatMap(st=>st.sessions||[]);
  const total=all.length;
  const done=all.filter(s=>s.progress==='done').length;
  const teaching=all.filter(s=>s.progress==='teaching').length;
  const review=all.filter(s=>s.progress==='review').length;
  const todo=total-done-teaching-review;
  const pct=total?Math.round(done*100/total):null;
  return {done,teaching,review,todo,total,pct,hasStructure:total>0};
}
function pathList(){
  const list=recs(pathTab);
  const actions=button('Tạo chương trình bằng AI','aiprogram','','btn','spark')+button('Tạo chương trình mẫu','newtemplate','','outline','plus')+button('Áp dụng cho học viên','assign','','outline','users');
  return pagehead('Chương trình học','Chương trình mẫu dùng lại cho nhiều học viên. Áp dụng cho học viên để tạo bản riêng và theo dõi tiến độ từng buổi.',actions)
  +tabs({template:'Chương trình mẫu',path:'Chương trình của học viên'},pathTab,'pathtab')
  +(list.length?'<div class="gridlist">'+list.map(r=>{
    const d=normalizeProgramData(r.data,r.kind), pg=pathProgress(d);
    const stagesCount=(d.stages||[]).length, sessCount=(d.stages||[]).reduce((n,st)=>n+(st.sessions?.length||0),0);
    return '<article class="itemcard">'+tile('path',pathTab==='path'?'sky':'mint')+'<h3>'+esc(d.title)+'</h3><p class="sub">'+esc(d.goals||d.description||'')+'</p><div class="badges">'+badge(stagesCount+' giai đoạn')+badge(sessCount+' buổi dự kiến')+(pathTab==='path'?badge(person(d.personId)?.name||'')+badge(statuses[d.status]||statuses.new):'')+'</div>'
      +(pathTab==='path'?(pg.hasStructure?'<div class="pbox"><div class="pbar"><span style="width:'+pg.pct+'%"></span></div><small class="sub">Nội dung hoàn thành: '+pg.pct+'% ('+pg.done+'/'+pg.total+' buổi dự kiến)'+(pg.teaching+pg.review?' · '+(pg.teaching+pg.review)+' đang dạy/cần ôn':'')+'</small></div>':'<small class="sub">Chưa chia buổi dự kiến để tính tiến độ.</small>'):'')
      +'<div class="actions">'+button('Xem chi tiết','viewpath',r.kind+'|'+r.id,'textbtn')+button('Chỉnh sửa','openrecord',r.kind+'|'+r.id,'textbtn')+'</div></article>';
  }).join('')+'</div>':'<div class="card">'+empty(pathTab==='path'?'Chưa có chương trình của học viên':'Chưa có chương trình mẫu',pathTab==='path'?'Áp dụng từ một chương trình mẫu đã lưu để cá nhân hóa cho học viên.':'Dùng Trợ lý AI đề xuất nhanh hoặc tự tạo khung chương trình theo giai đoạn.',pathTab==='template'?button('Tạo chương trình bằng AI','aiprogram','','btn','spark')+button('Tạo thủ công','newtemplate','','outline'):'')+'</div>');
}
function viewPath(key){
  const [kind,id]=key.split('|'),r=rec(kind,id),d=normalizeProgramData(r.data,kind),pg=pathProgress(d);
  const stagesHtml=(d.stages||[]).map((st,si)=>{
    const inner=(st.sessions||[]).map((s,pi)=>{
      const lTitle=s.lesson?.title||(s.lessonId?rec('lesson',s.lessonId)?.data.title:'')||'';
      return '<div class="editorblock"><strong>Buổi '+(pi+1)+': '+esc(s.topic||'Chưa đặt chủ đề')+'</strong> '+(kind==='path'?badge(sessionProgressLabels[s.progress||'todo'],s.progress==='done'?'':s.progress==='review'?'warn':'pending'):'')
        +'<div class="sub">'+esc(s.minutes||d.sessionMinutes||60)+' phút'+(s.focus?' · Trọng tâm: '+esc(s.focus):'')+'</div>'
        +(s.goal?'<p class="sub" style="margin:4px 0">Mục tiêu: '+esc(s.goal)+'</p>':'')
        +(s.materialNote?'<p class="sub" style="margin:4px 0">Tài liệu: '+esc(s.materialNote)+'</p>':'')
        +(lTitle?'<p class="sub" style="margin:4px 0">Giáo án: <b>'+esc(lTitle)+'</b></p>':'')
        +(s.reviewNote?'<p class="sub" style="margin:4px 0">Ôn tập / đánh giá: '+esc(s.reviewNote)+'</p>':'')
        +'</div>';
    }).join('')||(st.legacyLesson?'<p class="sub">Giáo án cũ: <b>'+esc(st.legacyLesson.title)+'</b></p>':'<p class="quiet">Chưa có buổi dự kiến trong giai đoạn này.</p>');
    return details('Giai đoạn '+(si+1)+': '+st.title+' ('+(st.sessions||[]).length+' buổi)',definition('Mục tiêu giai đoạn',st.goal)+inner,true);
  }).join('');
  const progressBox=kind==='path'?(pg.hasStructure?'<div class="miniStats"><div><b>'+pg.done+'/'+pg.total+'</b><small>Nội dung xong ('+pg.pct+'%)</small></div><div><b>'+pg.teaching+'</b><small>Đang dạy tiếp</small></div><div><b>'+pg.review+'</b><small>Cần ôn tập</small></div></div>':'<p class="notice">Chương trình này chưa chia buổi dự kiến.</p>'):'';
  modal(d.title,progressBox+definition('Đối tượng',d.audience)+definition('Trình độ đầu vào',d.level)+definition('Tổng số buổi dự kiến',d.sessions)+definition('Thời lượng mỗi buổi',d.sessionMinutes?d.sessionMinutes+' phút':'')+definition('Tần suất dự kiến',d.frequency)+definition('Ước tính thời gian',d.durationNote)+definition('Mục tiêu đầu ra',d.goals)+definition('Mô tả',d.description)+definition('Hoạt động trọng tâm',d.important)+resourcesRead(d)+stagesHtml+definition('Lưu ý của giáo viên',d.notes)
    +'<div class="formactions"><div class="actions">'+button('Xóa','delete',key,'textbtn danger')+button('In / lưu PDF','print')+(kind==='template'?button('Áp dụng cho học viên','assign',id,'outline','users'):button('Phân bổ vào lịch sắp tới','suggestschedule',id,'outline','cal'))+button('Chỉnh sửa','openrecord',key,'btn','pen')+'</div></div>');
}
function assign(id=''){
  const templates=recs('template');
  if(!templates.length){modal('Áp dụng cho học viên',empty('Cần có chương trình mẫu','Hãy tạo và lưu một chương trình mẫu trước khi áp dụng cho học viên.',button('Tạo chương trình mẫu','newtemplate','','btn')));return;}
  editor=null;
  modal('Áp dụng chương trình cho học viên','<p class="notice">Hệ thống sẽ tạo một <b>Chương trình của học viên</b> độc lập. Việc chỉnh sửa bản riêng không làm thay đổi chương trình mẫu gốc.</p><form id="assignform">'+grid(field('templateId','Chọn chương trình mẫu',{templateId:id.startsWith('@')?'':id},'select',true,Object.fromEntries(templates.map(r=>[r.id,r.data.title])))+field('personId','Chọn học viên hoặc nhóm',{personId:id.startsWith('@')?id.slice(1):''},'select',true,Object.fromEntries(db.people.map(p=>[p.id,p.name]))))+'<div class="formerror" role="alert"></div>'+footer('Áp dụng cho học viên')+'</form>');
}
async function assignSubmit(f){
  const {templateId,personId}=getFields(f),r=rec('template',templateId),p=person(personId);
  if(!r||!p)throw Error('Hãy chọn chương trình mẫu và học viên.');
  const base=normalizeProgramData(r.data,'path');
  const d={...clone(base),sourceId:r.id,sourceVersion:r.version,personId,title:base.title+' · '+p.name,status:'new'};
  for(const st of d.stages||[])for(const s of st.sessions||[])s.progress='todo';
  const id=uid();
  await request('/api/records/path/'+id,apiJSON('PUT',{version:0,data:d}));
  await reload();pathTab='path';render();edit('path',id);toast('Đã tạo chương trình riêng cho '+p.name+'.');
}
function aiProgramForm(preResId=''){
  if(!db.ai){modal('Tạo chương trình bằng AI','<p class="notice">AI chưa được cấu hình khóa API phía máy chủ. Bạn vẫn có thể bấm <b>Tạo chương trình mẫu</b> để soạn thủ công.</p>');return;}
  editor=null;
  const p=db.aiProviders||{};const providerOpts={auto:'Tự động (Dự phòng chéo)'};if(p.gemini)providerOpts.gemini='Ưu tiên Gemini';if(p.openai)providerOpts.openai='Ưu tiên ChatGPT';if(p.claude)providerOpts.claude='Ưu tiên Claude';
  const resList=recs('resource');
  const resHtml=resList.length?resList.map(r=>{
    const st=r.data.extractStatus||(r.data.extractedText?'read':r.data.fileId?'reference':'note');
    const lbl=(r.data.bookIndex||r.data.bookMap)?'✨ Đã lập chỉ mục toàn sách':(extractLabels[st]||(r.data.notes?'✓ Có ghi chú giáo viên':'• Chỉ có tên/link'));
    return '<label class="check"><input type="checkbox" data-ai-res="'+esc(r.id)+'" '+(preResId===r.id?'checked':'')+'><span>'+esc(r.data.title)+' <small class="sub">('+esc(lbl)+')</small></span></label>';
  }).join(''):'<p class="quiet">Chưa có tài liệu nào trong mục Tài nguyên (bạn vẫn có thể tạo chương trình từ mục tiêu học).</p>';
  modal('Tạo chương trình học bằng AI','<p class="notice">AI sẽ đề xuất bản nháp chia theo giai đoạn và từng buổi dự kiến để bạn xem, sửa rồi mới lưu. Không tự động lưu đè dữ liệu hiện có.</p>'
    +'<form id="aiprogramform">'
    +grid(field('audience','Đối tượng học viên',{audience:'Người lớn mất gốc, học 1–1'})+field('level','Trình độ đầu vào',{level:'Mất gốc (A0)'})+field('goals','Mục tiêu đầu ra',{goals:'Giao tiếp cơ bản trong sinh hoạt và công việc'},'textarea',true)
      +field('countMode','Cách xác định số buổi',{countMode:'weeks'},'select',false,{weeks:'Ước tính theo số tuần × buổi/tuần',exact:'Nhập trực tiếp tổng số buổi'})
      +field('weeks','Số tuần dự kiến (vd: 12 tuần ≈ 3 tháng)',{weeks:12},'number')
      +field('perWeek','Số buổi mỗi tuần',{perWeek:2},'number')
      +field('exactSessions','Hoặc tổng số buổi cụ thể',{exactSessions:24},'number')
      +field('sessionMinutes','Thời lượng mỗi buổi (phút)',{sessionMinutes:90},'number')
      +field('prioritySkills','Kỹ năng ưu tiên',{prioritySkills:'Nghe, Nói phản xạ, Phát âm nền tảng'})
      +field('provider','Nguồn AI ưu tiên',{provider:'auto'},'select',false,providerOpts)
      +field('customRequests','Yêu cầu riêng & hạn chế (nếu có)',{},'textarea',true))
    +'<div id="aiProgramAssumption" class="notice" style="margin:10px 0"></div>'
    +details('Chọn tài liệu tham khảo (chỉ phần đọc được mới gửi cho AI)',resHtml,true)
    +details('Xem trước dữ liệu & tài liệu sẽ gửi cho AI','<pre id="aiProgramPreview" class="report"></pre>',false)
    +'<div class="formerror" role="alert"></div>'
    +'<div class="formactions"><div class="actions">'+button('Đóng','close')+'<button type="submit" class="btn" id="aiProgBtn">'+ico('spark')+'Tạo bản nháp chương trình</button></div></div>'
    +'</form>');
  refreshAiProgramPreview();
}
function collectAiProgramInput(){
  const f=$('#aiprogramform');if(!f)return null;
  const g=getFields(f);
  const resIds=$$('[data-ai-res]:checked',f).map(x=>x.dataset.aiRes);
  const weeks=Math.max(1,Number(g.weeks)||12), perWeek=Math.max(1,Number(g.perWeek)||2);
  const totalSessions=g.countMode==='exact'?Math.max(1,Number(g.exactSessions)||12):(weeks*perWeek);
  const assumption=g.countMode==='exact'?'Số buổi do giáo viên nhập trực tiếp: '+totalSessions+' buổi.':'Ước tính từ '+weeks+' tuần × '+perWeek+' buổi/tuần = '+totalSessions+' buổi (giả định 1 tháng ≈ 4 tuần nếu bạn dạy theo tháng; có thể chỉnh lại số buổi).';
  const materials=resIds.map(id=>rec('resource',id)).filter(Boolean).slice(0,5).map(r=>({
    id:r.id,
    title:r.data.title,
    extractStatus:r.data.extractStatus||(r.data.extractedText?'read':'reference'),
    bookIndex:String(r.data.bookIndex||'').slice(0,18000),
    notes:String(r.data.notes||'').slice(0,1200),
    extractedText:String(r.data.extractedText||'').slice(0,4500)
  }));
  return {
    provider:g.provider||'auto',
    assumption,
    resourceIds:resIds,
    materials,
    context:{
      audience:g.audience,
      level:g.level,
      goals:g.goals,
      totalSessions,
      frequency:perWeek+' buổi/tuần',
      durationNote:g.countMode==='weeks'?(weeks+' tuần × '+perWeek+' buổi/tuần'):(totalSessions+' buổi'),
      sessionMinutes:Math.max(15,Number(g.sessionMinutes)||60),
      prioritySkills:g.prioritySkills,
      customRequests:g.customRequests,
      resourceIds:resIds,
      materials:materials.map(m=>({ten:m.title,trangThaiDoc:m.extractStatus,banDoToanSach:m.bookIndex,ghiChuGiaoVien:m.notes,noiDungTrichXuat:m.extractedText}))
    }
  };
}
function refreshAiProgramPreview(){
  const data=collectAiProgramInput();if(!data)return;
  const unread=data.materials.filter(m=>!m.bookIndex&&!m.extractedText&&!m.notes);
  $('#aiProgramAssumption').innerHTML=esc(data.assumption)+(unread.length?'<br><b>Lưu ý:</b> '+unread.length+' tài liệu đã chọn chưa có nội dung đọc được, AI sẽ không tự nhận bám sát các tài liệu này.':'');
  $('#aiProgramPreview').textContent=JSON.stringify(data.context,null,2);
}
async function runAiProgram(f){
  const data=collectAiProgramInput();if(!data)return;
  if(!data.context.goals?.trim())throw Error('Hãy nhập mục tiêu đầu ra trước.');
  const btn=$('#aiProgBtn');if(btn)btn.textContent='Đang tạo khung chương trình…';
  const out=await request('/api/ai',apiJSON('POST',{mode:'program',provider:data.provider,context:data.context}));
  const prog=normalizeProgramData({...out.program,resourceIds:data.resourceIds},'template');
  edit('template','',prog);
  editorDirty=true;
  toast('Đã tạo bản nháp chương trình'+(out.provider?' ('+out.provider+')':'')+'. Hãy xem, chỉnh sửa và bấm Lưu.');
}
function chooseStep(i){capture();editor.editIndex=Number(i);const list=recs('lesson');modal('Chọn giáo án cho bước này',list.length?list.map(r=>button(r.data.title,'setstep',r.id,'rowlink')).join(''):empty('Thư viện giáo án đang trống','Bạn có thể lưu bước này rồi bổ sung giáo án sau.')+button('Trở về chương trình','backeditor'));if(list.length)$('#modalbody').insertAdjacentHTML('beforeend',button('Trở về chương trình','backeditor'));}
function choosePlannedLesson(key){
  capture();
  const [si,pi]=key.split('|').map(Number);
  editor.editStageIndex=si;editor.editSessionIndex=pi;
  const list=recs('lesson');
  modal('Chọn giáo án từ thư viện',list.length?list.map(r=>button(r.data.title,'setpsesslesson',r.id,'rowlink')).join(''):empty('Thư viện giáo án đang trống','Bạn có thể bấm Soạn giáo án để viết trực tiếp cho buổi này.')+button('Trở về chương trình','backeditor'));
  if(list.length)$('#modalbody').insertAdjacentHTML('beforeend',button('Trở về chương trình','backeditor'));
}
async function aiLessonForPlannedSession(key){
  capture();
  const [si,pi]=key.split('|').map(Number);
  const d=editor.d, st=d.stages[si], ps=st.sessions[pi];
  const prevReview=d.personId?past().filter(x=>x.personId===d.personId&&rec('review',x.id)).slice(0,1).map(x=>rec('review',x.id)?.data):[];
  const ctx={
    title:ps.topic||('Buổi '+(pi+1)),
    audience:d.audience,
    level:d.level,
    duration:String(ps.minutes||d.sessionMinutes||60),
    skill:ps.focus,
    goals:ps.goal||st.goal||d.goals,
    notes:'Thuộc chương trình: '+d.title+' | Giai đoạn: '+st.title+(ps.materialNote?' | Tài liệu: '+ps.materialNote:'')+(ps.notes?' | Ghi chú: '+ps.notes:''),
    resourceIds:d.resourceIds||[],
    taiLieuLienQuan:attachedTexts(d.resourceIds),
    buoiTruoc:prevReview[0]||null
  };
  toast('Đang tạo bản nháp giáo án bằng AI…');
  const out=await request('/api/ai',apiJSON('POST',{mode:'create',context:ctx}));
  const cleaned=cleanLesson(out.lesson);
  editor.editStageIndex=si;editor.editSessionIndex=pi;
  edit('nested','',cleaned,editor);
  toast('Đã tạo bản nháp giáo án'+(out.provider?' ('+out.provider+')':'')+'. Kiểm tra rồi bấm Lưu để gắn vào buổi dự kiến.');
}
async function regenStageAI(siStr){
  capture();
  const si=Number(siStr), d=editor.d, st=d.stages[si];
  const ctx={programTitle:d.title,audience:d.audience,level:d.level,goals:d.goals,sessionMinutes:Number(d.sessionMinutes)||60,stageIndex:si+1,currentStage:{title:st.title,goal:st.goal,sessionCount:st.sessions.length},otherStages:d.stages.map((x,idx)=>({index:idx+1,title:x.title,goal:x.goal})),resourceIds:d.resourceIds||[],taiLieuLienQuan:attachedTexts(d.resourceIds)};
  toast('Đang tạo lại giai đoạn '+(si+1)+'…');
  const out=await request('/api/ai',apiJSON('POST',{mode:'regen_stage',context:ctx}));
  d.stages[si]={id:st.id,title:out.stage.title,goal:out.stage.goal,sessions:out.stage.sessions.map(s=>({...s,id:uid(),progress:'todo'}))};
  editorDirty=true;drawEditor();toast('Đã cập nhật riêng giai đoạn '+(si+1)+'.');
}
async function regenSessionAI(key){
  capture();
  const [si,pi]=key.split('|').map(Number), d=editor.d, st=d.stages[si], ps=st.sessions[pi];
  const ctx={programTitle:d.title,level:d.level,sessionMinutes:Number(ps.minutes)||Number(d.sessionMinutes)||60,stageTitle:st.title,stageGoal:st.goal,currentTopic:ps.topic,prevTopic:st.sessions[pi-1]?.topic||'',nextTopic:st.sessions[pi+1]?.topic||'',taiLieuLienQuan:attachedTexts(d.resourceIds)};
  toast('Đang tạo lại buổi dự kiến '+(pi+1)+'…');
  const out=await request('/api/ai',apiJSON('POST',{mode:'regen_session',context:ctx}));
  st.sessions[pi]={...st.sessions[pi],...out.session};
  editorDirty=true;drawEditor();toast('Đã tạo lại buổi dự kiến '+(pi+1)+'.');
}
function findNextPlannedSession(pathRec){
  const pd=normalizeProgramData(pathRec.data,'path');
  const flat=[];
  (pd.stages||[]).forEach((st,si)=>(st.sessions||[]).forEach((s,pi)=>flat.push({stageIndex:si,sessionIndex:pi,stage:st,session:s})));
  return flat.find(x=>x.session.progress==='teaching'||x.session.progress==='review')||flat.find(x=>x.session.progress!=='done')||flat[0]||null;
}
function showSession(id){
  const s=sess(id);if(!s)return;editor=null;
  const p=person(s.personId)||{name:'Học viên',goal:''},pl=rec('plan',id),review=rec('review',id),pastNow=s.end<=Date.now();
  const paths=recs('path').filter(r=>r.data.personId===s.personId);
  const activePath=paths[0];
  const nextSug=activePath?findNextPlannedSession(activePath):null;
  const pathBox=activePath?'<div class="notice"><div><b>Chương trình đang áp dụng:</b> '+esc(activePath.data.title)+'</div>'+(pl?.data.plannedTopic?'<div>Đang gắn với buổi dự kiến: <b>'+esc(pl.data.plannedTopic)+'</b></div>':(nextSug?'<div>Gợi ý buổi dự kiến tiếp theo: <b>'+esc(nextSug.session.topic||nextSug.stage.title)+'</b></div>':''))+'</div>':'<p class="sub">Học viên này chưa được gắn chương trình riêng.</p>';
  const history=past().filter(h=>h.personId===s.personId&&h.start<s.start).slice(0,4);
  modal(p.name+' · '+day(s.start),'<div class="badges">'+badge(s.status)+badge(db.source==='tutorflow'?'Đồng bộ TutorFlow':'Buổi học')+'</div><p>'+esc(full(s.start))+' · '+hour(s.start)+' – '+hour(s.end)+'</p>'+pathBox
    +'<div class="subhead"><h3>Kế hoạch buổi dạy</h3>'+button(pl?'Chỉnh kế hoạch':'Lập kế hoạch',pl?'editplan':'chooseplan',id,'btn','pen')+'</div>'
    +(pl?'<h3>'+esc(pl.data.title)+'</h3>'+lessonRead(pl.data):'<p class="quiet">Chưa gắn giáo án / kế hoạch cho buổi này.</p>')
    +(pastNow?'<div class="subhead"><h3>Ghi nhận sau buổi học</h3>'+button(review?'Sửa ghi nhận':'Cập nhật kết quả','review',id)+'</div>'+(review?reviewRead(review.data):'<p class="quiet">Chưa có kết quả được ghi nhận.</p>')+(review?button('Đề xuất buổi tiếp theo','ainext',id,'textbtn','spark'):''):'')
    +details('Lịch sử liên quan',history.length?history.map(h=>'<button class="rowlink"'+act('session',h.id)+'>'+day(h.start)+' · '+esc(rec('plan',h.id)?.data.title||'Buổi học')+' · '+(rec('review',h.id)?'Đã ghi nhận':'Chưa ghi nhận')+'</button>').join(''):'Chưa có buổi trước đó.'));
}
function planPick(id){
  const s=sess(id),paths=recs('path').filter(r=>r.data.personId===s.personId),lib=recs('lesson');editor=null;
  modal('Chọn nội dung cho buổi dạy','<p class="notice">Nội dung chọn sẽ được sao chép thành <b>Kế hoạch buổi dạy</b> riêng cho buổi này; không làm thay đổi giáo án gốc hay các buổi khác.</p><form id="planpick" data-session="'+esc(id)+'">'+grid(field('pathId','Chương trình của học viên',paths[0]?{pathId:paths[0].id}:{},'select',true,options(paths,'Không gắn chương trình'))+'<div class="field wide"><label for="lessonChoice">Chọn buổi dự kiến hoặc giáo án</label><select id="lessonChoice" name="choice"></select></div>')+'<p class="sub">Hỗ trợ chọn cả buổi dự kiến chưa có giáo án chi tiết để dạy tiếp hoặc ôn lại.</p><div class="formerror"></div>'+footer('Mở kế hoạch')+'</form>');
  refreshPlanOptions();
}
function refreshPlanOptions(){
  const f=$('#planpick'),p=rec('path',f.elements.pathId.value), lib=recs('lesson');
  let opts='<option value="">Soạn kế hoạch trống</option>';
  if(p){
    const pd=normalizeProgramData(p.data,'path');
    const items=[];
    (pd.stages||[]).forEach((st,si)=>(st.sessions||[]).forEach((ps,pi)=>{
      const tag=ps.progress&&ps.progress!=='todo'?' ['+sessionProgressLabels[ps.progress]+']':'';
      items.push('<option value="psess|'+si+'|'+pi+'">'+esc((st.title||'Giai đoạn')+' → '+(ps.topic||'Buổi '+(pi+1))+tag)+'</option>');
    }));
    if(items.length)opts+='<optgroup label="Buổi dự kiến trong chương trình">'+items.join('')+'</optgroup>';
  }
  opts+='<optgroup label="Thư viện giáo án">'+lib.map(r=>'<option value="lesson|'+r.id+'">'+esc(r.data.title)+'</option>').join('')+'</optgroup>';
  f.elements.choice.innerHTML=opts;
}
function createPlan(f){
  const {pathId,choice}=getFields(f),parts=choice.split('|'),type=parts[0],p=rec('path',pathId);
  const sObj=sess(f.dataset.session);
  if(type==='psess'&&p){
    const pd=normalizeProgramData(p.data,'path'), si=Number(parts[1]), pi=Number(parts[2]), st=pd.stages[si], ps=st?.sessions[pi];
    const baseLesson=ps?.lesson||(ps?.lessonId?rec('lesson',ps.lessonId)?.data:null);
    const planData=baseLesson?clone(baseLesson):{title:ps?.topic||('Kế hoạch buổi '+day(sObj.start)),topic:ps?.topic||'',goals:ps?.goal||'',focus:ps?.focus||'',duration:String(ps?.minutes||pd.sessionMinutes||60),notes:ps?.notes||'',activities:[]};
    edit('plan',f.dataset.session,{...planData,pathId,stageId:st?.id||'',plannedSessionId:ps?.id||'',plannedTopic:ps?.topic||st?.title||''});
    return;
  }
  const key=parts[1], r=rec('lesson',key);
  edit('plan',f.dataset.session,{...clone(r?.data||{title:'Kế hoạch buổi '+day(sObj.start),activities:[]}),pathId,sourceLessonId:type==='lesson'?key:'',sourceVersion:r?.version||0});
}
function suggestScheduleModal(pathId){
  const pr=rec('path',pathId);if(!pr)return;
  const pd=normalizeProgramData(pr.data,'path');
  const pendingPlanned=[];
  (pd.stages||[]).forEach(st=>(st.sessions||[]).forEach(ps=>{if(ps.progress!=='done')pendingPlanned.push({stage:st,session:ps});}));
  const openSlots=upcoming().filter(s=>s.personId===pd.personId&&!rec('plan',s.id));
  const pairs=[];
  for(let i=0;i<Math.min(pendingPlanned.length,openSlots.length);i++)pairs.push({slot:openSlots[i],planned:pendingPlanned[i]});
  if(!pairs.length){
    modal('Phân bổ vào lịch sắp tới','<p class="notice">Không có cặp buổi dự kiến và lịch trống phù hợp (các buổi đã có kế hoạch đều được giữ nguyên, và Alden Path không tự tạo lịch mới bên TutorFlow).</p><div class="formactions"><div class="actions">'+button('Đóng','close')+'</div></div>');
    return;
  }
  const rows=pairs.map((x,i)=>'<label class="check" style="padding:8px 0;border-bottom:1px solid var(--line)"><input type="checkbox" checked data-alloc="'+i+'"><span><b>'+day(x.slot.start)+' ('+hour(x.slot.start)+')</b> ← '+esc(x.planned.session.topic||x.planned.stage.title)+'</span></label>').join('');
  modal('Xem trước phân bổ vào lịch sắp tới','<p class="notice">Các buổi đã có kế hoạch được bảo vệ hoàn toàn. Hãy bỏ chọn nếu chưa muốn gắn buổi nào:</p><form id="allocform" data-path="'+esc(pathId)+'">'+rows+'<div class="formerror"></div>'+footer('Xác nhận phân bổ')+'</form>');
  $('#allocform')._pairs=pairs;
}
async function applySchedulePlan(f){
  const pairs=f._pairs||[], pathId=f.dataset.path, pr=rec('path',pathId);
  const pd=normalizeProgramData(pr.data,'path');
  const chosen=$$('[data-alloc]:checked',f).map(c=>pairs[Number(c.dataset.alloc)]).filter(Boolean);
  if(!chosen.length)throw Error('Chưa chọn buổi nào để phân bổ.');
  for(const {slot:s,planned} of chosen){
    const ps=planned.session, baseLesson=ps.lesson||(ps.lessonId?rec('lesson',ps.lessonId)?.data:null);
    const planData=baseLesson?clone(baseLesson):{title:ps.topic||('Kế hoạch buổi '+day(s.start)),topic:ps.topic||'',goals:ps.goal||'',focus:ps.focus||'',duration:String(ps.minutes||pd.sessionMinutes||60),notes:ps.notes||'',activities:[]};
    await request('/api/records/plan/'+encodeURIComponent(s.id),apiJSON('PUT',{version:0,data:{...planData,pathId,stageId:planned.stage.id,plannedSessionId:ps.id,plannedTopic:ps.topic||planned.stage.title}}));
  }
  await reload();close(true);render();toast('Đã phân bổ '+chosen.length+' buổi dự kiến vào kế hoạch lịch dạy.');
}
const performance=[['taught','Nội dung đã dạy','textarea'],['actual','Thời gian thực tế (phút)','number'],['missing','Nội dung còn thiếu','textarea'],['understanding','Mức độ tiếp thu','textarea'],['strengths','Điểm mạnh','textarea'],['weaknesses','Điểm cần cải thiện','textarea'],['errors','Lỗi thường gặp','textarea'],['homework','Bài tập về nhà & kết quả','textarea'],['notes','Ghi chú tự do','textarea',true]];
const results={done:'Đã hoàn thành',partial:'Đã làm một phần',todo:'Chưa thực hiện'};
function editReview(id){
  const r=rec('review',id),pl=rec('plan',id),old=r?.data.items||[],activities=pl?.data.activities||[],d=clone(r?.data||{title:'Ghi nhận buổi '+day(sess(id).start)});
  if(pl?.data.pathId&&pl?.data.plannedSessionId){
    d.pathId=pl.data.pathId;d.plannedSessionId=pl.data.plannedSessionId;d.plannedTopic=pl.data.plannedTopic||'';
    if(!d.sessionProgress)d.sessionProgress='done';
  }
  d.items=[...activities.map(a=>({...clone(old.find(o=>o.id===a.id)||{id:a.id,status:'todo'}),title:a.title||'Hoạt động'})),...clone(old.filter(o=>!activities.some(a=>a.id===o.id)))];
  edit('review',id,d);
}
function reviewForm(d){
  const progBox=d.plannedSessionId?'<div class="editorblock"><strong>Cập nhật tiến độ nội dung chương trình: '+esc(d.plannedTopic||'Buổi dự kiến')+'</strong>'+field('sessionProgress','Trạng thái nội dung sau buổi học',d,'select',true,sessionProgressLabels)+'</div>':'';
  return field('title','Tên ghi nhận',d)+progBox+'<div class="subhead"><h3>Kết quả từng hoạt động</h3></div>'+(d.items||[]).map(a=>'<div class="editorblock" data-nested="result" data-key="'+esc(a.id)+'" data-title="'+esc(a.title)+'"><b>'+esc(a.title)+'</b>'+grid(field('status','Kết quả',a,'select',false,results)+field('minutes','Số phút thực tế',a,'number')+field('notes','Ghi chú hoạt động',a,'text',true))+'</div>').join('')+(!d.items?.length?'<p class="quiet">Kế hoạch chưa có hoạt động. Bạn vẫn có thể ghi nhận nội dung bên dưới.</p>':'')+grid(mapFields(d,performance));
}
function reviewRead(d){
  return (d.sessionProgress?'<p>'+badge('Tiến độ nội dung: '+(sessionProgressLabels[d.sessionProgress]||d.sessionProgress),d.sessionProgress==='done'?'':d.sessionProgress==='review'?'warn':'pending')+'</p>':'')
    +(d.items||[]).map(a=>'<p>'+badge(results[a.status],a.status==='done'?'':'pending')+' '+esc(a.title)+(a.minutes?' · '+esc(a.minutes)+' phút':'')+' '+esc(a.notes||'')+'</p>').join('')+performance.map(([k,t])=>definition(t,d[k])).join('');
}
