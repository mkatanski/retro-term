#pragma once

#import <Foundation/Foundation.h>
#include <node_api.h>
#include "sender.h"

/** How much of one event becomes a value (NFR-09). */
typedef struct {
  int values;
  size_t characters;
} RTAllowance;

/** What a descriptor holds, as src/main/native/native-addon.ts describes it. NULL when that is more than is allowed. */
napi_value RTValueOf(napi_env env, NSAppleEventDescriptor *descriptor, RTAllowance *left, int depth);

/** The parameters of an event, or the fields of a record, by keyword. NULL as above. */
napi_value RTFieldsOf(napi_env env, NSAppleEventDescriptor *record, RTAllowance *left, int depth);

/** The other way round. Nil for a value that is none of those. */
NSAppleEventDescriptor *RTDescriptorOf(napi_env env, napi_value value, int depth);

/** A property, or NULL when there is none. */
napi_value RTProperty(napi_env env, napi_value object, const char *name);

/** Nil for anything but a text. */
NSString *RTString(napi_env env, napi_value value);

napi_value RTText(napi_env env, NSString *text);

/** A code of four characters, one for each byte, as Apple writes them. Zero for a text that is none. */
NSString *RTNameOf(OSType code);
OSType RTCodeOf(NSString *name);

void RTSet(napi_env env, napi_value object, const char *name, napi_value value);

napi_value RTOriginValue(napi_env env, const RTOrigin *origin);
napi_value RTOriginOfProcess(napi_env env, napi_callback_info info);

napi_value RTListen(napi_env env, napi_callback_info info);
napi_value RTAnswer(napi_env env, napi_callback_info info);

napi_value RTReadSharedMemory(napi_env env, napi_callback_info info);
napi_value RTUnlinkSharedMemory(napi_env env, napi_callback_info info);

napi_value RTStartedAs(napi_env env, napi_callback_info info);
