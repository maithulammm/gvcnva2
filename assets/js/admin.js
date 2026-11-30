"use strict";

/** Chỉ Admin thấy trạng thái và thao tác liên kết kho ảnh tập trung. */
function renderStorageSettings(){
  const status=ui.storageStatus;
  return `<section class="data-panel"><div class="data-panel-heading"><span class="data-icon data-icon-photo" aria-hidden="true"></span><div><span class="data-eyebrow">ẢNH MINH CHỨNG</span><h3>OneDrive công vụ</h3></div><span id="storageStatusBadge" class="data-badge ${status?.connected?'is-ready':''}">${status?.connected?'Đã kết nối':'Chưa xác nhận'}</span></div>
    <p id="storageStatusText" class="data-description">${status?esc(status.connected?'Chủ kho: '+status.ownerEmail:status.configured?'Chưa kết nối tài khoản chủ kho ảnh.':'Máy chủ chưa có đủ cấu hình kho ảnh.'):'Đang kiểm tra kết nối…'}</p>
    <p class="data-note">Ảnh của các lớp được lưu trong kho chung; GVCN sử dụng ngay trong biểu mẫu.</p>
    <div class="data-panel-actions"><button type="button" class="btn" id="connectStorageButton" onclick="connectSchoolStorage()" ${!cloud.ready||status?.canConnect===false?'disabled':''}>${status?.connected?'Kết nối lại OneDrive':'Kết nối OneDrive của tôi'}</button>${btn('Kiểm tra kết nối','loadStorageStatus()')}</div></section>`;
}
async function loadStorageStatus(){
  if(!canEditSetup()||!cloud.ready||ui.storageStatusLoading)return;
  const epoch=cloud.epoch,owner=auth.email;ui.storageStatusLoading=true;
  try{
    const status=await databaseRequest('/evidence/admin/status','GET',undefined,{silent:true});
    if(epoch!==cloud.epoch||owner!==auth.email||!canEditSetup())return;
    ui.storageStatus=status;
    const text=$('storageStatusText');if(text)text.textContent=status.connected?'Đã kết nối · '+status.ownerEmail:status.configured?'Chưa kết nối tài khoản chủ kho ảnh.':'Máy chủ chưa có đủ Client ID / Client Secret cho kho ảnh.';
    const button=$('connectStorageButton');if(button){button.disabled=!status.configured||!status.canConnect;button.textContent=status.connected?'Kết nối lại OneDrive':'Kết nối OneDrive của tôi';}
    const badge=$('storageStatusBadge');if(badge){badge.textContent=status.connected?'Đã kết nối':'Chưa kết nối';badge.className='data-badge'+(status.connected?' is-ready':' is-warning');}
  }catch(error){const text=$('storageStatusText');if(text)text.textContent=error.message;}
  finally{if(epoch===cloud.epoch)ui.storageStatusLoading=false;}
}
async function connectSchoolStorage(){
  if(!canEditSetup()||!cloud.ready)return;
  const owner=auth.email,epoch=cloud.epoch,button=$('connectStorageButton');if(button)button.disabled=true;
  try{
    await flushCloud();
    const result=await databaseRequest('/evidence/admin/connect','POST',{returnUrl:currentRedirectUri()});
    if(owner!==auth.email||epoch!==cloud.epoch||!canEditSetup()||ui.page!=='database')return;
    const url=new URL(result.url);
    if(url.origin!=='https://login.microsoftonline.com')throw Error('Địa chỉ kết nối Microsoft không hợp lệ.');
    window.location.assign(url.href);
  }catch(error){appAlert(error.message);if(button)button.disabled=false;}
}
function handleStorageReturn(){
  const hash=window.location?.hash||'';
  if(!['#evidence-connected','#evidence-connect-error'].includes(hash)||!hasAppRole('admin'))return;
  window.history?.replaceState?.(null,'',window.location.pathname+window.location.search);
  ui.storageStatus=null;navTo('database');
  if(hash==='#evidence-connected')toast('Đã kết nối kho ảnh. Bạn có thể thử tải minh chứng ở Mẫu 3.');
  else appAlert('Chưa hoàn tất kết nối kho ảnh. Hãy chọn đúng tài khoản chủ kho; nếu Microsoft yêu cầu quản trị viên phê duyệt thì chính sách trường chưa cho phép tự cấp quyền.');
}

