'use client';
import {useState} from 'react';
import Link from 'next/link';
import {PasswordField} from './password-field';
type Mode='login'|'signup'|'forgot'|'reset'|'resend';
export function AuthForm({token,emailVerification=false}:{token?:string;emailVerification?:boolean}){
 const [mode,setMode]=useState<Mode>(token?'reset':'login');
 const [error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false);
 function switchTo(next:Mode){setMode(next);setError('');setNotice('');}
 async function submit(e:React.FormEvent<HTMLFormElement>){
  e.preventDefault();setBusy(true);setError('');setNotice('');
  const f=new FormData(e.currentTarget);
  const email=String(f.get('email')??''),password=String(f.get('password')??''),confirmPassword=String(f.get('confirmPassword')??'');
  if((mode==='signup'||mode==='reset')&&password!==confirmPassword){setError('As senhas precisam ser iguais.');setBusy(false);return;}
  const path={login:'sign-in/email',signup:'sign-up/email',forgot:'request-password-reset',reset:'reset-password',resend:'send-verification-email'}[mode];
  const payload=mode==='signup'?{name:f.get('name'),email,password,confirmPassword,accept:f.has('accept')}:mode==='forgot'?{email,redirectTo:location.origin+'/'}:mode==='resend'?{email,callbackURL:location.origin+'/'}:mode==='reset'?{token,newPassword:password}:{email,password,rememberMe:f.has('remember')};
  try{
   const res=await fetch('/api/auth/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
   const data=await res.json();
   if(!res.ok){setError(data.message||'Confira os dados e tente novamente.');return;}
   if(mode==='resend'){setNotice('Se o endereço estiver pendente de verificação, você receberá um novo link.');return;}
   if(mode==='forgot'){setNotice('Se houver uma conta para esse e-mail, você receberá um link.');return;}
   if(mode==='reset'){location.assign('/');return;}
   if(mode==='signup'&&!data.token){switchTo('login');setNotice('Confirme o endereço de e-mail antes de entrar.');return;}
   location.assign('/painel');
  }catch{setError('Serviço indisponível. Tente novamente.');}
  finally{setBusy(false);}
 }
 return <div className="login"><div className="pagehead"><h1>{{login:'Entre na sua conta',signup:'Crie sua conta',forgot:'Recupere sua senha',reset:'Defina a nova senha',resend:'Reenviar verificação'}[mode]}</h1></div>
 {mode!=='reset'&&<div className="tabs"><button aria-pressed={mode==='login'} onClick={()=>switchTo('login')}>Entrar</button><button aria-pressed={mode==='signup'} onClick={()=>switchTo('signup')}>Criar conta</button></div>}
 <form key={mode} onSubmit={submit}>
 {mode==='signup'&&<label>Nome completo<input name="name" autoComplete="name" required minLength={3} maxLength={120}/></label>}
 {mode!=='reset'&&<label>E-mail<input name="email" type="email" spellCheck={false} autoComplete="email" required maxLength={254}/></label>}
 {(mode==='login'||mode==='signup'||mode==='reset')&&<PasswordField name="password" label="Senha" fresh={mode!=='login'} hint={mode!=='login'}/>}
 {(mode==='signup'||mode==='reset')&&<PasswordField name="confirmPassword" label="Confirme a senha" fresh/>}
 {mode==='signup'&&<label className="check"><input name="accept" type="checkbox" required/><span>Aceito os <Link href="/termos">termos e a política de privacidade</Link>.</span></label>}
 {mode==='login'&&<label className="check"><input name="remember" type="checkbox"/> Manter sessão</label>}
 {error&&<p role="alert" className="error">{error}</p>}{notice&&<p role="status" className="notice">{notice}</p>}
 <button disabled={busy}>{busy?'Aguarde…':{login:'Entrar',signup:'Criar conta',forgot:'Enviar link',reset:'Salvar senha',resend:'Enviar verificação'}[mode]}</button>
 </form>
 {mode==='login'&&<button className="linkbtn" onClick={()=>switchTo('forgot')}>Esqueci minha senha</button>}
 {mode==='login'&&emailVerification&&<button className="linkbtn" onClick={()=>switchTo('resend')}>Reenviar verificação de e-mail</button>}
 {(mode==='forgot'||mode==='resend')&&<button className="linkbtn" onClick={()=>switchTo('login')}>Voltar ao login</button>}
 </div>;
}
