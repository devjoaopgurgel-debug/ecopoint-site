import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {spawn} from 'node:child_process';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
const address='http://127.0.0.1:3002';
const db=new URL(process.env.DATABASE_URL??'postgresql://invalid@invalid/invalid');
if(db.hostname!=='127.0.0.1'||!db.pathname.startsWith('/ecopoint_')||!process.env.ECOPOINT_TEST_MAILBOX)throw Error('Exige ambiente de teste local.');
const server=spawn(process.execPath,[resolve('node_modules/next/dist/bin/next'),'dev','--hostname','127.0.0.1','-p','3002'],{
 stdio:'inherit',env:{...process.env,BETTER_AUTH_URL:address,REQUIRE_EMAIL_VERIFICATION:'true',ECOPOINT_TEST_ALT_BUILD:'true',ECOPOINT_LOCAL_DEMO:'false'}
});
const tag=randomUUID();
const email=tag+'@example.test';
const password='Ecopoint-'+tag;
const call=(path,body)=>fetch(address+path,{redirect:'manual',method:body?'POST':'GET',headers:{Origin:address,'X-Forwarded-For':'127.40.'+parseInt(tag.slice(0,2),16)+'.'+parseInt(tag.slice(2,4),16),...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined});
try{
 let ready=false;
 for(let i=0;i<40;i++){try{ready=(await call('/')).ok;if(ready)break;}catch{}await new Promise(r=>setTimeout(r,300));}
 assert.ok(ready);
 const signup=await call('/api/auth/sign-up/email',{name:'Verificação de Teste',email,password,confirmPassword:password,accept:true});
 assert.equal(signup.status,200);
 assert.equal((await signup.json()).token,null);
 assert.equal((await call('/api/auth/sign-in/email',{email,password})).status,403);
 const messages=(await readFile(process.env.ECOPOINT_TEST_MAILBOX,'utf8')).trim().split('\n').map(JSON.parse);
 const mail=messages.findLast(x=>x.to===email&&x.subject.includes('Verificar'));
 assert.ok(mail);
 const url=new URL(mail.url);
 assert.equal(url.origin,address);
 const verification=await call(url.pathname+url.search);
 assert.ok(verification.ok||[302,303,307].includes(verification.status));
 assert.equal((await call('/api/auth/sign-in/email',{email,password})).status,200);
 console.log('✓ E-mail não verificado bloqueado, confirmação por link e login liberado.');
}finally{server.kill();}
