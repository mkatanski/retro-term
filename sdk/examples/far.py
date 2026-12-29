#!/usr/bin/env python3
"""The monitor through the terminal, without a library: for a game on a server that is played over ssh, also in tmux.

Start it on another machine, or in Retro-Term itself. docs/api.md explains each step ("Through the terminal"). The class is
made to be copied: it needs Python 3.8 and nothing else, and in every other terminal it leaves the game alone. MIT.
"""
import base64
import codecs
import hashlib
import json
import os
import re
import secrets
import select
import signal
import subprocess
import sys
import termios
import time
import tty

# What the monitor says, and what may be the beginning of it. Its answers come where the player types.
SAID = re.compile(rb"\x1b\]1979;([\w:;-]*)\x1b\\")
BEGINNING = re.compile(rb"\x1b(?:\](?:1(?:9(?:7(?:9(?:;[\w:;-]*\x1b?)?)?)?)?)?)?\Z")
# What is typed, one by one: news of the terminal itself, plain keys, and all else, which may be an order to tmux.
TYPED = re.compile(
    r"(?P<nothing>\x1b\[20[01]~|\x1b\[[?>=][\d;]*(?:[cu]|\$y)|\x1b\[[IO]|\x1b\[[\d;]*[Rnt]|\x1b[\]P_][^\x07\x1b]*(?:\x07|\x1b\\))"
    r"|\x1b\[<(?P<button>\d+);\d+;\d+(?P<way>[Mm])"
    r"|(?P<key>\x1b[\[O][A-D]|[\r\t\x7f]|[^\x00-\x1f\x7f-\x9f])"
    r"|\x1b\[[0-?]*[ -/]*[@-~]|\x1bO[^\x1b]|\x1b[^\x1b\[\]PO_]|.", re.DOTALL)
SIGNS = "\u0305\u030d\u030e\u0310\u0312\u033d\u033e\u033f\u0346\u034a\u034b\u034c\u0350\u0351\u0352\u0357"


def digest(text):
    return hashlib.sha256(text.encode()).hexdigest()[:32]


def write(text):
    data = text.encode()
    while data:
        data = data[os.write(1, data):]


def is_tmux(term):
    return term.startswith(("tmux", "screen"))


class Tmux:
    """What lies between the game and the terminal: nothing, a tmux here, one on the side of the player, or both."""

    def __init__(self):
        self.is_stuck = False
        term = os.environ.get("TERM", "")
        self.pane = os.environ.get("TMUX_PANE") if os.environ.get("TMUX") else None
        around = self.ask("display-message", "-p", "#{client_termname}") if self.pane else term
        self.is_far = is_tmux(around)
        self.layers = int(self.pane is not None) + int(self.is_far)
        # GNU screen would show what is meant for tmux.
        self.is_screen = "STY" in os.environ and around.startswith("screen")
        self.has_marks = not self.pane or self.ask("display-message", "-p", "#{client_utf8}") != "0"
        self.before = None

    def ask(self, command, *options):
        if self.is_stuck:
            return ""
        try:
            done = subprocess.run(["tmux", command, "-t", self.pane, *options], stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, timeout=3)
            return done.stdout.decode().strip()
        except (OSError, subprocess.TimeoutExpired):
            # Nobody knows anything then, and the game waits for a key. It is not held up a second time.
            self.is_stuck = True
            return ""

    def is_active(self):
        """Whether the game gets what is typed; None when only a key of the player can tell."""
        here = self.ask("display-message", "-p", "#{?session_attached,#{pane_active}#{window_active},00}") if self.pane else ""
        return False if here not in ("", "11") else None if self.is_far or here == "" else True

    def let_through(self):
        if self.pane and self.before is None and self.ask("show-options", "-Apqv", "allow-passthrough") == "off":
            self.before = self.ask("show-options", "-pqv", "allow-passthrough")
            self.ask("set-option", "-p", "allow-passthrough", "on")

    def put_back(self):
        if self.before is not None:
            self.is_stuck = False  # this is worth another try
            self.ask("set-option", *(["-p", "allow-passthrough", self.before] if self.before else ["-pu", "allow-passthrough"]))
        self.before = None

    def wrap(self, text):
        for _ in range(self.layers):
            text = "\x1bPtmux;" + text.replace("\x1b", "\x1b\x1b") + "\x1b\\"
        return text


