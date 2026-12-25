/* The heavy sums of Ostinato's two listeners: convolutions, four numbers at a time.
   clang --target=wasm32 -O3 -msimd128 -nostdlib -Wl,--no-entry -Wl,--export-memory -o conv.wasm conv.c */
#include <wasm_simd128.h>
typedef __SIZE_TYPE__ size_t;
#define OUT __attribute__((visibility("default")))
extern unsigned char __heap_base; static size_t top = 0;
OUT size_t grab(size_t n) { if (!top) top = ((size_t)&__heap_base + 63) & ~63u; size_t at = top; top += (n + 63) & ~63u; size_t have = __builtin_wasm_memory_size(0) * 65536u; if (top > have && __builtin_wasm_memory_grow(0, (top - have + 65535u) / 65536u) == (size_t)-1) return 0; return at; }
OUT size_t mark(void) { return top; }
OUT void release(size_t at) { top = at; }
/* n taps, each a vector of `ci` inputs, onto up to 32 outputs at once. A tap's weights are at w + k * ci * width. */
static inline void taps(const float *const *in, const int *k, int n, int ci, const float *w, const float *bias, float *out, int width) {
  const int V = width / 4; v128_t a[8]; for (int v = 0; v < V; v++) a[v] = wasm_v128_load(bias + v * 4);
  for (int t = 0; t < n; t++) { const float *x = in[t]; const float *q = w + (size_t)k[t] * ci * width; for (int c = 0; c < ci; c++, q += width) { const v128_t s = wasm_v128_load32_splat(x + c); for (int v = 0; v < V; v++) a[v] = wasm_f32x4_add(a[v], wasm_f32x4_mul(s, wasm_v128_load(q + v * 4))); } }
  for (int v = 0; v < V; v++) wasm_v128_store(out + v * 4, a[v]);
}
static void spot(const float *const *in, const int *k, int n, int ci, const float *w, const float *bias, float *out, int co, int K) {
  int o = 0; for (; o + 32 <= co; o += 32) taps(in, k, n, ci, w + (size_t)o * K * ci, bias + o, out + o, 32); for (; o + 16 <= co; o += 16) taps(in, k, n, ci, w + (size_t)o * K * ci, bias + o, out + o, 16); for (; o < co; o += 4) taps(in, k, n, ci, w + (size_t)o * K * ci, bias + o, out + o, 4);
}
/* A plain convolution. Pictures are rows × columns × channels. `py` and `px` are how far the kernel hangs over the start. */
OUT void conv(const float *x, int H, int W, int ci, float *y, int OH, int OW, int co, const float *w, const float *bias, int kh, int kw, int sy, int sx, int dy, int dx, int py, int px) {
  const float *in[64]; int k[64];
  for (int r = 0; r < OH; r++) for (int c = 0; c < OW; c++) { int n = 0; for (int i = 0; i < kh; i++) { const int a = r * sy + i * dy - py; if (a < 0 || a >= H) continue; for (int j = 0; j < kw; j++) { const int b = c * sx + j * dx - px; if (b < 0 || b >= W) continue; in[n] = x + ((size_t)a * W + b) * ci; k[n++] = i * kw + j; } } spot(in, k, n, ci, w, bias, y + ((size_t)r * OW + c) * co, co, kh * kw); }
}
/* The other way round: a 5 × 5 kernel that doubles the size. Output 2i + k - 1 hears input i. */
OUT void grow(const float *x, int H, int W, int ci, float *y, int co, const float *w, const float *bias) {
  const float *in[9]; int k[9]; const int OW = W * 2;
  for (int r = 0; r < H * 2; r++) for (int c = 0; c < OW; c++) { int n = 0; for (int i = (r + 1) & 1; i < 5; i += 2) { const int a = (r + 1 - i) / 2; if (r + 1 - i < 0 || a >= H) continue; for (int j = (c + 1) & 1; j < 5; j += 2) { const int b = (c + 1 - j) / 2; if (c + 1 - j < 0 || b >= W) continue; in[n] = x + ((size_t)a * W + b) * ci; k[n++] = i * 5 + j; } } spot(in, k, n, ci, w, bias, y + ((size_t)r * OW + c) * co, co, 25); }
}
static inline v128_t expo(v128_t x) {
  x = wasm_f32x4_max(wasm_f32x4_min(x, wasm_f32x4_splat(87.f)), wasm_f32x4_splat(-87.f)); const v128_t n = wasm_f32x4_nearest(wasm_f32x4_mul(x, wasm_f32x4_splat(1.44269504f))); v128_t r = wasm_f32x4_sub(x, wasm_f32x4_mul(n, wasm_f32x4_splat(0.693359375f))); r = wasm_f32x4_add(r, wasm_f32x4_mul(n, wasm_f32x4_splat(2.12194440e-4f)));
  v128_t p = wasm_f32x4_splat(1.9875691500e-4f); static const float c[] = {1.3981999507e-3f, 8.3334519073e-3f, 4.1665795894e-2f, 1.6666665459e-1f, 5.0000001201e-1f, 1.f, 1.f}; for (int i = 0; i < 7; i++) p = wasm_f32x4_add(wasm_f32x4_mul(p, r), wasm_f32x4_splat(c[i]));
  return wasm_f32x4_mul(p, wasm_i32x4_shl(wasm_i32x4_add(wasm_i32x4_trunc_sat_f32x4(n), wasm_i32x4_splat(127)), 23));
}
/* y = elu(x * s + o), channel by channel. */
OUT void bend(const float *x, float *y, int n, int ch, const float *s, const float *o) { const v128_t one = wasm_f32x4_splat(1.f); const v128_t z = wasm_f32x4_splat(0.f); for (int i = 0; i < n; i++) for (int c = 0; c < ch; c += 4, x += 4, y += 4) { const v128_t v = wasm_f32x4_add(wasm_f32x4_mul(wasm_v128_load(x), wasm_v128_load(s + c)), wasm_v128_load(o + c)); wasm_v128_store(y, wasm_v128_bitselect(v, wasm_f32x4_sub(expo(v), one), wasm_f32x4_gt(v, z))); } }
/* y = x * s + o */
OUT void level(float *x, int n, int ch, const float *s, const float *o) { for (int i = 0; i < n; i++) for (int c = 0; c < ch; c += 4, x += 4) wasm_v128_store(x, wasm_f32x4_add(wasm_f32x4_mul(wasm_v128_load(x), wasm_v128_load(s + c)), wasm_v128_load(o + c))); }
OUT void sigmoid(float *x, int n) { const v128_t one = wasm_f32x4_splat(1.f); for (int i = 0; i < n; i += 4) wasm_v128_store(x + i, wasm_f32x4_div(one, wasm_f32x4_add(one, expo(wasm_f32x4_neg(wasm_v128_load(x + i)))))); }
/* Side by side: a's channels, then b's. */
OUT void join(const float *a, int ca, const float *b, int cb, float *y, int n) { for (int i = 0; i < n; i++) { for (int c = 0; c < ca; c += 4) wasm_v128_store(y + c, wasm_v128_load(a + c)); for (int c = 0; c < cb; c += 4) wasm_v128_store(y + ca + c, wasm_v128_load(b + c)); a += ca; b += cb; y += ca + cb; } }
OUT void relu(float *x, int n) { const v128_t z = wasm_f32x4_splat(0.f); for (int i = 0; i < n; i += 4) wasm_v128_store(x + i, wasm_f32x4_max(wasm_v128_load(x + i), z)); }
OUT void addto(float *y, const float *x, int n) { for (int i = 0; i < n; i += 4) wasm_v128_store(y + i, wasm_f32x4_add(wasm_v128_load(y + i), wasm_v128_load(x + i))); }
/* The louder of each two neighbouring columns. */
OUT void halve(const float *x, float *y, int rows, int cols, int ch) { for (int r = 0; r < rows; r++) for (int c = 0; c < cols / 2; c++, x += 2 * ch, y += ch) for (int k = 0; k < ch; k += 4) wasm_v128_store(y + k, wasm_f32x4_max(wasm_v128_load(x + k), wasm_v128_load(x + ch + k))); }
