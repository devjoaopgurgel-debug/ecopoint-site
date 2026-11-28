import {sql} from 'drizzle-orm';
import {z} from 'zod';
import {db} from './db';
import {OperationError} from './operations';
import {nameFitsCertificate} from './certificate-pdf';
import {signedCertificates} from './environment';

export const edition='2026-feira';
export const demoEdition='2026-virtual';
export const certificateName=z.string().max(240).refine(v=>!/[\p{C}\r\n]/u.test(v))
 .transform(v=>v.normalize('NFC').trim().replace(/\s+/gu,' '))
 .pipe(z.string().min(2).max(120).regex(/^[\p{L}\p{M}]+(?:[ '\u2019-][\p{L}\p{M}]+)*$/u));
export type Certificate={id:string;name:string;created_at:Date;status:string;signed:boolean;edition?:string};
export async function issueCertificate(user:string,name:string,replaceId:string|null,certificateEdition:typeof edition|typeof demoEdition=edition){
 return db.transaction(async tx=>{
  const parsed=certificateName.safeParse(name);
  if(!parsed.success)throw new OperationError('Confira o nome. Use letras, espaços, hífen ou apóstrofo.',400);
  if(!await nameFitsCertificate(parsed.data))throw new OperationError('Há caracteres que a fonte do certificado não consegue imprimir.',400);
  if(!(await tx.execute(sql`SELECT id FROM "user" WHERE id=${user} AND NOT blocked FOR UPDATE`)).rowCount)throw new OperationError('Conta indisponível.',403);
  const current=(await tx.execute<Certificate>(sql`SELECT * FROM certificates WHERE user_id=${user} AND edition=${certificateEdition} AND status='active'`)).rows[0];
  if(current&&(current.name===parsed.data&&current.signed===signedCertificates||!replaceId))return current;
  if(replaceId&&current?.id!==replaceId)throw new OperationError('O certificado foi atualizado. Recarregue a página.');
  if(!current&&(await tx.execute(sql`SELECT id FROM certificates WHERE user_id=${user} AND edition=${certificateEdition} AND status='revoked'`)).rowCount)throw new OperationError('A emissão desta edição foi revogada. Procure a equipe.',403);
  const enabled=(await tx.execute<{active:boolean}>(sql`SELECT active FROM certificate_settings WHERE id=true FOR SHARE`)).rows[0]?.active;
  if(!enabled)throw new OperationError('A emissão está temporariamente indisponível.',403);
  if(current)await tx.execute(sql`UPDATE certificates SET status='superseded',reason='Correção solicitada pelo titular',decision_at=now() WHERE id=${current.id}`);
  return (await tx.execute<Certificate>(sql`INSERT INTO certificates(user_id,edition,name,signed,corrected_from)
   VALUES(${user},${certificateEdition},${parsed.data},${signedCertificates},${current?.id??null}) RETURNING *`)).rows[0];
 });
}
export async function claimBadge(user:string,id:string){
 return db.transaction(async tx=>{
  const badge=(await tx.execute<{active:boolean}>(sql`SELECT active FROM badges WHERE id=${id} FOR SHARE`)).rows[0];
  if(!badge?.active)throw new OperationError('Selo indisponível.',404);
  await tx.execute(sql`INSERT INTO badge_claims(user_id,badge_id) VALUES(${user},${id}) ON CONFLICT DO NOTHING`);
  return (await tx.execute<{claimed_at:Date}>(sql`SELECT claimed_at FROM badge_claims WHERE user_id=${user} AND badge_id=${id}`)).rows[0];
 });
}
export async function chooseBadge(user:string,id:string|null){
 if(!id){await db.execute(sql`DELETE FROM profile_badges WHERE user_id=${user}`);return;}
 const result=await db.execute(sql`INSERT INTO profile_badges(user_id,badge_id) SELECT user_id,badge_id FROM badge_claims
  WHERE user_id=${user} AND badge_id=${id} ON CONFLICT(user_id) DO UPDATE SET badge_id=excluded.badge_id RETURNING badge_id`);
 if(!result.rowCount)throw new OperationError('Desbloqueie o selo primeiro.',403);
}
