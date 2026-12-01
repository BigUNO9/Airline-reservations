'use strict';
const crypto=require('node:crypto');
function hashPassword(password,salt=crypto.randomBytes(16).toString('hex')) {
  if (typeof password!=='string'||password.length<10||password.length>128) throw new Error('Password must contain 10–128 characters.');
  const derived=crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}
function verifyPassword(password, stored) {
  const bits=String(stored).split('$');
  if (bits.length!==3||bits[0]!=='scrypt') return false;
  const expected=Buffer.from(bits[2],'hex');
  if (expected.length!==64) return false;
  try {return crypto.timingSafeEqual(crypto.scryptSync(password,bits[1],64),expected);} catch{return false;}
}
const randomToken=()=>crypto.randomBytes(32).toString('hex');
const tokenHash=token=>crypto.createHash('sha256').update(token).digest('hex');
function validEmail(value) {return typeof value==='string'&&value.length<=190&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);}
function validName(v) {return typeof v==='string'&&v.trim().length>=1&&v.trim().length<=70;}
function validISODate(s) {if(typeof s!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(s))return false; const d=new Date(s+'T00:00:00Z');return !Number.isNaN(d.getTime())&&d.toISOString().slice(0,10)===s;}
function safePositiveInt(x,max=1000000){const n=Number(x);return Number.isInteger(n)&&n>0&&n<=max;}
function money(cents){return `$${(cents/100).toFixed(2)}`;}
module.exports={hashPassword,verifyPassword,randomToken,tokenHash,validEmail,validName,validISODate,safePositiveInt,money};
