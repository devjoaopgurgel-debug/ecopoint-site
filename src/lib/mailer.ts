type MailConfig=
 | {provider:'resend';key:string;from:string}
 | {provider:'brevo';key:string;email:string;name:string};

export function configuredMailer(env:NodeJS.ProcessEnv=process.env):MailConfig|null{
 const provider=env.ECOPOINT_MAIL_PROVIDER??'resend';
 if(provider==='resend'&&env.RESEND_API_KEY&&env.MAIL_FROM)
  return {provider,key:env.RESEND_API_KEY,from:env.MAIL_FROM};
 if(provider==='brevo'&&env.BREVO_API_KEY&&env.BREVO_SENDER_EMAIL?.match(/^[^\s@]+@[^\s@]+\.[^\s@]+$/))
  return {provider,key:env.BREVO_API_KEY,email:env.BREVO_SENDER_EMAIL,name:env.BREVO_SENDER_NAME||'ECOPOINT'};
 return null;
}

export async function sendTransactionalMail(config:MailConfig,to:string,subject:string,link:string){
 const content=subject+'\n\n'+link;
 const request=config.provider==='brevo'
  ?{url:'https://api.brevo.com/v3/smtp/email',body:{
    sender:{email:config.email,name:config.name},to:[{email:to}],subject,textContent:content}}
  :{url:'https://api.resend.com/emails',body:{from:config.from,to,subject,text:content}};
 const headers=new Headers({'Content-Type':'application/json'});
 if(config.provider==='brevo')headers.set('api-key',config.key);
 else headers.set('Authorization','Bearer '+config.key);
 const response=await fetch(request.url,{method:'POST',headers,body:JSON.stringify(request.body),redirect:'error',signal:AbortSignal.timeout(8000)});
 if(!response.ok)throw new Error('Não foi possível entregar o e-mail.');
}
