"use strict";

// Shared form editor and record mutations.
/**
 * Dựng thao tác theo quyền; M02 có thêm đường dẫn tạo phiếu liên quan để giảm nhập lại.
 */
function rowAction(type, id) {
  return editable()
    ? `${btn("Sửa", `openModal('${type}','${id}')`, "small")} ${btn("Xóa", `removeRecord('${type}','${id}')`, "small danger")}${type==='m02'?`<details class="meeting-followup"><summary>Tiếp theo</summary>${btn('Kết nối phụ huynh',`openMeetingFollowup('${id}','m03')`,'small')}${btn('Kế hoạch hỗ trợ',`openMeetingFollowup('${id}','plans')`,'small')}${btn('Theo dõi cá nhân',`openMeetingFollowup('${id}','profile')`,'small')}</details>`:''}`
    : "—";
}
/**
 * Điền trước học sinh và nội dung phù hợp từ cuộc gặp; chỉ mở popup, chưa tự tạo hay lưu phiếu
 * mới.
 */
function openMeetingFollowup(id,type){
  if(!editable()||!['m03','plans','profile'].includes(type))return;
  const record=lookup('m02',id);
  if(!record||!cls().students.some(s=>s.id===record.studentId))return;
  const seed={studentId:record.studentId};
  if(type==='plans')Object.assign(seed,{need:record.concern||'',goal:record.goal||'',action:record.action||''});
  if(type==='profile')Object.assign(seed,{concern:record.concern||'',goal:record.goal||''});
  openModal(type,'',seed);
}
/**
 * Mã mới gồm lớp–STT học sinh–tháng–năm–CN–số phiếu; không sửa mã hồ sơ đã lưu.
 */
function nextProfileCode(c=cls(),month=ui.month,studentId=''){
  const ordinal=c.students.findIndex(student=>student.id===studentId)+1;
  if(!ordinal)return '';
  const prefix=c.id+'-'+String(ordinal).padStart(2,'0')+'-'+month.replace(/^T/,'').replace('/','-')+'-CN-';
  const used=new Set(c.profiles.map(p=>p.code));let index=1;
  while(used.has(prefix+String(index).padStart(2,'0')))index++;
  return prefix+String(index).padStart(2,'0');
}
/**
 * Đổi học sinh/tháng sẽ cập nhật mã phiếu mới; hồ sơ đã lưu giữ nguyên mã.
 */
function updateProfileCode(){
  if(ui.editing?.type!=='profile'||ui.editing.id)return;
  const form=$('entryForm'),month=form.querySelector('[name="startMonth"]')?.value||ui.month;
  const studentId=form.querySelector('[name="studentId"]')?.value||'';
  form.querySelector('[name="code"]').value=nextProfileCode(cls(),month,studentId);
}
/**
 * Ánh xạ loại popup đến bản ghi trong lớp/tháng hoặc danh mục Admin.
 */
function lookup(type, id) {
  if (type === "teacherAccount") return (appData.teachers || {})[id];
  if (type === "userRoles")
    return (appData.users || []).find((user) => user.email === id);
  let c = cls(),
    m = mdata();
  if (type === "teacher") return c;
  if (type === "student") return c.students.find((x) => x.id === id);
  if (type === "m01") return m.schedule[id] || {};
  if (type === "profile") return c.profiles.find((x) => x.id === id);
  if (type === "m05detail")
    return Object.values(c.months)
      .flatMap((mm) => mm.meetings || [])
      .find((x) => x.id === id);
  return m[{ m02: "meetings", m03: "connections" }[type] || type]?.find(
    (x) => x.id === id,
  );
}
/**
 * Kiểm tra quyền, chụp ngữ cảnh chỉnh sửa rồi ghép dữ liệu gốc/seed/bản nháp. FIELDS quyết định
 * các trường được dựng.
 */
