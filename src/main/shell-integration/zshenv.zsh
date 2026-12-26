# Retro-Term starts zsh with ZDOTDIR pointing here. This file puts the user's ZDOTDIR back, adds hooks
# that report commands with OSC 133, and reads the user's own .zshenv. zsh then finds .zprofile, .zshrc
# and .zlogin by itself, exactly as without us.
#
#   A  prompt starts    B  prompt ends    C  command starts    D;n  command ended with exit code n
#
# B says as well that a click may move the cursor (INPUT-16): the terminal then sends CSI 1337 ; 0 or 1 ; n ~ for n
# characters to the left or to the right.
#
# With each prompt it also tells the working directory (OSC 7).

if (( ${+RETRO_TERM_ZDOTDIR} )); then
  export ZDOTDIR=$RETRO_TERM_ZDOTDIR
  unset RETRO_TERM_ZDOTDIR
else
  unset ZDOTDIR
fi

# The hooks are defined before any file of the user is read, so no alias of theirs can change them.
if [[ -o interactive ]]; then
  typeset -g _retro_term_running= _retro_term_first_prompt=1 _retro_term_folder= _retro_term_address=file:///

  # Each argument is one OSC.
  _retro_term_send() {
    { builtin printf '\e]%s\a' "$@" >$TTY } 2>/dev/null
  }

  # The working directory as an address. It names no host, because this file only ever runs on the machine of the
  # terminal. Nothing is started for it, and it is made anew only when the directory has changed.
  _retro_term_update_address() {
    [[ $PWD != "$_retro_term_folder" ]] || return 0
    # Byte by byte, not letter by letter.
    builtin emulate -L zsh -o extended_glob -o no_multibyte
    local MATCH MBEGIN MEND
    _retro_term_folder=$PWD
    _retro_term_address=file://${PWD//(#m)[^A-Za-z0-9\/._~-]/%${(l:2::0:)$(( [##16] #MATCH & 255 ))}}
  }

  # Each hook puts the other one back: a .zshrc may have replaced either list as a whole.
  _retro_term_preexec() {
    builtin emulate -L zsh
    _retro_term_running=1
    _retro_term_send '133;C'
    (( $precmd_functions[(I)_retro_term_precmd] )) || precmd_functions=(_retro_term_precmd $precmd_functions)
  }

  _retro_term_precmd() {
    local code=$?
    builtin emulate -L zsh
    if [[ -n $_retro_term_running ]]; then
      _retro_term_running=
      _retro_term_send "133;D;$code"
    fi
    _retro_term_update_address
    _retro_term_send "7;$_retro_term_address" '133;A'
    (( $preexec_functions[(I)_retro_term_preexec] )) || preexec_functions+=(_retro_term_preexec)
    if [[ -n $_retro_term_first_prompt ]]; then
      _retro_term_first_prompt=
      # Only now: the user's own zle-line-init exists and is kept.
      builtin autoload -Uz +X add-zle-hook-widget 2>/dev/null && add-zle-hook-widget line-init _retro_term_line_init
      builtin zle -N _retro_term_move_cursor 2>/dev/null
      _retro_term_name_commands
    fi
  }

  # The commands that Retro-Term brings get their short names, unless the user has something of that name.
  _retro_term_name_commands() {
    builtin emulate -L zsh -o no_aliases
    local name
    for name in $_retro_term_commands; do
      if builtin whence $name >/dev/null; then
        builtin unfunction _retro_term_$name _retro_term_${name}_usage 2>/dev/null
      else
        builtin eval "function $name { _retro_term_$name \"\$@\" }"
      fi
    done
    builtin unset _retro_term_commands
    builtin unfunction _retro_term_name_commands
  }

  _retro_term_line_init() {
    [[ $CONTEXT == start ]] || return 0
    builtin emulate -L zsh
    # With each line, because whoever chooses another keymap leaves the binding behind.
    if builtin bindkey '\e[1337;' _retro_term_move_cursor && builtin bindkey -M vicmd '\e[1337;' _retro_term_move_cursor; then
      _retro_term_send '133;B;retro_term_move=1'
    else
      _retro_term_send '133;B'
    fi 2>/dev/null
    return 0
  }

  # zsh keeps the cursor within the command, and nothing that is only suggested becomes a part of it. The name begins
  # with "_", which keeps plugins from wrapping it.
  _retro_term_move_cursor() {
    builtin emulate -L zsh
    local key text=
    while builtin read -k 1 key && [[ $key == [0-9\;] ]]; do text+=$key; done
    [[ $text == <->\;<-> ]] || return 0
    (( CURSOR += ${text%%;*} ? ${text##*;} : -${text##*;} ))
  }

  precmd_functions+=(_retro_term_precmd)
  preexec_functions+=(_retro_term_preexec)
fi

if [[ -r ${ZDOTDIR-$HOME}/.zshenv ]]; then
  source ${ZDOTDIR-$HOME}/.zshenv
fi
