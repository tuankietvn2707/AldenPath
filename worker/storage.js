// Records are isolated per authenticated user (ownerId) when signed in.
function d1Records(env, ownerId = null) {
  if (ownerId) {
    return {
      async list() {
        const { results } = await env.DB.prepare("SELECT kind,id,data,version,updated FROM user_records WHERE owner_id=? ORDER BY updated DESC").bind(ownerId).all();
        return results.map(row => ({ ...row, data: JSON.parse(row.data) }));
      },
      async get(kind, id) {
        const row = await env.DB.prepare("SELECT kind,id,data,version,updated FROM user_records WHERE owner_id=? AND kind=? AND id=?").bind(ownerId, kind, id).first();
        return row ? { ...row, data: JSON.parse(row.data) } : null;
      },
      async put(kind, id, data, version, updated) {
        const raw = JSON.stringify(data);
        const result = version === 0
          ? await env.DB.prepare("INSERT INTO user_records(owner_id,kind,id,data,version,updated) VALUES(?,?,?,?,1,?) ON CONFLICT DO NOTHING").bind(ownerId,kind,id,raw,updated).run()
          : await env.DB.prepare("UPDATE user_records SET data=?, version=version+1, updated=? WHERE owner_id=? AND kind=? AND id=? AND version=?").bind(raw,updated,ownerId,kind,id,version).run();
        return !!result.meta.changes;
      },
      async remove(kind,id,version) {
        const result = await env.DB.prepare("DELETE FROM user_records WHERE owner_id=? AND kind=? AND id=? AND version=?").bind(ownerId,kind,id,version).run();
        return !!result.meta.changes;
      }
    };
  }
  return {
    async list() {
      const { results } = await env.DB.prepare("SELECT kind,id,data,version,updated FROM records ORDER BY updated DESC").all();
      return results.map(row => ({ ...row, data: JSON.parse(row.data) }));
    },
    async get(kind, id) {
      const row = await env.DB.prepare("SELECT kind,id,data,version,updated FROM records WHERE kind=? AND id=?").bind(kind, id).first();
      return row ? { ...row, data: JSON.parse(row.data) } : null;
    },
    async put(kind, id, data, version, updated) {
      const raw = JSON.stringify(data);
      const result = version === 0
        ? await env.DB.prepare("INSERT INTO records(kind,id,data,version,updated) VALUES(?,?,?,1,?) ON CONFLICT DO NOTHING").bind(kind,id,raw,updated).run()
        : await env.DB.prepare("UPDATE records SET data=?, version=version+1, updated=? WHERE kind=? AND id=? AND version=?").bind(raw,updated,kind,id,version).run();
      return !!result.meta.changes;
    },
    async remove(kind,id,version) {
      const result = await env.DB.prepare("DELETE FROM records WHERE kind=? AND id=? AND version=?").bind(kind,id,version).run();
      return !!result.meta.changes;
    }
  };
}
const tokenCache = new Map();
function firebaseConfig(env) {
  const id = env.FIREBASE_ALDEN_PROJECT_ID;
  if (!id || !/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(id)) throw Error("Firebase project is not configured");
  const account = JSON.parse(env.FIREBASE_SERVICE_ACCOUNT_JSON || "{}");
  if (account.project_id !== id || !account.client_email?.endsWith("@"+id+".iam.gserviceaccount.com") || !account.private_key) throw Error("Firebase project and credential do not match");
  return { id, account };
}
const base64url = value => btoa(String.fromCharCode(...new Uint8Array(value))).replace(/=/g,"").replace(/\+/g,"-").replace(/\//g,"_");
async function firebaseToken(env) {
  const {id,account} = firebaseConfig(env);
  const cached = tokenCache.get(id);
  if(cached?.key === account.private_key && cached.expires > Date.now()+60000) return cached.token;
  const bytes = text => new TextEncoder().encode(text);
  const now = Math.floor(Date.now()/1000);
  const header = base64url(bytes(JSON.stringify({alg:"RS256",typ:"JWT"})));
  const payload = base64url(bytes(JSON.stringify({iss:account.client_email,scope:"https://www.googleapis.com/auth/datastore",aud:"https://oauth2.googleapis.com/token",iat:now,exp:now+3600})));
  const pem = account.private_key.replace(/-----[^-]+-----|\s/g,"");
  const key = await crypto.subtle.importKey("pkcs8",Uint8Array.from(atob(pem),c=>c.charCodeAt(0)),{name:"RSASSA-PKCS1-v1_5",hash:"SHA-256"},false,["sign"]);
  const signature = await crypto.subtle.sign("RSASSA-PKCS1-v1_5",key,bytes(header+"."+payload));
  const res = await fetch("https://oauth2.googleapis.com/token",{method:"POST",body:new URLSearchParams({grant_type:"urn:ietf:params:oauth:grant-type:jwt-bearer",assertion:header+"."+payload+"."+base64url(signature)}),signal:AbortSignal.timeout(15000)});
  if(!res.ok)throw Error("Firebase authorization failed");
  const data = await res.json();
  tokenCache.set(id,{key:account.private_key,token:data.access_token,expires:Date.now()+data.expires_in*1000});
  return data.access_token;
}
function firestoreRecords(env, ownerId = null) {
  const {id} = firebaseConfig(env);
  const dbId = env.FIREBASE_ALDEN_DATABASE_ID || "(default)";
  const base = "https://firestore.googleapis.com/v1/projects/"+id+"/databases/"+encodeURIComponent(dbId)+"/documents";
  const col = ownerId ? "users/"+encodeURIComponent(ownerId)+"/records" : "aldenRecords";
  const key = (kind,id) => kind+"__"+id;
  const name = (kind,id) => "projects/"+env.FIREBASE_ALDEN_PROJECT_ID+"/databases/"+dbId+"/documents/"+col+"/"+key(kind,id);
  async function call(path,options={}) {
    const token = await firebaseToken(env);
    const res = await fetch(base+path,{...options,headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},signal:AbortSignal.timeout(20000)});
    if(res.status===404)return null;
    if([409,412].includes(res.status))return {conflict:true};
    if(!res.ok)throw Error("Firestore operation failed ("+res.status+")");
    return res.json();
  }
  function decode(doc) {
    const f=doc.fields;
    return {kind:f.kind.stringValue,id:f.id.stringValue,data:JSON.parse(f.data.stringValue),version:Number(f.version.integerValue),updated:f.updated.stringValue,updateTime:doc.updateTime};
  }
  async function get(kind,id) {
    const doc=await call("/"+col+"/"+key(kind,id));
    return doc?decode(doc):null;
  }
  async function commit(write) {
    const out=await call(":commit",{method:"POST",body:JSON.stringify({writes:[write]})});
    return !!out && !out.conflict;
  }
  return {
    async list() {
      const records=[];let pageToken="";
      do {
        const out=await call("/"+col+"?pageSize=300"+(pageToken?"&pageToken="+encodeURIComponent(pageToken):""));
        for(const doc of out?.documents||[])records.push(decode(doc));
        pageToken=out?.nextPageToken||"";
      }while(pageToken);
      return records.sort((a,b)=>b.updated.localeCompare(a.updated));
    },
    get,
    async put(kind,id,data,version,updated) {
      const current=await get(kind,id);
      if((current?.version||0)!==version)return false;
      return commit({update:{name:name(kind,id),fields:{kind:{stringValue:kind},id:{stringValue:id},data:{stringValue:JSON.stringify(data)},version:{integerValue:String(version+1)},updated:{stringValue:updated}}},currentDocument:current?{updateTime:current.updateTime}:{exists:false}});
    },
    async remove(kind,id,version) {
      const current=await get(kind,id);
      if(!current || current.version!==version)return false;
      return commit({delete:name(kind,id),currentDocument:{updateTime:current.updateTime}});
    },
    async importRecord(row) {
      const current=await get(row.kind,row.id);
      if(current)return {status:JSON.stringify(current.data)===JSON.stringify(row.data)&&current.version===row.version?"identical":"conflict",id:row.id,kind:row.kind};
      const fields={kind:{stringValue:row.kind},id:{stringValue:row.id},data:{stringValue:JSON.stringify(row.data)},version:{integerValue:String(row.version)},updated:{stringValue:row.updated}};
      const ok=await commit({update:{name:name(row.kind,row.id),fields},currentDocument:{exists:false}});
      return {status:ok?"copied":"retry",id:row.id,kind:row.kind};
    }
  };
}
function recordStore(env, ownerId = null) {
  if(env.DATA_BACKEND && !["d1","firestore"].includes(env.DATA_BACKEND))throw Error("Unknown data backend");
  return env.DATA_BACKEND==="firestore"?firestoreRecords(env, ownerId):d1Records(env, ownerId);
}
const certCache = { certs: null, expires: 0 };
function readTlv(buf, pos) {
  const tag = buf[pos++];
  let len = buf[pos++];
  if (len & 0x80) { const n = len & 0x7f; len = 0; for (let i = 0; i < n; i++) len = (len << 8) | buf[pos++]; }
  return { tag, content: pos, next: pos + len };
}
function extractSpkiFromPem(pem) {
  const raw = atob(pem.replace(/-----[^-]+-----|\s/g, ""));
  const der = Uint8Array.from(raw, c => c.charCodeAt(0));
  const cert = readTlv(der, 0);
  const tbs = readTlv(der, cert.content);
  let cur = tbs.content;
  if (der[cur] === 0xa0) cur = readTlv(der, cur).next;
  for (let i = 0; i < 5; i++) cur = readTlv(der, cur).next;
  const spkiEnd = readTlv(der, cur).next;
  return der.slice(cur, spkiEnd);
}
async function getFirebasePublicCerts() {
  if (certCache.certs && certCache.expires > Date.now()) return certCache.certs;
  const res = await fetch("https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com", { signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw Error("Cannot load Firebase Auth certificates");
  const cc = res.headers.get("cache-control") || "";
  const m = /max-age=(\d+)/i.exec(cc);
  certCache.certs = await res.json();
  certCache.expires = Date.now() + (m ? Number(m[1]) * 1000 : 3600000);
  return certCache.certs;
}
async function verifyFirebaseIdToken(token, projectId) {
  if (!projectId) throw Error("Firebase project is not configured");
  const parts = String(token || "").split(".");
  if (parts.length !== 3) throw Error("Invalid token");
  const b64d = s => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - s.length % 4) % 4)), c => c.charCodeAt(0));
  const dec = s => JSON.parse(new TextDecoder().decode(b64d(s)));
  const header = dec(parts[0]), payload = dec(parts[1]), now = Math.floor(Date.now() / 1000);
  if (header.alg !== "RS256" || !header.kid) throw Error("Unsupported token algorithm");
  if (payload.aud !== projectId || payload.iss !== "https://securetoken.google.com/" + projectId) throw Error("Token project mismatch");
  if (!payload.sub || !/^[a-zA-Z0-9_-]{1,128}$/.test(payload.sub) || payload.exp <= now || payload.iat > now + 300) throw Error("Token expired or invalid");
  const certs = await getFirebasePublicCerts();
  const pem = certs[header.kid];
  if (!pem) throw Error("Unknown signing key");
  const key = await crypto.subtle.importKey("spki", extractSpkiFromPem(pem), { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
  const ok = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, b64d(parts[2]), new TextEncoder().encode(parts[0] + "." + parts[1]));
  if (!ok) throw Error("Invalid token signature");
  return { uid: payload.sub, email: payload.email || "", name: payload.name || "", picture: payload.picture || "" };
}
async function inflateBytes(bytes, format) {
  if (typeof DecompressionStream === "undefined") return null;
  const ds = new DecompressionStream(format);
  const writer = ds.writable.getWriter();
  writer.write(bytes);
  writer.close();
  const out = [];
  const reader = ds.readable.getReader();
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    out.push(value);
  }
  const total = out.reduce((s, a) => s + a.length, 0);
  const res = new Uint8Array(total);
  let off = 0;
  for (const a of out) { res.set(a, off); off += a.length; }
  return res;
}
function decodeXmlEntities(s) {
  return s.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));
}
async function extractDocxText(buf) {
  const bytes = new Uint8Array(buf);
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65558); i--) {
    if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) return { text: "", status: "unreadable", note: "Tệp DOCX không đúng định dạng ZIP." };
  const cdOffset = dv.getUint32(eocd + 16, true);
  const cdCount = dv.getUint16(eocd + 10, true);
  let pos = cdOffset;
  for (let i = 0; i < cdCount && pos + 46 <= bytes.length; i++) {
    if (dv.getUint32(pos, true) !== 0x02014b50) break;
    const method = dv.getUint16(pos + 10, true);
    const compSize = dv.getUint32(pos + 20, true);
    const nameLen = dv.getUint16(pos + 28, true);
    const extraLen = dv.getUint16(pos + 30, true);
    const cmtLen = dv.getUint16(pos + 32, true);
    const localOff = dv.getUint32(pos + 42, true);
    const name = new TextDecoder().decode(bytes.subarray(pos + 46, pos + 46 + nameLen));
    pos += 46 + nameLen + extraLen + cmtLen;
    if (name !== "word/document.xml") continue;
    const lNameLen = dv.getUint16(localOff + 26, true);
    const lExtraLen = dv.getUint16(localOff + 28, true);
    const dataStart = localOff + 30 + lNameLen + lExtraLen;
    const slice = bytes.subarray(dataStart, dataStart + compSize);
    let xmlBytes = null;
    if (method === 0) xmlBytes = slice;
    else if (method === 8) xmlBytes = await inflateBytes(slice, "deflate-raw");
    if (!xmlBytes) return { text: "", status: "unreadable", note: "Không giải nén được nội dung DOCX." };
    const xml = new TextDecoder().decode(xmlBytes);
    const paras = xml.split(/<\/w:p>/i).map(p => {
      const runs = [...p.matchAll(/<w:t[^>]*>([\s\S]*?)<\/w:t>/gi)].map(m => decodeXmlEntities(m[1]));
      return runs.join("").trim();
    }).filter(Boolean);
    const joined = paras.join("\n").trim();
    if (!joined) return { text: "", status: "unreadable", note: "Tệp DOCX không có nội dung văn bản." };
    const truncated = joined.length > 24000;
    return { text: joined.slice(0, 24000), status: truncated ? "partial" : "read", note: truncated ? "Đã trích xuất 24.000 ký tự đầu của tệp DOCX." : "Đã trích xuất đầy đủ nội dung văn bản từ DOCX." };
  }
  return { text: "", status: "unreadable", note: "Không tìm thấy word/document.xml trong tệp DOCX." };
}
function decodePdfString(raw) {
  let out = "";
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch === "\\" && i + 1 < raw.length) {
      const nxt = raw[++i];
      if (nxt === "n") out += "\n";
      else if (nxt === "r") out += " ";
      else if (nxt === "t") out += "\t";
      else if (/[0-7]/.test(nxt)) {
        const oct = nxt + (raw[i + 1] && /[0-7]/.test(raw[i + 1]) ? raw[++i] : "") + (raw[i + 1] && /[0-7]/.test(raw[i + 1]) ? raw[++i] : "");
        out += String.fromCharCode(parseInt(oct, 8));
      } else out += nxt;
    } else out += ch;
  }
  return out;
}
function extractPdfOperators(textStream) {
  const chunks = [];
  const btBlocks = textStream.match(/BT[\s\S]*?ET/g) || [textStream];
  for (const blk of btBlocks) {
    const tjMatches = blk.matchAll(/\((?:\\.|[^\\()])*\)\s*(?:Tj|'|")/g);
    for (const m of tjMatches) {
      const inner = m[0].replace(/^\(/, "").replace(/\)\s*(?:Tj|'|")$/, "");
      chunks.push(decodePdfString(inner));
    }
    const tjArrays = blk.matchAll(/\[([\s\S]*?)\]\s*TJ/g);
    for (const arr of tjArrays) {
      const parts = [...arr[1].matchAll(/\((?:\\.|[^\\()])*\)/g)].map(x => decodePdfString(x[0].slice(1, -1)));
      if (parts.length) chunks.push(parts.join(""));
    }
  }
  return chunks.join(" ").replace(/[^\x20-\x7E\u00C0-\u1EF9\n\r\t]/g, " ").replace(/\s+/g, " ").trim();
}
async function extractPdfText(buf, env = {}) {
  if (env.PDF_HELPER?.extract) {
    try {
      const info = await env.PDF_HELPER.extract(env._pdfFileId || null, buf);
      const pageCount = Number(info?.pageCount) || 0;
      const nonEmptyPages = Number(info?.nonEmptyPages) || 0;
      const pages = Array.isArray(info?.pages) ? info.pages : [];
      const fullText = pages.filter(p => p.text).map(p => `--- Trang ${p.page} ---\n${p.text}`).join("\n\n").trim();
      const alphaCount = (fullText.match(/[a-zA-Z0-9\u00C0-\u1EF9]/g) || []).length;
      if (alphaCount < 25 || nonEmptyPages === 0) {
        return {
          text: "",
          fullText: "",
          pageCount,
          nonEmptyPages: 0,
          status: "unreadable",
          note: `PDF gồm ${pageCount || "?"} trang nhưng chưa có lớp văn bản (PDF scan/ảnh). Hãy bấm 'AI đọc toàn bộ sách' hoặc dán mục lục vào ô Ghi chú.`
        };
      }
      const fullCoverage = pageCount > 0 && nonEmptyPages >= Math.max(1, Math.floor(pageCount * 0.7));
      return {
        text: fullText.slice(0, 24000),
        fullText,
        pageCount,
        nonEmptyPages,
        status: fullCoverage ? "read" : "partial",
        note: fullCoverage
          ? `Đã trích xuất đầy đủ ${nonEmptyPages}/${pageCount} trang (${fullText.length.toLocaleString("vi-VN")} ký tự).`
          : `Đã trích xuất văn bản từ ${nonEmptyPages}/${pageCount} trang (${fullText.length.toLocaleString("vi-VN")} ký tự); phần còn lại có thể là trang ảnh.`
      };
    } catch {}
  }
  const bytes = new Uint8Array(buf);
  const latin = new TextDecoder("latin1").decode(bytes);
  const collected = [];
  let streamCount = 0, failedStreams = 0;
  const streamRe = /<<([\s\S]*?)>>\s*stream\r?\n([\s\S]*?)\r?\nendstream/g;
  for (const m of latin.matchAll(streamRe)) {
    streamCount++;
    const dict = m[1], startOff = m.index + m[0].indexOf("stream") + 6;
    const rawBody = m[2];
    let textChunk = "";
    if (/\/FlateDecode/i.test(dict)) {
      const bodyStart = latin[startOff] === "\r" && latin[startOff + 1] === "\n" ? startOff + 2 : latin[startOff] === "\n" ? startOff + 1 : startOff;
      const bodyEnd = bodyStart + rawBody.length;
      const rawBytes = bytes.subarray(bodyStart, bodyEnd);
      try {
        const dec = await inflateBytes(rawBytes, "deflate");
        if (dec) textChunk = extractPdfOperators(new TextDecoder("latin1").decode(dec));
      } catch { failedStreams++; }
    } else if (!/\/Image|\/DCTDecode|\/JPXDecode/i.test(dict)) {
      textChunk = extractPdfOperators(rawBody);
    }
    if (textChunk) collected.push(textChunk);
  }
  if (!streamCount) {
    const direct = extractPdfOperators(latin);
    if (direct) collected.push(direct);
  }
  const merged = collected.join("\n").replace(/\n{3,}/g, "\n\n").trim();
  const alphaCount = (merged.match(/[a-zA-Z0-9\u00C0-\u1EF9]/g) || []).length;
  if (alphaCount < 25) {
    return { text: "", fullText: "", status: "unreadable", note: "PDF chưa có lớp văn bản đọc được (có thể là PDF scan/ảnh). Hãy bấm 'AI đọc toàn bộ sách' hoặc dán ghi chú bổ sung." };
  }
  const truncated = merged.length > 24000;
  const partial = truncated || (failedStreams > 0 && failedStreams >= streamCount / 2);
  return {
    text: merged.slice(0, 24000),
    fullText: merged,
    status: partial ? "partial" : "read",
    note: truncated ? `Đã trích xuất toàn bộ ${merged.length.toLocaleString("vi-VN")} ký tự văn bản từ lớp chữ của PDF.` : partial ? "Đọc được một phần văn bản trong PDF." : "Đã trích xuất văn bản từ lớp chữ của PDF."
  };
}
async function extractDocumentText(filename, buf, env = {}) {
  const lower = String(filename || "").toLowerCase();
  if (/\.(txt|md|csv|json)$/i.test(lower)) {
    const raw = new TextDecoder().decode(buf).trim();
    const truncated = raw.length > 24000;
    return { text: raw.slice(0, 24000), fullText: raw, status: raw ? (truncated ? "partial" : "read") : "unreadable", note: truncated ? `Đã đọc ${raw.length.toLocaleString("vi-VN")} ký tự (hiển thị 24.000 ký tự đầu để xem trước).` : raw ? "Đã đọc toàn bộ nội dung tệp văn bản." : "Tệp văn bản trống." };
  }
  if (/\.docx$/i.test(lower)) {
    try {
      const r = await extractDocxText(buf);
      return { ...r, fullText: r.text || "" };
    } catch { return { text: "", fullText: "", status: "unreadable", note: "Không thể đọc cấu trúc tệp DOCX." }; }
  }
  if (/\.pdf$/i.test(lower)) {
    try { return await extractPdfText(buf, env); } catch { return { text: "", fullText: "", status: "unreadable", note: "Không thể giải mã tệp PDF." }; }
  }
  if (/\.(png|jpe?g|webp|gif)$/i.test(lower)) {
    return { text: "", fullText: "", status: "reference", note: "Ảnh được lưu để tham khảo. Bạn có thể bấm 'AI đọc toàn bộ sách' hoặc nhập nội dung vào ô Ghi chú." };
  }
  return { text: "", fullText: "", status: "unsupported", note: "Định dạng này hiện chỉ lưu để tham khảo, chưa hỗ trợ trích xuất văn bản tự động." };
}
function storageStatus(env) {
  return {backend:env.DATA_BACKEND==="firestore"?"firestore":"d1",firebaseConfigured:!!env.FIREBASE_ALDEN_PROJECT_ID&&!!env.FIREBASE_SERVICE_ACCOUNT_JSON,projectId:env.FIREBASE_ALDEN_PROJECT_ID||null,files:"r2",migrationLocked:env.DATA_MIGRATION_LOCK==="true"};
}
async function firebaseMigration(env) {
  // Requires writes to have been frozen in an earlier deployment and all in-flight
  // requests drained. The legacy DB remains unchanged for recovery.
  if(env.DATA_MIGRATION_LOCK!=="true" || env.DATA_BACKEND==="firestore")return problem("Cần khóa ghi và giữ nguồn D1 trước khi chuyển.",409);
  const source=await d1Records(env).list(),target=firestoreRecords(env),results=[];
  for(const row of source)results.push(await target.importRecord(row));
  const verified=[];
  for(const row of source) {
    const dest=await target.get(row.kind,row.id);
    verified.push({kind:row.kind,id:row.id,ok:!!dest&&dest.version===row.version&&JSON.stringify(dest.data)===JSON.stringify(row.data)});
  }
  return response({results,verified,ready:verified.every(r=>r.ok),filesTransferred:false,sourceRetained:true});
}
