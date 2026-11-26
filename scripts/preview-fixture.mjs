import {randomBytes,randomUUID,createHash} from 'node:crypto';
import pg from 'pg';
const url=new URL(process.env.DATABASE_URL??'postgresql://missing@missing');
if(url.hostname!=='127.0.0.1'||url.pathname!=='/ecopoint_preview')throw Error('Somente banco de prévia local.');
const pool=new pg.Pool({connectionString:url.href});
try{
 const user=(await pool.query("SELECT id FROM \"user\" WHERE email LIKE 'marina-%@example.test' ORDER BY \"createdAt\" DESC LIMIT 1")).rows[0];
 if(!user)throw Error('Conta de captura ainda não criada.');
 if(process.argv.includes('--admin')){await pool.query('UPDATE "user" SET role=$1 WHERE id=$2',['admin',user.id]);console.log('Perfil sintético promovido.');}
 else{
  const code='ECO-'+randomBytes(16).toString('hex').toUpperCase();
  const qr=(await pool.query('INSERT INTO qr_identifier(user_id,code) VALUES($1,$2) ON CONFLICT(user_id) DO UPDATE SET user_id=excluded.user_id RETURNING code',[user.id,code])).rows[0].code;
  const credential=randomBytes(32).toString('base64url');
  await pool.query("INSERT INTO machines(name,kind,token_hash) VALUES('Bancada local de teste','real',$1)",[createHash('sha256').update(credential).digest('hex')]);
  const machine=async(path,body)=>{
   const r=await fetch('http://127.0.0.1:3000/api/v1/machine/'+path,{method:'POST',headers:{Authorization:'Bearer '+credential,'Content-Type':'application/json'},body:JSON.stringify(body)});
   if(!r.ok)throw Error('Operação de teste rejeitada: '+r.status);
   return r.json();
  };
  for(const [material,weight] of [['PET',240],['METAL',85],['PAPEL',160]]){
   const session=await machine('identify',{code:qr});
   await machine('deposit',{sessionId:session.id,operationId:randomUUID(),material,weight});
  }
  console.log('Três depósitos sintéticos cadastrados pela API.');
 }
}finally{await pool.end();}
