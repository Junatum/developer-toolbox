// Presentation helpers; no browser or external dependencies.
export const categories=['format','encode','generate','convert','text'];
export const filters=['all','favorites','recent',...categories];
const aliases={
 'json-format':'pretty print beautify 들여쓰기', 'json-minify':'compact compress 압축', 'json-validate':'lint syntax 문법', 'json-tree':'viewer object array',
 'xml-format':'pretty print beautify', 'xml-validate':'lint syntax', regex:'regexp regular expression 정규식', diff:'compare difference 비교',
 base64:'b64 base64url utf8',url:'percent uri urlencode urldecode',html:'escape unescape entity',unicode:'codepoint utf8',hex:'hexadecimal binary bytes',jwt:'token bearer claims',
 uuid:'guid v4',password:'passwd random 비밀번호',hash:'sha256 sha384 sha512 checksum digest 체크섬',hmac:'signature sha256',qr:'qrcode 큐알',random:'random string',
 timestamp:'epoch unix iso8601',timezone:'utc iana time zone',date:'days calendar',number:'radix binary hexadecimal',color:'rgb hsl hex 색상',size:'bytes kb mb gb mib gib',cidr:'subnet ipv4 ipv6 ip network 서브넷',csv:'spreadsheet comma separated',case:'camel snake kebab pascal',stats:'word count 글자수',unique:'deduplicate 중복',sort:'order 정렬',lorem:'placeholder dummy 더미'
};
const normalize=v=>String(v).normalize('NFKC').toLowerCase();
export function visibleTools(tools,filter,search,favorites=[],recent=[]){
 const tokens=normalize(search).trim().split(/\s+/).filter(Boolean);
 const selected=tools.filter(x=>filter==='all'||filter==='favorites'&&favorites.includes(x.id)||filter==='recent'&&recent.includes(x.id)||filter===x.category).filter(x=>{
  const haystack=normalize([x.id,...x.names,...x.description,aliases[x.id]||''].join(' '));return tokens.every(q=>haystack.includes(q));
 });
 if(filter==='recent')selected.sort((a,b)=>recent.indexOf(a.id)-recent.indexOf(b.id));
 return selected;
}
export function filterCounts(tools,favorites,recent){return Object.fromEntries(filters.map(f=>[f,visibleTools(tools,f,'',favorites,recent).length]));}
export function outputFile(tool,values){
 if(tool.kind==='qr')return {name:'qr.svg',type:'image/svg+xml'};
 if(tool.id==='csv'&&values.mode==='json-csv')return {name:'converted.csv',type:'text/csv;charset=utf-8'};
 if(tool.id==='csv'||['json-format','json-minify','json-tree','json-validate','jwt'].includes(tool.id))return {name:tool.id+'.json',type:'application/json'};
 if(tool.id==='xml-format')return {name:'formatted.xml',type:'application/xml'};
 return {name:tool.id+'.txt',type:'text/plain;charset=utf-8'};
}
// Original SVG line glyphs, drawn for this application, not an external icon pack.
export const glyphs={
 format:'M8 4H6a3 3 0 0 0-3 3v2l-2 3 2 3v2a3 3 0 0 0 3 3h2m8-16h2a3 3 0 0 1 3 3v2l2 3-2 3v2a3 3 0 0 1-3 3h-2',encode:'m8 7-5 5 5 5m8-10 5 5-5 5m-3-14-2 18',generate:'M12 2v5m0 10v5M2 12h5m10 0h5M8 8l8 8m0-8-8 8',convert:'M3 8h17m-4-4 4 4-4 4M21 16H4m4-4-4 4 4 4',text:'M3 5h18M3 10h13M3 15h18M3 20h9',
 search:'M10 17a7 7 0 1 1 0-14 7 7 0 0 1 0 14Zm5-2 6 6',moon:'M20 15A8 8 0 0 1 9 4a9 9 0 1 0 11 11Z',sun:'M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10Zm0-5v2m0 16v2M2 12h2m16 0h2M5 5l2 2m10 10 2 2m0-14-2 2M7 17l-2 2',system:'M3 4h18v13H3zM8 21h8m-4-4v4',star:'m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.6l6.2-.9Z',shield:'M12 3 21 7v6c0 4-4 7-9 9-5-2-9-5-9-9V7Zm-4 9 3 3 5-5',back:'m10 5-7 7 7 7m-7-7h18',all:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',recent:'M12 6v6l4 2M4 5v5h5M4 10a8 8 0 1 1 0 6',close:'m6 6 12 12M18 6 6 18',copy:'M8 8h12v13H8zM16 8V3H3v13h5',download:'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',check:'m5 12 4 4 10-10',arrow:'m9 5 7 7-7 7',down:'m5 9 7 7 7-7',
 'json-format':'M8 3H5v6l-3 3 3 3v6h3m8-18h3v6l3 3-3 3v6h-3M10 8h4m-4 4h6m-6 4h4', 'json-minify':'M4 4h16M4 20h16m-8-14v12m-4-8 4 4 4-4', 'json-validate':'M8 3H5v6l-3 3 3 3v6h3m8-18h3v6l3 3-3 3v6h-3m-8-9 3 3 5-6', 'json-tree':'M4 3v14h5M4 8h5M9 5h11v6H9zM9 14h11v6H9z',
 'xml-format':'m8 5-6 7 6 7m8-14 6 7-6 7m-2-16-4 18', 'xml-validate':'m7 5-5 6 5 6m10-12 5 6-5 6m-8-3 3 3 4-6',regex:'M4 4h16v16H4zM8 8l8 8m0-8-8 8m4-10v12M6 12h12',diff:'M3 4h18v16H3zM7 8v6m-3-3h6m4 5h6',base64:'M3 6h18v12H3zM7 9h3v6H7zm7 0h3v6h-3',url:'M10 8l3-3a5 5 0 0 1 7 7l-3 3m-3 1-3 3a5 5 0 0 1-7-7l3-3m2 6 6-6',html:'m7 6-5 6 5 6m10-12 5 6-5 6M10 16l4-8',unicode:'M5 4v10a7 7 0 0 0 14 0V4M5 20h14',hex:'M4 6h5v5H4zM15 6h5v5h-5zM4 15h5m6-1v5',jwt:'M5 3h14v6H5zM5 12h14v9H5zM9 6h6m-6 10h6',uuid:'M3 5h18v14H3zM6 9h3m3 0h6m-12 6h6m3 0h3',password:'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3m-4 5v2',hash:'M9 3 6 21M18 3l-3 18M3 9h18M2 15h18',hmac:'M9 11a5 5 0 1 1 4 5l-7 6H2v-4l7-7Zm6-4h1',qr:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h3v3h4v4h-7z',random:'M3 6h4l10 12h4m-4-4 4 4-4 4M3 18h4l3-4m4-4 3-4h4m-4-4 4 4-4 4',timestamp:'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm0 4v5l4 2',timezone:'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm0 0c-6 6-6 12 0 18 6-6 6-12 0-18ZM3 12h18',date:'M3 6h18v15H3zM7 3v6m10-6v6M3 11h18m-13 5h2m4 0h2',number:'M5 4h5v7H5zM16 4v7m-11 4h5v5H5zm11 0h4v5h-4z',color:'M12 3a9 9 0 1 0 0 18h2a2 2 0 0 0 0-4 2 2 0 0 1 0-4h5a2 2 0 0 0 2-2 9 9 0 0 0-9-8ZM7 10h.1M12 7h.1M6 15h.1',size:'M3 4h18v6H3zM3 14h18v6H3zM6 7h2m-2 10h2m9-10h1m-1 10h1',cidr:'M9 3h6v6H9zM3 16h6v5H3zM15 16h6v5h-6zM12 9v4M6 16v-3h12v3',csv:'M3 4h18v16H3zM3 9h18m-18 5h18M9 4v16m6-16v16',case:'m3 17 5-12 5 12M5 12h6m4-1h5v6h-5v-3h5',stats:'M3 20h18M6 17v-6m6 6V4m6 13V8',unique:'M3 5h18M3 10h12m-12 5h18M3 20h9m2-1 3 3 5-6',sort:'M6 4v16m-4-4 4 4 4-4M13 5h8m-8 6h6m-6 6h4',lorem:'M3 4h18M12 4v16m-4 0h8M3 4v4m18-4v4'
};

// One live-update session per opened tool. No processing before the first
// explicit run. Discrete controls run immediately; typed input is coalesced.
export function createLiveRun({run,invalidate,schedule=setTimeout,unschedule=clearTimeout,delay=250}){
 let enabled=false,queued=null,composing=false;
 function clearQueued(){if(queued!==null){unschedule(queued);queued=null;}}
 function start(){clearQueued();enabled=true;composing=false;run();}
 function change(mode='typed'){
  if(!enabled)return;
  clearQueued();composing=mode==='composition';invalidate();
  if(composing)return;
  if(mode==='immediate')run();
  else queued=schedule(()=>{queued=null;run();},delay);
 }
 function reset(){clearQueued();enabled=false;composing=false;}
 return {get enabled(){return enabled;},start,change,reset,resume(){if(composing)change();}};
}