class FarMonitor:
    """Asks for the monitor, and works it once the player has said yes. `heard(method, params)` gets its events, `light` when it
    is there, and `dark` when it has gone. Give `read` all that comes from the keyboard, and call `tick` ten times a second."""

    def __init__(self, name, heard):
        self.name, self.heard = name, heard
        self.key = secrets.token_hex(16)
        self.seal = digest(self.key)
        self.secret = None  # from `open` on
        self.is_lit = False
        self.part = None  # of the screen, in tmux
        self.tmux = Tmux()
        self.is_over = self.tmux.is_screen
        self.held, self.held_at = b"", 0.0
        self.given = 0  # so many bytes of that have been given to the game already
        self.here_at = 0.0
        self.marked = None  # the last cell, while the marks stand there
        self.letters = codecs.getincrementaldecoder("utf-8")("replace")
        self.tries, self.ask_at = 0, 0.0
        self.is_known = False  # it has answered before, so it is worth asking again
        self.waits_for_key = False
        self.waiting = set()  # calls without an answer
        self.heard_at, self.proof_at = 0.0, None

    # --- What we say

    def say(self, words):
        write(self.tmux.wrap(f"\x1b]1979;{words}\x1b\\"))

    def hello(self):
        self.tries += 1
        # On a slow line the answer takes a while, and a busy Mac has to look who is asking. In tmux words get lost, so there we ask again.
        is_repeated = self.is_known or self.tmux.layers
        self.ask_at = time.monotonic() + (1.5 if is_repeated else 5)
        if self.tries > (5 if is_repeated else 1):
            self.is_over = True
            self.tmux.put_back()
            return
        if self.tmux.layers:
            self.tmux.let_through()
            self.say(f"hello;1;{self.seal};tmux")
        else:
            self.say(f"hello;1;{self.seal}")

    def open(self, given):
        self.secret = digest(self.key + given)
        self.is_known = True
        self.waiting.clear()
        self.proof_at = None
        self.calls = self.keys = self.orders = 0
        self.is_order_open = self.has_news = False
        self.receipt = "0"
        self.part = self.new_part() if self.tmux.layers else None
        self.opening = f"open;{self.secret};{self.key};{self.json({'name': self.name, 'protocol': 2, 'part': self.part})}"
        self.say(self.opening)
        self.here_at = time.monotonic()

    def here(self):
        self.has_news = False
        self.here_at = time.monotonic()
        self.say(f"here;{self.secret};{self.calls};{self.keys};{self.orders};{self.receipt}")

    def call(self, method, **params):
        """Any call of docs/api.md. Without a monitor nothing happens."""
        if self.is_lit:
            self.calls += 1
            message = {"jsonrpc": "2.0", "id": self.calls, "method": method, "params": params}
            self.waiting.add(self.calls)
            self.say(f"call;{self.secret};{self.calls};{self.json(message)}")

    def bye(self):
        """Call it before the game leaves the alternate screen, for tmux drops what comes right behind that. It waits for the
        answers that are still to come, two seconds at most, or they would stand at the prompt of the shell."""
        until = time.monotonic() + 2
        try:
            while self.is_lit and self.waiting and time.monotonic() < until:
                if select.select([0], [], [], 0.1)[0]:
                    data = os.read(0, 4096)
                    if not data:
                        break
                    self.read(data)
        finally:
            # Also when `heard` has failed.
            try:
                self.leave()
            finally:
                self.tmux.put_back()

    def leave(self):
        if self.secret is not None:
            self.say(f"bye;{self.secret}")
        if self.marked:
            write(f"\x1b7\x1b[0m\x1b[1;1H \x1b[{self.marked[0]};{self.marked[1]}H \x1b8")
        if self.tmux.layers:
            time.sleep(0.1)
        self.secret, self.marked, self.is_lit, self.is_over = None, None, False, True

    @staticmethod
    def json(value):
        # In ASCII: other characters could end the sequence.
        return json.dumps(value).replace("\x7f", "\\u007f")

    # --- What comes from the keyboard

    def read(self, data):
        """Gives what the player has typed."""
        self.held += data
        typed = b""
        while True:
            said = SAID.search(self.held)
            if said is None:
                break
            typed += self.held[self.given:said.start()]
            self.held, self.given = self.held[said.end():], 0
            self.hear(said.group(1).decode())
        beginning = BEGINNING.search(self.held)
        rest = beginning.start() if beginning else len(self.held)
        typed += self.held[self.given:rest]
        self.held, self.given = self.held[rest:], max(0, self.given - rest)
        self.held_at = time.monotonic()
        self.count(typed)
        return typed

    def hear(self, words):
        kind, tag, *rest = [*words.replace("hi:1:", "hi:", 1).split(":"), "", ""]
        if tag != self.seal[:8]:
            return
        self.heard_at, self.proof_at = time.monotonic(), None
        if kind == "hi" and self.secret is None and self.tries and not self.is_over:
            if re.fullmatch(r"[0-9a-f]{32}", rest[0]):
                self.open(rest[0])
        elif kind == "end" and self.secret is not None:
            self.lose()
            # `gone`: the line was dead for a while. Everything else is a no.
            if rest[0] == "gone":
                self.hello()
            else:
                self.is_over = True
                self.tmux.put_back()
        elif kind == "say" and self.secret is not None:
            try:
                message = json.loads(base64.urlsafe_b64decode(rest[1] + "=" * (-len(rest[1]) % 4)))
            except (ValueError, RecursionError):
                return
            if not isinstance(message, dict):
                return
            self.receipt = rest[0]
            if isinstance(message.get("id"), int):
                self.waiting.discard(message["id"])
            if message.get("method") == "waiting":
                self.here()
            elif message.get("id") == "open":
                if "result" in message and not self.is_lit:
                    self.is_lit, self.tries = True, 0
                    self.heard("light", message["result"])
            elif "error" in message:
                self.heard("error", message["error"])
            elif "method" in message:
                self.heard(message["method"], message.get("params", {}))

    def lose(self):
        was_lit, self.secret, self.is_lit, self.tries = self.is_lit, None, False, 0
        if was_lit:
            self.heard("dark", {})

    def count(self, typed):
        """In tmux the monitor has to know that what is typed gets to the game, and not to another pane."""
        if not self.tmux.layers or not typed:
            return
        is_key = False
        for one in TYPED.finditer(self.letters.decode(typed)):
            if one.group("nothing"):
                continue
            is_key, button = one.group("key") is not None, int(one.group("button") or -1)
            if button >= 35 and button < 64 and button & 3 == 3:
                continue  # the mouse only moves
            if self.secret is not None:
                if is_key and not self.is_order_open:
                    self.keys += 1
                else:
                    self.orders += 1
                # What comes behind an order may belong to it. Of the mouse only the right button takes something along.
                self.is_order_open = not is_key if button < 0 else one.group("way") == "M" and button < 32 and button & 3 == 2
        if self.secret is not None:
            self.has_news = True
            # The player may sit at another terminal by now, which knows nothing of us. Whoever has the light answers this.
            if is_key and self.is_lit and self.proof_at is None and time.monotonic() - self.heard_at > 10:
                self.call("monitor.get")
                self.proof_at = time.monotonic() + 5
        elif is_key and self.waits_for_key and not self.is_over:
            self.waits_for_key = False
            self.hello()

    def tick(self):
        """Gives keys that looked like the beginning of an answer and were none, such as Esc."""
        now = time.monotonic()
        if self.proof_at is not None and now >= self.proof_at:
            self.proof_at = None
            self.lose()
        if self.secret is not None:
            # Once a second, and sooner when something was typed, but not for each letter.
            if now - self.here_at >= (0.2 if self.has_news and self.is_lit else 1):
                # In tmux `open` itself may have got lost.
                if self.tmux.layers and not self.is_lit:
                    self.say(self.opening)
                    self.here_at = now
                else:
                    self.here()
        elif not self.is_over and not self.waits_for_key and now >= self.ask_at:
            active = self.tmux.is_active() if self.tmux.layers else True
            if active:
                self.hello()
            else:
                self.waits_for_key = True
        # It is still remembered: should the rest of an answer come after all, only this beginning has got to the game.
        if len(self.held) <= self.given or now - self.held_at < (0.05 if len(self.held) < 3 else 1) or self.held.startswith(b"\x1b]1979;"):
            return b""
        typed, self.given = self.held[self.given:], len(self.held)
        self.count(typed)
        return typed

    # --- The part of the screen in tmux

    def new_part(self):
        size = os.get_terminal_size()
        return {"marks": secrets.token_hex(8), "cols": size.columns, "rows": size.lines}

    def marks(self):
        """Put this behind each page that the game writes: the two marks show the monitor where the page is."""
        if self.part is None or not self.is_lit or not self.tmux.has_marks:
            return ""
        size = os.get_terminal_size()
        if (size.columns, size.lines) != (self.part["cols"], self.part["rows"]):
            self.part = self.new_part()
            self.call("part.set", **self.part)
        self.marked = (size.lines, size.columns)
        first, last = (("\U0010eeed" + "".join(SIGNS[int(digit, 16)] for digit in half)) for half in (self.part["marks"][:8], self.part["marks"][8:]))
        return f"\x1b7\x1b[0;8m\x1b[1;1H{first}\x1b[{self.part['rows']};{self.part['cols']}H{last}\x1b8"