async function loadRecovery(){
  if(!hasAppRole('admin')||!cloud.ready)return;
  const context=dialogContext(),id=ui.classId;
  try{
    const data=await databaseRequest('/recovery/'+id,'GET');
    if(Object.keys(context).some(k=>context[k]!==dialogContext()[k])||ui.page!=='database')return;
    ui.recovery=data;
    $('recoveryPanel').innerHTML=`<h3>Lớp ${esc(id)}</h3><p>30 bản hằng ngày và 20 phiên bản gần nhất. Khôi phục sẽ thay dữ liệu lớp bằng bản được chọn.</p>${Object.entries(data.snapshots).sort((a,b)=>b[1].at.localeCompare(a[1].at)).map(([key,s])=>`<p>${esc(displayDateText(s.at))} · ${esc(s.actor)} · Phiên bản ${s.revision} <button type="button" class="btn small" onclick="downloadRecovery('${key}')">Tải JSON</button> <button type="button" class="btn small danger" onclick="restoreRecovery('${key}')">Khôi phục</button></p>`).join('')||'<p>Chưa có bản sao lưu.</p>'}<h3>Lịch sử thay đổi</h3>${data.audit.map(a=>`<p>${esc(displayDateText(a.at))} · ${esc(a.actor)} · ${esc(a.action)} ${(a.changes||[]).map(x=>esc(x.operation+" ? "+x.record)).join("; ")}</p>`).join('')}`;
  }catch(error){appAlert('Chưa tải được lịch sử. API mới cần được triển khai: '+error.message);}
}
function downloadRecovery(key){
  const data=ui.recovery;if(!hasAppRole('admin')||!data?.snapshots[key])return;
  downloadFile(new Blob([JSON.stringify(data.snapshots[key],null,2)],{type:'application/json'}),`Sao_luu_${data.classId}_${key}.json`);
}
async function restoreRecovery(key){
  const data=ui.recovery;if(!hasAppRole('admin')||!data?.snapshots[key]||ui.classId!==data.classId)return;
  if(!await appConfirm(`Khôi phục lớp ${data.classId} về phiên bản ${data.snapshots[key].revision}? Dữ liệu hiện tại sẽ được sao lưu trước khi thay thế.`))return;
  if(ui.recovery!==data||!hasAppRole('admin')||ui.classId!==data.classId)return;
  try{useBootstrap(await databaseRequest('/recovery/'+data.classId,'POST',{key,revision:data.revision}));render();toast('Đã khôi phục dữ liệu lớp.');}catch(error){appAlert(error.message);}
}

// Admin teacher assignments and database settings.

function renderTeachers() {
  if (!hasAppRole("admin")) return "";
  const teachers = Object.values(appData.teachers || {}).sort((a, b) =>
    a.classId.localeCompare(b.classId, undefined, { numeric: true }),
  );
  return `<div class="section-head"><h2>Danh sách GVCN · ${teachers.length} giáo viên</h2><div class="actions">${btn("＋ Thêm GVCN", "openModal('teacherAccount')", "primary")}${cloud.ready ? btn("Tải dữ liệu mới", "refreshCloud()") : ""}</div></div>
    <section class="card no-pad"><div class="table-wrap"><table><thead><tr><th>Họ tên</th><th>Email Microsoft</th><th>Lớp</th><th>Trạng thái</th><th>Thao tác</th></tr></thead><tbody>${teachers.map((t) => `<tr><td>${esc(t.name)}</td><td>${esc(t.email)}</td><td>${esc(t.classId)}</td><td>${statusTag(t.active !== false ? "Đang hoạt động" : "Ngừng hoạt động")}</td><td class="actions-cell">${btn("Sửa", `openModal('teacherAccount','${t.id}')`, "small")}${btn("Học sinh", `openClassStudents('${t.classId}')`, "small")}${btn("Xóa", `deleteTeacherAccount('${t.id}')`, "small danger")}</td></tr>`).join("") || '<tr><td colspan="5"><div class="empty">Chưa có GVCN trong danh sách quản lý. Bấm Thêm GVCN để bắt đầu.</div></td></tr>'}</tbody></table></div></section>`;
}

