import {demoStore} from './online-demo';

type Totals={earned:number;spent:number;cycles:number;grams:number;pet:number;metal:number;paper:number};
type Badge={code:string;label:string;value:number;goal:number;unit:string};
type Entry={id:string;label:string;amount:number;time:Date;grams:number|null};
export async function demoWallet(subject:string,page=1){
 const db=await demoStore().connect();
 try{
 await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
 const summary=await
  db.query<Totals>(`SELECT earned,cycles,grams,pet,metal,paper,
    (SELECT COALESCE(sum(cost),0) FROM online_demo.card_charges WHERE subject=$1 AND refunded_at IS NULL) AS spent
    FROM online_demo.progress WHERE subject=$1`,[subject]);
 const ledger=await db.query<Entry>(`SELECT * FROM (
   SELECT cycle_id AS id,material AS label,points AS amount,credited_at AS time,grams FROM online_demo.credits WHERE subject=$1
   UNION ALL SELECT c.id,r.name,-c.cost,c.claimed_at,NULL FROM online_demo.reward_claims c JOIN online_demo.reward_catalog r ON r.code=c.reward WHERE c.subject=$1
   UNION ALL SELECT c.id,r.name,c.cost,c.refunded_at,NULL FROM online_demo.card_charges c JOIN online_demo.reward_catalog r ON r.code=c.reward WHERE c.subject=$1 AND c.refunded_at IS NOT NULL
   ) AS entries ORDER BY time DESC,id DESC LIMIT 21 OFFSET $2`,[subject,20*(page-1)]);
 const badges=await db.query<Badge>('SELECT code,label,value,goal,unit FROM online_demo.badge_progress WHERE subject=$1 ORDER BY goal,code',[subject]);
 await db.query('COMMIT');
 const total=summary.rows[0]??{earned:0,spent:0,cycles:0,grams:0,pet:0,metal:0,paper:0};
 return {...total,balance:Number(total.earned)-Number(total.spent),ledger:ledger.rows.slice(0,20),more:ledger.rows.length>20,badges:badges.rows};
 }catch(e){await db.query('ROLLBACK');throw e;}finally{db.release();}
}
export async function walletIndicators(){
 return (await demoStore().query<{people:number;earned:number;grams:number;spent:number;claims:number;badges:number}>(`SELECT count(*) AS people,
 COALESCE(sum(earned),0) AS earned, COALESCE(sum(grams),0) AS grams,
 (SELECT COALESCE(sum(cost),0) FROM online_demo.card_charges WHERE refunded_at IS NULL) AS spent,
 (SELECT count(*) FROM online_demo.reward_claims) AS claims,
 (SELECT count(*) FROM online_demo.badge_progress WHERE value>=goal) AS badges FROM online_demo.progress`)).rows[0];
}
