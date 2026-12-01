'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {server}=require('../server');
test('server serves HTML/CSS/JS from project source without a database',async()=>{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const base=`http://127.0.0.1:${server.address().port}`;
  try {
    const home=await fetch(base+'/');
    assert.equal(home.status,200);
    assert.match(home.headers.get('content-type'),/text\/html/);
    assert.match(home.headers.get('content-security-policy'),/frame-ancestors/);
    assert.match(await home.text(),/Oak River Air/);
    const js=await fetch(base+'/app.js');assert.equal(js.status,200);
    assert.match(await js.text(),/safeAfterLogin/);
    const invalid=await fetch(base+'/package.json');assert.equal(invalid.status,404);
  } finally {await new Promise(resolve=>server.close(resolve));}
});