function renderUsers() {
  if (!hasAppRole("admin")) return "";
  const users = [...(appData.users || [])].sort((a, b) =>
    a.email.localeCompare(b.email),
  );
  const rows = users
    .map((user) => {
      const roles = assignmentRoles(user)
        .map((role) => ROLE_NAMES[role] || role)
        .join(" · ");
      const grades = assignedGrades(user);
      const scope = user.classId
        ? `Lớp ${user.classId}`
        : grades.length
          ? `Khối ${grades.join(", ")}`
          : "Toàn trường";
      return `<tr><td><b>${esc(user.name || user.email)}</b></td><td>${esc(user.email)}</td><td>${esc(roles)}</td><td>${esc(scope)}</td><td>${statusTag(user.active !== false ? "Đang hoạt động" : "Ngừng hoạt động")}</td><td>${btn("Sửa vai trò", `openModal('userRoles','${esc(user.email)}')`, "small")}</td></tr>`;
    })
    .join("");
  return `<div class="section-head"><h2>Tài khoản & vai trò · ${users.length} tài khoản</h2><div class="actions">${cloud.ready ? btn("＋ Thêm tài khoản", "openModal('userRoles')", "primary") + btn("Nhập danh sách đã chuẩn bị", "$('directoryInput').click()") : ""}</div></div>
    ${cloud.ready ? `<section class="card no-pad"><div class="table-wrap"><table><thead><tr><th>Họ tên</th><th>Email công vụ</th><th>Vai trò</th><th>Phạm vi</th><th>Trạng thái</th><th>Thao tác</th></tr></thead><tbody>${rows || '<tr><td colspan="6"><div class="empty">Chưa có tài khoản được phân công.</div></td></tr>'}</tbody></table></div></section>` : '<section class="card"><p class="help">Kết nối Firebase để xem và quản lý vai trò máy chủ.</p></section>'}`;
}

async function saveUserRole(record) {
  if (!canEditSetup() || !cloud.ready)
    throw Error("Cần quyền Admin và kết nối Firebase để quản lý vai trò.");
  record.email = record.email.toLowerCase().trim();
  const previous = (appData.users || []).find(
    (user) => user.email === record.email,
  );
  const previousRoles = assignmentRoles(previous);
  const gained = record.roles.filter((role) => !previousRoles.includes(role));
  if (
    gained.some((role) => ["admin", "bgh", "lead"].includes(role)) &&
    !await appConfirm(
      `Cấp vai trò ${gained.map((role) => ROLE_NAMES[role]).join(", ")} cho ${record.email}? Vai trò này mở quyền truy cập theo phạm vi được nêu.`,
    )
  )
    return false;
  await flushCloud();
  cloud.busy = true;
  try {
    useBootstrap(await databaseRequest("/users", "POST", record));
  } finally {
    cloud.busy = false;
  }
  return true;
}

async function importDirectoryFile(e) {
  const input = e.target,
    file = input.files?.[0];
  input.value = "";
  if (!file) return;
  if (!canEditSetup() || !cloud.ready) {
    appAlert("Chỉ Admin đang kết nối Firebase mới được nhập phân công.");
    return;
  }
  try {
    const data = JSON.parse(await file.text());
    if (
      data.schema !== 1 ||
      data.year !== YEARS ||
      !Array.isArray(data.teachers) ||
      !Array.isArray(data.users)
    )
      throw Error("Tệp phân công không đúng định dạng năm học 2026–2027.");
    if (
      !await appConfirm(
        `Nhập ${data.teachers.length} phân công GVCN và ${data.users.length} tài khoản vai trò lên Firebase? Lớp đã có GVCN khác hoặc tài khoản có quyền ngoài tệp sẽ bị từ chối, không ghi đè.`,
      )
    )
      return;
    await flushCloud();
    cloud.busy = true;
    try {
      useBootstrap(
        await databaseRequest("/directory/import", "POST", data),
      );
    } finally {
      cloud.busy = false;
    }
    render();
    toast(
      `Đã đồng bộ ${data.teachers.length} GVCN và ${data.users.length} tài khoản vai trò.`,
    );
  } catch (error) {
    appAlert("Không thể nhập phân công: " + error.message);
  } finally {
    cloud.busy = false;
    updateStorageNotice();
  }
}

