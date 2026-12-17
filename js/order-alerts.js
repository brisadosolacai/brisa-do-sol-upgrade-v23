/**
 * Brisa do Sol Açaí — Motor de Alertas Chamativos de Novo Pedido (Celular & Desktop)
 * Camada 1 (Painel Aberto / Modo Plantão):
 *   - Web Audio API (3 toques altos sintetizados: Campainha Delivery, Sirene Urgente, Sino Clássico)
 *   - Vibração forte no celular (navigator.vibrate) com repetição automática até aceitar
 *   - Notificação nativa do celular (Notification API / Service Worker)
 *   - Screen Wake Lock (mantém a tela ligada no balcão)
 *   - Título da aba piscando + Badge numérico no ícone do PWA (setAppBadge)
 * Camada 2 (Tela Bloqueada / App Fechado):
 *   - Push gratuito com Prioridade Máxima (Urgente) via ntfy.sh (Android & iPhone)
 */
window.BRISA_ALERTS = (function () {
  const PREFS_KEY = "brisa_admin_alert_prefs_v1";

  const DEFAULT_PREFS = {
    enabled: true,
    soundStyle: "ifood", // ifood | sirene | sino
    repeatUntilAccepted: true,
    vibrate: true,
    wakeLock: false,
    ntfyTopicOverride: ""
  };

  let audioCtx = null;
  let audioUnlocked = false;
  let repeatTimer = null;
  let titleBlinkTimer = null;
  let wakeLockSentinel = null;
  const originalTitle = document.title || "Painel do Lojista | Brisa do Sol Açaí";

  // ---- Preferências ----
  function getPrefs() {
    try {
      const parsed = JSON.parse(localStorage.getItem(PREFS_KEY) || "{}");
      return { ...DEFAULT_PREFS, ...(parsed && typeof parsed === "object" ? parsed : {}) };
    } catch {
      return { ...DEFAULT_PREFS };
    }
  }

  function savePrefs(partial) {
    const next = { ...getPrefs(), ...(partial || {}) };
    localStorage.setItem(PREFS_KEY, JSON.stringify(next));
    return next;
  }

  function getNtfyTopic() {
    const prefs = getPrefs();
    const override = String(prefs.ntfyTopicOverride || "").trim();
    if (override) return sanitizeTopic(override);
    const cfgTopic = String(window.BRISA_CLOUD_CONFIG?.ntfyTopic || "").trim();
    return sanitizeTopic(cfgTopic);
  }

  function sanitizeTopic(raw) {
    return String(raw || "")
      .trim()
      .replace(/^https?:\/\/ntfy\.sh\//i, "")
      .replace(/[^a-zA-Z0-9_-]/g, "")
      .slice(0, 64);
  }

  // ---- Áudio Web Audio API (100% offline, alto e chamativo) ----
  function ensureAudioContext() {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    if (!audioCtx) {
      audioCtx = new Ctx();
    }
    if (audioCtx.state === "suspended") {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  function unlockAudio() {
    try {
      const ctx = ensureAudioContext();
      if (!ctx) return false;
      // Pulso silencioso mínimo para desbloquear áudio no iOS Safari / Android Chrome
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      gain.gain.value = 0.0001;
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.02);
      audioUnlocked = true;
      return true;
    } catch {
      return false;
    }
  }

  function isAudioUnlocked() {
    return audioUnlocked && audioCtx && audioCtx.state === "running";
  }

  function playTone(ctx, freq, startOffset, duration, type, peakGain) {
    const now = ctx.currentTime + startOffset;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type || "triangle";
    osc.frequency.setValueAtTime(freq, now);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(peakGain || 0.35, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.03);
  }

  function playAlertSound(styleOverride) {
    const prefs = getPrefs();
    const style = styleOverride || prefs.soundStyle || "ifood";
    const ctx = ensureAudioContext();
    if (!ctx) return;

    try {
      if (style === "sirene") {
        // Sirene urgente chamativa (dois ciclos rápidos ascendentes)
        [0, 0.45, 0.9].forEach((offset) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          const t0 = ctx.currentTime + offset;
          osc.type = "sawtooth";
          osc.frequency.setValueAtTime(720, t0);
          osc.frequency.linearRampToValueAtTime(1280, t0 + 0.2);
          osc.frequency.linearRampToValueAtTime(840, t0 + 0.38);

          gain.gain.setValueAtTime(0.001, t0);
          gain.gain.linearRampToValueAtTime(0.28, t0 + 0.03);
          gain.gain.linearRampToValueAtTime(0.26, t0 + 0.33);
          gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.41);

          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(t0);
          osc.stop(t0 + 0.43);
        });
      } else if (style === "sino") {
        // Sino de balcão clássico (Ding-Dong cristalino 2x)
        [0, 0.65].forEach((offset) => {
          playTone(ctx, 1174.66, offset, 0.42, "sine", 0.42); // D6
          playTone(ctx, 2349.32, offset, 0.22, "sine", 0.14); // harmônico
          playTone(ctx, 880.0, offset + 0.22, 0.5, "sine", 0.38); // A5
        });
      } else {
        // Padrão "ifood": Campainha Delivery Chamativa (arpejo ascendente vibrante + sino duplo)
        // Ciclo 1
        playTone(ctx, 783.99, 0.0, 0.22, "triangle", 0.38); // G5
        playTone(ctx, 987.77, 0.12, 0.22, "triangle", 0.40); // B5
        playTone(ctx, 1174.66, 0.24, 0.26, "triangle", 0.42); // D6
        playTone(ctx, 1567.98, 0.36, 0.42, "sine", 0.45); // G6
        playTone(ctx, 3135.96, 0.36, 0.22, "sine", 0.15); // brilho metálico
        // Ciclo 2 (eco imediato para chamar atenção)
        playTone(ctx, 1174.66, 0.78, 0.24, "triangle", 0.40);
        playTone(ctx, 1567.98, 0.92, 0.52, "sine", 0.46);
        playTone(ctx, 3135.96, 0.92, 0.26, "sine", 0.16);
      }
      audioUnlocked = true;
    } catch {}
  }

  // ---- Vibração Forte no Celular ----
  function vibrateStrong() {
    const prefs = getPrefs();
    if (!prefs.vibrate) return;
    if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
      try {
        navigator.vibrate([420, 120, 420, 120, 720, 150, 420]);
      } catch {}
    }
  }

  function stopVibration() {
    if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
      try {
        navigator.vibrate(0);
      } catch {}
    }
  }

  // ---- Alarme Repetitivo até Aceitar ----
  function startAlarmLoop(pendingCount) {
    stopAlarmLoop();
    const prefs = getPrefs();
    if (!prefs.enabled) return;

    playAlertSound();
    vibrateStrong();
    startTitleBlink(pendingCount || 1);
    setAppBadge(pendingCount || 1);

    if (prefs.repeatUntilAccepted) {
      repeatTimer = setInterval(() => {
        playAlertSound();
        vibrateStrong();
      }, 4500);
    }
  }

  function stopAlarmLoop() {
    clearInterval(repeatTimer);
    repeatTimer = null;
    stopVibration();
    stopTitleBlink();
  }

  // ---- Título Piscante & App Badge ----
  function startTitleBlink(count) {
    stopTitleBlink();
    let toggle = false;
    const label = count > 1 ? `🚨 ${count} NOVOS PEDIDOS!` : "🚨 NOVO PEDIDO CHEGOU!";
    document.title = label;
    titleBlinkTimer = setInterval(() => {
      toggle = !toggle;
      document.title = toggle ? `🔔 (${count}) ACEITAR — Brisa do Sol` : label;
    }, 900);
  }

  function stopTitleBlink() {
    clearInterval(titleBlinkTimer);
    titleBlinkTimer = null;
    document.title = originalTitle;
  }

  function setAppBadge(count) {
    try {
      if (typeof navigator !== "undefined" && typeof navigator.setAppBadge === "function") {
        if (count > 0) navigator.setAppBadge(count).catch(() => {});
        else if (typeof navigator.clearAppBadge === "function") navigator.clearAppBadge().catch(() => {});
      }
    } catch {}
  }

  // ---- Notificação Nativa do Celular / Navegador ----
  function getNotificationPermission() {
    if (typeof window === "undefined" || !("Notification" in window) || !window.isSecureContext) return "unsupported";
    return Notification.permission; // granted | default | denied
  }

  async function requestNotificationPermission() {
    if (!("Notification" in window) || !window.isSecureContext) return "unsupported";
    if (Notification.permission === "granted") return "granted";
    try {
      return await Notification.requestPermission();
    } catch {
      return Notification.permission;
    }
  }

  async function showNativeOrderNotification(order) {
    if (getNotificationPermission() !== "granted") return false;
    const totalStr = Number(order.subtotal || 0).toLocaleString("pt-BR", {
      style: "currency",
      currency: "BRL"
    });
    const modeLabel = order.mode === "retirada" ? "Retirada" : "Delivery";
    const itemsSummary = (order.items || [])
      .map((i) => `${i.qty}x ${i.name}`)
      .slice(0, 3)
      .join(", ");

    const title = `🚨 NOVO PEDIDO #${order.id} — ${totalStr}!`;
    const options = {
      body: `${order.customerName} • ${modeLabel} (${order.payment || "Pix"})\n${itemsSummary}`,
      icon: "assets/images/icon-192.png",
      badge: "assets/images/icon-192.png",
      vibrate: [400, 120, 400, 120, 700],
      tag: `brisa-order-${order.id}`,
      renotify: true,
      requireInteraction: true,
      data: { url: "./lojista.html", orderId: order.id }
    };

    try {
      if ("serviceWorker" in navigator) {
        const reg = await navigator.serviceWorker.getRegistration();
        if (reg && typeof reg.showNotification === "function") {
          await reg.showNotification(title, options);
          return true;
        }
      }
      const n = new Notification(title, options);
      n.onclick = () => {
        window.focus();
        n.close();
      };
      return true;
    } catch {
      return false;
    }
  }

  // ---- Screen Wake Lock (Modo Balcão — Tela Sempre Ligada) ----
  function isWakeLockSupported() {
    return typeof navigator !== "undefined" && "wakeLock" in navigator;
  }

  function isWakeLockActive() {
    return Boolean(wakeLockSentinel && !wakeLockSentinel.released);
  }

  async function setWakeLock(enable) {
    if (!isWakeLockSupported()) return false;
    if (!enable) {
      if (wakeLockSentinel) {
        try {
          await wakeLockSentinel.release();
        } catch {}
        wakeLockSentinel = null;
      }
      return false;
    }
    try {
      wakeLockSentinel = await navigator.wakeLock.request("screen");
      wakeLockSentinel.addEventListener("release", () => {
        wakeLockSentinel = null;
      });
      return true;
    } catch {
      return false;
    }
  }

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && getPrefs().wakeLock && !isWakeLockActive()) {
      setWakeLock(true);
    }
  });

  // ---- Camada 2: Push Remoto Instantâneo com Tela Bloqueada via ntfy.sh ----
  function getPanelUrl() {
    try {
      if (window.location.protocol.startsWith("http")) {
        return new URL("lojista.html", window.location.href).href;
      }
    } catch {}
    return "";
  }

  async function sendRemotePushAlert(order, customTopic, options) {
    const topic = sanitizeTopic(customTopic || getNtfyTopic());
    if (!topic) return { ok: false, skipped: true };

    const opts = options && typeof options === "object" ? options : {};
    const delayStr = opts.delay ? String(opts.delay).trim() : "";

    const totalStr = Number(order.subtotal || 0).toLocaleString("pt-BR", {
      style: "currency",
      currency: "BRL"
    });
    const modeLabel = order.mode === "retirada" ? "RETIRADA NO LOCAL" : "DELIVERY";
    const itemsLines = (order.items || []).map(
      (i) => `• ${i.qty}x ${i.name} (${Number(i.unitPrice * i.qty).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })})`
    );

    const bodyLines = [
      `Cliente: ${order.customerName} (${order.phone || ""})`,
      `Modalidade: ${modeLabel}${order.mode === "delivery" && order.address ? " — " + order.address : ""}${order.neighborhood ? " (" + order.neighborhood + ")" : ""}`,
      `Pagamento: ${order.payment || "Pix"}${order.changeFor ? " | Troco: " + order.changeFor : ""}`,
      itemsLines.length ? `Itens:\n${itemsLines.join("\n")}` : "",
      `TOTAL: ${totalStr}`
    ].filter(Boolean);

    const title = `NOVO PEDIDO #${order.id} — ${totalStr}!`;
    const message = bodyLines.join("\n");
    const panelUrl = getPanelUrl();
    const validPublicPanelUrl =
      panelUrl && panelUrl.startsWith("https://") && !panelUrl.includes("127.0.0.1") && !panelUrl.includes("localhost")
        ? panelUrl
        : "";

    // 1. Publicação oficial JSON (suporta priority: 5 numérico, delay no servidor e botão de ação;
    //    sem keepalive:true que pode falhar silenciosamente no iOS Safari em requisições cross-origin)
    const jsonPayload = {
      topic,
      title,
      message,
      priority: 5,
      tags: ["rotating_light", "icecream", "moneybag"]
    };
    if (delayStr) jsonPayload.delay = delayStr;
    if (validPublicPanelUrl) {
      jsonPayload.click = validPublicPanelUrl;
      jsonPayload.actions = [{ action: "view", label: "Abrir Painel", url: validPublicPanelUrl }];
    }

    try {
      const res = await fetch("https://ntfy.sh/", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(jsonPayload)
      });
      if (res.ok) return { ok: true, status: res.status };
    } catch {}

    // 2. Fallback simples via query parameters (sem preflight CORS)
    const params = new URLSearchParams({
      title,
      priority: "5",
      tags: "rotating_light,icecream,moneybag"
    });
    if (delayStr) params.set("delay", delayStr);
    if (validPublicPanelUrl) params.set("click", validPublicPanelUrl);

    try {
      const res = await fetch(`https://ntfy.sh/${encodeURIComponent(topic)}?${params.toString()}`, {
        method: "POST",
        body: message
      });
      return { ok: res.ok, status: res.status };
    } catch (err) {
      return { ok: false, error: err?.message || "Falha de conexão com ntfy.sh" };
    }
  }

  return {
    getPrefs,
    savePrefs,
    getNtfyTopic,
    sanitizeTopic,
    unlockAudio,
    isAudioUnlocked,
    playAlertSound,
    vibrateStrong,
    stopVibration,
    startAlarmLoop,
    stopAlarmLoop,
    setAppBadge,
    getNotificationPermission,
    requestNotificationPermission,
    showNativeOrderNotification,
    isWakeLockSupported,
    isWakeLockActive,
    setWakeLock,
    sendRemotePushAlert
  };
})();
