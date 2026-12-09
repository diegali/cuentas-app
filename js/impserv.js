import { auth, db } from "./firebase-config.js";
import { formatearMonto, obtenerHoyISO, clasificarFecha, addDoc, deleteDoc, setDoc, updateDoc, parsearMonto, mostrarAviso, confirmarAccion } from "./utils.js";
import { onAuthStateChanged }
  from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  collection, doc, getDoc, getDocs,
  query, where, onSnapshot, orderBy
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

// Items fijos según tu planilla, para carga rápida
const ITEMS_FIJOS_DEFAULT = [
  "EPEC", "AGUA", "GAS", "COLE",
  "IMP. MUNI.", "INGLÉS", "CLARO TV"
];
let itemsFijos = [];

const MESES = [
  "ENERO", "FEBRERO", "MARZO", "ABRIL", "MAYO", "JUNIO",
  "JULIO", "AGOSTO", "SEPTIEMBRE", "OCTUBRE", "NOVIEMBRE", "DICIEMBRE"
];

const hoy = new Date();
let mesActual = hoy.getMonth(); // 0-11
let anioActual = hoy.getFullYear();

let unsubscribe = null;
let uid = null;
let copiandoMesAnterior = false;
let yaIniciado = false;
let generacionEscucha = 0;

onAuthStateChanged(auth, (user) => {
  if (user && !yaIniciado) {
    yaIniciado = true;
    uid = user.uid;
    iniciarModulo();
  }
});

async function iniciarModulo() {
  await cargarAccesosRapidos();
  actualizarLabelMes();
  escucharDatos();

  document.getElementById("mes-anterior").addEventListener("click", () => cambiarMes(-1));
  document.getElementById("mes-siguiente").addEventListener("click", () => cambiarMes(1));
  document.getElementById("form-impserv").addEventListener("submit", guardarItem);
  document.getElementById("form-nuevo-acceso").addEventListener("submit", agregarAccesoRapido);
  document.getElementById("copiar-mes-anterior").addEventListener("click", copiarMesAnterior);
}

async function cargarAccesosRapidos() {
  const ref = doc(db, "users", uid, "config", "accesosRapidos");
  const snap = await getDoc(ref);
  if (snap.exists()) {
    itemsFijos = snap.data().items;
  } else {
    itemsFijos = ITEMS_FIJOS_DEFAULT;
    await setDoc(ref, { items: itemsFijos });
  }
  renderBotonesRapidos();
}

async function guardarAccesosRapidos() {
  await setDoc(doc(db, "users", uid, "config", "accesosRapidos"), { items: itemsFijos });
}

async function agregarAccesoRapido(e) {
  e.preventDefault();
  const input = document.getElementById("nuevo-acceso-nombre");
  const nombre = input.value.trim().toUpperCase();
  if (nombre && !itemsFijos.includes(nombre)) {
    itemsFijos.push(nombre);
    await guardarAccesosRapidos();
    renderBotonesRapidos();
  }
  input.value = "";
}

function cambiarMes(delta) {
  mesActual += delta;
  if (mesActual < 0) { mesActual = 11; anioActual--; }
  if (mesActual > 11) { mesActual = 0; anioActual++; }
  actualizarLabelMes();
  escucharDatos();
}

function actualizarLabelMes() {
  document.getElementById("mes-actual-label").textContent = `${MESES[mesActual]} ${anioActual}`;
}

function renderBotonesRapidos() {
  const cont = document.getElementById("botones-rapidos");
  cont.innerHTML = "";
  itemsFijos.forEach(nombre => {
    const wrap = document.createElement("span");
    wrap.className = "acceso-rapido-wrap";

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "btn-rapido";
    btn.textContent = nombre;
    btn.addEventListener("click", () => {
      document.getElementById("is-nombre").value = nombre;
      document.getElementById("is-monto").focus();
    });

    const x = document.createElement("button");
    x.type = "button";
    x.className = "btn-quitar-acceso";
    x.textContent = "✕";
    x.addEventListener("click", async () => {
      itemsFijos = itemsFijos.filter(n => n !== nombre);
      await guardarAccesosRapidos();
      renderBotonesRapidos();
    });

    wrap.appendChild(btn);
    wrap.appendChild(x);
    cont.appendChild(wrap);
  });
}

