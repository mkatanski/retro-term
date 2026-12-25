# Retro-Term starts fish with an --init-command that reads this file, after the user's own configuration, which stays
# as it is.
#
#   A  prompt starts    C  command starts    D;n  command ended with exit code n
#
# Since 4.0 fish sends these marks (OSC 133) and the working directory (OSC 7) itself. Whoever has turned that off
# there wants it off.

if string match -qr '^[0-3]\.' -- $FISH_VERSION
    function __retro_term_prompt --on-event fish_prompt
        # Some versions send this one, but only to terminals they know.
        functions -q __update_cwd_osc
        or printf '\e]7;file://%s\a' (string escape --style=url -- $PWD)
        printf '\e]133;A\a'
    end

    function __retro_term_preexec --on-event fish_preexec
        printf '\e]133;C\a'
    end

    function __retro_term_postexec --on-event fish_postexec
        printf '\e]133;D;%s\a' $status
    end
end

# The commands that Retro-Term brings, unless the user has something of that name.
for name in $commands
    type -q $name
    or function $name --inherit-variable name --inherit-variable script
        /bin/bash -p $script $name $argv
    end
end
