# Security policy

A terminal shows text from strangers all day: logs, web pages, servers, whatever `cat` finds. None of it may do more than be
shown. A report that says otherwise goes before everything else.

## Reporting a vulnerability

Report it privately through
[GitHub's advisory form](https://github.com/mkatanski/retro-term/security/advisories/new).
Please do not open a public issue, a pull request or a discussion about it.

It helps to have:

- what an attacker could do, and what the user has to do for it,
- the shortest way to see it: a command, a file, a few bytes of output,
- the commit you tried (`git rev-parse --short HEAD`) and your version of macOS.

Leave out real passwords and tokens; made-up ones show it just as well.

Retro-Term is looked after by one person, in spare time. Every report is read, but there is no promised time for an answer,
and no reward. When a problem is fixed, the advisory is published with credit to you, unless you would rather not be named.

## Supported versions

There has been no release yet. Only the latest commit on `main` is supported; please update before you report.

## What counts

- **Output that acts.** Text or an escape sequence that runs a command, types into the shell, reads the clipboard, changes a
  setting, opens a link or a file without a click, or keeps the app busy or fills its memory.
- **Links that lie.** An address that leads elsewhere than what is shown, or a click that runs something.
- **Programs that do too much.** A call of the [interface for programs](docs/api.md) that reads the screen or another channel,
  types, changes a stored setting or outlives its program. Another user of the Mac who reaches the socket.
- **Scripts that do too much.** AppleScript that works although it is turned off, that types or reads text, or that comes from
  a program inside a channel.
- **Passwords.** Secure keyboard entry that is off while the padlock is shown, or that stays on for other apps.
- **Traces.** Text, titles or commands of a channel on the disk. Only its number, shell and folder are stored.
- **The page getting out.** Anything that runs code in the page, or gets from there to more than the typed bridge allows.

## What does not

- A program of the same user that uses the token in the environment of a channel. It can do that and far more without us, as
  [docs/api.md](docs/api.md#what-it-cannot-do-and-why) explains.
- A password that is asked for on another host or in tmux without the padlock. That cannot be seen from here;
  Secure Keyboard Entry in the menu is for this.
- Weaknesses of Electron, Chromium, xterm.js or node-pty themselves, unless Retro-Term makes them worse. Report those to
  their projects.
