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
	cd web && npm run lint && npm run build

build:
	docker compose build api web collector

