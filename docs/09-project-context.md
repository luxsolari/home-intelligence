# Contexto del Proyecto

Este documento proporciona el contexto histórico y decisiones de diseño tomadas durante el desarrollo de Home Intelligence.

## Historia del Proyecto

### Origen

Home Intelligence nació de la necesidad de gestionar finanzas familiares en Argentina, donde:
- Múltiples monedas coexisten (ARS, USD)
- Los tipos de cambio fluctúan constantemente
- Las familias necesitan rastrear gastos en diferentes divisas
- La economía requiere planificación financiera detallada

### Evolución

**Fase 1: Prototipo Inicial**
- Construido completamente en v0.app
- Focus en tracking básico de gastos/ingresos
- Soporte inicial para ARS y USD

**Fase 2: Multi-Moneda**
- Agregado USD Oficial, USD Crypto, USD Tarjeta
- Integración con APIs de cotización
- Dashboard con conversiones automáticas

**Fase 3: Características Avanzadas**
- Sistema de suscripciones
- Gestión de activos
- Importación masiva de datos
- Multi-usuario con roles

**Fase 4: Pulido y Seguridad** (Actual)
- RLS policies refinadas
- Sistema de autenticación robusto
- UI/UX mejorada
- Documentación completa

## Decisiones de Diseño

### ¿Por qué Next.js 16?

**Decisión**: Usar Next.js 16 con App Router en lugar de Pages Router o frameworks alternativos.

**Razones**:
1. React Server Components reducen JavaScript enviado al cliente
2. Server Actions eliminan necesidad de API routes
3. Streaming SSR mejora perceived performance
4. Built-in optimizations (images, fonts, etc.)
5. Vercel deployment integration

**Trade-offs**:
- Curva de aprendizaje para RSC/Server Actions
- Ecosistema aún madurando
- Algunos paquetes no compatibles con RSC

### ¿Por qué Supabase?

**Decisión**: Usar Supabase en lugar de Firebase, PlanetScale, o custom backend.

**Razones**:
1. PostgreSQL completo (vs NoSQL limitations)
2. Row Level Security built-in
3. Auth incluida (no third-party service)
4. Real-time capabilities (futuro)
5. Pricing competitivo
6. Excelente DX (auto-generated types)

**Trade-offs**:
- Vendor lock-in moderado
- Less mature que Firebase
- Menos ejemplos/community resources

### ¿Por qué Multi-Moneda?

**Decisión**: Soportar múltiples monedas desde el inicio.

**Razones**:
1. Realidad económica argentina (dolarización informal)
2. Usuarios manejan ARS y USD simultáneamente
3. Diferentes tipos de cambio para diferentes contextos
4. Activos valuados en múltiples divisas

**Trade-offs**:
- Complejidad adicional en UI/UX
- Conversiones pueden ser confusas
- Sincronización de cotizaciones

### ¿Por qué shadcn/ui?

**Decisión**: Usar shadcn/ui en lugar de Material-UI, Chakra, o Ant Design.

**Razones**:
1. Copy-paste components (control total)
2. Radix UI primitives (a11y excellent)
3. Tailwind styling (consistent with rest of app)
4. No npm package bloat
5. Customizable al 100%

**Trade-offs**:
- Más código en repo (vs npm package)
- Actualizaciones manuales
- No hay "out of the box" complex components

### ¿Por qué Roles en lugar de Permisos Granulares?

**Decisión**: Sistema simple de roles (Admin/Member) en lugar de permisos finos.

**Razones**:
1. Aplicación familiar (no enterprise)
2. 2-5 usuarios típicamente
3. Simplicidad > Flexibilidad para este use case
4. Fácil de entender y mantener

**Trade-offs**:
- Menos flexible que RBAC completo
- Puede requerir refactoring si crece

## Problemas Encontrados y Soluciones

### Problema 1: Email Confirmation en v0 Preview

**Problema**: 
Los emails de confirmación apuntaban a `localhost:3000` porque `VERCEL_URL` en v0 preview es diferente del deployment real.

