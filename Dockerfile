FROM node:24.19.0-alpine AS source

RUN npm install --global pnpm@11.20.0

WORKDIR /workspace

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY apps/web/package.json apps/web/package.json
COPY packages/api-client/package.json packages/api-client/package.json
COPY packages/domain/package.json packages/domain/package.json
COPY packages/i18n/package.json packages/i18n/package.json
COPY packages/ui/package.json packages/ui/package.json

RUN pnpm install --frozen-lockfile --filter @omf-mes/web...

COPY apps/web apps/web
COPY packages packages

ARG VITE_API_BASE_URL=/api
ENV VITE_API_BASE_URL=${VITE_API_BASE_URL}

FROM source AS typecheck

RUN pnpm -r typecheck && touch /typecheck.passed

FROM source AS test

# 작업자 12 — 빌드 러너는 CPU 36개다. 4개로 돌리던 때 이 단계가 빌드 18분 중 15분이었다.
# 더 올리기 전에는 findBy 대기(5초)에 걸려 흔들리는 시험이 없는지부터 본다.
ARG SKIP_WEB_TESTS=false
RUN if [ "${SKIP_WEB_TESTS}" = "true" ]; then \
    echo "web tests skipped"; \
  else \
    TZ=Asia/Seoul pnpm --filter @omf-mes/web exec vitest run --maxWorkers=12 --testTimeout=15000; \
  fi && touch /test.passed

FROM source AS build

# ⛔ 아래 두 값은 이 `build` 단계에만 선언한다. `source` 로 올리면 시험이 넘긴 값을 읽고, 릴리스마다 시험 캐시가 무효가 된다.
# ⚠ 초기 비밀번호 값은 빌드 산출물 JS 에 박힌다.
ARG VITE_DEFAULT_INITIAL_PASSWORD=
ENV VITE_DEFAULT_INITIAL_PASSWORD=${VITE_DEFAULT_INITIAL_PASSWORD}

ARG VITE_APP_VERSION=
ENV VITE_APP_VERSION=${VITE_APP_VERSION}

RUN pnpm --filter @omf-mes/web build

# ⛔ runtime 은 이 단계를 거쳐야만 dist 를 받는다. 직접 `build` 에서 복사하면 타입 검사와 시험이 실패해도 이미지가 나간다.
FROM scratch AS verified

COPY --from=typecheck /typecheck.passed /typecheck.passed
COPY --from=test /test.passed /test.passed
COPY --from=build /workspace/apps/web/dist /dist

FROM nginx:1.28.3-alpine AS runtime

COPY deploy/nginx/default.conf.template /etc/nginx/templates/default.conf.template
COPY --from=verified /dist /usr/share/nginx/html

ENV NGINX_ENVSUBST_FILTER=^API_UPSTREAM$

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 \
  CMD wget --quiet --output-document=- http://127.0.0.1:8080/healthz >/dev/null || exit 1
