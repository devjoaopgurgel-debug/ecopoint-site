import pg from 'pg';
import {createHash} from 'node:crypto';
import {mkdir, readFile, readdir, writeFile} from 'node:fs/promises';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';

const host = 'ep-withered-salad-bd9ddu7q.c-8.us-east-2.aws.neon.tech';
const target = { project:'ecopoint-production', branch:'production', host, database:'neondb', owner:'neondb_owner' };
const app = 'ecopoint_app';
const migrationsFolder = new URL('../migrations/', import.meta.url);
const reportFolder = new URL('../.local/neon-production/', import.meta.url);
const lock = 8174520;
const source = file => new URL(file, reportFolder);
class SafeError extends Error {}
const requireMatch = (value, reason) => { if (!value) throw new SafeError(reason); };
const digest = value => createHash('sha256').update(value).digest('hex');
const quote = value => '"' + value.replaceAll('"','""') + '"';
async function migrationFiles() {
 const files = (await readdir(migrationsFolder)).filter(file=>file.endsWith('.sql')).sort();
 requireMatch(JSON.stringify(files)===JSON.stringify(['001_core.sql','002_final_funcional.sql','003_qr_rotation.sql','004_machine_events.sql']), 'A lista difere do pacote FINAL FUNCIONAL.');
 return Promise.all(files.map(async file=>{
  const sql = await readFile(new URL(file,migrationsFolder),'utf8');
  return {file,sql,sha256:digest(sql)};
 }));
}
function connection(secret, pooled=false) {
 const client=new pg.Client({
  host:pooled ? host.replace('.','-pooler.') : host, port:5432, database:target.database,
  user:pooled ? app : target.owner, password:secret, ssl:{rejectUnauthorized:true},
  enableChannelBinding:true, connectionTimeoutMillis:18000, application_name:'ecopoint-production-setup'
 });
 client.on('error',()=>{});
 return client;
}
async function verifyIdentity(client, expectedRole) {
 await client.connect();
 const connectionStream=client.connection.stream;
 requireMatch(connectionStream.encrypted && connectionStream.authorized,'A identidade TLS do servidor não foi autenticada.');
 const {rows:[info]}=await client.query(`SELECT current_database() AS database, session_user AS "role",
  pg_is_in_recovery() AS replica, current_setting('server_version_num')::int AS "serverVersion",
  current_setting('transaction_read_only') AS "readOnly"`);
 requireMatch(info.database===target.database&&info.role===expectedRole&&!info.replica&&info.serverVersion>=160000&&info.readOnly==='off','O nome do banco, a role ou o estado do servidor diverge do esperado.');
 return info;
}
async function inspect(client) {
 const {rows:[result]}=await client.query(`SELECT 
  ARRAY(SELECT n.nspname||'.'||c.relname FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname IN ('public','demo') AND c.relkind IN ('r','p','v','m','f','S')
    AND NOT EXISTS(SELECT FROM pg_depend d WHERE d.classid='pg_class'::regclass AND d.objid=c.oid AND d.deptype='e')
    ORDER BY 1) AS relations,
  EXISTS (SELECT 1 FROM pg_namespace WHERE nspname='demo') AS "demoSchema",
  EXISTS (SELECT 1 FROM pg_roles WHERE rolname='ecopoint_app') AS "appExists"`);
 return result;
}
async function review(client, info, files) {
 const state=await inspect(client);
 requireMatch(!state.relations.length&&!state.demoSchema&&!state.appExists, 'Há objetos ou uma role ECOPOINT no destino. Inspeção manual é necessária antes de qualquer alteração.');
 return {destination:target,server:info,state,migrations:files.map(({file,sha256})=>({file,sha256}))};
}
async function save(file, value) {
 await mkdir(reportFolder,{recursive:true});
 await writeFile(source(file),JSON.stringify(value,null,2)+'\n',{encoding:'utf8'});
}

