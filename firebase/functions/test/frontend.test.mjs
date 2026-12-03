import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {DOMParser,XMLSerializer} from '@xmldom/xmldom';
import {createService} from '../service.mjs';
import {memoryDatabase} from './helpers.mjs';
import {summary,validateReport} from '../model.mjs';

const projectRoot=new URL('../../../',import.meta.url);

test('M02 paper photo permits empty content without fabricating goals; no photo still requires goal',async()=>{
  const f=frontend();await f.login();
  f.run(`cls().students=[{id:'S1',name:'Student'}];openModal('m02');
    ui.editing.evidence.entries=[{meta:{provider:'school',id:'a'.repeat(64),size:10,mimeType:'image/jpeg'}}];`);
  f.ctx.input={studentId:'S1',actualDate:'2026-11-26',actualTime:'09:55',actualDateTime:'2026-11-26T09:55',actualLocation:'Phòng 6A1',
    concern:'',participation:'',goal1:'',goalAmount1:'1',goalUnit1:'week',needsCoop:'Không'};
  await f.run('submitForm({preventDefault(){},currentTarget:input})');
  assert.equal(f.run('mdata().meetings.length'),1);
  assert.equal(f.run('mdata().meetings[0].goal'),'');
  assert.equal(f.run('mdata().meetings[0].goals.length'),0);
  assert.equal(f.run('mdata().meetings[0].evidenceImages.length'),1);
  assert.equal(f.run("validations(cls(),ui.month).errors.some(e=>e.key==='K3')"),false);
  const c=JSON.parse(f.run('JSON.stringify(cls())'));
  assert.equal(validateReport(c,'T11/2026').errors.some(e=>e.key==='K3'),false);
  f.run('openModal("m02")');
  await f.run('submitForm({preventDefault(){},currentTarget:input})');
  assert.equal(f.run('mdata().meetings.length'),1);
  assert(f.alerts.some(text=>/mục tiêu 1/.test(text)));
});

test('double submit during M02 photo processing creates only one meeting',async()=>{
  const f=frontend();await f.login();
  f.run(`cls().students=[{id:'S1',name:'Student'}];openModal('m02');
    uploadConnectionEvidence=()=>new Promise(resolve=>globalThis.finishEvidence=()=>resolve([{provider:'school',id:'a'.repeat(64),size:10,mimeType:'image/jpeg'}]));`);
  f.ctx.input={studentId:'S1',actualDateTime:'2026-11-26T09:55',actualLocation:'Phòng 6A1'};
  const first=f.run('submitForm({preventDefault(){},currentTarget:input})');
  const second=f.run('submitForm({preventDefault(){},currentTarget:input})');
  assert.equal(first,second);f.run('finishEvidence()');await first;
  assert.equal(f.run('mdata().meetings.length'),1);
});

test('report checklist distinguishes unreviewed support and opens the relevant form',async()=>{
  const f=frontend();await f.login();
  assert(f.run(`renderReportTasks(cls(),mdata(),{errors:[{key:'K3',message:'Missing goal'}],warnings:[],hasData:true}).includes("navTo('m02')")`));
  assert(f.run(`renderReportTasks(cls(),mdata(),{errors:[],warnings:[],hasData:true}).includes('Chưa rà soát')`));
  f.run(`mdata().notes.supportReview='none'`);
  const html=f.run(`renderReportTasks(cls(),mdata(),{errors:[],warnings:[],hasData:true})`);
  assert(!html.includes('Chưa rà soát'));assert(html.includes('không phát sinh hỗ trợ'));
});

test('schedule issue flags distinguish holiday slots and recorded versus overdue visits',async()=>{
  const f=frontend();await f.login();
  f.run(`appData.calendar={excludedDates:[],excludedSessions:[{date:'2026-11-10',session:'morning'}],revision:1};`);
  assert(f.run(`scheduleIssueFlags([{id:'A',date:'2026-11-10',session:'morning'}],{meetings:[]}).holiday`));
  assert(!f.run(`scheduleIssueFlags([{id:'A',date:'2026-11-10',session:'afternoon'}],{meetings:[]}).holiday`));
  assert(f.run(`scheduleIssueFlags([{id:'A',date:'2020-11-10',session:'morning'}],{meetings:[]}).overdue`));
  assert(!f.run(`scheduleIssueFlags([{id:'A',date:'2020-11-10',session:'morning'}],{meetings:[{appointmentId:'A'}]}).overdue`));
});

test('M02 failed photo upload keeps form and original report unchanged',async()=>{
  const f=frontend();await f.login();
  f.run(`cls().students=[{id:'S1',name:'Student'}];openModal('m02');
    ui.editing.evidence.entries=[{file:{}}];uploadConnectionEvidence=async()=>{throw Error('Upload failed')};`);
  const before=f.run('JSON.stringify(cls())');
  f.ctx.input={studentId:'S1',actualDateTime:'2026-11-26T09:55',actualLocation:'Phòng 6A1',goal1:''};
  await f.run('submitForm({preventDefault(){},currentTarget:input})');
  assert.equal(f.run('JSON.stringify(cls())'),before);
  assert.equal(f.el('editor').open,true);
  assert(f.alerts.includes('Upload failed'));
});

test('report month follows Vietnam time, preserves manual selection and defers rollover during editing or saving',async()=>{
  const f=frontend();await f.login();
  assert.equal(f.run(`currentReportMonth(new Date('2026-11-30T16:59:59Z'))`),'T11/2026');
  assert.equal(f.run(`currentReportMonth(new Date('2026-11-30T17:00:00Z'))`),'T12/2026');
  assert.equal(f.run(`currentReportMonth(new Date('2026-12-31T17:00:00Z'))`),'T01/2027');
  assert.equal(f.run(`currentReportMonth(new Date('2027-08-01T00:00:00Z'))`),'T05/2027');
  f.run(`ui.clockMonth='T11/2026';ui.month='T11/2026';ui.editing={type:'m02'}`);
  assert.equal(f.run(`followCurrentReportMonth(new Date('2026-12-01T00:00:00Z'))`),false);
  assert.equal(f.run('ui.month'),'T11/2026');
  f.run(`ui.editing=null;cloud.pending.add(ui.classId)`);
  assert.equal(f.run(`followCurrentReportMonth(new Date('2026-12-01T00:00:00Z'))`),false);
  f.run(`cloud.pending.clear()`);
  assert.equal(f.run(`followCurrentReportMonth(new Date('2026-12-01T00:00:00Z'))`),true);
  assert.equal(f.run('ui.month'),'T12/2026');
  f.run(`ui.month='T10/2026'`);
  assert.equal(f.run(`followCurrentReportMonth(new Date('2026-12-02T00:00:00Z'))`),false);
  assert.equal(f.run('ui.month'),'T10/2026');
});

test('save acknowledgement retains both a remote addition and edits made locally while saving',async()=>{
  const f=frontend();await f.login();
  f.run(`globalThis.sent=JSON.parse(JSON.stringify(cls()));sent.months[ui.month]=mdata();sent.months[ui.month].connections=[{id:'mine',message:'sent'}];sent=JSON.parse(JSON.stringify(sent));
    globalThis.local=JSON.parse(JSON.stringify(sent));local.months[ui.month].connections[0].message='typed during request';
    globalThis.remote=JSON.parse(JSON.stringify(sent));remote.months[ui.month]._revision=9;remote.months[ui.month].connections.push({id:'theirs',message:'keep remote'});
    globalThis.merged=mergeClassAfterSave(sent,local,remote);`);
  assert.equal(f.run(`merged.months[ui.month].connections.length`),2);
  assert.equal(f.run(`merged.months[ui.month].connections[0].message`),'typed during request');
  assert.equal(f.run(`merged.months[ui.month].connections[1].message`),'keep remote');
  assert.equal(f.run(`merged.months[ui.month]._revision`),9);
  assert(!f.run(`buildRecordPatch(remote,merged).operations.some(op=>op.id==='theirs')`));
});

test('priority pupils receive three appointments before ordinary second-round allocation is exhausted',async()=>{
  const f=frontend();await f.login();
  f.run(`cls().students=Array.from({length:23},(_,i)=>({id:'S'+i,name:'Student '+i}));
    mdata().schedule.S0=appointmentRollup({},[{id:'P',date:'2026-11-02',session:'morning',planTime:'02/11/2026 · Sáng 9:55–10:15',priority:true}]);
    globalThis.prioritized=buildAutomaticSchedule().classData;`);
  assert.equal(f.run("studentAppointments(prioritized,ui.month,'S0').length"),3);
  assert.equal(f.run("prioritized.students.every(s=>studentAppointments(prioritized,ui.month,s.id).length>=1)"),true);
  assert.equal(f.run("studentAppointments(prioritized,ui.month,'S0')[0].id"),'P');
});

test('priority automatic visits spread across the month with a seven-day gap and preserve future appointments',async()=>{
  const f=frontend();await f.login();
  f.run(`cls().students=Array.from({length:23},(_,i)=>({id:'S'+i,name:'Student '+i}));
    mdata().schedule.S0={priority:true};globalThis.result=buildAutomaticSchedule().classData;`);
  const dates=JSON.parse(f.run(`JSON.stringify(studentAppointments(result,ui.month,'S0').map(a=>a.date).sort())`));
  assert.equal(dates.length,3);
  for(let i=1;i<dates.length;i++)assert(Date.parse(dates[i])-Date.parse(dates[i-1])>=7*86400000);
  assert(dates[1]>='2026-11-10');assert(dates[2]>='2026-11-20');
  f.run(`mdata().schedule.S0=appointmentRollup({},[{id:'FUTURE',date:'2026-11-20',session:'morning',priority:true,note:'Keep'}]);
    globalThis.result=buildAutomaticSchedule().classData;`);
  assert(f.run(`studentAppointments(result,ui.month,'S0').every(a=>a.id==='FUTURE'||Math.abs(Date.parse(a.date)-Date.parse('2026-11-20'))>=7*86400000)`));
  assert.equal(f.run(`studentAppointments(result,ui.month,'S0').find(a=>a.id==='FUTURE').note`),'Keep');
});

test('editing a November meeting to December moves it once, retains its ID/photo and removes only its old mirror',async()=>{
  const f=frontend();await f.login();
  f.run(`cls().students=[{id:'S1',name:'Student'}];mdata().meetings=[{id:'MOVE',studentId:'S1',actualDateTime:'2026-11-26T09:55',actual:'26/11/2026 09:55',evidenceImages:[{provider:'school',id:'a'.repeat(64),size:10,mimeType:'image/jpeg'}]}];syncActualMeetingSchedule(cls(),ui.month,mdata().meetings[0]);openModal('m02','MOVE');`);
  f.ctx.input={...completeMeeting,profileId:'',studentId:'S1',actualDateTime:'2026-12-01T15:00',actualLocation:'Phòng 6A1'};
  await f.run('submitForm({preventDefault(){},currentTarget:input})');
  assert.equal(f.run('ui.month'),'T12/2026');assert.equal(f.run('mdata().meetings.length'),1);
  assert.equal(f.run('mdata().meetings[0].id'),'MOVE');assert.equal(f.run('mdata().meetings[0].evidenceImages.length'),1);
  assert.equal(f.run(`mdata(cls(),'T11/2026').meetings.length`),0);
  assert.equal(f.run(`studentAppointments(cls(),'T11/2026','S1').length`),0);
  assert.equal(f.run(`studentAppointments(cls(),'T12/2026','S1').length`),1);
});

test('teacher can move a meeting into a previously submitted month',async()=>{
  const f=frontend();await f.login();
  f.run(`cls().students=[{id:'S1',name:'Student'}];auth.assignment={role:'gvcn',roles:['gvcn'],classId:ui.classId};mdata(cls(),'T12/2026').approval.state='submitted';openModal('m02')`);
  f.ctx.input={studentId:'S1',actualDateTime:'2026-12-01T15:00',actualLocation:'Phòng 6A1'};
  await f.run('submitForm({preventDefault(){},currentTarget:input})');
  assert.equal(f.run(`mdata(cls(),'T12/2026').meetings.length`),1);
});

test('unplanned actual meetings sync once into M01 and retain linkage on edits',async()=>{
  const f=frontend();await f.login();
  f.run(`cls().students=[{id:'S1',name:'Student'}];
    mdata().meetings=[{id:'R',studentId:'S1',actualDateTime:'2026-11-22T18:30',actual:'22/11/2026 18:30 · Phòng 8C3'}];
    syncActualMeetingSchedule(cls(),ui.month,mdata().meetings[0]);
    globalThis.firstAppointment=mdata().meetings[0].appointmentId;
    syncActualMeetingSchedule(cls(),ui.month,mdata().meetings[0]);`);
  assert.equal(f.run("studentAppointments(cls(),ui.month,'S1').length"),1);
  assert.equal(f.run("studentAppointments(cls(),ui.month,'S1')[0].sourceMeetingId"),'R');
  assert.equal(f.run('mdata().meetings.length'),1);
  f.run(`mdata().meetings[0].actualDateTime='2026-11-23T09:55';syncActualMeetingSchedule(cls(),ui.month,mdata().meetings[0]);`);
  assert.equal(f.run("studentAppointments(cls(),ui.month,'S1')[0].date"),'2026-11-23');
  assert.equal(f.run('mdata().meetings[0].appointmentId===firstAppointment'),true);
  assert.equal(f.run("renderPendingMeetings(cls(),mdata())"),'');
});

test('M01 priority toggles one appointment without changing its legacy content or actual meetings',async()=>{
  const f=frontend();await f.login();
  f.run(`cls().students=[{id:'S1',name:'Student'}];
    mdata().schedule.S1={appointments:[{id:'A1',date:'2026-11-02',session:'morning',planTime:'02/11/2026 · Sáng 9:55–10:15',goal:'Nội dung cũ',topics:['Vở ghi'],note:'Ghi chú'},
      {id:'A2',date:'2026-11-03',session:'afternoon',planTime:'03/11/2026 · Chiều 15:00–15:20',priority:true}]};
    globalThis.meetingBaseline=JSON.stringify(mdata().meetings);
    setAppointmentPriority('S1','A1',true);`);
  assert.equal(f.run("studentAppointments(cls(),ui.month,'S1')[0].priority"),true);
  assert.equal(f.run("studentAppointments(cls(),ui.month,'S1')[0].goal"),'Nội dung cũ');
  assert.equal(f.run("studentAppointments(cls(),ui.month,'S1')[1].priority"),true);
  assert.equal(f.run('JSON.stringify(mdata().meetings)===meetingBaseline'),true);
  f.run("setAppointmentPriority('S1','A1',false)");
  assert.equal(f.run("studentAppointments(cls(),ui.month,'S1')[0].priority"),false);
  assert.equal(f.run("scheduleEditorState({priority:'1'}).priority"),true);
  f.run("openStudentAppointment('S1','A1')");
  assert.match(f.el('modalBody').innerHTML,/name="priority"/);
  assert.doesNotMatch(f.el('modalBody').innerHTML,/Mục tiêu cuộc gặp/);
});

test('closing walkthrough does not restart it through dashboard navigation',async()=>{
  const f=frontend();await f.login();
  f.run(`globalThis.tourStarts=0;startGvcnTour=()=>{tourStarts++};
    navTo('dashboard');navTo('dashboard');`);
  assert.equal(f.run('tourStarts'),0);
  f.run(`openFormHelp('dashboard',false)`);
  assert.equal(f.run('tourStarts'),1);
});

test('walkthrough confirmation preserves suppression and restores page without help',async()=>{
  const f=frontend();await f.login();
  f.run(`window.removeEventListener=()=>{};
    gvcnTour={owner:auth.email,origin:'dashboard',dialog:{querySelector:()=>({checked:true}),close(){},remove(){}}};
    closeGvcnTour(true);`);
  assert.equal(f.run('gvcnTour'),null);
  assert.equal(f.run("localStorage.getItem(gvcnTourKey())"),'1');
  assert.equal(f.run('dismissedGvcnTours.has(auth.email)'),true);
  f.run(`globalThis.tourStarts=0;startGvcnTour=()=>{tourStarts++};maybeStartGvcnTour();navTo('dashboard');`);
  assert.equal(f.run('tourStarts'),0);
});
const entryHtml=fs.readFileSync(new URL('index.html',projectRoot),'utf8');
const scripts=[...entryHtml.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)]
  .map(m=>/\bsrc="([^"]+)"/.exec(m[1])?.[1]).filter(src=>src&&!/^https?:/.test(src))
  .map(src=>({path:src,code:fs.readFileSync(new URL(src,projectRoot),'utf8')}));
const source=entryHtml+'\n'+scripts.map(s=>s.code).join('\n');
const admin={email:'lammt@vietanhschool.edu.vn',oid:'11111111-1111-1111-1111-111111111111',name:'Admin'};

test('storage settings are Admin-only and connect navigates only to Microsoft after the protected API reply',async()=>{
  const f=frontend();await f.login();f.run('cloud.ready=true');
  const destinations=[];f.ctx.location.assign=url=>destinations.push(url);
  f.ctx.fetch=async(url,options={})=>{
    assert.equal(options.headers.Authorization,'Bearer SYNTHETIC-TEST-TOKEN');
    return {ok:true,json:async()=>String(url).endsWith('/status')?{configured:true,connected:false,canConnect:true}:
      {url:'https://login.microsoftonline.com/tenant/oauth2/v2.0/authorize?response_type=code&state=opaque'}};
  };
  f.run("navTo('database')");await new Promise(resolve=>setImmediate(resolve));
  assert(f.el('view').innerHTML.includes('connectStorageButton'));assert.equal(f.el('connectStorageButton').disabled,false);
  await f.run('connectSchoolStorage()');assert.equal(destinations.length,1);assert(destinations[0].startsWith('https://login.microsoftonline.com/'));
  f.run("auth.assignment={role:'gvcn',roles:['gvcn'],classId:'6A1'}");assert.equal(f.run('renderDatabase()'),'');
  await f.run('connectSchoolStorage()');assert.equal(destinations.length,1);
});

test('M03 defaults and optional text agree with server report validation',async()=>{
  const f=frontend();await f.login();f.run("cls().students=[{id:'S1',name:'Student'}];openModal('m03')");
  assert(f.el('modalBody').innerHTML.includes('value="Tin nhắn" selected'));
  assert(f.el('modalBody').innerHTML.includes('value="Mẹ" selected'));
  assert.equal(f.run("FIELDS.m03.find(x=>x[0]==='message')[3]"),0);
  assert.equal(f.run("FIELDS.m03.find(x=>x[0]==='reply')[3]"),0);
  f.ctx.input={studentId:'S1',date:'2026-11-20',channel:'Tin nhắn',recipient:'Mẹ',message:'',reply:''};
  await f.run('submitForm({preventDefault(){},currentTarget:input})');
  const c=JSON.parse(f.run('JSON.stringify(cls())'));
  assert.equal(c.months['T11/2026'].connections.length,1);
  assert(!validateReport(c,'T11/2026').errors.some(x=>x.key==='K4'));
});

test('Monthly checks do not demand conditional M03-M05 records but still reject incomplete existing records',async()=>{
  const f=frontend();await f.login();
  f.run(`cls().students=[{id:'S1',name:'Student'}];mdata().schedule.S1={planTime:'21/11/2026 · Sáng 9:55–10:15'};
    mdata().meetings=[{id:'R1',studentId:'S1',actual:'21/11/2026 09:55',concern:'A',participation:'B',progressEvidence:'Chưa đủ căn cứ',goal:'C',action:'D',cooperation:'Chưa cần',needsCoop:'Không'}];`);
  const compare=()=>{
    const c=JSON.parse(f.run('JSON.stringify(cls())')),front=f.run('validations(cls(),ui.month)'),back=validateReport(c,'T11/2026');
    for(const key of ['K3','K4','K5','K6','K9'])assert.equal(front.codes[key],back.codes[key]);
    return {front,back};
  };
  let result=compare();assert.equal(result.back.errors.length,0);assert.equal(result.back.warnings.length,0);
  assert.equal(result.front.codes.K4,'CHƯA GHI NHẬN');assert.equal(result.front.codes.K5,'CHƯA GHI NHẬN');assert.equal(result.front.codes.K6,'THEO TRƯỜNG HỢP');
  f.run("mdata().connections.push({id:'C1',studentId:'S1'});mdata().plans.push({id:'P1',studentId:'S1'})");
  result=compare();assert(result.back.errors.some(e=>e.key==='K4'));assert(result.back.errors.some(e=>e.key==='K5'));
});

