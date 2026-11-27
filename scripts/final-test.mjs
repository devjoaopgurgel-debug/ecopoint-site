import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {setTimeout as wait} from 'node:timers/promises';
import pg from 'pg';
const site='http://127.0.0.1:3080';
const model='http://127.0.0.1:3081';
const url=new URL(process.env.DATABASE_URL??'postgresql://invalid');
if(url.hostname!=='127.0.0.1'||url.port!=='55491'||url.pathname!=='/ecopoint_2am_demo'||process.env.ECOPOINT_LOCAL_DEMO!=='true')throw new Error('Este teste exige a instalação isolada de feira.');
const pool=new pg.Pool({connectionString:url.href});
const members=JSON.parse(process.env.ECOPOINT_3D_MEMBERS??'{}');
const auth='Basic '+Buffer.from('ecopoint:'+members.ecopoint).toString('base64');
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
const gateway=(path,body,code=200)=>fetcher(model,'/api/demo/'+path,{body,authorization:auth}).then(r=>expectResponse(r,code)).then(r=>r.json());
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
 await writeFile('.local/2am-demo/certificado-longo-teste.pdf',longPdf);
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
 const qrPage=await expectResponse(await fetcher(site,'/painel/qr',{cookie:owner.cookie}),200);
 const qr=(await qrPage.text()).match(/ECO-[A-F0-9]{32}/)?.[0];
 assert.ok(qr);
 await expectResponse(await fetcher(model,'/api/demo/fair-identify',{body:{code:qr}}),401);
 await expectResponse(await post('/api/v1/demo/fair-identify',{code:qr},owner.cookie),401);
 const cases=[['PET',38],['METAL',24],['PAPEL',15]];
 const cycles=[];
 for(const [material,weight] of cases){
  const session=await gateway('fair-identify',{code:qr});
  const requestId=randomUUID();
  const cycle=await gateway('fair-start',{sessionId:session.sessionId,material,requestId});
  assert.equal((await gateway('fair-start',{sessionId:session.sessionId,material,requestId})).id,cycle.id);
  const rate=(await query('SELECT grams_per_point FROM point_rules WHERE material=$1',[material]))[0].grams_per_point;
  assert.equal(cycle.weight,weight);
  assert.equal(cycle.points,Math.floor(weight/rate));
  cycles.push({sessionId:session.sessionId,id:cycle.id,points:cycle.points});
 }
 await gateway('fair-complete',{id:cycles[0].id,sessionId:cycles[0].sessionId},409);
 const session=await gateway('fair-identify',{code:qr});
 const pending=await gateway('fair-start',{sessionId:session.sessionId,material:'PET',requestId:randomUUID()});
 const cancel={id:pending.id,sessionId:session.sessionId};
 assert.equal((await gateway('fair-cancel',cancel)).state,'cancelled');
 await gateway('fair-complete',cancel,409);
 const expiring=await gateway('fair-identify',{code:qr});
 const expiredRequest={sessionId:expiring.sessionId,material:'PAPEL',requestId:randomUUID()};
 const expired=await gateway('fair-start',expiredRequest);
 await pool.query("UPDATE demo.fair_sessions SET expires_at=now()-interval '1 second' WHERE id=$1",[expiring.sessionId]);
 await pool.query("UPDATE demo.fair_cycles SET started_at=now()-interval '25 seconds' WHERE id=$1",[expired.id]);
 await gateway('fair-start',expiredRequest,403);
 await gateway('fair-complete',{id:expired.id,sessionId:expiring.sessionId},403);
 assert.equal((await gateway('fair-cancel',{id:expired.id,sessionId:expiring.sessionId})).state,'cancelled');
 await wait(21000);
 for(const cycle of cycles){
  const input={id:cycle.id,sessionId:cycle.sessionId};
  const [a,b]=await Promise.all([gateway('fair-complete',input),gateway('fair-complete',input)]);
  assert.equal(a.depositId,b.depositId);
  assert.equal(a.realCredits,0);
  assert.equal(a.origin,'demo');
 }
 assert.equal((await query("SELECT count(*)::int n FROM deposits WHERE user_id=$1 AND origin='demo'",[owner.id]))[0].n,3);
 assert.equal((await query("SELECT count(*)::int n FROM deposits WHERE user_id=$1 AND origin='real'",[owner.id]))[0].n,0);
 assert.equal((await query('SELECT balance FROM point_wallets WHERE user_id=$1',[owner.id]))[0].balance,String(cycles.reduce((acc,c)=>acc+c.points,0)));
 const abandoned=await gateway('fair-identify',{code:qr});
 await pool.query('UPDATE qr_identifier SET code=$1 WHERE user_id=$2',['ECO-'+randomUUID().replaceAll('-','').toUpperCase(),owner.id]);
 await gateway('fair-identify',{code:qr},404);
 await gateway('fair-start',{sessionId:abandoned.sessionId,requestId:randomUUID(),material:'PAPEL'},403);
 console.log('✓ QR de conta, PET/metal/papel, cancelamento, expiração, rotação, repetição concorrente e saldo isolado');
}finally{await pool.end();}