const permissions = new Map([
 ['user','SELECT INSERT UPDATE'], ['session','SELECT INSERT UPDATE DELETE'], ['account','SELECT INSERT UPDATE'],
 ['verification','SELECT INSERT UPDATE DELETE'], ['rateLimit','SELECT INSERT UPDATE'], ['qr_identifier','SELECT INSERT UPDATE'],
 ['machines','SELECT INSERT UPDATE'], ['machine_sessions','SELECT INSERT UPDATE'], ['machine_events','SELECT INSERT UPDATE'],
 ['machine_identify_limits','SELECT INSERT UPDATE'], ['deposits','SELECT INSERT UPDATE'], ['point_rules','SELECT UPDATE'],
 ['point_wallets','SELECT INSERT UPDATE'], ['point_entries','SELECT INSERT'], ['audit_log','SELECT INSERT'],
 ['rewards','SELECT UPDATE'], ['redemptions','SELECT INSERT UPDATE'], ['certificate_settings','SELECT UPDATE'],
 ['certificates','SELECT INSERT UPDATE'], ['badges','SELECT UPDATE'], ['badge_claims','SELECT INSERT'], ['profile_badges','SELECT INSERT UPDATE DELETE']
]);
const expectedFile = new URL('neon-schema-reference.json',import.meta.url);
async function schema(client) {
 const tables = [...permissions.keys(),'ecopoint_migrations','operations','fair_sessions','fair_cycles'];
 const relevant = "n.nspname IN ('public','demo') AND c.relkind IN ('r','p') AND c.relname=ANY($1::text[])";
 const query = async sql=>(await client.query(sql,[tables])).rows;
 const columns=await query(`SELECT n.nspname AS scheme,c.relname AS "table",a.attname AS name,
  format_type(a.atttypid,a.atttypmod) AS type,a.attnotnull AS required,pg_get_expr(d.adbin,d.adrelid) AS "default"
  FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace JOIN pg_attribute a ON a.attrelid=c.oid
  LEFT JOIN pg_attrdef d ON d.adrelid=c.oid AND d.adnum=a.attnum WHERE ${relevant}
  AND a.attnum>0 AND NOT a.attisdropped ORDER BY n.nspname COLLATE "C",c.relname COLLATE "C",a.attnum`);
 const constraints=await query(`SELECT n.nspname AS scheme,c.relname AS "table",r.conname AS name,
  r.contype AS kind,r.convalidated AS valid,pg_get_constraintdef(r.oid) AS definition
  FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace JOIN pg_constraint r ON r.conrelid=c.oid
  WHERE ${relevant} AND r.contype IN ('c','f','p','u','x') ORDER BY n.nspname COLLATE "C",c.relname COLLATE "C",r.conname COLLATE "C"`);
 const indexes=await query(`SELECT n.nspname AS scheme,c.relname AS "table",x.relname AS name, i.indisvalid AND i.indisready AS valid,
  pg_get_indexdef(i.indexrelid) AS definition
  FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace JOIN pg_index i ON i.indrelid=c.oid
  JOIN pg_class x ON x.oid=i.indexrelid WHERE ${relevant} ORDER BY n.nspname COLLATE "C",c.relname COLLATE "C",x.relname COLLATE "C"`);
 return {columns,constraints,indexes};
}
async function applyMigrations(client, files) {
 await client.query(`CREATE TABLE public.ecopoint_migrations (file text PRIMARY KEY, sha256 text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())`);
 for(const {file,sql,sha256} of files){
  await client.query(sql);
  await client.query('INSERT INTO public.ecopoint_migrations(file,sha256) VALUES ($1,$2)',[file,sha256]);
 }
}
async function verifySchema(client, files) {
 const actual=await schema(client);
 const reference=JSON.parse(await readFile(expectedFile,'utf8'));
 for(const key of ['columns','constraints','indexes']){
  requireMatch(JSON.stringify(actual[key])===JSON.stringify(reference[key]),'A validação encontrou diferença na estrutura de '+key+'.');
 }
 const {rows}=await client.query('SELECT file,sha256 FROM public.ecopoint_migrations ORDER BY file');
 requireMatch(JSON.stringify(rows)===JSON.stringify(files.map(({file,sha256})=>({file,sha256}))),'O histórico não corresponde aos quatro arquivos aprovados.');
 const state=await inspect(client);
 const tables=[...new Set(actual.columns.map(value=>value.scheme+'.'+value.table))];
 requireMatch(tables.length===26&&state.relations.length===26&&tables.every(name=>state.relations.includes(name)), 'O inventário de tabelas difere do esperado.');
 const empty=tables.filter(name=>!['public.ecopoint_migrations','public.badges','public.certificate_settings','public.point_rules'].includes(name));
 for(const name of empty){
  const {rows:[check]}=await client.query('SELECT NOT EXISTS (SELECT 1 FROM '+name.split('.').map(quote).join('.')+') AS empty');
  requireMatch(check.empty,'O destino contém registros operacionais fora das configurações iniciais.');
 }
 const {rows:[initial]}=await client.query(`SELECT
   (SELECT array_agg(material||':'||grams_per_point ORDER BY material) FROM point_rules) AS rules,
   (SELECT array_agg(CASE WHEN active THEN id ELSE NULL END ORDER BY id) FROM badges) AS badges,
   (SELECT array_agg(id AND active) FROM certificate_settings) AS certificates`);
 requireMatch(JSON.stringify(initial)===JSON.stringify({rules:['METAL:5','PAPEL:10','PET:10'],badges:['amigo','campeao','embaixador','guardiao','iniciante','reciclador'],certificates:[true]}),'Configuração inicial inesperada.');
 return {tables,indexes:actual.indexes.length,constraints:actual.constraints.length,
  foreignKeys:actual.constraints.filter(row=>row.kind==='f').length,checkedEmptyTables:empty.length,initial};
}
async function ensurePermissions(client, database=target.database) {
 const {rows:[flags]}=await client.query(`SELECT rolcanlogin, rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls OR rolinherit AS elevated,
  NOT EXISTS(SELECT FROM pg_auth_members WHERE member=r.oid) AS "noMembership",
  NOT has_database_privilege(r.oid,current_database(),'CREATE') AND NOT has_schema_privilege(r.oid,'public','CREATE')
   AND has_schema_privilege(r.oid,'public','USAGE') AND NOT has_schema_privilege(r.oid,'demo','USAGE')
   AND has_database_privilege(r.oid,current_database(),'CONNECT') AS "namespaceOk"
  FROM pg_roles r WHERE rolname=$1`,[app]);
 requireMatch(flags?.rolcanlogin&&!flags.elevated&&flags.noMembership&&flags.namespaceOk,'A role do site herdou permissões além do previsto.');
 const {rows}=await client.query(`SELECT n.nspname AS scheme,c.relname AS "table",p.privilege,
  has_table_privilege($1,c.oid,p.privilege) AS allowed
  FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace CROSS JOIN unnest(
   ARRAY['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER','SELECT WITH GRANT OPTION','INSERT WITH GRANT OPTION','UPDATE WITH GRANT OPTION','DELETE WITH GRANT OPTION']) p(privilege)
  WHERE n.nspname IN ('public','demo') AND c.relkind='r' AND c.relname=ANY($2::text[])`,
  [app,[...permissions.keys(),'ecopoint_migrations','operations','fair_sessions','fair_cycles']]);
 requireMatch(rows.length===26*11&&rows.every(row=>row.allowed===(row.scheme==='public'&&(permissions.get(row.table)??'').split(' ').includes(row.privilege))),
  'As permissões efetivas da role do site não correspondem à lista aprovada.');
 return {role:app,database,permissionChecks:rows.length,ddl:false,demo:false,migrationRegistry:false};
}
async function grantSite(client, verifier, database=target.database) {
 requireMatch(/^SCRAM-SHA-256\$[1-9][0-9]*:[A-Za-z0-9+/=]+\$[A-Za-z0-9+/=]+:[A-Za-z0-9+/=]+$/.test(verifier),'O verificador SCRAM produzido pelo cliente PostgreSQL é inválido.');
 await client.query("CREATE ROLE ecopoint_app LOGIN NOINHERIT NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS PASSWORD '"+verifier+"'");
 return grantSitePrivileges(client,database);
}

