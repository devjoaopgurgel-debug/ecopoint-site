import pg from 'pg';
const url=process.env.DATABASE_URL;
const email=process.env.ECOPOINT_BOOTSTRAP_ADMIN_EMAIL?.trim().toLowerCase();
if(!url||!email)throw new Error('Configure DATABASE_URL e ECOPOINT_BOOTSTRAP_ADMIN_EMAIL.');
const pool=new pg.Pool({connectionString:url});
const client=await pool.connect();
try{
 await client.query('BEGIN');
 await client.query('SELECT pg_advisory_xact_lock(246002)');
 const candidate=(await client.query('SELECT id,role FROM "user" WHERE email=$1 AND "emailVerified" AND NOT blocked FOR UPDATE',[email])).rows[0];
 if(!candidate)throw new Error('Cadastre e verifique a primeira conta antes de promovê-la.');
 if(candidate.role!=='admin'){
  if((await client.query('SELECT 1 FROM "user" WHERE role=$1 AND NOT blocked LIMIT 1',['admin'])).rowCount)throw new Error('Já existe administração ativa. Use a alteração auditada do painel.');
  await client.query('UPDATE "user" SET role=$2 WHERE id=$1',[candidate.id,'admin']);
  await client.query('DELETE FROM session WHERE "userId"=$1',[candidate.id]);
  await client.query('INSERT INTO audit_log(actor_id,action,target,details) VALUES($1,$2,$1,$3)',[candidate.id,'bootstrap_admin',JSON.stringify({reason:'Configuração inicial autorizada no terminal'})]);
 }
 await client.query('COMMIT');
 console.log('Conta administrativa configurada.');
}catch(error){
 await client.query('ROLLBACK');
 throw error;
}finally{
 client.release();
 await pool.end();
}
