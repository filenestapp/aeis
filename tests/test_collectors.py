import os
import json
import re
from datetime import date

import pytest
from psycopg.conninfo import conninfo_to_dict

from schooldb.collectors.moe import _level
from schooldb.collectors.datagov import _geo_coordinates, _records, _value
from schooldb.collectors.amity import _campus_profile, _programme_links
from schooldb.collectors.moe_supplements import _cca_grouping_and_name
from schooldb.collectors.moe_knowledge import _calendar_events, _matches_admission, _matches_aeis, _sitemap, _summary
from schooldb.collectors.nsg import _candidates
from schooldb.collectors.private_official import _official_payload
from schooldb.collectors.reconcile_profiles import EXPLICIT_TARGETS, _key
from schooldb.collectors.sgschooling import _pv_rows, collect_sgschooling_p1, collect_sgschooling_p1_live
from schooldb.collectors.sgschoolkaki import (
    _detail_charge_rows,
    _detail_fee_rows,
    _preschool_centres,
    _subsidy_rates,
    _ranking_rows,
    _statistics_rows,
    collect_kaki_preschool_fees,
    collect_kaki_statistics_rankings,
    _polytechnic_rows,
    collect_kaki_universities,
)
from schooldb.collectors.sgexam import _download_link, _papers
from schooldb.collectors.moe_syllabus import (
    _canonical_url,
    _chunk_grade_coverage,
    _grade_coverage,
    _page_chunks,
    _syllabus_links,
)
from schooldb.collectors.schoolmatters import _population_rows, _range, _trpc_url, collect_schoolmatters_data
from schooldb.db import Database, normalize_name
from schooldb.http import Document


class FakeFetcher:
    def __init__(self, document_id: int, bodies: dict[str, bytes]):
        self.document_id = document_id
        self.bodies = bodies
        self.delay = 0.0

    def get(self, url: str) -> Document:
        return Document(self.document_id, url, self.bodies[url], "text/html")


def test_moe_syllabus_parser_decodes_rsc_pdf_links_and_deduplicates_urls():
    # The live MOE page embeds this markup in a JSON-escaped Next.js RSC payload.
    markup = (
        '<a href="/media/files/primary/english.pdf">2020 English Language (Primary)</a>'
        '<a href="https://cms.moe.gov.sg/assets/2021 Mathematics Syllabus.pdf">'
        '2021 Mathematics Syllabus (Primary 1 to 6)</a>'
        '<a href="/media/files/primary/english.pdf">Duplicate</a>'
    )
    payload = json.dumps(markup)[1:-1]
    document = f'<script>self.__next_f.push([1,"{payload}"])</script>'.encode()
    links = _syllabus_links(document)
    assert len(links) == 2
    assert links[0]["subject"] == "english"
    assert links[0]["version_year"] == 2020
    assert links[1]["subject"] == "mathematics"
    assert links[1]["url"].endswith("2021%20Mathematics%20Syllabus.pdf")


def test_moe_syllabus_chunks_keep_page_ranges_and_token_counts():
    chunks = _page_chunks("First page\ntext\f\nSecond page\ntext")
    assert [(chunk["page_start"], chunk["page_end"]) for chunk in chunks] == [(1, 2)]
    assert chunks[0]["token_count"] == 6


def test_moe_syllabus_canonical_url_quotes_spaces_without_losing_query():
    assert _canonical_url("https://cms.moe.gov.sg/assets/2021 Math.pdf?download=1").endswith(
        "/2021%20Math.pdf?download=1"
    )


def test_moe_syllabus_grade_analysis_keeps_science_and_foundation_scope_distinct():
    science = _grade_coverage("2023 Science (Primary)", "science", "Primary Three to Six")
    assert [(row["grade"], row["programme"]) for row in science] == [
        (3, "standard"), (4, "standard"), (5, "standard"), (6, "standard")
    ]
    foundation = _grade_coverage(
        "2020 English Language (Primary (Foundation) and Secondary)", "english", ""
    )
    assert [(row["grade"], row["programme"]) for row in foundation] == [
        (5, "foundation"), (6, "foundation")
    ]


def test_moe_syllabus_grade_analysis_splits_mathematics_programmes():
    rows = _grade_coverage(
        "2021 Mathematics Syllabus (Primary 1 to 6)",
        "mathematics",
        "The P1-4 syllabus is common to all students. The P5-6 Standard Mathematics syllabus continues.",
    )
    assert (1, "common") in {(row["grade"], row["programme"]) for row in rows}
    assert (5, "standard") in {(row["grade"], row["programme"]) for row in rows}
    assert (5, "foundation") in {(row["grade"], row["programme"]) for row in rows}


