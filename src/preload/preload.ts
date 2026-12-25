import { contextBridge, ipcRenderer, webUtils } from 'electron'
import { createBridge } from './bridge'

contextBridge.exposeInMainWorld('retroTerm', createBridge(ipcRenderer, webUtils))
