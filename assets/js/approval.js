"use strict";
// Giữ tên hàm cho liên kết cũ; không gửi request hoặc thay đổi dữ liệu.
async function transition() {
  if (!isRolePreview()) toast("Đã bỏ quy trình BGH duyệt. Dữ liệu được lưu trực tiếp.");
}
async function cloudTransition() { return transition(); }
