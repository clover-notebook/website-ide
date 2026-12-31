#include "tinyexpr.h"

static double sum(double a, double b) { return a + b; }
static double scaled(void *context, double a) { return *(double *)context * a; }

CHECK("te_interp") {
    int mistake;
    double value = te_interp(str("2 + 3 * (4 - 1) ^ 2"), &mistake);
    return value == 29 && mistake == 0 && near(te_interp(str("sqrt(16) + sin(0) + ln(e)"), 0), 5) &&
           te_interp(str("7 % 4"), 0) == 3 && te_interp(str("fac(5) + ncr(6,2)"), 0) == 135;
}
CHECK("te_interp: mistakes") {
    int mistake = 0;
    double value = te_interp(str("1 + * 2"), &mistake);
    return value != value && mistake == 5;
}
CHECK("te_compile, te_eval, te_free, te_variable, te_expr") {
    double x = 3, factor = 10;
    te_variable names[4] = {{"x", &x, TE_VARIABLE, 0},
                            {"sum", (const void *)sum, TE_FUNCTION2 | TE_FLAG_PURE, 0},
                            {"scaled", (const void *)scaled, TE_CLOSURE1, &factor},
                            {0, 0, 0, 0}};
    te_expr *formula = te_compile("sum(x, 1) + scaled(x)", names, 3, 0);
    if (!formula) return 0;
    double first = te_eval(formula);
    x = 5, factor = 2;
    double second = te_eval(formula);
    te_free(formula);
    return first == 34 && second == 16;
}
CHECK("te_print") {
    // prints: 5.000000
    te_expr *formula = te_compile("2 + 3", 0, 0, 0);
    te_print(formula);
    te_free(formula);
    return 1;
}
