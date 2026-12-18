// Wiring of the conductor page, rung P1 of ADR 0014. No network: the page generates and keeps
// the key, signs a test verdict and builds a device report that
// offchain/conductor_veredicto_itest.py --reporte verifies with the server's verifier.
import { ed25519Supported, newConductorKey, signTestVerdict, verifyVerdict } from "./verdict.mjs";
import { createKeyOnce, signWithStoredKey } from "./keylife.mjs";
import { addKey, deleteKey, loadKey, requestPersistence } from "./keystore.mjs";

const REPORT_FORMAT = "hofi-conductor-device-report/v1";
const $ = (id) => document.getElementById(id);
const show = (id, visible = true) => { $(id).hidden = !visible; };

const state = { key: null, reloaded: false, persistent: false, lastReport: null };

function standalone() {
  return window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
}

function yesNo(value) {
  return value ? "sí" : "no";
}

function renderKey() {
  const hasKey = state.key !== null;
  show("sin-clave", !hasKey);
  show("con-clave", hasKey);
  show("firma", hasKey);
  show("peligro", hasKey);
  if (!hasKey) return;
  $("kid").textContent = state.key.kid;
  $("publica").textContent = state.key.publicHex;
  $("creada").textContent = new Date(state.key.createdAt).toLocaleString();
  $("origen-clave").textContent = state.reloaded ? "leída del almacenamiento" : "generada en esta visita";
  $("persistente").textContent = yesNo(state.persistent);
  $("instalada").textContent = yesNo(standalone());
}

function refuse(reason) {
  $("motivo").textContent = reason;
  show("no-soportado");
}

function notice(text) {
  $("aviso-clave").textContent = text;
}

/** Persistence is a bonus: failing to get it must not hide a key that is already stored. */
async function tryPersistence() {
  try {
    return await requestPersistence();
  } catch {
    return false;
  }
}

async function generate() {
  $("generar").disabled = true;
  notice("");
  try {
    const { key, created } = await createKeyOnce({ loadKey, addKey }, newConductorKey);
    state.key = key;
    state.reloaded = !created;
    if (!created) notice("Este dispositivo ya tenía una clave: se conserva esa.");
    state.persistent = await tryPersistence();
    renderKey();
  } catch (error) {
    notice(`No se pudo guardar la clave en este dispositivo: ${error.message}. No quedó ninguna clave nueva.`);
  } finally {
    $("generar").disabled = false;
  }
}

/** Forgets the last report, which belongs to a key that is no longer the one on screen. */
function clearReport() {
  state.lastReport = null;
  show("confirmar-borrado", false);
  show("reporte", false);
  show("copiar", false);
  $("resultado").textContent = "";
}

async function sign() {
  try {
    const { key, signed } = await signWithStoredKey({ loadKey }, state.key, signTestVerdict);
    if (!signed) {
      state.key = key;
      state.reloaded = true;
      clearReport();
      renderKey();
      notice(key
        ? "La clave cambió en otra pestaña: ahora se muestra la actual. No se firmó nada."
        : "La clave ya no está en este dispositivo: se borró en otra pestaña. No se firmó nada.");
      return;
    }
    notice("");
    const { nonce, token } = signed;
    const verified = await verifyVerdict(state.key.publicKey, token);
    if (!verified) throw new Error("la firma no verifica en este dispositivo");
    state.lastReport = {
      format: REPORT_FORMAT,
      user_agent: navigator.userAgent,
      secure_context: window.isSecureContext,
      ed25519: true,
      persistent_storage: state.persistent,
      standalone: standalone(),
      key_created_at: new Date(state.key.createdAt).toISOString(),
      key_reloaded: state.reloaded,
      public_key_hex: state.key.publicHex,
      kid: state.key.kid,
      nonce,
      token,
    };
    $("resultado").textContent = "Veredicto firmado y verificado en este dispositivo.";
    $("reporte").value = JSON.stringify(state.lastReport, null, 2);
    show("reporte");
    show("copiar");
  } catch (error) {
    $("resultado").textContent = `No se pudo firmar: ${error.message}`;
  }
}

async function copyReport() {
  try {
    await navigator.clipboard.writeText($("reporte").value);
    $("resultado").textContent = "Reporte copiado.";
  } catch {
    $("reporte").select();
    $("resultado").textContent = "No se pudo copiar solo: el reporte quedó seleccionado para copiarlo a mano.";
  }
}

async function erase() {
  try {
    await deleteKey();
  } catch (error) {
    notice(`No se pudo borrar la clave: ${error.message}. La clave sigue en este dispositivo.`);
    return;
  }
  notice("");
  state.key = null;
  clearReport();
  renderKey();
}

async function start() {
  if (!window.isSecureContext) return refuse("La página no está en un contexto seguro (HTTPS).");
  if (!(await ed25519Supported())) return refuse("Este navegador no puede generar claves Ed25519.");

  show("clave");
  $("generar").addEventListener("click", generate);
  $("firmar").addEventListener("click", sign);
  $("copiar").addEventListener("click", copyReport);
  $("borrar").addEventListener("click", () => show("confirmar-borrado"));
  $("confirmar-borrado").addEventListener("click", erase);

  state.key = await loadKey();
  state.reloaded = state.key !== null;
  if (state.key) state.persistent = await tryPersistence();
  renderKey();
}

start().catch((error) => refuse(`Error inesperado: ${error.message}`));
