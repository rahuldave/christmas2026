#include <metal_stdlib>
using namespace metal;

struct alignas(16) Frame {
  float2 resolution;
  float time;
  float dpr;
  float2 pointer;
  float seed;
  float pad0;
};
static_assert(sizeof(Frame) == 32, "");

struct alignas(16) Params {
  float f_0;
  float f_1;
  float f_2;
  float f_3;
  float f_4;
  uint f_5;
  uint f_6;
  uint f_7;
};
static_assert(__builtin_offsetof(Params, f_0) == 0, "");
static_assert(__builtin_offsetof(Params, f_1) == 4, "");
static_assert(__builtin_offsetof(Params, f_2) == 8, "");
static_assert(__builtin_offsetof(Params, f_3) == 12, "");
static_assert(__builtin_offsetof(Params, f_4) == 16, "");
static_assert(__builtin_offsetof(Params, f_5) == 20, "");
static_assert(__builtin_offsetof(Params, f_6) == 24, "");
static_assert(__builtin_offsetof(Params, f_7) == 28, "");
static_assert(sizeof(Params) == 32, "");

static inline __attribute__((unused)) int _s_add(int a, int b) { return as_type<int>(as_type<uint>(a) + as_type<uint>(b)); }
#define _SW(V, U) static inline __attribute__((unused)) V _s_add(V a, V b){return as_type<V>(as_type<U>(a) + as_type<U>(b));} static inline __attribute__((unused)) V _s_add(V a, int b){return _s_add(a,V(b));} static inline __attribute__((unused)) V _s_add(int a, V b){return _s_add(V(a),b);}
_SW(int2, uint2) _SW(int3, uint3) _SW(int4, uint4)
#undef _SW

static inline __attribute__((unused)) float _s_sign(float x) { return x > 0.0f ? 1.0f : (x < 0.0f ? -1.0f : 0.0f); }
#define _SSF(V) static inline __attribute__((unused)) V _s_sign(V x){return select(select(V(0.0f),V(-1.0f),x<V(0.0f)),V(1.0f),x>V(0.0f));}
_SSF(float2) _SSF(float3) _SSF(float4)
#undef _SSF
static inline __attribute__((unused)) int _s_sign(int x) { return (x > 0) - (x < 0); }
#define _SS(V) static inline __attribute__((unused)) V _s_sign(V x){return select(select(V(0),V(-1),x<0),V(1),x>0);}
_SS(int2) _SS(int3) _SS(int4)
#undef _SS

static inline __attribute__((unused)) float _s_len(float x) { return abs(x); }
template<typename T> static inline auto _s_len(T x) -> decltype(length(x)) { return length(x); }

static inline __attribute__((unused)) int _s_i32(float x) { return isnan(x) ? 0 : (x >= 2147483648.0f ? 0x7fffff80 : (x <= -2147483648.0f ? (-2147483647 - 1) : int(x))); }
static inline __attribute__((unused)) int2 _s_i32(float2 x) { return int2(_s_i32(x.x), _s_i32(x.y)); }
static inline __attribute__((unused)) int3 _s_i32(float3 x) { return int3(_s_i32(x.x), _s_i32(x.y), _s_i32(x.z)); }
static inline __attribute__((unused)) int4 _s_i32(float4 x) { return int4(_s_i32(x.x), _s_i32(x.y), _s_i32(x.z), _s_i32(x.w)); }

static inline __attribute__((unused)) uint _s_u32(float x) { return (isnan(x) || x <= 0.0f) ? 0u : (x >= 4294967296.0f ? 0xffffff00u : uint(x)); }
static inline __attribute__((unused)) uint2 _s_u32(float2 x) { return uint2(_s_u32(x.x), _s_u32(x.y)); }
static inline __attribute__((unused)) uint3 _s_u32(float3 x) { return uint3(_s_u32(x.x), _s_u32(x.y), _s_u32(x.z)); }
static inline __attribute__((unused)) uint4 _s_u32(float4 x) { return uint4(_s_u32(x.x), _s_u32(x.y), _s_u32(x.z), _s_u32(x.w)); }

