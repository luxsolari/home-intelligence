# Home Intelligence - Gestión Financiera Familiar

[![Deployed on Vercel](https://img.shields.io/badge/Deployed%20on-Vercel-black?style=for-the-badge&logo=vercel)](https://vercel.com/lux-solaris-projects/v0-libro-gas-fin-prototipo)
[![Built with v0](https://img.shields.io/badge/Built%20with-v0.app-black?style=for-the-badge)](https://v0.app/chat/gDqlN2TLmKe)
[![Next.js](https://img.shields.io/badge/Next.js-16-black?style=for-the-badge&logo=next.js)](https://nextjs.org)
[![Supabase](https://img.shields.io/badge/Supabase-Ready-3ECF8E?style=for-the-badge&logo=supabase)](https://supabase.com)

Aplicación web moderna de gestión financiera familiar diseñada para el mercado argentino, con soporte multi-moneda (ARS, USD Oficial, USD Crypto) y seguimiento de activos.

<img width="1895" height="946" alt="image" src="https://github.com/user-attachments/assets/5d33847c-743c-430d-9e2f-7ed2ef30e835" />

## 🚀 Características

- 📊 **Dashboard Financiero** - KPIs, gráficos y resumen mensual
- 💰 **Gestión de Transacciones** - Gastos, ingresos y transferencias
- 💵 **Multi-Moneda** - ARS, USD Oficial, USD Crypto con conversión automática
- 📈 **Cotizaciones en Tiempo Real** - Integración con APIs de tipos de cambio
- 💳 **Seguimiento de Suscripciones** - Control de servicios recurrentes
- 🏦 **Gestión de Activos** - Inversiones, cripto, ahorros
- 📥 **Importación de Datos** - Carga masiva desde CSV
- 👥 **Multi-Usuario** - Roles de Admin y Miembro
- 🔐 **Autenticación Segura** - Powered by Supabase Auth
- 🎨 **Temas Personalizables** - Modo claro/oscuro

## 🛠️ Stack Tecnológico

- **Frontend**: Next.js 16 (App Router), React 19, TypeScript
- **Styling**: Tailwind CSS v4, shadcn/ui
- **Backend**: Supabase (PostgreSQL + Auth + RLS)
- **Deployment**: Vercel
- **State Management**: SWR para data fetching
- **Forms**: React Hook Form + Zod
- **Charts**: Recharts

## 📚 Documentación

Documentación completa disponible en [`/docs`](./docs):

### Para Desarrolladores

- [Guía de Inicio Rápido](./docs/01-getting-started.md)
- [Arquitectura del Sistema](./docs/02-architecture.md)
- [Esquema de Base de Datos](./docs/03-database-schema.md)
- [Guía de Desarrollo](./docs/04-development-guide.md)
- [Migraciones de Base de Datos](./docs/05-database-migrations.md)
- [Migración 006 - Savings Transfers](./docs/06-migration-006-savings-transfers.md)
- [Contrato de Manejo de Fechas](./docs/14-date-handling-contract.md)
- [Plan de Rework de Historial de Sync](./docs/13-sync-history-rework-plan.md)

### Para Agentes de IA

- [Instrucciones para IA](./docs/08-ai-instructions.md)
- [Contexto del Proyecto](./docs/09-project-context.md)

### Recursos Adicionales

- [Notas de Versión](./docs/11-release-notes.md)
- [Troubleshooting](./docs/10-troubleshooting.md)

## 🚀 Inicio Rápido

### Prerequisitos

- Node.js 18+
- pnpm (recomendado) o npm
- Cuenta en Supabase

### Instalación

```bash
# Clonar repositorio
git clone https://github.com/luxsolari/v0-libro-gas-fin.git
cd v0-libro-gas-fin

# Instalar dependencias
pnpm install

# Configurar variables de entorno
cp .env.example .env.local
# Editar .env.local con tus credenciales de Supabase

# Iniciar servidor de desarrollo
pnpm dev
```

Visita [http://localhost:3000](http://localhost:3000) y crea tu cuenta de administrador.

## 🏗️ Estructura del Proyecto

```
v0-libro-gas-fin/
├── app/                 # Next.js App Router
│   ├── (dashboard)/    # Rutas protegidas
│   └── auth/           # Autenticación
├── components/         # Componentes React
│   ├── ui/            # shadcn/ui components
│   └── [feature]/     # Feature components
├── lib/               # Lógica de negocio
│   ├── actions/       # Server Actions
│   ├── supabase/      # Clientes Supabase
│   └── types.ts       # TypeScript types
├── scripts/           # Migraciones SQL
└── docs/              # Documentación
```

## 🔧 Comandos Disponibles

```bash
pnpm dev          # Servidor de desarrollo
pnpm build        # Build de producción
pnpm start        # Servidor de producción
pnpm lint         # Ejecutar linter
```

## 🤝 Contribuir

1. Fork el proyecto
2. Crea tu feature branch (`git checkout -b feature/AmazingFeature`)
3. Commit tus cambios (`git commit -m 'feat: add amazing feature'`)
4. Push al branch (`git push origin feature/AmazingFeature`)
5. Abre un Pull Request

Ver [Guía de Desarrollo](./docs/04-development-guide.md) para convenciones y mejores prácticas.

## 🐛 Reportar Issues

Si encuentras un bug o tienes una sugerencia:

1. Busca en [Issues](https://github.com/luxsolari/v0-libro-gas-fin/issues) existentes
2. Si no existe, crea uno nuevo con:
   - Descripción clara del problema
   - Pasos para reproducir
   - Comportamiento esperado vs actual
   - Screenshots si aplica

## 📝 Licencia

Este proyecto está bajo licencia MIT. Ver [LICENSE](./LICENSE) para más detalles.

## 🔗 Enlaces

- **Aplicación en Producción**: [https://vercel.com/lux-solaris-projects/v0-libro-gas-fin-prototipo](https://vercel.com/lux-solaris-projects/v0-libro-gas-fin-prototipo)
- **Chat de v0**: [https://v0.app/chat/gDqlN2TLmKe](https://v0.app/chat/gDqlN2TLmKe)
- **Documentación Completa**: [/docs](./docs)

## 👥 Autores

- **Luciano Laje (Lux Solari)** - Desarrollo inicial

## 🙏 Agradecimientos

- [v0.app](https://v0.app) por la plataforma de desarrollo
- [Vercel](https://vercel.com) por el hosting
- [Supabase](https://supabase.com) por el backend
- [shadcn](https://ui.shadcn.com) por los componentes UI

---

**Última actualización**: Febrero 2026  
**Versión**: 0.1.0

*Automatically synced with [v0.app](https://v0.app) deployments*
