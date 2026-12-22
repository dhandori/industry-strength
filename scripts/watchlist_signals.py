"""차트북 텔레그램 재료: 섹터 점검, 새 신호, RS 80 이상 유지 기간 (2026-12-22 사용자 요청).

watchlist_fetch.py 가 자료를 다 만든 뒤 picks() 를 불러 meta.json 의 'picks' 칸에 넣고, wamo_claude_bot 의
scripts/watchlist_notify.py 가 그 칸만 읽어 텔레그램 글을 쓴다. 새 자료는 받지 않는다.

신호(signals)는 화면 docs/watchlist/index.html 의 signals()·ttAt()·ppAt() 와 같은 식이다. 한쪽을 고치면 다른 쪽도 고친다
(tests/watchlist_check.py 가 같은 자료로 둘을 맞대 본다).

시장마다(미국·한국·아시아) 담는 것
- sec  섹터 점검: 종목 수(n), RS 중앙값 지금·5·20거래일 전(rs·rs5·rs20), RS 80 이상 수(k), 50일선 위 비율(a50), 상태(st)
       strong 강한 섹터   RS 중앙값 70 이상이고 절반 넘게 50일선 위
       up     올라오는 섹터 RS 중앙값이 5거래일 새 8 이상 올라 45를 넘었고 절반 넘게 50일선 위
       down   밀린 섹터   5·20거래일 전 RS 중앙값이 65 이상이었다가 내려왔고 50일선 위 종목이 40%가 안 됨
- new  새로 좋아진 종목: RS 80 이상 + 그날 52주 신고가·템플릿 통과·포켓 피봇 가운데 하나가 새로 나옴
- near 신고가 바로 아래에서 다지는 종목: RS 80 이상 + 템플릿 8/8 + 고점 5% 안 + 최근 10일 폭이 50일 폭의 40% 이하 + 50일선에서 25% 안
- hold RS 80 이상을 20거래일 넘게 지키고 50일선 위에 있는 종목(st = 며칠째, 120이면 120일 이상)
- lost 어제까지 20거래일 넘게 RS 80 이상이었는데 오늘 80 아래로 내려온 종목
- out  RS 80 이상인데 템플릿에서 오늘 벗어난 종목
하루 변동폭(ADR)이 아주 작은 종목은 인수가에 묶인 경우가 많아 뺀다(2026-12-22 바로니스 0.5%).
"""
import statistics as st

RS_MIN = 80
HOLD_MIN = 20
NEAR_EXT = 25                     # 50일선에서 이보다 멀면(%) 다지는 종목으로 보지 않는다
ADR_NEW, ADR_QUIET = 1.0, 1.5     # 새 신호 / 다지는·버티는 종목에 요구하는 최소 하루 변동폭(%)
SEC_MIN = 5                       # 섹터 점검에 넣을 최소 종목 수
MARKETS = {"미국": "미국", "한국": "한국", "일본": "아시아", "대만": "아시아", "홍콩": "아시아", "중국": "아시아"}


def sma(c, k, end):
    return None if end + 1 < k else sum(c[end - k + 1:end + 1]) / k


def al_at(it, back):
    j, e = len(it["c"]) - 1 - back, it["e"]
    return j >= 0 and it["c"][j] > e["20"][j] > e["50"][j] > e["200"][j]


def tt_at(it, back):
    """미너비니 트렌드 템플릿 8조건(통과 여부 목록). 자료가 모자라면 None. RS 조건은 어제 것도 오늘 등급으로 본다(화면과 같다)."""
    c = it["c"]
    j = len(c) - 1 - back
    s50, s150, s200, s200b = sma(c, 50, j), sma(c, 150, j), sma(c, 200, j), sma(c, 200, j - 21)
    if s200b is None:
        return None
    hi, lo = (max(c[:j + 1]), min(c[:j + 1])) if back else (it["hi"], it["lo"])
    x = c[j]
    return [x > s150 and x > s200, s150 > s200, s200 > s200b, s50 > s150 and s50 > s200, x > s50,
            x >= lo * 1.3, x >= hi * 0.75, it.get("rs") is not None and it["rs"] >= 70]


