'use client';
import Link,{useLinkStatus} from 'next/link';
import {usePathname} from 'next/navigation';
import {useEffect,useState} from 'react';
import {LayoutDashboard,QrCode,Wallet,History,Gift,UserRound,ShieldCheck,Menu,X,LogOut} from 'lucide-react';
import {Brand} from '../brand';

const items=[['','Painel',LayoutDashboard],['qr','Meu QR',QrCode],['pontos','Meus pontos',Wallet],['historico','Histórico',History],['recompensas','Recompensas',Gift],['perfil','Perfil',UserRound]] as const;
export async function logout(){const res=await fetch('/api/auth/sign-out',{method:'POST'});if(res.ok)location.assign('/');}
function Pending(){const {pending}=useLinkStatus();return pending?<span className="nav-pending" role="status" aria-label="Carregando"/>:null;}
export function PanelNav({admin}:{admin:boolean}){
 const path=usePathname();
 const [open,setOpen]=useState(false);
 useEffect(()=>{setOpen(false);},[path]);
 return <aside className="sidebar" onKeyDown={event=>{if(event.key==='Escape')setOpen(false);}}>
  <div className="sidebar-head">
   <Link className="brand" aria-label="ECOPOINT · Painel" href="/painel"><Brand/></Link>
   <button className="menu-toggle" aria-expanded={open} aria-controls="main-navigation" onClick={()=>setOpen(!open)}>
    {open?<X size={19} aria-hidden/>:<Menu size={19} aria-hidden/>}{open?'Fechar':'Menu'}
   </button>
  </div>
  <nav id="main-navigation" data-open={open} aria-label="Navegação principal">
   {items.map(([slug,label,Icon])=>{const href='/painel'+(slug?'/'+slug:'');return <Link key={slug} href={href} onClick={()=>setOpen(false)} aria-current={path===href?'page':undefined}><Icon size={18} aria-hidden/>{label}<Pending/></Link>;})}
   {admin&&<Link href="/painel/admin" onClick={()=>setOpen(false)} aria-current={path.startsWith('/painel/admin')?'page':undefined}><ShieldCheck size={18} aria-hidden/> Administração<Pending/></Link>}
  </nav>
  <button className="logout" onClick={logout}><LogOut size={17} aria-hidden/> Sair</button>
 </aside>;
}
