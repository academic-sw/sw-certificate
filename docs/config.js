/**
 * ตั้งค่าการเชื่อมต่อ — ระบบบันทึกเกียรติบัตรและผลงานรางวัล (รุ่น 2)
 * API_URL = ลิงก์ Web app ของ Google Apps Script (Deploy → Manage deployments → Web app URL)
 * ถ้า Deploy แบบ "New deployment" แล้วได้ลิงก์ใหม่ ให้แก้บรรทัดนี้บรรทัดเดียว
 */
window.CERT_CONFIG = {
  API_URL: 'https://script.google.com/macros/s/AKfycbx-TSqWVsY78hNzTOMJsztkEN0Uy8DndlFMs8GPlM48i7VDbDRpseY1yxQU-DNq8DJGcQ/exec',
  PORTAL_URL: 'https://sw-academic.sw-informationvichakarn.workers.dev',
};
// ทดสอบบนเครื่อง (apps-script/dev/gas-mock-server.js) — ใช้ระบบจำลองแทน Google
if (/^(127\.0\.0\.1|localhost)$/.test(location.hostname)) Object.assign(window.CERT_CONFIG, { API_URL: '/gas', FILE_BASE: '/file/' });
