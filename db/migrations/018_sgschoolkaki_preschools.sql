ALTER TABLE institutions DROP CONSTRAINT IF EXISTS institutions_level_check;
ALTER TABLE institutions ADD CONSTRAINT institutions_level_check
CHECK (level IN (
    'primary', 'secondary', 'jc', 'polytechnic', 'university', 'preschool', 'arts', 'ite',
    'government_affiliated', 'private', 'mixed', 'unknown'
));

CREATE TABLE IF NOT EXISTS preschool_profiles (
    institution_id bigint PRIMARY KEY REFERENCES institutions(id) ON DELETE CASCADE,
    centre_name text NOT NULL DEFAULT '',
    centre_id text,
    ecda_centre_code text,
    scheme text NOT NULL,
    scheme_label text NOT NULL DEFAULT '',
    operator text NOT NULL DEFAULT '',
    operator_slug text NOT NULL DEFAULT '',
    address text NOT NULL DEFAULT '',
    postal_code text NOT NULL DEFAULT '',
    planning_area text NOT NULL DEFAULT '',
    latitude numeric(10,7),
    longitude numeric(10,7),
    detail_url text,
    programmes jsonb NOT NULL DEFAULT '[]'::jsonb,
    care_types jsonb NOT NULL DEFAULT '[]'::jsonb,
    hours_weekday text,
    hours_saturday text,
    extended_hours boolean,
    spark_certified boolean,
    food_offered text,
    transport boolean,
    second_languages text,
    vacancy jsonb NOT NULL DEFAULT '{}'::jsonb,
    status text NOT NULL DEFAULT 'active',
    source_document_id bigint NOT NULL REFERENCES raw_documents(id),
    updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE preschool_profiles ADD COLUMN IF NOT EXISTS centre_name text NOT NULL DEFAULT '';

CREATE UNIQUE INDEX IF NOT EXISTS preschool_profiles_centre_id_idx
    ON preschool_profiles(centre_id) WHERE centre_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS preschool_profiles_area_idx
    ON preschool_profiles(planning_area, scheme);

CREATE TABLE IF NOT EXISTS preschool_programmes (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    institution_id bigint NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
    programme text NOT NULL,
    age_range text NOT NULL DEFAULT '',
    session text NOT NULL DEFAULT '',
    source_document_id bigint NOT NULL REFERENCES raw_documents(id),
    UNIQUE(institution_id, programme, age_range, session, source_document_id)
);

CREATE TABLE IF NOT EXISTS preschool_fees (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    institution_id bigint NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
    fee_year integer NOT NULL CHECK (fee_year BETWEEN 2000 AND 2100),
    fee_scope text NOT NULL CHECK (fee_scope IN ('directory_minimum', 'programme', 'benchmark')),
    programme text NOT NULL DEFAULT '',
    session text NOT NULL DEFAULT '',
    citizenship text NOT NULL CHECK (citizenship IN ('sc', 'pr', 'foreigner', 'all')),
    amount_type text NOT NULL CHECK (amount_type IN ('gross', 'after_subsidy', 'minimum_published', 'range_low', 'range_high')),
    monthly_amount numeric(12,2),
    currency text NOT NULL DEFAULT 'SGD',
    gst_included boolean,
    raw_value text NOT NULL DEFAULT '',
    source_document_id bigint NOT NULL REFERENCES raw_documents(id),
    collected_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE(institution_id, fee_year, fee_scope, programme, session, citizenship, amount_type, source_document_id)
);

CREATE INDEX IF NOT EXISTS preschool_fees_lookup_idx
    ON preschool_fees(fee_year, programme, citizenship, monthly_amount);

CREATE TABLE IF NOT EXISTS preschool_charges (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    institution_id bigint NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
    fee_year integer NOT NULL CHECK (fee_year BETWEEN 2000 AND 2100),
    charge_type text NOT NULL,
    amount numeric(12,2),
    currency text NOT NULL DEFAULT 'SGD',
    frequency text NOT NULL DEFAULT 'once',
    required boolean,
    description text NOT NULL DEFAULT '',
    source_document_id bigint NOT NULL REFERENCES raw_documents(id),
    collected_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE(institution_id, fee_year, charge_type, frequency, source_document_id)
);

CREATE TABLE IF NOT EXISTS preschool_subsidy_rates (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    effective_from date NOT NULL,
    effective_to date,
    service_type text NOT NULL CHECK (service_type IN ('childcare', 'infant_care', 'kindergarten')),
    eligibility text NOT NULL CHECK (eligibility IN ('working_mother', 'non_working', 'all')),
    citizenship text NOT NULL DEFAULT 'sc',
    income_min numeric(12,2),
    income_max numeric(12,2),
    basic_amount numeric(12,2),
    additional_amount numeric(12,2),
    currency text NOT NULL DEFAULT 'SGD',
    raw_value text NOT NULL DEFAULT '',
    source_document_id bigint NOT NULL REFERENCES raw_documents(id),
    collected_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE(effective_from, service_type, eligibility, citizenship, income_min, income_max, source_document_id)
);

CREATE INDEX IF NOT EXISTS preschool_subsidy_lookup_idx
    ON preschool_subsidy_rates(service_type, eligibility, income_min, income_max);

CREATE TABLE IF NOT EXISTS preschool_vacancies (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    institution_id bigint NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
    updated_on date,
    programme text NOT NULL,
    status text NOT NULL,
    source_document_id bigint NOT NULL REFERENCES raw_documents(id),
    collected_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE(institution_id, updated_on, programme, source_document_id)
);

CREATE INDEX IF NOT EXISTS preschool_vacancy_lookup_idx
    ON preschool_vacancies(updated_on, programme, status);

INSERT INTO schema_migrations(version) VALUES ('018_sgschoolkaki_preschools') ON CONFLICT DO NOTHING;
