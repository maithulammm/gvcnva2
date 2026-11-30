import test from 'node:test';
import assert from 'node:assert/strict';
import {createApiHandler} from '../api.mjs';
import {memoryDatabase} from './helpers.mjs';

test('write limiter rejects authenticated floods before opening the database',async()=>{
  const keys=[];
  const handler=createApiHandler({getDatabase(){throw Error('must not access data');},identityVerifier:async()=>({oid:'teacher-1',email:'teacher@example.com'}),env:{GVCN_WRITE_LIMITER:{async limit({key}){keys.push(key);return {success:false};}}}});
  for(const path of ['/classes/8C3','/calendar']){
    const r=await handler({method:'PUT',path,authorization:'Bearer valid'});
    assert.equal(r.status,429);assert.equal(r.headers['Retry-After'],'60');assert.equal(r.body.code,'WRITE_RATE_LIMIT');
  }
  assert.equal(keys[0],keys[1]);assert.match(keys[0],/^[a-f0-9]{64}$/);
});

test('read requests and invalid sessions cannot consume an account write allowance',async()=>{
  let calls=0;
  const handler=createApiHandler({getDatabase:()=>memoryDatabase(),identityVerifier:async token=>{if(token==='bad')throw Object.assign(Error('unauthorized'),{status:401});return {oid:'teacher'};},env:{GVCN_WRITE_LIMITER:{async limit(){calls++;return {success:true};}}}});
  assert.equal((await handler({method:'GET',path:'/unknown',authorization:'Bearer valid'})).status,404);
  assert.equal((await handler({method:'PUT',path:'/calendar',authorization:'Bearer bad'})).status,401);
  assert.equal(calls,0);
});

test('allowed writes continue through normal authorization without exemption for Admin',async()=>{
  let calls=0;
  const handler=createApiHandler({getDatabase:()=>memoryDatabase(),identityVerifier:async()=>({oid:'admin',email:'lammt@vietanhschool.edu.vn'}),env:{GVCN_WRITE_LIMITER:{async limit(){calls++;return {success:true};}}}});
  assert.equal((await handler({method:'POST',path:'/unknown',authorization:'Bearer valid'})).status,404);
  assert.equal(calls,1);
});
