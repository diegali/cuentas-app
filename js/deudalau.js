import { auth, db } from "./firebase-config.js";
import { formatearMonto, mostrarAviso, setDoc, TARJETAS } from "./utils.js";
import * as utilidades from "./utils.js";
import { onAuthStateChanged }
    from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
    collection, doc, getDoc, getDocs, query, where, onSnapshot
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

let uid = null;
let yaIniciado = false;
let unsubscribeImp = null;
let unsubscribeTarj = null;
let unsubscribePeriodo = null;
let unsubscribeCambioDia = null;
let ultimoImp = [];
let ultimoTarj = [];
let periodoPagadoActual = false;
let viendoMesSiguiente = false;
let ultimoCombinado = [];
let versionPeriodo = 0;
let listoImp = false;
let listoTarj = false;
let ultimaFechaObservada = obtenerFechaLocalISO();
let intervaloCambioDia = null;

onAuthStateChanged(auth, (user) => {
    if (user && !yaIniciado) {
        yaIniciado = true;
        uid = user.uid;
        escucharPeriodoActual();
        observarCambioDeDia();
        document.getElementById("ld-pagado").addEventListener("change", async (e) => {
            await setDoc(doc(db, "users", uid, "lauPeriodos", idPeriodoLau()), { pagado: e.target.checked }, { merge: true });
        });
        document.getElementById("ld-enviar-whatsapp").addEventListener("click", enviarWhatsapp);
        document.getElementById("ld-ver-siguiente").addEventListener("click", () => {
            viendoMesSiguiente = !viendoMesSiguiente;
            document.getElementById("ld-ver-siguiente").textContent = viendoMesSiguiente ? "◀ Ver mes actual" : "Ver mes que viene ▶";
            escucharPeriodoActual();
        });
    }
});

function mesYAnioAMostrar() {
    const hoy = new Date();
    let mes = hoy.getMonth();
    let anio = hoy.getFullYear();
    if (viendoMesSiguiente) {
        mes++;
        if (mes > 11) { mes = 0; anio++; }
    }
    return { mes, anio };
}

function escucharPeriodoActual() {
    const version = ++versionPeriodo;
    if (unsubscribeImp) unsubscribeImp();
    if (unsubscribeTarj) unsubscribeTarj();
    if (unsubscribePeriodo) unsubscribePeriodo();

    ultimoImp = [];
    ultimoTarj = [];
    ultimoCombinado = [];
    listoImp = false;
    listoTarj = false;
    periodoPagadoActual = false;
    const lista = document.getElementById("lista-lau");
    lista.replaceChildren();
    lista.classList.remove("lista-pagada");
    document.getElementById("ld-pagado").checked = false;
    document.getElementById("total-lau-pendiente").textContent = formatearMonto(0);

    const { mes, anio } = mesYAnioAMostrar();
    const qImp = query(
        collection(db, "users", uid, "impuestosServicios"),
        where("mes", "==", mes), where("anio", "==", anio)
    );
    unsubscribeImp = onSnapshot(qImp, (snapshot) => {
        if (version !== versionPeriodo) return;
        ultimoImp = snapshot.docs
            .map(d => ({ id: d.id, coleccion: "impuestosServicios", ...d.data() }))
            .filter(item => Number(item.montoLau) > 0);
        listoImp = true;
        renderSiListo(version);
    });

    const qTarj = query(
        collection(db, "users", uid, "tarjetas"),
        where("mes", "==", mes), where("anio", "==", anio)
    );
    unsubscribeTarj = onSnapshot(qTarj, (snapshot) => {
        if (version !== versionPeriodo) return;
        ultimoTarj = snapshot.docs
            .map(d => ({ id: d.id, coleccion: "tarjetas", ...d.data() }))
            .filter(item => Number(item.montoLau) > 0);
        listoTarj = true;
        renderSiListo(version);
    });

    const refPeriodo = doc(db, "users", uid, "lauPeriodos", `${mes}_${anio}`);
    unsubscribePeriodo = onSnapshot(refPeriodo, (snap) => {
        if (version !== versionPeriodo) return;
        periodoPagadoActual = snap.exists() ? !!snap.data().pagado : false;
        document.getElementById("ld-pagado").checked = periodoPagadoActual;
        lista.classList.toggle("lista-pagada", periodoPagadoActual);
        renderSiListo(version);
    });
}

function renderSiListo(version) {
    if (version === versionPeriodo && listoImp && listoTarj) renderCombinado();
}

