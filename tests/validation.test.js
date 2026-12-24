import test from 'node:test';
import assert from 'node:assert/strict';
import { parseInput, safeFilename } from '../src/utils/validation.js';
import { newId, newOwnerToken, tokenHash, verifyToken } from '../src/utils/identifiers.js';
import { publicAddress } from '../src/middleware/security.js';

test('numeric AFTV code is normalized without changing digits',()=>assert.deepEqual(parseInput('005634064'),{kind:'aftv',code:'005634064',url:'https://go.aftvnews.com/005634064'}));
test('AFTV URL accepted',()=>assert.equal(parseInput('https://go.aftvnews.com/5634064').code,'5634064'));
test('invalid code rejected',()=>assert.throws(()=>parseInput('abc 123')));
test('non-HTTPS and credential URLs rejected',()=>{assert.throws(()=>parseInput('http://example.com/a'));assert.throws(()=>parseInput('https://u:p@example.com'));});
test('direct HTTPS URL parsed',()=>assert.equal(parseInput('https://mediafire.com/file/abc').kind,'direct'));
test('filename sanitized',()=>assert.equal(safeFilename('../evil.apk'),'_evil.apk'));
test('ids and owner tokens are random url-safe values',()=>{assert.notEqual(newId(),newId());assert.match(newOwnerToken(),/^[\w-]+$/)});
test('owner token verification',()=>{const token=newOwnerToken();assert.equal(verifyToken(token,tokenHash(token)),true);assert.equal(verifyToken('wrong',tokenHash(token)),false)});
test('private and loopback IPs are blocked',()=>{assert.equal(publicAddress('127.0.0.1'),false);assert.equal(publicAddress('10.0.0.1'),false);assert.equal(publicAddress('8.8.8.8'),true)});
