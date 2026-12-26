# Retro-Term starts elvish with -rc and this file. It runs the user's own rc.elv, which stays as it is, and adds hooks
# to those of the user.
#
#   A  prompt starts    C  command starts    D;n  command ended with exit code n
#
# With each prompt it also tells the working directory (OSC 7).

use re
use runtime
use str

var user = [&]
var is-running = $false
var folder = ''
var address = ''

fn send {|osc| print "\e]"$osc"\a" }

# The working directory as an address, byte by byte. It names no host, because this file only ever runs on the machine
# of the terminal.
fn update-address {
  if (eq $folder $pwd) { return }
  set folder = $pwd
  set address = file://(str:join '' [(each {|letter|
    if (re:match '^[A-Za-z0-9/._~-]$' $letter) {
      put $letter
    } else {
      str:to-utf8-bytes $letter | each {|byte| put (printf '%%%02X' (num $byte)) }
    }
  } $folder)])
}

# What another shell would call the exit code. Errors of elvish itself have none.
fn exit-code {|error|
  if (eq $error $nil) {
    put 0
    return
  }
  try {
    var reason = $error[reason]
    if (str:contains (to-string $reason) interrupted) {
      # Ctrl+C, in something that elvish runs itself.
      put 130
    } elif (eq $reason[type] external-cmd/exited) {
      put $reason[exit-status]
    } elif (eq $reason[type] external-cmd/signaled) {
      put (+ 128 $reason[signal-number])
    } else {
      put 1
    }
  } catch {
    put 1
  }
}

fn before-prompt {
  try { update-address; send '7;'$address } catch { nop }
  send '133;A'
}

fn before-command {|line|
  # Nothing runs for an empty line.
  if (eq (str:trim-space $line) '') { return }
  set is-running = $true
  send '133;C'
}

fn after-command {|result|
  if $is-running {
    set is-running = $false
    send '133;D;'(exit-code $result[error])
  }
}

# The commands that Retro-Term brings, unless the user has something of that name.
fn bring {|name|
  if (not (or (has-key $user $name'~') (has-external $name))) {
    edit:add-var $name'~' {|@args| /bin/bash -p $script $name $@args }
  }
}

# As a module the file of the user finds its own modules, and what it prints is seen. A path in `use` must be relative,
# so this one goes up to the root first. The prompt gets copies of what the module defines. When it fails, a plain
# elvish starts instead, which says why and keeps what was defined until then.
var rc = $runtime:rc-path
if (and (not-eq $rc $nil) ?(nop < $rc)) {
  var spec = (str:join '' [(repeat 64 ../)])(str:trim-suffix $rc .elv)
  try {
    eval &on-end={|ns|
      for name [(keys $ns[user:])] { set user = (assoc $user $name $ns[user:][$name]) }
    } 'use '(repr $spec)' user'
  } catch {
    exec $runtime:elvish-path
  }
  edit:add-vars $user
}

for name $commands { bring $name }
set edit:before-readline = [$@edit:before-readline $before-prompt~]
set edit:after-readline = [$@edit:after-readline $before-command~]
set edit:after-command = [$@edit:after-command $after-command~]
