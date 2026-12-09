import { auth } from "./firebase-config.js";
import { onAuthStateChanged, signOut }
  from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";

// Proteger la ruta: si no hay usuario logueado, volver al login
onAuthStateChanged(auth, (user) => {
  if (!user) window.location.href = "index.html";
});

document.getElementById("btn-logout").addEventListener("click", async () => {
  await signOut(auth);
  window.location.href = "index.html";
});

// Navegación accesible entre tabs
const tabButtons = document.querySelectorAll(".tab-btn");
const tabContents = document.querySelectorAll(".tab-content");

function activarTab(btn) {
  const panelActivo = document.getElementById("tab-" + btn.dataset.tab);

  tabButtons.forEach((button) => {
    const seleccionado = button === btn;
    button.classList.toggle("active", seleccionado);
    button.setAttribute("aria-selected", String(seleccionado));
    button.tabIndex = seleccionado ? 0 : -1;
  });

  tabContents.forEach((panel) => {
    const seleccionado = panel === panelActivo;
    panel.classList.toggle("active", seleccionado);
    panel.tabIndex = seleccionado ? 0 : -1;
  });
}

tabButtons.forEach(btn => {
  btn.addEventListener("click", () => {
    activarTab(btn);
  });

  btn.addEventListener("keydown", (event) => {
    const tabs = Array.from(tabButtons);
    const indiceActual = tabs.indexOf(btn);
    let indiceSiguiente;

    switch (event.key) {
      case "ArrowRight":
        indiceSiguiente = (indiceActual + 1) % tabs.length;
        break;
      case "ArrowLeft":
        indiceSiguiente = (indiceActual - 1 + tabs.length) % tabs.length;
        break;
      case "Home":
        indiceSiguiente = 0;
        break;
      case "End":
        indiceSiguiente = tabs.length - 1;
        break;
      default:
        return;
    }

    event.preventDefault();
    const tabSiguiente = tabs[indiceSiguiente];
    tabSiguiente.focus();
    activarTab(tabSiguiente);
  });
});
