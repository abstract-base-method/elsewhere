.PHONY: dev run test

dev: .env node_modules
	podman kube play --replace dev/pod.yaml
	podman wait --condition=healthy nygmatica-dev-postgres nygmatica-dev-redis

run: .env node_modules dev
	laravel migrate
	laravel dev

test: .env node_modules
	npm test
	npm run types:check
	npm run check
	npm run build
	cargo test --no-fail-fast

.env:
	laravel key:generate

node_modules:
	npm ci