function renderDatabaseSource(){
  const state=ui.databaseStatus,source=state?.source,ready=state?.connected&&!state?.error;
  return `<div class="data-panel-heading"><span class="data-icon data-icon-database" aria-hidden="true"></span><div><span class="data-eyebrow">NGUỒN LƯU CHÍNH</span><h3>${source==='supabase'?'Supabase':source==='firebase'?'Firebase':'Đang kiểm tra…'}</h3></div><span class="data-badge ${ready?'is-ready':state?.error?'is-warning':''}">${ready?'Đang hoạt động':state?.error?'Cần kiểm tra':'Chưa xác nhận'}</span></div>
    <p class="data-description">Hồ sơ lớp, học sinh và dữ liệu của 5 biểu mẫu GVCN.</p>
    <div class="data-source-message">${source==='supabase'?'Đã chuyển nguồn thành công. Dữ liệu mới được lưu trên Supabase.':source==='firebase'?'Dữ liệu hiện được lưu trên Firebase.':'Đang xác nhận nguồn dữ liệu từ máy chủ.'}</div>
    <div class="data-panel-actions">${btn('Kiểm tra kết nối','checkSupabaseConnection()')}</div><p id="supabaseStatus" class="data-feedback" role="status">${esc(state?.error||state?.message||'')}</p>`;
}
function renderDatabase() {
  if (!hasAppRole('admin')) return '';
  const source=ui.databaseStatus?.source;
  return `<div class="database-page"><header class="data-page-header"><div><h2>Dữ liệu & kết nối</h2><p>Nguồn lưu, ảnh minh chứng và sao lưu hệ thống.</p></div><button type="button" class="btn primary" id="checkDatabaseButton" onclick="checkDatabaseSystem()">Kiểm tra hệ thống</button></header>
    <div class="data-grid"><section class="data-panel data-primary" id="databaseSourcePanel">${renderDatabaseSource()}</section>${renderStorageSettings()}
    <section class="data-panel"><div class="data-panel-heading"><span class="data-icon data-icon-backup" aria-hidden="true"></span><div><span class="data-eyebrow">BẢO VỆ DỮ LIỆU</span><h3>Sao lưu & phục hồi</h3></div></div>
      <p class="data-description">Tải bản sao hoặc xem lịch sử của lớp ${esc(ui.classId)}.</p><div class="data-panel-actions">${btn('Xuất JSON sao lưu','jsonBackup()','primary')}${cloud.ready?btn('Lịch sử & khôi phục lớp','loadRecovery()'):''}</div><p class="data-note">JSON gồm dữ liệu đã tải trong phiên này; ảnh vẫn nằm trong kho OneDrive.</p></section>
    <section class="data-panel"><div class="data-panel-heading"><span class="data-icon data-icon-sync" aria-hidden="true"></span><div><span class="data-eyebrow">CẬP NHẬT PHIÊN LÀM VIỆC</span><h3>Đồng bộ dữ liệu</h3></div></div>
      <p class="data-description">Lấy dữ liệu mới nhất từ nguồn đang hoạt động.</p><div class="data-panel-actions">${cloud.ready?btn('Tải dữ liệu mới','refreshCloud()'):btn('Bật kết nối dữ liệu','enableFirebase()','primary')}${cloud.error||cloud.pending.size?btn('Thử đồng bộ lại','retryCloud()'):''}${cloud.pending.size?btn('Xuất phần chờ lưu','exportPendingDrafts()'):''}</div><p class="data-feedback ${cloud.error?'is-error':''}">${esc(cloud.error||(!cloud.ready?'Chưa kết nối dữ liệu dùng chung.':'Phần thay đổi được đồng bộ khi lưu biểu mẫu.'))}</p></section></div>
    <div id="recoveryPanel" class="data-recovery"></div>
    <section class="data-panel data-metrics"><div class="data-section-heading"><div><h3>Thống kê API</h3><p>24 giờ gần nhất · bao gồm các lượt trước khi chuyển nguồn.</p></div>${btn('Tải thống kê','loadApiMetrics()')}</div><div id="apiMetricsPanel"><p class="data-empty">Bấm Tải thống kê để kiểm tra thời gian xử lý và lỗi API.</p></div></section>
    <details class="data-panel data-migration" id="databaseMigrationPanel" ${source==='firebase'?'':'hidden'}><summary>Chuyển nguồn chính thức · QTV</summary>
      <p class="data-description">Chỉ dùng khi Firebase còn là nguồn chính. Cần bật bảo trì và giữ bản sao lưu đầy đủ trước khi chốt.</p><div class="data-panel-actions"><button type="button" class="btn" id="stageSupabaseButton" onclick="stageSupabaseData()">Sao chép thử & đối chiếu</button></div>
      <label class="data-checkbox"><input type="checkbox" id="cutoverBackupConfirmed"> Tôi đã xuất bản sao lưu đầy đủ từ Firebase và giữ file trên máy.</label>
      <div class="data-panel-actions">${btn('Chốt & đối chiếu lần cuối','finalizeSupabaseData()')}${btn('Kích hoạt Supabase','activateSupabaseData()','primary')}${btn('Kiểm tra nguồn hiện tại','checkCutoverStatus()')}${btn('Hủy khóa chốt','cancelSupabaseCutover()')}</div><div id="cutoverStatus" class="data-feedback" role="status"></div>
    </details>
    <details class="data-panel data-legacy" id="legacyDatabaseTools" ${source==='firebase'?'':'hidden'}><summary>Nhập dữ liệu cục bộ cũ</summary><p class="data-description">Chỉ nhập vào lớp trống. Giữ nguyên lớp đã có dữ liệu trên máy chủ.</p><div class="data-panel-actions">${btn('Xuất dữ liệu cục bộ ban đầu','exportLegacyData()')}${cloud.ready?btn('Chuyển dữ liệu cũ','migrateLegacyData()'):''}</div></details></div>`;
}
/** Cập nhật riêng trạng thái, không dựng lại cả trang làm mất phần đang mở. */
function updateDatabaseOverview(){
  if(ui.page!=='database')return;
  if($('databaseSourcePanel'))$('databaseSourcePanel').innerHTML=renderDatabaseSource();
  for(const id of ['databaseMigrationPanel','legacyDatabaseTools'])if($(id))$(id).hidden=ui.databaseStatus?.source!=='firebase';
}
async function loadDatabaseOverview(){
  if(!hasAppRole('admin')||!cloud.ready||ui.databaseStatusLoading)return;
  const epoch=cloud.epoch,owner=auth.email;ui.databaseStatusLoading=true;
  try{
    const results=await Promise.allSettled([databaseRequest('/supabase/cutover','GET',undefined,{silent:true}),databaseRequest('/supabase/status','GET',undefined,{silent:true})]);
    if(epoch!==cloud.epoch||owner!==auth.email||!hasAppRole('admin'))return;
    const [control,connection]=results,state={...ui.databaseStatus};
    if(control.status==='fulfilled')Object.assign(state,{source:control.value.source,frozen:control.value.frozen});
    state.connected=connection.status==='fulfilled'&&connection.value.connected;
    const failed=results.find(r=>r.status==='rejected');state.error=failed?failed.reason.message:'';
    state.message=state.error?'':state.source==='supabase'?'Supabase đã kết nối. Không cần chạy lại chuyển nguồn.':state.frozen?'Đang khóa ghi để chốt dữ liệu.':'Kết nối máy chủ đã được kiểm tra.';
    ui.databaseStatus=state;ui.databaseStatusLoaded=true;ui.databaseStatusEpoch=epoch;updateDatabaseOverview();
  }finally{ui.databaseStatusLoading=false;}
}
async function checkDatabaseSystem(){
  const button=$('checkDatabaseButton');if(button?.disabled)return;if(button)button.disabled=true;
  try{await Promise.allSettled([loadDatabaseOverview(),loadStorageStatus()]);}finally{if(button)button.disabled=false;}
}

