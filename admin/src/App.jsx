import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import DashboardLayout from './layouts/DashboardLayout';
import Dashboard from './pages/Dashboard';
import UserManagement from './pages/UserManagement';
import ActivityLogs from './pages/ActivityLogs';
import AppUpdates from './pages/AppUpdates';
import ContentManager from './pages/ContentManager';
import Notifications from './pages/Notifications';
import Login from './pages/Login';
import { useAdminStore } from './store/useAdminStore';

// Protective Route Component
const ProtectedRoute = ({ children }) => {
  const isAuthenticated = useAdminStore(state => state.isAuthenticated);
  return isAuthenticated ? children : <Navigate to="/login" replace />;
};

export default function App() {
  return (
    <BrowserRouter basename="/admin">
      <Routes>
        {/* Public Route */}
        <Route path="/login" element={<Login />} />

        {/* Protected Admin Routes */}
        <Route path="/" element={
          <ProtectedRoute>
            <DashboardLayout />
          </ProtectedRoute>
        }>
          <Route index element={<Dashboard />} />
          <Route path="users" element={<UserManagement />} />
          <Route path="content" element={<ContentManager />} />
          <Route path="logs" element={<ActivityLogs />} />
          <Route path="updates" element={<AppUpdates />} />
          <Route path="notifications" element={<Notifications />} />
          
          {/* Fallback for other routes */}
          <Route path="*" element={<Dashboard />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
