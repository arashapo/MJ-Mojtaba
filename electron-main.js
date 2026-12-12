import { app, BrowserWindow, shell } from "electron";
import path from "node:path";

const HOST = "127.0.0.1";
const PORT = 8787;
let mainWindow;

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

async function createWindow() {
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
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  mainWindow.once("ready-to-show", () => mainWindow.show());
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith("https://")) shell.openExternal(url);
    return { action: "deny" };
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
