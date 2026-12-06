#!/bin/sh
set -eu

cd "$(dirname "$0")/../.."

# Stop on the first failure, keeping each runner's exit status and output.
docker compose --profile test build
docker compose up --wait puth laravel
docker compose run --rm --no-deps rust-laravel-assets
docker compose run --rm --no-deps go-laravel-assets
for suite in node-test docs-test js-test js-example-test php-test java-test spring-test rust-test rust-laravel-test go-test go-laravel-test laravel-test; do
    docker compose run --rm --no-deps "$suite"
done
./docker/dev/test-mcp-drafts.sh
./docker/dev/test-mcp-handoff.sh
