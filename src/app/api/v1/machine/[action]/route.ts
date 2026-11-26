import {z} from 'zod';
import {sql} from 'drizzle-orm';
import {db} from '@/lib/db';
import {deposit,identify,machineIdentity,materials,OperationError} from '@/lib/operations';
const body=z.object({sessionId:z.uuid(),operationId:z.uuid(),material:z.enum(materials),weight:z.number().int().min(1).max(100000)}).strict();
const qr=z.object({code:z.string().regex(/^ECO-[A-F0-9]{32}$/)}).strict();
const fault=z.object({eventId:z.uuid(),code:z.string().regex(/^[A-Z][A-Z0-9_]{2,39}$/)}).strict();
const headers={'Cache-Control':'no-store'};
export async function POST(req:Request,{params}:{params:Promise<{action:string}>}){
 try{
  const machine=await machineIdentity(req.headers.get('authorization')?.match(/^Bearer (.+)$/)?.[1]??'');
  if(!machine)return Response.json({error:'Máquina não autorizada.'},{status:401});
  const {action}=await params;
  if(action==='status'){
   const state=(await db.execute<{maintenance:boolean;max_weight:number;review_threshold:number}>(sql`UPDATE machines SET last_contact=now() WHERE id=${machine.id} AND active RETURNING maintenance,max_weight,review_threshold`)).rows[0];
   if(!state)throw new OperationError('Máquina indisponível.',403);
   return Response.json(state,{headers});
  }
  if(Number(req.headers.get('content-length'))>4096)return Response.json({error:'Dados excedem o limite.'},{status:413,headers});
  const data=await req.json().catch(()=>null);
  if(action==='fault'){
   const event=fault.parse(data);
   const result=await db.transaction(async tx=>{
    await tx.execute(sql`UPDATE machines SET last_contact=now() WHERE id=${machine.id}`);
    return (await tx.execute<{code:string}>(sql`INSERT INTO machine_events(machine_id,event_id,code) VALUES(${machine.id},${event.eventId},${event.code})
     ON CONFLICT(machine_id,event_id) DO UPDATE SET event_id=excluded.event_id RETURNING code`)).rows[0];
   });
   if(result.code!==event.code)throw new OperationError('Identificador da falha já utilizado.');
   return Response.json({received:true,eventId:event.eventId},{headers});
  }
  if(action==='identify')return Response.json(await identify(machine.id,qr.parse(data).code),{headers});
  if(action==='deposit')return Response.json(await deposit(machine.id,body.parse(data)),{headers});
  return new Response(null,{status:404});
 }catch(e){
  if(e instanceof OperationError)return Response.json({error:e.message},{status:e.status});
  if(e instanceof z.ZodError)return Response.json({error:'Dados inválidos.'},{status:400});
  console.error('Falha na operação da máquina',e);
  return Response.json({error:'Serviço indisponível.'},{status:503});
 }
}
