const assert=require('node:assert/strict');
const {randomBytes,randomUUID}=require('node:crypto');
const fs=require('node:fs/promises');
const {resolve,join}=require('node:path');
const {chromium}=require('../.local/qa/node_modules/playwright-core');
const site='http://127.0.0.1:3080',model='http://127.0.0.1:3081';
const captures=resolve(process.env.ECOPOINT_CAPTURE_DIR||'docs/capturas-engenharia');
const button=(page,name)=>page.getByRole('button',{name,exact:true});
const click=(page,name)=>button(page,name).click();
const stage=(page,caption)=>page.locator('.cycle-hud strong').filter({hasText:caption}).waitFor({timeout:75000});
const report=(message)=>console.log('✓ '+message);
const errors=new Set(),external=new Set();
let browser,section='Preparação';
async function isolate(context){
 await context.route('**/*',route=>{
  const url=new URL(route.request().url());
  if(url.origin===site||url.origin===model)return route.continue();
  external.add(url.origin);return route.abort();
 });
}
function listen(page){
 page.on('pageerror',error=>errors.add(error.name));
 page.on('console',message=>{
  if(message.type()==='error'&&!/Failed to load resource/.test(message.text()))errors.add(message.text().slice(0,160));
 });
}
async function shot(page,name){await page.screenshot({path:join(captures,name+'.png')});}
async function resources(page){
 const opener=button(page,'Recursos');
 if(await opener.getAttribute('aria-expanded')!=='true')await opener.click();
 return page.getByRole('complementary',{name:'Recursos do visualizador'});
}
async function details(panel,summary){
 const element=panel.getByText(summary,{exact:true});
 if(await element.locator('..').getAttribute('open')===null)await element.click();
}
async function selectPart(page,name){
 const panel=await resources(page);
 await details(panel,'Componentes');
 await click(panel,name);
}
async function prepare(page,material,scenario='standard',teaching=false){
 await click(page,'Demonstrar');
 await page.getByLabel('Material da demonstração').selectOption(material);
 await page.getByLabel('Amostra virtual').selectOption(scenario);
 await page.getByLabel('Modo da demonstração').selectOption(teaching?'teaching':'linked');
 return button(page,'Iniciar ciclo');
}
async function frames(page){
 return page.evaluate(async()=>{
  const renderer=document.querySelector('canvas')?.getContext('webgl2');
  const extension=renderer?.getExtension('WEBGL_debug_renderer_info');
  const driver=extension?renderer.getParameter(extension.UNMASKED_RENDERER_WEBGL):null;
  const times=[];
  await new Promise(done=>{
   let start,previous;
   const sample=time=>{
    start??=time;
    if(previous!==undefined)times.push(time-previous);
    previous=time;
    if(time-start>=1300)done();else requestAnimationFrame(sample);
   };
   requestAnimationFrame(sample);
  });
  times.sort((a,b)=>a-b);
  return {driver,samples:times.length,medianMs:Math.round(times[Math.floor(times.length/2)]*10)/10};
 });
}

