// SPDX-License-Identifier: MPL-2.0
// Authored, bounded ABI probe. The original DLL is a private runtime input.
extern "C" int _fltused = 0;
typedef unsigned int U;
typedef unsigned char B;
extern "C" {
__declspec(dllimport) void* __stdcall LoadLibraryA(char const*) asm("_LoadLibraryA");
__declspec(dllimport) void* __stdcall GetProcAddress(void*, char const*) asm("_GetProcAddress");
__declspec(dllimport) int __stdcall ReadFile(void*, void*, U, U*, void*) asm("_ReadFile");
__declspec(dllimport) int __stdcall WriteFile(void*, void const*, U, U*, void*) asm("_WriteFile");
__declspec(dllimport) void* __stdcall GetStdHandle(U) asm("_GetStdHandle");
__declspec(dllimport) U __stdcall GetLastError() asm("_GetLastError");
__declspec(dllimport) void __stdcall ExitProcess(U) asm("_ExitProcess");
}
struct Config { double speed, pitch, volume; U word, length, offset, count; };
static Config input;
static char text[4096];
static B wave[4 * 1024 * 1024];
static void read(void* data, U size) {
  B* pointer = (B*)data;
  while (size) { U count; if (!ReadFile(GetStdHandle((U)-10), pointer, size, &count, 0) || !count) ExitProcess(10); pointer += count; size -= count; }
}
static void write(void const* data, U size) {
  U count; if (!WriteFile(GetStdHandle((U)-11), data, size, &count, 0) || count != size) ExitProcess(11);
}
extern "C" void start() {
  read(&input, sizeof(input));
  if (input.length >= sizeof(text)) ExitProcess(12);
  read(text, input.length); text[input.length] = 0;
  void* dll = LoadLibraryA("Z:\\source\\OpenJTalk.dll");
  if (!dll) ExitProcess(100 + GetLastError());
  void* (__cdecl* make)() = (void* (__cdecl*)())GetProcAddress(dll, "MakeInstance");
  void (__cdecl* release)(void*) = (void (__cdecl*)(void*))GetProcAddress(dll, "ReleaseInstance");
  if (!make || !release) ExitProcess(13);
  void* instance = make(); void** table = *(void***)instance;
  if (input.word) { unsigned short word = (unsigned short)input.word; __asm__ volatile("fldcw %0" :: "m"(word)); }
  ((void (__thiscall*)(void*))table[1])(instance);
  if (!((int (__thiscall*)(void*, char const*, char const*))table[2])(instance, "Z:\\dict", "Z:\\voice.htsvoice")) ExitProcess(14);
  ((void (__thiscall*)(void*))table[13])(instance);
  ((void (__thiscall*)(void*, double))table[7])(instance, input.speed);
  ((void (__thiscall*)(void*, double))table[8])(instance, input.pitch);
  ((void (__thiscall*)(void*, double))table[11])(instance, input.volume);
  U synthesized = ((int (__thiscall*)(void*, char const*))table[14])(instance, text);
  if (!synthesized) { U empty[6] = {0, 0, ((U (__thiscall*)(void*))table[17])(instance), 0, 0, 0}; unsigned short word; __asm__ volatile("fnstcw %0" : "=m"(word)); empty[4] = word; __asm__ volatile("stmxcsr %0" : "=m"(empty[5])); write(empty, sizeof(empty)); release(instance); ExitProcess(0); }
  U size = ((U (__thiscall*)(void*, void*))table[16])(instance, 0);
  if (size > sizeof(wave) || size < 44) ExitProcess(16);
  // +64 supplies the WAVE format header. The real game's stream Read uses
  // +72, with sample offset/count, for the PCM payload.
  ((U (__thiscall*)(void*, void*))table[16])(instance, wave);
  U samples = ((U (__thiscall*)(void*))table[17])(instance);
  U count = input.count == 0xffffffff ? samples : input.count;
  if (count > (sizeof(wave) - 44) / 2) ExitProcess(17);
  U actual = ((U (__thiscall*)(void*, void*, U, U))table[18])(instance, wave + 44, input.offset, count);
  if (actual > count) ExitProcess(18);
  U report[6] = {1, size, samples, actual, 0, 0}; unsigned short word;
  __asm__ volatile("fnstcw %0" : "=m"(word)); report[4] = word;
  __asm__ volatile("stmxcsr %0" : "=m"(report[5]));
  write(report, sizeof(report)); write(wave, 44 + actual * 2);
  release(instance); ExitProcess(0);
}
