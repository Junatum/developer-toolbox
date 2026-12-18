import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
import {tools} from '../src/tools.js';
import {categories,visibleTools,filterCounts,outputFile,createLiveRun} from '../src/ui.js';
import {runTool} from '../src/execute.js';
const tool=id=>tools.find(x=>x.id===id);
const ids=list=>list.map(x=>x.id);
const read=p=>readFile(new URL('../'+p,import.meta.url),'utf8');
test('category counts, favorites and recent order reflect the available tools',()=>{
 const favorites=['qr','json-format','not-installed'],recent=['qr','json-format','missing'];
 const counts=filterCounts(tools,favorites,recent);
 const groups=categories.flatMap(category=>{
  const selected=visibleTools(tools,category,'');
  assert.ok(selected.every(t=>t.category===category));
  assert.equal(counts[category],selected.length);
  return ids(selected);
 });
 assert.deepEqual(groups.sort(),ids(tools).sort());
 assert.equal(new Set(groups).size,tools.length);
 assert.equal(counts.all,tools.length);
 assert.equal(counts.favorites,2);
 assert.equal(counts.recent,2);
 assert.deepEqual(ids(visibleTools(tools,'favorites','',favorites)),['json-format','qr']);
 assert.deepEqual(ids(visibleTools(tools,'recent','',[],recent)),['qr','json-format']);
 assert.deepEqual(visibleTools(tools,'favorites','',[]),[]);
});
test('search accepts multilingual, normalized, multiple tokens and aliases',()=>{
 assert.ok(ids(visibleTools(tools,'all','ＪＳＯＮ pretty')).includes('json-format'));
 assert.ok(ids(visibleTools(tools,'all','서브넷 ipv6')).includes('cidr'));
 assert.deepEqual(ids(visibleTools(tools,'all','SHA256 checksum')),['hash']);
 assert.ok(ids(visibleTools(tools,'all','タイムゾーン')).includes('timezone'));
 assert.deepEqual(ids(visibleTools(tools,'format','qr')),[]);
 assert.deepEqual(ids(visibleTools(tools,'favorites','json',['qr'])),[]);
 assert.deepEqual(visibleTools(tools,'all','     '),tools);
});
test('download format follows current tool and direction',()=>{
 assert.deepEqual(outputFile(tool('qr'),{}),{name:'qr.svg',type:'image/svg+xml'});
 assert.deepEqual(outputFile(tool('csv'),{mode:'json-csv'}),{name:'converted.csv',type:'text/csv;charset=utf-8'});
 assert.equal(outputFile(tool('csv'),{mode:'csv-json'}).type,'application/json');
 assert.equal(outputFile(tool('json-tree'),{}).name,'json-tree.json');
 assert.equal(outputFile(tool('xml-format'),{}).type,'application/xml');
 assert.match(outputFile(tool('password'),{}).type,/^text\/plain/);
});


test('theme starts from the OS, toggles twice and follows system changes again',async()=>{
 const script=await read('src/theme.js');
 for(const initial of [false,true]){
  const media=Object.assign(new EventTarget(),{matches:initial});
  const document=Object.assign(new EventTarget(),{documentElement:{dataset:{theme:'light'}}});
  const removed=[],accesses=[];let changes=0;
  document.addEventListener('dt-theme-changed',()=>changes++);
  runInNewContext(script,{Event,document,matchMedia:q=>{assert.equal(q,'(prefers-color-scheme: dark)');return media;},localStorage:{removeItem:key=>removed.push(key),getItem:()=>accesses.push('read'),setItem:()=>accesses.push('write')}});
  const current=()=>document.documentElement.dataset.theme;
  assert.equal(current(),initial?'dark':'light');
  assert.deepEqual(removed,['dt.theme']);
  document.dispatchEvent(new Event('dt-theme'));
  assert.equal(current(),initial?'light':'dark');
  document.dispatchEvent(new Event('dt-theme'));
  assert.equal(current(),initial?'dark':'light');
  document.dispatchEvent(new Event('dt-theme'));
  media.matches=!initial;media.dispatchEvent(new Event('change'));
  assert.equal(current(),initial?'light':'dark');
  media.matches=initial;media.dispatchEvent(new Event('change'));
  assert.equal(current(),initial?'dark':'light');
  assert.equal(changes,6);assert.deepEqual(accesses,[]);
 }
});

