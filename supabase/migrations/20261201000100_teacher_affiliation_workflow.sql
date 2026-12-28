
-- =========================================================
-- DOCENTES: CODIGOS Y SOLICITUDES DE AFILIACION
-- Fecha: 2026-12-01
-- =========================================================

-- 1. Codigos de afiliacion generados por la institucion.
-- Se almacenara el hash del codigo, no el codigo original.
CREATE TABLE IF NOT EXISTS public.teacher_affiliation_codes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    institution_id UUID NOT NULL
        REFERENCES public.institutions(id) ON DELETE CASCADE,

    code_hash TEXT NOT NULL,

    created_by UUID NOT NULL
        REFERENCES auth.users(id),

    expires_at TIMESTAMPTZ,
    max_uses INTEGER NOT NULL DEFAULT 1,
    uses_count INTEGER NOT NULL DEFAULT 0,

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT teacher_affiliation_codes_max_uses_check
        CHECK (max_uses > 0),

    CONSTRAINT teacher_affiliation_codes_uses_check
        CHECK (uses_count >= 0 AND uses_count <= max_uses),

    CONSTRAINT teacher_affiliation_codes_hash_unique
        UNIQUE (institution_id, code_hash)
);

CREATE INDEX IF NOT EXISTS idx_teacher_affiliation_codes_institution
ON public.teacher_affiliation_codes(institution_id);


-- 2. Solicitudes de afiliacion enviadas desde la app movil.
CREATE TABLE IF NOT EXISTS public.teacher_affiliation_requests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    institution_id UUID NOT NULL
        REFERENCES public.institutions(id) ON DELETE CASCADE,

    user_id UUID NOT NULL
        REFERENCES auth.users(id) ON DELETE CASCADE,

    affiliation_code_id UUID NOT NULL
        REFERENCES public.teacher_affiliation_codes(id),

    first_names TEXT NOT NULL,
    last_names TEXT NOT NULL,
    document_number TEXT NOT NULL,
    email TEXT,
    phone TEXT,

    status TEXT NOT NULL DEFAULT 'pending',

    reviewed_by UUID
        REFERENCES auth.users(id),

    reviewed_at TIMESTAMPTZ,
    rejection_reason TEXT,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT teacher_affiliation_requests_status_check
        CHECK (status IN ('pending', 'approved', 'rejected')),

    -- Un codigo solo puede estar asociado a una solicitud.
    CONSTRAINT teacher_affiliation_requests_code_unique
        UNIQUE (affiliation_code_id)
);

-- Un usuario no puede tener dos solicitudes pendientes
-- para la misma institucion.
CREATE UNIQUE INDEX IF NOT EXISTS idx_teacher_affiliation_one_pending
ON public.teacher_affiliation_requests(institution_id, user_id)
WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS idx_teacher_affiliation_requests_institution
ON public.teacher_affiliation_requests(institution_id, status);


-- 3. Especialidades declaradas por el docente.
-- No representan asignaciones academicas oficiales.
CREATE TABLE IF NOT EXISTS public.teacher_affiliation_request_subjects (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    request_id UUID NOT NULL
        REFERENCES public.teacher_affiliation_requests(id)
        ON DELETE CASCADE,

    subject_id UUID NOT NULL
        REFERENCES public.subjects(id),

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT teacher_affiliation_request_subject_unique
        UNIQUE (request_id, subject_id)
);

CREATE INDEX IF NOT EXISTS idx_teacher_affiliation_request_subjects_request
ON public.teacher_affiliation_request_subjects(request_id);


-- 4. Contador de employee_code por institucion.
-- La generacion se ejecutara al aprobar al docente.
CREATE TABLE IF NOT EXISTS public.teacher_employee_code_counters (
    institution_id UUID PRIMARY KEY
        REFERENCES public.institutions(id) ON DELETE CASCADE,

    last_value BIGINT NOT NULL DEFAULT 0,

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT teacher_employee_code_counter_check
        CHECK (last_value >= 0)
);


-- 5. Activar RLS en todas las tablas nuevas.
-- No se crean politicas de acceso directo en este paso.
-- El acceso se habilitara mediante funciones RPC seguras.
ALTER TABLE public.teacher_affiliation_codes
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.teacher_affiliation_requests
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.teacher_affiliation_request_subjects
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.teacher_employee_code_counters
    ENABLE ROW LEVEL SECURITY;


-- 6. Documentacion de las tablas.
COMMENT ON TABLE public.teacher_affiliation_codes IS
'Codigos de afiliacion de docentes generados por una institucion.';

COMMENT ON TABLE public.teacher_affiliation_requests IS
'Solicitudes de afiliacion de docentes pendientes de revision administrativa.';

COMMENT ON TABLE public.teacher_affiliation_request_subjects IS
'Especialidades declaradas por el docente; no son asignaciones oficiales.';

COMMENT ON TABLE public.teacher_employee_code_counters IS
'Contador correlativo por institucion para generar employee_code al aprobar docentes.';
