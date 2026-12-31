#include "nanosvg.h"
#include "nanosvgrast.h"
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

static const char *drawing = "<svg width='20' height='10' viewBox='0 0 20 10'><rect id='left' width='10' height='10' fill='#ff8000'/>"
                             "<path d='M12 2 L18 2 L18 8 L12 8 Z' fill='none' stroke='blue' stroke-width='2' opacity='.5'/></svg>";
static NSVGimage *parsed(void) {
    char text[400];
    strcpy(text, drawing);
    return nsvgParse(text, "px", 96);
}

CHECK("nsvgParse, nsvgDelete, NSVGimage, NSVGshape, NSVGpaint") {
    NSVGimage *image = parsed();
    if (!image || !image->shapes || !image->shapes->next) return 0;
    NSVGshape *left = image->shapes, *right = left->next;
    int good = image->width == 20 && image->height == 10 && same(left->id, "left") && left->fill.type == NSVG_PAINT_COLOR &&
               (left->fill.color & 0xffffff) == 0x0080ff && right->fill.type == NSVG_PAINT_NONE && right->strokeWidth == 2 &&
               right->opacity == 0.5f && !right->next;
    nsvgDelete(image);
    return good;
}
CHECK("nsvgParse: units and color names") {
    char text[] = "<svg width='1in' height='2cm'><circle cx='9' cy='9' r='5' fill='blue'/></svg>";
    NSVGimage *image = nsvgParse(text, "mm", 96);
    int good = image->width == 96 && image->shapes && near(image->shapes->bounds[2], 14 / 96.0 * 25.4) && (image->shapes->fill.color & 0xffffff) == 0xff0000;
    nsvgDelete(image);
    return good;
}
CHECK("nsvgParseFromFile") {
    FILE *file = fopen("check.svg", "w");
    if (!file) return 0;
    fputs(drawing, file);
    fclose(file);
    NSVGimage *image = nsvgParseFromFile("check.svg", "px", 96);
    int good = image && image->width == 20 && !nsvgParseFromFile("missing.svg", "px", 96);
    nsvgDelete(image);
    remove("check.svg");
    return good;
}
CHECK("nsvgDuplicatePath, NSVGpath") {
    NSVGimage *image = parsed();
    NSVGpath *path = image->shapes->paths, *copy = nsvgDuplicatePath(path);
    int good = copy && copy != path && copy->npts == path->npts && copy->closed && !memcmp(copy->pts, path->pts, 8 * sizeof(float));
    free(copy->pts);
    free(copy);
    nsvgDelete(image);
    return good;
}
CHECK("nsvgCreateRasterizer, nsvgRasterize, nsvgDeleteRasterizer") {
    NSVGimage *image = parsed();
    NSVGrasterizer *painter = nsvgCreateRasterizer();
    static unsigned char pixels[20][40][4];
    nsvgRasterize(painter, image, 0, 0, 2, pixels[0][0], 40, 20, 160);
    const unsigned char *left = pixels[10][5], *line = pixels[4][30], *hole = pixels[10][30];
    int good = left[0] == 255 && left[1] == 128 && left[2] == 0 && left[3] == 255 && line[2] == 255 && line[3] > 120 &&
               line[3] < 135 && hole[3] == 0;
    nsvgDeleteRasterizer(painter);
    nsvgDelete(image);
    return good;
}
