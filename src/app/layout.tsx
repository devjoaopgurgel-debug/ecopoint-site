import './style.css';
import type {Metadata} from 'next';
export const metadata:Metadata={title:'ECOPOINT | Reciclagem',description:'Sua conta ECOPOINT',icons:{icon:{url:'/brand/ecopoint-favicon.png',type:'image/png',sizes:'32x32'},apple:{url:'/brand/ecopoint-apple.png',sizes:'180x180'}}};
export default function Layout({children}:{children:React.ReactNode}){return <html lang="pt-BR"><body>{children}</body></html>;}
