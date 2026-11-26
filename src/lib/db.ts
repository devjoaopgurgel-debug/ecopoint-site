import {drizzle} from 'drizzle-orm/node-postgres';
import pg from 'pg';
export const pool=new pg.Pool({connectionString:process.env.DATABASE_URL,max:5,idleTimeoutMillis:10000,connectionTimeoutMillis:5000});
export const db=drizzle(pool);
