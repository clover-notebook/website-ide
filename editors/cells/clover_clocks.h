/* Included first in notebooks on macOS. See clover_clocks.c. */
#pragma redefine_extname time __wrap_time
#pragma redefine_extname clock __wrap_clock
#pragma redefine_extname clock_gettime __wrap_clock_gettime
#pragma redefine_extname gettimeofday __wrap_gettimeofday
#pragma redefine_extname timespec_get __wrap_timespec_get
#pragma redefine_extname nanosleep __wrap_nanosleep
#pragma redefine_extname usleep __wrap_usleep
#pragma redefine_extname sleep __wrap_sleep
