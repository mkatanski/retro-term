import type { ProcessInfo } from '@shared/ipc'
import { createSeededRandom } from '../../app/random'

const MB = 1024 * 1024

/** What a Mac at work runs: a few busy programs and a long tail that does nothing. */
const BUSY: readonly (readonly [string, number, number])[] = [
  ['node', 187, 900], ['Google Chrome Helper (Renderer)', 96, 1400], ['rustc', 74, 2100], ['com.apple.WebKit.WebContent', 41, 760],
  ['WindowServer', 28, 480], ['kernel task', 17, 3200], ['postgres', 9, 310], ['vim', 4, 38], ['mdworker_shared', 2.4, 60], ['zsh', 1.2, 12],
  ['Electron Helper (GPU)', 0.8, 240], ['tmux', 0.6, 9], ['docker', 0.4, 120], ['ssh', 0.3, 7],
]
const QUIET = [
  'launchd', 'cfprefsd', 'distnoted', 'trustd', 'secd', 'bird', 'cloudd', 'nsurlsessiond', 'mdworker_shared', 'Finder', 'Dock', 'Spotlight',
  'com.apple.Safari.History', 'pboard', 'sharingd', 'rapportd', 'zsh', 'bash', 'ssh-agent', 'gpg-agent', 'Google Chrome Helper', 'Slack Helper',
  'node', 'python3.12', 'fseventsd', 'UserEventAgent', 'ControlCenter', 'NotificationCenter', 'TextInputMenuAgent', 'a very long name of a helper tool',
]

/** `count` processes for pictures. `wobble` 0..1 varies the load of the busy ones a little, as from one listing to the next. */
export function fakeProcesses(count: number, seed: number, wobble = 0): ProcessInfo[] {
  const random = createSeededRandom(seed)
  return Array.from({ length: count }, (_, index): ProcessInfo => {
    const pid = 300 + Math.floor(random() * 90_000)
    const busy = BUSY[index]
    if (busy !== undefined) {
      const [name, cpu, megabytes] = busy
      return { pid, parent: 1, name, cpu: cpu * (1 + (random() - 0.5) * 0.3 * wobble), memory: megabytes * MB }
    }
    const name = QUIET[Math.floor(random() * QUIET.length)] ?? 'launchd'
    return { pid, parent: 1, name, cpu: random() < 0.08 ? random() * 0.9 : 0, memory: 2 ** (1 + random() * 9) * MB }
  })
}
