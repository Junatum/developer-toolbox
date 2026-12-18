import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
const read=p=>readFile(new URL('../'+p,import.meta.url));
const hash=data=>createHash('sha256').update(data).digest('hex');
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
    // OpenWrt serves these HTML files directly, without the development server's headers.
    // Check effective CSP directives, not layout or exact attribute formatting.
    for(const file of ['index.html','legal.html']){
      const html=await readFile(join(dist,file),'utf8');
      const policyTag=html.match(/<meta\b[^>]*http-equiv=["']Content-Security-Policy["'][^>]*>/i)?.[0];
      assert.ok(policyTag,`Missing CSP: ${file}`);
      const content=policyTag.match(/\bcontent="([^"]*)"/i)?.[1];
      assert.ok(content);
      const directives=Object.fromEntries(content.split(';').map(part=>part.trim().split(/\s+/)).filter(([name])=>name).map(([name,...values])=>[name,values]));
      assert.deepEqual(directives['default-src'],["'none'"]);
      for(const directive of ['connect-src','object-src','form-action'])assert.deepEqual(directives[directive]??directives['default-src'],["'none'"]);
      assert.deepEqual(directives['script-src'],["'self'"]);
    }
    const meta=JSON.parse(await readFile(join(dist,'source-release.json')));
    assert.equal(meta.sourceSHA256,hash(await readFile(archive)));
    assert.equal(meta.status,'hub-review');
    const manifest=JSON.parse(await read('package.json'));
    assert.equal(meta.name,manifest.name);
    assert.equal(meta.version,manifest.version);
    const sbom=JSON.parse(await readFile(join(dist,'sbom.spdx.json')));
    assert.deepEqual(sbom.files.map(e=>e.fileName.slice(2)).sort(),actual.filter(p=>p!=='sbom.spdx.json'));
    for(const entry of sbom.files)assert.equal(entry.checksums.find(c=>c.algorithm==='SHA256').checksumValue,hash(await readFile(join(dist,entry.fileName))));
  }finally{await rm(temp,{recursive:true,force:true});}
});
