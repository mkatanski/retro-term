// Electron entry for scripts/lab-shot.mjs: one hidden window, never shown, never focused.
const { app, BrowserWindow } = require('electron')

app.dock?.hide()
app.whenReady().then(() => {
  const window = new BrowserWindow({
    width: Number(process.env.LAB_WIDTH),
    height: Number(process.env.LAB_HEIGHT),
    useContentSize: true,
    show: false,
    frame: false,
    transparent: true,
    webPreferences: { sandbox: true, contextIsolation: true, backgroundThrottling: false },
  })
  return window.loadURL(process.env.LAB_URL)
})
