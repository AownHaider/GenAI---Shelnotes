"""Build scripts/market_pipeline/regions.json: WVS region code -> region name
for the markets added after PAK and USA. Names come from the WVS-7 codebook
annex (ISO 3166-2 list, or the country-specific list for Turkey). Countries with
many small regions are grouped into standard larger regions so every region
keeps enough respondents.

Usage: python3 scripts/market_pipeline/make_regions.py <codebook.txt>
"""
import json
import os
import re
import sys

# Egypt: CAPMAS grouping of governorates
EGY_GROUPS = {
    "Urban governorates": "Cairo Alexandria Port-Said Suez",
    "Lower Egypt": "Dakahlia Beheira Gharbia Ismailia Monufia Qalyubia Damietta Kafr-el-Sheikh Sharqia",
    "Upper Egypt": "Giza Faiyum Minya Luxor Aswan Asyut Beni-Suef Qena Sohag",
    "Frontier governorates": "New-Valley Matrouh Red-Sea North-Sinai South-Sinai",
}
# Malaysia: conventional regional grouping of states
MYS_GROUPS = {
    "Northern peninsula": "Perlis Kedah Pulau-Pinang Perak",
    "Central peninsula": "Selangor Kuala-Lumpur Putrajaya Negeri-Sembilan",
    "Southern peninsula": "Melaka Johor",
    "East coast": "Kelantan Terengganu Pahang",
    "East Malaysia": "Sabah Sarawak Labuan",
}
# Turkey: NUTS-1 regions from the first three characters of the NUTS-2 code
TUR_NUTS1 = {
    "TR1": "Istanbul", "TR2": "West Marmara", "TR3": "Aegean", "TR4": "East Marmara",
    "TR5": "West Anatolia", "TR6": "Mediterranean", "TR7": "Central Anatolia", "TR8": "West Black Sea",
    "TR9": "East Black Sea", "TRA": "Northeast Anatolia", "TRB": "Central East Anatolia", "TRC": "Southeast Anatolia",
}
GBR_SCOTLAND_FIRST, GBR_WALES_FIRST = "Aberdeen City", "Bridgend"
GBR_LONDON = set("Barnet Brent Camden Greenwich Haringey Hillingdon Hounslow Islington Lambeth Lewisham Merton Newham "
                 "Richmond-upon-Thames Sutton Tower-Hamlets Waltham-Forest Wandsworth Westminster".replace("-", " ").split(" "))


def group_of(name, groups):
    key = name.replace("-", " ").replace(" ", "")
    for g, members in groups.items():
        for m in members.split():
            if m.replace("-", "") .lower() in key.lower():
                return g
    return None


def main(path):
    lines = open(path, encoding="utf-8", errors="replace").read().splitlines()
    start = next(i for i, l in enumerate(lines) if "Region ISO 3166-2 (N_Region_ISO)" in l and i > 1000)
    end = next(i for i, l in enumerate(lines) if "Region country-specific (N_Region_WVS)" in l and i > start)
    iso = {}
    for l in lines[start:end]:
        m = re.match(r"^\s*(\d{5,7})\s+(?:[A-Z]{2}-[A-Z0-9]+\s+|[A-Z]{2}:\s+)?(.+?)\s*$", l)
        if m:
            iso[int(m.group(1))] = m.group(2)
    wvs = {}
    for l in lines[end:]:
        m = re.match(r"^\s*(792\d{3})\s+TR:\s+(TR[0-9A-C])\S*\s", l)
        if m:
            wvs[int(m.group(1))] = TUR_NUTS1[m.group(2)]

    out = {}

    def pick(prefix_lo, prefix_hi):
        return {c: n for c, n in iso.items() if prefix_lo <= c < prefix_hi}

    out["IND"] = dict(column="N_REGION_ISO", map={c: n for c, n in pick(356000, 357000).items()})
    out["BGD"] = dict(column="N_REGION_ISO", map={c: n for c, n in pick(50000, 51000).items()})
    out["IDN"] = dict(column="N_REGION_ISO", map={c: n for c, n in pick(360000, 360020).items()})
    out["EGY"] = dict(column="N_REGION_ISO", map={c: group_of(n, EGY_GROUPS) for c, n in pick(818000, 819000).items()})
    out["MYS"] = dict(column="N_REGION_ISO", map={c: group_of(n, MYS_GROUPS) for c, n in pick(458000, 459000).items()})
    out["TUR"] = dict(column="N_REGION_WVS", map=wvs)
    gb = sorted(pick(826000, 827000).items())
    names = [n for _, n in gb]
    i_sc, i_wa = names.index(GBR_SCOTLAND_FIRST), names.index(GBR_WALES_FIRST)
    gbmap = {}
    for j, (c, n) in enumerate(gb):
        gbmap[c] = "Wales" if j >= i_wa else "Scotland" if j >= i_sc else "London" if n in GBR_LONDON else "Rest of England"
    out["GBR"] = dict(column="N_REGION_ISO", map=gbmap)
    for k, v in out.items():
        missing = [c for c, n in v["map"].items() if not n]
        assert not missing, (k, missing)
        v["map"] = {str(c): n for c, n in sorted(v["map"].items())}
    dst = os.path.join(os.path.dirname(__file__), "regions.json")
    json.dump(out, open(dst, "w"), indent=1, ensure_ascii=False)
    for k, v in out.items():
        print(k, v["column"], sorted(set(v["map"].values())))


if __name__ == "__main__":
    main(sys.argv[1])
