'use client';
import {useActionState,useRef} from 'react';
import {administer} from './actions';

const confirmations:Record<string,string>={
 role:'A função será alterada e as sessões da conta serão encerradas.',
 block:'A alteração de acesso vale imediatamente. Se a conta for bloqueada, suas sessões serão encerradas.',
 adjust:'O ajuste será registrado no extrato e na auditoria. Confira o valor e a justificativa.',
 machine_rotate:'A credencial anterior deixará de funcionar após a confirmação.',
 review_deposit:'A decisão será registrada com sua justificativa. Confira o status selecionado.',
 certificate_revoke:'O PDF será retirado e o titular precisará contatar a equipe.',
 refund:'O pedido será cancelado e os pontos serão devolvidos.',
 deletion_decision:'Confirme o resultado de sua revisão da solicitação.',
};

export function AdminForm({operation,label,children}:{operation:string;label:string;children:React.ReactNode}){
 const [state,action,busy]=useActionState(administer,{});
 const dialog=useRef<HTMLDialogElement>(null);
 const form=useRef<HTMLFormElement>(null);
 const accepted=useRef(false);
 const confirmation=confirmations[operation];
 return <form ref={form} action={action} onSubmit={event=>{
  if(confirmation&&!accepted.current){event.preventDefault();dialog.current?.showModal();return;}
  accepted.current=false;
 }}>
  <input type="hidden" name="op" value={operation}/>{children}
  <div><button className="secondary" disabled={busy}>{busy?'Salvando…':label}</button></div>
  {state.error&&<p role="alert" className="error">{state.error}</p>}
  {state.message&&<p role="status" className="notice">{state.message}</p>}
  {state.token&&<p className="notice">Copie a credencial agora. Ela é exibida uma vez.<br/><code className="code">{state.token}</code></p>}
  {confirmation&&<dialog ref={dialog} className="confirmation" aria-label={label}>
   <h2>{label}</h2><p>{confirmation}</p>
   <div className="dialog-actions">
    <button type="button" className="secondary" autoFocus onClick={()=>dialog.current?.close()}>Cancelar</button>
    <button type="button" onClick={()=>{accepted.current=true;dialog.current?.close();form.current?.requestSubmit();}}>Confirmar</button>
   </div>
  </dialog>}
 </form>;
}
