CREATE TABLE IF NOT EXISTS knowledge_document_topics (
    document_id bigint NOT NULL REFERENCES knowledge_documents(id) ON DELETE CASCADE,
    topic text NOT NULL,
    PRIMARY KEY(document_id, topic)
);

CREATE INDEX IF NOT EXISTS knowledge_document_topics_topic_idx
    ON knowledge_document_topics(topic, document_id);

INSERT INTO schema_migrations(version) VALUES ('013_aeis_knowledge_topics') ON CONFLICT DO NOTHING;
