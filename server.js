/**
 * Brisa do Sol Açaí — Servidor Web App Local (Zero Dependências)
 * Persiste contas (nome + telefone + endereço) e pedidos em data/db.json.
 * Uso: node server.js
 */
const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const PORT = Number(process.env.PORT || 4180);
const ROOT = __dirname;
const DATA_DIR = path.join(ROOT, "data");
const DB_PATH = path.join(DATA_DIR, "db.json");
const ADMIN_SESSION_TTL = 8 * 60 * 60 * 1000;
const adminSessions = new Map();
const adminLoginAttempts = new Map();

function hashPin(pin, salt = crypto.randomBytes(16).toString("hex")) {
  return { salt, hash: crypto.scryptSync(String(pin), salt, 64).toString("hex") };
}
function safeEqual(a, b) {
  const left = Buffer.from(String(a));
  const right = Buffer.from(String(b));
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}
function verifyAdminPin(db, candidate) {
  if (db.adminPinHash && db.adminPinHash.salt && db.adminPinHash.hash) {
    const actual = crypto.scryptSync(String(candidate), db.adminPinHash.salt, 64).toString("hex");
    return safeEqual(actual, db.adminPinHash.hash);
  }
  if (!safeEqual(candidate, db.adminPin || "142230")) return false;
  db.adminPinHash = hashPin(candidate);
  delete db.adminPin;
  writeDb(db);
  return true;
}
function issueAdminSession() {
  const token = crypto.randomBytes(32).toString("hex");
  adminSessions.set(token, Date.now() + ADMIN_SESSION_TTL);
  return token;
}
function hasAdminSession(req) {
  const token = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  const expiresAt = adminSessions.get(token);
  if (!token || !expiresAt || expiresAt < Date.now()) {
    if (token) adminSessions.delete(token);
    return false;
  }
  adminSessions.set(token, Date.now() + ADMIN_SESSION_TTL);
  return true;
}
function requireAdmin(req, res) {
  if (hasAdminSession(req)) return true;
  sendJson(res, 401, { error: "Sessão administrativa expirada. Entre novamente." });
  return false;
}

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".mp4": "video/mp4"
};

function ensureDb() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(DB_PATH)) {
    fs.writeFileSync(
      DB_PATH,
      JSON.stringify(
        { nextOrderSeq: 1001, adminPin: "142230", adminPinHash: null, accounts: {}, orders: [], expenses: [], supplyCosts: {} },
        null,
        2
      ),
      "utf-8"
    );
  }
}

function readDb() {
  ensureDb();
  try {
    const parsed = JSON.parse(fs.readFileSync(DB_PATH, "utf-8"));
    let adminPinHash = parsed.adminPinHash && typeof parsed.adminPinHash === "object" ? parsed.adminPinHash : null;
    // Migra o hash do PIN antigo padrão 1234 para o novo padrão 142230, sem alterar PINs personalizados.
    if (adminPinHash?.salt && adminPinHash?.hash) {
      const legacyHash = crypto.scryptSync("1234", adminPinHash.salt, 64).toString("hex");
      if (safeEqual(legacyHash, adminPinHash.hash)) adminPinHash = hashPin("142230");
    }
    const db = {
      nextOrderSeq: Number(parsed.nextOrderSeq || 1001),
      adminPin: parsed.adminPin === "1234" ? "142230" : (parsed.adminPin ? String(parsed.adminPin) : ""),
      adminPinHash,
      accounts: parsed.accounts || {},
      orders: Array.isArray(parsed.orders) ? parsed.orders : [],
      expenses: Array.isArray(parsed.expenses) ? parsed.expenses : [],
      supplyCosts: parsed.supplyCosts && typeof parsed.supplyCosts === "object" ? parsed.supplyCosts : {}
    };
    if (adminPinHash !== parsed.adminPinHash) writeDb(db);
    return db;
  } catch {
    return { nextOrderSeq: 1001, adminPin: "142230", accounts: {}, orders: [], expenses: [], supplyCosts: {} };
  }
}

function writeDb(db) {
  ensureDb();
  fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2), "utf-8");
}

function normalizePhone(raw) {
  return String(raw || "").replace(/\D/g, "").slice(0, 11);
}

function sendJson(res, status, data) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  res.end(JSON.stringify(data));
}

