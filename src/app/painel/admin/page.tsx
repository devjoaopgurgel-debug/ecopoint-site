import {walletIndicators} from '@/lib/demo-wallet';
import Link from 'next/link';
import {randomUUID} from 'node:crypto';
import {sql} from 'drizzle-orm';
import {z} from 'zod';
import {db} from '@/lib/db';
import {pointsFor} from '@/lib/conversion';
import {onlineDemoEnabled,simulationTotals} from '@/lib/online-demo';
import {requireAdmin} from '@/lib/viewer';
import {materials} from '@/lib/operations';
import {PageHead,Metric,Empty,date,status,number} from '../ui';
import {RecordTable} from '../record-table';
import {AdminForm} from './form';

import {DateInputs,dateWhere,Pagination,pageSize,period} from '../filters';
const tabs=[['visao','Visão geral'],['usuarios','Usuários'],['depositos','Depósitos'],['pontos','Pontuação'],['recompensas','Recompensas'],['maquinas','Máquinas'],['auditoria','Auditoria']] as const;
const filters=z.object({...period,weight:z.coerce.number().int().min(1).max(100000).optional().catch(undefined),action:z.string().regex(/^[a-z_]+$/).max(45).optional().catch(undefined),blocked:z.enum(['true','false']).optional().catch(undefined),q:z.string().trim().max(100).optional().catch(undefined),material:z.enum(materials).optional().catch(undefined),status:z.enum(['confirmed','review','rejected','cancelled']).optional().catch(undefined),machine:z.uuid().optional().catch(undefined),user:z.string().max(100).optional().catch(undefined)});
function Hidden({name,value}:{name:string;value:string}){return <input type="hidden" name={name} value={value}/>;}
function Table({columns,rows}:{columns:string[];rows:React.ReactNode[][]}){
 return rows.length?<RecordTable columns={columns} rows={rows}/>:<Empty>Nenhum registro encontrado.</Empty>;
}
async function Overview(){
 const [summary,materials,activity]=await Promise.all([
  db.execute<{users:string;registered:string;deposits:string;review:string;certs:string;badges:string;machines:string;installed:string;grams:string;issued:string;used:string;pending:string}>(sql`SELECT
  (SELECT count(*) FROM "user") registered,(SELECT count(*) FROM "user" WHERE NOT blocked) users,
  (SELECT count(*) FROM deposits WHERE status='confirmed') deposits,(SELECT count(*) FROM deposits WHERE status='review') review,
  (SELECT COALESCE(sum(weight),0) FROM deposits WHERE status='confirmed') grams,
  (SELECT count(*) FROM certificates) certs,(SELECT count(*) FROM badge_claims) badges,(SELECT count(*) FROM machines) installed,
  (SELECT count(*) FROM machines WHERE active AND NOT maintenance AND (kind='virtual' OR last_contact>now()-interval '5 minutes')) machines,
  (SELECT COALESCE(sum(amount),0) FROM point_entries WHERE amount>0) issued,(SELECT COALESCE(-sum(amount),0) FROM point_entries WHERE amount<0) used,
  (SELECT count(*) FROM "user" WHERE deletion_requested_at IS NOT NULL AND deletion_decision IS NULL) pending`),
  db.execute<{material:string;origin:string;grams:string}>(sql`SELECT material,origin,sum(weight) grams FROM deposits WHERE status='confirmed' GROUP BY material,origin ORDER BY material,origin`),
  db.execute<{action:string;target:string;created_at:Date;name:string}>(sql`SELECT a.action,a.target,a.created_at,u.name FROM audit_log a JOIN "user" u ON u.id=a.actor_id ORDER BY a.created_at DESC LIMIT 5`)
 ]);
 const stats=summary.rows[0],max=Math.max(1,...materials.rows.map(x=>Number(x.grams)));
 return <><section className="panel"><h2>Visão geral da operação</h2><div className="cards">
  <Metric label="Contas ativas / cadastradas" value={stats.users+' / '+stats.registered}/><Metric label="Depósitos confirmados" value={stats.deposits}/>
  <Metric label="Aguardando revisão" value={stats.review}/><Metric label="Peso confirmado" value={number(Number(stats.grams)/1000)+' kg'}/>
  <Metric label="Pontos recebidos / utilizados" value={number(stats.issued)+' / '+number(stats.used)}/><Metric label="Certificados emitidos" value={stats.certs}/>
  <Metric label="Selos desbloqueados" value={stats.badges}/><Metric label="Máquinas disponíveis / cadastradas" value={stats.machines+' / '+stats.installed}/>
  <Metric label="Solicitações de privacidade pendentes" value={stats.pending}/>
 </div></section><section className="panel"><h2>Reciclagem por material e origem</h2>
 {materials.rows.length?<ul className="rows">{materials.rows.map(x=><li key={x.material+x.origin}><span>{x.material} · {status(x.origin)}</span><meter min={0} max={max} value={Number(x.grams)} aria-label={x.material+' '+status(x.origin)}/><b>{number(x.grams)} g</b></li>)}</ul>:<Empty>Ainda não há depósitos confirmados.</Empty>}
 </section><section className="panel"><h2>Atividades administrativas recentes</h2><Table columns={['Responsável','Ação','Alvo','Data']} rows={activity.rows.map(x=>[x.name,x.action,x.target,date(x.created_at)])}/></section></>;
}
async function Users({f,actor}:{f:z.infer<typeof filters>;actor:string}){
 const q=f.q;
 const users=(await db.execute<{id:string;name:string;email:string;blocked:boolean;role:string;deletion_requested_at:Date|null;deletion_decision:string|null;count:string;balance:string;certs:string;badges:string;verified:boolean}>(sql`SELECT u.id,u.name,u.email,u.blocked,u.role,u.deletion_requested_at,u.deletion_decision,u."emailVerified" verified,
  (SELECT count(*) FROM deposits WHERE user_id=u.id) count,COALESCE(w.balance,0) balance,
  (SELECT count(*) FROM certificates WHERE user_id=u.id AND status='active') certs,
  (SELECT count(*) FROM badge_claims WHERE user_id=u.id) badges
  FROM "user" u LEFT JOIN point_wallets w ON w.user_id=u.id WHERE true
  ${q?sql`AND (u.name ILIKE ${'%'+q+'%'} OR u.email ILIKE ${'%'+q+'%'})`:sql``}
  ${f.blocked?sql`AND u.blocked=${f.blocked==='true'}`:sql``}
  ORDER BY u."createdAt" DESC,u.id DESC LIMIT ${pageSize+1} OFFSET ${(f.page-1)*pageSize}`)).rows;
 return <section className="panel"><h2>Usuários</h2><form className="filters"><Hidden name="tab" value="usuarios"/><label>Nome ou e-mail<input name="q" defaultValue={q} maxLength={100}/></label><label>Acesso<select name="blocked" defaultValue={f.blocked??''}><option value="">Todos</option><option value="false">Ativo</option><option value="true">Bloqueado</option></select></label><button>Pesquisar</button></form>
 {users.length?users.slice(0,pageSize).map(u=><details key={u.id} className="details"><summary>{u.name} · {u.blocked?'Bloqueado':'Ativo'} · {u.role==='admin'?'Administração':'Usuário'}</summary><div className="grid gap-3"><p>{u.email} · {u.verified?'E-mail verificado':'E-mail pendente'} · {u.balance} pts · {u.certs} certificado(s) · {u.badges} selo(s)</p>
 <Link href={'/painel/admin?tab=recompensas&user='+encodeURIComponent(u.id)}>Consultar certificados e selos</Link>
 {u.id!==actor&&!u.blocked&&<AdminForm operation="role" label={u.role==='admin'?'Tornar usuário':'Conceder acesso administrativo'}><Hidden name="user" value={u.id}/><Hidden name="role" value={u.role==='admin'?'user':'admin'}/><label>Justificativa<input name="reason" required minLength={3}/></label></AdminForm>}{u.deletion_requested_at&&<div><p>Exclusão solicitada em {date(u.deletion_requested_at)} · {u.deletion_decision==='resolved'?'Tratada':u.deletion_decision==='declined'?'Recusada':'Pendente'}</p>
 {!u.deletion_decision&&<AdminForm operation="deletion_decision" label="Registrar decisão"><Hidden name="user" value={u.id}/><label>Resultado<select name="decision"><option value="resolved">Tratada pelo responsável</option><option value="declined">Recusada</option></select></label><label>Justificativa<input name="reason" minLength={3} required/></label></AdminForm>}</div>}<Link href={'/painel/admin?tab=depositos&user='+encodeURIComponent(u.id)}>Consultar histórico · {u.count} depósitos</Link>{u.role==='user'&&<AdminForm operation="block" label={u.blocked?'Desbloquear':'Bloquear'}><Hidden name="user" value={u.id}/><Hidden name="blocked" value={String(!u.blocked)}/></AdminForm>}</div></details>):<Empty>Nenhum usuário encontrado.</Empty>}<Pagination f={{...f,tab:'usuarios'}} more={users.length>pageSize}/></section>;
}
async function OnlineTotals(){
 const [data,w]=await Promise.all([simulationTotals().catch(()=>null),walletIndicators().catch(()=>null)]);
 return <section className="panel"><h2>Máquina virtual · demonstrações online</h2><p>Atividade recebida pelo servidor. Capacidade dos recipientes, alertas e rejeições aparecem no visualizador de cada sessão.</p>
  {data&&<p>{data.reduce((total,row)=>total+row.operations,0)} operações simuladas · {data.reduce((total,row)=>total+row.grams,0)} g de massa concluída</p>}
 {w&&<p>{w.people} participantes · {w.earned} pontos demonstrativos concedidos · {w.spent} utilizados · {w.claims} resgates digitais · {w.badges} selos desbloqueados</p>}
 {data===null?<p role="status">Dados demonstrativos temporariamente indisponíveis.</p>:
   <Table columns={['Material','Concluídas','Massa simulada','Pontos simulados','Canceladas','Última atividade']} rows={data.map(x=>[x.material,x.completed,x.grams+' g',x.points,x.cancelled,date(x.last)])}/>}</section>;
}
async function Deposits({f}:{f:z.infer<typeof filters>}){
 const data=(await db.execute<{id:string;user_name:string;machine_name:string;material:string;weight:number;points:number;created_at:Date;status:string;origin:string;review_reason:string|null}>(sql`
  SELECT d.*,u.name user_name,m.name machine_name FROM deposits d JOIN "user" u ON u.id=d.user_id JOIN machines m ON m.id=d.machine_id WHERE true
  ${f.material?sql`AND d.material=${f.material}`:sql``} ${f.status?sql`AND d.status=${f.status}`:sql``} ${f.machine?sql`AND d.machine_id=${f.machine}`:sql``} ${f.user?sql`AND d.user_id=${f.user}`:sql``}
  ${dateWhere(sql`d.created_at`,f)}
  ORDER BY d.created_at DESC,d.id DESC LIMIT ${pageSize+1} OFFSET ${(f.page-1)*pageSize}`)).rows;
 const demo=onlineDemoEnabled?[]:(await db.execute<{id:string;material:string;status:string;simulated_grams:number|null;created_at:Date}>(sql`SELECT * FROM demo.operations ORDER BY created_at DESC LIMIT 40`)).rows;
 return <><section className="panel"><h2>Depósitos vinculados a contas</h2><form className="filters"><Hidden name="tab" value="depositos"/><Hidden name="machine" value={f.machine??''}/><Hidden name="user" value={f.user??''}/><DateInputs f={f}/><label>Material<select name="material" defaultValue={f.material??''}><option value="">Todos</option>{materials.map(x=><option key={x}>{x}</option>)}</select></label><label>Status<select name="status" defaultValue={f.status??''}><option value="">Todos</option><option value="confirmed">Confirmado</option><option value="review">Aguardando revisão</option><option value="rejected">Rejeitado</option><option value="cancelled">Cancelado</option></select></label><button>Filtrar</button></form><Table columns={['Usuário','Máquina','Material','Peso','Pontos','Origem','Status','Data','Operação']} rows={data.slice(0,pageSize).map(x=>[x.user_name,x.machine_name,x.material,x.weight+' g',x.points,status(x.origin),status(x.status),date(x.created_at),<details className="row-detail"><summary>Detalhes</summary><small className="code">{x.id}</small>{x.review_reason&&<p>{x.review_reason}</p>}
 {x.status==='review'&&<AdminForm operation="review_deposit" label="Registrar revisão"><Hidden name="id" value={x.id}/><label>Decisão<select name="decision"><option value="confirmed">Aprovar</option><option value="rejected">Rejeitar</option><option value="cancelled">Cancelar</option></select></label><label>Justificativa<input name="reason" required minLength={3}/></label></AdminForm>}</details>])}/><Pagination f={{...f,tab:'depositos'}} more={data.length>pageSize}/></section>
 {onlineDemoEnabled?<OnlineTotals/>:<section className="panel"><h2>Eventos do simulador</h2><p>Operações demonstrativas. Créditos reais: zero.</p><Table columns={['Material','Peso simulado','Estado','Data','Operação']} rows={demo.map(x=>[x.material,x.simulated_grams??'—',x.status==='started'?'Iniciada':'Concluída',date(x.created_at),x.id])}/></section>}</>;
}
async function Points({f}:{f:z.infer<typeof filters>}){
 const [rules,users,entries]=await Promise.all([
  db.execute<{material:string;grams_per_point:number}>(sql`SELECT * FROM point_rules ORDER BY material`),
  db.execute<{id:string;email:string}>(sql`SELECT id,email FROM "user" WHERE NOT blocked ORDER BY email LIMIT 100`),
  db.execute<{id:string;name:string;amount:number;origin:string;reason:string;created_at:Date}>(sql`SELECT p.*,u.name FROM point_entries p JOIN "user" u ON u.id=p.user_id ORDER BY p.created_at DESC LIMIT 100`)
 ]);
 return <><section className="panel"><h2>Conversão por material</h2><form className="filters"><Hidden name="tab" value="pontos"/><label>Material<select name="material" defaultValue={f.material??'PET'}>{materials.map(m=><option key={m}>{m}</option>)}</select></label><label>Peso (g)<input name="weight" type="number" min={1} max={100000} required defaultValue={f.weight}/></label><button>Testar cálculo</button></form>{f.weight&&rules.rows.filter(row=>row.material===f.material).map(row=><p className="notice" key={row.material}>Estimativa de {pointsFor(f.weight!,row.grams_per_point)} pontos.</p>)}<div className="cards">{rules.rows.map(x=><AdminForm key={x.material} operation="rule" label="Salvar regra"><Hidden name="material" value={x.material}/><label>{x.material} · gramas por ponto<input type="number" name="grams" min={1} max={100000} defaultValue={x.grams_per_point} required/></label></AdminForm>)}</div></section>
 <section className="panel"><h2>Ajuste auditado</h2><AdminForm operation="adjust" label="Registrar ajuste"><Hidden name="reference" value={randomUUID()}/><label>Conta<select name="user" required defaultValue=""><option value="">Selecione</option>{users.rows.map(u=><option key={u.id} value={u.id}>{u.email}</option>)}</select></label><label>Pontos (+ ou −)<input name="amount" type="number" min={-100000} max={100000} required/></label><label>Justificativa<textarea name="reason" required minLength={3} maxLength={1200}/></label></AdminForm></section>
 <section className="panel"><h2>Movimentações</h2><Table columns={['Conta','Pontos','Origem','Motivo','Data']} rows={entries.rows.map(x=>[x.name,x.amount,status(x.origin),x.reason,date(x.created_at)])}/></section></>;
}
async function Rewards({f}:{f:z.infer<typeof filters>}){
 const [config,certificates,badges,orders]=await Promise.all([
  db.execute<{active:boolean}>(sql`SELECT active FROM certificate_settings`),
  db.execute<{id:string;name:string;status:string;created_at:Date;reason:string|null}>(sql`SELECT * FROM certificates WHERE true ${f.user?sql`AND user_id=${f.user}`:sql``} ${f.q?sql`AND name ILIKE ${'%'+f.q+'%'}`:sql``} ORDER BY created_at DESC,id DESC LIMIT ${pageSize+1} OFFSET ${(f.page-1)*pageSize}`),
  db.execute<{id:string;name:string;active:boolean;claims:string}>(sql`SELECT b.*,(SELECT count(*) FROM badge_claims WHERE badge_id=b.id ${f.user?sql`AND user_id=${f.user}`:sql``}) claims FROM badges b ORDER BY name`),
  db.execute<{id:string;name:string;reward_name:string;status:string;created_at:Date;cost:number}>(sql`SELECT r.*,u.name FROM redemptions r JOIN "user" u ON u.id=r.user_id ORDER BY r.created_at DESC LIMIT 100`)
 ]);
 const active=Boolean(config.rows[0]?.active);
 return <><section className="panel"><h2>Certificados</h2><form className="filters"><Hidden name="tab" value="recompensas"/><Hidden name="user" value={f.user??''}/><label>Nome do participante<input name="q" defaultValue={f.q}/></label><button>Pesquisar</button></form><AdminForm operation="certificate_toggle" label={active?'Suspender novas emissões':'Habilitar emissões'}><Hidden name="active" value={String(!active)}/></AdminForm>
 <Table columns={['Participante','Emissão','Código','Status','Decisão']} rows={certificates.rows.slice(0,pageSize).map(x=>[x.name,date(x.created_at),x.id,x.status==='active'?'Ativo':x.status==='revoked'?'Revogado':'Substituído',x.status==='active'?<AdminForm operation="certificate_revoke" label="Revogar"><Hidden name="id" value={x.id}/><label>Justificativa<input name="reason" minLength={3} required/></label></AdminForm>:x.reason??'—'])}/><Pagination f={{...f,tab:'recompensas'}} more={certificates.rows.length>pageSize}/></section>
 <section className="panel"><h2>Selos digitais</h2><Table columns={['Selo','Desbloqueios','Disponibilidade']} rows={badges.rows.map(x=>[x.name,x.claims,<AdminForm operation="badge_toggle" label={x.active?'Desativar':'Ativar'}><Hidden name="id" value={x.id}/><Hidden name="active" value={String(!x.active)}/></AdminForm>])}/></section>
 {orders.rows.length>0&&<section className="panel"><h2>Histórico de resgates antigos</h2><Table columns={['Conta','Recompensa','Pontos','Data','Status','Operação']} rows={orders.rows.map(x=>[x.name,x.reward_name,x.cost,date(x.created_at),status(x.status),x.status==='requested'?<AdminForm operation="refund" label="Estornar e cancelar"><Hidden name="id" value={x.id}/><label>Justificativa<input name="reason" minLength={3} required/></label></AdminForm>:'—'])}/></section>}</>;
}
async function Machines(){
 const rows=(await db.execute<{id:string;name:string;kind:string;active:boolean;created_at:Date;maintenance:boolean;location:string|null;max_weight:number;review_threshold:number;last_contact:Date|null}>(sql`SELECT * FROM machines ORDER BY name LIMIT 100`)).rows;
 return <section className="panel"><h2>Máquinas</h2><details className="details"><summary>Cadastrar máquina</summary><AdminForm operation="machine" label="Cadastrar inativa"><label>Nome<input name="name" required maxLength={120}/></label><label>Tipo<select name="kind"><option value="real">Real</option><option value="virtual">Virtual</option></select></label></AdminForm></details>
 {rows.map(x=><details className="details" key={x.id}><summary>{x.name} · {status(x.kind)} · {x.maintenance?'Em manutenção':!x.active?'Indisponível':x.kind==='virtual'?'Simulador disponível':x.last_contact&&Date.now()-new Date(x.last_contact).valueOf()<300000?'Contato recente':'Sem contato recente'}</summary><div className="grid gap-3"><p>Cadastro: {date(x.created_at)} · Último contato: {date(x.last_contact)}<br/><small className="code">{x.id}</small></p><AdminForm operation="machine_setup" label="Salvar configuração"><Hidden name="id" value={x.id}/><label>Nome<input name="name" defaultValue={x.name} required/></label><label>Localização<input name="location" defaultValue={x.location??''}/></label><label>Limite de peso (g)<input name="limit" type="number" min={1} max={100000} defaultValue={x.max_weight} required/></label><label>Revisar a partir de (g)<input name="threshold" type="number" min={1} max={100000} defaultValue={x.review_threshold} required/></label><label>Estado<select name="maintenance" defaultValue={String(x.maintenance)}><option value="false">Operacional</option><option value="true">Manutenção</option></select></label></AdminForm><Link href={'/painel/admin?tab=depositos&machine='+x.id}>Ver operações</Link><AdminForm operation="machine_status" label={x.active?'Desativar':'Ativar'}><Hidden name="id" value={x.id}/><Hidden name="active" value={String(!x.active)}/></AdminForm>{x.kind==='real'&&<AdminForm operation="machine_rotate" label="Substituir credencial"><Hidden name="id" value={x.id}/></AdminForm>}</div></details>)}</section>;
}
async function Audit({f}:{f:z.infer<typeof filters>}){
 const rows=(await db.execute<{name:string;action:string;target:string;details:Record<string,unknown>;created_at:Date}>(sql`SELECT a.*,u.name FROM audit_log a JOIN "user" u ON u.id=a.actor_id WHERE true ${f.action?sql`AND a.action=${f.action}`:sql``} ${dateWhere(sql`a.created_at`,f)}
 ORDER BY a.created_at DESC,a.id DESC LIMIT ${pageSize+1} OFFSET ${(f.page-1)*pageSize}`)).rows;
 return <section className="panel"><h2>Auditoria</h2><form className="filters"><Hidden name="tab" value="auditoria"/><DateInputs f={f}/><label>Ação<input name="action" placeholder="Ex.: review_deposit" defaultValue={f.action}/></label><button>Filtrar</button></form><Table columns={['Responsável','Ação','Alvo','Detalhes','Data']} rows={rows.slice(0,pageSize).map(x=>[x.name,x.action,x.target,JSON.stringify(x.details),date(x.created_at)])}/><Pagination f={{...f,tab:'auditoria'}} more={rows.length>pageSize}/></section>;
}
export default async function Admin({searchParams}:{searchParams:Promise<Record<string,string>>}){
 const administrator=await requireAdmin();const query=await searchParams;const tab=tabs.find(x=>x[0]===query.tab)?.[0]??'visao';const f=filters.parse(query);
 return <><PageHead group="Operação" title="Administração" description="Gerencie contas, máquinas, conversão de pontos e recompensas."/><nav aria-label="Seções administrativas" className="admin-nav">{tabs.map(([id,label])=><Link className="admin-link" aria-current={id===tab?'page':undefined} key={id} href={'/painel/admin?tab='+id}>{label}</Link>)}</nav>
 {tab==='visao'?<Overview/>:tab==='usuarios'?<Users f={f} actor={administrator.id}/>:tab==='depositos'?<Deposits f={f}/>:tab==='pontos'?<Points f={f}/>:tab==='recompensas'?<Rewards f={f}/>:tab==='maquinas'?<Machines/>:<Audit f={f}/>}</>;
}
