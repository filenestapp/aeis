.PHONY: up down migrate collect test build

up:
	docker compose up --build -d postgres migrate api web

down:
	docker compose down

migrate:
	docker compose run --rm migrate

collect:
	docker compose --profile tools run --rm collector

test:
	cd api && go test ./...
	python -m pytest tests -q
	python -m pytest scripts/tests -q -m 'not private_corpus'
	cd web && npm run lint && npm test && npm run build

build:
	docker compose build api web collector