// Neon rejects precomputed SCRAM verifiers for SQL-created login roles.
// Only use a fresh bootstrap password here; rotate via Neon after validation.
async function grantNeonSite(client, password, database=target.database) {
 requireMatch(typeof password==='string' && /^[A-Za-z0-9_-]{32,128}$/.test(password),'A senha temporária do site precisa ser forte.');
 // The strict allowlist above excludes all SQL string delimiters and escapes.
 // Never print this statement or the raw server error. TLS is verified in connection().
 await client.query("CREATE ROLE ecopoint_app LOGIN NOINHERIT NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS PASSWORD '"+password+"'");
 return grantSitePrivileges(client,database);
}

async function grantSitePrivileges(client,database) {
 await client.query('GRANT CONNECT ON DATABASE '+quote(database)+' TO ecopoint_app');
 await client.query('GRANT USAGE ON SCHEMA public TO ecopoint_app');
 for(const [table,verbs] of permissions){
  await client.query('GRANT '+verbs.split(' ').join(', ')+' ON TABLE public.'+quote(table)+' TO ecopoint_app');
 }
 return ensurePermissions(client,database);
}
async function validatePooled(password) {
 const client=connection(password,true);
 try {
  const proof=await verifyIdentity(client,app);
  await client.query('BEGIN READ ONLY');
  try {
   const role=await ensurePermissions(client);
   await client.query('SELECT material,grams_per_point FROM public.point_rules ORDER BY material');
   return {server:proof,host:host.replace('.','-pooler.'),...role};
  } finally { await client.query('ROLLBACK'); }
 } finally { await client.end(); }
}
async function apply(client, info, files, input) {
 const receipt=JSON.parse(await readFile(source('preflight.json'),'utf8'));
 const age=Date.now()-Date.parse(receipt.verifiedAt);
 requireMatch(input.confirmation==='APLICAR '+receipt.fingerprint.slice(0,12)&&age>=0&&age<24*60*60*1000,
  'A confirmação local não corresponde a uma prévia recente.');
 let result;
 let phase='iniciar transacao';
 await client.query('BEGIN');
 try {
  await client.query("SET LOCAL lock_timeout='5s'; SET LOCAL statement_timeout='90s'; SET LOCAL search_path=public,pg_catalog");
  const {rows:[locked]}=await client.query('SELECT pg_try_advisory_xact_lock($1) AS locked',[lock]);
  requireMatch(locked.locked,'Outro processo de migração está em execução.');
  phase='conferir destino e previa';
  const observed=await review(client,info,files);
  requireMatch(digest(JSON.stringify(observed))===receipt.fingerprint,'O destino ou os arquivos mudaram desde a prévia.');
  phase='aplicar os quatro arquivos SQL';
  await applyMigrations(client,files);
  phase='validar estrutura e dados iniciais';
  const integrity=await verifySchema(client,files);
  phase='criar role restrita e conferir permissoes';
  const access=await grantNeonSite(client,input.appPassword);
  result={...observed, integrity, access, committedAt:new Date().toISOString()};
  phase='confirmar transacao (COMMIT)';
  await client.query('COMMIT');
 } catch(error) {
  await client.query('ROLLBACK').catch(()=>{});
  console.error('Etapa em que ocorreu a falha: '+phase+'.');
  throw error;
 }
 await save('aplicado.json',result);
 console.log('Migrações confirmadas: '+files.map(entry=>entry.file).join(', '));
 console.log(`${result.integrity.tables.length} tabelas, ${result.integrity.indexes} índices e ${result.integrity.constraints} restrições verificadas.`);
 try {
  const pooled=await validatePooled(input.appPassword);
  await save('credencial-validada.json',pooled);
  console.log('Role ecopoint_app validada pelo pooler, com permissões reduzidas.');
 } catch {
  throw new SafeError('Migrações confirmadas. A validação da credencial pelo pooler ficou pendente. Use a opção ValidarCredencial.');
 }
}
export { applyMigrations, grantSite, migrationFiles, schema, verifySchema };

