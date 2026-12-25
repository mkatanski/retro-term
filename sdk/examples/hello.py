#!/usr/bin/env python3
"""The protocol without a library: a JSON message a line, there and back. docs/api.md explains the rest."""
import json
import os
import socket
import sys

if "RETRO_TERM_SOCKET" not in os.environ:
    sys.exit("hello: this program does not run in Retro-Term")

wire = socket.socket(socket.AF_UNIX)
wire.connect(os.environ["RETRO_TERM_SOCKET"])
lines = wire.makefile("rw", encoding="utf-8", newline="\n")
last_id = 0


def call(method, **params):
    """Sends a call and waits for its answer. Events, which have no id, may come in between."""
    global last_id
    last_id += 1
    print(json.dumps({"jsonrpc": "2.0", "id": last_id, "method": method, "params": params}), file=lines, flush=True)
    for line in lines:
        message = json.loads(line)
        if message.get("id") == last_id:
            if "error" in message:
                sys.exit(f"hello: {message['error']['message']}")
            return message["result"]
    sys.exit("hello: the monitor has hung up")


state = call("hello", token=os.environ["RETRO_TERM_TOKEN"], name="hello.py")
call("effect.play", name="glitch")
call("osd.show", label="ACCESS GRANTED")
# In the upper right corner, in units of its own: 100 wide and 60 high.
call("scene.show", id="frame", area={"col": -43, "row": 1, "cols": 41, "rows": 9}, view=[100, 60], opaque=True, elements=[
    {"type": "rect", "at": [2, 2], "size": [96, 56]},
    {"type": "circle", "center": [50, 30], "radius": 24, "fill": 0.2},
    {"type": "arc", "center": [50, 30], "radius": 26.5, "from": 0, "to": 90, "width": 3, "spin": 60},
    {"type": "text", "at": [50, 30], "text": "HELLO FROM PYTHON", "align": "center", "tone": "bright"},
])
input(f"Channel {state['channel']}, {state['cols']} x {state['rows']}. Return ends it.\n")