def test_moe_syllabus_chunk_analysis_expands_grade_ranges_and_keeps_general_content():
    explicit = _chunk_grade_coverage("Stage 2 covers P3-P4 learning outcomes.", {1, 2, 3, 4, 5, 6})
    assert [(row["grade"], row["method"]) for row in explicit] == [
        (3, "explicit_content"), (4, "explicit_content")
    ]
    general = _chunk_grade_coverage("Assessment supports learning progression.", {3, 4, 5, 6})
    assert [(row["grade"], row["method"]) for row in general] == [
        (3, "document_scope"), (4, "document_scope"),
        (5, "document_scope"), (6, "document_scope"),
    ]


_opened: list[Database] = []


@pytest.fixture(autouse=True)
def close_databases():
    """Release locks even when a test fails, or the next test waits on them forever."""
    yield
    while _opened:
        _opened.pop().conn.close()


def database(source: str) -> tuple[Database, int]:
    dsn = os.getenv("TEST_DATABASE_URL")
    if not dsn:
        pytest.skip("TEST_DATABASE_URL is not configured")
    # The TRUNCATE below would empty a real school directory.
    name = conninfo_to_dict(dsn).get("dbname", "")
    if not re.search(r"(^|[_-])test([_-]|$)", name):
        pytest.fail(f"refusing to truncate database {name!r}: its name must contain the word 'test'")
    db = Database(dsn)
    _opened.append(db)
    db.init()
    db.conn.execute(
        """TRUNCATE cca_rankings, cca_outcomes, admission_cutoffs, p1_registration,
           institution_profiles, institution_aliases, institutions, raw_documents, crawl_runs
           RESTART IDENTITY CASCADE"""
    )
    run = db.conn.execute(
        """INSERT INTO crawl_runs(source_id, collector, started_at, status)
           VALUES (?, 'test', now(), 'running') RETURNING id""",
        (db.source_id(source),),
    ).fetchone()[0]
    document = db.conn.execute(
        """INSERT INTO raw_documents
           (run_id, url, retrieved_at, http_status, content_type, sha256, storage_path)
           VALUES (?, 'fixture', now(), 200, 'text/html', 'fixture', 'fixture.html') RETURNING id""",
        (run,),
    ).fetchone()[0]
    return db, int(document)


def test_normalize_name_handles_common_school_suffixes():
    assert normalize_name("Raffles Girls' School (Secondary)") == "raffles girls"
    assert _level("MIXED LEVEL (S1-JC2)") == "mixed"


def test_reconcile_profile_aliases_normalize_source_labels_consistently():
    assert EXPLICIT_TARGETS[("jc", _key("St. Andrew’s JC"))] == "st-andrew-s"
    assert EXPLICIT_TARGETS[("primary", _key("CHIJ ST. NICHOLAS GIRLS' SCH (PRI)"))] == "chij-st-nicholas-girls"
    assert EXPLICIT_TARGETS[("secondary", _key("Singapore Chinese Girls’↳ Affiliated"))] == "singapore-chinese-girls-2"


def test_private_official_parser_extracts_contact_and_public_directory_links():
    body = b'''<html><head><title>Example College</title>
      <meta name="description" content="Public diploma and certificate courses">
      <script type="application/ld+json">{"@type":"EducationalOrganization",
      "telephone":"+65 6123 4567","email":"hello@example.edu.sg"}</script></head>
      <body><a href="/courses">Courses</a><a href="/admissions">Admissions</a>
      <a href="/contact">Contact us</a><a href="/careers">Careers</a></body></html>'''
    payload = _official_payload(body, "https://example.edu.sg/")
    assert payload["officialWebsiteTitle"] == "Example College"
    assert payload["officialTelephone"] == "+65 6123 4567"
    assert payload["officialEmail"] == "hello@example.edu.sg"
    assert payload["officialProgrammeLinks"] == [{"label": "Courses", "url": "https://example.edu.sg/courses"}]
    assert payload["officialAdmissionLinks"] == [{"label": "Admissions", "url": "https://example.edu.sg/admissions"}]
    assert "officialContactLinks" in payload


def test_datagov_records_accepts_successful_datastore_payload():
    assert _records(b'{"success":true,"result":{"records":[{"year":"2024","nus":"123"}]}}') == [
        {"year": "2024", "nus": "123"}
    ]
    assert _value("1,234") == 1234


def test_datagov_geojson_coordinates_are_stored_as_latitude_then_longitude():
    assert _geo_coordinates({"coordinates": [103.8421581, 1.319728905]}) == (1.319728905, 103.8421581)


def test_amity_profile_parser_extracts_current_campus_details():
    body = b"<main>Our campus is located at 228 Orchard Road, Singapore 238853, just above Somerset MRT Station, which is our nearest MRT station.</main>"
    assert _campus_profile(body) == ("228 Orchard Road", "238853", "Somerset MRT Station")