function textoItem(item) {
    const nombre = item.nombre || item.descripcion || "";
    const cuotaTexto = (item.cuotaActual && item.cuotaTotal)
        ? ` (${item.cuotaActual}/${item.cuotaTotal})`
        : "";
    return `${nombre}${cuotaTexto}`;
}

function renderCombinado() {
    const combinado = [...ultimoImp, ...ultimoTarj].sort((a, b) => {
        const nombreA = (a.nombre || a.descripcion || "").toUpperCase();
        const nombreB = (b.nombre || b.descripcion || "").toUpperCase();
        return nombreA.localeCompare(nombreB, "es");
    });
    ultimoCombinado = combinado;
    const lista = document.getElementById("lista-lau");
    lista.replaceChildren();
    let total = 0;

    combinado.forEach(item => {
        const montoLau = Number(item.montoLau) || 0;
        total += montoLau;
        const li = document.createElement("li");
        li.className = "item-fila";
        const nombre = document.createElement("span");
        nombre.className = "item-nombre";
        nombre.textContent = textoItem(item);
        const monto = document.createElement("span");
        monto.className = "item-monto";
        monto.textContent = formatearMonto(montoLau);
        li.append(nombre, monto);
        lista.appendChild(li);
    });

    document.getElementById("total-lau-pendiente").textContent =
        formatearMonto(periodoPagadoActual ? 0 : total);
}

export async function calcularTotalLauPendienteHasta(uidParam, fechaLimiteISO) {
    const fechaLimite = parsearFechaISO(fechaLimiteISO);
    const hoy = new Date();
    hoy.setHours(0, 0, 0, 0);
    if (!fechaLimite || fechaLimite < hoy) return 0;

    const meses = [];
    let mesIter = hoy.getMonth();
    let anioIter = hoy.getFullYear();
    while (anioIter < fechaLimite.getFullYear() ||
        (anioIter === fechaLimite.getFullYear() && mesIter <= fechaLimite.getMonth())) {
        meses.push({ mes: mesIter, anio: anioIter });
        mesIter++;
        if (mesIter > 11) { mesIter = 0; anioIter++; }
    }

    let total = 0;
    for (const { mes, anio } of meses) {
        const refPeriodo = doc(db, "users", uidParam, "lauPeriodos", `${mes}_${anio}`);
        const snapPeriodo = await getDoc(refPeriodo);
        if (snapPeriodo.exists() && snapPeriodo.data().pagado) continue;

        const qImp = query(
            collection(db, "users", uidParam, "impuestosServicios"),
            where("mes", "==", mes), where("anio", "==", anio)
        );
        const snapImp = await getDocs(qImp);
        snapImp.forEach(d => {
            const item = d.data();
            if (Number(item.montoLau) > 0 && item.vencimiento && item.vencimiento <= fechaLimiteISO) {
                total += Number(item.montoLau);
            }
        });

        for (const tarjeta of TARJETAS) {
            const idPer = `${tarjeta.replace(/\s+/g, "_")}_${mes}_${anio}`;
            const snapPer = await getDoc(doc(db, "users", uidParam, "tarjetasPeriodos", idPer));
            if (!snapPer.exists()) continue;
            const perData = snapPer.data();
            if (!perData.fechaVencimiento || perData.fechaVencimiento > fechaLimiteISO) continue;

            const qTarj = query(
                collection(db, "users", uidParam, "tarjetas"),
                where("tarjeta", "==", tarjeta), where("mes", "==", mes), where("anio", "==", anio)
            );
            const snapTarj = await getDocs(qTarj);
            snapTarj.forEach(d => {
                const montoLau = Number(d.data().montoLau);
                if (montoLau > 0) total += montoLau;
            });
        }
    }

    return total;
}

function parsearFechaISO(fechaISO) {
    if (typeof fechaISO !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(fechaISO)) return null;
    const [anio, mes, dia] = fechaISO.split("-").map(Number);
    const fecha = new Date(anio, mes - 1, dia);
    if (fecha.getFullYear() !== anio || fecha.getMonth() !== mes - 1 || fecha.getDate() !== dia) return null;
    fecha.setHours(0, 0, 0, 0);
    return fecha;
}

