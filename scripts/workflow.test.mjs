import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {DatabaseSync} from "node:sqlite";
import {deflateRawSync, deflateSync} from "node:zlib";
import vm from "node:vm";
import worker from "../dist/server/index.js";

function makeMemEnv(){
  const sql=new DatabaseSync(":memory:");
  sql.exec(readFileSync("drizzle/0000_workspace.sql","utf8"));
  const prepare=(q,args=[])=>({
    bind:(...a)=>prepare(q,a),
    all:async()=>({results:sql.prepare(q).all(...args)}),
    first:async()=>sql.prepare(q).get(...args),
    run:async()=>({meta:{changes:Number(sql.prepare(q).run(...args).changes)}})
  });
  return {
    sql,
    env:{
      DB:{prepare},
      GEMINI_API_KEY:"test-gemini-key"
    },
    headers:{"oai-authenticated-user-id":"owner","oai-authenticated-user-email":"vntuankiet@icloud.com"}
  };
}

function buildMinimalZip(entries){
  const parts=[];
  const central=[];
  let offset=0;
  for(const {name,data} of entries){
    const nameBuf=Buffer.from(name,"utf8");
    const raw=Buffer.isBuffer(data)?data:Buffer.from(data,"utf8");
    const comp=deflateRawSync(raw);
    const local=Buffer.alloc(30+nameBuf.length);
    local.writeUInt32LE(0x04034b50,0);
    local.writeUInt16LE(20,4);
    local.writeUInt16LE(0,6);
    local.writeUInt16LE(8,8); // deflate
    local.writeUInt16LE(0,10);
    local.writeUInt16LE(0,12);
    local.writeUInt32LE(0,14);
    local.writeUInt32LE(comp.length,18);
    local.writeUInt32LE(raw.length,22);
    local.writeUInt16LE(nameBuf.length,26);
    local.writeUInt16LE(0,28);
    nameBuf.copy(local,30);
    parts.push(local,comp);

    const cd=Buffer.alloc(46+nameBuf.length);
    cd.writeUInt32LE(0x02014b50,0);
    cd.writeUInt16LE(20,4);
    cd.writeUInt16LE(20,6);
    cd.writeUInt16LE(0,8);
    cd.writeUInt16LE(8,10);
    cd.writeUInt16LE(0,12);
    cd.writeUInt16LE(0,14);
    cd.writeUInt32LE(0,16);
    cd.writeUInt32LE(comp.length,20);
    cd.writeUInt32LE(raw.length,24);
    cd.writeUInt16LE(nameBuf.length,28);
    cd.writeUInt16LE(0,30);
    cd.writeUInt16LE(0,32);
    cd.writeUInt16LE(0,34);
    cd.writeUInt16LE(0,36);
    cd.writeUInt32LE(0,38);
    cd.writeUInt32LE(offset,42);
    nameBuf.copy(cd,46);
    central.push(cd);
    offset+=local.length+comp.length;
  }
  const cdBuf=Buffer.concat(central);
  const eocd=Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50,0);
  eocd.writeUInt16LE(0,4);
  eocd.writeUInt16LE(0,6);
  eocd.writeUInt16LE(entries.length,8);
  eocd.writeUInt16LE(entries.length,10);
  eocd.writeUInt32LE(cdBuf.length,12);
  eocd.writeUInt32LE(offset,16);
  eocd.writeUInt16LE(0,20);
  return Buffer.concat([...parts,cdBuf,eocd]);
}

function buildMinimalPdf(contentStream,compressed=false){
  const streamBytes=compressed?deflateSync(Buffer.from(contentStream,"latin1")):Buffer.from(contentStream,"latin1");
  const dict=compressed?`<< /Length ${streamBytes.length} /Filter /FlateDecode >>`:`<< /Length ${streamBytes.length} >>`;
  return Buffer.concat([
    Buffer.from("%PDF-1.4\n1 0 obj\n"+dict+"\nstream\n","latin1"),
    streamBytes,
    Buffer.from("\nendstream\nendobj\n%%EOF","latin1")
  ]);
}

