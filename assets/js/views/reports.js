"use strict";

// Review and import/export pages.

/** Chỉ dẫn mở đúng mẫu; cảnh báo theo phát sinh không bị biến thành yêu cầu tạo dữ liệu. */
function reportFixPage(key){return {K1:'m01',K2:'m02',K3:'m02',K4:'m03',K5:'m04',K6:'m05',K7:'m01',K9:'m03'}[key]||'check';}
function renderReportTasks(c,m,v){
  const tasks=[...v.errors.map(x=>({...x,severity:'Cần sửa'})),...v.warnings.map(x=>({...x,severity:'Nên rà soát'}))];
  if(!v.hasData)tasks.unshift({key:'K7',severity:'Chưa có dữ liệu',message:'Tháng này chưa có dữ liệu để gửi báo cáo. Mở Mẫu 01 để bắt đầu.'});
  if(supportReviewState(m)==='pending')tasks.push({key:'K5',severity:'Chưa rà soát',message:'Mẫu 04 chưa xác nhận có hoặc không phát sinh hỗ trợ trong tháng.'});
  const waiting=cloud.pending.size||cloud.worker||cloud.error;
  return `<section class="card report-tasks"><h2>Trước khi gửi báo cáo</h2><p class="help">${waiting?'Cần lưu thành công dữ liệu đang sửa trước khi gửi.':'Dữ liệu đang xem đã sẵn sàng để rà soát.'}</p>${tasks.map(x=>`<div class="report-task"><div><span class="pill">${esc(x.severity)}</span><p>${esc(x.message)}</p></div>${btn('Mở Mẫu '+reportFixPage(x.key).slice(1).padStart(2,'0'),`navTo('${reportFixPage(x.key)}')`,'small')}</div>`).join('')||'<p>Không có lỗi hoặc cảnh báo cần bổ sung.</p>'}${supportReviewState(m)==='none'?'<p class="help">Mẫu 04: Đã xác nhận không phát sinh hỗ trợ trong tháng.</p>':''}</section>`;
}
function renderCheck() {
  let scope = scopedClasses();
  if ((hasAppRole("bgh") || hasAppRole("lead")) && ui.page === "check") {
    return `<div class="section-head"><h2>Danh sách chờ rà soát · ${ui.month}</h2><span class="pill">${scope.length} lớp</span></div><section class="card no-pad"><div class="table-wrap"><table><thead><tr><th>Lớp</th><th>GVCN</th><th>Trạng thái</th><th>Lỗi</th><th>Cảnh báo</th><th>Thao tác</th></tr></thead><tbody>${scope
      .map((id) => {
        let c = cls(id),
          m = mdata(c, ui.month),
          v = validations(c, ui.month);
        const canReturn=hasAppRole("bgh")&&["submitted","reviewed"].includes(m.approval.state);
        const action=canReturn?btn("Đã xem xét", `transition('${id}','approved')`,"small success"):"";
        const canSubmit =
          hasAppRole("gvcn") &&
          viewAssignment()?.classId === id &&
          ["draft", "returned"].includes(m.approval.state);
        const submit = canSubmit
          ? btn("Gửi rà soát", `transition('${id}','submitted')`, "small primary")
          : "";
        return `<tr><td><b>${id}</b></td><td>${esc(c.teacher || "—")}</td><td>${statusTag(stageName(m.approval.state))}</td><td>${v.errors.length}</td><td>${v.warnings.length}</td><td>${submit} ${action} ${canReturn ? btn("Trả lại", `transition('${id}','returned')`, "small danger") : "—"}</td></tr>`;
      })
      .join(
        "",
      )}</tbody></table></div></section>`;
  }
  let c = cls(),
    m = mdata(),
    v = validations(c, ui.month),
    state = m.approval?.state || "draft";
  let names = {
    K1: "M01 khớp số HS đã gặp ở M02",
    K2: "M02 ngày giờ các cuộc gặp thực tế",
    K3: "M02 đủ thông tin từng cuộc gặp",
    K4: "M03 đủ thông tin các kết nối đã ghi",
    K5: "M04 đủ thông tin khi có hỗ trợ",
    K6: "M05 đủ chi tiết khi có theo dõi chuyên sâu",
    K7: "M01 rà soát lịch bao quát sĩ số",
    K9: "M03 thống kê các kết nối thực tế",
  };
  const applicable=Object.keys(names).filter(key=>['OK','LỖI','CHÚ Ý'].includes(v.codes[key]));
  return `<div class="section-head"><h2>Chốt kiểm tra · lớp ${c.id}</h2>${statusTag(stageName(state))}</div>${renderReportTasks(c,m,v)}${kpis(
    [
      [
        "Dữ liệu hợp lệ",
        applicable.length?applicable.filter(key=>v.codes[key]==='OK').length+'/'+applicable.length:'—',
        "Chỉ tính tiêu chí có dữ liệu để kiểm tra",
      ],
      ["Lỗi cần sửa", v.errors.length, "Không được nộp khi còn lỗi"],
      ["Chú ý", v.warnings.length, "Khuyến nghị bổ sung"],
      [
        "Dữ liệu tháng",
        v.hasData ? "Đã có" : "Trống",
        "Dữ liệu thực tế, không tính tháng trống",
      ],
    ],
  )}<div class="cols2"><div class="card"><h2>Kết quả từng tiêu chí</h2><div class="listchecks marg-top">${Object.entries(
    names,
  )
    .map(
      ([k, name]) =>
        `<div class="check ${v.codes[k] === "OK" ? "ok" : v.codes[k] === "LỖI" ? "bad" : v.codes[k] === "CHÚ Ý" ? "warn" : ""}"><i class="dot"></i><div><b>${k}. ${name}</b><div>${statusTag(v.codes[k])}</div></div></div>`,
    )
    .join(
      "",
    )}</div></div><section class="card"><h2>Cảnh báo và thiếu thông tin</h2><div class="stack marg-top">${[...v.errors, ...v.warnings].map((x) => `<div class="readonly"><b>${esc(x.key)}</b> · ${esc(x.message)}</div>`).join("") || '<div class="readonly">Không phát hiện lỗi trong phạm vi kiểm tra.</div>'}</div><div class="section-head"><h2>Quy trình xác nhận</h2></div><div class="timeline">${(m.approval?.history || []).map((x) => `<div class="tl"><b>${esc(stageName(x.state))}</b><div>${esc(x.actor)} · ${esc(displayDateText(x.at))}</div><small>${esc(x.note || "")}</small></div>`).join("") || '<p class="help">Chưa có lượt xác nhận.</p>'}</div><div class="marg-top">${hasAppRole("gvcn") && viewAssignment()?.classId === c.id && (state === "draft" || state === "returned") ? btn("Gửi BGH xem xét", `transition('${c.id}','submitted')`, "primary") : ""}</div><p class="help">Báo cáo đã gửi chỉ sửa được khi BGH trả lại.</p></section></div>`;
}