function openModal(type, id = "", seed = {}) {
  if(ui.editing?.evidence?.busy){toast('Đang xử lý ảnh. Vui lòng chờ.');return;}
  if (type === "teacher") {
    openClassTeacher();
    return;
  }
  if (cloud.busy) {
    toast("Đang xử lý dữ liệu. Vui lòng chờ.");
    return;
  }
  if (
    ["teacherAccount", "userRoles"].includes(type) &&
    !hasAppRole("admin")
  )
    return;
  if (
    (["teacherAccount", "student", "userRoles"].includes(type) &&
      !canEditSetup()) ||
    (!["teacherAccount", "student", "userRoles"].includes(type) &&
      !editable())
  ) {
    toast("Biểu mẫu đã khóa hoặc vai trò không có quyền sửa.");
    return;
  }
  if (type === "teacher" && !hasAppRole("admin") && !hasAppRole("gvcn"))
    return;
  let c = cls(),
    rec = { ...(lookup(type, id) || {}), ...seed },
    opts = FIELDS[type];
  if (type === "teacherAccount" && !id)
    Object.assign(rec, {
      active: true,
      classId: c.id,
      name: c.teacher,
      email: c.email,
    });
  if (type === "userRoles" && !id)
    Object.assign(rec, { name: "", email: "", roles: [], grades: [], active: true });
  if (!opts) return;
  $('modalSaveNext').hidden=type!=='m02';
  $('deleteAppointmentButton').hidden=true;
  resetEvidenceEditor();
  ui.editing = { type, id, seed, classId:c.id, month:ui.month,
    epoch:cloud.epoch, owner:auth.email, classObject:c,
    baseline:stableString(lookup(type,id)||{}) };
  if (type === 'm01') {
    const appointments=studentAppointments(c,ui.month,id);
    const selected=seed.addAppointment?undefined:appointments.find(a=>a.id===(seed.appointmentId||appointments[0]?.id));
    ui.editing.seed={...seed,appointmentId:selected?.id||'',addAppointment:!selected};
    rec=selected?{...selected}:{priority:mdata(c).schedule[id]?.priority===true||appointments.some(a=>a.priority===true)};
  }
  if (!id && type === "m02") Object.assign(rec, {
    actual:workToday(), progressEvidence:"Chưa đủ căn cứ", needsCoop:"Không", cooperation:"Chưa cần", ...rec,
  });
  if (!id && type === "m03") {
    rec.date ||= workToday();
    rec.channel ||= "Tin nhắn";
    rec.recipient ||= "Mẹ";
  }
  if (type==='m02') ui.editing.meetingInitial=meetingEditorValues(rec);
  if(type==='profile'&&!id)rec.code=nextProfileCode(c,rec.startMonth||ui.month,rec.studentId);
  // Bản nháp chỉ được áp khi còn cùng baseline; ưu tiên nội dung giáo viên chưa lưu.
  const restored = restoreEditorDraft();
  if (restored) Object.assign(rec, restored);
  if(['m02','m03'].includes(type))initEvidenceEditor(rec);
  if(type==='profile'&&!id){rec.code=nextProfileCode(c,rec.startMonth||ui.month,rec.studentId);rec.result ||= 'Đang theo dõi';}
  $("discardDraftBtn").hidden = !DRAFT_TYPES.includes(type);
  $("editorDraftStatus").textContent = restored ? "Đã khôi phục bản nháp trên máy này. Chưa ghi vào báo cáo." : "";
  $("modalTitle").textContent =
    MODAL_TITLES[type] + (id ? " · Chỉnh sửa" : "");
  if (type === "m01") {
    if (!c.students.some(s=>s.id===id)) return;
    ui.editing.schedule = scheduleEditorState(rec);
    $("modalTitle").textContent = "Hẹn gặp · " + studentName(c,id);
    renderScheduleEditor();
    $("editor").showModal();
    $("modalBody").scrollTop = 0;
    return;
  }
  let h = "",advanced="";
  if(type==='m02') {
    // Chỉ đổi thứ tự hiển thị; không sửa FIELDS hay cấu trúc bản ghi lưu/xuất báo cáo.
    const order=['studentId','actual','previousReview','concern','participation','progressEvidence','goal','action'];
    opts=[...opts].sort((a,b)=>(order.includes(a[0])?order.indexOf(a[0]):99)-(order.includes(b[0])?order.indexOf(b[0]):99));
  }
  if (type === "m05detail") {
    h += `<div class="footnote wide">Lượt gặp: ${esc(displayDateText(rec.actual || ""))}</div>`;
  }
  if (type === "userRoles")
    h += `<div class="footnote wide">Phân công GVCN được quản lý trong mục Quản lý GVCN; vai trò GVCN hiện có không thể bị bỏ tại đây.</div>`;
  for (let [key, label, kind, required, options] of opts) {
    if(type==='m02'&&['studentId','previousReview','concern','goal'].includes(key)){
      const titles={studentId:'1. Thông tin cuộc gặp',previousReview:'2. Nhận xét lần trước',concern:'3. Nội dung mới',goal:'4. Mục tiêu tiếp theo'};
      h+=`<h3 class="wide meeting-section-title" ${key==='previousReview'?'id="previousReviewHeading"':''}>${titles[key]}</h3>`;
      if(key==='previousReview'){
        const initial=meetingEditorValues(rec);
        h+=`<details id="previousReviewReference" class="wide meeting-history"><summary>Tham khảo lần gặp trước</summary><div id="previousMeetingPanel">${previousMeetingPanel(c,rec.studentId,ui.month,id,initial.actualDateTime)}</div></details>`;
      }
    }
    let value = rec[key] ?? (kind === "boolean" ? false : "");
    let control = "";
    let req = required ? "required" : "";
    if (type==='m02' && key==='actual') {
      control=meetingTimeControls(rec);
    } else if(type==='m02' && key==='goal') {
      control=meetingGoalControls(rec);
    } else if(type==='m02' && key==='progressEvidence') {
      control=meetingProgressControls(value);
    } else if(type==='m02' && MEETING_SUGGESTIONS[key]) {
      control=meetingSuggestionControls(key,value);
    } else if(type==='profile'&&key==='code'){
      control=`<input name="code" value="${esc(rec.code||'')}" readonly aria-label="Mã phiếu tự động" placeholder="Tự động tạo khi lưu">`;
    } else if (kind === "boolean") {
      control = `<select name="${key}"><option value="0" ${value ? "" : "selected"}>Không</option><option value="1" ${value ? "selected" : ""}>Có</option></select>`;
    } else if (kind === "roles") {
      const current = Array.isArray(value) ? value : [];
      control = `<div class="stack">${Object.entries(ROLE_NAMES)
        .map(([role, roleLabel]) => {
          const fixedGvcn = role === "gvcn" && rec.teacherId;
          const managedByTeacherPage = role === "gvcn" && !rec.teacherId;
          return `<label class="filterline"><input type="checkbox" name="roles" value="${role}" ${current.includes(role) ? "checked" : ""} ${fixedGvcn || managedByTeacherPage ? "disabled" : ""}> ${esc(roleLabel)}</label>${fixedGvcn ? `<input type="hidden" name="roles" value="gvcn">` : ""}`;
        })
        .join("")}</div>`;
    } else if (kind === "grades") {
      const current = Array.isArray(value) ? value.map(String) : [];
      control = `<div class="filterline">${Object.keys(GRADES)
        .map(
          (grade) =>
            `<label><input type="checkbox" name="grades" value="${grade}" ${current.includes(grade) ? "checked" : ""}> Khối ${grade}</label>`,
        )
        .join("")}</div>`;
    } else if (type === "userRoles" && key === "email" && id) {
      control = `<input name="${key}" type="email" value="${esc(value)}" readonly>`;
    } else if (kind === "students") {
      control = `<select name="${key}" data-choice-mode="dropdown" ${req} onchange="${type==='profile'?'updateProfileCode()':'updateMeetingFields()'}"><option value="">— Chọn học sinh —</option>${c.students.map((s) => `<option value="${s.id}" ${value === s.id ? "selected" : ""}>${esc(s.name)}</option>`).join("")}</select>`;
    } else if (kind === "classes") {
      control = `<select name="${key}" ${req}>${CLASSES.map((classId) => `<option value="${classId}" ${value === classId ? "selected" : ""}>${classId}</option>`).join("")}</select>`;
    } else if (kind === "profiles") {
      control = `<select name="${key}" onchange="updateMeetingFields()"><option value="">— Không liên kết —</option>${c.profiles.map((p) => `<option value="${p.id}" data-student="${p.studentId}" ${value === p.id ? "selected" : ""}>${esc(p.code)} · ${esc(studentName(c, p.studentId))}</option>`).join("")}</select>`;
    } else if (kind === "months") {
      control = `<select name="${key}" ${type==='profile'?'data-choice-mode="dropdown" onchange="updateProfileCode()"':'data-choice-layout="months-row"'}>${MONTHS.map((s) => `<option value="${s}" ${(value || ui.month) === s ? "selected" : ""}>${s}</option>`).join("")}</select>`;
    } else if (kind === "select") {
      control = `<select name="${key}" ${type==='m03'&&key==='channel'||type==='profile'&&key==='result'?'data-choice-layout="row-five"':''} ${req} ${key==="needsCoop"?'onchange="updateMeetingFields()"':''}><option value="" ${!value ? "selected" : ""}>— Chọn —</option>${options.map((s) => `<option value="${esc(s)}" ${value === s ? "selected" : ""}>${esc(s)}</option>`).join("")}</select>`;
    } else if (kind === "textarea") {
      control = `<textarea name="${key}" ${req} placeholder="${esc(label)}">${esc(value)}</textarea>`;
    } else
      control = `<input name="${key}" type="${kind}" value="${esc(value)}" ${req} placeholder="${esc(label)}">`;
    if(type==='m03'&&key==='reply')control+=`<div class="meeting-suggestions"><button type="button" class="btn small" onclick="suggestParentNoReply()">Phụ huynh chưa phản hồi</button></div>`;
    const fieldHtml=`<div data-field="${key}" class="field ${kind === "textarea" || kind === "months" || type==='m02'&&['actual','progressEvidence'].includes(key) || type==='m03'&&key==='channel' || type==='profile'&&key==='result' ? "wide" : ""}"><label>${esc(label)}${required ? " *" : ""}</label>${control}</div>`;
    if(type==='m02'&&['cooperation','needsCoop','profileId','profileProgress','profileNext'].includes(key))advanced+=fieldHtml;
    else h+=fieldHtml;
    if(type==='m02'&&key==='actual')h+=evidenceEditorHtml();
  }
  if(type==='m03')h+=evidenceEditorHtml();
  if (type === "m02")
    h += `<details id="meetingExtra" class="wide meeting-extra" ${rec.needsCoop==='Có'||rec.profileId?'open':''}><summary>Phối hợp & liên kết Mẫu 5</summary><div class="fieldgrid">${advanced}</div></details>`;
  $("modalBody").innerHTML = `<div class="fieldgrid">${h}</div>`;
  if(['m02','m03'].includes(type))renderEvidenceEditor();
  updateMeetingFields();
  refreshButtonChoices($("entryForm"));
  $("editor").showModal();
  $("modalBody").scrollTop=0;
}
/**
 * Kiểm tra lại ngữ cảnh, chuyển FormData sang bản ghi nghiệp vụ và lưu. Chỉ đóng/xóa bản nháp sau
 * khi lưu cục bộ thành công.
 */
