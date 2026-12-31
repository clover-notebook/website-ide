#include "utlist.h"
#include "utstack.h"
#include <stddef.h>

struct node { int value; struct node *next, *prev; };
static struct node nodes[4];
static void reset(void) {
    for (int i = 0; i < 4; i++) {
        nodes[i].value = (i * 3 + 2) % 4; /* 2 1 0 3 */
        nodes[i].next = nodes[i].prev = NULL;
    }
}
static int by_value(struct node *a, struct node *b) { return a->value - b->value; }
/* The values of a list as the digits of a number */
static int digits(struct node *list) {
    int result = 0;
    struct node *node;
    LL_FOREACH(list, node) result = result * 10 + node->value;
    return result;
}

CHECK("LL_APPEND, LL_PREPEND, LL_FOREACH, LL_DELETE") {
    struct node *list = NULL;
    reset();
    LL_APPEND(list, &nodes[0]);
    LL_APPEND(list, &nodes[1]);
    LL_PREPEND(list, &nodes[3]);
    int before = digits(list);
    LL_DELETE(list, &nodes[0]);
    return before == 321 && digits(list) == 31;
}
CHECK("LL_COUNT, LL_SEARCH_SCALAR, LL_SEARCH, LL_FOREACH_SAFE") {
    struct node *list = NULL, *node, *next, *found, *same, like = {3, NULL, NULL};
    int count, left;
    reset();
    for (int i = 0; i < 4; i++) LL_APPEND(list, &nodes[i]);
    LL_COUNT(list, node, count);
    LL_SEARCH_SCALAR(list, found, value, 1);
    LL_SEARCH(list, same, &like, by_value);
    LL_FOREACH_SAFE(list, node, next) if (node->value > 1) LL_DELETE(list, node);
    LL_COUNT(list, node, left);
    return count == 4 && left == 2 && found == &nodes[1] && same == &nodes[3];
}
CHECK("LL_SORT, LL_CONCAT, LL_INSERT_INORDER") {
    struct node *list = NULL, *other = NULL;
    reset();
    LL_APPEND(list, &nodes[0]);
    LL_APPEND(list, &nodes[1]);
    LL_APPEND(other, &nodes[3]);
    LL_CONCAT(list, other);
    int joined = digits(list);
    LL_SORT(list, by_value);
    int sorted = digits(list);
    nodes[2].value = 2;
    LL_INSERT_INORDER(list, &nodes[2], by_value);
    return joined == 213 && sorted == 123 && digits(list) == 1223;
}
CHECK("DL_APPEND, DL_PREPEND, DL_DELETE, DL_FOREACH, DL_FOREACH_SAFE, DL_COUNT, DL_SORT") {
    struct node *list = NULL, *node, *next;
    int count, sum = 0;
    reset();
    for (int i = 0; i < 3; i++) DL_APPEND(list, &nodes[i]);
    DL_PREPEND(list, &nodes[3]);
    DL_SORT(list, by_value);
    int sorted = digits(list), last = list->prev->value;
    DL_FOREACH_SAFE(list, node, next) if (node->value == 2) DL_DELETE(list, node);
    DL_FOREACH(list, node) sum += node->value;
    DL_COUNT(list, node, count);
    return sorted == 123 && last == 3 && sum == 4 && count == 3;
}
CHECK("CDL_APPEND, CDL_PREPEND, CDL_FOREACH, CDL_DELETE") {
    struct node *ring = NULL, *node;
    int result = 0;
    reset();
    CDL_APPEND(ring, &nodes[0]);
    CDL_APPEND(ring, &nodes[1]);
    CDL_PREPEND(ring, &nodes[3]);
    CDL_DELETE(ring, &nodes[1]);
    CDL_FOREACH(ring, node) result = result * 10 + node->value;
    return result == 32 && ring->next->next == ring && ring->prev == &nodes[0];
}
CHECK("STACK_PUSH, STACK_POP, STACK_TOP, STACK_EMPTY, STACK_COUNT") {
    struct node *stack = NULL, *node;
    int count;
    reset();
    STACK_PUSH(stack, &nodes[0]);
    STACK_PUSH(stack, &nodes[1]);
    STACK_COUNT(stack, node, count);
    struct node *top = STACK_TOP(stack);
    STACK_POP(stack, node);
    return count == 2 && top == &nodes[1] && node == top && !STACK_EMPTY(stack) && stack == &nodes[0];
}
