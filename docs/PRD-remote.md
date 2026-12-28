# The monitor for programs on other machines: requirements

Status, 2026-12-28: **R1 and R2 are built.** A game on a server asks through ordinary ssh, and works the monitor after ONCE or ALWAYS; with ALWAYS its server is not asked about again, and the settings have the list. R2 is on the branch `remote-trusted`. tmux (R3) is not built yet; the manual, the README and `api.md` come with R4. What was tried before stands in section 5, what R1 has measured in 5.3. The interface itself is described in [`api.md`](api.md), its requirements in [`PRD.md`](PRD.md) (4.28 and 4.29).
Priorities: **P0** = part of it from the start, **P1** = later. IDs are stable: never renumber or reuse one.

## 1. Why

Retro-Term is a platform for terminal and retro games. Many of these are played on another machine: one types `ssh somebody@a-game`, or runs the game in a shell on a server. Just there the platform ends today. A program reaches the monitor through a socket on this Mac, so a game on a server is text, and the author can do nothing about it.

The first plan was a command of our own, `retro ssh`, that takes the socket along. The owner did not want a command that players have to know: it should work by itself with `ssh`, for servers that are made for it, and in tmux as well.

## 2. Goals, non-goals, anti-goals

**Goals**

1. `ssh` as always, nothing to install and nothing to configure. When a game there can work the monitor, the monitor asks once, and it does.
2. The author changes nothing on the server and writes nothing about ssh. The game uses the same client and the same calls as a local one.
3. In every other terminal, and for whoever says no, it is the same game in text.
4. It works in tmux, on the server and on this Mac.
5. A server gets no more power than a local program has, and only from the user's own hand.

**Non-goals.** screen, zellij and mosh: there the game stays text. A way for programs outside of the terminal. Scripts and other programs that do not own the terminal: they have no place to read an answer. Recognising a game: what asks is a program on a server, whatever it calls itself.

**Anti-goals**

- A file that is printed with `cat` makes something happen, be it only a question.
- What we send is run by a shell, or keeps being typed into one after the game has gone.
- A light that stays after the game has gone.
- A player is asked again and again.

## 3. What it is like

**The player** types `ssh ada@harbour.example` and starts a game, or lands in it. It begins in text. On the tube a line appears, over the text and not instead of it:

```
 ada@harbour.example ASKS FOR THE MONITOR     1 ONCE   2 ALWAYS   3 NO
```

The first three keys of the monitor carry the same words. A click on one of them answers, or Ctrl+Option+1 to 3, the shortcuts that these keys have anyway. Everything else that is typed goes to the game as before, so nobody says yes by typing on. With ONCE or ALWAYS the light comes on. With NO, or after 30 seconds, the line goes, and the game is text.

**The author** replaces `connect` by a call that finds the monitor wherever it is:

```js
import { followMonitor } from 'retro-term-sdk'

let light
const { input } = followMonitor({ name: 'harbour' }, (monitor) => { light = monitor })
input.on('data', (keys) => play(keys))
```

The game starts at once and draws its text. `light` is there as soon as there is a monitor, and undefined when it has gone. `input` is what the player types, without the answers of the monitor, which come the same way.

**In tmux on the server** the same happens without any configuration. **In tmux on this Mac**, with ssh in it, it takes one line in `~/.tmux.conf`, the one that pictures in tmux need already: `set -g allow-passthrough on`.

## 4. How it works

### 4.1 The conversation

Program and terminal talk through what connects them anyway: the program writes escape sequences between its text, the terminal answers on the side of the keyboard. All of them are OSC 1979, which other terminals skip.

```mermaid
sequenceDiagram
  participant G as Game on the server
  participant T as Retro-Term
  participant P as Player
  G->>T: hello
  T-->>G: hi, with a secret
  G->>T: open, with the secret
  T->>P: ada@harbour.example asks for the monitor
  P->>T: ONCE
  T-->>G: the state of the monitor
  loop while it runs
    G->>T: calls, and "here" every second
    T-->>G: answers and events
  end
  G->>T: bye
```

| From the program | Meaning |
|---|---|
| `OSC 1979 ; hello ; 1 ST` | Is this Retro-Term? With the newest version of this conversation that the program knows |
| `OSC 1979 ; open ; SECRET ; JSON ST` | I want to work the monitor. The JSON has the parameters of `hello` in `api.md` without `token` and `keep`, and `tmux`: whether there is one on the way |
| `OSC 1979 ; call ; SECRET ; JSON ST` | One line of the protocol in `api.md` |
| `OSC 1979 ; here ; SECRET ST` | I am still there |
| `OSC 1979 ; bye ; SECRET ST` | I am leaving |

| From the terminal | Meaning |
|---|---|
| `OSC 1979 ; hi:1:SECRET ST` | Yes. The secret is new each time: 32 hexadecimal digits by chance |
| `OSC 1979 ; say:BASE64 ST` | One line of the protocol, an answer or an event: its JSON in UTF-8, as base64url without `=` |
| `OSC 1979 ; end:REASON ST` | `refused`, `gone` (nothing was heard for too long) or `off` (the user has taken the monitor back) |