test("Document upload extracts text from .txt, .docx, and text-layer .pdf, and marks scanned PDFs as unreadable",async()=>{
  const {sql,env,headers}=makeMemEnv();
  try{
    // 1. Plain text
    const fdTxt=new FormData();
    fdTxt.append("title","Syllabus A1");
    fdTxt.append("file",new File(["Unit 1: Greetings\nUnit 2: Daily routines"],"syllabus.txt",{type:"text/plain"}));
    const rTxt=await worker.fetch(new Request("https://example.test/api/uploads",{method:"POST",headers,body:fdTxt}),env);
    assert.equal(rTxt.status,201);
    const dTxt=await rTxt.json();
    assert.equal(dTxt.extractStatus,"read");
    assert.equal(dTxt.storageScope,"synced");

    // 2. DOCX
    const docxBuf=buildMinimalZip([{
      name:"word/document.xml",
      data:'<?xml version="1.0"?><w:document><w:body><w:p><w:r><w:t>Unit 1: Ordering Coffee</w:t></w:r></w:p><w:p><w:r><w:t>Role-play dialogue &amp; phrases</w:t></w:r></w:p></w:body></w:document>'
    }]);
    const fdDocx=new FormData();
    fdDocx.append("title","Lesson Pack");
    fdDocx.append("file",new File([docxBuf],"pack.docx",{type:"application/vnd.openxmlformats-officedocument.wordprocessingml.document"}));
    const rDocx=await worker.fetch(new Request("https://example.test/api/uploads",{method:"POST",headers,body:fdDocx}),env);
    assert.equal(rDocx.status,201);
    const dDocx=await rDocx.json();
    assert.equal(dDocx.extractStatus,"read");

    // 3. Compressed PDF with text layer
    const pdfBuf=buildMinimalPdf("BT /F1 12 Tf 72 720 Td (Lesson 1: Small Talk and Introductions) Tj ET",true);
    const fdPdf=new FormData();
    fdPdf.append("title","Textbook PDF");
    fdPdf.append("file",new File([pdfBuf],"textbook.pdf",{type:"application/pdf"}));
    const rPdf=await worker.fetch(new Request("https://example.test/api/uploads",{method:"POST",headers,body:fdPdf}),env);
    assert.equal(rPdf.status,201);
    const dPdf=await rPdf.json();
    assert.equal(dPdf.extractStatus,"read");

    // 4. Scanned PDF with no text layer
    const scanPdf=buildMinimalPdf("q 100 0 0 100 0 0 cm /Im1 Do Q",false);
    const fdScan=new FormData();
    fdScan.append("title","Scanned Book");
    fdScan.append("file",new File([scanPdf],"scan.pdf",{type:"application/pdf"}));
    const rScan=await worker.fetch(new Request("https://example.test/api/uploads",{method:"POST",headers,body:fdScan}),env);
    assert.equal(rScan.status,201);
    const dScan=await rScan.json();
    assert.equal(dScan.extractStatus,"unreadable");

    // Verify workspace records have extractedText
    const ws=await (await worker.fetch(new Request("https://example.test/api/workspace",{headers}),env)).json();
    const byId=Object.fromEntries(ws.records.map(r=>[r.id,r.data]));
    assert.match(byId[dTxt.id].extractedText,/Greetings/);
    assert.match(byId[dDocx.id].extractedText,/Ordering Coffee/);
    assert.match(byId[dDocx.id].extractedText,/Role-play dialogue & phrases/);
    assert.match(byId[dPdf.id].extractedText,/Small Talk and Introductions/);
    assert.equal(byId[dScan.id].extractedText||"","");

    // 5. Verify inline cloud file download works
    const dl=await worker.fetch(new Request("https://example.test/api/file/"+encodeURIComponent(byId[dDocx.id].fileId),{headers}),env);
    assert.equal(dl.status,200);
    const dlBuf=Buffer.from(await dl.arrayBuffer());
    assert.equal(dlBuf.equals(docxBuf),true);
  }finally{
    sql.close();
  }
});

test("AI endpoint generates structured program, regenerates stage/session, and preserves errors on bad JSON",async()=>{
  const {sql,env,headers}=makeMemEnv();
  const oldFetch=globalThis.fetch;
  let modeReply="program";
  globalThis.fetch=async(url)=>{
    if(String(url).includes("generativelanguage.googleapis.com")){
      if(modeReply==="badjson"){
        return Response.json({outputs:[{type:"text",text:"not valid json {{{"}]});
      }
      if(modeReply==="regen_stage"){
        return Response.json({outputs:[{type:"text",text:JSON.stringify({
          title:"Giai đoạn 1: Phản xạ nền tảng (Đã làm mới)",
          goal:"Nghe nói tự tin câu đơn",
          sessions:[
            {order:1,title:"Buổi 1: Phát âm & chào hỏi",objective:"Làm quen âm cơ bản",topics:["Âm đầu","Chào hỏi"],homework:"Ghi âm 5 câu"},
            {order:2,title:"Buổi 2: Giới thiệu bản thân",objective:"Nói về nghề nghiệp",topics:["Nghề nghiệp","Sở thích"],homework:"Viết 4 câu"}
          ]
        })}]});
      }
      if(modeReply==="regen_session"){
        return Response.json({outputs:[{type:"text",text:JSON.stringify({
          title:"Buổi 1 (Đổi mới): Hỏi đường & di chuyển",
          objective:"Hỏi và chỉ đường cơ bản",
          topics:["Left/Right","Địa điểm"],
          homework:"Thực hành 3 đoạn hội thoại"
        })}]});
      }
      const sessions=Array.from({length:24},(_,i)=>({
        order:i+1,
        title:`Buổi ${i+1}: Chủ đề ${i+1}`,
        objective:`Mục tiêu buổi ${i+1}`,
        topics:[`Từ vựng ${i+1}`,`Mẫu câu ${i+1}`],
        homework:`Bài tập ${i+1}`
      }));
      return Response.json({outputs:[{type:"text",text:JSON.stringify({
        title:"Tiếng Anh giao tiếp mất gốc · 24 buổi",
        goal:"Giao tiếp cơ bản trong 3 tháng",
        level:"Beginner (A0-A1)",
        sessions:24,
        minutes:90,
        overview:"Lộ trình 3 giai đoạn từ phát âm đến hội thoại đời sống.",
        stages:[
          {title:"Giai đoạn 1: Làm quen & phát âm",goal:"Nghe nói câu đơn",sessions:sessions.slice(0,8)},
          {title:"Giai đoạn 2: Tình huống hằng ngày",goal:"Mua sắm, hỏi đường, công việc",sessions:sessions.slice(8,16)},
          {title:"Giai đoạn 3: Hội thoại tự nhiên",goal:"Phản xạ 2 chiều",sessions:sessions.slice(16,24)}
        ]
      })}]});
    }
    throw new Error("Unexpected fetch: "+url);
  };
  try{
    // 1. Full program generation
    const res=await worker.fetch(new Request("https://example.test/api/ai",{
      method:"POST",
      headers:{"Content-Type":"application/json",...headers},
      body:JSON.stringify({
        mode:"program",
        level:"Mất gốc",
        goal:"Giao tiếp cơ bản",
        sessions:24,
        minutes:90,
        perWeek:2,
        weeks:12
      })
    }),env);
    assert.equal(res.status,200);
    const out=await res.json();
    assert.equal(out.program.stages.length,3);
    const totalSessions=out.program.stages.reduce((a,s)=>a+s.sessions.length,0);
    assert.equal(totalSessions,24);

    // 2. Regenerate stage
    modeReply="regen_stage";
    const resStage=await worker.fetch(new Request("https://example.test/api/ai",{
      method:"POST",
      headers:{"Content-Type":"application/json",...headers},
      body:JSON.stringify({mode:"regen_stage",stageTitle:"Giai đoạn 1",sessionCount:2,goal:"Giao tiếp"})
    }),env);
    assert.equal(resStage.status,200);
    const outStage=await resStage.json();
    assert.equal(outStage.stage.sessions.length,2);

    // 3. Regenerate session
    modeReply="regen_session";
    const resSess=await worker.fetch(new Request("https://example.test/api/ai",{
      method:"POST",
      headers:{"Content-Type":"application/json",...headers},
      body:JSON.stringify({mode:"regen_session",sessionTitle:"Buổi 1",goal:"Giao tiếp"})
    }),env);
    assert.equal(resSess.status,200);
    const outSess=await resSess.json();
    assert.match(outSess.session.topic,/Đổi mới/);

    // 4. Bad JSON returns 502 error without corrupting state
    modeReply="badjson";
    const resBad=await worker.fetch(new Request("https://example.test/api/ai",{
      method:"POST",
      headers:{"Content-Type":"application/json",...headers},
      body:JSON.stringify({mode:"program",goal:"Giao tiếp"})
    }),env);
    assert.equal(resBad.status,502);
  }finally{
    globalThis.fetch=oldFetch;
    sql.close();
  }
});

