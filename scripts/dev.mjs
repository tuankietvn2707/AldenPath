import { createServer } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync,readFileSync,existsSync,writeFileSync,unlinkSync,createWriteStream,createReadStream,statSync } from 'node:fs';
import { execFile,execFileSync } from 'node:child_process';
import { promisify } from 'node:util';
import { Readable } from 'node:stream';
const execFileAsync=promisify(execFile);
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createHash } from 'node:crypto';
import worker from '../dist/server/index.js';
const base=process.env.ALDEN_PREVIEW_DIR||join(process.cwd(),'.alden-data');
mkdirSync(base,{recursive:true});const sql=new DatabaseSync(join(base,'preview.sqlite'));
const pdfSwift=join(process.cwd(),'scripts','pdfkit-helper.swift');
const pdfBin=join(base,'pdfkit-helper');
function ensurePdfHelper(){
  if(!existsSync(pdfSwift))return null;
  try{
    const need=!existsSync(pdfBin)||statSync(pdfSwift).mtimeMs>statSync(pdfBin).mtimeMs;
    if(need)execFileSync('swiftc',['-O',pdfSwift,'-o',pdfBin],{stdio:'ignore'});
    return existsSync(pdfBin)?pdfBin:null;
  }catch{return existsSync(pdfBin)?pdfBin:null;}
}
const activePdfBin=ensurePdfHelper();
async function withPdfPath(fileId,buf,fn){
  if(fileId&&existsSync(join(base,fileId)))return fn(join(base,fileId));
  const tmp=join(tmpdir(),'alden-pdf-'+Date.now()+'-'+Math.random().toString(36).slice(2)+'.pdf');
  writeFileSync(tmp,Buffer.from(buf));
  try{return await fn(tmp);}finally{if(existsSync(tmp))unlinkSync(tmp);}
}
if(!sql.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='records'").get())sql.exec(readFileSync('drizzle/0000_workspace.sql','utf8'));
if(!sql.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='user_records'").get())sql.exec("CREATE TABLE IF NOT EXISTS user_records (owner_id TEXT NOT NULL, kind TEXT NOT NULL, id TEXT NOT NULL, data TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 1, updated TEXT NOT NULL, PRIMARY KEY (owner_id, kind, id));");
function loadDotEnv(){
  const out={};
  if(!existsSync('.env'))return out;
  for(const rawLine of readFileSync('.env','utf8').split(/\r?\n/)){
    const line=rawLine.trim();
    if(!line||line.startsWith('#'))continue;
    const eq=line.indexOf('=');
    if(eq<=0)continue;
    const k=line.slice(0,eq).trim();
    let v=line.slice(eq+1).trim();
    if((v.startsWith('"')&&v.endsWith('"'))||(v.startsWith("'")&&v.endsWith("'")))v=v.slice(1,-1);
    out[k]=v;
  }
  return out;
}
const fileEnv=loadDotEnv();
const cfg=k=>process.env[k]??fileEnv[k]??"";
let serviceAccountJson=cfg('FIREBASE_SERVICE_ACCOUNT_JSON');
if(!serviceAccountJson&&cfg('FIREBASE_SERVICE_ACCOUNT_PATH')&&existsSync(cfg('FIREBASE_SERVICE_ACCOUNT_PATH'))){
  serviceAccountJson=readFileSync(cfg('FIREBASE_SERVICE_ACCOUNT_PATH'),'utf8').trim();
}
function statement(q,params=[]){const stmt=sql.prepare(q);return{bind:(...values)=>statement(q,values),all:async()=>({results:stmt.all(...params)}),first:async()=>stmt.get(...params),run:async()=>({meta:{changes:Number(stmt.run(...params).changes)}})};}
const env={
  ALDEN_LOCAL_PREVIEW:"true",
  DATA_BACKEND:cfg('DATA_BACKEND')||"d1",
  DATA_MIGRATION_LOCK:cfg('DATA_MIGRATION_LOCK')||"false",
  FIREBASE_ALDEN_PROJECT_ID:cfg('FIREBASE_ALDEN_PROJECT_ID'),
  FIREBASE_ALDEN_DATABASE_ID:cfg('FIREBASE_ALDEN_DATABASE_ID')||"(default)",
  FIREBASE_WEB_API_KEY:cfg('FIREBASE_WEB_API_KEY'),
  FIREBASE_AUTH_DOMAIN:cfg('FIREBASE_AUTH_DOMAIN'),
  FIREBASE_SERVICE_ACCOUNT_JSON:serviceAccountJson,
  TUTORFLOW_PROJECT_ID:cfg('TUTORFLOW_PROJECT_ID'),
  TUTORFLOW_SERVICE_ACCOUNT_JSON:cfg('TUTORFLOW_SERVICE_ACCOUNT_JSON'),
  ALDEN_OWNER_EMAIL:cfg('ALDEN_OWNER_EMAIL'),
  GEMINI_API_KEY:cfg('GEMINI_API_KEY'),
  OPENAI_API_KEY:cfg('OPENAI_API_KEY'),
  ANTHROPIC_API_KEY:cfg('ANTHROPIC_API_KEY'),
  GEMINI_MODEL:cfg('GEMINI_MODEL'),
  OPENAI_MODEL:cfg('OPENAI_MODEL'),
  CLAUDE_MODEL:cfg('CLAUDE_MODEL'),
  AI_MODEL:cfg('AI_MODEL'),
  DB:{prepare:statement},
  BUCKET:{
    put:async(id,b)=>{
      const dest=join(base,id);
      if(b&&typeof b.getReader==='function'){
        const ws=createWriteStream(dest);
        const reader=b.getReader();
        try{
          while(true){
            const {done,value}=await reader.read();
            if(done)break;
            if(value&&value.length){
              await new Promise((resolve,reject)=>ws.write(Buffer.from(value),err=>err?reject(err):resolve()));
            }
          }
          await new Promise((resolve,reject)=>ws.end(err=>err?reject(err):resolve()));
        }catch(err){ws.destroy();throw err;}
      }else{
        writeFileSync(dest,Buffer.from(b));
      }
    },
    get:async id=>{
      const p=join(base,id);
      if(!existsSync(p))return null;
      const st=statSync(p);
      return {
        size:st.size,
        body:Readable.toWeb(createReadStream(p)),
        arrayBuffer:async()=>{const buf=readFileSync(p);return buf.buffer.slice(buf.byteOffset,buf.byteOffset+buf.byteLength);}
      };
    },
    delete:async id=>{if(existsSync(join(base,id)))unlinkSync(join(base,id));}
  },
  PDF_HELPER:activePdfBin?{
    extract:(fileId,buf)=>withPdfPath(fileId,buf,async p=>{
      const {stdout}=await execFileAsync(activePdfBin,['extract',p],{maxBuffer:128*1024*1024});
      return JSON.parse(stdout);
    }),
    split:(fileId,buf,startPage,endPage)=>withPdfPath(fileId,buf,async p=>{
      const outTmp=join(tmpdir(),'alden-split-'+Date.now()+'-'+Math.random().toString(36).slice(2)+'.pdf');
      try{
        await execFileAsync(activePdfBin,['split',p,String(startPage),String(endPage),outTmp],{maxBuffer:4*1024*1024});
        const res=readFileSync(outTmp);
        return new Uint8Array(res.buffer,res.byteOffset,res.byteLength);
      }finally{if(existsSync(outTmp))unlinkSync(outTmp);}
    })
  }:null
};
createServer(async(req,res)=>{try{const parts=[];for await(const part of req)parts.push(part);const origin='http://'+req.headers.host;const out=await worker.fetch(new Request(new URL(req.url,origin),{method:req.method,headers:req.headers,body:parts.length?Buffer.concat(parts):undefined}),env);res.writeHead(out.status,Object.fromEntries(out.headers));if(out.body){for await(const chunk of out.body)res.write(chunk);res.end();}else res.end();}catch{res.writeHead(500);res.end('Preview error');}}).listen(Number(process.env.PORT||4197),'127.0.0.1',()=>console.log('Alden Path preview: http://127.0.0.1:'+Number(process.env.PORT||4197)+' (storage: '+env.DATA_BACKEND+(env.FIREBASE_ALDEN_PROJECT_ID?' / '+env.FIREBASE_ALDEN_PROJECT_ID:'')+')'));