function liveHarness(run=()=>{}){
 let sequence=0,runs=0,invalidations=0;
 const queued=new Map();
 const live=createLiveRun({
  run:()=>{runs++;return run();},
  invalidate:()=>invalidations++,
  schedule:(fn,delay)=>{assert.equal(delay,250);queued.set(++sequence,fn);return sequence;},
  unschedule:id=>queued.delete(id)
 });
 return {live,queued,get runs(){return runs;},get invalidations(){return invalidations;},flush(){for(const [id,fn] of [...queued]){queued.delete(id);fn();}}};
}
test('live runs require an initial manual run, then apply discrete changes immediately',()=>{
 const h=liveHarness();
 h.live.change('immediate');h.live.change();h.flush();
 assert.equal(h.runs,0);assert.equal(h.invalidations,0);assert.equal(h.live.enabled,false);
 h.live.start();assert.equal(h.runs,1);assert.equal(h.live.enabled,true);
 h.live.change('immediate');assert.equal(h.runs,2);assert.equal(h.invalidations,1);assert.equal(h.queued.size,0);
});
test('typing is coalesced, immediate options and manual execution supersede queued changes',()=>{
 const h=liveHarness();h.live.start();
 h.live.change();h.live.change();h.live.change();
 assert.equal(h.runs,1);assert.equal(h.queued.size,1);assert.equal(h.invalidations,3);
 h.flush();assert.equal(h.runs,2);
 h.live.change();h.live.change('immediate');h.flush();assert.equal(h.runs,3);
 h.live.change();h.live.start();h.flush();assert.equal(h.runs,4);
});
test('composition waits for completion and resetting cancels the pending session',()=>{
 const h=liveHarness();h.live.start();h.live.change();h.live.change('composition');h.live.change('composition');
 h.flush();assert.equal(h.runs,1);assert.equal(h.queued.size,0);
 h.live.change();h.flush();assert.equal(h.runs,2);
 h.live.change('composition');h.live.resume();h.flush();assert.equal(h.runs,3);
 h.live.change();h.live.reset();h.flush();h.live.resume();h.live.change('immediate');
 assert.equal(h.runs,3);assert.equal(h.live.enabled,false);
});
test('actual tool execution applies only the latest fields after the initial run',async()=>{
 let values={input:'{"a":1}',indent:'2'};let output;
 const h=liveHarness(()=>{output=runTool('json-format',{...values});});
 h.live.start();assert.equal((await output).text,'{\n  "a": 1\n}');
 values.indent='4';h.live.change('immediate');
 assert.equal((await output).text,'{\n    "a": 1\n}');
 values.input='{';h.live.change();h.flush();await assert.rejects(output);
 values.input='{"b":2}';h.live.change();values.input='{"c":3}';h.live.change();h.flush();
 assert.equal((await output).text,'{\n    "c": 3\n}');
});



test('filter counts track membership without mutating catalog or recent history',()=>{
 const catalog=[tool('qr'),tool('json-format'),tool('hash')],recent=['hash','missing','qr'],favorites=['qr','missing'];
 const original=ids(catalog),history=[...recent];
 assert.deepEqual(filterCounts(catalog,favorites,recent),{all:3,favorites:1,recent:2,format:1,encode:0,generate:2,convert:0,text:0});
 assert.deepEqual(ids(visibleTools(catalog,'recent','',favorites,recent)),['hash','qr']);
 assert.deepEqual(ids(visibleTools(catalog,'favorites','checksum',favorites,recent)),[]);
 assert.deepEqual(ids(catalog),original);assert.deepEqual(recent,history);
 assert.equal(filterCounts(catalog,[],[]).favorites,0);
});
