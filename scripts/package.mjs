// SPDX-License-Identifier: GPL-3.0-or-later
// Static release preparation; never install packages or compile browser assets.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile,writeFile,mkdir,lstat,rm,chmod,realpath} from 'node:fs/promises';
import {join,resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {gzipSync} from 'node:zlib';
import {checkSource} from './license.mjs';
const root=fileURLToPath(new URL('../',import.meta.url));
const hash=(data,algorithm='sha256')=>createHash(algorithm).update(data).digest('hex');
const read=async name=>readFile(join(root,name));
const json=data=>JSON.stringify(data,null,2)+'\n';
const policy=await checkSource(root);
const pkg=JSON.parse(await read('package.json'));
const version=pkg.version;
const files=policy.sourceFiles;
assert.ok(Array.isArray(files)&&files.length===new Set(files).size);
const parents=await realpath(root);
for(const name of files){
  assert.match(name,/^(?:[A-Za-z0-9_.-]+\/)*[A-Za-z0-9_.-]+$/);
  assert.ok(!name.split('/').some(part=>part==='.'||part==='..'));
  const path=join(root,name);
  assert.ok((await lstat(path)).isFile()&&await realpath(path)===join(parents,name),`Unsafe source: ${name}`);
}
assert.ok(policy.payloadFiles.every(name=>files.includes(name)));
const dist=resolve(root,'dist');
await rm(dist,{recursive:true,force:true});
await mkdir(dist,{mode:0o755});
const inventory=new Map();
async function put(name,data){
  const file=join(dist,name);
  await mkdir(dirname(file),{recursive:true,mode:0o755});
  await writeFile(file,data,{mode:0o644});
  await chmod(file,0o644);
  inventory.set(name,Buffer.from(data));
}
for(const name of policy.payloadFiles)await put(name,await read(name));
// USTAR regular file members, deterministic metadata; no platform-specific tar flags.
const tarParts=[];
const octal=(value,width)=>value.toString(8).padStart(width-1,'0')+'\0';
for(const name of files){
  assert.ok(Buffer.byteLength(name)<=100,'Source filename exceeds USTAR limit');
  const data=await read(name),header=Buffer.alloc(512);
  header.write(name,0,100,'ascii');
  for(const [offset,width,value] of [[100,8,0o644],[108,8,0],[116,8,0],[124,12,data.length],[136,12,1767225600]])header.write(octal(value,width),offset,width,'ascii');
  header.fill(32,148,156);header[156]=48;
  header.write('ustar\0',257,6,'ascii');header.write('00',263,2,'ascii');
  header.write(header.reduce((sum,byte)=>sum+byte,0).toString(8).padStart(6,'0')+'\0 ',148,8,'ascii');
  tarParts.push(header,data,Buffer.alloc((512-data.length%512)%512));
}
tarParts.push(Buffer.alloc(1024));
await put('source.tar.gz',gzipSync(Buffer.concat(tarParts)));
await put('source-release.json',json({schema:1,name:pkg.name,version,status:policy.legalUnresolved.length?'pending':'hub-review',unresolved:policy.legalUnresolved,sourceSHA256:hash(inventory.get('source.tar.gz'))}));
const entries=[...inventory].sort(([a],[b])=>a.localeCompare(b,'en')).map(([name,data],i)=>({fileName:'./'+name,SPDXID:'SPDXRef-File-'+i,checksums:[{algorithm:'SHA1',checksumValue:hash(data,'sha1')},{algorithm:'SHA256',checksumValue:hash(data)}],licenseConcluded:'NOASSERTION',licenseInfoInFiles:['NOASSERTION'],copyrightText:'NOASSERTION'}));
const verification=hash(entries.map(e=>e.checksums[0].checksumValue).sort().join(''),'sha1');
await put('sbom.spdx.json',json({spdxVersion:'SPDX-2.3',dataLicense:'CC0-1.0',SPDXID:'SPDXRef-DOCUMENT',name:pkg.name+'-'+version,documentNamespace:'https://spdx.org/spdxdocs/'+pkg.name+'-'+version+'-'+hash(entries.map(e=>e.checksums[1].checksumValue).join('')),creationInfo:{created:'2026-01-01T00:00:00Z',creators:['Tool: Developer Toolbox package']},packages:[{name:pkg.name,SPDXID:'SPDXRef-App',versionInfo:version,downloadLocation:'NOASSERTION',filesAnalyzed:true,packageVerificationCode:{packageVerificationCodeValue:verification,packageVerificationCodeExcludedFiles:['./sbom.spdx.json']},licenseConcluded:'NOASSERTION',licenseDeclared:pkg.license,licenseInfoFromFiles:['NOASSERTION'],copyrightText:'NOASSERTION'}],files:entries,relationships:[{spdxElementId:'SPDXRef-DOCUMENT',relationshipType:'DESCRIBES',relatedSpdxElement:'SPDXRef-App'},...entries.map(e=>({spdxElementId:'SPDXRef-App',relationshipType:'CONTAINS',relatedSpdxElement:e.SPDXID}))]}));
console.log(`Prepared ${inventory.size} static release files in dist/ (not publication approval).`);
