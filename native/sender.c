#include <dlfcn.h>
#include <mach/mach.h>
#include <sys/types.h>
#include <bsm/libbsm.h>
#include <string.h>
#include "sender.h"

typedef pid_t (*RTResponsible)(pid_t);

/**
 * What proc_pidinfo tells besides what is in its header. The kernel has kept both as they are for many versions; should
 * one change its size, the call fails, and whoever asks is told that it is not known.
 */
enum { kIdentity = 17, kCoalition = 20, kLaunchd = 1 };
typedef struct {
  uint8_t program[16];
  /** Never used again, unlike a process id. */
  uint64_t unique;
  uint64_t parentUnique;
  int32_t version;
  /** Of the process that has started this one. It stays when that one ends, while the parent becomes launchd. */
  int32_t starterVersion;
  uint64_t reserved[2];
} RTIdentity;
typedef struct {
  /** One for its resources, which is the one that is meant here, and one for the memory. */
  uint64_t ids[2];
  uint64_t reserved[3];
} RTCoalition;

static bool RTIdentityOf(pid_t pid, RTIdentity *identity) {
  return proc_pidinfo(pid, kIdentity, 0, identity, sizeof *identity) == sizeof *identity;
}

/** Not in the public headers, so it may be missing one day. */
static pid_t RTResponsibleFor(pid_t pid) {
  const RTResponsible responsible = (RTResponsible)dlsym(RTLD_DEFAULT, "responsibility_get_pid_responsible_for_pid");
  const pid_t found = responsible == NULL ? -1 : responsible(pid);
  return found > 0 ? found : -1;
}

/** The parent of a process, or -1 when the one that has started it is gone. */
static pid_t RTParentOf(pid_t pid, const RTIdentity *identity, RTIdentity *parent) {
  struct proc_bsdshortinfo about;
  if (proc_pidinfo(pid, PROC_PIDT_SHORTBSDINFO, 0, &about, sizeof about) != sizeof about) return -1;
  const pid_t found = (pid_t)about.pbsi_ppid;
  if (found < kLaunchd || !RTIdentityOf(found, parent) || parent->unique != identity->parentUnique) return -1;
  // launchd takes in every process that has lost its parent.
  return found == kLaunchd && parent->version != identity->starterVersion ? -1 : found;
}

/**
 * The file that the responsible process of `pid` runs. From the kernel, since what a process says of itself in its
 * arguments may be anything. Empty unless it was the same process with the same program before and after, for its id may
 * have gone to another one meanwhile.
 */
static void RTReadProgram(pid_t pid, RTOrigin *origin) {
  RTIdentity before, after;
  const bool isSame = RTIdentityOf(origin->responsible, &before) && proc_pidpath(origin->responsible, origin->program, sizeof origin->program) > 0
    && RTResponsibleFor(pid) == origin->responsible && RTIdentityOf(origin->responsible, &after)
    && before.unique == after.unique && before.version == after.version;
  if (!isSame) origin->program[0] = '\0';
}

RTOrigin RTOriginOf(pid_t pid) {
  RTOrigin origin = {.responsible = RTResponsibleFor(pid), .group = 0, .count = 0, .program = ""};
  if (origin.responsible > 0) RTReadProgram(pid, &origin);
  RTCoalition coalition;
  if (proc_pidinfo(pid, kCoalition, 0, &coalition, sizeof coalition) == sizeof coalition) origin.group = coalition.ids[0];
  RTIdentity identity;
  pid_t next = RTIdentityOf(pid, &identity) ? pid : -1;
  while (origin.count < kRTMostParents - 1) {
    origin.parents[origin.count++] = next;
    if (next <= kLaunchd) return origin;
    RTIdentity parent;
    next = RTParentOf(next, &identity, &parent);
    identity = parent;
  }
  origin.parents[origin.count++] = -1;
  return origin;
}

/** Whether the process still runs the program that the token was made for: starting another one changes its version. */
static bool RTIsStillThere(audit_token_t token) {
  RTIdentity identity;
  return RTIdentityOf(audit_token_to_pid(token), &identity) && identity.version == audit_token_to_pidversion(token);
}

RTOrigin RTOriginOfSender(audit_token_t sender) {
  const RTOrigin origin = RTOriginOf(audit_token_to_pid(sender));
  // Afterwards, so that all of it was about the program that has sent the event.
  return RTIsStillThere(sender) ? origin : kRTUnknown;
}