- **The two directions are written differently, and not for beauty.** What the terminal says can end up at the prompt of a shell (4.2), so it has nothing in it that means anything to one.
- **JSON of the program is written in ASCII**, everything else as `\u....`. Some characters beyond it, such as U+009C, would end the sequence.
- **The answer to `open`** is that to `hello` in `api.md`: the state of the monitor, as a `say` with the id `"open"`. An `open` that cannot be read gets an error with that id, and then `end:refused`.
- **A new `hello` ends nothing.** It only gives out another secret; what runs goes on until somebody says `open` with that one. The client drops every `hi` it has not asked for. So nobody who writes into the terminal of a player can put the light out.
- **Who comes back is told.** When something arrives with a secret whose light was given back for silence, the terminal answers `end:gone`, once, and the client begins again with `hello`. All other wrong secrets stay without an answer.
- **Whoever knows no answer waits for none.** Behind `hello` the program sends the question that every terminal answers (`CSI c`). If that answer comes first, there is no Retro-Term. In tmux, which answers that question itself, it waits for five seconds: on a bad line `hi` took more than one. The game does not wait with it.
- **Calls and text stay in order**, since they come the same way: a light can change together with the text beside it.

### 4.2 Why nobody else can do it

| Who | What stops them |
|---|---|
| A file, a log, a web page that is printed | It cannot read the secret, so it never gets as far as `open`. The user sees nothing, not even a question |
| Somebody else on the server who writes to the user's terminal | The same |
| A program on the server that the user has started | It has to ask, and the line names the server, not what the program calls itself |
| A program that has been allowed | It can do what `api.md` says and no more (API-06): not read the screen or the clipboard, not type into a shell, store nothing, not flash more than three times a second |

What `cat` can cause is one short answer, `hi` with a secret, at the prompt of the shell on the server, as other questions to terminals do today. It has no line feed, so nothing is run by itself. On this Mac not even that: `hello` is not answered while the terminal of the channel is in the mode in which a shell runs `cat`, with echo and whole lines.

**No shell swallows such an answer**, in whatever form it comes (section 5): what a dead game has not read stands at the prompt as text, and the player may press Enter. That must not run anything either. As JSON it did: error messages repeat words of the program, and a method called `$(...)` was run by zsh on this Mac after the ssh had ended, with one Enter and one Ctrl+D. Therefore base64url, and `:` instead of `;` between the parts. What is left says `command not found`.

### 4.3 Servers that are trusted

ALWAYS stores a server, so that it is not asked about again. Which one it is comes **from the user's own command and never from the program**, which could name any other.

The app looks at the program in front in the channel. If that is `ssh`, it hands the same arguments to `ssh -G`, which connects to nothing and says what they mean with the user's configuration: user, address, port. That ssh reaches this server and no other is what ssh itself checks by the key of the host.

ALWAYS is offered only if all of this holds. Otherwise the line has ONCE and NO, and a server that is on the list is asked about like any other:

- The program in front is `ssh`, not telnet, a container, or a program on this Mac.
- It runs as the user. One behind `sudo` reads the configuration and the known hosts of somebody else.
- Nobody shares the terminal with it but the shells that have started it and what it has started itself. In a script with a tunnel, a `telnet` beside the ssh may be the one that asks.
- Its arguments are known one by one, and none of its options has a line feed in it, which could pass for a line of the answer. `ps` gives them as one text, in which one with a space cannot be told from two: `ssh -P 'x ada@harbour.example' elsewhere` would look like an ssh to the harbour. So the addon of the app asks macOS itself (`native/started-as.m`). Without the addon a server has at best a name, and is never trusted.
- It is the ssh of macOS or of Homebrew, and that very one is asked. Any other may have a configuration of its own for the whole system.
- The configuration says now what it said when ssh began: none of its files has changed since, nor has a link on the way to one, and it depends on nothing that may be different here (`Match exec`, `Match localnetwork`, variables of the shell). `ssh -G -vvv` names the files, and gets all arguments, for `Match` also asks for the command.
- User and address can be stored as they are: they are text without control characters, of at most 255 letters.
- ssh does not run in tmux on this Mac, where nobody can say which half of the window it is.
- ssh compares the key of the host with the one that it knows for this very address. `ssh -G` shows each setting with which it does not:

| Setting | What it would mean |
|---|---|
| `StrictHostKeyChecking` is neither `yes` nor `ask` | `no` and `off` take any key, `accept-new` takes each new one without a word |
| `UserKnownHostsFile` is `none`, `/dev/null` or anything else that is no file, or none of its files is there | Nothing is known, or nothing is remembered |
| `NoHostAuthenticationForLocalhost` | Any key is taken from an address of this Mac, and a tunnel begins at one |
| `NoHostAuthenticationForProxyCommand` | Any key is taken behind a `ProxyCommand` |
| `KnownHostsCommand` | A program says which keys are right |
| `VerifyHostKeyDNS` is `yes` | The DNS says which keys are right |
| `HostKeyAlias`, also with `none`, which is a name like any other | The key is looked up under another name, so it proves another server |
| `ControlPath`, or `-S` | An ssh that shares the connection of another one compares no key, and goes wherever that one has gone |
| `CanonicalizeHostname` | The name depends on the network, and may be another one now than when ssh began |
| `GSSAPIKeyExchange` (in some builds) | The key of the host is not asked for at all |

Stored are user, address and port, and the day, in a file that belongs to the user alone (0600). No password, no secret, no name of a game. The settings show the list and remove each of them.

**What trust means is said where it is given:** all programs on that server, those of other people on a shared one included, and whatever is reached from there. So the row in the settings says "programs on this server", not "this game".