test('M04 explicitly distinguishes unreviewed and no support, preserves records and matches server summaries',async()=>{
  const f=frontend();await f.login();
  f.run("cls().students=[{id:'S1',name:'Student'}]");
  assert.equal(f.run('summarize(cls(),ui.month).supportReview'),'pending');
  f.run("setSupportReview('none')");
  let c=JSON.parse(f.run('JSON.stringify(cls())'));
  assert.equal(summary(c,'T11/2026').supportReview,'none');
  assert.equal(validateReport(c,'T11/2026').codes.K5,'KHÔNG PHÁT SINH');
  assert.equal(f.run('validations(cls(),ui.month).codes.K5'),'KHÔNG PHÁT SINH');
  assert.equal(f.run("summarize(cls(),'T10/2026').supportReview"),'pending');
  f.run("openModal('plans')");
  f.ctx.input={studentId:'S1',need:'Support',goal:'Goal',action:'Action',deadline:'2026-11-30',cooperation:'Teacher',assessment:'Review',result:'Chưa chốt'};
  await f.run('submitForm({preventDefault(){},currentTarget:input})');
  assert.equal(f.run('mdata().notes.supportReview'),'needed');
  const before=f.run('JSON.stringify(mdata().plans)');
  f.run("setSupportReview('none')");assert.equal(f.run('mdata().notes.supportReview'),'needed');
  assert.equal(f.run('JSON.stringify(mdata().plans)'),before);
  c=JSON.parse(f.run('JSON.stringify(cls())'));assert.equal(summary(c,'T11/2026').supportReview,'needed');
  f.run("auth.assignment={role:'lead',roles:['lead'],grades:['6']};setSupportReview('none')");
  assert.equal(f.run('mdata().notes.supportReview'),'needed');
});

test('M02 editor orders meeting information, previous review, new content and next goals with collapsed reference',async()=>{
  const f=frontend();await f.login();f.run("openModal('m02')");
  const html=f.el('modalBody').innerHTML;
  const headings=['1. Thông tin cuộc gặp','2. Nhận xét lần trước','3. Nội dung mới','4. Mục tiêu tiếp theo'].map(title=>html.indexOf(title));
  assert(headings.every(n=>n>=0));assert(headings.every((n,i)=>i===0||n>headings[i-1]));
  assert.match(html,/<details id="previousReviewReference" class="wide meeting-history"><summary>/);
  assert(html.indexOf('data-field="previousReview"')<html.indexOf('data-field="concern"'));
});

test('M02 hides the whole previous-review group only when there is no previous meeting or existing review',async()=>{
  const f=frontend();await f.login();f.run("cls().students=[{id:'S1',name:'Student'}];openModal('m02')");
  const fields={'[name="studentId"]':{value:'S1'},'[name="actualDate"]':{value:'2026-11-20'},'[name="actualTime"]':{value:'09:55'},'[name="previousReview"]':{value:''},'[data-field="previousReview"]':{hidden:false}};
  f.el('entryForm').querySelector=selector=>fields[selector];
  f.run('updatePreviousMeetingPanel()');
  assert(f.el('previousReviewHeading').hidden);assert(f.el('previousReviewReference').hidden);
  fields['[name="previousReview"]'].value='Existing saved review';f.run('updatePreviousMeetingPanel()');
  assert.equal(f.el('previousReviewHeading').hidden,false);assert.equal(fields['[name="previousReview"]'].value,'Existing saved review');
});

test('M04 no-support view collapses this month only and BGH filters separate pending review from missing plans',async()=>{
  const f=frontend();await f.login();f.run("mdata().notes.supportReview='none';mdata().previous=[{id:'P1',studentId:'S1',action:'Previous support',observation:'Result',next:'Next'}]");
  const html=f.run('renderM04()');assert.match(html,/<details class="card support-none-details"><summary>/);
  assert(html.includes('Previous support'));
  f.run("ui.dashboardFilter='support-unreviewed'");
  assert(f.run("dashboardMatches({supportReview:'pending',supportPlans:0})"));
  assert(!f.run("dashboardMatches({supportReview:'none',supportPlans:0})"));
  f.run("ui.dashboardFilter='support-missing-plan'");
  assert(f.run("dashboardMatches({supportReview:'needed',supportPlans:0})"));
  assert(!f.run("dashboardMatches({supportReview:'needed',supportPlans:1})"));
});

test('Loading progress is bounded before confirmation, monotonic and never reports failure as 100 percent',async()=>{
  const f=frontend();await f.login();let tick;
  f.ctx.setInterval=fn=>{tick=fn;return 1;};
  f.run("var releaseProgress=beginPageLoading('Saving')");assert.equal(f.el('requestProgress').value,0);
  for(let i=0;i<150;i++)tick();assert(f.el('requestProgress').value<=90);
  f.run("releaseProgress.update(95,'Finishing')");tick();assert.equal(f.el('requestProgress').value,95);
  f.run('releaseProgress(false)');assert.equal(f.el('requestProgress').value,95);assert(!f.el('requestOverlay').open);
  f.run("releaseProgress=beginPageLoading('Next');releaseProgress.update(50,'Image 1/2')");
  assert.equal(f.el('requestProgress').value,50);assert.equal(f.el('requestLoadingText').textContent,'Image 1/2');
  f.run('releaseProgress();releaseProgress()');assert.equal(f.el('requestProgress').value,100);assert.equal(f.run('pageLoading.pending.size'),0);
});

test('Automatic scheduling paints first, yields during calculation and closes loading before confirmation',async()=>{
  const f=frontend();await f.login();f.run("cls().students=[{id:'S1',name:'Student 1'},{id:'S2',name:'Student 2'}]");
  const originalEditable=f.ctx.editable;let checked=false;
  f.ctx.editable=()=>{if(!checked){assert(f.el('requestOverlay').open);checked=true;}return originalEditable();};
  let frames=0,confirmed=false;
  f.ctx.requestAnimationFrame=callback=>{frames++;assert(f.el('requestOverlay').open);Promise.resolve().then(callback);return frames;};
  f.ctx.confirm=()=>{confirmed=true;assert(!f.el('requestOverlay').open);return false;};
  const pending=f.run('autoScheduleMonth()');assert(f.el('requestOverlay').open);
  await pending;assert(confirmed);assert(frames>=8);assert.equal(Object.keys(f.run('mdata().schedule')).length,0);
});

test('Inspection shortcuts show a truthful security notice without blocking normal shortcuts or spamming dialogs',async()=>{
  const f=frontend();await f.login();let notices=0,blocked=0;
  f.ctx.appAlert=message=>{notices++;assert(message.includes('phạm vi được phân quyền'));return Promise.resolve(true);};
  f.ctx.keyEvent={key:'F12',preventDefault(){blocked++;}};
  f.run('warnSourceInspection(keyEvent)');assert.equal(notices,1);assert.equal(blocked,1);
  f.run('warnSourceInspection(keyEvent)');assert.equal(notices,1);
  f.ctx.keyEvent={key:'c',ctrlKey:true,preventDefault(){blocked++;}};f.run('warnSourceInspection(keyEvent)');assert.equal(blocked,2);
  for(const event of [{key:'i',ctrlKey:true,shiftKey:true},{key:'u',ctrlKey:true},{key:'j',metaKey:true,altKey:true}]){
    f.run('securityNoticeAt=-Infinity');f.ctx.keyEvent={...event,preventDefault(){blocked++;}};f.run('warnSourceInspection(keyEvent)');
  }
  assert.equal(notices,4);
});

test('M03 rejects selecting more than two new photos before compression or upload',async()=>{
  const f=frontend();await f.login();f.run("openModal('m03')");
  assert.equal(f.run('EVIDENCE_LIMIT'),2);
  assert(f.el('modalBody').innerHTML.includes('Tối đa 2 ảnh'));
  await f.run('addEvidenceFiles([{}, {}, {}])');
  assert.equal(f.run('ui.editing.evidence.entries.length'),0);
  assert(f.alerts.some(text=>text.includes('tối đa 2 ảnh')));
});

test('Scoped sync sends changed months only and skips bootstrap when server revisions are unchanged',async()=>{
  const f=frontend();await f.login();
  f.run(`ui.classId='8C3';ui.month='T10/2026';mdata().notes.summary='Keep October';ui.month='T11/2026';mdata().notes.summary='Old';
    cloud.ready=true;cloud.scopedSync=true;cloud.baselines={'8C3':classFingerprint(cls())};cloud.revisions={'8C3':1};`);
  const initial=JSON.parse(f.run('JSON.stringify(cls())')),calls=[];
  f.ctx.fetch=async(url,options)=>{
    const path=new URL(url).pathname;calls.push(path);
    if(path.endsWith('/changes'))return {ok:true,json:async()=>({supported:true,version:'unchanged'})};
    assert(path.endsWith('/classes/8C3'));const body=JSON.parse(options.body);
    assert(body.partialMonths);assert.deepEqual(Object.keys(body.classData.months),['T11/2026']);
    return {ok:true,json:async()=>({revision:2,data:{...body.classData,months:{...initial.months,...body.classData.months}}})};
  };
  f.run("mdata().notes.summary='Updated'");await f.run('flushCloud()');
  assert.equal(f.run("cls().months['T10/2026'].notes.summary"),'Keep October');
  assert.equal(f.run('cloud.revisions["8C3"]'),2);
  f.run("cloud.syncVersion='unchanged'");await f.run('refreshCloud(true)');
  assert.equal(calls.length,2);assert(calls[1].endsWith('/changes'));
});

test('Paged bootstrap combines all authorized classes before applying data',async()=>{
  const f=frontend();await f.login();
  const all=JSON.parse(f.run('JSON.stringify(appData.classes)')),ids=Object.keys(all),assignment=JSON.parse(f.run('JSON.stringify(auth.assignment)'));
  f.ctx.fetch=async url=>{
    const query=new URL(url),selected=query.pathname.endsWith('/classes')?query.searchParams.get('ids').split(','):ids.slice(0,8);
    return {ok:true,json:async()=>({year:'2026-2027',assignment,scopedSync:true,classes:Object.fromEntries(selected.map(id=>[id,all[id]])),revisions:Object.fromEntries(selected.map(id=>[id,0])),summaries:{},checks:{},remainingClassIds:query.pathname.endsWith('/classes')?[]:ids.slice(8)})};
  };
  const data=await f.run('loadCloudBootstrap()');assert.equal(Object.keys(data.classes).length,ids.length);
});

test('Quiet sync reloads only changed classes and retains unchanged class data',async()=>{
  const f=frontend();await f.login();
  f.run("cloud.ready=true;cloud.scopedSync=true;cloud.metadataVersion='directory-v1';cloud.revisions=Object.fromEntries(Object.keys(appData.classes).map(id=>[id,0]));");
  const before=f.run('JSON.stringify(appData.classes["8C3"])');
  const revisions=JSON.parse(f.run('JSON.stringify(cloud.revisions)'));revisions['6A1']=1;
  const assignment=JSON.parse(f.run('JSON.stringify(auth.assignment)'));
  const changed=JSON.parse(f.run('JSON.stringify(appData.classes["6A1"])'));changed.teacher='Updated teacher';
  const calls=[];
  f.ctx.fetch=async url=>{
    const parsed=new URL(url);calls.push(parsed.pathname+parsed.search);
    if(parsed.pathname.endsWith('/changes'))return {ok:true,json:async()=>({supported:true,version:'new',metadataVersion:'directory-v1',revisions})};
    assert.equal(parsed.searchParams.get('ids'),'6A1');
    return {ok:true,json:async()=>({assignment,classes:{'6A1':changed},revisions:{'6A1':1},summaries:{},checks:{}})};
  };
  await f.run('refreshCloud(true)');
  assert.equal(calls.length,2);assert(!calls.some(c=>c.includes('paged=1')));
  assert.equal(f.run('appData.classes["6A1"].teacher'),'Updated teacher');
  assert.equal(f.run('JSON.stringify(appData.classes["8C3"])'),before);
  await f.run('refreshCloud(true)');assert.equal(calls.length,3);
});

test('Teacher bootstrap cache contains only the assigned class',async()=>{
  const f=frontend();await f.login();
  f.run(`useBootstrap({year:YEARS,assignment:{role:'gvcn',roles:['gvcn'],classId:'8C3',grades:[]},
    classes:{'8C3':appData.classes['8C3']},revisions:{'8C3':0},scopedSync:true})`);
  assert.deepEqual(JSON.parse(f.run('JSON.stringify(Object.keys(appData.classes))')),['8C3']);
  assert.equal(f.run('ui.classId'),'8C3');
  const cache=JSON.parse(f.memory.get(f.run('cloudCacheKey()')));
  assert.deepEqual(Object.keys(cache.classes),['8C3']);
});

test('Photo cleanup runs through the protected class endpoint and failures do not undo a saved revision',async()=>{
  const f=frontend();await f.login();f.run("cloud.ready=true;cloud.evidenceCleanup=true;cloud.revisions={'8C3':7};ui.classId='8C3';ui.page='m02'");
  let calls=0;
  f.ctx.fetch=async(url,options)=>{
    calls++;assert(new URL(url).pathname.endsWith('/classes/8C3/evidence/cleanup'));assert.equal(options.method,'POST');
    assert.deepEqual(JSON.parse(options.body),{});assert(options.headers.Authorization.startsWith('Bearer '));
    return {ok:true,json:async()=>({deleted:1,pending:0})};
  };
  await f.run("scheduleEvidenceCleanup('8C3',true)");assert.equal(calls,1);
  f.ctx.fetch=async()=>({ok:false,status:503,json:async()=>({error:'Temporary failure'})});
  await f.run("scheduleEvidenceCleanup('8C3',true)");
  assert.equal(f.run('cloud.revisions["8C3"]'),7);assert.equal(f.run('cloud.error'),'');
});

test('M03 central upload retries missing images without requesting teacher Graph permissions',async()=>{
  const f=frontend();await f.login();f.run(`cls().students=[{id:'S1',name:'Student',code:''}];openModal('m03');
    ui.editing.evidence.entries=[{file:new Blob(['one']),uploadId:'one'},{file:new Blob(['two']),uploadId:'two'}];`);
  f.el('entryForm').querySelector=()=>({value:'S1'});
  const uploads=[];let fail=true;
  f.ctx.fetch=async(url,options={})=>{
    assert(url.endsWith('/evidence/6A1/upload'));assert.equal(options.headers.Authorization,'Bearer SYNTHETIC-TEST-TOKEN');
    const body=JSON.parse(options.body);uploads.push(body.uploadId);assert.equal(body.studentId,'S1');assert(body.contentBase64);
    if(body.uploadId==='two'&&fail)return {ok:false,status:503,json:async()=>({error:'Storage unavailable'})};
    return {ok:true,json:async()=>({provider:'school',id:(body.uploadId==='one'?'a':'b').repeat(64),size:3,mimeType:'image/jpeg'})};
  };
  await assert.rejects(f.run('uploadConnectionEvidence(ui.editing)'),/Storage/);
  assert.equal(f.run('ui.editing.evidence.entries.filter(x=>x.meta).length'),1);assert.equal(f.run('mdata().connections.length'),0);
  fail=false;assert.equal((await f.run('uploadConnectionEvidence(ui.editing)')).length,2);assert.deepEqual(uploads,['one','two','two']);
  f.ctx.input={studentId:'S1',date:'2026-11-20',channel:'Email',message:'Positive update',recipient:'Parent',reply:'Sent'};
  await f.run('submitForm({preventDefault(){},currentTarget:input})');assert.equal(f.run('mdata().connections[0].evidenceImages.length'),2);
  assert(!f.run('JSON.stringify(appData)').includes('SYNTHETIC-TEST-TOKEN'));assert(!f.run('JSON.stringify(appData)').includes('sharepoint'));
  f.run(`openModal('m03',mdata().connections[0].id)`);assert(f.el('evidenceList').innerHTML.includes('evidence-remove'));
  await f.run('removeEvidenceImage(0)');assert.equal(uploads.length,3);assert.equal(f.run('ui.editing.evidence.entries.length'),1);
});

test('M03 upload preserves editor when central API is absent and discards stale-session results',async()=>{
  const f=frontend();await f.login();f.run(`cls().students=[{id:'S1',name:'Student',code:''}];openModal('m03');ui.editing.evidence.entries=[{file:new Blob(['one']),uploadId:'one'}];`);
  f.el('entryForm').querySelector=()=>({value:'S1'});f.ctx.input={studentId:'S1',date:'2026-11-20',channel:'Email',message:'Update',recipient:'Parent',reply:'Sent'};
  f.ctx.fetch=async()=>({ok:false,status:404,json:async()=>({error:'Not deployed'})});
  await f.run('submitForm({preventDefault(){},currentTarget:input})');assert.equal(f.run('mdata().connections.length'),0);assert(f.el('editor').open);
  assert.equal(f.el('modalSave').disabled,false);
  f.ctx.fetch=async()=>{f.run('cloud.epoch++');return {ok:true,json:async()=>({provider:'school',id:'a'.repeat(64)})};};
  await assert.rejects(f.run('uploadConnectionEvidence(ui.editing)'));assert.equal(f.run('ui.editing.evidence.entries[0].meta'),undefined);
});

test('M03 saved images render thumbnails and corner X without exposing source URLs or file names',async()=>{
  const f=frontend();await f.login();
  f.ctx.record={id:'R1',evidenceImages:[{provider:'school',id:'a'.repeat(64),name:'private.jpg',webUrl:'https://school.sharepoint.com/private'}]};
  const html=f.run('connectionEvidenceLinks(record)');assert(html.includes('<img'));assert(!html.includes('private.jpg'));assert(!html.includes('sharepoint'));assert(!html.includes('<a '));
  const editorHtml=f.run('evidenceEditorHtml()');assert(!editorHtml.includes('OneDrive'));assert(!editorHtml.includes('evidenceConnect'));
  f.ctx.meta={provider:'school',id:'a'.repeat(64)};assert(f.run('evidenceThumbnail(meta,{editorIndex:0})').includes('evidence-remove'));
});

test('M05 generates unique class/month codes automatically and preserves existing codes when editing',async()=>{
  const f=frontend();await f.login();f.run(`cls().students=[{id:'S1',name:'Student',code:''}];openModal('profile')`);
  assert(f.el('modalBody').innerHTML.includes('readonly aria-label="Mã phiếu tự động"'));
  assert(f.el('modalBody').innerHTML.includes('name="startMonth" data-choice-mode="dropdown"'));
  assert(f.el('modalBody').innerHTML.includes('value="Đang theo dõi" selected'));
  f.ctx.input={studentId:'S1',startMonth:'T11/2026',strength:'A',concern:'B',goal:'C',code:'manual'};
  await f.run('submitForm({preventDefault(){},currentTarget:input})');
  assert.equal(f.run('cls().profiles[0].code'),'6A1-01-11-2026-CN-01');
  f.run(`openModal('profile')`);await f.run('submitForm({preventDefault(){},currentTarget:input})');
  assert.equal(f.run('cls().profiles[1].code'),'6A1-01-11-2026-CN-02');
  f.run(`openModal('profile',cls().profiles[0].id)`);f.ctx.input={...f.ctx.input,code:'changed',startMonth:'T12/2026'};
  await f.run('submitForm({preventDefault(){},currentTarget:input})');assert.equal(f.run('cls().profiles[0].code'),'6A1-01-11-2026-CN-01');
  f.run("cls().students.push({id:'S2',name:'Second student'})");
  assert.equal(f.run("nextProfileCode(cls(),'T12/2026','S2')"),'6A1-02-12-2026-CN-01');
});

