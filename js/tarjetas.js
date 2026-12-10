import { auth, db } from "./firebase-config.js";
import { formatearMonto, TARJETAS, obtenerHoyISO, armarIdPeriodo, guardarLoteFirestore, parsearMonto, mostrarAviso, deleteDoc, setDoc, updateDoc, confirmarAccion } from "./utils.js";
import { onAuthStateChanged }
  from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  collection, doc, getDoc,
  query, where, onSnapshot, orderBy
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const MESES = [
  "ENERO", "FEBRERO", "MARZO", "ABRIL", "MAYO", "JUNIO",
  "JULIO", "AGOSTO", "SEPTIEMBRE", "OCTUBRE", "NOVIEMBRE", "DICIEMBRE"
];

const hoy = new Date();
let mesActual = hoy.getMonth();
let anioActual = hoy.getFullYear();
let tarjetaActual = TARJETAS[0];

let unsubscribe = null;
let unsubscribePeriodo = null;
let uid = null;
let yaIniciado = false;
let ultimoItemsSnapshot = [];
let comisionActual = 0;
let ivaActual = 0;
let selloManual = null;
let periodoPagadoActual = false;
let cargandoPeriodoTarjeta = false;
let lotePendienteTarjeta = null;
let guardandoGasto = false;
let generacionDatosTarjeta = 0;
let generacionPeriodoTarjeta = 0;

onAuthStateChanged(auth, (user) => {
  if (user && !yaIniciado) {
    yaIniciado = true;
    uid = user.uid;
    iniciarModulo();
  }
});

function idPeriodo() {
  return armarIdPeriodo(tarjetaActual, mesActual, anioActual);
}

function escucharFechasPeriodo() {
  const generacion = ++generacionPeriodoTarjeta;
  if (unsubscribePeriodo) unsubscribePeriodo();
  const periodoId = idPeriodo();
  cargandoPeriodoTarjeta = true;
  periodoPagadoActual = false;
  comisionActual = 0;
  ivaActual = 0;
  selloManual = null;
  document.getElementById("tj-fecha-cierre").value = "";
  document.getElementById("tj-fecha-vencimiento").value = "";
  document.getElementById("tj-pagado").checked = false;
  document.getElementById("tj-pagado-texto").textContent = "";
  document.querySelector(".periodo-fechas").classList.remove("periodo-pagado");
  actualizarEstadoPeriodo("", "");
  actualizarBloqueoTarjeta();
  renderListaYTotales();
  const ref = doc(db, "users", uid, "tarjetasPeriodos", periodoId);
  unsubscribePeriodo = onSnapshot(ref, (snap) => {
    if (generacion !== generacionPeriodoTarjeta || periodoId !== idPeriodo()) return;
    cargandoPeriodoTarjeta = false;
    const data = snap.data() || {};
    document.getElementById("tj-fecha-cierre").value = data.fechaCierre || "";
    document.getElementById("tj-fecha-vencimiento").value = data.fechaVencimiento || "";
    actualizarEstadoPeriodo(data.fechaCierre, data.fechaVencimiento);
    document.getElementById("tj-pagado").checked = data.pagado || false;
    document.querySelector(".periodo-fechas").classList.toggle("periodo-pagado", data.pagado || false);
    document.getElementById("tj-pagado-texto").textContent = data.pagado ? "PAGADO" : "";

    periodoPagadoActual = data.pagado || false;
    comisionActual = data.comision || 0;
    ivaActual = data.iva || 0;
    selloManual = (data.sello !== undefined && data.sello !== null) ? data.sello : null;
    actualizarBloqueoTarjeta();
    renderListaYTotales();
  }, (error) => {
    if (generacion !== generacionPeriodoTarjeta || periodoId !== idPeriodo()) return;
    console.error("No se pudo cargar el período de la tarjeta:", error);
    cargandoPeriodoTarjeta = false;
    periodoPagadoActual = true;
    actualizarBloqueoTarjeta();
    mostrarAviso("No se pudo cargar el período de la tarjeta. La edición quedó bloqueada para evitar guardar en el período equivocado.");
  });
}