test("Client curriculum helpers handle legacy steps, consistency check, and progress separation",()=>{
  const bundle=["web/app.js","web/editors.js","web/routes.js","web/assistant.js"].map(p=>readFileSync(p,"utf8")).join("\n");
  const noop=()=>{};
  const fakeEl=()=>({innerHTML:"",textContent:"",className:"",value:"",style:{},classList:{add:noop,remove:noop,toggle:noop},addEventListener:noop,setAttribute:noop,focus:noop,setSelectionRange:noop,closest:()=>null});
  const ctx={
    window:{addEventListener:noop},
    document:{addEventListener:noop,getElementById:fakeEl,querySelector:fakeEl,querySelectorAll:()=>[],body:{classList:{toggle:noop,remove:noop}}},
    location:{hash:""},
    localStorage:{getItem:()=>null,setItem:noop,removeItem:noop},
    console,Math,Date,JSON,Number,String,Array,Object,Map,Set,Promise,Error,structuredClone,crypto,
    setTimeout,clearTimeout
  };
  vm.createContext(ctx);
  // Load bundle without auto-calling init() at the bottom
  const withoutInit=bundle.replace(/init\(\);\s*$/,"");
  vm.runInContext(withoutInit,ctx);

  // 1. Legacy steps migration sets needsStructure and avoids fake 100% session progress
  const legacy=ctx.normalizeProgramData({
    title:"Lộ trình cũ",
    sessions:12,
    steps:[
      {id:"s1",title:"Bước 1",status:"done"},
      {id:"s2",title:"Bước 2",status:"new"}
    ]
  });
  assert.equal(legacy.needsStructure,true);
  assert.equal(legacy.stages.length,2);
  assert.equal(legacy.stages[0].sessions.length,0);
  const pgLegacy=ctx.pathProgress(legacy);
  assert.equal(pgLegacy.hasStructure,false);
  assert.equal(pgLegacy.total,0);

  // 2. Structured program progress separates done, teaching, review, todo
  const structured=ctx.normalizeProgramData({
    title:"Giao tiếp A1",
    sessions:4,
    stages:[{
      id:"st1",
      title:"Giai đoạn 1",
      sessions:[
        {id:"ps1",order:1,topic:"Buổi 1",progress:"done"},
        {id:"ps2",order:2,topic:"Buổi 2",progress:"teaching"},
        {id:"ps3",order:3,topic:"Buổi 3",progress:"review"},
        {id:"ps4",order:4,topic:"Buổi 4",progress:"todo"}
      ]
    }]
  },"path");
  assert.equal(Boolean(structured.needsStructure),false);
  const pg=ctx.pathProgress(structured);
  assert.equal(pg.hasStructure,true);
  assert.equal(pg.total,4);
  assert.equal(pg.done,1);
  assert.equal(pg.teaching,1);
  assert.equal(pg.review,1);
  assert.equal(pg.todo,1);
  assert.equal(pg.pct,25);

  // 3. Consistency check detects mismatch between declared sessions (24) and planned (4)
  const mismatch=ctx.programConsistencyHtml({...structured,sessions:24});
  assert.match(mismatch,/24 buổi.*4 buổi/);
  const match=ctx.programConsistencyHtml({...structured,sessions:4});
  assert.doesNotMatch(match,/class="err"/);
  assert.match(match,/4 buổi dự kiến/);

  // 4. findNextPlannedSession prioritizes review/teaching/todo cleanly
  const next=ctx.findNextPlannedSession({data:structured});
  assert.equal(next.session.topic,"Buổi 2");
});

