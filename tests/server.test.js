import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {createServer} from 'node:net';
import {readFile} from 'node:fs/promises';
import {request} from 'node:http';

const root=new URL('../',import.meta.url);
const read=name=>readFile(new URL(name,root));
test('development server serves the actual local payload and rejects private paths and methods',{timeout:10000},async()=>{
 const probe=createServer();probe.listen(0,'127.0.0.1');
 await once(probe,'listening');const port=probe.address().port;
 await new Promise(r=>probe.close(r));
 const server=spawn(process.execPath,['scripts/serve.mjs'],{cwd:root,env:{...process.env,HOST:'127.0.0.1',PORT:String(port)},stdio:['ignore','pipe','pipe']});
 const base=`http://127.0.0.1:${port}/developer-toolbox/`;
 // Raw HTTP preserves encoded traversal segments rather than normalizing them client-side.
 const rawStatus=path=>new Promise((resolve,reject)=>{
  request({host:'127.0.0.1',port,path},res=>{res.resume();resolve(res.statusCode);}).on('error',reject).end();
 });
 try{
  await Promise.race([once(server.stdout,'data'),once(server,'exit').then(()=>{throw Error('Server exited');})]);
  const policy=JSON.parse(await read('license-policy.json'));
  for(const file of policy.payloadFiles){
   const response=await fetch(base+file);
   assert.equal(response.status,200,file);
   assert.deepEqual(Buffer.from(await response.arrayBuffer()),await read(file),file);
   assert.equal(response.headers.get('x-content-type-options'),'nosniff');
   const csp=Object.fromEntries(response.headers.get('content-security-policy').split(';').map(value=>value.trim().split(/\s+/)).map(([key,...values])=>[key,values]));
   for(const directive of ['connect-src','object-src','default-src','form-action'])assert.deepEqual(csp[directive],["'none'"],file);
   for(const directive of ['script-src','worker-src'])assert.deepEqual(csp[directive],["'self'"],file);
  }
  const page=await fetch(base);assert.equal(page.status,200);assert.deepEqual(Buffer.from(await page.arrayBuffer()),await read('index.html'));
  const head=await fetch(base+'src/app.js',{method:'HEAD'});assert.equal(head.status,200);assert.match(head.headers.get('content-type'),/javascript/);assert.equal(await head.text(),'');
  for(const [file,mime] of [['src/style.css','text/css'],['src/icon.svg','image/svg+xml'],['LICENSES/GPL-3.0-or-later.txt','text/plain']]){
   const res=await fetch(base+file);assert.equal(res.status,200);assert.ok(res.headers.get('content-type').startsWith(mime));await res.arrayBuffer();
  }
  for(const file of ['package.json','license-policy.json','scripts/serve.mjs','tests/core.test.js','tests/browser_smoke.py','UI-QA.md','icon.png','source.tar.gz'])assert.equal((await fetch(base+file)).status,404,file);
  for(const path of ['/developer-toolbox/src/%2e%2e%2fpackage.json','/developer-toolbox/%2e%2e%2fpackage.json','/developer-toolbox/%00','/developer-toolbox/%ZZ'])assert.equal(await rawStatus(path),404,path);
  for(const method of ['POST','PUT','DELETE'])assert.equal((await fetch(base,{method})).status,405,method);
 }finally{if(server.exitCode===null&&server.signalCode===null){server.kill();await once(server,'exit');}}
});
