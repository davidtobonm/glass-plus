// A stand-in agent for screenshots, run as `claude <screen file> <state> [title]`: sets the
// terminal title, prints the screen, reports its status to Herdr (OSC 7501), then waits.
// "done" is reported after 20s of "working": Herdr shows an agent as Done only if it saw it work.
#include <stdio.h>
#include <string.h>
#include <unistd.h>

int main(int argc, char **argv) {
  if (argc < 3) { fprintf(stderr, "usage: claude <screen file> <state> [title]\n"); return 2; }
  const char *state = argv[2];
  if (argc > 3) printf("\033]0;%s\007", argv[3]);
  FILE *f = fopen(argv[1], "r");
  if (f) { int c; while ((c = fgetc(f)) != EOF) putchar(c); fclose(f); }
  if (!strcmp(state, "done")) { printf("\033]7501;app=claude-code:state=working\007"); fflush(stdout); sleep(20); }
  printf("\033]7501;app=claude-code:state=%s%s\007", state, !strcmp(state, "blocked") ? ":kind=permission" : "");
  fflush(stdout);
  for (;;) pause();
}
