import {test} from 'node:test';
import assert from 'node:assert/strict';
import {configuredMailer,sendTransactionalMail} from '../src/lib/mailer.ts';
test('preserva Resend e exige configuração explícita para Brevo',()=>{
 assert.deepEqual(configuredMailer({RESEND_API_KEY:'synthetic',MAIL_FROM:'Local <test@example.test>'}),
  {provider:'resend',key:'synthetic',from:'Local <test@example.test>'});
 assert.equal(configuredMailer({ECOPOINT_MAIL_PROVIDER:'brevo',RESEND_API_KEY:'synthetic',MAIL_FROM:'test@example.test'}),null);
 assert.equal(configuredMailer({ECOPOINT_MAIL_PROVIDER:'brevo',BREVO_API_KEY:'synthetic',BREVO_SENDER_EMAIL:'bad'}),null);
});
test('usa HTTPS direto e envia os campos aceitos pelos dois provedores',async t=>{
 const observed=[];
 t.mock.method(globalThis,'fetch',async (url,init)=>{
  observed.push({url,headers:Object.fromEntries(init.headers),body:JSON.parse(init.body),redirect:init.redirect});
  return Response.json({});
 });
 const link='https://example.test/verify';
 const target='participante@example.test';
 await sendTransactionalMail({provider:'resend',key:'synthetic',from:'test@example.test'},target,'Verificar',link);
 await sendTransactionalMail({provider:'brevo',key:'synthetic',email:'test@example.test',name:'ECOPOINT'},target,'Verificar',link);
 assert.deepEqual(observed[0].body,{from:'test@example.test',to:target,subject:'Verificar',text:'Verificar\n\n'+link});
 assert.deepEqual(observed[1].body,{sender:{email:'test@example.test',name:'ECOPOINT'},to:[{email:target}],subject:'Verificar',textContent:'Verificar\n\n'+link});
 assert.deepEqual(observed.map(row=>[row.url,row.redirect]),[['https://api.resend.com/emails','error'],['https://api.brevo.com/v3/smtp/email','error']]);
 assert.equal(observed[1].headers['api-key'],'synthetic');
});
test('rejeição do provedor não expõe o corpo da resposta',async t=>{
 t.mock.method(globalThis,'fetch',async()=>Response.json({secret:'never show'}, {status:403}));
 await assert.rejects(sendTransactionalMail({provider:'resend',key:'synthetic',from:'test@example.test'},
  'participante@example.test','Verificar','https://example.test/verify'),{message:'Não foi possível entregar o e-mail.'});
});
