const assert=require('node:assert/strict');
const {readFile}=require('node:fs/promises');
const {randomUUID}=require('node:crypto');
const {chromium}=require('../.local/qa/node_modules/playwright-core');
const {Pool}=require('pg');

const base='http://127.0.0.1:3080';
const local=async(context,path,body,token)=>context.request.post(base+path,{
 data:body,headers:{Origin:base,...(token?{Authorization:'Bearer '+token}:{})}
});
const formButton=(root,name)=>root.getByRole('button',{name,exact:true});
async function confirm(page){
 await page.getByRole('dialog').getByRole('button',{name:'Confirmar',exact:true}).click();
}
async function until(check){
 for(let i=0;i<25;i++){
  if(await check())return;
  await new Promise(resolve=>setTimeout(resolve,160));
 }
 assert.fail('A operação não atingiu o estado esperado.');
}

async function main(){
 const config=JSON.parse(await readFile(process.env.ECOPOINT_TEST_FIXTURE,'utf8'));
 const testDb=new URL(process.env.DATABASE_URL??'postgresql://invalid');
 if(testDb.hostname!=='127.0.0.1'||!/^\/ecopoint_test_[a-z0-9_]+$/.test(testDb.pathname))throw Error('Use um banco de teste ecopoint_test_* em loopback.');
 const db=new Pool({connectionString:testDb.href});
 const browser=await chromium.launch({headless:true,executablePath:process.env.ECOPOINT_CHROME||'C:/Program Files/Google/Chrome/Application/chrome.exe'});
 const tag=randomUUID().slice(0,8);
 const context=()=>browser.newContext({extraHTTPHeaders:{'X-Forwarded-For':'127.53.'+parseInt(tag.slice(0,2),16)+'.'+parseInt(tag.slice(2,4),16)}});
 const scalar=async(sql,values=[])=> (await db.query(sql,values)).rows[0];
 try{
  assert.equal((await scalar('SELECT current_database() AS name')).name,testDb.pathname.slice(1));
  const visitor=await context(),admin=await context();
  const person={name:'Pessoa Teste Adm '+tag,email:'admin-test-'+tag+'@example.test',password:'Ecopoint-'+tag,accept:true};
  const registration=await local(visitor,'/api/auth/sign-up/email',{...person,confirmPassword:person.password});
  assert.equal(registration.status(),200);
  const user=(await registration.json()).user.id;
  const login=()=>local(visitor,'/api/auth/sign-in/email',{email:person.email,password:person.password});
  assert.equal((await local(admin,'/api/auth/sign-in/email',{email:config.accounts[1].email,password:config.accounts[1].password})).status(),200);
  assert.equal((await visitor.request.get(base+'/painel/admin')).status(),404);
  const vp=await visitor.newPage(),ap=await admin.newPage();
  vp.setDefaultTimeout(10000);ap.setDefaultTimeout(10000);

  await vp.goto(base+'/painel/perfil');
  await vp.getByRole('checkbox',{name:/Solicitar revisão/}).check();
  await formButton(vp,'Solicitar exclusão').click();
  await vp.getByText(/Solicitação recebida/).waitFor();
  await ap.goto(base+'/painel/admin?tab=usuarios');
  await ap.getByLabel('Nome ou e-mail').fill(person.email);
  await formButton(ap,'Pesquisar').click();
  const card=ap.locator('details.details').filter({hasText:person.name});
  await card.locator('summary').click();
  const decision=card.locator('form').filter({has:formButton(ap,'Registrar decisão')});
  await decision.getByLabel('Resultado').selectOption('declined');
  await decision.getByLabel('Justificativa').fill('Solicitação sintética de teste');
  await formButton(decision,'Registrar decisão').click();
  await confirm(ap);
  await until(async()=> (await scalar('SELECT deletion_decision FROM "user" WHERE id=$1',[user])).deletion_decision==='declined');

  await formButton(card,'Bloquear').click();await confirm(ap);
  await formButton(card,'Desbloquear').waitFor();
  assert.equal((await login()).status(),403);
  await formButton(card,'Desbloquear').click();await confirm(ap);
  await formButton(card,'Bloquear').waitFor();
  assert.equal((await login()).status(),200);
  console.log('✓ Pesquisa, bloqueio, desbloqueio e decisão de exclusão no painel');

  await ap.goto(base+'/painel/admin?tab=pontos');
  await ap.locator('select[name="user"]').selectOption(user);
  await ap.locator('input[name="amount"]').fill('50');
  await ap.getByLabel('Justificativa').fill('Ajuste de teste controlado');
  await formButton(ap,'Registrar ajuste').click();await confirm(ap);
  await until(async()=> (await scalar('SELECT balance FROM point_wallets WHERE user_id=$1',[user]))?.balance==='50');
  assert.equal((await scalar("SELECT amount FROM point_entries WHERE user_id=$1 AND origin='adjustment'",[user])).amount,50);

  const qr=(await (await visitor.request.get(base+'/painel/qr')).text()).match(/ECO-[A-F0-9]{32}/)[0];
  const machineToken=config.machineToken;
  async function pending(material){
   const id=(await (await local(admin,'/api/v1/machine/identify',{code:qr},machineToken)).json()).id;
   const r=await local(admin,'/api/v1/machine/deposit',{sessionId:id,operationId:randomUUID(),material,weight:21000},machineToken);
   assert.equal(r.status(),200);
   const d=await r.json();assert.equal(d.status,'review');return d.id;
  }
  const reject=await pending('PET'),approve=await pending('METAL');
  const deposits=base+'/painel/admin?tab=depositos&user='+encodeURIComponent(user);
  const review=async(page,id,decision)=>{
   const row=page.getByRole('row').filter({hasText:id});
   await row.getByText('Detalhes',{exact:true}).click();
   await row.getByLabel('Decisão').selectOption(decision);
   await row.getByLabel('Justificativa').fill('Revisão sintética de teste');
   await formButton(row,'Registrar revisão').click();
   await page.getByRole('dialog').getByRole('button',{name:'Confirmar',exact:true}).waitFor();
  };
  await ap.goto(deposits);
  await review(ap,reject,'rejected');await confirm(ap);
  await until(async()=> (await scalar('SELECT status FROM deposits WHERE id=$1',[reject])).status==='rejected');
  assert.equal((await scalar('SELECT points FROM deposits WHERE id=$1',[reject])).points,0);
  const ap2=await admin.newPage();
  await Promise.all([ap.goto(deposits),ap2.goto(deposits)]);
  await Promise.all([review(ap,approve,'confirmed'),review(ap2,approve,'confirmed')]);
  await Promise.all([confirm(ap),confirm(ap2)]);
  await until(async()=> (await scalar('SELECT status FROM deposits WHERE id=$1',[approve])).status==='confirmed');
  assert.equal((await scalar("SELECT count(*)::int n FROM point_entries WHERE reference_id=$1 AND origin='deposit'",[approve])).n,1);
  assert.equal((await scalar("SELECT count(*)::int n FROM audit_log WHERE target=$1 AND action='review_deposit'",[approve])).n,1);
  console.log('✓ Rejeição sem crédito e aprovação simultânea com uma única movimentação e auditoria');

  await ap.goto(base+'/painel/admin?tab=recompensas');
  const badge=ap.getByRole('row').filter({hasText:'Eco Campeão'});
  await formButton(badge,'Desativar').click();
  await formButton(badge,'Ativar').waitFor();
  assert.equal((await local(visitor,'/api/conquistas',{op:'claim',id:'campeao'})).status(),404);
  await formButton(badge,'Ativar').click();
  await formButton(badge,'Desativar').waitFor();
  const reward=randomUUID(),order=randomUUID(),balance=(await scalar('SELECT balance FROM point_wallets WHERE user_id=$1',[user])).balance;
  const tx=await db.connect();
  try{
   await tx.query('BEGIN');
   await tx.query("INSERT INTO rewards(id,name,description,rules,cost,stock,active) VALUES($1,$2,'Fixture antiga','Fixture',20,0,false)",[reward,'Resgate antigo '+tag]);
   await tx.query("INSERT INTO redemptions(id,user_id,reward_id,request_id,cost,reward_name) VALUES($1,$2,$3,$4,20,$5)",[order,user,reward,randomUUID(),'Resgate antigo '+tag]);
   await tx.query('UPDATE point_wallets SET balance=balance-20 WHERE user_id=$1',[user]);
   await tx.query("INSERT INTO point_entries(user_id,amount,origin,reference_id,reason) VALUES($1,-20,'redemption',$2,'Fixture histórica')",[user,order]);
   await tx.query('COMMIT');
  }catch(e){await tx.query('ROLLBACK');throw e;}finally{tx.release();}
  await ap.reload();
  const paid=ap.getByRole('row').filter({hasText:'Resgate antigo '+tag});
  await paid.getByLabel('Justificativa').fill('Estorno de registro histórico sintético');
  await formButton(paid,'Estornar e cancelar').click();await confirm(ap);
  await paid.getByText('Cancelado',{exact:true}).waitFor();
  assert.equal((await scalar('SELECT balance FROM point_wallets WHERE user_id=$1',[user])).balance,balance);
  assert.equal((await scalar("SELECT count(*)::int n FROM point_entries WHERE reference_id=$1 AND origin='refund'",[order])).n,1);

  await ap.goto(base+'/painel/admin?tab=maquinas');
  const name=(await scalar('SELECT name FROM machines WHERE id=$1',[config.machineId])).name;
  const device=ap.locator('details.details').filter({hasText:name});
  await device.locator('summary').click();
  await device.getByLabel('Localização',{exact:true}).fill('Bancada local de teste');
  await formButton(device,'Salvar configuração').click();
  await formButton(device,'Salvar configuração').waitFor();
  await until(async()=> (await scalar('SELECT location FROM machines WHERE id=$1',[config.machineId])).location==='Bancada local de teste');
  await ap.goto(base+'/painel/admin?tab=auditoria&action=refund');
  await ap.getByRole('row').filter({hasText:order}).waitFor();
  console.log('✓ Ajuste, selo desativado, estorno legado, configuração de máquina e filtro de auditoria');
 }finally{await browser.close();await db.end();}
}
main().catch(error=>{console.error(error);process.exitCode=1;});