async function checkSupabaseConnection(){await loadDatabaseOverview();}

async function loadApiMetrics(){
  if(!hasAppRole('admin')||!cloud.ready)return;
  const panel=$('apiMetricsPanel');if(!panel)return;
  panel.textContent='Đang tải thống kê…';
  try{
    const result=await databaseRequest('/metrics');
    panel.innerHTML=result.enabled?`<div class="table-wrap"><table><thead><tr><th>API</th><th>HTTP</th><th>Số request</th><th>TB (ms)</th><th>Lâu nhất (ms)</th><th>Chậm ≥ 3s</th></tr></thead><tbody>${result.rows.map(row=>`<tr><td>${esc(row.method+' '+row.route)}</td><td>${esc(row.status)}</td><td>${esc(row.requests)}</td><td>${esc(row.average_ms)}</td><td>${esc(row.max_ms)}</td><td>${esc(row.slow_requests)}</td></tr>`).join('')}</tbody></table></div>`:'Chưa bật thống kê API.';
  }catch(error){panel.textContent=error.message;}
}

async function stageSupabaseData(){
  if(!hasAppRole('admin')||!cloud.ready)return;
  if(cloud.pending.size||cloud.worker){await appAlert('Hãy hoàn tất lưu dữ liệu đang sửa trước khi chuyển thử.');return;}
  if(!await appConfirm('Sao chép dữ liệu Firebase sang bản thử Supabase và đối chiếu? Firebase vẫn là nguồn chính.'))return;
  const button=$('stageSupabaseButton'),panel=$('supabaseStatus');if(button?.disabled)return;
  if(button)button.disabled=true;
  const release=beginPageLoading('Đang sao chép thử sang Supabase…');let completed=false;
  try{
    const status=await databaseRequest('/supabase/status');
    if(status.activeDataSource==='supabase'){
      ui.databaseStatus={...ui.databaseStatus,source:'supabase',connected:true,error:'',message:'Supabase đã là nguồn chính. Không cần sao chép thử lại.'};updateDatabaseOverview();return;
    }
    if(!status.storageReady)throw Error('Cần chạy migration 0002_transactional_storage.sql trên Supabase trước.');
    let result=await databaseRequest('/supabase/stage','POST',{operation:'begin'});
    if(result.done&&await appConfirm('Bản sao thử trước đã hoàn tất. Tạo bản sao thử mới từ dữ liệu Firebase hiện tại?'))
      result=await databaseRequest('/supabase/stage','POST',{operation:'begin',restart:true});
    while(!result.done){
      if(panel)panel.textContent=`Đang sao chép và kiểm tra ${result.next}/${result.total} phần (${Math.floor(result.next*100/result.total)}%). Có thể tiếp tục nếu gián đoạn.`;
      const next=databaseRequest('/supabase/stage','POST',{operation:'step',session:result.session});
      $('requestLoadingText').textContent=`Đang sao chép ${result.next}/${result.total} phần (${Math.floor(result.next*100/result.total)}%)…`;
      result=await next;
    }
    completed=true;
    if(panel)panel.textContent=`Đã đối chiếu từng phần: ${result.classes} lớp, ${result.students} học sinh, ${result.months} tháng/lớp (100%). Đây chưa phải bản chốt cùng một thời điểm; Firebase vẫn là nguồn chính.`;
  }catch(error){if(panel)panel.textContent=error.message+' Bấm Sao chép thử & đối chiếu để tiếp tục từ phần đã lưu.';await appAlert(error.message);}
  finally{release(completed);if(button)button.disabled=false;}
}

