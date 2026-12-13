// Avisos al celular: "Bus 907 hizo la preoperacional".
// El despachador toca "Activar avisos" una vez en su celular; desde ahí le llega
// una notificación cada vez que un conductor de su ruta hace la preoperacional,
// aunque el portal esté cerrado. La envía la función preop-avisos.
//
// Al entrar al portal, si este celular todavía no tiene los avisos, aparece una
// ventana encima de la pantalla invitando a activarlos (v1.16.1). "Ahora no" la
// esconde hasta el día siguiente.
//
// Usa de app.js: SUPABASE_URL, getToken, showToast, hayConexionAhora,
// sinConexionError, cargarPreoperacionales, cargarCumplimiento, secPreoperacional,
// currentData, hoyISO. app.js avisa con el evento "portal:datos" cuando ya cargó
// los datos de la cuenta.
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

  // Ventana que aparece al entrar.
  const modal = document.getElementById("avisosModal");
  const modalTitulo = document.getElementById("avisosModalTitle");
  const modalTexto = document.getElementById("avisosModalTexto");
  const modalEjemplos = document.getElementById("avisosModalEjemplos");
  const modalPasos = document.getElementById("avisosModalPasos");
  const btnModalActivar = document.getElementById("btnAvisosModalActivar");
  const btnModalLuego = document.getElementById("btnAvisosModalLuego");
  const btnModalCerrar = document.getElementById("avisosModalClose");
  const CLAVE_POSPUESTO = "portal-avisos-pospuesto"; // guarda la fecha del "Ahora no"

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

  let activoServidor = null; // lo último que dijo el servidor para este celular

  // En qué quedó este celular: activados, apagados, bloqueados, instalar
  // (iPhone sin instalar el portal) o no_disponible.
  async function calcularEstado() {
    if (!soportado) return esIOS && !instalada ? "instalar" : "no_disponible";
    if (Notification.permission === "denied") return "bloqueados";
    const sub = await suscripcionLocal();
    if (sub && Notification.permission === "granted" && activoServidor !== false) return "activados";
    return "apagados";
  }

  // Pasos para desbloquear, según el celular y cómo abrió el portal.
  function pasosDesbloquear() {
    if (esIOS) {
      return ["Abra «Ajustes» del iPhone › «Notificaciones».",
        "Busque el portal en la lista y prenda «Permitir notificaciones».",
        "Vuelva a abrir el portal."];
    }
    if (instalada) {
      return ["Mantenga el dedo sobre el ícono del portal › «Información de la app».",
        "Toque «Notificaciones» y prenda «Permitir».",
        "Vuelva a abrir el portal."];
    }
    return ["Toque el candado junto a la dirección de la página.",
      "Toque «Permisos» › «Notificaciones» › «Permitir».",
      "Recargue la página."];
  }
  const PASOS_INSTALAR = [
    "Toque Compartir (el cuadro con la flecha hacia arriba).",
    "Toque «Agregar a inicio».",
    "Abra el portal desde ese ícono nuevo y toque «Activar avisos».",
  ];

  // ---------- Tarjeta de la pestaña Preoperacional ----------
  function mostrar({ estado, clase, texto, activar = false, probar = false, quitar = false }) {
    estadoEl.textContent = estado;
    estadoEl.className = `avisos-estado ${clase || ""}`;
    textoEl.textContent = texto;
    btnActivar.classList.toggle("hidden", !activar);
    btnProbar.classList.toggle("hidden", !probar);
    btnQuitar.classList.toggle("hidden", !quitar);
  }

  async function pintar() {
    const estado = await calcularEstado();
    if (estado === "instalar") {
      return mostrar({ estado: "Falta instalar", clase: "warn",
        texto: "En iPhone, primero instale el portal: toque Compartir (el cuadro con la flecha) y «Agregar a inicio». Abra el portal desde ese ícono y vuelva aquí para activar los avisos." });
    }
    if (estado === "no_disponible") {
      return mostrar({ estado: "No disponible", clase: "warn",
        texto: "Este navegador no permite avisos. En Android abra el portal en Chrome." });
    }
    if (estado === "bloqueados") {
      return mostrar({ estado: "Bloqueados", clase: "err",
        texto: `Los avisos están bloqueados en este celular. Para permitirlos: ${pasosDesbloquear().join(" ")}` });
    }
    if (estado === "activados") {
      return mostrar({ estado: "Activados", clase: "ok",
        texto: "Le llega una notificación cada vez que un conductor de su ruta hace la preoperacional, aunque el portal esté cerrado.",
        probar: true, quitar: true });
    }
    return mostrar({ estado: "Apagados", clase: "",
      texto: "Active los avisos para que le llegue una notificación a este celular cada vez que un conductor haga la preoperacional, aunque el portal esté cerrado.",
      activar: true });
  }

  // Devuelve true si quedaron activados.
  async function activar(boton = btnActivar) {
    boton.disabled = true;
    let listo = false;
    try {
      const permiso = await Notification.requestPermission();
      if (permiso !== "granted") {
        showToast("Sin permiso el celular no puede mostrar los avisos.", "err");
        return false;
      }
      const reg = await navigator.serviceWorker.ready;
      const { clave } = await llamar("clave");
      let sub = await reg.pushManager.getSubscription();
      if (sub && !mismaClave(sub, clave)) { await sub.unsubscribe(); sub = null; }
      if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64urlABytes(clave) });
      await llamar("suscribir", { subscription: sub.toJSON(), dispositivo: nombreDispositivo() });
      activoServidor = true;
      listo = true;
      try {
        await llamar("probar", { endpoint: sub.endpoint });
        showToast("Listo: avisos activados. Le enviamos uno de prueba.", "ok");
      } catch {
        showToast("Avisos activados.", "ok");
      }
    } catch (err) {
      showToast(err.message || "No se pudieron activar los avisos.", "err");
    } finally {
      boton.disabled = false;
      pintar();
    }
    return listo;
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

  // ---------- Ventana encima de la pantalla al entrar ----------
  function pospuestoHoy() {
    try { return localStorage.getItem(CLAVE_POSPUESTO) === hoyISO(); } catch { return false; }
  }
  function posponerHastaManana() {
    try { localStorage.setItem(CLAVE_POSPUESTO, hoyISO()); } catch { /* sin almacenamiento: vuelve a salir */ }
  }

  function textoRutas() {
    const rutas = (currentData?.rutas || []).filter(Boolean);
    if (rutas.length === 1) return `de la ruta ${rutas[0]}`;
    if (rutas.length > 1) return `de las rutas ${rutas.join(", ")}`;
    return "de su ruta";
  }
  function busDeEjemplo() {
    const v = (currentData?.vehiculos || []).find((x) => x.interno);
    return v ? String(v.interno) : "907";
  }

  function pintarModal(estado) {
    const pasos = estado === "instalar" ? PASOS_INSTALAR : estado === "bloqueados" ? pasosDesbloquear() : [];
    modalPasos.replaceChildren(...pasos.map((p) => { const li = document.createElement("li"); li.textContent = p; return li; }));
    modalPasos.classList.toggle("hidden", pasos.length === 0);
    modalEjemplos.classList.toggle("hidden", estado !== "apagados");
    btnModalActivar.classList.toggle("hidden", estado !== "apagados");

    if (estado === "apagados") {
      const bus = busDeEjemplo();
      modalTitulo.textContent = "🔔 Active los avisos";
      modalTexto.textContent = `Le llega una notificación a este celular cada vez que un conductor ${textoRutas()} hace la preoperacional, aunque tenga el portal cerrado.`;
      document.getElementById("avisosEjemplo1").textContent = `✅ Bus ${bus} hizo la preoperacional`;
      document.getElementById("avisosEjemplo2").textContent = `⚠️ Bus ${bus}: preoperacional con fallas`;
      document.getElementById("avisosEjemplo3").textContent = `🛑 Bus ${bus}: preoperacional NO APTA`;
      btnModalLuego.textContent = "Ahora no";
    } else if (estado === "instalar") {
      modalTitulo.textContent = "🔔 Avisos de la preoperacional";
      modalTexto.textContent = "Para que le lleguen los avisos al iPhone, primero instale el portal:";
      btnModalLuego.textContent = "Entendido";
    } else if (estado === "bloqueados") {
      modalTitulo.textContent = "🔔 Los avisos están bloqueados";
      modalTexto.textContent = `Este celular no deja que el portal le avise cuando un conductor ${textoRutas()} hace la preoperacional. Para permitirlo:`;
      btnModalLuego.textContent = "Entendido";
    } else {
      modalTitulo.textContent = "🔔 Avisos de la preoperacional";
      modalTexto.textContent = "Este navegador no permite avisos. En un celular Android abra el portal en Chrome para recibirlos.";
      btnModalLuego.textContent = "Entendido";
    }
  }

  function cerrarModal(posponer) {
    if (posponer) posponerHastaManana();
    modal.classList.add("hidden");
  }

  async function ofrecerAlEntrar() {
    await entrada; // que termine de revisar si este celular ya tenía avisos
    if (!currentData || currentData.tiene_preoperacional === false) return;
    if (appWrapEl.classList.contains("hidden") || pospuestoHoy()) return;
    const estado = await calcularEstado();
    if (estado === "activados") return;
    if (document.querySelector(".modal-overlay:not(.hidden)")) return; // no tapar otra ventana
    pintarModal(estado);
    modal.classList.remove("hidden");
  }

  btnModalActivar.addEventListener("click", async () => {
    const listo = await activar(btnModalActivar);
    if (listo) return cerrarModal(false);
    const estado = await calcularEstado();
    if (estado === "activados") return cerrarModal(false);
    pintarModal(estado); // p. ej. dijo "Bloquear": ahora le muestra cómo desbloquear
  });
  btnModalLuego.addEventListener("click", () => cerrarModal(true));
  btnModalCerrar.addEventListener("click", () => cerrarModal(true));
  modal.addEventListener("click", (ev) => { if (ev.target === modal) cerrarModal(true); });
  document.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape" && !modal.classList.contains("hidden")) cerrarModal(true);
  });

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
    await pintar();
    if (location.hash === "#preoperacional") abrirPreoperacional();
  }

  function abrirPreoperacional() {
    const tab = document.querySelector('.section-tab[data-section="preoperacional"]');
    if (tab && !tab.classList.contains("hidden")) tab.click();
    if (location.hash) history.replaceState(null, "", location.pathname + location.search);
  }

  btnActivar.addEventListener("click", () => activar(btnActivar));
  btnProbar.addEventListener("click", probar);
  btnQuitar.addEventListener("click", quitar);

  // Al cerrar sesión, este celular deja de recibir avisos.
  document.getElementById("btnLogout")?.addEventListener("click", async () => {
    modal.classList.add("hidden");
    try { const sub = await suscripcionLocal(); if (sub) await sub.unsubscribe(); } catch { /* nada */ }
    activoServidor = null;
  });

  // Cuando se muestra el portal (después de iniciar sesión). La ventana se
  // ofrece cuando app.js termina de cargar los datos de la cuenta (así sabe la
  // ruta y si la cuenta tiene preoperacional).
  let yaEntro = false;
  let porOfrecer = false;
  let entrada = Promise.resolve();
  const revisarEntrada = () => {
    if (!yaEntro && !appWrapEl.classList.contains("hidden")) { yaEntro = true; porOfrecer = true; entrada = alEntrar(); }
    if (appWrapEl.classList.contains("hidden")) { yaEntro = false; porOfrecer = false; modal.classList.add("hidden"); }
  };
  new MutationObserver(revisarEntrada).observe(appWrapEl, { attributes: true, attributeFilter: ["class"] });
  revisarEntrada();
  document.addEventListener("portal:datos", () => {
    if (porOfrecer) { porOfrecer = false; ofrecerAlEntrar(); }
  });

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
