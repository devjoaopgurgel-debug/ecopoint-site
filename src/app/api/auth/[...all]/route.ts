import {auth,mailEnabled,verificationRequired,productionAuthUnavailable} from '@/lib/auth';
import {z} from 'zod';
import {db} from '@/lib/db';
import {sql} from 'drizzle-orm';

export function GET(req:Request){
 if(productionAuthUnavailable)return Response.json({message:'Autenticação temporariamente indisponível.'},{status:503});
 const path=new URL(req.url).pathname;
 if(!/^\/api\/auth\/(verify-email|reset-password\/[^/]+|error)$/.test(path))return new Response(null,{status:404});
 return auth.handler(req);
}
const registration=z.object({name:z.string().trim().min(3).max(120),email:z.email().max(254).transform(v=>v.toLowerCase()),password:z.string().min(10).max(128),confirmPassword:z.string(),accept:z.literal(true)}).refine(v=>v.password===v.confirmPassword);
export async function POST(req:Request){
 if(productionAuthUnavailable)return Response.json({message:'Autenticação temporariamente indisponível.'},{status:503});
 const path=new URL(req.url).pathname;
 if(!['sign-in/email','sign-up/email','sign-out','request-password-reset','reset-password','change-password','change-email','send-verification-email'].some(name=>path==='/api/auth/'+name))return new Response(null,{status:404});
 if(path.endsWith('/sign-up/email')){
  if(verificationRequired&&!mailEnabled)return Response.json({message:'Verificação de e-mail indisponível.'},{status:503});
  const data=registration.safeParse(await req.json().catch(()=>null));
  if(!data.success)return Response.json({message:'Revise os dados, a confirmação de senha e o aceite dos termos.'},{status:400});
  const {name,email,password}=data.data;
  return auth.handler(new Request(req.url,{method:'POST',headers:req.headers,body:JSON.stringify({name,email,password,termsVersion:'2026-11-v1'})}));
 }
 if(path.endsWith('/sign-in/email')){
  const body=z.object({email:z.email().max(254).transform(v=>v.toLowerCase()),password:z.string().max(128),rememberMe:z.boolean().optional()}).safeParse(await req.clone().json().catch(()=>null));
  if(!body.success)return Response.json({message:'Revise o e-mail e a senha.'},{status:400});
  const response=await auth.handler(new Request(req.url,{method:'POST',headers:req.headers,body:JSON.stringify(body.data)}));
  if(response.ok){
   const user=(await db.execute<{blocked:boolean}>(sql`SELECT blocked FROM "user" WHERE email=${body.data.email}`)).rows[0];
   if(user?.blocked){
    const data=await response.json().catch(()=>null);
    if(data?.token)await db.execute(sql`DELETE FROM session WHERE token=${data.token}`);
    return Response.json({message:'Acesso indisponível.'},{status:403});
   }
  }
  return response;
 }
 if((path.endsWith('/request-password-reset')||path.endsWith('/send-verification-email'))&&!mailEnabled)return Response.json({message:'Envio de e-mail ainda não configurado.'},{status:503});
 return auth.handler(req);
}
