#import <CoreServices/CoreServices.h>
#include "native.h"

/** Deeper than any script nests its objects. */
static const int kDeepest = 16;

napi_value RTText(napi_env env, NSString *text) {
  napi_value value = NULL;
  NSData *units = [text dataUsingEncoding:NSUTF16LittleEndianStringEncoding allowLossyConversion:YES];
  napi_create_string_utf16(env, units.bytes, units.length / 2, &value);
  return value;
}

NSString *RTNameOf(OSType code) {
  const uint32_t bytes = CFSwapInt32HostToBig(code);
  return [[NSString alloc] initWithBytes:&bytes length:sizeof bytes encoding:NSISOLatin1StringEncoding];
}

OSType RTCodeOf(NSString *name) {
  uint32_t bytes = 0;
  NSData *data = [name dataUsingEncoding:NSISOLatin1StringEncoding];
  if (data.length == sizeof bytes) memcpy(&bytes, data.bytes, sizeof bytes);
  return CFSwapInt32BigToHost(bytes);
}

/** Zero is no code. */
static OSType RTReadCode(napi_env env, napi_value value) {
  return RTCodeOf(RTString(env, value));
}

void RTSet(napi_env env, napi_value object, const char *name, napi_value value) {
  if (value != NULL) napi_set_named_property(env, object, name, value);
}

napi_value RTProperty(napi_env env, napi_value object, const char *name) {
  napi_value value = NULL;
  napi_valuetype type = napi_undefined;
  if (napi_get_named_property(env, object, name, &value) != napi_ok || napi_typeof(env, value, &type) != napi_ok) return NULL;
  return type == napi_undefined ? NULL : value;
}

NSString *RTString(napi_env env, napi_value value) {
  size_t length = 0;
  if (value == NULL || napi_get_value_string_utf16(env, value, NULL, 0, &length) != napi_ok) return nil;
  NSMutableData *units = [NSMutableData dataWithLength:(length + 1) * 2];
  napi_get_value_string_utf16(env, value, units.mutableBytes, length + 1, &length);
  return [NSString stringWithCharacters:units.bytes length:length];
}

static napi_value RTList(napi_env env, NSAppleEventDescriptor *list, RTAllowance *left, int depth) {
  napi_value value = NULL;
  napi_create_array(env, &value);
  for (NSInteger i = 1; i <= list.numberOfItems; i++) {
    napi_value item = RTValueOf(env, [list descriptorAtIndex:i], left, depth + 1);
    if (item == NULL) return NULL;
    napi_set_element(env, value, (uint32_t)(i - 1), item);
  }
  return value;
}

napi_value RTFieldsOf(napi_env env, NSAppleEventDescriptor *record, RTAllowance *left, int depth) {
  napi_value fields = NULL;
  napi_create_object(env, &fields);
  for (NSInteger i = 1; i <= record.numberOfItems; i++) {
    napi_value field = RTValueOf(env, [record descriptorAtIndex:i], left, depth + 1);
    if (field == NULL) return NULL;
    napi_set_property(env, fields, RTText(env, RTNameOf([record keywordForDescriptorAtIndex:i])), field);
  }
  return fields;
}

napi_value RTValueOf(napi_env env, NSAppleEventDescriptor *descriptor, RTAllowance *left, int depth) {
  if (depth > kDeepest || left->values-- <= 0) return NULL;
  napi_value value = NULL;
  const DescType type = descriptor.descriptorType;
  switch (type) {
    case typeNull:
      napi_get_null(env, &value);
      return value;
    case typeTrue:
    case typeFalse:
    case typeBoolean:
      napi_get_boolean(env, descriptor.booleanValue, &value);
      return value;
    case typeSInt16:
    case typeSInt32:
    case typeSInt64:
    case typeUInt16:
    case typeUInt32:
    case typeUInt64:
    case typeIEEE32BitFloatingPoint:
    case typeIEEE64BitFloatingPoint:
      napi_create_double(env, descriptor.doubleValue, &value);
      return value;
    case typeUnicodeText:
    case typeUTF8Text:
    case typeUTF16ExternalRepresentation:
    case typeChar:
    // An alias is not followed: that could ask for a disk that is not there.
    case typeFileURL: {
      if (descriptor.data.length > left->characters) return NULL;
      left->characters -= descriptor.data.length;
      return RTText(env, (type == typeFileURL ? descriptor.fileURLValue.path : descriptor.stringValue) ?: @"");
    }
    case typeAEList:
      return RTList(env, descriptor, left, depth);
    default:
      break;
  }
  napi_create_object(env, &value);
  RTSet(env, value, "type", RTText(env, RTNameOf(type)));
  const BOOL isCode = type == typeType || type == typeEnumerated || type == typeProperty || type == typeKeyword || type == typeAbsoluteOrdinal;
  OSType code;
  if (isCode && descriptor.data.length == sizeof code) {
    [descriptor.data getBytes:&code length:sizeof code];
    RTSet(env, value, "code", RTText(env, RTNameOf(code)));
    return value;
  }
  // Of anything else that is no record only the type is told.
  napi_value fields = NULL;
  if (descriptor.isRecordDescriptor) {
    fields = RTFieldsOf(env, descriptor, left, depth);
    if (fields == NULL) return NULL;
  } else {
    napi_create_object(env, &fields);
  }
  RTSet(env, value, "fields", fields);
  return value;
}

