import {headers} from 'next/headers';
import {redirect,notFound} from 'next/navigation';
import {sql} from 'drizzle-orm';
import {auth,verificationRequired,productionAuthUnavailable} from './auth';
import {db} from './db';

export async function viewer(){
 if(productionAuthUnavailable)return null;
 const session=await auth.api.getSession({headers:await headers()});
 if(!session||(verificationRequired&&!session.user.emailVerified))return null;
 const result=await db.execute<{id:string;name:string;email:string;role:string;image:string|null;createdAt:Date;newsletter:boolean;deletion_requested_at:Date|null;deletion_decision:string|null}>(sql`
  SELECT id,name,email,role,image,"createdAt",newsletter,deletion_requested_at,deletion_decision FROM "user" WHERE id=${session.user.id} AND NOT blocked
 `);
 return result.rows[0]??null;
}
export async function requireUser(){const user=await viewer();if(!user)redirect('/');return user;}
export async function requireAdmin(){const user=await requireUser();if(user.role!=='admin')notFound();return user;}
