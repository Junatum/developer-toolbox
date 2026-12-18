// Exercise actual app.js event wiring and cancellation without a browser.
// The DOM and worker transport are minimal test doubles; no runtime dependency.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {runTool} from '../src/execute.js';

class Element extends EventTarget {
 constructor(tag){super();this.tag=tag;this.children=[];this.dataset={};this.attrs={};this.className='';this.value='';this.checked=false;this.disabled=false;this.hidden=false;this.text='';}
 get classList(){return {
  add:name=>{if(!this.className.split(' ').includes(name))this.className+=' '+name;},
  remove:name=>{this.className=this.className.split(' ').filter(x=>x!==name).join(' ');},
  contains:name=>this.className.split(' ').includes(name),
  toggle:(name,on)=>{const all=new Set(this.className.split(' ').filter(Boolean));if(on)all.add(name);else all.delete(name);this.className=[...all].join(' ');},
 };}
 get textContent(){return this.text+this.children.map(c=>c.textContent).join('');}
 set textContent(v){this.replaceChildren();this.text=String(v);}
 append(...nodes){for(const n of nodes){n.parent=this;this.children.push(n);}}
 replaceChildren(...nodes){for(const child of this.children)child.parent=null;this.children=[];this.text='';this.append(...nodes);}
 replaceWith(node){const p=this.parent;p.children[p.children.indexOf(this)]=node;node.parent=p;this.parent=null;}
 setAttribute(k,v){this.attrs[k]=String(v);}
 querySelector(selector){return this.find(n=>selector.startsWith('.')?n.classList.contains(selector.slice(1)):n.tag===selector);}
 querySelectorAll(selector){const result=[];for(const c of this.children){if(selector.startsWith('.')?c.classList.contains(selector.slice(1)):c.tag===selector)result.push(c);result.push(...c.querySelectorAll(selector));}return result;}
 find(fn){for(const c of this.children){if(fn(c))return c;const hit=c.find(fn);if(hit)return hit;}return null;}
 focus(){globalThis.document.activeElement=this;}
 setSelectionRange(start,end){this.selectionStart=start;this.selectionEnd=end;}
 click(){this.dispatchEvent(new Event('click'));}
 scrollIntoView(){}
}
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
test('app field events refresh results, cancel stale workers and reset on tool changes',async t=>{
 const document=new EventTarget(),window=new EventTarget();
 document.documentElement=new Element('html');document.documentElement.dataset.theme='light';
 document.body=new Element('body');document.documentElement.append(document.body);
 for(const id of ['header','main','footer','skip-link','toast']){const el=new Element('div');el.id=id;document.body.append(el);}
 document.createElement=tag=>new Element(tag);document.createElementNS=(_,tag)=>new Element(tag);
 document.getElementById=id=>document.body.find(n=>n.id===id);
 document.querySelector=s=>document.body.querySelector(s);
 const location={hash:'#json-format'},workers=[],storage=new Map(),clockTimers=new Map();let clockSequence=0;
 class Worker {
  constructor(){workers.push(this);this.terminated=false;}
  postMessage(message){this.message=message;}
  terminate(){this.terminated=true;}
  async complete(){try{const value=await runTool(this.message.id,this.message.values);this.onmessage({data:{ok:true,value}});}catch(e){this.onmessage({data:{ok:false,error:e.message,location:e.location}});}await Promise.resolve();}
 }
 const copies=[];let clipboardText='pasted text',clipboardRead=()=>Promise.resolve(clipboardText);
 const globals={document,window,location,navigator:{language:'en-US',clipboard:{readText:()=>clipboardRead(),writeText:async value=>{copies.push(value);}}},localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)},Worker,isSecureContext:true,setInterval:(fn,ms)=>{assert.equal(ms,1000);clockTimers.set(++clockSequence,fn);return clockSequence;},clearInterval:id=>clockTimers.delete(id)};
 for(const [key,value] of Object.entries(globals)){
  const old=Object.getOwnPropertyDescriptor(globalThis,key);
  Object.defineProperty(globalThis,key,{configurable:true,writable:true,value});
  t.after(()=>old?Object.defineProperty(globalThis,key,old):delete globalThis[key]);
 }
 window.scrollTo=()=>{};
 await import('../src/app.js');
 const $=id=>document.getElementById(id);
 const input=(id,value,event='input')=>{$(id).value=value;$(id).dispatchEvent(new Event(event));};
 const click=id=>$(id).dispatchEvent(new Event('click'));
 const open=id=>{location.hash='#'+id;window.dispatchEvent(new Event('hashchange'));};
 const latest=()=>workers.at(-1);
 const result=()=> $('output').querySelector('.result')?.textContent;
 assert.notEqual(document.activeElement,$('main'));
 const star=()=>document.querySelector('.tool-heading').querySelector('.star');
 assert.equal(star().attrs['aria-pressed'],'false');
 star().click();assert.equal(star().attrs['aria-pressed'],'true');
 assert.deepEqual(JSON.parse(storage.get('dt.favorites')),['json-format']);
 star().click();assert.equal(star().attrs['aria-pressed'],'false');
 assert.deepEqual(JSON.parse(storage.get('dt.favorites')),[]);
 input('field-input','{"a":1}');input('field-indent','4','change');
 assert.equal(workers.length,0);
 click('run');await latest().complete();assert.equal(result(),'{\n    "a": 1\n}');
 assert.equal($('copy').disabled,false);
 input('field-indent','8');const superseded=latest();
 assert.equal(result(),'{\n    "a": 1\n}');assert.equal($('copy').disabled,true);
 input('field-indent','8','change');assert.equal(latest(),superseded); // no duplicate
 input('field-indent','2');const newest=latest();assert.notEqual(newest,superseded);
 assert.equal(superseded.terminated,true);
 await newest.complete();assert.equal(result(),'{\n  "a": 1\n}');
 await superseded.complete();assert.equal(result(),'{\n  "a": 1\n}');
 input('field-input','{');await sleep(300);await latest().complete();
 assert.equal(result(),undefined);assert.equal($('status').className,'status error');
 assert.equal($('error-jump').hidden,false);click('error-jump');
 assert.equal($('field-input').selectionStart,1);
 input('field-input','{"recover":1}');input('field-input','{"last":2}');await sleep(300);
 assert.equal(latest().message.values.input,'{"last":2}');await latest().complete();
 assert.equal(result(),'{\n  "last": 2\n}');
 input('field-input','{"queued":true}');const count=workers.length;
 location.hash='#password';window.dispatchEvent(new Event('hashchange'));
 await sleep(300);assert.equal(workers.length,count);assert.equal(result(),undefined);
 input('field-length','12');assert.equal(workers.length,count);
 click('run');await latest().complete();assert.equal(result().length,12);
 $('field-upper').checked=false;$('field-upper').dispatchEvent(new Event('input'));
 const pending=latest();window.dispatchEvent(new Event('pagehide'));
 assert.equal(pending.terminated,true);assert.equal($('output'),null);
 await pending.complete();assert.equal($('output'),null);

 // The clock shares a single snapshot and does not drive the converter.
 let now=Date.parse('2026-12-18T02:00:00.123Z');t.mock.method(Date,'now',()=>now);
 open('timestamp');assert.equal(clockTimers.size,1);
 assert.equal($('clock-milliseconds').textContent,String(now));
 assert.equal($('clock-iso').textContent,'2026-12-18T02:00:00.123Z');
 const originalInput=$('field-input').value,originalWorkers=workers.length;
 now+=1000;[...clockTimers.values()][0]();
 assert.equal($('clock-seconds').textContent,String(Math.floor(now/1000)));
 assert.equal($('field-input').value,originalInput);assert.equal(workers.length,originalWorkers);
 input('field-mode','milliseconds','change');click('clock-use-now');
 assert.equal($('field-input').value,String(now));assert.equal(workers.length,originalWorkers);
 click('run');await latest().complete();assert.equal(result(),new Date(now).toISOString());
 const originalOutput=result();now+=1000;[...clockTimers.values()][0]();assert.equal(result(),originalOutput);
 click('clock-use-now');await latest().complete();assert.equal(result(),new Date(now).toISOString());
 // Changing tools removes the interval. Native datetime-local plus explicit offset.
 open('timezone');assert.equal(clockTimers.size,0);assert.equal($('field-input').type,'datetime-local');
 input('field-input','2026-12-18T09:00','change');input('field-offset','+09:00');
 click('run');await latest().complete();
 const utcResult=result();input('field-input','2026-12-18T00:00','change');input('field-offset','Z');
 await sleep(300);await latest().complete();assert.equal(result(),utcResult);
 // Date mode keeps each value separate and hidden controls unfocusable.
 open('date');assert.equal($('field-input').type,'date');assert.equal($('field-second').type,'date');
 assert.equal($('group-days').hidden,true);assert.equal($('field-days').disabled,true);
 input('field-input','2024-02-28','change');input('field-second','2024-03-01','change');
 click('run');await latest().complete();assert.equal(result(),'2');
 input('field-mode','add','change');assert.equal($('group-second').hidden,true);
 assert.equal($('field-days').disabled,false);await latest().complete();assert.equal(result(),'2024-03-06');
 input('field-days','-1');await sleep(300);await latest().complete();assert.equal(result(),'2024-02-27');
 input('field-mode','diff','change');await latest().complete();assert.equal(result(),'2');
 input('field-mode','add','change');await latest().complete();assert.equal(result(),'2024-02-27');
 // CIDR is a single text field; full values are kept intact.
 open('cidr');assert.equal($('field-prefix'),null);assert.equal($('field-input').value,'192.168.1.10/24');
 assert.equal(document.activeElement,$('main'));
 input('field-input','192.168.1.10/31');click('run');await latest().complete();
 assert.equal(JSON.parse(result()).usableHosts,'2');
 input('field-input','2001:db8::1/128');await sleep(300);await latest().complete();
 assert.equal(JSON.parse(result()).addresses,'1');assert.equal($('field-input').value,'2001:db8::1/128');
 input('field-input','192.168.1.10/33');await sleep(300);await latest().complete();
 assert.equal($('status').className,'status error');
 input('field-input','192.168.1.10/30');await sleep(300);await latest().complete();
 assert.equal(JSON.parse(result()).usableHosts,'2');
 // Native color picker starts the converter, keeps text/picker in sync,
 // coalesces dragging, and updates the palette on the latest result.
 open('color');assert.equal($('color-picker').type,'color');
 assert.equal($('color-picker').value,'#37a583');assert.equal($('color-picker').parent,$('field-input').parent);
 input('color-picker','#4f46e5');const firstColor=latest();
 input('color-picker','#4f46e5','change');assert.equal(latest(),firstColor); // no double run
 await firstColor.complete();assert.equal($('field-input').value,'#4f46e5');
 assert.equal(JSON.parse(result()).hex,'#4f46e5');
 let swatches=$('output').querySelectorAll('.palette-swatch');
 assert.equal(swatches.length,11);assert.equal(swatches[5].dataset.color,'#4f46e5');
 assert.equal(swatches[5].attrs['aria-current'],'true');
 input('field-input','rgb(255, 0, 0)');assert.equal($('color-picker').value,'#ff0000');
 assert.ok(swatches.every(s=>s.disabled));await sleep(300);await latest().complete();
 swatches=$('output').querySelectorAll('.palette-swatch');assert.equal(swatches[5].dataset.color,'#ff0000');
 const shade=swatches[6].dataset.color;swatches[6].dispatchEvent(new Event('click'));await latest().complete();
 assert.equal($('field-input').value,shade);assert.equal($('color-picker').value,shade);assert.equal(JSON.parse(result()).hex,shade);
 input('field-input','#oops');assert.equal($('color-picker').value,shade);
 await sleep(300);await latest().complete();assert.equal($('status').className,'status error');
 assert.equal($('output').querySelectorAll('.palette-swatch').length,0);
 input('color-picker','#112233');input('color-picker','#445566');input('color-picker','#445566','change');
 await latest().complete();assert.equal(JSON.parse(result()).hex,'#445566');
 assert.equal($('output').querySelectorAll('.palette-swatch')[5].dataset.color,'#445566');
 // Structured result and per-value clipboard action always use the latest result.
 open('cidr');click('run');await latest().complete();
 let keyCopy=$('output').find(x=>x.dataset.resultKey==='netmask');assert.ok(keyCopy);
 keyCopy.click();await Promise.resolve();assert.equal(copies.at(-1),'255.255.255.0');
 input('field-input','192.168.0.1/16');assert.equal(keyCopy.disabled,true);
 const copied=copies.length;keyCopy.click();await Promise.resolve();assert.equal(copies.length,copied);
 await sleep(300);await latest().complete();
 keyCopy=$('output').find(x=>x.dataset.resultKey==='netmask');keyCopy.click();await Promise.resolve();assert.equal(copies.at(-1),'255.255.0.0');
 // Clipboard and reverse conversion use the common input/live-run wiring.
 open('base64');click('paste-input');await sleep(0);assert.equal($('field-input').value,'pasted text');
 click('run');await latest().complete();assert.equal(result(),'cGFzdGVkIHRleHQ=');
 click('reverse-result');await latest().complete();assert.equal($('field-mode').value,'decode');assert.equal(result(),'pasted text');
 assert.equal($('field-input').value,'cGFzdGVkIHRleHQ=');
 // A delayed clipboard response must not overwrite a later edit or another tool.
 let resolvePaste;clipboardRead=()=>new Promise(resolve=>{resolvePaste=resolve;});
 click('paste-input');input('field-input','new edit');resolvePaste('obsolete');await sleep(0);
 assert.equal($('field-input').value,'new edit');
 click('paste-input');open('json-format');resolvePaste('wrong tool');await sleep(0);
 assert.equal($('field-input').value,'{"name":"SmartSafeHub","local":true,"features":["privacy","offline"]}');
 clipboardRead=()=>Promise.resolve(clipboardText);
 // Text file selection and drop stay local and preserve first-run behavior.
 const jsonFile=new Blob(['{\n "file": true\n}']);jsonFile.name='sample.json';
 $('import-input').files=[jsonFile];$('import-input').dispatchEvent(new Event('change'));await sleep(0);
 assert.equal($('field-input').value,'{\n "file": true\n}');assert.equal($('output').querySelector('.result'),null);
 assert.equal(document.querySelector('.editor-gutter').textContent,'1\n2\n3');
 assert.equal(document.querySelector('.editor-mirror').textContent,'{\n "file": true\n}\n');
 click('run');await latest().complete();assert.equal(result(),'{\n  "file": true\n}');
 const dropped=new Blob(['{"drop":true}']);const drop=Object.assign(new Event('drop',{cancelable:true}),{dataTransfer:{files:[dropped]}});
 $('group-input').dispatchEvent(drop);assert.equal(drop.defaultPrevented,true);await sleep(300);await latest().complete();assert.equal(result(),'{\n  "drop": true\n}');
 // Real match data drives highlight and capture details without rerunning regex.
 open('regex');input('field-input','abc 123 xyz 456');input('field-pattern','(?<num>\\d+)');click('run');await latest().complete();
 assert.equal($('output').querySelectorAll('.regex-highlight').length,2);
 const match=$('output').querySelector('.regex-match');match.open=true;match.dispatchEvent(new Event('toggle'));
 assert.ok(match.textContent.includes('Group num'));
 // Palette harmony and contrast update independently while the original color stays selected.
 open('color');input('color-picker','#ff0000');await latest().complete();
 assert.equal($('output').querySelectorAll('.harmony-swatch').length,8);
 assert.equal($('output').querySelectorAll('.contrast-row').length,3);
 const paletteCopy=$('output').find(x=>x.tag==='button'&&x.textContent==='Copy colors');paletteCopy.click();await Promise.resolve();assert.equal(copies.at(-1).split('\n').length,11);
 const colorWorkers=workers.length;input('contrast-picker','#000000');assert.equal(workers.length,colorWorkers);
 assert.equal(JSON.parse(result()).hex,'#ff0000');
 // File mode hashes raw bytes using the existing worker and protects stale results.
 open('hash');input('field-mode','fileMode','change');assert.equal($('group-input').hidden,true);
 assert.equal($('run').disabled,true);
 const binary=new Blob([new Uint8Array([0,255,13,10])]);binary.name='binary.dat';
 $('hash-file').files=[binary];$('hash-file').dispatchEvent(new Event('change'));assert.equal($('run').disabled,false);
 click('run');await latest().complete();assert.equal(result(),(await runTool('hash',{mode:'fileMode',file:binary,algorithm:'SHA-256'})).text);
 input('field-algorithm','SHA-512','change');await latest().complete();assert.equal(result().length,128);
 assert.ok(latest().message.values.file instanceof Blob);assert.equal(latest().message.values.input,undefined);
 input('field-mode','textMode','change');await latest().complete();assert.equal(latest().message.values.file,undefined);assert.equal($('group-hash-file').hidden,true);
 input('field-mode','fileMode','change');await latest().complete();assert.equal($('run').disabled,true);assert.equal($('copy').disabled,true);
 // The quick selector only stores/renders tool identifiers and resets tool data.
 const quick=document.querySelector('.quick-switch');assert.ok(quick);
 assert.ok(quick.find(el=>el.value==='color'));
 quick.value='color';quick.dispatchEvent(new Event('change'));assert.equal(location.hash,'#color');
 window.dispatchEvent(new Event('hashchange'));assert.equal($('field-input').value,'#37a583');
 assert.equal(result(),undefined);
 window.dispatchEvent(new Event('pagehide'));assert.equal(clockTimers.size,0);
});