constant float _c1 = 6.2831854820251465f;
static uint3 _sf_0(uint3 v0);
static float _sf_1(uint v0);
static uint2 _sf_2(float2 v0);
static float _sf_3(float2 v0);
static float2 _sf_4(float2 v0);
static float3 _sf_8(float3 v0);
static float2 _sf_15(float2 v0, float v1);
static float3 _sf_18(float3 v0);
static float _sf_30(float2 v0, float v1, constant Frame &_f);
static float _sf_32(float3 v0, float3 v1, float3 v2, float v3);
static float _sf_33(float3 v0, float3 v1, float3 v2, float3 v3);
static float _sf_34(float3 v0, float3 v1, float3 v2, float v3, float v4);
static float _sf_35(float3 v0, float3 v1, float v2, float v3, float v4);
static float2 _sf_36(float2 v0, float v1, float v2);
static float3 _sf_37(float3 v0, float v1);
static float _sf_38(float3 v0, float3 v1, float v2);
static float3 _sf_39(uint v0);
static float3 _sf_40(uint v0);
static float2 _sf_41(float3 v0, float3 v1, thread uint &_b);
static float3 _sf_42(float3 v0, float3 v1);
static float3 _sf_43(float3 v0, float v1);
static float3 _sf_44(constant Params &_p);
static float3 _sf_45(uint v0, constant Params &_p);
static float3 _sf_46(float3 v0, float3 v1, float v2, float3 v3, constant Frame &_f, constant Params &_p);
static float4 _sf_47(float2 v0, float2 v1, constant Frame &_f, constant Params &_p, thread uint &_b);

static uint3 _sf_0(uint3 v0) {
  uint3 v1 = (v0 * 1664525u) + 1013904223u;
  v1.x += v1.y * v1.z;
  v1.y += v1.z * v1.x;
  v1.z += v1.x * v1.y;
  v1 = v1 ^ (v1 >> (uint3(16u) & 31u));
  v1.x += v1.y * v1.z;
  v1.y += v1.z * v1.x;
  v1.z += v1.x * v1.y;
  return v1;
}

static float _sf_1(uint v0) {
  return float(v0 >> (8u & 31u)) * 5.960464477539063e-8f;
}

static uint2 _sf_2(float2 v0) {
  return uint2(_s_add(_s_i32(floor(v0)), int2(32768)));
}

static float _sf_3(float2 v0) {
  uint3 v1 = _sf_0(uint3(_sf_2(v0), 7919u));
  return _sf_1(v1.x);
}

static float2 _sf_4(float2 v0) {
  uint3 v1 = _sf_0(uint3(_sf_2(v0), 104729u));
  return float2(_sf_1(v1.x), _sf_1(v1.y));
}

static float3 _sf_8(float3 v0) {
  uint3 v1 = _sf_0(uint3(_s_add(_s_i32(floor(v0)), int3(32768))) ^ uint3(2654435769u));
  return float3(_sf_1(v1.x), _sf_1(v1.y), _sf_1(v1.z));
}

static float2 _sf_15(float2 v0, float v1) {
  float v2 = cos(v1);
  float v3 = sin(v1);
  return float2((v2 * v0.x) - (v3 * v0.y), (v3 * v0.x) + (v2 * v0.y));
}

static float3 _sf_18(float3 v0) {
  float3 v1 = max(v0, float3(0.0f));
  float3 v2 = v1 * 12.920000076293945f;
  float3 v3 = (1.0549999475479126f * pow(v1, float3(0.4166666567325592f))) - 0.054999999701976776f;
  return select(v3, v2, v1 <= float3(0.0031308000907301903f));
}

static float _sf_30(float2 v0, float v1, constant Frame &_f) {
  uint3 v2 = _sf_0(uint3(_s_u32(floor(v0)), _s_u32(_f.seed) + 77u));
  return ((_sf_1(v2.x) + _sf_1(v2.y)) - 1.0f) * v1;
}

static float _sf_32(float3 v0, float3 v1, float3 v2, float v3) {
  float3 v4 = v0 - v2;
  float v5 = dot(v4, v1);
  float v6 = ((v5 * v5) - dot(v4, v4)) + (v3 * v3);
  if (v6 < 0.0f) {
  return 100.0f;
}
  float v7 = (-v5) - sqrt(v6);
  if (v7 > 0.0010000000474974513f) {
  return v7;
}
  float v8 = (-v5) + sqrt(v6);
  return select(100.0f, v8, v8 > 0.0010000000474974513f);
}

