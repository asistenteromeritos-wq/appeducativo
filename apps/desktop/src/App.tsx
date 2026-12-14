
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';

import LoginPage from './modules/login';
import DashboardPage from './modules/dashboard/page';
import InstitutionPage from './modules/institucion/page';

function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/dashboard" element={<DashboardPage />} />
        <Route path="/institucion" element={<InstitutionPage />} />
        <Route path="/" element={<Navigate to="/login" replace />} />
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;
