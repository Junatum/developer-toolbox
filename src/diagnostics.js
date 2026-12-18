// SPDX-License-Identifier: GPL-3.0-or-later
// Error locations are UTF-16 offsets (the same offsets used by native textareas).
export function sourceLocation(text,index){
 index=Math.min(text.length,Math.max(0,index));
 const lines=text.slice(0,index).split(/\r\n|\r|\n/);
 return {index,line:lines.length,column:lines.at(-1).length+1};
}
export function locationFromLine(text,line,column){
 if(!Number.isInteger(line)||line<1||!Number.isInteger(column)||column<1)return null;
 let offset=0;
 let current=1;for(const m of text.matchAll(/\r\n|\r|\n/g)){if(current>=line)break;offset=m.index+m[0].length;current++;}if(current!==line)return null;
 const rest=text.slice(offset).split(/\r\n|\r|\n/,1)[0];
 if(column>rest.length+1)return null;
 return sourceLocation(text,offset+column-1);
}
// A bounded grammar walk used only when JSON.parse rejects the input.
export function jsonErrorIndex(text){
 let i=0;
 const ws=()=>{while(i<text.length&&/[ \t\r\n]/.test(text[i]))i++;};
 const fail=()=>{throw i;};
 function string(){
  if(text[i++]!=='"'){i--;fail();}
  while(i<text.length){
   const c=text[i++];
   if(c==='"')return;
   if(c==='\\'){
    if(i>=text.length)fail();
    const e=text[i++];
    if(e==='u'){for(let n=0;n<4;n++){if(!/[0-9a-f]/i.test(text[i]||''))fail();i++;}}
    else if(!'"\\/bfnrt'.includes(e)){i--;fail();}
   }else if(c.charCodeAt(0)<32){i--;fail();}
  }
  fail();
 }
 function value(depth){
  ws();if(depth>256)fail();
  const c=text[i];
  if(c==='"'){string();return;}
  if(c==='{'||c==='['){
   const object=c==='{',close=object?'}':']';i++;ws();if(text[i]===close){i++;return;}
   while(true){
    ws();if(object){string();ws();if(text[i]!==':')fail();i++;}
    value(depth+1);ws();
    if(text[i]===close){i++;return;}
    if(text[i]!==',')fail();i++;
   }
  }
  if(c==='t'||c==='f'||c==='n'){
   const literal=c==='t'?'true':c==='f'?'false':'null';
   for(const ch of literal){if(text[i]!==ch)fail();i++;}return;
  }
  if(c==='-'||/[0-9]/.test(c||'')){
   if(c==='-')i++;
   if(text[i]==='0')i++;else{if(!/[1-9]/.test(text[i]||''))fail();while(/[0-9]/.test(text[i]||''))i++;}
   if(text[i]==='.'){i++;if(!/[0-9]/.test(text[i]||''))fail();while(/[0-9]/.test(text[i]||''))i++;}
   if(/[eE]/.test(text[i]||'')){i++;if(/[+-]/.test(text[i]||''))i++;if(!/[0-9]/.test(text[i]||''))fail();while(/[0-9]/.test(text[i]||''))i++;}
   return;
  }
  fail();
 }
 try{value(0);ws();if(i!==text.length)fail();return null;}catch(index){if(typeof index==='number')return index;throw index;}
}
export function parseJSON(text){
 try{return JSON.parse(text);}catch{
  const error=Error('Invalid JSON'),index=jsonErrorIndex(text);
  if(index!==null)error.location=sourceLocation(text,index);
  throw error;
 }
}
export function xmlErrorLocation(text,detail){
 const match=detail.match(/line(?:\s+number)?\s*[: ]\s*(\d+)\s*(?:[,;:]|at)?\s*column\s*[: ]\s*(\d+)/i);
 return match?locationFromLine(text,Number(match[1]),Number(match[2])):null;
}
