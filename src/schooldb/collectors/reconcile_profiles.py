from __future__ import annotations

import json
import re
import unicodedata

from ..db import Database


SOURCE = "institution-reconcile"

# These are source aliases, not new institutions. They are maintained here so
# historical and abbreviated source rows inherit the current official profile
# without moving their source facts into an unrelated school.
def _key(value: str) -> str:
    value = unicodedata.normalize("NFKD", value).encode("ascii", "ignore").decode().lower()
    value = value.replace("&", " and ").replace("↳", " ")
    value = re.sub(r"\baffiliated\b", " ", value)
    value = re.sub(r"\bpri\b", "primary", value)
    value = re.sub(r"\bsec\b", "secondary", value)
    value = re.sub(r"\bsch\b", "school", value)
    value = re.sub(r"\bjc\b", "junior college", value)
    value = value.replace("'", "").replace("`", "")
    return re.sub(r"[^a-z0-9]+", "", value)


# Keep the source spelling readable above the normalization boundary. The
# normalized keys must be generated with the same function used for rows;
# otherwise abbreviations such as "JC" and labels such as "Affiliated" do
# not reconcile consistently.
_RAW_EXPLICIT_TARGETS: tuple[tuple[str, str, str], ...] = (
    ("jc", "ACS(I)", "anglo-chinese-independent"),
    ("jc", "Hwa Chong", "hwa-chong-institution"),
    ("jc", "Raffles", "raffles-institution"),
    ("jc", "St. Andrew’s JC", "st-andrew-s"),
    ("jc", "St. Joseph’s Institution (JC)", "st-joseph-s-institution"),
    ("primary", "St. Andrew’s Junior", "st-andrew-s-junior"),
    ("primary", "St. Anthony’s", "st-anthony-s"),
    ("primary", "St. Anthony’s Canossian", "st-anthony-s-canossian"),
    ("primary", "St. Gabriel’s", "st-gabriel-s"),
    ("primary", "St. Joseph’s Institution Junior", "st-joseph-s-institution-junior"),
    ("primary", "CHIJ ST. NICHOLAS GIRLS’ SCH (PRI)", "chij-st-nicholas-girls"),
    ("primary", "CHO Our Lady of Good Counsel", "chij-our-lady-of-good-counsel"),
    ("primary", "CHU OUR LADY OF GOOD COUNSEL", "chij-our-lady-of-good-counsel"),
    ("primary", "Edgefeld Primary School", "edgefield"),
    ("primary", "KINGNAIN PRIMARY SCHOOL", "xingnan"),
    ("primary", "MGSP", "paya-lebar-methodist-girls"),
    ("primary", "NANYANG PRI SCHOOL", "nanyang-2"),
    ("secondary", "ACS (BR)", "anglo-chinese-barker-road"),
    ("secondary", "Anglo-Chinese (Barker Road)↳ Affiliated", "anglo-chinese-barker-road"),
    ("secondary", "Anglo-Chinese (Independent) (Secondary)↳ Affiliated", "anglo-chinese-independent"),
    ("secondary", "Anglochinese School Barker Road", "anglo-chinese-barker-road"),
    ("secondary", "Anglochinese School Independent Secondary", "anglo-chinese-independent"),
    ("secondary", "Catholic High (Secondary)↳ Affiliated", "catholic-high"),
    ("secondary", "CHIJ Katong Convent↳ Affiliated", "chij-katong-convent"),
    ("secondary", "CHIJ Secondary (Toa Payoh)↳ Affiliated", "chij-toa-payoh-2"),
    ("secondary", "CHIJ St. Joseph’s Convent↳ Affiliated", "chij-st-joseph-s-convent"),
    ("secondary", "Chij St Josephs Convent", "chij-st-joseph-s-convent"),
    ("secondary", "CHIJ St. Nicholas Girls’ (Secondary)↳ Affiliated", "chij-st-nicholas-girls"),
    ("secondary", "CHIJ ST. NICHOLAS GIRLS’ SCHOOL (SEC)", "chij-st-nicholas-girls"),
    ("secondary", "CHU ST. NICHOLAS GIRLS’ SCHOOL (SECONDARY)", "chij-st-nicholas-girls"),
    ("secondary", "CHIJ St. Theresa’s Convent↳ Affiliated", "chij-st-theresa-s-convent"),
    ("secondary", "Chij St Theresas Convent", "chij-st-theresa-s-convent"),
    ("secondary", "Fairfield Methodist (Secondary)↳ Affiliated", "fairfield-methodist-2"),
    ("secondary", "Geylang Methodist (Secondary)↳ Affiliated", "geylang-methodist-2"),
    ("secondary", "Holy Innocents’ High↳ Affiliated", "holy-innocents-high"),
    ("secondary", "Kuo Chuan Presbyterian↳ Affiliated", "kuo-chuan-presbyterian-2"),
    ("secondary", "Manjusri↳ Affiliated", "manjusri"),
    ("secondary", "Maris Stella High (Secondary)↳ Affiliated", "maris-stella-high"),
    ("secondary", "Methodist Girls’ (Secondary)↳ Affiliated", "methodist-girls-2"),
    ("secondary", "Montfort↳ Affiliated", "montfort"),
    ("secondary", "Nanyang Girls’ High↳ Affiliated", "nanyang-girls-high"),
    ("secondary", "Ngee Ann↳ Affiliated", "ngee-ann-2"),
    ("secondary", "NYGH", "nanyang-girls-high"),
    ("secondary", "Paya Lebar Methodist Girls’ (Secondary)↳ Affiliated", "paya-lebar-methodist-girls-2"),
    ("secondary", "Singapore Chinese Girls’↳ Affiliated", "singapore-chinese-girls-2"),
    ("secondary", "SNGS", "singapore-chinese-girls-2"),
    ("secondary", "St Andrews School Secondary", "st-andrew-s-2"),
    ("secondary", "St. Andrew’s↳ Affiliated", "st-andrew-s-2"),
    ("secondary", "St Anthonys Canossian Secondary School", "st-anthony-s-canossian-2"),
    ("secondary", "St. Anthony’s Canossian↳ Affiliated", "st-anthony-s-canossian-2"),
    ("secondary", "St Gabriels Secondary School", "st-gabriel-s-2"),
    ("secondary", "St. Gabriel’s↳ Affiliated", "st-gabriel-s-2"),
    ("secondary", "St Hildas Secondary School", "st-hilda-s-2"),
    ("secondary", "St. Hilda’s↳ Affiliated", "st-hilda-s-2"),
    ("secondary", "St Margarets School Secondary", "st-margaret-s-2"),
    ("secondary", "St. Margaret’s (Secondary)↳ Affiliated", "st-margaret-s-2"),
    ("secondary", "St Patricks School", "st-patrick-s"),
    ("secondary", "St. Patrick’s↳ Affiliated", "st-patrick-s"),
    ("secondary", "St Josephs Institution Secondary", "st-joseph-s-institution"),
    ("secondary", "St. Joseph’s Institution (Secondary)↳ Affiliated", "st-joseph-s-institution"),
)

