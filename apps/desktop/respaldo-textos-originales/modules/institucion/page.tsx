
'use client';

import { useState } from 'react';
import StudentsModule from './students-module';
import GuardiansModule from './guardians-module';
import TeachersModule from './teachers-module';

type ModuleKey =
  | 'inicio'
  | 'estudiantes'
  | 'apoderados'
  | 'docentes'
  | 'grados'
  | 'asignaturas'
  | 'comunicados'
  | 'configuracion';

const menuItems: { id: ModuleKey; label: string; icon: string }[] = [
  { id: 'inicio', label: 'Inicio', icon: 'âŒ‚' },
  { id: 'estudiantes', label: 'Estudiantes', icon: 'â™™' },
  { id: 'apoderados', label: 'Apoderados', icon: 'â™§' },
  { id: 'docentes', label: 'Docentes', icon: 'â™œ' },
  { id: 'grados', label: 'Grados y secciones', icon: 'â–¦' },
  { id: 'asignaturas', label: 'Asignaturas', icon: 'â–¤' },
  { id: 'comunicados', label: 'Comunicados', icon: 'âœ‰' },
  { id: 'configuracion', label: 'ConfiguraciÃ³n', icon: 'âš™' },
];

const moduleInfo: Record<
  Exclude<ModuleKey, 'inicio'>,
  { title: string; description: string; icon: string }
> = {
  estudiantes: {
    title: 'GestiÃ³n de estudiantes',
    description: 'Registra, consulta y administra a los estudiantes de tu instituciÃ³n.',
    icon: 'â™™',
  },
  apoderados: {
    title: 'GestiÃ³n de apoderados',
    description: 'Administra la informaciÃ³n de los padres y apoderados vinculados.',
    icon: 'â™§',
  },
  docentes: {
    title: 'GestiÃ³n de docentes',
    description: 'Consulta y administra al personal docente de tu instituciÃ³n.',
    icon: 'â™œ',
  },
  grados: {
    title: 'Grados y secciones',
    description: 'Organiza los niveles, grados y secciones acadÃ©micas.',
    icon: 'â–¦',
  },
  asignaturas: {
    title: 'Asignaturas',
    description: 'Administra las asignaturas y su organizaciÃ³n acadÃ©mica.',
    icon: 'â–¤',
  },
  comunicados: {
    title: 'Comunicados',
    description: 'Prepara y administra los comunicados dirigidos a las familias.',
    icon: 'âœ‰',
  },
  configuracion: {
    title: 'ConfiguraciÃ³n institucional',
    description: 'Consulta y administra los datos generales de tu instituciÃ³n.',
    icon: 'âš™',
  },
};

