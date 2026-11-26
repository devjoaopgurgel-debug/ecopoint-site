function localDemoDatabase(){
 try{
  const url=new URL(process.env.DATABASE_URL??'');
  return url.hostname==='127.0.0.1'&&url.port==='55491'&&url.pathname==='/ecopoint_2am_demo';
 }catch{return false;}
}
export const isFairDemo=process.env.ECOPOINT_LOCAL_DEMO==='true'&&process.env.NODE_ENV!=='production'&&localDemoDatabase();
export const signedCertificates=process.env.ECOPOINT_CERT_SIGNATURES_APPROVED==='true';
