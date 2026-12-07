let instalacionPendiente = null;
const botonInstalar = document.getElementById("btn-instalar");

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js")
      .catch((error) => console.error("No se pudo registrar el service worker:", error));
  });
}

if (botonInstalar) {
  const estaInstalada = window.matchMedia("(display-mode: standalone)").matches
    || navigator.standalone === true;

  if (estaInstalada) botonInstalar.hidden = true;

  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    instalacionPendiente = event;
  });

  window.addEventListener("appinstalled", () => {
    botonInstalar.hidden = true;
    instalacionPendiente = null;
  });

  botonInstalar.addEventListener("click", async () => {
    if (instalacionPendiente) {
      const evento = instalacionPendiente;
      instalacionPendiente = null;
      await evento.prompt();
      const { outcome } = await evento.userChoice;
      if (outcome === "accepted") botonInstalar.hidden = true;
      return;
    }

    const esIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
    if (esIOS) {
      alert("Para instalarla en iPhone o iPad, abre esta página en Safari, toca Compartir y elige «Agregar a pantalla de inicio».");
    } else {
      alert("Abre el menú del navegador (⋮) y elige «Instalar aplicación» o «Agregar a pantalla de inicio».");
    }
  });
}
