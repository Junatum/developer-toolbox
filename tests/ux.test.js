import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {canReverse,reverseValues,readTextFile,resultRows,matchSegments,contrastRatio,contrastGrades,colorHarmonies,syntaxTokens,lineNumbers} from '../src/ux.js';
import {parseJSON,jsonErrorIndex,sourceLocation,locationFromLine,xmlErrorLocation} from '../src/diagnostics.js';
import {digestFile,MAX_HASH_FILE_BYTES,regexMatches} from '../src/core.js';
import {runTool} from '../src/execute.js';

test('reversible tools transfer the exact result and switch direction/units',async()=>{
 for(const [id,values] of [
  ['base64',{input:'한글 😀',mode:'encode',variant:'Base64URL'}],
  ['url',{input:'문자 & ?#',mode:'encode'}],
  ['html',{input:'<a>&',mode:'encode'}],
  ['unicode',{input:'😀',mode:'encode'}],
  ['hex',{input:'hello',mode:'text-bin'}],
  ['number',{input:'18446744073709551616',from:'10',to:'16'}],
  ['size',{input:'1024',from:'MiB',to:'GiB'}],
  ['timestamp',{input:'1700000000',mode:'seconds'}],
  ['csv',{input:'name,score\r\nAlice,10',mode:'csv-json'}]
 ]){
  assert.equal(canReverse(id),true);
  const result=await runTool(id,values),next=reverseValues(id,values,result.text);
  const reversed=await runTool(id,next);assert.equal(typeof reversed.text,'string');
  if(!['csv','size'].includes(id))assert.equal(reversed.text,values.input,id);
  if(id==='size')assert.equal(reversed.text,'1024 MiB');
  if(id==='csv')assert.equal(reversed.text,'"name","score"\r\n"Alice","10"');
  assert.notEqual(next,values);
 }
 assert.equal(canReverse('hash'),false);assert.equal(reverseValues('hash',{},'a'),null);
 assert.throws(()=>reverseValues('base64',{mode:'encode'},'a'.repeat(1048577)),/Input limit/);
});
test('file imports decode UTF-8, preserve bytes logically and reject oversized or invalid text',async()=>{
 assert.equal(await readTextFile(new Blob(['한글\n😀'])),'한글\n😀');
 assert.equal(await readTextFile(new Blob([])),'');
 await assert.rejects(readTextFile(new Blob([new Uint8Array([0xff])])),/encoded data/);
 await assert.rejects(readTextFile(new Blob([new Uint8Array(1048577)])),/Input limit/);
 await assert.rejects(readTextFile('path'),/Input limit/);
});
test('hash file uses original binary bytes including zeros and invalid UTF-8',async()=>{
 const bytes=new Uint8Array([0,255,1,127,128,10,13]),file=new Blob([bytes]);
 for(const alg of ['SHA-256','SHA-384','SHA-512']){
  const expected=createHash(alg.replace('-','').toLowerCase()).update(bytes).digest('hex');
  assert.equal(await digestFile(file,alg),expected);
  assert.equal((await runTool('hash',{mode:'fileMode',file,algorithm:alg})).text,expected);
 }
 assert.equal(await digestFile(new Blob([])),createHash('sha256').digest('hex'));
 await assert.rejects(digestFile(new Blob([new Uint8Array(MAX_HASH_FILE_BYTES+1)])),/32 MiB/);
 await assert.rejects(digestFile(null),/Select a file/);
 await assert.rejects(digestFile(file,'MD5'),/Unsupported/);
});
test('structured result rows keep exact values, nested JWT claims and unverified flag',async()=>{
 const cidr=await runTool('cidr',{input:'192.168.1.10/24'});
 assert.equal(resultRows('cidr',cidr.data).find(x=>x.key==='usableHosts').value,'254');
 const token=Buffer.from('{"alg":"none"}').toString('base64url')+'.'+Buffer.from('{"sub":"alice","__proto__":{"test":1}}').toString('base64url')+'.';
 const jwt=await runTool('jwt',{input:token}),rows=resultRows('jwt',jwt.data);
 assert.equal(rows.find(x=>x.key==='verified').value,'false');
 assert.equal(rows.find(x=>x.key==='payload.sub').value,'alice');
 assert.equal(rows.find(x=>x.key==='payload.__proto__').value,'{\n  "test": 1\n}');
 assert.equal(JSON.parse(jwt.text).verified,false);
});
test('regex display uses worker indexes and preserves input, groups and zero-length matches',()=>{
 const input='😀123 <img>456';
 const matches=regexMatches(input,'(?<digits>\\d+)','g');
 assert.equal(matches[0].index,2);assert.equal(matches[0].namedGroups.digits,'123');
 const segments=matchSegments(input,matches);
 assert.equal(segments.map(x=>x.text).join(''),input);
 assert.deepEqual(segments.filter(x=>x.match).map(x=>x.text),['123','456']);
 const zero=matchSegments('ab',regexMatches('ab','(?=.)','g'));
 assert.equal(zero.filter(x=>x.match).length,2);assert.equal(zero.map(x=>x.text).join(''),'ab');
});
test('color contrast and hue rotations have correct reference values',()=>{
 assert.equal(contrastRatio('#000','#fff'),21);
 assert.equal(contrastRatio('#fff','#fff'),1);
 assert.deepEqual(contrastGrades('#000','#fff'),{ratio:21,aa:true,aaa:true,largeAA:true,largeAAA:true});
 assert.equal(contrastGrades('#777','#fff').aa,false);
 assert.equal(contrastGrades('#777','#fff').largeAA,true);
 assert.equal(contrastGrades('#767676','#fff').aa,true);
 assert.deepEqual(colorHarmonies('#f00').map(x=>x.colors),[['#ff0000','#00ffff'],['#ff0080','#ff0000','#ff8000'],['#ff0000','#00ff00','#0000ff']]);
 assert.ok(colorHarmonies('#888').every(x=>x.colors.every(y=>y==='#888888')));
});
test('syntax editor preserves exact source with bounded highlighting and line numbers',()=>{
 for(const [language,input] of [['json','{\n "key": "value \\"x\\"", "number": 1e-5, "bool": true\n}'],['xml','<root x="a">&lt;<!-- comment --><a/></root>']]){
  const parts=syntaxTokens(input,language);assert.equal(parts.map(p=>p.text).join(''),input);assert.ok(parts.some(p=>p.kind));
 }
 assert.equal(syntaxTokens('x'.repeat(32769),'json'),null);
 assert.equal(lineNumbers('a\nb\n'),'1\n2\n3');
 assert.equal(lineNumbers('\n'.repeat(5000)),'');
});
test('JSON diagnostics report exact UTF-16 line and column without exposing source snippets',()=>{
 for(const [value,index] of [['{\n "x": }',8],['[1,]',3],['{"x":"\\u00zz"}',10],['{"x":01}',6],['[1',2],['{"😀": }',7],['true false',5]]){
  assert.equal(jsonErrorIndex(value),index,value);
  assert.throws(()=>parseJSON(value),e=>e.message==='Invalid JSON'&&e.location.index===index);
 }
 assert.equal(jsonErrorIndex('{"a":[0,-1.5e+2,true,false,null,"x"]}'),null);
 assert.deepEqual(sourceLocation('a\r\nb',3),{index:3,line:2,column:1});
 assert.deepEqual(locationFromLine('a\r\nb',2,1),{index:3,line:2,column:1});
 assert.equal(locationFromLine('a\nb',3,1),null);
 assert.deepEqual(xmlErrorLocation('<a>\n</b>','error on line 2 at column 3: mismatch'),{index:6,line:2,column:3});
});
