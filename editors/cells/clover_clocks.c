/* Linked into notebooks beside clover_cells.c. A new cell runs the ones before it
   again, and this gives them the same time and random numbers as before, so that
   what they worked out stays. It also lets them skip their pauses.

   CLOVER_TIMES is a file with what earlier cells got: 16 bytes for each answer.
   After those, the program gets real answers, which are added to the file
   CLOVER_NEW_TIMES. CLOVER_EARLIER is how many cells ran before.

   The linker puts these functions in place of the real ones (--wrap), which are
   then called __real_…. The linker of Apple can't. But there a program always
   prefers its own functions to those of a library, so ours have the real names,
   and dlsym finds the others. */
#if !defined(_WIN32) && !defined(_GNU_SOURCE)
#define _GNU_SOURCE
#endif
#include <errno.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/time.h>
#include <time.h>
#ifndef _WIN32
#include <unistd.h>
#endif
#ifdef __APPLE__
#include <dlfcn.h>
#endif

typedef struct {
    long long first, second;
} Answer;
/* Far more than this is a program that measures itself, and costs memory. */
enum { most = 500000 };

/* In clover_cells.c. */
extern int clover_step;

static FILE *opened(const char *variable, const char *mode) {
    const char *path = getenv(variable);
    return path && *path ? fopen(path, mode) : NULL;
}
/* In a static program, a real function can call another one of these. */
static __thread int inside = 0;

static int known(Answer *answer) {
    static FILE *file = NULL;
    static int ready = 0;
    if (inside) return 0;
    if (!ready) {
        ready = 1;
        file = opened("CLOVER_TIMES", "rb");
    }
    return file && fread(answer, sizeof *answer, 1, file) == 1;
}
static void keep(long long first, long long second) {
    static FILE *file = NULL;
    static int ready = 0, count = 0;
    Answer answer;
    if (inside) return;
    if (!ready) {
        ready = 1;
        file = opened("CLOVER_NEW_TIMES", "wb");
    }
    if (!file || count == most) return;
    count++;
    answer.first = first;
    answer.second = second;
    fwrite(&answer, sizeof answer, 1, file);
}
static int is_earlier(void) {
    static int earlier = -1;
    if (earlier < 0) {
        const char *count = getenv("CLOVER_EARLIER");
        earlier = count ? atoi(count) : 0;
    }
    return clover_step < earlier;
}