def test_amity_programme_parser_keeps_official_programme_links():
    body = b'''<main>
      <a href="https://www.amitysingapore.sg/programmes/">All programmes</a>
      <a href="https://www.amitysingapore.sg/programmes/masters-degrees/">Master's Degrees</a>
      <a href="https://www.amitysingapore.sg/programmes/diploma-courses/">Diploma</a>
    </main>'''
    assert _programme_links(body) == [
        {"label": "Master's Degrees", "url": "https://www.amitysingapore.sg/programmes/masters-degrees/"},
        {"label": "Diploma", "url": "https://www.amitysingapore.sg/programmes/diploma-courses/"},
    ]


def test_schoolmatters_source_is_registered():
    db, _ = database("schoolmatters")
    assert db.source_id("schoolmatters") > 0


def test_sgexam_papers_extracts_public_catalogue_metadata():
    body = b'''<main>
      <a href="https://sgexam.com/subject/maths/2025-p6-maths-prelim-exam-ai-tong-pdf/">2025-P6-Maths-Prelim Exam-Ai Tong.pdf</a>
      <a href="/primary-6-maths/">Maths catalogue</a>
    </main>'''
    assert list(_papers(body, 6, "maths")) == [{
        "title": "2025-P6-Maths-Prelim Exam-Ai Tong.pdf",
        "url": "https://sgexam.com/subject/maths/2025-p6-maths-prelim-exam-ai-tong-pdf/",
        "level": 6, "subject": "Maths", "year": 2025,
        "assessment_type": "Prelim Exam", "provider": "Ai Tong",
    }]


def test_sgexam_papers_accepts_higher_chinese_level_links():
    body = b'''<a href="https://sgexam.com/level/primary-6/2025-p6-higher-chinese-prelim-exam-ai-tong-pdf/">2025-P6-Higher Chinese-Prelim Exam-Ai Tong.pdf</a>'''
    assert list(_papers(body, 6, "higher-chinese"))[0]["subject"] == "Higher Chinese"


def test_sgexam_download_link_accepts_only_directly_public_pdf_urls():
    article = b'''<main>
      <a href="https://sgexam.com/primary-6-maths/">Catalogue</a>
      <a href="https://drive.google.com/uc?export=download&amp;id=paper">Download</a>
    </main>'''
    assert _download_link(article, "https://sgexam.com/subject/maths/paper/") == (
        "https://drive.google.com/uc?export=download&id=paper"
    )


def test_sgschoolkaki_polytechnic_rows_preserve_course_and_cop_fields():
    body = b'''<table><tr><th>#</th><th>COURSE NAME</th><th>FIELD</th><th>TYPE</th><th>2026 COP</th></tr>
      <tr><td>1</td><td>Biomedical Science N59</td><td>Applied Sciences</td><td>C</td><td>7 ( 3 - 7 )</td></tr>
    </table>'''
    assert _polytechnic_rows(body, "2026") == [{
        "academic_year": "2026", "course_code": "N59", "course_name": "Biomedical Science",
        "field_of_study": "Applied Sciences", "aggregate_type": "C", "score_low": 3.0,
        "score_high": 7.0, "raw_value": "7 ( 3 - 7 )",
    }]


def test_schoolmatters_range_preserves_profile_style_cutoffs():
    assert _range("4D-6M") == (4.0, 6.0)
    assert _range("21.0-25.0") == (21.0, 25.0)
    assert _range("—") == (None, None)


def test_sgschoolkaki_preschool_api_keeps_complete_centre_contract():
    body = b'''{"centres":[{"id":"POP:1","centreName":"Example Preschool","scheme":"POP",
      "schemeLabel":"ECDA Partner Operator","operator":"Example","operatorSlug":"example",
      "address":"1 Example Road","postalCode":"123456","areaName":"Tampines",
      "lat":1.35,"lng":103.94,"detailUrl":"/preschools/centre/example",
      "programmes":["Childcare"],"ecdaCentreCode":"RC0001","monthlyFeeFromSc":650,
      "vacancy":{"pg":"Available","k1":"Limited"}}]}'''
    centres = _preschool_centres(body)
    assert len(centres) == 1
    assert centres[0]["ecdaCentreCode"] == "RC0001"
    assert centres[0]["monthlyFeeFromSc"] == 650


