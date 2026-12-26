/** Longer paths are none on macOS. */
const MAX_PATH_LENGTH = 1024

/** Whether this can be an absolute path. Whether anything is there is found out when it is used. */
export const isPath = (value: unknown): value is string =>
  typeof value === 'string' && value.startsWith('/') && value.length <= MAX_PATH_LENGTH && !value.includes('\0')
