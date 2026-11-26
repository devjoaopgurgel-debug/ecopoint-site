export function PageHead({title,description,group='Minha conta'}:{title:string;description:string;group?:string}){return <header className="pagehead"><span className="eyebrow">{group}</span><h1>{title}</h1><p className="muted">{description}</p></header>;}
export function Metric({label,value,dark=false}:{label:string;value:React.ReactNode;dark?:boolean}){return <div className={'card'+(dark?' primary-card':'')}><small>{label}</small><span className="metric">{value}</span></div>;}
export function Empty({children}:{children:React.ReactNode}){return <p className="empty">{children}</p>;}
export const date=(value:Date|string|null)=>value?new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeStyle:'short',timeZone:'America/Fortaleza'}).format(new Date(value)):'—';
export const number=(value:string|number)=>new Intl.NumberFormat('pt-BR').format(Number(value));
export const status=(value:string)=>({confirmed:'Confirmado',review:'Aguardando revisão',rejected:'Rejeitado',cancelled:'Cancelado',demo:'Demonstração',refund:'Estorno',requested:'Solicitado',fulfilled:'Entregue',real:'Real',virtual:'Virtual',deposit:'Depósito',redemption:'Resgate',adjustment:'Ajuste'}[value]??value);
