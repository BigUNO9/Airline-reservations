'use strict';
const {execSql,sqlValue:v}=require('../lib/mysql');
const {hashPassword,validEmail}=require('../lib/security');
const email=String(process.env.ADMIN_EMAIL||'').trim().toLowerCase();
const password=process.env.ADMIN_PASSWORD;
if(!validEmail(email)||!password){console.error('Usage: ADMIN_EMAIL=admin@example.test ADMIN_PASSWORD="strong-demo-password" npm run create-admin');process.exit(2);}
(async()=>{
  const hash=hashPassword(password);
  await execSql(`INSERT INTO users(full_name,email,password_hash,role) VALUES('Demo Administrator',${v(email)},${v(hash)},'ADMIN') ON DUPLICATE KEY UPDATE password_hash=VALUES(password_hash),role='ADMIN';`);
  console.log('Local administrator demo account created / updated. Remove password from shell history if applicable.');
})().catch(e=>{console.error(e.message);process.exit(1)});