### 4.4 The end

A connection through a socket ends when the program does. Here nothing tells the terminal that a game has crashed or a line has been cut, and an answer to a game that has gone would be typed into the shell behind it. So:

- The client says `here` every second, in a few bytes, unless it has sent something else.
- **After 3 seconds of silence** the terminal sends nothing any more. Presses of keys are dropped; what else has changed is told when the program is heard again.
- **After 6 seconds** everything it held is given back. Both have been measured: on the worst line tried, 600 ms with a tenth of the packets lost, the longest pause was 2.4 s.
- **At once** when it says `bye`, when the program in front ends or another one takes its place (a mark of the shell, or the process), when the terminal is reset, when the channel closes, and when the user takes the monitor back.

A permission belongs to the program in front, for instance to this one `ssh`. As long as that runs, a program that comes back within it is not asked about again: after a pause of the network, after a change of the window in tmux, or in the next game on the same server.

### 4.5 tmux

tmux swallows what it does not know. What is wrapped for it (`DCS tmux ; ... ST`) goes through when `allow-passthrough` is on. It is off from the start.

| Where tmux runs | Who turns it on | How the client knows |
|---|---|---|
| On the server, around the game | The client, for its own pane only, and back when it leaves | `TMUX` is set |
| On this Mac, around ssh | The user, by a line in `~/.tmux.conf` | `TERM` begins with `tmux` or `screen`, and `TMUX` is not set |
| On both | Both of these | `TMUX` is set, and the tmux on the server says of its own terminal (`#{client_termname}`) that it is a tmux. Then everything is wrapped twice |

Three things are different in there:

1. **Where is the game?** It has a part of the window and does not know which. So the client writes a mark into the first and the last cell of its pane, a character of the private area (U+10EEED) with signs that belong to its secret. tmux carries it along like any letter. Where the terminal finds the two is the frame of the program: areas count from there, and no light leaves it. If one of the marks is gone, because the pane is covered or its window is not shown, the light is hidden at once. The marks are drawn, copied and read out as blanks, like those of pictures (IMG-10).
2. **Who gets the answer?** tmux gives it to the pane that is active, which may be a shell. So the terminal answers only while the cursor stands in the frame. Otherwise it is as after 3 seconds of silence.
3. **Another window of tmux** lets nothing of the game through, so the light is given back after 6 seconds. When the game is seen again the client opens anew, without a question.

The marks need a tmux that runs in UTF-8. ssh usually takes the language of this Mac along (`SendEnv LANG LC_*` is in the configuration of macOS, and Debian accepts it). Where it does not, tmux has no letters for the marks: then colours, lamps, keys and messages work, and scenes do not show.

### 4.6 The client

`followMonitor(options, listener)` is new in version 0.2.0 of `retro-term-sdk`. `connect` stays as it is and never writes to the terminal: a program that uses it today must not begin to.

- It takes the socket when there is one, and otherwise asks through the terminal. If neither input nor output is a terminal it does nothing.
- It calls the listener with a monitor each time there is one, and with `undefined` when it has gone. A new one holds nothing, so the program shows its scenes again. The example game does so already: it says what should be there, and `changes` sends what is new.
- `input` gives what the player types, without the answers of the monitor, also when these arrive in pieces. A program that reads the keyboard elsewhere as well would find them there, so there is one reader.
- It needs the keyboard in raw mode, as every game of this kind has it, and asks nothing before that is so.

Programs in other languages follow 4.1. A game server that speaks ssh by itself does the same, on the channel of its player.

## 5. What has been tried

### 5.1 Before R0

On 2026-12-27, with tmux 3.8 in a pseudo terminal and the parser of the app (`@xterm/headless` 6.0.0). Not over ssh, and not in the app.

| Question | Result |
|---|---|
| Does tmux let it through? | Not from the start. With `allow-passthrough on`, or with the option set by the program for its own pane: all of 10 |
| Do answers come back through tmux? | As OSC, DCS, APC and CSI, all of them |
| Long ones? | Out: 1 KB to 900 KB in one piece. Back: 200 bytes to 20 KB, also cut in two with a gap of 4, 30 and 200 ms, and behind the first ESC |
| Who gets the answer with two halves? | **The active one**, not the one that has asked |
| Another window of tmux? | From that moment nothing more goes out |
| Does the mark show the place? | Yes: column 4 at first, column 45 after a half has opened to the left, gone in another window. tmux has to run in UTF-8. A mark by a link (OSC 8) does not come through |
| Does the cursor tell which half is active? | Yes, also while the game hides it |
| The parser of the app | Takes 5 million characters in one OSC, cut anywhere; answers `hello` before `CSI c`; nothing on the screen |
| An entry in `~/.ssh/config` instead | No: a forward to `${RETRO_TERM_SOCKET}` makes every `ssh` fail where the variable is missing, also inside of `Match exec` |

### 5.2 R0

On the same day, with the smallest version of 4.1 in the app (a hidden window, everybody who asked was allowed) and a small game on **another machine**: Debian 13 in a container, with an sshd, a tmux (3.5a) and a network of its own. The code has been thrown away. Other than in a true network the way there was short, and delays and losses were made on purpose.

