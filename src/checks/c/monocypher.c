#include "monocypher.h"
#include <string.h>

/* The key 0, 1, 2 and so on. Real keys must be random. */
static uint8_t key[64], other[64];
static void fill(void) {
    for (int i = 0; i < 64; i++) key[i] = i, other[i] = i * 7 + 1;
}
/* Compares the first bytes with digits, such as "ba80". */
static int is(const uint8_t *bytes, const char *digits) {
    for (int i = 0; digits[i]; i++) {
        int half = i % 2 ? bytes[i / 2] & 15 : bytes[i / 2] >> 4;
        if ("0123456789abcdef"[half] != digits[i]) return 0;
    }
    return 1;
}
static const uint8_t *abc(void) { return (const uint8_t *)str("abc"); }

CHECK("crypto_aead_lock, crypto_aead_unlock") {
    uint8_t text[20], locked[20], opened[20], mac[16];
    fill();
    memset(text, 'x', 20);
    crypto_aead_lock(locked, mac, key, other, abc(), 3, text, 20);
    int good = memcmp(locked, text, 20) && !crypto_aead_unlock(opened, mac, key, other, abc(), 3, locked, 20) &&
               !memcmp(opened, text, 20);
    locked[3] ^= 1;
    return good && crypto_aead_unlock(opened, mac, key, other, abc(), 3, locked, 20) == -1;
}
CHECK("crypto_aead_init_x, crypto_aead_init_djb, crypto_aead_init_ietf, crypto_aead_write, crypto_aead_read") {
    fill();
    for (int way = 0; way < 3; way++) {
        crypto_aead_ctx writer, reader;
        void (*start)(crypto_aead_ctx *, const uint8_t *, const uint8_t *) =
            way == 0 ? crypto_aead_init_x : way == 1 ? crypto_aead_init_djb : crypto_aead_init_ietf;
        start(&writer, key, other);
        start(&reader, key, other);
        for (int part = 0; part < 3; part++) {
            uint8_t locked[3], opened[3], mac[16];
            crypto_aead_write(&writer, locked, mac, 0, 0, abc(), 3);
            if (crypto_aead_read(&reader, opened, mac, 0, 0, locked, 3) || memcmp(opened, abc(), 3)) return 0;
        }
    }
    return 1;
}
CHECK("crypto_blake2b, crypto_blake2b_init, crypto_blake2b_update, crypto_blake2b_final") {
    /* The example of RFC 7693 */
    uint8_t hash[64], again[64];
    crypto_blake2b_ctx parts;
    crypto_blake2b(hash, 64, abc(), 3);
    crypto_blake2b_init(&parts, 64);
    crypto_blake2b_update(&parts, abc(), 1);
    crypto_blake2b_update(&parts, abc() + 1, 2);
    crypto_blake2b_final(&parts, again);
    return is(hash, "ba80a53f981c4d0d6a2797b69f12f6e94c212f14685ac4b74b12bb6fdbffa2d1") && !memcmp(hash, again, 64);
}
CHECK("crypto_blake2b_keyed, crypto_blake2b_keyed_init") {
    uint8_t hash[64], again[64];
    crypto_blake2b_ctx parts;
    fill();
    crypto_blake2b_keyed(hash, 64, key, 64, 0, 0);
    crypto_blake2b_keyed_init(&parts, 64, key, 64);
    crypto_blake2b_final(&parts, again);
    return is(hash, "10ebb67700b1868efb4417987acf4690ae9d972fb7a590c2f02871799aaa4786") && !memcmp(hash, again, 64);
}
CHECK("crypto_argon2, crypto_argon2_config, crypto_argon2_inputs") {
    static uint64_t area[64 * 128];
    uint8_t hash[32], again[32];
    fill();
    crypto_argon2_config how = {CRYPTO_ARGON2_ID, 64, 3, 1};
    crypto_argon2_inputs from = {abc(), key, 3, 16};
    crypto_argon2(hash, 32, area, how, from, crypto_argon2_no_extras);
    crypto_argon2(again, 32, area, how, from, crypto_argon2_no_extras);
    from.salt = other;
    int good = !memcmp(hash, again, 32);
    crypto_argon2(again, 32, area, how, from, crypto_argon2_no_extras);
    return good && memcmp(hash, again, 32);
}
CHECK("crypto_x25519, crypto_x25519_public_key") {
    /* RFC 7748, 6.1: both sides find the same secret. */
    uint8_t ada[32], alan[32], one[32], two[32];
    fill();
    crypto_x25519_public_key(ada, key);
    crypto_x25519_public_key(alan, other);
    crypto_x25519(one, key, alan);
    crypto_x25519(two, other, ada);
    return is(ada, "8f40c5adb68f25624ae5b214ea767a6ec94d829d3d7b5e1ad1ba6f3e2138285f") && !memcmp(one, two, 32);
}
CHECK("crypto_eddsa_key_pair, crypto_eddsa_sign, crypto_eddsa_check") {
    uint8_t secret[64], open[32], signature[64], seed[32];
    fill();
    memcpy(seed, key, 32);
    crypto_eddsa_key_pair(secret, open, seed);
    crypto_eddsa_sign(signature, secret, abc(), 3);
    return !crypto_eddsa_check(signature, open, abc(), 3) && crypto_eddsa_check(signature, open, abc(), 2) == -1;
}
CHECK("crypto_eddsa_to_x25519, crypto_x25519_to_eddsa") {
    uint8_t secret[64], open[32], there[32], back[32], seed[32];
    fill();
    memcpy(seed, key, 32);
    crypto_eddsa_key_pair(secret, open, seed);
    crypto_eddsa_to_x25519(there, open);
    crypto_x25519_to_eddsa(back, there);
    /* The sign of the point is lost on the way. */
    back[31] ^= (back[31] ^ open[31]) & 0x80;
    return !memcmp(back, open, 32);
}
CHECK("crypto_elligator_key_pair, crypto_elligator_map, crypto_elligator_rev") {
    uint8_t hidden[32], secret[32], seed[32], point[32], expected[32], again[32];
    fill();
    memcpy(seed, other, 32);
    crypto_elligator_key_pair(hidden, secret, seed);
    crypto_elligator_map(point, hidden);
    crypto_x25519_dirty_small(expected, secret);
    return !memcmp(point, expected, 32) && !crypto_elligator_rev(again, point, 0);
}
CHECK("crypto_chacha20_djb, crypto_chacha20_ietf, crypto_chacha20_x, crypto_chacha20_h") {
    uint8_t locked[64], opened[64], zero[64], hashed[32];
    fill();
    memset(zero, 0, 64);
    memset(key, 0, 64);
    if (crypto_chacha20_djb(locked, 0, 64, key, zero, 0) != 1 ||
        !is(locked, "76b8e0ada0f13d90405d6ae55386bd28bdd219b8a08ded1aa836efcc8b770dc7"))
        return 0;
    crypto_chacha20_ietf(opened, locked, 64, key, zero, 0);
    if (memcmp(opened, zero, 64)) return 0;
    crypto_chacha20_x(locked, abc(), 3, key, other, 0);
    crypto_chacha20_x(opened, locked, 3, key, other, 0);
    crypto_chacha20_h(hashed, key, other);
    return !memcmp(opened, abc(), 3) && memcmp(hashed, zero, 32);
}
CHECK("crypto_poly1305, crypto_poly1305_init, crypto_poly1305_update, crypto_poly1305_final") {
    uint8_t mac[16], again[16];
    crypto_poly1305_ctx parts;
    fill();
    crypto_poly1305(mac, abc(), 3, key);
    crypto_poly1305_init(&parts, key);
    crypto_poly1305_update(&parts, abc(), 2);
    crypto_poly1305_update(&parts, abc() + 2, 1);
    crypto_poly1305_final(&parts, again);
    return !memcmp(mac, again, 16);
}
CHECK("crypto_verify16, crypto_verify32, crypto_verify64, crypto_wipe") {
    uint8_t copy[64], zero[64] = {0};
    fill();
    memcpy(copy, key, 64);
    copy[63] ^= 1;
    int good = !crypto_verify16(copy, key) && !crypto_verify32(copy, key) && crypto_verify64(copy, key) == -1;
    crypto_wipe(copy, 64);
    return good && !memcmp(copy, zero, 64);
}