def test_sgschoolkaki_detail_fee_parser_keeps_citizenship_and_session():
    body = b'''<html><h3>Monthly fees - Full Day per child - before GST</h3>
      <table><tr><th>Level</th><th>SC</th><th>SC after subsidy</th><th>PR</th><th>Foreigner</th></tr>
      <tr><td>Playgroup (18mo-2)</td><td>$650</td><td>$350</td><td>$820</td><td>$980</td></tr></table></html>'''
    rows = _detail_fee_rows(body)
    assert {tuple(row[key] for key in ("programme", "session", "citizenship", "amount_type", "monthly_amount")) for row in rows} == {
        ("Playgroup", "full_day", "sc", "gross", 650.0),
        ("Playgroup", "full_day", "sc", "after_subsidy", 350.0),
        ("Playgroup", "full_day", "pr", "gross", 820.0),
        ("Playgroup", "full_day", "foreigner", "gross", 980.0),
    }


def test_sgschoolkaki_detail_charge_parser_extracts_one_off_and_optional_items():
    body = b'''<main><h2>Other charges</h2>
      <p>Registration fee $430</p><p>Deposit (Class B) $2,570</p>
      <p>Uniforms / PE Attire - Annually $54.67 - Optional</p></main>'''
    rows = _detail_charge_rows(body)
    assert {(row["charge_type"], row["frequency"], row["amount"], row["required"]) for row in rows} == {
        ("registration", "once", 430.0, None),
        ("deposit", "once", 2570.0, None),
        ("uniform", "annual", 54.67, False),
    }


def test_sgschoolkaki_subsidy_parser_extracts_income_tiers():
    body = b'''<html><p>Effective 18 Nov 2025</p><table>
      <tr><th>Monthly household income</th><th>Childcare additional subsidy</th><th>Infant Care additional subsidy</th></tr>
      <tr><td>$3,000 and below</td><td>$467</td><td>$710</td></tr>
      <tr><td>$3,001 - $4,500</td><td>$440</td><td>$640</td></tr>
    </table></html>'''
    rows = _subsidy_rates(body)
    assert [(row["service_type"], row["income_min"], row["income_max"], row["additional_amount"]) for row in rows] == [
        ("childcare", None, 3000.0, 467.0),
        ("infant_care", None, 3000.0, 710.0),
        ("childcare", 3001.0, 4500.0, 440.0),
        ("infant_care", 3001.0, 4500.0, 640.0),
    ]


def test_sgschoolkaki_preschool_collector_writes_api_snapshot_and_minimum_fee():
    db, document_id = database("sgschoolkaki")
    api_body = b'''{"centres":[{"id":"POP:1","centreName":"Example Preschool","scheme":"POP",
      "schemeLabel":"ECDA Partner Operator","operator":"Example","operatorSlug":"example",
      "address":"1 Example Road","postalCode":"123456","areaName":"Tampines",
      "lat":1.35,"lng":103.94,"detailUrl":"/preschools/centre/example",
      "programmes":["Childcare"],"ecdaCentreCode":"RC0001","monthlyFeeFromSc":650,
      "vacancy":{"pg":"Available"}}]}'''
    subsidy_body = b'''<table><tr><th>Income</th><th>Childcare additional subsidy</th></tr>
      <tr><td>$3,000 and below</td><td>$467</td></tr></table>'''
    count = collect_kaki_preschool_fees(
        db,
        FakeFetcher(document_id, {
            "https://sgschoolkaki.com/api/preschools/centres": api_body,
            "https://sgschoolkaki.com/preschools/childcare-subsidy-calculator": subsidy_body,
        }),
    )
    assert count == 5
    profile = db.conn.execute("SELECT scheme, ecda_centre_code, planning_area FROM preschool_profiles").fetchone()
    assert tuple(profile) == ("POP", "RC0001", "Tampines")
    fee = db.conn.execute("SELECT fee_scope, citizenship, amount_type, monthly_amount FROM preschool_fees").fetchone()
    assert tuple(fee) == ("directory_minimum", "sc", "minimum_published", 650)


def test_sgschoolkaki_preschool_collector_keeps_same_named_centres_separate():
    db, document_id = database("sgschoolkaki")
    body = b'''{"centres":[
      {"id":"AOP:1","centreName":"Same Name","scheme":"AOP","address":"A","postalCode":"123456","programmes":[]},
      {"id":"AOP:2","centreName":"Same Name","scheme":"AOP","address":"B","postalCode":"123456","programmes":[]}
    ]}'''
    collect_kaki_preschool_fees(
        db,
        FakeFetcher(document_id, {"https://sgschoolkaki.com/api/preschools/centres": body}),
    )
    assert db.conn.execute("SELECT count(*) FROM preschool_profiles").fetchone()[0] == 2
    assert db.conn.execute("SELECT count(*) FROM institutions WHERE level='preschool'").fetchone()[0] == 2