test("Chunked large-file upload splits, assembles, extracts text, downloads, and cleans up chunks",async()=>{
  const {sql,env,headers}=makeMemEnv();
  try{
    // Build a 600 KB text file (> 300 KB single-record limit), split into 3 chunks of 200 KB
    const bigText="Unit 1: Large Curriculum Textbook Content.\n".repeat(14000); // ~602 KB
    const fullBytes=new TextEncoder().encode(bigText);
    const chunkSize=200*1024;
    const totalChunks=Math.ceil(fullBytes.length/chunkSize);
    const uploadId=crypto.randomUUID();
    assert.ok(totalChunks>=3);

    for(let i=0;i<totalChunks;i++){
      const part=fullBytes.slice(i*chunkSize,Math.min(fullBytes.length,(i+1)*chunkSize));
      const fd=new FormData();
      fd.append("uploadId",uploadId);
      fd.append("index",String(i));
      fd.append("totalChunks",String(totalChunks));
      fd.append("chunk",new File([part],"big.txt.part"+i));
      const rc=await worker.fetch(new Request("https://example.test/api/uploads/chunk",{method:"POST",headers,body:fd}),env);
      assert.equal(rc.status,200);
    }

    const rComp=await worker.fetch(new Request("https://example.test/api/uploads/complete",{
      method:"POST",
      headers:{"Content-Type":"application/json",...headers},
      body:JSON.stringify({uploadId,totalChunks,filename:"large-book.txt",title:"Large Textbook",notes:"Full book"})
    }),env);
    assert.equal(rComp.status,201);
    const comp=await rComp.json();
    assert.equal(comp.id,uploadId);
    assert.equal(comp.chunkCount,totalChunks);
    assert.equal(comp.size,fullBytes.length);
    assert.equal(comp.extractStatus,"partial"); // truncated to 24k chars

    // Workspace must hide raw filechunk records
    const ws=await (await worker.fetch(new Request("https://example.test/api/workspace",{headers}),env)).json();
    assert.equal(ws.records.some(r=>r.kind==="filechunk"),false);
    const resRec=ws.records.find(r=>r.id===uploadId);
    assert.ok(resRec);
    assert.match(resRec.data.extractedText,/Large Curriculum Textbook Content/);

    // Downloading /api/file/:id reassembles all chunks byte-for-byte
    const dl=await worker.fetch(new Request("https://example.test/api/file/"+encodeURIComponent(uploadId),{headers}),env);
    assert.equal(dl.status,200);
    const dlBytes=new Uint8Array(await dl.arrayBuffer());
    assert.equal(Buffer.from(dlBytes).equals(Buffer.from(fullBytes)),true);

    // Deleting resource removes all filechunk rows too
    const del=await worker.fetch(new Request("https://example.test/api/records/resource/"+encodeURIComponent(uploadId),{
      method:"DELETE",
      headers:{"Content-Type":"application/json",...headers},
      body:JSON.stringify({version:resRec.version})
    }),env);
    assert.equal(del.status,200);
    const remainingChunks=sql.prepare("SELECT COUNT(*) AS c FROM records WHERE kind='filechunk'").get().c;
    assert.equal(remainingChunks,0);

    // Unlimited size: verify > 140 chunks (> 32 MB logical threshold) works via streaming assembly
    const bigUploadId=crypto.randomUUID();
    const totalMany=150; // > previous 140 chunk cap
    const partSize=240*1024;
    const partBuf=new Uint8Array(partSize).fill(65); // 'A'
    for(let i=0;i<totalMany;i++){
      const fd=new FormData();
      fd.append("uploadId",bigUploadId);
      fd.append("index",String(i));
      fd.append("totalChunks",String(totalMany));
      fd.append("chunk",new File([partBuf],"huge.txt.part"+i));
      const rc=await worker.fetch(new Request("https://example.test/api/uploads/chunk",{method:"POST",headers,body:fd}),env);
      assert.equal(rc.status,200);
    }
    const rBig=await worker.fetch(new Request("https://example.test/api/uploads/complete",{
      method:"POST",
      headers:{"Content-Type":"application/json",...headers},
      body:JSON.stringify({uploadId:bigUploadId,totalChunks:totalMany,filename:"huge-textbook.txt",title:"Huge Textbook"})
    }),env);
    assert.equal(rBig.status,201);
    const bigRes=await rBig.json();
    assert.equal(bigRes.size,totalMany*partSize);
    assert.equal(bigRes.chunkCount,totalMany);
    const dlBig=await worker.fetch(new Request("https://example.test/api/file/"+encodeURIComponent(bigUploadId),{headers}),env);
    assert.equal(dlBig.status,200);
    assert.equal(Number(dlBig.headers.get("Content-Length")),totalMany*partSize);
    const dlBigBuf=new Uint8Array(await dlBig.arrayBuffer());
    assert.equal(dlBigBuf.length,totalMany*partSize);
  }finally{
    sql.close();
  }
});

