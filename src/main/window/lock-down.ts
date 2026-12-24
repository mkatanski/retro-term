import type { App, Session } from 'electron'

/** The page can go nowhere else, open nothing and is granted nothing. Reloading itself is fine. */
export function lockDownPages(app: App): void {
  app.on('web-contents-created', (_event, contents) => {
    contents.on('will-frame-navigate', (details) => {
      if (details.url !== contents.getURL()) details.preventDefault()
    })
    contents.on('will-attach-webview', (event) => {
      event.preventDefault()
    })
    contents.setWindowOpenHandler(() => ({ action: 'deny' }))
  })
}

export function denyPermissions(session: Session): void {
  session.setPermissionCheckHandler(() => false)
  session.setPermissionRequestHandler((_contents, _permission, callback) => {
    callback(false)
  })
  session.setDevicePermissionHandler(() => false)
}
