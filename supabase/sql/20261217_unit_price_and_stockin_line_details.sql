-- AMT Warehouse: per-Unit selling price and Stock In line details.
-- Review and apply only after the integration branch has passed tests.
-- This file intentionally does not change grants, RLS, or the no-login access model.

CREATE OR REPLACE FUNCTION public.save_unit_price(
  p_product_id uuid,
  p_unit_id uuid,
  p_selling_price numeric
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_old_price numeric(14,2);
  v_changed_at timestamptz;
BEGIN
  IF p_product_id IS NULL OR p_unit_id IS NULL OR p_selling_price IS NULL THEN
    RAISE EXCEPTION 'Product, Unit and selling price are required';
  END IF;
  IF p_selling_price < 0 OR p_selling_price::text IN ('NaN','Infinity','-Infinity') THEN
    RAISE EXCEPTION 'ရောင်းဈေးသည် အနုတ်မဖြစ်ရပါ';
  END IF;

  SELECT pu.selling_price
    INTO v_old_price
  FROM public.product_units pu
  JOIN public.products p ON p.id = pu.product_id
  WHERE pu.id = p_unit_id
    AND pu.product_id = p_product_id
    AND pu.is_archived = false
    AND p.is_archived = false
  FOR UPDATE OF pu;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Active Product / Unit မတွေ့ပါ';
  END IF;

  IF v_old_price IS DISTINCT FROM p_selling_price THEN
    v_changed_at := now();
    INSERT INTO public.product_price_history(
      product_id, unit_id, old_price, new_price, changed_at
    ) VALUES (
      p_product_id, p_unit_id, v_old_price, p_selling_price, v_changed_at
    );

    UPDATE public.product_units
    SET selling_price = p_selling_price
    WHERE id = p_unit_id;
  ELSE
    SELECT max(changed_at) INTO v_changed_at
    FROM public.product_price_history
    WHERE product_id = p_product_id AND unit_id = p_unit_id;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'product_id', p_product_id,
    'unit_id', p_unit_id,
    'selling_price', p_selling_price,
    'price_updated_at', v_changed_at
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.record_stock_in_out_with_details(
  p_operation_id uuid,
  p_operation_type text,
  p_warehouse_id uuid,
  p_items jsonb,
  p_supplier_name text DEFAULT NULL,
  p_transaction_date date DEFAULT CURRENT_DATE,
  p_notes text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_result jsonb;
  v_record_id uuid;
  v_existing_fingerprint text;
  v_fingerprint text;
  v_legacy_fingerprint text;
  v_supplier text := NULLIF(btrim(p_supplier_name), '');
  v_notes text := NULLIF(btrim(p_notes), '');
  v_item jsonb;
  v_product_id uuid;
  v_unit_id uuid;
  v_line_supplier text;
  v_price numeric(14,2);
  v_old_price numeric(14,2);
BEGIN
  IF p_operation_type <> 'STOCK_IN' THEN
    RAISE EXCEPTION 'This function only accepts STOCK_IN';
  END IF;
  IF p_transaction_date IS NULL THEN
    RAISE EXCEPTION 'Stock In Date is required';
  END IF;
  IF p_items IS NULL OR jsonb_typeof(p_items) IS DISTINCT FROM 'array'
     OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'At least one Stock In item is required';
  END IF;

  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(p_items) x
    WHERE NULLIF(btrim(x->>'selling_price'), '') IS NOT NULL
      AND (
        (x->>'selling_price')::numeric < 0
        OR (x->>'selling_price')::numeric::text IN ('NaN','Infinity','-Infinity')
      )
  ) THEN
    RAISE EXCEPTION 'ရောင်းဈေးသည် အနုတ်မဖြစ်ရပါ';
  END IF;

  v_legacy_fingerprint := md5(jsonb_build_object(
    'supplier_name', v_supplier,
    'transaction_date', p_transaction_date,
    'notes', v_notes
  )::text);

  SELECT md5(jsonb_build_object(
    'supplier_name', v_supplier,
    'transaction_date', p_transaction_date,
    'notes', v_notes,
    'items', (
      SELECT jsonb_agg(
        jsonb_build_object(
          'product_id', x.product_id,
          'unit_id', x.unit_id,
          'quantity', x.quantity,
          'supplier_name', COALESCE(NULLIF(btrim(x.supplier_name), ''), v_supplier),
          'selling_price', x.selling_price
        )
        ORDER BY x.product_id, x.unit_id
      )
      FROM (
        SELECT
          (value->>'product_id')::uuid AS product_id,
          (value->>'unit_id')::uuid AS unit_id,
          (value->>'quantity')::numeric AS quantity,
          value->>'supplier_name' AS supplier_name,
          NULLIF(value->>'selling_price', '')::numeric AS selling_price
        FROM jsonb_array_elements(p_items)
      ) x
    )
  )::text) INTO v_fingerprint;

  v_result := public.record_stock_in_out(
    p_operation_id, p_operation_type, p_warehouse_id, p_items, false
  );

  IF COALESCE((v_result->>'success')::boolean, false) IS NOT TRUE THEN
    RAISE EXCEPTION 'Stock In was not confirmed by the stock RPC';
  END IF;

  SELECT id, details_fingerprint
    INTO v_record_id, v_existing_fingerprint
  FROM public.stock_records
  WHERE operation_id = p_operation_id
  FOR UPDATE;

  IF v_record_id IS NULL THEN
    RAISE EXCEPTION 'Stock In record could not be found after saving';
  END IF;

  IF v_existing_fingerprint IS NULL
     OR v_existing_fingerprint = v_legacy_fingerprint THEN
    UPDATE public.stock_records
    SET supplier_name = v_supplier,
        transaction_date = p_transaction_date,
        notes = v_notes,
        details_fingerprint = v_fingerprint
    WHERE id = v_record_id;
  ELSIF v_existing_fingerprint <> v_fingerprint THEN
    RAISE EXCEPTION 'This operation ID was already saved with different Stock In details';
  END IF;

  FOR v_item IN SELECT value FROM jsonb_array_elements(p_items)
  LOOP
    v_product_id := (v_item->>'product_id')::uuid;
    v_unit_id := (v_item->>'unit_id')::uuid;
    v_line_supplier := COALESCE(NULLIF(btrim(v_item->>'supplier_name'), ''), v_supplier);
    v_price := NULLIF(v_item->>'selling_price', '')::numeric(14,2);

    UPDATE public.stock_record_items
    SET supplier_name = v_line_supplier,
        selling_price = v_price
    WHERE record_id = v_record_id
      AND product_id = v_product_id
      AND unit_id = v_unit_id
      AND warehouse_id = p_warehouse_id;

    IF v_price IS NOT NULL THEN
      SELECT selling_price INTO v_old_price
      FROM public.product_units
      WHERE id = v_unit_id AND product_id = v_product_id
      FOR UPDATE;

      IF v_old_price IS DISTINCT FROM v_price THEN
        INSERT INTO public.product_price_history(
          product_id, unit_id, old_price, new_price, changed_at
        ) VALUES (
          v_product_id, v_unit_id, v_old_price, v_price, now()
        );

        UPDATE public.product_units
        SET selling_price = v_price
        WHERE id = v_unit_id AND product_id = v_product_id;
      END IF;
    END IF;
  END LOOP;

  RETURN v_result;
END;
$function$;
