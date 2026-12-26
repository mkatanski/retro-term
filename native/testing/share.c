#include <fcntl.h>
#include <string.h>
#include <sys/mman.h>
#include <unistd.h>

/** More than any picture of a test. */
#define ROOM (1 << 20)

/** share NAME < CONTENT: leaves a shared memory object behind, like the programs that hand a picture over in one. */
int main(int count, char **arguments) {
  static char content[ROOM];
  size_t size = 0;
  for (ssize_t more; size < ROOM && (more = read(STDIN_FILENO, content + size, ROOM - size)) > 0;) size += (size_t)more;
  if (count != 2 || size == 0) return 2;
  const int file = shm_open(arguments[1], O_CREAT | O_EXCL | O_RDWR, 0600);
  if (file < 0 || ftruncate(file, (off_t)size) != 0) return 1;
  char *there = mmap(NULL, size, PROT_READ | PROT_WRITE, MAP_SHARED, file, 0);
  if (there == MAP_FAILED) return 1;
  memcpy(there, content, size);
  return 0;
}
