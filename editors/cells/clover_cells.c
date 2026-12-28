/* Linked into notebooks that a compiler of this computer builds. It tells the
   extension where each cell starts, and hands over what plot.h, picture.h and
   sound.h show. In the built-in compiler, the host has these functions.

   Everything goes through the standard output, so that it stays in order. Each
   message is ESC ] token ; name ; values BEL. The token is new in every run, so
   nothing that a program prints can be taken for one.

   CLOVER_PLOT, CLOVER_PICTURE and CLOVER_SOUND add the functions of a header.
   Without the header, a program can have a function with the same name. */
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#ifdef __cplusplus
extern "C" {
#endif

void clover_cell(int index);
#ifdef CLOVER_PLOT
void plot(const char *series, double x, double y);
void plot_chart(const char *title, const char *x_axis, const char *y_axis);
void plot_bar(const char *series, const char *label, double value);
void plot_histogram(const char *series, double value);
void plot_bins(int count);
void plot_heatmap(const char *name, const double *values, int rows, int columns);
#endif
#ifdef CLOVER_PICTURE
void show_picture(const char *title, const unsigned char *pixels, int width, int height,
                  int channels);
#endif
#ifdef CLOVER_SOUND
void play_sound(const char *title, const float *samples, int frames, int channels, int rate);
#endif

static const char *token(void) {
    static const char *known = NULL;
    if (!known) known = getenv("CLOVER_CELLS");
    return known ? known : "";
}

static void start(FILE *file, const char *name) {
    fprintf(file, "\033]%s;%s", token(), name);
}
static void end(FILE *file) {
    fputc('\a', file);
    fflush(file);
}
#if defined(CLOVER_PLOT) || defined(CLOVER_PICTURE) || defined(CLOVER_SOUND)
/* Any text can be NULL, which is not the same as an empty one. */
static void text(const char *value) {
    static const char digits[] = "0123456789abcdef";
    size_t i;
    fputc(';', stdout);
    if (!value) {
        fputc('-', stdout);
        return;
    }
    for (i = 0; value[i] && i < 1024; i++) {
        fputc(digits[(unsigned char)value[i] >> 4], stdout);
        fputc(digits[value[i] & 15], stdout);
    }
}
static void number(double value) { fprintf(stdout, ";%.17g", value); }
static void bytes(const void *data, size_t size) {
    static const char digits[] =
        "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    const unsigned char *from = (const unsigned char *)data;
    size_t i;
    fputc(';', stdout);
    for (i = 0; i < size; i += 3) {
        unsigned long group = (unsigned long)from[i] << 16;
        if (i + 1 < size) group |= (unsigned long)from[i + 1] << 8;
        if (i + 2 < size) group |= from[i + 2];
        fputc(digits[group >> 18 & 63], stdout);
        fputc(digits[group >> 12 & 63], stdout);
        fputc(i + 1 < size ? digits[group >> 6 & 63] : '=', stdout);
        fputc(i + 2 < size ? digits[group & 63] : '=', stdout);
    }
}
#endif

/* The cell that runs now. clover_clocks.c asks for it. */
int clover_step = -1;

void clover_cell(int index) {
    static int ready = 0;
    clover_step = index;
    if (!ready) {
        ready = 1;
        /* A prompt without a line break has to show before the program reads.
           On Windows, nothing is in between one line and a full buffer. */
#ifdef _WIN32
        setvbuf(stdout, NULL, _IONBF, 0);
#else
        setvbuf(stdout, NULL, _IOLBF, BUFSIZ);
        /* Only then does reading show a question that has no line end yet, as
           it does in a terminal. */
        setvbuf(stdin, NULL, _IOLBF, BUFSIZ);
#endif
    }
    start(stdout, "cell");
    fprintf(stdout, ";%d", index);
    end(stdout);
    start(stderr, "cell");
    fprintf(stderr, ";%d", index);
    end(stderr);
}

#ifdef CLOVER_PLOT
void plot(const char *series, double x, double y) {
    start(stdout, "point");
    text(series);
    number(x);
    number(y);
    end(stdout);
}
void plot_chart(const char *title, const char *x_axis, const char *y_axis) {
    start(stdout, "chart");
    text(title);
    text(x_axis);
    text(y_axis);
    end(stdout);
}
void plot_bar(const char *series, const char *label, double value) {
    start(stdout, "bar");
    text(series);
    text(label);
    number(value);
    end(stdout);
}
void plot_histogram(const char *series, double value) {
    start(stdout, "sample");
    text(series);
    number(value);
    end(stdout);
}
void plot_bins(int count) {
    start(stdout, "bins");
    number(count);
    end(stdout);
}
void plot_heatmap(const char *name, const double *values, int rows, int columns) {
    size_t size = rows > 0 && columns > 0 ? (size_t)rows * (size_t)columns : 0;
    start(stdout, "heatmap");
    text(name);
    number(rows);
    number(columns);
    /* More than this is refused anyway. */
    bytes(values, values && size <= 65536 ? size * sizeof *values : 0);
    end(stdout);
}
#endif
#ifdef CLOVER_PICTURE
void show_picture(const char *title, const unsigned char *pixels, int width, int height,
                  int channels) {
    int fits = pixels && width > 0 && height > 0 && width <= 4096 && height <= 4096 &&
               channels > 0 && channels <= 4;
    start(stdout, "picture");
    text(title);
    number(width);
    number(height);
    number(channels);
    bytes(pixels, fits ? (size_t)width * (size_t)height * (size_t)channels : 0);
    end(stdout);
}
#endif
#ifdef CLOVER_SOUND
void play_sound(const char *title, const float *samples, int frames, int channels, int rate) {
    int fits = samples && frames > 0 && (channels == 1 || channels == 2) && frames <= 16777216;
    start(stdout, "sound");
    text(title);
    number(frames);
    number(channels);
    number(rate);
    bytes(samples, fits ? (size_t)frames * (size_t)channels * sizeof *samples : 0);
    end(stdout);
}
#endif

#ifdef __cplusplus
}
#endif
