# Migración técnica de v3.17.0 a v3.18.0

> **Documento histórico:** no describe necesariamente la app de hoy. Índice: [docs/README.md](README.md).

> **Estado: v3.18.0 cerrada (propuesta; el número lo decide la usuaria).** Sirve desde v3.17.x; desde una anterior, lee también las guías intermedias.

**Con migración:** `20280901080000_v3_18_features` (solo añade la columna `measure` a `ThrowVideo`). Sin variables, dependencias ni cambios de condiciones.

## 1. Actualizar

```bash
./scripts/update.sh
```

```bash
bash scripts/ops/doctor.sh --all
```

## 2. Probar en el iPhone

Graba a 240 fps, **de lado, con el móvil en un trípode** y con algo horizontal en la imagen. Súbelo desde **Archivos**, como en la guía de la v3.16.

1. En el intento: **Ver vídeo → Medir → Salida**.
2. Marca la suelta y comprueba que los fps de grabación son 240.
3. Marca la horizontal. Toca el vídeo: debe salir la lupa con la imagen **del fotograma que ves**, no en negro. Arrastra y mira que la marca va más despacio que el dedo.
4. Marca puntos del implemento. Tras el primero te pide repetirlo; después avanza solo. Marca 10 o más.
5. Marca el punto fijo del fondo. Debe salir el ángulo con su margen, y la velocidad «sin número».
6. Pon la longitud real de la jabalina, medida por ti, y marca la escala con ella en la suelta. Debe salir la velocidad.
7. Marca cola y punta. Deben salir la actitud y el ángulo de ataque.
8. Cierra el vídeo, recarga y vuelve a abrirlo: los mismos números.
9. Mide el mismo lanzamiento otra vez desde cero («Borrar medidas»). Los dos ángulos deberían diferir menos que la suma de sus márgenes. Si no, apunta los dos.
10. En **Dibujar**, prueba una línea y un ángulo, **Deshacer** y **Borrar**.

Si algo falla, apunta el modelo, la versión de iOS, los fps y el texto que sale.

## 3. Volver atrás

La versión anterior funciona con la columna nueva; las medidas se conservan, pero no se ven.
