'use strict';
// MySQL connection is made through the mysql command-line client. No npm packages are needed.
// Values inserted into SQL statements are encoded as UTF-8 hex SQL expressions, never raw quoted input.
// A multi-statement call uses one MySQL connection so transactions are atomic.
const {spawn} = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

function loadDotEnv(file=path.join(__dirname, '..', '.env')) {
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Z_][A-Z_0-9]*)=(.*)\s*$/);
    if (match && process.env[match[1]] === undefined) process.env[match[1]] = match[2].trim().replace(/^['"]|['"]$/g,'');
  }
}
loadDotEnv();
function sqlValue(value) {
  if (value === null || value === undefined) return 'NULL';
  if (typeof value === 'number') {
    if (!Number.isSafeInteger(value)) throw new Error('Unsafe SQL number');
    return String(value);
  }
  if (typeof value === 'boolean') return value ? '1' : '0';
  const bytes = Buffer.from(String(value), 'utf8');
  return `CONVERT(0x${bytes.toString('hex')} USING utf8mb4)`;
}
function asId(value) {
  const n = Number(value);
  if (!Number.isSafeInteger(n) || n < 1) throw new Error('Invalid identifier');
  return n;
}
function sqlDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value))) throw new Error('Invalid date format');
  const d = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0,10) !== value) throw new Error('Invalid calendar date');
  return sqlValue(value);
}
function execSql(sql, timeout=15000) {
  return new Promise((resolve, reject) => {
    const args = [
      '--batch','--raw','--silent','--skip-column-names','--default-character-set=utf8mb4',
      '--host', process.env.MYSQL_HOST || '127.0.0.1',
      '--port', process.env.MYSQL_PORT || '3306',
      '--user', process.env.MYSQL_USER || 'airline_app',
      '--database', process.env.MYSQL_DATABASE || 'airline_course_demo',
      '--execute', sql
    ];
    const env={...process.env, MYSQL_PWD:process.env.MYSQL_PASSWORD || ''};
    const child = spawn(process.env.MYSQL_BIN || 'mysql', args, {env, stdio:['ignore','pipe','pipe']});
    let stdout='',stderr='',closed=false;
    child.stdout.on('data',chunk=>{stdout+=chunk; if(stdout.length>3e6) child.kill();});
    child.stderr.on('data',chunk=>{stderr+=chunk; if(stderr.length>3e5) child.kill();});
    const timer=setTimeout(()=>child.kill(),timeout);
    child.on('error',err=>{if(!closed){closed=true;clearTimeout(timer);reject(err);}});
    child.on('close',code=>{if(closed)return;closed=true;clearTimeout(timer); if(code===0)resolve(stdout.trim());else reject(new Error((stderr||`mysql exited ${code}`).trim()));});
  });
}
async function rows(statement) {
  const result=await execSql(statement);
  return result ? result.split('\n').filter(Boolean).map(line=>JSON.parse(line)) : [];
}
// SQL SELECT must explicitly produce one JSON_OBJECT per result row.
module.exports={sqlValue,asId,sqlDate,execSql,rows,loadDotEnv};
