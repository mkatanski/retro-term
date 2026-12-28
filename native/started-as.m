#include <sys/sysctl.h>
#include "native.h"

/** More arguments than any command that somebody types. */
enum { kMostArguments = 4096 };

/** Everything that the kernel keeps of how a process was started. NULL when it does not say; the caller frees it. */
static char *RTCopyStart(int pid, size_t *size) {
  int most = 0;
  size_t length = sizeof most;
  int limit[] = {CTL_KERN, KERN_ARGMAX};
  if (sysctl(limit, 2, &most, &length, NULL, 0) != 0 || most <= (int)sizeof(int)) return NULL;
  char *bytes = malloc((size_t)most);
  if (bytes == NULL) return NULL;
  *size = (size_t)most;
  int start[] = {CTL_KERN, KERN_PROCARGS2, pid};
  if (sysctl(start, 3, bytes, size, NULL, 0) == 0 && *size > sizeof(int)) return bytes;
  free(bytes);
  return NULL;
}

/** When a process began, in milliseconds since 1970. Zero when nobody can tell. */
static double RTBeganAt(int pid) {
  struct kinfo_proc process;
  size_t size = sizeof process;
  int which[] = {CTL_KERN, KERN_PROC, KERN_PROC_PID, pid};
  if (sysctl(which, 4, &process, &size, NULL, 0) != 0 || size < sizeof process) return 0;
  const struct timeval at = process.kp_proc.p_starttime;
  return (double)at.tv_sec * 1000 + (double)at.tv_usec / 1000;
}

/** The text at `*at`, which then stands behind it. NULL when it has no end. */
static napi_value RTNextText(napi_env env, const char **at, const char *end) {
  const size_t length = strnlen(*at, (size_t)(end - *at));
  if (*at + length >= end) return NULL;
  napi_value text = NULL;
  napi_create_string_utf8(env, *at, length, &text);
  *at += length + 1;
  return text;
}

/** The number of arguments, the file, zeros, the arguments. The environment stands behind them, and stays where it is. */
static napi_value RTReadStart(napi_env env, const char *bytes, size_t size) {
  int count = 0;
  memcpy(&count, bytes, sizeof count);
  const char *at = bytes + sizeof count, *end = bytes + size, *file = at;
  if (count < 1 || count > kMostArguments) return NULL;
  napi_value program = RTNextText(env, &at, end), arguments = NULL, result = NULL;
  if (program == NULL) return NULL;
  while (at < end && *at == '\0') at++;
  // The kernel fills up to the next multiple of a pointer. Where more is empty the first argument is, too: it would be
  // taken for a part of the filling, the second for the first, and a variable of the environment for the last.
  const size_t length = strlen(file) + 1, filled = (length + sizeof(void *) - 1) / sizeof(void *) * sizeof(void *);
  if ((size_t)(at - file) != filled) return NULL;
  napi_create_array(env, &arguments);
  for (int i = 0; i < count; i++) {
    napi_value text = RTNextText(env, &at, end);
    if (text == NULL) return NULL;
    // The first is what it was called by, and whoever starts it can write anything there.
    if (i > 0) napi_set_element(env, arguments, (uint32_t)(i - 1), text);
  }
  napi_create_object(env, &result);
  RTSet(env, result, "program", program);
  RTSet(env, result, "args", arguments);
  return result;
}

/** (pid): the file that a process of the user runs, the arguments it was given, one by one, and when. Null when nobody can tell. */
napi_value RTStartedAs(napi_env env, napi_callback_info info) {
  napi_value argument, nothing = NULL;
  size_t count = 1, size = 0;
  int32_t pid = 0;
  napi_get_null(env, &nothing);
  if (napi_get_cb_info(env, info, &count, &argument, NULL, NULL) != napi_ok || count < 1) return nothing;
  if (napi_get_value_int32(env, argument, &pid) != napi_ok || pid <= 0) return nothing;
  char *bytes = RTCopyStart(pid, &size);
  if (bytes == NULL) return nothing;
  napi_value result = RTReadStart(env, bytes, size), time = NULL;
  free(bytes);
  const double at = RTBeganAt(pid);
  if (result == NULL || at <= 0 || napi_create_double(env, at, &time) != napi_ok) return nothing;
  RTSet(env, result, "at", time);
  return result;
}
