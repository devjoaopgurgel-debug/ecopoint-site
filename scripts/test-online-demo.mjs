import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {Readable} from 'node:stream';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import pg from 'pg';

const root=resolve(import.meta.dirname,'..');
const model=resolve(root,'..','ECOPOINT_3D_PRIVADO');
const bin=join(root,'node_modules','@embedded-postgres','windows-x64','native','bin');
const cluster=join(root,'.local','online-test-'+randomUUID().slice(0,8));
const port=55496;
const base={host:'127.0.0.1',port,user:'online_test_owner',database:'postgres',ssl:false,connectionTimeoutMillis:3000};
const make=()=>randomBytes(32).toString('base64url');
const qr=()=> 'ECO-'+randomBytes(16).toString('hex').toUpperCase();
const owner=(database)=>new pg.Client({...base,database});
const token=make(), access=make(), identityPassword=make(), runtimePassword=make();
const credentials='Basic '+Buffer.from('ecopoint:'+access).toString('base64');
const exec=(tool,args)=>execFileSync(join(bin,tool+'.exe'),args,{stdio:tool==='pg_ctl'?'inherit':'pipe',windowsHide:true});
const fixture=(path)=>readFile(join(root,path),'utf8');
const response=async(call,expected)=>{
 const result=await call;
 assert.equal(result.status,expected);
 return result;
};

function serve(handler){
 const server=createServer(async(req,res)=>{
  try{
   const url='http://127.0.0.1:'+server.address().port+req.url;
   const request=new Request(url,{method:req.method,headers:req.headers,...(req.method==='POST'?{body:Readable.toWeb(req),duplex:'half'}:{})});
   const output=await handler(request,{params:Promise.resolve({action:new URL(url).pathname.split('/').at(-1)})});
   res.writeHead(output.status,Object.fromEntries(output.headers));
   res.end(Buffer.from(await output.arrayBuffer()));
  }catch{res.writeHead(500);res.end();}
 });
 return new Promise(resolve=>server.listen(0,'127.0.0.1',()=>resolve(server)));
}

