#pragma GCC optimize("O3,unroll-loops")
#include <iostream>
#include <vector>
#include <cstdint>
#include <cmath>
#include <chrono>
#include <algorithm>
using namespace std;

static const float S_W1 = 0.01038446f, S_B1 = 0.00140012f;
static const float S_W2 = 0.00346530f, S_B2 = 0.00168897f;
static const float S_W3 = 0.00249393f, B3_VAL = -0.02067503f;

static const char* B64_DATA =
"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";

static int8_t W1[198][64];
static float B1[64], W2[32][64], B2[32], W3[32];
static uint8_t WIN_TBL[512];
static uint64_t Z_CELL[2][81], Z_ACT[10], Z_SIDE;

struct TTEntry {
    uint64_t key;
    int16_t score;
    int8_t depth;
    uint8_t flag; // 0: exact, 1: lower, 2: upper
    int8_t move;
};
static constexpr int TT_SIZE = 1 << 19;
static constexpr int TT_MASK = TT_SIZE - 1;
static TTEntry TT[TT_SIZE];

static inline uint64_t splitmix64(uint64_t& x) {
    uint64_t z = (x += 0x9e3779b97f4a7c15ULL);
    z = (z ^ (z >> 30)) * 0xbf58476d1ce4e5b9ULL;
    z = (z ^ (z >> 27)) * 0x94d049bb133111ebULL;
    return z ^ (z >> 31);
}

static void init_engine() {
    static const uint16_t WM[8] = {7, 56, 448, 73, 146, 292, 273, 84};
    for (int m = 0; m < 512; ++m) {
        WIN_TBL[m] = 0;
        for (int i = 0; i < 8; ++i)
            if ((m & WM[i]) == WM[i]) { WIN_TBL[m] = 1; break; }
    }
    uint64_t seed = 20270101ULL;
    for (int p = 0; p < 2; ++p)
        for (int i = 0; i < 81; ++i) Z_CELL[p][i] = splitmix64(seed);
    for (int i = 0; i < 10; ++i) Z_ACT[i] = splitmix64(seed);
    Z_SIDE = splitmix64(seed);

    int T[256];
    for (int i = 0; i < 256; ++i) T[i] = -1;
    const char* alph = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    for (int i = 0; i < 64; ++i) T[(unsigned char)alph[i]] = i;

    vector<uint8_t> raw;
    raw.reserve(15000);
    int val = 0, valb = -8;
    for (const char* p = B64_DATA; *p; ++p) {
        int d = T[(unsigned char)*p];
        if (d == -1) continue;
        val = (val << 6) + d;
        valb += 6;
        if (valb >= 0) {
            raw.push_back((uint8_t)((val >> valb) & 0xFF));
            valb -= 8;
        }
    }
    size_t idx = 0;
    for (int f = 0; f < 198; ++f)
        for (int h = 0; h < 64; ++h) W1[f][h] = (int8_t)raw[idx++];
    for (int h = 0; h < 64; ++h) B1[h] = (int8_t)raw[idx++] * S_B1;
    for (int j = 0; j < 32; ++j)
        for (int h = 0; h < 64; ++h) W2[j][h] = (int8_t)raw[idx++] * S_W2;
    for (int j = 0; j < 32; ++j) B2[j] = (int8_t)raw[idx++] * S_B2;
    for (int j = 0; j < 32; ++j) W3[j] = (int8_t)raw[idx++] * S_W3;
}

struct State {
    uint16_t b[2][9] = {};
    uint16_t m[2] = {};
    uint16_t md = 0;
    int8_t act = -1;
    int8_t side = 0;
    uint64_t hash = 0;
};

static inline int apply_move(State& st, int s, int c) {
    int me = st.side;
    st.b[me][s] |= (uint16_t)(1u << c);
    st.hash ^= Z_CELL[me][s * 9 + c];

    if (WIN_TBL[st.b[me][s]]) st.m[me] |= (uint16_t)(1u << s);
    else if ((st.b[0][s] | st.b[1][s]) == 0x1FFu) st.md |= (uint16_t)(1u << s);

    if (WIN_TBL[st.m[me]]) return 1;
    uint16_t closed = st.m[0] | st.m[1] | st.md;
    if (closed == 0x1FFu) {
        int c0 = __builtin_popcount(st.m[me]);
        int c1 = __builtin_popcount(st.m[me ^ 1]);
        return (c0 > c1) ? 1 : ((c1 > c0) ? -1 : 2);
    }
    st.hash ^= Z_ACT[st.act + 1];
    st.act = (closed & (1u << c)) ? -1 : (int8_t)c;
    st.hash ^= Z_ACT[st.act + 1];
    st.side ^= 1;
    st.hash ^= Z_SIDE;
    return 0;
}

