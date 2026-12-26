#include <stdbool.h>
#include <dlfcn.h>
#include <fcntl.h>
#include <spawn.h>
#include <stdio.h>
#include <string.h>
#include <sys/wait.h>
#include <unistd.h>

/**
 * (how): writes the id of a process that lives for some seconds. `stay` is an ordinary child; `disclaim` has made macOS
 * hold it responsible for itself; `leave` has besides got a session of its own and outlived its parents.
 */
extern char **environ;

int main(int count, char *arguments[]) {
  if (count != 2) return 2;
  if (strcmp(arguments[1], "wait") == 0) {
    printf("%d\n", getpid());
    fflush(stdout);
    close(STDOUT_FILENO);
    sleep(5);
    return 0;
  }
  const bool leaves = strcmp(arguments[1], "leave") == 0;
  if (leaves) {
    if (fork() != 0) return 0;
    setsid();
    if (fork() != 0) return 0;
    while (getppid() != 1) usleep(1000);
  }
  posix_spawnattr_t attributes;
  posix_spawnattr_init(&attributes);
  posix_spawnattr_setflags(&attributes, POSIX_SPAWN_SETEXEC);
  int (*disclaim)(posix_spawnattr_t *, int) = (int (*)(posix_spawnattr_t *, int))dlsym(RTLD_DEFAULT, "responsibility_spawnattrs_setdisclaim");
  if (strcmp(arguments[1], "stay") != 0 && (disclaim == NULL || disclaim(&attributes, 1) != 0)) return 3;
  char *next[] = {arguments[0], "wait", NULL};
  pid_t pid;
  return posix_spawn(&pid, arguments[0], NULL, &attributes, next, environ);
}
