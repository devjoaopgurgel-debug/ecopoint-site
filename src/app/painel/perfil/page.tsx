import {DemoSection} from '../demo-section';
import {requireUser} from '@/lib/viewer';
import {mailEnabled} from '@/lib/auth';
import {requestDeletion,updateProfile} from '../actions';
import {PageHead,date} from '../ui';
import Link from 'next/link';
import {sql} from 'drizzle-orm';
import {db} from '@/lib/db';
import {BadgeMark} from '../recompensas/badge-mark';
import {AwardControl} from '../recompensas/controls';
import {SecurityForm} from './security';
export default async function Profile({searchParams}:{searchParams:Promise<{aviso?:string;erro?:string}>}){
 const u=await requireUser();const message=await searchParams;
 const badge=(await db.execute<{id:string;name:string}>(sql`SELECT b.id,b.name FROM profile_badges p JOIN badges b ON b.id=p.badge_id WHERE p.user_id=${u.id}`)).rows[0];
 const initials=u.name.trim().split(/\s+/).slice(0,2).map(v=>v.charAt(0).toUpperCase()).join('');

 return <><PageHead title="Meu perfil" description="Gerencie seus dados, preferências e acesso."/>
 <DemoSection user={u} section="perfil"/>{message.erro&&<p role="alert" className="error">{message.erro}</p>}{message.aviso&&<p role="status" className="notice">{message.aviso}</p>}
 <section className="panel profile-panel"><h2>Dados pessoais</h2><p>{u.email} · Conta criada em {date(u.createdAt)}</p>{u.image?<img className="w-16 h-16 rounded-full object-cover" src={u.image} alt="Foto de perfil" referrerPolicy="no-referrer"/>:<span className="profile-initials" aria-label="Iniciais do perfil">{initials}</span>}<form action={updateProfile}><label>Nome completo<input name="name" defaultValue={u.name} required minLength={3} maxLength={120}/></label><label>Foto opcional · endereço HTTPS<input name="image" type="url" defaultValue={u.image??''} maxLength={700}/></label><label className="check"><input type="checkbox" name="newsletter" defaultChecked={u.newsletter}/> Aceito receber atualizações da minha conta por e-mail</label><div><button>Salvar perfil</button></div></form></section>
 <section className="panel profile-panel"><h2>Selo em destaque</h2>{badge?<><p className="award-actions"><BadgeMark id={badge.id}/><strong>{badge.name}</strong></p><AwardControl label="Retirar destaque" payload={{op:'select',id:null}}/></>:<p>Escolha um dos selos desbloqueados para destacar no perfil.</p>}<Link href="/painel/recompensas">Abrir minhas conquistas</Link></section>
 <PreviousVirtualCertificates userId={u.id}/>
 <SecurityForm emailEnabled={mailEnabled}/>
 <section className="panel profile-panel"><h2>Encerramento da conta</h2>{u.deletion_requested_at?<p>Solicitação recebida em {date(u.deletion_requested_at)} · {u.deletion_decision==='resolved'?'Tratada':u.deletion_decision==='declined'?'Recusada':'Pendente'}.</p>:<form action={requestDeletion}><label className="check"><input type="checkbox" name="confirm" required/> Solicitar revisão para excluir meus dados da conta</label><div><button className="secondary">Solicitar exclusão</button></div></form>}</section></>;
}

async function PreviousVirtualCertificates({userId}:{userId:string}){
 const {rows}=await db.execute<{id:string}>(sql`SELECT id FROM certificates WHERE user_id=${userId} AND edition='2026-virtual' AND status='active'`);
 return rows.length?<section className="panel"><h2>Certificado de participação virtual</h2>{rows.map(c=><a key={c.id} href={'/api/certificados/'+c.id+'?download=1'}>Baixar certificado já emitido</a>)}</section>:null;
}