| Question | Result |
|---|---|
| Does it work over ssh? | Yes: without tmux, with tmux on the server, on this Mac, and on both. Without the line in `~/.tmux.conf` the game is text |
| How long does an answer take? | 2 ms without a delay, 3 to 5 ms through both tmux, and otherwise as long as the line: 108 ms at 100 ms, 311 ms at 300 ms. Scenes of 34 KB go through in one piece in 20 to 35 ms |
| Who answers first, `hello` or `CSI c`? | Without tmux always `hello`, by about 20 ms. In tmux always `CSI c` |
| The longest pause of `here`, sent every second | 1.0 s at 100 ms; 1.2 s at 300 ms with 80 ms more or less; 1.8 s at 200 ms with 5% lost; 2.4 s at 600 ms with 10% lost. So 3 and 6 seconds are right |
| The line is dead for a while | 2 s: nothing is noticed. 5, 10 and 15 s: the light goes after 6 s, and is back within a second and a half of the line. It needs the `end:gone` of 4.1: without it the client did not know that it had to begin again |
| The game is killed, or the ssh | Quiet after 3 s, given back after 6.1 to 6.2 s. What was pressed on the monitor within the 3 s stands at the prompt |
| Does a shell swallow it in another form? | No. OSC, DCS, APC and six forms of CSI, in bash, zsh and sh, here and on Debian: all of them type it |
| Can it do harm there? | As JSON, yes (4.2). As base64url nothing was run |
| Is what the player types kept apart? | Yes, letters typed between presses of the monitor's keys and in silence arrived complete and in order |
| Somebody else writes into the terminal of the player | 20 times `hello` and an `open` with a wrong secret: the light stays, the keys go on |
| Do the marks show the pane? | Yes, to the cell, as tmux says: alone, halved, divided again, zoomed, with the status line above; gone in another window. **Not when tmux on the server does not run in UTF-8** |
| Is the question seen elsewhere? | No, neither `hello` nor `open` nor a call of 34 KB, and nothing moves the cursor: Terminal.app 2.15, Ghostty 1.4.0, and on Linux kitty 0.41.1, WezTerm 20240203, Alacritty 0.15.1. The same in tmux without the option |
| iTerm2 | Not tried, read: its parser drops numbers it does not know (`VT100_NOTSUPPORT`). An OSC of more than 1 MB would be cut there and the rest shown, but nothing long is sent before `hi` |
| screen, a non-goal | Shows nothing of `hello`, but the rest of whatever is longer than its buffer. Only `hello` is ever sent there |
| Does somebody else use OSC 1979? | Nothing found, neither on the web nor in the code of Ghostty, kitty, WezTerm, Alacritty, xterm.js, iTerm2, Windows Terminal and tmux |

### 5.3 R1

On the same day, in the app as it is now, over a real ssh to `/usr/sbin/sshd` on this Mac (`e2e/remote.spec.ts`, `e2e/remote-end.spec.ts`). Without delays and losses, which R0 has tried.

| Question | Result |
|---|---|
| The game is killed while keys of the monitor are pressed and the text size changes | The last letter is typed 2.9 to 3.1 s after the kill, all is given back after 5.8 to 5.95 s. The last word of the game is up to a second old by then |
| The ssh is killed | Given back after 0.25 s, 0.8 s on a busy Mac, and always before the prompt is on the screen, 0.06 s later. In a shell without marks (dash) after 0.4 s, 2 s on a busy Mac |
| The line is dead for 10 s | Given back after 5.7 to 5.9 s, back 0.1 to 0.6 s after the line, without a question |
| 1000 `hello` in a file | On this Mac nothing is typed. Through ssh 2 to 4 answers of 45 letters stand at the prompt. No question |
| A method `$(touch x)` from a program that dies | With Enter at the prompt of bash and zsh: `command not found`, no file. The same as JSON makes the file in both, with one Enter (`stream-at-prompt.test.ts`) |
| 50 MB in one sequence without an end | At most 0.28 MB while its beginning is kept (the limit is 0.26), 0.08 MB from then on |
| A program sends as much as it can | Keys in another channel go out after 0.1 ms (p50) and 0.2 to 0.5 ms (p95). A key for that program itself ends it after 0.1 to 0.4 s |
| `input` cut at every place | 400 mixtures, 58,412 places |
| Who is in front, asked twice a second while a program has the monitor | Up to 10 ms for each `ps` |

## 6. Requirements

How each is checked: **U** unit test, **E** e2e test in the real app, **M** by hand.

### 6.1 The conversation

| ID | P | Requirement | Accepted when | |
|---|---|---|---|---|
| REMOTE-01 | P0 | The sequences of 4.1. Each `call` is carried out like a line on the socket: the same checks, errors, limits and pace | The examples in `api.md`, and each error it names, give the same answers both ways | U E |
| REMOTE-02 | P0 | Nothing without the secret | `open` and `call` with none, a wrong one, or that of another channel change nothing and are not answered. 1000 `hello` in a file: no question, no light, the terminal stays usable (NFR-09), and a game that runs keeps its light | U E |
| REMOTE-03 | P0 | `hello` is not answered while a program could not read the answer: in a terminal with echo and whole lines, with the interface turned off, or with REMOTE-13 at OFF | `cat file` in a channel types nothing | U E |
| REMOTE-04 | P0 | What we send can do no harm where it is not expected, not even when the player presses Enter: between the two that frame it only letters, digits, `-`, `_`, `:` and the one `;` behind 1979 | For every answer and event of the interface, with names and texts by chance. A program that calls a method `$(touch x)` and dies: with Enter at the prompt of bash and zsh there is no `x` | U E |
| REMOTE-05 | P0 | The terminal goes on, whatever arrives: the frame is bounded by `lineBytes`, a flood counts against the budget of the channel, and what is beyond it is dropped with `tooFast` instead of holding up the text | NFR-01 holds while a program sends as much as it can. 50 MB in one sequence without an end take no more memory than its limit | U E |
| REMOTE-06 | P0 | Calls and text stay in order | A scene that is shown between two lines of text is there when the second is, and not before the first | U |

