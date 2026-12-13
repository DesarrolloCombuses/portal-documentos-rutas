// Portal de Documentos por Ruta · Combuses
// Habla unicamente con la edge function portal-rutas-documentos (nunca toca
// las tablas de flota/conductores directo), que resuelve la ruta permitida
// contra public.portal_coordinadores usando el usuario logueado.

const SUPABASE_URL = "https://cbplebkmxrkaafqdhiyi.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_DZCceNTENY4ViP17-eZrGg_bdMElZ9X";
const FUNCTION_URL = `${SUPABASE_URL}/functions/v1/portal-rutas-documentos`;

// Categorias de licencia de conduccion vigentes en Colombia para transporte
// publico de pasajeros (Ministerio de Transporte). C2 es la que exige un bus
// o buseta urbana -- y como una licencia C2 tambien autoriza a manejar
// vehiculos C1, se deja C2 como la categoria unica por defecto para que
// todos los conductores queden parejos y no se desordene con texto libre.
const CATEGORIAS_LICENCIA_BUS = [
  { valor: "C2", label: "C2 · Busetas y buses de servicio público (estándar)" },
  { valor: "C1", label: "C1 · Microbuses de servicio público (hasta 19 pasajeros)" },
  { valor: "C3", label: "C3 · Articulados de servicio público" },
];

// storageKey propio: este portal vive en el mismo dominio (desarrollocombuses.github.io)
// que el panel principal, y localStorage se comparte por dominio, no por carpeta. Sin esto,
// el portal reutiliza (por error) la sesion que el usuario ya tenga abierta en el panel principal.
const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: { storageKey: "portal-documentos-rutas-auth", persistSession: true, autoRefreshToken: true },
});

const authPanel = document.getElementById("authPanel");
const appWrap = document.getElementById("appWrap");
const authForm = document.getElementById("authForm");
const authEmail = document.getElementById("authEmail");
const authPassword = document.getElementById("authPassword");
const authStatus = document.getElementById("authStatus");
const btnLogin = document.getElementById("btnLogin");
const btnLogout = document.getElementById("btnLogout");
const btnRefresh = document.getElementById("btnRefresh");
const rutaLabel = document.getElementById("rutaLabel");
const summaryBar = document.getElementById("summaryBar");
const vehiculosGrid = document.getElementById("vehiculosGrid");
const docsPendientesConductor = document.getElementById("docsPendientesConductor");
const solicitudesBimensual = document.getElementById("solicitudesBimensual");
const conductoresGrid = document.getElementById("conductoresGrid");
const buscarVehiculo = document.getElementById("buscarVehiculo");
const buscarConductor = document.getElementById("buscarConductor");
const btnNuevoConductor = document.getElementById("btnNuevoConductor");
const nuevoConductorModal = document.getElementById("nuevoConductorModal");
const nuevoConductorClose = document.getElementById("nuevoConductorClose");
const nuevoConductorBuscarSonar = document.getElementById("nuevoConductorBuscarSonar");
const nuevoConductorSonarResultados = document.getElementById("nuevoConductorSonarResultados");
const nuevoConductorCedula = document.getElementById("nuevoConductorCedula");
const nuevoConductorNombre = document.getElementById("nuevoConductorNombre");
const nuevoConductorInterno = document.getElementById("nuevoConductorInterno");
const nuevoConductorVehiculo = document.getElementById("nuevoConductorVehiculo");
const nuevoConductorMsg = document.getElementById("nuevoConductorMsg");
const btnGuardarNuevoConductor = document.getElementById("btnGuardarNuevoConductor");
const secVehiculos = document.getElementById("secVehiculos");
const secConductores = document.getElementById("secConductores");
const secProgramacion = document.getElementById("secProgramacion");
const secEscaneo = document.getElementById("secEscaneo");
const secPreoperacional = document.getElementById("secPreoperacional");
const progFiltros = document.getElementById("progFiltros");
const vehFiltros = document.getElementById("vehFiltros");
const btnExportarFaltantesPdf = document.getElementById("btnExportarFaltantesPdf");
const vehDocFiltros = document.getElementById("vehDocFiltros");
const progList = document.getElementById("progList");
const btnExportarProgPdf = document.getElementById("btnExportarProgPdf");
const docModal = document.getElementById("docModal");
const docModalTitle = document.getElementById("docModalTitle");
const docModalBody = document.getElementById("docModalBody");
const docModalClose = document.getElementById("docModalClose");
const toastEl = document.getElementById("toast");
const fechaEscaneo = document.getElementById("fechaEscaneo");
const inputEscanear = document.getElementById("inputEscanear");
const inputEscanearGaleria = document.getElementById("inputEscanearGaleria");
const btnElegirGaleria = document.getElementById("btnElegirGaleria");
const btnGenerarPdf = document.getElementById("btnGenerarPdf");
const escaneosGrid = document.getElementById("escaneosGrid");
const scanContador = document.getElementById("scanContador");
const btnNuevoPreop = document.getElementById("btnNuevoPreop");
const btnCopiarLinkPublico = document.getElementById("btnCopiarLinkPublico");
const buscarPreop = document.getElementById("buscarPreop");
const btnExportarPreopPdf = document.getElementById("btnExportarPreopPdf");
const preopList = document.getElementById("preopList");
const preopModal = document.getElementById("preopModal");
const preopModalTitle = document.getElementById("preopModalTitle");
const preopModalBody = document.getElementById("preopModalBody");
const preopModalClose = document.getElementById("preopModalClose");
const preopFechaCumplimiento = document.getElementById("preopFechaCumplimiento");
const preopCumplimientoResumen = document.getElementById("preopCumplimientoResumen");
const preopCumplimientoList = document.getElementById("preopCumplimientoList");

let currentData = null;
let escaneosActuales = [];
let progFiltroActivo = "todas";
let vehFiltroActivo = "todos";
let vehDocActivo = "todos";
let preopActuales = [];
let preopEvidencias = [];
let preopRangoActivo = "hoy";
let preopEstadoActivo = "todas";
let cumplimientoData = { preoperacionales: [], ausencias: [], evidencias: [] };
let toastTimer = null;

// ---------------- Checklist preoperacional: catálogo de items ----------------
// v2: 9 verificaciones consolidadas (antes 17) para que llenarlo tome menos
// de 3 minutos, + kilometraje y cédula obligatorios. campo <-> columna real
// en public.preoperacionales (hoy 1 a 1).
// v3: se agrega el autorreporte de aptitud del conductor y direccion/
// suspension, exigidos por la gestion del conductor de la Res. 40595/2022
// (PESV) y el Decreto 431/2017 (control de alcohol y sustancias).
const PREOP_COLUMNA = {
  conductor_apto: "conductor_apto", fluidos: "fluidos", llantas: "llantas",
  direccion_suspension: "direccion_suspension", luces: "luces", frenos: "frenos",
  visibilidad: "visibilidad", cinturones: "cinturones", emergencia: "emergencia",
  puertas: "puertas", documentacion: "documentacion",
};
// Nivel de severidad por valor: 0=OK, 1=alerta (amarillo), 2=crítico (rojo). Solo para
// pintar el semáforo en el portal — el servidor recalcula esto de forma independiente.
const PREOP_NIVELES = {
  conductor_apto: { "Sí, apto": 0, "No, no apto": 2 },
  fluidos: { OK: 0, "Alguno bajo": 1, "Falta alguno o requiere cambio": 2 },
  llantas: { OK: 0, "Presión baja o desgaste visible": 1, "Llanta lisa o desinflada": 2 },
  direccion_suspension: { OK: 0, "Vibra o hace ruido extraño": 1, "Juego excesivo o no responde bien": 2 },
  luces: { OK: 0, "Alguna no sirve": 1, "Varias no encienden": 2 },
  frenos: { OK: 0, "Se sienten suaves o flojos": 1, "No frenan bien": 2 },
  visibilidad: { OK: 0, "Requiere ajuste o no limpia bien": 1, "Dañado, no funciona o parabrisas fisurado": 2 },
  cinturones: { OK: 0, "Alguno dañado": 1, "No funcionan": 2 },
  emergencia: { OK: 0, "Algo incompleto o vencido": 1, "Falta extintor o botiquín": 2 },
  puertas: { OK: 0, "Pasamanos flojo o puerta dura": 1, "No cierra bien o no hay salida de emergencia": 2 },
  documentacion: { OK: 0, "Alguno por vencer": 1, "Alguno vencido o falta": 2 },
};
const PREOP_SECCIONES = [
  { titulo: "🧍 Condición del Conductor", items: [
    { key: "conductor_apto", label: "¿El conductor está en condiciones de conducir hoy? (descansado, sin síntomas, sin alcohol, sustancias psicoactivas ni medicamentos que afecten la conducción)", opciones: [
      { value: "Sí, apto", label: "✅ Sí, apto" }, { value: "No, no apto", label: "❌ No, no apto" }] },
  ]},
  { titulo: "🔧 Motor y Rodamiento", items: [
    { key: "fluidos", label: "Niveles de Fluidos (aceite, refrigerante, líquido de frenos)", opciones: [
      { value: "OK", label: "✅ OK" }, { value: "Alguno bajo", label: "⚠️ Alguno bajo" }, { value: "Falta alguno o requiere cambio", label: "❌ Falta alguno o requiere cambio" }] },
    { key: "llantas", label: "Llantas (presión y desgaste)", opciones: [
      { value: "OK", label: "✅ OK" }, { value: "Presión baja o desgaste visible", label: "⚠️ Presión baja o desgaste visible" }, { value: "Llanta lisa o desinflada", label: "❌ Llanta lisa o desinflada" }] },
    { key: "direccion_suspension", label: "Dirección y Suspensión", opciones: [
      { value: "OK", label: "✅ OK" }, { value: "Vibra o hace ruido extraño", label: "⚠️ Vibra o hace ruido extraño" }, { value: "Juego excesivo o no responde bien", label: "❌ Juego excesivo o no responde bien" }] },
    { key: "frenos", label: "Frenos (servicio y estacionamiento)", opciones: [
      { value: "OK", label: "✅ OK" }, { value: "Se sienten suaves o flojos", label: "⚠️ Se sienten suaves o flojos" }, { value: "No frenan bien", label: "❌ No frenan bien" }] },
  ]},
  { titulo: "💡 Visibilidad y Seguridad Interior", items: [
    { key: "luces", label: "Luces (delanteras, traseras, direccionales)", opciones: [
      { value: "OK", label: "✅ OK" }, { value: "Alguna no sirve", label: "⚠️ Alguna no sirve" }, { value: "Varias no encienden", label: "❌ Varias no encienden" }] },
    { key: "visibilidad", label: "Visibilidad (espejos, limpiaparabrisas y parabrisas sin fisuras)", opciones: [
      { value: "OK", label: "✅ OK" }, { value: "Requiere ajuste o no limpia bien", label: "⚠️ Requiere ajuste o no limpia bien" }, { value: "Dañado, no funciona o parabrisas fisurado", label: "❌ Dañado, no funciona o parabrisas fisurado" }] },
    { key: "cinturones", label: "Cinturones de Seguridad", opciones: [
      { value: "OK", label: "✅ OK" }, { value: "Alguno dañado", label: "⚠️ Alguno dañado" }, { value: "No funcionan", label: "❌ No funcionan" }] },
  ]},
  { titulo: "🚪 Emergencia, Puertas y Documentos", items: [
    { key: "emergencia", label: "Equipo de Emergencia (extintor, botiquín, triángulos, chaleco, linterna)", opciones: [
      { value: "OK", label: "✅ OK" }, { value: "Algo incompleto o vencido", label: "⚠️ Algo incompleto o vencido" }, { value: "Falta extintor o botiquín", label: "❌ Falta extintor o botiquín" }] },
    { key: "puertas", label: "Puertas, Salidas de Emergencia y Pasamanos", opciones: [
      { value: "OK", label: "✅ OK" }, { value: "Pasamanos flojo o puerta dura", label: "⚠️ Pasamanos flojo o puerta dura" }, { value: "No cierra bien o no hay salida de emergencia", label: "❌ No cierra bien o no hay salida de emergencia" }] },
    { key: "documentacion", label: "Documentos del Vehículo (SOAT, Tecnomecánica, Tarjeta de Operación)", opciones: [
      { value: "OK", label: "✅ OK" }, { value: "Alguno por vencer", label: "⚠️ Alguno por vencer" }, { value: "Alguno vencido o falta", label: "❌ Alguno vencido o falta" }] },
  ]},
];
const PREOP_COMBUSTIBLE_ITEM = { key: "combustible", label: "Nivel de Combustible", opciones: [
  { value: "Lleno", label: "⛽ Lleno" }, { value: "3/4", label: "⛽ 3/4" }, { value: "1/2", label: "⛽ 1/2" },
  { value: "1/4", label: "⛽ 1/4" }, { value: "Reserva", label: "⚠️ Reserva" }] };
// Decision final Apto/No apto (practica estandar colombiana de preoperacional),
// calculada del estado_general que ya valido el servidor.
const PREOP_DECISION = {
  OK: { icono: "✅", titulo: "Apto para operar", kind: "ok" },
  ALERTA: { icono: "⚠️", titulo: "Apto con observaciones", kind: "warn" },
  CRITICO: { icono: "❌", titulo: "No apto — no debe operar hasta corregir", kind: "err" },
};

