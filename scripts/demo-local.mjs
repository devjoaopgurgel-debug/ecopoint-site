import assert from 'node:assert/strict';
import {spawn,execFileSync} from 'node:child_process';
import {randomBytes,randomUUID,createHash} from 'node:crypto';
import {mkdir,readFile,writeFile,open,unlink,access,copyFile} from 'node:fs/promises';
import {createServer} from 'node:net';
import {dirname,join,resolve,normalize} from 'node:path';
import {fileURLToPath} from 'node:url';
import {setTimeout as wait} from 'node:timers/promises';
import {createRequire} from 'node:module';

const site=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const model=resolve(site,'..','ECOPOINT_3D_PRIVADO');
const state=join(site,'.local','2am-demo');
const cluster=join(state,'postgres');
const pgBin=join(site,'node_modules','@embedded-postgres','windows-x64','native','bin');
const ctl=join(pgBin,'pg_ctl.exe');
const sitePort=3080, modelPort=3081, dbPort=55491;
const siteUrl='http://127.0.0.1:'+sitePort, modelUrl='http://127.0.0.1:'+modelPort;
const dbName='ecopoint_2am_demo', owner='ecopoint_local_owner', demoRole='ecopoint_local_sim';
const args=new Set(process.argv.slice(2));
const verify=args.has('--verificar');
const children=[];
let databaseStarted=false, lock, pool, stopping=false;
let finish;
const stopRequested=new Promise(resolve=>{finish=resolve;});
const status=(msg)=>console.log(msg);
const secret=()=>randomBytes(32).toString('base64url');
const authHeader=(name,password)=>'Basic '+Buffer.from(name+':'+password).toString('base64');

