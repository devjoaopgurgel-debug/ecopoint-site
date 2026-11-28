import {sql} from 'drizzle-orm';
import {z} from 'zod';
import {db} from '@/lib/db';
import {materials} from '@/lib/operations';
import {requireUser} from '@/lib/viewer';
import {RecordTable} from '../record-table';
import {PageHead,Empty,date,status,number} from '../ui';
import {DateInputs,dateWhere,Pagination,pageSize,period} from '../filters';
import {BottleWine, Layers, Package} from 'lucide-react';
import {onlineDemoEnabled,personalSimulations} from '@/lib/online-demo';
import {RefreshSimulations} from './refresh';
const states:Record<string,string>={completed:'Registrada',cancelled:'Cancelada',started:'Iniciada',expired:'Expirada'};
async function Simulations({subject}:{subject:string}){
 const rows=await personalSimulations(subject).catch(()=>null);
 return <section id="simulacoes" className="panel"><div className="section-head"><h2>Simulações ECOPOINT</h2><RefreshSimulations/></div><p>Últimas 30 operações da máquina virtual. Os créditos concluídos aparecem na carteira demonstrativa.</p>
  {rows===null?<p role="status">O histórico demonstrativo está temporariamente indisponível.</p>:rows.length?
   <RecordTable columns={['Material','Massa simulada','Pontos simulados','Resultado','Data','Operação']} rows={rows.map(row=>[row.material,row.weight+' g',row.points,states[row.state],date(row.time),row.id])}/>:
   <Empty>Você ainda não tem simulações vinculadas ao seu QR Code.</Empty>}</section>;
}
const filter=z.object({...period,material:z.enum(materials).optional().catch(undefined),status:z.enum(['confirmed','review','rejected','cancelled']).optional().catch(undefined)});
export default async function History({searchParams}:{searchParams:Promise<Record<string,string>>}){
 const user=await requireUser();const f=filter.parse(await searchParams);
 const rows=(await db.execute<{id:string;operation_id:string;review_reason:string|null;material:string;name:string;weight:number;points:number;status:string;origin:string;created_at:Date}>(sql`
  SELECT d.*,m.name FROM deposits d JOIN machines m ON m.id=d.machine_id WHERE d.user_id=${user.id}
  ${f.material?sql`AND material=${f.material}`:sql``} ${f.status?sql`AND status=${f.status}`:sql``}
  ${dateWhere(sql`d.created_at`,f)}
  ORDER BY d.created_at DESC,d.id DESC LIMIT ${pageSize+1} OFFSET ${(f.page-1)*pageSize}`)).rows;
 return <><PageHead title="Histórico de reciclagem" description={onlineDemoEnabled?"Consulte os depósitos e as simulações registradas com seu código.":"Consulte detalhes dos seus depósitos."}/>{onlineDemoEnabled&&<a href="#simulacoes">Ver simulações da máquina 3D</a>}<section className="panel"><form className="filters"><DateInputs f={f}/><label>Material<select defaultValue={f.material??''} name="material"><option value="">Todos</option>{materials.map(x=><option key={x}>{x}</option>)}</select></label><label>Status<select defaultValue={f.status??''} name="status"><option value="">Todos</option><option value="confirmed">Confirmado</option><option value="review">Aguardando revisão</option><option value="rejected">Rejeitado</option><option value="cancelled">Cancelado</option></select></label><button>Filtrar</button></form></section><section className="panel"><h2>Depósitos</h2>{rows.length?<RecordTable columns={['Material','Peso','Data','Status','Origem','Operação']} rows={rows.slice(0,pageSize).map(x=>[
  <strong className="material-name">{x.material==='PET'?<BottleWine aria-hidden size={18}/>:x.material==='PAPEL'?<Layers aria-hidden size={18}/>:<Package aria-hidden size={18}/>} {x.material}</strong>,number(x.weight)+' g',date(x.created_at),<span className="pill">{status(x.status)}</span>,status(x.origin),
  <details className="row-detail"><summary>Detalhes</summary><p>Máquina: {x.name}</p><p>Pontos: {x.points} · Origem: {status(x.origin)}</p>{x.review_reason&&<p>Revisão: {x.review_reason}</p>}<small className="code">Operação {x.operation_id}</small></details>
 ])}/>:<Empty>Nenhum depósito encontrado para estes filtros.</Empty>}<Pagination f={f} more={rows.length>pageSize}/></section>{onlineDemoEnabled&&<Simulations subject={user.id}/>}</>;
}