test("Chunked upload works seamlessly with BUCKET stream assembly (local preview & R2 compatible)",async()=>{
  const {sql,env,headers}=makeMemEnv();
  const bucketMap=new Map();
  env.ALDEN_LOCAL_PREVIEW="true";
  env.BUCKET={
    put:async(id,b)=>{
      const data=b&&typeof b.getReader==="function"?Buffer.from(await new Response(b).arrayBuffer()):Buffer.from(b);
      bucketMap.set(id,data);
    },
    get:async id=>{
      const buf=bucketMap.get(id);
      return buf?{body:buf}:null; // intentionally omit .arrayBuffer() to test legacy/dev BUCKET shape
    },
    delete:async id=>{bucketMap.delete(id);}
  };
  try{
    const chunkCount=30;
    const uploadId=crypto.randomUUID();
    const partSize=200*1024;
    const partBuf=new Uint8Array(partSize).fill(66);
    for(let i=0;i<chunkCount;i++){
      const fd=new FormData();
      fd.append("uploadId",uploadId);
      fd.append("index",String(i));
      fd.append("totalChunks",String(chunkCount));
      fd.append("chunk",new File([partBuf],"coursebook.pdf.part"+i));
      const rc=await worker.fetch(new Request("https://example.test/api/uploads/chunk",{method:"POST",headers,body:fd}),env);
      assert.equal(rc.status,200);
    }
    const rComp=await worker.fetch(new Request("https://example.test/api/uploads/complete",{
      method:"POST",
      headers:{"Content-Type":"application/json",...headers},
      body:JSON.stringify({uploadId,totalChunks:chunkCount,size:chunkCount*partSize,filename:"coursebook.pdf",title:"Navigate A1"})
    }),env);
    assert.equal(rComp.status,201);
    const comp=await rComp.json();
    assert.equal(comp.size,chunkCount*partSize);
    assert.equal(comp.storageScope,"local");
    // Temp chunks cleaned up, assembled file exists
    assert.equal(bucketMap.has(`tmp_${uploadId}_0`),false);
    assert.equal(bucketMap.has(uploadId),true);
    assert.equal(bucketMap.get(uploadId).length,chunkCount*partSize);

    const dl=await worker.fetch(new Request("https://example.test/api/file/"+encodeURIComponent(uploadId),{headers}),env);
    assert.equal(dl.status,200);
    assert.equal((await dl.arrayBuffer()).byteLength,chunkCount*partSize);
  }finally{
    sql.close();
  }
});