def pp_at(it, j):
    """포켓 피봇(화면 ppAt 과 같다)."""
    c, v, h, lo = it["c"], it.get("v"), it.get("h"), it.get("l")
    if not v or j < 11 or not v[j] > 0 or not c[j] > c[j - 1]:
        return False
    if h and lo and h[j] > lo[j] and c[j] < lo[j] + (h[j] - lo[j]) / 2:
        return False
    s50, s50b, s10 = sma(c, 50, j), sma(c, 50, j - 10), sma(c, 10, j)
    if s50 is None or s50b is None or c[j] <= s50 or s50 <= s50b or c[j] > s10 * 1.05 or c[j] > s50 * 1.15:
        return False
    down = [v[i] for i in range(j - 10, j) if c[i] < c[i - 1]]
    return bool(down) and v[j] > max(down)


def top_at(a, j):
    if j < 1 or a[j] is None:
        return False
    return all(x is None or x <= a[j] for x in a[:j])


def signals(it):
    """마지막 거래일에 새로 생긴 신호 목록. 갱신 실패 종목은 비운다(날짜가 뒤처진 종목은 부르는 쪽에서 뺀다)."""
    c, out = it["c"], []
    j = len(c) - 1
    if it.get("stale") or j < 2:
        return out
    if it.get("al") is True and not al_at(it, 1):
        out.append("n_al")
    now = tt_at(it, 0)
    was = tt_at(it, 1) if now else None
    if was:
        if all(now) and not all(was):
            out.append("n_tt")
        elif not all(now) and all(was):
            out.append("x_tt")
    if it.get("rsh") and it.get("rl") and not top_at(it["rl"], j - 1):
        out.append("n_rsh")
    if top_at(c, j) and not top_at(c, j - 1) and j >= 220:
        out.append("n_hi")
    if pp_at(it, j):
        out.append("pp")
    if it.get("al") is False and al_at(it, 1):
        out.append("x_al")
    return out


def streak(rg, back=0):
    """RS 80 이상을 며칠째 지키는지(back 거래일 전 기준). rg 가 60거래일 치라 60에서 멈춘다. 더 긴 값은 rk 를 쓴다."""
    n = 0
    for x in reversed(rg[:len(rg) - back]):
        if x is None or x < RS_MIN:
            break
        n += 1
    return n


def adr(it):
    p = [h / lo - 1 for h, lo in zip(it["h"][-20:], it["l"][-20:]) if lo > 0]
    return sum(p) / len(p) * 100 if len(p) >= 10 else None


def squeeze(it):
    """변동성 수축: 최근 10거래일 고저 폭 ÷ 최근 50거래일 고저 폭(%)."""
    if len(it["c"]) < 50:
        return None
    rng = lambda k: max(it["h"][-k:]) - min(it["l"][-k:])
    return rng(10) / rng(50) * 100 if rng(50) > 0 else None


def is_near(it, tt):
    """고점 5% 안쪽에서 눌렸다가 다시 올라오는 중이고, 움직임이 좁아졌다."""
    c, vc = it["c"], squeeze(it)
    if not (tt and all(tt) and -5 <= it["ph"] < 0 and len(c) >= 220 and vc is not None and vc <= 40):
        return False
    hi = max(i for i, x in enumerate(c) if x == max(c))
    after = c[hi + 1:-1]
    return bool(after) and c[-1] > min(after)


def sector_state(rs, rs5, rs20, a50):
    if rs >= 70 and a50 >= 50:
        return "strong"
    if rs5 is not None and rs - rs5 >= 8 and rs >= 45 and a50 >= 50:
        return "up"
    if a50 < 40 and rs < max(rs5 or 0, rs20 or 0) and max(rs5 or 0, rs20 or 0) >= 65:
        return "down"
    return ""