function actualizarBloqueoTarjeta() {
  const bloquear = cargandoPeriodoTarjeta || periodoPagadoActual;
  const formTarjeta = document.getElementById("form-tarjeta");
  formTarjeta.classList.toggle("form-bloqueado", bloquear);
  formTarjeta.querySelectorAll("input, button").forEach(el => {
    el.disabled = cargandoPeriodoTarjeta || (periodoPagadoActual && el.id !== "tj-debito-automatico");
  });
  document.getElementById("lista-tarjeta").classList.toggle("form-bloqueado", bloquear);
  ["tj-fecha-cierre", "tj-fecha-vencimiento", "tj-pagado"].forEach(id => {
    document.getElementById(id).disabled = cargandoPeriodoTarjeta;
  });
}

async function guardarFechaPeriodo(campo, valor) {
  const ref = doc(db, "users", uid, "tarjetasPeriodos", idPeriodo());
  await setDoc(ref, { [campo]: valor }, { merge: true });
}

function actualizarEstadoPeriodo(fechaCierre, fechaVencimiento) {
  const hoyStr = obtenerHoyISO();
  const inputCierre = document.getElementById("tj-fecha-cierre");
  const inputVenc = document.getElementById("tj-fecha-vencimiento");

  inputCierre.classList.toggle("fecha-pasada", fechaCierre && fechaCierre <= hoyStr);
  inputVenc.classList.toggle("fecha-pasada", fechaVencimiento && fechaVencimiento <= hoyStr);
  inputVenc.classList.toggle("fecha-hoy", fechaVencimiento === hoyStr);
}

function iniciarModulo() {
  renderSelectorTarjetas();
  actualizarLabelMes();
  escucharDatos();

  document.getElementById("tj-mes-anterior").addEventListener("click", () => cambiarMes(-1));
  document.getElementById("tj-mes-siguiente").addEventListener("click", () => cambiarMes(1));
  document.getElementById("form-tarjeta").addEventListener("submit", guardarGasto);
  escucharFechasPeriodo();
  document.getElementById("tj-fecha-cierre").addEventListener("change", (e) => {
    guardarFechaPeriodo("fechaCierre", e.target.value);
  });
  document.getElementById("tj-fecha-vencimiento").addEventListener("change", (e) => {
    guardarFechaPeriodo("fechaVencimiento", e.target.value);
  });
  document.getElementById("tj-pagado").addEventListener("change", (e) => {
    guardarFechaPeriodo("pagado", e.target.checked);
    document.getElementById("tj-pagado-texto").textContent = e.target.checked ? "PAGADO" : "";
  });
}

function renderSelectorTarjetas() {
  const cont = document.getElementById("tarjeta-selector");
  cont.innerHTML = "";

  const campo = document.createElement("label");
  campo.className = "tarjeta-selector-field";

  const etiqueta = document.createElement("span");
  etiqueta.className = "tarjeta-selector-caption";
  etiqueta.textContent = "Tarjeta";

  const selector = document.createElement("select");
  selector.className = "tarjeta-select";
  selector.setAttribute("aria-label", "Tarjeta");

  TARJETAS.forEach(t => {
    const opcion = document.createElement("option");
    opcion.value = t;
    opcion.textContent = t;
    selector.appendChild(opcion);
  });

  selector.value = tarjetaActual;
  selector.addEventListener("change", () => {
    tarjetaActual = selector.value;
    escucharDatos();
    escucharFechasPeriodo();
  });

  campo.append(etiqueta, selector);
  cont.appendChild(campo);
}

function cambiarMes(delta) {
  mesActual += delta;
  if (mesActual < 0) { mesActual = 11; anioActual--; }
  if (mesActual > 11) { mesActual = 0; anioActual++; }
  actualizarLabelMes();
  escucharDatos();
  escucharFechasPeriodo();
}

