# Home Intelligence - Documentación del Proyecto

Bienvenido a la documentación de **Home Intelligence**, una aplicación de finanzas familiares multi-moneda construida con Next.js 16, Supabase y TypeScript.

## Índice de Documentación

### Para Desarrolladores

1. [**Guía de Inicio Rápido**](./01-getting-started.md) - Configura tu entorno de desarrollo
2. [**Arquitectura del Sistema**](./02-architecture.md) - Comprende la estructura y diseño del proyecto
3. [**Esquema de Base de Datos**](./03-database-schema.md) - Tablas, relaciones y políticas RLS
4. [**Guía de Desarrollo**](./04-development-guide.md) - Convenciones, patrones y mejores prácticas
5. [**API y Server Actions**](./05-api-reference.md) - Referencia de todas las acciones del servidor
6. [**Sistema de Autenticación**](./06-authentication.md) - Flujo de auth y gestión de usuarios
7. [**Guía de Componentes**](./07-components-guide.md) - Catálogo de componentes UI reutilizables

### Para Agentes de IA

1. [**Instrucciones para IA**](./08-ai-instructions.md) - Guía específica para agentes de IA trabajando en el proyecto
2. [**Contexto del Proyecto**](./09-project-context.md) - Historia, decisiones y evolución del proyecto

### Recursos Adicionales

1. [**Troubleshooting**](./10-troubleshooting.md) - Soluciones a problemas comunes
2. [**Roadmap**](./11-roadmap.md) - Funcionalidades planificadas y mejoras futuras
3. [**Contrato de Manejo de Fechas**](./14-date-handling-contract.md) - Reglas para fechas date-only y datetime

## Información General del Proyecto

**Home Intelligence** es una aplicación web de gestión financiera familiar diseñada para el mercado argentino, con soporte para múltiples monedas (ARS, USD) y seguimiento de diferentes tipos de cambio.

### Características Principales

- 📊 **Dashboard financiero** con KPIs y gráficos
- 💰 **Gestión de transacciones** (gastos, ingresos, transferencias)
- 💵 **Multi-moneda** con conversión automática (ARS, USD Oficial, USD Crypto)
- 📈 **Cotizaciones en tiempo real** integradas con APIs externas
- 💳 **Seguimiento de suscripciones** recurrentes
- 🏦 **Gestión de activos** (inversiones, ahorros)
- 📥 **Importación de datos** desde archivos CSV
- 👥 **Multi-usuario** con roles (Admin, Miembro)
- 🔐 **Autenticación segura** con Supabase Auth
- 🎨 **Temas personalizables** (claro/oscuro)

### Stack Tecnológico

- **Frontend**: Next.js 16 (App Router), React 19, TypeScript
- **Styling**: Tailwind CSS v4, shadcn/ui
- **Backend**: Supabase (PostgreSQL + Auth)
- **Despliegue**: Vercel
- **State Management**: SWR para data fetching
- **Forms**: React Hook Form + Zod
- **Charts**: Recharts

## Enlaces Rápidos

- [Repositorio GitHub](https://github.com/luxsolari/v0-libro-gas-fin)
- [Aplicación en Producción](https://vercel.com/lux-solaris-projects/v0-libro-gas-fin-prototipo)
- [Chat de v0](https://v0.app/chat/gDqlN2TLmKe)
- [Panel de Supabase](https://supabase.com/dashboard/project/usumrwjizfclzamdzwhl)

## Primeros Pasos

Si eres nuevo en el proyecto, comienza por:

1. Leer la [Guía de Inicio Rápido](./01-getting-started.md)
2. Revisar la [Arquitectura del Sistema](./02-architecture.md)
3. Familiarizarte con el [Esquema de Base de Datos](./03-database-schema.md)

## Contribuir

Para contribuir al proyecto:

1. Clona el repositorio
2. Configura las variables de entorno (ver [Getting Started](./01-getting-started.md))
3. Lee las convenciones en la [Guía de Desarrollo](./04-development-guide.md)
4. Crea una rama feature y envía un PR

## Soporte

Si encuentras problemas:

1. Consulta la sección de [Troubleshooting](./10-troubleshooting.md)
2. Revisa los issues existentes en GitHub
3. Crea un nuevo issue con detalles del problema

---

**Última actualización**: Febrero 2026  
**Versión**: 0.1.0