def test_sgschoolkaki_ranking_parser_expands_each_cop_metric():
    body = b'''<main><table>
      <tr><th>Rank</th><th>School</th><th>IP</th><th>G3</th><th>G2</th><th>G1</th><th>Type</th><th>Area</th></tr>
      <tr><td>1</td><td><a href="/schools/example">Example Secondary School</a></td>
        <td>6(M) [4(D) - 6(M)]</td><td>8 (6 - 8)</td><td>-</td><td>-</td><td>Co-Ed</td><td>Central</td></tr>
    </table></main>'''
    rows = _ranking_rows(body, "https://sgschoolkaki.com/rankings/secondary-schools-2026")
    assert [(row["metric"], row["metric_value"], row["scope"]) for row in rows] == [
        ("ip", 6.0, "Central"), ("g3", 8.0, "Central")
    ]
    assert rows[0]["name"] == "Example Secondary School"


def test_sgschoolkaki_historical_jc_parser_removes_area_suffix():
    body = b'''<main><table>
      <tr><th>#</th><th>School</th><th>Stream</th><th>2026</th><th>2025</th></tr>
      <tr><td>1</td><td>Example Junior College Bishan</td><td>Science Sci</td><td>3</td><td>4</td></tr>
    </table></main>'''
    rows = _ranking_rows(body, "https://sgschoolkaki.com/rankings/jc-historical")
    assert {row["name"] for row in rows} == {"Example Junior College"}


def test_sgschoolkaki_statistics_parser_keeps_schema_metrics_and_tables():
    body = b'''<main>
      <script type="application/ld+json">{"@type":"Dataset","temporalCoverage":"2015/2024",
        "variableMeasured":[{"name":"Enrollment 2024","value":"237,966","unitText":"students"}],
        "distribution":{"contentUrl":"https://example.test/table"}}</script>
      <table><tr><th>Course</th><th>2023</th><th>2024</th></tr>
        <tr><td>Engineering</td><td>$ 4,500</td><td>$ 4,650</td></tr></table>
      <ul><li>Participation Rate: 94.9%</li><li>Table ID: M123456</li></ul>
    </main>'''
    rows = _statistics_rows(body, "https://sgschoolkaki.com/statistics/example")
    assert rows[0]["metric"] == "Enrollment 2024"
    assert rows[0]["value_numeric"] == 237966.0
    assert any(row["metric"] == "Engineering (2024)" and row["value_numeric"] == 4650.0 for row in rows)
    assert any(row["metric"] == "Participation Rate" and row["value_numeric"] == 94.9 for row in rows)


def test_sgschoolkaki_statistics_rankings_collector_writes_both_tables():
    db, document_id = database("sgschoolkaki")
    sitemap = b'''<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
      <url><loc>https://sgschoolkaki.com/rankings/junior-colleges-2026</loc></url>
      <url><loc>https://sgschoolkaki.com/statistics/example</loc></url>
    </urlset>'''
    ranking = b'''<main><table><tr><th>Rank</th><th>School</th><th>Sci</th><th>Arts</th><th>IB</th><th>Type</th><th>Area</th><th>Save</th></tr>
      <tr><td>1</td><td><a>Example JC</a></td><td>3</td><td>5</td><td>-</td><td>Independent</td><td>Central</td><td></td></tr>
    </table></main>'''
    stats = b'''<main><script type="application/ld+json">{"@type":"Dataset","temporalCoverage":"2023/2024",
      "variableMeasured":[{"name":"Graduates 2024","value":"12,345","unitText":"students"}]}</script></main>'''
    count = collect_kaki_statistics_rankings(
        db,
        FakeFetcher(document_id, {
            "https://sgschoolkaki.com/sitemap.xml": sitemap,
            "https://sgschoolkaki.com/rankings/junior-colleges-2026": ranking,
            "https://sgschoolkaki.com/statistics/example": stats,
        }),
    )
    assert count == 3
    ranking_row = db.conn.execute(
        "SELECT ranking_year, ranking_category, metric, metric_value, scope FROM institution_rankings"
    ).fetchone()
    assert tuple(ranking_row) == (2026, "jc_cop", "sci", 3, "Central")
    stat_row = db.conn.execute(
        "SELECT statistic_year, metric, value_numeric FROM education_statistics"
    ).fetchone()
    assert tuple(stat_row) == (2024, "Graduates 2024", 12345)


def test_schoolmatters_population_parser_keeps_every_age_bucket():
    rows = _population_rows(
        b'gkt={Central:{name:"Central",children0to4:10,children5to9:20,children10to14:30,adults30to34:40,adults35to39:50,adults40to44:60,adults45to49:70,totalResidents:280}},Fy={}'
    )
    assert rows == [{
        "name": "Central", "children0to4": 10, "children5to9": 20, "children10to14": 30,
        "adults30to34": 40, "adults35to39": 50, "adults40to44": 60, "adults45to49": 70,
        "totalResidents": 280,
    }]


