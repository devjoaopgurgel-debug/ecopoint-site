import {drizzle} from 'drizzle-orm/node-postgres';
import pg from 'pg';
if(process.env.ECOPOINT_LOCAL_DEMO==='true'||(process.env.DATABASE_URL&&new URL(process.env.DATABASE_URL).pathname==='/ecopoint_2am_demo')){
 throw new Error('A instalação antiga da feira foi desativada.');
}
export const pool=new pg.Pool({connectionString:process.env.DATABASE_URL,max:5,idleTimeoutMillis:10000,connectionTimeoutMillis:5000});
export const db=drizzle(pool);
