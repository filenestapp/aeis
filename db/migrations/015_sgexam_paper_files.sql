CREATE TABLE IF NOT EXISTS practice_paper_files (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    practice_paper_id bigint NOT NULL UNIQUE REFERENCES practice_papers(id) ON DELETE CASCADE,
    article_document_id bigint REFERENCES raw_documents(id),
    download_document_id bigint REFERENCES raw_documents(id),
    download_url text,
    local_path text,
    sha256 text,
    byte_size bigint CHECK (byte_size >= 0),
    content_type text,
    download_status text NOT NULL DEFAULT 'pending'
        CHECK (download_status IN ('pending', 'complete', 'unavailable', 'not_pdf', 'failed')),
    download_error text,
    attempted_at timestamptz,
    downloaded_at timestamptz
);

CREATE INDEX IF NOT EXISTS practice_paper_files_status_idx
    ON practice_paper_files(download_status, practice_paper_id);

INSERT INTO schema_migrations(version) VALUES ('015_sgexam_paper_files') ON CONFLICT DO NOTHING;