test('MSAL popup and iframe callbacks leave auth response for the parent without starting nested login',async()=>{
  for(const kind of ['popup','iframe']){
    const f=frontend();let calls=0;
    f.ctx.makeMsalClient=async()=>{calls++;throw Error('Unexpected nested initialization');};
    f.ctx.location.hash='#code=test-code&state=test-state';
    if(kind==='popup')f.ctx.window.opener={};else f.ctx.window.parent={};
    const memory=[...f.memory.entries()];await f.run('initializeMsLogin()');
    assert.equal(calls,0);assert.equal(f.ctx.document.body.hidden,true);
    assert.equal(f.ctx.location.hash,'#code=test-code&state=test-state');
    assert.deepEqual([...f.memory.entries()],memory);
  }
});

test('form guides open per form, remember opt-out per account and reopen manually without changing reports',async()=>{
  const f=frontend();await f.login();f.run('mdata()');const before=f.run('JSON.stringify(appData)');
  for(const page of ['m01','m02','m03','m04','m05']){
    f.run(`navTo('${page}')`);assert(f.el('formHelp').open);assert(f.el('formHelpBody').innerHTML.includes('<ol>'));
    f.el('formHelpNever').checked=true;f.run('closeFormHelp()');
    f.run(`navTo('${page}')`);assert(!f.el('formHelp').open);
    f.run('openFormHelp()');assert(f.el('formHelp').open);assert(f.el('formHelpNever').checked);
    f.el('formHelpNever').checked=false;f.run('closeFormHelp()');
    f.run(`navTo('${page}')`);assert(f.el('formHelp').open);f.run('closeFormHelp()');
  }
  assert.equal(f.run('JSON.stringify(appData)'),before);
  f.run(`navTo('m01');globalThis.helpKey=formHelpKey('m01')`);f.el('formHelpNever').checked=true;f.run('closeFormHelp()');
  assert.equal(f.memory.get(f.run('helpKey')),'1');
  f.run(`auth.email='other@vietanhschool.edu.vn';openFormHelp('m01',true)`);assert(f.el('formHelp').open);
  f.run('lockUi()');assert(!f.el('formHelp').open);
});

test('Guide keyword emphasis escapes source text and retains the full reference for every form',async()=>{
  const f=frontend();await f.login();
  const text=f.run(`guideText('Bấm **Lưu thông tin** <img src=x onerror=alert(1)>')`);
  assert(text.includes('<strong>Lưu thông tin</strong>'));
  assert(text.includes('&lt;img'));assert(!text.includes('<img'));
  for(const page of ['m01','m02','m03','m04','m05']){
    const html=f.run(`renderFormHelp('${page}')`);
    assert(html.includes('guide-key-note'));assert(html.includes('Đọc hướng dẫn chi tiết'));
    assert(html.includes('Ví dụ áp dụng'));assert(!html.includes('<details open'));
  }
});

test('bulk schedule deletion confirms, preserves roster/actual records and persists only selected students',async()=>{
  const api=createService(memoryDatabase()),f=frontend({api});await f.login();
  f.run(`cls().students=[{id:'S1',name:'One',code:''},{id:'S2',name:'Two',code:''}];mdata().schedule=buildAutomaticSchedule().classData.months[ui.month].schedule;
    mdata().meetings=[{id:'R1',studentId:'S1',appointmentId:studentAppointments(cls(),ui.month,'S1')[0].id}];save()`);await f.run('flushCloud()');
  f.run(`scheduleSelection().add('S1')`);
  const before=f.run('JSON.stringify(cls())');f.ctx.confirm=()=>false;
  await f.run('deleteSelectedSchedules()');assert.equal(f.run('JSON.stringify(cls())'),before);
  f.ctx.confirm=()=>true;await f.run('deleteSelectedSchedules()');await f.run('flushCloud()');
  const c=(await api.bootstrap(admin)).classes['6A1'];
  assert.equal(c.students.length,2);assert.equal(c.months['T11/2026'].meetings.length,1);
  assert.equal(c.months['T11/2026'].meetings[0].appointmentId,undefined);
  assert.equal(c.months['T11/2026'].schedule.S1.planTime,'');assert.equal(c.months['T11/2026'].schedule.S2.appointments.length,21);
  f.run(`scheduleSelection().add('S2');ui.month='T12/2026'`);assert.equal(f.run('scheduleSelection().size'),0);
});

test('custom planned times persist and prefill actual meetings while overlapping intervals are rejected',async()=>{
  const api=createService(memoryDatabase()),f=frontend({api});await f.login();
  f.run(`cls().students=[{id:'S1',name:'One',code:''},{id:'S2',name:'Two',code:''}];openStudentAppointment('S1')`);
  f.ctx.input={date:'2026-11-20',session:'other',startTime:'11:10',endTime:'11:35',topics:[],note:'Custom'};
  await f.run('submitForm({preventDefault(){},currentTarget:input})');await f.run('flushCloud()');
  const c=(await api.bootstrap(admin)).classes['6A1'];assert.equal(c.months['T11/2026'].schedule.S1.appointments[0].startTime,'11:10');
  f.run(`globalThis.a=studentAppointments(cls(),ui.month,'S1')[0];openScheduledMeeting('S1',a.id)`);
  assert.equal(f.run('ui.editing.seed.actualDateTime'),'2026-11-20T11:10');
  f.run(`openStudentAppointment('S2')`);f.ctx.input={...f.ctx.input,startTime:'11:20',endTime:'11:40'};
  await f.run('submitForm({preventDefault(){},currentTarget:input})');assert.equal(f.run(`studentAppointments(cls(),ui.month,'S2').length`),0);
  const bad=structuredClone(c),a=bad.months['T11/2026'].schedule.S1.appointments[0];
  const overlap={...a,id:'OTHER',startTime:'11:20',endTime:'11:40',planTime:'20/11/2026 · Giờ khác 11:20–11:40'};
  bad.months['T11/2026'].schedule.S2={appointments:[overlap],planTime:overlap.planTime};
  await assert.rejects(api.putClass(admin,'6A1',{classData:bad,revision:(await api.bootstrap(admin)).revisions['6A1']}),{status:409});
});

test('follow-up review persists on the current meeting without changing the previous meeting or totals',async()=>{
  const api=createService(memoryDatabase()),f=frontend({api});await f.login();
  f.run(`cls().students=[{id:'S1',name:'Student',code:''}];mdata().meetings=[{...${JSON.stringify({id:'OLD',studentId:'S1',actual:'03/11/2026 09:55 · Phòng 6A1',goal:'Original goal',participation:'Original observation'})}}];save()`);await f.run('flushCloud()');
  const old=f.run('JSON.stringify(mdata().meetings[0])');
  f.run(`openModal('m02','',{studentId:'S1',actual:'2026-11-18'})`);
  assert(f.el('modalBody').innerHTML.includes('name="previousReview"'));
  assert(f.el('modalBody').innerHTML.includes('Thực hiện một phần'));
  f.ctx.input={...completeMeeting,profileId:'',previousReview:'Hoàn thành một phần mục tiêu'};
  await f.run('submitForm({preventDefault(){},currentTarget:input})');await f.run('flushCloud()');
  assert.equal(f.run('JSON.stringify(mdata().meetings[0])'),old);
  assert.equal((await api.bootstrap(admin)).classes['6A1'].months['T11/2026'].meetings[1].previousReview,'Hoàn thành một phần mục tiêu');
  assert.equal(f.run('mdata().meetings.length'),2);
});

test('display dates use padded Vietnamese dates and local timestamps without modifying stored records',async()=>{
  const f=frontend();await f.login();
  assert.equal(f.run(`displayDateText('2026-11-19')`),'19/11/2026');
  assert.equal(f.run(`displayDateText('2026-01-02T15:00')`),'02/01/2026 15:00');
  assert.equal(f.run(`displayDateText('2026-11-18T18:05:00Z')`),'19/11/2026 01:05');
  assert.equal(f.run(`displayDateText('2/1/2027')`),'02/01/2027');
  assert.equal(f.run(`displayDateText('Tuần 3')`),'Tuần 3');
  f.run(`cls().students=[{id:'S1',name:'Student',code:''}];mdata().connections=[{id:'C1',studentId:'S1',date:'2026-11-19'}];mdata().plans=[{id:'P1',studentId:'S1',deadline:'2026-12-02'}]`);
  const before=f.run('JSON.stringify(appData)');
  assert(f.run('renderM03()').includes('19/11/2026'));
  assert(f.run('renderM04()').includes('02/12/2026'));
  assert.equal(f.run('JSON.stringify(appData)'),before);
});
test('dashboard support filters and manual rescheduling retain appointment content and exclude holidays',async()=>{
  const f=frontend();await f.login();
  f.run(`cls().students=[{id:'S1',name:'Student 1',code:''}];mdata().schedule.S1={appointments:[{id:'A1',date:'2026-11-02',session:'morning',planTime:'02/11/2026 · Sáng 9:55–10:15',goal:'Vở ghi',topics:['Vở ghi'],note:'Keep note'}]};
    appData.calendar={excludedDates:['2026-11-20'],excludedSessions:[{date:'2026-11-19',session:'morning'}]};openStudentAppointment('S1','A1')`);
  assert.equal(f.run(`scheduleAvailable('2026-11-20','afternoon')`),false);
  assert.equal(f.run(`scheduleAvailable('2026-11-19','morning')`),false);
  assert.equal(f.run(`scheduleAvailable('2026-11-19','afternoon')`),true);
  f.ctx.fields={date:'2026-11-19',session:'afternoon',topics:['Vở ghi'],note:'Keep note'};
  await f.run('submitForm({preventDefault(){},currentTarget:fields})');
  assert.equal(f.run(`studentAppointments(cls(),ui.month,'S1')[0].id`),'A1');
  assert.equal(f.run(`studentAppointments(cls(),ui.month,'S1')[0].note`),'Keep note');
  f.run(`ui.dashboardFilter='unsubmitted'`);assert.equal(f.run(`dashboardMatches({classId:ui.classId,state:'submitted'})`),f.run(`!validations(cls(),ui.month).hasData||validations(cls(),ui.month).errors.length>0`));
  f.run(`ui.dashboardFilter='overdue'`);assert(f.run(`dashboardMatches({overdueAppointments:1})`));assert(!f.run(`dashboardMatches({overdueAppointments:0})`));
  f.run(`ui.dashboardFilter='coordination'`);assert(f.run(`dashboardMatches({coordination:1})`));
});

test('automatic schedules exclude only the selected session and keep the other session available',async()=>{
  const f=frontend();await f.login();
  f.run(`cls().students=Array.from({length:30},(_,i)=>({id:'S'+i,name:'Student '+i}));appData.calendar={excludedDates:['2026-11-04'],excludedSessions:[{date:'2026-11-02',session:'morning'},{date:'2026-11-03',session:'afternoon'}],revision:1};
    globalThis.result=buildAutomaticSchedule();globalThis.slots=monthlyAppointments(result.classData);`);
  assert(!f.run(`slots.some(a=>a.date==='2026-11-02'&&a.session==='morning')`));
  assert(f.run(`slots.some(a=>a.date==='2026-11-02'&&a.session==='afternoon')`));
  assert(f.run(`slots.some(a=>a.date==='2026-11-03'&&a.session==='morning')`));
  assert(!f.run(`slots.some(a=>a.date==='2026-11-03'&&a.session==='afternoon')`));
  assert(!f.run(`slots.some(a=>a.date==='2026-11-04')`));
  assert.equal(f.run('mdata().meetings.length'),0);
});

test('old holiday appointments remain unchanged and display a warning only for blocked slots',async()=>{
  const f=frontend();await f.login();
  f.run(`appData.calendar={excludedDates:['2026-12-24'],excludedSessions:[{date:'2026-12-10',session:'morning'}],revision:1};`);
  assert(f.run(`scheduleTimeTags({date:'2026-12-10',session:'morning'}).includes('Trùng lịch nghỉ')`));
  assert(!f.run(`scheduleTimeTags({date:'2026-12-10',session:'afternoon'}).includes('Trùng lịch nghỉ')`));
  assert(f.run(`scheduleTimeTags({date:'2026-12-24',session:'afternoon'},true).includes('Trùng lịch nghỉ')`));
  assert(f.run(`scheduleTimeTags({date:'2026-12-10',session:'other',startTime:'10:00',endTime:'10:20'}).includes('Trùng lịch nghỉ')`));
});

test('Admin can toggle from whole-day holiday to afternoon-only, clear it, and save a morning holiday',async()=>{
  const api=createService(memoryDatabase()),f=frontend({api});await f.login();
  await api.saveCalendar(admin,{excludedDates:['2026-11-20'],revision:0});await f.run('refreshCloud(true)');
  f.run(`navTo('calendar');selectCalendarSession('morning');toggleExcludedDate('2026-11-20')`);
  assert.equal(f.run(`calendarDayLabel(calendarDraft(),'2026-11-20')`),'Nghỉ chiều');
  f.run(`selectCalendarSession('afternoon');toggleExcludedDate('2026-11-20')`);
  assert.equal(f.run(`calendarDayLabel(calendarDraft(),'2026-11-20')`),'');
  f.run(`selectCalendarSession('all');toggleExcludedDate('2026-11-20');selectCalendarSession('morning');toggleExcludedDate('2026-11-19')`);
  await f.run('saveSchoolCalendar()');
  const calendar=(await api.bootstrap(admin)).calendar;
  assert.deepEqual(calendar.excludedDates,['2026-11-20']);
  assert.deepEqual(calendar.excludedSessions,[{date:'2026-11-19',session:'morning'}]);
});

test('older API capability is checked before writing half-day settings',async()=>{
  const f=frontend({api:createService(memoryDatabase())});await f.login();
  f.run(`delete appData.calendar.supportsSessions;navTo('calendar');selectCalendarSession('morning');toggleExcludedDate('2026-11-19')`);
  let requests=0;f.ctx.fetch=async()=>{requests++;throw Error('must not write');};
  await f.run('saveSchoolCalendar()');assert.equal(requests,0);
  assert.equal(f.run('calendarDraft().sessions.length'),1);
});
test('calendar saves globally, automatic scheduling reads fresh exclusions and keeps existing visits',async()=>{
  const api=createService(memoryDatabase()),f=frontend({api});await f.login();
  f.run(`cls().students=Array.from({length:30},(_,i)=>({id:'S'+i,name:'Student '+i}));save()`);await f.run('flushCloud()');
  await api.saveCalendar(admin,{excludedDates:['2026-11-02','2026-11-03'],revision:0});
  assert.equal(f.run('schoolCalendar().excludedDates.length'),0);
  await f.run('autoScheduleMonth()');
  assert(f.run(`monthlyAppointments().every(a=>!['2026-11-02','2026-11-03'].includes(a.date))`));
  assert.equal(f.run('summarize(cls(),ui.month).meetings'),0);
  await f.run('flushCloud()');const original=f.run('JSON.stringify(mdata().schedule)');
  f.run(`navTo('calendar');toggleExcludedDate('2026-11-04')`);
  assert.equal(f.run(`schoolCalendar().excludedDates.includes('2026-11-04')`),false);
  await f.run('saveSchoolCalendar()');
  assert((await api.bootstrap(admin)).calendar.excludedDates.includes('2026-11-04'));
  assert.equal(f.run('JSON.stringify(mdata().schedule)'),original);
  await f.run('autoScheduleMonth()');
  assert.equal(f.run('JSON.stringify(mdata().schedule)'),original);
});

test('calendar navigation is Admin-only and drafts cannot cross accounts',async()=>{
  const f=frontend();await f.login();f.run(`navTo('calendar');toggleExcludedDate('2026-11-20')`);
  assert(f.el('nav').innerHTML.includes("navTo('calendar')"));assert.equal(f.run('calendarDirty()'),true);
  f.run(`auth.email='another@vietanhschool.edu.vn';render()`);assert.equal(f.run('calendarDraft().dates.length'),0);
  f.run(`auth.assignment={role:'gvcn',roles:['gvcn'],classId:'6A1'};navTo('calendar')`);
  assert.equal(f.run('ui.page'),'dashboard');assert(!f.el('nav').innerHTML.includes("navTo('calendar')"));
});
test('header shows the signed-in teacher name and keeps it while previewing another role/class',async()=>{
  const f=frontend();await f.login();
  f.run(`auth.account.name='Mai Thư Lâm';appData.classes['8C3'].teacher='Another teacher';ui.classId='8C3';render()`);
  assert.equal(f.el('identityLabel').textContent,'Mai Thư Lâm');
  f.run(`setRolePreview('gvcn','8C3')`);assert.equal(f.el('identityLabel').textContent,'Mai Thư Lâm');
  assert.equal(f.el('accountMenu').hidden,true);
});
test('quick meeting saves before moving to the next appointment and survives background acknowledgement',async()=>{
  const api=createService(memoryDatabase()),f=frontend({api});await f.login();
  f.run(`cls().students=[{id:'S1',name:'First'},{id:'S2',name:'Second'}];
    mdata().schedule={S1:{appointments:[{id:'A1',date:'2026-11-18',session:'morning',planTime:'18/11/2026 · Sáng 9:55–10:15'}]},S2:{appointments:[{id:'A2',date:'2026-11-18',session:'afternoon',planTime:'18/11/2026 · Chiều 15:00–15:20'}]}};
    for(const sid of ['S1','S2'])mdata().schedule[sid]=appointmentRollup({},mdata().schedule[sid].appointments);save()`);
  await f.run('flushCloud()');f.run(`openScheduledMeeting('S1','A1')`);
  f.ctx.input={...completeMeeting,profileId:'',profileProgress:'',profileNext:''};
  await f.run(`submitForm({preventDefault(){},currentTarget:input,submitter:{id:'modalSaveNext'}})`);
  assert.equal(f.run('mdata().meetings.length'),1);
  assert.equal(f.run('ui.editing.seed.studentId'),'S2');assert.equal(f.run('ui.editing.seed.appointmentId'),'A2');
  assert.equal(f.run('ui.editing.seed.actualDateTime'),'2026-11-18T15:00');
  assert(!f.el('modalBody').innerHTML.includes('>'+completeMeeting.participation+'</textarea>'));
  await f.run('flushCloud()');assert.equal(f.run('editorContextCurrent()'),true);
  assert.equal((await api.bootstrap(admin)).classes['6A1'].months['T11/2026'].meetings.length,1);
  f.ctx.input={...f.ctx.input,studentId:'S2'};
  f.run(`save=()=>false`);
  await f.run(`submitForm({preventDefault(){},currentTarget:input,submitter:{id:'modalSaveNext'}})`);
  assert.equal(f.run('mdata().meetings.length'),1);assert.equal(f.run('ui.editing.seed.studentId'),'S2');
});

test('personal suggestion templates exclude observations and are isolated by teacher account',async()=>{
  const f=frontend();await f.login();f.run(`cls().students=[{id:'S1',name:'First'}];openModal('m02','',{studentId:'S1'})`);
  Object.assign(f.el('entryForm'),{concern:'Study routine',action:'Review next week',goal1:'Finish tasks',goalAmount1:'1',goalUnit1:'week',
    participation:'Private observation',progressEvidence:'Có',studentId:'S1',actualDateTime:'2026-11-18T09:55'});
  await f.run('saveMeetingTemplate()');
  const templates=JSON.parse(f.run('JSON.stringify(personalMeetingTemplates())'));
  assert.equal(templates.length,1);assert.equal(templates[0].goals[0].text,'Finish tasks');
  assert(!JSON.stringify(templates).includes('Private observation'));assert(!JSON.stringify(templates).includes('S1'));
  assert.equal(f.run('mdata().meetings.length'),0);
  f.run(`auth.email='other@vietanhschool.edu.vn'`);assert.equal(f.run('personalMeetingTemplates().length'),0);
});

