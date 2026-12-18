import {qrMatrix} from './qr.js';
import {currentTimestamp,timestampInputForMode,color,colorPalette,MAX_HASH_FILE_BYTES} from './core.js';
import {tools} from './tools.js';
import {canReverse,reverseValues,readTextFile,resultRows,structuredTools,matchSegments,contrastGrades,colorHarmonies,syntaxTokens,editorLanguage,lineNumbers} from './ux.js';
import {runTool,mainThreadTool,executionTimeout} from './execute.js';
import {checkInputs} from './limits.js';
import {tr,cat,localeIds} from './i18n.js';
import {categories,filters,visibleTools,filterCounts,outputFile,glyphs,createLiveRun} from './ui.js';
const $=id=>document.getElementById(id);
const get=(k,f)=>{try{return JSON.parse(localStorage.getItem('dt.'+k))??f;}catch{return f;}};
const save=(k,v)=>{try{localStorage.setItem('dt.'+k,JSON.stringify(v));}catch{}};
const ids=new Set(tools.map(t=>t.id));
const list=k=>{const a=get(k,[]);return Array.isArray(a)?[...new Set(a.filter(x=>ids.has(x)))]:[];};
let lang=get('language',null);if(![0,1,2].includes(lang))lang=navigator.language.startsWith('ko')?1:navigator.language.startsWith('ja')?2:0;
let favorites=list('favorites'),recent=list('recent'),filter='all',search='',active=null,values={},result='',resultData=undefined,worker=null,timer=null,workerReject=null,runToken=0,toastTimer;
let clockTimer=null,clockRefresh=null;
let hashFile=null,contrastColor='#ffffff',resultInput='',errorLocation=null;
let focusSearchOnHome=false,running=false,statusState={key:'ready',kind:'',detail:''};
const live=createLiveRun({run:execute,invalidate:()=>{cancel();running=false;setStatus('updating');}});
const filterLabel=k=>categories.includes(k)?label(k):t(k);
const t=k=>tr(k,lang),label=k=>cat(k,lang);
function node(tag,cls='',txt){const e=document.createElement(tag);if(cls)e.className=cls;if(txt!==undefined)e.textContent=txt;return e;}
function button(txt,cls,fn,aria){const b=node('button',cls,txt);b.type='button';b.addEventListener('click',fn);if(aria)b.setAttribute('aria-label',aria);return b;}
function svgIcon(type){
 const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');
 for(const [k,v] of Object.entries({viewBox:'0 0 24 24',width:'22',height:'22',fill:'none',stroke:'currentColor','stroke-width':'1.65','stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true'}))svg.setAttribute(k,v);
 const path=document.createElementNS(ns,'path');path.setAttribute('d',glyphs[type]||glyphs.format);svg.append(path);return svg;
}
function action(text,cls,icon,fn){const b=button('',cls,fn);b.append(svgIcon(icon),node('span','',text));return b;}
function notify(s){$('toast').textContent=s;$('toast').classList.add('visible');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').classList.remove('visible'),2400);}
// Draw the three flag designs locally rather than relying on platform emoji fonts.
function flagIcon(index){
 const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');
 function shape(tag,attrs,parent=svg){const e=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(attrs))e.setAttribute(k,v);parent.append(e);return e;}
 for(const [k,v] of Object.entries({viewBox:'0 0 60 40','aria-hidden':'true',focusable:'false',class:'language-flag-svg'}))svg.setAttribute(k,v);
 shape('rect',{width:60,height:40,fill:'#fff'});
 if(index===0){
  for(let i=0;i<13;i+=2)shape('rect',{y:i*40/13,width:60,height:40/13,fill:'#b31942'});
  shape('rect',{width:24,height:40*7/13,fill:'#0a3161'});
  for(let row=0;row<9;row++)for(let col=0;col<(row%2?5:6);col++){
   const x=2+(row%2?2:0)+col*4,y=1.2+row*2.35;
   const points=Array.from({length:10},(_,i)=>{const a=(i*36-90)*Math.PI/180,r=i%2?.43:1.05;return `${x+r*Math.cos(a)},${y+r*Math.sin(a)}`;}).join(' ');
   shape('polygon',{points,fill:'#fff'});
  }
 }else if(index===1){
  const taegeuk=shape('g',{transform:'translate(30 20) rotate(33.69)'});
  shape('circle',{r:10,fill:'#cd2e3a'},taegeuk);
  shape('path',{d:'M-10 0 A10 10 0 0 0 10 0 A5 5 0 0 0 0 0 A5 5 0 0 1 -10 0Z',fill:'#0047a0'},taegeuk);
  for(const [x,y,angle,broken] of [[12,8,-56.31,[]],[48,8,56.31,[1]],[12,32,56.31,[0,2]],[48,32,-56.31,[0,1,2]]]){
   const g=shape('g',{transform:`translate(${x} ${y}) rotate(${angle})`,fill:'#111'},svg);
   for(let i=0;i<3;i++)if(broken.includes(i)){
    shape('rect',{x:-6,y:-4+i*3,width:5.3,height:2},g);
    shape('rect',{x:.7,y:-4+i*3,width:5.3,height:2},g);
   }else shape('rect',{x:-6,y:-4+i*3,width:12,height:2},g);
  }
 }else shape('circle',{cx:30,cy:20,r:12,fill:'#bc002d'});
 return svg;
}
function header(){
 document.documentElement.lang=localeIds[lang];$('skip-link').textContent=t('skip');
 const h=$('header');h.replaceChildren();const wrap=node('div','header-inner');
 const brand=button('','brand',()=>{if(active)location.hash='';else{$('main').focus({preventScroll:true});window.scrollTo(0,0);}},'Developer Toolbox');
 const im=node('img');im.src='./src/icon.svg';im.alt='';const title=node('span','brand-text','Developer Toolbox');title.append(node('small','brand-sub',t('official')));brand.append(im,title);
 const right=node('div','header-actions'),flag=node('div','language-flag icon-btn'),sel=node('select','language');sel.setAttribute('aria-label',t('language'));
 ['English','한국어','日本語'].forEach((v,i)=>{const o=node('option','',v);o.value=i;o.lang=localeIds[i];sel.append(o);});sel.value=lang;
 flag.append(flagIcon(lang),sel);
 sel.addEventListener('change',()=>{lang=+sel.value;save('language',lang);header();footer();active?renderTool(false):renderHome();document.querySelector('.language').focus();});
 const theme=button('','icon-btn theme-control',()=>document.dispatchEvent(new Event('dt-theme')));
 right.append(flag,theme);wrap.append(brand,right);h.append(wrap);updateThemeControl();
}
function updateThemeControl(){
 const theme=document.querySelector('.theme-control');if(!theme)return;
 const dark=document.documentElement.dataset.theme==='dark',name=t(dark?'lightTheme':'darkTheme');
 theme.replaceChildren(svgIcon(dark?'moon':'sun'));
 theme.title=name;theme.setAttribute('aria-label',t('theme'));theme.setAttribute('aria-pressed',String(dark));
}
const version='1.1.0';
function updateCopyright(){const copy=$('copyright');if(copy)copy.textContent=`© ${new Date().getFullYear()} SmartSafeHub`;}
function footer(){
 const f=$('footer');f.replaceChildren();const wrap=node('div','footer-inner'),copy=node('span','footer-copyright');copy.id='copyright';
 const dialog=node('dialog','license-dialog');dialog.id='license-dialog';dialog.setAttribute('aria-labelledby','license-title');
 const open=button(t('license'),'footer-license',()=>dialog.showModal());open.setAttribute('aria-haspopup','dialog');
 wrap.append(copy,open,node('span','footer-version',`v${version}`));f.append(wrap);updateCopyright();
 const panel=node('div','license-panel'),head=node('div','license-header'),title=node('h2','',t('license'));title.id='license-title';
 const close=button('','icon-btn license-close',()=>dialog.close(),t('close'));close.title=t('close');close.autofocus=true;close.append(svgIcon('close'));head.append(title,close);
 const body=node('div','license-body');
 function link(text,path){const a=node('a','',text);a.href=path;a.target='_blank';a.rel='noopener noreferrer';if(path==='./source.tar.gz')a.download='source.tar.gz';return a;}
 body.append(node('p','muted',`Developer Toolbox · v${version} · SmartSafeHub`),node('h3','','GNU General Public License'),node('p','',t('gplNotice')),link(t('gplFull'),'./LICENSES/GPL-3.0-or-later.txt'),node('h3','',t('thirdParty')),node('p','',t('thirdPartyNotice')),link(t('dependencyNotes'),'./LICENSES/THIRD_PARTY_NOTICES.md'),link(t('sourceArchive'),'./source.tar.gz'));
 panel.append(head,body);dialog.append(panel);f.append(dialog);
 let backdropDown=false;
 dialog.addEventListener('pointerdown',e=>{backdropDown=e.target===dialog;});
 dialog.addEventListener('click',e=>{if(backdropDown&&e.target===dialog)dialog.close();backdropDown=false;});
 dialog.addEventListener('close',()=>{if(open.isConnected)open.focus({preventScroll:true});});
}
function toggleFavorite(id){favorites=favorites.includes(id)?favorites.filter(x=>x!==id):[...favorites,id];save('favorites',favorites);}
function star(id,onChange=()=>{}){
 const b=button('','star',()=>{toggleFavorite(id);update();onChange();});b.dataset.toolStar=id;b.append(svgIcon('star'));
 function update(){const selected=favorites.includes(id),name=t(selected?'removeFavorite':'addFavorite');b.classList.toggle('selected',selected);b.setAttribute('aria-pressed',String(selected));b.setAttribute('aria-label',name);b.title=name;}
 update();return b;
}
function privacyNote(){const p=node('div','privacy-note');p.append(svgIcon('shield'),node('span','',t('local')));return p;}
function renderHome(){
 active=null;const m=$('main');m.replaceChildren();m.className='home-page';
 const hero=node('section','hero');
 const heading=node('h1','',t('headline'));
 const local=node('div','local-tag');local.append(svgIcon('shield'),node('span','',t('localShort')));hero.append(heading,local);m.append(hero);
 const searchWrap=node('div','search-wrap');searchWrap.append(svgIcon('search'));const input=node('input','search');input.type='search';input.placeholder=t('search');input.setAttribute('aria-label',t('search'));input.value=search;input.autocomplete='off';input.spellcheck=false;
 const clear=button('','search-clear',()=>{search='';input.value='';draw();input.focus();},t('clearSearch'));clear.append(svgIcon('close'));clear.title=t('clearSearch');searchWrap.append(input,clear,node('kbd','','⌘ / Ctrl K'));m.append(searchWrap);
 const layout=node('div','browse-layout'),nav=node('nav','sidebar'),mobile=node('div','mobile-filters'),grid=node('div','tool-list');nav.setAttribute('aria-label',t('categories'));
 const navButtons=new Map();
 function choose(k){filter=k;draw();}
 for(const [name,keys] of [['quick',filters.slice(0,3)],['categories',categories]]){
  nav.append(node('p','nav-label',t(name)));
  for(const k of keys){const b=button('','filter',()=>choose(k));b.dataset.filter=k;b.append(svgIcon(k==='favorites'?'star':k),node('span','filter-label',filterLabel(k)),node('span','filter-count'));navButtons.set(k,b);nav.append(b);}
 }
 const select=node('select','mobile-category');select.setAttribute('aria-label',t('categories'));for(const k of filters){const option=node('option','',filterLabel(k));option.value=k;select.append(option);}select.addEventListener('change',()=>choose(select.value));
 mobile.append(node('span','mobile-filter-label',t('categories')),select);layout.append(nav,mobile,grid);m.append(layout,privacyNote());
 function updateNav(){const counts=filterCounts(tools,favorites,recent);for(const [k,b] of navButtons){b.classList.toggle('current',filter===k);b.setAttribute('aria-pressed',String(filter===k));b.lastElementChild.textContent=counts[k];}select.value=filter;clear.hidden=!search;}
 function draw(){
  updateNav();grid.replaceChildren();const visible=visibleTools(tools,filter,search,favorites,recent);
  const top=node('div','list-head');top.append(node('h2','',filterLabel(filter)));const count=node('span','count',`${visible.length} ${t('toolCount')}`);count.setAttribute('role','status');top.append(count);grid.append(top);
  if(!visible.length){const empty=node('div','empty-list');empty.append(svgIcon(filter==='favorites'?'star':filter==='recent'?'recent':'search'),node('h3','',t('noTools')),node('p','',search?'':t(filter==='favorites'?'noFavorites':filter==='recent'?'noRecent':'resetFilters')),button(t('resetFilters'),'secondary',()=>{search='';input.value='';choose('all');input.focus();}));grid.append(empty);return;}
  const grouped=filter==='all',groups=grouped?categories.map(c=>[c,visible.filter(x=>x.category===c)]):[[null,visible]];
  for(const [category,items] of groups){if(!items.length)continue;const sec=node('section','tool-group');if(category){const heading=node('div','group-head');heading.append(node('h3','',label(category)),node('span','',String(items.length)));sec.append(heading);}const cards=node('div','tool-grid');
   for(const item of items){const card=node('article','tool-card');const a=node('a','tool-link');a.href='#'+item.id;a.dataset.tool=item.id;const icon=node('span','tool-icon '+item.category);icon.append(svgIcon(item.id));const body=node('div','tool-info');body.append(node(category?'h4':'h3','',item.names[lang]),node('p','',item.description[lang]));a.append(icon,body);card.append(a,star(item.id,()=>{if(filter==='favorites'){draw();(grid.querySelector('.star')||(matchMedia('(max-width: 760px)').matches?select:document.querySelector('.filter.current'))||select).focus();}else updateNav();}));cards.append(card);}
   sec.append(cards);grid.append(sec);
  }
 }
 input.addEventListener('input',()=>{search=input.value;draw();});input.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();search='';input.value='';draw();}});draw();
}
function cancel(){runToken++;if(worker){worker.terminate();worker=null;}if(workerReject){const reject=workerReject;workerReject=null;reject(Error("Cancelled"));}clearTimeout(timer);timer=null;}
function resetExecution(){resultInput='';errorLocation=null;live.reset();cancel();running=false;result='';resultData=undefined;statusState={key:'ready',kind:'',detail:''};}
function route({initial=false}={}){
 stopTimestampClock();hashFile=null;contrastColor='#ffffff';resetExecution();const previous=active?.id,id=location.hash.slice(1);active=tools.find(x=>x.id===id)||null;
 if(active){values=Object.fromEntries(active.fields.map(f=>[f.id,f.value]));recent=[active.id,...recent.filter(x=>x!==active.id)].slice(0,12);save('recent',recent);renderTool(false);}
 else{values={};renderHome();}
 const target=!active&&focusSearchOnHome?document.querySelector('.search'):!active&&previous?document.querySelector(`[data-tool="${previous}"]`):null;
 focusSearchOnHome=false;if(!initial)(target||$('main')).focus({preventScroll:true});if(target?.dataset.tool)target.scrollIntoView({block:'nearest'});else window.scrollTo(0,0);
}
// The live clock is scoped to the timestamp tool; it never overwrites inputs.
function stopTimestampClock(){if(clockTimer!==null)clearInterval(clockTimer);clockTimer=null;clockRefresh=null;}
function timestampClock(){
 const clock=node('section','timestamp-clock'),head=node('div','clock-head');
 const useNow=button(t('useNow'),'quiet',()=>{
  const next=timestampInputForMode(values.mode);
  if(next===values.input)return;
  values.input=next;$('field-input').value=next;live.change('immediate');
 });useNow.id='clock-use-now';head.append(node('h3','',t('currentTimestamp')),useNow);
 clock.append(head,node('p','clock-note',t('browserClock')));
 const displays={};
 for(const [key,title] of [['seconds','epochSeconds'],['milliseconds','epochMilliseconds'],['iso','utcDateTime']]){
  const row=node('div','clock-row'),label=node('span','clock-label',t(title)),value=node('code','clock-value');
  value.id='clock-'+key;displays[key]=value;
  const copy=action(t('copy'),'quiet clock-copy','copy',()=>copyText(value.textContent));
  copy.id='clock-copy-'+key;copy.setAttribute('aria-label',t('copy')+' · '+t(title));row.append(label,value,copy);clock.append(row);
 }
 clockRefresh=()=>{const now=currentTimestamp();for(const [key,value] of Object.entries(displays))value.textContent=now[key];};
 clockRefresh();clockTimer=setInterval(clockRefresh,1000);return clock;
}
function populateSelect(e,f){
 for(const opt of f.options){const o=node('option','',t(opt));o.value=opt;e.append(o);}
}
// Keep the native picker at the last valid color while a text value is incomplete.
function syncColorPicker(picker,value){
 try{picker.value=color(value).hex;}catch{/* Preserve the last valid color. */}
}
function attachColorPicker(e){
 const wrap=node('div','color-input-wrap'),picker=node('input');
 picker.id='color-picker';picker.type='color';picker.title=t('colorPicker');picker.setAttribute('aria-label',t('colorPicker'));
 picker.value='#000000';syncColorPicker(picker,e.value);
 e.replaceWith(wrap);wrap.append(e,picker);
 function choose(event){
  if(values.input!==picker.value){
   values.input=picker.value;e.value=picker.value;
   if(!live.enabled||event.type==='change')live.start();else live.change('typed');
  }else if(event.type==='change'&&pendingResult()&&!running)live.start();
 }
 picker.addEventListener('input',choose);picker.addEventListener('change',choose);
 return picker;
}
function colorSwatch(entry,className='',palette=true){
 const title=t(entry.kind||'selectColor'),b=button('',(palette?'palette-swatch':'harmony-swatch')+' result-action'+(className?' '+className:''),()=>{
  if(!hasCurrentResult())return;
  applyFieldText($('field-input'),entry.hex);$('field-input').focus({preventScroll:true});live.start();
 },title+' '+entry.hex);
 b.title=title+' · '+entry.hex;b.dataset.color=entry.hex;
 if(entry.kind==='baseColor')b.setAttribute('aria-current','true');
 const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg'),rect=document.createElementNS(ns,'rect');
 svg.setAttribute('viewBox','0 0 100 46');svg.setAttribute('preserveAspectRatio','none');svg.setAttribute('aria-hidden','true');
 rect.setAttribute('width','100');rect.setAttribute('height','46');rect.setAttribute('fill',entry.hex);svg.append(rect);
 b.append(svg,node('code','',entry.hex));return b;
}
function resultCopy(value,label=t('copy')){
 const b=action(t('copy'),'quiet result-action value-copy','copy',()=>{if(hasCurrentResult())copyText(value);});b.setAttribute('aria-label',t('copy')+' · '+label);return b;
}
function copyGroup(value,label){
 const b=button(t('copyPalette'),'quiet result-action',()=>{if(hasCurrentResult())copyText(value);},t('copyPalette')+' · '+label);return b;
}
function renderColorPalette(value){
 const section=node('section','color-palette'),grid=node('div','palette-grid'),head=node('div','mini-head'),palette=colorPalette(value);
 head.append(node('h3','',t('colorPalette')),copyGroup(palette.map(entry=>entry.hex).join('\n'),t('colorPalette')));
 section.append(head,node('p','palette-hint',t('paletteHint')));
 for(const [index,entry] of palette.entries()){
  const b=colorSwatch(entry,entry.kind==='baseColor'?'base-color':'');b.dataset.shade=String(index);grid.append(b);
 }
 section.append(grid);return section;
}
function renderHarmonies(value){
 const section=node('section','color-palette');section.append(node('h3','',t('colorHarmony')));
 for(const group of colorHarmonies(value)){
  const head=node('div','mini-head'),grid=node('div','harmony-grid');
  head.append(node('h4','',t(group.label)),copyGroup(group.colors.join('\n'),t(group.label)));section.append(head);
  for(const hex of group.colors)grid.append(colorSwatch({hex,kind:hex===value?'baseColor':'selectColor'},hex===value?'base-color':'',false));
  section.append(grid);
 }return section;
}
function renderContrast(background){
 const section=node('section','color-palette contrast-section'),head=node('div','mini-head');
 const custom=node('input','contrast-picker result-action');custom.type='color';custom.id='contrast-picker';custom.value=contrastColor;custom.setAttribute('aria-label',t('foreground'));
 head.append(node('h3','',t('contrast')),node('label','muted',t('foreground')),custom);section.append(head);
 const content=node('div','contrast-rows');
 function draw(){
  content.replaceChildren();
  for(const [title,foreground] of [['blackText','#000000'],['whiteText','#ffffff'],['customText',contrastColor]]){
   const row=node('div','contrast-row'),bar=node('div','mini-head'),grades=contrastGrades(background,foreground);
   const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg'),rect=document.createElementNS(ns,'rect'),sample=document.createElementNS(ns,'text');
   for(const [k,v] of Object.entries({viewBox:'0 0 200 42',role:'img','aria-label':title+' '+foreground+' / '+background}))svg.setAttribute(k,v);
   for(const [k,v] of Object.entries({width:'200',height:'42',rx:'5',fill:background}))rect.setAttribute(k,v);
   for(const [k,v] of Object.entries({x:'100',y:'27','text-anchor':'middle','font-size':'17',fill:foreground}))sample.setAttribute(k,v);
   sample.textContent='Aa 123 가나다';svg.append(rect,sample);
   bar.append(node('span','',t(title)),node('strong','',grades.ratio.toFixed(2)+':1'));
   row.append(bar,svg);
   const badges=node('div','contrast-grades');
   for(const [key,label] of [['aa','normalAA'],['aaa','normalAAA'],['largeAA','largeAA'],['largeAAA','largeAAA']])badges.append(node('span',grades[key]?'grade-pass':'grade-fail',t(label)+' · '+t(grades[key]?'pass':'fail')));
   row.append(badges);content.append(row);
  }
 }
 const update=()=>{if(!hasCurrentResult())return;contrastColor=custom.value;draw();};
 custom.addEventListener('input',update);custom.addEventListener('change',update);draw();section.append(content);return section;
}
function quickSwitch(){
 const nav=node('div','tool-nav'),back=action(t('back'),'back','back',()=>location.hash='');nav.append(back);
 const select=node('select','quick-switch');select.setAttribute('aria-label',t('quickSwitch'));
 const placeholder=node('option','',t('quickSwitch'));placeholder.value='';select.append(placeholder);
 const seen=new Set([active.id]);
 for(const [key,items] of [['favorites',favorites],['recent',recent]]){
  const group=node('optgroup');group.label=t(key);
  for(const id of items){if(seen.has(id))continue;const tool=tools.find(x=>x.id===id);if(!tool)continue;
   seen.add(id);const opt=node('option','',tool.names[lang]);opt.value=id;group.append(opt);}
  if(group.children.length)select.append(group);
 }
 if(seen.size>1){select.value='';select.addEventListener('change',()=>{if(ids.has(select.value))location.hash='#'+select.value;});nav.append(select);}
 return nav;
}
function applyFieldText(e,value){
 checkInputs({input:value});e.value=value;e.dispatchEvent(new Event('input',{bubbles:true}));
}
function isCurrentField(e){return $(e.id)===e&&!e.disabled;}
function attachTextActions(group,e,f){
 const header=node('div','field-head'),label=group.querySelector('label'),actions=node('div','field-actions');
 label.replaceWith(header);header.append(label,actions);
 let revision=0;e.addEventListener('input',()=>revision++);
 async function load(read,failure){
  const token=++revision,previous=e.value;
  try{const text=await read();if(token!==revision||!isCurrentField(e)||e.value!==previous)return;applyFieldText(e,text);e.focus();}
  catch(error){if(token===revision&&isCurrentField(e)){notify(t(error.message?.includes('Input limit')?'limit':failure));e.focus();}}
 }
 const paste=button(t('paste'),'quiet field-paste',()=>load(async()=>{
  if(!globalThis.isSecureContext||!navigator.clipboard?.readText)throw Error('Clipboard unavailable');
  return await navigator.clipboard.readText();
 },'pasteFailed'),t('paste')+' · '+t(f.label||f.id));paste.id='paste-'+f.id;actions.append(paste);
 if(f.type==='area'){
  const file=node('input','file-input');file.type='file';file.accept='.txt,.json,.xml,.csv,text/*,application/json,application/xml';file.id='import-'+f.id;
  file.setAttribute('aria-label',t('openFile')+' · '+t(f.label||f.id));
  const trigger=button(t('openFile'),'quiet',()=>file.click());trigger.id='open-'+f.id;
  file.hidden=true;actions.append(trigger,file);
  function importFiles(files){if(!files?.length)return;if(files.length!==1){notify(t('oneFile'));return;}load(()=>readTextFile(files[0]),'textFileFailed');}
  file.addEventListener('change',()=>{const selected=Array.from(file.files||[]);file.value='';importFiles(selected);});
  group.addEventListener('dragover',event=>{if(Array.from(event.dataTransfer?.types||[]).includes('Files'))event.preventDefault();});
  group.addEventListener('drop',event=>{if(event.dataTransfer?.files?.length){event.preventDefault();event.stopPropagation();importFiles(event.dataTransfer.files);}});
 }
}
function appendSyntax(target,text,language,extra=''){
 const tokens=syntaxTokens(text,language);target.replaceChildren();
 if(!tokens){target.textContent=text+extra;return false;}
 for(const token of tokens)target.append(node('span',token.kind?'syntax-'+token.kind:'',token.text));
 if(extra)target.append(node('span','',extra));return true;
}
function attachEditor(e,language){
 const shell=node('div','editor-shell'),gutter=node('pre','editor-gutter'),area=node('div','editor-area'),mirror=node('pre','editor-mirror');
 gutter.setAttribute('aria-hidden','true');mirror.setAttribute('aria-hidden','true');e.wrap='off';e.replaceWith(shell);area.append(mirror,e);shell.append(gutter,area);
 function scroll(){gutter.scrollTop=e.scrollTop;mirror.scrollTop=e.scrollTop;mirror.scrollLeft=e.scrollLeft;}
 function refresh(){
  const numbers=lineNumbers(e.value);gutter.textContent=numbers;gutter.hidden=!numbers;shell.classList.toggle('numbered',!!numbers);
  const highlighted=appendSyntax(mirror,e.value,language,'\n');
  area.classList.toggle('highlighted',highlighted);scroll();
 }
 let composing=false;
 e.addEventListener('input',()=>{if(!composing)refresh();});
 e.addEventListener('compositionstart',()=>{composing=true;area.classList.toggle('highlighted',false);});
 e.addEventListener('compositionend',()=>{composing=false;refresh();});
 e.addEventListener('scroll',scroll);refresh();
}
function hashFileField(){
 const group=node('div','field full-field hash-file-field');group.id='group-hash-file';
 const name=node('label','field-label',t('hashFile'));name.htmlFor='hash-file';
 const input=node('input');input.type='file';input.id='hash-file';input.hidden=true;input.setAttribute('aria-label',t('hashFile'));
 const trigger=button(t('openFile'),'secondary hash-pick',()=>input.click());trigger.id='pick-hash-file';
 const chosen=node('p','muted',hashFile?hashFile.name+' · '+hashFile.size+' B':t('hashFileLimit'));chosen.id='hash-file-name';
 function pick(files){
  if(!files?.length)return;
  if(files.length!==1||files[0].size>MAX_HASH_FILE_BYTES){hashFile=null;chosen.textContent=t('hashFileLimit');live.change('immediate');syncStatus();notify(t(files.length!==1?'oneFile':'hashFileLimit'));return;}
  hashFile=files[0];chosen.textContent=hashFile.name+' · '+hashFile.size+' B';live.change('immediate');syncStatus();
 }
 input.addEventListener('change',()=>{const files=Array.from(input.files||[]);input.value='';pick(files);});
 group.addEventListener('dragover',e=>{if(Array.from(e.dataTransfer?.types||[]).includes('Files'))e.preventDefault();});
 group.addEventListener('drop',e=>{if(e.dataTransfer?.files?.length){e.preventDefault();e.stopPropagation();pick(e.dataTransfer.files);}});
 group.append(name,trigger,input,chosen);return group;
}
function syncModeFields(){
 if(active.id==='hash'&&$('group-hash-file')){$('group-hash-file').hidden=values.mode!=='fileMode';$('hash-file').disabled=values.mode!=='fileMode';}
 for(const f of active.fields)if(f.whenMode){
  const visible=values.mode===f.whenMode,group=$('group-'+f.id),e=$('field-'+f.id);
  group.hidden=!visible;e.disabled=!visible;
 }
}
function renderTool(reset=true){
 if(!active)return;stopTimestampClock();if(reset)resetExecution();const m=$('main');m.replaceChildren();m.className='tool-page';
 m.append(quickSwitch());
 const heading=node('div','tool-heading');const icon=node('span','tool-icon big '+active.category);icon.append(svgIcon(active.id));const title=node('div','heading-copy');title.append(node('p','eyebrow',label(active.category)),node('h1','',active.names[lang]),node('p','lead',active.description[lang]));heading.append(icon,title,star(active.id));m.append(heading);
 if(!globalThis.isSecureContext)m.append(node('p','warning',t('httpWarning')));if(active.warning)m.append(node('p','warning',t(active.warning)));if(active.secure&&!globalThis.crypto?.subtle)m.append(node('p','warning',t('secure')));
 const workspace=node('div','workspace'),left=node('section','panel input-panel'),right=node('section','panel output-panel');
 const toolbar=node('div','panel-head');toolbar.append(node('h2','',t('input')),button(t('example'),'quiet',()=>{hashFile=null;values=Object.fromEntries(active.fields.map(f=>[f.id,f.value]));if(live.enabled){live.start();renderTool(false);}else renderTool();document.querySelector('.fields input,.fields textarea,.fields select')?.focus();}),button(t('clear'),'quiet',()=>{hashFile=null;values=Object.fromEntries(active.fields.map(f=>[f.id,f.type==='checkbox'?false:f.type==='select'?f.value:'']));renderTool();document.querySelector('.fields input,.fields textarea,.fields select')?.focus();}));left.append(toolbar);if(active.id==='timestamp')left.append(timestampClock());
 const fields=node('div','fields');
 for(const f of active.fields){
  const group=node('div','field'+(f.type==='checkbox'?' check-field':f.type==='area'?' area-field':f.type==='select'||f.type==='number'?' compact-field':' full-field'));
  group.id='group-'+f.id;const name=node('label','field-label',t(f.label||f.id));name.htmlFor='field-'+f.id;let e;
  if(f.type==='area'){e=node('textarea');e.autocomplete='off';e.rows=active.id==='diff'?6:12;e.spellcheck=false;}
  else if(f.type==='select'){e=node('select');populateSelect(e,f);}
  else{e=node('input');e.type=f.type;e.autocomplete='off';e.spellcheck=false;if(f.type==='number'){e.step='1';e.inputMode='numeric';}if(f.type==='date'||f.type==='datetime-local'){
   e.min=f.type==='date'?'0001-01-01':'0001-01-01T00:00';e.max=f.type==='date'?'9999-12-31':'9999-12-31T23:59:59.999';
   if(f.type==='datetime-local')e.step='0.001';
  }}if(f.placeholder)e.placeholder=f.placeholder;
  if(f.type==='area'||f.type==='text'||f.type==='password'){e.maxLength=1048576;e.setAttribute('autocapitalize','off');e.setAttribute('autocorrect','off');}e.id='field-'+f.id;if(f.type==='checkbox'){e.checked=values[f.id];group.append(e,name);}else{e.value=values[f.id]??'';group.append(name,e);}
  if(['text','area','password','number'].includes(f.type))attachTextActions(group,e,f);
  if(f.type==='area'&&editorLanguage(active.id))attachEditor(e,editorLanguage(active.id));
  if(f.type==='password'){const wrap=node('div','secret-wrap');e.replaceWith(wrap);const reveal=button(t('showSecret'),'quiet secret-toggle',()=>{const shown=e.type==='password';e.type=shown?'text':'password';reveal.textContent=t(shown?'hideSecret':'showSecret');reveal.setAttribute('aria-pressed',String(shown));});reveal.setAttribute('aria-pressed','false');wrap.append(e,reveal);}
  const picker=active.id==='color'&&f.id==='input'?attachColorPicker(e):null;
  const discrete=['select','checkbox','date','datetime-local'].includes(f.type);let composing=false;
  function update(event,force=false){
   const next=f.type==='checkbox'?e.checked:e.value;
   if(!force&&values[f.id]===next)return;
   values[f.id]=next;
   if(picker)syncColorPicker(picker,next);
   if(f.id==='mode'){if(active.id==='hash'&&next==='textMode'){hashFile=null;$('hash-file-name').textContent=t('hashFileLimit');}syncModeFields();}
   live.change(composing||event.isComposing?'composition':discrete||event.type==='change'?'immediate':'typed');if(active.id==='hash')syncStatus();
  }
  e.addEventListener('input',update);
  if(discrete)e.addEventListener('change',update); // Fallback/commit; unchanged values do not run twice.
  if(!discrete){
   e.addEventListener('compositionstart',()=>{composing=true;live.change('composition');});
   e.addEventListener('compositionend',event=>{composing=false;update(event,true);});
  }
  fields.append(group);
 }
 if(active.id==='hash')fields.append(hashFileField());
 left.append(fields);const runBar=node('div','run-bar');const run=button(active.category==='generate'?t('generateButton'):t('run'),'primary',manualRun);run.id='run';run.disabled=!!(active.secure&&!globalThis.crypto?.subtle);runBar.append(run,node('kbd','run-shortcut',t('keyboardRun')));
 const jump=action(t('viewResult'),'quiet result-jump','down',()=>{const target=$('status').classList.contains('error')?$('status'):$('output');target.focus({preventScroll:true});$('output-panel').scrollIntoView({block:'start'});});jump.id='result-jump';jump.hidden=true;runBar.append(jump);left.append(runBar);
 const actions=node('div','panel-head');actions.append(node('h2','',t('output')));const copy=action(t('copy'),'quiet','copy',copyOutput);copy.id='copy';const dl=action(t('download'),'quiet','download',()=>{if(!hasCurrentResult())return;const f=outputFile(active,values);download(result,f.name,f.type);});dl.id='download';actions.append(copy,dl);
 if(canReverse(active.id)){const reverse=button(t('reverseResult'),'quiet',()=>{
  if(!hasCurrentResult())return;
  try{const next=reverseValues(active.id,values,result);if(next){values=next;live.start();renderTool(false);$('field-input').focus({preventScroll:true});}}catch{notify(t('limit'));}
 });reverse.id='reverse-result';actions.append(reverse);}
 if(active.kind==='qr'){const b=button('PNG','quiet',downloadPNG);b.id='png';actions.append(b);}right.id='output-panel';right.append(actions);
 const status=node('p','status');status.id='status';status.setAttribute('role','status');status.tabIndex=-1;right.append(status);const errorJump=button(t('goToError'),'quiet error-jump',()=>{
  if(!errorLocation)return;const input=$('field-input');input.focus();input.setSelectionRange(errorLocation.index,Math.min(input.value.length,errorLocation.index+1));if(typeof getComputedStyle==='function'){input.scrollTop=Math.max(0,(errorLocation.line-2)*parseFloat(getComputedStyle(input).lineHeight));input.dispatchEvent(new Event('scroll'));}
 });errorJump.id='error-jump';errorJump.hidden=true;right.append(errorJump);const output=node('div','output');output.id='output';output.tabIndex=0;output.setAttribute('aria-label',t('output'));right.append(output);
 workspace.append(left,right);m.append(workspace,privacyNote());syncModeFields();showResult();syncStatus();live.resume();
}
const pendingResult=()=>['working','updating'].includes(statusState.key);
const hasCurrentResult=()=>resultData!==undefined&&!pendingResult();
function syncStatus(){
 const s=$('status');if(!s)return;
 const {key,kind,detail}=statusState,pending=pendingResult(),available=hasCurrentResult();
 s.className='status'+(kind?' '+kind:'');s.textContent=t(key)+(detail?': '+detail:'')+(kind==='error'&&errorLocation?' · '+t('lineAt')+' '+errorLocation.line+' / '+t('columnAt')+' '+errorLocation.column:'');
 $('error-jump').hidden=!(kind==='error'&&errorLocation&&editorLanguage(active.id));
 $('result-jump').hidden=kind!=='error'&&!available;
 $('output').setAttribute('aria-busy',String(pending));
 $('copy').disabled=!available;$('download').disabled=!available;if($('png'))$('png').disabled=!available;
 for(const control of $('output').querySelectorAll('.result-action'))control.disabled=!available;
 if($('reverse-result'))$('reverse-result').disabled=!available;
 $('run').disabled=running||!!(active.secure&&!globalThis.crypto?.subtle)||(active.id==='hash'&&values.mode==='fileMode'&&!hashFile);
 const placeholder=$('output').querySelector('.placeholder');if(placeholder)placeholder.textContent=t(pending?'working':'empty');
}
function setStatus(key,kind='',detail=''){statusState={key,kind,detail};syncStatus();}
function manualRun(){
 if(!active||active.secure&&!globalThis.crypto?.subtle||active.id==='hash'&&values.mode==='fileMode'&&!hashFile)return;
 live.start();
}
function rawResult(out,language=null,collapsed=false){
 const pre=node('pre','result');pre.tabIndex=0;if(language)appendSyntax(pre,result,language);else pre.textContent=result;
 if(collapsed){const details=node('details','raw-result');details.append(node('summary','',t('rawResult')),pre);out.append(details);}
 else out.append(pre);
}
function showRows(out){
 const list=node('dl','result-rows');
 for(const row of resultRows(active.id,resultData)){
  const entry=node('div','result-row'),term=node('dt','',t(row.label)),definition=node('dd','');
  const value=node('code','result-value',row.value),copy=resultCopy(row.value,t(row.label));copy.setAttribute('aria-label',t('copy')+' · '+t(row.label));copy.dataset.resultKey=row.key;
  definition.append(value,copy);entry.append(term,definition);list.append(entry);
 }
 out.append(list);
}
function showRegex(out){
 const matches=resultData,heading=node('div','mini-head');heading.append(node('h3','',t('matchCount')+' '+matches.length),node('span','muted',t('matchLimit')));out.append(heading);
 const preview=node('pre','regex-preview');preview.setAttribute('aria-label',t('matchPreview'));
 for(const segment of matchSegments(resultInput,matches)){const part=node(segment.match?'mark':'span',segment.match?'regex-highlight':'',segment.text||'│');if(segment.match)part.title=t('matchIndex')+' '+segment.index;preview.append(part);}out.append(preview);
 const list=node('div','regex-matches');
 for(const [i,match] of matches.entries()){
  const details=node('details','regex-match'),head=node('summary','', '#'+(i+1)+' · '+t('matchIndex')+' '+match.index+' · '+(match.match.slice(0,100)||t('emptyMatch')));details.append(head);
  let populated=false;details.addEventListener('toggle',()=>{
   if(!details.open||populated)return;populated=true;
  const row=node('div','regex-group'),copy=resultCopy(match.match);copy.setAttribute('aria-label',t('copy')+' · #'+(i+1));row.append(node('code','',match.match||t('emptyMatch')),copy);details.append(row);
  const groups=[...match.groups.map((v,j)=>[String(j+1),v]),...Object.entries(match.namedGroups||{})];
  const visible=groups.slice(0,100);
  for(const [key,value] of visible){const line=node('div','regex-group');line.append(node('span','muted',t('captureGroup')+' '+key),node('code','',value===undefined?t('notMatched'):value));if(value!==undefined)line.append(resultCopy(value));details.append(line);}
  if(groups.length>visible.length)details.append(node('p','muted',t('groupLimit')));
   for(const control of details.querySelectorAll('.result-action'))control.disabled=!hasCurrentResult();
  });
  list.append(details);
 }
 out.append(list);rawResult(out,null,true);
}
function showResult(){const out=$('output');if(!out)return;out.replaceChildren();if(resultData===undefined){const empty=node('div','output-empty');empty.append(svgIcon(active.id),node('p','placeholder',t('empty')));out.append(empty);return;}if(active.kind==='qr'){const img=node('img','qr-image');img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(result);img.alt=active.names[lang];out.append(img);return;}if(active.kind==='tree'){let count=0;function branch(key,value,depth=0){if(++count>2000||depth>40)return node('span','muted','…');if(value&&typeof value==='object'){const d=node('details','tree-branch');d.open=depth<2;d.append(node('summary','',`${key} ${Array.isArray(value)?'['+value.length+']':'{'+Object.keys(value).length+'}'}`));for(const [k,v] of Object.entries(value)){if(count>=2000)break;d.append(branch(k,v,depth+1));}return d;}return node('div','tree-leaf',`${key}: ${JSON.stringify(value)}`);}out.append(branch('$',resultData));out.append(node('p','muted',t('treeLimit')));return;}if(active.kind==='diff'){const pre=node('pre','diff');for(const line of result.split('\n'))pre.append(node('span',line.startsWith('+ ')?'added':line.startsWith('- ')?'removed':'',line+'\n'));out.append(pre);return;}if(active.kind==='regex'){showRegex(out);return;}
 if(structuredTools.has(active.id)){
  if(active.kind==='color'){const sw=node('input','swatch');sw.type='color';sw.value=resultData.hex;sw.disabled=true;sw.setAttribute('aria-label',resultData.hex);out.append(sw);}
  showRows(out);rawResult(out,null,true);
  if(active.kind==='color')out.append(renderColorPalette(resultData.hex),renderHarmonies(resultData.hex),renderContrast(resultData.hex));
  return;
 }
 rawResult(out,editorLanguage(active.id));
}
async function execute(){
 if(!active||active.secure&&!globalThis.crypto?.subtle)return;
 cancel();errorLocation=null;
 if(active.id==='hash'&&values.mode==='fileMode'&&!hashFile){running=false;result='';resultData=undefined;resultInput='';showResult();setStatus('ready');return;}
 const token=runToken;running=true;setStatus(resultData===undefined?'working':'updating');
 try{
  const snapshot={...values},id=active.id;if(id==='hash'&&snapshot.mode==='fileMode'){snapshot.file=hashFile;delete snapshot.input;}checkInputs(snapshot);
  const value=mainThreadTool(id)?await runTool(id,snapshot):await new Promise((resolve,reject)=>{
   workerReject=reject;worker=new Worker(new URL('./tool-worker.js',import.meta.url),{type:'module'});
   worker.onmessage=({data})=>{if(data.ok)resolve(data.value);else{const error=Error(data.error);error.location=data.location;reject(error);}};
   worker.onerror=()=>reject(Error(t('workerError')));worker.onmessageerror=()=>reject(Error(t('workerError')));
   timer=setTimeout(()=>reject(Error(t(id==='regex'?'timeout':'toolTimeout'))),executionTimeout(id));
   worker.postMessage({id,values:snapshot});
  });
  if(token!==runToken)return;result=value.text;resultData=value.data;resultInput=id==='regex'?snapshot.input:'';showResult();setStatus('liveDone','success');
 }catch(e){if(token!==runToken)return;result='';resultData=undefined;resultInput='';errorLocation=e.location??null;showResult();setStatus('invalid','error',e.message);}
 finally{if(token===runToken){cancel();running=false;syncStatus();}}
}
async function copyOutput(){if(hasCurrentResult())await copyText(result);}
async function copyText(value){try{if(navigator.clipboard&&globalThis.isSecureContext)await navigator.clipboard.writeText(value);else{const a=node('textarea','copy-fallback');a.value=value;document.body.append(a);a.select();let ok;try{ok=document.execCommand('copy');}finally{a.remove();}if(!ok)throw Error();}notify(t('copied'));}catch{notify(t('copyFailed'));}}
function download(value,name,type){const url=URL.createObjectURL(new Blob([value],{type}));const a=node('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);}
function downloadPNG(){if(active?.kind!=='qr'||!hasCurrentResult())return;const token=runToken,matrix=qrMatrix(values.input),scale=12,size=(matrix.length+8)*scale,canvas=node('canvas');canvas.width=canvas.height=size;const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,size,size);ctx.fillStyle='#000';for(let y=0;y<matrix.length;y++)for(let x=0;x<matrix.length;x++)if(matrix[y][x])ctx.fillRect((x+4)*scale,(y+4)*scale,scale,scale);canvas.toBlob(b=>{if(b&&token===runToken)download(b,'qr.png','image/png');},'image/png');}
// Prevent the browser from navigating away when a file is dropped outside an input drop target.
for(const type of ['dragover','drop'])window.addEventListener(type,event=>{if(Array.from(event.dataTransfer?.types||[]).includes('Files'))event.preventDefault();});
window.addEventListener('hashchange',route);
window.addEventListener('pagehide',()=>{stopTimestampClock();if($('license-dialog')?.open)$('license-dialog').close();resetExecution();active=null;hashFile=null;contrastColor='#ffffff';values={};search='';$('main').replaceChildren();clearTimeout(toastTimer);$('toast').textContent='';$('toast').classList.remove('visible');});
window.addEventListener('pageshow',event=>{updateCopyright();if(event.persisted)route();});
document.addEventListener('visibilitychange',()=>{if(!document.hidden){updateCopyright();clockRefresh?.();}});
document.addEventListener('dt-theme-changed',updateThemeControl);
window.addEventListener('keydown',e=>{
 if($('license-dialog')?.open||!(e.metaKey||e.ctrlKey)||e.isComposing)return;
 if(e.key.toLowerCase()==='k'){e.preventDefault();if(active){focusSearchOnHome=true;location.hash='';}else document.querySelector('.search')?.focus();}
 if(e.key==='Enter'&&active&&$('run')&&!$('run').disabled){e.preventDefault();manualRun();}
});
$('skip-link').addEventListener('click',()=>$('main').focus());
header();footer();route({initial:true});
