import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';

test('storage recovery, TTL metadata and manual deletion', async t=>{
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'aftv-test-'));
  process.env.STORAGE_PATH=dir; process.env.FILE_TTL_SECONDS='720';
  const storage=await import('../src/storage/fileStorage.js');
  const {newId,newOwnerToken}=await import('../src/utils/identifiers.js');
  await storage.initStorage();
  const id=newId(), token=newOwnerToken(), data=Buffer.from('sample payload');
  const rec=await storage.saveFile({id,ownerToken:token,file:data,meta:{name:'sample.bin',mime:'application/octet-stream',extension:'BIN',size:data.length},source:'test'});
  assert.equal(rec.expiresAt-rec.createdAt,720000);
  assert.deepEqual(await storage.readFile(rec),data);
  assert.equal(await storage.deleteRecord(id),true);
  assert.equal(storage.getRecord(id),undefined);
  assert.equal(await storage.deleteRecord(id),false);
  await fs.rm(dir,{recursive:true,force:true});
});
