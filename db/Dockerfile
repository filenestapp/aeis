FROM pgvector/pgvector:pg16
COPY migrations /migrations
COPY migrate.sh /migrate.sh
RUN chmod +x /migrate.sh
ENTRYPOINT ["/migrate.sh"]
