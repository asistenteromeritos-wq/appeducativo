
'use client';

import { useEffect, useMemo, useState } from 'react';
import { supabase } from '@/lib/supabase';

type InstitutionOption = {
  id: string;
  name: string;
};

type Grade = {
  id: string;
  name: string;
};

type Section = {
  id: string;
  name: string;
};

type StudentInfo = {
  id: string;
  first_names: string;
  last_names: string;
  grade_level_id: string;
  section_id: string;
  is_active: boolean;
};

type GuardianLink = {
  id: string;
  institution_id: string;
  student_id: string;
  guardian_user_id: string;
  relationship: string | null;
  is_primary: boolean;
  students: StudentInfo | StudentInfo[] | null;
};

type GuardianProfile = {
  user_id: string;
  full_name: string | null;
  phone: string | null;
};

type GuardianView = {
  user_id: string;
  full_name: string;
  phone: string;
  students: {
    id: string;
    full_name: string;
    grade: string;
    section: string;
    relationship: string;
    is_primary: boolean;
    is_active: boolean;
  }[];
};

export default function GuardiansModule() {
  const [institutions, setInstitutions] = useState<InstitutionOption[]>([]);
  const [institutionId, setInstitutionId] = useState('');
  const [guardians, setGuardians] = useState<GuardianView[]>([]);
  const [grades, setGrades] = useState<Grade[]>([]);
  const [sections, setSections] = useState<Section[]>([]);

  const [search, setSearch] = useState('');
  const [selectedGuardian, setSelectedGuardian] =
    useState<GuardianView | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    void initialize();
  }, []);

  async function initialize() {
    setLoading(true);
    setError('');

    try {
      const { data: userData, error: userError } =
        await supabase.auth.getUser();

      if (userError || !userData.user) {
        setError('Tu sesión no está activa. Inicia sesión nuevamente.');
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
            name: institution?.name ?? 'Institución educativa',
          };
        }
      );

      if (options.length === 0) {
        setError('No se encontró una institución activa para tu cuenta.');
        return;
      }

      setInstitutions(options);
      setInstitutionId(options[0].id);
      await loadInstitutionData(options[0].id);
    } catch (err) {
      setError(getErrorMessage(err, 'No se pudo cargar el módulo.'));
    } finally {
      setLoading(false);
    }
  }

  async function loadInstitutionData(id: string) {
    setError('');

    const [linksResult, gradesResult, sectionsResult] = await Promise.all([
      supabase
        .from('student_guardians')
        .select(`
          id,
          institution_id,
          student_id,
          guardian_user_id,
          relationship,
          is_primary,
          students (
            id,
            first_names,
            last_names,
            grade_level_id,
            section_id,
            is_active
          )
        `)
        .eq('institution_id', id),

      supabase
        .from('grade_levels')
        .select('id, name')
        .eq('institution_id', id),

      supabase
        .from('sections')
        .select('id, name')
        .eq('institution_id', id),
    ]);

    if (linksResult.error) throw linksResult.error;
    if (gradesResult.error) throw gradesResult.error;
    if (sectionsResult.error) throw sectionsResult.error;

    const links = (linksResult.data ?? []) as unknown as GuardianLink[];
    const loadedGrades = (gradesResult.data ?? []) as Grade[];
    const loadedSections = (sectionsResult.data ?? []) as Section[];

    const guardianIds = [
      ...new Set(links.map((link) => link.guardian_user_id)),
    ];

    let profiles: GuardianProfile[] = [];

    if (guardianIds.length > 0) {
      const { data: profilesData, error: profilesError } = await supabase
        .from('user_profiles')
        .select('user_id, full_name, phone')
        .in('user_id', guardianIds);

      if (profilesError) throw profilesError;

      profiles = (profilesData ?? []) as GuardianProfile[];
    }

    const profileMap = new Map(
      profiles.map((profile) => [profile.user_id, profile])
    );

    const gradeMap = new Map(
      loadedGrades.map((grade) => [grade.id, grade.name])
    );

    const sectionMap = new Map(
      loadedSections.map((section) => [section.id, section.name])
    );

    const grouped = new Map<string, GuardianView>();

    for (const link of links) {
      const profile = profileMap.get(link.guardian_user_id);

      const studentData = Array.isArray(link.students)
        ? link.students[0]
        : link.students;

      if (!grouped.has(link.guardian_user_id)) {
        grouped.set(link.guardian_user_id, {
          user_id: link.guardian_user_id,
          full_name: profile?.full_name?.trim() || 'Nombre no disponible',
          phone: profile?.phone?.trim() || 'No registrado',
          students: [],
        });
      }

      if (!studentData) continue;

      const guardian = grouped.get(link.guardian_user_id)!;

      const alreadyAdded = guardian.students.some(
        (student) => student.id === studentData.id
      );

      if (!alreadyAdded) {
        guardian.students.push({
          id: studentData.id,
          full_name: `${studentData.last_names}, ${studentData.first_names}`,
          grade: gradeMap.get(studentData.grade_level_id) ?? 'Sin grado',
          section:
            sectionMap.get(studentData.section_id) ?? 'Sin sección',
          relationship: link.relationship || 'No especificado',
          is_primary: link.is_primary,
          is_active: studentData.is_active,
        });
      }
    }

    const result = Array.from(grouped.values()).sort((a, b) =>
      a.full_name.localeCompare(b.full_name)
    );

    setGuardians(result);
    setGrades(loadedGrades);
    setSections(loadedSections);
  }

  async function changeInstitution(id: string) {
    setInstitutionId(id);
    setGuardians([]);
    setGrades([]);
    setSections([]);
    setSelectedGuardian(null);
    setLoading(true);

    try {
      await loadInstitutionData(id);
    } catch (err) {
      setError(getErrorMessage(err, 'No se pudo cambiar de institución.'));
    } finally {
      setLoading(false);
    }
  }

  const filteredGuardians = useMemo(() => {
    const normalizedSearch = search.trim().toLowerCase();

    if (!normalizedSearch) return guardians;

    return guardians.filter((guardian) => {
      const matchesName = guardian.full_name
        .toLowerCase()
        .includes(normalizedSearch);

      const matchesPhone = guardian.phone
        .toLowerCase()
        .includes(normalizedSearch);

      const matchesStudent = guardian.students.some((student) =>
        student.full_name.toLowerCase().includes(normalizedSearch)
      );

      return matchesName || matchesPhone || matchesStudent;
    });
  }, [guardians, search]);

  const totalStudentLinks = guardians.reduce(
    (total, guardian) => total + guardian.students.length,
    0
  );

  const primaryLinks = guardians.reduce(
    (total, guardian) =>
      total +
      guardian.students.filter((student) => student.is_primary).length,
    0
  );

  if (loading) {
    return (
      <div className="guardians-loading">
        <div className="guardians-spinner" />
        <p>Cargando información de apoderados...</p>
        <GuardiansStyles />
      </div>
    );
  }

  return (
    <div className="guardians-module">
      <div className="guardians-heading">
        <div>
          <h1>Apoderados</h1>
          <p>
            Consulta los apoderados y los estudiantes vinculados a ellos.
          </p>
        </div>
      </div>

      {institutions.length > 1 && (
        <div className="guardian-institution-selector">
          <label htmlFor="guardian-institution">Institución</label>
          <select
            id="guardian-institution"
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

      {error && (
        <div className="guardians-alert guardians-error">{error}</div>
      )}

      <div className="guardian-summary">
        <div className="guardian-summary-card">
          <span className="guardian-summary-icon blue">♙</span>
          <div>
            <span className="guardian-summary-label">
              Total de apoderados
            </span>
            <strong>{guardians.length}</strong>
          </div>
        </div>

        <div className="guardian-summary-card">
          <span className="guardian-summary-icon green">♧</span>
          <div>
            <span className="guardian-summary-label">
              Vínculos con estudiantes
            </span>
            <strong>{totalStudentLinks}</strong>
          </div>
        </div>

        <div className="guardian-summary-card">
          <span className="guardian-summary-icon orange">★</span>
          <div>
            <span className="guardian-summary-label">
              Apoderados principales
            </span>
            <strong>{primaryLinks}</strong>
          </div>
        </div>
      </div>

      <section className="guardians-table-card">
        <div className="guardians-table-heading">
          <div>
            <h2>Listado de apoderados</h2>
            <p>Consulta los datos y las vinculaciones registradas.</p>
          </div>
          <span className="guardians-record-count">
            {filteredGuardians.length} registros
          </span>
        </div>

        <div className="guardians-filters">
          <div className="guardians-search">
            <span>⌕</span>
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Buscar por apoderado, teléfono o estudiante..."
            />
          </div>
        </div>

        <div className="guardians-table-wrapper">
          <table className="guardians-table">
            <thead>
              <tr>
                <th>Apoderado</th>
                <th>Teléfono</th>
                <th>Estudiantes vinculados</th>
                <th>Tipo de vínculo</th>
                <th>Acciones</th>
              </tr>
            </thead>

            <tbody>
              {filteredGuardians.map((guardian) => {
                const hasPrimary = guardian.students.some(
                  (student) => student.is_primary
                );

                return (
                  <tr key={guardian.user_id}>
                    <td>
                      <div className="guardian-name-cell">
                        <div className="guardian-avatar">
                          {guardian.full_name.charAt(0).toUpperCase()}
                        </div>
                        <div>
                          <strong>{guardian.full_name}</strong>
                          <span>Cuenta vinculada</span>
                        </div>
                      </div>
                    </td>

                    <td>{guardian.phone}</td>

                    <td>
                      <span className="guardian-student-count">
                        {guardian.students.length}{' '}
                        {guardian.students.length === 1
                          ? 'estudiante'
                          : 'estudiantes'}
                      </span>
                    </td>

                    <td>
                      <span
                        className={`guardian-type ${
                          hasPrimary
                            ? 'guardian-primary'
                            : 'guardian-secondary'
                        }`}
                      >
                        {hasPrimary ? 'Principal' : 'Vinculado'}
                      </span>
                    </td>

                    <td>
                      <button
                        className="guardian-detail-button"
                        onClick={() => setSelectedGuardian(guardian)}
                      >
                        Ver detalle
                      </button>
                    </td>
                  </tr>
                );
              })}

              {filteredGuardians.length === 0 && (
                <tr>
                  <td colSpan={5}>
                    <div className="guardians-empty">
                      <div>♙</div>
                      <strong>No se encontraron apoderados</strong>
                      <p>
                        {guardians.length === 0
                          ? 'Todavía no existen apoderados vinculados a estudiantes en esta institución.'
                          : 'Prueba con otro nombre, teléfono o estudiante.'}
                      </p>
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {selectedGuardian && (
        <div
          className="guardian-modal-backdrop"
          onClick={() => setSelectedGuardian(null)}
        >
          <section
            className="guardian-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="guardian-detail-title"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="guardian-modal-header">
              <div>
                <h2 id="guardian-detail-title">Detalle del apoderado</h2>
                <p>Información de la cuenta y sus estudiantes vinculados.</p>
              </div>

              <button
                className="guardian-modal-close"
                onClick={() => setSelectedGuardian(null)}
                aria-label="Cerrar detalle"
              >
                ×
              </button>
            </div>

            <div className="guardian-profile">
              <div className="guardian-profile-avatar">
                {selectedGuardian.full_name.charAt(0).toUpperCase()}
              </div>
              <div>
                <strong>{selectedGuardian.full_name}</strong>
                <span>{selectedGuardian.phone}</span>
              </div>
            </div>

            <div className="guardian-linked-heading">
              <h3>Estudiantes vinculados</h3>
              <span>{selectedGuardian.students.length}</span>
            </div>

            <div className="guardian-linked-list">
              {selectedGuardian.students.map((student) => (
                <div className="guardian-linked-student" key={student.id}>
                  <div className="linked-student-avatar">
                    {student.full_name.charAt(0).toUpperCase()}
                  </div>

                  <div className="linked-student-info">
                    <strong>{student.full_name}</strong>
                    <span>
                      {student.grade} · Sección {student.section}
                    </span>
                    <span>
                      Parentesco: {student.relationship}
                    </span>
                  </div>

                  <div className="linked-student-tags">
                    {student.is_primary && (
                      <span className="guardian-type guardian-primary">
                        Principal
                      </span>
                    )}
                    <span
                      className={`student-link-status ${
                        student.is_active
                          ? 'student-link-active'
                          : 'student-link-inactive'
                      }`}
                    >
                      {student.is_active ? 'Activo' : 'Inactivo'}
                    </span>
                  </div>
                </div>
              ))}
            </div>

            <div className="guardian-modal-footer">
              <button
                className="guardian-close-button"
                onClick={() => setSelectedGuardian(null)}
              >
                Cerrar
              </button>
            </div>
          </section>
        </div>
      )}

      <GuardiansStyles />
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

function GuardiansStyles() {
  return (
    <style jsx global>{`
      .guardians-module {
        color: #17243a;
      }

      .guardians-heading {
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: 15px;
        margin-bottom: 25px;
      }

      .guardians-heading h1 {
        font-size: 24px;
        margin: 0 0 7px;
      }

      .guardians-heading p {
        color: #7b8799;
        font-size: 12px;
        margin: 0;
      }

      .guardian-institution-selector {
        display: flex;
        align-items: center;
        gap: 12px;
        margin-bottom: 18px;
        font-size: 12px;
      }

      .guardian-institution-selector select,
      .guardians-module input {
        border: 1px solid #dfe5ed;
        border-radius: 7px;
        padding: 10px 11px;
        background: white;
        color: #26364d;
        font-size: 12px;
        outline: none;
      }

      .guardians-module input:focus,
      .guardian-institution-selector select:focus {
        border-color: #6592e5;
        box-shadow: 0 0 0 3px #eaf1ff;
      }

      .guardians-alert {
        border-radius: 8px;
        padding: 11px 14px;
        font-size: 12px;
        margin-bottom: 16px;
      }

      .guardians-error {
        color: #a72d36;
        background: #fff0f0;
        border: 1px solid #f5d1d3;
      }

      .guardian-summary {
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        gap: 15px;
        margin-bottom: 22px;
      }

      .guardian-summary-card {
        display: flex;
        align-items: center;
        gap: 13px;
        background: white;
        border: 1px solid #e9edf3;
        border-radius: 10px;
        padding: 17px;
      }

      .guardian-summary-icon {
        display: grid;
        place-items: center;
        width: 40px;
        height: 40px;
        border-radius: 10px;
        font-size: 18px;
      }

      .guardian-summary-icon.blue {
        color: #326fe0;
        background: #edf3ff;
      }

      .guardian-summary-icon.green {
        color: #1c9662;
        background: #eaf8f1;
      }

      .guardian-summary-icon.orange {
        color: #c17a22;
        background: #fff5e8;
      }

      .guardian-summary-label {
        display: block;
        color: #7b8799;
        font-size: 11px;
        margin-bottom: 5px;
      }

      .guardian-summary-card strong {
        font-size: 22px;
      }

      .guardians-table-card {
        background: white;
        border: 1px solid #e9edf3;
        border-radius: 11px;
        overflow: hidden;
      }

      .guardians-table-heading {
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: 12px;
        padding: 20px 21px;
      }

      .guardians-table-heading h2 {
        font-size: 14px;
        margin: 0 0 6px;
      }

      .guardians-table-heading p {
        color: #8994a6;
        font-size: 11px;
        margin: 0;
      }

      .guardians-record-count {
        color: #647187;
        font-size: 11px;
        background: #f2f5fa;
        padding: 7px 10px;
        border-radius: 20px;
      }

      .guardians-filters {
        padding: 0 21px 18px;
      }

      .guardians-search {
        display: flex;
        align-items: center;
        gap: 8px;
        max-width: 520px;
        border: 1px solid #dfe5ed;
        border-radius: 7px;
        padding-left: 10px;
        color: #8b97a8;
      }

      .guardians-search input {
        border: none;
        box-shadow: none;
        width: 100%;
        min-width: 0;
      }

      .guardians-search input:focus {
        box-shadow: none;
      }

      .guardians-table-wrapper {
        width: 100%;
        overflow-x: auto;
      }

      .guardians-table {
        width: 100%;
        border-collapse: collapse;
        text-align: left;
        white-space: nowrap;
      }

      .guardians-table th {
        color: #7b8799;
        background: #f8f9fc;
        font-size: 10px;
        font-weight: 600;
        padding: 13px 15px;
        border-top: 1px solid #edf0f5;
        border-bottom: 1px solid #edf0f5;
      }

      .guardians-table td {
        padding: 13px 15px;
        border-bottom: 1px solid #f0f2f6;
        color: #536176;
        font-size: 11px;
      }

      .guardians-table tbody tr:last-child td {
        border-bottom: none;
      }

      .guardian-name-cell {
        display: flex;
        align-items: center;
        gap: 10px;
      }

      .guardian-avatar {
        width: 34px;
        height: 34px;
        flex-shrink: 0;
        display: grid;
        place-items: center;
        background: #eaf1ff;
        color: #326fe0;
        border-radius: 50%;
        font-size: 12px;
        font-weight: bold;
      }

      .guardian-name-cell strong,
      .guardian-name-cell span {
        display: block;
      }

      .guardian-name-cell strong {
        color: #344258;
        font-size: 11px;
      }

      .guardian-name-cell span {
        color: #929dad;
        font-size: 10px;
        margin-top: 4px;
      }

      .guardian-student-count {
        background: #f2f5fa;
        border-radius: 5px;
        padding: 6px 8px;
        color: #52647e;
        font-size: 10px;
      }

      .guardian-type,
      .student-link-status {
        display: inline-block;
        padding: 5px 8px;
        border-radius: 20px;
        font-size: 10px;
      }

      .guardian-primary,
      .student-link-active {
        color: #18734c;
        background: #eaf8f1;
      }

      .guardian-secondary {
        color: #52647e;
        background: #f2f5fa;
      }

      .student-link-inactive {
        color: #a45b22;
        background: #fff3e8;
      }

      .guardian-detail-button {
        border: none;
        background: transparent;
        color: #326fe0;
        font-size: 10px;
        font-weight: 600;
        cursor: pointer;
        padding: 6px;
      }

      .guardian-detail-button:hover {
        text-decoration: underline;
      }

      .guardians-empty {
        text-align: center;
        padding: 42px 15px;
        color: #8994a6;
      }

      .guardians-empty div {
        font-size: 28px;
        margin-bottom: 9px;
      }

      .guardians-empty strong {
        display: block;
        color: #536176;
        font-size: 12px;
        margin-bottom: 6px;
      }

      .guardians-empty p {
        font-size: 11px;
        margin: 0;
      }

      .guardian-modal-backdrop {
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

      .guardian-modal {
        width: 100%;
        max-width: 600px;
        max-height: calc(100vh - 36px);
        overflow-y: auto;
        background: white;
        border-radius: 13px;
        box-shadow: 0 20px 70px rgba(0, 0, 0, 0.2);
      }

      .guardian-modal-header {
        display: flex;
        justify-content: space-between;
        align-items: flex-start;
        padding: 22px 24px;
        border-bottom: 1px solid #edf0f5;
      }

      .guardian-modal-header h2 {
        margin: 0 0 6px;
        font-size: 17px;
      }

      .guardian-modal-header p {
        color: #8994a6;
        font-size: 11px;
        margin: 0;
      }

      .guardian-modal-close {
        border: none;
        background: transparent;
        color: #718096;
        font-size: 25px;
        cursor: pointer;
      }

      .guardian-profile {
        display: flex;
        align-items: center;
        gap: 13px;
        padding: 20px 24px;
        background: #f8f9fc;
      }

      .guardian-profile-avatar {
        width: 46px;
        height: 46px;
        display: grid;
        place-items: center;
        border-radius: 50%;
        background: #eaf1ff;
        color: #326fe0;
        font-size: 17px;
        font-weight: bold;
      }

      .guardian-profile strong,
      .guardian-profile span {
        display: block;
      }

      .guardian-profile strong {
        color: #344258;
        font-size: 13px;
        margin-bottom: 5px;
      }

      .guardian-profile span {
        color: #7b8799;
        font-size: 11px;
      }

      .guardian-linked-heading {
        display: flex;
        justify-content: space-between;
        align-items: center;
        padding: 20px 24px 12px;
      }

      .guardian-linked-heading h3 {
        margin: 0;
        font-size: 13px;
      }

      .guardian-linked-heading > span {
        color: #647187;
        background: #f2f5fa;
        border-radius: 20px;
        padding: 5px 9px;
        font-size: 10px;
      }

      .guardian-linked-list {
        padding: 0 24px;
      }

      .guardian-linked-student {
        display: flex;
        align-items: center;
        gap: 11px;
        padding: 13px 0;
        border-bottom: 1px solid #f0f2f6;
      }

      .linked-student-avatar {
        width: 35px;
        height: 35px;
        flex-shrink: 0;
        display: grid;
        place-items: center;
        border-radius: 50%;
        background: #edf7f2;
        color: #1c9662;
        font-size: 12px;
        font-weight: bold;
      }

      .linked-student-info {
        flex: 1;
        min-width: 0;
      }

      .linked-student-info strong,
      .linked-student-info span {
        display: block;
      }

      .linked-student-info strong {
        color: #344258;
        font-size: 11px;
        margin-bottom: 4px;
      }

      .linked-student-info span {
        color: #8994a6;
        font-size: 10px;
        margin-top: 3px;
      }

      .linked-student-tags {
        display: flex;
        flex-direction: column;
        align-items: flex-end;
        gap: 5px;
      }

      .guardian-modal-footer {
        display: flex;
        justify-content: flex-end;
        padding: 18px 24px;
        border-top: 1px solid #edf0f5;
      }

      .guardian-close-button {
        border: none;
        border-radius: 8px;
        padding: 10px 16px;
        background: #eef1f6;
        color: #536176;
        font-size: 11px;
        font-weight: 600;
        cursor: pointer;
      }

      .guardians-loading {
        min-height: 260px;
        display: flex;
        flex-direction: column;
        justify-content: center;
        align-items: center;
        gap: 12px;
        color: #7b8799;
        font-size: 12px;
      }

      .guardians-spinner {
        width: 28px;
        height: 28px;
        border: 3px solid #e5ebf4;
        border-top-color: #326fe0;
        border-radius: 50%;
        animation: guardian-spin 0.8s linear infinite;
      }

      @keyframes guardian-spin {
        to {
          transform: rotate(360deg);
        }
      }

      @media (max-width: 700px) {
        .guardian-summary {
          grid-template-columns: 1fr;
        }

        .guardians-table-heading {
          padding: 16px 13px;
        }

        .guardians-filters {
          padding: 0 13px 15px;
        }

        .guardian-modal-header,
        .guardian-profile,
        .guardian-linked-heading,
        .guardian-linked-list,
        .guardian-modal-footer {
          padding-left: 17px;
          padding-right: 17px;
        }

        .guardian-linked-student {
          align-items: flex-start;
        }

        .linked-student-tags {
          align-items: flex-end;
        }
      }
    `}</style>
  );
}
