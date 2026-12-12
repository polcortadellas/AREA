# glibc, not alpine: rollup's native musl parser fails on react-dom ("Code is nested too deeply").
FROM node:22-slim AS build
WORKDIR /repo/web
COPY web/package.json web/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY shared /repo/shared
COPY web ./
ARG VITE_API_URL=http://localhost:8080
ENV VITE_API_URL=$VITE_API_URL
RUN npm run build

# Not nginx-unprivileged: its tags are rarely rebuilt. Same non-root setup below.
FROM nginx:1.30-alpine
RUN apk upgrade --no-cache \
 && sed -i -e '/^user /d' -e 's,/run/nginx.pid,/tmp/nginx.pid,' /etc/nginx/nginx.conf \
 && sed -i '/^http {/a \    client_body_temp_path /tmp/client_temp;\n    proxy_temp_path /tmp/proxy_temp;\n    fastcgi_temp_path /tmp/fastcgi_temp;\n    uwsgi_temp_path /tmp/uwsgi_temp;\n    scgi_temp_path /tmp/scgi_temp;' /etc/nginx/nginx.conf \
 && ! grep -q '^user ' /etc/nginx/nginx.conf \
 && grep -q 'pid  */tmp/nginx.pid;' /etc/nginx/nginx.conf \
 && grep -q 'scgi_temp_path /tmp/scgi_temp;' /etc/nginx/nginx.conf \
 && chown -R nginx:nginx /var/cache/nginx
USER nginx
COPY web/nginx.conf /etc/nginx/conf.d/default.conf
COPY web/security-headers.conf /etc/nginx/snippets/security-headers.conf
COPY --from=build /repo/web/dist /usr/share/nginx/html
RUN nginx -t
EXPOSE 8080
