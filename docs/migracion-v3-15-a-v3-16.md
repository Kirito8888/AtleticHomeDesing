# Migración técnica de v3.15.1 a v3.16.0

> **Documento histórico:** no describe necesariamente la app de hoy. Índice: [docs/README.md](README.md).

> **Estado: v3.16.0 cerrada (propuesta; el número lo decide la usuaria).** Sirve desde v3.15.x; desde una anterior, lee también las guías intermedias.

**Con migración:** `20280701080000_v3_16_features` (solo añade la tabla `ThrowVideo`). Sin variables nuevas.
**`TERMS_VERSION` sube a `2026-12-28`:** todas las cuentas vuelven a aceptar las condiciones al entrar.

## 1. Antes de actualizar: el límite del proxy

El manual ponía 20 MB y los trozos llegan a 60 MB. Si no lo cambias, los vídeos grandes fallan con «El servidor no admite ficheros tan grandes».

- **Caddy:** en `/etc/caddy/Caddyfile`, `max_size 64MB`. Después:

```bash
sudo systemctl reload caddy
```

- **nginx:** `client_max_body_size 64m;`. Después:

```bash
sudo nginx -t && sudo systemctl reload nginx
```

- **Nginx Proxy Manager:** en el panel, *Proxy Host* de Atlenza → **Edit** → **Advanced**. Si ya hay un `client_max_body_size`, cámbialo a `64m`; no añadas otro. Sin esa línea vale el límite general del panel: compruébalo con `docker exec <CONTENEDOR> nginx -T | grep client_max_body_size`.

## 2. Comprobar el espacio en disco

Cada persona puede ocupar hasta 1 GB en el volumen `uploads`.

```bash
df -h /var/lib/docker
```

## 3. Actualizar

```bash
./scripts/update.sh
```

```bash
bash scripts/ops/doctor.sh --all
```

Si usas el servicio `backup`, `update.sh` lo reconstruye: la imagen nueva es la que deja fuera los vídeos. Si copias `uploads` a mano, usa la orden nueva del manual § 8.

## 4. Probar en el iPhone

1. En **Fotos**, abre un vídeo a cámara lenta de unos 30 s. Pulsa **Compartir → Guardar en Archivos**.
2. En Atlenza, abre una sesión de técnica **ya hecha** y pulsa «Añadir vídeo» en un intento. Elige el fichero desde **Archivos**.
3. Mira los fps que dice la pantalla: tienen que ser los de grabación (240 o 120). Repite eligiéndolo desde **Fotos**: si salen 30, es iOS quien lo convierte.
4. Marca 4 segundos y pulsa «Cortar y subir». El peso que sale en «Ver vídeo» debe rondar 4/30 del original, más 1 s como mucho.
5. Pulsa «Ver vídeo», avanza de uno en uno y comprueba que cada toque cambia la imagen. Mira también que empieza donde marcaste y que no sale girado.
6. Edita la sesión, cambia una marca y borra un intento anterior: el vídeo sigue en el suyo.
7. Con otra cuenta, la dirección `/api/training/throw-videos/<id>` da 404.

Si algo falla, apunta el modelo, la versión de iOS y el texto que sale.

## 5. Volver atrás

La versión anterior funciona con la tabla nueva. Si con ella editas una sesión que tenía vídeos, al volver a la 3.16 saldrán como «sin intento», para asignarlos otra vez.