static NSAppleEventDescriptor *RTListOf(napi_env env, napi_value array, int depth) {
  NSAppleEventDescriptor *list = [NSAppleEventDescriptor listDescriptor];
  uint32_t length = 0;
  napi_get_array_length(env, array, &length);
  for (uint32_t i = 0; i < length; i++) {
    napi_value item = NULL;
    napi_get_element(env, array, i, &item);
    NSAppleEventDescriptor *descriptor = RTDescriptorOf(env, item, depth + 1);
    if (descriptor == nil) return nil;
    [list insertDescriptor:descriptor atIndex:i + 1];
  }
  return list;
}

static NSAppleEventDescriptor *RTRecordOf(napi_env env, napi_value fields, OSType type, int depth) {
  NSAppleEventDescriptor *record = [NSAppleEventDescriptor recordDescriptor];
  napi_value names = NULL;
  uint32_t length = 0;
  if (napi_get_property_names(env, fields, &names) != napi_ok) return nil;
  napi_get_array_length(env, names, &length);
  for (uint32_t i = 0; i < length; i++) {
    napi_value name = NULL, field = NULL;
    napi_get_element(env, names, i, &name);
    napi_get_property(env, fields, name, &field);
    NSAppleEventDescriptor *descriptor = RTDescriptorOf(env, field, depth + 1);
    const OSType keyword = RTReadCode(env, name);
    if (descriptor == nil || keyword == 0) return nil;
    [record setDescriptor:descriptor forKeyword:keyword];
  }
  return type == typeAERecord ? record : [record coerceToDescriptorType:type];
}

static NSAppleEventDescriptor *RTNumber(double number) {
  if (number == (double)(SInt32)number) return [NSAppleEventDescriptor descriptorWithInt32:(SInt32)number];
  return [NSAppleEventDescriptor descriptorWithDouble:number];
}

NSAppleEventDescriptor *RTDescriptorOf(napi_env env, napi_value value, int depth) {
  napi_valuetype kind = napi_undefined;
  if (depth > kDeepest || napi_typeof(env, value, &kind) != napi_ok) return nil;
  if (kind == napi_null) return [NSAppleEventDescriptor nullDescriptor];
  if (kind == napi_string) return [NSAppleEventDescriptor descriptorWithString:RTString(env, value)];
  if (kind == napi_boolean) {
    bool is = false;
    napi_get_value_bool(env, value, &is);
    return [NSAppleEventDescriptor descriptorWithBoolean:is];
  }
  if (kind == napi_number) {
    double number = 0;
    napi_get_value_double(env, value, &number);
    return RTNumber(number);
  }
  if (kind != napi_object) return nil;
  bool isArray = false;
  napi_is_array(env, value, &isArray);
  if (isArray) return RTListOf(env, value, depth);
  const OSType type = RTReadCode(env, RTProperty(env, value, "type")), code = RTReadCode(env, RTProperty(env, value, "code"));
  if (type == 0) return nil;
  if (code != 0) return [NSAppleEventDescriptor descriptorWithDescriptorType:type bytes:&code length:sizeof code];
  napi_value fields = RTProperty(env, value, "fields");
  return fields == NULL ? nil : RTRecordOf(env, fields, type, depth);
}
