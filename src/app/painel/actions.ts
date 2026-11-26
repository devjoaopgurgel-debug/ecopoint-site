'use server';
import {z} from 'zod';
import {sql} from 'drizzle-orm';
import {redirect} from 'next/navigation';
import {db} from '@/lib/db';
import {requireUser} from '@/lib/viewer';
import {randomBytes} from 'node:crypto';

function complete(path:string,message:string,error=false):never{
 redirect(path+'?'+(error?'erro':'aviso')+'='+encodeURIComponent(message));
}
export async function rotateQR(data:FormData){
 const user=await requireUser();
 if(!data.has('confirm'))complete('/painel/qr','Confirme a substituição.',true);
 const code='ECO-'+randomBytes(16).toString('hex').toUpperCase();
 await db.execute(sql`INSERT INTO qr_identifier(user_id,code) VALUES(${user.id},${code})
  ON CONFLICT(user_id) DO UPDATE SET code=excluded.code`);
 complete('/painel/qr','Código substituído. Use somente o novo QR Code.');
}
const image=z.union([z.url({protocol:/^https$/}).max(700),z.literal('')]);
export async function updateProfile(data:FormData){
 const user=await requireUser();
 const parsed=z.object({name:z.string().trim().min(3).max(120),image}).safeParse({name:data.get('name'),image:data.get('image')});
 if(!parsed.success)complete('/painel/perfil','Revise o nome e o endereço HTTPS da foto.',true);
 await db.execute(sql`UPDATE "user" SET name=${parsed.data.name},image=${parsed.data.image||null},newsletter=${data.has('newsletter')},"updatedAt"=now() WHERE id=${user.id}`);
 complete('/painel/perfil','Perfil atualizado.');
}
export async function requestDeletion(data:FormData){
 const user=await requireUser();
 if(!data.has('confirm'))complete('/painel/perfil','Confirme a solicitação.',true);
 await db.execute(sql`UPDATE "user" SET deletion_requested_at=coalesce(deletion_requested_at,now()) WHERE deletion_decision IS NULL AND id=${user.id}`);
 complete('/painel/perfil','Solicitação registrada para revisão.');
}
