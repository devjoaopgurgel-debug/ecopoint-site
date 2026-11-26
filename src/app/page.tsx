import {redirect} from 'next/navigation';
import {viewer} from '@/lib/viewer';
import {AuthForm} from './auth-form';
import {mailEnabled,verificationRequired,productionAuthUnavailable} from '@/lib/auth';
import {Brand} from './brand';

export const dynamic='force-dynamic';
export default async function Page({searchParams}:{searchParams:Promise<{token?:string}>}){
 const {token}=await searchParams;
 let unavailable=productionAuthUnavailable;
 if(!token&&!unavailable){
  const user=await viewer().catch(()=>{unavailable=true;return null;});
  if(user)redirect('/painel');
 }
 return <main className="portal">
  <div className="portal-inner">
   <div className="login-brand"><Brand surface="dark"/></div>
   <section className="portal-main" aria-label="Acesso à conta">
     {unavailable?<p role="alert" className="error">O acesso está temporariamente indisponível. No modo local, inicie o ECOPOINT pelo arquivo de demonstração.</p>:<AuthForm token={typeof token==='string'?token:undefined} emailVerification={mailEnabled&&verificationRequired}/>}
   </section>
  </div>
 </main>;
}
