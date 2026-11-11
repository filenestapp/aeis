-- The data.gov.sg CCA dataset publishes the CCA grouping (PHYSICAL SPORTS,
-- UNIFORMED GROUPS, ...) in cca_generic_name and the CCA itself (BADMINTON,
-- SCOUTS, ...) in cca_grouping_desc, so every stored row had the two swapped.
-- The collector now detects this (moe_supplements._cca_grouping_and_name).
UPDATE school_current_ccas
SET grouping = generic_name, generic_name = grouping
WHERE generic_name IN ('PHYSICAL SPORTS', 'UNIFORMED GROUPS', 'VISUAL AND PERFORMING ARTS', 'CLUBS AND SOCIETIES', 'OTHERS')
  AND grouping NOT IN ('PHYSICAL SPORTS', 'UNIFORMED GROUPS', 'VISUAL AND PERFORMING ARTS', 'CLUBS AND SOCIETIES', 'OTHERS');

INSERT INTO schema_migrations(version) VALUES('058_fix_swapped_cca_columns') ON CONFLICT DO NOTHING;