def test_schoolmatters_collector_maps_public_api_data():
    db, document_id = database("schoolmatters")

    def body(value: object) -> bytes:
        return json.dumps({"result": {"data": {"json": value}}}).encode()

    bodies = {
        _trpc_url("schools.getAllWithCOP", {}): body([{
            "schoolName": "Example Secondary School", "schoolSlug": "example-secondary",
            "pg3": "4D-6M", "pg3Affiliated": "4-5",
        }]),
        _trpc_url("primarySchools.listWithBallotStats", {"phase": "2C"}): body([{
            "schoolName": "Example Primary School", "schoolSlug": "example-primary",
            "latestBallot": {"year": 2025, "phase": "2C", "vacancy": 50, "applied": 75, "taken": 50, "successRate": 66.67},
        }]),
        _trpc_url("primarySchools.getAllPsleResults", {}): body([{
            "schoolName": "Example Primary School", "schoolSlug": "example-primary", "year": 2025,
            "scoreMin": 4, "scoreMax": 4, "studentsInRange": 20, "cohortSize": 200,
            "percentage": 10, "top10AvgAl": 4.2,
        }]),
    }
    for year in range(2023, date.today().year + 1):
        bodies[_trpc_url("jcSchools.listWithCopStats", {"year": year})] = body([{
            "schoolName": "Example Junior College", "schoolSlug": "example-jc",
            "latestCop": {"year": year, "scienceMin": 3, "scienceMax": 5, "artsMin": None, "artsMax": None, "commerceMin": None, "commerceMax": None},
        }])

    assert collect_schoolmatters_data(db, FakeFetcher(document_id, bodies)) == 4 + (date.today().year - 2022)
    cutoffs = db.conn.execute(
        "SELECT stage, stream, affiliation, score_low, score_high FROM admission_cutoffs ORDER BY stage, stream, affiliation"
    ).fetchall()
    assert ("secondary", "PG3", "affiliated", 4, 5) in [tuple(row) for row in cutoffs]
    assert ("secondary", "PG3", "non-affiliated", 4, 6) in [tuple(row) for row in cutoffs]
    p1 = db.conn.execute("SELECT year, phase, vacancy, applicants, ballot_detail FROM p1_registration").fetchone()
    assert tuple(p1) == (2025, "2C", 50, 75, "Success rate: 66.67%")
    insight = db.conn.execute(
        "SELECT performance_year, students_in_range, cohort_size, percentage, top10_avg_al FROM school_performance_insights"
    ).fetchone()
    assert tuple(insight[:4]) == (2025, 20, 200, 10)
    assert float(insight[4]) == 4.2


def test_moe_knowledge_scopes_admission_urls_from_sitemap():
    document = b'''<?xml version="1.0"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
      <url><loc>https://www.moe.gov.sg/primary/p1-registration</loc><lastmod>2026-01-02T00:00:00Z</lastmod></url>
      <url><loc>https://www.moe.gov.sg/secondary/dsa</loc><lastmod>2026-01-03T00:00:00Z</lastmod></url>
      <url><loc>https://www.moe.gov.sg/post-secondary/admissions/poly-eae</loc><lastmod>2026-01-03T00:00:00Z</lastmod></url>
      <url><loc>https://www.moe.gov.sg/news/bad url</loc></url>
    </urlset>'''
    urls = _sitemap(document)
    assert urls[0][1] == "2026-01-02T00:00:00Z"
    assert [url for url, _ in urls if _matches_admission(url)] == [url for url, _ in urls[:3]]
    assert urls[3][0].endswith("bad%20url")
    assert not _matches_admission(urls[3][0])


def test_moe_aeis_scope_includes_aeis_and_supplementary_aeis_only():
    assert _matches_aeis("https://www.moe.gov.sg/international-students/aeis/test-details")
    assert _matches_aeis("https://www.moe.gov.sg/international-students/s-aeis/outcome")
    assert not _matches_aeis("https://www.moe.gov.sg/international-students/aeis-info")


def test_moe_summary_keeps_title_when_page_header_is_removed_from_body():
    title, body, summary = _summary(b'''<html><head><meta name="description" content="A summary"/></head>
      <body><main><header><h1>Admissions for international students</h1></header><p>AEIS information</p></main></body></html>''')
    assert title == "Admissions for international students"
    assert body == "AEIS information"
    assert summary == "A summary"


def test_moe_summary_uses_breadcrumb_when_h1_is_empty():
    title, _, _ = _summary(b'''<html><head><title>Announcement | MOE</title></head><body><main>
      <header><nav aria-label="Breadcrumb"><ol><li>MOE</li><li>S1 posting announcement</li></ol></nav><h1></h1></header>
      <p>Posting information</p></main></body></html>''')
    assert title == "S1 posting announcement"


