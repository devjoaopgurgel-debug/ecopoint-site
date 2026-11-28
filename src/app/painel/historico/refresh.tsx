'use client';

import {useRouter} from 'next/navigation';
import {useCallback,useEffect,useRef,useTransition} from 'react';

export function RefreshSimulations({history=true}:{history?:boolean}={}){
 const router=useRouter();
 const [pending,startTransition]=useTransition();
 const lastRefresh=useRef(0);
 const refresh=useCallback(()=>{
  lastRefresh.current=Date.now();
  startTransition(()=>router.refresh());
 },[router]);

 useEffect(()=>{
  let activeSince=Date.now();
  const onReturn=()=>{
   activeSince=Date.now();
   if(document.visibilityState==='visible'&&Date.now()-lastRefresh.current>500)refresh();
  };
  const onRestore=(event:PageTransitionEvent)=>{if(event.persisted)onReturn();};
  // Two visible windows can share the screen without producing a focus event.
  const timer=history?window.setInterval(()=>{
   const now=Date.now();
   if(document.visibilityState==='visible'&&now-activeSince<180_000&&now-lastRefresh.current>=15_000)refresh();
  },15_000):undefined;
  window.addEventListener('focus',onReturn);
  window.addEventListener('pageshow',onRestore);
  document.addEventListener('visibilitychange',onReturn);
  return ()=>{
   window.clearInterval(timer);
   window.removeEventListener('focus',onReturn);
   window.removeEventListener('pageshow',onRestore);
   document.removeEventListener('visibilitychange',onReturn);
  };
 },[refresh,history]);

 return <button className="secondary" type="button" disabled={pending} onClick={refresh}>
  {pending?'Atualizando…':(history?'Atualizar simulações':'Atualizar carteira')}
 </button>;
}
