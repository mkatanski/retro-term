#import <CoreServices/CoreServices.h>
#include "native.h"

/** Events that wait for JavaScript to look at them; further ones are refused at once (NFR-09). */
static const size_t kMostWaiting = 64;
static const RTAllowance kAllowance = {.values = 2000, .characters = 1 << 20};
static const OSStatus kFailed = errAEEventFailed;

/** An event on its way to JavaScript. Its sender waits meanwhile, and the app goes on. */
@interface RTArrival : NSObject
@property(nonatomic) uint32_t ticket;
@property(nonatomic) NSString *kind;
@property(nonatomic) NSAppleEventDescriptor *event;
@property(nonatomic) NSArray<NSValue *> *senders;
@end
@implementation RTArrival
@end

@interface RTReceiver : NSObject
@property(nonatomic) napi_threadsafe_function queue;
@property(nonatomic) uint32_t lastTicket;
/** What macOS calls the suspended events, by ticket. */
@property(nonatomic) NSMutableDictionary<NSNumber *, NSValue *> *suspended;
@property(nonatomic) NSMutableArray<NSString *> *kinds;
@end

static RTReceiver *receiver = nil;

static AEEventClass RTClassOf(NSString *kind) { return RTCodeOf([kind substringToIndex:4]); }
static AEEventID RTIdOf(NSString *kind) { return RTCodeOf([kind substringFromIndex:4]); }
static NSString *RTKindOf(NSAppleEventDescriptor *event) { return [RTNameOf(event.eventClass) stringByAppendingString:RTNameOf(event.eventID)]; }

static void RTFail(NSAppleEventDescriptor *reply, OSStatus number, NSString *message) {
  [reply setParamDescriptor:[NSAppleEventDescriptor descriptorWithInt32:number] forKeyword:keyErrorNumber];
  if (message != nil) [reply setParamDescriptor:[NSAppleEventDescriptor descriptorWithString:message] forKeyword:keyErrorString];
}

/** Where the sender comes from. macOS itself writes these two notes; they only differ for one who sends in the name of another. */
static NSArray<NSValue *> *RTSendersOf(NSAppleEventDescriptor *event) {
  NSMutableArray<NSValue *> *all = [NSMutableArray array];
  for (NSNumber *keyword in @[@(keySenderAuditTokenAttr), @(keyActualSenderAuditToken)]) {
    NSData *data = [event attributeDescriptorForKeyword:keyword.unsignedIntValue].data;
    audit_token_t token;
    if (data.length == sizeof token) memcpy(&token, data.bytes, sizeof token);
    const RTOrigin origin = data.length == sizeof token ? RTOriginOfSender(token) : kRTUnknown;
    [all addObject:[NSValue valueWithBytes:&origin objCType:@encode(RTOrigin)]];
  }
  return all;
}

/** Lets the sender of a suspended event go on. False when it has gone on already. */
static BOOL RTFinish(uint32_t ticket, void (^write)(NSAppleEventDescriptor *reply)) {
  const NSAppleEventManagerSuspensionID suspension = receiver.suspended[@(ticket)].pointerValue;
  if (suspension == NULL) return NO;
  [receiver.suspended removeObjectForKey:@(ticket)];
  NSAppleEventManager *manager = NSAppleEventManager.sharedAppleEventManager;
  write([manager replyAppleEventForSuspensionID:suspension]);
  [manager resumeWithSuspensionID:suspension];
  return YES;
}

@implementation RTReceiver

- (void)receive:(NSAppleEventDescriptor *)event withReply:(NSAppleEventDescriptor *)reply {
  RTArrival *arrival = [RTArrival new];
  arrival.ticket = ++_lastTicket;
  arrival.kind = RTKindOf(event);
  arrival.event = [event copy];
  // Now, and not when JavaScript gets to it: the sender may be gone by then.
  arrival.senders = RTSendersOf(event);
  const NSAppleEventManagerSuspensionID suspension = [NSAppleEventManager.sharedAppleEventManager suspendCurrentAppleEvent];
  if (suspension == NULL) {
    RTFail(reply, kFailed, nil);
    return;
  }
  _suspended[@(arrival.ticket)] = [NSValue valueWithPointer:suspension];
  void *data = (void *)CFBridgingRetain(arrival);
  if (napi_call_threadsafe_function(_queue, data, napi_tsfn_nonblocking) == napi_ok) return;
  CFRelease(data);
  RTFinish(arrival.ticket, ^(NSAppleEventDescriptor *late) { RTFail(late, kFailed, @"Too many events are waiting."); });
}

- (void)stop {
  NSAppleEventManager *manager = NSAppleEventManager.sharedAppleEventManager;
  for (NSString *kind in _kinds) [manager removeEventHandlerForEventClass:RTClassOf(kind) andEventID:RTIdOf(kind)];
  for (NSNumber *ticket in _suspended.allKeys) RTFinish(ticket.unsignedIntValue, ^(NSAppleEventDescriptor *reply) { RTFail(reply, kFailed, nil); });
}

@end

static napi_value RTSendersValue(napi_env env, NSArray<NSValue *> *senders) {
  napi_value array = NULL;
  napi_create_array(env, &array);
  for (NSUInteger i = 0; i < senders.count; i++) {
    RTOrigin origin;
    [senders[i] getValue:&origin size:sizeof origin];
    napi_set_element(env, array, (uint32_t)i, RTOriginValue(env, &origin));
  }
  return array;
}

