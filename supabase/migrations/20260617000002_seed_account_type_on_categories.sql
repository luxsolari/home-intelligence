-- Vincula la categoría "Tarjeta de Crédito" al tipo de cuenta 'credit_card'.
-- Esto hace que el formulario de transacciones muestre un selector de tarjeta
-- cuando el usuario elige esa categoría.
UPDATE public.categories
  SET links_to_account_type = 'credit_card'
  WHERE name = 'Tarjeta de Crédito'
    AND type = 'expense';
