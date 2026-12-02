-- Gestión manual de planes y membresías institucionales SaaS.
-- Los pagos automáticos quedan fuera de esta primera etapa.

BEGIN;

CREATE TYPE public.institution_subscription_status AS ENUM (
  'trial', 'active', 'past_due', 'suspended', 'cancelled', 'expired'
);

CREATE TABLE public.subscription_plans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL CHECK (char_length(btrim(name)) BETWEEN 2 AND 100),
  description TEXT,
  monthly_price NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (monthly_price >= 0),
  yearly_price NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (yearly_price >= 0),
  max_students INTEGER CHECK (max_students IS NULL OR max_students > 0),
  max_staff INTEGER CHECK (max_staff IS NULL OR max_staff > 0),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX subscription_plans_name_unique
  ON public.subscription_plans (lower(name));

CREATE TABLE public.institution_subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id UUID NOT NULL UNIQUE
    REFERENCES public.institutions(id) ON DELETE RESTRICT,
  plan_id UUID NOT NULL
    REFERENCES public.subscription_plans(id) ON DELETE RESTRICT,
  status public.institution_subscription_status NOT NULL DEFAULT 'active',
  starts_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ends_at TIMESTAMPTZ,
  notes TEXT CHECK (notes IS NULL OR char_length(notes) <= 2000),
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT institution_subscription_dates_check
    CHECK (ends_at IS NULL OR ends_at >= starts_at)
);

CREATE INDEX institution_subscriptions_status_end_idx
  ON public.institution_subscriptions (status, ends_at);

CREATE TABLE public.institution_subscription_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id UUID NOT NULL
    REFERENCES public.institutions(id) ON DELETE RESTRICT,
  subscription_id UUID
    REFERENCES public.institution_subscriptions(id) ON DELETE SET NULL,
  actor_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  action TEXT NOT NULL CHECK (action IN ('created', 'updated')),
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX institution_subscription_events_history_idx
  ON public.institution_subscription_events (institution_id, created_at DESC);

CREATE TRIGGER subscription_plans_set_updated_at
  BEFORE UPDATE ON public.subscription_plans
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER institution_subscriptions_set_updated_at
  BEFORE UPDATE ON public.institution_subscriptions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.subscription_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.institution_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.institution_subscription_events ENABLE ROW LEVEL SECURITY;

CREATE POLICY subscription_plans_platform_select
  ON public.subscription_plans FOR SELECT TO authenticated
  USING (public.is_platform_admin());

CREATE POLICY institution_subscriptions_platform_select
  ON public.institution_subscriptions FOR SELECT TO authenticated
  USING (public.is_platform_admin());

CREATE POLICY institution_subscription_events_platform_select
  ON public.institution_subscription_events FOR SELECT TO authenticated
  USING (public.is_platform_admin());

REVOKE ALL ON TABLE
  public.subscription_plans,
  public.institution_subscriptions,
  public.institution_subscription_events
FROM anon, authenticated;

GRANT SELECT ON TABLE
  public.subscription_plans,
  public.institution_subscriptions,
  public.institution_subscription_events
TO authenticated;

GRANT USAGE ON TYPE public.institution_subscription_status TO authenticated;

