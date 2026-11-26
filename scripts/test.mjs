import assert from 'node:assert/strict';
import {randomUUID,randomBytes,createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import pg from 'pg';
const site=process.env.ECOPOINT_TEST_URL??'http://127.0.0.1:3000';
const url=process.env.DATABASE_URL;
const dburl=new URL(url??'postgresql://invalid@invalid/invalid');
const local=new URL(site);
if(dburl.hostname!=='127.0.0.1'||!dburl.pathname.startsWith('/ecopoint_')||local.hostname!=='127.0.0.1'||!process.env.ECOPOINT_TEST_MAILBOX||!process.env.DEMO_API_TOKEN)throw Error('Exige banco e servidor de teste locais e caixa de e-mail local.');
const pgpool=new pg.Pool({connectionString:url});
const check=(label)=>console.log('✓ '+label);
const run=promisify(execFile);
const tag=randomUUID().slice(0,8);
const ip='127.30.'+parseInt(tag.slice(0,2),16)+'.'+parseInt(tag.slice(2,4),16);
const old='Ecopoint-'+tag+'-Inicial';
const replacement='Ecopoint-'+tag+'-Atualizada';
const call=(path,{body,cookie,bearer}={})=>fetch(site+path,{redirect:'manual',method:body===undefined?'GET':'POST',headers:{Origin:site,'X-Forwarded-For':ip,...(body===undefined?{}:{'Content-Type':'application/json'}),...(cookie?{Cookie:cookie}:{}),...(bearer?{Authorization:'Bearer '+bearer}:{})},body:body===undefined?undefined:JSON.stringify(body)});
const auth=(path,body)=>call('/api/auth/'+path,{body});
function cookies(r){return r.headers.getSetCookie().map(x=>x.split(';')[0]).join('; ');}
async function expectCode(response,code){assert.equal(response.status,code,await response.clone().text());return response;}
async function signup(name,slot){
 const email=tag+'-'+slot+'@example.test';
 const response=await expectCode(await auth('sign-up/email',{name,email,password:old,confirmPassword:old,accept:true}),200);
 const data=await response.json();
 assert.ok(cookies(response).includes('session_token='));
 return {id:data.user.id,email,cookie:cookies(response)};
}
async function scalar(query,values=[]){return (await pgpool.query(query,values)).rows[0];}

try {
 const guest=await call('/painel');
 assert.ok([302,303,307,308].includes(guest.status));
 await expectCode(await auth('sign-up/email',{name:'Conta Rejeitada',email:tag+'@example.test',password:old,confirmPassword:'divergente',accept:true}),400);
 await expectCode(await auth('sign-up/email',{name:'Conta Rejeitada',email:tag+'@example.test',password:old,confirmPassword:old,accept:false}),400);
 const person=await signup('Pessoa de Teste','user');
 const other=await signup('Segunda Pessoa','other');
 assert.notEqual((await scalar('SELECT password FROM account WHERE "userId"=$1',[person.id])).password,old);
 await expectCode(await auth('sign-in/email',{email:person.email,password:'Senha incorreta'}),401);
 const login=await expectCode(await auth('sign-in/email',{email:person.email,password:old,rememberMe:true}),200);
 person.cookie=cookies(login);
 await expectCode(await call('/painel',{cookie:person.cookie}),200);
 await expectCode(await call('/painel/admin',{cookie:person.cookie}),404);
 await pgpool.query('UPDATE "user" SET role=$1 WHERE id=$2',['admin',other.id]);
 await expectCode(await call('/painel/admin',{cookie:other.cookie}),200);
 await pgpool.query('UPDATE "user" SET blocked=true WHERE id=$1',[other.id]);
 assert.equal((await call('/painel',{cookie:other.cookie})).status,307);
 await pgpool.query('UPDATE "user" SET blocked=false WHERE id=$1',[other.id]);
 check('Cadastro, confirmação, aceite, hash, login, rotas, bloqueio e permissão administrativa');

 await expectCode(await auth('request-password-reset',{email:person.email,redirectTo:site+'/'}),200);
 const messages=(await readFile(process.env.ECOPOINT_TEST_MAILBOX,'utf8')).trim().split('\n').map(JSON.parse);
 const mail=messages.findLast(x=>x.to===person.email&&x.subject.includes('Recuperar'));
 assert.ok(mail?.url);
 const resetPath=new URL(mail.url);
 assert.equal(resetPath.origin,site);
 const resetRedirect=await call(resetPath.pathname+resetPath.search);
 assert.ok([302,303,307].includes(resetRedirect.status));
 const token=new URL(resetRedirect.headers.get('location'),site).searchParams.get('token');
 assert.ok(token);
 await expectCode(await auth('reset-password',{token,newPassword:replacement}),200);
 await expectCode(await auth('sign-in/email',{email:person.email,password:old}),401);
 person.cookie=cookies(await expectCode(await auth('sign-in/email',{email:person.email,password:replacement}),200));
 check('Recuperação de senha por link, rejeição da senha anterior e novo login');

 const qr=await (await expectCode(await call('/painel/qr',{cookie:person.cookie}),200)).text();
 const code=qr.match(/ECO-[A-F0-9]{32}/)?.[0];
 assert.ok(code);
 assert.match(await (await call('/painel/qr',{cookie:person.cookie})).text(),new RegExp(code));
 const second=(await (await call('/painel/qr',{cookie:other.cookie})).text()).match(/ECO-[A-F0-9]{32}/)?.[0];
 assert.ok(second);assert.notEqual(code,second);
 check('Identificadores QR exclusivos e persistentes');

 const machineToken=randomBytes(32).toString('base64url');
 await pgpool.query("INSERT INTO machines(name,kind,token_hash) VALUES ('Bancada de teste','real',$1)",[createHash('sha256').update(machineToken).digest('hex')]);
 const machine=(step,body,bearer=machineToken)=>call('/api/v1/machine/'+step,{body,bearer});
 await expectCode(await machine('identify',{code},'nenhum'),401);
 await expectCode(await machine('identify',{code},process.env.DEMO_API_TOKEN),401);
 const session=await (await expectCode(await machine('identify',{code}),200)).json();
 const args={sessionId:session.id,operationId:randomUUID(),material:'PET',weight:100};
 const credits=await Promise.all([machine('deposit',args),machine('deposit',args)]);
 const confirmed=await Promise.all(credits.map(async r=>(await expectCode(r,200)).json()));
 assert.equal(confirmed[0].id,confirmed[1].id);assert.equal(confirmed[0].points,10);
 await expectCode(await machine('deposit',{...args,weight:101}),409);
 await expectCode(await machine('deposit',{...args,operationId:randomUUID()}),409);
 assert.equal((await scalar('SELECT count(*) FROM deposits WHERE user_id=$1',[person.id])).count,'1');
 assert.equal((await scalar('SELECT balance FROM point_wallets WHERE user_id=$1',[person.id])).balance,'10');
 assert.match(await (await call('/painel/pontos',{cookie:person.cookie})).text().then(x=>x.replaceAll('<!-- -->','')), /\+10 pts/);
 assert.match(await (await call('/painel/historico',{cookie:person.cookie})).text(),/Bancada de teste/);
 assert.doesNotMatch(await (await call('/painel/historico',{cookie:other.cookie})).text(),/Bancada de teste/);
 check('Máquina autenticada, depósito idempotente, conversão, extrato e histórico isolado');

 const reward=(await scalar("INSERT INTO rewards(name,description,rules,cost,stock) VALUES ('Teste de concorrência','Teste isolado','Sem valor',7,2) RETURNING id")).id;
 await run(process.execPath,['--import','tsx','scripts/redeem-test.ts',person.id,reward],{env:process.env});
 assert.equal((await scalar('SELECT balance FROM point_wallets WHERE user_id=$1',[person.id])).balance,'3');
 assert.equal((await scalar('SELECT stock FROM rewards WHERE id=$1',[reward])).stock,1);
 assert.equal((await scalar("SELECT count(*) FROM point_entries WHERE user_id=$1 AND origin='redemption'",[person.id])).count,'1');
 check('Resgate concorrente, repetição idempotente, débito e estoque atômicos');

 const demo=(path,body,bearer=process.env.DEMO_API_TOKEN)=>call('/api/v1/demo/'+path,{body,bearer});
 await expectCode(await demo('user',undefined,machineToken),401);
 await expectCode(await demo('user'),200);
 const started=await (await expectCode(await demo('start',{requestId:randomUUID(),material:'METAL'}),200)).json();
 const result=await (await expectCode(await demo('complete',{id:started.id}),200)).json();
 assert.equal(result.realCredits,0);assert.equal(result.grams,24);
 assert.equal((await (await expectCode(await demo('result?id='+started.id),200)).json()).realCredits,0);
 assert.equal((await scalar('SELECT count(*) FROM deposits WHERE user_id=$1',[person.id])).count,'1');
 assert.equal((await scalar('SELECT balance FROM point_wallets WHERE user_id=$1',[person.id])).balance,'3');
 const demoDbUrl=new URL(process.env.DEMO_DATABASE_URL??'postgresql://invalid@invalid/invalid');
 assert.equal(demoDbUrl.hostname,'127.0.0.1');
 const restricted=new pg.Pool({connectionString:demoDbUrl.href});
 try{await assert.rejects(restricted.query('SELECT balance FROM point_wallets'),{code:'42501'});}
 finally{await restricted.end();}
 check('Integração demonstrativa isolada e saldo real inalterado');
 let limited=false;
 for(let i=0;i<9;i++){
  const response=await auth('sign-in/email',{email:person.email,password:'Senha inválida'});
  if(response.status===429){limited=true;break;}
  assert.equal(response.status,401);
 }
 assert.ok(limited);
 check('Limite de tentativas de login com persistência no banco');
}finally{await pgpool.end();}
