import { spawnSync } from 'node:child_process'

/**
 * Python 3 by its path, '' where there is none. A login shell finds the one of macOS first, which looks for Xcode in a new home
 * folder before it begins: 2 to 4 seconds on a quiet Mac, and more than ten on a busy one.
 */
export const PYTHON = spawnSync('python3', ['-c', 'import sys; print(sys.executable)'], { encoding: 'utf8' }).stdout.trim()