**Solución**:
- Primer usuario: Auto-confirmación usando admin client
- Usuarios subsiguientes: Requieren email confirmation
- Función `getRedirectUrl()` inteligente que prioriza variables correctas

**Aprendizaje**:
Siempre considerar diferencias entre entornos (dev, preview, production).

### Problema 2: RLS Policies Bloqueando Login Page

**Problema**:
Login page necesitaba contar usuarios para mostrar mensaje apropiado, pero RLS bloqueaba acceso a `profiles` para usuarios no autenticados.

**Solución**:
- Creada función PostgreSQL `is_onboarding_complete()` con `SECURITY DEFINER`
- Función solo retorna boolean (no expone PII)
- Granted a rol `anon`

**Aprendizaje**:
Balance entre seguridad y funcionalidad. Usar funciones DB para exponer solo lo necesario.

### Problema 3: Delete User Requiere Admin Client

**Problema**:
`supabase.auth.admin.deleteUser()` solo funciona con service_role key, no con anon key.

**Solución**:
- Crear `createAdminClient()` separado
- Usar solo para operaciones administrativas
- Validar rol de admin antes de llamar

**Aprendizaje**:
Entender diferencia entre clientes: server (anon key) vs admin (service_role key).

### Problema 4: Hydration Errors con Browser Extensions

**Problema**:
Password managers inyectan elementos en inputs, causando hydration mismatches.

**Solución**:
- Es esperado y React lo maneja
- No es un bug real
- Solo genera warning en console

**Aprendizaje**:
No todos los warnings son problemas reales. Algunos son inherentes al ecosistema web.

### Problema 5: Alert() vs Modal Styled

**Problema**:
Múltiples componentes usaban `alert()` nativo del browser, rompiendo la consistencia visual.

**Solución**:
- Reemplazados todos con `useToast()` hook
- AlertDialog para confirmaciones
- Toast notifications para feedback

**Aprendizaje**:
Mantener consistencia UI/UX es importante. Evitar APIs nativas del browser cuando hay alternativas styled.

## Lecciones Aprendidas

### 1. Server Actions Simplifican Mucho

Eliminar API routes reduce boilerplate significativamente. Type-safety end-to-end es invaluable.

### 2. RLS Policies Requieren Planeación

Diseñar policies correctas desde el inicio es más fácil que refactorizar después.

### 3. First User = Admin Pattern

Auto-promover primer usuario a admin simplifica onboarding dramáticamente.

### 4. TypeScript Estricto Desde el Inicio

`strict: true` en tsconfig previene muchos bugs. No usar `any`.

### 5. Documentación es Investment

Tomar tiempo para documentar decisiones y patterns ahorra mucho tiempo después.

## Métricas y Objetivos

### Métricas Actuales

- **Performance**: LCP < 2.5s (objetivo alcanzado)
- **Bundle Size**: ~200KB gzipped (aceptable)
- **Database Queries**: Average <100ms (bueno)
- **Auth Flow**: <3s desde login a dashboard (excelente)

### Objetivos Futuros

- **Real-time Updates**: WebSockets para cotizaciones live
- **Mobile App**: React Native con shared business logic
- **Export/Reports**: PDF exports de reportes financieros
- **Budget Tracking**: Presupuestos mensuales con alertas
- **Notifications**: Email/Push cuando algo importante sucede

## Arquitectura Evolutiva

### Fase Actual: Monolito Modular

```
┌──────────────────────────────────┐
│       Next.js Application        │
│  (Frontend + Backend unified)    │
└──────────────────────────────────┘
              │
              ▼
┌──────────────────────────────────┐
│      Supabase (Backend)          │
│  (DB + Auth + Storage)           │
└──────────────────────────────────┘
```

**Ventajas**:
- Simple de desarrollar y mantener
- Deploy unificado
- Type-safety end-to-end

**Desventajas**:
- Escalado vertical limitado
- Acoplamiento frontend/backend

### Fase Futura: Micro-frontends (Opcional)

Si el proyecto crece significativamente:

