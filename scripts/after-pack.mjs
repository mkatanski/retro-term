import { execFileSync } from 'node:child_process'
import { copyFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const DICTIONARY = 'Retro-Term.sdef'

/**
 * Gives the packed app its scripting dictionary (SCRIPT-01), but only together with the addon that answers the events.
 * With the dictionary alone Cocoa answers them itself, raises exceptions over objects it does not know, and Electron
 * ends the app on every exception.
 */
export default function afterPack({ appOutDir, packager }) {
  const contents = join(appOutDir, `${packager.appInfo.productFilename}.app`, 'Contents')
  const resources = join(contents, 'Resources')
  if (!existsSync(join(resources, 'app.asar.unpacked/out/native/retro-term.node'))) {
    console.log('  • packed without AppleScript, because the addon was not built')
    return
  }
  copyFileSync(fileURLToPath(new URL(`../build/${DICTIONARY}`, import.meta.url)), join(resources, DICTIONARY))
  const list = join(contents, 'Info.plist')
  execFileSync('plutil', ['-replace', 'NSAppleScriptEnabled', '-bool', 'YES', list])
  execFileSync('plutil', ['-replace', 'OSAScriptingDefinition', '-string', DICTIONARY, list])
}
