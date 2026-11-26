import {betterAuth} from 'better-auth';
import {pool} from './db';
import {appendFile} from 'node:fs/promises';
export const verificationRequired=process.env.REQUIRE_EMAIL_VERIFICATION==='true'||process.env.VERCEL_ENV==='production';
const localMail=process.env.NODE_ENV!=='production' ? process.env.ECOPOINT_TEST_MAILBOX : undefined;
export const mailEnabled=Boolean(localMail||(process.env.RESEND_API_KEY&&process.env.MAIL_FROM));
export const productionAuthUnavailable=process.env.VERCEL_ENV==='production'&&(!mailEnabled||!process.env.BETTER_AUTH_SECRET||!process.env.BETTER_AUTH_URL);
async function sendMail(to:string,subject:string,url:string){
 if(localMail){await appendFile(localMail,JSON.stringify({to,subject,url})+'\n');return;}
 if(!mailEnabled)throw new Error('Serviço de e-mail indisponível.');
 const result=await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:'Bearer '+process.env.RESEND_API_KEY,'Content-Type':'application/json'},body:JSON.stringify({from:process.env.MAIL_FROM,to,subject,text:subject+'\n\n'+url}),signal:AbortSignal.timeout(8000)});
 if(!result.ok)throw new Error('Não foi possível entregar o e-mail.');
}
export const auth=betterAuth({
 database:pool,
 baseURL:process.env.BETTER_AUTH_URL,
 secret:process.env.BETTER_AUTH_SECRET,
 advanced:{ipAddress:{ipAddressHeaders:[process.env.VERCEL?'x-vercel-forwarded-for':'x-forwarded-for']}},
 user:{changeEmail:{enabled:mailEnabled,sendChangeEmailConfirmation:async({user,url})=>sendMail(user.email,'Confirmar alteração de e-mail ECOPOINT',url)},additionalFields:{termsVersion:{type:'string',required:true}}},
 rateLimit:{enabled:true,storage:'database',window:60,max:35,customRules:{'/sign-in/email':{window:60,max:6},'/sign-up/email':{window:300,max:5},'/request-password-reset':{window:300,max:3},'/send-verification-email':{window:300,max:3}}},
 emailAndPassword:{enabled:true,minPasswordLength:10,maxPasswordLength:128,requireEmailVerification:verificationRequired,revokeSessionsOnPasswordReset:true,
  sendResetPassword:async({user,url})=>sendMail(user.email,'Recuperar senha ECOPOINT',url)},
 emailVerification:{sendOnSignUp:verificationRequired,sendVerificationEmail:async({user,url})=>sendMail(user.email,'Verificar e-mail ECOPOINT',url)}
});
