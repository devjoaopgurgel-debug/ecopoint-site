'use client';
import {useRef,useState} from 'react';
import {useRouter} from 'next/navigation';
export function DemoClaim({code,name,cost,available}:{code:string;name:string;cost:number;available:number}){
 const modal=useRef<HTMLDialogElement>(null),router=useRouter();
 const [busy,setBusy]=useState(false),[notice,setNotice]=useState('');
 async function confirm(){
  setBusy(true);
  try{
   const res=await fetch('/api/conquistas',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({op:'demo-reward',code,confirm:true})});
   if(!res.ok)throw Error((await res.json()).error);
   modal.current?.close();setNotice('Resgate demonstrativo confirmado.');router.refresh();
  }catch(e){setNotice(e instanceof Error?e.message:'Confira seu histórico e tente novamente.');modal.current?.close();}
  finally{setBusy(false);}
 }
 return <><button type="button" disabled={available<cost||busy} onClick={()=>{setNotice('');modal.current?.showModal();}}>Resgatar cartão</button>
 <dialog className="panel certificate-dialog" ref={modal} aria-label="Confirmar resgate"><h2>Confirmar resgate</h2><p>{name} · {cost} pontos demonstrativos.</p><div className="award-actions"><button disabled={busy} className="secondary" onClick={()=>modal.current?.close()}>Voltar</button><button disabled={busy} onClick={confirm}>Confirmar resgate</button></div></dialog>
 {notice&&<p role="status">{notice}</p>}</>;
}
