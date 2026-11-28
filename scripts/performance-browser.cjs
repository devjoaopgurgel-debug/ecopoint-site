// Run against the isolated Windows fair after starting it with INICIAR_FEIRA.bat.
const assert=require('node:assert/strict');
const {readFile,mkdir,writeFile}=require('node:fs/promises');
const {join,resolve}=require('node:path');
const {chromium}=require(process.env.ECOPOINT_PLAYWRIGHT||'../.local/qa/node_modules/playwright-core');
const origin='http://127.0.0.1:3081';
async function run(){
 const password=process.env.ECOPOINT_TEST_VIEWER_PASSWORD;
 assert.ok(password,'Informe a senha do visualizador de testes local.');
 const browser=await chromium.launch({headless:true,executablePath:process.env.ECOPOINT_CHROME||'C:/Program Files/Google/Chrome/Application/chrome.exe',
  args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-background-networking']});
 try{
  const ctx=await browser.newContext({viewport:{width:1366,height:768},httpCredentials:{origin,username:'ecopoint',password:password}});
  await ctx.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
  await ctx.addInitScript(()=>{
   // Count allocations without retaining strong references to WebGL objects.
   const live={Buffer:0,Texture:0,Program:0},proto=WebGL2RenderingContext.prototype;
   for(const name of Object.keys(live)){
    const make=proto['create'+name],destroy=proto['delete'+name],objects=new WeakSet();
    proto['create'+name]=function(...args){const obj=make.apply(this,args);if(obj){objects.add(obj);live[name]++;}return obj;};
    proto['delete'+name]=function(obj){if(obj&&objects.delete(obj))live[name]--;return destroy.call(this,obj);};
   }
   let frames=[],previous=0,measuring=false;
   function frame(now){if(measuring&&previous)frames.push(now-previous);previous=now;requestAnimationFrame(frame);}
   requestAnimationFrame(frame);
   window.fairMetrics={
    begin(){previous=0;frames=[];measuring=true;},
    end(){measuring=false;const ordered=frames.slice().sort((a,b)=>a-b);
     const q=p=>Math.round((ordered[Math.min(ordered.length-1,Math.floor(p*ordered.length))]||0)*10)/10;
     return {frames:frames.length,medianMs:q(.5),p95Ms:q(.95),live:{...live},heapMiB:Math.round(performance.memory.usedJSHeapSize/1048576)};
    }
   };
  });
  const page=await ctx.newPage(),cdp=await ctx.newCDPSession(page);
  const metrics=async()=>Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(x=>[x.name,x.value]));
  await cdp.send('Performance.enable');
  await page.goto(origin);await page.locator('.canvas-wrap canvas').waitFor();await page.locator('.loading').waitFor({state:'hidden'});
  const btn=name=>page.getByRole('button',{name,exact:true});
  await btn('Recursos').click();await page.getByRole('checkbox',{name:'Modo gráfico leve'}).check();await btn('Fechar recursos').click();
  const driver=await page.locator('.canvas-wrap canvas').evaluate(canvas=>{
   const gl=canvas.getContext('webgl2'),info=gl.getExtension('WEBGL_debug_renderer_info');return info?gl.getParameter(info.UNMASKED_RENDERER_WEBGL):'Indisponível';
  });
  const samples=[];
  for(const material of ['Plástico','Metal','Papel','Plástico','Metal','Papel']){
   await btn('Demonstrar').click();await page.getByLabel('Modo da demonstração').selectOption('teaching');
   await page.getByLabel('Material da demonstração').selectOption(material);
   const before=await metrics();await page.evaluate(()=>window.fairMetrics.begin());await btn('Demonstrar').click();
   await page.locator('.cycle-hud strong').filter({hasText:'Tara'}).waitFor();
   await page.getByText(/Demonstração didática concluída/).first().waitFor({timeout:100000});
   const after=await metrics(),sample=await page.evaluate(()=>window.fairMetrics.end());
   assert.ok(sample.frames>10&&sample.live.Buffer>0);
   samples.push({cycle:samples.length+1,material,...sample,mainThreadTaskSeconds:+(after.TaskDuration-before.TaskDuration).toFixed(2)});
  }
  const folder=resolve(process.env.ECOPOINT_CAPTURE_DIR||'.local/medicoes');await mkdir(folder,{recursive:true});
  await writeFile(join(folder,'desempenho-seis-ciclos.json'),JSON.stringify({driver,viewport:[1366,768],mode:'leve',samples},null,2));
  console.log('✓ Uso contínuo · seis ciclos, tempos de quadro e recursos WebGL medidos.');
 }finally{await browser.close();}
}
run().catch(error=>{console.error('Ensaio de desempenho interrompido ('+error.name+').');process.exitCode=1;});
