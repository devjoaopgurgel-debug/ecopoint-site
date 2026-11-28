import {observeDisplay,hasLine} from './test-display-browser.mjs';

import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {spawn,execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {mkdir,readFile,readdir} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {setTimeout as sleep} from 'node:timers/promises';

const output=resolve(import.meta.dirname,'../..');
const test=output;
const site=join(test,'ECOPOINT_SITE'), model=join(test,'ECOPOINT_3D_PRIVADO');
const req=createRequire(join(site,'package.json'));
const pg=req('pg'), {chromium}=req(process.env.ECOPOINT_PLAYWRIGHT||join(site,'.local','qa','node_modules','playwright-core'));
const port=55496, a='http://127.0.0.1:3093', b='http://127.0.0.1:3094';
const bin=join(site,'node_modules','@embedded-postgres','windows-x64','native','bin');
const tag=randomUUID().slice(0,8), secret=()=>randomBytes(32).toString('base64url');
const cluster=join(site,'.local','browser-online-'+tag);
const dir=process.env.ECOPOINT_CAPTURE_DIR||join(site,'.local','auditoria-navegador',tag);
const username='online_test_owner', mail='online-'+tag+'@example.test', pass=secret();
const runtime=secret(), identity=secret(), basic=secret();
const users=[], children=[];
let running=false, browser, step='preparação';
const exec=(tool,args)=>execFileSync(join(bin,tool+'.exe'),args,{stdio:'ignore',windowsHide:true});
function db(name){
 const c=new pg.Client({host:'127.0.0.1',port,user:username,database:name,ssl:false,connectionTimeoutMillis:3000});
 users.push(c);
 return c;
}
function start(cwd,appPort,env){
 const p=spawn(process.execPath,[join(cwd,'node_modules','next','dist','bin','next'),'dev','--hostname','127.0.0.1','--port',String(appPort)],{cwd,env,stdio:'ignore',windowsHide:true});
 children.push(p);
}
async function ready(url,status){
 for(let tries=0;tries<100;tries++){
  try{if((await fetch(url,{signal:AbortSignal.timeout(1500)})).status===status)return;}catch{}
  if(children.some(p=>p.exitCode!==null))break;
  await sleep(300);
 }
 throw new Error('Serviço isolado indisponível');
}
const click=(page,name)=>page.getByRole('button',{name,exact:true}).click();
try{
 await mkdir(dir,{recursive:true});
 exec('initdb',['-D',cluster,'-U',username,'-A','trust','--encoding=UTF8','--locale=C']);
 exec('pg_ctl',['start','-D',cluster,'-l',join(cluster,'postgres.log'),'-o','-h 127.0.0.1 -p '+port,'-w','-t','20']);
 running=true;
 const maintenance=db('postgres');
 await maintenance.connect();
 await maintenance.query('CREATE DATABASE neondb');
 await maintenance.query('CREATE DATABASE ecopoint_online_demo');
 const main=db('neondb'), demo=db('ecopoint_online_demo');
 await Promise.all([main.connect(),demo.connect()]);
 for(const file of (await readdir(join(site,'migrations'))).filter(file=>file.endsWith('.sql')).sort()){
  await main.query(await readFile(join(site,'migrations',file),'utf8'));
 }
 await demo.query(await readFile(join(site,'infra/online-demo/storage.sql'),'utf8'));
 await demo.query(await readFile(join(site,'infra/online-demo/002_wallet.sql'),'utf8'));
 await demo.query(await readFile(join(site,'infra/online-demo/003_retire_cards.sql'),'utf8'));
 await main.query(await readFile(join(site,'infra/online-demo/identity.sql'),'utf8'));
 await main.query(await readFile(join(site,'infra/online-demo/003_display_identity.sql'),'utf8'));
 await maintenance.query('ALTER ROLE ecopoint_demo_runtime LOGIN PASSWORD '+maintenance.escapeLiteral(runtime));
 await maintenance.query('ALTER ROLE ecopoint_demo_identity LOGIN PASSWORD '+maintenance.escapeLiteral(identity));
 const env={...process.env, NODE_ENV:'development',NEXT_TELEMETRY_DISABLED:'1',
  ECOPOINT_LOCAL_DEMO:'false',ECOPOINT_ONLINE_DEMO:'true',ECOPOINT_SITE_URL:a,DEMO_API_TOKEN:secret(),
  ECOPOINT_3D_MEMBERS:JSON.stringify({ecopoint:basic}),REQUIRE_EMAIL_VERIFICATION:'false',
  BETTER_AUTH_URL:a,BETTER_AUTH_SECRET:secret(),RESEND_API_KEY:'',MAIL_FROM:'',ECOPOINT_TEST_MAILBOX:'',
  ECOPOINT_MAIL_PROVIDER:'resend',VERCEL:'',VERCEL_ENV:'',DEMO_DATABASE_URL:'',DATABASE_URL_DIRECT:'',
  DATABASE_URL:'postgresql://'+username+'@127.0.0.1:'+port+'/neondb',
  ONLINE_DEMO_DATABASE_URL:'postgresql://ecopoint_demo_runtime:'+runtime+'@127.0.0.1:'+port+'/ecopoint_online_demo',
  ONLINE_DEMO_IDENTITY_DATABASE_URL:'postgresql://ecopoint_demo_identity:'+identity+'@127.0.0.1:'+port+'/neondb'
 };
 step='inicialização dos serviços';
 start(site,3093,env);
 start(model,3094,env);
 await Promise.all([ready(a,200),ready(b,401)]);
 browser=await chromium.launch({executablePath:process.env.ECOPOINT_CHROME||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,
  args:['--enable-webgl','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-background-networking']});
 const web=await browser.newContext({viewport:{width:1440,height:1000},locale:'pt-BR',serviceWorkers:'block'});
 const machine=await browser.newContext({viewport:{width:1440,height:1000},locale:'pt-BR',serviceWorkers:'block',
  httpCredentials:{username:'ecopoint',password:basic,origin:b}});
 const ignored=new Set(), errors=[];
 for(const context of [web,machine]){
  await context.route('**/*',route=>{
   if([a,b].includes(new URL(route.request().url()).origin))return route.continue();
   ignored.add(new URL(route.request().url()).origin);
   return route.abort();
  });
 }
 const page=await web.newPage(), viewer=await machine.newPage();
 await observeDisplay(viewer);
 for(const target of [page,viewer])target.on('pageerror',()=>errors.push('JavaScript'));
 step='cadastro e código QR no site';
 await page.goto(a);
 await page.getByRole('button',{name:'Criar conta',exact:true}).first().click();
 await page.getByLabel('Nome completo').fill('Pessoa Fictícia de Integração');
 await page.getByLabel('E-mail',{exact:true}).fill(mail);
 await page.locator('[name=password]').fill(pass);
 await page.locator('[name=confirmPassword]').fill(pass);
 await page.locator('[name=accept]').check();
 await page.locator('form').getByRole('button',{name:'Criar conta',exact:true}).click();
 await page.waitForURL('**/painel');
 await main.query('UPDATE public."user" SET "emailVerified"=true WHERE email=$1',[mail]);
 const state=(await main.query('SELECT id FROM public."user" WHERE email=$1',[mail])).rows[0];
 const snapshot=async()=>(await main.query("SELECT (SELECT balance::int FROM public.point_wallets WHERE user_id=$1) AS balance,(SELECT count(*)::int FROM public.point_entries WHERE user_id=$1) AS entries,(SELECT count(*)::int FROM public.deposits WHERE user_id=$1) AS deposits",[state.id])).rows[0];
 const before=await snapshot();
 // Additional fields are invalid by contract. The session determines the owner and the catalog supplies the cost.
 for(const extra of [{cost:0},{subject:'other-controlled-fixture'}]){
  const response=await web.request.post(a+'/api/conquistas',{headers:{Origin:a},data:{op:'demo-reward',code:'guardiao',confirm:true,...extra}});
  assert.equal(response.status(),400);
 }

 assert.deepEqual(before,{balance:null,entries:0,deposits:0});
 step='leitura do código QR pessoal';
 await page.goto(a+'/painel/qr');
 const code=await page.locator('.qr-meta .code').innerText();
 const qrImage=await page.locator('img.qr').getAttribute('src');
 assert.match(code,/^ECO-[A-F0-9]{32}$/);
 await page.getByRole('link',{name:'Ver minhas simulações da máquina 3D'}).click();
 await page.locator('#simulacoes .empty').waitFor();
 await viewer.addInitScript(({src})=>{
  navigator.mediaDevices.getUserMedia=async()=>{
   const img=new Image();img.src=src;await img.decode();
   const canvas=document.createElement('canvas');canvas.width=640;canvas.height=480;
   const context=canvas.getContext('2d');
   const paint=()=>{context.fillStyle='#fff';context.fillRect(0,0,640,480);context.imageSmoothingEnabled=false;context.drawImage(img,140,60,360,360);};
   paint();const timer=setInterval(paint,80);
   const stream=canvas.captureStream(15);
   const track=stream.getVideoTracks()[0], stop=track.stop.bind(track);
   track.stop=()=>{clearInterval(timer);stop();};
   return stream;
  };
 },{src:qrImage});
 step='login 3D e identificação manual e óptica';
 await viewer.bringToFront(); await viewer.goto(b);
 await viewer.locator('canvas').first().waitFor(); await viewer.locator('.loading').waitFor({state:'hidden'});
 await click(viewer,'Demonstrar');
 await viewer.getByText('Integrado online · aguardando identificação',{exact:true}).waitFor();
 assert.equal(await viewer.getByRole('button',{name:'Demonstrar',exact:true}).isEnabled(),false);
 await click(viewer,'Identificar conta ECOPOINT');
 await viewer.locator('input[placeholder="ECO-…"]').fill(code);
 await click(viewer,'OK');
 await viewer.getByText('Usuário identificado: Pessoa',{exact:true}).waitFor();
 await hasLine(viewer,'Olá, Pessoa!');await hasLine(viewer,'Seus pontos: 0');
 await click(viewer,'Remover identificação');
 await click(viewer,'Ler QR Code');
 await viewer.getByText('Usuário identificado: Pessoa',{exact:true}).waitFor();
 await viewer.screenshot({path:join(dir,'17-identificacao-integracao-isolada.png')});
 console.log('Chrome · login privado, QR manual e leitura de QR por vídeo de teste aprovados.');
 

 let dashboard;
 for(const [material,expected] of [['Plástico',3],['Metal',4],['Papel',1]]){
  step='ciclo '+material;
  if(material==='Papel'){
   dashboard=await web.newPage();await dashboard.goto(a+'/painel');
   await dashboard.locator('#carteira-virtual').getByText('7 pts',{exact:true}).waitFor();
   await viewer.bringToFront();
  }
  await click(viewer,'Demonstrar');
  await viewer.getByLabel('Material da demonstração').selectOption(material);
  if(material==='Metal'){
   await viewer.route('**/api/demo/fair-complete',async route=>{
    const completed=await route.fetch();
    assert.equal(completed.status(),200);
    await route.abort('connectionreset');
   },{times:1});
  }
  await click(viewer,'Demonstrar');
  if(material==='Metal'){
   await viewer.getByRole('button',{name:'Conferir ciclo anterior'}).waitFor({timeout:90000});
   await viewer.reload();
  }
  if(material==='Plástico'){
   for(const [label,name] of [['Estabilização da leitura','pesagem'],['Compactação','prensa'],['Direcionamento','calha']]){
    await viewer.locator('.cycle-hud strong').filter({hasText:label}).waitFor({timeout:70000});
    await viewer.screenshot({path:join(dir,name+'-isolado.png')});
   }
  }
  await viewer.getByText('Reciclagem virtual registrada · +'+expected+(expected===1?' ponto ECOPOINT':' pontos ECOPOINT'),{exact:false}).waitFor({timeout:70000});
  await viewer.getByText('Operação registrada',{exact:true}).waitFor();
  await hasLine(viewer,'Saldo atualizado: '+({'Plástico':3,Metal:7,Papel:8}[material])+' pts');await hasLine(viewer,'Obrigado por reciclar, Pessoa!');
  if(material==='Plástico'){
   await page.bringToFront();
   await page.locator('#simulacoes tbody tr').getByText('PET',{exact:true}).waitFor({timeout:36000});
   await viewer.bringToFront();
   const link=viewer.getByRole('link',{name:'Ver registro no site'});
   assert.equal(await link.getAttribute('href'),'/api/demo/history');
  }
  if(material==='Metal'){
   await click(viewer,'Recursos');await viewer.getByPlaceholder('ECO-…').fill(code);await click(viewer,'OK');
   await viewer.getByText('Usuário identificado: Pessoa',{exact:true}).waitFor();
  }
  console.log('Chrome · '+material+' registrado com '+expected+' pontos ECOPOINT.');
 }
 await viewer.screenshot({path:join(dir,'18-pontuacao-integracao-isolada.png')});
 step='carteira e resgate digitais';
 const wallet=page.locator('#carteira-virtual');
 await dashboard.bringToFront();await dashboard.locator('#carteira-virtual').getByText('8 pts',{exact:true}).waitFor({timeout:45000});await dashboard.close();
 await page.goto(a+'/painel');await wallet.getByText('8 pts',{exact:true}).waitFor();
 await page.goto(a+'/painel/perfil');await wallet.getByText('Primeira garrafa PET',{exact:true}).waitFor();
 await page.goto(a+'/painel/recompensas');await page.getByRole('heading',{name:'Coleção de selos'}).waitFor();
 assert.equal(await page.getByText('Cartão digital Guardião ECOPOINT').count(),0);
 console.log('Recompensas originais e saldo acumulado verificados.');
 step='comparação da carteira e extrato';
 assert.deepEqual(await snapshot(),before);
 step='conferência dos três registros separados';
 const {rows}=await demo.query("SELECT material,weight,simulated_points,state FROM online_demo.cycles ORDER BY started_at");
 assert.deepEqual(rows,[
  {material:'PET',weight:38,simulated_points:3,state:'completed'},
  {material:'METAL',weight:24,simulated_points:4,state:'completed'},
  {material:'PAPEL',weight:15,simulated_points:1,state:'completed'}
 ]);
 step='histórico da conta no site';
 const history=await page.goto(a+'/painel/historico'); assert.equal(history.status(),200);
 const simulated=page.locator('section.panel').filter({has:page.getByRole('heading',{name:'Simulações ECOPOINT'})});
 await simulated.getByText('PET',{exact:true}).first().waitFor();
 assert.equal(await simulated.locator('tbody tr').count(),3);
 await page.getByText('Nenhum depósito encontrado para estes filtros.').waitFor();
 await page.screenshot({path:join(dir,'19-historico-isolado.png')});
 await main.query('UPDATE public."user" SET role=$1 WHERE id=$2',['admin',state.id]);
 step='administração';await page.goto(a+'/painel/admin?tab=depositos');
 const panel=page.locator('section.panel').filter({has:page.getByRole('heading',{name:'Atividades da máquina virtual'})});
 assert.equal(await panel.locator('tbody tr').count(),3);
 await page.screenshot({path:join(dir,'20-admin-isolado.png')});
 await viewer.bringToFront();
 if(await viewer.getByText('Integrado online · aguardando identificação',{exact:true}).isVisible()){await click(viewer,'Recursos');await viewer.getByPlaceholder('ECO-…').fill(code);await click(viewer,'OK');await viewer.getByText('Usuário identificado: Pessoa',{exact:true}).waitFor();}
 await click(viewer,'Demonstrar');await viewer.getByLabel('Amostra virtual').selectOption('mismatch');
 await click(viewer,'Demonstrar');await viewer.getByText(/Objeto devolvido, sem pontuação/).first().waitFor({timeout:60000});
 await click(viewer,'Demonstrar');await viewer.getByLabel('Amostra virtual').selectOption('standard');
 await click(viewer,'Demonstrar');await click(viewer,'Cancelar ciclo');
 await viewer.getByText(/Cancelamento confirmado pelo servidor/).waitFor();
 assert.equal((await demo.query("SELECT count(*)::int n FROM online_demo.cycles WHERE state='cancelled'")).rows[0].n,1);
 await viewer.route('**/api/demo/status',route=>route.abort());
 await viewer.reload();await viewer.getByText('Integração indisponível',{exact:true}).waitFor();
 await click(viewer,'Demonstrar');assert.equal(await viewer.getByRole('button',{name:'Demonstrar',exact:true}).isEnabled(),false);
 await viewer.getByLabel('Modo da demonstração').selectOption('teaching');
 assert.equal(await viewer.getByRole('button',{name:'Demonstrar',exact:true}).isEnabled(),true);
 assert.deepEqual(await snapshot(),before);
 console.log('Interface · rejeição, cancelamento, indisponibilidade e escolha explícita do modo didático aprovados.');
 step='console isolado'; assert.equal(errors.length,0);
 step='origens de rede isoladas'; assert.equal(ignored.size,0);
 console.log('Chrome · três registros demonstrativos, carteira e histórico intactos, sem erros JS nem pedidos externos.');
}catch(error){
 const first=String(error.message).split('\n')[0];
 console.error('Ensaio interrompido em '+step+' ('+(error.code??error.name)+'). '+(error.name==='TimeoutError'?first:''));
 process.exitCode=1;
}finally{
 await browser?.close();
 for(const p of children)if(p.exitCode===null)p.kill();
 for(const c of users)await c.end().catch(()=>{});
 if(running)exec('pg_ctl',['stop','-D',cluster,'-m','fast','-w','-t','15']);
}
