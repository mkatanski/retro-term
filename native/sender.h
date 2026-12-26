#pragma once

#include <bsm/libbsm.h>
#include <libproc.h>
#include <stdbool.h>
#include <stdint.h>
#include <sys/types.h>

/** More than any chain of programs that somebody has started one from another. */
enum { kRTMostParents = 64 };

/** Where a process comes from, as src/main/native/native-addon.ts describes it. */
typedef struct {
  pid_t responsible;
  uint64_t group;
  int count;
  pid_t parents[kRTMostParents];
  char program[PROC_PIDPATHINFO_MAXSIZE];
} RTOrigin;

static const RTOrigin kRTUnknown = {.responsible = -1, .group = 0, .count = 1, .parents = {-1}, .program = ""};

RTOrigin RTOriginOf(pid_t pid);

/** Unknown as well when the sender has ended, or runs another program by now. */
RTOrigin RTOriginOfSender(audit_token_t sender);
