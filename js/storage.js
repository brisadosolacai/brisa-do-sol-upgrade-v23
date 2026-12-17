/**
 * Brisa do Sol Açaí — Gerenciador de Contas (Nome + Telefone), Pedidos, Carrinho e Favoritos
 * Prioridade automática de persistência:
 *   1. Nuvem Supabase (se js/cloud-config.js tiver URL e chave preenchidas) — funciona no GitHub Pages!
 *   2. Servidor Local Node (se iniciado via `node server.js`) — grava em data/db.json
 *   3. Dispositivo (localStorage) — modo offline/estático sem configuração
 */
window.BRISA_STORAGE = (function () {
  const DB_KEY = "brisa_app_local_db_v1";
  const SESSION_KEY = "brisa_app_session_phone_v1";
  const AUTH_SESSION_KEY = "brisa_supabase_auth_session_v1";
  const CART_KEY = "brisa_app_cart_v1";
  const GUEST_FAV_KEY = "brisa_app_guest_fav_v1";
  const SYNC_CHANNEL_NAME = "brisa_live_sync_v1";
  const SYNC_PING_KEY = "brisa_live_sync_ping_v1";
  let syncChannel = null;
  let isRefreshingOrders = false;

  try {
    if (typeof BroadcastChannel !== "undefined") {
      syncChannel = new BroadcastChannel(SYNC_CHANNEL_NAME);
    }
  } catch {}

  function broadcastOrderSync(payload) {
    const msg = { ...(payload || {}), ts: Date.now(), nonce: Math.random().toString(36).slice(2, 7) };
    try {
      if (syncChannel) syncChannel.postMessage(msg);
    } catch {}
    try {
      localStorage.setItem(SYNC_PING_KEY, JSON.stringify(msg));
    } catch {}
  }

  function onOrderSyncSignal(handler) {
    if (typeof handler !== "function") return () => {};
    const onBc = (e) => {
      if (e && e.data) handler(e.data);
    };
    const onStorage = (e) => {
      if (e.key === SYNC_PING_KEY && e.newValue) {
        try {
          handler(JSON.parse(e.newValue));
        } catch {}
      }
    };
    if (syncChannel) syncChannel.addEventListener("message", onBc);
    window.addEventListener("storage", onStorage);
    return () => {
      if (syncChannel) syncChannel.removeEventListener("message", onBc);
      window.removeEventListener("storage", onStorage);
    };
  }

  function getCloudConfig() {
    const cfg = window.BRISA_CLOUD_CONFIG || {};
    const url = String(cfg.supabaseUrl || "")
      .trim()
      .replace(/\/rest\/v1\/?$/i, "")
      .replace(/\/+$/, "");
    const key = String(cfg.supabaseAnonKey || "").trim();
    if (url.startsWith("https://") && key.length > 16) {
      return { url, key };
    }
    return null;
  }

  function getBackendMode() {
    if (getCloudConfig()) return "supabase";
    if (window.__BRISA_API__) return "local-server";
    return "device";
  }

  function readAuthSession() {
    try { return JSON.parse(localStorage.getItem(AUTH_SESSION_KEY) || "null"); }
    catch { return null; }
  }

  function saveAuthSession(session) {
    const value = {
      access_token: session.access_token,
      refresh_token: session.refresh_token,
      expires_at: Date.now() + Math.max(60, Number(session.expires_in || 3600)) * 1000,
      token_type: session.token_type || "bearer"
    };
    localStorage.setItem(AUTH_SESSION_KEY, JSON.stringify(value));
    return value;
  }

  function clearAuthSession() {
    localStorage.removeItem(AUTH_SESSION_KEY);
  }

  async function supabaseAuthRequest(path, body) {
    const cfg = getCloudConfig();
    if (!cfg) throw new Error("Nuvem Supabase não configurada.");
    const headers = { "Content-Type": "application/json", apikey: cfg.key };
    if (cfg.key.startsWith("eyJ")) headers.Authorization = `Bearer ${cfg.key}`;
    const res = await fetch(`${cfg.url}${path}`, {
      method: "POST", cache: "no-store", headers, body: JSON.stringify(body)
    });
    const raw = await res.text();
    let data = {};
    try { data = raw ? JSON.parse(raw) : {}; } catch {}
    if (!res.ok) {
      const providerMessage = [data.msg, data.message, data.error_description, data.error]
        .filter(Boolean).join(" ");
      if (/unsupported phone provider|phone provider.*not.*enabled|sms.*provider.*not.*configured/i.test(providerMessage)) {
        throw new Error("O envio de SMS está desativado ou sem provedor configurado no Supabase. O telefone pode estar correto: habilite um provedor de SMS em Authentication > Providers > Phone e configure o serviço de SMS para liberar o acesso.");
      }
      throw new Error(providerMessage || "Falha na autenticação por SMS.");
    }
    return data;
  }

  async function refreshSupabaseSession() {
    const current = readAuthSession();
    if (!current?.refresh_token) throw new Error("Sua sessão expirou. Solicite um novo código SMS.");
    const data = await supabaseAuthRequest("/auth/v1/token?grant_type=refresh_token", {
      refresh_token: current.refresh_token
    });
    return saveAuthSession(data);
  }

  async function getValidAccessToken() {
    const current = readAuthSession();
    if (!current?.access_token) return "";
    if (Number(current.expires_at || 0) < Date.now() + 60000) {
      return (await refreshSupabaseSession()).access_token;
    }
    return current.access_token;
  }

  async function startPhoneOtp(phone) {
    const cleanPhone = normalizePhone(phone);
    if (cleanPhone.length < 10) throw new Error("Digite um telefone válido com DDD.");
    await supabaseAuthRequest("/auth/v1/otp", {
      phone: `+55${cleanPhone}`,
      create_user: true
    });
    return { sent: true };
  }

  async function completePhoneOtp(phone, code, profile) {
    const cleanPhone = normalizePhone(phone);
    const cleanCode = String(code || "").replace(/\D/g, "");
    if (cleanPhone.length < 10) throw new Error("Telefone inválido.");
    if (cleanCode.length < 4 || cleanCode.length > 8) throw new Error("Digite o código recebido por SMS.");

    const session = await supabaseAuthRequest("/auth/v1/verify", {
      phone: `+55${cleanPhone}`,
      token: cleanCode,
      type: "sms"
    });
    if (!session.access_token || !session.refresh_token) {
      throw new Error("O Supabase não retornou uma sessão válida após confirmar o SMS.");
    }
    saveAuthSession(session);

    let registration = null;
    if (profile) {
      registration = await callCloudRpc("brisa_register_my_account", {
        p_name: String(profile.name || "").trim(),
        p_address: String(profile.address || "").trim(),
        p_neighborhood: String(profile.neighborhood || "").trim(),
        p_reference: String(profile.reference || "").trim(),
        p_favorites: getGuestFavorites().length ? getGuestFavorites() : null
      });
    } else {
      await callCloudRpc("brisa_claim_customer_account", { p_phone: cleanPhone });
    }

    const data = await callCloudRpc("brisa_get_my_account", {});
    if (!data?.found || !data.account) {
      throw new Error("Não encontramos uma conta vinculada a este telefone. Use Criar Conta para concluir o cadastro.");
    }
    state.currentAccount = data.account;
    state.orders = Array.isArray(data.orders) ? data.orders : [];
    localStorage.setItem(SESSION_KEY, cleanPhone);
    cacheAccountLocally(data.account, data.orders || []);
    notify("brisa:auth-changed");
    return { ...data, isExisting: Boolean(registration?.isExisting) };
  }

  async function completeAdminPhoneOtp(phone, code) {
    const cleanPhone = normalizePhone(phone);
    const cleanCode = String(code || "").replace(/\D/g, "");
    if (cleanPhone.length < 10) throw new Error("Telefone inválido.");
    if (cleanCode.length < 4 || cleanCode.length > 8) throw new Error("Digite o código recebido por SMS.");
    const session = await supabaseAuthRequest("/auth/v1/verify", {
      phone: `+55${cleanPhone}`, token: cleanCode, type: "sms"
    });
    if (!session.access_token || !session.refresh_token) {
      throw new Error("O Supabase não retornou uma sessão válida após confirmar o SMS.");
    }
    saveAuthSession(session);
    const authorized = await callCloudRpc("brisa_is_store_admin", {});
    if (authorized !== true) {
      clearAuthSession();
      throw new Error("Este telefone não está autorizado como administrador da loja.");
    }
    return { authorized: true };
  }

  async function callCloudRpc(fnName, params = {}) {
    const cfg = getCloudConfig();
    if (!cfg) throw new Error("Nuvem Supabase não configurada.");
    const headers = { "Content-Type": "application/json", apikey: cfg.key };
    const accessToken = await getValidAccessToken();
    if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
    else if (cfg.key.startsWith("eyJ")) headers.Authorization = `Bearer ${cfg.key}`;

    const res = await fetch(`${cfg.url}/rest/v1/rpc/${encodeURIComponent(fnName)}`, {
      method: "POST", cache: "no-store", headers, body: JSON.stringify(params)
    });
    const raw = await res.text();
    let data = {};
    try { data = raw ? JSON.parse(raw) : {}; } catch {}
    if (!res.ok) {
      if (res.status === 401 && readAuthSession()?.access_token) {
        clearAuthSession();
        throw new Error("Sessão expirada. Entre novamente com o código SMS.");
      }
      throw new Error(data.message || data.error || data.hint || "Erro ao comunicar com o banco em nuvem.");
    }
    return data;
  }
  const state = {
    currentAccount: null,
    orders: []
  };

  function money(v) {
    return Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  }

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/\x27/g, "&#39;");
  }

  // Aceita telefone nacional, com +55/55, com espaços, parênteses, hífen
  // e prefixo de discagem nacional 0. A API sempre recebe +55 + DDD + número.
  function normalizePhone(raw) {
    let digits = String(raw || "").replace(/\D/g, "");
    if (digits.startsWith("0055") && (digits.length === 14 || digits.length === 15)) {
      digits = digits.slice(4);
    } else if (digits.startsWith("55") && (digits.length === 12 || digits.length === 13)) {
      digits = digits.slice(2);
    } else if (digits.startsWith("0") && (digits.length === 13 || digits.length === 14)) {
      // Formato de longa distância: 0 + código da operadora (2 dígitos) + DDD + número.
      digits = digits.slice(3);
    } else if (digits.startsWith("0") && (digits.length === 11 || digits.length === 12)) {
      digits = digits.slice(1);
    }
    return digits;
  }

  function formatPhone(raw) {
    const d = normalizePhone(raw);
    if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
    if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
    if (d.length > 2) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}${d.length > 7 ? "-" + d.slice(7) : ""}`;
    return d;
  }

  function getInitials(name) {
    const parts = String(name || "").trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return "BS";
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }

  function firstName(name) {
    return String(name || "").trim().split(/\s+/)[0] || "Cliente";
  }

  function formatDateTime(iso) {
    try {
      return new Date(iso).toLocaleString("pt-BR", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit"
      });
    } catch {
      return iso || "";
    }
  }

  function formatDateShort(iso) {
    try {
      return new Date(iso).toLocaleDateString("pt-BR", {
        day: "2-digit",
        month: "short",
        year: "numeric"
      });
    } catch {
      return "";
    }
  }

  // ---- Local DB helpers ----
  function readLocalDb() {
    try {
      const raw = localStorage.getItem(DB_KEY);
      const parsed = raw ? JSON.parse(raw) : null;
      if (parsed && typeof parsed === "object") {
        return {
          nextOrderSeq: Number(parsed.nextOrderSeq || 1001),
          accounts: parsed.accounts || {},
          orders: Array.isArray(parsed.orders) ? parsed.orders : []
        };
      }
    } catch {}
    return { nextOrderSeq: 1001, accounts: {}, orders: [] };
  }

  function writeLocalDb(db) {
    localStorage.setItem(DB_KEY, JSON.stringify(db));
  }

  function cacheAccountLocally(account, orders) {
    if (!account || !account.phone) return;
    const db = readLocalDb();
    db.accounts[account.phone] = account;
    if (Array.isArray(orders)) {
      const others = db.orders.filter((o) => o.phone !== account.phone);
      db.orders = [...orders, ...others];
    }
    writeLocalDb(db);
  }

  function notify(eventName, detail) {
    window.dispatchEvent(new CustomEvent(eventName, detail !== undefined ? { detail } : undefined));
  }

  function computeOrdersSignature(list) {
    return (Array.isArray(list) ? list : [])
      .map((o) => `${o.id}:${o.status}:${o.updatedAt || ""}`)
      .join("|");
  }

  // Atualização silenciosa e rápida dos pedidos do cliente logado (detecta mudanças de status)
  async function refreshOrdersSilent() {
    if (isRefreshingOrders) return { changed: false, statusChanges: [], orders: state.orders };
    const phone = normalizePhone(state.currentAccount?.phone || localStorage.getItem(SESSION_KEY));
    if (!phone || phone.length < 10) {
      return { changed: false, statusChanges: [], orders: state.orders };
    }

    isRefreshingOrders = true;
    try {
      const mode = getBackendMode();
      let nextAccount = state.currentAccount;
      let nextOrders = null;

      if (mode === "supabase") {
        const data = await callCloudRpc("brisa_get_my_account", {});
        if (data && data.found && data.account) {
          nextAccount = data.account;
          nextOrders = Array.isArray(data.orders) ? data.orders : [];
        }
      } else if (mode === "local-server") {
        const res = await fetch(`/api/accounts/${encodeURIComponent(phone)}`, { cache: "no-store" });
        if (res.ok) {
          const data = await res.json();
          nextAccount = data.account || nextAccount;
          nextOrders = Array.isArray(data.orders) ? data.orders : [];
        }
      } else {
        const db = readLocalDb();
        if (db.accounts[phone]) {
          nextAccount = db.accounts[phone];
          nextOrders = db.orders.filter((o) => o.phone === phone);
        }
      }

      if (!nextOrders) return { changed: false, statusChanges: [], orders: state.orders };

      const prevSig = computeOrdersSignature(state.orders);
      const nextSig = computeOrdersSignature(nextOrders);
      if (prevSig === nextSig) {
        return { changed: false, statusChanges: [], orders: state.orders };
      }

      const prevById = {};
      state.orders.forEach((o) => {
        prevById[o.id] = o.status;
      });
      const statusChanges = [];
      nextOrders.forEach((o) => {
        const prevSt = prevById[o.id];
        if (prevSt && prevSt !== o.status) {
          statusChanges.push({ order: o, prevStatus: prevSt, nextStatus: o.status });
        }
      });

      state.currentAccount = nextAccount;
      state.orders = nextOrders;
      if (nextAccount) cacheAccountLocally(nextAccount, nextOrders);
      notify("brisa:orders-changed");
      if (statusChanges.length > 0) {
        notify("brisa:order-status-changed", { changes: statusChanges });
      }
      return { changed: true, statusChanges, orders: state.orders };
    } catch {
      return { changed: false, statusChanges: [], orders: state.orders };
    } finally {
      isRefreshingOrders = false;
    }
  }

  // ---- Session bootstrap ----
  async function initSession() {
    const savedPhone = normalizePhone(localStorage.getItem(SESSION_KEY));
    const mode = getBackendMode();

    if (mode === "supabase") {
      if (!readAuthSession()?.access_token) {
        clearAuthSession();
        localStorage.removeItem(SESSION_KEY);
        state.currentAccount = null;
        state.orders = [];
        notify("brisa:auth-changed");
        return;
      }
      try {
        const data = await callCloudRpc("brisa_get_my_account", {});
        if (data && data.found && data.account) {
          state.currentAccount = data.account;
          state.orders = data.orders || [];
          localStorage.setItem(SESSION_KEY, normalizePhone(data.account.phone));
          cacheAccountLocally(data.account, data.orders || []);
          notify("brisa:auth-changed");
          return;
        }
      } catch {
        clearAuthSession();
      }
      localStorage.removeItem(SESSION_KEY);
      state.currentAccount = null;
      state.orders = [];
      notify("brisa:auth-changed");
      return;
    }

    if (!savedPhone || savedPhone.length < 10) {
      state.currentAccount = null;
      state.orders = [];
      return;
    }

    if (mode === "local-server") {
      try {
        const res = await fetch(`/api/accounts/${encodeURIComponent(savedPhone)}`, { cache: "no-store" });
        if (res.ok) {
          const data = await res.json();
          state.currentAccount = data.account;
          state.orders = data.orders || [];
          cacheAccountLocally(data.account, data.orders || []);
          notify("brisa:auth-changed");
          return;
        }
      } catch {}
    }

    const db = readLocalDb();
    if (db.accounts[savedPhone]) {
      state.currentAccount = db.accounts[savedPhone];
      state.orders = db.orders.filter((o) => o.phone === savedPhone);
    } else {
      localStorage.removeItem(SESSION_KEY);
      state.currentAccount = null;
      state.orders = [];
    }
    notify("brisa:auth-changed");
  }

  // ---- Account CRUD ----
  async function registerOrUpdateAccount({ name, phone, address, neighborhood, reference }) {
    const cleanPhone = normalizePhone(phone);
    const cleanName = String(name || "").trim();

    if (cleanName.length < 2) {
      throw new Error("Informe seu nome completo (pelo menos 2 letras).");
    }
    if (cleanPhone.length < 10) {
      throw new Error("Informe um número de telefone válido com DDD (10 ou 11 dígitos).");
    }

    const guestFavs = getGuestFavorites();
    const favsToSend =
      state.currentAccount?.phone === cleanPhone
        ? state.currentAccount.favorites
        : guestFavs.length
        ? guestFavs
        : null;

    const mode = getBackendMode();

    if (mode === "supabase") {
      if (!readAuthSession()?.access_token) throw new Error("Confirme primeiro o código SMS enviado ao seu telefone.");
      const data = await callCloudRpc("brisa_register_my_account", {
        p_name: cleanName,
        p_address: address !== undefined ? String(address || "").trim() : null,
        p_neighborhood: neighborhood !== undefined ? String(neighborhood || "").trim() : null,
        p_reference: reference !== undefined ? String(reference || "").trim() : null,
        p_favorites: favsToSend
      });
      state.currentAccount = data.account;
      state.orders = data.orders || [];
      localStorage.setItem(SESSION_KEY, cleanPhone);
      cacheAccountLocally(data.account, data.orders || []);
      notify("brisa:auth-changed");
      return data;
    }

    if (mode === "local-server") {
      const res = await fetch("/api/accounts/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: cleanName,
          phone: cleanPhone,
          address,
          neighborhood,
          reference,
          favorites: favsToSend || undefined
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Não foi possível salvar a conta.");
      state.currentAccount = data.account;
      state.orders = data.orders || [];
      localStorage.setItem(SESSION_KEY, cleanPhone);
      cacheAccountLocally(data.account, data.orders || []);
      notify("brisa:auth-changed");
      return data;
    }

    const db = readLocalDb();
    const existing = db.accounts[cleanPhone];
    const now = new Date().toISOString();
    const mergedFavs = Array.from(new Set([...(existing?.favorites || []), ...guestFavs]));

    const account = {
      phone: cleanPhone,
      name: cleanName,
      address: address !== undefined ? String(address || "").trim() : existing?.address || "",
      neighborhood: neighborhood !== undefined ? String(neighborhood || "").trim() : existing?.neighborhood || "",
      reference: reference !== undefined ? String(reference || "").trim() : existing?.reference || "",
      favorites: mergedFavs,
      createdAt: existing?.createdAt || now,
      updatedAt: now
    };

    db.accounts[cleanPhone] = account;
    writeLocalDb(db);
    localStorage.setItem(SESSION_KEY, cleanPhone);

    state.currentAccount = account;
    state.orders = db.orders.filter((o) => o.phone === cleanPhone);
    notify("brisa:auth-changed");
    return { account, orders: state.orders, isExisting: Boolean(existing) };
  }

  async function loginByPhone(phone) {
    const cleanPhone = normalizePhone(phone);
    if (cleanPhone.length < 10) {
      throw new Error("Digite o telefone cadastrado com DDD (10 ou 11 dígitos).");
    }

    const mode = getBackendMode();

    if (mode === "supabase") {
      if (!readAuthSession()?.access_token) throw new Error("Entre com o código SMS enviado ao seu telefone.");
      const data = await callCloudRpc("brisa_get_my_account", {});
      if (!data || !data.found || !data.account) {
        throw new Error("Nenhuma conta vinculada a este usuário. Use Criar Conta.");
      }
      state.currentAccount = data.account;
      state.orders = data.orders || [];
      localStorage.setItem(SESSION_KEY, cleanPhone);
      cacheAccountLocally(data.account, data.orders || []);
      notify("brisa:auth-changed");
      return data;
    }

    if (mode === "local-server") {
      const res = await fetch(`/api/accounts/${encodeURIComponent(cleanPhone)}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Nenhuma conta encontrada com este telefone.");
      state.currentAccount = data.account;
      state.orders = data.orders || [];
      localStorage.setItem(SESSION_KEY, cleanPhone);
      cacheAccountLocally(data.account, data.orders || []);
      notify("brisa:auth-changed");
      return data;
    }

    const db = readLocalDb();
    const account = db.accounts[cleanPhone];
    if (!account) {
      throw new Error("Nenhuma conta encontrada com este telefone. Use a aba 'Criar Conta' para cadastrar!");
    }

    localStorage.setItem(SESSION_KEY, cleanPhone);
    state.currentAccount = account;
    state.orders = db.orders.filter((o) => o.phone === cleanPhone);
    notify("brisa:auth-changed");
    return { account, orders: state.orders };
  }

  function logout() {
    localStorage.removeItem(SESSION_KEY);
    if (getBackendMode() === "supabase") clearAuthSession();
    state.currentAccount = null;
    state.orders = [];
    notify("brisa:auth-changed");
  }

  function getCurrentAccount() {
    return state.currentAccount;
  }

  function getOrders() {
    return state.orders;
  }

  function isApiEnabled() {
    return getBackendMode() !== "device";
  }

  // ---- Orders CRUD ----
  async function createOrder(payload) {
    const cart = getCart();
    if (!cart.length) throw new Error("Seu carrinho está vazio.");

    const cleanPhone = normalizePhone(payload.phone);
    const cleanName = String(payload.customerName || "").trim();
    if (cleanName.length < 2) throw new Error("Informe seu nome para registrar o pedido.");
    if (cleanPhone.length < 10) throw new Error("Informe seu telefone com DDD para vincular à conta.");
    if (payload.mode === "delivery" && !String(payload.address || "").trim()) {
      throw new Error("Informe o endereço completo para o Delivery.");
    }

    const { subtotal } = getCartTotals();
    const mode = getBackendMode();

    if (mode === "supabase") {
      if (!readAuthSession()?.access_token || state.currentAccount?.phone !== cleanPhone) {
        throw new Error("Entre na sua conta e confirme seu telefone antes de finalizar o pedido.");
      }
      const data = await callCloudRpc("brisa_create_my_order", {
        p_customer_name: cleanName,
        p_mode: payload.mode === "retirada" ? "retirada" : "delivery",
        p_address: payload.address || "",
        p_neighborhood: payload.neighborhood || "",
        p_reference: payload.reference || "",
        p_payment: payload.payment || "Pix",
        p_change_for: payload.changeFor || "",
        p_notes: payload.notes || "",
        p_save_address: Boolean(payload.saveAddress),
        p_items: cart,
        p_subtotal: subtotal
      });

      state.currentAccount = data.account;
      state.orders = data.orders || [];
      localStorage.setItem(SESSION_KEY, cleanPhone);
      cacheAccountLocally(data.account, data.orders || []);
      clearCart(true);
      notify("brisa:auth-changed");
      notify("brisa:orders-changed");
      broadcastOrderSync({ type: "order-created", orderId: data.order?.id, phone: cleanPhone });
      if (window.BRISA_ALERTS && data.order) {
        window.BRISA_ALERTS.sendRemotePushAlert(data.order).catch(() => {});
      }
      return data.order;
    }

    if (mode === "local-server") {
      const res = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          phone: cleanPhone,
          customerName: cleanName,
          mode: payload.mode,
          address: payload.address || "",
          neighborhood: payload.neighborhood || "",
          reference: payload.reference || "",
          payment: payload.payment || "Pix",
          changeFor: payload.changeFor || "",
          notes: payload.notes || "",
          saveAddress: Boolean(payload.saveAddress),
          items: cart,
          subtotal
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Erro ao registrar pedido.");

      state.currentAccount = data.account;
      state.orders = data.orders || [];
      localStorage.setItem(SESSION_KEY, cleanPhone);
      cacheAccountLocally(data.account, data.orders || []);
      clearCart(true);
      notify("brisa:auth-changed");
      notify("brisa:orders-changed");
      broadcastOrderSync({ type: "order-created", orderId: data.order?.id, phone: cleanPhone });
      if (window.BRISA_ALERTS && data.order) {
        window.BRISA_ALERTS.sendRemotePushAlert(data.order).catch(() => {});
      }
      return data.order;
    }

    const db = readLocalDb();
    const now = new Date().toISOString();
    const prev = db.accounts[cleanPhone];

    const account = {
      phone: cleanPhone,
      name: cleanName,
      address: payload.saveAddress && payload.address ? String(payload.address).trim() : prev?.address || "",
      neighborhood: payload.saveAddress && payload.neighborhood ? String(payload.neighborhood).trim() : prev?.neighborhood || "",
      reference: payload.saveAddress && payload.reference ? String(payload.reference).trim() : prev?.reference || "",
      favorites: prev?.favorites || getGuestFavorites(),
      createdAt: prev?.createdAt || now,
      updatedAt: now
    };
    db.accounts[cleanPhone] = account;

    const order = {
      id: `BS-${db.nextOrderSeq++}`,
      phone: cleanPhone,
      customerName: cleanName,
      mode: payload.mode === "retirada" ? "retirada" : "delivery",
      address: String(payload.address || "").trim(),
      neighborhood: String(payload.neighborhood || "").trim(),
      reference: String(payload.reference || "").trim(),
      payment: String(payload.payment || "Pix"),
      changeFor: String(payload.changeFor || "").trim(),
      notes: String(payload.notes || "").trim(),
      items: cart.map((i) => ({ ...i })),
      subtotal,
      status: "enviado",
      createdAt: now
    };

    db.orders.unshift(order);
    writeLocalDb(db);
    localStorage.setItem(SESSION_KEY, cleanPhone);

    state.currentAccount = account;
    state.orders = db.orders.filter((o) => o.phone === cleanPhone);
    clearCart(true);
    notify("brisa:auth-changed");
    notify("brisa:orders-changed");
    broadcastOrderSync({ type: "order-created", orderId: order.id, phone: cleanPhone });
    if (window.BRISA_ALERTS) {
      window.BRISA_ALERTS.sendRemotePushAlert(order).catch(() => {});
    }
    return order;
  }

  async function updateOrderStatus(orderId, status) {
    const mode = getBackendMode();

    if (mode === "supabase" && state.currentAccount) {
      try {
        const res = await callCloudRpc("brisa_customer_mark_my_received", {
          p_order_id: orderId
        });
        if (res && res.ok) {
          const idx = state.orders.findIndex((o) => o.id === orderId);
          if (idx !== -1) {
            state.orders[idx].status = "concluido";
            state.orders[idx].updatedAt = new Date().toISOString();
          }
          cacheAccountLocally(state.currentAccount, state.orders);
          notify("brisa:orders-changed");
          broadcastOrderSync({ type: "order-status", orderId, status: "concluido" });
          return;
        }
      } catch {}
    } else if (mode === "local-server") {
      try {
        const res = await fetch(`/api/orders/${encodeURIComponent(orderId)}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status, phone: state.currentAccount.phone })
        });
        if (res.ok) {
          const idx = state.orders.findIndex((o) => o.id === orderId);
          if (idx !== -1) {
            state.orders[idx].status = status;
            state.orders[idx].updatedAt = new Date().toISOString();
          }
          if (state.currentAccount) cacheAccountLocally(state.currentAccount, state.orders);
          notify("brisa:orders-changed");
          broadcastOrderSync({ type: "order-status", orderId, status });
          return;
        }
      } catch {}
    }

    const db = readLocalDb();
    const target = db.orders.find((o) => o.id === orderId);
    if (target) {
      target.status = status;
      target.updatedAt = new Date().toISOString();
      writeLocalDb(db);
    }
    const localTarget = state.orders.find((o) => o.id === orderId);
    if (localTarget) {
      localTarget.status = status;
      localTarget.updatedAt = new Date().toISOString();
    }
    notify("brisa:orders-changed");
    broadcastOrderSync({ type: "order-status", orderId, status });
  }

  function reorderItems(orderId) {
    const order = state.orders.find((o) => o.id === orderId);
    if (!order || !Array.isArray(order.items)) return false;
    order.items.forEach((item) => {
      addToCart(
        {
          productId: item.productId,
          name: item.name,
          subtitle: item.subtitle,
          size: item.size,
          image: item.image,
          tileBg: item.tileBg,
          unitPrice: item.unitPrice,
          qty: item.qty,
          details: item.details,
          isAdvanceOrder: item.isAdvanceOrder
        },
        true
      );
    });
    notify("brisa:cart-changed");
    return true;
  }

  // ---- Favorites ----
  function getGuestFavorites() {
    try {
      const parsed = JSON.parse(localStorage.getItem(GUEST_FAV_KEY) || "[]");
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function getFavorites() {
    if (state.currentAccount) {
      return Array.isArray(state.currentAccount.favorites) ? state.currentAccount.favorites : [];
    }
    return getGuestFavorites();
  }

  function isFavorite(productId) {
    return getFavorites().includes(productId);
  }

  async function toggleFavorite(productId) {
    const current = getFavorites();
    const exists = current.includes(productId);
    const next = exists ? current.filter((id) => id !== productId) : [...current, productId];

    if (state.currentAccount) {
      state.currentAccount.favorites = next;
      const db = readLocalDb();
      if (db.accounts[state.currentAccount.phone]) {
        db.accounts[state.currentAccount.phone].favorites = next;
        writeLocalDb(db);
      }

      const mode = getBackendMode();
      if (mode === "supabase") {
        callCloudRpc("brisa_update_my_favorites", {
          p_favorites: next
        }).catch(() => {});
      } else if (mode === "local-server") {
        fetch("/api/accounts/favorites", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ phone: state.currentAccount.phone, favorites: next })
        }).catch(() => {});
      }
    } else {
      localStorage.setItem(GUEST_FAV_KEY, JSON.stringify(next));
    }

    notify("brisa:favorites-changed");
    return !exists;
  }

  // ---- Cart ----
  function getCart() {
    try {
      const parsed = JSON.parse(localStorage.getItem(CART_KEY) || "[]");
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function saveCart(items, silent) {
    localStorage.setItem(CART_KEY, JSON.stringify(items));
    if (!silent) notify("brisa:cart-changed");
  }

  function addToCart(item, silent) {
    const cart = getCart();
    const signature =
      item.signature || `${item.productId}::${item.size || ""}::${(item.details || []).join("|")}`;
    const qty = Math.max(1, Number(item.qty || 1));
    const existing = cart.find((e) => e.signature === signature);

    if (existing) {
      existing.qty += qty;
    } else {
      cart.push({
        uid: "it_" + Date.now() + "_" + Math.random().toString(36).slice(2, 7),
        signature,
        productId: item.productId || "custom",
        name: item.name,
        subtitle: item.subtitle || "",
        size: item.size || "",
        image: item.image || "assets/images/hero-acai.jpg",
        tileBg: item.tileBg || "#F7F2F7",
        unitPrice: Number(item.unitPrice || 0),
        qty,
        details: Array.isArray(item.details) ? item.details : [],
        isAdvanceOrder: Boolean(item.isAdvanceOrder)
      });
    }
    saveCart(cart, silent);
  }

  function updateCartQty(uid, delta) {
    const cart = getCart();
    const idx = cart.findIndex((i) => i.uid === uid);
    if (idx === -1) return;
    cart[idx].qty += delta;
    if (cart[idx].qty <= 0) cart.splice(idx, 1);
    saveCart(cart);
  }

  function removeFromCart(uid) {
    saveCart(getCart().filter((i) => i.uid !== uid));
  }

  function clearCart(silent) {
    saveCart([], silent);
  }

  function getCartTotals() {
    const cart = getCart();
    return {
      count: cart.reduce((acc, i) => acc + i.qty, 0),
      subtotal: cart.reduce((acc, i) => acc + i.unitPrice * i.qty, 0)
    };
  }

  // ---- WhatsApp Formatter ----
  function buildWhatsAppOrderMessage(order) {
    const lines = [
      `☀️ *PEDIDO #${order.id} — ${window.BRISA_DATA.STORE.name.toUpperCase()}*`,
      `_${window.BRISA_DATA.STORE.slogan}_`,
      ``,
      `👤 *Cliente:* ${order.customerName}`,
      `📱 *Telefone:* ${formatPhone(order.phone)}`,
      `🕒 *Data:* ${formatDateTime(order.createdAt)}`,
      ``,
      `🛒 *ITENS DO PEDIDO:*`
    ];

    (order.items || []).forEach((item, idx) => {
      lines.push(`*${idx + 1}. ${item.qty}x ${item.name}* — ${money(item.unitPrice * item.qty)}`);
      if (item.details && item.details.length) {
        item.details.forEach((d) => lines.push(`   • ${d}`));
      }
      if (item.isAdvanceOrder) {
        lines.push(`   ⚠️ _Base alternativa sob encomenda (1 dia de antecedência)_`);
      }
    });

    lines.push(``);
    lines.push(`💰 *Subtotal dos produtos:* ${money(order.subtotal)}`);
    lines.push(`📦 *Modalidade:* ${order.mode === "delivery" ? "Delivery (Entrega)" : "Retirada no Local"}`);

    if (order.mode === "delivery") {
      lines.push(`📍 *Endereço:* ${order.address}`);
      if (order.neighborhood) lines.push(`🏘️ *Bairro:* ${order.neighborhood}`);
      if (order.reference) lines.push(`🧭 *Referência:* ${order.reference}`);
      lines.push(`🛵 _Taxa de entrega a confirmar no atendimento._`);
    }

    lines.push(`💳 *Pagamento:* ${order.payment}`);
    if (order.payment === "Dinheiro" && order.changeFor) {
      lines.push(`💵 *Troco para:* ${order.changeFor}`);
    }
    if (order.notes) {
      lines.push(`📝 *Observações:* ${order.notes}`);
    }

    return lines.join("\n");
  }

  function getWhatsAppUrl(order) {
    const text = buildWhatsAppOrderMessage(order);
    return `https://wa.me/${window.BRISA_DATA.STORE.whatsapp}?text=${encodeURIComponent(text)}`;
  }

  return {
    money,
    escapeHtml,
    normalizePhone,
    formatPhone,
    getInitials,
    firstName,
    formatDateTime,
    formatDateShort,
    getBackendMode,
    callCloudRpc,
    startPhoneOtp,
    completePhoneOtp,
    completeAdminPhoneOtp,
    hasSupabaseSession: () => Boolean(readAuthSession()?.access_token),
    broadcastOrderSync,
    onOrderSyncSignal,
    refreshOrdersSilent,
    initSession,
    registerOrUpdateAccount,
    loginByPhone,
    logout,
    getCurrentAccount,
    getOrders,
    isApiEnabled,
    createOrder,
    updateOrderStatus,
    reorderItems,
    getFavorites,
    isFavorite,
    toggleFavorite,
    getCart,
    addToCart,
    updateCartQty,
    removeFromCart,
    clearCart,
    getCartTotals,
    buildWhatsAppOrderMessage,
    getWhatsAppUrl
  };
})();
