import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {redeem,OperationError} from '../src/lib/operations';
import {pool} from '../src/lib/db';
async function run(){
 try{
  const [, ,user,reward]=process.argv;
  const request=randomUUID();
  const competing=await Promise.allSettled([redeem(user,reward,request),redeem(user,reward,request),redeem(user,reward,randomUUID())]);
  const fulfilled=competing.filter(x=>x.status==='fulfilled');
  // One purchase wins. If both calls using the same ID win, they return the same row.
  assert.ok(fulfilled.length>=1);
  assert.equal(new Set(fulfilled.map(x=>x.value)).size,1);
  const failure=competing.find(x=>x.status==='rejected');
  assert.ok(failure?.reason instanceof OperationError);
 }finally{await pool.end();}
}
void run().catch(error=>{console.error(error);process.exitCode=1;});