test('monthly-work page is retired and import/export navigation belongs only to Admin',async()=>{
  const f=frontend();await f.login();f.run('render()');
  assert(!f.run(`VIEW_LIST.some(([key])=>key==='work')`));
  const nav=f.el('nav').innerHTML;
  assert(nav.indexOf("navTo('export')")>nav.indexOf('class="admin-nav"'));
  f.run(`navTo('work')`);assert.equal(f.run('ui.page'),'m02');
  f.run(`auth.assignment={role:'gvcn',roles:['gvcn'],classId:'6A1'};navTo('export')`);
  assert.equal(f.run('ui.page'),'dashboard');assert(!f.el('nav').innerHTML.includes("navTo('export')"));
  assert(f.el('mobileNavLinks').innerHTML.includes("navTo('m02')"));
});
test('custom dialogs queue messages, cancel prompts and reject confirmations after context changes',async()=>{
  const f=frontend();await f.login();
  let result=f.run(`realDialogs.confirm('Delete this record?')`);
  assert(f.el('appDialog').open);assert.equal(f.el('appDialogMessage').textContent,'Delete this record?');
  assert.equal(f.el('appDialogCancel').hidden,false);
  f.run('finishAppDialog(false)');assert.equal(await result,false);
  result=f.run(`realDialogs.prompt('Reason?')`);
  f.el('appDialogInput').value='Review needed';f.run('finishAppDialog(true)');
  assert.equal(await result,'Review needed');
  result=f.run(`realDialogs.prompt('Cancel reason?')`);
  f.run('finishAppDialog(false)');assert.equal(await result,null);
  result=f.run(`realDialogs.confirm('Apply change?')`);
  f.run(`ui.month='T12/2026';finishAppDialog(true)`);assert.equal(await result,false);
  const first=f.run(`realDialogs.alert('First')`),second=f.run(`realDialogs.alert('Second')`);
  assert.equal(f.el('appDialogMessage').textContent,'First');
  f.run('finishAppDialog(true)');await first;
  assert.equal(f.el('appDialogMessage').textContent,'Second');
  f.run('finishAppDialog(true)');await second;
  result=f.run(`realDialogs.confirm('Pending logout')`);
  f.run('lockUi()');assert.equal(await result,false);assert(!f.el('appDialog').open);
});
test('GitHub Pages keeps its own login callback without redirecting or deleting local data',async()=>{
  const f=frontend(),before=[...f.memory.entries()];let target;
  Object.assign(f.ctx.location,{origin:'https://maithulammm.github.io',pathname:'/gvcnva2/index.html',search:'?code=private',hash:'#id_token=private',replace:url=>{target=url;}});
  f.run(`makeMsalClient=async()=>({handleRedirectPromise:async()=>null,getAllAccounts:()=>[]})`);
  await f.run('initializeMsLogin()');
  assert.equal(target,undefined);
  assert.equal(f.run('currentRedirectUri()'),'https://maithulammm.github.io/gvcnva2/index.html');
  assert.deepEqual([...f.memory.entries()],before);
  for(const [origin,pathname] of [['https://gvcnva2.lammt.workers.dev','/index.html'],['http://127.0.0.1:5500','/index.html'],['https://maithulammm.github.io','/another-project/index.html']]) {
    Object.assign(f.ctx.location,{origin,pathname});target=undefined;
    await f.run('initializeMsLogin()');assert.equal(target,undefined);
  }
});
test('meeting totals count repeated appointments, legacy plans and actual records independently',async()=>{
  const f=frontend();await f.login();
  f.run(`cls().students=[{id:'S1',name:'One'},{id:'S2',name:'Two'},{id:'S3',name:'Three'}];
    mdata().schedule={S1:{appointments:[{id:'A1'},{id:'A2'},{id:'A3'}]},S2:{planTime:'Legacy date'},S3:{appointments:[],planTime:'Old text'}};
    mdata().meetings=[{id:'R1',studentId:'S1'},{id:'R2',studentId:'S1'}];`);
  const c=JSON.parse(f.run('JSON.stringify(cls())')),s=summary(c,'T11/2026');
  assert.equal(s.plannedMeetings,4);assert.equal(s.meetings,2);assert.equal(s.met,1);
  assert.equal(f.run('summarize(cls(),ui.month).plannedMeetings'),4);
  assert.match(f.run('renderDashboard()'),/2\/4/);
  f.run(`cloud.ready=true;cloud.summaries[ui.classId]={[ui.month]:${JSON.stringify(s)}}`);
  assert.match(f.run('renderDashboard()'),/2\/4/);
  assert.equal(f.run('summarize(cls(),ui.month).met'),1);
});

test('daily work and filters use actual links and own device drafts without changing reports',async()=>{
  const f=frontend();await f.login();
  f.run(`cls().students=[{id:'S1',name:'One'},{id:'S2',name:'Two'}];
    mdata().schedule={S1:{appointments:[{id:'A1',date:'2026-11-17',session:'morning'},{id:'A2',date:'2026-11-18',session:'morning'}]},S2:{appointments:[{id:'A3',date:'2026-11-18',session:'afternoon'}]}};
    mdata().meetings=[{id:'R1',studentId:'S1',appointmentId:'A2'}];
    workToday=()=> '2026-11-18';navTo('work');`);
  const before=f.run('JSON.stringify(summarize(cls(),ui.month))');
  assert.match(f.run('renderMonthlyWork()'),/Hôm nay/);
  assert.match(f.run('renderTodayWork(cls(),true)'),/Đã ghi nhận/);
  assert.deepEqual(Array.from(f.run(`workStudentFlags(cls(),ui.month,'S1')`)),['unconnected','today','overdue']);
  assert.deepEqual(Array.from(f.run(`workStudentFlags(cls(),ui.month,'S2')`)),['unmet','unconnected','today']);
  f.run(`openModal('m03','',{studentId:'S2'});saveEditorDraft({studentId:'S2',message:'Draft parent contact'});`);
  assert.equal(f.run('monthlyWorkDrafts().length'),1);
  const key=f.run('monthlyWorkDrafts()[0].key');
  f.memory.set(key.replace(encodeURIComponent(admin.email),'other%40vietanhschool.edu.vn'),f.memory.get(key));
  assert.equal(f.run('monthlyWorkDrafts().length'),1);
  f.run(`openMonthlyDraft(0)`);
  assert.equal(f.run('ui.editing.seed.studentId'),'S2');
  assert.match(f.el('modalBody').innerHTML,/Draft parent contact/);
  assert.equal(f.run('JSON.stringify(summarize(cls(),ui.month))'),before);
  f.run(`ui.month='T12/2026'`);assert.equal(f.run('monthlyWorkDrafts().length'),0);
});

test('previous meeting reference excludes current and future entries and never copies observations',async()=>{
  const f=frontend();await f.login();
  f.run(`cls().students=[{id:'S1',name:'One'}];
    mdata(cls(),'T10/2026').meetings=[{id:'OLD',studentId:'S1',actualDateTime:'2026-10-20T09:55',goal:'Old goal',action:'Review homework',participation:'Previous observation'}];
    mdata().meetings=[{id:'CURRENT',studentId:'S1',actualDateTime:'2026-11-18T09:55',goal:'Current goal'},{id:'FUTURE',studentId:'S1',actualDateTime:'2026-11-20T15:00'}];`);
  assert.equal(f.run(`previousMeetingFor(cls(),'S1',ui.month,'CURRENT','2026-11-18T09:55').record.id`),'OLD');
  f.run(`openModal('m02','CURRENT')`);
  assert.match(f.el('modalBody').innerHTML,/Review homework/);
  assert(!f.el('modalBody').innerHTML.includes('>Previous observation</textarea>'));
  assert.equal(f.run('mdata().meetings.length'),2);
});
test('forms omit evidence/student-code columns and allow complete linked reports without evidence codes',async()=>{
  const api=createService(memoryDatabase()),f=frontend({api});await f.login();
  f.run(`cls().students=[{id:'S1',name:'Student',code:'OLD-CODE'}];cls().profiles=[{id:'P1',studentId:'S1',code:'P01',startMonth:ui.month,strength:'A',concern:'B',goal:'C'}];save()`);
  await f.run('flushCloud()');f.run(`openModal('m02')`);
  assert(!f.el('modalBody').innerHTML.includes('name="evidence"'));
  f.ctx.meeting={...completeMeeting};delete f.ctx.meeting.evidence;
  await f.run('submitForm({preventDefault(){},currentTarget:meeting})');
  f.run(`openModal('m03')`);assert(!f.el('modalBody').innerHTML.includes('name="evidence"'));
  await f.run(`submitForm({preventDefault(){},currentTarget:{studentId:'S1',date:'2026-11-18',channel:'Tin nhắn',message:'Chủ động học tập',recipient:'Mẹ',reply:'Đã gửi'}})`);
  await f.run('flushCloud()');
  const boot=await api.bootstrap(admin),c=boot.classes['6A1'],checks=validateReport(c,'T11/2026');
  assert.equal(checks.errors.length,0);assert.equal(checks.warnings.length,0);
  assert.equal(f.run('validations(cls(),ui.month).errors.length'),0);
  assert.equal(f.run('validations(cls(),ui.month).warnings.length'),0);
  assert(!f.run('renderStudents()').includes('<th>Mã học sinh</th>'));
  assert(!f.run('renderStudents()').includes('OLD-CODE'));
  assert(!f.run('renderM02()').includes('Mã minh chứng'));
  assert(!f.run('renderM03()').includes('<th>Minh chứng</th>'));
  assert(!f.run('renderM05()').includes('Mã HS xác nhận'));
  assert.equal(c.students[0].code,'OLD-CODE');
  c.months['T11/2026'].meetings[0].evidence='OLD-EVIDENCE';
  await api.putClass(admin,'6A1',{revision:boot.revisions['6A1'],classData:c});
  await f.run('refreshCloud(true)');
  f.run(`openModal('m02',mdata().meetings[0].id)`);
  await f.run('submitForm({preventDefault(){},currentTarget:meeting})');await f.run('flushCloud()');
  assert.equal((await api.bootstrap(admin)).classes['6A1'].months['T11/2026'].meetings[0].evidence,'OLD-EVIDENCE');
});
test('saving blocks interaction until complete while quiet polling stays nonblocking',async()=>{
  const api=createService(memoryDatabase()),f=frontend({api});await f.login();
  f.run(`globalThis.loadingCalls=0;globalThis.originalLoading=beginPageLoading;
    beginPageLoading=(...args)=>{loadingCalls++;return originalLoading(...args);};
    cls().students.push({id:'S1',name:'Saved quietly',code:''});save()`);
  assert(f.el('requestOverlay').open);
  assert.equal(f.el('requestLoadingText').textContent,'Đang lưu dữ liệu, vui lòng chờ...');
  await f.run('flushCloud()');
  assert.equal((await api.bootstrap(admin)).classes['6A1'].students[0].name,'Saved quietly');
  assert(!f.el('requestOverlay').open);
  const calls=f.run('loadingCalls');assert(calls>0);
  await f.run('refreshCloud(true)');
  assert.equal(f.run('loadingCalls'),calls);assert(!f.el('requestOverlay').open);
});

test('maintenance overlay blocks non-Admin, closes when disabled, and never blocks actual Admin preview',async()=>{
  const f=frontend();await f.login();
  f.run(`auth.assignment={role:'gvcn',roles:['gvcn'],classId:'8C3'};applyMaintenance({enabled:true,message:'Đang bảo trì',revision:1})`);
  assert(f.el('maintenanceOverlay').open);assert.equal(f.el('maintenanceMessage').textContent,'Đang bảo trì');
  f.run(`applyMaintenance({enabled:false,message:'',revision:2})`);assert(!f.el('maintenanceOverlay').open);
  f.run(`auth.assignment={role:'admin',roles:['admin']};ui.preview={role:'gvcn',roles:['gvcn'],classId:'8C3'};applyMaintenance({enabled:true,message:'Bảo trì',revision:3})`);
  assert(!f.el('maintenanceOverlay').open);
});

test('record patch transport sends only changed notes and keeps the server month version',async()=>{
  const api=createService(memoryDatabase()),f=frontend({api});await f.login();
  f.run(`mdata().notes.summary='First';save()`);await f.run('flushCloud()');
  const original=f.ctx.fetch,bodies=[];
  f.ctx.fetch=async(url,options)=>{if(options.method==='PUT')bodies.push(JSON.parse(options.body));return original(url,options);};
  f.run(`mdata().notes.summary='Second';save()`);await f.run('flushCloud()');
  assert.equal(bodies.length,1);assert(bodies[0].patch);assert(!bodies[0].classData);
  assert.equal(bodies[0].patch.operations.length,1);assert.equal(bodies[0].patch.operations[0].collection,'notes');
  assert.equal(f.run('mdata()._revision'),2);
});

test('a save request starts while an unrelated background read is waiting',{timeout:2000},async()=>{
  const f=frontend();await f.login();let release;const calls=[];
  const gate=new Promise(resolve=>{release=resolve;});
  f.ctx.network=async path=>{calls.push(path);if(path==='/background')await gate;return {};};
  f.run('performDatabaseRequest=path=>network(path)');
  const reading=f.run(`databaseRequest('/background','GET',undefined,{silent:true})`);
  try{
    await f.run(`databaseRequest('/classes/6A1','PUT',{}, {silent:true})`);
    assert.deepEqual(calls,['/background','/classes/6A1']);
  }finally{release();await reading;}
});

test('identical pending reads share one network call but reads after a write are fetched again',async()=>{
  const f=frontend();await f.login();let release;const calls=[];
  const gate=new Promise(resolve=>{release=resolve;});
  f.ctx.network=async path=>{calls.push(path);if(path==='/calendar')await gate;return {};};
  f.run('performDatabaseRequest=path=>network(path)');
  const first=f.run(`databaseRequest('/calendar','GET',undefined,{silent:true})`);
  const duplicate=f.run(`databaseRequest('/calendar','GET',undefined,{silent:true})`);
  assert.equal(first,duplicate);
  await f.run(`databaseRequest('/classes/6A1','PUT',{}, {silent:true})`);
  const after=f.run(`databaseRequest('/calendar','GET',undefined,{silent:true})`);
  assert.notEqual(first,after);release();await Promise.all([first,duplicate,after]);
  assert.equal(calls.filter(path=>path==='/calendar').length,2);
});

test('background refresh cannot replace a new unsaved edit made while its read is waiting',{timeout:3000},async()=>{
  const api=createService(memoryDatabase()),f=frontend({api});await f.login();
  const original=f.ctx.fetch;let release,started;
  const gate=new Promise(resolve=>{release=resolve;}),waiting=new Promise(resolve=>{started=resolve;});
  f.ctx.fetch=async(url,options)=>{if(new URL(url).pathname.endsWith('/bootstrap')){started();await gate;}return original(url,options);};
  const refreshing=f.run('refreshCloud(true)');await waiting;
  f.run(`cls().students.push({id:'IN_PROGRESS',name:'Pending edit',code:''});save()`);
  release();await refreshing;
  assert.equal(f.run(`cls().students.find(row=>row.id==='IN_PROGRESS').name`),'Pending edit');
  assert(f.run('cloud.pending.size')>0);
});
test('mobile menu preserves role scope, closes on navigation and clears after logout',async()=>{
  const f=frontend();await f.login();f.ctx.window.innerWidth=390;
  f.run(`auth.assignment={role:'gvcn',roles:['gvcn'],classId:'8C3'};ui.classId='8C3';render();openMobileNavigation()`);
  assert(f.el('mobileNav').open);assert(f.el('mobileNavLinks').innerHTML.includes("navTo('m02')"));
  assert(!f.el('mobileNavLinks').innerHTML.includes("navTo('users')"));
  assert.equal(f.el('mobileWorkButton').hidden,false);assert(f.bodyClasses.has('single-class-view'));
  f.run(`navTo('m02')`);assert(!f.el('mobileNav').open);
  f.run(`auth.assignment={role:'bgh',roles:['bgh']};render();openMobileNavigation()`);
  assert.equal(f.el('mobileWorkButton').hidden,true);
  assert(!f.el('mobileNavLinks').innerHTML.includes("navTo('work')"));
  f.run('lockUi()');assert(!f.el('mobileNav').open);assert.equal(f.el('mobileNavLinks').innerHTML,'');
});

test('roster and management navigation is grouped last and limited to effective Admin role',async()=>{
  const f=frontend();await f.login();f.run('render()');
  let nav=f.el('nav').innerHTML;
  assert(nav.includes('class="admin-nav"'));assert(nav.endsWith('</details>'));
  assert(nav.indexOf("navTo('students')")>nav.indexOf('class="admin-nav"'));
  for(const page of ['students','teachers','users','database']) {
    assert(nav.includes(`navTo('${page}')`));
    f.run(`navTo('${page}')`);assert.equal(f.run('ui.page'),page);
  }
  for(const role of ['gvcn','lead','bgh']) {
    f.run(`auth.assignment={role:'${role}',roles:['${role}'],classId:'8C3',grades:['8']};ui.classId='8C3';ui.grade='8';render()`);
    nav=f.el('nav').innerHTML;assert(!nav.includes('class="admin-nav"'));
    assert(!f.el('mobileNavLinks').innerHTML.includes('class="admin-nav"'));
    for(const page of ['students','teachers','users','database']) {
      assert(!nav.includes(`navTo('${page}')`));
      f.run(`navTo('${page}')`);assert.equal(f.run('ui.page'),'dashboard');
    }
  }
  f.run(`auth.assignment={role:'admin',roles:['admin']};setRolePreview('gvcn','8C3')`);
  assert(!f.el('nav').innerHTML.includes('class="admin-nav"'));
  f.run(`setRolePreview('')`);assert(f.el('nav').innerHTML.includes('class="admin-nav"'));
});
test('M02 shows a locale-independent 24-hour clock and rejects AM/PM or out-of-range hours',async()=>{
  const f=frontend();await f.login();
  f.run(`cls().students=[{id:'S1',name:'Student',code:''}];openWorkEntry('m02','S1')`);
  assert.match(f.el('modalBody').innerHTML,/type="text" name="actualTime"/);
  assert(!f.el('modalBody').innerHTML.includes('type="datetime-local"'));
  f.ctx.input={...completeMeeting,profileId:'',actualDateTime:'2026-11-18T09:55',actualDate:'2026-11-18',actualTime:'15:00',actualLocation:'Phòng 6A1'};
  f.run('saveEditorDraft(input);openWorkEntry("m02","S1")');
  assert.match(f.el('modalBody').innerHTML,/name="actualTime" value="15:00"/);
  for(const value of ['24:00','15:60','03:00 PM']) {
    f.ctx.input.actualTime=value;
    await f.run('submitForm({preventDefault(){},currentTarget:input})');
    assert.equal(f.run('mdata().meetings.length'),0);
  }
  f.ctx.input.actualTime='15:00';await f.run('submitForm({preventDefault(){},currentTarget:input})');
  assert.equal(f.run('mdata().meetings[0].actualDateTime'),'2026-11-18T15:00');
  assert.equal(f.run('mdata().meetings[0].actual'),'18/11/2026 15:00 · Phòng 6A1');
  for(const value of ['00:00','23:59']) {
    f.run(`openWorkEntry('m02','S1')`);f.ctx.input.actualTime=value;
    await f.run('submitForm({preventDefault(){},currentTarget:input})');
    assert.equal(f.run('mdata().meetings.at(-1).actualDateTime'),'2026-11-18T'+value);
  }
});
test('requests wait for complete JSON without an artificial delay before the next request',async()=>{
  const f=frontend({api:createService(memoryDatabase())});await f.login();
  const cooldowns=[];f.ctx.setTimeout=(fn,ms)=>{if(ms===2000)cooldowns.push(fn);return 1;};
  let finishBody,finishSecond,fetches=0;
  const body=new Promise(resolve=>{finishBody=resolve;}),secondBody=new Promise(resolve=>{finishSecond=resolve;});
  f.ctx.fetch=async()=>({ok:true,status:200,json:++fetches===1?()=>body:()=>secondBody});
  const first=f.run('databaseRequest("/first")'),second=f.run('databaseRequest("/second")');
  await new Promise(setImmediate);
  assert.equal(fetches,1);assert.equal(cooldowns.length,0);assert(f.el('requestOverlay').open);
  finishBody({first:true});await new Promise(setImmediate);
  assert.equal(cooldowns.length,0);assert.deepEqual(await first,{first:true});
  assert.equal(fetches,2);assert(f.el('requestOverlay').open);
  finishSecond({second:true});assert.deepEqual(await second,{second:true});
  assert(!f.el('requestOverlay').open);assert.equal(f.run('pageLoading.pending.size'),0);
  assert.equal(f.el('requestProgress').value,100);
});

