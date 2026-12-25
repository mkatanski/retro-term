# retro, the monitor from the command line; docs/api.md. For zsh and bash (from 3.2), like imgcat.sh, and in the
# folder of commands also a program of its own, because a script knows nothing of the functions of its shell.
#
# Inside it is a program for /bin/zsh, which every Mac has and which can speak to a socket by itself. So nothing the
# user has set or defined matters to it. There can be no single quote in it, not even in a comment. The token stays
# in the environment: arguments can be seen by everybody on the machine.

_retro_term_retro() {
  /bin/zsh -fc '
setopt extended_glob
# Bytes, whatever the language: neither a quote nor a backslash is ever a part of a letter in UTF-8.
LC_ALL=C
trap "" PIPE

usage() {
  print -r -- "usage: retro osd LABEL [VALUE]      write on the glass; 0 to 100 is drawn as a bar
       retro effect NAME            glitch, flash, roll, degauss
       retro sound NAME             click, relay, bell, chime, thump, ping
       retro set NAME=VALUE ...     phosphor=green brightness=0.4 load=0.9 ...; NAME= gives it back
       retro lamps NAME=VALUE ...   activity=1 fault=0.5; NAME= gives it back
       retro idle on|off            the screen for when nobody is there
       retro remove [SCENE]         takes one scene away, or all
       retro release                gives everything back
       retro get                    the state of the monitor, as JSON
       retro call METHOD [JSON]     any call of the interface; - reads the JSON from the input
What is set stays until it is released or the shell ends. All of it: docs/api.md"
}
fail() { print -ru2 -- "retro: $1"; exit 1 }
misused() { print -ru2 -- "retro: $1"; usage >&2; exit 1 }

# Each of these leaves JSON in REPLY.
text() {
  REPLY=${1//(#m)[\"\\]/\\$MATCH}
  REPLY=\"${REPLY//[[:cntrl:]]/ }\"
}
value() {
  case $1 in
    ("") REPLY=null ;;
    (true|false|null|(-|)(0|[1-9][0-9]#)(.[0-9]##|)) REPLY=$1 ;;
    (.[0-9]##) REPLY=0$1 ;;
    (*) text "$1" ;;
  esac
}
pairs() {
  local pair name members=
  for pair in "$@"; do
    [[ $pair == ?*=* ]] || misused "$pair is not NAME=VALUE"
    text "${pair%%=*}"
    name=$REPLY
    value "${pair#*=}"
    members+=",$name:$REPLY"
  done
  REPLY="{${members#,}}"
}

command=${1-}
(( $# )) && shift
case $command in
  (osd)
    (( $# == 1 || $# == 2 )) || misused "osd takes a label and perhaps a value"
    text "$1"
    params="{\"label\":$REPLY"
    if (( $# == 2 )); then
      value "$2"
      # Of the numbers only those that make a bar are numbers here.
      if [[ $REPLY != [0-9.]## ]] || (( REPLY > 100 )); then text "$2"; fi
      params+=",\"value\":$REPLY"
    fi
    method=osd.show params+="}" ;;
  (effect|sound)
    (( $# == 1 )) || misused "$command takes one name"
    text "$1"
    method=$command.play params="{\"name\":$REPLY}" ;;
  (set|lamps)
    (( $# )) || misused "$command takes at least one NAME=VALUE"
    pairs "$@"
    method=monitor.set params=$REPLY
    [[ $command == lamps ]] && method=lamps.set ;;
  (idle)
    [[ $# == 1 && $1 == (on|off) ]] || misused "idle takes on or off"
    method=idle.set params="{\"on\":${${1/on/true}/off/false}}" ;;
  (remove)
    (( $# <= 1 )) || misused "remove takes at most one scene"
    method=scene.remove params="{}"
    if (( $# )); then text "$1"; params="{\"id\":$REPLY}"; fi ;;
  (release|get)
    (( $# == 0 )) || misused "$command takes nothing"
    method=${command/get/monitor.get} params="{}" ;;
  (call)
    (( $# == 1 || $# == 2 )) || misused "call takes a method and perhaps JSON"
    method=$1 params=${2-"{}"}
    [[ $params == - ]] && params=$(</dev/stdin)
    # A line end can only stand between the parts of JSON, where a space does as well.
    params=${params//[[:cntrl:]]/ } ;;
  (help|-h|--help) usage; exit 0 ;;
  ("") usage >&2; exit 1 ;;
  (*) misused "there is no command $command" ;;
esac

[[ -n ${RETRO_TERM_SOCKET-} && -n ${RETRO_TERM_TOKEN-} ]] || fail "this shell does not run in Retro-Term"
zmodload zsh/net/socket
zsocket "$RETRO_TERM_SOCKET" 2>/dev/null || fail "the monitor does not listen. Programs may be turned off in its settings"
wire=$REPLY
text "$RETRO_TERM_TOKEN"
hello="{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"hello\",\"params\":{\"token\":$REPLY,\"name\":\"retro\",\"keep\":true}}"
text "$method"
print -rlu $wire -- "$hello" "{\"jsonrpc\":\"2.0\",\"id\":2,\"method\":$REPLY,\"params\":$params}" 2>/dev/null

while IFS= read -r -t 15 -u $wire line; do
  case $line in
    # Events have no id.
    ("{\"jsonrpc\":\"2.0\",\"id\":"*",\"error\":"*)
      line=${${line#*\"message\":\"}%\"\}\}}
      fail "${line//(#b)\\([\"\\])/$match[1]}" ;;
    ("{\"jsonrpc\":\"2.0\",\"id\":2,\"result\":"*)
      line=${${line#*\"result\":}%\}}
      [[ $command == (get|call) && $line != null ]] && print -r -- "$line"
      exit 0 ;;
  esac
done
fail "the monitor has hung up"
' retro "$@"
}