def sector_row(name, mem):
    ago = lambda k: [x for x in (it["rg"][-1 - k] for it in mem if len(it.get("rg") or []) > k) if x is not None]
    med = lambda xs: round(st.median(xs)) if xs else None
    known = [it for it in mem if len(it["c"]) >= 50]
    a50 = round(sum(it["c"][-1] > sma(it["c"], 50, len(it["c"]) - 1) for it in known) / len(known) * 100) if known else 0
    rs, rs5, rs20 = med([it["rs"] for it in mem]), med(ago(5)), med(ago(20))
    return {"s": name, "n": len(mem), "rs": rs, "rs5": rs5, "rs20": rs20, "k": sum(it["rs"] >= RS_MIN for it in mem),
            "a50": a50, "st": sector_state(rs, rs5, rs20, a50)}


def picks(tabs_out, names):
    """tabs_out: [(탭 id, 섹터 목록)], names: 야후 기호 → 한글 이름. 시장별 텔레그램 재료를 돌려준다."""
    pool, seen = {}, set()
    for tab_id, sections in tabs_out:
        for s in sections:
            for it in s["items"]:
                m = MARKETS.get(it.get("k"))
                if m and it.get("rs") is not None and not it.get("stale"):
                    pool.setdefault(m, []).append((s["name"], it))
    out = {}
    for m, rows in pool.items():
        # 나라마다 가장 최근 거래일. 그날 봉이 없는 종목(거래 정지 등)은 뺀다
        days = {}
        for _, it in rows:
            days[it["k"]] = max(days.get(it["k"], ""), it["d"][-1])
        rows = [(s, it) for s, it in rows if it["d"][-1] == days[it["k"]]]
        by = {}
        for s, it in rows:
            by.setdefault(s, {})[it["y"]] = it
        sec = [sector_row(s, list(d.values())) for s, d in by.items() if len(d) >= SEC_MIN]
        sec.sort(key=lambda x: (-x["rs"], -x["k"]))
        rank = {x["s"]: {"strong": 0, "up": 1}.get(x["st"], 2) for x in sec}
        res = {k: [] for k in ("new", "near", "hold", "lost", "out")}
        for s, it in rows:
            name = names.get(it["y"]) or it["n"]
            if it["y"] in seen or (m, name) in seen:   # 여러 섹터에 든 종목, 같은 시장 묶음 안의 두 상장은 하나만
                continue
            seen.update((it["y"], (m, name)))
            c, rg, a, tt = it["c"], it.get("rg") or [], adr(it), tt_at(it, 0)
            s50, sg, k = sma(c, 50, len(c) - 1), signals(it), it.get("rk", streak(rg))
            row = {"y": it["y"], "n": name, "s": s, "k": it["k"], "rs": it["rs"], "st": k, "c": c[-1]}
            if s50:
                row["ext"] = round((c[-1] / s50 - 1) * 100, 1)
            if it["rs"] < RS_MIN:
                if streak(rg, 1) >= HOLD_MIN:
                    res["lost"].append({**row, "st": streak(rg, 1)})
                continue
            good = [x for x in sg if x in ("n_hi", "n_tt", "pp")]
            if good and (a or 0) >= ADR_NEW:
                res["new"].append({**row, "sig": good})
            elif is_near(it, tt) and (a or 0) >= ADR_QUIET and row.get("ext", 99) <= NEAR_EXT:
                res["near"].append({**row, "ph": it["ph"], "vc": round(squeeze(it))})
            if "x_tt" in sg:
                res["out"].append(row)
            if k >= HOLD_MIN and s50 and c[-1] > s50 and (a or 0) >= ADR_QUIET:
                res["hold"].append(row)
        for k in ("new", "out"):
            res[k].sort(key=lambda x: (rank.get(x["s"], 2), -x["rs"]))
        res["near"].sort(key=lambda x: (rank.get(x["s"], 2), x["vc"]))
        res["hold"].sort(key=lambda x: (-x["st"], -x["rs"]))
        res["lost"].sort(key=lambda x: -x["st"])
        out[m] = {"days": days, "n": len({it["y"] for _, it in rows}), "sec": sec, **res}
    return out
