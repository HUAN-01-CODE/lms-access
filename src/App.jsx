import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppProvider, useApp } from './context/AppContext';
import { RoleRoute } from './components/auth/RoleRoute';
import { LoginPage } from './pages/LoginPage';
import { StudentDashboard } from './pages/student/StudentDashboard';
import { StudentRoomView } from './pages/student/StudentRoomView';
import { StudentAssignmentView } from './pages/student/StudentAssignmentView';
import { ModuleWorkspace } from './pages/student/ModuleWorkspace';
import { TeacherDashboard } from './pages/teacher/TeacherDashboard';
import { AdminDashboard } from './pages/admin/AdminDashboard';

function RootRedirect() {
  const { user, authLoading } = useApp();
  if (authLoading) return null;
  if (!user) return <Navigate to="/login" replace />;
  return <Navigate to={`/${user.role}`} replace />;
}

export default function App() {
  return (
    <AppProvider>
      <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <Routes>
          <Route path="/" element={<RootRedirect />} />
          <Route path="/login" element={<LoginPage />} />

          <Route
            path="/student"
            element={
              <RoleRoute allowedRoles={['student', 'teacher', 'admin']}>
                <StudentDashboard />
              </RoleRoute>
            }
          />
          <Route
            path="/student/rooms/:roomId"
            element={
              <RoleRoute allowedRoles={['student', 'teacher', 'admin']}>
                <StudentRoomView />
              </RoleRoute>
            }
          />
          <Route
            path="/student/modules/:moduleId"
            element={
              <RoleRoute allowedRoles={['student', 'teacher', 'admin']}>
                <ModuleWorkspace />
              </RoleRoute>
            }
          />
          <Route
            path="/student/assignments/:assignmentId"
            element={
              <RoleRoute allowedRoles={['student', 'teacher', 'admin']}>
                <StudentAssignmentView />
              </RoleRoute>
            }
          />

          <Route
            path="/teacher"
            element={
              <RoleRoute allowedRoles={['teacher', 'admin']}>
                <TeacherDashboard />
              </RoleRoute>
            }
          />

          <Route
            path="/admin"
            element={
              <RoleRoute allowedRoles={['admin']}>
                <AdminDashboard />
              </RoleRoute>
            }
          />

          <Route path="*" element={<RootRedirect />} />
        </Routes>
      </BrowserRouter>
    </AppProvider>
  );
}
