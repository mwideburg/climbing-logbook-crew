// The connector from sign-in to database: node tests/voice/connector.mjs
import http from 'node:http'; import {spawn} from 'node:child_process'; import {webcrypto as wc} from 'node:crypto';
import { makeDb, as, UID } from './db.mjs';
const db=await makeDb();
const kp=await wc.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);
const jwk={...await wc.subtle.exportKey('jwk',kp.publicKey),kid:'k1',alg:'ES256',use:'sig'};
const b=o=>Buffer.from(typeof o==='string'?o:JSON.stringify(o)).toString('base64url');
async function token(claims){const n=Math.floor(Date.now()/1000);const h=b({alg:'ES256',kid:'k1',typ:'JWT'})+'.'+b({sub:UID,role:'authenticated',aud:'authenticated',iss:'http://127.0.0.1:7001/auth/v1',iat:n,exp:n+600,...claims});return h+'.'+Buffer.from(await wc.subtle.sign({name:'ECDSA',hash:'SHA-256'},kp.privateKey,Buffer.from(h))).toString('base64url')}
http.createServer((q,s)=>{let t='';q.on('data',d=>t+=d);q.on('end',async()=>{ if(q.url.includes('jwks'))return s.end(JSON.stringify({keys:[jwk]}));
  const name=q.url.match(/rpc\/(\w+)/)?.[1]; const claims=JSON.parse(Buffer.from((q.headers.authorization||'').split('.')[1]||'e30','base64url')); const a=JSON.parse(t||'{}'); const k=Object.keys(a);
  s.setHeader('content-type','application/json'); try{const r=await as(db,claims,`select ${name}(${k.map((x,i)=>`${x} => $${i+1}${x==='p_date'?'::text::date':/climb$|changes/.test(x)&&typeof a[x]==='object'?'::jsonb':''}`)}) r`,k.map(x=>a[x]!==null&&typeof a[x]==='object'?JSON.stringify(a[x]):a[x])); s.end(JSON.stringify(r[0].r))}catch(e){s.statusCode=400;s.end(JSON.stringify({message:e.message,code:e.code}))}})}).listen(7001);
const fn = new URL('../../supabase/functions/logbook/index.ts', import.meta.url).pathname;
const p=spawn('npx',['deno','serve','-A','--no-config','--port','7002',fn],{detached:true,env:{...process.env,SUPABASE_URL:'http://127.0.0.1:7001',SUPABASE_PUBLISHABLE_KEYS:'{"default":"sb_publishable_x"}',SUPABASE_JWKS:JSON.stringify({keys:[jwk]}),SUPABASE_FUNCTION_SLUG:'logbook',NO_PROXY:'127.0.0.1',no_proxy:'127.0.0.1'}}); let log=''; p.stderr.on('data',d=>log+=d);p.stdout.on('data',d=>log+=d);
const U='http://127.0.0.1:7002/logbook'; for(let i=0;i<90;i++){try{await fetch(U);break}catch{await new Promise(r=>setTimeout(r,1000))}}
let ok=0,bad=0;const check=(n,c,d)=>{c?ok++:(bad++,console.log('FAIL',n,JSON.stringify(d)))};
let r=await fetch(U,{method:'POST',body:'{}'}); check('401',r.status===401&&/resource_metadata/.test(r.headers.get('www-authenticate')),[r.status,r.headers.get('www-authenticate')]);
r=await fetch(U+'/oauth-protected-resource'); const m=await r.json(); check('metadata',/functions\/v1\/logbook$/.test(m.resource)&&/auth\/v1/.test(m.authorization_servers[0]),m); console.log(m);
r=await fetch(U,{method:'POST',headers:{authorization:'Bearer '+(await token({}))+'x'},body:'{}'}); check('forged',r.status===401,r.status);
const T=await token({client_id:'claude'}); let id=0;
async function mcp(method,params){const r=await fetch(U,{method:'POST',headers:{authorization:'Bearer '+T,'content-type':'application/json',accept:'application/json, text/event-stream','mcp-protocol-version':'2025-06-18'},body:JSON.stringify({jsonrpc:'2.0',id:++id,method,params})}); const t=await r.text(); try{return JSON.parse(t.startsWith('{')?t:t.split('\n').find(l=>l.startsWith('data:')).slice(5))}catch{return {status:r.status,t}}}
r=await mcp('initialize',{protocolVersion:'2025-06-18',capabilities:{},clientInfo:{name:'t',version:'1'}}); check('init',/Never guess/.test(r.result?.instructions),r);
r=await mcp('tools/list',{}); check('tools',r.result?.tools.map(t=>t.name).join()==='get_logbook,find_climb,log_climb,fix_climb'&&r.result.tools.every(t=>t.inputSchema.additionalProperties===false),r);
const call=async(name,args)=>{const r=await mcp('tools/call',{name,arguments:args});return {err:!!(r.error||r.result?.isError),text:r.error?.message||r.result?.content?.[0]?.text||JSON.stringify(r)}};
const today=new Date().toISOString().slice(0,10);
r=await call('get_logbook',{}); check('logbook',/Gym 1/.test(r.text),r);
r=await call('log_climb',{date:today,location:'Gym 1',board:'Tension',angle:40,name:'End of All Sorrows',grade:'V3',result:'Send',attempts:3,said:'Tension Board V3 End of All Sorrows in 3 attempts'}); check('log',!r.err&&/"attempts":3/.test(r.text),r); const cid=!r.err&&JSON.parse(r.text).climb_id;
r=await call('find_climb',{name:'and of all sorrow'}); check('find',/End of All Sorrows/.test(r.text),r);
r=await call('fix_climb',{climb_id:cid,grade:'V4',said:'actually V4'}); check('fix',!r.err&&/"V4"/.test(r.text),r);
r=await call('log_climb',{date:today,location:'Gym 1',tag_color:'orange',effort:'Limit',said:'x'}); check('missing result',r.err&&/result/.test(r.text),r);
r=await call('log_climb',{date:today,location:'Gym 1',tag_color:'orange',result:'Send',said:'x'}); check('db asks',r.err&&/Ask how many attempts/.test(r.text),r);
r=await call('log_climb',{date:today,location:'Gym 1',grade:'V20',result:'Flash',said:'x'}); check('V20',r.err,r);
r=await call('log_climb',{date:today,location:'Gym 1',grade:'V2',result:'Flash',said:'x',sql:'drop'}); check('extra field',r.err&&/sql/.test(r.text),r);
r=await call('delete_climb',{climb_id:cid}); check('no delete tool',r.err,r);
console.log('DONE',ok,'passed',bad,'failed'); if(bad)console.log(log.slice(-1500)); process.kill(-p.pid, 'SIGKILL'); process.exit();
