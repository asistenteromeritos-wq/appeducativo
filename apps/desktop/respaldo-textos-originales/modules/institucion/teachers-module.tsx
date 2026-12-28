

'use client';

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import * as XLSX from 'xlsx';
import { supabase } from '../../supabase';

type Teacher = {
  id: string;
  institution_id: string;
  first_names: string;
  last_names: string;
  document_number: string | null;
  auth_user_id: string | null;
  is_active: boolean;
  created_at: string;
};

type AffiliationCode = {
  code: string;
  expires_at: string;
};

type ExcelTeacher = {
  first_names: string;
  last_names: string;
  document_number: string;
};

function normalizeHeader(value: unknown): string {
  return String(value ?? '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z]/g, '');
}

function normalizeDni(value: unknown): string {
  if (value === null || value === undefined) return '';

  let result = String(value).trim();

  // Excel puede entregar DNI numÃ©ricos en notaciÃ³n cientÃ­fica.
  if (/^\d+(\.\d+)?e[+-]?\d+$/i.test(result)) {
    const number = Number(result);
    if (!Number.isSafeInteger(number)) return '';
    result = String(number);
  }

  // Elimina espacios y separadores, pero no letras.
  result = result.replace(/[\s.-]/g, '');

  // Recupera un posible cero inicial si Excel convirtiÃ³ el DNI a nÃºmero.
  if (/^\d{1,7}$/.test(result)) {
    result = result.padStart(8, '0');
  }

  return result;
}

function getErrorMessage(error: unknown): string {
  if (
    typeof error === 'object' &&
    error !== null &&
    'message' in error
  ) {
    return String((error as { message: unknown }).message);
  }

  return 'OcurriÃ³ un error inesperado.';
}

export default function TeachersModule() {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [institutionId, setInstitutionId] = useState('');
  const [institutionName, setInstitutionName] = useState('');
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [codes, setCodes] = useState<Record<string, AffiliationCode>>({});
  const [visibleCodes, setVisibleCodes] = useState<Record<string, boolean>>(
    {},
  );

  const [loading, setLoading] = useState(true);
  const [importing, setImporting] = useState(false);
  const [generatingId, setGeneratingId] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'linked' | 'pending' | 'inactive'>(
    'all',
  );

  const loadTeachers = useCallback(async (currentInstitutionId: string) => {
    const { data, error: queryError } = await supabase
      .from('teachers')
      .select(
        'id,institution_id,first_names,last_names,document_number,auth_user_id,is_active,created_at',
      )
      .eq('institution_id', currentInstitutionId)
      .order('last_names', { ascending: true });

    if (queryError) throw queryError;

    setTeachers((data ?? []) as Teacher[]);
  }, []);

  const initialize = useCallback(async () => {
    setLoading(true);
    setError('');

    try {
      const {
        data: { user },
        error: authError,
      } = await supabase.auth.getUser();

      if (authError) throw authError;
      if (!user) throw new Error('Debes iniciar sesiÃ³n para continuar.');

      const { data: memberships, error: membershipError } = await supabase
        .from('memberships')
        .select('institution_id,institutions(name)')
        .eq('user_id', user.id)
        .eq('role', 'administration')
        .eq('status', 'active');

      if (membershipError) throw membershipError;

      const membership = memberships?.[0];

      if (!membership) {
        throw new Error(
          'No se encontrÃ³ una membresÃ­a activa de administraciÃ³n.',
        );
      }

      const institution = Array.isArray(membership.institutions)
        ? membership.institutions[0]
        : membership.institutions;

      setInstitutionId(membership.institution_id);
      setInstitutionName(
        (institution as { name?: string } | null)?.name ?? 'Mi instituciÃ³n',
      );

      await loadTeachers(membership.institution_id);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [loadTeachers]);

  useEffect(() => {
    void initialize();
  }, [initialize]);

  const filteredTeachers = useMemo(() => {
    const term = search.trim().toLowerCase();

    return teachers.filter((teacher) => {
      const matchesSearch =
        !term ||
        `${teacher.first_names} ${teacher.last_names}`
          .toLowerCase()
          .includes(term) ||
        (teacher.document_number ?? '').includes(term);

      let matchesFilter = true;

      if (filter === 'linked') {
        matchesFilter = Boolean(teacher.auth_user_id) && teacher.is_active;
      } else if (filter === 'pending') {
        matchesFilter = !teacher.auth_user_id && teacher.is_active;
      } else if (filter === 'inactive') {
        matchesFilter = !teacher.is_active;
      }

      return matchesSearch && matchesFilter;
    });
  }, [teachers, search, filter]);

  const activeCount = teachers.filter((teacher) => teacher.is_active).length;
  const linkedCount = teachers.filter(
    (teacher) => teacher.is_active && teacher.auth_user_id,
  ).length;
  const pendingCount = teachers.filter(
    (teacher) => teacher.is_active && !teacher.auth_user_id,
  ).length;

  async function importExcel(file: File) {
    setError('');
    setSuccess('');
    setImporting(true);

    try {
      if (!institutionId) {
        throw new Error('No se identificÃ³ la instituciÃ³n.');
      }

      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: 'array' });
      const firstSheet = workbook.Sheets[workbook.SheetNames[0]];

      if (!firstSheet) {
        throw new Error('El archivo no contiene una hoja de cÃ¡lculo.');
      }

      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(
        firstSheet,
        { defval: '' },
      );

      if (rows.length === 0) {
        throw new Error('El Excel no contiene registros.');
      }

      const firstRow = rows[0];
      const headers = Object.keys(firstRow);

      const firstNamesHeader = headers.find(
        (header) => normalizeHeader(header) === 'nombres',
      );
      const lastNamesHeader = headers.find(
        (header) => normalizeHeader(header) === 'apellidos',
      );
      const dniHeader = headers.find(
        (header) => normalizeHeader(header) === 'dni',
      );

      if (!firstNamesHeader || !lastNamesHeader || !dniHeader) {
        throw new Error(
          'El Excel debe tener exactamente las columnas Nombres, Apellidos y DNI.',
        );
      }

      const parsed: ExcelTeacher[] = rows.map((row, index) => {
        const firstNames = String(row[firstNamesHeader] ?? '').trim();
        const lastNames = String(row[lastNamesHeader] ?? '').trim();
        const dni = normalizeDni(row[dniHeader]);

        if (!firstNames || !lastNames || !dni) {
          throw new Error(
            `La fila ${index + 2} tiene nombres, apellidos o DNI vacÃ­o.`,
          );
        }

        if (!/^\d{8}$/.test(dni)) {
          throw new Error(
            `El DNI de la fila ${index + 2} debe contener 8 dÃ­gitos.`,
          );
        }

        return {
          first_names: firstNames,
          last_names: lastNames,
          document_number: dni,
        };
      });

      const dniSet = new Set<string>();

      for (const teacher of parsed) {
        if (dniSet.has(teacher.document_number)) {
          throw new Error(
            `El DNI ${teacher.document_number} estÃ¡ repetido dentro del Excel.`,
          );
        }

        dniSet.add(teacher.document_number);
      }

      const { data: existing, error: existingError } = await supabase
        .from('teachers')
        .select('document_number')
        .eq('institution_id', institutionId)
        .not('document_number', 'is', null);

      if (existingError) throw existingError;

      const existingDnis = new Set(
        (existing ?? []).map((item) => normalizeDni(item.document_number)),
      );

      const duplicates = parsed.filter((teacher) =>
        existingDnis.has(teacher.document_number),
      );

      if (duplicates.length > 0) {
        throw new Error(
          `Ya existen ${duplicates.length} DNI en el registro de esta instituciÃ³n. No se importÃ³ ningÃºn docente.`,
        );
      }

      // employee_code se genera automÃ¡ticamente mediante el trigger de PostgreSQL.
      const insertRows = parsed.map((teacher) => ({
        institution_id: institutionId,
        first_names: teacher.first_names,
        last_names: teacher.last_names,
        document_number: teacher.document_number,
        is_active: true,
      }));

      const { error: insertError } = await supabase
        .from('teachers')
        .insert(insertRows);

      if (insertError) {
        if (insertError.code === '23505') {
          throw new Error(
            'Uno o mÃ¡s DNI ya estÃ¡n registrados. Verifica el archivo antes de volver a importarlo.',
          );
        }

        throw insertError;
      }

      await loadTeachers(institutionId);
      setCodes({});
      setVisibleCodes({});
      setSuccess(
        `ImportaciÃ³n completada: ${parsed.length} docente(s) registrado(s).`,
      );
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setImporting(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  async function generateCode(teacher: Teacher) {
    setError('');
    setSuccess('');
    setGeneratingId(teacher.id);

    try {
      const { data, error: rpcError } = await supabase.rpc(
        'generate_teacher_affiliation_code',
        {
          p_institution_id: institutionId,
          p_teacher_id: teacher.id,
        },
      );

      if (rpcError) throw rpcError;

      const result = Array.isArray(data) ? data[0] : data;

      if (
        !result ||
        !result.affiliation_code ||
        !result.expires_at
      ) {
        throw new Error('No se recibiÃ³ un cÃ³digo vÃ¡lido del servidor.');
      }

      setCodes((previous) => ({
        ...previous,
        [teacher.id]: {
          code: result.affiliation_code,
          expires_at: result.expires_at,
        },
      }));

      setVisibleCodes((previous) => ({
        ...previous,
        [teacher.id]: true,
      }));

      setSuccess(
        `CÃ³digo generado para ${teacher.first_names} ${teacher.last_names}.`,
      );
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setGeneratingId('');
    }
  }

  async function copyCode(code: string) {
    try {
      await navigator.clipboard.writeText(code);
      setSuccess('CÃ³digo copiado al portapapeles.');
      setError('');
    } catch {
      setError('No se pudo copiar el cÃ³digo. SelecciÃ³nalo manualmente.');
    }
  }

  function exportCodes() {
    const exportRows = teachers
      .filter((teacher) => codes[teacher.id])
      .map((teacher) => ({
        Nombres: teacher.first_names,
        Apellidos: teacher.last_names,
        DNI: teacher.document_number ?? '',
        'CÃ³digo de afiliaciÃ³n': codes[teacher.id].code,
        'Vence el': new Date(codes[teacher.id].expires_at).toLocaleString(
          'es-PE',
        ),
      }));

    if (exportRows.length === 0) {
      setError('Primero debes generar al menos un cÃ³digo.');
      return;
    }

    const worksheet = XLSX.utils.json_to_sheet(exportRows);
    const workbook = XLSX.utils.book_new();

    XLSX.utils.book_append_sheet(workbook, worksheet, 'CÃ³digos docentes');

    XLSX.writeFile(
      workbook,
      `codigos-docentes-${new Date().toISOString().slice(0, 10)}.xlsx`,
    );

    setSuccess('Archivo Excel de cÃ³digos descargado.');
    setError('');
  }

  async function toggleActive(teacher: Teacher) {
    setError('');
    setSuccess('');

    const nextValue = !teacher.is_active;

    const confirmed = window.confirm(
      nextValue
        ? `Â¿Deseas activar a ${teacher.first_names} ${teacher.last_names}?`
        : `Â¿Deseas desactivar a ${teacher.first_names} ${teacher.last_names}?`,
    );

    if (!confirmed) return;

    try {
      const { error: updateError } = await supabase
        .from('teachers')
        .update({ is_active: nextValue })
        .eq('id', teacher.id)
        .eq('institution_id', institutionId);

      if (updateError) throw updateError;

      await loadTeachers(institutionId);

      setSuccess(
        nextValue
          ? 'Docente activado correctamente.'
          : 'Docente desactivado correctamente.',
      );
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }

  if (loading) {
    return (
      <div className="teachers-loading">
        <div className="teachers-spinner" />
        <p>Cargando docentes...</p>
        <TeachersStyles />
      </div>
    );
  }

  return (
    <div className="teachers-module">
      <div className="teachers-heading">
        <div>
          <span className="teachers-eyebrow">PERSONAL INSTITUCIONAL</span>
          <h1>GestiÃ³n de docentes</h1>
          <p>
            Administra el registro y la afiliaciÃ³n de los docentes de{' '}
            <strong>{institutionName}</strong>.
          </p>
        </div>

        <div className="teachers-heading-actions">
          <button
            type="button"
            className="teacher-button teacher-button-secondary"
            onClick={exportCodes}
          >
            <span>â†“</span> Descargar cÃ³digos
          </button>

          <button
            type="button"
            className="teacher-button teacher-button-primary"
            onClick={() => fileInputRef.current?.click()}
            disabled={importing}
          >
            {importing ? 'Importando...' : '+ Importar Excel'}
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            hidden
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void importExcel(file);
            }}
          />
        </div>
      </div>

      {error && (
        <div className="teacher-alert teacher-alert-error">
          <span>!</span>
          {error}
          <button type="button" onClick={() => setError('')}>Ã—</button>
        </div>
      )}

      {success && (
        <div className="teacher-alert teacher-alert-success">
          <span>âœ“</span>
          {success}
          <button type="button" onClick={() => setSuccess('')}>Ã—</button>
        </div>
      )}

      <div className="teacher-stats">
        <div className="teacher-stat-card">
          <div className="teacher-stat-icon">â™œ</div>
          <div>
            <span>Total de docentes</span>
            <strong>{teachers.length}</strong>
          </div>
        </div>

        <div className="teacher-stat-card">
          <div className="teacher-stat-icon teacher-stat-green">âœ“</div>
          <div>
            <span>Afiliados</span>
            <strong>{linkedCount}</strong>
          </div>
        </div>

        <div className="teacher-stat-card">
          <div className="teacher-stat-icon teacher-stat-orange">â—·</div>
          <div>
            <span>Pendientes de afiliaciÃ³n</span>
            <strong>{pendingCount}</strong>
          </div>
        </div>

        <div className="teacher-stat-card">
          <div className="teacher-stat-icon teacher-stat-gray">â—</div>
          <div>
            <span>Docentes activos</span>
            <strong>{activeCount}</strong>
          </div>
        </div>
      </div>

      <div className="teacher-import-info">
        <div className="teacher-import-icon">â“˜</div>
        <div>
          <strong>Formato del archivo Excel</strong>
          <p>
            El archivo debe contener las columnas <b>Nombres</b>,{' '}
            <b>Apellidos</b> y <b>DNI</b>. El DNI debe tener 8 dÃ­gitos.
            El cÃ³digo interno se genera automÃ¡ticamente y no se muestra.
          </p>
        </div>
      </div>

      <div className="teacher-table-card">
        <div className="teacher-table-heading">
          <div>
            <h2>Listado de docentes</h2>
            <p>Consulta el estado de registro y afiliaciÃ³n de cada docente.</p>
          </div>
          <button
            type="button"
            className="teacher-refresh"
            onClick={() => void loadTeachers(institutionId)}
            title="Actualizar listado"
          >
            â†» Actualizar
          </button>
        </div>

        <div className="teacher-toolbar">
          <div className="teacher-search">
            <span>âŒ•</span>
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Buscar por nombre, apellido o DNI..."
            />
          </div>

          <select
            value={filter}
            onChange={(event) =>
              setFilter(
                event.target.value as
                  | 'all'
                  | 'linked'
                  | 'pending'
                  | 'inactive',
              )
            }
          >
            <option value="all">Todos los docentes</option>
            <option value="linked">Afiliados</option>
            <option value="pending">Pendientes</option>
            <option value="inactive">Inactivos</option>
          </select>
        </div>

        <div className="teacher-table-scroll">
          <table className="teacher-table">
            <thead>
              <tr>
                <th>DOCENTE</th>
                <th>DNI</th>
                <th>AFILIACIÃ“N</th>
                <th>ESTADO</th>
                <th>CÃ“DIGO DE ACCESO</th>
                <th>ACCIONES</th>
              </tr>
            </thead>

            <tbody>
              {filteredTeachers.map((teacher) => {
                const affiliation = codes[teacher.id];

                return (
                  <tr key={teacher.id}>
                    <td>
                      <div className="teacher-person">
                        <div className="teacher-avatar">
                          {teacher.first_names.charAt(0).toUpperCase()}
                          {teacher.last_names.charAt(0).toUpperCase()}
                        </div>
                        <div>
                          <strong>
                            {teacher.first_names} {teacher.last_names}
                          </strong>
                          <span>Personal docente</span>
                        </div>
                      </div>
                    </td>

                    <td className="teacher-dni">
                      {teacher.document_number ?? 'â€”'}
                    </td>

                    <td>
                      {teacher.auth_user_id ? (
                        <span className="teacher-status teacher-status-linked">
                          Afiliado
                        </span>
                      ) : (
                        <span className="teacher-status teacher-status-pending">
                          Pendiente
                        </span>
                      )}
                    </td>

                    <td>
                      {teacher.is_active ? (
                        <span className="teacher-status teacher-status-active">
                          Activo
                        </span>
                      ) : (
                        <span className="teacher-status teacher-status-inactive">
                          Inactivo
                        </span>
                      )}
                    </td>

                    <td>
                      {!teacher.is_active ? (
                        <span className="teacher-muted">No disponible</span>
                      ) : teacher.auth_user_id ? (
                        <span className="teacher-muted">Cuenta vinculada</span>
                      ) : affiliation ? (
                        <div className="teacher-code-box">
                          <span>
                            {visibleCodes[teacher.id]
                              ? affiliation.code
                              : 'â€¢â€¢â€¢â€¢-â€¢â€¢â€¢â€¢-â€¢â€¢â€¢â€¢-â€¢â€¢â€¢â€¢'}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setVisibleCodes((previous) => ({
                                ...previous,
                                [teacher.id]: !previous[teacher.id],
                              }))
                            }
                            title={
                              visibleCodes[teacher.id]
                                ? 'Ocultar cÃ³digo'
                                : 'Mostrar cÃ³digo'
                            }
                          >
                            {visibleCodes[teacher.id] ? 'Ocultar' : 'Mostrar'}
                          </button>
                          <button
                            type="button"
                            onClick={() => void copyCode(affiliation.code)}
                          >
                            Copiar
                          </button>
                        </div>
                      ) : (
                        <span className="teacher-muted">Sin generar</span>
                      )}
                    </td>

                    <td>
                      <div className="teacher-row-actions">
                        {teacher.is_active && !teacher.auth_user_id && (
                          <button
                            type="button"
                            className="teacher-generate-button"
                            disabled={generatingId === teacher.id}
                            onClick={() => void generateCode(teacher)}
                          >
                            {generatingId === teacher.id
                              ? 'Generando...'
                              : affiliation
                                ? 'Regenerar'
                                : 'Generar cÃ³digo'}
                          </button>
                        )}

                        <button
                          type="button"
                          className={
                            teacher.is_active
                              ? 'teacher-deactivate-button'
                              : 'teacher-activate-button'
                          }
                          onClick={() => void toggleActive(teacher)}
                        >
                          {teacher.is_active ? 'Desactivar' : 'Activar'}
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}

              {filteredTeachers.length === 0 && (
                <tr>
                  <td colSpan={6}>
                    <div className="teacher-empty">
                      <div>â™œ</div>
                      <strong>No se encontraron docentes</strong>
                      <p>
                        {teachers.length === 0
                          ? 'Importa un archivo Excel para registrar a los docentes.'
                          : 'Prueba cambiando el filtro o el tÃ©rmino de bÃºsqueda.'}
                      </p>
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="teacher-table-footer">
          <span>
            Mostrando {filteredTeachers.length} de {teachers.length} docentes
          </span>
          <span>Los cÃ³digos generados solo se conservan en esta sesiÃ³n.</span>
        </div>
      </div>

      <div className="teacher-security-note">
        <strong>Importante sobre los cÃ³digos:</strong>
        <p>
          Cada cÃ³digo es individual, de un solo uso y tiene una vigencia mÃ¡xima
          de 24 horas. Se almacena como hash en la base de datos. Descarga el
          Excel despuÃ©s de generarlos y distribuye cada cÃ³digo Ãºnicamente al
          docente correspondiente. Si recargas la pÃ¡gina, los cÃ³digos visibles
          en esta sesiÃ³n dejarÃ¡n de estar disponibles; podrÃ¡s generar otros.
        </p>
      </div>

      <TeachersStyles />
    </div>
  );
}

function TeachersStyles() {
  return (
    <style>{`
      .teachers-module {
        width: 100%;
        color: #17243a;
      }

      .teachers-heading {
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: 20px;
        margin-bottom: 23px;
      }

      .teachers-eyebrow {
        color: #3977e8;
        font-size: 10px;
        font-weight: 700;
        letter-spacing: 1.2px;
      }

      .teachers-heading h1 {
        font-size: 24px;
        margin: 7px 0;
      }

      .teachers-heading p {
        color: #7b8799;
        font-size: 12px;
        margin: 0;
      }

      .teachers-heading p strong {
        color: #536176;
      }

      .teachers-heading-actions {
        display: flex;
        gap: 9px;
        flex-wrap: wrap;
      }

      .teacher-button {
        border: 1px solid transparent;
        border-radius: 8px;
        padding: 11px 15px;
        font-size: 11px;
        font-weight: 700;
        cursor: pointer;
      }

      .teacher-button:disabled {
        opacity: 0.6;
        cursor: not-allowed;
      }

      .teacher-button-primary {
        background: #3977e8;
        color: white;
      }

      .teacher-button-primary:hover {
        background: #2865d2;
      }

      .teacher-button-secondary {
        background: white;
        border-color: #dfe6f0;
        color: #43516a;
      }

      .teacher-button-secondary:hover {
        background: #f5f7fb;
      }

      .teacher-alert {
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 12px 14px;
        border-radius: 8px;
        font-size: 12px;
        margin-bottom: 15px;
      }

      .teacher-alert button {
        margin-left: auto;
        border: 0;
        background: transparent;
        font-size: 18px;
        cursor: pointer;
      }

      .teacher-alert-error {
        background: #fff0f0;
        color: #b42318;
        border: 1px solid #f5cece;
      }

      .teacher-alert-success {
        background: #edfaf3;
        color: #16804b;
        border: 1px solid #ccebd9;
      }

      .teacher-stats {
        display: grid;
        grid-template-columns: repeat(4, minmax(0, 1fr));
        gap: 13px;
        margin-bottom: 17px;
      }

      .teacher-stat-card {
        display: flex;
        align-items: center;
        gap: 13px;
        background: white;
        border: 1px solid #e9edf3;
        border-radius: 10px;
        padding: 17px;
      }

      .teacher-stat-icon {
        width: 39px;
        height: 39px;
        display: grid;
        place-items: center;
        border-radius: 10px;
        background: #edf3ff;
        color: #3977e8;
        font-size: 18px;
        flex-shrink: 0;
      }

      .teacher-stat-green {
        color: #16804b;
        background: #eaf8f0;
      }

      .teacher-stat-orange {
        color: #b7791f;
        background: #fff6e6;
      }

      .teacher-stat-gray {
        color: #65748b;
        background: #f0f2f6;
      }

      .teacher-stat-card span,
      .teacher-stat-card strong {
        display: block;
      }

      .teacher-stat-card span {
        color: #7b8799;
        font-size: 10px;
        margin-bottom: 6px;
      }

      .teacher-stat-card strong {
        color: #17243a;
        font-size: 22px;
      }

      .teacher-import-info {
        display: flex;
        gap: 12px;
        padding: 15px 17px;
        background: #f0f5ff;
        border: 1px solid #dce8ff;
        border-radius: 9px;
        margin-bottom: 19px;
      }

      .teacher-import-icon {
        color: #3977e8;
        font-size: 19px;
      }

      .teacher-import-info strong {
        color: #294a7c;
        font-size: 12px;
      }

      .teacher-import-info p {
        color: #61728d;
        font-size: 11px;
        line-height: 1.6;
        margin: 5px 0 0;
      }

      .teacher-table-card {
        background: white;
        border: 1px solid #e9edf3;
        border-radius: 11px;
        overflow: hidden;
      }

      .teacher-table-heading {
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: 12px;
        padding: 20px 21px;
      }

      .teacher-table-heading h2 {
        font-size: 14px;
        margin: 0 0 6px;
      }

      .teacher-table-heading p {
        color: #8994a6;
        font-size: 11px;
        margin: 0;
      }

      .teacher-refresh {
        border: 1px solid #e2e8f0;
        background: white;
        color: #52627a;
        border-radius: 7px;
        padding: 8px 11px;
        font-size: 10px;
        cursor: pointer;
      }

      .teacher-toolbar {
        display: flex;
        justify-content: space-between;
        gap: 12px;
        padding: 0 21px 17px;
      }

      .teacher-search {
        display: flex;
        align-items: center;
        gap: 9px;
        width: min(390px, 100%);
        border: 1px solid #e4e9f0;
        border-radius: 7px;
        padding: 0 11px;
        color: #8994a6;
      }

      .teacher-search input {
        width: 100%;
        height: 36px;
        border: 0;
        outline: 0;
        color: #344258;
        font-size: 11px;
        background: transparent;
      }

      .teacher-toolbar select {
        border: 1px solid #e4e9f0;
        border-radius: 7px;
        padding: 0 11px;
        background: white;
        color: #52627a;
        font-size: 11px;
        min-width: 160px;
      }

      .teacher-table-scroll {
        width: 100%;
        overflow-x: auto;
      }

      .teacher-table {
        width: 100%;
        border-collapse: collapse;
        min-width: 930px;
      }

      .teacher-table th {
        text-align: left;
        background: #f8f9fc;
        color: #8994a6;
        font-size: 9px;
        letter-spacing: 0.5px;
        padding: 12px 15px;
        border-top: 1px solid #edf0f5;
        border-bottom: 1px solid #edf0f5;
        white-space: nowrap;
      }

      .teacher-table td {
        padding: 13px 15px;
        border-bottom: 1px solid #f0f2f6;
        font-size: 11px;
        color: #536176;
        vertical-align: middle;
      }

      .teacher-person {
        display: flex;
        align-items: center;
        gap: 10px;
        min-width: 175px;
      }

      .teacher-avatar {
        width: 34px;
        height: 34px;
        display: grid;
        place-items: center;
        flex-shrink: 0;
        border-radius: 9px;
        background: #edf3ff;
        color: #3977e8;
        font-size: 10px;
        font-weight: 700;
      }

      .teacher-person strong,
      .teacher-person span {
        display: block;
      }

      .teacher-person strong {
        color: #344258;
        font-size: 11px;
      }

      .teacher-person span {
        color: #9aa4b2;
        font-size: 9px;
        margin-top: 4px;
      }

      .teacher-dni {
        font-variant-numeric: tabular-nums;
      }

      .teacher-status {
        display: inline-flex;
        align-items: center;
        padding: 5px 8px;
        border-radius: 20px;
        font-size: 9px;
        white-space: nowrap;
      }

      .teacher-status-linked,
      .teacher-status-active {
        color: #16804b;
        background: #eaf8f0;
      }

      .teacher-status-pending {
        color: #a66b13;
        background: #fff5e2;
      }

      .teacher-status-inactive {
        color: #68758a;
        background: #f0f2f6;
      }

      .teacher-muted {
        color: #9aa4b2;
        font-size: 10px;
      }

      .teacher-code-box {
        display: flex;
        align-items: center;
        gap: 7px;
        white-space: nowrap;
      }

      .teacher-code-box span {
        color: #344258;
        font-family: monospace;
        font-size: 10px;
      }

      .teacher-code-box button {
        border: 0;
        background: transparent;
        color: #3977e8;
        font-size: 9px;
        cursor: pointer;
        padding: 3px;
      }

      .teacher-row-actions {
        display: flex;
        align-items: center;
        gap: 7px;
        white-space: nowrap;
      }

      .teacher-generate-button,
      .teacher-deactivate-button,
      .teacher-activate-button {
        border: 1px solid transparent;
        border-radius: 6px;
        padding: 7px 9px;
        font-size: 9px;
        cursor: pointer;
      }

      .teacher-generate-button {
        background: #edf3ff;
        color: #2865d2;
        border-color: #dce8ff;
      }

      .teacher-generate-button:disabled {
        opacity: 0.6;
        cursor: wait;
      }

      .teacher-deactivate-button {
        color: #b42318;
        background: white;
        border-color: #f0dada;
      }

      .teacher-activate-button {
        color: #16804b;
        background: white;
        border-color: #d1ebdc;
      }

      .teacher-empty {
        min-height: 190px;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        text-align: center;
      }

      .teacher-empty div {
        width: 45px;
        height: 45px;
        display: grid;
        place-items: center;
        background: #f0f4fb;
        color: #6282b5;
        border-radius: 50%;
        font-size: 20px;
        margin-bottom: 10px;
      }

      .teacher-empty strong {
        color: #536176;
        font-size: 12px;
      }

      .teacher-empty p {
        color: #8994a6;
        font-size: 10px;
      }

      .teacher-table-footer {
        display: flex;
        justify-content: space-between;
        gap: 12px;
        padding: 13px 20px;
        color: #929dad;
        font-size: 9px;
      }

      .teacher-security-note {
        margin-top: 16px;
        padding: 15px 17px;
        background: #fffaf0;
        border: 1px solid #f2e6c9;
        border-radius: 9px;
      }

      .teacher-security-note strong {
        color: #8a641e;
        font-size: 11px;
      }

      .teacher-security-note p {
        color: #806f4e;
        font-size: 10px;
        line-height: 1.6;
        margin: 6px 0 0;
      }

      .teachers-loading {
        min-height: 250px;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        color: #7b8799;
        font-size: 12px;
      }

      .teachers-spinner {
        width: 27px;
        height: 27px;
        border: 3px solid #e5ebf4;
        border-top-color: #3977e8;
        border-radius: 50%;
        animation: teacher-spin 0.8s linear infinite;
      }

      @keyframes teacher-spin {
        to {
          transform: rotate(360deg);
        }
      }

      @media (max-width: 950px) {
        .teacher-stats {
          grid-template-columns: repeat(2, minmax(0, 1fr));
        }

        .teachers-heading {
          align-items: flex-start;
          flex-direction: column;
        }
      }

      @media (max-width: 600px) {
        .teachers-heading h1 {
          font-size: 21px;
        }

        .teachers-heading-actions {
          width: 100%;
        }

        .teachers-heading-actions button {
          flex: 1;
        }

        .teacher-stats {
          gap: 9px;
        }

        .teacher-stat-card {
          padding: 12px;
          gap: 9px;
        }

        .teacher-stat-icon {
          width: 32px;
          height: 32px;
        }

        .teacher-stat-card span {
          font-size: 9px;
        }

        .teacher-stat-card strong {
          font-size: 19px;
        }

        .teacher-toolbar {
          flex-direction: column;
        }

        .teacher-search {
          width: 100%;
        }

        .teacher-toolbar select {
          height: 36px;
        }

        .teacher-table-heading {
          align-items: flex-start;
        }

        .teacher-table-footer {
          flex-direction: column;
        }
      }
    `}</style>
  );
}