// Chốt là hai lượt thật: sao chép từng nhánh, sau đó đọc lại nguồn/đích để so
// khớp. Khi mạng gián đoạn, checkpoint trên máy chủ cho phép tiếp tục an toàn.
let cutoverBusy=false;
async function checkCutoverStatus(){
  if(!actualMaintenanceAdmin()||!cloud.ready)return;
  try{
    const state=await databaseRequest('/supabase/cutover');
    if($('cutoverStatus'))$('cutoverStatus').textContent=`Nguồn chính: ${state.source==='supabase'?'Supabase':'Firebase'}. ${state.frozen?'Đang khóa ghi để chốt.':'Không khóa chốt.'} ${state.active} lượt đang chạy.`;
    return state;
  }catch(error){if($('cutoverStatus'))$('cutoverStatus').textContent=error.message;}
}
async function finalizeSupabaseData(){
  if(!actualMaintenanceAdmin()||!cloud.ready||cutoverBusy)return;
  if(!$('cutoverBackupConfirmed')?.checked){await appAlert('Hãy xác nhận đã xuất bản sao lưu đầy đủ từ Firebase.');return;}
  if(cloud.pending.size||cloud.worker){await appAlert('Hãy hoàn tất lưu hoặc xuất phần đang chờ trước khi chốt.');return;}
  if(!await appConfirm('Khóa ghi cho cả QTV, chờ lượt đang chạy và chốt bản sao cuối cùng? Cần giữ bảo trì bật.'))return;
  cutoverBusy=true;const release=beginPageLoading('Đang khóa ghi và chờ lượt đang chạy…');let completed=false;
  try{
    let state=await databaseRequest('/supabase/cutover','POST',{operation:'freeze'});
    for(let n=0;state.active&&n<20;n++){
      release.update(0,`Đang đợi ${state.active} lượt hoàn tất…`);
      await new Promise(resolve=>setTimeout(resolve,1000));state=await databaseRequest('/supabase/cutover');
    }
    if(state.active)throw Error('Vẫn còn lượt đang chạy. Khóa được giữ nguyên; bấm Chốt & đối chiếu lần cuối để tiếp tục.');
    let result=await databaseRequest('/supabase/cutover','POST',{operation:'begin'});
    while(!result.verified){
      const percent=Math.floor((result.next+result.verifyNext)*100/(2*result.total));
      release.update(percent,`${result.phase==='verify'?'Đang đối chiếu lại nguồn và đích':'Đang sao chép bản chốt'} · ${percent}%…`);
      result=await databaseRequest('/supabase/cutover','POST',{operation:'advance',session:result.session});
    }
    completed=true;
    if($('cutoverStatus'))$('cutoverStatus').textContent=`Đối chiếu cuối đạt 100%: ${result.classes} lớp, ${result.students} học sinh, ${result.months} tháng/lớp. Ghi vẫn đang khóa. Có thể bấm Kích hoạt Supabase.`;
  }catch(error){if($('cutoverStatus'))$('cutoverStatus').textContent=error.message;await appAlert(error.message);}
  finally{release(completed);cutoverBusy=false;}
}
async function activateSupabaseData(){
  if(!actualMaintenanceAdmin()||!cloud.ready||cutoverBusy)return;
  if(!await appConfirm('Chuyển nguồn chính sang Supabase sau đối chiếu cuối? Bảo trì vẫn được giữ bật để QTV kiểm tra.'))return;
  cutoverBusy=true;const release=beginPageLoading('Đang kích hoạt Supabase…');let completed=false;
  try{
    const state=await databaseRequest('/supabase/cutover');
    if(state.source!=='supabase'){
      if(!state.frozen)throw Error('Hãy chốt và đối chiếu lần cuối trước.');
      const result=await databaseRequest('/supabase/cutover','POST',{operation:'begin'});
      if(!result.verified)throw Error('Chưa đối chiếu cuối đạt 100%. Bấm Chốt & đối chiếu lần cuối để tiếp tục.');
      await databaseRequest('/supabase/cutover','POST',{operation:'activate',session:result.session});
    }
    completed=true;
    if($('cutoverStatus'))$('cutoverStatus').textContent='Nguồn chính đã là Supabase. Giữ bảo trì bật, tải lại dữ liệu và kiểm tra các mẫu/ảnh bằng QTV trước khi tắt bảo trì.';
    await loadDatabaseOverview();
  }catch(error){await appAlert(error.message);}
  finally{release(completed);cutoverBusy=false;}
}
async function cancelSupabaseCutover(){
  if(!actualMaintenanceAdmin()||!cloud.ready||cutoverBusy)return;
  if(!await appConfirm('Hủy khóa chốt và tiếp tục dùng Firebase? Bảo trì vẫn được giữ bật.'))return;
  try{const state=await databaseRequest('/supabase/cutover');await databaseRequest('/supabase/cutover','POST',{operation:'cancel',epoch:state.epoch});await checkCutoverStatus();}
  catch(error){await appAlert(error.message);}
}