function run(command,argv,{cwd=site,env=process.env,stdio='inherit'}={}){
 return new Promise((resolve,reject)=>{
  const processChild=spawn(command,argv,{cwd,env,stdio,windowsHide:true});
  processChild.once('error',reject);
  processChild.once('exit',(code,signal)=>code===0?resolve():reject(new Error('Comando falhou ('+(code??signal)+'): '+command)));
 });
}
function commandSucceeds(command,argv){
 try{execFileSync(command,argv,{stdio:'ignore',windowsHide:true});return true;}catch{return false;}
}
async function exists(path){try{await access(path);return true;}catch{return false;}}
async function freePort(port){
 const server=createServer();
 await new Promise((resolve,reject)=>{
  server.once('error',()=>reject(new Error('Porta '+port+' ocupada. Encerre a outra instância e tente novamente.')));
  server.listen(port,'127.0.0.1',()=>server.close(resolve));
 });
}
async function getLock(){
 const path=join(state,'iniciador.pid');
 try{lock=await open(path,'wx');}
 catch(error){
  if(error.code!=='EEXIST')throw error;
  const pid=Number(await readFile(path,'utf8'));
  if(!Number.isSafeInteger(pid)||pid<=0)throw new Error('A outra instância ainda está iniciando.');
  try{process.kill(pid,0);throw new Error('O iniciador já está aberto.');}
  catch(error){if(error.code!=='ESRCH')throw error;}
  await unlink(path);
  lock=await open(path,'wx');
 }
 await lock.writeFile(String(process.pid));
}
async function dependencies(){
 await access(join(model,'package-lock.json')).catch(()=>{throw new Error('Mantenha ECOPOINT_3D_PRIVADO ao lado de ECOPOINT_SITE após extrair o ZIP completo.');});
 async function install(cwd){
  // Calling npm.cmd directly can select its neighbouring global Node 26.
  const npmCandidates=[];
  if(process.env.npm_execpath)npmCandidates.push(join(dirname(process.env.npm_execpath),'npm-cli.js'));
  try{
   const commands=execFileSync('where.exe',['npm.cmd'],{encoding:'utf8',windowsHide:true}).trim().split(/\r?\n/);
   npmCandidates.push(...commands.map(command=>join(dirname(command),'node_modules','npm','bin','npm-cli.js')));
  }catch{}
  for(const candidate of npmCandidates){
   if(await exists(candidate)){
    await run(process.execPath,[candidate,'ci','--include=optional','--no-audit','--no-fund'],{cwd});
    return;
   }
  }
  throw new Error('O npm não foi localizado. Instale ou repare o Node.js 24 LTS com o npm.');
 }
 if(!(await exists(join(site,'node_modules','next','dist','bin','next')))||!(await exists(ctl))||!(await exists(join(site,'node_modules','pdf-lib','package.json')))||!(await exists(join(site,'node_modules','@pdf-lib','fontkit','package.json')))){
  status('Instalando as dependências do site e do PostgreSQL...');
  await install(site);
 }
 if(!(await exists(join(model,'node_modules','next','dist','bin','next')))){
  status('Instalando as dependências do visualizador 3D...');
  await install(model);
 }
 await access(join(model,'simulator','dist','index.html')).catch(()=>{throw new Error('O build do simulador não está no ZIP extraído.');});
 await access(join(pgBin,'initdb.exe')).catch(()=>{throw new Error('O PostgreSQL embarcado não está disponível. Este iniciador exige Windows x64 e dependências opcionais.');});
}
async function settings(){
 const file=join(state,'config.json');
 if(await exists(file)){
  const config=JSON.parse(await readFile(file,'utf8'));
  return {...config,members:{ecopoint:config.members?.ecopoint??config.members?.equipe1??secret()}};
 }
 const config={
  dbPassword:secret(),demoDbPassword:secret(),authSecret:secret(),demoToken:secret(),machineToken:secret(),machineId:randomUUID(),
  accounts:[{name:'Visitante ECOPOINT',email:'usuario@ecopoint.test',password:secret()},{name:'Admin ECOPOINT',email:'admin@ecopoint.test',password:secret()}],
  members:{ecopoint:secret()},
  operations:[randomUUID(),randomUUID(),randomUUID()]
 };
 await writeFile(file,JSON.stringify(config,null,2),{flag:'wx'});
 return config;
}
function launchApp(cwd,port,env,label){
 const child=spawn(process.execPath,[join(cwd,'node_modules','next','dist','bin','next'),'dev','--hostname','127.0.0.1','--port',String(port)],{cwd,env,stdio:'inherit',windowsHide:true});
 children.push(child);
 child.once('error',error=>{if(!stopping){console.error(error.message);process.exitCode=1;finish();}});
 child.once('exit',()=>{if(!stopping){console.error(label+' encerrou inesperadamente.');process.exitCode=1;finish();}});
}
async function http(url,options){
 return fetch(url,{redirect:'manual',signal:AbortSignal.timeout(10000),...options});
}
async function ready(url,expected){
 const deadline=Date.now()+120000;
 while(Date.now()<deadline&&!stopping&&children.every(child=>child.exitCode===null&&!child.signalCode)){
  try{if((await http(url)).status===expected)return;}catch{}
  await wait(450);
 }
 throw new Error('Serviço não respondeu como esperado em '+url);
}
async function json(url,body,headers={}){
 const res=await http(url,{method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(body)});
 if(!res.ok)throw new Error('HTTP '+res.status+' em '+new URL(url).pathname);
 return res.json();
}
async function seed(config){
 for(const account of config.accounts){
  const prior=(await pool.query('SELECT id FROM "user" WHERE email=$1',[account.email])).rows[0];
  if(!prior)await json(siteUrl+'/api/auth/sign-up/email',{...account,confirmPassword:account.password,accept:true},{Origin:siteUrl});
 }
 const [user,admin]=config.accounts;
 await pool.query('UPDATE "user" SET role=$1 WHERE email=$2 AND role<>$1',['admin',admin.email]);
 const userId=(await pool.query('SELECT id FROM "user" WHERE email=$1',[user.email])).rows[0].id;
 const qr=(await pool.query("INSERT INTO qr_identifier(user_id,code) VALUES($1,$2) ON CONFLICT(user_id) DO UPDATE SET user_id=excluded.user_id RETURNING code",[userId,'ECO-'+randomBytes(16).toString('hex').toUpperCase()])).rows[0].code;
 await pool.query("INSERT INTO machines(id,name,kind,token_hash) VALUES($1,'Bancada fictícia 2AM','real',$2) ON CONFLICT(id) DO NOTHING",[config.machineId,createHash('sha256').update(config.machineToken).digest('hex')]);
 for(const [index,[material,weight]] of [['PET',360],['METAL',170],['PAPEL',280]].entries()){
  const operationId=config.operations[index];
  if((await pool.query('SELECT 1 FROM deposits WHERE machine_id=$1 AND operation_id=$2',[config.machineId,operationId])).rowCount)continue;
  const headers={Authorization:'Bearer '+config.machineToken};
  const session=await json(siteUrl+'/api/v1/machine/identify',{code:qr},headers);
  const deposit=await json(siteUrl+'/api/v1/machine/deposit',{sessionId:session.id,operationId,material,weight},headers);
  await pool.query("UPDATE deposits SET origin='demo' WHERE id=$1",[deposit.id]);
 }
 await pool.query("UPDATE deposits SET origin='demo' WHERE machine_id=$1 AND operation_id=ANY($2::uuid[])",[config.machineId,config.operations]);
}
async function check(config,env,pg){
 const login=async account=>{
  const res=await http(siteUrl+'/api/auth/sign-in/email',{method:'POST',headers:{Origin:siteUrl,'Content-Type':'application/json'},body:JSON.stringify({email:account.email,password:account.password})});
  assert.equal(res.status,200);
  return res.headers.getSetCookie().map(c=>c.split(';')[0]).join('; ');
 };
 const user=await login(config.accounts[0]);
 const admin=await login(config.accounts[1]);
 for(const path of ['/painel','/painel/qr','/painel/pontos','/painel/historico','/painel/recompensas']){
  assert.equal((await http(siteUrl+path,{headers:{Cookie:user}})).status,200);
 }
 assert.equal((await http(siteUrl+'/painel/admin',{headers:{Cookie:user}})).status,404);
 assert.equal((await http(siteUrl+'/painel/admin',{headers:{Cookie:admin}})).status,200);
 assert.equal((await http(modelUrl)).status,401);
 assert.equal((await http(modelUrl+'/assets/ecopoint-favicon.png')).status,401);
 for(const [name,password] of Object.entries(config.members)){
  assert.equal((await http(modelUrl,{headers:{Authorization:authHeader(name,password)}})).status,200);
 }
 const restricted=new pg.Pool({connectionString:env.DEMO_DATABASE_URL});
 try{await assert.rejects(restricted.query('SELECT balance FROM point_wallets'),{code:'42501'});}
 finally{await restricted.end();}
 const totals=async()=> (await pool.query('SELECT (SELECT count(*) FROM deposits) AS deposits, (SELECT count(*) FROM point_entries) AS entries, (SELECT sum(balance) FROM point_wallets) AS balance')).rows[0];
 const before=await totals();
 const headers={Authorization:authHeader('ecopoint',config.members.ecopoint)};
 assert.equal((await http(modelUrl+'/api/demo/user',{headers})).status,200);
 const started=await json(modelUrl+'/api/demo/start',{requestId:randomUUID(),material:'METAL'},headers);
 const result=await json(modelUrl+'/api/demo/complete',{id:started.id},headers);
 assert.equal(result.realCredits,0);
 assert.deepEqual(await totals(),before);
 status('Contas, páginas, restrições e integração do 3D verificadas.');
 await run(process.execPath,[join(site,'scripts','test.mjs')],{env});
 await run(process.execPath,[join(site,'scripts','final-test.mjs')],{env:{...env,ECOPOINT_TEST_FAKE_MACHINE_TOKEN:config.machineToken}});
 await run(process.execPath,[join(site,'scripts','verify-email-test.mjs')],{env});
}
async function cleanup(){
 stopping=true;
 for(const child of children)if(child.exitCode===null)child.kill();
 if(pool)await pool.end();
 if(databaseStarted&&!commandSucceeds(ctl,['stop','-D',cluster,'-m','fast','-w','-t','15'])){
  console.error('PostgreSQL: não foi possível confirmar o encerramento desta instância.');
 }
 if(lock){await lock.close();await unlink(join(state,'iniciador.pid')).catch(()=>{});}
}
process.on('SIGINT',()=>{stopping=true;finish();});
process.on('SIGTERM',()=>{stopping=true;finish();});

