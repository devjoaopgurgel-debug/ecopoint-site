import {createHash,randomBytes,timingSafeEqual} from 'node:crypto';
import {sql} from 'drizzle-orm';
import {db} from './db';
import {demoDb} from './demo-db';
import {isFairDemo} from './environment';
import {demonstrationGrams,pointsFor} from './conversion';

export const materials=['PET','METAL','PAPEL'] as const;
export type Material=(typeof materials)[number];
type Transaction=Parameters<Parameters<typeof db.transaction>[0]>[0];
export class OperationError extends Error { constructor(message:string,readonly status=409){super(message);} }
export const secretHash=(value:string)=>createHash('sha256').update(value).digest('hex');
export function secretMatches(a:string,b:string){return Boolean(b)&&timingSafeEqual(Buffer.from(secretHash(a),'hex'),Buffer.from(secretHash(b),'hex'));}
export async function qrCode(user:string){
 const code='ECO-'+randomBytes(16).toString('hex').toUpperCase();
 const result=await db.execute<{code:string}>(sql`
  INSERT INTO qr_identifier(user_id,code) VALUES(${user},${code})
  ON CONFLICT(user_id) DO UPDATE SET user_id=excluded.user_id RETURNING code`);
 return result.rows[0].code;
}
export async function lockWallet(tx:Transaction,user:string){
 await tx.execute(sql`INSERT INTO point_wallets(user_id) VALUES(${user}) ON CONFLICT DO NOTHING`);
 const data=await tx.execute<{balance:string}>(sql`SELECT balance FROM point_wallets WHERE user_id=${user} FOR UPDATE`);
 return BigInt(data.rows[0].balance);
}
export async function postPoints(tx:Transaction,user:string,amount:number,origin:'deposit'|'redemption'|'adjustment'|'refund',reference:string,reason:string){
 if(amount===0)return;
 const result=await tx.execute(sql`UPDATE point_wallets SET balance=balance+${amount} WHERE user_id=${user} AND balance+${amount}>=0 RETURNING balance`);
 if(!result.rowCount)throw new OperationError('Saldo insuficiente.');
 await tx.execute(sql`INSERT INTO point_entries(user_id,amount,origin,reference_id,reason) VALUES(${user},${amount},${origin},${reference},${reason})`);
}
export async function redeem(user:string,reward:string,request:string){
 return db.transaction(async tx=>{
  const balance=await lockWallet(tx,user);
  const previous=(await tx.execute<{id:string;reward_id:string}>(sql`SELECT id,reward_id FROM redemptions WHERE user_id=${user} AND request_id=${request}`)).rows[0];
  if(previous){
   if(previous.reward_id!==reward)throw new OperationError('Identificador já utilizado.');
   return previous.id;
  }
  const item=(await tx.execute<{name:string;cost:number;stock:number;active:boolean}>(sql`SELECT name,cost,stock,active FROM rewards WHERE id=${reward} FOR UPDATE`)).rows[0];
  if(!item?.active||item.stock===0)throw new OperationError('Recompensa indisponível.');
  if(balance<BigInt(item.cost))throw new OperationError('Saldo insuficiente.');
  const [{id}]=(await tx.execute<{id:string}>(sql`INSERT INTO redemptions(user_id,reward_id,request_id,cost,reward_name) VALUES(${user},${reward},${request},${item.cost},${item.name}) RETURNING id`)).rows;
  await tx.execute(sql`UPDATE rewards SET stock=stock-1 WHERE id=${reward}`);
  await postPoints(tx,user,-item.cost,'redemption',id,item.name);
  return id;
 });
}
export async function machineIdentity(token:string){
 if(!/^[A-Za-z0-9_-]{40,128}$/.test(token))return null;
 return (await db.execute<{id:string}>(sql`SELECT id FROM machines WHERE kind='real' AND active AND token_hash=${secretHash(token)}`)).rows[0]??null;
}
export async function identify(machine:string,code:string){
 const limiter=(await db.execute<{count:number}>(sql`INSERT INTO machine_identify_limits(machine_id,window_start,count) VALUES(${machine},now(),1)
 ON CONFLICT(machine_id) DO UPDATE SET count=CASE WHEN machine_identify_limits.window_start<now()-interval '1 minute' THEN 1 ELSE LEAST(machine_identify_limits.count+1,61) END,
 window_start=CASE WHEN machine_identify_limits.window_start<now()-interval '1 minute' THEN now() ELSE machine_identify_limits.window_start END RETURNING count`)).rows[0];
 if(limiter.count>60)throw new OperationError('Aguarde antes de tentar nova identificação.',429);
 await db.execute(sql`UPDATE machines SET last_contact=now() WHERE id=${machine} AND active AND NOT maintenance`);
 const result=await db.execute<{id:string;expires_at:Date}>(sql`
  INSERT INTO machine_sessions(machine_id,user_id,qr_hash)
  SELECT m.id,u.id,${secretHash(code)} FROM qr_identifier q JOIN "user" u ON u.id=q.user_id CROSS JOIN machines m
  WHERE q.code=${code} AND NOT u.blocked AND m.id=${machine} AND m.active AND NOT m.maintenance AND m.kind='real'
  RETURNING id,expires_at`);
 if(!result.rows[0])throw new OperationError('Identificação indisponível.',404);
 return result.rows[0];
}
type DepositInput={sessionId:string;operationId:string;material:Material;weight:number};
type DepositRow={id:string;session_id:string;material:string;weight:number;points:number;status:string};
export async function deposit(machine:string,input:DepositInput){
 return db.transaction(async tx=>{
  const device=(await tx.execute<{max_weight:number;review_threshold:number}>(sql`SELECT max_weight,review_threshold FROM machines WHERE id=${machine} AND kind='real' AND active AND NOT maintenance FOR UPDATE`)).rows[0];
  if(!device)throw new OperationError('Máquina indisponível.',403);
  const session=(await tx.execute<{user_id:string;qr_hash:string|null;valid:boolean}>(sql`SELECT user_id,qr_hash,expires_at>now() AS valid FROM machine_sessions WHERE id=${input.sessionId} AND machine_id=${machine} FOR UPDATE`)).rows[0];
  if(!session)throw new OperationError('Sessão inválida.',403);
  const prior=(await tx.execute<DepositRow>(sql`SELECT id,session_id,material,weight,points,status FROM deposits WHERE machine_id=${machine} AND operation_id=${input.operationId}`)).rows[0];
  if(prior){
   if(prior.session_id!==input.sessionId||prior.material!==input.material||prior.weight!==input.weight)throw new OperationError('Identificador já utilizado.');
   return prior;
  }
  const eligible=(await tx.execute<{code:string}>(sql`SELECT q.code FROM "user" u JOIN qr_identifier q ON q.user_id=u.id WHERE u.id=${session.user_id} AND NOT u.blocked FOR SHARE OF u,q`)).rows[0];
  if(!session.valid||!eligible||session.qr_hash!==secretHash(eligible.code))throw new OperationError('Sessão expirada ou indisponível.',403);
  const rule=(await tx.execute<{grams_per_point:number}>(sql`SELECT grams_per_point FROM point_rules WHERE material=${input.material}`)).rows[0];
  if(!rule)throw new OperationError('Material sem regra.');
  await lockWallet(tx,session.user_id);
  if(input.weight>device.max_weight)throw new OperationError('Peso acima do limite cadastrado.',400);
  const status=input.weight>device.review_threshold?'review':'confirmed';
  const points=status==='review'?0:pointsFor(input.weight,rule.grams_per_point);
  const rows=(await tx.execute<DepositRow>(sql`
   INSERT INTO deposits(machine_id,operation_id,session_id,user_id,material,weight,points,grams_per_point,status,origin)
   VALUES(${machine},${input.operationId},${input.sessionId},${session.user_id},${input.material},${input.weight},${points},${rule.grams_per_point},${status},${isFairDemo?'demo':'real'})
   ON CONFLICT DO NOTHING RETURNING id,session_id,material,weight,points,status`)).rows;
  if(!rows[0])throw new OperationError('Sessão ou identificador já utilizado.');
  await postPoints(tx,session.user_id,points,'deposit',rows[0].id,input.material);
  await tx.execute(sql`UPDATE machines SET last_contact=now() WHERE id=${machine}`);
  return rows[0];
 });
}
type DemoRow={id:string;material:Material;alias:string;status:string;simulated_grams:number|null;simulated_points:number|null};
async function demoQuote(material:Material){
 const grams=demonstrationGrams[material];
 const rate=(await db.execute<{grams_per_point:number}>(sql`SELECT grams_per_point FROM point_rules WHERE material=${material}`)).rows[0];
 if(!rate)throw new OperationError('Material sem regra.');
 return {grams,points:pointsFor(grams,rate.grams_per_point)};
}
export async function startDemo(material:Material,id:string){
 const quote=await demoQuote(material);
 const row=(await demoDb().execute<DemoRow>(sql`
  INSERT INTO demo.operations(request_id,alias,material,simulated_grams,simulated_points) VALUES(${id},'visitante-teste',${material},${quote.grams},${quote.points})
  ON CONFLICT(request_id) DO UPDATE SET request_id=excluded.request_id RETURNING *`)).rows[0];
 if(row.material!==material)throw new OperationError('Identificador já utilizado.');
 return {...row,weight:row.simulated_grams,points:row.simulated_points};
}
export async function finishDemo(id:string){
 return demoDb().transaction(async tx=>{
  const demo=(await tx.execute<DemoRow>(sql`SELECT * FROM demo.operations WHERE id=${id} FOR UPDATE`)).rows[0];
  if(!demo)throw new OperationError('Operação desconhecida.',404);
  const result=demo.simulated_grams!==null&&demo.simulated_points!==null?{grams:demo.simulated_grams,points:demo.simulated_points}:await demoQuote(demo.material);
  if(demo.status==='started')await tx.execute(sql`UPDATE demo.operations SET status='completed',simulated_grams=${result.grams},simulated_points=${result.points},completed_at=now() WHERE id=${id}`);
  return {...demo,status:'completed',origin:'demo',...result,realCredits:0};
 });
}