static float _sf_33(float3 v0, float3 v1, float3 v2, float3 v3) {
  float3 v4 = select(float3((-9.999999974752427e-7f)), float3(9.999999974752427e-7f), v1 >= float3(0.0f));
  float3 v5 = select(v1, v4, abs(v1) < float3(9.999999974752427e-7f));
  float3 v6 = ((v2 - v3) - v0) / v5;
  float3 v7 = ((v2 + v3) - v0) / v5;
  float3 v8 = min(v6, v7);
  float3 v9 = max(v6, v7);
  float v10 = max(v8.x, max(v8.y, v8.z));
  float v11 = min(v9.x, min(v9.y, v9.z));
  return select(100.0f, v10, (v10 > 0.0010000000474974513f) && (v11 >= v10));
}

static float _sf_34(float3 v0, float3 v1, float3 v2, float v3, float v4) {
  float3 v5 = v0 - v2;
  float v6 = v4 - v5.y;
  float v7 = v3 / v4;
  float v8 = dot(v1.xz, v1.xz) - (((v7 * v7) * v1.y) * v1.y);
  float v9 = dot(v5.xz, v1.xz) + (((v7 * v7) * v6) * v1.y);
  float v10 = dot(v5.xz, v5.xz) - (((v7 * v7) * v6) * v6);
  float v11 = (v9 * v9) - (v8 * v10);
  float v12 = 100.0f;
  if ((v11 >= 0.0f) && (abs(v8) > 9.999999974752427e-7f)) {
  float v13 = sqrt(v11);
  float v14 = ((-v9) - v13) / v8;
  float v15 = ((-v9) + v13) / v8;
  float v16 = v5.y + (v14 * v1.y);
  float v17 = v5.y + (v15 * v1.y);
  if (((v14 > 0.0010000000474974513f) && (v16 >= 0.0f)) && (v16 <= v4)) {
  v12 = v14;
}
  if (((v15 > 0.0010000000474974513f) && (v17 >= 0.0f)) && (v17 <= v4)) {
  v12 = min(v12, v15);
}
}
  if (abs(v1.y) > 9.999999974752427e-7f) {
  float v18 = (-v5.y) / v1.y;
  if ((v18 > 0.0010000000474974513f) && (_s_len(v5.xz + (v18 * v1.xz)) <= v3)) {
  v12 = min(v12, v18);
}
}
  return v12;
}

static float _sf_35(float3 v0, float3 v1, float v2, float v3, float v4) {
  float v5 = dot(v1.xz, v1.xz);
  float v6 = dot(v0.xz, v1.xz);
  float v7 = dot(v0.xz, v0.xz) - (v2 * v2);
  float v8 = (v6 * v6) - (v5 * v7);
  float v9 = 100.0f;
  if ((v8 >= 0.0f) && (v5 > 9.999999974752427e-7f)) {
  float v10 = ((-v6) - sqrt(v8)) / v5;
  float v11 = v0.y + (v1.y * v10);
  if (((v10 > 0.0010000000474974513f) && (v11 >= v3)) && (v11 <= v4)) {
  v9 = v10;
}
}
  if (abs(v1.y) > 9.999999974752427e-7f) {
  float v12 = (v4 - v0.y) / v1.y;
  if ((v12 > 0.0010000000474974513f) && (_s_len(v0.xz + (v1.xz * v12)) <= v2)) {
  v9 = min(v9, v12);
}
}
  return v9;
}

static float2 _sf_36(float2 v0, float v1, float v2) {
  return select(v0, float2(v1, v2), v1 < v0.x);
}

static float3 _sf_37(float3 v0, float v1) {
  return float3(_sf_15(v0.xy, v1), v0.z);
}

static float _sf_38(float3 v0, float3 v1, float v2) {
  float3 v3 = float3(0.4699999988079071f + (v2 * 0.14499999582767487f), 0.6399999856948853f, (-0.23999999463558197f));
  float v4 = v2 * 0.6399999856948853f;
  return _sf_33(_sf_37(v0 - v3, v4), _sf_37(v1, v4), float3(0.0f), float3(0.20000000298023224f, 0.03200000151991844f, 0.30000001192092896f));
}

