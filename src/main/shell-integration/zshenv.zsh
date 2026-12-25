# Retro-Term starts zsh with ZDOTDIR pointing here. This file puts the user's ZDOTDIR back, adds hooks
# that report commands with OSC 133, and reads the user's own .zshenv. zsh then finds .zprofile, .zshrc
# and .zlogin by itself, exactly as without us.
#
#   A  prompt starts    B  prompt ends    C  command starts    D;n  command ended with exit code n

if (( ${+RETRO_TERM_ZDOTDIR} )); then
  export ZDOTDIR=$RETRO_TERM_ZDOTDIR
  unset RETRO_TERM_ZDOTDIR
else
  unset ZDOTDIR
fi

# The hooks are defined before any file of the user is read, so no alias of theirs can change them.
if [[ -o interactive ]]; then
  typeset -g _retro_term_running= _retro_term_first_prompt=1

  _retro_term_mark() {
    { builtin print -rn -- $'\e]133;'$1$'\a' >$TTY } 2>/dev/null
  }

  # Each hook puts the other one back: a .zshrc may have replaced either list as a whole.
  _retro_term_preexec() {
    builtin emulate -L zsh
    _retro_term_running=1
    _retro_term_mark C
    (( $precmd_functions[(I)_retro_term_precmd] )) || precmd_functions=(_retro_term_precmd $precmd_functions)
  }

  _retro_term_precmd() {
    local code=$?
    builtin emulate -L zsh
    if [[ -n $_retro_term_running ]]; then
      _retro_term_running=
      _retro_term_mark "D;$code"
    fi
    _retro_term_mark A
    (( $preexec_functions[(I)_retro_term_preexec] )) || preexec_functions+=(_retro_term_preexec)
    if [[ -n $_retro_term_first_prompt ]]; then
      _retro_term_first_prompt=
      # Only now: the user's own zle-line-init exists and is kept.
      builtin autoload -Uz +X add-zle-hook-widget 2>/dev/null && add-zle-hook-widget line-init _retro_term_line_init
      # And their own imgcat, whatever it is, wins.
      if builtin whence imgcat >/dev/null; then
        builtin unfunction _retro_term_imgcat _retro_term_imgcat_usage
      else
        function imgcat { _retro_term_imgcat "$@" }
      fi
    fi
  }

  _retro_term_line_init() {
    [[ $CONTEXT == start ]] && _retro_term_mark B
    return 0
  }

  precmd_functions+=(_retro_term_precmd)
  preexec_functions+=(_retro_term_preexec)
fi

if [[ -r ${ZDOTDIR-$HOME}/.zshenv ]]; then
  source ${ZDOTDIR-$HOME}/.zshenv
fi
