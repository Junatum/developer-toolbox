import {readFile,readdir,lstat} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {resolve,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
const root=fileURLToPath(new URL('../',import.meta.url));
const hash=b=>createHash('sha256').update(b).digest('hex');
async function files(dir, prefix='') {
  const out=[];
  for(const entry of await readdir(dir,{withFileTypes:true})) {
    const name=prefix+entry.name;
    if(entry.isDirectory())out.push(...await files(join(dir,entry.name),name+'/'));
    else {assert.ok(entry.isFile(),`Not a regular file: ${name}`);out.push(name);}
  }
  return out.sort();
}
export async function checkSource(base=root){
  const read=p=>readFile(join(base,p),'utf8');
  const pkg=JSON.parse(await read('package.json')),lock=JSON.parse(await read('package-lock.json')),policy=JSON.parse(await read('license-policy.json'));
  assert.equal(policy.schema,1);assert.equal(policy.license,'GPL-3.0-or-later');assert.deepEqual(policy.runtimeDependencies,[]);
  assert.equal(pkg.license,policy.license);
  for(const obj of [pkg,lock,lock.packages['']])for(const k of ['dependencies','devDependencies','optionalDependencies','peerDependencies','bundledDependencies','bundleDependencies'])assert.equal(Object.keys(obj[k]||{}).length,0,`Unexpected ${k}`);
  assert.deepEqual(Object.keys(lock.packages),['']);assert.equal(lock.version,pkg.version);assert.equal(lock.packages[''].version,pkg.version);assert.equal(lock.packages[''].license,pkg.license);
  for(const dir of ['src','LICENSES'])assert.ok((await lstat(join(base,dir))).isDirectory(),`Not a directory: ${dir}`);
  const actual=['index.html','legal.html',...await files(join(base,'src'),'src/'),...await files(join(base,'LICENSES'),'LICENSES/')].sort();
  assert.deepEqual(policy.payloadFiles,actual,'Unexpected or missing runtime file');
  const legal=actual.filter(p=>p.startsWith('LICENSES/'));
  assert.deepEqual(legal,['LICENSES/GPL-3.0-or-later.txt','LICENSES/THIRD_PARTY_NOTICES.md']);
  assert.deepEqual(Object.keys(policy.licenseSHA256).sort(),legal);
  for(const name of actual){
    assert.ok((await lstat(join(base,name))).isFile(),`Not a regular file: ${name}`);
    const body=await readFile(join(base,name));
    if(legal.includes(name))assert.equal(hash(body),policy.licenseSHA256[name],`Notice changed: ${name}`);
    else if(name.endsWith('.js')) {
      const text=body.toString('utf8');
      for(const match of text.matchAll(/(?:\bfrom\s+|\bimport\s*(?:\(\s*)?)['"]([^'"]+)['"]/g)){
        assert.match(match[1],/^\.\/[\w-]+\.js$/,`External import in ${name}`);
        assert.ok(actual.includes('src/'+match[1].slice(2)),`Missing module in ${name}`);
      }
    } else assert.match(name,/\.(html|css|svg)$/);
  }
  assert.equal(policy.licenseSHA256['LICENSES/GPL-3.0-or-later.txt'],'3972dc9744f6499f0f9b2dbf76696f2ae7ad8af9b23dde66d6af86c9dfb36986','GPL original changed');
  return policy;
}
// Verify an already staged static payload; no build or packaging is performed here.
export async function checkPayload(dir,base=root){
  const policy=await checkSource(base);
  assert.ok((await lstat(dir)).isDirectory(),'Payload must be a directory');
  assert.deepEqual(await files(dir),policy.payloadFiles,'Payload file list mismatch');
  for(const name of policy.payloadFiles)assert.equal(hash(await readFile(join(dir,name))),hash(await readFile(join(base,name))),`Payload changed: ${name}`);
  return policy.payloadFiles.length;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const args=process.argv.slice(2);
  if(args.length===0){const policy=await checkSource();console.log(`Source license and static inventory checks passed (${policy.payloadFiles.length} files; not publication approval).`);}
  else {assert.ok(args.length===2&&args[0]==='--payload','Usage: license.mjs [--payload DIRECTORY]');console.log(`Static payload integrity checks passed (${await checkPayload(resolve(args[1]))} files; not publication approval).`);}
}
