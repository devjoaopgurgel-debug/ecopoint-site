import {DemoSection} from '../demo-section';
import {sql} from 'drizzle-orm';
import {z} from 'zod';
import {db} from '@/lib/db';
import {requireUser} from '@/lib/viewer';
import {materials} from '@/lib/operations';
import {pointsFor} from '@/lib/conversion';
import {RecordTable} from '../record-table';
import {PageHead,Metric,Empty,date,number,status} from '../ui';
import {DateInputs,dateWhere,Pagination,pageSize,period} from '../filters';

const origins=['deposit','redemption','adjustment','refund'] as const;
const fields=z.object({...period,kind:z.enum(origins).optional().catch(undefined),material:z.enum(materials).optional().catch(undefined),weight:z.coerce.number().int().min(1).max(100000).optional().catch(undefined)});
export default async function Points({searchParams}:{searchParams:Promise<Record<string,string>>}){
 const user=await requireUser(),params=await searchParams,f=fields.parse(params);
 const virtual=z.coerce.number().int().min(1).max(1000000).catch(1).parse(params.virtual);
 const [summary,entries,rules]=await Promise.all([
  db.execute<{balance:string;gained:string;spent:string}>(sql`SELECT COALESCE((SELECT balance FROM point_wallets WHERE user_id=${user.id}),0) balance,COALESCE(sum(amount) FILTER (WHERE amount>0),0) gained,COALESCE(-sum(amount) FILTER (WHERE amount<0),0) spent FROM point_entries WHERE user_id=${user.id}`),
  db.execute<{id:string;amount:number;origin:string;reason:string;status:string;created_at:Date}>(sql`SELECT * FROM point_entries WHERE user_id=${user.id} ${f.kind?sql`AND origin=${f.kind}`:sql``} ${dateWhere(sql`created_at`,f)} ORDER BY created_at DESC,id DESC LIMIT ${pageSize+1} OFFSET ${(f.page-1)*pageSize}`),
  db.execute<{material:string;grams_per_point:number}>(sql`SELECT * FROM point_rules ORDER BY material`)
 ]);
 const t=summary.rows[0],rule=rules.rows.find(x=>x.material===f.material);
 return <><PageHead title="Meus pontos" description="Saldo e extrato de movimentações confirmadas."/>
 <DemoSection user={user} section="pontos" page={virtual}/><section className="cards"><Metric label="Saldo real disponível" value={number(t.balance)+' pts'} dark/><Metric label="Recebidos" value={number(t.gained)+' pts'}/><Metric label="Utilizados" value={number(t.spent)+' pts'}/></section>
 <section className="panel"><h2>Calculadora de pontos</h2><form className="filters"><label>Material<select name="material" defaultValue={f.material??'PET'}>{materials.map(m=><option key={m}>{m}</option>)}</select></label><label>Peso estimado (g)<input name="weight" type="number" min={1} max={100000} step={1} defaultValue={f.weight} required/></label><button>Calcular</button></form>
 {rule&&f.weight&&<p className="notice" role="status">Estimativa de {pointsFor(f.weight,rule.grams_per_point)} pontos · 1 ponto a cada {rule.grams_per_point} g. O saldo permanece igual.</p>}</section>
 <section className="panel"><h2>Extrato real</h2><form className="filters"><DateInputs f={f}/><label>Tipo<select name="kind" defaultValue={f.kind??''}><option value="">Todos</option>{origins.map(x=><option key={x} value={x}>{status(x)}</option>)}</select></label><button>Filtrar</button></form>
 {entries.rows.length?<RecordTable columns={['Origem','Descrição','Data','Status','Pontos']} rows={entries.rows.slice(0,pageSize).map(x=>[status(x.origin),x.reason,date(x.created_at),<span className="pill">{status(x.status)}</span>,<strong>{x.amount>0?'+':''}{x.amount} pts</strong>])}/>:<Empty>Nenhuma movimentação para estes filtros.</Empty>}
 <Pagination f={f} more={entries.rows.length>pageSize}/></section></>;
}
