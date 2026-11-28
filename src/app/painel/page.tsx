import {DemoSection} from './demo-section';
import Link from 'next/link';
import {onlineDemoEnabled} from '@/lib/online-demo';
import {QrCode} from 'lucide-react';
import {sql} from 'drizzle-orm';
import {db} from '@/lib/db';
import {requireUser} from '@/lib/viewer';
import {PageHead,Empty,date,number,status} from './ui';
export default async function Dashboard(){
 const user=await requireUser();
 const [totals,recent,byMaterial,awards]=await Promise.all([
  db.execute<{balance:string;earned:string;weight:string;count:string;last:Date|null}>(sql`
   SELECT COALESCE((SELECT balance FROM point_wallets WHERE user_id=${user.id}),0) balance,
   COALESCE((SELECT sum(amount) FROM point_entries WHERE user_id=${user.id} AND amount>0),0) earned,
   COALESCE(sum(weight) FILTER(WHERE status='confirmed'),0) weight,
   count(*) count,max(created_at) FILTER(WHERE status='confirmed') last FROM deposits WHERE user_id=${user.id}`),
  db.execute<{id:string;material:string;weight:number;points:number;created_at:Date;status:string;origin:string}>(sql`SELECT id,material,weight,points,created_at,status,origin FROM deposits WHERE user_id=${user.id} ORDER BY created_at DESC LIMIT 5`),
  db.execute<{material:string;weight:string}>(sql`SELECT material,sum(weight) weight FROM deposits WHERE user_id=${user.id} AND status='confirmed' GROUP BY material ORDER BY material`),
  db.execute<{certs:string;badges:string}>(sql`SELECT (SELECT count(*) FROM certificates WHERE user_id=${user.id} AND status='active') certs,(SELECT count(*) FROM badge_claims WHERE user_id=${user.id}) badges`)
 ]);
 const t=totals.rows[0],max=Math.max(1,...byMaterial.rows.map(row=>Number(row.weight)));
 return <><PageHead title={'Olá, '+user.name.split(' ')[0]} description="Acompanhe seu saldo e a atividade de reciclagem."/><DemoSection user={user} section="painel"/><div className="dashboard-overview">
   <section className="balance-block" aria-label="Resumo">
    <span>Saldo de pontos reais</span><strong>{number(t.balance)} <small>pts</small></strong>
    <dl><div><dt>Pontos recebidos</dt><dd>{number(t.earned)} pts</dd></div><div><dt>Peso confirmado</dt><dd>{number(Number(t.weight)/1000)} kg</dd></div><div><dt>Depósitos</dt><dd>{number(t.count)}</dd></div></dl>
   </section>
   <section className="qr-shortcut"><QrCode size={25} aria-hidden/><h2>Seu QR Code</h2><p>Use o código para se identificar na máquina.</p><div><Link className="button" href="/painel/qr">Abrir meu QR Code</Link></div></section>
  </div>
 <section className="panel"><div className="section-head"><div><h2>Depósitos recentes</h2><small>Última reciclagem: {date(t.last)}</small></div><Link href="/painel/historico">Ver histórico</Link></div>{recent.rows.length?<ul className="rows">{recent.rows.map(x=><li key={x.id}><b>{x.material} · {number(x.weight)} g</b><span>{date(x.created_at)} · {status(x.status)} · {status(x.origin)} · +{x.points} pts</span></li>)}</ul>:<Empty>Você ainda não tem depósitos registrados.</Empty>}{onlineDemoEnabled&&<Link href="/painel/historico#simulacoes">Ver minhas simulações da máquina 3D</Link>}</section>
 <div className="dashboard-overview"><section className="panel"><h2>Materiais por peso</h2>{byMaterial.rows.length?<ul className="rows">{byMaterial.rows.map(row=><li key={row.material}><span>{row.material}</span><meter min={0} max={max} value={Number(row.weight)} aria-label={row.material}/><b>{number(row.weight)} g</b></li>)}</ul>:<Empty>Assim que houver depósitos confirmados, o peso aparecerá aqui.</Empty>}</section>
 <section className="panel"><h2>Conquistas</h2><p>{awards.rows[0].certs} certificado(s) · {awards.rows[0].badges} selo(s)</p><Link href="/painel/recompensas">Abrir minhas conquistas</Link></section></div></>;
}
