# Documentación RGPD de una instalación de Atlenza

**Uso personal (solo tú, o cuentas de prueba con datos inventados):** te cubre la exención doméstica del RGPD (art. 2.2.c) y no necesitas estos documentos. Aun así, conviene tenerlos preparados.

**En cuanto otras personas usen tu instalación con datos reales** (tu entrenador/a, otras atletas, una amiga como contacto de «Entreno sola»), eres **responsable del tratamiento**. Además tratas datos de salud, que son categoría especial (art. 9). Entonces necesitas:

| Documento | Para qué | Plantilla |
|---|---|---|
| Registro de actividades de tratamiento (RAT) | Art. 30. Qué datos tratas, para qué, cuánto tiempo y con qué medidas. | [`registro-actividades.md`](registro-actividades.md) |
| Evaluación de impacto (EIPD) | Art. 35. Obligatoria con datos de salud a cierta escala; recomendable siempre que los trates. | [`eipd.md`](eipd.md) |
| Contrato de encargado | Art. 28. Si alguien trata datos por cuenta tuya, p. ej. quien te administra el servidor. | [`contrato-encargado.md`](contrato-encargado.md) |
| Política de privacidad | Arts. 13 y 14. Ya la genera la app en `/legal/privacidad` con `LEGAL_NAME`, `LEGAL_EMAIL`… | — |
| Hoja informativa para atletas sin cuenta | Arts. 13 y 14. Entrégala **antes** de crear la ficha. La genera la app en `/legal/fichas`; se imprime o se envía el enlace. | — |
| Registro de brechas y plan de respuesta | Art. 33. | [`../seguridad-incidentes.md`](../seguridad-incidentes.md) |

Estas plantillas no son asesoramiento jurídico. Para un uso con terceros de cierta entidad, revísalas con un profesional. La AEPD tiene la herramienta gratuita **Facilita RGPD** para casos sencillos.

## Fichas de atletas sin cuenta (Suite de entrenadora)

Un alias que solo tú conoces es **seudonimización, no anonimización** (considerando 26): los datos siguen siendo personales y la responsable eres tú. La atleta no tiene cuenta, así que sus derechos los atiendes tú, desde su ficha → «Privacidad: descargar, limitar o borrar»:

| Derecho | Qué hacer | Límite |
|---|---|---|
| Acceso y portabilidad (arts. 15 y 20) | JSON (ficha entera, cuotas incluidas) y CSV (sesiones y plan) | Tus notas privadas cifradas de profesional (NC14) no salen; pendiente de revisión legal |
| Supresión (art. 17) | Escribir el alias y «Borrar para siempre» | Sin papelera. Las copias de seguridad la conservan hasta que rotan. Los ingresos que aceptaste en tus Finanzas se quedan, sin alias ni enlace a la ficha |
| Limitación (art. 18) | «Limitar el tratamiento» | Se conserva todo; no se planifica ni se ve el plan |
| Pasar a tener cuenta (v3.13) | Ficha → «Pasar a tener cuenta»: enlace de un solo uso | La atleta hereda el histórico o lo borra entero. Tus notas de la ficha se borran; las cuotas se quedan contigo con el alias y salen en su exportación. Desde ese momento sus derechos los ejerce ella |
| Plazo de conservación (art. 5.1.e) | «Mis atletas» → «Retención de fichas archivadas» | Sin plazo configurado no hay aviso; la app no borra sola |
