#include "miniz.h"
#include <stdio.h>
#include <string.h>

static unsigned char text[6000], small[7000], again[6000];
static void fill(void) {
    for (int i = 0; i < 6000; i++) text[i] = "abcabcabd "[i % 10] + (i % 997 == 0);
}

CHECK("mz_compress, mz_uncompress, mz_compressBound") {
    mz_ulong size = sizeof small, back = sizeof again;
    fill();
    return mz_compressBound(6000) >= 6000 && mz_compress(small, &size, text, 6000) == MZ_OK && size < 300 &&
           mz_uncompress(again, &back, small, size) == MZ_OK && back == 6000 && !memcmp(text, again, 6000) &&
           mz_uncompress(again, &back, text, 100) != MZ_OK;
}
CHECK("mz_compress2") {
    mz_ulong stored = sizeof small, best = sizeof small;
    fill();
    return mz_compress2(small, &stored, text, 6000, MZ_NO_COMPRESSION) == MZ_OK && stored > 6000 &&
           mz_compress2(small, &best, text, 6000, MZ_UBER_COMPRESSION) == MZ_OK && best < 300;
}
CHECK("mz_deflateInit, mz_deflate, mz_deflateEnd, mz_inflateInit, mz_inflate, mz_inflateEnd, mz_stream") {
    mz_stream stream;
    memset(&stream, 0, sizeof stream);
    fill();
    if (mz_deflateInit(&stream, MZ_DEFAULT_LEVEL) != MZ_OK) return 0;
    stream.next_out = small, stream.avail_out = sizeof small;
    /* In pieces, as from a file */
    for (int at = 0; at < 6000; at += 1000) {
        stream.next_in = text + at, stream.avail_in = 1000;
        if (mz_deflate(&stream, at == 5000 ? MZ_FINISH : MZ_NO_FLUSH) != (at == 5000 ? MZ_STREAM_END : MZ_OK)) return 0;
    }
    mz_ulong size = stream.total_out;
    mz_deflateEnd(&stream);
    memset(&stream, 0, sizeof stream);
    if (mz_inflateInit(&stream) != MZ_OK) return 0;
    stream.next_in = small, stream.avail_in = size;
    stream.next_out = again, stream.avail_out = sizeof again;
    int state = mz_inflate(&stream, MZ_SYNC_FLUSH);
    return mz_inflateEnd(&stream) == MZ_OK && state == MZ_STREAM_END && !memcmp(text, again, 6000);
}
CHECK("mz_crc32, mz_adler32") {
    const unsigned char *digits = (const unsigned char *)str("123456789");
    return mz_crc32(MZ_CRC32_INIT, digits, 9) == 0xCBF43926 && mz_adler32(MZ_ADLER32_INIT, digits, 9) == 0x091E01DE;
}
CHECK("mz_version, mz_error") {
    return mz_version()[0] >= '1' && same(mz_error(MZ_DATA_ERROR), "data error");
}
CHECK("mz_zip_writer_init_file, mz_zip_writer_add_mem, mz_zip_writer_finalize_archive, mz_zip_writer_end, mz_zip_reader_init_file, mz_zip_reader_get_num_files, mz_zip_reader_file_stat, mz_zip_reader_locate_file, mz_zip_reader_extract_to_mem, mz_zip_reader_end") {
    mz_zip_archive zip;
    memset(&zip, 0, sizeof zip);
    fill();
    if (!mz_zip_writer_init_file(&zip, "check.zip", 0) || !mz_zip_writer_add_mem(&zip, "a.txt", text, 6000, MZ_BEST_SPEED) ||
        !mz_zip_writer_add_mem(&zip, "folder/b.txt", "Hi", 2, MZ_NO_COMPRESSION) || !mz_zip_writer_finalize_archive(&zip) ||
        !mz_zip_writer_end(&zip))
        return 0;
    memset(&zip, 0, sizeof zip);
    if (!mz_zip_reader_init_file(&zip, "check.zip", 0)) return 0;
    mz_zip_archive_file_stat file;
    int good = mz_zip_reader_get_num_files(&zip) == 2 && mz_zip_reader_file_stat(&zip, 0, &file) &&
               same(file.m_filename, "a.txt") && file.m_uncomp_size == 6000 &&
               mz_zip_reader_locate_file(&zip, "folder/b.txt", NULL, 0) == 1 &&
               mz_zip_reader_locate_file(&zip, "c.txt", NULL, 0) == -1 &&
               mz_zip_reader_extract_to_mem(&zip, 0, again, sizeof again, 0) && !memcmp(text, again, 6000);
    mz_zip_reader_end(&zip);
    remove("check.zip");
    return good;
}
CHECK("mz_zip_writer_init_heap, mz_zip_writer_finalize_heap_archive, mz_zip_reader_init_mem, mz_zip_reader_extract_file_to_heap, mz_free") {
    mz_zip_archive zip;
    memset(&zip, 0, sizeof zip);
    void *data = NULL;
    size_t size = 0, length = 0;
    if (!mz_zip_writer_init_heap(&zip, 0, 0) || !mz_zip_writer_add_mem(&zip, "x", "clover", 6, MZ_BEST_COMPRESSION) ||
        !mz_zip_writer_finalize_heap_archive(&zip, &data, &size) || !mz_zip_writer_end(&zip))
        return 0;
    memset(&zip, 0, sizeof zip);
    if (!mz_zip_reader_init_mem(&zip, data, size, 0)) return 0;
    char *found = (char *)mz_zip_reader_extract_file_to_heap(&zip, "x", &length, 0);
    int good = found && length == 6 && !memcmp(found, "clover", 6);
    mz_free(found);
    mz_zip_reader_end(&zip);
    mz_free(data);
    return good;
}
CHECK("mz_zip_add_mem_to_archive_file_in_place, mz_zip_reader_extract_to_file, mz_zip_writer_add_file") {
    mz_zip_archive zip;
    memset(&zip, 0, sizeof zip);
    FILE *file = fopen("one.txt", "w");
    if (!file) return 0;
    fputs("one", file);
    fclose(file);
    if (!mz_zip_writer_init_file(&zip, "files.zip", 0) || !mz_zip_writer_add_file(&zip, "one.txt", "one.txt", NULL, 0, 6) ||
        !mz_zip_writer_finalize_archive(&zip) || !mz_zip_writer_end(&zip) ||
        !mz_zip_add_mem_to_archive_file_in_place("files.zip", "two.txt", "two", 3, NULL, 0, 6))
        return 0;
    memset(&zip, 0, sizeof zip);
    if (!mz_zip_reader_init_file(&zip, "files.zip", 0)) return 0;
    char word[8] = "";
    int good = mz_zip_reader_get_num_files(&zip) == 2 && mz_zip_reader_extract_to_file(&zip, 1, "two.txt", 0);
    mz_zip_reader_end(&zip);
    file = fopen("two.txt", "r");
    if (file) {
        good = good && fgets(word, sizeof word, file) && same(word, "two");
        fclose(file);
    }
    remove("one.txt"), remove("two.txt"), remove("files.zip");
    return good;
}
CHECK("mz_zip_get_last_error, mz_zip_get_error_string") {
    mz_zip_archive zip;
    memset(&zip, 0, sizeof zip);
    return !mz_zip_reader_init_file(&zip, "missing.zip", 0) && mz_zip_get_last_error(&zip) == MZ_ZIP_FILE_OPEN_FAILED &&
           same(mz_zip_get_error_string(MZ_ZIP_FILE_OPEN_FAILED), "file open failed");
}
CHECK("tdefl_compress_mem_to_heap, tinfl_decompress_mem_to_heap, tinfl_decompress_mem_to_mem") {
    size_t size, back;
    fill();
    void *packed = tdefl_compress_mem_to_heap(text, 6000, &size, TDEFL_DEFAULT_MAX_PROBES);
    void *whole_text = tinfl_decompress_mem_to_heap(packed, size, &back, 0);
    int good = packed && whole_text && back == 6000 && !memcmp(whole_text, text, 6000) &&
               tinfl_decompress_mem_to_mem(again, sizeof again, packed, size, 0) == 6000;
    mz_free(packed);
    mz_free(whole_text);
    return good;
}
CHECK("tdefl_write_image_to_png_file_in_memory") {
    size_t size;
    const unsigned char pixels[] = {255, 0, 0, 0, 255, 0, 0, 0, 255, 9, 9, 9};
    unsigned char *png = (unsigned char *)tdefl_write_image_to_png_file_in_memory(pixels, 2, 2, 3, &size);
    int good = png && size > 60 && png[0] == 0x89 && png[1] == 'P' && png[19] == 2;
    mz_free(png);
    return good;
}