function showToast(msg, kind){
  toastEl.textContent = msg;
  toastEl.className = `toast ${kind || ""}`;
  toastEl.classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.add("hidden"), 3200);
}

function escapeHtml(s){
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[c]));
}

// La bimensual (Mantenimiento Preventivo) se registra con la fecha en que se
// hizo; la proxima queda programada automaticamente 2 meses despues.
function addMonthsISO(isoDate, months){
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(isoDate || ""));
  if (!m) return isoDate;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  d.setUTCMonth(d.getUTCMonth() + months);
  return d.toISOString().slice(0, 10);
}

function fmtFecha(iso){
  if (!iso) return "—";
  const [y,m,d] = String(iso).split("-");
  return d && m && y ? `${d}/${m}/${y}` : iso;
}

function estadoLabel(estado, tipoCfg){
  if (tipoCfg?.sin_vencimiento && estado) return "Cargada";
  return { VIGENTE:"Vigente", POR_VENCER:"Por vencer", VENCIDO:"Vencido", SIN_FECHA:"Sin fecha" }[estado] || "Sin archivo";
}
function estadoClass(estado){
  return { VIGENTE:"st-vigente", POR_VENCER:"st-por_vencer", VENCIDO:"st-vencido" }[estado] || "st-sin_fecha";
}

async function getToken(){
  const { data } = await sb.auth.getSession();
  return data?.session?.access_token || null;
}

// Un solo lugar para revisar la conexion antes de hablar con el servidor:
// si ya sabemos (por js/conectividad.js) que no hay internet, fallamos rapido
// con un mensaje claro en vez de dejar que el fetch cuelgue o tire un error
// crudo tipo "Failed to fetch".
function sinConexionError(){
  return new Error("Sin conexión a internet. Verifica tu señal e intenta de nuevo.");
}
function hayConexionAhora(){
  return !window.hayConexion || window.hayConexion();
}

async function callFn(action, extra){
  if (!hayConexionAhora()) throw sinConexionError();
  const token = await getToken();
  if (!token) throw new Error("Tu sesión expiró, vuelve a iniciar sesión.");
  let res;
  try {
    res = await fetch(FUNCTION_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ action, ...extra }),
    });
  } catch (_) {
    throw sinConexionError();
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error || `Error ${res.status}`);
  return body;
}

async function callFnUpload(action, formData){
  if (!hayConexionAhora()) throw sinConexionError();
  const token = await getToken();
  if (!token) throw new Error("Tu sesión expiró, vuelve a iniciar sesión.");
  formData.set("action", action);
  let res;
  try {
    res = await fetch(FUNCTION_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      body: formData,
    });
  } catch (_) {
    throw sinConexionError();
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error || `Error ${res.status}`);
  return body;
}

// ---------------- Auth ----------------
authForm.addEventListener("submit", async (ev) => {
  ev.preventDefault();
  authStatus.textContent = "Ingresando…";
  authStatus.className = "auth-status";
  btnLogin.disabled = true;
  const { error } = await sb.auth.signInWithPassword({
    email: authEmail.value.trim(),
    password: authPassword.value,
  });
  btnLogin.disabled = false;
  if (error) {
    authStatus.textContent = "Usuario o contraseña incorrectos.";
    authStatus.className = "auth-status err";
    return;
  }
  authStatus.textContent = "";
  await mostrarApp();
});

btnLogout.addEventListener("click", async () => {
  await sb.auth.signOut();
  appWrap.classList.add("hidden");
  authPanel.classList.remove("hidden");
  authEmail.value = "";
  authPassword.value = "";
});

btnRefresh.addEventListener("click", () => cargarListado());

// Auto-actualizacion: para que las fotos y solicitudes que envian los
// conductores aparezcan sin que el coordinador tenga que acordarse de tocar
// "Actualizar" -- se refresca solo al volver a la pestaña y cada 3 minutos
// mientras la tenga abierta y ya haya iniciado sesion.
function appVisible(){
  return !appWrap.classList.contains("hidden");
}
function debeAutoActualizar(){
  return appVisible() && hayConexionAhora();
}
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && debeAutoActualizar()) cargarListado();
});
setInterval(() => { if (debeAutoActualizar()) cargarListado(); }, 3 * 60 * 1000);

async function mostrarApp(){
  authPanel.classList.add("hidden");
  appWrap.classList.remove("hidden");
  await cargarListado();
}

// ---------------- Carga de datos ----------------
async function cerrarPorNoAutorizado(mensaje){
  await sb.auth.signOut();
  appWrap.classList.add("hidden");
  authPanel.classList.remove("hidden");
  authStatus.textContent = mensaje;
  authStatus.className = "auth-status err";
}

async function cargarListado(){
  try {
    btnRefresh.disabled = true;
    const data = await callFn("listar", {});
    // Los buses retirados (no operan) no se muestran: comparten el interno con
    // el bus que los reemplazo y se les subian papeles por error (ej. 709:
    // WMR005 activo y WMR093 retirado). Siguen en el Kardex con su historia.
    data.vehiculos = (data.vehiculos || []).filter((v) => v.operante !== false);
    currentData = data;
    const { data: userData } = await sb.auth.getUser();
    const email = userData?.user?.email || "";
    const rutas = (data.rutas || []).join(" · ") || "—";
    rutaLabel.innerHTML = `Ruta ${escapeHtml(rutas)} <span class="topbar-user">· conectado como <b>${escapeHtml(data.nombre_coordinador || email)}</b>${data.nombre_coordinador ? ` (${escapeHtml(email)})` : ""}</span>`;
    const tabPreop = document.querySelector('.section-tab[data-section="preoperacional"]');
    if (tabPreop) {
      tabPreop.classList.toggle("hidden", data.tiene_preoperacional === false);
      if (data.tiene_preoperacional === false && tabPreop.classList.contains("active")) {
        document.querySelector('.section-tab[data-section="vehiculos"]')?.click();
      }
    }
    renderResumen();
    renderProgramacion();
    renderSolicitudesBimensual();
    renderDocumentosPendientes();
    renderVehiculos();
    renderConductores();
    // Si está mirando el Preoperacional, "Actualizar" y la actualización automática
    // (cada 3 min y al volver a la pestaña) también traen los checklists nuevos que
    // envían los conductores. Antes solo se cargaban al tocar la pestaña.
    if (!secPreoperacional.classList.contains("hidden")) {
      cargarPreoperacionales();
      cargarCumplimiento();
    }
    // Avisa que ya llegaron los datos de la cuenta (js/avisos.js lo usa para
    // ofrecer los avisos al entrar).
    document.dispatchEvent(new Event("portal:datos"));
  } catch (err) {
    const msg = err.message || "No se pudo cargar la información.";
    if (/no autenticado|no tiene ninguna ruta asignada|sesión expiró/i.test(msg)) {
      await cerrarPorNoAutorizado("Esta cuenta no tiene acceso al portal. Inicia sesión con el usuario de tu ruta.");
    } else {
      showToast(msg, "err");
    }
  } finally {
    btnRefresh.disabled = false;
  }
}

// El modelo es el ano del bus, y el coordinador lo necesita a la vista: de el
// dependen la tecnomecanica, la tarjeta de operacion y la edad del parque.
function descripcionVehiculo(v){
  const partes = [];
  if (v?.marca) partes.push(String(v.marca));
  if (v?.modelo) partes.push(`Modelo ${v.modelo}`);
  return partes.join(" \u00b7 ") || "Sin modelo registrado";
}

function docFor(lista, matchFn){
  return (lista || []).find(matchFn) || null;
}

function docMetaHtml(d){
  if (!d) return "Sin documento registrado.";
  const vence = `Vence: ${fmtFecha(d.fecha_vencimiento)}`;
  if (!d.storage_path) {
    return `${vence} · <span class="doc-sin-archivo">sin archivo digitalizado todavía — sube el PDF o foto</span>`;
  }
  return `${vence} · ${escapeHtml(d.nombre_archivo_original || "archivo cargado")}`;
}

function estadoDeVehiculo(placa){
  const docs = (currentData?.documentos_flota || []).filter((d) => d.placa === placa);
  const tipos = currentData?.tipos_flota || [];
  return tipos.map((t) => docFor(docs, (d) => d.tipo === t.tipo)?.estado_vencimiento || null);
}
function peorEstado(estados){
  if (estados.includes("VENCIDO")) return "VENCIDO";
  if (estados.includes("POR_VENCER")) return "POR_VENCER";
  if (estados.every((e) => e === null)) return null;
  if (estados.includes("SIN_FECHA")) return "SIN_FECHA";
  return "VIGENTE";
}

function renderResumen(){
  const tiposF = currentData?.tipos_flota || [];
  const tiposC = currentData?.tipos_conductor || [];
  let vencidos = 0, porVencer = 0, vigentes = 0, sinArchivo = 0;

  (currentData?.vehiculos || []).forEach((v) => {
    tiposF.forEach((t) => {
      const d = docFor(currentData.documentos_flota, (x) => x.placa === v.placa && x.tipo === t.tipo);
      if (!d) sinArchivo++;
      else if (d.estado_vencimiento === "VENCIDO") vencidos++;
      else if (d.estado_vencimiento === "POR_VENCER") porVencer++;
      else vigentes++;
    });
  });
  (currentData?.conductores || []).forEach((c) => {
    tiposC.forEach((t) => {
      const d = docFor(currentData.documentos_conductor, (x) => x.cedula === c.cedula && x.tipo === t.tipo);
      if (!d) sinArchivo++;
      else if (d.estado_vencimiento === "VENCIDO") vencidos++;
      else if (d.estado_vencimiento === "POR_VENCER") porVencer++;
      else vigentes++;
    });
  });

  summaryBar.innerHTML = `
    <div class="summary-chip chip-err"><span class="n">${vencidos}</span> vencidos</div>
    <div class="summary-chip chip-warn"><span class="n">${porVencer}</span> por vencer</div>
    <div class="summary-chip chip-ok"><span class="n">${vigentes}</span> vigentes</div>
    <div class="summary-chip"><span class="n">${sinArchivo}</span> sin archivo</div>
  `;
}

// Fotos que los conductores enviaron desde el checklist publico al ver un
// documento vencido o por vencer -- el coordinador las revisa aqui y, si hace
// falta, registra el documento oficial (con su fecha real) desde su tarjeta.
function renderDocumentosPendientes(){
  const tiposF = currentData?.tipos_flota || [];
  const labelTipo = (tipo) => tiposF.find((t) => t.tipo === tipo)?.label || tipo;
  const pendientes = [
    ...(currentData?.documentos_pendientes_conductor || []).map((p) => ({
      ...p, kind: "vehiculo", bucket: "flota-documentos", titulo: `${labelTipo(p.tipo)} · ${p.placa}`,
    })),
    ...(currentData?.licencias_pendientes_conductor || []).map((p) => ({
      ...p, kind: "licencia", bucket: "conductor-documentos", titulo: `🪪 Licencia de Conducción · ${p.nombre_conductor || "Conductor"} (CC ${p.cedula})`,
    })),
  ].sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
  if (!pendientes.length) {
    docsPendientesConductor.classList.add("hidden");
    docsPendientesConductor.innerHTML = "";
    return;
  }

  docsPendientesConductor.classList.remove("hidden");
  docsPendientesConductor.innerHTML = `
    <div class="doc-row" style="border-color:var(--warn); background:var(--warn-soft); margin-bottom:14px">
      <div class="doc-row-head">
        <span class="doc-row-title">📸 Fotos enviadas por conductores (${pendientes.length} pendiente${pendientes.length === 1 ? "" : "s"} de revisar)</span>
      </div>
      <div class="doc-row-hint">Un conductor envió esta foto desde su checklist. Revísala y, si aplica, sube el documento oficial con su fecha real (del vehículo en su tarjeta; la licencia en la ficha del conductor, pestaña Conductores). Si no sirve (borrosa, documento equivocado), recházala: el conductor verá el motivo en su checklist.</div>
      <div class="preop-docs-list" style="margin-top:8px">
        ${pendientes.map((p) => `
          <div class="preop-doc-row" data-id="${escapeHtml(p.id)}" data-kind="${p.kind}">
            <div class="preop-doc-row-info">
              <b>${escapeHtml(p.titulo)}</b>
              <span class="muted">Enviada ${new Date(p.created_at).toLocaleString("es-CO", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</span>
            </div>
            <div class="doc-row-actions">
              <button class="btn btn-sm btn-ver ver-archivo" data-bucket="${p.bucket}" data-path="${escapeHtml(p.storage_path)}">👁 Ver foto</button>
              <button class="btn btn-sm btn-primary btn-marcar-revisado">✅ Marcar revisado</button>
              <button class="btn btn-sm btn-rechazar">❌ Rechazar</button>
            </div>
          </div>`).join("")}
      </div>
    </div>`;

  bindDocRowEvents(docsPendientesConductor, {});
  docsPendientesConductor.querySelectorAll(".btn-marcar-revisado").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const fila = btn.closest(".preop-doc-row");
      const documentoId = fila.getAttribute("data-id");
      btn.disabled = true;
      try {
        await callFn("marcar_documento_revisado", { documento_id: documentoId, kind: fila.getAttribute("data-kind") });
        showToast("Marcado como revisado.", "ok");
        await cargarListado();
      } catch (err) {
        showToast(err.message || "No se pudo marcar como revisado.", "err");
        btn.disabled = false;
      }
    });
  });
  docsPendientesConductor.querySelectorAll(".btn-rechazar").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const fila = btn.closest(".preop-doc-row");
      const documentoId = fila.getAttribute("data-id");
      const motivo = (window.prompt("¿Por qué rechazas esta foto? El conductor verá este motivo en su checklist.\n\nEj.: Foto borrosa, no se lee la fecha", "") || "").trim();
      if (!motivo) return;
      btn.disabled = true;
      try {
        await callFn("rechazar_documento_conductor", { documento_id: documentoId, motivo, kind: fila.getAttribute("data-kind") });
        showToast("Foto rechazada. El conductor verá el motivo en su checklist.", "ok");
        await cargarListado();
      } catch (err) {
        showToast(err.message || "No se pudo rechazar la foto.", "err");
        btn.disabled = false;
      }
    });
  });
}

