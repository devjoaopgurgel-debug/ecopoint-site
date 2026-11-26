import type {NextConfig} from 'next';

const config: NextConfig = {
 poweredByHeader:false,
 devIndicators:false,
 outputFileTracingIncludes:{'/api/certificados/*':['./resources/certificate/**/*']},
 distDir:process.env.ECOPOINT_LOCAL_DEMO==='true'?'.local/2am-demo/next':process.env.ECOPOINT_TEST_ALT_BUILD==='true'?'.local/next-email-test':'.next',
 async headers(){
  return [{source:'/:path*',headers:[
   {key:'X-Content-Type-Options',value:'nosniff'},
   {key:'Referrer-Policy',value:'same-origin'},
   {key:'X-Frame-Options',value:'DENY'},
  ]}];
 },
};
export default config;
