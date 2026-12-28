#include "native.h"

typedef struct {
  const char *name;
  napi_callback run;
} RTExport;

/** What the main process can ask of macOS beyond Electron and Node (SCRIPT-01, IMG-12, REMOTE-21). It decides nothing. */
NAPI_MODULE_INIT() {
  const RTExport all[] = {
    {"listen", RTListen},
    {"answer", RTAnswer},
    {"originOf", RTOriginOfProcess},
    {"readSharedMemory", RTReadSharedMemory},
    {"unlinkSharedMemory", RTUnlinkSharedMemory},
    {"startedAs", RTStartedAs},
  };
  for (size_t i = 0; i < sizeof all / sizeof all[0]; i++) {
    napi_value function;
    if (napi_create_function(env, all[i].name, NAPI_AUTO_LENGTH, all[i].run, NULL, &function) != napi_ok) return NULL;
    RTSet(env, exports, all[i].name, function);
  }
  return exports;
}
