import { auth, db } from "./firebase-config.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { collection, doc, query, where, onSnapshot } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { formatearMonto, TARJETAS, obtenerHoyISO, observarCambioDeDia } from "./utils.js";

let uid = null;
let yaIniciado = false;
let ultimoImp = [];
let estadoImp = "cargando";
const datosTarjeta = new Map();
const estadoTarjetas = new Map(TARJETAS.map(tarjeta => [tarjeta, "cargando"]));
let unsubscribeImpuestos = null;
let unsubscribesTarjetas = [];
let generacionEscuchas = 0;

onAuthStateChanged(auth, (user) => {
    if (user && !yaIniciado) {
        yaIniciado = true;
        uid = user.uid;
        iniciarModulo();
    }
});

function iniciarModulo() {
    document.getElementById("btn-campanita").addEventListener("click", togglePanel);
    document.addEventListener("click", cerrarPanelAfuera);
    escucharVencimientosHoy();
    observarCambioDeDia(() => escucharVencimientosHoy());
}

function togglePanel(e) {
    e.stopPropagation();
    const panel = document.getElementById("campanita-panel");
    panel.style.display = panel.style.display === "block" ? "none" : "block";
}

function cerrarPanelAfuera(e) {
    const wrap = document.querySelector(".campanita-wrap");
    if (wrap && !wrap.contains(e.target)) {
        document.getElementById("campanita-panel").style.display = "none";
    }
}

function escucharVencimientosHoy() {
    const generacion = ++generacionEscuchas;
    unsubscribeImpuestos?.();
    unsubscribesTarjetas.forEach(unsubscribe => unsubscribe());
    unsubscribesTarjetas = [];

    const hoyISO = obtenerHoyISO();
    const [anio, mesTexto] = hoyISO.split("-");
    const anioConsulta = Number(anio);
    const mes = Number(mesTexto) - 1;
    ultimoImp = [];
    estadoImp = "cargando";
    datosTarjeta.clear();
    TARJETAS.forEach(tarjeta => estadoTarjetas.set(tarjeta, "cargando"));

    const qImp = query(
        collection(db, "users", uid, "impuestosServicios"),
        where("mes", "==", mes), where("anio", "==", anioConsulta),
        where("pagado", "==", false), where("vencimiento", "==", hoyISO)
    );
    unsubscribeImpuestos = onSnapshot(qImp, (snapshot) => {
        if (generacion !== generacionEscuchas) return;
        ultimoImp = snapshot.docs.map(d => ({ nombre: d.data().nombre, monto: d.data().monto }));
        estadoImp = "cargado";
        renderCampanita();
    }, (error) => {
        if (generacion !== generacionEscuchas) return;
        console.error("No se pudieron cargar los vencimientos de impuestos y servicios:", error);
        ultimoImp = [];
        estadoImp = "error";
        renderCampanita();
    });

    TARJETAS.forEach(tarjeta => {
        const idPer = `${tarjeta.replace(/\s+/g, "_")}_${mes}_${anioConsulta}`;
        const unsubscribe = onSnapshot(doc(db, "users", uid, "tarjetasPeriodos", idPer), (snap) => {
            if (generacion !== generacionEscuchas) return;
            estadoTarjetas.set(tarjeta, "cargado");
            datosTarjeta.delete(tarjeta);
            if (snap.exists()) {
                const data = snap.data();
                if (!data.pagado && data.fechaVencimiento === hoyISO) {
                    datosTarjeta.set(tarjeta, { tarjeta, nombre: `Tarjeta ${tarjeta}` });
                }
            }
            renderCampanita();
        }, (error) => {
            if (generacion !== generacionEscuchas) return;
            console.error(`No se pudo cargar el vencimiento de la tarjeta ${tarjeta}:`, error);
            datosTarjeta.delete(tarjeta);
            estadoTarjetas.set(tarjeta, "error");
            renderCampanita();
        });
        unsubscribesTarjetas.push(unsubscribe);
    });

    renderCampanita();
}

function renderCampanita() {
    const combinado = [...ultimoImp, ...datosTarjeta.values()];
    const badge = document.getElementById("campanita-badge");
    const panel = document.getElementById("campanita-panel");
    const estadosFuentes = [estadoImp, ...estadoTarjetas.values()];
    const hayCarga = estadosFuentes.includes("cargando");
    const hayError = estadosFuentes.includes("error");

    if (combinado.length === 0) {
        badge.style.display = "none";
    } else {
        badge.textContent = combinado.length;
        badge.style.display = "flex";
    }

    const titulo = document.createElement("p");
    titulo.textContent = "Vencen hoy";
    panel.replaceChildren(titulo);

    if (hayCarga || hayError) {
        const estado = document.createElement("p");
        estado.className = "campanita-estado";
        if (hayCarga && hayError) {
            estado.textContent = "Cargando datos; algunas fuentes no están disponibles.";
        } else if (hayCarga) {
            estado.textContent = "Cargando vencimientos...";
        } else {
            estado.textContent = "No se pudieron cargar todos los vencimientos.";
        }
        panel.appendChild(estado);
    }

    if (combinado.length === 0) {
        if (!hayCarga && !hayError) {
            const vacio = document.createElement("p");
            vacio.className = "campanita-vacio";
            vacio.textContent = "Nada vence hoy 🎉";
            panel.appendChild(vacio);
        }
        return;
    }

    combinado.forEach(item => {
        const fila = document.createElement("div");
        fila.className = "campanita-item";

        const nombre = document.createElement("span");
        nombre.textContent = item.nombre ?? "";
        fila.appendChild(nombre);

        if (item.monto !== undefined) {
            const monto = document.createElement("span");
            monto.textContent = formatearMonto(item.monto);
            fila.appendChild(monto);
        }

        panel.appendChild(fila);
    });
}