static float3 _sf_39(uint v0) {
  if (v0 == 0u) {
  return float3((-0.47999998927116394f), 0.2800000011920929f, 0.6000000238418579f);
}
  if (v0 == 1u) {
  return float3((-0.03999999910593033f), 0.2549999952316284f, 0.7400000095367432f);
}
  return float3(0.4000000059604645f, 0.23999999463558197f, 0.6100000143051147f);
}

static float3 _sf_40(uint v0) {
  if (v0 == 0u) {
  return float3(0.15000000596046448f, 0.1599999964237213f, 0.14499999582767487f);
}
  if (v0 == 1u) {
  return float3(0.14499999582767487f, 0.12999999523162842f, 0.14000000059604645f);
}
  return float3(0.1599999964237213f, 0.11500000208616257f, 0.14000000059604645f);
}

static float2 _sf_41(float3 v0, float3 v1, thread uint &_b) {
  float2 v2 = float2(100.0f, 0.0f);
  v2 = _sf_36(v2, _sf_35(v0, v1, 1.100000023841858f, (-0.20000000298023224f), 0.014999999664723873f), 1.0f);
  v2 = _sf_36(v2, _sf_35(v0, v1, 1.125f, (-0.04500000178813934f), 0.014999999664723873f), 2.0f);
  v2 = _sf_36(v2, _sf_35(v0, v1, 1.059999942779541f, 0.014999999664723873f, 0.11500000208616257f), 3.0f);
  v2 = _sf_36(v2, _sf_34(v0, v1, float3((-0.3499999940395355f), 0.1899999976158142f, (-0.07999999821186066f)), 0.5699999928474426f, 0.8999999761581421f), 4.0f);
  v2 = _sf_36(v2, _sf_34(v0, v1, float3((-0.3499999940395355f), 0.6899999976158142f, (-0.07999999821186066f)), 0.4300000071525574f, 0.7699999809265137f), 5.0f);
  v2 = _sf_36(v2, _sf_34(v0, v1, float3((-0.3499999940395355f), 1.149999976158142f, (-0.07999999821186066f)), 0.30000001192092896f, 0.6800000071525574f), 6.0f);
  v2 = _sf_36(v2, _sf_33(v0, v1, float3(0.4699999988079071f, 0.3400000035762787f, (-0.23999999463558197f)), float3(0.27000001072883606f, 0.22499999403953552f, 0.25f)), 7.0f);
  v2 = _sf_36(v2, _sf_38(v0, v1, (-1.0f)), 8.0f);
  v2 = _sf_36(v2, _sf_38(v0, v1, 1.0f), 9.0f);
  v2 = _sf_36(v2, _sf_33(v0, v1, float3(0.6499999761581421f, 0.7599999904632568f, (-0.3499999940395355f)), float3(0.04800000041723251f, 0.1599999964237213f, 0.054999999701976776f)), 10.0f);
  float3 v3 = float3((-0.3499999940395355f), 1.8899999856948853f, (-0.07999999821186066f));
  v2 = _sf_36(v2, _sf_33(v0, v1, v3, float3(0.03200000151991844f, 0.14499999582767487f, 0.03200000151991844f)), 11.0f);
  v2 = _sf_36(v2, _sf_33(v0, v1, v3, float3(0.10999999940395355f, 0.03200000151991844f, 0.03200000151991844f)), 11.0f);
  v2 = _sf_36(v2, _sf_33(_sf_37(v0 - v3, 0.7799999713897705f), _sf_37(v1, 0.7799999713897705f), float3(0.0f), float3(0.02500000037252903f, 0.10000000149011612f, 0.02500000037252903f)), 11.0f);
  v2 = _sf_36(v2, _sf_33(_sf_37(v0 - v3, (-0.7799999713897705f)), _sf_37(v1, (-0.7799999713897705f)), float3(0.0f), float3(0.02500000037252903f, 0.10000000149011612f, 0.02500000037252903f)), 11.0f);
{
  uint v4 = 0u;
  for (; v4 < 3u; v4 += 1u) {
  if (_b >= 256u) { break; }
  _b++;
  v2 = _sf_36(v2, _sf_33(v0, v1, _sf_39(v4), _sf_40(v4)), 20.0f + float(v4));
  }
}
  return v2;
}