EXPLICIT_TARGETS: dict[tuple[str, str], str] = {
    (level, _key(name)): slug for level, name, slug in _RAW_EXPLICIT_TARGETS
}


def _target_rows(db: Database) -> dict[str, tuple[object, ...]]:
    rows = db.conn.execute(
        """SELECT i.slug, i.id, i.canonical_name, i.level,
                  p.address, p.postal_code, p.planning_area, p.zone,
                  p.ownership_type, p.gender, p.session, p.website,
                  p.phone, p.email, p.sap, p.autonomous, p.gifted,
                  p.integrated_programme, p.latitude, p.longitude,
                  p.extra_json, p.source_document_id
           FROM institutions i
           JOIN institution_profiles p ON p.institution_id=i.id
           JOIN raw_documents d ON d.id=p.source_document_id
           JOIN crawl_runs r ON r.id=d.run_id
           JOIN sources s ON s.id=r.source_id
           WHERE s.slug='moe' AND i.level IN ('primary','secondary','jc','mixed')""",
    ).fetchall()
    return {str(row[0]): row for row in rows}


def _profile_targets(db: Database) -> list[tuple[int, str, str]]:
    rows = db.conn.execute(
        """SELECT i.id, i.canonical_name, i.level
           FROM institutions i
           LEFT JOIN institution_profiles p ON p.institution_id=i.id
           WHERE p.institution_id IS NULL AND i.level IN ('primary','secondary','jc')
           ORDER BY i.level, i.canonical_name""",
    ).fetchall()
    return [(int(row[0]), str(row[1]), str(row[2])) for row in rows]


def reconcile_institution_profiles(db: Database, _fetcher=None) -> int:
    """Clone current MOE profiles onto high-confidence source aliases."""
    targets = _target_rows(db)
    by_key: dict[str, list[tuple[object, ...]]] = {}
    for row in targets.values():
        by_key.setdefault(_key(str(row[2])), []).append(row)

    written = 0
    for institution_id, name, level in _profile_targets(db):
        source_key = (level, _key(name))
        target_slug = EXPLICIT_TARGETS.get(source_key)
        target = targets.get(target_slug) if target_slug else None
        if target is None:
            candidates = by_key.get(_key(name), [])
            compatible = [row for row in candidates if row[3] in {level, "mixed"}]
            if len(compatible) == 1:
                target = compatible[0]
        if target is None:
            continue

        target_slug = str(target[0])
        try:
            extra = json.loads(target[20]) if target[20] else {}
        except (TypeError, json.JSONDecodeError):
            extra = {}
        if not isinstance(extra, dict):
            extra = {}
        extra.update({
            "profileAliasOf": int(target[1]),
            "profileAliasName": str(target[2]),
            "profileAliasMatch": "explicit" if source_key in EXPLICIT_TARGETS else "normalized",
        })
        db.conn.execute(
            """INSERT INTO institution_profiles
               (institution_id, address, postal_code, planning_area, zone,
                ownership_type, gender, session, website, phone, email, sap,
                autonomous, gifted, integrated_programme, latitude, longitude,
                extra_json, source_document_id, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, now())""",
            (institution_id, target[4], target[5], target[6], target[7], target[8],
             target[9], target[10], target[11], target[12], target[13], target[14],
             target[15], target[16], target[17], target[18], target[19],
             json.dumps(extra, ensure_ascii=False), target[21]),
        )
        written += 1
    return written
