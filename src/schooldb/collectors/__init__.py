from .moe import collect_moe_schools
from .moe_knowledge import collect_moe_aeis, collect_moe_knowledge, collect_moe_news, repair_moe_knowledge
from .moe_syllabus import analyse_moe_primary_syllabus, collect_moe_primary_syllabus
from .moe_supplements import collect_moe_supplements
from .nsg import collect_nsg_reconcile, collect_nsg_results
from .schlah import collect_schlah_cca
from .sgexam import collect_sgexam_papers, collect_sgexam_pdfs
from .schoolmatters import (
    collect_schoolmatters_data,
    collect_schoolmatters_demographics,
    collect_schoolmatters_insights,
    collect_schoolmatters_nsg,
    collect_schoolmatters_nsg_jc,
    reconcile_schoolmatters_syf,
    collect_schoolmatters_syf,
    collect_schoolmatters_syf_videos,
)
from .datagov import collect_datagov_postsecondary
from .datagov import collect_datagov_private_institutions
from .amity import collect_amity_official
from .onemap_coordinates import collect_onemap_coordinates
from .private_official import collect_private_official
from .reconcile_profiles import reconcile_institution_profiles
from .sgschooling import (
    collect_sgschooling_cutoffs,
    collect_sgschooling_p1,
    collect_sgschooling_p1_live,
    collect_sgschooling_pv,
)
from .sgschoolkaki import (
    collect_kaki_jc,
    collect_kaki_polytechnics,
    collect_kaki_preschool_fees,
    collect_kaki_statistics_rankings,
    collect_kaki_secondary,
    collect_kaki_universities,
)

__all__ = [
    "collect_moe_schools",
    "collect_moe_supplements",
    "collect_moe_knowledge",
    "collect_moe_aeis",
    "collect_moe_news",
    "collect_moe_primary_syllabus",
    "analyse_moe_primary_syllabus",
    "repair_moe_knowledge",
    "collect_nsg_results",
    "collect_schlah_cca",
    "collect_sgexam_papers",
    "collect_sgexam_pdfs",
    "collect_schoolmatters_data",
    "collect_schoolmatters_demographics",
    "collect_schoolmatters_insights",
    "collect_schoolmatters_nsg",
    "collect_schoolmatters_nsg_jc",
    "reconcile_schoolmatters_syf",
    "collect_schoolmatters_syf",
    "collect_schoolmatters_syf_videos",
    "collect_datagov_postsecondary",
    "collect_datagov_private_institutions",
    "collect_amity_official",
    "collect_onemap_coordinates",
    "collect_private_official",
    "reconcile_institution_profiles",
    "collect_sgschooling_cutoffs",
    "collect_sgschooling_p1",
    "collect_sgschooling_p1_live",
    "collect_sgschooling_pv",
    "collect_kaki_jc",
    "collect_kaki_polytechnics",
    "collect_kaki_preschool_fees",
    "collect_kaki_statistics_rankings",
    "collect_kaki_secondary",
    "collect_kaki_universities",
]
