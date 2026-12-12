import { app, BrowserWindow, shell, ipcMain, safeStorage } from "electron";
import { readFile, writeFile, unlink } from "node:fs/promises";
import path from "node:path";

const HOST = "127.0.0.1";
const PORT = 8787;
let mainWindow;
let keyFile;

function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function waitForServer() {
  const endpoint = `http://${HOST}:${PORT}/api/health`;
  const deadline = Date.now() + 30000;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(endpoint);
      if (response.ok) return;
    } catch {}
    await delay(250);
  }
  throw new Error("MJ Mojtaba local data service did not start.");
}

async function loadSavedTwelveDataKey() {
  keyFile = path.join(app.getPath("userData"), "twelve-data-key.bin");
  try {
    if (safeStorage.isEncryptionAvailable()) {
      const encrypted = await readFile(keyFile);
      process.env.TWELVE_DATA_API_KEY = safeStorage.decryptString(encrypted);
    }
  } catch {
    delete process.env.TWELVE_DATA_API_KEY;
  }
}

function isTrustedIpcSender(event) {
  try {
    const url = new URL(event.senderFrame?.url || "");
    return url.protocol === "http:" && url.hostname === HOST && url.port === String(PORT) && url.pathname === "/";
  } catch {
    return false;
  }
}

function registerSecureKeyHandlers() {
  ipcMain.handle("twelve-data:has-key", event => {
    if (!isTrustedIpcSender(event)) throw new Error("درخواست غیرمجاز است.");
    return Boolean(process.env.TWELVE_DATA_API_KEY);
  });
  ipcMain.handle("twelve-data:set-key", async (event, value) => {
    if (!isTrustedIpcSender(event)) throw new Error("درخواست غیرمجاز است.");
    const key = String(value || "").trim();
    if (key.length < 8 || key.length > 256) throw new Error("کلید واردشده معتبر نیست.");
    if (!safeStorage.isEncryptionAvailable()) throw new Error("رمزگذاری امن سیستم در دسترس نیست.");
    await writeFile(keyFile, safeStorage.encryptString(key), { mode: 0o600 });
    process.env.TWELVE_DATA_API_KEY = key;
    return true;
  });
  ipcMain.handle("twelve-data:clear-key", async event => {
    if (!isTrustedIpcSender(event)) throw new Error("درخواست غیرمجاز است.");
    try { await unlink(keyFile); } catch {}
    delete process.env.TWELVE_DATA_API_KEY;
    return true;
  });
}

async function createWindow() {
  await loadSavedTwelveDataKey();
  registerSecureKeyHandlers();
  process.env.PORT = String(PORT);
  process.env.MJ_CACHE_DIR = path.join(app.getPath("userData"), "dukascopy-cache");
  await import("./server.js");
  await waitForServer();

  mainWindow = new BrowserWindow({
    width: 1500,
    height: 950,
    minWidth: 1080,
    minHeight: 700,
    show: false,
    backgroundColor: "#080d18",
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(app.getAppPath(), "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  mainWindow.once("ready-to-show", () => mainWindow.show());
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith("https://")) shell.openExternal(url);
    return { action: "deny" };
  });  mainWindow.webContents.on("will-navigate", event => {
    const target = new URL(event.url);
    if (target.protocol !== "http:" || target.hostname !== HOST || target.port !== String(PORT)) event.preventDefault();
  });
  await mainWindow.loadURL(`http://${HOST}:${PORT}`);
}

app.whenReady().then(createWindow).catch(error => {
  console.error("MJ Mojtaba startup failed:", error);
  app.quit();
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
