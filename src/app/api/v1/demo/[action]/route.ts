import {z} from 'zod';
import {sql} from 'drizzle-orm';
import {demoDb} from '@/lib/demo-db';
import {finishDemo,startDemo,materials,secretMatches,OperationError} from '@/lib/operations';
import {demoOperation,validFair} from '@/lib/fair';
import {db} from '@/lib/db';
import {onlineDemoEnabled,onlineDemoOperation} from '@/lib/online-demo';
const authorized=(req:Request)=>{
 const provided=req.headers.get('authorization')?.match(/^Bearer ([A-Za-z0-9_-]{40,128})$/)?.[1];
 const token=process.env.DEMO_API_TOKEN;
 return Boolean(provided&&token&&token.length>=40&&secretMatches(provided,token));
};
const denied=()=>Response.json({error:'Integração não autorizada.'},{status:401,headers});
const headers={'Cache-Control':'no-store'};
export async function GET(req:Request,{params}:{params:Promise<{action:string}>}){
 if(!authorized(req))return denied();
 if((await params).action==='status'){
  try{
   if(onlineDemoEnabled) return Response.json(await onlineDemoOperation('status',{}),{headers});
   await db.transaction(tx=>validFair(tx));
   return Response.json({mode:'fair'},{headers});
  }catch(error){return failure(error);}
 }
 if((await params).action==='user')return Response.json({alias:'visitante-teste',name:'Visitante de teste',origin:'demo'},{headers});
 if((await params).action!=='result')return new Response(null,{status:404});
 const id=z.uuid().safeParse(new URL(req.url).searchParams.get('id'));
 if(!id.success)return Response.json({error:'Identificador inválido.'},{status:400});
 if(onlineDemoEnabled){
  try{return Response.json(await onlineDemoOperation('result',{id:id.data}),{headers});}
  catch(error){return failure(error);}
 }
 if(!process.env.DEMO_DATABASE_URL)return Response.json({error:'Banco de demonstração indisponível.'},{status:503,headers});
 const result=(await demoDb().execute(sql`SELECT id,material,status,simulated_grams,simulated_points FROM demo.operations WHERE id=${id.data}`)).rows[0];
 return result?Response.json({...result,origin:'demo',realCredits:0},{headers}):new Response(null,{status:404});
}
export async function POST(req:Request,{params}:{params:Promise<{action:string}>}){
 if(!authorized(req))return denied();
 try{
  if(Number(req.headers.get('content-length'))>4096)return Response.json({error:'Dados excedem o limite.'},{status:413,headers});
  const reader=req.body?.getReader();
  const chunks:Uint8Array[]=[];
  let size=0;
  if(reader){
   for(;;){
    const {done,value}=await reader.read();
    if(done)break;
    size+=value.byteLength;
    if(size>4096){void reader.cancel().catch(()=>{});return Response.json({error:'Dados excedem o limite.'},{status:413,headers});}
    chunks.push(value);
   }
  }
  let data:unknown;
  try{data=JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{data=null;}
  const {action}=await params;
  if(onlineDemoEnabled&&['fair-identify','fair-start','fair-complete','fair-cancel','start','complete'].includes(action))
   return Response.json(await onlineDemoOperation(action,data),{headers});
  if(['fair-identify','fair-start','fair-complete','fair-cancel'].includes(action))return Response.json(await demoOperation(action,data),{headers});
  if(action==='start'){const x=z.object({requestId:z.uuid(),material:z.enum(materials)}).strict().parse(data);return Response.json(await startDemo(x.material,x.requestId),{headers});}
  if(action==='complete')return Response.json(await finishDemo(z.object({id:z.uuid()}).strict().parse(data).id),{headers});
  return new Response(null,{status:404});
 }catch(error){return failure(error);}
}
function failure(error:unknown){
 if(error instanceof OperationError)return Response.json({error:error.message},{status:error.status,headers});
 if(error instanceof z.ZodError)return Response.json({error:'Dados inválidos.'},{status:400,headers});
 console.error('Falha na integração demonstrativa.');
 return Response.json({error:'Serviço indisponível.'},{status:503,headers});
}
