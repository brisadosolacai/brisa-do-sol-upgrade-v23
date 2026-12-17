/**
 * Brisa do Sol Açaí — Painel Completo do Lojista
 * - Gestão de Pedidos em tempo real (status, WhatsApp, comanda, CSV)
 * - Relatórios de Vendas Diários, Semanais e Mensais (gráficos, ranking, pagamentos, lucro líquido, PDF/CSV)
 * - Controle Completo de Despesas de Compra de todos os insumos do cardápio + Ficha Técnica dos produtos
 * - Cadastro de Clientes
 */
(function () {
  const S = window.BRISA_STORAGE;
  const FC = window.BRISA_FINANCE_CATALOG;
  const A = window.BRISA_ALERTS;
  const LOCAL_DB_KEY = "brisa_app_local_db_v1";
  const LOCAL_FINANCE_KEY = "brisa_admin_finance_v1";
  const CLOUD_FINANCE_FLAG = "brisa_admin_cloud_finance_v1";
  const CLOUD_ALERTS_FLAG = "brisa_admin_cloud_alerts_v1";
  const LOCAL_PIN_KEY = "brisa_admin_local_pin_v1";
  const SESSION_PIN_KEY = "brisa_admin_session_pin_v1";
  const SESSION_TOKEN_KEY = "brisa_admin_session_token_v1";

  const mainEl = document.getElementById("adminMain");
  const syncBadge = document.getElementById("adminSyncBadge");
  const alertsBtn = document.getElementById("adminAlertsBtn");
  const notificationBtn = document.getElementById("adminEnableNotificationsBtn");
  const refreshBtn = document.getElementById("adminRefreshBtn");
  const pinBtn = document.getElementById("adminPinBtn");
  const lockBtn = document.getElementById("adminLockBtn");

  let toastTimer = null;
  let pollTimer = null;
  let isPollingOrders = false;
  let lastAdminSyncSig = "";
  let pendingDeleteId = null;
  let pendingDeleteExpenseId = null;
  let knownOrderIds = new Set();
  let ordersInitialized = false;
  let activeAlertQueue = [];
  let alertBannerDismissed = false;
  let cloudAlertConfig = {
    loaded: false,
    telegramConfigured: false,
    telegramChatId: "",
    telegramTokenHint: "",
    ntfyTopic: "",
    panelUrl: ""
  };

  const STATUS_LIST = [
    { id: "enviado", label: "Novo / Recebido", short: "Recebido" },
    { id: "preparando", label: "Em Preparo", short: "Preparando" },
    { id: "saiu", label: "Pronto / Saiu p/ Entrega", short: "Pronto / Saiu" },
    { id: "concluido", label: "Concluído", short: "Concluído" },
    { id: "cancelado", label: "Cancelado", short: "Cancelar" }
  ];

  const EXPENSE_PAYMENTS = ["Pix", "Dinheiro", "Cartão de Débito", "Cartão de Crédito", "Boleto / Prazo"];

  // =========================================================================
  // Helpers de Data Local (evita deslocamento UTC do fuso de Brasília)
  // =========================================================================
  function pad2(n) {
    return String(n).padStart(2, "0");
  }

  function toLocalDateKey(input) {
    if (!input) return todayLocalKey();
    const str = String(input).trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;
    const d = new Date(str);
    if (isNaN(d.getTime())) return todayLocalKey();
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  }

  function todayLocalKey() {
    const d = new Date();
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  }

  function parseLocalDate(ymd) {
    const parts = String(ymd || todayLocalKey()).split("-").map(Number);
    return new Date(parts[0], (parts[1] || 1) - 1, parts[2] || 1, 12, 0, 0);
  }

  function addDays(ymd, delta) {
    const d = parseLocalDate(ymd);
    d.setDate(d.getDate() + delta);
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  }

  function shiftMonth(ym, delta) {
    const parts = String(ym || todayLocalKey().slice(0, 7)).split("-").map(Number);
    const d = new Date(parts[0], (parts[1] || 1) - 1 + delta, 1, 12, 0, 0);
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`;
  }

  function formatDateBR(ymd) {
    if (!ymd || !/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return ymd || "";
    const [y, m, d] = ymd.split("-");
    return `${d}/${m}/${y}`;
  }

  function formatShortDayMonth(ymd) {
    if (!ymd || !/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return ymd || "";
    const [, m, d] = ymd.split("-");
    return `${d}/${m}`;
  }

  function formatMonthBR(ym) {
    const parts = String(ym || todayLocalKey().slice(0, 7)).split("-").map(Number);
    const d = new Date(parts[0], (parts[1] || 1) - 1, 1, 12, 0, 0);
    const str = d.toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
    return str.charAt(0).toUpperCase() + str.slice(1);
  }

  function formatMonthShortBR(ym) {
    const parts = String(ym || todayLocalKey().slice(0, 7)).split("-").map(Number);
    const d = new Date(parts[0], (parts[1] || 1) - 1, 1, 12, 0, 0);
    const str = d.toLocaleDateString("pt-BR", { month: "short", year: "2-digit" }).replace(".", "");
    return str.charAt(0).toUpperCase() + str.slice(1);
  }

  function getWeekBounds(ymd) {
    const d = parseLocalDate(ymd);
    const dow = d.getDay(); // 0=Dom, 1=Seg...
    const diffToMon = dow === 0 ? -6 : 1 - dow;
    const startKey = addDays(ymd, diffToMon);
    const endKey = addDays(startKey, 6);
    const dayNames = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];
    const days = dayNames.map((shortLabel, idx) => {
      const key = addDays(startKey, idx);
      return { key, shortLabel, dateLabel: formatShortDayMonth(key) };
    });
    return {
      startKey,
      endKey,
      label: `${formatShortDayMonth(startKey)} a ${formatShortDayMonth(endKey)}`,
      fullLabel: `Semana de ${formatDateBR(startKey)} a ${formatDateBR(endKey)}`,
      days
    };
  }

  function getMonthBounds(ym) {
    const [y, m] = String(ym || todayLocalKey().slice(0, 7)).split("-").map(Number);
    const lastDay = new Date(y, m, 0).getDate();
    const startKey = `${y}-${pad2(m)}-01`;
    const endKey = `${y}-${pad2(m)}-${pad2(lastDay)}`;
    const weeks = [];
    let cur = 1;
    let wIdx = 1;
    while (cur <= lastDay) {
      const end = Math.min(cur + 6, lastDay);
      weeks.push({
        label: `Sem ${wIdx}`,
        rangeLabel: `${pad2(cur)}/${pad2(m)}–${pad2(end)}/${pad2(m)}`,
        startKey: `${y}-${pad2(m)}-${pad2(cur)}`,
        endKey: `${y}-${pad2(m)}-${pad2(end)}`
      });
      cur = end + 1;
      wIdx++;
    }
    return { startKey, endKey, lastDay, label: formatMonthBR(ym), weeks };
  }

  const todayKeyInit = todayLocalKey();

  const state = {
    pin: sessionStorage.getItem(SESSION_PIN_KEY) || "",
    adminToken: sessionStorage.getItem(SESSION_TOKEN_KEY) || "",
    unlocked: false,
    tab: "pedidos", // pedidos | relatorios | despesas | clientes
    statusFilter: "todos",
    search: "",
    customerSearch: "",
    autoRefresh: true,
    orders: [],
    accounts: [],
    // Financeiro & Despesas
    expenses: [],
    supplyCosts: {},
    financeSource: "local", // supabase | local-server | device
    // Relatórios
    reportMode: "diario", // diario | semanal | mensal
    reportDate: todayKeyInit,
    reportWeekDate: todayKeyInit,
    reportMonth: todayKeyInit.slice(0, 7),
    // Aba Despesas
    expenseSubTab: "lancamentos", // lancamentos | insumos | fichas
    expensePeriodFilter: "mes", // dia | semana | mes | tudo
    expenseCategoryFilter: "todas",
    expenseSearch: "",
    supplyCatFilter: "todas",
    supplySearch: "",
    editingExpenseId: null,
    prefillSupplyId: ""
  };

  function showToast(msg) {
    const el = document.getElementById("brisaToast");
    if (!el) return;
    el.innerHTML = `<span class="toast-dot">✓</span><span>${S.escapeHtml(msg)}</span>`;
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("show"), 2800);
  }

  function updateSyncBadge() {
    const mode = S.getBackendMode();
    if (mode === "supabase") {
      syncBadge.className = "sync-badge";
      syncBadge.textContent = "● Nuvem Supabase (Online)";
    } else if (mode === "local-server") {
      syncBadge.className = "sync-badge";
      syncBadge.textContent = "● Servidor Local (db.json)";
    } else {
      syncBadge.className = "sync-badge local";
      syncBadge.textContent = "● Dados deste Dispositivo";
    }
  }

  function getLocalPin() {
    return localStorage.getItem(LOCAL_PIN_KEY) || "1234";
  }

  function readLocalDb() {
    try {
      const parsed = JSON.parse(localStorage.getItem(LOCAL_DB_KEY) || "{}");
      return {
        nextOrderSeq: Number(parsed.nextOrderSeq || 1001),
        accounts: parsed.accounts || {},
        orders: Array.isArray(parsed.orders) ? parsed.orders : []
      };
    } catch {
      return { nextOrderSeq: 1001, accounts: {}, orders: [] };
    }
  }

  function writeLocalDb(db) {
    localStorage.setItem(LOCAL_DB_KEY, JSON.stringify(db));
  }

  // =========================================================================
  // Persistência Financeira (Despesas + Tabela de Custos dos Insumos)
  // =========================================================================
  function readLocalFinance() {
    try {
      const parsed = JSON.parse(localStorage.getItem(LOCAL_FINANCE_KEY) || "{}");
      return {
        expenses: Array.isArray(parsed.expenses) ? parsed.expenses : [],
        supplyCosts: parsed.supplyCosts && typeof parsed.supplyCosts === "object" ? parsed.supplyCosts : {}
      };
    } catch {
      return { expenses: [], supplyCosts: {} };
    }
  }

  function writeLocalFinance(expenses, supplyCosts) {
    localStorage.setItem(
      LOCAL_FINANCE_KEY,
      JSON.stringify({
        expenses: Array.isArray(expenses) ? expenses : [],
        supplyCosts: supplyCosts && typeof supplyCosts === "object" ? supplyCosts : {}
      })
    );
  }

  function isCloudFinanceEnabled() {
    if (S.getBackendMode() !== "supabase") return false;
    return Boolean(window.BRISA_CLOUD_CONFIG?.enableCloudFinance) || localStorage.getItem(CLOUD_FINANCE_FLAG) === "1";
  }

  function sortExpenses(list) {
    return [...(list || [])].sort(
      (a, b) =>
        String(b.date || "").localeCompare(String(a.date || "")) ||
        String(b.createdAt || "").localeCompare(String(a.createdAt || ""))
    );
  }

  async function loadFinanceData(pin) {
    const mode = S.getBackendMode();

    // 1. Nuvem Supabase (quando ativada após rodar finance_upgrade.sql)
    if (mode === "supabase" && isCloudFinanceEnabled()) {
      try {
        const res = await S.callCloudRpc("brisa_admin_get_finance", { p_pin: pin });
        if (res && res.authorized) {
          state.expenses = sortExpenses(res.expenses || []);
          state.supplyCosts = res.supplyCosts || {};
          state.financeSource = "supabase";
          writeLocalFinance(state.expenses, state.supplyCosts);
          return;
        }
      } catch {
        // Fallback silencioso para local se a nuvem ainda não tiver as RPCs
      }
    }

    // 2. Servidor local Node (data/db.json) quando disponível
    if (window.__BRISA_API__) {
      try {
        const res = await fetch("/api/admin/finance", { headers: { Authorization: "Bearer " + state.adminToken }, cache: "no-store" });
        if (res.ok) {
          const data = await res.json();
          state.expenses = sortExpenses(data.expenses || []);
          state.supplyCosts = data.supplyCosts || {};
          state.financeSource = "local-server";
          writeLocalFinance(state.expenses, state.supplyCosts);
          return;
        }
      } catch {}
    }

    // 3. Fallback localStorage
    const local = readLocalFinance();
    state.expenses = sortExpenses(local.expenses);
    state.supplyCosts = local.supplyCosts;
    state.financeSource = "device";
  }

  async function persistExpense(expenseObj) {
    const now = new Date().toISOString();
    const record = {
      id: expenseObj.id || `EXP-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      date: toLocalDateKey(expenseObj.date),
      category: String(expenseObj.category || "operacional"),
      supplyId: String(expenseObj.supplyId || ""),
      itemName: String(expenseObj.itemName || "").trim(),
      qty: Math.max(0.01, Number(expenseObj.qty || 1)),
      unit: String(expenseObj.unit || "un").trim(),
      unitPrice: Number(Number(expenseObj.unitPrice || 0).toFixed(2)),
      totalCost: Number(Number(expenseObj.totalCost || 0).toFixed(2)),
      supplier: String(expenseObj.supplier || "").trim(),
      payment: String(expenseObj.payment || "Pix").trim(),
      notes: String(expenseObj.notes || "").trim(),
      createdAt: expenseObj.createdAt || now,
      updatedAt: now
    };

    const idx = state.expenses.findIndex((e) => e.id === record.id);
    if (idx !== -1) state.expenses[idx] = record;
    else state.expenses.unshift(record);
    state.expenses = sortExpenses(state.expenses);
    writeLocalFinance(state.expenses, state.supplyCosts);

    if (isCloudFinanceEnabled()) {
      try {
        await S.callCloudRpc("brisa_admin_save_expense", { p_pin: state.pin, p_expense: record });
        state.financeSource = "supabase";
      } catch {}
    }
    if (window.__BRISA_API__) {
      try {
        await fetch("/api/admin/expenses", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: "Bearer " + state.adminToken },
          body: JSON.stringify({ expense: record })
        });
      } catch {}
    }
    return record;
  }

  async function removeExpense(expId) {
    state.expenses = state.expenses.filter((e) => e.id !== expId);
    writeLocalFinance(state.expenses, state.supplyCosts);

    if (isCloudFinanceEnabled()) {
      try {
        await S.callCloudRpc("brisa_admin_delete_expense", { p_pin: state.pin, p_expense_id: expId });
      } catch {}
    }
    if (window.__BRISA_API__) {
      try {
        await fetch("/api/admin/expenses/" + encodeURIComponent(expId), {
          method: "DELETE", headers: { Authorization: "Bearer " + state.adminToken }
        });
      } catch {}
    }
  }

  async function persistSupplyCosts(nextCosts) {
    state.supplyCosts = { ...(nextCosts || {}) };
    writeLocalFinance(state.expenses, state.supplyCosts);

    if (isCloudFinanceEnabled()) {
      try {
        await S.callCloudRpc("brisa_admin_save_supply_costs", { p_pin: state.pin, p_costs: state.supplyCosts });
      } catch {}
    }
    if (window.__BRISA_API__) {
      try {
        await fetch("/api/admin/supply-costs", {
          method: "PUT",
          headers: { "Content-Type": "application/json", Authorization: "Bearer " + state.adminToken },
          body: JSON.stringify({ supplyCosts: state.supplyCosts })
        });
      } catch {}
    }
  }

  async function activateCloudFinanceSync() {
    try {
      const check = await S.callCloudRpc("brisa_admin_get_finance", { p_pin: state.pin });
      if (!check || !check.authorized) {
        showToast(check?.error || "PIN não autorizado na nuvem.");
        return;
      }
      localStorage.setItem(CLOUD_FINANCE_FLAG, "1");
      // Mescla despesas locais com a nuvem para não perder nada já registrado
      const cloudIds = new Set((check.expenses || []).map((e) => e.id));
      for (const localExp of state.expenses) {
        if (!cloudIds.has(localExp.id)) {
          await S.callCloudRpc("brisa_admin_save_expense", { p_pin: state.pin, p_expense: localExp });
        }
      }
      const mergedCosts = { ...(check.supplyCosts || {}), ...(state.supplyCosts || {}) };
      if (Object.keys(mergedCosts).length) {
        await S.callCloudRpc("brisa_admin_save_supply_costs", { p_pin: state.pin, p_costs: mergedCosts });
      }
      await loadFinanceData(state.pin);
      showToast("Despesas e custos sincronizados na nuvem Supabase!");
      renderDashboard();
    } catch {
      showToast("Execute o arquivo supabase/finance_upgrade.sql no SQL Editor do Supabase primeiro.");
    }
  }

  // =========================================================================
  // Carregamento Principal do Painel
  // =========================================================================
  async function fetchAdminData(pinToTry, silent) {
    const pin = String(pinToTry !== undefined ? pinToTry : state.pin).trim();
    const mode = S.getBackendMode();

    if (mode === "supabase") {
      if (!S.hasSupabaseSession()) throw new Error("Entre com o código SMS do administrador.");
      const data = await S.callCloudRpc("brisa_admin_overview", { p_pin: "" });
      if (!data || !data.authorized) {
        throw new Error(data?.error || "PIN do lojista incorreto.");
      }
      state.pin = "";
      sessionStorage.removeItem(SESSION_PIN_KEY);
      state.unlocked = true;
      state.orders = Array.isArray(data.orders) ? data.orders : [];
      state.accounts = Array.isArray(data.accounts) ? data.accounts : [];
    } else if (mode === "local-server") {
      if (pin && !state.adminToken) {
        const loginRes = await fetch("/api/admin/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ pin })
        });
        const loginData = await loginRes.json();
        if (!loginRes.ok || !loginData.token) throw new Error(loginData.error || "PIN incorreto.");
        state.adminToken = loginData.token;
        sessionStorage.removeItem(SESSION_PIN_KEY);
        sessionStorage.setItem(SESSION_TOKEN_KEY, state.adminToken);
      }
      if (!state.adminToken) throw new Error("Sessão expirada. Digite o PIN novamente.");
      const res = await fetch("/api/admin/overview", { headers: { Authorization: "Bearer " + state.adminToken }, cache: "no-store" });
      const data = await res.json();
      if (!res.ok) {
        state.adminToken = "";
        sessionStorage.removeItem(SESSION_TOKEN_KEY);
        throw new Error(data.error || "Sessão expirada.");
      }
      state.pin = pin || "";
      state.unlocked = true;
      state.orders = Array.isArray(data.orders) ? data.orders : [];
      state.accounts = Array.isArray(data.accounts) ? data.accounts : [];
    } else {
      if (pin !== getLocalPin()) {
        throw new Error("PIN do lojista incorreto.");
      }
      const db = readLocalDb();
      state.pin = pin;
      state.unlocked = true;
      state.orders = db.orders;
      state.accounts = Object.values(db.accounts);
      sessionStorage.setItem(SESSION_PIN_KEY, pin);
    }

    await loadFinanceData(pin);
    lastAdminSyncSig = computeAdminSyncSig(state.orders, state.accounts);
    detectIncomingOrders(state.orders);

    if (alertsBtn) {
      alertsBtn.classList.remove("hidden");
      updateAlertsButtonUi();
    }
    if (notificationBtn) updateNotificationButtonUi();
    refreshBtn.classList.remove("hidden");
    if (mode === "supabase") pinBtn.classList.add("hidden");
    else pinBtn.classList.remove("hidden");
    lockBtn.classList.remove("hidden");
    if (A && A.getPrefs().wakeLock) {
      A.setWakeLock(true);
    }
    startAutoRefresh();
    renderDashboard();
    if (!silent) showToast("Painel atualizado!");
  }

  async function setOrderStatus(orderId, newStatus) {
    const mode = S.getBackendMode();
    const item = state.orders.find((o) => o.id === orderId);
    const prevStatus = item ? item.status : null;
    const prevUpdatedAt = item ? item.updatedAt : null;

    // Atualização otimista imediata na tela do lojista (0 ms de atraso percebido)
    if (item) {
      item.status = newStatus;
      item.updatedAt = new Date().toISOString();
      lastAdminSyncSig = computeAdminSyncSig(state.orders, state.accounts);
      renderDashboard();
    }

    if (mode === "supabase") {
      try {
        const res = await S.callCloudRpc("brisa_admin_update_order_status", {
          p_pin: state.pin,
          p_order_id: orderId,
          p_status: newStatus
        });
        if (!res || !res.ok) {
          if (item && prevStatus) {
            item.status = prevStatus;
            item.updatedAt = prevUpdatedAt;
            lastAdminSyncSig = computeAdminSyncSig(state.orders, state.accounts);
            renderDashboard();
          }
          showToast(res?.error || "Erro ao atualizar status na nuvem.");
          return;
        }
      } catch (err) {
        if (item && prevStatus) {
          item.status = prevStatus;
          item.updatedAt = prevUpdatedAt;
          lastAdminSyncSig = computeAdminSyncSig(state.orders, state.accounts);
          renderDashboard();
        }
        showToast(err.message || "Erro ao atualizar status.");
        return;
      }
    } else if (mode === "local-server") {
      const res = await fetch(`/api/orders/${encodeURIComponent(orderId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + state.adminToken },
        body: JSON.stringify({ status: newStatus })
      });
      if (!res.ok) {
        if (item && prevStatus) {
          item.status = prevStatus;
          item.updatedAt = prevUpdatedAt;
          lastAdminSyncSig = computeAdminSyncSig(state.orders, state.accounts);
          renderDashboard();
        }
        showToast("Erro ao atualizar status.");
        return;
      }
    } else {
      const db = readLocalDb();
      const target = db.orders.find((o) => o.id === orderId);
      if (target) {
        target.status = newStatus;
        target.updatedAt = new Date().toISOString();
        writeLocalDb(db);
      }
    }

    S.broadcastOrderSync({ type: "order-status", orderId, status: newStatus });
    const stObj = STATUS_LIST.find((s) => s.id === newStatus);
    showToast(`Pedido #${orderId} → ${stObj ? stObj.label : newStatus}`);
  }

  async function deleteOrder(orderId) {
    const mode = S.getBackendMode();

    if (mode === "supabase") {
      try {
        const res = await S.callCloudRpc("brisa_admin_delete_order", {
          p_pin: state.pin,
          p_order_id: orderId
        });
        if (!res || !res.ok) {
          showToast(res?.error || "Erro ao excluir pedido.");
          return;
        }
      } catch (err) {
        showToast(err.message || "Erro ao excluir pedido.");
        return;
      }
    } else if (mode === "local-server") {
      const res = await fetch(`/api/orders/${encodeURIComponent(orderId)}`, { method: "DELETE", headers: { Authorization: "Bearer " + state.adminToken } });
      if (!res.ok) {
        showToast("Erro ao excluir pedido.");
        return;
      }
    } else {
      const db = readLocalDb();
      db.orders = db.orders.filter((o) => o.id !== orderId);
      writeLocalDb(db);
    }

    state.orders = state.orders.filter((o) => o.id !== orderId);
    lastAdminSyncSig = computeAdminSyncSig(state.orders, state.accounts);
    S.broadcastOrderSync({ type: "order-deleted", orderId });
    showToast(`Pedido #${orderId} excluído.`);
    renderDashboard();
  }

  function isAndroidDevice() {
    return /Android/i.test(navigator.userAgent || "");
  }

  function buildWhatsAppBusinessUrl(phone, msg) {
    const digits = S.normalizePhone(phone);
    const fullPhone = digits.startsWith("55") && digits.length > 11 ? digits : `55${digits}`;
    const encodedMsg = msg ? encodeURIComponent(msg) : "";
    const fallbackUrl = `https://api.whatsapp.com/send?phone=${fullPhone}${encodedMsg ? `&text=${encodedMsg}` : ""}`;

    if (isAndroidDevice()) {
      // No Android, direciona explicitamente para o app WhatsApp Business (package=com.whatsapp.w4b)
      // ignorando o WhatsApp pessoal, com fallback automático caso não esteja instalado.
      return `intent://send?phone=${fullPhone}${encodedMsg ? `&text=${encodedMsg}` : ""}#Intent;package=com.whatsapp.w4b;scheme=whatsapp;S.browser_fallback_url=${encodeURIComponent(fallbackUrl)};end;`;
    }
    return fallbackUrl;
  }

  function openWhatsAppBusiness(phone, msg) {
    const url = buildWhatsAppBusinessUrl(phone, msg);
    if (isAndroidDevice()) {
      window.location.href = url;
    } else {
      window.open(url, "_blank", "noopener");
    }
  }

  function buildCustomerNotifyMessage(order) {
    const first = S.firstName(order.customerName);
    let statusLine = `recebemos seu pedido *#${order.id}* na Brisa do Sol Açaí! Em breve iniciaremos o preparo. ✅`;
    if (order.status === "preparando") {
      statusLine = `seu pedido *#${order.id}* já está *em preparo* fresquinho na hora! 🥣✨`;
    } else if (order.status === "saiu") {
      statusLine =
        order.mode === "delivery"
          ? `seu pedido *#${order.id}* acabou de *sair para entrega*! 🛵💨`
          : `seu pedido *#${order.id}* está *prontinho para retirada*! 🛍️☀️`;
    } else if (order.status === "concluido") {
      statusLine = `obrigado pela preferência no pedido *#${order.id}*! Esperamos que tenha amado seu açaí. 💜`;
    } else if (order.status === "cancelado") {
      statusLine = `informamos que o pedido *#${order.id}* foi cancelado. Qualquer dúvida estamos à disposição!`;
    }
    return `Olá, ${first}! ☀️\nAqui é da *Brisa do Sol Açaí* — ${statusLine}`;
  }

  function buildCustomerNotifyUrl(order) {
    return buildWhatsAppBusinessUrl(order.phone, buildCustomerNotifyMessage(order));
  }

  function printKitchenTicket(order) {
    const win = window.open("", "_blank", "width=380,height=640");
    if (!win) {
      showToast("Libere pop-ups para imprimir a comanda.");
      return;
    }
    const itemsHtml = (order.items || [])
      .map(
        (i) => `
      <div style="margin-bottom:8px;border-bottom:1px dashed #999;padding-bottom:6px;">
        <strong>${i.qty}x ${S.escapeHtml(i.name)}</strong> — ${S.money(i.unitPrice * i.qty)}
        ${i.details && i.details.length ? `<div style="font-size:12px;margin-top:3px;">${i.details.map((d) => "• " + S.escapeHtml(d)).join("<br>")}</div>` : ""}
      </div>
    `
      )
      .join("");

    win.document.write(`
      <!DOCTYPE html>
      <html lang="pt-BR">
      <head>
        <meta charset="UTF-8">
        <title>Comanda #${S.escapeHtml(order.id)}</title>
        <style>
          body { font-family: monospace; max-width: 300px; margin: 12px auto; color: #000; font-size: 13px; }
          h2, p { margin: 4px 0; }
          hr { border: none; border-top: 1px dashed #000; margin: 10px 0; }
        </style>
      </head>
      <body>
        <h2 style="text-align:center;">BRISA DO SOL AÇAÍ</h2>
        <p style="text-align:center;">COMANDA #${S.escapeHtml(order.id)}</p>
        <p style="text-align:center;">${S.escapeHtml(S.formatDateTime(order.createdAt))}</p>
        <hr>
        <p><strong>Cliente:</strong> ${S.escapeHtml(order.customerName)}</p>
        <p><strong>Tel:</strong> ${S.escapeHtml(S.formatPhone(order.phone))}</p>
        <p><strong>Modalidade:</strong> ${order.mode === "delivery" ? "DELIVERY" : "RETIRADA"}</p>
        ${order.mode === "delivery" ? `<p><strong>End:</strong> ${S.escapeHtml(order.address)}${order.neighborhood ? " - " + S.escapeHtml(order.neighborhood) : ""}${order.reference ? " (" + S.escapeHtml(order.reference) + ")" : ""}</p>` : ""}
        <p><strong>Pagamento:</strong> ${S.escapeHtml(order.payment)}${order.changeFor ? " | Troco: " + S.escapeHtml(order.changeFor) : ""}</p>
        ${order.notes ? `<p><strong>Obs:</strong> ${S.escapeHtml(order.notes)}</p>` : ""}
        <hr>
        ${itemsHtml}
        <p style="font-size:15px;"><strong>TOTAL: ${S.money(order.subtotal)}</strong></p>
        <script>window.onload = function(){ window.print(); };<\/script>
      </body>
      </html>
    `);
    win.document.close();
  }

  function downloadCsvFile(filename, header, rows) {
    const csv = [header, ...rows]
      .map((r) => r.map((cell) => `"${String(cell ?? "").replace(/"/g, '""')}"`).join(";"))
      .join("\n");
    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }

  function exportCsv() {
    if (!state.orders.length) {
      showToast("Não há pedidos para exportar.");
      return;
    }
    const header = ["Codigo", "Data", "Status", "Cliente", "Telefone", "Modalidade", "Endereco", "Pagamento", "Subtotal", "Itens"];
    const rows = state.orders.map((o) => [
      o.id,
      S.formatDateTime(o.createdAt),
      o.status,
      o.customerName,
      S.formatPhone(o.phone),
      o.mode === "delivery" ? "Delivery" : "Retirada",
      [o.address, o.neighborhood, o.reference].filter(Boolean).join(" - "),
      o.payment,
      Number(o.subtotal || 0).toFixed(2).replace(".", ","),
      (o.items || []).map((i) => `${i.qty}x ${i.name}`).join(" | ")
    ]);
    downloadCsvFile(`pedidos-brisa-do-sol-${todayLocalKey()}.csv`, header, rows);
    showToast("CSV de pedidos exportado!");
  }

  // =========================================================================
  // Central de Alertas Chamativos de Novo Pedido (Celular & Desktop)
  // =========================================================================
  function updateAlertsButtonUi() {
    if (!alertsBtn || !A) return;
    const prefs = A.getPrefs();
    if (prefs.enabled) {
      alertsBtn.className = "btn btn-pink btn-sm alerts-active-btn";
      alertsBtn.innerHTML = `<span class="alert-live-dot"></span>🔔 Alertas`;
    } else {
      alertsBtn.className = "btn btn-soft btn-sm";
      alertsBtn.textContent = "🔕 Alertas OFF";
    }
  }

  function updateNotificationButtonUi() {
    if (!notificationBtn || !A) return;
    const permission = A.getNotificationPermission();
    notificationBtn.classList.remove("hidden");
    if (permission === "granted") {
      notificationBtn.textContent = "✅ Notificações ativadas";
      notificationBtn.className = "btn btn-soft btn-sm";
      notificationBtn.title = "Este celular está autorizado a exibir alertas de novos pedidos.";
    } else if (permission === "denied") {
      notificationBtn.textContent = "🔔 Permissão bloqueada";
      notificationBtn.className = "btn btn-danger-soft btn-sm";
      notificationBtn.title = "Altere a permissão de notificações nas configurações do navegador ou do Android.";
    } else if (permission === "unsupported") {
      notificationBtn.textContent = "Notificações indisponíveis";
      notificationBtn.className = "btn btn-soft btn-sm";
      notificationBtn.title = "Este navegador não oferece notificações nativas.";
    } else {
      notificationBtn.textContent = "🔔 Ativar notificações";
      notificationBtn.className = "btn btn-purple-outline btn-sm";
      notificationBtn.title = "Permitir alertas de novos pedidos neste celular.";
    }
  }

  function detectIncomingOrders(incomingList) {
    const list = Array.isArray(incomingList) ? incomingList : [];
    const pendingNewCount = list.filter((o) => o.status === "enviado").length;
    if (A) A.setAppBadge(pendingNewCount);

    if (!ordersInitialized) {
      knownOrderIds = new Set(list.map((o) => o.id));
      ordersInitialized = true;
      return;
    }

    const brandNew = list.filter((o) => o && o.id && !knownOrderIds.has(o.id) && o.status !== "cancelado");
    list.forEach((o) => {
      if (o && o.id) knownOrderIds.add(o.id);
    });

    if (brandNew.length > 0) {
      triggerUrgentOrderAlert(brandNew, false);
    }
  }

  function triggerUrgentOrderAlert(ordersList, isSimulation) {
    if (!ordersList || !ordersList.length) return;
    const prefs = A ? A.getPrefs() : { enabled: true };
    if (!isSimulation && !prefs.enabled) return;

    const tagged = ordersList.map((o) => ({ ...o, _isSimulation: Boolean(isSimulation) }));
    const existingIds = new Set(activeAlertQueue.map((o) => o.id));
    tagged.forEach((o) => {
      if (!existingIds.has(o.id)) activeAlertQueue.unshift(o);
    });

    if (A) {
      A.startAlarmLoop(activeAlertQueue.length);
      A.showNativeOrderNotification(tagged[0]);
    }
    renderUrgentOrderOverlay();
  }

  function closeUrgentOrderOverlay() {
    activeAlertQueue = [];
    if (A) A.stopAlarmLoop();
    const overlay = document.getElementById("newOrderAlertOverlay");
    if (overlay) overlay.classList.add("hidden");
  }

  function renderUrgentOrderOverlay() {
    const overlay = document.getElementById("newOrderAlertOverlay");
    const body = document.getElementById("newOrderAlertBody");
    if (!overlay || !body) return;

    if (!activeAlertQueue.length) {
      closeUrgentOrderOverlay();
      return;
    }

    const order = activeAlertQueue[0];
    const extraCount = activeAlertQueue.length - 1;
    const itemsHtml = (order.items || [])
      .map(
        (it) => `
        <div class="urgent-item-line">
          <span><strong>${it.qty}x</strong> ${S.escapeHtml(it.name)}</span>
          <strong>${S.money(it.unitPrice * it.qty)}</strong>
        </div>
      `
      )
      .join("");

    body.innerHTML = `
      <div class="urgent-order-head">
        <div class="urgent-bell-wrap" aria-hidden="true">
          <span class="urgent-bell-icon">🔔</span>
        </div>
        <div class="urgent-head-badge">${order._isSimulation ? "🧪 SIMULAÇÃO DE ALERTA NO CELULAR" : "🚨 NOVO PEDIDO CHEGOU!"}</div>
        <h2 id="urgentAlertTitle">Pedido #${S.escapeHtml(order.id)}</h2>
        ${extraCount > 0 ? `<div class="urgent-queue-pill">+ ${extraCount} outro(s) pedido(s) aguardando aceite</div>` : ""}
      </div>

      <div class="urgent-order-summary">
        <div class="urgent-price-banner">
          <span>VALOR DO PEDIDO</span>
          <strong>${S.money(order.subtotal)}</strong>
        </div>

        <div class="urgent-meta-grid">
          <div>
            <small>Cliente</small>
            <strong>${S.escapeHtml(order.customerName)}</strong>
          </div>
          <div>
            <small>Modalidade</small>
            <strong>${order.mode === "delivery" ? "🛵 Delivery" : "🛍️ Retirada"}</strong>
          </div>
          <div>
            <small>Pagamento</small>
            <strong>${S.escapeHtml(order.payment || "Pix")}${order.changeFor ? ` (Troco ${S.escapeHtml(order.changeFor)})` : ""}</strong>
          </div>
          <div>
            <small>Telefone</small>
            <strong>${S.escapeHtml(S.formatPhone(order.phone))}</strong>
          </div>
        </div>

        ${
          order.mode === "delivery" && order.address
            ? `<div class="urgent-address-box">📍 <strong>${S.escapeHtml(order.address)}${order.neighborhood ? " — " + S.escapeHtml(order.neighborhood) : ""}</strong></div>`
            : ""
        }

        <div class="urgent-items-box">
          ${itemsHtml || `<div class="urgent-item-line"><span>Pedido recebido</span><strong>${S.money(order.subtotal)}</strong></div>`}
        </div>
      </div>

      <div class="urgent-actions-stack">
        <button type="button" class="btn btn-green btn-full urgent-main-btn" id="urgentAcceptOrderBtn">
          ${order._isSimulation ? "✅ Entendi — Parar Alarme de Teste" : "✅ ACEITAR E INICIAR PREPARO"}
        </button>
        ${
          !order._isSimulation
            ? `
          <button type="button" class="btn btn-pink btn-full" id="urgentAcceptWhatsAppBtn">
            📲 Aceitar + Avisar no WhatsApp Business
          </button>
        `
            : ""
        }
        <button type="button" class="btn btn-soft btn-full" id="urgentSilenceBtn">
          🔇 Silenciar Alarme e Ver no Painel
        </button>
      </div>
    `;

    overlay.classList.remove("hidden");

    document.getElementById("urgentAcceptOrderBtn")?.addEventListener("click", async () => {
      const target = activeAlertQueue.shift();
      if (!activeAlertQueue.length && A) A.stopAlarmLoop();
      if (target && !target._isSimulation) {
        await setOrderStatus(target.id, "preparando");
      } else {
        showToast("Teste de alerta concluído! Seu celular está pronto.");
      }
      renderUrgentOrderOverlay();
    });

    document.getElementById("urgentAcceptWhatsAppBtn")?.addEventListener("click", async () => {
      const target = activeAlertQueue.shift();
      if (!activeAlertQueue.length && A) A.stopAlarmLoop();
      if (target && !target._isSimulation) {
        await setOrderStatus(target.id, "preparando");
        const updated = { ...target, status: "preparando" };
        openWhatsAppBusiness(updated.phone, buildCustomerNotifyMessage(updated));
      }
      renderUrgentOrderOverlay();
    });

    document.getElementById("urgentSilenceBtn")?.addEventListener("click", () => {
      const target = activeAlertQueue[0];
      closeUrgentOrderOverlay();
      if (target && !target._isSimulation) {
        state.tab = "pedidos";
        state.statusFilter = "todos";
        renderDashboard();
      }
    });
  }

  function simulateIncomingOrderAlert() {
    if (A) A.unlockAudio();
    const fakeOrder = {
      id: "TESTE-01",
      customerName: "Cliente Exemplo (Teste)",
      phone: "84994527534",
      mode: "delivery",
      address: "Av. da Praia, 250",
      neighborhood: "Centro",
      payment: "Pix",
      subtotal: 37.0,
      status: "enviado",
      items: [
        { qty: 1, name: "Ferrero Rocher (Copo Trufado 400 ml)", unitPrice: 22.0 },
        { qty: 1, name: "Açaí Gourmet 300 ml", unitPrice: 15.0 }
      ]
    };
    document.getElementById("alertSettingsModal")?.classList.add("hidden");
    triggerUrgentOrderAlert([fakeOrder], true);
  }

  async function loadCloudAlertConfigSilent() {
    if (S.getBackendMode() !== "supabase") return;
    if (localStorage.getItem(CLOUD_ALERTS_FLAG) !== "1") return;
    try {
      const res = await S.callCloudRpc("brisa_admin_get_alert_config", { p_pin: state.pin });
      if (res && res.authorized) {
        cloudAlertConfig = {
          loaded: true,
          telegramConfigured: Boolean(res.telegramConfigured),
          telegramChatId: res.telegramChatId || "",
          telegramTokenHint: res.telegramTokenHint || "",
          ntfyTopic: res.ntfyTopic || "",
          panelUrl: res.panelUrl || ""
        };
      }
    } catch {}
  }

  function openAlertSettingsModal() {
    if (A) A.unlockAudio();
    renderAlertSettingsModal();
    document.getElementById("alertSettingsModal")?.classList.remove("hidden");
    loadCloudAlertConfigSilent().then(() => {
      if (!document.getElementById("alertSettingsModal")?.classList.contains("hidden")) {
        renderAlertSettingsModal();
      }
    });
  }

  function renderAlertSettingsModal() {
    const container = document.getElementById("alertSettingsContent");
    if (!container || !A) return;
    const prefs = A.getPrefs();
    const notifPerm = A.getNotificationPermission();
    const topic = cloudAlertConfig.ntfyTopic || A.getNtfyTopic();
    const wakeSupported = A.isWakeLockSupported();
    const wakeActive = A.isWakeLockActive();
    const isSupabaseMode = S.getBackendMode() === "supabase";
    const defaultPanelUrl =
      cloudAlertConfig.panelUrl ||
      (window.location.href.startsWith("https://") ? window.location.href.split("#")[0].split("?")[0] : "");

    const permBadge =
      notifPerm === "granted"
        ? `<span class="alert-status-pill ok">✅ Permitida</span>`
        : notifPerm === "denied"
        ? `<span class="alert-status-pill err">🚫 Bloqueada no navegador</span>`
        : notifPerm === "unsupported"
        ? `<span class="alert-status-pill warn">ℹ️ Não suportada neste navegador</span>`
        : `<span class="alert-status-pill warn">⚠️ Aguardando permissão</span>`;

    const tgStatusBadge = cloudAlertConfig.telegramConfigured
      ? `<span class="alert-status-pill ok">✅ Telegram Conectado na Nuvem (${S.escapeHtml(cloudAlertConfig.telegramTokenHint || "ativo")})</span>`
      : `<span class="alert-status-pill warn">⭐ Recomendado para Tela Bloqueada (Android &amp; iPhone)</span>`;

    container.innerHTML = `
      <div class="alert-settings-sections">
        <!-- Bloco 1: TELEGRAM BOT (RECOMENDADO — 100% Confiável na Tela Bloqueada!) -->
        <div class="alert-setting-box telegram-box">
          <div class="alert-box-head">
            <h4>✈️ 1. Bot do Telegram (RECOMENDADO p/ Tela Bloqueada)</h4>
            <div style="margin:4px 0 6px;">${tgStatusBadge}</div>
            <p>O <strong>Telegram</strong> não é bloqueado pela economia de bateria do Android nem do iPhone — toca em <strong>menos de 1 segundo com a tela apagada</strong> e permite escolher um <strong>toque de sirene/alarme exclusivo</strong> para os pedidos da loja!</p>
          </div>

          <ol class="ntfy-steps-list">
            <li>No <strong>Supabase → SQL Editor</strong>, rode 1 vez o arquivo <code>supabase/alerts_upgrade.sql</code>.</li>
            <li>No Telegram, abra <strong>@BotFather</strong> → envie <code>/newbot</code> → copie o <strong>Token</strong> gerado e envie <code>/start</code> no seu novo bot.</li>
            <li>No Telegram, abra <strong>@userinfobot</strong> → envie <code>/start</code> → copie o seu número <strong>Id (Chat ID)</strong>.</li>
            <li>Cole abaixo e salve — o token fica <strong>100% secreto</strong> no Supabase (nunca vai para o GitHub!).</li>
          </ol>

          <form id="telegramAlertConfigForm" class="tg-config-form">
            <div class="field-group">
              <label for="tgBotTokenInput">Token do Bot (@BotFather) ${cloudAlertConfig.telegramConfigured ? "(deixe vazio p/ manter o atual)" : "*"}</label>
              <input type="password" id="tgBotTokenInput" placeholder="${cloudAlertConfig.telegramConfigured ? "Token salvo com segurança (" + S.escapeHtml(cloudAlertConfig.telegramTokenHint) + ")" : "Ex: 7123456789:AAH..."}" autocomplete="off">
            </div>
            <div class="tg-form-row">
              <div class="field-group" style="flex:1;">
                <label for="tgChatIdInput">Seu Chat ID (@userinfobot) *</label>
                <input type="text" id="tgChatIdInput" value="${S.escapeHtml(cloudAlertConfig.telegramChatId)}" placeholder="Ex: 987654321">
              </div>
              <div class="field-group" style="flex:1;">
                <label for="tgPanelUrlInput">Link do Painel (GitHub Pages)</label>
                <input type="url" id="tgPanelUrlInput" value="${S.escapeHtml(defaultPanelUrl)}" placeholder="https://seuusuario.github.io/.../lojista.html">
              </div>
            </div>
            <div class="tg-actions-row">
              <button type="submit" class="btn btn-purple btn-sm" ${!isSupabaseMode ? "disabled" : ""}>💾 Salvar no Supabase</button>
              <button type="button" class="btn btn-pink btn-sm" id="testTgNowBtn" ${!isSupabaseMode ? "disabled" : ""}>📲 Testar Agora</button>
              <button type="button" class="btn btn-green btn-sm" id="testTgDelayBtn" ${!isSupabaseMode ? "disabled" : ""}>⏱️ Testar em 10s (Bloqueie a tela!)</button>
            </div>
          </form>
          <p class="ntfy-hint" id="tgConfigStatus">
            ${isSupabaseMode ? "Dica: toque em <strong>Testar em 10s</strong> e bloqueie a tela do celular imediatamente para confirmar o alarme com a tela apagada!" : "Conecte o Supabase em js/cloud-config.js para ativar o disparo pelo servidor."}
          </p>
        </div>

        <!-- Bloco 2: Modo Plantão no Painel -->
        <div class="alert-setting-box">
          <div class="alert-box-head">
            <h4>📢 2. Alerta Chamativo no Painel Aberto (Modo Plantão)</h4>
            <p>Quando o painel estiver aberto no balcão (celular ou PC), dispara som alto, vibração e tela cheia piscante em até 8 segundos.</p>
          </div>

          <label class="alert-toggle-row">
            <span>
              <strong>Ativar alerta chamativo de novos pedidos</strong>
              <small>Mostra tela piscante + toca alarme assim que o pedido chegar</small>
            </span>
            <input type="checkbox" id="prefAlertEnabled" ${prefs.enabled ? "checked" : ""}>
          </label>

          <div class="alert-sound-row">
            <div class="field-group" style="flex:1;min-width:180px;">
              <label for="prefSoundStyle">Toque do Alarme</label>
              <select id="prefSoundStyle">
                <option value="ifood" ${prefs.soundStyle === "ifood" ? "selected" : ""}>🔔 Campainha Delivery (Estilo iFood)</option>
                <option value="sirene" ${prefs.soundStyle === "sirene" ? "selected" : ""}>🚨 Sirene Urgente Forte</option>
                <option value="sino" ${prefs.soundStyle === "sino" ? "selected" : ""}>🛎️ Sino de Balcão Clássico</option>
              </select>
            </div>
            <button type="button" class="btn btn-purple-outline btn-sm" id="previewSoundBtn" style="margin-top:22px;">▶ Ouvir</button>
          </div>

          <label class="alert-toggle-row">
            <span>
              <strong>Repetir alarme a cada 4,5s até aceitar</strong>
              <small>Não deixa passar despercebido mesmo na correria do balcão</small>
            </span>
            <input type="checkbox" id="prefRepeatAlarm" ${prefs.repeatUntilAccepted ? "checked" : ""}>
          </label>

          <label class="alert-toggle-row">
            <span>
              <strong>Vibrar forte no celular</strong>
              <small>Pulso longo de vibração em smartphones Android</small>
            </span>
            <input type="checkbox" id="prefVibrate" ${prefs.vibrate ? "checked" : ""}>
          </label>

          <label class="alert-toggle-row">
            <span>
              <strong>☀️ Manter tela ligada (Modo Balcão)</strong>
              <small>${wakeSupported ? (wakeActive ? "Ativo agora — a tela não vai apagar" : "Evita que o celular apague a tela no balcão") : "Disponível em Chrome / Edge / Safari atualizados"}</small>
            </span>
            <input type="checkbox" id="prefWakeLock" ${prefs.wakeLock ? "checked" : ""} ${!wakeSupported ? "disabled" : ""}>
          </label>

          <div class="alert-notif-row">
            <div>
              <strong>Notificação Nativa do Celular</strong>
              <div style="margin-top:4px;">${permBadge}</div>
            </div>
            ${
              notifPerm !== "granted" && notifPerm !== "unsupported"
                ? `<button type="button" class="btn btn-purple btn-sm" id="requestNativeNotifBtn">📲 Permitir Agora</button>`
                : ""
            }
          </div>

          <button type="button" class="btn btn-pink btn-full" id="simulateAlertBtn" style="margin-top:12px;">
            🚨 Simular Novo Pedido (Testar Tela Cheia + Som + Vibração)
          </button>
        </div>

        <!-- Bloco 3: Alternativa ntfy (Corrigida + Guia para destravar Tela Bloqueada) -->
        <div class="alert-setting-box ntfy-box">
          <div class="alert-box-head">
            <h4>📱 3. Alternativa: App ntfy (Guia p/ Destravar Tela Bloqueada)</h4>
            <p>Se quiser usar o app <strong>ntfy</strong> com a tela bloqueada, o celular bloqueia por padrão se a bateria estiver otimizada. Faça os ajustes abaixo e teste com o botão de <strong>10s</strong>:</p>
          </div>

          <div class="ntfy-topic-box">
            <div style="min-width:0;flex:1;">
              <small>Canal privado da Brisa do Sol Açaí:</small>
              <code id="ntfyTopicDisplay">${S.escapeHtml(topic || "Não configurado")}</code>
            </div>
            <button type="button" class="btn btn-soft btn-sm" id="copyNtfyTopicBtn">📋 Copiar</button>
          </div>

          <div class="tg-actions-row" style="margin-top:10px;">
            <button type="button" class="btn btn-purple btn-sm" id="sendTestPushBtn" style="flex:1;">📲 Testar ntfy Agora</button>
            <button type="button" class="btn btn-green btn-sm" id="sendTestPushDelayBtn" style="flex:1;">⏱️ Testar em 10s (Bloqueie a tela!)</button>
          </div>
          <p class="ntfy-hint" id="testPushStatus">Envio atualizado com Prioridade 5 (Urgente) e agendamento no servidor ntfy para teste real com tela bloqueada.</p>

          <div class="ntfy-fix-checklist">
            <strong>🔧 Por que o ntfy não toca com a tela bloqueada? Verifique estes 3 itens no celular:</strong>
            <ul>
              <li><strong>Android (Samsung / Xiaomi / Motorola):</strong> Segure o ícone do <code>ntfy</code> → <em>Informações do app → Bateria →</em> marque <strong>Sem restrições</strong>. Dentro do app <code>ntfy</code> → <em>Configurações</em> → ative <strong>Entrega instantânea (Instant Delivery)</strong>. Em <em>Notificações → Categorias → Máxima/Urgente</em> → ative <strong>Tela de bloqueio + Pop-up + Som</strong>.</li>
              <li><strong>iPhone (iOS):</strong> <em>Ajustes → Notificações → ntfy</em> → ative <strong>Tela Bloqueada</strong>, <strong>Banners (Persistente)</strong> e <strong>Sons</strong>. Se criou o canal antes de liberar notificações, apague o canal no <code>ntfy</code> e adicione novamente.</li>
            </ul>
          </div>
        </div>

        <div class="pwa-install-tip">
          💡 <strong>Dica de ouro no celular:</strong> abra <code>lojista.html</code> no Chrome ou Safari e toque em <strong>"Adicionar à tela inicial"</strong> para instalar o Painel do Lojista como aplicativo próprio!
        </div>
      </div>
    `;

    // ---- Eventos Telegram Bot (Supabase Server-Side) ----
    document.getElementById("telegramAlertConfigForm")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const statusEl = document.getElementById("tgConfigStatus");
      const tokenVal = document.getElementById("tgBotTokenInput")?.value.trim() || "";
      const chatIdVal = document.getElementById("tgChatIdInput")?.value.trim() || "";
      const panelUrlVal = document.getElementById("tgPanelUrlInput")?.value.trim() || "";

      if (!cloudAlertConfig.telegramConfigured && !tokenVal) {
        if (statusEl) statusEl.innerHTML = `<strong style="color:var(--danger);">Informe o Token do Bot gerado no @BotFather.</strong>`;
        return;
      }
      if (!chatIdVal) {
        if (statusEl) statusEl.innerHTML = `<strong style="color:var(--danger);">Informe o seu Chat ID obtido no @userinfobot.</strong>`;
        return;
      }

      if (statusEl) statusEl.textContent = "⏳ Salvando configuração segura no Supabase...";
      try {
        const res = await S.callCloudRpc("brisa_admin_save_alert_config", {
          p_pin: state.pin,
          p_telegram_token: tokenVal || null,
          p_telegram_chat_id: chatIdVal,
          p_ntfy_topic: topic || "",
          p_panel_url: panelUrlVal
        });
        if (!res || !res.ok) {
          throw new Error(res?.error || "Não foi possível salvar.");
        }
        localStorage.setItem(CLOUD_ALERTS_FLAG, "1");
        cloudAlertConfig = {
          loaded: true,
          telegramConfigured: Boolean(res.telegramConfigured),
          telegramChatId: res.telegramChatId || chatIdVal,
          telegramTokenHint: res.telegramTokenHint || "",
          ntfyTopic: res.ntfyTopic || topic || "",
          panelUrl: res.panelUrl || panelUrlVal
        };
        showToast("Bot do Telegram salvo com segurança no Supabase!");
        renderAlertSettingsModal();
        const freshStatus = document.getElementById("tgConfigStatus");
        if (freshStatus) {
          freshStatus.innerHTML = `<strong style="color:var(--green);">✅ Salvo no Supabase! Agora clique em "⏱️ Testar em 10s" e bloqueie a tela do celular para confirmar!</strong>`;
        }
      } catch (err) {
        if (statusEl) {
          statusEl.innerHTML = `<strong style="color:var(--danger);">⚠️ Execute primeiro o arquivo <code>supabase/alerts_upgrade.sql</code> no SQL Editor do Supabase e clique em Salvar novamente.</strong>`;
        }
      }
    });

    async function runTelegramServerTest(delaySec) {
      const statusEl = document.getElementById("tgConfigStatus");
      if (statusEl) {
        statusEl.innerHTML =
          delaySec > 0
            ? `<strong style="color:var(--purple);">⏱️ BLOQUEIE A TELA DO CELULAR AGORA! O servidor Supabase enviará o alerta no Telegram em ${delaySec} segundos...</strong>`
            : "⏳ Disparando alerta de teste no Telegram pelo servidor Supabase...";
      }
      try {
        const res = await S.callCloudRpc("brisa_admin_test_alert", {
          p_pin: state.pin,
          p_channel: "telegram",
          p_delay_sec: delaySec
        });
        if (res && res.telegramSent) {
          if (statusEl) {
            statusEl.innerHTML = `<strong style="color:var(--green);">✅ Alerta disparado para o Telegram pelo servidor Supabase! Confira seu celular.</strong>`;
          }
          showToast("Teste do Telegram enviado!");
        } else {
          if (statusEl) {
            statusEl.innerHTML = `<strong style="color:var(--danger);">⚠️ Salve primeiro o Token e o Chat ID acima antes de testar.</strong>`;
          }
        }
      } catch {
        if (statusEl) {
          statusEl.innerHTML = `<strong style="color:var(--danger);">⚠️ Execute o arquivo <code>supabase/alerts_upgrade.sql</code> no SQL Editor do Supabase e salve seu Bot primeiro.</strong>`;
        }
      }
    }

    document.getElementById("testTgNowBtn")?.addEventListener("click", () => runTelegramServerTest(0));
    document.getElementById("testTgDelayBtn")?.addEventListener("click", () => runTelegramServerTest(10));

    // ---- Eventos Modo Plantão no Painel ----
    document.getElementById("prefAlertEnabled")?.addEventListener("change", (e) => {
      A.savePrefs({ enabled: e.target.checked });
      updateAlertsButtonUi();
      showToast(e.target.checked ? "Alertas chamativos ativados!" : "Alertas do painel pausados.");
      renderDashboard();
    });

    document.getElementById("prefSoundStyle")?.addEventListener("change", (e) => {
      A.savePrefs({ soundStyle: e.target.value });
      A.playAlertSound(e.target.value);
    });

    document.getElementById("previewSoundBtn")?.addEventListener("click", () => {
      const style = document.getElementById("prefSoundStyle")?.value || "ifood";
      A.playAlertSound(style);
      A.vibrateStrong();
    });

    document.getElementById("prefRepeatAlarm")?.addEventListener("change", (e) => {
      A.savePrefs({ repeatUntilAccepted: e.target.checked });
    });

    document.getElementById("prefVibrate")?.addEventListener("change", (e) => {
      A.savePrefs({ vibrate: e.target.checked });
      if (e.target.checked) A.vibrateStrong();
    });

    document.getElementById("prefWakeLock")?.addEventListener("change", async (e) => {
      const want = e.target.checked;
      A.savePrefs({ wakeLock: want });
      const active = await A.setWakeLock(want);
      showToast(want ? (active ? "Tela mantida ligada (Modo Balcão)!" : "Modo Balcão ativado.") : "Modo Balcão desativado.");
      renderAlertSettingsModal();
    });

    document.getElementById("requestNativeNotifBtn")?.addEventListener("click", async () => {
      const perm = await A.requestNotificationPermission();
      showToast(perm === "granted" ? "Notificações nativas liberadas!" : "Verifique as permissões de notificação do navegador.");
      renderAlertSettingsModal();
      renderDashboard();
    });

    document.getElementById("simulateAlertBtn")?.addEventListener("click", simulateIncomingOrderAlert);

    // ---- Eventos ntfy ----
    document.getElementById("copyNtfyTopicBtn")?.addEventListener("click", async () => {
      if (!topic) return;
      try {
        await navigator.clipboard.writeText(topic);
        showToast("Canal copiado! Cole no app ntfy do seu celular.");
      } catch {
        showToast(`Canal: ${topic}`);
      }
    });

    async function runNtfyTest(delayStr) {
      const statusEl = document.getElementById("testPushStatus");
      if (!topic) {
        showToast("Configure um canal ntfyTopic em js/cloud-config.js.");
        return;
      }
      if (statusEl) {
        statusEl.innerHTML = delayStr
          ? `<strong style="color:var(--purple);">⏳ Agendando no servidor ntfy para daqui a 10 segundos...</strong>`
          : "⏳ Enviando push urgente de teste (Prioridade 5)...";
      }
      const res = await A.sendRemotePushAlert(
        {
          id: "TESTE",
          customerName: delayStr ? "Teste Tela Bloqueada (Brisa do Sol)" : "Teste de Alerta Brisa do Sol",
          phone: "(84) 99452-7534",
          mode: "delivery",
          address: "Seu celular recebeu o Push Urgente!",
          payment: "Pix",
          subtotal: 22.0,
          items: [{ qty: 1, name: "Ferrero Rocher 400 ml (Teste)", unitPrice: 22.0 }]
        },
        topic,
        delayStr ? { delay: delayStr } : {}
      );
      if (res && res.ok) {
        if (statusEl) {
          statusEl.innerHTML = delayStr
            ? `<strong style="color:var(--green);">⏱️ AGENDADO NO SERVIDOR! BLOQUEIE A TELA DO CELULAR AGORA — o alerta vai chegar em 10 segundos no canal "${S.escapeHtml(topic)}"!</strong>`
            : `<strong style="color:var(--green);">✅ Push URGENTE (Prioridade 5) enviado para "${S.escapeHtml(topic)}"! Confira no app ntfy do celular.</strong>`;
        }
        showToast(delayStr ? "Bloqueie a tela! Chegará em 10s." : "Push ntfy enviado!");
      } else {
        if (statusEl) {
          statusEl.innerHTML = `<strong style="color:var(--danger);">⚠️ Não foi possível enviar agora (${S.escapeHtml(res?.error || "HTTP " + (res?.status || "erro"))}). Verifique sua internet.</strong>`;
        }
      }
    }

    document.getElementById("sendTestPushBtn")?.addEventListener("click", () => runNtfyTest(""));
    document.getElementById("sendTestPushDelayBtn")?.addEventListener("click", () => runNtfyTest("10s"));
  }

  function computeAdminSyncSig(orders, accounts) {
    const ordSig = (Array.isArray(orders) ? orders : [])
      .map((o) => `${o.id}:${o.status}:${o.updatedAt || ""}`)
      .join("|");
    return `${ordSig}#acc:${Array.isArray(accounts) ? accounts.length : 0}`;
  }

  async function pollOrdersQuietly() {
    if (!state.unlocked || isPollingOrders) return;
    isPollingOrders = true;
    const mode = S.getBackendMode();
    let nextOrders = null;
    let nextAccounts = null;

    try {
      if (mode === "supabase") {
        const data = await S.callCloudRpc("brisa_admin_overview", { p_pin: state.pin });
        if (data && data.authorized) {
          nextOrders = Array.isArray(data.orders) ? data.orders : [];
          nextAccounts = Array.isArray(data.accounts) ? data.accounts : [];
        }
      } else if (mode === "local-server") {
        const res = await fetch("/api/admin/overview", { headers: { Authorization: "Bearer " + state.adminToken }, cache: "no-store" });
        if (res.ok) {
          const data = await res.json();
          nextOrders = Array.isArray(data.orders) ? data.orders : [];
          nextAccounts = Array.isArray(data.accounts) ? data.accounts : [];
        }
      } else {
        const db = readLocalDb();
        nextOrders = db.orders;
        nextAccounts = Object.values(db.accounts);
      }
    } catch {
      isPollingOrders = false;
      return;
    }

    isPollingOrders = false;
    if (!nextOrders) return;

    const nextSig = computeAdminSyncSig(nextOrders, nextAccounts || state.accounts);
    if (nextSig === lastAdminSyncSig) return;

    // Detecta se algum pedido teve status alterado externamente (ex: cliente clicou "Marcar Recebido")
    const prevById = {};
    state.orders.forEach((o) => {
      prevById[o.id] = o.status;
    });
    const externalStatusUpdates = nextOrders.filter((o) => prevById[o.id] && prevById[o.id] !== o.status);

    state.orders = nextOrders;
    state.accounts = nextAccounts || state.accounts;
    lastAdminSyncSig = nextSig;
    detectIncomingOrders(state.orders);

    if (externalStatusUpdates.length > 0) {
      const ch = externalStatusUpdates[0];
      const stObj = STATUS_LIST.find((s) => s.id === ch.status);
      showToast(`Pedido #${ch.id} atualizado → ${stObj ? stObj.label : ch.status}`);
    }

    // Re-renderiza preservando o scroll somente quando houve mudança real (zero piscadas!)
    const activeTag = document.activeElement?.tagName;
    if ((state.tab === "pedidos" || state.tab === "clientes") && !["INPUT", "TEXTAREA", "SELECT"].includes(activeTag)) {
      const y = window.scrollY;
      renderDashboard();
      window.scrollTo(0, y);
    }
  }

  function startAutoRefresh() {
    clearInterval(pollTimer);
    if (!state.autoRefresh || !state.unlocked) return;
    pollTimer = setInterval(() => {
      if (!document.hidden) {
        pollOrdersQuietly();
      }
    }, 2500);
  }

  // =========================================================================
  // Motor de Relatórios (Diário, Semanal e Mensal)
  // =========================================================================
  function getMenuCostMap() {
    const list = FC.computeMenuCosts(state.supplyCosts);
    const map = {};
    list.forEach((item) => {
      map[item.productId] = item;
    });
    return { list, map };
  }

  function computeRangeStats(startKey, endKey, menuCostMap) {
    const allOrders = state.orders.filter((o) => {
      const k = toLocalDateKey(o.createdAt);
      return k >= startKey && k <= endKey;
    });
    const validOrders = allOrders.filter((o) => o.status !== "cancelado");
    const cancelledOrders = allOrders.filter((o) => o.status === "cancelado");
    const expenses = state.expenses.filter((e) => {
      const k = toLocalDateKey(e.date);
      return k >= startKey && k <= endKey;
    });

    const revenue = validOrders.reduce((acc, o) => acc + Number(o.subtotal || 0), 0);
    const expensesTotal = expenses.reduce((acc, e) => acc + Number(e.totalCost || 0), 0);
    const ticketAvg = validOrders.length ? revenue / validOrders.length : 0;

    let estimatedCmv = 0;
    let totalUnits = 0;
    const productMap = {};
    const paymentMap = {};
    const modeMap = { delivery: { count: 0, total: 0 }, retirada: { count: 0, total: 0 } };
    const shiftMap = {
      manha: { label: "Manhã (06h–12h)", count: 0, total: 0 },
      tarde: { label: "Tarde (12h–18h)", count: 0, total: 0 },
      noite: { label: "Noite (18h–00h)", count: 0, total: 0 },
      madrugada: { label: "Madrugada (00h–06h)", count: 0, total: 0 }
    };

    validOrders.forEach((o) => {
      const sub = Number(o.subtotal || 0);
      const pay = String(o.payment || "Outros").trim();
      if (!paymentMap[pay]) paymentMap[pay] = { label: pay, count: 0, total: 0 };
      paymentMap[pay].count += 1;
      paymentMap[pay].total += sub;

      const mKey = o.mode === "retirada" ? "retirada" : "delivery";
      modeMap[mKey].count += 1;
      modeMap[mKey].total += sub;

      const hr = new Date(o.createdAt).getHours();
      if (hr >= 6 && hr < 12) {
        shiftMap.manha.count++;
        shiftMap.manha.total += sub;
      } else if (hr >= 12 && hr < 18) {
        shiftMap.tarde.count++;
        shiftMap.tarde.total += sub;
      } else if (hr >= 18) {
        shiftMap.noite.count++;
        shiftMap.noite.total += sub;
      } else {
        shiftMap.madrugada.count++;
        shiftMap.madrugada.total += sub;
      }

      (o.items || []).forEach((it) => {
        const qty = Math.max(1, Number(it.qty || 1));
        const lineRev = Number(it.unitPrice || 0) * qty;
        const lineCmv = FC.estimateOrderItemCmv(it, menuCostMap);
        estimatedCmv += lineCmv;
        totalUnits += qty;

        const key = it.name || it.productId || "Item do Cardápio";
        if (!productMap[key]) {
          productMap[key] = { name: key, qty: 0, revenue: 0, cmv: 0 };
        }
        productMap[key].qty += qty;
        productMap[key].revenue += lineRev;
        productMap[key].cmv += lineCmv;
      });
    });

    const products = Object.values(productMap)
      .map((p) => ({ ...p, profit: p.revenue - p.cmv }))
      .sort((a, b) => b.revenue - a.revenue || b.qty - a.qty);

    const payments = Object.values(paymentMap).sort((a, b) => b.total - a.total);
    const expenseByCat = {};
    expenses.forEach((e) => {
      const c = e.category || "operacional";
      expenseByCat[c] = (expenseByCat[c] || 0) + Number(e.totalCost || 0);
    });

    return {
      startKey,
      endKey,
      allOrders,
      validOrders,
      cancelledOrders,
      expenses,
      revenue,
      expensesTotal,
      netCash: revenue - expensesTotal,
      estimatedCmv,
      grossProfitEst: revenue - estimatedCmv,
      ticketAvg,
      totalUnits,
      products,
      payments,
      modeMap,
      shiftMap,
      expenseByCat
    };
  }

  function buildCurrentReportModel() {
    const { map: menuCostMap } = getMenuCostMap();
    let title = "";
    let periodSubtitle = "";
    let startKey = "";
    let endKey = "";
    let prevStartKey = "";
    let prevEndKey = "";
    let prevLabel = "";
    let series = [];
    let historyTableTitle = "";
    let historyRows = [];

    if (state.reportMode === "diario") {
      startKey = state.reportDate;
      endKey = state.reportDate;
      prevStartKey = addDays(state.reportDate, -1);
      prevEndKey = prevStartKey;
      prevLabel = `dia anterior (${formatShortDayMonth(prevStartKey)})`;
      title = "Relatório Diário de Vendas";
      periodSubtitle = formatDateBR(state.reportDate);

      // Gráfico: últimos 7 dias encerrando na data escolhida
      for (let i = -6; i <= 0; i++) {
        const k = addDays(state.reportDate, i);
        const st = computeRangeStats(k, k, menuCostMap);
        series.push({
          key: k,
          label: formatShortDayMonth(k),
          subLabel: parseLocalDate(k).toLocaleDateString("pt-BR", { weekday: "short" }).replace(".", ""),
          revenue: st.revenue,
          expenses: st.expensesTotal,
          ordersCount: st.validOrders.length,
          highlight: k === state.reportDate
        });
      }
      historyTableTitle = "Comparativo dos Últimos 7 Dias";
      historyRows = [...series].reverse().map((s) => ({
        label: `${formatDateBR(s.key)} (${s.subLabel})`,
        ordersCount: s.ordersCount,
        ticketAvg: s.ordersCount ? s.revenue / s.ordersCount : 0,
        revenue: s.revenue,
        expenses: s.expenses,
        net: s.revenue - s.expenses,
        highlight: s.highlight
      }));
    } else if (state.reportMode === "semanal") {
      const wb = getWeekBounds(state.reportWeekDate);
      const prevWb = getWeekBounds(addDays(wb.startKey, -7));
      startKey = wb.startKey;
      endKey = wb.endKey;
      prevStartKey = prevWb.startKey;
      prevEndKey = prevWb.endKey;
      prevLabel = `semana anterior (${prevWb.label})`;
      title = "Relatório Semanal de Vendas";
      periodSubtitle = wb.fullLabel;

      series = wb.days.map((d) => {
        const st = computeRangeStats(d.key, d.key, menuCostMap);
        return {
          key: d.key,
          label: d.shortLabel,
          subLabel: d.dateLabel,
          revenue: st.revenue,
          expenses: st.expensesTotal,
          ordersCount: st.validOrders.length,
          highlight: d.key === todayLocalKey()
        };
      });

      historyTableTitle = "Evolução das Últimas 6 Semanas";
      for (let w = 0; w < 6; w++) {
        const ref = addDays(wb.startKey, -7 * w);
        const curWb = getWeekBounds(ref);
        const st = computeRangeStats(curWb.startKey, curWb.endKey, menuCostMap);
        historyRows.push({
          label: w === 0 ? `Semana Selecionada (${curWb.label})` : `Semana ${curWb.label}`,
          ordersCount: st.validOrders.length,
          ticketAvg: st.ticketAvg,
          revenue: st.revenue,
          expenses: st.expensesTotal,
          net: st.netCash,
          highlight: w === 0
        });
      }
    } else {
      const mb = getMonthBounds(state.reportMonth);
      const prevYm = shiftMonth(state.reportMonth, -1);
      const prevMb = getMonthBounds(prevYm);
      startKey = mb.startKey;
      endKey = mb.endKey;
      prevStartKey = prevMb.startKey;
      prevEndKey = prevMb.endKey;
      prevLabel = formatMonthShortBR(prevYm);
      title = "Relatório Mensal de Vendas";
      periodSubtitle = mb.label;

      series = mb.weeks.map((w) => {
        const st = computeRangeStats(w.startKey, w.endKey, menuCostMap);
        return {
          key: w.startKey,
          label: w.label,
          subLabel: w.rangeLabel,
          revenue: st.revenue,
          expenses: st.expensesTotal,
          ordersCount: st.validOrders.length,
          highlight: false
        };
      });

      historyTableTitle = "Comparativo dos Últimos 6 Meses";
      for (let m = 0; m < 6; m++) {
        const ym = shiftMonth(state.reportMonth, -m);
        const curMb = getMonthBounds(ym);
        const st = computeRangeStats(curMb.startKey, curMb.endKey, menuCostMap);
        historyRows.push({
          label: curMb.label,
          ordersCount: st.validOrders.length,
          ticketAvg: st.ticketAvg,
          revenue: st.revenue,
          expenses: st.expensesTotal,
          net: st.netCash,
          highlight: m === 0
        });
      }
    }

    const current = computeRangeStats(startKey, endKey, menuCostMap);
    const previous = computeRangeStats(prevStartKey, prevEndKey, menuCostMap);
    let revDeltaPct = null;
    if (previous.revenue > 0) {
      revDeltaPct = ((current.revenue - previous.revenue) / previous.revenue) * 100;
    }

    return {
      mode: state.reportMode,
      title,
      periodSubtitle,
      prevLabel,
      current,
      previous,
      revDeltaPct,
      series,
      historyTableTitle,
      historyRows
    };
  }

  function exportReportCsv() {
    const model = buildCurrentReportModel();
    const cur = model.current;
    const header = ["Secao", "Descricao", "Quantidade / Pedidos", "Faturamento (R$)", "Despesas / CMV (R$)", "Resultado (R$)"];
    const rows = [
      ["RESUMO", `${model.title} - ${model.periodSubtitle}`, cur.validOrders.length, cur.revenue.toFixed(2).replace(".", ","), cur.expensesTotal.toFixed(2).replace(".", ","), cur.netCash.toFixed(2).replace(".", ",")],
      ["RESUMO", "Ticket Medio & Lucro Bruto Est. (CMV)", cur.totalUnits, cur.ticketAvg.toFixed(2).replace(".", ","), cur.estimatedCmv.toFixed(2).replace(".", ","), cur.grossProfitEst.toFixed(2).replace(".", ",")],
      ...model.historyRows.map((h) => [
        "EVOLUCAO",
        h.label,
        h.ordersCount,
        h.revenue.toFixed(2).replace(".", ","),
        h.expenses.toFixed(2).replace(".", ","),
        h.net.toFixed(2).replace(".", ",")
      ]),
      ...cur.products.map((p) => [
        "PRODUTO",
        p.name,
        p.qty,
        p.revenue.toFixed(2).replace(".", ","),
        p.cmv.toFixed(2).replace(".", ","),
        p.profit.toFixed(2).replace(".", ",")
      ]),
      ...cur.payments.map((p) => [
        "PAGAMENTO",
        p.label,
        p.count,
        p.total.toFixed(2).replace(".", ","),
        "0,00",
        p.total.toFixed(2).replace(".", ",")
      ]),
      ...cur.expenses.map((e) => [
        "DESPESA",
        `${formatDateBR(e.date)} - ${e.itemName}${e.supplier ? " (" + e.supplier + ")" : ""}`,
        `${e.qty} ${e.unit}`,
        "0,00",
        Number(e.totalCost || 0).toFixed(2).replace(".", ","),
        (-Number(e.totalCost || 0)).toFixed(2).replace(".", ",")
      ])
    ];
    downloadCsvFile(`relatorio-${model.mode}-brisa-do-sol-${cur.startKey}.csv`, header, rows);
    showToast("Relatório CSV exportado!");
  }

  function printSalesReport() {
    const model = buildCurrentReportModel();
    const cur = model.current;
    const win = window.open("", "_blank", "width=900,height=780");
    if (!win) {
      showToast("Libere pop-ups para imprimir ou salvar o relatório em PDF.");
      return;
    }

    win.document.write(`
      <!DOCTYPE html>
      <html lang="pt-BR">
      <head>
        <meta charset="UTF-8">
        <title>${S.escapeHtml(model.title)} — ${S.escapeHtml(model.periodSubtitle)}</title>
        <style>
          body { font-family: Arial, sans-serif; color: #1b1124; padding: 28px; max-width: 860px; margin: 0 auto; }
          h1 { margin: 0 0 4px; color: #683292; font-size: 24px; }
          h2 { margin: 24px 0 10px; color: #683292; font-size: 16px; border-bottom: 2px solid #f0e6f7; padding-bottom: 6px; }
          .sub { color: #6b5e75; font-size: 13px; margin-bottom: 18px; }
          .kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin-bottom: 18px; }
          .kpi { border: 1px solid #e5dcf0; border-radius: 10px; padding: 12px; background: #fbf9fd; }
          .kpi small { display: block; color: #6b5e75; font-size: 11px; margin-bottom: 4px; }
          .kpi strong { font-size: 18px; color: #1b1124; }
          table { width: 100%; border-collapse: collapse; font-size: 12.5px; margin-bottom: 12px; }
          th, td { border-bottom: 1px solid #ece6f2; padding: 8px 10px; text-align: left; }
          th { background: #f6effb; color: #683292; }
          .pos { color: #15803d; font-weight: 700; }
          .neg { color: #dc2626; font-weight: 700; }
          @media print { body { padding: 12px; } }
        </style>
      </head>
      <body>
        <h1>Brisa do Sol Açaí — ${S.escapeHtml(model.title)}</h1>
        <div class="sub">Período: <strong>${S.escapeHtml(model.periodSubtitle)}</strong> • Gerado em ${S.escapeHtml(S.formatDateTime(new Date().toISOString()))}</div>
        <div class="kpis">
          <div class="kpi"><small>Faturamento Bruto</small><strong>${S.money(cur.revenue)}</strong></div>
          <div class="kpi"><small>Despesas de Compra</small><strong>${S.money(cur.expensesTotal)}</strong></div>
          <div class="kpi"><small>Saldo Líquido (Caixa)</small><strong class="${cur.netCash >= 0 ? "pos" : "neg"}">${S.money(cur.netCash)}</strong></div>
          <div class="kpi"><small>Pedidos / Ticket Médio</small><strong>${cur.validOrders.length} (${S.money(cur.ticketAvg)})</strong></div>
        </div>
        <h2>${S.escapeHtml(model.historyTableTitle)}</h2>
        <table>
          <thead><tr><th>Período</th><th>Pedidos</th><th>Ticket Médio</th><th>Faturamento</th><th>Despesas</th><th>Resultado</th></tr></thead>
          <tbody>
            ${model.historyRows
              .map(
                (r) => `<tr><td>${S.escapeHtml(r.label)}</td><td>${r.ordersCount}</td><td>${S.money(r.ticketAvg)}</td><td>${S.money(r.revenue)}</td><td>${S.money(r.expenses)}</td><td class="${r.net >= 0 ? "pos" : "neg"}">${S.money(r.net)}</td></tr>`
              )
              .join("")}
          </tbody>
        </table>
        <h2>Produtos Vendidos no Período</h2>
        ${
          cur.products.length
            ? `<table><thead><tr><th>Produto</th><th>Unidades</th><th>Faturamento</th><th>CMV Est.</th><th>Lucro Est.</th></tr></thead><tbody>
                ${cur.products
                  .map(
                    (p) => `<tr><td>${S.escapeHtml(p.name)}</td><td>${p.qty}</td><td>${S.money(p.revenue)}</td><td>${S.money(p.cmv)}</td><td class="pos">${S.money(p.profit)}</td></tr>`
                  )
                  .join("")}
              </tbody></table>`
            : `<p style="font-size:13px;color:#6b5e75;">Nenhuma venda registrada neste período.</p>`
        }
        <h2>Despesas de Compras no Período</h2>
        ${
          cur.expenses.length
            ? `<table><thead><tr><th>Data</th><th>Produto / Insumo</th><th>Qtd</th><th>Fornecedor</th><th>Pagamento</th><th>Total</th></tr></thead><tbody>
                ${cur.expenses
                  .map(
                    (e) => `<tr><td>${S.escapeHtml(formatDateBR(e.date))}</td><td>${S.escapeHtml(e.itemName)}</td><td>${e.qty} ${S.escapeHtml(e.unit)}</td><td>${S.escapeHtml(e.supplier || "—")}</td><td>${S.escapeHtml(e.payment)}</td><td><strong>${S.money(e.totalCost)}</strong></td></tr>`
                  )
                  .join("")}
              </tbody></table>`
            : `<p style="font-size:13px;color:#6b5e75;">Nenhuma despesa lançada neste período.</p>`
        }
        <script>window.onload = function(){ window.print(); };<\/script>
      </body>
      </html>
    `);
    win.document.close();
  }

  function exportExpensesCsv(list) {
    if (!list.length) {
      showToast("Não há despesas no filtro atual para exportar.");
      return;
    }
    const catMap = {};
    FC.SUPPLY_CATEGORIES.forEach((c) => {
      catMap[c.id] = c.label;
    });
    const header = ["Data", "Categoria", "Produto/Insumo", "Quantidade", "Unidade", "Valor Unitario", "Total Pago", "Fornecedor", "Pagamento", "Observacao"];
    const rows = list.map((e) => [
      formatDateBR(e.date),
      catMap[e.category] || e.category,
      e.itemName,
      String(e.qty).replace(".", ","),
      e.unit,
      Number(e.unitPrice || 0).toFixed(2).replace(".", ","),
      Number(e.totalCost || 0).toFixed(2).replace(".", ","),
      e.supplier || "",
      e.payment || "Pix",
      e.notes || ""
    ]);
    downloadCsvFile(`despesas-insumos-brisa-do-sol-${todayLocalKey()}.csv`, header, rows);
    showToast("CSV de despesas exportado!");
  }

  // =========================================================================
  // Tela de Bloqueio (PIN)
  // =========================================================================
  let adminOtpPending = null;

  function renderPinGate(errorMessage) {
    if (alertsBtn) alertsBtn.classList.add("hidden");
    if (notificationBtn) notificationBtn.classList.add("hidden");
    refreshBtn.classList.add("hidden");
    pinBtn.classList.add("hidden");
    lockBtn.classList.add("hidden");
    clearInterval(pollTimer);
    closeUrgentOrderOverlay();
    ordersInitialized = false;
    knownOrderIds = new Set();
    if (A) {
      A.setWakeLock(false);
      A.setAppBadge(0);
    }

    const supabaseMode = S.getBackendMode() === "supabase";
    mainEl.innerHTML = `
      <section class="sub-banner">
        <div class="container">
          <h1>Painel do Lojista</h1>
          <nav class="breadcrumb-pill"><a href="index.html">App do Cliente</a><span class="sep">/</span><span>Área Administrativa</span></nav>
        </div>
      </section>
      <section class="section-tight section-white">
        <div class="container">
          <div class="auth-gate-card">
            <h2>Acesso Restrito</h2>
            <p>${supabaseMode ? "Informe o telefone autorizado da loja. Enviaremos um código SMS para validar sua identidade." : "Digite o PIN do lojista para gerenciar pedidos, consultar relatórios e controlar as despesas de insumos."}</p>
            ${errorMessage ? `<div class="form-error">${S.escapeHtml(errorMessage)}</div>` : ""}
            <form id="adminPinLoginForm" class="form-stack" style="text-align:left;">
              ${supabaseMode ? `
                <div class="field-group">
                  <label for="adminPhoneInput">Telefone do administrador *</label>
                  <input type="tel" id="adminPhoneInput" inputmode="tel" autocomplete="tel" placeholder="(84) 99999-9999" maxlength="19" aria-describedby="adminPhoneHelp" required>
                  <small id="adminPhoneHelp" style="color:var(--text-muted);display:block;margin-top:5px;">Aceita com ou sem +55, espaços, parênteses e hífen. Ex.: 84999999999.</small>
                </div>
                <div class="field-group hidden" id="adminOtpGroup">
                  <label for="adminOtpCode">Código recebido por SMS *</label>
                  <input type="text" id="adminOtpCode" inputmode="numeric" autocomplete="one-time-code" maxlength="8" placeholder="Digite o código">
                </div>
                <button type="submit" class="btn btn-purple btn-full" id="adminOtpSubmitBtn" style="margin-top:6px;">Enviar código SMS →</button>
              ` : `
                <div class="field-group">
                  <label for="adminPinInput">PIN de acesso *</label>
                  <input type="password" id="adminPinInput" placeholder="Digite o PIN" autofocus required>
                </div>
                <button type="submit" class="btn btn-purple btn-full" style="margin-top:6px;">Entrar no Painel →</button>
              `}
            </form>
            ${supabaseMode ? "" : `<p style="font-size:0.78rem;color:var(--text-muted);margin-top:16px;margin-bottom:0;">PIN inicial padrão: <strong>1234</strong> (você pode alterar após entrar).</p>`}
          </div>
        </div>
      </section>
    `;

    const adminPhoneInput = document.getElementById("adminPhoneInput");
    if (adminPhoneInput) {
      adminPhoneInput.addEventListener("input", () => {
        const rawDigits = String(adminPhoneInput.value || "").replace(/\D/g, "");
        const isTypingCountryCode = (rawDigits.startsWith("55") && rawDigits.length < 12) ||
          (rawDigits.startsWith("0055") && rawDigits.length < 14);
        const digits = S.normalizePhone(adminPhoneInput.value);
        if (!isTypingCountryCode) adminPhoneInput.value = digits.length >= 10 ? S.formatPhone(digits) : adminPhoneInput.value;
        if (adminOtpPending && adminOtpPending.phone !== digits) {
          adminOtpPending = null;
          document.getElementById("adminOtpGroup")?.classList.add("hidden");
          document.getElementById("adminOtpSubmitBtn").textContent = "Enviar código SMS →";
        }
      });
      adminPhoneInput.addEventListener("blur", () => {
        const digits = S.normalizePhone(adminPhoneInput.value);
        if (digits.length === 10 || digits.length === 11) adminPhoneInput.value = S.formatPhone(digits);
      });
    }

    document.getElementById("adminPinLoginForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      if (A) A.unlockAudio();
      try {
        if (S.getBackendMode() === "supabase") {
          const phone = S.normalizePhone(document.getElementById("adminPhoneInput").value);
          if (!adminOtpPending || adminOtpPending.phone !== phone) {
            await S.startPhoneOtp(phone);
            adminOtpPending = { phone };
            document.getElementById("adminOtpGroup").classList.remove("hidden");
            document.getElementById("adminOtpSubmitBtn").textContent = "Confirmar código e entrar";
            return;
          }
          await S.completeAdminPhoneOtp(phone, document.getElementById("adminOtpCode").value);
          adminOtpPending = null;
          await fetchAdminData("", false);
          return;
        }
        const val = document.getElementById("adminPinInput").value.trim();
        await fetchAdminData(val, false);
      } catch (err) {
        adminOtpPending = null;
        renderPinGate(err.message);
      }
    });
  }

  // =========================================================================
  // Dashboard Principal
  // =========================================================================
  function renderDashboard() {
    const todayKey = todayLocalKey();
    const curMonth = todayKey.slice(0, 7);
    const mb = getMonthBounds(curMonth);

    const nonCancelled = state.orders.filter((o) => o.status !== "cancelado");
    const todayOrders = nonCancelled.filter((o) => toLocalDateKey(o.createdAt) === todayKey);
    const todayRevenue = todayOrders.reduce((acc, o) => acc + Number(o.subtotal || 0), 0);

    const monthOrders = nonCancelled.filter((o) => {
      const k = toLocalDateKey(o.createdAt);
      return k >= mb.startKey && k <= mb.endKey;
    });
    const monthRevenue = monthOrders.reduce((acc, o) => acc + Number(o.subtotal || 0), 0);
    const monthExpenses = state.expenses
      .filter((e) => {
        const k = toLocalDateKey(e.date);
        return k >= mb.startKey && k <= mb.endKey;
      })
      .reduce((acc, e) => acc + Number(e.totalCost || 0), 0);
    const monthNet = monthRevenue - monthExpenses;

    const openOrders = state.orders.filter((o) => ["enviado", "preparando", "saiu"].includes(o.status));

    const statusCounts = {
      todos: state.orders.length,
      enviado: state.orders.filter((o) => o.status === "enviado").length,
      preparando: state.orders.filter((o) => o.status === "preparando").length,
      saiu: state.orders.filter((o) => o.status === "saiu").length,
      concluido: state.orders.filter((o) => o.status === "concluido").length,
      cancelado: state.orders.filter((o) => o.status === "cancelado").length
    };

    const filteredOrders = state.orders.filter((o) => {
      if (state.statusFilter !== "todos" && o.status !== state.statusFilter) return false;
      if (state.search) {
        const q = state.search.toLowerCase();
        const hay = `${o.id} ${o.customerName} ${o.phone} ${o.address} ${o.neighborhood} ${(o.items || []).map((i) => i.name).join(" ")}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const filteredCustomers = state.accounts.filter((c) => {
      if (!state.customerSearch) return true;
      const q = state.customerSearch.toLowerCase();
      return `${c.name} ${c.phone} ${c.address} ${c.neighborhood}`.toLowerCase().includes(q);
    });

    mainEl.innerHTML = `
      <div class="app-view">
        <section class="sub-banner" style="padding:32px 0 38px;">
          <div class="container">
            <h1>Painel do Lojista</h1>
            <nav class="breadcrumb-pill"><a href="index.html">App do Cliente</a><span class="sep">/</span><span>Pedidos, Relatórios &amp; Despesas</span></nav>
          </div>
        </section>

        <section class="section-tight section-white">
          <div class="container">
            <!-- 4 KPIs Executivos -->
            <div class="kpi-grid-4">
              <div class="kpi-tile">
                <span>Vendas Hoje</span>
                <strong>${S.money(todayRevenue)}</strong>
                <div class="kpi-sub">${todayOrders.length} pedido(s) válido(s) hoje</div>
              </div>
              <div class="kpi-tile">
                <span>Em Aberto / Preparo</span>
                <strong class="pink">${openOrders.length}</strong>
                <div class="kpi-sub">${statusCounts.enviado} novo(s) • ${statusCounts.preparando} em preparo</div>
              </div>
              <div class="kpi-tile">
                <span>Faturamento do Mês</span>
                <strong>${S.money(monthRevenue)}</strong>
                <div class="kpi-sub">${monthOrders.length} pedido(s) em ${S.escapeHtml(formatMonthShortBR(curMonth))}</div>
              </div>
              <div class="kpi-tile">
                <span>Despesas do Mês</span>
                <strong style="color:${monthExpenses > 0 ? "#d97706" : "var(--purple)"};">${S.money(monthExpenses)}</strong>
                <div class="kpi-sub">Saldo mês: <strong style="font-size:inherit;color:${monthNet >= 0 ? "var(--green)" : "var(--danger)"};">${S.money(monthNet)}</strong></div>
              </div>
            </div>

            <!-- Faixa Rápida de Ativação de Alertas Chamativos no Celular -->
            ${
              A && A.getPrefs().enabled && !alertBannerDismissed && (!A.isAudioUnlocked() || A.getNotificationPermission() === "default")
                ? `
              <div class="alert-activation-strip">
                <div class="alert-strip-left">
                  <span class="alert-strip-icon" aria-hidden="true">🔔</span>
                  <div>
                    <strong>Modo Plantão no Celular — Receba Alerta Chamativo a Cada Pedido!</strong>
                    <p>Toque em <strong>Ativar Agora</strong> para liberar campainha alta, vibração, tela piscante e notificações push (mesmo com tela bloqueada via ntfy).</p>
                  </div>
                </div>
                <div class="alert-strip-actions">
                  <button type="button" class="btn btn-pink btn-sm" id="quickActivateAlertsBtn">🔔 Ativar Agora</button>
                  <button type="button" class="btn btn-purple-outline btn-sm" id="quickTestAlertBtn">🚨 Testar</button>
                  <button type="button" class="btn btn-soft btn-sm" id="quickConfigAlertsBtn">⚙️ Push Tela Bloqueada</button>
                </div>
              </div>
            `
                : ""
            }

            <!-- Abas Principais -->
            <div class="admin-tabs-bar">
              <div class="filter-pills-row" style="margin-bottom:0;">
                <button type="button" class="filter-pill ${state.tab === "pedidos" ? "active" : ""}" data-atab="pedidos">📦 Pedidos (${state.orders.length})</button>
                <button type="button" class="filter-pill ${state.tab === "relatorios" ? "active" : ""}" data-atab="relatorios">📊 Relatórios de Vendas</button>
                <button type="button" class="filter-pill ${state.tab === "despesas" ? "active" : ""}" data-atab="despesas">💸 Despesas &amp; Insumos (${state.expenses.length})</button>
                <button type="button" class="filter-pill ${state.tab === "clientes" ? "active" : ""}" data-atab="clientes">👥 Clientes (${state.accounts.length})</button>
              </div>
              <div style="display:flex;flex-wrap:wrap;gap:10px;align-items:center;">
                ${
                  state.tab === "pedidos"
                    ? `
                  <label class="check-row" style="font-weight:600;">
                    <input type="checkbox" id="autoRefreshToggle" ${state.autoRefresh ? "checked" : ""}>
                    <span>Tempo real (2,5s)</span>
                  </label>
                  <button type="button" class="btn btn-soft btn-sm" id="exportCsvBtn">↓ Exportar Pedidos CSV</button>
                `
                    : ""
                }
              </div>
            </div>

            ${
              state.tab === "pedidos"
                ? renderOrdersTab(filteredOrders, statusCounts)
                : state.tab === "relatorios"
                ? renderReportsTab()
                : state.tab === "despesas"
                ? renderExpensesTab()
                : renderCustomersTab(filteredCustomers)
            }
          </div>
        </section>
      </div>
    `;

    bindDashboardEvents();
  }

  // =========================================================================
  // Aba 1: Pedidos
  // =========================================================================
  function renderOrdersTab(filteredOrders, counts) {
    return `
      <div class="shop-toolbar" style="margin-bottom:18px;">
        <div class="pill-search" style="width:340px;">
          <input type="search" id="adminOrderSearch" value="${S.escapeHtml(state.search)}" placeholder="Buscar por #BS-1001, cliente, telefone ou item...">
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>
        </div>
        <span style="font-size:0.86rem;color:var(--text-muted);">Exibindo <strong>${filteredOrders.length}</strong> de ${state.orders.length} pedidos</span>
      </div>

      <div class="filter-pills-row">
        <button type="button" class="filter-pill ${state.statusFilter === "todos" ? "active" : ""}" data-sf="todos">Todos (${counts.todos})</button>
        <button type="button" class="filter-pill ${state.statusFilter === "enviado" ? "active" : ""}" data-sf="enviado">Novos (${counts.enviado})</button>
        <button type="button" class="filter-pill ${state.statusFilter === "preparando" ? "active" : ""}" data-sf="preparando">Em Preparo (${counts.preparando})</button>
        <button type="button" class="filter-pill ${state.statusFilter === "saiu" ? "active" : ""}" data-sf="saiu">Pronto / Entrega (${counts.saiu})</button>
        <button type="button" class="filter-pill ${state.statusFilter === "concluido" ? "active" : ""}" data-sf="concluido">Concluídos (${counts.concluido})</button>
        <button type="button" class="filter-pill ${state.statusFilter === "cancelado" ? "active" : ""}" data-sf="cancelado">Cancelados (${counts.cancelado})</button>
      </div>

      ${
        filteredOrders.length === 0
          ? `
        <div class="empty-state-box">
          <h3>Nenhum pedido encontrado</h3>
          <p>${state.orders.length === 0 ? "Assim que um cliente finalizar um pedido no App, ele aparecerá aqui automaticamente." : "Tente limpar o filtro de status ou o termo de busca."}</p>
          ${state.orders.length > 0 ? `<button type="button" class="btn btn-pink btn-sm" id="clearAdminFiltersBtn">Mostrar todos os pedidos</button>` : `<a href="index.html" class="btn btn-purple btn-sm">Ir para o App do Cliente</a>`}
        </div>
      `
          : `
        <div class="orders-list">
          ${filteredOrders
            .map((order) => {
              const stMeta = STATUS_LIST.find((s) => s.id === order.status) || STATUS_LIST[0];
              return `
                <article class="admin-order-card st-${S.escapeHtml(order.status || "enviado")}">
                  <div class="order-card-top">
                    <div class="order-code-wrap">
                      <span class="order-code" style="font-size:1.18rem;">#${S.escapeHtml(order.id)}</span>
                      <span class="order-date">${S.escapeHtml(S.formatDateTime(order.createdAt))}</span>
                      <span class="meta-chip">${order.mode === "delivery" ? "🛵 Delivery" : "🛍️ Retirada"}</span>
                    </div>
                    <div style="display:flex;align-items:center;gap:12px;">
                      <span class="status-badge ${S.escapeHtml(order.status || "enviado")}">${S.escapeHtml(stMeta.label)}</span>
                      <strong class="order-total-tag">${S.money(order.subtotal)}</strong>
                    </div>
                  </div>

                  <div class="admin-customer-strip">
                    <div><span>Cliente: </span><strong>${S.escapeHtml(order.customerName)}</strong></div>
                    <div><span>Telefone: </span><a href="${buildWhatsAppBusinessUrl(order.phone, "")}" ${isAndroidDevice() ? "" : 'target="_blank" rel="noopener"'} style="color:var(--pink);font-weight:700;">${S.escapeHtml(S.formatPhone(order.phone))}</a></div>
                    <div><span>Pagamento: </span><strong>${S.escapeHtml(order.payment)}</strong>${order.changeFor ? ` (Troco p/ ${S.escapeHtml(order.changeFor)})` : ""}</div>
                    ${
                      order.mode === "delivery"
                        ? `<div style="flex-basis:100%;"><span>Endereço: </span><strong>${S.escapeHtml(order.address)}${order.neighborhood ? " — " + S.escapeHtml(order.neighborhood) : ""}${order.reference ? " (" + S.escapeHtml(order.reference) + ")" : ""}</strong></div>`
                        : ""
                    }
                  </div>

                  ${order.notes ? `<div class="admin-note-box"><strong>Observação do cliente:</strong> ${S.escapeHtml(order.notes)}</div>` : ""}

                  <div class="order-items-preview">
                    ${(order.items || [])
                      .map(
                        (item) => `
                      <div class="order-mini-row">
                        <div class="order-mini-left">
                          <div class="order-mini-thumb" style="background:${S.escapeHtml(item.tileBg || "#F7F2F7")}">
                            <img src="${S.escapeHtml(item.image || "assets/images/hero-acai.jpg")}" alt="${S.escapeHtml(item.name)}">
                          </div>
                          <div>
                            <strong>${item.qty}x ${S.escapeHtml(item.name)}</strong>
                            <small>${S.escapeHtml((item.details || []).join(" • "))}</small>
                          </div>
                        </div>
                        <strong>${S.money(item.unitPrice * item.qty)}</strong>
                      </div>
                    `
                      )
                      .join("")}
                  </div>

                  <div class="status-stepper" aria-label="Alterar status do pedido">
                    ${STATUS_LIST.map(
                      (st) => `
                      <button type="button" class="status-step-btn st-${st.id} ${order.status === st.id ? "active" : ""}" data-set-st="${st.id}" data-oid="${S.escapeHtml(order.id)}">
                        ${st.short}
                      </button>
                    `
                    ).join("")}
                  </div>

                  <div class="order-card-bottom">
                    <div class="order-actions-row">
                      <a href="${buildCustomerNotifyUrl(order)}" ${isAndroidDevice() ? "" : 'target="_blank" rel="noopener"'} class="btn btn-green btn-sm">📲 Avisar no WhatsApp Business</a>
                      <button type="button" class="btn btn-soft btn-sm" data-print-oid="${S.escapeHtml(order.id)}">🖨️ Imprimir Comanda</button>
                    </div>
                    <button type="button" class="btn btn-danger-soft btn-sm" data-del-oid="${S.escapeHtml(order.id)}">Excluir</button>
                  </div>
                </article>
              `;
            })
            .join("")}
        </div>
      `
      }
    `;
  }

  // =========================================================================
  // Aba 2: Relatórios de Vendas (Diário, Semanal e Mensal)
  // =========================================================================
  function renderReportsTab() {
    const model = buildCurrentReportModel();
    const cur = model.current;
    const todayKey = todayLocalKey();
    const maxSeriesVal = Math.max(
      1,
      ...model.series.map((s) => Math.max(Number(s.revenue || 0), Number(s.expenses || 0)))
    );

    const deltaHtml =
      model.revDeltaPct !== null
        ? `<span class="report-delta ${model.revDeltaPct >= 0 ? "pos" : "neg"}">${model.revDeltaPct >= 0 ? "▲" : "▼"} ${Math.abs(model.revDeltaPct).toFixed(1)}% vs ${S.escapeHtml(model.prevLabel)}</span>`
        : `<span class="kpi-sub">Sem vendas em ${S.escapeHtml(model.prevLabel)} para comparação</span>`;

    const grossMarginPct = cur.revenue > 0 ? (cur.grossProfitEst / cur.revenue) * 100 : 0;

    let pickerHtml = "";
    if (state.reportMode === "diario") {
      pickerHtml = `
        <div class="report-picker-group">
          <label for="reportDateInput">Data:</label>
          <input type="date" id="reportDateInput" value="${S.escapeHtml(state.reportDate)}">
          <button type="button" class="btn btn-soft btn-sm" data-rquick="hoje">Hoje</button>
          <button type="button" class="btn btn-soft btn-sm" data-rquick="ontem">Ontem</button>
        </div>
      `;
    } else if (state.reportMode === "semanal") {
      pickerHtml = `
        <div class="report-picker-group">
          <label for="reportWeekInput">Dia da semana:</label>
          <input type="date" id="reportWeekInput" value="${S.escapeHtml(state.reportWeekDate)}">
          <button type="button" class="btn btn-soft btn-sm" data-rquick="sem-atual">Esta Semana</button>
          <button type="button" class="btn btn-soft btn-sm" data-rquick="sem-passada">Semana Passada</button>
        </div>
      `;
    } else {
      pickerHtml = `
        <div class="report-picker-group">
          <label for="reportMonthInput">Mês:</label>
          <input type="month" id="reportMonthInput" value="${S.escapeHtml(state.reportMonth)}">
          <button type="button" class="btn btn-soft btn-sm" data-rquick="mes-atual">Este Mês</button>
          <button type="button" class="btn btn-soft btn-sm" data-rquick="mes-passado">Mês Passado</button>
        </div>
      `;
    }

    const totalPayVal = Math.max(1, cur.revenue);
    const totalModeCount = Math.max(1, cur.modeMap.delivery.count + cur.modeMap.retirada.count);

    return `
      <div class="report-controls-card">
        <div class="report-controls-top">
          <div class="report-period-pills" role="tablist" aria-label="Período do relatório">
            <button type="button" class="filter-pill ${state.reportMode === "diario" ? "active" : ""}" data-rmode="diario">📅 Diário</button>
            <button type="button" class="filter-pill ${state.reportMode === "semanal" ? "active" : ""}" data-rmode="semanal">📆 Semanal</button>
            <button type="button" class="filter-pill ${state.reportMode === "mensal" ? "active" : ""}" data-rmode="mensal">🗓️ Mensal</button>
          </div>
          <div style="display:flex;flex-wrap:wrap;gap:8px;">
            <button type="button" class="btn btn-soft btn-sm" id="exportReportCsvBtn">↓ Exportar CSV</button>
            <button type="button" class="btn btn-purple btn-sm" id="printReportBtn">🖨️ Imprimir / PDF</button>
          </div>
        </div>
        <div class="report-controls-bottom">
          <div>
            <h2 class="report-title-main">${S.escapeHtml(model.title)}</h2>
            <p class="report-subtitle-main">Período selecionado: <strong>${S.escapeHtml(model.periodSubtitle)}</strong></p>
          </div>
          ${pickerHtml}
        </div>
      </div>

      <!-- 4 KPIs do Período -->
      <div class="kpi-grid-4" style="margin-bottom:22px;">
        <div class="kpi-tile report-kpi">
          <span>Faturamento Bruto</span>
          <strong>${S.money(cur.revenue)}</strong>
          <div>${deltaHtml}</div>
        </div>
        <div class="kpi-tile report-kpi">
          <span>Despesas de Compras</span>
          <strong style="color:#d97706;">${S.money(cur.expensesTotal)}</strong>
          <div class="kpi-sub">${cur.expenses.length} lançamento(s) de compra no período</div>
        </div>
        <div class="kpi-tile report-kpi">
          <span>Saldo Líquido (Caixa)</span>
          <strong style="color:${cur.netCash >= 0 ? "var(--green)" : "var(--danger)"};">${S.money(cur.netCash)}</strong>
          <div class="kpi-sub">CMV est. vendas: ${S.money(cur.estimatedCmv)} (margem ${grossMarginPct.toFixed(0)}%)</div>
        </div>
        <div class="kpi-tile report-kpi">
          <span>Pedidos &amp; Ticket Médio</span>
          <strong class="pink">${cur.validOrders.length} ped.</strong>
          <div class="kpi-sub">Ticket médio: <strong>${S.money(cur.ticketAvg)}</strong> • ${cur.totalUnits} item(ns)${cur.cancelledOrders.length ? ` • ${cur.cancelledOrders.length} canc.` : ""}</div>
        </div>
      </div>

      <!-- Gráfico Comparativo de Barras (Vendas × Despesas) -->
      <div class="report-panel-card" style="margin-bottom:22px;">
        <div class="report-panel-head">
          <div>
            <h3>${state.reportMode === "diario" ? "Evolução dos Últimos 7 Dias" : state.reportMode === "semanal" ? "Vendas × Despesas por Dia da Semana" : "Vendas × Despesas por Semana do Mês"}</h3>
            <p>Compare rapidamente o faturamento diário/semanal com os gastos em compra de insumos.</p>
          </div>
          <div class="chart-legend">
            <span><i class="legend-dot rev"></i> Faturamento</span>
            <span><i class="legend-dot exp"></i> Despesas</span>
          </div>
        </div>
        <div class="bar-chart-grid cols-${model.series.length}">
          ${model.series
            .map((s) => {
              const revH = s.revenue > 0 ? Math.max(8, Math.round((s.revenue / maxSeriesVal) * 100)) : 2;
              const expH = s.expenses > 0 ? Math.max(8, Math.round((s.expenses / maxSeriesVal) * 100)) : 2;
              return `
                <div class="bar-col ${s.highlight ? "is-highlight" : ""}">
                  <div class="bar-values">
                    <span class="val-rev">${s.revenue > 0 ? S.money(s.revenue) : "—"}</span>
                    ${s.expenses > 0 ? `<span class="val-exp">-${S.money(s.expenses)}</span>` : ""}
                  </div>
                  <div class="bar-pair">
                    <div class="bar-fill rev ${s.revenue === 0 ? "zero" : ""}" style="height:${revH}%" title="Faturamento: ${S.money(s.revenue)} (${s.ordersCount} pedidos)"></div>
                    <div class="bar-fill exp ${s.expenses === 0 ? "zero" : ""}" style="height:${expH}%" title="Despesas: ${S.money(s.expenses)}"></div>
                  </div>
                  <div class="bar-label">
                    <strong>${S.escapeHtml(s.label)}</strong>
                    <small>${S.escapeHtml(s.subLabel)}</small>
                  </div>
                </div>
              `;
            })
            .join("")}
        </div>
      </div>

      <!-- Grid 2 colunas: Ranking de Produtos + Pagamento & Modalidade -->
      <div class="report-grid-2" style="margin-bottom:22px;">
        <div class="report-panel-card">
          <div class="report-panel-head">
            <div>
              <h3>Produtos Mais Vendidos</h3>
              <p>Faturamento, CMV estimado (ficha técnica) e lucro bruto por item.</p>
            </div>
          </div>
          ${
            cur.products.length === 0
              ? `<div class="report-empty-mini">Nenhuma venda registrada neste período.</div>`
              : `
            <div class="mini-table-wrap">
              <table class="mini-report-table">
                <thead>
                  <tr>
                    <th>Produto</th>
                    <th>Qtd.</th>
                    <th>Receita</th>
                    <th>Lucro Est.</th>
                  </tr>
                </thead>
                <tbody>
                  ${cur.products
                    .map((p) => {
                      const pct = cur.revenue > 0 ? Math.round((p.revenue / cur.revenue) * 100) : 0;
                      return `
                        <tr>
                          <td>
                            <strong>${S.escapeHtml(p.name)}</strong>
                            <div class="inline-progress"><span style="width:${pct}%"></span></div>
                          </td>
                          <td><strong>${p.qty}x</strong></td>
                          <td><strong>${S.money(p.revenue)}</strong><small style="display:block;color:var(--text-muted);">${pct}%</small></td>
                          <td><strong style="color:var(--green);">${S.money(p.profit)}</strong><small style="display:block;color:var(--text-muted);">CMV ${S.money(p.cmv)}</small></td>
                        </tr>
                      `;
                    })
                    .join("")}
                </tbody>
              </table>
            </div>
          `
          }
        </div>

        <div class="report-panel-card">
          <div class="report-panel-head">
            <div>
              <h3>Pagamentos, Modalidade ${state.reportMode === "diario" ? "& Turnos" : ""}</h3>
              <p>Distribuição financeira do período selecionado.</p>
            </div>
          </div>

          <div class="report-sub-block">
            <h4>Formas de Pagamento</h4>
            ${
              cur.payments.length === 0
                ? `<div class="report-empty-mini">Sem vendas neste período.</div>`
                : cur.payments
                    .map((p) => {
                      const pct = Math.round((p.total / totalPayVal) * 100);
                      return `
                        <div class="metric-bar-row">
                          <div class="metric-bar-meta">
                            <span><strong>${S.escapeHtml(p.label)}</strong> (${p.count} ped.)</span>
                            <strong>${S.money(p.total)} <small>(${pct}%)</small></strong>
                          </div>
                          <div class="metric-bar-track"><span style="width:${pct}%"></span></div>
                        </div>
                      `;
                    })
                    .join("")
            }
          </div>

          <div class="report-sub-block">
            <h4>Delivery × Retirada</h4>
            <div class="mode-split-grid">
              <div class="mode-split-box">
                <span>🛵 Delivery</span>
                <strong>${S.money(cur.modeMap.delivery.total)}</strong>
                <small>${cur.modeMap.delivery.count} ped. (${cur.validOrders.length ? Math.round((cur.modeMap.delivery.count / totalModeCount) * 100) : 0}%)</small>
              </div>
              <div class="mode-split-box">
                <span>🛍️ Retirada</span>
                <strong>${S.money(cur.modeMap.retirada.total)}</strong>
                <small>${cur.modeMap.retirada.count} ped. (${cur.validOrders.length ? Math.round((cur.modeMap.retirada.count / totalModeCount) * 100) : 0}%)</small>
              </div>
            </div>
          </div>

          ${
            state.reportMode === "diario"
              ? `
            <div class="report-sub-block" style="margin-bottom:0;">
              <h4>Vendas por Turno do Dia</h4>
              <div class="shift-grid">
                ${Object.values(cur.shiftMap)
                  .map(
                    (sh) => `
                  <div class="shift-pill">
                    <span>${S.escapeHtml(sh.label)}</span>
                    <strong>${sh.count} ped. • ${S.money(sh.total)}</strong>
                  </div>
                `
                  )
                  .join("")}
              </div>
            </div>
          `
              : ""
          }
        </div>
      </div>

      <!-- Tabela Histórica Comparativa -->
      <div class="report-panel-card" style="margin-bottom:22px;">
        <div class="report-panel-head">
          <div>
            <h3>${S.escapeHtml(model.historyTableTitle)}</h3>
            <p>Visão consolidada de faturamento, ticket médio, compras de insumos e resultado líquido.</p>
          </div>
          <button type="button" class="btn btn-soft btn-sm" id="jumpToExpensesBtn">+ Lançar Despesa de Compra</button>
        </div>
        <div class="customers-table-wrap" style="box-shadow:none;border-radius:16px;">
          <table class="customers-table" style="min-width:640px;">
            <thead>
              <tr>
                <th>Período</th>
                <th>Pedidos</th>
                <th>Ticket Médio</th>
                <th>Faturamento</th>
                <th>Despesas (Compras)</th>
                <th>Resultado Líquido</th>
              </tr>
            </thead>
            <tbody>
              ${model.historyRows
                .map(
                  (r) => `
                <tr class="${r.highlight ? "row-highlight" : ""}">
                  <td><strong>${S.escapeHtml(r.label)}</strong></td>
                  <td>${r.ordersCount}</td>
                  <td>${S.money(r.ticketAvg)}</td>
                  <td><strong style="color:var(--purple);">${S.money(r.revenue)}</strong></td>
                  <td><strong style="color:#d97706;">${S.money(r.expenses)}</strong></td>
                  <td><strong style="color:${r.net >= 0 ? "var(--green)" : "var(--danger)"};">${S.money(r.net)}</strong></td>
                </tr>
              `
                )
                .join("")}
            </tbody>
          </table>
        </div>
      </div>

      ${
        cur.expenses.length > 0
          ? `
        <div class="report-panel-card">
          <div class="report-panel-head">
            <div>
              <h3>Despesas Registradas neste Período (${cur.expenses.length})</h3>
              <p>Todas as compras de insumos contabilizadas no saldo líquido acima.</p>
            </div>
          </div>
          <div class="customers-table-wrap" style="box-shadow:none;border-radius:16px;">
            <table class="customers-table" style="min-width:600px;">
              <thead>
                <tr><th>Data</th><th>Produto / Insumo</th><th>Quantidade</th><th>Fornecedor</th><th>Total</th></tr>
              </thead>
              <tbody>
                ${cur.expenses
                  .map(
                    (e) => `
                  <tr>
                    <td>${S.escapeHtml(formatDateBR(e.date))}</td>
                    <td><strong>${S.escapeHtml(e.itemName)}</strong></td>
                    <td>${e.qty} ${S.escapeHtml(e.unit)}</td>
                    <td>${S.escapeHtml(e.supplier || "—")}</td>
                    <td><strong style="color:#d97706;">${S.money(e.totalCost)}</strong></td>
                  </tr>
                `
                  )
                  .join("")}
              </tbody>
            </table>
          </div>
        </div>
      `
          : ""
      }
    `;
  }

  // =========================================================================
  // Aba 3: Despesas de Compra de Todos os Insumos & Fichas Técnicas
  // =========================================================================
  function getFilteredExpenses() {
    const todayKey = todayLocalKey();
    const wb = getWeekBounds(todayKey);
    const mb = getMonthBounds(todayKey.slice(0, 7));

    return state.expenses.filter((e) => {
      const k = toLocalDateKey(e.date);
      if (state.expensePeriodFilter === "dia" && k !== todayKey) return false;
      if (state.expensePeriodFilter === "semana" && (k < wb.startKey || k > wb.endKey)) return false;
      if (state.expensePeriodFilter === "mes" && (k < mb.startKey || k > mb.endKey)) return false;
      if (state.expenseCategoryFilter !== "todas" && e.category !== state.expenseCategoryFilter) return false;
      if (state.expenseSearch) {
        const q = state.expenseSearch.toLowerCase();
        const hay = `${e.itemName} ${e.supplier} ${e.notes} ${e.payment}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  function renderExpensesTab() {
    const resolvedSupplies = FC.getResolvedSupplies(state.supplyCosts);
    const menuCosts = FC.computeMenuCosts(state.supplyCosts);
    const avgMargin =
      menuCosts.length > 0 ? menuCosts.reduce((acc, m) => acc + m.marginPct, 0) / menuCosts.length : 0;

    const filteredExpenses = getFilteredExpenses();
    const filteredTotal = filteredExpenses.reduce((acc, e) => acc + Number(e.totalCost || 0), 0);
    const allExpensesTotal = state.expenses.reduce((acc, e) => acc + Number(e.totalCost || 0), 0);

    const showCloudBanner = S.getBackendMode() === "supabase" && !isCloudFinanceEnabled();

    return `
      ${
        showCloudBanner
          ? `
        <div class="cloud-finance-banner">
          <div>
            <strong>💾 Despesas salvas automaticamente ${state.financeSource === "local-server" ? "no servidor local (db.json)" : "neste dispositivo"}</strong>
            <p>Para sincronizar também as despesas de compra na nuvem Supabase entre celular e computador, rode o arquivo <code>supabase/finance_upgrade.sql</code> no SQL Editor do Supabase e clique ao lado.</p>
          </div>
          <button type="button" class="btn btn-purple btn-sm" id="activateCloudFinanceBtn">☁️ Sincronizar na Nuvem</button>
        </div>
      `
          : ""
      }

      <!-- 4 KPIs de Despesas & Custos -->
      <div class="kpi-grid-4" style="margin-bottom:20px;">
        <div class="kpi-tile">
          <span>Despesas (Filtro Atual)</span>
          <strong style="color:#d97706;">${S.money(filteredTotal)}</strong>
          <div class="kpi-sub">${filteredExpenses.length} compra(s) no período filtrado</div>
        </div>
        <div class="kpi-tile">
          <span>Total Acumulado de Compras</span>
          <strong>${S.money(allExpensesTotal)}</strong>
          <div class="kpi-sub">${state.expenses.length} lançamento(s) registrado(s)</div>
        </div>
        <div class="kpi-tile">
          <span>Insumos do Cardápio</span>
          <strong class="pink">${resolvedSupplies.length} itens</strong>
          <div class="kpi-sub">100% dos cremes, acomp., recheios e embalagens</div>
        </div>
        <div class="kpi-tile">
          <span>Margem Bruta Média</span>
          <strong style="color:var(--green);">${avgMargin.toFixed(1)}%</strong>
          <div class="kpi-sub">Calculada nos ${menuCosts.length} itens do cardápio</div>
        </div>
      </div>

      <!-- Sub-abas de Despesas & Custos -->
      <div class="filter-pills-row" style="margin-bottom:20px;">
        <button type="button" class="filter-pill ${state.expenseSubTab === "lancamentos" ? "active" : ""}" data-esub="lancamentos">🧾 Lançar &amp; Histórico de Compras (${state.expenses.length})</button>
        <button type="button" class="filter-pill ${state.expenseSubTab === "insumos" ? "active" : ""}" data-esub="insumos">📦 Todos os ${resolvedSupplies.length} Produtos / Insumos</button>
        <button type="button" class="filter-pill ${state.expenseSubTab === "fichas" ? "active" : ""}" data-esub="fichas">🥣 Custo &amp; Lucro do Cardápio (${menuCosts.length} itens)</button>
      </div>

      ${
        state.expenseSubTab === "lancamentos"
          ? renderExpenseEntriesSubTab(resolvedSupplies, filteredExpenses, filteredTotal)
          : state.expenseSubTab === "insumos"
          ? renderAllSuppliesSubTab(resolvedSupplies)
          : renderMenuRecipesSubTab(menuCosts)
      }
    `;
  }

  function renderExpenseEntriesSubTab(resolvedSupplies, filteredExpenses, filteredTotal) {
    const editing = state.editingExpenseId
      ? state.expenses.find((e) => e.id === state.editingExpenseId) || null
      : null;

    const prefillSupply =
      !editing && state.prefillSupplyId
        ? resolvedSupplies.find((s) => s.id === state.prefillSupplyId) || null
        : null;

    const selSupplyId = editing ? editing.supplyId || "__custom__" : prefillSupply ? prefillSupply.id : "";
    const initCat = editing ? editing.category : prefillSupply ? prefillSupply.category : "cremes";
    const initName = editing ? editing.itemName : prefillSupply ? prefillSupply.name : "";
    const initDate = editing ? toLocalDateKey(editing.date) : todayLocalKey();
    const initQty = editing ? editing.qty : 1;
    const initUnit = editing ? editing.unit : prefillSupply ? prefillSupply.packLabel : "un";
    const initUnitPrice = editing ? editing.unitPrice : prefillSupply ? prefillSupply.price : "";
    const initTotal = editing ? editing.totalCost : prefillSupply ? prefillSupply.price : "";
    const initSupplier = editing ? editing.supplier : "";
    const initPay = editing ? editing.payment : "Pix";
    const initNotes = editing ? editing.notes : "";

    const catMap = {};
    FC.SUPPLY_CATEGORIES.forEach((c) => {
      catMap[c.id] = c;
    });

    // Agrupar gasto filtrado por categoria
    const spentByCat = {};
    filteredExpenses.forEach((e) => {
      const cid = e.category || "operacional";
      spentByCat[cid] = (spentByCat[cid] || 0) + Number(e.totalCost || 0);
    });
    const catEntries = Object.entries(spentByCat)
      .map(([cid, total]) => ({ cat: catMap[cid] || { id: cid, label: cid, icon: "📦", color: "#683292" }, total }))
      .sort((a, b) => b.total - a.total);

    return `
      <!-- Formulário de Lançamento de Despesa -->
      <div class="expense-form-card" id="expenseFormCard">
        <div class="report-panel-head" style="margin-bottom:16px;">
          <div>
            <h3>${editing ? "✏️ Editar Despesa de Compra" : "➕ Registrar Despesa de Compra de Insumo"}</h3>
            <p>Escolha qualquer um dos ${resolvedSupplies.length} produtos usados no cardápio (ou cadastre uma despesa operacional livre).</p>
          </div>
          ${editing ? `<button type="button" class="btn btn-soft btn-sm" id="cancelEditExpenseBtn">Cancelar edição</button>` : ""}
        </div>

        <form id="expenseEntryForm" class="expense-form-grid">
          <div class="field-group span-2">
            <label for="expSupplySelect">Produto / Insumo do Cardápio *</label>
            <select id="expSupplySelect">
              <option value="">— Selecione um dos ${resolvedSupplies.length} insumos usados no cardápio —</option>
              ${FC.SUPPLY_CATEGORIES.filter((c) => c.id !== "operacional")
                .map(
                  (cat) => `
                <optgroup label="${S.escapeHtml(cat.icon + " " + cat.label)}">
                  ${resolvedSupplies
                    .filter((s) => s.category === cat.id)
                    .map(
                      (s) => `
                    <option value="${S.escapeHtml(s.id)}" ${selSupplyId === s.id ? "selected" : ""}>
                      ${S.escapeHtml(s.name)} — ${S.escapeHtml(s.packLabel)} (ref. ${S.money(s.price)})
                    </option>
                  `
                    )
                    .join("")}
                </optgroup>
              `
                )
                .join("")}
              <optgroup label="⚡ Despesa Avulsa / Operacional">
                <option value="__custom__" ${selSupplyId === "__custom__" ? "selected" : ""}>✏️ Outro produto / gasto operacional (digitar nome)</option>
              </optgroup>
            </select>
          </div>

          <div class="field-group">
            <label for="expDateInput">Data da Compra *</label>
            <input type="date" id="expDateInput" value="${S.escapeHtml(initDate)}" required>
          </div>

          <div class="field-group">
            <label for="expCategorySelect">Categoria *</label>
            <select id="expCategorySelect">
              ${FC.SUPPLY_CATEGORIES.map(
                (c) => `<option value="${S.escapeHtml(c.id)}" ${initCat === c.id ? "selected" : ""}>${S.escapeHtml(c.icon + " " + c.label)}</option>`
              ).join("")}
            </select>
          </div>

          <div class="field-group span-2">
            <label for="expItemNameInput">Descrição / Nome do Produto *</label>
            <input type="text" id="expItemNameInput" value="${S.escapeHtml(initName)}" placeholder="Ex: Açaí (Creme Base) ou Pote Isopor 300 ml" required>
          </div>

          <div class="field-group">
            <label for="expQtyInput">Quantidade *</label>
            <input type="number" id="expQtyInput" step="0.01" min="0.01" value="${S.escapeHtml(String(initQty))}" required>
          </div>

          <div class="field-group">
            <label for="expUnitInput">Embalagem / Unid.</label>
            <input type="text" id="expUnitInput" value="${S.escapeHtml(initUnit)}" placeholder="Ex: Caixa 5L, kg, fardo">
          </div>

          <div class="field-group">
            <label for="expUnitPriceInput">Valor Unitário (R$)</label>
            <input type="number" id="expUnitPriceInput" step="0.01" min="0" value="${initUnitPrice !== "" ? Number(initUnitPrice).toFixed(2) : ""}" placeholder="0,00">
          </div>

          <div class="field-group">
            <label for="expTotalInput">Valor Total Pago (R$) *</label>
            <input type="number" id="expTotalInput" step="0.01" min="0.01" value="${initTotal !== "" ? Number(initTotal).toFixed(2) : ""}" placeholder="0,00" required>
          </div>

          <div class="field-group">
            <label for="expSupplierInput">Fornecedor / Atacado</label>
            <input type="text" id="expSupplierInput" value="${S.escapeHtml(initSupplier)}" placeholder="Ex: Atacadão, Distribuidora...">
          </div>

          <div class="field-group">
            <label for="expPaymentSelect">Forma de Pagamento</label>
            <select id="expPaymentSelect">
              ${EXPENSE_PAYMENTS.map((p) => `<option value="${S.escapeHtml(p)}" ${initPay === p ? "selected" : ""}>${S.escapeHtml(p)}</option>`).join("")}
            </select>
          </div>

          <div class="field-group span-2">
            <label for="expNotesInput">Observações (opcional)</label>
            <input type="text" id="expNotesInput" value="${S.escapeHtml(initNotes)}" placeholder="Ex: Nota fiscal, marca comprada, promoção...">
          </div>

          <div class="expense-form-footer span-full">
            <label class="check-row" style="font-weight:600;">
              <input type="checkbox" id="expSyncCatalogCheck" checked>
              <span>Atualizar preço de referência na Ficha Técnica com este valor unitário</span>
            </label>
            <button type="submit" class="btn btn-pink">${editing ? "💾 Salvar Alteração" : "✓ Registrar Despesa"}</button>
          </div>
        </form>
      </div>

      <!-- Gastos por Categoria (quando há despesas filtradas) -->
      ${
        catEntries.length > 0
          ? `
        <div class="report-panel-card" style="margin-bottom:20px;">
          <div class="report-panel-head" style="margin-bottom:14px;">
            <div>
              <h3>Gastos por Categoria de Insumo</h3>
              <p>Total de ${S.money(filteredTotal)} distribuído entre as categorias do filtro atual.</p>
            </div>
          </div>
          <div class="cat-spend-grid">
            ${catEntries
              .map(({ cat, total }) => {
                const pct = filteredTotal > 0 ? Math.round((total / filteredTotal) * 100) : 0;
                return `
                  <div class="metric-bar-row">
                    <div class="metric-bar-meta">
                      <span>${S.escapeHtml(cat.icon)} <strong>${S.escapeHtml(cat.label)}</strong></span>
                      <strong>${S.money(total)} <small>(${pct}%)</small></strong>
                    </div>
                    <div class="metric-bar-track"><span style="width:${pct}%;background:${S.escapeHtml(cat.color)};"></span></div>
                  </div>
                `;
              })
              .join("")}
          </div>
        </div>
      `
          : ""
      }

      <!-- Filtros do Histórico de Compras -->
      <div class="shop-toolbar" style="margin-bottom:14px;">
        <div class="filter-pills-row" style="margin-bottom:0;">
          <button type="button" class="filter-pill ${state.expensePeriodFilter === "dia" ? "active" : ""}" data-eperiod="dia">Hoje</button>
          <button type="button" class="filter-pill ${state.expensePeriodFilter === "semana" ? "active" : ""}" data-eperiod="semana">Esta Semana</button>
          <button type="button" class="filter-pill ${state.expensePeriodFilter === "mes" ? "active" : ""}" data-eperiod="mes">Este Mês</button>
          <button type="button" class="filter-pill ${state.expensePeriodFilter === "tudo" ? "active" : ""}" data-eperiod="tudo">Tudo</button>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:10px;align-items:center;">
          <select id="expCatFilterSelect" class="admin-compact-select">
            <option value="todas">Todas as categorias</option>
            ${FC.SUPPLY_CATEGORIES.map(
              (c) => `<option value="${S.escapeHtml(c.id)}" ${state.expenseCategoryFilter === c.id ? "selected" : ""}>${S.escapeHtml(c.icon + " " + c.label)}</option>`
            ).join("")}
          </select>
          <div class="pill-search" style="width:240px;">
            <input type="search" id="expSearchInput" value="${S.escapeHtml(state.expenseSearch)}" placeholder="Buscar insumo ou fornecedor...">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>
          </div>
          <button type="button" class="btn btn-soft btn-sm" id="exportExpensesCsvBtn">↓ CSV Despesas</button>
        </div>
      </div>

      ${
        filteredExpenses.length === 0
          ? `
        <div class="empty-state-box">
          <h3>Nenhuma despesa registrada neste filtro</h3>
          <p>Use o formulário acima ou vá na aba <strong>"Todos os ${resolvedSupplies.length} Produtos / Insumos"</strong> para clicar em <strong>+ Comprar</strong> em qualquer ingrediente ou embalagem do cardápio.</p>
          <button type="button" class="btn btn-purple btn-sm" data-esub="insumos">Ver Lista Completa dos ${resolvedSupplies.length} Insumos →</button>
        </div>
      `
          : `
        <div class="customers-table-wrap">
          <table class="customers-table" style="min-width:780px;">
            <thead>
              <tr>
                <th>Data</th>
                <th>Produto / Insumo</th>
                <th>Categoria</th>
                <th>Qtd.</th>
                <th>Fornecedor &amp; Pag.</th>
                <th>Total Pago</th>
                <th>Ações</th>
              </tr>
            </thead>
            <tbody>
              ${filteredExpenses
                .map((e) => {
                  const cat = catMap[e.category] || { icon: "📦", label: e.category };
                  return `
                    <tr>
                      <td><strong>${S.escapeHtml(formatDateBR(e.date))}</strong></td>
                      <td>
                        <strong style="display:block;">${S.escapeHtml(e.itemName)}</strong>
                        ${e.notes ? `<small style="color:var(--text-muted);">${S.escapeHtml(e.notes)}</small>` : ""}
                      </td>
                      <td><span class="meta-chip">${S.escapeHtml(cat.icon + " " + cat.label)}</span></td>
                      <td>${e.qty} ${S.escapeHtml(e.unit)}<small style="display:block;color:var(--text-muted);">${S.money(e.unitPrice)} / un</small></td>
                      <td>
                        <span>${S.escapeHtml(e.supplier || "Não informado")}</span>
                        <small style="display:block;color:var(--text-muted);">${S.escapeHtml(e.payment || "Pix")}</small>
                      </td>
                      <td><strong style="color:#d97706;font-size:1rem;">${S.money(e.totalCost)}</strong></td>
                      <td>
                        <div style="display:flex;gap:6px;">
                          <button type="button" class="btn btn-soft btn-sm" data-edit-exp="${S.escapeHtml(e.id)}">Editar</button>
                          <button type="button" class="btn btn-danger-soft btn-sm" data-del-exp="${S.escapeHtml(e.id)}">Excluir</button>
                        </div>
                      </td>
                    </tr>
                  `;
                })
                .join("")}
            </tbody>
          </table>
        </div>
      `
      }
    `;
  }

  function renderAllSuppliesSubTab(resolvedSupplies) {
    // Soma total já comprado por supplyId
    const boughtBySupply = {};
    state.expenses.forEach((e) => {
      if (e.supplyId) {
        boughtBySupply[e.supplyId] = (boughtBySupply[e.supplyId] || 0) + Number(e.totalCost || 0);
      }
    });

    const catCounts = {};
    resolvedSupplies.forEach((s) => {
      catCounts[s.category] = (catCounts[s.category] || 0) + 1;
    });

    const filtered = resolvedSupplies.filter((s) => {
      if (state.supplyCatFilter !== "todas" && s.category !== state.supplyCatFilter) return false;
      if (state.supplySearch) {
        const q = state.supplySearch.toLowerCase();
        if (!`${s.name} ${s.usedIn} ${s.packLabel}`.toLowerCase().includes(q)) return false;
      }
      return true;
    });

    const catMap = {};
    FC.SUPPLY_CATEGORIES.forEach((c) => {
      catMap[c.id] = c;
    });

    return `
      <div class="report-panel-card" style="margin-bottom:18px;">
        <div class="report-panel-head" style="margin-bottom:12px;">
          <div>
            <h3>Catálogo Completo de Insumos Usados no Cardápio (${resolvedSupplies.length} Produtos)</h3>
            <p>Ajuste o <strong>Preço de Compra</strong> e o <strong>Rendimento</strong> de qualquer insumo conforme sua nota fiscal — o custo por porção e a margem dos ${FC.MENU_RECIPES.length} itens do cardápio recalculam na hora!</p>
          </div>
          <button type="button" class="btn btn-soft btn-sm" id="resetSupplyCostsBtn">↺ Restaurar Referências</button>
        </div>

        <div class="shop-toolbar" style="margin-bottom:14px;">
          <div class="pill-search" style="width:320px;">
            <input type="search" id="supplySearchInput" value="${S.escapeHtml(state.supplySearch)}" placeholder="Buscar creme, acompanhamento, fruta, pote...">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>
          </div>
          <span style="font-size:0.86rem;color:var(--text-muted);">Exibindo <strong>${filtered.length}</strong> de ${resolvedSupplies.length} insumos</span>
        </div>

        <div class="filter-pills-row" style="margin-bottom:16px;">
          <button type="button" class="filter-pill ${state.supplyCatFilter === "todas" ? "active" : ""}" data-scat="todas">Todos (${resolvedSupplies.length})</button>
          ${FC.SUPPLY_CATEGORIES.filter((c) => c.id !== "operacional")
            .map(
              (c) => `
            <button type="button" class="filter-pill ${state.supplyCatFilter === c.id ? "active" : ""}" data-scat="${S.escapeHtml(c.id)}">
              ${S.escapeHtml(c.icon)} ${S.escapeHtml(c.label)} (${catCounts[c.id] || 0})
            </button>
          `
            )
            .join("")}
        </div>

        <div class="customers-table-wrap" style="box-shadow:none;border-radius:16px;">
          <table class="customers-table supply-table" style="min-width:860px;">
            <thead>
              <tr>
                <th>Insumo &amp; Onde é Usado no Cardápio</th>
                <th>Embalagem</th>
                <th>Preço Compra (R$)</th>
                <th>Rendimento (porções)</th>
                <th>Custo / Porção</th>
                <th>Já Comprado</th>
                <th>Ação</th>
              </tr>
            </thead>
            <tbody>
              ${filtered
                .map((s) => {
                  const cat = catMap[s.category] || { icon: "📦", label: s.category };
                  const totalBought = boughtBySupply[s.id] || 0;
                  return `
                    <tr>
                      <td>
                        <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                          <strong>${S.escapeHtml(s.name)}</strong>
                          ${s.isCustom ? `<span class="custom-cost-tag">Editado</span>` : ""}
                        </div>
                        <small style="display:block;color:var(--text-muted);margin-top:2px;">${S.escapeHtml(cat.icon + " " + cat.label)} • ${S.escapeHtml(s.usedIn)}</small>
                      </td>
                      <td>
                        <span style="font-weight:600;">${S.escapeHtml(s.packLabel)}</span>
                        <small style="display:block;color:var(--text-muted);">${S.escapeHtml(s.portionLabel)}</small>
                      </td>
                      <td>
                        <input type="number" step="0.01" min="0" class="inline-cost-input" data-cost-price="${S.escapeHtml(s.id)}" value="${Number(s.price).toFixed(2)}" aria-label="Preço de compra de ${S.escapeHtml(s.name)}">
                      </td>
                      <td>
                        <input type="number" step="1" min="1" class="inline-cost-input small" data-cost-yield="${S.escapeHtml(s.id)}" value="${Math.round(s.yieldQty)}" aria-label="Rendimento de ${S.escapeHtml(s.name)}">
                      </td>
                      <td><strong style="color:var(--purple);">${S.money(s.unitCost)}</strong></td>
                      <td><strong style="color:${totalBought > 0 ? "#d97706" : "var(--text-muted)"};">${totalBought > 0 ? S.money(totalBought) : "R$ 0,00"}</strong></td>
                      <td>
                        <button type="button" class="btn btn-pink btn-sm" data-quick-buy="${S.escapeHtml(s.id)}">+ Comprar</button>
                      </td>
                    </tr>
                  `;
                })
                .join("")}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  function renderMenuRecipesSubTab(menuCosts) {
    return `
      <div class="report-panel-card">
        <div class="report-panel-head" style="margin-bottom:14px;">
          <div>
            <h3>Custo Estimado &amp; Margem de Lucro — Todos os ${menuCosts.length} Itens do Cardápio</h3>
            <p>Cálculo automático baseado nos custos de compra dos ${FC.DEFAULT_SUPPLIES.length} insumos (embalagem + cremes + acompanhamentos + recheios + frutas + caldas + kit descartáveis).</p>
          </div>
          <button type="button" class="btn btn-soft btn-sm" data-esub="insumos">✏️ Ajustar Preços dos Insumos</button>
        </div>

        <div class="customers-table-wrap" style="box-shadow:none;border-radius:16px;">
          <table class="customers-table" style="min-width:780px;">
            <thead>
              <tr>
                <th>Item do Cardápio</th>
                <th>Insumos Utilizados na Composição</th>
                <th>Preço Venda</th>
                <th>Custo Insumos (CMV)</th>
                <th>Lucro Bruto</th>
                <th>Margem</th>
              </tr>
            </thead>
            <tbody>
              ${menuCosts
                .map((m) => {
                  const badgeClass = m.marginPct >= 40 ? "margin-good" : m.marginPct >= 25 ? "margin-mid" : "margin-low";
                  return `
                    <tr>
                      <td>
                        <strong style="display:block;">${S.escapeHtml(m.name)}</strong>
                        <small style="color:var(--text-muted);">${S.escapeHtml(m.categoryLabel)}</small>
                      </td>
                      <td style="font-size:0.84rem;color:var(--text-body);max-width:340px;">${S.escapeHtml(m.compositionText)}</td>
                      <td><strong>${S.money(m.salePrice)}</strong></td>
                      <td><strong style="color:#d97706;">${S.money(m.cmv)}</strong></td>
                      <td><strong style="color:var(--green);">${S.money(m.profit)}</strong></td>
                      <td><span class="margin-pill ${badgeClass}">${m.marginPct.toFixed(1)}%</span></td>
                    </tr>
                  `;
                })
                .join("")}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  // =========================================================================
  // Aba 4: Clientes Cadastrados
  // =========================================================================
  function renderCustomersTab(customers) {
    return `
      <div class="shop-toolbar" style="margin-bottom:18px;">
        <div class="pill-search" style="width:340px;">
          <input type="search" id="adminCustSearch" value="${S.escapeHtml(state.customerSearch)}" placeholder="Buscar cliente por nome, telefone ou bairro...">
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>
        </div>
        <span style="font-size:0.86rem;color:var(--text-muted);"><strong>${customers.length}</strong> cliente(s) cadastrado(s)</span>
      </div>

      ${
        customers.length === 0
          ? `
        <div class="empty-state-box">
          <h3>Nenhum cliente cadastrado</h3>
          <p>Quando os clientes cadastrarem nome e telefone no App ou finalizarem um pedido, aparecerão listados aqui.</p>
        </div>
      `
          : `
        <div class="customers-table-wrap">
          <table class="customers-table">
            <thead>
              <tr>
                <th>Cliente</th>
                <th>Telefone / WhatsApp</th>
                <th>Endereço Padrão</th>
                <th>Pedidos</th>
                <th>Total Gasto</th>
                <th>Ação</th>
              </tr>
            </thead>
            <tbody>
              ${customers
                .map((c) => {
                  const cOrders = state.orders.filter((o) => o.phone === c.phone && o.status !== "cancelado");
                  const cTotal = cOrders.reduce((acc, o) => acc + Number(o.subtotal || 0), 0);
                  const addr = [c.address, c.neighborhood].filter(Boolean).join(" — ") || "Não informado";
                  return `
                    <tr>
                      <td>
                        <div style="display:flex;align-items:center;gap:10px;">
                          <span class="avatar-dot">${S.escapeHtml(S.getInitials(c.name))}</span>
                          <div>
                            <strong style="display:block;">${S.escapeHtml(c.name)}</strong>
                            <small style="color:var(--text-muted);">Desde ${S.escapeHtml(S.formatDateShort(c.createdAt))}</small>
                          </div>
                        </div>
                      </td>
                      <td>
                        <a href="${buildWhatsAppBusinessUrl(c.phone, "")}" ${isAndroidDevice() ? "" : 'target="_blank" rel="noopener"'} style="color:var(--pink);font-weight:700;">
                          ${S.escapeHtml(S.formatPhone(c.phone))}
                        </a>
                      </td>
                      <td>${S.escapeHtml(addr)}</td>
                      <td><strong>${cOrders.length}</strong></td>
                      <td><strong style="color:var(--purple);">${S.money(cTotal)}</strong></td>
                      <td>
                        <button type="button" class="btn btn-soft btn-sm" data-filter-phone="${S.escapeHtml(c.phone)}">Ver Pedidos</button>
                      </td>
                    </tr>
                  `;
                })
                .join("")}
            </tbody>
          </table>
        </div>
      `
      }
    `;
  }

  // =========================================================================
  // Bind de Eventos do Dashboard
  // =========================================================================
  function bindDashboardEvents() {
    // Faixa rápida de ativação de alertas
    document.getElementById("quickActivateAlertsBtn")?.addEventListener("click", async () => {
      if (A) {
        A.unlockAudio();
        A.playAlertSound();
        A.vibrateStrong();
        await A.requestNotificationPermission();
      }
      alertBannerDismissed = true;
      showToast("Alertas chamativos ativados! Som, vibração e tela piscante prontos.");
      renderDashboard();
    });

    document.getElementById("quickTestAlertBtn")?.addEventListener("click", simulateIncomingOrderAlert);
    document.getElementById("quickConfigAlertsBtn")?.addEventListener("click", openAlertSettingsModal);

    // Abas principais
    mainEl.querySelectorAll("[data-atab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.tab = btn.dataset.atab;
        renderDashboard();
      });
    });

    const autoToggle = document.getElementById("autoRefreshToggle");
    if (autoToggle) {
      autoToggle.addEventListener("change", () => {
        state.autoRefresh = autoToggle.checked;
        startAutoRefresh();
      });
    }

    const csvBtn = document.getElementById("exportCsvBtn");
    if (csvBtn) csvBtn.addEventListener("click", exportCsv);

    // ---- Pedidos ----
    const orderSearch = document.getElementById("adminOrderSearch");
    if (orderSearch) {
      orderSearch.addEventListener("input", () => {
        state.search = orderSearch.value.trim();
        renderDashboard();
        const fresh = document.getElementById("adminOrderSearch");
        if (fresh) {
          fresh.focus();
          fresh.setSelectionRange(fresh.value.length, fresh.value.length);
        }
      });
    }

    const custSearch = document.getElementById("adminCustSearch");
    if (custSearch) {
      custSearch.addEventListener("input", () => {
        state.customerSearch = custSearch.value.trim();
        renderDashboard();
        const fresh = document.getElementById("adminCustSearch");
        if (fresh) {
          fresh.focus();
          fresh.setSelectionRange(fresh.value.length, fresh.value.length);
        }
      });
    }

    mainEl.querySelectorAll("[data-sf]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.statusFilter = btn.dataset.sf;
        renderDashboard();
      });
    });

    const clearFiltersBtn = document.getElementById("clearAdminFiltersBtn");
    if (clearFiltersBtn) {
      clearFiltersBtn.addEventListener("click", () => {
        state.statusFilter = "todos";
        state.search = "";
        renderDashboard();
      });
    }

    mainEl.querySelectorAll("[data-set-st]").forEach((btn) => {
      btn.addEventListener("click", () => {
        setOrderStatus(btn.dataset.oid, btn.dataset.setSt);
      });
    });

    mainEl.querySelectorAll("[data-print-oid]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const ord = state.orders.find((o) => o.id === btn.dataset.printOid);
        if (ord) printKitchenTicket(ord);
      });
    });

    mainEl.querySelectorAll("[data-del-oid]").forEach((btn) => {
      btn.addEventListener("click", () => {
        pendingDeleteId = btn.dataset.delOid;
        document.getElementById("deleteOrderText").textContent = `Tem certeza que deseja excluir permanentemente o pedido #${pendingDeleteId}?`;
        document.getElementById("deleteOrderModal").classList.remove("hidden");
      });
    });

    mainEl.querySelectorAll("[data-filter-phone]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.tab = "pedidos";
        state.statusFilter = "todos";
        state.search = btn.dataset.filterPhone;
        renderDashboard();
      });
    });

    // ---- Relatórios (Diário / Semanal / Mensal) ----
    mainEl.querySelectorAll("[data-rmode]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.reportMode = btn.dataset.rmode;
        renderDashboard();
      });
    });

    const repDate = document.getElementById("reportDateInput");
    if (repDate) {
      repDate.addEventListener("change", () => {
        if (repDate.value) {
          state.reportDate = repDate.value;
          renderDashboard();
        }
      });
    }

    const repWeek = document.getElementById("reportWeekInput");
    if (repWeek) {
      repWeek.addEventListener("change", () => {
        if (repWeek.value) {
          state.reportWeekDate = repWeek.value;
          renderDashboard();
        }
      });
    }

    const repMonth = document.getElementById("reportMonthInput");
    if (repMonth) {
      repMonth.addEventListener("change", () => {
        if (repMonth.value) {
          state.reportMonth = repMonth.value;
          renderDashboard();
        }
      });
    }

    mainEl.querySelectorAll("[data-rquick]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const q = btn.dataset.rquick;
        const today = todayLocalKey();
        if (q === "hoje") state.reportDate = today;
        else if (q === "ontem") state.reportDate = addDays(today, -1);
        else if (q === "sem-atual") state.reportWeekDate = today;
        else if (q === "sem-passada") state.reportWeekDate = addDays(today, -7);
        else if (q === "mes-atual") state.reportMonth = today.slice(0, 7);
        else if (q === "mes-passado") state.reportMonth = shiftMonth(today.slice(0, 7), -1);
        renderDashboard();
      });
    });

    const exportRepBtn = document.getElementById("exportReportCsvBtn");
    if (exportRepBtn) exportRepBtn.addEventListener("click", exportReportCsv);

    const printRepBtn = document.getElementById("printReportBtn");
    if (printRepBtn) printRepBtn.addEventListener("click", printSalesReport);

    const jumpExpBtn = document.getElementById("jumpToExpensesBtn");
    if (jumpExpBtn) {
      jumpExpBtn.addEventListener("click", () => {
        state.tab = "despesas";
        state.expenseSubTab = "lancamentos";
        renderDashboard();
      });
    }

    // ---- Despesas & Insumos ----
    const cloudSyncBtn = document.getElementById("activateCloudFinanceBtn");
    if (cloudSyncBtn) {
      cloudSyncBtn.addEventListener("click", activateCloudFinanceSync);
    }

    mainEl.querySelectorAll("[data-esub]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.expenseSubTab = btn.dataset.esub;
        state.editingExpenseId = null;
        renderDashboard();
      });
    });

    // Formulário de lançamento de despesa
    const expSupplySelect = document.getElementById("expSupplySelect");
    const expCategorySelect = document.getElementById("expCategorySelect");
    const expItemNameInput = document.getElementById("expItemNameInput");
    const expQtyInput = document.getElementById("expQtyInput");
    const expUnitInput = document.getElementById("expUnitInput");
    const expUnitPriceInput = document.getElementById("expUnitPriceInput");
    const expTotalInput = document.getElementById("expTotalInput");

    if (expSupplySelect) {
      expSupplySelect.addEventListener("change", () => {
        const val = expSupplySelect.value;
        if (!val || val === "__custom__") {
          if (val === "__custom__") {
            expCategorySelect.value = "operacional";
            expItemNameInput.value = "";
            expUnitInput.value = "un";
            expUnitPriceInput.value = "";
            expTotalInput.value = "";
            expItemNameInput.focus();
          }
          return;
        }
        const resolved = FC.getResolvedSupplies(state.supplyCosts);
        const found = resolved.find((s) => s.id === val);
        if (found) {
          expCategorySelect.value = found.category;
          expItemNameInput.value = found.name;
          expUnitInput.value = found.packLabel;
          const qty = Math.max(0.01, Number(expQtyInput.value || 1));
          expUnitPriceInput.value = Number(found.price).toFixed(2);
          expTotalInput.value = (found.price * qty).toFixed(2);
        }
      });
    }

    function recalcTotalFromUnit() {
      const qty = Math.max(0.01, Number(expQtyInput?.value || 1));
      const unitP = Number(expUnitPriceInput?.value || 0);
      if (expTotalInput && unitP > 0) {
        expTotalInput.value = (qty * unitP).toFixed(2);
      }
    }

    if (expQtyInput) expQtyInput.addEventListener("input", recalcTotalFromUnit);
    if (expUnitPriceInput) expUnitPriceInput.addEventListener("input", recalcTotalFromUnit);
    if (expTotalInput) {
      expTotalInput.addEventListener("input", () => {
        const qty = Math.max(0.01, Number(expQtyInput?.value || 1));
        const tot = Number(expTotalInput.value || 0);
        if (expUnitPriceInput && tot > 0) {
          expUnitPriceInput.value = (tot / qty).toFixed(2);
        }
      });
    }

    const cancelEditExpBtn = document.getElementById("cancelEditExpenseBtn");
    if (cancelEditExpBtn) {
      cancelEditExpBtn.addEventListener("click", () => {
        state.editingExpenseId = null;
        state.prefillSupplyId = "";
        renderDashboard();
      });
    }

    const expenseForm = document.getElementById("expenseEntryForm");
    if (expenseForm) {
      expenseForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        const supplyVal = expSupplySelect ? expSupplySelect.value : "";
        const supplyId = supplyVal && supplyVal !== "__custom__" ? supplyVal : "";
        const itemName = (expItemNameInput?.value || "").trim();
        const qty = Math.max(0.01, Number(expQtyInput?.value || 1));
        const totalCost = Number(expTotalInput?.value || 0);
        const unitPrice = Number(expUnitPriceInput?.value || totalCost / qty);

        if (!itemName || !isFinite(totalCost) || totalCost <= 0) {
          showToast("Informe o nome do produto e um valor pago maior que zero.");
          return;
        }

        const existing = state.editingExpenseId
          ? state.expenses.find((ex) => ex.id === state.editingExpenseId)
          : null;

        await persistExpense({
          id: existing?.id,
          createdAt: existing?.createdAt,
          date: document.getElementById("expDateInput")?.value || todayLocalKey(),
          category: expCategorySelect?.value || "operacional",
          supplyId,
          itemName,
          qty,
          unit: (expUnitInput?.value || "un").trim(),
          unitPrice: unitPrice > 0 ? unitPrice : totalCost / qty,
          totalCost,
          supplier: (document.getElementById("expSupplierInput")?.value || "").trim(),
          payment: document.getElementById("expPaymentSelect")?.value || "Pix",
          notes: (document.getElementById("expNotesInput")?.value || "").trim()
        });

        // Atualiza preço de referência na ficha técnica se checkbox estiver marcado
        const syncCheck = document.getElementById("expSyncCatalogCheck");
        if (supplyId && syncCheck && syncCheck.checked && unitPrice > 0) {
          const prev = state.supplyCosts[supplyId] || {};
          const nextCosts = {
            ...state.supplyCosts,
            [supplyId]: { ...prev, price: Number(unitPrice.toFixed(2)) }
          };
          await persistSupplyCosts(nextCosts);
        }

        state.editingExpenseId = null;
        state.prefillSupplyId = "";
        showToast(existing ? "Despesa atualizada!" : "Despesa de compra registrada!");
        renderDashboard();
      });
    }

    mainEl.querySelectorAll("[data-eperiod]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.expensePeriodFilter = btn.dataset.eperiod;
        renderDashboard();
      });
    });

    const expCatFilter = document.getElementById("expCatFilterSelect");
    if (expCatFilter) {
      expCatFilter.addEventListener("change", () => {
        state.expenseCategoryFilter = expCatFilter.value;
        renderDashboard();
      });
    }

    const expSearchInput = document.getElementById("expSearchInput");
    if (expSearchInput) {
      expSearchInput.addEventListener("input", () => {
        state.expenseSearch = expSearchInput.value.trim();
        renderDashboard();
        const fresh = document.getElementById("expSearchInput");
        if (fresh) {
          fresh.focus();
          fresh.setSelectionRange(fresh.value.length, fresh.value.length);
        }
      });
    }

    const exportExpBtn = document.getElementById("exportExpensesCsvBtn");
    if (exportExpBtn) {
      exportExpBtn.addEventListener("click", () => exportExpensesCsv(getFilteredExpenses()));
    }

    mainEl.querySelectorAll("[data-edit-exp]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.editingExpenseId = btn.dataset.editExp;
        state.prefillSupplyId = "";
        renderDashboard();
        document.getElementById("expenseFormCard")?.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    });

    mainEl.querySelectorAll("[data-del-exp]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const exp = state.expenses.find((e) => e.id === btn.dataset.delExp);
        if (!exp) return;
        pendingDeleteExpenseId = exp.id;
        document.getElementById("deleteExpenseText").textContent = `Tem certeza que deseja excluir a despesa "${exp.itemName}" (${S.money(exp.totalCost)})?`;
        document.getElementById("deleteExpenseModal").classList.remove("hidden");
      });
    });

    // ---- Catálogo dos Insumos ----
    mainEl.querySelectorAll("[data-scat]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.supplyCatFilter = btn.dataset.scat;
        renderDashboard();
      });
    });

    const supplySearchInput = document.getElementById("supplySearchInput");
    if (supplySearchInput) {
      supplySearchInput.addEventListener("input", () => {
        state.supplySearch = supplySearchInput.value.trim();
        renderDashboard();
        const fresh = document.getElementById("supplySearchInput");
        if (fresh) {
          fresh.focus();
          fresh.setSelectionRange(fresh.value.length, fresh.value.length);
        }
      });
    }

    mainEl.querySelectorAll("[data-cost-price]").forEach((inp) => {
      inp.addEventListener("change", async () => {
        const sid = inp.dataset.costPrice;
        const val = Number(inp.value);
        if (!isFinite(val) || val < 0) return;
        const prev = state.supplyCosts[sid] || {};
        await persistSupplyCosts({
          ...state.supplyCosts,
          [sid]: { ...prev, price: Number(val.toFixed(2)) }
        });
        showToast("Custo do insumo atualizado e ficha técnica recalculada!");
        renderDashboard();
      });
    });

    mainEl.querySelectorAll("[data-cost-yield]").forEach((inp) => {
      inp.addEventListener("change", async () => {
        const sid = inp.dataset.costYield;
        const val = Math.max(1, Math.round(Number(inp.value || 1)));
        const prev = state.supplyCosts[sid] || {};
        await persistSupplyCosts({
          ...state.supplyCosts,
          [sid]: { ...prev, yieldQty: val }
        });
        showToast("Rendimento atualizado e ficha técnica recalculada!");
        renderDashboard();
      });
    });

    mainEl.querySelectorAll("[data-quick-buy]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.prefillSupplyId = btn.dataset.quickBuy;
        state.editingExpenseId = null;
        state.expenseSubTab = "lancamentos";
        renderDashboard();
        document.getElementById("expenseFormCard")?.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    });

    const resetCostsBtn = document.getElementById("resetSupplyCostsBtn");
    if (resetCostsBtn) {
      resetCostsBtn.addEventListener("click", async () => {
        await persistSupplyCosts({});
        showToast("Valores de referência restaurados!");
        renderDashboard();
      });
    }
  }

  // ---- Eventos Globais de Modais & Header ----
  if (alertsBtn) {
    alertsBtn.addEventListener("click", openAlertSettingsModal);
  }

  if (notificationBtn) {
    notificationBtn.addEventListener("click", async () => {
      if (!A) return;
      const current = A.getNotificationPermission();
      if (current === "denied") {
        showToast("As notificações estão bloqueadas. No Android, abra as configurações do site no navegador e permita Notificações.");
        return;
      }
      if (current === "unsupported") {
        showToast("Este navegador não oferece notificações nativas. Instale/abra o painel no Chrome ou use o app ntfy para alertas com a tela bloqueada.");
        return;
      }
      const permission = await A.requestNotificationPermission();
      updateNotificationButtonUi();
      if (permission === "granted") {
        showToast("Permissão ativada! Este celular poderá exibir avisos quando o painel detectar novos pedidos.");
      } else {
        showToast("Permissão não concedida. Você pode ativá-la nas configurações do navegador.");
      }
    });
  }
  document.getElementById("closeAlertSettingsBtn")?.addEventListener("click", () => {
    document.getElementById("alertSettingsModal")?.classList.add("hidden");
  });

  refreshBtn.addEventListener("click", () => fetchAdminData(state.pin, false).catch((e) => showToast(e.message)));

  lockBtn.addEventListener("click", () => {
    sessionStorage.removeItem(SESSION_PIN_KEY);
    sessionStorage.removeItem(SESSION_TOKEN_KEY);
    if (S.getBackendMode() === "supabase") S.logout();
    state.adminToken = "";
    state.pin = "";
    state.unlocked = false;
    renderPinGate();
    showToast("Painel bloqueado.");
  });

  pinBtn.addEventListener("click", () => {
    document.getElementById("pinFormError").classList.add("hidden");
    document.getElementById("changePinForm").reset();
    document.getElementById("pinModal").classList.remove("hidden");
  });

  document.getElementById("closePinModalBtn").addEventListener("click", () => {
    document.getElementById("pinModal").classList.add("hidden");
  });

  document.getElementById("changePinForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const errEl = document.getElementById("pinFormError");
    errEl.classList.add("hidden");
    const cur = document.getElementById("currentPinInput").value.trim();
    const next = document.getElementById("newPinInput").value.trim();

    if (next.length < 8) {
      errEl.textContent = "Use pelo menos 8 caracteres para proteger o painel.";
      errEl.classList.remove("hidden");
      return;
    }

    const mode = S.getBackendMode();
    if (mode === "supabase") {
      try {
        const res = await S.callCloudRpc("brisa_admin_change_pin", {
          p_current_pin: cur,
          p_new_pin: next
        });
        if (!res || !res.ok) {
          errEl.textContent = res?.error || "Não foi possível alterar o PIN.";
          errEl.classList.remove("hidden");
          return;
        }
      } catch (err) {
        errEl.textContent = err.message || "Erro ao alterar o PIN na nuvem.";
        errEl.classList.remove("hidden");
        return;
      }
    } else if (mode === "local-server") {
      const res = await fetch("/api/admin/pin", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + state.adminToken },
        body: JSON.stringify({ currentPin: cur, newPin: next })
      });
      const data = await res.json();
      if (!res.ok) {
        errEl.textContent = data.error || "Não foi possível alterar o PIN.";
        errEl.classList.remove("hidden");
        return;
      }
    } else {
      if (cur !== getLocalPin()) {
        errEl.textContent = "PIN atual incorreto.";
        errEl.classList.remove("hidden");
        return;
      }
      localStorage.setItem(LOCAL_PIN_KEY, next);
    }

    state.pin = next;
    sessionStorage.setItem(SESSION_PIN_KEY, next);
    document.getElementById("pinModal").classList.add("hidden");
    showToast("PIN alterado com sucesso!");
  });

  document.getElementById("cancelDeleteOrderBtn").addEventListener("click", () => {
    pendingDeleteId = null;
    document.getElementById("deleteOrderModal").classList.add("hidden");
  });

  document.getElementById("confirmDeleteOrderBtn").addEventListener("click", async () => {
    const id = pendingDeleteId;
    pendingDeleteId = null;
    document.getElementById("deleteOrderModal").classList.add("hidden");
    if (id) await deleteOrder(id);
  });

  const cancelDelExpBtn = document.getElementById("cancelDeleteExpenseBtn");
  if (cancelDelExpBtn) {
    cancelDelExpBtn.addEventListener("click", () => {
      pendingDeleteExpenseId = null;
      document.getElementById("deleteExpenseModal").classList.add("hidden");
    });
  }

  const confirmDelExpBtn = document.getElementById("confirmDeleteExpenseBtn");
  if (confirmDelExpBtn) {
    confirmDelExpBtn.addEventListener("click", async () => {
      const id = pendingDeleteExpenseId;
      pendingDeleteExpenseId = null;
      document.getElementById("deleteExpenseModal").classList.add("hidden");
      if (id) {
        await removeExpense(id);
        showToast("Despesa excluída.");
        renderDashboard();
      }
    });
  }

  // Sincronização imediata ao voltar para a tela ou receber sinal de outra aba (BroadcastChannel / storage)
  S.onOrderSyncSignal(() => {
    if (state.unlocked) pollOrdersQuietly();
  });
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && state.unlocked) pollOrdersQuietly();
  });
  window.addEventListener("focus", () => {
    if (state.unlocked) pollOrdersQuietly();
  });
  window.addEventListener("online", () => {
    if (state.unlocked) pollOrdersQuietly();
  });

  // Boot
  updateSyncBadge();
  if (state.adminToken && S.getBackendMode() === "local-server") {
    fetchAdminData("", true).catch(() => { sessionStorage.removeItem(SESSION_TOKEN_KEY); state.adminToken = ""; renderPinGate(); });
  } else if (state.pin) {
    fetchAdminData(state.pin, true).catch(() => renderPinGate());
  } else { renderPinGate(); }
})();