// Chặn nhấp đúp trong toàn bộ luồng xác thực/tải ảnh/lưu; retry vẫn dùng bản chờ đã tạo.
let editorSubmitPromise=null;
function submitForm(e){
  e.preventDefault();
  if(editorSubmitPromise)return editorSubmitPromise;
  editorSubmitPromise=submitFormInternal(e).finally(()=>{editorSubmitPromise=null;});
  return editorSubmitPromise;
}
async function submitFormInternal(e) {
  e.preventDefault();
  if (!ui.editing) return;
  if (!editorContextCurrent()) {
    appAlert("Lớp, tháng hoặc dữ liệu đã thay đổi. Hãy đóng và mở lại biểu mẫu; bản nháp trên máy được giữ lại.");
    return;
  }
  let { type, id } = ui.editing;
  if (
    cloud.busy ||
    (["student", "teacherAccount", "userRoles"].includes(type)
      ? !canEditSetup()
      : !editable())
  ) {
    toast("Không có quyền sửa hoặc biểu mẫu đã khóa.");
    return;
  }
  let fd = new FormData(e.currentTarget),
    fields = FIELDS[type],
    record = {};
  fields.forEach(([key, label, kind]) => {
    let v = fd.get(key);
    record[key] =
      kind === "roles" || kind === "grades" || kind === "choices"
        ? typeof fd.getAll === "function"
          ? fd.getAll(key)
          : v
            ? [v]
            : []
        : kind === "boolean"
        ? v === "1"
        : typeof v === "string"
          ? v.trim()
          : "";
  });
  if(type==='m02') {
    try { record=serializeMeetingInputs(fd,record); }
    catch(error) { appAlert(error.message);return; }
    const target=meetingReportMonth(record);
    if(!MONTHS.includes(target)){appAlert('Ngày gặp phải thuộc năm học đang quản lý.');return;}
    if(!hasAppRole('admin')&&!['draft','returned'].includes(mdata(cls(),target,false).approval.state)){
      appAlert('Báo cáo tháng '+target+' đã khóa. Hãy liên hệ BGH trước khi chuyển cuộc gặp.');return;
    }
  }
  let releaseEvidenceLoading;
  if(['m02','m03'].includes(type)){
    const editor=ui.editing;
    if(editor.evidence?.busy)return toast('Đang xử lý ảnh. Vui lòng chờ.');
    const saveButton=$('modalSave'),saveLabel=saveButton.innerHTML;
    const releaseUpload=beginPageLoading('Đang lưu dữ liệu, vui lòng chờ...');
    releaseEvidenceLoading=releaseUpload;let uploaded=false;
    saveButton.disabled=true;saveButton.setAttribute('aria-busy','true');
    saveButton.innerHTML='<span class="request-spinner" aria-hidden="true"></span> Đang lưu…';
    $('modalBody').inert=true;
    try{
      record.evidenceImages=await uploadConnectionEvidence(editor,(done,total,message)=>releaseUpload.update(Math.round(done/Math.max(total,1)*70),message),type==='m02'?meetingReportMonth(record):editor.month);
      if(!evidenceCurrent(editor))return;
      uploaded=true;releaseUpload.update(70,'Đang lưu dữ liệu, vui lòng chờ...');
    }catch(error){appAlert(error.message);return;}
    finally{if(!uploaded)releaseUpload(false);saveButton.disabled=false;saveButton.removeAttribute('aria-busy');saveButton.innerHTML=saveLabel;$('modalBody').inert=false;}
  }
  if (type === "userRoles") {
    if (!record.roles.includes("lead")) record.grades = [];
    $("modalSave").disabled = true;
    try {
      if ((await saveUserRole({ ...record, id })) === false) return;
      $("editor").close();
      ui.editing = null;
      render();
      toast("Đã cập nhật vai trò trên Firebase.");
    } catch (error) {
      appAlert(error.message);
    } finally {
      $("modalSave").disabled = false;
    }
    return;
  }
  if (type === "teacherAccount") {
    $("modalSave").disabled = true;
    try {
      await saveTeacherAccount({ ...record, id });
      $("editor").close();
      ui.editing = null;
      render();
      toast(
        cloud.ready
          ? "Đã lưu GVCN và phân công trên Firebase."
          : "Đã lưu GVCN và phân công trên trình duyệt.",
      );
    } catch (error) {
      appAlert(error.message);
    } finally {
      $("modalSave").disabled = false;
    }
    return;
  }
  let c = cls(),
    m = mdata();
  const beforeSave = JSON.parse(JSON.stringify(c));
  if (type === "teacher") {
    c.teacher = record.teacher;
    c.email = record.email;
  } else if (type === "student") {
    if (
      c.students.some(
        (x) =>
          ((record.code && x.code === record.code) ||
            (x.name.toLowerCase() === record.name.toLowerCase() &&
              (!record.code || !x.code))) &&
          x.id !== id,
      )
    ) {
      appAlert(
        "Tên hoặc mã học sinh trùng. Hai học sinh cùng tên cần mã học sinh riêng để phân biệt.",
      );
      return;
    }
    if (id) Object.assign(lookup("student", id), record);
    else c.students.push({ ...record, id: newID() });
  } else if (type === "m01") {
    try { m.schedule[id] = buildScheduleRecord(c,ui.month,id,record); }
    catch(error) { appAlert(error.message); return; }
  } else if (type === "m05detail") {
    let meeting = lookup(type, id);
    Object.assign(meeting, record);
  } else if (type === "profile") {
    if(!id){record.code=nextProfileCode(c,record.startMonth||ui.month,record.studentId);record.result ||= 'Đang theo dõi';}
    else record.code=lookup(type,id).code;
    if (!id && c.profiles.length >= 40) {
      appAlert("File Excel mẫu chỉ có tối đa 40 hồ sơ M05/lớp.");
      return;
    }
    if (c.profiles.some((x) => x.code === record.code && x.id !== id)) {
      appAlert("Mã phiếu M05 đã tồn tại.");
      return;
    }
    if (id) Object.assign(lookup(type, id), record);
    else c.profiles.push({ ...record, id: newID() });
    ui.profileId = id || c.profiles.at(-1).id;
  } else {
    if (type === "plans" && ui.editing.seed?.sourcePlanId) {
      const {sourceMonth,sourcePlanId}=ui.editing.seed;
      const source=mdata(c,sourceMonth,false).plans.find(p=>p.id===sourcePlanId);
      if (!source || source.studentId!==record.studentId || source.result==="Đạt" ||
          m.plans.some(p=>p.sourceMonth===sourceMonth&&p.sourcePlanId===sourcePlanId)) {
        appAlert("Kế hoạch gốc đã thay đổi hoặc đã được chuyển tiếp. Hãy kiểm tra lại.");
        return;
      }
      Object.assign(record,{sourceMonth,sourcePlanId});
    }
    if (type === "m02" && record.needsCoop === "Không") record.cooperation = "Chưa cần";
    const linkedAppointment=type==='m02'?(ui.editing.seed?.appointmentId||(id?lookup(type,id)?.appointmentId:'')):'';
    if (linkedAppointment) {
      const appointment=studentAppointments(c,ui.month,record.studentId).find(a=>a.id===linkedAppointment);
      if (!appointment || m.meetings.some(r=>r.id!==id&&r.appointmentId===appointment.id)) {
        appAlert('Lịch hẹn đã thay đổi hoặc đã ghi nhận cuộc gặp. Hãy mở lại danh sách.');return;
      }
      record.appointmentId=appointment.id;
    }
    if (type === "m02" && record.profileId) {
      let profile = c.profiles.find((x) => x.id === record.profileId);
      if (!profile || profile.studentId !== record.studentId) {
        appAlert("Phiếu M05 phải thuộc đúng học sinh của lượt gặp.");
        return;
      }
      if ((!record.profileProgress || !record.profileNext)&&!record.evidenceImages?.length) {
        appAlert(
          "Đã liên kết M05: cần nhập Tiến bộ/khó khăn và Mốc kiểm tra tiếp theo.",
        );
        return;
      }
    }
    if(type==='plans')m.notes.supportReview='needed';
    if (id) Object.assign(lookup(type, id), record);
    else
      m[{ m02: "meetings", m03: "connections" }[type] || type].push({
        ...record,
        id: newID(),
      });
  }
  let savedMonth=ui.month;
  if(type==='m02'){
    try{savedMonth=placeActualMeeting(c,ui.month,id?lookup(type,id):m.meetings.at(-1));}
    catch(error){Object.assign(c,beforeSave);releaseEvidenceLoading?.(false);appAlert(error.message);return;}
  }
  if (!save()) {
    releaseEvidenceLoading?.(false);
    Object.assign(c,beforeSave);
    toast("Chưa lưu được dữ liệu. Giữ biểu mẫu mở và xuất bản sao trước khi tải lại.");
    return;
  }
  releaseEvidenceLoading?.();
  clearEditorDraft();
  ui.month=savedMonth;
  const nextStudent=type==='m02'&&e.submitter?.id==='modalSaveNext'?record.studentId:'';
  resetEvidenceEditor();
  $("editor").close();
  ui.editing = null;
  render();
  toast(cloud.ready ? "Đã giữ bản trên máy. Đang lưu lên hệ thống…" : "Đã lưu trên thiết bị này, chưa lưu lên hệ thống.");
  if(nextStudent)openNextMeeting(nextStudent);
}
/**
 * Xác nhận trước khi xóa và bảo vệ các liên kết nghiệp vụ; hoàn tác thay đổi trong RAM nếu lưu
 * thất bại.
 */
