import pg from 'pg';
import {z} from 'zod';
import {demonstrationGrams,pointsFor} from './conversion';
import {materials,OperationError,secretHash} from './operation-contract';

type Cycle={
 id:string; session_id:string|null; material:keyof typeof demonstrationGrams;
 weight:number; simulated_points:number; state:'started'|'completed'|'cancelled';
 elapsed:boolean; fresh:boolean;
};
type Identification={subject:string;qr_hash:string;fresh:boolean};
const rates={PET:10,METAL:5,PAPEL:10} as const;
const start=z.object({requestId:z.uuid(),material:z.enum(materials)}).strict();
const linkedStart=start.extend({sessionId:z.uuid()});
const anonymousCycle=z.object({id:z.uuid()}).strict();
const linkedCycle=anonymousCycle.extend({sessionId:z.uuid()});

export const onlineDemoEnabled=process.env.ECOPOINT_ONLINE_DEMO==='true';
function unavailable():never {throw new OperationError('Integração online indisponível.',503);}
function config(value:string|undefined,database:string,user:string){
 if(!value)unavailable();
 let url:URL;
 try{url=new URL(value);}catch{unavailable();}
 const local=process.env.NODE_ENV!=='production'&&url.hostname==='127.0.0.1'&&url.port==='55496';
 const hosted=url.hostname.endsWith('.neon.tech')&&url.searchParams.get('sslmode')==='verify-full'&&(!url.port||url.port==='5432');
 if(!['postgres:','postgresql:'].includes(url.protocol)||(!local&&!hosted)||
  url.pathname!=='/'+database||url.username!==user||!url.password)unavailable();
 return {host:url.hostname,port:Number(url.port||5432),database,user,password:decodeURIComponent(url.password),
  ssl:local?false:{rejectUnauthorized:true},enableChannelBinding:true,max:3,connectionTimeoutMillis:4500,
  idleTimeoutMillis:10000,allowExitOnIdle:true,query_timeout:9000};
}
let pools:{store:pg.Pool;identity:pg.Pool}|undefined;
function connections(){
 // Never fall back to DATABASE_URL or to the offline fair pool.
 if(!onlineDemoEnabled||process.env.ECOPOINT_LOCAL_DEMO==='true')unavailable();
 if(!pools){
  const storage=config(process.env.ONLINE_DEMO_DATABASE_URL,'ecopoint_online_demo','ecopoint_demo_runtime');
  const identity=config(process.env.ONLINE_DEMO_IDENTITY_DATABASE_URL,'neondb','ecopoint_demo_identity');
  pools={store:new pg.Pool(storage),identity:new pg.Pool(identity)};
  for(const pool of Object.values(pools))pool.on('error',()=>{});
 }
 return pools;
}
async function checkStore(client:pg.PoolClient){
 const {rows:[row]}=await client.query<{ok:boolean}>(`SELECT current_database()='ecopoint_online_demo'
  AND current_user='ecopoint_demo_runtime' AND EXISTS(SELECT FROM online_demo.installation WHERE version=1) AS ok`);
 if(!row?.ok)unavailable();
}
async function identification(client:pg.PoolClient,pool:pg.Pool,id:string){
 const {rows:[session]}=await client.query<Identification>(`SELECT subject,qr_hash,expires_at>now() AS fresh
  FROM online_demo.sessions WHERE id=$1`,[id]);
 if(!session?.fresh)throw new OperationError('Identificação expirada. Leia o QR novamente.',403);
 const {rows:[match]}=await pool.query<{name:string|null}>('SELECT demo_identity.display_name($1,$2) AS name',[session.subject,session.qr_hash]);
 if(match?.name==null)throw new OperationError('Identificação revogada. Leia o QR novamente.',403);
 return {subject:session.subject,firstName:match.name};
}
async function balance(client:pg.PoolClient,subject:string){
 const {rows:[row]}=await client.query<{available:string}>(`SELECT
 COALESCE((SELECT sum(points) FROM online_demo.credits WHERE subject=$1),0)
 -COALESCE((SELECT sum(cost) FROM online_demo.card_charges WHERE subject=$1 AND refunded_at IS NULL),0) AS available`,[subject]);
 return Number(row.available);
}
function result(cycle:Cycle){
 const points=cycle.state==='cancelled'?0:cycle.simulated_points;
 return {id:cycle.id,state:cycle.state,status:cycle.state,material:cycle.material,
  weight:cycle.weight,simulated_grams:cycle.weight,points,simulated_points:points,
  origin:'demo',scope:'online',realCredits:0};
}
function cycleFor(cycle:Cycle|undefined,session:string|null){
 if(!cycle||cycle.session_id!==session)throw new OperationError('Ciclo não encontrado.',404);
 return cycle;
}
export async function onlineDemoOperation(action:string,body:unknown){
 const {store,identity}=connections();
 const client=await store.connect();
 try{
  await checkStore(client);
  if(action==='status'){
   const {rows:[row]}=await identity.query<{ok:boolean}>(`SELECT current_database()='neondb'
    AND current_user='ecopoint_demo_identity' AND has_function_privilege(current_user,'demo_identity.resolve(text)','EXECUTE')
    AND has_function_privilege(current_user,'demo_identity.valid(text,text)','EXECUTE') AS ok`);
   if(!row?.ok)unavailable();
   return {mode:'online'};
  }
  if(action==='fair-identify'){
   const {code}=z.object({code:z.string().trim().toUpperCase().regex(/^ECO-[A-F0-9]{32}$/)}).strict().parse(body);
   const {rows:[budget]}=await client.query<{attempts:number}>(`UPDATE online_demo.identify_budget SET
    attempts=CASE WHEN date_trunc('minute',minute)<date_trunc('minute',now()) THEN 1 ELSE LEAST(attempts+1,61) END,
    minute=date_trunc('minute',now()) WHERE id=true RETURNING attempts`);
   if(!budget||budget.attempts>60)throw new OperationError('Aguarde antes de tentar novamente.',429);
   const {rows:[account]}=await identity.query<{id:string|null}>('SELECT demo_identity.resolve($1) AS id',[code]);
   if(!account?.id)throw new OperationError('Código indisponível ou substituído.',404);
   const {rows:[session]}=await client.query(`INSERT INTO online_demo.sessions(subject,qr_hash) VALUES($1,$2) RETURNING id,expires_at`,
    [account.id,secretHash(code)]);
   const person=await identification(client,identity,session.id);
   return {sessionId:session.id,expiresAt:session.expires_at,firstName:person.firstName,balance:await balance(client,person.subject),scope:'online'};
  }
  if(action==='result'){
   const {id}=anonymousCycle.parse(body);
   const {rows:[cycle]}=await client.query<Cycle>('SELECT * FROM online_demo.cycles WHERE id=$1 AND session_id IS NULL',[id]);
   return result(cycleFor(cycle,null));
  }

  await client.query('BEGIN');
  try{
   await client.query("SET LOCAL statement_timeout='5s'; SET LOCAL lock_timeout='2s'");
   let cycle:Cycle;
   let person:{subject:string;firstName:string}|undefined;
   if(action==='fair-start'||action==='start'){
    const input=action==='fair-start'?linkedStart.parse(body):{...start.parse(body),sessionId:null};
    if(input.sessionId){
     await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,487222))',[input.sessionId]);
     await identification(client,identity,input.sessionId);
    }
    const checkMatch=(row:Cycle|undefined)=>{
     if(!row)unavailable();
     if(row.session_id!==input.sessionId||row.material!==input.material)throw new OperationError('Identificador de operação já utilizado.');
     return row;
    };
    const previous=async()=>(await client.query<Cycle>('SELECT * FROM online_demo.cycles WHERE request_id=$1',[input.requestId])).rows[0];
    const prior=await previous();
    if(prior)cycle=checkMatch(prior);
    else{
     if(input.sessionId&&(await client.query("SELECT 1 FROM online_demo.cycles WHERE session_id=$1 AND state='started' AND started_at>now()-interval '20 minutes'",[input.sessionId])).rowCount)
      throw new OperationError('Já existe um ciclo em andamento.');
     const grams=demonstrationGrams[input.material];
     const {rows:[inserted]}=await client.query<Cycle>(`INSERT INTO online_demo.cycles(request_id,session_id,material,weight,simulated_points)
      VALUES($1,$2,$3,$4,$5) ON CONFLICT(request_id) DO NOTHING RETURNING *`,
      [input.requestId,input.sessionId,input.material,grams,pointsFor(grams,rates[input.material])]);
     cycle=inserted??checkMatch(await previous());
    }
   }else{
    if(!['fair-complete','fair-cancel','complete'].includes(action))throw new OperationError('Operação desconhecida.',404);
    const input=action==='complete'?{...anonymousCycle.parse(body),sessionId:null}:linkedCycle.parse(body);
    const {rows:[row]}=await client.query<Cycle>(`SELECT *,started_at<=now()-interval '20 seconds' AS elapsed,
     started_at>now()-interval '20 minutes' AS fresh FROM online_demo.cycles WHERE id=$1 FOR UPDATE`,[input.id]);
    cycle=cycleFor(row,input.sessionId);
    if(action==='fair-cancel'){
     if(cycle.state==='started'){
      await client.query("UPDATE online_demo.cycles SET state='cancelled',finished_at=now() WHERE id=$1",[input.id]);
      cycle.state='cancelled';
     }
    }else{
     if(input.sessionId)person=await identification(client,identity,input.sessionId);
     if(cycle.state!=='completed'){
      if(cycle.state!=='started'||!cycle.elapsed||!cycle.fresh)throw new OperationError('O ciclo ainda não pode ser concluído.');
      await client.query("UPDATE online_demo.cycles SET state='completed',finished_at=now() WHERE id=$1",[input.id]);
      cycle.state='completed';
     }
    }
   }
   const display=person&&cycle.state==='completed'?{firstName:person.firstName,balance:await balance(client,person.subject)}:{};
   await client.query('COMMIT');
   return {...result(cycle),...display};
  }catch(error){await client.query('ROLLBACK');throw error;}
 }finally{client.release();}
}

