# Behind the functions of imgcat.sh and the others, for shells that speak another language: they have this file run by
# the bash of macOS, with the name of the command and its arguments.

_retro_term_command=$1
shift
"_retro_term_$_retro_term_command" "$@"
