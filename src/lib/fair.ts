import {sql} from 'drizzle-orm';
import {z} from 'zod';
import {db} from './db';
import {isFairDemo} from './environment';
import {demonstrationGrams,pointsFor} from './conversion';
import {materials,OperationError,secretHash,lockWallet,postPoints} from './operations';

const machine='ec020000-0000-4000-8000-000000000001';
type Tx=Parameters<Parameters<typeof db.transaction>[0]>[0];
type Cycle={id:string;fair_session_id:string;user_id:string;material:keyof typeof demonstrationGrams;weight:number;grams_per_point:number;state:string;deposit_id:string|null;elapsed:boolean;fresh:boolean;machine_session_id:string};
function bad(message:string,status=400):never{throw new OperationError(message,status);}
export async function validFair(tx:Tx){
 const config=new URL(process.env.DATABASE_URL??'postgresql://invalid');
 if(!isFairDemo||config.hostname!=='127.0.0.1'||config.pathname!=='/ecopoint_2am_demo')bad('Integração de feira indisponível.',404);
 const marker=(await tx.execute<{ready:boolean}>(sql`SELECT current_database()='ecopoint_2am_demo' AND to_regclass('public.ecopoint_fair_installation') IS NOT NULL AS ready`)).rows[0];
 if(!marker?.ready)bad('Instalação isolada da feira não encontrada.',503);
}
export function demoOperation(action:string,data:unknown){
 return db.transaction(async tx=>{
  await validFair(tx);
  if(action==='fair-identify'){
   const {code}=z.object({code:z.string().trim().toUpperCase().regex(/^ECO-[A-F0-9]{32}$/)}).strict().parse(data);
   const user=(await tx.execute<{id:string;name:string}>(sql`SELECT u.id,u.name FROM qr_identifier q JOIN "user" u ON u.id=q.user_id WHERE q.code=${code} AND NOT u.blocked`)).rows[0];
   if(!user)bad('Código desconhecido ou substituído.',404);
   const session=(await tx.execute<{id:string;expires_at:Date}>(sql`INSERT INTO demo.fair_sessions(user_id,qr_hash) VALUES(${user.id},${secretHash(code)}) RETURNING id,expires_at`)).rows[0];
   return {sessionId:session.id,expiresAt:session.expires_at,firstName:user.name.split(' ')[0]};
  }
  const parse=z.object({sessionId:z.uuid(),id:z.uuid()}).strict();
  if(action==='fair-start'){
   const input=z.object({sessionId:z.uuid(),requestId:z.uuid(),material:z.enum(materials)}).strict().parse(data);
   const session=(await tx.execute<{user_id:string;qr_hash:string;fresh:boolean}>(sql`SELECT user_id,qr_hash,expires_at>now() AS fresh FROM demo.fair_sessions WHERE id=${input.sessionId} FOR UPDATE`)).rows[0];
   if(!session)bad('Identificação inválida.',403);
   if(!session.fresh)bad('Identificação expirada. Leia o QR novamente.',403);
   await checkQr(tx,session.user_id,session.qr_hash);
   const prior=(await tx.execute<Cycle>(sql`SELECT * FROM demo.fair_cycles WHERE request_id=${input.requestId}`)).rows[0];
   if(prior){
    if(prior.fair_session_id!==input.sessionId||prior.material!==input.material)bad('Identificador de operação já utilizado.',409);
    return result(prior);
   }
   if((await tx.execute(sql`SELECT id FROM demo.fair_cycles WHERE fair_session_id=${input.sessionId} AND state='started' AND started_at>now()-interval '20 minutes'`)).rowCount)bad('Já existe um ciclo em andamento.',409);
   await tx.execute(sql`INSERT INTO machines(id,name,kind,location) VALUES(${machine},'Simulador ECOPOINT – Feira','virtual','Ambiente isolado 2AM') ON CONFLICT DO NOTHING`);
   const device=(await tx.execute<{active:boolean;maintenance:boolean;max_weight:number}>(sql`SELECT active,maintenance,max_weight FROM machines WHERE id=${machine} FOR SHARE`)).rows[0];
   if(!device.active||device.maintenance)bad('Simulador disponível somente após manutenção.',409);
   const weight=demonstrationGrams[input.material];
   if(weight>device.max_weight)bad('Peso simulado acima do limite desta máquina.');
   const rate=(await tx.execute<{grams_per_point:number}>(sql`SELECT grams_per_point FROM point_rules WHERE material=${input.material}`)).rows[0];
   if(!rate)bad('Material sem regra de pontos.',409);
   const ms=(await tx.execute<{id:string}>(sql`INSERT INTO machine_sessions(machine_id,user_id) VALUES(${machine},${session.user_id}) RETURNING id`)).rows[0];
   const cycle=(await tx.execute<Cycle>(sql`INSERT INTO demo.fair_cycles(id,request_id,fair_session_id,machine_session_id,material,weight,grams_per_point)
    VALUES(gen_random_uuid(),${input.requestId},${input.sessionId},${ms.id},${input.material},${weight},${rate.grams_per_point}) RETURNING *`)).rows[0];
   return result(cycle);
  }
  const input=parse.parse(data);
  const cycle=(await tx.execute<Cycle & {qr_hash:string;identified_fresh:boolean}>(sql`SELECT c.*,s.user_id,s.qr_hash,s.expires_at>now() AS identified_fresh,
   c.started_at<=now()-interval '20 seconds' AS elapsed,c.started_at>now()-interval '20 minutes' AS fresh
   FROM demo.fair_cycles c JOIN demo.fair_sessions s ON s.id=c.fair_session_id
   WHERE c.id=${input.id} AND c.fair_session_id=${input.sessionId} FOR UPDATE OF c`)).rows[0];
  if(!cycle)bad('Ciclo não encontrado.',404);
  if(action==='fair-cancel'){
   if(cycle.state==='started'){
    await tx.execute(sql`UPDATE demo.fair_cycles SET state='cancelled' WHERE id=${cycle.id}`);
    cycle.state='cancelled';
   }
   return result(cycle);
  }
  if(action!=='fair-complete')bad('Operação desconhecida.',404);
  if(!cycle.identified_fresh)bad('Identificação expirada. Leia o QR novamente.',403);
  await checkQr(tx,cycle.user_id,cycle.qr_hash);
  if(cycle.state==='completed')return result(cycle);
  if(cycle.state!=='started'||!cycle.elapsed||!cycle.fresh)bad('O ciclo ainda não pode ser concluído.',409);
  if(!(await tx.execute(sql`SELECT id FROM machines WHERE id=${machine} AND active AND NOT maintenance FOR UPDATE`)).rowCount)bad('Simulador em manutenção.',409);
  await lockWallet(tx,cycle.user_id);
  const points=pointsFor(cycle.weight,cycle.grams_per_point);
  const row=(await tx.execute<{id:string}>(sql`INSERT INTO deposits(machine_id,operation_id,session_id,user_id,material,weight,points,grams_per_point,status,origin)
   VALUES(${machine},${cycle.id},${cycle.machine_session_id},${cycle.user_id},${cycle.material},${cycle.weight},${points},${cycle.grams_per_point},'confirmed','demo') RETURNING id`)).rows[0];
  await postPoints(tx,cycle.user_id,points,'deposit',row.id,'Reciclagem virtual · '+cycle.material);
  await tx.execute(sql`UPDATE demo.fair_cycles SET state='completed',deposit_id=${row.id} WHERE id=${cycle.id}`);
  await tx.execute(sql`UPDATE machines SET last_contact=now() WHERE id=${machine}`);
  return result({...cycle,state:'completed',deposit_id:row.id});
 });
}
async function checkQr(tx:Tx,user:string,hash:string){
 const current=(await tx.execute<{code:string}>(sql`SELECT q.code FROM qr_identifier q JOIN "user" u ON u.id=q.user_id
  WHERE u.id=${user} AND NOT u.blocked FOR SHARE OF q,u`)).rows[0];
 if(!current||secretHash(current.code)!==hash)bad('Identificação revogada. Leia o QR novamente.',403);
}
function result(cycle:Cycle){
 return {id:cycle.id,material:cycle.material,weight:cycle.weight,points:cycle.state==='cancelled'?0:pointsFor(cycle.weight,cycle.grams_per_point),
  state:cycle.state,depositId:cycle.deposit_id,origin:'demo',realCredits:0};
}