function openClassStudents(id) {
  ui.classId = id;
  ui.grade = gradeText(id);
  ui.profileId = "";
  navTo("students");
}

function openClassTeacher() {
  if (!canEditSetup()) return;
  const existing = Object.values(appData.teachers || {}).find(
    (t) => t.classId === ui.classId && t.active !== false,
  );
  openModal("teacherAccount", existing?.id || "");
}

async function saveTeacherAccount(record) {
  if (!canEditSetup()) throw Error("Chỉ Admin được quản lý GVCN.");
  record.email = record.email.toLowerCase().trim();
  if (!/^[a-z0-9._%+-]+@vietanhschool\.edu\.vn$/.test(record.email))
    throw Error("GVCN phải sử dụng email công vụ @vietanhschool.edu.vn.");
  if (!CLASSES.includes(record.classId)) throw Error("Lớp không hợp lệ.");
  if (record.email === "lammt@vietanhschool.edu.vn")
    throw Error(
      "Email này đang giữ quyền Admin. Hãy dùng email GVCN được phân công.",
    );
  if (cloud.ready) {
    await flushCloud();
    cloud.busy = true;
    try {
      useBootstrap(await databaseRequest("/teachers", "POST", record));
    } finally {
      cloud.busy = false;
    }
    return;
  }
  const teachers = (appData.teachers ||= {}),
    id = record.id || newID(),
    old = teachers[id];
  if (
    Object.values(teachers).some(
      (t) =>
        t.id !== id &&
        (t.email === record.email ||
          (t.active !== false &&
            record.active &&
            t.classId === record.classId)),
    )
  )
    throw Error("Email đã tồn tại hoặc lớp đã có GVCN đang hoạt động.");
  if (old && appData.classes[old.classId].email === old.email) {
    appData.classes[old.classId].teacher = "";
    appData.classes[old.classId].email = "";
  }
  teachers[id] = { ...record, id };
  if (record.active) {
    appData.classes[record.classId].teacher = record.name;
    appData.classes[record.classId].email = record.email;
  }
  if (!save())
    throw Error("Không lưu được dữ liệu. Hãy xuất JSON sao lưu.");
}

async function deleteTeacherAccount(id) {
  if (!canEditSetup()) return;
  const t = appData.teachers?.[id];
  if (!t) return;
  if (
    !await appConfirm(
      `Xóa GVCN ${t.name} và thu hồi phân công lớp ${t.classId}? Hồ sơ lớp và học sinh được giữ lại.`,
    )
  )
    return;
  try {
    if (cloud.ready) {
      await flushCloud();
      cloud.busy = true;
      try {
        useBootstrap(await databaseRequest("/teachers/" + id, "DELETE"));
      } finally {
        cloud.busy = false;
      }
    } else {
      appData.teacherArchive ||= [];
      appData.teacherArchive.push({
        ...t,
        deletedAt: new Date().toISOString(),
        deletedBy: auth.email,
      });
      const c = appData.classes[t.classId];
      if (c.email === t.email) {
        c.teacher = "";
        c.email = "";
      }
      delete appData.teachers[id];
      save();
    }
    render();
    toast("Đã xóa GVCN và giữ nguyên hồ sơ lớp.");
  } catch (error) {
    appAlert(error.message);
  }
}
