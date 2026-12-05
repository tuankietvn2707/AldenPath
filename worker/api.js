const kinds=new Set(["lesson","activity","resource","template","path","plan","review","suggestion"]);
const response=(data,status=200)=>Response.json(data,{status,headers:{"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
const problem=(message,status=400)=>response({error:message},status);
const safeId=id=>typeof id==="string" && /^[a-zA-Z0-9_-]{1,110}$/.test(id);
const instructions={
  evaluate:"Đánh giá mục tiêu theo trình độ, sự phù hợp hoạt động, thời lượng, cân bằng và phần thiếu. Mỗi mục có nhận xét và đề xuất sửa.",
  next:"Nêu lý do, phần dạy dở cần tiếp tục/rút gọn hoặc ôn, mục tiêu buổi tới, hoạt động theo phút, tài liệu và thông tin cần xác nhận.",
  progress:"Tách phần ghi nhận thực tế (đã học, dở dang, khó khăn, điểm mạnh) khỏi nhận xét và đề xuất của AI.",
  roadmap:"Phân tích tiến độ hiện tại của học viên so với lộ trình riêng (các bước đã hoàn thành, đang học, còn thiếu hoặc chậm tiến độ), đánh giá mức độ bám sát mục tiêu đầu ra và đề xuất điều chỉnh cụ thể cho các giai đoạn tiếp theo.",
  organize:"Sắp xếp ghi chú sau buổi học thành phần đã dạy, còn thiếu, tiếp thu, điểm mạnh, điểm yếu, lỗi và bài tập. Không suy diễn.",
  create:"Tạo bản nháp giáo án tiếng Anh theo yêu cầu ngôn ngữ. Chỉ trả về một JSON object hợp lệ (không markdown) với các trường: title, book, unit, pages, topic, audience, level, skill, goals, focus, duration, vocabulary, grammar, pronunciation, prep, homework, assessment, notes, activities. Các trường là chuỗi, trừ activities là mảng gồm title, minutes, goal, teacher, student, prompts, answers. Các trường chưa biết để trống.",
  program:"Xây dựng khung chương trình học tiếng Anh theo giai đoạn và từng buổi dự kiến. Nguyên tắc: không hứa mục tiêu đầu ra vượt quá trình độ đầu vào và tổng thời lượng; chỉ tham chiếu nội dung tài liệu thực sự có trong materials (không tự nhận bám sát sách nếu materials trống hoặc chưa đọc được). Chỉ trả về một JSON object hợp lệ (không markdown) gồm: title, audience, level, goals, sessions (số nguyên), sessionMinutes (số nguyên), frequency, durationNote, description, important, notes, stages (mảng). Mỗi phần tử trong stages gồm: title, goal, sessions (mảng buổi dự kiến). Mỗi buổi dự kiến gồm: topic, goal, focus, minutes (số nguyên), materialNote, notes, reviewNote. Tổng số buổi dự kiến trong các giai đoạn phải khớp đúng số sessions yêu cầu.",
  regen_stage:"Tạo lại DUY NHẤT một giai đoạn trong chương trình học dựa trên ngữ cảnh khóa học và số buổi cần thiết của giai đoạn đó, giữ mạch với các giai đoạn trước/sau. Chỉ trả về một JSON object hợp lệ (không markdown): {title, goal, sessions: [{topic, goal, focus, minutes, materialNote, notes, reviewNote}]}.",
  regen_session:"Tạo lại DUY NHẤT một buổi dự kiến trong giai đoạn, phù hợp với trình độ, thời lượng và các buổi liền kề. Chỉ trả về một JSON object hợp lệ (không markdown): {topic, goal, focus, minutes, materialNote, notes, reviewNote}."
};
function extractInteractionText(data){
  for(const step of [...(data?.steps||[])].reverse()){
    if(step?.type==="model_output"&&Array.isArray(step.content)){
      const txt=step.content.filter(c=>c?.type==="text"&&typeof c.text==="string").map(c=>c.text).join("\n").trim();
      if(txt)return txt;
    }
  }
  for(const out of [...(data?.outputs||[])].reverse()){
    if(out?.type==="text"&&typeof out.text==="string"&&out.text.trim())return out.text.trim();
  }
  return "";
}
function cleanJsonText(raw){
  return String(raw||"").trim().replace(/^```(?:json)?\s*/i,"").replace(/\s*```$/,"").trim();
}
function bytesToBase64(bytes){
  let bin="";
  for(let i=0;i<bytes.length;i+=8192)bin+=String.fromCharCode(...bytes.subarray(i,i+8192));
  return btoa(bin);
}
function base64ToBytes(b64){
  const raw=atob(b64);
  return Uint8Array.from(raw,c=>c.charCodeAt(0));
}
async function readBucketBytes(obj){
  if(!obj)return null;
  if(typeof obj.arrayBuffer==="function")return new Uint8Array(await obj.arrayBuffer());
  if(obj.body instanceof Uint8Array||ArrayBuffer.isView(obj.body))return new Uint8Array(obj.body.buffer,obj.body.byteOffset,obj.body.byteLength);
  if(obj.body instanceof ArrayBuffer)return new Uint8Array(obj.body);
  if(obj.body&&typeof obj.body.getReader==="function")return new Uint8Array(await new Response(obj.body).arrayBuffer());
  return null;
}
function parseLessonJson(raw){
  const lesson=JSON.parse(cleanJsonText(raw));
  if(typeof lesson.title!=="string"||!Array.isArray(lesson.activities))throw Error();
  return lesson;
}
function cleanSessionShape(s,defMin=60){
  return {topic:String(s?.topic||s?.title||"").trim(),goal:String(s?.goal||"").trim(),focus:String(s?.focus||"").trim(),minutes:Math.max(15,Math.min(300,Number(s?.minutes)||Number(defMin)||60)),materialNote:String(s?.materialNote||"").trim(),notes:String(s?.notes||"").trim(),reviewNote:String(s?.reviewNote||"").trim()};
}
function parseStageJson(raw,defMin=60){
  const st=JSON.parse(cleanJsonText(raw));
  if(typeof st?.title!=="string"||!Array.isArray(st?.sessions)||!st.sessions.length)throw Error();
  return {title:st.title.trim(),goal:String(st.goal||"").trim(),sessions:st.sessions.map(s=>cleanSessionShape(s,defMin))};
}
function parseSessionJson(raw,defMin=60){
  const s=JSON.parse(cleanJsonText(raw));
  if(typeof s?.topic!=="string"&&typeof s?.title!=="string")throw Error();
  return cleanSessionShape(s,defMin);
}
function parseProgramJson(raw){
  const p=JSON.parse(cleanJsonText(raw));
  if(typeof p?.title!=="string"||!Array.isArray(p?.stages)||!p.stages.length)throw Error();
  const defMin=Math.max(15,Math.min(300,Number(p.sessionMinutes)||60));
  const stages=p.stages.map(st=>({title:String(st?.title||"Giai đoạn").trim(),goal:String(st?.goal||"").trim(),sessions:Array.isArray(st?.sessions)?st.sessions.map(s=>cleanSessionShape(s,defMin)):[]})).filter(st=>st.sessions.length);
  if(!stages.length)throw Error();
  const total=stages.reduce((n,st)=>n+st.sessions.length,0);
  return {title:p.title.trim(),audience:String(p.audience||"").trim(),level:String(p.level||"").trim(),goals:String(p.goals||"").trim(),sessions:total,sessionMinutes:defMin,frequency:String(p.frequency||"").trim(),durationNote:String(p.durationNote||"").trim(),description:String(p.description||"").trim(),important:String(p.important||"").trim(),notes:String(p.notes||"").trim(),stages};
}
function strArr(v){
  if(Array.isArray(v))return v.map(x=>String(x||"").trim()).filter(Boolean).slice(0,24);
  if(typeof v==="string")return v.split(/[;\n]+(?![^()]*\))/).map(x=>x.trim()).filter(Boolean).slice(0,24);
  return [];
}
function cleanBookUnit(u,idx=0){
  const grammarFormulas=strArr(u?.grammarFormulas||u?.grammar);
  const vocabulary=strArr(u?.vocabulary);
  const chunks=strArr(u?.chunks||u?.sentencePatterns);
  const skills=strArr(u?.skills);
  const lessons=(Array.isArray(u?.lessons)?u.lessons:[]).map(l=>{
    const lVocab=strArr(l?.vocabulary);
    const lGram=strArr(l?.grammarFormulas||l?.grammar);
    const lChunks=strArr(l?.chunks||l?.sentencePatterns);
    const lAct=strArr(l?.activities||l?.skills);
    return {
      title:String(l?.title||"").trim(),
      pages:String(l?.pages||"").trim(),
      objective:String(l?.objective||"").trim(),
      vocabulary:lVocab,
      grammar:lGram,
      chunks:lChunks,
      activities:lAct,
      focus:String(l?.focus||"").trim()
    };
  }).filter(l=>l.title);
  return {
    code:String(u?.code||("Unit "+(idx+1))).trim(),
    title:String(u?.title||("Phần "+(idx+1))).trim(),
    pages:String(u?.pages||"").trim(),
    grammarFormulas,
    grammar:grammarFormulas,
    vocabulary,
    chunks,
    skills,
    lessons
  };
}
function parseBookMapJson(raw){
  const m=JSON.parse(cleanJsonText(raw));
  if(!Array.isArray(m?.units)||!m.units.length)throw Error("Invalid bookMap");
  return {
    summary:String(m.summary||"").trim(),
    units:m.units.map((u,idx)=>cleanBookUnit(u,idx)).filter(u=>u.title||u.lessons.length)
  };
}
function parseSingleUnitJson(raw,idx=0){
  const u=JSON.parse(cleanJsonText(raw));
  if(!u||typeof u!=="object"||(!u.title&&!Array.isArray(u.lessons)))throw Error("Invalid unit");
  return cleanBookUnit(u,idx);
}
function bookMapToText(map){
  const lines=[];
  if(map.summary)lines.push(map.summary,"");
  for(const u of map.units||[]){
    lines.push(`${u.code}${u.title&&!u.title.startsWith(u.code)?": "+u.title:""}${u.pages?" ("+u.pages+")":""}`);
    const gf=u.grammarFormulas||u.grammar||[];
    if(gf.length)lines.push("  - Công thức ngữ pháp: "+gf.join(" | "));
    if(u.vocabulary?.length)lines.push("  - Từ vựng trọng tâm: "+u.vocabulary.join(", "));
    if(u.chunks?.length)lines.push("  - Mẫu câu chunking: "+u.chunks.join(" | "));
    if(u.skills?.length)lines.push("  - Kỹ năng: "+u.skills.join(", "));
    for(const l of u.lessons||[]){
      lines.push(`  * ${l.title}${l.pages?" ("+l.pages+")":""}${l.objective?": "+l.objective:l.focus?": "+l.focus:""}`);
      if(l.vocabulary?.length)lines.push("    + Từ vựng: "+l.vocabulary.join(", "));
      if(l.grammar?.length)lines.push("    + Công thức: "+l.grammar.join(" | "));
      if(l.chunks?.length)lines.push("    + Chunking: "+l.chunks.join(" | "));
      if(l.activities?.length)lines.push("    + Hoạt động: "+l.activities.join("; "));
    }
    lines.push("");
  }
  return lines.join("\n").trim();
}
function mergeUniqueStrings(a=[],b=[],limit=24){
  const out=[...a];const seen=new Set(a.map(x=>x.toLowerCase()));
  for(const item of b){const k=item.toLowerCase();if(!seen.has(k)&&out.length<limit){seen.add(k);out.push(item);}}
  return out;
}
function normalizeUnitKey(u){
  const raw=String(u?.code||u?.title||"").toLowerCase().trim();
  const m=raw.match(/^(unit|module|chapter|section|review|phần)\s*(\d+)/i);
  if(m)return `${m[1].toLowerCase()} ${m[2]}`;
  return raw.replace(/[^a-z0-9\u00C0-\u1EF9]+/g," ").trim();
}
function mergeBookUnitLists(unitArrays){
  const merged=[], indexByKey=new Map();
  for(const arr of unitArrays){
    for(const u of arr||[]){
      const k=normalizeUnitKey(u);
      const existIdx=k?indexByKey.get(k):undefined;
      if(existIdx===undefined){
        if(k)indexByKey.set(k,merged.length);
        merged.push(cleanBookUnit(u,merged.length));
      }else{
        const cur=merged[existIdx];
        if((u.title||"").length>(cur.title||"").length&&u.title!==u.code)cur.title=u.title;
        if(u.pages&&!cur.pages)cur.pages=u.pages;
        cur.grammarFormulas=mergeUniqueStrings(cur.grammarFormulas,u.grammarFormulas||u.grammar,24);
        cur.grammar=cur.grammarFormulas;
        cur.vocabulary=mergeUniqueStrings(cur.vocabulary,u.vocabulary,24);
        cur.chunks=mergeUniqueStrings(cur.chunks,u.chunks,24);
        cur.skills=mergeUniqueStrings(cur.skills,u.skills,18);
        const lSeen=new Set((cur.lessons||[]).map(l=>l.title.toLowerCase().trim()));
        for(const l of u.lessons||[]){
          const lk=l.title.toLowerCase().trim();
          if(!lSeen.has(lk)){lSeen.add(lk);cur.lessons.push(l);}
        }
      }
    }
  }
  return merged;
}
function buildStructureGroups(partials,rawText,maxChars=22000){
  const chunks=[];
  if(Array.isArray(partials)&&partials.length){
    let buf="";
    for(const p of partials){
      if(buf&&buf.length+p.length>maxChars){chunks.push(buf);buf="";}
      if(p.length>maxChars){
        if(buf){chunks.push(buf);buf="";}
        for(let i=0;i<p.length;i+=maxChars)chunks.push(p.slice(i,i+maxChars));
      }else buf+=(buf?"\n\n":"")+p;
    }
    if(buf)chunks.push(buf);
    return chunks;
  }
  const sections=String(rawText||"").split(/\n(?=(?:#{1,3}\s*)?(?:\*\*)?(?:Unit|Module|Review|Phần)\s*\d+\b)/i);
  let buf="";
  for(const s of sections){
    if(buf&&buf.length+s.length>maxChars){chunks.push(buf);buf="";}
    if(s.length>maxChars){
      if(buf){chunks.push(buf);buf="";}
      for(let i=0;i<s.length;i+=maxChars)chunks.push(s.slice(i,i+maxChars));
    }else buf+=(buf?"\n":"")+s;
  }
  if(buf)chunks.push(buf);
  return chunks.length?chunks:[String(rawText||"").slice(0,maxChars)];
}
async function saveFullTextChunks(store,resourceId,fullText){
  const CHUNK_LEN=180000;
  const text=String(fullText||"");
  if(!text)return 0;
  const count=Math.ceil(text.length/CHUNK_LEN);
  const stamp=new Date().toISOString();
  for(let i=0;i<count;i++){
    const chunkId=`${resourceId}__t${i}`;
    const existing=await store.get("filetext",chunkId);
    const part=text.slice(i*CHUNK_LEN,(i+1)*CHUNK_LEN);
    await store.put("filetext",chunkId,{resourceId,index:i,text:part},existing?.version||0,stamp);
  }
  return count;
}
async function readFullText(store,resourceId,count){
  if(!store||!count)return "";
  const parts=[];
  for(let i=0;i<count;i++){
    const row=await store.get("filetext",`${resourceId}__t${i}`);
    if(row?.data?.text)parts.push(row.data.text);
  }
  return parts.join("");
}
async function deleteFullTextChunks(store,resourceId,count){
  if(!store||!count)return;
  const BATCH=15;
  for(let start=0;start<count;start+=BATCH){
    const end=Math.min(count,start+BATCH);
    await Promise.all(Array.from({length:end-start},async(_,k)=>{
      const c=await store.get("filetext",`${resourceId}__t${start+k}`);
      if(c)await store.remove("filetext",c.id,c.version);
    }));
  }
}
async function readResourceBytes(env,store,id,item){
  if(env.BUCKET){
    const obj=await env.BUCKET.get(id);
    const b=await readBucketBytes(obj);
    if(b)return b;
  }
  if(item?.inlineData)return base64ToBytes(item.inlineData);
  if(item?.chunkCount>0){
    const parts=[];let total=0;
    for(let i=0;i<item.chunkCount;i++){
      const c=await store.get("filechunk",`${id}__${i}`);
      if(!c?.data?.dataBase64)return null;
      const b=base64ToBytes(c.data.dataBase64);
      total+=b.length;parts.push(b);
    }
    const assembled=new Uint8Array(total);
    let off=0;for(const p of parts){assembled.set(p,off);off+=p.length;}
    return assembled;
  }
  return null;
}
function findRelevantTextExcerpts(fullText,queryTerms,maxChars=9000){
  if(!fullText)return "";
  const pages=fullText.split(/(?=--- Trang \d+ ---)/);
  const terms=[...new Set(String(queryTerms||"").toLowerCase().split(/[\s,.;:!?/\\()[\]{}"']+/).filter(w=>w.length>=3))].slice(0,16);
  if(!terms.length)return fullText.slice(0,maxChars);
  const scored=pages.map((p,idx)=>{
    const low=p.toLowerCase();
    let score=0;
    for(const t of terms){if(low.includes(t))score+=t.length>4?3:2;}
    return {idx,p,score};
  }).filter(x=>x.score>0).sort((a,b)=>b.score-a.score||a.idx-b.idx);
  if(!scored.length)return fullText.slice(0,maxChars);
  let out="";
  for(const item of scored){
    if(out.length+item.p.length>maxChars){
      if(!out)out=item.p.slice(0,maxChars);
      break;
    }
    out+=(out?"\n\n":"")+item.p;
  }
  return out;
}
async function uploadGeminiFile(env,bytes,mimeType,displayName){
  const start=await fetch("https://generativelanguage.googleapis.com/upload/v1beta/files",{
    method:"POST",
    headers:{
      "x-goog-api-key":env.GEMINI_API_KEY,
      "X-Goog-Upload-Protocol":"resumable",
      "X-Goog-Upload-Command":"start",
      "X-Goog-Upload-Header-Content-Length":String(bytes.byteLength),
      "X-Goog-Upload-Header-Content-Type":mimeType,
      "Content-Type":"application/json"
    },
    body:JSON.stringify({file:{display_name:String(displayName||"book-part").slice(0,120)}}),
    signal:AbortSignal.timeout(30000)
  });
  if(!start.ok)throw Error("Gemini file upload init failed ("+start.status+")");
  const uploadUrl=start.headers.get("x-goog-upload-url");
  if(!uploadUrl)throw Error("Missing Gemini upload URL");
  const fin=await fetch(uploadUrl,{
    method:"POST",
    headers:{
      "Content-Length":String(bytes.byteLength),
      "X-Goog-Upload-Offset":"0",
      "X-Goog-Upload-Command":"upload, finalize"
    },
    body:bytes,
    signal:AbortSignal.timeout(90000)
  });
  if(!fin.ok)throw Error("Gemini file upload failed ("+fin.status+")");
  const info=await fin.json();
  let file=info.file||info;
  for(let i=0;i<15 && file.state==="PROCESSING";i++){
    await new Promise(r=>setTimeout(r,1000));
    const poll=await fetch("https://generativelanguage.googleapis.com/v1beta/"+file.name,{headers:{"x-goog-api-key":env.GEMINI_API_KEY},signal:AbortSignal.timeout(15000)});
    if(poll.ok){const d=await poll.json();file=d.file||d;}
  }
  if(file.state==="FAILED")throw Error("Gemini file processing failed");
  return file;
}
async function deleteGeminiFile(env,fileName){
  if(!fileName||!env.GEMINI_API_KEY)return;
  try{await fetch("https://generativelanguage.googleapis.com/v1beta/"+fileName,{method:"DELETE",headers:{"x-goog-api-key":env.GEMINI_API_KEY},signal:AbortSignal.timeout(10000)});}catch{}
}
async function callGemini(env,sys,context,isCreate){
  const models=[...new Set([env.GEMINI_MODEL||env.AI_MODEL||"gemini-4-hydrogen","gemini-3.5-flash-lite"])];
  let lastStatus=502, input=context, uploadedFile=null;
  if(context&&typeof context==="object"&&!Array.isArray(context)&&context.pdfBytes){
    const mime=context.mime||"application/pdf";
    uploadedFile=await uploadGeminiFile(env,context.pdfBytes,mime,context.filename||"book-part.pdf");
    const partType=mime.startsWith("image/")?"image":"document";
    input=[{type:"text",text:String(context.text||"")},{type:partType,uri:uploadedFile.uri,mime_type:uploadedFile.mimeType||mime}];
  }
  const headers={"x-goog-api-key":env.GEMINI_API_KEY,"Content-Type":"application/json"};
  if(Array.isArray(input))headers["Api-Revision"]="2026-05-20";
  try{
    for(const model of models){
      let reply;
      try{reply=await fetch("https://generativelanguage.googleapis.com/v1beta/interactions",{method:"POST",headers,body:JSON.stringify({model,system_instruction:sys,input,store:false}),signal:AbortSignal.timeout(52000)});}catch{continue;}
      lastStatus=reply.status;
      if(reply.ok){const text=extractInteractionText(await reply.json());if(text)return {ok:true,text,provider:"Gemini ("+model+")"};}
      if([401,403].includes(reply.status))return {ok:false,status:reply.status,retryable:false};
    }
    return {ok:false,status:lastStatus,retryable:true};
  }finally{if(uploadedFile?.name)await deleteGeminiFile(env,uploadedFile.name);}
}
async function callOpenAI(env,sys,context,isCreate){
  const model=env.OPENAI_MODEL||"gpt-4.1-mini";
  let userContent=context;
  if(context&&typeof context==="object"&&!Array.isArray(context)&&context.pdfBytes){
    const mime=context.mime||"application/pdf";
    if(context.pdfBytes.byteLength>18*1024*1024)return {ok:false,status:413,retryable:true};
    const b64=bytesToBase64(context.pdfBytes);
    userContent=[
      {type:"text",text:String(context.text||"")},
      mime.startsWith("image/")
        ?{type:"image_url",image_url:{url:`data:${mime};base64,${b64}`}}
        :{type:"file",file:{filename:context.filename||"book-part.pdf",file_data:`data:${mime};base64,${b64}`}}
    ];
  }
  const args={model,messages:[{role:"system",content:sys},{role:"user",content:userContent}]};
  if(isCreate)args.response_format={type:"json_object"};
  let reply;
  try{reply=await fetch("https://api.openai.com/v1/chat/completions",{method:"POST",headers:{Authorization:"Bearer "+env.OPENAI_API_KEY,"Content-Type":"application/json"},body:JSON.stringify(args),signal:AbortSignal.timeout(52000)});}catch{return {ok:false,status:502,retryable:true};}
  if(!reply.ok)return {ok:false,status:reply.status,retryable:![401,403].includes(reply.status)};
  const text=(await reply.json()).choices?.[0]?.message?.content||"";
  return text?{ok:true,text,provider:"ChatGPT ("+model+")"}:{ok:false,status:502,retryable:true};
}
async function callClaude(env,sys,context){
  const apiKey=env.ANTHROPIC_API_KEY||env.CLAUDE_API_KEY;
  const model=env.CLAUDE_MODEL||"claude-sonnet-4-20250514";
  let userContent=context;
  if(context&&typeof context==="object"&&!Array.isArray(context)&&context.pdfBytes){
    const mime=context.mime||"application/pdf";
    if(context.pdfBytes.byteLength>18*1024*1024)return {ok:false,status:413,retryable:true};
    userContent=[
      {type:mime.startsWith("image/")?"image":"document",source:{type:"base64",media_type:mime,data:bytesToBase64(context.pdfBytes)}},
      {type:"text",text:String(context.text||"")}
    ];
  }
  let reply;
  try{reply=await fetch("https://api.anthropic.com/v1/messages",{method:"POST",headers:{"x-api-key":apiKey,"anthropic-version":"2023-06-01","Content-Type":"application/json"},body:JSON.stringify({model,max_tokens:6400,system:sys,messages:[{role:"user",content:userContent}]}),signal:AbortSignal.timeout(52000)});}catch{return {ok:false,status:502,retryable:true};}
  if(!reply.ok)return {ok:false,status:reply.status,retryable:![401,403].includes(reply.status)};
  const data=await reply.json();
  const text=(data.content||[]).filter(c=>c?.type==="text"&&typeof c.text==="string").map(c=>c.text).join("\n").trim();
  return text?{ok:true,text,provider:"Claude ("+model+")"}:{ok:false,status:502,retryable:true};
}
async function getIndexProgress(store,rid){
  if(!store)return null;
  const row=await store.get("filetext",`${rid}__idxprog`);
  return row?.data||null;
}
async function saveIndexBatchProgress(store,rid,mode,provider,totalBatches,pageCount,batchIndex,summary){
  if(!store)return;
  const key=`${rid}__idxprog`;
  const row=await store.get("filetext",key);
  const cur=row?.data&&row.data.mode===mode?row.data:{resourceId:rid,mode,totalBatches,pageCount,completed:{}};
  cur.provider=provider;
  cur.totalBatches=totalBatches;
  cur.pageCount=pageCount;
  cur.updatedAt=new Date().toISOString();
  cur.completed=cur.completed||{};
  cur.completed[String(batchIndex)]=summary;
  await store.put("filetext",key,cur,row?.version||0,cur.updatedAt);
}
async function clearIndexProgress(store,rid){
  if(!store)return;
  const row=await store.get("filetext",`${rid}__idxprog`);
  if(row)await store.remove("filetext",row.id,row.version);
}
async function runBookAi(env,providerPref,sys,input,isJson=false){
  const available=[
    env.GEMINI_API_KEY?["gemini",callGemini]:null,
    env.CLAUDE_API_KEY||env.ANTHROPIC_API_KEY?["claude",callClaude]:null,
    env.OPENAI_API_KEY?["openai",callOpenAI]:null
  ].filter(Boolean);
  if(!available.length)return {ok:false,status:503,text:""};
  const pref=String(providerPref||"auto");
  if(pref==="multi"&&available.length>=2){
    const settled=await Promise.all(available.map(async([k,fn])=>{
      try{const r=await fn(env,sys,input,isJson);return r.ok?{k,...r}:null;}catch{return null;}
    }));
    const okList=settled.filter(Boolean);
    if(okList.length>=2){
      const combined=okList.map(r=>`[Phân tích bởi ${r.provider}]\n${r.text}`).join("\n\n---\n\n");
      const synthSys=isJson
        ?"Bạn là chủ biên giáo trình tiếng Anh. Hãy tổng hợp các bản phân tích từ nhiều chuyên gia AI thành MỘT JSON duy nhất chuẩn xác nhất, giữ lại đầy đủ toàn bộ từ vựng, công thức ngữ pháp, mẫu câu chunking và hoạt động từng bài không bỏ sót chi tiết nào. Chỉ trả về JSON hợp lệ."
        :"Bạn là chủ biên giáo trình tiếng Anh. Hãy tổng hợp các bản phân tích từ nhiều AI thành MỘT bản phân tích hoàn chỉnh, sâu sắc nhất; giữ lại đầy đủ nhất tất cả từ vựng, công thức ngữ pháp, mẫu câu chunking giao tiếp và nội dung từng phần.";
      for(const [,fn] of available){
        try{
          const m=await fn(env,synthSys,combined.slice(0,60000),isJson);
          if(m.ok)return {ok:true,text:m.text,provider:"Đa AI ("+okList.map(x=>x.provider).join(" + ")+")"};
        }catch{}
      }
      return {ok:true,text:okList[0].text,provider:okList[0].provider};
    }
    if(okList.length===1)return okList[0];
  }
  const ordered=(pref!=="auto"&&pref!=="multi")?[...available.filter(([k])=>k===pref),...available.filter(([k])=>k!==pref)]:available;
  let lastStatus=502;
  for(const [,fn] of ordered){
    try{
      const res=await fn(env,sys,input,isJson);
      if(res.ok)return res;
      lastStatus=res.status||502;
      if(!res.retryable)break;
    }catch{lastStatus=502;}
  }
  return {ok:false,status:lastStatus,text:""};
}
async function assist(env,body,store=null){
  const available=[
    env.GEMINI_API_KEY?["gemini",callGemini]:null,
    env.OPENAI_API_KEY?["openai",callOpenAI]:null,
    (env.ANTHROPIC_API_KEY||env.CLAUDE_API_KEY)?["claude",callClaude]:null
  ].filter(Boolean);
  if(!available.length)return problem("AI chưa được cấu hình. Giáo viên vẫn có thể tạo và lưu kế hoạch thủ công.",503);
  if(!Object.hasOwn(instructions,body.mode))return problem("Tác vụ AI không hợp lệ.");
  const ctxObj=body.context&&typeof body.context==="object"?{...body.context}:{};
  if(store&&Array.isArray(ctxObj.resourceIds)&&ctxObj.resourceIds.length){
    const queryStr=[ctxObj.topic,ctxObj.unit,ctxObj.pages,ctxObj.goals,ctxObj.lessonGoal,ctxObj.stageTitle,ctxObj.customRequests].filter(Boolean).join(" ");
    const deepExcerpts=[];
    for(const rid of ctxObj.resourceIds.slice(0,4)){
      const r=await store.get("resource",rid);
      if(!r?.data)continue;
      if(r.data.fullTextChunks>0){
        const ft=await readFullText(store,rid,r.data.fullTextChunks);
        const ex=findRelevantTextExcerpts(ft,queryStr,6500);
        if(ex)deepExcerpts.push({ten:r.data.title,trichDoanTrangLienQuan:ex});
      }
    }
    if(deepExcerpts.length)ctxObj.noiDungChiTietTuSach=deepExcerpts;
  }
  const context=JSON.stringify(ctxObj);
  if(context.length>70000)return problem("Nội dung quá dài. Hãy thu gọn ghi chú hoặc phạm vi buổi học.",413);
  const sys="Bạn là trợ lý chuyên môn cho giáo viên tiếng Anh Alden. Trả lời tiếng Việt hoặc theo yêu cầu ngôn ngữ. Chỉ sử dụng nội dung tài liệu thực sự có trong dữ liệu gửi kèm; không tự nhận đã đọc sách/file nếu không có văn bản trích xuất. Khi thiếu thông tin, nêu rõ. "+instructions[body.mode];
  const pref=String(body.provider||"auto");
  const ordered=pref!=="auto"?[...available.filter(([k])=>k===pref),...available.filter(([k])=>k!==pref)]:available;
  const jsonModes=new Set(["create","program","regen_stage","regen_session"]);
  let lastStatus=502, used="", content="";
  for(const [,fn] of ordered){
    const res=await fn(env,sys,context,jsonModes.has(body.mode));
    if(res.ok){content=res.text;used=res.provider;break;}
    lastStatus=res.status||502;
    if(!res.retryable)break;
  }
  if(!content)return problem("Các nhà cung cấp AI đang bận hoặc lỗi ("+lastStatus+"). Vui lòng thử lại sau.",502);
  if(body.mode==="create"){try{return response({lesson:parseLessonJson(content),provider:used});}catch{return problem("Bản nháp giáo án trả về sai cấu trúc. Hãy thử lại.",502);}}
  if(body.mode==="program"){try{return response({program:parseProgramJson(content),provider:used});}catch{return problem("Khung chương trình trả về sai cấu trúc. Hãy thử lại.",502);}}
  if(body.mode==="regen_stage"){try{return response({stage:parseStageJson(content,body.context?.sessionMinutes),provider:used});}catch{return problem("Giai đoạn trả về sai cấu trúc. Hãy thử lại.",502);}}
  if(body.mode==="regen_session"){try{return response({session:parseSessionJson(content,body.context?.sessionMinutes),provider:used});}catch{return problem("Buổi dự kiến trả về sai cấu trúc. Hãy thử lại.",502);}}
  return response({text:content,provider:used});
}
async function api(request,env,readTutorFlow){
  const url=new URL(request.url),p=url.pathname,method=request.method;
  if(p==="/api/auth/config" && method==="GET"){
    const projectId=env.FIREBASE_ALDEN_PROJECT_ID||"";
    const apiKey=env.FIREBASE_WEB_API_KEY||"";
    const authDomain=env.FIREBASE_AUTH_DOMAIN||(projectId?projectId+".firebaseapp.com":"");
    return response({projectId,apiKey,authDomain,configured:!!(projectId&&apiKey),localPreview:env.ALDEN_LOCAL_PREVIEW==="true"});
  }
  const fwdHost=request.headers.get("x-forwarded-host");
  const fwdProto=(request.headers.get("x-forwarded-proto")||"https").split(",")[0].trim();
  const reqOrigin=request.headers.get("origin");
  const originOk=!reqOrigin||reqOrigin===url.origin||(fwdHost&&reqOrigin===`${fwdProto}://${fwdHost}`);
  if(method!=="GET" && (request.headers.get("sec-fetch-site")==="cross-site" || !originOk))return problem("Nguồn gửi không hợp lệ.",403);
  const authHeader=request.headers.get("authorization")||"";
  let ownerId=null, authUser=null;
  if(authHeader.startsWith("Bearer ")){
    try{
      authUser=await verifyFirebaseIdToken(authHeader.slice(7).trim(), env.FIREBASE_ALDEN_PROJECT_ID);
      ownerId=authUser.uid;
    }catch{
      return problem("Phiên đăng nhập không hợp lệ hoặc đã hết hạn.",401);
    }
  }else{
    // Identity headers are supplied by Sites dispatch, behind owner-only access.
    const ownerEmail = env.ALDEN_OWNER_EMAIL || "vntuankiet@icloud.com";
    if(env.ALDEN_LOCAL_PREVIEW !== "true" && (!request.headers.get("oai-authenticated-user-id") || request.headers.get("oai-authenticated-user-email")?.toLowerCase() !== ownerEmail.toLowerCase())) return problem("Bạn chưa được cấp quyền truy cập không gian này.",403);
  }
  if(p==="/api/firebase/migrate" && method==="POST")return firebaseMigration(env);
  if(env.DATA_MIGRATION_LOCK==="true" && method!=="GET")return problem("Đang chuyển dữ liệu. Vui lòng quay lại sau.",423);
  const hasStore=!!(env.DB||env.DATA_BACKEND==="firestore");
  const store=hasStore?recordStore(env,ownerId):null;
  if(p==="/api/ai" && method==="POST")return assist(env,await request.json(),store);
  if(!store)return problem("Kho dữ liệu chưa được cấu hình.",503);
  if(p==="/api/backup" && method==="GET"){
    const records=(await store.list()).filter(r=>r.kind!=="filechunk"&&r.kind!=="filetext");
    const files=records.filter(r=>r.kind==="resource" && r.data.fileId).map(r=>({id:r.id,filename:r.data.filename,url:"/api/file/"+encodeURIComponent(r.data.fileId),storage:env.BUCKET?"r2":"synced",included:false}));
    return new Response(JSON.stringify({format:"alden-path-backup",schemaVersion:1,exportedAt:new Date().toISOString(),storage:storageStatus(env),records,files},null,2),{headers:{"Content-Type":"application/json; charset=utf-8","Content-Disposition":"attachment; filename=alden-path-backup.json","Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
  }
  if(p==="/api/workspace" && method==="GET"){
    const records=(await store.list()).filter(r=>r.kind!=="filechunk"&&r.kind!=="filetext");
    const extra=records.filter(r=>r.kind==="plan"||r.kind==="review").map(r=>r.id);
    const tf=await readTutorFlow(new Date(),extra,env);
    return response({storage:storageStatus(env),records,...tf,ai:!!(env.GEMINI_API_KEY||env.OPENAI_API_KEY||env.ANTHROPIC_API_KEY||env.CLAUDE_API_KEY),aiProviders:{gemini:!!env.GEMINI_API_KEY,openai:!!env.OPENAI_API_KEY,claude:!!(env.ANTHROPIC_API_KEY||env.CLAUDE_API_KEY)},uploads:true});
  }
  if(p==="/api/uploads/chunk" && method==="POST"){
    if(Number(request.headers.get("content-length"))>450*1024)return problem("Mảnh dữ liệu vượt quá giới hạn cho phép.",413);
    const form=await request.formData();
    const uploadId=String(form.get("uploadId")||"");
    const index=Number(form.get("index"));
    const totalChunks=Number(form.get("totalChunks"));
    const chunk=form.get("chunk");
    if(!safeId(uploadId)||!Number.isInteger(index)||!Number.isInteger(totalChunks)||index<0||index>=totalChunks||totalChunks<1)return problem("Thông tin mảnh tải lên không hợp lệ.");
    if(typeof chunk?.arrayBuffer!=="function"||!chunk.size||chunk.size>300*1024)return problem("Kích thước mảnh tải lên không hợp lệ.");
    const buf=await chunk.arrayBuffer();
    if(env.BUCKET){
      await env.BUCKET.put(`tmp_${uploadId}_${index}`,buf);
    }else{
      const chunkId=`${uploadId}__${index}`;
      const existing=await store.get("filechunk",chunkId);
      const ok=await store.put("filechunk",chunkId,{uploadId,index,dataBase64:bytesToBase64(new Uint8Array(buf)),size:buf.byteLength},existing?.version||0,new Date().toISOString());
      if(!ok)return problem("Không thể lưu mảnh dữ liệu ("+index+").",409);
    }
    return response({ok:true,index});
  }
  if(p==="/api/uploads/complete" && method==="POST"){
    const body=await request.json().catch(()=>({}));
    const uploadId=String(body.uploadId||"");
    const totalChunks=Number(body.totalChunks);
    const filename=String(body.filename||"");
    const declaredSize=Number(body.size);
    if(!safeId(uploadId)||!Number.isInteger(totalChunks)||totalChunks<1||!filename)return problem("Thông tin ghép tệp không hợp lệ.");
    if(!/\.(pdf|docx?|pptx?|xlsx?|png|jpe?g|webp|gif|mp3|m4a|ogg|wav|txt|md|csv|json)$/i.test(filename))return problem("Định dạng tệp chưa hỗ trợ.");
    let totalBytes=0;
    const sampleParts=[];let sampleBytes=0;const SAMPLE_CHUNKS=25;
    const BATCH=15;
    if(totalChunks>SAMPLE_CHUNKS){
      const [firstObj,lastObj]=env.BUCKET
        ? await Promise.all([env.BUCKET.get(`tmp_${uploadId}_0`),env.BUCKET.get(`tmp_${uploadId}_${totalChunks-1}`)])
        : await Promise.all([store.get("filechunk",`${uploadId}__0`),store.get("filechunk",`${uploadId}__${totalChunks-1}`)]);
      const firstBytes=env.BUCKET?await readBucketBytes(firstObj):(firstObj?.data?.dataBase64?base64ToBytes(firstObj.data.dataBase64):null);
      const lastBytes=env.BUCKET?await readBucketBytes(lastObj):(lastObj?.data?.dataBase64?base64ToBytes(lastObj.data.dataBase64):null);
      if(!firstBytes)return problem("Thiếu phần dữ liệu đầu tiên. Vui lòng tải lại.",400);
      if(!lastBytes)return problem("Thiếu phần dữ liệu cuối cùng. Vui lòng tải lại.",400);
      totalBytes=Number.isFinite(declaredSize)&&declaredSize>0?declaredSize:totalChunks*(firstBytes.length||240*1024);
      const readLimit=Math.min(totalChunks,SAMPLE_CHUNKS);
      for(let start=0;start<readLimit;start+=BATCH){
        const end=Math.min(readLimit,start+BATCH);
        const batch=await Promise.all(Array.from({length:end-start},async(_,k)=>{
          const i=start+k;
          if(env.BUCKET)return readBucketBytes(await env.BUCKET.get(`tmp_${uploadId}_${i}`));
          const row=await store.get("filechunk",`${uploadId}__${i}`);
          return row?.data?.dataBase64?base64ToBytes(row.data.dataBase64):null;
        }));
        for(const b of batch){
          if(b){sampleParts.push(b);sampleBytes+=b.length;}
        }
      }
    }else{
      for(let start=0;start<totalChunks;start+=BATCH){
        const end=Math.min(totalChunks,start+BATCH);
        const batch=await Promise.all(Array.from({length:end-start},async(_,k)=>{
          const i=start+k;
          if(env.BUCKET){
            const b=await readBucketBytes(await env.BUCKET.get(`tmp_${uploadId}_${i}`));
            return b?{i,bytes:b}:null;
          }
          const row=await store.get("filechunk",`${uploadId}__${i}`);
          if(!row?.data?.dataBase64)return null;
          return {i,bytes:base64ToBytes(row.data.dataBase64)};
        }));
        for(let k=0;k<batch.length;k++){
          const item=batch[k];
          if(!item)return problem("Thiếu phần dữ liệu "+(start+k)+". Vui lòng tải lại.",400);
          totalBytes+=item.bytes.length;
          if(start+k<SAMPLE_CHUNKS){
            sampleParts.push(item.bytes);
            sampleBytes+=item.bytes.length;
          }
        }
      }
    }
    if(totalBytes<=0)return problem("Tệp trống.",400);
    const sampleBuf=new Uint8Array(sampleBytes);
    let sOff=0;for(const part of sampleParts){sampleBuf.set(part,sOff);sOff+=part.length;}
    let ext={text:"",status:"reference",note:"Tệp dung lượng lớn đã lưu hoàn chỉnh theo từng mảnh."};
    try{
      if(totalChunks<=SAMPLE_CHUNKS || !/\.docx$/i.test(filename)){
        ext=await extractDocumentText(filename,sampleBuf.buffer,env);
        if(totalChunks>SAMPLE_CHUNKS && ext.status==="read")ext={...ext,status:"partial",note:"Tệp lớn đã lưu hoàn chỉnh theo từng mảnh; đã trích xuất văn bản từ phần đầu tệp."};
      }else{
        ext={text:"",status:"reference",note:"Tệp DOCX dung lượng lớn đã lưu hoàn chỉnh theo từng mảnh. Hãy dán mục lục hoặc ghi chú vào ô Ghi chú nếu cần AI tham khảo."};
      }
    }catch{
      ext={text:"",status:"unreadable",note:"Tệp đã được lưu hoàn chỉnh theo từng mảnh nhưng không thể trích xuất văn bản tự động."};
    }
    const storageScope=(env.ALDEN_LOCAL_PREVIEW==="true"&&env.BUCKET)?"local":"synced";
    if(env.BUCKET){
      const pumpChunks=async(push,finish,fail)=>{
        try{
          for(let i=0;i<totalChunks;i++){
            const b=await readBucketBytes(await env.BUCKET.get(`tmp_${uploadId}_${i}`));
            if(!b)throw Error("Missing chunk "+i);
            await push(b);
          }
          await finish();
        }catch(e){await fail(e);}
      };
      if(typeof FixedLengthStream!=="undefined"){
        const {readable,writable}=new FixedLengthStream(totalBytes);
        const writer=writable.getWriter();
        const putPromise=env.BUCKET.put(uploadId,readable);
        await pumpChunks(b=>writer.write(b),()=>writer.close(),e=>writer.abort(e));
        await putPromise;
      }else{
        const stream=new ReadableStream({
          async start(controller){
            await pumpChunks(b=>controller.enqueue(b),()=>controller.close(),e=>controller.error(e));
          }
        });
        await env.BUCKET.put(uploadId,stream);
      }
      for(let i=0;i<totalChunks;i+=BATCH){
        await Promise.all(Array.from({length:Math.min(BATCH,totalChunks-i)},(_,k)=>env.BUCKET.delete(`tmp_${uploadId}_${i+k}`)));
      }
      if(env.PDF_HELPER?.extract && /\.pdf$/i.test(filename)){
        try{ext=await extractDocumentText(filename,sampleBuf.buffer,{...env,_pdfFileId:uploadId});}catch{}
      }
    }
    const fullTextChunks=ext.fullText?await saveFullTextChunks(store,uploadId,ext.fullText):0;
    const data={title:String(body.title||filename).slice(0,220),filename,fileId:uploadId,size:totalBytes,notes:String(body.notes||"").slice(0,5000),extractStatus:ext.status,extractNote:ext.note,storageScope,chunkCount:env.BUCKET?0:totalChunks,...(ext.text?{extractedText:ext.text}:{}),...(fullTextChunks?{fullTextChunks,fullTextLength:ext.fullText.length}:{}),...(ext.pageCount?{pageCount:ext.pageCount,nonEmptyPages:ext.nonEmptyPages||0}:{})};
    try{if(!await store.put("resource",uploadId,data,0,new Date().toISOString()))throw Error("Upload metadata conflict");}
    catch(err){if(env.BUCKET)await env.BUCKET.delete(uploadId);await deleteFullTextChunks(store,uploadId,fullTextChunks);throw err;}
    return response({id:uploadId,extractStatus:ext.status,extractNote:ext.note,storageScope,size:totalBytes,chunkCount:data.chunkCount,pageCount:data.pageCount||0,fullTextLength:data.fullTextLength||0},201);
  }
  if(p==="/api/uploads" && method==="POST"){
    if(Number(request.headers.get("content-length"))>16*1024*1024)return problem("Tệp vượt quá 15 MB.",413);
    const form=await request.formData(), file=form.get("file");
    if(typeof file?.arrayBuffer!=="function" || file.size>15*1024*1024 || !file.size)return problem("Chọn tệp từ 1 byte đến 15 MB.");
    if(!/\.(pdf|docx?|pptx?|xlsx?|png|jpe?g|webp|gif|mp3|m4a|ogg|wav|txt|md|csv|json)$/i.test(file.name))return problem("Định dạng tệp chưa hỗ trợ.");
    const buf=await file.arrayBuffer();
    if(!env.BUCKET && file.size>300*1024)return problem("Tệp trên 300 KB cần tải theo dạng chia nhỏ (chunking).",413);
    const id=crypto.randomUUID();
    const ext=await extractDocumentText(file.name,buf,env);
    const canInline=file.size<=300*1024 && (env.DATA_BACKEND==="firestore" || !env.BUCKET);
    const storageScope=(!env.BUCKET || (env.DATA_BACKEND==="firestore" && canInline)) ? "synced" : (env.ALDEN_LOCAL_PREVIEW==="true" ? "local" : "synced");
    const fullTextChunks=ext.fullText && ext.fullText.length>24000?await saveFullTextChunks(store,id,ext.fullText):0;
    const data={title:String(form.get("title")||file.name).slice(0,220),filename:file.name,fileId:id,size:file.size,notes:String(form.get("notes")||"").slice(0,5000),extractStatus:ext.status,extractNote:ext.note,storageScope,...(ext.text?{extractedText:ext.text}:{}),...(fullTextChunks?{fullTextChunks,fullTextLength:ext.fullText.length}:{}),...(ext.pageCount?{pageCount:ext.pageCount,nonEmptyPages:ext.nonEmptyPages||0}:{})};
    if(env.BUCKET){await env.BUCKET.put(id,buf);}
    if(canInline){
      data.inlineData=bytesToBase64(new Uint8Array(buf));
    }
    try{if(!await store.put("resource",id,data,0,new Date().toISOString()))throw Error("Upload metadata conflict");}
    catch(err){if(env.BUCKET)await env.BUCKET.delete(id);await deleteFullTextChunks(store,id,fullTextChunks);throw err;}
    return response({id,extractStatus:ext.status,extractNote:ext.note,storageScope,pageCount:data.pageCount||0,fullTextLength:data.fullTextLength||0},201);
  }
  if(p.startsWith("/api/file/") && method==="GET"){
    const id=p.slice(10);if(!safeId(id))return problem("Không tìm thấy tệp.",404);
    const row=await store.get("resource",id);
    const item=row?.data;if(item?.fileId!==id)return problem("Không tìm thấy tệp.",404);
    let body=null;
    if(env.BUCKET){const obj=await env.BUCKET.get(id);if(obj)body=obj.body;}
    if(!body && item.inlineData){body=base64ToBytes(item.inlineData);}
    if(!body && item.chunkCount>0){
      const totalChunks=item.chunkCount;
      let idx=0;
      body=new ReadableStream({
        async pull(controller){
          if(idx>=totalChunks){controller.close();return;}
          const c=await store.get("filechunk",`${id}__${idx++}`);
          if(!c?.data?.dataBase64){controller.error(Error("Missing chunk"));return;}
          controller.enqueue(base64ToBytes(c.data.dataBase64));
        }
      });
    }
    if(!body)return problem("Không tìm thấy tệp.",404);
    const headers={"Content-Type":"application/octet-stream","Content-Disposition":"attachment; filename*=UTF-8''"+encodeURIComponent(item.filename),"X-Content-Type-Options":"nosniff","Cache-Control":"no-store"};
    if(item.size)headers["Content-Length"]=String(item.size);
    return new Response(body,{headers});
  }
  const resAct=/^\/api\/resources\/([\w-]+)\/(reextract|index-plan|index-batch|index-save|index-reset|structure-index|analyze-unit)$/.exec(p);
  if(resAct && method==="POST"){
    const [,rid,action]=resAct;
    if(!safeId(rid))return problem("Không tìm thấy tài liệu.",404);
    const row=await store.get("resource",rid);
    if(!row?.data)return problem("Không tìm thấy tài liệu.",404);
    const item=row.data;
    if(action==="reextract"){
      const fileId=item.fileId||rid;
      const bufBytes=env.PDF_HELPER&&env.BUCKET?null:await readResourceBytes(env,store,fileId,item);
      if(!bufBytes&&!(env.PDF_HELPER&&env.BUCKET))return problem("Không tìm thấy tệp gốc để trích xuất lại.",404);
      const ext=await extractDocumentText(item.filename||item.title||"book.pdf",bufBytes?bufBytes.buffer:new ArrayBuffer(0),{...env,_pdfFileId:fileId});
      if(item.fullTextChunks)await deleteFullTextChunks(store,rid,item.fullTextChunks);
      const fullTextChunks=ext.fullText?await saveFullTextChunks(store,rid,ext.fullText):0;
      const nextData={...item,extractStatus:ext.status,extractNote:ext.note,extractedText:ext.text||"",fullTextChunks,fullTextLength:ext.fullText?.length||0,...(ext.pageCount?{pageCount:ext.pageCount,nonEmptyPages:ext.nonEmptyPages||0}:{})};
      if(!await store.put("resource",rid,nextData,row.version,new Date().toISOString()))return problem("Dữ liệu vừa thay đổi. Vui lòng thử lại.",409);
      return response({id:rid,extractStatus:nextData.extractStatus,extractNote:nextData.extractNote,pageCount:nextData.pageCount||0,nonEmptyPages:nextData.nonEmptyPages||0,fullTextLength:nextData.fullTextLength});
    }
    if(!env.GEMINI_API_KEY&&!env.OPENAI_API_KEY&&!env.ANTHROPIC_API_KEY&&!env.CLAUDE_API_KEY)return problem("Cần cấu hình ít nhất một khóa API AI (Gemini, OpenAI hoặc Claude) để AI đọc tài liệu.",503);
    if(action==="index-reset"){
      await clearIndexProgress(store,rid);
      return response({ok:true});
    }
    if(action==="index-plan"){
      let curRow=row, cur=item;
      if(!cur.pageCount&&/\.pdf$/i.test(cur.filename||"")&&env.PDF_HELPER&&cur.fileId){
        const ext=await extractDocumentText(cur.filename,new ArrayBuffer(0),{...env,_pdfFileId:cur.fileId});
        const fullTextChunks=ext.fullText?await saveFullTextChunks(store,rid,ext.fullText):0;
        const nextData={...cur,extractStatus:cur.bookIndex?"read":ext.status,extractNote:ext.note,...(ext.text?{extractedText:ext.text}:{}),fullTextChunks,fullTextLength:ext.fullText?.length||0,...(ext.pageCount?{pageCount:ext.pageCount,nonEmptyPages:ext.nonEmptyPages||0}:{})};
        if(await store.put("resource",rid,nextData,curRow.version,new Date().toISOString())){cur=nextData;curRow=await store.get("resource",rid);}
      }
      const saved=await getIndexProgress(store,rid);
      const wrapPlan=plan=>{
        const matchSaved=saved&&saved.mode===plan.mode&&saved.completed&&Object.keys(saved.completed).length>0;
        return response({...plan,savedProgress:matchSaved?{completed:saved.completed,completedCount:Object.keys(saved.completed).length,provider:saved.provider||"auto",updatedAt:saved.updatedAt}:null});
      };
      const hasRichText=(cur.fullTextChunks>0&&(cur.fullTextLength||0)>=500)||(cur.extractedText&&cur.extractedText.length>=500&&(!cur.pageCount||(cur.nonEmptyPages||0)>=Math.max(1,cur.pageCount*0.5)));
      if(hasRichText){
        const fullText=cur.fullTextChunks?await readFullText(store,rid,cur.fullTextChunks):cur.extractedText;
        const STEP=24000;
        const batches=[];
        for(let off=0;off<fullText.length;off+=STEP){
          const end=Math.min(fullText.length,off+STEP);
          batches.push({batchIndex:batches.length,startOffset:off,endOffset:end,label:`Đoạn văn bản ${batches.length+1} (${Math.round(off/1000)}k–${Math.round(end/1000)}k ký tự)`});
        }
        return wrapPlan({mode:"text",pageCount:cur.pageCount||0,totalChars:fullText.length,totalBatches:batches.length,batches});
      }
      if(!/\.pdf$/i.test(cur.filename||"")&&/\.(png|jpe?g|webp|gif)$/i.test(cur.filename||"")){
        return wrapPlan({mode:"image",pageCount:1,totalBatches:1,batches:[{batchIndex:0,label:"Ảnh tài liệu"}]});
      }
      const pages=cur.pageCount||0;
      if(env.PDF_HELPER&&pages>0&&cur.fileId){
        const STEP=10;
        const batches=[];
        for(let s=1;s<=pages;s+=STEP){
          const e=Math.min(pages,s+STEP-1);
          batches.push({batchIndex:batches.length,startPage:s,endPage:e,label:`Trang ${s}–${e} / ${pages}`});
        }
        return wrapPlan({mode:"pdf",pageCount:pages,totalBatches:batches.length,batches});
      }
      if((cur.size||0)<=45*1024*1024&&/\.pdf$/i.test(cur.filename||"")){
        return wrapPlan({mode:"pdf_whole",pageCount:pages,totalBatches:1,batches:[{batchIndex:0,label:"Toàn bộ tệp PDF"}]});
      }
      return problem("Tệp PDF scan quá lớn để gửi nguyên tệp và máy chủ hiện tại không có bộ tách trang PDF.",400);
    }
    if(action==="index-batch"){
      const body=await request.json().catch(()=>({}));
      const mode=body.mode, provider=String(body.provider||"auto");
      const totalBatches=Math.max(1,Number(body.totalBatches)||1), pageCount=Number(body.pageCount)||item.pageCount||0;
      const sys="Bạn là chuyên gia phân tích giáo trình tiếng Anh và giáo viên dạy 1-1 chuyên sâu. Hãy đọc kỹ từng trang/phần tài liệu được cung cấp (tiếng Việt + giữ nguyên thuật ngữ tiếng Anh trong sách) và trích xuất THẬT CHI TIẾT theo từng Unit và TẤT CẢ TỪNG BÀI HỌC (Lesson) xuất hiện trong phần này (ví dụ: Getting Started, A Closer Look 1, A Closer Look 2, Communication, Skills 1, Skills 2, Looking Back & Project, hoặc Lesson 1.1..1.5, Video, Review):\n- Tên Unit, số trang\n- Mỗi Lesson riêng biệt kèm: Mục tiêu bài học, Từ vựng trọng tâm (liệt kê từ/cụm cụ thể có trong bài), Công thức ngữ pháp trọng tâm (viết rõ dạng công thức S + V..., cấu trúc khẳng định/phủ định/nghi vấn + ví dụ), Trọng tâm mẫu câu giao tiếp / Chunking (các cụm câu nói tự nhiên, lexical chunks học viên dùng để phản xạ), và Kỹ năng/Hoạt động chính.\nKhông gộp nhiều bài học thành 1 bài, không bỏ qua Unit hoặc Lesson nào trong các trang được cung cấp.";
      if(mode==="text"){
        const fullText=item.fullTextChunks?await readFullText(store,rid,item.fullTextChunks):(item.extractedText||"");
        const slice=fullText.slice(Number(body.startOffset)||0,Number(body.endOffset)||fullText.length);
        const prompt=`Đây là phần ${Number(body.batchIndex)+1} của sách "${item.title}". Hãy phân tích thật chi tiết từng Unit/Lesson gồm: Từ vựng trọng tâm, Công thức ngữ pháp, Mẫu câu Chunking và Hoạt động:\n\n${slice}`;
        const res=await runBookAi(env,provider,sys,prompt,false);
        if(!res.ok)return problem("Các AI chưa phản hồi được phần này ("+(res.status||502)+"). Tiến trình trước đó vẫn được giữ nguyên để bạn bấm Tiếp tục.",502);
        await saveIndexBatchProgress(store,rid,mode,provider,totalBatches,pageCount,body.batchIndex,res.text);
        return response({batchIndex:body.batchIndex,summary:res.text,provider:res.provider});
      }
      if(mode==="pdf"){
        const startP=Number(body.startPage), endP=Number(body.endPage);
        if(!env.PDF_HELPER?.split)return problem("Máy chủ thiếu bộ tách trang PDF.",500);
        const rawBytes=env.BUCKET?null:await readResourceBytes(env,store,item.fileId||rid,item);
        const readRange=async(a,b)=>{
          const splitBytes=await env.PDF_HELPER.split(item.fileId||rid,rawBytes,a,b);
          if(!splitBytes||!splitBytes.byteLength)return {ok:false,status:500};
          const prompt=`Đây là các trang ${a} đến ${b} (thứ tự trang PDF) của sách "${item.title}". Hãy đọc trực tiếp các trang này và phân tích thật chi tiết từng Lesson gồm: Số trang, Tên bài, Từ vựng cụ thể, Công thức ngữ pháp (viết rõ công thức), Mẫu câu giao tiếp/Chunking, Kỹ năng & Bài tập.`;
          return runBookAi(env,provider,sys,{text:prompt,pdfBytes:splitBytes,mime:"application/pdf",filename:`${item.title}_p${a}-${b}.pdf`},false);
        };
        let res=await readRange(startP,endP);
        if(!res.ok && endP-startP>=5){
          const mid=Math.floor((startP+endP)/2);
          const r1=await readRange(startP,mid), r2=await readRange(mid+1,endP);
          if(r1.ok&&r2.ok)res={ok:true,text:r1.text+"\n\n"+r2.text,provider:r1.provider};
        }
        if(!res.ok)return problem("Các AI chưa đọc được trang "+startP+"–"+endP+" ("+(res.status||502)+"). Tiến trình các phần trước đã được lưu tự động để bạn bấm Tiếp tục.",502);
        await saveIndexBatchProgress(store,rid,mode,provider,totalBatches,pageCount,body.batchIndex,res.text);
        return response({batchIndex:body.batchIndex,summary:res.text,provider:res.provider});
      }
      if(mode==="pdf_whole"||mode==="image"){
        const bytes=await readResourceBytes(env,store,item.fileId||rid,item);
        if(!bytes)return problem("Không đọc được dữ liệu tệp.",404);
        const mime=mode==="image"?(/\.(png)$/i.test(item.filename||"")?"image/png":"image/jpeg"):"application/pdf";
        const res=await runBookAi(env,provider,sys,{text:`Đọc tài liệu "${item.title}" và phân tích thật chi tiết từng phần/Unit/bài học gồm: Từ vựng, Công thức ngữ pháp, Mẫu câu Chunking, Kỹ năng/Hoạt động.`,pdfBytes:bytes,mime,filename:item.filename||item.title},false);
        if(!res.ok)return problem("Các AI chưa đọc được tệp ("+(res.status||502)+").",502);
        await saveIndexBatchProgress(store,rid,mode,provider,totalBatches,pageCount,0,res.text);
        return response({batchIndex:0,summary:res.text,provider:res.provider});
      }
      return problem("Chế độ đọc không hợp lệ.");
    }
    if(action==="analyze-unit"){
      const body=await request.json().catch(()=>({}));
      const unitIndex=Number(body.unitIndex);
      const provider=String(body.provider||"auto");
      const curUnits=item.bookMap?.units||[];
      const targetUnit=curUnits[unitIndex]||{code:body.unitCode||`Unit ${unitIndex+1}`,title:body.unitTitle||""};
      const startP=Math.max(1,Number(body.startPage)||1);
      const endP=Math.max(startP,Number(body.endPage)||(startP+11));
      const unitSys='Bạn là chủ biên phân tích giáo trình tiếng Anh. Hãy đọc kỹ và trả về MỘT JSON object duy nhất (KHÔNG markdown, KHÔNG lời dẫn) cho DUY NHẤT Unit này theo cấu trúc: {"code":"Unit X","title":"Tên Unit","pages":"Trang ...","grammarFormulas":["Công thức 1: S + V... (cách dùng)"],"vocabulary":["từ/cụm từ 1 (nghĩa/chủ đề)"],"chunks":["Mẫu câu giao tiếp / chunk 1"],"skills":["Kỹ năng 1"],"lessons":[{"title":"X.1 Tên bài","pages":"p...","objective":"Mục tiêu đầu ra ngắn","vocabulary":["từ vựng cụ thể trong bài"],"grammar":["công thức trọng tâm bài này"],"chunks":["mẫu câu chunking phản xạ bài này"],"activities":["bài nghe/nói/đọc/viết cụ thể"],"focus":"Tóm tắt diễn tiến bài học"}]}. Không bỏ sót chi tiết nào có trong trang.';
      let aiInput="";
      if(item.fullTextChunks>0&&(item.fullTextLength||0)>=500){
        const fullText=await readFullText(store,rid,item.fullTextChunks);
        const pages=fullText.split(/(?=--- Trang \d+ ---)/);
        const picked=pages.filter(pg=>{const m=pg.match(/^--- Trang (\d+) ---/);const num=m?Number(m[1]):0;return num>=startP&&num<=endP;}).join("\n\n")||findRelevantTextExcerpts(fullText,`${targetUnit.code} ${targetUnit.title}`,26000);
        aiInput=`Phân tích chuyên sâu "${targetUnit.code}: ${targetUnit.title}" của sách "${item.title}" (trang ${startP}–${endP}):\n\n${picked.slice(0,45000)}`;
      }else if(env.PDF_HELPER?.split&&(item.pageCount||0)>0){
        const maxP=Math.min(item.pageCount,endP);
        const sliceEnd=Math.min(maxP,startP+19); // tối đa 20 trang/unit để đủ sâu
        const rawBytes=env.BUCKET?null:await readResourceBytes(env,store,item.fileId||rid,item);
        const splitBytes=await env.PDF_HELPER.split(item.fileId||rid,rawBytes,startP,sliceEnd);
        if(!splitBytes||!splitBytes.byteLength)return problem(`Không tách được trang ${startP}–${sliceEnd}.`,500);
        aiInput={text:`Đọc trực tiếp các trang PDF ${startP}–${sliceEnd} của sách "${item.title}" và phân tích chuyên sâu "${targetUnit.code}: ${targetUnit.title}" gồm đầy đủ Từ vựng, Công thức ngữ pháp, Mẫu câu Chunking và chi tiết từng Lesson.`,pdfBytes:splitBytes,mime:"application/pdf",filename:`${item.title}_unit${unitIndex+1}.pdf`};
      }else{
        return problem("Tài liệu này chưa đủ dữ liệu trang để phân tích sâu theo Unit.",400);
      }
      const res=await runBookAi(env,provider,unitSys,aiInput,true);
      if(!res.ok)return problem("Các AI chưa phân tích được Unit này ("+(res.status||502)+").",502);
      let parsedUnit=null;
      try{parsedUnit=parseSingleUnitJson(res.text,unitIndex);}catch{return problem("Kết quả phân tích Unit sai cấu trúc JSON. Hãy thử lại.",502);}
      const units=curUnits.length?[...curUnits]:[];
      if(unitIndex>=0&&unitIndex<units.length)units[unitIndex]=parsedUnit;else units.push(parsedUnit);
      const bookMap={summary:item.bookMap?.summary||`Sơ đồ chi tiết sách ${item.title}`,units};
      const bookIndex=bookMapToText(bookMap).slice(0,28000);
      const nextData={...item,bookMap,bookIndex,indexedAt:new Date().toISOString(),extractStatus:"read"};
      if(!await store.put("resource",rid,nextData,row.version,new Date().toISOString()))return problem("Dữ liệu vừa thay đổi. Vui lòng thử lại.",409);
      return response({id:rid,version:row.version+1,unit:parsedUnit,bookMap,bookIndex,provider:res.provider});
    }
    if(action==="index-save"||action==="structure-index"){
      const body=await request.json().catch(()=>({}));
      const provider=String(body.provider||"auto");
      let rawText="", savedPgCount=0, partListForGroups=null;
      if(action==="index-save"){
        let partList=Array.isArray(body.partials)?body.partials:[];
        if((!partList.length||body.useSaved)){
          const saved=await getIndexProgress(store,rid);
          if(saved?.completed){
            savedPgCount=Number(saved.pageCount)||0;
            partList=Object.keys(saved.completed).sort((a,b)=>Number(a)-Number(b)).map(k=>saved.completed[k]);
          }
        }
        const partials=partList.map((s,i)=>`[Phần ${i+1}]\n${String(s||"").trim()}`).filter(Boolean);
        if(!partials.length)return problem("Chưa có dữ liệu tóm tắt để lưu.");
        partListForGroups=partials;
        rawText=partials.join("\n\n");
      }else{
        rawText=String(body.text||item.bookIndex||"").trim();
        if(!rawText)return problem("Chưa có nội dung bản đồ để chuẩn hóa.");
      }
      const groups=buildStructureGroups(partListForGroups,rawText,22000);
      const structSys='Bạn là chủ biên giáo trình tiếng Anh. Hãy chuyển phần nội dung đầu vào thành MỘT JSON object duy nhất (KHÔNG markdown, KHÔNG lời dẫn/giải thích) theo đúng cấu trúc: {"summary":"tóm tắt 1-2 câu về phần sách này","units":[{"code":"Unit X","title":"Tên Unit","pages":"Trang ...","grammarFormulas":["Công thức 1: S + V..."],"vocabulary":["Từ/cụm từ 1"],"chunks":["Mẫu câu giao tiếp / chunk 1"],"skills":["Kỹ năng 1"],"lessons":[{"title":"Tên bài đầy đủ (vd: Getting Started, A Closer Look 1, 1.1...)","pages":"p...","objective":"mục tiêu ngắn","vocabulary":["từ vựng bài này"],"grammar":["công thức bài này"],"chunks":["mẫu câu chunking bài này"],"activities":["hoạt động chính"],"focus":"tóm tắt bài"}]}]}. BẮT BUỘC giữ ĐẦY ĐỦ TẤT CẢ các Unit và TẤT CẢ các Lesson xuất hiện trong phần đầu vào, không rút gọn hay bỏ bớt bất kỳ Unit/Lesson nào.';
      const pgCount=Number(body.pageCount)||savedPgCount||item.pageCount||0;
      const summaries=[], unitLists=[];
      let usedProvider="", failCount=0;
      for(let gStart=0;gStart<groups.length;gStart+=2){
        const pair=groups.slice(gStart,gStart+2);
        const results=await Promise.all(pair.map((chunk,off)=>{
          const gIdx=gStart+off;
          const structInput=`Tên sách: "${item.title}" (Nhóm ${gIdx+1}/${groups.length} · Tổng trang PDF: ${pgCount||"chưa rõ"})\n\n${chunk}`;
          return runBookAi(env,provider,structSys,structInput,true);
        }));
        for(const res of results){
          if(res.ok&&res.text){
            if(!usedProvider&&res.provider)usedProvider=res.provider;
            try{
              const m=parseBookMapJson(res.text);
              if(m.summary)summaries.push(m.summary);
              unitLists.push(m.units);
            }catch{failCount++;}
          }else failCount++;
        }
      }
      const mergedUnits=mergeBookUnitLists(unitLists);
      let bookMap=mergedUnits.length?{summary:summaries[0]||`Sơ đồ chi tiết toàn sách ${item.title} (${mergedUnits.length} Unit)`,units:mergedUnits}:null;
      let bookIndex=bookMap?bookMapToText(bookMap):rawText;
      if(!bookMap&&action==="structure-index")return problem("AI chưa tách được sơ đồ chuẩn cho tài liệu này. Hãy thử lại.",502);
      if(bookIndex.length>45000)bookIndex=bookIndex.slice(0,45000);
      const lessonTotal=bookMap?bookMap.units.reduce((n,u)=>n+(u.lessons?.length||0),0):0;
      const nextData={
        ...item,
        bookIndex,
        ...(bookMap?{bookMap}:{}),
        indexedAt:new Date().toISOString(),
        extractStatus:"read",
        extractNote:(pgCount?`AI đã đọc & lập chỉ mục ${pgCount} trang sách`:`AI đã đọc & lập chỉ mục toàn bộ nội dung`)
          +(bookMap?` · ${bookMap.units.length} phần/Unit, ${lessonTotal} bài học`:``)
          +(usedProvider?` (${usedProvider})`:``)
      };
      if(!await store.put("resource",rid,nextData,row.version,new Date().toISOString()))return problem("Dữ liệu vừa thay đổi ở nơi khác. Hãy thử lại.",409);
      if(action==="index-save")await clearIndexProgress(store,rid);
      return response({id:rid,version:row.version+1,bookIndex,bookMap,provider:usedProvider,extractStatus:"read",extractNote:nextData.extractNote});
    }
  }
  const m=/^\/api\/records\/([a-z]+)\/([\w-]+)$/.exec(p);
  if(!m||!kinds.has(m[1])||!safeId(m[2])||!["PUT","DELETE"].includes(method))return problem("Đường dẫn hoặc thao tác không được hỗ trợ.",405);
  const [,kind,id]=m, body=await request.json();
  if(!Number.isInteger(body.version)||body.version<0)return problem("Phiên bản không hợp lệ.");
  const stamp=new Date().toISOString();let result;
  if(method==="DELETE"){
    const existing=kind==="resource"?await store.get("resource",id):null;
    result=await store.remove(kind,id,body.version);
    if(result && kind==="resource"){
      if(env.BUCKET)await env.BUCKET.delete(id);
      if(existing?.data?.chunkCount>0){
        const total=existing.data.chunkCount, BATCH=15;
        for(let start=0;start<total;start+=BATCH){
          const end=Math.min(total,start+BATCH);
          await Promise.all(Array.from({length:end-start},async(_,k)=>{
            const c=await store.get("filechunk",`${id}__${start+k}`);
            if(c)await store.remove("filechunk",c.id,c.version);
          }));
        }
      }
      if(existing?.data?.fullTextChunks>0){
        await deleteFullTextChunks(store,id,existing.data.fullTextChunks);
      }
      await clearIndexProgress(store,id);
    }
  }else{
    const data=body.data;
    if(!data||Array.isArray(data)||typeof data!=="object"||typeof data.title!=="string"||!data.title.trim())return problem("Vui lòng nhập tên.");
    if(kind==="resource" && data.url && !/^https?:\/\//i.test(data.url))return problem("Đường dẫn cần bắt đầu bằng https hoặc http.");
    if(kind==="resource" && data.fileId && (data.fileId!==id||body.version===0))return problem("Tệp đính kèm không hợp lệ.");
    const raw=JSON.stringify(data);if(raw.length>450000)return problem("Nội dung vượt quá giới hạn lưu.",413);
    result=await store.put(kind,id,data,body.version,stamp);
  }
  if(!result)return problem("Dữ liệu đã thay đổi ở cửa sổ khác. Hãy sao chép nội dung đang sửa và tải lại trang.",409);
  return response({id,version:body.version+1,updated:stamp});
}