const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");

const adminSql = fs.readFileSync("supabase/admin_pin_sessions.sql", "utf8");
const alertSql = fs.readFileSync("supabase/alerts_upgrade.sql", "utf8");
const merchantJs = fs.readFileSync("js/lojista.js", "utf8");
const pinOnlySql = fs.readFileSync("supabase/pin_only_access.sql", "utf8");
const schemaSql = fs.readFileSync("supabase/schema.sql", "utf8");

test("cloud merchant PIN is migrated to bcrypt hash and plaintext is cleared", () => {
  assert.match(adminSql, /admin_pin_hash/);
  assert.match(adminSql, /extensions\.crypt\(admin_pin, extensions\.gen_salt\('bf', 12\)\)/);
  assert.match(adminSql, /admin_pin = ''/);
});

test("merchant login creates expiring sessions and rate limits failures", () => {
  assert.match(adminSql, /brisa_admin_login\(p_pin text\)/);
  assert.match(adminSql, /brisa_admin_sessions/);
  assert.match(adminSql, /now\(\) \+ interval '8 hours'/);
  assert.match(adminSql, /failed_attempts/);
  assert.match(adminSql, /interval '15 minutes'/);
});

test("cloud merchant operations accept session tokens instead of the PIN", () => {
  for (const fn of [
    "brisa_admin_overview",
    "brisa_admin_update_order_status",
    "brisa_admin_delete_order",
    "brisa_admin_get_finance",
    "brisa_admin_save_expense",
    "brisa_admin_delete_expense",
    "brisa_admin_save_supply_costs"
  ]) {
    assert.match(adminSql, new RegExp(fn + "\\(p_token text"));
  }
  assert.doesNotMatch(adminSql, /create function public\.brisa_admin_(?:overview|update_order_status|delete_order|get_finance|save_expense|delete_expense|save_supply_costs)\(p_pin text/);
});

test("alert RPCs require a valid merchant session", () => {
  assert.doesNotMatch(alertSql, /p_pin/);
  assert.equal((alertSql.match(/_brisa_admin_session_valid\(p_token\)/g) || []).length, 3);
  assert.match(alertSql, /to anon, authenticated;/);
});

test("merchant UI sends PIN only to login and uses token for subsequent cloud calls", () => {
  assert.match(merchantJs, /brisa_admin_login", \{ p_pin: pin \}/);
  assert.match(merchantJs, /brisa_admin_overview", \{ p_token: state\.adminToken \}/);
  assert.doesNotMatch(merchantJs, /brisa_admin_(?:overview|update_order_status|delete_order|get_finance|save_expense|delete_expense|save_supply_costs|get_alert_config|save_alert_config|test_alert)",?\s*\{\s*p_pin:/);
});

test("customer flow remains phone/WhatsApp only without SMS OTP", () => {
  assert.match(pinOnlySql, /sem SMS/i);
  assert.match(pinOnlySql, /brisa_get_account/);
  assert.doesNotMatch(pinOnlySql, /signInWithOtp|verifyOtp/);
});

test("consolidated schema contains one finance and one alerts module", () => {
  assert.equal(schemaSql.split("-- Módulo Financeiro:").length - 1, 1);
  assert.equal(schemaSql.split("-- Brisa do Sol Açaí — Alertas Instantâneos").length - 1, 1);
  assert.equal(schemaSql.split("create or replace function public.brisa_admin_get_alert_config").length - 1, 1);
  assert.match(schemaSql, /brisa_admin_get_alert_config\(p_token text\)/);
  assert.doesNotMatch(schemaSql, /if v_next !~ '\^\[0-9\]\{6,12\}\s*\n\s*update public\.store_settings/);
});