async function main(){
 await fs.mkdir(captures,{recursive:true});
 const configuration=JSON.parse(await fs.readFile(resolve('.local/2am-demo/config.json'),'utf8'));
 browser=await chromium.launch({
  executablePath:process.env.ECOPOINT_CHROME||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,
  args:['--enable-webgl','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-background-networking']
 });
 const desktop={viewport:{width:1440,height:1000},locale:'pt-BR',serviceWorkers:'block'};
 const credential={username:'ecopoint',password:configuration.members.ecopoint??configuration.members.equipe1,origin:model};
 const from=randomBytes(2);
 const web=await browser.newContext({...desktop,extraHTTPHeaders:{'X-Forwarded-For':'127.73.'+from[0]+'.'+from[1]}});

 const team=await browser.newContext({...desktop,httpCredentials:credential});
 await isolate(web);await isolate(team);
 const page=await web.newPage(),viewer=await team.newPage();
 listen(page);listen(viewer);
 viewer.setDefaultTimeout(20000);
 section='Cadastro e QR de conta fictícia';
 await page.goto(site);
 await button(page,'Criar conta').first().click();
 await page.getByLabel('Nome completo').fill('Visitante de Engenharia');
 await page.getByLabel('E-mail',{exact:true}).fill('feira-'+randomUUID().slice(0,8)+'@example.test');
 const password=randomBytes(24).toString('base64url');
 await page.locator('[name=password]').fill(password);
 await page.locator('[name=confirmPassword]').fill(password);
 await page.locator('[name=accept]').check();
 await page.locator('form').getByRole('button',{name:'Criar conta',exact:true}).click();
 await page.waitForURL('**/painel');
 await page.goto(site+'/painel/qr');
 const code=await page.locator('.qr-meta .code').innerText();
 assert.match(code,/^ECO-[A-F0-9]{32}$/);
 const source=await page.locator('img.qr').getAttribute('src');
 await viewer.addInitScript(({src})=>{
  navigator.mediaDevices.getUserMedia=async()=>{
   const image=new Image();image.src=src;await image.decode();
   const canvas=document.createElement('canvas');canvas.width=640;canvas.height=480;
   const context=canvas.getContext('2d');
   const paint=()=>{context.fillStyle='#fff';context.fillRect(0,0,640,480);context.imageSmoothingEnabled=false;context.drawImage(image,140,60,360,360);};
   paint();const interval=setInterval(paint,100);
   const stream=canvas.captureStream(14);
   const track=stream.getVideoTracks()[0],stop=track.stop.bind(track);
   track.stop=()=>{clearInterval(interval);stop();};
   return stream;
  };
 },{src:source});

 section='Enquadramentos e peças identificadas';
 await viewer.bringToFront();
 const t0=Date.now();
 const responses=[];
 viewer.on('response',response=>{
  const url=new URL(response.url());
  if(url.origin===model&&responses.length<30)responses.push(response.status()+' '+url.pathname);
 });
 const loaded=await viewer.goto(model);
 assert.equal(loaded.status(),200);
 try{
  await viewer.locator('.canvas-wrap canvas').waitFor({state:'visible'});
  await viewer.locator('.loading').waitFor({state:'hidden'});
 }
 catch(error){
  console.error('Diagnóstico de inicialização',JSON.stringify({responses,errors:[...errors],
   canvas:await viewer.locator('canvas').count(),body:(await viewer.locator('body').innerText()).slice(0,140)}));
  throw error;
 }
 const canvasMs=Date.now()-t0;
 await viewer.waitForTimeout(700);
 await click(viewer,'Ocultar controles');await shot(viewer,'01-exterior');
 await click(viewer,'Mostrar controles');await click(viewer,'Vista explodida');
 await viewer.waitForTimeout(1050);await shot(viewer,'02-explodida');await click(viewer,'Remontar');
 await selectPart(viewer,'Plataforma de pesagem');await click(viewer,'Aproximar balança');
 await viewer.waitForTimeout(1050);await shot(viewer,'03-plataforma-e-celula');
 await selectPart(viewer,'HX711');await click(viewer,'Aproximar eletrônica');
 await viewer.waitForTimeout(1050);await shot(viewer,'04-controle-hx711');
 await selectPart(viewer,'Câmera de inspeção');await click(viewer,'Aproximar sensores');
 await viewer.waitForTimeout(1050);await shot(viewer,'05-inspecao');
 await click(viewer,'Visualizar');
 section='Identificação manual e óptica';
 await resources(viewer);
 await viewer.getByPlaceholder('ECO-…').fill(code);await click(viewer,'OK');
 await viewer.getByText('Usuário identificado: Visitante',{exact:true}).waitFor();
 await click(viewer,'Remover identificação');await click(viewer,'Ler QR Code');
 await viewer.getByText('Usuário identificado: Visitante',{exact:true}).waitFor();
 await click(viewer,'Remover identificação');
 await viewer.getByPlaceholder('ECO-…').fill(code);await click(viewer,'OK');
 await viewer.getByText('Usuário identificado: Visitante',{exact:true}).waitFor();
 report('Login único, leitor óptico e identificação manual ativa para os três ciclos locais.');

 for(const [material,key,image] of [['Plástico','PET','07-prensa-pet'],['Metal','METAL','08-direcionamento-metal'],['Papel','PAPEL','09-desvio-papel']]){
  section='Ciclo '+key;
  await (await prepare(viewer,material)).click();
  if(key==='PET'){
   await stage(viewer,'Estabilização da leitura');
   await viewer.waitForTimeout(450);await shot(viewer,'06-pesagem-em-andamento');
  }
  await stage(viewer,key==='PET'?'Compactação':key==='PAPEL'?'Transferência':'Direcionamento');
  await viewer.waitForTimeout(1350);await shot(viewer,image);
  await viewer.getByText(/Depósito de feira registrado/).waitFor({timeout:75000});
  await button(viewer,'Demonstrar').waitFor();
  await viewer.waitForFunction(()=>!document.querySelector('button[aria-expanded][disabled]')||
   Array.from(document.querySelectorAll('button')).some(button=>button.textContent==='Demonstrar'&&!button.disabled));
  await page.goto(site+'/painel/historico?material='+key);
  await page.getByRole('table').getByText(key,{exact:true}).waitFor();
  report(key+' concluiu o ciclo animado e foi registrado como demonstração local.');
 }
 await selectPart(viewer,'Compartimentos removíveis');await click(viewer,'Aproximar compartimentos');
 await viewer.waitForTimeout(1300);await shot(viewer,'10-compartimentos-e-capacidade');
 await page.goto(site+'/painel/historico');
 assert.equal(await page.getByRole('table').locator('tbody tr').count(),3);

 section='Amostras incompatíveis e devolução';
 await click(viewer,'Visualizar');
 await (await prepare(viewer,'Plástico','unknown')).click();
 await stage(viewer,'Devolução pela entrada');
 await viewer.waitForTimeout(1250);await shot(viewer,'11-devolucao-de-objeto');
 await viewer.getByText(/Objeto devolvido, sem pontuação/).first().waitFor({timeout:15000});
 await button(viewer,'Demonstrar').waitFor();
 await viewer.waitForFunction(()=>Array.from(document.querySelectorAll('button')).some(button=>button.textContent==='Demonstrar'&&!button.disabled));
 await page.reload();assert.equal(await page.getByRole('table').locator('tbody tr').count(),3);
 report('Amostra desconhecida voltou para a frente sem depósito.');

 section='Cancelamento e intertravamento';
 await (await prepare(viewer,'Metal')).click();
 await stage(viewer,'Tara');
 const stopped=viewer.waitForResponse(response=>response.url().endsWith('/api/demo/fair-cancel')&&response.status()===200);
 await click(viewer,'Cancelar ciclo');await stopped;
 await (await prepare(viewer,'Metal')).click();
 await stage(viewer,'Tara');
 let panel=await resources(viewer);
 await details(panel,'Manutenção simulada');await click(panel,'Abrir porta traseira');
 await viewer.locator('.cycle-hud').filter({hasText:/Em manutenção/}).waitFor();
 await click(panel,'Fechar porta traseira');
 await click(panel,'Restabelecer ciclo');
 await button(panel,'Fechar recursos').click();
 await (await prepare(viewer,'Papel','standard',true)).click();
 await stage(viewer,'Tara');
 await click(viewer,'Parada de emergência');
 await viewer.locator('.cycle-hud').filter({hasText:'Parada de emergência'}).waitFor();
 panel=await resources(viewer);await details(panel,'Manutenção simulada');await click(panel,'Resolver falha');
 for(const event of ['sensor','jam','communication','power']){
  await panel.getByLabel('Tipo de falha').selectOption(event);
  await click(panel,'Simular falha');
  await viewer.locator('.cycle-hud').waitFor();
  await click(panel,'Resolver falha');
 }
 await page.reload();assert.equal(await page.getByRole('table').locator('tbody tr').count(),3);
 report('Cancelamento com confirmação, porta aberta, emergência e quatro falhas sem depósito extra.');

 section='Retirada e esvaziamento individual';
 panel=await resources(viewer);await details(panel,'Manutenção simulada');
 await panel.getByLabel('Recipiente em manutenção').selectOption('Papel');
 await click(panel,'Retirar recipiente');
 await viewer.waitForTimeout(1600);await shot(viewer,'12-retirada-de-papel');
 await click(panel,'Esvaziar recipiente');await click(panel,'Recolocar recipiente');await click(panel,'Fechar porta traseira');
 await details(panel,'Capacidade simulada');
 assert.equal(await panel.getByRole('meter',{name:'Ocupação simulada de PAPEL'}).getAttribute('value'),'0');
 assert.equal(await panel.getByRole('meter',{name:'Ocupação simulada de PET'}).getAttribute('value'),'25');
 report('O esvaziamento de papel preservou os outros compartimentos.');

 section='Capacidade cheia e tela móvel';
 await click(viewer,'Restaurar');
 for(let i=0;i<3;i++){
  await (await prepare(viewer,'Plástico','standard',true)).click();
  await stage(viewer,'Tara');await click(viewer,'Pausar');
  const next=button(viewer,'Próxima etapa');
  for(let count=0;count<25&&!await next.isDisabled();count++)await next.click();
  await viewer.getByText(/Demonstração didática concluída/).waitFor();
  await click(viewer,'Restaurar');
 }
 const full=await prepare(viewer,'Plástico','standard',true);
 assert.equal(await full.isDisabled(),true);
 await viewer.getByLabel('Material da demonstração').selectOption('Metal');
 assert.equal(await full.isEnabled(),true);
 await click(viewer,'Fechar demonstração');
 panel=await resources(viewer);await details(panel,'Capacidade simulada');
 assert.equal(await panel.getByRole('meter',{name:'Ocupação simulada de PET'}).getAttribute('value'),'100');
 await shot(viewer,'13-compartimento-cheio');
 await click(viewer,'Fechar recursos');
 const mobile=await browser.newContext({...desktop,viewport:{width:390,height:844},isMobile:true,deviceScaleFactor:1,hasTouch:true,httpCredentials:credential});
 await isolate(mobile);const handset=await mobile.newPage();listen(handset);await handset.goto(model);
 await handset.bringToFront();await handset.locator('.canvas-wrap canvas').waitFor();
 await handset.locator('.loading').waitFor({state:'hidden'});
 await (await prepare(handset,'Papel','weight',true)).waitFor();
 assert.equal(await handset.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
 await shot(handset,'14-visualizador-movel');
 await viewer.bringToFront();
 const timings=await frames(viewer);
 assert.equal(external.size,0,'Requisição externa no modo feira.');
 assert.deepEqual([...errors],[],'Erros JavaScript na navegação.');
 await fs.writeFile(join(captures,'medicoes.json'),JSON.stringify({canvasMs,...timings,viewport:[1440,1000]},null,2)+'\n');
 report('Capacidade, bloqueio seletivo, tela móvel, console e recursos offline conferidos.');
}
main().catch(error=>{
 console.error('Falhou em '+section+' ('+(error.code??error.name)+'). '+String(error.message).split('\n')[0]);
 process.exitCode=1;
}).finally(async()=>{await browser?.close();});
