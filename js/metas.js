import { auth, db } from "./firebase-config.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
    collection, doc, onSnapshot,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { formatearMonto, formatearUSD, parsearMonto, mostrarAviso, addDoc, deleteDoc, updateDoc, confirmarAccion } from "./utils.js";

let uid = null;
let yaIniciado = false;

onAuthStateChanged(auth, (user) => {
    if (user && !yaIniciado) {
        yaIniciado = true;
        uid = user.uid;
        iniciarModulo();
    }
});

function iniciarModulo() {
    document.getElementById("form-meta").addEventListener("submit", guardarMeta);
    escucharMetas();
}

async function guardarMeta(e) {
    e.preventDefault();
    const nombre = document.getElementById("meta-nombre").value.trim().toUpperCase();
    const moneda = document.getElementById("meta-moneda").value;
    const inputPropio = document.getElementById("meta-propio");
    const inputLau = document.getElementById("meta-lau");
    const montoPropio = parsearMonto(inputPropio.value, moneda);
    const montoLau = parsearMonto(inputLau.value, moneda);

    if (montoPropio === null || montoLau === null) {
        mostrarAviso("Ingresá montos válidos para los aportes. Podés usar cero si no hay aporte.");
        return;
    }

    await addDoc(collection(db, "users", uid, "metasAhorro"), { nombre, moneda, montoPropio, montoLau });
    e.target.reset();
}

function formatoSegunMoneda(valor, moneda) {
    return moneda === "USD" ? formatearUSD(valor) : formatearMonto(valor);
}

function escucharMetas() {
    const q = collection(db, "users", uid, "metasAhorro");

    onSnapshot(q, (snapshot) => {
        const lista = document.getElementById("lista-metas");
        lista.innerHTML = "";
        let totalARS = 0;
        let totalUSD = 0;

        snapshot.forEach(docSnap => {
            const item = docSnap.data();
            const total = item.montoPropio + item.montoLau;
            if (item.moneda === "USD") totalUSD += total;
            else totalARS += total;
            lista.appendChild(crearItemMetaHTML(docSnap.id, item));
        });

        document.getElementById("total-metas-ars").textContent = formatearMonto(totalARS);
        document.getElementById("total-metas-usd").textContent = formatearUSD(totalUSD);
    });
}

function crearItemMetaHTML(id, item) {
    const li = document.createElement("li");
    li.className = "item-fila item-meta";

    const nombre = document.createElement("span");
    nombre.className = "item-nombre";
    nombre.append(document.createTextNode(`${item.nombre} `));
    const badgeMoneda = document.createElement("span");
    badgeMoneda.className = "badge-moneda";
    badgeMoneda.textContent = item.moneda;
    nombre.appendChild(badgeMoneda);

    const grupoPropio = document.createElement("span");
    grupoPropio.className = "meta-input-group";
    const etiquetaPropio = document.createElement("small");
    etiquetaPropio.textContent = "Vos";
    const inputPropio = document.createElement("input");
    inputPropio.type = "text";
    inputPropio.inputMode = "decimal";
    inputPropio.className = "item-monto-input meta-propio";
    inputPropio.value = formatoSegunMoneda(item.montoPropio, item.moneda);
    grupoPropio.append(etiquetaPropio, inputPropio);

    const grupoLau = document.createElement("span");
    grupoLau.className = "meta-input-group";
    const etiquetaLau = document.createElement("small");
    etiquetaLau.textContent = "Lau";
    const inputLau = document.createElement("input");
    inputLau.type = "text";
    inputLau.inputMode = "decimal";
    inputLau.className = "item-monto-input meta-lau";
    inputLau.value = formatoSegunMoneda(item.montoLau, item.moneda);
    grupoLau.append(etiquetaLau, inputLau);

    const totalMeta = document.createElement("span");
    totalMeta.className = "meta-total";
    totalMeta.textContent = formatoSegunMoneda(item.montoPropio + item.montoLau, item.moneda);
    const botonBorrar = document.createElement("button");
    botonBorrar.className = "btn-borrar";
    botonBorrar.textContent = "🗑";
    li.append(nombre, grupoPropio, grupoLau, totalMeta, botonBorrar);

    inputPropio.addEventListener("focus", (e) => { e.target.value = item.montoPropio; e.target.select(); });
    inputPropio.addEventListener("blur", async (e) => {
        const valor = parsearMonto(e.target.value, item.moneda);
        if (valor === null) {
            mostrarAviso("Ingresá un monto válido. El valor anterior se conservó.");
            e.target.value = formatoSegunMoneda(item.montoPropio, item.moneda);
            return;
        }
        e.target.value = formatoSegunMoneda(valor, item.moneda);
        await updateDoc(doc(db, "users", uid, "metasAhorro", id), { montoPropio: valor });
    });
    inputPropio.addEventListener("keydown", (e) => { if (e.key === "Enter") e.target.blur(); });

    inputLau.addEventListener("focus", (e) => { e.target.value = item.montoLau; e.target.select(); });
    inputLau.addEventListener("blur", async (e) => {
        const valor = parsearMonto(e.target.value, item.moneda);
        if (valor === null) {
            mostrarAviso("Ingresá un monto válido. El valor anterior se conservó.");
            e.target.value = formatoSegunMoneda(item.montoLau, item.moneda);
            return;
        }
        e.target.value = formatoSegunMoneda(valor, item.moneda);
        await updateDoc(doc(db, "users", uid, "metasAhorro", id), { montoLau: valor });
    });
    inputLau.addEventListener("keydown", (e) => { if (e.key === "Enter") e.target.blur(); });

    botonBorrar.addEventListener("click", async () => {
        if (await confirmarAccion({
            titulo: "¿Eliminar meta?",
            mensaje: `Se eliminará “${item.nombre}”. Esta acción no se puede deshacer.`,
            textoConfirmar: "Eliminar",
        })) {
            await deleteDoc(doc(db, "users", uid, "metasAhorro", id));
        }
    });

    return li;
}
