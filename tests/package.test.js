import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {inflateSync} from 'node:zlib';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
const read=p=>readFile(new URL('../'+p,import.meta.url));
const hash=data=>createHash('sha256').update(data).digest('hex');
test('store icon is a 512×512 transparent PNG with minimal outer margins',async()=>{
  const png=await read('icon.png');
  assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
  assert.equal(png.toString('ascii',12,16),'IHDR');
  assert.equal(png.readUInt32BE(16),512);
  assert.equal(png.readUInt32BE(20),512);
  assert.deepEqual([...png.subarray(24,29)],[8,6,0,0,0]); // RGBA, no interlacing
  const chunks=[];
  for(let pos=8;pos+12<=png.length;){
    const size=png.readUInt32BE(pos),type=png.toString('ascii',pos+4,pos+8);
    assert.ok(pos+12+size<=png.length);
    if(type==='IDAT')chunks.push(png.subarray(pos+8,pos+8+size));
    pos+=12+size;
    if(type==='IEND')break;
  }
  const raw=inflateSync(Buffer.concat(chunks)),stride=512*4;
  assert.equal(raw.length,512*(stride+1));
  // Reconstruct PNG scanlines so the test checks visible content, not just IHDR.
  const paeth=(a,b,c)=>{const p=a+b-c,da=Math.abs(p-a),db=Math.abs(p-b),dc=Math.abs(p-c);return da<=db&&da<=dc?a:db<=dc?b:c;};
  let prev=Buffer.alloc(stride),left=512,top=512,right=-1,bottom=-1;
  for(let y=0;y<512;y++){
    const offset=y*(stride+1),filter=raw[offset],row=Buffer.from(raw.subarray(offset+1,offset+1+stride));
    assert.ok(filter<=4);
    for(let i=0;i<stride;i++){
      const a=i>=4?row[i-4]:0,b=prev[i],c=i>=4?prev[i-4]:0;
      row[i]=(row[i]+[0,a,b,Math.floor((a+b)/2),paeth(a,b,c)][filter])&255;
    }
    if(y===0||y===511)assert.equal(row[3],0),assert.equal(row[stride-1],0);
    for(let x=0;x<512;x++)if(row[x*4+3]>=128){
      left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=y;
    }
    prev=row;
  }
  for(const margin of [left,top,511-right,511-bottom])assert.ok(margin>=0&&margin<=4,`Icon margin: ${margin}px`);
});
test('static release payload, source archive and SBOM match the source policy',async()=>{
  // Run from a temporary checkout to avoid leaving any generated build files in source.
  const {mkdtemp,cp,rm}=await import('node:fs/promises');
  const {tmpdir}=await import('node:os');const {join}=await import('node:path');
  const temp=await mkdtemp(join(tmpdir(),'toolbox-package-'));
  try{
    const policy=JSON.parse(await read('license-policy.json'));
    for(const name of policy.sourceFiles)await cp(join(root,name),join(temp,name),{recursive:false});
    execFileSync(process.execPath,['scripts/package.mjs'],{cwd:temp});
    const dist=join(temp,'dist');
    const actual=(await readdir(dist,{recursive:true,withFileTypes:true})).filter(e=>e.isFile()).map(e=>join(e.parentPath||e.path,e.name).slice(dist.length+1)).sort();
    assert.deepEqual(actual,[...policy.payloadFiles,'source.tar.gz','source-release.json','sbom.spdx.json'].sort());
    for(const file of policy.payloadFiles)assert.deepEqual(await readFile(join(dist,file)),await read(file));
    const archive=join(dist,'source.tar.gz');
    const entries=execFileSync('tar',['-tzf',archive],{encoding:'utf8'}).trim().split('\n').sort();
    assert.deepEqual(entries,policy.sourceFiles);
    for(const file of entries)assert.deepEqual(execFileSync('tar',['-xOzf',archive,file]),await read(file));
    const meta=JSON.parse(await readFile(join(dist,'source-release.json')));
    assert.equal(meta.sourceSHA256,hash(await readFile(archive)));
    assert.equal(meta.status,'hub-review');
    const sbom=JSON.parse(await readFile(join(dist,'sbom.spdx.json')));
    assert.deepEqual(sbom.files.map(e=>e.fileName.slice(2)).sort(),actual.filter(p=>p!=='sbom.spdx.json'));
    for(const entry of sbom.files)assert.equal(entry.checksums.find(c=>c.algorithm==='SHA256').checksumValue,hash(await readFile(join(dist,entry.fileName))));
  }finally{await rm(temp,{recursive:true,force:true});}
});
