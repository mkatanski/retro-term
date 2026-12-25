# imgcat for zsh and bash (from 3.2), written in what both understand. It stands in front of the start-up file of
# either shell and so is read before any file of the user: no alias of theirs can change it. At the end that file
# gives it its short name, unless the user has something of that name.
#
# The picture goes to the terminal as OSC 1337 ; File = inline=1 ; size=<bytes> : <base64> BEL.

_retro_term_imgcat() {
  if [[ -n ${ZSH_VERSION-} ]]; then builtin emulate -L zsh; fi
  local file place size problem data code=0
  case ${1-} in
    -h | --help) _retro_term_imgcat_usage; return 0 ;;
    --) shift ;;
    -) ;;
    -*) builtin printf 'imgcat: no option %s\n' "$1" >&2; _retro_term_imgcat_usage >&2; return 2 ;;
  esac
  if [[ $# == 0 ]]; then
    if [[ -t 0 ]]; then _retro_term_imgcat_usage >&2; return 2; fi
    set -- -
  fi
  if [[ ! -t 1 ]]; then
    builtin printf 'imgcat: the output is not a terminal, so there is nowhere to show a picture\n' >&2
    return 1
  fi

  for file in "$@"; do
    size= problem=
    if [[ $file == - ]]; then file=/dev/stdin
    elif [[ ! -e $file ]]; then problem='no such file'
    elif [[ -d $file ]]; then problem='not a file'
    elif [[ ! -r $file ]]; then problem='not readable'
    elif [[ -f $file ]]; then
      size=$(/usr/bin/stat -L -f %z -- "$file") || problem='not readable'
      case $(/usr/bin/file -b -L --mime-type -- "$file") in
        # The latter is what it says of everything it does not know.
        image/* | application/octet-stream) ;;
        *) problem='not a picture' ;;
      esac
      # What the terminal takes is 32 MB in base64.
      if [[ $size -gt 25165824 ]]; then problem='larger than 24 MB'; fi
      # Nor does it show more than this many pixels each way. Of what sips cannot read, it says nothing.
      place=$file
      if [[ $file != /* ]]; then place=./$file; fi
      if [[ -z $problem ]] && /usr/bin/sips -g pixelWidth -g pixelHeight "$place" 2>/dev/null \
        | /usr/bin/awk '$1 ~ /^pixel(Width|Height):$/ && $2 > 4096 { found = 1 } END { exit !found }'; then
        problem='larger than 4096 x 4096 pixels'
      fi
    fi
    # All of it before the first byte goes out: whatever is printed meanwhile would end up inside the picture.
    data=
    if [[ -z $problem ]]; then
      data=$(/usr/bin/base64 < "$file") || problem='not readable'
      if [[ -z $data && -z $problem ]]; then problem='empty'; fi
      if [[ ${#data} -gt 33554432 ]]; then problem='larger than 24 MB'; fi
    fi
    if [[ -n $problem ]]; then
      builtin printf 'imgcat: %s: %s\n' "$file" "$problem" >&2
      code=1
    else
      builtin printf '\033]1337;File=inline=1%s:%s\007\n' "${size:+;size=$size}" "$data"
    fi
  done
  return $code
}

_retro_term_imgcat_usage() {
  builtin printf '%s\n' 'usage: imgcat file ...' '       command | imgcat' 'Shows pictures (PNG, JPEG, GIF and others) in Retro-Term.'
}

