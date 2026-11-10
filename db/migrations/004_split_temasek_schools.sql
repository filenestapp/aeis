DO $$
DECLARE
    old_id bigint;
    primary_id bigint;
    secondary_id bigint;
BEGIN
    IF EXISTS (SELECT 1 FROM schema_migrations WHERE version = '004_split_temasek_schools') THEN
        RETURN;
    END IF;

    SELECT id INTO old_id FROM institutions
    WHERE canonical_name = 'Temasek Junior College' AND level = 'mixed';
    IF old_id IS NULL THEN
        RETURN;
    END IF;

    INSERT INTO institutions(slug, canonical_name, normalized_name, level)
    VALUES ('temasek-primary', 'Temasek Primary School', 'temasek', 'primary')
    ON CONFLICT(normalized_name, level) DO NOTHING;
    INSERT INTO institutions(slug, canonical_name, normalized_name, level)
    VALUES ('temasek-secondary', 'Temasek Secondary School', 'temasek', 'secondary')
    ON CONFLICT(normalized_name, level) DO NOTHING;

    SELECT id INTO primary_id FROM institutions WHERE normalized_name = 'temasek' AND level = 'primary';
    SELECT id INTO secondary_id FROM institutions WHERE normalized_name = 'temasek' AND level = 'secondary';

    UPDATE institution_aliases SET institution_id = primary_id
    WHERE institution_id = old_id AND lower(alias) LIKE '%primary%';
    UPDATE institution_aliases SET institution_id = secondary_id
    WHERE institution_id = old_id
      AND (lower(alias) = 'temasek' OR lower(alias) = 'temasek secondary school');

    UPDATE p1_registration SET institution_id = primary_id WHERE institution_id = old_id;
    UPDATE admission_cutoffs SET institution_id = secondary_id
    WHERE institution_id = old_id AND stage = 'secondary';
    UPDATE cca_rankings SET institution_id = primary_id
    WHERE institution_id = old_id AND level = 'primary';
    UPDATE cca_rankings SET institution_id = secondary_id
    WHERE institution_id = old_id AND level = 'secondary';
    UPDATE cca_outcomes c SET institution_id = primary_id
    FROM raw_documents d
    WHERE c.source_document_id = d.id AND c.institution_id = old_id
      AND d.url LIKE '%/primary-schools/%';
    UPDATE cca_outcomes c SET institution_id = secondary_id
    FROM raw_documents d
    WHERE c.source_document_id = d.id AND c.institution_id = old_id
      AND d.url LIKE '%/secondary-schools/%';

    DELETE FROM school_subjects WHERE institution_id = old_id;
    DELETE FROM school_current_ccas WHERE institution_id = old_id;
    DELETE FROM school_programmes WHERE institution_id = old_id;
END $$;

INSERT INTO schema_migrations(version) VALUES ('004_split_temasek_schools') ON CONFLICT DO NOTHING;
