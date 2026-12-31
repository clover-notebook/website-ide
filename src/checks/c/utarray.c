#include "utarray.h"

static int by_value(const void *a, const void *b) { return *(const int *)a - *(const int *)b; }
static UT_array *filled(void) {
    UT_array *array;
    utarray_new(array, &ut_int_icd);
    for (int i = 0; i < 5; i++) {
        int value = i * 3 % 5; /* 0 3 1 4 2 */
        utarray_push_back(array, &value);
    }
    return array;
}
static int at(UT_array *array, int index) {
    int *value = (int *)utarray_eltptr(array, index);
    return value ? *value : -1;
}

CHECK("utarray_new, utarray_push_back, utarray_len, utarray_eltptr, utarray_free, UT_array") {
    UT_array *array = filled();
    int good = utarray_len(array) == 5 && at(array, 0) == 0 && at(array, 3) == 4 && at(array, 5) == -1;
    utarray_free(array);
    return good;
}
CHECK("utarray_pop_back, utarray_insert, utarray_erase, utarray_resize, utarray_clear") {
    UT_array *array = filled();
    int seven = 7;
    utarray_pop_back(array);
    utarray_insert(array, &seven, 1); /* 0 7 3 1 4 */
    utarray_erase(array, 2, 2);       /* 0 7 4 */
    int good = utarray_len(array) == 3 && at(array, 1) == 7 && at(array, 2) == 4;
    utarray_resize(array, 6);
    good = good && utarray_len(array) == 6 && at(array, 5) == 0;
    utarray_clear(array);
    good = good && utarray_len(array) == 0;
    utarray_free(array);
    return good;
}
CHECK("utarray_front, utarray_next, utarray_back, utarray_eltidx, utarray_reserve") {
    UT_array *array = filled();
    int sum = 0;
    utarray_reserve(array, 100);
    for (int *value = (int *)utarray_front(array); value; value = (int *)utarray_next(array, value)) sum += *value;
    int *last = (int *)utarray_back(array);
    int good = sum == 10 && *last == 2 && utarray_eltidx(array, last) == 4;
    utarray_free(array);
    return good;
}
CHECK("utarray_sort, utarray_find") {
    UT_array *array = filled();
    int three = 3, nine = 9;
    utarray_sort(array, by_value);
    int *found = (int *)utarray_find(array, &three, by_value);
    int good = at(array, 0) == 0 && at(array, 4) == 4 && found && *found == 3 && !utarray_find(array, &nine, by_value);
    utarray_free(array);
    return good;
}
CHECK("utarray_concat, utarray_inserta, ut_str_icd") {
    UT_array *names, *more;
    const char *a = str("Ada"), *b = str("Alan");
    utarray_new(names, &ut_str_icd);
    utarray_new(more, &ut_str_icd);
    utarray_push_back(names, &a);
    utarray_push_back(more, &b);
    utarray_concat(names, more);
    utarray_inserta(names, more, 0);
    utarray_free(more);
    int good = utarray_len(names) == 3 && same(*(char **)utarray_eltptr(names, 0), "Alan") &&
               same(*(char **)utarray_eltptr(names, 1), "Ada");
    utarray_free(names);
    return good;
}