function actualizarLabelMes() {
  document.getElementById("tj-mes-actual-label").textContent = `${MESES[mesActual]} ${anioActual}`;
}

async function guardarGasto(e) {
  e.preventDefault();
  if (cargandoPeriodoTarjeta || periodoPagadoActual || guardandoGasto) return;

  const tarjetaGuardada = tarjetaActual;
  const mesGuardado = mesActual;
  const anioGuardado = anioActual;
  const formulario = e.currentTarget;
  const camposIniciales = {
    descripcion: document.getElementById("tj-descripcion").value,
    monto: document.getElementById("tj-monto").value,
    cuotaActual: document.getElementById("tj-cuota-actual").value.trim(),
    cuotaTotal: document.getElementById("tj-cuota-total").value.trim(),
    montoLau: document.getElementById("tj-monto-lau").value,
    debitoAutomatico: document.getElementById("tj-debito-automatico").checked
  };
  const descripcion = camposIniciales.descripcion.trim().toUpperCase();
  const montoInput = document.getElementById("tj-monto");
  const montoLauInput = document.getElementById("tj-monto-lau");
  const monto = Number(camposIniciales.monto);
  if (montoInput.validity.badInput || camposIniciales.monto.trim() === "" || !Number.isFinite(monto)) {
    mostrarAviso("Ingresá un monto válido para el gasto.");
    return;
  }
  if (montoLauInput.validity.badInput) {
    mostrarAviso("Revisá el monto de Lau; no se guardó el gasto.");
    return;
  }
  const montoLau = camposIniciales.montoLau.trim() === "" ? 0 : Number(camposIniciales.montoLau);
  if (!Number.isFinite(montoLau)) {
    mostrarAviso("El monto de Lau no es válido; no se guardó el gasto.");
    return;
  }
  const debitoAutomatico = camposIniciales.debitoAutomatico;

  let cuotaActual = null;
  let cuotaTotal = null;
  const ingresoCuotaActual = camposIniciales.cuotaActual !== "";
  const ingresoCuotaTotal = camposIniciales.cuotaTotal !== "";
  if (ingresoCuotaActual || ingresoCuotaTotal) {
    const actual = Number(camposIniciales.cuotaActual);
    const total = Number(camposIniciales.cuotaTotal);
    if (!ingresoCuotaActual || !ingresoCuotaTotal ||
        !Number.isSafeInteger(actual) || !Number.isSafeInteger(total) ||
        actual < 1 || total < 1 || actual > total) {
      alert("Ingresá una cuota actual y una cuota total válidas; ambas deben ser enteros positivos y la actual no puede superar el total.");
      return;
    }
    cuotaActual = actual;
    cuotaTotal = total;
  }

  const MESES_DEBITO_AUTOMATICO = 24; // cuántos meses adelante generar

  const cantidadAGenerar = debitoAutomatico
    ? MESES_DEBITO_AUTOMATICO
    : (cuotaActual && cuotaTotal)
      ? (cuotaTotal - cuotaActual + 1)
      : 1;

  if (!Number.isInteger(cantidadAGenerar) || cantidadAGenerar < 1 || cantidadAGenerar > 500) {
    alert("La serie debe generar entre 1 y 500 movimientos para poder guardarse en un único lote.");
    return;
  }

  const firma = JSON.stringify({
    tarjeta: tarjetaGuardada,
    mes: mesGuardado,
    anio: anioGuardado,
    descripcion,
    monto,
    cuotaActual,
    cuotaTotal,
    montoLau,
    debitoAutomatico
  });

  if (!lotePendienteTarjeta || lotePendienteTarjeta.firma !== firma) {
    const operaciones = [];
    const coleccionTarjetas = collection(db, "users", uid, "tarjetas");
    let mes = mesGuardado;
    let anio = anioGuardado;
    let cuota = cuotaActual;

    for (let i = 0; i < cantidadAGenerar; i++) {
      operaciones.push({
        ref: doc(coleccionTarjetas),
        data: {
          tarjeta: tarjetaGuardada,
          descripcion,
          monto,
          montoLau,
          cuotaActual: cuota,
          cuotaTotal,
          mes,
          anio,
          debitoAutomatico
        }
      });

      mes++;
      if (mes > 11) { mes = 0; anio++; }
      if (cuota) cuota++;
    }
    lotePendienteTarjeta = { firma, operaciones };
  }

  const loteAEnviar = lotePendienteTarjeta;
  guardandoGasto = true;
  try {
    await guardarLoteFirestore(db, loteAEnviar.operaciones);
    if (lotePendienteTarjeta === loteAEnviar) lotePendienteTarjeta = null;

    const camposActuales = {
      descripcion: document.getElementById("tj-descripcion").value,
      monto: document.getElementById("tj-monto").value,
      cuotaActual: document.getElementById("tj-cuota-actual").value.trim(),
      cuotaTotal: document.getElementById("tj-cuota-total").value.trim(),
      montoLau: document.getElementById("tj-monto-lau").value,
      debitoAutomatico: document.getElementById("tj-debito-automatico").checked
    };
    if (tarjetaActual === tarjetaGuardada && mesActual === mesGuardado && anioActual === anioGuardado &&
        JSON.stringify(camposActuales) === JSON.stringify(camposIniciales)) {
      formulario.reset();
    }
  } catch {
    // El wrapper ya informa el fallo; conservar el formulario y los IDs permite reintentar el mismo lote.
  } finally {
    guardandoGasto = false;
  }
}

