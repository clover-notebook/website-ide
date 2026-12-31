// The parts of the program around a function that are always the same. They come
// after the source of the user, so nothing here can change what it means.

export const readyMark = "\x1d";
export const answerMark = "\x1e";

export const common = String.raw`
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

/* One line has how many calls come and what each of them gets, with a space after
   each value. A text is hexadecimal, after an x. A list begins with its length. */
static char *clover_line, *clover_at, *clover_pieces[128];
static int clover_used;

static int clover_next(void) {
    size_t room = 4096, length = 0;
    int letter;
    putchar(29);
    fflush(stdout);
    /* The function may have read until the end of the input. */
    clearerr(stdin);
    free(clover_line);
    clover_line = (char *)malloc(room);
    while ((letter = getchar()) != EOF && letter != '\n') {
        if (length + 2 > room)
            clover_line = (char *)realloc(clover_line, room *= 2);
        if (!clover_line)
            exit(1);
        clover_line[length++] = (char)letter;
    }
    clover_line[length] = 0;
    clover_at = clover_line;
    return letter != EOF;
}

static const char *clover_word(void) {
    const char *start = clover_at;
    while (*clover_at && *clover_at != ' ')
        clover_at++;
    if (*clover_at)
        *clover_at++ = 0;
    return start;
}
static size_t clover_count(void) { return (size_t)strtoull(clover_word(), NULL, 10); }

static double clover_real;
static long long clover_small;
static unsigned long long clover_large;
static int clover_read(void) {
    const char *word = clover_word();
    if (strpbrk(word, ".enaif")) {
        clover_real = strtod(word, NULL);
        return 2;
    }
    if (*word == '-') {
        clover_small = strtoll(word, NULL, 10);
        return 0;
    }
    clover_large = strtoull(word, NULL, 10);
    return 1;
}

static void *clover_room(size_t size) {
    void *room = calloc(1, size);
    if (!room || clover_used == 128)
        exit(1);
    return clover_pieces[clover_used++] = (char *)room;
}

static char *clover_text(void) {
    const char *word = clover_word() + 1;
    size_t length = strlen(word) / 2;
    /* Room for functions that write behind the end. */
    char *text = (char *)clover_room(length + 4096);
    for (size_t i = 0; i < length; i++) {
        char pair[3] = {word[2 * i], word[2 * i + 1], 0};
        text[i] = (char)strtol(pair, NULL, 16);
    }
    return text;
}

/* What the function prints itself comes before this sign. */
static void clover_begin_answer(void) { putchar(30); }
static void clover_end_answer(void) {
    putchar(30);
    fflush(stdout);
    while (clover_used)
        free(clover_pieces[--clover_used]);
}

static void clover_put_text(char kind, const char *text, size_t most) {
    putchar(kind);
    for (size_t i = 0; text && i < most && text[i]; i++)
        printf("%02x", (unsigned char)text[i]);
}
static void clover_show_real(double value) { printf("r%.17g", value); }
static void clover_show_small(long long value) { printf("i%lld", value); }
static void clover_show_large(unsigned long long value) { printf("i%llu", value); }
static void clover_show_truth(int value) { printf("b%d", value); }
static void clover_show_letter(int value) { printf("c%d", value); }
static void clover_show_text(const char *value) {
    if (value)
        clover_put_text('t', value, 10000);
    else
        putchar('0');
}
`;

export const onlyC = String.raw`
#define CLOVER_SET(target)                                                     \
    do {                                                                       \
        int kind = clover_read();                                              \
        if (kind == 2) (target) = clover_real;                                 \
        else if (kind) (target) = clover_large;                                \
        else (target) = clover_small;                                          \
    } while (0)
#define CLOVER_SHOW(value)                                                     \
    _Generic((value), _Bool: clover_show_truth, char: clover_show_letter,      \
        float: clover_show_real, double: clover_show_real,                     \
        long double: clover_show_real, unsigned long: clover_show_large,       \
        unsigned long long: clover_show_large, default: clover_show_small)(value)
`;

export const onlyCpp = String.raw`
#include <exception>
#include <string>
#include <type_traits>
#include <utility>
#include <vector>
template <class T> static void clover_set(T &target) {
    int kind = clover_read();
    target = kind == 2 ? (T)clover_real : kind ? (T)clover_large : (T)clover_small;
}
#define CLOVER_SET(target)                                                     \
    do {                                                                       \
        typename std::remove_reference<decltype(target)>::type clover_new;     \
        clover_set(clover_new);                                                \
        (target) = clover_new;                                                 \
    } while (0)
template <class T> static void clover_show(const T &value) {
    if constexpr (std::is_same<T, bool>::value) clover_show_truth(value);
    else if constexpr (std::is_same<T, char>::value) clover_show_letter(value);
    else if constexpr (std::is_floating_point<T>::value) clover_show_real((double)value);
    else if constexpr (std::is_enum<T>::value) clover_show_small((long long)value);
    else if constexpr (std::is_integral<T>::value && std::is_signed<T>::value) clover_show_small(value);
    else if constexpr (std::is_integral<T>::value) clover_show_large(value);
    else if constexpr (std::is_convertible<T, const char *>::value) clover_show_text(value);
    else if constexpr (std::is_convertible<T, std::string>::value) clover_show_text(std::string(value).c_str());
    else putchar('?');
}
template <class T> static void clover_show(const std::vector<T> &values) {
    putchar('[');
    for (size_t i = 0; i < values.size() && i < 1000; i++) {
        T value = values[i];
        clover_show(value);
        putchar(',');
    }
    putchar(']');
}
#define CLOVER_SHOW(value) clover_show(value)
`;