/** Hands an event to the listener. Null parameters say that there was too much in it. */
static void RTDeliver(napi_env env, napi_value listener, void *context, void *data) {
  RTArrival *arrival = CFBridgingRelease(data);
  if (env == NULL) return;
  napi_value event = NULL, value = NULL, receiverOfCall = NULL;
  napi_create_object(env, &event);
  napi_create_uint32(env, arrival.ticket, &value);
  RTSet(env, event, "ticket", value);
  RTSet(env, event, "kind", RTText(env, arrival.kind));
  RTAllowance left = kAllowance;
  value = RTFieldsOf(env, arrival.event, &left, 0);
  if (value == NULL) napi_get_null(env, &value);
  RTSet(env, event, "parameters", value);
  RTSet(env, event, "senders", RTSendersValue(env, arrival.senders));
  const RTOrigin ours = RTOriginOf(getpid());
  RTSet(env, event, "ours", RTOriginValue(env, &ours));
  napi_get_undefined(env, &receiverOfCall);
  if (napi_call_function(env, receiverOfCall, listener, 1, &event, NULL) == napi_ok) return;
  napi_value error = NULL;
  napi_get_and_clear_last_exception(env, &error);
  RTFinish(arrival.ticket, ^(NSAppleEventDescriptor *reply) { RTFail(reply, kFailed, nil); });
}

/**
 * What Cocoa answers itself as soon as there is a dictionary: every command in it, and `get` and `set`. It raises
 * exceptions over what it cannot find, and Electron ends the app on every exception.
 */
static NSArray<NSString *> *RTKindsOfCocoa(void) {
  NSMutableArray<NSString *> *kinds = [NSMutableArray array];
  NSScriptSuiteRegistry *registry = NSScriptSuiteRegistry.sharedScriptSuiteRegistry;
  for (NSString *suite in registry.suiteNames) {
    for (NSScriptCommandDescription *command in [registry commandDescriptionsInSuite:suite].allValues) {
      [kinds addObject:[RTNameOf(command.appleEventClassCode) stringByAppendingString:RTNameOf(command.appleEventCode)]];
    }
  }
  return kinds;
}

static void RTStop(void *nothing) {
  [receiver stop];
  receiver = nil;
}

/**
 * (kinds, listener): from now on events of these kinds, each a class and an id of four characters, wait for `answer`,
 * and so do all that Cocoa would answer. Once.
 */
napi_value RTListen(napi_env env, napi_callback_info info) {
  napi_value arguments[2], name = NULL;
  size_t count = 2;
  bool isArray = false;
  uint32_t length = 0;
  napi_get_cb_info(env, info, &count, arguments, NULL, NULL);
  if (receiver != nil || count < 2 || napi_is_array(env, arguments[0], &isArray) != napi_ok || !isArray) {
    napi_throw_type_error(env, NULL, "listen(kinds, listener), once");
    return NULL;
  }
  RTReceiver *next = [RTReceiver new];
  next.suspended = [NSMutableDictionary dictionary];
  next.kinds = [NSMutableArray array];
  [next.kinds addObjectsFromArray:RTKindsOfCocoa()];
  napi_get_array_length(env, arguments[0], &length);
  for (uint32_t i = 0; i < length; i++) {
    napi_value kind = NULL;
    napi_get_element(env, arguments[0], i, &kind);
    NSString *text = RTString(env, kind);
    if (text.length == 8 && ![next.kinds containsObject:text]) [next.kinds addObject:text];
  }
  napi_threadsafe_function queue = NULL;
  napi_create_string_utf8(env, "Apple events", NAPI_AUTO_LENGTH, &name);
  if (napi_create_threadsafe_function(env, arguments[1], NULL, name, kMostWaiting, 1, NULL, NULL, NULL, RTDeliver, &queue) != napi_ok) {
    napi_throw_type_error(env, NULL, "The listener is no function");
    return NULL;
  }
  // Nobody has to stay for events that may never come.
  napi_unref_threadsafe_function(env, queue);
  next.queue = queue;
  receiver = next;
  napi_add_env_cleanup_hook(env, RTStop, NULL);
  for (NSString *kind in next.kinds) {
    [NSAppleEventManager.sharedAppleEventManager setEventHandler:next andSelector:@selector(receive:withReply:) forEventClass:RTClassOf(kind) andEventID:RTIdOf(kind)];
  }
  return NULL;
}

/** (ticket, reply): `reply` has a `value`, or an `error` with number and message. False when nobody waits any more. */
napi_value RTAnswer(napi_env env, napi_callback_info info) {
  napi_value arguments[2], result = NULL;
  size_t count = 2;
  uint32_t ticket = 0;
  napi_get_cb_info(env, info, &count, arguments, NULL, NULL);
  if (count < 2 || napi_get_value_uint32(env, arguments[0], &ticket) != napi_ok) {
    napi_throw_type_error(env, NULL, "answer(ticket, reply)");
    return NULL;
  }
  napi_value error = RTProperty(env, arguments[1], "error");
  int32_t number = kFailed;
  NSString *message = nil;
  NSAppleEventDescriptor *value = nil;
  if (error != NULL) {
    napi_get_value_int32(env, RTProperty(env, error, "number"), &number);
    message = RTString(env, RTProperty(env, error, "message"));
  } else {
    napi_value given = RTProperty(env, arguments[1], "value");
    value = given == NULL ? nil : RTDescriptorOf(env, given, 0);
  }
  const BOOL wasWaiting = RTFinish(ticket, ^(NSAppleEventDescriptor *reply) {
    if (value == nil) RTFail(reply, number, message);
    else if (value.descriptorType != typeNull) [reply setParamDescriptor:value forKeyword:keyDirectObject];
  });
  napi_get_boolean(env, wasWaiting, &result);
  return result;
}