async function run() {
 const mode=process.argv[2];
 requireMatch(process.versions.node.startsWith('24.')&&['verificar','aplicar','validar-credencial'].includes(mode),'Use o iniciador com Node.js 24.');
 const supplied=readFileSync(0,'utf8').trim();
 const input=mode==='verificar'&&!supplied.startsWith('{')?{password:supplied}:JSON.parse(supplied);
 if(mode==='validar-credencial'){
  const pooled=await validatePooled(input.appPassword);
  await save('credencial-validada.json',pooled);
  console.log('Role ecopoint_app validada pelo pooler, com permissões reduzidas.');
  return;
 }
 const {password}=input;
 requireMatch(/^[A-Za-z0-9_-]{8,128}$/.test(password),'Informe somente a nova senha da role neondb_owner.');
 const files=await migrationFiles();
 const client=connection(password);
 try {
  const info=await verifyIdentity(client,target.owner);
  if(mode==='aplicar'){
   requireMatch(/^[A-Za-z0-9_-]{32,128}$/.test(input.appPassword??'')&&input.appPassword!==password,'A senha do site precisa ser forte e independente.');
   return await apply(client,info,files,input);
  }
  await client.query('BEGIN READ ONLY');
  const result=await review(client,info,files);
  await client.query('ROLLBACK');
  const receipt={...result, fingerprint:digest(JSON.stringify(result)), verifiedAt:new Date().toISOString()};
  await save('preflight.json',receipt);
  console.log('Destino verificado por TLS: '+target.host+' / '+info.database+' / '+info.role+'.');
  console.log('Base vazia de objetos ECOPOINT. A previa nao executou alteracoes.');
  console.log('Controle local da previa: '+receipt.fingerprint.slice(0,12));
 } finally { await client.end(); }
}
if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
 run().catch(error=>{
  const code=/^[A-Z0-9_]{3,42}$/.test(error.code??'') ? ' ('+error.code+')' : '';
  console.error(error instanceof SafeError ? error.message : 'Falha na operacao Neon'+code+'. Nenhum detalhe sensivel foi registrado.');
  process.exitCode=1;
 });
}
