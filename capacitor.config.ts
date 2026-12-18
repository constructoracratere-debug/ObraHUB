import type { CapacitorConfig } from "@capacitor/cli";

/**
 * APP DE CELULAR (ObraHub para Android e iOS) — envoltorio nativo de la web.
 *
 * La app abre el sitio publicado, no una copia guardada: así el celular usa
 * siempre la misma versión que la web (presupuestos, planos, visor 3D) y no
 * hay que publicar otra vez la app por cada cambio. Lo nativo (cámara con
 * LiDAR, notificaciones) se agrega por plugins y se habla con la web por
 * window.Capacitor.
 *
 * Al probar en el celular con la web de esta máquina, cambiar
 * server.url por "http://<IP de este PC>:3100" (mismo wifi).
 */
const config: CapacitorConfig = {
  appId: "app.obrahub.mobile",
  appName: "ObraHub",
  webDir: "public",
  server: {
    url: "https://www.obrahub.app",
    cleartext: false,
  },
  android: {
    // los planos, DXF e IFC se bajan y se abren con otra app
    allowMixedContent: false,
  },
  ios: {
    // LiDAR y cámara: la app pide permiso cuando la pantalla lo necesita
    contentInset: "automatic",
  },
};

export default config;
