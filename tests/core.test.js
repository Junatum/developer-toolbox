import {test} from 'node:test';import assert from 'node:assert/strict';import {createHash,createHmac} from 'node:crypto';import * as c from '../src/core.js';import {tools} from '../src/tools.js';import {qrMatrix,qrSvg} from '../src/qr.js';
test('JSON preserves numeric tokens and duplicate keys',()=>{const s='{"x":900719925474099312345,"x":2,"s":"a\\\"b","a":[{},[]]}';assert.equal(c.jsonLexFormat(c.jsonLexFormat(s,2),0),s);assert.throws(()=>c.jsonLexFormat('{a:1}'));});
test('JSON validation',()=>{assert.deepEqual(tools.find(t=>t.id==='json-validate').run({input:'null'}),{valid:true});assert.throws(()=>tools.find(t=>t.id==='json-validate').run({input:'['}));});
test('line diff and bounded work',()=>{assert.equal(c.textDiff('a\nb','a\nc'),'  a\n- b\n+ c');assert.throws(()=>c.textDiff('a\n'.repeat(1500),'b\n'.repeat(1500)));});
test('regex captures and unicode zero-width matches',()=>{assert.deepEqual(c.regexMatches('abc 12','(\\d+)','g')[0].groups,['12']);assert.deepEqual(c.regexMatches('😀','(?:)','gu').map(x=>x.index),[0,2]);assert.throws(()=>c.regexMatches('x','[','g'));});
test('Base64 and Base64URL Unicode',()=>{for(const url of [true,false])assert.equal(c.base64(c.base64('한글😀',false,url),true,url),'한글😀');assert.throws(()=>c.base64('a',true));assert.throws(()=>c.base64('/w==',true));});
test('HTML entities do not recursively decode',()=>{assert.equal(c.htmlEntities(c.htmlEntities('<script>&"\''),true),'<script>&"\'');assert.equal(c.htmlEntities('&amp;lt;',true),'&lt;');assert.equal(c.htmlEntities('&#x1F600;',true),'😀');});
test('unicode and byte conversion',()=>{assert.equal(c.unicode(c.unicode('한😀'),true),'한😀');assert.throws(()=>c.unicode('U+D800',true));for(const [a,b] of [['text-hex','hex-text'],['text-bin','bin-text']])assert.equal(c.bytesConvert(c.bytesConvert('한😀',a),b),'한😀');assert.throws(()=>c.unhex('a'));});
test('JWT is explicitly not verified',()=>{const token=[c.base64('{"alg":"none"}',false,true),c.base64('{"sub":"test"}',false,true),''].join('.');assert.equal(c.jwt(token).verified,false);assert.equal(c.jwt(token).payload.sub,'test');assert.throws(()=>c.jwt('one.two'));});
test('secure random UUID and password',()=>{const ids=new Set(Array.from({length:100},c.uuid));assert.equal(ids.size,100);for(const s of ids)assert.match(s,/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/);for(let i=0;i<20;i++){const p=c.password(20,['ABC','abc','012','!?']);assert.equal(p.length,20);for(const g of ['ABC','abc','012','!?'])assert.ok([...p].some(x=>g.includes(x)));}assert.throws(()=>c.password(1,['abc']));});
test('SHA and HMAC match Node reference for all algorithms',async()=>{for(const n of [256,384,512]){assert.equal(await c.digest('abc','SHA-'+n),createHash('sha'+n).update('abc').digest('hex'));assert.equal(await c.hmac('abc','secret','SHA-'+n),createHmac('sha'+n,'secret').update('abc').digest('hex'));}await assert.rejects(c.hmac('abc',''));});
test('QR byte capacities and finder pattern are valid',()=>{
 for(const [len,size] of [[1,21],[17,21],[18,25],[33,29],[54,33],[79,37],[106,37]]){
  const matrix=qrMatrix('A'.repeat(len));
  assert.equal(matrix.length,size);
  assert.ok(matrix.every(row=>row.length===size&&row.every(bit=>bit===0||bit===1)));
  // All three position markers must let a scanner locate and orient the symbol.
  const finder=['1111111','1000001','1011101','1011101','1011101','1000001','1111111'];
  for(const [x,y] of [[0,0],[size-7,0],[0,size-7]])assert.deepEqual(matrix.slice(y,y+7).map(row=>row.slice(x,x+7).join('')),finder);
  assert.ok(qrSvg(matrix).includes(`viewBox="0 0 ${size+8} ${size+8}"`));
 }
 assert.throws(()=>qrMatrix('A'.repeat(107)));
 assert.throws(()=>qrMatrix(''));
 assert.equal(qrMatrix('한'.repeat(35)).length,37);
 assert.throws(()=>qrMatrix('한'.repeat(36)));
});
test('QR byte mode encodes the known payload, independently of the chosen mask',()=>{
 // Version 1, ECC L: read the format information and the first three codewords.
 const matrix=qrMatrix('A');
 const positions=[[8,0],[8,1],[8,2],[8,3],[8,4],[8,5],[8,7],[8,8],[7,8],[5,8],[4,8],[3,8],[2,8],[1,8],[0,8]];
 const format=positions.reduce((bits,[x,y],i)=>bits|(matrix[y][x]<<i),0);
 const formats=[0x77c4,0x72f3,0x7daa,0x789d,0x662f,0x6318,0x6c41,0x6976];
 const mask=formats.indexOf(format);assert.ok(mask>=0,'invalid ECC L format word');
 let bits='';
 for(let y=20;y>=9;y--)for(const x of [20,19]){
  const unmask=[(x+y)%2,y%2,x%3,(x+y)%3,(Math.floor(y/2)+Math.floor(x/3))%2,(x*y%2)+(x*y%3),((x*y%2)+(x*y%3))%2,((x+y)%2+(x*y)%3)%2][mask]===0;
  bits+=String(matrix[y][x]^Number(unmask));
 }
 // Mode 0100, byte count 00000001, ASCII A 01000001, terminator 0000.
 assert.equal(bits,'010000000001010000010000');
});
test('timestamp and time zones',()=>{assert.equal(c.timestamp('0','seconds'),'1970-01-01T00:00:00.000Z');assert.equal(c.timestamp('1970-01-01T09:00:00+09:00','to-seconds'),'0');assert.match(c.timezone('2026-12-17T12:00:00Z','Asia/Seoul'),/December 17, 2026.*9:00:00.*GMT\+9/);assert.throws(()=>c.parseInstant('2026-02-30T00:00:00Z'));assert.throws(()=>c.parseInstant('2026-12-17T12:00:00'));});
test('calendar math',()=>{assert.equal(c.dateCalc('2024-02-28','2','add'),'2024-03-01');assert.equal(c.dateCalc('2026-12-17','2027-01-01','diff'),'15');assert.throws(()=>c.dateCalc('2026-02-29','1','add'));});
test('BigInt radix',()=>{assert.equal(c.numberBase('9007199254740993',10,16),'20000000000001');assert.equal(c.numberBase('-ff',16,10),'-255');assert.throws(()=>c.numberBase('2',2,10));});
test('colors and byte sizes',()=>{assert.deepEqual(c.color('#f00'),{hex:'#ff0000',rgb:'rgb(255, 0, 0)',hsl:'hsl(0.0, 100.0%, 50.0%)'});assert.throws(()=>c.color('256,0,0'));assert.equal(c.dataSize('1024','MiB','GiB'),'1 GiB');assert.throws(()=>c.dataSize('-1','B','GB'));});
test('CIDR IPv4/IPv6 and special prefixes',()=>{assert.equal(c.cidr('192.168.1.10/24').usableHosts,'254');assert.equal(c.cidr('192.168.1.10/31').usableHosts,'2');assert.equal(c.cidr('0.0.0.0/0').last,'255.255.255.255');assert.equal(c.cidr('2001:db8::1/64').addresses,'18446744073709551616');assert.equal(c.cidr('::ffff:192.0.2.1/128').first,'0:0:0:0:0:ffff:c000:201');for(const x of ['1.2.3.256/24',':::/64','::/129','1.2.3.4/33','::/a'])assert.throws(()=>c.cidr(x));});
test('CSV quoted fields, BOM, multiline and prototype-safe headers',()=>{assert.deepEqual(c.parseCSV('\ufeffa,b\r\n"a,b","x\n""y"""\r\n'),[['a','b'],['a,b','x\n"y"']]);assert.deepEqual(JSON.parse(c.csvJson('__proto__,x\ny,z','csv-json')),[JSON.parse('{"__proto__":"y","x":"z"}')]);assert.throws(()=>c.csvJson('x,x\n1,2','csv-json'));assert.throws(()=>c.parseCSV('"x"oops'));assert.throws(()=>c.parseCSV('"x'));assert.equal(c.csvJson('[{"a":"x,y"}]','json-csv'),'"a"\r\n"x,y"');});
test('case, text statistics, duplicates, line sort, filler',()=>{assert.equal(c.caseConvert('helloWorld','snake'),'hello_world');assert.deepEqual(c.stats('😀'),{codePoints:1,utf16Units:2,utf8Bytes:4,words:1,lines:1});assert.equal(c.uniqueLines('a\nb\na'),'a\nb');assert.equal(c.sortLines('b\na','asc'),'a\nb');assert.equal(c.lorem(3).split('\n\n').length,3);});
test('bounded JSON nesting and invalid Unicode syntax',()=>{assert.throws(()=>c.jsonLexFormat('['.repeat(257)+'0'+']'.repeat(257)));assert.throws(()=>c.unicode('U+0041}',true));assert.throws(()=>c.unicode('\\u{0041',true));assert.equal(c.unicode('\\u{1F600}',true),'😀');assert.throws(()=>c.dateCalc('9999-12-31','1','add'));});
test('current timestamp uses one instant for seconds, milliseconds and UTC',()=>{
 const now=Date.parse('2026-12-18T02:00:00.123Z');
 assert.deepEqual(c.currentTimestamp(now),{seconds:String(Math.floor(now/1000)),milliseconds:String(now),iso:'2026-12-18T02:00:00.123Z'});
 for(const mode of ['seconds','milliseconds','to-seconds','to-milliseconds']){
  const input=c.timestampInputForMode(mode,now);
  assert.equal(input,mode==='seconds'?String(Math.floor(now/1000)):mode==='milliseconds'?String(now):'2026-12-18T02:00:00.123Z');
 }
 assert.equal(c.currentTimestamp(-1).seconds,'-1');
});
test('datetime picker conversion keeps explicit offsets and target daylight saving rules',()=>{
 assert.match(c.timezoneFromLocal('2026-12-18T12:34:56.789','+09:00','America/New_York'),/December 17, 2026.*10:34:56.*EST/);
 assert.match(c.timezoneFromLocal('2026-01-15T09:00','+09:00','America/New_York'),/January 14, 2026.*7:00:00.*EST/);
 assert.match(c.timezoneFromLocal('2026-07-15T09:00','+09:00','America/New_York'),/July 14, 2026.*8:00:00.*EDT/);
 assert.match(c.timezoneFromLocal('2024-02-29T12:00','Z','Asia/Seoul'),/February 29, 2024.*9:00:00.*GMT\+9/);
 for(const [date,offset] of [['2026-02-30T12:00','Z'],['2026-01-01T12:00',''],['2026-01-01T12:00','+24:00'],['2026-01-01T12:00','Asia/Seoul']])assert.throws(()=>c.timezoneFromLocal(date,offset,'UTC'));
});
test('date picker tool uses separate stored date and integer day count',()=>{
 const t=tools.find(t=>t.id==='date');
 const input={input:'2024-02-28',second:'2024-03-01',days:'-1'};
 assert.equal(t.run({...input,mode:'diff'}),'2');
 assert.equal(t.run({...input,mode:'add'}),'2024-02-27');
 assert.equal(t.run({...input,mode:'add',days:'2'}),'2024-03-01');
 assert.throws(()=>t.run({...input,mode:'add',days:'1.5'}));
 assert.throws(()=>t.run({...input,mode:'diff',second:''}));
});
test('CIDR tool accepts a single IPv4 or IPv6 address/prefix input',()=>{
 const t=tools.find(t=>t.id==='cidr');
 for(const [input,first,last,addresses] of [
  ['192.168.1.10/24','192.168.1.0','192.168.1.255','256'],
  ['192.168.1.10/31','192.168.1.10','192.168.1.11','2'],
  ['192.168.1.10/32','192.168.1.10','192.168.1.10','1'],
  ['0.0.0.0/0','0.0.0.0','255.255.255.255','4294967296'],
  ['::/0','0:0:0:0:0:0:0:0','ffff:ffff:ffff:ffff:ffff:ffff:ffff:ffff','340282366920938463463374607431768211456'],
  ['2001:db8::1/128','2001:db8:0:0:0:0:0:1','2001:db8:0:0:0:0:0:1','1']
 ]){
  const result=t.run({input});assert.deepEqual([result.first,result.last,result.addresses],[first,last,addresses]);
 }
 for(const input of ['192.168.1.10/33','2001:db8::1/129',':::/16','garbage/24','1.2.3.4/','1.2.3.4','1.2.3.4/24/32'])assert.throws(()=>t.run({input}));
});
test('color palette includes ordered tints, exact base and ordered shades',()=>{
 const palette=c.colorPalette('rgb(79, 70, 229)');
 assert.equal(palette.length,11);
 assert.deepEqual(palette[5],{hex:'#4f46e5',kind:'baseColor'});
 assert.deepEqual(palette,c.colorPalette('#4F46E5'));
 assert.ok(palette.slice(0,5).every(x=>x.kind==='lighterColor'));
 assert.ok(palette.slice(6).every(x=>x.kind==='darkerColor'));
 assert.ok(palette.every(x=>/^#[0-9a-f]{6}$/.test(x.hex)));
 const rgb=x=>x.hex.slice(1).match(/../g).map(v=>parseInt(v,16));
 for(let i=1;i<palette.length;i++)assert.ok(rgb(palette[i]).every((value,j)=>value<=rgb(palette[i-1])[j]));
 for(const value of ['#000','#fff','#888'])assert.ok(c.colorPalette(value).every(x=>new Set(rgb(x)).size===1));
 assert.throws(()=>c.colorPalette('not a color'));
});
