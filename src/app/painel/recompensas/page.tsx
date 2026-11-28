import {DemoSection} from '../demo-section';
import {sql} from 'drizzle-orm';
import {BadgeMark} from './badge-mark';
import {db} from '@/lib/db';
import {requireUser} from '@/lib/viewer';
import {edition,type Certificate} from '@/lib/awards';
import {PageHead,date,status,Empty} from '../ui';
import {AwardControl,CertificateForm} from './controls';

export default async function Rewards(){
 const user=await requireUser();
 const [settings,certificates,badges,orders,profile]=await Promise.all([
  db.execute<{active:boolean}>(sql`SELECT active FROM certificate_settings`),
  db.execute<Certificate>(sql`SELECT * FROM certificates WHERE user_id=${user.id} AND edition=${edition} ORDER BY created_at DESC`),
  db.execute<{id:string;name:string;description:string;active:boolean;claimed_at:Date|null}>(sql`SELECT b.*,c.claimed_at FROM badges b LEFT JOIN badge_claims c ON c.badge_id=b.id AND c.user_id=${user.id} WHERE b.active OR c.user_id IS NOT NULL ORDER BY b.name`),
  db.execute<{id:string;reward_name:string;status:string;cost:number;created_at:Date}>(sql`SELECT * FROM redemptions WHERE user_id=${user.id} ORDER BY created_at DESC LIMIT 100`),
  db.execute<{badge_id:string}>(sql`SELECT badge_id FROM profile_badges WHERE user_id=${user.id}`)
 ]);
 const active=certificates.rows.find(c=>c.status==='active');
 const revoked=certificates.rows.some(c=>c.status==='revoked')&&!active;
 const owned=badges.rows.filter(b=>b.claimed_at);
 return <><PageHead title="Recompensas" description="Certificado de participação e selos digitais da ECOPOINT."/>
 <DemoSection user={user} section="recompensas"/><section className="panel certificate-card"><div><h2>Certificado de participação</h2><p>Emissão gratuita, sem débito no saldo.</p>
 {active&&<p><strong>{active.name}</strong><br/><small>Emitido em {date(active.created_at)}{active.signed?'':' · versão demonstrativa sem assinaturas'}</small><br/><small className="code">Código {active.id}</small></p>}
 {revoked&&<p role="status">A emissão desta edição foi revogada. Procure a equipe.</p>}
 <div className="award-actions">
 {active&&<><a className="button secondary" href={'/api/certificados/'+active.id} target="_blank" rel="noopener">Visualizar PDF</a><a className="button secondary" href={'/api/certificados/'+active.id+'?download=1'}>Baixar PDF</a></>}
 {settings.rows[0]?.active&&!revoked&&<CertificateForm name={active?.name??user.name} id={active?.id}/>}
 </div></div><img src="/brand/certificate-preview.png" width={760} height={507} alt="Prévia do certificado de participação ECOPOINT"/></section>
 <section className="panel"><h2>Coleção de selos</h2><div className="reward-grid">{badges.rows.map(b=>{
  return <article className="card reward-card" key={b.id}><BadgeMark id={b.id}/><h3>{b.name}</h3><p>{b.description}</p>
  {b.claimed_at?<small>Desbloqueado em {date(b.claimed_at)}</small>:<AwardControl label="Desbloquear · grátis" payload={{op:'claim',id:b.id}}/>}</article>;
 })}</div></section>
 <section className="panel"><h2>Minhas conquistas</h2>{active&&<p>Certificado de participação emitido em {date(active.created_at)}.</p>}
 {owned.length?<ul className="rows">{owned.map(b=><li key={b.id}><span><b>{b.name}</b><br/><small>{date(b.claimed_at)}</small></span>{profile.rows[0]?.badge_id===b.id?<span className="pill">Em destaque no perfil</span>:<AwardControl label="Destacar no perfil" payload={{op:'select',id:b.id}}/>}</li>)}</ul>:<Empty>Seus selos aparecerão aqui após o desbloqueio.</Empty>}
 {orders.rows.length>0&&<details><summary>Histórico de recompensas antigas</summary><ul className="rows">{orders.rows.map(x=><li key={x.id}><span>{x.reward_name}<br/><small>{date(x.created_at)} · {x.cost} pts</small></span><span className="pill">{status(x.status)}</span></li>)}</ul></details>}</section></>;
}
