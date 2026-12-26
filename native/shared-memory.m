#include <fcntl.h>
#include <mach/mach.h>
#include <mach/mach_vm.h>
#include <sys/mman.h>
#include <sys/stat.h>
#include <unistd.h>
#include "native.h"

/** Longer than any name that macOS takes. */
enum { kNameBytes = 128 };

/** The first argument, which must be a text without a zero in it. */
static BOOL RTReadName(napi_env env, napi_value value, char name[kNameBytes]) {
  size_t length = 0;
  if (napi_get_value_string_utf8(env, value, name, kNameBytes, &length) != napi_ok) return NO;
  return length > 0 && length < kNameBytes - 1 && strlen(name) == length;
}

/** Copies what is mapped there. Through the kernel, so that memory which goes away is an error and no crash. */
static napi_value RTCopy(napi_env env, const void *from, size_t size) {
  void *bytes = NULL;
  napi_value buffer = NULL, array = NULL;
  if (napi_create_arraybuffer(env, size, &bytes, &buffer) != napi_ok) return NULL;
  mach_vm_size_t copied = 0;
  const kern_return_t result = mach_vm_read_overwrite(mach_task_self(), (mach_vm_address_t)from, size, (mach_vm_address_t)bytes, &copied);
  if (result != KERN_SUCCESS || copied != size) return NULL;
  napi_create_typedarray(env, napi_uint8_array, size, buffer, 0, &array);
  return array;
}

/** (name, most): all bytes of the object, whose size macOS rounds up to whole pages. Null when it cannot be read or is larger than `most`. */
napi_value RTReadSharedMemory(napi_env env, napi_callback_info info) {
  napi_value arguments[2], nothing = NULL;
  size_t count = 2;
  char name[kNameBytes];
  double most = 0;
  napi_get_null(env, &nothing);
  if (napi_get_cb_info(env, info, &count, arguments, NULL, NULL) != napi_ok || count < 2) return nothing;
  if (!RTReadName(env, arguments[0], name) || napi_get_value_double(env, arguments[1], &most) != napi_ok) return nothing;

  const int file = shm_open(name, O_RDONLY, 0);
  if (file < 0) return nothing;
  struct stat about;
  napi_value bytes = NULL;
  if (fstat(file, &about) == 0 && about.st_size > 0 && (double)about.st_size <= most) {
    const size_t size = (size_t)about.st_size;
    void *there = mmap(NULL, size, PROT_READ, MAP_SHARED, file, 0);
    if (there != MAP_FAILED) {
      bytes = RTCopy(env, there, size);
      munmap(there, size);
    }
  }
  close(file);
  return bytes == NULL ? nothing : bytes;
}

/** (name): whether there was one to take away. */
napi_value RTUnlinkSharedMemory(napi_env env, napi_callback_info info) {
  napi_value name, result = NULL;
  size_t count = 1;
  char text[kNameBytes];
  const BOOL isName = napi_get_cb_info(env, info, &count, &name, NULL, NULL) == napi_ok && count == 1 && RTReadName(env, name, text);
  napi_get_boolean(env, isName && shm_unlink(text) == 0, &result);
  return result;
}