static inline int eval_nnue(const State& st) {
    int32_t acc[64] = {};
    auto add_f = [&](int f) {
        const int8_t* r = W1[f];
        for (int h = 0; h < 64; ++h) acc[h] += r[h];
    };
    int me = st.side, op = me ^ 1;
    for (int s = 0; s < 9; ++s) {
        uint16_t x = st.b[me][s];
        while (x) { int c = __builtin_ctz(x); x &= x - 1; add_f(s * 9 + c); }
        uint16_t y = st.b[op][s];
        while (y) { int c = __builtin_ctz(y); y &= y - 1; add_f(81 + s * 9 + c); }
    }
    uint16_t mm = st.m[me]; while (mm) { int s = __builtin_ctz(mm); mm &= mm - 1; add_f(162 + s); }
    uint16_t mo = st.m[op]; while (mo) { int s = __builtin_ctz(mo); mo &= mo - 1; add_f(171 + s); }
    uint16_t md = st.md;    while (md) { int s = __builtin_ctz(md); md &= md - 1; add_f(180 + s); }
    uint16_t open = (~(st.m[0] | st.m[1] | st.md)) & 0x1FFu;
    uint16_t am = (st.act == -1) ? open : (open & (uint16_t)(1u << st.act));
    while (am) { int s = __builtin_ctz(am); am &= am - 1; add_f(189 + s); }

    float a1[64];
    for (int h = 0; h < 64; ++h) {
        float v = acc[h] * S_W1 + B1[h];
        a1[h] = (v > 0.0f) ? v : 0.0f;
    }
    float out = B3_VAL;
    for (int j = 0; j < 32; ++j) {
        float sum = B2[j];
        const float* row = W2[j];
        for (int h = 0; h < 64; ++h) sum += a1[h] * row[h];
        if (sum > 0.0f) out += sum * W3[j];
    }
    return (int)(tanhf(out) * 10000.0f);
}

static chrono::steady_clock::time_point T_START;
static double TIME_LIMIT_MS = 85.0;
static uint64_t NODES = 0;
static bool TIMED_OUT = false, MUST_FINISH = false;

static inline double elapsed_ms() {
    return chrono::duration<double, milli>(chrono::steady_clock::now() - T_START).count();
}

static int negamax(const State& st, int depth, int alpha, int beta, int ply) {
    if ((++NODES & 1023) == 0 && !MUST_FINISH) {
        if (elapsed_ms() >= TIME_LIMIT_MS) { TIMED_OUT = true; return 0; }
    }
    TTEntry& e = TT[st.hash & TT_MASK];
    int tt_move = -1;
    if (e.key == st.hash) {
        tt_move = e.move;
        if (e.depth >= depth) {
            int sc = e.score;
            if (sc > 19000) sc -= ply;
            else if (sc < -19000) sc += ply;
            if (e.flag == 0) return sc;
            if (e.flag == 1 && sc >= beta) return sc;
            if (e.flag == 2 && sc <= alpha) return sc;
        }
    }
    if (depth == 0) return eval_nnue(st);

    int moves[81], scores[81], nm = 0;
    uint16_t closed = st.m[0] | st.m[1] | st.md;
    uint16_t open = (~closed) & 0x1FFu;
    uint16_t smask = (st.act == -1) ? open : (open & (uint16_t)(1u << st.act));
    int me = st.side;

    while (smask) {
        int s = __builtin_ctz(smask); smask &= smask - 1;
        uint16_t emp = (~(st.b[0][s] | st.b[1][s])) & 0x1FFu;
        while (emp) {
            int c = __builtin_ctz(emp); emp &= emp - 1;
            int mv = s * 9 + c;
            int pri = (mv == tt_move) ? 1000 : 0;
            if (WIN_TBL[st.b[me][s] | (1u << c)]) pri += 50;
            if (!(closed & (1u << c))) pri += 5;
            if (c == 4) pri += 3;
            if (s == 4) pri += 2;
            moves[nm] = mv;
            scores[nm] = pri;
            ++nm;
        }
    }
    if (nm == 0) return 0;

    int orig_a = alpha, best = -30000, best_m = moves[0];
    for (int i = 0; i < nm; ++i) {
        int bi = i;
        for (int j = i + 1; j < nm; ++j) if (scores[j] > scores[bi]) bi = j;
        swap(moves[i], moves[bi]); swap(scores[i], scores[bi]);

        int mv = moves[i];
        State nxt = st;
        int res = apply_move(nxt, mv / 9, mv % 9);
        int sc;
        if (res == 1) sc = 20000 - ply;
        else if (res == -1) sc = -20000 + ply;
        else if (res == 2) sc = 0;
        else sc = -negamax(nxt, depth - 1, -beta, -alpha, ply + 1);

        if (TIMED_OUT) return 0;
        if (sc > best) { best = sc; best_m = mv; }
        if (sc > alpha) {
            alpha = sc;
            if (alpha >= beta) break;
        }
    }
    int st_sc = (best > 19000) ? best + ply : ((best < -19000) ? best - ply : best);
    uint8_t flag = (best <= orig_a) ? 2 : ((best >= beta) ? 1 : 0);
    e = {st.hash, (int16_t)st_sc, (int8_t)depth, flag, (int8_t)best_m};
    return best;
}

