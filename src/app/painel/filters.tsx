import Link from 'next/link';
import {sql} from 'drizzle-orm';
import {z} from 'zod';

export const period={from:z.iso.date().optional().catch(undefined),to:z.iso.date().optional().catch(undefined),page:z.coerce.number().int().min(1).max(10000).catch(1)};
export const pageSize=20;
export function dateWhere(column:ReturnType<typeof sql>,f:{from?:string;to?:string}){
 return sql`${f.from?sql`AND ${column}>=((${f.from}::date)::timestamp AT TIME ZONE 'America/Fortaleza')`:sql``}
 ${f.to?sql`AND ${column}<((${f.to}::date+1)::timestamp AT TIME ZONE 'America/Fortaleza')`:sql``}`;
}
export function DateInputs({f}:{f:{from?:string;to?:string}}){
 return <><label>De<input type="date" name="from" defaultValue={f.from}/></label><label>Até<input type="date" name="to" defaultValue={f.to}/></label></>;
}
export function Pagination({f,more}:{f:Record<string,unknown>&{page:number};more:boolean}){
 const link=(page:number)=>'?'+new URLSearchParams(Object.fromEntries(Object.entries<unknown>({...f,page}).filter(([,v])=>v!==undefined&&v!=='').map(([k,v])=>[k,String(v)])));
 if(!more&&f.page===1)return null;
 return <nav className="award-actions" aria-label="Paginação">{f.page>1&&<Link className="button secondary" href={link(f.page-1)}>Anterior</Link>}<small>Página {f.page}</small>{more&&<Link className="button secondary" href={link(f.page+1)}>Próxima</Link>}</nav>;
}