export default function InstitutionPage() {
  const [activeModule, setActiveModule] = useState<ModuleKey>('inicio');
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const activeLabel =
    menuItems.find((item) => item.id === activeModule)?.label ?? 'Inicio';

  return (
    <div className="institution-layout">
      <aside className={`sidebar ${sidebarOpen ? 'sidebar-open' : ''}`}>
        <div className="brand">
          <div className="brand-icon">IE</div>
          <div>
            <strong>EducaPanel</strong>
            <span>GestiÃ³n institucional</span>
          </div>
        </div>

        <div className="institution-label">ADMINISTRACIÃ“N</div>

        <nav className="sidebar-nav">
          {menuItems.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`nav-item ${
                activeModule === item.id ? 'nav-active' : ''
              }`}
              onClick={() => {
                setActiveModule(item.id);
                setSidebarOpen(false);
              }}
            >
              <span className="nav-icon">{item.icon}</span>
              <span>{item.label}</span>
              {activeModule === item.id && <span className="active-indicator" />}
            </button>
          ))}
        </nav>

        <div className="sidebar-bottom">
          <div className="help-card">
            <div className="help-icon">?</div>
            <strong>Â¿Necesitas ayuda?</strong>
            <p>Contacta con el equipo de soporte de la plataforma.</p>
          </div>
          <div className="sidebar-version">EducaPanel Â· Panel institucional</div>
        </div>
      </aside>

      {sidebarOpen && (
        <button
          className="sidebar-overlay"
          aria-label="Cerrar menÃº"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      <main className="main-area">
        <header className="topbar">
          <div className="topbar-left">
            <button
              className="menu-toggle"
              onClick={() => setSidebarOpen(!sidebarOpen)}
              aria-label="Abrir menÃº"
            >
              â˜°
            </button>
            <div>
              <div className="breadcrumb">InstituciÃ³n / {activeLabel}</div>
              <h2>{activeLabel}</h2>
            </div>
          </div>

          <div className="topbar-right">
            <div className="institution-status">
              <span className="status-dot" />
              Panel institucional
            </div>
            <div className="profile">
              <div className="profile-avatar">AD</div>
              <div className="profile-info">
                <strong>Administrador</strong>
                <span>AdministraciÃ³n</span>
              </div>
            </div>
          </div>
        </header>

        <section className="content">
          {activeModule === 'inicio' ? (
            <DashboardHome onNavigate={setActiveModule} />
          ) : (
            <ModulePage module={activeModule} />
          )}
        </section>

        <footer className="footer">
          <span>EducaPanel Â© 2026</span>
          <span>Sistema de gestiÃ³n educativa</span>
        </footer>
      </main>

      <style>{`
        * {
          box-sizing: border-box;
        }

        body {
          margin: 0;
          background: #f5f7fb;
          font-family: Arial, Helvetica, sans-serif;
          color: #172033;
        }

        button {
          font: inherit;
        }

        .institution-layout {
          min-height: 100vh;
          display: flex;
          background: #f5f7fb;
        }

        .sidebar {
          width: 255px;
          background: #17243a;
          color: white;
          min-height: 100vh;
          padding: 25px 17px;
          display: flex;
          flex-direction: column;
          flex-shrink: 0;
          z-index: 20;
        }

        .brand {
          display: flex;
          align-items: center;
          gap: 12px;
          padding: 0 8px 30px;
          border-bottom: 1px solid #304057;
        }

        .brand-icon {
          width: 43px;
          height: 43px;
          display: grid;
          place-items: center;
          border-radius: 12px;
          background: #3977e8;
          font-weight: bold;
          font-size: 16px;
        }

        .brand strong,
        .brand span {
          display: block;
        }

        .brand strong {
          font-size: 18px;
          letter-spacing: 0.2px;
        }

        .brand span {
          color: #aab8ca;
          font-size: 11px;
          margin-top: 5px;
        }

        .institution-label {
          color: #8292aa;
          font-size: 10px;
          font-weight: bold;
          letter-spacing: 1.4px;
          padding: 27px 10px 12px;
        }

        .sidebar-nav {
          display: flex;
          flex-direction: column;
          gap: 6px;
        }

        .nav-item {
          position: relative;
          border: none;
          background: transparent;
          color: #b9c5d5;
          padding: 12px 13px;
          border-radius: 8px;
          display: flex;
          align-items: center;
          gap: 13px;
          text-align: left;
          cursor: pointer;
          font-size: 13px;
          transition: 0.2s;
          width: 100%;
        }

        .nav-item:hover {
          background: #253650;
          color: white;
        }

        .nav-active {
          background: #2d4c78;
          color: white;
        }

        .nav-icon {
          width: 21px;
          font-size: 19px;
          text-align: center;
        }

        .active-indicator {
          position: absolute;
          right: 0;
          top: 10px;
          bottom: 10px;
          width: 3px;
          border-radius: 5px;
          background: #70a5ff;
        }

        .sidebar-bottom {
          margin-top: auto;
        }

        .help-card {
          background: #22334e;
          border: 1px solid #344967;
          border-radius: 10px;
          padding: 15px;
          margin-top: 25px;
        }

        .help-icon {
          width: 23px;
          height: 23px;
          display: grid;
          place-items: center;
          border-radius: 50%;
          background: #3977e8;
          margin-bottom: 10px;
          font-weight: bold;
        }

        .help-card strong {
          font-size: 12px;
        }

        .help-card p {
          color: #aab8ca;
          font-size: 11px;
          line-height: 1.6;
          margin-bottom: 0;
        }

        .sidebar-version {
          color: #8292aa;
          font-size: 10px;
          text-align: center;
          margin-top: 20px;
        }

        .main-area {
          min-width: 0;
          flex: 1;
          display: flex;
          flex-direction: column;
        }

        .topbar {
          height: 82px;
          padding: 0 34px;
          background: white;
          border-bottom: 1px solid #e8ecf2;
          display: flex;
          justify-content: space-between;
          align-items: center;
        }

        .topbar-left,
        .topbar-right,
        .profile {
          display: flex;
          align-items: center;
        }

        .topbar-left {
          gap: 15px;
        }

        .breadcrumb {
          color: #8994a6;
          font-size: 11px;
          margin-bottom: 5px;
        }

        .topbar h2 {
          margin: 0;
          font-size: 19px;
          font-weight: 700;
        }

        .topbar-right {
          gap: 25px;
        }

        .institution-status {
          display: flex;
          align-items: center;
          gap: 8px;
          color: #647187;
          font-size: 11px;
          background: #f5f7fb;
          padding: 9px 12px;
          border-radius: 20px;
        }

        .status-dot {
          width: 7px;
          height: 7px;
          background: #22a06b;
          border-radius: 50%;
        }

        .profile {
          gap: 10px;
          border-left: 1px solid #e8ecf2;
          padding-left: 20px;
        }

        .profile-avatar {
          width: 37px;
          height: 37px;
          border-radius: 50%;
          background: #e5edff;
          color: #2861c6;
          display: grid;
          place-items: center;
          font-size: 12px;
          font-weight: bold;
        }

        .profile-info strong,
        .profile-info span {
          display: block;
        }

        .profile-info strong {
          font-size: 12px;
        }

        .profile-info span {
          color: #8994a6;
          font-size: 10px;
          margin-top: 4px;
        }

        .content {
          flex: 1;
          width: 100%;
          max-width: 1500px;
          margin: 0 auto;
          padding: 32px 34px;
        }

        .welcome {
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 20px;
          margin-bottom: 27px;
        }

        .welcome h1 {
          font-size: 25px;
          margin: 0 0 8px;
          color: #17243a;
        }

        .welcome p {
          color: #7b8799;
          font-size: 13px;
          margin: 0;
        }

        .date-label {
          background: white;
          border: 1px solid #e8ecf2;
          padding: 11px 15px;
          border-radius: 8px;
          font-size: 11px;
          color: #647187;
        }

        .stats-grid {
          display: grid;
          grid-template-columns: repeat(4, minmax(0, 1fr));
          gap: 17px;
          margin-bottom: 25px;
        }

        .stat-card {
          background: white;
          border: 1px solid #e9edf3;
          border-radius: 11px;
          padding: 20px;
        }

        .stat-top {
          display: flex;
          justify-content: space-between;
          align-items: center;
        }

        .stat-icon {
          width: 39px;
          height: 39px;
          display: grid;
          place-items: center;
          border-radius: 10px;
          background: #edf3ff;
          color: #3977e8;
          font-size: 19px;
        }

        .stat-card p {
          color: #7b8799;
          font-size: 11px;
          margin: 17px 0 7px;
        }

        .stat-card h3 {
          font-size: 25px;
          margin: 0;
          color: #17243a;
        }

        .stat-note {
          color: #a0a9b7;
          font-size: 10px;
          margin-top: 8px;
        }

        .dashboard-grid {
          display: grid;
          grid-template-columns: 1.4fr 1fr;
          gap: 18px;
        }

        .panel-card {
          background: white;
          border: 1px solid #e9edf3;
          border-radius: 11px;
          padding: 22px;
        }

        .panel-card h3 {
          font-size: 14px;
          margin: 0 0 6px;
        }

        .panel-description {
          color: #8994a6;
          font-size: 11px;
          margin: 0;
        }

        .empty-state {
          min-height: 190px;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          text-align: center;
          color: #8994a6;
        }

        .empty-icon {
          width: 49px;
          height: 49px;
          display: grid;
          place-items: center;
          border-radius: 50%;
          background: #f0f4fb;
          color: #6282b5;
          font-size: 22px;
          margin-bottom: 12px;
        }

        .empty-state strong {
          color: #536176;
          font-size: 12px;
          margin-bottom: 6px;
        }

        .empty-state p {
          max-width: 260px;
          font-size: 11px;
          line-height: 1.6;
          margin: 0;
        }

        .quick-links {
          display: flex;
          flex-direction: column;
          gap: 9px;
          margin-top: 18px;
        }

        .quick-link {
          display: flex;
          align-items: center;
          gap: 12px;
          width: 100%;
          border: 1px solid #edf0f5;
          background: white;
          border-radius: 8px;
          padding: 12px;
          cursor: pointer;
          text-align: left;
          color: #344258;
          font-size: 12px;
        }

        .quick-link:hover {
          background: #f6f8fc;
          border-color: #cdd9ec;
        }

        .quick-link-icon {
          width: 30px;
          height: 30px;
          display: grid;
          place-items: center;
          background: #edf3ff;
          color: #3977e8;
          border-radius: 7px;
          font-size: 16px;
        }

        .module-heading {
          display: flex;
          align-items: center;
          gap: 15px;
          margin-bottom: 24px;
        }

        .module-icon {
          width: 52px;
          height: 52px;
          border-radius: 12px;
          background: #eaf1ff;
          color: #3977e8;
          display: grid;
          place-items: center;
          font-size: 25px;
        }

        .module-heading h1 {
          font-size: 23px;
          margin: 0 0 7px;
        }

        .module-heading p {
          color: #7b8799;
          font-size: 12px;
          margin: 0;
        }

        .module-notice {
          border: 1px solid #e5ebf4;
          background: white;
          padding: 22px;
          border-radius: 10px;
          color: #536176;
          font-size: 13px;
          line-height: 1.7;
        }

        .module-notice strong {
          color: #24334b;
        }

        .module-placeholder {
          background: white;
          border: 1px solid #e9edf3;
          border-radius: 11px;
          margin-top: 20px;
          padding: 30px;
          text-align: center;
        }

        .module-placeholder h3 {
          margin: 0 0 8px;
          font-size: 14px;
        }

        .module-placeholder p {
          color: #8994a6;
          font-size: 12px;
          line-height: 1.6;
          max-width: 480px;
          margin: 0 auto;
        }

        .footer {
          border-top: 1px solid #e8ecf2;
          background: white;
          padding: 17px 34px;
          display: flex;
          justify-content: space-between;
          color: #929dad;
          font-size: 10px;
        }

        .menu-toggle {
          display: none;
          border: none;
          background: transparent;
          font-size: 22px;
          cursor: pointer;
          color: #344258;
        }

        .sidebar-overlay {
          display: none;
        }

        @media (max-width: 1050px) {
          .stats-grid {
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }

          .dashboard-grid {
            grid-template-columns: 1fr;
          }
        }

        @media (max-width: 700px) {
          .sidebar {
            position: fixed;
            top: 0;
            bottom: 0;
            left: 0;
            transform: translateX(-100%);
            transition: transform 0.25s;
          }

          .sidebar-open {
            transform: translateX(0);
          }

          .sidebar-overlay {
            display: block;
            position: fixed;
            inset: 0;
            border: none;
            background: rgba(0, 0, 0, 0.35);
            z-index: 15;
          }

          .menu-toggle {
            display: block;
          }

          .topbar {
            height: 72px;
            padding: 0 15px;
          }

          .topbar-right {
            gap: 0;
          }

          .institution-status {
            display: none;
          }

          .profile {
            padding-left: 10px;
          }

          .profile-info {
            display: none;
          }

          .content {
            padding: 23px 15px;
          }

          .welcome {
            align-items: flex-start;
            flex-direction: column;
          }

          .welcome h1 {
            font-size: 21px;
          }

          .stats-grid {
            gap: 10px;
          }

          .stat-card {
            padding: 14px;
          }

          .stat-card h3 {
            font-size: 21px;
          }

          .footer {
            padding: 15px;
            gap: 10px;
          }
        }

        @media (max-width: 390px) {
          .stats-grid {
            grid-template-columns: 1fr;
          }
        }
      `}</style>
    </div>
  );
}

