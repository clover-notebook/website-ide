#include "tommath.h"
#include <stdint.h>
#include <string.h>

static mp_int a, b, c, d;
static int start(const char *first, const char *second) {
    return mp_init_multi(&a, &b, &c, &d, NULL) == MP_OKAY && mp_read_radix(&a, str(first), 10) == MP_OKAY &&
           mp_read_radix(&b, str(second), 10) == MP_OKAY;
}
static int is(const mp_int *number, const char *expected) {
    char text[200];
    return mp_to_radix(number, text, sizeof text, NULL, 10) == MP_OKAY && !strcmp(text, expected);
}
static int end(int good) {
    mp_clear_multi(&a, &b, &c, &d, NULL);
    return good;
}
#define OK(call) ((call) == MP_OKAY)

CHECK("mp_init, mp_init_multi, mp_clear, mp_clear_multi, mp_init_copy, mp_copy, mp_exch, mp_zero") {
    mp_int copy, empty;
    if (!start("123", "-9") || !OK(mp_init_copy(&copy, &a)) || !OK(mp_init(&empty))) return 0;
    mp_exch(&a, &b);
    int good = is(&copy, "123") && is(&empty, "0") && is(&a, "-9") && is(&b, "123") && OK(mp_copy(&a, &copy)) && is(&copy, "-9");
    mp_zero(&a);
    good = good && is(&a, "0");
    mp_clear(&copy);
    mp_clear(&empty);
    return end(good);
}
CHECK("mp_read_radix, mp_to_radix, mp_radix_size") {
    char text[20];
    size_t written;
    int size;
    if (!start("255", "0")) return 0;
    return end(OK(mp_to_radix(&a, text, 20, &written, 16)) && !strcmp(text, "FF") && written == 3 && OK(mp_radix_size(&a, 2, &size)) &&
               size == 9 && OK(mp_read_radix(&b, "-zz", 36)) && is(&b, "-1295"));
}
CHECK("mp_set, mp_set_i32, mp_set_i64, mp_set_u64, mp_get_i32, mp_get_i64, mp_get_mag_u64, mp_init_i64") {
    mp_int large;
    if (!start("0", "0") || !OK(mp_init_i64(&large, INT64_MIN))) return 0;
    mp_set(&a, 7);
    mp_set_i32(&b, -8);
    mp_set_u64(&c, UINT64_MAX);
    mp_set_i64(&d, -9);
    int good = is(&a, "7") && mp_get_i32(&b) == -8 && is(&c, "18446744073709551615") && mp_get_mag_u64(&c) == UINT64_MAX &&
               mp_get_i64(&d) == -9 && is(&large, "-9223372036854775808");
    mp_clear(&large);
    return end(good);
}
CHECK("mp_set_double, mp_get_double") {
    if (!start("0", "0")) return 0;
    return end(OK(mp_set_double(&a, num(1e20))) && is(&a, "100000000000000000000") && mp_get_double(&a) == 1e20);
}
CHECK("mp_add, mp_sub, mp_mul, mp_sqr, mp_neg, mp_abs") {
    if (!start("99999999999999999999", "-3")) return 0;
    return end(OK(mp_add(&a, &b, &c)) && is(&c, "99999999999999999996") && OK(mp_sub(&b, &a, &c)) && is(&c, "-100000000000000000002") &&
               OK(mp_mul(&a, &b, &c)) && is(&c, "-299999999999999999997") && OK(mp_sqr(&a, &c)) &&
               is(&c, "9999999999999999999800000000000000000001") && OK(mp_neg(&a, &c)) && is(&c, "-99999999999999999999") && OK(mp_abs(&b, &c)) &&
               is(&c, "3"));
}
CHECK("mp_div, mp_mod, mp_gcd, mp_lcm, mp_exteuclid") {
    mp_int e;
    if (!start("-100000000000000000007", "30") || !OK(mp_init(&e))) return 0;
    int good = OK(mp_div(&a, &b, &c, &d)) && is(&c, "-3333333333333333333") && is(&d, "-17") && OK(mp_mod(&a, &b, &c)) && is(&c, "13");
    good = good && OK(mp_read_radix(&a, "84", 10)) && OK(mp_gcd(&a, &b, &c)) && is(&c, "6") && OK(mp_lcm(&a, &b, &c)) && is(&c, "420") &&
           OK(mp_exteuclid(&a, &b, &c, &d, &e)) && is(&e, "6") && mp_get_i32(&c) * 84 + mp_get_i32(&d) * 30 == 6;
    mp_clear(&e);
    return end(good);
}
CHECK("mp_add_d, mp_sub_d, mp_mul_d, mp_div_d, mp_mod_d, mp_incr, mp_decr") {
    mp_digit rest;
    if (!start("1000000000000000000", "0")) return 0;
    return end(OK(mp_add_d(&a, 5, &c)) && is(&c, "1000000000000000005") && OK(mp_sub_d(&a, 1, &c)) && is(&c, "999999999999999999") &&
               OK(mp_mul_d(&a, 12, &c)) && is(&c, "12000000000000000000") && OK(mp_div_d(&a, 7, &c, &rest)) && is(&c, "142857142857142857") &&
               rest == 1 && OK(mp_mod_d(&a, 9, &rest)) && rest == 1 && OK(mp_incr(&b)) && is(&b, "1") && OK(mp_decr(&b)) && OK(mp_decr(&b)) &&
               is(&b, "-1"));
}
CHECK("mp_cmp, mp_cmp_mag, mp_cmp_d, mp_iseven, mp_isodd") {
    if (!start("5", "-6")) return 0;
    return end(mp_cmp(&a, &b) == MP_GT && mp_cmp_mag(&a, &b) == MP_LT && mp_cmp_d(&a, 5) == MP_EQ && mp_isodd(&a) && mp_iseven(&b));
}
CHECK("mp_2expt, mp_mul_2d, mp_div_2d, mp_mod_2d, mp_mul_2, mp_div_2, mp_count_bits, mp_cnt_lsb") {
    if (!start("13", "0")) return 0;
    return end(OK(mp_2expt(&b, 100)) && is(&b, "1267650600228229401496703205376") && mp_count_bits(&b) == 101 && mp_cnt_lsb(&b) == 100 &&
               OK(mp_mul_2d(&a, 3, &c)) && is(&c, "104") && OK(mp_div_2d(&a, 2, &c, &d)) && is(&c, "3") && is(&d, "1") &&
               OK(mp_mod_2d(&a, 3, &c)) && is(&c, "5") && OK(mp_mul_2(&a, &c)) && is(&c, "26") && OK(mp_div_2(&a, &c)) && is(&c, "6"));
}
CHECK("mp_and, mp_or, mp_xor, mp_complement, mp_signed_rsh") {
    if (!start("12", "10")) return 0;
    return end(OK(mp_and(&a, &b, &c)) && is(&c, "8") && OK(mp_or(&a, &b, &c)) && is(&c, "14") && OK(mp_xor(&a, &b, &c)) && is(&c, "6") &&
               OK(mp_complement(&a, &c)) && is(&c, "-13") && OK(mp_signed_rsh(&c, 1, &d)) && is(&d, "-7"));
}
CHECK("mp_expt_n, mp_root_n, mp_sqrt, mp_log_n, mp_is_square") {
    mp_bool square;
    int log;
    if (!start("7", "0")) return 0;
    return end(OK(mp_expt_n(&a, 30, &b)) && is(&b, "22539340290692258087863249") && OK(mp_root_n(&b, 30, &c)) && is(&c, "7") &&
               OK(mp_sqrt(&b, &c)) && is(&c, "4747561509943") && OK(mp_log_n(&b, 7, &log)) && log == 30 && OK(mp_is_square(&b, &square)) && square &&
               OK(mp_is_square(&a, &square)) && !square);
}
CHECK("mp_exptmod, mp_invmod, mp_addmod, mp_submod, mp_mulmod, mp_sqrmod, mp_sqrtmod_prime, mp_kronecker") {
    int symbol;
    mp_int m;
    if (!start("5", "117") || !OK(mp_init_set(&m, 19))) return 0;
    int good = OK(mp_exptmod(&a, &b, &m, &c)) && is(&c, "1") && OK(mp_invmod(&a, &m, &c)) && is(&c, "4") && OK(mp_addmod(&a, &b, &m, &c)) &&
               is(&c, "8") && OK(mp_submod(&a, &b, &m, &c)) && is(&c, "2") && OK(mp_mulmod(&a, &b, &m, &c)) && is(&c, "15") &&
               OK(mp_sqrmod(&a, &m, &c)) && is(&c, "6") && OK(mp_sqrtmod_prime(&a, &m, &c)) && (is(&c, "9") || is(&c, "10")) &&
               OK(mp_kronecker(&a, &m, &symbol)) && symbol == 1;
    mp_clear(&m);
    return end(good);
}
CHECK("mp_init_set") {
    mp_int six;
    if (!OK(mp_init_set(&six, 6))) return 0;
    int good = is(&six, "6");
    mp_clear(&six);
    return good;
}
CHECK("mp_prime_is_prime, mp_prime_next_prime, mp_prime_fermat, mp_prime_miller_rabin, mp_prime_rabin_miller_trials") {
    mp_bool prime, composite, fermat, rabin;
    /* 2^89 - 1 is prime, 561 only looks like it to Fermat's test. */
    if (!start("618970019642690137449562111", "561")) return 0;
    mp_set(&c, 2);
    int good = OK(mp_prime_is_prime(&a, 8, &prime)) && prime && OK(mp_prime_is_prime(&b, 8, &composite)) && !composite &&
               OK(mp_prime_fermat(&b, &c, &fermat)) && fermat && OK(mp_prime_miller_rabin(&b, &c, &rabin)) && !rabin &&
               OK(mp_prime_next_prime(&b, 8, 0)) && is(&b, "563") && mp_prime_rabin_miller_trials(1024) > 0;
    return end(good);
}
CHECK("mp_rand, mp_prime_rand") {
    mp_bool prime;
    if (!start("0", "0")) return 0;
    return end(OK(mp_rand(&a, 4)) && OK(mp_rand(&b, 4)) && mp_cmp(&a, &b) != MP_EQ && OK(mp_prime_rand(&c, 8, 128, 0)) &&
               mp_count_bits(&c) == 128 && OK(mp_prime_is_prime(&c, 8, &prime)) && prime);
}
CHECK("mp_to_ubin, mp_from_ubin, mp_ubin_size, mp_to_sbin, mp_from_sbin, mp_sbin_size, mp_pack, mp_unpack, mp_pack_count") {
    unsigned char bytes[8];
    size_t size;
    if (!start("66051", "-258")) return 0; /* 0x010203 */
    return end(mp_ubin_size(&a) == 3 && OK(mp_to_ubin(&a, bytes, 8, &size)) && size == 3 && bytes[0] == 1 && bytes[2] == 3 &&
               OK(mp_from_ubin(&c, bytes, 3)) && is(&c, "66051") && mp_sbin_size(&b) == 3 && OK(mp_to_sbin(&b, bytes, 8, &size)) && size == 3 &&
               OK(mp_from_sbin(&c, bytes, 3)) && is(&c, "-258") && mp_pack_count(&a, 0, 1) == 3 &&
               OK(mp_pack(bytes, 8, &size, MP_LSB_FIRST, 1, MP_NATIVE_ENDIAN, 0, &a)) && bytes[0] == 3 &&
               OK(mp_unpack(&d, 3, MP_LSB_FIRST, 1, MP_NATIVE_ENDIAN, 0, bytes)) && is(&d, "66051"));
}
CHECK("mp_fwrite, mp_fread") {
    FILE *file = fopen("number.txt", "w+");
    if (!file || !start("-3735928559", "0")) return 0;
    int good = OK(mp_fwrite(&a, 16, file));
    rewind(file);
    good = good && OK(mp_fread(&b, 16, file)) && is(&b, "-3735928559");
    fclose(file);
    remove("number.txt");
    return end(good);
}
CHECK("mp_error_to_string, mp_err") {
    return same(mp_error_to_string(MP_OKAY), "Successful") && start("1", "0") && end(mp_div(&a, &b, &c, &d) == MP_VAL);
}