# --- The game: a lighthouse in text, and a light of its own where there is a monitor

def main():
    if not (os.isatty(0) and os.isatty(1)):
        sys.exit("far: it needs a terminal")
    state = {"note": "NO MONITOR YET", "typed": "", "spin": 60}

    def draw():
        lines = ["", "  THE LIGHTHOUSE IS FAR AWAY", "", f"  ITS LIGHT TURNS {'RIGHT' if state['spin'] > 0 else 'LEFT'}", f"  {state['note']}", f"  YOU TYPED: {state['typed'][-30:]}", "", "  Q ENDS IT"]
        write("\x1b[2J" + "".join(f"\x1b[{row};1H{line}" for row, line in enumerate(lines, 1)) + monitor.marks())

    def shine():
        monitor.call("scene.show", id="far", area={"col": -34, "row": 1, "cols": 32, "rows": 12}, view=[100, 80], elements=[
            {"type": "circle", "center": [50, 40], "radius": 30},
            {"type": "line", "id": "beam", "points": [[50, 12], [50, 68]], "width": 4, "spin": state["spin"]},
            {"type": "text", "at": [50, 76], "text": "HELLO FROM FAR AWAY", "align": "center"}])

    def heard(what, about):
        if what == "light":
            state["note"] = f"THE MONITOR IS YOURS, CHANNEL {about['channel']}"
            monitor.call("monitor.set", phosphor="green")
            monitor.call("keys.set", **{"1": {"legend": "TURN", "light": 1}})
            shine()
        elif what == "dark":
            state["note"] = "THE MONITOR HAS GONE"
        elif what == "error":
            state["note"] = f"ERROR: {about['message']}"
        elif what == "key" and about == {"key": 1, "action": "press"}:
            state["spin"] = -state["spin"]
            shine()
        draw()

    before = termios.tcgetattr(0)
    monitor = FarMonitor("lighthouse", heard)
    size = None
    ends = (signal.SIGTERM, signal.SIGHUP, signal.SIGQUIT, signal.SIGINT)

    def leave(*_):
        # Whatever comes now, the player gets the terminal back.
        for end in ends:
            signal.signal(end, signal.SIG_IGN)
        sys.exit(1)

    for end in ends:
        signal.signal(end, leave)
    try:
        tty.setraw(0)
        write("\x1b[?1049h\x1b[?25l")
        while True:
            if size != os.get_terminal_size():
                size = os.get_terminal_size()
                draw()
            typed = monitor.tick()
            if select.select([0], [], [], 0.1)[0]:
                data = os.read(0, 4096)
                if not data:
                    break
                typed += monitor.read(data)
            if b"q" in typed or b"\x03" in typed:
                break
            if typed:
                state["typed"] += re.sub(r"[^ -~]", ".", typed.decode("utf-8", "replace"))
                draw()
    finally:
        for end in ends:
            signal.signal(end, signal.SIG_IGN)
        try:
            monitor.bye()
        finally:
            write("\x1b[?25h\x1b[?1049l")
            termios.tcsetattr(0, termios.TCSAFLUSH, before)


if __name__ == "__main__":
    main()