test("Full-book reextract, deep AI keyword retrieval, and AI batch book indexer (text & scanned PDF) work end-to-end",async()=>{
  const {sql,env,headers}=makeMemEnv();
  const oldFetch=globalThis.fetch;
  let geminiUploads=0, geminiDeletes=0, lastPromptText="";
  globalThis.fetch=async(url,opts={})=>{
    const u=String(url);
    if(u.includes("/upload/v1beta/files")){
      if(opts.headers?.["X-Goog-Upload-Command"]==="start"){
        return new Response(null,{status:200,headers:{"x-goog-upload-url":"https://generativelanguage.googleapis.com/upload/mock/1"}});
      }
      geminiUploads++;
      return Response.json({file:{name:"files/mock123",uri:"https://generativelanguage.googleapis.com/v1beta/files/mock123",state:"ACTIVE",mimeType:"application/pdf"}});
    }
    if(u.includes("/upload/mock/1")){
      geminiUploads++;
      return Response.json({file:{name:"files/mock123",uri:"https://generativelanguage.googleapis.com/v1beta/files/mock123",state:"ACTIVE",mimeType:"application/pdf"}});
    }
    if(u.includes("/v1beta/files/mock123")&&opts.method==="DELETE"){
      geminiDeletes++;
      return Response.json({});
    }
    if(u.includes("/v1beta/interactions")){
      const body=JSON.parse(opts.body);
      lastPromptText=typeof body.input==="string"?body.input:JSON.stringify(body.input);
      if(lastPromptText.includes("Nhóm")||opts.body.includes("Nhóm")){
        if(lastPromptText.includes("Nhóm 2/")){
          return Response.json({outputs:[{type:"text",text:JSON.stringify({
            summary:"Phần sau từ Unit 6 đến Unit 12",
            units:[
              {code:"Unit 6",title:"School",pages:"p.60-69",grammarFormulas:["Prepositions of time"],vocabulary:["library","lab"],chunks:["Where is the gym?"],skills:["Reading"],lessons:[{title:"Getting Started",pages:"p.60",focus:"School rooms"}]},
              {code:"Unit 12",title:"Travel & Holidays",pages:"p.120-129",grammarFormulas:["Present perfect"],vocabulary:["Travel","Airport"],skills:["Listening","Speaking"],lessons:[{title:"Looking Back",pages:"p.128",focus:"Review"}]}
            ]
          })}]});
        }
        return Response.json({outputs:[{type:"text",text:JSON.stringify({
          summary:"Giáo trình tiếng Anh A2 gồm 12 Unit theo kỹ năng giao tiếp.",
          units:[
            {code:"Unit 1",title:"Your world",pages:"p.6-15",grammar:["Present simple","To be"],vocabulary:["Countries","Jobs"],skills:["Speaking","Reading"],lessons:[{title:"1.1 People",pages:"p.6",focus:"Introduce yourself"}]},
            {code:"Unit 12",title:"Travel & Holidays",pages:"p.120-129",grammar:["Present perfect"],vocabulary:["Travel","Airport"],skills:["Listening","Speaking"],lessons:[{title:"12.1 Journeys",pages:"p.120",focus:"Discuss trips"}]}
          ]
        })}]});
      }
      return Response.json({outputs:[{type:"text",text:"Unit 1 (p.6): Greetings & Introductions\nGrammar: To be"}]});
    }
    throw new Error("Unexpected fetch: "+u);
  };
  try{
    // 0. Owner auth gate on new resource endpoints
    const unauth=await worker.fetch(new Request("https://example.test/api/resources/any/index-plan",{method:"POST"}),env);
    assert.equal(unauth.status,403);

    // 1. Text-rich PDF with PDF_HELPER extracts 100% fullText into filetext chunks, hidden from workspace
    const pdfBuf=Buffer.from("%PDF-1.4\n%%EOF");
    env.PDF_HELPER={
      extract:async()=>({
        pageCount:120,
        nonEmptyPages:120,
        pages:Array.from({length:120},(_,i)=>({page:i+1,text:i===119?"Unit 12 Travel and Holidays vocabulary passport airport":"Unit "+(Math.floor(i/10)+1)+" general lesson content ".repeat(15)}))
      }),
      split:async(_fid,_b,startP,endP)=>Buffer.from(`%PDF-SPLIT-${startP}-${endP}`)
    };
    const fd=new FormData();
    fd.append("title","Navigate Coursebook");
    fd.append("file",new File([pdfBuf],"navigate.pdf",{type:"application/pdf"}));
    const up=await worker.fetch(new Request("https://example.test/api/uploads",{method:"POST",headers,body:fd}),env);
    assert.equal(up.status,201);
    const upRes=await up.json();
    assert.equal(upRes.pageCount,120);
    assert.equal(upRes.extractStatus,"read");
    assert.ok(upRes.fullTextLength>24000);

    // Workspace must hide filetext chunks
    const ws=await (await worker.fetch(new Request("https://example.test/api/workspace",{headers}),env)).json();
    assert.equal(ws.records.some(r=>r.kind==="filetext"),false);

    // Assist with resourceIds injects matching page (page 120: Travel & Holidays!) even though it's past 24k chars
    await worker.fetch(new Request("https://example.test/api/ai",{
      method:"POST",
      headers:{"Content-Type":"application/json",...headers},
      body:JSON.stringify({mode:"organize",context:{notes:"Travel airport passport",topic:"Unit 12 Travel",resourceIds:[upRes.id]}})
    }),env);
    assert.match(lastPromptText,/Trang 120/);
    assert.match(lastPromptText,/passport airport/);

    // Index plan & batch for text book
    const plan=await (await worker.fetch(new Request(`https://example.test/api/resources/${upRes.id}/index-plan`,{method:"POST",headers}),env)).json();
    assert.equal(plan.mode,"text");
    assert.ok(plan.totalBatches>=1);

    // 2. Scanned PDF (0 text) -> index-plan uses 'pdf' batches, index-batch uploads split PDF to Gemini Files API & cleans up
    env.PDF_HELPER.extract=async()=>({pageCount:35,nonEmptyPages:0,pages:Array.from({length:35},(_,i)=>({page:i+1,text:""}))});
    const fdScan=new FormData();
    fdScan.append("title","Navigate A2 Scan");
    fdScan.append("file",new File([pdfBuf],"nav-a2.pdf",{type:"application/pdf"}));
    const upScan=await (await worker.fetch(new Request("https://example.test/api/uploads",{method:"POST",headers,body:fdScan}),env)).json();
    assert.equal(upScan.extractStatus,"unreadable");

    const scanPlan=await (await worker.fetch(new Request(`https://example.test/api/resources/${upScan.id}/index-plan`,{method:"POST",headers}),env)).json();
    assert.equal(scanPlan.mode,"pdf");
    assert.equal(scanPlan.totalBatches,4); // 10 pages per batch for 35 pages

    const partials=[];
    for(const b of scanPlan.batches){
      const bRes=await worker.fetch(new Request(`https://example.test/api/resources/${upScan.id}/index-batch`,{
        method:"POST",
        headers:{"Content-Type":"application/json",...headers},
        body:JSON.stringify({mode:scanPlan.mode,...b})
      }),env);
      assert.equal(bRes.status,200);
      partials.push((await bRes.json()).summary);
    }
    assert.equal(geminiUploads,4);
    assert.equal(geminiDeletes,4);

    const saved=await (await worker.fetch(new Request(`https://example.test/api/resources/${upScan.id}/index-save`,{
      method:"POST",
      headers:{"Content-Type":"application/json",...headers},
      body:JSON.stringify({partials,pageCount:scanPlan.pageCount})
    }),env)).json();
    assert.equal(saved.extractStatus,"read");
    assert.equal(saved.bookMap.units.length,2);
    assert.match(saved.bookIndex,/Unit 12/);

    // Structure existing text bookIndex into clean JSON bookMap using Multi-Agent (Gemini + OpenAI + Claude)
    env.OPENAI_API_KEY="mock-openai";
    env.ANTHROPIC_API_KEY="mock-claude";
    let openaiCalls=0, claudeCalls=0;
    const prevFetch=globalThis.fetch;
    globalThis.fetch=async(url,opts={})=>{
      const u=String(url);
      if(u.includes("api.openai.com")){
        openaiCalls++;
        return Response.json({choices:[{message:{content:JSON.stringify({
          summary:"Navigate A2 chi tiết từ OpenAI",
          units:[{code:"Unit 1",title:"Your world",pages:"Trang 7-16",grammarFormulas:["S + am/is/are + N/Adj"],vocabulary:["countries","family"],chunks:["Where are you from? - I'm from..."],skills:["Speaking"],lessons:[{title:"1.1 People",pages:"p.6-7",objective:"Giới thiệu",vocabulary:["name","country"],grammar:["To be"],chunks:["Nice to meet you."],activities:["Pair roleplay"]}]}]
        })}}]});
      }
      if(u.includes("api.anthropic.com")){
        claudeCalls++;
        return Response.json({content:[{type:"text",text:JSON.stringify({
          summary:"Navigate A2 chi tiết từ Claude",
          units:[{code:"Unit 1",title:"Your world",pages:"Trang 7-16",grammarFormulas:["S + am/is/are + (not) + Adj"],vocabulary:["nationalities","jobs"],chunks:["What do you do?"],skills:["Listening"],lessons:[{title:"1.1 People",pages:"p.6-7",objective:"Hỏi thăm nghề nghiệp",vocabulary:["teacher","student"],grammar:["S + be + a/an + N"],chunks:["I work as a..."],activities:["Listen & repeat"]}]}]
        })}]});
      }
      if(u.includes("/v1beta/interactions")){
        const bodyStr=opts.body||"";
        if(bodyStr.includes("chủ biên")&&bodyStr.includes("tổng hợp")){
          return Response.json({outputs:[{type:"text",text:JSON.stringify({
            summary:"Sơ đồ tổng hợp đa AI",
            units:[{code:"Unit 1",title:"Your world",pages:"Trang 7-16",grammarFormulas:["S + am/is/are + (not) + N/Adj"],vocabulary:["countries","nationalities","jobs"],chunks:["Where are you from?","What do you do?"],skills:["Speaking","Listening"],lessons:[{title:"1.1 People",pages:"p.6-7",objective:"Giới thiệu & nghề nghiệp",vocabulary:["country","teacher"],grammar:["S + am/is/are + a/an + N"],chunks:["Nice to meet you.","I work as a..."],activities:["Pair roleplay","Listen & repeat"]}]}]
          })}]});
        }
        if(bodyStr.includes("DUY NHẤT Unit này")){
          return Response.json({outputs:[{type:"text",text:JSON.stringify({
            code:"Unit 1",title:"Your world",pages:"Trang 7-16",
            grammarFormulas:["S + am/is/are + N/Adj"],
            vocabulary:["countries","family"],
            chunks:["Whereabouts in ... are you from?"],
            skills:["Speaking","Reading"],
            lessons:[{title:"1.1 Cities",pages:"p.6-7",objective:"Nói về thành phố",vocabulary:["capital","crowded"],grammar:["There is / There are"],chunks:["It's famous for..."],activities:["Read & match"]}]
          })}]});
        }
      }
      return prevFetch(url,opts);
    };
    const reStruct=await (await worker.fetch(new Request(`https://example.test/api/resources/${upScan.id}/structure-index`,{
      method:"POST",
      headers:{"Content-Type":"application/json",...headers},
      body:JSON.stringify({text:"Unit 1: Your world",provider:"multi"})
    }),env)).json();
    assert.ok(openaiCalls>=1);
    assert.ok(claudeCalls>=1);
    assert.match(reStruct.provider,/Đa AI/);
    assert.equal(reStruct.bookMap.units[0].chunks.length,2);
    assert.equal(reStruct.bookMap.units[0].lessons[0].chunks.length,2);

    // Analyze single unit deep-dive
    const unitRes=await (await worker.fetch(new Request(`https://example.test/api/resources/${upScan.id}/analyze-unit`,{
      method:"POST",
      headers:{"Content-Type":"application/json",...headers},
      body:JSON.stringify({unitIndex:0,startPage:7,endPage:16,provider:"auto"})
    }),env)).json();
    assert.equal(unitRes.unit.code,"Unit 1");
    assert.match(unitRes.unit.chunks[0],/Whereabouts/);
    assert.equal(unitRes.unit.lessons[0].chunks[0],"It's famous for...");

    // Checkpoint/Resume test: batch 0 & 1 succeed, batch 2 fails -> index-plan returns savedProgress -> resume batch 2 -> index-save merges all 3 & cleans checkpoint
    const fdRes=new FormData();
    fdRes.append("title","Resume Book");
    fdRes.append("file",new File([pdfBuf],"resume.pdf",{type:"application/pdf"}));
    env.PDF_HELPER.extract=async()=>({pageCount:25,nonEmptyPages:0,pages:Array.from({length:25},(_,i)=>({page:i+1,text:""}))});
    const upR=await (await worker.fetch(new Request("https://example.test/api/uploads",{method:"POST",headers,body:fdRes}),env)).json();
    const planR=await (await worker.fetch(new Request(`https://example.test/api/resources/${upR.id}/index-plan`,{method:"POST",headers}),env)).json();
    assert.equal(planR.totalBatches,3);
    // Batch 0 & 1 pass
    for(const b of planR.batches.slice(0,2)){
      const r=await worker.fetch(new Request(`https://example.test/api/resources/${upR.id}/index-batch`,{
        method:"POST",headers:{"Content-Type":"application/json",...headers},body:JSON.stringify({mode:planR.mode,totalBatches:planR.totalBatches,pageCount:planR.pageCount,provider:"gemini",...b})
      }),env);
      assert.equal(r.status,200);
    }
    // Simulate re-opening later: index-plan reports savedProgress with 2 completed batches
    const planResume=await (await worker.fetch(new Request(`https://example.test/api/resources/${upR.id}/index-plan`,{method:"POST",headers}),env)).json();
    assert.equal(planResume.savedProgress.completedCount,2);
    assert.ok(planResume.savedProgress.completed["0"]);
    assert.ok(planResume.savedProgress.completed["1"]);
    // Complete batch 2 and save from saved checkpoint
    const b2=await worker.fetch(new Request(`https://example.test/api/resources/${upR.id}/index-batch`,{
      method:"POST",headers:{"Content-Type":"application/json",...headers},body:JSON.stringify({mode:planR.mode,totalBatches:planR.totalBatches,pageCount:planR.pageCount,provider:"gemini",...planR.batches[2]})
    }),env);
    assert.equal(b2.status,200);
    const finR=await (await worker.fetch(new Request(`https://example.test/api/resources/${upR.id}/index-save`,{
      method:"POST",headers:{"Content-Type":"application/json",...headers},body:JSON.stringify({useSaved:true,provider:"gemini"})
    }),env)).json();
    assert.equal(finR.extractStatus,"read");
    // Checkpoint must be cleared after index-save
    const planAfter=await (await worker.fetch(new Request(`https://example.test/api/resources/${upR.id}/index-plan`,{method:"POST",headers}),env)).json();
    assert.equal(planAfter.savedProgress,null);

    // Multi-group index-save test (> 55k chars) preserves Unit 1 through Unit 12 without truncation
    const hugePartials=Array.from({length:6},(_,idx)=>`Unit ${idx*2+1} & Unit ${idx*2+2}: `+"detailed lesson vocabulary and grammar content. ".repeat(350)); // ~100k chars total
    const finHuge=await (await worker.fetch(new Request(`https://example.test/api/resources/${upR.id}/index-save`,{
      method:"POST",headers:{"Content-Type":"application/json",...headers},body:JSON.stringify({partials:hugePartials,pageCount:142,provider:"gemini"})
    }),env)).json();
    assert.ok(finHuge.bookMap.units.some(u=>u.code==="Unit 1"));
    assert.ok(finHuge.bookMap.units.some(u=>u.code==="Unit 6"));
    assert.ok(finHuge.bookMap.units.some(u=>u.code==="Unit 12"));
  }finally{
    globalThis.fetch=oldFetch;
    sql.close();
  }
});

