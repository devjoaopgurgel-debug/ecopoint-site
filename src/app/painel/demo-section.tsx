import Link from 'next/link';
import {demoWallet} from '@/lib/demo-wallet';
import {onlineDemoEnabled} from '@/lib/online-demo';
import {RefreshSimulations} from './historico/refresh';
import {BadgeMark} from './recompensas/badge-mark';
import {date,number,Metric,Empty} from './ui';

type Section='painel'|'perfil'|'pontos';
export async function DemoSection({user,section,page=1}:{user:{id:string;name:string};section:Section;page?:number}){
 if(!onlineDemoEnabled)return null;
 const wallet=await demoWallet(user.id,page).catch(()=>null);
 if(!wallet)return <section className="panel"><h2>Meus pontos</h2><p role="status">A carteira está temporariamente indisponível.</p><RefreshSimulations history={false}/></section>;
 const w=wallet,earnedBadges=w.badges.filter(b=>Number(b.value)>=b.goal);
 const next=w.badges.find(b=>Number(b.value)<b.goal);
 return <section className="panel" id="carteira-virtual"><div className="section-head"><div><small>Origem · Máquina virtual</small><h2>Meus pontos</h2></div><RefreshSimulations history={false}/></div>
 <div className="cards"><Metric dark label="Saldo de pontos" value={number(w.balance)+' pts'}/><Metric label="Pontos conquistados" value={number(w.earned)}/><Metric label="Pontos utilizados" value={number(w.spent)}/></div>
 <p>{number(w.cycles)} reciclagens simuladas · {number(w.grams)} g virtuais</p>
 {(section==='painel'||section==='perfil')&&<><p>PET: {w.pet} · Metal: {w.metal} · Papel: {w.paper}</p><h3>Minhas conquistas</h3>
 <p>{earnedBadges.length} de 8 selos · {next?'Próximo: '+next.label+' ('+next.value+'/'+next.goal+' '+next.unit+')':w.cycles?'Coleção completa':'Primeiro selo após uma reciclagem'}</p>
 {section==='painel'&&<Link href="/painel/recompensas">Ver recompensas</Link>}</>}
 {section==='perfil'&&<ul className="rows">{w.badges.map(b=><li key={b.code}><span className="award-actions"><BadgeMark id={b.code}/><b>{b.label}</b></span><span>{Number(b.value)>=b.goal?'Desbloqueado':b.value+' / '+b.goal+' '+b.unit}</span></li>)}</ul>}
 {(section==='painel'||section==='pontos')&&<><h3>{section==='painel'?'Atividade virtual recente':'Extrato de pontos'}</h3>
 {w.ledger.length?<ul className="rows">{w.ledger.slice(0,section==='painel'?3:20).map(e=><li key={e.id+':'+e.amount}><span><b>{e.grams===null?(e.amount>0?'Estorno de resgate':'Resgate anterior'):'Reciclagem 3D'} · {e.label}</b><br/><small>{date(e.time)}{e.grams!==null?' · '+e.grams+' g':''}</small></span><strong>{e.amount>0?'+':''}{e.amount} pts</strong></li>)}</ul>:<Empty>Nenhuma movimentação virtual nesta página.</Empty>}
 {section==='painel'?<Link href="/painel/pontos#carteira-virtual">Consultar extrato de pontos</Link>:<div className="award-actions">{page>1&&<Link href={'?virtual='+String(page-1)+'#carteira-virtual'}>Anterior</Link>}{w.more&&<Link href={'?virtual='+String(page+1)+'#carteira-virtual'}>Próxima</Link>}</div>}</>}
 </section>;
}