test('a failed request releases loading and does not prevent the queued request from completing',async()=>{
  const f=frontend({api:createService(memoryDatabase())});await f.login();let requests=0;
  f.ctx.fetch=async()=>++requests===1?{ok:false,status:500,json:async()=>({error:'Server failed'})}:{ok:true,status:200,json:async()=>({ok:true})};
  const failed=f.run('databaseRequest("/first")'),next=f.run('databaseRequest("/second")');
  await assert.rejects(failed,/Server failed/);assert.deepEqual(await next,{ok:true});
  assert.equal(requests,2);assert(!f.el('requestOverlay').open);
});

test('changing session while reading a response cancels old queued requests without reporting success',async()=>{
  const f=frontend({api:createService(memoryDatabase())});await f.login();
  let requests=0,finishBody;
  const body=new Promise(resolve=>{finishBody=resolve;});
  f.ctx.fetch=async()=>{requests++;return {ok:true,status:200,json:()=>body};};
  const first=f.run('databaseRequest("/old")'),queued=f.run('databaseRequest("/queued")');
  const firstRejected=assert.rejects(first,/Phiên làm việc đã thay đổi/),queuedRejected=assert.rejects(queued,/Phiên làm việc đã thay đổi/);
  await new Promise(setImmediate);assert.equal(requests,1);
  f.run('lockUi()');finishBody({old:true});await Promise.all([firstRejected,queuedRejected]);
  assert.equal(requests,1);assert(!f.el('requestOverlay').open);
  assert.notEqual(f.el('requestProgress').value,100);
});
const rememberedAccount={username:admin.email,homeAccountId:'remembered-admin',tenantId:'22215a7f-b9e3-4b53-bd27-3a317311e6ca',idTokenClaims:{oid:admin.oid}};
async function restoreMicrosoft(f,{fresh=false,account=rememberedAccount}={}) {
  f.ctx.cachedAccount=account;
  f.run(`makeMsalClient=async()=>({handleRedirectPromise:async()=>(${fresh?'{account:cachedAccount}':'null'}),
    getAllAccounts:()=>[cachedAccount],setActiveAccount(account){this.active=account;},
    acquireTokenSilent:async()=>({idToken:'SYNTHETIC-RESTORED-TOKEN'})})`);
  await f.run('initializeMsLogin()');
}

test('verified Microsoft login is restored after reload for 30 days, but expired memory does not unlock the app',async()=>{
  const api=createService(memoryDatabase()),memory=new Map(),first=frontend({api,memory});
  await restoreMicrosoft(first,{fresh:true});assert(first.bodyClasses.has('auth-ready'));
  const key=first.run('LOGIN_REMEMBER_KEY'),saved=JSON.parse(memory.get(key));
  assert.deepEqual(Object.keys(saved).sort(),['accountId','email','expiresAt']);
  assert(saved.expiresAt>Date.now()+29*86400000);
  const second=frontend({api,memory});await restoreMicrosoft(second);
  assert(second.bodyClasses.has('auth-ready'));assert.equal(second.run('auth.client.active.homeAccountId'),'remembered-admin');
  assert.equal(JSON.parse(memory.get(key)).expiresAt,saved.expiresAt);
  memory.set(key,JSON.stringify({...saved,expiresAt:Date.now()-1}));
  const expired=frontend({api,memory});await restoreMicrosoft(expired);
  assert(!expired.bodyClasses.has('auth-ready'));assert.equal(expired.run('auth.account'),null);
});

test('logout clears remembering through MSAL, preserves work data and prevents cached sign-in on reload',async()=>{
  const api=createService(memoryDatabase()),memory=new Map(),f=frontend({api,memory});await restoreMicrosoft(f,{fresh:true});
  memory.set('VA_GVCN_MSAL_PROTOTYPE_DATA_V1','Keep original data');memory.set('VA_GVCN_FORM_DRAFT_V1_TEST','Keep draft');
  let logoutRequest;
  f.ctx.logoutCall=async request=>{logoutRequest=request;};
  f.run('auth.client.logoutRedirect=logoutCall');await f.run('logoutMicrosoft()');
  assert.equal(logoutRequest.account,undefined);assert.equal(logoutRequest.postLogoutRedirectUri,'http://127.0.0.1:5500/index.html');
  assert(!memory.has(f.run('LOGIN_REMEMBER_KEY')));assert(memory.has(f.run('LOGIN_SIGNED_OUT_KEY')));
  assert.equal(memory.get('VA_GVCN_MSAL_PROTOTYPE_DATA_V1'),'Keep original data');
  assert.equal(memory.get('VA_GVCN_FORM_DRAFT_V1_TEST'),'Keep draft');assert(!f.bodyClasses.has('auth-ready'));
  const next=frontend({api,memory});await restoreMicrosoft(next);assert(!next.bodyClasses.has('auth-ready'));
  await restoreMicrosoft(next,{fresh:true});assert(next.bodyClasses.has('auth-ready'));
  assert(!memory.has(next.run('LOGIN_SIGNED_OUT_KEY')));
});

test('logout failure and cross-tab logout still lock the UI and prevent remembered restoration',async()=>{
  const api=createService(memoryDatabase()),memory=new Map(),f=frontend({api,memory});await restoreMicrosoft(f,{fresh:true});
  f.run(`auth.client.logoutRedirect=async()=>{throw Error('Offline')}`);await f.run('logoutMicrosoft()');
  assert.equal(f.run('auth.account'),null);assert(memory.has(f.run('LOGIN_SIGNED_OUT_KEY')));
  const next=frontend({api,memory});await restoreMicrosoft(next);assert(!next.bodyClasses.has('auth-ready'));
  await restoreMicrosoft(next,{fresh:true});assert(next.bodyClasses.has('auth-ready'));
  next.run(`handleMicrosoftLogoutStorage({key:LOGIN_SIGNED_OUT_KEY,newValue:'logout'})`);
  assert.equal(next.run('auth.account'),null);assert(!next.bodyClasses.has('auth-ready'));
});

test('missing or expired ID tokens are silently renewed and empty bearer tokens never reach the API',async()=>{
  const api=createService(memoryDatabase()),f=frontend({api});await f.login();
  for(const first of [{idToken:''},{idToken:'expired',idTokenClaims:{exp:1}}]) {
    const requests=[];f.ctx.tokenCall=async request=>{requests.push(request);return requests.length===1?first:{idToken:'renewed'};};
    f.run('auth.client.acquireTokenSilent=tokenCall');assert.equal(await f.run('acquireMicrosoftIdToken()'),'renewed');
    assert.equal(requests.length,2);assert.equal(requests[1].forceRefresh,true);
  }
  let fetches=0;f.ctx.fetch=async()=>{fetches++;throw Error('Should not fetch');};
  f.run(`auth.client.acquireTokenSilent=async()=>({idToken:''})`);
  await assert.rejects(f.run('databaseRequest("/bootstrap")'),e=>e.status===401);assert.equal(fetches,0);
});

test('API timeout can cancel waiting for a stalled Microsoft token without sending a request',async()=>{
  const f=frontend();await f.login();let fetches=0;
  f.ctx.fetch=async()=>{fetches++;return {status:200};};
  const controller=new AbortController();f.ctx.testSignal=controller.signal;
  f.run('auth.client.acquireTokenSilent=()=>new Promise(()=>{})');
  const request=f.run(`fetchMicrosoftApi('/bootstrap',{signal:testSignal})`);
  controller.abort();await assert.rejects(request,error=>error.name==='AbortError');
  assert.equal(fetches,0);assert(f.run('!!auth.account'));
});

test('API 401 refreshes token once and retries identical save body; repeated 401 and 403 are not looped',async()=>{
  const f=frontend();await f.login();const tokens=[],calls=[];
  f.ctx.tokenCall=async options=>{tokens.push(options);return {idToken:options.forceRefresh?'FRESH':'CACHED'};};
  f.run('auth.client.acquireTokenSilent=tokenCall');
  f.ctx.fetch=async(url,options)=>{calls.push(options);return {status:calls.length===1?401:200,ok:calls.length!==1,json:async()=>({saved:true})};};
  await f.run(`databaseRequest('/classes/6A1','PUT',{revision:7,classData:{students:[]}})`);
  assert.equal(calls.length,2);assert.equal(calls[0].body,calls[1].body);
  assert.equal(calls[0].headers.Authorization,'Bearer CACHED');assert.equal(calls[1].headers.Authorization,'Bearer FRESH');
  assert.equal(tokens[1].forceRefresh,true);
  calls.length=0;
  f.ctx.fetch=async()=>{calls.push(1);return {status:401,ok:false,json:async()=>({error:'Expired'})};};
  await assert.rejects(f.run(`databaseRequest('/bootstrap')`),e=>e.status===401);assert.equal(calls.length,2);
  calls.length=0;
  f.ctx.fetch=async()=>{calls.push(1);return {status:403,ok:false,json:async()=>({error:'Forbidden'})};};
  await assert.rejects(f.run(`databaseRequest('/bootstrap')`),e=>e.status===403);assert.equal(calls.length,1);
});

test('opening data retries a transient read once but never replays an uncertain write',async()=>{
  const f=frontend();await f.login();let calls=0;
  f.ctx.fetch=async()=>{calls++;return {status:calls===1?503:200,ok:calls!==1,json:async()=>({ok:true})};};
  await f.run(`databaseRequest('/bootstrap')`);assert.equal(calls,2);
  calls=0;f.ctx.fetch=async()=>{calls++;return {status:503,ok:false,json:async()=>({error:'Temporary'})};};
  await assert.rejects(f.run(`databaseRequest('/bootstrap')`),e=>e.status===503);assert.equal(calls,2);
  calls=0;
  await assert.rejects(f.run(`databaseRequest('/classes/6A1','PUT',{revision:1})`),e=>e.status===503);assert.equal(calls,1);
});

test('concurrent photo and data requests share forced renewal after 401',async()=>{
  const f=frontend();await f.login();let forced=0,release,entered;
  const started=new Promise(resolve=>entered=resolve),gate=new Promise(resolve=>release=resolve);
  f.ctx.tokenCall=async options=>{if(options.forceRefresh){forced++;entered();await gate;return {idToken:'FRESH'};}return {idToken:'CACHED'};};
  f.run('auth.client.acquireTokenSilent=tokenCall');
  f.ctx.fetch=async(url,options)=>({status:options.headers.Authorization==='Bearer FRESH'?200:401,ok:options.headers.Authorization==='Bearer FRESH',json:async()=>({ok:true})});
  const both=f.run(`Promise.all([databaseRequest('/calendar'),evidenceApi('/evidence/6A1/status')])`);
  await started;await new Promise(resolve=>setImmediate(resolve));release();await both;
  assert.equal(forced,1);
});

test('expired session cleanup preserves editor draft and unsynced class data',async()=>{
  const f=frontend();await f.login();f.run(`cls().students=[{id:'S1',name:'Student'}];openModal('m02');cloud.ready=true;cloud.pending.add(ui.classId);`);
  f.el('entryForm').concern='Unsubmitted text';
  const draft=f.run('editorDraftKey()'),pending=f.run('cloudCacheKey()+"_PENDING"');
  f.run('lockUi()');
  assert.equal(JSON.parse(f.memory.get(draft)).fields.concern,'Unsubmitted text');
  assert.equal(JSON.parse(f.memory.get(pending)).classes['6A1'].data.students[0].id,'S1');
  assert.equal(f.run('auth.account'),null);
});

test('switching session during an unauthorized API response cannot refresh or retry as another account',async()=>{
  const f=frontend();await f.login();let calls=0;
  f.ctx.fetch=async()=>{calls++;f.run('cloud.epoch++');return {status:401,ok:false,json:async()=>({error:'Expired'})};};
  await assert.rejects(f.run(`databaseRequest('/bootstrap')`),/Phiên làm việc đã thay đổi/);
  assert.equal(calls,1);
});

test('automatic reauthentication is limited to one redirect and does not bypass explicit logout',async()=>{
  const f=frontend();await f.login();let redirects=0;
  f.ctx.redirectCall=async()=>{redirects++;};f.run('auth.client.acquireTokenRedirect=redirectCall');
  assert.equal(await f.run('recoverMicrosoftSession(auth.account)'),true);
  assert.equal(await f.run('recoverMicrosoftSession(auth.account)'),false);assert.equal(redirects,1);
  f.memory.delete(f.run('LOGIN_REAUTH_KEY'));f.memory.set(f.run('LOGIN_SIGNED_OUT_KEY'),'signed-out');
  assert.equal(await f.run('recoverMicrosoftSession(auth.account)'),false);assert.equal(redirects,1);
});
test('M02 prefills planned date and classroom, stores independent goal deadlines and preserves BGH progress semantics',async()=>{
  const api=createService(memoryDatabase()),f=frontend({api});await f.login();
  f.run(`ui.classId='8C3';ui.grade='8';cls().students=[{id:'S1',name:'Student',code:''}];
    mdata().schedule.S1={date:'2026-11-18',session:'morning',topics:['Vở ghi'],goal:'Vở ghi',planTime:'18/11/2026 · Sáng 9:55–10:15'};save()`);
  await f.run('flushCloud()');f.run(`openScheduledMeeting('S1','legacy-S1')`);
  assert.match(f.el('modalBody').innerHTML,/name="actualDateTime" value="2026-11-18T09:55"/);
  assert.match(f.el('modalBody').innerHTML,/name="actualLocation" value="Phòng 8C3"/);
  assert(!f.el('modalBody').innerHTML.includes('<select name="progressEvidence"'));
  for(const label of ['Chưa đủ căn cứ','Có tiến bộ','Chưa tiến bộ','Chưa đủ điều kiện so sánh'])assert(f.el('modalBody').innerHTML.includes(label));
  f.ctx.newMeeting={...completeMeeting,profileId:'',progressEvidence:'Có',actualDateTime:'2026-11-18T10:00',actualLocation:'Phòng tư vấn',
    goal1:'Nộp bài đúng hạn',goalAmount1:'2',goalUnit1:'day',goal2:'Chủ động hỏi bài',goalAmount2:'1',goalUnit2:'week',goal3:''};
  await f.run('submitForm({preventDefault(){},currentTarget:newMeeting})');await f.run('flushCloud()');
  const boot=await api.bootstrap(admin),c=boot.classes['8C3'],r=c.months['T11/2026'].meetings[0];
  assert.equal(r.actual,'18/11/2026 10:00 · Phòng tư vấn');
  assert.deepEqual(r.goals,[{position:1,text:'Nộp bài đúng hạn',amount:2,unit:'day'},{position:2,text:'Chủ động hỏi bài',amount:1,unit:'week'}]);
  assert.equal(r.goal,'1. Nộp bài đúng hạn (2 ngày)\n2. Chủ động hỏi bài (1 tuần)');
  assert.equal(summary(c,'T11/2026').improved,1);assert.equal(summary(c,'T11/2026').meetings,1);
  f.ctx.recordId=r.id;f.run('openModal("m02",recordId)');
  assert.match(f.el('modalBody').innerHTML,/name="actualDateTime" value="2026-11-18T10:00"/);
  assert(f.el('modalBody').innerHTML.includes('Nộp bài đúng hạn'));
  const invalid=structuredClone(c);invalid.months['T11/2026'].meetings[0].goals[0].amount=0;
  await assert.rejects(api.putClass(admin,'8C3',{revision:boot.revisions['8C3'],classData:invalid}),e=>e.status===400);
  const invalidTime=structuredClone(c);invalidTime.months['T11/2026'].meetings[0].actualDateTime='2026-11-31T10:00';
  await assert.rejects(api.putClass(admin,'8C3',{revision:boot.revisions['8C3'],classData:invalidTime}),e=>e.status===400);
  for(const [value] of f.run('PROGRESS_CHOICES')) {
    f.run(`mdata().meetings[0].progressEvidence=${JSON.stringify(value)}`);
    assert.equal(f.run('summarize(cls(),ui.month).improved'),value==='Có'?1:0);
  }
});

test('M02 drafts retain split time and three goals; invalid deadlines do not create a meeting',async()=>{
  const f=frontend();await f.login();f.run(`cls().students=[{id:'S1',name:'Student',code:''}];openWorkEntry('m02','S1')`);
  f.ctx.input={...completeMeeting,profileId:'',actualDateTime:'2026-11-19T15:00',actualLocation:'Phòng 6A1',
    goal1:'Goal one',goalAmount1:'1',goalUnit1:'week',goal2:'Goal two',goalAmount2:'3',goalUnit2:'day',goal3:'Goal three',goalAmount3:'2',goalUnit3:'week'};
  f.run('saveEditorDraft(input);openWorkEntry("m02","S1")');
  assert.match(f.el('modalBody').innerHTML,/name="actualDateTime" value="2026-11-19T15:00"/);
  assert(f.el('modalBody').innerHTML.includes('Goal three'));
  f.ctx.input.goalAmount1='0';await f.run('submitForm({preventDefault(){},currentTarget:input})');
  assert.equal(f.run('mdata().meetings.length'),0);assert(f.el('editor').open);
  f.ctx.input.goalAmount1='1';await f.run('submitForm({preventDefault(){},currentTarget:input})');
  assert.equal(f.run('mdata().meetings[0].goals.length'),3);
});

test('editing untouched legacy M02 time and goal preserves original text without inventing deadlines',async()=>{
  const f=frontend();await f.login();
  f.run(`cls().students=[{id:'S1',name:'Student',code:''}];mdata().meetings=[{id:'OLD',studentId:'S1',actual:'Thứ 4 tuần 2 · Phòng cũ',goal:'Mục tiêu cũ chưa ghi thời hạn'}];openModal('m02','OLD')`);
  const values=JSON.parse(f.run('JSON.stringify(meetingEditorValues(lookup("m02","OLD")))'));
  f.ctx.input={...completeMeeting,profileId:'',actual:'Thứ 4 tuần 2 · Phòng cũ',goal:'Mục tiêu cũ chưa ghi thời hạn',...values};
  await f.run('submitForm({preventDefault(){},currentTarget:input})');
  assert.equal(f.run('mdata().meetings[0].actual'),'Thứ 4 tuần 2 · Phòng cũ');
  assert.equal(f.run('mdata().meetings[0].goal'),'Mục tiêu cũ chưa ghi thời hạn');
  assert.equal(f.run('mdata().meetings[0].goals'),undefined);
});
test('automatic scheduling follows roster order, weekdays and grade-12 Saturday mornings',async()=>{
  const f=frontend();await f.login();
  f.run(`ui.month='T02/2027';cls().students=Array.from({length:20},(_,i)=>({id:'S'+i,name:'Student '+i,code:''}));`);
  const before=f.run('JSON.stringify(cls())');
  f.run('globalThis.autoResult=buildAutomaticSchedule()');
  assert.equal(f.run('JSON.stringify(cls())'),before);
  assert.equal(f.run('autoResult.added'),40);
  const ordered=JSON.parse(f.run('JSON.stringify(monthlyAppointments(autoResult.classData,ui.month))'));
  assert.deepEqual(ordered.slice(0,3).map(a=>[a.studentId,a.date,a.session]),[['S0','2027-02-01','morning'],['S1','2027-02-01','afternoon'],['S2','2027-02-02','morning']]);
  assert(f.run(`autoResult.classData.students.every(s=>studentAppointments(autoResult.classData,ui.month,s.id).length===2)`));
  assert.equal(f.run('buildAutomaticSchedule(autoResult.classData,ui.month).added'),0);
  f.run(`ui.classId='12C1';ui.grade='12';cls().students=Array.from({length:20},(_,i)=>({id:'S'+i,name:'Student '+i,code:''}));globalThis.auto12=buildAutomaticSchedule()`);
  assert.equal(f.run('auto12.added'),44);
  const saturday=JSON.parse(f.run(`JSON.stringify(monthlyAppointments(auto12.classData,ui.month).filter(a=>new Date(a.date+'T12:00:00').getDay()===6))`));
  assert.equal(saturday.length,4);assert(saturday.every(a=>a.session==='morning'));
  assert(f.run(`monthlyAppointments(auto12.classData,ui.month).every(a=>new Date(a.date+'T12:00:00').getDay()!==0)`));
  f.run(`cls().students=cls().students.slice(0,8);globalThis.small=buildAutomaticSchedule()`);
  assert.equal(f.run('small.added'),44);
  assert(f.run(`small.classData.students.every(s=>studentAppointments(small.classData,ui.month,s.id).length>3)`));
});

