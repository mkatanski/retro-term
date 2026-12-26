# Retro-Term starts bash with this as its --init-file. bash ignores that option in a login shell, so
# this file first reads what a login shell reads, then adds hooks that report commands with OSC 133.
# Works from bash 3.2 (part of macOS) to the current one.
#
#   A  prompt starts    C  command starts    D;n  command ended with exit code n
#
# With each prompt it also tells the working directory (OSC 7).
#
# There is no mark B (prompt ends): it could only be put into PS1, which belongs to the user. A says as well that the
# arrow keys move the cursor along the line, so that a click may do it (INPUT-16). Not with ble.sh: there an arrow at the
# end takes what is suggested.
#
# Every function is defined before any file of the user is read, so no alias of theirs can change it.

# Each argument is one OSC. To the terminal itself: the output of the command that is about to run may already go
# to a file.
_retro_term_send() {
  { builtin printf '\033]%s\007' "$@" >/dev/tty; } 2>/dev/null
}

# Runs before everything else in PROMPT_COMMAND and hands on the exit code it found.
_retro_term_prompt() {
  local code=$?
  _retro_term_update_ran
  [[ $_retro_term_ran == 0 ]] || _retro_term_send "133;D;$code"
  _retro_term_ran=0
  # bash 5 complains each time it goes back to a locale that does not exist.
  _retro_term_update_address 2>/dev/null
  if [[ -n ${BLE_VERSION-} ]]; then
    _retro_term_send "7;$_retro_term_address" '133;A'
  else
    _retro_term_send "7;$_retro_term_address" '133;A;cl=line'
  fi
  return $code
}

# The working directory as an address. It names no host, because this file only ever runs on the machine of the
# terminal. Nothing is started for it, and it is made anew only when the directory has changed.
_retro_term_update_address() {
  [[ ${PWD-} != "$_retro_term_folder" ]] || return 0
  _retro_term_folder=${PWD-}
  # Byte by byte, not letter by letter.
  local LC_ALL=C index char code path=
  for ((index = 0; index < ${#_retro_term_folder}; index++)); do
    char=${_retro_term_folder:index:1}
    if [[ $char != [A-Za-z0-9/._~-] ]]; then
      builtin printf -v code '%d' "'$char"
      # Beyond ASCII it may be negative.
      builtin printf -v char '%%%02X' "$((code & 255))"
    fi
    path+=$char
  done
  _retro_term_address=file://$path
}

_retro_term_add_hooks() {
  _retro_term_folder= _retro_term_address=file:///
  _retro_term_ran=0
  # Some users export PROMPT_COMMAND. Shells started from this one then inherit it, but neither the function nor
  # the variable that names it, and run ":" instead. "&& :" hands the exit code on as well, but keeps it from
  # ending a shell with "set -e".
  _retro_term_hook=_retro_term_prompt
  PROMPT_COMMAND='"${_retro_term_hook-:}" && :'$'\n'"${PROMPT_COMMAND-}"

  if ((BASH_VERSINFO[0] > 4 || (BASH_VERSINFO[0] == 4 && BASH_VERSINFO[1] >= 4))) && shopt -q promptvars; then
    # bash prints PS0 before it runs a command. The expansion in it prints nothing, it only sets the variable.
    _retro_term_update_ran() { :; }
    _retro_term_dash=-
    export -n PS0
    PS0=$'\e]133;C\a${_retro_term_dash:$((_retro_term_ran=1)):0}'"${PS0-}"
  else
    # Only a DEBUG trap could tell when a command starts, and it would run between the user's commands, where it
    # changes $_ and PIPESTATUS. So this shell reports the start together with the end.
    #
    # "\#" in a prompt is the number of commands run so far, which empty lines, Ctrl+C and syntax errors
    # leave alone. Outside of PS1 only PS4 can expand it here, so one command is traced to read it.
    _retro_term_update_ran() {
      local options=$- count=$_retro_term_count PS4='$((_retro_term_count=\#))'
      { set -x; :; [[ $options == *x* ]] || set +x; } 2>/dev/null
      if [[ -n $count && $count != "$_retro_term_count" ]]; then
        _retro_term_ran=1
        # Too late: the terminal then goes by the Enter that it has seen.
        _retro_term_send '133;C;late=1'
      fi
    }
    _retro_term_count=
  fi
}

# Not started with -l, bash refuses "logout" and does not read ~/.bash_logout when it ends.
_retro_term_end_as_login_shell() {
  declare -F logout >/dev/null || function logout { builtin exit "$@"; }
  [[ -r ~/.bash_logout ]] || return 0
  _retro_term_logout() {
    local code=$?
    . ~/.bash_logout
    return $code
  }
  _retro_term_chain_exit_trap() {
    eval "set -- $1"
    trap -- '_retro_term_logout && :'$'\n'"${3-}" EXIT
  }
  _retro_term_chain_exit_trap "$(trap -p EXIT)"
  unset -f _retro_term_chain_exit_trap
}

# The commands that Retro-Term brings get their short names, unless the user has something of that name.
_retro_term_name_commands() {
  local name
  for name in "${_retro_term_commands[@]}"; do
    if builtin type "$name" >/dev/null 2>&1; then
      unset -f "_retro_term_$name" "_retro_term_${name}_usage" || :
    else
      # "function" keeps an alias of that name from being expanded here.
      eval "function $name { _retro_term_$name \"\$@\"; }"
    fi
  done
  unset _retro_term_commands
}

_retro_term_begin() {
  _retro_term_add_hooks
  _retro_term_end_as_login_shell
  _retro_term_name_commands
  unset -f _retro_term_begin _retro_term_add_hooks _retro_term_end_as_login_shell _retro_term_name_commands
}

if [ -r /etc/profile ]; then . /etc/profile; fi
for _retro_term_file in ~/.bash_profile ~/.bash_login ~/.profile; do
  if [ -r "$_retro_term_file" ]; then
    . "$_retro_term_file"
    break
  fi
done
unset _retro_term_file
_retro_term_begin