// Alerta de programacion: vehiculos con Mantenimiento Preventivo (bimensual)
// vencido o por vencer, ordenados por fecha para saber quien va primero.
function diasRestantes(fechaISO){
  const hoy = new Date(); hoy.setHours(0, 0, 0, 0);
  const [y, m, d] = fechaISO.split("-").map(Number);
  const fecha = new Date(y, m - 1, d);
  return Math.round((fecha - hoy) / 86400000);
}

function textoDias(dias){
  if (dias < 0) return `Vencido hace ${Math.abs(dias)} día${Math.abs(dias) === 1 ? "" : "s"}`;
  if (dias === 0) return "Hoy";
  if (dias === 1) return "Mañana";
  return `En ${dias} días`;
}

function filasProgramacion(){
  return (currentData?.vehiculos || [])
    .map((v) => {
      const d = docFor(currentData?.documentos_flota, (x) => x.placa === v.placa && x.tipo === "MANTENIMIENTO_PREVENTIVO");
      if (!d?.fecha_vencimiento) return null;
      return { v, fecha: d.fecha_vencimiento, dias: diasRestantes(d.fecha_vencimiento) };
    })
    .filter(Boolean)
    .sort((a, b) => a.dias - b.dias);
}

function aplicarFiltroProgramacion(filas){
  if (progFiltroActivo === "vencidas") return filas.filter((f) => f.dias < 0);
  if (progFiltroActivo === "7") return filas.filter((f) => f.dias <= 7);
  if (progFiltroActivo === "30") return filas.filter((f) => f.dias <= 30);
  return filas;
}

// Solicitudes de conductores para correr la fecha de la bimensual porque el
// vehiculo no puede presentarse -- se ven aparte, arriba de la lista, para
// que el coordinador decida y reprograme (con el boton "Registrar" de abajo).
function renderSolicitudesBimensual(){
  const solicitudes = currentData?.solicitudes_bimensual || [];
  if (!solicitudes.length) {
    solicitudesBimensual.classList.add("hidden");
    solicitudesBimensual.innerHTML = "";
    return;
  }
  solicitudesBimensual.classList.remove("hidden");
  solicitudesBimensual.innerHTML = `
    <div class="doc-row" style="border-color:var(--warn); background:var(--warn-soft); margin-bottom:14px">
      <div class="doc-row-head">
        <span class="doc-row-title">🙋 Solicitudes de reprogramación (${solicitudes.length})</span>
      </div>
      <div class="doc-row-hint">Un conductor avisó que el vehículo no puede presentarse a su bimensual en la fecha programada. Revisa el motivo y, si aplica, reprográmala desde su fila en la lista de abajo.</div>
      <div class="preop-docs-list" style="margin-top:8px">
        ${solicitudes.map((s) => `
          <div class="preop-doc-row" data-id="${escapeHtml(s.id)}">
            <div class="preop-doc-row-info">
              <b>${escapeHtml(s.placa)}${s.fecha_programada ? ` · Programada: ${fmtFecha(s.fecha_programada)}` : ""}</b>
              <span class="muted">${escapeHtml(s.motivo)}</span>
            </div>
            <button class="btn btn-sm btn-primary btn-marcar-solicitud-atendida">✅ Marcar atendida</button>
          </div>`).join("")}
      </div>
    </div>`;

  solicitudesBimensual.querySelectorAll(".btn-marcar-solicitud-atendida").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const solicitudId = btn.closest(".preop-doc-row").getAttribute("data-id");
      btn.disabled = true;
      try {
        await callFn("marcar_solicitud_bimensual_atendida", { solicitud_id: solicitudId });
        showToast("Marcada como atendida.", "ok");
        await cargarListado();
      } catch (err) {
        showToast(err.message || "No se pudo marcar como atendida.", "err");
        btn.disabled = false;
      }
    });
  });
}

function renderProgramacion(){
  const todas = filasProgramacion();
  const filas = aplicarFiltroProgramacion(todas);

  if (!todas.length) {
    progList.innerHTML = `<div class="empty-state">Todavía no hay bimensuales programadas.</div>`;
    return;
  }
  if (!filas.length) {
    progList.innerHTML = `<div class="empty-state">No hay vehículos en este filtro.</div>`;
    return;
  }

  progList.innerHTML = filas.map(({ v, fecha, dias }) => {
    const cls = dias < 0 ? "is-vencido" : dias <= 7 ? "is-pronto" : "";
    const colorDias = dias < 0 ? "var(--err)" : dias <= 7 ? "var(--warn)" : "var(--fg-soft)";
    return `
      <div class="prog-row ${cls}" data-placa="${escapeHtml(v.placa)}">
        <div class="prog-row-main">
          <span class="prog-row-veh">${escapeHtml(v.placa)} <span class="alert-row-sub">Interno ${escapeHtml(v.interno || "—")}</span></span>
          <span class="alert-row-fecha">
            <span>${fmtFecha(fecha)}</span>
            <span class="alert-row-dias" style="color:${colorDias}">${textoDias(dias)}</span>
          </span>
          <button class="btn btn-sm btn-ghost prog-btn-registrar">✅ Registrar</button>
        </div>
        <div class="prog-row-inline hidden">
          <label class="prog-modo-toggle">
            <input type="checkbox" class="prog-modo-realizada" checked />
            Ya se hizo la preventiva
          </label>
          <div class="prog-modo-aviso prog-modo-aviso-hecha">
            ✅ Vas a <b>registrar que el vehículo YA hizo</b> su mantenimiento preventivo. La próxima queda programada sola, 2 meses después.
          </div>
          <div class="prog-modo-aviso prog-modo-aviso-reprogramar hidden">
            ⚠️ NO vas a registrar que se hizo la preventiva — solo vas a <b>cambiar la fecha programada</b>, sin evidencia. Si el vehículo ya la hizo, vuelve a marcar la casilla de arriba.
          </div>
          <div class="prog-modo-campos">
            <input type="date" class="prog-fecha-hecha" value="${hoyISO()}" />
            <span class="prog-fecha-hint muted">Fecha en que se hizo</span>
          </div>
          <label class="doc-file-label prog-file-label">📎 <span class="file-txt">Foto de la preventiva (obligatoria)</span>
            <input type="file" class="prog-file-input" accept="application/pdf,image/*" />
          </label>
          <button class="btn btn-primary btn-sm prog-btn-confirmar">✅ Registrar preventiva hecha</button>
          <button class="btn btn-ghost btn-sm prog-btn-cancelar">Cancelar</button>
        </div>
      </div>`;
  }).join("");

  progList.querySelectorAll(".prog-row-veh").forEach((el) => {
    el.addEventListener("click", () => abrirModalVehiculo(el.closest(".prog-row").getAttribute("data-placa")));
  });
  progList.querySelectorAll(".prog-file-input").forEach((input) => {
    input.addEventListener("change", () => {
      const txt = input.closest(".prog-file-label").querySelector(".file-txt");
      txt.textContent = input.files?.[0]?.name || "Foto de la preventiva (obligatoria)";
    });
  });
  progList.querySelectorAll(".prog-btn-registrar").forEach((btn) => {
    btn.addEventListener("click", () => {
      btn.closest(".prog-row").querySelector(".prog-row-inline").classList.toggle("hidden");
    });
  });
  progList.querySelectorAll(".prog-btn-cancelar").forEach((btn) => {
    btn.addEventListener("click", () => {
      btn.closest(".prog-row-inline").classList.add("hidden");
    });
  });
  // El administrador decide que carro va a preventiva y cual no -- por eso la
  // fecha no siempre se calcula sola (+2 meses desde hoy). Destildando la
  // casilla se puede escribir la proxima fecha programada directamente, sin
  // ninguna cuenta, incluida una fecha anterior a hoy si asi se decidio.
  progList.querySelectorAll(".prog-modo-realizada").forEach((chk) => {
    chk.addEventListener("change", () => {
      const inline = chk.closest(".prog-row-inline");
      const hint = inline.querySelector(".prog-fecha-hint");
      const btnConfirmar = inline.querySelector(".prog-btn-confirmar");
      inline.querySelector(".prog-modo-aviso-hecha").classList.toggle("hidden", !chk.checked);
      inline.querySelector(".prog-modo-aviso-reprogramar").classList.toggle("hidden", chk.checked);
      inline.querySelector(".prog-file-label").classList.toggle("hidden", !chk.checked);
      hint.textContent = chk.checked ? "Fecha en que se hizo" : "Próxima fecha programada (se guarda tal cual)";
      btnConfirmar.textContent = chk.checked ? "✅ Registrar preventiva hecha" : "📅 Solo reprogramar fecha";
      btnConfirmar.classList.toggle("btn-primary", chk.checked);
      btnConfirmar.classList.toggle("btn-reprogramar", !chk.checked);
    });
  });
  progList.querySelectorAll(".prog-btn-confirmar").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const row = btn.closest(".prog-row");
      const inline = row.querySelector(".prog-row-inline");
      const placa = row.getAttribute("data-placa");
      const fechaInput = inline.querySelector(".prog-fecha-hecha").value;
      const esRealizada = inline.querySelector(".prog-modo-realizada").checked;
      const file = inline.querySelector(".prog-file-input").files?.[0];
      if (!fechaInput) { showToast("Indica la fecha.", "err"); return; }
      if (esRealizada && !file) { showToast("Debes adjuntar la foto de la preventiva.", "err"); return; }
      const fechaVencimiento = esRealizada ? addMonthsISO(fechaInput, 2) : fechaInput;
      btn.disabled = true;
      btn.textContent = "Guardando…";
      try {
        const fd = new FormData();
        fd.set("placa", placa);
        fd.set("tipo", "MANTENIMIENTO_PREVENTIVO");
        fd.set("fecha_vencimiento", fechaVencimiento);
        fd.set("modo", esRealizada ? "hecha" : "reprogramar");
        if (esRealizada && file) fd.set("file", file);
        await callFnUpload("subir_flota", fd);
        showToast(esRealizada ? "Preventiva registrada. Próxima programada automáticamente." : "Fecha reprogramada (no se registró que se hizo).", "ok");
        await cargarListado();
        renderProgramacion();
      } catch (err) {
        showToast(err.message || "No se pudo guardar.", "err");
        btn.disabled = false;
        btn.textContent = esRealizada ? "✅ Registrar preventiva hecha" : "📅 Solo reprogramar fecha";
      }
    });
  });
}

progFiltros.querySelectorAll(".prog-filtro").forEach((btn) => {
  btn.addEventListener("click", () => {
    progFiltros.querySelectorAll(".prog-filtro").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    progFiltroActivo = btn.getAttribute("data-filtro");
    renderProgramacion();
  });
});

btnExportarProgPdf.addEventListener("click", () => {
  const filas = aplicarFiltroProgramacion(filasProgramacion());
  if (!filas.length) { showToast("No hay filas para exportar con este filtro.", "warn"); return; }
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const margin = 40;
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  let y = margin;

  doc.setFontSize(14);
  doc.text(`Programación de Mantenimiento Preventivo · ${(currentData?.rutas || []).join(", ")}`, margin, y);
  y += 18;
  doc.setFontSize(9);
  doc.text(`Generado: ${new Date().toLocaleString("es-CO")}`, margin, y);
  y += 24;

  doc.setFontSize(10);
  doc.setFont(undefined, "bold");
  doc.text("Placa", margin, y);
  doc.text("Interno", margin + 90, y);
  doc.text("Fecha", margin + 170, y);
  doc.text("Estado", margin + 260, y);
  doc.setFont(undefined, "normal");
  y += 6;
  doc.line(margin, y, pageWidth - margin, y);
  y += 14;

  filas.forEach(({ v, fecha, dias }) => {
    if (y > pageHeight - margin) { doc.addPage(); y = margin; }
    doc.text(String(v.placa || "—"), margin, y);
    doc.text(String(v.interno || "—"), margin + 90, y);
    doc.text(fmtFecha(fecha), margin + 170, y);
    doc.text(textoDias(dias), margin + 260, y);
    y += 16;
  });

  const ruta = ((currentData?.rutas || [])[0] || "ruta").replace(/[^\w-]+/g, "_");
  doc.save(`programacion_preventivo_${ruta}_${hoyISO()}.pdf`);
});

// Un documento puede no tener archivo de dos maneras, y al coordinador le
// importan las dos: que no exista el registro en el sistema, o que exista con
// su fecha pero nadie haya subido el PDF ni la foto. En la calle son lo mismo:
// si para el transito, no hay papel que mostrar.
function docsSinArchivoDeVehiculo(placa){
  return (currentData?.tipos_flota || []).filter((t) => {
    const d = docFor(currentData?.documentos_flota, (x) => x.placa === placa && x.tipo === t.tipo);
    return !d || !d.storage_path;
  });
}

