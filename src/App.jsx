import React from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { Wrench } from 'lucide-react';
import { AuthProvider, ConfirmProvider, ToastProvider, useAuth } from './context.jsx';
import Layout from './components/Layout.jsx';
import { Forbidden } from './components/ui.jsx';
import Login from './pages/Login.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Reception from './pages/Reception.jsx';
import WorkOrders from './pages/WorkOrders.jsx';
import WorkOrderDetail from './pages/WorkOrderDetail.jsx';
import Vehicles from './pages/Vehicles.jsx';
import VehicleDetail from './pages/VehicleDetail.jsx';
import Customers from './pages/Customers.jsx';
import CustomerDetail from './pages/CustomerDetail.jsx';
import Services from './pages/Services.jsx';
import Parts from './pages/Parts.jsx';
import Invoices from './pages/Invoices.jsx';
import InvoiceDetail from './pages/InvoiceDetail.jsx';
import Reminders from './pages/Reminders.jsx';
import Reports from './pages/Reports.jsx';
import Excel from './pages/Excel.jsx';
import Users from './pages/Users.jsx';
import Settings from './pages/Settings.jsx';
import SearchResults from './pages/SearchResults.jsx';

function Splash() {
  return (
    <div className="splash">
      <div className="splash-mark"><Wrench size={28} /></div>
      <strong>سامانه مدیریت تعمیرگاه اتوکار</strong>
      <span>در حال بارگذاری…</span>
    </div>
  );
}

function Guard({ perm, children }) {
  const { hasPerm } = useAuth();
  if (!hasPerm(perm)) return <Forbidden />;
  return children;
}

function ProtectedLayout() {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  return <Layout />;
}

function AppRoutes() {
  const { loading } = useAuth();
  if (loading) return <Splash />;
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route element={<ProtectedLayout />}>
        <Route index element={<Guard perm="dashboard.view"><Dashboard /></Guard>} />
        <Route path="reception" element={<Guard perm="workorders.manage"><Reception /></Guard>} />
        <Route path="work-orders" element={<Guard perm="workorders.view"><WorkOrders /></Guard>} />
        <Route path="work-orders/:id" element={<Guard perm="workorders.view"><WorkOrderDetail /></Guard>} />
        <Route path="vehicles" element={<Guard perm="vehicles.view"><Vehicles /></Guard>} />
        <Route path="vehicles/:id" element={<Guard perm="vehicles.view"><VehicleDetail /></Guard>} />
        <Route path="customers" element={<Guard perm="customers.view"><Customers /></Guard>} />
        <Route path="customers/:id" element={<Guard perm="customers.view"><CustomerDetail /></Guard>} />
        <Route path="services" element={<Guard perm="services.view"><Services /></Guard>} />
        <Route path="parts" element={<Guard perm="parts.view"><Parts /></Guard>} />
        <Route path="invoices" element={<Guard perm="invoices.view"><Invoices /></Guard>} />
        <Route path="invoices/:id" element={<Guard perm="invoices.view"><InvoiceDetail /></Guard>} />
        <Route path="reminders" element={<Guard perm="reminders.view"><Reminders /></Guard>} />
        <Route path="reports" element={<Guard perm="reports.view"><Reports /></Guard>} />
        <Route path="excel" element={<Guard perm="import.export"><Excel /></Guard>} />
        <Route path="users" element={<Guard perm="users.manage"><Users /></Guard>} />
        <Route path="settings" element={<Guard perm="settings.manage"><Settings /></Guard>} />
        <Route path="search" element={<SearchResults />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <AuthProvider>
        <ConfirmProvider>
          <AppRoutes />
        </ConfirmProvider>
      </AuthProvider>
    </ToastProvider>
  );
}
