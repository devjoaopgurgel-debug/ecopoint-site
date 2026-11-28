'use client';
import {useRef,useState} from 'react';
import {useRouter} from 'next/navigation';

export function AwardControl({label,payload}:{label:string;payload:object}){
 const router=useRouter();
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 return <div><button className="secondary" type="button" disabled={busy} onClick={async()=>{
  setBusy(true);setError('');
  try{await send(payload);router.refresh();}catch(e){setError(e instanceof Error?e.message:'Tente novamente.');}finally{setBusy(false);}
 }}>{busy?'Aguarde…':label}</button>{error&&<p className="error" role="alert">{error}</p>}</div>;
}

async function send(body:object){
 const response=await fetch('/api/conquistas',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
 if(!response.ok){const result=await response.json().catch(()=>null);throw Error(result?.error??'A operação está indisponível.');}
}

export function CertificateForm({name,id,virtual=false}:{name:string;id?:string;virtual?:boolean}){
 const router=useRouter();
 const dialog=useRef<HTMLDialogElement>(null);
 const [value,setValue]=useState(name),[confirm,setConfirm]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
 return <><button type="button" onClick={()=>{setValue(name);setConfirm(false);setError('');dialog.current?.showModal();}}>{id?'Corrigir nome':virtual?'Emitir certificado demonstrativo':'Emitir certificado'}</button>
 <dialog className="panel certificate-dialog" ref={dialog} aria-label="Confirmar certificado">
 <form onSubmit={async event=>{
  event.preventDefault();if(!confirm||busy)return;
  setBusy(true);setError('');
  try{await send({op:virtual?'demo-certificate':'certificate',name:value,replace:id??null,confirm});dialog.current?.close();router.refresh();}
  catch(e){setError(e instanceof Error?e.message:'Tente novamente.');}finally{setBusy(false);}
 }}>
  <h2>Confirme seu nome completo</h2>
  <p>Antes de emitir seu certificado, confira a ortografia. O nome aparecerá com os acentos e a grafia que você confirmar.</p>
  <label>Nome completo<input required autoComplete="name" maxLength={120} value={value} onChange={event=>{setValue(event.target.value);setConfirm(false);}}/></label>
  <p aria-live="polite"><b>Prévia</b><br/>{value.trim().replace(/\s+/g,' ')||'—'}</p>
  <label className="check"><input type="checkbox" required checked={confirm} onChange={event=>setConfirm(event.target.checked)}/> Confirmo que este é o nome que deve aparecer no certificado.</label>
  {error&&<p className="error" role="alert">{error}</p>}
  <div className="award-actions"><button type="button" className="secondary" disabled={busy} onClick={()=>dialog.current?.close()}>Cancelar</button><button disabled={!confirm||busy}>{busy?'Emitindo…':'Emitir certificado'}</button></div>
 </form></dialog></>;
}