function docsEnEstadoDeVehiculo(placa, estado){
  return (currentData?.tipos_flota || []).filter((t) => {
    const d = docFor(currentData?.documentos_flota, (x) => x.placa === placa && x.tipo === t.tipo);
    return d && d.estado_vencimiento === estado;
  });
}

const TITULO_FILTRO_VEH = {
  sin_archivo: "Sin archivo",
  vencidos: "Vencidos",
  por_vencer: "Por vencer",
};

function documentosSenalados(placa, filtro){
  if (filtro === "sin_archivo") return docsSinArchivoDeVehiculo(placa);
  if (filtro === "vencidos") return docsEnEstadoDeVehiculo(placa, "VENCIDO");
  if (filtro === "por_vencer") return docsEnEstadoDeVehiculo(placa, "POR_VENCER");
  return [];
}

function vehiculosFiltrados(){
  const term = (buscarVehiculo.value || "").trim().toLowerCase();
  return (currentData?.vehiculos || [])
    .filter((v) => !term || v.placa.toLowerCase().includes(term) || String(v.interno || "").toLowerCase().includes(term))
    .map((v) => ({
      v,
      senalados: documentosSenalados(v.placa, vehFiltroActivo)
        .filter((t) => vehDocActivo === "todos" || t.tipo === vehDocActivo),
    }))
    .filter((f) => vehFiltroActivo === "todos" || f.senalados.length);
}

// Segunda fila de botones: el mismo filtro, pero documento por documento.
// Un SOAT vencido y un mantenimiento vencido no se resuelven igual ni los
// busca la misma persona, por eso van separados.
function renderFiltroDocumentos(){
  if (!vehDocFiltros) return;
  if (vehFiltroActivo === "todos") {
    vehDocFiltros.classList.add("hidden");
    vehDocFiltros.innerHTML = "";
    return;
  }
  const todos = currentData?.vehiculos || [];
  const porTipo = (tipo) => todos.filter((v) =>
    documentosSenalados(v.placa, vehFiltroActivo).some((t) => t.tipo === tipo)).length;
  const total = todos.filter((v) => documentosSenalados(v.placa, vehFiltroActivo).length).length;
  const tipos = (currentData?.tipos_flota || [])
    .map((t) => ({ tipo: t.tipo, label: t.label, n: porTipo(t.tipo) }))
    .filter((t) => t.n > 0);

  // Si el documento elegido ya no tiene vehiculos en este estado, se vuelve a todos.
  if (vehDocActivo !== "todos" && !tipos.some((t) => t.tipo === vehDocActivo)) vehDocActivo = "todos";

  vehDocFiltros.classList.remove("hidden");
  vehDocFiltros.innerHTML = [
    `<button class="prog-filtro ${vehDocActivo === "todos" ? "active" : ""}" data-doc="todos">Todos los documentos (${total})</button>`,
  ].concat(tipos.map((t) =>
    `<button class="prog-filtro ${vehDocActivo === t.tipo ? "active" : ""}" data-doc="${escapeHtml(t.tipo)}">${escapeHtml(t.label)} (${t.n})</button>`
  )).join("");

  vehDocFiltros.querySelectorAll(".prog-filtro").forEach((b) => {
    b.addEventListener("click", () => {
      vehDocActivo = b.getAttribute("data-doc");
      renderVehiculos();
    });
  });
}

// Las filas que se estan viendo, agrupadas por documento.
function gruposPorDocumento(rows){
  const grupos = [];
  (currentData?.tipos_flota || []).forEach((t) => {
    const dentro = rows.filter((f) => f.senalados.some((s) => s.tipo === t.tipo));
    if (dentro.length) grupos.push({ label: t.label, filas: dentro });
  });
  return grupos;
}

// El numero va en el propio boton para no tener que contar a mano.
function renderContadoresVehiculos(){
  if (!vehFiltros) return;
  const todos = currentData?.vehiculos || [];
  const cuantos = (filtro) => todos.filter((v) => documentosSenalados(v.placa, filtro).length).length;
  const etiquetas = {
    todos: `Todos (${todos.length})`,
    sin_archivo: `Sin archivo (${cuantos("sin_archivo")})`,
    vencidos: `Vencidos (${cuantos("vencidos")})`,
    por_vencer: `Por vencer (${cuantos("por_vencer")})`,
  };
  vehFiltros.querySelectorAll(".prog-filtro").forEach((b) => {
    const k = b.getAttribute("data-filtro");
    if (etiquetas[k]) b.textContent = etiquetas[k];
  });
}

function renderVehiculos(){
  renderContadoresVehiculos();
  renderFiltroDocumentos();
  const rows = vehiculosFiltrados();
  if (!rows.length) {
    vehiculosGrid.innerHTML = vehFiltroActivo === "todos"
      ? `<div class="empty-state">No hay vehículos que coincidan.</div>`
      : `<div class="empty-state">Ningún vehículo en «${TITULO_FILTRO_VEH[vehFiltroActivo]}»${vehDocActivo === "todos" ? "" : " con ese documento"}.</div>`;
    return;
  }
  // Si el coordinador pidio un documento, la tarjeta muestra ESE documento.
  // Ver los seis papeles cuando se pregunto por uno solo es ruido: toca
  // buscar con el dedo cual era el que faltaba.
  const tiposCard = (currentData.tipos_flota || [])
    .filter((t) => vehDocActivo === "todos" || t.tipo === vehDocActivo);

  vehiculosGrid.innerHTML = rows.map(({ v, senalados }) => {
    const estados = tiposCard
      .map((t) => docFor(currentData.documentos_flota, (x) => x.placa === v.placa && x.tipo === t.tipo)?.estado_vencimiento || null)
      .filter(Boolean);
    const peor = peorEstado(estados);
    return `
      <div class="entity-card" data-placa="${escapeHtml(v.placa)}">
        <div class="entity-card-head">
          <div>
            <div class="entity-card-title">${escapeHtml(v.placa)}</div>
            <div class="entity-card-sub">Interno ${escapeHtml(v.interno || "—")} · ${escapeHtml(descripcionVehiculo(v))}</div>
          </div>
          ${peor ? `<span class="status-pill ${estadoClass(peor)}">${estadoLabel(peor)}</span>` : ""}
        </div>
        ${vehDocActivo === "todos" && senalados.length ? `<div class="card-aviso"><b>${TITULO_FILTRO_VEH[vehFiltroActivo]}:</b> ${escapeHtml(senalados.map((s) => s.label).join(", "))}</div>` : ""}
        <div class="entity-card-docs">
          ${tiposCard.map((t) => {
            const d = docFor(currentData.documentos_flota, (x) => x.placa === v.placa && x.tipo === t.tipo);
            const est = d ? d.estado_vencimiento : null;
            const venceHtml = d?.fecha_vencimiento && !t.sin_vencimiento && vehDocActivo !== "todos"
              ? `<span class="mini-doc-vence">vence ${escapeHtml(fmtFecha(d.fecha_vencimiento))}</span>`
              : "";
            return `<div class="mini-doc">
              <span class="mini-doc-label">${escapeHtml(t.label)}${venceHtml}</span>
              <span class="status-pill ${estadoClass(est)}">${estadoLabel(est, t)}</span>
            </div>`;
          }).join("")}
        </div>
      </div>`;
  }).join("");

  vehiculosGrid.querySelectorAll(".entity-card").forEach((card) => {
    card.addEventListener("click", () => abrirModalVehiculo(card.getAttribute("data-placa")));
  });
}

function renderConductores(){
  const term = (buscarConductor.value || "").trim().toLowerCase();
  const rows = (currentData?.conductores || []).filter((c) =>
    !term || (c.nombre || "").toLowerCase().includes(term) || (c.cedula || "").toLowerCase().includes(term)
  );
  if (!rows.length) {
    conductoresGrid.innerHTML = `<div class="empty-state">No hay conductores que coincidan.</div>`;
    return;
  }
  conductoresGrid.innerHTML = rows.map((c) => {
    const d = docFor(currentData.documentos_conductor, (x) => x.cedula === c.cedula && x.tipo === "LICENCIA_CONDUCCION");
    const est = d ? d.estado_vencimiento : null;
    return `
      <div class="entity-card" data-cedula="${escapeHtml(c.cedula)}">
        <div class="entity-card-head">
          <div>
            <div class="entity-card-title">${escapeHtml(c.nombre || "—")}</div>
            <div class="entity-card-sub">Cédula ${escapeHtml(c.cedula || "—")}${c.numero_interno ? ` · Int. ${escapeHtml(c.numero_interno)}` : ""}</div>
          </div>
          <span class="status-pill ${estadoClass(est)}">${estadoLabel(est)}</span>
        </div>
        <div class="entity-card-docs">
          <div class="mini-doc">
            <span class="mini-doc-label">Licencia de Conducción</span>
            <span class="status-pill ${estadoClass(est)}">${estadoLabel(est)}</span>
          </div>
        </div>
      </div>`;
  }).join("");

  conductoresGrid.querySelectorAll(".entity-card").forEach((card) => {
    card.addEventListener("click", () => abrirModalConductor(card.getAttribute("data-cedula")));
  });
}

// ---------------- Modal de documentos ----------------
function cerrarModal(){ docModal.classList.add("hidden"); docModalBody.innerHTML = ""; }
docModalClose.addEventListener("click", cerrarModal);
docModal.addEventListener("click", (ev) => { if (ev.target === docModal) cerrarModal(); });

function solicitudFotoActiva(placa, tipo){
  return (currentData?.solicitudes_foto_activas || []).find((s) => s.placa === placa && s.tipo === tipo) || null;
}

function abrirModalVehiculo(placa){
  const v = (currentData.vehiculos || []).find((x) => x.placa === placa);
  if (!v) return;
  const tiposConductor = new Set((currentData.tipos_flota_conductor || []).map((t) => t.tipo));
  docModalTitle.textContent = `${v.placa} · Interno ${v.interno || "—"} · ${descripcionVehiculo(v)}`;
  docModalBody.innerHTML = (currentData.tipos_flota || []).map((t) => {
    const d = docFor(currentData.documentos_flota, (x) => x.placa === placa && x.tipo === t.tipo);
    const est = d ? d.estado_vencimiento : null;
    const esPreventivo = t.tipo === "MANTENIMIENTO_PREVENTIVO";
    const metaHtml = esPreventivo
      ? (d?.fecha_vencimiento ? `Próxima bimensual programada: <b>${fmtFecha(d.fecha_vencimiento)}</b>` : "Todavía no hay bimensual registrada.")
      : t.sin_vencimiento
        ? (d ? `No vence · ${escapeHtml(d.nombre_archivo_original || "archivo cargado")}` : "Sin documento registrado. No vence: solo sube el archivo.")
        : docMetaHtml(d);
    const solicitud = tiposConductor.has(t.tipo) ? solicitudFotoActiva(placa, t.tipo) : null;
    const botonPedirFoto = !tiposConductor.has(t.tipo) ? "" : solicitud
      ? `<button class="btn btn-sm btn-ghost" disabled title="Esperando a que el conductor la envíe">⏳ Foto solicitada</button>`
      : `<button class="btn btn-sm btn-ghost btn-pedir-foto">📸 Pedir foto al conductor</button>`;
    const accionesHtml = esPreventivo
      ? `
        <label class="prog-modo-toggle">
          <input type="checkbox" class="modo-realizada" checked />
          Ya se hizo la preventiva
        </label>
        <div class="prog-modo-aviso prog-modo-aviso-hecha">
          ✅ Vas a <b>registrar que el vehículo YA hizo</b> su mantenimiento preventivo. La próxima queda programada sola, 2 meses después.
        </div>
        <div class="prog-modo-aviso prog-modo-aviso-reprogramar hidden">
          ⚠️ NO vas a registrar que se hizo la preventiva — solo vas a <b>cambiar la fecha programada</b>, sin evidencia. Si el vehículo ya la hizo, vuelve a marcar la casilla de arriba.
        </div>
        <div class="doc-row-actions">
          ${d?.storage_path ? `<button class="btn btn-sm btn-ver ver-archivo" data-bucket="flota-documentos" data-path="${escapeHtml(d.storage_path)}">👁 Ver archivo</button>` : ""}
          <button class="btn btn-sm btn-ghost btn-ver-historial">📜 Ver historial</button>
          <input type="date" class="fecha-venc" data-preventivo="1" title="Fecha" />
          <label class="doc-file-label file-label-hecha">📎 <span class="file-txt">Foto de la preventiva (obligatoria)</span>
            <input type="file" class="file-input" accept="application/pdf,image/*" />
          </label>
          <button class="btn btn-primary btn-sm btn-subir">✅ Registrar preventiva hecha</button>
        </div>
        <div class="doc-row-historial hidden"></div>`
      : `
        <div class="doc-row-actions">
          ${d?.storage_path ? `<button class="btn btn-sm btn-ver ver-archivo" data-bucket="flota-documentos" data-path="${escapeHtml(d.storage_path)}">👁 Ver archivo</button>` : ""}
          ${botonPedirFoto}
          ${t.sin_vencimiento ? "" : `<input type="date" class="fecha-venc" value="${d?.fecha_vencimiento || ""}" />`}
          <label class="doc-file-label">📎 <span class="file-txt">Elegir archivo</span>
            <input type="file" class="file-input" accept="application/pdf,image/*" />
          </label>
          <button class="btn btn-primary btn-sm btn-subir">Subir</button>
        </div>`;
    return `
      <div class="doc-row" data-tipo="${escapeHtml(t.tipo)}" data-doc-id="${escapeHtml(d?.id || "")}" data-fecha-actual="${escapeHtml(d?.fecha_vencimiento || "")}">
        <div class="doc-row-head">
          <span class="doc-row-title">${escapeHtml(t.label)}</span>
          <span class="status-pill ${estadoClass(est)}">${estadoLabel(est, t)}</span>
        </div>
        <div class="doc-row-meta">${metaHtml}</div>
        ${accionesHtml}
      </div>`;
  }).join("");

  bindDocRowEvents(docModalBody, { kind: "flota", placa: v.placa });

  docModalBody.querySelectorAll(".btn-pedir-foto").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const tipo = btn.closest(".doc-row").getAttribute("data-tipo");
      btn.disabled = true;
      btn.textContent = "Enviando…";
      try {
        await callFn("solicitar_foto_documento", { placa: v.placa, tipo });
        showToast("Se le pidió la foto al conductor. La verá en su checklist.", "ok");
        await cargarListado();
        abrirModalVehiculo(placa);
      } catch (err) {
        showToast(err.message || "No se pudo enviar la solicitud.", "err");
        btn.disabled = false;
        btn.textContent = "📸 Pedir foto al conductor";
      }
    });
  });

  docModalBody.querySelectorAll(".btn-ver-historial").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const row = btn.closest(".doc-row");
      const tipo = row.getAttribute("data-tipo");
      const historialEl = row.querySelector(".doc-row-historial");
      if (!historialEl.classList.contains("hidden")) {
        historialEl.classList.add("hidden");
        return;
      }
      btn.disabled = true;
      btn.textContent = "Cargando…";
      try {
        const { historial } = await callFn("historial_documento", { placa: v.placa, tipo });
        historialEl.innerHTML = !historial.length
          ? `<div class="muted" style="padding:6px 0">Todavía no hay registros anteriores.</div>`
          : `<div class="doc-historial-titulo">📜 Historial de bimensuales</div>` + historial.map((h) => `
              <div class="doc-historial-item">
                <span>${h.fecha_vencimiento ? fmtFecha(h.fecha_vencimiento) : "Sin fecha"}</span>
                <span class="muted">${new Date(h.created_at).toLocaleDateString("es-CO")}${h.subido_por_conductor ? " · enviada por el conductor" : ""}</span>
                ${h.storage_path ? `<button class="btn btn-sm btn-ghost btn-ver-historial-foto" data-path="${escapeHtml(h.storage_path)}">👁 Ver foto</button>` : `<span class="muted">Sin foto</span>`}
              </div>`).join("");
        historialEl.querySelectorAll(".btn-ver-historial-foto").forEach((a) => {
          a.addEventListener("click", async () => {
            try {
              const { url } = await callFn("ver_documento", { bucket: "flota-documentos", path: a.getAttribute("data-path") });
              if (url) window.open(url, "_blank", "noopener");
            } catch (err) {
              showToast(err.message || "No se pudo abrir la foto.", "err");
            }
          });
        });
        historialEl.classList.remove("hidden");
      } catch (err) {
        showToast(err.message || "No se pudo cargar el historial.", "err");
      } finally {
        btn.disabled = false;
        btn.textContent = "📜 Ver historial";
      }
    });
  });

  docModal.classList.remove("hidden");
}

