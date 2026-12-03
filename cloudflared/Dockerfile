FROM cloudflare/cloudflared:latest AS cloudflared
FROM alpine:3.20
COPY --from=cloudflared /usr/local/bin/cloudflared /usr/local/bin/cloudflared
COPY entrypoint.sh /entrypoint.sh
# Drop CR so a Windows checkout (core.autocrlf) still runs under Alpine.
RUN tr -d '\015' < /entrypoint.sh > /tmp/entrypoint.sh \
 && mv /tmp/entrypoint.sh /entrypoint.sh \
 && chmod +x /entrypoint.sh
ENTRYPOINT ["/bin/sh", "/entrypoint.sh"]
