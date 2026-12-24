import { spawn } from 'node-pty'
import { encodePtyInput } from './pty-input'
import type { SpawnPty } from './pty-process'

/** Starts a real shell. node-pty joins UTF-8 characters that arrive in pieces before it reports data. */
export const spawnNodePty: SpawnPty = (launch, size) => {
  const pty = spawn(launch.file, [...launch.args], { ...size, name: 'xterm-256color', cwd: launch.cwd, env: { ...launch.env } })
  return {
    pid: pty.pid,
    onData: (listener) => {
      pty.onData(listener)
    },
    onExit: (listener) => {
      pty.onExit(listener)
    },
    write: (data) => {
      pty.write(encodePtyInput(data))
    },
    resize: (cols, rows) => {
      try {
        pty.resize(cols, rows)
      } catch {
        // The shell has just ended and its PTY is closed; the exit event is on its way.
      }
    },
    kill: (signal) => {
      pty.kill(signal)
    },
    pause: () => {
      pty.pause()
    },
    resume: () => {
      pty.resume()
    },
  }
}

export function isProcessAlive(pid: number): boolean {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}