const clients=[];
const servers=[];
let running=false;
let fixturePool;
try{
 exec('initdb',['-D',cluster,'-U',base.user,'-A','trust','--encoding=UTF8','--locale=C']);
 exec('pg_ctl',['start','-D',cluster,'-l',join(cluster,'postgres.log'),'-o','-h 127.0.0.1 -p '+port,'-w','-t','20']);
 running=true;
 const manager=owner('postgres');clients.push(manager);await manager.connect();
 await manager.query('CREATE DATABASE neondb');
 await manager.query('CREATE DATABASE ecopoint_online_demo');
 const live=owner('neondb'),demo=owner('ecopoint_online_demo');clients.push(live,demo);
 await live.connect();await demo.connect();
 await live.query(await fixture('migrations/001_core.sql'));

 await demo.query(await fixture('infra/online-demo/storage.sql'));
 await demo.query(await fixture('infra/online-demo/002_wallet.sql'));
 await live.query(await fixture('infra/online-demo/identity.sql'));
 await manager.query('ALTER ROLE ecopoint_demo_identity LOGIN PASSWORD '+manager.escapeLiteral(identityPassword));
 await manager.query('ALTER ROLE ecopoint_demo_runtime LOGIN PASSWORD '+manager.escapeLiteral(runtimePassword));
 const active=qr(),unverified=qr(),blocked=qr();
 for(const [id,code,verified,isBlocked] of [['sample',active,true,false],['unverified',unverified,false,false],['blocked',blocked,true,true]]){
  await live.query(`INSERT INTO public."user"(id,name,email,"emailVerified",blocked,"termsVersion") VALUES($1,'Pessoa Fictícia',$2,$3,$4,'test')`,[id,id+'@example.test',verified,isBlocked]);
  await live.query('INSERT INTO public.qr_identifier(user_id,code) VALUES($1,$2)',[id,code]);
 }
 await live.query("INSERT INTO public.point_wallets(user_id,balance) VALUES('sample',123)");
 const productionState=async()=>(await live.query(`SELECT (SELECT balance FROM public.point_wallets WHERE user_id='sample') AS balance,
 (SELECT count(*)::int FROM public.deposits) AS deposits,(SELECT count(*)::int FROM public.point_entries) AS entries,
 (SELECT count(*)::int FROM public.machines) AS machines,(SELECT count(*)::int FROM demo.operations) AS legacy_demo`)).rows[0];
 const before=await productionState();
 // Use the same restricted roles and DB names as production, always on loopback.
 Object.assign(process.env,{
  NODE_ENV:'development',ECOPOINT_ONLINE_DEMO:'true',ECOPOINT_LOCAL_DEMO:'false',DEMO_API_TOKEN:token,DEMO_DATABASE_URL:'',
  DATABASE_URL:'postgresql://online_test_owner@127.0.0.1:'+port+'/neondb',ECOPOINT_3D_MEMBERS:JSON.stringify({ecopoint:access}),
  ONLINE_DEMO_DATABASE_URL:'postgresql://ecopoint_demo_runtime:'+runtimePassword+'@127.0.0.1:'+port+'/ecopoint_online_demo',
  ONLINE_DEMO_IDENTITY_DATABASE_URL:'postgresql://ecopoint_demo_identity:'+identityPassword+'@127.0.0.1:'+port+'/neondb'
 });
 fixturePool=(await import('../src/lib/db.ts')).pool;
 const api=await import('../src/app/api/v1/demo/[action]/route.ts');
 const site=await serve((req,ctx)=>api[req.method](req,ctx));servers.push(site);
 const siteURL='http://127.0.0.1:'+site.address().port;
 process.env.ECOPOINT_SITE_URL=siteURL;
 const gateway=await import(pathToFileURL(join(model,'app/api/demo/[action]/route.ts')).href);
 const proxy=await serve((req,ctx)=>gateway[req.method](req,ctx));servers.push(proxy);
 const remote='http://127.0.0.1:'+proxy.address().port;
 const call=(base,path,body,headers={})=>fetch(base+path,{method:body===undefined?'GET':'POST',
  headers:{...(body===undefined?{}:{'Content-Type':'application/json'}),...headers},...(body===undefined?{}:{body:JSON.stringify(body)})});
 const bridge=(action,body,headers={})=>call(remote,'/api/demo/'+action,body,{Authorization:credentials,...headers});
 const run=async(action,body,status=200)=>(await response(bridge(action,body),status)).json();
 await response(call(remote,'/api/demo/fair-identify',{code:active}),401);
 const storeURL=process.env.ONLINE_DEMO_DATABASE_URL;
 process.env.ONLINE_DEMO_DATABASE_URL=storeURL.replace('/ecopoint_online_demo','/neondb');
 await run('fair-identify',{code:active},503);
 process.env.ONLINE_DEMO_DATABASE_URL=storeURL;
 process.env.ECOPOINT_LOCAL_DEMO='true';
 await run('fair-identify',{code:active},503);
 process.env.ECOPOINT_LOCAL_DEMO='false';
 await response(bridge('fair-identify',{code:active},{Origin:'https://untrusted.example'}),403);
 await response(bridge('fair-identify',{code:'X'.repeat(1024)}),413);
 await response(call(siteURL,'/api/v1/demo/fair-identify',{code:active}),401);
 await response(call(siteURL,'/api/v1/demo/fair-identify',{code:active},{Authorization:'Bearer '+make()}),401);
 const real=await import('../src/app/api/v1/machine/[action]/route.ts');
 await response(real.POST(new Request(siteURL+'/api/v1/machine/deposit',{method:'POST',headers:{Authorization:'Bearer '+token}}),
  {params:Promise.resolve({action:'deposit'})}),401);
 for(const code of [qr(),unverified,blocked])await run('fair-identify',{code},404);
 // Only the disposable cluster's receiving role is taken offline. Restore it before testing the next operation.
 await demo.query('ALTER ROLE ecopoint_demo_runtime NOLOGIN');
 try{
  await demo.query("SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE usename='ecopoint_demo_runtime' AND datname=current_database()");
  await run('status',undefined,503);
 }finally{await demo.query('ALTER ROLE ecopoint_demo_runtime LOGIN');}
 assert.equal((await run('status',undefined)).mode,'online');
 const identified=await run('fair-identify',{code:active.toLowerCase()});
 assert.deepEqual(Object.keys(identified).sort(),['expiresAt','firstName','scope','sessionId']);
 assert.equal(identified.firstName,'Conta ECOPOINT');assert.equal(identified.scope,'online');
 const sessionId=identified.sessionId;
 await run('fair-start',{sessionId,material:'PET',requestId:randomUUID(),points:99},400);
 for(const [material,weight,points] of [['PET',38,3],['METAL',24,4],['PAPEL',15,1]]){
  const input={sessionId,requestId:randomUUID(),material};
  const start=await Promise.all([run('fair-start',input),run('fair-start',input)]);
  assert.equal(start[0].id,start[1].id);assert.equal(start[0].weight,weight);
  assert.equal(start[0].points,points);assert.equal(start[0].realCredits,0);
  await run('fair-start',{...input,material:material==='PET'?'PAPEL':'PET'},409);
  const completion={id:start[0].id,sessionId};
  await run('fair-complete',{...completion,sessionId:randomUUID()},404);
  await run('complete',{id:completion.id},404);
  await run('fair-complete',completion,409);
  await demo.query("UPDATE online_demo.cycles SET started_at=now()-interval '21 seconds' WHERE id=$1",[completion.id]);
  const results=await Promise.all([run('fair-complete',completion),run('fair-complete',completion)]);
  assert.deepEqual(results[0],results[1]);
  assert.equal(results[0].state,'completed');assert.equal(results[0].realCredits,0);
  await response(bridge('result?id='+completion.id),404);
 }
 const online=await import('../src/lib/online-demo.ts');
 assert.deepEqual(await online.personalSimulations('other'),[]);
 assert.equal((await online.personalSimulations('sample')).filter(x=>x.state==='completed').length,3);
 assert.equal((await online.simulationTotals()).reduce((total,row)=>total+row.points,0),8);
 assert.equal((await run('status',undefined)).mode,'online');
 const {demoWallet,claimDemoReward}=await import('../src/lib/demo-wallet.ts');
 const wallet=await demoWallet('sample');
 assert.deepEqual([wallet.balance,Number(wallet.earned),Number(wallet.grams),wallet.cycles,wallet.badges.find(b=>b.code==='reciclador').value].map(Number),[8,8,77,3,3]);
 assert.equal(wallet.badges.filter(b=>Number(b.value)>=b.goal).length,5);
 assert.equal((await demoWallet('other')).balance,0);
 await assert.rejects(claimDemoReward('other','guardiao'),{status:409});
 const claims=await Promise.all([claimDemoReward('sample','guardiao'),claimDemoReward('sample','guardiao')]);
 assert.equal(claims[0].id,claims[1].id);
 const afterClaim=await demoWallet('sample');assert.equal(afterClaim.balance,3);assert.equal(afterClaim.ledger.filter(e=>e.amount<0).length,1);
 await assert.rejects(claimDemoReward('sample','embaixador'),{status:409});
 // Import from the pre-wallet schema, using only identities selected by the migration.
 const previousSession=(await demo.query("INSERT INTO online_demo.sessions(subject,qr_hash) VALUES ('legacy',repeat('a',64)) RETURNING id")).rows[0].id;
 await demo.query(`INSERT INTO online_demo.cycles(request_id,session_id,material,weight,simulated_points,state,finished_at)
 SELECT gen_random_uuid(),$1,'PET',38,3,state,CASE WHEN state='started' THEN NULL ELSE now() END FROM unnest(ARRAY['completed','cancelled','started']) AS state`,[previousSession]);
 const backfill=await fixture('infra/online-demo/backfill.sql');assert.equal((await demo.query(backfill,[[]])).rowCount,0);
 assert.equal((await demo.query(backfill,[['legacy']])).rowCount,1);assert.equal((await demo.query(backfill,[['legacy']])).rowCount,0);
 assert.equal((await demoWallet('legacy')).balance,3);
 // Two different cards are individually affordable but exceed this fixture's combined balance.
 await demo.query(`INSERT INTO online_demo.cycles(request_id,session_id,material,weight,simulated_points,state,finished_at)
 SELECT gen_random_uuid(),$1,'PET',38,3,'completed',now() FROM generate_series(1,4)`,[previousSession]);
 await demo.query(backfill,[['legacy']]);assert.equal((await demoWallet('legacy')).balance,15);
 const competing=await Promise.allSettled(['guardiao','embaixador'].map(code=>claimDemoReward('legacy',code)));
 assert.equal(competing.filter(x=>x.status==='fulfilled').length,1);
 assert.equal(competing.find(x=>x.status==='rejected').reason.status,409);
 const competingWallet=await demoWallet('legacy');
 assert.ok([3,10].includes(competingWallet.balance));
 assert.equal(competingWallet.rewards.filter(r=>r.claimed_at).length,1);

 console.log('Carteira: créditos anteriores e novos, isolamento, selos, concorrência e débito único aprovados.');
 const cancel=await run('fair-start',{sessionId,requestId:randomUUID(),material:'METAL'});
 const cancelled=await run('fair-cancel',{sessionId,id:cancel.id});
 assert.equal(cancelled.state,'cancelled');assert.equal(cancelled.points,0);assert.equal(cancelled.simulated_points,0);
 await run('fair-complete',{sessionId,id:cancel.id},409);
 const revoke=await run('fair-start',{sessionId,requestId:randomUUID(),material:'PET'});
 await live.query("UPDATE public.qr_identifier SET code=$1 WHERE user_id='sample'",[qr()]);
 await run('fair-start',{sessionId,requestId:randomUUID(),material:'PET'},403);
 await run('fair-complete',{sessionId,id:revoke.id},403);
 await run('fair-identify',{code:active},404);

 const anonymous=await run('start',{requestId:randomUUID(),material:'PAPEL'});
 assert.equal(anonymous.simulated_grams,15);
 await demo.query("UPDATE online_demo.cycles SET started_at=now()-interval '21 seconds' WHERE id=$1",[anonymous.id]);
 await run('complete',{id:anonymous.id});
 assert.equal((await run('result?id='+anonymous.id)).realCredits,0);
 const {rows:[persisted]}=await demo.query("SELECT count(*)::int AS count,sum(simulated_points)::int AS points FROM online_demo.cycles WHERE session_id=$1 AND state='completed'",[sessionId]);
 assert.deepEqual(persisted,{count:3,points:8});
 assert.deepEqual(await productionState(),before);
 const identity=new pg.Client({...base,database:'neondb',user:'ecopoint_demo_identity',password:identityPassword});
 const runtime=new pg.Client({...base,database:'neondb',user:'ecopoint_demo_runtime',password:runtimePassword});
 clients.push(identity,runtime);await identity.connect();await runtime.connect();
 await assert.rejects(identity.query('SELECT * FROM public.qr_identifier'),{code:'42501'});
 await assert.rejects(identity.query('UPDATE public.point_wallets SET balance=0'),{code:'42501'});
 await assert.rejects(runtime.query('UPDATE public.point_wallets SET balance=0'),{code:'42501'});
 await assert.rejects(runtime.query('SELECT demo_identity.resolve($1)',[active]),{code:'42501'});
 await demo.query('UPDATE online_demo.identify_budget SET attempts=61,minute=now()');
 await run('fair-identify',{code:active},429);
 console.log('Integração: gateway, token, QR mínimo, rotação, três materiais, cancelamento, idempotência e permissões isoladas passaram.');
}finally{
 for(const server of servers){server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
 if(fixturePool)await fixturePool.end();
 for(const client of clients)await client.end();
 if(running)exec('pg_ctl',['stop','-D',cluster,'-m','fast','-w','-t','15']);
}
