// Avisos al celular: "Bus 907 hizo la preoperacional".
// El despachador toca "Activar avisos" una vez en su celular; desde ahí le llega
// una notificación cada vez que un conductor de su ruta hace la preoperacional,
// aunque el portal esté cerrado. La envía la función preop-avisos.
//
// Usa de app.js: SUPABASE_URL, getToken, showToast, hayConexionAhora,
// sinConexionError, cargarPreoperacionales, cargarCumplimiento, secPreoperacional.
(function () {
  const AVISOS_URL = `${SUPABASE_URL}/functions/v1/preop-avisos`;
  const card = document.getElementById("avisosCard");
  if (!card) return;
  const estadoEl = document.getElementById("avisosEstado");
  const textoEl = document.getElementById("avisosTexto");
  const btnActivar = document.getElementById("btnAvisosActivar");
  const btnProbar = document.getElementById("btnAvisosProbar");
  const btnQuitar = document.getElementById("btnAvisosQuitar");
  const appWrapEl = document.getElementById("appWrap");

  const esIOS = /iPhone|iPad|iPod/i.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const instalada = window.matchMedia?.("(display-mode: standalone)").matches || navigator.standalone === true;
  const soportado = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

  function b64urlABytes(s) {
    const b64 = s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4);
    const bin = atob(b64);
    return Uint8Array.from(bin, (c) => c.charCodeAt(0));
  }
  function mismaClave(sub, clave) {
    const k = sub?.options?.applicationServerKey;
    if (!k) return false;
    const a = new Uint8Array(k), b = b64urlABytes(clave);
    return a.length === b.length && a.every((x, i) => x === b[i]);
  }
  function nombreDispositivo() {
    const ua = navigator.userAgent;
    const so = /Android/i.test(ua) ? "Android" : esIOS ? "iPhone" : /Windows/i.test(ua) ? "Windows" : "Otro";
    const nav = /EdgA?\//.test(ua) ? "Edge" : /SamsungBrowser/.test(ua) ? "Samsung" : /CriOS|Chrome\//.test(ua) ? "Chrome"
      : /Firefox|FxiOS/.test(ua) ? "Firefox" : /Safari/.test(ua) ? "Safari" : "Navegador";
    return `${so} · ${nav}${instalada ? " · instalada" : ""}`;
  }

  async function llamar(action, extra) {
    if (!hayConexionAhora()) throw sinConexionError();
    const token = await getToken();
    if (!token) throw new Error("Tu sesión expiró, vuelve a iniciar sesión.");
    let res;
    try {
      res = await fetch(AVISOS_URL, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ action, ...(extra || {}) }),
      });
    } catch {
      throw new Error("No se pudo conectar con el servidor de avisos.");
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `Error ${res.status}`);
    return data;
  }

  async function suscripcionLocal() {
    if (!soportado) return null;
    const reg = await navigator.serviceWorker.getRegistration();
    return reg ? await reg.pushManager.getSubscription() : null;
  }

  function mostrar({ estado, clase, texto, activar = false, probar = false, quitar = false }) {
    estadoEl.textContent = estado;
    estadoEl.className = `avisos-estado ${clase || ""}`;
    textoEl.textContent = texto;
    btnActivar.classList.toggle("hidden", !activar);
    btnProbar.classList.toggle("hidden", !probar);
    btnQuitar.classList.toggle("hidden", !quitar);
  }

  let activoServidor = null; // lo último que dijo el servidor para este celular
  async function pintar() {
    if (!soportado) {
      if (esIOS && !instalada) {
        return mostrar({ estado: "Falta instalar", clase: "warn",
          texto: "En iPhone, primero instale el portal: toque Compartir (el cuadro con la flecha) y «Agregar a inicio». Abra el portal desde ese ícono y vuelva aquí para activar los avisos." });
      }
      return mostrar({ estado: "No disponible", clase: "warn",
        texto: "Este navegador no permite avisos. En Android abra el portal en Chrome." });
    }
    if (Notification.permission === "denied") {
      return mostrar({ estado: "Bloqueados", clase: "err",
        texto: "Los avisos están bloqueados en este celular. Para permitirlos: toque el candado junto a la dirección, luego Permisos › Notificaciones › Permitir, y recargue la página." });
    }
    const sub = await suscripcionLocal();
    if (sub && Notification.permission === "granted" && activoServidor !== false) {
      return mostrar({ estado: "Activados", clase: "ok",
        texto: "Le llega una notificación cada vez que un conductor de su ruta hace la preoperacional, aunque el portal esté cerrado.",
        probar: true, quitar: true });
    }
    return mostrar({ estado: "Apagados", clase: "",
      texto: "Active los avisos para que le llegue una notificación a este celular cada vez que un conductor haga la preoperacional, aunque el portal esté cerrado.",
      activar: true });
  }

  async function activar() {
    btnActivar.disabled = true;
    try {
      const permiso = await Notification.requestPermission();
      if (permiso !== "granted") {
        showToast("Sin permiso el celular no puede mostrar los avisos.", "err");
        return;
      }
      const reg = await navigator.serviceWorker.ready;
      const { clave } = await llamar("clave");
      let sub = await reg.pushManager.getSubscription();
      if (sub && !mismaClave(sub, clave)) { await sub.unsubscribe(); sub = null; }
      if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64urlABytes(clave) });
      await llamar("suscribir", { subscription: sub.toJSON(), dispositivo: nombreDispositivo() });
      activoServidor = true;
      try {
        await llamar("probar", { endpoint: sub.endpoint });
        showToast("Listo: avisos activados. Le enviamos uno de prueba.", "ok");
      } catch {
        showToast("Avisos activados.", "ok");
      }
    } catch (err) {
      showToast(err.message || "No se pudieron activar los avisos.", "err");
    } finally {
      btnActivar.disabled = false;
      pintar();
    }
  }

  async function probar() {
    btnProbar.disabled = true;
    try {
      const sub = await suscripcionLocal();
      if (!sub) throw new Error("Este celular no tiene los avisos activados.");
      await llamar("probar", { endpoint: sub.endpoint });
      showToast("Enviado. Debe llegarle en unos segundos.", "ok");
    } catch (err) {
      if (/ya no acepta|no tiene los avisos/i.test(err.message || "")) activoServidor = false;
      showToast(err.message || "No se pudo enviar la prueba.", "err");
    } finally {
      btnProbar.disabled = false;
      pintar();
    }
  }

  async function quitar() {
    btnQuitar.disabled = true;
    try {
      const sub = await suscripcionLocal();
      if (sub) {
        await llamar("quitar", { endpoint: sub.endpoint }).catch(() => null);
        await sub.unsubscribe();
      }
      activoServidor = null;
      showToast("Avisos desactivados en este celular.", "ok");
    } catch (err) {
      showToast(err.message || "No se pudieron desactivar.", "err");
    } finally {
      btnQuitar.disabled = false;
      pintar();
    }
  }

  // Al entrar: si este celular ya tenía avisos, se le recuerda al servidor
  // (por si cambió la ruta de la cuenta) y se pinta el estado.
  async function alEntrar() {
    try {
      const sub = await suscripcionLocal();
      if (sub && Notification.permission === "granted") {
        await llamar("suscribir", { subscription: sub.toJSON(), dispositivo: nombreDispositivo() });
        activoServidor = true;
      }
    } catch { /* sin conexión: se intenta la próxima vez */ }
    pintar();
    if (location.hash === "#preoperacional") abrirPreoperacional();
  }

  function abrirPreoperacional() {
    const tab = document.querySelector('.section-tab[data-section="preoperacional"]');
    if (tab && !tab.classList.contains("hidden")) tab.click();
    if (location.hash) history.replaceState(null, "", location.pathname + location.search);
  }

  btnActivar.addEventListener("click", activar);
  btnProbar.addEventListener("click", probar);
  btnQuitar.addEventListener("click", quitar);

  // Al cerrar sesión, este celular deja de recibir avisos.
  document.getElementById("btnLogout")?.addEventListener("click", async () => {
    try { const sub = await suscripcionLocal(); if (sub) await sub.unsubscribe(); } catch { /* nada */ }
    activoServidor = null;
  });

  // Cuando se muestra el portal (después de iniciar sesión).
  let yaEntro = false;
  const revisarEntrada = () => {
    if (!yaEntro && !appWrapEl.classList.contains("hidden")) { yaEntro = true; alEntrar(); }
    if (appWrapEl.classList.contains("hidden")) yaEntro = false;
  };
  new MutationObserver(revisarEntrada).observe(appWrapEl, { attributes: true, attributeFilter: ["class"] });
  revisarEntrada();

  // Mensajes del service worker: llegó un aviso con el portal abierto, o tocaron
  // la notificación y el portal ya estaba abierto.
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.addEventListener("message", (event) => {
      const d = event.data || {};
      if (d.type === "PREOP_NUEVA") {
        if (!secPreoperacional.classList.contains("hidden")) { cargarPreoperacionales(); cargarCumplimiento(); }
        if (d.title) showToast(d.title, d.tipo === "prueba" ? "ok" : "");
      }
      if (d.type === "ABRIR_PREOP") abrirPreoperacional();
    });
  }
})();
