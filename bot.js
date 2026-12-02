/* Bot de WhatsApp – Trabajos Tornos y Cortadora plasma CNC
   Lee la hoja "EnviosWhatsApp" (por el link de Apps Script) y publica cada mensaje en el grupo
   con las etiquetas @ reales (verdes), buscando a cada persona por su NÚMERO. */
const { Client, LocalAuth, MessageMedia } = require("whatsapp-web.js");
const qrcode = require("qrcode-terminal");
const cfg = require("./config.json");

const hora = () => new Date().toLocaleTimeString("es-GT");
const log = (...a) => console.log(`[${hora()}]`, ...a);
let grupo = null, corriendo = false;

const client = new Client({
  authStrategy: new LocalAuth({ dataPath: "./sesion" }),   // la sesión queda guardada: el QR se escanea solo una vez
  puppeteer: { headless: true, args: ["--no-sandbox", "--disable-setuid-sandbox"] }
});

client.on("qr", qr => {
  log("Escanea este código con el WhatsApp del bot (WhatsApp > Dispositivos vinculados > Vincular dispositivo):");
  qrcode.generate(qr, { small: true });
});
client.on("authenticated", () => log("Sesión iniciada."));
client.on("auth_failure", m => log("No se pudo iniciar sesión:", m, "→ borra la carpeta 'sesion' y vuelve a escanear."));
client.on("disconnected", r => { log("WhatsApp se desconectó:", r, "→ reintentando en 30 s"); grupo = null; setTimeout(() => client.initialize(), 30000); });

client.on("ready", async () => {
  log("✅ Bot conectado a WhatsApp.");
  grupo = await buscarGrupo();
  if (!corriendo) { corriendo = true; ciclo(); }
});

async function buscarGrupo() {
  const chats = await client.getChats();
  const grupos = chats.filter(c => c.isGroup);
  const g = grupos.find(c => c.name.trim().toLowerCase() === cfg.grupo.trim().toLowerCase());
  if (g) log(`Grupo encontrado: "${g.name}" (${g.participants ? g.participants.length : "?"} participantes)`);
  else log(`⚠ No encuentro el grupo "${cfg.grupo}". Revisa el nombre en config.json. Grupos de este número:\n  - ` + grupos.map(c => c.name).join("\n  - "));
  return g || null;
}

async function api(params) {
  const u = cfg.apiUrl + "?" + new URLSearchParams({ ...params, bot: cfg.clave, t: Date.now() });
  const r = await fetch(u, { redirect: "follow" });
  const txt = await r.text();
  try { return JSON.parse(txt); } catch (e) { throw new Error("Google no respondió JSON (¿publicaste la Nueva versión?)"); }
}

async function enviar(m) {
  if (!grupo) grupo = await buscarGrupo();
  if (!grupo) throw new Error(`No está el grupo "${cfg.grupo}"`);
  // Solo se etiqueta a quien está en el grupo (si no, saldría como texto)
  const enGrupo = new Set((grupo.participants || []).map(p => p.id.user));
  const ids = [], faltan = [];
  for (const n of m.menciones) {
    if (!enGrupo.size || enGrupo.has(n)) ids.push(n + "@c.us"); else faltan.push(n);
  }
  let texto = m.texto;
  for (const n of faltan) texto = texto.split("@" + n + " ").join("").split("@" + n).join("");   // quita la @ de quien no está en el grupo
  const opts = { mentions: ids };
  if (m.foto) {
    const media = new MessageMedia(m.mime || "image/jpeg", m.foto, `aviso_${m.aviso}.jpg`);
    await grupo.sendMessage(media, { ...opts, caption: texto });
  } else {
    await grupo.sendMessage(texto, opts);
  }
  return { n: ids.length, nota: faltan.length ? "No están en el grupo: " + faltan.join(", ") : "" };
}

async function ciclo() {
  try {
    const r = await api({ acc: "pend" });
    if (!r.ok) log("⚠ Google:", r.error === "clave" ? "la clave de config.json no es igual a BOT_CLAVE del Apps Script" : r.error);
    for (const m of (r.pend || [])) {
      try {
        const res = await enviar(m);
        await api({ acc: "ok", fila: m.fila, det: res.nota });
        log(`📨 Aviso ${m.aviso} enviado al grupo con ${res.n} etiqueta(s). ${res.nota}`);
      } catch (e) {
        await api({ acc: "error", fila: m.fila, det: String(e.message || e) }).catch(() => {});
        log(`❌ Aviso ${m.aviso}:`, e.message || e);
      }
    }
  } catch (e) {
    log("Sin conexión con Google:", e.message);
  }
  setTimeout(ciclo, (cfg.cadaSegundos || 20) * 1000);
}

log("Iniciando bot…");
client.initialize();