async function enviarWhatsapp() {
    if (ultimoCombinado.length === 0) {
        mostrarAviso("No hay nada pendiente con Lau en este período.");
        return;
    }

    const { mes, anio } = mesYAnioAMostrar();
    const nombreMes = new Date(anio, mes).toLocaleDateString("es-AR", { month: "long", year: "numeric" });
    let total = 0;
    const capturaItems = document.getElementById("captura-lau-items");
    capturaItems.replaceChildren();

    ultimoCombinado.forEach(item => {
        const montoLau = Number(item.montoLau) || 0;
        total += montoLau;
        const fila = document.createElement("div");
        fila.style.display = "flex";
        fila.style.justifyContent = "space-between";
        fila.style.padding = "6px 0";
        fila.style.borderBottom = "1px solid #2a2d34";
        fila.style.fontSize = "14px";
        const nombre = document.createElement("span");
        nombre.textContent = textoItem(item);
        const monto = document.createElement("span");
        monto.textContent = formatearMonto(montoLau);
        fila.append(nombre, monto);
        capturaItems.appendChild(fila);
    });

    const totalFinal = periodoPagadoActual ? 0 : total;
    const mesCapitalizado = nombreMes.charAt(0).toUpperCase() + nombreMes.slice(1);
    document.getElementById("captura-lau-mes").textContent = mesCapitalizado;
    document.getElementById("captura-lau-total").textContent = formatearMonto(totalFinal);

    let blob;
    try {
        const canvas = await html2canvas(document.getElementById("captura-lau"), { backgroundColor: null, scale: 2 });
        blob = await new Promise((resolve, reject) => {
            try {
                canvas.toBlob((resultado) => resultado ? resolve(resultado) : reject(new Error("No se pudo crear el PNG.")), "image/png");
            } catch (error) {
                reject(error);
            }
        });
    } catch (error) {
        console.error("No se pudo generar la imagen de Debe Lau:", error);
        mostrarAviso("No se pudo generar la imagen. Intentá de nuevo o compartí los datos manualmente.");
        return;
    }

    const descargarAlternativa = () => {
        try {
            const url = URL.createObjectURL(blob);
            const a = document.createElement("a");
            a.href = url;
            a.download = "debe-lau.png";
            a.click();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
            mostrarAviso("Se descargó la imagen, mandásela por WhatsApp manualmente.");
        } catch (error) {
            console.error("No se pudo descargar la imagen de Debe Lau:", error);
            mostrarAviso("No se pudo compartir ni descargar la imagen. Intentá de nuevo más tarde.");
        }
    };

    const esMobile = /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent);
    if (esMobile && typeof navigator.share === "function" && typeof navigator.canShare === "function") {
        try {
            const archivo = new File([blob], "debe-lau.png", { type: "image/png" });
            if (navigator.canShare({ files: [archivo] })) {
                try {
                    await navigator.share({ files: [archivo], title: "Debe Lau" });
                    return;
                } catch (error) {
                    if (error?.name === "AbortError") return;
                    console.error("No se pudo compartir la imagen:", error);
                    descargarAlternativa();
                    return;
                }
            }
        } catch (error) {
            console.error("No se pudo preparar el uso compartido de la imagen:", error);
        }
    }

    if (navigator.clipboard && window.ClipboardItem) {
        try {
            await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
            mostrarAviso("Imagen copiada. Abrí WhatsApp Web y pegala (Ctrl+V) en el chat de Lau.");
            return;
        } catch (error) {
            console.error("No se pudo copiar la imagen:", error);
        }
    }
    descargarAlternativa();
}

function idPeriodoLau() {
    const { mes, anio } = mesYAnioAMostrar();
    return `${mes}_${anio}`;
}

function obtenerFechaLocalISO() {
    const hoy = new Date();
    const anio = hoy.getFullYear();
    const mes = String(hoy.getMonth() + 1).padStart(2, "0");
    const dia = String(hoy.getDate()).padStart(2, "0");
    return `${anio}-${mes}-${dia}`;
}

function observarCambioDeDia() {
    if (typeof utilidades.observarCambioDeDia === "function") {
        unsubscribeCambioDia = utilidades.observarCambioDeDia(() => escucharPeriodoActual());
        return;
    }

    // Respaldo mientras utils.js no exporte observarCambioDeDia.
    intervaloCambioDia = setInterval(() => {
        const hoyISO = obtenerFechaLocalISO();
        if (hoyISO !== ultimaFechaObservada) {
            ultimaFechaObservada = hoyISO;
            escucharPeriodoActual();
        }
    }, 60 * 1000);
}
