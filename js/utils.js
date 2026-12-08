import {
    addDoc as firestoreAddDoc,
    deleteDoc as firestoreDeleteDoc,
    setDoc as firestoreSetDoc,
    updateDoc as firestoreUpdateDoc
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

let escriturasPendientes = 0;
let huboErrorAlGuardar = false;
let temporizadorEstado = null;

function actualizarEstadoGuardado(mensaje, estado) {
    const indicador = document.getElementById("estado-guardado");
    if (!indicador) return;

    clearTimeout(temporizadorEstado);
    indicador.textContent = mensaje;
    indicador.dataset.estado = estado;
    indicador.classList.add("visible");
}

async function ejecutarConEstadoGuardado(operacion) {
    if (escriturasPendientes === 0) huboErrorAlGuardar = false;
    escriturasPendientes++;
    actualizarEstadoGuardado("Guardando…", "guardando");

    try {
        return await operacion();
    } catch (error) {
        huboErrorAlGuardar = true;
        console.error("No se pudo guardar en Firestore:", error);
        throw error;
    } finally {
        escriturasPendientes--;
        if (escriturasPendientes === 0) {
            const fallo = huboErrorAlGuardar;
            actualizarEstadoGuardado(
                fallo ? "No se pudo guardar. Revisá tu conexión e intentá de nuevo." : "Guardado",
                fallo ? "error" : "guardado"
            );

            temporizadorEstado = setTimeout(() => {
                const indicador = document.getElementById("estado-guardado");
                if (indicador && escriturasPendientes === 0) {
                    indicador.classList.remove("visible");
                    indicador.textContent = "";
                }
            }, fallo ? 8000 : 2200);
        }
    }
}

export function addDoc(...args) {
    return ejecutarConEstadoGuardado(() => firestoreAddDoc(...args));
}

export function deleteDoc(...args) {
    return ejecutarConEstadoGuardado(() => firestoreDeleteDoc(...args));
}

export function setDoc(...args) {
    return ejecutarConEstadoGuardado(() => firestoreSetDoc(...args));
}

export function updateDoc(...args) {
    return ejecutarConEstadoGuardado(() => firestoreUpdateDoc(...args));
}

export const TARJETAS = ["VISA HIPOTECARIO", "VISA FRANCES", "CORDOBESA", "MC MERCADO PAGO", "NARANJA X"];

export function formatearMonto(valor) {
    return valor.toLocaleString("es-AR", { style: "currency", currency: "ARS" });
}

export function obtenerHoyISO() {
    const hoy = new Date();
    const anio = hoy.getFullYear();
    const mes = String(hoy.getMonth() + 1).padStart(2, "0");
    const dia = String(hoy.getDate()).padStart(2, "0");
    return `${anio}-${mes}-${dia}`;
}

export function clasificarFecha(fechaISO, hoyISO) {
    if (!fechaISO) return "";
    if (fechaISO < hoyISO) return "fecha-pasada";
    if (fechaISO === hoyISO) return "fecha-hoy";
    return "";
}

export function armarIdPeriodo(tarjeta, mes, anio) {
    return `${tarjeta.replace(/\s+/g, "_")}_${mes}_${anio}`;
}

export function formatearUSD(valor) {
    return "US$ " + valor.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function parsearMonto(texto) {
    texto = texto.replace(/[^0-9.,]/g, "");
    const ultimoSeparador = Math.max(texto.lastIndexOf(","), texto.lastIndexOf("."));
    if (ultimoSeparador === -1) return parseFloat(texto) || 0;
    const entero = texto.slice(0, ultimoSeparador).replace(/[.,]/g, "");
    const decimal = texto.slice(ultimoSeparador + 1);
    return parseFloat(entero + "." + decimal) || 0;
}

export function mostrarAviso(texto) {
    document.getElementById("modal-aviso-texto").textContent = texto;
    document.getElementById("modal-aviso").style.display = "flex";
}

document.getElementById("modal-aviso-cerrar")?.addEventListener("click", () => {
    document.getElementById("modal-aviso").style.display = "none";
});
