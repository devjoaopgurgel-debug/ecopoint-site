'use client';

import {useRouter} from 'next/navigation';
import {useCallback,useEffect,useRef,useTransition} from 'react';

export function RefreshSimulations(){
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
  const timer=window.setInterval(()=>{
   const now=Date.now();
   if(document.visibilityState==='visible'&&now-activeSince<180_000&&now-lastRefresh.current>=15_000)refresh();
  },15_000);
  window.addEventListener('focus',onReturn);
  window.addEventListener('pageshow',onRestore);
  document.addEventListener('visibilitychange',onReturn);
  return ()=>{
   window.clearInterval(timer);
   window.removeEventListener('focus',onReturn);
   window.removeEventListener('pageshow',onRestore);
   document.removeEventListener('visibilitychange',onReturn);
  };
 },[refresh]);

 return <button className="secondary" type="button" disabled={pending} onClick={refresh}>
  {pending?'Atualizando…':'Atualizar simulações'}
 </button>;
}