### 6.2 The question

| ID | P | Requirement | Accepted when | |
|---|---|---|---|---|
| REMOTE-10 | P0 | Nobody works the monitor before the user has said so. The line of section 3, on the tube and on the keys 1 to 3, in every form of the monitor | Before the answer `monitor.get` is not answered, and nothing changes | U E |
| REMOTE-11 | P0 | The question takes no key from the program | All that is typed meanwhile, digits and Enter included, arrives there. Only a click, or the shortcuts of the keys, answers | U E |
| REMOTE-12 | P0 | It names the server as 4.3 finds it, or "A PROGRAM IN THIS CHANNEL". The name that the program gives itself is not shown | A program that calls itself like another server is named by its own | U E |
| REMOTE-13 | P0 | Setting `remotePrograms`: ASK (from the start), TRUSTED (only servers of the list, and nobody is asked about) or OFF. With PROGRAM INTERFACE off nobody works the monitor, near or far | A row on page 7 of the settings; each value does as stated | U E |
| REMOTE-14 | P0 | Asked once. NO, and 30 seconds without an answer, hold for as long as the program in front runs | A second `open` is refused without a line | U E |
| REMOTE-15 | P0 | Only in the channel shown, one at a time, and not while something else has the tube. Until then it waits, and the lamp of the channel calls (CALL in `PRD.md`) | The line appears when the channel is turned to | U E |
| REMOTE-16 | P0 | The user can take the monitor back: command `take-back`, in the menu and the palette | Everything held is gone at once, and the program hears `off` | U E |
| REMOTE-17 | P1 | A question that was missed can be answered later: command `allow-program`, while there is one that was refused by time | As stated | U E |
| REMOTE-18 | P0 | The line does not flash, hides no more than one row, and is read out by VoiceOver | NFR-08; a role `alertdialog` with three buttons that does not take the focus | E M |

### 6.3 Trusted servers

| ID | P | Requirement | Accepted when | |
|---|---|---|---|---|
| REMOTE-20 | P0 | Which server it is comes from the ssh in front, through `ssh -G` with its arguments, without a shell and for at most a second. Never from the program, the title or OSC 7 | Aliases, `-p`, `-l`, `user@`, `-J` and `ssh://` give the same as ssh says; text of the program changes nothing | U |
| REMOTE-21 | P0 | In doubt ALWAYS is not offered (the list in 4.3), and a stored server is not recognised | One test for each point of the list | U E |
| REMOTE-22 | P0 | ALWAYS stores user, address, port and day, in a file of its own with mode 0600, written atomically. A damaged one means that nobody is trusted | As stated; nothing else is in the file | U |
| REMOTE-23 | P0 | A trusted server is not asked about, and still needs a new secret for every connection, one that was given to this very ssh | A file with an old secret does nothing, also from a trusted server | U E |
| REMOTE-24 | P0 | When it begins the glass names the server for a moment, so that nobody wonders | `ada@harbour.example HAS THE MONITOR` | E |
| REMOTE-25 | P0 | TRUSTED SERVERS on page 7 lists them with their day, removes one or all, and says that all programs on a server are meant. Removing takes effect at once, also on what is running | As stated, by keyboard and by mouse | U E |

### 6.4 The end

| ID | P | Requirement | Accepted when | |
|---|---|---|---|---|
| REMOTE-30 | P0 | Silence as in 4.4: quiet after 3 s, given back after 6 s | With a clock from outside, to a tenth of a second | U |
| REMOTE-31 | P0 | At once with each of the reasons in 4.4 | One test for each. After the ssh was killed nothing is held when the prompt is there | U E |
| REMOTE-32 | P0 | Nothing of ours is typed into a shell | A game is killed while keys of the monitor are pressed and the text size changes: from the third second on nothing arrives, and what came before is what 4.4 allows | U E |
| REMOTE-33 | P0 | Back without a question while the same program is in front | After 10 s of silence the client hears `end:gone` with the first thing it says, opens again, and the listener gets a new monitor | U E |

### 6.5 tmux

| ID | P | Requirement | Accepted when | |
|---|---|---|---|---|
| REMOTE-40 | P0 | tmux around the game: no configuration. The client sets `allow-passthrough` for its own pane and puts it back | With an empty `tmux.conf` the light comes on. Afterwards `show -p` says what it said before, also after Ctrl+C | U E |
| REMOTE-41 | P0 | tmux around ssh: with the line in `~/.tmux.conf`. Without it the game is text | Both, with a program that has `TERM=tmux-256color` and no `TMUX` | E |
| REMOTE-42 | P0 | The light is where the pane is, and nowhere else | Splitting, resizing, moving and zooming the pane, the status line above and below: the light follows within 300 ms and never lies over another pane. Without UTF-8 on the server no scene is shown, and the rest works | U E |
| REMOTE-43 | P0 | Answers only while the pane is active | With the shell beside it active, pressing keys of the monitor types nothing there | E |
| REMOTE-44 | P0 | Another window of tmux: the scenes go at once, the rest after 6 s, and all of it comes back with the window | As stated, without a question | E |
| REMOTE-45 | P0 | tmux in tmux, one on each side | Wrapped twice, the same works | E |
| REMOTE-46 | P1 | Local programs in tmux get their place by the same marks, over the socket. The example game has light in tmux, which it does without today | SW-41 holds, but for the two cells with the marks | U E |

