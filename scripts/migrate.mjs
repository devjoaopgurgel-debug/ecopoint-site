import pg from 'pg';
import {readdir,readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
const url=process.env.DATABASE_URL_DIRECT || process.env.DATABASE_URL;
if(!url) throw new Error('Configure DATABASE_URL_DIRECT ou DATABASE_URL.');
const pool=new pg.Pool({connectionString:url});
try {
 const db=await pool.connect();
 try{
  await db.query('BEGIN');
  await db.query('SELECT pg_advisory_xact_lock(8174520)');
  await db.query('CREATE TABLE IF NOT EXISTS ecopoint_migrations (file text PRIMARY KEY, sha256 text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())');
  const folder=new URL('../migrations/',import.meta.url);
  for(const file of (await readdir(folder)).filter(x=>x.endsWith('.sql')).sort()){
   const content=await readFile(new URL(file,folder),'utf8');
   const hash=createHash('sha256').update(content).digest('hex');
   const {rows}=await db.query('SELECT sha256 FROM ecopoint_migrations WHERE file=$1',[file]);
   if(rows[0]){if(rows[0].sha256!==hash)throw new Error('Migração alterada: '+file);continue;}
   await db.query(content);
   await db.query('INSERT INTO ecopoint_migrations(file,sha256) VALUES($1,$2)',[file,hash]);
   console.log(file);
  }
  await db.query('COMMIT');
 }catch(e){await db.query('ROLLBACK');throw e}finally{db.release()}
}finally{await pool.end()}
