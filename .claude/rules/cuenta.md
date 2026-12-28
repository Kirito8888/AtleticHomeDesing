---
paths:
  - "src/lib/account/**"
  - "src/app/api/{account,export}/**"
  - "src/components/privacy/**"
---

# Exportación guiada de la cuenta

- Exportación guiada (v3.2 N): `GET /api/account/export?modules=…&sensitive=1` (`lib/account/export-modules.ts`). **Lo cifrado (ciclo, salud de la mujer, ISAK, bienestar, «entreno sola») no sale salvo `sensitive=1`, ni como clave**; de otras personas nunca sale nada (comentarios ajenos, vínculos y contactos solo con papel/estado/fecha: lista blanca en `exportAccount`). **Toda exportación nueva lleva `AUTHORSHIP_NOTICE` idéntico y sin datos de la instalación** (`src/test/export-notice.test.ts`); los CSV de `/api/export/*` son la única excepción (no se les pone pie).
- Vídeos de lanzamientos (v3.16): en la exportación van sus datos (`training.throwVideos`, sin la ruta; desde v3.18 también las marcas de sus medidas); el fichero se baja con «Descargar» en su sesión. No son salud: no dependen de `sensitive`. Los ficheros caen con la carpeta de la cuenta (`purgeUserFiles`).
