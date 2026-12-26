#include "native.h"

napi_value RTOriginValue(napi_env env, const RTOrigin *origin) {
  napi_value object = NULL, parents = NULL, value = NULL;
  napi_create_object(env, &object);
  napi_create_int32(env, origin->responsible, &value);
  RTSet(env, object, "responsible", value);
  napi_create_double(env, (double)origin->group, &value);
  RTSet(env, object, "group", value);
  napi_create_array(env, &parents);
  for (int i = 0; i < origin->count; i++) {
    napi_create_int32(env, origin->parents[i], &value);
    napi_set_element(env, parents, (uint32_t)i, value);
  }
  RTSet(env, object, "parents", parents);
  // Nil for a path that is no UTF-8, which is as good as none.
  NSString *program = [NSString stringWithUTF8String:origin->program];
  RTSet(env, object, "program", RTText(env, program == nil ? @"" : program));
  return object;
}

/** (pid): where that process comes from. */
napi_value RTOriginOfProcess(napi_env env, napi_callback_info info) {
  napi_value argument = NULL;
  size_t count = 1;
  int32_t pid = 0;
  napi_get_cb_info(env, info, &count, &argument, NULL, NULL);
  const bool isGiven = count == 1 && napi_get_value_int32(env, argument, &pid) == napi_ok && pid > 0;
  const RTOrigin origin = isGiven ? RTOriginOf(pid) : kRTUnknown;
  return RTOriginValue(env, &origin);
}
