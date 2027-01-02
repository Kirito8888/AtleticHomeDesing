# Índice de documentos

Lo vigente describe la app como está hoy (v3.29.0). Lo histórico cuenta cómo se llegó aquí: no se reescribe y puede estar superado. Si un documento y el código no coinciden, manda el código.

## Vigentes

### Usar la app
| Documento | Para qué |
|---|---|
| [README](../README.md) | Resumen del proyecto |
| [Guía de usuario](guia-usuario.md) | Cada función, por apartados |
| [Formato del plan en JSON](formato-plan-json.md) | Importar un mesociclo |
| [Formato del JSON de reglas](formato-reglas-json.md) | Exportar e importar «Mis reglas» |

### Instalar y cuidar el servidor
| Documento | Para qué |
|---|---|
| [Manual Docker en Debian](../manual_docker_debian.md) | Instalar, actualizar y copias |
| [Copias en el servidor](servidor-backups.md) | Scripts de copia, verificación y restauración |
| [Endurecimiento](servidor-hardening.md) | SSH, parches y paneles |
| [Llaves SSH](servidor-llaves-ssh.md) | Antes de desactivar la contraseña |
| [Auditoría del servidor](servidor-auditoria.md) | Informe del estado y `doctor.sh` |
| [Incidentes de seguridad](seguridad-incidentes.md) | Qué hacer si algo pasa |

### Desarrollar
| Documento | Para qué |
|---|---|
| [Manual del backend](../manual_backend.md) | Modelos, flujos y todas las rutas de la API |
| [Arquitectura](arquitectura.md) | Piezas, seguridad y dónde está cada cosa |
| [Diseño v3](diseno-v3.md) | Principios y navegación |
| [Estado](estado.md) | Versión, pendientes y trampas |
| [Cómo trabajar](como-trabajar.md) | Pedir trabajo a Claude |
| [Gem de Gemini](gemini-gem.md) | Preparar encargos |
| [Prompts del atleta](roadmap-atleta-prompts.md) | Solo los prefijos de encargo que cita «Cómo trabajar»; los bloques están hechos |
| [Contribuir](../CONTRIBUTING.md) · [Seguridad](../SECURITY.md) · [Avisos de terceros](../THIRD_PARTY_NOTICES.md) | Normas y licencias |

### Protección de datos
[Qué hace falta y cuándo](rgpd/README.md) · [registro de actividades](rgpd/registro-actividades.md) · [evaluación de impacto](rgpd/eipd.md) · [contrato de encargado](rgpd/contrato-encargado.md). Son plantillas: debe revisarlas un profesional.

## Históricos

| Documentos | Qué son |
|---|---|
| [Histórico de bloques](estado-historico.md) | Detalle de cada versión, lo más reciente arriba |
| [CHANGELOG](../CHANGELOG.md) | Cambios por versión |
| `migracion-v*.md` | Una guía por salto de versión. La última: [v3.28 a v3.29](migracion-v3-28-a-v3-29.md) |
| [Roadmap v3.29](roadmap-v3-29.md) | Terminado; guarda las decisiones de la figura, el catálogo y la barra |
| [Roadmap v3.21–v3.28](roadmap-v3-21.md) | Terminado; guarda las decisiones de esas versiones |
| [Roadmap del atleta](roadmap-atleta.md) | Terminado |
| [Roadmap de nutrición](roadmap-nutricion.md) y [sus prompts](roadmap-nutricion-prompts.md) | Terminado |
| [Roadmap de la entrenadora](roadmap-entrenadora.md) | Solo queda E7, que no se hace sin petición expresa |
| [Roadmap v2.7+](roadmap-v2-7.md), [roadmap v3.0](roadmap-v3-0.md), [propuesta v2.2](propuesta-v2-2.md) | Propuestas de su momento |
| [Análisis de competencia](analisis-competencia-feedback.md), [auditoría UI](auditoria-ui.md), [auditoría v3.0](auditoria-v3-0.md) | Análisis de su fecha |
| [Rendimiento v3.10](rendimiento-v3-10.md), [v3.12](rendimiento-v3-12.md), [TTFB v2.4](ttfb-v2-4.md) | Mediciones |