def test_calendar_event_parser_extracts_structured_event_fields():
    document = b'''<html><script>
      event_title\\":\\"Term 1 starts\\",\\"background_color\\":null,\\"event_description\\":\\"Welcome\\",
      \\"publish_date\\":null,\\"event_start\\":\\"2026-01-02\\",\\"event_end\\":null,
      \\"event_link\\":\\"/calendar\\",\\"tags\\":[\\"Primary school\\"],\\"content_type\\":\\"Events\\",
      \\"category\\":[{\\"Calendar_Category_id\\":{\\"name\\":\\"School terms\\"}}],
      \\"event_group_types\\":[{\\"Event_Group_id\\":{\\"title\\":\\"Primary\\"}}]
    </script></html>'''
    events = _calendar_events(document)
    assert events == [{
        "title": "Term 1 starts", "description": "Welcome", "start": "2026-01-02", "end": None,
        "link": "/calendar", "category": "School terms", "tags": ["Primary school"], "levels": ["Primary"],
    }]


def test_official_school_match_prefers_exact_level_over_mixed():
    db, _ = database("moe")
    rows = db.conn.execute(
        """INSERT INTO institutions(slug, canonical_name, normalized_name, level) VALUES
           ('temasek-jc-test', 'Temasek Junior College', 'temasek', 'mixed'),
           ('temasek-primary-test', 'Temasek Primary School', 'temasek', 'primary'),
           ('temasek-secondary-test', 'Temasek Secondary School', 'temasek', 'secondary')
           RETURNING id, level"""
    ).fetchall()
    ids = {level: int(institution_id) for institution_id, level in rows}
    assert db.official_institution("Temasek Primary", "primary") == ids["primary"]
    assert db.official_institution("Temasek Secondary", "secondary") == ids["secondary"]


def test_nsg_matching_uses_canonical_names_not_short_aliases():
    db, _ = database("nsg")
    institution_id = db.institution("River Valley Primary School", "primary", "moe")
    db.conn.execute(
        "INSERT INTO institution_aliases(institution_id, source_id, alias) VALUES (?, ?, ?)",
        (institution_id, db.source_id("sgschooling"), "River Valley"),
    )
    candidates = dict(_candidates(db))
    assert candidates["river valley primary school"] == institution_id
    assert "river valley" not in candidates


def test_cca_rows_keep_grouping_and_name_in_the_right_columns():
    swapped = {"cca_grouping_desc": "BADMINTON", "cca_generic_name": "PHYSICAL SPORTS"}
    assert _cca_grouping_and_name(swapped) == ("PHYSICAL SPORTS", "BADMINTON")
    correct = {"cca_grouping_desc": "UNIFORMED GROUPS", "cca_generic_name": "SCOUTS"}
    assert _cca_grouping_and_name(correct) == ("UNIFORMED GROUPS", "SCOUTS")


def test_source_alias_does_not_cross_school_levels():
    db, _ = database("sgschooling")
    primary_id = db.institution("Admiralty", "primary", "sgschooling")
    secondary_id = db.institution("Admiralty Secondary School", "secondary", "moe")
    assert db.institution("Admiralty", "secondary", "sgschooling") == secondary_id
    assert db.institution("Admiralty", "primary", "sgschooling") == primary_id


def test_p1_collector_parses_phases_and_ballot_detail():
    db, document_id = database("sgschooling")
    body = b"""
      <table><tr><th>School</th><th>Phase 1</th><th>2A</th></tr>
      <tr><td>Example Primary</td><td></td><td></td></tr>
      <tr><td>\xe2\x86\xb3 Vacancy (210)</td><td>150</td><td>60</td></tr>
      <tr><td>\xe2\x86\xb3 Applied</td><td>90</td><td>70</td></tr>
      <tr><td>\xe2\x86\xb3 Taken</td><td>90</td><td>60 SC&lt;1 70/60</td></tr></table>
    """
    url = "https://sgschooling.com/year/2025/"
    count = collect_sgschooling_p1(db, FakeFetcher(document_id, {url: body}), [2025])
    rows = db.conn.execute(
        "SELECT phase, vacancy, applicants, taken_up, total_vacancy, ballot_detail FROM p1_registration ORDER BY phase"
    ).fetchall()
    assert count == 2
    assert [tuple(row) for row in rows] == [
        ("1", 150, 90, 90, 210, None),
        ("2A", 60, 70, 60, 210, "SC<1 70/60"),
    ]