test("Vercel entrypoint api/index.js and build outputs handle Web fetch requests and forwarded proxy origins",async()=>{
  const {default:vercelHandler}=await import("../api/index.js");
  assert.equal(typeof vercelHandler.fetch,"function");
  const prevPid=process.env.FIREBASE_ALDEN_PROJECT_ID;
  const prevKey=process.env.FIREBASE_WEB_API_KEY;
  process.env.FIREBASE_ALDEN_PROJECT_ID="alden-vercel-test";
  process.env.FIREBASE_WEB_API_KEY="web-key-123";
  try{
    const cfgRes=await vercelHandler.fetch(new Request("https://internal-runtime.vercel/api/auth/config"));
    assert.equal(cfgRes.status,200);
    const cfg=await cfgRes.json();
    assert.equal(cfg.projectId,"alden-vercel-test");
    assert.equal(cfg.configured,true);

    // Reverse proxy origin check: x-forwarded-host + x-forwarded-proto matches Origin without false 403
    const proxyReq=new Request("http://127.0.0.1:3000/api/ai",{
      method:"POST",
      headers:{
        "origin":"https://aldenpath.vercel.app",
        "x-forwarded-host":"aldenpath.vercel.app",
        "x-forwarded-proto":"https"
      },
      body:JSON.stringify({mode:"organize"})
    });
    const proxyRes=await vercelHandler.fetch(proxyReq);
    // Passes origin check (returns 403 owner-auth instead of origin-mismatch, or 401 if Bearer)
    const proxyJson=await proxyRes.json();
    assert.notEqual(proxyJson.error,"Nguồn gửi không hợp lệ.");

    // Cross-site mismatch must still be blocked with 403
    const badProxyReq=new Request("http://127.0.0.1:3000/api/ai",{
      method:"POST",
      headers:{
        "origin":"https://evil.example",
        "x-forwarded-host":"aldenpath.vercel.app",
        "x-forwarded-proto":"https"
      },
      body:JSON.stringify({mode:"organize"})
    });
    const badRes=await vercelHandler.fetch(badProxyReq);
    assert.equal(badRes.status,403);
    assert.equal((await badRes.json()).error,"Nguồn gửi không hợp lệ.");
  }finally{
    if(prevPid===undefined)delete process.env.FIREBASE_ALDEN_PROJECT_ID;else process.env.FIREBASE_ALDEN_PROJECT_ID=prevPid;
    if(prevKey===undefined)delete process.env.FIREBASE_WEB_API_KEY;else process.env.FIREBASE_WEB_API_KEY=prevKey;
  }
});
