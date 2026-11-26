import {drizzle} from 'drizzle-orm/node-postgres';
import pg from 'pg';

const connectionString=process.env.DEMO_DATABASE_URL;
const pool=connectionString?new pg.Pool({connectionString,max:3,idleTimeoutMillis:10000,connectionTimeoutMillis:5000}):null;
export function demoDb(){
 if(!pool)throw new Error('DEMO_DATABASE_URL não configurada.');
 return drizzle(pool);
}
