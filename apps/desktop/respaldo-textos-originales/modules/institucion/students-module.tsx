
'use client';

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { supabase } from '../../supabase';

type InstitutionOption = {
  id: string;
  name: string;
};

type Grade = {
  id: string;
  name: string;
  is_active: boolean;
};

type Section = {
  id: string;
  name: string;
  grade_level_id: string;
  is_active: boolean;
};

type Student = {
  id: string;
  institution_id: string;
  enrollment_code: string;
  first_names: string;
  last_names: string;
  document_number: string | null;
  grade_level_id: string;
  section_id: string;
  is_active: boolean;
  created_at: string;
};

type StudentForm = {
  enrollment_code: string;
  first_names: string;
  last_names: string;
  document_number: string;
  grade_level_id: string;
  section_id: string;
};

const emptyForm: StudentForm = {
  enrollment_code: '',
  first_names: '',
  last_names: '',
  document_number: '',
  grade_level_id: '',
  section_id: '',
};

export default function StudentsModule() {
  const [institutions, setInstitutions] = useState<InstitutionOption[]>([]);
  const [institutionId, setInstitutionId] = useState('');
  const [grades, setGrades] = useState<Grade[]>([]);
  const [sections, setSections] = useState<Section[]>([]);
  const [students, setStudents] = useState<Student[]>([]);

  const [search, setSearch] = useState('');
  const [gradeFilter, setGradeFilter] = useState('');
  const [sectionFilter, setSectionFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('active');

  const [form, setForm] = useState<StudentForm>(emptyForm);
  const [editingStudent, setEditingStudent] = useState<Student | null>(null);
  const [showForm, setShowForm] = useState(false);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => {
    void initialize();
  }, []);

  async function initialize() {
    setLoading(true);
    setError('');

    try {
        console.log('INICIANDO CONSULTA DE USUARIO');
      const { data: userData, error: userError } =
        await supabase.auth.getUser();
        console.log('USUARIO CON SESIÃ“N:', {
        id: userData.user?.id,
        email: userData.user?.email,
        });
            

      if (userError || !userData.user) {
        setError('Tu sesiÃ³n no estÃ¡ activa. Inicia sesiÃ³n nuevamente.');
        return;
      }

      const { data: memberships, error: membershipError } =
        await supabase
          .from('memberships')
          .select('institution_id, institutions(name)')
          .eq('user_id', userData.user.id)
          .eq('role', 'administration')
          .eq('status', 'active');

      if (membershipError) throw membershipError;

      const options: InstitutionOption[] = (memberships ?? []).map(
        (membership) => {
          const institutionData = membership.institutions as unknown as
            | { name: string }
            | { name: string }[]
            | null;

          const institution = Array.isArray(institutionData)
            ? institutionData[0]
            : institutionData;

          return {
            id: membership.institution_id,
            name: institution?.name ?? 'InstituciÃ³n educativa',
          };
        }
      );

      if (options.length === 0) {
        setError('No se encontrÃ³ una instituciÃ³n activa para tu cuenta.');
        return;
      }

      setInstitutions(options);
      setInstitutionId(options[0].id);
      await loadInstitutionData(options[0].id);
    } catch (err) {
      setError(getErrorMessage(err, 'No se pudo cargar el mÃ³dulo.'));
    } finally {
      setLoading(false);
    }
  }

  async function loadInstitutionData(id: string) {
    setError('');

    const [gradesResult, sectionsResult, studentsResult] = await Promise.all([
      supabase
        .from('grade_levels')
        .select('id, name, is_active')
        .eq('institution_id', id)
        .order('sort_order', { ascending: true }),

      supabase
        .from('sections')
        .select('id, name, grade_level_id, is_active')
        .eq('institution_id', id)
        .order('name', { ascending: true }),

      supabase
        .from('students')
        .select(
          'id, institution_id, enrollment_code, first_names, last_names, document_number, grade_level_id, section_id, is_active, created_at'
        )
        .eq('institution_id', id)
        .order('last_names', { ascending: true }),
    ]);

    if (gradesResult.error) throw gradesResult.error;
    if (sectionsResult.error) throw sectionsResult.error;
    if (studentsResult.error) throw studentsResult.error;

    setGrades((gradesResult.data ?? []) as Grade[]);
    setSections((sectionsResult.data ?? []) as Section[]);
    setStudents((studentsResult.data ?? []) as Student[]);
  }

  async function changeInstitution(id: string) {
    setInstitutionId(id);
    setGradeFilter('');
    setSectionFilter('');
    setStudents([]);
    setGrades([]);
    setSections([]);
    setLoading(true);

    try {
      await loadInstitutionData(id);
    } catch (err) {
      setError(getErrorMessage(err, 'No se pudo cambiar de instituciÃ³n.'));
    } finally {
      setLoading(false);
    }
  }

  const availableSections = useMemo(
    () =>
      sections.filter(
        (section) =>
          section.is_active &&
          (!form.grade_level_id ||
            section.grade_level_id === form.grade_level_id)
      ),
    [sections, form.grade_level_id]
  );

  const filteredStudents = useMemo(() => {
    const normalizedSearch = search.trim().toLowerCase();

    return students.filter((student) => {
      const matchesSearch =
        !normalizedSearch ||
        `${student.first_names} ${student.last_names}`
          .toLowerCase()
          .includes(normalizedSearch) ||
        student.enrollment_code.toLowerCase().includes(normalizedSearch) ||
        (student.document_number ?? '').includes(normalizedSearch);

      const matchesGrade =
        !gradeFilter || student.grade_level_id === gradeFilter;

      const matchesSection =
        !sectionFilter || student.section_id === sectionFilter;

      const matchesStatus =
        statusFilter === 'all' ||
        (statusFilter === 'active' && student.is_active) ||
        (statusFilter === 'inactive' && !student.is_active);

      return (
        matchesSearch &&
        matchesGrade &&
        matchesSection &&
        matchesStatus
      );
    });
  }, [students, search, gradeFilter, sectionFilter, statusFilter]);

  const activeCount = students.filter((student) => student.is_active).length;
  const inactiveCount = students.length - activeCount;

  function getGradeName(id: string) {
    return grades.find((grade) => grade.id === id)?.name ?? 'Sin grado';
  }

  function getSectionName(id: string) {
    return sections.find((section) => section.id === id)?.name ?? 'Sin secciÃ³n';
  }

  function openNewStudent() {
    setEditingStudent(null);
    setForm(emptyForm);
    setError('');
    setSuccess('');
    setShowForm(true);
  }

  function openEditStudent(student: Student) {
    setEditingStudent(student);
    setForm({
      enrollment_code: student.enrollment_code,
      first_names: student.first_names,
      last_names: student.last_names,
      document_number: student.document_number ?? '',
      grade_level_id: student.grade_level_id,
      section_id: student.section_id,
    });
    setError('');
    setSuccess('');
    setShowForm(true);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!institutionId) {
      setError('No se ha identificado la instituciÃ³n.');
      return;
    }

    if (!form.section_id || !form.grade_level_id) {
      setError('Selecciona el grado y la secciÃ³n del estudiante.');
      return;
    }

    setSaving(true);
    setError('');
    setSuccess('');

    const payload = {
      institution_id: institutionId,
      enrollment_code: form.enrollment_code.trim(),
      first_names: form.first_names.trim(),
      last_names: form.last_names.trim(),
      document_number: form.document_number.trim() || null,
      grade_level_id: form.grade_level_id,
      section_id: form.section_id,
    };

    try {
      if (editingStudent) {
        const { error: updateError } = await supabase
          .from('students')
          .update(payload)
          .eq('id', editingStudent.id)
          .eq('institution_id', institutionId);

        if (updateError) throw updateError;
        setSuccess('Estudiante actualizado correctamente.');
      } else {
        const { error: insertError } = await supabase
          .from('students')
          .insert({
            ...payload,
            is_active: true,
          });

        if (insertError) throw insertError;
        setSuccess('Estudiante registrado correctamente.');
      }

      setShowForm(false);
      setEditingStudent(null);
      setForm(emptyForm);
      await loadInstitutionData(institutionId);
    } catch (err) {
      setError(
        getErrorMessage(
          err,
          'No se pudo guardar el estudiante. Verifica los datos.'
        )
      );
    } finally {
      setSaving(false);
    }
  }

  async function toggleStudentStatus(student: Student) {
    const action = student.is_active ? 'desactivar' : 'activar';

    if (
      !window.confirm(
        `Â¿EstÃ¡s seguro de que deseas ${action} a ${student.first_names} ${student.last_names}?`
      )
    ) {
      return;
    }

    setError('');
    setSuccess('');

    const { error: updateError } = await supabase
      .from('students')
      .update({ is_active: !student.is_active })
      .eq('id', student.id)
      .eq('institution_id', institutionId);

    if (updateError) {
      setError(getErrorMessage(updateError, 'No se pudo cambiar el estado.'));
      return;
    }

    setSuccess(
      student.is_active
        ? 'Estudiante desactivado correctamente.'
        : 'Estudiante activado correctamente.'
    );

    try {
      await loadInstitutionData(institutionId);
    } catch (err) {
      setError(getErrorMessage(err, 'No se pudo actualizar el listado.'));
    }
  }

  if (loading) {
    return (
      <div className="students-loading">
        <div className="students-spinner" />
        <p>Cargando informaciÃ³n de estudiantes...</p>
        <StudentsStyles />
      </div>
    );
  }

  return (
    <div className="students-module">
      <div className="students-heading">
        <div>
          <h1>Estudiantes</h1>
          <p>Registra y administra a los estudiantes de tu instituciÃ³n.</p>
        </div>

        <button className="primary-button" onClick={openNewStudent}>
          <span>ï¼‹</span> Nuevo estudiante
        </button>
      </div>

      {institutions.length > 1 && (
        <div className="institution-selector">
          <label htmlFor="student-institution">InstituciÃ³n</label>
          <select
            id="student-institution"
            value={institutionId}
            onChange={(event) => void changeInstitution(event.target.value)}
          >
            {institutions.map((institution) => (
              <option key={institution.id} value={institution.id}>
                {institution.name}
              </option>
            ))}
          </select>
        </div>
      )}

      {error && <div className="students-alert error-alert">{error}</div>}
      {success && (
        <div className="students-alert success-alert">{success}</div>
      )}

      <div className="student-summary">
        <div className="summary-card">
          <span className="summary-icon blue">â™™</span>
          <div>
            <span className="summary-label">Total de estudiantes</span>
            <strong>{students.length}</strong>
          </div>
        </div>

        <div className="summary-card">
          <span className="summary-icon green">âœ“</span>
          <div>
            <span className="summary-label">Activos</span>
            <strong>{activeCount}</strong>
          </div>
        </div>

        <div className="summary-card">
          <span className="summary-icon orange">â…¡</span>
          <div>
            <span className="summary-label">Inactivos</span>
            <strong>{inactiveCount}</strong>
          </div>
        </div>
      </div>

      <section className="students-table-card">
        <div className="table-card-heading">
          <div>
            <h2>Listado de estudiantes</h2>
            <p>Consulta, busca y administra los registros.</p>
          </div>
          <span className="record-count">
            {filteredStudents.length} registros
          </span>
        </div>

        <div className="student-filters">
          <div className="search-box">
            <span>âŒ•</span>
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Buscar por nombre, matrÃ­cula o documento..."
            />
          </div>

          <select
            aria-label="Filtrar por grado"
            value={gradeFilter}
            onChange={(event) => {
              setGradeFilter(event.target.value);
              setSectionFilter('');
            }}
          >
            <option value="">Todos los grados</option>
            {grades
              .filter((grade) => grade.is_active)
              .map((grade) => (
                <option key={grade.id} value={grade.id}>
                  {grade.name}
                </option>
              ))}
          </select>

          <select
            aria-label="Filtrar por secciÃ³n"
            value={sectionFilter}
            onChange={(event) => setSectionFilter(event.target.value)}
          >
            <option value="">Todas las secciones</option>
            {sections
              .filter(
                (section) =>
                  section.is_active &&
                  (!gradeFilter || section.grade_level_id === gradeFilter)
              )
              .map((section) => (
                <option key={section.id} value={section.id}>
                  {section.name}
                </option>
              ))}
          </select>

          <select
            aria-label="Filtrar por estado"
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value)}
          >
            <option value="active">Activos</option>
            <option value="inactive">Inactivos</option>
            <option value="all">Todos los estados</option>
          </select>
        </div>

        <div className="students-table-wrapper">
          <table className="students-table">
            <thead>
              <tr>
                <th>Estudiante</th>
                <th>CÃ³digo de matrÃ­cula</th>
                <th>Grado y secciÃ³n</th>
                <th>Documento</th>
                <th>Estado</th>
                <th className="actions-column">Acciones</th>
              </tr>
            </thead>

            <tbody>
              {filteredStudents.map((student) => (
                <tr key={student.id}>
                  <td>
                    <div className="student-name-cell">
                      <div className="student-avatar">
                        {student.first_names.charAt(0).toUpperCase()}
                      </div>
                      <div>
                        <strong>
                          {student.last_names}, {student.first_names}
                        </strong>
                        <span>Registro institucional</span>
                      </div>
                    </div>
                  </td>
                  <td>
                    <span className="enrollment-code">
                      {student.enrollment_code}
                    </span>
                  </td>
                  <td>
                    <strong className="academic-info">
                      {getGradeName(student.grade_level_id)}
                    </strong>
                    <span className="section-info">
                      SecciÃ³n {getSectionName(student.section_id)}
                    </span>
                  </td>
                  <td>{student.document_number || 'â€”'}</td>
                  <td>
                    <span
                      className={`student-status ${
                        student.is_active ? 'status-active' : 'status-inactive'
                      }`}
                    >
                      {student.is_active ? 'Activo' : 'Inactivo'}
                    </span>
                  </td>
                  <td>
                    <div className="student-actions">
                      <button
                        className="action-button edit-action"
                        onClick={() => openEditStudent(student)}
                      >
                        Editar
                      </button>
                      <button
                        className={`action-button ${
                          student.is_active ? 'disable-action' : 'enable-action'
                        }`}
                        onClick={() => void toggleStudentStatus(student)}
                      >
                        {student.is_active ? 'Desactivar' : 'Activar'}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}

              {filteredStudents.length === 0 && (
                <tr>
                  <td colSpan={6}>
                    <div className="students-empty">
                      <div>â™™</div>
                      <strong>No se encontraron estudiantes</strong>
                      <p>
                        Prueba cambiando los filtros o registra un nuevo
                        estudiante.
                      </p>
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {showForm && (
        <div className="student-modal-backdrop">
          <section
            className="student-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="student-form-title"
          >
            <div className="student-modal-header">
              <div>
                <h2 id="student-form-title">
                  {editingStudent ? 'Editar estudiante' : 'Nuevo estudiante'}
                </h2>
                <p>Completa los datos del registro acadÃ©mico.</p>
              </div>
              <button
                className="modal-close"
                onClick={() => setShowForm(false)}
                aria-label="Cerrar formulario"
              >
                Ã—
              </button>
            </div>

            <form onSubmit={handleSubmit}>
              <div className="student-form-grid">
                <label>
                  CÃ³digo de matrÃ­cula *
                  <input
                    required
                    value={form.enrollment_code}
                    onChange={(event) =>
                      setForm({ ...form, enrollment_code: event.target.value })
                    }
                    placeholder="Ej. EST-0001"
                  />
                </label>

                <label>
                  Nombres *
                  <input
                    required
                    value={form.first_names}
                    onChange={(event) =>
                      setForm({ ...form, first_names: event.target.value })
                    }
                    placeholder="Nombres del estudiante"
                  />
                </label>

                <label>
                  Apellidos *
                  <input
                    required
                    value={form.last_names}
                    onChange={(event) =>
                      setForm({ ...form, last_names: event.target.value })
                    }
                    placeholder="Apellidos del estudiante"
                  />
                </label>

                <label>
                  Documento de identidad
                  <input
                    value={form.document_number}
                    onChange={(event) =>
                      setForm({ ...form, document_number: event.target.value })
                    }
                    placeholder="DNI u otro documento"
                  />
                </label>

                <label>
                  Grado *
                  <select
                    required
                    value={form.grade_level_id}
                    onChange={(event) =>
                      setForm({
                        ...form,
                        grade_level_id: event.target.value,
                        section_id: '',
                      })
                    }
                  >
                    <option value="">Seleccionar grado</option>
                    {grades
                      .filter((grade) => grade.is_active)
                      .map((grade) => (
                        <option key={grade.id} value={grade.id}>
                          {grade.name}
                        </option>
                      ))}
                  </select>
                </label>

                <label>
                  SecciÃ³n *
                  <select
                    required
                    value={form.section_id}
                    onChange={(event) =>
                      setForm({ ...form, section_id: event.target.value })
                    }
                    disabled={!form.grade_level_id}
                  >
                    <option value="">Seleccionar secciÃ³n</option>
                    {availableSections.map((section) => (
                      <option key={section.id} value={section.id}>
                        {section.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              {error && (
                <div className="students-alert error-alert">{error}</div>
              )}

              <div className="student-form-footer">
                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => setShowForm(false)}
                  disabled={saving}
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="primary-button"
                  disabled={saving}
                >
                  {saving
                    ? 'Guardando...'
                    : editingStudent
                      ? 'Guardar cambios'
                      : 'Registrar estudiante'}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      <StudentsStyles />
    </div>
  );
}

function getErrorMessage(error: unknown, fallback: string) {
  if (
    typeof error === 'object' &&
    error !== null &&
    'message' in error &&
    typeof error.message === 'string'
  ) {
    return error.message;
  }

  return fallback;
}

function StudentsStyles() {
  return (
    <style>{`
      .students-module {
        color: #17243a;
      }

      .students-heading {
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: 15px;
        margin-bottom: 25px;
      }

      .students-heading h1 {
        font-size: 24px;
        margin: 0 0 7px;
      }

      .students-heading p {
        color: #7b8799;
        font-size: 12px;
        margin: 0;
      }

      .primary-button,
      .secondary-button {
        border: none;
        border-radius: 8px;
        padding: 11px 15px;
        font-size: 12px;
        font-weight: 600;
        cursor: pointer;
        transition: 0.2s;
      }

      .primary-button {
        background: #326fe0;
        color: white;
      }

      .primary-button:hover {
        background: #245dc5;
      }

      .primary-button:disabled,
      .secondary-button:disabled {
        opacity: 0.6;
        cursor: not-allowed;
      }

      .primary-button span {
        font-size: 17px;
        vertical-align: -1px;
        margin-right: 5px;
      }

      .secondary-button {
        color: #536176;
        background: #eef1f6;
      }

      .institution-selector {
        display: flex;
        align-items: center;
        gap: 12px;
        margin-bottom: 18px;
        font-size: 12px;
      }

      .institution-selector select {
        min-width: 220px;
      }

      .students-module input,
      .students-module select,
      .institution-selector select {
        border: 1px solid #dfe5ed;
        border-radius: 7px;
        padding: 10px 11px;
        background: white;
        color: #26364d;
        font-size: 12px;
        outline: none;
      }

      .students-module input:focus,
      .students-module select:focus {
        border-color: #6592e5;
        box-shadow: 0 0 0 3px #eaf1ff;
      }

      .students-alert {
        border-radius: 8px;
        padding: 11px 14px;
        font-size: 12px;
        margin-bottom: 16px;
        line-height: 1.5;
      }

      .error-alert {
        color: #a72d36;
        background: #fff0f0;
        border: 1px solid #f5d1d3;
      }

      .success-alert {
        color: #18734c;
        background: #eaf8f1;
        border: 1px solid #c8ead8;
      }

      .student-summary {
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        gap: 15px;
        margin-bottom: 22px;
      }

      .summary-card {
        display: flex;
        align-items: center;
        gap: 13px;
        background: white;
        border: 1px solid #e9edf3;
        border-radius: 10px;
        padding: 17px;
      }

      .summary-icon {
        display: grid;
        place-items: center;
        width: 40px;
        height: 40px;
        border-radius: 10px;
        font-size: 18px;
      }

      .summary-icon.blue {
        color: #326fe0;
        background: #edf3ff;
      }

      .summary-icon.green {
        color: #1c9662;
        background: #eaf8f1;
      }

      .summary-icon.orange {
        color: #c17a22;
        background: #fff5e8;
      }

      .summary-label {
        display: block;
        color: #7b8799;
        font-size: 11px;
        margin-bottom: 5px;
      }

      .summary-card strong {
        font-size: 22px;
      }

      .students-table-card {
        background: white;
        border: 1px solid #e9edf3;
        border-radius: 11px;
        overflow: hidden;
      }

      .table-card-heading {
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: 12px;
        padding: 20px 21px;
      }

      .table-card-heading h2 {
        font-size: 14px;
        margin: 0 0 6px;
      }

      .table-card-heading p {
        color: #8994a6;
        font-size: 11px;
        margin: 0;
      }

      .record-count {
        color: #647187;
        font-size: 11px;
        background: #f2f5fa;
        padding: 7px 10px;
        border-radius: 20px;
      }

      .student-filters {
        display: grid;
        grid-template-columns: minmax(220px, 1.8fr) repeat(3, minmax(130px, 1fr));
        gap: 10px;
        padding: 0 21px 18px;
      }

      .search-box {
        display: flex;
        align-items: center;
        gap: 8px;
        border: 1px solid #dfe5ed;
        border-radius: 7px;
        padding-left: 10px;
        color: #8b97a8;
      }

      .search-box input {
        border: none !important;
        box-shadow: none !important;
        width: 100%;
        min-width: 0;
      }

      .students-table-wrapper {
        width: 100%;
        overflow-x: auto;
      }

      .students-table {
        width: 100%;
        border-collapse: collapse;
        text-align: left;
        white-space: nowrap;
      }

      .students-table th {
        color: #7b8799;
        background: #f8f9fc;
        font-size: 10px;
        font-weight: 600;
        padding: 13px 15px;
        border-top: 1px solid #edf0f5;
        border-bottom: 1px solid #edf0f5;
      }

      .students-table td {
        padding: 13px 15px;
        border-bottom: 1px solid #f0f2f6;
        color: #536176;
        font-size: 11px;
      }

      .students-table tbody tr:last-child td {
        border-bottom: none;
      }

      .student-name-cell {
        display: flex;
        align-items: center;
        gap: 10px;
      }

      .student-avatar {
        width: 33px;
        height: 33px;
        flex-shrink: 0;
        display: grid;
        place-items: center;
        background: #eaf1ff;
        color: #326fe0;
        border-radius: 50%;
        font-size: 12px;
        font-weight: bold;
      }

      .student-name-cell strong,
      .student-name-cell span,
      .academic-info,
      .section-info {
        display: block;
      }

      .student-name-cell strong,
      .academic-info {
        color: #344258;
        font-size: 11px;
      }

      .student-name-cell span,
      .section-info {
        color: #929dad;
        font-size: 10px;
        margin-top: 4px;
      }

      .enrollment-code {
        background: #f2f5fa;
        border-radius: 5px;
        padding: 5px 7px;
        color: #52647e;
        font-size: 10px;
      }

      .student-status {
        display: inline-block;
        padding: 5px 8px;
        border-radius: 20px;
        font-size: 10px;
      }

      .status-active {
        color: #18734c;
        background: #eaf8f1;
      }

      .status-inactive {
        color: #a45b22;
        background: #fff3e8;
      }

      .student-actions {
        display: flex;
        align-items: center;
        gap: 7px;
      }

      .action-button {
        border: none;
        background: transparent;
        font-size: 10px;
        cursor: pointer;
        padding: 6px 5px;
      }

      .edit-action {
        color: #326fe0;
      }

      .disable-action {
        color: #bd633d;
      }

      .enable-action {
        color: #16845a;
      }

      .students-empty {
        text-align: center;
        padding: 42px 15px;
        color: #8994a6;
      }

      .students-empty div {
        font-size: 28px;
        margin-bottom: 9px;
      }

      .students-empty strong {
        display: block;
        color: #536176;
        font-size: 12px;
        margin-bottom: 6px;
      }

      .students-empty p {
        font-size: 11px;
        margin: 0;
      }

      .student-modal-backdrop {
        position: fixed;
        inset: 0;
        z-index: 100;
        display: flex;
        justify-content: center;
        align-items: center;
        padding: 18px;
        background: rgba(15, 28, 48, 0.55);
        overflow-y: auto;
      }

      .student-modal {
        width: 100%;
        max-width: 650px;
        max-height: calc(100vh - 36px);
        overflow-y: auto;
        background: white;
        border-radius: 13px;
        box-shadow: 0 20px 70px rgba(0, 0, 0, 0.2);
      }

      .student-modal-header {
        display: flex;
        justify-content: space-between;
        align-items: flex-start;
        padding: 22px 24px;
        border-bottom: 1px solid #edf0f5;
      }

      .student-modal-header h2 {
        margin: 0 0 6px;
        font-size: 17px;
      }

      .student-modal-header p {
        color: #8994a6;
        font-size: 11px;
        margin: 0;
      }

      .modal-close {
        border: none;
        background: transparent;
        color: #718096;
        font-size: 25px;
        cursor: pointer;
      }

      .student-modal form {
        padding: 23px 24px;
      }

      .student-form-grid {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 17px;
      }

      .student-form-grid label {
        display: flex;
        flex-direction: column;
        gap: 7px;
        color: #536176;
        font-size: 11px;
        font-weight: 600;
      }

      .student-form-grid input,
      .student-form-grid select {
        width: 100%;
        min-width: 0;
        font-weight: 400;
      }

      .student-form-grid select:disabled {
        background: #f3f5f8;
        cursor: not-allowed;
      }

      .student-form-footer {
        display: flex;
        justify-content: flex-end;
        gap: 9px;
        margin-top: 25px;
        padding-top: 18px;
        border-top: 1px solid #edf0f5;
      }

      .students-loading {
        min-height: 260px;
        display: flex;
        flex-direction: column;
        justify-content: center;
        align-items: center;
        gap: 12px;
        color: #7b8799;
        font-size: 12px;
      }

      .students-spinner {
        width: 28px;
        height: 28px;
        border: 3px solid #e5ebf4;
        border-top-color: #326fe0;
        border-radius: 50%;
        animation: student-spin 0.8s linear infinite;
      }

      @keyframes student-spin {
        to {
          transform: rotate(360deg);
        }
      }

      @media (max-width: 900px) {
        .student-filters {
          grid-template-columns: repeat(2, minmax(0, 1fr));
        }
      }

      @media (max-width: 600px) {
        .students-heading {
          align-items: flex-start;
          flex-direction: column;
        }

        .student-summary {
          grid-template-columns: 1fr;
        }

        .student-filters {
          grid-template-columns: 1fr;
          padding: 0 13px 15px;
        }

        .table-card-heading {
          padding: 16px 13px;
        }

        .student-form-grid {
          grid-template-columns: 1fr;
        }

        .student-modal-header,
        .student-modal form {
          padding-left: 17px;
          padding-right: 17px;
        }

        .student-form-footer {
          flex-direction: column-reverse;
        }

        .student-form-footer button {
          width: 100%;
        }
      }
    `}</style>
  );
}


