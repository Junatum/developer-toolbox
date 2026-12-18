import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,cp,readFile,writeFile,rm,symlink,mkdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Worker} from 'node:worker_threads';
import {createHash,createHmac} from 'node:crypto';
import {once} from 'node:events';
import {checkSource,checkPayload} from '../scripts/license.mjs';
import {checkInputs,checkJsonDepth,boundedJson} from '../src/limits.js';
import {runTool,mainThreadTool,executionTimeout} from '../src/execute.js';
import {tools} from '../src/tools.js';
import {csvJson,parseCSV,jwt} from '../src/core.js';
const root=new URL('../',import.meta.url);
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
// Test the real worker transport with independent expected outputs, not a call
// to the same tool implementation as an oracle.
test('worker tools return correct results and reject invalid inputs', {timeout:10000}, async t=>{
  const url=new URL('../src/tool-worker.js',import.meta.url).href;
  const worker=new Worker(`const {parentPort}=require('node:worker_threads');globalThis.self={postMessage:value=>parentPort.postMessage(value)};import(${JSON.stringify(url)}).then(()=>parentPort.on('message',data=>self.onmessage({data})));`,{eval:true});
  const ask=async(id,values)=>{const promise=once(worker,'message');worker.postMessage({id,values});return (await promise)[0];};
  const json=(data,structured=true)=>({text:JSON.stringify(data,null,2),data:structured?data:true});
  const plain=text=>({text,data:true});
  const cases=[
    ['json-format',{input:'{"n":9007199254740993,"n":2}',indent:'4'},plain('{\n    "n": 9007199254740993,\n    "n": 2\n}')],
    ['json-minify',{input:' { "s": "a b", "n": 1e+02 } '},plain('{"s":"a b","n":1e+02}')],
    ['json-validate',{input:'null'},json({valid:true})],
    ['json-tree',{input:'{"a":[null,false,2]}'},json({a:[null,false,2]})],
    ['regex',{input:'😀12',pattern:'(?<n>\\d+)',flags:'gu'},json([{match:'12',index:2,groups:['12'],namedGroups:{n:'12'}}])],
    ['diff',{input:'a\nb',second:'a\nc'},plain('  a\n- b\n+ c')],
    ['base64',{input:'😀',mode:'encode',variant:'Base64URL'},plain('8J-YgA')],
    ['url',{input:'%ED%95%9C%20%26%2F',mode:'decode'},plain('한 &/')],
    ['html',{input:'&amp;lt;&#x1F600;',mode:'decode'},plain('&lt;😀')],
    ['unicode',{input:'U+D55C U+1F600',mode:'decode'},plain('한😀')],
    ['hex',{input:'한',mode:'text-hex'},plain('ed959c')],
    ['jwt',{input:'e30.eyJzdWIiOiJhbGljZSJ9.fake'},json({header:{},payload:{sub:'alice'},signature:'fake',verified:false})],
    ['hash',{input:'한글',mode:'textMode',algorithm:'SHA-384'},plain(createHash('sha384').update('한글').digest('hex'))],
    ['hmac',{input:'abc',key:'secret',algorithm:'SHA-512'},plain(createHmac('sha512','secret').update('abc').digest('hex'))],
    ['timestamp',{input:'-1',mode:'milliseconds'},plain('1969-12-31T23:59:59.999Z')],
    ['timezone',{input:'2026-01-15T09:00',offset:'+09:00',zone:'America/New_York'},value=>{
      assert.match(value.text,/January 14, 2026.*7:00:00.*EST/);
      assert.equal(value.data,true);
    }],
    ['date',{input:'2024-02-28',mode:'add',days:'2',second:'2099-01-01'},plain('2024-03-01')],
    ['number',{input:'20000000000001',from:'16',to:'10'},plain('9007199254740993')],
    ['color',{input:'#0f0'},json({hex:'#00ff00',rgb:'rgb(0, 255, 0)',hsl:'hsl(120.0, 100.0%, 50.0%)'})],
    ['size',{input:'1000',from:'KB',to:'MB'},plain('1 MB')],
    ['cidr',{input:'192.0.2.5/30'},json({network:'192.0.2.4/30',first:'192.0.2.4',last:'192.0.2.7',addresses:'4',netmask:'255.255.255.252',usableHosts:'2',firstHost:'192.0.2.5',lastHost:'192.0.2.6'})],
    ['csv',{input:'name,note\r\nAlice,"a,b"',mode:'csv-json'},plain(JSON.stringify([{name:'Alice',note:'a,b'}],null,2))],
    ['case',{input:'HTTP server port',mode:'camel'},plain('httpServerPort')],
    ['stats',{input:'a\r\n😀'},json({codePoints:4,utf16Units:5,utf8Bytes:7,words:2,lines:2})],
    ['unique',{input:'a\r\nb\r\na'},plain('a\nb')],
    ['sort',{input:'b\na\nb',mode:'desc'},plain('b\nb\na')],
    ['lorem',{count:'3'},value=>{
      const paragraphs=value.text.split('\n\n');assert.equal(paragraphs.length,3);
      assert.ok(paragraphs.every(p=>p.trim().length>0));assert.equal(value.data,true);
    }],
    ['uuid',{count:'3'},value=>{
      const ids=value.text.split('\n');assert.equal(ids.length,3);assert.equal(new Set(ids).size,3);
      for(const id of ids)assert.match(id,/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/);
    }],
    ['password',{length:'32',upper:false,lower:false,digits:true,symbols:false},value=>assert.match(value.text,/^[0-9]{32}$/)],
    ['random',{length:'16',alphabet:'😀⭐'},value=>{
      assert.equal(Array.from(value.text).length,16);assert.ok(Array.from(value.text).every(x=>['😀','⭐'].includes(x)));
    }],
    ['qr',{input:'hello'},value=>{
      assert.match(value.text,/viewBox="0 0 29 29"/); // 21 modules + four-module quiet zone on each side.
      assert.match(value.text,/<path d="M4 4h1v1h-1z/);
      assert.equal(value.data,true);
    }]
  ];
  try {
    // New tools must add a real fixture rather than silently going untested.
    assert.deepEqual(cases.map(([id])=>id).sort(),tools.filter(tool=>!mainThreadTool(tool.id)).map(tool=>tool.id).sort());
    for(const [id,values,expected] of cases)await t.test(id,async()=>{
      const response=await ask(id,values);assert.equal(response.ok,true,response.error);
      if(typeof expected==='function')expected(response.value);
      else assert.deepEqual(response.value,expected);
    });
    await t.test('invalid input and execution errors reach the caller',async()=>{
      for(const [id,values,error] of [
        ['unknown',{},/Unknown tool/],
        ['xml-validate',{input:'<a/>'},/document context/],
        ['url',{input:'%ZZ',mode:'decode'},/URI malformed/],
        ['base64',{input:'a',mode:'decode',variant:'Base64'},/Invalid Base64/],
        ['uuid',{count:'101'},/Count/],
        ['password',{length:'20',upper:false,lower:false,digits:false,symbols:false},/Select character groups/],
        ['random',{length:'16',alphabet:'aaa'},/distinct characters/],
        ['lorem',{count:'0'},/Paragraph count/],
        ['hmac',{input:'abc',key:'',algorithm:'SHA-256'},/Key must not be empty/],
        ['json-tree',{input:'['.repeat(257)+'0'+']'.repeat(257)},/nesting/],
        ['case',{input:'한'.repeat(349526),mode:'upper'},/Input limit/]
      ]){
        const response=await ask(id,values);assert.equal(response.ok,false,id);assert.match(response.error,error,id);
      }
      const diagnostic=await ask('json-format',{input:'{\n "a": }',indent:'2'});
      assert.equal(diagnostic.ok,false);assert.deepEqual(diagnostic.location,{index:8,line:2,column:7});
      assert.deepEqual(await ask('base64',{input:'abc',mode:'encode',variant:'Base64'}),{ok:true,value:plain('YWJj')});
    });
    await t.test('file hash uses raw bytes transported through the worker',async()=>{
      const bytes=new Uint8Array([0,255,10,13]),file=new Blob([bytes]);
      assert.deepEqual(await ask('hash',{mode:'fileMode',file,algorithm:'SHA-256'}),{ok:true,value:plain(createHash('sha256').update(bytes).digest('hex'))});
    });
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
