#include "qrcodegen.h"

static uint8_t code[qrcodegen_BUFFER_LEN_MAX], work[qrcodegen_BUFFER_LEN_MAX];
/* Every code has a dark square with a light ring in three corners. */
static int drawn(int size) {
    int right = size - 1;
    return qrcodegen_getSize(code) == size && qrcodegen_getModule(code, 0, 0) && !qrcodegen_getModule(code, 1, 1) &&
           qrcodegen_getModule(code, 3, 3) && qrcodegen_getModule(code, right, 0) &&
           qrcodegen_getModule(code, 0, right) && !qrcodegen_getModule(code, right - 1, 1) &&
           !qrcodegen_getModule(code, -1, 0) && !qrcodegen_getModule(code, 0, size);
}

CHECK("qrcodegen_encodeText, qrcodegen_getSize, qrcodegen_getModule") {
    return qrcodegen_encodeText(str("HELLO WORLD"), work, code, qrcodegen_Ecc_QUARTILE, 1, 40, qrcodegen_Mask_AUTO, false) &&
           drawn(21) && !qrcodegen_encodeText(str("This one is too long for version 1"), work, code, qrcodegen_Ecc_HIGH, 1, 1,
                                              qrcodegen_Mask_AUTO, true);
}
CHECK("qrcodegen_encodeBinary") {
    for (int i = 0; i < 30; i++) work[i] = i * 9;
    return qrcodegen_encodeBinary(work, 30, code, qrcodegen_Ecc_LOW, 1, 40, qrcodegen_Mask_3, true) && drawn(25);
}
CHECK("qrcodegen_encodeSegments, qrcodegen_makeNumeric, qrcodegen_makeAlphanumeric, qrcodegen_calcSegmentBufferSize") {
    uint8_t numbers[16], letters[16];
    if (qrcodegen_calcSegmentBufferSize(qrcodegen_Mode_NUMERIC, 12) != 5 ||
        qrcodegen_calcSegmentBufferSize(qrcodegen_Mode_ALPHANUMERIC, 6) != 5)
        return 0;
    struct qrcodegen_Segment parts[2];
    parts[0] = qrcodegen_makeNumeric("314159265358", numbers);
    parts[1] = qrcodegen_makeAlphanumeric("CLOVER", letters);
    return parts[0].numChars == 12 && parts[0].bitLength == 40 && parts[1].bitLength == 33 &&
           qrcodegen_encodeSegments(parts, 2, qrcodegen_Ecc_LOW, work, code) && drawn(21);
}
CHECK("qrcodegen_encodeSegmentsAdvanced, qrcodegen_makeBytes, qrcodegen_makeEci") {
    uint8_t name[4], bytes[8];
    const uint8_t word[] = {'c', 'a', 'f', 0xC3, 0xA9};
    struct qrcodegen_Segment parts[2];
    parts[0] = qrcodegen_makeEci(26, name); /* UTF-8 */
    parts[1] = qrcodegen_makeBytes(word, 5, bytes);
    return parts[0].mode == qrcodegen_Mode_ECI && parts[1].bitLength == 40 &&
           qrcodegen_encodeSegmentsAdvanced(parts, 2, qrcodegen_Ecc_MEDIUM, 3, 5, qrcodegen_Mask_0, false, work, code) && drawn(29);
}
CHECK("qrcodegen_isNumeric, qrcodegen_isAlphanumeric") {
    return qrcodegen_isNumeric(str("0123")) && !qrcodegen_isNumeric(str("12a")) && qrcodegen_isAlphanumeric(str("A-1 $")) &&
           !qrcodegen_isAlphanumeric(str("abc"));
}