function parseBody(req) {
  return new Promise((resolve, reject) => {
    let raw = "";
    req.on("data", (chunk) => {
      raw += chunk;
      if (raw.length > 1e6) req.destroy();
    });
    req.on("end", () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch (err) {
        reject(err);
      }
    });
    req.on("error", reject);
  });
}

const server = http.createServer(async (req, res) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  const parsedUrl = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
  const pathname = parsedUrl.pathname;

  // Sinaliza ao frontend que a API real está ativa (sem gerar 404 em modo estático)
  if (pathname === "/js/api-config.js") {
    res.writeHead(200, { "Content-Type": "application/javascript; charset=utf-8", "Cache-Control": "no-store" });
    res.end("window.__BRISA_API__ = true;\n");
    return;
  }

  // API: Cadastrar ou atualizar conta por telefone
  if (pathname === "/api/accounts/register" && req.method === "POST") {
    try {
      const body = await parseBody(req);
      const phone = normalizePhone(body.phone);
      const name = String(body.name || "").trim();
      if (!name || phone.length < 10) {
        return sendJson(res, 400, { error: "Informe um nome válido e telefone com DDD (10 ou 11 dígitos)." });
      }

      const db = readDb();
      const existing = db.accounts[phone];
      const now = new Date().toISOString();

      const account = {
        phone,
        name,
        address: body.address !== undefined ? String(body.address || "").trim() : existing?.address || "",
        neighborhood: body.neighborhood !== undefined ? String(body.neighborhood || "").trim() : existing?.neighborhood || "",
        reference: body.reference !== undefined ? String(body.reference || "").trim() : existing?.reference || "",
        favorites: Array.isArray(body.favorites) ? body.favorites : existing?.favorites || [],
        createdAt: existing?.createdAt || now,
        updatedAt: now
      };

      db.accounts[phone] = account;
      writeDb(db);
      const orders = db.orders.filter((o) => o.phone === phone);
      return sendJson(res, 200, { account, orders, isExisting: Boolean(existing) });
    } catch {
      return sendJson(res, 400, { error: "Dados inválidos." });
    }
  }

  // API: Buscar conta e pedidos pelo telefone
  if (pathname.startsWith("/api/accounts/") && req.method === "GET") {
    const phone = normalizePhone(decodeURIComponent(pathname.replace("/api/accounts/", "")));
    if (phone.length < 10) return sendJson(res, 400, { error: "Telefone inválido." });
    const db = readDb();
    const account = db.accounts[phone];
    if (!account) return sendJson(res, 404, { error: "Conta não encontrada para este telefone." });
    const orders = db.orders.filter((o) => o.phone === phone);
    return sendJson(res, 200, { account, orders });
  }

  // API: Atualizar favoritos da conta
  if (pathname === "/api/accounts/favorites" && req.method === "POST") {
    try {
      const body = await parseBody(req);
      const phone = normalizePhone(body.phone);
      const db = readDb();
      if (!db.accounts[phone]) return sendJson(res, 404, { error: "Conta não encontrada." });
      db.accounts[phone].favorites = Array.isArray(body.favorites) ? body.favorites : [];
      db.accounts[phone].updatedAt = new Date().toISOString();
      writeDb(db);
      return sendJson(res, 200, { favorites: db.accounts[phone].favorites });
    } catch {
      return sendJson(res, 400, { error: "Dados inválidos." });
    }
  }

  // API: Registrar novo pedido vinculado à conta
  if (pathname === "/api/orders" && req.method === "POST") {
    try {
      const body = await parseBody(req);
      const phone = normalizePhone(body.phone);
      const name = String(body.customerName || "").trim();
      const items = Array.isArray(body.items) ? body.items : [];
      if (!name || phone.length < 10 || items.length === 0) {
        return sendJson(res, 400, { error: "Nome, telefone e ao menos 1 item são obrigatórios." });
      }

      const db = readDb();
      const now = new Date().toISOString();

      // Garante conta cadastrada automaticamente
      const prev = db.accounts[phone];
      db.accounts[phone] = {
        phone,
        name,
        address: body.saveAddress && body.address ? String(body.address).trim() : prev?.address || "",
        neighborhood: body.saveAddress && body.neighborhood ? String(body.neighborhood).trim() : prev?.neighborhood || "",
        reference: body.saveAddress && body.reference ? String(body.reference).trim() : prev?.reference || "",
        favorites: prev?.favorites || [],
        createdAt: prev?.createdAt || now,
        updatedAt: now
      };

      const orderCode = `BS-${db.nextOrderSeq++}`;
      const order = {
        id: orderCode,
        phone,
        customerName: name,
        mode: body.mode === "retirada" ? "retirada" : "delivery",
        address: String(body.address || "").trim(),
        neighborhood: String(body.neighborhood || "").trim(),
        reference: String(body.reference || "").trim(),
        payment: String(body.payment || "Pix"),
        changeFor: String(body.changeFor || "").trim(),
        notes: String(body.notes || "").trim(),
        items,
        subtotal: Number(body.subtotal || 0),
        status: "enviado",
        createdAt: now
      };

      db.orders.unshift(order);
      writeDb(db);

      const userOrders = db.orders.filter((o) => o.phone === phone);
      return sendJson(res, 201, { order, account: db.accounts[phone], orders: userOrders });
    } catch {
      return sendJson(res, 400, { error: "Erro ao registrar pedido." });
    }
  }

  // API: Atualizar status do pedido (cliente ou lojista)
  if (pathname.startsWith("/api/orders/") && req.method === "PATCH") {
    try {
      const orderId = decodeURIComponent(pathname.replace("/api/orders/", ""));
      const body = await parseBody(req);
      const db = readDb();
      const order = db.orders.find((o) => o.id === orderId);
      if (!order) return sendJson(res, 404, { error: "Pedido não encontrado." });
      const isAdmin = hasAdminSession(req);
      if (!isAdmin && !(body.status === "concluido" && normalizePhone(body.phone) === order.phone)) {
        return sendJson(res, 403, { error: "Você não tem permissão para alterar este pedido." });
      }
      const allowed = isAdmin ? ["enviado", "preparando", "saiu", "concluido", "cancelado"] : ["concluido"];
      if (allowed.includes(body.status)) {
        order.status = body.status;
        order.updatedAt = new Date().toISOString();
      }
      writeDb(db);
      return sendJson(res, 200, { order });
    } catch {
      return sendJson(res, 400, { error: "Dados inválidos." });
    }
  }

  // API: Excluir pedido (lojista)
  if (pathname.startsWith("/api/orders/") && req.method === "DELETE") {
    if (!requireAdmin(req, res)) return;
    const orderId = decodeURIComponent(pathname.replace("/api/orders/", ""));
    const db = readDb();
    const before = db.orders.length;
    db.orders = db.orders.filter((o) => o.id !== orderId);
    if (db.orders.length === before) return sendJson(res, 404, { error: "Pedido não encontrado." });
    writeDb(db);
    return sendJson(res, 200, { ok: true, id: orderId });
  }

  // Login administrativo com limite de tentativas e sessão temporária.
  if (pathname === "/api/admin/login" && req.method === "POST") {
    const ip = req.socket.remoteAddress || "local";
    const attempt = adminLoginAttempts.get(ip) || { count: 0, until: 0 };
    if (attempt.until > Date.now()) return sendJson(res, 429, { error: "Muitas tentativas. Aguarde 15 minutos." });
    try {
      const body = await parseBody(req);
      const db = readDb();
      if (!verifyAdminPin(db, String(body.pin || ""))) {
        attempt.count += 1;
        if (attempt.count >= 5) { attempt.count = 0; attempt.until = Date.now() + 15 * 60 * 1000; }
        adminLoginAttempts.set(ip, attempt);
        return sendJson(res, 401, { error: "PIN do lojista incorreto." });
      }
      adminLoginAttempts.delete(ip);
      return sendJson(res, 200, { token: issueAdminSession(), expiresIn: ADMIN_SESSION_TTL });
    } catch { return sendJson(res, 400, { error: "Não foi possível validar o acesso." }); }
  }

  // API Lojista: consultar painel com sessão válida.
  if (pathname === "/api/admin/overview" && req.method === "GET") {
    if (!requireAdmin(req, res)) return;
    const db = readDb();
    return sendJson(res, 200, {
      orders: db.orders,
      accounts: Object.values(db.accounts),
      nextOrderSeq: db.nextOrderSeq
    });
  }

  // API Lojista: Alterar PIN
  if (pathname === "/api/admin/pin" && req.method === "POST") {
    try {
      const body = await parseBody(req);
      if (!requireAdmin(req, res)) return;
      const db = readDb();
      if (!verifyAdminPin(db, String(body.currentPin || ""))) {
        return sendJson(res, 401, { error: "PIN atual incorreto." });
      }
      const nextPin = String(body.newPin || "").trim();
      if (!/^\d{6,12}$/.test(nextPin)) {
        return sendJson(res, 400, { error: "Use um PIN numérico de 6 a 12 dígitos." });
      }
      db.adminPinHash = hashPin(nextPin);
      delete db.adminPin;
      writeDb(db);
      return sendJson(res, 200, { ok: true });
    } catch {
      return sendJson(res, 400, { error: "Dados inválidos." });
    }
  }

  // API Lojista (Finanças): Listar despesas de insumos e custos customizados
  if (pathname === "/api/admin/finance" && req.method === "GET") {
    if (!requireAdmin(req, res)) return;
    const db = readDb();
    return sendJson(res, 200, {
      expenses: db.expenses,
      supplyCosts: db.supplyCosts
    });
  }

  // API Lojista (Finanças): Cadastrar ou atualizar uma despesa de compra
  if (pathname === "/api/admin/expenses" && req.method === "POST") {
    try {
      const body = await parseBody(req);
      if (!requireAdmin(req, res)) return;
      const db = readDb();
      const exp = body.expense || {};
      const itemName = String(exp.itemName || "").trim();
      const totalCost = Number(exp.totalCost || 0);
      if (!itemName || !isFinite(totalCost) || totalCost <= 0) {
        return sendJson(res, 400, { error: "Informe o nome do produto e um valor total válido." });
      }
      const now = new Date().toISOString();
      const record = {
        id: exp.id ? String(exp.id) : `EXP-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        date: String(exp.date || now.slice(0, 10)).slice(0, 10),
        category: String(exp.category || "operacional"),
        supplyId: String(exp.supplyId || ""),
        itemName,
        qty: Math.max(0.01, Number(exp.qty || 1)),
        unit: String(exp.unit || "un").trim(),
        unitPrice: Number(exp.unitPrice || totalCost),
        totalCost: Number(totalCost.toFixed(2)),
        supplier: String(exp.supplier || "").trim(),
        payment: String(exp.payment || "Pix").trim(),
        notes: String(exp.notes || "").trim(),
        createdAt: exp.createdAt || now,
        updatedAt: now
      };
      const idx = db.expenses.findIndex((e) => e.id === record.id);
      if (idx !== -1) {
        db.expenses[idx] = record;
      } else {
        db.expenses.unshift(record);
      }
      db.expenses.sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")) || String(b.createdAt || "").localeCompare(String(a.createdAt || "")));
      writeDb(db);
      return sendJson(res, 200, { ok: true, expense: record, expenses: db.expenses });
    } catch {
      return sendJson(res, 400, { error: "Erro ao salvar despesa." });
    }
  }

  // API Lojista (Finanças): Excluir uma despesa de compra
  if (pathname.startsWith("/api/admin/expenses/") && req.method === "DELETE") {
    const expId = decodeURIComponent(pathname.replace("/api/admin/expenses/", ""));
    if (!requireAdmin(req, res)) return;
    const db = readDb();
    db.expenses = db.expenses.filter((e) => e.id !== expId);
    writeDb(db);
    return sendJson(res, 200, { ok: true, id: expId, expenses: db.expenses });
  }

  // API Lojista (Finanças): Salvar tabela customizada de custos/rendimentos de insumos
  if (pathname === "/api/admin/supply-costs" && req.method === "PUT") {
    try {
      const body = await parseBody(req);
      if (!requireAdmin(req, res)) return;
      const db = readDb();
      db.supplyCosts = body.supplyCosts && typeof body.supplyCosts === "object" ? body.supplyCosts : {};
      writeDb(db);
      return sendJson(res, 200, { ok: true, supplyCosts: db.supplyCosts });
    } catch {
      return sendJson(res, 400, { error: "Erro ao salvar custos de insumos." });
    }
  }

  // Arquivos estáticos
  let filePath = path.resolve(ROOT, "." + (pathname === "/" ? "/index.html" : pathname));
  if (filePath !== ROOT && !filePath.startsWith(ROOT + path.sep)) {
    res.writeHead(403);
    res.end("Forbidden");
    return;
  }
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    filePath = path.join(ROOT, "index.html");
  }
  const ext = path.extname(filePath).toLowerCase();
  res.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream" });
  fs.createReadStream(filePath).pipe(res);
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`Brisa do Sol Web App ativo em http://127.0.0.1:${PORT}`);
});
