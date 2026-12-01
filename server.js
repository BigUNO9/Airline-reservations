'use strict';
// Academic demonstration only. Requires MySQL 8+ CLI and local MySQL schema.
const http=require('node:http');
const fs=require('node:fs/promises');
const path=require('node:path');
const {URL}=require('node:url');
const {sqlValue:v,asId,execSql,rows}=require('./lib/mysql');
const {hashPassword,verifyPassword,randomToken,tokenHash,validEmail,validName,validISODate,safePositiveInt}=require('./lib/security');
const ROOT=path.join(__dirname,'public');
const PORT=Number(process.env.PORT||3000);
function bad(status,message){const e=new Error(message);e.status=status;throw e;}
function json(res,status,data,headers={}){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...headers});res.end(JSON.stringify(data));}
async function bodyJson(req){let text='';for await(const chunk of req){text+=chunk;if(text.length>80_000)bad(413,'Request too large');}try{return JSON.parse(text||'{}');}catch{bad(400,'Invalid JSON');}}
const J=(pairs)=>`JSON_OBJECT(${pairs.map(([k,expr])=>`${v(k)}, ${expr}`).join(',')})`;
const userJ=J([['id','u.id'],['name','u.full_name'],['email','u.email'],['role','u.role']]);
const flightJ=J([['id','i.id'],['flight','f.flight_number'],['origin','a.code'],['destination','z.code'],['originCity','a.city'],['destinationCity','z.city'],['departure',"DATE_FORMAT(i.departure_at,'%Y-%m-%d %H:%i')"],['arrival',"DATE_FORMAT(i.arrival_at,'%Y-%m-%d %H:%i')"],['status','i.status'],['fareCents','fa.base_cents'],['capacity','(SELECT COUNT(*) FROM seats ss WHERE ss.aircraft_id=i.aircraft_id)'],['occupied','(SELECT COUNT(*) FROM active_seat_claims ac WHERE ac.flight_instance_id=i.id)']]);
const flightJoin=' FROM flight_instances i JOIN flights f ON f.id=i.flight_id JOIN airports a ON a.id=f.origin_airport_id JOIN airports z ON z.id=f.destination_airport_id JOIN fares fa ON fa.flight_instance_id=i.id ';
const bookingJ=J([['id','b.id'],['reference','b.reference'],['flightId','b.flight_instance_id'],['flight','f.flight_number'],['origin','a.code'],['destination','z.code'],['departure',"DATE_FORMAT(i.departure_at,'%Y-%m-%d %H:%i')"],['status','b.status'],['totalCents','b.total_cents'],['created',"DATE_FORMAT(b.created_at,'%Y-%m-%d %H:%i')"],['customer','u.full_name']]);
const bookingJoin=' FROM bookings b JOIN flight_instances i ON i.id=b.flight_instance_id JOIN flights f ON f.id=i.flight_id JOIN airports a ON a.id=f.origin_airport_id JOIN airports z ON z.id=f.destination_airport_id JOIN users u ON u.id=b.user_id ';
function cookie(req){const match=String(req.headers.cookie||'').match(/(?:^|;\s*)ora_session=([a-f0-9]{64})(?:;|$)/);return match?match[1]:null;}
async function session(req){const tok=cookie(req);if(!tok)return null;const list=await rows(`SELECT ${J([['id','u.id'],['name','u.full_name'],['email','u.email'],['role','u.role'],['csrf','s.csrf_token']])} FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=${v(tokenHash(tok))} AND s.expires_at>NOW() LIMIT 1`);return list[0]||null;}
function requireUser(s){if(!s)bad(401,'Sign in to continue');return s;}
function requireAdmin(s){requireUser(s);if(s.role!=='ADMIN')bad(403,'Administrator access required');return s;}
function csrf(req,s){requireUser(s);if(req.headers['x-csrf-token']!==s.csrf)bad(403,'Session verification failed. Refresh the page and try again.');}
async function issueSession(user,res){const token=randomToken(),hash=tokenHash(token),csrf=randomToken();await execSql(`INSERT INTO sessions(token_hash,user_id,csrf_token,expires_at) VALUES (${v(hash)},${asId(user.id)},${v(csrf)},DATE_ADD(NOW(), INTERVAL 12 HOUR));`);res.setHeader('Set-Cookie',`ora_session=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=43200`);return {...user,csrf};}
function int(vv,max=100000){if(!safePositiveInt(vv,max))bad(400,'Invalid positive integer');return Number(vv);}
function code(s){if(typeof s!=='string'||!/^([A-Z]{3})$/.test(s))bad(400,'Airport code must contain three uppercase letters');return s;}
function isFuture(ts){return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(ts)&&Number.isFinite(Date.parse(ts+':00Z'))&&Date.parse(ts+':00Z')>Date.now();}
async function getFlight(id){const list=await rows(`SELECT ${flightJ}${flightJoin} WHERE i.id=${asId(id)} LIMIT 1`);return list[0]||null;}
async function api(req,res,url){
 const p=url.pathname, method=req.method;
 // Public endpoints
 if(method==='GET'&&p==='/api/health') {await execSql('SELECT 1;');return json(res,200,{ok:true,database:'reachable',mode:'demo'});}
 if(method==='GET'&&p==='/api/airports'){const a=await rows(`SELECT ${J([['id','id'],['code','code'],['name','name'],['city','city']])} FROM airports ORDER BY code`);return json(res,200,a);}
 if(method==='GET'&&p==='/api/flights'){
   const f=String(url.searchParams.get('from')||''),t=String(url.searchParams.get('to')||''),date=String(url.searchParams.get('date')||'');
   if(!/^[A-Z]{3}$/.test(f)||!/^[A-Z]{3}$/.test(t)||!validISODate(date)||f===t)bad(400,'Choose two different airports and a valid departure date');
   const data=await rows(`SELECT ${flightJ}${flightJoin} WHERE a.code=${v(f)} AND z.code=${v(t)} AND DATE(i.departure_at)=${v(date)} AND i.status='SCHEDULED' AND f.active=1 AND i.departure_at>NOW() ORDER BY i.departure_at`);
   return json(res,200,data);
 }
 let m=p.match(/^\/api\/flights\/(\d+)$/);
 if(method==='GET'&&m){const item=await getFlight(m[1]);if(!item)bad(404,'Flight not found');return json(res,200,item);}
 m=p.match(/^\/api\/flights\/(\d+)\/seats$/);
 if(method==='GET'&&m){
   const list=await rows(`SELECT ${J([['id','s.id'],['label','s.label'],['available','(ac.seat_id IS NULL)']])} FROM seats s JOIN flight_instances i ON i.aircraft_id=s.aircraft_id LEFT JOIN active_seat_claims ac ON ac.flight_instance_id=i.id AND ac.seat_id=s.id WHERE i.id=${asId(m[1])} ORDER BY CAST(LEFT(s.label,LENGTH(s.label)-1) AS UNSIGNED),s.label`);
   if(!list.length)bad(404,'Flight or seats not found');return json(res,200,list);
 }
 if(method==='POST'&&p==='/api/auth/register'){
   const data=await bodyJson(req);let name=String(data.name||'').trim(),email=String(data.email||'').trim().toLowerCase();
   if(name.length<2||name.length>140||!validEmail(email))bad(400,'Enter a name and valid email');
   let password;try{password=hashPassword(data.password);}catch(e){bad(400,e.message);}
   await execSql(`INSERT INTO users(full_name,email,password_hash,role) VALUES (${v(name)},${v(email)},${v(password)},'CUSTOMER')`);
   return json(res,201,{message:'Account created. Sign in now.'});
 }
 if(method==='POST'&&p==='/api/auth/login'){
   const data=await bodyJson(req),email=String(data.email||'').trim().toLowerCase();
   if(!validEmail(email)||typeof data.password!=='string')bad(401,'Invalid credentials');
   const users=await rows(`SELECT ${J([['id','u.id'],['name','u.full_name'],['email','u.email'],['role','u.role'],['hash','u.password_hash']])} FROM users u WHERE u.email=${v(email)} LIMIT 1`);
   if(!users.length||!verifyPassword(data.password,users[0].hash))bad(401,'Invalid credentials');
   const {hash,...account}=users[0];const s=await issueSession(account,res);return json(res,200,s);
 }
 const s=await session(req);
 if(method==='GET'&&p==='/api/session')return json(res,200,s||{role:'GUEST'});
 if(method==='POST'&&p==='/api/auth/logout'){if(s){csrf(req,s);await execSql(`DELETE FROM sessions WHERE token_hash=${v(tokenHash(cookie(req)))};`);}res.setHeader('Set-Cookie','ora_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0');return json(res,200,{message:'Signed out'});}
 if(method==='POST'&&p==='/api/bookings'){
   csrf(req,s);const data=await bodyJson(req);const fid=int(data.flightId);const pax=data.passengers;
   if(!Array.isArray(pax)||pax.length<1||pax.length>4)bad(400,'Book between one and four passengers');
   if(!['DEMO_CARD','DEMO_CREDIT'].includes(data.method))bad(400,'Choose a simulated payment method');
   const seatIds=[];
   for(const x of pax){if(!x||typeof x!=='object')bad(400,'Passenger details are required');if(!validName(x.firstName)||!validName(x.lastName)||!validISODate(x.dob)||x.dob>new Date().toISOString().slice(0,10))bad(400,'Check passenger names and dates of birth');seatIds.push(int(x.seatId));}
   if(new Set(seatIds).size!==seatIds.length)bad(400,'Each passenger needs a different seat');
   const flight=await getFlight(fid);if(!flight||flight.status!=='SCHEDULED'||Date.parse(flight.departure.replace(' ','T')+':00Z')<Date.now())bad(409,'This departure cannot be booked');
   const seats=await rows(`SELECT ${J([['id','s.id'],['available','(ac.seat_id IS NULL)']])} FROM seats s JOIN flight_instances i ON i.aircraft_id=s.aircraft_id LEFT JOIN active_seat_claims ac ON ac.seat_id=s.id AND ac.flight_instance_id=i.id WHERE i.id=${fid} AND s.id IN (${seatIds.join(',')})`);
   if(seats.length!==pax.length||seats.some(x=>!x.available))bad(409,'One or more selected seats are unavailable');
   const total=flight.fareCents*pax.length;if(!Number.isSafeInteger(total))bad(400,'Invalid fare');
   const reference='OR'+randomToken().slice(0,10).toUpperCase();
   const cmd=[
    'START TRANSACTION',
    `INSERT INTO bookings(reference,user_id,flight_instance_id,total_cents) SELECT ${v(reference)},${asId(s.id)},i.id,fa.base_cents*${pax.length} FROM flight_instances i JOIN fares fa ON fa.flight_instance_id=i.id WHERE i.id=${fid} AND i.status='SCHEDULED' AND i.departure_at>NOW()`,
    'SET @booking_id=LAST_INSERT_ID()',
   ];
   // DB fare is authoritative; a changed fare is reflected in booking + passenger payments in this same statement sequence.
   for(const x of pax){
     cmd.push(`INSERT INTO passengers(first_name,last_name,birth_date) VALUES(${v(x.firstName.trim())},${v(x.lastName.trim())},${v(x.dob)})`);
     cmd.push('SET @passenger_id=LAST_INSERT_ID()');
     cmd.push(`INSERT INTO booking_passengers(booking_id,passenger_id,seat_id,fare_cents) SELECT @booking_id,@passenger_id,${int(x.seatId)},fa.base_cents FROM fares fa WHERE fa.flight_instance_id=${fid}`);
     cmd.push('SET @bp_id=LAST_INSERT_ID()');
     cmd.push(`INSERT INTO active_seat_claims(flight_instance_id,seat_id,booking_passenger_id) VALUES(${fid},${int(x.seatId)},@bp_id)`);
   }
   cmd.push(`INSERT INTO payments(booking_id,amount_cents,method) SELECT @booking_id,b.total_cents,${v(data.method)} FROM bookings b WHERE b.id=@booking_id`);
   cmd.push('COMMIT');
   try{await execSql(cmd.join(';')+';',25000);}catch(e){if(/Duplicate entry/i.test(e.message))bad(409,'Another booking has already taken one of those seats. Choose different seats.');throw e;}
   return json(res,201,{reference});
 }
 if(method==='GET'&&p==='/api/bookings'){
   requireUser(s);let condition=`b.user_id=${asId(s.id)}`;
   const records=await rows(`SELECT ${bookingJ}${bookingJoin} WHERE ${condition} ORDER BY b.id DESC`);
   return json(res,200,records);
 }
 m=p.match(/^\/api\/bookings\/([A-Z0-9]{6,14})$/);
 if(method==='GET'&&m){requireUser(s);const refs=await rows(`SELECT ${bookingJ}${bookingJoin} WHERE b.reference=${v(m[1])} AND (b.user_id=${asId(s.id)} OR ${s.role==='ADMIN'?'TRUE':'FALSE'}) LIMIT 1`);if(!refs.length)bad(404,'Booking not found');const b=refs[0];const passengers=await rows(`SELECT ${J([['firstName','p.first_name'],['lastName','p.last_name'],['dob',"DATE_FORMAT(p.birth_date,'%Y-%m-%d')"],['seat','st.label'],['fareCents','bp.fare_cents']])} FROM booking_passengers bp JOIN passengers p ON p.id=bp.passenger_id JOIN seats st ON st.id=bp.seat_id WHERE bp.booking_id=${asId(b.id)} ORDER BY bp.id`);return json(res,200,{...b,passengers});}
 m=p.match(/^\/api\/bookings\/([A-Z0-9]{6,14})\/cancel$/);
 if(method==='POST'&&m){csrf(req,s);const b=await rows(`SELECT ${J([['id','b.id'],['status','b.status']])} FROM bookings b WHERE b.reference=${v(m[1])} AND (b.user_id=${asId(s.id)} OR ${s.role==='ADMIN'?'TRUE':'FALSE'})`);if(!b.length)bad(404,'Booking not found');if(b[0].status!=='CONFIRMED')bad(409,'Booking is already cancelled');await execSql(`START TRANSACTION; UPDATE bookings SET status='CANCELLED',cancelled_at=NOW() WHERE id=${asId(b[0].id)} AND status='CONFIRMED'; DELETE ac FROM active_seat_claims ac JOIN booking_passengers bp ON ac.booking_passenger_id=bp.id WHERE bp.booking_id=${asId(b[0].id)}; UPDATE payments SET status='VOIDED' WHERE booking_id=${asId(b[0].id)}; COMMIT;`);return json(res,200,{message:'Booking cancelled; seats released'});}
 if(!p.startsWith('/api/admin/'))bad(404,'Unknown endpoint');
 requireAdmin(s);
 if(method==='GET'&&p==='/api/admin/summary'){
   const lines=await rows(`SELECT ${J([['users','(SELECT COUNT(*) FROM users WHERE role="CUSTOMER")'],['departures','(SELECT COUNT(*) FROM flight_instances)'],['bookings','(SELECT COUNT(*) FROM bookings)'],['active','(SELECT COUNT(*) FROM bookings WHERE status="CONFIRMED")']])}`);return json(res,200,lines[0]);
 }
 if(method==='GET'&&p==='/api/admin/airports'){
   return json(res,200,await rows(`SELECT ${J([['id','id'],['code','code'],['name','name'],['city','city']])} FROM airports ORDER BY code`));
 }
 if(method==='POST'&&p==='/api/admin/airports'){
   csrf(req,s);const d=await bodyJson(req);let airportCode=code(String(d.code||'').trim().toUpperCase()),name=String(d.name||'').trim(),city=String(d.city||'').trim();if(!name||name.length>120||!city||city.length>100)bad(400,'Enter airport name and city');await execSql(`INSERT INTO airports(code,name,city) VALUES(${v(airportCode)},${v(name)},${v(city)})`);return json(res,201,{message:'Airport added'});
 }
 if(method==='GET'&&p==='/api/admin/aircraft'){
   return json(res,200,await rows(`SELECT ${J([['id','a.id'],['registration','a.registration'],['model','a.model'],['seats','COUNT(s.id)']])} FROM aircraft a LEFT JOIN seats s ON s.aircraft_id=a.id GROUP BY a.id ORDER BY a.id`));
 }
 if(method==='POST'&&p==='/api/admin/aircraft'){
   csrf(req,s);const d=await bodyJson(req);const registration=String(d.registration||'').trim().toUpperCase(),model=String(d.model||'').trim();const numRows=int(d.rows,30);if(!/^[A-Z0-9-]{3,20}$/.test(registration)||model.length<2||model.length>100)bad(400,'Enter a valid aircraft registration and model');
   const q=[`START TRANSACTION`,`INSERT INTO aircraft(registration,model) VALUES(${v(registration)},${v(model)})`,'SET @aircraft_id=LAST_INSERT_ID()'];for(let row=1;row<=numRows;row++)for(const letter of ['A','B','C','D'])q.push(`INSERT INTO seats(aircraft_id,label) VALUES(@aircraft_id,${v(`${row}${letter}`)})`);q.push('COMMIT');await execSql(q.join(';')+';');return json(res,201,{message:'Aircraft and seats added'});
 }
 if(method==='GET'&&p==='/api/admin/flights'){
   return json(res,200,await rows(`SELECT ${J([['id','f.id'],['number','f.flight_number'],['origin','a.code'],['destination','z.code']])} FROM flights f JOIN airports a ON a.id=f.origin_airport_id JOIN airports z ON z.id=f.destination_airport_id ORDER BY f.flight_number`));
 }
 if(method==='POST'&&p==='/api/admin/flights'){
   csrf(req,s);const d=await bodyJson(req);const number=String(d.number||'').trim().toUpperCase(),from=code(String(d.origin||'').toUpperCase()),to=code(String(d.destination||'').toUpperCase());if(from===to||!/^[A-Z0-9]{2,12}$/.test(number))bad(400,'Check flight number and distinct airports');await execSql(`INSERT INTO flights(flight_number,origin_airport_id,destination_airport_id) SELECT ${v(number)},a.id,z.id FROM airports a JOIN airports z ON z.code=${v(to)} WHERE a.code=${v(from)};`);return json(res,201,{message:'Flight definition created'});
 }
 if(method==='GET'&&p==='/api/admin/departures')return json(res,200,await rows(`SELECT ${flightJ}${flightJoin} ORDER BY i.departure_at DESC LIMIT 100`));
 if(method==='POST'&&p==='/api/admin/departures'){
   csrf(req,s);const d=await bodyJson(req),flightId=int(d.flightId),aircraftId=int(d.aircraftId),fare=int(d.fareCents,100000000);
   if(!isFuture(d.departure)||!isFuture(d.arrival)||d.arrival<=d.departure)bad(400,'Enter valid upcoming departure and later arrival times');
   const departure=d.departure.replace('T',' ')+':00',arrival=d.arrival.replace('T',' ')+':00';
   await execSql(`START TRANSACTION; INSERT INTO flight_instances(flight_id,aircraft_id,departure_at,arrival_at) VALUES(${flightId},${aircraftId},${v(departure)},${v(arrival)}); SET @flight_instance=LAST_INSERT_ID(); INSERT INTO fares(flight_instance_id,base_cents) VALUES(@flight_instance,${fare}); COMMIT;`);return json(res,201,{message:'Departure and fare added'});
 }
 if(method==='POST'&&p==='/api/admin/fares'){
   csrf(req,s);const d=await bodyJson(req);const fid=int(d.flightId),fare=int(d.fareCents,100000000);await execSql(`UPDATE fares SET base_cents=${fare} WHERE flight_instance_id=${fid}`);return json(res,200,{message:'Fare updated for new bookings'});
 }
 if(method==='GET'&&p==='/api/admin/reservations'){
   return json(res,200,await rows(`SELECT ${bookingJ}${bookingJoin} ORDER BY b.id DESC LIMIT 100`));
 }
 bad(404,'Unknown administrator endpoint');
}
const MIMES={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.ico':'image/x-icon'};
async function staticFile(req,res,p){
 if(req.method!=='GET'&&req.method!=='HEAD')return bad(405,'Method not allowed');
 const allowed=/^\/[a-z0-9-]+\.(html|css|js|svg|png|ico)$/.test(p)||p==='/';if(!allowed)bad(404,'Page not found');
 let file=path.join(ROOT,p==='/'?'index.html':p.slice(1));let buf;try{buf=await fs.readFile(file);}catch{bad(404,'Page not found');}
 res.writeHead(200,{'Content-Type':MIMES[path.extname(file)]||'application/octet-stream','Content-Length':buf.length,'X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'",'Referrer-Policy':'no-referrer'});if(req.method==='HEAD')res.end();else res.end(buf);
}
const server=http.createServer(async(req,res)=>{try{const url=new URL(req.url,'http://localhost');if(url.pathname.startsWith('/api/'))await api(req,res,url);else await staticFile(req,res,url.pathname);}catch(e){if(e.code==='ENOENT')return json(res,503,{error:'MySQL command not found. Install MySQL client and configure .env.'});const status=e.status||(/Duplicate entry/i.test(e.message)?409: /Cannot add or update a child row|foreign key constraint/i.test(e.message)?400:500);if(status>=500)console.error('[API ERROR]',e.message);json(res,status,{error:status===500?'Database operation failed. Check server log and MySQL setup.':e.message});}});
if(require.main===module)server.listen(PORT,()=>console.log(`Oak River Air demo: http://localhost:${PORT}`));
module.exports={server};