#if defined(__APPLE__)
#define NAME_OF(name) #name
#define TEXT_OF(text) NAME_OF(text)
/* C and C++ functions have one more _ in front there than in the source. */
#define REAL(result, name, parameters)                                  \
    typedef result(*name##_function) parameters;                        \
    static name##_function __real_##name##_found(void) {                \
        static name##_function found = NULL;                            \
        if (!found) found = (name##_function)dlsym(RTLD_NEXT, #name);   \
        return found;                                                   \
    }                                                                   \
    result __wrap_##name parameters __asm__(TEXT_OF(__USER_LABEL_PREFIX__) #name);
#define CALL(name) __real_##name##_found()
#elif defined(_WIN32)
#define REAL(result, name, parameters) \
    result __real_##name parameters;   \
    result __wrap_##name parameters;
#else
/* A program without the function needs no real one. */
#define REAL(result, name, parameters)                      \
    result __real_##name parameters __attribute__((weak)); \
    result __wrap_##name parameters;
#endif
#ifndef __APPLE__
#define CALL(name) __real_##name
#endif

REAL(time_t, time, (time_t *))
time_t __wrap_time(time_t *place) {
    Answer answer;
    time_t now;
    if (known(&answer)) now = (time_t)answer.first;
    else {
        inside++;
        now = CALL(time)(NULL);
        inside--;
        keep(now, 0);
    }
    if (place) *place = now;
    return now;
}

REAL(clock_t, clock, (void))
clock_t __wrap_clock(void) {
    Answer answer;
    clock_t now;
    if (known(&answer)) return (clock_t)answer.first;
    inside++;
    now = CALL(clock)();
    inside--;
    keep(now, 0);
    return now;
}

#ifdef _WIN32
REAL(__time64_t, _time64, (__time64_t *))
__time64_t __wrap__time64(__time64_t *place) {
    Answer answer;
    __time64_t now;
    if (known(&answer)) now = answer.first;
    else {
        inside++;
        now = __real__time64(NULL);
        inside--;
        keep(now, 0);
    }
    if (place) *place = now;
    return now;
}
/* Most code reaches the functions of a DLL through a variable with their place. */
__time64_t (*__wrap___imp__time64)(__time64_t *) = __wrap__time64;
clock_t (*__wrap___imp_clock)(void) = __wrap_clock;

extern void(__stdcall *__real___imp_Sleep)(unsigned long);
static void __stdcall pause(unsigned long time) {
    if (!is_earlier()) __real___imp_Sleep(time);
}
void(__stdcall *__wrap___imp_Sleep)(unsigned long) = pause;
#else
REAL(int, clock_gettime, (clockid_t, struct timespec *))
int __wrap_clock_gettime(clockid_t clock, struct timespec *place) {
    Answer answer;
    int result;
    if (known(&answer)) {
        place->tv_sec = (time_t)answer.first;
        place->tv_nsec = (long)answer.second;
        return 0;
    }
    inside++;
    result = CALL(clock_gettime)(clock, place);
    inside--;
    if (!result) keep(place->tv_sec, place->tv_nsec);
    return result;
}

REAL(int, timespec_get, (struct timespec *, int))
int __wrap_timespec_get(struct timespec *place, int base) {
    Answer answer;
    int result;
    if (known(&answer)) {
        place->tv_sec = (time_t)answer.first;
        place->tv_nsec = (long)answer.second;
        return base;
    }
    inside++;
    result = CALL(timespec_get)(place, base);
    inside--;
    if (result) keep(place->tv_sec, place->tv_nsec);
    return result;
}

REAL(int, gettimeofday, (struct timeval *, void *))
int __wrap_gettimeofday(struct timeval *place, void *zone) {
    Answer answer;
    int result;
    if (place && known(&answer)) {
        place->tv_sec = (time_t)answer.first;
        place->tv_usec = (suseconds_t)answer.second;
        return 0;
    }
    inside++;
    result = CALL(gettimeofday)(place, zone);
    inside--;
    if (place && !result) keep(place->tv_sec, place->tv_usec);
    return result;
}

REAL(int, nanosleep, (const struct timespec *, struct timespec *))
int __wrap_nanosleep(const struct timespec *time, struct timespec *left) {
    return is_earlier() ? 0 : CALL(nanosleep)(time, left);
}
REAL(int, usleep, (useconds_t))
int __wrap_usleep(useconds_t time) { return is_earlier() ? 0 : CALL(usleep)(time); }
REAL(unsigned, sleep, (unsigned))
unsigned __wrap_sleep(unsigned seconds) {
    return is_earlier() ? 0 : CALL(sleep)(seconds);
}
#ifndef __APPLE__
REAL(int, clock_nanosleep, (clockid_t, int, const struct timespec *, struct timespec *))
int __wrap_clock_nanosleep(clockid_t clock, int flags, const struct timespec *time,
                           struct timespec *left) {
    return is_earlier() ? 0 : CALL(clock_nanosleep)(clock, flags, time, left);
}
REAL(int, thrd_sleep, (const struct timespec *, struct timespec *))
int __wrap_thrd_sleep(const struct timespec *time, struct timespec *left) {
    return is_earlier() ? 0 : CALL(thrd_sleep)(time, left);
}
#endif
#endif

/* The clocks and the random numbers of the C++ library, by the names that its two
   makers gave them. A Windows program has to have a function that it names, so
   there these are only for programs in C++ with the library of GCC. */
#define CLOCK(name)                            \
    REAL(long long, name, (void))              \
    long long __wrap_##name(void) {            \
        Answer answer;                         \
        long long now;                         \
        if (known(&answer)) return answer.first; \
        now = CALL(name)();                 \
        keep(now, 0);                          \
        return now;                            \
    }
#define RANDOM(name)                           \
    REAL(unsigned, name, (void *))             \
    unsigned __wrap_##name(void *device) {     \
        Answer answer;                         \
        unsigned number;                       \
        if (known(&answer)) return (unsigned)answer.first; \
        number = CALL(name)(device);        \
        keep(number, 0);                       \
        return number;                         \
    }
#if !defined(_WIN32) || defined(CLOVER_LIBSTDCXX)
CLOCK(_ZNSt6chrono3_V212system_clock3nowEv)
CLOCK(_ZNSt6chrono3_V212steady_clock3nowEv)
RANDOM(_ZNSt13random_device9_M_getvalEv)
#endif
#ifndef _WIN32
CLOCK(_ZNSt3__16chrono12system_clock3nowEv)
CLOCK(_ZNSt3__16chrono12steady_clock3nowEv)
RANDOM(_ZNSt3__113random_deviceclEv)
#endif
