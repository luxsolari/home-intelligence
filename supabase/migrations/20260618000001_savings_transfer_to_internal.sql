SET client_encoding = 'UTF8';

-- "Transf. a Ahorros" y "Transf. desde Ahorros" pasan a ser transferencias
-- internas, habilitando el selector de cuenta destino en el formulario.
-- Esto permite trazar el flujo de capital hacia/desde carteras de inversión
-- sin necesidad de una categoría separada.
UPDATE public.categories
SET is_internal_transfer = true
WHERE name IN ('Transf. a Ahorros', 'Transf. desde Ahorros');
