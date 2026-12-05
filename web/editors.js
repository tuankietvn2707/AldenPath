const statuses={new:'Chưa bắt đầu',active:'Đang học',done:'Hoàn thành',review:'Cần ôn tập'};
const sessionProgressLabels={todo:'Chưa thực hiện',teaching:'Dạy tiếp',review:'Cần ôn',done:'Hoàn thành nội dung'};
const extractLabels={read:'✓ Đã đọc được',partial:'◐ Đọc được một phần',processing:'… Đang xử lý',reference:'• Chỉ lưu để tham khảo',unreadable:'⚠ Không đọc được (hãy dán ghi chú)',unsupported:'• Chưa hỗ trợ trích xuất'};
const draftKey=(kind,id)=>'alden_draft_'+kind+'_'+id;
function readLocalDraft(kind,id){try{const raw=localStorage.getItem(draftKey(kind,id));return raw?JSON.parse(raw):null;}catch{return null;}}
function saveLocalDraft(kind,id,data){try{localStorage.setItem(draftKey(kind,id),JSON.stringify({savedAt:Date.now(),data}));return true;}catch{return false;}}
function clearLocalDraft(kind,id){try{localStorage.removeItem(draftKey(kind,id));}catch{}}
let editorDirty=false;
const str=v=>typeof v==='string'||typeof v==='number'?String(v):'';
const val=(o,k)=>str(o?.[k]);
function field(k,label,d={},type='text',wide=false,values=null){const id='field-'+(++serial),v=val(d,k);
const attrs=' id="'+id+'" name="'+esc(k)+'"';
const control=type==='textarea'?'<textarea'+attrs+'>'+esc(v)+'</textarea>':type==='select'?'<select'+attrs+'>'+Object.entries(values||{}).map(([id,t])=>'<option value="'+esc(id)+'" '+(v===id?'selected':'')+'>'+esc(t)+'</option>').join('')+'</select>':'<input'+attrs+' type="'+type+'" '+(type==='number'?'min="0" step="1" ':'')+(k==='title'?'required ':'')+'value="'+esc(v)+'">';
return '<div class="field '+(wide?'wide':'')+'"><label for="'+id+'">'+esc(label)+'</label>'+control+'</div>';}
const grid=html=>'<div class="formgrid">'+html+'</div>';
const details=(name,body,open=false)=>'<details class="bucket" '+(open?'open':'')+'><summary>'+esc(name)+'</summary><div class="inside">'+body+'</div></details>';
const footer=(label='Lưu',extra='',stateText='')=>'<div class="formactions">'+(stateText?'<span id="saveState" class="savestate">'+esc(stateText)+'</span>':'')+'<div class="actions">'+button('Đóng','close')+extra+'<button type="submit" class="btn">'+ico('check')+esc(label)+'</button></div></div>';
const form=(html,label='Lưu',extra='',stateText='')=>'<form id="editform">'+html+'<div class="formerror" role="alert"></div>'+footer(label,extra,stateText)+'</form>';
const mapFields=(d,items)=>items.map(([k,t,type,w])=>field(k,t,d,type,w)).join('');
function getFields(root){return Object.fromEntries($$('input[name],textarea[name],select[name]',root).filter(el=>!el.disabled&&el.type!=='checkbox'&&el.type!=='file'&&!el.dataset.skipField&&el.closest('[data-nested]')===root.closest('[data-nested]')).map(el=>[el.name,el.value]));}
function options(rs,blank='Chọn…'){return Object.fromEntries([['',blank],...rs.map(r=>[r.id,r.data?.title??r.name])]);}
function attach(d){const list=recs('resource');return list.length?list.map(r=>'<label class="check"><input type="checkbox" data-resource="'+esc(r.id)+'" '+((d.resourceIds||[]).includes(r.id)?'checked':'')+'>'+esc(r.data.title)+'</label>').join(''):'<p class="quiet">Chưa có tài liệu trong mục Tài nguyên.</p>';}
function resourcesRead(d){return (d.resourceIds||[]).map(id=>{const r=rec('resource',id);return r?resourceLink(r):'<span class="sub">Tài liệu đã gỡ</span>';}).join(' · ');}
const activityFields=[['title','Tên hoạt động'],['minutes','Thời lượng (phút)','number'],['goal','Mục tiêu','textarea'],['teacher','Hướng dẫn giáo viên','textarea'],['student','Việc học viên thực hiện','textarea'],['prompts','Câu hỏi gợi ý','textarea'],['answers','Đáp án','textarea',true]];
function moveControls(a,i,count){return '<div class="actions">'+(i>0?button('Lên',a+'up',i,'tinybtn'):'')+(i<count-1?button('Xuống',a+'down',i,'tinybtn'):'')+button('Bỏ',a+'remove',i,'tinybtn danger')+'</div>';}
function activityRows(d){return (d.activities||[]).map((ac,i)=>'<div data-nested="activity" data-key="'+esc(ac.id)+'" class="editorblock"><div class="subhead"><h3>Hoạt động '+(i+1)+'</h3>'+moveControls('act',i,d.activities.length)+'</div>'+grid(mapFields(ac,activityFields))+'</div>').join('');}
const lessonCore=[['title','Tên giáo án'],['duration','Thời lượng dự kiến (phút)','number'],['book','Bộ sách'],['unit','Unit / bài'],['pages','Trang'],['topic','Chủ đề'],['level','Trình độ'],['audience','Đối tượng'],['skill','Kỹ năng'],['type','Loại bài']];
const lessonContent=[['goals','Mục tiêu đầu ra','textarea'],['focus','Kiến thức trọng tâm','textarea'],['vocabulary','Từ vựng','textarea'],['grammar','Ngữ pháp','textarea'],['pronunciation','Phát âm','textarea'],['prep','Chuẩn bị trước buổi học','textarea']];
function lessonForm(d){const bank=recs('activity');return grid(mapFields(d,lessonCore))+details('Mục tiêu & kiến thức',grid(mapFields(d,lessonContent)),true)+details('Hoạt động theo thứ tự','<div id="activityRows">'+activityRows(d)+'</div><div class="actions">'+button('Thêm hoạt động','actadd','','outline','plus')+(bank.length?'<select aria-label="Hoạt động từ ngân hàng" id="bankPick" style="width:auto;max-width:60%">'+Object.entries(options(bank,'Chọn từ ngân hàng')).map(([k,v])=>'<option value="'+esc(k)+'">'+esc(v)+'</option>').join('')+'</select>'+button('Chèn','actbank','','outline'):'')+'</div>',true)+details('Tài liệu đính kèm',attach(d),!!(d.resourceIds&&d.resourceIds.length))+details('Bài tập, đánh giá & ghi chú',grid(mapFields(d,[['homework','Bài tập về nhà','textarea'],['assessment','Cách đánh giá','textarea'],['notes','Ghi chú bổ sung','textarea',true]])),!!(d.homework||d.assessment||d.notes));}
function cleanLesson(data){const d={};for(const [k] of [...lessonCore,...lessonContent,['homework'],['assessment'],['notes']])d[k]=val(data,k);d.activities=(Array.isArray(data.activities)?data.activities:[]).map(a=>Object.fromEntries([['id',uid()],...activityFields.map(([k])=>[k,val(a,k)])]));d.resourceIds=[];return d;}
function edit(kind,id='',data=null,parent=null){
const r=id?rec(kind,id):null;const targetId=id||uid();
let initData=clone(data??r?.data??{});
if(kind==='template'||kind==='path')initData=normalizeProgramData(initData,kind);
editor={kind,id:targetId,version:r?.version??0,d:initData,parent};
editorDirty=false;
drawEditor();}
function capture(){
const f=$('#editform');if(!f||!editor)return;
const d=editor.d;Object.assign(d,getFields(f));
if(['lesson','plan','nested','template','path'].includes(editor.kind)){
 d.resourceIds=$$('[data-resource]:checked',f).map(i=>i.dataset.resource);
}
if(['lesson','plan','nested'].includes(editor.kind)){
 d.activities=$$('[data-nested="activity"]',f).map(el=>({id:el.dataset.key,...getFields(el)}));
}
if(['template','path'].includes(editor.kind)){
 const stageEls=$$('[data-nested="stage"]',f);
 if(stageEls.length){
  d.stages=stageEls.map((stEl,si)=>{
   const oldStage=d.stages?.[si]||{id:uid(),sessions:[]};
   const stFields=getFields(stEl);
   const sessEls=$$('[data-nested="psess"]',stEl);
   const sessions=sessEls.map((sEl,pi)=>{
    const oldSess=oldStage.sessions?.[pi]||{id:uid()};
    const sf=getFields(sEl);
    return {...oldSess,...sf,minutes:Number(sf.minutes)||Number(d.sessionMinutes)||60};
   });
   return {...oldStage,...stFields,sessions};
  });
  delete d.needsStructure;
 }
}
if(editor.kind==='review'){
 d.items=$$('[data-nested="result"]',f).map(el=>({id:el.dataset.key,title:el.dataset.title,...getFields(el)}));
}
}
function parseBookOutline(text,existingMap){
 if(existingMap&&Array.isArray(existingMap.units)&&existingMap.units.length)return {structured:true,summary:existingMap.summary||'',units:existingMap.units};
 const raw=String(text||'').trim();if(!raw)return null;
 const lines=raw.split(/\r?\n/).map(l=>l.trim()).filter(Boolean);
 const units=[];let cur=null, lastLesson=null;const intro=[];
 const unitRe=/^((?:Unit|Module|Section|Chapter|Phần)\s*\d*[^:\n]{0,90}|Overview|Introduction|Giới thiệu)\s*[:–—-]?\s*(.*)$/i;
 const clean=s=>s.replace(/\*/g,'').replace(/`/g,'').replace(/^#{1,4}\s*/,'').trim();
 const splitTags=t=>t.replace(/^[^:]+:\s*/,'').split(/[;,]+(?![^()]*\))/).map(x=>x.replace(/^[-•+\s]+/,'').trim()).filter(Boolean);
 for(const line of lines){
  const c=clean(line);
  if(!c||/^[-=*_•\s]{2,}$/.test(c))continue;
  if(!cur&&(/master index/i.test(c)||/^(?:dưới đây là|tổng hợp|bản đồ|hợp nhất từ các phần|nhất từ các phần)/i.test(c))){intro.push(c);continue;}
   const um=c.match(unitRe);
   const isHeading=/^#{1,3}\s+/.test(line)||/^\*\*[^*]+\*\*/.test(line);
   if(um||(isHeading&&c.length<95&&!/lesson|^\d+\.\d+/i.test(c)&&!c.includes(':'))){
    const code=um?um[1].trim():c;
    const rest=um?(um[2]||''):'';
    const pg=c.match(/(?:trang|p\.|pp\.)\s*\d+(?:\s*[-–]\s*\d+)?/i)?.[0]||'';
    cur={code,title:rest.replace(/\([^)]*trang[^)]*\)/i,'').trim()||code,pages:pg,grammarFormulas:[],grammar:[],vocabulary:[],chunks:[],skills:[],lessons:[]};
    units.push(cur);lastLesson=null;
    continue;
   }
   if(!cur){intro.push(c);continue;}
   const itemText=c.replace(/^[-*•+]+\s*/,'').trim();
   if(!itemText||/^[-=*_]{2,}$/.test(itemText))continue;
   if(/^(?:công thức(?:\s+ngữ\s+pháp)?|ngữ pháp|grammar(?:\s+formulas?)?)\s*:/i.test(itemText)){
    const vals=splitTags(itemText);
    for(const v of vals)if(!cur.grammarFormulas.includes(v)&&cur.grammarFormulas.length<16)cur.grammarFormulas.push(v);
    cur.grammar=cur.grammarFormulas;
    if(lastLesson){lastLesson.grammar=[...(lastLesson.grammar||[]),...vals];}
   }else if(/^(?:mẫu câu|chunk(?:ing)?|trọng tâm mẫu câu|cụm câu|cấu trúc(?:\s+giao\s+tiếp)?|functional language|speaking patterns?)\s*:/i.test(itemText)){
    const vals=splitTags(itemText);
    for(const v of vals)if(!cur.chunks.includes(v)&&cur.chunks.length<16)cur.chunks.push(v);
    if(lastLesson){lastLesson.chunks=[...(lastLesson.chunks||[]),...vals];}
   }else if(/^(?:từ vựng|vocabulary|vocab|phát âm|pronunciation)\s*:/i.test(itemText)){
    const vals=splitTags(itemText);
    for(const v of vals)if(!cur.vocabulary.includes(v)&&cur.vocabulary.length<16)cur.vocabulary.push(v);
    if(lastLesson){lastLesson.vocabulary=[...(lastLesson.vocabulary||[]),...vals];}
   }else if(/^(?:kỹ năng|skills?|hoạt động|nghe|nói|đọc|viết|speaking|listening|reading|writing)\s*:/i.test(itemText)){
    const vals=splitTags(itemText);
    for(const v of vals)if(!cur.skills.includes(v)&&cur.skills.length<14)cur.skills.push(v);
    if(lastLesson){lastLesson.activities=[...(lastLesson.activities||[]),...vals];}
   }else if(/^(?:lesson\s*\d|^\d+\.\d+|video|review|communication|reading|speaking|listening|writing)/i.test(itemText)||!lastLesson){
    const pg=itemText.match(/\((?:trang|p\.|pp\.)\s*[^)]+\)/i)?.[0]?.slice(1,-1)||itemText.match(/(?:trang|p\.|pp\.)\s*\d+(?:\s*[-–]\s*\d+)?/i)?.[0]||'';
    const colon=itemText.indexOf(':');
    const lTitle=(colon>0&&colon<65)?itemText.slice(0,colon).trim():itemText;
    const lFocus=(colon>0&&colon<65)?itemText.slice(colon+1).trim():'';
    lastLesson={title:lTitle.replace(/\((?:trang|p\.|pp\.)\s*[^)]+\)/i,'').trim(),pages:pg,objective:lFocus,vocabulary:[],grammar:[],chunks:[],activities:[],focus:lFocus};
    cur.lessons.push(lastLesson);
   }else{
    lastLesson.focus=(lastLesson.focus?lastLesson.focus+' · ':'')+itemText;
   }
  }
  if(!units.length)return {structured:false,summary:intro.join(' '),units:[{code:'Nội dung chính',title:raw.slice(0,80),pages:'',grammarFormulas:[],grammar:[],vocabulary:[],chunks:[],skills:[],lessons:lines.slice(0,25).map(l=>({title:clean(l),pages:'',focus:''}))}]};
  return {structured:false,summary:intro.join(' '),units};
}
function bookProviderOptionsHtml(){
 const p=db.aiProviders||{};
 const count=[p.gemini,p.openai,p.claude].filter(Boolean).length;
 const opts=[['auto','Tự động dự phòng (Gemini / Claude / OpenAI)']];
 if(count>=2)opts.push(['multi','🤝 Đa AI phối hợp (Gemini + Claude + OpenAI)']);
 if(p.claude)opts.push(['claude','Ưu tiên Claude (Anthropic)']);
 if(p.openai)opts.push(['openai','Ưu tiên ChatGPT (OpenAI)']);
 if(p.gemini)opts.push(['gemini','Ưu tiên Gemini']);
 return opts.map(([k,v])=>'<option value="'+esc(k)+'">'+esc(v)+'</option>').join('');
}
function renderBookUnits(map,query='',resId=''){
 const q=fold(query);
 const indexed=(map?.units||[]).map((u,origIdx)=>({u,origIdx})).filter(({u})=>{
  if(!q)return true;
  return fold([u.code,u.title,u.pages,...(u.grammarFormulas||u.grammar||[]),...(u.vocabulary||[]),...(u.chunks||[]),...(u.skills||[]),...(u.lessons||[]).map(l=>[l.title,l.objective,l.focus,...(l.vocabulary||[]),...(l.grammar||[]),...(l.chunks||[]),...(l.activities||[])].join(' '))].join(' ')).includes(q);
 });
 if(!indexed.length)return '<p class="quiet">Không tìm thấy Unit hoặc chủ đề phù hợp với "'+esc(query)+'".</p>';
 return indexed.map(({u,origIdx},idx)=>{
  const headTitle=(u.title&&u.title!==u.code)?u.code+' · '+u.title:u.code;
  const gList=u.grammarFormulas||u.grammar||[];
  const chips=[
   ...gList.map(g=>'<span class="booktag gram">📐 Công thức: '+esc(g)+'</span>'),
   ...(u.chunks||[]).map(c=>'<span class="booktag chunk">💬 Mẫu câu: '+esc(c)+'</span>'),
   ...(u.vocabulary||[]).map(v=>'<span class="booktag vocab">🗣️ Từ vựng: '+esc(v)+'</span>'),
   ...(u.skills||[]).map(s=>'<span class="booktag skill">🎯 '+esc(s)+'</span>')
  ].join('');
  const lessons=(u.lessons||[]).map(l=>{
   const rows=[];
   if(l.objective||l.focus)rows.push('<div class="booklesson-row"><b>Mục tiêu & nội dung:</b> '+esc(l.objective||l.focus)+'</div>');
   if(l.vocabulary?.length)rows.push('<div class="booklesson-row"><b>🗣️ Từ vựng:</b> '+esc(l.vocabulary.join(', '))+'</div>');
   if(l.grammar?.length)rows.push('<div class="booklesson-row"><b>📐 Công thức:</b> '+esc(l.grammar.join(' | '))+'</div>');
   if(l.chunks?.length)rows.push('<div class="booklesson-row"><b>💬 Chunking:</b> '+esc(l.chunks.join(' | '))+'</div>');
   if(l.activities?.length)rows.push('<div class="booklesson-row"><b>🎯 Hoạt động:</b> '+esc(l.activities.join('; '))+'</div>');
   return '<div class="booklesson"><div class="booklesson-top"><strong>'+esc(l.title)+'</strong>'+(l.pages?'<span class="badge">'+esc(l.pages)+'</span>':'')+'</div>'+(rows.length?'<div class="booklesson-details">'+rows.join('')+'</div>':'')+'</div>';
  }).join('');
  const deepBtn=(resId&&db.ai)?'<div class="actions" style="justify-content:flex-end;margin-top:4px">'+button('🔍 Phân tích sâu Unit này (Từ vựng · Công thức · Chunking)','analyzeunit',resId+'|'+origIdx,'tinybtn','spark')+'</div>':'';
  return '<details class="bookunit" '+(q||idx<2?'open':'')+'><summary><span class="bookunit-title">'+esc(headTitle)+'</span><span class="actions">'+(u.pages?badge(u.pages):'')+(u.lessons?.length?badge(u.lessons.length+' bài','pending'):'')+'</span></summary><div class="bookunit-body">'+(chips?'<div class="booktags">'+chips+'</div>':'')+(lessons?'<div class="booklessons">'+lessons+'</div>':'<p class="quiet">Chưa tách bài học con.</p>')+deepBtn+'</div></details>';
 }).join('');
}
function renderBookMapHtml(d,id,query=''){
 const map=parseBookOutline(d.bookIndex,d.bookMap);
 if(!map)return '';
 const unitCount=map.units?.length||0;
 const lessonCount=(map.units||[]).reduce((n,u)=>n+(u.lessons?.length||0),0);
 return '<div class="bookmap" data-bookmap-id="'+esc(id)+'">'
  +'<div class="bookmap-head"><div><div class="badges" style="margin-bottom:6px">'+badge('🗺 '+unitCount+' phần / Unit')+badge(lessonCount+' bài học','pending')+(d.pageCount?badge(d.pageCount+' trang'):'')+(map.structured?badge('✨ Sơ đồ chuyên sâu'):badge('Chế độ xem nhanh','pending'))+'</div>'+(map.summary?'<p class="sub" style="margin:0">'+esc(map.summary)+'</p>':'')+'</div>'
  +'<div class="actions">'+(db.ai?'<select id="bookAiProvider" data-skip-field="1" aria-label="Chọn AI phân tích" style="width:auto;min-height:38px">'+bookProviderOptionsHtml()+'</select>'+button(map.structured?'✨ Phân tích chuẩn hóa lại sơ đồ':'✨ Chuẩn hóa sơ đồ chi tiết','structurebook',id,'btn','spark'):'')+(db.ai?button('✨ Tạo chương trình từ sách này','aiprogramfrombook',id,'outline','path'):'')+'</div></div>'
  +'<div class="toolbar" style="margin:10px 0"><input id="bookMapSearch" data-skip-field="1" aria-label="Tìm trong sách" placeholder="Tìm nhanh Unit, công thức, mẫu câu chunking, từ vựng, số trang…" value="'+esc(query)+'"></div>'
  +'<div id="bookMapUnits">'+renderBookUnits(map,query,id)+'</div>'
  +'</div>';
}
function viewBookMap(id){
 const r=rec('resource',id);if(!r)return;
 const d=r.data;
 modal('Bản đồ sách · '+d.title,
  (renderBookMapHtml(d,id)||'<p class="notice">Tài liệu này chưa có bản đồ cấu trúc. Bấm <b>AI đọc toàn bộ sách</b> để tạo.</p>')
  +'<div class="formactions"><div class="actions">'+button('Chỉnh sửa tài liệu','openrecord','resource|'+id,'outline','pen')+button('Đóng','close','','btn')+'</div></div>'
 );
}
function drawEditor(){
const {kind,id,d,version}=editor;let title,body,label='Lưu',extra='';
const localDraft=(!editor.parent&&kind!=='nested')?readLocalDraft(kind,id):null;
const draftBanner=localDraft?'<div class="notice" id="draftRestore"><div><strong>Có bản nháp trên thiết bị</strong> (lưu lúc '+hour(localDraft.savedAt)+').</div><div class="actions" style="margin-top:6px">'+button('Khôi phục bản nháp','restoredraft','','outline')+button('Bỏ bản nháp','discarddraft','','textbtn')+'</div></div>':'';
if(['lesson','plan','nested'].includes(kind)){
 title=kind==='plan'?'Kế hoạch riêng cho buổi dạy':kind==='nested'?'Giáo án cho buổi dự kiến':version?'Chỉnh sửa giáo án':'Tạo giáo án';
 if(kind==='plan'){const p=sess(editor.id);body=grid(field('pathId','Chương trình của học viên',d,'select',true,options(recs('path').filter(r=>r.data.personId===p?.personId),'Không gắn chương trình')))+lessonForm(d);}
 else body=lessonForm(d);
 if(kind==='lesson'){extra=button('Lưu nháp','draft','','outline');label='Lưu giáo án';}
}else if(kind==='template'||kind==='path'){
 title=kind==='template'?(version?'Chỉnh sửa chương trình mẫu':'Tạo chương trình mẫu'):'Chỉnh sửa chương trình của học viên';body=routeForm(d,kind);
}else if(kind==='activity'){title='Hoạt động tái sử dụng';body=grid(mapFields(d,activityFields));}
else if(kind==='resource'){
 const st=d.extractStatus||(d.extractedText?'read':d.fileId?'reference':'');
 const stBadge=st?badge(extractLabels[st]||st,st==='read'?'':st==='unreadable'?'warn':'pending'):'';
 const syncBadge=d.fileId?badge(d.storageScope==='local'?'💻 Chỉ lưu trên máy này':'☁ Đã đồng bộ',d.storageScope==='local'?'pending':''):'';
 const pageBadge=d.pageCount?badge(d.pageCount+' trang'):'';
 const aiIdxBadge=d.bookIndex||d.bookMap?badge('✨ Đã lập chỉ mục AI'):'';
 const totalChars=d.fullTextLength||(d.extractedText?d.extractedText.length:0);
 const resActions=(version>0&&d.fileId)?'<div class="actions" style="margin-bottom:10px">'+button(d.bookIndex?'✨ AI đọc lại toàn bộ sách':'✨ AI đọc toàn bộ sách','aiindexbook',id,'btn','spark')+button('Đọc lại chữ từ tệp','reextractbook',id,'outline')+'</div>':'';
 const mapHtml=renderBookMapHtml(d,id);
 body='<div class="badges" style="margin-bottom:10px">'+stBadge+pageBadge+aiIdxBadge+syncBadge+'</div>'
  +(d.extractNote?'<p class="sub">'+esc(d.extractNote)+'</p>':'')
  +resActions
  +(mapHtml?'<div style="margin:12px 0">'+mapHtml+'</div>':'')
  +grid(field('title','Tên tài liệu',d,'text',true)+(d.fileId?'':field('url','Đường dẫn tài liệu',d,'url',true))+field('notes','Ghi chú / nội dung do giáo viên nhập',d,'textarea',true))
  +(d.bookIndex||d.fileId?details('Chỉnh sửa bản đồ dạng văn bản thô',grid(field('bookIndex','Bản đồ cấu trúc toàn sách (dạng văn bản)',d,'textarea',true)),false):'')
  +(d.extractedText?details('Xem trước văn bản trích xuất từ tệp (tổng '+totalChars.toLocaleString('vi-VN')+' ký tự; hiển thị tối đa 24.000 ký tự đầu)','<pre class="report" style="max-height:220px;overflow:auto">'+esc(d.extractedText)+'</pre>',false):'');
 title='Tài liệu';
}
else if(kind==='review'){title='Ghi nhận sau buổi học';body=reviewForm(d);label='Lưu ghi nhận';}
else if(kind==='suggestion'){title='Đề xuất của AI';body=grid(field('title','Tên đề xuất',d,'text',true)+field('text','Bản nháp có thể chỉnh sửa',d,'textarea',true)+field('status','Quyết định',d,'select',true,{draft:'Lưu nháp',accepted:'Chấp nhận',ignored:'Bỏ qua'}));}
const stateText=version>0?'Đã lưu trên máy chủ':'Bản mới chưa lưu lên máy chủ';
modal(title,form(draftBanner+body,label,extra,stateText));}
function adjust(arr,i,action){if(action==='remove')arr.splice(i,1);else{const j=i+(action==='up'?-1:1);if(j>=0&&j<arr.length)[arr[j],arr[i]]=[arr[i],arr[j]];}}
function resetRows(type){const f=$('#editform'),d=editor.d;if(type==='act')$('#activityRows',f).innerHTML=activityRows(d);else $('#stepRows',f).innerHTML=stepRows(d,editor.kind);}
function addActivity(fromBank){const id=fromBank?$('#bankPick')?.value:'';if(fromBank&&!id){toast('Chọn một hoạt động từ ngân hàng.');return;}capture();editor.d.activities.push({...clone(rec('activity',id)?.data||{}),id:uid()});resetRows('act');}
async function saveEditor(draft=false){
const f=$('#editform');if(!f?.reportValidity())return;capture();const {kind,id,d,version,parent}=editor;
if(kind==='nested'){
 const si=parent.editStageIndex, pi=parent.editSessionIndex;
 if(Number.isInteger(si)&&Number.isInteger(pi)){parent.d.stages[si].sessions[pi].lesson=clone(d);}
 else if(parent.d.steps&&parent.editIndex!=null){parent.d.steps[parent.editIndex].lesson=clone(d);}
 editor=parent;editorDirty=true;drawEditor();return;
}
if(kind==='lesson')d.status=draft?'draft':'ready';
if(kind==='resource'&&!d.url&&!d.fileId)throw Error('Nhập đường dẫn tài liệu.');
if((kind==='template'||kind==='path')&&d.stages){
 const total=d.stages.reduce((n,st)=>n+(st.sessions?.length||0),0);
 if(d.sessions!==''&&d.sessions!=null&&Number(d.sessions)<0)throw Error('Tổng số buổi không hợp lệ.');
 if(!d.sessions&&total>0)d.sessions=total;
}
const st=$('#saveState');if(st){st.className='savestate';st.textContent='Đang lưu lên máy chủ…';}
await request('/api/records/'+kind+'/'+encodeURIComponent(id),apiJSON('PUT',{version,data:d}));
if(kind==='review'&&d.pathId&&d.plannedSessionId&&d.sessionProgress){
 const pr=rec('path',d.pathId);
 if(pr){
  const pd=normalizeProgramData(clone(pr.data),'path');
  for(const stg of pd.stages||[]){
   const ps=(stg.sessions||[]).find(x=>x.id===d.plannedSessionId);
   if(ps)ps.progress=d.sessionProgress;
  }
  await request('/api/records/path/'+encodeURIComponent(pr.id),apiJSON('PUT',{version:pr.version,data:pd}));
 }
}
clearLocalDraft(kind,id);editorDirty=false;
if(st){st.className='savestate saved';st.textContent='Đã lưu lên máy chủ lúc '+hour(Date.now());}
await reload();close(true);render();toast(draft?'Đã lưu giáo án nháp lên máy chủ.':'Đã lưu lên máy chủ.');
if(kind==='template'&&version===0){
 modal('Đã lưu chương trình mẫu', '<p>Chương trình <b>'+esc(d.title)+'</b> đã được lưu lên máy chủ.</p><p class="sub">Bước tiếp theo: bạn có thể áp dụng ngay chương trình này cho một học viên hoặc nhóm để tạo bản riêng và gắn vào lịch dạy.</p><div class="formactions">'+button('Để sau','close')+button('Áp dụng cho học viên hoặc nhóm','assign',id,'btn','users')+'</div>');
 return;
}
if(['plan','review'].includes(kind))showSession(id);
}
function selectedFilters(all){return [['book','Bộ sách'],['level','Trình độ'],['skill','Kỹ năng'],['type','Loại bài'],['duration','Số phút']].map(([k,n])=>'<select aria-label="Lọc '+n+'" data-filter="'+k+'"><option value="">'+n+'</option>'+[...new Set(all.map(r=>r.data[k]).filter(Boolean))].sort().map(v=>'<option value="'+esc(v)+'" '+(filters[k]===v?'selected':'')+'>'+esc(v)+'</option>').join('')+'</select>').join('');}
function lessonTile(r){const d=r.data,isDraft=d.status==='draft';return '<article class="itemcard">'+tile('book',isDraft?'gold':'mint')+'<h3>'+esc(d.title)+'</h3><div class="badges">'+badge(isDraft?'• Bản nháp':'✓ Sẵn sàng',isDraft?'pending':'')+[d.book,d.level,d.skill,d.duration&&d.duration+' phút'].filter(Boolean).map(n=>badge(n)).join('')+'</div><div class="actions">'+button('Mở giáo án','viewlesson',r.id,'textbtn')+button('Sao chép','copylesson',r.id,'textbtn')+'</div></article>';}
function lessonResults(){const all=recs('lesson'),rows=all.filter(r=>Object.entries(filters).every(([k,v])=>!v||str(r.data[k])===v)&&fold(JSON.stringify(r.data)).includes(fold(searchText)));
if(!rows.length)return '<div class="card">'+empty(all.length?'Không tìm thấy giáo án':'Chưa có giáo án. Hãy tạo giáo án đầu tiên của bạn.',all.length?'Thử đổi từ khóa hoặc bộ lọc.':'Tạo giáo án đầu tiên để dùng cho nhiều buổi dạy.',all.length?button('Xóa bộ lọc','clearfilter'):button('Tạo giáo án','newlesson','','btn','plus'))+'</div>';
if(lessonView==='list')return '<div class="gridlist">'+rows.map(lessonTile).join('')+'</div>';
const grouping=(rs,level)=>{if(level===3)return rs.map(r=>button(r.data.title,'viewlesson',r.id,'rowlink')).join('');const groups=new Map();for(const r of rs){const k=r.data[['book','unit','skill'][level]]||['Giáo án độc lập','Chưa phân unit','Kỹ năng chung'][level];if(!groups.has(k))groups.set(k,[]);groups.get(k).push(r);}return [...groups].map(([k,v])=>details(k,grouping(v,level+1),true)).join('');};return grouping(rows,0);}
function lessonList(){return pagehead('Thư viện giáo án','Soạn bài, lưu nháp và tái sử dụng cho từng lớp.',button('Tạo giáo án','newlesson','','btn','plus'))+'<div class="toolbar"><input id="lessonSearch" aria-label="Tìm giáo án" placeholder="Tìm tên bài, unit, chủ đề…" value="'+esc(searchText)+'">'+selectedFilters(recs('lesson'))+'</div>'+tabs({list:'Danh sách',tree:'Theo bộ sách'},lessonView,'lessonview')+'<div id="lessonResults">'+lessonResults()+'</div>';}
const definition=(label,v)=>v?'<p><b>'+esc(label)+'</b><br><span class="report">'+esc(v)+'</span></p>':'';
function lessonRead(d){return '<div class="badges">'+[d.book,d.unit,d.level,d.skill,d.duration&&d.duration+' phút'].filter(Boolean).map(v=>badge(v)).join('')+'</div>'+[...lessonCore.filter(([k])=>['pages','topic','type','audience'].includes(k)),...lessonContent].map(([k,t])=>definition(t,d[k])).join('')+(d.activities||[]).map((a,i)=>details((i+1)+'. '+(a.title||'Hoạt động')+(a.minutes?' · '+a.minutes+' phút':''),activityFields.slice(2).map(([k,t])=>definition(t,a[k])).join('')||'Chưa có hướng dẫn.',false)).join('')+definition('Bài tập về nhà',d.homework)+definition('Đánh giá',d.assessment)+definition('Ghi chú',d.notes)+resourcesRead(d);}
function viewLesson(id){const r=rec('lesson',id);modal(r.data.title,lessonRead(r.data)+'<div class="formactions">'+button('Xóa','delete','lesson|'+id,'textbtn danger')+button('Sao chép','copylesson',id)+button('Chỉnh sửa','editlesson',id,'btn','pen')+'</div>');}
function resourceLink(r){const d=r.data;if(d.fileId)return '<button type="button" class="textbtn"'+act('downloadfile',d.fileId+'|'+(d.filename||d.title))+'>'+esc(d.title)+'</button>';const href=/^https?:\/\//i.test(d.url)?d.url:'';return href?'<a class="textbtn" target="_blank" rel="noopener noreferrer" href="'+esc(href)+'">'+esc(d.title)+'</a>':esc(d.title);}
function resources(){const activity=resTab==='activity',rows=recs(resTab);return pagehead('Tài nguyên','Tài liệu, đáp án và hoạt động có thể dùng lại trong nhiều giáo án.',activity?button('Thêm hoạt động','newactivity','','btn','plus'):button('Gắn đường dẫn','newresource','','btn','plus')+(db.uploads?button('Tải tệp lên','upload'):''))
+tabs({resource:'Tài liệu & đáp án',activity:'Ngân hàng hoạt động'},resTab,'restab')+(!activity?'<p class="notice">Hỗ trợ trích xuất 100% văn bản từ tệp .txt, .md, .csv, .docx và PDF có lớp chữ. Với PDF scan hoặc giáo trình dày, bấm <b>AI đọc toàn bộ sách</b> để AI đọc hết các trang và lập bản đồ Unit cho việc soạn bài.</p>':'')+(rows.length?'<div class="gridlist">'+rows.map(r=>{
 const d=r.data, st=d.extractStatus||(d.extractedText?'read':d.fileId?'reference':'');
 const badges=!activity&&d.fileId?'<div class="badges">'+(st?badge(extractLabels[st]||st,st==='read'?'':st==='unreadable'?'warn':'pending'):'')+(d.pageCount?badge(d.pageCount+' trang'):'')+(d.bookIndex?badge('✨ Đã đọc toàn sách'):'')+badge(d.storageScope==='local'?'💻 Máy này':'☁ Đồng bộ',d.storageScope==='local'?'pending':'')+'</div>':'';
 return '<article class="itemcard">'+tile(activity?'layers':'folder',activity?'gold':'sky')+'<h3>'+(activity?esc(d.title):resourceLink(r))+'</h3>'+badges+'<p class="sub">'+esc(activity?d.goal:(d.notes||d.extractNote||''))+'</p><div class="actions">'+(!activity&&(d.bookIndex||d.bookMap)?button('🗺 Xem bản đồ sách','viewbookmap',r.id,'outline'):'')+(!activity&&d.fileId&&db.ai?button(d.bookIndex?'✨ Đọc lại AI':'✨ AI đọc toàn sách','aiindexbook',r.id,'textbtn'):'')+button('Chỉnh sửa','openrecord',r.kind+'|'+r.id,'textbtn')+button('Xóa','delete',r.kind+'|'+r.id,'textbtn danger')+'</div></article>';
}).join('')+'</div>':'<div class="card">'+empty(activity?'Chưa có hoạt động':'Chưa có tài liệu')+'</div>');}
function upload(){editor=null;modal('Tải tài liệu lên','<form id="uploadform">'+grid(field('title','Tên tài liệu',{},'text',true)+'<label class="field wide"><span>Chọn tệp (.txt, .md, .csv, .docx, .pdf có lớp chữ, ảnh, âm thanh — không giới hạn dung lượng; tự động chia nhỏ và ghép lại hoàn chỉnh)</span><input required type="file" name="file" accept=".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.png,.jpg,.jpeg,.webp,.gif,.mp3,.m4a,.ogg,.wav,.txt,.md,.csv,.json"></label>'+field('notes','Ghi chú / nội dung bổ sung do giáo viên nhập',{},'textarea',true))+'<div id="uploadProgress" style="display:none;margin:10px 0"><div class="pbar"><span id="uploadBar" style="width:0%"></span></div><small id="uploadStatus" class="sub"></small></div><div class="formerror" role="alert"></div>'+footer('Tải lên')+'</form>');}
