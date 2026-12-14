
'use client';

import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import UsersModule from './users-module';
import { supabase } from '../../supabase';
import InstitutionsModule from './institutions-module';
import StudentsModule from './students-module';
import GradesSectionsModule from './grades-sections-module';
import SubjectsModule from './subjects-module';

type Section = {
  id: string;
  icon: string;
  title: string;
  description: string;
  group: string;
};

type DashboardMetrics = {
  institutions: number | null;
  students: number | null;
  users: number | null;
};

type RecentInstitution = {
  id: string;
  name: string;
  status: 'active' | 'suspended' | 'archived';
  created_at: string;
};

const sections: Section[] = [
  {
    id: 'inicio',
    icon: 'âŒ‚',
    title: 'Dashboard',
    description: 'Resumen general de la plataforma',
    group: 'GENERAL',
  },
  {
    id: 'instituciones',
    icon: 'ðŸ«',
    title: 'Instituciones',
    description: 'Registrar y administrar colegios',
    group: 'GESTIÃ“N',
  },
  {
    id: 'alumnos',
    icon: 'ðŸŽ“',
    title: 'Alumnos',
    description: 'Consultar estudiantes de las instituciones',
    group: 'GESTIÃ“N',
  },
  {
  id: 'grados-secciones',
  icon: 'ðŸ“š',
  title: 'Grados y Secciones',
  description: 'Administrar grados y secciones por instituciÃ³n',
  group: 'GESTIÃ“N',
  },
  {
  id: 'asignaturas',
  icon: 'ðŸ“–',
  title: 'Asignaturas',
  description: 'Administrar el catÃ¡logo de asignaturas por instituciÃ³n',
  group: 'GESTIÃ“N',
  },
  {
    id: 'usuarios',
    icon: 'ðŸ‘¥',
    title: 'Usuarios',
    description: 'Administrar personal y administradores',
    group: 'GESTIÃ“N',
  },
  {
    id: 'codigos',
    icon: 'ðŸ”‘',
    title: 'CÃ³digos de afiliaciÃ³n',
    description: 'Crear y controlar cÃ³digos de vinculaciÃ³n',
    group: 'GESTIÃ“N',
  },
  {
    id: 'planes',
    icon: 'ðŸ’³',
    title: 'Planes y suscripciones',
    description: 'Administrar planes y lÃ­mites de servicio',
    group: 'PLATAFORMA',
  },
  {
    id: 'notificaciones',
    icon: 'ðŸ””',
    title: 'Notificaciones',
    description: 'Supervisar las notificaciones enviadas',
    group: 'PLATAFORMA',
  },
  {
    id: 'soporte',
    icon: 'ðŸ›Ÿ',
    title: 'Soporte',
    description: 'Atender solicitudes de los colegios',
    group: 'PLATAFORMA',
  },
  {
    id: 'auditoria',
    icon: 'ðŸ“‹',
    title: 'AuditorÃ­a',
    description: 'Consultar acciones y actividad del sistema',
    group: 'PLATAFORMA',
  },
  {
    id: 'configuracion',
    icon: 'âš™ï¸',
    title: 'ConfiguraciÃ³n',
    description: 'Administrar ajustes generales',
    group: 'SISTEMA',
  },
];

const groups = ['GENERAL', 'GESTIÃ“N', 'PLATAFORMA', 'SISTEMA'];

