import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,cp,readFile,writeFile,rm,symlink,mkdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Worker} from 'node:worker_threads';
import {once} from 'node:events';
import {checkSource,checkPayload} from '../scripts/license.mjs';
import {checkInputs,checkJsonDepth,boundedJson} from '../src/limits.js';
import {runTool,mainThreadTool,executionTimeout} from '../src/execute.js';
import {tools} from '../src/tools.js';
import {csvJson,parseCSV,jwt} from '../src/core.js';
const root=new URL('../',import.meta.url);
const values=t=>Object.fromEntries(t.fields.map(f=>[f.id,f.value]));
test('input limits are UTF-8 byte limits; JSON nesting ignores quoted brackets',()=>{
  checkInputs({input:'a'.repeat(1048576)});
  assert.throws(()=>checkInputs({input:'한'.repeat(349526)}),/Input limit/);
  assert.doesNotThrow(()=>checkJsonDepth(JSON.stringify('['.repeat(1000)+'"\\')));
  assert.throws(()=>checkJsonDepth('['.repeat(257)+'0'+']'.repeat(257)),/nesting/);
});
test('deep JSON tree and JWT rejected before recursive output',async()=>{
  const deep='['.repeat(257)+'0'+']'.repeat(257);
  await assert.rejects(runTool('json-tree',{input:deep}),/nesting/);
  assert.throws(()=>jwt(Buffer.from(deep).toString('base64url')+'.e30.'),/nesting/);
  assert.equal(boundedJson({a:[1,null],b:'한글'}),JSON.stringify({a:[1,null],b:'한글'},null,2));
});
test('CSV amplification and cell allocation bounded before full output',()=>{
  assert.throws(()=>parseCSV(','.repeat(200000)),/cell/);
  assert.throws(()=>csvJson('x'.repeat(100000)+'\n'+'a\n'.repeat(100),'csv-json'),/Output/);
  const rows=Array.from({length:10000},(_,i)=>({['k'+(i%1000)]:i}));
  assert.throws(()=>csvJson(JSON.stringify(rows),'json-csv'),/limit/);
  assert.equal(csvJson('a,b\n1,2','csv-json'),'[\n  {\n    "a": "1",\n    "b": "2"\n  }\n]');
});
test('shared execution path covers all 31 worker-compatible tools',async()=>{
  let count=0;
  for(const t of tools){if(mainThreadTool(t.id))continue;const v=values(t);if(t.id==='jwt')v.input='e30.e30.';if(t.id==='hmac')v.key='test';const out=await runTool(t.id,v);assert.equal(typeof out.text,'string',t.id);assert.notEqual(out.data,undefined);count++;}
  assert.equal(count,31);assert.equal(executionTimeout('regex'),1000);assert.equal(executionTimeout('diff'),5000);
  await assert.rejects(runTool('unknown',{}),/Unknown tool/);
});
test('actual worker module receives jobs and returns bounded results',async()=>{
  const url=new URL('../src/tool-worker.js',import.meta.url).href;
  const worker=new Worker(`const {parentPort}=require('node:worker_threads');globalThis.self={postMessage:value=>parentPort.postMessage(value)};import(${JSON.stringify(url)}).then(()=>parentPort.on('message',data=>self.onmessage({data})));`,{eval:true});
  try {
    const ask=async data=>{const promise=once(worker,'message');worker.postMessage(data);return (await promise)[0];};
    assert.deepEqual(await ask({id:'base64',values:{input:'abc',mode:'encode',variant:'Base64'}}),{ok:true,value:{text:'YWJj',data:true}});
    assert.equal((await ask({id:'xml-validate',values:{input:'<a/>'}})).ok,false);
    const file=new Blob([new Uint8Array([0,255,10,13])]);
    assert.deepEqual(await ask({id:'hash',values:{mode:'fileMode',file,algorithm:'SHA-256'}}),{ok:true,value:await runTool('hash',{mode:'fileMode',file,algorithm:'SHA-256'})});
    const diagnostic=await ask({id:'json-format',values:{input:'{\n "a": }',indent:'2'}});
    assert.equal(diagnostic.ok,false);assert.deepEqual(diagnostic.location,{index:8,line:2,column:7});
    assert.equal((await ask({id:'json-tree',values:{input:'['.repeat(257)+'0'+']'.repeat(257)}})).ok,false);
  }finally{await worker.terminate();}
});
test('source and staged payload verify notices, exact paths, dependencies and bytes',async()=>{
  const policy=await checkSource();const temp=await mkdtemp(join(tmpdir(),'dt-license-'));const source=join(temp,'source'),payload=join(temp,'payload');
  try{
    await mkdir(source);await mkdir(payload);
    for(const name of [...policy.payloadFiles,'package.json','package-lock.json','license-policy.json']){
      await mkdir(join(source,name,'..'),{recursive:true});await cp(new URL(name,root),join(source,name));
      if(policy.payloadFiles.includes(name)){await mkdir(join(payload,name,'..'),{recursive:true});await cp(new URL(name,root),join(payload,name));}
    }
    assert.equal(await checkPayload(payload,source),policy.payloadFiles.length);
    await writeFile(join(payload,'src/extra.js'),'');await assert.rejects(checkPayload(payload,source),/file list/);await rm(join(payload,'src/extra.js'));
    await writeFile(join(payload,'src/app.js'),'changed');await assert.rejects(checkPayload(payload,source),/Payload changed/);
    await writeFile(join(source,'LICENSES/GPL-3.0-or-later.txt'),'GNU GENERAL PUBLIC LICENSE\nVersion 3, 29 June 2007');await assert.rejects(checkSource(source),/Notice changed/);
    await cp(new URL('LICENSES/GPL-3.0-or-later.txt',root),join(source,'LICENSES/GPL-3.0-or-later.txt'));
    await writeFile(join(source,'src/extra.js'),'');await assert.rejects(checkSource(source),/runtime file/);await rm(join(source,'src/extra.js'));
    await writeFile(join(source,'src/app.js'),"import('https://example.invalid/a.js')");await assert.rejects(checkSource(source),/External import/);
    await rm(join(source,'src/app.js'));await symlink(join(source,'src/core.js'),join(source,'src/app.js'));await assert.rejects(checkSource(source),/regular file/);
    await rm(join(source,'src/app.js'));await cp(new URL('src/app.js',root),join(source,'src/app.js'));
    const pkg=JSON.parse(await readFile(join(source,'package.json'),'utf8'));pkg.dependencies={bad:'1.0.0'};await writeFile(join(source,'package.json'),JSON.stringify(pkg));await assert.rejects(checkSource(source),/Unexpected dependencies/);
  }finally{await rm(temp,{recursive:true,force:true});}
});
test('worker execution can be terminated during catastrophic regex', {timeout:5000}, async()=>{
  const url=new URL('../src/tool-worker.js',import.meta.url).href;
  const worker=new Worker(`const {parentPort}=require('node:worker_threads');globalThis.self={postMessage:value=>parentPort.postMessage(value)};import(${JSON.stringify(url)}).then(()=>{parentPort.on('message',data=>self.onmessage({data}));parentPort.postMessage('ready');});`,{eval:true});
  try{
    assert.deepEqual(await once(worker,'message'),['ready']);
    const message=once(worker,'message').then(()=> 'completed');
    worker.postMessage({id:'regex',values:{input:'a'.repeat(36)+'!',pattern:'(a+)+$',flags:'g'}});
    let timer;const result=await Promise.race([message,new Promise(resolve=>{timer=setTimeout(()=>resolve('timeout'),executionTimeout('regex'));})]);clearTimeout(timer);
    assert.equal(result,'timeout');
  }finally{await worker.terminate();}
});