test('manual appointments allow more than three visits and reject a second same-day visit',async()=>{
  const f=frontend();await f.login();f.run(`cls().students=[{id:'S1',name:'Student',code:''}]`);
  for(const date of ['2026-11-18','2026-11-19','2026-11-20']) {
    f.run(`openStudentAppointment('S1')`);
    f.ctx.appointment={date,session:'morning',topics:['Vở ghi'],note:date};
    await f.run('submitForm({preventDefault(){},currentTarget:appointment})');
  }
  assert.equal(f.run(`studentAppointments(cls(),ui.month,'S1').length`),3);
  f.run(`openStudentAppointment('S1')`);assert(f.run('ui.editing'));
  f.ctx.appointment={date:'2026-11-23',session:'morning',topics:[],note:'Fourth'};
  await f.run('submitForm({preventDefault(){},currentTarget:appointment})');
  assert.equal(f.run(`studentAppointments(cls(),ui.month,'S1').length`),4);
  const first=f.run(`studentAppointments(cls(),ui.month,'S1')[0].id`);
  f.ctx.firstAppointmentId=first;f.run(`openStudentAppointment('S1',firstAppointmentId)`);
  f.ctx.appointment={date:'2026-11-19',session:'afternoon',topics:[],note:'Conflict'};
  await f.run('submitForm({preventDefault(){},currentTarget:appointment})');
  assert(f.alerts.some(x=>x.includes('hai học sinh khác nhau')));
  assert.equal(f.run(`studentAppointments(cls(),ui.month,'S1')[0].date`),'2026-11-18');
});

test('automatic scheduling preserves existing appointments and warns when two visits per student cannot fit',async()=>{
  const api=createService(memoryDatabase()),f=frontend({api});await f.login();
  f.run(`ui.month='T02/2027';cls().students=Array.from({length:35},(_,i)=>({id:'S'+i,name:'Student '+i,code:''}));
    mdata().schedule.S0={date:'2027-02-02',session:'morning',planTime:'02/02/2027 · Sáng 9:55–10:15',goal:'Existing goal',note:'Keep me'};save()`);
  await f.run('flushCloud()');
  const original=f.run('JSON.stringify(mdata().schedule.S0)');let message='';
  f.ctx.confirm=text=>{message=text;return false;};await f.run('autoScheduleMonth()');
  assert.match(message,/^Xếp thêm \d+ lịch dự kiến\?$/);
  assert(!f.el('requestOverlay').open);
  assert.equal(f.run('JSON.stringify(mdata().schedule.S0)'),original);
  f.ctx.confirm=()=>true;await f.run('autoScheduleMonth()');await f.run('flushCloud()');
  const existing=f.run(`studentAppointments(cls(),ui.month,'S0').find(a=>a.id==='legacy-S0')`);
  assert.equal(existing.goal,'Existing goal');assert.equal(existing.note,'Keep me');
  assert.equal(f.run('monthlyAppointments().length'),40);
  assert.equal(f.run('summarize(cls(),ui.month).meetings'),0);
  const before=f.run('JSON.stringify(mdata())');await f.run('autoScheduleMonth()');
  assert.equal(f.run('JSON.stringify(mdata())'),before);
});

test('auto appointments appear in M02 without actual counts; confirmation links exactly one real meeting',async()=>{
  const api=createService(memoryDatabase()),f=frontend({api});await f.login();
  await f.run(`cls().students=[{id:'S1',name:'Student 1',code:''},{id:'S2',name:'Student 2',code:''}];autoScheduleMonth()`);
  await f.run('flushCloud()');
  assert.equal(f.run('monthlyAppointments().length'),42);
  assert.equal(f.run('summarize(cls(),ui.month).meetings'),0);
  f.run(`navTo('m02')`);assert(f.el('view').innerHTML.includes('Lịch gặp dự kiến từ Mẫu 1'));
  const appointmentId=f.run(`studentAppointments(cls(),ui.month,'S1')[0].id`);
  f.ctx.appointmentId=appointmentId;
  f.run(`openScheduledMeeting('S1',appointmentId)`);
  f.ctx.completed={...completeMeeting,profileId:'',actual:'2026-11-02 · Lớp'};
  await f.run('submitForm({preventDefault(){},currentTarget:completed})');
  await f.run('flushCloud()');
  const c=(await api.bootstrap(admin)).classes['6A1'];
  assert.equal(c.months['T11/2026'].meetings.length,1);
  assert.equal(c.months['T11/2026'].meetings[0].appointmentId,appointmentId);
  assert.equal(summary(c,'T11/2026').met,1);assert.equal(summary(c,'T11/2026').connections,0);
  f.run(`openScheduledMeeting('S1',appointmentId)`);
  await f.run('submitForm({preventDefault(){},currentTarget:completed})');
  assert.equal(f.run('mdata().meetings.length'),1);
  assert.equal((f.run('renderPendingMeetings(cls(),mdata())').match(/Ghi nhận đã gặp/g)||[]).length,41);
});
test('M01 deletes only the edited appointment and persists remaining visits without changing actual meetings',async()=>{
  const api=createService(memoryDatabase()),f=frontend({api});await f.login();
  await f.run(`(async()=>{cls().students=[{id:'S1',name:'Student 1',code:''},{id:'S2',name:'Student 2',code:''}];await autoScheduleMonth();await flushCloud();})()`);
  const before=JSON.parse(f.run('JSON.stringify(mdata())'));
  const visits=before.schedule.S1.appointments;
  f.ctx.appointmentId=visits[1].id;
  f.run(`openStudentAppointment('S1',appointmentId)`);
  assert.equal(f.el('deleteAppointmentButton').textContent,'Xóa lịch lần 2');
  assert(!f.run('renderM01()').includes('removeAppointment('));
  await f.run('removeEditedAppointment();');await f.run('flushCloud()');
  assert.equal(f.run('ui.editing'),null);assert.equal(f.el('editor').open,false);
  const after=(await api.bootstrap(admin)).classes['6A1'].months['T11/2026'];
  assert.deepEqual(after.schedule.S1.appointments,visits.filter(a=>a.id!==visits[1].id));
  assert.deepEqual(after.schedule.S2,before.schedule.S2);
  assert.deepEqual(after.meetings,before.meetings);
  assert.equal(after.schedule.S1.planTime,after.schedule.S1.appointments.map(a=>a.planTime).join('\n'));
  for(const a of after.schedule.S1.appointments){
    f.ctx.appointmentId=a.id;
    f.run(`openStudentAppointment('S1',appointmentId)`);await f.run('removeEditedAppointment()');await f.run('flushCloud()');
  }
  assert.equal(f.run(`studentAppointments(cls(),ui.month,'S1').length`),0);
  assert.equal((await api.bootstrap(admin)).classes['6A1'].months['T11/2026'].schedule.S1.planTime,'');
});

test('M01 cancellation, storage failure, changed context and actual links protect appointment data',async()=>{
  const f=frontend();await f.login();
  await f.run(`cls().students=[{id:'S1',name:'Student 1',code:''}];autoScheduleMonth()`);
  const original=f.run('JSON.stringify(mdata())');
  f.run(`globalThis.target=studentAppointments(cls(),ui.month,'S1')[1].id;openStudentAppointment('S1',target)`);
  f.ctx.confirm=()=>false;await f.run('removeEditedAppointment()');
  assert.equal(f.run('JSON.stringify(mdata())'),original);assert(f.el('editor').open);
  f.ctx.confirm=()=>true;
  f.run('globalThis.originalSave=save;save=()=>false');await f.run('removeEditedAppointment()');
  assert.equal(f.run('JSON.stringify(mdata())'),original);assert(f.el('editor').open);
  f.run(`save=originalSave;mdata().meetings.push({id:'R1',studentId:'S1',appointmentId:target});globalThis.originalHasRole=hasAppRole;hasAppRole=role=>role==='admin'?false:role==='gvcn';auth.assignment.classId=ui.classId;openStudentAppointment('S1',target)`);
  assert.equal(f.el('deleteAppointmentButton').hidden,true);
  await f.run('removeEditedAppointment()');assert.equal(f.run(`studentAppointments(cls(),ui.month,'S1').length`),21);
  assert(f.alerts.some(s=>s.includes('không thể xóa')));
  f.run(`hasAppRole=originalHasRole;mdata().meetings=[];openStudentAppointment('S1',target)`);
  f.ctx.confirm=()=>{f.run(`ui.month='T12/2026'`);return true;};
  await f.run('removeEditedAppointment()');
  assert.equal(f.run(`studentAppointments(cls(),'T11/2026','S1').length`),21);
});

test('Admin edits locked reports in any class and deletes linked schedules without deleting actual meetings',async()=>{
  const api=createService(memoryDatabase()),f=frontend({api});await f.login();
  f.run(`ui.classId='8C3';cls().students=[{id:'S1',name:'Student',code:''}];mdata().schedule.S1={appointments:[{id:'A1',date:'2026-11-02',session:'morning',planTime:'02/11/2026 · Sáng 9:55–10:15'}]};
    mdata().meetings=[{id:'R1',studentId:'S1',appointmentId:'A1'}];mdata().approval.state='approved';`);
  assert.equal(f.run('editable()'),true);
  f.run(`openStudentAppointment('S1','A1')`);assert.equal(f.el('deleteAppointmentButton').hidden,false);
  await f.run('removeEditedAppointment()');
  assert.equal(f.run('mdata().meetings.length'),1);assert.equal(f.run('mdata().meetings[0].appointmentId'),undefined);
  assert.equal(f.run(`studentAppointments(cls(),ui.month,'S1').length`),0);
  assert.equal(f.run(`mdata().approval.state`),'approved');
});

test('M01 uses the real monthly calendar and click choices, preserving legacy data and draft topics',async()=>{
  const f=frontend();await f.login();
  f.run(`cls().students=[{id:'S1',name:'Student',code:''},{id:'S2',name:'Other',code:''}];
    mdata().schedule.S1={priority:true,goal:'Mục tiêu cũ',status:'Hẹn lại',planTime:'Tuần 3',note:'Ghi chú cũ'};
    openModal('m01','S1')`);
  assert(!f.el('modalBody').innerHTML.includes('<select'));
  assert.equal(f.run(`scheduleMonthDates('T11/2026').length`),30);
  assert.equal(f.run(`scheduleMonthDates('T02/2027').length`),28);
  assert.equal(f.run(`scheduleMonthDates('T10/2026').length`),31);
  assert.equal((f.el('modalBody').innerHTML.match(/class="calendar-day"/g)||[]).length,30);
  f.ctx.appointment={date:'2026-11-18',session:'morning',topics:['Vở ghi','Học sinh chia sẻ'],note:'Ghi chú mới'};
  f.run('saveEditorDraft(appointment)');f.run(`openModal('m01','S1')`);
  assert.deepEqual(JSON.parse(f.run('JSON.stringify(ui.editing.schedule.topics)')),['Vở ghi','Học sinh chia sẻ']);
  await f.run('submitForm({preventDefault(){},currentTarget:appointment})');
  assert.equal(f.run('mdata().schedule.S1.priority'),true);
  assert.equal(f.run('mdata().schedule.S1.status'),'Hẹn lại');
  assert.equal(f.run('mdata().schedule.S1.goal'),'Mục tiêu cũ · Vở ghi · Học sinh chia sẻ');
  assert.equal(f.run('mdata().schedule.S1.planTime'),'18/11/2026 · Sáng 9:55–10:15');
  assert.equal(f.run('summarize(cls(),ui.month).met'),0);
  assert.equal(f.run('summarize(cls(),ui.month).planned'),1);
  f.run(`openModal('m01','S2')`);
  await f.run('submitForm({preventDefault(){},currentTarget:appointment})');
  assert.equal(f.run('mdata().schedule.S2'),undefined);
  assert(f.alerts.some(x=>x.includes('đã hẹn')));
});
const completeMeeting={studentId:'S1',actual:'2026-11-10 · Phòng học',concern:'Học tập',participation:'Chủ động',
  progressEvidence:'Chưa đủ căn cứ',goal:'Mục tiêu',action:'Rà soát tuần sau',needsCoop:'Không',cooperation:'Chưa cần',
  evidence:'EV01',profileId:'P1',profileProgress:'Đã xác định khó khăn',profileNext:'2026-11-20'};

test('monthly work and original editor produce identical BGH totals and validation results',async()=>{
  const results=[];
  for(const quick of [false,true]) {
    const api=createService(memoryDatabase()),f=frontend({api});await f.login();
    f.run(`cls().students=[{id:'S1',name:'Student',code:'HS01'}];
      cls().profiles=[{id:'P1',studentId:'S1',code:'P01',startMonth:ui.month,strength:'A',concern:'B',goal:'C'}];
      mdata().schedule.S1={goal:'Mục tiêu',planTime:'2026-11-10'};save()`);
    await f.run('flushCloud()');
    const originalSummary=f.run('JSON.stringify(summarize(cls(),ui.month))');
    f.run(`navTo('work')`);
    assert.equal(f.run('ui.page'),'m02');assert(f.el('view').innerHTML.includes('Sổ ghi lượt gặp thực tế'));
    if(quick) f.run(`openWorkEntry('m02','S1')`);else f.run(`openModal('m02')`);
    assert.equal(f.run('JSON.stringify(summarize(cls(),ui.month))'),originalSummary);
    f.ctx.meetingInput=completeMeeting;
    await f.run('submitForm({preventDefault(){},currentTarget:meetingInput})');
    await f.run('flushCloud()');
    const boot=await api.bootstrap(admin),c=boot.classes['6A1'];
    assert.equal(c.months['T11/2026'].meetings.length,1);
    assert.equal(c.months['T11/2026'].connections.length,0);
    assert(!f.run('renderM01().includes("/3 lịch")'));
    assert(f.run('renderM05().includes("1 lượt")'));
    results.push({totals:summary(c,'T11/2026'),checks:validateReport(c,'T11/2026')});
    await api.saveUserRoles(admin,{email:'bgh@vietanhschool.edu.vn',name:'BGH',roles:['bgh'],active:true});
    const bgh=await api.bootstrap({email:'bgh@vietanhschool.edu.vn',oid:'bgh-oid',name:'BGH'});
    assert.deepEqual(bgh.summaries['6A1']['T11/2026'],results.at(-1).totals);
    await f.run('submitForm({preventDefault(){},currentTarget:meetingInput})');
    assert.equal(f.run('mdata().meetings.length'),1);
  }
  assert.deepEqual(results[0],results[1]);
  assert.equal(results[1].totals.profileSessions,1);
  assert.equal(results[1].totals.meetings,1);
  assert.equal(results[1].totals.improved,0);
});

test('continuing a plan requires review, preserves history and never copies completion',async()=>{
  const api=createService(memoryDatabase()),f=frontend({api});await f.login();
  f.run(`cls().students=[{id:'S1',name:'Student',code:''}];
    mdata(cls(),'T10/2026').plans=[{id:'OLD',studentId:'S1',need:'N',goal:'G',action:'A',deadline:'2026-10-20',cooperation:'C',assessment:'E',result:'Đạt một phần'},
      {id:'DONE',studentId:'S1',need:'N',goal:'Done',action:'A',deadline:'2026-10-20',cooperation:'C',assessment:'E',result:'Đạt'}];save()`);
  await f.run('flushCloud()');
  const old=f.run(`JSON.stringify(mdata(cls(),'T10/2026'))`);
  assert.equal(f.run('previousMonthPlans().length'),1);
  f.run(`continueWorkPlan('OLD')`);
  assert.match(f.el('modalBody').innerHTML, /name="deadline"[^>]*value=""/);
  assert.equal(f.run('mdata().plans.length'),0);
  await f.run(`submitForm({preventDefault(){},currentTarget:{studentId:'S1',need:'N',goal:'G',action:'A',deadline:'2026-11-20',cooperation:'C',assessment:'E',result:'Chưa chốt'}})`);
  await f.run('flushCloud()');
  assert.equal(f.run('previousMonthPlans().length'),0);
  assert.equal(f.run('summarize(cls(),ui.month).supportDone'),0);
  assert.equal(f.run('summarize(cls(),ui.month).supportPrev'),0);
  assert.equal(f.run('summarize(cls(),ui.month).meetings'),0);
  assert.equal(f.run(`JSON.stringify(mdata(cls(),'T10/2026'))`),old);
  const plan=f.run('mdata().plans[0]');assert.equal(plan.sourcePlanId,'OLD');
  f.run(`openModal('plans','',{sourceMonth:'T10/2026',sourcePlanId:'OLD'})`);
  await f.run(`submitForm({preventDefault(){},currentTarget:{studentId:'S1'}})`);
  assert.equal(f.run('mdata().plans.length'),1);
});

test('unsubmitted drafts survive reload without entering reports and cannot cross months or classes',async()=>{
  const memory=new Map(),f=frontend({memory});await f.login();
  f.run(`cls().students=[{id:'S1',name:'Student',code:''}];save();openWorkEntry('m02','S1')`);
  f.ctx.draftInput={...completeMeeting,profileId:'',concern:'Unsubmitted concern'};
  f.run('saveEditorDraft(draftInput)');
  assert.equal(f.run('mdata().meetings.length'),0);
  const next=frontend({memory});await next.login();
  next.run(`openWorkEntry('m02','S1')`);
  assert(next.el('modalBody').innerHTML.includes('Unsubmitted concern'));
  assert.equal(next.run('mdata().meetings.length'),0);
  next.run(`ui.month='T12/2026';openWorkEntry('m02','S1')`);
  assert(!next.el('modalBody').innerHTML.includes('Unsubmitted concern'));
  next.run(`ui.month='T11/2026';openWorkEntry('m02','S1');ui.classId='6A2'`);
  await next.run(`submitForm({preventDefault(){},currentTarget:{studentId:'S1'}})`);
  assert.equal(next.run(`appData.classes['6A1'].months['T11/2026'].meetings.length`),0);
  assert(next.alerts.some(message=>message.includes('đã thay đổi')));
});

test('Admin and assigned GVCN can edit previously submitted months',async()=>{
  const f=frontend();await f.login();
  f.run(`cls().students=[{id:'S1',name:'Student',code:''}];setRolePreview('gvcn','6A1');navTo('work');openWorkEntry('m02','S1')`);
  assert(f.run('ui.editing'));
  assert(!f.el('view').innerHTML.includes('openWorkEntry('));
  f.run(`setRolePreview('');auth.assignment={role:'gvcn',classId:'6A1'};mdata().approval.state='submitted';navTo('work');openWorkEntry('m02','S1')`);
  assert(f.run("ui.editing"));
  assert(!f.el('view').innerHTML.includes('openWorkEntry('));
});

