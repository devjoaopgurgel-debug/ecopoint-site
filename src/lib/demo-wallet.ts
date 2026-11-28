import {demoStore} from './online-demo';
import {OperationError} from './operation-contract';

type Totals={earned:number;spent:number;cycles:number;grams:number;pet:number;metal:number;paper:number};
type Badge={code:string;label:string;value:number;goal:number;unit:string};
type Entry={id:string;label:string;amount:number;time:Date;grams:number|null};
type Reward={code:string;name:string;cost:number;claimed_at:Date|null};
export async function demoWallet(subject:string,page=1){
 const db=await demoStore().connect();
 try{
 await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
 const summary=await
  db.query<Totals>(`SELECT earned,cycles,grams,pet,metal,paper,
    (SELECT COALESCE(sum(cost),0) FROM online_demo.reward_claims WHERE subject=$1) AS spent
    FROM online_demo.progress WHERE subject=$1`,[subject]);
 const ledger=await db.query<Entry>(`SELECT * FROM (
   SELECT cycle_id AS id,material AS label,points AS amount,credited_at AS time,grams FROM online_demo.credits WHERE subject=$1
   UNION ALL SELECT c.id,r.name,-c.cost,c.claimed_at,NULL FROM online_demo.reward_claims c JOIN online_demo.reward_catalog r ON r.code=c.reward WHERE c.subject=$1
   ) AS entries ORDER BY time DESC,id DESC LIMIT 21 OFFSET $2`,[subject,20*(page-1)]);
 const badges=await db.query<Badge>('SELECT code,label,value,goal,unit FROM online_demo.badge_progress WHERE subject=$1 ORDER BY goal,code',[subject]);
 const rewards=await db.query<Reward>(`SELECT r.*,c.claimed_at FROM online_demo.reward_catalog r LEFT JOIN online_demo.reward_claims c
   ON c.reward=r.code AND c.subject=$1 ORDER BY r.cost`,[subject]);
 await db.query('COMMIT');
 const total=summary.rows[0]??{earned:0,spent:0,cycles:0,grams:0,pet:0,metal:0,paper:0};
 return {...total,balance:Number(total.earned)-Number(total.spent),ledger:ledger.rows.slice(0,20),more:ledger.rows.length>20,badges:badges.rows,rewards:rewards.rows};
 }catch(e){await db.query('ROLLBACK');throw e;}finally{db.release();}
}
export async function claimDemoReward(subject:string,code:string){
 try{const {rows:[claim]}=await demoStore().query<{id:string}>('SELECT online_demo.claim_reward($1,$2) AS id',[subject,code]);return claim;}
 catch(e){const state=(e as {code?:string}).code;
  if(state==='P1001')throw new OperationError('Saldo demonstrativo insuficiente.',409);
  if(state==='P0002')throw new OperationError('Recompensa demonstrativa indisponível.',404);throw e;
 }
}
export async function demoParticipation(subject:string){
 return (await demoStore().query('SELECT 1 FROM online_demo.credits WHERE subject=$1 LIMIT 1',[subject])).rowCount===1;
}
export async function walletIndicators(){
 return (await demoStore().query<{people:number;earned:number;grams:number;spent:number;claims:number;badges:number}>(`SELECT count(*) AS people,
 COALESCE(sum(earned),0) AS earned, COALESCE(sum(grams),0) AS grams,
 (SELECT COALESCE(sum(cost),0) FROM online_demo.reward_claims) AS spent,
 (SELECT count(*) FROM online_demo.reward_claims) AS claims,
 (SELECT count(*) FROM online_demo.badge_progress WHERE value>=goal) AS badges FROM online_demo.progress`)).rows[0];
}
