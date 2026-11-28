import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {setTimeout as wait} from 'node:timers/promises';
import pg from 'pg';
const site='http://127.0.0.1:3080';
const url=new URL(process.env.DATABASE_URL??'postgresql://invalid');
if(url.hostname!=='127.0.0.1'||!/^\/ecopoint_test_[a-z0-9_]+$/.test(url.pathname))throw new Error('Este teste exige a base PostgreSQL descartável ecopoint_test_* em loopback.');
const pool=new pg.Pool({connectionString:url.href});
const tag=randomUUID().slice(0,8),password='Ecopoint-local-'+tag;
const ip='127.40.'+parseInt(tag.slice(0,2),16)+'.'+parseInt(tag.slice(2,4),16);
const fetcher=(base,path,{body,cookie,authorization,origin=base}={})=>fetch(base+path,{
 method:body===undefined?'GET':'POST',redirect:'manual',signal:AbortSignal.timeout(12000),
 headers:{Origin:origin,'X-Forwarded-For':ip,...(cookie?{Cookie:cookie}:{}),...(authorization?{Authorization:authorization}:{}),...(body===undefined?{}:{'Content-Type':'application/json'})},
 body:body===undefined?undefined:JSON.stringify(body)
});
async function expectResponse(response,code){
 assert.equal(response.status,code,await response.clone().text());return response;
}
const post=(path,body,cookie,origin)=>fetcher(site,path,{body,cookie,origin});
const query=async(text,params)=> (await pool.query(text,params)).rows;
async function signup(name,slot){
 const r=await expectResponse(await post('/api/auth/sign-up/email',{name,email:slot+'-'+tag+'@example.test',password,confirmPassword:password,accept:true}),200);
 return {id:(await r.json()).user.id,cookie:r.headers.getSetCookie().map(v=>v.split(';')[0]).join('; ')};
}
try{
 assert.equal((await query("SELECT to_regclass('public.ecopoint_fair_installation') IS NOT NULL AS ready"))[0].ready,true);
 const owner=await signup('Titular Fictício','one'), stranger=await signup('Convidado Fictício','two');
 const award=(body,person=owner,origin=site)=>post('/api/conquistas',body,person.cookie,origin);
 const issue=(name,replace=null)=>({op:'certificate',name,replace,confirm:true});
 await expectResponse(await award({...issue('Ana'),confirm:false}),400);
 await expectResponse(await award(issue('Ana'),owner,'https://example.test'),403);
 await expectResponse(await award(issue('Ana <script>')),400);
 const copies=await Promise.all([award(issue('Ana')),award(issue('Ana'))]);
 const [first,repeated]=await Promise.all(copies.map(r=>expectResponse(r,200).then(r=>r.json())));
 assert.equal(first.id,repeated.id);
 assert.equal(first.signed,true);
 assert.equal((await query('SELECT name FROM "user" WHERE id=$1',[owner.id]))[0].name,'Titular Fictício');
 const long='Maria Júlia da Conceição Albuquerque de São José dos Santos e Gonçalves de Oliveira Matos de Almeida';
 const second=await expectResponse(await award(issue(long,first.id)),200).then(r=>r.json());
 assert.notEqual(first.id,second.id);
 assert.equal(second.name,long);
 assert.equal((await query('SELECT status FROM certificates WHERE id=$1',[first.id]))[0].status,'superseded');
 const pdfPath='/api/certificados/'+second.id+'?download=1';
 const pdf=await expectResponse(await fetcher(site,pdfPath,{cookie:owner.cookie}),200);
 assert.match(pdf.headers.get('content-disposition'),/^attachment/);
 assert.match(pdf.headers.get('cache-control'),/no-store/);
 const longPdf=Buffer.from(await pdf.arrayBuffer());
 assert.equal(longPdf.subarray(0,5).toString(),'%PDF-');
 await expectResponse(await fetcher(site,pdfPath,{cookie:stranger.cookie}),404);
 await expectResponse(await fetcher(site,'/api/certificados/'+first.id,{cookie:owner.cookie}),404);
 const all=await query('SELECT id FROM badges WHERE active');
 assert.equal(all.length,6);
 await expectResponse(await award({op:'select',id:all[0].id}),403);
 for(const row of all)await expectResponse(await award({op:'claim',id:row.id}),200);
 await expectResponse(await award({op:'claim',id:all[0].id}),200);
 await expectResponse(await award({op:'select',id:all[0].id}),200);
 assert.equal((await query('SELECT count(*)::int n FROM badge_claims WHERE user_id=$1',[owner.id]))[0].n,6);
 assert.equal((await query('SELECT count(*)::int n FROM point_entries WHERE user_id=$1',[owner.id]))[0].n,0);
 console.log('✓ Certificado assinado, confirmação, edição idempotente, PDF privado e seis selos sem débito');

 const machineToken=process.env.ECOPOINT_TEST_FAKE_MACHINE_TOKEN;
 if(machineToken){
  const machine=(action,body={})=>fetcher(site,'/api/v1/machine/'+action,{body,authorization:'Bearer '+machineToken});
  await expectResponse(await machine('status'),200);
  const alert={eventId:randomUUID(),code:'DOOR_OPEN'};
  await expectResponse(await machine('fault',alert),200);
  await expectResponse(await machine('fault',alert),200);
  await expectResponse(await machine('fault',{...alert,code:'TRAY_OUT'}),409);
  assert.equal((await query('SELECT count(*)::int n FROM machine_events WHERE event_id=$1',[alert.eventId]))[0].n,1);
  console.log('✓ Contato e falha do equipamento autenticados e idempotentes');
 }
}finally{await pool.end();}