CREATE OR REPLACE FUNCTION public.platform_create_subscription_plan(
  p_name TEXT,
  p_description TEXT DEFAULT NULL,
  p_monthly_price NUMERIC DEFAULT 0,
  p_yearly_price NUMERIC DEFAULT 0,
  p_max_students INTEGER DEFAULT NULL,
  p_max_staff INTEGER DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_actor UUID := auth.uid();
  v_plan_id UUID;
BEGIN
  IF v_actor IS NULL OR NOT public.is_platform_admin() THEN
    RAISE EXCEPTION 'Solo el superadministrador puede crear planes.'
      USING ERRCODE = '42501';
  END IF;

  IF char_length(btrim(coalesce(p_name, ''))) NOT BETWEEN 2 AND 100 THEN
    RAISE EXCEPTION 'El nombre del plan debe tener entre 2 y 100 caracteres.';
  END IF;

  IF coalesce(p_monthly_price, -1) < 0 OR coalesce(p_yearly_price, -1) < 0 THEN
    RAISE EXCEPTION 'Los precios no pueden ser negativos.';
  END IF;

  IF p_max_students IS NOT NULL AND p_max_students <= 0 THEN
    RAISE EXCEPTION 'El límite de alumnos debe ser mayor que cero.';
  END IF;

  IF p_max_staff IS NOT NULL AND p_max_staff <= 0 THEN
    RAISE EXCEPTION 'El límite de personal debe ser mayor que cero.';
  END IF;

  INSERT INTO public.subscription_plans (
    name, description, monthly_price, yearly_price, max_students, max_staff
  )
  VALUES (
    btrim(p_name),
    nullif(btrim(coalesce(p_description, '')), ''),
    p_monthly_price,
    p_yearly_price,
    p_max_students,
    p_max_staff
  )
  RETURNING id INTO v_plan_id;

  RETURN v_plan_id;
EXCEPTION
  WHEN unique_violation THEN
    RAISE EXCEPTION 'Ya existe un plan con ese nombre.'
      USING ERRCODE = '23505';
END;
$function$;

CREATE OR REPLACE FUNCTION public.platform_set_institution_subscription(
  p_institution_id UUID,
  p_plan_id UUID,
  p_status TEXT,
  p_starts_at TIMESTAMPTZ,
  p_ends_at TIMESTAMPTZ DEFAULT NULL,
  p_notes TEXT DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_actor UUID := auth.uid();
  v_subscription_id UUID;
  v_old_status TEXT;
  v_old_plan_id UUID;
  v_action TEXT;
  v_new_status public.institution_subscription_status;
BEGIN
  IF v_actor IS NULL OR NOT public.is_platform_admin() THEN
    RAISE EXCEPTION 'Solo el superadministrador puede gestionar membresías institucionales.'
      USING ERRCODE = '42501';
  END IF;

  IF p_institution_id IS NULL OR p_plan_id IS NULL OR p_starts_at IS NULL THEN
    RAISE EXCEPTION 'Institución, plan y fecha de inicio son obligatorios.';
  END IF;

  IF p_status NOT IN ('trial', 'active', 'past_due', 'suspended', 'cancelled', 'expired') THEN
    RAISE EXCEPTION 'El estado indicado no es válido.';
  END IF;

  v_new_status := p_status::public.institution_subscription_status;

  IF p_ends_at IS NOT NULL AND p_ends_at < p_starts_at THEN
    RAISE EXCEPTION 'La fecha de vencimiento no puede ser anterior al inicio.';
  END IF;

  IF p_notes IS NOT NULL AND char_length(p_notes) > 2000 THEN
    RAISE EXCEPTION 'Las observaciones no pueden superar 2000 caracteres.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.institutions i WHERE i.id = p_institution_id
  ) THEN
    RAISE EXCEPTION 'La institución seleccionada no existe.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.subscription_plans p
    WHERE p.id = p_plan_id AND p.is_active = TRUE
  ) THEN
    RAISE EXCEPTION 'El plan no existe o está inactivo.';
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_institution_id::text, 0)
  );

  SELECT s.id, s.status::text, s.plan_id
  INTO v_subscription_id, v_old_status, v_old_plan_id
  FROM public.institution_subscriptions s
  WHERE s.institution_id = p_institution_id
  FOR UPDATE;

  IF v_subscription_id IS NULL THEN
    INSERT INTO public.institution_subscriptions (
      institution_id, plan_id, status, starts_at, ends_at, notes, created_by, updated_by
    )
    VALUES (
      p_institution_id, p_plan_id, v_new_status, p_starts_at, p_ends_at,
      nullif(btrim(coalesce(p_notes, '')), ''), v_actor, v_actor
    )
    RETURNING id INTO v_subscription_id;
    v_action := 'created';
  ELSE
    UPDATE public.institution_subscriptions
    SET plan_id = p_plan_id,
        status = v_new_status,
        starts_at = p_starts_at,
        ends_at = p_ends_at,
        notes = nullif(btrim(coalesce(p_notes, '')), ''),
        updated_by = v_actor
    WHERE id = v_subscription_id;
    v_action := 'updated';
  END IF;

  INSERT INTO public.institution_subscription_events (
    institution_id, subscription_id, actor_user_id, action, details
  )
  VALUES (
    p_institution_id,
    v_subscription_id,
    v_actor,
    v_action,
    jsonb_build_object(
      'previous_status', v_old_status,
      'new_status', v_new_status::text,
      'previous_plan_id', v_old_plan_id,
      'new_plan_id', p_plan_id,
      'starts_at', p_starts_at,
      'ends_at', p_ends_at
    )
  );

  RETURN v_subscription_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.platform_create_subscription_plan(
  TEXT, TEXT, NUMERIC, NUMERIC, INTEGER, INTEGER
) FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.platform_set_institution_subscription(
  UUID, UUID, TEXT, TIMESTAMPTZ, TIMESTAMPTZ, TEXT
) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.platform_create_subscription_plan(
  TEXT, TEXT, NUMERIC, NUMERIC, INTEGER, INTEGER
) TO authenticated;

GRANT EXECUTE ON FUNCTION public.platform_set_institution_subscription(
  UUID, UUID, TEXT, TIMESTAMPTZ, TIMESTAMPTZ, TEXT
) TO authenticated;

COMMENT ON TABLE public.subscription_plans IS
  'Catálogo comercial de planes disponibles para las instituciones.';
COMMENT ON TABLE public.institution_subscriptions IS
  'Plan y vigencia asignados manualmente a cada institución; no representa roles de usuarios.';
COMMENT ON TABLE public.institution_subscription_events IS
  'Historial append-only de asignaciones y cambios de membresías institucionales.';

COMMIT;