function renderExport() {
  let c = cls();
  let perClass = hasAppRole("gvcn") || hasAppRole("admin");
  return `<div class="section-head"><h2>Đầu ra Excel theo mẫu nhà trường</h2></div>
    <div class="cols2"><section class="card"><h2>Xuất báo cáo và nhập dữ liệu</h2>
    <div class="stack marg-top">${perClass ? btn("⇩ Xuất Excel 15 sheet · " + c.id, "exportClass()", "primary") : ""}
    ${hasAppRole("bgh") || hasAppRole("admin") || hasAppRole("lead") ? btn("⇩ Xuất Excel tổng hợp các lớp", "exportSchool()", "primary") : ""}
    ${canEditSetup() ? btn("⇧ Nhập danh sách học sinh từ Excel", "$('xlsxInput').click()") : ""}
    </div></section>
    <section class="card"><h2>Sao lưu dữ liệu</h2><p class="help">JSON lưu dữ liệu trong phạm vi được phân công, gồm cả bản đang sửa chưa đồng bộ. Giữ bản sao trước khi khôi phục hoặc tải lại dữ liệu máy chủ.</p>
    <div class="stack marg-top">${btn("⇩ Xuất bản sao lưu JSON", "jsonBackup()")}
    ${!cloud.ready && (hasAppRole("admin") || hasAppRole("gvcn")) ? btn("⇧ Nhập / ghép bản sao JSON", "$('backupInput').click()") : ""}
    ${hasAppRole("admin") ? btn("Mở dữ liệu & kết nối", "navTo('database')") : ""}
    ${hasAppRole("admin") && !cloud.ready ? btn("Nạp dữ liệu minh họa 6A1", "demoData()", "warn") : ""}</div></section></div>
    `;
}