static float3 _sf_42(float3 v0, float3 v1) {
  float3 v2 = abs(v0 / v1);
  if ((v2.x > v2.y) && (v2.x > v2.z)) {
  return float3(_s_sign(v0.x), 0.0f, 0.0f);
}
  if (v2.y > v2.z) {
  return float3(0.0f, _s_sign(v0.y), 0.0f);
}
  return float3(0.0f, 0.0f, _s_sign(v0.z));
}

static float3 _sf_43(float3 v0, float v1) {
  if (v1 < 4.0f) {
  float v2 = select(0.014999999664723873f, 0.11500000208616257f, v1 > 2.5f);
  if (abs(v0.y - v2) < 0.0020000000949949026f) {
  return float3(0.0f, 1.0f, 0.0f);
}
  return normalize(float3(v0.x, 0.0f, v0.z));
}
  if (v1 < 7.0f) {
  float v3 = 0.1899999976158142f;
  float v4 = 0.8999999761581421f;
  float v5 = 0.5699999928474426f;
  if (v1 > 4.5f) {
  v3 = 0.6899999976158142f;
  v4 = 0.7699999809265137f;
  v5 = 0.4300000071525574f;
}
  if (v1 > 5.5f) {
  v3 = 1.149999976158142f;
  v4 = 0.6800000071525574f;
  v5 = 0.30000001192092896f;
}
  float v6 = (v3 + v4) - v0.y;
  float v7 = v5 / v4;
  return normalize(float3(v0.x + 0.3499999940395355f, (v7 * v7) * v6, v0.z + 0.07999999821186066f));
}
  if (v1 < 7.5f) {
  return _sf_42(v0 - float3(0.4699999988079071f, 0.3400000035762787f, (-0.23999999463558197f)), float3(0.27000001072883606f, 0.22499999403953552f, 0.25f));
}
  if (v1 < 9.5f) {
  float v8 = select((-1.0f), 1.0f, v1 > 8.5f);
  return float3(v8 * sin(0.6399999856948853f), cos(0.6399999856948853f), 0.0f);
}
  if (v1 < 10.5f) {
  return _sf_42(v0 - float3(0.6499999761581421f, 0.7599999904632568f, (-0.3499999940395355f)), float3(0.04800000041723251f, 0.1599999964237213f, 0.054999999701976776f));
}
  if (v1 < 11.5f) {
  return normalize((v0 - float3((-0.3499999940395355f), 1.8899999856948853f, (-0.07999999821186066f))) + float3(0.0f, 0.009999999776482582f, 0.05000000074505806f));
}
  uint v9 = _s_u32(v1 - 20.0f);
  return _sf_42(v0 - _sf_39(v9), _sf_40(v9));
}

static float3 _sf_44(constant Params &_p) {
  if (_p.f_6 == 1u) {
  return float3(0.07500000298023224f, 0.1899999976158142f, 0.14499999582767487f);
}
  if (_p.f_6 == 2u) {
  return float3(0.07999999821186066f, 0.23999999463558197f, 0.27000001072883606f);
}
  return float3(0.04500000178813934f, 0.23999999463558197f, 0.17000000178813934f);
}

static float3 _sf_45(uint v0, constant Params &_p) {
  if (v0 == 0u) {
  if (_p.f_6 == 2u) {
  return float3(0.23999999463558197f, 0.4000000059604645f, 0.5600000023841858f);
}
  return float3(0.5699999928474426f, 0.10999999940395355f, 0.15000000596046448f);
}
  if (v0 == 1u) {
  return float3(0.8299999833106995f, 0.6600000262260437f, 0.3499999940395355f);
}
  return _sf_44(_p) * 1.399999976158142f;
}