### 6.6 For authors

| ID | P | Requirement | Accepted when | |
|---|---|---|---|---|
| REMOTE-50 | P0 | `followMonitor` as in 4.6, with types | It finds the socket, the terminal, or nothing. `connect` writes not a byte to the terminal | U E |
| REMOTE-51 | P0 | `input` is exactly what was typed | Keys, pasted text, mouse and answers in any mixture, cut at every place: what comes out is what went in, without ours. A single Esc is not held back for more than 50 ms | U |
| REMOTE-52 | P0 | Elsewhere nothing is to be seen | In Terminal.app, iTerm2, Ghostty, kitty, WezTerm and Alacritty, with and without tmux, no letter of the question appears, and the first picture of the game comes no later than without it | M |
| REMOTE-53 | P0 | `api.md` has the conversation of 4.1 for other languages, with an example in Python in `sdk/examples/`; the recipes say `followMonitor`, and "Where the variables do not reach" is rewritten | A test keeps the names in step with the code, like the rest of `api.md` | U |
| REMOTE-54 | P0 | Slack Water uses it, so it has its radar over ssh | A watch over ssh writes the same text as one without a monitor (SW-41) | U E |

## 7. Structure

The hub of the interface does not know what carries its lines (`ApiWire` in `src/main/api/api-connection.ts`), and the parts that hold, draw and pace in the page do not know it either. So this is one more wire, not a second interface.

| Part | Where | What it does |
|---|---|---|
| Reading and writing OSC 1979 | `src/renderer/terminal/`, `src/shared/api/` | Takes the sequences out of the text, bounded; the forms of both directions stand in one shared file |
| `src/main/api/stream-wire.ts` | main | An `ApiWire` over the terminal of a channel: secrets, silence, quiet, budgets |
| `src/main/servers/` | main | Which server is in front (`ps`, `ssh -G`), and the file of those that are trusted |
| `src/renderer/remote/` | page | The question, its line and its keys; the frame in tmux from the marks and the cursor |
| Settings, commands | `src/shared/`, `src/renderer/panel/` | `remotePrograms`, the list of servers (kept by main, `trusted-servers.json`), `take-back`, `allow-program` |
| `sdk/` | client | `followMonitor`, the reader of the input, tmux |

## 8. Milestones

| | What | It is done when |
|---|---|---|
| R0, **done** | **A trial, thrown away afterwards.** The smallest version of 4.1 in the app, over a real ssh to another machine, with and without tmux on both sides; and `hello` in the terminals of REMOTE-52 | We know whether the question is invisible elsewhere, how long an answer takes, and that nothing of section 5 was an accident of one Mac. It is not seen, so its form stays. The form of the answers has changed (5.2) |
| R1, **done** | 6.1, 6.2 without REMOTE-17, 6.4, REMOTE-20, and REMOTE-50 and 51: ssh without tmux, with ONCE and NO. `remotePrograms` has ASK and OFF. `pnpm try:remote` shows it | A game on a server lights the monitor, and nothing is left when the line is cut |
| R2, **done** | 6.3: ALWAYS, and the list in the settings; TRUSTED in REMOTE-13 | A server that was answered with ALWAYS does not ask again, not after a restart either, and does when it is taken off the list |
| R3 | 6.5: tmux | |
| R4 | REMOTE-52 to 54, manual, README, the lines in section 11; then app 0.2.0 and client 0.2.0 | Somebody who does not know the code brings a small game of their own to the monitor over ssh, with `api.md` alone |

## 9. Approaches considered

| Way | For | Against |
|---|---|---|
| `retro ssh`: a command that forwards the socket | Little work. Tried on 2026-12-26 with OpenSSH and a small server | Players have to know it. OpenSSH drops the variable with the token, so the token needs a way of its own. An author with an ssh server of their own has to support forwarding |
| Every `ssh` takes the socket along | Nothing to know | Every server would get the monitor, wanted or not, before it has said what it is |
| An entry in `~/.ssh/config` for each server | No code | Breaks ssh outside of Retro-Term (section 5) |
| GMCP | Games know it | An option of telnet; ssh has none, and in a terminal nobody would read it |
| **Through the terminal, with a secret and a question** | Any server, any way there: ssh, telnet, a container. The author uses the client and nothing else | More work. Silence has to be measured, and tmux needs its own part |

That way was turned down on 2026-12-25, for good reasons: `cat` could send it, answers race the user's keys, tmux swallows it, and it would break NFR-09. What has changed is that each has an answer now: the secret and the question; `input`, which takes the answers out; `allow-passthrough` with the marks; and that nothing is stored and nothing happens by printing alone. kitty lets programs control it [in the same way](https://sw.kovidgoyal.net/kitty/rc_protocol/), and [can ask the user as well](https://sw.kovidgoyal.net/kitty/remote-control/).

## 10. Risks