export default function DashboardPage() {
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [checking, setChecking] = useState(true);
  const [activeSection, setActiveSection] = useState('inicio');
  const [loggingOut, setLoggingOut] = useState(false);

  const [metrics, setMetrics] = useState<DashboardMetrics>({
    institutions: null,
    students: null,
    users: null,
  });

  const [recentInstitutions, setRecentInstitutions] = useState<RecentInstitution[]>([]);
  const [loadingDashboard, setLoadingDashboard] = useState(false);
  const [dashboardError, setDashboardError] = useState('');

  const loadDashboardData = useCallback(async () => {
    setLoadingDashboard(true);
    setDashboardError('');

    try {
      const [
        institutionsResult,
        studentsResult,
        usersResult,
        recentResult,
      ] = await Promise.all([
        supabase
          .from('institutions')
          .select('id', { count: 'exact', head: true }),

        supabase
          .from('students')
          .select('id', { count: 'exact', head: true }),

        supabase
          .from('user_profiles')
          .select('user_id', { count: 'exact', head: true }),

        supabase
          .from('institutions')
          .select('id, name, status, created_at')
          .order('created_at', { ascending: false })
          .limit(5),
      ]);

      const errors = [
        institutionsResult.error,
        studentsResult.error,
        usersResult.error,
        recentResult.error,
      ].filter(Boolean);

      if (errors.length > 0) {
        throw new Error(errors.map(error => error?.message).join(' | '));
      }

      setMetrics({
        institutions: institutionsResult.count ?? 0,
        students: studentsResult.count ?? 0,
        users: usersResult.count ?? 0,
      });

      setRecentInstitutions(
        (recentResult.data ?? []) as RecentInstitution[]
      );
    } catch (error) {
      console.error('Error al cargar el dashboard:', error);
      setDashboardError(
        error instanceof Error
          ? error.message
          : 'No se pudieron cargar los datos del dashboard.'
      );
    } finally {
      setLoadingDashboard(false);
    }
  }, []);

  useEffect(() => {
    let active = true;

    async function verifySession() {
      const { data, error } = await supabase.auth.getUser();

      if (error || !data.user) {
        navigate('/login', { replace: true });
        return;
      }

      const { data: isAdmin, error: roleError } =
        await supabase.rpc('is_platform_admin');

      if (roleError || !isAdmin) {
        await supabase.auth.signOut();
        navigate('/login', { replace: true });
        return;
      }

      if (active) {
        setEmail(data.user.email ?? '');
        setChecking(false);
      }
    }

    void verifySession();

    return () => {
      active = false;
    };
  }, [navigate]);

  useEffect(() => {
    if (!checking) {
      void loadDashboardData();
    }
  }, [checking, loadDashboardData]);

  async function logout() {
    setLoggingOut(true);

    const { error } = await supabase.auth.signOut();

    if (error) {
      console.error('Error al cerrar sesiÃ³n:', error);
      setLoggingOut(false);
      return;
    }

    navigate('/login', { replace: true });
  }

  function navigateTo(sectionId: string) {
    setActiveSection(sectionId);
  }

  function formatNumber(value: number | null) {
    if (value === null) return 'â€”';
    return new Intl.NumberFormat('es-PE').format(value);
  }

  function getStatusLabel(status: RecentInstitution['status']) {
    const labels = {
      active: 'Activa',
      suspended: 'Suspendida',
      archived: 'Archivada',
    };

    return labels[status];
  }

  if (checking) {
    return (
      <main className="dashboard-loading">
        <div className="loading-content">
          <div className="loading-spinner" />
          <h2>School App</h2>
          <p>Verificando acceso seguro...</p>
        </div>
      </main>
    );
  }

  const selectedSection =
    sections.find(section => section.id === activeSection) ?? sections[0];

  const dashboardMetrics = [
    {
      title: 'Instituciones',
      value: formatNumber(metrics.institutions),
      detail: 'Colegios registrados',
      icon: 'ðŸ«',
      color: 'blue',
    },
    {
      title: 'Alumnos',
      value: formatNumber(metrics.students),
      detail: 'Estudiantes registrados',
      icon: 'ðŸŽ“',
      color: 'purple',
    },
    {
      title: 'Usuarios',
      value: formatNumber(metrics.users),
      detail: 'Perfiles registrados',
      icon: 'ðŸ‘¥',
      color: 'green',
    },
    {
      title: 'Notificaciones',
      value: 'â€”',
      detail: 'Pendiente de implementar',
      icon: 'ðŸ””',
      color: 'orange',
    },
  ];

  return (
    <main className="dashboard">
      <aside className="dashboard-sidebar">
        <div className="sidebar-brand">
          <div className="sidebar-logo">S</div>
          <div className="sidebar-brand-text">
            <strong>School App</strong>
            <small>Plataforma SaaS</small>
          </div>
        </div>

        <div className="sidebar-scroll">
          {groups.map(group => {
            const groupSections = sections.filter(
              section => section.group === group
            );

            return (
              <div className="sidebar-group" key={group}>
                <div className="sidebar-label">{group}</div>

                <nav className="sidebar-nav">
                  {groupSections.map(section => (
                    <button
                      key={section.id}
                      type="button"
                      className={`sidebar-link ${
                        activeSection === section.id ? 'active' : ''
                      }`}
                      onClick={() => navigateTo(section.id)}
                    >
                      <span className="sidebar-icon">{section.icon}</span>
                      <span>{section.title}</span>

                      {activeSection === section.id && (
                        <span className="sidebar-active-indicator" />
                      )}
                    </button>
                  ))}
                </nav>
              </div>
            );
          })}
        </div>

        <div className="sidebar-bottom">
          <div className="sidebar-user">
            <div className="sidebar-avatar">SA</div>
            <div className="sidebar-user-info">
              <strong>Superadministrador</strong>
              <small>Acceso global</small>
            </div>
          </div>
        </div>
      </aside>

      <section className="dashboard-content">
        <header className="dashboard-header">
          <div className="header-heading">
            <span className="header-eyebrow">PANEL DE CONTROL</span>
            <h1>{selectedSection.title}</h1>
            <p>{selectedSection.description}</p>
          </div>

          <div className="dashboard-account">
            <div className="account-info">
              <span className="account-status" />
              <span className="account-email">{email}</span>
            </div>

            <button
              type="button"
              className="logout-button"
              onClick={logout}
              disabled={loggingOut}
            >
              {loggingOut ? 'Saliendo...' : 'Cerrar sesiÃ³n'}
            </button>
          </div>
        </header>

        <div className="dashboard-main">
          {activeSection === 'inicio' ? (
            <>
              <section className="welcome-panel">
                <div>
                  <span className="welcome-label">
                    CENTRO DE ADMINISTRACIÃ“N
                  </span>
                  <h2>Bienvenido a School App</h2>
                  <p>
                    Desde aquÃ­ puedes supervisar y administrar
                    toda la plataforma educativa.
                  </p>
                </div>

                <div className="welcome-illustration">ðŸ«</div>
              </section>

              <section className="dashboard-section">
                <div className="section-heading">
                  <div>
                    <h3>Resumen de la plataforma</h3>
                    <p>Indicadores generales del sistema.</p>
                  </div>

                  <button
                    type="button"
                    className="dashboard-refresh"
                    onClick={() => void loadDashboardData()}
                    disabled={loadingDashboard}
                  >
                    {loadingDashboard ? 'Actualizando...' : 'â†» Actualizar'}
                  </button>
                </div>

                {dashboardError && (
                  <div className="dashboard-error">
                    <span>No se pudieron cargar algunos datos.</span>
                    <small>{dashboardError}</small>
                  </div>
                )}

                <div className="dashboard-metrics">
                  {dashboardMetrics.map(metric => (
                    <article className="metric-card" key={metric.title}>
                      <div className={`metric-icon ${metric.color}`}>
                        {metric.icon}
                      </div>

                      <div className="metric-information">
                        <span>{metric.title}</span>
                        <strong>{loadingDashboard && metric.value === 'â€”' ? '...' : metric.value}</strong>
                        <small>{metric.detail}</small>
                      </div>
                    </article>
                  ))}
                </div>
              </section>

              <section className="dashboard-section">
                <div className="section-heading">
                  <div>
                    <h3>Instituciones recientes</h3>
                    <p>Ãšltimos colegios incorporados a la plataforma.</p>
                  </div>

                  <button
                    type="button"
                    className="text-action"
                    onClick={() => navigateTo('instituciones')}
                  >
                    Ver todas â†’
                  </button>
                </div>

                <div className="recent-institutions">
                  {loadingDashboard ? (
                    <div className="recent-empty">Cargando instituciones...</div>
                  ) : recentInstitutions.length === 0 ? (
                    <div className="recent-empty">
                      TodavÃ­a no hay instituciones registradas.
                    </div>
                  ) : (
                    recentInstitutions.map(institution => (
                      <div className="recent-institution-row" key={institution.id}>
                        <div className="recent-institution-avatar">
                          {institution.name.charAt(0).toUpperCase()}
                        </div>

                        <div className="recent-institution-info">
                          <strong>{institution.name}</strong>
                          <small>
                            Registrada el{' '}
                            {new Date(institution.created_at).toLocaleDateString('es-PE')}
                          </small>
                        </div>

                        <span className={`institution-status status-${institution.status}`}>
                          <i />
                          {getStatusLabel(institution.status)}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </section>

              <section className="dashboard-section">
                <div className="section-heading">
                  <div>
                    <h3>Accesos rÃ¡pidos</h3>
                    <p>Ingresa directamente a los mÃ³dulos principales.</p>
                  </div>
                </div>

                <div className="dashboard-grid">
                  {sections
                    .filter(section => section.id !== 'inicio')
                    .map(section => (
                      <button
                        type="button"
                        className="dashboard-card"
                        key={section.id}
                        onClick={() => navigateTo(section.id)}
                      >
                        <span className="dashboard-card-icon">
                          {section.icon}
                        </span>
                        <span className="dashboard-card-title">
                          {section.title}
                        </span>
                        <span className="dashboard-card-description">
                          {section.description}
                        </span>
                        <span className="card-action">Abrir mÃ³dulo â†’</span>
                      </button>
                    ))}
                </div>
              </section>
            </>
            ) : activeSection === 'instituciones' ? (
              <InstitutionsModule />
            ) : activeSection === 'alumnos' ? (
              <StudentsModule />
            ) : activeSection === 'grados-secciones' ? (
            <GradesSectionsModule />
            ) : activeSection === 'usuarios' ? (
              <UsersModule />
            ) : activeSection === 'asignaturas' ? (
              <SubjectsModule />
            ) : (
            <section className="module-placeholder">
                <div className="placeholder-icon">{selectedSection.icon}</div>
                <span className="welcome-label">MÃ“DULO DE ADMINISTRACIÃ“N</span>
                <h2>{selectedSection.title}</h2>
                <p>{selectedSection.description}</p>

                <div className="placeholder-notice">
                <strong>En preparaciÃ³n</strong>
                <span>
                    Este mÃ³dulo se implementarÃ¡ en la siguiente etapa.
                    Su estructura ya estÃ¡ incorporada en la navegaciÃ³n.
                </span>
                </div>
            </section>
            )}
        </div>

        <footer className="dashboard-footer">
          <span>Â© {new Date().getFullYear()} School App</span>
          <span>Panel de administraciÃ³n SaaS</span>
        </footer>
      </section>
    </main>
  );
}