function abrirModalConductor(cedula){
  const c = (currentData.conductores || []).find((x) => x.cedula === cedula);
  if (!c) return;
  docModalTitle.textContent = `${c.nombre || "—"} · CC ${c.cedula}`;
  docModalBody.innerHTML = (currentData.tipos_conductor || []).map((t) => {
    const d = docFor(currentData.documentos_conductor, (x) => x.cedula === cedula && x.tipo === t.tipo);
    const est = d ? d.estado_vencimiento : null;
    return `
      <div class="doc-row" data-tipo="${escapeHtml(t.tipo)}" data-doc-id="${escapeHtml(d?.id || "")}" data-fecha-actual="${escapeHtml(d?.fecha_vencimiento || "")}">
        <div class="doc-row-head">
          <span class="doc-row-title">${escapeHtml(t.label)}</span>
          <span class="status-pill ${estadoClass(est)}">${estadoLabel(est)}</span>
        </div>
        <div class="doc-row-meta">
          ${docMetaHtml(d)}
        </div>
        <div class="doc-row-actions">
          ${d?.storage_path ? `<button class="btn btn-sm btn-ver ver-archivo" data-bucket="conductor-documentos" data-path="${escapeHtml(d.storage_path)}">👁 Ver archivo</button>` : ""}
          <select class="categoria-lic" style="max-width:220px">
            ${CATEGORIAS_LICENCIA_BUS.map((cat) => `<option value="${cat.valor}" ${(d?.categoria_licencia || "C2") === cat.valor ? "selected" : ""}>${escapeHtml(cat.label)}</option>`).join("")}
          </select>
          <input type="date" class="fecha-venc" value="${d?.fecha_vencimiento || ""}" />
          <label class="doc-file-label">📎 <span class="file-txt">Elegir archivo</span>
            <input type="file" class="file-input" accept="application/pdf,image/*" />
          </label>
          <button class="btn btn-primary btn-sm btn-subir">Subir</button>
        </div>
      </div>`;
  }).join("");

  bindDocRowEvents(docModalBody, { kind: "conductor", cedula: c.cedula });
  docModal.classList.remove("hidden");
}

// Sin archivo nuevo pero con otra fecha = solo se corrige la fecha del
// documento ya cargado; el boton lo dice para que no haya duda.
function esSoloCambioFecha(row){
  if (row.getAttribute("data-tipo") === "MANTENIMIENTO_PREVENTIVO") return false;
  const file = row.querySelector(".file-input")?.files?.[0];
  const fecha = row.querySelector(".fecha-venc")?.value || "";
  const docId = row.getAttribute("data-doc-id");
  return !file && !!docId && !!fecha && fecha !== row.getAttribute("data-fecha-actual");
}

function actualizarBotonSubir(row){
  const btn = row.querySelector(".btn-subir");
  if (!btn || row.getAttribute("data-tipo") === "MANTENIMIENTO_PREVENTIVO") return;
  btn.textContent = esSoloCambioFecha(row) ? "💾 Guardar fecha" : "Subir";
}

function bindDocRowEvents(container, ctx){
  container.querySelectorAll(".file-input").forEach((input) => {
    input.addEventListener("change", () => {
      const txt = input.closest(".doc-file-label").querySelector(".file-txt");
      txt.textContent = input.files?.[0]?.name || "Elegir archivo";
      actualizarBotonSubir(input.closest(".doc-row"));
    });
  });
  container.querySelectorAll(".fecha-venc").forEach((input) => {
    input.addEventListener("input", () => actualizarBotonSubir(input.closest(".doc-row")));
    input.addEventListener("change", () => actualizarBotonSubir(input.closest(".doc-row")));
  });
  container.querySelectorAll(".ver-archivo").forEach((a) => {
    a.addEventListener("click", async (ev) => {
      ev.preventDefault();
      try {
        const { url } = await callFn("ver_documento", { bucket: a.getAttribute("data-bucket"), path: a.getAttribute("data-path") });
        if (url) window.open(url, "_blank", "noopener");
      } catch (err) {
        showToast(err.message || "No se pudo abrir el archivo.", "err");
      }
    });
  });
  // El administrador decide que carro va a preventiva y cual no -- por eso no
  // siempre se calcula sola (+2 meses desde hoy). Destildando la casilla se
  // puede escribir la proxima fecha programada directamente, incluida una
  // fecha anterior a hoy si asi se decidio.
  container.querySelectorAll(".modo-realizada").forEach((chk) => {
    chk.addEventListener("change", () => {
      const row = chk.closest(".doc-row");
      const btnSubir = row.querySelector(".btn-subir");
      const avisoHecha = row.querySelector(".prog-modo-aviso-hecha");
      const avisoReprogramar = row.querySelector(".prog-modo-aviso-reprogramar");
      const fileLabel = row.querySelector(".file-label-hecha");
      if (avisoHecha) avisoHecha.classList.toggle("hidden", !chk.checked);
      if (avisoReprogramar) avisoReprogramar.classList.toggle("hidden", chk.checked);
      if (fileLabel) fileLabel.classList.toggle("hidden", !chk.checked);
      if (btnSubir) {
        btnSubir.textContent = chk.checked ? "✅ Registrar preventiva hecha" : "📅 Solo reprogramar fecha";
        btnSubir.classList.toggle("btn-primary", chk.checked);
        btnSubir.classList.toggle("btn-reprogramar", !chk.checked);
      }
    });
  });
  container.querySelectorAll(".btn-subir").forEach((btn) => {
    const row0 = btn.closest(".doc-row");
    btn.addEventListener("click", async () => {
      const row = row0;
      const tipo = row.getAttribute("data-tipo");
      const esPreventivo = tipo === "MANTENIMIENTO_PREVENTIVO";
      const file = row.querySelector(".file-input").files?.[0];
      let fecha = row.querySelector(".fecha-venc")?.value || "";
      const esRealizada = row.querySelector(".modo-realizada")?.checked;
      const textoOriginal = btn.textContent;
      if (!esPreventivo && esSoloCambioFecha(row)) {
        btn.disabled = true;
        btn.textContent = "Guardando…";
        try {
          const { fecha_mostrada } = await callFn("corregir_fecha", {
            kind: ctx.kind,
            id: row.getAttribute("data-doc-id"),
            fecha_vencimiento: fecha,
          });
          if (fecha_mostrada && fecha_mostrada !== fecha) {
            showToast(`Fecha guardada, pero hay otro registro más reciente (${fmtFecha(fecha_mostrada)}) que sigue mandando. Revisa el historial.`, "err");
          } else {
            showToast("Fecha actualizada.", "ok");
          }
          await cargarListado();
          if (ctx.kind === "flota") abrirModalVehiculo(ctx.placa); else abrirModalConductor(ctx.cedula);
        } catch (err) {
          showToast(err.message || "No se pudo guardar la fecha.", "err");
          btn.disabled = false;
          btn.textContent = textoOriginal;
        }
        return;
      }
      if (esPreventivo) {
        if (!fecha) { showToast("Indica la fecha.", "err"); return; }
        if (esRealizada && !file) { showToast("Debes adjuntar la foto de la preventiva.", "err"); return; }
        if (esRealizada) fecha = addMonthsISO(fecha, 2);
      } else if (!file) {
        showToast(!row.querySelector(".fecha-venc")
          ? "Elige el archivo para subirlo."
          : row.getAttribute("data-doc-id")
            ? "Cambia la fecha para corregirla, o elige un archivo nuevo para subir."
            : "Este documento todavía no existe: elige el archivo y la fecha para subirlo.", "err");
        return;
      }
      btn.disabled = true;
      btn.textContent = esPreventivo ? "Guardando…" : "Subiendo…";
      try {
        const fd = new FormData();
        fd.set("tipo", tipo);
        fd.set("fecha_vencimiento", fecha);
        if (esPreventivo) fd.set("modo", esRealizada ? "hecha" : "reprogramar");
        if (file && (!esPreventivo || esRealizada)) fd.set("file", file);
        let resultado = null;
        if (ctx.kind === "flota") {
          fd.set("placa", ctx.placa);
          resultado = await callFnUpload("subir_flota", fd);
        } else {
          fd.set("cedula", ctx.cedula);
          const categoria = row.querySelector(".categoria-lic")?.value || "";
          fd.set("categoria_licencia", categoria);
          await callFnUpload("subir_conductor", fd);
        }
        // Al renovar la Tecnomecanica el sistema corre tambien la bimensual
        // sola (el carro ya salio de ruta al taller) -- se avisa aqui para
        // que el coordinador sepa que no tiene que registrarla aparte.
        if (resultado?.bimensual_corrida) {
          showToast(`Documento subido. Bimensual corrida automáticamente: próxima el ${fmtFecha(resultado.bimensual_corrida)}.`, "ok");
        } else {
          showToast(!esPreventivo ? "Documento subido correctamente." : esRealizada ? "Preventiva registrada. Próxima programada automáticamente." : "Fecha reprogramada (no se registró que se hizo).", "ok");
        }
        await cargarListado();
        if (ctx.kind === "flota") abrirModalVehiculo(ctx.placa); else abrirModalConductor(ctx.cedula);
      } catch (err) {
        showToast(err.message || "No se pudo guardar.", "err");
        btn.disabled = false;
        btn.textContent = textoOriginal;
      }
    });
  });
}

// ---------------- Tabs / busqueda ----------------
document.querySelectorAll(".section-tab").forEach((tab) => {
  tab.addEventListener("click", () => {
    document.querySelectorAll(".section-tab").forEach((t) => t.classList.remove("active"));
    tab.classList.add("active");
    tab.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
    const target = tab.getAttribute("data-section");
    secVehiculos.classList.toggle("hidden", target !== "vehiculos");
    secConductores.classList.toggle("hidden", target !== "conductores");
    secProgramacion.classList.toggle("hidden", target !== "programacion");
    secEscaneo.classList.toggle("hidden", target !== "escaneo");
    secPreoperacional.classList.toggle("hidden", target !== "preoperacional");
    if (target === "programacion") renderProgramacion();
    if (target === "escaneo") cargarEscaneos();
    if (target === "preoperacional") { cargarPreoperacionales(); cargarCumplimiento(); }
  });
});
buscarVehiculo.addEventListener("input", renderVehiculos);

