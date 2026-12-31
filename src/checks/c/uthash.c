#include "uthash.h"
#include <stdlib.h>

struct item {
    int id;
    char name[12];
    UT_hash_handle hh, by_name;
};
static struct item items[5];
static struct item *fill(void) {
    struct item *table = NULL;
    for (int i = 0; i < 5; i++) {
        memset(&items[i], 0, sizeof items[i]);
        items[i].id = i * i;
        strcpy(items[i].name, "item 0");
        items[i].name[5] += i;
        struct item *item = &items[i];
        HASH_ADD_INT(table, id, item);
    }
    return table;
}
static int backwards(struct item *a, struct item *b) { return b->id - a->id; }

CHECK("HASH_ADD_INT, HASH_FIND_INT, HASH_COUNT, UT_hash_handle") {
    struct item *table = fill(), *found, *none;
    int id = 9, missing = 7;
    HASH_FIND_INT(table, &id, found);
    HASH_FIND_INT(table, &missing, none);
    int good = found == &items[3] && !none && HASH_COUNT(table) == 5;
    HASH_CLEAR(hh, table);
    return good;
}
CHECK("HASH_ITER, HASH_DEL, HASH_CLEAR") {
    struct item *table = fill(), *item, *next;
    int sum = 0, left;
    HASH_ITER(hh, table, item, next) {
        sum += item->id;
        if (item->id < 9) HASH_DEL(table, item);
    }
    left = HASH_COUNT(table);
    HASH_CLEAR(hh, table);
    return sum == 30 && left == 2 && !table;
}
CHECK("HASH_ADD_STR, HASH_FIND_STR") {
    struct item *table = NULL, *found;
    fill();
    for (int i = 0; i < 5; i++) {
        struct item *item = &items[i];
        HASH_ADD_STR(table, name, item);
    }
    HASH_FIND_STR(table, str("item 2"), found);
    HASH_CLEAR(hh, table);
    return found == &items[2];
}
CHECK("HASH_ADD_PTR, HASH_FIND_PTR") {
    struct entry { void *key; int value; UT_hash_handle hh; } one, *table = NULL, *found, *entry = &one;
    memset(&one, 0, sizeof one);
    void *key = items;
    one.key = key;
    HASH_ADD_PTR(table, key, entry);
    HASH_FIND_PTR(table, &key, found);
    HASH_CLEAR(hh, table);
    return found == &one;
}
CHECK("HASH_ADD, HASH_FIND, HASH_CNT, HASH_DELETE") {
    struct item *table = fill(), *names = NULL, *found;
    for (int i = 0; i < 5; i++) {
        struct item *item = &items[i];
        HASH_ADD(by_name, names, name, strlen(item->name), item);
    }
    struct item *first = &items[0];
    HASH_DELETE(by_name, names, first);
    HASH_FIND(by_name, names, "item 4", 6, found);
    int good = found == &items[4] && HASH_CNT(by_name, names) == 4 && HASH_COUNT(table) == 5;
    HASH_CLEAR(by_name, names);
    HASH_CLEAR(hh, table);
    return good;
}
CHECK("HASH_ADD_KEYPTR, HASH_REPLACE_INT") {
    struct item *table = fill(), *old, other = {4, "new", {0}, {0}}, *replacement = &other;
    HASH_REPLACE_INT(table, id, replacement, old);
    int good = old == &items[2] && HASH_COUNT(table) == 5;
    HASH_CLEAR(hh, table);
    struct item *names = NULL, *item = &items[1], *found;
    HASH_ADD_KEYPTR(hh, names, item->name, strlen(item->name), item);
    HASH_FIND_STR(names, "item 1", found);
    HASH_CLEAR(hh, names);
    return good && found == item;
}
CHECK("HASH_SORT") {
    struct item *table = fill();
    HASH_SORT(table, backwards);
    int good = table == &items[4] && table->hh.next == &items[3];
    HASH_CLEAR(hh, table);
    return good;
}
