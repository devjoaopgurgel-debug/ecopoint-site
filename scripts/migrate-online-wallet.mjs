import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const sqlFile=name=>readFile(new URL('../infra/online-demo/'+name,import.meta.url),'utf8');

// Clients are supplied by the release operator. Only aggregate counts are returned.
export async function migrateOnlineWallet(identity,store,apply=false){
 const name=async db=>(await db.query('SELECT current_database() AS name')).rows[0].name;
 assert.equal(await name(identity),'neondb');assert.equal(await name(store),'ecopoint_online_demo');
 const ddl=await sqlFile('002_wallet.sql'),backfill=await sqlFile('backfill.sql');
 await identity.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
 try{
  await store.query('BEGIN');
  try{
   await store.query("SET LOCAL lock_timeout='5s'; SET LOCAL statement_timeout='25s'");
   await store.query('LOCK TABLE online_demo.cycles IN SHARE ROW EXCLUSIVE MODE');
   assert.equal((await store.query("SELECT to_regclass('online_demo.card_refunds') IS NULL AS initial")).rows[0].initial,true,'Carteira já atualizada para a revisão 003.');
   await store.query(ddl);
   const subjects=(await store.query("SELECT DISTINCT s.subject FROM online_demo.sessions s JOIN online_demo.cycles c ON s.id=c.session_id WHERE c.state='completed'")).rows.map(r=>r.subject);
   const ids=(await identity.query(`SELECT id FROM public."user" WHERE id=ANY($1::text[]) AND "emailVerified" AND NOT blocked
     AND email NOT LIKE 'qa-%@example.test'`,[subjects])).rows.map(r=>r.id);
   const imported=(await store.query(backfill,[ids])).rowCount;
   const repeats=(await store.query(backfill,[ids])).rowCount;
   assert.equal(repeats,0);
   const audit=(await store.query(`SELECT count(*)::int AS cycles,COALESCE(sum(c.simulated_points),0)::bigint AS points,
    count(*) FILTER(WHERE w.cycle_id IS NULL OR ROW(w.subject,w.points,w.grams,w.material,w.credited_at)
    IS DISTINCT FROM ROW(s.subject,c.simulated_points,c.weight,c.material,c.finished_at))::int AS divergent
    FROM online_demo.cycles c JOIN online_demo.sessions s ON s.id=c.session_id LEFT JOIN online_demo.credits w ON w.cycle_id=c.id
    WHERE c.state='completed' AND s.subject=ANY($1::text[])`,[ids])).rows[0];
   assert.equal(audit.divergent,0);
   const access=(await store.query(`SELECT has_table_privilege('ecopoint_demo_runtime','online_demo.credits','INSERT') AS credit_write,
    has_table_privilege('ecopoint_demo_runtime','online_demo.reward_claims','INSERT') AS direct_claim,
    has_function_privilege('ecopoint_demo_runtime','online_demo.claim_reward(text,text)','EXECUTE') AS redeem`)).rows[0];
   assert.deepEqual(access,{credit_write:false,direct_claim:false,redeem:true});
   await store.query(apply?'COMMIT':'ROLLBACK');
   return {applied:apply,eligibleAccounts:ids.length,skippedSubjects:subjects.length-ids.length,inserted:imported,repeated:repeats,...audit,access};
  }catch(e){await store.query('ROLLBACK');throw e;}
 }finally{await identity.query('ROLLBACK');}
}