try{
 if(process.platform!=='win32'||process.arch!=='x64')throw new Error('O PostgreSQL embarcado deste pacote exige Windows x64.');
 if(process.versions.node.split('.')[0]!=='24')throw new Error('Use o iniciador .bat para rodar com Node.js 24.');
 status('ECOPOINT local · Node.js '+process.version);
 await mkdir(state,{recursive:true});
 await getLock();
 await Promise.all([freePort(sitePort),freePort(modelPort)]);
 await dependencies();
 if(args.has('--preparar')){
  const runtime=join(site,'..','.runtime');
  const portable=join(runtime,'node.exe');
  await mkdir(runtime,{recursive:true});
  if(resolve(process.execPath).toLowerCase()!==resolve(portable).toLowerCase())await copyFile(process.execPath,portable);
 }
 const config=await settings();
 if(!/^[A-Za-z0-9_-]{43}$/.test(config.demoDbPassword))throw new Error('Configuração local inválida.');
 // Never source database URLs or credentials from .env files or the parent process.
 const env={
  ...process.env,NODE_ENV:'development',NEXT_TELEMETRY_DISABLED:'1',ECOPOINT_LOCAL_DEMO:'true',
  DATABASE_URL:`postgresql://${owner}:${config.dbPassword}@127.0.0.1:${dbPort}/${dbName}`,
  ECOPOINT_ONLINE_DEMO:'false',ONLINE_DEMO_DATABASE_URL:'',ONLINE_DEMO_IDENTITY_DATABASE_URL:'', DATABASE_URL_DIRECT:'',DEMO_DATABASE_URL:`postgresql://${demoRole}:${config.demoDbPassword}@127.0.0.1:${dbPort}/${dbName}`,
  BETTER_AUTH_URL:siteUrl,BETTER_AUTH_SECRET:config.authSecret,REQUIRE_EMAIL_VERIFICATION:'false',
  RESEND_API_KEY:'',MAIL_FROM:'',VERCEL:'',PGPASSWORD:'',PGOPTIONS:'',
  ECOPOINT_TEST_MAILBOX:join(state,'emails.jsonl'),ECOPOINT_TEST_URL:siteUrl,
  ECOPOINT_CERT_SIGNATURES_APPROVED:'true',VERCEL_ENV:'',
  ECOPOINT_SITE_URL:siteUrl,DEMO_API_TOKEN:config.demoToken,ECOPOINT_3D_MEMBERS:JSON.stringify(config.members),
 };
 // Validate the resolved URLs before an executable receives any database configuration.
 for(const key of ['DATABASE_URL','DEMO_DATABASE_URL']){
  const parsed=new URL(env[key]);
  assert.equal(parsed.hostname,'127.0.0.1');
  assert.equal(parsed.port,String(dbPort));
  assert.equal(parsed.pathname,'/'+dbName);
 }
 if(!(await exists(join(cluster,'PG_VERSION')))){
  await freePort(dbPort);
  const passwordFile=join(state,'initdb-password.tmp');
  await writeFile(passwordFile,config.dbPassword+'\n');
  try{await run(join(pgBin,'initdb.exe'),['-D',cluster,'-U',owner,'--auth=scram-sha-256','--encoding=UTF8','--locale=C','--pwfile='+passwordFile]);}
  finally{await unlink(passwordFile).catch(()=>{});}
 }
 if(commandSucceeds(ctl,['status','-D',cluster])){
  // Recover only a PostgreSQL process belonging to our own data directory.
  const pidFile=(await readFile(join(cluster,'postmaster.pid'),'utf8')).split(/\r?\n/);
  assert.equal(Number(pidFile[3]),dbPort,'Porta do banco local inesperada.');
  assert.equal(normalize(pidFile[1]).toLowerCase(),normalize(cluster).toLowerCase(),'Diretório do banco inesperado.');
 }else{
  await freePort(dbPort);
  await run(ctl,['start','-D',cluster,'-l',join(state,'postgres.log'),'-o','-h 127.0.0.1 -p '+dbPort,'-w','-t','25']);
 }
 databaseStarted=true;
 const pg=createRequire(import.meta.url)('pg');
 const maintenance=new pg.Pool({connectionString:env.DATABASE_URL.replace('/'+dbName,'/postgres'),connectionTimeoutMillis:5000});
 try{
  const location=(await maintenance.query('SHOW data_directory')).rows[0].data_directory;
  assert.equal(normalize(location).toLowerCase(),normalize(cluster).toLowerCase(),'O banco em execução não é o da demonstração.');
  if(!(await maintenance.query('SELECT 1 FROM pg_database WHERE datname=$1',[dbName])).rowCount)await maintenance.query('CREATE DATABASE '+dbName);
  if(!(await maintenance.query('SELECT 1 FROM pg_roles WHERE rolname=$1',[demoRole])).rowCount)await maintenance.query("CREATE ROLE "+demoRole+" LOGIN PASSWORD '"+config.demoDbPassword+"'");
 }finally{await maintenance.end();}
 status('Aplicando migrações ao banco de demonstração...');
 await run(process.execPath,[join(site,'scripts','migrate.mjs')],{env});
 pool=new pg.Pool({connectionString:env.DATABASE_URL});
 await pool.query('CREATE TABLE IF NOT EXISTS ecopoint_fair_installation (id boolean PRIMARY KEY DEFAULT true CHECK(id))');
 await pool.query('INSERT INTO ecopoint_fair_installation VALUES(true) ON CONFLICT DO NOTHING');
 await pool.query('GRANT USAGE ON SCHEMA demo TO '+demoRole);
 await pool.query('GRANT SELECT, INSERT, UPDATE ON demo.operations TO '+demoRole);
 status('Iniciando o site e o visualizador 3D privado...');
 launchApp(site,sitePort,env,'Site');
 launchApp(model,modelPort,env,'Visualizador');
 await Promise.all([ready(siteUrl,200),ready(modelUrl,401)]);
 await seed(config);
 const accessPath=join(state,'ACESSOS.txt');
 await writeFile(accessPath,[
  'ECOPOINT 2AM - DEMONSTRAÇÃO LOCAL','Site: '+siteUrl,'3D privado: '+modelUrl,'',
  ...config.accounts.flatMap(a=>[a.name,a.email,'Senha: '+a.password,'']),
  'Contas do visualizador (login e senha):',
  ...Object.entries(config.members).map(([name,password])=>name+' / '+password),'',
  'Mensagens de recuperação ficam em emails.jsonl nesta mesma pasta.'
 ].join('\r\n'),'utf8');
 if(verify)await check(config,env,pg);
 else if(args.has('--preparar'))status('Preparação concluída. Transporte a pasta completa com .runtime e os dois projetos.');
 else {
  status('\nSite: '+siteUrl+' | Visualizador privado: '+modelUrl);
  status('Contas de demonstração: '+accessPath);
  status('Mantenha esta janela aberta. Pressione Ctrl+C para encerrar.');
  if(!args.has('--sem-navegador')){
   spawn('explorer.exe',[siteUrl],{windowsHide:true,stdio:'ignore'}).on('error',()=>{});
   spawn('notepad.exe',[accessPath],{stdio:'ignore'}).on('error',()=>{});
  }
  await stopRequested;
 }
}catch(error){console.error('ECOPOINT: '+error.message);process.exitCode=1;}
finally{await cleanup();}
