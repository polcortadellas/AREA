# AREA monorepo: server/ (Go), web/ (React + Vite), mobile/ (React Native, Android).
# `make lint` must exit 0 before a PR is opened (M-01 "done when").

.PHONY: install lint lint-server lint-web lint-mobile lint-api secrets audit check-logs check-features rotate-token-key test-backup test-deploy format format-server format-web format-mobile env up up-back up-front down logs generate android

# Docker Compose
env:
	@test ! -f .env || { echo ".env already exists, remove it first"; exit 1; }
	@while IFS= read -r line; do \
		case "$$line" in \
			TOKEN_ENCRYPTION_KEY=change-me) echo "TOKEN_ENCRYPTION_KEY=$$(openssl rand -base64 32)" ;; \
			*=change-me*) echo "$${line%%=*}=$$(openssl rand -hex 24)" ;; \
			*) echo "$$line" ;; \
		esac; \
	done < $(or $(FROM),.env.example) > .env
	@echo ".env created with random secrets"

BACK = postgres backup redis mailpit api worker scheduler

up:
	docker compose up --build -d

# Skip the Android APK build, which takes minutes
up-back:
	docker compose up --build -d $(BACK)

up-front:
	docker compose up --build -d $(BACK) web

down:
	docker compose down

# Re-encrypts every stored token with TOKEN_ENCRYPTION_KEY (docs/security/SEC-CRYPTO.md)
rotate-token-key:
	docker compose run --rm api -role reseal

# Backend + Android emulator + debug app with Metro (hot reload) in the foreground.
# Metro runs on 8082 (see mobile/package.json) because the web app uses 8081.
# Defaults cap llvmpipe software-renderer threads, emulator RAM/CPU, scheduling
# priority (nice -n 10), and Gradle workers (--active-arch-only, --max-workers=2)
# so the desktop compositor never freezes during emulator boot or NDK builds.
ANDROID_HOME ?= $(HOME)/Android/Sdk
AVD ?= area
EMU_GPU ?= auto
EMU_MEM ?= 2560
EMU_CORES ?= 2
EMU_FLAGS ?= -gpu $(EMU_GPU) -memory $(EMU_MEM) -cores $(EMU_CORES) -no-boot-anim -no-audio -no-snapshot
EMULATOR_LOG = /tmp/area-emulator.log
android: export ANDROID_HOME := $(ANDROID_HOME)
android: export PATH := $(ANDROID_HOME)/platform-tools:$(ANDROID_HOME)/emulator:$(PATH)
android: up-back
	@if ! adb get-state >/dev/null 2>&1; then \
		echo "Booting emulator $(AVD) (log: $(EMULATOR_LOG))"; \
		LP_NUM_THREADS=2 nice -n 10 setsid emulator -avd $(AVD) $(EMU_FLAGS) >$(EMULATOR_LOG) 2>&1 & pid=$$!; \
		until adb shell getprop sys.boot_completed 2>/dev/null | grep -q 1; do \
			kill -0 $$pid 2>/dev/null || { echo "Emulator failed to start:"; tail -n 5 $(EMULATOR_LOG); exit 1; }; \
			sleep 2; \
		done; \
	fi
	cd mobile && { npm start & nice -n 10 npm run android -- --no-packager --active-arch-only --extra-params "--max-workers=2"; wait; }

logs:
	docker compose logs -f

# Regenerates server/internal/db/sqlc from internal/db/queries and the migrations
generate:
	cd server && sqlc generate

install:
	cd server && go mod download
	cd web && npm ci
	cd mobile && npm ci

lint: lint-server lint-web lint-mobile lint-api

# golangci-lint also runs go vet; `fmt --diff` fails if gofmt/goimports would change a file.
lint-server:
	cd server && golangci-lint run ./... && golangci-lint fmt --diff ./...

# ESLint (0 warnings allowed), tsc type-check, Prettier check.
lint-web:
	cd web && npm run lint && npm run typecheck && npm run format:check

lint-mobile:
	cd mobile && npm run lint && npm run typecheck && npm run format:check

# OpenAPI contract; rules in server/api/redocly.yaml.
lint-api:
	cd server/api && REDOCLY_TELEMETRY=off npx --yes @redocly/cli@2.73.0 lint openapi.yaml

# Same scan as CI: full git history, rules and allowlists in .gitleaks.toml
secrets:
	docker run --rm -v "$(CURDIR):/repo" zricethezav/gitleaks:v8.28.0 git /repo --redact -v

# Security workflow gates, without Trivy
audit:
	cd server && go run golang.org/x/vuln/cmd/govulncheck@v1.10.0 ./...
	cd web && npm audit --audit-level=high
	cd mobile && npm audit --audit-level=high

# Run after a full demo: fails on leaked tokens or secrets
check-logs:
	scripts/check-logs.sh

# Runs the tests named in docs/TRACEABILITY.md: PASS, FAIL or MANUAL per criterion.
# One feature: make check-features FEATURE=ENG-RETRY
check-features:
	@scripts/check-features.py $(FEATURE)

# Destroys and restores a database in a separate Compose project, not in your stack
test-backup:
	scripts/test-backup.sh

# Deploys, breaks and rolls back releases from a local registry, not on staging
test-deploy:
	scripts/test-deploy.sh

format: format-server format-web format-mobile

format-server:
	cd server && golangci-lint fmt ./...

format-web:
	cd web && npm run format

format-mobile:
	cd mobile && npm run format