| Risk | What we do about it |
|---|---|
| Some terminal shows the question as text | None of those in 5.2 does. The question is short, and everything longer is only sent after `hi` |
| Somebody else uses OSC 1979 | Nobody was found. The number stands in one place |
| Players say yes without reading | The line is short and names the server. What a yes allows is what every local program may do, and it can be taken back |
| In the first three seconds after a crash an event can still reach the shell behind the game | It has no line feed, and nothing in it that a shell would carry out if the player pressed Enter (REMOTE-04). It takes the player's hand, too: a key of the monitor, a knob, the size of the text. `hello`, `values` and all the rest are answers, and a dead game asks nothing |
| The Mac is so busy that `ps` takes more than a second | Nobody can tell who is in front, so `hello` stays without an answer and the game is text. Seen once with twice as much load as cores; starting the game again asks anew |
| A slow line: `here` comes late | 3 and 6 seconds were enough on lines worse than most (5.2), and coming back costs no question |
| A program draws something over the text that looks like the shell | It can print the same as text today, without us. Its light goes when it does |
| xterm changes how it reads long sequences | `CLAUDE.md` lists what to look at on an upgrade |
| The marks in tmux are in the way of a game | Two cells, only in tmux and only after a yes. The guide for authors says so |

## 11. Decisions made in this document

The owner decided on 2026-12-27: by itself and not by a command, servers may be trusted, and tmux has to work. The rest was decided here. Change it by editing this file.

- **OSC**, not DCS or APC: it is what terminals skip most reliably when they do not know it. 1979 is the year of the monitor.
- **Answers in base64url**, though it is a third longer and nobody can read it in a log. R0 has shown that JSON at a prompt can be run.
- **tmux on both sides is P0** and no longer P1: it worked in R0 at once, and costs one question to tmux.
- **The question is asked on the tube and on the keys, not in a dialog of macOS.** The monitor may be asked in the middle of a game, and the keys are what it is about. It takes no key of the keyboard, because whoever types on must not have said yes.
- **The name of the program is not shown.** It is whatever the program says, and a false name in a question is worse than none.
- **A server is trusted, not a game**, because the server is what ssh can prove.
- **The key of the host is not stored.** ssh compares it before it lets anybody in, and warns when it has changed. A second copy would only be another thing that can be wrong.
- **ALWAYS is not offered in tmux on this Mac.** tmux could be asked which pane runs which ssh, but the answer would be a guess when two of them talk at once.
- **Three values and not two** for `remotePrograms`. Whoever does not want to be asked may still have a server that they trust.
- **`keep` does not exist here.** It would hold something for a shell that is on another machine.
- **`connect` does not change.** Programs that use version 0.1.0 of the client must not begin to write to the terminal.
- **`retro` stays local.** On a server there is no such command, and a script has no place to read the answer.

**Decided while R1 was built:**

- **Text waits for a call.** The parser stands still at `hello`, and at a call of a program that has the monitor, until main is through with it: about a millisecond. So calls and text stay in order (REMOTE-06), and `hi` comes before the answer to `CSI c`. Never longer than a second. What is beyond the budget does not wait, it is dropped with `tooFast`.
- **`hello` is answered three times at once, and then once a second** in each channel. The client asks again when it knows that this is Retro-Term. That keeps what `cat` can cause at a few letters.
- **`hello` needs a program in front**, not only a terminal that gives single keys: the prompt of a shell gives them, too, and would get the answer when `cat` is done before we have looked.
- **Which program is in front** is found with `ps`: its number and its start. An ssh counts for itself, also in a script, so a yes for one server is none for the next. A script counts as a whole, and not each `sleep` in it. In tmux on this Mac there is nobody in front, and neither where two ssh run side by side, as in a script with a tunnel: nobody can say which of them is asking.
- **Looked at twice a second** while a program asks or has the monitor. Marks of a shell are faster, also those of a shell on the server.
- **A yes stays with its program** when that is stopped with Ctrl+Z, when its channel is closed and comes back, and after a reset: the light goes, and the client gets it back without a question.
- **`end:gone` also after these**, not only after silence. It is only said while a program is in front that reads keys.
- **An answer of the user to a program that has been silent for three seconds** is kept and not said, for a shell may be there. Should the program come back, it hears `end:gone`, asks again, and the answer is known. The same with taking back and with OFF.
- **Answers wait here and not in the terminal.** A terminal of macOS takes 1 KB at a time, and the keys of the player come behind whatever stands there already. So no more than 16 KB are on their way, the rest follows as the program reads, and beyond `unreadBytes` it is let go, as on a socket.
- **Taking the monitor back is a no** for as long as the program in front runs. Otherwise a program could ask again at once. It concerns programs that came through the terminal; one on this Mac ends with Ctrl+C.
- **30 seconds count only while the line is to be seen.** A program that withdraws its question and asks again has had its answer after three times.
- **No answer counts in the first half second** of a line, so that nobody says yes with a key that was meant for something else. From one line to the next it takes a second.
- **The line stands in the first row**, or in the last when the cursor is in the first, and stays there. The words of the answers can be clicked. In the forms without keys the drawer does not come out for it, since it would hide more than one row.
- **A wrong name is worse than none.** `ps` shows arguments as one text, so whatever could have had a space gives "A PROGRAM IN THIS CHANNEL": options with commands in them, a relative `-F`, and a path before a command unless there is such a file. The port is shown when it is not 22, and letters beyond ASCII as `?`.
- **`ssh -G` is run from fixed places** (macOS, Homebrew) and never from the path that the arguments name.
- **OFF ends what runs** with `end:off`, and so does PROGRAM INTERFACE. The row is dimmed while the interface is off, and keeps its value.
- **A program in tmux is refused** even if it asks. The client does not ask there until R3.
- **The client**: when the socket leads nowhere, or refuses the token, it asks through the terminal; when Retro-Term is only busy it tries the socket again. A monitor that the program closes itself is not replaced, and the listener hears nothing of that. `input` holds an Esc for 50 ms and longer beginnings for a second; after the conversation it goes on for 10 s, for late answers. Where an answer lies between two keys they come as two pieces, or Esc and a letter would read as Alt. The keyboard is left alone until it is raw, so a program that only prints can end; when it is gone, so is the monitor.

