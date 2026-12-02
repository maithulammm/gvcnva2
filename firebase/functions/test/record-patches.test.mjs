import test from 'node:test';
import assert from 'node:assert/strict';
import {applyRecordPatch} from '../record-patches.mjs';
import {blankClass,emptyMonth} from '../model.mjs';

test('stale month accepts disjoint record edits but still rejects legacy blind writes and true conflicts',()=>{
  const c=blankClass('8C3');c.months['T12/2026']={...emptyMonth(),_revision:4,connections:[{id:'one',message:'base'},{id:'two',message:'other teacher change'}]};
  const op={month:'T12/2026',collection:'connections',id:'one',operation:'upsert',value:{id:'one',message:'my edit'},expected:{exists:true,value:{message:'base',id:'one'}}};
  const patch={monthVersions:{'T12/2026':3},operations:[op]};
  const next=applyRecordPatch(c,patch);
  assert.equal(next.months['T12/2026'].connections[0].message,'my edit');assert.equal(next.months['T12/2026'].connections[1].message,'other teacher change');
  assert.throws(()=>applyRecordPatch(c,{...patch,operations:[{...op,expected:undefined}]}),{status:409});
  c.months['T12/2026'].connections[0].message='conflicting edit';
  assert.throws(()=>applyRecordPatch(c,patch),{status:409});
  assert.equal(c.months['T12/2026'].connections[0].message,'conflicting edit');
});

test('replayed add or delete is acknowledged once without duplicates',()=>{
  const c=blankClass('8C3');c.months['T12/2026']={...emptyMonth(),_revision:4,connections:[{id:'added',message:'saved'}]};
  const operations=[{month:'T12/2026',collection:'connections',id:'added',operation:'upsert',value:{id:'added',message:'saved'},expected:{exists:false}},
    {month:'T12/2026',collection:'connections',id:'deleted',operation:'delete',expected:{exists:true,value:{id:'deleted'}}}];
  const next=applyRecordPatch(c,{monthVersions:{'T12/2026':1},operations});
  assert.deepEqual(next,c);
});

test('cross-month move refuses the whole patch if either side was edited concurrently',()=>{
  const c=blankClass('8C3');c.months['T11/2026']={...emptyMonth(),_revision:5,meetings:[{id:'M',actual:'updated'}]};c.months['T12/2026']={...emptyMonth(),_revision:2};
  const before=structuredClone(c);
  assert.throws(()=>applyRecordPatch(c,{monthVersions:{'T11/2026':4,'T12/2026':2},operations:[
    {month:'T12/2026',collection:'meetings',id:'M',operation:'upsert',value:{id:'M',actual:'December'},expected:{exists:false}},
    {month:'T11/2026',collection:'meetings',id:'M',operation:'delete',expected:{exists:true,value:{id:'M',actual:'old'}}}
  ]}),{status:409});
  assert.deepEqual(c,before);
});
test('record operations add edit delete only the selected record and keep the input immutable',()=>{
  const c=blankClass('8C3');c.months['T11/2026']={...emptyMonth(),_revision:2,connections:[{id:'one',message:'old'},{id:'two',message:'kept'}]};
  const apply=operations=>applyRecordPatch(c,{monthVersions:{'T11/2026':2},operations:operations.map(op=>({month:'T11/2026',collection:'connections',...op}))});
  const next=apply([{id:'one',operation:'delete'},{id:'three',operation:'upsert',value:{id:'three',message:'new'}}]);
  assert.deepEqual(next.months['T11/2026'].connections.map(r=>r.id),['two','three']);
  assert.equal(c.months['T11/2026'].connections[0].message,'old');
  assert.throws(()=>apply([{id:'one',collection:'students',operation:'delete'}]),{status:400});
  assert.throws(()=>apply([{id:'__proto__',collection:'schedule',operation:'delete'}]),{status:400});
  assert.throws(()=>apply([{id:'one',operation:'upsert',value:{id:'different'}}]),{status:400});
});