// محرك مثالي لدوري الخشب (3x3) لتجاوزه تلقائياً بنسبة 100%
static int wood_mm(uint16_t me, uint16_t op, int ply) {
    if (WIN_TBL[op]) return -100 + ply;
    uint16_t emp = (~(me | op)) & 0x1FFu;
    if (!emp) return 0;
    int best = -1000;
    while (emp) {
        int c = __builtin_ctz(emp); emp &= emp - 1;
        int sc = -wood_mm(op, me | (uint16_t)(1u << c), ply + 1);
        if (sc > best) best = sc;
    }
    return best;
}

int main() {
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    init_engine();

    State st;
    st.hash = Z_ACT[0];
    uint16_t wood_me = 0, wood_op = 0;
    bool is_9x9 = false;
    int turn = 0;

    int opp_r, opp_c;
    while (cin >> opp_r >> opp_c) {
        T_START = chrono::steady_clock::now();
        int n_valid;
        cin >> n_valid;
        vector<pair<int,int>> valid(n_valid);
        for (int i = 0; i < n_valid; ++i) cin >> valid[i].first >> valid[i].second;

        if (!is_9x9) {
            if (n_valid > 9 || opp_r >= 3 || opp_c >= 3) is_9x9 = true;
            else {
                for (auto& p : valid)
                    if (p.first >= 3 || p.second >= 3) { is_9x9 = true; break; }
            }
        }
        if (opp_r != -1) {
            int os = (opp_r / 3) * 3 + (opp_c / 3);
            int oc = (opp_r % 3) * 3 + (opp_c % 3);
            apply_move(st, os, oc);
            if (opp_r < 3 && opp_c < 3) wood_op |= (uint16_t)(1u << (opp_r * 3 + opp_c));
        }

        int out_r = valid[0].first, out_c = valid[0].second;
        if (!is_9x9) {
            int best = -1000;
            for (auto& p : valid) {
                int c = p.first * 3 + p.second;
                int sc = -wood_mm(wood_op, wood_me | (uint16_t)(1u << c), 1);
                if (sc > best) { best = sc; out_r = p.first; out_c = p.second; }
            }
            wood_me |= (uint16_t)(1u << (out_r * 3 + out_c));
            int ms = (out_r / 3) * 3 + (out_c / 3);
            int mc = (out_r % 3) * 3 + (out_c % 3);
            apply_move(st, ms, mc);
        } else {
            vector<int> root_mvs;
            root_mvs.reserve(n_valid);
            int same_s = -2;
            for (auto& p : valid) {
                int s = (p.first / 3) * 3 + (p.second / 3);
                int c = (p.first % 3) * 3 + (p.second % 3);
                root_mvs.push_back(s * 9 + c);
                if (same_s == -2) same_s = s;
                else if (same_s != s) same_s = -1;
            }
            int sync_act = (same_s >= 0) ? same_s : -1;
            if (st.act != sync_act) {
                st.hash ^= Z_ACT[st.act + 1];
                st.act = (int8_t)sync_act;
                st.hash ^= Z_ACT[st.act + 1];
            }

            TIME_LIMIT_MS = (turn == 0) ? 850.0 : 85.0;
            NODES = 0;
            int best_mv = root_mvs[0], best_sc = 0, reached_d = 0;

            for (int depth = 1; depth <= 30; ++depth) {
                MUST_FINISH = (depth == 1);
                TIMED_OUT = false;
                auto it = find(root_mvs.begin(), root_mvs.end(), best_mv);
                if (it != root_mvs.end()) swap(*root_mvs.begin(), *it);

                int alpha = -30000, beta = 30000, cur_best = -30000, cur_mv = root_mvs[0];
                for (int mv : root_mvs) {
                    State nxt = st;
                    int res = apply_move(nxt, mv / 9, mv % 9);
                    int sc;
                    if (res == 1) sc = 20000;
                    else if (res == -1) sc = -20000;
                    else if (res == 2) sc = 0;
                    else sc = -negamax(nxt, depth - 1, -beta, -alpha, 1);

                    if (TIMED_OUT) break;
                    if (sc > cur_best) { cur_best = sc; cur_mv = mv; }
                    if (sc > alpha) alpha = sc;
                }
                if (!TIMED_OUT) {
                    best_mv = cur_mv; best_sc = cur_best; reached_d = depth;
                    if (abs(best_sc) > 19000 || elapsed_ms() >= TIME_LIMIT_MS * 0.72) break;
                } else break;
            }
            int ms = best_mv / 9, mc = best_mv % 9;
            out_r = (ms / 3) * 3 + (mc / 3);
            out_c = (ms % 3) * 3 + (mc % 3);
            apply_move(st, ms, mc);
            cerr << "D=" << reached_d << " N=" << NODES << " S=" << best_sc << " T=" << (int)elapsed_ms() << "ms\n";
        }
        cout << out_r << " " << out_c << "\n" << flush;
        ++turn;
    }
    return 0;
}
