import { startApp } from './app/app'

startApp(window, window.retroTerm).catch((error: unknown) => {
  console.error('Retro-Term could not start:', error)
})
