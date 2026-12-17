-- AMT Warehouse: prevent duplicate Stock In retries from replaying old prices.
-- Follow-up to 20261217_unit_price_and_stockin_line_details.sql.
-- Production deployment is intentionally separate from this isolated branch change.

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
    SELECT 1
    FROM jsonb_to_recordset(p_items) AS x(selling_price numeric)
    WHERE x.selling_price IS NOT NULL
      AND (
        x.selling_price < 0
        OR x.selling_price::text IN ('NaN','Infinity','-Infinity')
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
      FROM jsonb_to_recordset(p_items) AS x(
        product_id uuid,
        unit_id uuid,
        quantity numeric,
        supplier_name text,
        selling_price numeric
      )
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

  -- A matching fingerprint means this operation's line details and prices were
  -- already committed. Do not replay its old prices over newer price changes.
  IF v_existing_fingerprint = v_fingerprint THEN
    RETURN v_result;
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

  FOR v_item IN
    SELECT e.value FROM jsonb_array_elements(p_items) AS e(value)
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