vehFiltros.querySelectorAll(".prog-filtro").forEach((btn) => {
  btn.addEventListener("click", () => {
    vehFiltros.querySelectorAll(".prog-filtro").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    vehFiltroActivo = btn.getAttribute("data-filtro");
    vehDocActivo = "todos";
    renderVehiculos();
  });
});

// La misma lista que se esta viendo, en PDF, para salir a buscar los papeles.
btnExportarFaltantesPdf.addEventListener("click", () => {
  const rows = vehiculosFiltrados();
  if (!rows.length) { showToast("No hay vehículos para exportar con este filtro.", "warn"); return; }
  const titulo = vehFiltroActivo === "todos" ? "Vehículos" : `Documentos · ${TITULO_FILTRO_VEH[vehFiltroActivo]}`;
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const margin = 40;
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  let y = margin;

  doc.setFontSize(14);
  doc.text(`${titulo} · ${(currentData?.rutas || []).join(", ")}`, margin, y);
  y += 18;
  doc.setFontSize(9);
  doc.text(`Generado: ${new Date().toLocaleString("es-CO")} · ${rows.length} vehículos`, margin, y);
  y += 24;

  const salto = (alto) => { if (y + alto > pageHeight - margin) { doc.addPage(); y = margin; } };

  const encabezado = () => {
    doc.setFontSize(10);
    doc.setFont(undefined, "bold");
    doc.text("Interno", margin, y);
    doc.text("Placa", margin + 60, y);
    doc.text("Marca", margin + 140, y);
    doc.text("Modelo", margin + 280, y);
    doc.setFont(undefined, "normal");
    y += 6;
    doc.line(margin, y, pageWidth - margin, y);
    y += 14;
  };
  const fila = (v) => {
    salto(16);
    doc.text(String(v.interno || "—"), margin, y);
    doc.text(String(v.placa || "—"), margin + 60, y);
    doc.text(String(v.marca || "—"), margin + 140, y);
    doc.text(String(v.modelo || "—"), margin + 280, y);
    y += 16;
  };

  if (vehFiltroActivo === "todos") {
    encabezado();
    rows.forEach(({ v }) => fila(v));
  } else {
    // Una hoja de trabajo por documento: el que sale a buscar los SOAT no
    // tiene que leerse toda la lista.
    gruposPorDocumento(rows).forEach((g, i) => {
      salto(80);
      if (i > 0) y += 10;
      doc.setFontSize(12);
      doc.setFont(undefined, "bold");
      doc.text(`${g.label} · ${g.filas.length} vehículo${g.filas.length === 1 ? "" : "s"}`, margin, y);
      doc.setFont(undefined, "normal");
      doc.setFontSize(10);
      y += 16;
      encabezado();
      g.filas.forEach(({ v }) => fila(v));
    });
  }

  const ruta = ((currentData?.rutas || [])[0] || "ruta").replace(/[^\w-]+/g, "_");
  const sufijo = vehDocActivo === "todos" ? "" : `_${vehDocActivo.toLowerCase()}`;
  doc.save(`documentos_${vehFiltroActivo}${sufijo}_${ruta}_${hoyISO()}.pdf`);
});
buscarConductor.addEventListener("input", renderConductores);

// ---------------- Agregar conductor ----------------
// El roster de employees para Zamora/Aranjuez estaba muy incompleto (Sonar no
// tiene esa relacion por ruta), asi que el coordinador -- que si sabe quienes
// son sus conductores -- los agrega el mismo aqui.
function abrirNuevoConductorModal(){
  nuevoConductorBuscarSonar.value = "";
  nuevoConductorSonarResultados.innerHTML = "";
  nuevoConductorSonarResultados.classList.add("hidden");
  nuevoConductorCedula.value = "";
  nuevoConductorNombre.value = "";
  nuevoConductorInterno.value = "";
  nuevoConductorVehiculo.value = "";
  nuevoConductorMsg.textContent = "";
  nuevoConductorModal.classList.remove("hidden");
  nuevoConductorBuscarSonar.focus();
}
function cerrarNuevoConductorModal(){ nuevoConductorModal.classList.add("hidden"); }
btnNuevoConductor.addEventListener("click", abrirNuevoConductorModal);
nuevoConductorClose.addEventListener("click", cerrarNuevoConductorModal);
nuevoConductorModal.addEventListener("click", (ev) => { if (ev.target === nuevoConductorModal) cerrarNuevoConductorModal(); });

// Autocompletar desde Sonar: Sonar tiene nombre+cedula correctos pero no
// sabe si es de Zamora o Aranjuez, asi que solo llena el formulario -- el
// coordinador sigue siendo quien decide agregarlo a su lista.
let sonarBuscarTimer = null;
nuevoConductorBuscarSonar.addEventListener("input", () => {
  const q = nuevoConductorBuscarSonar.value.trim();
  clearTimeout(sonarBuscarTimer);
  if (q.length < 3) {
    nuevoConductorSonarResultados.classList.add("hidden");
    return;
  }
  sonarBuscarTimer = setTimeout(async () => {
    try {
      const { resultados } = await callFn("buscar_conductor_sonar", { query: q });
      if (!resultados.length) {
        nuevoConductorSonarResultados.innerHTML = `<div class="sonar-resultado-vacio muted">Sin coincidencias en Sonar. Puedes escribirlo manualmente abajo.</div>`;
      } else {
        nuevoConductorSonarResultados.innerHTML = resultados.map((r) => `
          <button type="button" class="sonar-resultado-item" data-cedula="${escapeHtml(r.cedula)}" data-nombre="${escapeHtml(r.nombre)}">
            <b>${escapeHtml(r.nombre)}</b><span class="muted"> · CC ${escapeHtml(r.cedula)}</span>
          </button>`).join("");
        nuevoConductorSonarResultados.querySelectorAll(".sonar-resultado-item").forEach((btn) => {
          btn.addEventListener("click", () => {
            nuevoConductorCedula.value = btn.getAttribute("data-cedula");
            nuevoConductorNombre.value = btn.getAttribute("data-nombre");
            nuevoConductorSonarResultados.classList.add("hidden");
            nuevoConductorBuscarSonar.value = btn.getAttribute("data-nombre");
          });
        });
      }
      nuevoConductorSonarResultados.classList.remove("hidden");
    } catch (err) {
      nuevoConductorSonarResultados.classList.add("hidden");
    }
  }, 350);
});

btnGuardarNuevoConductor.addEventListener("click", async () => {
  const cedula = nuevoConductorCedula.value.trim();
  const nombre = nuevoConductorNombre.value.trim();
  const numeroInterno = nuevoConductorInterno.value.trim();
  const vehiculoAsociado = nuevoConductorVehiculo.value.trim();
  nuevoConductorMsg.textContent = "";
  if (!cedula || !nombre) { nuevoConductorMsg.textContent = "Indica la cédula y el nombre."; return; }
  btnGuardarNuevoConductor.disabled = true;
  btnGuardarNuevoConductor.textContent = "Guardando…";
  try {
    await callFn("agregar_conductor", {
      cedula, nombre,
      numero_interno: numeroInterno || null,
      vehiculo_asociado: vehiculoAsociado || null,
    });
    showToast("Conductor agregado.", "ok");
    cerrarNuevoConductorModal();
    await cargarListado();
    renderConductores();
  } catch (err) {
    nuevoConductorMsg.textContent = err.message || "No se pudo guardar el conductor.";
  } finally {
    btnGuardarNuevoConductor.disabled = false;
    btnGuardarNuevoConductor.textContent = "Guardar conductor";
  }
});

// ---------------- Escaneo de tarjetas de despacho ----------------
function hoyISO(){
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
fechaEscaneo.value = hoyISO();

async function cargarEscaneos(){
  try {
    const { escaneos } = await callFn("listar_escaneos", { fecha: fechaEscaneo.value });
    escaneosActuales = escaneos || [];
    renderEscaneos();
  } catch (err) {
    showToast(err.message || "No se pudieron cargar las tarjetas escaneadas.", "err");
  }
}

function renderEscaneos(){
  scanContador.textContent = `${escaneosActuales.length} foto${escaneosActuales.length === 1 ? "" : "s"}`;
  if (!escaneosActuales.length) {
    escaneosGrid.innerHTML = `<div class="empty-state">Sin tarjetas escaneadas este día todavía.</div>`;
    return;
  }
  escaneosGrid.innerHTML = escaneosActuales.map((e) => {
    const hora = e.created_at ? new Date(e.created_at).toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit" }) : "";
    return `
      <div class="scan-thumb" data-id="${escapeHtml(e.id)}">
        <img src="${escapeHtml(e.url || "")}" alt="Tarjeta de despacho" loading="lazy" />
        <button class="scan-remove" data-id="${escapeHtml(e.id)}" title="Eliminar">✕</button>
        ${hora ? `<div class="scan-thumb-time">${escapeHtml(hora)}</div>` : ""}
      </div>`;
  }).join("");

  escaneosGrid.querySelectorAll(".scan-remove").forEach((btn) => {
    btn.addEventListener("click", async () => {
      if (!window.confirm("¿Eliminar esta foto de tarjeta de despacho?")) return;
      try {
        await callFn("eliminar_escaneo", { id: btn.getAttribute("data-id") });
        await cargarEscaneos();
      } catch (err) {
        showToast(err.message || "No se pudo eliminar.", "err");
      }
    });
  });
}

async function subirFotoEscaneo(file){
  if (!file) return;
  try {
    showToast("Subiendo foto…", "ok");
    const fd = new FormData();
    fd.set("ruta", (currentData?.rutas || [])[0] || "");
    fd.set("fecha", fechaEscaneo.value);
    fd.set("file", file);
    await callFnUpload("subir_escaneo", fd);
    await cargarEscaneos();
    showToast("Tarjeta guardada.", "ok");
  } catch (err) {
    showToast(err.message || "No se pudo subir la foto.", "err");
  }
}

fechaEscaneo.addEventListener("change", cargarEscaneos);
inputEscanear.addEventListener("change", () => {
  const file = inputEscanear.files?.[0];
  inputEscanear.value = "";
  subirFotoEscaneo(file);
});
btnElegirGaleria.addEventListener("click", () => inputEscanearGaleria.click());
inputEscanearGaleria.addEventListener("change", async () => {
  const files = Array.from(inputEscanearGaleria.files || []);
  inputEscanearGaleria.value = "";
  for (const file of files) {
    await subirFotoEscaneo(file);
  }
});

function loadImage(url){
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("No se pudo leer una de las fotos."));
    img.src = url;
  });
}

function imagenAJpegDataUrl(img, maxDim, calidad){
  const escala = Math.min(1, maxDim / Math.max(img.width, img.height));
  const w = Math.max(1, Math.round(img.width * escala));
  const h = Math.max(1, Math.round(img.height * escala));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  canvas.getContext("2d").drawImage(img, 0, 0, w, h);
  return { dataUrl: canvas.toDataURL("image/jpeg", calidad), w, h };
}

btnGenerarPdf.addEventListener("click", async () => {
  if (!escaneosActuales.length) { showToast("No hay tarjetas escaneadas este día para generar el PDF.", "warn"); return; }
  if (!window.confirm(`Se va a generar el PDF con ${escaneosActuales.length} foto(s) y luego se vaciará el visor para el siguiente turno. ¿Continuar?`)) return;
  btnGenerarPdf.disabled = true;
  btnGenerarPdf.textContent = "Generando…";
  try {
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ unit: "pt", format: "a4" });
    const pageW = doc.internal.pageSize.getWidth();
    const pageH = doc.internal.pageSize.getHeight();
    const margen = 24;
    const generadoEl = new Date().toLocaleString("es-CO", { dateStyle: "short", timeStyle: "short" });

    for (let i = 0; i < escaneosActuales.length; i++) {
      const img = await loadImage(escaneosActuales[i].url);
      const { dataUrl, w, h } = imagenAJpegDataUrl(img, 1600, 0.82);
      if (i > 0) doc.addPage();
      const maxW = pageW - margen * 2;
      const maxH = pageH - margen * 2;
      const ratio = Math.min(maxW / w, maxH / h);
      const outW = w * ratio;
      const outH = h * ratio;
      doc.addImage(dataUrl, "JPEG", (pageW - outW) / 2, (pageH - outH) / 2, outW, outH);
      doc.setFontSize(8);
      doc.setTextColor(120);
      doc.text(`Generado: ${generadoEl}`, margen, pageH - 10);
      doc.text(`${i + 1} / ${escaneosActuales.length}`, pageW - margen, pageH - 10, { align: "right" });
    }

    const ruta = ((currentData?.rutas || [])[0] || "ruta").replace(/[^\w-]+/g, "_");
    doc.save(`tarjetas_despacho_${ruta}_${fechaEscaneo.value}.pdf`);

    // Una vez generado el PDF, se vacia el visor de este dia para que el
    // siguiente turno empiece de cero (ya quedo todo junto en el PDF).
    btnGenerarPdf.textContent = "Vaciando visor…";
    for (const e of escaneosActuales) {
      await callFn("eliminar_escaneo", { id: e.id });
    }
    await cargarEscaneos();
    showToast("PDF generado y visor vaciado.", "ok");
  } catch (err) {
    showToast(err.message || "No se pudo generar el PDF.", "err");
  } finally {
    btnGenerarPdf.disabled = false;
    btnGenerarPdf.textContent = "📄 Generar PDF del día";
  }
});

