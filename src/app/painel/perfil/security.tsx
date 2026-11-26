'use client';
import {useState} from 'react';
import {PasswordField} from '../../password-field';
import {logout} from '../panel-nav';
export function SecurityForm({emailEnabled}:{emailEnabled:boolean}){
 const [message,set]=useState(''),[busy,setBusy]=useState(false);
 async function submit(event:React.FormEvent<HTMLFormElement>,changeEmail=false){
  event.preventDefault();const form=event.currentTarget;const f=new FormData(form);set('');setBusy(true);
  if(!changeEmail&&f.get('new')!==f.get('confirmation')){set('As senhas precisam ser iguais.');setBusy(false);return;}
  try{
   const res=await fetch('/api/auth/'+(changeEmail?'change-email':'change-password'),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(changeEmail?{newEmail:f.get('email'),callbackURL:location.origin+'/painel/perfil'}:{currentPassword:f.get('current'),newPassword:f.get('new'),revokeOtherSessions:true})});
   const data=await res.json();
   set(res.ok?(changeEmail?'Confira o link enviado para confirmar a alteração.':'Senha alterada.'):(data.message||'Não foi possível atualizar.'));
   if(res.ok)form.reset();
  }catch{set('Serviço indisponível.');}finally{setBusy(false);}
 }
 return <section className="panel profile-panel"><h2>Segurança da conta</h2><form onSubmit={submit}>
 <PasswordField name="current" label="Senha atual"/>
 <PasswordField name="new" label="Nova senha" fresh hint/>
 <PasswordField name="confirmation" label="Confirme a nova senha" fresh/>
 <div><button disabled={busy}>Alterar senha</button></div></form>
 {emailEnabled&&<form onSubmit={e=>submit(e,true)}><label>Novo e-mail<input name="email" type="email" required/></label><div><button disabled={busy} className="secondary">Alterar e-mail</button></div></form>}
 {message&&<p role="status" className="notice">{message}</p>}
 <div><button className="secondary" onClick={logout}>Encerrar sessão</button></div></section>;
}