type HistoryRow={id:string;material:string;weight:number;points:number;state:string;time:Date};
export async function personalSimulations(subject:string){
 const {rows}=await connections().store.query<HistoryRow>(`SELECT c.id,c.material,c.weight,
  CASE WHEN c.state='completed' THEN c.simulated_points ELSE 0 END AS points,
  CASE WHEN c.state='started' AND (s.expires_at<=now() OR c.started_at<=now()-interval '20 minutes') THEN 'expired' ELSE c.state END AS state,
  COALESCE(c.finished_at,c.started_at) AS time FROM online_demo.cycles c
  JOIN online_demo.sessions s ON c.session_id=s.id WHERE s.subject=$1
  ORDER BY time DESC,c.id DESC LIMIT 30`,[subject]);
 return rows;
}
export async function simulationTotals(){
 const {rows}=await connections().store.query<{material:string;operations:number;completed:number;grams:number;points:number;cancelled:number;last:Date}>(`
  SELECT material,count(*)::int AS operations,count(*) FILTER(WHERE state='completed')::int AS completed,
   COALESCE(sum(weight) FILTER(WHERE state='completed'),0)::int AS grams,
   COALESCE(sum(simulated_points) FILTER(WHERE state='completed'),0)::int AS points,
   count(*) FILTER(WHERE state='cancelled')::int AS cancelled,max(COALESCE(finished_at,started_at)) AS last
  FROM online_demo.cycles GROUP BY material ORDER BY material`);
 return rows;
}

export const demoStore=()=>connections().store;
