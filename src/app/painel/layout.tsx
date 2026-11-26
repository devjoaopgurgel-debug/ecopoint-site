import {isFairDemo} from '@/lib/environment';
import {requireUser} from '@/lib/viewer';
import {PanelNav} from './panel-nav';
export const dynamic='force-dynamic';
export default async function Layout({children}:{children:React.ReactNode}){const user=await requireUser();return <div className="shell"><a className="skip-link" href="#conteudo">Ir ao conteúdo</a><PanelNav admin={user.role==='admin'}/><main className="work" id="conteudo">{isFairDemo&&<p className="notice fair-banner" role="status">Ambiente de demonstração · os pontos e depósitos deste ambiente são fictícios.</p>}{children}</main></div>;}