test('failed form persistence keeps the draft and retry does not duplicate a meeting',async()=>{
  const f=frontend();await f.login();
  f.run(`cls().students=[{id:'S1',name:'Student',code:''}];save();openWorkEntry('m02','S1')`);
  f.ctx.input={...completeMeeting,profileId:''};
  f.run('saveEditorDraft(input)');
  const key=f.run('editorDraftKey()'),setItem=f.ctx.localStorage.setItem;
  f.ctx.localStorage.setItem=()=>{throw Error('Storage full');};
  await f.run('submitForm({preventDefault(){},currentTarget:input})');
  assert.equal(f.run('mdata().meetings.length'),0);
  assert(f.el('editor').open);assert(f.memory.has(key));
  f.ctx.localStorage.setItem=setItem;
  await f.run('submitForm({preventDefault(){},currentTarget:input})');
  assert.equal(f.run('mdata().meetings.length'),1);
  assert(!f.memory.has(key));
});
test('Schedule tags show local dates, fixed and custom times without rewriting legacy plans',async()=>{
  const f=frontend();await f.login();
  const before=f.run('JSON.stringify(appData)');
  const morning=f.run("scheduleTimeTags({date:'2026-11-02',session:'morning'})");
  assert.match(morning,/datetime="2026-11-02">02\/11\/2026/);
  assert.match(morning,/schedule-tag-morning/);assert.match(morning,/09:55–10:15/);
  const other=f.run("scheduleTimeTags({date:'2026-11-18',session:'other',startTime:'11:10',endTime:'11:30'},true)");
  assert.match(other,/Giờ khác/);assert.match(other,/11:10–11:30/);assert.match(other,/Đã ghi nhận/);
  const legacy=f.run("scheduleTimeTags({planTime:'Tuần 4 <ghi chú>'})");
  assert.match(legacy,/Tuần 4 &lt;ghi chú&gt;/);assert(!legacy.includes('09:55'));
  assert.equal(f.run('JSON.stringify(appData)'),before);
});

test('schedule export picker supports Word, Excel and cancellation',async()=>{
  const f=frontend();await f.login();
  let choice=f.run("appDialog('Choose format','export')");
  assert.equal(f.el('appDialogWord').hidden,false);
  assert.equal(f.el('appDialogAccept').textContent,'Excel (.xlsx)');
  f.run("finishAppDialog('word')");assert.equal(await choice,'word');
  choice=f.run("appDialog('Choose format','export')");
  f.run('finishAppDialog(true)');assert.equal(await choice,'excel');
  choice=f.run("appDialog('Choose format','export')");
  f.run('finishAppDialog(false)');assert.equal(await choice,null);
});

test('planned schedule XLSX groups all visits per student and preserves detailed goals and notes',async()=>{
  const f=frontend();await f.login();
  f.run(`cls().students=[{id:'S1',name:'Nguyễn <An> & Bình',code:''},{id:'S2',name:'=Student',code:''},{id:'S3',name:'Not scheduled',code:''}];
    mdata().schedule.S1={appointments:[
      {id:'A2',date:'2026-11-18',session:'afternoon',planTime:'18/11/2026 · Chiều 15:00–15:20',goal:'Vở ghi',note:'Ghi chú riêng'},
      {id:'A1',date:'2026-11-02',session:'morning',planTime:'02/11/2026 · Sáng 9:55–10:15',goal:'Mục tiêu',note:''},
      {id:'A3',date:'2026-11-25',session:'morning',planTime:'25/11/2026 · Sáng 9:55–10:15',goal:'Học sinh chia sẻ',note:''}]};
    mdata().schedule.S2={planTime:'Tuần 4',goal:'Giữ nội dung cũ',note:'Legacy note'};`);
  const before=f.run('JSON.stringify(appData)');
  let exported,filename;f.ctx.downloadFile=(blob,name)=>{exported=blob;filename=name;};
  f.run("exportSchedule('excel')" );assert(exported);assert.match(filename,/Lich_gap_6A1_T11-2026.xlsx/);
  f.ctx.buffer=await exported.arrayBuffer();const files=await f.run('readZip(buffer)');
  const parse=file=>new DOMParser().parseFromString(new TextDecoder().decode(files[file]),'application/xml');
  const main=parse('xl/worksheets/sheet1.xml'),detail=parse('xl/worksheets/sheet2.xml');
  const value=(doc,addr)=>Array.from(doc.getElementsByTagName('c')).find(c=>c.getAttribute('r')===addr)?.textContent;
  assert.match(value(main,'A1'),/VỚI HỌC SINH LỚP 6A1/);assert.equal(value(main,'A2'),'Tháng 11/2026');
  assert.equal(value(main,'B4'),'Nguyễn <An> & Bình');
  assert.equal(value(main,'C4'),'9h55 - 10h15\n15h00 - 15h20\n9h55 - 10h15');
  assert.equal(value(main,'D4'),'02/11/2026\n18/11/2026\n25/11/2026');
  assert.equal(value(main,'D5'),'Tuần 4');assert.match(value(main,'E4'),/nguyện vọng/);
  assert(Array.from(main.getElementsByTagName('mergeCell')).some(c=>c.getAttribute('ref')==='E4:E5'));
  assert.equal(main.getElementsByTagName('row').length,5);
  assert.equal(value(detail,'F3'),'Ghi chú riêng');assert.equal(value(detail,'E5'),'Giữ nội dung cũ');
  assert.equal(main.getElementsByTagName('f').length,0);assert.equal(detail.getElementsByTagName('f').length,0);
  assert.equal(f.run('JSON.stringify(appData)'),before);
  assert(f.run('renderM01()').includes('Xuất lịch gặp'));
  const styles=parse('xl/styles.xml');assert.equal(styles.getElementsByTagName('cellXfs')[0].getAttribute('count'),'10');
  assert(Array.from(styles.getElementsByTagName('color')).every(c=>c.getAttribute('rgb')==='FF000000'));
  assert.equal(main.getElementsByTagName('pageSetup')[0].getAttribute('fitToHeight'),'1');
  assert.equal(styles.getElementsByTagName('borders')[0].childNodes.length,5);
  const word= f.run('buildScheduleWord()');
  f.ctx.wordBuffer=await word.arrayBuffer();
  const wordFiles=await f.run('readZip(wordBuffer)');
  const wordXml=new TextDecoder().decode(wordFiles['word/document.xml']);
  const doc=new DOMParser().parseFromString(wordXml,'application/xml');
  assert.equal(doc.getElementsByTagName('w:tr').length,3);
  assert.equal(doc.getElementsByTagName('w:pgSz')[0].getAttribute('w:w'),'11906');
  const title=doc.getElementsByTagName('w:p')[0];
  assert.match(title.textContent,/CÁ NHÂN VỚI HỌC SINH LỚP/);
  assert.equal(title.getElementsByTagName('w:br').length,0);
  const widths=Array.from(doc.getElementsByTagName('w:gridCol')).map(c=>Number(c.getAttribute('w:w')));
  assert.deepEqual(widths,[500,3050,1700,1450,4100]);
  assert.equal(doc.getElementsByTagName('w:tblPr')[0].getElementsByTagName('w:jc')[0].getAttribute('w:val'),'center');
  const header=doc.getElementsByTagName('w:tr')[0];
  assert(Array.from(header.getElementsByTagName('w:jc')).every(c=>c.getAttribute('w:val')==='center'));
  const margins=doc.getElementsByTagName('w:pgMar')[0];
  assert(widths.reduce((a,b)=>a+b,0)<=11906-Number(margins.getAttribute('w:left'))-Number(margins.getAttribute('w:right')));
  assert.equal(doc.getElementsByTagName('w:tblBorders')[0].childNodes.length,6);
  assert.match(doc.documentElement.textContent,/Nguyễn <An> & Bình/);
  assert.match(doc.documentElement.textContent,/25\/11\/2026/);
  assert.equal(f.run('JSON.stringify(appData)'),before);
  f.run('mdata().schedule={};exportSchedule("excel")');assert(f.alerts.some(s=>s.includes('Chưa có lịch')));
  assert(!f.run('renderM01()').includes('Xuất lịch gặp'));
});

test('classes above 28 students save to Firebase and export all students across every month',async()=>{
  const api=createService(memoryDatabase());
  const f=frontend({api});await f.login();
  // Supply the browser XML DOM surface to exercise the real XLSX exporter in Node.
  const sample=new DOMParser().parseFromString('<root><cell/></root>','application/xml');
  for(const list of [sample.childNodes,sample.getElementsByTagName('*')])
    Object.getPrototypeOf(list)[Symbol.iterator]=Array.prototype[Symbol.iterator];
  const elementPrototype=Object.getPrototypeOf(sample.documentElement);
  if(!Object.getOwnPropertyDescriptor(elementPrototype,'children'))
    Object.defineProperty(elementPrototype,'children',{get(){return Array.from(this.childNodes).filter(n=>n.nodeType===1);}});
  f.ctx.DOMParser=DOMParser;f.ctx.XMLSerializer=XMLSerializer;
  f.run(`cls().students=Array.from({length:35},(_,i)=>({id:'S'+i,name:'Student '+i,code:'HS'+i}));
    for(const month of MONTHS) mdata(cls(),month).schedule.S34={goal:'Last student '+month};
    save();`);
  await f.run('flushCloud()');
  assert.equal((await api.bootstrap(admin)).classes['6A1'].students.length,35);
  let exported;
  f.ctx.downloadFile=blob=>{exported=blob;};
  await f.run('exportClass()');
  assert(exported, f.alerts.join('\n'));
  f.ctx.exportedBuffer=await exported.arrayBuffer();
  const files=await f.run('readZip(exportedBuffer)');
  const parse=path=>new DOMParser().parseFromString(new TextDecoder().decode(files[path]),'application/xml');
  const paths=f.run('getSheetNamePaths');
  const entries=paths(files);
  const sheet=name=>parse(entries.find(s=>s.name===name).path);
  const cell=(doc,addr)=>Array.from(doc.getElementsByTagName('c')).find(c=>c.getAttribute('r')===addr);
  const hidden=(name,index)=>Array.from(sheet(name).getElementsByTagName('col')).some(col=>+col.getAttribute('min')<=index&&+col.getAttribute('max')>=index&&col.getAttribute('hidden')==='1');
  assert(hidden('DanhSach',3));assert(hidden('M02',12));assert(hidden('M03',8));assert(hidden('M05_CacLan',11));
  assert(!cell(sheet('M02'),'N5').textContent.includes('Mã minh chứng'));
  assert(!cell(sheet('M03'),'I5').textContent.includes('IF(E5'));
  assert(!cell(sheet('M03'),'I5').textContent.includes('IF(G5'));
  assert(!cell(sheet('M05_CacLan'),'L5').textContent.includes('Mã xác nhận'));
  assert(!cell(sheet('M05_CacLan'),'L5').textContent.includes('Mã chưa khớp dòng M02'));
  assert.equal(cell(sheet('KiemTra'),'J5').textContent,f.run("validations(cls(),'T09/2026').codes.K8"));
  assert.equal(cell(sheet('KiemTra'),'K5').textContent,'CHƯA GHI NHẬN');
  assert.equal(cell(sheet('KiemTra'),'H5').textContent,'THEO TRƯỜNG HỢP');
  assert.equal(cell(sheet('DanhSach'),'C39').textContent,'HS34');
  assert.equal(cell(sheet('DanhSach'),'B39').textContent,'Student 34');
  assert.match(cell(sheet('TheoDoiHS'),'B39').textContent,/DanhSach!\$B\$39/);
  const m01=sheet('M01');
  for(let month=0;month<9;month++) {
    const row=5+month*35+34;
    assert.equal(cell(m01,'E'+row).textContent,'Last student '+f.run(`MONTHS[${month}]`));
    assert.match(cell(m01,'C'+row).textContent,/DanhSach!\$B\$39/);
    assert(cell(m01,'J'+row).textContent.includes('C'+row));
  }
  assert(cell(sheet('TongHop'),'G5').textContent.includes('$A$319'));
  assert(cell(sheet('ThongTin'),'B9').textContent.includes('$B$39'));
  assert(new TextDecoder().decode(files['xl/workbook.xml']).includes('DanhSach!$B$5:$B$39'));
});

test('healthy synchronization uses a green check while errors remain visible',async()=>{
  const f=frontend({api:createService(memoryDatabase())});await f.login();
  assert.equal(f.el('offlineNotice').textContent,'✓');
  assert.equal(f.el('offlineNotice').className,'sync-ok');
  f.run(`cloud.error='Network unavailable';updateStorageNotice()`);
  assert(f.el('offlineNotice').title.includes('Network unavailable'));
  assert.equal(f.el('offlineNotice').textContent,'!');
  assert.equal(f.el('offlineNotice').className,'sync-icon sync-error');
  assert(!entryHtml.includes('sidebarStorage'));
  assert(!entryHtml.includes('TRƯỜNG VIỆT ANH · HỆ THỐNG QUẢN LÝ'));
});
test('new devices use source login and Firebase configuration without setup controls',async()=>{
  for (const memory of [new Map(),new Map([
    ['VA_GVCN_MICROSOFT_AUTH_CONFIG_V1','{"tenantId":"old","clientId":"old"}'],
    ['VA_GVCN_FIREBASE_CONNECTION_V1','{"enabled":false}'],
  ])]) {
    const before=[...memory.entries()],f=frontend({memory});
    f.run(`makeMsalClient=async config=>({handleRedirectPromise:async()=>null,getAllAccounts:()=>[]})`);
    await f.run('initializeMsLogin()');
    assert.equal(f.run('auth.config.tenantId'),'22215a7f-b9e3-4b53-bd27-3a317311e6ca');
    assert.equal(f.run('auth.config.clientId'),'94c476b3-4723-4161-9dea-d64ff8bf505c');
    assert.equal(f.run('readCloudConfig().enabled'),true);
    assert.equal(f.el('msLoginBtn').disabled,false);
    assert.deepEqual([...memory.entries()],before);
  }
  const gate=entryHtml.slice(entryHtml.indexOf('<section id="authGate"'),entryHtml.indexOf('<div class="app">'));
  assert.equal((gate.match(/<button\b/g)||[]).length,1);
  assert(!/<input\b|<details\b/.test(gate));
});
test('Admin previews roles with scoped navigation and can edit the selected GVCN class without role mutations',async()=>{
  const f=frontend();await f.login();
  const assignment=f.run('JSON.stringify(auth.assignment)');
  const stored=[...f.memory.entries()];
  f.run(`setRolePreview('gvcn','8C3')`);
  assert.equal(f.run('ui.role'),'gvcn');
  assert.deepEqual(JSON.parse(f.run('JSON.stringify(getScope())')),['8C3']);
  assert(f.el('nav').innerHTML.includes("navTo('m01')"));
  assert(!f.el('nav').innerHTML.includes("navTo('users')"));
  assert.equal(f.run('editable()'),true);assert.equal(f.run('canEditSetup()'),false);
  const before=f.run('JSON.stringify(appData)');
  await f.run(`transition('8C3','submitted')`);
  await f.run('demoData()');
  assert.equal(f.run('JSON.stringify(appData)'),before);
  f.run(`setRolePreview('lead','12C1')`);
  assert(f.run(`getScope().every(id=>gradeText(id)==='12')`));
  assert(!f.el('nav').innerHTML.includes("navTo('m01')"));
  f.run(`setRolePreview('bgh')`);
  assert.equal(f.run('getScope().length'),32);
  assert(!f.el('nav').innerHTML.includes("navTo('students')"));
  f.run(`setRolePreview('admin')`);
  assert(f.el('nav').innerHTML.includes("navTo('users')"));
  assert.equal(f.run('canEditSetup()'),false);
  f.run(`setRolePreview('')`);
  assert.equal(f.run('isRolePreview()'),false);
  assert.equal(f.run('canEditSetup()'),true);
  assert.equal(f.run('JSON.stringify(auth.assignment)'),assignment);
  assert.deepEqual([...f.memory.entries()],stored);
});

test('Admin selected-class edits persist using real Admin identity and other preview roles remain read-only',async()=>{
  const api=createService(memoryDatabase()),f=frontend({api});await f.login();
  f.run(`ui.classId='8C3';cls().students=[{id:'S1',name:'Student',code:''}];save()`);await f.run('flushCloud()');
  const before=(await api.bootstrap(admin)).classes['6A1'];
  f.run(`setRolePreview('gvcn','8C3');openStudentAppointment('S1')`);
  assert(f.run('ui.editing'));
  f.ctx.appointment={date:'2026-11-20',session:'morning',topics:['Vở ghi'],note:'Admin change'};
  await f.run('submitForm({preventDefault(){},currentTarget:appointment})');await f.run('flushCloud()');
  const boot=await api.bootstrap(admin);
  assert.equal(boot.classes['8C3'].months['T11/2026'].schedule.S1.appointments[0].note,'Admin change');
  assert.deepEqual(boot.classes['6A1'],before);
  assert((await api.recovery(admin,'8C3')).audit.some(a=>a.actor===admin.email));
  f.run(`setRolePreview('lead','8C3')`);assert.equal(f.run('editable()'),false);assert.equal(f.run('save()'),false);
  f.run(`setRolePreview('bgh','8C3')`);assert.equal(f.run('editable()'),false);
});

