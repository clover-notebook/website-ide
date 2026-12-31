#include "FastNoiseLite.h"

/* Natural noise stays between -1 and 1, changes slowly, and is the same again. */
static int natural(fnl_state *noise) {
    float before = fnlGetNoise2D(noise, 0, 0), lowest = before, highest = before;
    for (int i = 1; i < 2000; i++) {
        float value = fnlGetNoise2D(noise, i * 0.5f, i * 0.25f);
        if (!(value >= -1.01f && value <= 1.01f) || value != fnlGetNoise2D(noise, i * 0.5f, i * 0.25f)) return 0;
        if (value < lowest) lowest = value;
        if (value > highest) highest = value;
    }
    return highest - lowest > 0.5f;
}

CHECK("fnlCreateState, fnlGetNoise2D") {
    fnl_state noise = fnlCreateState(), other = fnlCreateState();
    other.seed = 7;
    return noise.seed == 1337 && noise.frequency == 0.01f && natural(&noise) &&
           fnlGetNoise2D(&noise, 12, 34) != fnlGetNoise2D(&other, 12, 34);
}
CHECK("fnlGetNoise3D") {
    fnl_state noise = fnlCreateState();
    noise.rotation_type_3d = FNL_ROTATION_IMPROVE_XY_PLANES;
    float a = fnlGetNoise3D(&noise, 10, 20, 30), b = fnlGetNoise3D(&noise, 10, 20, 60);
    return a != b && a > -1 && a < 1 && b > -1 && b < 1 && a == fnlGetNoise3D(&noise, 10, 20, 30);
}
CHECK("fnlDomainWarp2D, fnlDomainWarp3D") {
    fnl_state warp = fnlCreateState();
    warp.domain_warp_amp = 30;
    FNLfloat x = 10, y = 20, u = 10, v = 20, w = 30;
    fnlDomainWarp2D(&warp, &x, &y);
    fnlDomainWarp3D(&warp, &u, &v, &w);
    return x != 10 && y != 20 && x > -30 && x < 50 && (u != 10 || v != 20 || w != 30);
}
CHECK("fnl_noise_type") {
    const fnl_noise_type types[] = {FNL_NOISE_OPENSIMPLEX2, FNL_NOISE_OPENSIMPLEX2S, FNL_NOISE_CELLULAR,
                                    FNL_NOISE_PERLIN,       FNL_NOISE_VALUE_CUBIC,   FNL_NOISE_VALUE};
    fnl_state noise = fnlCreateState();
    noise.frequency = 0.05f;
    for (int i = 0; i < 6; i++) {
        noise.noise_type = types[i];
        if (!natural(&noise)) return 0;
    }
    return 1;
}
CHECK("fnl_fractal_type") {
    const fnl_fractal_type types[] = {FNL_FRACTAL_FBM, FNL_FRACTAL_RIDGED, FNL_FRACTAL_PINGPONG};
    fnl_state noise = fnlCreateState();
    noise.octaves = 5;
    for (int i = 0; i < 3; i++) {
        noise.fractal_type = types[i];
        if (!natural(&noise)) return 0;
    }
    return 1;
}
CHECK("fnl_cellular_distance_func, fnl_cellular_return_type") {
    fnl_state cells = fnlCreateState();
    cells.noise_type = FNL_NOISE_CELLULAR;
    cells.cellular_distance_func = FNL_CELLULAR_DISTANCE_MANHATTAN;
    cells.cellular_return_type = FNL_CELLULAR_RETURN_TYPE_CELLVALUE;
    /* The value of a cell is the same everywhere in it. */
    int borders = 0;
    for (int i = 0; i < 2000; i++) borders += fnlGetNoise2D(&cells, i * 0.5f, 0) != fnlGetNoise2D(&cells, i * 0.5f + 0.5f, 0);
    return borders > 3 && borders < 40 && natural(&cells);
}
