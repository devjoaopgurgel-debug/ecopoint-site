'use client';
export default function PanelError({reset}:{reset:()=>void}){return <section className="panel"><h1>Página indisponível</h1><p className="error" role="alert">Não foi possível carregar esta seção.</p><div><button onClick={reset}>Tentar novamente</button></div></section>;}
