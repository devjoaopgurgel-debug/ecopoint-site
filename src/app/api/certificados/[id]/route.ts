import {sql} from 'drizzle-orm';
import {z} from 'zod';
import {db} from '@/lib/db';
import {viewer} from '@/lib/viewer';
import {type Certificate} from '@/lib/awards';
import {certificatePdf} from '@/lib/certificate-pdf';

export const runtime='nodejs';
export async function GET(request:Request,{params}:{params:Promise<{id:string}>}){
 const user=await viewer();
 if(!user)return new Response('Sessão necessária.',{status:401});
 const id=z.uuid().safeParse((await params).id);
 if(!id.success)return new Response('Certificado indisponível.',{status:404});
 const certificate=(await db.execute<Certificate>(sql`SELECT * FROM certificates WHERE id=${id.data} AND user_id=${user.id} AND status='active'`)).rows[0];
 if(!certificate)return new Response('Certificado indisponível.',{status:404});
 try{
  const pdf=await certificatePdf(certificate);
  const mode=new URL(request.url).searchParams.has('download')?'attachment':'inline';
  return new Response(Buffer.from(pdf),{headers:{'Content-Type':'application/pdf','Content-Disposition':mode+'; filename="ECOPOINT-certificado.pdf"','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
 }catch(error){
  console.error('Não foi possível gerar o PDF do ECOPOINT.',error);
  return new Response('A geração do certificado está indisponível.',{status:503});
 }
}