function escucharDatos() {
  const generacion = ++generacionDatosTarjeta;
  if (unsubscribe) unsubscribe();

  ultimoItemsSnapshot = [];
  renderListaYTotales();

  const tarjetaConsulta = tarjetaActual;
  const mesConsulta = mesActual;
  const anioConsulta = anioActual;

  const q = query(
    collection(db, "users", uid, "tarjetas"),
    where("tarjeta", "==", tarjetaConsulta),
    where("mes", "==", mesConsulta),
    where("anio", "==", anioConsulta),
    orderBy("descripcion")
  );

  unsubscribe = onSnapshot(q, (snapshot) => {
    if (generacion !== generacionDatosTarjeta) return;
    ultimoItemsSnapshot = snapshot.docs.map(d => ({ id: d.id, ...d.data() }));
    renderListaYTotales();
  });
}

function renderListaYTotales() {
  const lista = document.getElementById("lista-tarjeta");
  lista.innerHTML = "";
  let total = 0;
  let totalLau = 0;
  let totalGross = 0;

  ultimoItemsSnapshot.forEach(item => {
    const lau = item.montoLau || 0;
    total += item.monto - lau;
    totalLau += lau;
    totalGross += item.monto;
    lista.appendChild(crearItemHTML(item.id, item));
  });

  if (tarjetaActual === "CORDOBESA") {
    const selloAutomatico = totalGross * 0.015;
    const sello = selloManual !== null ? selloManual : selloAutomatico;
    total += sello + comisionActual + ivaActual;

    lista.appendChild(crearItemFijoHTML("IMPUESTO AL SELLO", sello, "sello"));
    lista.appendChild(crearItemFijoHTML("IVA", ivaActual, "iva"));
    lista.appendChild(crearItemFijoHTML("COMISIÓN DE MANTENIMIENTO", comisionActual, "comision"));

  } else if (tarjetaActual === "MC MERCADO PAGO") {
    const selloAutomatico = totalGross * 0.015;
    const sello = selloManual !== null ? selloManual : selloAutomatico;
    total += sello;

    lista.appendChild(crearItemFijoHTML("IMPUESTO AL SELLO", sello, "sello"));
  }

  document.getElementById("total-tarjeta").textContent =
    formatearMonto(total);
  document.getElementById("total-tarjeta-lau").textContent =
    formatearMonto(totalLau);
  document.getElementById("total-tarjeta-general").textContent =
    formatearMonto(total + totalLau);
}