static float3 _sf_46(float3 v0, float3 v1, float v2, float3 v3, constant Frame &_f, constant Params &_p) {
  float3 v4 = float3(0.8199999928474426f, 0.8999999761581421f, 0.9399999976158142f);
  float3 v5 = float3(0.0f);
  if (v2 < 1.5f) {
  float v6 = sin((v0.y * 200.0f) + (1.600000023841858f * sin(atan2(v0.z, v0.x) * 9.0f)));
  v4 = mix(float3(0.17000000178813934f, 0.07500000298023224f, 0.04500000178813934f), float3(0.3400000035762787f, 0.18000000715255737f, 0.0949999988079071f), 0.5f + (0.5f * v6));
}
  else {
  if (v2 < 2.5f) {
  v4 = float3(0.6399999856948853f, 0.4399999976158142f, 0.20000000298023224f);
}
  else {
  if ((v2 > 3.5f) && (v2 < 6.5f)) {
  float v7 = atan2(v0.z + 0.07999999821186066f, v0.x + 0.3499999940395355f);
  float v8 = 0.8999999761581421f + (0.10000000149011612f * sin((v7 * 65.0f) + (v0.y * 45.0f)));
  v4 = _sf_44(_p) * v8;
  float v9 = smoothstep(0.7200000286102295f, 0.9200000166893005f, sin((v7 * 7.0f) + (v0.y * 19.0f)));
  v4 = mix(v4, float3(0.7900000214576721f, 0.8799999952316284f, 0.8999999761581421f), v9 * 0.6499999761581421f);
  float v10 = abs(sin((v7 * 2.0f) + (v0.y * 18.0f)));
  float v11 = pow(max(0.0f, cos((v7 * 12.0f) - (v0.y * 8.0f))), 12.0f);
  float v12 = (1.0f - smoothstep(0.03999999910593033f, 0.14000000059604645f, v10)) * v11;
  if (_p.f_5 != 0u) {
  float v13 = 0.800000011920929f + (0.20000000298023224f * sin((_f.time * 1.7000000476837158f) + (v0.y * 21.0f)));
  v5 = ((float3(1.0f, 0.5799999833106995f, 0.1899999976158142f) * v12) * v13) * 1.899999976158142f;
}
}
  else {
  if ((v2 > 6.5f) && (v2 < 7.5f)) {
  v4 = float3(0.25999999046325684f, 0.11500000208616257f, 0.09000000357627869f) * (0.8500000238418579f + (0.15000000596046448f * sin(v0.y * 95.0f)));
  if ((((v1.z > 0.5f) && (abs(v0.x - 0.4699999988079071f) < 0.18000000715255737f)) && (v0.y > 0.2800000011920929f)) && (v0.y < 0.49000000953674316f)) {
  v4 = float3(0.3400000035762787f, 0.20000000298023224f, 0.10999999940395355f);
  bool v14 = (abs(v0.x - 0.4699999988079071f) > 0.013000000268220901f) && (abs(v0.y - 0.38499999046325684f) > 0.012000000104308128f);
  if (v14 && (_p.f_5 != 0u)) {
  v5 = float3(1.0f, 0.5400000214576721f, 0.1599999964237213f) * 1.399999976158142f;
}
}
  if (((((v1.x > 0.5f) && (abs(v0.z + 0.23999999463558197f) < 0.11999999731779099f)) && (v0.y > 0.27000001072883606f)) && (v0.y < 0.47999998927116394f)) && (_p.f_5 != 0u)) {
  v5 = float3(1.0f, 0.5199999809265137f, 0.1599999964237213f) * 1.100000023841858f;
}
}
  else {
  if ((v2 > 9.5f) && (v2 < 10.5f)) {
  v4 = float3(0.3100000023841858f, 0.1599999964237213f, 0.12999999523162842f);
}
  else {
  if ((v2 > 10.5f) && (v2 < 11.5f)) {
  v4 = float3(0.949999988079071f, 0.6399999856948853f, 0.20000000298023224f);
  if (_p.f_5 != 0u) {
  v5 = v4 * 0.800000011920929f;
}
}
  else {
  if (v2 > 19.5f) {
  uint v15 = _s_u32(v2 - 20.0f);
  float3 v16 = v0 - _sf_39(v15);
  v4 = _sf_45(v15, _p);
  bool v17 = ((abs(v16.x) < 0.023000000044703484f) || (abs(v16.z) < 0.023000000044703484f)) && (v1.y > 0.5f);
  bool v18 = ((abs(v16.x) < 0.023000000044703484f) && (abs(v1.z) > 0.5f)) || ((abs(v16.z) < 0.023000000044703484f) && (abs(v1.x) > 0.5f));
  if (v17 || v18) {
  v4 = float3(0.949999988079071f, 0.8299999833106995f, 0.5799999833106995f);
}
  if ((_p.f_7 & (1u << (v15 & 31u))) != 0u) {
  v5 = float3(0.1599999964237213f, 0.0949999988079071f, 0.02500000037252903f);
}
}
}
}
}
}
}
}
  float3 v19 = normalize(float3((-0.6000000238418579f), 1.0f, 1.399999976158142f));
  float v20 = max(0.0f, dot(v1, v19));
  float v21 = 0.4000000059604645f + (0.11999999731779099f * v1.y);
  float3 v22 = v4 * (v21 + (v20 * 0.6200000047683716f));
  float v23 = pow(max(0.0f, dot(reflect((-v19), v1), (-v3))), 40.0f);
  v22 += float3(0.14000000059604645f, 0.11999999731779099f, 0.09000000357627869f) * v23;
  v22 += v5;
  if (((_p.f_5 != 0u) && (v2 > 2.5f)) && (v2 < 3.5f)) {
  v22 += float3(0.25999999046325684f, 0.10499999672174454f, 0.02500000037252903f) * exp((-_s_len(v0.xz - float2(0.4699999988079071f, 0.029999999329447746f))) * 4.0f);
}
  return v22;
}

