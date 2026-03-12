-- Home Intelligence Seed Data: Categories
-- Version: 002

-- ===========================================
-- EXPENSE CATEGORIES (Gastos)
-- ===========================================

INSERT INTO categories (name, type, color, icon, sort_order) VALUES
-- Servicios del hogar
('Alquiler', 'expense', '#EF4444', 'home', 1),
('ABL', 'expense', '#F97316', 'building', 2),
('Luz', 'expense', '#EAB308', 'zap', 3),
('Gas', 'expense', '#F97316', 'flame', 4),
('Agua', 'expense', '#3B82F6', 'droplet', 5),

-- Tarjetas de crédito
('AMEX', 'expense', '#8B5CF6', 'credit-card', 10),
('Visa Brubank', 'expense', '#6366F1', 'credit-card', 11),
('Master Santander', 'expense', '#EC4899', 'credit-card', 12),
('Visa Santander', 'expense', '#14B8A6', 'credit-card', 13),

-- Otros gastos
('Préstamos', 'expense', '#DC2626', 'banknote', 20),
('Ayudas/Asistencias', 'expense', '#059669', 'heart-handshake', 21),
('Compras y Cursos', 'expense', '#7C3AED', 'shopping-bag', 22),
('Gastos con Débito/Extracciones', 'expense', '#64748B', 'wallet', 23);

-- ===========================================
-- INCOME CATEGORIES (Ingresos)
-- ===========================================

INSERT INTO categories (name, type, color, icon, sort_order) VALUES
('Sueldo', 'income', '#10B981', 'briefcase', 1),
('Aguinaldo', 'income', '#34D399', 'gift', 2),
('Extraordinarios', 'income', '#6EE7B7', 'sparkles', 3),
('Saldo Mes Anterior', 'income', '#A7F3D0', 'calendar-check', 4);

-- ===========================================
-- TRANSFER CATEGORIES (Transferencias)
-- ===========================================

INSERT INTO categories (name, type, color, icon, sort_order) VALUES
('Transf. a Otras Cuentas', 'transfer', '#0EA5E9', 'arrow-right-left', 1),
('Transf. a Ahorros', 'transfer', '#06B6D4', 'piggy-bank', 2),
('Transf. desde Ahorros', 'transfer', '#22D3EE', 'piggy-bank', 3);