```
┌─────────────┐  ┌─────────────┐  ┌─────────────┐
│  Dashboard  │  │   Mobile    │  │   Admin     │
│     App     │  │    App      │  │   Panel     │
└──────┬──────┘  └──────┬──────┘  └──────┬──────┘
       │                │                │
       └────────────────┴────────────────┘
                       │
                       ▼
            ┌──────────────────────┐
            │   API Gateway/BFF    │
            └──────────────────────┘
                       │
                       ▼
            ┌──────────────────────┐
            │   Supabase Backend   │
            └──────────────────────┘
```

## Stack Technology Rationale

### Frontend Stack

```
React 19         → Latest, Server Components
Next.js 16       → Best React framework
TypeScript       → Type safety
Tailwind v4      → Utility-first CSS
shadcn/ui        → Accessible components
```

### Backend Stack

```
Supabase         → All-in-one backend
PostgreSQL       → Relational DB
Row Level Security → Security at DB level
```

### DevOps Stack

```
Vercel           → Seamless Next.js deployment
GitHub           → Version control
v0.app           → Rapid prototyping
```

### Why Not...?

**¿Por qué no Prisma?**
- Supabase client es suficiente
- Type generation integrada
- Menos abstracción = más control

**¿Por qué no tRPC?**
- Server Actions cubren el mismo use case
- Built-in en Next.js
- Less dependencies

**¿Por qué no Redux?**
- Server state > Client state
- SWR para caché
- URL as source of truth

## Contributing Philosophy

### Code Quality > Speed

Preferimos código bien diseñado sobre features rápidas pero frágiles.

### Security First

Seguridad no es opcional. RLS, validación, auth siempre.

### User Experience Matters

UI/UX pulida es tan importante como funcionalidad.

### Document as You Go

Documentar mientras desarrollas, no después.

## Visión a Futuro

### Corto Plazo (3-6 meses)

- [ ] Tests unitarios y de integración
- [ ] Real-time exchange rate updates
- [ ] PDF export de reportes
- [ ] Budget tracking con alertas
- [ ] Dashboard customizable

### Mediano Plazo (6-12 meses)

- [ ] Mobile app (React Native)
- [ ] Bank integration (Open Banking)
- [ ] AI-powered insights
- [ ] Shared family budget planning
- [ ] Multi-currency wallet tracking

### Largo Plazo (1-2 años)

- [ ] Investment portfolio tracking
- [ ] Tax calculations
- [ ] Financial advisor recommendations
- [ ] Crypto portfolio integration
- [ ] Regional expansion (LATAM)

## Conclusión

Home Intelligence empezó como un proyecto simple de tracking de gastos y evolucionó en una plataforma completa de gestión financiera familiar. Las decisiones de arquitectura y tecnología fueron guiadas por:

1. Simplicidad cuando sea posible
2. Seguridad por defecto
3. Performance sin sacrificar DX
4. Escalabilidad futura

El proyecto está bien posicionado para crecer manteniendo estos principios fundamentales.

---

**Última actualización**: Febrero 2026

## Decisión — Sistema multi-cuenta (junio 2026)

La versión 0.9.0 introduce cuentas financieras como dimensión principal del sistema.

Decisiones:

- Los saldos son firmados para todos los tipos de cuenta.
- En tarjetas de crédito, un saldo negativo representa deuda y uno positivo crédito a favor.
- `initial_balance_date` inicia el libro mayor; movimientos anteriores no alteran el saldo.
- `impacts_balance` define un perímetro global sin ocultar ni eliminar movimientos.
- Las transferencias internas se interpretan según el perímetro de origen y destino.
- `is_active` impide movimientos nuevos, pero no retira una cuenta del patrimonio;
  para eso se usa exclusivamente `impacts_balance`.
- Las conciliaciones iniciales son registros internos protegidos y se regeneran
  desde la cuenta. No forman parte de ingresos/gastos operativos ni de exports.
- Dashboard, balances y proyecciones comparten el agregador contable
  `aggregateGlobalTotals`.
- Las reglas de cuenta se aplican también a proyecciones, activos, permisos y solicitudes administrativas.
- Los saldos agregados se calculan mediante consultas agrupadas y utilidades puras testeadas.
