// SPDX-License-Identifier: GPL-3.0-or-later
// Local, dependency-free presentation and interaction helpers.
import {color,unhex,hex} from './core.js';
import {MAX_INPUT_BYTES,checkInputs} from './limits.js';

const reversals={
 encode:'decode',decode:'encode','text-hex':'hex-text','hex-text':'text-hex',
 'text-bin':'bin-text','bin-text':'text-bin','csv-json':'json-csv','json-csv':'csv-json',
 seconds:'to-seconds','to-seconds':'seconds',milliseconds:'to-milliseconds','to-milliseconds':'milliseconds'
};
const reversibleModes=new Set(['base64','url','html','unicode','hex','csv','timestamp']);
export const canReverse=id=>reversibleModes.has(id)||id==='number'||id==='size';
export function reverseValues(id,values,result){
 if(!canReverse(id))return null;
 let next;
 if(id==='number'||id==='size'){
  const input=id==='size'?result.slice(0,-(values.to.length+1)):result;
  next={...values,input,from:values.to,to:values.from};
 }else if(Object.hasOwn(reversals,values.mode))next={...values,input:result,mode:reversals[values.mode]};
 else return null;
 checkInputs(next);return next;
}
export async function readTextFile(file){
 if(!(file instanceof Blob)||file.size>MAX_INPUT_BYTES)throw Error('Input limit: 1 MiB per field');
 return new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer());
}
export const structuredTools=new Set(['cidr','color','stats','jwt','json-validate','xml-validate','regex']);
const fieldNames={
 network:'networkAddress',first:'firstAddress',last:'lastAddress',addresses:'addressCount',
 netmask:'netmask',usableHosts:'usableHosts',firstHost:'firstHost',lastHost:'lastHost',
 codePoints:'codePoints',utf16Units:'utf16Units',utf8Bytes:'utf8Bytes',words:'words',lines:'lines',
 hex:'HEX',rgb:'RGB',hsl:'HSL',valid:'validResult',header:'jwtHeader',payload:'jwtPayload',
 signature:'jwtSignature',verified:'jwtVerified'
};
export function resultRows(id,data){
 if(!structuredTools.has(id)||id==='regex'||!data||typeof data!=='object')return [];
 const rows=Object.entries(data).map(([key,value])=>({key,label:fieldNames[key]||key,value:typeof value==='string'?value:JSON.stringify(value,null,2)}));
 if(id==='cidr'&&data.netmask&&Number(data.network.split('/').at(-1))<31){const last=rows.find(row=>row.key==='last');if(last)last.label='broadcastAddress';}
 if(id==='jwt')for(const section of ['header','payload']){
  const claims=data[section];if(!claims||typeof claims!=='object'||Array.isArray(claims))continue;
  for(const [key,value] of Object.entries(claims).slice(0,24))rows.push({key:section+'.'+key,label:section+'.'+key,value:typeof value==='string'?value:JSON.stringify(value,null,2)});
 }
 return rows;
}
// Preserve UTF-16 indexes provided by the worker, including zero-length matches.
export function matchSegments(input,matches){
 const result=[];let cursor=0;
 for(const m of matches){
  if(!Number.isInteger(m.index)||m.index<cursor||m.index>input.length||typeof m.match!=='string'||input.slice(m.index,m.index+m.match.length)!==m.match)continue;
  if(m.index>cursor)result.push({text:input.slice(cursor,m.index),match:false});
  result.push({text:m.match,match:true,index:m.index});cursor=m.index+m.match.length;
 }
 if(cursor<input.length)result.push({text:input.slice(cursor),match:false});
 return result;
}
const rgb=value=>Array.from(unhex(color(value).hex.slice(1)));
export function relativeLuminance(value){
 const [r,g,b]=rgb(value).map(x=>{const s=x/255;return s<=.04045?s/12.92:((s+.055)/1.055)**2.4;});
 return .2126*r+.7152*g+.0722*b;
}
export function contrastRatio(a,b){
 const x=relativeLuminance(a),y=relativeLuminance(b);
 return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);
}
export function contrastGrades(a,b){
 const ratio=contrastRatio(a,b);
 return {ratio,aa:ratio>=4.5,aaa:ratio>=7,largeAA:ratio>=3,largeAAA:ratio>=4.5};
}
// Rotate hue in HSL, preserving saturation and lightness; always retain the exact base.
export function colorHarmonies(value){
 const base=color(value).hex,[r,g,b]=rgb(base).map(n=>n/255),max=Math.max(r,g,b),min=Math.min(r,g,b),d=max-min;
 const hue=d?60*(max===r?((g-b)/d+6)%6:max===g?(b-r)/d+2:(r-g)/d+4):0;
 function rotate(amount){
  if(amount===0||!d)return base;
  const h=((hue+amount)%360+360)%360/60,x=d*(1-Math.abs(h%2-1));
  const channels=[[d,x,0],[x,d,0],[0,d,x],[0,x,d],[x,0,d],[d,0,x]][Math.floor(h)];
  return '#'+hex(channels.map(n=>Math.round((n+min)*255)));
 }
 return [['complementary',[0,180]],['analogous',[-30,0,30]],['triadic',[0,120,240]]]
  .map(([label,angles])=>({label,colors:angles.map(rotate)}));
}
// Editor presentation is bounded separately from the converter's 1 MiB input budget.
export const EDITOR_LIMIT=32768;
export function syntaxTokens(text,language){
 if(text.length>EDITOR_LIMIT)return null;
 const re=language==='json'?/"(?:[^"\\]|\\[\s\S])*"\s*(?=:)|"(?:[^"\\]|\\[\s\S])*"|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|\b(?:true|false|null)\b|[{}\[\],:]/g:
 /<!--[\s\S]*?(?:-->|$)|<!\[CDATA\[[\s\S]*?(?:\]\]>|$)|<\?[\s\S]*?(?:\?>|$)|<\/?[\w:.-]+|\/?\>|"[^"]*"|'[^']*'|[\w:.-]+(?:\s*=)?|&(?:#\w+|\w+);/g;
 const tokens=[];let offset=0;
 for(const m of text.matchAll(re)){
  if(tokens.length>6000)return null;
  if(m.index>offset)tokens.push({text:text.slice(offset,m.index),kind:''});
  const value=m[0];let kind;
  if(language==='json')kind=value.startsWith('"')?(text[m.index+value.length]===':'?'key':'string'):/^-?\d/.test(value)?'number':/^(true|false|null)$/.test(value)?'literal':'punctuation';
  else kind=value.startsWith('<!--')?'comment':value.startsWith('<')||value.endsWith('>')?'tag':/^["']/.test(value)?'string':value.startsWith('&')?'literal':value.endsWith('=')?'key':'';
  tokens.push({text:value,kind});offset=m.index+value.length;
 }
 if(offset<text.length)tokens.push({text:text.slice(offset),kind:''});
 return tokens;
}
export const editorLanguage=id=>id.startsWith('json-')?'json':id.startsWith('xml-')?'xml':null;
export function lineNumbers(text){
 let count=1;
 for(const c of text)if(c==='\n'&&++count>5000)return '';
 return Array.from({length:count},(_,i)=>String(i+1)).join('\n');
}