function DashboardHome({
  onNavigate,
}: {
  onNavigate: (module: ModuleKey) => void;
}) {
  return (
    <>
      <div className="welcome">
        <div>
          <h1>Â¡Bienvenido al panel institucional!</h1>
          <p>Desde aquÃ­ puedes administrar la informaciÃ³n de tu instituciÃ³n educativa.</p>
        </div>
        <div className="date-label">Resumen general de la instituciÃ³n</div>
      </div>

      <div className="stats-grid">
        {[
          { label: 'Estudiantes registrados', icon: 'â™™' },
          { label: 'Apoderados vinculados', icon: 'â™§' },
          { label: 'Docentes registrados', icon: 'â™œ' },
          { label: 'Grados y secciones', icon: 'â–¦' },
        ].map((stat) => (
          <div className="stat-card" key={stat.label}>
            <div className="stat-top">
              <span className="stat-icon">{stat.icon}</span>
            </div>
            <p>{stat.label}</p>
            <h3>â€”</h3>
            <div className="stat-note">Pendiente de conexiÃ³n con la base de datos</div>
          </div>
        ))}
      </div>

      <div className="dashboard-grid">
        <div className="panel-card">
          <h3>Actividad institucional</h3>
          <p className="panel-description">
            AquÃ­ se mostrarÃ¡n los movimientos recientes de la instituciÃ³n.
          </p>
          <div className="empty-state">
            <div className="empty-icon">â–¤</div>
            <strong>Sin actividad para mostrar</strong>
            <p>Cuando conectemos los mÃ³dulos, aparecerÃ¡n aquÃ­ los registros y actividades recientes.</p>
          </div>
        </div>

        <div className="panel-card">
          <h3>Accesos rÃ¡pidos</h3>
          <p className="panel-description">Ingresa directamente a los mÃ³dulos principales.</p>
          <div className="quick-links">
            {[
              { id: 'estudiantes' as ModuleKey, label: 'Administrar estudiantes', icon: 'â™™' },
              { id: 'docentes' as ModuleKey, label: 'Administrar docentes', icon: 'â™œ' },
              { id: 'grados' as ModuleKey, label: 'Grados y secciones', icon: 'â–¦' },
              { id: 'comunicados' as ModuleKey, label: 'Gestionar comunicados', icon: 'âœ‰' },
            ].map((item) => (
              <button
                key={item.id}
                className="quick-link"
                onClick={() => onNavigate(item.id)}
              >
                <span className="quick-link-icon">{item.icon}</span>
                {item.label}
                <span style={{ marginLeft: 'auto' }}>â€º</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </>
  );
}

function ModulePage({ module }: { module: Exclude<ModuleKey, 'inicio'> }) {
if (module === 'estudiantes') {
    return <StudentsModule />;
  }
if (module === 'apoderados') {
  return <GuardiansModule />;
}
if (module === 'docentes') {
  return <TeachersModule />;
}

  const info = moduleInfo[module];

  return (
    <>
      <div className="module-heading">
        <div className="module-icon">{info.icon}</div>
        <div>
          <h1>{info.title}</h1>
          <p>{info.description}</p>
        </div>
      </div>

      <div className="module-notice">
        <strong>MÃ³dulo preparado.</strong>
        <br />
        La estructura visual estÃ¡ creada. El siguiente paso serÃ¡ implementar
        las funciones de este mÃ³dulo, conectarlo con Supabase y aplicar los
        permisos correspondientes a tu instituciÃ³n.
      </div>

      <div className="module-placeholder">
        <div className="empty-icon" style={{ margin: '0 auto 14px' }}>
          {info.icon}
        </div>
        <h3>{info.title}</h3>
        <p>
          TodavÃ­a no hay informaciÃ³n para mostrar. Los registros aparecerÃ¡n
          aquÃ­ cuando implementemos la conexiÃ³n con la base de datos.
        </p>
      </div>
    </>
  );
}