function crearItemHTML(id, item) {
  const li = document.createElement("li");
  li.className = "item-fila";

  const cuotaTexto = (item.cuotaActual && item.cuotaTotal)
    ? `${item.cuotaActual}/${item.cuotaTotal}`
    : "-";

  li.innerHTML = `
    <span class="item-nombre">${item.descripcion} <span class="item-cuota">(${cuotaTexto})</span></span>
    <input type="text" inputmode="decimal" class="item-monto-input" value="${formatearMonto(item.monto)}">
    ${item.montoLau ? `<input type="text" inputmode="decimal" class="item-lau-input" placeholder="Lau" value="${formatearMonto(item.montoLau)}">` : ""}
    <button class="btn-borrar">🗑</button>
  `;

  function manejarMonto(input, campo) {
    input.addEventListener("focus", (e) => {
      e.target.value = item[campo] || 0;
      e.target.select();
    });
    input.addEventListener("blur", async (e) => {
      const texto = e.target.value.trim();
      const valor = texto === "" ? 0 : parsearMonto(texto);
      if (valor === null) {
        e.target.value = formatearMonto(item[campo] || 0);
        mostrarAviso("El monto no tiene un formato válido; no se guardaron cambios.");
        return;
      }
      e.target.value = formatearMonto(valor);
      await updateDoc(doc(db, "users", uid, "tarjetas", id), { [campo]: valor });
    });
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") e.target.blur();
    });
  }

  manejarMonto(li.querySelector(".item-monto-input"), "monto");

  const inputLauExistente = li.querySelector(".item-lau-input");
  if (inputLauExistente) manejarMonto(inputLauExistente, "montoLau");

  li.querySelector(".btn-borrar").addEventListener("click", async () => {
    if (await confirmarAccion({
      titulo: "¿Eliminar consumo?",
      mensaje: `Se eliminará “${item.descripcion}”. Esta acción no se puede deshacer.`,
      textoConfirmar: "Eliminar",
    })) {
      await deleteDoc(doc(db, "users", uid, "tarjetas", id));
    }
  });

  return li;
}

function crearItemFijoHTML(nombre, monto, campo) {
  const li = document.createElement("li");
  li.className = "item-fila item-fijo";

  if (campo === null) {
    li.innerHTML = `
      <span class="item-nombre">${nombre}</span>
      <span class="item-monto">${formatearMonto(monto)}</span>
    `;
    return li;
  }

  li.innerHTML = `
    <span class="item-nombre">${nombre}</span>
    <input type="text" inputmode="decimal" class="item-monto-input" value="${formatearMonto(monto)}">
  `;

  const input = li.querySelector(".item-monto-input");
  input.addEventListener("focus", (e) => {
    e.target.value = campo === "comision" ? comisionActual : campo === "iva" ? ivaActual : monto;
    e.target.select();
  });
  input.addEventListener("blur", async (e) => {
    let texto = e.target.value.replace(/[^0-9.,]/g, "");
    const ultimoSeparador = Math.max(texto.lastIndexOf(","), texto.lastIndexOf("."));
    let valor;
    if (ultimoSeparador === -1) {
      valor = parseFloat(texto) || 0;
    } else {
      const entero = texto.slice(0, ultimoSeparador).replace(/[.,]/g, "");
      const decimal = texto.slice(ultimoSeparador + 1);
      valor = parseFloat(entero + "." + decimal) || 0;
    }
    e.target.value = formatearMonto(valor);
    await guardarFechaPeriodo(campo, valor);
  });
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter") e.target.blur();
  });

  return li;
}
