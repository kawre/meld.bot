FROM node:24-trixie-slim AS build
WORKDIR /app
COPY package.json package-lock.json* ./
# The desktop app sends the interface already built, without the lock file and the sources.
RUN [ ! -f package-lock.json ] || npm ci --ignore-scripts --no-fund --no-audit
COPY . .
RUN [ ! -d src ] || npm run build

FROM node:24-trixie-slim
# Container users have numbers that belong to nobody on the host (61001-61004), so even outside they could do nothing.
RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates curl ripgrep \
 && rm -rf /var/lib/apt/lists/* \
 && groupadd --gid 61001 agents && useradd --create-home --uid 61001 --gid 61001 --shell /bin/bash agents && chmod 700 /home/agents \
 && mkdir -m 700 /data && mkdir -m 755 /work \
 && install -d -m 755 -o agents -g agents /opt/programs \
 && install -d -m 700 -o 61004 -g 61004 /vault
WORKDIR /app
COPY package.json ./
COPY core core
COPY providers providers
COPY server server
COPY vault vault
COPY docker/gateway.js docker/update-programs.js docker/busy.js docker/
COPY --from=build /app/dist dist
COPY --from=build /app/node_modules/qr node_modules/qr
COPY --from=build /app/node_modules/@embedpdf/pdfium node_modules/@embedpdf/pdfium
COPY --from=build /app/node_modules/jpeg-js node_modules/jpeg-js
# Programs behind the subscriptions are chosen and downloaded in Meldbot. Their folder comes last,
# so nothing in it can stand in for a system command.
ENV NODE_ENV=production DISABLE_AUTOUPDATER=1 PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin:/opt/programs/bin
EXPOSE 5173
CMD ["node", "server/index.js"]