test('non-Admin cannot enter preview even by invoking the switch directly',async()=>{
  const f=frontend();await f.login();
  f.run(`auth.assignment={role:'gvcn',classId:'8C3'};ui.preview=null;setRolePreview('admin','6A1');render()`);
  assert.equal(f.run('isRolePreview()'),false);
  assert.equal(f.run('hasAppRole("admin")'),false);
  assert.equal(f.el('rolePreview').innerHTML,'');
});
test('Excel roster matches codes before names and rejects ambiguous duplicate names',()=>{
  const {run}=frontend();
  const result=JSON.parse(run(`JSON.stringify(reconcileRoster(
    [{id:'A',name:'Same',code:'01'},{id:'B',name:'Same',code:'02'}],
    [{name:'Renamed',code:'02'},{name:'Same',code:'01'}]))`));
  assert.deepEqual(result.map(s=>s.id),['B','A']);
  assert.throws(()=>run(`reconcileRoster([{id:'A',name:'Same',code:'01'},{id:'B',name:'Same',code:'02'}],[{name:'Same',code:''}])`));
  assert.throws(()=>run(`reconcileRoster([],[{name:'Same',code:''},{name:'Same',code:''}])`));
  assert.throws(()=>run(`reconcileRoster([],[{name:'A',code:'01'},{name:'B',code:'01'}])`));
});
test('changing selected class during Excel parsing keeps the import in its original class',async()=>{
  const f=frontend();await f.login();
  f.run(`ui.classId='8C3';ui.grade='8';
    readZip=async()=>({sheet:new Uint8Array()});
    getSheetNamePaths=()=>[{name:'DanhSach',path:'sheet'}];
    xmlparse=()=>({getElementsByTagNameNS:()=>[{
      getAttribute:()=> '5',getElementsByTagNameNS:()=>[
        {getAttribute:k=>k==='r'?'B5':'inlineStr',getElementsByTagNameNS:(ns,k)=>k==='is'?[{textContent:'Imported student'}]:[]},
        {getAttribute:k=>k==='r'?'C5':'inlineStr',getElementsByTagNameNS:(ns,k)=>k==='is'?[{textContent:'HS01'}]:[]}
      ]
    }]});`);
  let release;
  const gate=new Promise(resolve=>{release=resolve;});
  f.ctx.importEvent={target:{value:'file',files:[{arrayBuffer:()=>gate}]}};
  const pending=f.run('importRoster(importEvent)');
  f.run(`ui.classId='8C2'`);release(new ArrayBuffer(0));await pending;
  assert.equal(f.run(`appData.classes['8C3'].students[0].code`),'HS01');
  assert.equal(f.run(`appData.classes['8C2'].students.length`),0);
});
function frontend({memory=new Map(),api}={}) {
  const nodes=new Map(),alerts=[],bodyClasses=new Set();
  const el=id=>{
    if(!nodes.has(id)) nodes.set(id,{innerHTML:'',textContent:'',value:'',disabled:false,checked:false,open:false,
      classList:{add(){},remove(){}},setAttribute(k,v){this[k]=v;},removeAttribute(k){delete this[k];},insertAdjacentHTML(position,html){this.innerHTML=html+this.innerHTML;},addEventListener(){},replaceChildren(){this.innerHTML='';},
      close(){this.open=false;},showModal(){this.open=true;},focus(){},select(){}});
    return nodes.get(id);
  };
  const ctx={console:{log:console.log,warn(){},error(){}},TextEncoder,TextDecoder,Blob,Response,DecompressionStream,Uint8Array,DataView,URL,atob,btoa,AbortController,
    setTimeout(fn,ms){if(ms===2000)Promise.resolve().then(fn);return 1;},clearTimeout(){},setInterval(){return 1;},clearInterval(){},
    requestAnimationFrame(fn){Promise.resolve().then(fn);return 1;},
    alert:m=>alerts.push(m),confirm:()=>true,prompt:()=> 'Test reason',
    FormData:class {constructor(record){this.record=record;}get(key){return this.record[key]??null;}getAll(key){const value=this.record[key];return value===undefined?[]:Array.isArray(value)?value:[value];}},
    localStorage:{get length(){return memory.size;},key:i=>[...memory.keys()][i]??null,getItem:k=>memory.get(k)??null,setItem:(k,v)=>memory.set(k,v),removeItem:k=>memory.delete(k)},
    document:{getElementById:el,hidden:false,body:{classList:{add:c=>bodyClasses.add(c),remove:c=>bodyClasses.delete(c)}}},
    location:{origin:'http://127.0.0.1:5500',pathname:'/index.html',protocol:'http:'}};
  ctx.window={location:ctx.location};
  ctx.fetch=async(url,options={})=>{
    const path=new URL(url).pathname.replace(/^\/api/,'')||'/',body=options.body?JSON.parse(options.body):{};
    try {
      let result;
      if(path==='/bootstrap') result=await api.bootstrap(admin);
      else if(path==='/calendar'&&options.method==='GET') result=await api.calendar(admin);
      else if(path==='/calendar'&&options.method==='PUT') result=await api.saveCalendar(admin,body);
      else if(path==='/teachers'&&options.method==='POST') result=await api.saveTeacher(admin,body);
      else if(path.startsWith('/teachers/')&&options.method==='DELETE') result=await api.deleteTeacher(admin,path.split('/')[2]);
      else if(path==='/users'&&options.method==='POST') result=await api.saveUserRoles(admin,body);
      else if(path==='/directory/import'&&options.method==='POST') result=await api.importDirectory(admin,body);
      else if(path.startsWith('/classes/')&&options.method==='PUT') result=await api.putClass(admin,path.split('/')[2],body);
      else if(path.startsWith('/import/')) result=await api.putClass(admin,path.split('/')[2],body,true);
      else throw Error(`Unexpected test route ${path}`);
      return {ok:true,status:200,json:async()=>JSON.parse(JSON.stringify(result))};
    } catch(error) {return {ok:false,status:error.status||500,json:async()=>({error:error.message})};}
  };
  vm.createContext(ctx);
  for(const script of scripts)vm.runInContext(script.code,ctx,{filename:script.path});
  const run=code=>vm.runInContext(code,ctx);
  ctx.realDialogs={alert:ctx.appAlert,confirm:ctx.appConfirm,prompt:ctx.appPrompt};
  // Feature tests choose responses explicitly; popup behavior is tested separately.
  ctx.appAlert=message=>{ctx.alert(message);return Promise.resolve(true);};
  ctx.appConfirm=async message=>ctx.confirm(message);
  ctx.appPrompt=async message=>ctx.prompt(message);
  async function login() {
    // Các kịch bản nghiệp vụ bên dưới dùng dữ liệu tháng 11 cố định, không phụ thuộc ngày chạy.
    run("ui.month='T11/2026';ui.clockMonth='T11/2026'");
    // Local feature tests explicitly opt out of the production Firebase default.
    if (!api) run('readCloudConfig=()=>({enabled:false})');
    run(`auth.config={tenantId:'22222222-2222-2222-2222-222222222222'};
      auth.client={acquireTokenSilent:async()=>({idToken:'SYNTHETIC-TEST-TOKEN'})};`);
    await run(`authenticatedStart({username:'lammt@vietanhschool.edu.vn',tenantId:auth.config.tenantId,idTokenClaims:{oid:'${admin.oid}'}});`);
  }
  return {ctx,run,login,el,memory,alerts,bodyClasses};
}

test('local Admin can manage GVCN; non-Admin sees roster without CRUD controls',async()=>{
  const f=frontend();await f.login();assert.equal(f.run('ui.role'),'admin');
  const initialAlerts=f.alerts.length;
  for(const page of f.run('VIEW_LIST.map(v=>v[0])')) f.run(`navTo('${page}')`);
  f.run(`ui.classId='8C3';ui.grade='8';openModal('teacherAccount');`);
  assert(f.el('modalBody').innerHTML.includes('value="1" selected'));
  await f.run(`saveTeacherAccount({name:'Giáo viên A',email:'teacher@vietanhschool.edu.vn',classId:'8C3',active:true});`);
  assert.equal(f.run('cls().teacher'),'Giáo viên A');assert.equal(f.run('Object.keys(appData.teachers).length'),1);
  const id=f.run('Object.keys(appData.teachers)[0]');
  await f.run(`saveTeacherAccount({id:'${id}',name:'Tên mới',email:'teacher@vietanhschool.edu.vn',classId:'8C2',active:true});`);
  assert.equal(f.run('appData.classes["8C2"].teacher'),'Tên mới');assert.equal(f.run('appData.classes["8C3"].teacher'),'');
  f.run(`auth.assignment={role:'gvcn',classId:'8C2'};ui.role='gvcn';ui.classId='8C2';ui.grade='8';navTo('students');`);
  assert.equal(f.run('canEditSetup()'),false);
  assert(!f.el('nav').innerHTML.includes('Quản lý GVCN'));assert(!f.el('view').innerHTML.includes('Thêm học sinh'));
  assert.equal(f.alerts.length,initialAlerts);
});

test('Admin student form add/edit/delete and linked student cannot be removed',async()=>{
  const f=frontend();await f.login();
  const initialAlerts=f.alerts.length;
  f.run(`ui.classId='6A1';openModal('student');`);
  await f.run(`submitForm({preventDefault(){},currentTarget:{name:'Học sinh A',code:'HS01'}});`);
  assert.equal(f.run('cls().students.length'),1);
  const id=f.run('cls().students[0].id');
  f.run(`openModal('student','${id}')`);
  await f.run(`submitForm({preventDefault(){},currentTarget:{name:'Tên cập nhật',code:'HS01'}});`);
  assert.equal(f.run('cls().students[0].name'),'Tên cập nhật');
  await f.run(`removeRecord('student','${id}')`);assert.equal(f.run('cls().students.length'),0);
  await f.run(`cls().students.push({id:'S2',name:'Có hồ sơ',code:'HS02'});mdata().previous.push({id:'R1',studentId:'S2'});removeRecord('student','S2')`);
  assert.equal(f.run('cls().students.length'),1);assert.equal(f.alerts.length,initialAlerts+1);
});

test('Firebase sync uses API, preserves original local data and has no phantom writes on empty views',async()=>{
  const db=memoryDatabase(),api=createService(db),memory=new Map();
  const original='{"schema":2,"year":"2026-2027","classes":{}}';
  memory.set('VA_GVCN_MSAL_PROTOTYPE_DATA_V1',original);memory.set('VA_GVCN_FIREBASE_CONNECTION_V1','{"enabled":true}');
  const f=frontend({api,memory});await f.login();assert.equal(f.run('cloud.ready'),true);
  assert(f.bodyClasses.has('auth-ready'));
  for(const page of f.run('VIEW_LIST.map(v=>v[0])')) f.run(`navTo('${page}')`);
  await f.run('flushCloud()');assert.equal(f.run('cloud.worker'),null);assert.equal(f.run('cloud.pending.size'),0);
  await f.run(`saveTeacherAccount({name:'Teacher',email:'teacher@vietanhschool.edu.vn',classId:'8C3',active:true});`);
  f.run(`ui.classId='8C3';ui.grade='8';cls().students.push({id:'S1',name:'Student',code:'HS01'});save();`);
  assert.equal(f.run('cloud.pending.size'),1);await f.run('flushCloud()');
  assert.equal((await api.bootstrap(admin)).classes['8C3'].students[0].name,'Student');
  assert.equal(memory.get('VA_GVCN_MSAL_PROTOTYPE_DATA_V1'),original);
  assert(!memory.has(f.run('cloudCacheKey()+"_PENDING"')));
});

test('Admin can manage roles and import the approved directory through the authenticated API',async()=>{
  const api=createService(memoryDatabase()),memory=new Map([['VA_GVCN_FIREBASE_CONNECTION_V1','{"enabled":true}']]);
  const f=frontend({api,memory});await f.login();
  await f.run(`saveUserRole({name:'School leader',email:'bgh@vietanhschool.edu.vn',roles:['bgh'],grades:[],active:true});`);
  assert.equal(f.run(`appData.users.find(x=>x.email==='bgh@vietanhschool.edu.vn').roles[0]`),'bgh');
  assert(f.run(`renderUsers().includes('Tài khoản & vai trò')`));
  f.run(`navTo('users');openModal('userRoles','bgh@vietanhschool.edu.vn');`);
  assert(f.el('modalBody').innerHTML.includes('name="roles"'));
  f.run(`$('editor').close();`);
  const directory={schema:1,year:'2026-2027',teachers:[{name:'Teacher',email:'teacher@vietanhschool.edu.vn',classId:'8C3',roles:['gvcn','lead'],grades:['8'],active:true}],users:[]};
  await f.run(`importDirectoryFile({target:{files:[{text:async()=>${JSON.stringify(JSON.stringify(directory))}}],value:'selected'}});`);
  const boot=await api.bootstrap({email:'teacher@vietanhschool.edu.vn',oid:'teacher-oid',name:'Teacher'});
  assert.deepEqual(boot.assignment.roles,['gvcn','lead']);
  assert.equal(f.run('cloud.error'),'');
});

test('reload restores unsynced draft and conflict refuses to overwrite a newer server record',async()=>{
  const db=memoryDatabase(),api=createService(db),memory=new Map([['VA_GVCN_FIREBASE_CONNECTION_V1','{"enabled":true}']]);
  let f=frontend({api,memory});await f.login();
  f.run(`cls().students.push({id:'S1',name:'Pending Student',code:''});save();`);
  const key=f.run('cloudCacheKey()+"_PENDING"');assert(memory.has(key));
  f=frontend({api,memory});await f.login();assert.equal(f.run('cls().students[0].name'),'Pending Student');
  await f.run('flushCloud()');assert(!memory.has(key));
  f.run(`cls().students[0].name='Pending local change';save();`);
  const remote=await api.bootstrap(admin),c=remote.classes['6A1'];c.students[0].name='Changed on another computer';
  await api.putClass(admin,'6A1',{classData:c,revision:remote.revisions['6A1']});
  f=frontend({api,memory});await f.login();assert(f.run('cloud.error').includes('Máy chủ đã có cập nhật'));
  assert.equal(f.run('cls().students[0].name'),'Pending local change');
  await f.run('retryCloud()');assert(f.run('cloud.error'));
  assert.equal((await api.bootstrap(admin)).classes['6A1'].students[0].name,'Changed on another computer');
  assert(memory.has(key));
});

test('restored pending edits merge with another device addition without deleting either record',async()=>{
  const api=createService(memoryDatabase()),memory=new Map();
  const first=frontend({api,memory});await first.login();
  first.run(`cls().students=[{id:'S1',name:'Student',code:''}];save()`);await first.run('flushCloud()');
  first.run(`mdata().connections.push({id:'MINE',studentId:'S1',date:'2026-11-20',channel:'Tin nhắn',recipient:'Mẹ'});save()`);
  const backupKey=first.run('cloudCacheKey()+"_PENDING"');
  assert(JSON.parse(memory.get(backupKey)).classes['6A1'].baseline);
  const server=await api.bootstrap(admin),c=structuredClone(server.classes['6A1']);
  c.months['T11/2026'] ||= {schedule:{},meetings:[],connections:[],previous:[],plans:[],notes:{},approval:{state:'draft',history:[]}};
  c.months['T11/2026'].connections.push({id:'THEIRS',studentId:'S1',date:'2026-11-21',channel:'Tin nhắn',recipient:'Cha'});
  await api.putClass(admin,'6A1',{classData:c,revision:server.revisions['6A1']});
  const restored=frontend({api,memory});await restored.login();
  await restored.run('retryCloud()');
  const saved=await api.bootstrap(admin);
  assert.deepEqual(saved.classes['6A1'].months['T11/2026'].connections.map(r=>r.id).sort(),['MINE','THEIRS']);
  assert.equal(restored.run('cloud.pending.size'),0);
});

test('old pending draft without baseline cannot overwrite a newer server revision on retry',async()=>{
  const f=frontend();await f.login();
  f.run(`cloud.ready=true;cloud.baselines[ui.classId]=classFingerprint(cls());cloud.revisions[ui.classId]=3;
    globalThis.oldDraft=JSON.parse(JSON.stringify(cls()));oldDraft.students.push({id:'LOCAL',name:'Keep draft'});
    restorePendingDrafts(JSON.stringify({year:YEARS,classes:{[ui.classId]:{revision:2,data:oldDraft}}}));`);
  assert(f.run('cloud.blockedDrafts.has(ui.classId)'));
  await assert.rejects(f.run(`cloud.error='';flushCloud()`),/thiếu dữ liệu gốc/);
  assert(f.run(`cls().students.some(s=>s.id==='LOCAL')`));
});

test('an edit made while a Firebase write is in flight is saved in the next revision',async()=>{
  const api=createService(memoryDatabase()),memory=new Map([['VA_GVCN_FIREBASE_CONNECTION_V1','{"enabled":true}']]);
  const f=frontend({api,memory});await f.login();
  let release,started;
  const requestStarted=new Promise(resolve=>{started=resolve;});
  const gate=new Promise(resolve=>{release=resolve;});
  const fetchOriginal=f.ctx.fetch;let first=true;
  f.ctx.fetch=async(url,options)=>{
    if(options.method==='PUT'&&first) {first=false;started();await gate;}
    return fetchOriginal(url,options);
  };
  f.run(`cls().students.push({id:'S1',name:'First edit',code:''});save();`);
  const saving=f.run('flushCloud()');await requestStarted;
  f.run(`cls().students[0].name='Edit made during save';save();`);release();await saving;
  const server=await api.bootstrap(admin);
  assert.equal(server.classes['6A1'].students[0].name,'Edit made during save');
  assert.equal(f.run('cloud.pending.size'),0);
});

test('pending records outside a new assignment remain available for export',async()=>{
  const api=createService(memoryDatabase()),memory=new Map([['VA_GVCN_FIREBASE_CONNECTION_V1','{"enabled":true}']]);
  const f=frontend({api,memory});await f.login();
  f.run(`cls().students.push({id:'S1',name:'Pending in previous class',code:''});save();`);
  const key=f.run('cloudCacheKey()+"_PENDING"'),raw=memory.get(key);
  f.run(`cloud.pending.clear();cloud.baselines={'8C3':classFingerprint(appData.classes['8C3'])};auth.assignment={role:'gvcn',classId:'8C3'};`);
  f.ctx.previousDraft=raw;f.run('restorePendingDrafts(previousDraft);storePendingDrafts();updateStorageNotice();');
  assert.equal(f.run('cloud.pending.size'),0);
  assert.equal(JSON.parse(memory.get(key)).classes['6A1'].data.students[0].name,'Pending in previous class');
  assert(f.el('syncActions').innerHTML.includes('exportPendingDrafts'));
});

test('invalid local data is retained and Microsoft URI generation respects current origin',async()=>{
  const raw='CORRUPT-LEGACY-CONTENT',memory=new Map([['VA_GVCN_MSAL_PROTOTYPE_DATA_V1',raw]]);
  const f=frontend({memory});await f.login();assert.equal(memory.get('VA_GVCN_MSAL_PROTOTYPE_DATA_V1'),raw);
  assert(!f.bodyClasses.has('auth-ready'));
  assert.equal(f.run('currentRedirectUri()'),'http://127.0.0.1:5500/index.html');
  assert(f.run(`microsoftErrorText(new Error('AADSTS50011')).includes(currentRedirectUri())`));
  assert(source.includes('https://alcdn.msauth.net/browser/2.35.0/js/msal-browser.min.js'));
  assert(source.includes('cacheLocation: "localStorage"'));
});

test('index and directory entry use the index Entra redirect and preserve stored config',()=>{
  const config='{"tenantId":"22222222-2222-2222-2222-222222222222","clientId":"94c476b3-4723-4161-9dea-d64ff8bf505c"}';
  const memory=new Map([['VA_GVCN_MICROSOFT_AUTH_CONFIG_V1',config]]),f=frontend({memory});
  for(const entry of ['/index.html','/','/school/index.html','/school/']) {
    f.ctx.location.pathname=entry;
    const directory=entry.endsWith('/')?entry:entry.slice(0,entry.lastIndexOf('/')+1);
    assert.equal(f.run('currentRedirectUri()'),'http://127.0.0.1:5500'+directory+'index.html');
  }
  assert.equal(memory.get('VA_GVCN_MICROSOFT_AUTH_CONFIG_V1'),config);
});

test('quick meeting review and contextual suggestions remain explicit and preserve typed text',async()=>{
  const f=frontend();await f.login();f.run("openModal('m02')");
  assert(f.el('modalBody').innerHTML.includes('data-previous-choice="3"'));
  assert(f.el('modalBody').innerHTML.includes('id="previousMeetingSummary"'));
  assert(f.el('modalBody').innerHTML.includes('id="concernContextSuggestions"'));
  assert.deepEqual(Array.from(f.run("concernContextValues('Kết quả học tập')")),['Chưa hoàn thành bài tập','Chủ động hỏi bài','Cần củng cố kiến thức']);
  assert.equal(f.run("concernContextValues('Không rõ chủ đề').length"),0);
  f.ctx.Event=class {constructor(type,options){this.type=type;this.bubbles=options.bubbles;}};
  const concern={value:'Kết quả học tập; GVCN tự ghi',dispatchEvent(){}},review={value:'GVCN tự nhận xét',dispatchEvent(){}};
  f.el('entryForm').querySelector=selector=>selector==='[name="concern"]'?concern:selector==='[name="previousReview"]'?review:null;
  f.el('entryForm').querySelectorAll=()=>[];
  f.run('chooseConcernContext(0)');assert.equal(concern.value,'Kết quả học tập; GVCN tự ghi; Chưa hoàn thành bài tập');
  f.run('chooseConcernContext(0)');assert.equal(concern.value,'Kết quả học tập; GVCN tự ghi');
  f.run('choosePreviousReview(0)');assert.equal(review.value,'GVCN tự nhận xét; Đã thực hiện');
  f.run('choosePreviousReview(1)');assert.equal(review.value,'GVCN tự nhận xét; Thực hiện một phần');
  assert.equal(f.run("mdata().meetings.length"),0);
});

test('today shortcut opens exactly the planned student with date time and classroom prefilled',async()=>{
  const f=frontend();await f.login();
  f.run("cls().students=[{id:'S1',name:'Student'}];mdata().schedule.S1={appointments:[{id:'TODAY',date:'2026-11-20',session:'afternoon'}]};openTodayMeeting(ui.month,'S1','TODAY')");
  assert.equal(f.run("ui.editing.seed.studentId"),'S1');
  assert.equal(f.run("ui.editing.seed.appointmentId"),'TODAY');
  assert.equal(f.run("ui.editing.seed.actualDateTime"),'2026-11-20T15:00');
  assert.equal(f.run("ui.editing.seed.actualLocation"),'Phòng 6A1');
  assert.equal(f.run("mdata().meetings.length"),0);
});
