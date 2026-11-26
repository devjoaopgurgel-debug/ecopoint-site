export function Brand({surface='light'}:{surface?:'light'|'dark'}){
 return <picture className="brand-lockup">
  {surface==='light'&&<source media="(max-width: 370px)" srcSet="/brand/ecopoint-compact.png"/>}
  <img src={'/brand/ecopoint-'+surface+'.png'} alt="ECOPOINT" width={640} height={134}/>
 </picture>;
}
