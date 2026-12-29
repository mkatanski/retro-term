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
- the version (page 0 of the settings) or the commit you tried (`git rev-parse --short HEAD`), and your version of macOS.

Leave out real passwords and tokens; made-up ones show it just as well.

Retro-Term is looked after by one person, in spare time. Every report is read, but there is no promised time for an answer,
and no reward. When a problem is fixed, the advisory is published with credit to you, unless you would rather not be named.

## Supported versions

The latest release of the app and of the client, and the latest commit on `main`. Please update before you report.

## What counts

- **Output that acts.** Text or an escape sequence that runs a command, types into the shell, reads the clipboard, changes a
  setting, opens a link or a file without a click, or keeps the app busy or fills its memory.
- **Links that lie.** An address that leads elsewhere than what is shown, or a click that runs something.
- **Programs that do too much.** A call of the [interface for programs](docs/api.md) that reads the screen or another channel,
  types, changes a stored setting or outlives its program. Another user of the Mac who reaches the socket.
- **Programs on servers.** They ask [through the terminal](docs/api.md#through-the-terminal), and the user has to say yes. What counts:
  - a file, a log or another user of the server that gets the monitor, puts its light out, or even only makes the question appear,
  - anything that says yes in place of the user, or a question that names another server than the one `ssh` goes to,
  - an answer of the monitor that a shell would run, or that is typed into another pane of tmux and is worth something there,
  - a light that stays more than six seconds after the program or its line has gone.
- **Trusted servers.** A server that gets the monitor without a question although it is not on the list, or was taken off it. ALWAYS offered
  where `ssh` has not compared the key of the host. Anything but the user's own answer that puts a server on the list, which stands in
  `trusted-servers.json` with user, address, port and day, readable by the user alone.
- **Scripts that do too much.** AppleScript that works although it is turned off, that types or reads text, or that comes from
  a program inside a channel.
- **Passwords.** Secure keyboard entry that is off while the padlock is shown, or that stays on for other apps.
- **Traces.** Text, titles or commands of a channel on the disk. Only its number, shell and folder are stored.
- **The page getting out.** Anything that runs code in the page, or gets from there to more than the typed bridge allows.

## What does not

- A program of the same user that uses the token in the environment of a channel. It can do that and far more without us, as
  [docs/api.md](docs/api.md#what-it-cannot-do-and-why) explains.
- What a program does with the monitor after a yes, as long as [docs/api.md](docs/api.md) allows it. A yes counts for all that runs in that `ssh`,
  and ALWAYS for every program on that server, those of other people included. The manual [says so](docs/manual.md#whom-you-trust).
- A few harmless words at the prompt: `cat` of a hostile file on a server can make the monitor answer `hi`, with something that is worth nothing without
  the key of a program, and a game that is killed may leave an answer that was on its way. No shell runs either, not even after Enter.
- A password that is asked for on another host or in tmux without the padlock. That cannot be seen from here;
  Secure Keyboard Entry in the menu is for this.
- Weaknesses of Electron, Chromium, xterm.js or node-pty themselves, unless Retro-Term makes them worse. Report those to
  their projects.
