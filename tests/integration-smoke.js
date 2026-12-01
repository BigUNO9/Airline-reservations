'use strict';
// Real integration test, NOT included in npm test: requires running MySQL + Node.js app.
// Usage: SMOKE_DATE=2026-12-10 node tests/integration-smoke.js
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const base=process.env.SMOKE_BASE_URL||'http://localhost:3000';
const origin=process.env.SMOKE_ORIGIN||'ATL';
const dest=process.env.SMOKE_DEST||'MCO';
const date=process.env.SMOKE_DATE||'2026-12-10';
async function call(path,{method='GET',body,cookie,csrf}={}){
 const headers={Accept:'application/json'};
 if(body!==undefined)headers['Content-Type']='application/json';
 if(cookie)headers.Cookie=cookie;
 if(csrf)headers['X-CSRF-Token']=csrf;
 const res=await fetch(base+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body)});
 let value;try{value=await res.json();}catch{throw Error(`Non-JSON response for ${path} (${res.status})`);}
 return {res,value};
}
async function registerAndLogin(tag){
 const id=crypto.randomBytes(5).toString('hex');
 const email=`${tag}.${id}@example.test`,password=`TestDemo${id}#abc123`;
 let x=await call('/api/auth/register',{method:'POST',body:{name:'Fictional Tester',email,password}});
 assert.equal(x.res.status,201,'registration');
 x=await call('/api/auth/login',{method:'POST',body:{email,password}});
 assert.equal(x.res.status,200,'login');
 const cookie=x.res.headers.get('set-cookie').split(';')[0];
 return {cookie,csrf:x.value.csrf};
}
async function run(){
 let x=await call('/api/health');assert.equal(x.res.status,200,'MySQL health check');
 x=await call(`/api/flights?from=${origin}&to=${dest}&date=${date}`);
 assert.equal(x.res.status,200);
 const f=x.value.find(z=>z.capacity-z.occupied>0);
 assert.ok(f,'select a future seeded departure with a free seat; edit SMOKE_DATE if needed');
 x=await call(`/api/flights/${f.id}/seats`);const seat=x.value.find(z=>z.available);
 assert.ok(seat,'free seat');
 const a=await registerAndLogin('first');
 const b=await registerAndLogin('second');
 const details={flightId:f.id,passengers:[{firstName:'Sample',lastName:'Customer',dob:'1998-04-15',seatId:seat.id}],method:'DEMO_CARD'};
 x=await call('/api/bookings',{method:'POST',cookie:a.cookie,csrf:a.csrf,body:details});
 assert.equal(x.res.status,201,'booking created');const ref=x.value.reference;
 x=await call(`/api/bookings/${ref}`,{cookie:a.cookie});assert.equal(x.res.status,200,'retrieve own booking');
 assert.equal(x.value.totalCents,f.fareCents);assert.equal(x.value.passengers[0].seat,seat.label);
 x=await call('/api/bookings',{method:'POST',cookie:b.cookie,csrf:b.csrf,body:details});
 assert.equal(x.res.status,409,'duplicate seat blocked');
 x=await call(`/api/bookings/${ref}`,{cookie:b.cookie});assert.equal(x.res.status,404,'other customer cannot read booking');
 x=await call('/api/admin/summary',{cookie:b.cookie});assert.equal(x.res.status,403,'customer cannot access admin');
 x=await call(`/api/bookings/${ref}/cancel`,{method:'POST',cookie:a.cookie,csrf:a.csrf,body:{}});
 assert.equal(x.res.status,200,'cancel');
 x=await call(`/api/bookings/${ref}`,{cookie:a.cookie});assert.equal(x.value.status,'CANCELLED');
 x=await call(`/api/flights/${f.id}/seats`);assert.equal(x.value.find(z=>z.id===seat.id).available,true,'seat released');
 x=await call(`/api/bookings/${ref}/cancel`,{method:'POST',cookie:a.cookie,csrf:a.csrf,body:{}});
 assert.equal(x.res.status,409,'repeat cancel prevented');
 console.log('PASS: real MySQL/HTTP flow, registration, login, booking, fares, duplicate-seat block, ownership, admin access, cancellation, release and repeated cancellation.');
 console.log('Test booking reference:',ref,' (fictional only)');
}
run().catch(e=>{console.error('INTEGRATION FAIL:',e.message);process.exitCode=1;});
