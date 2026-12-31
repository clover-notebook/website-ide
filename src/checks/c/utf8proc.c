#include "utf8proc.h"
#include <stdlib.h>
#include <string.h>

typedef utf8proc_uint8_t byte;
static const byte *text(const char *value) { return (const byte *)str(value); }
/* Compares and frees. */
static int gives(byte *result, const char *expected) {
    int good = result && !strcmp((char *)result, expected);
    utf8proc_free(result);
    return good;
}

CHECK("utf8proc_iterate, utf8proc_codepoint_valid, utf8proc_encode_char, utf8proc_utf8class") {
    utf8proc_int32_t character;
    byte out[4];
    return utf8proc_iterate(text("\xE2\x82\xAC!"), -1, &character) == 3 && character == 0x20AC &&
           utf8proc_iterate(text("\xFF"), -1, &character) == UTF8PROC_ERROR_INVALIDUTF8 && character == -1 &&
           utf8proc_encode_char(0x1F340, out) == 4 && !memcmp(out, "\xF0\x9F\x8D\x80", 4) &&
           !utf8proc_codepoint_valid(0xD800) && utf8proc_codepoint_valid(0x10FFFF) && utf8proc_utf8class[0xE2] == 3;
}
CHECK("utf8proc_NFC, utf8proc_NFD, utf8proc_NFKC, utf8proc_NFKD, utf8proc_NFKC_Casefold, utf8proc_free") {
    return gives(utf8proc_NFC(text("e\xCC\x81")), "\xC3\xA9") && gives(utf8proc_NFD(text("\xC3\xA9")), "e\xCC\x81") &&
           gives(utf8proc_NFKC(text("\xEF\xAC\x81")), "fi") && gives(utf8proc_NFKD(text("\xC2\xBD")), "1\xE2\x81\x84" "2") &&
           gives(utf8proc_NFKC_Casefold(text("STRA\xC3\x9F" "E")), "strasse");
}
CHECK("utf8proc_map") {
    byte *result;
    utf8proc_ssize_t size = utf8proc_map(text("\xC3\x89t\xC3\xA9"), 0, &result,
                                         (utf8proc_option_t)(UTF8PROC_NULLTERM | UTF8PROC_STRIPMARK | UTF8PROC_DECOMPOSE | UTF8PROC_CASEFOLD));
    return size == 3 && gives(result, "ete");
}
static utf8proc_int32_t next(utf8proc_int32_t character, void *data) {
    ++*(int *)data;
    return character + 1;
}
CHECK("utf8proc_map_custom, utf8proc_decompose_custom") {
    byte *result;
    int calls = 0;
    utf8proc_map_custom(text("HAL"), 0, &result, UTF8PROC_NULLTERM, next, &calls);
    return calls >= 3 && gives(result, "IBM");
}
CHECK("utf8proc_decompose, utf8proc_decompose_char, utf8proc_normalize_utf32, utf8proc_reencode") {
    utf8proc_int32_t parts[8], one[4];
    int before = 0;
    utf8proc_option_t apart = (utf8proc_option_t)(UTF8PROC_NULLTERM | UTF8PROC_DECOMPOSE);
    utf8proc_ssize_t count = utf8proc_decompose(text("\xC3\xA9"), 0, parts, 8, apart);
    if (count != 2 || parts[0] != 'e' || parts[1] != 0x301 || utf8proc_decompose_char(0xE9, one, 4, apart, &before) != 2 || one[0] != 'e')
        return 0;
    count = utf8proc_normalize_utf32(parts, count, UTF8PROC_COMPOSE);
    return count == 1 && parts[0] == 0xE9 && utf8proc_reencode(parts, count, UTF8PROC_COMPOSE) == 2 && !memcmp(parts, "\xC3\xA9", 3);
}
CHECK("utf8proc_grapheme_break_stateful, utf8proc_grapheme_break") {
    utf8proc_int32_t state = 0;
    return utf8proc_grapheme_break('a', 'b') && !utf8proc_grapheme_break('e', 0x301) &&
           !utf8proc_grapheme_break_stateful(0x1F469, 0x200D, &state) && !utf8proc_grapheme_break_stateful(0x200D, 0x1F680, &state);
}
CHECK("utf8proc_tolower, utf8proc_toupper, utf8proc_totitle, utf8proc_islower, utf8proc_isupper") {
    return utf8proc_tolower(0xC9) == 0xE9 && utf8proc_toupper(0x3B1) == 0x391 && utf8proc_totitle(0x1C6) == 0x1C5 &&
           utf8proc_islower(0x3B1) && !utf8proc_islower('A') && utf8proc_isupper(0x391) && !utf8proc_isupper('1');
}
CHECK("utf8proc_charwidth, utf8proc_charwidth_ambiguous") {
    return utf8proc_charwidth('a') == 1 && utf8proc_charwidth(0x6F22) == 2 && utf8proc_charwidth(0x301) == 0 &&
           utf8proc_charwidth_ambiguous(0xA1) && !utf8proc_charwidth_ambiguous('a');
}
CHECK("utf8proc_category, utf8proc_category_string, utf8proc_get_property") {
    return utf8proc_category('A') == UTF8PROC_CATEGORY_LU && same(utf8proc_category_string('5'), "Nd") &&
           utf8proc_get_property(0x301)->combining_class == 230;
}
CHECK("utf8proc_version, utf8proc_unicode_version, utf8proc_errmsg") {
    return utf8proc_version()[0] == '2' && atoi(utf8proc_unicode_version()) >= 16 && strlen(utf8proc_errmsg(UTF8PROC_ERROR_NOMEM)) > 5;
}
