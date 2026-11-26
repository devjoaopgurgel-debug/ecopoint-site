'use server';
import {z} from 'zod';
import {sql} from 'drizzle-orm';
import {db} from '@/lib/db';
import {requireAdmin} from '@/lib/viewer';
import {randomBytes} from 'node:crypto';
import {lockWallet,postPoints,secretHash,OperationError,materials} from '@/lib/operations';
import {verificationRequired} from '@/lib/auth';
import {pointsFor} from '@/lib/conversion';
import {revalidatePath} from 'next/cache';

type State={message?:string;error?:string;token?:string};
const name=z.string().trim().min(2).max(120);
const text=z.string().trim().min(3).max(1200);
const integer=(min:number,max:number)=>z.coerce.number().int().min(min).max(max);
const schema=z.discriminatedUnion('op',[
 z.object({op:z.literal('block'),user:z.string().min(1).max(100),blocked:z.enum(['true','false'])}),
 z.object({op:z.literal('role'),user:z.string().min(1).max(100),role:z.enum(['admin','user']),reason:text}),
 z.object({op:z.literal('rule'),material:z.enum(materials),grams:integer(1,100000)}),
 z.object({op:z.literal('adjust'),user:z.string().min(1).max(100),amount:integer(-100000,100000).refine(x=>x!==0),reason:text,reference:z.uuid()}),
 z.object({op:z.literal('review_deposit'),id:z.uuid(),decision:z.enum(['confirmed','rejected','cancelled']),reason:text}),
 z.object({op:z.literal('certificate_toggle'),active:z.enum(['true','false'])}),
 z.object({op:z.literal('certificate_revoke'),id:z.uuid(),reason:text}),
 z.object({op:z.literal('badge_toggle'),id:z.string().min(2).max(60),active:z.enum(['true','false'])}),
 z.object({op:z.literal('refund'),id:z.uuid(),reason:text}),
 z.object({op:z.literal('machine_setup'),id:z.uuid(),name,location:z.string().trim().max(220),limit:integer(1,100000),threshold:integer(1,100000),maintenance:z.enum(['true','false'])}).refine(v=>v.threshold<=v.limit),
 z.object({op:z.literal('deletion_decision'),user:z.string().min(1).max(100),decision:z.enum(['resolved','declined']),reason:text}),
 z.object({op:z.literal('machine'),name,kind:z.enum(['real','virtual'])}),
 z.object({op:z.literal('machine_status'),id:z.uuid(),active:z.enum(['true','false'])}),
 z.object({op:z.literal('machine_rotate'),id:z.uuid()})
]);
export async function administer(_:State,data:FormData):Promise<State>{
 const actor=await requireAdmin();const parsed=schema.safeParse(Object.fromEntries(data));
 if(!parsed.success)return {error:'Revise os campos informados.'};
 const v=parsed.data;
 try{
  const token=await db.transaction(async tx=>{
   if(v.op==='role')await tx.execute(sql`SELECT pg_advisory_xact_lock(246002)`);
   const current=(await tx.execute(sql`SELECT id FROM "user" WHERE id=${actor.id} AND role='admin' AND NOT blocked FOR SHARE`)).rows[0];
   if(!current)throw new OperationError('Permissão administrativa necessária.',403);
   let target='',details:Record<string,unknown>={},secret:string|undefined;
   switch(v.op){
    case 'block': {
     if(v.user===actor.id)throw new OperationError('Sua própria conta não pode ser bloqueada por aqui.');
     const blocked=v.blocked==='true';
     const result=await tx.execute(sql`UPDATE "user" SET blocked=${blocked} WHERE id=${v.user} AND role='user'`);
     if(!result.rowCount)throw new OperationError('Conta indisponível para esta operação.');
     if(blocked)await tx.execute(sql`DELETE FROM session WHERE "userId"=${v.user}`);
     target=v.user;details={blocked};break;
    }
    case 'role': {
     if(v.user===actor.id)throw new OperationError('Sua própria permissão não pode ser alterada por aqui.');
     const account=(await tx.execute<{role:string;blocked:boolean;verified:boolean}>(sql`SELECT role,blocked,"emailVerified" verified FROM "user" WHERE id=${v.user} FOR UPDATE`)).rows[0];
     if(!account||account.blocked||(v.role==='admin'&&verificationRequired&&!account.verified))throw new OperationError('Conta indisponível ou pendente de verificação.');
     if(account.role===v.role)throw new OperationError('A conta já possui essa função.');
     const administrators=(await tx.execute<{n:number}>(sql`SELECT count(*)::int n FROM "user" WHERE role='admin' AND NOT blocked`)).rows[0].n;
     if(v.role==='user'&&administrators<=1)throw new OperationError('Mantenha um administrador ativo.');
     await tx.execute(sql`UPDATE "user" SET role=${v.role} WHERE id=${v.user}`);
     await tx.execute(sql`DELETE FROM session WHERE "userId"=${v.user}`);
     target=v.user;details={before:account.role,after:v.role,reason:v.reason};break;
    }
    case 'rule':
     await tx.execute(sql`UPDATE point_rules SET grams_per_point=${v.grams},updated_at=now() WHERE material=${v.material}`);
     target=v.material;details={gramsPerPoint:v.grams};break;
    case 'adjust': {
     if(v.user===actor.id)throw new OperationError('Uma conta administrativa não ajusta o próprio saldo.');
     if(!(await tx.execute(sql`SELECT id FROM "user" WHERE id=${v.user}`)).rowCount)throw new OperationError('Usuário desconhecido.');
     await lockWallet(tx,v.user);
     const existing=(await tx.execute<{user_id:string;reason:string;amount:number}>(sql`SELECT user_id,reason,amount FROM point_entries WHERE origin='adjustment' AND reference_id=${v.reference}`)).rows[0];
     if(existing){
      if(existing.user_id!==v.user||existing.amount!==v.amount||existing.reason!==v.reason)throw new OperationError('Identificador já utilizado.');
      return undefined;
     }
     await postPoints(tx,v.user,v.amount,'adjustment',v.reference,v.reason);
     target=v.user;details={amount:v.amount,reason:v.reason,reference:v.reference};break;
    }
    case 'review_deposit': {
     const deposit=(await tx.execute<{user_id:string;weight:number;grams_per_point:number;origin:string;status:string}>(sql`SELECT user_id,weight,grams_per_point,origin,status FROM deposits WHERE id=${v.id} FOR UPDATE`)).rows[0];
     if(!deposit||deposit.status!=='review')throw new OperationError('Depósito já revisado ou indisponível.');
     const points=v.decision==='confirmed'?pointsFor(deposit.weight,deposit.grams_per_point):0;
     if(points){await lockWallet(tx,deposit.user_id);await postPoints(tx,deposit.user_id,points,'deposit',v.id,'Depósito aprovado em revisão');}
     await tx.execute(sql`UPDATE deposits SET status=${v.decision},points=${points},review_reason=${v.reason},reviewed_by=${actor.id},reviewed_at=now() WHERE id=${v.id}`);
     target=v.id;details={decision:v.decision,points,origin:deposit.origin,reason:v.reason};break;
    }
    case 'certificate_toggle':
     await tx.execute(sql`UPDATE certificate_settings SET active=${v.active==='true'}`);
     target='2026-feira';details={active:v.active==='true'};break;
    case 'certificate_revoke':
     if(!(await tx.execute(sql`UPDATE certificates SET status='revoked',reason=${v.reason},decision_at=now() WHERE id=${v.id} AND status='active'`)).rowCount)throw new OperationError('Certificado indisponível.');
     target=v.id;details={reason:v.reason};break;
    case 'badge_toggle':
     if(!(await tx.execute(sql`UPDATE badges SET active=${v.active==='true'} WHERE id=${v.id}`)).rowCount)throw new OperationError('Selo desconhecido.');
     target=v.id;details={active:v.active==='true'};break;
    case 'refund': {
     const order=(await tx.execute<{user_id:string;reward_id:string;cost:number;status:string}>(sql`SELECT user_id,reward_id,cost,status FROM redemptions WHERE id=${v.id} FOR UPDATE`)).rows[0];
     if(!order||order.status!=='requested')throw new OperationError('Resgate já tratado ou indisponível.');
     await lockWallet(tx,order.user_id);
     await tx.execute(sql`UPDATE redemptions SET status='cancelled' WHERE id=${v.id}`);
     await tx.execute(sql`UPDATE rewards SET stock=stock+1 WHERE id=${order.reward_id}`);
     await postPoints(tx,order.user_id,order.cost,'refund',v.id,v.reason);
     target=v.id;details={amount:order.cost,reason:v.reason};break;
    }
    case 'machine_setup': {
     const maintenance=v.maintenance==='true';
     if(!(await tx.execute(sql`UPDATE machines SET name=${v.name},location=${v.location||null},max_weight=${v.limit},review_threshold=${v.threshold},maintenance=${maintenance} WHERE id=${v.id}`)).rowCount)throw new OperationError('Máquina desconhecida.');
     target=v.id;details={name:v.name,location:v.location,limit:v.limit,threshold:v.threshold,maintenance};break;
    }
    case 'deletion_decision':
     if(!(await tx.execute(sql`UPDATE "user" SET deletion_decision=${v.decision} WHERE id=${v.user} AND deletion_requested_at IS NOT NULL AND deletion_decision IS NULL`)).rowCount)throw new OperationError('Solicitação indisponível.');
     target=v.user;details={decision:v.decision,reason:v.reason};break;
    case 'machine':
     secret=v.kind==='real'?randomBytes(32).toString('base64url'):undefined;
     target=(await tx.execute<{id:string}>(sql`INSERT INTO machines(name,kind,token_hash,active) VALUES(${v.name},${v.kind},${secret?secretHash(secret):null},false) RETURNING id`)).rows[0].id;
     details={name:v.name,kind:v.kind};break;
    case 'machine_status': {
     const result=await tx.execute(sql`UPDATE machines SET active=${v.active==='true'} WHERE id=${v.id}`);
     if(!result.rowCount)throw new OperationError('Máquina desconhecida.');
     target=v.id;details={active:v.active==='true'};break;
    }
    case 'machine_rotate': {
     secret=randomBytes(32).toString('base64url');
     const result=await tx.execute(sql`UPDATE machines SET token_hash=${secretHash(secret)} WHERE id=${v.id} AND kind='real'`);
     if(!result.rowCount)throw new OperationError('Máquina real desconhecida.');
     target=v.id;break;
    }
   }
   await tx.execute(sql`INSERT INTO audit_log(actor_id,action,target,details) VALUES(${actor.id},${v.op},${target},${JSON.stringify(details)}::jsonb)`);
   return secret;
  });
  revalidatePath('/painel/admin');
  return {message:'Alteração registrada.',token};
 }catch(e){if(e instanceof OperationError)return {error:e.message};console.error('Falha administrativa',e);return {error:'Não foi possível concluir a alteração.'};}
}