// ---------------- Checklist preoperacional ----------------
function isoOffsetDias(dias){
  const d = new Date();
  d.setDate(d.getDate() - dias);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

async function cargarPreoperacionales(){
  try {
    const extra = {};
    if (preopRangoActivo === "hoy") { extra.desde = hoyISO(); extra.hasta = hoyISO(); }
    else if (preopRangoActivo === "7") { extra.desde = isoOffsetDias(6); extra.hasta = hoyISO(); }
    else if (preopRangoActivo === "30") { extra.desde = isoOffsetDias(29); extra.hasta = hoyISO(); }
    const { preoperacionales, evidencias } = await callFn("listar_preoperacionales", extra);
    preopActuales = preoperacionales || [];
    preopEvidencias = evidencias || [];
    // js/avisos.js trae quién revisó cada una (v1.16.2).
    document.dispatchEvent(new CustomEvent("portal:preops", { detail: { fechas: preopActuales.map((x) => x.fecha) } }));
    renderPreopList();
  } catch (err) {
    showToast(err.message || "No se pudieron cargar los preoperacionales.", "err");
  }
}

function badgeEstado(estado){
  return { OK: "🟢 OK", ALERTA: "🟡 Alerta", CRITICO: "🔴 Crítico" }[estado] || (estado || "—");
}
function claseEstado(estado){
  return { OK: "st-ok", ALERTA: "st-alerta", CRITICO: "st-critico" }[estado] || "";
}

function fallasDe(p){
  return PREOP_SECCIONES.flatMap((s) => s.items)
    .map((item) => {
      const valor = p[PREOP_COLUMNA[item.key]];
      const nivel = (PREOP_NIVELES[item.key] || {})[valor] ?? 0;
      return { item, valor, nivel };
    })
    .filter((x) => x.nivel > 0);
}

function preopFilasFiltradas(){
  const term = (buscarPreop.value || "").trim().toLowerCase();
  return preopActuales.filter((p) => {
    if (preopEstadoActivo !== "todas" && p.estado_general !== preopEstadoActivo) return false;
    if (!term) return true;
    return (p.placa || "").toLowerCase().includes(term)
      || (p.interno || "").toLowerCase().includes(term)
      || (p.conductor_nombre || "").toLowerCase().includes(term);
  });
}

function renderPreopList(){
  const filas = preopFilasFiltradas();
  if (!preopActuales.length) {
    preopList.innerHTML = `<div class="empty-state">Todavía no hay checklists preoperacionales en este período.</div>`;
    return;
  }
  if (!filas.length) {
    preopList.innerHTML = `<div class="empty-state">No hay checklists que coincidan con este filtro.</div>`;
    return;
  }
  // Placas que ya no operan (el portal no las muestra en Vehículos): se avisa en la fila.
  const placasActivas = new Set((currentData?.vehiculos || []).map((v) => v.placa));
  preopList.innerHTML = filas.map((p) => {
    const fallas = fallasDe(p);
    const hora = p.created_at ? new Date(p.created_at).toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit" }) : "";
    const yaNoOpera = placasActivas.size && !placasActivas.has(p.placa)
      ? ` · ⚠ placa que ya no opera`
      : "";
    return `
      <div class="preop-row ${claseEstado(p.estado_general)}" data-id="${escapeHtml(p.id)}">
        <div class="preop-row-main">
          <span class="preop-row-veh">${escapeHtml(p.placa)} <span class="preop-row-sub">Interno ${escapeHtml(p.interno || "—")} · ${escapeHtml(p.conductor_nombre || "—")}${yaNoOpera}</span></span>
          <span class="preop-row-fecha">${fmtFecha(p.fecha)}${hora ? ` · ${escapeHtml(hora)}` : ""}</span>
          <span class="preop-badge ${claseEstado(p.estado_general)}">${badgeEstado(p.estado_general)}</span>
        </div>
        ${fallas.length ? `<div class="preop-row-fallas">⚠ ${fallas.map((f) => `${escapeHtml(f.item.label)}: ${escapeHtml(f.valor)}`).join(" · ")}</div>` : ""}
      </div>`;
  }).join("");

  preopList.querySelectorAll(".preop-row").forEach((row) => {
    row.addEventListener("click", () => abrirPreopDetalle(row.getAttribute("data-id")));
  });
  document.dispatchEvent(new Event("portal:preop-lista"));
}

function renderPreopRadioGroup(item){
  const alertaHtml = item.key === "conductor_apto"
    ? `<div class="preop-apto-alerta hidden" data-apto-alerta>🛑 El conductor no debe salir a operar hoy. Regístralo igual y gestiona el reemplazo.</div>`
    : "";
  return `
    <div class="preop-item" data-key="${escapeHtml(item.key)}">
      <span class="preop-item-label">${escapeHtml(item.label)}</span>
      <div class="preop-radio-group">
        ${item.opciones.map((o) => `
          <label class="preop-radio-option">
            <input type="radio" name="preop_${escapeHtml(item.key)}" value="${escapeHtml(o.value)}" />
            ${escapeHtml(o.label)}
          </label>`).join("")}
      </div>
      ${alertaHtml}
    </div>`;
}

function cerrarPreopModal(){
  preopModal.classList.add("hidden");
  preopModalBody.innerHTML = "";
}
preopModalClose.addEventListener("click", cerrarPreopModal);
preopModal.addEventListener("click", (ev) => { if (ev.target === preopModal) cerrarPreopModal(); });

function abrirPreopForm(){
  preopModalTitle.textContent = "Nuevo checklist preoperacional";
  const vehiculos = (currentData?.vehiculos || []).slice().sort((a, b) => a.placa.localeCompare(b.placa));
  const conductores = (currentData?.conductores || []).slice().sort((a, b) => (a.nombre || "").localeCompare(b.nombre || ""));

  const seccionesHtml = PREOP_SECCIONES.map((s) => `
    <div class="preop-section-title">${escapeHtml(s.titulo)}</div>
    ${s.items.map((it) => renderPreopRadioGroup(it)).join("")}
  `).join("");

  preopModalBody.innerHTML = `
    <div class="preop-form-grid">
      <div class="preop-form-field">
        <label>Vehículo (placa) *</label>
        <select id="preopPlaca" required>
          <option value="" disabled selected>Selecciona el vehículo…</option>
          ${vehiculos.map((v) => `<option value="${escapeHtml(v.placa)}">${escapeHtml(v.placa)} — Interno ${escapeHtml(v.interno || "—")}</option>`).join("")}
        </select>
      </div>
      <div class="preop-form-field">
        <label>Conductor *</label>
        <select id="preopConductor" required>
          <option value="" disabled selected>Selecciona el conductor…</option>
          ${conductores.map((c) => `<option value="${escapeHtml(c.cedula)}">${escapeHtml(c.nombre)} — CC ${escapeHtml(c.cedula)}</option>`).join("")}
        </select>
      </div>
      <div class="preop-form-field">
        <label>Kilometraje *</label>
        <input type="number" inputmode="numeric" min="0" id="preopKilometraje" placeholder="Ej. 152340" required />
      </div>
    </div>
    ${seccionesHtml}
    <div class="preop-section-title">⛽ Combustible y Observaciones</div>
    ${renderPreopRadioGroup(PREOP_COMBUSTIBLE_ITEM)}
    <div class="preop-form-field" style="margin-bottom:14px">
      <label>Observaciones</label>
      <textarea id="preopObservaciones" rows="3" placeholder="Falla, comentario u observación adicional…" style="width:100%;padding:9px 11px;border:1px solid var(--line-strong);border-radius:8px;font-family:inherit"></textarea>
    </div>
    <div id="preopFormMsg" class="auth-status err"></div>
    <button class="btn btn-primary btn-block" id="btnGuardarPreop">💾 Guardar checklist</button>
  `;

  preopModalBody.querySelectorAll(".preop-radio-option input").forEach((input) => {
    input.addEventListener("change", () => {
      const grupo = input.closest(".preop-radio-group");
      grupo.querySelectorAll(".preop-radio-option").forEach((o) => o.classList.remove("checked"));
      input.closest(".preop-radio-option").classList.add("checked");
      input.closest(".preop-item")?.classList.remove("has-error");
    });
  });

  const aptoAlerta = preopModalBody.querySelector("[data-apto-alerta]");
  preopModalBody.querySelectorAll('input[name="preop_conductor_apto"]').forEach((input) => {
    input.addEventListener("change", () => {
      aptoAlerta?.classList.toggle("hidden", input.value !== "No, no apto");
    });
  });

  document.getElementById("btnGuardarPreop").addEventListener("click", guardarPreopDesdeForm);
  preopModal.classList.remove("hidden");
}

async function guardarPreopDesdeForm(){
  const btn = document.getElementById("btnGuardarPreop");
  const msg = document.getElementById("preopFormMsg");
  msg.textContent = "";

  const placa = document.getElementById("preopPlaca").value;
  const cedula = document.getElementById("preopConductor").value;
  const kilometraje = document.getElementById("preopKilometraje").value;
  if (!placa || !cedula) {
    msg.textContent = "Selecciona el vehículo y el conductor.";
    return;
  }
  if (kilometraje === "" || Number(kilometraje) < 0) {
    msg.textContent = "Indica el kilometraje del vehículo.";
    return;
  }
  const conductor = (currentData.conductores || []).find((c) => c.cedula === cedula);

  const payload = { placa, conductor_cedula: cedula, conductor_nombre: conductor?.nombre || "", kilometraje: Number(kilometraje) };
  const todosLosItems = PREOP_SECCIONES.flatMap((s) => s.items).concat([PREOP_COMBUSTIBLE_ITEM]);
  let faltan = false;
  todosLosItems.forEach((it) => {
    const checked = preopModalBody.querySelector(`input[name="preop_${it.key}"]:checked`);
    const itemEl = preopModalBody.querySelector(`.preop-item[data-key="${it.key}"]`);
    if (!checked) {
      faltan = true;
      itemEl?.classList.add("has-error");
      return;
    }
    itemEl?.classList.remove("has-error");
    payload[it.key] = checked.value;
  });
  payload.observaciones = document.getElementById("preopObservaciones").value.trim();

  if (faltan) {
    msg.textContent = "Completa todas las verificaciones marcadas en rojo.";
    preopModalBody.querySelector(".has-error")?.scrollIntoView({ behavior: "smooth", block: "center" });
    return;
  }

  btn.disabled = true;
  btn.textContent = "Guardando…";
  try {
    const { preoperacional, alertas } = await callFn("guardar_preoperacional", payload);
    showToast("Checklist guardado.", "ok");
    await Promise.all([cargarPreoperacionales(), cargarCumplimiento()]);
    if (alertas && alertas.length) {
      abrirPreopDetalle(preoperacional.id);
    } else {
      cerrarPreopModal();
    }
  } catch (err) {
    msg.textContent = err.message || "No se pudo guardar el checklist.";
    btn.disabled = false;
    btn.textContent = "💾 Guardar checklist";
  }
}

// El detalle se puede abrir desde el Historial (preopActuales) o desde el panel
// de Cumplimiento del día (cumplimientoData, que puede ser un día distinto al
// que muestra el historial) -- se busca en ambos.
function buscarPreopPorId(id){
  return preopActuales.find((x) => x.id === id) || (cumplimientoData.preoperacionales || []).find((x) => x.id === id) || null;
}
function evidenciasDePreop(preopId){
  const map = new Map();
  [...preopEvidencias, ...(cumplimientoData.evidencias || [])].forEach((e) => map.set(e.id, e));
  return [...map.values()].filter((e) => e.preoperacional_id === preopId);
}

function abrirPreopDetalle(id){
  const p = buscarPreopPorId(id);
  if (!p) return;
  const hora = p.created_at ? new Date(p.created_at).toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit" }) : "";
  preopModalTitle.textContent = `${p.placa} · ${fmtFecha(p.fecha)}${hora ? ` · ${hora}` : ""}`;

  const todosLosItems = PREOP_SECCIONES.flatMap((s) => s.items);
  const detalleHtml = todosLosItems.map((it) => {
    const valor = p[PREOP_COLUMNA[it.key]];
    const nivel = (PREOP_NIVELES[it.key] || {})[valor] ?? 0;
    return `<div class="preop-detalle-item nivel-${nivel}">
      <span class="preop-detalle-item-label">${escapeHtml(it.label)}</span>
      <b>${escapeHtml(valor || "—")}</b>
    </div>`;
  }).join("");

  const fallas = fallasDe(p);
  // La aptitud del conductor no es una falla del vehículo: no tiene sentido
  // pedir una foto, se muestra aparte como aviso de seguridad.
  const fallasVehiculo = fallas.filter(({ item }) => item.key !== "conductor_apto");
  const noApto = p.conductor_apto === "No, no apto";
  const evidenciasPorCampo = {};
  evidenciasDePreop(p.id).forEach((e) => {
    (evidenciasPorCampo[e.campo] = evidenciasPorCampo[e.campo] || []).push(e);
  });

  const evidenciasHtml = fallasVehiculo.map(({ item }) => {
    const fotos = evidenciasPorCampo[item.key] || [];
    return `
      <div class="preop-evidencia-block" data-campo="${escapeHtml(item.key)}">
        <div class="preop-evidencia-head">
          <b>${escapeHtml(item.label)}</b>
          <label class="btn btn-sm btn-ghost" style="position:relative;cursor:pointer">
            📷 Agregar foto
            <input type="file" accept="image/*" capture="environment" class="preop-evid-input" style="position:absolute;inset:0;opacity:0;cursor:pointer" />
          </label>
        </div>
        <div class="preop-evidencia-fotos">
          ${fotos.map((f) => `<img src="${escapeHtml(f.url || "")}" alt="Evidencia" loading="lazy" />`).join("") || `<span class="muted" style="font-size:12px">Sin foto todavía.</span>`}
        </div>
      </div>`;
  }).join("");

  const decision = PREOP_DECISION[p.estado_general] || PREOP_DECISION.OK;

  preopModalBody.innerHTML = `
    <div class="preop-badge ${claseEstado(p.estado_general)}" style="display:inline-flex;gap:6px;margin-bottom:10px">${decision.icono} ${escapeHtml(decision.titulo)}</div>
    ${noApto ? `<div class="preop-apto-alerta" style="margin-bottom:10px">🛑 El conductor reportó que NO estaba en condiciones de conducir ese día.</div>` : ""}
    <div style="margin-bottom:10px;font-size:13px;color:var(--fg-soft)">
      Conductor: <b>${escapeHtml(p.conductor_nombre || "—")}</b> · CC ${escapeHtml(p.conductor_cedula || "—")} · Interno ${escapeHtml(p.interno || "—")} · Km ${escapeHtml(p.kilometraje ?? "—")}
      ${p.observaciones ? `<div style="margin-top:6px">📝 ${escapeHtml(p.observaciones)}</div>` : ""}
    </div>
    <div class="preop-detalle-grid">${detalleHtml}</div>
    ${fallasVehiculo.length ? `<div class="preop-section-title">📷 Evidencia de fallas</div>${evidenciasHtml}` : ""}
  `;

  preopModalBody.querySelectorAll(".preop-evid-input").forEach((input) => {
    input.addEventListener("change", async () => {
      const file = input.files?.[0];
      input.value = "";
      if (!file) return;
      const campo = input.closest(".preop-evidencia-block").getAttribute("data-campo");
      try {
        showToast("Subiendo foto…", "ok");
        const fd = new FormData();
        fd.set("preoperacional_id", p.id);
        fd.set("campo", campo);
        fd.set("file", file);
        await callFnUpload("subir_evidencia_preoperacional", fd);
        await Promise.all([cargarPreoperacionales(), cargarCumplimiento()]);
        abrirPreopDetalle(p.id);
        showToast("Foto guardada.", "ok");
      } catch (err) {
        showToast(err.message || "No se pudo subir la foto.", "err");
      }
    });
  });

  preopModal.classList.remove("hidden");
  // Abrir el checklist cuenta como "revisada" (js/avisos.js lo anota, v1.16.2).
  document.dispatchEvent(new CustomEvent("portal:preop-abierta", { detail: { id: p.id } }));
}

btnNuevoPreop.addEventListener("click", abrirPreopForm);
btnCopiarLinkPublico.addEventListener("click", async () => {
  const link = new URL("preoperacional.html", window.location.href).href;
  try {
    await navigator.clipboard.writeText(link);
    showToast("Link copiado. Compártelo con los conductores.", "ok");
  } catch {
    window.prompt("Copia este link y compártelo con los conductores:", link);
  }
});
buscarPreop.addEventListener("input", renderPreopList);
document.getElementById("preopFiltrosFecha").querySelectorAll(".preop-filtro").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.getElementById("preopFiltrosFecha").querySelectorAll(".preop-filtro").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    preopRangoActivo = btn.getAttribute("data-rango");
    cargarPreoperacionales();
  });
});
document.getElementById("preopFiltrosEstado").querySelectorAll(".preop-filtro").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.getElementById("preopFiltrosEstado").querySelectorAll(".preop-filtro").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    preopEstadoActivo = btn.getAttribute("data-estado");
    renderPreopList();
  });
});

