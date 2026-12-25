FROM mcr.microsoft.com/playwright:v1.59.1-noble@sha256:b0ab6f3cb99aa7803adbc14d9027ec1785fc6e433b97e134e0f8fe61683b6b53

WORKDIR /worker
ENV PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 PLAYWRIGHT_HTML_OPEN=never RUNNER_TEMP=/tmp/qa
RUN printf '%s\n' '{"private":true,"type":"module"}' > package.json \
    && npm install --prefix /worker --ignore-scripts --no-audit --no-fund --no-package-lock @playwright/test@1.59.1 dotenv@16.6.1 \
    && node -p "require('@playwright/test/package.json').version"

COPY tests/e2e-pw/ tests/e2e-pw/
COPY packages/Webkul/Admin/tests/e2e-pw/ packages/Webkul/Admin/tests/e2e-pw/
COPY packages/Webkul/Shop/tests/e2e-pw/ packages/Webkul/Shop/tests/e2e-pw/
COPY packages/Webkul/Installer/tests/e2e-pw/ packages/Webkul/Installer/tests/e2e-pw/
RUN for suite in Admin Shop Installer; do \
      ln -s /worker/node_modules packages/Webkul/$suite/node_modules; \
    done
USER pwuser
ENTRYPOINT ["node","--experimental-strip-types","tests/e2e-pw/reporting/cli.ts","run"]
