import Link from 'next/link';
import {sql} from 'drizzle-orm';
import {db} from '@/lib/db';
import {demoEdition,type Certificate} from '@/lib/awards';
import {demoWallet} from '@/lib/demo-wallet';
import {onlineDemoEnabled} from '@/lib/online-demo';
import {RefreshSimulations} from './historico/refresh';
import {BadgeMark} from './recompensas/badge-mark';
import {CertificateForm} from './recompensas/controls';
import {DemoClaim} from './recompensas/demo-claim';
import {date,number,Metric,Empty} from './ui';

type Section='painel'|'perfil'|'pontos'|'recompensas';
export async function DemoSection({user,section,page=1}:{user:{id:string;name:string};section:Section;page?:number}){
 if(!onlineDemoEnabled)return null;
 const wallet=await demoWallet(user.id,page).catch(()=>null);
 if(!wallet)return <section className="panel"><h2>Carteira demonstrativa</h2><p role="status">A carteira está temporariamente indisponível.</p><RefreshSimulations history={false}/></section>;
 const w=wallet,earnedBadges=w.badges.filter(b=>Number(b.value)>=b.goal);
 const next=w.badges.find(b=>Number(b.value)<b.goal);
 return <section className="panel" id="carteira-virtual"><div className="section-head"><div><small>Máquina virtual</small><h2>Carteira demonstrativa</h2></div><RefreshSimulations history={false}/></div>
 <div className="cards"><Metric dark label="Saldo demonstrativo" value={number(w.balance)+' pts'}/><Metric label="Pontos conquistados" value={number(w.earned)}/><Metric label="Pontos utilizados" value={number(w.spent)}/></div>
 <p>{number(w.cycles)} reciclagens simuladas · {number(w.grams)} g virtuais</p>
 {(section==='painel'||section==='perfil')&&<><p>PET: {w.pet} · Metal: {w.metal} · Papel: {w.paper}</p><h3>Conquistas demonstrativas</h3>
 <p>{earnedBadges.length} de 8 selos · {next?'Próximo: '+next.label+' ('+next.value+'/'+next.goal+' '+next.unit+')':w.cycles?'Coleção completa':'Primeiro selo após uma reciclagem'}</p>
 {section==='painel'&&<Link href="/painel/recompensas#carteira-virtual">Recompensas disponíveis ({w.rewards.filter(r=>!r.claimed_at&&r.cost<=w.balance).length})</Link>}</>}
 {(section==='perfil'||section==='recompensas')&&<ul className="rows">{w.badges.map(b=><li key={b.code}><span className="award-actions"><BadgeMark id={b.code}/><b>{b.label}</b></span><span>{Number(b.value)>=b.goal?'Desbloqueado':b.value+' / '+b.goal+' '+b.unit}</span></li>)}</ul>}
 {(section==='painel'||section==='pontos')&&<><h3>{section==='painel'?'Atividade virtual recente':'Extrato demonstrativo'}</h3>
 {w.ledger.length?<ul className="rows">{w.ledger.slice(0,section==='painel'?3:20).map(e=><li key={e.id}><span><b>{e.grams===null?'Resgate digital':'Reciclagem 3D'} · {e.label}</b><br/><small>{date(e.time)}{e.grams!==null?' · '+e.grams+' g':''}</small></span><strong>{e.amount>0?'+':''}{e.amount} pts</strong></li>)}</ul>:<Empty>Nenhuma movimentação demonstrativa nesta página.</Empty>}
 {section==='painel'?<Link href="/painel/pontos#carteira-virtual">Consultar extrato demonstrativo</Link>:<div className="award-actions">{page>1&&<Link href={'?virtual='+String(page-1)+'#carteira-virtual'}>Anterior</Link>}{w.more&&<Link href={'?virtual='+String(page+1)+'#carteira-virtual'}>Próxima</Link>}</div>}</>}
 {section==='recompensas'&&<><h3>Recompensas demonstrativas</h3><p>Cartões digitais colecionáveis da feira, sem entrega de produto físico.</p><div className="reward-grid">{w.rewards.map(r=><article key={r.code} className="card reward-card"><BadgeMark id={r.code}/><h3>{r.name}</h3><p>{r.cost} pontos demonstrativos</p>{r.claimed_at?<strong>Resgate confirmado</strong>:<DemoClaim code={r.code} name={r.name} cost={r.cost} available={w.balance}/>}</article>)}</div>
 <h3>Meus resgates demonstrativos</h3>{w.rewards.some(r=>r.claimed_at)?<ul className="rows">{w.rewards.filter(r=>r.claimed_at).map(r=><li key={r.code}><b>{r.name}</b><span>{date(r.claimed_at)} · {r.cost} pts</span></li>)}</ul>:<Empty>Você ainda não resgatou cartões digitais.</Empty>}
 <VirtualCertificate user={user} eligible={w.cycles>0}/></>}
 </section>;
}
async function VirtualCertificate({user,eligible}:{user:{id:string;name:string};eligible:boolean}){
 const result=await db.execute<Certificate & {enabled:boolean}>(sql`SELECT s.active AS enabled,c.* FROM certificate_settings s
 LEFT JOIN LATERAL (SELECT * FROM certificates WHERE edition=${demoEdition} AND user_id=${user.id} ORDER BY created_at DESC LIMIT 1) c ON true WHERE s.id=true`);
 const c=result.rows[0];
 return <><h3>Certificado de participação virtual</h3>{c?.status==='active'&&<div className="award-actions"><a className="button secondary" href={'/api/certificados/'+c.id} target="_blank" rel="noopener">Ver certificado demonstrativo</a><a href={'/api/certificados/'+c.id+'?download=1'}>Baixar certificado demonstrativo</a></div>}
 {eligible&&c?.enabled&&c.status!=='revoked'?<CertificateForm virtual name={c.name??user.name} id={c.id??undefined}/>:<p>{eligible?'Emissão temporariamente indisponível.':'Conclua sua primeira reciclagem virtual para emitir o PDF.'}</p>}</>;
}
