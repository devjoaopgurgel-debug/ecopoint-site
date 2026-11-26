import {z} from 'zod';
import {viewer} from '@/lib/viewer';
import {issueCertificate,claimBadge,chooseBadge} from '@/lib/awards';
import {OperationError} from '@/lib/operations';
const action=z.discriminatedUnion('op',[
 z.object({op:z.literal('certificate'),name:z.string().max(240),confirm:z.literal(true),replace:z.uuid().nullable()}),
 z.object({op:z.literal('claim'),id:z.string().min(2).max(60)}),
 z.object({op:z.literal('select'),id:z.string().min(2).max(60).nullable()})
]);
export async function POST(request:Request){
 const expected=new URL(process.env.BETTER_AUTH_URL||request.url).origin;
 if(request.headers.get('origin')!==expected||!request.headers.get('content-type')?.startsWith('application/json'))return Response.json({error:'Origem inválida.'},{status:403});
 const user=await viewer();
 if(!user)return Response.json({error:'Sessão necessária.'},{status:401});
 try{
  const input=action.parse(await request.json());
  if(input.op==='certificate')return Response.json(await issueCertificate(user.id,input.name,input.replace));
  if(input.op==='claim')return Response.json(await claimBadge(user.id,input.id));
  await chooseBadge(user.id,input.id);
  return Response.json({ok:true});
 }catch(e){
  if(e instanceof OperationError)return Response.json({error:e.message},{status:e.status});
  if(e instanceof z.ZodError||e instanceof SyntaxError)return Response.json({error:'Confira os dados e confirme a operação.'},{status:400});
  console.error('Falha ao processar conquista.',e);
  return Response.json({error:'Não foi possível concluir a operação.'},{status:503});
 }
}
