# Servicio de copias cifradas (perfil "backup" de docker-compose.yml).
FROM alpine:3.25
# v3.15.1 · la fecha invalida la caché: cada actualización trae los parches de Alpine
ARG PATCH_DAY=""
RUN echo "parches: ${PATCH_DAY:-sin fecha}" && apk upgrade --no-cache && apk add --no-cache postgresql17-client age tzdata rsync openssh-client tar
COPY backup.sh loop.sh /usr/local/bin/
RUN chmod +x /usr/local/bin/backup.sh /usr/local/bin/loop.sh
ENV TZ=Europe/Madrid
CMD ["/usr/local/bin/loop.sh"]