**Decided while R2 was built:**

- **Trust is looked up, never remembered.** What the user has said about one ssh, ONCE or NO, is kept with that ssh. That its server is trusted stands in the list alone, and is asked there at every `open` and at every change of the list. So nothing is left of a server that was taken off.
- **A no goes before the list.** NO and Take Monitor Back count for this ssh as long as it runs, also when its server is trusted, and leave the list alone. The next ssh is let in.
- **In doubt means: not a word less than sure.** 4.3 has the whole list. It costs ALWAYS for those who share connections (`ControlPath`), rename hosts (`HostKeyAlias`, `CanonicalizeHostname`) or take new keys unseen (`accept-new`). They can still say ONCE, each time, and `ssh -S none` does without a shared connection.
- **`NoHostAuthenticationForLocalhost` counts for every address**, not only for `localhost`: a name can lead to this Mac, and nobody looks that up.
- **Which server it is, is looked up once for each ssh**, at the first question or light; again only when nobody could tell in time. It stays where it is, whatever its configuration says later. A configuration that was changed since that ssh began is a doubt. What nobody sees is a file of it that has been deleted since.
- **An answer that was not on offer is a no.** When the page says ALWAYS to a question that main has asked without it, nothing is stored, and the program is refused.
- **ALWAYS counts for the server at once**: also when the game has fallen silent meanwhile, and for the same question in another channel.
- **TRUSTED ends what ONCE has begun**, and withdraws a question that waits. Back at ASK, whoever had it once has to ask again.
- **Taking a server off the list ends every light of that server**, also one that was given with ONCE: nothing that is still alight should have to be explained. The next game asks, in the same ssh as well.
- **Taking off cannot be undone** with U. Main alone says who is trusted, and only after an answer of the user to a question; an undo would be a second way there, open to the page. Therefore the settings ask before a server goes.
- **FACTORY SETTINGS empties the list.** As it left the factory the monitor trusts nobody, and REMOTE PROGRAMS goes back to ASK, which would let in all servers of the list without a word. The question says how many go, and the message that U does not bring them back.
- **The file is written at once**, not 0.3 s later like the settings, so that a server that was taken off is not back after a crash. If the disk does not take the shorter list, the whole file is removed: then nobody is trusted.
- **One wrong entry makes the whole file wrong**, and so does anything in it that we would not have written. A file that is not even JSON is kept beside it as `*.damaged`.
- **HAS THE MONITOR stands once for each ssh**, four seconds, as soon as its channel can be seen, also when the line was cut before that. Not when the line comes back, not for the next game in the same ssh, and not after a question, where the user has just read the name. In a narrow tube it takes two lines.
- **In a narrow tube the answers give way to the name**: first their blanks, then their numbers. In 29 columns, the fewest there are, 13 letters of the end of the name are left; VoiceOver reads all of it.
- **The question shows letters beyond ASCII as `?`, the list by their number** (`\u{17c}`), so that no two servers look alike there. What is compared is neither.
- **An ssh behind `sudo` has no name any more**, and none that shares its terminal with another program. A wrong name is worse than none (REMOTE-12).
- **macOS is asked how ssh was started, and not only `ps`** (`native/started-as.m`). It is the only way to know the arguments beyond doubt, and it tells which ssh runs and when it began, to the microsecond. The addon gives out the arguments and never the environment. A copy that was built without it asks as in R1 and trusts nobody.
- **A secret belongs to the program that was in front when it was given out**, for a minute at most and only until a command ends. In R1 one that was left over could at worst lead to a question. Now it would open the monitor: a program on one server could have kept it, and a file on the next, trusted one could say it.
- **A file that cannot be removed is emptied**: in a folder that takes no changes a server that was taken off would be back after a restart. Where not even that works, nothing of this app can be stored, and the log says so.

What changes elsewhere when it is built: the decision "a socket, not escape sequences" in section 10 of `PRD.md` and NFR-09 get a sentence that leads here; `api.md` loses "There is no way for remote programs yet" and "That is why there are none"; the README loses its line about ssh under "Good to know"; section 9 of `PRD-slack-water.md` has the wish fulfilled, and that no light comes in tmux changes with REMOTE-46.

## 12. Checks by hand

REMOTE-18 with VoiceOver, with three answers now, REMOTE-24 and the list of REMOTE-25 as well, REMOTE-52 in each terminal (in iTerm2 for the first time), and once a whole watch of Slack Water on a server far away: with a Mac that sleeps and wakes in between, with Wi-Fi turned off for five and for twenty seconds, and in tmux on either side.