async function removeRecord(type, id) {
  if (cloud.busy) return;
  if (!editable() && type !== "student") return;
  if (!canEditSetup() && type === "student") return;
  let c = cls(),
    m = mdata();
  let r = lookup(type, id);
  if (!r) return;
  let name = r.studentId ? studentName(c, r.studentId) : r.name || r.code;
  if (
    !await appConfirm(
      ['m02','m03'].includes(type)&&r.evidenceImages?.length?`Xóa bản ghi của "${name}" và các ảnh minh chứng? Ảnh không còn được sử dụng sẽ bị xóa vĩnh viễn; bản sao lưu không khôi phục được ảnh.`:`Xóa mục "${name}"? Thao tác này không thể hoàn tác nếu chưa có bản sao lưu.`,
    )
  )
    return;
  const beforeDelete=JSON.parse(JSON.stringify(c));
  if (type === "student") {
    if (hasStudentReferences(c, id)) {
      appAlert(
        "Học sinh đã có dữ liệu liên quan. Hãy giữ hồ sơ và cập nhật danh sách theo quy trình quản trị, tránh mất dữ liệu.",
      );
      return;
    }
    c.students = c.students.filter((x) => x.id !== id);
    delete m.schedule[id];
  } else if (type === "profile") {
    if (
      !(hasAppRole('admin')||isAdminClassEditing()) && Object.values(c.months).some((mm) =>
        (mm.meetings || []).some((x) => x.profileId === id),
      )
    ) {
      appAlert("Hãy bỏ liên kết M05 ở từng lượt M02 trước khi xóa phiếu.");
      return;
    }
    c.profiles = c.profiles.filter((x) => x.id !== id);
    if(hasAppRole('admin')||isAdminClassEditing())for(const mm of Object.values(c.months))for(const meeting of mm.meetings||[])if(meeting.profileId===id){
      delete meeting.profileId;
    }
    ui.profileId = "";
  } else {
    let key = { m02: "meetings", m03: "connections" }[type] || type;
    m[key] = m[key].filter((x) => x.id !== id);
    if(type==='m02'){
      const old=m.schedule[r.studentId];
      if(old)m.schedule[r.studentId]=appointmentRollup(old,studentAppointments(c,ui.month,r.studentId).filter(a=>a.sourceMeetingId!==id));
    }
  }
  if(!save()){Object.assign(c,beforeDelete);return;}
  render();toast('Đã xóa dữ liệu.');
}