static float4 _sf_47(float2 v0, float2 v1, constant Frame &_f, constant Params &_p, thread uint &_b) {
  float v2 = _f.resolution.x / _f.resolution.y;
  float2 v3 = ((v0 * 2.0f) - 1.0f) * float2(v2, (-1.0f));
  float3 v4 = float3(0.0f, 1.0199999809265137f, 0.0f);
  float v5 = cos(_p.f_1);
  float3 v6 = v4 + (float3(sin(_p.f_0) * v5, sin(_p.f_1), cos(_p.f_0) * v5) * (4.650000095367432f / _p.f_2));
  float3 v7 = normalize(v4 - v6);
  float3 v8 = normalize(cross(v7, float3(0.0f, 1.0f, 0.0f)));
  float3 v9 = cross(v8, v7);
  float3 v10 = normalize(((v7 * 2.4000000953674316f) + (v3.x * v8)) + (v3.y * v9));
  float3 v11 = mix(float3(0.006000000052154064f, 0.01679999940097332f, 0.0284000001847744f), float3(0.012000000104308128f, 0.028999999165534973f, 0.039000000804662704f), exp((-dot(v3, v3)) * 1.100000023841858f));
  float v12 = ((-0.23000000417232513f) - v6.y) / v10.y;
  if (v12 > 0.0f) {
  float3 v13 = v6 + (v10 * v12);
  float v14 = exp((-dot(v13.xz, v13.xz)) * 0.8500000238418579f);
  v11 *= 1.0f - (v14 * 0.6499999761581421f);
  v11 += (float3(0.10000000149011612f, 0.06499999761581421f, 0.029999999329447746f) * exp((-dot(v13.xz, v13.xz)) * 2.5f)) * 0.20000000298023224f;
}
  float2 v15 = floor(v1 / (40.0f * _f.dpr));
  float2 v16 = _sf_4(v15 + float2(_f.seed, 0.0f));
  float2 v17 = fract(v1 / (40.0f * _f.dpr));
  float v18 = exp((-_s_len((v17 - v16) * 40.0f)) * 3.0f) * step(0.9100000262260437f, _sf_3(v15));
  v11 += float3(0.3400000035762787f, 0.36000001430511475f, 0.3100000023841858f) * v18;
  float2 v19 = _sf_41(v6, v10, _b);
  float3 v20 = v11;
  if (v19.x < 99.0f) {
  float3 v21 = v6 + (v10 * v19.x);
  v20 = _sf_46(v21, _sf_43(v21, v19.y), v19.y, v10, _f, _p);
}
{
  uint v22 = 0u;
  for (; v22 < 64u; v22 += 1u) {
  if (_b >= 256u) { break; }
  _b++;
  float v23 = float(v22);
  float3 v24 = _sf_8(float3(v23 + _f.seed, v23 * 1.7000000476837158f, 12.0f));
  float v25 = 12.0f + (_p.f_3 * 52.0f);
  if ((v23 < v25) && (_p.f_3 > 0.0010000000474974513f)) {
  float v26 = 0.11999999731779099f + (v24.z * 0.12999999523162842f);
  float v27 = (fract((v24.y - ((_f.time * v26) * 0.18000000715255737f)) + (_p.f_4 * v24.x)) * 2.200000047683716f) + 0.15000000596046448f;
  float v28 = ((v24.x * _c1) + (_f.time * 0.07999999821186066f)) + ((_p.f_4 * sin(v23)) * 2.0f);
  float v29 = sqrt(v24.z) * 0.9100000262260437f;
  float3 v30 = float3(cos(v28) * v29, v27, sin(v28) * v29);
  if (_s_len(v30 - float3(0.0f, 1.1799999475479126f, 0.0f)) < 1.2300000190734863f) {
  float v31 = _sf_32(v6, v10, v30, 0.008999999612569809f + (v24.z * 0.008999999612569809f));
  if (v31 < v19.x) {
  v20 = mix(v20, float3(0.8500000238418579f, 0.9100000262260437f, 0.949999988079071f), 0.8999999761581421f);
}
}
}
  }
}
  float v32 = _sf_32(v6, v10, float3(0.0f, 1.1799999475479126f, 0.0f), 1.2999999523162842f);
  if ((v32 < 99.0f) && ((v19.x > v32) || (v19.y > 2.5f))) {
  float3 v33 = v6 + (v10 * v32);
  float3 v34 = normalize(v33 - float3(0.0f, 1.1799999475479126f, 0.0f));
  float v35 = pow(1.0f - max(0.0f, dot(v34, (-v10))), 3.0f);
  float3 v36 = reflect(v10, v34);
  float v37 = pow(max(0.0f, dot(v36, normalize(float3((-1.0f), 0.44999998807907104f, 1.100000023841858f)))), 90.0f);
  float v38 = pow(max(0.0f, dot(v36, normalize(float3(0.800000011920929f, 0.550000011920929f, 0.6000000238418579f)))), 35.0f);
  v20 = mix(v20, float3(0.4099999964237213f, 0.6100000143051147f, 0.6700000166893005f), v35 * 0.3400000035762787f);
  v20 += (float3(0.4699999988079071f, 0.6600000262260437f, 0.7400000095367432f) * v35) * 0.30000001192092896f;
  v20 += (float3(0.8199999928474426f, 0.9100000262260437f, 0.9399999976158142f) * v37) * 0.23000000417232513f;
  v20 += (float3(0.5400000214576721f, 0.7099999785423279f, 0.7599999904632568f) * v38) * 0.07500000298023224f;
}
  v20 = _sf_18(v20);
  v20 += float3(_sf_30(v1, 0.004000000189989805f, _f));
  return float4(clamp(v20, float3(0.0f), float3(1.0f)), 1.0f);
}


vertex float4 shader_vs(uint i [[vertex_id]]) {
  float2 p = float2(float((i << 1u) & 2u), float(i & 2u));
  return float4(p * 2.0f - 1.0f, 0.0f, 1.0f);
}

fragment float4 shader_fs(float4 pos [[position]], constant Frame &_f [[buffer(0)]], constant Params &_p [[buffer(1)]]) {
  thread uint _b = 0u;
  return clamp(_sf_47(pos.xy / _f.resolution, pos.xy, _f, _p, _b), float4(0.0f), float4(1.0f));
}

fragment float4 shader_fs_pm(float4 pos [[position]], constant Frame &_f [[buffer(0)]], constant Params &_p [[buffer(1)]]) {
  thread uint _b = 0u;
  float4 c = clamp(_sf_47(pos.xy / _f.resolution, pos.xy, _f, _p, _b), float4(0.0f), float4(1.0f));
  return float4(c.rgb * c.a, c.a);
}
