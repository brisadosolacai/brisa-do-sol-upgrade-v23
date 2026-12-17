/**
 * Brisa do Sol Açaí — Controlador SPA do Aplicativo Web
 * Rotas: #inicio, #cardapio, #montar, #premium, #carrinho, #pedidos, #conta
 */
(function () {
  const D = window.BRISA_DATA;
  const S = window.BRISA_STORAGE;

  const mainEl = document.getElementById("appMain");
  let toastTimer = null;
  let pendingExtraCb = null;
  let deferredInstallPrompt = null;

  // Estados persistentes em memória entre renderizações de cada aba
  const ui = {
    catalog: { category: "todos", search: "", sort: "featured" },
    builder: {
      line: "supremo",
      sizeKey: "300",
      qty: 1,
      cremes: ["Açaí"],
      cobertura: [],
      acomp: [],
      frutas: [],
      shakeFlavor: "Morango",
      withChantilly: true
    },
    premium: {
      cupId: D.PREMIUM_CUPS[0].id,
      cremes: ["Açaí"],
      frutas: [],
      acomp: [],
      extraRecheios: [],
      qty: 1
    },
    cartMode: "delivery",
    ordersFilter: "todos"
  };

  function isStandalonePwa() {
    return (
      window.matchMedia?.("(display-mode: standalone)")?.matches ||
      window.navigator.standalone === true
    );
  }

  function openInstallAppModal() {
    const modal = document.getElementById("installAppModal");
    const body = document.getElementById("installAppModalBody");
    if (!modal || !body) return;
    const ua = navigator.userAgent || "";
    const isIos = /iPhone|iPad|iPod/i.test(ua);
    const isAndroid = /Android/i.test(ua);

    if (isStandalonePwa()) {
      body.innerHTML = `
        <div class="install-guide-box" style="text-align:center;">
          <p style="font-size:1.05rem;font-weight:800;color:var(--green);margin-bottom:6px;">✅ Aplicativo já instalado!</p>
          <p style="font-size:0.88rem;color:var(--text-body);">Você já está usando o aplicativo da <strong>Brisa do Sol Açaí</strong> direto na tela inicial do seu celular.</p>
        </div>
      `;
    } else if (isIos) {
      body.innerHTML = `
        <div class="install-guide-box">
          <strong>📱 Como baixar no iPhone / iPad (Safari):</strong>
          <ol class="install-steps-ol">
            <li>Toque no botão <strong>Compartilhar</strong> (ícone de quadrado com seta para cima <strong>⬆️</strong>) na barra inferior do Safari.</li>
            <li>Role a lista para baixo e toque em <strong>"Adicionar à Tela de Início" ➕</strong>.</li>
            <li>Toque em <strong>"Adicionar"</strong> no canto superior direito — pronto! O ícone da <strong>Brisa do Sol</strong> já fica no seu celular.</li>
          </ol>
        </div>
      `;
    } else if (isAndroid) {
      body.innerHTML = `
        <div class="install-guide-box">
          <strong>🤖 Como baixar no Android (Chrome):</strong>
          <ol class="install-steps-ol">
            <li>Toque nos <strong>3 pontinhos (⋮)</strong> no canto superior direito do navegador.</li>
            <li>Toque em <strong>"Instalar aplicativo"</strong> ou <strong>"Adicionar à tela inicial"</strong>.</li>
            <li>Confirme em <strong>"Instalar"</strong> — pronto! O app da <strong>Brisa do Sol Açaí</strong> aparecerá junto com seus outros aplicativos.</li>
          </ol>
        </div>
      `;
    } else {
      body.innerHTML = `
        <div class="install-guide-box">
          <strong>💻 Como instalar no Computador ou Celular:</strong>
          <ol class="install-steps-ol">
            <li><strong>No Chrome / Edge (PC):</strong> clique no ícone de instalação (<strong>⊕</strong>) na barra de endereço ao lado da estrela de favoritos e clique em <strong>Instalar</strong>.</li>
            <li><strong>No Android:</strong> abra este link no Chrome → menu <strong>(⋮)</strong> → <strong>Instalar aplicativo</strong>.</li>
            <li><strong>No iPhone:</strong> abra no Safari → botão <strong>Compartilhar (⬆️)</strong> → <strong>Adicionar à Tela de Início</strong>.</li>
          </ol>
        </div>
      `;
    }

    modal.classList.remove("hidden");
    document.body.classList.add("no-scroll");
  }

  function closeInstallAppModal() {
    document.getElementById("installAppModal")?.classList.add("hidden");
    document.body.classList.remove("no-scroll");
  }

  async function triggerInstallApp() {
    if (deferredInstallPrompt) {
      try {
        deferredInstallPrompt.prompt();
        const choice = await deferredInstallPrompt.userChoice;
        if (choice && choice.outcome === "accepted") {
          showToast("App Brisa do Sol Açaí instalado no seu celular!");
          deferredInstallPrompt = null;
          updateInstallButtonsVisibility();
        }
        return;
      } catch {}
    }
    openInstallAppModal();
  }

  function updateInstallButtonsVisibility() {
    const installed = isStandalonePwa();
    const topBtn = document.getElementById("topInstallAppBtn");
    if (topBtn) topBtn.classList.toggle("hidden", installed);
    const homeBanner = document.getElementById("homeInstallBanner");
    if (homeBanner) homeBanner.classList.toggle("hidden", installed);
  }

  // =========================================================================
  // Utilidades UI: Toast, Máscara de Telefone, Modais e Drawer
  // =========================================================================
  function showToast(msg) {
    const el = document.getElementById("brisaToast");
    if (!el) return;
    el.innerHTML = `<span class="toast-dot">✓</span><span>${S.escapeHtml(msg)}</span>`;
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("show"), 2800);
  }

  function attachPhoneMask(input) {
    if (!input || input.dataset.masked) return;
    input.dataset.masked = "1";
    input.addEventListener("input", () => {
      input.value = S.formatPhone(input.value);
    });
  }

  function navigate(hash) {
    if (window.location.hash === hash) {
      renderCurrentRoute();
    } else {
      window.location.hash = hash;
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function parseRoute() {
    const raw = (window.location.hash || "#inicio").replace(/^#/, "");
    const parts = raw.split("/").filter(Boolean);
    return { view: parts[0] || "inicio", p1: parts[1] || "", p2: parts[2] || "" };
  }

  // ---- Top Bar & Account Dropdown ----
  function syncChrome() {
    const account = S.getCurrentAccount();
    const orders = S.getOrders();
    const { count } = S.getCartTotals();
    const { view } = parseRoute();

    // Active nav highlight (desktop & mobile bottom nav)
    document.querySelectorAll("[data-nav]").forEach((el) => {
      el.classList.toggle("active", el.dataset.nav === view);
    });

    // Cart badge
    const topBadge = document.getElementById("topCartBadge");
    if (topBadge) {
      topBadge.textContent = count;
      topBadge.classList.toggle("has-items", count > 0);
    }

    // Orders badges
    const navOrdersCount = document.getElementById("navOrdersCount");
    const mobileOrdersBadge = document.getElementById("mobileOrdersBadge");
    if (navOrdersCount) {
      navOrdersCount.textContent = orders.length;
      navOrdersCount.classList.toggle("hidden", orders.length === 0);
    }
    if (mobileOrdersBadge) {
      mobileOrdersBadge.textContent = orders.length;
      mobileOrdersBadge.classList.toggle("hidden", orders.length === 0);
    }

    // Account trigger & dropdown
    const trigger = document.getElementById("accountTriggerBtn");
    const dropdown = document.getElementById("accountDropdown");
    const mobileAccountLabel = document.getElementById("mobileAccountLabel");

    if (account) {
      trigger.className = "account-pill-btn";
      trigger.innerHTML = `
        <span class="avatar-dot">${S.escapeHtml(S.getInitials(account.name))}</span>
        <span>${S.escapeHtml(S.firstName(account.name))}</span>
      `;
      if (mobileAccountLabel) mobileAccountLabel.textContent = S.firstName(account.name);

      dropdown.innerHTML = `
        <div class="account-dd-head">
          <strong>${S.escapeHtml(account.name)}</strong>
          <span>${S.escapeHtml(S.formatPhone(account.phone))}</span>
        </div>
        <button type="button" class="account-dd-btn" data-dd-go="#conta">
          <span>Minha Conta</span><span>›</span>
        </button>
        <button type="button" class="account-dd-btn" data-dd-go="#pedidos">
          <span>Meus Pedidos</span><span class="nav-order-pill">${orders.length}</span>
        </button>
        <button type="button" class="account-dd-btn" data-dd-go="#carrinho">
          <span>Carrinho</span><span>${count}</span>
        </button>
        <button type="button" class="account-dd-btn logout" id="ddLogoutBtn">
          <span>Sair da conta</span><span>⎋</span>
        </button>
      `;

      dropdown.querySelectorAll("[data-dd-go]").forEach((btn) => {
        btn.addEventListener("click", () => {
          dropdown.classList.remove("open");
          navigate(btn.dataset.ddGo);
        });
      });

      const logoutBtn = document.getElementById("ddLogoutBtn");
      if (logoutBtn) {
        logoutBtn.addEventListener("click", () => {
          dropdown.classList.remove("open");
          S.logout();
          showToast("Você saiu da conta.");
          renderCurrentRoute();
        });
      }
    } else {
      trigger.className = "account-pill-btn guest";
      trigger.innerHTML = `<span class="guest-full">Entrar / Cadastrar</span><span class="guest-short">Entrar</span>`;
      dropdown.classList.remove("open");
      dropdown.innerHTML = "";
      if (mobileAccountLabel) mobileAccountLabel.textContent = "Conta";
    }

    renderCartDrawer();
  }

  // ---- Floating Cart Drawer ----
  function openCartDrawer() {
    renderCartDrawer();
    document.getElementById("floatingCartDrawer").classList.add("open");
    document.getElementById("floatingBackdrop").classList.add("open");
    document.body.classList.add("no-scroll");
  }

  function closeCartDrawer() {
    document.getElementById("floatingCartDrawer").classList.remove("open");
    document.getElementById("floatingBackdrop").classList.remove("open");
    document.body.classList.remove("no-scroll");
  }

  function renderCartDrawer() {
    const body = document.getElementById("drawerBody");
    const footer = document.getElementById("drawerFooter");
    const countLabel = document.getElementById("drawerCountLabel");
    const subEl = document.getElementById("drawerSubtotal");
    const cart = S.getCart();
    const { count, subtotal } = S.getCartTotals();

    countLabel.textContent = `${count} ${count === 1 ? "item" : "itens"}`;

    if (!cart.length) {
      footer.classList.add("hidden");
      body.innerHTML = `
        <div class="empty-state-box" style="margin-top:20px;">
          <h3>Sacola vazia</h3>
          <p>Escolha um Copo Trufado 400ml ou monte o seu Açaí do seu jeito.</p>
          <div style="display:flex;justify-content:center;gap:8px;flex-wrap:wrap;">
            <a href="#montar" class="btn btn-pink btn-sm" data-close-drawer>Montar Açaí</a>
            <a href="#premium" class="btn btn-purple-outline btn-sm" data-close-drawer>Linha Premium</a>
          </div>
        </div>
      `;
      body.querySelectorAll("[data-close-drawer]").forEach((a) => a.addEventListener("click", closeCartDrawer));
      return;
    }

    footer.classList.remove("hidden");
    subEl.textContent = S.money(subtotal);

    body.innerHTML = cart
      .map(
        (item) => `
      <div class="drawer-item">
        <div class="drawer-item-thumb" style="background:${S.escapeHtml(item.tileBg)}">
          <img src="${S.escapeHtml(item.image)}" alt="${S.escapeHtml(item.name)}">
        </div>
        <div style="flex:1;min-width:0;">
          <div style="display:flex;justify-content:space-between;gap:8px;">
            <strong style="font-size:0.9rem;">${S.escapeHtml(item.name)}</strong>
            <button type="button" style="border:none;background:none;font-size:1.2rem;color:var(--text-muted);" data-dr-rm="${S.escapeHtml(item.uid)}" aria-label="Remover">×</button>
          </div>
          ${item.details.length ? `<p style="font-size:0.76rem;color:var(--text-muted);margin:3px 0 8px;">${S.escapeHtml(item.details.slice(0, 2).join(" • "))}</p>` : ""}
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <div class="qty-pill qty-pill-sm">
              <button type="button" data-dr-qty="${S.escapeHtml(item.uid)}" data-d="-1">−</button>
              <span>${item.qty}</span>
              <button type="button" data-dr-qty="${S.escapeHtml(item.uid)}" data-d="1">+</button>
            </div>
            <strong style="color:var(--pink);font-size:0.94rem;">${S.money(item.unitPrice * item.qty)}</strong>
          </div>
        </div>
      </div>
    `
      )
      .join("");

    body.querySelectorAll("[data-dr-qty]").forEach((btn) => {
      btn.addEventListener("click", () => S.updateCartQty(btn.dataset.drQty, Number(btn.dataset.d)));
    });
    body.querySelectorAll("[data-dr-rm]").forEach((btn) => {
      btn.addEventListener("click", () => S.removeFromCart(btn.dataset.drRm));
    });
  }

  // ---- Auth Modal (Cadastro / Login) ----
  function openAuthModal(defaultTab = "register") {
    const modal = document.getElementById("authModal");
    modal.classList.remove("hidden");
    document.body.classList.add("no-scroll");
    switchAuthTab(defaultTab);
    document.getElementById("authModalError").classList.add("hidden");
  }

  function closeAuthModal() {
    document.getElementById("authModal").classList.add("hidden");
    document.body.classList.remove("no-scroll");
  }

  function switchAuthTab(tab) {
    document.querySelectorAll("[data-auth-tab]").forEach((b) => {
      b.classList.toggle("active", b.dataset.authTab === tab);
    });
    document.getElementById("authRegisterForm").classList.toggle("hidden", tab !== "register");
    document.getElementById("authLoginForm").classList.toggle("hidden", tab !== "login");
    document.getElementById("authModalError").classList.add("hidden");
  }

  // ---- Receipt Modal ----
  function openReceiptModal(order, isNew) {
    const modal = document.getElementById("receiptModal");
    const title = document.getElementById("receiptTitle");
    const sub = document.getElementById("receiptSubtitle");
    const content = document.getElementById("receiptContent");

    title.textContent = isNew ? `Pedido #${order.id} Registrado!` : `Comprovante #${order.id}`;
    sub.textContent = isNew
      ? "Seu pedido já está salvo na sua conta. Clique abaixo para enviar no WhatsApp da loja."
      : `Registrado em ${S.formatDateTime(order.createdAt)}`;

    const waUrl = S.getWhatsAppUrl(order);

    content.innerHTML = `
      <div class="receipt-box">
        <div class="receipt-line"><span>Cliente:</span><strong>${S.escapeHtml(order.customerName)}</strong></div>
        <div class="receipt-line"><span>Telefone:</span><strong>${S.escapeHtml(S.formatPhone(order.phone))}</strong></div>
        <div class="receipt-line"><span>Modalidade:</span><strong>${order.mode === "delivery" ? "Delivery" : "Retirada no Local"}</strong></div>
        ${order.mode === "delivery" ? `<div class="receipt-line"><span>Endereço:</span><strong>${S.escapeHtml(order.address)}${order.neighborhood ? " - " + S.escapeHtml(order.neighborhood) : ""}</strong></div>` : ""}
        <div class="receipt-line"><span>Pagamento:</span><strong>${S.escapeHtml(order.payment)}</strong></div>
        <hr style="border:none;border-top:1px dashed #d3c6df;margin:10px 0;">
        ${order.items
          .map(
            (i) => `
          <div style="margin-bottom:8px;">
            <div class="receipt-line"><strong>${i.qty}x ${S.escapeHtml(i.name)}</strong><strong>${S.money(i.unitPrice * i.qty)}</strong></div>
            ${i.details.length ? `<div style="font-size:0.78rem;color:var(--text-muted);">${S.escapeHtml(i.details.join(" • "))}</div>` : ""}
          </div>
        `
          )
          .join("")}
        <hr style="border:none;border-top:1px dashed #d3c6df;margin:10px 0;">
        <div class="receipt-line" style="font-size:1.05rem;"><strong>Total dos produtos</strong><strong style="color:var(--pink);">${S.money(order.subtotal)}</strong></div>
      </div>

      <div style="display:flex;flex-direction:column;gap:10px;">
        <a href="${waUrl}" target="_blank" rel="noopener" class="btn btn-green btn-full">Enviar Pedido no WhatsApp →</a>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
          <button type="button" class="btn btn-soft btn-sm" id="receiptCopyBtn">Copiar Resumo</button>
          <button type="button" class="btn btn-purple-outline btn-sm" id="receiptOrdersBtn">Ver Meus Pedidos</button>
        </div>
      </div>
    `;

    document.getElementById("receiptCopyBtn").addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(S.buildWhatsAppOrderMessage(order));
        showToast("Resumo do pedido copiado!");
      } catch {
        showToast("Não foi possível copiar automaticamente.");
      }
    });

    document.getElementById("receiptOrdersBtn").addEventListener("click", () => {
      modal.classList.add("hidden");
      document.body.classList.remove("no-scroll");
      navigate("#pedidos");
    });

    modal.classList.remove("hidden");
    document.body.classList.add("no-scroll");
  }

  // ---- Extra (+ R$ 2,00) Confirmation Modal ----
  function openExtraModal(msg, onConfirm) {
    document.getElementById("extraModalMsg").textContent = msg;
    pendingExtraCb = onConfirm;
    document.getElementById("extraModal").classList.remove("hidden");
  }

  function closeExtraModal() {
    document.getElementById("extraModal").classList.add("hidden");
    pendingExtraCb = null;
  }

  // ---- Product Card Helper ----
  function renderProductCard(product) {
    const wished = S.isFavorite(product.id);
    return `
      <article class="product-card">
        <div class="product-thumb" style="background:${S.escapeHtml(product.tileBg)}">
          <button type="button" class="wishlist-btn ${wished ? "active" : ""}" data-fav-id="${S.escapeHtml(product.id)}" data-fav-name="${S.escapeHtml(product.name)}" aria-label="Favoritar ${S.escapeHtml(product.name)}">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="${wished ? "currentColor" : "none"}" stroke="currentColor" stroke-width="2"><path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/></svg>
          </button>
          ${product.badge ? `<span class="product-pill-badge">${S.escapeHtml(product.badge)}</span>` : ""}
          <a href="${S.escapeHtml(product.route)}">
            <img src="${S.escapeHtml(product.image)}" alt="${S.escapeHtml(product.name)}" loading="lazy">
          </a>
        </div>
        <div class="product-card-body">
          <div class="product-head-row">
            <h3><a href="${S.escapeHtml(product.route)}">${S.escapeHtml(product.name)}</a></h3>
            <span class="product-rating">★ ${S.escapeHtml(product.rating)}</span>
          </div>
          <p class="product-short-desc">${S.escapeHtml(product.shortDesc)}</p>
          <div class="product-foot-row">
            <div class="product-price-line">
              <span class="product-price">${S.money(product.price)}</span>
            </div>
            <button type="button" class="select-product-btn" data-select-route="${S.escapeHtml(product.route)}">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1"><circle cx="8" cy="21" r="1"/><circle cx="19" cy="21" r="1"/><path d="M2.05 2.05h2l2.66 12.42a2 2 0 0 0 2 1.58h9.78a2 2 0 0 0 1.95-1.57l1.65-7.43H5.12"/></svg>
              <span>Selecionar este produto</span>
            </button>
          </div>
        </div>
      </article>
    `;
  }

  function bindProductCards(scope) {
    scope.querySelectorAll("[data-fav-id]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const added = await S.toggleFavorite(btn.dataset.favId);
        btn.classList.toggle("active", added);
        const svg = btn.querySelector("svg");
        if (svg) svg.setAttribute("fill", added ? "currentColor" : "none");
        showToast(added ? `"${btn.dataset.favName}" salvo nos favoritos!` : `"${btn.dataset.favName}" removido dos favoritos.`);
      });
    });

    scope.querySelectorAll("[data-select-route]").forEach((btn) => {
      btn.addEventListener("click", () => {
        navigate(btn.dataset.selectRoute);
      });
    });
  }

  // =========================================================================
  // VIEW 1: INÍCIO (#inicio)
  // =========================================================================
  function renderHomeView() {
    const account = S.getCurrentAccount();
    const orders = S.getOrders();
    const lastOrder = orders[0] || null;
    const premiumItems = D.CATALOG.filter((p) => p.category === "premium");
    const bestSellers = ["supremo-300", "supremo-500", "garrafa-400", "milkshake-400"]
      .map((id) => D.CATALOG.find((p) => p.id === id))
      .filter(Boolean);

    mainEl.innerHTML = `
      <div class="app-view">
        <!-- Barra de boas-vindas da conta -->
        <div class="welcome-user-bar">
          <div class="container welcome-user-inner">
            ${
              account
                ? `
              <div class="welcome-left">
                <span class="avatar-dot" style="width:40px;height:40px;font-size:0.9rem;">${S.escapeHtml(S.getInitials(account.name))}</span>
                <div>
                  <strong>Olá, ${S.escapeHtml(S.firstName(account.name))}!</strong>
                  <span>${orders.length} ${orders.length === 1 ? "pedido registrado" : "pedidos registrados"} • ${S.escapeHtml(S.formatPhone(account.phone))}</span>
                </div>
              </div>
              <div class="welcome-actions">
                ${lastOrder ? `<button type="button" class="btn btn-pink btn-sm" id="homeRepeatLastBtn">🔁 Repetir último pedido (#${S.escapeHtml(lastOrder.id)})</button>` : ""}
                <a href="#pedidos" class="btn btn-soft btn-sm">Meus Pedidos</a>
                <a href="#conta" class="btn btn-purple-outline btn-sm">Minha Conta</a>
              </div>
            `
                : `
              <div class="welcome-left">
                <span class="avatar-dot" style="width:38px;height:38px;background:var(--purple-soft);color:var(--purple);">👤</span>
                <div>
                  <strong>Crie sua conta rápida em 10 segundos</strong>
                  <span>Cadastre nome e telefone para salvar seu endereço e registrar todos os seus pedidos.</span>
                </div>
              </div>
              <div class="welcome-actions">
                <button type="button" class="btn btn-pink btn-sm" id="homeOpenRegisterBtn">Criar Conta</button>
                <button type="button" class="btn btn-soft btn-sm" id="homeOpenLoginBtn">Já tenho conta</button>
              </div>
            `
            }
          </div>
        </div>

        <!-- Hero -->
        <section class="hero-banner">
          <div class="container hero-grid">
            <div>
              <div class="eyebrow-rule">Seu açaí, do seu jeito!</div>
              <h1 class="hero-title">Brisa <span>Supremo</span> &amp; Copos <span>Trufados</span></h1>
              <p class="hero-subtitle">
                <strong>Uma única linha, infinitas possibilidades!</strong> Monte seu <strong>Brisa Supremo</strong> (200/300/500 ml), peça <strong>Açaí na Garrafa</strong> (400/500 ml), <strong>Copo Trufado 400 ml</strong> ou <strong>Milk-Shake</strong> com Chantilly!
              </p>
              <div class="hero-cta-row">
                <a href="#montar/supremo/300" class="btn btn-purple btn-lg">Montar Brisa Supremo →</a>
                <a href="#cardapio" class="btn btn-pink btn-lg">Ver Cardápio</a>
              </div>
              <div class="hero-trust-strip">
                <div class="hero-stat"><strong>A partir de R$ 10,00</strong><span>Brisa Supremo 200/300/500ml</span></div>
                <div class="hero-stat"><strong>10 Cremes + 15 Acomp.</strong><span>Recheios, caldas e frutas</span></div>
                <div class="hero-stat"><strong>Pix &amp; WhatsApp</strong><span>(84) 99452-7534 • @brisadosolacai</span></div>
              </div>
            </div>
            <div class="hero-visual">
              <div class="hero-image-card">
                <img src="assets/images/hero-acai-splash.jpg" alt="Brisa Supremo — Brisa do Sol Açaí">
                <div class="hero-float-badge badge-top">
                  <span class="float-badge-icon">★</span>
                  <div><strong>Brisa Supremo</strong><span>200ml • 300ml • 500ml</span></div>
                </div>
              </div>
            </div>
          </div>
          <svg class="hero-wave" viewBox="0 0 1440 68" preserveAspectRatio="none" aria-hidden="true">
            <path fill="#FFFFFF" d="M0,44 C90,12 180,12 270,42 C360,68 450,68 540,42 C630,12 720,12 810,42 C900,68 990,68 1080,42 C1170,12 1260,12 1350,42 C1395,56 1420,60 1440,56 L1440,68 L0,68 Z"/>
          </svg>
        </section>

        <!-- Banner Baixar Aplicativo no Celular -->
        <section class="section-tight section-white ${isStandalonePwa() ? "hidden" : ""}" id="homeInstallBanner" style="padding-bottom:0;">
          <div class="container">
            <div class="pwa-download-banner">
              <div class="pwa-download-left">
                <img src="assets/images/icon-192.png" alt="Ícone App Brisa do Sol Açaí" class="pwa-banner-icon">
                <div>
                  <strong>📲 Baixe o App da Brisa do Sol no seu celular!</strong>
                  <p>Peça muito mais rápido direto da tela inicial — grátis, leve e sem ocupar memória (Android e iPhone).</p>
                </div>
              </div>
              <button type="button" class="btn btn-pink" id="homeInstallAppBtn">📲 Baixar App Grátis</button>
            </div>
          </div>
        </section>

        <!-- Categorias (4 Linhas Oficiais) -->
        <section class="section section-white">
          <div class="container">
            <div class="section-heading">
              <h2>Explore Nossas <span>Categorias</span></h2>
              <p>Brisa Supremo no pote térmico, Copos Trufados 400 ml, Açaí na Garrafa (400 e 500 ml) e Milk-Shake com Chantilly.</p>
            </div>
            <div class="categories-grid">
              ${D.CATEGORIES.map(
                (c) => `
                <a href="${c.route}" class="category-card">
                  <img src="${c.image}" alt="${c.shortName}" loading="lazy">
                  <div class="category-floating-bar">
                    <div><strong>${c.shortName}</strong><span>${c.tagline}</span></div>
                    <span class="category-arrow">→</span>
                  </div>
                </a>
              `
              ).join("")}
            </div>
          </div>
        </section>

        <!-- Resumo Geral dos Produtos e Valores -->
        <section class="section-tight section-pastel">
          <div class="container">
            <div class="section-heading" style="margin-bottom:24px;">
              <h2>Tabela de <span>Preços</span></h2>
              <p>Clique em qualquer produto para personalizar o seu pedido agora mesmo.</p>
            </div>
            <div class="price-summary-card">
              ${D.PRICE_SUMMARY.map(
                (row) => `
                <a href="${row.route}" class="price-summary-row">
                  <div class="ps-left">
                    <strong>${S.escapeHtml(row.product)}</strong>
                    <span class="ps-size">${S.escapeHtml(row.size)}</span>
                  </div>
                  <div class="ps-right">
                    <strong>${S.money(row.price)}</strong>
                    <span class="ps-go">Pedir →</span>
                  </div>
                </a>
              `
              ).join("")}
            </div>
          </div>
        </section>

        <!-- Linha Premium -->
        <section class="section section-white">
          <div class="container">
            <div class="section-heading">
              <h2>Linha Premium <span>Copo Trufado</span></h2>
              <p>Copo Trufado 400 ml por <strong>R$ 22,00</strong>: Trufado (recheio) + 2 Cremes + 1 Fruta + 1 Acompanhamento inclusos!</p>
            </div>
            <div class="products-grid-5" id="homePremiumGrid">
              ${premiumItems.map(renderProductCard).join("")}
            </div>
            <div style="text-align:center;margin-top:30px;">
              <a href="#premium" class="btn btn-purple">Montar meu Copo Trufado 400 ml →</a>
            </div>
          </div>
        </section>

        <!-- Banner Roxo Destaque -->
        <section class="promo-purple-band">
          <div class="container promo-grid">
            <div>
              <span class="promo-tag">✦ Seu açaí, do seu jeito!</span>
              <h2>Milk-Shake <span>400 ml</span> com <span>Chantilly</span>!</h2>
              <p>Servido no copo de 400 ml com tampa bolha por apenas <strong>R$ 17,00</strong>! Escolha entre <strong>todos os 10 cremes disponíveis</strong> ou Morango, Chocolate e Maltine — acompanha Chantilly!</p>
              <a href="#montar/milkshake/400" class="btn btn-pink btn-lg">Pedir Milk-Shake 400 ml →</a>
            </div>
            <div class="promo-image-frame">
              <img src="assets/images/milkshake.jpg" alt="Milk-Shake 400 ml com tampa bolha e chantilly" loading="lazy">
            </div>
          </div>
        </section>

        <!-- Mais Pedidos -->
        <section class="section section-white">
          <div class="container">
            <div class="section-heading">
              <h2>Mais <span>Pedidos</span> da Loja</h2>
              <p>Brisa Supremo, Açaí na Garrafa e Milk-Shake 400 ml — personalize tudo do seu jeito.</p>
            </div>
            <div class="products-grid-4" id="homeBestGrid">
              ${bestSellers.map(renderProductCard).join("")}
            </div>
          </div>
        </section>
      </div>
    `;

    bindProductCards(mainEl);

    const regBtn = document.getElementById("homeOpenRegisterBtn");
    const logBtn = document.getElementById("homeOpenLoginBtn");
    const repBtn = document.getElementById("homeRepeatLastBtn");
    const instBtn = document.getElementById("homeInstallAppBtn");
    if (regBtn) regBtn.addEventListener("click", () => openAuthModal("register"));
    if (logBtn) logBtn.addEventListener("click", () => openAuthModal("login"));
    if (instBtn) instBtn.addEventListener("click", triggerInstallApp);
    if (repBtn && lastOrder) {
      repBtn.addEventListener("click", () => {
        S.reorderItems(lastOrder.id);
        showToast(`Itens do pedido #${lastOrder.id} adicionados ao carrinho!`);
        navigate("#carrinho");
      });
    }
  }

  // =========================================================================
  // VIEW 2: CARDÁPIO (#cardapio)
  // =========================================================================
  function renderCatalogView(initialCat) {
    if (initialCat) {
      if (["tradicional", "gourmet"].includes(initialCat)) ui.catalog.category = "supremo";
      else if (initialCat === "especiais") ui.catalog.category = "garrafa";
      else if (["todos", "supremo", "premium", "garrafa", "milkshake"].includes(initialCat)) ui.catalog.category = initialCat;
    }

    const cats = [
      { id: "todos", label: `Todos (${D.CATALOG.length})` },
      { id: "supremo", label: "Brisa Supremo (3)" },
      { id: "premium", label: "Linha Premium (5)" },
      { id: "garrafa", label: "Açaí na Garrafa (2)" },
      { id: "milkshake", label: "Milk-Shake 400 ml (1)" }
    ];

    mainEl.innerHTML = `
      <div class="app-view">
        <section class="sub-banner">
          <div class="container">
            <h1>Nosso Cardápio</h1>
            <nav class="breadcrumb-pill"><a href="#inicio">Início</a><span class="sep">/</span><span>Cardápio</span></nav>
          </div>
        </section>
        <section class="section-tight section-white">
          <div class="container">
            <div class="shop-toolbar">
              <div class="pill-search">
                <input type="search" id="catSearchInput" value="${S.escapeHtml(ui.catalog.search)}" placeholder="Buscar no cardápio...">
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>
              </div>
              <span id="catResultsLabel" style="font-size:0.9rem;color:var(--text-muted);"></span>
              <select id="catSortSelect" class="sort-select" aria-label="Ordenar">
                <option value="featured" ${ui.catalog.sort === "featured" ? "selected" : ""}>Ordenação Padrão</option>
                <option value="price-asc" ${ui.catalog.sort === "price-asc" ? "selected" : ""}>Menor Preço</option>
                <option value="price-desc" ${ui.catalog.sort === "price-desc" ? "selected" : ""}>Maior Preço</option>
                <option value="name-asc" ${ui.catalog.sort === "name-asc" ? "selected" : ""}>Nome (A – Z)</option>
              </select>
            </div>

            <div class="filter-pills-row" id="catFilterPills">
              ${cats
                .map(
                  (c) => `<button type="button" class="filter-pill ${ui.catalog.category === c.id ? "active" : ""}" data-cat="${c.id}">${c.label}</button>`
                )
                .join("")}
            </div>

            <div class="products-grid-4" id="catProductsGrid"></div>
          </div>
        </section>
      </div>
    `;

    function paintCatalog() {
      let list = D.CATALOG.filter((p) => {
        if (ui.catalog.category !== "todos" && p.category !== ui.catalog.category) return false;
        if (ui.catalog.search) {
          const q = ui.catalog.search.toLowerCase();
          if (!`${p.name} ${p.categoryLabel} ${p.shortDesc}`.toLowerCase().includes(q)) return false;
        }
        return true;
      });
      if (ui.catalog.sort === "price-asc") list.sort((a, b) => a.price - b.price);
      if (ui.catalog.sort === "price-desc") list.sort((a, b) => b.price - a.price);
      if (ui.catalog.sort === "name-asc") list.sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));

      document.getElementById("catResultsLabel").textContent = `Exibindo ${list.length} de ${D.CATALOG.length} produtos`;
      const grid = document.getElementById("catProductsGrid");
      if (!list.length) {
        grid.innerHTML = `<div class="empty-state-box" style="grid-column:1/-1;"><h3>Nenhum produto encontrado</h3><p>Tente outro termo de busca ou categoria.</p></div>`;
        return;
      }
      grid.innerHTML = list.map(renderProductCard).join("");
      bindProductCards(grid);
    }

    document.getElementById("catSearchInput").addEventListener("input", (e) => {
      ui.catalog.search = e.target.value.trim();
      paintCatalog();
    });
    document.getElementById("catSortSelect").addEventListener("change", (e) => {
      ui.catalog.sort = e.target.value;
      paintCatalog();
    });
    document.querySelectorAll("#catFilterPills [data-cat]").forEach((btn) => {
      btn.addEventListener("click", () => {
        ui.catalog.category = btn.dataset.cat;
        document.querySelectorAll("#catFilterPills [data-cat]").forEach((b) => b.classList.toggle("active", b === btn));
        paintCatalog();
      });
    });

    paintCatalog();
  }

  // =========================================================================
  // VIEW 3: MONTE SEU BRISA SUPREMO & MILK-SHAKE (#montar)
  // =========================================================================
  const BUILDER_META = {
    supremo: {
      title: "Brisa Supremo",
      tagline: "Uma única linha, infinitas possibilidades!",
      desc: "Pote térmico de isopor (200 ml, 300 ml ou 500 ml) com 2 cremes, 1 recheio ou calda, até 3 acompanhamentos e 1 fruta inclusos!",
      image: "assets/images/acai-gourmet.jpg",
      tileBg: "#FFFAF4"
    },
    garrafa: {
      title: "Açaí na Garrafa",
      tagline: "400 ml (R$ 13,00) ou 500 ml (R$ 16,00)",
      desc: "Garrafas de 400 ml ou 500 ml com até 2 sabores de creme à sua escolha + leite em pó + leite condensado já inclusos!",
      image: "assets/images/acai-garrafa.jpg",
      tileBg: "#F7F2F7"
    },
    milkshake: {
      title: "Milk-Shake",
      tagline: "Copo 400 ml com tampa bolha • Acompanha Chantilly!",
      desc: "Servido no copo de 400 ml com tampa bolha por R$ 17,00! Escolha entre todos os 10 cremes disponíveis ou os sabores clássicos (Morango, Chocolate e Maltine) — já acompanha Chantilly!",
      image: "assets/images/milkshake.jpg",
      tileBg: "#FFEEEE"
    }
  };

  function getBuilderSize() {
    const list = D.BUILDER_SIZES[ui.builder.line] || D.BUILDER_SIZES.supremo;
    return list.find((s) => s.sizeKey === ui.builder.sizeKey) || list[0];
  }

  function getBuilderLimits() {
    return getBuilderSize().limits;
  }

  function calcBuilderPricing() {
    const b = ui.builder;
    const lim = getBuilderLimits();
    const s = getBuilderSize();
    const base = s.price;
    let extra = 0;

    if (b.line === "supremo") {
      extra += Math.max(0, b.cremes.length - lim.cremes);
      extra += Math.max(0, b.cobertura.length - lim.cobertura);
      extra += Math.max(0, b.acomp.length - lim.acomp);
      extra += Math.max(0, b.frutas.length - lim.frutas);
    } else if (b.line === "garrafa") {
      extra += Math.max(0, b.cremes.length - lim.cremes);
    }

    return { base, extraCount: extra, extraTotal: extra * D.STORE.extraPrice, unitPrice: base + extra * D.STORE.extraPrice };
  }

  function renderBuilderView(p1, p2) {
    let normalizedLine = p1;
    if (["trad", "gour"].includes(p1)) normalizedLine = "supremo";
    if (normalizedLine && ["supremo", "garrafa", "milkshake"].includes(normalizedLine) && ui.builder.line !== normalizedLine) {
      ui.builder.line = normalizedLine;
      ui.builder.sizeKey = normalizedLine === "supremo" ? "300" : "400";
      ui.builder.cremes = ["Açaí"];
      ui.builder.cobertura = [];
      ui.builder.acomp = [];
      ui.builder.frutas = [];
      ui.builder.shakeFlavor = "Morango";
      ui.builder.withChantilly = true;
    }
    const validSizesForLine = (D.BUILDER_SIZES[ui.builder.line] || []).map((s) => s.sizeKey);
    if (p2 && validSizesForLine.includes(p2)) {
      ui.builder.sizeKey = p2;
    } else if (!validSizesForLine.includes(ui.builder.sizeKey)) {
      ui.builder.sizeKey = validSizesForLine[0];
    }

    const b = ui.builder;
    const meta = BUILDER_META[b.line];
    const sizeObj = getBuilderSize();
    const limits = getBuilderLimits();
    const pricing = calcBuilderPricing();
    const isSupremo = b.line === "supremo";
    const isGarrafa = b.line === "garrafa";
    const isShake = b.line === "milkshake";

    function buildDetails() {
      const lines = [];
      if (isShake) {
        lines.push(`Sabor / Creme: ${b.shakeFlavor}`);
        lines.push("Embalagem: Copo 400 ml com tampa bolha");
        lines.push(b.withChantilly ? "Chantilly: Sim (incluso)" : "Chantilly: Sem chantilly");
        return lines;
      }
      if (isGarrafa) {
        if (b.cremes.length) lines.push(`Cremes: ${b.cremes.join(", ")}`);
        lines.push("Inclusos: Leite em pó e Leite condensado");
        if (pricing.extraCount > 0) lines.push(`Acréscimos (${pricing.extraCount}x R$ 2,00): + ${S.money(pricing.extraTotal)}`);
        return lines;
      }
      if (b.cremes.length) lines.push(`Cremes: ${b.cremes.join(", ")}`);
      if (b.cobertura.length) lines.push(`Recheio / Calda: ${b.cobertura.join(", ")}`);
      if (b.acomp.length) lines.push(`Acompanhamentos: ${b.acomp.join(", ")}`);
      if (b.frutas.length) lines.push(`Fruta: ${b.frutas.join(", ")}`);
      if (pricing.extraCount > 0) lines.push(`Acréscimos (${pricing.extraCount}x R$ 2,00): + ${S.money(pricing.extraTotal)}`);
      return lines;
    }

    const chipHtml = (list, group, limitNum) =>
      list
        .map((item) => {
          const idx = b[group].indexOf(item);
          const sel = idx !== -1;
          const isEx = sel && idx >= limitNum;
          return `
            <button type="button" class="ing-chip ${sel ? "selected" : ""} ${isEx ? "is-extra" : ""}" data-bg="${group}" data-bi="${S.escapeHtml(item)}">
              <span>${S.escapeHtml(item)}</span>
              ${isEx ? `<span class="chip-tag">+ R$ 2</span>` : ""}
            </button>
          `;
        })
        .join("");

    const detailsList = buildDetails();
    const sizesForLine = D.BUILDER_SIZES[b.line];

    mainEl.innerHTML = `
      <div class="app-view">
        <section class="sub-banner">
          <div class="container">
            <h1>${isSupremo ? "Monte seu Brisa Supremo" : isGarrafa ? "Açaí na Garrafa" : "Milk-Shake 400 ml"}</h1>
            <nav class="breadcrumb-pill"><a href="#inicio">Início</a><span class="sep">/</span><span>${isSupremo ? "Brisa Supremo" : isGarrafa ? "Açaí na Garrafa" : "Milk-Shake"}</span></nav>
          </div>
        </section>
        <section class="section-tight section-white">
          <div class="container">
            <div class="filter-pills-row" style="margin-bottom:28px;">
              ${["supremo", "garrafa", "milkshake"]
                .map((key) => `<button type="button" class="filter-pill ${b.line === key ? "active" : ""}" data-bline="${key}">${BUILDER_META[key].title}</button>`)
                .join("")}
              <a href="#premium" class="filter-pill">👑 Linha Premium (Copo Trufado)</a>
            </div>

            <div class="single-product-grid">
              <div class="gallery-sticky">
                <div class="gallery-shell">
                  <div class="gallery-thumbs">
                    ${["supremo", "garrafa", "milkshake"]
                      .map((key) => `<button type="button" class="thumb-tab ${b.line === key ? "active" : ""}" data-bline="${key}"><img src="${BUILDER_META[key].image}" alt="${BUILDER_META[key].title}"></button>`)
                      .join("")}
                  </div>
                  <div class="gallery-main-box" style="background:${sizeObj.tileBg}">
                    <img src="${sizeObj.image}" alt="${meta.title} ${sizeObj.size}">
                  </div>
                </div>
                <div class="live-cup-summary">
                  <h4><span>Resumo da Montagem</span><span class="summary-pill">${sizeObj.size}</span></h4>
                  <div style="display:flex;flex-wrap:wrap;gap:6px;">
                    <span class="summary-pill">${meta.title}</span>
                    ${pricing.extraCount > 0 ? `<span class="summary-pill extra">+${pricing.extraCount} extra(s) (${S.money(pricing.extraTotal)})</span>` : `<span class="summary-pill">Sem extras pagos</span>`}
                  </div>
                  <div class="live-summary-lines">
                    ${detailsList.map((l) => `<div>• ${S.escapeHtml(l)}</div>`).join("")}
                  </div>
                  <div class="live-summary-total">
                    <span>Total unitário</span>
                    <strong>${S.money(pricing.unitPrice)}</strong>
                  </div>
                </div>
              </div>

              <div>
                <h2 style="font-size:1.9rem;font-weight:800;margin-bottom:6px;">${meta.title} — ${sizeObj.size}</h2>
                <div style="display:flex;align-items:baseline;gap:10px;margin-bottom:8px;flex-wrap:wrap;">
                  <strong style="font-size:1.75rem;color:var(--purple);">${S.money(pricing.unitPrice)}</strong>
                  <span style="font-size:0.86rem;color:var(--pink);font-weight:700;">• ${meta.tagline}</span>
                </div>
                <p style="color:var(--text-body);font-size:0.95rem;margin-bottom:18px;">${meta.desc}</p>

                ${
                  isSupremo
                    ? `
                  <div class="config-block">
                    <div class="config-block-head">
                      <h3>Escolha o Tamanho (Embalagem de Isopor)</h3>
                      <span class="limit-badge">200 ml • 300 ml • 500 ml</span>
                    </div>
                    <div class="size-options-grid">
                      ${sizesForLine
                        .map(
                          (s) => `
                        <button type="button" class="size-option-btn ${s.sizeKey === b.sizeKey ? "selected" : ""}" data-bsize="${s.sizeKey}">
                          <span class="size-ml">${s.size}</span>
                          <span class="size-price">${S.money(s.price)}</span>
                          <span class="size-rules">2 cremes • 3 acomp. • 1 cob. • 1 fruta</span>
                        </button>
                      `
                        )
                        .join("")}
                    </div>
                    <div style="margin-top:14px;border-radius:16px;overflow:hidden;border:1px solid var(--border);background:var(--bg-soft);">
                      <img src="assets/images/embalagens-tamanhos.jpg" alt="Comparativo de tamanhos das embalagens térmicas de isopor: 200 ml, 300 ml e 500 ml" style="width:100%;max-height:170px;object-fit:cover;">
                    </div>
                  </div>

                  <div class="config-block">
                    <div class="config-block-head">
                      <h3>1. Escolha seu Creme</h3>
                      <span class="limit-badge ${b.cremes.length > limits.cremes ? "over" : ""}">${b.cremes.length} / ${limits.cremes} inclusos</span>
                    </div>
                    <div class="chips-wrap">${chipHtml(D.CREAMS, "cremes", limits.cremes)}</div>
                  </div>

                  <div class="config-block">
                    <div class="config-block-head">
                      <h3>2. Escolha seu Recheio ou Calda</h3>
                      <span class="limit-badge ${b.cobertura.length > limits.cobertura ? "over" : ""}">${b.cobertura.length} / ${limits.cobertura} incluso</span>
                    </div>
                    <div class="chips-wrap">${chipHtml(D.FILLINGS_AND_SYRUPS, "cobertura", limits.cobertura)}</div>
                  </div>

                  <div class="config-block">
                    <div class="config-block-head">
                      <h3>3. Escolha seus Acompanhamentos</h3>
                      <span class="limit-badge ${b.acomp.length > limits.acomp ? "over" : ""}">${b.acomp.length} / ${limits.acomp} inclusos</span>
                    </div>
                    <div class="chips-wrap">${chipHtml(D.TOPPINGS, "acomp", limits.acomp)}</div>
                  </div>

                  <div class="config-block">
                    <div class="config-block-head">
                      <h3>4. Escolha sua Fruta</h3>
                      <span class="limit-badge ${b.frutas.length > limits.frutas ? "over" : ""}">${b.frutas.length} / ${limits.frutas} inclusa</span>
                    </div>
                    <div class="chips-wrap">${chipHtml(D.FRUITS, "frutas", limits.frutas)}</div>
                  </div>
                `
                    : isGarrafa
                    ? `
                  <div class="obs-banner" style="margin-bottom:16px;">
                    <span class="obs-icon">🍶</span>
                    <div><strong>Açaí na Garrafa (400 ml ou 500 ml):</strong> Escolha até <strong>2 sabores de creme</strong> — já acompanha <strong>Leite em pó</strong> e <strong>Leite condensado</strong> inclusos!</div>
                  </div>

                  <div class="config-block">
                    <div class="config-block-head">
                      <h3>1. Escolha o Tamanho da Garrafa</h3>
                      <span class="limit-badge">400 ml • 500 ml</span>
                    </div>
                    <div class="size-options-grid" style="grid-template-columns:repeat(2,minmax(0,1fr));">
                      ${sizesForLine
                        .map(
                          (s) => `
                        <button type="button" class="size-option-btn ${s.sizeKey === b.sizeKey ? "selected" : ""}" data-bsize="${s.sizeKey}">
                          <span class="size-ml">${s.size}</span>
                          <span class="size-price">${S.money(s.price)}</span>
                          <span class="size-rules">Até 2 cremes • Leite em pó • Leite cond.</span>
                        </button>
                      `
                        )
                        .join("")}
                    </div>
                  </div>

                  <div class="config-block">
                    <div class="config-block-head">
                      <h3>2. Escolha seus Cremes (até 2 inclusos)</h3>
                      <span class="limit-badge ${b.cremes.length > limits.cremes ? "over" : ""}">${b.cremes.length} / ${limits.cremes} inclusos</span>
                    </div>
                    <div class="chips-wrap">${chipHtml(D.CREAMS, "cremes", limits.cremes)}</div>
                  </div>
                `
                    : `
                  <div class="obs-banner" style="margin-bottom:16px;">
                    <span class="obs-icon">🥤</span>
                    <div><strong>Copo de 400 ml com tampa bolha — R$ 17,00!</strong> Escolha qualquer um dos <strong>${D.CREAMS.length} cremes disponíveis</strong> ou sabores clássicos abaixo. <strong>Acompanha Chantilly!</strong></div>
                  </div>

                  <div class="config-block">
                    <div class="config-block-head">
                      <h3>1. Escolha seu Creme ou Sabor</h3>
                      <span class="limit-badge">${D.CREAMS.length + D.MILKSHAKE_FLAVORS.length} Opções</span>
                    </div>
                    <div class="sub-group-label" style="margin-top:0;">Todos os Cremes Disponíveis (${D.CREAMS.length})</div>
                    <div class="chips-wrap" style="margin-bottom:14px;">
                      ${D.CREAMS.map(
                        (cr) => `
                        <button type="button" class="ing-chip ${b.shakeFlavor === cr ? "selected" : ""}" data-shake-flavor="${S.escapeHtml(cr)}">
                          <span>${S.escapeHtml(cr)}</span>
                        </button>
                      `
                      ).join("")}
                    </div>
                    <div class="sub-group-label">Sabores Clássicos de Milk-Shake (${D.MILKSHAKE_FLAVORS.length})</div>
                    <div class="chips-wrap">
                      ${D.MILKSHAKE_FLAVORS.map(
                        (fl) => `
                        <button type="button" class="ing-chip ${b.shakeFlavor === fl ? "selected" : ""}" data-shake-flavor="${S.escapeHtml(fl)}">
                          <span>${S.escapeHtml(fl)}</span>
                        </button>
                      `
                      ).join("")}
                    </div>
                  </div>

                  <div class="config-block">
                    <div class="config-block-head">
                      <h3>2. Chantilly</h3>
                      <span class="limit-badge">Incluso</span>
                    </div>
                    <div class="chips-wrap">
                      <button type="button" class="ing-chip ${b.withChantilly ? "selected" : ""}" data-shake-chantilly="1"><span>✓ Com Chantilly (Incluso!)</span></button>
                      <button type="button" class="ing-chip ${!b.withChantilly ? "selected" : ""}" data-shake-chantilly="0"><span>Sem Chantilly</span></button>
                    </div>
                  </div>
                `
                }

                <div class="add-bar">
                  <div class="qty-pill">
                    <button type="button" id="bQtyMinus">−</button>
                    <span>${b.qty}</span>
                    <button type="button" id="bQtyPlus">+</button>
                  </div>
                  <button type="button" class="btn btn-pink btn-lg" id="bAddCartBtn" style="flex:1;">
                    Adicionar ao Carrinho • ${S.money(pricing.unitPrice * b.qty)} →
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>
      </div>
    `;

    mainEl.querySelectorAll("[data-bline]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const nextLine = btn.dataset.bline;
        ui.builder.line = nextLine;
        ui.builder.sizeKey = nextLine === "supremo" ? "300" : "400";
        ui.builder.qty = 1;
        ui.builder.cremes = ["Açaí"];
        ui.builder.cobertura = [];
        ui.builder.acomp = [];
        ui.builder.frutas = [];
        ui.builder.shakeFlavor = "Morango";
        ui.builder.withChantilly = true;
        renderBuilderView();
      });
    });

    mainEl.querySelectorAll("[data-bsize]").forEach((btn) => {
      btn.addEventListener("click", () => {
        ui.builder.sizeKey = btn.dataset.bsize;
        renderBuilderView();
      });
    });

    mainEl.querySelectorAll("[data-shake-flavor]").forEach((btn) => {
      btn.addEventListener("click", () => {
        b.shakeFlavor = btn.dataset.shakeFlavor;
        renderBuilderView();
      });
    });

    mainEl.querySelectorAll("[data-shake-chantilly]").forEach((btn) => {
      btn.addEventListener("click", () => {
        b.withChantilly = btn.dataset.shakeChantilly === "1";
        renderBuilderView();
      });
    });

    mainEl.querySelectorAll("[data-bg]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const grp = btn.dataset.bg;
        const val = btn.dataset.bi;
        if (b[grp].includes(val)) {
          b[grp] = b[grp].filter((x) => x !== val);
          renderBuilderView();
          return;
        }
        let extraMsg = "";
        if (grp === "cremes" && b.cremes.length >= limits.cremes) extraMsg = `Limite de ${limits.cremes} cremes atingido. Adicionar "${val}" por + R$ 2,00?`;
        if (grp === "cobertura" && b.cobertura.length >= limits.cobertura) extraMsg = `Você já escolheu 1 recheio/calda incluso. Adicionar "${val}" por + R$ 2,00?`;
        if (grp === "acomp" && b.acomp.length >= limits.acomp) extraMsg = `Limite de ${limits.acomp} acompanhamentos atingido. Adicionar "${val}" por + R$ 2,00?`;
        if (grp === "frutas" && b.frutas.length >= limits.frutas) extraMsg = `Você já escolheu 1 fruta inclusa. Adicionar "${val}" por + R$ 2,00?`;

        if (extraMsg) {
          openExtraModal(extraMsg, () => {
            b[grp].push(val);
            renderBuilderView();
          });
        } else {
          b[grp].push(val);
          renderBuilderView();
        }
      });
    });

    document.getElementById("bQtyMinus").addEventListener("click", () => {
      b.qty = Math.max(1, b.qty - 1);
      renderBuilderView();
    });
    document.getElementById("bQtyPlus").addEventListener("click", () => {
      b.qty += 1;
      renderBuilderView();
    });
    document.getElementById("bAddCartBtn").addEventListener("click", () => {
      if ((isSupremo || isGarrafa) && b.cremes.length === 0) {
        showToast("Escolha pelo menos 1 sabor de creme!");
        return;
      }
      const itemTitle = isShake ? `Milk-Shake ${b.shakeFlavor} 400 ml` : `${meta.title} ${sizeObj.size}`;
      S.addToCart({
        productId: sizeObj.id,
        name: itemTitle,
        size: sizeObj.size,
        image: sizeObj.image,
        tileBg: sizeObj.tileBg,
        unitPrice: pricing.unitPrice,
        qty: b.qty,
        details: buildDetails()
      });
      showToast(`${itemTitle} adicionado ao carrinho!`);
      openCartDrawer();
    });
  }

  // =========================================================================
  // VIEW 4: LINHA PREMIUM — COPO TRUFADO 400 ml (R$ 22,00)
  // Inclui: Trufado (recheio) + 2 Cremes + 1 Fruta + 1 Acompanhamento
  // =========================================================================
  function renderPremiumView(slug) {
    if (slug) {
      const found = D.PREMIUM_CUPS.find((c) => c.slug === slug);
      if (found) ui.premium.cupId = found.id;
    }

    const p = ui.premium;
    const cup = D.PREMIUM_CUPS.find((c) => c.id === p.cupId) || D.PREMIUM_CUPS[0];
    const extraCreamsCount = Math.max(0, p.cremes.length - 2);
    const extraFruitsCount = Math.max(0, p.frutas.length - 1);
    const extraAcompCount = Math.max(0, p.acomp.length - 1);
    const extraRecheiosCount = p.extraRecheios.length;
    const totalExtras = extraCreamsCount + extraFruitsCount + extraAcompCount + extraRecheiosCount;
    const unitPrice = cup.price + totalExtras * D.STORE.extraPrice;

    const premChipHtml = (list, group, limitNum, alwaysShowExtraTag) =>
      list
        .map((val) => {
          const idx = p[group].indexOf(val);
          const sel = idx !== -1;
          const isEx = sel && idx >= limitNum;
          return `<button type="button" class="ing-chip ${sel ? "selected" : ""} ${isEx ? "is-extra" : ""}" data-pg="${group}" data-pi="${S.escapeHtml(val)}"><span>${S.escapeHtml(val)}</span>${isEx || alwaysShowExtraTag ? `<span class="chip-tag">+ R$ 2</span>` : ""}</button>`;
        })
        .join("");

    mainEl.innerHTML = `
      <div class="app-view">
        <section class="sub-banner">
          <div class="container">
            <h1>Linha Premium — Copo Trufado</h1>
            <nav class="breadcrumb-pill"><a href="#inicio">Início</a><span class="sep">/</span><span>Copo Trufado 400 ml</span></nav>
          </div>
        </section>
        <section class="section-tight section-white">
          <div class="container">
            <div class="obs-banner">
              <span class="obs-icon">👑</span>
              <div><strong>Copo Trufado 400 ml — R$ 22,00:</strong> Inclui <strong>Trufado (recheio)</strong> + <strong>2 Cremes</strong> + <strong>1 Fruta</strong> + <strong>1 Acompanhamento</strong> à sua escolha!</div>
            </div>

            <div class="single-product-grid">
              <div class="gallery-sticky">
                <div class="gallery-shell">
                  <div class="gallery-thumbs">
                    ${D.PREMIUM_CUPS.map((c) => `<button type="button" class="thumb-tab ${c.id === cup.id ? "active" : ""}" data-pcup="${c.id}"><img src="${c.image}" alt="${c.name}"></button>`).join("")}
                  </div>
                  <div class="gallery-main-box" style="background:${cup.tileBg}">
                    <img src="${cup.image}" alt="Copo Trufado ${cup.name}">
                  </div>
                </div>
              </div>

              <div>
                <h2 style="font-size:1.9rem;font-weight:800;margin-bottom:6px;">Copo Trufado ${S.escapeHtml(cup.name)}</h2>
                <div style="display:flex;align-items:baseline;gap:10px;margin-bottom:10px;flex-wrap:wrap;">
                  <strong style="font-size:1.75rem;color:var(--purple);">${S.money(unitPrice)}</strong>
                  <span style="font-size:0.86rem;color:var(--pink);font-weight:700;">• 400 ml • Trufado + 2 Cremes + 1 Fruta + 1 Acomp.</span>
                </div>
                <p style="color:var(--text-body);font-size:0.95rem;margin-bottom:16px;">${S.escapeHtml(cup.fullDesc)}</p>

                <div class="config-block">
                  <div class="config-block-head"><h3>1. Sabor do Trufado (Recheio)</h3><span class="limit-badge">5 Sabores • R$ 22,00</span></div>
                  <div class="chips-wrap">
                    ${D.PREMIUM_CUPS.map((c) => `<button type="button" class="ing-chip ${c.id === cup.id ? "selected" : ""}" data-pcup="${c.id}"><span>${c.name}</span><span class="chip-tag">${S.money(c.price)}</span></button>`).join("")}
                  </div>
                </div>

                <div class="config-block">
                  <div class="config-block-head">
                    <h3>2. Escolha seus Cremes (até 2 inclusos)</h3>
                    <span class="limit-badge ${p.cremes.length > 2 ? "over" : ""}">${p.cremes.length} / 2 inclusos</span>
                  </div>
                  <div class="chips-wrap">${premChipHtml(D.CREAMS, "cremes", 2)}</div>
                </div>

                <div class="config-block">
                  <div class="config-block-head">
                    <h3>3. Escolha sua Fruta (1 inclusa)</h3>
                    <span class="limit-badge ${p.frutas.length > 1 ? "over" : ""}">${p.frutas.length} / 1 inclusa</span>
                  </div>
                  <div class="chips-wrap">${premChipHtml(D.FRUITS, "frutas", 1)}</div>
                </div>

                <div class="config-block">
                  <div class="config-block-head">
                    <h3>4. Escolha seu Acompanhamento (1 incluso)</h3>
                    <span class="limit-badge ${p.acomp.length > 1 ? "over" : ""}">${p.acomp.length} / 1 incluso</span>
                  </div>
                  <div class="chips-wrap">${premChipHtml(D.TOPPINGS, "acomp", 1)}</div>
                </div>

                <div class="config-block">
                  <div class="config-block-head">
                    <h3>5. Acréscimo de Recheios ou Caldas (opcional)</h3>
                    <span class="limit-badge ${p.extraRecheios.length > 0 ? "over" : ""}">${p.extraRecheios.length > 0 ? `+${p.extraRecheios.length} extra(s) • + ${S.money(p.extraRecheios.length * D.STORE.extraPrice)}` : "+ R$ 2,00 cada"}</span>
                  </div>
                  <div class="chips-wrap">${premChipHtml(D.FILLINGS_AND_SYRUPS, "extraRecheios", 0, true)}</div>
                </div>

                <div class="add-bar">
                  <div class="qty-pill">
                    <button type="button" id="pQtyMinus">−</button>
                    <span>${p.qty}</span>
                    <button type="button" id="pQtyPlus">+</button>
                  </div>
                  <button type="button" class="btn btn-pink btn-lg" id="pAddBtn" style="flex:1;">
                    Adicionar ao Carrinho • ${S.money(unitPrice * p.qty)} →
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section class="section section-pastel">
          <div class="container">
            <div class="section-heading"><h2>Todos os <span>5 Sabores</span> Premium</h2></div>
            <div class="products-grid-5" id="premAllCards">
              ${D.CATALOG.filter((i) => i.category === "premium").map(renderProductCard).join("")}
            </div>
          </div>
        </section>
      </div>
    `;

    bindProductCards(document.getElementById("premAllCards"));
    mainEl.querySelectorAll("[data-pcup]").forEach((btn) => {
      btn.addEventListener("click", () => {
        p.cupId = btn.dataset.pcup;
        p.qty = 1;
        renderPremiumView();
      });
    });

    mainEl.querySelectorAll("[data-pg]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const grp = btn.dataset.pg;
        const val = btn.dataset.pi;
        if (p[grp].includes(val)) {
          p[grp] = p[grp].filter((x) => x !== val);
          renderPremiumView();
          return;
        }
        if (grp === "extraRecheios") {
          openExtraModal(`Adicionar acréscimo de "${val}" no Copo Trufado por + R$ 2,00?`, () => {
            p.extraRecheios.push(val);
            renderPremiumView();
          });
          return;
        }
        const limit = grp === "cremes" ? 2 : 1;
        if (p[grp].length >= limit) {
          const label = grp === "cremes" ? "cremes" : grp === "frutas" ? "fruta" : "acompanhamento";
          openExtraModal(`Limite incluso de ${limit} ${label} atingido no Copo Trufado. Adicionar "${val}" por + R$ 2,00?`, () => {
            p[grp].push(val);
            renderPremiumView();
          });
        } else {
          p[grp].push(val);
          renderPremiumView();
        }
      });
    });

    document.getElementById("pQtyMinus").addEventListener("click", () => {
      p.qty = Math.max(1, p.qty - 1);
      renderPremiumView();
    });
    document.getElementById("pQtyPlus").addEventListener("click", () => {
      p.qty += 1;
      renderPremiumView();
    });
    document.getElementById("pAddBtn").addEventListener("click", () => {
      if (p.cremes.length === 0) {
        showToast("Escolha pelo menos 1 sabor de creme!");
        return;
      }
      const details = [`Trufado: ${cup.trufadoLabel || cup.name}`, `Cremes: ${p.cremes.join(", ")}`];
      if (p.frutas.length) details.push(`Fruta: ${p.frutas.join(", ")}`);
      if (p.acomp.length) details.push(`Acompanhamento: ${p.acomp.join(", ")}`);
      if (p.extraRecheios.length) details.push(`Acréscimo de Recheios: ${p.extraRecheios.join(", ")}`);
      if (totalExtras > 0) details.push(`Acréscimos (${totalExtras}x R$ 2,00): + ${S.money(totalExtras * D.STORE.extraPrice)}`);
      S.addToCart({
        productId: cup.id,
        name: `Copo Trufado ${cup.name}`,
        size: "400 ml",
        image: cup.image,
        tileBg: cup.tileBg,
        unitPrice,
        qty: p.qty,
        details,
        isAdvanceOrder: false
      });
      showToast(`Copo Trufado ${cup.name} adicionado!`);
      openCartDrawer();
    });
  }

  // =========================================================================
  // VIEW 5: CARRINHO (#carrinho — Estilo IceDelights + Registro na Conta)
  // =========================================================================
  function renderCartView() {
    const cart = S.getCart();
    const { count, subtotal } = S.getCartTotals();
    const account = S.getCurrentAccount();

    mainEl.innerHTML = `
      <div class="app-view">
        <section class="sub-banner">
          <div class="container">
            <h1>Carrinho de Compras</h1>
            <nav class="breadcrumb-pill"><a href="#inicio">Início</a><span class="sep">/</span><span>Carrinho</span></nav>
          </div>
        </section>

        <section class="section-tight section-white">
          <div class="container">
            <div class="cart-page-grid">
              <div>
                <div class="cart-table-head-bar">
                  <h2>Carrinho de Compras</h2>
                  <strong>(${String(count).padStart(2, "0")} ${count === 1 ? "Item" : "Itens"})</strong>
                </div>

                ${
                  cart.length === 0
                    ? `
                  <div class="empty-state-box">
                    <h3>Seu carrinho está vazio</h3>
                    <p>Adicione produtos do cardápio ou repita um pedido salvo na sua conta.</p>
                    <div style="display:flex;justify-content:center;gap:10px;flex-wrap:wrap;">
                      <a href="#montar" class="btn btn-pink">Montar meu Açaí</a>
                      <a href="#premium" class="btn btn-purple">Linha Premium</a>
                      <a href="#pedidos" class="btn btn-soft">Meus Pedidos</a>
                    </div>
                  </div>
                `
                    : `
                  <div class="cart-col-labels">
                    <span>Detalhes do Produto</span><span>Preço</span><span>Quantidade</span><span>Total</span><span></span>
                  </div>
                  ${cart
                    .map(
                      (item) => `
                    <div class="cart-row">
                      <div class="cart-prod-cell">
                        <div class="cart-thumb-box" style="background:${S.escapeHtml(item.tileBg)}">
                          <img src="${S.escapeHtml(item.image)}" alt="${S.escapeHtml(item.name)}">
                        </div>
                        <div class="cart-prod-meta">
                          <h4>${S.escapeHtml(item.name)}</h4>
                          <div class="cart-prod-details">
                            ${item.size ? `<span><strong>Tamanho:</strong> ${S.escapeHtml(item.size)}</span>` : ""}
                            ${item.details.map((d) => `<span>${S.escapeHtml(d)}</span>`).join("")}
                          </div>
                        </div>
                      </div>
                      <div class="cart-unit-price">${S.money(item.unitPrice)}</div>
                      <div>
                        <div class="qty-pill qty-pill-sm">
                          <button type="button" data-cqty="${S.escapeHtml(item.uid)}" data-d="-1">−</button>
                          <span>${item.qty}</span>
                          <button type="button" data-cqty="${S.escapeHtml(item.uid)}" data-d="1">+</button>
                        </div>
                      </div>
                      <div class="cart-line-total">${S.money(item.unitPrice * item.qty)}</div>
                      <div>
                        <button type="button" class="cart-remove-circle" data-crm="${S.escapeHtml(item.uid)}" aria-label="Remover">×</button>
                      </div>
                    </div>
                  `
                    )
                    .join("")}
                  <div style="display:flex;justify-content:space-between;align-items:center;margin-top:20px;flex-wrap:wrap;gap:12px;">
                    <a href="#cardapio" style="font-weight:700;color:var(--purple);">← Continuar Comprando</a>
                    <button type="button" id="cartClearAllBtn" style="border:none;background:none;color:var(--text-muted);text-decoration:underline;font-weight:600;">Esvaziar carrinho</button>
                  </div>
                `
                }
              </div>

              <!-- Order Summary Card com Registro Automático na Conta -->
              <aside class="order-summary-card">
                <h3>Resumo do Pedido</h3>

                ${
                  account
                    ? `
                  <div class="account-autofill-pill">
                    <span>✓ Conta ativa: <strong>${S.escapeHtml(S.firstName(account.name))}</strong></span>
                    <button type="button" id="cartSwitchAccBtn">Trocar</button>
                  </div>
                `
                    : `
                  <div class="account-autofill-pill">
                    <span>Já tem conta? Preencha automático</span>
                    <button type="button" id="cartLoginAccBtn">Entrar</button>
                  </div>
                `
                }

                <div class="delivery-toggle">
                  <button type="button" class="${ui.cartMode === "delivery" ? "active" : ""}" data-cmode="delivery">🛵 Delivery</button>
                  <button type="button" class="${ui.cartMode === "retirada" ? "active" : ""}" data-cmode="retirada">🛍️ Retirada</button>
                </div>

                <div class="form-error hidden" id="cartFormError"></div>

                <form id="cartCheckoutForm" class="form-stack" novalidate>
                  <div class="field-group">
                    <label for="coName">Seu nome *</label>
                    <input type="text" id="coName" value="${S.escapeHtml(account?.name || "")}" placeholder="Ex: Maria Clara" required>
                  </div>
                  <div class="field-group">
                    <label for="coPhone">Seu telefone / WhatsApp *</label>
                    <input type="tel" id="coPhone" value="${S.escapeHtml(account ? S.formatPhone(account.phone) : "")}" placeholder="(84) 99999-9999" maxlength="16" required>
                  </div>

                  <div id="coDeliveryFields" class="${ui.cartMode === "delivery" ? "" : "hidden"}">
                    <div class="field-group" style="margin-bottom:10px;">
                      <label for="coAddress">Endereço de entrega (Rua e nº) *</label>
                      <input type="text" id="coAddress" value="${S.escapeHtml(account?.address || "")}" placeholder="Ex: Rua das Flores, 120">
                    </div>
                    <div class="field-group" style="margin-bottom:10px;">
                      <label for="coNeighborhood">Bairro</label>
                      <input type="text" id="coNeighborhood" value="${S.escapeHtml(account?.neighborhood || "")}" placeholder="Ex: Centro">
                    </div>
                    <div class="field-group">
                      <label for="coReference">Referência</label>
                      <input type="text" id="coReference" value="${S.escapeHtml(account?.reference || "")}" placeholder="Ex: Próximo à praça">
                    </div>
                  </div>

                  <div class="field-group">
                    <label for="coPayment">Forma de pagamento</label>
                    <select id="coPayment">
                      <option value="Pix">Pix — (84) 99452-7534</option>
                      <option value="Cartão de Crédito/Débito">Cartão de Crédito/Débito</option>
                      <option value="Dinheiro">Dinheiro</option>
                    </select>
                  </div>

                  <div class="pix-copy-box" id="coPixBox">
                    <div>
                      <small>Chave Pix (Telefone):</small>
                      <strong>${S.escapeHtml(D.STORE.pixKey)}</strong>
                    </div>
                    <button type="button" class="btn btn-soft btn-sm" id="copyPixKeyBtn">📋 Copiar Pix</button>
                  </div>

                  <div class="field-group hidden" id="coChangeGroup">
                    <label for="coChange">Troco para quanto?</label>
                    <input type="text" id="coChange" placeholder="Ex: R$ 50,00">
                  </div>

                  <div class="field-group">
                    <label for="coNotes">Observações</label>
                    <textarea id="coNotes" rows="2" placeholder="Opcional..."></textarea>
                  </div>

                  <label class="check-row">
                    <input type="checkbox" id="coSaveAddress" checked>
                    <span>Salvar dados e registrar pedido na minha conta</span>
                  </label>

                  <div class="summary-totals-box">
                    <div class="summary-row"><span>Subtotal</span><strong>${S.money(subtotal)}</strong></div>
                    <div class="summary-row"><span>${ui.cartMode === "delivery" ? "Entrega (Delivery)" : "Retirada no Local"}</span><strong>${ui.cartMode === "delivery" ? "A combinar" : "Grátis"}</strong></div>
                    <div class="summary-grand-total"><span>Total Geral</span><strong>${S.money(subtotal)}</strong></div>
                  </div>

                  <button type="submit" class="btn btn-pink btn-full btn-lg">Registrar e Enviar no WhatsApp →</button>
                </form>
              </aside>
            </div>
          </div>
        </section>
      </div>
    `;

    attachPhoneMask(document.getElementById("coPhone"));

    mainEl.querySelectorAll("[data-cqty]").forEach((btn) => {
      btn.addEventListener("click", () => {
        S.updateCartQty(btn.dataset.cqty, Number(btn.dataset.d));
        renderCartView();
      });
    });
    mainEl.querySelectorAll("[data-crm]").forEach((btn) => {
      btn.addEventListener("click", () => {
        S.removeFromCart(btn.dataset.crm);
        renderCartView();
      });
    });
    const clearBtn = document.getElementById("cartClearAllBtn");
    if (clearBtn) {
      clearBtn.addEventListener("click", () => {
        S.clearCart();
        renderCartView();
      });
    }

    mainEl.querySelectorAll("[data-cmode]").forEach((btn) => {
      btn.addEventListener("click", () => {
        ui.cartMode = btn.dataset.cmode;
        renderCartView();
      });
    });

    const loginAccBtn = document.getElementById("cartLoginAccBtn");
    const switchAccBtn = document.getElementById("cartSwitchAccBtn");
    if (loginAccBtn) loginAccBtn.addEventListener("click", () => openAuthModal("login"));
    if (switchAccBtn) switchAccBtn.addEventListener("click", () => openAuthModal("login"));

    document.getElementById("coPayment").addEventListener("change", (e) => {
      document.getElementById("coChangeGroup").classList.toggle("hidden", e.target.value !== "Dinheiro");
      document.getElementById("coPixBox")?.classList.toggle("hidden", e.target.value !== "Pix");
    });

    document.getElementById("copyPixKeyBtn")?.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(D.STORE.pixKeyClean || "84994527534");
        showToast("Chave Pix (84) 99452-7534 copiada!");
      } catch {
        showToast("Chave Pix: (84) 99452-7534");
      }
    });

    document.getElementById("cartCheckoutForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      const errBox = document.getElementById("cartFormError");
      errBox.classList.add("hidden");

      if (S.getBackendMode() === "supabase") {
        const checkoutPhone = S.normalizePhone(document.getElementById("coPhone").value);
        const account = S.getCurrentAccount();
        if (!account || !S.hasSupabaseSession() || account.phone !== checkoutPhone) {
          if (account && account.phone !== checkoutPhone) {
            document.getElementById("loginPhone").value = document.getElementById("coPhone").value;
            openAuthModal("login");
          } else {
            document.getElementById("regName").value = document.getElementById("coName").value;
            document.getElementById("regPhone").value = document.getElementById("coPhone").value;
            document.getElementById("regAddress").value = document.getElementById("coAddress").value;
            document.getElementById("regNeighborhood").value = document.getElementById("coNeighborhood").value;
            openAuthModal("register");
          }
          errBox.textContent = "Confirme seu telefone por SMS para vincular este pedido à sua conta.";
          errBox.classList.remove("hidden");
          return;
        }
      }

      try {
        const order = await S.createOrder({
          customerName: document.getElementById("coName").value,
          phone: document.getElementById("coPhone").value,
          mode: ui.cartMode,
          address: document.getElementById("coAddress").value,
          neighborhood: document.getElementById("coNeighborhood").value,
          reference: document.getElementById("coReference").value,
          payment: document.getElementById("coPayment").value,
          changeFor: document.getElementById("coChange").value,
          notes: document.getElementById("coNotes").value,
          saveAddress: document.getElementById("coSaveAddress").checked
        });

        showToast(`Pedido #${order.id} salvo na sua conta!`);
        renderCartView();
        openReceiptModal(order, true);
      } catch (err) {
        errBox.textContent = err.message || "Verifique os campos obrigatórios.";
        errBox.classList.remove("hidden");
      }
    });
  }

  // =========================================================================
  // VIEW 6: MEUS PEDIDOS (#pedidos)
  // =========================================================================
  function renderOrdersView() {
    const account = S.getCurrentAccount();
    const allOrders = S.getOrders();

    if (!account) {
      mainEl.innerHTML = `
        <div class="app-view">
          <section class="sub-banner">
            <div class="container">
              <h1>Meus Pedidos</h1>
              <nav class="breadcrumb-pill"><a href="#inicio">Início</a><span class="sep">/</span><span>Meus Pedidos</span></nav>
            </div>
          </section>
          <section class="section-tight section-white">
            <div class="container">
              <div class="auth-gate-card">
                <h2>Acesse seus Pedidos</h2>
                <p>Informe seu nome e telefone para criar sua conta ou entre com o telefone já cadastrado para consultar e repetir pedidos anteriores.</p>
                <div style="display:flex;justify-content:center;gap:12px;flex-wrap:wrap;">
                  <button type="button" class="btn btn-pink" id="ordersGateRegBtn">Criar Conta Rápida</button>
                  <button type="button" class="btn btn-purple-outline" id="ordersGateLogBtn">Já tenho conta</button>
                </div>
              </div>
            </div>
          </section>
        </div>
      `;
      document.getElementById("ordersGateRegBtn").addEventListener("click", () => openAuthModal("register"));
      document.getElementById("ordersGateLogBtn").addEventListener("click", () => openAuthModal("login"));
      return;
    }

    const STATUS_MAP = {
      enviado: { cls: "enviado", label: "● Recebido / Enviado" },
      preparando: { cls: "preparando", label: "🥣 Em Preparo" },
      saiu: { cls: "saiu", label: "🛵 Pronto / Saiu p/ Entrega" },
      concluido: { cls: "concluido", label: "✓ Concluído" },
      cancelado: { cls: "cancelado", label: "✕ Cancelado" }
    };

    const isActiveStatus = (st) => st === "enviado" || st === "preparando" || st === "saiu";

    const filtered = allOrders.filter((o) => {
      if (ui.ordersFilter === "todos") return true;
      if (ui.ordersFilter === "enviado") return isActiveStatus(o.status);
      return o.status === ui.ordersFilter;
    });

    const totalSpent = allOrders
      .filter((o) => o.status !== "cancelado")
      .reduce((acc, o) => acc + Number(o.subtotal || 0), 0);

    const STEP_ORDER = ["enviado", "preparando", "saiu", "concluido"];
    function renderOrderTracker(order) {
      if (order.status === "cancelado") return "";
      const curIdx = Math.max(0, STEP_ORDER.indexOf(order.status));
      const labels = [
        { k: "enviado", text: "Recebido" },
        { k: "preparando", text: "Em Preparo" },
        { k: "saiu", text: order.mode === "retirada" ? "Pronto p/ Retirada" : "Saiu p/ Entrega" },
        { k: "concluido", text: "Concluído" }
      ];
      return `
        <div class="order-progress-track" aria-label="Andamento do pedido em tempo real">
          ${labels
            .map((st, idx) => {
              const cls = idx < curIdx ? "done" : idx === curIdx ? "current" : "";
              return `
                <div class="op-step ${cls}">
                  <span class="op-dot">${idx < curIdx ? "✓" : idx + 1}</span>
                  <span class="op-label">${st.text}</span>
                </div>
              `;
            })
            .join("")}
        </div>
      `;
    }

    mainEl.innerHTML = `
      <div class="app-view">
        <section class="sub-banner">
          <div class="container">
            <h1>Meus Pedidos</h1>
            <nav class="breadcrumb-pill"><a href="#inicio">Início</a><span class="sep">/</span><span>Meus Pedidos</span></nav>
          </div>
        </section>

        <section class="section-tight section-white">
          <div class="container">
            <div class="kpi-grid-3">
              <div class="kpi-tile"><span>Conta vinculada</span><strong style="font-size:1.1rem;">${S.escapeHtml(account.name)}</strong><div style="font-size:0.8rem;color:var(--text-muted);">${S.escapeHtml(S.formatPhone(account.phone))}</div></div>
              <div class="kpi-tile"><span>Total de Pedidos</span><strong>${allOrders.length}</strong></div>
              <div class="kpi-tile"><span>Valor Total Pedido</span><strong class="pink">${S.money(totalSpent)}</strong></div>
            </div>

            <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px;margin-bottom:22px;">
              <div class="filter-pills-row" style="margin-bottom:0;">
                <button type="button" class="filter-pill ${ui.ordersFilter === "todos" ? "active" : ""}" data-of="todos">Todos (${allOrders.length})</button>
                <button type="button" class="filter-pill ${ui.ordersFilter === "enviado" ? "active" : ""}" data-of="enviado">Em andamento (${allOrders.filter((o) => isActiveStatus(o.status)).length})</button>
                <button type="button" class="filter-pill ${ui.ordersFilter === "concluido" ? "active" : ""}" data-of="concluido">Concluídos (${allOrders.filter((o) => o.status === "concluido").length})</button>
              </div>
              <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                <span class="live-sync-pill" title="O status é sincronizado automaticamente em tempo real com o Painel do Lojista"><span class="live-dot"></span> Tempo real</span>
                <button type="button" class="btn btn-soft btn-sm" id="ordersRefreshNowBtn">↻ Atualizar</button>
                <a href="#montar" class="btn btn-pink btn-sm">+ Novo Pedido</a>
              </div>
            </div>

            ${
              filtered.length === 0
                ? `
              <div class="empty-state-box">
                <h3>Nenhum pedido registrado ${ui.ordersFilter !== "todos" ? "neste filtro" : "ainda"}</h3>
                <p>Assim que você finalizar um pedido no carrinho, ele aparecerá automaticamente aqui com todos os detalhes para repetir quando quiser.</p>
                <a href="#cardapio" class="btn btn-purple">Ver Cardápio</a>
              </div>
            `
                : `
              <div class="orders-list">
                ${filtered
                  .map(
                    (order) => `
                  <article class="order-card">
                    <div class="order-card-top">
                      <div class="order-code-wrap">
                        <span class="order-code">#${S.escapeHtml(order.id)}</span>
                        <span class="order-date">${S.escapeHtml(S.formatDateTime(order.createdAt))}</span>
                      </div>
                      <span class="status-badge ${(STATUS_MAP[order.status] || STATUS_MAP.enviado).cls}">
                        ${(STATUS_MAP[order.status] || STATUS_MAP.enviado).label}
                      </span>
                    </div>

                    ${renderOrderTracker(order)}

                    <div class="order-items-preview">
                      ${order.items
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

                    <div class="order-card-bottom">
                      <div class="order-meta-pills">
                        <span class="meta-chip">${order.mode === "delivery" ? "🛵 Delivery" : "🛍️ Retirada"}</span>
                        <span class="meta-chip">💳 ${S.escapeHtml(order.payment)}</span>
                        <span class="order-total-tag">${S.money(order.subtotal)}</span>
                      </div>
                      <div class="order-actions-row">
                        <button type="button" class="btn btn-pink btn-sm" data-reorder="${S.escapeHtml(order.id)}">🔁 Pedir Novamente</button>
                        <button type="button" class="btn btn-soft btn-sm" data-receipt="${S.escapeHtml(order.id)}">Comprovante / WhatsApp</button>
                        ${
                          isActiveStatus(order.status)
                            ? `<button type="button" class="btn btn-purple-outline btn-sm" data-done="${S.escapeHtml(order.id)}">✓ Marcar Recebido</button>`
                            : ""
                        }
                      </div>
                    </div>
                  </article>
                `
                  )
                  .join("")}
              </div>
            `
            }
          </div>
        </section>
      </div>
    `;

    document.getElementById("ordersRefreshNowBtn")?.addEventListener("click", async () => {
      const res = await S.refreshOrdersSilent();
      if (res && res.changed) {
        renderOrdersView();
        showToast("Status dos pedidos atualizado!");
      } else {
        showToast("Tudo já está atualizado!");
      }
    });

    mainEl.querySelectorAll("[data-of]").forEach((btn) => {
      btn.addEventListener("click", () => {
        ui.ordersFilter = btn.dataset.of;
        renderOrdersView();
      });
    });

    mainEl.querySelectorAll("[data-reorder]").forEach((btn) => {
      btn.addEventListener("click", () => {
        S.reorderItems(btn.dataset.reorder);
        showToast(`Pedido #${btn.dataset.reorder} adicionado novamente ao carrinho!`);
        navigate("#carrinho");
      });
    });

    mainEl.querySelectorAll("[data-receipt]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const order = allOrders.find((o) => o.id === btn.dataset.receipt);
        if (order) openReceiptModal(order, false);
      });
    });

    mainEl.querySelectorAll("[data-done]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        await S.updateOrderStatus(btn.dataset.done, "concluido");
        showToast(`Pedido #${btn.dataset.done} marcado como recebido!`);
        renderOrdersView();
      });
    });
  }

  // =========================================================================
  // VIEW 7: MINHA CONTA (#conta — Conta Pequena: Nome, Telefone, Endereço, Favoritos)
  // =========================================================================
  function renderAccountView() {
    const account = S.getCurrentAccount();

    if (!account) {
      mainEl.innerHTML = `
        <div class="app-view">
          <section class="sub-banner">
            <div class="container">
              <h1>Minha Conta</h1>
              <nav class="breadcrumb-pill"><a href="#inicio">Início</a><span class="sep">/</span><span>Minha Conta</span></nav>
            </div>
          </section>
          <section class="section-tight section-white">
            <div class="container">
              <div class="auth-gate-card">
                <h2>Crie sua Conta Pequena</h2>
                <p>Sem senhas complicadas: cadastre apenas seu <strong>nome</strong> e <strong>telefone</strong> para registrar todos os seus pedidos e salvar seu endereço de entrega.</p>
                <div class="auth-tabs" id="inlineAuthTabs">
                  <button type="button" class="active" data-ia="reg">Criar Conta</button>
                  <button type="button" data-ia="log">Já tenho conta</button>
                </div>
                <div class="form-error hidden" id="inlineAuthErr"></div>

                <form id="inlineRegForm" class="form-stack" style="text-align:left;">
                  <div class="field-group">
                    <label for="irName">Nome completo *</label>
                    <input type="text" id="irName" placeholder="Ex: João Pedro" required>
                  </div>
                  <div class="field-group">
                    <label for="irPhone">Telefone / WhatsApp com DDD *</label>
                    <input type="tel" id="irPhone" placeholder="(84) 99999-9999" maxlength="16" required>
                  </div>
                  <div class="field-group">
                    <label for="irAddress">Endereço para Delivery (opcional)</label>
                    <input type="text" id="irAddress" placeholder="Rua, número e complemento">
                  </div>
                  <button type="submit" class="btn btn-pink btn-full" style="margin-top:6px;">Cadastrar e Entrar →</button>
                </form>

                <form id="inlineLogForm" class="form-stack hidden" style="text-align:left;">
                  <div class="field-group">
                    <label for="ilPhone">Telefone cadastrado *</label>
                    <input type="tel" id="ilPhone" placeholder="(84) 99999-9999" maxlength="16" required>
                  </div>
                  <button type="submit" class="btn btn-purple btn-full" style="margin-top:6px;">Entrar com meu Telefone →</button>
                </form>
              </div>
            </div>
          </section>
        </div>
      `;

      attachPhoneMask(document.getElementById("irPhone"));
      attachPhoneMask(document.getElementById("ilPhone"));

      document.querySelectorAll("#inlineAuthTabs [data-ia]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const isReg = btn.dataset.ia === "reg";
          document.querySelectorAll("#inlineAuthTabs [data-ia]").forEach((b) => b.classList.toggle("active", b === btn));
          document.getElementById("inlineRegForm").classList.toggle("hidden", !isReg);
          document.getElementById("inlineLogForm").classList.toggle("hidden", isReg);
          document.getElementById("inlineAuthErr").classList.add("hidden");
        });
      });

      document.getElementById("inlineRegForm").addEventListener("submit", async (e) => {
        e.preventDefault();
        const err = document.getElementById("inlineAuthErr");
        err.classList.add("hidden");
        if (S.getBackendMode() === "supabase") {
          document.getElementById("regName").value = document.getElementById("irName").value;
          document.getElementById("regPhone").value = document.getElementById("irPhone").value;
          document.getElementById("regAddress").value = document.getElementById("irAddress").value;
          openAuthModal("register");
          return;
        }
        try {
          const res = await S.registerOrUpdateAccount({
            name: document.getElementById("irName").value,
            phone: document.getElementById("irPhone").value,
            address: document.getElementById("irAddress").value
          });
          showToast(res.isExisting ? `Bem-vindo(a) de volta, ${S.firstName(res.account.name)}!` : `Conta criada para ${S.firstName(res.account.name)}!`);
          renderAccountView();
        } catch (ex) {
          err.textContent = ex.message;
          err.classList.remove("hidden");
        }
      });

      document.getElementById("inlineLogForm").addEventListener("submit", async (e) => {
        e.preventDefault();
        const err = document.getElementById("inlineAuthErr");
        err.classList.add("hidden");
        if (S.getBackendMode() === "supabase") {
          document.getElementById("loginPhone").value = document.getElementById("ilPhone").value;
          openAuthModal("login");
          return;
        }
        try {
          const res = await S.loginByPhone(document.getElementById("ilPhone").value);
          showToast(`Olá, ${S.firstName(res.account.name)}! Pedidos carregados.`);
          renderAccountView();
        } catch (ex) {
          err.textContent = ex.message;
          err.classList.remove("hidden");
        }
      });
      return;
    }

    const orders = S.getOrders();
    const totalSpent = orders.reduce((acc, o) => acc + Number(o.subtotal || 0), 0);
    const favProducts = S.getFavorites()
      .map((id) => D.CATALOG.find((p) => p.id === id))
      .filter(Boolean);

    mainEl.innerHTML = `
      <div class="app-view">
        <section class="sub-banner">
          <div class="container">
            <h1>Minha Conta</h1>
            <nav class="breadcrumb-pill"><a href="#inicio">Início</a><span class="sep">/</span><span>Minha Conta</span></nav>
          </div>
        </section>

        <section class="section-tight section-white">
          <div class="container account-layout">
            <!-- Cartão de Perfil Lateral -->
            <aside class="profile-card">
              <div class="profile-avatar-lg">${S.escapeHtml(S.getInitials(account.name))}</div>
              <h2>${S.escapeHtml(account.name)}</h2>
              <p class="profile-phone">${S.escapeHtml(S.formatPhone(account.phone))}</p>
              <p class="profile-since">Cliente desde ${S.escapeHtml(S.formatDateShort(account.createdAt))}</p>

              <div class="sync-badge ${S.getBackendMode() !== "device" ? "" : "local"}">
                ${
                  S.getBackendMode() === "supabase"
                    ? "● Sincronizado na Nuvem (Supabase)"
                    : S.getBackendMode() === "local-server"
                    ? "● Sincronizado com servidor local"
                    : "● Salvo neste dispositivo"
                }
              </div>

              <div style="display:flex;flex-direction:column;gap:10px;">
                <a href="#pedidos" class="btn btn-purple btn-full btn-sm">Ver Meus Pedidos (${orders.length})</a>
                <button type="button" class="btn btn-soft btn-full btn-sm" id="accSwitchBtn">Trocar de Conta</button>
                <button type="button" class="btn btn-danger-soft btn-full btn-sm" id="accLogoutBtn">Sair da Conta</button>
              </div>
            </aside>

            <!-- Coluna Principal da Conta -->
            <div>
              <div class="kpi-grid-3">
                <div class="kpi-tile"><span>Pedidos Registrados</span><strong>${orders.length}</strong></div>
                <div class="kpi-tile"><span>Total em Pedidos</span><strong class="pink">${S.money(totalSpent)}</strong></div>
                <div class="kpi-tile"><span>Produtos Favoritos</span><strong>${favProducts.length}</strong></div>
              </div>

              <!-- Editar Dados e Endereço Padrão -->
              <div class="panel-card">
                <div class="panel-card-head">
                  <h3>Meus Dados &amp; Endereço Padrão</h3>
                </div>
                <form id="profileEditForm" class="form-stack">
                  <div class="form-grid-2">
                    <div class="field-group">
                      <label for="peName">Nome completo *</label>
                      <input type="text" id="peName" value="${S.escapeHtml(account.name)}" required>
                    </div>
                    <div class="field-group">
                      <label for="pePhone">Telefone (identificador da conta)</label>
                      <input type="tel" id="pePhone" value="${S.escapeHtml(S.formatPhone(account.phone))}" disabled style="background:var(--bg-soft);color:var(--text-muted);">
                    </div>
                  </div>
                  <div class="form-grid-2">
                    <div class="field-group">
                      <label for="peAddress">Endereço padrão (Rua e nº)</label>
                      <input type="text" id="peAddress" value="${S.escapeHtml(account.address || "")}" placeholder="Ex: Rua das Flores, 120">
                    </div>
                    <div class="field-group">
                      <label for="peNeighborhood">Bairro</label>
                      <input type="text" id="peNeighborhood" value="${S.escapeHtml(account.neighborhood || "")}" placeholder="Ex: Centro">
                    </div>
                  </div>
                  <div class="field-group">
                    <label for="peReference">Ponto de referência</label>
                    <input type="text" id="peReference" value="${S.escapeHtml(account.reference || "")}" placeholder="Ex: Próximo à praça">
                  </div>
                  <div style="margin-top:6px;">
                    <button type="submit" class="btn btn-pink">Salvar Alterações</button>
                  </div>
                </form>
              </div>

              <!-- Favoritos -->
              <div class="panel-card">
                <div class="panel-card-head">
                  <h3>Meus Favoritos</h3>
                  <a href="#cardapio" style="font-size:0.86rem;font-weight:700;color:var(--pink);">Ver cardápio →</a>
                </div>
                ${
                  favProducts.length === 0
                    ? `<p style="color:var(--text-muted);font-size:0.9rem;">Clique no coração ♡ em qualquer produto do cardápio para salvá-lo aqui.</p>`
                    : `<div class="products-grid-3" id="accFavGrid">${favProducts.map(renderProductCard).join("")}</div>`
                }
              </div>
            </div>
          </div>
        </section>
      </div>
    `;

    const favGrid = document.getElementById("accFavGrid");
    if (favGrid) bindProductCards(favGrid);

    document.getElementById("accSwitchBtn").addEventListener("click", () => openAuthModal("login"));
    document.getElementById("accLogoutBtn").addEventListener("click", () => {
      S.logout();
      showToast("Você saiu da sua conta.");
      renderAccountView();
    });

    document.getElementById("profileEditForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      try {
        await S.registerOrUpdateAccount({
          name: document.getElementById("peName").value,
          phone: account.phone,
          address: document.getElementById("peAddress").value,
          neighborhood: document.getElementById("peNeighborhood").value,
          reference: document.getElementById("peReference").value
        });
        showToast("Dados da conta atualizados com sucesso!");
        renderAccountView();
      } catch (err) {
        showToast(err.message || "Erro ao salvar dados.");
      }
    });
  }

  // =========================================================================
  // Roteamento SPA & Eventos Globais
  // =========================================================================
  function renderCurrentRoute() {
    const { view, p1, p2 } = parseRoute();
    syncChrome();

    switch (view) {
      case "cardapio":
        renderCatalogView(p1);
        break;
      case "montar":
        renderBuilderView(p1, p2);
        break;
      case "premium":
        renderPremiumView(p1);
        break;
      case "carrinho":
        renderCartView();
        break;
      case "pedidos":
        renderOrdersView();
        if (S.getCurrentAccount()) {
          S.refreshOrdersSilent();
        }
        break;
      case "conta":
        renderAccountView();
        break;
      default:
        renderHomeView();
    }
    scheduleCustomerLiveSync();
  }

  // ---- Sincronização em tempo real do status dos pedidos do cliente ----
  let customerSyncTimer = null;
  const CUSTOMER_STATUS_LABELS = {
    enviado: "Recebido pela loja",
    preparando: "🥣 Em Preparo",
    saiu: "🛵 Pronto / Saiu p/ Entrega",
    concluido: "✓ Concluído",
    cancelado: "✕ Cancelado"
  };

  function hasActiveCustomerOrder() {
    return S.getOrders().some((o) => o.status === "enviado" || o.status === "preparando" || o.status === "saiu");
  }

  function scheduleCustomerLiveSync() {
    clearInterval(customerSyncTimer);
    if (!S.getCurrentAccount()) return;
    const { view } = parseRoute();
    // 2,5s quando o cliente está em Meus Pedidos ou tem pedido em andamento; 12s nas demais telas
    const intervalMs = view === "pedidos" || hasActiveCustomerOrder() ? 2500 : 12000;
    customerSyncTimer = setInterval(() => {
      if (!document.hidden && S.getCurrentAccount()) {
        S.refreshOrdersSilent();
      }
    }, intervalMs);
  }

  function refreshActiveOrderViewPreservingScroll() {
    const { view } = parseRoute();
    const activeTag = document.activeElement?.tagName;
    if (["INPUT", "TEXTAREA", "SELECT"].includes(activeTag)) return;
    if (view === "conta" || view === "inicio") {
      const y = window.scrollY;
      renderCurrentRoute();
      window.scrollTo(0, y);
    }
  }

  function bindGlobalEvents() {
    window.addEventListener("scroll", () => {
      document.getElementById("appTopbar").classList.toggle("scrolled", window.scrollY > 14);
    }, { passive: true });

    window.addEventListener("hashchange", renderCurrentRoute);
    window.addEventListener("brisa:cart-changed", syncChrome);
    window.addEventListener("brisa:auth-changed", () => {
      syncChrome();
      scheduleCustomerLiveSync();
    });
    window.addEventListener("brisa:orders-changed", () => {
      syncChrome();
      scheduleCustomerLiveSync();
      if (parseRoute().view === "pedidos") {
        const y = window.scrollY;
        renderOrdersView();
        window.scrollTo(0, y);
      }
    });
    window.addEventListener("brisa:order-status-changed", (e) => {
      const changes = (e.detail && e.detail.changes) || [];
      if (changes.length > 0) {
        const last = changes[0];
        const stText = CUSTOMER_STATUS_LABELS[last.nextStatus] || last.nextStatus;
        showToast(`Pedido #${last.order.id}: ${stText}!`);
        try {
          if (navigator.vibrate) navigator.vibrate(120);
        } catch {}
      }
      refreshActiveOrderViewPreservingScroll();
    });

    // Atualização instantânea entre abas/dispositivo (BroadcastChannel / storage) e ao voltar para a tela
    S.onOrderSyncSignal(() => {
      if (S.getCurrentAccount()) S.refreshOrdersSilent();
    });
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden && S.getCurrentAccount()) {
        S.refreshOrdersSilent();
      }
    });
    window.addEventListener("focus", () => {
      if (S.getCurrentAccount()) S.refreshOrdersSilent();
    });
    window.addEventListener("online", () => {
      if (S.getCurrentAccount()) S.refreshOrdersSilent();
    });

    // PWA Install Events (Android Chrome / Edge / Safari iPhone)
    window.addEventListener("beforeinstallprompt", (e) => {
      e.preventDefault();
      deferredInstallPrompt = e;
      updateInstallButtonsVisibility();
    });

    window.addEventListener("appinstalled", () => {
      deferredInstallPrompt = null;
      updateInstallButtonsVisibility();
      showToast("Brisa do Sol Açaí instalado na tela inicial!");
    });

    document.getElementById("topInstallAppBtn")?.addEventListener("click", triggerInstallApp);
    document.getElementById("footerInstallAppLink")?.addEventListener("click", (e) => {
      e.preventDefault();
      triggerInstallApp();
    });
    document.getElementById("closeInstallModalBtn")?.addEventListener("click", closeInstallAppModal);
    document.getElementById("installAppModal")?.addEventListener("click", (e) => {
      if (e.target.id === "installAppModal") closeInstallAppModal();
    });
    updateInstallButtonsVisibility();

    // Topbar Account Button
    document.getElementById("accountTriggerBtn").addEventListener("click", (e) => {
      e.stopPropagation();
      if (S.getCurrentAccount()) {
        document.getElementById("accountDropdown").classList.toggle("open");
      } else {
        openAuthModal("register");
      }
    });

    document.addEventListener("click", (e) => {
      const wrap = document.getElementById("accountMenuWrap");
      if (wrap && !wrap.contains(e.target)) {
        document.getElementById("accountDropdown").classList.remove("open");
      }
    });

    // Cart Drawer
    document.getElementById("openCartDrawerBtn").addEventListener("click", openCartDrawer);
    document.getElementById("closeCartDrawerBtn").addEventListener("click", closeCartDrawer);
    document.getElementById("floatingBackdrop").addEventListener("click", closeCartDrawer);
    document.getElementById("drawerGoCartBtn").addEventListener("click", closeCartDrawer);

    // Search Modal
    const searchModal = document.getElementById("searchModal");
    const searchInput = document.getElementById("globalSearchInput");
    const searchResults = document.getElementById("globalSearchResults");

    function renderSearch(q) {
      const term = (q || "").trim().toLowerCase();
      const hits = D.CATALOG.filter((p) => !term || `${p.name} ${p.categoryLabel} ${p.shortDesc}`.toLowerCase().includes(term)).slice(0, 6);
      if (!hits.length) {
        searchResults.innerHTML = `<p style="text-align:center;padding:24px;color:var(--text-muted);">Nenhum produto encontrado.</p>`;
        return;
      }
      searchResults.innerHTML = hits
        .map(
          (item) => `
        <a href="${item.route}" class="search-result-row" data-close-search>
          <div class="search-result-thumb" style="background:${item.tileBg}"><img src="${item.image}" alt="${item.name}"></div>
          <div style="flex:1;min-width:0;">
            <strong style="display:block;font-size:0.93rem;">${S.escapeHtml(item.name)}</strong>
            <small style="color:var(--text-muted);">${S.escapeHtml(item.categoryLabel)}</small>
          </div>
          <strong style="color:var(--pink);">${S.money(item.price)}</strong>
        </a>
      `
        )
        .join("");
      searchResults.querySelectorAll("[data-close-search]").forEach((a) => {
        a.addEventListener("click", () => {
          searchModal.classList.add("hidden");
          document.body.classList.remove("no-scroll");
        });
      });
    }

    document.getElementById("openSearchBtn").addEventListener("click", () => {
      searchModal.classList.remove("hidden");
      document.body.classList.add("no-scroll");
      searchInput.value = "";
      renderSearch("");
      setTimeout(() => searchInput.focus(), 60);
    });
    document.getElementById("closeSearchModalBtn").addEventListener("click", () => {
      searchModal.classList.add("hidden");
      document.body.classList.remove("no-scroll");
    });
    searchModal.addEventListener("click", (e) => {
      if (e.target === searchModal) {
        searchModal.classList.add("hidden");
        document.body.classList.remove("no-scroll");
      }
    });
    searchInput.addEventListener("input", () => renderSearch(searchInput.value));

    // Auth Modal Events
    attachPhoneMask(document.getElementById("regPhone"));
    attachPhoneMask(document.getElementById("loginPhone"));

    document.getElementById("closeAuthModalBtn").addEventListener("click", closeAuthModal);
    document.getElementById("authModal").addEventListener("click", (e) => {
      if (e.target.id === "authModal") closeAuthModal();
    });
    document.querySelectorAll("[data-auth-tab]").forEach((btn) => {
      btn.addEventListener("click", () => switchAuthTab(btn.dataset.authTab));
    });

    const authOtpState = { register: null, login: null };

    document.getElementById("authRegisterForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      const err = document.getElementById("authModalError");
      err.classList.add("hidden");
      const form = e.currentTarget;
      const phone = S.normalizePhone(document.getElementById("regPhone").value);
      const profile = {
        name: document.getElementById("regName").value,
        phone,
        address: document.getElementById("regAddress").value,
        neighborhood: document.getElementById("regNeighborhood").value
      };
      try {
        if (S.getBackendMode() === "supabase") {
          const pending = authOtpState.register;
          if (!pending || pending.phone !== phone) {
            await S.startPhoneOtp(phone);
            authOtpState.register = { phone, profile };
            document.getElementById("regOtpGroup").classList.remove("hidden");
            document.getElementById("regSubmitBtn").textContent = "Confirmar código e criar conta";
            err.textContent = "Código enviado por SMS. Confira suas mensagens.";
            err.classList.remove("hidden");
            return;
          }
          const res = await S.completePhoneOtp(phone, document.getElementById("regOtpCode").value, profile);
          authOtpState.register = null;
          form.reset();
          document.getElementById("regOtpGroup").classList.add("hidden");
          document.getElementById("regSubmitBtn").textContent = "Enviar código SMS →";
          closeAuthModal();
          showToast(`Conta pronta, ${S.firstName(res.account.name)}!`);
          renderCurrentRoute();
          return;
        }
        const res = await S.registerOrUpdateAccount(profile);
        closeAuthModal();
        showToast(res.isExisting ? `Bem-vindo(a) de volta, ${S.firstName(res.account.name)}!` : `Conta criada para ${S.firstName(res.account.name)}!`);
        renderCurrentRoute();
      } catch (ex) {
        if (S.getBackendMode() === "supabase" && authOtpState.register) {
          authOtpState.register = null;
          document.getElementById("regOtpCode").value = "";
          document.getElementById("regOtpGroup").classList.add("hidden");
          document.getElementById("regSubmitBtn").textContent = "Enviar código SMS →";
        }
        err.textContent = ex.message;
        err.classList.remove("hidden");
      }
    });

    document.getElementById("authLoginForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      const err = document.getElementById("authModalError");
      err.classList.add("hidden");
      const form = e.currentTarget;
      const phone = S.normalizePhone(document.getElementById("loginPhone").value);
      try {
        if (S.getBackendMode() === "supabase") {
          const pending = authOtpState.login;
          if (!pending || pending.phone !== phone) {
            await S.startPhoneOtp(phone);
            authOtpState.login = { phone };
            document.getElementById("loginOtpGroup").classList.remove("hidden");
            document.getElementById("loginSubmitBtn").textContent = "Confirmar código e entrar";
            err.textContent = "Código enviado por SMS. Confira suas mensagens.";
            err.classList.remove("hidden");
            return;
          }
          const res = await S.completePhoneOtp(phone, document.getElementById("loginOtpCode").value, null);
          authOtpState.login = null;
          form.reset();
          document.getElementById("loginOtpGroup").classList.add("hidden");
          document.getElementById("loginSubmitBtn").textContent = "Enviar código SMS →";
          closeAuthModal();
          showToast(`Olá, ${S.firstName(res.account.name)}! Histórico carregado.`);
          renderCurrentRoute();
          return;
        }
        const res = await S.loginByPhone(phone);
        closeAuthModal();
        showToast(`Olá, ${S.firstName(res.account.name)}! Histórico carregado.`);
        renderCurrentRoute();
      } catch (ex) {
        if (S.getBackendMode() === "supabase" && authOtpState.login) {
          authOtpState.login = null;
          document.getElementById("loginOtpCode").value = "";
          document.getElementById("loginOtpGroup").classList.add("hidden");
          document.getElementById("loginSubmitBtn").textContent = "Enviar código SMS →";
        }
        err.textContent = ex.message;
        err.classList.remove("hidden");
      }
    });

    // Receipt Modal
    document.getElementById("closeReceiptModalBtn").addEventListener("click", () => {
      document.getElementById("receiptModal").classList.add("hidden");
      document.body.classList.remove("no-scroll");
    });

    // Extra Modal
    document.getElementById("extraCancelBtn").addEventListener("click", closeExtraModal);
    document.getElementById("extraConfirmBtn").addEventListener("click", () => {
      const cb = pendingExtraCb;
      closeExtraModal();
      if (typeof cb === "function") cb();
    });

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        closeCartDrawer();
        closeAuthModal();
        closeExtraModal();
        closeInstallAppModal();
        searchModal.classList.add("hidden");
        document.getElementById("receiptModal").classList.add("hidden");
        document.body.classList.remove("no-scroll");
      }
    });
  }

  // Inicialização do App
  bindGlobalEvents();
  S.initSession().then(() => {
    renderCurrentRoute();
  });
})();
