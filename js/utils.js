import {
    addDoc as firestoreAddDoc,
    deleteDoc as firestoreDeleteDoc,
    setDoc as firestoreSetDoc,
    updateDoc as firestoreUpdateDoc,
    writeBatch as firestoreWriteBatch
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

export function guardarLoteFirestore(db, operaciones) {
    return ejecutarConEstadoGuardado(async () => {
        const lote = firestoreWriteBatch(db);

        for (const operacion of operaciones) {
            const { ref, data, tipo = "set", opciones } = operacion;
            const accion = tipo.replace(/Doc$/i, "").toLowerCase();

            if (!ref) throw new TypeError("Cada operación del lote necesita una referencia Firestore.");
            if (accion === "delete") {
                lote.delete(ref);
            } else if (accion === "update") {
                if (!data) throw new TypeError("La operación update necesita datos.");
                lote.update(ref, data);
            } else if (accion === "set") {
                if (!data) throw new TypeError("La operación set necesita datos.");
                if (opciones) lote.set(ref, data, opciones);
                else lote.set(ref, data);
            } else {
                throw new TypeError(`Tipo de operación de lote desconocido: ${tipo}`);
            }
        }

        return lote.commit();
    });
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
    return "USD " + valor.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function parsearMonto(texto, moneda = "ARS") {
    if (typeof texto === "number") return Number.isFinite(texto) ? texto : null;
    if (typeof texto !== "string" || !texto.trim()) return null;
    const monedaNormalizada = String(moneda).toUpperCase() === "USD" ? "USD" : "ARS";
    const separadorMiles = monedaNormalizada === "USD" ? "," : ".";

    let limpio = texto.trim()
        .replace(/US\$|ARS|USD|\$/gi, "")
        .replace(/[\s\u00a0\u202f]/g, "");
    if (!limpio || !/^[+-]?\d[\d.,]*$/.test(limpio)) return null;

    const signo = limpio[0] === "-" ? -1 : 1;
    if (limpio[0] === "-" || limpio[0] === "+") limpio = limpio.slice(1);
    if (!limpio || !/\d/.test(limpio)) return null;

    const tieneComa = limpio.includes(",");
    const tienePunto = limpio.includes(".");
    let parteEntera = limpio;
    let parteDecimal = "";

    if (tieneComa && tienePunto) {
        const separadorDecimal = limpio.lastIndexOf(",") > limpio.lastIndexOf(".") ? "," : ".";
        const indiceDecimal = limpio.lastIndexOf(separadorDecimal);
        parteEntera = limpio.slice(0, indiceDecimal);
        parteDecimal = limpio.slice(indiceDecimal + 1);
        if (parteDecimal.length > 2 || (parteDecimal && !/^\d+$/.test(parteDecimal))) return null;
        if (/[.,]/.test(parteEntera)) {
            const separadorMilesEnTexto = parteEntera.includes(".") ? "." : ",";
            const gruposEnteros = parteEntera.split(separadorMilesEnTexto);
            if (gruposEnteros.some(grupo => !/^\d+$/.test(grupo)) ||
                !/^\d{1,3}$/.test(gruposEnteros[0]) ||
                gruposEnteros.slice(1).some(grupo => !/^\d{3}$/.test(grupo))) return null;
        }
    } else if (tieneComa || tienePunto) {
        const separador = tieneComa ? "," : ".";
        const grupos = limpio.split(separador);
        const agrupacionValida = separador === separadorMiles && grupos.length > 1 && /^\d{1,3}$/.test(grupos[0]) &&
            grupos.slice(1).every(grupo => /^\d{3}$/.test(grupo));

        if (agrupacionValida) {
            parteEntera = grupos.join("");
        } else if (grupos.length === 2 && /^\d+$/.test(grupos[0]) &&
                   grupos[1].length <= 2 && (grupos[1] === "" || /^\d+$/.test(grupos[1]))) {
            parteEntera = grupos[0];
            parteDecimal = grupos[1];
        } else {
            return null;
        }
    }

    const digitosEnteros = parteEntera.replace(/[.,]/g, "");
    if (parteEntera && !/^\d[\d.,]*$/.test(parteEntera)) return null;
    if (!digitosEnteros || !/^\d+$/.test(digitosEnteros)) return null;

    const valor = Number(`${digitosEnteros}${parteDecimal ? `.${parteDecimal}` : ""}`) * signo;
    return Number.isFinite(valor) ? valor : null;
}

export function observarCambioDeDia(callback) {
    let ultimaFecha = obtenerHoyISO();
    let temporizador = null;
    let activo = true;

    const programarMedianoche = () => {
        clearTimeout(temporizador);
        const ahora = new Date();
        const medianoche = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate() + 1);
        temporizador = setTimeout(comprobarCambio, Math.max(1, medianoche.getTime() - ahora.getTime() + 25));
    };

    const comprobarCambio = () => {
        if (!activo) return;
        programarMedianoche();
        const fechaActual = obtenerHoyISO();
        if (fechaActual !== ultimaFecha) {
            ultimaFecha = fechaActual;
            callback(fechaActual);
        }
    };

    document.addEventListener("visibilitychange", comprobarCambio);
    programarMedianoche();

    return () => {
        activo = false;
        clearTimeout(temporizador);
        document.removeEventListener("visibilitychange", comprobarCambio);
    };
}

export function mostrarAviso(texto) {
    document.getElementById("modal-aviso-texto").textContent = texto;
    document.getElementById("modal-aviso").style.display = "flex";
}

let cerrarConfirmacionActiva = null;

export function confirmarAccion({
    titulo = "Confirmar acción",
    mensaje = "¿Querés continuar?",
    textoConfirmar = "Confirmar",
    variante = "peligro"
} = {}) {
    const modal = document.getElementById("modal-confirmacion");
    const tituloModal = document.getElementById("modal-confirmacion-titulo");
    const mensajeModal = document.getElementById("modal-confirmacion-mensaje");
    const icono = document.getElementById("modal-confirmacion-icono");
    const botonCancelar = document.getElementById("modal-confirmacion-cancelar");
    const botonConfirmar = document.getElementById("modal-confirmacion-aceptar");

    if (!modal || !tituloModal || !mensajeModal || !icono || !botonCancelar || !botonConfirmar) {
        console.error("No se encontró la estructura del modal de confirmación.");
        return Promise.resolve(false);
    }

    if (cerrarConfirmacionActiva) cerrarConfirmacionActiva(false);

    tituloModal.textContent = titulo;
    mensajeModal.textContent = mensaje;
    botonConfirmar.textContent = textoConfirmar;
    const esPeligrosa = variante === "peligro";
    botonConfirmar.classList.toggle("es-peligro", esPeligrosa);
    icono.classList.toggle("es-peligro", esPeligrosa);
    icono.textContent = esPeligrosa ? "!" : "?";

    return new Promise((resolve) => {
        const focoAnterior = document.activeElement;
        let finalizada = false;

        const cerrar = (confirmado) => {
            if (finalizada) return;
            finalizada = true;
            modal.style.display = "none";
            modal.setAttribute("aria-hidden", "true");
            document.body.classList.remove("modal-confirmacion-abierto");
            document.removeEventListener("keydown", manejarTeclado);
            botonCancelar.removeEventListener("click", cancelar);
            botonConfirmar.removeEventListener("click", aceptar);
            if (cerrarConfirmacionActiva === cerrar) cerrarConfirmacionActiva = null;
            if (focoAnterior?.isConnected && typeof focoAnterior.focus === "function") {
                focoAnterior.focus({ preventScroll: true });
            }
            resolve(confirmado);
        };

        const cancelar = () => cerrar(false);
        const aceptar = () => cerrar(true);
        const manejarTeclado = (event) => {
            if (event.key === "Tab") {
                event.preventDefault();
                if (event.shiftKey) {
                    (document.activeElement === botonCancelar ? botonConfirmar : botonCancelar).focus();
                } else {
                    (document.activeElement === botonConfirmar ? botonCancelar : botonConfirmar).focus();
                }
            }
        };

        cerrarConfirmacionActiva = cerrar;
        botonCancelar.addEventListener("click", cancelar);
        botonConfirmar.addEventListener("click", aceptar);
        document.addEventListener("keydown", manejarTeclado);
        modal.style.display = "flex";
        modal.setAttribute("aria-hidden", "false");
        document.body.classList.add("modal-confirmacion-abierto");
        botonCancelar.focus();
    });
}

document.getElementById("modal-aviso-cerrar")?.addEventListener("click", () => {
    document.getElementById("modal-aviso").style.display = "none";
});
