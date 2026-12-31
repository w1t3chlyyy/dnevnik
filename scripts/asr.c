// Standalone Vosk worker. stdin is signed 16-bit little-endian mono PCM, 16 kHz.
#include <stdio.h>
extern void vosk_set_log_level(int);
extern void *vosk_model_new(const char *);
extern void *vosk_recognizer_new(void *, float);
extern int vosk_recognizer_accept_waveform(void *, const char *, int);
extern const char *vosk_recognizer_result(void *);
extern const char *vosk_recognizer_final_result(void *);
int main(void) {
  vosk_set_log_level(-1);
  void *model = vosk_model_new("vosk-model-small-ru-0.22");
  if (!model) return 1;
  void *r = vosk_recognizer_new(model,16000);
  if (!r) return 2;
  char buf[8000];
  size_t n;
  while ((n=fread(buf,1,sizeof buf,stdin))) {
    int status=vosk_recognizer_accept_waveform(r,buf,(int)n);
    if (status<0) return 3;
    if (status) printf("%s%c",vosk_recognizer_result(r),0);
  }
  puts(vosk_recognizer_final_result(r));
  return ferror(stdin);
}