def test_p1_live_collector_persists_windows_snapshot_and_current_table():
    db, document_id = database("sgschooling")
    home_url = "https://sgschooling.com/"
    dates_url = "https://sgschooling.com/blog/key-dates-for-2026-p1-registration"
    year_url = "https://sgschooling.com/year/2026/"
    home = b'''
      <main><h1 class="home-hero__eyebrow">P1 Registration 2026</h1>
      <div data-p1-registration-timeline="" data-p1-timeline-state="interim">
        <article data-p1-registration-window="" data-opens-at="2026-08-17T09:00:00+08:00" data-closes-at="2026-08-18T16:30:00+08:00">
          <h2 class="phase-card__phase">2C(S)</h2>
          <span data-p1-registration-day="" data-p1-total-days="2">Day 1 of 2</span>
        </article>
      </div><aside><p class="phase-next__phase">Phase 3</p><p class="phase-next__for">For: international students</p></aside></main>
    '''
    dates = b'''
      <table><tr><th>Phase</th><th>Start</th><th>End</th><th>Results Release</th></tr>
      <tr><td>1</td><td>Jun 30 (Tue), 9am</td><td>Jul 2 (Thu), 4.30pm</td><td>Jul 8 (Wed)</td></tr>
      <tr><td>2C(S)</td><td>Aug 17 (Mon), 9am</td><td>Aug 18 (Tue), 4.30pm</td><td>Aug 27 (Thu)</td></tr></table>
    '''
    year = b'''
      <table><tr><th>School</th><th>Phase 1</th></tr>
      <tr><td>Example Primary</td><td></td></tr>
      <tr><td>\xe2\x86\xb3 Vacancy (210)</td><td>150</td></tr>
      <tr><td>\xe2\x86\xb3 Applied</td><td>90</td></tr>
      <tr><td>\xe2\x86\xb3 Taken</td><td>90</td></tr></table>
    '''
    count = collect_sgschooling_p1_live(
        db, FakeFetcher(document_id, {home_url: home, dates_url: dates, year_url: year})
    )
    windows = db.conn.execute(
        "SELECT phase, (opens_at AT TIME ZONE 'Asia/Singapore')::text, closes_at::text, results_on "
        "FROM p1_registration_windows ORDER BY phase"
    ).fetchall()
    snapshot = db.conn.execute(
        "SELECT year, live_phase, total_days, source_state, next_phase FROM p1_registration_live_snapshots"
    ).fetchone()
    assert count == 4
    assert [row[0] for row in windows] == ["1", "2C(S)"]
    assert windows[0][1].startswith("2026-06-30 09:00:00")
    assert windows[1][3].isoformat() == "2026-08-27"
    assert tuple(snapshot) == (2026, "2C(S)", 2, "interim", "Phase 3")


def test_pv_parser_extracts_school_area_details_and_service_hours():
    body = b"""
      <table>
        <tr><th>School</th><th>Area</th><th>Parent Volunteer Info</th></tr>
        <tr><td>Ai Tong School</td><td>Bishan</td><td>Singapore Hokkein Huay Kuan, 2y membership, 80h <a>&#128279;</a></td></tr>
        <tr><td>Example Primary School</td><td>Queenstown</td><td>Email the school</td></tr>
      </table>
    """
    assert _pv_rows(body) == [
        {"name": "Ai Tong School", "area": "Bishan", "details": "Singapore Hokkein Huay Kuan, 2y membership, 80h", "service_hours": 80},
        {"name": "Example Primary School", "area": "Queenstown", "details": "Email the school", "service_hours": None},
    ]


def test_university_collector_expands_each_academic_year():
    db, document_id = database("sgschoolkaki")
    body = b"""
      <table>
       <tr><th>#</th><th>Course Name</th><th>Faculty</th><th>2025/2026</th><th>2024/2025</th></tr>
       <tr><th>Grade</th><th>RP90</th><th>RP70</th><th>GPA</th><th>Intake</th></tr>
       <tr><td>1</td><td>Law</td><td>Law</td>
         <td>AAA/A</td><td>85</td><td>70</td><td>3.86</td><td>252</td>
         <td>AAA/A</td><td>85</td><td>70</td><td>3.80</td><td>246</td></tr>
      </table>
    """
    bodies = {f"https://sgschoolkaki.com/{slug}-igp-historical": body for slug in ("nus", "ntu", "smu")}
    count = collect_kaki_universities(db, FakeFetcher(document_id, bodies))
    rows = db.conn.execute(
        "SELECT academic_year, score_low, score_high, grade_profile, gpa, intake FROM admission_cutoffs ORDER BY id"
    ).fetchall()
    assert count == 6
    assert tuple(rows[0][:4]) == ("2025/2026", 85, 70, "AAA/A")
    assert float(rows[0][4]) == 3.86
    assert rows[0][5] == 252