async function guardarItem(e) {
  e.preventDefault();
  const nombre = document.getElementById("is-nombre").value.trim().toUpperCase();
  const montoInput = document.getElementById("is-monto");
  const montoLauInput = document.getElementById("is-monto-lau");
  const monto = parsearMonto(montoInput.value);
  const vencimiento = document.getElementById("is-vencimiento").value;
  if (montoInput.validity.badInput || monto === null) {
    mostrarAviso("Ingresá un monto válido para el impuesto o servicio.");
    return;
  }
  if (montoLauInput.validity.badInput) {
    mostrarAviso("Revisá el monto de Lau; no se guardó el ítem.");
    return;
  }
  const montoLau = montoLauInput.value.trim() === "" ? 0 : parsearMonto(montoLauInput.value);
  if (montoLau === null) {
    mostrarAviso("El monto de Lau no es válido; no se guardó el ítem.");
    return;
  }

  await addDoc(collection(db, "users", uid, "impuestosServicios"), {
    nombre,
    monto,
    montoLau,
    vencimiento,
    mes: mesActual,
    anio: anioActual,
    pagado: false
  });

  e.target.reset();
}

async function copiarMesAnterior() {
  if (copiandoMesAnterior) return;

  const mesDestino = mesActual;
  const anioDestino = anioActual;
  const uidDestino = uid;
  let mesFuente = mesDestino - 1;
  let anioFuente = anioDestino;
  if (mesFuente < 0) { mesFuente = 11; anioFuente--; }

  const botonCopiar = document.getElementById("copiar-mes-anterior");
  copiandoMesAnterior = true;
  botonCopiar.disabled = true;

  try {
    const coleccion = collection(db, "users", uidDestino, "impuestosServicios");
    const q = query(
      coleccion,
      where("mes", "==", mesFuente),
      where("anio", "==", anioFuente)
    );
    const snap = await getDocs(q);

    if (snap.empty) {
      mostrarAviso("No hay ítems en el mes anterior para copiar.");
      return;
    }

    if (!await confirmarAccion({
      titulo: "¿Copiar el mes anterior?",
      mensaje: `Se copiarán ${snap.size} ítem(s) a ${MESES[mesDestino]} ${anioDestino}.`,
      textoConfirmar: "Copiar",
      variante: "normal",
    })) return;

    // Consultar el destino después de la confirmación para incluir cambios recientes.
    const qDestino = query(
      coleccion,
      where("mes", "==", mesDestino),
      where("anio", "==", anioDestino)
    );
    const snapDestino = await getDocs(qDestino);
    const claveItem = (item) => JSON.stringify([
      String(item.nombre ?? "")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .trim()
        .replace(/\s+/g, " ")
        .toUpperCase(),
      Number(item.monto),
      Number(item.montoLau || 0)
    ]);
    const existentes = new Set();
    snapDestino.forEach((docSnap) => existentes.add(claveItem(docSnap.data())));

    for (const docSnap of snap.docs) {
      const item = docSnap.data();
      const clave = claveItem(item);
      if (existentes.has(clave)) continue;

      await addDoc(coleccion, {
        nombre: item.nombre,
        monto: item.monto,
        montoLau: item.montoLau || 0,
        vencimiento: "",
        mes: mesDestino,
        anio: anioDestino,
        pagado: false
      });
      // Mantener el conjunto actualizado también durante esta ejecución parcial.
      existentes.add(clave);
    }
  } finally {
    copiandoMesAnterior = false;
    botonCopiar.disabled = false;
  }
}