btnExportarPreopPdf.addEventListener("click", () => {
  const filas = preopFilasFiltradas();
  if (!filas.length) { showToast("No hay filas para exportar con este filtro.", "warn"); return; }
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const margin = 40;
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const colFallas = margin + 340;
  let y = margin;

  doc.setFontSize(14);
  doc.text(`Checklist Preoperacional · ${(currentData?.rutas || []).join(", ")}`, margin, y);
  y += 18;
  doc.setFontSize(9);
  doc.text(`Generado: ${new Date().toLocaleString("es-CO")}`, margin, y);
  y += 24;

  doc.setFontSize(9.5);
  doc.setFont(undefined, "bold");
  doc.text("Fecha", margin, y);
  doc.text("Placa", margin + 60, y);
  doc.text("Interno", margin + 115, y);
  doc.text("Conductor", margin + 170, y);
  doc.text("Estado", margin + 280, y);
  doc.text("Fallas", colFallas, y);
  doc.setFont(undefined, "normal");
  y += 6;
  doc.line(margin, y, pageWidth - margin, y);
  y += 14;

  filas.forEach((p) => {
    const textoFallas = fallasDe(p).map((f) => `${f.item.label}: ${f.valor}`).join("; ") || "—";
    const lineasFallas = doc.splitTextToSize(textoFallas, pageWidth - margin - colFallas);
    const alturaFila = Math.max(14, lineasFallas.length * 11);
    if (y + alturaFila > pageHeight - margin) { doc.addPage(); y = margin; }
    doc.text(fmtFecha(p.fecha), margin, y);
    doc.text(String(p.placa || "—"), margin + 60, y);
    doc.text(String(p.interno || "—"), margin + 115, y);
    doc.text(String(p.conductor_nombre || "—").slice(0, 22), margin + 170, y);
    doc.text(badgeEstado(p.estado_general), margin + 280, y);
    doc.text(lineasFallas, colFallas, y);
    y += alturaFila + 6;
  });

  const ruta = ((currentData?.rutas || [])[0] || "ruta").replace(/[^\w-]+/g, "_");
  doc.save(`preoperacional_${ruta}_${hoyISO()}.pdf`);
});

// ---------------- Cumplimiento del día (quién hizo / no hizo el preoperacional) ----------------
// La fecha se pone al abrir el portal. Si el portal se queda abierto de un día para
// otro y estaba en "hoy", pasa sola al día nuevo; si escogieron otra fecha, se respeta.
let cumplHoyPuesto = hoyISO();
preopFechaCumplimiento.value = cumplHoyPuesto;
function fechaCumplimiento(){
  const hoy = hoyISO();
  if (cumplHoyPuesto !== hoy) {
    if (preopFechaCumplimiento.value === cumplHoyPuesto) preopFechaCumplimiento.value = hoy;
    cumplHoyPuesto = hoy;
  }
  return preopFechaCumplimiento.value || hoy;
}

async function cargarCumplimiento(){
  const fecha = fechaCumplimiento();
  try {
    const { preoperacionales, ausencias, evidencias } = await callFn("listar_preoperacionales", { desde: fecha, hasta: fecha });
    cumplimientoData = { preoperacionales: preoperacionales || [], ausencias: ausencias || [], evidencias: evidencias || [] };
    document.dispatchEvent(new CustomEvent("portal:preops", { detail: { fechas: [fecha] } }));
    renderCumplimiento();
  } catch (err) {
    showToast(err.message || "No se pudo cargar el cumplimiento del día.", "err");
  }
}

async function guardarJustificacion(btn, placa, fecha, motivo){
  if (!motivo) { showToast("Escribe el motivo antes de guardar.", "err"); return; }
  btn.disabled = true;
  try {
    await callFn("justificar_ausencia_preoperacional", { placa, fecha, motivo });
    showToast("Motivo guardado.", "ok");
    await cargarCumplimiento();
  } catch (err) {
    showToast(err.message || "No se pudo guardar el motivo.", "err");
    btn.disabled = false;
  }
}

function renderCumplimiento(){
  const fecha = preopFechaCumplimiento.value || hoyISO();
  const vehiculos = (currentData?.vehiculos || []).slice().sort((a, b) => a.placa.localeCompare(b.placa));

  const hechoPorPlaca = {};
  cumplimientoData.preoperacionales.forEach((p) => { if (p.fecha === fecha) hechoPorPlaca[p.placa] = p; });
  // Checklists hechos con una placa que ya no opera (ej. el interno 30 con la placa
  // vieja): cuentan para el bus activo con el mismo interno, con el aviso.
  const placasActivas = new Set(vehiculos.map((v) => v.placa));
  const otraPlacaPorInterno = {};
  cumplimientoData.preoperacionales.forEach((p) => {
    if (p.fecha === fecha && !placasActivas.has(p.placa) && p.interno) otraPlacaPorInterno[String(p.interno)] = p;
  });
  const justificadoPorPlaca = {};
  cumplimientoData.ausencias.forEach((a) => { if (a.fecha === fecha) justificadoPorPlaca[a.placa] = a; });

  let nHechos = 0, nJustificados = 0, nPendientes = 0;

  const filas = vehiculos.map((v) => {
    const p = hechoPorPlaca[v.placa] || otraPlacaPorInterno[String(v.interno || "")];
    if (p) {
      nHechos++;
      const hora = p.created_at ? new Date(p.created_at).toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit" }) : "";
      const otraPlaca = p.placa !== v.placa
        ? ` · ⚠ lo hizo con la placa ${escapeHtml(p.placa)}, que ya no opera`
        : "";
      return `
        <div class="cumpl-row cumpl-ok" data-id="${escapeHtml(p.id)}">
          <div class="cumpl-row-main">
            <span>✅ ${escapeHtml(v.placa)} <span class="preop-row-sub">Interno ${escapeHtml(v.interno || "—")}</span></span>
            <span class="preop-row-sub">Hecho${hora ? ` · ${escapeHtml(hora)}` : ""}${otraPlaca}</span>
          </div>
        </div>`;
    }
    const a = justificadoPorPlaca[v.placa];
    if (a) nJustificados++; else nPendientes++;
    return `
      <div class="cumpl-row ${a ? "cumpl-justificado" : "cumpl-pendiente"}" data-placa="${escapeHtml(v.placa)}">
        <div class="cumpl-row-main">
          <span>${a ? "📝" : "❌"} ${escapeHtml(v.placa)} <span class="preop-row-sub">Interno ${escapeHtml(v.interno || "—")}</span></span>
          ${a ? `<span class="cumpl-motivo">${escapeHtml(a.motivo)}</span>` : ""}
          <button class="btn btn-sm ${a ? "btn-ghost" : "btn-primary"} cumpl-btn-toggle">${a ? "✏ Editar motivo" : "📝 Justificar"}</button>
        </div>
        <div class="cumpl-row-inline hidden">
          <textarea class="cumpl-motivo-input" rows="2" placeholder="¿Por qué este vehículo no hizo el preoperacional? (ej. en taller, no operó, novedad del conductor…)">${escapeHtml(a?.motivo || "")}</textarea>
          <div style="display:flex;gap:8px;margin-top:6px">
            <button class="btn btn-primary btn-sm cumpl-btn-guardar">Guardar</button>
            <button class="btn btn-ghost btn-sm cumpl-btn-cancelar">Cancelar</button>
          </div>
        </div>
      </div>`;
  }).join("");

  preopCumplimientoResumen.innerHTML = `
    <span class="summary-chip chip-ok"><span class="n">${nHechos}</span> hicieron</span>
    <span class="summary-chip chip-warn"><span class="n">${nJustificados}</span> justificados</span>
    <span class="summary-chip chip-err"><span class="n">${nPendientes}</span> pendientes</span>
  `;
  preopCumplimientoList.innerHTML = filas || `<div class="empty-state">No hay vehículos en tu ruta.</div>`;

  preopCumplimientoList.querySelectorAll(".cumpl-ok").forEach((el) => {
    el.addEventListener("click", () => abrirPreopDetalle(el.getAttribute("data-id")));
  });
  document.dispatchEvent(new Event("portal:preop-lista"));
  preopCumplimientoList.querySelectorAll(".cumpl-btn-toggle").forEach((btn) => {
    btn.addEventListener("click", () => btn.closest(".cumpl-row").querySelector(".cumpl-row-inline").classList.toggle("hidden"));
  });
  preopCumplimientoList.querySelectorAll(".cumpl-btn-cancelar").forEach((btn) => {
    btn.addEventListener("click", () => btn.closest(".cumpl-row-inline").classList.add("hidden"));
  });
  preopCumplimientoList.querySelectorAll(".cumpl-btn-guardar").forEach((btn) => {
    btn.addEventListener("click", () => {
      const row = btn.closest(".cumpl-row");
      const placa = row.getAttribute("data-placa");
      const motivo = row.querySelector(".cumpl-motivo-input").value.trim();
      guardarJustificacion(btn, placa, fecha, motivo);
    });
  });
}

preopFechaCumplimiento.addEventListener("change", cargarCumplimiento);

// ---------------- Arranque ----------------
(async function init(){
  const { data } = await sb.auth.getSession();
  if (data?.session) {
    await mostrarApp();
  }
})();
