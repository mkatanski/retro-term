# Retro-Term starts bash with this as its --init-file. bash ignores that option in a login shell, so
# this file first reads what a login shell reads, then adds hooks that report commands with OSC 133.
# Works from bash 3.2 (part of macOS) to the current one.
#
#   A  prompt starts    C  command starts    D;n  command ended with exit code n
#
# There is no mark B (prompt ends): it could only be put into PS1, which belongs to the user.

if [ -r /etc/profile ]; then . /etc/profile; fi
for _retro_term_file in ~/.bash_profile ~/.bash_login ~/.profile; do
  if [ -r "$_retro_term_file" ]; then
    . "$_retro_term_file"
    break
  fi
done
unset _retro_term_file

# To the terminal itself: the output of the command that is about to run may already go to a file.
_retro_term_mark() {
  { builtin printf '\033]133;%s\007' "$1" >/dev/tty; } 2>/dev/null
}

# Runs before everything else in PROMPT_COMMAND and hands on the exit code it found.
_retro_term_prompt() {
  local code=$?
  _retro_term_update_ran
  [[ $_retro_term_ran == 0 ]] || _retro_term_mark "D;$code"
  _retro_term_ran=0
  _retro_term_mark A
  return $code
}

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
      _retro_term_mark C
    fi
  }
  _retro_term_count=
fi

# Not started with -l, bash refuses "logout" and does not read ~/.bash_logout when it ends.
declare -F logout >/dev/null || function logout { builtin exit "$@"; }
if [[ -r ~/.bash_logout ]]; then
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
fi

# The user's own imgcat wins, whatever it is. "function" keeps an alias of that name from being expanded here.
if builtin type imgcat >/dev/null 2>&1; then
  unset -f _retro_term_imgcat _retro_term_imgcat_usage
else
  function imgcat { _retro_term_imgcat "$@"; }
fi