function escucharDatos() {
  const generacion = ++generacionEscucha;
  const mesConsulta = mesActual;
  const anioConsulta = anioActual;
  if (unsubscribe) unsubscribe(); // dejar de escuchar el mes anterior

  const q = query(
    collection(db, "users", uid, "impuestosServicios"),
    where("mes", "==", mesConsulta),
    where("anio", "==", anioConsulta),
    orderBy("vencimiento")
  );

  unsubscribe = onSnapshot(q, (snapshot) => {
    if (generacion !== generacionEscucha) return;
    const lista = document.getElementById("lista-impserv");
    lista.innerHTML = "";
    let total = 0;
    let totalLau = 0;

    snapshot.forEach(docSnap => {
      const item = docSnap.data();
      const lau = item.montoLau || 0;
      total += item.monto - lau;
      totalLau += lau;
      lista.appendChild(crearItemHTML(docSnap.id, item));
    });

    document.getElementById("total-impserv").textContent =
      formatearMonto(total);
    document.getElementById("total-lau").textContent =
      formatearMonto(totalLau);
  });
}

function crearItemHTML(id, item) {
  const li = document.createElement("li");
  li.className = "item-fila" + (item.pagado ? " pagado" : "") + (item.montoLau ? " con-lau" : "");

  li.innerHTML = `
  <label class="check-pagado">
    <input type="checkbox" ${item.pagado ? "checked" : ""}>
  </label>
  <span class="item-nombre"></span>
  <input type="text" inputmode="decimal" class="item-monto-input" value="${formatearMonto(item.monto)}">
  <input type="date" class="item-fecha-input" value="${item.vencimiento || ""}">
  ${item.montoLau ? `<input type="text" inputmode="decimal" class="item-lau-input" placeholder="Lau" value="${formatearMonto(item.montoLau)}">` : ""}
  <button class="btn-borrar">🗑</button>
  `;

  li.querySelector(".item-nombre").textContent = item.nombre ?? "";

  const inputMonto = li.querySelector(".item-monto-input");

  inputMonto.addEventListener("focus", (e) => {
    e.target.value = item.monto;
    e.target.select();
  });

  inputMonto.addEventListener("blur", async (e) => {
    const texto = e.target.value.trim();
    const valor = texto === "" ? 0 : parsearMonto(texto);
    if (valor === null) {
      e.target.value = formatearMonto(item.monto);
      mostrarAviso("El monto no tiene un formato válido; no se guardaron cambios.");
      return;
    }
    e.target.value = formatearMonto(valor);
    await updateDoc(doc(db, "users", uid, "impuestosServicios", id), { monto: valor });
  });

  inputMonto.addEventListener("keydown", (e) => {
    if (e.key === "Enter") e.target.blur();
  });

  li.querySelector(".item-fecha-input").addEventListener("change", async (e) => {
    await updateDoc(doc(db, "users", uid, "impuestosServicios", id), { vencimiento: e.target.value });
  });

  li.querySelector(".btn-borrar").addEventListener("click", async () => {
    if (await confirmarAccion({
      titulo: "¿Eliminar este ítem?",
      mensaje: `Se eliminará “${item.nombre}”. Esta acción no se puede deshacer.`,
      textoConfirmar: "Eliminar",
    })) {
      await deleteDoc(doc(db, "users", uid, "impuestosServicios", id));
    }
  });

  li.querySelector(".check-pagado input").addEventListener("change", async (e) => {
    await updateDoc(doc(db, "users", uid, "impuestosServicios", id), { pagado: e.target.checked });
  });

  function activarInputLau(inputLau) {
    inputLau.addEventListener("focus", (e) => {
      e.target.value = item.montoLau || 0;
      e.target.select();
    });
    inputLau.addEventListener("blur", async (e) => {
      const texto = e.target.value.trim();
      const valor = texto === "" ? 0 : parsearMonto(texto);
      if (valor === null) {
        e.target.value = formatearMonto(item.montoLau || 0);
        mostrarAviso("El monto de Lau no tiene un formato válido; no se guardaron cambios.");
        return;
      }
      e.target.value = formatearMonto(valor);
      await updateDoc(doc(db, "users", uid, "impuestosServicios", id), { montoLau: valor });
    });
    inputLau.addEventListener("keydown", (e) => {
      if (e.key === "Enter") e.target.blur();
    });
  }

  const inputLauExistente = li.querySelector(".item-lau-input");
  if (inputLauExistente) activarInputLau(inputLauExistente);

  if (!item.pagado && item.vencimiento) {
    const clase = clasificarFecha(item.vencimiento, obtenerHoyISO());
    if (clase) li.classList.add(clase);
  }
  return li;

}
